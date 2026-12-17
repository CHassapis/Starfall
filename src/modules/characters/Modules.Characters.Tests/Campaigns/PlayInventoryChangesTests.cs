using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Services.Campaigns;

namespace Starlights.Modules.Characters.Tests.Campaigns;

/// <summary>What the Battle view changes while the builder is open, carried into the builder's snapshot.</summary>
[TestClass]
public class PlayInventoryChangesTests
{
    private static readonly Guid Registration = Guid.NewGuid();

    private static CharacterInventory Before() => new()
    {
        Revision = 7,
        Coins = new() { ["gp"] = 30, ["sp"] = 5 },
        Items =
        [
            new InventoryItem { Id = "wand", Name = "Wand of Magic Missiles", ChargesUsed = 1, RegistrationId = Registration },
            new InventoryItem { Id = "potions", Name = "Potion of Healing", Quantity = 3 },
            new InventoryItem { Id = "elixir", Name = "Elixir" },
            new InventoryItem { Id = "rope", Name = "Rope" },
        ],
    };

    [TestMethod]
    public void ChargesQuantitiesAndCoins_SpentAtTheTable_GoIntoTheSnapshot_TheBuildersEditsDoNot()
    {
        var before = Before();
        // the builder renamed the rope and added a shield since it opened (the snapshot is what it had before)
        var snapshot = Before();
        var after = before with
        {
            Coins = new() { ["gp"] = 18, ["sp"] = 5, ["cp"] = 4 },
            Items =
            [
                before.Items[0] with { ChargesUsed = 3 },
                before.Items[1] with { Quantity = 2 },
                before.Items[3] with { Name = "Silk rope" },
                new InventoryItem { Id = "shield", Name = "Shield" },
            ],
        };

        var kept = PlayInventoryChanges.Apply(before, after, snapshot);

        kept.Items.Single(i => i.Id == "wand").ChargesUsed.Should().Be(3);
        kept.Items.Single(i => i.Id == "wand").RegistrationId.Should().Be(Registration);
        kept.Items.Single(i => i.Id == "potions").Quantity.Should().Be(2);
        kept.Items.Should().NotContain(i => i.Id == "elixir", "drunk at the table");
        kept.Items.Single(i => i.Id == "rope").Name.Should().Be("Rope", "a rename is the builder's, not play");
        kept.Items.Single(i => i.Id == "shield").RegistrationId.Should().BeNull();
        kept.Coins.Should().BeEquivalentTo(new Dictionary<string, int> { ["gp"] = 18, ["sp"] = 5, ["cp"] = 4 });
        kept.Revision.Should().Be(snapshot.Revision);
    }

    [TestMethod]
    public void CoinsAreADifference_AndNeverGoBelowZero()
    {
        var before = Before();
        var snapshot = Before() with { Coins = new() { ["gp"] = 10 } };
        var after = before with { Coins = new() { ["gp"] = 5, ["sp"] = 5 } };

        PlayInventoryChanges.Apply(before, after, snapshot).Coins.Should().BeEquivalentTo(new Dictionary<string, int> { ["gp"] = 0 });
    }

    [TestMethod]
    public void AnEntryWithRulesOfItsOwn_UsedUpAtTheTable_StaysInTheSnapshot()
    {
        var before = Before();
        var after = before with { Items = [.. before.Items.Where(i => i.Id != "wand")] };

        PlayInventoryChanges.Apply(before, after, Before()).Items.Should().Contain(i => i.Id == "wand");
    }
}
