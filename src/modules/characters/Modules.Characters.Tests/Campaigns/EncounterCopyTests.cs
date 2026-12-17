using System.Text.Json.Nodes;
using AwesomeAssertions;
using Starlights.Modules.Characters.Services.Campaigns;

namespace Starlights.Modules.Characters.Tests.Campaigns;

/// <summary>A copied encounter keeps its set-up and starts as if nobody had fought it yet.</summary>
[TestClass]
public class EncounterCopyTests
{
    private static JsonObject Played() => FightView.Parse("""
        {"revision":14,"active":true,"round":4,"turn":"m1","shareStats":true,"history":[{"op":"damage"}],"timers":[{"id":"t","target":"m1","condition":"Frightened"}],
         "combatants":[
           {"id":"p1","kind":"pc","characterId":"0d6e1d8a-1f7e-4c4e-9d55-3a1c1b0e0001","name":"Hero","initiative":17,
            "conditions":[{"name":"Prone","by":"DM"}],"hp":3,"maxHp":30,"tempHp":5,"ac":15,"passive":13,"deathSaves":{"successes":1,"failures":0}},
           {"id":"m1","kind":"monster","name":"Ogre","initiative":8,"initiativeBonus":-1,"hp":12,"maxHp":59,"ac":11,"saves":{"str":4},
            "notes":"guards the bridge","link":{"category":"bestiary","key":"ogre_mm","name":"Ogre"},
            "conditions":[{"name":"Frightened","by":"Hero"}],"used":{"Javelin":1},"recharging":{"Breath":5},"legendarySpent":2,
            "turnNotes":["Breath: 3, still recharging"]},
           {"id":"m2","kind":"npc","name":"Hidden archer","initiative":20,"hp":0,"maxHp":11,"ac":13,"hidden":true,"conditions":[]},
           {"id":"m3","kind":"monster","name":"Swarm (no hit points yet)","initiative":null,"conditions":[]}
         ]}
        """);

    private static JsonObject Creature(JsonObject fight, string id) =>
        (fight["combatants"] as JsonArray)!.OfType<JsonObject>().Single(o => o["id"]!.GetValue<string>() == id);

    [TestMethod]
    public void Fight_ResetsTheRun()
    {
        var copy = EncounterCopy.Fight(Played());

        copy["revision"]!.GetValue<int>().Should().Be(0);
        copy["active"]!.GetValue<bool>().Should().BeFalse();
        copy["round"]!.GetValue<int>().Should().Be(1);
        copy["turn"].Should().BeNull();
        copy.ContainsKey("history").Should().BeFalse();
        copy.ContainsKey("timers").Should().BeFalse();
        // set-up stays
        copy["shareStats"]!.GetValue<bool>().Should().BeTrue();
        (copy["combatants"] as JsonArray)!.Count.Should().Be(4);
    }

    [TestMethod]
    public void Fight_MonstersStartFresh_SetUpKept()
    {
        var ogre = Creature(EncounterCopy.Fight(Played()), "m1");

        ogre["hp"]!.GetValue<int>().Should().Be(59);
        ogre["initiative"].Should().BeNull();
        (ogre["conditions"] as JsonArray)!.Should().BeEmpty();
        ogre.ContainsKey("used").Should().BeFalse();
        ogre.ContainsKey("recharging").Should().BeFalse();
        ogre.ContainsKey("legendarySpent").Should().BeFalse();
        ogre.ContainsKey("turnNotes").Should().BeFalse();
        ogre["maxHp"]!.GetValue<int>().Should().Be(59);
        ogre["ac"]!.GetValue<int>().Should().Be(11);
        ogre["initiativeBonus"]!.GetValue<int>().Should().Be(-1);
        ogre["saves"]!["str"]!.GetValue<int>().Should().Be(4);
        ogre["notes"]!.GetValue<string>().Should().Be("guards the bridge");
        ogre["link"]!["key"]!.GetValue<string>().Should().Be("ogre_mm");
    }

    [TestMethod]
    public void Fight_DownedAndHiddenCreatures_ComeBackHiddenAtFullHitPoints()
    {
        var archer = Creature(EncounterCopy.Fight(Played()), "m2");

        archer["hp"]!.GetValue<int>().Should().Be(11);
        archer["hidden"]!.GetValue<bool>().Should().BeTrue();
    }

    [TestMethod]
    public void Fight_CreatureWithoutHitPoints_GetsNone()
    {
        var swarm = Creature(EncounterCopy.Fight(Played()), "m3");

        swarm.ContainsKey("hp").Should().BeFalse();
        swarm.ContainsKey("maxHp").Should().BeFalse();
    }

    [TestMethod]
    public void Fight_PlayerCharacter_KeepsOnlyWhoTheyAre()
    {
        var hero = Creature(EncounterCopy.Fight(Played()), "p1");

        hero["characterId"]!.GetValue<string>().Should().Be("0d6e1d8a-1f7e-4c4e-9d55-3a1c1b0e0001");
        hero["name"]!.GetValue<string>().Should().Be("Hero");
        foreach (var key in new[] { "hp", "maxHp", "tempHp", "ac", "passive", "deathSaves" })
        {
            hero.ContainsKey(key).Should().BeFalse(key);
        }
        (hero["conditions"] as JsonArray)!.Should().BeEmpty();
    }

    [TestMethod]
    public void Fight_DoesNotChangeTheOriginal()
    {
        var original = Played();
        var before = original.ToJsonString();

        EncounterCopy.Fight(original);

        original.ToJsonString().Should().Be(before);
    }

    [TestMethod]
    public void Fight_EmptyFight_IsAFreshOne()
    {
        var copy = EncounterCopy.Fight(FightView.Parse("{}"));

        copy["revision"]!.GetValue<int>().Should().Be(0);
        copy["active"]!.GetValue<bool>().Should().BeFalse();
        copy.ContainsKey("combatants").Should().BeFalse();
        FightView.Validate(copy).Should().BeNull();
    }

    [TestMethod]
    public void Fight_StillValid()
    {
        FightView.Validate(EncounterCopy.Fight(Played())).Should().BeNull();
    }

    [TestMethod]
    public void Title_AddsCopy_WithinTheLimit()
    {
        EncounterCopy.Title(" Bridge ambush ").Should().Be("Bridge ambush (copy)");
        var longTitle = new string('x', EncounterCopy.MaxTitle);
        var copied = EncounterCopy.Title(longTitle);
        copied.Length.Should().Be(EncounterCopy.MaxTitle);
        copied.Should().EndWith(" (copy)");
    }

    [TestMethod]
    public void Title_CopyOfACopy_IsNumbered()
    {
        EncounterCopy.Title("Bridge ambush (copy)").Should().Be("Bridge ambush (copy 2)");
        EncounterCopy.Title("Bridge ambush (copy 2)").Should().Be("Bridge ambush (copy 3)");
        EncounterCopy.Title("Copy room (copyist)").Should().Be("Copy room (copyist) (copy)");
    }

    [TestMethod]
    public void Title_TakenTitles_GetTheNextNumber()
    {
        EncounterCopy.Title("Bridge ambush", ["Bridge ambush", "bridge ambush (copy)"]).Should().Be("Bridge ambush (copy 2)");
        EncounterCopy.Title("Bridge ambush", ["Bridge ambush (copy)", "Bridge ambush (copy 2)"]).Should().Be("Bridge ambush (copy 3)");
        EncounterCopy.Title("Bridge ambush (copy)", ["Bridge ambush (copy 2)"]).Should().Be("Bridge ambush (copy 3)");
        EncounterCopy.Title("Bridge ambush", ["Bridge ambush (copy 2)"]).Should().Be("Bridge ambush (copy)");
    }

    [TestMethod]
    public void Data_StatusBackToPlanned_RestKept()
    {
        var data = JsonNode.Parse(EncounterCopy.Data("""{"status":"done","location":"Bridge","creatures":"Ogre"}"""))!;

        data["status"]!.GetValue<string>().Should().Be("planned");
        data["location"]!.GetValue<string>().Should().Be("Bridge");
        data["creatures"]!.GetValue<string>().Should().Be("Ogre");
    }

    [TestMethod]
    public void Data_WithoutStatus_Unchanged_AndBrokenJsonIsEmpty()
    {
        JsonNode.Parse(EncounterCopy.Data("""{"location":"Bridge"}"""))!.AsObject().ContainsKey("status").Should().BeFalse();
        EncounterCopy.Data("not json").Should().Be("{}");
        EncounterCopy.Data("").Should().Be("{}");
    }
}
