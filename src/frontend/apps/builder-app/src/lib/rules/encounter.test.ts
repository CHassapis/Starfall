import { describe, expect, it } from "vitest";
import { attackRoll, changeCreatures, changedSince, expiredOnRemoval, HISTORY_KEPT, movedLine, partyToUndo, partyUndone, savesDue, timerFor, undoCreatures, UNTIL_TAKEN_OFF, withoutCombatant, withHistory, concentrationCheck, countDown, expiredOnNextTurn, lapsedTimers, timerLabel, withoutTimers, type FightTimer, failChanceWith, health, inOrder, isConcentrating, monsterStats, nextTurn, proficiencyOf, targetSave, type Fight } from "./encounter";

const roll = (target: string[], o: Partial<Parameters<typeof attackRoll>[0]> = {}) =>
  attackRoll({ melee: true, within5: true, manual: "normal", ownDisadvantage: [], ownInvisible: false, target, ...o });

describe("attackRoll", () => {
  it("gives advantage against a Restrained or Faerie Fire-lit target, nothing for a Frightened one", () => {
    expect(roll(["Restrained"]).advantage).toBe("advantage");
    expect(roll(["Faerie Fire"]).advantage).toBe("advantage");
    expect(roll(["Frightened"]).advantage).toBe("normal");
    expect(roll(["Poisoned", "Charmed", "Grappled"]).advantage).toBe("normal");
  });

  it("Prone: advantage within 5 ft, disadvantage from farther away", () => {
    expect(roll(["Prone"]).advantage).toBe("advantage");
    expect(roll(["Prone"], { within5: false, melee: false }).advantage).toBe("disadvantage");
  });

  it("one advantage and one disadvantage make a normal roll", () => {
    const r = roll(["Restrained"], { ownDisadvantage: ["Poisoned"] });
    expect(r.advantage).toBe("normal");
    expect(r.for).toHaveLength(1);
    expect(r.against).toHaveLength(1);
  });

  it("Faerie Fire cancels Invisible; Dodging gives disadvantage", () => {
    expect(roll(["Invisible"]).advantage).toBe("disadvantage");
    expect(roll(["Invisible", "Faerie Fire"]).advantage).toBe("advantage");
    expect(roll(["Dodging"]).advantage).toBe("disadvantage");
  });

  it("hits within 5 ft on a Paralyzed or Unconscious target are critical", () => {
    expect(roll(["Paralyzed"]).autoCrit).toBe(true);
    expect(roll(["Paralyzed"], { within5: false, melee: false }).autoCrit).toBe(false);
  });

  it("a ranged attack with the target next to you has disadvantage, unless it is incapacitated", () => {
    expect(roll([], { melee: false, within5: true }).advantage).toBe("disadvantage");
    expect(roll(["Stunned"], { melee: false, within5: true }).advantage).toBe("advantage");
  });
});

describe("targetSave", () => {
  it("Paralyzed, Stunned, Unconscious and Petrified fail Strength and Dexterity saves", () => {
    expect(targetSave(["Stunned"], "Dexterity").autoFail).toBe(true);
    expect(targetSave(["Stunned"], "Wisdom").autoFail).toBe(false);
  });

  it("Restrained has disadvantage on Dexterity saves", () => {
    expect(targetSave(["Restrained"], "Dexterity").advantage).toBe("disadvantage");
    expect(targetSave(["Restrained"], "Constitution").advantage).toBe("normal");
  });

  it("fail chances with advantage and disadvantage", () => {
    expect(failChanceWith(15, 2, "normal")).toBeCloseTo(0.6);
    expect(failChanceWith(15, 2, "disadvantage")).toBeCloseTo(1 - 0.4 * 0.4);
  });
});

describe("turns", () => {
  const fight: Fight = {
    revision: 0,
    active: true,
    round: 1,
    turn: null,
    shareStats: false,
    combatants: [
      { id: "a", kind: "pc", name: "Ash", initiative: 12, conditions: [] },
      { id: "g", kind: "monster", name: "Goblin", initiative: 18, conditions: [{ name: "Dodging" }] },
    ],
  };

  it("goes in initiative order and starts a new round after the last", () => {
    expect(inOrder(fight.combatants).map((c) => c.id)).toEqual(["g", "a"]);
    const first = nextTurn(fight);
    expect(first.turn).toBe("g");
    expect(first.combatants[1].conditions).toEqual([]);
    const second = nextTurn(first);
    expect([second.turn, second.round]).toEqual(["a", 1]);
    expect([nextTurn(second).turn, nextTurn(second).round]).toEqual(["g", 2]);
  });

  it("starts a monster's turn with its legendary actions back and its recharges rolled", () => {
    const fight: Fight = {
      revision: 0, active: true, round: 1, turn: "p", shareStats: false,
      combatants: [
        { id: "p", kind: "pc", name: "Rowan", initiative: 20, conditions: [] },
        { id: "d", kind: "monster", name: "Dragon", initiative: 10, conditions: [], recharging: { "Fire Breath": 5 }, legendarySpent: 3 },
      ],
    };
    const dragon = nextTurn(fight, () => 0.9).combatants[1]; // a 6
    expect(dragon).toMatchObject({ recharging: undefined, legendarySpent: 0, turnNotes: ["Fire Breath: 6, back"] });
    expect(nextTurn(fight, () => 0.1).combatants[1]).toMatchObject({ recharging: { "Fire Breath": 5 }, turnNotes: ["Fire Breath: 1, not yet"] });
    // with nothing left to recharge, the old roll does not stay on its row
    const later = { ...fight, combatants: [fight.combatants[0], { ...fight.combatants[1], recharging: undefined, legendarySpent: 0, turnNotes: ["Fire Breath: 6, back"] }] };
    expect(nextTurn(later).combatants[1].turnNotes).toBeUndefined();
  });

  it("health in words", () => {
    expect([health(7, 7), health(4, 7), health(3, 7), health(0, 7)]).toEqual(["unhurt", "hurt", "bloodied", "down"]);
  });
});

describe("monsterStats", () => {
  it("reads hit points, armor class, initiative and saves from a stat block", () => {
    const goblin = { hp: { average: 7, formula: "2d6" }, ac: [{ ac: 15, from: ["leather armor", "shield"] }], dex: 14, wis: 8, cr: "1/4" };
    expect(monsterStats(goblin)).toMatchObject({ hp: 7, ac: 15, initiativeBonus: 2 });
    expect(monsterStats(goblin).saves.wis).toBe(-1);
    const dragon = { hp: { average: 256 }, ac: [19], dex: 10, cr: "17", initiative: { proficiency: 2 }, save: { dex: "+6" } };
    expect(monsterStats(dragon)).toMatchObject({ ac: 19, initiativeBonus: 12 });
    expect(monsterStats(dragon).saves.dex).toBe(6);
    expect(proficiencyOf("5")).toBe(3);
  });
});

describe("concentrationCheck", () => {
  it("DC 10 or half the damage, rolled with the monster's bonus", () => {
    expect(concentrationCheck(12, 3, () => 0.4)).toEqual({ dc: 10, d20: 9, total: 12, kept: true });
    expect(concentrationCheck(40, 0, () => 0.5)).toEqual({ dc: 20, d20: 11, total: 11, kept: false });
    expect(concentrationCheck(100, 0, () => 0.99).dc).toBe(30);
  });

  it("knows a concentrating creature", () => {
    expect(isConcentrating({ conditions: [{ name: "Concentrating", by: "DM" }] })).toBe(true);
    expect(isConcentrating({ conditions: [{ name: "Prone" }] })).toBe(false);
  });
});

describe("condition timers", () => {
  const base: Fight = {
    revision: 0, active: true, round: 1, turn: "a", shareStats: false,
    combatants: [
      { id: "a", kind: "monster", name: "Ogre", initiative: 20, conditions: [{ name: "Frightened", by: "DM" }, { name: "Concentrating", by: "DM" }] },
      { id: "b", kind: "monster", name: "Wolf", initiative: 10, conditions: [{ name: "Prone", by: "DM" }, { name: "Restrained", by: "DM" }] },
      { id: "p", kind: "pc", name: "Ash", characterId: "x", initiative: 5, conditions: [{ name: "Blinded", fromSheet: true }] },
    ],
  };
  const t = (o: Partial<FightTimer>): FightTimer => ({ id: o.id ?? "t", target: "b", condition: "Prone", ...o });

  it("counts down at the start or end of the named creature's turn", () => {
    const timers = [t({ id: "s", at: "start", of: "b", turns: 1 }), t({ id: "e", at: "end", of: "a", turns: 2 }), t({ id: "x", at: "start", of: "p", turns: 1 })];
    const { left, expired } = countDown(timers, "a", "b");
    expect(expired.map((x) => x.id)).toEqual(["s"]);
    expect(left.find((x) => x.id === "e")!.turns).toBe(1);
    expect(left.find((x) => x.id === "x")!.turns).toBe(1);
  });

  it("Next turn takes a run-out condition off a monster", () => {
    const fight = { ...base, timers: [t({ id: "s", at: "start", of: "b" })] };
    const next = nextTurn(fight, () => 0.5);
    expect(next.turn).toBe("b");
    expect(next.combatants.find((c) => c.id === "b")!.conditions.map((k) => k.name)).toEqual(["Restrained"]);
    expect(next.timers).toEqual([]);
  });

  it("a party member's run-out condition is reported, not taken off the fight (it lives in their state)", () => {
    const fight = { ...base, turn: "b", timers: [t({ id: "p1", target: "p", condition: "Blinded", at: "end", of: "b" })] };
    expect(expiredOnNextTurn(fight).map((x) => x.id)).toEqual(["p1"]);
    const next = nextTurn(fight, () => 0.5);
    expect(next.combatants.find((c) => c.id === "p")!.conditions.map((k) => k.name)).toEqual(["Blinded"]);
    expect(next.timers).toEqual([]);
  });

  it("concentration timers lapse when the creature stops concentrating", () => {
    const fight = { ...base, timers: [t({ id: "c", target: "b", condition: "Restrained", concentration: "a" })] };
    expect(lapsedTimers(fight)).toEqual([]);
    const stopped = { ...fight, combatants: fight.combatants.map((c) => (c.id === "a" ? { ...c, conditions: [] } : c)) };
    expect(lapsedTimers(stopped).map((x) => x.id)).toEqual(["c"]);
    const after = withoutTimers(stopped, lapsedTimers(stopped));
    expect(after.combatants.find((c) => c.id === "b")!.conditions.map((k) => k.name)).toEqual(["Prone"]);
  });

  it("a timer whose condition was taken off by hand lapses too", () => {
    const fight = { ...base, timers: [t({ id: "g", target: "b", condition: "Grappled", at: "start", of: "b" })] };
    expect(lapsedTimers(fight).map((x) => x.id)).toEqual(["g"]);
  });

  it("says how long", () => {
    const name = (id: string) => ({ a: "Ogre", b: "Wolf" })[id] ?? id;
    expect(timerLabel(t({ at: "end", of: "a", turns: 1 }), name)).toBe("until the end of Ogre's next turn");
    expect(timerLabel(t({ at: "start", of: "b", turns: 10 }), name)).toBe("10 rounds (at the start of Wolf's turn)");
    expect(timerLabel(t({ concentration: "a" }), name)).toBe("while Ogre concentrates");
  });
});

describe("fight history", () => {
  const fight: Fight = {
    revision: 0, active: true, round: 1, turn: null, shareStats: false,
    combatants: [
      { id: "a", kind: "monster", name: "Ogre", hp: 50, maxHp: 50, conditions: [] },
      { id: "b", kind: "monster", name: "Wolf", hp: 20, maxHp: 20, conditions: [{ name: "Prone", by: "DM" }] },
    ],
  };
  const entry = { id: "e1", at: "2026-12-17T10:00:00Z", text: "Area damage" };

  it("a change keeps what it was before, and undoes while nothing changed since", () => {
    const hit = changeCreatures(fight, [{ target: "a", patch: { hp: 40 } }, { target: "b", patch: { hp: 12, conditions: [] } }], entry);
    expect(hit.combatants.map((c) => c.hp)).toEqual([40, 12]);
    expect(hit.history![0].creatures).toEqual([
      { target: "a", before: { hp: 50 }, after: { hp: 40 } },
      { target: "b", before: { hp: 20, conditions: [{ name: "Prone", by: "DM" }] }, after: { hp: 12, conditions: [] } },
    ]);
    expect(changedSince(hit, hit.history![0])).toEqual([]);
    const undone = undoCreatures(hit, "e1");
    expect(undone.combatants.map((c) => c.hp)).toEqual([50, 20]);
    expect(undone.combatants[1].conditions).toEqual([{ name: "Prone", by: "DM" }]);
    expect(undone.history![0].undone).toBe(true);
    expect(undoCreatures(undone, "e1")).toBe(undone);
  });

  it("refuses when a creature changed since", () => {
    const hit = changeCreatures(fight, [{ target: "a", patch: { hp: 40 } }], entry);
    const later = { ...hit, combatants: hit.combatants.map((c) => (c.id === "a" ? { ...c, hp: 30 } : c)) };
    expect(changedSince(later, later.history![0])).toEqual(["Ogre"]);
    expect(undoCreatures(later, "e1")).toBe(later);
  });

  it("keeps the newest entries only", () => {
    let f = fight;
    for (let i = 0; i < HISTORY_KEPT + 5; i++) f = withHistory(f, { id: `e${i}`, at: "", text: `${i}` });
    expect(f.history).toHaveLength(HISTORY_KEPT);
    expect(f.history![0].id).toBe("e5");
  });
});


describe("condition durations over many rounds (P2-A3)", () => {
  // three creatures; the timers below are counted on two of them
  const fight = (timers: FightTimer[]): Fight => ({
    revision: 0, active: true, round: 1, turn: null, shareStats: false, timers,
    combatants: [
      { id: "a", kind: "monster", name: "Ogre", initiative: 20, conditions: [{ name: "Frightened", by: "DM" }] },
      { id: "b", kind: "monster", name: "Wolf", initiative: 10, conditions: [{ name: "Restrained", by: "DM" }, { name: "Prone", by: "DM" }] },
      { id: "p", kind: "pc", name: "Ash", characterId: "x", initiative: 5, conditions: [{ name: "Blinded", fromSheet: true }] },
    ],
  });
  const timer = (o: Partial<FightTimer> & { id: string }): FightTimer => ({ target: "b", condition: "Restrained", ...o });
  /** Next turn n times, with what ran out on which round. */
  const run = (f: Fight, n: number) => {
    const ended: { id: string; round: number }[] = [];
    for (let i = 0; i < n; i++) {
      for (const t of expiredOnNextTurn(f)) ended.push({ id: t.id, round: f.round });
      f = nextTurn(f, () => 0.5);
    }
    return { f, ended };
  };

  it("a 2-round monster condition ends at the start of the second turn it counts on, not never", () => {
    // put on during round 1 before anyone's turn: Wolf's turns in rounds 1 and 2
    const { f, ended } = run(fight([timer({ id: "two", at: "start", of: "b", turns: 2 })]), 5);
    expect(ended).toEqual([{ id: "two", round: 2 }]);
    expect(f.combatants.find((c) => c.id === "b")!.conditions.map((k) => k.name)).toEqual(["Prone"]);
    expect(f.timers).toEqual([]);
  });

  it("a 10-round condition counts 10 of its creature's turns, on monsters and party members alike", () => {
    let f = fight([timer({ id: "ten", at: "end", of: "a", turns: 10 }), timer({ id: "pc", target: "p", condition: "Blinded", at: "start", of: "p", turns: 10 })]);
    const seen: number[] = [];
    for (let i = 0; i < 3 * 11; i++) {
      f = nextTurn(f, () => 0.5);
      seen.push(f.timers?.find((t) => t.id === "ten")?.turns ?? 0);
    }
    // the Ogre's turns end at each step into Wolf: 9, 8, … then gone
    expect(seen.filter((x, i) => i === 0 || seen[i - 1] !== x).slice(0, 4)).toEqual([10, 9, 8, 7]);
    expect(f.timers).toEqual([]);
    expect(f.combatants.find((c) => c.id === "b")!.conditions.map((k) => k.name)).toEqual(["Prone"]);
    // the party member's was reported to their state at its 10th turn and left the fight's timers
    const { ended } = run(fight([timer({ id: "pc", target: "p", condition: "Blinded", at: "start", of: "p", turns: 10 })]), 3 * 11);
    expect(ended).toEqual([{ id: "pc", round: 10 }]);
  });

  it("concentration timers do not count down", () => {
    const { f } = run(fight([timer({ id: "c", concentration: "a" })]), 30);
    expect(f.timers!.map((t) => t.id)).toEqual(["c"]);
  });
});

describe("undo keeps durations and partial party undos (P2-A4)", () => {
  const base: Fight = {
    revision: 0, active: true, round: 1, turn: "a", shareStats: false,
    timers: [{ id: "t1", target: "b", condition: "Restrained", at: "start", of: "b", turns: 3 }],
    combatants: [
      { id: "a", kind: "monster", name: "Ogre", initiative: 20, conditions: [] },
      { id: "b", kind: "monster", name: "Wolf", initiative: 10, hp: 20, conditions: [{ name: "Restrained", by: "DM" }] },
    ],
  };

  it("a timed condition taken off, its timer cleaned up, then undone comes back with its time left and runs out on time", () => {
    let f = changeCreatures(base, [{ target: "b", patch: { conditions: [] } }], { id: "e1", at: "", text: "Restrained off Wolf" });
    f = withoutTimers(f, lapsedTimers(f));
    expect(f.timers).toEqual([]);
    f = undoCreatures(f, "e1");
    expect(f.combatants[1].conditions.map((k) => k.name)).toEqual(["Restrained"]);
    expect(f.timers).toEqual(base.timers);
    expect(lapsedTimers(f)).toEqual([]);
    // three of Wolf's turns later it is gone
    const rounds: number[] = [];
    for (let i = 0; i < 8; i++) {
      if (expiredOnNextTurn(f).length) rounds.push(f.round);
      f = nextTurn(f, () => 0.5);
    }
    expect(rounds).toEqual([3]);
    expect(f.combatants[1].conditions).toEqual([]);
  });

  it("turns that pass before the undo count: the condition ends when it would have without the change", () => {
    let f = changeCreatures(base, [{ target: "b", patch: { conditions: [] } }], { id: "e1", at: "", text: "off" });
    f = withoutTimers(f, lapsedTimers(f));
    // Wolf's turn, Ogre's turn (round 2)
    f = nextTurn(nextTurn(f, () => 0.5), () => 0.5);
    f = undoCreatures(f, "e1");
    expect(f.timers).toEqual([{ ...base.timers![0], turns: 2 }]);
    const rounds: number[] = [];
    for (let i = 0; i < 6; i++) {
      if (expiredOnNextTurn(f).length) rounds.push(f.round);
      f = nextTurn(f, () => 0.5);
    }
    expect(rounds).toEqual([3]); // as without the change, in the test above
  });

  it("a condition that would be over by now comes back until its next moment, never for all its time again", () => {
    let f = changeCreatures({ ...base, timers: [{ ...base.timers![0], turns: 2 }] }, [{ target: "b", patch: { conditions: [] } }], { id: "e1", at: "", text: "off" });
    f = withoutTimers(f, lapsedTimers(f));
    for (let i = 0; i < 8; i++) f = nextTurn(f, () => 0.5);
    f = undoCreatures(f, "e1");
    expect(f.timers).toEqual([{ ...base.timers![0], turns: 1 }]);
    f = nextTurn(f, () => 0.5);
    expect(f.combatants[1].conditions).toEqual([]);
  });

  it("a party member's durations run on too, and go to the next creature when the one whose turns count leaves", () => {
    const kept = { id: "t2", target: "p", condition: "Prone", at: "end" as const, of: "b", turns: 4 };
    const party = [{ characterId: "ash", revision: 2, before: {}, timers: [kept] }, { characterId: "bo", revision: 1, before: {} }];
    let f = withHistory(base, { id: "e2", at: "", text: "Ash stands up", party });
    f = nextTurn(nextTurn(f, () => 0.5), () => 0.5); // Wolf's turn began and ended
    expect(f.history![0].party![0].timers).toEqual([{ ...kept, turns: 3 }]);
    expect(f.history![0].party![1]).toEqual(party[1]);
    f = partyUndone(withoutCombatant(f, "b"), "e2", "ash");
    expect(f.timers).toEqual([{ ...kept, turns: 3, of: "a", at: "start" }]);
  });

  it("an undo before the cleanup does not double the timer", () => {
    let f = changeCreatures(base, [{ target: "b", patch: { conditions: [] } }], { id: "e1", at: "", text: "off" });
    f = undoCreatures(f, "e1");
    expect(f.timers).toHaveLength(1);
  });

  it("an entry with party members stays open until each is put back, and a retry skips those done", () => {
    let f = withHistory(base, { id: "e2", at: "", text: "Ash and Bo take 5", party: [{ characterId: "ash", revision: 2, before: {} }, { characterId: "bo", revision: 4, before: {} }] });
    f = partyUndone(f, "e2", "ash");
    const e = f.history![0];
    expect(e.undone).toBeFalsy();
    expect(partyToUndo(e).map((p) => p.characterId)).toEqual(["bo"]);
    f = partyUndone(partyUndone(f, "e2", "bo"), "e2", "bo");
    expect(f.history![0].undone).toBe(true);
    expect(f.history![0].partyUndone).toEqual(["ash", "bo"]);
  });

  it("creatures and party members in one entry: the creatures part is not taken back twice", () => {
    let f = changeCreatures(base, [{ target: "b", patch: { hp: 10 } }], { id: "e3", at: "", text: "hit" });
    f = { ...f, history: f.history!.map((e) => ({ ...e, party: [{ characterId: "ash", revision: 1, before: {} }] })) };
    f = undoCreatures(f, "e3");
    expect(f.combatants[1].hp).toBe(20);
    expect(f.history![0].undone).toBeFalsy();
    expect(f.history![0].creaturesUndone).toBe(true);
    const hitAgain = { ...f, combatants: f.combatants.map((c) => (c.id === "b" ? { ...c, hp: 10 } : c)) };
    expect(undoCreatures(hitAgain, "e3")).toBe(hitAgain);
    expect(partyUndone(f, "e3", "ash").history![0].undone).toBe(true);
  });
});

describe("durations the DM chooses, and saves that end a condition", () => {
  const fight: Fight = {
    revision: 0, active: true, round: 1, turn: "a", shareStats: false,
    combatants: [
      { id: "a", kind: "monster", name: "Ogre", initiative: 20, conditions: [] },
      { id: "b", kind: "monster", name: "Wolf", initiative: 10, conditions: [{ name: "Restrained", by: "DM" }] },
      { id: "p", kind: "pc", name: "Ash", characterId: "x", initiative: 5, conditions: [{ name: "Blinded", fromSheet: true }] },
    ],
  };

  it("makes the timer of each choice", () => {
    expect(timerFor(UNTIL_TAKEN_OFF, "b")).toBeNull();
    expect(timerFor({ ...UNTIL_TAKEN_OFF, kind: "rounds", rounds: 3 }, "b")).toEqual({ at: "start", of: "b", turns: 3 });
    expect(timerFor({ ...UNTIL_TAKEN_OFF, kind: "rounds", rounds: 0 }, "b")).toEqual({ at: "start", of: "b", turns: 1 });
    expect(timerFor({ ...UNTIL_TAKEN_OFF, kind: "end", of: "a" }, "b")).toEqual({ at: "end", of: "a", turns: 1 });
    expect(timerFor({ ...UNTIL_TAKEN_OFF, kind: "conc:p", save: true }, "b")).toEqual({ concentration: "p", save: true });
    expect(timerFor({ ...UNTIL_TAKEN_OFF, save: true }, "b")).toEqual({ save: true });
  });

  it("a condition on Wolf until the end of Ogre's next turn ends then, not on Wolf's", () => {
    // put on during Wolf's turn in round 1
    let f: Fight = { ...fight, turn: "b", timers: [{ id: "t", target: "b", condition: "Restrained", ...timerFor({ ...UNTIL_TAKEN_OFF, kind: "end", of: "a" }, "b")! }] };
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      f = nextTurn(f, () => 0.5);
      seen.push(`${f.turn}:${f.combatants[1].conditions.length}`);
    }
    expect(seen).toEqual(["p:1", "a:1", "b:0", "p:0"]);
  });

  it("a save is due at the end of its creature's turns, for as long as it has the condition", () => {
    const f: Fight = { ...fight, timers: [{ id: "t", target: "b", condition: "Restrained", save: true }] };
    expect(savesDue(f)).toEqual([]);
    expect(savesDue({ ...f, turn: "b" }).map((t) => t.id)).toEqual(["t"]);
    expect(savesDue({ ...f, turn: "b", combatants: f.combatants.map((c) => ({ ...c, conditions: [] })) })).toEqual([]);
    // no end of its own: many rounds later it is still there, and still due
    let later = f;
    for (let i = 0; i < 31; i++) later = nextTurn(later, () => 0.5);
    expect(later.turn).toBe("b");
    expect(savesDue(later).map((t) => t.id)).toEqual(["t"]);
    expect(timerLabel(f.timers![0], () => "?")).toBe("until a save at the end of its turns");
    expect(timerLabel({ ...f.timers![0], at: "start", of: "b", turns: 10 }, () => "Wolf")).toBe("10 rounds (at the start of Wolf's turn) (a save at the end of its turns ends it)");
  });
});

describe("taking a creature out of the fight", () => {
  const fight: Fight = {
    revision: 0, active: true, round: 2, turn: "b", shareStats: false,
    combatants: [
      { id: "a", kind: "monster", name: "Ogre", initiative: 20, conditions: [{ name: "Prone", by: "DM" }] },
      { id: "b", kind: "monster", name: "Wolf", initiative: 10, conditions: [] },
      { id: "p", kind: "pc", name: "Ash", characterId: "x", initiative: 5, conditions: [{ name: "Blinded", fromSheet: true }] },
    ],
  };

  it("on its own turn the turn passes to the next creature, in the same round", () => {
    const f = withoutCombatant(fight, "b", () => 0.5);
    expect([f.turn, f.round]).toEqual(["p", 2]);
    expect(f.combatants.map((c) => c.id)).toEqual(["a", "p"]);
    // the last one's turn: on to the first, in the next round
    expect([withoutCombatant({ ...fight, turn: "p" }, "p", () => 0.5)].map((x) => [x.turn, x.round])).toEqual([["a", 3]]);
  });

  it("on another's turn the turn stays", () => {
    expect(withoutCombatant({ ...fight, turn: "p" }, "b", () => 0.5).turn).toBe("p");
  });

  it("what lasted until its next turn ends when that moment comes, neither at once nor never", () => {
    const timers: FightTimer[] = [{ id: "t", target: "a", condition: "Prone", at: "start", of: "b", turns: 1 }];
    let f = withoutCombatant({ ...fight, turn: "p", timers }, "b", () => 0.5);
    expect(f.timers).toHaveLength(1);
    const seen: string[] = [];
    for (let i = 0; i < 2; i++) {
      f = nextTurn(f, () => 0.5);
      seen.push(`${f.turn}:${f.combatants[0].conditions.length}`);
    }
    // Ogre's turn comes first and it is still prone; Wolf's place in the order is where Ash's turn starts
    expect(seen).toEqual(["a:1", "p:0"]);
  });

  it("its own timers go with it, and a party member's that run out as the turn passes are reported", () => {
    const timers: FightTimer[] = [
      { id: "own", target: "b", condition: "Prone", at: "start", of: "b", turns: 5 },
      { id: "pc", target: "p", condition: "Blinded", at: "end", of: "b", turns: 1 },
    ];
    expect(expiredOnRemoval({ ...fight, timers }, "b").map((t) => t.id)).toEqual(["pc"]);
    expect(expiredOnRemoval({ ...fight, turn: "a", timers }, "b")).toEqual([]);
    expect(withoutCombatant({ ...fight, timers }, "b", () => 0.5).timers).toEqual([]);
  });

  it("the last creature leaves an empty order", () => {
    const f = withoutCombatant({ ...fight, combatants: [fight.combatants[1]] }, "b");
    expect([f.turn, f.combatants.length]).toEqual([null, 0]);
  });
});

describe("history entries say what moved and who did it", () => {
  const fight: Fight = {
    revision: 0, active: true, round: 1, turn: "a", shareStats: false,
    combatants: [
      { id: "a", kind: "monster", name: "Ogre", initiative: 20, hp: 50, conditions: [] },
      { id: "p", kind: "pc", name: "Ash", characterId: "x", initiative: 5, conditions: [{ name: "Prone", fromSheet: true }] },
    ],
  };

  it("a hit keeps the hit points before and after", () => {
    const f = changeCreatures(fight, [{ target: "a", patch: { hp: 38 } }], { id: "e", at: "", text: "Ogre takes 12", by: "DM" });
    expect(f.history![0]).toMatchObject({ by: "DM", values: ["Ogre: 50 → 38 HP"] });
    expect(changeCreatures(fight, [{ target: "a", patch: { conditions: [] } }], { id: "e", at: "", text: "x" }).history![0].values).toBeUndefined();
    expect(movedLine("Ash", "HP", null, 5)).toBeNull();
    expect(movedLine("Ash", "HP", 5, 5)).toBeNull();
  });

  it("an undo on a party member's marks leaves what their sheet shows alone", () => {
    // the server's entry for a player's mark: the fight's own conditions, without the sheet's
    const f: Fight = {
      ...fight,
      combatants: [fight.combatants[0], { ...fight.combatants[1], conditions: [{ name: "Frightened", by: "Bo" }, { name: "Prone", fromSheet: true }] }],
      history: [{ id: "m", at: "", text: "Frightened on Ash", by: "Bo", creatures: [{ target: "p", before: { conditions: [] }, after: { conditions: [{ name: "Frightened", by: "Bo" }] } }] }],
    };
    expect(changedSince(f, f.history![0])).toEqual([]);
    expect(undoCreatures(f, "m").combatants[1].conditions).toEqual([{ name: "Prone", fromSheet: true }]);
  });

  it("undoing a party member's change puts back how long the condition had left, once", () => {
    const t: FightTimer = { id: "t", target: "p", condition: "Prone", at: "start", of: "p", turns: 4 };
    const f = withHistory(fight, { id: "e", at: "", text: "Prone off Ash", party: [{ characterId: "x", revision: 3, before: {}, timers: [t] }] });
    const back = partyUndone(f, "e", "x");
    expect(back.timers).toEqual([t]);
    expect(back.history![0].undone).toBe(true);
    expect(partyUndone(back, "e", "x")).toBe(back);
  });
});
