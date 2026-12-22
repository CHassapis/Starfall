/**
 * Encounter mode's server side: the fight the DM runs on an encounter, read by the DM in full and by players without
 * its secrets (the server leaves them out), the DM's changes, and players marking conditions on creatures from their
 * Battle Action Simulator. Everything is polled every few seconds while a fight runs.
 */
import { ApiError } from "@starlights/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { EMPTY_FIGHT, type Fight } from "@/lib/rules/encounter";
import type { Defenses } from "@/lib/rules/defenses";
import type { DamageOutcome } from "@/lib/rules/battle";
import { requestId } from "./combat-save";

export interface FightView {
  campaignId: string;
  campaignName: string;
  entryId: string;
  title: string;
  dm: boolean;
  fight: Fight;
}

const POLL = 3000;
const fightKey = (campaignId: string, entryId: string) => ["fight", campaignId, entryId];

const normal = (v: FightView): FightView => ({ ...v, fight: { ...EMPTY_FIGHT, ...v.fight, combatants: (v.fight.combatants ?? []).map((c) => ({ ...c, conditions: c.conditions ?? [] })) } });

/** One encounter's fight (null when it is not running and the reader is not the DM). */
export function useFight(campaignId: string, entryId: string) {
  return useQuery({
    queryKey: fightKey(campaignId, entryId),
    queryFn: async () => {
      try {
        return normal(await apiClient.get<FightView>(`/api/campaigns/${campaignId}/entries/${entryId}/fight`));
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    refetchInterval: POLL,
  });
}

/**
 * The DM changes the fight: the change is applied to the copy the DM sees (base, read before the change shows) and
 * saved; when someone changed it meanwhile (a player marked a condition), it is applied again to the server's copy.
 */
export function useChangeFight(campaignId: string, entryId: string) {
  const qc = useQueryClient();
  const key = fightKey(campaignId, entryId);
  const url = `/api/campaigns/${campaignId}/entries/${entryId}/fight`;
  return useMutation({
    mutationFn: async ({ change, base }: { change: (f: Fight) => Fight; base: Fight }) => {
      let start = base;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return normal(await apiClient.put<{ fight: Fight; revision: number }, FightView>(url, { fight: change(start), revision: start.revision }));
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 409) throw e;
          start = normal(JSON.parse(e.body) as FightView).fight;
        }
      }
      throw new Error("The encounter keeps changing; try again.");
    },
    // (onMutate runs before mutationFn: the change is shown here, applied to the base the caller read)
    onMutate: async ({ change }) => {
      // show the change at once
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<FightView | null>(key);
      if (before) qc.setQueryData<FightView>(key, { ...before, fight: change(before.fight) });
      return { before };
    },
    onError: (_e, _change, context) => {
      if (context?.before) qc.setQueryData(key, context.before);
    },
    onSuccess: (saved) => qc.setQueryData(key, saved),
  });
}

/** A player marks a condition on a creature (or takes it off), as their character in the party. */
export function useMarkFight() {
  const qc = useQueryClient();
  return useMutation({
    // whileConcentrating: the condition lasts while this character concentrates (a spell of theirs); the DM's page ends it
    mutationFn: (m: { campaignId: string; entryId: string; characterId: string; combatantId: string; condition: string; on: boolean; whileConcentrating?: boolean }) =>
      apiClient.post<{ characterId: string; combatantId: string; condition: string; on: boolean; whileConcentrating: boolean }, FightView>(`/api/campaigns/${m.campaignId}/entries/${m.entryId}/fight/mark`, {
        characterId: m.characterId,
        combatantId: m.combatantId,
        condition: m.condition,
        on: m.on,
        whileConcentrating: !!m.whileConcentrating,
      }),
    onSuccess: (saved, m) => {
      qc.setQueryData(fightKey(m.campaignId, m.entryId), normal(saved));
      qc.invalidateQueries({ queryKey: ["fights", m.characterId] }).catch(() => {});
    },
  });
}

/** The fights running in the campaigns this character plays in (for its simulator); empty when there are none. */
export function useActiveFights(characterId: string) {
  return useQuery({
    queryKey: ["fights", characterId],
    queryFn: async () => (await apiClient.get<{ fights: FightView[] }>(`/api/campaigns/fights?characterId=${characterId}`)).fights.map(normal),
    refetchInterval: POLL,
    retry: false,
  });
}

/** One change the DM makes to a party member (the server's PartyEffectTarget). */
export interface PartyEffectTarget {
  characterId: string;
  kind: "damage" | "heal" | "tempHp" | "condition";
  amount?: number;
  critical?: boolean;
  condition?: string;
  on?: boolean;
}

/** A party member after the DM's change: hit points (null when their maximum isn't known yet) and what the damage did. */
export interface PartyEffectResult {
  characterId: string;
  name: string;
  hitPoints: number | null;
  maxHitPoints: number | null;
  temporaryHitPoints: number;
  damage: DamageOutcome | null;
  repeated: boolean;
  /** the state before and the revision the change left: for an undo from the history */
  before?: unknown;
  revision?: number | null;
}

/**
 * The DM damages, heals, gives temporary hit points to or puts a condition on party members (their own fight states,
 * which their simulators show): all in one request with an id of its own, so a retry changes nothing twice.
 */
export function usePartyEffect(campaignId: string, entryId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (targets: PartyEffectTarget[]) =>
      apiClient.post<object, { results: PartyEffectResult[] }>(`/api/campaigns/${campaignId}/party-effect`, { requestId: requestId(), targets }),
    onSuccess: (_r, targets) => {
      qc.invalidateQueries({ queryKey: fightKey(campaignId, entryId) }).catch(() => {});
      for (const id of new Set(targets.map((t) => t.characterId))) qc.invalidateQueries({ queryKey: ["builder", id, "combat"] }).catch(() => {});
    },
  });
}

/** The party's damage resistances, immunities and vulnerabilities, for the DM's damage (read now and then, not every poll). */
export function usePartyDefenses(campaignId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["campaign", campaignId, "party-defenses"],
    queryFn: async () =>
      new Map(
        (await apiClient.get<{ party: (Defenses & { characterId: string })[] }>(`/api/campaigns/${campaignId}/party-defenses`)).party.map((p) => [p.characterId, p] as const),
      ),
    enabled,
    staleTime: 60_000,
  });
}

/** What the DM's change did, in words: 0 hit points, death saves, death, the concentration save. */
export function partyEffectMessages(results: PartyEffectResult[]): string[] {
  const lines: string[] = [];
  for (const r of results) {
    if (r.repeated) continue;
    const d = r.damage;
    if (!d) continue;
    if (d.died) lines.push(`${r.name} is killed outright.`);
    else if (d.dropped) lines.push(`${r.name} drops to 0 hit points: unconscious, making death saves${d.concentrationEnded ? `; ${d.concentrationEnded} ends` : ""}.`);
    else if (d.failures) lines.push(`${r.name} takes damage at 0 hit points: ${d.failures} failed death save${d.failures === 1 ? "" : "s"}.`);
    if (d.concentrationDc) lines.push(`${r.name} is concentrating: Constitution save DC ${d.concentrationDc}.`);
  }
  return lines;
}

/**
 * The DM takes back a party effect from the fight's history: the server puts the character's state back while nothing
 * changed it since (409 otherwise: the error says so).
 */
export function usePartyUndo(campaignId: string, entryId: string) {
  const qc = useQueryClient();
  return useMutation({
    // a fixed request id (the history entry's) makes a retry after a lost answer a no-op instead of a conflict
    mutationFn: (u: { characterId: string; revision: number; before: unknown; requestId?: string }) =>
      apiClient.post<object, PartyEffectResult>(`/api/campaigns/${campaignId}/party-effect/undo`, { ...u, requestId: u.requestId ?? requestId() }),
    onSuccess: (_r, u) => {
      qc.invalidateQueries({ queryKey: fightKey(campaignId, entryId) }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["builder", u.characterId, "combat"] }).catch(() => {});
    },
  });
}
