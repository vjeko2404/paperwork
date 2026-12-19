using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Paperwork.Data;
using Paperwork.Status;

namespace Paperwork.Reading;

/// <summary>What the owner's setup tells the model so it files like the owner would.</summary>
public record ReadingContext(
    IReadOnlyList<CategoryDto> Categories, IReadOnlyList<string> Correspondents, string Profile, string Language);

/// <summary>The model's description of a document, cleaned up but not yet tied to database rows.</summary>
public record Described(
    string? Title, string? Kind, string? Correspondent, string? Recipient, string? DocumentDate, string? Language,
    double? Amount, string? Currency, string? AmountDirection, string? AmountLabel, string? DueDate,
    IReadOnlyList<Reference> References, string? Category, string? Action, string? Summary);

public record Reading(string Mode, IReadOnlyList<string> Pages, Described Described, double Cost);

/// <summary>Which document is being read and why ("reading" or "reread"), so each request can be billed to it.</summary>
public record ReadJob(long DocumentId, string Purpose)
{
    public ModelCall Call(string mode, int pages) => new(DocumentId, Purpose, mode, pages);
}

/// <summary>Turns a document into page text plus a description. Two routes:
/// "text"   — the PDF carries trustworthy text; the model only describes it (cheap).
/// "vision" — the model reads the page images and transcribes them as well.</summary>
public partial class Reader(OpenRouter llm)
{
    /// <summary>Up to this many pages go to the model in one request. Longer documents are
    /// transcribed in batches and described from the transcription afterwards.</summary>
    private const int PagesPerRequest = 10;

    private const string TranscriptionRules = """
        Transcription rules:
        - Copy every number, date, name, address, IBAN and reference exactly as printed. These are what people search for, and a silently "corrected" digit is worse than a gap. If something cannot be read, write [unleserlich] in its place and move on; never guess.
        - Keep printed spelling, including mistakes. Keep the original language; do not translate.
        - Use Markdown structure where the page has it: headings, lists, and Markdown tables for tabular data. Keep the reading order a person would follow.
        - Mark handwriting as _[handschriftlich: text]_. Mention stamps, signatures and logos briefly in brackets, for example [Stempel: Finanzamt Singen] or [Unterschrift]. Skip purely decorative elements.
        - Do not add commentary, summaries or explanations inside the transcription.
        """;

    private const string Intro = """
        You are the reading step of a personal document archive. Someone scans or uploads their paper mail and records (invoices, letters from authorities, contracts, payslips, certificates), and what you produce is what makes each document searchable and easy to deal with later. The original is kept, so accuracy matters more than polish. The documents are mostly German, some Croatian, occasionally English.
        """;

    private const string MetadataShape = """
        <metadata>
        {
          "title": "short descriptive title in the document's language, as a person would name the file",
          "kind": "one of: invoice, receipt, letter, contract, statement, payslip, tax_notice, certificate, school_report, form, insurance_policy, report, other",
          "correspondent": "the organisation or person that issued or sent it; use the exact name from the known correspondents when it is one of them, otherwise a short common name without legal form or address",
          "recipient": "who it is addressed to or about",
          "document_date": "YYYY-MM-DD, the date printed on the document",
          "language": "ISO 639-1 code of the document",
          "amount": {"value": 0.00, "currency": "EUR", "direction": "owe | receive | info", "label": "what the amount is, e.g. invoice total"},
          "due_date": "YYYY-MM-DD",
          "references": [{"label": "e.g. Rechnungsnummer", "value": "..."}],
          "category": "the best-fitting category name from the owner's list, or null if none fits",
          "action": "what the owner has to do and by when, or null if nothing",
          "summary": "one or two sentences"
        }
        </metadata>
        """;

    private const string MetadataRules = """
        Describe the document in a metadata object. Base it only on what the document says; use null for anything it does not state.
        - amount is the one figure the owner would want to see in a list: what they have to pay ("owe"), what they are paid or refunded ("receive"), or a figure that is only for information ("info", for example a balance or an annual total). Use null when the document has no such figure. value is a plain number.
        - references are the identifiers someone would quote or search for: invoice, customer, contract, policy, tax and file numbers, IBANs.
        - Write "action" and "summary" in the language named under "Write in". Everything else stays in the document's language.
        """;

    private static string VisionSystem => $"""
        {Intro}

        You are given the page images of one document. First transcribe every page faithfully, then describe the document.

        {TranscriptionRules}

        {MetadataRules}

        Answer in exactly this shape and nothing else:

        <page n="1">
        ...Markdown of page 1...
        </page>
        <page n="2">
        ...
        </page>
        {MetadataShape}
        """;

    private static string TranscribeSystem => $"""
        {Intro}

        You are given some consecutive page images of one longer document. Transcribe every page faithfully.

        {TranscriptionRules}

        Answer in exactly this shape and nothing else, numbering the pages as the request tells you:

        <page n="1">
        ...Markdown of that page...
        </page>
        """;

    private static string TextSystem => $"""
        {Intro}

        You are given the text of one document, page by page. It is already stored, so do not repeat it.

        {MetadataRules}

        Answer in exactly this shape and nothing else:

        {MetadataShape}
        """;

    public async Task<Reading> FromText(ReadJob job, string model, IReadOnlyList<string> pageTexts, ReadingContext context, CancellationToken ct)
    {
        var (described, cost) = await Describe(job.Call("text", pageTexts.Count), model, pageTexts, context, ct);
        return new Reading("text", pageTexts.Select(TextLayer.AsMarkdown).ToList(), described, cost);
    }

    public async Task<Reading> FromImages(ReadJob job, string model, IReadOnlyList<string> pageImages, ReadingContext context, CancellationToken ct)
    {
        if (pageImages.Count <= PagesPerRequest)
        {
            var prompt = $"This document has {pageImages.Count} page(s), shown above in order.\n\n{Describe(context)}";
            var answer = await llm.Ask(job.Call("vision", pageImages.Count), model, VisionSystem, pageImages, prompt, 6000 + 4000 * pageImages.Count, ct);
            return new Reading("vision", ParsePages(answer.Text, 1, pageImages.Count), ParseMetadata(answer.Text), answer.Cost);
        }

        var pages = new List<string>();
        double total = 0;
        for (var start = 0; start < pageImages.Count; start += PagesPerRequest)
        {
            var batch = pageImages.Skip(start).Take(PagesPerRequest).ToList();
            var prompt = $"These are pages {start + 1} to {start + batch.Count} of a {pageImages.Count}-page document, in order. Number them {start + 1} to {start + batch.Count}.";
            var answer = await llm.Ask(job.Call("vision", batch.Count), model, TranscribeSystem, batch, prompt, 4000 + 4000 * batch.Count, ct);
            pages.AddRange(ParsePages(answer.Text, start + 1, batch.Count));
            total += answer.Cost;
        }
        // The pages were already counted with their transcription; describing them adds none.
        var (described, cost) = await Describe(job.Call("vision", 0), model, pages, context, ct);
        return new Reading("vision", pages, described, total + cost);
    }

    private async Task<(Described, double)> Describe(ModelCall call, string model, IReadOnlyList<string> pageTexts, ReadingContext context, CancellationToken ct)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < pageTexts.Count; i++)
            sb.Append($"<page n=\"{i + 1}\">\n{pageTexts[i]}\n</page>\n");
        var text = sb.ToString();
        // A description needs the beginning (who, what, when) and the end (totals, deadlines), not all of a long report.
        const int head = 60_000, tail = 30_000;
        if (text.Length > head + tail)
            text = text[..head] + "\n\n[… middle of the document left out …]\n\n" + text[^tail..];

        var answer = await llm.Ask(call, model, TextSystem, [], $"{text}\n{Describe(context)}", 4000, ct);
        return (ParseMetadata(answer.Text), answer.Cost);
    }

    private static string Describe(ReadingContext context)
    {
        var sb = new StringBuilder();
        sb.AppendLine("Write in: " + context.Language switch { "de" => "German", "hr" => "Croatian", _ => "English" });
        if (!string.IsNullOrWhiteSpace(context.Profile))
            sb.AppendLine().AppendLine("About the owner and their household:").AppendLine(context.Profile.Trim());
        sb.AppendLine().AppendLine("The owner's categories:");
        if (context.Categories.Count == 0)
            sb.AppendLine("(none yet; use null)");
        foreach (var c in context.Categories)
            sb.AppendLine(string.IsNullOrWhiteSpace(c.Description) ? $"- {c.Name}" : $"- {c.Name}: {c.Description.Trim()}");
        if (context.Correspondents.Count > 0)
            sb.AppendLine().AppendLine("Known correspondents:").AppendLine(string.Join("; ", context.Correspondents));
        return sb.ToString();
    }

    [GeneratedRegex(@"<page\s+n=""?(\d+)""?\s*>(.*?)</page>", RegexOptions.Singleline)]
    private static partial Regex PageBlock();

    [GeneratedRegex(@"<metadata>(.*?)(</metadata>|\z)", RegexOptions.Singleline)]
    private static partial Regex MetadataBlock();

    private static List<string> ParsePages(string answer, int first, int count)
    {
        var pages = Enumerable.Repeat("", count).ToArray();
        var found = 0;
        foreach (Match m in PageBlock().Matches(answer))
        {
            var i = int.Parse(m.Groups[1].Value) - first;
            if (i < 0 || i >= count)
                continue;
            pages[i] = m.Groups[2].Value.Trim('\n', '\r', ' ');
            found++;
        }
        if (found == 0)
            throw new ReadingException("The model's answer did not contain the page text");
        return pages.ToList();
    }

    private static Described ParseMetadata(string answer)
    {
        var block = MetadataBlock().Match(answer);
        var json = block.Success ? block.Groups[1].Value : answer;
        int a = json.IndexOf('{'), b = json.LastIndexOf('}');
        if (a < 0 || b <= a)
            throw new ReadingException("The model's answer did not contain the description");
        JsonDocument doc;
        try
        {
            doc = JsonDocument.Parse(json[a..(b + 1)], new JsonDocumentOptions { AllowTrailingCommas = true, CommentHandling = JsonCommentHandling.Skip });
        }
        catch (JsonException)
        {
            throw new ReadingException("The model's description could not be understood");
        }

        using (doc)
        {
            var m = doc.RootElement;
            if (m.ValueKind != JsonValueKind.Object)
                throw new ReadingException("The model's description could not be understood");

            double? amount = null;
            string? currency = null, direction = null, label = null;
            if (m.TryGetProperty("amount", out var am) && am.ValueKind == JsonValueKind.Object)
            {
                amount = Number(am, "value");
                if (amount is not null)
                {
                    currency = Str(am, "currency", 8)?.ToUpperInvariant();
                    direction = Str(am, "direction", 10)?.ToLowerInvariant();
                    if (direction is not ("owe" or "receive" or "info"))
                        direction = "info";
                    label = Str(am, "label", 200) ?? Str(am, "what", 200);
                }
            }

            var refs = new List<Reference>();
            if (m.TryGetProperty("references", out var rs) && rs.ValueKind == JsonValueKind.Array)
                foreach (var r in rs.EnumerateArray().Where(r => r.ValueKind == JsonValueKind.Object).Take(40))
                    if (Str(r, "value", 200) is { } value)
                        refs.Add(new Reference(Str(r, "label", 100) ?? "", value));

            var kind = Str(m, "kind", 30)?.ToLowerInvariant().Replace(' ', '_');
            return new Described(
                Str(m, "title", 200), kind is null ? null : DocMapping.Kinds.Contains(kind) ? kind : "other",
                Str(m, "correspondent", 200), Str(m, "recipient", 200), Date(m, "document_date"),
                Str(m, "language", 5)?.ToLowerInvariant(), amount, currency, direction, label, Date(m, "due_date"),
                refs, Str(m, "category", 100) ?? Str(m, "folder", 100), Str(m, "action", 500), Str(m, "summary", 1000));
        }
    }

    private static string? Str(JsonElement obj, string name, int max)
    {
        if (!obj.TryGetProperty(name, out var v))
            return null;
        var s = v.ValueKind switch
        {
            JsonValueKind.String => v.GetString(),
            JsonValueKind.Number => v.GetRawText(),
            _ => null,
        };
        s = s?.Trim();
        if (string.IsNullOrEmpty(s) || s.Equals("null", StringComparison.OrdinalIgnoreCase))
            return null;
        return s.Length > max ? s[..max] : s;
    }

    private static string? Date(JsonElement obj, string name) =>
        Str(obj, name, 10) is { } s && DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _) ? s : null;

    /// <summary>Accepts 1234.5, "1234.50", "1.234,50" and "1,234.50".</summary>
    private static double? Number(JsonElement obj, string name)
    {
        if (!obj.TryGetProperty(name, out var v))
            return null;
        if (v.ValueKind == JsonValueKind.Number)
            return v.GetDouble();
        if (v.ValueKind != JsonValueKind.String)
            return null;
        var s = new string(v.GetString()!.Where(c => char.IsDigit(c) || c is '.' or ',' or '-').ToArray());
        int dot = s.LastIndexOf('.'), comma = s.LastIndexOf(',');
        if (comma > dot)
            s = s.Replace(".", "").Replace(',', '.');
        else
            s = s.Replace(",", "");
        return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? d : null;
    }
}
