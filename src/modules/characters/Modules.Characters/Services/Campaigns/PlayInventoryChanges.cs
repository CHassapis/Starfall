using Starlights.Modules.Characters.Domain.Characters;

namespace Starlights.Modules.Characters.Services.Campaigns;

/// <summary>
/// What happened at the table while the builder is open (the Battle view spends a charge, drinks a potion, pays
/// coins) is kept whatever the builder does, like a trade or a DM's gift: the same change goes into the open builder's
/// snapshot, so discarding the builder's edits doesn't undo it. Only what play changes is carried over: an entry's
/// quantity and charges used, an entry used up or added, and coins (as a difference). Everything else in the
/// snapshot (what the builder had when it opened) stays.
/// </summary>
public static class PlayInventoryChanges
{
    /// <param name="before">The inventory before the play save.</param>
    /// <param name="after">The inventory the play save wrote.</param>
    /// <param name="snapshot">The open builder's inventory snapshot.</param>
    public static CharacterInventory Apply(CharacterInventory before, CharacterInventory after, CharacterInventory snapshot)
    {
        var old = before.Items.ToDictionary(i => i.Id);
        var now = after.Items.ToDictionary(i => i.Id);
        var items = new List<InventoryItem>(snapshot.Items.Count);
        foreach (var kept in snapshot.Items)
        {
            if (old.TryGetValue(kept.Id, out var was) && now.TryGetValue(kept.Id, out var isNow))
            {
                items.Add(kept with
                {
                    Quantity = isNow.Quantity != was.Quantity ? isNow.Quantity : kept.Quantity,
                    ChargesUsed = isNow.ChargesUsed != was.ChargesUsed ? isNow.ChargesUsed : kept.ChargesUsed,
                });
            }
            else if (old.ContainsKey(kept.Id) && !now.ContainsKey(kept.Id) && kept.RegistrationId is null)
            {
                // used up at the table. An entry with rules of its own (a registration the snapshot keeps) stays:
                // the builder's Discard would bring back its rules without it
                continue;
            }
            else
            {
                items.Add(kept);
            }
        }
        var present = items.Select(i => i.Id).ToHashSet();
        // new at the table (a stack split off, something picked up): kept, without a registration of the snapshot's
        items.AddRange(after.Items.Where(i => !old.ContainsKey(i.Id) && !present.Contains(i.Id)).Select(i => i with { RegistrationId = null }));

        var coins = new Dictionary<string, int>(snapshot.Coins);
        foreach (var kind in before.Coins.Keys.Union(after.Coins.Keys))
        {
            var change = after.Coins.GetValueOrDefault(kind) - before.Coins.GetValueOrDefault(kind);
            if (change != 0)
            {
                coins[kind] = Math.Max(0, coins.GetValueOrDefault(kind) + change);
            }
        }
        return snapshot with { Items = items, Coins = coins };
    }
}
