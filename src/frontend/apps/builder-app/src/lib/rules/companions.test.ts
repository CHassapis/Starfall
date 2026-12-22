import { describe, expect, it } from "vitest";
import { companionSummary, companionsOf, type CompanionElement } from "./companions";

const vestige: CompanionElement = {
  id: "c1",
  name: "Celestial Test Companion",
  type: "Companion",
  source: "Synthetic Book",
  description: "<p>A test companion.</p>",
  setters: {
    size: "Small",
    type: "Celestial",
    alignment: "Neutral",
    ac: "13 + your Charisma modifier",
    hp: "4 + four times your Warlock level",
    speed: "5 ft., Fly 30 ft. (hover)",
    senses: "Darkvision 60 ft.",
    conditionImmunities: "Charmed, Frightened, Prone",
    traits: "ID_TRAIT_A",
    actions: "ID_ACTION_A, ID_ACTION_B",
  },
};

describe("companionsOf", () => {
  it("takes the server's figures for a companion and its stat block's words", () => {
    const stats: Record<string, number> = { "companion:ac": 15, "companion:hp:max": 44, "companion:speed": 5, "companion:speed:fly": 30, "companion:proficiency": 4 };
    const [c] = companionsOf([vestige, { ...vestige, id: "x", type: "Feat" }], (n) => stats[n]);
    expect(c).toMatchObject({
      elementId: "c1",
      kind: "Small Celestial, Neutral",
      armorClass: 15,
      hitPoints: 44,
      speed: "5 ft., fly 30 ft.",
      proficiencyBonus: 4,
      conditionImmunities: "Charmed, Frightened, Prone",
      traitIds: ["ID_TRAIT_A"],
      actionIds: ["ID_ACTION_A", "ID_ACTION_B"],
    });
    expect(companionSummary(c)).toBe("AC 15 · HP 44 · 5 ft., fly 30 ft. · PB +4");
  });

  it("falls back to the stat block's words when the server has no figure", () => {
    const [c] = companionsOf([vestige], () => undefined);
    expect(c.armorClass).toBe("13 + your Charisma modifier");
    expect(c.hitPoints).toBe("4 + four times your Warlock level");
    expect(c.speed).toBe("5 ft., Fly 30 ft. (hover)");
    expect(c.proficiencyBonus).toBeNull();
  });

  it("has nothing without a companion element", () => {
    expect(companionsOf([{ ...vestige, type: "Companion Action" }], () => 1)).toEqual([]);
  });
});
