using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Campaigns;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Services.Campaigns;

namespace Starlights.Modules.Characters.Tests.Campaigns;

/// <summary>The DM's changes to party members' fight states from the encounter page.</summary>
[TestClass]
public class PartyCombatTests
{
    private static readonly Guid A = Guid.Parse("00000000-0000-0000-0000-00000000000a");
    private static readonly Guid B = Guid.Parse("00000000-0000-0000-0000-00000000000b");
    private static readonly Guid Stranger = Guid.Parse("00000000-0000-0000-0000-0000000000ff");

    private static Campaign Party()
    {
        var c = Campaign.Create("Test campaign");
        c.Update("Test campaign", string.Empty, null, [A, B]);
        return c;
    }

    [TestMethod]
    public void Validate_NeedsARequestId_PartyMembers_AndKnownKinds()
    {
        var campaign = Party();
        PartyCombat.Validate(campaign, "r1", [new(A, PartyCombat.Damage, 5)]).Should().BeNull();
        PartyCombat.Validate(campaign, null, [new(A, PartyCombat.Damage, 5)]).Should().NotBeNull("a request id is required");
        PartyCombat.Validate(campaign, "r1", []).Should().NotBeNull();
        PartyCombat.Validate(campaign, "r1", [new(Stranger, PartyCombat.Damage, 5)]).Should().NotBeNull("not in the party");
        PartyCombat.Validate(campaign, "r1", [new(A, "explode", 5)]).Should().NotBeNull();
        PartyCombat.Validate(campaign, "r1", [new(A, PartyCombat.Damage, -1)]).Should().NotBeNull();
        PartyCombat.Validate(campaign, "r1", [new(A, PartyCombat.Condition, Condition: "Prone")]).Should().BeNull();
        PartyCombat.Validate(campaign, "r1", [new(A, PartyCombat.Condition, Condition: "Sad")]).Should().NotBeNull();
        PartyCombat.Validate(campaign, "r1", Enumerable.Repeat(new PartyEffectTarget(A, PartyCombat.Heal, 1), PartyCombat.MaxTargets + 1).ToList()).Should().NotBeNull();
    }

    [TestMethod]
    public void Damage_NeedsTheHitPointMaximum()
    {
        PartyCombat.Problem("Hero", new CharacterCombat(), [new(A, PartyCombat.Damage, 5)]).Should().Contain("isn't known");
        PartyCombat.Problem("Hero", new CharacterCombat { MaxHitPoints = 30 }, [new(A, PartyCombat.Damage, 5)]).Should().BeNull();
        PartyCombat.Problem("Hero", new CharacterCombat(), [new(A, PartyCombat.Heal, 5), new(A, PartyCombat.Condition, Condition: "Prone")]).Should().BeNull("healing and conditions don't need it");
    }

    [TestMethod]
    public void Apply_InOrder_AsOneChangeFromOutside()
    {
        var start = new CharacterCombat { MaxHitPoints = 30, TemporaryHitPoints = 4, Revision = 7, Received = 2 };
        var (state, damage) = PartyCombat.Apply(start,
            [new(A, PartyCombat.Damage, 10), new(A, PartyCombat.Condition, Condition: "prone"), new(A, PartyCombat.TemporaryHitPoints, 5)], "req-1");

        state.Damage.Should().Be(6, "4 went to the temporary hit points");
        state.TemporaryHitPoints.Should().Be(5);
        state.Conditions.Should().Equal("Prone");
        state.Revision.Should().Be(8);
        state.Received.Should().Be(3);
        state.HasApplied("req-1").Should().BeTrue();
        damage!.Absorbed.Should().Be(4);
    }

    [TestMethod]
    public void Apply_DownToZero_ThenHealed_WakesUp()
    {
        var start = new CharacterCombat { MaxHitPoints = 20, Damage = 15, Concentration = "Bless", Effects = ["Bless"] };
        var (down, hit) = PartyCombat.Apply(start, [new(A, PartyCombat.Damage, 8)], "r1");
        hit!.Dropped.Should().BeTrue();
        hit.ConcentrationEnded.Should().Be("Bless");
        down.Conditions.Should().Contain("Unconscious");
        down.Concentration.Should().BeNull();

        var (up, _) = PartyCombat.Apply(down, [new(A, PartyCombat.Heal, 3)], "r2");
        up.Damage.Should().Be(17);
        up.Conditions.Should().NotContain("Unconscious");
    }

    [TestMethod]
    public void Apply_TakesAConditionOff()
    {
        var (state, _) = PartyCombat.Apply(new CharacterCombat { Conditions = ["Prone", "Poisoned"] }, [new(A, PartyCombat.Condition, Condition: "Prone", On: false)], "r1");
        state.Conditions.Should().Equal("Poisoned");
    }

    [TestMethod]
    public void Result_GivesHitPointsWhenTheMaximumIsKnown()
    {
        var r = PartyCombat.Result(A, "Hero", new CharacterCombat { MaxHitPoints = 30, Damage = 12, TemporaryHitPoints = 3 }, null, repeated: false);
        r.HitPoints.Should().Be(18);
        r.MaxHitPoints.Should().Be(30);
        r.TemporaryHitPoints.Should().Be(3);
        PartyCombat.Result(A, "Hero", new CharacterCombat(), null, repeated: true).HitPoints.Should().BeNull();
    }

    [TestMethod]
    public void Undo_PutsTheStateBack_OnlyAtTheRevisionTheEffectLeft()
    {
        var start = new CharacterCombat { MaxHitPoints = 20, Damage = 2, Concentration = "Bless", Effects = ["Bless"], Revision = 4 };
        var (after, _) = PartyCombat.Apply(start, [new(A, PartyCombat.Damage, 30)], "r1");
        var result = PartyCombat.Result(A, "Hero", after, null, repeated: false, start);
        result.Revision.Should().Be(5);

        var undone = PartyCombat.Undo(after, result.Revision!.Value, result.Before!, "u1");
        undone!.Damage.Should().Be(2);
        undone.Concentration.Should().Be("Bless");
        undone.Effects.Should().Equal("Bless");
        undone.Conditions.Should().NotContain("Unconscious");
        undone.Revision.Should().Be(6);
        undone.MaxHitPoints.Should().Be(20, "the figures are not part of it");

        var playerChanged = after with { Revision = 6 };
        PartyCombat.Undo(playerChanged, result.Revision.Value, result.Before!, "u2").Should().BeNull("something changed the character since");
    }

    [TestMethod]
    public void Undo_TakesBackTheConcentrationSave_WhenThereWereNoneBefore()
    {
        // a character saved before pending saves existed has no list at all
        var start = new CharacterCombat { MaxHitPoints = 40, Concentration = "Bless", Effects = ["Bless"], PendingSaves = null, Revision = 1 };
        var (after, _) = PartyCombat.Apply(start, [new(A, PartyCombat.Damage, 12)], "r1");
        after.PendingSaves.Should().ContainSingle("the hit asks for a concentration save");
        var result = PartyCombat.Result(A, "Hero", after, null, repeated: false, start);

        var undone = PartyCombat.Undo(after, result.Revision!.Value, result.Before!, "u1")!;
        undone.PendingSaves.Should().BeEmpty("the save came with the hit the DM took back");
        undone.Damage.Should().Be(0);

        // the same through the wire: an older history entry sent back without the list
        var old = result.Before! with { PendingSaves = null };
        PartyCombat.Undo(after, result.Revision.Value, old, "u2")!.PendingSaves.Should().BeEmpty();
    }

    [TestMethod]
    public void Undo_KeepsTheSavesThatWereThereBefore()
    {
        var start = new CharacterCombat { MaxHitPoints = 40, Concentration = "Bless", Effects = ["Bless"], PendingSaves = [new(10, "Bless")], Revision = 1 };
        var (after, _) = PartyCombat.Apply(start, [new(A, PartyCombat.Damage, 30)], "r1");
        var result = PartyCombat.Result(A, "Hero", after, null, repeated: false, start);
        PartyCombat.Undo(after, result.Revision!.Value, result.Before!, "u1")!.PendingSaves.Should().Equal(new PendingSave(10, "Bless"));
    }
}
