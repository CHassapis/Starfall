using System.Xml.Linq;
using AwesomeAssertions;
using Starlights.Modules.Elements.Services.Mechanics;

namespace Starlights.Modules.Elements.Tests;

/// <summary>
/// The text recogniser (P2-C1), on short synthetic sentences written for these tests (no book text). Each kind:
/// a sentence that states it, a similar one that must not, a conditional one that stays manual, a rule that already
/// covers it (no second copy), the same bonus on two items (each keeps its own) and an unsupported variant.
/// </summary>
[TestClass]
public class TextMechanicsTests
{
    private static XElement Item(string text, string rules = "", string setters = "", string name = "Test Item", string type = "Wondrous Item") => XElement.Parse($"""
        <element name="{name}" type="Magic Item" id="ID_TEST_{Math.Abs(text.GetHashCode())}">
          <description><p>{text}</p></description>
          <setters><set name="type">{type}</set>{setters}</setters>
          <rules>{rules}</rules>
        </element>
        """);

    private static List<(string Name, string Value)> AddedStats(XElement item) =>
        [.. item.Descendants("stat").Where(s => (string?)s.Attribute("starfall") == "recognised").Select(s => ((string)s.Attribute("name")!, (string)s.Attribute("value")!))];

    private static List<string> AddedGrants(XElement item) =>
        [.. item.Descendants("grant").Where(s => (string?)s.Attribute("starfall") == "recognised").Select(s => (string)s.Attribute("id")!)];

    private static MechanicsSupport Run(XElement item) => TextMechanics.Apply([new XDocument(new XElement("elements", item))]).Single().Value;

    [TestMethod]
    [DataRow("While you wear this ring, you gain a +1 bonus to saving throws.", "strength:save:misc", "1")]
    [DataRow("You gain a +2 bonus to Wisdom saving throws.", "wisdom:save:misc", "2")]
    [DataRow("While holding this wand, you gain a +1 bonus to spell attack rolls.", "spellcasting:attack", "1")]
    [DataRow("You gain a +2 bonus to your spell save DC.", "spellcasting:dc", "2")]
    [DataRow("While wearing them, you gain a +5 bonus to Charisma (Deception) checks.", "deception:misc", "5")]
    [DataRow("You gain a +3 bonus to initiative.", "initiative", "3")]
    [DataRow("You have a +1 bonus to AC while you hold it.", "ac:misc", "1")]
    [DataRow("Your Strength score is 21 while you wear this belt.", "strength:score:set", "21")]
    [DataRow("While you wear these boots, your walking speed increases by 10 feet.", "speed:misc", "10")]
    [DataRow("You gain a swimming speed equal to your walking speed.", "speed:swim", "innate speed")]
    [DataRow("You have a flying speed of 60 feet.", "speed:fly", "60")]
    [DataRow("While wearing the goggles, you have darkvision out to a range of 60 feet.", "darkvision:range", "60")]
    public void AnAlwaysOnEffect_StatedInWords_BecomesARule(string text, string statistic, string value)
    {
        var item = Item(text);

        Run(item).Should().Be(MechanicsSupport.Recognised);
        AddedStats(item).Should().Contain((statistic, value));
    }

    [TestMethod]
    public void ResistanceAndImmunity_BecomeTheDamageConditions()
    {
        var item = Item("While you hold this staff, you have resistance to fire and cold damage. You are immune to poison damage.");

        Run(item).Should().Be(MechanicsSupport.Recognised);
        AddedGrants(item).Should().BeEquivalentTo([
            "ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE", "ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_COLD", "ID_INTERNAL_CONDITION_DAMAGE_IMMUNITY_POISON"]);
    }

    [TestMethod]
    public void AWeaponsPlusN_IsItsEnhancement()
    {
        var item = Item("You gain a +2 bonus to attack rolls and damage rolls made with this magic weapon.", type: "Weapon");

        Run(item).Should().Be(MechanicsSupport.Recognised);
        item.Element("setters")!.Elements("set").Single(s => (string?)s.Attribute("name") == "enhancement").Value.Should().Be("2");
    }

    [TestMethod]
    [DataRow("A creature you hit gains a +1 bonus to saving throws.")]               // not the owner
    [DataRow("You don't gain a +1 bonus to AC while you hold it.")]                   // negated
    [DataRow("If you would gain a +1 bonus to saving throws, you gain +2 instead.")]  // hypothetical
    [DataRow("This ring once granted a +1 bonus to saving throws.")]                  // history, not a rule
    [DataRow("You gain advantage on saving throws.")]                                 // not a number
    public void SimilarSentences_AddNothing(string text)
    {
        var item = Item(text);

        Run(item);

        AddedStats(item).Should().BeEmpty();
        AddedGrants(item).Should().BeEmpty();
    }

    [TestMethod]
    [DataRow("You gain a +2 bonus to AC against ranged attacks.")]
    [DataRow("As a bonus action, you can speak its command word. You gain a +1 bonus to saving throws for 1 minute.")]
    [DataRow("You have resistance to fire damage for the duration.")]
    [DataRow("You gain a +1 bonus to saving throws against spells.")]
    [DataRow("You have resistance to fire damage as long as the helm has a ruby.")]
    [DataRow("You gain a +5 bonus to Strength (Athletics) checks made to climb.")]
    public void AConditionalEffect_StaysManual(string text)
    {
        var item = Item(text);

        Run(item).Should().Be(MechanicsSupport.Manual);
        AddedStats(item).Should().BeEmpty();
        AddedGrants(item).Should().BeEmpty();
    }

    [TestMethod]
    public void ARuleThatAlreadyCoversIt_IsNotDoubled()
    {
        var item = Item("You gain a +1 bonus to AC and saving throws while you wear this cloak. You gain a +1 bonus to saving throws.",
            rules: """<stat name="ac:misc" value="1" /><stat name="strength:save:misc" value="1" />""");

        Run(item).Should().Be(MechanicsSupport.Structured);
        AddedStats(item).Should().BeEmpty();
    }

    [TestMethod]
    public void ARuleWrittenWithAPlusSign_IsTheSameValue()
    {
        // Aurora writes some values as "+1" (the UA Forge Domain's Soul of the Forge): not a conflict
        var item = Item("While wearing this ring, you gain a +1 bonus to AC.", rules: """<stat name="ac:misc" value="+1" equipped="[armor:heavy]" />""");

        Run(item).Should().Be(MechanicsSupport.Structured);
        AddedStats(item).Should().BeEmpty();
    }

    [TestMethod]
    public void ARuleWithAnotherValue_IsAConflict_AndNothingIsAdded()
    {
        var item = Item("While holding this wand, you gain a +2 bonus to spell attack rolls.", rules: """<stat name="spellcasting:attack" value="1" />""");

        Run(item).Should().Be(MechanicsSupport.Conflict);
        AddedStats(item).Should().BeEmpty();
    }

    [TestMethod]
    public void TwoItemsWithTheSameBonus_EachGetTheirOwn()
    {
        var ring = Item("While wearing this ring, you gain a +1 bonus to saving throws.", name: "Ring");
        var cloak = Item("While wearing this cloak, you gain a +1 bonus to saving throws.", name: "Cloak");

        TextMechanics.Apply([new XDocument(new XElement("elements", ring, cloak))]);

        // the rules engine stacks the two items' bonuses (different sources), as it does for written rules
        AddedStats(ring).Should().Contain(("dexterity:save:misc", "1"));
        AddedStats(cloak).Should().Contain(("dexterity:save:misc", "1"));
    }

    [TestMethod]
    [DataRow("Draw a card from the deck: you gain a +1 bonus to saving throws.", "Deck of Tests", "Wondrous Item")]
    [DataRow("When you drink this potion, you gain a +1 bonus to saving throws.", "Potion of Testing", "Potion")]
    [DataRow("You gain a +1 bonus to Intelligence checks.", "Stone of Thinking", "Wondrous Item")]   // a kind not supported
    public void ChanceConsumablesAndUnsupportedKinds_AddNothing(string text, string name, string type)
    {
        var item = Item(text, name: name, type: type);

        Run(item).Should().NotBe(MechanicsSupport.Recognised);
        AddedStats(item).Should().BeEmpty();
    }

    [TestMethod]
    public void AnItemThatGrows_StatesNoSingleValue_AndIsManual()
    {
        var item = Item("You gain a +1 bonus to attack and damage rolls made with this magic weapon. In its awakened state, the weapon's bonus to attack and damage rolls increases to +2.",
            setters: """<set name="enhancement">2</set>""", type: "Weapon");

        Run(item).Should().Be(MechanicsSupport.Manual);
        item.Descendants().Should().NotContain(x => (string?)x.Attribute("starfall") == "recognised");
    }

    [TestMethod]
    public void PartlyStructured_IsPartial_AndOnlyTheAlwaysOnPartIsAdded()
    {
        var item = Item("While wearing this mantle, you have resistance to cold damage. As a bonus action, you can activate it. You gain a +2 bonus to AC for 1 minute.");

        Run(item).Should().Be(MechanicsSupport.Partial);
        AddedGrants(item).Should().Equal("ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_COLD");
        AddedStats(item).Should().BeEmpty();
    }

    /// <summary>
    /// The whole magic item corpus (Aurora Legacy and the pull-request content, AURORA_ELEMENTS / AURORA_PRS; skipped
    /// without them): counts per support, every item given an effect and every conflict, printed for review; the
    /// reviewed result is that no item is in conflict.
    /// </summary>
    [TestMethod]
    public void RealContent_CountsAndConflicts()
    {
        var roots = new[] { Environment.GetEnvironmentVariable("AURORA_ELEMENTS"), Environment.GetEnvironmentVariable("AURORA_PRS") }
            .Where(r => !string.IsNullOrEmpty(r) && Directory.Exists(r)).ToList();
        if (roots.Count == 0)
        {
            Assert.Inconclusive("AURORA_ELEMENTS is not set to the Aurora Legacy elements");
        }
        var documents = new List<XDocument>();
        foreach (var file in roots.SelectMany(r => Directory.EnumerateFiles(r!, "*.xml", SearchOption.AllDirectories)).Where(f => !f.Contains("/.git/", StringComparison.Ordinal)))
        {
            try
            {
                documents.Add(XDocument.Load(file));
            }
            catch (System.Xml.XmlException)
            {
            }
        }
        documents.Add(Services.BuiltIn.BuiltInContent.FixesDocument());
        var added = new List<(string Id, string Name, IReadOnlyList<RecognisedEffect> Effects)>();

        var support = TextMechanics.Apply(documents, added);

        Console.WriteLine(string.Join(", ", support.Values.GroupBy(v => v).OrderBy(g => g.Key).Select(g => $"{g.Key} {g.Count()}")));
        foreach (var (_, name, effects) in added.DistinctBy(a => a.Id))
        {
            Console.WriteLine($"  added: {name}: {string.Join(", ", effects.Select(TextMechanics.Describe))}");
        }
        var conflicts = support.Where(s => s.Value == MechanicsSupport.Conflict).Select(s => s.Key).Order().ToList();
        foreach (var id in conflicts)
        {
            Console.WriteLine($"  conflict: {id}");
        }
        conflicts.Should().BeEmpty();
    }
}
