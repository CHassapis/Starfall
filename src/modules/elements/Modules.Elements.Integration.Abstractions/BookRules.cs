using System.Text.RegularExpressions;

namespace Starlights.Modules.Elements.Integration;

/// <summary>
/// Which rules a book follows: "2024" or "2014". The revised core books say so in their names ("Player's Handbook
/// (2024)", "Monster Manual (2025)"), and so do playtest books written for them ("… (2024 rules)"). The official books
/// after them don't (Eberron: Forge of the Artificer, Forgotten Realms: Heroes of Faerûn): those are known by their
/// release date (<see cref="IElementsModuleQueries.GetRevisedBooks"/>). Everything else, third-party books and homebrew
/// too, counts as 2014 unless its name says otherwise.
/// </summary>
public static partial class BookRules
{
    public const string Original = "2014";
    public const string Revised = "2024";

    [GeneratedRegex(@"\((?:202[4-9]|20[3-9]\d)(?: rules)?\)", RegexOptions.IgnoreCase)]
    private static partial Regex RevisedName();

    /// <summary>The rules of a book, given the later books known by their release date.</summary>
    public static string Of(string? book, IReadOnlySet<string> revisedBooks) =>
        !string.IsNullOrWhiteSpace(book) && (RevisedName().IsMatch(book) || revisedBooks.Contains(book.Trim())) ? Revised : Original;
}
