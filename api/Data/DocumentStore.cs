using System.Text;
using System.Text.Json;
using Dapper;

namespace Paperwork.Data;

public record DocumentQuery(
    string? State, string? Q, long? CategoryId, long? CorrespondentId, string? Kind, int? Year,
    string? Sort, int Limit, int Offset);

/// <summary>What the reading step learned about a document, ready to be stored.</summary>
public record ReadingResult(
    string Mode, string Model, double? CostUsd, IReadOnlyList<string> Pages,
    string? Title, string? Kind, long? CorrespondentId, long? CategoryId, string? Recipient,
    string? DocumentDate, string? Language, double? Amount, string? Currency, string? AmountLabel,
    string? AmountDirection, string? DueDate, string? Action, string? Summary,
    IReadOnlyList<Reference> References, IReadOnlyList<Flag> Flags);

public class DocumentStore(Db db)
{
    private const string Select = """
        SELECT d.*, c.name AS correspondent_name, k.name AS category_name, k.color AS category_color
        FROM documents d
        LEFT JOIN correspondents c ON c.id = d.correspondent_id
        LEFT JOIN categories k ON k.id = d.category_id
        """;

    // Search reads through the FTS table so snippet() and rank are available.
    private const string SearchSelect = """
        SELECT d.*, c.name AS correspondent_name, k.name AS category_name, k.color AS category_color,
               snippet(documents_fts, -1, '<mark>', '</mark>', ' … ', 14) AS snippet
        FROM documents_fts
        JOIN documents d ON d.id = documents_fts.rowid
        LEFT JOIN correspondents c ON c.id = d.correspondent_id
        LEFT JOIN categories k ON k.id = d.category_id
        """;

    public async Task<DocRow?> Get(long id)
    {
        using var c = db.Open();
        return await c.QuerySingleOrDefaultAsync<DocRow>($"{Select} WHERE d.id = @id", new { id });
    }

    public async Task<long?> FindBySha(string sha)
    {
        using var c = db.Open();
        return await c.QuerySingleOrDefaultAsync<long?>("SELECT id FROM documents WHERE sha256 = @sha", new { sha });
    }

    public async Task<long> Insert(string sha, string originalName, string source)
    {
        using var c = db.Open();
        var now = Db.Now();
        return await c.ExecuteScalarAsync<long>(
            """
            INSERT INTO documents (sha256, original_name, source, status, created_at, updated_at)
            VALUES (@sha, @originalName, @source, 'queued', @now, @now);
            SELECT last_insert_rowid();
            """,
            new { sha, originalName, source, now });
    }

    public async Task<IReadOnlyList<PageDto>> Pages(long id)
    {
        using var c = db.Open();
        return (await c.QueryAsync<(int N, string Markdown)>("SELECT n, markdown FROM pages WHERE document_id = @id ORDER BY n", new { id }))
            .Select(r => new PageDto(r.N, r.Markdown)).ToList();
    }

    public async Task<(IReadOnlyList<DocRow> Items, int Total)> List(DocumentQuery q)
    {
        var where = new List<string>();
        var p = new DynamicParameters();
        var fts = FtsQuery(q.Q);
        var from = fts is null ? Select : SearchSelect;
        if (fts is not null)
        {
            where.Add("documents_fts MATCH @fts");
            p.Add("fts", fts);
        }
        if (q.State is "inbox" or "filed")
        {
            where.Add("d.state = @state");
            p.Add("state", q.State);
        }
        if (q.CategoryId is { } cat) { where.Add("d.category_id = @cat"); p.Add("cat", cat); }
        if (q.CorrespondentId is { } cor) { where.Add("d.correspondent_id = @cor"); p.Add("cor", cor); }
        if (!string.IsNullOrWhiteSpace(q.Kind)) { where.Add("d.kind = @kind"); p.Add("kind", q.Kind); }
        if (q.Year is { } year) { where.Add("substr(d.document_date, 1, 4) = @year"); p.Add("year", year.ToString("0000")); }

        var w = where.Count > 0 ? " WHERE " + string.Join(" AND ", where) : "";
        var order = q.Sort switch
        {
            "oldest" => "d.created_at ASC, d.id ASC",
            "date" => "d.document_date IS NULL, d.document_date DESC, d.id DESC",
            "title" => "COALESCE(d.title, d.original_name) COLLATE NOCASE ASC",
            _ when fts is not null && string.IsNullOrEmpty(q.Sort) => "rank",
            _ => "d.created_at DESC, d.id DESC",
        };
        p.Add("limit", Math.Clamp(q.Limit, 1, 500));
        p.Add("offset", Math.Max(0, q.Offset));

        using var c = db.Open();
        var countFrom = fts is not null ? "documents_fts JOIN documents d ON d.id = documents_fts.rowid" : "documents d";
        var total = await c.ExecuteScalarAsync<int>($"SELECT COUNT(*) FROM {countFrom}{w}", p);
        var items = (await c.QueryAsync<DocRow>($"{from}{w} ORDER BY {order} LIMIT @limit OFFSET @offset", p)).ToList();
        return (items, total);
    }

    /// <summary>Turns what a person typed into a safe FTS5 query: every word must match, as a prefix.</summary>
    private static string? FtsQuery(string? q)
    {
        if (string.IsNullOrWhiteSpace(q))
            return null;
        var words = q.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
            .Select(w => new string(w.Where(ch => char.IsLetterOrDigit(ch) || ch is '-' or '.' or ',' or '/').ToArray()).Trim('-', '.', ',', '/'))
            .Where(w => w.Length > 0)
            .Select(w => $"\"{w}\"*")
            .ToList();
        return words.Count == 0 ? null : string.Join(" ", words);
    }

    public async Task SetStatus(long id, string status, string? error = null)
    {
        using var c = db.Open();
        await c.ExecuteAsync(
            "UPDATE documents SET status = @status, error = @error, updated_at = @now WHERE id = @id",
            new { id, status, error, now = Db.Now() });
    }

    public async Task SetPageCount(long id, int pageCount)
    {
        using var c = db.Open();
        await c.ExecuteAsync("UPDATE documents SET page_count = @pageCount WHERE id = @id", new { id, pageCount });
    }

    /// <summary>Queues a document for another run with the given model setting ("reading" or "reread").</summary>
    public async Task<bool> Requeue(long id, string readWith)
    {
        using var c = db.Open();
        return await c.ExecuteAsync(
            "UPDATE documents SET status = 'queued', error = NULL, read_with = @readWith, updated_at = @now WHERE id = @id AND status IN ('ready', 'failed')",
            new { id, readWith, now = Db.Now() }) > 0;
    }

    public async Task SaveReading(long id, ReadingResult r)
    {
        using var c = db.Open();
        using var tx = c.BeginTransaction();
        var now = Db.Now();
        await c.ExecuteAsync(
            """
            UPDATE documents SET
                status = 'ready', error = NULL, read_with = 'reading',
                read_mode = @Mode, read_model = @Model, read_at = @now, cost_usd = COALESCE(cost_usd, 0) + COALESCE(@CostUsd, 0),
                title = @Title, kind = @Kind, correspondent_id = @CorrespondentId, category_id = @CategoryId,
                recipient = @Recipient, document_date = @DocumentDate, language = @Language,
                amount = @Amount, currency = @Currency, amount_label = @AmountLabel, amount_direction = @AmountDirection,
                due_date = @DueDate, action = @Action, summary = @Summary,
                references_json = @refs, flags_json = @flags, updated_at = @now
            WHERE id = @id
            """,
            new
            {
                id, now, r.Mode, r.Model, r.CostUsd, r.Title, r.Kind, r.CorrespondentId, r.CategoryId, r.Recipient,
                r.DocumentDate, r.Language, r.Amount, r.Currency, r.AmountLabel, r.AmountDirection, r.DueDate,
                r.Action, r.Summary,
                refs = JsonSerializer.Serialize(r.References, DocMapping.Json),
                flags = JsonSerializer.Serialize(r.Flags, DocMapping.Json),
            }, tx);
        await c.ExecuteAsync("DELETE FROM pages WHERE document_id = @id", new { id }, tx);
        for (var i = 0; i < r.Pages.Count; i++)
            await c.ExecuteAsync("INSERT INTO pages (document_id, n, markdown) VALUES (@id, @n, @md)", new { id, n = i + 1, md = r.Pages[i] }, tx);
        await Reindex(c, tx, id);
        tx.Commit();
    }

    /// <summary>Rebuilds the search row from the current document: title, sender, summary + notes, and all page text.</summary>
    private static async Task Reindex(System.Data.IDbConnection c, System.Data.IDbTransaction tx, long id)
    {
        var d = await c.QuerySingleOrDefaultAsync<DocRow>($"{Select} WHERE d.id = @id", new { id }, tx);
        await c.ExecuteAsync("DELETE FROM documents_fts WHERE rowid = @id", new { id }, tx);
        if (d is null)
            return;
        var pages = await c.QueryAsync<string>("SELECT markdown FROM pages WHERE document_id = @id ORDER BY n", new { id }, tx);
        var refs = string.Join(" ", DocMapping.ParseList<Reference>(d.ReferencesJson).Select(r => r.Value));
        await c.ExecuteAsync(
            "INSERT INTO documents_fts (rowid, title, correspondent, summary, content) VALUES (@id, @title, @cor, @summary, @content)",
            new
            {
                id,
                title = $"{d.Title} {d.OriginalName}",
                cor = $"{d.CorrespondentName} {d.Recipient}",
                summary = $"{d.Summary} {d.Action} {d.Notes} {refs}",
                content = PlainText(string.Join("\n\n", pages)),
            }, tx);
    }

    /// <summary>Markdown marks and layout spacing are noise to the search index and its snippets.</summary>
    private static string PlainText(string markdown)
    {
        var sb = new StringBuilder(markdown.Length);
        var space = false;
        foreach (var raw in markdown)
        {
            var ch = raw is '|' or '*' or '#' or '`' or '_' or '\t' or '\r' ? ' ' : raw;
            if (ch == ' ' && space)
                continue;
            space = ch == ' ';
            sb.Append(ch);
        }
        return sb.ToString();
    }

    private static readonly Dictionary<string, string> Patchable = new()
    {
        ["title"] = "title", ["kind"] = "kind", ["categoryId"] = "category_id", ["recipient"] = "recipient",
        ["documentDate"] = "document_date", ["amount"] = "amount", ["currency"] = "currency",
        ["amountDirection"] = "amount_direction", ["amountLabel"] = "amount_label", ["dueDate"] = "due_date",
        ["action"] = "action", ["notes"] = "notes", ["state"] = "state",
    };

    /// <summary>Applies the fields present in the body (absent = untouched, null = cleared).</summary>
    public async Task<bool> Patch(long id, JsonElement body, CatalogStore catalog)
    {
        var sets = new List<string>();
        var p = new DynamicParameters();
        p.Add("id", id);
        foreach (var prop in body.EnumerateObject())
        {
            if (prop.Name == "correspondent")
            {
                long? cid = prop.Value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(prop.Value.GetString())
                    ? await catalog.FindOrCreateCorrespondent(prop.Value.GetString()!)
                    : null;
                sets.Add("correspondent_id = @correspondent_id");
                p.Add("correspondent_id", cid);
                continue;
            }
            if (!Patchable.TryGetValue(prop.Name, out var col))
                continue;
            object? value = prop.Value.ValueKind switch
            {
                JsonValueKind.Null => null,
                JsonValueKind.Number when col == "category_id" => prop.Value.GetInt64(),
                JsonValueKind.Number => prop.Value.GetDouble(),
                JsonValueKind.String => string.IsNullOrWhiteSpace(prop.Value.GetString()) ? null : prop.Value.GetString()!.Trim(),
                _ => throw ApiException.Bad($"Unsupported value for {prop.Name}"),
            };
            Validate(prop.Name, value);
            sets.Add($"{col} = @{col}");
            p.Add(col, value);
        }
        if (sets.Count == 0)
            return true;

        using var c = db.Open();
        using var tx = c.BeginTransaction();
        p.Add("now", Db.Now());
        int changed;
        try
        {
            changed = await c.ExecuteAsync($"UPDATE documents SET {string.Join(", ", sets)}, updated_at = @now WHERE id = @id", p, tx);
        }
        catch (Microsoft.Data.Sqlite.SqliteException e) when (e.SqliteErrorCode == 19)
        {
            throw ApiException.Bad("That category does not exist");
        }
        if (changed == 0)
            return false;
        if (body.TryGetProperty("correspondent", out _))
            await DropFlag(c, tx, id, "new_correspondent");
        await Reindex(c, tx, id);
        tx.Commit();
        return true;
    }

    private static void Validate(string name, object? value)
    {
        var s = value as string;
        switch (name)
        {
            case "state" when s is not ("inbox" or "filed"):
                throw ApiException.Bad("state must be inbox or filed");
            case "kind" when s is not null && !DocMapping.Kinds.Contains(s):
                throw ApiException.Bad("Unknown kind");
            case "amountDirection" when s is not (null or "owe" or "receive" or "info"):
                throw ApiException.Bad("amountDirection must be owe, receive or info");
            case "documentDate" or "dueDate" when s is not null && !DateOnly.TryParseExact(s, "yyyy-MM-dd", out _):
                throw ApiException.Bad($"{name} must be YYYY-MM-DD");
            case "amount" when value is not (null or double):
                throw ApiException.Bad("amount must be a number");
        }
    }

    private static async Task DropFlag(System.Data.IDbConnection c, System.Data.IDbTransaction tx, long id, string code)
    {
        var json = await c.ExecuteScalarAsync<string?>("SELECT flags_json FROM documents WHERE id = @id", new { id }, tx);
        var flags = DocMapping.ParseList<Flag>(json).Where(f => f.Code != code).ToList();
        await c.ExecuteAsync("UPDATE documents SET flags_json = @f WHERE id = @id",
            new { id, f = JsonSerializer.Serialize(flags, DocMapping.Json) }, tx);
    }

    public async Task SetState(IEnumerable<long> ids, string state)
    {
        using var c = db.Open();
        // Only finished documents can be filed; anything still being read stays in the inbox.
        await c.ExecuteAsync(
            "UPDATE documents SET state = @state, updated_at = @now WHERE id IN @ids AND (status = 'ready' OR @state = 'inbox')",
            new { ids, state, now = Db.Now() });
    }

    public async Task<bool> Delete(long id)
    {
        using var c = db.Open();
        using var tx = c.BeginTransaction();
        await c.ExecuteAsync("DELETE FROM documents_fts WHERE rowid = @id", new { id }, tx);
        var n = await c.ExecuteAsync("DELETE FROM documents WHERE id = @id", new { id }, tx);
        tx.Commit();
        return n > 0;
    }

    /// <summary>Documents a restart interrupted: they go back in the queue.</summary>
    public async Task<IReadOnlyList<long>> Unfinished()
    {
        using var c = db.Open();
        await c.ExecuteAsync("UPDATE documents SET status = 'queued' WHERE status = 'processing'");
        return (await c.QueryAsync<long>("SELECT id FROM documents WHERE status = 'queued' ORDER BY id")).ToList();
    }

    /// <summary>How much there is, and how it got here, for the status page.</summary>
    public async Task<object> Totals()
    {
        using var c = db.Open();
        var t = await c.QuerySingleAsync<(int Count, int Pages, int Text, int Vision, int Phone, int Waiting, int Failed)>(
            """
            SELECT COUNT(*), COALESCE(SUM(page_count), 0),
                   COALESCE(SUM(status = 'ready' AND read_mode = 'text'), 0), COALESCE(SUM(status = 'ready' AND read_mode = 'vision'), 0),
                   COALESCE(SUM(source = 'phone'), 0),
                   COALESCE(SUM(status IN ('queued', 'processing')), 0), COALESCE(SUM(status = 'failed'), 0)
            FROM documents
            """);
        return new { t.Count, t.Pages, t.Text, t.Vision, t.Phone, t.Waiting, t.Failed };
    }

    /// <summary>Display names and page counts for a handful of documents.</summary>
    public async Task<IReadOnlyDictionary<long, (string Title, int Pages)>> Names(IEnumerable<long> ids)
    {
        using var c = db.Open();
        return (await c.QueryAsync<(long Id, string Title, int Pages)>(
                "SELECT id, COALESCE(title, original_name), page_count FROM documents WHERE id IN @ids", new { ids }))
            .ToDictionary(r => r.Id, r => (r.Title, r.Pages));
    }

    public async Task<object> Facets()
    {
        using var c = db.Open();
        var counts = await c.QuerySingleAsync<(int Inbox, int Filed, int Processing, int Failed)>(
            """
            SELECT COALESCE(SUM(state = 'inbox'), 0), COALESCE(SUM(state = 'filed'), 0),
                   COALESCE(SUM(status IN ('queued', 'processing')), 0), COALESCE(SUM(status = 'failed'), 0)
            FROM documents
            """);
        // Filed counts beside the totals: the archive lists filed documents, a search looks through all of them.
        var kinds = await c.QueryAsync<(string Kind, int Count, int Filed)>(
            "SELECT kind, COUNT(*), SUM(state = 'filed') FROM documents WHERE kind IS NOT NULL GROUP BY kind ORDER BY COUNT(*) DESC");
        var years = await c.QueryAsync<(int Year, int Count, int Filed)>(
            "SELECT CAST(substr(document_date, 1, 4) AS INTEGER), COUNT(*), SUM(state = 'filed') FROM documents WHERE document_date IS NOT NULL GROUP BY 1 ORDER BY 1 DESC");
        return new
        {
            counts.Inbox, counts.Filed, counts.Processing, counts.Failed,
            Kinds = kinds.Select(k => new { k.Kind, k.Count, k.Filed }),
            Years = years.Select(y => new { y.Year, y.Count, y.Filed }),
        };
    }
}
