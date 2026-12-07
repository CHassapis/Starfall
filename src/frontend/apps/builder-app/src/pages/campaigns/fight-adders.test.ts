import { describe, expect, it } from "vitest";
import { EMPTY_FIGHT, type Fight } from "@/lib/rules/encounter";
import { EMPTY_MONSTER } from "@/lib/rules/homebrew";
import { withCompendiumCreatures, withHomebrewCreatures, withParty } from "./fight-adders";

const goblin = { category: "bestiary", key: "goblin_mm", name: "Goblin" };
const stats = { hp: 7, ac: 15, saves: { dex: 2 }, initiativeBonus: 2 };

describe("putting creatures into a fight", () => {
  it("numbers creatures of a kind after the ones already there", () => {
    const one = withCompendiumCreatures(EMPTY_FIGHT, goblin, stats, 1);
    expect(one.combatants.map((c) => c.name)).toEqual(["Goblin"]);
    const three = withCompendiumCreatures(one, goblin, stats, 2);
    expect(three.combatants.map((c) => c.name)).toEqual(["Goblin", "Goblin 2", "Goblin 3"]);
    expect(three.combatants[2]).toMatchObject({ kind: "monster", hp: 7, maxHp: 7, ac: 15, initiativeBonus: 2, link: goblin, initiative: null });
    expect(new Set(three.combatants.map((c) => c.id)).size).toBe(3);
  });

  it("takes a homebrew monster's numbers from its stat block", () => {
    const hound = { ...EMPTY_MONSTER, id: "h1", name: "Bone Hound", hp: 45, ac: 13, abilities: { ...EMPTY_MONSTER.abilities, dex: 14 }, saves: "Wis +3" };
    const fight = withHomebrewCreatures(EMPTY_FIGHT, hound, 2);
    expect(fight.combatants.map((c) => c.name)).toEqual(["Bone Hound 1", "Bone Hound 2"]);
    expect(fight.combatants[0]).toMatchObject({ link: { category: "homebrew", key: "h1", name: "Bone Hound" }, hp: 45, ac: 13, initiativeBonus: 2 });
    expect(fight.combatants[0].saves?.wis).toBe(3);
  });

  it("adds only the party members not in the fight yet, and none who are missing", () => {
    const fight: Fight = { ...EMPTY_FIGHT, combatants: [{ id: "x", kind: "pc", characterId: "p1", name: "Ada", conditions: [] }] };
    const party = [
      { characterId: "p1", name: "Ada", locked: false, missing: false },
      { characterId: "p2", name: "Bram", locked: false, missing: false },
      { characterId: "p3", name: "Gone", locked: false, missing: true },
    ];
    const next = withParty(fight, party);
    expect(next.combatants.map((c) => c.characterId)).toEqual(["p1", "p2"]);
    expect(next.combatants[1]).toMatchObject({ kind: "pc", name: "Bram", initiative: null });
  });
});
