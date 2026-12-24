using AwesomeAssertions;
using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Tests;

/// <summary>Which rules a book follows: by its name, or by the release date in its Aurora Source element.</summary>
[TestClass]
public class BookRulesTests
{
    private static string Source(string name, string release, string official = "true", string? playtest = null) => $"""
        <element name="{name}" type="Source" source="Core" id="ID_TEST_SOURCE">
          <setters><set name="official">{official}</set><set name="release">{release}</set>{(playtest is null ? "" : $"""<set name="playtest">{playtest}</set>""")}</setters>
        </element>
        """;

    [TestMethod]
    [DataRow("Player’s Handbook (2024)", "2024")]
    [DataRow("Monster Manual (2025)", "2024")]
    [DataRow("Unearthed Arcana 2026: Test Options (2024 rules)", "2024")]
    [DataRow("later book", "2024")] // any capitals
    [DataRow("Player’s Handbook", "2014")]
    [DataRow("Unearthed Arcana 2026: Test Options", "2014")]
    [DataRow("Tales of 2024", "2014")]
    [DataRow("", "2014")]
    [DataRow(null, "2014")]
    public void ABooksRules_ComeFromItsName_OrFromTheBooksReleasedSince(string? book, string rules) =>
        BookRules.Of(book, new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Later Book" }).Should().Be(rules);

    [TestMethod]
    public void OnlyOfficialBooksReleasedSinceThe2024Rules_AreFoundByDate()
    {
        RevisedBooks.BookOf(Source("Later Book", "20251209")).Should().Be("Later Book");
        RevisedBooks.BookOf(Source("The Handbook Itself", "20240917")).Should().Be("The Handbook Itself");
        RevisedBooks.BookOf(Source("Earlier Book", "20240716")).Should().BeNull();
        RevisedBooks.BookOf(Source("Third Party", "20251209", official: "false")).Should().BeNull("its rules are its own business");
        RevisedBooks.BookOf(Source("Playtest", "20251209", playtest: "true")).Should().BeNull();
        RevisedBooks.BookOf(Source("Undated", "soon")).Should().BeNull();
        RevisedBooks.BookOf("""<element name="No setters" type="Source" />""").Should().BeNull();
        RevisedBooks.BookOf("not xml").Should().BeNull();
    }
}
