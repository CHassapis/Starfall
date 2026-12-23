using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Abilities;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Domain.Classes;
using Starlights.Modules.Characters.Domain.Elements;
using Starlights.Modules.Characters.Domain.Progression;
using Starlights.Modules.Characters.Domain.Registrations;
using Starlights.Modules.Characters.Services.Processing;
using Starlights.Modules.Characters.Services.Statistics;

namespace Starlights.Modules.Characters.Tests.Registrations;

/// <summary>What the levels and ability scores in a requirement count, of a Monk 3 / Warlock 8.</summary>
[TestClass]
public sealed class CharacterRequirementValuesTests
{
    private readonly Character _character = Character.Create("Test");
    private readonly AbilityScore _strength;
    private readonly Registration _monk;
    private readonly Registration _warlock;

    public CharacterRequirementValuesTests()
    {
        var progression = ProgressionComponent.Create(_character.Id);
        progression.SetCharacterLevel(11);
        _character.AddComponent(progression);
        var classes = ClassComponent.Create(_character.Id);
        _character.AddComponent(classes);
        (_monk, _warlock) = (Of("Monk", "Class"), Of("Warlock", "Class"));
        classes.SetClassLevel(classes.CreateClass(_monk.Id, "Monk").Id, 3);
        classes.SetClassLevel(classes.CreateClass(_warlock.Id, "Warlock").Id, 8);
        var abilities = AbilitiesComponent.Create(_character.Id);
        _strength = abilities.CreateAbilityScore(RegistrationId.New(), "Strength", "Str", 1);
        _character.AddComponent(abilities);
        abilities.UpdateAbilityBaseScore(_strength.Id, 12);
        abilities.UpdateAbilityAdditionalScore(_strength.Id, 2);
    }

    private Registration Of(string name, string type, Registration? from = null)
    {
        var registration = Registration.Create(_character.Id, new ElementId(Guid.NewGuid()), name, type);
        if (from is not null)
        {
            registration.SetParentRegistration(from);
            registration.SetProgressionOrigin(from);
        }
        return registration;
    }

    private Func<string, int?> Values(int? level = null, IReadOnlyCollection<Registration>? givenBack = null) =>
        CharacterRequirementValues.For(_character, () => [], () => new StatisticValuesGroupCollection(), level, givenBack);

    [TestMethod]
    public void ALevelThatNamesNoClass_IsTheOneGiven_OrTheCharacters()
    {
        Values()("level").Should().Be(11);
        Values(level: 3)("level").Should().Be(3);
        // the others say whose they are
        Values(level: 3)("character").Should().Be(11);
        Values(level: 3)("level:warlock").Should().Be(8);
        Values(level: 3)("level:wizard").Should().Be(0);
    }

    [TestMethod]
    public void AClassesOwnOption_CountsTheLevelInThatClass()
    {
        // an elemental discipline of the Monk's subclass: nested features still come from the class
        var disciplines = Of("Disciple of the Elements", "Archetype Feature", Of("Way of the Four Elements", "Archetype", _monk));

        CharacterRequirementValues.LevelFor(_character, _monk, "Elemental Discipline", "Archetype Feature").Should().Be(3);
        CharacterRequirementValues.LevelFor(_character, disciplines, "Elemental Discipline", "Archetype Feature").Should().Be(3);
        CharacterRequirementValues.LevelFor(_character, Of("Eldritch Invocations", "Class Feature", _warlock), "Eldritch Invocation", "Class Feature").Should().Be(8);
    }

    [TestMethod]
    public void AFeat_AndWhatComesFromNoClass_CountTheCharactersLevel()
    {
        // the feat a class level gives is still a feat: "4th level" is the character's
        CharacterRequirementValues.LevelFor(_character, Of("Ability Score Improvement", "Class Feature", _monk), "Feat", "Feat").Should().BeNull();
        CharacterRequirementValues.LevelFor(_character, Of("Elf", "Race"), "Lineage", "Racial Trait").Should().BeNull();
    }

    [TestMethod]
    public void AnInvocationAFeatOffers_CountsTheWarlockLevel()
    {
        // Eldritch Adept, taken at a Monk level: "only if you're a warlock who meets the prerequisite"
        var adept = Of("Eldritch Adept", "Feat", _monk);

        CharacterRequirementValues.LevelFor(_character, adept, "Eldritch Invocation", "Class Feature").Should().Be(8);
        // another feat's options have no class: the character's level, not the Monk's
        CharacterRequirementValues.LevelFor(_character, adept, "Metamagic", "Class Feature").Should().BeNull();
    }

    [TestMethod]
    [DataRow(0, 14)]
    [DataRow(1, 13)]
    [DataRow(2, 12)]
    // a pick that sets a score (an amulet's 19) or takes some away does not push it below the base score
    [DataRow(5, 12)]
    public void AnAbilityScore_CountsWithoutWhatThePickGivenBackRaisedItBy(int raised, int score)
    {
        var pick = Of("Brawn", "Feat");
        pick.CreateStatisticRule(new ElementComponentId(Guid.NewGuid()), "strength", $"{raised}");
        pick.CreateStatisticRule(new ElementComponentId(Guid.NewGuid()), "dexterity", "1");

        Values()("str").Should().Be(14);
        Values(givenBack: [pick])("str").Should().Be(score);
        Values(givenBack: [pick])("strength").Should().Be(score);
        _strength.CalculatedScore.Should().Be(14, "nothing is changed on the character");
    }
}
