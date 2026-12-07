/**
 * Putting creatures and the party into a campaign encounter's fight: one way for the encounter page's set-up and
 * the Encounter calculator page (each new creature numbered after the ones of its kind already there).
 */
import { toast } from "sonner";
import type { CampaignView } from "@/lib/api/campaigns";
import { useChangeFight, useFight } from "@/lib/api/encounters";
import { creatureStats, type CompendiumLink } from "@/lib/lore/campaign-links";
import { useLoreMeta } from "@/lib/lore/data";
import { EMPTY_FIGHT, type Combatant, type Fight } from "@/lib/rules/encounter";
import { modifier, saveBonuses, type HomebrewMonster } from "@/lib/rules/homebrew";

export const newCombatantId = () => Math.random().toString(36).slice(2, 10);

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

/** A campaign encounter's fight and the ways to add to it (the DM's; writes go through the fight's revision check). */
export function useFightAdders(campaignId: string, entryId: string) {
  const fightQuery = useFight(campaignId, entryId);
  const change = useChangeFight(campaignId, entryId);
  const lore = useLoreMeta();
  const fight = fightQuery.data?.fight ?? null;
  // the change applies to the fight as shown now (read before the change itself shows)
  const apply = (fn: (x: Fight) => Fight) => change.mutate({ change: fn, base: fightQuery.data?.fight ?? fight ?? EMPTY_FIGHT }, { onError: (e) => toast.error(e.message) });
  return {
    fightQuery,
    fight,
    apply,
    async addCreature(link: CompendiumLink, count: number) {
      if (!lore.data) return void toast.error("The Compendium is not available.");
      const stats = await creatureStats(lore.data, link).catch(() => null);
      if (!stats) return void toast.error(`${link.name}: no stat block found.`);
      apply((x) => withCompendiumCreatures(x, link, stats, count));
    },
    addHomebrew(m: HomebrewMonster, count: number) {
      apply((x) => withHomebrewCreatures(x, m, count));
    },
    addParty(party: CampaignView["party"]) {
      apply((x) => withParty(x, party));
    },
  };
}
