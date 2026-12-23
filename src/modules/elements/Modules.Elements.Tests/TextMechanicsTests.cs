using System.Text.RegularExpressions;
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
    [DataRow("While this stone is on your person, you gain a +1 bonus to ability checks and saving throws.", "arcana:misc", "1")]
    [DataRow("While this stone is on your person, you gain a +1 bonus to ability checks and saving throws.", "initiative", "1")]
    [DataRow("While this stone is on your person, you gain a +1 bonus to ability checks and saving throws.", "wisdom:save:misc", "1")]
    [DataRow("You gain a +1 bonus to Dexterity checks.", "initiative", "1")]
    [DataRow("You gain a +1 bonus to Intelligence checks while you wear this circlet.", "investigation:misc", "1")]
    [DataRow("You gain a +5 bonus to your passive Perception.", "perception:passive", "5")]
    [DataRow("Your hit point maximum increases by 10 while you wear this belt.", "hp", "10")]
    [DataRow("While you wear this belt, your hit point maximum increases by 1 for each level you have.", "hp", "level")]
    [DataRow("Your hit point maximum increases by 1, and it increases by 1 every time you gain a level.", "hp", "level")]
    [DataRow("While you wear this belt, your Constitution score increases by 2, to a maximum of 20.", "constitution", "2")]
    [DataRow("You have blindsight out to a range of 30 feet.", "blindsight:range", "30")]
    [DataRow("While wearing this hood, you have Truesight with a range of 60 feet.", "truesight:range", "60")]
    [DataRow("You gain tremorsense out to 30 feet while you wear these boots.", "tremorsense:range", "30")]
    [DataRow("While wearing these boots, your speed is increased by 5 feet.", "speed:misc", "5")]
    public void MoreFiguresStatedInWords_BecomeTheRuleAuroraWrites(string text, string statistic, string value)
    {
        var item = Item(text);

        Run(item).Should().Be(MechanicsSupport.Recognised);
        AddedStats(item).Should().Contain((statistic, value));
    }

    [TestMethod]
    [DataRow("While wearing this armor, you gain a +1 bonus to AC, and you can understand and speak Abyssal.", "ID_LANGUAGE_ABYSSAL")]
    [DataRow("While wearing this helm, you can speak, read, and write Dwarvish and Deep Speech.", "ID_LANGUAGE_DWARVISH|ID_LANGUAGE_DEEP_SPEECH")]
    [DataRow("You know Celestial.", "ID_LANGUAGE_CELESTIAL")]
    [DataRow("You have proficiency in the Arcana and Sleight of Hand skills.", "ID_PROFICIENCY_SKILL_ARCANA|ID_PROFICIENCY_SKILL_SLEIGHTOFHAND")]
    [DataRow("While you wear this cloak, you gain proficiency in Wisdom saving throws.", "ID_PROFICIENCY_SAVINGTHROW_WISDOM")]
    [DataRow("While attuned to it, you are proficient with mason's tools and smith’s tools.", "ID_PROFICIENCY_TOOL_PROFICIENCY_MASONS_TOOLS|ID_PROFICIENCY_TOOL_PROFICIENCY_SMITHS_TOOLS")]
    [DataRow("While wearing these bracers, you have proficiency with the longbow and shortbow.", "ID_PROFICIENCY_WEAPON_PROFICIENCY_LONGBOW|ID_PROFICIENCY_WEAPON_PROFICIENCY_SHORTBOW")]
    [DataRow("You are proficient with martial weapons while you hold this banner.", "ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS")]
    [DataRow("You have training with medium armor and shields.", "ID_PROFICIENCY_ARMOR_PROFICIENCY_MEDIUM_ARMOR|ID_PROFICIENCY_ARMOR_PROFICIENCY_SHIELDS")]
    [DataRow("While you wear this mask, you have vulnerability to radiant damage.", "ID_INTERNAL_CONDITION_DAMAGE_VULNERABILITY_RADIANT")]
    [DataRow("You gain resistance to cold damage while you wear this mantle.", "ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_COLD")]
    public void WhatAnItemGrantsInWords_BecomesTheGrantAuroraWrites(string text, string ids)
    {
        var item = Item(text);

        Run(item).Should().Be(MechanicsSupport.Recognised);
        AddedGrants(item).Should().Contain(ids.Split('|'));
    }

    [TestMethod]
    [DataRow("You can understand Draconic but can't speak it.")]
    [DataRow("While wearing it, you can understand any spoken language.")]
    [DataRow("The spirit in the blade can speak and understand Elvish.")]
    [DataRow("You can use a bonus action to speak Draconic for 1 hour.")]
    [DataRow("You gain proficiency in Stealth checks made to hide in snow.")]
    [DataRow("If you have proficiency in Arcana, you learn more.")]
    [DataRow("You are proficient with it while you hold it.")]
    [DataRow("In addition, you have Truesight with a range of 120 feet centered on the spell’s sensor.")]
    [DataRow("You can take a Magic action to speak its name. You have blindsight out to 60 feet.")]
    [DataRow("You have resistance to fire damage for 8 hours.")]
    [DataRow("Your Strength score increases by 2, to a maximum of 30.")]
    [DataRow("Your hit point maximum increases by 2d6.")]
    [DataRow("Your hit point maximum increases by 5 for 1 hour.")]
    [DataRow("Your hit point maximum increases by 2, and it increases by 2 every time you gain a level.")]
    [DataRow("Your hit point maximum increases by an amount equal to your level in this class.")]
    [DataRow("Your hit point maximum increases by 1, and it increases by 1 again whenever you gain a level in this class.")]
    [DataRow("You lose proficiency in Wisdom saving throws.")]
    [DataRow("Each creature you choose has a +1 bonus to ability checks.")]
    public void SentencesThatOnlyLookLikeOne_AddNothing(string text)
    {
        var item = Item(text);

        Run(item).Should().NotBe(MechanicsSupport.Recognised);
        AddedStats(item).Should().BeEmpty();
        AddedGrants(item).Should().BeEmpty();
    }

    [TestMethod]
    [DataRow("You can speak and understand Draconic.", """<grant type="Language" id="ID_LANGUAGE_DRACONIC" />""")]
    [DataRow("You have proficiency in Arcana.", """<grant type="Proficiency" id="ID_PROFICIENCY_SKILL_ARCANA" />""")]
    [DataRow("You have blindsight out to 30 feet.", """<grant type="Vision" id="ID_VISION_BLINDSIGHT" />""")]
    [DataRow("Your Constitution score increases by 2.", """<stat name="constitution" value="2" />""")]
    [DataRow("Your hit point maximum increases by 1 for every level.", """<stat name="hp" value="level" />""")]
    [DataRow("You gain a +1 bonus to ability checks.", """<stat name="arcana:misc" value="1" /><stat name="initiative" value="1" />""")]
    [DataRow("You gain a +5 bonus to your passive Perception.", """<stat name="perception:passive" value="5" bonus="advantage" />""")]
    public void ANewKindTheContentAlreadyWrites_IsNotDoubled(string text, string rules)
    {
        var item = Item(text, rules: rules);

        Run(item).Should().Be(MechanicsSupport.Structured);
        AddedStats(item).Should().BeEmpty();
        AddedGrants(item).Should().BeEmpty();
    }

    [TestMethod]
    public void AnIncreaseTheContentWritesDifferently_IsReported()
    {
        var item = Item("Your Constitution score increases by 2.", rules: """<stat name="constitution" value="1" />""");

        Run(item).Should().Be(MechanicsSupport.Conflict);
        AddedStats(item).Should().BeEmpty();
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
    [DataRow("You gain a +1 bonus to Constitution checks.", "Stone of Thinking", "Wondrous Item")]   // a kind not supported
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
    /// <summary>
    /// Precision and recall against answers written by someone else: the rules Aurora's authors wrote for the same
    /// items. A rule read from the text that the item has too is right; one that contradicts the item's rule for the
    /// same statistic is wrong; an item's rule the text reader didn't find is missed (it may be worded in a way that is
    /// deliberately left alone). Real content only: skipped without it.
    /// </summary>
    [TestMethod]
    public void RealContent_AgreesWithAurorasOwnRules()
    {
        var root = Environment.GetEnvironmentVariable("AURORA_ELEMENTS");
        if (string.IsNullOrEmpty(root) || !Directory.Exists(root))
        {
            Assert.Inconclusive("AURORA_ELEMENTS is not set to the Aurora Legacy elements");
        }
        static string Kind(string rule) => rule.StartsWith("ID_", StringComparison.Ordinal) ? Regex.Replace(rule, "_[A-Z]+$", string.Empty).Replace("ID_INTERNAL_CONDITION_", string.Empty).Replace("ID_", string.Empty) : Regex.Replace(rule.Split('=')[0], "^(strength|dexterity|constitution|intelligence|wisdom|charisma)", "ability");
        // a rule as text ("ac:misc=1", "ID_LANGUAGE_DRACONIC"), without the ones that depend on something else
        static IEnumerable<string> Facts(IEnumerable<XElement> rules) => rules.Where(r => r.Attribute("requirements") is null && r.Attribute("equipped") is null)
            // "speed" is Aurora's older way to write "innate speed" (BuiltInContent.CorrectRules reads it so)
            .Select(r => r.Name == "grant" ? (string?)r.Attribute("id") ?? string.Empty : r.Name == "stat" ? $"{((string?)r.Attribute("name"))?.ToLowerInvariant()}={((string?)r.Attribute("value") is "speed" ? "innate speed" : ((string?)r.Attribute("value"))?.TrimStart('+'))}" : string.Empty).Where(f => f.Length > 0);
        var (agree, contradict) = (0, new List<string>());
        var (found, missed) = (new Dictionary<string, int>(), new Dictionary<string, List<string>>());
        var readable = new[] { "ac:misc", ":save:misc", "spellcasting:attack", "spellcasting:dc", ":misc", "initiative", ":score:set", "speed", "range", "hp", "ID_LANGUAGE", "ID_VISION", "ID_PROFICIENCY", "DAMAGE_RESISTANCE", "DAMAGE_IMMUNITY", "DAMAGE_VULNER", "passive" };
        foreach (var element in Directory.EnumerateFiles(root!, "*.xml", SearchOption.AllDirectories).Where(f => !f.Contains("/unearthed-arcana/", StringComparison.Ordinal)).SelectMany(Items))
        {
            var own = Facts(element.Element("rules")?.Elements() ?? []).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var bare = new XElement(element);
            bare.Element("rules")?.Remove();
            var read = Facts(TextMechanics.Classify(bare).ToAdd.SelectMany(TextMechanics.RulesFor)).ToHashSet(StringComparer.OrdinalIgnoreCase);
            foreach (var fact in read)
            {
                if (own.Contains(fact)) agree++;
                else if (fact.Contains('=') && own.Any(o => o.Split('=')[0] == fact.Split('=')[0])) contradict.Add($"{(string?)element.Attribute("name")}: text {fact}, rule {own.First(o => o.Split('=')[0] == fact.Split('=')[0])}");
            }
            foreach (var fact in own.Where(f => readable.Any(r => f.Contains(r, StringComparison.OrdinalIgnoreCase))))
            {
                if (read.Contains(fact)) found[Kind(fact)] = found.GetValueOrDefault(Kind(fact)) + 1;
                else (missed.TryGetValue(Kind(fact), out var list) ? list : missed[Kind(fact)] = []).Add($"{(string?)element.Attribute("name")}: {fact}");
            }
        }
        var (hits, misses) = (found.Values.Sum(), missed.Values.Sum(m => m.Count));
        Console.WriteLine($"precision {agree}/{agree + contradict.Count} = {(double)agree / Math.Max(1, agree + contradict.Count):P1}; recall {hits}/{hits + misses} = {(double)hits / Math.Max(1, hits + misses):P1}");
        contradict.ForEach(c => Console.WriteLine($"  contradicts: {c}"));
        foreach (var kind in found.Keys.Union(missed.Keys).OrderByDescending(k => found.GetValueOrDefault(k) + (missed.GetValueOrDefault(k)?.Count ?? 0)))
        {
            Console.WriteLine($"  {kind}: found {found.GetValueOrDefault(kind)}, missed {missed.GetValueOrDefault(kind)?.Count ?? 0}{(missed.TryGetValue(kind, out var m) ? $" (e.g. {string.Join("; ", m.Take(3))})" : string.Empty)}");
        }
        // one ring's darkvision is written two ways on purpose: 60 feet in the text, "30 more if you have it" as the rule
        contradict.Should().HaveCountLessThanOrEqualTo(1, "precision comes first: what the text reader applies must not contradict a hand-written rule");

        static IEnumerable<XElement> Items(string file)
        {
            try
            {
                return XDocument.Load(file).Descendants("element").Where(e => (string?)e.Attribute("type") == "Magic Item").ToList();
            }
            catch (System.Xml.XmlException)
            {
                return [];
            }
        }
    }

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

        // nothing is added to a feat, feature or trait, but the Content page compares their words with their rules too
        var differ = documents.SelectMany(d => d.Descendants("element"))
            .Where(e => (string?)e.Attribute("type") is "Feat" or "Class Feature" or "Archetype Feature" or "Racial Trait")
            .Where(e => TextMechanics.Classify(e).Support == MechanicsSupport.Conflict)
            .Select(e => $"{(string?)e.Attribute("name")} ({(string?)e.Attribute("source")})").Distinct().Order().ToList();
        differ.Should().BeEmpty("words that agree with their rule must not be shown as a conflict");
    }
}
