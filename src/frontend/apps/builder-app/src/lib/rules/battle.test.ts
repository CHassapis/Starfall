import { describe, expect, it } from "vitest";
import { effectFor, effectiveArmorClass, effectiveSpeed, hitChanceWithDie, itemHealing, itemRiders, average, averageGreatWeapon, castingAction, critical, EMPTY_COMBAT, expectedDamage, findPool, formatRoll, heal, hitChance, longRest, newRage, newTurn, parseRoll, parseUsage, poolFromText, regainsOneOnShortRest, restOfRegain, shortRest, spellEffect, spellMechanicsOf, spellTraceKey, takeDamage, comesBackOn, customKey, newDay, removeResource, resourceMax, resourceTraceKey, saveResource, usesKeyOf, RESOURCE_DAMAGE, type CustomResource, type ResourceFacts, concentrationAdvantage, rollSave } from "./battle";
import { TraceRecorder } from "./trace";

// spell texts below are written for these tests in the shape of the books' wording, not copied from them
const blastAt = (level: number) => ({ level: 0, description: `<p>Make a ranged spell attack. On a hit it takes 1d10 force damage.</p><p>The spell makes two beams at ${level === 1 ? "5th level" : "level 5"}, three at 11th and four at 17th.</p>` });
const burst = {
  level: 3,
  description:
    "<p>Each creature in the area must make a Dexterity saving throw, taking 8d6 fire damage on a failed save, or half as much damage on a successful one.</p><p><strong>At Higher Levels.</strong> The damage increases by 1d6 for each slot level above 3rd.</p>",
};
const mend = { level: 1, description: "<p>A creature you touch regains a number of Hit Points equal to 2d8 plus your spellcasting ability modifier.</p><p>Using a Higher-Level Spell Slot. The healing increases by 2d8 for each spell slot level above 1.</p>" };
const blade = {
  level: 2,
  description: "<p>Make a melee spell attack. On a hit the target takes force damage equal to 1d8 + your spellcasting ability modifier.</p><p>At Higher Levels. The damage increases by 1d8 for every two slot levels above the 2nd.</p>",
};
const firebolt = { level: 0, description: "<p>Make a ranged spell attack, 1d10 fire damage on a hit.</p><p>Cantrip Upgrade. The damage increases by 1d10 when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10).</p>" };
const darts = { level: 1, description: "<p>You create three glowing darts. Each dart hits and deals 1d4 + 1 force damage.</p><p>At Higher Levels. The spell creates one more dart for each slot level above 1st.</p>" };

describe("dice", () => {
  it("reads damage lines as the sheet writes them", () => {
    expect(parseRoll("1d6+3 slashing")).toEqual({ dice: [{ count: 1, sides: 6 }], bonus: 3, type: "slashing" });
    expect(parseRoll("2d6 + 1d8 - 1 fire")).toEqual({ dice: [{ count: 1, sides: 8 }, { count: 2, sides: 6 }], bonus: -1, type: "fire" });
    expect(parseRoll("1d8+0 piercing")?.bonus).toBe(0);
    expect(parseRoll("nonsense")).toBeNull();
  });

  it("Great Weapon Fighting: 2024 counts 1s and 2s as 3, 2014 rerolls them once", () => {
    const greatsword = parseRoll("2d6+3 slashing")!;
    expect(averageGreatWeapon(greatsword, "2024")).toBeCloseTo(2 * 4 + 3);
    expect(averageGreatWeapon(greatsword, "2014")).toBeCloseTo(2 * (25 / 6) + 3);
  });

  it("averages, doubles dice on a critical hit, and formats", () => {
    const r = parseRoll("2d6+3 slashing")!;
    expect(average(r)).toBe(10);
    expect(formatRoll(critical(r))).toBe("4d6+3 slashing");
    expect(average(critical(r))).toBe(17);
  });
});

describe("hitting", () => {
  it("a 20 always hits and a 1 always misses", () => {
    expect(hitChance(5, 15).hit).toBeCloseTo(0.55);
    expect(hitChance(30, 10).hit).toBeCloseTo(0.95);
    expect(hitChance(-5, 30).hit).toBeCloseTo(0.05);
    expect(hitChance(5, 15, "advantage").hit).toBeCloseTo(1 - 0.45 ** 2);
    expect(hitChance(5, 15, "disadvantage").hit).toBeCloseTo(0.55 ** 2);
  });

  it("expected damage counts critical hits' extra dice", () => {
    const r = parseRoll("1d8+3 piercing")!; // 7.5 average, 12 on a critical hit
    expect(expectedDamage(5, 15, r)).toBeCloseTo(0.5 * 7.5 + 0.05 * 12);
  });
});

describe("spells", () => {
  it("cantrips grow with the character, Eldritch Blast in beams", () => {
    expect(formatRoll(spellEffect(firebolt, 0, 4, 3).damage[0])).toBe("1d10 fire");
    expect(formatRoll(spellEffect(firebolt, 0, 11, 3).damage[0])).toBe("3d10 fire");
    for (const wording of [1, 2]) {
      const e = spellEffect(blastAt(wording), 0, 17, 3);
      expect([formatRoll(e.damage[0]), e.beams, e.attack]).toEqual(["1d10 force", 4, "ranged"]);
    }
  });

  it("saving throw spells and upcasting", () => {
    const at3 = spellEffect(burst, 3, 5, 3);
    expect([at3.save, at3.halfOnSave, formatRoll(at3.damage[0])]).toEqual(["Dexterity", true, "8d6 fire"]);
    expect(formatRoll(spellEffect(burst, 5, 9, 3).damage[0])).toBe("10d6 fire");
  });

  it("healing adds the modifier and its own upcast dice", () => {
    expect(formatRoll(spellEffect(mend, 1, 1, 3).healing!, false)).toBe("2d8+3");
    expect(formatRoll(spellEffect(mend, 3, 5, 3).healing!, false)).toBe("6d8+3");
  });

  it("damage 'equal to' dice plus the modifier, growing every two slot levels", () => {
    expect(formatRoll(spellEffect(blade, 2, 3, 4).damage[0])).toBe("1d8+4 force");
    expect(formatRoll(spellEffect(blade, 3, 5, 4).damage[0])).toBe("1d8+4 force");
    expect(formatRoll(spellEffect(blade, 4, 7, 4).damage[0])).toBe("2d8+4 force");
  });

  it("counts darts, one more per slot level", () => {
    expect(spellEffect(darts, 1, 1, 0).beams).toBe(3);
    expect(spellEffect(darts, 3, 5, 0).beams).toBe(5);
  });

  it("casting times in both editions' wording", () => {
    expect(castingAction("1 action")).toBe("Action");
    expect(castingAction("Action or Ritual")).toBe("Action");
    expect(castingAction("1 bonus action")).toBe("Bonus Action");
    expect(castingAction("Reaction, which you take when you are hit")).toBe("Reaction");
    expect(castingAction("1 minute")).toBe("Other");
  });
});

describe("spells the catalogue check found unread", () => {
  it("reads healing with a flat bonus (Regenerate) and a base damage (the 2024 Delayed Blast Fireball)", () => {
    expect(spellEffect({ level: 7, description: "<p>A creature you touch regains 4d8 + 15 Hit Points.</p>" }, 7, 13, 4).healing).toMatchObject({ dice: [{ count: 4, sides: 8 }], bonus: 15 });
    const dbf = spellEffect({ level: 7, description: "<p>Each creature in the Sphere makes a Dexterity saving throw, taking Fire damage equal to the total accumulated damage on a failed save. The spell's base damage is 12d6.</p>" }, 7, 13, 4);
    expect(dbf.damage[0]).toMatchObject({ dice: [{ count: 12, sides: 6 }], type: "fire" });
  });
});

describe("limited uses and rests", () => {
  const features = [
    { title: "Second Wind", usage: "1/Short Rest" },
    { title: "Channel Divinity", usage: "2/Short Rest" },
    { title: "Turn Undead", usage: "Channel Divinity" },
    { title: "Lucky", usage: "3/Long Rest" },
    { title: "Sneak Attack", usage: "1/Turn" },
    { title: "Wild Form", usage: "1/1d4 Long Rests" },
  ];

  it("reads usage lines", () => {
    expect(parseUsage("2/Long Rest")).toEqual({ kind: "count", max: 2, recharge: "long" });
    expect(parseUsage("1/Short or Long Rest")).toEqual({ kind: "count", max: 1, recharge: "short" });
    // once a day is its own recharge, back at dawn and not on a rest (the Stage 3 brief: dawn/day apart from rests); it read as a long rest before
    expect(parseUsage("1/Day")).toEqual({ kind: "count", max: 1, recharge: "dawn" });
    expect(parseUsage("3/Dawn")).toEqual({ kind: "count", max: 3, recharge: "dawn" });
    expect(parseUsage("1/Turn")).toEqual({ kind: "count", max: 1, recharge: "turn" });
    expect(parseUsage("1/1d4 Long Rests")).toEqual({ kind: "count", max: 1, recharge: "long" });
    expect(parseUsage("Channel Divinity")).toEqual({ kind: "pool", pool: "Channel Divinity" });
    expect(parseUsage("2 Sorcery Points")).toEqual({ kind: "pool", pool: "Sorcery Point", cost: 2 });
    expect(parseUsage("{{unfilled}}/Long Rest")).toBeNull();
    expect(parseUsage(null)).toBeNull();
    expect(findPool(features, "Channel Divinity")?.title).toBe("Channel Divinity");
  });

  it("reads the rarer usage lines of the books and their pull requests", () => {
    // "per rest" is a short or a long one; once per Rage
    expect(parseUsage("1/Rest")).toEqual({ kind: "count", max: 1, recharge: "short" });
    expect(parseUsage("1/Rage")).toEqual({ kind: "count", max: 1, recharge: "rage" });
    // a pool's cost with the feature's own limit after it; a cost the player chooses
    expect(parseUsage("5 Focus Points — 1/Long Rest")).toEqual({ kind: "pool", pool: "Focus Point", cost: 5 });
    expect(parseUsage("1-5 Sorcery Points")).toEqual({ kind: "pool", pool: "Sorcery Point", cost: 1 });
    // a named use
    expect(parseUsage("1 Amplify/Long Rest")).toEqual({ kind: "count", max: 1, recharge: "long" });
  });

  it("gives back once-per-Rage uses with a new Rage and after a rest", () => {
    const rage = [...features, { title: "Fanatical Focus", usage: "1/Rage" }];
    const used = { ...EMPTY_COMBAT, uses: { "Fanatical Focus": 1, Lucky: 1 } };
    expect(newRage(used, rage).uses).toEqual({ Lucky: 1 });
    expect(newTurn(used, rage).uses).toEqual({ "Fanatical Focus": 1, Lucky: 1 });
    expect(shortRest(used, rage, 0, 0).uses).toEqual({ Lucky: 1 });
  });

  it("damage takes temporary hit points first; healing ends death saves", () => {
    const hurt = takeDamage({ ...EMPTY_COMBAT, temporaryHitPoints: 5 }, 8, 20);
    expect([hurt.temporaryHitPoints, hurt.damage]).toEqual([0, 3]);
    expect(takeDamage(EMPTY_COMBAT, 99, 20).damage).toBe(20);
    expect(heal({ ...EMPTY_COMBAT, damage: 20, deathSaveFailures: 2 }, 4)).toMatchObject({ damage: 16, deathSaveFailures: 0 });
  });

  it("turns, short and long rests give back what they should", () => {
    const used = { ...EMPTY_COMBAT, damage: 12, hitDiceSpent: 3, exhaustion: 2, concentration: "Bless", uses: { "Second Wind": 1, "Channel Divinity": 2, Lucky: 3, "Sneak Attack": 1 } };
    expect(newTurn(used, features).uses).toEqual({ "Second Wind": 1, "Channel Divinity": 2, Lucky: 3 });
    const short = shortRest(used, features, 7, 1);
    expect([short.uses, short.damage, short.hitDiceSpent]).toEqual([{ Lucky: 3 }, 5, 4]);
    const long14 = longRest(used, features, 5, "2014");
    expect([long14.uses, long14.damage, long14.hitDiceSpent, long14.exhaustion, long14.concentration]).toEqual([{}, 0, 1, 1, null]);
    expect(longRest(used, features, 5, "2024").hitDiceSpent).toBe(0);
  });

  it("dice pools, pools stated in a feature's text, and one use back on a short rest", () => {
    expect(parseUsage("4d6/Long Rest")).toEqual({ kind: "count", max: 4, recharge: "long" });
    expect(findPool([{ title: "Psionic Power", usage: "4d6/Long Rest" }], "Psionic Energy Die")?.title).toBe("Psionic Power");
    expect(poolFromText(["You have 4 Sorcery Points. You regain them when you finish a Long Rest."], "Sorcery Point")).toEqual({ max: 4, recharge: "long" });
    expect(poolFromText(["You have four superiority dice, which are d8s. You regain them when you finish a Short or Long Rest."], "Superiority Die")).toEqual({ max: 4, recharge: "short" });
    expect(regainsOneOnShortRest("You regain one expended use when you finish a Short Rest.")).toBe(true);
    expect(regainsOneOnShortRest("You regain all expended uses when you finish a Long Rest.")).toBe(false);
    expect(regainsOneOnShortRest("You regain one expended Channel Divinity use when you finish a Short Rest.")).toBe(true);
    expect(regainsOneOnShortRest("You regain one of your expended Psionic Energy Dice when you finish a Short Rest.")).toBe(true);
    expect(regainsOneOnShortRest("You regain one expended use of your Wild Shape when you finish a Short Rest.")).toBe(true);
    const wind = [{ title: "Second Wind", usage: "3/Long Rest", regainOnShort: true }];
    expect(shortRest({ ...EMPTY_COMBAT, uses: { "Second Wind": 2 } }, wind, 0, 0).uses).toEqual({ "Second Wind": 1 });
    expect(longRest({ ...EMPTY_COMBAT, uses: { "Second Wind": 2 } }, wind, 4, "2024").uses).toEqual({});
  });
});

// made-up facts: proficiency +3, level 7 (Paladin 5, Wizard 2), Charisma +2, Constitution −1
const facts: ResourceFacts = {
  proficiencyBonus: 3,
  level: 7,
  classLevel: (name) => ({ paladin: 5, wizard: 2 })[name.toLowerCase() as "paladin" | "wizard"] ?? 0,
  mod: (a) => ({ CHA: 2, CON: -1 })[a as "CHA" | "CON"] ?? 0,
};
const resource = (id: string, patch: Partial<CustomResource> = {}): CustomResource => ({ id, name: id, max: { from: "number", value: 1 }, recharge: "long", ...patch });
// a resource as the battle model lists it (lib/battle-model): its uses under its id, its usage already read
const asFeature = (r: CustomResource, max: number) => ({ title: r.name, usesKey: customKey(r.id), parsedUsage: { kind: "count" as const, max, recharge: r.recharge } });

describe("resources of the player's own", () => {
  it("a maximum follows a number or the character, times, plus, at least; written down step by step", () => {
    const cases: [CustomResource["max"], number, [number, number][]][] = [
      [{ from: "number", value: 3 }, 3, [[3, 3]]],
      // Charisma +2, at least 1: 2
      [{ from: "ability", ability: "CHA", atLeast: 1 }, 2, [[2, 2]]],
      // Constitution −1, at least 1: 1
      [{ from: "ability", ability: "CON", atLeast: 1 }, 1, [[-1, -1], [1, 1]]],
      // 5 × Paladin level 5 = 25
      [{ from: "class-level", className: "Paladin", times: 5 }, 25, [[5, 5], [5, 25]]],
      // a class not taken: 0
      [{ from: "class-level", className: "Bard" }, 0, [[0, 0]]],
      // proficiency +3, plus 1 = 4
      [{ from: "proficiency", plus: 1 }, 4, [[3, 3], [1, 4]]],
      [{ from: "level" }, 7, [[7, 7]]],
    ];
    for (const [max, expected, steps] of cases) {
      const trace = new TraceRecorder();
      const r = resource("r1", { name: "Test Pool", max });
      expect(resourceMax(r, facts, trace)).toBe(expected);
      expect(resourceMax(r, facts)).toBe(expected);
      const t = trace.get(resourceTraceKey("r1"))!;
      expect([t.final, t.steps!.map((s) => [s.value, s.result])]).toEqual([expected, steps]);
    }
    const cha = new TraceRecorder();
    resourceMax(resource("r1", { max: { from: "ability", ability: "CHA" } }), facts, cha);
    expect(cha.get("resource:r1:max")!.steps![0]).toMatchObject({ label: "Charisma modifier", source: { kind: "calculated", refers: "charisma:modifier" } });
  });

  it("dawn is not a rest: a long rest leaves once-a-day uses spent, a new day brings them back", () => {
    const daily = resource("d1", { name: "Test Daily", recharge: "dawn" });
    const kept = resource("k1", { name: "Test Keep", recharge: "never" });
    const list = [{ title: "Ink Cloud", usage: "1/Day" }, { title: "Lucky", usage: "3/Long Rest" }, asFeature(daily, 1), asFeature(kept, 2)];
    const used = { ...EMPTY_COMBAT, uses: { "Ink Cloud": 1, Lucky: 2, "custom:d1": 1, "custom:k1": 2 } };
    expect(longRest(used, list, 5, "2024").uses).toEqual({ "Ink Cloud": 1, "custom:d1": 1, "custom:k1": 2 });
    expect(shortRest(used, list, 0, 0).uses).toEqual(used.uses);
    expect(newDay(used, list).uses).toEqual({ Lucky: 2, "custom:k1": 2 });
    expect(list.map((f) => [comesBackOn(f, "short"), comesBackOn(f, "long"), comesBackOn(f, "dawn")])).toEqual([
      [false, false, true],
      [false, true, false],
      [false, false, true],
      [false, false, false],
    ]);
  });

  it("are kept under their id, apart from a feature of the same name", () => {
    const lucky = resource("l1", { name: "Lucky", recharge: "short" });
    const list = [{ title: "Lucky", usage: "3/Long Rest" }, asFeature(lucky, 2)];
    expect(list.map(usesKeyOf)).toEqual(["Lucky", "custom:l1"]);
    const used = { ...EMPTY_COMBAT, uses: { Lucky: 3, "custom:l1": 2 } };
    expect(shortRest(used, list, 0, 0).uses).toEqual({ Lucky: 3 });
  });

  it("a shared pool: a resource and a sheet feature both spend from another resource", () => {
    const vigor = resource("vp", { name: "Vigor Points", max: { from: "proficiency" } });
    const surge = { title: "Test Surge", usesKey: "custom:surge", parsedUsage: { kind: "pool" as const, pool: "Vigor Points", cost: 2 } };
    const list = [asFeature(vigor, 3), surge, { title: "Test Mend", usage: "1 Vigor Point" }];
    expect(usesKeyOf(findPool(list, surge.parsedUsage.pool)!)).toBe("custom:vp");
    expect(usesKeyOf(findPool(list, (parseUsage("1 Vigor Point") as { pool: string }).pool)!)).toBe("custom:vp");
  });

  it("an effect applies only while switched on, and rests switch it off", () => {
    const stance = resource("st", { name: "Test Stance", effect: { armorClass: 1, speed: 10, damage: "1d6 fire" } });
    const ctx = { edition: "2024" as const, mod: () => 0, proficiencyBonus: 3, rageDamage: 0, resources: [stance] };
    const on = effectFor(customKey("st"), ctx)!;
    expect(on).toMatchObject({ name: "Test Stance", acBonus: 1, speedBonus: 10, weaponDamage: { dice: [{ count: 1, sides: 6 }], bonus: 0, type: "fire" } });
    expect(on.summary).toBe("+1 AC, +10 ft speed, +1d6 fire on weapon hits");
    // 15 + 1 = 16; 30 + 10 = 40
    expect(effectiveArmorClass({ total: 15, base: 15, armorKind: null, shield: false }, [on]).total).toBe(16);
    expect(effectiveSpeed(30, [on])).toBe(40);
    expect(effectFor(customKey("st"), { ...ctx, resources: [] })).toBeNull();
    // what the server takes as damage
    expect(["1d6 fire", "1d4+1", "2", "12d12 radiant"].every((d) => RESOURCE_DAMAGE.test(d))).toBe(true);
    expect(["1d7 fire", "lots", "0", "1d6 Fire"].some((d) => RESOURCE_DAMAGE.test(d))).toBe(false);
    expect(effectFor(customKey("st"), { ...ctx, resources: [{ ...stance, effect: {} }] })).toBeNull();
    // a short rest keeps only long-lasting effects (the rest dialog's filter); a long rest ends them all
    expect(on.longLasting).toBeFalsy();
    expect(longRest({ ...EMPTY_COMBAT, effects: ["custom:st"] }, [], 1, "2024").effects).toEqual([]);
  });

  it("changing one keeps what was spent; removing one forgets that and its effect", () => {
    const a = resource("a", { name: "Test A" });
    const state = { ...EMPTY_COMBAT, uses: { "custom:a": 1, Lucky: 1 }, effects: ["custom:a", "Bless"], resources: [a, resource("b")] };
    const renamed = saveResource(state, { ...a, name: "Test A2" });
    expect([renamed.resources!.map((r) => r.name), renamed.uses]).toEqual([["Test A2", "b"], state.uses]);
    expect(saveResource(EMPTY_COMBAT, a).resources).toEqual([a]);
    const removed = removeResource(state, "a");
    expect([removed.resources!.map((r) => r.id), removed.uses, removed.effects]).toEqual([["b"], { Lucky: 1 }, ["Bless"]]);
  });
});

// a homebrew spell's mechanics as the server writes them: setters of their own, ";" between terms
const mechanics = (setters: Record<string, string>) => spellMechanicsOf(Object.fromEntries(Object.entries(setters).map(([k, v]) => [`starlights-spell-${k}`, v])));
const spark = {
  name: "Test Spark",
  level: 0,
  description: "<p>A mote of light.</p>",
  mechanics: mechanics({ roll: "ranged-attack", damage: "1d10 fire", "cantrip-scaling": "5:2d10; 11:3d10; 17:4d10" }),
};
const salve = { name: "Test Salve", level: 1, description: "<p>A warm touch.</p>", mechanics: mechanics({ roll: "none", healing: "2d8", modifier: "true", "slot-scaling": "1d8" }) };
// its text also reads as damage (8d6 fire, 2d6 cold, +1d6 a slot level): only the mechanics count
const flare = {
  name: "Test Flare",
  level: 3,
  description:
    "<p>Each creature in the area must make a Dexterity saving throw, taking 8d6 fire damage on a failed save, or half as much damage on a successful one. Creatures in the centre also take 2d6 cold damage.</p><p><strong>At Higher Levels.</strong> The damage increases by 1d6 for each slot level above 3rd.</p>",
  mechanics: mechanics({ roll: "save", save: "Constitution", "save-success": "half", damage: "8d6 fire", "slot-scaling": "1d6" }),
};

describe("homebrew spells that state their mechanics", () => {
  it("reads the setters, and nothing from a spell without a known roll", () => {
    expect(flare.mechanics).toEqual({ roll: "save", saveAbility: "Constitution", halfOnSave: true, damage: [{ dice: [{ count: 8, sides: 6 }], bonus: 0, type: "fire" }], healing: null, addsModifier: false, cantripTiers: [], slotDice: [{ count: 1, sides: 6 }] });
    expect(mechanics({ roll: "melee-attack", save: "Strength", "save-success": "half", damage: "1d6 cold; 1d4 fire" })).toMatchObject({ saveAbility: null, halfOnSave: false, damage: [{ type: "cold" }, { type: "fire" }] });
    expect(mechanics({ damage: "1d6 fire" })).toBeNull();
    expect(mechanics({ roll: "touch", damage: "1d6 fire" })).toBeNull();
    expect(spellMechanicsOf(undefined)).toBeNull();
  });

  it("a cantrip rolls the tier the character has reached", () => {
    // 1d10 to level 4, 2d10 from 5, 3d10 from 11, 4d10 from 17
    expect([1, 4, 5, 10, 11, 16, 17, 20].map((lv) => formatRoll(spellEffect(spark, 0, lv, 3).damage[0]))).toEqual(["1d10 fire", "1d10 fire", "2d10 fire", "2d10 fire", "3d10 fire", "3d10 fire", "4d10 fire", "4d10 fire"]);
    const e = spellEffect(spark, 0, 11, 3);
    expect([e.attack, e.save, e.beams, e.from]).toEqual(["ranged", null, 1, "mechanics"]);
  });

  it("healing adds the modifier once and its dice for each slot level above", () => {
    // 2d8 at 1st; at 3rd, 2 slot levels above: 2d8 + 2 × 1d8 = 4d8, +3 for the modifier
    expect(formatRoll(spellEffect(salve, 1, 1, 3).healing!, false)).toBe("2d8+3");
    const at3 = spellEffect(salve, 3, 5, 3);
    expect(formatRoll(at3.healing!, false)).toBe("4d8+3");
    expect([at3.damage, at3.upcastHealing, at3.upcastDice]).toEqual([[], [{ count: 2, sides: 8 }], []]);
  });

  it("never reads the text as well: no second damage, no upcast twice", () => {
    // read from the text alone this would be 10d6 fire at 5th (and the cold damage); the mechanics give 8d6 + 2 × 1d6 = 10d6 fire, nothing else
    const at5 = spellEffect(flare, 5, 9, 3);
    expect(at5.damage.map((r) => formatRoll(r))).toEqual(["10d6 fire"]);
    expect([at5.save, at5.halfOnSave, at5.attack, at5.from]).toEqual(["Constitution", true, null, "mechanics"]);
    // without mechanics the same spell is read from its text, as before
    const text = spellEffect({ ...flare, mechanics: null }, 5, 9, 3);
    expect([text.from, text.save, text.damage.map((r) => formatRoll(r))]).toEqual(["text", "Dexterity", ["10d6 fire", "2d6 cold"]]);
  });

  it("a feature's damage bonus is added once, to the first damage roll", () => {
    const e = spellEffect(spark, 0, 5, 3, { damageBonus: 3, damageBonusFrom: "Test Blast Boost" });
    expect(formatRoll(e.damage[0])).toBe("2d10+3 fire");
  });

  it("writes down how the dice and the bonus came about, and recording changes nothing", () => {
    const trace = new TraceRecorder();
    expect(spellEffect(spark, 0, 11, 3, { damageBonus: 3, damageBonusFrom: "Test Blast Boost", trace })).toEqual(spellEffect(spark, 0, 11, 3, { damageBonus: 3, damageBonusFrom: "Test Blast Boost" }));
    const dice = trace.get(spellTraceKey("Test Spark", 0, "dice"))!;
    expect(dice.steps!.map((s) => [s.value, s.result])).toEqual([[1, 1], [2, 3]]);
    expect(dice.final).toBe(3);
    const bonus = trace.get(spellTraceKey("Test Spark", 0, "bonus"))!;
    expect(bonus.steps!.map((s) => [s.value, s.result])).toEqual([[0, 0], [3, 3]]);
    expect(bonus.notes).toEqual(["Plus the dice, 3d10 fire."]);

    const healing = new TraceRecorder();
    spellEffect(salve, 3, 5, 3, { trace: healing });
    expect(healing.get("spell:test-salve:3:dice")!.steps!.map((s) => s.result)).toEqual([2, 4]);
    expect(healing.get("spell:test-salve:3:bonus")!.steps!.map((s) => s.result)).toEqual([0, 3]);
    expect(healing.get("spell:test-salve:3:dice")!.label).toBe("Test Salve healing dice at 3rd level");
  });

  it("a spell read from its text writes down where its dice came from too", () => {
    const trace = new TraceRecorder();
    spellEffect({ ...burst, name: "Test Burst" }, 5, 9, 3, { trace });
    // 8d6 from the text, +2d6 for 2 slot levels above 3rd
    expect(trace.get("spell:test-burst:5:dice")!.steps!.map((s) => [s.value, s.result])).toEqual([[8, 8], [2, 10]]);
  });
});

describe("magic items", () => {
  // item texts below follow the books' wording patterns; they are written for these tests
  it("reads a switch-on power, target-dependent damage, always-on damage and critical-only damage", () => {
    const [ablaze] = itemRiders("<p>While the blade is ablaze, it deals an extra 2d6 fire damage to any target it hits.</p>");
    expect([ablaze.label, formatRoll(ablaze.roll), ablaze.always]).toEqual(["While the blade is ablaze", "2d6 fire", false]);
    const [undead] = itemRiders("<p>When you hit a fiend or an undead with it, that creature takes an extra 2d10 radiant damage.</p>");
    expect([undead.label, formatRoll(undead.roll)]).toEqual(["Against fiend or undead", "2d10 radiant"]);
    const [cold] = itemRiders("<p>When you hit with an attack using this sword, the target takes an extra 1d6 cold damage.</p>");
    expect(cold.always).toBe(true);
    const [slayer] = itemRiders("<p>When you hit a dragon with this weapon, it takes an extra 3d6 damage of the weapon's type.</p>", "slashing");
    expect(formatRoll(slayer.roll)).toBe("3d6 slashing");
    const [vicious] = itemRiders("<p>When you roll a 20 on your attack roll, your critical hit deals an extra 2d6 damage of the weapon's type.</p>", "piercing");
    expect(vicious.critOnly).toBe(true);
  });

  it("reads what a potion heals", () => {
    expect(formatRoll(itemHealing("<p>You regain 2d4 + 2 hit points when you drink this potion.</p>")!, false)).toBe("2d4+2");
    expect(itemHealing("<p>A pleasant smell.</p>")).toBeNull();
  });
});

describe("active effects", () => {
  const ctx = (edition: "2014" | "2024", scores: Record<string, number> = {}) => ({ edition, mod: (a: string) => scores[a] ?? 0, proficiencyBonus: 3, rageDamage: 2 });
  const fx = (keys: string[], edition: "2014" | "2024" = "2024", scores: Record<string, number> = { DEX: 3, INT: 4 }) => keys.map((k) => effectFor(k, ctx(edition, scores))!);
  const unarmored = { total: 13, base: 13, armorKind: null, shield: false }; // 10 + Dex 3
  const chain = { total: 16, base: 16, armorKind: "Heavy", shield: false };
  const leatherShield = { total: 16, base: 11, armorKind: "Light", shield: true }; // 11 + Dex 3 + shield 2

  it("Shield adds 5; Mage Armor makes the base 13 + Dex only without armor", () => {
    expect(effectiveArmorClass(unarmored, fx(["Shield"])).total).toBe(18);
    expect(effectiveArmorClass(unarmored, fx(["Mage Armor"])).total).toBe(16);
    expect(effectiveArmorClass(chain, fx(["Mage Armor"])).total).toBe(16);
    expect(effectiveArmorClass(unarmored, fx(["Mage Armor", "Shield"])).total).toBe(21);
  });

  it("Bladesong adds Intelligence (at least 1) only in light or no armor and without a shield", () => {
    expect(effectiveArmorClass(unarmored, fx(["Bladesong"])).total).toBe(17);
    expect(effectiveArmorClass(leatherShield, fx(["Bladesong"])).total).toBe(16);
    expect(effectiveArmorClass(unarmored, fx(["Bladesong"], "2024", { DEX: 3, INT: -1 })).total).toBe(14);
    expect(effectiveArmorClass(chain, fx(["Bladesong"])).total).toBe(16);
  });

  it("Barkskin sets a floor by edition; Haste and Slow change AC and speed", () => {
    expect(effectiveArmorClass(unarmored, fx(["Barkskin"], "2014")).total).toBe(16);
    expect(effectiveArmorClass(unarmored, fx(["Barkskin"], "2024")).total).toBe(17);
    expect(effectiveArmorClass({ ...chain, total: 19 }, fx(["Barkskin"])).total).toBe(19);
    expect(effectiveArmorClass(chain, fx(["Haste"])).total).toBe(18);
    expect(effectiveSpeed(30, fx(["Haste"]))).toBe(60);
    expect(effectiveSpeed(30, fx(["Slow"]))).toBe(15);
    expect(effectiveSpeed(30, fx(["Bladesong", "Longstrider"]))).toBe(50);
  });

  it("Bless raises the chance to hit by its die; Aid by slot level", () => {
    const plain = hitChanceWithDie(5, 15, "normal", null).hit;
    const blessed = hitChanceWithDie(5, 15, "normal", { sides: 4, sign: 1 }).hit;
    expect(plain).toBeCloseTo(0.55);
    expect(blessed).toBeCloseTo(0.55 + 2.5 * 0.05);
    expect(effectFor("Aid@2", ctx("2024"))!.maxHpBonus).toBe(5);
    expect(effectFor("Aid@4", ctx("2024"))!.maxHpBonus).toBe(15);
    expect(effectFor("Fireball", ctx("2024"))).toBeNull();
  });
});

describe("pools whose sheet text names no rest (Phase 1, G3)", () => {
  it("reads the rest from the feature's full description", () => {
    expect(restOfRegain("When you expend a Focus Point, it is unavailable until you finish a Short or Long Rest, at the end of which you regain all your expended points.")).toBe("short");
    expect(restOfRegain("When you spend a ki point, it is unavailable until you finish a short or long rest, at the end of which you draw all of your expended ki back into yourself.")).toBe("short");
    expect(restOfRegain("You regain all of your expended superiority dice when you finish a short or long rest.")).toBe("short");
    expect(restOfRegain("You regain all spent sorcery points when you finish a long rest. Any spell slot you create with this feature vanishes when you finish a long rest.")).toBe("long");
    expect(restOfRegain("You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest.")).toBe("long");
    expect(restOfRegain("You learn maneuvers that are fueled by special dice.")).toBeUndefined();
  });

  it("a Focus Point or superiority die pool comes back on a short rest though its sheet text says nothing", () => {
    expect(poolFromText([{ text: "You have 5 Focus Points.", regain: "short" }], "Focus Point")).toEqual({ max: 5, recharge: "short" });
    expect(poolFromText([{ text: "You have 4 superiority dice which are d8s.", regain: "short" }], "Superiority Die")).toEqual({ max: 4, recharge: "short" });
    // Sorcery Points stay a long rest's
    expect(poolFromText([{ text: "You have 6 Sorcery Points.", regain: "long" }], "Sorcery Point")).toEqual({ max: 6, recharge: "long" });
    // without a description the short text decides, as before
    expect(poolFromText([{ text: "You have 5 Focus Points." }], "Focus Point")).toEqual({ max: 5, recharge: "long" });
  });

  it("a short rest brings the pool back in the Battle view", () => {
    const focus = [{ title: "Focus Points", usage: "5/Short Rest" }];
    expect(shortRest({ ...EMPTY_COMBAT, uses: { "Focus Points": 3 } }, focus, 0, 0).uses).toEqual({});
  });
});


describe("concentration saves rolled here", () => {
  const seq = (...rolls: number[]) => () => (rolls.shift()! - 1) / 20;
  it("rolls one d20, or two and keeps the better or the worse", () => {
    expect(rollSave(3, "normal", seq(9, 20))).toEqual({ dice: [9], d20: 9, total: 12 });
    expect(rollSave(3, "advantage", seq(4, 15))).toEqual({ dice: [4, 15], d20: 15, total: 18 });
    expect(rollSave(-1, "disadvantage", seq(4, 15))).toEqual({ dice: [4, 15], d20: 4, total: 3 });
  });
  it("War Caster and Eldritch Mind give advantage; a feature that only mentions them doesn't", () => {
    expect(concentrationAdvantage([{ title: "Alert" }, { title: "War Caster" }])).toBe("War Caster");
    expect(concentrationAdvantage([{ title: "Eldritch Mind" }])).toBe("Eldritch Mind");
    expect(concentrationAdvantage([{ title: "War Caster's Focus" }, { title: "Resilient (Constitution)" }])).toBeNull();
  });
});
