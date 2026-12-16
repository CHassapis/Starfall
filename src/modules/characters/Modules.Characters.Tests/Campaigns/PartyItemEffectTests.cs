using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Campaigns;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Services.Campaigns;

namespace Starlights.Modules.Characters.Tests.Campaigns;

/// <summary>A magic item used on another party member: healing or temporary hit points, as the simulator does them.</summary>
[TestClass]
public class PartyItemEffectTests
{
    private static readonly Guid Healer = Guid.NewGuid();
    private static readonly Guid Hurt = Guid.NewGuid();

    private static Campaign Party()
    {
        var campaign = Campaign.Create("The test campaign");
        campaign.Join(Healer);
        campaign.Join(Hurt);
        return campaign;
    }

    [TestMethod]
    public void Healing_GivesBackHitPointsUpToTheMaximum_AndEndsTheDeathSaves()
    {
        var dying = new CharacterCombat { Damage = 30, DeathSaveSuccesses = 1, DeathSaveFailures = 2, TemporaryHitPoints = 0 };

        var healed = PartyItemEffect.Apply(dying, PartyItemEffect.Heal, 7);

        healed.Damage.Should().Be(23);
        healed.DeathSaveSuccesses.Should().Be(0);
        healed.DeathSaveFailures.Should().Be(0);
        PartyItemEffect.Apply(new CharacterCombat { Damage = 3 }, PartyItemEffect.Heal, 10).Damage.Should().Be(0);
    }

    [TestMethod]
    public void TemporaryHitPoints_DoNotAddUp_TheHigherStays()
    {
        PartyItemEffect.Apply(new CharacterCombat { TemporaryHitPoints = 4 }, PartyItemEffect.TemporaryHitPoints, 6).TemporaryHitPoints.Should().Be(6);
        PartyItemEffect.Apply(new CharacterCombat { TemporaryHitPoints = 8 }, PartyItemEffect.TemporaryHitPoints, 6).TemporaryHitPoints.Should().Be(8);
        PartyItemEffect.Apply(new CharacterCombat { Damage = 5 }, PartyItemEffect.TemporaryHitPoints, 6).Damage.Should().Be(5);
    }

    [TestMethod]
    public void EachEffect_CountsAsAChangeFromOutside_SoAnOpenSimulatorReloads()
    {
        var once = PartyItemEffect.Apply(new CharacterCombat(), PartyItemEffect.Heal, 2);
        PartyItemEffect.Apply(once, PartyItemEffect.TemporaryHitPoints, 2).Received.Should().Be(2);
    }

    [TestMethod]
    public void OnlyHealingOrTemporaryHitPoints_ForAnotherCharacterOfTheParty()
    {
        var party = Party();
        PartyItemEffect.Validate(party, Healer, Hurt, PartyItemEffect.Heal, 9).Should().BeNull();
        PartyItemEffect.Validate(party, Healer, Hurt, PartyItemEffect.TemporaryHitPoints, 1).Should().BeNull();
        PartyItemEffect.Validate(party, Healer, Hurt, "saveBonus", 3).Should().NotBeNull();
        PartyItemEffect.Validate(party, Healer, Hurt, null, 3).Should().NotBeNull();
        PartyItemEffect.Validate(party, Healer, Hurt, PartyItemEffect.Heal, 0).Should().NotBeNull();
        PartyItemEffect.Validate(party, Healer, Hurt, PartyItemEffect.Heal, PartyItemEffect.MaxAmount + 1).Should().NotBeNull();
        PartyItemEffect.Validate(party, Healer, Healer, PartyItemEffect.Heal, 5).Should().NotBeNull();
        PartyItemEffect.Validate(party, Healer, Guid.NewGuid(), PartyItemEffect.Heal, 5).Should().NotBeNull();
        PartyItemEffect.Validate(party, Guid.NewGuid(), Hurt, PartyItemEffect.Heal, 5).Should().NotBeNull();
    }

    [TestMethod]
    public void TheFightState_CountsOutsideChanges_AndChecksTheCount()
    {
        new CharacterCombat { Received = 3 }.Validate().Should().BeNull();
        new CharacterCombat { Received = -1 }.Validate().Should().NotBeNull();
    }

    [TestMethod]
    public void EachEffect_MovesTheRevisionOn()
    {
        var once = PartyItemEffect.Apply(new CharacterCombat { Revision = 4 }, PartyItemEffect.Heal, 2);
        once.Revision.Should().Be(5);
        PartyItemEffect.Apply(new CharacterCombat(), PartyItemEffect.Heal, 2).Revision.Should().Be(1, "a state from before revisions counts as 0");
    }

    [TestMethod]
    public void TheSameRequestId_ChangesTheStateOnce()
    {
        var hurt = new CharacterCombat { Damage = 20, Revision = 1 };
        var once = PartyItemEffect.Apply(hurt, PartyItemEffect.Heal, 5, "req-1");
        var twice = PartyItemEffect.Apply(once, PartyItemEffect.Heal, 5, "req-1");
        twice.Should().BeSameAs(once);
        twice.Damage.Should().Be(15);
        PartyItemEffect.Apply(twice, PartyItemEffect.Heal, 5, "req-2").Damage.Should().Be(10, "another request heals again");
    }

    [TestMethod]
    public void RequestIds_AreRemembered_UpToAFixedNumber()
    {
        var state = new CharacterCombat();
        for (var i = 0; i < CharacterCombat.AppliedKept + 5; i++)
        {
            state = PartyItemEffect.Apply(state, PartyItemEffect.TemporaryHitPoints, 1, $"r{i}");
        }
        state.Applied!.Count.Should().Be(CharacterCombat.AppliedKept);
        state.Applied[^1].Should().Be($"r{CharacterCombat.AppliedKept + 4}");
        state.HasApplied("r0").Should().BeFalse("the oldest ones are forgotten");
    }

    [TestMethod]
    public void RequestIds_AreShortAndPlain()
    {
        PartyItemEffect.ValidRequestId(null).Should().BeTrue();
        PartyItemEffect.ValidRequestId("0123456789abcdef0123456789abcdef").Should().BeTrue();
        PartyItemEffect.ValidRequestId("").Should().BeFalse();
        PartyItemEffect.ValidRequestId("not ok!").Should().BeFalse();
        PartyItemEffect.ValidRequestId(new string('a', 65)).Should().BeFalse();
    }

    [TestMethod]
    public void ANegativeRevision_IsRefused()
    {
        new CharacterCombat { Revision = 2 }.Validate().Should().BeNull();
        new CharacterCombat { Revision = -1 }.Validate().Should().NotBeNull();
    }
}
