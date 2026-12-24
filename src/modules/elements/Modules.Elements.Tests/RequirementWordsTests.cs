using System.Xml.Linq;
using AwesomeAssertions;
using Starlights.Modules.Elements.Services.BuiltIn;

namespace Starlights.Modules.Elements.Tests;

/// <summary>What an entry asks for only in words, as requirements: checked where the content can tell, else asked of the DM.</summary>
[TestClass]
public class RequirementWordsTests
{
    // made up, in the shape of the content's own files
    private const string Content = """
        <element name="Lawful Good" type="Alignment" id="ID_ALIGNMENT_LAWFUL_GOOD" />
        <element name="Neutral" type="Alignment" id="ID_ALIGNMENT_NEUTRAL" />
        <element name="Chaotic Evil" type="Alignment" id="ID_ALIGNMENT_CHAOTIC_EVIL" />
        <element name="Hex" type="Spell" id="ID_PHB_SPELL_HEX" />

        <element name="Dark Bolt" type="Spell" id="ID_T_BOLT"><supports>Sorcerer, Warlock</supports>
          <description><p>Make a ranged spell attack. On a hit, the target takes 1d10 Force damage.</p></description>
          <setters><set name="level">0</set><set name="range">120 feet</set></setters></element>
        <element name="Cold Grip" type="Spell" id="ID_T_GRIP"><supports>Warlock</supports>
          <description><p>The target makes a Constitution saving throw, or it takes 1d6 Cold damage and has Disadvantage on the next weapon attack roll it makes.</p></description>
          <setters><set name="level">0</set><set name="range">60 feet</set></setters></element>
        <element name="Green Edge" type="Spell" id="ID_T_EDGE"><supports>Warlock</supports>
          <description><p>You make a melee attack with the weapon. On a hit, the target takes 1d8 Fire damage.</p></description>
          <setters><set name="level">0</set><set name="range">Self (5-foot radius)</set></setters></element>
        <element name="Near Shock" type="Spell" id="ID_T_SHOCK"><supports>Warlock</supports>
          <description><p>One creature must make a Dexterity saving throw or take 1d6 Lightning damage.</p></description>
          <setters><set name="level">0</set><set name="range">5 feet</set></setters></element>
        <element name="Ward" type="Spell" id="ID_T_WARD"><supports>Warlock</supports>
          <description><p>When the creature takes damage of the chosen type, it reduces the damage by 1d4.</p></description>
          <setters><set name="level">0</set><set name="range">Touch</set></setters></element>
        <element name="Tricks" type="Spell" id="ID_T_TRICKS"><supports>Warlock</supports>
          <description><p>You light a candle.</p></description>
          <setters><set name="level">0</set><set name="range">10 feet</set></setters></element>
        <element name="Dark Storm" type="Spell" id="ID_T_STORM"><supports>Warlock</supports>
          <description><p>Each creature takes 2d6 Cold damage.</p></description>
          <setters><set name="level">1</set><set name="range">60 feet</set></setters></element>
        <element name="Holy Flame" type="Spell" id="ID_T_FLAME"><supports>Cleric</supports>
          <description><p>The target must succeed on a saving throw or take 1d8 Radiant damage.</p></description>
          <setters><set name="level">0</set><set name="range">60 feet</set></setters></element>
        <element name="Fire Dart" type="Spell" id="ID_T_DART"><supports>Wizard</supports>
          <description><p>Make a ranged spell attack. On a hit, the target takes 1d10 Fire damage.</p></description>
          <setters><set name="level">0</set><set name="range">120 feet</set></setters></element>

        <element name="Bonus Cantrips" type="Archetype Feature" id="ID_T_BONUS"><rules>
          <grant type="Spell" id="ID_T_FLAME" spellcasting="Warlock" /><grant type="Spell" id="ID_T_TRICKS" spellcasting="Warlock" /></rules></element>
        <element name="Cleric Cantrips" type="Class Feature" id="ID_T_CLERIC"><rules><grant type="Spell" id="ID_T_DART" spellcasting="Cleric" /></rules></element>
        <element name="Book of Shadows" type="Class Feature" id="ID_T_TOME"><rules><select type="Spell" name="Book Cantrip" supports="0" number="3" spellcasting="Warlock" /></rules></element>
        <element name="Pact Magic" type="Class Feature" id="ID_T_PACT"><rules><select type="Spell" name="Cantrip (Warlock)" supports="$(spellcasting:list), 0" spellcasting="Warlock" /></rules></element>
        """;

    private static XElement Complete(string element, string content = Content)
    {
        var document = XDocument.Parse($"<elements>{content}<element name=\"Tested\" type=\"Feat\" id=\"ID_T_TESTED\">{element}</element></elements>");
        var elements = document.Descendants("element").ToList();
        // an import runs again over the same words: nothing is added twice
        new RequirementWords(elements).Complete(elements);
        var once = document.ToString();
        new RequirementWords(elements).Complete(elements);
        document.ToString().Should().Be(once);
        return elements[^1];
    }

    private static string? Requirements(string words, string? requirements = null) =>
        Complete($"<prerequisite>{words}</prerequisite>{(requirements is null ? string.Empty : $"<requirements>{requirements}</requirements>")}").Element("requirements")?.Value;

    [TestMethod]
    [DataRow("Planescape Campaign", "[dm:Planescape Campaign]")]
    [DataRow("The Ability to Cast at Least One Spell", "[dm:The Ability to Cast at Least One Spell]")]
    [DataRow("Any Non-Good Alignment", "(ID_ALIGNMENT_NEUTRAL||ID_ALIGNMENT_CHAOTIC_EVIL)")]
    // scores and levels as the books write them
    [DataRow("Intelligence 13", "[int:13]")]
    [DataRow("Charisma 15 or higher", "[cha:15]")]
    [DataRow("Strength or Dexterity 13+", "([str:13]||[dex:13])")]
    [DataRow("Strength 13 or Dexterity 14", "([str:13]||[dex:14])")]
    [DataRow("Dexterity 13 and Wisdom 14", "[dex:13],[wis:14]")]
    [DataRow("4th level", "[level:4]")]
    [DataRow("Level 4+, Strength or Dexterity 13+", "[level:4],([str:13]||[dex:13])")]
    [DataRow("8th-level, Constitution 13 and Wisdom 13", "[level:8],[con:13],[wis:13]")]
    // and beside them what only the DM can tell
    [DataRow("Gunpowder Optional Rule, 4th Level, the Guild's Trust", "[level:4],[dm:Gunpowder Optional Rule, the Guild's Trust]")]
    [DataRow("Level 4+, Planescape Campaign", "[level:4],[dm:Planescape Campaign]")]
    // where a comma may mean "or", the whole is asked: refusing for its first part would be a guess
    [DataRow("Strength 13, or Dexterity 13", "[dm:Strength 13, or Dexterity 13]")]
    [DataRow("Strength 13, Dexterity 13 or Constitution 13", "[dm:Strength 13, Dexterity 13 or Constitution 13]")]
    [DataRow("4th level, proficiency with light, medium or heavy armor", "[dm:4th level, proficiency with light, medium or heavy armor]")]
    [DataRow("Strength 13 or a shield", "[dm:Strength 13 or a shield]")]
    [DataRow("Dexterity 13 and a shield", "[dm:Dexterity 13 and a shield]")]
    [DataRow("Strength 13 while raging", "[dm:Strength 13 while raging]")]
    public void WordsAlone_AreWhatIsAskedFor(string words, string requirements) => Requirements(words).Should().Be(requirements);

    // the kind of feat, the market an item is sold at: written in a prerequisite's place, and no condition
    [TestMethod]
    [DataRow("Origin Feat")]
    [DataRow("Dark Gift Feat")]
    [DataRow("Fighting Style Feat")]
    [DataRow("Exotic Wares")]
    [DataRow("None")]
    [DataRow("—")]
    [DataRow(",")]
    [DataRow("")]
    public void ALabel_AsksForNothing(string words) => Requirements(words).Should().BeNull();

    [TestMethod]
    [DataRow("what the expression has already is not asked twice", "Level 4+, Strength 13+", "[character:4],[str:13]", "[character:4],[str:13]")]
    [DataRow("a campaign beside a level", "Level 4+, Dragonlance Campaign", "[character:4]||[level:monk:2]", "([character:4]||[level:monk:2]),[dm:Dragonlance Campaign]")]
    // Aurora's option that lets a character take any feat still does
    [DataRow("the feat unlocker still opens it", "Level 4+, Dragonlance Campaign", "[character:4]||ID_T_PHB24_GRANTS_FEAT_UNLOCKER", "([character:4]||ID_T_PHB24_GRANTS_FEAT_UNLOCKER),[dm:Dragonlance Campaign]||ID_T_PHB24_GRANTS_FEAT_UNLOCKER")]
    [DataRow("an alignment the words rule out", "Test Order, Any Non-Good Alignment", "ID_T_ORDER", "(ID_T_ORDER),(ID_ALIGNMENT_NEUTRAL||ID_ALIGNMENT_CHAOTIC_EVIL)")]
    [DataRow("Hex, or a feature of the warlock's that curses", "5th level, hex spell or a warlock feature that curses", "[level:5]", "([level:5]),(ID_PHB_SPELL_HEX||[dm:a warlock feature that curses])")]
    public void WhatTheExpressionLeavesOut_IsAdded(string what, string words, string written, string requirements) =>
        Requirements(words, written).Should().Be(requirements, what);

    [TestMethod]
    [DataRow("one that deals damage, by an attack or a saving throw", "a Warlock Cantrip That Deals Damage",
        "ID_T_BOLT||ID_T_EDGE||ID_T_GRIP||ID_T_SHOCK||(ID_T_BONUS,ID_T_FLAME)||(ID_T_TOME,(ID_T_DART||ID_T_FLAME))")]
    [DataRow("one that attacks (Cold Grip only hinders an attack)", "a Warlock Cantrip That Deals Damage via an Attack Roll",
        "ID_T_BOLT||ID_T_EDGE||(ID_T_TOME,ID_T_DART)")]
    [DataRow("one that reaches at least 10 feet (not Green Edge, of range self, nor Near Shock)", "a Warlock Cantrip That Deals Damage and has a Range of 10+ Feet",
        "ID_T_BOLT||ID_T_GRIP||(ID_T_BONUS,ID_T_FLAME)||(ID_T_TOME,(ID_T_DART||ID_T_FLAME))")]
    public void AWarlockCantrip_IsOneOfItsList_OrGivenAsAWarlocks(string what, string words, string cantrips) =>
        Requirements($"Level 2+ Warlock, {words}", "[level:warlock:2]").Should().Be($"([level:warlock:2]),({cantrips})", what);

    [TestMethod]
    public void WithoutTheSpells_TheDmIsAsked()
    {
        Complete("<prerequisite>a Warlock Cantrip That Deals Damage</prerequisite>", content: string.Empty).Element("requirements")!.Value
            .Should().Be("[dm:a Warlock Cantrip That Deals Damage]");
    }

    [TestMethod]
    public void AnEmptyRequirementsElement_IsFilled_AndNoSecondOneAdded()
    {
        var element = Complete("<prerequisite>Planescape Campaign</prerequisite><requirements />");

        element.Elements("requirements").Should().ContainSingle().Which.Value.Should().Be("[dm:Planescape Campaign]");
    }
}
