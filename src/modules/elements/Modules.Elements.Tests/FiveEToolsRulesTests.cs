using System.Xml.Linq;
using AwesomeAssertions;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Services;
using Starlights.Modules.Elements.Services.FiveETools;
using static Starlights.Modules.Elements.Tests.FiveEToolsTestData;

namespace Starlights.Modules.Elements.Tests;

/// <summary>What the 5etools data records of feats, options, backgrounds, species and subclasses, as rules; and what of it is only reported.</summary>
[TestClass]
public class FiveEToolsRulesTests
{
    private static readonly AuroraCatalogElement[] Basics =
    [
        Aurora("ID_PROFICIENCY_SKILL_ARCANA", "Proficiency", "Skill Proficiency (Arcana)"),
        Aurora("ID_PROFICIENCY_SKILL_HISTORY", "Proficiency", "Skill Proficiency (History)"),
        Aurora("ID_TOOL_COOK", "Proficiency", "Tool Proficiency (Cook’s Utensils)"),
        Aurora("ID_TOOL_PAINTER", "Proficiency", "Tool Proficiency (Painter’s Supplies)"),
        Aurora("ID_SIZE_SMALL", "Size", "Small"),
        Aurora("ID_SIZE_MEDIUM", "Size", "Medium"),
        Aurora("ID_INTERNAL_RACIAL_TRAIT_SMALL", "Racial Trait", "Small"),
        Aurora("ID_INTERNAL_RACIAL_TRAIT_MEDIUM", "Racial Trait", "Medium"),
        Aurora("ID_VISION_DARKVISION", "Vision", "Darkvision"),
        Aurora("ID_VISION_SUPERIORDARKVISION", "Vision", "Superior Darkvision"),
        Aurora("ID_SPELL_GLIMMER", "Spell", "Glimmer"),
        Aurora("ID_SPELL_GLEAM", "Spell", "Gleam"),
        Aurora("ID_SPELL_SHINE", "Spell", "Shine"),
        Aurora("ID_SPELL_FLARE", "Spell", "Flare"),
        Aurora("ID_OPTION_KNOWN", "Class Feature", "Known Trick", "The Test Book", "Test Trick"),
        Aurora("ID_INTERNAL_GRANTS_FIGHTING_STYLE_FEATURE", "Grants", "Fighting Style Feature"),
    ];

    // ---- prerequisites ----

    [TestMethod]
    [DataRow("a list of ability scores means one of them", """{"ability": [{"str": 13}, {"dex": 13}]}""", "Strength 13+ or Dexterity 13+", "([str:13]||[dex:13])")]
    [DataRow("scores named together are all needed", """{"ability": [{"str": 13, "dex": 13}]}""", "Strength 13+ and Dexterity 13+", "([str:13],[dex:13])")]
    [DataRow("a list of tools means one of them", """{"proficiency": [{"tool": "cook's utensils"}, {"tool": "painter's supplies"}]}""", "Proficiency with Cook's Utensils or Painter's Supplies", "(ID_TOOL_COOK||ID_TOOL_PAINTER)")]
    [DataRow("different conditions are all needed", """{"level": 4, "proficiency": [{"skill": "arcana"}]}""", "Level 4+, Proficiency in Arcana", "([character:4],ID_PROFICIENCY_SKILL_ARCANA)")]
    [DataRow("a class level", """{"level": {"level": 5, "class": {"name": "Test Knight"}}}""", "Level 5+ Test Knight", "[level:test-knight:5]")]
    [DataRow("any feat of a kind", """{"featCategory": ["D"]}""", "Any Dragonmark Feat", "(ID_5ETOOLS_FEAT_TST_MARK_OF_DOORS||ID_5ETOOLS_FEAT_TST_MARK_OF_STORMS)")]
    [DataRow("no other feat of a kind that has none", """{"exclusiveFeatCategory": ["EB"]}""", "No Other Epic Boon Feat", null)]
    [DataRow("any spell at all", """{"spellcasting": true}""", "The Ability to Cast at Least One Spell", "[type:spell]")]
    [DataRow("a campaign is for the DM to say", """{"campaign": ["Testland"]}""", "Testland Campaign", "[dm:Testland Campaign]")]
    [DataRow("a sentence of its own", """{"other": "The {@b blessing} of a tester"}""", "The blessing of a tester", "[dm:The blessing of a tester]")]
    [DataRow("what can be checked still is", """{"level": 4, "campaign": ["Testland"]}""", "Level 4+, Testland Campaign", "([character:4],[dm:Testland Campaign])")]
    [DataRow("one of a choice that is not in the content", """{"feat": ["mark of doors|tst", "unheard of|tst"]}""", "Mark of Doors Feat or Unheard of Feat", "(ID_5ETOOLS_FEAT_TST_MARK_OF_DOORS||[dm:Unheard of Feat])")]
    [DataRow("one of several proficiencies needed that is not", """{"proficiency": [{"skill": ["arcana", "tinkering"]}]}""", "Proficiency in Arcana and Tinkering", "(ID_PROFICIENCY_SKILL_ARCANA,[dm:Proficiency in Tinkering])")]
    [DataRow("a feature no class of the content is marked with", """{"feature": ["Rage"]}""", "Rage Feature", "[dm:Rage Feature]")]
    [DataRow("one of two features, one with a mark", """{"feature": ["Fighting Style", "Rage"]}""", "Fighting Style or Rage Feature", "(ID_INTERNAL_GRANTS_FIGHTING_STYLE_FEATURE||[dm:Rage Feature])")]
    [DataRow("a subclass that is not in the content", """{"level": {"level": 3, "class": {"name": "Tinker"}, "subclass": {"name": "Clocks"}}}""", "Level 3+ Tinker (Clocks)", "([level:tinker:3],[dm:Clocks])")]
    [DataRow("what an infusion is put on asks nothing of the character", """{"item": ["A suit of armor (requires attunement)"]}""", "A suit of armor (requires attunement)", null)]
    [DataRow("nor does it take away what is asked besides", """{"level": 4, "item": ["A shield"]}""", "Level 4+, A shield", "[character:4]")]
    public void APrerequisite_SaysAndAsksWhatTheDataMeans(string what, string prerequisite, string words, string? requirements)
    {
        var feat = Feats($$"""{"name": "Tested", "source": "TST", "category": "G", "entries": ["It works."], "prerequisite": [{{prerequisite}}]}""")["Tested"];

        feat.Element("prerequisite")!.Value.Should().Be(words, what);
        feat.Element("requirements")?.Value.Should().Be(requirements, what);
        (feat.Element("requirements") is null).Should().Be(requirements is null, what);
    }

    [TestMethod]
    public void OneOfSeveralPrerequisites_IsEnough()
    {
        XElementTexts("""[{"level": 4, "ability": [{"str": 13}]}, {"level": 8}]""").Should().Be(("Level 4+, Strength 13+; or Level 8+", "([character:4],[str:13])||[character:8]"));
        // one that only the table can tell leaves the others to be checked: at level 8 nobody has to be asked
        XElementTexts("""[{"campaign": ["Testland"]}, {"level": 8}]""").Should().Be(("Testland Campaign; or Level 8+", "[dm:Testland Campaign]||[character:8]"));
        // one that asks nothing of the character is always met
        XElementTexts("""[{"item": ["A shield"]}, {"level": 8}]""").Should().Be(("A shield; or Level 8+", null));

        static (string?, string?) XElementTexts(string prerequisite)
        {
            var feat = Feats($$"""{"name": "Tested", "source": "TST", "category": "G", "entries": ["It works."], "prerequisite": {{prerequisite}}}""")["Tested"];
            return (feat.Element("prerequisite")?.Value, feat.Element("requirements")?.Value);
        }
    }

    [TestMethod]
    public void FeatsThatRuleOutTheirKind_DoNotRuleOutThemselves()
    {
        var made = Feats();

        made["Mark of Doors"].Element("prerequisite")!.Value.Should().Be("No Other Dragonmark Feat");
        made["Mark of Doors"].Element("requirements")!.Value.Should().Be("!ID_5ETOOLS_FEAT_TST_MARK_OF_STORMS");
        made["Mark of Storms"].Element("requirements")!.Value.Should().Be("!ID_5ETOOLS_FEAT_TST_MARK_OF_DOORS");
    }

    [TestMethod]
    public void AConditionAddedToTheDataSince_IsWrittenAndReported()
    {
        var made = Feats("""{"name": "Tested", "source": "TST", "entries": ["It works."], "prerequisite": [{"moonPhase": ["full", "new"]}]}""");

        made["Tested"].Element("prerequisite")!.Value.Should().Be("Moon Phase: full or new");
        made["Tested"].Element("requirements")!.Value.Should().Be("[dm:Moon Phase: full or new]");
        made.Reports("Tested", ImportDiagnosticCode.RequirementUnsupported).Should().ContainSingle().Which.Should().Contain("Moon Phase: full or new");
    }

    [TestMethod]
    public void AnOption_CanAskForOneMadeAfterIt()
    {
        var made = new FiveEToolsTestData().With("optionalfeatures.json", """
            {"optionalfeature": [
              {"name": "Known Trick", "source": "TST", "featureType": ["TR"], "entries": ["Aurora has it."]},
              {"name": "Deeper Trick", "source": "TST", "featureType": ["TR"], "entries": ["Deeper."], "prerequisite": [{"level": {"level": 5, "class": {"name": "Tinker"}}, "optionalfeature": ["trick of the trade|tst"]}]},
              {"name": "Trick of the Trade", "source": "TST", "featureType": ["TR"], "entries": ["A trick."]}
            ]}
            """).Translate(Basics);

        made.Names("Class Feature").Should().BeEquivalentTo(["Deeper Trick", "Trick of the Trade"]);
        // offered where Aurora offers its own option of the kind
        made["Deeper Trick"].Element("supports")!.Value.Should().Be("Test Trick");
        made["Deeper Trick"].Element("prerequisite")!.Value.Should().Be("Level 5+ Tinker, Trick of the Trade");
        made["Deeper Trick"].Element("requirements")!.Value.Should().Be("([level:tinker:5],ID_5ETOOLS_OPTION_TST_TRICK_OF_THE_TRADE)");
    }

    private static Made Feats(params string[] more) => new FiveEToolsTestData().With("feats.json", $$"""
        {"feat": [{{string.Join(",", [
            """{"name": "Mark of Doors", "source": "TST", "category": "D", "entries": ["Doors."], "prerequisite": [{"exclusiveFeatCategory": ["D"]}]}""",
            """{"name": "Mark of Storms", "source": "TST", "category": "D", "entries": ["Storms."], "prerequisite": [{"exclusiveFeatCategory": ["D"]}]}""",
            .. more])}}]}
        """).Translate(Basics);

    // ---- grants and choices ----

    [TestMethod]
    [DataRow("named ones are given", """[{"arcana": true, "history": true}]""", "grant Proficiency ID_PROFICIENCY_SKILL_ARCANA; grant Proficiency ID_PROFICIENCY_SKILL_HISTORY")]
    [DataRow("a choice among some", """[{"choose": {"from": ["arcana", "history"], "count": 2}}]""", "select Proficiency [ID_PROFICIENCY_SKILL_ARCANA|ID_PROFICIENCY_SKILL_HISTORY] x2")]
    [DataRow("one of any kind", """[{"any": 1}]""", "select Proficiency [Skill]")]
    [DataRow("one or the other", """[{"arcana": true}, {"history": true}]""", "select Proficiency [ID_PROFICIENCY_SKILL_ARCANA||ID_PROFICIENCY_SKILL_HISTORY]")]
    public void SkillProficiencies_AreGivenOrChosen(string what, string skills, string rules) =>
        string.Join("; ", Background($$""" "skillProficiencies": {{skills}} """).Rules("Tested")).Should().Be(rules, what);

    [TestMethod]
    public void AFeatOrOneOfAKind_IsOneChoiceAmongThemAll()
    {
        var made = Background(""" "feats": [{"gathered voices|tst": true}, {"anyFromCategory": {"category": ["DG"], "count": 1}}] """);

        made.Rules("Tested").Should().Equal("select Feat [ID_5ETOOLS_FEAT_TST_GATHERED_VOICES||Dark Gift]");
        // and the kind's feats are offered in it
        made["Test Gift"].Element("supports")!.Value.Should().Be("Dark Gift");
    }

    [TestMethod]
    public void SetsThatCannotBeOfferedAsOneChoice_AreReported_AndNoneIsGiven()
    {
        var made = Background(""" "feats": [{"gathered voices|tst": true, "test gift|tst": true}, {"any": 1}] """);

        made["Tested"].Element("rules").Should().BeNull();
        made.Reports("Tested", ImportDiagnosticCode.RuleUnsupported).Should().ContainSingle().Which.Should().Contain("a choice between several sets (feat)");
    }

    [TestMethod]
    public void WhatTheContentDoesNotHave_IsReported()
    {
        var made = Background(""" "feats": [{"unheard of|tst": true}], "skillProficiencies": [{"arcana": true, "juggling": true}] """);

        made.Rules("Tested").Should().Equal("grant Proficiency ID_PROFICIENCY_SKILL_ARCANA");
        made.Reports("Tested", ImportDiagnosticCode.GrantUnresolved).Should().HaveCount(2).And.Contain(m => m.Contains("Unheard of")).And.Contain(m => m.Contains("juggling"));
    }

    private static Made Background(string fields) => new FiveEToolsTestData()
        .With("feats.json", """
            {"feat": [
              {"name": "Gathered Voices", "source": "TST", "entries": ["Voices."]},
              {"name": "Test Gift", "source": "TST", "category": "DG", "entries": ["A gift."]}
            ]}
            """)
        .With("backgrounds.json", $$"""{"background": [{"name": "Tested", "source": "TST", "entries": ["You were tested."], {{fields}}}]}""")
        .Translate(Basics);

    // ---- species ----

    [TestMethod]
    [DataRow("one size", """ "size": ["M"] """, "grant Size ID_SIZE_MEDIUM")]
    [DataRow("a choice of two sizes", """ "size": ["S", "M"] """, "select Racial Trait [ID_INTERNAL_RACIAL_TRAIT_SMALL|ID_INTERNAL_RACIAL_TRAIT_MEDIUM]")]
    [DataRow("a swimmer as fast as it walks", """ "speed": {"walk": 30, "swim": true, "climb": 20} """, "stat innate speed 30 (bonus=base); stat innate speed:swim innate speed (bonus=base); stat innate speed:climb 20 (bonus=base)")]
    [DataRow("a resistance and an immunity", """ "resist": ["fire"], "immune": ["poison"] """, "grant Condition ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE; grant Condition ID_INTERNAL_CONDITION_DAMAGE_IMMUNITY_POISON")]
    [DataRow("a resistance of one's choice", """ "resist": [{"choose": {"from": ["cold", "fire"]}}] """, "select Condition [ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_COLD|ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE]")]
    public void ASpecies_GivesWhatTheDataRecords(string what, string fields, string rules) =>
        string.Join("; ", Species(fields).Rules("Testling")).Should().Be(rules, what);

    [TestMethod]
    public void WhatASpeciesGivesOnlyAtTimes_StaysInItsText()
    {
        var made = Species(""" "resist": [{"resist": ["bludgeoning"], "note": "from nonmagical attacks"}], "conditionImmune": ["charmed"] """);

        made["Testling"].Element("rules").Should().BeNull();
        made.Reports("Testling", ImportDiagnosticCode.RuleUnsupported).Should().HaveCount(2).And.Contain(m => m.Contains("depends on something")).And.Contain(m => m.Contains("immunity to a condition"));
    }

    [TestMethod]
    public void ASpeciesWithLineages_OffersThem_AndEachGivesWhatIsItsOwn()
    {
        var made = Species("""
            "size": ["M"], "speed": 30, "darkvision": 60, "resist": ["fire"],
            "entries": [{"type": "entries", "name": "Testling Lineage", "entries": ["Choose one."]}, {"type": "entries", "name": "Stubborn", "entries": ["You do not give up."]}],
            "_versions": [
              {"name": "Testling; Deep Lineage", "source": "TST", "darkvision": 120,
               "_mod": {"entries": {"mode": "replaceArr", "replace": "Testling Lineage", "items": {"type": "entries", "name": "Deep Lineage", "entries": ["You see far in the dark."]}}}},
              {"name": "Testling; Bright Lineage", "source": "TST", "additionalSpells": [{"known": {"1": ["glimmer|tst"], "3": ["gleam|tst"]}}],
               "_mod": {"entries": {"mode": "replaceArr", "replace": "Testling Lineage", "items": {"type": "entries", "name": "Bright Lineage", "entries": ["You make light."]}}}}
            ]
            """);

        // what every lineage has is the species'; the darkvision differs, so it comes with the lineage
        made.Rules("Testling").Should().Equal("grant Size ID_SIZE_MEDIUM", "stat innate speed 30 (bonus=base)", "grant Condition ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE",
            "grant Racial Trait ID_5ETOOLS_RACIAL_TRAIT_TST_TESTLING_TESTLING_LINEAGE", "grant Racial Trait ID_5ETOOLS_RACIAL_TRAIT_TST_TESTLING_STUBBORN");
        var offers = SupportsExpression.Compile((string)made["Testling Lineage"].Element("rules")!.Element("select")!.Attribute("supports")!);
        made.Elements.Where(e => e.Element("supports") is { } supports && offers(supports.Value.Split(',', StringSplitOptions.TrimEntries), (string)e.Attribute("id")!))
            .Select(e => (string)e.Attribute("name")!).Should().BeEquivalentTo(["Deep Lineage", "Bright Lineage"]);
        made.Rules("Deep Lineage").Should().Equal("grant Vision ID_VISION_SUPERIORDARKVISION");
        made.Rules("Bright Lineage").Should().Equal("grant Vision ID_VISION_DARKVISION", "grant Spell ID_SPELL_GLIMMER", "grant Spell ID_SPELL_GLEAM (level=3)");
        made["Bright Lineage"].Element("description")!.Value.Should().StartWith("You make light.");
    }

    private static Made Species(string fields) => new FiveEToolsTestData()
        .With("races.json", $$"""{"race": [{"name": "Testling", "source": "TST", {{fields}}}], "subrace": []}""").Translate(Basics);

    // ---- classes ----

    [TestMethod]
    public void ASubclass_HasItsFeaturesSpellsAndChoices()
    {
        var made = Tinker("""
            {"name": "Path of Sparks", "shortName": "Sparks", "source": "TST", "className": "Tinker", "classSource": "TST", "subclassFeatures": ["Sparks|Tinker|TST|Sparks|TST|3"],
             "additionalSpells": [{"prepared": {"3": ["glimmer|tst"], "5": ["gleam|tst"]}, "expanded": {"s1": ["shine|tst"], "5": ["flare|tst"]}}],
             "optionalfeatureProgression": [{"name": "Tricks", "featureType": ["TR"], "progression": {"3": 2, "7": 3}}],
             "featProgression": [{"name": "Fighting Style", "category": ["FS"], "progression": {"3": 1}}]}
            """);

        // the introduction names one feature, which names another: both are the character's
        made.Rules("Path of Sparks").Should().Equal(
            "grant Archetype Feature ID_5ETOOLS_SUBCLASS_FEATURE_TST_TINKER_PATH_OF_SPARKS_SPARK_SHOW_3 (level=3)",
            "grant Archetype Feature ID_5ETOOLS_SUBCLASS_FEATURE_TST_TINKER_PATH_OF_SPARKS_GRAND_FINALE_3 (level=3)",
            "select Class Feature [Test Trick] x2 (level=3)", "select Class Feature [Test Trick] (level=7)", "select Feat [Fighting Style] (level=3)",
            "grant Archetype Feature ID_5ETOOLS_SUBCLASS_FEATURE_TST_TINKER_PATH_OF_SPARKS_SPELLS (level=3)");
        made["Level 3: Grand Finale"].Element("description")!.Value.Should().StartWith("A bang.");
        var spells = made["Level 3: Path of Sparks Spells"];
        made.Rules("Level 3: Path of Sparks Spells").Should().Equal(
            "grant Spell ID_SPELL_GLIMMER (level=3, spellcasting=Tinker, prepared=true)", "grant Spell ID_SPELL_GLEAM (level=5, spellcasting=Tinker, prepared=true)");
        // spells it only adds to the class's list, by spell level or by class level, are no spells the character has
        spells.Element("spellcasting")!.ToString().Replace("\r", "").Replace("\n", "").Replace("  ", "").Should().Be("""<spellcasting name="Tinker" extend="true"><extend>ID_SPELL_SHINE</extend><extend>ID_SPELL_FLARE</extend></spellcasting>""");
    }

    [TestMethod]
    public void WhatASubclassCannotOffer_IsReported()
    {
        var made = Tinker("""
            {"name": "Path of Gaps", "shortName": "Gaps", "source": "TST", "className": "Tinker", "classSource": "TST",
             "subclassFeatures": ["Sparks|Tinker|TST|Sparks|TST|3", "Nowhere|Tinker|TST|Gaps|TST|3"],
             "additionalSpells": [{"name": "One", "known": {"3": ["glimmer|tst"]}}, {"name": "Two", "known": {"3": ["gleam|tst"]}}],
             "optionalfeatureProgression": [{"name": "Unknown Things", "featureType": ["ZZ"], "progression": {"3": 1}}]}
            """);

        made.Reports("Path of Gaps", ImportDiagnosticCode.ClassFeatureMissing).Should().ContainSingle().Which.Should().Contain("Nowhere");
        made.Reports("Path of Gaps", ImportDiagnosticCode.RuleUnsupported).Should().HaveCount(2)
            .And.Contain(m => m.Contains("a choice between several sets of spells")).And.Contain(m => m.Contains("a choice (Unknown Things) of something Starfall has none of"));
        made.Elements.Descendants("grant").Select(g => (string)g.Attribute("type")!).Should().NotContain("Spell");
    }

    private static Made Tinker(string subclass) => new FiveEToolsTestData()
        .With("optionalfeatures.json", """{"optionalfeature": [{"name": "Known Trick", "source": "TST", "featureType": ["TR"], "entries": ["Aurora has it."]}]}""")
        .With("class/class-tinker.json", $$"""
            {"class": [{"name": "Tinker", "source": "TST", "hd": {"number": 1, "faces": 8}, "classFeatures": [{"classFeature": "Path|Tinker|TST|3", "gainSubclassFeature": true}]}],
             "classFeature": [{"name": "Path", "source": "TST", "className": "Tinker", "classSource": "TST", "level": 3, "entries": ["Choose a path."]}],
             "subclass": [{{subclass}}],
             "subclassFeature": [
              {"name": "Sparks", "source": "TST", "className": "Tinker", "classSource": "TST", "subclassShortName": "Sparks", "subclassSource": "TST", "level": 3,
               "entries": ["You like sparks.", {"type": "refSubclassFeature", "subclassFeature": "Spark Show|Tinker|TST|Sparks|TST|3"}]},
              {"name": "Spark Show", "source": "TST", "className": "Tinker", "classSource": "TST", "subclassShortName": "Sparks", "subclassSource": "TST", "level": 3,
               "entries": ["Sparks fly.", {"type": "refSubclassFeature", "subclassFeature": "Grand Finale|Tinker|TST|Sparks|TST|3|TST"}]},
              {"name": "Grand Finale", "source": "TST", "className": "Tinker", "classSource": "TST", "subclassShortName": "Sparks", "subclassSource": "TST", "level": 3, "entries": ["A bang."]}
             ]}
            """)
        .Translate(Basics);
}
