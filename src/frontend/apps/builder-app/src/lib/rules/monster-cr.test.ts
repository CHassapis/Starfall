import { describe, expect, it } from "vitest";
import { EMPTY_MONSTER, type HomebrewMonster } from "./homebrew";
import { challengeRating, CR_STEPS, crStep, damageOptions, damagePerRound, MONSTER_STATS, settledCr, startingInput, type CrInput } from "./monster-cr";

const base: CrInput = {
  hp: 90,
  ac: 13,
  expectedCr: null,
  damagePerRound: 21,
  attackBonus: 4,
  saveDc: 13,
  usesSaves: false,
  resistances: false,
  immunities: false,
  vulnerabilities: false,
  savingThrows: 0,
  fliesAndRanged: false,
  magicResistance: false,
  legendaryResistances: 0,
  extraHp: 0,
  extraAc: 0,
  extraAttack: 0,
};

describe("the table", () => {
  it("has every challenge rating from 0 to 30, lowest first, its ranges rising", () => {
    expect(CR_STEPS).toHaveLength(34);
    expect(CR_STEPS.slice(0, 5)).toEqual(["0", "1/8", "1/4", "1/2", "1"]);
    expect(CR_STEPS.at(-1)).toBe("30");
    for (let i = 1; i < MONSTER_STATS.length; i++) {
      expect(MONSTER_STATS[i].hp).toBeGreaterThan(MONSTER_STATS[i - 1].hp);
      expect(MONSTER_STATS[i].damage).toBeGreaterThan(MONSTER_STATS[i - 1].damage);
    }
  });

  it("reads a CR the way the form may hold it", () => {
    expect(crStep("1/2")).toBe(3);
    expect(crStep("0.25")).toBe(2);
    expect(crStep(" 5 ")).toBe(8);
    expect(crStep("31")).toBeNull();
    expect(crStep("")).toBeNull();
  });
});

describe("challenge rating by the 2014 Dungeon Master's Guide", () => {
  it("averages defensive 2 and offensive 3 to 3, as the guide's own example does", () => {
    const r = challengeRating(base);
    expect(r.defensive.cr).toBe("2");
    expect(r.offensive.cr).toBe("3");
    expect(r.final).toBe("3");
  });

  it("moves by 1 for every 2 points of armor class or attack bonus above or below the row's", () => {
    expect(challengeRating({ ...base, ac: 14 }).defensive.cr).toBe("2");
    expect(challengeRating({ ...base, ac: 16 }).defensive.cr).toBe("3");
    expect(challengeRating({ ...base, ac: 9 }).defensive.cr).toBe("1/2");
    expect(challengeRating({ ...base, attackBonus: 8 }).offensive.cr).toBe("5");
    expect(challengeRating({ ...base, attackBonus: 1 }).offensive.cr).toBe("2");
  });

  it("uses the save DC instead when the monster relies on saving throws", () => {
    const r = challengeRating({ ...base, usesSaves: true, saveDc: 17 });
    expect(r.offensive.uses).toBe("save DC");
    expect(r.offensive.expectedValue).toBe(13);
    expect(r.offensive.cr).toBe("5");
  });

  it("gives the guide's example 225 effective hit points: expected CR 6, 150 hit points, resistant", () => {
    const r = challengeRating({ ...base, hp: 150, expectedCr: "6", resistances: true });
    expect(r.defensive.hp).toBe(225);
    expect(r.defensive.hpCr).toBe("11");
  });

  it("sizes resistances and immunities by the expected CR, and halves for vulnerabilities", () => {
    expect(challengeRating({ ...base, hp: 100, expectedCr: "3", resistances: true }).defensive.hp).toBe(200);
    expect(challengeRating({ ...base, hp: 100, expectedCr: "12", resistances: true }).defensive.hp).toBe(125);
    expect(challengeRating({ ...base, hp: 100, expectedCr: "12", immunities: true, resistances: true }).defensive.hp).toBe(150);
    expect(challengeRating({ ...base, hp: 100, expectedCr: "20", resistances: true }).defensive.hp).toBe(100);
    expect(challengeRating({ ...base, hp: 100, expectedCr: "20", immunities: true }).defensive.hp).toBe(125);
    expect(challengeRating({ ...base, hp: 100, vulnerabilities: true }).defensive.hp).toBe(50);
  });

  it("takes the CR its hit points suggest when the form gives none", () => {
    const r = challengeRating({ ...base, hp: 150, resistances: true });
    expect(r.expected).toEqual({ cr: "6", from: "hit points" });
    expect(r.defensive.hp).toBe(225);
  });

  it("rounds the young white dragon's three-round damage down to 54", () => {
    // (breath on two targets 90 + multiattack 37 + 37) ÷ 3
    const r = challengeRating({ ...base, damagePerRound: (90 + 37 + 37) / 3 });
    expect(r.offensive.damage).toBe(54);
    expect(r.offensive.damageCr).toBe("8");
  });

  it("raises effective armor class for flying (CR 10 or lower), saving throws and Magic Resistance", () => {
    expect(challengeRating({ ...base, fliesAndRanged: true, expectedCr: "5" }).defensive.ac).toBe(15);
    expect(challengeRating({ ...base, fliesAndRanged: true, expectedCr: "11" }).defensive.ac).toBe(13);
    expect(challengeRating({ ...base, savingThrows: 2 }).defensive.ac).toBe(13);
    expect(challengeRating({ ...base, savingThrows: 3 }).defensive.ac).toBe(15);
    expect(challengeRating({ ...base, savingThrows: 5 }).defensive.ac).toBe(17);
    expect(challengeRating({ ...base, magicResistance: true, extraAc: 1 }).defensive.ac).toBe(16);
  });

  it("adds hit points for each use of Legendary Resistance by the expected CR", () => {
    expect(challengeRating({ ...base, hp: 200, expectedCr: "15", legendaryResistances: 3 }).defensive.hp).toBe(290);
    expect(challengeRating({ ...base, hp: 50, expectedCr: "2", legendaryResistances: 1 }).defensive.hp).toBe(60);
  });

  it("settles on a CR that gives itself back when it is the one aimed for", () => {
    // resistant, 150 hp, aimed at CR 5 (×1.5 → 225: CR 11 by hit points) with CR 13 offense: 12; aimed at 12 the
    // multiplier is ×1.25 (187: CR 10), so 11; aimed at 11 it stays 11
    const input = { ...base, hp: 150, ac: 17, expectedCr: "5", resistances: true, damagePerRound: 84, attackBonus: 8 };
    expect(challengeRating(input).final).toBe("12");
    expect(challengeRating({ ...input, expectedCr: "12" }).final).toBe("11");
    expect(settledCr(input)).toBe("11");
    expect(settledCr(base)).toBe("3");
  });

  it("stays between CR 0 and 30", () => {
    expect(challengeRating({ ...base, hp: 2000, ac: 30, damagePerRound: 500, attackBonus: 20 }).final).toBe("30");
    expect(challengeRating({ ...base, hp: 1, ac: 5, damagePerRound: 0, attackBonus: 0 }).final).toBe("0");
  });

  it("rounds fractional ratings to the nearest step: 1/8 and 1/4 make 1/4", () => {
    const r = challengeRating({ ...base, hp: 30, ac: 13, damagePerRound: 5, attackBonus: 3 });
    expect([r.defensive.cr, r.offensive.cr, r.final]).toEqual(["1/8", "1/4", "1/4"]);
  });
});

const monster = (patch: Partial<HomebrewMonster>): HomebrewMonster => ({ ...EMPTY_MONSTER, name: "Test", ...patch });

describe("reading a homebrew stat block", () => {
  it("counts Multiattack's named attacks, and a book-style attack's average", () => {
    const m = monster({
      actions: [
        "Multiattack. The brute makes two Greatclub attacks.",
        "Greatclub. Melee Weapon Attack: +6 to hit, reach 5 ft., one target. Hit: 13 (2d8 + 4) bludgeoning damage.",
        "Javelin. Ranged Weapon Attack: +6 to hit, range 30/120 ft., one target. Hit: 11 (2d6 + 4) piercing damage.",
      ].join("\n"),
    });
    const options = damageOptions(m);
    expect(options.map((o) => [o.name, o.average, o.attackBonus, o.perRound])).toEqual([
      ["Greatclub", 13, 6, 2],
      ["Javelin", 11, 6, 0],
    ]);
    expect(damagePerRound(options, (o) => o.perRound)).toBe(26);
  });

  it("reads attacks written the short way, and leaves recharge actions out of every round", () => {
    const m = monster({
      actions: [
        "Multiattack. Three First Wound attacks.",
        "The First Wound. +15 to hit, reach 10 ft. Hit: 2d8 + 9 slashing plus 2d8 force (27 on average).",
        "Rupture Cleave (Recharge 5–6). A 60-ft × 10-ft line. DC 19 Dexterity save: 8d8 force damage and pushed 10 ft sideways; on a success, half damage and no push.",
      ].join("\n"),
    });
    const [wound, cleave] = damageOptions(m);
    expect(wound).toMatchObject({ name: "The First Wound", average: 27, attackBonus: 15, perRound: 3 });
    expect(cleave).toMatchObject({ name: "Rupture Cleave", average: 36, dc: 19, limit: "Recharge 5–6", perRound: 0 });
  });

  it("keeps an attack's key when another action is written above it", () => {
    const before = damageOptions(monster({ actions: "Claw. +4 to hit. Hit: 1d6 + 2 slashing." }));
    const after = damageOptions(monster({ actions: "Tail. +4 to hit. Hit: 1d8 bludgeoning.\nClaw. +4 to hit. Hit: 1d6 + 2 slashing." }));
    expect(after.find((o) => o.name === "Claw")?.key).toBe(before[0].key);
  });

  it("settles on a CR that gives itself back, the lowest where two aims give each other back", () => {
    // every input the calculator can meet in this range settles on a CR whose own aim gives it back (or a lower one)
    for (let hp = 20; hp <= 400; hp += 7) {
      for (const resistances of [false, true]) {
        const input = { ...base, hp, ac: 15, damagePerRound: hp / 4, attackBonus: 7, resistances, legendaryResistances: hp > 200 ? 3 : 0 };
        const cr = settledCr(input);
        const back = challengeRating({ ...input, expectedCr: cr }).final;
        expect(CR_STEPS.indexOf(back)).toBeGreaterThanOrEqual(CR_STEPS.indexOf(cr));
      }
    }
  });

  it("uses the strongest attack once a round when there is no Multiattack, and bonus-action damage every round", () => {
    const m = monster({
      actions: "Bite. +4 to hit. Hit: 1d6 + 2 piercing.\nClaw. +4 to hit. Hit: 1d4 + 2 slashing.",
      bonusActions: "Tail Lash. +4 to hit. Hit: 1d8 bludgeoning.",
    });
    expect(damageOptions(m).map((o) => [o.name, o.perRound])).toEqual([
      ["Bite", 1],
      ["Claw", 0],
      ["Tail Lash", 1],
    ]);
  });

  it("starts from what the stat block says: saves, defenses, flying, Magic and Legendary Resistance", () => {
    const m = monster({
      hp: 180,
      ac: 17,
      cr: "12",
      speed: "40 ft., fly 80 ft.",
      saves: "Dex +6, Con +9, Wis +7",
      defenses: "Resistances: bludgeoning, piercing, and slashing from nonmagical attacks. Immunities: fire; Frightened",
      traits: "Legendary Resistance (3/Day). If it fails a saving throw, it can choose to succeed instead.\nMagic Resistance. It has Advantage on saves against spells.",
      actions: "Fire Breath (Recharge 5–6). DC 17 Dexterity save, 60-ft cone: 12d6 fire damage.\nClaw. +9 to hit. Hit: 2d6 + 5 slashing.",
    });
    const options = damageOptions(m);
    const input = startingInput(m, options);
    expect(input).toMatchObject({
      hp: 180,
      ac: 17,
      expectedCr: "12",
      savingThrows: 3,
      resistances: true,
      immunities: false,
      fliesAndRanged: true,
      magicResistance: true,
      legendaryResistances: 3,
      attackBonus: 9,
      saveDc: 17,
      usesSaves: false,
      damagePerRound: 12,
    });
    // 180 × 1.25 (resistances at expected CR 12) + 90 (Legendary Resistance) = 315: CR 17 by hit points
    const r = challengeRating(input);
    expect(r.defensive.hp).toBe(315);
    expect(r.defensive.ac).toBe(17 + 2 + 2);
  });

  it("finds nothing to count in a stat block without damage", () => {
    const m = monster({ actions: "Shriek. Every creature within 30 ft. hears it." });
    expect(damageOptions(m)).toEqual([]);
    expect(startingInput(m, []).damagePerRound).toBe(0);
  });
});
