using System.Text.Json;
using System.Text.Json.Nodes;

namespace Starlights.Modules.Characters.Services.Campaigns;

/// <summary>
/// A copy of an encounter to run again (the same ambush on the way back, a second wave): the creatures and how the
/// DM set them up stay; everything that happened in the fight is reset. The copy starts hidden and planned, so
/// players don't see it before the DM reveals it.
/// </summary>
public static partial class EncounterCopy
{
    public const int MaxTitle = 200;

    // what a fight's run leaves behind at the top level; anything else is set-up (shareStats) and is kept
    private static readonly string[] RunState = ["revision", "active", "round", "turn", "history", "timers"];

    // what a creature's part in a run leaves behind (monster-actions.ts MonsterState, encounter.ts Combatant), and
    // what WithParty adds to a player character (never stored, taken out again here to be safe)
    private static readonly string[] CreatureRunState =
        ["initiative", "conditions", "turnNotes", "used", "recharging", "legendarySpent", "health", "tempHp", "deathSaves", "passive"];

    /// <summary>
    /// "Ambush (copy)", or "Ambush (copy 2)", "(copy 3)"… when that title is taken in the campaign (copying the same
    /// encounter twice, or a copy of a copy); shortened to stay within the title limit.
    /// </summary>
    public static string Title(string title, IEnumerable<string>? taken = null)
    {
        var name = title.Trim();
        var n = 1;
        if (CopySuffix().Match(name) is { Success: true } m)
        {
            name = name[..m.Index].TrimEnd();
            n = (m.Groups[1].Success ? int.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture) : 1) + 1;
        }
        var used = new HashSet<string>((taken ?? []).Select(t => t.Trim()), StringComparer.OrdinalIgnoreCase);
        for (; ; n++)
        {
            var suffix = n == 1 ? " (copy)" : $" (copy {n})";
            var candidate = name.Length + suffix.Length <= MaxTitle ? name + suffix : name[..(MaxTitle - suffix.Length)].TrimEnd() + suffix;
            if (!used.Contains(candidate) || n >= 100_000)
            {
                return candidate;
            }
        }
    }

    [System.Text.RegularExpressions.GeneratedRegex(@"\s*\(copy(?: ([1-9][0-9]{0,4}))?\)$")]
    private static partial System.Text.RegularExpressions.Regex CopySuffix();

    /// <summary>The entry's data with its status back to planned (the original may be done or skipped).</summary>
    public static string Data(string data)
    {
        JsonObject copy;
        try
        {
            copy = JsonNode.Parse(string.IsNullOrWhiteSpace(data) ? "{}" : data) as JsonObject ?? [];
        }
        catch (JsonException)
        {
            return "{}";
        }
        if (copy.ContainsKey("status"))
        {
            copy["status"] = "planned";
        }
        return copy.ToJsonString();
    }

    /// <summary>
    /// The fight as it was set up, before anyone acted: not running, round 1, nobody's turn, revision 0, no
    /// initiative rolled, monsters and NPCs at full hit points, no conditions, uses, recharges or legendary actions
    /// spent. Who is in it, their armor class, saves, initiative bonus, links, notes and hidden flags stay.
    /// </summary>
    public static JsonObject Fight(JsonObject fight)
    {
        var copy = (JsonObject)fight.DeepClone();
        foreach (var key in RunState)
        {
            copy.Remove(key);
        }
        copy["revision"] = 0;
        copy["active"] = false;
        copy["round"] = 1;
        copy["turn"] = null;
        foreach (var o in (copy["combatants"] as JsonArray ?? []).OfType<JsonObject>())
        {
            foreach (var key in CreatureRunState)
            {
                o.Remove(key);
            }
            o["initiative"] = null;
            o["conditions"] = new JsonArray();
            if (o["kind"]?.ToString() == "pc")
            {
                // a player character's hit points are their own, never the fight's
                o.Remove("hp");
                o.Remove("maxHp");
                o.Remove("ac");
            }
            else if (o["maxHp"]?.GetValueKind() == JsonValueKind.Number)
            {
                o["hp"] = o["maxHp"]!.DeepClone();
            }
        }
        return copy;
    }
}
