using System.Xml.Linq;

namespace Starlights.Modules.Elements.Data;

/// <summary>
/// The official books released since the 2024 rules, from their Aurora <c>Source</c> elements: what tells which rules a
/// book follows when its name doesn't (<c>BookRules</c>).
/// </summary>
public static class RevisedBooks
{
    // the release of the 2024 Player's Handbook; every official book since is written for it
    private const string Since = "20240917";

    /// <summary>The book a <c>Source</c> element names when it is official, not playtest, and released since then; else null.</summary>
    public static string? BookOf(string rawXml)
    {
        XElement element;
        try
        {
            element = XElement.Parse(rawXml);
        }
        catch (System.Xml.XmlException)
        {
            return null;
        }
        string? Setter(string name) => element.Element("setters")?.Elements("set")
            .FirstOrDefault(s => string.Equals((string?)s.Attribute("name"), name, StringComparison.OrdinalIgnoreCase))?.Value.Trim();
        bool Says(string name) => string.Equals(Setter(name), "true", StringComparison.OrdinalIgnoreCase);
        var name = ((string?)element.Attribute("name"))?.Trim();
        var release = Setter("release");
        return !string.IsNullOrEmpty(name) && Says("official") && !Says("playtest") && release?.Length == 8 && release.All(char.IsAsciiDigit)
            && string.CompareOrdinal(release, Since) >= 0 ? name : null;
    }

    /// <summary>Their names, in any capitals.</summary>
    public static async Task<HashSet<string>> NamesAsync(IElementsRepository repository) =>
        (await repository.GetAuroraSourceElementsXmlAsync()).Select(BookOf).OfType<string>().ToHashSet(StringComparer.OrdinalIgnoreCase);
}
