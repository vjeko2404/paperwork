using Dapper;
using Microsoft.Data.Sqlite;

namespace Paperwork.Data;

/// <summary>Owns the SQLite file and its schema. One connection per operation; WAL keeps
/// the reader (HTTP) and the writer (pipeline worker) out of each other's way.</summary>
public class Db
{
    private readonly string _cs;

    public Db(AppOptions opt)
    {
        Directory.CreateDirectory(opt.DataDir);
        _cs = new SqliteConnectionStringBuilder { DataSource = Path.Combine(opt.DataDir, "paperwork.sqlite") }.ToString();
        DefaultTypeMap.MatchNamesWithUnderscores = true;
    }

    public SqliteConnection Open()
    {
        var c = new SqliteConnection(_cs);
        c.Open();
        c.Execute("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
        return c;
    }

    public void Init()
    {
        using var c = Open();
        c.Execute("PRAGMA journal_mode=WAL;");
        var hadUsage = c.ExecuteScalar<int>("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'usage'") > 0;
        c.Execute(Schema);
        // Columns added after the first release. Tokens from before assistants could connect are all phone tokens.
        AddColumn(c, "ingest_tokens", "scope", "TEXT NOT NULL DEFAULT 'ingest'");
        AddColumn(c, "account", "totp_secret", "TEXT");
        AddColumn(c, "account", "totp_pending", "TEXT");
        AddColumn(c, "account", "totp_enabled_at", "TEXT");
        AddColumn(c, "account", "totp_last_step", "INTEGER NOT NULL DEFAULT 0");
        AddColumn(c, "documents", "page_turns", "TEXT");
        // Archives older than the usage table only know one sum per document; carry those over once.
        if (!hadUsage)
            c.Execute(
                """
                INSERT INTO usage (at, document_id, purpose, mode, model, pages, cost_usd)
                SELECT COALESCE(read_at, updated_at), id, 'reading', COALESCE(read_mode, 'vision'), COALESCE(read_model, ''), page_count, cost_usd
                FROM documents WHERE cost_usd > 0
                """);
    }

    private static void AddColumn(SqliteConnection c, string table, string column, string definition)
    {
        if (c.ExecuteScalar<int>("SELECT COUNT(*) FROM pragma_table_info(@table) WHERE name = @column", new { table, column }) == 0)
            c.Execute($"ALTER TABLE {table} ADD COLUMN {column} {definition}");
    }

    private const string Schema = """
        CREATE TABLE IF NOT EXISTS account (
            id            INTEGER PRIMARY KEY CHECK (id = 1),
            password_hash TEXT NOT NULL,
            created_at    TEXT NOT NULL,
            -- Two-step sign-in. totp_secret set = on. It has to be stored readable (a code is
            -- computed from it), unlike the password. totp_pending is a secret being set up that no
            -- code has confirmed yet. totp_last_step is the newest 30-second step a code was
            -- accepted for, so that no code works twice.
            totp_secret     TEXT,
            totp_pending    TEXT,
            totp_enabled_at TEXT,
            totp_last_step  INTEGER NOT NULL DEFAULT 0
        );
        -- The way in when the phone with the authenticator is gone. Each works once; only hashes are kept.
        CREATE TABLE IF NOT EXISTS recovery_codes (
            code_hash TEXT PRIMARY KEY
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );
        -- Long-lived tokens, each good for one thing only (the table keeps its first name).
        -- scope 'ingest': the iPhone Shortcut, may add documents. scope 'read': an assistant, may
        -- read the archive through /mcp.
        CREATE TABLE IF NOT EXISTS ingest_tokens (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            name         TEXT NOT NULL,
            token_hash   TEXT NOT NULL UNIQUE,
            prefix       TEXT NOT NULL,
            created_at   TEXT NOT NULL,
            last_used_at TEXT,
            scope        TEXT NOT NULL DEFAULT 'ingest'
        );
        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        -- The owner's own filing. The description is shown to the model so it knows what belongs where.
        CREATE TABLE IF NOT EXISTS categories (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
            description TEXT NOT NULL DEFAULT '',
            color       TEXT
        );
        -- Who a document came from. name_key is the name folded to lowercase ASCII letters and
        -- digits, so "Stadtwerke Musterstadt" and "STADTWERKE  MUSTERSTADT" are one sender.
        CREATE TABLE IF NOT EXISTS correspondents (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT NOT NULL,
            name_key   TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS documents (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            sha256           TEXT NOT NULL UNIQUE,
            original_name    TEXT NOT NULL,
            source           TEXT NOT NULL,
            status           TEXT NOT NULL,              -- queued | processing | ready | failed
            error            TEXT,
            state            TEXT NOT NULL DEFAULT 'inbox', -- inbox | filed
            page_count       INTEGER NOT NULL DEFAULT 0,
            -- Pages the owner turned, as JSON: page number to degrees clockwise (90, 180, 270), upright
            -- pages left out. Kept here and not in pages, whose rows every reading replaces.
            page_turns       TEXT,
            read_with        TEXT NOT NULL DEFAULT 'reading', -- which model setting the next run uses: reading | reread
            read_mode        TEXT,                       -- text (trusted text layer) | vision (page images)
            read_model       TEXT,
            read_at          TEXT,
            cost_usd         REAL,
            title            TEXT,
            kind             TEXT,
            correspondent_id INTEGER REFERENCES correspondents(id) ON DELETE SET NULL,
            category_id      INTEGER REFERENCES categories(id) ON DELETE SET NULL,
            recipient        TEXT,
            document_date    TEXT,
            language         TEXT,
            amount           REAL,
            currency         TEXT,
            amount_label     TEXT,
            amount_direction TEXT,                       -- owe | receive | info
            due_date         TEXT,
            action           TEXT,
            summary          TEXT,
            references_json  TEXT,
            flags_json       TEXT,
            notes            TEXT,
            created_at       TEXT NOT NULL,
            updated_at       TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ix_documents_state ON documents(state, created_at);
        CREATE INDEX IF NOT EXISTS ix_documents_correspondent ON documents(correspondent_id);
        CREATE INDEX IF NOT EXISTS ix_documents_category ON documents(category_id);
        CREATE TABLE IF NOT EXISTS pages (
            document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
            n           INTEGER NOT NULL,
            markdown    TEXT NOT NULL,
            PRIMARY KEY (document_id, n)
        );
        -- Every paid model request, kept for good: a document can be read again or deleted, the
        -- money was spent all the same. usd_per_eur is the exchange rate known at that moment.
        CREATE TABLE IF NOT EXISTS usage (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            at            TEXT NOT NULL,
            document_id   INTEGER,                        -- no foreign key: outlives the document
            purpose       TEXT NOT NULL,                  -- reading | reread
            mode          TEXT NOT NULL,                  -- text | vision
            model         TEXT NOT NULL,
            pages         INTEGER NOT NULL DEFAULT 0,
            input_tokens  INTEGER NOT NULL DEFAULT 0,
            output_tokens INTEGER NOT NULL DEFAULT 0,
            cost_usd      REAL NOT NULL DEFAULT 0,
            usd_per_eur   REAL
        );
        CREATE INDEX IF NOT EXISTS ix_usage_at ON usage(at);
        CREATE INDEX IF NOT EXISTS ix_usage_document ON usage(document_id);
        -- What happened, newest last. event is a code the web app translates; detail is its JSON.
        CREATE TABLE IF NOT EXISTS log (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            at          TEXT NOT NULL,
            level       TEXT NOT NULL,                    -- info | warn | error
            event       TEXT NOT NULL,
            document_id INTEGER,
            subject     TEXT,                             -- the document's name at the time
            detail      TEXT
        );
        -- rowid = documents.id. Diacritics are folded so "Zupanja" finds "Županja".
        CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
            title, correspondent, summary, content, tokenize = 'unicode61 remove_diacritics 2'
        );
        """;

    public static string Now() => DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ");
}
