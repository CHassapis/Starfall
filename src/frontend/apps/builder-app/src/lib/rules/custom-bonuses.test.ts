import { describe, expect, it } from "vitest";
import { BONUS_PRESETS, BONUS_STATS, SAVE_STATS, SKILL_STATS, applyPreset, bonusName, cleanBonuses, describeBonus, describeBonuses, removeBonus, setBonus } from "./custom-bonuses";

describe("homebrew item bonuses", () => {
  it("offers the server's statistic names: every save and skill, AC, initiative, speed, hit points, spellcasting, unarmed strikes", () => {
    // the same 32 as CustomItemBonuses.Statistics on the server
    expect(BONUS_STATS).toHaveLength(32);
    expect(new Set(BONUS_STATS.map((s) => s.stat)).size).toBe(32);
    expect(SAVE_STATS).toContain("strength-saving-throw:misc");
    expect(SKILL_STATS).toEqual(expect.arrayContaining(["deception:misc", "animal-handling:misc", "sleight-of-hand:misc"]));
    expect(BONUS_STATS.map((s) => s.stat)).toEqual(expect.arrayContaining(["ac:misc", "initiative", "speed:misc", "hp", "spellcasting:attack", "spellcasting:dc", "unarmed:attack", "unarmed:damage"]));
    // a base speed the species' innate speed replaces: a bonus there would be lost
    expect(BONUS_STATS.map((s) => s.stat)).not.toContain("speed");
  });

  it("says a bonus in words", () => {
    expect(describeBonus({ stat: "deception:misc", value: 5 })).toBe("+5 Deception (Charisma)");
    expect(describeBonus({ stat: "ac:misc", value: -1 })).toBe("-1 Armor Class");
    expect(describeBonus({ stat: "speed:misc", value: 10 })).toBe("+10 ft. walking speed");
    expect(bonusName("speed:misc")).toBe("Walking speed (feet)");
    expect(bonusName("spellcasting:dc")).toBe("Spell save DC");
  });

  it("Eyes of Deceit: +5 Deception", () => {
    const eyes = setBonus([], "deception:misc", 5);
    expect(eyes).toEqual([{ stat: "deception:misc", value: 5 }]);
    expect(describeBonuses(eyes)).toEqual(["+5 Deception (Charisma)"]);
  });

  it("Harkon's Bite: +1 to all saving throws and all ability checks (every skill and initiative), folded back in words", () => {
    const harkon = applyPreset(applyPreset([], "saves", 1), "checks", 1);
    expect(harkon).toHaveLength(6 + 18 + 1);
    expect(harkon.every((b) => b.value === 1)).toBe(true);
    expect(new Set(harkon.map((b) => b.stat))).toEqual(new Set([...BONUS_PRESETS.saves.stats, ...BONUS_PRESETS.checks.stats]));
    expect(describeBonuses(harkon)).toEqual(["+1 to all saving throws", "+1 to all ability checks"]);

    // one changed: the others still fold, the changed one is said on its own
    const changed = setBonus(harkon, "wisdom-saving-throw:misc", 2);
    expect(describeBonuses(changed)).toContain("+2 Wisdom saving throws");
    expect(describeBonuses(changed)).toContain("+1 Strength saving throws");
    expect(describeBonuses(changed)).not.toContain("+1 to all saving throws");
  });

  it("sets, changes and removes one bonus, keeping the picker's order", () => {
    let list = setBonus([], "stealth:misc", 2);
    list = setBonus(list, "ac:misc", 1);
    expect(list.map((b) => b.stat)).toEqual(["ac:misc", "stealth:misc"]);
    list = setBonus(list, "stealth:misc", 3);
    expect(list).toEqual([{ stat: "ac:misc", value: 1 }, { stat: "stealth:misc", value: 3 }]);
    expect(setBonus(list, "ac:misc", 0)).toEqual([{ stat: "stealth:misc", value: 3 }]);
    expect(removeBonus(list, "stealth:misc")).toEqual([{ stat: "ac:misc", value: 1 }]);
    expect(setBonus([], "hp", 25)).toEqual([{ stat: "hp", value: 10 }]);
  });

  it("cleans a list for saving: known statistics once each, whole numbers within -10..+10, no zeros", () => {
    expect(
      cleanBonuses([
        { stat: "deception:misc", value: 5 },
        { stat: "deception:misc", value: 2 },
        { stat: "strength", value: 2 },
        { stat: "initiative", value: 0 },
        { stat: "ac:misc", value: -12.7 },
        { stat: "hp", value: Number.NaN },
      ]),
    ).toEqual([
      { stat: "ac:misc", value: -10 },
      { stat: "deception:misc", value: 5 },
    ]);
    expect(cleanBonuses(null)).toEqual([]);
  });
});
