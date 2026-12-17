import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { EMPTY_COMBAT, type CombatState } from "@/lib/rules/battle";
import { requestId, saveChange, type CombatChange } from "./combat-save";

const combatKey = (characterId: string) => ["builder", characterId, "combat"];

/**
 * The last state the server confirmed for each character (what it answered to a read or a save): each save applies
 * its own change to it, so a save waiting behind another never overwrites what the server took in meanwhile.
 */
const confirmed = new Map<string, CombatState>();

/**
 * The character's state in a fight: hit points lost, features spent, conditions (the Battle Action Simulator). It is
 * read again now and then (every few seconds during a running fight), so healing a party member gave, or the DM's
 * damage, shows up; never while a save is on its way (what is shown then is newer than the server's copy).
 */
export function useCombat(characterId: string) {
  const qc = useQueryClient();
  const key = combatKey(characterId);
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const cached = qc.getQueryData<CombatState>(key);
      if (cached && qc.isMutating({ mutationKey: key }) > 0) return cached;
      const state = { ...EMPTY_COMBAT, ...(await apiClient.get<CombatState>(`/api/characters/${characterId}/combat`)) };
      confirmed.set(characterId, state);
      return state;
    },
    // while the character is in a running fight (the Battle view reads those), often enough that the DM's damage shows
    // within seconds; otherwise now and then
    refetchInterval: () => ((qc.getQueryData<unknown[]>(["fights", characterId])?.length ?? 0) > 0 ? 4_000 : 20_000),
  });
}

/**
 * Saves the fight's state (see lib/api/combat-save.ts): each change shows at once, is saved on top of the state the
 * server last confirmed with its revision, and is made again on top of the server's state when something changed it
 * meanwhile (another tab, a party member's potion, the DM), so nothing is lost. A character's saves go one at a time.
 */
export function useSaveCombat(characterId: string) {
  const qc = useQueryClient();
  const key = combatKey(characterId);
  const url = `/api/characters/${characterId}/combat`;
  const mutation = useMutation({
    mutationKey: key,
    // one save of a character at a time, in the order they were made
    scope: { id: `combat:${characterId}` },
    mutationFn: ({ change, previous }: { next: CombatState; change: CombatChange; previous: CombatState }) =>
      saveChange(
        (state) => apiClient.put<CombatState, CombatState>(url, state),
        confirmed.get(characterId) ?? previous,
        change,
        (fresh) => confirmed.set(characterId, fresh),
      ),
    onMutate: async ({ next, previous }) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, next);
      return { previous };
    },
    onSuccess: (saved) => {
      const state = { ...EMPTY_COMBAT, ...saved };
      confirmed.set(characterId, state);
      // the last save shows the server's state (what others did included); earlier ones leave the later changes shown
      if (qc.isMutating({ mutationKey: key }) <= 1) qc.setQueryData(key, state);
    },
    onError: () => {
      // back to what the server has; saves still waiting are made on top of it
      const base = confirmed.get(characterId);
      if (base) qc.setQueryData(key, base);
      qc.invalidateQueries({ queryKey: key }).catch(() => {});
    },
  });

  /** Changes the latest state with a function and saves it (nothing is sent when it does not change). */
  function update(change: CombatChange, onError?: (e: Error) => void) {
    const current = qc.getQueryData<CombatState>(key) ?? EMPTY_COMBAT;
    const next = change(current);
    if (next === current) return;
    // the cache holds the change at once, so a second change made right after (a free cast, then concentration on
    // the spell) builds on it; onMutate waits for running fetches first and would let the second read the old state
    qc.setQueryData(key, next);
    mutation.mutate({ next, change, previous: current }, { onError });
  }

  return { ...mutation, update };
}

/**
 * A magic item used on another member of a campaign's party (a potion given, "a creature you touch regains 2d8 hit
 * points"): the healing or temporary hit points rolled go into that character's fight state. The answer only names
 * them: their hit points stay theirs and the DM's.
 */
export function useItemEffect(characterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: { campaignId: string; toCharacterId: string; kind: "heal" | "tempHp"; amount: number }) =>
      apiClient.post<object, { name: string }>(`/api/campaigns/${e.campaignId}/item-effect`, {
        fromCharacterId: characterId,
        toCharacterId: e.toCharacterId,
        kind: e.kind,
        amount: e.amount,
        // the same request sent twice (a retry) heals once
        requestId: requestId(),
      }),
    onSuccess: (_r, e) => qc.invalidateQueries({ queryKey: combatKey(e.toCharacterId) }).catch(() => {}),
  });
}
