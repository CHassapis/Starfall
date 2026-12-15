/**
 * Bonuses written on a homebrew item (an inventory entry with no element, `custom.bonuses`): what they can raise, in
 * words, and the "all saving throws" / "all ability checks" shortcuts. The server applies them while the item is
 * active (equipped, or attuned when it needs attunement, and not stored), like an item element's <stat> rules,
 * named after the item, so the sheet's figures and its "Why?" include them. The statistic names are the server's
 * (CustomItemBonuses.Statistics in CharacterInventory.cs): keep the two lists the same.
 */

export interface CustomItemBonus {
  /** the statistic, as the server names it ("deception:misc", "strength-saving-throw:misc", "ac:misc") */
  stat: string;
  /** -10 to +10 */
  value: number;
}

export const BONUS_MAX = 10;
export const BONUS_COUNT_MAX = 40;

const ABILITIES = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"] as const;

const SKILLS: [name: string, ability: (typeof ABILITIES)[number]][] = [
  ["Acrobatics", "Dexterity"],
  ["Animal Handling", "Wisdom"],
  ["Arcana", "Intelligence"],
  ["Athletics", "Strength"],
  ["Deception", "Charisma"],
  ["History", "Intelligence"],
  ["Insight", "Wisdom"],
  ["Intimidation", "Charisma"],
  ["Investigation", "Intelligence"],
  ["Medicine", "Wisdom"],
  ["Nature", "Intelligence"],
  ["Perception", "Wisdom"],
  ["Performance", "Charisma"],
  ["Persuasion", "Charisma"],
  ["Religion", "Intelligence"],
  ["Sleight of Hand", "Dexterity"],
  ["Stealth", "Dexterity"],
  ["Survival", "Wisdom"],
];

const slug = (name: string) => name.toLowerCase().replace(/\s+/g, "-");

export interface BonusStat {
  stat: string;
  /** how it reads after the number: "+5 Deception" */
  label: string;
  /** its group in the picker */
  group: "General" | "Saving throws" | "Skills" | "Spellcasting" | "Unarmed strikes";
}

export const SAVE_STATS = ABILITIES.map((a) => `${slug(a)}-saving-throw:misc`);
export const SKILL_STATS = SKILLS.map(([name]) => `${slug(name)}:misc`);

/** Everything a homebrew item can raise, in the order the picker shows it. */
export const BONUS_STATS: BonusStat[] = [
  { stat: "ac:misc", label: "Armor Class", group: "General" },
  { stat: "initiative", label: "Initiative", group: "General" },
  // "speed" is a base speed the species' innate speed takes the place of; a bonus goes to speed:misc
  { stat: "speed:misc", label: "ft. walking speed", group: "General" },
  { stat: "hp", label: "hit point maximum", group: "General" },
  ...ABILITIES.map((a, i) => ({ stat: SAVE_STATS[i], label: `${a} saving throws`, group: "Saving throws" as const })),
  ...SKILLS.map(([name, ability], i) => ({ stat: SKILL_STATS[i], label: `${name} (${ability})`, group: "Skills" as const })),
  { stat: "spellcasting:attack", label: "spell attack rolls", group: "Spellcasting" },
  { stat: "spellcasting:dc", label: "spell save DC", group: "Spellcasting" },
  { stat: "unarmed:attack", label: "unarmed strike attack rolls", group: "Unarmed strikes" },
  { stat: "unarmed:damage", label: "unarmed strike damage", group: "Unarmed strikes" },
];

const byStat = new Map(BONUS_STATS.map((s) => [s.stat, s]));

/**
 * Shortcuts that write one bonus to many statistics. "All ability checks" is every skill and initiative (initiative
 * is a Dexterity check); a plain ability check without a skill (a Strength check to break a door) is not on the
 * sheet, so it has nowhere to go.
 */
export const BONUS_PRESETS = {
  saves: { label: "All saving throws", stats: SAVE_STATS },
  checks: { label: "All ability checks", stats: [...SKILL_STATS, "initiative"] },
} as const;
export type BonusPreset = keyof typeof BONUS_PRESETS;

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const clamp = (n: number) => Math.max(-BONUS_MAX, Math.min(BONUS_MAX, Math.trunc(n)));

/** What a bonus raises, on its own: "Deception (Charisma)", "Walking speed (feet)", "Spell attack rolls". */
export function bonusName(stat: string): string {
  const label = byStat.get(stat)?.label ?? stat;
  return label.startsWith("ft. ") ? `${capitalize(label.slice(4))} (feet)` : capitalize(label);
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "+5 Deception (Charisma)", "-1 Armor Class", "+10 ft. walking speed". */
export function describeBonus(bonus: CustomItemBonus): string {
  return `${signed(bonus.value)} ${byStat.get(bonus.stat)?.label ?? bonus.stat}`;
}

/**
 * The bonuses in words, the shortcuts folded back ("+1 to all saving throws, +1 to all ability checks" for an item
 * that gives +1 to every save, skill and initiative).
 */
export function describeBonuses(bonuses: readonly CustomItemBonus[] | null | undefined): string[] {
  const list = (bonuses ?? []).filter((b) => b.value);
  const value = new Map(list.map((b) => [b.stat, b.value]));
  const words: string[] = [];
  const folded = new Set<string>();
  for (const preset of Object.values(BONUS_PRESETS)) {
    const first = value.get(preset.stats[0]);
    if (first !== undefined && preset.stats.every((s) => value.get(s) === first)) {
      words.push(`${signed(first)} to ${preset.label.toLowerCase()}`);
      preset.stats.forEach((s) => folded.add(s));
    }
  }
  for (const b of list) if (!folded.has(b.stat)) words.push(describeBonus(b));
  return words;
}

/** The bonuses with one set (added, or changed when it is there), in the picker's order; a 0 removes it. */
export function setBonus(bonuses: readonly CustomItemBonus[] | null | undefined, stat: string, value: number): CustomItemBonus[] {
  const others = (bonuses ?? []).filter((b) => b.stat !== stat);
  return order(value ? [...others, { stat, value: clamp(value) }] : others);
}

/** The bonuses with a shortcut's statistics all set to one value. */
export function applyPreset(bonuses: readonly CustomItemBonus[] | null | undefined, preset: BonusPreset, value: number): CustomItemBonus[] {
  const stats: readonly string[] = BONUS_PRESETS[preset].stats;
  return stats.reduce<CustomItemBonus[]>((list, stat) => setBonus(list, stat, value), [...(bonuses ?? [])]);
}

export function removeBonus(bonuses: readonly CustomItemBonus[] | null | undefined, stat: string): CustomItemBonus[] {
  return (bonuses ?? []).filter((b) => b.stat !== stat);
}

/** Ready to save: known statistics only, once each, whole numbers from -10 to +10, no zeros, in the picker's order. */
export function cleanBonuses(bonuses: readonly CustomItemBonus[] | null | undefined): CustomItemBonus[] {
  const seen = new Set<string>();
  const kept: CustomItemBonus[] = [];
  for (const b of bonuses ?? []) {
    if (!byStat.has(b.stat) || seen.has(b.stat) || !Number.isFinite(b.value) || !clamp(b.value)) continue;
    seen.add(b.stat);
    kept.push({ stat: b.stat, value: clamp(b.value) });
  }
  return order(kept).slice(0, BONUS_COUNT_MAX);
}

const rank = new Map(BONUS_STATS.map((s, i) => [s.stat, i]));
const order = (list: CustomItemBonus[]) => [...list].sort((a, b) => (rank.get(a.stat) ?? 999) - (rank.get(b.stat) ?? 999));

/** When an entry's bonuses count, in words for its card. */
export function bonusesApplyWhen(attunement: boolean | undefined): string {
  return attunement ? "while worn and attuned" : "while equipped or worn";
}
