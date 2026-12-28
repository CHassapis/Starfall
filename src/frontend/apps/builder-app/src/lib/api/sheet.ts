import { companionsOf, type SheetCompanion } from "@/lib/rules/companions";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { BuilderChoice } from "@/lib/api/builder";
import { useItemCatalog } from "@/lib/api/items";
import { unarmedBonus, unarmedStrike, unarmedStrikeLeads, unarmedStrikeRow, type UnarmedBonus } from "@/lib/rules/unarmed";
import { useSpellIndex, type SpellFigures } from "@/lib/api/magic";
import { describeBonuses } from "@/lib/rules/custom-bonuses";
import { generatedNameOf, isActive, isCarried, resolve, type AttackMode, type Inventory, type Resolved } from "@/lib/rules/items";
import { restOfRegain, spellMechanicsOf, type SpellMechanics } from "@/lib/rules/battle";
import { itemSpells, type ItemSpellRef } from "@/lib/rules/item-spells";
import { rulesOf } from "@/lib/rules/option-filters";
import { EMPTY_MAGIC, type KnownSpell, type MagicState, type Spellcasting } from "@/lib/rules/magic";
import { proficiencyLevel, summarizeProficiencies, type Proficiencies, type ProficiencyRegistration } from "@/lib/rules/proficiencies";
import type { CalculationTrace } from "@/lib/contracts/calculation-trace";
import { ARCANUM, freeCastFrom, freeCastUsage, poolCastFrom, type FreeCast, type PoolCast } from "@/lib/rules/free-casts";
import { describedAt, featureLevel, sheetFigures, spellcastingFigures, traceSheetFigure, type SheetFigureInput } from "@/lib/sheet-figures";
import {
  sheetEquipment,
  sheetItemCards,
  sheetSpellPages,
  type ItemText,
  type SheetArmor,
  type SheetAttackLine,
  type SheetEquipment,
  type SheetItemCard,
  type SheetSpellPage,
} from "@/lib/sheet-model";

interface AbilityScore {
  abilityScoreId: string;
  name: string;
  abbreviation: string;
  baseScore: number;
  additionalScore: number;
  calculatedScore: number;
  calculatedModifier: number;
}
interface Bonus {
  name: string;
  abilityScoreAbbreviation: string;
  abilityScoreModifier: number;
  additionalBonus: number;
  calculatedBonus: number;
}
interface Registration {
  registrationId: string;
  name: string;
  type: string;
  associatedElementId: string;
  parentRegistrationId?: string;
  children?: Registration[];
}
interface StatisticGroup {
  groupName: string;
  totalValue: number;
  /** where each part comes from ("Level 3: Draconic Resilience") */
  values?: { source: string; displayName?: string | null; value: number }[];
}
interface BatchEntry {
  id: string;
  auroraId?: string | null;
  name: string;
  type: string;
  source: string | null;
  /** which rules its book follows (the server's BookRules) */
  rules?: "2014" | "2024";
  description: string;
  setters: Record<string, string>;
  spellcasting: { name: string; ability: string } | null;
  sheet: { display: boolean; alt: string | null; action: string | null; usage: string | null; descriptions: { level: number; usage: string | null; text: string }[] } | null;
}

export type Proficiency = "none" | "proficient" | "expertise";

export interface Defenses {
  resistances: string[];
  immunities: string[];
  vulnerabilities: string[];
}

export interface SheetFeature {
  title: string;
  action?: string | null;
  usage?: string | null;
  text: string;
  /** the rest that brings back all its spent points or dice, from its full description (lib/rules/battle restOfRegain) */
  regain?: "short" | "long";
}

export interface SheetSpell {
  name: string;
  level: number;
  school: string;
  time: string;
  range: string;
  duration: string;
  components: string;
  concentration: boolean;
  ritual: boolean;
  description: string;
  origin: string;
  source: string;
  /** for a spell outside a class's spellcasting (a feat's, a species'), the ability it is cast with */
  ability?: string;
  /** what a homebrew spell states it rolls (the Homebrew page's mechanics); read instead of its text */
  mechanics?: SpellMechanics | null;
  /** casts without a spell slot it has per rest: a species', feat's or background's spell, Mystic Arcanum (lib/rules/free-casts) */
  free?: FreeCast | null;
  /** points of a pool it is cast with instead of a slot (Shadow Arts' Darkness: 1 Focus Point) */
  poolCast?: PoolCast | null;
}

export interface SheetSpellcasting {
  name: string;
  ability: string;
  attackBonus: number;
  saveDc: number;
  prepare: number | null;
  slots: Record<number, number>;
  spells: SheetSpell[];
}

export interface SheetData {
  name: string;
  player: string;
  portraitUrl?: string | null;
  level: number;
  classLine: string;
  /** each class and its level (a resource's maximum can follow one) */
  classLevels?: { name: string; level: number }[];
  background: string;
  alignment: string;
  deity: string;
  /** the (first) subclass, e.g. "Death Domain" */
  subclass: string;
  proficiencyBonus: number;
  abilities: AbilityScore[];
  saves: (Bonus & { proficiency: Proficiency })[];
  skills: (Bonus & { proficiency: Proficiency })[];
  passivePerception: number;
  initiative: number;
  initiativeAdvantage: boolean;
  speeds: { walk: number; fly: number; climb: number; swim: number };
  vision: string[];
  armorClass: number;
  armor: SheetArmor;
  attacks: SheetAttackLine[];
  /** every way each carried weapon can attack (one hand, two hands, thrown, off hand), for the Battle Action Simulator */
  attackModes: AttackMode[];
  /** the magic items and consumables the character carries, with their texts, for the Battle Action Simulator */
  items: SheetItem[];
  /** the barbarian's Rage damage bonus (Aurora's "barbarian rage:damage"), 0 without Rage */
  rageDamage: number;
  /** Aurora companions chosen in the build (Beast Master's beast, a vestige), with the server's figures */
  companions?: SheetCompanion[];
  /** what items add to every caster's spell attacks and save DCs (spellcasting:attack, spellcasting:dc), for spells
   * cast with no class spellcasting (a feat's, a species') */
  spellBonus?: { attack: number; dc: number };
  /** what worn items and features add to Unarmed Strikes (lib/rules/unarmed) */
  unarmedBonus?: UnarmedBonus;
  /** the Unarmed Fighting style's damage die (6, or 8 with no weapon or shield in hand), when the character has it */
  unarmedFightingDie?: number;
  equipment: SheetEquipment;
  itemCards: SheetItemCard[];
  spellPages: SheetSpellPage[];
  /** the character's own spells for the spell cards (not the whole class list) */
  cardSpells: SheetSpell[];
  proficiencySummary: Proficiencies;
  /** the same in the order the character gained them, for the sheet's box */
  proficienciesInOrder: Proficiencies;
  /** attacks in one Attack action: 2 with Extra Attack, more for a high-level fighter */
  attacksPerAction: number;
  /** damage resistances, immunities and vulnerabilities, for the sheet's box */
  defenses: Defenses;
  hitDice: string;
  /** the primary class's hit die (8 for a d8), for short rests */
  hitDie: number | null;
  /** hit dice by size, one pool per die (a fighter 5 / wizard 2 has 5 d10 and 2 d6) */
  hitDicePools: { sides: number; count: number }[];
  /** the rules the primary class comes from: 2024 for a revised Player's Handbook class, else 2014 */
  edition: "2014" | "2024";
  hitPoints: number | null;
  proficiencies: { armor: string[]; weapons: string[]; tools: string[] };
  languages: string[];
  speciesTraits: SheetFeature[];
  features: SheetFeature[];
  backgroundFeature: SheetFeature | null;
  spellcasting: SheetSpellcasting[];
  otherSpells: SheetSpell[];
  story: Record<string, string>;
}

export { hitPointsFor, hitPointsForClasses, speedsOf } from "@/lib/sheet-figures";

const ABILITY_NAMES = ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"];

/** A magic item or consumable the character carries. */
export interface SheetItem {
  entryId: string;
  name: string;
  /** the item's own name in the books ("Enspelled Armor (Level 1)"), which the spells it grants name as their origin */
  elementName: string;
  magic: boolean;
  rarity: string | null;
  requiresAttunement: boolean;
  attuned: boolean;
  equipped: string | null;
  /** its rules apply now (equipped, and attuned when it needs attunement) */
  active: boolean;
  charges: number | null;
  chargesUsed: number;
  quantity: number;
  /** a potion, oil, scroll or other thing used up */
  consumable: boolean;
  /** the weapon's damage type, for "extra damage of the weapon's type" */
  weaponDamageType: string | null;
  /** what its rules give while active, in words ("+1 AC", "+1 to all saving throws") */
  bonuses: string[];
  html: string;
  /** the spells it casts (a wand's, a staff's), read from its text, with their charge costs */
  spells: ItemSpell[];
}

export interface ItemSpell extends ItemSpellRef {
  spell: SheetSpell;
}

/** A spell by name in the spell index: the 2024 one for a 2024 book's item, else the 2014 one. */
function spellFinder(spells: SpellFigures[] | undefined) {
  const byName = new Map<string, SpellFigures[]>();
  for (const f of spells ?? []) {
    const key = f.name.toLowerCase().replace(/[’‘]/g, "'");
    byName.set(key, [...(byName.get(key) ?? []), f]);
  }
  return (source: string | null | undefined) => (name: string) => {
    const found = byName.get(name.toLowerCase().replace(/[’‘]/g, "'"));
    const newer = /2024/.test(source ?? "");
    const f = found?.find((x) => /2024/.test(x.source ?? "") === newer) ?? found?.[0];
    return f ? { id: f.id, name: f.name, level: f.level ?? 0 } : undefined;
  };
}

const CONSUMABLE = /potion|oil|elixir|scroll|philter|dust|ammunition|bead|ointment|salve/i;

function sheetItems(inventory: Inventory, catalog: Parameters<typeof resolve>[1], texts: ReadonlyMap<string, { description: string }>): Omit<SheetItem, "spells">[] {
  const entries = new Map(inventory.items.map((e) => [e.id, resolve(e, catalog)] as [string, Resolved]));
  return [...entries.values()]
    .filter((r) => isCarried(r.entry, entries))
    .filter((r) => r.magic || CONSUMABLE.test(`${r.categories.join(" ")} ${r.item?.name ?? ""}`))
    .map((r) => ({
      entryId: r.entry.id,
      name: r.entry.name?.trim() || generatedNameOf(r),
      elementName: r.item?.name ?? r.entry.name ?? r.name,
      magic: r.magic,
      rarity: r.item?.magic?.rarity ?? r.entry.custom?.rarity ?? null,
      requiresAttunement: r.requiresAttunement,
      attuned: !!r.entry.attuned,
      equipped: r.entry.equipped ?? null,
      active: isActive(r),
      charges: r.item?.magic?.charges ?? null,
      chargesUsed: r.entry.chargesUsed ?? 0,
      quantity: r.entry.quantity,
      consumable: CONSUMABLE.test(`${r.categories.join(" ")} ${r.item?.name ?? ""}`) && !r.weapon && !r.armor,
      weaponDamageType: r.weapon?.damageType ?? null,
      // a homebrew item's own bonuses (custom.bonuses), which the server applies like an item's rules
      bonuses: r.entry.elementId ? (r.item?.effects ?? []) : describeBonuses(r.entry.custom?.bonuses),
      html: r.entry.custom?.description ?? texts.get(r.item?.id ?? "")?.description ?? "",
    }));
}

const FEATURE_TYPES = new Set(["Class Feature", "Archetype Feature", "Feat", "Feat Feature"]);

function flatten(registrations: Registration[]): Registration[] {
  return registrations.flatMap((r) => [r, ...flatten(r.children ?? [])]);
}

function proficiencyOf(bonus: Bonus, proficiencyBonus: number): Proficiency {
  if (proficiencyBonus > 0 && bonus.additionalBonus >= proficiencyBonus * 2) return "expertise";
  return proficiencyBonus > 0 && bonus.additionalBonus >= proficiencyBonus ? "proficient" : "none";
}

// "Armor Proficiency (Light Armor)" -> "Light Armor"
const inner = (name: string) => name.match(/\(([^)]+)\)\s*$/)?.[1] ?? name;
const unique = (list: string[]) => [...new Set(list)].sort((a, b) => a.localeCompare(b));

/**
 * Each skill's and saving throw's proficiency: from what the character has and from its proficiency statistics, not
 * from the size of the whole bonus (a cleric Thaumaturge's Wisdom on Arcana checks is no proficiency). Until the
 * registrations have loaded, a bonus the statistics do not explain is judged by its size.
 */
export function withProficiencies<S extends Bonus, T extends Bonus>(
  skills: S[],
  saves: T[],
  registrations: ProficiencyRegistration[] | undefined,
  stat: (name: string) => number | undefined,
  proficiencyBonus: number,
): { skills: (S & { proficiency: Proficiency })[]; saves: (T & { proficiency: Proficiency })[] } {
  const owned = summarizeProficiencies(registrations ?? []);
  const skillOwned = new Map(owned.skills.map((x) => [x.name.toLowerCase(), x]));
  const saveOwned = new Set(owned.savingThrows.map((x) => x.name.toLowerCase()));
  const fromStatistic = (b: Bonus) => stat(`${statisticName(b.name)}:proficiency`);
  const skillProficiency = (b: Bonus): Proficiency => {
    const level = proficiencyLevel(skillOwned.get(b.name.toLowerCase()), fromStatistic(b), proficiencyBonus);
    return level !== "none" || registrations ? level : proficiencyOf(b, proficiencyBonus);
  };
  const saveProficiency = (b: Bonus): Proficiency => {
    const ability = ABILITY_NAMES.find((a) => a.slice(0, 3).toUpperCase() === b.abilityScoreAbbreviation) ?? b.name;
    const level = proficiencyLevel(saveOwned.has(ability.toLowerCase()) ? {} : undefined, fromStatistic(b), proficiencyBonus);
    // a saving throw has no expertise
    return level !== "none" ? "proficient" : registrations ? "none" : proficiencyOf(b, proficiencyBonus);
  };
  return {
    skills: skills.map((s) => ({ ...s, proficiency: skillProficiency(s) })),
    saves: saves.map((s) => ({ ...s, proficiency: saveProficiency(s) })),
  };
}

/** Aurora statistic names to the Starfall convention (same as the importer). */
function statisticName(auroraName: string): string {
  let name = auroraName.trim().toLowerCase();
  name = name.replace(/^(strength|dexterity|constitution|intelligence|wisdom|charisma):save\b/, "$1-saving-throw").replace(/ /g, "-");
  return name.replace(/^level:(?!half\b)([a-z][a-z-]*)(:.*)?$/, "$1:level$2");
}

function plainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

export { spellLevelLine } from "@/lib/spell-level-line";

/**
 * Everything the classic character sheet shows. What the engine does not calculate yet is worked out here:
 * hit points (hit die from the class's Aurora setters), unarmored AC, initiative and passive perception; the
 * {{statistic}} placeholders in Aurora's sheet texts are filled from the character's statistics.
 */
export function useSheetData(characterId: string): {
  data?: SheetData;
  isLoading: boolean;
  error: Error | null;
  /** how one of the figures the web app works out was worked out ("armor-class", "attack:<id>:to-hit"), on demand */
  explain?: (key: string) => CalculationTrace | undefined;
} {
  const base = `/api/characters/${characterId}`;
  const useSheetQuery = <T,>(key: string, url: string) => useQuery({ queryKey: ["sheet", characterId, key], queryFn: () => apiClient.get<T>(url) });
  const details = useSheetQuery<{ character: { name: string; level: number; portraitUrl?: string; playerName?: string } }>("details", base);
  const abilities = useSheetQuery<{ abilityScores: AbilityScore[] }>("abilities", `${base}/ability-scores`);
  const saves = useSheetQuery<{ savingThrows: Bonus[] }>("saves", `${base}/saving-throws`);
  const skills = useSheetQuery<{ skills: Bonus[] }>("skills", `${base}/skills`);
  const stats = useSheetQuery<{ statistics: StatisticGroup[] }>("statistics", `${base}/statistics`);
  const registrations = useSheetQuery<{ registrations: Registration[] }>("registrations", `${base}/registrations`);
  const classes = useSheetQuery<{ classes: { name: string; level: number; isPrimary: boolean; registrationId: string }[] }>("classes", `${base}/classes`);
  const choices = useSheetQuery<{ choices: BuilderChoice[] }>("choices", `${base}/builder/choices`);
  const story = useSheetQuery<{ fields: Record<string, string> }>("story", `${base}/story`);
  const inventory = useSheetQuery<Inventory>("inventory", `${base}/inventory`);
  const casting = useSheetQuery<Spellcasting>("spellcasting", `${base}/spellcasting`);
  const magic = useSheetQuery<MagicState>("magic", `${base}/magic`);
  const defenses = useSheetQuery<Defenses>("defenses", `${base}/defenses`);
  const catalog = useItemCatalog();
  const spellIndex = useSpellIndex();

  const all = flatten(registrations.data?.registrations ?? []);
  const elementIds = unique(all.map((r) => r.associatedElementId));
  const batch = useQuery({
    queryKey: ["sheet", characterId, "elements", elementIds.join(",")],
    queryFn: () => apiClient.get<{ entries: BatchEntry[] }>(`/api/elements/compendium/batch?ids=${elementIds.join(",")}`),
    enabled: elementIds.length > 0,
  });

  // the items' and prepared spells' own texts, for item cards, descriptions and spell cards
  const textIds = unique([
    ...(inventory.data?.items ?? []).flatMap((e) => [e.elementId ?? "", e.baseElementId ?? ""]),
    ...Object.values(magic.data?.prepared ?? {}).flat(),
  ].filter((id) => id && !elementIds.includes(id)));
  const texts = useQuery({
    queryKey: ["sheet", characterId, "texts", textIds.join(",")],
    queryFn: () => apiClient.get<{ entries: BatchEntry[] }>(`/api/elements/compendium/batch?ids=${textIds.join(",")}`),
    enabled: textIds.length > 0,
  });

  // the spells magic items cast (a wand's, a staff's), read from the items' texts, and those spells' own texts
  const finder = spellFinder(spellIndex.data?.spells);
  const itemText = (e: Inventory["items"][number]) => {
    const entry = texts.data?.entries.find((x) => x.id === e.elementId) ?? batch.data?.entries.find((x) => x.id === e.elementId);
    return { html: e.custom?.description ?? entry?.description ?? "", source: entry?.source ?? null };
  };
  const itemSpellRefs = new Map(
    (inventory.data?.items ?? []).map((e) => {
      const { html, source } = itemText(e);
      return [e.id, html && spellIndex.data ? itemSpells(html, finder(source)) : []] as const;
    }),
  );
  const itemSpellIds = unique([...itemSpellRefs.values()].flat().map((r) => r.spellId));
  const itemSpellTexts = useQuery({
    queryKey: ["sheet", characterId, "item-spells", itemSpellIds.join(",")],
    queryFn: () => apiClient.get<{ entries: BatchEntry[] }>(`/api/elements/compendium/batch?ids=${itemSpellIds.join(",")}`),
    enabled: itemSpellIds.length > 0,
  });

  const parts = [details, abilities, saves, skills, stats, registrations, classes, choices, story, batch, inventory, casting, magic, catalog, spellIndex, ...(textIds.length ? [texts] : []), ...(itemSpellIds.length ? [itemSpellTexts] : [])];
  const error = parts.find((p) => p.error)?.error ?? null;
  const isLoading = parts.some((p) => p.isLoading);
  if (isLoading || error || !details.data || !abilities.data || !saves.data || !skills.data || !stats.data || !batch.data || !inventory.data || !casting.data || !catalog.data)
    return { isLoading, error };

  const entries = new Map(batch.data.entries.map((e) => [e.id, e]));
  const statistics = new Map(stats.data.statistics.map((s) => [s.groupName, s.totalValue]));
  const stat = (name: string) => statistics.get(name);
  const proficiencyBonus = stat("proficiency") ?? 2;
  const mod = (abbreviation: string) => abilities.data.abilityScores.find((a) => a.abbreviation === abbreviation)?.calculatedModifier ?? 0;
  const top = (section: string) => choices.data?.choices.find((c) => c.section === section && c.depth === 0)?.selected?.name ?? "";
  const level = details.data.character.level || 1;
  const byRegistration = new Map(all.map((r) => [r.registrationId, r]));
  const ancestors = (r: Registration) => {
    const list: Registration[] = [];
    for (let a = r.parentRegistrationId ? byRegistration.get(r.parentRegistrationId) : undefined; a; a = a.parentRegistrationId ? byRegistration.get(a.parentRegistrationId) : undefined) list.push(a);
    return list;
  };
  const classLevels = new Map((classes.data?.classes ?? []).map((c) => [c.registrationId, c.level]));

  // what every caster's spells get from items (Wand of the War Mage, Robe of the Archmagi): Aurora's generic statistics
  const spellBonus = { attack: stat("spellcasting:attack") ?? 0, dc: stat("spellcasting:dc") ?? 0 };
  // spellcasting: every registered element that carries Aurora's <spellcasting> (a class's or subclass's feature)
  const casters = all
    .map((r) => ({ registration: r, entry: entries.get(r.associatedElementId) }))
    .filter((c) => c.entry?.spellcasting)
    .map(({ registration, entry }) => {
      const name = entry!.spellcasting!.name;
      const slug = statisticName(name);
      const castingMod = mod(entry!.spellcasting!.ability.slice(0, 3).toUpperCase());
      // the server's figures: they include item bonuses ("<class>:spellcasting:attack", "spellcasting:dc")
      const figures = spellcastingFigures(name, castingMod, proficiencyBonus, casting.data.casters, spellBonus);
      const slots: Record<number, number> = {};
      for (let l = 1; l <= 9; l++) {
        const n = stat(`${slug}:spellcasting:slots:${l}`);
        if (n) slots[l] = n;
      }
      return {
        registrationId: registration.registrationId,
        casting: {
          name,
          ability: entry!.spellcasting!.ability,
          attackBonus: figures.attackBonus,
          saveDc: figures.saveDc,
          prepare: stat(`${slug}:spellcasting:prepare`) ?? null,
          slots,
          spells: [] as SheetSpell[],
        } satisfies SheetSpellcasting,
      };
    });

  // placeholders in sheet texts: statistics, plus the spellcasting numbers the engine does not calculate
  function fill(text: string): string {
    // a placeholder missing its opening braces in the book's data ("wisdom:modifier}}/Long Rest")
    return text.replace(/^([a-z][a-z :]*)\}\}/i, "{{$1}}").replace(/\{\{([^}]+)\}\}/g, (_, raw: string) => {
      const name = statisticName(raw);
      const caster = casters.find((c) => name.startsWith(`${statisticName(c.casting.name)}:spellcasting:`));
      if (caster && name.endsWith(":dc")) return String(caster.casting.saveDc);
      if (caster && name.endsWith(":attack")) return `+${caster.casting.attackBonus}`;
      if (name === "proficiency") return String(proficiencyBonus);
      const value = stat(name);
      return value === undefined ? "" : String(value);
    });
  }

  function feature(r: Registration): SheetFeature | null {
    const entry = entries.get(r.associatedElementId);
    if (entry?.sheet && !entry.sheet.display) return null;
    const described = describedAt(entry?.sheet?.descriptions, featureLevel([r, ...ancestors(r)], classLevels, level));
    const text = described?.text ?? plainText(entry?.description ?? "").slice(0, 600);
    return {
      title: entry?.sheet?.alt ?? r.name.replace(/^Level \d+: /, ""),
      action: entry?.sheet?.action,
      usage: described?.usage ? fill(described.usage) : entry?.sheet?.usage ? fill(entry.sheet.usage) : null,
      text: fill(text),
      regain: restOfRegain(plainText(entry?.description ?? "")),
    };
  }

  function spell(r: Registration): SheetSpell | null {
    const entry = entries.get(r.associatedElementId);
    if (!entry) return null;
    const parent = r.parentRegistrationId ? byRegistration.get(r.parentRegistrationId) : undefined;
    return spellFromEntry(entry, parent?.name ?? "");
  }

  function spellFromEntry(entry: BatchEntry, origin: string): SheetSpell {
    const s = entry.setters;
    const components = [s.hasVerbalComponent === "true" && "V", s.hasSomaticComponent === "true" && "S", s.hasMaterialComponent === "true" && `M (${s.materialComponent ?? "…"})`]
      .filter(Boolean)
      .join(", ");
    return {
      name: entry.name,
      level: Number(s.level) || 0,
      school: s.school ?? "",
      time: s.time ?? "",
      range: s.range ?? "",
      duration: s.duration ?? "",
      components,
      concentration: s.isConcentration === "true",
      ritual: s.isRitual === "true",
      description: entry.description,
      origin,
      source: entry.source ?? "",
      mechanics: spellMechanicsOf(s),
    };
  }

  // a spell belongs to the spellcasting whose feature (or the class/subclass above it) it hangs under
  const otherSpells: SheetSpell[] = [];
  for (const r of all.filter((r) => r.type === "Spell")) {
    const s = spell(r);
    if (!s) continue;
    let owner: (typeof casters)[number] | undefined;
    for (let a = r.parentRegistrationId ? byRegistration.get(r.parentRegistrationId) : undefined; a && !owner; a = a.parentRegistrationId ? byRegistration.get(a.parentRegistrationId) : undefined) {
      owner = casters.find((c) => c.registrationId === a!.registrationId) ?? (a.type === "Class" || a.type === "SubClass" ? casters.find((c) => isUnder(c.registrationId, a!.registrationId)) : undefined);
    }
    // where it comes from, the way Aurora labels it: "Level 1: Spellcasting (Cleric)", "Wisdom (High Elf)"
    const parent = r.parentRegistrationId ? byRegistration.get(r.parentRegistrationId) : undefined;
    const grandparent = parent?.parentRegistrationId ? byRegistration.get(parent.parentRegistrationId) : undefined;
    if (owner && s.origin && !s.origin.includes(owner.casting.name)) s.origin = `${s.origin} (${owner.casting.name})`;
    else if (!owner && grandparent && ABILITY_NAMES.includes(s.origin)) s.origin = `${s.origin} (${grandparent.name})`;
    // a feat's or species' spells are cast with the ability chosen for them: an ability-named element next to the
    // spell (Magic Initiate's "Wisdom") or above it (a lineage's "Wisdom (High Elf)")
    if (!owner) {
      const named = (x?: Registration) => (x ? ABILITY_NAMES.find((a) => x.name.replace(/^Level \d+:\s*/, "") === a) : undefined);
      s.ability = named(parent) ?? named(all.find((x) => x.parentRegistrationId === parent?.registrationId && x.type !== "Spell" && named(x))) ?? named(grandparent);
    }
    // casts without a slot: Mystic Arcanum's (a spell picked under it), or what the feature granting a species',
    // feat's or background's spell says (its text, then the features above it)
    if (s.level > 0) {
      const above: Registration[] = [];
      for (let a = parent; a && above.length < 4; a = a.parentRegistrationId ? byRegistration.get(a.parentRegistrationId) : undefined) above.push(a);
      if (above.some((a) => /Mystic Arcanum/i.test(a.name))) s.free = ARCANUM;
      else {
        const texts = above.map((a) => {
          const e = entries.get(a.associatedElementId);
          return [plainText(e?.description ?? ""), ...(e?.sheet?.descriptions ?? []).map((d) => d.text)].join(" ");
        });
        if (!owner && !above.some((a) => a.type === "Class" || a.type === "SubClass" || a.type === "Magic Item" || a.type === "Item")) s.free = freeCastFrom(texts, proficiencyBonus);
        // a spell a feature casts with points of a pool (Shadow Arts, the Four Elements' disciplines)
        if (!owner && !s.free) s.poolCast = poolCastFrom(texts, s.name);
      }
    }
    (owner ? owner.casting.spells : otherSpells).push(s);
  }
  function isUnder(registrationId: string, ancestorId: string): boolean {
    for (let a = byRegistration.get(registrationId); a; a = a.parentRegistrationId ? byRegistration.get(a.parentRegistrationId) : undefined) {
      if (a.registrationId === ancestorId) return true;
    }
    return false;
  }

  const owned = summarizeProficiencies(registrations.data?.registrations ?? []);
  const marked = withProficiencies(skills.data.skills, saves.data.savingThrows, registrations.data?.registrations, stat, proficiencyBonus);
  const skillList = marked.skills;

  const primary = classes.data?.classes.find((c) => c.isPrimary) ?? classes.data?.classes[0];
  const classEntry = entries.get(all.find((r) => r.registrationId === primary?.registrationId)?.associatedElementId ?? "");
  const subclass = all.find((r) => r.type === "SubClass")?.name;
  const hitDie = Number(classEntry?.setters.hd?.replace(/\D/g, "")) || null;
  // every class with its hit die, the primary first (its first level gives the die's maximum)
  const classDice = [...(classes.data?.classes ?? [])]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    .map((c) => {
      const entry = entries.get(all.find((r) => r.registrationId === c.registrationId)?.associatedElementId ?? "");
      return { name: c.name, level: c.level, die: Number(entry?.setters.hd?.replace(/\D/g, "")) || hitDie || 8 };
    });
  const multiclass = classDice.length > 1;

  const proficiencies = { armor: [] as string[], weapons: [] as string[], tools: [] as string[] };
  // "Martial Weapons" grants every martial weapon; the sheet lists the group, like Aurora
  const underGroup = (r: Registration) => byRegistration.get(r.parentRegistrationId ?? "")?.type === "Proficiency";
  for (const r of all.filter((r) => r.type === "Proficiency" && !underGroup(r))) {
    if (r.name.startsWith("Armor Proficiency")) proficiencies.armor.push(inner(r.name));
    else if (r.name.startsWith("Weapon Proficiency")) proficiencies.weapons.push(inner(r.name));
    else if (r.name.startsWith("Tool Proficiency")) proficiencies.tools.push(inner(r.name));
  }

  const featureList = (types: (t: string) => boolean) =>
    all.filter((r) => types(r.type)).map(feature).filter((f): f is SheetFeature => f !== null);
  const seen = new Set<string>();
  const dedupe = (list: SheetFeature[]) => list.filter((f) => (seen.has(f.title) ? false : (seen.add(f.title), true)));
  const background = all.find((r) => r.type === "Background Feature");

  const levelless = (name: string) => name.replace(/^Level \d+:\s*/, "");
  const slug = (name: string) => levelless(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // "ac:draconic-resilience" -> "Draconic Resilience (Sorcerer)": the feature and its class, as Aurora names it
  const featureOf = (statistic: string) => {
    const feature = all.find((r) => slug(r.name) === statistic.replace(/^ac:/, ""));
    if (!feature) return undefined;
    const owner = ancestors(feature).find((a) => a.type === "Class");
    return owner ? `${levelless(feature.name)} (${owner.name})` : levelless(feature.name);
  };
  const itemTexts = new Map<string, ItemText>(
    [...batch.data.entries, ...(texts.data?.entries ?? [])].map((e) => [e.id, { name: e.name, description: e.description, source: e.source, setters: e.setters }]),
  );
  // armor class, hit points, initiative, speeds, passive Perception and attacks, by the same rules as the Equipment tab
  const figureInput: SheetFigureInput = {
    abilities: abilities.data.abilityScores,
    statistics: stats.data.statistics,
    has: new Set(batch.data.entries.map((e) => e.auroraId).filter((id): id is string => !!id)),
    registrationNames: all.map((r) => r.name),
    inventory: inventory.data,
    catalog: catalog.data.byId,
    perception: skillList.find((s) => s.name === "Perception")?.calculatedBonus,
    level,
    hitDie,
    classes: classDice,
    hitPointRolls: story.data?.fields.hitPointRolls,
    featureOf,
  };
  const figures = sheetFigures(figureInput);
  const facts = figures.facts;

  // spellcasting pages from the spellcasting worked out by the server
  const magicState = { ...EMPTY_MAGIC, ...(magic.data ?? {}) };
  const order = new Map(all.map((r, i) => [r.registrationId, i]));
  const subclassOf = (c: { className: string | null }) => {
    const owner = all.find((r) => r.type === "Class" && r.name === c.className);
    return owner ? all.find((r) => r.type === "SubClass" && ancestors(r).includes(owner))?.name : undefined;
  };
  // Aurora labels another spell by the species, lineage or feature that gives it ("Tiefling", "High Elf", "Wizard")
  const otherLabel = (s: KnownSpell) => {
    const r = byRegistration.get(s.registrationId);
    let node = r?.parentRegistrationId ? byRegistration.get(r.parentRegistrationId) : undefined;
    // a lineage's spellcasting ability ("Wisdom" under High Elf) gives way to the lineage; a feat's ("Charisma") stays
    while (node && node.type === "Species Feature" && ABILITY_NAMES.includes(node.name) && node.parentRegistrationId) node = byRegistration.get(node.parentRegistrationId);
    if (!node) return "";
    const up = node.parentRegistrationId ? byRegistration.get(node.parentRegistrationId) : undefined;
    const from = node.type === "Species Feature" && up && (up.type === "Species" || up.type === "Race") ? up.name : levelless(node.name);
    // its casts without a slot, on the printed line too: "Faerie Fire (Drow, 1/Long Rest)"
    const free = otherSpells.find((x) => x.name === s.name && x.free)?.free;
    return free ? `${from}, ${freeCastUsage(free)}` : from;
  };
  const spellName = (id: string) => {
    const f = spellIndex.byId?.get(id);
    return f ? { name: f.name, level: f.level ?? 0 } : undefined;
  };
  const spellPages = sheetSpellPages(casting.data, magicState, spellName, { subclassOf, otherLabel, order: (s) => order.get(s.registrationId) ?? 0 });

  // spell cards: every spell the character has (with the origins worked out above) and the ones it has prepared
  const cardSpells: SheetSpell[] = [];
  const carded = new Set<string>();
  for (const sp of [...casters.flatMap((c) => c.casting.spells), ...otherSpells]) {
    if (carded.has(`${sp.name}|${sp.level}`)) {
      const kept = cardSpells.find((x) => x.name === sp.name && x.level === sp.level);
      if (kept && sp.free && !kept.free) kept.free = sp.free;
      continue;
    }
    carded.add(`${sp.name}|${sp.level}`);
    cardSpells.push(sp);
  }
  for (const c of casting.data.casters) {
    for (const id of magicState.prepared[c.name] ?? []) {
      const entry = entries.get(id) ?? texts.data?.entries.find((e) => e.id === id);
      if (!entry) continue;
      const sp = spellFromEntry(entry, `Prepared (${c.name})`);
      if (carded.has(`${sp.name}|${sp.level}`)) continue;
      carded.add(`${sp.name}|${sp.level}`);
      cardSpells.push(sp);
    }
  }
  cardSpells.sort((x, y) => x.level - y.level || x.name.localeCompare(y.name));

  const sheet: SheetData = {
    name: details.data.character.name,
    player: details.data.character.playerName ?? "",
    portraitUrl: details.data.character.portraitUrl,
    level,
    classLine: `Level ${level} ${top("Species")} ${multiclass ? classDice.map((c) => `${c.name} ${c.level}`).join(" / ") : (primary?.name ?? "")}${subclass ? `, ${subclass}` : ""}`.replace(/\s+/g, " ").trim(),
    background: top("Background"),
    alignment: top("Alignment"),
    deity: top("Deity"),
    subclass: subclass ?? "",
    proficiencyBonus,
    abilities: abilities.data.abilityScores,
    saves: marked.saves,
    skills: skillList,
    passivePerception: figures.passivePerception,
    initiative: figures.initiative,
    initiativeAdvantage: figures.initiativeAdvantage,
    speeds: figures.speeds,
    vision: unique(all.filter((r) => r.type === "Vision").map((r) => r.name)),
    armorClass: figures.armorClass,
    armor: figures.armor,
    attacks: figures.attacks,
    attackModes: figures.attackModes,
    equipment: sheetEquipment(inventory.data, catalog.data.byId, facts, itemTexts),
    itemCards: sheetItemCards(inventory.data, catalog.data.byId, itemTexts),
    items: sheetItems(inventory.data, catalog.data.byId, itemTexts).map((i) => ({
      ...i,
      spells: (itemSpellRefs.get(i.entryId) ?? []).flatMap((ref) => {
        const entry = itemSpellTexts.data?.entries.find((e) => e.id === ref.spellId);
        return entry ? [{ ...ref, spell: spellFromEntry(entry, i.name) }] : [];
      }),
    })),
    rageDamage: stat("barbarian-rage:damage") ?? 0,
    companions: companionsOf(
      [...new Map(all.map((r) => entries.get(r.associatedElementId)).filter((e): e is BatchEntry => !!e).map((e) => [e.id, e] as const)).values()],
      stat,
    ),
    spellBonus,
    unarmedBonus: unarmedBonus(
      stats.data.statistics,
      sheetItems(inventory.data, catalog.data.byId, itemTexts).map((i) => {
        const r = resolve(inventory.data!.items.find((e) => e.id === i.entryId)!, catalog.data!.byId);
        return { ...i, enhancement: r.item?.magic?.enhancement ?? null, weaponOrArmor: !!(r.weapon || r.armor) };
      }),
    ),
    unarmedFightingDie: stat("unarmed-fighting:size") || undefined,
    spellPages,
    cardSpells,
    proficiencySummary: owned,
    proficienciesInOrder: summarizeProficiencies(registrations.data?.registrations ?? [], "gained"),
    attacksPerAction: figures.attacksPerAction,
    defenses: defenses.data ?? { resistances: [], immunities: [], vulnerabilities: [] },
    classLevels: classDice.map((c) => ({ name: c.name, level: c.level })),
    hitDice: multiclass ? classDice.map((c) => `${c.level}d${c.die}`).join(" + ") : hitDie ? `${level}d${hitDie}` : "",
    hitDie,
    hitDicePools: [...classDice.reduce((m, c) => m.set(c.die, (m.get(c.die) ?? 0) + c.level), new Map<number, number>())]
      .map(([sides, count]) => ({ sides, count }))
      .sort((a, b) => b.sides - a.sides),
    edition: classEntry?.rules ?? rulesOf(classEntry?.source),
    hitPoints: figures.hitPoints,
    proficiencies: { armor: unique(proficiencies.armor), weapons: unique(proficiencies.weapons), tools: unique(proficiencies.tools) },
    languages: unique(all.filter((r) => r.type === "Language").map((r) => r.name)),
    speciesTraits: dedupe(
      all
        .filter((r) => r.type === "Species Feature" && ancestors(r).some((a) => a.type === "Species" || a.type === "Race"))
        .map(feature)
        .filter((f): f is SheetFeature => f !== null),
    ),
    features: dedupe(featureList((t) => FEATURE_TYPES.has(t))),
    backgroundFeature: background ? feature(background) : null,
    spellcasting: casters.map((c) => c.casting),
    otherSpells,
    story: story.data?.fields ?? {},
  };
  return {
    isLoading: false,
    error: null,
    explain: (key: string) => traceSheetFigure(figureInput, key),
    data: { ...sheet, attacks: withUnarmedStrike(sheet) },
  };
}

/**
 * The sheet's attacks with the Unarmed Strike row: first for a monk, Unarmed Fighting or an item that improves it,
 * otherwise last (the printed sheet's four rows may then leave it out). Battle Action Simulator figures alike.
 */
export function withUnarmedStrike(sheet: SheetData): SheetAttackLine[] {
  const mod = (a: string) => sheet.abilities.find((x) => x.abbreviation === a)?.calculatedModifier ?? 0;
  const strike = unarmedStrike({
    str: mod("STR"),
    dex: mod("DEX"),
    proficiencyBonus: sheet.proficiencyBonus,
    features: sheet.features,
    bonus: sheet.unarmedBonus,
    unarmedFightingDie: sheet.unarmedFightingDie,
    unarmored: sheet.armor ? !sheet.armor.armorKind && !sheet.armor.hasShield : undefined,
  });
  const row = unarmedStrikeRow(strike);
  const weapons = sheet.attacks.filter((a) => !a.unarmed);
  return unarmedStrikeLeads(strike) ? [row, ...weapons] : [...weapons, row];
}
