/**
 * Putting creatures and the party into a campaign encounter's fight: one way for the encounter page's set-up and
 * the Encounter calculator page (each new creature numbered after the ones of its kind already there).
 */
import { toast } from "sonner";
import type { CampaignView } from "@/lib/api/campaigns";
import { useChangeFight, useFight } from "@/lib/api/encounters";
import { creatureStats, type CompendiumLink } from "@/lib/lore/campaign-links";
import { useLoreMeta } from "@/lib/lore/data";
import type { LoreMeta } from "@/lib/lore/types";
import { EMPTY_FIGHT, type Combatant, type Fight } from "@/lib/rules/encounter";
import { modifier, saveBonuses, type HomebrewMonster } from "@/lib/rules/homebrew";
import { randomToken } from "@/lib/id";

export const newCombatantId = () => randomToken(8);

/** What a Compendium creature brings into a fight (creatureStats' answer). */
export interface CreatureNumbers {
  hp: number;
  ac: number | null;
  saves: Record<string, number>;
  initiativeBonus: number;
}

const namer = (fight: Fight, key: string, name: string, count: number) => {
  const same = fight.combatants.filter((c) => c.link?.key === key).length;
  return (i: number) => (count + same > 1 ? `${name} ${same + i + 1}` : name);
};

export function withCompendiumCreatures(fight: Fight, link: CompendiumLink, stats: CreatureNumbers, count: number): Fight {
  const name = namer(fight, link.key, link.name, count);
  const added: Combatant[] = Array.from({ length: count }, (_, i) => ({
    id: newCombatantId(),
    kind: "monster",
    name: name(i),
    link: { category: link.category, key: link.key, name: link.name },
    hp: stats.hp,
    maxHp: stats.hp,
    ac: stats.ac,
    saves: stats.saves,
    initiativeBonus: stats.initiativeBonus,
    initiative: null,
    conditions: [],
  }));
  return { ...fight, combatants: [...fight.combatants, ...added] };
}

export function withHomebrewCreatures(fight: Fight, m: HomebrewMonster, count: number): Fight {
  const key = m.id ?? m.name;
  const name = namer(fight, key, m.name, count);
  const added: Combatant[] = Array.from({ length: count }, (_, i) => ({
    id: newCombatantId(),
    kind: "monster",
    name: name(i),
    link: { category: "homebrew", key, name: m.name },
    hp: m.hp,
    maxHp: m.hp,
    ac: m.ac,
    saves: saveBonuses(m),
    initiativeBonus: modifier(m.abilities.dex ?? 10),
    initiative: null,
    conditions: [],
  }));
  return { ...fight, combatants: [...fight.combatants, ...added] };
}

/** The party members not yet in the fight, added as player characters. */
export function withParty(fight: Fight, party: CampaignView["party"]): Fight {
  const missing = party.filter((p) => !p.missing && !fight.combatants.some((c) => c.characterId === p.characterId));
  return { ...fight, combatants: [...fight.combatants, ...missing.map((p): Combatant => ({ id: newCombatantId(), kind: "pc", characterId: p.characterId, name: p.name, initiative: null, conditions: [] }))] };
}

/** A kind of creature to put in a fight, and how many: a Compendium one (its stat block read first) or a homebrew one. */
export type FightAddition = { link: CompendiumLink; count: number } | { monster: HomebrewMonster; count: number };

/**
 * Puts several kinds of creature into a fight with one save (one save each would race against the fight's revision
 * check). Compendium stat blocks are read first; a creature without one is left out and named. Gives back the
 * positions in `list` that went in: none when the save failed.
 */
export async function putInFight(meta: LoreMeta | undefined, list: readonly FightAddition[], save: (change: (f: Fight) => Fight) => Promise<unknown>): Promise<number[]> {
  const stats = await Promise.all(
    list.map((a) => ("link" in a ? (meta ? creatureStats(meta, a.link).catch(() => null) : Promise.resolve(null)) : Promise.resolve(undefined))),
  );
  const missing = list.flatMap((a, i) => (stats[i] === null && "link" in a ? [a.link.name] : []));
  if (missing.length > 0) toast.error(meta ? `No stat block found for ${missing.join(", ")}.` : "The Compendium is not available.");
  const going = list.map((_, i) => i).filter((i) => stats[i] !== null);
  if (going.length === 0) return [];
  const change = (fight: Fight) =>
    going.reduce((f, i) => {
      const a = list[i];
      return "link" in a ? withCompendiumCreatures(f, a.link, stats[i]!, a.count) : withHomebrewCreatures(f, a.monster, a.count);
    }, fight);
  try {
    await save(change);
    return going;
  } catch (e) {
    toast.error("Could not put them in the fight", { description: e instanceof Error ? e.message : String(e) });
    return [];
  }
}

/** A campaign encounter's fight and the ways to add to it (the DM's; writes go through the fight's revision check). */
export function useFightAdders(campaignId: string, entryId: string) {
  const fightQuery = useFight(campaignId, entryId);
  const change = useChangeFight(campaignId, entryId);
  const lore = useLoreMeta();
  const fight = fightQuery.data?.fight ?? null;
  // the change applies to the fight as shown now (read before the change itself shows)
  const base = () => fightQuery.data?.fight ?? fight ?? EMPTY_FIGHT;
  const apply = (fn: (x: Fight) => Fight) => change.mutate({ change: fn, base: base() }, { onError: (e) => toast.error(e.message) });
  return {
    fightQuery,
    fight,
    apply,
    /** several kinds of creature in one save; the positions that went in */
    add: (list: readonly FightAddition[]) => putInFight(lore.data, list, (fn) => change.mutateAsync({ change: fn, base: base() })),
    addParty(party: CampaignView["party"]) {
      apply((x) => withParty(x, party));
    },
  };
}
