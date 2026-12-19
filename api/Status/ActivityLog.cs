using System.Text.Json;
using Dapper;
using Paperwork.Data;

namespace Paperwork.Status;

public record LogEntry(long Id, string At, string Level, string Event, long? DocumentId, bool DocumentExists, string? Subject, JsonElement? Detail);

/// <summary>The app's own diary: documents arriving, being read, failing, being deleted, plus the
/// few things worth knowing about the server (sign-ins, tokens, model changes, restarts). Each
/// entry is an event code with its facts as JSON; the web app turns that into a sentence in the
/// owner's language. Writing an entry never fails the work it describes.</summary>
public class ActivityLog(Db db, ILogger<ActivityLog> log)
{
    /// <summary>The diary is for looking back a few months, not for keeping forever.</summary>
    private const int Keep = 5000;
    private int _written;

    public void Info(string evt, long? documentId = null, string? subject = null, object? detail = null) => Write("info", evt, documentId, subject, detail);
    public void Warn(string evt, long? documentId = null, string? subject = null, object? detail = null) => Write("warn", evt, documentId, subject, detail);
    public void Error(string evt, long? documentId = null, string? subject = null, object? detail = null) => Write("error", evt, documentId, subject, detail);

    private void Write(string level, string evt, long? documentId, string? subject, object? detail)
    {
        try
        {
            using var c = db.Open();
            c.Execute(
                "INSERT INTO log (at, level, event, document_id, subject, detail) VALUES (@at, @level, @evt, @documentId, @subject, @detail)",
                new
                {
                    at = Db.Now(), level, evt, documentId, subject,
                    detail = detail is null ? null : JsonSerializer.Serialize(detail, DocMapping.Json),
                });
            if (Interlocked.Increment(ref _written) % 200 == 1)
                c.Execute("DELETE FROM log WHERE id <= (SELECT MAX(id) FROM log) - @Keep", new { Keep });
        }
        catch (Exception e)
        {
            log.LogWarning("Could not write the activity log ({Event}): {Message}", evt, e.Message);
        }
    }

    private class Row
    {
        public long Id { get; set; }
        public string At { get; set; } = "";
        public string Level { get; set; } = "";
        public string Event { get; set; } = "";
        public long? DocumentId { get; set; }
        public long DocumentExists { get; set; }
        public string? Subject { get; set; }
        public string? Detail { get; set; }
    }

    /// <summary>Newest first. `before` continues an earlier page; `problems` leaves out plain information.</summary>
    public async Task<(IReadOnlyList<LogEntry> Items, bool HasMore)> List(int limit, long? before, bool problems)
    {
        using var c = db.Open();
        var rows = (await c.QueryAsync<Row>(
            """
            SELECT l.id, l.at, l.level, l.event, l.document_id, l.subject, l.detail,
                   EXISTS (SELECT 1 FROM documents d WHERE d.id = l.document_id) AS document_exists
            FROM log l
            WHERE (@before IS NULL OR l.id < @before) AND (@problems = 0 OR l.level <> 'info')
            ORDER BY l.id DESC LIMIT @take
            """,
            new { before, problems = problems ? 1 : 0, take = limit + 1 })).ToList();
        var items = rows.Take(limit)
            .Select(r => new LogEntry(r.Id, r.At, r.Level, r.Event, r.DocumentId, r.DocumentExists != 0, r.Subject, Parse(r.Detail)))
            .ToList();
        return (items, rows.Count > limit);
    }

    private static JsonElement? Parse(string? json)
    {
        if (string.IsNullOrEmpty(json))
            return null;
        try { return JsonDocument.Parse(json).RootElement.Clone(); }
        catch (JsonException) { return null; }
    }
}
