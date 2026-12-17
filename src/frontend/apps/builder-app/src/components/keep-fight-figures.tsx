import { useEffect, useRef } from "react";
import type { CombatState } from "@/lib/rules/battle";

/**
 * Keeps the numbers the DM's fight board shows (maximum hit points, armor class with magic items and effects, passive
 * Perception) up to date in the character's fight state, from whichever view of the character is open: the Battle
 * view and the play sheet work them out with the same functions from the same sheet data and effects, so they agree
 * and never undo each other. A view that works them out differently (without the effects in play) must not use it.
 */
export function KeepFightFigures({ maxHp, ac, passive, state, ready, update }: { maxHp: number; ac: number; passive: number; state: CombatState; ready: boolean; update: (change: (c: CombatState) => CombatState) => void }) {
  const stale = maxHp > 0 && (state.maxHitPoints !== maxHp || state.armorClass !== ac || state.passivePerception !== passive);
  // each set of numbers is saved once: until the save shows in the state, every render would save it again (and
  // React gives up after 50 in a row)
  const sent = useRef("");
  useEffect(() => {
    const numbers = `${maxHp}|${ac}|${passive}`;
    if (ready && stale && sent.current !== numbers) {
      sent.current = numbers;
      update((c) => ({ ...c, maxHitPoints: maxHp, armorClass: ac, passivePerception: passive }));
    }
  }, [ready, stale, maxHp, ac, passive, update]);
  return null;
}
