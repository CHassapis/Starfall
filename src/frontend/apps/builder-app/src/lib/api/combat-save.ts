/**
 * How a change to a character's fight state is saved (useSaveCombat): the change is applied to the state the server
 * last confirmed and sent with that state's revision. When the state changed meanwhile (another tab, a party member's
 * potion, the DM), the server answers 409 with what it has, and the change is made again on top of that, a few times
 * at most. Saves of one character run one at a time, so each starts from the answer to the one before.
 */
import { ApiError } from "@starlights/api-client";
import { EMPTY_COMBAT, type CombatState } from "@/lib/rules/battle";

export type CombatChange = (current: CombatState) => CombatState;

/** How many times a refused save is made again before it gives up. */
export const SAVE_ATTEMPTS = 4;

/** The server's state from a 409 answer. */
export function conflictState(e: unknown): CombatState | null {
  if (!(e instanceof ApiError) || e.status !== 409) return null;
  try {
    return { ...EMPTY_COMBAT, ...(JSON.parse(e.body) as CombatState) };
  } catch {
    return null;
  }
}

/**
 * Saves one change on top of `base` (the last state the server confirmed); `onBase` hears of every newer state the
 * server sent, so the caller keeps it as the next save's base. Returns the saved state.
 */
export async function saveChange(
  put: (state: CombatState) => Promise<CombatState>,
  base: CombatState,
  change: CombatChange,
  onBase: (state: CombatState) => void = () => {},
): Promise<CombatState> {
  let from = base;
  for (let attempt = 1; ; attempt++) {
    try {
      return await put({ ...change(from), revision: from.revision ?? 0 });
    } catch (e) {
      const fresh = conflictState(e);
      if (!fresh || attempt >= SAVE_ATTEMPTS) throw e;
      from = fresh;
      onBase(fresh);
    }
  }
}

/** A request id for a change made from outside (a potion given): random, without needing HTTPS (randomUUID does). */
export function requestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
