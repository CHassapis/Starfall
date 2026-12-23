/**
 * The type line of each category's entries ("Deadly mechanical trap, levels 5–10", "Uncommon charm") and the facts
 * that need working out from the 5etools fields, as words. May contain {@tags}.
 */
import { monsterSubtitle, sizeText, typeText } from "./monster-text.ts";
import { DIETS, FEAT_CATEGORIES, LANGUAGE_TYPES, OPTION_TYPES, RULE_TYPES, TRAP_TYPES, VEHICLE_TYPES } from "./names.ts";
import { itemSubtitle } from "./item-text.ts";
import { levelSchoolText, timeText } from "./spell-text.ts";
import { ABILITY_NAMES } from "./tags.ts";
import type { LoreEntry } from "./types.ts";
import { fraction, joinWords, numberWord } from "./words.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The levels a trap or hazard is meant for, by its tier. */
const TIER_LEVELS: Record<string, string> = { "1": "1–4", "2": "5–10", "3": "11–16", "4": "17–20" };

function trapSubtitle(e: LoreEntry): string {
  const kind = TRAP_TYPES[String(e.trapHazType)] ?? (e.trapHazType === "GEN" ? "" : String(e._kind ?? ""));
  const ratings = (asArray(e.rating) as Obj[]).map((r) => {
    const level = isObj(r.level) ? `${String(r.level.min)}–${String(r.level.max)}` : TIER_LEVELS[String(r.tier)];
    return [r.threat ? cap(String(r.threat)) : "", kind && r.threat ? kind.toLowerCase() : kind, level ? `(levels ${level})` : ""].filter(Boolean).join(" ");
  });
  return ratings.length ? ratings.join(" or ") : kind;
}

function vehicleSubtitle(e: LoreEntry): string {
  if (e.vehicleType === "CREATURE") return monsterSubtitle(e);
  if (e.vehicleType === "OBJECT") return objectSubtitle(e);
  const terrain = asArray(e.terrain).map(String);
  return [VEHICLE_TYPES[String(e.vehicleType ?? "SHIP")] ?? String(e.vehicleType), e.size ? sizeText(asArray(e.size)) : "", terrain.length ? `travels by ${joinWords(terrain, "and")}` : ""].filter(Boolean).join(", ");
}

function objectSubtitle(e: LoreEntry): string {
  return e.objectType === "GEN" ? "Object of variable size" : `${sizeText(asArray(e.size))} ${e.creatureType ? typeText(e.creatureType) : "object"}`;
}

function recipeSubtitle(e: LoreEntry): string {
  return [String(e.type ?? ""), ...asArray(e.dishTypes).map((d) => cap(String(d)))].filter(Boolean).join(", ");
}

/** The line under an entry's name. */
export function entrySubtitle(category: string, e: LoreEntry): string | null {
  switch (category) {
    case "bestiary":
      return monsterSubtitle(e);
    case "items":
      return itemSubtitle(e);
    case "classes":
      return e._class ? "Subclass" : "Class";
    case "species":
      return e._race ? "Subrace" : null;
    case "spells": {
      const ritual = isObj(e.meta) && e.meta.ritual;
      return `${levelSchoolText(typeof e.level === "number" ? e.level : 0, String(e.school ?? ""))}${ritual ? " (ritual)" : ""}`;
    }
    case "feats": {
      const kinds = asArray(e.category).map((c) => FEAT_CATEGORIES[String(c)] ?? String(c));
      return kinds.length ? `${kinds.join(" or ")} feat` : null;
    }
    case "optionalfeatures":
      return asArray(e._types).join(", ") || null;
    case "charoptions":
      return asArray(e.optionType).map((t) => OPTION_TYPES[String(t)] ?? String(t)).join(", ") || null;
    case "conditions":
      return [e._kind, e.type].filter(Boolean).join(", ") || null;
    case "rules":
      return e.ruleType ? `${RULE_TYPES[String(e.ruleType)] ?? String(e.ruleType)} rule` : null;
    case "actions":
      return actionTime(e.time) || null;
    case "deities":
      return typeof e.title === "string" ? cap(e.title) : null;
    case "languages":
      return e.type ? `${LANGUAGE_TYPES[String(e.type)] ?? cap(String(e.type))} language` : null;
    case "rewards":
      return [e._kind === "Cult" || e._kind === "Demonic boon" ? `${String(e.type ?? "")} ${String(e._kind).replace(/^Demonic /, "").toLowerCase()}`.trim() : e.type, e.rarity].filter(Boolean).join(", ") || null;
    case "traps":
      return trapSubtitle(e) || null;
    case "vehicles":
      return vehicleSubtitle(e);
    case "objects":
      return objectSubtitle(e);
    case "psionics":
      return e.type === "D" ? `${String(e.order ?? "")} Discipline`.trim() : e.type === "T" ? "Talent" : null;
    case "bastions":
      return e.facilityType === "basic" ? "Basic facility" : `Level ${String(e.level ?? 5)} special facility`;
    case "recipes":
      return recipeSubtitle(e) || null;
    default:
      return typeof e._kind === "string" ? e._kind : null;
  }
}

/** "1 action", "1 bonus action", "Free", "Varies". */
export function actionTime(time: unknown): string {
  return asArray(time)
    .map((t) => (isObj(t) ? timeText([t]) : String(t)))
    .join(" or ");
}

/** "Constitution +1, Charisma +2", "+2 to one ability and +1 to another", "+1 to two of Strength, Dexterity, and Wisdom". */
export function abilityBonuses(ability: unknown): string {
  const all = 6;
  const among = (from: unknown) => {
    const names = asArray(from).map((x) => ABILITY_NAMES[String(x)] ?? String(x));
    return names.length === 0 || names.length === all ? "" : joinWords(names, "or");
  };
  return asArray(ability)
    .map((a) => {
      if (!isObj(a)) return "";
      const fixed = Object.entries(a)
        .filter(([k]) => ABILITY_NAMES[k])
        .map(([k, n]) => `${ABILITY_NAMES[k]} ${Number(n) >= 0 ? "+" : ""}${String(n)}`);
      const choose = isObj(a.choose) ? a.choose : null;
      const weighted = choose && isObj(choose.weighted) ? choose.weighted : null;
      let chosen = "";
      if (weighted) {
        const weights = asArray(weighted.weights).map(Number);
        const from = among(weighted.from);
        chosen = new Set(weights).size === 1 ? `+${weights[0]} to ${numberWord(weights.length)} different abilities` : weights.map((w, i) => `+${w} to ${i === 0 ? "one ability" : "another"}`).join(" and ");
        if (from) chosen += ` (${from})`;
      } else if (choose) {
        const count = Number(choose.count ?? 1);
        const from = among(choose.from);
        chosen = `+${String(choose.amount ?? 1)} to ${from ? `${numberWord(count)} ${fixed.length ? "other " : ""}of ${from}` : `${numberWord(count)} ${fixed.length ? "other " : ""}${count === 1 ? "ability" : "abilities"} of your choice`}`;
      }
      return [...fixed, chosen].filter(Boolean).join(", ");
    })
    .filter(Boolean)
    .join("; or ");
}

/** What a feat does to your scores: "Increase your Strength or Dexterity score by 1, to a maximum of 20." */
export function featAbilityText(ability: unknown): string {
  return asArray(ability)
    .map((a) => {
      if (!isObj(a) || a.hidden) return "";
      const most = String(a.max ?? 20);
      if (isObj(a.choose)) {
        if (typeof a.choose.entry === "string") return a.choose.entry;
        const from = asArray(a.choose.from).map((x) => ABILITY_NAMES[String(x)] ?? String(x));
        return `Increase ${from.length === 6 || !from.length ? "one ability score of your choice" : `your ${joinWords(from, "or")} score`} by ${String(a.choose.amount ?? 1)}, to a maximum of ${most}.`;
      }
      return Object.entries(a)
        .filter(([k]) => ABILITY_NAMES[k])
        .map(([k, n]) => `Increase your ${ABILITY_NAMES[k]} score by ${String(n)}, to a maximum of ${most}.`)
        .join(" ");
    })
    .filter(Boolean)
    .join(" ");
}

const PLURAL_COSTS: Record<string, string> = { "Superiority Die": "Superiority Dice" };

/** What using a class option costs: "2 Sorcery Points". */
export function costText(consumes: unknown): string {
  if (!isObj(consumes) || !consumes.name) return "";
  const name = String(consumes.name);
  const most = Number(consumes.amountMax ?? consumes.amount ?? 1);
  const amount = consumes.amountMin != null && consumes.amountMax != null ? `${String(consumes.amountMin)}–${String(consumes.amountMax)}` : String(consumes.amount ?? 1);
  return `${amount} ${most === 1 ? name : (PLURAL_COSTS[name] ?? `${name}s`)}`;
}

/** Inches as feet and inches: 56 → 4'8". */
export const heightText = (inches: number) => `${Math.floor(inches / 12)}'${inches % 12 ? `${inches % 12}"` : ""}`;

/** Bastion facilities: how large each space is, and what a basic one of that size costs to add (2024 Dungeon Master's Guide). */
const SPACES: Record<string, { squares: number; gp: number; days: number }> = {
  cramped: { squares: 4, gp: 500, days: 20 },
  roomy: { squares: 16, gp: 1000, days: 45 },
  vast: { squares: 36, gp: 3000, days: 125 },
};

export function spaceText(space: unknown, basic: boolean): string {
  return asArray(space)
    .map((s) => {
      const known = SPACES[String(s)];
      if (!known) return cap(String(s));
      return `${cap(String(s))} (${known.squares} squares${basic ? `; ${known.gp.toLocaleString("en-US")} GP and ${known.days} days to add` : ""})`;
    })
    .join(" or ");
}

export function hirelingsText(hirelings: unknown): string {
  return asArray(hirelings)
    .map((h) => {
      if (!isObj(h)) return String(h);
      const n = h.exact != null ? String(h.exact) : h.min != null && h.max != null ? `${String(h.min)}–${String(h.max)}` : h.min != null ? `${String(h.min)} or more` : "";
      return `${n}${h.space ? ` (${cap(String(h.space))})` : ""}`;
    })
    .filter(Boolean)
    .join(" or ");
}

/** "Adaptive Shield (3 psi)", "Psionic Restoration (2–7 psi; concentration, 1 minute)". */
export function modeTitle(mode: Obj): string {
  const units: Record<string, string> = { rnd: "round", min: "minute", hr: "hour" };
  const cost = isObj(mode.cost) ? `${String(mode.cost.min)}${mode.cost.max !== mode.cost.min ? `–${String(mode.cost.max)}` : ""} psi` : "";
  const c = mode.concentration;
  const held = isObj(c) ? `concentration, ${plural(Number(c.duration ?? 1), units[String(c.unit)] ?? String(c.unit))}` : "";
  const notes = [cost, held].filter(Boolean).join("; ");
  return `${String(mode.name)}${notes ? ` (${notes})` : ""}`;
}

/** Who a dish suits. */
export const dietText = (diet: unknown): string => (diet ? (DIETS[String(diet)] ?? String(diet)) : "");

/** "½ ton", "150 tons"; a text the book gives stays as it is. */
export function tonsText(cargo: unknown): string {
  if (typeof cargo !== "number") return cargo == null ? "" : String(cargo);
  return `${fraction(cargo)} ${cargo > 0 && cargo <= 1 ? "ton" : "tons"}`;
}

/** A pace that may be written with a fraction ("2½") as a number. */
export function paceNumber(pace: unknown): number {
  if (typeof pace === "number") return pace;
  const text = String(pace);
  const part = text.replace(/^\d+/, "");
  const parts: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };
  return Number(text.match(/^\d+/)?.[0] ?? 0) + (parts[part] ?? 0);
}
