import { describe, expect, it } from "vitest";
import { ApiError } from "@starlights/api-client";
import { EMPTY_COMBAT, takeDamage, type CombatState } from "@/lib/rules/battle";
import { requestId, saveChange, SAVE_ATTEMPTS } from "./combat-save";

/** A fake server holding one state: refuses a save made from another revision with 409 and its state. */
function server(initial: CombatState) {
  let state = { ...initial, revision: initial.revision ?? 0 };
  const sent: CombatState[] = [];
  return {
    get state() {
      return state;
    },
    sent,
    /** someone else writes (another tab, the DM) */
    external(change: (s: CombatState) => CombatState) {
      state = { ...change(state), revision: (state.revision ?? 0) + 1 };
    },
    put: async (body: CombatState) => {
      sent.push(body);
      if ((body.revision ?? 0) !== state.revision) throw new ApiError(409, "Conflict", JSON.stringify(state));
      state = { ...body, revision: (state.revision ?? 0) + 1 };
      return state;
    },
  };
}

const start: CombatState = { ...EMPTY_COMBAT, revision: 3 };

describe("saveChange", () => {
  it("sends the change with the revision it was made from", async () => {
    const s = server(start);
    const saved = await saveChange(s.put, start, (c) => takeDamage(c, 5, 30));
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0].revision).toBe(3);
    expect(saved.damage).toBe(5);
    expect(saved.revision).toBe(4);
  });

  it("makes the change again on top of what another tab saved meanwhile", async () => {
    const s = server(start);
    s.external((c) => ({ ...c, conditions: ["Prone"] }));
    const bases: CombatState[] = [];
    const saved = await saveChange(s.put, start, (c) => takeDamage(c, 5, 30), (b) => bases.push(b));
    // both: the other tab's condition and this damage
    expect(saved.conditions).toEqual(["Prone"]);
    expect(saved.damage).toBe(5);
    expect(s.sent).toHaveLength(2);
    expect(bases).toHaveLength(1);
    expect(bases[0].revision).toBe(4);
  });

  it("two saves in a row from one base: the second builds on the first's answer, nothing is lost", async () => {
    const s = server(start);
    let base = start;
    const first = await saveChange(s.put, base, (c) => takeDamage(c, 5, 30), (b) => (base = b));
    base = first;
    const second = await saveChange(s.put, base, (c) => ({ ...c, concentration: "Bless" }), (b) => (base = b));
    expect(second.damage).toBe(5);
    expect(second.concentration).toBe("Bless");
    expect(s.sent.every((b, i) => b.revision === 3 + i)).toBe(true);
  });

  it("a stale base (a queued save) does not overwrite an outside change: it is refused and made again", async () => {
    const s = server(start);
    s.external((c) => ({ ...c, temporaryHitPoints: 8 })); // the DM gives temporary hit points
    const saved = await saveChange(s.put, start, (c) => ({ ...c, heroicInspiration: true }));
    expect(saved.temporaryHitPoints).toBe(8);
    expect(saved.heroicInspiration).toBe(true);
  });

  it("gives up after a few refusals in a row", async () => {
    const s = server(start);
    let calls = 0;
    const put = async (body: CombatState) => {
      calls++;
      s.external((c) => c); // someone writes every time
      return s.put(body);
    };
    await expect(saveChange(put, start, (c) => c)).rejects.toBeInstanceOf(ApiError);
    expect(calls).toBe(SAVE_ATTEMPTS);
  });

  it("other errors are not retried", async () => {
    let calls = 0;
    const put = async () => {
      calls++;
      throw new ApiError(500, "Server Error", "");
    };
    await expect(saveChange(put, start, (c) => c)).rejects.toBeInstanceOf(ApiError);
    expect(calls).toBe(1);
  });

  it("a state without a revision (saved before revisions) counts as 0", async () => {
    const old = { ...EMPTY_COMBAT };
    const s = server(old);
    const saved = await saveChange(s.put, old, (c) => takeDamage(c, 1, 10));
    expect(s.sent[0].revision).toBe(0);
    expect(saved.revision).toBe(1);
  });
});

describe("requestId", () => {
  it("is 32 hex characters and different each time", () => {
    const a = requestId();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(requestId()).not.toBe(a);
  });
});
