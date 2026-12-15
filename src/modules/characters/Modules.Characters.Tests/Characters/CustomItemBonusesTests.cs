using System.Text.Json;
using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Characters;

namespace Starlights.Modules.Characters.Tests.Characters;

/// <summary>
/// Bonuses written on a homebrew item (no element): which statistics they can raise, when they count, and how a save
/// that leaves them out keeps them.
/// </summary>
[TestClass]
public class CustomItemBonusesTests
{
    private static InventoryItem Homebrew(string name = "Eyes of Deceit", bool attunement = false, params (string Stat, int Value)[] bonuses) => new()
    {
        Id = "own",
        Name = name,
        Equipped = "Worn",
        Custom = new CustomItem { Magic = true, Attunement = attunement, Bonuses = [.. bonuses.Select(b => new CustomItemBonus { Stat = b.Stat, Value = b.Value })] },
    };

    private static string? Problem(InventoryItem item) => new CharacterInventory { Items = [item] }.Validate();

    [TestMethod]
    public void TheStatistics_AreTheServersNames_ForEverySaveAndSkill()
    {
        CustomItemBonuses.Statistics.Should().HaveCount(8 + 6 + 18);
        CustomItemBonuses.Statistics.Should().Contain(["ac:misc", "initiative", "speed:misc", "hp", "spellcasting:attack", "spellcasting:dc", "unarmed:attack", "unarmed:damage",
            "charisma-saving-throw:misc", "deception:misc", "animal-handling:misc", "sleight-of-hand:misc"]);
        // "speed" is a base speed the species' innate speed takes the place of: a bonus there would be lost
        CustomItemBonuses.Statistics.Should().NotContain("speed");
    }

    [TestMethod]
    [DataRow("deception:misc", "deception:misc")]
    [DataRow(" Animal Handling:misc ", "animal-handling:misc")]
    [DataRow("sleight of hand:misc", "sleight-of-hand:misc")]
    [DataRow("strength:save:misc", "strength-saving-throw:misc")]
    [DataRow("AC:misc", "ac:misc")]
    public void AurorasSpelling_IsStoredTheServersWay(string aurora, string server)
    {
        CustomItemBonuses.Normalize(aurora).Should().Be(server);
    }

    [TestMethod]
    public void ValidBonuses_HaveNoProblem()
    {
        Problem(Homebrew(bonuses: [("deception:misc", 5), ("strength:save:misc", 1), ("ac:misc", -10), ("hp", 10)])).Should().BeNull();
    }

    [TestMethod]
    public void UnknownStatistics_OutOfRangeValues_RepeatsAndTooMany_AreRefused()
    {
        Problem(Homebrew(bonuses: [("strength", 2)])).Should().Contain("\"strength\"");
        Problem(Homebrew(bonuses: [("speed", 10)])).Should().Contain("\"speed\"");
        Problem(Homebrew(bonuses: [("deception:misc", 11)])).Should().Contain("-10 to +10");
        Problem(Homebrew(bonuses: [("deception:misc", -11)])).Should().Contain("-10 to +10");
        Problem(Homebrew(bonuses: [("strength:save:misc", 1), ("strength-saving-throw:misc", 1)])).Should().Contain("same thing");
        Problem(Homebrew(bonuses: [.. Enumerable.Range(0, 41).Select(i => ($"x{i}", 1))])).Should().Contain("more than 40");
    }

    [TestMethod]
    public void AnItemFromTheBooks_CannotCarryBonuses()
    {
        Problem(Homebrew(bonuses: [("deception:misc", 5)]) with { ElementId = Guid.NewGuid() }).Should().Contain("only your own items");
        // an empty list is no bonus
        Problem(Homebrew() with { ElementId = Guid.NewGuid() }).Should().BeNull();
    }

    [TestMethod]
    public void Bonuses_Apply_WhileEquipped_OrAttunedWhenItNeedsAttunement_AndNotStored()
    {
        var eyes = Homebrew(bonuses: [("deception:misc", 5)]);
        CustomItemBonuses.Apply(eyes).Should().BeTrue();
        CustomItemBonuses.Apply(eyes with { Equipped = null }).Should().BeFalse();
        CustomItemBonuses.Apply(eyes with { Stored = true }).Should().BeFalse();

        var harkon = Homebrew("Harkon's Bite", attunement: true, ("strength-saving-throw:misc", 1));
        CustomItemBonuses.Apply(harkon).Should().BeFalse("it needs attunement");
        CustomItemBonuses.Apply(harkon with { Attuned = true }).Should().BeTrue();
        CustomItemBonuses.Apply(harkon with { Attuned = true, Equipped = null }).Should().BeFalse("attuned but not worn, like an item element's rules");
        CustomItemBonuses.Apply(harkon with { Attuned = true, Stored = true }).Should().BeFalse();

        CustomItemBonuses.Apply(Homebrew()).Should().BeFalse("no bonuses");
    }

    [TestMethod]
    public void TheActiveBonuses_AreNamedAfterTheItem()
    {
        var inventory = new CharacterInventory
        {
            Items = [Homebrew(bonuses: [("Deception:misc", 5), ("stealth:misc", 0)]), Homebrew("Harkon's Bite", true, ("wisdom:save:misc", 1)) with { Id = "h" }],
        };

        CustomItemBonuses.Active(inventory).Should().Equal(("Eyes of Deceit", "deception:misc", 5));
    }

    [TestMethod]
    public void TheSignature_ChangesWithAttunementAndBonuses_NotWithOtherEdits()
    {
        var harkon = Homebrew("Harkon's Bite", true, ("wisdom-saving-throw:misc", 1));
        string Of(InventoryItem item) => CustomItemBonuses.Signature(new CharacterInventory { Items = [item] });

        Of(harkon).Should().Be(string.Empty);
        Of(harkon with { Attuned = true }).Should().NotBe(Of(harkon));
        Of(harkon with { Attuned = true, Notes = "from the Bagman" }).Should().Be(Of(harkon with { Attuned = true }));
        Of(harkon with { Attuned = true, Custom = harkon.Custom! with { Bonuses = [new() { Stat = "wisdom-saving-throw:misc", Value = 2 }] } })
            .Should().NotBe(Of(harkon with { Attuned = true }));
    }

    [TestMethod]
    public void ASaveThatLeavesTheBonusesOut_KeepsTheStoredOnes_AnEmptyListRemovesThem()
    {
        var stored = new CharacterInventory { Items = [Homebrew(bonuses: [("deception:misc", 5)])] };
        var olderClient = Homebrew() with { Custom = new CustomItem { Magic = true } };

        new CharacterInventory { Items = [olderClient] }.KeepingCustomBonusesOf(stored).Items.Single().Custom!.Bonuses
            .Should().ContainSingle().Which.Should().Be(new CustomItemBonus { Stat = "deception:misc", Value = 5 });

        new CharacterInventory { Items = [olderClient with { Custom = olderClient.Custom! with { Bonuses = [] } }] }.KeepingCustomBonusesOf(stored)
            .Items.Single().Custom!.Bonuses.Should().BeEmpty();

        // names are stored the server's way
        new CharacterInventory { Items = [Homebrew(bonuses: [("Strength:Save:Misc", 1)])] }.KeepingCustomBonusesOf(new CharacterInventory())
            .Items.Single().Custom!.Bonuses!.Single().Stat.Should().Be("strength-saving-throw:misc");
    }

    [TestMethod]
    public void ACampaignMagicItemsBonuses_GoWithTheGift_LeavingOutWhatIsNotValid()
    {
        using var data = JsonDocument.Parse("""
            { "rarity": "Uncommon", "bonuses": [
                { "stat": "strength:save:misc", "value": 1 }, { "stat": "deception:misc", "value": 5 },
                { "stat": "deception:misc", "value": 2 }, { "stat": "strength", "value": 2 }, { "stat": "hp", "value": 50 },
                { "stat": "initiative", "value": "2" }, { "stat": "ac:misc", "value": 0 }, 3 ] }
            """);

        CustomItemBonuses.FromCampaignItem(data.RootElement).Should().Equal(
            new CustomItemBonus { Stat = "strength-saving-throw:misc", Value = 1 }, new CustomItemBonus { Stat = "deception:misc", Value = 5 });

        using var none = JsonDocument.Parse("""{ "rarity": "Rare" }""");
        CustomItemBonuses.FromCampaignItem(none.RootElement).Should().BeNull();
    }
}
