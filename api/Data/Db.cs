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
        c.Execute(Schema);
    }

    private const string Schema = """
        CREATE TABLE IF NOT EXISTS account (
            id            INTEGER PRIMARY KEY CHECK (id = 1),
            password_hash TEXT NOT NULL,
            created_at    TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );
        -- Long-lived tokens for the iPhone Shortcut. They can add documents and nothing else.
        CREATE TABLE IF NOT EXISTS ingest_tokens (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            name         TEXT NOT NULL,
            token_hash   TEXT NOT NULL UNIQUE,
            prefix       TEXT NOT NULL,
            created_at   TEXT NOT NULL,
            last_used_at TEXT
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
        -- rowid = documents.id. Diacritics are folded so "Zupanja" finds "Županja".
        CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
            title, correspondent, summary, content, tokenize = 'unicode61 remove_diacritics 2'
        );
        """;

    public static string Now() => DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ");
}
