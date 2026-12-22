using Starlights.Modules.Elements.Data;

namespace Starlights.Modules.Elements.Tests;

[TestClass]
public class SourceBookGroupsTests
{
    private const string PlaytestSource = """
        <element name="Synthetic Playtest Book" type="Source" source="Core" id="ID_TEST_SOURCE_PLAYTEST">
          <setters>
            <set name="abbreviation">SPB</set>
            <set name="official">true</set>
            <set name="playtest">true</set>
          </setters>
        </element>
        """;

    [TestMethod]
    public void A_source_element_marked_playtest_names_its_book()
    {
        Assert.AreEqual("Synthetic Playtest Book", SourceBookGroups.PlaytestBookOf(PlaytestSource));
    }

    [TestMethod]
    public void A_source_element_without_the_playtest_setter_or_with_false_names_none()
    {
        Assert.IsNull(SourceBookGroups.PlaytestBookOf("""<element name="Book" type="Source"><setters><set name="official">true</set></setters></element>"""));
        Assert.IsNull(SourceBookGroups.PlaytestBookOf("""<element name="Book" type="Source"><setters><set name="playtest">false</set></setters></element>"""));
        Assert.IsNull(SourceBookGroups.PlaytestBookOf("""<element name="Book" type="Source" />"""));
        Assert.IsNull(SourceBookGroups.PlaytestBookOf("not xml"));
    }

    [TestMethod]
    public void A_book_goes_to_the_folder_most_of_its_elements_come_from()
    {
        var groups = SourceBookGroups.Of(
            [("Book A", "core/a.xml"), ("Book A", "core/b.xml"), ("book a", "homebrew/c.xml"), ("Book B", "homebrew/d.xml"), (null, "core/e.xml")],
            []);

        Assert.AreEqual("core", groups["Book A"]);
        Assert.AreEqual("core", groups["BOOK A"]);
        Assert.AreEqual("homebrew", groups["Book B"]);
        Assert.AreEqual(2, groups.Count);
    }

    [TestMethod]
    public void A_playtest_book_is_filed_under_unearthed_arcana_wherever_its_files_live()
    {
        var groups = SourceBookGroups.Of(
            [("Synthetic Playtest Book", "homebrew/ua.xml"), ("Synthetic Playtest Book", "homebrew/ua2.xml"), ("Private Homebrew", "homebrew/mine.xml"), ("Open PR Playtest", "pull-requests/pr-1/x.xml")],
            ["Synthetic Playtest Book", "open pr playtest"]);

        Assert.AreEqual(SourceBookGroups.Playtest, groups["Synthetic Playtest Book"]);
        Assert.AreEqual(SourceBookGroups.Playtest, groups["Open PR Playtest"]);
        Assert.AreEqual("homebrew", groups["Private Homebrew"]);
    }
}
