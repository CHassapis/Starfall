using AwesomeAssertions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Elements;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;
using Starlights.Modules.Characters.Services.Statistics.Processors;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Integration.Models;
using Starlights.Modules.Elements.Integration.Models.Rules;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Tests.Registrations;

[TestClass]
public sealed class RegistrationProcessorTests
{
    private readonly Mock<IPersistence> _persistence = new();
    private readonly Mock<IElementsModuleQueries> _elements = new();
    private readonly Mock<IRegistrationRepository> _registrations = new();
    private readonly Mock<ICharactersRepository> _characters = new();

    private RegistrationProcessor CreateProcessor(params IRegistrationBehavior[] behaviors)
    {
        var manager = new RegistrationManager(Mock.Of<ILogger<RegistrationManager>>(), _persistence.Object, behaviors);


        var statisticsCalculator = new StatisticsCalculator(NullLogger<StatisticsCalculator>.Instance,
            Enumerable.Empty<IStatisticsCalculationInitializer>(),
            [new ProficiencyGroupProcessor(NullLogger<ProficiencyGroupProcessor>.Instance)],
            []
            );


        return new(Mock.Of<ILogger<RegistrationProcessor>>(), _persistence.Object, manager, _elements.Object, statisticsCalculator);
    }

    [TestInitialize]
    public void Setup()
    {
        _persistence.Reset();
        _elements.Reset();
        _registrations.Reset();
        _characters.Reset();

        _persistence.Setup(p => p.GetRepository<IRegistrationRepository>())
                    .Returns(_registrations.Object);
        _persistence.Setup(p => p.GetRepository<ICharactersRepository>())
                    .Returns(_characters.Object);
        _persistence.Setup(p => p.SaveChangesAsync())
                    .ReturnsAsync(1);

        _registrations.Setup(r => r.GetRegistrationsAsync(It.IsAny<CharacterId>()))
                      .ReturnsAsync([]);
    }

    [TestMethod]
    public async Task ProcessRegistration_ShouldThrowAndNotSaveChanges_WhenRegistrationNotFound()
    {
        // Arrange
        var registrationId = RegistrationId.New();
        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync((Registration?)null);

        // Act
        var processor = CreateProcessor();
        var act = () => processor.ProcessRegistration(registrationId);
        await act.Should().ThrowAsync<RegistrationProcessingException>();

        // Assert
        _persistence.Verify(p => p.SaveChangesAsync(), Times.Never);
    }

    [TestMethod]
    public async Task ProcessRegistration_ShouldSaveChanges_WhenIncludeAddsRegistration()
    {
        // Arrange
        var processor = CreateProcessor();

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");
        var registrationId = registration.Id;

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        var includeRuleId = Guid.NewGuid();
        var includedElementId = Guid.NewGuid();

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithIncludeRule(baseElementId, includeRuleId, includedElementId));

        _elements.Setup(m => m.GetElementWithRules(includedElementId))
                 .ReturnsAsync(CreateIncludedElement(includedElementId));

        // Act
        _ = await processor.ProcessRegistration(registrationId);

        // Assert
        _persistence.Verify(p => p.SaveChangesAsync(), Times.Once);
    }

    [TestMethod]
    public async Task ProcessRegistration_ReplacesAStatisticRuleTheElementNoLongerHas()
    {
        // an update import re-created the element with a corrected rule ("speed" read as "innate speed"): the
        // registration still holds the old rule, which must go, and the new one comes in its place
        var processor = CreateProcessor();
        var characterId = CharacterId.New();
        var elementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(elementId), "Slippers of Spider Climbing", "Magic Item");
        var old = registration.CreateStatisticRule(new ElementComponentId(Guid.NewGuid()), "speed:climb", "speed");
        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(Character.Create("Test"));
        var current = new StatisticRuleDataModel(Guid.NewGuid(), "speed:climb", "innate speed", "base", 0);
        _elements.Setup(m => m.GetElementWithRules(elementId))
                 .ReturnsAsync(new ElementDataModel { Id = elementId, Name = "Slippers of Spider Climbing", Type = "Magic Item", IncludeRules = [], StatisticRules = [current] });

        _ = await processor.ProcessRegistration(registration.Id);

        registration.StatisticRules.Should().ContainSingle().Which.Should().Match<RegistrationStatisticRule>(r => r.AssociatedStatisticRuleId.Value == current.RuleId && r.Value == "innate speed");
        registration.StatisticRules.Should().NotContain(old);
    }

    [TestMethod]
    public async Task ProcessRegistration_ReplacesAnIncludeRuleTheElementNoLongerHas()
    {
        // an update import re-created the element granting another version of a spell: the old grant goes (with what it
        // brought in), the new one comes in its place, and reprocessing doesn't stop on the missing rule
        var processor = CreateProcessor();
        var characterId = CharacterId.New();
        var elementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(elementId), "Level 3: Subclass Spells", "Archetype Feature");
        var old = registration.CreateIncludeRule(new(Guid.NewGuid()), new(Guid.NewGuid()), "Old Spell");
        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(Character.Create("Test"));
        var newRuleId = Guid.NewGuid();
        var newSpell = Guid.NewGuid();
        _elements.Setup(m => m.GetElementWithRules(elementId)).ReturnsAsync(CreateBaseElementWithIncludeRule(elementId, newRuleId, newSpell, "Level 3: Subclass Spells", "Archetype Feature"));
        _elements.Setup(m => m.GetElementWithRules(newSpell)).ReturnsAsync(CreateIncludedElement(newSpell));

        var act = () => processor.ProcessRegistration(registration.Id);

        await act.Should().NotThrowAsync();
        registration.IncludeRules.Should().NotContain(old);
        registration.IncludeRules.Should().ContainSingle().Which.AssociatedIncludeRuleId.Value.Should().Be(newRuleId);
    }

    [TestMethod]
    public async Task ProcessRegistration_DropsASelectionRuleTheElementNoLongerHas()
    {
        var processor = CreateProcessor();
        var characterId = CharacterId.New();
        var elementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(elementId), "Feat", "Feat");
        var old = registration.CreateSelectionRule(new(Guid.NewGuid()), "Feat Feature", "Old Choice");
        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(Character.Create("Test"));
        _elements.Setup(m => m.GetElementWithRules(elementId)).ReturnsAsync(new ElementDataModel { Id = elementId, Name = "Feat", Type = "Feat", IncludeRules = [] });

        var act = () => processor.ProcessRegistration(registration.Id);

        await act.Should().NotThrowAsync();
        registration.SelectionRules.Should().NotContain(old);
    }

    [TestMethod]
    public async Task ProcessRegistration_ShouldCreateSelectionRules_WhenPresentOnElement()
    {
        // Arrange
        var processor = CreateProcessor();

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");
        var registrationId = registration.Id;

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        var selectionRuleId = Guid.NewGuid();

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithSelectionRules(baseElementId, selectionRuleId));

        // Act
        var result = await processor.ProcessRegistration(registrationId);

        // Assert
        result.AffectedRows.Should().Be(1);
        registration.SelectionRules.Should().HaveCount(1);
        registration.HasAssociatedRule(selectionRuleId).Should().BeTrue();
        var applied = registration.SelectionRules.Single();
        applied.ElementType.Should().Be("Skill");
        applied.Name.Should().Be("Choose Skill");
    }

    [TestMethod]
    public async Task ProcessRegistration_ShouldNotDuplicateSelectionRules_WhenAlreadyAssociated()
    {
        // Arrange
        var processor = CreateProcessor();

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");
        var registrationId = registration.Id;

        var selectionRuleId = Guid.NewGuid();
        registration.CreateSelectionRule(new(selectionRuleId), "Skill", "Choose Skill");

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithSelectionRules(baseElementId, selectionRuleId));

        // Act
        var result = await processor.ProcessRegistration(registrationId);

        // Assert
        result.AffectedRows.Should().Be(1);
        registration.SelectionRules.Should().HaveCount(1);
    }

    [TestMethod]
    [DataRow(0, 2)]
    [DataRow(1, 2)]
    [DataRow(2, 2)]
    [DataRow(0, 3)]
    public async Task ProcessRegistration_ShouldCreateOneSelectionRulePerPick_WhenQuantityAboveOne(int alreadyApplied, int quantity)
    {
        // Arrange
        var processor = CreateProcessor();

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Fighter", "Class");
        var registrationId = registration.Id;

        var selectionRuleId = Guid.NewGuid();
        for (var i = 0; i < alreadyApplied; i++)
        {
            registration.CreateSelectionRule(new(selectionRuleId), "Proficiency", "Skill Proficiency (Fighter)");
        }

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(new ElementDataModel
                 {
                     Id = baseElementId,
                     Name = "Fighter",
                     Type = "Class",
                     SelectionRules = [new SelectionRuleDataModel(selectionRuleId, "Proficiency", "Skill Proficiency (Fighter)", 0, "Skill", quantity)]
                 });

        // Act
        await processor.ProcessRegistration(registrationId);

        // Assert
        registration.SelectionRules.Should().HaveCount(quantity);
        registration.SelectionRules.Should().OnlyContain(r => r.AssociatedSelectionRuleId.Value == selectionRuleId);
    }

    [TestMethod]
    public async Task ProcessRegistration_MarksRegistrationProcessed_WhenIncludeAddsRegistration()
    {
        // Arrange
        var processor = CreateProcessor();

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");
        var registrationId = registration.Id;

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithoutRules(baseElementId));

        // Act
        _ = await processor.ProcessRegistration(registrationId);

        // Assert
        registration.IsProcessed.Should().BeTrue();
    }

    [TestMethod]
    public async Task ProcessRegistration_AssociatesIncludeRule_WhenIncludeAddsRegistration()
    {
        // Arrange
        var behavior = new Mock<IRegistrationBehavior>();
        behavior.Setup(b => b.Registered(It.IsAny<Registration>()))
                .Returns(Task.CompletedTask);

        var processor = CreateProcessor(behavior.Object);

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");
        var registrationId = registration.Id;

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        var includeRuleId = Guid.NewGuid();
        var includedElementId = Guid.NewGuid();

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithIncludeRule(baseElementId, includeRuleId, includedElementId));

        _elements.Setup(m => m.GetElementWithRules(includedElementId))
                 .ReturnsAsync(CreateIncludedElement(includedElementId));

        _persistence.Setup(p => p.SaveChangesAsync()).ReturnsAsync(2);

        // Act
        _ = await processor.ProcessRegistration(registrationId);

        // Assert
        registration.HasAssociatedRule(includeRuleId).Should().BeTrue();
    }

    [TestMethod]
    public async Task ProcessRegistration_AddsIncludedRegistrationWithExpectedProperties()
    {
        // Arrange
        var behavior = new Mock<IRegistrationBehavior>();
        behavior.Setup(b => b.Registered(It.IsAny<Registration>()))
                .Returns(Task.CompletedTask);

        var processor = CreateProcessor(behavior.Object);

        var characterId = CharacterId.New();
        var baseElementId = Guid.Parse("11111111-0000-4000-0000-000000000000");
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");
        var registrationId = registration.Id;

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        var includeRuleId = Guid.NewGuid();
        var includedElementId = Guid.Parse("22222222-0000-4000-0000-000000000000");

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithIncludeRule(baseElementId, includeRuleId, includedElementId));

        _elements.Setup(m => m.GetElementWithRules(includedElementId))
                 .ReturnsAsync(CreateIncludedElement(includedElementId));

        Registration? added = null;
        _registrations.Setup(r => r.Add(It.IsAny<Registration>()))
                      .Callback<Registration>(reg => added = reg);

        _persistence.Setup(p => p.SaveChangesAsync()).ReturnsAsync(2);

        // Act
        _ = await processor.ProcessRegistration(registrationId);

        // Assert
        added.Should().NotBeNull();
        added!.ParentRegistrationId.Should().Be(registration.Id);
        added.AssociatedElementId.Value.Should().Be(includedElementId);
        added.AssociatedElementName.Should().Be("Included-1");
        added.AssociatedElementType.Should().Be("IncludedType-1");
        _registrations.Verify(r => r.Add(It.IsAny<Registration>()), Times.Once);
        _persistence.Verify(p => p.SaveChangesAsync(), Times.Once);
    }

    [TestMethod]
    public async Task ProcessRegistration_InvokesBehaviors_ForIncludedRegistration()
    {
        // Arrange
        var behavior = new Mock<IRegistrationBehavior>();
        behavior.Setup(b => b.Registered(It.IsAny<Registration>()))
                .Returns(Task.CompletedTask);

        var processor = CreateProcessor(behavior.Object);

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");
        var registrationId = registration.Id;

        _registrations.Setup(r => r.GetRegistrationAsync(registrationId))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        var includeRuleId = Guid.NewGuid();
        var includedElementId = Guid.NewGuid();

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithIncludeRule(baseElementId, includeRuleId, includedElementId));

        _elements.Setup(m => m.GetElementWithRules(includedElementId))
                 .ReturnsAsync(CreateIncludedElement(includedElementId));

        _persistence.Setup(p => p.SaveChangesAsync()).ReturnsAsync(2);

        // Act
        _ = await processor.ProcessRegistration(registrationId);

        // Assert
        behavior.Verify(b => b.Registered(It.Is<Registration>(r => r.AssociatedElementId.Value == includedElementId && r.ParentRegistrationId == registration.Id)), Times.Once);
    }

    [TestMethod]
    public async Task ProcessRegistration_MarksRegistrationProcessed_WhenRuleAlreadyAssociated()
    {
        // Arrange
        var behavior = new Mock<IRegistrationBehavior>();
        behavior.Setup(b => b.Registered(It.IsAny<Registration>()))
                .Returns(Task.CompletedTask);
        var processor = CreateProcessor(behavior.Object);

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");

        var includeRuleId = Guid.NewGuid();
        var includedElementId = Guid.NewGuid();

        registration.CreateIncludeRule(new(includeRuleId), new(includedElementId), "Pre-Added");

        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithIncludeRule(baseElementId, includeRuleId, includedElementId));

        // Act
        var result = await processor.ProcessRegistration(registration.Id);

        // Assert
        result.AffectedRows.Should().Be(1);
        registration.IsProcessed.Should().BeTrue();
    }

    [TestMethod]
    public async Task ProcessRegistration_DoesNotCreateOrInvoke_WhenRuleAlreadyAssociated()
    {
        // Arrange
        var behavior = new Mock<IRegistrationBehavior>();
        behavior.Setup(b => b.Registered(It.IsAny<Registration>()))
                .Returns(Task.CompletedTask);
        var processor = CreateProcessor(behavior.Object);

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");

        var includeRuleId = Guid.NewGuid();
        var includedElementId = Guid.NewGuid();

        registration.CreateIncludeRule(new(includeRuleId), new(includedElementId), "Pre-Added");

        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithIncludeRule(baseElementId, includeRuleId, includedElementId));

        // Act
        _ = await processor.ProcessRegistration(registration.Id);

        // Assert
        _registrations.Verify(r => r.Add(It.IsAny<Registration>()), Times.Never);
        behavior.Verify(b => b.Registered(It.IsAny<Registration>()), Times.Never);
    }

    [TestMethod]
    public async Task ProcessRegistration_DoesNotFetchIncludedElement_WhenRuleAlreadyAssociated()
    {
        // Arrange
        var behavior = new Mock<IRegistrationBehavior>();
        behavior.Setup(b => b.Registered(It.IsAny<Registration>()))
                .Returns(Task.CompletedTask);
        var processor = CreateProcessor(behavior.Object);

        var characterId = CharacterId.New();
        var baseElementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(baseElementId), "Base", "Type");

        var includeRuleId = Guid.NewGuid();
        var includedElementId = Guid.NewGuid();

        registration.CreateIncludeRule(new(includeRuleId), new(includedElementId), "Pre-Added");

        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id))
                      .ReturnsAsync(registration);

        // character lookup
        var character = Character.Create("Test");
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value))
                   .ReturnsAsync(character);

        _elements.Setup(m => m.GetElementWithRules(baseElementId))
                 .ReturnsAsync(CreateBaseElementWithIncludeRule(baseElementId, includeRuleId, includedElementId));

        // Act
        _ = await processor.ProcessRegistration(registration.Id);

        // Assert
        _elements.Verify(m => m.GetElementWithRules(includedElementId), Times.Never);
        _persistence.Verify(p => p.SaveChangesAsync(), Times.Once);
    }

    // Aurora replaces a class feature the way the 2024 Circle of the Moon replaces Wild Shape: the subclass grants a
    // "Feature Replacement" element and the class feature requires its absence (its own <requirements>)
    [TestMethod]
    [DataRow(true, false, DisplayName = "replaced: the grant does not apply")]
    [DataRow(false, true, DisplayName = "not replaced: the grant applies")]
    public async Task ProcessRegistration_IncludesAnElement_OnlyWhenItsOwnRequirementsAreMet(bool replaced, bool included)
    {
        var processor = CreateProcessor();
        var characterId = CharacterId.New();
        var classId = Guid.NewGuid();
        var featureId = Guid.NewGuid();
        var replacementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(classId), "Class", "Class");
        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(Character.Create("Test"));
        _registrations.Setup(r => r.GetRegistrationsAsync(It.IsAny<CharacterId>())).ReturnsAsync(
            replaced ? [registration, Registration.Create(characterId, new(replacementId), "Feature Replacement", "Grants")] : [registration]);
        _elements.Setup(m => m.GetElementWithRules(classId)).ReturnsAsync(CreateBaseElementWithIncludeRule(classId, Guid.NewGuid(), featureId));
        _elements.Setup(m => m.GetElementWithRules(featureId)).ReturnsAsync(CreateIncludedElement(featureId, "Wild Shape", "Class Feature"));
        _elements.Setup(m => m.GetElementRequirements()).ReturnsAsync(new Dictionary<Guid, string> { [featureId] = $"!{replacementId}" });

        _ = await processor.ProcessRegistration(registration.Id);

        _registrations.Verify(r => r.Add(It.Is<Registration>(x => x.AssociatedElementId.Value == featureId)), included ? Times.Once : Times.Never);
    }

    // Adapted from AutomaticPotato/Starfall d1d797162fc1810e9dce5ef11acb19266f3a7370 (Jeroen Jonker, MIT): a feature the
    // character already has is withdrawn once a later grant replaces it (Circle of the Moon's Circle Forms replacing
    // Wild Shape), and what it brought in goes with it.
    [TestMethod]
    public async Task ProcessRegistration_RemovesAnIncludedElement_WhenItsOwnRequirementsStopBeingMet()
    {
        var processor = CreateProcessor();
        var character = Character.Create("Test");
        var characterId = character.Id;
        var classId = Guid.NewGuid();
        var includeRuleId = Guid.NewGuid();
        var featureId = Guid.NewGuid();
        var replacementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(classId), "Druid", "Class");
        var includeRule = registration.CreateIncludeRule(new(includeRuleId), new(featureId), "Wild Shape");
        var feature = Registration.Create(characterId, new(featureId), "Wild Shape", "Class Feature");
        feature.SetParentRegistration(registration);
        feature.SetOriginatingRule(includeRule.Id);
        var replacement = Registration.Create(characterId, new(replacementId), "Wild Shape Feature Replacement", "Grants");
        List<Registration> all = [registration, feature, replacement];

        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _registrations.Setup(r => r.GetRegistrationsAsync(characterId)).ReturnsAsync(all);
        _registrations.Setup(r => r.GetRegistrationByOriginatingRuleAsync(includeRule.Id)).ReturnsAsync(feature);
        _registrations.Setup(r => r.DeleteRegistrationAsync(feature.Id)).ReturnsAsync(true);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(character);
        _elements.Setup(e => e.GetElementWithRules(classId)).ReturnsAsync(CreateBaseElementWithIncludeRule(classId, includeRuleId, featureId));
        _elements.Setup(e => e.GetElementWithRules(featureId)).ReturnsAsync(CreateIncludedElement(featureId, "Wild Shape", "Class Feature"));
        _elements.Setup(e => e.GetElementRequirements()).ReturnsAsync(new Dictionary<Guid, string> { [featureId] = $"!{replacementId}" });

        _ = await processor.ProcessRegistration(registration.Id);

        registration.IncludeRules.Should().BeEmpty();
        _registrations.Verify(r => r.DeleteRegistrationAsync(feature.Id), Times.Once);
    }

    [TestMethod]
    public async Task ProcessRegistration_KeepsAnIncludedElement_WhileItsOwnRequirementsAreMet()
    {
        var processor = CreateProcessor();
        var character = Character.Create("Test");
        var characterId = character.Id;
        var classId = Guid.NewGuid();
        var includeRuleId = Guid.NewGuid();
        var featureId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(classId), "Druid", "Class");
        var includeRule = registration.CreateIncludeRule(new(includeRuleId), new(featureId), "Wild Shape");
        var feature = Registration.Create(characterId, new(featureId), "Wild Shape", "Class Feature");
        feature.SetParentRegistration(registration);
        feature.SetOriginatingRule(includeRule.Id);

        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _registrations.Setup(r => r.GetRegistrationsAsync(characterId)).ReturnsAsync([registration, feature]);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(character);
        _elements.Setup(e => e.GetElementWithRules(classId)).ReturnsAsync(CreateBaseElementWithIncludeRule(classId, includeRuleId, featureId));
        _elements.Setup(e => e.GetElementRequirements()).ReturnsAsync(new Dictionary<Guid, string> { [featureId] = $"!{Guid.NewGuid()}" });

        _ = await processor.ProcessRegistration(registration.Id);

        registration.IncludeRules.Should().ContainSingle();
        _registrations.Verify(r => r.DeleteRegistrationAsync(It.IsAny<RegistrationId>()), Times.Never);
    }

    [TestMethod]
    public async Task ProcessRegistration_IncludesAnElement_WhenItsOwnRequirementsNameSomethingNotInTheContent()
    {
        // an Aurora id the importer could not resolve stays as it was: Starfall cannot check it, so it takes nothing away
        var processor = CreateProcessor();
        var characterId = CharacterId.New();
        var classId = Guid.NewGuid();
        var featureId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(classId), "Class", "Class");
        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(Character.Create("Test"));
        _elements.Setup(m => m.GetElementWithRules(classId)).ReturnsAsync(CreateBaseElementWithIncludeRule(classId, Guid.NewGuid(), featureId));
        _elements.Setup(m => m.GetElementWithRules(featureId)).ReturnsAsync(CreateIncludedElement(featureId));
        _elements.Setup(m => m.GetElementRequirements()).ReturnsAsync(new Dictionary<Guid, string> { [featureId] = "ID_WOTC_NOT_IMPORTED" });

        _ = await processor.ProcessRegistration(registration.Id);

        _registrations.Verify(r => r.Add(It.Is<Registration>(x => x.AssociatedElementId.Value == featureId)), Times.Once);
    }

    // a feature replaced by either of two others, one of them from a book that is not installed: it goes when the one
    // that is there replaces it, and stays while none does
    [TestMethod]
    [DataRow(true, false, DisplayName = "replaced by the one that is there")]
    [DataRow(false, true, DisplayName = "not replaced")]
    public async Task ProcessRegistration_DecidesAGrant_WhateverAMissingElementWouldSay(bool replaced, bool included)
    {
        var processor = CreateProcessor();
        var characterId = CharacterId.New();
        var classId = Guid.NewGuid();
        var featureId = Guid.NewGuid();
        var replacementId = Guid.NewGuid();
        var registration = Registration.Create(characterId, new(classId), "Class", "Class");
        _registrations.Setup(r => r.GetRegistrationAsync(registration.Id)).ReturnsAsync(registration);
        _characters.Setup(c => c.GetCharacterAsync(characterId.Value)).ReturnsAsync(Character.Create("Test"));
        _registrations.Setup(r => r.GetRegistrationsAsync(It.IsAny<CharacterId>())).ReturnsAsync(
            replaced ? [registration, Registration.Create(characterId, new(replacementId), "Improved Feature", "Archetype Feature")] : [registration]);
        _elements.Setup(m => m.GetElementWithRules(classId)).ReturnsAsync(CreateBaseElementWithIncludeRule(classId, Guid.NewGuid(), featureId));
        _elements.Setup(m => m.GetElementWithRules(featureId)).ReturnsAsync(CreateIncludedElement(featureId, "Feature", "Archetype Feature"));
        _elements.Setup(m => m.GetElementRequirements()).ReturnsAsync(new Dictionary<Guid, string> { [featureId] = $"!({replacementId}||ID_WOTC_NOT_IMPORTED)" });

        _ = await processor.ProcessRegistration(registration.Id);

        _registrations.Verify(r => r.Add(It.Is<Registration>(x => x.AssociatedElementId.Value == featureId)), included ? Times.Once : Times.Never);
    }

    private static ElementDataModel CreateBaseElementWithIncludeRule(Guid baseElementId, Guid includeRuleId, Guid includedElementId, string name = "Base", string type = "Type", int levelRequirement = 0)
    {
        return new()
        {
            Id = baseElementId,
            Name = name,
            Type = type,
            IncludeRules = [new IncludeRuleDataModel(includeRuleId, includedElementId, levelRequirement)]
        };
    }

    private static ElementDataModel CreateBaseElementWithSelectionRules(Guid baseElementId, Guid selectionRuleId, string name = "Base", string type = "Type")
    {
        return new()
        {
            Id = baseElementId,
            Name = name,
            Type = type,
            SelectionRules = [new SelectionRuleDataModel(selectionRuleId, "Skill", "Choose Skill", 0)]
        };
    }

    private static ElementDataModel CreateIncludedElement(Guid includedElementId, string name = "Included-1", string type = "IncludedType-1")
    {
        return new()
        {
            Id = includedElementId,
            Name = name,
            Type = type,
            IncludeRules = []
        };
    }

    private static ElementDataModel CreateBaseElementWithoutRules(Guid baseElementId, string name = "Base", string type = "Type")
    {
        return new()
        {
            Id = baseElementId,
            Name = name,
            Type = type,
            IncludeRules = []
        };
    }
}
