import type { CustomItemBonus } from "./custom-bonuses";
import { abilityModifier, attackKey, calculated, fixed, fromContent, TraceBuilder, userSupplied, type TraceRecorder } from "./trace";

/*
 * Inventory rules: pure functions over the item catalog (GET /api/elements/items) and a character's inventory,
 * with no React or network, so they are unit tested (items.test.ts). Aurora is the reference: an item's figures
 * come from its base item when it is a magic item made from one ("Weapon, +1" on a longsword), what it adds while
 * active comes through the rules engine (the server registers active items that have rules).
 */

// ---- the catalog (as the server sends it: fields that are empty or false are left out)

export interface MagicInfo {
  rarity?: string | null;
  attunement?: boolean;
  attunementBy?: string | null;
  charges?: number | null;
  cursed?: boolean;
  enhancement?: number | null;
}

export interface WeaponInfo {
  damage: string;
  damageType?: string | null;
  versatile?: string | null;
  range?: string | null;
  properties?: string[];
  martial?: boolean;
  ranged?: boolean;
  proficiencyId?: string | null;
  ammunitionId?: string | null;
  /** the 2024 weapon mastery ("Vex"), shown with the properties as on Aurora's sheet */
  mastery?: string | null;
}

export interface ArmorInfo {
  kind: "Light" | "Medium" | "Heavy" | "Shield";
  armorClass: number;
  strengthRequirement?: number | null;
  stealthDisadvantage?: boolean;
  proficiencyId?: string | null;
}

export interface ItemInfo {
  id: string;
  name: string;
  elementType: string;
  source?: string | null;
  auroraId: string;
  categories: string[];
  magic?: MagicInfo | null;
  buildOption?: boolean;
  hidden?: boolean;
  weight?: number;
  excludeEncumbrance?: boolean;
  cost?: number | null;
  currency?: string | null;
  stackable?: boolean;
  valuable?: boolean;
  slot?: string | null;
  weapon?: WeaponInfo | null;
  armor?: ArmorInfo | null;
  base?: { kind: "Weapon" | "Armor"; rule: string; nameFormat?: string | null } | null;
  container?: { capacityLb?: number | null; weightless?: boolean; detached?: boolean } | null;
  hasRules?: boolean;
  effects?: string[];
}

// ---- a character's inventory (GET/PUT /api/characters/{id}/inventory)

export interface CustomItem {
  category?: string | null;
  weight?: number | null;
  description?: string | null;
  magic?: boolean;
  rarity?: string | null;
  attunement?: boolean;
  container?: boolean;
  capacity?: number | null;
  /** a picture of it (a campaign magic item's) */
  imageUrl?: string | null;
  /** where it comes from, for its card (the campaign that gave it) */
  source?: string | null;
  /**
   * what it adds while active (equipped, or attuned when it needs attunement), applied by the server like an item's
   * rules (lib/rules/custom-bonuses.ts); left out of a save, the server keeps the ones stored, [] removes them
   */
  bonuses?: CustomItemBonus[] | null;
}

export interface InventoryEntry {
  id: string;
  elementId?: string | null;
  baseElementId?: string | null;
  /** the player's own name for it */
  name?: string | null;
  quantity: number;
  equipped?: string | null;
  containerId?: string | null;
  stored?: boolean;
  attuned?: boolean;
  chargesUsed?: number;
  card?: boolean;
  /** its place in the sheet's attack list (Aurora's displayed attacks), or null */
  attack?: number | null;
  /**
   * the ability its attacks use, as the player chose it (a Pact of the Blade or Hex Warrior weapon's Charisma,
   * Shillelagh's Wisdom, a Battle Smith's Intelligence); null or left out: the rules' own (weaponLine)
   */
  ability?: Ability | null;
  /** a picture of this one (the item card the DM handed over with it) */
  imageUrl?: string | null;
  notes?: string | null;
  custom?: CustomItem | null;
  /** set by the server while the item is active and has rules */
  registrationId?: string | null;
}

export const COINS = ["cp", "sp", "ep", "gp", "pp"] as const;
export type Coin = (typeof COINS)[number];
export const COIN_NAMES: Record<Coin, string> = { cp: "Copper", sp: "Silver", ep: "Electrum", gp: "Gold", pp: "Platinum" };

export interface Inventory {
  version?: number;
  /** goes up with every save; a save names the revision it started from (see useSaveInventory) */
  revision?: number;
  items: InventoryEntry[];
  coins: Partial<Record<Coin, number>>;
  treasure?: string | null;
  questItems?: string | null;
  /** attacks no item stands behind (Aurora's Manage → Attacks); left out of a save, the server keeps them */
  customAttacks?: CustomAttack[] | null;
  /** Deleted attack identifiers are not restored by Aurora reimports. */
  removedAttackIds?: string[] | null;
}

/** An attack written by hand, kept as written: an artificer's armor attack, a natural weapon. */
export interface CustomAttack {
  /** User edits take precedence over subsequent Aurora imports. */
  edited?: boolean;
  /** Stable identifier (Aurora's identifier for imported attacks). */
  id: string;
  name: string;
  range?: string | null;
  /** "+7 vs AC" */
  toHit?: string | null;
  damage?: string | null;
  ability?: string | null;
  description?: string | null;
  /** its place in the attack list, numbered together with the entries' `attack` */
  place?: number | null;
}

export type Catalog = ReadonlyMap<string, ItemInfo>;

/** An inventory entry with its catalog items worked out. */
export interface Resolved {
  entry: InventoryEntry;
  item?: ItemInfo;
  base?: ItemInfo;
  /** the base is the one the magic item names outright, not one picked for this entry: it gives figures, not the name */
  baseImplied: boolean;
  name: string;
  /** weight of one, in pounds */
  weight: number;
  categories: string[];
  magic: boolean;
  requiresAttunement: boolean;
  weapon?: WeaponInfo | null;
  armor?: ArmorInfo | null;
  container: { capacity: number | null; weightless: boolean; detached: boolean } | null;
}

/**
 * Whether a weapon is used at range: the catalog says so, or it shoots something and is not thrown. Firearms come
 * without the flag (their first Aurora category is ID_INTERNAL_WEAPON_CATEGORY_FIREARM, not …_MARTIAL_RANGED), the
 * 2024 Musket and Pistol with the Ammunition property, the Dungeon Master's Guide's with only a range. The hoopak, a
 * finesse melee stick with a sling at one end, has a range too and stays a melee weapon.
 */
export function isRangedWeapon(w: WeaponInfo): boolean {
  const p = w.properties ?? [];
  return !!w.ranged || ((p.includes("Ammunition") || !!w.range) && !p.includes("Thrown") && !p.includes("Finesse"));
}

const withRanged = (w: WeaponInfo | null | undefined) => (w && !w.ranged && isRangedWeapon(w) ? { ...w, ranged: true } : w);

/** A magic weapon with figures of its own (a homebrew dagger doing 1d6, a javelin that flies 60/150 ft., a longsword that is light) has its base's others. */
const ownFigures = (own: WeaponInfo, base: WeaponInfo): WeaponInfo => ({
  ...base,
  damage: own.damage,
  damageType: own.damageType ?? base.damageType,
  versatile: own.versatile ?? base.versatile,
  range: own.range ?? base.range,
  properties: [...new Set([...(base.properties ?? []), ...(own.properties ?? [])])],
});

export function resolve(entry: InventoryEntry, catalog: Catalog): Resolved {
  const item = entry.elementId ? catalog.get(entry.elementId) : undefined;
  const chosen = entry.baseElementId ? catalog.get(entry.baseElementId) : undefined;
  // a magic item that names its weapon or armor outright (a homebrew dagger's "Dagger") is that weapon even
  // when no base was picked for it (the DM gave it, a trade): its finesse, damage type, range and proficiency
  const implied = chosen ? undefined : namedBase(item, catalog);
  const base = chosen ?? implied;
  const custom = entry.custom ?? undefined;
  // a magic item's own weight is all of it (a Staff of Fire weighs 4 lb., quarterstaff and all); without one it weighs
  // what it is made from does ("Weapon, +1")
  const weight = custom?.weight ?? (item?.weight || base?.weight || 0);
  const container = item?.container
    ? { capacity: item.container.capacityLb ?? null, weightless: !!item.container.weightless, detached: !!item.container.detached }
    : custom?.container
      ? { capacity: custom.capacity ?? null, weightless: false, detached: false }
      : null;
  return {
    entry,
    item,
    base,
    baseImplied: !!implied,
    name: displayName(entry, item, chosen),
    weight,
    categories: item ? [...new Set([...item.categories, ...(base?.categories ?? [])])] : custom?.category ? [custom.category] : ["Adventuring Gear"],
    magic: !!item?.magic || !!custom?.magic,
    requiresAttunement: !!item?.magic?.attunement || !!custom?.attunement,
    weapon: withRanged(base?.weapon && item?.weapon ? ownFigures(item.weapon, base.weapon) : (base?.weapon ?? item?.weapon)),
    armor: base?.armor ?? item?.armor,
    container,
  };
}

/** An entry's name as lists show it (the player's own, else the generated one). */
export const generatedNameOf = (r: Resolved) => displayName({ ...r.entry, name: null }, r.item, r.baseImplied ? undefined : r.base);

const namedBases = new WeakMap<Catalog, Map<string, ItemInfo | undefined>>();

/**
 * The plain weapon or armor a magic item names outright ("Dagger", "Plate"), as the server's base candidates match it;
 * the 2024 book's when both books have it (the same figures, and its mastery). A magic shield's rule names Aurora's
 * shield group (ID_INTERNAL_ARMOR_GROUP_SHIELD), which holds one shield: that Shield. None for any other rule over
 * categories (ID_…: "Weapon, +1", "Armor of Resistance"), where the player picks one.
 */
export function namedBase(item: ItemInfo | undefined, catalog: Catalog): ItemInfo | undefined {
  const rule = item?.base?.rule?.trim();
  const shieldGroup = item?.base?.kind === "Armor" && rule === "ID_INTERNAL_ARMOR_GROUP_SHIELD";
  if (!item?.base || !rule || (rule.includes("ID_") && !shieldGroup)) return undefined;
  const key = `${item.base.kind}:${rule.toLowerCase()}`;
  let cache = namedBases.get(catalog);
  if (!cache) namedBases.set(catalog, (cache = new Map()));
  if (cache.has(key)) return cache.get(key);
  if (shieldGroup) {
    const shields = [...catalog.values()].filter((i) => !i.magic && i.armor?.kind === "Shield" && i.name.trim().toLowerCase() === "shield");
    const shield = shields.find((i) => i.source === "Player’s Handbook (2024)") ?? shields[0];
    cache.set(key, shield);
    return shield;
  }
  const name = rule.toLowerCase();
  const found = [...catalog.values()].filter((i) => {
    if (i.magic || (item.base!.kind === "Weapon" ? !i.weapon : !i.armor)) return false;
    const n = i.name.toLowerCase();
    return n === name || n === `${name} armor` || n.startsWith(`${name} (`);
  });
  const pick = found.find((i) => i.source === "Player’s Handbook (2024)") ?? found[0];
  cache.set(key, pick);
  return pick;
}

/** The player's name, else Aurora's name-format with the base item ("Flame Tongue Longsword", "Longsword +1"). */
export function displayName(entry: InventoryEntry, item?: ItemInfo, base?: ItemInfo): string {
  if (entry.name?.trim()) return entry.name.trim();
  if (!item) return "Unnamed item";
  if (base && item.base?.nameFormat) {
    return item.base.nameFormat
      .replace("{{parent}}", base.name)
      .replace("{{enhancement}}", String(item.magic?.enhancement ?? ""))
      .replace(/\s+/g, " ")
      .trim();
  }
  if (base) return `${item.name} (${base.name})`;
  return item.name;
}

// ---- where things are, and what they weigh

/** Whether the entry is with the character: not stored, and not inside a stored or detached (mount) container. */
export function isCarried(entry: InventoryEntry, entries: ReadonlyMap<string, Resolved>): boolean {
  const seen = new Set<string>();
  for (let at: InventoryEntry | undefined = entry; at; at = at.containerId ? entries.get(at.containerId)?.entry : undefined) {
    if (seen.has(at.id)) return false;
    seen.add(at.id);
    if (at.stored) return false;
    if (at !== entry && entries.get(at.id)?.container?.detached) return false;
  }
  return true;
}

/** Whether the entry's weight counts toward what the character carries. */
export function countsTowardWeight(entry: InventoryEntry, entries: ReadonlyMap<string, Resolved>): boolean {
  if (!isCarried(entry, entries)) return false;
  const self = entries.get(entry.id);
  if (self?.item?.excludeEncumbrance) return false;
  // inside a weightless container (Bag of Holding) at any depth: only the bag weighs
  for (let at = entry.containerId ? entries.get(entry.containerId) : undefined; at; at = at.entry.containerId ? entries.get(at.entry.containerId) : undefined) {
    if (at.container?.weightless) return false;
  }
  return true;
}

export interface WeightSummary {
  carried: number;
  coins: number;
  capacity: number;
  pushDragLift: number;
  encumbered: boolean;
  /** container entry id → pounds inside (for capacity warnings) */
  contents: Map<string, number>;
  /** containers holding more than they can */
  overfull: string[];
}

const round = (n: number) => Math.round(n * 100) / 100;

const SIZES = ["TINY", "SMALL", "MEDIUM", "LARGE", "HUGE", "GARGANTUAN", "COLOSSAL"].map((s) => `ID_SIZE_${s}`);
const MEDIUM = SIZES.indexOf("ID_SIZE_MEDIUM");

/**
 * What a creature's size makes of its carrying capacity: Tiny halves it, Small and Medium leave it, each size above
 * doubles it. Powerful Build and its like count one size larger (nothing for a Small creature); the Totem Warrior's bear
 * doubles it.
 */
export function carryingMultiplier(has: ReadonlySet<string>): number {
  const size = SIZES.findIndex((s) => has.has(s));
  const counted = (size < 0 ? MEDIUM : size) + (has.has("ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_COUNTS_AS_LARGER") ? 1 : 0);
  return (counted === 0 ? 0.5 : 2 ** Math.max(0, counted - MEDIUM)) * (has.has("ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_DOUBLED") ? 2 : 1);
}

/**
 * Carried weight (items that count, plus coins at 50 to the pound) against a carrying capacity of STR × 15, times what
 * the creature's size makes of it (carryingMultiplier).
 */
export function weight(inventory: Inventory, catalog: Catalog, strength: number, multiplier = 1): WeightSummary {
  const entries = new Map(inventory.items.map((e) => [e.id, resolve(e, catalog)]));
  let carried = 0;
  const contents = new Map<string, number>();
  for (const r of entries.values()) {
    const total = r.weight * r.entry.quantity;
    if (countsTowardWeight(r.entry, entries)) carried += total;
    if (r.entry.containerId) contents.set(r.entry.containerId, (contents.get(r.entry.containerId) ?? 0) + total);
  }
  const coins = COINS.reduce((n, k) => n + (inventory.coins[k] ?? 0), 0) / 50;
  const capacity = strength * 15 * multiplier;
  const overfull = [...contents.entries()]
    .filter(([id, lb]) => {
      const capacity = entries.get(id)?.container?.capacity;
      return capacity !== null && capacity !== undefined && lb > capacity;
    })
    .map(([id]) => id);
  return {
    carried: round(carried + coins),
    coins: round(coins),
    capacity,
    pushDragLift: capacity * 2,
    encumbered: carried + coins > capacity,
    contents,
    overfull,
  };
}

// ---- equipping and attunement

/** Where an item can be equipped, from Aurora's slot and what it is. */
export function equipSlots(r: Resolved): string[] {
  if (r.armor?.kind === "Shield") return ["Off Hand"];
  if (r.armor) return ["Armor"];
  if (r.weapon) {
    const properties = r.weapon.properties ?? [];
    if (properties.includes("Two-Handed")) return ["Two-Handed"];
    return properties.includes("Versatile") ? ["Main Hand", "Off Hand", "Two-Handed"] : ["Main Hand", "Off Hand"];
  }
  const slot = r.base?.slot ?? r.item?.slot;
  if (slot === "onehand" || slot === "onehand,secondary") return ["Main Hand", "Off Hand"];
  if (slot === "twohand") return ["Two-Handed"];
  if (r.magic || (slot && slot !== "misc" && slot !== "companion")) return ["Worn"];
  return [];
}

/**
 * Whether an item is active: equipped (worn or held), and attuned when it needs attunement (Aurora applies an item's
 * rules only then): an attuned cloak in the pack does nothing. Only an item with no place to be worn at all (no
 * equip slot) is active once attuned; every magic item has one ("Worn"), so in practice attuned items are equipped.
 */
export function isActive(r: Resolved): boolean {
  if (r.requiresAttunement) return !!r.entry.attuned && (!!r.entry.equipped || equipSlots(r).length === 0);
  return !!r.entry.equipped;
}

export interface EquipProblems {
  hands: number;
  armor: number;
  shields: number;
  attuned: number;
  attunementMax: number;
  messages: string[];
}

/** What does not add up: more than two hands, two suits of armor, too many attuned items. */
export function equipProblems(inventory: Inventory, catalog: Catalog, attunementMax = 3): EquipProblems {
  const resolved = inventory.items.map((e) => resolve(e, catalog));
  const equipped = resolved.filter((r) => r.entry.equipped);
  const hands = equipped.reduce((n, r) => n + (r.entry.equipped === "Two-Handed" ? 2 : r.entry.equipped === "Main Hand" || r.entry.equipped === "Off Hand" ? 1 : 0), 0);
  const armor = equipped.filter((r) => r.entry.equipped === "Armor").length;
  const shields = equipped.filter((r) => r.armor?.kind === "Shield").length;
  const attuned = resolved.filter((r) => r.entry.attuned).length;
  const messages: string[] = [];
  if (hands > 2) messages.push(`Holding items in ${hands} hands; you have two.`);
  if (armor > 1) messages.push("Wearing more than one suit of armor.");
  if (shields > 1) messages.push("Carrying more than one shield.");
  if (attuned > attunementMax) messages.push(`Attuned to ${attuned} items; the limit is ${attunementMax}.`);
  return { hands, armor, shields, attuned, attunementMax, messages };
}

// ---- armor class and attacks

/** The abilities a weapon's attacks can use, in the sheet's order. */
export const ABILITIES = ["STR", "DEX", "CON", "INT", "WIS", "CHA"] as const;
export type Ability = (typeof ABILITIES)[number];
export const ABILITY_NAMES: Record<Ability, string> = { STR: "Strength", DEX: "Dexterity", CON: "Constitution", INT: "Intelligence", WIS: "Wisdom", CHA: "Charisma" };

/** What the rules need from the character. */
export interface CharacterFacts {
  mod: (ability: Ability) => number;
  proficiencyBonus: number;
  /** a statistic's total (the server's statistics, names like "ac:misc") */
  stat: (name: string) => number | undefined;
  statNames: string[];
  /** where a statistic's value comes from, as the server names it ("Level 3: Draconic Resilience"), when known */
  statSource?: (name: string) => string | undefined;
  /** Aurora ids of every element the character has (weapon proficiencies) */
  has: ReadonlySet<string>;
}

export interface ArmorClass {
  total: number;
  /** without armor: the statistic of the feature whose calculation wins ("ac:draconic-resilience"), if any */
  calculation?: string;
  /** without armor, when the winning calculation is only known as Aurora's ac:calculation: the feature it comes from */
  calculationSource?: string;
  /** how it adds up, for the info card */
  parts: { label: string; value: number }[];
  armor?: Resolved;
  shield?: Resolved;
  stealthDisadvantage: boolean;
}

// statistics that are not an unarmored calculation of their own
const NOT_A_CALCULATION = /^ac:(misc|shield|calculation|armored)(:|$)/;

/**
 * Armor class, like Aurora: worn armor (DEX capped by its kind: light none, medium 2 or ac:armored:dexterity:cap,
 * heavy none) or the best unarmored calculation (10 + DEX, or a feature's own, such as ac:draconic-resilience;
 * monk-style ones need no shield either), plus the shield, plus magic from active items through the statistics
 * (ac:armored:enhancement for magic armor, ac:shield for a magic shield, ac:misc for a Cloak of Protection).
 * With a recorder, it writes down the "armor-class" trace: the calculations weighed and left out with it.
 */
export function armorClass(inventory: Inventory, catalog: Catalog, c: CharacterFacts, trace?: TraceRecorder): ArmorClass {
  const resolved = inventory.items.map((e) => resolve(e, catalog));
  const armor = resolved.find((r) => r.entry.equipped === "Armor" && r.armor && r.armor.kind !== "Shield");
  const shield = resolved.find((r) => r.entry.equipped && r.armor?.kind === "Shield");
  const dex = c.mod("DEX");
  const parts: { label: string; value: number }[] = [];
  let calculation: string | undefined;
  let calculationSource: string | undefined;
  const t = trace?.begin("armor-class", "Armor class");

  if (armor?.armor) {
    parts.push({ label: armor.name, value: armor.armor.armorClass });
    t?.start(armor.armor.armorClass, armor.name, fromContent(armor.name, "Armor", armor.base?.id ?? armor.item?.id));
    const cap = armor.armor.kind === "Heavy" ? 0 : armor.armor.kind === "Medium" ? (c.stat("ac:armored:dexterity:cap") ?? 2) : Infinity;
    const fromDex = Math.min(dex, cap);
    if (armor.armor.kind !== "Heavy") parts.push({ label: cap === Infinity ? "Dexterity" : `Dexterity (max ${cap})`, value: fromDex });
    if (armor.armor.kind === "Heavy") t?.note(`${armor.name} is heavy armor: Dexterity does not count.`);
    else if (cap === Infinity) t?.add(fromDex, "Dexterity", abilityModifier("DEX"));
    else
      t?.add(
        fromDex,
        `Dexterity (max ${cap})`,
        undefined,
        new TraceBuilder("armor-class:dexterity", `Dexterity (max ${cap})`)
          .start(dex, "Dexterity modifier", abilityModifier("DEX"))
          .minimum(cap, `${armor.armor.kind} armor counts at most +${cap}`, c.stat("ac:armored:dexterity:cap") !== undefined ? calculated("ac:armored:dexterity:cap") : fixed("Medium armor"))
          .finish(fromDex),
      );
    const enhancement = c.stat("ac:armored:enhancement") ?? 0;
    if (enhancement) parts.push({ label: "Magic armor", value: enhancement });
    if (enhancement) t?.add(enhancement, "Magic armor", calculated("ac:armored:enhancement"));
  } else {
    const label = (n: string) => n.slice(3).replace(/-/g, " ").replace(/^\w/, (x) => x.toUpperCase());
    const calculations = c.statNames.filter((n) => n.startsWith("ac:") && !NOT_A_CALCULATION.test(n));
    // a monk's or bladesinger's defense needs no shield
    for (const n of calculations.filter((n) => shield && /monk|dazzling/.test(n)))
      t?.exclude("condition-not-met", c.stat(n) ?? 0, label(n), `It needs no shield, and ${shield!.name} is held.`, calculated(n));
    const options = calculations
      .filter((n) => !shield || !/monk|dazzling/.test(n))
      .map((n) => ({ label: label(n), value: c.stat(n) ?? 0, statistic: n as string | undefined, source: undefined as string | undefined }));
    // Aurora's ac:calculation: the best of the calculations the character's rules name, whatever their statistic is
    // called ("armor-casing:ac" of an autognome, a tortle's or loxodon's natural armor); the server applies their
    // conditions (no armor, no shield). Last, so a calculation already listed by name keeps its name on a tie.
    const acCalculation = c.stat("ac:calculation");
    if (acCalculation !== undefined) {
      const source = c.statSource?.("ac:calculation")?.replace(/^Level \d+:\s*/, "");
      options.push({ label: source ?? "Natural armor", value: acCalculation, statistic: "ac:calculation", source: source ?? "Natural armor" });
    }
    const unarmored = { label: "Unarmored (10 + Dexterity)", value: 10 + dex, statistic: undefined as string | undefined, source: undefined as string | undefined };
    const best = options.reduce((a, b) => (b.value > a.value ? b : a), unarmored);
    parts.push({ label: best.label, value: best.value });
    calculation = best.statistic;
    calculationSource = best.source;
    if (best === unarmored)
      t?.start(best.value, best.label, undefined, new TraceBuilder("armor-class:unarmored", best.label).start(10, "Unarmored", fixed("Unarmored")).add(dex, "Dexterity modifier", abilityModifier("DEX")).finish(best.value));
    else t?.start(best.value, best.label, calculated(best.statistic!));
    // the calculations weighed: a lower one is left out; an equal one (ac:calculation is the best of the named ones,
    // so it often names the winner again) is the same figure, not an alternative
    for (const o of [unarmored, ...options].filter((o) => o !== best)) {
      if (o.value < best.value) t?.exclude("lower-alternative", o.value, o.label, `${best.label} gives ${best.value}.`, o.statistic ? calculated(o.statistic) : fixed("Unarmored"));
      else t?.note(`${o.label} gives the same ${o.value}.`);
    }
  }
  if (shield?.armor) {
    parts.push({ label: shield.name, value: shield.armor.armorClass });
    t?.add(shield.armor.armorClass, shield.name, fromContent(shield.name, "Armor", shield.base?.id ?? shield.item?.id));
    // a whole magic shield's own rule puts its +2 in ac:shield too, so only what is above it is magic; a magic
    // shield made from a base shield ("Shield, +1") registers only its magic (+1), the base's +2 coming from here
    const total = c.stat("ac:shield");
    const magic = total === undefined ? 0 : shield.base ? total : total - shield.armor.armorClass;
    if (magic > 0) parts.push({ label: "Magic shield", value: magic });
    if (magic > 0) t?.add(magic, shield.base ? "Magic shield" : `Magic shield (ac:shield ${total} less the shield's own ${shield.armor.armorClass})`, calculated("ac:shield"));
  }
  const misc = c.stat("ac:misc") ?? 0;
  if (misc) parts.push({ label: "Other bonuses", value: misc });
  if (misc) t?.add(misc, "Other bonuses", calculated("ac:misc"));

  const total = parts.reduce((n, p) => n + p.value, 0);
  t?.finish(total);
  return {
    total,
    parts,
    armor,
    shield,
    // mithral armor, an Infiltrator's armor: none, whatever armor it is
    stealthDisadvantage: !!armor?.armor?.stealthDisadvantage && !c.has.has("ID_INTERNAL_GRANTS_IGNORE_STEALTH_DISADVANTAGE"),
    calculation,
    calculationSource,
  };
}

export interface Attack {
  entryId: string;
  name: string;
  range: string;
  toHit: number;
  attack: string;
  damage: string;
  properties: string[];
  proficient: boolean;
  /** written by hand (a custom attack): its figures are shown as written, not worked out */
  custom?: boolean;
}

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Fighting styles that change an attack by how the weapon is held (Aurora gives these no numbers to add). */
const STYLES = {
  // Dueling's +2 is added here for both: the 2024 feat has no rule of its own, and the 2014 fighting style's rule
  // (melee:damage +2) is commented out in Aurora's content (class-fighter.xml), so the server never adds it
  dueling: ["ID_WOTC_PHB_CLASS_FEATURE_FIGHTINGSTYLE_DUELING", "ID_WOTC_PHB24_FEAT_DUELING"],
  greatWeapon2014: ["ID_WOTC_PHB_CLASS_FEATURE_FIGHTINGSTYLE_GREAT_WEAPON_FIGHTING"],
  greatWeapon2024: ["ID_WOTC_PHB24_FEAT_GREAT_WEAPON_FIGHTING"],
  thrown: ["ID_WOTC_TCOE_CLASS_FEATURE_FIGHTING_STYLE_THROWN_WEAPON_FIGHTING", "ID_WOTC_PHB24_FEAT_THROWN_WEAPON_FIGHTING"],
  twoWeapon: ["ID_WOTC_PHB_CLASS_FEATURE_FIGHTINGSTYLE_TWOWEAPON_FIGHTING", "ID_WOTC_PHB24_FEAT_TWOWEAPON_FIGHTING"],
};
const hasAny = (c: CharacterFacts, ids: string[]) => ids.some((id) => c.has.has(id));
/** How many weapons other than this one are in the character's hands (equipped, not worn as armor). */
const otherHeldWeapons = (weapons: Resolved[], r: Resolved) =>
  weapons.filter((x) => x !== r && x.entry.equipped && x.entry.equipped !== "Armor" && x.weapon).length;

/**
 * Whether the character has picked a weapon's mastery (2024 Weapon Mastery: one element per weapon and property,
 * "…_MASTERY_PROPERTY_DAGGER_NICK", "…_CROSSBOW_HAND_VEX").
 */
export function knowsMastery(c: CharacterFacts, weaponName: string, mastery: string | null | undefined): boolean {
  if (!mastery) return false;
  const words = weaponName.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  const end = `_${mastery.toUpperCase().replace(/[^A-Z]+/g, "_")}`;
  for (const id of c.has) if (id.includes("_MASTERY_PROPERTY_") && id.endsWith(end) && words.every((w) => id.includes(`_${w}`))) return true;
  return false;
}

// ---- Martial Arts: a monk's weapons

/** The Martial Arts feature of each edition, by its Aurora id: the edition decides which weapons are monk weapons. */
const MARTIAL_ARTS = { "2024": "ID_WOTC_PHB24_CLASS_FEATURE_MONK_MARTIAL_ARTS", "2014": "ID_WOTC_PHB_CLASS_FEATURE_MONK_MARTIAL_ARTS" } as const;

/**
 * A monk weapon, by the edition of the character's Martial Arts. 2024 (Player's Handbook 2024, Monk): Simple Melee
 * weapons and Martial Melee weapons that have the Light property. 2014 (Player's Handbook, Monk): shortswords and
 * simple melee weapons that have neither the Two-Handed nor the Heavy property.
 */
function isMonkWeapon(r: Resolved, edition: keyof typeof MARTIAL_ARTS): boolean {
  const w = r.weapon;
  if (!w || w.ranged) return false;
  const p = w.properties ?? [];
  if (edition === "2024") return !w.martial || p.includes("Light");
  return (r.base ?? r.item)?.name.trim().toLowerCase() === "shortsword" || (!w.martial && !p.includes("Two-Handed") && !p.includes("Heavy"));
}

/**
 * The Martial Arts die (6, 8…) this weapon's attacks roll in place of its own damage, with the better of Strength and
 * Dexterity, or nothing. Both editions give it while the monk is wielding only monk weapons and wears no armor and
 * no shield: this weapon must be a monk weapon, and so must every other weapon in hand.
 */
function martialArtsDie(r: Resolved, c: CharacterFacts, entries: ReadonlyMap<string, Resolved>): number | undefined {
  const edition = c.has.has(MARTIAL_ARTS["2024"]) ? "2024" : c.has.has(MARTIAL_ARTS["2014"]) ? "2014" : undefined;
  const die = c.stat("martial-arts:dice");
  if (!edition || !die || !isMonkWeapon(r, edition)) return undefined;
  const held = [...entries.values()].filter((x) => x.entry.equipped && !x.entry.stored);
  if (held.some((x) => x.armor)) return undefined; // worn armor or a shield
  const inHand = held.filter((x) => x !== r && x.weapon && x.entry.equipped !== "Worn");
  return inHand.every((x) => isMonkWeapon(x, edition)) ? die : undefined;
}

/** The damage dice with the Martial Arts die in place of a single smaller die ("1d6" and an 8 → "1d8"). */
function withMartialArtsDie(dice: string, die: number | undefined): string {
  const one = /^1d(\d+)$/.exec(dice.trim());
  return die && one && die > Number(one[1]) ? `1d${die}` : dice;
}

interface WeaponLineOptions {
  /** damage dice: the weapon's, or its versatile dice in two hands */
  dice: string;
  /** the Martial Arts die, when the weapon is a monk weapon wielded as Martial Arts allows (see martialArtsDie) */
  martialArts?: number;
  /** a ranged attack (a ranged weapon, or a melee weapon thrown) */
  ranged: boolean;
  /** the range or reach to show */
  range: string;
  /** extra damage (a fighting style) */
  extraDamage?: number;
  /** leave a positive ability modifier off the damage (the Light property's extra attack) */
  noAbilityDamage?: boolean;
  /** magic ammunition shot from it: its +N on attack and damage, on top of the weapon's own */
  ammunition?: AmmunitionBonus;
}

/** Magic ammunition ("Ammunition, +1") a ranged weapon can shoot, and the +N it adds to attack and damage rolls. */
export interface AmmunitionBonus {
  entryId: string;
  name: string;
  enhancement: number;
  itemId?: string;
}

/**
 * One way of attacking with a weapon: STR for melee, DEX for ranged weapons, the better of the two for finesse
 * (thrown weapons keep their melee ability); proficiency from the weapon's own proficiency or its simple/martial
 * group; a magic weapon's +N on both; and the bonuses the character's elements give, as Aurora names them:
 * "ranged:attack" (Archery), "melee:damage", and per weapon "longsword:attack", "longbow:damage". A monk weapon under
 * Martial Arts also takes the better of the two, and rolls the Martial Arts die when it is larger than its own.
 */
function weaponLine(r: Resolved, c: CharacterFacts, o: WeaponLineOptions, trace?: TraceRecorder) {
  const w = r.weapon!;
  const properties = w.properties ?? [];
  const finesse = properties.includes("Finesse");
  const better = finesse || !!o.martialArts;
  const chosen = r.entry.ability && ABILITIES.includes(r.entry.ability) ? r.entry.ability : undefined;
  const ability = chosen ? c.mod(chosen) : w.ranged ? c.mod("DEX") : better ? Math.max(c.mod("STR"), c.mod("DEX")) : c.mod("STR");
  const dice = withMartialArtsDie(o.dice, o.martialArts);
  const group = w.martial ? "MARTIAL" : "SIMPLE";
  const proficient =
    (!!w.proficiencyId && c.has.has(w.proficiencyId)) ||
    c.has.has(`ID_PROFICIENCY_WEAPON_PROFICIENCY_${group}_WEAPONS`) ||
    c.has.has(`ID_PROFICIENCY_WEAPON_PROFICIENCY_${group}_${w.ranged ? "RANGED" : "MELEE"}_WEAPONS`);
  // the magic item's own +N, whether its weapon comes from a base (picked, or named outright: Ruby Rod of Asmodeus's
  // Morningstar) or from the item itself; only ever the item's, so a base is never counted as well. An item that
  // needs attunement gives it only while attuned (a Defender not attuned is a plain longsword).
  const attuned = !r.requiresAttunement || !!r.entry.attuned;
  const enhancement = attuned ? (r.item?.magic?.enhancement ?? 0) : 0;
  const ammunition = o.ammunition?.enhancement ?? 0;
  // the attack roll's bonuses go by the weapon (Archery's ranged:attack is for ranged weapons, not a thrown dagger);
  // the damage's by the attack (a thrown weapon takes ranged:damage)
  const kinds = { attack: w.ranged ? "ranged" : "melee", damage: o.ranged ? "ranged" : "melee" } as const;
  const weaponName = (r.base?.name ?? r.item?.name ?? "").toLowerCase().trim().replace(/ /g, "-");
  const statBonus = (what: "attack" | "damage") => (c.stat(`${kinds[what]}:${what}`) ?? 0) + (weaponName ? (c.stat(`${weaponName}:${what}`) ?? 0) : 0);
  const toHit = ability + (proficient ? c.proficiencyBonus : 0) + enhancement + ammunition + statBonus("attack");
  const damageBonus = (o.noAbilityDamage && ability > 0 ? 0 : ability) + enhancement + ammunition + statBonus("damage") + (o.extraDamage ?? 0);
  if (trace) recordWeaponLine(trace, r, c, { ...o, dice }, { ability, proficient, enhancement, kinds, weaponName, toHit, damageBonus });
  return {
    entryId: r.entry.id,
    name: r.name,
    range: o.range,
    toHit,
    attack: `${sign(toHit)} vs AC`,
    damage: `${dice}${sign(damageBonus)}${w.damageType ? ` ${w.damageType}` : ""}`,
    // the properties and the mastery, in Aurora's order ("Finesse, Vex")
    properties: [...properties, ...(w.mastery ? [w.mastery] : [])].sort((a, b) => a.localeCompare(b)),
    proficient,
  };
}

/** Writes down how weaponLine worked out an attack's to-hit and damage bonus, from the figures it used. */
function recordWeaponLine(
  trace: TraceRecorder,
  r: Resolved,
  c: CharacterFacts,
  o: WeaponLineOptions,
  f: { ability: number; proficient: boolean; enhancement: number; kinds: { attack: string; damage: string }; weaponName: string; toHit: number; damageBonus: number },
) {
  const w = r.weapon!;
  // Finesse and Martial Arts both let the better of Strength and Dexterity count
  const chosen = r.entry.ability && ABILITIES.includes(r.entry.ability) ? r.entry.ability : undefined;
  const why = chosen || w.ranged ? undefined : (w.properties ?? []).includes("Finesse") ? "Finesse" : o.martialArts ? "Martial Arts" : undefined;
  const [str, dex] = [c.mod("STR"), c.mod("DEX")];
  const used: Ability = chosen ?? (w.ranged || (why && dex > str) ? "DEX" : "STR");
  const name = ABILITY_NAMES;
  const ability = (b: TraceBuilder) => {
    b.start(f.ability, `${name[used]} modifier`, abilityModifier(used));
    if (chosen) b.note(`${name[chosen]} chosen for this weapon on the Equipment tab.`);
    const other = used === "DEX" ? "STR" : "DEX";
    if (why && str !== dex)
      b.exclude("lower-alternative", c.mod(other), `${name[other]} modifier`, `${why}: the better of Strength (${sign(str)}) and Dexterity (${sign(dex)}) counts.`, abilityModifier(other));
    else if (why) b.note(`${why}: Strength and Dexterity are both ${sign(str)}.`);
  };
  const bonuses = (b: TraceBuilder, what: "attack" | "damage") => {
    for (const statistic of [`${f.kinds[what]}:${what}`, ...(f.weaponName ? [`${f.weaponName}:${what}`] : [])]) {
      const value = c.stat(statistic);
      if (value) b.add(value, c.statSource?.(statistic) ?? `Bonus (${statistic})`, calculated(statistic));
    }
  };
  const magic = (b: TraceBuilder) => {
    if (f.enhancement) b.add(f.enhancement, `${r.item?.name ?? r.name} (magic weapon)`, fromContent(r.item?.name ?? r.name, "Magic Item", r.item?.id));
    else if (r.item?.magic?.enhancement && r.requiresAttunement && !r.entry.attuned)
      b.exclude("condition-not-met", r.item.magic.enhancement, `${r.item.name} (magic weapon)`, "It needs attunement, and the character is not attuned to it.", fromContent(r.item.name, "Magic Item", r.item.id));
    const a = o.ammunition;
    if (a?.enhancement) b.add(a.enhancement, `${a.name} (magic ammunition)`, fromContent(a.name, "Magic Item", a.itemId));
  };

  const hit = trace.begin(attackKey(r.entry.id, "to-hit"), `${r.name} attack bonus`);
  ability(hit);
  if (f.proficient) hit.add(c.proficiencyBonus, "Proficiency", calculated("proficiency"));
  else hit.exclude("condition-not-met", c.proficiencyBonus, "Proficiency", `Not proficient with ${r.name} or ${w.martial ? "martial" : "simple"} weapons.`, calculated("proficiency"));
  magic(hit);
  bonuses(hit, "attack");
  hit.finish(f.toHit);

  const damage = trace.begin(attackKey(r.entry.id, "damage"), `${r.name} damage bonus`);
  if (o.noAbilityDamage && f.ability > 0)
    damage.start(0, "No ability modifier", fixed("Light weapon's extra attack")).exclude("condition-not-met", f.ability, `${name[used]} modifier`, "The extra attack of a Light weapon adds no positive ability modifier.");
  else ability(damage);
  magic(damage);
  bonuses(damage, "damage");
  if (o.extraDamage) damage.add(o.extraDamage, "Fighting style", fixed("Fighting style"));
  damage.note(`Plus the damage dice, ${o.dice}${w.damageType ? ` ${w.damageType}` : ""}${o.martialArts && o.dice === `1d${o.martialArts}` ? " (the Martial Arts die)" : ""}.`);
  damage.finish(f.damageBonus);
}

const reachOf = (r: Resolved) => ((r.weapon?.properties ?? []).includes("Reach") ? "10 ft" : "5 ft");

/**
 * Attack lines for the weapons as they are held now, equipped ones first (Aurora's sheet: versatile dice when
 * wielded two-handed; the damage always shows its modifier, "1d8+0"; an off-hand weapon its full one). A melee
 * weapon held in one hand as the only weapon gets Dueling's +2 (either edition; a shield is fine), as on the
 * Equipment tab.
 */
export function attacks(inventory: Inventory, catalog: Catalog, c: CharacterFacts, trace?: TraceRecorder): Attack[] {
  const entries = new Map(inventory.items.map((e) => [e.id, resolve(e, catalog)]));
  const resolved = [...entries.values()].filter((r) => r.weapon && isCarried(r.entry, entries));
  resolved.sort((a, b) => Number(!!b.entry.equipped) - Number(!!a.entry.equipped));
  return resolved.map((r) => {
    const w = r.weapon!;
    const properties = w.properties ?? [];
    const oneHanded = r.entry.equipped === "Main Hand" || r.entry.equipped === "Off Hand";
    const duel =
      !w.ranged && oneHanded && !properties.includes("Two-Handed") && otherHeldWeapons(resolved, r) === 0 && hasAny(c, STYLES.dueling);
    return weaponLine(r, c, {
      dice: r.entry.equipped === "Two-Handed" && w.versatile ? w.versatile : w.damage,
      martialArts: martialArtsDie(r, c, entries),
      ranged: !!w.ranged,
      range: w.ranged || properties.includes("Thrown") ? (w.range ?? reachOf(r)) : reachOf(r),
      extraDamage: duel ? 2 : 0,
    }, trace);
  });
}

export type AttackModeName = "One hand" | "Two hands" | "Thrown" | "Ranged" | "Off hand";

export interface AttackMode extends Attack {
  mode: AttackModeName;
  /** an off-hand attack takes a bonus action (2014, and 2024 without the Nick mastery) */
  action: "Attack" | "Bonus Action";
  /** the way the weapon is held now */
  current: boolean;
  equipped: boolean;
  /** what changes the numbers here ("Dueling +2 damage") or what to know ("Great Weapon Fighting: …") */
  notes: string[];
  /** Great Weapon Fighting on this attack's damage dice: 2014 rerolls 1s and 2s once, 2024 counts them as 3 */
  greatWeapon?: "2014" | "2024";
  /** the character has picked this weapon's mastery (2024), so it applies */
  masteryKnown: boolean;
  /** shooting this magic ammunition (a line of its own, next to the weapon's plain "Ranged" one) */
  ammunition?: AmmunitionBonus;
  /** the weapon's own name, when the line's name says more ("Longbow" of "Longbow · Ammunition, +1") */
  itemName?: string;
}

type AmmunitionKind = "arrow" | "bolt" | "sling" | "needle" | "firearm";

/** What kind of ammunition a name speaks of ("Crossbow Bolt", "Bullets, Sling", "Arrows +1"), or nothing. */
function ammunitionKindOf(name: string): AmmunitionKind | undefined {
  const n = name.toLowerCase();
  if (/\bneedles?\b/.test(n)) return "needle";
  if (/\bbolts?\b/.test(n)) return "bolt";
  if (/\barrows?\b/.test(n)) return "arrow";
  if (/\bsling\b/.test(n)) return "sling";
  if (/\bbullets?\b|\benergy cells?\b/.test(n)) return "firearm";
  return undefined;
}

/** The ammunition a weapon with the Ammunition property shoots: its own setting (Aurora's ammunition), else its kind. */
function ammunitionKindFor(r: Resolved, catalog: Catalog): AmmunitionKind | undefined {
  const id = r.weapon?.ammunitionId;
  const named = id ? [...catalog.values()].find((i) => i.auroraId === id || i.id === id) : undefined;
  if (named) return ammunitionKindOf(named.name);
  const n = (r.base ?? r.item)?.name.toLowerCase() ?? "";
  if (n.includes("crossbow")) return "bolt";
  if (/bow\b/.test(n)) return "arrow";
  if (n.includes("sling")) return "sling";
  if (n.includes("blowgun")) return "needle";
  if (/pistol|musket|rifle|revolver|shotgun/.test(n)) return "firearm";
  return undefined;
}

/**
 * The carried magic ammunition with a +N ("Ammunition, +1" of either Dungeon Master's Guide) this weapon can shoot,
 * one per name. The +N adds to attack and damage rolls made with that ammunition, on top of the weapon's own +N.
 * The books' "Ammunition, +N" is any ammunition and comes with no base, so as it is it goes with every weapon that
 * shoots (a longbow and a crossbow both get a line for it), on purpose: only the name the player gave it ("Bolts +2")
 * or a base (Aurora's import names one: "Arrow") narrows it to its kind.
 * A weapon that shoots is ranged and not thrown; the Dungeon Master's Guide's firearms have no Ammunition property.
 */
function magicAmmunitionFor(r: Resolved, entries: ReadonlyMap<string, Resolved>, catalog: Catalog): AmmunitionBonus[] {
  if (!r.weapon?.ranged || (r.weapon.properties ?? []).includes("Thrown")) return [];
  const shoots = ammunitionKindFor(r, catalog);
  const seen = new Set<string>();
  const out: AmmunitionBonus[] = [];
  for (const a of entries.values()) {
    const enhancement = a.item?.magic?.enhancement ?? 0;
    if (enhancement <= 0 || a.weapon || !a.categories.includes("Ammunition") || a.entry.quantity <= 0 || !isCarried(a.entry, entries)) continue;
    const kind = ammunitionKindOf([a.entry.name, a.base?.name, a.item?.name].filter(Boolean).join(" "));
    if (kind && shoots && kind !== shoots) continue;
    if (seen.has(a.name)) continue;
    seen.add(a.name);
    out.push({ entryId: a.entry.id, name: a.name, enhancement, itemId: a.item?.id });
  }
  return out;
}

/**
 * Every way each carried weapon can attack: one-handed, two-handed (versatile or two-handed weapons), thrown,
 * ranged (once more for each magic ammunition carried for it, with its +N), and the off-hand attack of a light
 * weapon, with the fighting styles that depend on the grip:
 * Dueling (+2 damage, one hand, no other weapon held), Great Weapon Fighting (two hands), Thrown Weapon Fighting
 * (+2 damage thrown), Two-Weapon Fighting (the off-hand attack keeps the ability modifier). Equipped weapons first.
 */
export function attackModes(inventory: Inventory, catalog: Catalog, c: CharacterFacts, { onePerName = true } = {}): AttackMode[] {
  const entries = new Map(inventory.items.map((e) => [e.id, resolve(e, catalog)]));
  const resolved = [...entries.values()].filter((r) => r.weapon && isCarried(r.entry, entries));
  resolved.sort((a, b) => Number(!!b.entry.equipped) - Number(!!a.entry.equipped));
  const dueling = hasAny(c, STYLES.dueling);
  const greatWeapon = hasAny(c, STYLES.greatWeapon2024) ? "2024" : hasAny(c, STYLES.greatWeapon2014) ? "2014" : undefined;
  const thrownStyle = hasAny(c, STYLES.thrown);
  const twoWeapon = hasAny(c, STYLES.twoWeapon);
  const heldWeapons = (except: Resolved) => otherHeldWeapons(resolved, except);

  const seen = new Set<string>();
  const out: AttackMode[] = [];
  for (const r of resolved) {
    // one set of lines per kind of weapon (six daggers are one dagger), the equipped one first
    if (onePerName && seen.has(r.name)) continue;
    seen.add(r.name);
    const w = r.weapon!;
    const p = w.properties ?? [];
    const equipped = !!r.entry.equipped;
    const heldAs = r.entry.equipped;
    const masteryKnown = knowsMastery(c, r.base?.name ?? r.item?.name ?? r.name, w.mastery);
    const martialArts = martialArtsDie(r, c, entries);
    const push = (mode: AttackModeName, current: boolean, o: WeaponLineOptions, notes: string[] = [], extra: Partial<AttackMode> = {}) =>
      out.push({
        ...weaponLine(r, c, { ...o, martialArts }), mode, action: "Attack", current, equipped, masteryKnown, ...extra,
        notes: martialArts ? [...notes, `Martial Arts: d${martialArts} damage die, the better of Strength and Dexterity`] : notes,
      });

    if (w.ranged) {
      push("Ranged", equipped, { dice: w.damage, ranged: true, range: w.range ?? "" });
      // magic ammunition: a line of its own per kind carried, keeping the weapon's entry (its magic item's powers)
      for (const ammunition of magicAmmunitionFor(r, entries, catalog)) {
        const line = weaponLine(r, c, { dice: w.damage, ranged: true, range: w.range ?? "", martialArts, ammunition });
        out.push({
          ...line, name: `${line.name} · ${ammunition.name}`, itemName: line.name, mode: "Ranged", action: "Attack", current: equipped, equipped, masteryKnown, ammunition,
          notes: [`${ammunition.name}: +${ammunition.enhancement} to attack and damage rolls; once it hits a target it is no longer magical`],
        });
      }
      continue;
    }
    if (!p.includes("Two-Handed")) {
      const alone = heldWeapons(r) === 0;
      const duel = dueling && alone;
      push(
        "One hand",
        heldAs === "Main Hand" || heldAs === "Off Hand",
        { dice: w.damage, ranged: false, range: reachOf(r), extraDamage: duel ? 2 : 0 },
        dueling ? [alone ? "Dueling +2 damage (no other weapon held)" : "Dueling: +2 damage when it is the only weapon you hold"] : [],
      );
    }
    if (p.includes("Versatile") || p.includes("Two-Handed")) {
      push(
        "Two hands",
        heldAs === "Two-Handed",
        { dice: p.includes("Versatile") && w.versatile ? w.versatile : w.damage, ranged: false, range: reachOf(r) },
        greatWeapon ? [greatWeapon === "2024" ? "Great Weapon Fighting: damage dice of 1 or 2 count as 3" : "Great Weapon Fighting: reroll damage dice of 1 or 2 once"] : [],
        greatWeapon ? { greatWeapon } : {},
      );
    }
    if (p.includes("Thrown")) {
      push("Thrown", false, { dice: w.damage, ranged: true, range: w.range ?? "20/60", extraDamage: thrownStyle ? 2 : 0 }, thrownStyle ? ["Thrown Weapon Fighting +2 damage"] : []);
    }
    if (p.includes("Light")) {
      const nick = w.mastery === "Nick" && masteryKnown;
      push(
        "Off hand",
        false,
        { dice: w.damage, ranged: false, range: reachOf(r), noAbilityDamage: !twoWeapon },
        [
          "After attacking with a different Light weapon",
          twoWeapon ? "Two-Weapon Fighting: keeps the ability modifier" : "No ability modifier to its damage unless it is negative",
          ...(nick ? ["Nick: part of the Attack action, not a bonus action (once per turn)"] : []),
        ],
        { action: nick ? "Attack" : "Bonus Action" },
      );
    }
  }
  return out;
}

/** A custom attack as an attack row, its figures as written (a recorder writes them down as entered by the player). */
export function customAttackRow(a: CustomAttack, trace?: TraceRecorder): Attack {
  const toHit = (a.toHit ?? "").replace(/−/g, "-").match(/[+-]?\d+/);
  const damage = (a.damage ?? "").replace(/−/g, "-").match(/^\s*\d*d\d+\s*(?:([+-])\s*(\d+))?/i);
  const written = (part: "to-hit" | "damage", value: number, text: string) =>
    trace
      ?.begin(attackKey(a.id, part), `${a.name} ${part === "to-hit" ? "attack" : "damage"} bonus`)
      .start(value, `As written: "${text}"`, userSupplied(a.name))
      .note("Written by hand: shown as entered, not worked out.")
      .finish(value);
  if (toHit) written("to-hit", Number(toHit[0]), a.toHit!);
  if (damage) written("damage", damage[2] ? Number(`${damage[1]}${damage[2]}`) : 0, a.damage!);
  return {
    entryId: `custom:${a.id}`,
    name: a.name,
    range: a.range ?? "",
    toHit: toHit ? Number(toHit[0]) : 0,
    attack: a.toHit ?? "",
    damage: a.damage ?? "",
    properties: a.description ? [a.description] : [],
    proficient: true,
    custom: true,
  };
}

/**
 * The sheet's attack rows: the weapons the player put on the attack list (Aurora's displayed attacks) and the
 * custom attacks, in the list's order; when nothing has a place, the equipped weapons (each name once), then the
 * custom attacks. Weapons are worked out from the item; custom attacks keep their written figures.
 */
export function sheetAttacks(inventory: Inventory, catalog: Catalog, c: CharacterFacts, trace?: TraceRecorder): Attack[] {
  const all = new Map(attacks(inventory, catalog, c, trace).map((a) => [a.entryId, a]));
  const custom = inventory.customAttacks ?? [];
  const listed = inventory.items.filter((e) => e.attack);
  if (listed.length > 0 || custom.some((a) => a.place)) {
    const placed = [
      ...listed.map((e) => ({ place: e.attack!, row: all.get(e.id) })),
      ...custom.map((a) => ({ place: a.place ?? Number.MAX_SAFE_INTEGER, row: customAttackRow(a, trace) })),
    ];
    return placed.sort((a, b) => a.place - b.place).map((p) => p.row).filter((a): a is Attack => !!a);
  }
  const seen = new Set<string>();
  const equipped = inventory.items
    .filter((e) => e.equipped)
    .map((e) => all.get(e.id))
    .filter((a): a is Attack => !!a && !seen.has(a.name) && !!seen.add(a.name));
  return [...equipped, ...custom.map((a) => customAttackRow(a, trace))];
}

/** An `<attack>` of an Aurora character file (build > input > attacks), as read from its attributes. */
export interface AuroraAttack {
  identifier: string;
  name: string;
  range?: string | null;
  attack?: string | null;
  damage?: string | null;
  ability?: string | null;
  description?: string | null;
  displayed?: boolean;
}

/**
 * Aurora writes `identifier=""` for some attacks entered by hand. Such an attack gets an identifier made from its
 * name and how many attacks of that name without an identifier come before it in the file: the same on every
 * import (so it is matched, edited and deleted like any other), unchanged when its figures change, and never a
 * GUID like Aurora's and the editor's own. What the file cannot tell apart stays ambiguous: renaming such an attack
 * in Aurora makes it a new one, and of two with the same name, removing the first renames the second.
 */
export function withAttackIdentifiers(attacks: AuroraAttack[]): AuroraAttack[] {
  const seen = new Map<string, number>();
  return attacks.map((a) => {
    if (a.identifier.trim()) return a;
    const name = a.name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    // FNV-1a: two names cut to the same slug still differ
    let hash = 0x811c9dc5;
    for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193) >>> 0;
    const slug = name.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
    return { ...a, identifier: ["aurora", slug, hash.toString(16).padStart(8, "0"), n].filter(Boolean).join("-") };
  });
}

/**
 * Aurora's attack list as Starfall keeps it. Each displayed attack gets its place (1, 2, …); the ones an
 * inventory entry stands behind (same identifier) become that entry's place, the rest custom attacks with their
 * figures as written, merged into those already stored by identifier (importing twice adds nothing twice).
 */
export function auroraAttackList(
  attacks: AuroraAttack[],
  entryIds: ReadonlySet<string>,
  stored: CustomAttack[] = [],
  removedIds: readonly string[] = [],
): { places: Map<string, number>; customAttacks: CustomAttack[] } {
  const places = new Map<string, number>();
  const byId = new Map(stored.map((a) => [a.id, a]));
  const clip = (s: string | null | undefined, max: number) => (s?.trim() ? s.trim().slice(0, max) : null);
  withAttackIdentifiers(attacks)
    .filter((a) => a.displayed !== false && a.identifier && a.name.trim())
    .slice(0, 100)
    .forEach((a, i) => {
      const place = i + 1;
      places.set(a.identifier, place);
      if (entryIds.has(a.identifier) || a.identifier.length > 64 || removedIds.includes(a.identifier) || byId.get(a.identifier)?.edited) return;
      if (!byId.has(a.identifier) && byId.size >= 100) return;
      byId.set(a.identifier, {
        id: a.identifier,
        name: a.name.trim().slice(0, 200),
        range: clip(a.range, 100),
        toHit: clip(a.attack, 100),
        damage: clip(a.damage, 200),
        ability: clip(a.ability, 40),
        description: clip(a.description, 5000),
        place,
      });
    });
  return { places, customAttacks: [...byId.values()] };
}

/** The attunement limit: Aurora's attunement:max statistic (artificers raise it), otherwise 3. */
export function attunementMax(c: Pick<CharacterFacts, "stat">): number {
  const max = c.stat("attunement:max");
  return max && max > 0 ? max : 3;
}

// ---- how the inventory is shown

export interface ContainerGroup {
  container: Resolved;
  items: Resolved[];
  /** pounds inside (weightless containers still show what they hold) */
  contents: number;
  capacity: number | null;
  /** its contents are not on the character: a mount, a vehicle, or a stored container */
  away: boolean;
}

export interface InventoryGroups {
  equipped: Resolved[];
  carried: Resolved[];
  containers: ContainerGroup[];
  stored: Resolved[];
}

/**
 * The inventory as the Equipment tab shows it: equipped items, what is carried loose, one group per container
 * (with what it holds and whether that is on the character at all), and what is stored elsewhere.
 */
export function groupInventory(inventory: Inventory, catalog: Catalog): InventoryGroups {
  const entries = new Map(inventory.items.map((e) => [e.id, resolve(e, catalog)]));
  const groups: InventoryGroups = { equipped: [], carried: [], containers: [], stored: [] };
  const byContainer = new Map<string, Resolved[]>();
  for (const r of entries.values()) {
    const container = r.entry.containerId ? entries.get(r.entry.containerId) : undefined;
    if (container) byContainer.set(container.entry.id, [...(byContainer.get(container.entry.id) ?? []), r]);
    else if (r.entry.stored) groups.stored.push(r);
    else if (r.entry.equipped) groups.equipped.push(r);
    else groups.carried.push(r);
  }
  for (const r of entries.values()) {
    if (!r.container && !byContainer.has(r.entry.id)) continue;
    const items = byContainer.get(r.entry.id) ?? [];
    groups.containers.push({
      container: r,
      items,
      contents: round(items.reduce((n, i) => n + i.weight * i.entry.quantity, 0)),
      capacity: r.container?.capacity ?? null,
      away: !isCarried(r.entry, entries) || !!r.container?.detached,
    });
  }
  return groups;
}
