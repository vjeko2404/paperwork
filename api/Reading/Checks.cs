using System.Numerics;
using System.Text.RegularExpressions;
using Paperwork.Data;

namespace Paperwork.Reading;

/// <summary>Things about a reading that can be checked without trusting the model's own opinion
/// of itself (asking it how sure it is turned out to be a poor signal). Each one becomes a flag
/// that tells the owner where a second look is worth it.</summary>
public static partial class Checks
{
    // IBAN lengths of the countries this household's paperwork realistically comes from.
    private static readonly Dictionary<string, int> IbanLength = new()
    {
        ["DE"] = 22, ["HR"] = 21, ["AT"] = 20, ["CH"] = 21, ["NL"] = 18, ["FR"] = 27, ["IT"] = 27, ["ES"] = 24,
        ["BE"] = 16, ["LU"] = 20, ["SI"] = 19, ["BA"] = 20, ["RS"] = 22, ["HU"] = 28, ["PL"] = 28, ["CZ"] = 24,
        ["GB"] = 22, ["IE"] = 22, ["DK"] = 18, ["SE"] = 24, ["LI"] = 21, ["LT"] = 20,
    };

    [GeneratedRegex(@"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b")]
    private static partial Regex IbanCandidate();

    public static List<Flag> Run(string mode, IReadOnlyList<string> pages, bool newCorrespondent)
    {
        var flags = new List<Flag>();
        var text = string.Join("\n", pages);

        // An IBAN carries its own check digits, so a misread digit shows.
        var bad = IbanCandidate().Matches(text)
            .Select(m => m.Value.Replace(" ", ""))
            // "DE05XXXXXXXXXXXXXX6406" is an IBAN the sender masked on purpose, not a misreading.
            .Where(c => !c.Contains("XXX") && IbanLength.TryGetValue(c[..2], out var len) && c.Length == len && !IbanValid(c))
            .Distinct().ToList();
        if (bad.Count > 0)
            flags.Add(new Flag("iban_checksum", string.Join(", ", bad)));

        if (mode == "vision")
        {
            var unreadable = Regex.Matches(text, @"\[unleserlich\]", RegexOptions.IgnoreCase).Count;
            if (unreadable > 0)
                flags.Add(new Flag("unreadable", unreadable.ToString()));
            if (text.Contains("[handschriftlich", StringComparison.OrdinalIgnoreCase))
                flags.Add(new Flag("handwriting", null));
        }

        if (newCorrespondent)
            flags.Add(new Flag("new_correspondent", null));
        return flags;
    }

    /// <summary>ISO 13616: move the first four characters to the end, letters become 10..35, the number mod 97 must be 1.</summary>
    public static bool IbanValid(string iban)
    {
        var digits = string.Concat((iban[4..] + iban[..4]).Select(c => char.IsDigit(c) ? c.ToString() : (c - 'A' + 10).ToString()));
        return BigInteger.Parse(digits) % 97 == 1;
    }
}
