import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { LoreEntry, LoreMeta } from "@/lib/lore/types";
import { EntryView } from "./entry-view";

const meta: LoreMeta = {
  version: "test",
  built: "",
  imageBase: "",
  sources: {
    MM: { abbr: "MM", name: "Monster Manual", short: "MM", date: null, edition: "2014", group: "core", kind: "book" },
  },
  tagDefaults: {},
  categories: {},
  redirects: {},
};

const entry: LoreEntry = {
  name: "Test Dragon",
  source: "MM",
  page: 10,
  size: ["L"],
  type: "dragon",
  alignment: ["N"],
  ac: [16],
  hp: { average: 100, formula: "10d10 + 40" },
  speed: { walk: 30 },
  str: 18,
  dex: 14,
  con: 18,
  int: 12,
  wis: 14,
  cha: 16,
  passive: 12,
  languages: ["Common"],
  cr: "5",
  environment: ["mountain"],
  _versionOf: { name: "Older Dragon", source: "MM" },
  trait: [{ name: "Keen Sight", entries: ["The dragon sees well."] }],
  _fluff: { entries: ["A long history of lore."] },
};

function html(printStatBlockOnly: boolean) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <EntryView meta={meta} category="bestiary" entry={entry} printStatBlockOnly={printStatBlockOnly} />
    </MemoryRouter>,
  );
}

describe("Bestiary entry printing", () => {
  it("keeps the creature heading and stat block while hiding supplementary content in print-only mode", () => {
    const output = html(true);

    expect(output).toContain("<h2");
    expect(output).toContain("Test Dragon");
    expect(output).toContain("Monster Manual, p. 10");
    expect(output).toContain("AC</span> 16");
    expect(output).toContain("Keen Sight");
    expect(output).toMatch(/<p class="[^"]*print:hidden[^"]*">A version of /);
    expect(output).toContain("Older Dragon");
    expect(output).toMatch(/<p class="[^"]*print:hidden[^"]*">Found in: mountain<\/p>/);
    expect(output).toMatch(/<section class="[^"]*print:hidden[^"]*">\s*<h3[^>]*>Lore<\/h3>/);
  });

  it("leaves all entry content printable when stat-block-only mode is off", () => {
    const output = html(false);

    expect(output).toContain("Found in: mountain");
    expect(output).toContain("A long history of lore.");
    expect(output).not.toContain("print:hidden");
  });
});

/** What a reader sees of an entry's page: the drawn text without its elements. */
const page = (category: string, fields: Record<string, unknown>, more: Partial<LoreMeta> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <EntryView meta={{ ...meta, ...more }} category={category} entry={{ name: "Test", source: "TST", ...fields } as LoreEntry} />
    </MemoryRouter>,
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

describe("the pages of the other categories", () => {
  it("shows an item's numbers, and the rules of its type and properties", () => {
    const out = page(
      "items",
      {
        _type: "Ranged Weapon", type: "R", weaponCategory: "martial", dmg1: "1d10", dmgType: "P", range: "80/320", ammoType: "test bolt|tst", property: ["RLD"], _props: ["Reload (6 shots)"],
        _rules: ["property RLD|TST", "type gone"], bonusWeapon: "+1", weight: 3, value: 7500, entries: ["It shoots."], _specific: ["Fine Test"], rarity: "rare", lootTables: ["Test Table|TST"],
      },
      { itemRules: { "property RLD|TST": [{ type: "entries", name: "Reload", entries: ["Load it again."] }] } },
    );
    for (const part of ["Martial Ranged Weapon, rare", "1d10 piercing", "80/320 ft.", "Test Bolt", "+1 to attack and damage", "Reload (6 shots)", "3 lb.", "75 gp", "It shoots.", "Made from Fine Test", "Reload. Load it again.", "Found on: Test Table"]) expect(out).toContain(part);
    expect(page("items", { _type: "Spellcasting Focus", scfType: "druid" })).toContain("For a Druid");
    expect(page("items", { _type: "Heavy Armor", type: "HA", ac: 18, strength: "15", stealth: true })).toMatch(/Armor class 18 Strength 15 \(or 10 ft\. less speed\) Stealth Disadvantage/);
    expect(page("items", { _type: "Medium Armor", type: "MA", ac: 14 })).toContain("14 + Dex (max 2)");
  });

  it("shows a trap's parts, in the order of its rules", () => {
    expect(page("traps", { trapHazType: "MECH", trigger: ["Someone steps on it."], entries: ["A plate."], effect: ["It snaps."], countermeasures: ["Do not step on it."] })).toMatch(/Trigger\. Someone steps on it\. A plate\. Effect\. It snaps\. Countermeasures\. Do not step on it\./);
    expect(page("traps", { trapHazType: "CMPX", entries: ["A room."], trigger: ["A door."], initiative: 3, eActive: ["Blades."], eDynamic: ["Faster."], eConstant: ["Noise."] })).toMatch(
      /A room\. Trigger\. A door\. Initiative\. The trap acts on initiative count 20 and initiative count 10\. Active Elements\. Blades\. Dynamic Elements\. Faster\. Constant Elements\. Noise\./,
    );
    expect(page("traps", { trapHazType: "HAUNT", hauntBonus: 3, entries: ["A chill."] })).toContain("Detection. Noticed with a passive Wisdom (Perception) score of 13 or higher.");
  });

  it("shows a recipe with its amounts filled in", () => {
    const out = page("recipes", {
      type: "Elf", makes: "1 pan", serves: { min: 4, max: 6 }, diet: "C", allergenGroups: ["tree nuts"],
      ingredients: [{ type: "ingredient", entry: "{=amount1/v} cup flour", amount1: 0.5 }, { type: "entries", name: "Topping", entries: [{ type: "ingredient", entry: "{=amount1} eggs", amount1: 2 }] }],
      equipment: ["A pan"], instructions: ["Mix.", "Bake."], noteCook: ["Eat it warm."],
    });
    expect(out).toMatch(/Makes 1 pan Serves 4 to 6 Diet Vegetarian Allergens Tree Nuts/);
    expect(out).toMatch(/Ingredients ½ cup flour Topping 2 eggs Special Equipment A pan Instructions Mix\. Bake\. Cook's Notes Eat it warm\./);
  });

  it("shows a vehicle's parts with their own numbers", () => {
    const ship = page("vehicles", {
      vehicleType: "SHIP", size: "G", terrain: ["sea"], pace: 4, capCrew: 30, capPassenger: 20, capCargo: 100, hull: { ac: 15, hp: 500, dt: 20 },
      control: [{ name: "Helm", ac: 18, hp: 50, entries: ["Steer."] }], weapon: [{ name: "Ballista", count: 4, ac: 15, hp: 50, crew: 3, entries: ["Shoot."] }],
    });
    for (const part of ["Armor class 15", "Hit points 500 (damage threshold 20)", "Speed 40 ft.", "4 miles per hour (96 miles per day)", "100 tons", "Control: Helm AC 18 HP 50 Steer.", "Weapon: Ballista (4) AC 15 HP 50 each Crew 3 each Shoot."]) expect(ship).toContain(part);
    // a war machine is harder to hit when it can dodge, never when it stands still
    expect(page("vehicles", { vehicleType: "INFWAR", size: "L", dex: 14, str: 18, con: 15, int: 1, wis: 1, cha: 1, speed: 100, hp: { hp: 30, dt: 5, mt: 10 }, capCreature: 1, capCargo: 200 })).toMatch(/Armor class 21 \(19 while motionless\) Hit points 30 \(damage threshold 5, mishap threshold 10\) Speed 100 ft\. Travel pace 10 miles per hour/);
    expect(page("vehicles", { vehicleType: "OBJECT", size: ["H"], ac: 15, hp: 100 })).toContain("Armor class 15 Hit points 100");
  });

  it("shows psionic modes, gods, species and class options with their facts", () => {
    expect(page("psionics", { type: "D", order: "Tester", focus: "You are calm.", modes: [{ name: "Push", cost: { min: 1, max: 2 }, entries: ["It moves."], submodes: [{ name: "Gently", cost: { min: 1, max: 1 }, entries: ["Slowly."] }] }] })).toMatch(
      /Tester Discipline .*Psychic Focus\. You are calm\. Push \(1–2 psi\)\. It moves\. Gently \(1 psi\)\. Slowly\./,
    );
    expect(page("deities", { pantheon: "Testing", alignment: ["L", "G"], domains: ["Light", "Life"], altNames: ["The Tester"] })).toMatch(/Pantheon Testing Alignment lawful good Domains Light, Life Also known as The Tester/);
    const species = page("species", { size: ["S", "M"], speed: 30, darkvision: 60, creatureTypes: ["construct"], heightAndWeight: { baseHeight: 56, baseWeight: 110, heightMod: "2d10", weightMod: "2d4" }, entries: ["Folk."] });
    expect(species).toMatch(/Size Small or Medium Speed 30 ft\. Creature type Construct Darkvision 60 ft\. Folk\. Random height and weight .*4'8" 110 lb\. \+ 2d10 × 2d4 lb\./);
    expect(page("optionalfeatures", { _types: ["Metamagic"], prerequisite: [{ level: 5 }], consumes: { name: "Test Point", amount: 2 }, entries: ["You bend it."] })).toMatch(/Metamagic .*Prerequisite: Level 5\+ Cost: 2 Test Points You bend it\./);
    expect(page("feats", { category: "G", ability: [{ choose: { from: ["str", "dex"], amount: 1 } }], entries: ["You are tested."] })).toContain("Ability score increase: Increase your Strength or Dexterity score by 1, to a maximum of 20. You are tested.");
    expect(page("decks", { entries: ["Draw."], _cards: [{ name: "The Test", suit: "Hearts", valueName: "two", entries: ["You win."] }] })).toContain("The Test Two of Hearts ♥ You win.");
  });

  it("shows the notes of a modern stat block, and a creature without scores", () => {
    const modern = { ...meta.sources, TST: { ...meta.sources.MM, edition: "2024" as const } };
    const out = page("bestiary", { size: ["M"], type: "construct", alignment: ["U"], ac: [{ special: "11 plus the spell's level" }], hp: { special: "20" }, speed: { walk: 30 }, dex: 12, initiative: { proficiency: 1 }, cr: "1", action: [{ name: "Slam", entries: ["{@atkr m} {@hit 5}, reach 5 ft. {@h}{@damage 1d6 + summonSpellLevel} damage."] }], actionNote: "{@i Requires a test}" }, { sources: modern });
    for (const part of ["AC 11 plus the spell's level", "Initiative +3 (13)", "CR 1 (XP 200; PB +2)", "Actions ( Requires a test )", "Slam. Melee Attack Roll: +5 , reach 5 ft. Hit: 1d6 + the spell's level damage."]) expect(out).toContain(part);
    expect(page("bestiary", { size: ["T"], type: "beast", str: { special: "It uses its owner's scores." } })).toContain("It uses its owner's scores.");
    expect(page("bestiary", { size: ["T"], type: "beast", summonedBySpell: "Summon Test|TST" })).toContain("Summoned by Summon Test .");
  });
});
