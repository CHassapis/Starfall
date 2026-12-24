using AwesomeAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using System.Transactions;
using System.Xml.Linq;
using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Domain;
using Starlights.Modules.Elements.Domain.Components;
using Starlights.Modules.Elements.Services;
using Starlights.Modules.Elements.Services.FiveETools;
using Starlights.Platform.Data;

namespace Starlights.Modules.Elements.Tests;

[TestClass]
public class AuroraImporterAppendTests
{
    public TestContext TestContext { get; set; } = default!;

    // the appends sort before the elements they add to, and a third file repeats them (a pull request copying a merged file)
    private const string Appends = """
        <elements>
          <append id="ID_TEST_SKILL"><supports>Artificer,ID_TEST_CLASS</supports></append>
          <append id="ID_TEST_FEATURE">
            <rules>
              <select type="Class Feature" name="Extra Plan" supports="Plan" level="9" />
              <grant type="Grants" id="ID_TEST_OTHER" />
            </rules>
          </append>
          <append id="ID_TEST_MISSING"><supports>Artificer</supports></append>
        </elements>
        """;

    private const string Elements = """
        <elements>
          <element name="Arcana" type="Proficiency" source="Test" id="ID_TEST_SKILL"><supports>Skill,Intelligence</supports></element>
          <element name="Replicate" type="Class Feature" source="Test" id="ID_TEST_FEATURE">
            <rules><select type="Class Feature" name="Plans" supports="Plan" number="4" /></rules>
          </element>
          <element name="Bag of Holding" type="Class Feature" source="Test" id="ID_TEST_PLAN">
            <supports>Plan</supports>
            <requirements>[level:artificer:6]</requirements>
            <prerequisites>Artificer Level 6+</prerequisites>
          </element>
          <element name="Other" type="Grants" source="Test" id="ID_TEST_OTHER" />
        </elements>
        """;

    private string _root = null!;

    [TestInitialize]
    public void Setup()
    {
        _root = Directory.CreateTempSubdirectory("aurora-append-tests").FullName;
        Directory.CreateDirectory(Path.Combine(_root, "content"));
        var homebrew = Directory.CreateDirectory(Path.Combine(_root, "homebrew")).FullName;
        File.WriteAllText(Path.Combine(homebrew, "a-appends.xml"), Appends);
        File.WriteAllText(Path.Combine(homebrew, "b-elements.xml"), Elements);
        File.WriteAllText(Path.Combine(homebrew, "c-repeated.xml"), Appends);
    }

    [TestCleanup]
    public void Cleanup() => Directory.Delete(_root, recursive: true);

    private async Task<Dictionary<string, Element>> ImportAsync()
    {
        var added = new List<Element>();
        var repository = new Mock<IElementsRepository>();
        repository.Setup(x => x.GetElementSummariesAsync()).ReturnsAsync([]);
        repository.Setup(x => x.Add(It.IsAny<Element>())).Callback<Element>(added.Add);
        var persistence = new Mock<IPersistence>();
        persistence.Setup(x => x.GetRepository<IElementsRepository>()).Returns(repository.Object);

        var importer = new AuroraImporter(
            NullLogger<AuroraImporter>.Instance,
            persistence.Object,
            new AuroraImporterOptions(Path.Combine(_root, "content"), HomebrewPath: Path.Combine(_root, "homebrew")),
            new FiveEToolsData(new FiveEToolsOptions(Path.Combine(_root, "no-5etools")), NullLogger<FiveEToolsData>.Instance));
        await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, cancellationToken: TestContext.CancellationToken);

        return added.ToDictionary(e => e.GetRequiredComponent<AuroraSourceComponent>().AuroraId);
    }

    [TestMethod]
    public async Task FailedRebuild_RollsBackTheEarlierSave()
    {
        var repository = new Mock<IElementsRepository>();
        repository.Setup(x => x.GetElementSummariesAsync()).ReturnsAsync([]);
        repository.Setup(x => x.GetAuroraXmlAsync()).ReturnsAsync(new Dictionary<Guid, string>());
        var persistence = new Mock<IPersistence>();
        persistence.Setup(x => x.GetRepository<IElementsRepository>()).Returns(repository.Object);
        var probe = new TransactionProbe();
        var saves = 0;
        persistence.Setup(x => x.SaveChangesAsync()).Returns(() =>
        {
            Transaction.Current.Should().NotBeNull();
            if (++saves == 1)
            {
                Transaction.Current!.EnlistVolatile(probe, EnlistmentOptions.None);
                return Task.FromResult(1);
            }
            throw new InvalidOperationException("synthetic rebuild save failure");
        });
        var importer = new AuroraImporter(NullLogger<AuroraImporter>.Instance, persistence.Object,
            new AuroraImporterOptions(Path.Combine(_root, "content"), HomebrewPath: Path.Combine(_root, "homebrew")),
            new FiveEToolsData(new FiveEToolsOptions(Path.Combine(_root, "no-5etools")), NullLogger<FiveEToolsData>.Instance));
        Func<Task> import = async () => await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: true, cancellationToken: TestContext.CancellationToken);
        await import.Should().ThrowAsync<InvalidOperationException>();
        saves.Should().Be(2);
        probe.RolledBack.Should().BeTrue();
        probe.Committed.Should().BeFalse();
    }

    [TestMethod]
    public async Task AppendedSupports_AreMergedOnce()
    {
        var elements = await ImportAsync();

        var skill = elements["ID_TEST_SKILL"];
        skill.GetRequiredComponent<SupportsComponent>().Supports.Should().Equal("Skill", "Intelligence", "Artificer", "ID_TEST_CLASS");
        skill.GetRequiredComponent<AuroraSourceComponent>().RawXml.Should().Contain("<supports>Skill,Intelligence,Artificer,ID_TEST_CLASS</supports>");
    }

    [TestMethod]
    public async Task AppendedRules_AreAddedOnce()
    {
        var elements = await ImportAsync();

        var feature = elements["ID_TEST_FEATURE"];
        feature.GetComponents<SelectionRuleComponent>().Select(s => (s.Name, s.LevelRequirement)).Should().Equal(("Plans", 0), ("Extra Plan", 9));
        feature.GetComponents<IncludeRuleComponent>().Should().ContainSingle();
    }

    [TestMethod]
    public void BuiltInFixes_AddTheTextOnlyItemBonuses()
    {
        var appends = BuiltInContentFixes();

        appends["ID_WOTC_DMG24_MAGIC_ITEM_SHIELD_OF_THE_CAVALIER"].Should().Equal(("ac:shield", "2", "enhancement"));
        appends["ID_WOTC_BOMT_MAGIC_ITEM_JESTERS_MASK"].Should().BeEquivalentTo(new[] { "bard", "paladin", "sorcerer", "warlock" }
            .SelectMany(c => new (string, string, string?)[] { ($"{c}:spellcasting:attack", "3", null), ($"{c}:spellcasting:dc", "3", null) }));
    }

    [TestMethod]
    public async Task BuiltInFixes_ReachTheElementTheyAppendTo()
    {
        // the real Shield of the Cavalier's id, defined in the imported files: the built-in append gives it the +2
        File.WriteAllText(Path.Combine(_root, "homebrew", "d-shield.xml"), """
            <elements>
              <element name="Shield of the Cavalier" type="Magic Item" source="Test" id="ID_WOTC_DMG24_MAGIC_ITEM_SHIELD_OF_THE_CAVALIER">
                <setters><set name="armor">ID_INTERNAL_ARMOR_GROUP_SHIELD</set></setters>
              </element>
            </elements>
            """);

        var elements = await ImportAsync();

        elements["ID_WOTC_DMG24_MAGIC_ITEM_SHIELD_OF_THE_CAVALIER"].GetComponents<StatisticRuleComponent>()
            .Select(s => (s.Name, s.Value, s.StackingBonus)).Should().Equal(("ac:shield", "2", "enhancement"));
    }

    [TestMethod]
    public async Task AppendedSetters_FillWhatIsMissing_AndKeepWhatIsThere()
    {
        File.WriteAllText(Path.Combine(_root, "homebrew", "d-weapons.xml"), """
            <elements>
              <element name="Plain Mace" type="Magic Item" source="Test" id="ID_TEST_MACE"><setters><set name="type">Weapon</set></setters></element>
              <element name="Already Plus Two" type="Magic Item" source="Test" id="ID_TEST_PLUS_TWO"><setters><set name="enhancement">2</set></setters></element>
              <element name="No Setters" type="Magic Item" source="Test" id="ID_TEST_BARE" />
              <append id="ID_TEST_MACE"><setters><set name="enhancement">1</set></setters></append>
              <append id="ID_TEST_PLUS_TWO"><setters><set name="enhancement">5</set></setters></append>
              <append id="ID_TEST_BARE"><setters><set name="enhancement">3</set></setters></append>
            </elements>
            """);

        var elements = await ImportAsync();

        string Xml(string id) => elements[id].GetRequiredComponent<AuroraSourceComponent>().RawXml;
        Xml("ID_TEST_MACE").Should().Contain("<set name=\"enhancement\">1</set>").And.Contain("<set name=\"type\">Weapon</set>");
        Xml("ID_TEST_PLUS_TWO").Should().Contain("<set name=\"enhancement\">2</set>").And.NotContain(">5<");
        Xml("ID_TEST_BARE").Should().Contain("<set name=\"enhancement\">3</set>");
    }

    [TestMethod]
    public void CorrectRules_ReadsAGrantsIdFromItsName_OnlyWhenItIsOne()
    {
        var document = XDocument.Parse("""
            <elements><element id="ID_TEST_FEATURE" name="Test" type="Archetype Feature"><rules>
              <grant type="Condition" name="ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_RADIANT" />
              <grant type="Spell" id="ID_TEST_SPELL" name="ID_TEST_OTHER" />
              <grant type="Spell" name="Fireball" />
            </rules></element></elements>
            """);

        Services.BuiltIn.BuiltInContent.CorrectRules([document]);

        document.Descendants("grant").Select(g => (string?)g.Attribute("id")).Should().Equal("ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_RADIANT", "ID_TEST_SPELL", null);
    }

    [TestMethod]
    public void CorrectBookNames_WritesABookAsItsSourceElementDoes()
    {
        var books = XDocument.Parse("""
            <elements>
              <element id="ID_SOURCE_GUIDE" name="A Guide To Testing" type="Source" source="Core" />
              <element id="ID_SOURCE_HANDBOOK" name="Tester’s Handbook" type="Source" source="Core" />
              <element id="ID_SOURCE_HANDBOOK_24" name="Tester’s Handbook (2024)" type="Source" source="Core" />
            </elements>
            """);
        var content = XDocument.Parse("""
            <elements>
              <element id="ID_A" name="A" type="Feat" source="A Guide to Testing" />
              <element id="ID_B" name="B" type="Feat" source="Tester's Handbook" />
              <element id="ID_C" name="C" type="Feat" source="Tester’s Handbook (2024)" />
              <element id="ID_D" name="D" type="Feat" source="A Book Without an Element" />
              <element id="ID_E" name="E" type="Feat" />
            </elements>
            """);

        Services.BuiltIn.BuiltInContent.CorrectBookNames([books, content]);

        content.Descendants("element").Select(e => (string?)e.Attribute("source")).Should()
            .Equal("A Guide To Testing", "Tester’s Handbook", "Tester’s Handbook (2024)", "A Book Without an Element", null);
    }

    [TestMethod]
    public void BuiltInFixes_AddAlwaysOnFeatureRulesWrittenOnlyInText()
    {
        var appends = Services.BuiltIn.BuiltInContent.FixesDocument().Root!.Elements("append").ToLookup(a => (string)a.Attribute("id")!);

        appends["ID_WOTC_AU_FEAT_TRANSMUTED_ANATOMY"].Single().Descendants("stat").Select(s => ((string)s.Attribute("name")!, (string)s.Attribute("value")!)).Should().Equal(("innate speed", "5"));
        appends["ID_WOTC_RHW_ARCHETYPE_SORCERER_SHADOW_SORCERY_POWER_OF_SHADOW"].Single().Descendants("grant").Single().Attribute("id")!.Value.Should().Be("ID_VISION_SUPERIORDARKVISION");
    }

    [TestMethod]
    public void CorrectRules_ReadsSpeedAsTheWalkingSpeed_AndFixesSingleRules()
    {
        var document = XDocument.Parse("""
            <elements>
              <element name="Slippers of Spider Climbing" type="Magic Item" id="ID_TEST_SLIPPERS"><rules><stat name="speed:climb" value="speed" bonus="base" /></rules></element>
              <element name="Owlin" type="Race" id="ID_TEST_OWLIN"><rules><stat name="speed:fly" value="speed" bonus="base" /><stat name="speed" value="-10" bonus="armor" /></rules></element>
              <element name="Watchful Helm" type="Magic Item" id="ID_WOTC_CM_MAGIC_ITEM_WATCHFUL_HELM"><rules><stat name="ac:armored:enhancement" value="1" bonus="enhancement" /></rules></element>
              <element name="Hammer of Thunderbolts" type="Magic Item" id="ID_WOTC_DMG_MAGIC_ITEM_HAMMER_OF_THUNDERBOLTS"><rules><stat name="strength" value="4" /><stat name="strength:max:extra" value="10" bonus="base" /></rules></element>
            </elements>
            """);

        Services.BuiltIn.BuiltInContent.CorrectRules([document]);

        string Xml(string id) => document.Descendants("element").Single(e => (string?)e.Attribute("id") == id).Element("rules")!.ToString(SaveOptions.DisableFormatting);
        Xml("ID_TEST_SLIPPERS").Should().Contain("value=\"innate speed\"");
        Xml("ID_TEST_OWLIN").Should().Contain("name=\"speed:fly\" value=\"innate speed\"").And.Contain("name=\"speed\" value=\"-10\"");
        Xml("ID_WOTC_CM_MAGIC_ITEM_WATCHFUL_HELM").Should().Be("<rules><stat name=\"ac:misc\" value=\"1\" /></rules>");
        var hammer = Xml("ID_WOTC_DMG_MAGIC_ITEM_HAMMER_OF_THUNDERBOLTS");
        hammer.Should().Contain("requirements=\"ID_WOTC_DMG_MAGIC_ITEM_GAUNTLETS_OF_OGRE_POWER,(ID_WOTC_DMG_MAGIC_ITEM_BELT_OF_HILL_GIANT_STRENGTH||");
        System.Text.RegularExpressions.Regex.Matches(hammer, "requirements=").Count.Should().Be(2);
    }

    [TestMethod]
    public void BuiltInFixes_GrantShadowArtsItsDarknessSpell()
    {
        var append = Services.BuiltIn.BuiltInContent.FixesDocument().Descendants("append")
            .Single(a => (string)a.Attribute("id")! == "ID_WOTC_PHB24_ARCHETYPE_FEATURE_MONK_SHADOW_SHADOW_ARTS");
        append.Descendants("grant").Select(g => ((string)g.Attribute("type")!, (string)g.Attribute("id")!))
            .Should().Equal(("Spell", "ID_WOTC_PHB24_SPELL_DARKNESS"));
    }

    [TestMethod]
    public void CorrectRules_GivesTextOnlyLimitsAUsageLine_UnlessTheContentHasOne()
    {
        var document = XDocument.Parse("""
            <elements>
              <element name="Spirit Totem" type="Archetype Feature" id="ID_WOTC_XGTE_ARCHETYPE_FEATURE_SHEPHERD_SPIRIT_TOTEM"><sheet action="Bonus Action" /></element>
              <element name="Arcane Recovery" type="Class Feature" id="ID_WOTC_PHB_CLASS_FEATURE_WIZARD_ARCANE_RECOVERY"><description><p>Once per day…</p></description></element>
              <element name="Dread Ambusher" type="Archetype Feature" id="ID_WOTC_PHB24_ARCHETYPE_FEATURE_RANGER_GLOOM_STALKER_DREAD_AMBUSHER"><sheet /><rules><stat name="initiative" value="wisdom:modifier" /></rules></element>
              <element name="Star Map" type="Archetype Feature" id="ID_WOTC_TCOE_ARCHETYPE_FEATURE_CIRCLE_OF_STARS_STAR_MAP"><sheet usage="2/Long Rest" /></element>
              <element name="Unrelated" type="Class Feature" id="ID_TEST_UNRELATED"><sheet /></element>
            </elements>
            """);

        Services.BuiltIn.BuiltInContent.CorrectRules([document]);

        XElement Element(string id) => document.Descendants("element").Single(e => (string?)e.Attribute("id") == id);
        string? Usage(string id) => (string?)Element(id).Element("sheet")?.Attribute("usage");
        Usage("ID_WOTC_XGTE_ARCHETYPE_FEATURE_SHEPHERD_SPIRIT_TOTEM").Should().Be("1/Short Rest");
        ((string?)Element("ID_WOTC_XGTE_ARCHETYPE_FEATURE_SHEPHERD_SPIRIT_TOTEM").Element("sheet")!.Attribute("action")).Should().Be("Bonus Action");
        Usage("ID_WOTC_PHB_CLASS_FEATURE_WIZARD_ARCANE_RECOVERY").Should().Be("1/Long Rest");
        // "a number of times equal to your Wisdom modifier (minimum of once)": a statistic of its own, 1 or the modifier
        Usage("ID_WOTC_PHB24_ARCHETYPE_FEATURE_RANGER_GLOOM_STALKER_DREAD_AMBUSHER").Should().Be("{{dread ambusher:uses}}/Long Rest");
        Element("ID_WOTC_PHB24_ARCHETYPE_FEATURE_RANGER_GLOOM_STALKER_DREAD_AMBUSHER").Element("rules")!.Elements("stat")
            .Select(x => ((string)x.Attribute("name")!, (string)x.Attribute("value")!))
            .Should().Equal(("initiative", "wisdom:modifier"), ("dread ambusher:uses", "1"), ("dread ambusher:uses", "wisdom:modifier"));
        // an upstream usage line wins; other elements are untouched
        Usage("ID_WOTC_TCOE_ARCHETYPE_FEATURE_CIRCLE_OF_STARS_STAR_MAP").Should().Be("2/Long Rest");
        Usage("ID_TEST_UNRELATED").Should().BeNull();
    }

    [TestMethod]
    public void BuiltInFixes_CoverEveryTextOnlyBonus()
    {
        var fixes = Services.BuiltIn.BuiltInContent.FixesDocument().Descendants("append").ToDictionary(a => (string)a.Attribute("id")!);

        string? Enhancement(string id) => (string?)fixes[id].Element("setters")?.Elements("set").Single(s => (string?)s.Attribute("name") == "enhancement");
        Enhancement("ID_WOTC_DMG24_MAGIC_ITEM_MACE_OF_SMITING").Should().Be("1");
        Enhancement("ID_WOTC_CM_MAGIC_ITEM_STAFF_OF_FATE").Should().Be("3");
        Enhancement("ID_WOTC_MOOT_ITEM_SLING_BULLETS_OF_ALTHEMONE").Should().Be("2");
        var dagger = fixes["ID_WOTC_COA_MAGIC_ITEM_TRUE_ICE_SHARDS_DAGGER"].Element("rules")!.Element("stat")!;
        ((string?)dagger.Attribute("name"), (string?)dagger.Attribute("value"), (string?)dagger.Attribute("equipped"))
            .Should().Be(("ac:misc", "3", "[secondary:dagger]||[secondary:true-ice shards]"));
        BuiltInContentFixes()["ID_WOTC_AUD_MAGIC_ITEM_EYES_OF_DECEIT"].Should().Equal(("deception:misc", "5", null));
        BuiltInContentFixes()["ID_WOTC_AUD_MAGIC_ITEM_RING_OF_CANDOR"].Should().Equal(("insight:misc", "5", null));
        BuiltInContentFixes()["ID_WOTC_CM_MAGIC_ITEM_RADIANCE"].Should().Equal(("spellcasting:attack", "1", null));
        BuiltInContentFixes()["ID_LLOK_MAGIC_ITEM_IOUN_STONE_SUPREME_INTELLECT"].Select(s => s.Name).Should()
            .BeEquivalentTo("arcana:misc", "history:misc", "investigation:misc", "nature:misc", "religion:misc");
        BuiltInContentFixes()["ID_LLOK_MAGIC_ITEM_IOUN_STONE_SELF_PRESERVATION"].Should().Equal(("intelligence:save:misc", "1", null));

        string Grant(string id) => (string)fixes[id].Element("rules")!.Element("grant")!.Attribute("id")!;
        Grant("ID_WOTC_DMG_MAGIC_ITEM_FROST_BRAND").Should().Be("ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE");
        Grant("ID_WOTC_DMG_MAGIC_ITEM_STAFF_OF_FIRE").Should().Be("ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE");
        Grant("ID_WOTC_DMG_MAGIC_ITEM_STAFF_OF_FROST").Should().Be("ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_COLD");
        Grant("ID_WOTC_GOTG_MAGIC_ITEM_MISTRAL_MANTLE").Should().Be("ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_COLD");
    }

    private static Dictionary<string, List<(string Name, string Value, string? Bonus)>> BuiltInContentFixes() =>
        Services.BuiltIn.BuiltInContent.FixesDocument().Descendants("append")
            .Where(a => a.Element("rules") is not null)
            .ToDictionary(a => (string)a.Attribute("id")!, a => a.Element("rules")!.Elements("stat")
                .Select(s => ((string)s.Attribute("name")!, (string)s.Attribute("value")!, (string?)s.Attribute("bonus"))).ToList());

    [TestMethod]
    public async Task Prerequisites_AreKeptForEveryElement()
    {
        var elements = await ImportAsync();

        var plan = elements["ID_TEST_PLAN"].GetRequiredComponent<PrerequisitesComponent>();
        plan.Prerequisites.Should().Be("Artificer Level 6+");
        plan.Requirements.Should().Be("[level:artificer:6]");
        elements["ID_TEST_OTHER"].GetComponent<PrerequisitesComponent>().Should().BeNull();
    }

    [TestMethod]
    public async Task MergedXml_IsTheSameOnEveryRun()
    {
        var first = await ImportAsync();
        var second = await ImportAsync();

        second.Values.Select(e => e.GetRequiredComponent<AuroraSourceComponent>().RawXml)
            .Should().Equal(first.Values.Select(e => e.GetRequiredComponent<AuroraSourceComponent>().RawXml));
    }
    [TestMethod]
    [DataRow("Class")]
    [DataRow("Race")]
    [DataRow("Archetype")]
    [DataRow("Feat")]
    [DataRow("Spell")]
    [DataRow("Proficiency")]
    public async Task AppendOnlyFile_ChangesExistingElementOfSupportedType(string type)
    {
        File.WriteAllText(Path.Combine(_root, "content", "fixture.xml"),
            $"<elements><element id='ID_APPEND_FIXTURE' name='Append fixture' type='{type}' source='Test'><supports>Original</supports></element></elements>");
        File.WriteAllText(Path.Combine(_root, "homebrew", "fixture-patch.xml"),
            "<elements><append id='ID_APPEND_FIXTURE'><supports>AdditionalSupport</supports></append></elements>");
        var elements = await ImportAsync();
        elements["ID_APPEND_FIXTURE"].GetRequiredComponent<SupportsComponent>().Supports.Should().Equal("Original", "AdditionalSupport");
        elements["ID_APPEND_FIXTURE"].GetRequiredComponent<AuroraSourceComponent>().File.Should().Be("fixture.xml");
    }

    [TestMethod]
    public async Task FirstImport_AlsoIncludesAppendTargetsOutsideHomebrew()
    {
        File.Move(Path.Combine(_root, "homebrew", "b-elements.xml"), Path.Combine(_root, "content", "base.xml"));
        var elements = await ImportAsync();
        elements["ID_TEST_SKILL"].GetRequiredComponent<SupportsComponent>().Supports.Should().Contain("Artificer");
        elements["ID_TEST_FEATURE"].GetComponents<IncludeRuleComponent>().Should().ContainSingle();
    }

    [TestMethod]
    public async Task AppendOnlyUpload_RefreshesExternalTargets_AndRestoresThemAfterReplacementAndDeletion()
    {
        // Definitions live in installed content, not in the homebrew file being imported.
        File.Move(Path.Combine(_root, "homebrew", "b-elements.xml"), Path.Combine(_root, "content", "base.xml"));
        File.Delete(Path.Combine(_root, "homebrew", "c-repeated.xml"));
        var saved = new Dictionary<Guid, Element>();
        var repository = new Mock<IElementsRepository>();
        repository.Setup(x => x.GetElementSummariesAsync()).ReturnsAsync(() => saved.Values
            .Select(e => new ElementSummary(e.Id.Value, e.Name, e.Type, "Test")).ToList());
        repository.Setup(x => x.GetAuroraXmlAsync()).ReturnsAsync(() => saved.ToDictionary(p => p.Key,
            p => p.Value.GetRequiredComponent<AuroraSourceComponent>().RawXml));
        repository.Setup(x => x.Add(It.IsAny<Element>())).Callback<Element>(e => saved[e.Id.Value] = e);
        repository.Setup(x => x.DeleteElementAsync(It.IsAny<Guid>())).ReturnsAsync((Guid id) => saved.Remove(id));
        var persistence = new Mock<IPersistence>();
        persistence.Setup(x => x.GetRepository<IElementsRepository>()).Returns(repository.Object);
        var importer = new AuroraImporter(NullLogger<AuroraImporter>.Instance, persistence.Object,
            new AuroraImporterOptions(Path.Combine(_root, "content"), HomebrewPath: Path.Combine(_root, "homebrew")),
            new FiveEToolsData(new FiveEToolsOptions(Path.Combine(_root, "no-5etools")), NullLogger<FiveEToolsData>.Instance));
        Element Get(string id) => saved.Values.Single(e => e.GetRequiredComponent<AuroraSourceComponent>().AuroraId == id);

        // Start with an already imported base, exactly as on a tester's installed server.
        File.Delete(Path.Combine(_root, "homebrew", "a-appends.xml"));
        File.WriteAllText(Path.Combine(_root, "content", "base.index"), "<index><files><file name='base.xml'/></files></index>");
        await importer.ImportAsync("base.index", cancellationToken: TestContext.CancellationToken);
        var originalId = Get("ID_TEST_SKILL").Id;
        File.WriteAllText(Path.Combine(_root, "homebrew", "a-appends.xml"), Appends);
        var first = await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: true, cancellationToken: TestContext.CancellationToken);
        first.ElementsReplaced.Should().Be(2);
        Get("ID_TEST_SKILL").Id.Should().Be(originalId);
        first.Warnings.Should().ContainSingle(w => w.Contains("ID_TEST_MISSING"));
        Get("ID_TEST_SKILL").GetRequiredComponent<SupportsComponent>().Supports.Should().Contain("Artificer");
        Get("ID_TEST_SKILL").GetRequiredComponent<AuroraSourceComponent>().File.Should().Be("base.xml");
        var skillId = Get("ID_TEST_SKILL").Id;
        (await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: true, cancellationToken: TestContext.CancellationToken)).ElementsReplaced.Should().Be(0);

        // Updating or replacing installed Aurora content must retain homebrew contributions and IDs.
        var untouchedId = Get("ID_TEST_PLAN").Id;
        var untouchedXml = Get("ID_TEST_PLAN").GetRequiredComponent<AuroraSourceComponent>().RawXml;
        File.WriteAllText(Path.Combine(_root, "content", "base.xml"), Elements.Replace("Skill,Intelligence", "Skill,Intelligence,Upstream"));
        await importer.ImportAsync("base.index", update: true, cancellationToken: TestContext.CancellationToken);
        Get("ID_TEST_SKILL").Id.Should().Be(skillId);
        Get("ID_TEST_SKILL").GetRequiredComponent<SupportsComponent>().Supports.Should().Equal("Skill", "Intelligence", "Upstream", "Artificer", "ID_TEST_CLASS");
        await importer.ImportAsync("base.index", replace: true, cancellationToken: TestContext.CancellationToken);
        Get("ID_TEST_SKILL").Id.Should().Be(skillId);
        Get("ID_TEST_FEATURE").GetComponents<IncludeRuleComponent>().Should().ContainSingle();
        Get("ID_TEST_PLAN").Id.Should().Be(untouchedId);
        Get("ID_TEST_PLAN").GetRequiredComponent<AuroraSourceComponent>().RawXml.Should().Be(untouchedXml);
        File.WriteAllText(Path.Combine(_root, "content", "base.xml"), Elements);
        await importer.ImportAsync("base.index", update: true, cancellationToken: TestContext.CancellationToken);

        // A second patch must survive both replacement and deletion of the first.
        File.WriteAllText(Path.Combine(_root, "homebrew", "other.xml"),
            "<elements><append id='ID_TEST_SKILL'><supports>OtherPatch</supports></append></elements>");
        File.WriteAllText(Path.Combine(_root, "homebrew", "a-appends.xml"),
            "<elements><append id='ID_TEST_FEATURE'><supports>Replacement</supports></append></elements>");
        await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: true, cancellationToken: TestContext.CancellationToken);
        Get("ID_TEST_SKILL").Id.Should().Be(skillId);
        Get("ID_TEST_SKILL").GetRequiredComponent<SupportsComponent>().Supports.Should().Equal("Skill", "Intelligence", "OtherPatch");
        Get("ID_TEST_FEATURE").GetComponents<IncludeRuleComponent>().Should().BeEmpty();
        Get("ID_TEST_FEATURE").GetComponents<SelectionRuleComponent>().Should().ContainSingle();
        Get("ID_TEST_FEATURE").GetRequiredComponent<SupportsComponent>().Supports.Should().Contain("Replacement");

        File.Delete(Path.Combine(_root, "homebrew", "a-appends.xml"));
        await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: true, cancellationToken: TestContext.CancellationToken);
        Get("ID_TEST_FEATURE").GetComponent<SupportsComponent>().Should().BeNull();
        Get("ID_TEST_SKILL").GetRequiredComponent<SupportsComponent>().Supports.Should().Contain("OtherPatch");
        File.Delete(Path.Combine(_root, "homebrew", "other.xml"));
        await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: true, cancellationToken: TestContext.CancellationToken);
        Get("ID_TEST_SKILL").GetRequiredComponent<SupportsComponent>().Supports.Should().Equal("Skill", "Intelligence");
        (await importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: true, cancellationToken: TestContext.CancellationToken)).ElementsReplaced.Should().Be(0);
    }
}
