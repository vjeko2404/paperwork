using System.Text.Json;

namespace Paperwork.Data;

/// <summary>A documents row, plus the joined names the list and detail views need.</summary>
public class DocRow
{
    public long Id { get; set; }
    public string Sha256 { get; set; } = "";
    public string OriginalName { get; set; } = "";
    public string Source { get; set; } = "";
    public string Status { get; set; } = "";
    public string? Error { get; set; }
    public string State { get; set; } = "inbox";
    public int PageCount { get; set; }
    public string? PageTurns { get; set; }
    public string ReadWith { get; set; } = "reading";
    public string? ReadMode { get; set; }
    public string? ReadModel { get; set; }
    public string? ReadAt { get; set; }
    public double? CostUsd { get; set; }
    public string? Title { get; set; }
    public string? Kind { get; set; }
    public long? CorrespondentId { get; set; }
    public long? CategoryId { get; set; }
    public string? Recipient { get; set; }
    public string? DocumentDate { get; set; }
    public string? Language { get; set; }
    public double? Amount { get; set; }
    public string? Currency { get; set; }
    public string? AmountLabel { get; set; }
    public string? AmountDirection { get; set; }
    public string? DueDate { get; set; }
    public string? Action { get; set; }
    public string? Summary { get; set; }
    public string? ReferencesJson { get; set; }
    public string? FlagsJson { get; set; }
    public string? Notes { get; set; }
    public string CreatedAt { get; set; } = "";
    public string UpdatedAt { get; set; } = "";
    public string? CorrespondentName { get; set; }
    public string? CategoryName { get; set; }
    public string? CategoryColor { get; set; }
    public string? Snippet { get; set; }
}

public record NamedRef(long Id, string Name);
public record CategoryRef(long Id, string Name, string? Color);
public record Flag(string Code, string? Detail);
public record Reference(string Label, string Value);
public record PageDto(int N, string Markdown);

public record DocumentSummary(
    long Id, string? Title, string OriginalName, string Status, string? Error, string State, string? Kind,
    NamedRef? Correspondent, CategoryRef? Category, string? DocumentDate, double? Amount, string? Currency,
    string? AmountDirection, string? DueDate, string? Action, string? Summary, int PageCount,
    IReadOnlyDictionary<int, int> PageTurns, IReadOnlyList<Flag> Flags, string CreatedAt, string? Snippet);

public record DocumentDetail(
    long Id, string? Title, string OriginalName, string Status, string? Error, string State, string? Kind,
    NamedRef? Correspondent, CategoryRef? Category, string? DocumentDate, double? Amount, string? Currency,
    string? AmountDirection, string? DueDate, string? Action, string? Summary, int PageCount,
    IReadOnlyDictionary<int, int> PageTurns, IReadOnlyList<Flag> Flags, string CreatedAt, string? Snippet,
    string? Recipient, string? Language, string? AmountLabel, IReadOnlyList<Reference> References, string? Notes,
    string? ReadMode, string? ReadModel, string? ReadAt, double? CostUsd, double? CostEur, IReadOnlyList<PageDto> Pages);

public static class DocMapping
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static readonly string[] Kinds =
    [
        "invoice", "receipt", "letter", "contract", "statement", "payslip", "tax_notice", "certificate",
        "school_report", "form", "insurance_policy", "report", "other",
    ];

    public static List<T> ParseList<T>(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return [];
        try { return JsonSerializer.Deserialize<List<T>>(json, Json) ?? []; }
        catch (JsonException) { return []; }
    }

    /// <summary>Degrees clockwise by page number, for the pages that are turned; the others are upright.</summary>
    public static Dictionary<int, int> ParseTurns(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return [];
        try { return JsonSerializer.Deserialize<Dictionary<int, int>>(json, Json) ?? []; }
        catch (JsonException) { return []; }
    }

    /// <summary>Flags stored by the reading step, plus the ones that follow from the row as it is
    /// now (so they disappear the moment the owner fills the gap).</summary>
    public static List<Flag> Flags(DocRow d)
    {
        var flags = ParseList<Flag>(d.FlagsJson);
        if (d.Status != "ready")
            return flags;
        if (d.CategoryId is null)
            flags.Add(new Flag("no_category", null));
        if (d.DocumentDate is null)
            flags.Add(new Flag("date_missing", null));
        else if (string.CompareOrdinal(d.DocumentDate, DateTime.UtcNow.AddDays(1).ToString("yyyy-MM-dd")) > 0)
            flags.Add(new Flag("future_date", d.DocumentDate));
        return flags;
    }

    public static DocumentSummary ToSummary(this DocRow d) => new(
        d.Id, d.Title, d.OriginalName, d.Status, d.Error, d.State, d.Kind,
        d.CorrespondentId is { } c ? new NamedRef(c, d.CorrespondentName ?? "") : null,
        d.CategoryId is { } k ? new CategoryRef(k, d.CategoryName ?? "", d.CategoryColor) : null,
        d.DocumentDate, d.Amount, d.Currency, d.AmountDirection, d.DueDate, d.Action, d.Summary, d.PageCount,
        ParseTurns(d.PageTurns), Flags(d), d.CreatedAt, d.Snippet);

    public static DocumentDetail ToDetail(this DocRow d, IReadOnlyList<PageDto> pages, double? costEur)
    {
        var s = d.ToSummary();
        return new(
            s.Id, s.Title, s.OriginalName, s.Status, s.Error, s.State, s.Kind, s.Correspondent, s.Category,
            s.DocumentDate, s.Amount, s.Currency, s.AmountDirection, s.DueDate, s.Action, s.Summary, s.PageCount,
            s.PageTurns, s.Flags, s.CreatedAt, s.Snippet,
            d.Recipient, d.Language, d.AmountLabel, ParseList<Reference>(d.ReferencesJson), d.Notes,
            d.ReadMode, d.ReadModel, d.ReadAt, d.CostUsd, d.CostUsd is null ? null : costEur, pages);
    }
}

/// <summary>An API error the client can translate: a stable code plus an English fallback.</summary>
public class ApiException(int status, string code, string message) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;

    public static ApiException NotFound(string what = "Not found") => new(404, "not_found", what);
    public static ApiException Bad(string message) => new(400, "bad_request", message);
}
