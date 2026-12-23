// Made-up samples in the data's shapes: no book text is kept in the repository.
import { describe, expect, it } from "vitest";
import { abilityBonuses, costText, entrySubtitle, featAbilityText, heightText, hirelingsText, modeTitle, paceNumber, spaceText, tonsText } from "./category-text";
import type { LoreEntry } from "./types";

const line = (category: string, fields: Record<string, unknown>) => entrySubtitle(category, { name: "Test", source: "TST", ...fields } as LoreEntry);

describe("the line under a name", () => {
  it("names the kind of each category's entries", () => {
    expect(line("spells", { level: 1, school: "A", meta: { ritual: true } })).toBe("Level 1 Abjuration (ritual)");
    expect(line("classes", { _class: { name: "Tester" } })).toBe("Subclass");
    expect(line("feats", { category: "FS" })).toBe("Fighting Style feat");
    expect(line("feats", {})).toBeNull();
    expect(line("optionalfeatures", { _types: ["Metamagic", "Maneuver"] })).toBe("Metamagic, Maneuver");
    expect(line("charoptions", { optionType: ["CS"] })).toBe("Character Secret");
    expect(line("conditions", { _kind: "Disease", type: "Magical Contagion" })).toBe("Disease, Magical Contagion");
    expect(line("rules", { ruleType: "O" })).toBe("Optional rule");
    expect(line("languages", { type: "rare" })).toBe("Rare language");
    expect(line("rewards", { type: "Charm", rarity: "uncommon" })).toBe("Charm, uncommon");
    expect(line("rewards", { type: "Diabolical", _kind: "Cult" })).toBe("Diabolical cult");
    expect(line("deities", { title: "the test's patron" })).toBe("The test's patron");
    expect(line("psionics", { type: "D", order: "Tester" })).toBe("Tester Discipline");
    expect(line("bastions", { facilityType: "special", level: 9 })).toBe("Level 9 special facility");
    expect(line("bastions", { facilityType: "basic" })).toBe("Basic facility");
    expect(line("recipes", { type: "Elf", dishTypes: ["entree", "side dish"] })).toBe("Elf, Entree, Side dish");
    expect(line("objects", { size: ["L"], objectType: "SW" })).toBe("Large object");
    expect(line("objects", { size: ["V"], objectType: "GEN" })).toBe("Object of variable size");
  });

  it("reads traps with their threat and levels, in both editions' fields", () => {
    expect(line("traps", { trapHazType: "MECH", rating: [{ tier: 2, threat: "deadly" }] })).toBe("Deadly mechanical trap (levels 5–10)");
    expect(line("traps", { trapHazType: "HAZ", rating: [{ level: { min: 5, max: 16 }, threat: "nuisance" }] })).toBe("Nuisance hazard (levels 5–16)");
    expect(line("traps", { trapHazType: "WLD" })).toBe("Wilderness Hazard");
    expect(line("traps", { _kind: "Trap" })).toBe("Trap");
  });

  it("reads vehicles by what they are", () => {
    expect(line("vehicles", { vehicleType: "SHIP", size: "G", terrain: ["land", "sea"] })).toBe("Ship, Gargantuan, travels by land and sea");
    expect(line("vehicles", { vehicleType: "OBJECT", size: ["H"] })).toBe("Huge object");
    expect(line("vehicles", { vehicleType: "CREATURE", size: ["L"], type: "construct", alignment: ["U"] })).toBe("Large Construct, unaligned");
  });
});

describe("facts in words", () => {
  it("reads ability score increases of species and backgrounds", () => {
    expect(abilityBonuses([{ con: 1, cha: 2 }])).toBe("Constitution +1, Charisma +2");
    expect(abilityBonuses([{ cha: 2, choose: { from: ["str", "dex", "con", "int", "wis"], count: 2 } }])).toBe("Charisma +2, +1 to two other of Strength, Dexterity, Constitution, Intelligence, or Wisdom");
    expect(abilityBonuses([{ choose: { weighted: { from: ["str", "dex", "con", "int", "wis", "cha"], weights: [2, 1] } } }, { choose: { weighted: { from: ["str", "dex", "con", "int", "wis", "cha"], weights: [1, 1, 1] } } }])).toBe(
      "+2 to one ability and +1 to another; or +1 to three different abilities",
    );
    expect(abilityBonuses([{ choose: { weighted: { from: ["int", "wis", "cha"], weights: [2, 1] } } }])).toBe("+2 to one ability and +1 to another (Intelligence, Wisdom, or Charisma)");
    expect(abilityBonuses(undefined)).toBe("");
  });

  it("reads what a feat adds to a score", () => {
    expect(featAbilityText([{ choose: { from: ["str", "dex"], amount: 1 } }])).toBe("Increase your Strength or Dexterity score by 1, to a maximum of 20.");
    expect(featAbilityText([{ choose: { from: ["str", "dex", "con", "int", "wis", "cha"], amount: 1 }, max: 30 }])).toBe("Increase one ability score of your choice by 1, to a maximum of 30.");
    expect(featAbilityText([{ cha: 1 }])).toBe("Increase your Charisma score by 1, to a maximum of 20.");
    // the text of the feat says it already
    expect(featAbilityText([{ cha: 1, hidden: true }])).toBe("");
  });

  it("reads costs, spaces, hirelings, heights and loads", () => {
    expect(costText({ name: "Sorcery Point", amount: 2 })).toBe("2 Sorcery Points");
    expect(costText({ name: "Superiority Die" })).toBe("1 Superiority Die");
    expect(costText({ name: "Ki Point", amountMin: 1, amountMax: 3 })).toBe("1–3 Ki Points");
    expect(costText(undefined)).toBe("");
    expect(spaceText(["roomy"], false)).toBe("Roomy (16 squares)");
    expect(spaceText(["cramped", "vast"], true)).toBe("Cramped (4 squares; 500 GP and 20 days to add) or Vast (36 squares; 3,000 GP and 125 days to add)");
    expect(hirelingsText([{ exact: 1, space: "roomy" }, { min: 2 }])).toBe("1 (Roomy) or 2 or more");
    expect([heightText(56), heightText(60)]).toEqual(["4'8\"", "5'"]);
    expect([tonsText(0.5), tonsText(150), tonsText("as many as fit"), tonsText(undefined)]).toEqual(["½ ton", "150 tons", "as many as fit", ""]);
    expect([paceNumber(4), paceNumber("2½"), paceNumber("½")]).toEqual([4, 2.5, 0.5]);
  });

  it("titles psionic modes with their cost and duration", () => {
    expect(modeTitle({ name: "Test Shield", cost: { min: 3, max: 3 } })).toBe("Test Shield (3 psi)");
    expect(modeTitle({ name: "Test Blast", cost: { min: 2, max: 7 }, concentration: { duration: 10, unit: "min" } })).toBe("Test Blast (2–7 psi; concentration, 10 minutes)");
    expect(modeTitle({ name: "Plain" })).toBe("Plain");
  });
});
