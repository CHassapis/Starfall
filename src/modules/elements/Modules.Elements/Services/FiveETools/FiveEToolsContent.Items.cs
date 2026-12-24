using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Starlights.Modules.Elements.Integration;
using Starlights.Modules.Elements.Services.Mechanics;

namespace Starlights.Modules.Elements.Services.FiveETools;

/// <summary>
/// 5etools magic items Aurora lacks (P2-C2), written the way the Aurora content writes its own so the item catalogue,
/// the sheet and the rules engine treat them alike: type, category, rarity, attunement, charges, the weapon or armor
/// it is made from (or its own figures), a weapon's or armor's +N as its enhancement, and the structured fields 5etools
/// records (bonuses to AC, saving throws, spell attacks and DCs, ability scores set, resistances and immunities, speeds).
/// A field no rule here can say is reported. What the text states beyond them goes through the importer's text recogniser,
/// below the structured fields; the rest stays text. Items of chance, vehicles, treasure and mundane gear are not
/// generated; the magic versions of any weapon or armor ("Gambler's Blade") are counted, not made.
/// </summary>
internal sealed partial class FiveEToolsContent
{
    private const string CopiedEntry = "copied-entry", NotAMagicItem = "not-a-magic-item", GenericVariant = "generic-variant";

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
        var items = Ordered(_json.Load("items.json", "item")).ToList();
        foreach (var item in items)
        {
            if (Name(item).Length == 0 || Skip(item, "item"))
            {
                continue;
            }
            if (Rarity(item) is "none" || NotCarried.Contains(TypeCode(item)) || item["vehAc"] is not null)
            {
                Leave("item", item, NotAMagicItem);
            }
            else if (item["_copy"] is not null)
            {
                Leave("item", item, CopiedEntry);
            }
            else if (!AuroraHas("item", item, IdOf("MAGIC_ITEM", SourceOf(item), Name(item))))
            {
                MagicItem(item, items);
            }
        }
        // "+1 Weapon", "Gambler's Blade": made from any weapon or armor, their fields under what those inherit
        foreach (var variant in Ordered(_json.Load("magicvariants.json", "magicvariant")))
        {
            if (variant["inherits"] is JsonObject inherits && !Skip(variant, "item variant") && !Skip(inherits, "item variant"))
            {
                var entry = new JsonObject { ["name"] = Name(variant), ["source"] = SourceOf(inherits) };
                if (!AuroraHas("item", entry, IdOf("MAGIC_ITEM", SourceOf(inherits), Name(variant))))
                {
                    Leave("item variant", entry, GenericVariant);
                }
            }
        }
    }

    private static string Rarity(JsonObject item) => FiveEToolsJson.Str(item, "rarity") ?? "none";

    private static string TypeCode(JsonObject item) => Code(FiveEToolsJson.Str(item, "type"));

    // "M|XPHB" is the code M, as the 2024 book has it
    private static string Code(string? reference) => (reference ?? string.Empty).Split('|')[0];

    private void MagicItem(JsonObject item, List<JsonObject> items)
    {
        var (name, source, typeCode) = (Name(item), SourceOf(item), TypeCode(item));
        var id = IdOf("MAGIC_ITEM", source, name);
        var (type, category) = FiveEToolsJson.Bool(item, "staff") ? ("Staff", "Staffs")
            : ItemTypes.TryGetValue(typeCode, out var known) ? known
            : ("Wondrous Item", "Wondrous Items");
        var element = NewElement("magic items", name, "Magic Item", source, id, IsModern(item), Description(WithSharedTexts(item["entries"], item, id)));
        var rules = RulesOf(element);
        var setters = new XElement("setters", Set("category", category), Set("type", type), Set("rarity", CultureInfo.InvariantCulture.TextInfo.ToTitleCase(Rarity(item))));
        element.AddFirst(setters);

        // "by a Paladin" says who may; "optional" is no need to attune: the text says what attuning adds
        if (item["reqAttune"] is JsonValue attune && (attune.TryGetValue<string>(out var by) ? by.Length > 0 && by != "optional" : attune.TryGetValue<bool>(out var needed) && needed))
        {
            setters.Add(Set("attunement", "true", by is null ? null : new XAttribute("addition", by)));
        }
        if (FiveEToolsJson.Int(item, "charges") is > 0 and var charges)
        {
            setters.Add(Set("charges", charges));
        }
        if (FiveEToolsJson.Bool(item, "curse"))
        {
            setters.Add(Set("cursed", "true"));
        }
        if (item["weight"] is JsonValue w && w.TryGetValue<double>(out var lb) && lb > 0)
        {
            var pounds = lb.ToString(CultureInfo.InvariantCulture);
            setters.Add(Set("weight", $"{pounds} lb.", new XAttribute("lb", pounds)));
        }
        // the data has prices in copper pieces
        if (FiveEToolsJson.Int(item, "value") is > 0 and var copper)
        {
            var (price, coin) = copper % 100 == 0 ? (copper / 100, "gp") : copper % 10 == 0 ? (copper / 10, "sp") : (copper, "cp");
            setters.Add(Set("cost", price, new XAttribute("currency", coin)));
        }

        // the weapon or armor it is made from, by the name Aurora has for it; a shield by its group
        var made = FiveEToolsJson.Str(item, "baseItem") is { Length: > 0 } baseItem ? baseItem : null;
        var plain = made is null ? null : PlainItem(made);
        if (typeCode == "S")
        {
            setters.Add(Set("armor", "ID_INTERNAL_ARMOR_GROUP_SHIELD"));
        }
        else if (type is "Weapon" or "Staff")
        {
            if (made is not null)
            {
                setters.Add(Set("weapon", PlainName("Weapon", made, rules, name)));
            }
            WeaponFigures(element, setters, rules, item, plain, name);
        }
        else if (type == "Armor")
        {
            if (made is not null)
            {
                setters.Add(Set("armor", PlainName("Armor", made, rules, name)));
            }
            ArmorFigures(setters, rules, item, plain, name);
        }
        else if (item["dmg1"] is { } damage)
        {
            NotMade(rules, name, "the damage of an item that is no weapon", damage);
        }

        Bonuses(setters, rules, item, type, typeCode, name);
        var withheld = !DamageConditionsOf(element, rules, item, items, name);

        Tidy(element);
        element.Add(Sheet(element.Element("description")!));
        // what the text states beyond the structured fields, the importer's way (always-on effects only); not where the
        // data's own field turned out to hold only at times, which the recogniser would not see either
        if (!withheld)
        {
            TextMechanics.ApplyTo(element);
        }
    }

    private static XElement Set(string name, object value, XAttribute? attribute = null) => new("set", new XAttribute("name", name), attribute, value);

    // ---- its text ----

    /// <summary>
    /// "{#itemEntry Ring of Resistance|XDMG}" stands for a text several items share, with "{{item.resist}}" in it for what
    /// differs: here it is, filled in from the item's own fields.
    /// </summary>
    private JsonNode? WithSharedTexts(JsonNode? entries, JsonObject item, string id) => entries is not JsonArray list ? entries : new JsonArray([.. list.SelectMany(entry =>
    {
        if (entry is not JsonValue || SharedText().Match(entry.ToString()) is not { Success: true } reference)
        {
            return [entry?.DeepClone()];
        }
        _sharedTexts ??= (_json.LoadObject("items-base.json")?["itemEntry"] as JsonArray ?? []).OfType<JsonObject>().ToLookup(t => $"{Name(t)}|{SourceOf(t)}", StringComparer.OrdinalIgnoreCase);
        var (name, source) = (reference.Groups[1].Value, reference.Groups[2].Success ? reference.Groups[2].Value : "DMG");
        if (_sharedTexts[$"{name}|{source}"].FirstOrDefault()?["entriesTemplate"] is not JsonArray template)
        {
            Report(ImportDiagnosticCode.GrantUnresolved, $"{Name(item)} uses the text of \"{name}\", which is not in the 5etools data; it was left out.", id, Name(item), name);
            return [];
        }
        return template.Select(text => Filled(text, item, id));
    })]);

    private ILookup<string, JsonObject>? _sharedTexts;

    private JsonNode? Filled(JsonNode? text, JsonObject item, string id) => text switch
    {
        JsonObject entry => new JsonObject(entry.Select(p => KeyValuePair.Create(p.Key, Filled(p.Value, item, id)))),
        JsonArray list => new JsonArray([.. list.Select(t => Filled(t, item, id))]),
        JsonValue value when value.TryGetValue<string>(out var words) => JsonValue.Create(ItemField().Replace(words, field =>
        {
            var given = Each(item[field.Groups[1].Value]).Select(v => v?.ToString()).OfType<string>().ToList();
            if (given.Count == 0)
            {
                Report(ImportDiagnosticCode.GrantUnresolved, $"The text of {Name(item)} names its {field.Groups[1].Value}, which the 5etools data does not give.", id, Name(item), field.Value);
            }
            return JoinWords(given, "and");
        })),
        _ => text?.DeepClone(),
    };

    [GeneratedRegex(@"^\{#itemEntry ([^|}]+)(?:\|([^}]+))?\}$")]
    private static partial Regex SharedText();

    // "{{item.detail1}}", "{{getFullImmRes item.resist}}"
    [GeneratedRegex(@"\{\{\s*(?:\w+\s+)?item\.(\w+)\s*\}\}")]
    private static partial Regex ItemField();

    // ---- what it is made from, and its own figures ----

    private ILookup<string, JsonObject>? _plainItems;

    /// <summary>The plain weapon or armor "longsword|xphb" names.</summary>
    private JsonObject? PlainItem(string reference)
    {
        _plainItems ??= _json.Load("items-base.json", "baseitem").ToLookup(i => $"{Name(i)}|{SourceOf(i)}", StringComparer.OrdinalIgnoreCase);
        var parts = reference.Split('|');
        return _plainItems[$"{parts[0]}|{(parts.ElementAtOrDefault(1) is { Length: > 0 } source ? source : "DMG")}"].FirstOrDefault();
    }

    /// <summary>Aurora's name for the plain weapon or armor: 5etools' "Plate Armor" is its "Plate", which the app looks the figures up by.</summary>
    private string PlainName(string type, string reference, XElement rules, string owner)
    {
        var name = Code(reference);
        var known = new[] { name, name.EndsWith(" armor", StringComparison.OrdinalIgnoreCase) ? name[..^" armor".Length] : name }
            .Select(n => _aurora.Find(type, n).FirstOrDefault()?.Name).OfType<string>().FirstOrDefault();
        if (known is null)
        {
            NotFound(rules, owner, $"the {type.ToLowerInvariant()} it is made from", Title(name));
        }
        return known ?? CultureInfo.InvariantCulture.TextInfo.ToTitleCase(name);
    }

    private static readonly Dictionary<string, string> DamageCodes = new(StringComparer.Ordinal)
    {
        ["A"] = "acid", ["B"] = "bludgeoning", ["C"] = "cold", ["F"] = "fire", ["O"] = "force", ["L"] = "lightning", ["N"] = "necrotic",
        ["P"] = "piercing", ["I"] = "poison", ["Y"] = "psychic", ["R"] = "radiant", ["S"] = "slashing", ["T"] = "thunder",
    };

    private static readonly Dictionary<string, string> WeaponProperties = new(StringComparer.Ordinal)
    {
        ["2H"] = "TWOHANDED", ["A"] = "AMMUNITION", ["F"] = "FINESSE", ["H"] = "HEAVY", ["L"] = "LIGHT", ["LD"] = "LOADING", ["R"] = "REACH", ["T"] = "THROWN", ["V"] = "VERSATILE",
    };

    /// <summary>What a weapon does, as the data has it for a magic one and for the plain one it is made from.</summary>
    private sealed record Weapon(string Damage, string? DamageType, string? Versatile, string? Range, string Properties, string Masteries)
    {
        public static Weapon? Of(JsonObject? item) => FiveEToolsJson.Str(item, "dmg1") is not { } damage ? null
            : new(damage, DamageCodes.GetValueOrDefault(FiveEToolsJson.Str(item, "dmgType") ?? string.Empty), FiveEToolsJson.Str(item, "dmg2"), FiveEToolsJson.Str(item, "range"),
                Codes(item!["property"], WeaponProperties.ContainsKey), Codes(item["mastery"], _ => true));

        private static string Codes(JsonNode? list, Func<string, bool> known) => string.Join(' ', Each(list).Select(c => Code(c?.ToString())).Where(known).Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// The figures of a weapon made from no plain one, or that differ from the plain one's (a javelin that flies farther, a
    /// longsword that is light): damage, range, properties and mastery, written as Aurora writes a weapon's.
    /// </summary>
    private void WeaponFigures(XElement element, XElement setters, XElement rules, JsonObject item, JsonObject? plain, string name)
    {
        var (own, usual) = (Weapon.Of(item), Weapon.Of(plain));
        if (own is null)
        {
            return;
        }
        var supports = new List<string>();
        if (usual is null)
        {
            if (FiveEToolsJson.Str(item, "weaponCategory") is not { } category)
            {
                NotMade(rules, name, "its damage, as the data does not say whether it is a simple or a martial weapon", item["dmg1"]);
                return;
            }
            supports.Add($"ID_INTERNAL_WEAPON_CATEGORY_{category.ToUpperInvariant()}_{(TypeCode(item) == "R" ? "RANGED" : "MELEE")}");
        }
        supports.AddRange(own.Properties.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(p => $"ID_INTERNAL_WEAPON_PROPERTY_{WeaponProperties[p]}"));
        // one mastery counts, its plain weapon's; a second one ("you can use both") is the player's to use
        var masteries = own.Masteries.Split(' ', StringSplitOptions.RemoveEmptyEntries).Except(usual?.Masteries.Split(' ') ?? []).ToList();
        if (usual is null && masteries is [var mastery] && $"ID_WOTC_PHB24_WEAPON_PROPERTY_{mastery.ToUpperInvariant()}" is var masteryId && _aurora.Exists(masteryId))
        {
            supports.Add(masteryId);
        }
        else if (masteries.Count > 0)
        {
            NotMade(rules, name, "a weapon mastery besides its weapon's own", item["mastery"]);
        }
        if (usual is not null && own with { Masteries = usual.Masteries } == usual)
        {
            return;
        }
        setters.Add(Set("damage", own.Damage, own.DamageType is null ? null : new XAttribute("type", own.DamageType)));
        if (own.Versatile is not null)
        {
            setters.Add(Set("versatile", own.Versatile));
        }
        if (own.Range is not null)
        {
            setters.Add(Set("range", own.Range));
        }
        if (supports.Count > 0)
        {
            element.AddFirst(new XElement("supports", string.Join(", ", supports)));
        }
    }

    /// <summary>The armor class of armor made from no plain suit, as Aurora writes a suit's.</summary>
    private void ArmorFigures(XElement setters, XElement rules, JsonObject item, JsonObject? plain, string name)
    {
        if (FiveEToolsJson.Int(item, "ac") is not { } armorClass || armorClass == FiveEToolsJson.Int(plain, "ac"))
        {
            return;
        }
        if (FiveEToolsJson.Str(item, "baseItem") is { Length: > 0 })
        {
            NotMade(rules, name, "an armor class other than its armor's own", item["ac"]);
            return;
        }
        setters.Add(Set("armor", TypeCode(item) switch { "LA" => "Light", "MA" => "Medium", _ => "Heavy" }), Set("armorClass", armorClass));
        if (FiveEToolsJson.Str(item, "strength") is { Length: > 0 } strength)
        {
            setters.Add(Set("strength", strength));
        }
        if (FiveEToolsJson.Bool(item, "stealth"))
        {
            setters.Add(Set("stealth", "Disadvantage"));
        }
    }

    // ---- what it gives ----

    // what the data records of an item and no rule here can say; its text does
    private static readonly (string Field, string What)[] ItemFieldsWithoutARule =
    [
        ("bonusWeaponAttack", "a bonus to attack rolls alone"), ("bonusWeaponDamage", "a bonus to the damage rolls of some weapons"), ("bonusWeaponCritDamage", "a bonus to the damage of critical hits"),
        ("bonusSpellDamage", "a bonus to the damage of spells"), ("bonusAbilityCheck", "a bonus to ability checks"), ("bonusProficiencyBonus", "a bonus to the proficiency bonus"),
        ("bonusSavingThrowConcentration", "a bonus to saving throws to keep concentration"), ("critThreshold", "critical hits on lower rolls"),
        ("grantsProficiency", "a proficiency"), ("grantsLanguage", "a language"),
    ];

    private void Bonuses(XElement setters, XElement rules, JsonObject item, string type, string typeCode, string name)
    {
        int? Bonus(string key) => int.TryParse(FiveEToolsJson.Str(item, key), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var n) ? n : null;
        if (Bonus("bonusWeapon") is { } weapon)
        {
            if (type is "Weapon" or "Staff" or "Ammunition")
            {
                setters.Add(Set("enhancement", weapon));
            }
            else
            {
                NotMade(rules, name, "a bonus to attack and damage rolls of an item that is no weapon", item["bonusWeapon"]);
            }
        }
        if (Bonus("bonusAc") is { } ac)
        {
            // magic armor's +N is its enhancement: its armor class counts it as Aurora's "Armor, +1" and "Shield, +1" do
            if (type == "Armor")
            {
                setters.Add(Set("enhancement", ac));
            }
            rules.Add(type != "Armor" ? ItemStat("ac:misc", ac) : ItemStat(typeCode == "S" ? "ac:shield" : "ac:armored:enhancement", ac, "enhancement"));
        }
        if (Bonus("bonusSavingThrow") is { } saves)
        {
            rules.Add(AbilityNames.Values.Select(a => ItemStat($"{a}:save:misc", saves)));
        }
        if (Bonus("bonusSpellAttack") is { } spellAttack)
        {
            rules.Add(ItemStat("spellcasting:attack", spellAttack));
        }
        if (Bonus("bonusSpellSaveDc") is { } spellDc)
        {
            rules.Add(ItemStat("spellcasting:dc", spellDc));
        }
        foreach (var (field, what) in ItemFieldsWithoutARule.Where(f => item[f.Field] is not null))
        {
            NotMade(rules, name, what, item[field]);
        }

        // {"static": {"str": 21}}: the score becomes 21; {"con": 2}: the score goes up by 2
        foreach (var (key, value) in item["ability"] as JsonObject ?? [])
        {
            foreach (var (ability, score) in key == "static" ? value as JsonObject ?? [] : (IEnumerable<KeyValuePair<string, JsonNode?>>)[KeyValuePair.Create(key, value)])
            {
                if (AbilityNames.TryGetValue(ability, out var full) && score is JsonValue v && v.TryGetValue<int>(out var number))
                {
                    rules.Add(key == "static" ? ItemStat($"{full}:score:set", number, "base") : ItemStat(full, number));
                }
                else
                {
                    NotMade(rules, name, "a change of an ability score that depends on a choice", score);
                }
            }
        }

        // {"equal": {"swim": "walk"}}, {"static": {"fly": 30}}, {"bonus": {"walk": 10}}
        foreach (var (key, value) in item["modifySpeed"] as JsonObject ?? [])
        {
            foreach (var (mode, feet) in value as JsonObject ?? [])
            {
                var other = mode is "fly" or "swim" or "climb" or "burrow";
                var number = feet is JsonValue f && f.TryGetValue<int>(out var n) ? n : (int?)null;
                var stat = key switch
                {
                    "equal" when other && feet?.ToString() == "walk" => ItemStat($"speed:{mode}", "innate speed", "base"),
                    "static" when other && number is not null => ItemStat($"speed:{mode}", number, "base"),
                    "bonus" when mode == "walk" && number is not null => ItemStat("speed:misc", number),
                    _ => null,
                };
                rules.Add(stat);
                if (stat is null)
                {
                    NotMade(rules, name, $"a change of its wearer's speed ({key} {mode})", feet);
                }
            }
        }
    }

    /// <summary>
    /// The damage it resists, is immune or vulnerable to, but only what holds all the time. The data lists everything an item
    /// can give, to search by; the text says that some of it lasts for a minute, or comes with one form of the item (its
    /// forms are entries of their own, "Staff (Dark)" and "Staff (Light)"). False when something was held back for that.
    /// </summary>
    private bool DamageConditionsOf(XElement element, XElement rules, JsonObject item, List<JsonObject> items, string name)
    {
        var key = $"{name}|{SourceOf(item)}";
        var forms = items.Where(i => string.Equals(FiveEToolsJson.Str(i, "_copiedFrom"), key, StringComparison.OrdinalIgnoreCase) && Name(i).StartsWith($"{name} (", StringComparison.Ordinal)).ToList();
        var sentences = SentenceEnd().Split(TextMechanics.DescriptionOf(element));
        var always = new JsonObject { ["conditionImmune"] = item["conditionImmune"]?.DeepClone() };
        var all = true;
        foreach (var (field, word) in new[] { ("resist", "resist"), ("immune", "immun"), ("vulnerable", "vulnerab") })
        {
            var given = Each(item[field]).ToList();
            var kept = given.Where(d => (forms.Count < 2 || forms.All(f => Each(f[field]).Any(x => JsonNode.DeepEquals(x, d)))) && !ForATime(word, d)).ToList();
            if (kept.Count < given.Count)
            {
                NotMade(rules, name, $"a damage {(word == "resist" ? "resistance" : word == "immun" ? "immunity" : "vulnerability")} it does not give all the time", item[field]);
                all = false;
            }
            always[field] = new JsonArray([.. kept.Select(d => d?.DeepClone())]);
        }
        DamageConditions(rules, always, name);
        return all;

        // every sentence that speaks of it says for how long
        bool ForATime(string word, JsonNode? damage) => sentences.Where(s => s.Contains(word, StringComparison.OrdinalIgnoreCase) && damage is JsonValue && s.Contains(damage.ToString(), StringComparison.OrdinalIgnoreCase)).ToList()
            is { Count: > 0 } said && said.All(Lasting().IsMatch);
    }

    [GeneratedRegex(@"(?<=[.!?])\s+")]
    private static partial Regex SentenceEnd();

    [GeneratedRegex(@"\bfor (?:that|the|its) duration\b|\bfor (?:\d+|one|an?) (?:round|minute|hour|day)s?\b|\buntil\b", RegexOptions.IgnoreCase)]
    private static partial Regex Lasting();

    private static readonly HashSet<string> DamageNames = new(DamageCodes.Values, StringComparer.OrdinalIgnoreCase);

    private static readonly Dictionary<string, string> AbilityNames = FiveEToolsText.Abilities.ToDictionary(a => a, a => FiveEToolsText.AbilityName(a).ToLowerInvariant(), StringComparer.Ordinal);

    private static XElement ItemStat(string name, object value, string? bonus = null) =>
        new("stat", new XAttribute("name", name), new XAttribute("value", value), bonus is null ? null : new XAttribute("bonus", bonus));
}
