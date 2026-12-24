using AwesomeAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using System.Xml.Linq;
using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Domain;
using Starlights.Modules.Elements.Domain.Components;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Services;
using Starlights.Modules.Elements.Services.BuiltIn;
using Starlights.Modules.Elements.Services.FiveETools;
using Starlights.Platform.Data;

namespace Starlights.Modules.Elements.Tests;

/// <summary>
/// What a grant or a requirement names: Aurora's built-in marks, ids the content writes wrong, and elements that are not
/// there yet.
/// </summary>
[TestClass]
public class AuroraImporterReferenceTests
{
    private string _root = null!;
    private Dictionary<Guid, Element> _saved = null!;
    private AuroraImporter _importer = null!;

    public TestContext TestContext { get; set; } = default!;

    [TestInitialize]
    public void Setup()
    {
        _root = Directory.CreateTempSubdirectory("aurora-reference-tests").FullName;
        Directory.CreateDirectory(Path.Combine(_root, "content"));
        Directory.CreateDirectory(Path.Combine(_root, "homebrew"));
        _saved = [];
        var repository = new Mock<IElementsRepository>();
        repository.Setup(x => x.GetElementSummariesAsync()).ReturnsAsync(() => _saved.Values.Select(e => new ElementSummary(e.Id.Value, e.Name, e.Type, "Test")).ToList());
        repository.Setup(x => x.GetAuroraXmlAsync()).ReturnsAsync(() => _saved.ToDictionary(p => p.Key, p => p.Value.GetRequiredComponent<AuroraSourceComponent>().RawXml));
        repository.Setup(x => x.Add(It.IsAny<Element>())).Callback<Element>(e => _saved[e.Id.Value] = e);
        repository.Setup(x => x.DeleteElementAsync(It.IsAny<Guid>())).ReturnsAsync((Guid id) => _saved.Remove(id));
        var persistence = new Mock<IPersistence>();
        persistence.Setup(x => x.GetRepository<IElementsRepository>()).Returns(repository.Object);
        _importer = new AuroraImporter(NullLogger<AuroraImporter>.Instance, persistence.Object,
            new AuroraImporterOptions(Path.Combine(_root, "content"), HomebrewPath: Path.Combine(_root, "homebrew")),
            new FiveEToolsData(new FiveEToolsOptions(Path.Combine(_root, "no-5etools")), NullLogger<FiveEToolsData>.Instance));
    }

    [TestCleanup]
    public void Cleanup() => Directory.Delete(_root, recursive: true);

    private void Homebrew(string file, string elements) => File.WriteAllText(Path.Combine(_root, "homebrew", file), $"<elements>{elements}</elements>");

    private Task<AuroraImportResult> ImportAsync(bool update = false) =>
        _importer.ImportAsync(AuroraImporterOptions.HomebrewIndex, update: update, cancellationToken: TestContext.CancellationToken);

    private static ElementId IdOf(string auroraId) => AuroraImporter.ToElementId(auroraId);

    private Element Get(string auroraId) => _saved[IdOf(auroraId).Value];

    private IEnumerable<(ElementId Included, string? Requirements)> Grants(string auroraId) =>
        Get(auroraId).GetComponents<IncludeRuleComponent>().Select(g => (g.IncludeElement, g.Requirements));

    [TestMethod]
    public async Task BuiltInMarks_AreElements_SoTheirGrantsAttachAndTheirRequirementsCanHold()
    {
        Homebrew("marks.xml", """
            <element name="Tiny Folk" type="Race" source="Test" id="ID_TEST_RACE_SMALL"><rules><grant type="Size" id="ID_SIZE_SMALL" /></rules></element>
            <element name="Nimble" type="Feat" source="Test" id="ID_TEST_FEAT_NIMBLE"><requirements>ID_TEST_RACE_OTHER||ID_SIZE_SMALL</requirements></element>
            <element name="Powerful Build" type="Racial Trait" source="Test" id="ID_TEST_POWERFUL"><rules><grant type="Grants" id="ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_COUNTS_AS_LARGER" /></rules></element>
            """);

        var result = await ImportAsync();

        result.Diagnostics.Where(d => d.Code is ImportDiagnosticCode.GrantUnresolved).Should().BeEmpty();
        Grants("ID_TEST_RACE_SMALL").Should().Equal((IdOf("ID_SIZE_SMALL"), null));
        Get("ID_SIZE_SMALL").Type.Should().Be("Size");
        Get("ID_TEST_FEAT_NIMBLE").GetRequiredComponent<PrerequisitesComponent>().Requirements.Should().Be($"ID_TEST_RACE_OTHER||{IdOf("ID_SIZE_SMALL").Value}");
        Grants("ID_TEST_POWERFUL").Should().Equal((IdOf("ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_COUNTS_AS_LARGER"), null));
    }

    // known limit: a feature taken in place of the background's own does not take that one away, and the report says so
    [TestMethod]
    public async Task AnOptionalBackgroundFeature_IsGivenNextToTheBackgroundsOwn_AndReported()
    {
        Homebrew("background.xml", """
            <element name="Shelter" type="Background Feature" source="Test" id="ID_TEST_SHELTER"><rules><stat name="test" value="1" /></rules></element>
            <element name="Acolyte" type="Background" source="Test" id="ID_TEST_BACKGROUND"><rules>
              <grant type="Background Feature" id="ID_TEST_SHELTER" requirements="!ID_INTERNAL_GRANT_OPTIONAL_BACKGROUND_FEATURE" />
            </rules></element>
            <element name="Origin Feat" type="Background Feature" source="Test" id="ID_TEST_ORIGIN_FEAT"><rules>
              <grant type="Grants" id="ID_INTERNAL_GRANT_OPTIONAL_BACKGROUND_FEATURE" />
            </rules></element>
            """);

        var result = await ImportAsync();

        Grants("ID_TEST_BACKGROUND").Should().Equal((IdOf("ID_TEST_SHELTER"), null));
        result.Diagnostics.Should().ContainSingle(d => d.Severity == ImportDiagnosticSeverity.Warning)
            .Which.Should().Match<ImportDiagnostic>(d => d.Code == ImportDiagnosticCode.GrantUnresolved && d.ElementId == "ID_TEST_ORIGIN_FEAT");
    }

    [TestMethod]
    public void MarksDocument_LeavesOutWhatTheContentDefinesItself()
    {
        BuiltInContent.MarksDocument(_ => false).Descendants("element").Select(e => (string)e.Attribute("id")!)
            .Should().Contain(["ID_SIZE_TINY", "ID_SIZE_MEDIUM", "ID_INTERNAL_GRANTS_IGNORE_STEALTH_DISADVANTAGE", "ID_INTERNAL_GRANTS_INITIATIVE_ADVANTAGE"]).And.OnlyHaveUniqueItems();
        BuiltInContent.MarksDocument(id => id == "ID_SIZE_MEDIUM").Descendants("element").Select(e => (string)e.Attribute("id")!)
            .Should().NotContain("ID_SIZE_MEDIUM").And.Contain("ID_SIZE_SMALL");
    }

    // how a class counts towards multiclass slots is read from its spellcasting: the report said "left out" of every caster
    [TestMethod]
    public async Task MarksStarfallReadsFromTheContent_AreNotReportedAsLeftOut()
    {
        Homebrew("caster.xml", """
            <element name="Spellcasting" type="Class Feature" source="Test" id="ID_TEST_CASTING"><rules>
              <grant type="Grants" id="ID_INTERNAL_GRANT_MULTICLASS_SPELLCASTING_SLOTS_HALF_UP" requirements="ID_INTERNAL_GRANT_MULTICLASS" />
              <grant type="Grants" id="ID_INTERNAL_RITUAL_CASTING" />
              <grant type="Proficiency" id="ID_INTERNAL_PROFICIENCY_SPELLFOCUS_GROUP_ARCANE_FOCUS" />
              <stat name="test:known" value="2" />
            </rules></element>
            <element name="Half Plate" type="Armor" source="Test" id="ID_TEST_ARMOR"><rules><grant type="Grants" id="ID_INTERNAL_GRANTS_STEALTH_DISADVANTAGE" /></rules></element>
            <element name="Unknown" type="Class Feature" source="Test" id="ID_TEST_UNKNOWN"><rules><grant type="Grants" id="ID_INTERNAL_GRANTS_SOMETHING_NEW" /></rules></element>
            """);

        var result = await ImportAsync();

        result.Diagnostics.Should().ContainSingle(d => d.Severity == ImportDiagnosticSeverity.Warning)
            .Which.Should().Match<ImportDiagnostic>(d => d.Code == ImportDiagnosticCode.GrantUnresolved && d.Detail == "ID_INTERNAL_GRANTS_SOMETHING_NEW");
        result.SkippedUnresolvedGrants.Should().Be(1);
        result.Entries.Partial.Should().Be(1);
    }

    [TestMethod]
    public void CorrectRules_AllowsFeats_AndReadsMisspelledIdsAsMeant()
    {
        var document = XDocument.Parse("""
            <elements>
              <element name="Human Variant" type="Race Variant" id="ID_TEST_VARIANT"><requirements>ID_INTERNAL_OPTION_ALLOW_FEATS</requirements></element>
              <element name="Feat" type="Class Feature" id="ID_TEST_FEAT_OPTION"><requirements>ID_TEST_ASI,ID_INTERNAL_OPTION_ALLOW_FEATS</requirements></element>
              <element name="Combat Superiority" type="Archetype Feature" id="ID_WOTC_PHB_ARCHETYPE_FEATURE_BATTLE_MASTER_COMBAT_SUPERIORITY" />
              <element name="Martial Adept" type="Feat" id="ID_TEST_ADEPT"><rules><stat name="superiority dice:amount" value="1" requirements="ID_ARCHETYPE_FEATURE_BATTLE_MASTER_COMBAT_SUPERIORITY" /></rules></element>
              <element name="Draconic" type="Language" id="ID_LANGUAGE_DRACONIC" />
              <element name="Arcane Eye" type="Spell" id="ID_PHB_SPELL_ARCANE_EYE" />
              <element name="Talon" type="Magic Item" id="ID_TEST_TALON"><rules><grant type="Language" id="ID_LANGUAGE_Draconic" /><grant type="Spell" id="ID_PHB_SPELL_SUMMON_UNDEAD" /></rules></element>
              <element name="Domain Spells" type="Archetype Feature" id="ID_TEST_DOMAIN"><spellcasting name="Wizard" extend="true"><extend>ID_PHB_SPELL_ARCANA_EYE</extend></spellcasting></element>
            </elements>
            """);

        BuiltInContent.CorrectRules([document]);

        XElement Element(string id) => document.Descendants("element").Single(e => (string?)e.Attribute("id") == id);
        Element("ID_TEST_VARIANT").Element("requirements").Should().BeNull();
        Element("ID_TEST_FEAT_OPTION").Element("requirements")!.Value.Should().Be("ID_TEST_ASI");
        Element("ID_TEST_ADEPT").Descendants("stat").Single().Attribute("requirements")!.Value.Should().Be("ID_WOTC_PHB_ARCHETYPE_FEATURE_BATTLE_MASTER_COMBAT_SUPERIORITY");
        // the second one's spell (Tasha's) is not in this content: its id stays, and the import reports it
        Element("ID_TEST_TALON").Descendants("grant").Select(g => (string?)g.Attribute("id")).Should().Equal("ID_LANGUAGE_DRACONIC", "ID_PHB_SPELL_SUMMON_UNDEAD");
        Element("ID_TEST_DOMAIN").Descendants("extend").Last().Value.Should().Be("ID_PHB_SPELL_ARCANE_EYE");
    }

    [TestMethod]
    public void CorrectRules_LeavesAnIdThatIsAnElementsOwn()
    {
        var document = XDocument.Parse("""
            <elements>
              <element name="Thieves' Cant" type="Language" id="ID_LANGUAGE_THIEVES_CANT" />
              <element name="Thieves' Cant (2014)" type="Language" id="ID_WOTC_PHB_LANGUAGE_THIEVES_CANT" />
              <element name="Agent" type="Feat" id="ID_TEST_AGENT"><rules><grant type="Language" id="ID_LANGUAGE_THIEVES_CANT" requirements="!ID_test_AGENT,ID_TEST_NOWHERE" /></rules></element>
              <element name="A" type="Feat" id="ID_test_agent" />
            </elements>
            """);

        BuiltInContent.CorrectRules([document]);

        var grant = document.Descendants("grant").Single();
        ((string?)grant.Attribute("id")).Should().Be("ID_LANGUAGE_THIEVES_CANT");
        // two elements differ from it only in their capitals: which one is meant is not known
        ((string?)grant.Attribute("requirements")).Should().Be("!ID_test_AGENT,ID_TEST_NOWHERE");
    }

    // what nothing can check used to count as met without a word (words only) or as failed (a term of no known kind)
    [TestMethod]
    public async Task WhatAnElementAsksForAndNothingCanCheck_IsLeftToTheDm_AndSaid()
    {
        Homebrew("asks.xml", """
            <element name="Gate Friend" type="Feat" source="Test" id="ID_TEST_GATE"><prerequisite>Testland Campaign</prerequisite><rules><stat name="test" value="1" /></rules></element>
            <element name="Oddity" type="Feat" source="Test" id="ID_TEST_ODDITY"><prerequisite>Full Moon</prerequisite><requirements>[moon phase]</requirements><rules><stat name="test" value="1" requirements="[dm:Full Moon]" /></rules></element>
            <element name="Knower" type="Feat" source="Test" id="ID_TEST_KNOWER"><prerequisite>Origin Feat</prerequisite><rules><stat name="test" value="1" /></rules></element>
            <element name="Elves" type="Race" source="Test" id="ID_TEST_RACE_ELF" />
            <element name="Bladedance" type="Option" source="Test" id="ID_TEST_OPTION_BLADEDANCE"><description><p>Your DM can lift the restriction.</p></description></element>
            <element name="Path of Blades" type="Archetype" source="Test" id="ID_TEST_BLADES"><requirements>ID_TEST_RACE_ELF||ID_TEST_OPTION_BLADEDANCE</requirements>
              <rules><stat name="test" value="1" requirements="!ID_TEST_OPTION_BLADEDANCE" /></rules></element>
            <element name="Tinker" type="Class" source="Test" id="ID_TEST_CLASS_TINKER">
              <multiclass id="ID_TEST_MULTICLASS_TINKER"><prerequisite>The guild's blessing</prerequisite></multiclass>
            </element>
            <element name="Scholar" type="Class" source="Test" id="ID_TEST_CLASS_SCHOLAR">
              <multiclass id="ID_TEST_MULTICLASS_SCHOLAR"><prerequisite>Intelligence 13</prerequisite><requirements /></multiclass>
            </element>
            """);

        var result = await ImportAsync();

        string Asks(string id) => Get(id).GetRequiredComponent<PrerequisitesComponent>().Requirements;
        Asks("ID_TEST_GATE").Should().Be("[dm:Testland Campaign]");
        Asks("ID_TEST_ODDITY").Should().Be("[moon phase]", "an expression is left as it is written");
        Asks("ID_TEST_KNOWER").Should().BeEmpty("the kind of feat it is asks for nothing");
        Asks("ID_TEST_MULTICLASS_TINKER").Should().Be("[dm:The guild's blessing]");
        Asks("ID_TEST_MULTICLASS_SCHOLAR").Should().Be("[int:13]", "a score is checked, also where only the words name it");
        // an optional rule is the DM's to use; a rule that asks whether it is used still finds that it is not
        Asks("ID_TEST_BLADES").Should().Be($"{IdOf("ID_TEST_RACE_ELF").Value}||[dm:the optional rule “Bladedance”]");
        Get("ID_TEST_BLADES").GetComponents<StatisticRuleComponent>().Single().Requirements.Should().Be($"!{IdOf("ID_TEST_OPTION_BLADEDANCE").Value}");
        result.Diagnostics.Where(d => d.Code == ImportDiagnosticCode.RequirementUnsupported).Select(d => (d.Severity, d.Message)).Should().BeEquivalentTo([
            (ImportDiagnosticSeverity.Info, "Gate Friend asks for something Starfall cannot check (Testland Campaign): the builder offers it when the DM agrees."),
            (ImportDiagnosticSeverity.Info, "Path of Blades asks for something Starfall cannot check (the optional rule “Bladedance”): the builder offers it when the DM agrees."),
            (ImportDiagnosticSeverity.Info, "Tinker (multiclass) asks for something Starfall cannot check (The guild's blessing): the builder offers it when the DM agrees."),
            (ImportDiagnosticSeverity.Warning, "Oddity asks for something Starfall cannot check (moon phase): the builder offers it when the DM agrees."),
            (ImportDiagnosticSeverity.Warning, "Oddity's requirements use [dm:Full Moon], which Starfall cannot check: it counts as never true."),
        ]);
        // a condition for the DM is how the book means it, no part of the element that is missing
        result.Entries.Partial.Should().Be(1, "only Oddity has something that does not work as written");
    }

    [TestMethod]
    public async Task AnElementThatNamesSomethingMissing_IsImportedAgainWhenItArrives()
    {
        Homebrew("wand.xml", """
            <element name="Wand" type="Magic Item" source="Test" id="ID_TEST_WAND"><rules><grant type="Spell" id="ID_TEST_SPELL" /></rules></element>
            <element name="Adept" type="Feat" source="Test" id="ID_TEST_ADEPT"><requirements>ID_TEST_SPELL</requirements></element>
            <element name="Rope" type="Item" source="Test" id="ID_TEST_ROPE"><description><p>50 feet.</p></description></element>
            """);
        await ImportAsync();
        Grants("ID_TEST_WAND").Should().BeEmpty();

        Homebrew("spells.xml", """<element name="Spark" type="Spell" source="Test" id="ID_TEST_SPELL" />""");
        var second = await ImportAsync(update: true);

        second.ElementsReplaced.Should().Be(2, "the wand and the feat name the spell; the rope does not");
        Grants("ID_TEST_WAND").Should().Equal((IdOf("ID_TEST_SPELL"), null));
        Get("ID_TEST_ADEPT").GetRequiredComponent<PrerequisitesComponent>().Requirements.Should().Be(IdOf("ID_TEST_SPELL").Value.ToString());
        (await ImportAsync(update: true)).ElementsReplaced.Should().Be(0);
    }
}
