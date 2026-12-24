using System.Xml.Linq;
using AwesomeAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Services.FiveETools;
using static Starlights.Modules.Elements.Tests.FiveEToolsTestData;

namespace Starlights.Modules.Elements.Tests;

/// <summary>Magic items made from the 5etools data: their texts and figures, what they give, and which of them Aurora has already.</summary>
[TestClass]
public class FiveEToolsItemTests
{
    private static readonly AuroraCatalogElement[] Basics =
    [
        Aurora("ID_ARMOR_PLATE", "Armor", "Plate"),
        Aurora("ID_WEAPON_JAVELIN", "Weapon", "Javelin"),
        Aurora("ID_WOTC_PHB24_WEAPON_PROPERTY_SLOW", "Weapon Property", "Slow"),
    ];

    private const string PlainItems = """
        {"baseitem": [
          {"name": "Javelin", "source": "XPHB", "type": "M|XPHB", "weaponCategory": "simple", "dmg1": "1d6", "dmgType": "P", "property": ["T|XPHB"], "range": "30/120", "mastery": ["Slow|XPHB"], "weight": 2},
          {"name": "Plate Armor", "source": "XPHB", "type": "HA|XPHB", "ac": 18, "strength": "15", "stealth": true, "weight": 65}
         ],
         "itemEntry": [{"name": "Ring of Testing", "source": "NEW", "entriesTemplate": ["You have {@b resistance} to {{item.resist}} damage while wearing this {{item.detail1}} ring."]}]}
        """;

    private static Made Items(params string[] items) => Items(null, Basics, items);

    private static Made Items(Func<string, bool>? imported, IEnumerable<AuroraCatalogElement> aurora, params string[] items) => new FiveEToolsTestData()
        .With("items-base.json", PlainItems)
        .With("items.json", $$"""{"item": [{{string.Join(",", items)}}]}""")
        .Translate(aurora, imported);

    // ---- text ----

    [TestMethod]
    public void ATextSeveralItemsShare_IsFilledInFromEach()
    {
        var made = Items("""{"name": "Ring of Test Fire", "source": "NEW", "type": "RG|XDMG", "rarity": "rare", "resist": ["fire"], "detail1": "red", "entries": ["{#itemEntry Ring of Testing|NEW}"]}""");

        made["Ring of Test Fire"].Element("description")!.Value.Should().StartWith("You have resistance to fire damage while wearing this red ring.");
        made.Rules("Ring of Test Fire").Should().Equal("grant Condition ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE");
    }

    [TestMethod]
    public void ASharedTextTheDataLacks_IsReported()
    {
        var made = Items("""{"name": "Ring of Gaps", "source": "NEW", "type": "RG|XDMG", "rarity": "rare", "entries": ["{#itemEntry Ring of Nothing|NEW}", "It glows."]}""");

        made["Ring of Gaps"].Element("description")!.Value.Should().StartWith("It glows.");
        made.Reports("Ring of Gaps", ImportDiagnosticCode.GrantUnresolved).Should().ContainSingle().Which.Should().Contain("Ring of Nothing");
    }

    // ---- figures ----

    [TestMethod]
    [DataRow(5000, "50", "gp")]
    [DataRow(150, "15", "sp")]
    [DataRow(5, "5", "cp")]
    public void APrice_IsInTheCoinItIsAWholeNumberOf(int copper, string amount, string coin)
    {
        var cost = Items($$"""{"name": "Test Trinket", "source": "NEW", "wondrous": true, "rarity": "common", "value": {{copper}}, "entries": ["A trinket."]}""")
            ["Test Trinket"].Element("setters")!.Elements("set").Single(s => (string)s.Attribute("name")! == "cost");

        (cost.Value, (string)cost.Attribute("currency")!).Should().Be((amount, coin));
    }

    [TestMethod]
    public void ArmorMadeFromASuit_NamesItAsAuroraDoes()
    {
        // 5etools' "Plate Armor" is Aurora's "Plate", by which the app finds its armor class
        var made = Items("""{"name": "Test Plate", "source": "NEW", "type": "HA|XPHB", "baseItem": "plate armor|xphb", "rarity": "rare", "bonusAc": "+1", "ac": 18, "strength": "15", "stealth": true, "entries": ["Shiny."]}""");

        (made.Setter("Test Plate", "armor"), made.Setter("Test Plate", "enhancement"), made.Setter("Test Plate", "armorClass")).Should().Be(("Plate", "1", null));
    }

    [TestMethod]
    public void ArmorMadeFromNoSuit_HasFiguresOfItsOwn()
    {
        var made = Items("""{"name": "Test Hide", "source": "NEW", "type": "MA|XPHB", "rarity": "rare", "ac": 15, "stealth": true, "entries": ["Furry."]}""");

        (made.Setter("Test Hide", "armor"), made.Setter("Test Hide", "armorClass"), made.Setter("Test Hide", "stealth")).Should().Be(("Medium", "15", "Disadvantage"));
    }

    [TestMethod]
    public void AWeaponMadeFromAnother_KeepsOnlyTheFiguresThatDiffer()
    {
        var made = Items(
            """{"name": "Test Javelin", "source": "NEW", "type": "M|XPHB", "baseItem": "javelin|xphb", "rarity": "rare", "weaponCategory": "simple", "dmg1": "1d6", "dmgType": "P", "property": ["T|XPHB"], "range": "30/120", "mastery": ["Slow|XPHB"], "entries": ["Pointy."]}""",
            """{"name": "Far Test Javelin", "source": "NEW", "type": "M|XPHB", "baseItem": "javelin|xphb", "rarity": "rare", "weaponCategory": "simple", "dmg1": "1d6", "dmgType": "P", "property": ["T|XPHB", "L|XPHB"], "range": "60/150", "mastery": ["Slow|XPHB"], "entries": ["Pointier."]}""");

        (made.Setter("Test Javelin", "weapon"), made.Setter("Test Javelin", "damage"), made.Setter("Test Javelin", "range")).Should().Be(("Javelin", null, null));
        (made.Setter("Far Test Javelin", "weapon"), made.Setter("Far Test Javelin", "damage"), made.Setter("Far Test Javelin", "range")).Should().Be(("Javelin", "1d6", "60/150"));
        made["Far Test Javelin"].Element("supports")!.Value.Should().Be("ID_INTERNAL_WEAPON_PROPERTY_LIGHT, ID_INTERNAL_WEAPON_PROPERTY_THROWN");
    }

    [TestMethod]
    public void AWeaponMadeFromNoOther_IsWrittenAsAurorasOwn()
    {
        var made = Items(
            """{"name": "Test Ball", "source": "NEW", "type": "M|XPHB", "rarity": "rare", "weaponCategory": "martial", "dmg1": "1d4", "dmgType": "B", "dmg2": "1d6", "property": ["V|XPHB"], "mastery": ["Slow|XPHB"], "entries": ["Round."]}""",
            """{"name": "Test Lash", "source": "NEW", "type": "M|XPHB", "rarity": "rare", "dmg1": "1d4", "dmgType": "S", "entries": ["Whips."]}""");

        made["Test Ball"].Element("supports")!.Value.Should().Be("ID_INTERNAL_WEAPON_CATEGORY_MARTIAL_MELEE, ID_INTERNAL_WEAPON_PROPERTY_VERSATILE, ID_WOTC_PHB24_WEAPON_PROPERTY_SLOW");
        (made.Setter("Test Ball", "damage"), made.Setter("Test Ball", "versatile")).Should().Be(("1d4", "1d6"));
        // simple or martial decides who is proficient: without it the figures would be a guess
        made.Setter("Test Lash", "damage").Should().BeNull();
        made.Reports("Test Lash", ImportDiagnosticCode.RuleUnsupported).Should().ContainSingle().Which.Should().Contain("simple or a martial weapon");
    }

    // ---- what it gives ----

    [TestMethod]
    public void AResistanceThatLastsAWhile_IsNotGivenForGood()
    {
        var made = Items("""{"name": "Test Card", "source": "NEW", "wondrous": true, "rarity": "rare", "resist": ["fire", "cold"], "entries": ["You have resistance to cold damage while you hold it. As an action, you gain resistance to fire damage for 1 minute."]}""");

        made.Rules("Test Card").Should().Equal("grant Condition ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_COLD");
        made.Reports("Test Card", ImportDiagnosticCode.RuleUnsupported).Should().ContainSingle().Which.Should().Contain("a damage resistance it does not give all the time");
    }

    [TestMethod]
    public void WhatOnlyOneFormOfAnItemGives_IsThatFormsAlone()
    {
        var made = Items(
            """{"name": "Test Staff", "source": "NEW", "staff": true, "rarity": "rare", "resist": ["necrotic", "radiant"], "entries": ["It has two forms."]}""",
            """{"name": "Test Staff (Dark)", "source": "NEW", "resist": ["necrotic"], "_copy": {"name": "Test Staff", "source": "NEW"}}""",
            """{"name": "Test Staff (Light)", "source": "NEW", "resist": ["radiant"], "_copy": {"name": "Test Staff", "source": "NEW"}}""");

        made["Test Staff"].Element("rules").Should().BeNull();
        made.Reports("Test Staff", ImportDiagnosticCode.RuleUnsupported).Should().ContainSingle();
        made.Rules("Test Staff (Dark)").Should().Equal("grant Condition ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_NECROTIC");
        made.Rules("Test Staff (Light)").Should().Equal("grant Condition ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_RADIANT");
    }

    [TestMethod]
    public void AttunementOneMayLeave_IsNotNeeded()
    {
        var made = Items(
            """{"name": "Test Club", "source": "NEW", "wondrous": true, "rarity": "rare", "reqAttune": "optional", "entries": ["Attune to it for more."]}""",
            """{"name": "Test Orb", "source": "NEW", "wondrous": true, "rarity": "rare", "reqAttune": "by a Tester", "entries": ["An orb."]}""");

        (made.Setter("Test Club", "attunement"), made.Setter("Test Orb", "attunement")).Should().Be((null, "true"));
    }

    [TestMethod]
    [DataRow("a field no rule can say", """ "critThreshold": 19 """, "critical hits on lower rolls")]
    [DataRow("damage of what is no weapon", """ "dmg1": "2d8" """, "the damage of an item that is no weapon")]
    [DataRow("a score of one's choice", """ "ability": {"choose": [{"from": ["int", "wis"], "count": 1, "amount": 2}]} """, "a change of an ability score that depends on a choice")]
    [DataRow("a speed that depends on something", """ "modifySpeed": {"multiply": {"walk": 2}} """, "a change of its wearer's speed (multiply walk)")]
    public void WhatNoRuleCanSay_IsReported(string what, string field, string report)
    {
        var made = Items($$"""{"name": "Test Thing", "source": "NEW", "wondrous": true, "rarity": "rare", {{field}}, "entries": ["A thing."]}""");

        made["Test Thing"].Element("rules").Should().BeNull(what);
        made.Reports("Test Thing", ImportDiagnosticCode.RuleUnsupported).Should().ContainSingle(what).Which.Should().Contain(report);
    }

    // ---- which of them Aurora has ----

    [TestMethod]
    [DataRow("the same words in another order", "+1 Moon Test Sickle", "Moon Test Sickle, +1", false)]
    [DataRow("one letter off", "Brandolin Test Primer", "Bradolin Test Primer", false)]
    [DataRow("another strength of it", "+2 Moon Test Sickle", "Moon Test Sickle, +1", true)]
    [DataRow("a short name one letter off is another thing", "Test Rod", "Test Rug", true)]
    public void AnItemOfTheSameBookUnderAnotherSpelling_IsNotMadeAgain(string what, string name, string aurorasName, bool made)
    {
        var aurora = Basics.Append(Aurora("ID_TEST_KNOWN", "Magic Item", aurorasName, "The New Test Book"));

        Items(null, aurora, $$"""{"name": "{{name}}", "source": "NEW", "wondrous": true, "rarity": "rare", "entries": ["A thing."]}""")
            .Names("Magic Item").Any().Should().Be(made, what);
    }

    [TestMethod]
    public void ACopyImportedBefore_IsKeptUpToDate_ThoughAuroraHasItNow()
    {
        var aurora = Basics.Append(Aurora("ID_TEST_KNOWN", "Magic Item", "Test Orb", "The New Test Book"));
        const string item = """{"name": "Test Orb", "source": "NEW", "wondrous": true, "rarity": "rare", "entries": ["An orb."]}""";

        Items(null, aurora, item).Names("Magic Item").Should().BeEmpty("a new installation takes Aurora's");
        Items(id => id == "ID_5ETOOLS_MAGIC_ITEM_NEW_TEST_ORB", aurora, item).Names("Magic Item").Should().Equal("Test Orb");
    }

    [TestMethod]
    public void AGodImportedBefore_IsKeptUpToDate_ThoughAuroraHasItNow()
    {
        var data = new FiveEToolsTestData().With("deities.json", """{"deity": [{"name": "Tésta", "source": "NEW", "pantheon": "P"}, {"name": "Other", "source": "NEW", "pantheon": "P"}]}""");
        var lore = new FiveEToolsData(new FiveEToolsOptions(data.Folder), NullLogger<FiveEToolsData>.Instance);
        IEnumerable<string> Made(Func<string, bool>? imported) => lore.DeitiesAsAurora(new HashSet<string> { "Testa" }, [], imported)!.Root!.Elements().Select(e => (string)e.Attribute("name")!);

        Made(null).Should().Equal("Other");
        Made(id => id == "ID_5ETOOLS_DEITY_NEW_P_T_STA").Should().Equal("Tésta", "Other");
    }

    [TestMethod]
    public void AnItemMadeFromOneAuroraHas_IsOneOfItsOwn()
    {
        var aurora = Basics.Append(Aurora("ID_TEST_KNOWN", "Magic Item", "Test Staff", "The New Test Book"));

        Items(null, aurora,
                """{"name": "Test Staff", "source": "NEW", "staff": true, "rarity": "rare", "entries": ["A staff."]}""",
                """{"name": "Someone's Rod", "source": "TST", "_copy": {"name": "Test Staff", "source": "NEW", "_mod": {"entries": {"mode": "appendArr", "items": "It is Someone's."}}}}""")
            .Names("Magic Item").Should().Equal("Someone's Rod");
    }

    [TestMethod]
    public void MagicVersionsOfAnyWeapon_AreCounted_NotMade()
    {
        var made = new FiveEToolsTestData().With("magicvariants.json", """
            {"magicvariant": [
              {"name": "Tester's Blade", "type": "GV|DMG", "requires": [{"weapon": true}], "inherits": {"source": "NEW", "rarity": "rare", "nameSuffix": " of Testing", "entries": ["Sharp."]}},
              {"name": "Known Blade", "type": "GV|DMG", "requires": [{"weapon": true}], "inherits": {"source": "NEW", "rarity": "rare", "entries": ["Sharp."]}},
              {"name": "Copied Blade", "source": "TST", "_copy": {"name": "Tester's Blade", "source": "NEW", "_mod": {"inherits.source": {"mode": "setProp", "value": "TST"}}}}
            ]}
            """).Translate(Basics.Append(Aurora("ID_TEST_KNOWN", "Magic Item", "Known Blade", "The New Test Book")));

        made.Elements.Should().BeEmpty();
        made.Diagnostics.Where(d => d.Code == ImportDiagnosticCode.EntriesSkipped).Select(d => (d.Detail, d.Count)).Should().BeEquivalentTo(new[] { ("aurora-has-it", (int?)1), ("generic-variant", 2) });
    }
}
