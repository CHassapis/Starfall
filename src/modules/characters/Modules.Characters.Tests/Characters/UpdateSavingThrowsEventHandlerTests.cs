using AwesomeAssertions;
using Moq;
using Starlights.Modules.Characters.Data;
using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Abilities.Eventing;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Domain.SavingThrows;
using Starlights.Modules.Characters.Domain.Services;
using Starlights.Modules.Characters.Services.EventHandlers;
using Starlights.Platform.Data;

namespace Starlights.Modules.Characters.Tests.Characters;

[TestClass]
public sealed class UpdateSavingThrowsEventHandlerTests
{
    private readonly Mock<IPersistence> _persistence = new();
    private readonly Mock<ICharactersRepository> _characters = new();
    private readonly Character _character = new CharacterCreationService().Create("Test");
    private readonly AbilityScore _strength;
    private readonly SavingThrow _strengthSave;
    private readonly SavingThrow _dexteritySave;

    private readonly UpdateSavingThrowsEventHandler _sut;

    public UpdateSavingThrowsEventHandlerTests()
    {
        _persistence.Setup(p => p.GetRepository<ICharactersRepository>()).Returns(_characters.Object);
        _characters.Setup(r => r.GetCharacterAsync(_character.Id)).ReturnsAsync(_character);

        var abilities = _character.GetRequiredComponent<AbilitiesComponent>();
        _strength = abilities.CreateAbilityScore(RegistrationId.New(), "Strength", "STR", 0);
        var dexterity = abilities.CreateAbilityScore(RegistrationId.New(), "Dexterity", "DEX", 1);
        var saves = _character.GetRequiredComponent<SavingThrowsComponent>();
        _strengthSave = saves.CreateSavingThrow(RegistrationId.New(), "Strength Save", _strength.Id, "STR");
        _dexteritySave = saves.CreateSavingThrow(RegistrationId.New(), "Dexterity Save", dexterity.Id, "DEX");

        _sut = new UpdateSavingThrowsEventHandler(_persistence.Object);
    }

    // the event as it is stored: with the figures from the moment of the change
    private AbilityScoreUpdatedEvent Updated(AbilityScoreId ability, int score, int modifier) => new()
    {
        CharacterId = _character.Id,
        AbilityScoreId = ability,
        NewAbilityScoreValue = score,
        NewAbilityModifier = modifier,
    };

    [TestMethod]
    public async Task HandleAsync_ShouldDoNothing_WhenCharacterNotFound()
    {
        _characters.Setup(r => r.GetCharacterAsync(_character.Id)).ReturnsAsync((Character?)null);

        await _sut.HandleAsync(Updated(_strength.Id, 12, 1));

        _persistence.Verify(p => p.SaveChangesAsync(), Times.Never);
    }

    [TestMethod]
    public async Task HandleAsync_ShouldUpdateMatchingSavingThrows_AndSave()
    {
        _strengthSave.AbilityScoreModifier.Should().Be(0);
        _character.GetRequiredComponent<AbilitiesComponent>().UpdateAbilityBaseScore(_strength.Id, 18);

        await _sut.HandleAsync(Updated(_strength.Id, 18, 4));

        _strengthSave.AbilityScoreModifier.Should().Be(4);
        _dexteritySave.AbilityScoreModifier.Should().Be(0, "its own ability did not change");
        _persistence.Verify(p => p.SaveChangesAsync(), Times.Once);
    }

    [TestMethod]
    public async Task HandleAsync_ShouldTakeTheScoreAsItIsNow_WhenTheChangeWasDiscardedMeanwhile()
    {
        // Strength was raised to 18 and the change discarded before its event came up: the score is 10 again
        await _sut.HandleAsync(Updated(_strength.Id, 18, 4));

        _strengthSave.AbilityScoreModifier.Should().Be(0);
    }

    [TestMethod]
    public async Task HandleAsync_ShouldDoNothing_WhenTheAbilityScoreIsGone()
    {
        await _sut.HandleAsync(Updated(AbilityScoreId.New(), 14, 2));

        _strengthSave.AbilityScoreModifier.Should().Be(0);
        _dexteritySave.AbilityScoreModifier.Should().Be(0);
        _persistence.Verify(p => p.SaveChangesAsync(), Times.Never);
    }
}
