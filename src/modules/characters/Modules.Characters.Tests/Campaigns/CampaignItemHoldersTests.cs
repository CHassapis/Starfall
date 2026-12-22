using AwesomeAssertions;
using Starlights.Modules.Characters.Domain.Campaigns;
using Starlights.Modules.Characters.Domain.Characters;
using Starlights.Modules.Characters.Services.Campaigns;

namespace Starlights.Modules.Characters.Tests.Campaigns;

/// <summary>Who in the party has each of the campaign's magic items.</summary>
[TestClass]
public class CampaignItemHoldersTests
{
    private static readonly Guid CampaignId = Guid.NewGuid();
    private static readonly Guid Rapier = Guid.NewGuid();
    private static readonly Guid Rowan = Guid.NewGuid();
    private static readonly Guid Tam = Guid.NewGuid();

    private static CampaignEntry Item(string title, string data)
    {
        var e = CampaignEntry.Create(CampaignId, CampaignEntry.MagicItem);
        e.Update(title, null, null, true, string.Empty, string.Empty, null, data, 0);
        return e;
    }

    [TestMethod]
    public void FindsBookItemsByElement_AndTheCampaignsOwnItemsByName()
    {
        var rapier = Item("Silver Rapier", $$"""{"elementId":"{{Rapier}}"}""");
        var locket = Item("Old locket", "{}");
        var lost = Item("Lost Blade", "{}");
        var party = new List<(Guid, string, CharacterInventory)>
        {
            (Rowan, "Rowan", new CharacterInventory { Items = [new InventoryItem { Id = "a", Name = "Old Locket", Custom = new CustomItem { Source = "The Test Campaign" } }] }),
            (Tam, "Tam", new CharacterInventory { Items = [new InventoryItem { Id = "b", ElementId = Rapier }, new InventoryItem { Id = "c", ElementId = Rapier, Quantity = 2 }] }),
        };

        var holders = CampaignItemHolders.Find([rapier, locket, lost], "The Test Campaign", party);

        holders.Should().BeEquivalentTo([new ItemHolder(rapier.Id, Tam, "Tam", 3), new ItemHolder(locket.Id, Rowan, "Rowan", 1)]);
        // a homebrew item of the same name from elsewhere is not the campaign's
        CampaignItemHolders.Find([locket], "Another campaign", party).Should().BeEmpty();
    }
}
