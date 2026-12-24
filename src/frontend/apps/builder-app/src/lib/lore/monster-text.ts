/** A creature's size, type, alignment, challenge, armor class, hit points, speed and defenses as words. */
import { ordinal } from "./spell-text.ts";

export const SIZES: Record<string, string> = { F: "Fine", D: "Diminutive", T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan", C: "Colossal", V: "Varies" };
export const SIZE_ORDER = ["T", "S", "M", "L", "H", "G"];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function sizeText(size: unknown): string {
  const list = Array.isArray(size) ? (size as string[]) : typeof size === "string" ? [size] : [];
  return list.map((s) => SIZES[s] ?? s).join(" or ");
}

/** The creature's main types ("fey"), for filtering. */
export function mainTypes(type: unknown): string[] {
  if (typeof type === "string") return [type];
  if (isObj(type)) {
    const t = type.type;
    if (typeof t === "string") return [t];
    if (isObj(t) && Array.isArray(t.choose)) return t.choose as string[];
  }
  return [];
}

const PLURAL_TYPES: Record<string, string> = { fey: "fey", monstrosity: "monstrosities", undead: "undead" };
const tagList = (tags: unknown): string => (Array.isArray(tags) ? (tags as unknown[]).map((t) => (typeof t === "string" ? t : isObj(t) ? `${t.prefix ?? ""} ${t.tag ?? ""}`.trim() : "")).filter(Boolean).join(", ") : "");

/** "fey (goblinoid)", "swarm of Tiny beasts", "swarm of Small fiends (demon)". */
export function typeText(type: unknown): string {
  if (typeof type === "string") return type;
  if (!isObj(type) || type.typeHidden) return "";
  const main = mainTypes(type).join(" or ");
  const tags = tagList(type.tags);
  const what = type.swarmSize ? `swarm of ${SIZES[String(type.swarmSize)] ?? type.swarmSize} ${PLURAL_TYPES[main] ?? `${main}s`}` : main;
  return tags ? `${what} (${tags})` : what;
}

const ALIGN: Record<string, string> = { L: "lawful", N: "neutral", NX: "neutral", NY: "neutral", C: "chaotic", G: "good", E: "evil", U: "unaligned", A: "any alignment" };

function alignmentPart(a: unknown): string {
  if (typeof a === "string") return ALIGN[a] ?? a;
  if (!isObj(a)) return "";
  if (typeof a.special === "string") return a.special;
  const inner = alignmentText(a.alignment);
  return `${inner}${a.chance ? ` (${a.chance}%)` : ""}${a.note ? ` (${a.note})` : ""}`;
}

export function alignmentText(alignment: unknown): string {
  if (!Array.isArray(alignment)) return typeof alignment === "string" ? alignmentPart(alignment) : "";
  const list = alignment as unknown[];
  if (list.some(isObj)) return list.map(alignmentPart).join(" or ");
  const set = new Set(list as string[]);
  if (set.has("A")) return "any alignment";
  if (set.size === 3 && set.has("N") && set.has("NX") && set.has("NY")) return "any neutral alignment";
  if (set.size === 6 && set.has("L") && set.has("C") && set.has("G") && set.has("E")) return "any alignment";
  if (set.size === 5 && !set.has("G") && set.has("L") && set.has("C") && set.has("E") && set.has("NX")) return "any non-good alignment";
  if (set.size === 5 && !set.has("E") && set.has("G")) return "any non-evil alignment";
  if (set.size === 4 && set.has("C") && set.has("G") && set.has("E") && set.has("NY") && !set.has("L")) return "any chaotic alignment";
  if (set.size === 4 && set.has("L") && set.has("G") && set.has("E") && set.has("NY") && !set.has("C")) return "any lawful alignment";
  if (set.size === 4 && set.has("L") && set.has("C") && set.has("E") && set.has("NX") && !set.has("G")) return "any evil alignment";
  if (set.size === 4 && set.has("L") && set.has("C") && set.has("G") && set.has("NX") && !set.has("E")) return "any good alignment";
  if (list.length === 1 && list[0] === "N") return "neutral";
  return (list as string[]).map((a) => ALIGN[a] ?? a).join(" ");
}

/** Lawful, neutral, chaotic, good, evil, unaligned, any: for filtering. */
export function alignmentAxes(alignment: unknown): string[] {
  const flat = (a: unknown): string[] => (typeof a === "string" ? [a] : Array.isArray(a) ? a.flatMap(flat) : isObj(a) ? flat(a.alignment) : []);
  const out = new Set<string>();
  for (const a of flat(alignment)) {
    if (a === "L") out.add("lawful");
    else if (a === "C") out.add("chaotic");
    else if (a === "G") out.add("good");
    else if (a === "E") out.add("evil");
    else if (a === "N" || a === "NX" || a === "NY") out.add("neutral");
    else if (a === "U") out.add("unaligned");
    else if (a === "A") out.add("any");
  }
  return [...out];
}

export const XP_BY_CR: Record<string, number> = {
  "0": 10, "1/8": 25, "1/4": 50, "1/2": 100, "1": 200, "2": 450, "3": 700, "4": 1100, "5": 1800, "6": 2300, "7": 2900, "8": 3900, "9": 5000, "10": 5900,
  "11": 7200, "12": 8400, "13": 10000, "14": 11500, "15": 13000, "16": 15000, "17": 18000, "18": 20000, "19": 22000, "20": 25000, "21": 33000, "22": 41000,
  "23": 50000, "24": 62000, "25": 75000, "26": 90000, "27": 105000, "28": 120000, "29": 135000, "30": 155000,
};

export function crString(cr: unknown): string {
  if (typeof cr === "string") return cr;
  if (isObj(cr) && typeof cr.cr === "string") return cr.cr;
  return "";
}

export function crValue(cr: unknown): number {
  const s = crString(cr);
  if (s.includes("/")) {
    const [a, b] = s.split("/").map(Number);
    return a / b;
  }
  const n = Number(s);
  // "None", "Unknown" and creatures without a challenge rating
  return s === "" || Number.isNaN(n) ? -1 : n;
}

export function proficiencyBonus(cr: unknown): number {
  const n = crValue(cr);
  return n < 5 ? 2 : Math.ceil(n / 4) + 1;
}

const figures = (n: number) => n.toLocaleString("en-US");
const xpOf = (cr: unknown): number | undefined => (cr == null ? undefined : XP_BY_CR[String(cr)]);

/**
 * The challenge rating with its experience: "1/4 (XP 50; PB +2)", "17 (XP 18,000, or 20,000 in lair; PB +6)", and in
 * the 2014 books "5 (1,800 XP), or 7 (2,900 XP) when part of a coven". A creature with mythic actions is worth
 * double as a mythic encounter where its book gives no number of its own; one without a rating is worth nothing.
 */
export function crText(m: Obj, modern: boolean): string {
  const cr = m.cr;
  const s = crString(cr);
  const o: Obj = isObj(cr) ? cr : {};
  const xp = typeof o.xp === "number" ? o.xp : xpOf(s);
  const mythic = typeof o.xpMythic === "number" ? o.xpMythic : m.mythic && xp != null ? xp * 2 : undefined;
  const lair = typeof o.xpLair === "number" ? o.xpLair : xpOf(o.lair);
  const coven = typeof o.xpCoven === "number" ? o.xpCoven : xpOf(o.coven);
  if (modern) {
    const worth = [
      figures(xp ?? 0),
      ...(mythic != null ? [`${figures(mythic)} as a mythic encounter`] : []),
      ...(lair != null ? [`${figures(lair)} in lair`] : []),
      ...(coven != null ? [`${figures(coven)} when part of a coven`] : []),
    ];
    const pb = typeof m.pbNote === "string" ? m.pbNote : crValue(cr) >= 0 ? `+${proficiencyBonus(cr)}` : "";
    return `${s || "None"} (XP ${worth.join(", or ")}${pb ? `; PB ${pb}` : ""})`;
  }
  if (!s) return "—";
  const rated = (rating: unknown, worth: number | undefined, more = "") => [rating != null ? String(rating) : "", worth != null ? `(${figures(worth)} XP${more})` : ""].filter(Boolean).join(" ");
  return [
    rated(s, xp, mythic != null ? `, or ${figures(mythic)} XP as a mythic encounter` : ""),
    ...(lair != null ? [`${rated(o.lair, lair)} when encountered in lair`] : []),
    ...(coven != null ? [`${rated(o.coven, coven)} when part of a coven`] : []),
  ].join(", or ");
}

export const abilityModifier = (score: number) => Math.floor((score - 10) / 2);
export const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Armor class with what gives it; may contain {@tags}. */
export function acText(ac: unknown): string {
  const list = Array.isArray(ac) ? ac : [ac];
  return list
    .map((a, i) => {
      if (typeof a === "number") return String(a);
      if (!isObj(a)) return "";
      if (typeof a.special === "string") return a.special;
      const from = Array.isArray(a.from) ? ` (${(a.from as string[]).join(", ")})` : "";
      const cond = typeof a.condition === "string" ? ` ${a.condition}` : "";
      const text = `${a.ac}${from}${cond}`;
      return i > 0 && a.braces ? `(${text})` : text;
    })
    .filter(Boolean)
    .join(", ");
}

export function hpText(hp: unknown): string {
  if (!isObj(hp)) return "";
  if (typeof hp.special === "string") return hp.special;
  return `${hp.average ?? ""}${hp.formula ? ` (${hp.formula})` : ""}`;
}

export function speedText(speed: unknown): string {
  if (typeof speed === "number") return `${speed} ft.`;
  if (!isObj(speed)) return "";
  const one = (v: unknown): string => (typeof v === "number" ? `${v} ft.` : isObj(v) ? `${v.number} ft.${v.condition ? ` ${v.condition}` : ""}` : v === true ? "equal to walking speed" : "");
  const parts: string[] = [];
  // a were-creature's other forms: "30 ft., 40 ft. (bear form only)"
  const alternate = isObj(speed.alternate) ? speed.alternate : {};
  const add = (kind: string, name: string) => {
    if (speed[kind] !== undefined) parts.push(`${name}${one(speed[kind])}${kind === "fly" && speed.canHover && !isObj(speed[kind]) ? " (hover)" : ""}`);
    if (Array.isArray(alternate[kind])) for (const v of alternate[kind] as unknown[]) parts.push(`${name}${one(v)}`);
  };
  add("walk", "");
  for (const kind of ["burrow", "climb", "fly", "swim"]) add(kind, `${cap(kind)} `);
  if (isObj(speed.choose)) parts.push(`${cap((speed.choose.from as string[]).join(" or "))} ${speed.choose.amount} ft.${speed.choose.note ? ` ${speed.choose.note}` : ""}`);
  return `${parts.filter(Boolean).join(", ")}${typeof speed.note === "string" ? ` ${speed.note}` : ""}`;
}

/** Which kinds of movement it has beyond walking, for filtering. */
export function speedKinds(speed: unknown): string[] {
  if (!isObj(speed)) return [];
  return ["burrow", "climb", "fly", "swim"].filter((k) => speed[k] !== undefined && speed[k] !== 0);
}

/** Damage immunities/resistances/vulnerabilities, with their notes ("from nonmagical attacks"). */
export function damageListText(list: unknown, key: "immune" | "resist" | "vulnerable"): string {
  if (!Array.isArray(list)) return "";
  const plain: string[] = [];
  const special: string[] = [];
  for (const d of list) {
    if (typeof d === "string") plain.push(d);
    else if (isObj(d)) {
      if (typeof d.special === "string") special.push(d.special);
      else {
        const inner = damageListText(d[key], key);
        special.push(`${d.preNote ? `${d.preNote} ` : ""}${inner}${d.note ? ` ${d.note}` : ""}`);
      }
    }
  }
  return [plain.join(", "), ...special].filter(Boolean).join("; ");
}

/** Every damage type named in a defense list, for filtering. */
export function damageTypes(list: unknown, key: "immune" | "resist" | "vulnerable"): string[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((d) => (typeof d === "string" ? [d] : isObj(d) && Array.isArray(d[key]) ? damageTypes(d[key], key) : []));
}

export function conditionListText(list: unknown): string {
  if (!Array.isArray(list)) return "";
  return list
    .map((c) => (typeof c === "string" ? c : isObj(c) ? (typeof c.special === "string" ? c.special : `${conditionListText(c.conditionImmune)}${c.note ? ` ${c.note}` : ""}`) : ""))
    .filter(Boolean)
    .join(", ");
}

/**
 * The creature's initiative in a 2024 stat block, "+7 (17)": Dexterity plus proficiency when it has it, and the score
 * for not rolling, 5 higher with Advantage and 5 lower with Disadvantage. A form without a Dexterity score of its own
 * has none.
 */
export function initiativeText(m: Obj): string {
  const init = m.initiative;
  let bonus: number;
  if (typeof init === "number") bonus = init;
  else if (isObj(init) && typeof init.initiative === "number") bonus = init.initiative;
  else if (typeof m.dex !== "number") return "—";
  else bonus = abilityModifier(m.dex) + (isObj(init) && typeof init.proficiency === "number" && crValue(m.cr) >= 0 ? init.proficiency * proficiencyBonus(m.cr) : 0);
  const mode = isObj(init) ? init.advantageMode : undefined;
  return `${signed(bonus)} (${10 + bonus + (mode === "adv" ? 5 : mode === "dis" ? -5 : 0)}${mode === "adv" ? ", with Advantage" : mode === "dis" ? ", with Disadvantage" : ""})`;
}

/** Passive Perception: the book's number (or formula), else 10 plus the Wisdom modifier; none without a Wisdom score. */
export function passivePerception(m: Obj): string {
  if (m.passive != null) return String(m.passive);
  return typeof m.wis === "number" ? String(10 + abilityModifier(m.wis)) : "—";
}

/** "Small Fey (goblinoid), typically neutral", "1st-level Expert; Medium Humanoid"; may contain {@tags}. */
export function monsterSubtitle(m: Obj): string {
  const type = isObj(m.type) ? m.type : {};
  const helper = type.sidekickType && !type.sidekickHidden ? `${cap(String(type.sidekickType))}${tagList(type.sidekickTags) ? ` (${tagList(type.sidekickTags)})` : ""};` : "";
  const what = [cap(typeText(m.type)), typeof m.typeNote === "string" ? m.typeNote : ""].filter(Boolean).join(" ");
  const alignment = m.alignment ? `${typeof m.alignmentPrefix === "string" ? m.alignmentPrefix : ""}${alignmentText(m.alignment)}` : "";
  const kind = [what, alignment].filter(Boolean).join(what.includes(",") ? "; " : ", ");
  return [typeof m.level === "number" ? `${ordinal(m.level)}-level` : "", helper, sizeText(m.size), typeof m.sizeNote === "string" ? m.sizeNote : "", kind].filter(Boolean).join(" ");
}

/** How often a creature casts the spells of a list, by the field it is in; the list's key is the number of uses. */
const SPELL_USES: [string, (n: number) => string][] = [
  ["recharge", (n) => (n === 6 ? "Recharge 6" : `Recharge ${n}–6`)],
  ["legendary", (n) => `${n} legendary action${n === 1 ? "" : "s"}`],
  ["charges", (n) => `${n} charge${n === 1 ? "" : "s"}`],
  ["rest", (n) => `${n}/rest`],
  ["restLong", (n) => `${n}/long rest`],
  ["daily", (n) => `${n}/day`],
  ["weekly", (n) => `${n}/week`],
  ["monthly", (n) => `${n}/month`],
  ["yearly", (n) => `${n}/year`],
];

/** A creature's spells as its stat block lists them: at will, by number of uses, as rituals and by level. Lists that the text gives in its own words are left out. */
export function spellGroups(entry: Obj): { label: string; spells: string[] }[] {
  const hidden = new Set(Array.isArray(entry.hidden) ? entry.hidden.map(String) : []);
  const names = (list: unknown) => (Array.isArray(list) ? list : []).flatMap((s) => (typeof s === "string" ? [s] : isObj(s) && s.hidden !== true && typeof s.entry === "string" ? [s.entry] : []));
  const out: { label: string; spells: string[] }[] = [];
  const add = (field: string, label: string) => {
    if (entry[field] && !hidden.has(field)) out.push({ label, spells: names(entry[field]) });
  };
  add("constant", "Constant");
  add("will", "At will");
  for (const [field, uses] of SPELL_USES) {
    const lists = entry[field];
    if (!isObj(lists) || hidden.has(field)) continue;
    // "1e": once for each of them
    const groups = Object.entries(lists).sort(([a], [b]) => parseInt(b, 10) - parseInt(a, 10));
    for (const [key, list] of groups) out.push({ label: `${uses(parseInt(key, 10))}${key.endsWith("e") ? " each" : ""}`, spells: names(list) });
  }
  add("ritual", "Rituals");
  if (isObj(entry.spells) && !hidden.has("spells")) {
    for (const [key, info] of Object.entries(entry.spells).sort(([a], [b]) => Number(a) - Number(b))) {
      if (!isObj(info)) continue;
      const level = Number(key);
      const lower = typeof info.lower === "number" && info.lower !== level ? info.lower : null;
      const slots = typeof info.slots === "number" ? info.slots : null;
      // slots of one level for the spells of several (a warlock's): "1st–5th level (2 5th-level slots)"
      const has = slots === null ? " (at will)" : slots > 0 ? ` (${slots} ${lower === null ? "" : `${ordinal(level)}-level `}slot${slots === 1 ? "" : "s"})` : "";
      out.push({ label: `${level === 0 ? "Cantrips" : `${lower === null ? "" : `${ordinal(lower)}–`}${ordinal(level)} level`}${has}`, spells: names(info.spells) });
    }
  }
  return out.filter((g) => g.spells.length > 0 || / level/.test(g.label));
}
