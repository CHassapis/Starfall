using System.Globalization;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using Starlights.Modules.Elements.Services.Mechanics;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>
/// 5etools magic items Aurora lacks (P2-C2), written the way the Aurora content writes its own so the item catalogue,
/// the sheet and the rules engine treat them alike: type, category, rarity, attunement, charges, the weapon or armor
/// it is made from, a weapon's or armor's +N as its enhancement, and the structured fields 5etools records (bonuses to
/// AC, saving throws, spell attacks and DCs, ability scores set, resistances and immunities, speeds). What the text
/// states beyond them goes through the importer's text recogniser, below the structured fields; the rest stays text.
/// Items of chance, vehicles, treasure and mundane gear are not generated; copies of other entries are left out
/// (counted, not guessed).
/// </summary>
internal sealed partial class FiveEToolsContent
{
    private const string CopiedEntry = "copied-entry", NotAMagicItem = "not-a-magic-item";

    private static readonly Dictionary<string, (string Type, string Category)> ItemTypes = new(StringComparer.Ordinal)
    {
        ["M"] = ("Weapon", "Magic Weapons"), ["R"] = ("Weapon", "Magic Weapons"),
        ["LA"] = ("Armor", "Magic Armor"), ["MA"] = ("Armor", "Magic Armor"), ["HA"] = ("Armor", "Magic Armor"), ["S"] = ("Armor", "Magic Armor"),
        ["RG"] = ("Ring", "Rings"), ["RD"] = ("Rod", "Rods"), ["WD"] = ("Wand", "Wands"),
        ["P"] = ("Potion", "Potions"), ["SC"] = ("Scroll", "Scrolls"), ["A"] = ("Ammunition", "Ammunition"), ["AF"] = ("Ammunition", "Ammunition"),
    };

    // not items a character carries as magic: vehicles, mounts, trade goods, treasure
    private static readonly HashSet<string> NotCarried = new(StringComparer.Ordinal) { "VEH", "SHP", "AIR", "SPC", "MNT", "TAH", "TG", "$", "$A", "$C", "$G", "FD" };

    private void MagicItems()
    {
        foreach (var item in Ordered(_json.Load("items.json", "item")))
        {
            var (name, source) = (Name(item), SourceOf(item));
            var rarity = FiveEToolsJson.Str(item, "rarity") ?? "none";
            var typeCode = (FiveEToolsJson.Str(item, "type") ?? string.Empty).Split('|')[0];
            if (name.Length == 0 || Skip(item, "item"))
            {
                continue;
            }
            if (rarity is "none" || NotCarried.Contains(typeCode) || item["vehAc"] is not null)
            {
                Leave("item", item, NotAMagicItem);
                continue;
            }
            if (item["_copy"] is not null)
            {
                Leave("item", item, CopiedEntry);
                continue;
            }
            if (AuroraHas("item", item))
            {
                continue;
            }
            if (_aurora.HasGear(name, SourceName(source)))
            {
                Leave("item", item, AuroraHasIt);
                continue;
            }
            var modern = IsModern(item);
            var element = NewElement("magic items", name, "Magic Item", source, IdOf("MAGIC_ITEM", source, name), modern, Description(item["entries"]));
            var (type, category) = FiveEToolsJson.Bool(item, "staff") ? ("Staff", "Staffs")
                : ItemTypes.TryGetValue(typeCode, out var known) ? known
                : ("Wondrous Item", "Wondrous Items");
            var setters = new XElement("setters",
                new XElement("set", new XAttribute("name", "category"), category),
                new XElement("set", new XAttribute("name", "type"), type),
                new XElement("set", new XAttribute("name", "rarity"), CultureInfo.InvariantCulture.TextInfo.ToTitleCase(rarity)));
            var attune = item["reqAttune"];
            if (attune is JsonValue v && (v.TryGetValue<bool>(out var b) ? b : v.TryGetValue<string>(out var by) && by.Length > 0))
            {
                setters.Add(new XElement("set", new XAttribute("name", "attunement"),
                    v.TryGetValue<string>(out var who) && who.Length > 0 ? new XAttribute("addition", who) : null, "true"));
            }
            if (item["charges"] is JsonValue c && c.TryGetValue<int>(out var charges) && charges > 0)
            {
                setters.Add(new XElement("set", new XAttribute("name", "charges"), charges));
            }
            if (FiveEToolsJson.Bool(item, "curse"))
            {
                setters.Add(new XElement("set", new XAttribute("name", "cursed"), "true"));
            }
            if (item["weight"] is JsonValue w && w.TryGetValue<double>(out var lb) && lb > 0)
            {
                var pounds = lb.ToString(CultureInfo.InvariantCulture);
                setters.Add(new XElement("set", new XAttribute("name", "weight"), new XAttribute("lb", pounds), $"{pounds} lb."));
            }
            // the weapon or armor it is made from, by name as Aurora writes "Quarterstaff"; a shield by its group
            var baseName = FiveEToolsJson.Str(item, "baseItem")?.Split('|')[0];
            if (typeCode == "S")
            {
                setters.Add(new XElement("set", new XAttribute("name", "armor"), "ID_INTERNAL_ARMOR_GROUP_SHIELD"));
            }
            else if (baseName is { Length: > 0 } && type is "Weapon" or "Armor" or "Staff")
            {
                setters.Add(new XElement("set", new XAttribute("name", type == "Armor" ? "armor" : "weapon"), CultureInfo.InvariantCulture.TextInfo.ToTitleCase(baseName)));
            }
            var rules = new XElement("rules");
            int? Bonus(string key) => FiveEToolsJson.Str(item, key) is { } text && int.TryParse(text.Replace("+", string.Empty), NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) ? n : null;
            if (Bonus("bonusWeapon") is { } weaponBonus && type is "Weapon" or "Staff" or "Ammunition")
            {
                setters.Add(new XElement("set", new XAttribute("name", "enhancement"), weaponBonus));
            }
            if (Bonus("bonusAc") is { } acBonus)
            {
                if (type == "Armor")
                {
                    setters.Add(new XElement("set", new XAttribute("name", "enhancement"), acBonus));
                }
                else
                {
                    rules.Add(ItemStat("ac:misc", acBonus));
                }
            }
            if (Bonus("bonusSavingThrow") is { } saves)
            {
                rules.Add(ItemAbilities.Select(a => ItemStat($"{a.ToLowerInvariant()}:save:misc", saves)));
            }
            if (Bonus("bonusSpellAttack") is { } spellAttack)
            {
                rules.Add(ItemStat("spellcasting:attack", spellAttack));
            }
            if (Bonus("bonusSpellSaveDc") is { } spellDc)
            {
                rules.Add(ItemStat("spellcasting:dc", spellDc));
            }
            if (item["ability"] is JsonObject ability)
            {
                // {"static": {"str": 21}}: the score becomes 21; {"con": 2}: the score goes up by 2
                foreach (var (key, value) in (ability["static"] as JsonObject ?? []).Concat(ability.Where(p => p.Key.Length == 3)))
                {
                    if (AbilityNames.TryGetValue(key, out var full) && value is JsonValue n && n.TryGetValue<int>(out var number))
                    {
                        rules.Add(ability["static"] is JsonObject s && s.ContainsKey(key) ? ItemStat($"{full}:score:set", number, "base") : ItemStat(full, number));
                    }
                }
            }
            foreach (var (field, condition) in new[] { ("resist", "RESISTANCE"), ("immune", "IMMUNITY"), ("vulnerable", "VULNERABILITY") })
            {
                foreach (var damage in (item[field] as JsonArray ?? []).OfType<JsonValue>().Select(d => d.TryGetValue<string>(out var s) ? s : null).OfType<string>().Where(DamageNames.Contains))
                {
                    rules.Add(new XElement("grant", new XAttribute("type", "Condition"), new XAttribute("id", $"ID_INTERNAL_CONDITION_DAMAGE_{condition}_{damage.ToUpperInvariant()}")));
                }
            }
            if (item["modifySpeed"] is JsonObject speed)
            {
                foreach (var (mode, to) in speed["equal"] as JsonObject ?? [])
                {
                    if (to?.ToString() == "walk" && mode is "fly" or "swim" or "climb" or "burrow")
                    {
                        rules.Add(ItemStat($"speed:{mode}", "innate speed", "base"));
                    }
                }
                foreach (var (mode, feet) in speed["static"] as JsonObject ?? [])
                {
                    if (feet is JsonValue f && f.TryGetValue<int>(out var ft) && mode is "fly" or "swim" or "climb" or "burrow")
                    {
                        rules.Add(ItemStat($"speed:{mode}", ft, "base"));
                    }
                }
                if ((speed["bonus"] as JsonObject)?["walk"] is JsonValue walk && walk.TryGetValue<int>(out var faster))
                {
                    rules.Add(ItemStat("speed:misc", faster));
                }
            }
            element.AddFirst(setters);
            if (rules.HasElements)
            {
                element.Add(rules);
            }
            element.Add(Sheet(element.Element("description")!));
            // what the text states beyond the structured fields, the importer's way (always-on effects only)
            TextMechanics.ApplyTo(element);
        }
    }

    private static readonly HashSet<string> DamageNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder",
    };

    private static readonly string[] ItemAbilities = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"];

    private static readonly Dictionary<string, string> AbilityNames = new(StringComparer.Ordinal)
    {
        ["str"] = "strength", ["dex"] = "dexterity", ["con"] = "constitution", ["int"] = "intelligence", ["wis"] = "wisdom", ["cha"] = "charisma",
    };

    private static XElement ItemStat(string name, object value, string? bonus = null) =>
        new("stat", new XAttribute("name", name), new XAttribute("value", value), bonus is null ? null : new XAttribute("bonus", bonus));
}
