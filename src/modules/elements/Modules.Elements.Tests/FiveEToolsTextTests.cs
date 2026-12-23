using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using AwesomeAssertions;
using Starlights.Modules.Elements.Services.FiveETools;

namespace Starlights.Modules.Elements.Tests;

/// <summary>The words of the 5etools data: its {@tags}, its blocks, its copies of other entries, its times and durations.</summary>
[TestClass]
public class FiveEToolsTextTests
{
    [TestMethod]
    public void ATag_ReadsAsInTheWebApp()
    {
        // the web app's lib/lore/tags.ts is checked against the same file
        using var file = JsonDocument.Parse(File.ReadAllText(SharedFile("src", "frontend", "apps", "builder-app", "src", "lib", "lore", "tag-cases.json")));
        var cases = file.RootElement.GetProperty("cases").EnumerateArray().Select(c => (Text: c.GetProperty("text").GetString()!, Reads: c.GetProperty("reads").GetString()!)).ToList();

        cases.Should().NotBeEmpty();
        foreach (var (text, reads) in cases)
        {
            FiveEToolsRenderer.PlainText(text).Should().Be(reads, $"that is what \"{text}\" says");
        }
    }

    [TestMethod]
    public void ATagInsideAnother_KeepsItsOwnLook()
    {
        Html("""["{@b Bold and {@i slanted}}, {@atk mw} {@hit 5}"]""")
            .Should().Be("<p><strong>Bold and <em>slanted</em></strong>, <em>Melee Weapon Attack:</em> +5</p>");
    }

    [TestMethod]
    [DataRow("a sentence put together from parts", """[{"type": "inline", "entries": ["Roll ", {"type": "dice", "toRoll": [{"number": 2, "faces": 6, "modifier": 3}]}, " and add ", {"type": "bonus", "value": 2}, "."]}]""",
        "<p>Roll 2d6 + 3 and add +2.</p>")]
    [DataRow("a formula of a class", """[{"type": "abilityDc", "name": "Trick", "attributes": ["wis"]}, {"type": "abilityAttackMod", "name": "Trick", "attributes": ["int", "cha"]}]""",
        "<p><strong>Trick save DC = 8 + your proficiency bonus + your Wisdom modifier</strong></p><p><strong>Trick attack modifier = your proficiency bonus + your Intelligence or Charisma modifier (your choice)</strong></p>")]
    [DataRow("a formula with the spellcasting ability", """[{"type": "abilityGeneric", "name": "Uses", "text": "3 +", "attributes": ["spellcasting"]}]""",
        "<p><strong>Uses = 3 + spellcasting ability modifier</strong></p>")]
    [DataRow("a named item with a mark of its own, and one that wants none", """[{"type": "list", "items": [{"type": "item", "name": "Tools:", "entry": "a hammer"}, {"type": "item", "name": "1st", "nameDot": false, "entry": "a nail"}, {"type": "item", "name": "Last", "entries": ["a", "b"]}]}]""",
        "<ul><li><strong>Tools:</strong> a hammer</li><li><strong>1st</strong> a nail</li><li><strong>Last.</strong> a<p>b</p></li></ul>")]
    [DataRow("rows by the roll that gives them", """[{"type": "table", "colLabels": ["d100", "Result"], "rows": [[{"type": "cell", "roll": {"min": 1, "max": 9, "pad": true}}, "a"], [{"type": "cell", "roll": {"exact": 10}}, "b"], [{"type": "cell", "roll": {"max": 20}, "entry": "20 or lower"}, 3]]}]""",
        "<table><thead><tr><th>d100</th><th>Result</th></tr></thead><tbody><tr><td>01–09</td><td>a</td></tr><tr><td>10</td><td>b</td></tr><tr><td>20 or lower</td><td>3</td></tr></tbody></table>")]
    [DataRow("headings in two rows, with words before and after the table", """[{"type": "table", "intro": ["Before."], "colLabelRows": [[{"type": "cellHeader", "width": 2, "entry": "Both"}], ["A", "B"]], "rows": [["1", "2"]], "outro": ["After."], "footnotes": ["*Note."]}]""",
        "<p>Before.</p><table><thead><tr><th colspan=\"2\">Both</th></tr><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table><p>After.</p><p>*Note.</p>")]
    [DataRow("several tables as one block", """[{"type": "tableGroup", "tables": [{"type": "table", "rows": [["1"]]}, {"type": "table", "rows": [["2"]]}]}]""",
        "<table><tbody><tr><td>1</td></tr></tbody></table><table><tbody><tr><td>2</td></tr></tbody></table>")]
    [DataRow("a quote of two people", """[{"type": "quote", "entries": ["Well said."], "by": ["One", "Two"], "from": "a letter"}]""",
        "<blockquote><p>Well said.</p><p><em>— One, Two, a letter</em></p></blockquote>")]
    public void ABlock_IsWrittenOut(string what, string entries, string html) => Html(entries).Should().Be(html, what);

    [TestMethod]
    public void ADescription_AsOneLine_KeepsItsPartsApart()
    {
        using var entries = JsonDocument.Parse("""
            ["First.", {"type": "entries", "name": "Frost", "entries": ["You hurl ice."]}, {"type": "entries", "name": "Really?", "entries": ["Yes"]},
             {"type": "list", "items": ["one", "two."]},
             {"type": "table", "caption": "Colors", "colLabels": ["d2", "Color"], "rows": [["1", "Red"], ["2", "Blue"]]}, "Last."]
            """);

        FiveEToolsRenderer.LineOfText(FiveEToolsRenderer.Entries(entries.RootElement).OfType<XElement>())
            .Should().Be("First. Frost. You hurl ice. Really? Yes one two. Colors: d2, Color; 1, Red; 2, Blue. Last.");
    }

    [TestMethod]
    [DataRow("a field taken away", """{"a": 1, "b": 2}""", """{"b": "remove"}""", """{"a": 1}""")]
    [DataRow("a field given another value, also in what an entry holds", """{"a": 1, "in": {"b": 1}}""", """{"a": {"mode": "setProp", "value": 2}, "in.b": {"mode": "setProp", "value": "x"}, "in.c": {"mode": "appendArr", "items": 3}}""", """{"a": 2, "in": {"b": "x", "c": [3]}}""")]
    [DataRow("one item added at the end", """{"e": ["a"]}""", """{"e": {"mode": "appendArr", "items": "b"}}""", """{"e": ["a", "b"]}""")]
    [DataRow("a list that was not there", """{}""", """{"e": {"mode": "appendArr", "items": ["a"]}}""", """{"e": ["a"]}""")]
    [DataRow("only what is not there yet", """{"e": ["a"]}""", """{"e": {"mode": "appendIfNotExistsArr", "items": ["a", "b"]}}""", """{"e": ["a", "b"]}""")]
    [DataRow("items put first, in their order", """{"e": ["c"]}""", """{"e": {"mode": "prependArr", "items": ["a", "b"]}}""", """{"e": ["a", "b", "c"]}""")]
    [DataRow("items put at a place", """{"e": ["a", "c"]}""", """{"e": {"mode": "insertArr", "index": 1, "items": ["b"]}}""", """{"e": ["a", "b", "c"]}""")]
    [DataRow("the place -1 is the end", """{"e": ["a", "b"]}""", """{"e": {"mode": "insertArr", "index": -1, "items": ["c"]}}""", """{"e": ["a", "b", "c"]}""")]
    [DataRow("a named entry replaced", """{"e": [{"name": "A", "v": 1}, {"name": "B"}]}""", """{"e": {"mode": "replaceArr", "replace": "a", "items": {"name": "C"}}}""", """{"e": [{"name": "C"}, {"name": "B"}]}""")]
    [DataRow("the entry at a place replaced", """{"e": ["a", "b"]}""", """{"e": {"mode": "replaceArr", "replace": {"index": 1}, "items": ["x", "y"]}}""", """{"e": ["a", "x", "y"]}""")]
    [DataRow("the entry a pattern finds replaced", """{"e": ["While worn, it hums.", "It hums."]}""", """{"e": {"mode": "replaceArr", "replace": {"regex": "^It "}, "items": "Silent."}}""", """{"e": ["While worn, it hums.", "Silent."]}""")]
    [DataRow("nothing to replace: added", """{"e": [{"name": "A"}]}""", """{"e": {"mode": "replaceOrAppendArr", "replace": "B", "items": {"name": "C"}}}""", """{"e": [{"name": "A"}, {"name": "C"}]}""")]
    [DataRow("entries taken away by name", """{"e": [{"name": "A"}, {"name": "B"}, {"name": "C"}]}""", """{"e": {"mode": "removeArr", "names": ["A", "C"]}}""", """{"e": [{"name": "B"}]}""")]
    [DataRow("texts taken away", """{"e": ["a", "b"]}""", """{"e": {"mode": "removeArr", "items": "a"}}""", """{"e": ["b"]}""")]
    [DataRow("words replaced in the texts, not in names, other fields or tags", """{"e": ["{@creature imp|X} and imp", {"name": "imp", "entries": ["an imp", {"type": "list", "items": ["imp"]}], "page": "imp"}]}""",
        """{"e": {"mode": "replaceTxt", "replace": "imp", "with": "elf"}}""", """{"e": ["{@creature imp|X} and elf", {"name": "imp", "entries": ["an elf", {"type": "list", "items": ["elf"]}], "page": "imp"}]}""")]
    [DataRow("words replaced in the parts the edit names", """{"e": ["imp", {"name": "imp", "entries": ["imp"]}]}""", """{"e": {"mode": "replaceTxt", "replace": "imp", "with": "elf", "props": ["name"]}}""", """{"e": ["imp", {"name": "elf", "entries": ["imp"]}]}""")]
    [DataRow("words replaced inside tags too, whatever their capitals, when it says so", """{"e": ["{@creature Imp|X}"]}""", """{"e": {"mode": "replaceTxt", "replace": "imp", "with": "elf", "flags": "i", "tagInsensitive": true}}""", """{"e": ["{@creature elf|X}"]}""")]
    [DataRow("one edit after the other", """{"e": ["a"]}""", """{"e": [{"mode": "appendArr", "items": "b"}, {"mode": "replaceTxt", "replace": "b", "with": "c"}]}""", """{"e": ["a", "c"]}""")]
    public void ACopysEdit_ChangesWhat5etoolsChanges(string what, string entry, string edits, string becomes)
    {
        var target = JsonNode.Parse(entry)!.AsObject();

        FiveEToolsJson.ApplyMods(target, JsonNode.Parse(edits)!.AsObject());

        JsonNode.DeepEquals(target, JsonNode.Parse(becomes)).Should().BeTrue($"{what}: it became {target.ToJsonString()}");
    }

    [TestMethod]
    public void ACopy_TakesOverWhatItsOriginalSaysOfItself_OnlyWhereItAsksForIt()
    {
        var entries = new FiveEToolsTestData().With("items.json", """
            {"item": [
              {"name": "Base", "source": "TST", "page": 5, "srd": true, "rarity": "rare", "entries": ["A thing."]},
              {"name": "Plain", "source": "TST", "_copy": {"name": "Base", "source": "TST"}},
              {"name": "Paged", "source": "TST", "_copy": {"name": "Base", "source": "TST", "_preserve": {"page": true}}},
              {"name": "Whole", "source": "TST", "_copy": {"name": "Base", "source": "TST", "_preserve": {"*": true}}}
            ]}
            """).Json.Load("items.json", "item").ToDictionary(e => (string)e["name"]!);

        entries["Plain"].Select(p => p.Key).Should().BeEquivalentTo(["name", "source", "rarity", "entries", "_copiedFrom"], "a page and a licence are the original's");
        entries["Paged"].Select(p => p.Key).Should().Contain("page").And.NotContain("srd");
        entries["Whole"].Select(p => p.Key).Should().Contain(["page", "srd"]);
    }

    [TestMethod]
    public void ACopy_IsOfTheEntryItDescribes_NotOfAnotherOfTheSameName()
    {
        // two classes have a feature of one name in one book
        var copy = new FiveEToolsTestData().With("class/class-test.json", """
            {"classFeature": [
              {"name": "Trick", "source": "TST", "className": "Rogue", "level": 1, "entries": ["of the Rogue"]},
              {"name": "Trick", "source": "TST", "className": "Bard", "level": 1, "entries": ["of the Bard"]},
              {"name": "Better Trick", "source": "TST", "className": "Bard", "level": 5, "_copy": {"name": "Trick", "source": "TST", "className": "Bard"}}
            ]}
            """).Json.Load("class/class-*.json", "classFeature").Single(f => (string)f["name"]! == "Better Trick");

        copy["entries"]!.ToJsonString().Should().Be("""["of the Bard"]""");
        ((int)copy["level"]!).Should().Be(5);
    }

    [TestMethod]
    public void TheRealData_HasNoEditUnknownHere()
    {
        var data = Environment.GetEnvironmentVariable("FIVETOOLS_DATA");
        if (string.IsNullOrEmpty(data) || !Directory.Exists(data))
        {
            Assert.Inconclusive("FIVETOOLS_DATA is not set to the 5etools data");
        }

        string[] files = ["items.json", "items-base.json", "magicvariants.json", "feats.json", "optionalfeatures.json", "backgrounds.json", "races.json",
            .. Directory.EnumerateFiles(Path.Combine(data!, "class"), "class-*.json"), .. Directory.EnumerateFiles(Path.Combine(data!, "spells"), "spells-*.json")];
        var modes = files.SelectMany(f => Modes(JsonNode.Parse(File.ReadAllText(Path.Combine(data!, f))))).ToHashSet();

        modes.Should().NotBeEmpty().And.BeSubsetOf([.. FiveEToolsJson.EditModes, "remove"]);

        static IEnumerable<string> Modes(JsonNode? node) => node switch
        {
            JsonArray list => list.SelectMany(Modes),
            JsonObject entry => entry.SelectMany(p => p.Key == "_mod" && p.Value is JsonObject edits
                ? edits.SelectMany(e => e.Value is JsonArray several ? several.ToList() : [e.Value]).Select(e => e is JsonObject edit ? (string?)edit["mode"] ?? "none" : e?.ToString() ?? "none")
                : Modes(p.Value)),
            _ => [],
        };
    }

    [TestMethod]
    [DataRow("""[{"number": 1, "unit": "action"}]""", "Action")]
    [DataRow("""[{"number": 1, "unit": "reaction", "condition": "which you take when you see {@b it} fall"}]""", "Reaction, which you take when you see it fall")]
    [DataRow("""[{"number": 1, "unit": "minute"}, {"number": 1, "unit": "action"}]""", "1 minute or Action")]
    [DataRow("""[{"number": 8, "unit": "hour"}]""", "8 hours")]
    [DataRow("""[{"number": 1, "unit": "bonus", "note": "after a hit"}]""", "Bonus Action (after a hit)")]
    public void ACastingTime_SaysWhatItWaitsForAndEveryWay(string time, string words) => FiveEToolsText.CastingTime(JsonNode.Parse(time)).Should().Be(words);

    [TestMethod]
    [DataRow("""[{"type": "instant"}]""", "Instantaneous", false)]
    [DataRow("""[{"type": "timed", "duration": {"type": "minute", "amount": 1}, "concentration": true}]""", "Concentration, up to 1 minute", true)]
    [DataRow("""[{"type": "timed", "duration": {"type": "hour", "amount": 8, "upTo": true}}]""", "Up to 8 hours", false)]
    [DataRow("""[{"type": "timed", "duration": {"type": "round", "amount": 1}}]""", "1 round", false)]
    [DataRow("""[{"type": "permanent", "ends": ["dispel", "trigger"]}]""", "Until dispelled or triggered", false)]
    [DataRow("""[{"type": "instant"}, {"type": "timed", "duration": {"type": "day", "amount": 7}}]""", "Instantaneous or 7 days", false)]
    public void ADuration_SaysHowLongAtMost(string duration, string words, bool concentration) =>
        FiveEToolsText.Duration(JsonNode.Parse(duration)).Should().Be((words, concentration));

    private static string Html(string entries)
    {
        using var json = JsonDocument.Parse(entries);
        return FiveEToolsRenderer.ToHtml(FiveEToolsRenderer.Entries(json.RootElement));
    }

    private static string SharedFile(params string[] parts)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Starlights.slnx")))
            {
                return Path.Combine([dir.FullName, .. parts]);
            }
        }
        throw new FileNotFoundException("The repository root (Starlights.slnx) was not found above the test's folder.");
    }
}
