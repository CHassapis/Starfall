using System.Xml.Linq;

namespace Starlights.Modules.Elements.Services.BuiltIn;

/// <summary>
/// Starlights' own content, written as Aurora elements so the same importer handles it (deterministic ids,
/// update-safe): the generic extras the Aurora app offers but Aurora Legacy's data does not have (an additional feat,
/// language, proficiency or spell), filed like Aurora's own "Additional Feature" items so the extras flow lists them
/// with those.
/// </summary>
public static class BuiltInContent
{
    /// <summary>Folder name the built-in elements are filed under (their "file"); its import index is "starlights".</summary>
    public const string Prefix = "starlights/";

    public const string Source = "Starlights";

    private static readonly (string Id, string Name, string Type, string? Supports, string Description)[] Extras =
    [
        ("FEAT", "Additional Feat", "Feat", null, "Choose a feat you meet the prerequisites for."),
        ("LANGUAGE", "Additional Language", "Language", null, "You learn a language of your choice."),
        ("PROFICIENCY", "Additional Proficiency", "Proficiency", "Skill||Tool||Weapon||Armor", "You gain proficiency with a skill, tool, weapon or armor of your choice."),
        ("SPELL", "Additional Spell", "Spell", null, "You learn a spell of your choice (your DM decides how you can cast it)."),
        ("WIZARD_SPELL", "Additional Wizard Spell", "Spell", "Wizard", "You learn a wizard spell of your choice, for example one copied into your spellbook."),
    ];

    private static readonly string[] DamageTypes =
        ["Acid", "Bludgeoning", "Cold", "Fire", "Force", "Lightning", "Necrotic", "Piercing", "Poison", "Psychic", "Radiant", "Slashing", "Thunder"];

    /// <summary>
    /// The damage resistances, immunities and vulnerabilities the Aurora app has built in and Aurora Legacy's content
    /// grants by id (ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_FIRE) or offers as a choice (Dragonscarred's resistance),
    /// as elements, so those grants and choices resolve. Aurora's one misspelt id ("VULNERAILITY") is among them.
    /// </summary>
    public static XDocument ConditionsDocument()
    {
        var kinds = new[] { ("RESISTANCE", "Resistance", "resistance to"), ("IMMUNITY", "Immunity", "immunity to"), ("VULNERABILITY", "Vulnerability", "vulnerability to") };
        var elements = kinds.SelectMany(k => DamageTypes.Select(d => (Id: $"ID_INTERNAL_CONDITION_DAMAGE_{k.Item1}_{d.ToUpperInvariant()}", Kind: k.Item2, Text: k.Item3, Damage: d)))
            .Append((Id: "ID_INTERNAL_CONDITION_DAMAGE_VULNERAILITY_BLUDGEONING", Kind: "Vulnerability", Text: "vulnerability to", Damage: "Bludgeoning"));
        return new(new XElement("elements",
            elements.Select(c => new XElement("element",
                new XAttribute("name", $"Damage {c.Kind} ({c.Damage})"),
                new XAttribute("type", "Condition"),
                new XAttribute("source", "Internal"),
                new XAttribute("id", c.Id),
                new XElement("supports", $"Damage {c.Kind}"),
                new XElement("description", new XElement("p", $"You have {c.Text} {c.Damage.ToLowerInvariant()} damage.")),
                new XElement("sheet", new XAttribute("display", "false"))))));
    }

    /// <summary>The classes that cast with Charisma, by the statistic names of their spellcasting ("bard:spellcasting:attack").</summary>
    private static readonly string[] CharismaCasters = ["bard", "paladin", "sorcerer", "warlock"];

    /// <summary>
    /// Corrections to upstream content, as Aurora appends: harmless once upstream fixes them.
    /// <list type="bullet">
    /// <item>Greater Mark of Hospitality (Eberron: Forge of the Artificer) asks for "Inpsired Hospitality Ability" while
    /// its options say "Inspired".</item>
    /// <item>Item bonuses written only in the item's text: Shield of the Cavalier (Dungeon Master's Guide 2024) gives
    /// +2 AC on top of the Shield's own, written as Shield (+2) writes it; Jester's Mask (The Book of Many Things) gives
    /// +3 to the spell attack rolls and save DCs of spells cast with Charisma, as the class statistics the server and
    /// the sheet read (Rod of the Pact Keeper's pattern). An append applies once; one that upstream also adds again
    /// is not repeated.</item>
    /// <item>More always-on bonuses written only in text (<see cref="TextOnlyBonuses"/>, <see cref="TextOnlyResistances"/>).</item>
    /// </list>
    /// </summary>
    public static XDocument FixesDocument() =>
        new(new XElement("elements",
            new[] { "INTELLIGENCE", "WISDOM", "CHARISMA" }.Select(ability => new XElement("append",
                new XAttribute("id", $"ID_WOTC_EFOTA_FEAT_GREATER_MARK_OF_HOSPITALITY_INSPIRED_HOSPITALITY_{ability}"),
                new XElement("supports", "Inpsired Hospitality Ability"))),
            new XElement("append",
                new XAttribute("id", "ID_WOTC_DMG24_MAGIC_ITEM_SHIELD_OF_THE_CAVALIER"),
                new XElement("rules", Stat("ac:shield", 2, bonus: "enhancement"))),
            new XElement("append",
                new XAttribute("id", "ID_WOTC_BOMT_MAGIC_ITEM_JESTERS_MASK"),
                new XElement("rules", CharismaCasters.SelectMany(c => new[] { Stat($"{c}:spellcasting:attack", 3), Stat($"{c}:spellcasting:dc", 3) }))),
            TextOnlyBonuses.Select(f => new XElement("append",
                new XAttribute("id", f.Id),
                f.Enhancement is { } n ? new XElement("setters", new XElement("set", new XAttribute("name", "enhancement"), n)) : null,
                f.Stats.Length > 0 ? new XElement("rules", f.Stats.Select(x => Stat(x.Name, x.Value))) : null)),
            // True-Ice Shards' dagger: "a +3 bonus to your AC, as long as it is used as your offhand weapon" (both halves
            // of the pair are named True-Ice Shards; a dagger picked as the base names it Dagger)
            new XElement("append",
                new XAttribute("id", "ID_WOTC_COA_MAGIC_ITEM_TRUE_ICE_SHARDS_DAGGER"),
                new XElement("rules", new XElement("stat", new XAttribute("name", "ac:misc"), new XAttribute("value", 3),
                    new XAttribute("equipped", "[secondary:dagger]||[secondary:true-ice shards]")))),
            TextOnlyResistances.Select(f => new XElement("append",
                new XAttribute("id", f.Id),
                new XElement("rules", new XElement("grant",
                    new XAttribute("type", "Condition"),
                    new XAttribute("id", $"ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_{f.Damage.ToUpperInvariant()}"))))),
            // Shadow Arts (Player's Handbook 2024, Warrior of Shadow): "You can expend 1 Focus Point to cast the Darkness
            // spell"; the content grants only Minor Illusion and darkvision, so the spell never reached the character
            new XElement("append",
                new XAttribute("id", "ID_WOTC_PHB24_ARCHETYPE_FEATURE_MONK_SHADOW_SHADOW_ARTS"),
                new XElement("rules", new XElement("grant",
                    new XAttribute("type", "Spell"),
                    new XAttribute("id", "ID_WOTC_PHB24_SPELL_DARKNESS")))),
            // Power of Shadow (Ravenloft: The Horrors Within, Shadow Sorcery): "You have Darkvision with a range of 120 feet"
            new XElement("append",
                new XAttribute("id", "ID_WOTC_RHW_ARCHETYPE_SORCERER_SHADOW_SORCERY_POWER_OF_SHADOW"),
                new XElement("rules", new XElement("grant",
                    new XAttribute("type", "Vision"),
                    new XAttribute("id", "ID_VISION_SUPERIORDARKVISION"))))));

    /// <summary>
    /// Damage resistance an item gives while held or worn, written only in its 2014 text; the 2024 versions of the same
    /// items (and Ring of Fire Resistance) grant the condition, as these appends do.
    /// </summary>
    private static readonly (string Id, string Damage)[] TextOnlyResistances =
    [
        ("ID_WOTC_DMG_MAGIC_ITEM_FROST_BRAND", "Fire"),
        ("ID_WOTC_DMG_MAGIC_ITEM_STAFF_OF_FIRE", "Fire"),
        ("ID_WOTC_DMG_MAGIC_ITEM_STAFF_OF_FROST", "Cold"),
        ("ID_WOTC_GOTG_MAGIC_ITEM_MISTRAL_MANTLE", "Cold"),
    ];

    /// <summary>
    /// Items whose always-on bonus upstream writes only in the description, as the rule the same bonus has elsewhere:
    /// a magic weapon's +N as its enhancement (as Weapon +1 writes it), a skill bonus as "&lt;skill&gt;:misc" (Cloak of
    /// Elvenkind's pattern), a save as "&lt;ability&gt;:save:misc" (Ring of Protection), a spell attack as
    /// "spellcasting:attack" (Wand of the War Mage). Situational bonuses (against ranged attacks, for a minute, while
    /// a rune circle lasts, in another form) stay text.
    /// </summary>
    private static readonly (string Id, int? Enhancement, (string Name, int Value)[] Stats)[] TextOnlyBonuses =
    [
        // "You gain a +1 bonus to attack rolls and damage rolls made with this magic weapon" (DMG 2024)
        ("ID_WOTC_DMG24_MAGIC_ITEM_MACE_OF_SMITING", 1, []),
        // "can be wielded as a magic quarterstaff that grants a +3 bonus to attack and damage rolls made with it"
        ("ID_WOTC_CM_MAGIC_ITEM_STAFF_OF_FATE", 3, []),
        // "You have a +2 bonus to attack and damage rolls made with each of these bullets": magic ammunition's +N
        ("ID_WOTC_MOOT_ITEM_SLING_BULLETS_OF_ALTHEMONE", 2, []),
        // "+5 bonus to Charisma (Deception) checks" / "+5 bonus to Wisdom (Insight) checks" (Arcana Unleashed: Deadfall)
        ("ID_WOTC_AUD_MAGIC_ITEM_EYES_OF_DECEIT", null, [("deception:misc", 5)]),
        ("ID_WOTC_AUD_MAGIC_ITEM_RING_OF_CANDOR", null, [("insight:misc", 5)]),
        // "While holding this wand, you gain a +1 bonus to spell attack rolls" (Candlekeep Mysteries)
        ("ID_WOTC_CM_MAGIC_ITEM_RADIANCE", null, [("spellcasting:attack", 1)]),
        // "+1 bonus to Intelligence checks": every Intelligence skill (Lost Laboratory of Kwalish)
        ("ID_LLOK_MAGIC_ITEM_IOUN_STONE_SUPREME_INTELLECT", null, [("arcana:misc", 1), ("history:misc", 1), ("investigation:misc", 1), ("nature:misc", 1), ("religion:misc", 1)]),
        // "Your Speed increases by 5 feet" (Arcana Unleashed's origin feat)
        ("ID_WOTC_AU_FEAT_TRANSMUTED_ANATOMY", null, [("innate speed", 5)]),
        // "+1 bonus to Intelligence saving throws"
        ("ID_LLOK_MAGIC_ITEM_IOUN_STONE_SELF_PRESERVATION", null, [("intelligence:save:misc", 1)]),
    ];

    /// <summary>
    /// Corrections to rules upstream writes in a way Starfall reads differently, applied to the loaded XML after the
    /// appends (so an update re-creates exactly the elements they change):
    /// <list type="bullet">
    /// <item>A statistic whose value is "speed" means the walking speed ("a climbing speed equal to your walking
    /// speed": Slippers of Spider Climbing, the Owlin's flight, Simic Hybrid, Revelation in Flesh). Starfall's walking
    /// speed statistic is "innate speed", as the 2024 books write it, so the value is read as that.</item>
    /// <item>A grant that writes the id it grants as its "name" (the 2024 Celestial Patron's Radiant Soul: resistance to
    /// radiant damage) grants that id; without an id the importer leaves a grant out.</item>
    /// <item><see cref="RuleCorrections"/>: single rules of single items.</item>
    /// </list>
    /// </summary>
    public static void CorrectRules(IEnumerable<XDocument> documents)
    {
        var byId = RuleCorrections.ToLookup(c => c.Id, StringComparer.Ordinal);
        foreach (var element in documents.SelectMany(d => d.Descendants("element")))
        {
            foreach (var stat in element.Element("rules")?.Elements("stat") ?? [])
            {
                if (string.Equals(((string?)stat.Attribute("value"))?.Trim(), "speed", StringComparison.OrdinalIgnoreCase))
                {
                    stat.SetAttributeValue("value", "innate speed");
                }
            }
            foreach (var grant in (element.Element("rules")?.Elements("grant") ?? []).Where(g => g.Attribute("id") is null))
            {
                if ((string?)grant.Attribute("name") is { } named && named.StartsWith("ID_", StringComparison.Ordinal))
                {
                    grant.SetAttributeValue("id", named);
                }
            }
            CorrectUsage(element);
            foreach (var correction in byId[(string?)element.Attribute("id") ?? string.Empty])
            {
                foreach (var stat in (element.Element("rules")?.Elements("stat") ?? []).Where(s => (string?)s.Attribute("name") == correction.Stat).ToList())
                {
                    foreach (var (attribute, value) in correction.Set)
                    {
                        stat.SetAttributeValue(attribute, value);
                    }
                }
            }
        }
    }

    /// <summary>
    /// Gives a class or subclass feature the usage line its text states but its sheet lacks (so the play sheet and
    /// the Battle Action Simulator count its uses and rests bring them back). Applied only while the content has no
    /// usage line of its own: an upstream fix wins. Counts that are "an ability modifier (minimum of once)" get a
    /// statistic of their own, the way the content writes the others (1 and the modifier, the higher counting).
    /// </summary>
    private static void CorrectUsage(XElement element)
    {
        if (!UsageCorrections.TryGetValue((string?)element.Attribute("id") ?? string.Empty, out var fix))
        {
            return;
        }
        var sheet = element.Element("sheet");
        if (sheet is null)
        {
            sheet = new XElement("sheet");
            element.Add(sheet);
        }
        if (sheet.Attribute("usage") is not null || sheet.Elements("description").Any(d => d.Attribute("usage") is not null))
        {
            return;
        }
        sheet.SetAttributeValue("usage", fix.Usage);
        if (fix.MinimumOnceOf is { } ability)
        {
            var name = fix.Usage[2..fix.Usage.IndexOf("}}", StringComparison.Ordinal)];
            var rules = element.Element("rules") ?? new XElement("rules");
            if (rules.Parent is null)
            {
                element.Add(rules);
            }
            if (!rules.Elements("stat").Any(x => (string?)x.Attribute("name") == name))
            {
                rules.Add(new XElement("stat", new XAttribute("name", name), new XAttribute("value", 1), new XAttribute("bonus", "base")),
                    new XElement("stat", new XAttribute("name", name), new XAttribute("value", $"{ability}:modifier"), new XAttribute("bonus", "base")));
            }
        }
    }

    /// <summary>
    /// Official features whose limited uses are written only in their text (checked against each feature's own words:
    /// "Once you use this feature, you can't use it again until you finish a long rest", "a number of times equal to
    /// your proficiency bonus / Wisdom modifier (minimum of once)", "a short or long rest"). Counting statistics the
    /// content already has are used as they are.
    /// </summary>
    private static readonly Dictionary<string, (string Usage, string? MinimumOnceOf)> UsageCorrections = new(StringComparer.Ordinal)
    {
        ["ID_WOTC_PHB_CLASS_FEATURE_WIZARD_ARCANE_RECOVERY"] = ("1/Long Rest", null),
        ["ID_WOTC_TCOE_ARCHETYPE_FEATURE_ARMORER_ARMOR_MODEL"] = ("{{proficiency}}/Long Rest", null),
        ["ID_WOTC_TCOE_ARCHETYPE_FEATURE_ORDER_OF_SCRIBES_AWAKENED_SPELLBOOK"] = ("1/Long Rest", null),
        ["ID_WOTC_PSA_ARCHETYPE_FEATURE_ZEAL_DOMAIN_BLAZE_OF_GLORY"] = ("1/Long Rest", null),
        ["ID_WOTC_UA20170320_XGTE_ARCHETYPE_FEATURE_FORGE_DOMAIN_BLESSING_OF_THE_FORGE"] = ("1/Long Rest", null),
        ["ID_WOTC_XGTE_ARCHETYPE_FEATURE_FORGE_DOMAIN_BLESSING_OF_THE_FORGE"] = ("1/Long Rest", null),
        ["ID_WOTC_FTOD_ARCHETYPE_FEATURE_WAY_OF_THE_ASCENDANT_DRAGON_DRACONIC_DISCIPLE_DRACONIC_PRESENCE"] = ("1/Long Rest", null),
        ["ID_WOTC_ERLW_ARCHETYPE_FEATURE_ARTILLERIST_ELDRITCH_CANNON"] = ("1/Long Rest", null),
        ["ID_WOTC_TCOE_ARCHETYPE_FEATURE_ARTILLERIST_ELDRITCH_CANNON"] = ("1/Long Rest", null),
        ["ID_WOTC_EFOTA_ARCHETYPE_FEATURE_ARTIFICER_ARTILLERIST_ELDRITCH_CANNON"] = ("1/Long Rest", null),
        ["ID_WOTC_GGTR_ARCHETYPE_FEATURE_ORDER_DOMAIN_EMBODIMENT_OF_THE_LAW"] = ("{{embodiment of the law:usages}}/Long Rest", null),
        ["ID_WOTC_GGTR_ARCHETYPE_FEATURE_CIRCLE_SPORES_FUNGAL_INFESTATION"] = ("{{fungal infestation:usages}}/Long Rest", null),
        ["ID_WOTC_TCOE_ARCHETYPE_FEATURE_THE_GENIE_GENIES_VESSEL"] = ("1/Long Rest", null),
        ["ID_WOTC_TCOE_CLASS_FEATURE_GIFT_OF_THE_PROTECTORS"] = ("1/Long Rest", null),
        ["ID_WOTC_TCOE_ARCHETYPE_FEATURE_THE_FATHOMLESS_GRASPING_TENTACLES"] = ("1/Long Rest", null),
        ["ID_WOTC_RHW_ARCHETYPE_FEATURE_RANGER_HOLLOW_WARDEN_ANCIENT_MIGHT"] = ("1/Long Rest", null),
        ["ID_WOTC_EFOTA_ARCHETYPE_FEATURE_ARTIFICER_ALCHEMIST_CHEMICAL_MASTERY"] = ("1/Long Rest", null),
        ["ID_WOTC_EFOTA_ARCHETYPE_FEATURE_ARTIFICER_CARTOGRAPHER_SUPERIOR_ATLAS"] = ("1/Long Rest", null),
        ["ID_WOTC_PHB24_CLASS_FEATURE_DRUID_ARCHDRUID"] = ("1/Long Rest", null),
        ["ID_WOTC_PHB24_ARCHETYPE_FEATURE_RANGER_GLOOM_STALKER_DREAD_AMBUSHER"] = ("{{dread ambusher:uses}}/Long Rest", "wisdom"),
        ["ID_WOTC_EFOTA_ARCHETYPE_FEATURE_ARTIFICER_CARTOGRAPHER_MAPPING_MAGIC"] = ("{{mapping magic:uses}}/Long Rest", "intelligence"),
        ["ID_WOTC_PHB24_ARCHETYPE_FEATURE_DRUID_STARS_STAR_MAP"] = ("{{star map:uses}}/Long Rest", null),
        ["ID_WOTC_FRHOF_ARCHETYPE_FEATURE_WIZARD_BLADESINGER_BLADESONG"] = ("{{bladesong:intelligence}}/Long Rest", null),
        ["ID_WOTC_TCOE_CLASS_FEATURE_WARLOCK_PACT_BOON_PACT_OF_THE_TALISMAN"] = ("{{proficiency}}/Long Rest", null),
        ["ID_WOTC_ERLW_ARCHETYPE_FEATURE_ALCHEMIST_RESTORATIVE_REAGENTS"] = ("{{restorative reagents:usage}}/Long Rest", null),
        ["ID_WOTC_TCOE_ARCHETYPE_FEATURE_ALCHEMIST_RESTORATIVE_REAGENTS"] = ("{{restorative reagents:usage}}/Long Rest", null),
        ["ID_WOTC_VRGTR_ARCHETYPE_FEATURE_BARD_SPIRITS_SPIRIT_SESSION"] = ("1/Long Rest", null),
        ["ID_WOTC_XGTE_ARCHETYPE_FEATURE_SHEPHERD_SPIRIT_TOTEM"] = ("1/Short Rest", null),
        ["ID_WOTC_TCOE_ARCHETYPE_FEATURE_CIRCLE_OF_STARS_STAR_MAP"] = ("{{proficiency}}/Long Rest", null),
        ["ID_WOTC_XGTE_ARCHETYPE_FEATURE_CAVALIER_UNWAVERING_MARK"] = ("{{unwavering mark:usage}}/Long Rest", null),
        ["ID_WOTC_UA20170320_PHB_ARCHETYPE_FEATURE_KNOWLEDGE_DOMAIN_VISIONS_OF_THE_PAST"] = ("1/Short Rest", null),
    };

    private const string Dmg2014Belts = "ID_WOTC_DMG_MAGIC_ITEM_BELT_OF_HILL_GIANT_STRENGTH||ID_WOTC_DMG_MAGIC_ITEM_BELT_OF_STONE_GIANT_STRENGTH||ID_WOTC_DMG_MAGIC_ITEM_BELT_OF_FROST_GIANT_STRENGTH||ID_WOTC_DMG_MAGIC_ITEM_BELT_OF_FIRE_GIANT_STRENGTH||ID_WOTC_DMG_MAGIC_ITEM_BELT_OF_CLOUD_GIANT_STRENGTH||ID_WOTC_DMG_MAGIC_ITEM_BELT_OF_STORM_GIANT_STRENGTH";

    /// <summary>A rule of an item, by the item's id and the statistic's name, and the attributes to set on it (null removes one).</summary>
    private static readonly (string Id, string Stat, (string Attribute, string? Value)[] Set)[] RuleCorrections =
    [
        // "While you wear this helm, you gain a +1 bonus to AC": any AC, not a magic armor's (which needs armor worn)
        ("ID_WOTC_CM_MAGIC_ITEM_WATCHFUL_HELM", "ac:armored:enhancement", [("name", "ac:misc"), ("bonus", null)]),
        // the 2014 Hammer of Thunderbolts: Strength +4 (to at most 30) only with a giant strength belt and gauntlets of
        // ogre power on, which its attunement needs; upstream gives it always (the 2024 hammer names the items)
        ("ID_WOTC_DMG_MAGIC_ITEM_HAMMER_OF_THUNDERBOLTS", "strength", [("requirements", $"ID_WOTC_DMG_MAGIC_ITEM_GAUNTLETS_OF_OGRE_POWER,({Dmg2014Belts})")]),
        ("ID_WOTC_DMG_MAGIC_ITEM_HAMMER_OF_THUNDERBOLTS", "strength:max:extra", [("requirements", $"ID_WOTC_DMG_MAGIC_ITEM_GAUNTLETS_OF_OGRE_POWER,({Dmg2014Belts})")]),
    ];

    private static XElement Stat(string name, int value, string? bonus = null) =>
        new("stat", new XAttribute("name", name), new XAttribute("value", value), bonus is null ? null : new XAttribute("bonus", bonus));

    public static XDocument ExtrasDocument() =>
        new(new XElement("elements",
            Extras.Select(e => new XElement("element",
                new XAttribute("name", e.Name),
                new XAttribute("type", "Item"),
                new XAttribute("source", Source),
                new XAttribute("id", $"ID_STARLIGHTS_EXTRA_{e.Id}"),
                new XElement("description", new XElement("p", e.Description)),
                new XElement("setters",
                    new XElement("set", new XAttribute("name", "category"), "Additional Feature"),
                    new XElement("set", new XAttribute("name", "inventory-hidden"), "true")),
                new XElement("rules",
                    new XElement("select",
                        new XAttribute("type", e.Type),
                        new XAttribute("name", e.Name),
                        e.Supports is null ? null : new XAttribute("supports", e.Supports)))))));
}
