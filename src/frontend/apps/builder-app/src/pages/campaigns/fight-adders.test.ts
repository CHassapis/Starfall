import { describe, expect, it, vi } from "vitest";
import { EMPTY_FIGHT, type Fight } from "@/lib/rules/encounter";
import { EMPTY_MONSTER } from "@/lib/rules/homebrew";
import { putInFight, withCompendiumCreatures, withHomebrewCreatures, withParty } from "./fight-adders";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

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

  it("puts several kinds in with one save, leaving out a Compendium creature it can't read", async () => {
    const hound = { ...EMPTY_MONSTER, id: "h1", name: "Bone Hound", hp: 45, ac: 13 };
    const wolf = { ...EMPTY_MONSTER, id: "h2", name: "Dire Wolf", hp: 37, ac: 14 };
    const saves: Fight[] = [];
    // no Compendium: the goblin can't be read, the two homebrew kinds go in together
    const went = await putInFight(undefined, [{ link: goblin, count: 2 }, { monster: hound, count: 2 }, { monster: wolf, count: 1 }], async (change) => {
      saves.push(change(EMPTY_FIGHT));
    });
    expect(went).toEqual([1, 2]);
    expect(saves).toHaveLength(1);
    expect(saves[0].combatants.map((c) => c.name)).toEqual(["Bone Hound 1", "Bone Hound 2", "Dire Wolf"]);
  });

  it("reports none put in when the save fails", async () => {
    const hound = { ...EMPTY_MONSTER, id: "h1", name: "Bone Hound", hp: 45, ac: 13 };
    const went = await putInFight(undefined, [{ monster: hound, count: 1 }], async () => {
      throw new Error("The encounter keeps changing; try again.");
    });
    expect(went).toEqual([]);
  });
});
