/**
 * Encounter mode: a fight the DM runs on a campaign's encounter (initiative order, rounds, hit points, conditions),
 * and what a creature's conditions do to the attacks and saves made against it. The rules of the 2014 and 2024
 * Player's Handbooks agree on all of these:
 *   attacks against it: advantage when it is Blinded, Paralyzed, Petrified, Restrained, Stunned or Unconscious, or
 *     outlined by Faerie Fire; Prone gives advantage within 5 ft and disadvantage farther away; Invisible and Dodging
 *     give disadvantage. A hit within 5 ft on a Paralyzed or Unconscious creature is a critical hit.
 *   its saves: Paralyzed, Petrified, Stunned and Unconscious fail Strength and Dexterity saves; Restrained has
 *     disadvantage on Dexterity saves; Dodging has advantage on them.
 *   Frightened, Charmed, Poisoned, Grappled and Deafened change what the creature itself does, not attacks against it.
 * Advantage and disadvantage do not add up: one or more of each and the roll is normal.
 */
import type { Advantage } from "@/lib/rules/battle";
import { startTurn, type MonsterState } from "@/lib/rules/monster-actions";

export interface FightCondition {
  name: string;
  /** who marked it (a character's name, or "DM") */
  by?: string;
  /** set by the player on their own sheet or simulator (the DM can't take it off) */
  fromSheet?: boolean;
}

/** A monster's uses, recharges and legendary actions are kept with it (the DM's only: players never get them). */
export interface Combatant extends MonsterState {
  id: string;
  kind: "pc" | "monster" | "npc";
  name: string;
  characterId?: string;
  initiative?: number | null;
  initiativeBonus?: number;
  /** the DM's only (players see health instead) */
  hp?: number;
  maxHp?: number;
  ac?: number | null;
  saves?: Record<string, number>;
  link?: { category: string; key: string; name: string } | null;
  notes?: string;
  hidden?: boolean;
  /** a player character's, from their simulator (the DM's view only) */
  tempHp?: number;
  /** a player character's passive Perception, from their simulator (the DM's view only) */
  passive?: number;
  deathSaves?: { successes: number; failures: number };
  /** what players see of a monster: unhurt, hurt, bloodied, down */
  health?: "unhurt" | "hurt" | "bloodied" | "down";
  conditions: FightCondition[];
  /** what the start of its last turn rolled: its recharges ("Fire Breath: 6, back") */
  turnNotes?: string[];
}

export interface Fight {
  revision: number;
  active: boolean;
  round: number;
  /** the creature whose turn it is (its id) */
  turn: string | null;
  /** players see monsters' armor class and saves */
  shareStats: boolean;
  combatants: Combatant[];
  /** how long conditions last (see FightTimer); missing in fights saved before durations */
  timers?: FightTimer[];
  /** what the DM did lately, oldest first (see FightHistoryEntry); the DM's only */
  history?: FightHistoryEntry[];
}

/** What a monster or NPC looked like before and after a change the DM can undo (only the fields it changed). */
export interface CreatureChange {
  target: string;
  before: Partial<Pick<Combatant, "hp" | "conditions">>;
  after: Partial<Pick<Combatant, "hp" | "conditions">>;
  /** how long the conditions the change took off have left (it runs on while turns pass), put back with them on an undo */
  timers?: FightTimer[];
}

/** A party member's state before a party effect, and the revision the effect left (the server's PartySnapshot). */
export interface PartyChange {
  characterId: string;
  revision: number;
  before: unknown;
  /** how long the conditions the effect took off have left (it runs on while turns pass), put back with them on an undo */
  timers?: FightTimer[];
}

/**
 * One thing the DM did in the fight, in words, and how to take it back: creatures' fields put back while they still
 * look as the change left them, party members' states put back by the server while nothing else changed them.
 */
export interface FightHistoryEntry {
  id: string;
  /** ISO time */
  at: string;
  text: string;
  /** who did it: "DM", or the player's character who marked it (the server adds those); missing in older entries */
  by?: string;
  /** what moved, from and to: "Wolf: 20 → 8 HP" */
  values?: string[];
  creatures?: CreatureChange[];
  party?: PartyChange[];
  /** the whole entry was taken back (its creatures and every party member) */
  undone?: boolean;
  /** its creatures were put back (an entry with party members too waits for them) */
  creaturesUndone?: boolean;
  /** the party members already put back, when some of them could not be (changed since): a retry skips them */
  partyUndone?: string[];
}

/** How many entries the fight keeps (the newest). */
export const HISTORY_KEPT = 30;

/** The fight with one more history entry, the oldest dropped past HISTORY_KEPT. */
export function withHistory(fight: Fight, entry: FightHistoryEntry): Fight {
  return { ...fight, history: [...(fight.history ?? []), entry].slice(-HISTORY_KEPT) };
}

/** The history with each timer it keeps for an undo changed. */
function withKeptTimers(history: FightHistoryEntry[] | undefined, change: (t: FightTimer) => FightTimer): FightHistoryEntry[] | undefined {
  const each = <T extends { timers?: FightTimer[] }>(list: T[]) => list.map((x) => (x.timers ? { ...x, timers: x.timers.map(change) } : x));
  return history?.map((e) => ({ ...e, ...(e.creatures ? { creatures: each(e.creatures) } : {}), ...(e.party ? { party: each(e.party) } : {}) }));
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** A party member's conditions kept in the fight itself: what their own sheet adds is shown with them, never changed here. */
const marked = (c: Combatant, conditions: FightCondition[]) => (c.kind === "pc" ? conditions.filter((k) => !k.fromSheet) : conditions);

/** Creatures that changed since the entry (an undo would take back more than it): empty when it can be undone. */
export function changedSince(fight: Fight, entry: FightHistoryEntry): string[] {
  return (entry.creatures ?? []).flatMap((ch) => {
    const c = fight.combatants.find((x) => x.id === ch.target);
    if (!c) return [ch.target];
    return Object.entries(ch.after).every(([k, v]) => sameJson(k === "conditions" ? marked(c, c.conditions) : c[k as keyof Combatant], k === "conditions" ? marked(c, v as FightCondition[]) : v)) ? [] : [c.name];
  });
}

/** Whether every part of the entry has been taken back. */
function allUndone(e: FightHistoryEntry): boolean {
  const creatures = !e.creatures?.length || !!e.creaturesUndone;
  const party = (e.party ?? []).every((p) => (e.partyUndone ?? []).includes(p.characterId));
  return creatures && party;
}

/**
 * The fight with the entry's creature changes taken back (check changedSince first): conditions it took off come back
 * with the time they have left by now, and the entry is marked undone once its party members are put back too.
 */
export function undoCreatures(fight: Fight, entryId: string): Fight {
  const entry = (fight.history ?? []).find((e) => e.id === entryId);
  if (!entry || entry.undone || entry.creaturesUndone || changedSince(fight, entry).length) return fight;
  const have = new Set((fight.timers ?? []).map((t) => t.id));
  const back = (entry.creatures ?? []).flatMap((ch) => ch.timers ?? []).filter((t) => !have.has(t.id));
  return {
    ...fight,
    timers: back.length ? [...(fight.timers ?? []), ...back] : fight.timers,
    combatants: fight.combatants.map((c) => {
      const ch = (entry.creatures ?? []).find((x) => x.target === c.id);
      if (!ch) return c;
      const conditions = ch.before.conditions && c.kind === "pc" ? [...marked(c, ch.before.conditions), ...c.conditions.filter((k) => k.fromSheet)] : ch.before.conditions;
      return { ...c, ...ch.before, ...(conditions ? { conditions } : {}) };
    }),
    history: (fight.history ?? []).map((e) => (e.id === entryId ? markUndone({ ...e, creaturesUndone: true }) : e)),
  };
}

const markUndone = (e: FightHistoryEntry): FightHistoryEntry => (allUndone(e) ? { ...e, undone: true } : e);

/** The fight with one party member of the entry put back (the server's undo succeeded or had already been done). */
export function partyUndone(fight: Fight, entryId: string, characterId: string): Fight {
  const entry = (fight.history ?? []).find((e) => e.id === entryId);
  if (!entry || (entry.partyUndone ?? []).includes(characterId)) return fight;
  const have = new Set((fight.timers ?? []).map((t) => t.id));
  const back = ((entry.party ?? []).find((p) => p.characterId === characterId)?.timers ?? []).filter((t) => !have.has(t.id));
  return {
    ...fight,
    timers: back.length ? [...(fight.timers ?? []), ...back] : fight.timers,
    history: (fight.history ?? []).map((e) =>
      e.id === entryId && !(e.partyUndone ?? []).includes(characterId) ? markUndone({ ...e, partyUndone: [...(e.partyUndone ?? []), characterId] }) : e,
    ),
  };
}

/** The party members of the entry still to put back. */
export function partyToUndo(entry: FightHistoryEntry): PartyChange[] {
  return (entry.party ?? []).filter((p) => !(entry.partyUndone ?? []).includes(p.characterId));
}

/** "Wolf: 20 → 8 HP": a figure a change moved, or null when it didn't. */
export function movedLine(name: string, unit: string, before: number | null | undefined, after: number | null | undefined): string | null {
  return before == null || after == null || before === after ? null : `${name}: ${before} → ${after} ${unit}`;
}

/** The fight with changed creatures, and the history entry that can take the change back. */
export function changeCreatures(fight: Fight, patches: { target: string; patch: Partial<Pick<Combatant, "hp" | "conditions">> }[], entry: { id: string; at: string; text: string; by?: string }): Fight {
  const creatures: CreatureChange[] = [];
  const values: string[] = [];
  const combatants = fight.combatants.map((c) => {
    const p = patches.find((x) => x.target === c.id);
    if (!p) return c;
    const before = Object.fromEntries(Object.keys(p.patch).map((k) => [k, c[k as keyof Combatant]])) as CreatureChange["before"];
    // the conditions it loses keep how long they had left, for an undo (the page drops their timers as lapsed)
    const lost = p.patch.conditions ? c.conditions.filter((k) => !p.patch.conditions!.some((x) => x.name === k.name)).map((k) => k.name) : [];
    const timers = (fight.timers ?? []).filter((t) => t.target === c.id && lost.includes(t.condition));
    creatures.push(timers.length ? { target: c.id, before, after: p.patch, timers } : { target: c.id, before, after: p.patch });
    const moved = p.patch.hp === undefined ? null : movedLine(c.name, "HP", c.hp, p.patch.hp);
    if (moved) values.push(moved);
    return { ...c, ...p.patch };
  });
  return withHistory({ ...fight, combatants }, { ...entry, creatures, ...(values.length ? { values } : {}) });
}

/**
 * The fight without a creature. On its own turn the turn passes on first, so the order goes on where it was. What
 * lasted until its turn ends when the creature after it starts its turn: the moment its own would have come by.
 */
export function withoutCombatant(fight: Fight, id: string, random: () => number = Math.random): Fight {
  const order = inOrder(fight.combatants);
  const at = order.findIndex((c) => c.id === id);
  if (at < 0) return fight;
  const passed = fight.turn === id ? (order.length > 1 ? nextTurn(fight, random) : { ...fight, turn: null }) : fight;
  const after = order.length > 1 ? order[(at + 1) % order.length].id : undefined;
  const handOn = (t: FightTimer): FightTimer => (t.of === id && after ? { ...t, of: after, at: "start" } : t);
  return {
    ...passed,
    combatants: passed.combatants.filter((c) => c.id !== id),
    timers: (passed.timers ?? []).filter((t) => t.target !== id).map(handOn),
    history: withKeptTimers(passed.history, handOn),
  };
}

/** The timers that run out when a creature is taken out of the fight (for party members' conditions: their own state). */
export function expiredOnRemoval(fight: Fight, id: string): FightTimer[] {
  return fight.turn === id ? expiredOnNextTurn(fight).filter((t) => t.target !== id) : [];
}


/**
 * How long a condition on a creature lasts: until the start or end of a creature's turn, after `turns` of them (1: its
 * next turn; 10: a minute), or while a creature concentrates (the spell that put it there). The DM's Next turn ends
 * the ones that run out; the DM's page ends the concentration ones when the concentration ends.
 */
export interface FightTimer {
  id: string;
  /** the creature the condition is on */
  target: string;
  condition: string;
  at?: "start" | "end";
  /** whose turn counts (a creature's id) */
  of?: string;
  turns?: number;
  /** the creature whose concentration it lasts for */
  concentration?: string;
  /** a saving throw at the end of each of its creature's turns ends it: the DM is reminded (see savesDue) */
  save?: boolean;
}

/** A timer's few words for the page: "until the end of Ogre's next turn", "2 rounds", "while Ash concentrates". */
export function timerLabel(t: FightTimer, nameOf: (id: string) => string): string {
  const save = t.save ? " (a save at the end of its turns ends it)" : "";
  if (t.concentration) return `while ${nameOf(t.concentration)} concentrates${save}`;
  // no end of its own: only the save (or the DM) ends it
  if (!t.of && t.save) return "until a save at the end of its turns";
  const who = t.of ? `${nameOf(t.of)}'s` : "its";
  const turns = t.turns ?? 1;
  return `${turns === 1 ? `until the ${t.at ?? "start"} of ${who} next turn` : `${turns} rounds (at the ${t.at ?? "start"} of ${who} turn)`}${save}`;
}

/** How long the DM says a condition lasts, as chosen on the page. */
export interface DurationChoice {
  /** "": until taken off; a number of rounds; the start or end of a creature's next turn; while a creature concentrates ("conc:<id>") */
  kind: "" | "rounds" | "start" | "end" | `conc:${string}`;
  /** whose turns count ("": the creature the condition is on) */
  of: string;
  rounds: number;
  /** a save at the end of each of its turns ends it */
  save: boolean;
}

export const UNTIL_TAKEN_OFF: DurationChoice = { kind: "", of: "", rounds: 10, save: false };

/** The timer for a condition put on `target` with that duration; null when nothing ends it but the DM. */
export function timerFor(d: DurationChoice, target: string): Omit<FightTimer, "id" | "target" | "condition"> | null {
  const save = d.save ? { save: true } : {};
  if (d.kind.startsWith("conc:")) return { concentration: d.kind.slice(5), ...save };
  const of = d.of || target;
  if (d.kind === "rounds") return { at: "start", of, turns: Math.min(1000, Math.max(1, Math.floor(d.rounds) || 1)), ...save };
  if (d.kind === "start" || d.kind === "end") return { at: d.kind, of, turns: 1, ...save };
  return d.save ? { save: true } : null;
}

/** The conditions whose saving throw is due now: the creature whose turn it is ends its turn with them on. */
export function savesDue(fight: Fight): FightTimer[] {
  const ending = fight.combatants.find((c) => c.id === fight.turn);
  if (!ending) return [];
  return (fight.timers ?? []).filter((t) => t.save && t.target === ending.id && ending.conditions.some((k) => k.name === t.condition));
}

/**
 * The timers that run out when the turn passes from `ended` (its turn ends) to `starting` (its turn starts): each
 * counts down when its creature's turn ends or starts as it says. Returns the timers left and those that ran out.
 */
export function countDown(timers: FightTimer[], ended: string | null, starting: string): { left: FightTimer[]; expired: FightTimer[] } {
  const left: FightTimer[] = [];
  const expired: FightTimer[] = [];
  for (const t of timers) {
    // neither lasts a number of turns: the concentration, or the save, ends it
    if (t.concentration || !t.of) {
      left.push(t);
      continue;
    }
    const counts = (t.at === "end" && ended !== null && t.of === ended) || ((t.at ?? "start") === "start" && t.of === starting);
    const turns = (t.turns ?? 1) - (counts ? 1 : 0);
    if (turns <= 0) expired.push(t);
    else left.push(counts ? { ...t, turns } : t);
  }
  return { left, expired };
}

/** Whether a creature in the fight is concentrating (marked, or its player's simulator says so). */
function concentratingNow(fight: Fight, id: string): boolean {
  const c = fight.combatants.find((x) => x.id === id);
  return !!c && c.conditions.some((k) => k.name === "Concentrating");
}

/**
 * Timers that no longer hold: the creature concentrating stopped (or left the fight), or the creature the condition is
 * on left the fight or lost the condition by other means.
 */
export function lapsedTimers(fight: Fight): FightTimer[] {
  return (fight.timers ?? []).filter((t) => {
    const target = fight.combatants.find((c) => c.id === t.target);
    if (!target || !target.conditions.some((k) => k.name === t.condition)) return true;
    return !!t.concentration && !concentratingNow(fight, t.concentration);
  });
}

/** The fight without these timers and, on monsters and NPCs, their conditions (a party member's are in their own state). */
export function withoutTimers(fight: Fight, gone: FightTimer[]): Fight {
  if (gone.length === 0) return fight;
  const ids = new Set(gone.map((t) => t.id));
  return {
    ...fight,
    timers: (fight.timers ?? []).filter((t) => !ids.has(t.id)),
    combatants: fight.combatants.map((c) => {
      if (c.kind === "pc") return c;
      const names = gone.filter((t) => t.target === c.id).map((t) => t.condition);
      return names.length ? { ...c, conditions: c.conditions.filter((k) => !(names.includes(k.name) && !k.fromSheet)) } : c;
    }),
  };
}

export const EMPTY_FIGHT: Fight = { revision: 0, active: false, round: 1, turn: null, shareStats: false, combatants: [] };

/** What players and the DM can mark on a creature (the server allows the same list). */
export const MARKS: { name: string; note: string }[] = [
  { name: "Blinded", note: "attacks against it have advantage" },
  { name: "Charmed", note: "can't attack whoever charmed it" },
  { name: "Deafened", note: "can't hear" },
  { name: "Frightened", note: "its own attacks and checks have disadvantage while it sees the source" },
  { name: "Grappled", note: "speed 0" },
  { name: "Incapacitated", note: "no actions or reactions" },
  { name: "Invisible", note: "attacks against it have disadvantage" },
  { name: "Paralyzed", note: "advantage against it; hits within 5 ft are critical; fails Str and Dex saves" },
  { name: "Petrified", note: "advantage against it; fails Str and Dex saves" },
  { name: "Poisoned", note: "its own attacks and checks have disadvantage" },
  { name: "Prone", note: "advantage within 5 ft, disadvantage from farther away" },
  { name: "Restrained", note: "advantage against it; disadvantage on its Dex saves" },
  { name: "Stunned", note: "advantage against it; fails Str and Dex saves" },
  { name: "Unconscious", note: "advantage against it; hits within 5 ft are critical; fails Str and Dex saves" },
  { name: "Faerie Fire", note: "attacks against it have advantage; it can't be invisible" },
  { name: "Dodging", note: "attacks against it have disadvantage; advantage on its Dex saves" },
  { name: "Guiding Bolt", note: "the next attack against it has advantage" },
  { name: "Reckless", note: "attacks against it have advantage (Reckless Attack) until its next turn" },
  { name: "Vexed", note: "whoever vexed it has advantage on the next attack (Vex mastery)" },
  { name: "Hex", note: "the warlock's hits deal an extra 1d6 necrotic" },
  { name: "Hunter's Mark", note: "the ranger's hits deal an extra 1d6 (1d10 Foe Slayer)" },
  { name: "Bane", note: "−1d4 to its attacks and saves" },
  { name: "Bless", note: "+1d4 to its attacks and saves" },
  { name: "Concentrating", note: "it is holding a spell: damage makes it save" },
];

const has = (conditions: readonly (FightCondition | string)[], name: string) => conditions.some((c) => (typeof c === "string" ? c : c.name).toLowerCase() === name.toLowerCase());

export interface AttackRoll {
  advantage: Advantage;
  /** why: each source of advantage and of disadvantage */
  for: string[];
  against: string[];
  /** a hit is a critical hit (Paralyzed or Unconscious within 5 ft) */
  autoCrit: boolean;
  notes: string[];
}

/**
 * An attack's roll against a target: the player's own choice (from the Help action, a feature), their own conditions
 * (Poisoned, Prone…, and Invisible for advantage), the target's conditions, and a ranged attack with the target
 * within 5 ft.
 */
export function attackRoll(o: {
  melee: boolean;
  within5: boolean;
  manual: Advantage;
  /** the attacker's conditions that give its attacks disadvantage (Blinded, Frightened, Poisoned, Prone, Restrained, exhaustion) */
  ownDisadvantage: string[];
  ownInvisible: boolean;
  target: readonly (FightCondition | string)[];
}): AttackRoll {
  const pro: string[] = [];
  const con: string[] = [];
  const notes: string[] = [];
  if (o.manual === "advantage") pro.push("you chose advantage");
  if (o.manual === "disadvantage") con.push("you chose disadvantage");
  con.push(...o.ownDisadvantage.map((c) => `you are ${c}`));
  if (o.ownInvisible && !has(o.target, "Blinded")) pro.push("you are Invisible");
  const t = o.target;
  for (const c of ["Blinded", "Paralyzed", "Petrified", "Restrained", "Stunned", "Unconscious"]) if (has(t, c)) pro.push(`it is ${c}`);
  if (has(t, "Faerie Fire")) pro.push("Faerie Fire");
  if (has(t, "Guiding Bolt")) pro.push("Guiding Bolt (this attack only)");
  if (has(t, "Reckless")) pro.push("it attacked recklessly");
  if (has(t, "Vexed")) pro.push("Vex (if you vexed it)");
  if (has(t, "Prone")) {
    if (o.within5) pro.push("it is Prone, within 5 ft");
    else con.push("it is Prone, beyond 5 ft");
  }
  if (has(t, "Invisible") && !has(t, "Faerie Fire")) con.push("it is Invisible");
  if (has(t, "Dodging")) con.push("it is Dodging");
  if (!o.melee && o.within5 && !has(t, "Incapacitated") && !has(t, "Paralyzed") && !has(t, "Stunned") && !has(t, "Unconscious") && !has(t, "Petrified")) con.push("ranged attack within 5 ft of it");
  if (has(t, "Hex")) notes.push("Hex: +1d6 necrotic if it is yours");
  if (has(t, "Hunter's Mark")) notes.push("Hunter's Mark: +1d6 if it is yours");
  const advantage: Advantage = pro.length && !con.length ? "advantage" : con.length && !pro.length ? "disadvantage" : "normal";
  const autoCrit = o.within5 && (has(t, "Paralyzed") || has(t, "Unconscious"));
  return { advantage, for: pro, against: con, autoCrit, notes };
}

/** What the target's conditions do to its save against a spell or effect of yours. */
export function targetSave(target: readonly (FightCondition | string)[], ability: string): { autoFail: boolean; advantage: Advantage; notes: string[] } {
  const a = ability.slice(0, 3).toLowerCase();
  const notes: string[] = [];
  const failing = ["Paralyzed", "Petrified", "Stunned", "Unconscious"].find((c) => has(target, c));
  if ((a === "str" || a === "dex") && failing) return { autoFail: true, advantage: "normal", notes: [`it is ${failing}: fails automatically`] };
  let pro = 0;
  let con = 0;
  if (a === "dex" && has(target, "Restrained")) {
    con++;
    notes.push("Restrained: disadvantage");
  }
  if (a === "dex" && has(target, "Dodging")) {
    pro++;
    notes.push("Dodging: advantage");
  }
  if (has(target, "Bane")) notes.push("Bane: −1d4");
  if (has(target, "Bless")) notes.push("Bless: +1d4");
  return { autoFail: false, advantage: pro && !con ? "advantage" : con && !pro ? "disadvantage" : "normal", notes };
}

/** The chance a creature with this save bonus fails against a DC, with advantage or disadvantage. */
export function failChanceWith(dc: number, bonus: number, advantage: Advantage): number {
  const success = Math.min(1, Math.max(0, (21 - (dc - bonus)) / 20));
  const s = advantage === "advantage" ? 1 - (1 - success) ** 2 : advantage === "disadvantage" ? success ** 2 : success;
  return 1 - s;
}

/** The order of play: highest initiative first; ties keep the order they were added in. */
export function inOrder(combatants: Combatant[]): Combatant[] {
  return combatants
    .map((c, i) => ({ c, i }))
    .sort((x, y) => (y.c.initiative ?? -99) - (x.c.initiative ?? -99) || (y.c.initiativeBonus ?? 0) - (x.c.initiativeBonus ?? 0) || x.i - y.i)
    .map((x) => x.c);
}

/**
 * The next creature's turn (a new round after the last); creatures at 0 hit points are still in the order. A monster's
 * turn starts with its legendary actions back and a d6 for each recharge it spent.
 */
export function nextTurn(fight: Fight, random: () => number = Math.random): Fight {
  const order = inOrder(fight.combatants);
  if (order.length === 0) return fight;
  const at = order.findIndex((c) => c.id === fight.turn);
  const next = at < 0 ? 0 : (at + 1) % order.length;
  const round = at >= 0 && next === 0 ? fight.round + 1 : fight.round;
  const id = order[next].id;
  // conditions whose time ran out (a party member's go through their own state: see expiredOnNextTurn)
  // the timers that counted down keep their new count (a 10-round condition is 9 rounds from ending, and so on)
  const ended = at >= 0 ? fight.turn : null;
  const { left, expired } = countDown(fight.timers ?? [], ended, id);
  // a condition an undo may still bring back runs on as well; one that would be over then ends at its next moment
  const history = withKeptTimers(fight.history, (t) => countDown([t], ended, id).left[0] ?? { ...t, turns: 1 });
  fight = withoutTimers({ ...fight, timers: [...left, ...expired], history }, expired);
  // what lasts until the start of a creature's next turn ends now: its Dodge, its Reckless Attack
  const combatants = fight.combatants.map((c) => {
    if (c.id !== id) return c;
    const next = { ...c, conditions: c.conditions.filter((k) => k.name !== "Dodging" && k.name !== "Reckless") };
    if (c.kind === "pc") return next;
    // last turn's recharge rolls are old news
    if (!c.recharging && !c.legendarySpent) return { ...next, turnNotes: undefined };
    const { state, rolls } = startTurn(c, random);
    return { ...next, recharging: state.recharging, legendarySpent: state.legendarySpent, turnNotes: rolls.length ? rolls : undefined };
  });
  return { ...fight, combatants, turn: id, round };
}

/** The timers the DM's next Next turn ends (for a party member's conditions, which live in their own state). */
export function expiredOnNextTurn(fight: Fight): FightTimer[] {
  const order = inOrder(fight.combatants);
  if (order.length === 0) return [];
  const at = order.findIndex((c) => c.id === fight.turn);
  const next = at < 0 ? 0 : (at + 1) % order.length;
  return countDown(fight.timers ?? [], at >= 0 ? fight.turn : null, order[next].id).expired;
}

/** How hurt a creature looks. */
export function health(hp: number, max: number): Combatant["health"] {
  return hp <= 0 ? "down" : max <= 0 || hp >= max ? "unhurt" : hp * 2 <= max ? "bloodied" : "hurt";
}

const mod = (score: unknown) => Math.floor(((typeof score === "number" ? score : 10) - 10) / 2);

/** A challenge rating's proficiency bonus ("1/4" → 2, 5 → 3). */
export function proficiencyOf(cr: unknown): number {
  const raw = typeof cr === "object" && cr !== null ? (cr as { cr?: unknown }).cr : cr;
  const text = String(raw ?? "0");
  const n = text.includes("/") ? 0 : Number(text) || 0;
  return n < 5 ? 2 : Math.min(9, 2 + Math.floor((n - 1) / 4));
}

/**
 * A monster's numbers from the Compendium's bestiary entry (5etools' JSON): hit points, armor class, initiative
 * bonus (Dexterity, plus its proficiency where the 2024 stat block lists it) and saving throw bonuses.
 */
export function monsterStats(m: Record<string, unknown>): { hp: number; ac: number | null; initiativeBonus: number; saves: Record<string, number> } {
  const hp = (m.hp as { average?: number } | undefined)?.average ?? 1;
  const first = (m.ac as unknown[] | undefined)?.[0];
  const ac = typeof first === "number" ? first : typeof first === "object" && first !== null && typeof (first as { ac?: unknown }).ac === "number" ? (first as { ac: number }).ac : null;
  const pb = proficiencyOf(m.cr);
  const init = m.initiative as number | { proficiency?: number } | undefined;
  const initiativeBonus = typeof init === "number" ? init : mod(m.dex) + (init?.proficiency ?? 0) * pb;
  const saves: Record<string, number> = {};
  for (const a of ["str", "dex", "con", "int", "wis", "cha"]) {
    const listed = (m.save as Record<string, string> | undefined)?.[a];
    saves[a] = listed !== undefined ? Number(String(listed).replace(/[^\d+-]/g, "")) || 0 : mod(m[a]);
  }
  return { hp, ac, initiativeBonus, saves };
}

/**
 * A concentrating monster's save after a hit (the DM's board): Constitution save DC 10 or half the damage (at most 30),
 * rolled with the monster's own bonus. Kept, it goes on concentrating; failed, "Concentrating" comes off.
 */
export function concentrationCheck(damage: number, conSave: number, random: () => number = Math.random): { dc: number; d20: number; total: number; kept: boolean } {
  const dc = Math.min(30, Math.max(10, Math.floor(damage / 2)));
  const d20 = 1 + Math.floor(random() * 20);
  return { dc, d20, total: d20 + conSave, kept: d20 + conSave >= dc };
}

/** Whether a creature in the fight is marked as concentrating. */
export const isConcentrating = (c: { conditions: (FightCondition | string)[] }) => c.conditions.some((k) => (typeof k === "string" ? k : k.name) === "Concentrating");

