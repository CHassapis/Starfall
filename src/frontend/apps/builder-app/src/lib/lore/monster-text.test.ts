// Made-up creatures in the data's shapes.
import { describe, expect, it } from "vitest";
import { acText, alignmentText, crText, damageListText, hpText, initiativeText, monsterSubtitle, passivePerception, speedText, spellGroups, typeText } from "./monster-text";

describe("a creature's lines", () => {
  it("reads size, type and alignment, with tags, swarms and written ones", () => {
    expect(monsterSubtitle({ size: ["S"], type: { type: "fey", tags: ["goblinoid"] }, alignment: ["N"], alignmentPrefix: "typically " })).toBe("Small Fey (goblinoid), typically neutral");
    expect(monsterSubtitle({ size: ["M"], type: { type: "beast", swarmSize: "T" }, alignment: ["U"] })).toBe("Medium Swarm of Tiny beasts, unaligned");
    expect(monsterSubtitle({ size: ["M"], type: { type: "humanoid", sidekickType: "expert" }, level: 1 })).toBe("1st-level Expert; Medium Humanoid");
    expect(typeText({ type: { choose: ["fiend", "fey"] } })).toBe("fiend or fey");
    expect(alignmentText([{ alignment: ["L", "G"], chance: 75 }, { alignment: ["N", "E"], chance: 25 }])).toBe("lawful good (75%) or neutral evil (25%)");
    expect(alignmentText(["C", "G", "NY", "E"])).toBe("any chaotic alignment");
  });

  it("gives the challenge with its experience as each edition prints it", () => {
    expect(crText({ cr: "1/4" }, true)).toBe("1/4 (XP 50; PB +2)");
    expect(crText({ cr: { cr: "17", xpLair: 20000 } }, true)).toBe("17 (XP 18,000, or 20,000 in lair; PB +6)");
    expect(crText({}, true)).toBe("None (XP 0)");
    expect(crText({ cr: { cr: "5", coven: "7" } }, false)).toBe("5 (1,800 XP), or 7 (2,900 XP) when part of a coven");
    expect(crText({ cr: "20", mythic: [{}] }, false)).toBe("20 (25,000 XP, or 50,000 XP as a mythic encounter)");
    expect(crText({ cr: "Unknown" }, false)).toBe("Unknown");
    expect(crText({}, false)).toBe("—");
  });

  it("works out initiative and passive Perception, and has none without the score", () => {
    expect(initiativeText({ dex: 14, cr: "5", initiative: { proficiency: 1 } })).toBe("+5 (15)");
    expect(initiativeText({ dex: 8, cr: "1" })).toBe("−1 (9)");
    expect(initiativeText({ dex: 10, cr: "1", initiative: { advantageMode: "adv" } })).toBe("+0 (15, with Advantage)");
    expect(initiativeText({})).toBe("—");
    expect([passivePerception({ passive: 15 }), passivePerception({ wis: 14 }), passivePerception({})]).toEqual(["15", "12", "—"]);
  });

  it("reads armor class, hit points, speed and damage notes", () => {
    expect(acText([15, { ac: 18, condition: "with {@spell test shield}", braces: true }])).toBe("15, (18 with {@spell test shield})");
    expect(acText([{ special: "11 plus its level" }])).toBe("11 plus its level");
    expect(hpText({ special: "half its owner's" })).toBe("half its owner's");
    expect(speedText({ walk: 30, fly: { number: 60, condition: "(hover)" }, canHover: true })).toBe("30 ft., Fly 60 ft. (hover)");
    expect(speedText({ walk: 30, fly: 60, canHover: true })).toBe("30 ft., Fly 60 ft. (hover)");
    expect(speedText({ walk: 30, climb: true })).toBe("30 ft., Climb equal to walking speed");
    expect(speedText({ walk: 30, alternate: { walk: [{ number: 40, condition: "(bear form only)" }] } })).toBe("30 ft., 40 ft. (bear form only)");
    expect(damageListText(["cold", { resist: ["slashing"], note: "from nonmagical attacks" }], "resist")).toBe("cold; slashing from nonmagical attacks");
  });
});

describe("a creature's spells", () => {
  it("lists them by use and by level, in the order a stat block has them", () => {
    const groups = spellGroups({
      will: ["{@spell a}"],
      daily: { "1": ["{@spell b}"], "3e": ["{@spell c}", { entry: "{@spell d}", hidden: true }] },
      recharge: { "5": ["{@spell e}"], "6": ["{@spell f}"] },
      ritual: ["{@spell g}"],
      spells: { "0": { spells: ["{@spell h}"] }, "2": { slots: 3, spells: ["{@spell i}"] }, "5": { lower: 1, slots: 2, spells: ["{@spell j}"] }, "6": { slots: 1, spells: [] } },
    });
    expect(groups).toEqual([
      { label: "At will", spells: ["{@spell a}"] },
      { label: "Recharge 6", spells: ["{@spell f}"] },
      { label: "Recharge 5–6", spells: ["{@spell e}"] },
      { label: "3/day each", spells: ["{@spell c}"] },
      { label: "1/day", spells: ["{@spell b}"] },
      { label: "Rituals", spells: ["{@spell g}"] },
      { label: "Cantrips (at will)", spells: ["{@spell h}"] },
      { label: "2nd level (3 slots)", spells: ["{@spell i}"] },
      { label: "1st–5th level (2 5th-level slots)", spells: ["{@spell j}"] },
      // a level with slots and no spells still tells how many slots there are
      { label: "6th level (1 slot)", spells: [] },
    ]);
  });

  it("leaves out the lists its text gives in words", () => {
    expect(spellGroups({ will: ["{@spell a}"], hidden: ["will"], legendary: { "2": ["{@spell b}"] } })).toEqual([{ label: "2 legendary actions", spells: ["{@spell b}"] }]);
  });
});
