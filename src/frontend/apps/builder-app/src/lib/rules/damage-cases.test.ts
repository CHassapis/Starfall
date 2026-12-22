import { describe, expect, it } from "vitest";
import cases from "./fixtures/damage-cases.json";
import { EMPTY_COMBAT, heal, pendingConcentrationSaves, resolveConcentrationSave, takeDamageWithOutcome, withCondition, type CombatState } from "./battle";

interface CaseState {
  damage?: number;
  temp?: number;
  successes?: number;
  failures?: number;
  concentration?: string | null;
  effects?: string[];
  conditions?: string[];
  pending?: { dc: number; spell: string }[];
}

function stateOf(s: CaseState): CombatState {
  return {
    ...EMPTY_COMBAT,
    damage: s.damage ?? 0,
    temporaryHitPoints: s.temp ?? 0,
    deathSaveSuccesses: s.successes ?? 0,
    deathSaveFailures: s.failures ?? 0,
    concentration: s.concentration ?? null,
    effects: s.effects ?? [],
    conditions: s.conditions ?? [],
    pendingSaves: s.pending ?? [],
  };
}

// the same cases as Modules.Characters.Tests' CharacterCombatDamageTests: one rule on both sides
describe("damage cases shared with the server", () => {
  for (const c of cases.cases as { name: string; state: CaseState; amount: number; max: number; critical?: boolean; expect: Record<string, unknown> }[]) {
    it(c.name, () => {
      const { state, outcome } = takeDamageWithOutcome(stateOf(c.state), c.amount, c.max, c.critical ?? false);
      const e = c.expect;
      if ("damage" in e) expect(state.damage).toBe(e.damage);
      if ("temp" in e) expect(state.temporaryHitPoints).toBe(e.temp);
      if ("successes" in e) expect(state.deathSaveSuccesses).toBe(e.successes);
      if ("failures" in e) expect(state.deathSaveFailures).toBe(e.failures);
      if ("concentration" in e) expect(state.concentration).toBe(e.concentration);
      if ("effects" in e) expect(state.effects).toEqual(e.effects);
      if ("conditions" in e) expect(state.conditions).toEqual(e.conditions);
      if ("absorbed" in e) expect(outcome.absorbed).toBe(e.absorbed);
      if ("dropped" in e) expect(outcome.dropped).toBe(e.dropped);
      if ("died" in e) expect(outcome.died).toBe(e.died);
      if ("addedFailures" in e) expect(outcome.failures).toBe(e.addedFailures);
      if ("concentrationEnded" in e) expect(outcome.concentrationEnded).toBe(e.concentrationEnded);
      if ("concentrationDc" in e) expect(outcome.concentrationDc).toBe(e.concentrationDc);
      if ("pendingDcs" in e) expect((state.pendingSaves ?? []).map((p) => p.dc)).toEqual(e.pendingDcs);
    });
  }
  for (const c of cases.conditionCases as { name: string; state: CaseState; condition: string; on: boolean; expect: Record<string, unknown> }[]) {
    it(`condition: ${c.name}`, () => {
      const state = withCondition(stateOf(c.state), c.condition, c.on);
      const e = c.expect;
      if ("conditions" in e) expect(state.conditions).toEqual(e.conditions);
      if ("concentration" in e) expect(state.concentration).toBe(e.concentration);
      if ("effects" in e) expect(state.effects).toEqual(e.effects);
      if ("pendingDcs" in e) expect((state.pendingSaves ?? []).map((p) => p.dc)).toEqual(e.pendingDcs);
    });
  }
});

describe("concentration saves", () => {
  const hit = (s: CombatState, n: number) => takeDamageWithOutcome(s, n, 50).state;
  const concentrating = { ...EMPTY_COMBAT, concentration: "Bless", effects: ["Bless"] };

  it("kept: the oldest goes, concentration stays", () => {
    const twice = hit(hit(concentrating, 4), 30);
    expect(pendingConcentrationSaves(twice).map((p) => p.dc)).toEqual([10, 15]);
    const kept = resolveConcentrationSave(twice, true);
    expect(pendingConcentrationSaves(kept).map((p) => p.dc)).toEqual([15]);
    expect(kept.concentration).toBe("Bless");
  });

  it("failed: concentration and its effects end, the other saves lapse", () => {
    const lost = resolveConcentrationSave(hit(hit(concentrating, 4), 30), false);
    expect(lost.concentration).toBeNull();
    expect(lost.effects).toEqual([]);
    expect(lost.pendingSaves).toEqual([]);
  });

  it("saves asked for an earlier spell are not shown for a new one", () => {
    const old = hit(concentrating, 4);
    const recast = { ...old, concentration: "Hold Person" };
    expect(pendingConcentrationSaves(recast)).toEqual([]);
  });
});

describe("heal", () => {
  it("at 0 hit points wakes the character and ends the death saves", () => {
    const down = { ...EMPTY_COMBAT, damage: 20, deathSaveFailures: 2, conditions: ["Unconscious", "Prone"] };
    const healed = heal(down, 5, 20);
    expect(healed.damage).toBe(15);
    expect(healed.deathSaveFailures).toBe(0);
    expect(healed.conditions).toEqual(["Prone"]);
  });

  it("above 0 leaves an Unconscious from elsewhere (a Sleep spell)", () => {
    const asleep = { ...EMPTY_COMBAT, damage: 5, conditions: ["Unconscious"] };
    expect(heal(asleep, 5, 20).conditions).toEqual(["Unconscious"]);
  });
});
