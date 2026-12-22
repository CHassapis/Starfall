using System.Xml.Linq;

namespace Starlights.Modules.Elements.Data;

/// <summary>
/// Which group of the Sources list a book belongs to: the content folder most of its elements come from (core,
/// supplements, homebrew, …), except that a book whose Aurora <c>Source</c> element says it is playtest material
/// (<c>&lt;set name="playtest"&gt;true&lt;/set&gt;</c>, as Aurora's Unearthed Arcana books do) is always filed under
/// "unearthed-arcana" — switched off for new characters and labelled "Playtest material, not final rules" — even when
/// its file sits in the homebrew folder (a group's private copy of a playtest document).
/// </summary>
public static class SourceBookGroups
{
    /// <summary>The group playtest books are filed under.</summary>
    public const string Playtest = "unearthed-arcana";

    /// <summary>The book a <c>Source</c> element names when its setters mark it as playtest material, else null.</summary>
    public static string? PlaytestBookOf(string rawXml)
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

        var playtest = element.Element("setters")?.Elements("set")
            .Any(s => string.Equals((string?)s.Attribute("name"), "playtest", StringComparison.OrdinalIgnoreCase)
                && string.Equals(s.Value.Trim(), "true", StringComparison.OrdinalIgnoreCase)) == true;
        var name = ((string?)element.Attribute("name"))?.Trim();
        return playtest && !string.IsNullOrEmpty(name) ? name : null;
    }

    /// <summary>The books whose Aurora Source element marks them as playtest material.</summary>
    public static async Task<List<string>> PlaytestBooksAsync(IElementsRepository repository) =>
        [.. (await repository.GetAuroraSourceElementsXmlAsync()).Select(PlaytestBookOf).OfType<string>()];

    /// <summary>
    /// The group of each book (case-insensitive by name): the top folder most of its elements come from, or
    /// <see cref="Playtest"/> for a playtest book.
    /// </summary>
    public static Dictionary<string, string> Of(IEnumerable<(string? Source, string File)> rows, IReadOnlyCollection<string> playtestBooks)
    {
        var playtest = new HashSet<string>(playtestBooks, StringComparer.OrdinalIgnoreCase);
        return rows
            .Where(r => !string.IsNullOrWhiteSpace(r.Source))
            // the same book can be spelled with different capitals in different files
            .GroupBy(r => r.Source!, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g => playtest.Contains(g.Key) ? Playtest : g.GroupBy(r => r.File.Split('/')[0]).OrderByDescending(f => f.Count()).First().Key,
                StringComparer.OrdinalIgnoreCase);
    }
}
