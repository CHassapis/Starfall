// Prerequisites in words, on made-up entries of every kind the 5etools data uses.
import { describe, expect, it } from "vitest";
import { prerequisiteText } from "./prereq";

const text = (...alternatives: unknown[]) => prerequisiteText(alternatives);

describe("prerequisites as text", () => {
  it("reads levels, with the class and subclass they belong to", () => {
    expect(text({ level: 4 })).toBe("Level 4+");
    expect(text({ level: { level: 9, class: { name: "Warlock", source: "TST" } } })).toBe("Level 9+ Warlock");
    expect(text({ level: { level: 17, class: { name: "Monk" }, subclass: { name: "Way of Tests" } } })).toBe("Level 17+ Monk (Way of Tests)");
    expect(text({ level: { level: 1, class: { name: "Sorcerer", visible: true } } })).toBe("Sorcerer");
  });

  it("keeps apart scores that are all needed and scores one of which is enough", () => {
    expect(text({ ability: [{ dex: 13, wis: 13 }] })).toBe("Dexterity and Wisdom 13+");
    expect(text({ ability: [{ int: 13 }, { wis: 13 }] })).toBe("Intelligence or Wisdom 13+");
    expect(text({ ability: [{ str: 13 }, { dex: 15 }] })).toBe("Strength 13+ or Dexterity 15+");
    expect(text({ ability: [{ str: 13, con: 15 }] })).toBe("Strength 13+ and Constitution 15+");
  });

  it("reads proficiencies, whether one name, several that are needed, or a choice", () => {
    expect(text({ proficiency: [{ armor: "medium" }] })).toBe("Proficiency with medium armor");
    expect(text({ proficiency: [{ armor: "shield" }] })).toBe("Proficiency with shields");
    expect(text({ proficiency: [{ weaponGroup: "martial" }] })).toBe("Proficiency with martial weapons");
    expect(text({ proficiency: [{ skill: ["medicine"] }] })).toBe("Proficiency in Medicine");
    expect(text({ proficiency: [{ skill: ["arcana", "nature"] }] })).toBe("Proficiency in Arcana and Nature");
    expect(text({ proficiency: [{ tool: ["painter's supplies"] }, { tool: ["cook's utensils"] }, { tool: ["glassblower's tools"] }] })).toBe(
      "Proficiency with Painter's Supplies, Cook's Utensils, or Glassblower's Tools",
    );
    expect(text({ proficiency: [{ tool: true }] })).toBe("Proficiency with a tool");
    expect(text({ expertise: [{ skill: true }] })).toBe("Expertise in a skill");
  });

  it("reads spells named, as cantrips, and described", () => {
    expect(text({ spell: ["test blast#c"] })).toBe("{@spell Test Blast} cantrip");
    expect(text({ spell: ["test blast|tst"] })).toBe("{@spell Test Blast|tst}");
    expect(text({ spell: [{ entry: "a cantrip that deals damage", entrySummary: "Cantrip", choose: "level=0" }] })).toBe("a cantrip that deals damage");
    expect(text({ spellcasting: true })).toBe("The ability to cast at least one spell");
    expect(text({ spellcasting2020: true })).toBe("Spellcasting or Pact Magic feature");
    expect(text({ spellcastingFeature: true })).toBe("Spellcasting feature");
    expect(text({ spellcastingFocus: ["arcane", "tool"] })).toBe("Ability to use an Arcane Focus or tool as a spellcasting focus");
    expect(text({ spellcastingFocus: true })).toBe("Ability to use a spellcasting focus");
  });

  it("links feats and class options, and names feat categories", () => {
    expect(text({ level: 4, feat: ["child of the tests|tst|child of the tests (third)"] })).toBe("Level 4+, {@feat Child of the Tests|tst|Child of the Tests (Third)}");
    expect(text({ level: { level: 5, class: { name: "Warlock" } }, optionalfeature: ["pact of the test|tst"] })).toBe("Level 5+ Warlock, {@optfeature Pact of the Test|tst}");
    expect(text({ featCategory: ["D"] })).toBe("Any Dragonmark feat");
    expect(text({ exclusiveFeatCategory: ["D"] })).toBe("No other Dragonmark feat");
  });

  it("reads species, backgrounds, items, groups and written requirements", () => {
    expect(text({ race: [{ name: "elf" }, { name: "gnome", subrace: "deep" }, { name: "small race", displayEntry: "a Small race" }] })).toBe("Elf, Gnome (Deep), or a Small race");
    expect(text({ background: [{ name: "Tester", displayEntry: "{@background Tester|TST}" }] })).toBe("{@background Tester|TST}");
    // written out, not the name of an item
    expect(text({ item: ["A suit of armor (requires attunement)"] })).toBe("A suit of armor (requires attunement)");
    expect(text({ pact: "Tome" })).toBe("Pact of the Tome");
    expect(text({ feature: ["Spellcasting", "Pact Magic"] })).toBe("Spellcasting or Pact Magic feature");
    expect(text({ campaign: ["Testland"] })).toBe("Testland campaign");
    expect(text({ membership: ["Test Knights"] })).toBe("Membership in the Test Knights");
    expect(text({ other: "No other mark" })).toBe("No other mark");
    expect(text({ otherSummary: { entry: "Renown 25 or more", entrySummary: "Renown 25+" } })).toBe("Renown 25 or more");
  });

  it("separates parts that hold a choice, alternatives, and adds the note", () => {
    expect(text({ spellcasting2020: true, level: 4 })).toBe("Level 4+; Spellcasting or Pact Magic feature");
    expect(text({ level: 4 }, { feature: ["Testing"] })).toBe("Level 4+; or Testing feature");
    expect(text({ race: [{ name: "human" }], note: "Otherwise draw another card." })).toBe("Human. Otherwise draw another card.");
  });

  it("shows a kind it does not know instead of leaving it out", () => {
    expect(text({ level: 4, moonPhase: ["full", "new"] })).toBe("Level 4+; Moon phase: full or new");
    expect(text({ proficiency: [{ vehicle: "ship" }] })).toBe("Proficiency with Ship (vehicle)");
    expect(prerequisiteText(undefined)).toBe("");
  });
});
