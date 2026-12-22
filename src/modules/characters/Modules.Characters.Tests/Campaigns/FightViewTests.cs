using System.Text.Json.Nodes;
using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Services.Campaigns;

namespace Starlights.Modules.Characters.Tests.Campaigns;

/// <summary>What players see of an encounter being run: never a monster's hit points, notes or hidden creatures.</summary>
[TestClass]
public class FightViewTests
{
    private static JsonObject Sample(bool shareStats = false) => FightView.Parse($$"""
        {"revision":3,"active":true,"round":2,"turn":"m2","shareStats":{{(shareStats ? "true" : "false")}},
         "combatants":[
           {"id":"p1","kind":"pc","characterId":"0d6e1d8a-1f7e-4c4e-9d55-3a1c1b0e0001","name":"Ash","initiative":17,"conditions":[]},
           {"id":"m1","kind":"monster","name":"Pale stranger","initiative":12,"hp":30,"maxHp":82,"ac":16,"saves":{"wis":5},"notes":"really a vampire spawn","link":{"category":"bestiary","key":"vampire spawn_mm"},"conditions":[{"name":"Frightened","by":"Ash"}]},
           {"id":"m2","kind":"monster","name":"Wolf in the trees","initiative":15,"hp":11,"maxHp":11,"ac":13,"hidden":true,"conditions":[]}
         ]}
        """);

    [TestMethod]
    public void Players_SeeHowHurt_NotHitPoints_NotesOrWhatItIs()
    {
        var view = FightView.ForPlayers(Sample());
        var text = view.ToJsonString();
        text.Should().NotContain("82").And.NotContain("vampire").And.NotContain("\"hp\"").And.NotContain("\"ac\"").And.NotContain("saves");
        var monster = view["combatants"]!.AsArray()[1]!.AsObject();
        monster["health"]!.GetValue<string>().Should().Be("bloodied");
        monster["conditions"]!.AsArray().Should().HaveCount(1);
    }

    [TestMethod]
    public void HiddenCreatures_AreLeftOut_AndTheirTurnIsNotShown()
    {
        var view = FightView.ForPlayers(Sample());
        view["combatants"]!.AsArray().Should().HaveCount(2);
        view.ToJsonString().Should().NotContain("Wolf");
        view["turn"].Should().BeNull();
    }

    [TestMethod]
    public void ArmorClassAndSaves_OnlyWhenTheDmSharesThem()
    {
        var monster = FightView.ForPlayers(Sample(shareStats: true))["combatants"]!.AsArray()[1]!.AsObject();
        monster["ac"]!.GetValue<int>().Should().Be(16);
        monster["saves"]!["wis"]!.GetValue<int>().Should().Be(5);
        monster.ContainsKey("hp").Should().BeFalse();
    }

    [TestMethod]
    public void Mark_PutsOnAndTakesOffKnownConditions_OnVisibleCreaturesOnly()
    {
        var fight = Sample();
        FightView.Mark(fight, "m1", "faerie fire", on: true, by: "Ash").Should().BeTrue();
        fight["combatants"]!.AsArray()[1]!["conditions"]!.AsArray().Should().HaveCount(2);
        FightView.Mark(fight, "m1", "Frightened", on: false, by: "Ash").Should().BeTrue();
        fight["combatants"]!.AsArray()[1]!["conditions"]!.AsArray().Should().HaveCount(1);
        FightView.Mark(fight, "m2", "Prone", on: true, by: "Ash").Should().BeFalse();
        FightView.Mark(fight, "m1", "Dead drunk", on: true, by: "Ash").Should().BeFalse();
    }

    [TestMethod]
    public void Mark_GoesIntoTheDmsHistory_WithWhoDidIt_AndNeverToPlayers()
    {
        var fight = Sample();
        fight["timers"] = JsonNode.Parse("""[{"id":"t1","target":"m1","condition":"Frightened","at":"start","of":"m1","turns":3}]""");
        FightView.Mark(fight, "m1", "Prone", on: true, by: "Ash");
        FightView.Mark(fight, "m1", "Prone", on: true, by: "Ash").Should().BeTrue("it already is: nothing to do");
        FightView.Mark(fight, "m1", "Frightened", on: false, by: "Ash");

        var history = fight["history"]!.AsArray();
        history.Select(h => h!["by"]!.ToString()).Should().Equal("Ash", "Ash");
        history[0]!["text"]!.ToString().Should().StartWith("Prone on ");
        var taken = history[1]!["creatures"]![0]!;
        taken["before"]!["conditions"]!.AsArray().Select(c => c!["name"]!.ToString()).Should().Contain("Frightened");
        taken["after"]!["conditions"]!.ToJsonString().Should().Be(fight["combatants"]![1]!["conditions"]!.ToJsonString(), "the page compares them before an undo");
        taken["timers"]!.AsArray().Should().ContainSingle("an undo puts back how long it had left").Which!["turns"]!.GetValue<int>().Should().Be(3);
        FightView.ForPlayers(fight).ContainsKey("history").Should().BeFalse();
    }

    [TestMethod]
    public void Mark_KeepsTheNewestHistoryOnly()
    {
        var fight = Sample();
        for (var i = 0; i < 40; i++)
        {
            FightView.Mark(fight, "m1", "Prone", on: i % 2 == 0, by: "Ash");
        }
        fight["history"]!.AsArray().Should().HaveCount(FightView.HistoryKept);
    }

    [TestMethod]
    public void Validate_RefusesDuplicateIdsAndNamelessCreatures()
    {
        FightView.Validate(Sample()).Should().BeNull();
        FightView.Validate(FightView.Parse("""{"combatants":[{"id":"a","name":"x"},{"id":"a","name":"y"}]}""")).Should().NotBeNull();
        FightView.Validate(FightView.Parse("""{"combatants":[{"id":"a"}]}""")).Should().NotBeNull();
    }

    private static readonly Guid Ash = Guid.Parse("0d6e1d8a-1f7e-4c4e-9d55-3a1c1b0e0001");

    [TestMethod]
    public void WithParty_ShowsTheDmEachPlayersHitPointsAndTheConditionsTheySet()
    {
        var combat = new CharacterCombat { MaxHitPoints = 38, Damage = 12, TemporaryHitPoints = 5, Conditions = ["Prone"], Concentration = "Bless", Exhaustion = 1, ArmorClass = 18, PassivePerception = 14 };
        var fight = FightView.WithParty(Sample(), new Dictionary<Guid, CharacterCombat> { [Ash] = combat });
        var pc = fight["combatants"]!.AsArray()[0]!.AsObject();
        pc["hp"]!.GetValue<int>().Should().Be(26);
        pc["maxHp"]!.GetValue<int>().Should().Be(38);
        pc["tempHp"]!.GetValue<int>().Should().Be(5);
        pc["ac"]!.GetValue<int>().Should().Be(18);
        pc["passive"]!.GetValue<int>().Should().Be(14);
        pc["conditions"]!.AsArray().Select(c => c!["name"]!.ToString()).Should().BeEquivalentTo(["Prone", "Exhaustion 1", "Concentrating"]);

        // players see the conditions, not the hit points
        var player = FightView.ForPlayers(fight)["combatants"]!.AsArray()[0]!.AsObject();
        player.ContainsKey("hp").Should().BeFalse();
        player.ContainsKey("ac").Should().BeFalse();
        player["conditions"]!.AsArray().Should().HaveCount(3);
    }

    [TestMethod]
    public void StripParty_KeepsWhatTheDmMarked_AndDropsWhatCameFromTheSheets()
    {
        var shown = FightView.WithParty(Sample(), new Dictionary<Guid, CharacterCombat> { [Ash] = new() { MaxHitPoints = 30, Conditions = ["Prone"], ArmorClass = 16 } });
        FightView.Mark(shown, "p1", "Frightened", on: true, by: "DM").Should().BeTrue();
        FightView.StripParty(shown);
        var pc = shown["combatants"]!.AsArray()[0]!.AsObject();
        pc.ContainsKey("hp").Should().BeFalse();
        pc.ContainsKey("ac").Should().BeFalse();
        pc["conditions"]!.AsArray().Select(c => c!["name"]!.ToString()).Should().BeEquivalentTo(["Frightened"]);
    }

    [TestMethod]
    [DataRow(11, 11, "unhurt")]
    [DataRow(8, 11, "hurt")]
    [DataRow(5, 11, "bloodied")]
    [DataRow(0, 11, "down")]
    public void Health_InWords(int hp, int max, string expected) => FightView.Health(hp, max).Should().Be(expected);

    [TestMethod]
    public void Timers_PlayersSeeOnlyThoseOnCreaturesTheySee()
    {
        var fight = Sample();
        fight["timers"] = JsonNode.Parse("""
            [{"id":"t1","target":"m1","condition":"Frightened","at":"end","of":"p1","turns":1},
             {"id":"t2","target":"m2","condition":"Prone","at":"start","of":"m2","turns":1},
             {"id":"t3","target":"m1","condition":"Frightened","concentration":"m2"}]
            """);
        var shown = FightView.ForPlayers(fight)["timers"]!.AsArray();
        shown.Should().ContainSingle();
        shown[0]!["id"]!.GetValue<string>().Should().Be("t1", "t2 is on a hidden creature, t3 names one");
    }

    [TestMethod]
    public void Timers_AreCheckedWhenTheDmSaves()
    {
        var fight = Sample();
        fight["timers"] = JsonNode.Parse("""[{"id":"t1","target":"m1","condition":"Prone"}]""");
        FightView.Validate(fight).Should().BeNull();
        fight["timers"] = JsonNode.Parse("""[{"id":"t1"}]""");
        FightView.Validate(fight).Should().NotBeNull();
        fight["timers"] = JsonNode.Parse("""{"not":"a list"}""");
        FightView.Validate(fight).Should().NotBeNull();
    }

    [TestMethod]
    public void Mark_WhileConcentrating_AddsATimerOnTheMarker()
    {
        var fight = Sample();
        FightView.Mark(fight, "m1", "Restrained", true, "Ash", whileConcentrating: "p1").Should().BeTrue();
        var timer = fight["timers"]!.AsArray().Single()!;
        timer["target"]!.GetValue<string>().Should().Be("m1");
        timer["condition"]!.GetValue<string>().Should().Be("Restrained");
        timer["concentration"]!.GetValue<string>().Should().Be("p1");
        FightView.Mark(fight, "m1", "Prone", true, "Ash").Should().BeTrue();
        fight["timers"]!.AsArray().Should().ContainSingle("a mark without concentration has no timer");
    }
}

