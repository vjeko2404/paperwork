using System.Text.RegularExpressions;

namespace Paperwork.Reading;

/// <summary>Decides whether a PDF's own text can be trusted. A born-digital PDF usually carries
/// exact text, which makes reading it free. But some generators (a whole decade of one bank's
/// statements, for instance) embed a broken font map, and the extracted text is gibberish such as
/// "hontoauszug vom 04KNOKO0NV". When in doubt we say no and the page images are read instead.</summary>
public static partial class TextLayer
{
    private static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase)
    {
        // German
        "der", "die", "das", "und", "oder", "nicht", "mit", "für", "auf", "aus", "bei", "nach", "über", "unter", "zum", "zur",
        "des", "dem", "den", "ein", "eine", "einer", "eines", "ist", "sind", "wird", "werden", "wurde", "haben", "hat", "sie",
        "wir", "ihr", "ihre", "ihnen", "bitte", "von", "vom", "bis", "als", "auch", "nur", "noch", "wie", "was", "wenn", "dass",
        "konto", "seite", "datum", "betrag", "buchung", "saldo", "herrn", "frau", "straße", "bank", "zahlung", "rechnung",
        "summe", "nummer", "telefon",
        // English
        "the", "and", "for", "with", "from", "your", "this", "that", "page", "date", "amount", "total", "number", "you", "are",
        "not", "have", "was",
        // Croatian
        "je", "za", "na", "od", "do", "se", "su", "ili", "kao", "što", "koji", "koja", "nije", "biti", "iznos", "račun", "broj",
        "ukupno", "godine",
    };

    [GeneratedRegex(@"[^\W\d_]{3,}")]
    private static partial Regex Word();

    [GeneratedRegex(@"\p{Ll}\p{Lu}")]
    private static partial Regex Hump();

    /// <summary>True when every page has real text and the text looks like language.</summary>
    public static bool IsUsable(IReadOnlyList<string> pages)
    {
        if (pages.Count == 0 || pages.Any(p => p.Count(c => !char.IsWhiteSpace(c)) < 80))
            return false; // an empty page is a scan, or a picture of text, inside an otherwise digital PDF

        var words = Word().Matches(string.Join('\n', pages)).Select(m => m.Value).ToList();
        if (words.Count < 30)
            return false;

        // Share of very common words. Gibberish has almost none.
        var common = words.Count(Common.Contains) / (double)words.Count;
        // Share of words with a capital in the middle ("aBmrivatJ"). A broken font map shifts letter
        // case at random; in real text this stays under 3 %, in broken text it is 8 % and up.
        var humps = words.Count(w => Hump().IsMatch(w)) / (double)words.Count;

        return common >= 0.05 && humps <= 0.04;
    }

    [GeneratedRegex(@" {4,}")]
    private static partial Regex WideGap();

    /// <summary>A page of extracted text as it is stored and shown: the exact characters, line by
    /// line, inside a code fence so the lines survive Markdown rendering. Nothing is retyped by a
    /// model, so nothing can be mistyped. The wide gaps pdftotext uses to mimic the page layout are
    /// narrowed: a table row stays one row, but the page no longer needs a 200-column screen.</summary>
    public static string AsMarkdown(string pageText)
    {
        var kept = new List<string>();
        var blank = 0;
        foreach (var raw in pageText.Replace("\r", "").Split('\n'))
        {
            var line = WideGap().Replace(raw.Trim(), "   ").Replace("```", "'''");
            blank = line.Length == 0 ? blank + 1 : 0;
            if (blank <= 1)
                kept.Add(line);
        }
        return "```\n" + string.Join('\n', kept).Trim('\n') + "\n```";
    }
}
