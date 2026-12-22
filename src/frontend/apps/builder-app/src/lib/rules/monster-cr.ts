/**
 * A homebrew monster's challenge rating worked out the way the 2014 Dungeon Master's Guide does it (chapter 9,
 * "Creating a Monster"): a defensive CR from its hit points, moved by its armor class; an offensive CR from its
 * damage per round, moved by its attack bonus or save DC; the final CR is their average. Effective hit points and
 * armor class take the guide's adjustments: resistances and immunities, vulnerabilities, flying, three or more
 * saving throws, and the Monster Features table (Magic Resistance, Legendary Resistance, and the DM's own extras).
 * The 2024 guide has no such method.
 *
 * Tables copied from the 5etools data (book-dmg.json: "Monster Statistics by Challenge Rating", "Effective Hit Points
 * Based on Resistances and Immunities", "Monster Features").
 */
import { average, type Roll } from "@/lib/rules/battle";
import { ABILITY_KEYS, type HomebrewMonster } from "@/lib/rules/homebrew";
import { homebrewKit } from "@/lib/rules/monster-actions";

interface StatsRow {
  cr: string;
  proficiency: number;
  ac: number;
  /** hit points, highest of the row (the lowest is the row before's highest + 1) */
  hp: number;
  attack: number;
  /** damage per round, highest of the row */
  damage: number;
  dc: number;
}

/** "Monster Statistics by Challenge Rating" (the ranges kept by their top end; CR 0's "≤ 13" and "≤ +3" as 13 and +3). */
export const MONSTER_STATS: readonly StatsRow[] = (
  [
    ["0", 2, 13, 6, 3, 1, 13],
    ["1/8", 2, 13, 35, 3, 3, 13],
    ["1/4", 2, 13, 49, 3, 5, 13],
    ["1/2", 2, 13, 70, 3, 8, 13],
    ["1", 2, 13, 85, 3, 14, 13],
    ["2", 2, 13, 100, 3, 20, 13],
    ["3", 2, 13, 115, 4, 26, 13],
    ["4", 2, 14, 130, 5, 32, 14],
    ["5", 3, 15, 145, 6, 38, 15],
    ["6", 3, 15, 160, 6, 44, 15],
    ["7", 3, 15, 175, 6, 50, 15],
    ["8", 3, 16, 190, 7, 56, 16],
    ["9", 4, 16, 205, 7, 62, 16],
    ["10", 4, 17, 220, 7, 68, 16],
    ["11", 4, 17, 235, 8, 74, 17],
    ["12", 4, 17, 250, 8, 80, 17],
    ["13", 5, 18, 265, 8, 86, 18],
    ["14", 5, 18, 280, 8, 92, 18],
    ["15", 5, 18, 295, 8, 98, 18],
    ["16", 5, 18, 310, 9, 104, 18],
    ["17", 6, 19, 325, 10, 110, 19],
    ["18", 6, 19, 340, 10, 116, 19],
    ["19", 6, 19, 355, 10, 122, 19],
    ["20", 6, 19, 400, 10, 140, 19],
    ["21", 7, 19, 445, 11, 158, 20],
    ["22", 7, 19, 490, 11, 176, 20],
    ["23", 7, 19, 535, 11, 194, 20],
    ["24", 7, 19, 580, 12, 212, 21],
    ["25", 8, 19, 625, 12, 230, 21],
    ["26", 8, 19, 670, 12, 248, 21],
    ["27", 8, 19, 715, 13, 266, 22],
    ["28", 8, 19, 760, 13, 284, 22],
    ["29", 9, 19, 805, 13, 302, 22],
    ["30", 9, 19, 850, 14, 320, 23],
  ] as const
).map(([cr, proficiency, ac, hp, attack, damage, dc]) => ({ cr, proficiency, ac, hp, attack, damage, dc }));

/** Every challenge rating, lowest first: the steps the guide's "up or down by 1" moves along. */
export const CR_STEPS: readonly string[] = MONSTER_STATS.map((r) => r.cr);

/** A challenge rating as the form may hold it ("1/2", "0.5", " 5 ") in the table's form, or null. */
export function crStep(cr: string | null | undefined): number | null {
  const text = String(cr ?? "").trim();
  const n = Number(text);
  const key = text === "0.125" || n === 0.125 ? "1/8" : n === 0.25 ? "1/4" : n === 0.5 ? "1/2" : Number.isInteger(n) && text !== "" ? String(n) : text;
  const i = CR_STEPS.indexOf(key);
  return i < 0 ? null : i;
}

const clampStep = (i: number) => Math.max(0, Math.min(CR_STEPS.length - 1, i));
/** The row whose range holds the value (hit points or damage); beyond the table, CR 30's. */
const rowFor = (value: number, column: "hp" | "damage") => {
  const i = MONSTER_STATS.findIndex((r) => value <= r[column]);
  return i < 0 ? MONSTER_STATS.length - 1 : i;
};
/** "up or down by 1 for every 2 points of difference" */
const stepsFor = (actual: number, expected: number) => Math.trunc((actual - expected) / 2);

/** By expected CR: 1–4, 5–10, 11–16, 17 or more (below 1 as 1–4). */
function band(step: number): 0 | 1 | 2 | 3 {
  const cr = step < 4 ? 0 : Number(CR_STEPS[step]);
  return cr <= 4 ? 0 : cr <= 10 ? 1 : cr <= 16 ? 2 : 3;
}
const RESISTANCE_MULTIPLIER = [2, 1.5, 1.25, 1] as const;
const IMMUNITY_MULTIPLIER = [2, 2, 1.5, 1.25] as const;
/** Monster Features: Legendary Resistance, effective hit points for each use a day */
const LEGENDARY_RESISTANCE_HP = [10, 20, 30, 30] as const;

export interface CrInput {
  hp: number;
  ac: number;
  /** the CR the DM aims for (the form's), which sets the size of the adjustments; else the CR its hit points suggest */
  expectedCr?: string | null;
  damagePerRound: number;
  attackBonus: number;
  saveDc: number;
  /** it relies more on saving throws than attacks: the offensive CR uses its save DC */
  usesSaves: boolean;
  /** resistant to several damage types (bludgeoning, piercing and slashing especially) */
  resistances: boolean;
  immunities: boolean;
  /** vulnerable to several common damage types: effective hit points halved */
  vulnerabilities: boolean;
  /** how many saving throw bonuses it has */
  savingThrows: number;
  /** it can fly and deal damage at range */
  fliesAndRanged: boolean;
  magicResistance: boolean;
  /** Legendary Resistance uses a day */
  legendaryResistances: number;
  /** other features from the Monster Features table, added by the DM */
  extraHp: number;
  extraAc: number;
  extraAttack: number;
}

export interface CrResult {
  expected: { cr: string; from: "form" | "hit points" };
  defensive: { hp: number; hpCr: string; ac: number; expectedAc: number; steps: number; cr: string; notes: string[] };
  offensive: { damage: number; damageCr: string; uses: "attack bonus" | "save DC"; value: number; expectedValue: number; steps: number; cr: string };
  final: string;
}

export function challengeRating(input: CrInput): CrResult {
  const fromForm = crStep(input.expectedCr);
  const expectedStep = fromForm ?? rowFor(Math.max(0, input.hp), "hp");
  const b = band(expectedStep);
  const notes: string[] = [];

  // defensive: effective hit points, then effective armor class against the row's
  // with both, the larger multiplier (the immunities')
  const [multiplierFor, why] = input.immunities ? [IMMUNITY_MULTIPLIER[b], "immunities"] : input.resistances ? [RESISTANCE_MULTIPLIER[b], "resistances"] : [1, ""];
  let multiplier: number = multiplierFor;
  if (multiplier !== 1) notes.push(`hit points × ${multiplier} for ${why}`);
  if (input.vulnerabilities) {
    multiplier /= 2;
    notes.push("hit points halved for vulnerabilities");
  }
  let hp = Math.floor(Math.max(0, input.hp) * multiplier);
  const legendary = Math.max(0, Math.floor(input.legendaryResistances)) * LEGENDARY_RESISTANCE_HP[b];
  if (legendary) notes.push(`+${legendary} hit points for Legendary Resistance`);
  if (input.extraHp) notes.push(`${input.extraHp > 0 ? "+" : ""}${input.extraHp} hit points from other features`);
  hp = Math.max(0, hp + legendary + Math.round(input.extraHp));

  let ac = input.ac;
  if (input.fliesAndRanged && expectedStep <= CR_STEPS.indexOf("10")) {
    ac += 2;
    notes.push("+2 armor class: flies and deals damage at range");
  }
  const saveBonus = input.savingThrows >= 5 ? 4 : input.savingThrows >= 3 ? 2 : 0;
  if (saveBonus) {
    ac += saveBonus;
    notes.push(`+${saveBonus} armor class for ${input.savingThrows} saving throw bonuses`);
  }
  if (input.magicResistance) {
    ac += 2;
    notes.push("+2 armor class for Magic Resistance");
  }
  if (input.extraAc) {
    ac += Math.round(input.extraAc);
    notes.push(`${input.extraAc > 0 ? "+" : ""}${Math.round(input.extraAc)} armor class from other features`);
  }
  const hpRow = rowFor(hp, "hp");
  const defSteps = stepsFor(ac, MONSTER_STATS[hpRow].ac);
  const defensive = clampStep(hpRow + defSteps);

  // offensive: damage per round (rounded down, as the guide does), then its attack bonus or save DC against the row's
  const damage = Math.floor(Math.max(0, input.damagePerRound));
  const damageRow = rowFor(damage, "damage");
  const uses = input.usesSaves ? "save DC" : "attack bonus";
  const value = input.usesSaves ? input.saveDc : input.attackBonus + Math.round(input.extraAttack);
  const expectedValue = input.usesSaves ? MONSTER_STATS[damageRow].dc : MONSTER_STATS[damageRow].attack;
  const offSteps = stepsFor(value, expectedValue);
  const offensive = clampStep(damageRow + offSteps);

  // the average, to the nearest challenge rating (halfway rounds up: defensive 2 and offensive 3 make 3)
  const final = clampStep(Math.round((defensive + offensive) / 2));
  return {
    expected: { cr: CR_STEPS[expectedStep], from: fromForm !== null ? "form" : "hit points" },
    defensive: { hp, hpCr: CR_STEPS[hpRow], ac, expectedAc: MONSTER_STATS[hpRow].ac, steps: defSteps, cr: CR_STEPS[defensive], notes },
    offensive: { damage, damageCr: CR_STEPS[damageRow], uses, value, expectedValue, steps: offSteps, cr: CR_STEPS[offensive] },
    final: CR_STEPS[final],
  };
}

/**
 * The CR that gives itself back when it is the one aimed for. Resistances, Legendary Resistance and flying are sized
 * by the expected CR, so taking the result as the new aim can move it (a resistant monster aimed at CR 5 that comes
 * out at 12 gets the smaller CR 11–16 multiplier once 12 is the aim). A few rounds settle it; where aims give each
 * other back in a circle (10 comes out at 11, 11 at 10, across a band's edge), the lowest of them.
 */
export function settledCr(input: CrInput): string {
  const tried: string[] = [];
  let cr = challengeRating(input).final;
  while (!tried.includes(cr) && tried.length < CR_STEPS.length) {
    tried.push(cr);
    const next = challengeRating({ ...input, expectedCr: cr }).final;
    if (next === cr) return cr;
    cr = next;
  }
  const circle = tried.slice(tried.indexOf(cr));
  return circle.reduce((low, c) => (CR_STEPS.indexOf(c) < CR_STEPS.indexOf(low) ? c : low), circle[0] ?? cr);
}

// ---- reading a homebrew stat block for the calculator's starting values (the DM can change all of them)

/** Something the monster does that deals damage, and how often it is counted in a round. */
export interface DamageOption {
  key: string;
  section: "action" | "bonus" | "reaction" | "legendary";
  name: string;
  /** average damage of one use, on a hit or a failed save */
  average: number;
  attackBonus?: number;
  dc?: number;
  /** recharges, uses a day or a legendary cost: not counted every round by default */
  limit?: string;
  /** uses counted per round in the starting values */
  perRound: number;
}

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, once: 1, twice: 2, thrice: 3 };
const DICE = /(\d+)d(\d+)(?:\s*([+−–-])\s*(\d+)(?!d))?/gi;

/** The average of the dice written in plain text ("2d8 + 9 slashing plus 2d8 force"). */
function writtenAverage(text: string): number {
  let sum = 0;
  for (const m of text.matchAll(DICE)) {
    const dice = (Number(m[1]) * (Number(m[2]) + 1)) / 2;
    const flat = m[4] ? (m[3] === "+" ? 1 : -1) * Number(m[4]) : 0;
    sum += dice + flat;
  }
  return sum;
}

const SECTION_ORDER = ["action", "bonus", "reaction", "legendary"] as const;

/** The damaging things a homebrew monster does, read from its stat block, with a guess at how many it uses a round. */
export function damageOptions(m: HomebrewMonster): DamageOption[] {
  const kit = homebrewKit(m);
  const multiattack = kit.actions.find((a) => a.multiattack)?.text ?? "";
  const out: DamageOption[] = [];
  // keyed by section and name (and which of that name), so a DM's count stays with its attack when others are added
  const seen = new Map<string, number>();
  kit.actions.forEach((a) => {
    if (a.multiattack || !(SECTION_ORDER as readonly string[]).includes(a.section)) return;
    const counted = a.damage.filter((d) => !(d as { condition?: string }).condition);
    // as written in the form: "(27 on average)", else the dice in the text after "Hit:" (or all of it)
    const onAverage = a.text.match(/\((\d+)\s+on average\)/i);
    const average_ =
      counted.length > 0 ? counted.reduce((s, d: Roll) => s + average(d), 0) : onAverage ? Number(onAverage[1]) : writtenAverage(a.text.split(/\bon a success/i)[0].replace(/^.*?\bHit:/i, ""));
    if (average_ <= 0) return;
    const attackBonus = a.attack?.bonus ?? (a.text.match(/([+−-]\d+)\s*to hit/i)?.[1] ? Number(a.text.match(/([+−-]\d+)\s*to hit/i)![1].replace("−", "-")) : undefined);
    const dc = a.save?.dc ?? (a.text.match(/\bDC\s*(\d+)/i) ? Number(a.text.match(/\bDC\s*(\d+)/i)![1]) : undefined);
    const limit = a.recharge ? `Recharge ${a.recharge}–6` : a.perDay ? `${a.perDay}/day` : /\bonce per (battle|combat|day)\b/i.test(a.name) ? "once" : a.section === "legendary" ? `legendary${a.cost ? `, costs ${a.cost}` : ""}` : undefined;
    const named = `${a.section}:${a.name}`;
    const nth = seen.get(named) ?? 0;
    seen.set(named, nth + 1);
    out.push({ key: `${named}:${nth}`, section: a.section as DamageOption["section"], name: a.name, average: Math.round(average_ * 10) / 10, attackBonus, dc, limit, perRound: 0 });
  });

  // how many of each a round: Multiattack's own words ("Three Great Cleaver attacks", "two with its claws"), else the strongest
  const everyRound = out.filter((o) => o.section === "action" && !o.limit);
  const bare = (name: string) => name.toLowerCase().replace(/^the\s+/, "").trim();
  let named = false;
  for (const o of everyRound) {
    const n = bare(o.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const before = multiattack.match(new RegExp(`\\b(one|two|three|four|five|six|\\d)\\s+(?:\\w+\\s+){0,3}?${n}`, "i"));
    const after = multiattack.match(new RegExp(`${n}\\w*\\s+(?:attacks?\\s+)?(once|twice|thrice)`, "i"));
    const count = before ? (NUMBERS[before[1].toLowerCase()] ?? Number(before[1])) : after ? NUMBERS[after[1].toLowerCase()] : 0;
    if (count) {
      o.perRound = count;
      named = true;
    }
  }
  if (!named && everyRound.length > 0) {
    const strongest = everyRound.reduce((a, b) => (b.average > a.average ? b : a));
    const total = multiattack.match(/\b(two|three|four|five|six|\d)\s+(?:\w+\s+)?attacks\b/i);
    strongest.perRound = total ? (NUMBERS[total[1].toLowerCase()] ?? Number(total[1])) : 1;
  }
  for (const o of out) if (o.section === "bonus" && !o.limit) o.perRound = 1;
  return out;
}

/** Counted damage per round of the options at the given uses. */
export function damagePerRound(options: readonly DamageOption[], perRound: (o: DamageOption) => number): number {
  return Math.round(options.reduce((s, o) => s + o.average * Math.max(0, perRound(o)), 0) * 10) / 10;
}

const DAMAGE_TYPES = /\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)\b/gi;

/**
 * Whether the defenses line lists the word ("Resistances:", "immune to") with several damage types after it: three
 * or more, or bludgeoning, piercing and slashing (from nonmagical attacks), as the guide means by "several".
 */
function several(text: string, word: RegExp): boolean {
  const m = text.match(word);
  if (!m) return false;
  // up to the end of the sentence or the next list ("Immunities: …", a condition list after ";")
  const rest = text.slice(m.index! + m[0].length).split(/\.\s|;|\b(?:resist|immun|vulnerab)\w*/i)[0];
  const types = new Set((rest.match(DAMAGE_TYPES) ?? []).map((t) => t.toLowerCase()));
  return types.size >= 3 || /nonmagical (attacks|weapons)/i.test(rest);
}

/** The calculator's starting values, read from the stat block (all of them the DM's to change). */
export function startingInput(m: HomebrewMonster, options: readonly DamageOption[]): CrInput {
  const counted = options.filter((o) => o.perRound > 0);
  const byAttack = counted.filter((o) => o.attackBonus !== undefined);
  const bySave = counted.filter((o) => o.attackBonus === undefined && o.dc !== undefined);
  const strongest = (list: DamageOption[]) => list.reduce<DamageOption | undefined>((a, b) => (!a || b.average * b.perRound > a.average * a.perRound ? b : a), undefined);
  const attackBonus = strongest(byAttack)?.attackBonus ?? Math.max(...options.map((o) => o.attackBonus ?? -99), -99);
  const dcs = options.map((o) => o.dc).filter((d): d is number => d !== undefined);
  const saveDamage = damagePerRound(bySave, (o) => o.perRound);
  const attackDamage = damagePerRound(byAttack, (o) => o.perRound);
  const defenses = m.defenses ?? "";
  const traits = m.traits ?? "";
  const legendary = traits.match(/Legendary Resistance\s*\((\d+)\/Day\)/i);
  const saves = (m.saves ?? "").split(/[,;]/).filter((p) => new RegExp(`^\\s*(${ABILITY_KEYS.join("|")})\\w*\\s*[+−-]\\d+`, "i").test(p)).length;
  const ranged = options.some((o) => o.dc !== undefined || /\branged?\b|\brange \d/i.test(o.name)) || /ranged|range \d+/i.test(`${m.actions ?? ""}`);
  return {
    hp: m.hp,
    ac: m.ac,
    expectedCr: m.cr,
    damagePerRound: damagePerRound(options, (o) => o.perRound),
    attackBonus: attackBonus > -99 ? attackBonus : 0,
    saveDc: dcs.length > 0 ? Math.max(...dcs) : 0,
    usesSaves: saveDamage > attackDamage || (byAttack.length === 0 && dcs.length > 0),
    resistances: several(defenses, /resist\w*:?/i),
    immunities: several(defenses, /immun\w*:?/i),
    vulnerabilities: several(defenses, /vulnerab\w*:?/i),
    savingThrows: saves,
    fliesAndRanged: /\bfly\b/i.test(m.speed ?? "") && ranged,
    magicResistance: /(^|\n)\s*Magic Resistance\b/i.test(traits),
    legendaryResistances: legendary ? Number(legendary[1]) : 0,
    extraHp: 0,
    extraAc: 0,
    extraAttack: 0,
  };
}
