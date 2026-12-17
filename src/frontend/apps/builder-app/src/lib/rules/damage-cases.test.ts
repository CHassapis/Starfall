import { describe, expect, it } from "vitest";
import cases from "./fixtures/damage-cases.json";
import { EMPTY_COMBAT, heal, takeDamageWithOutcome, type CombatState } from "./battle";

interface CaseState {
  damage?: number;
  temp?: number;
  successes?: number;
  failures?: number;
  concentration?: string | null;
  effects?: string[];
  conditions?: string[];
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
    });
  }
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
