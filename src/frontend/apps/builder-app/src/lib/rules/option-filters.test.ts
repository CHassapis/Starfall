import { describe, expect, it } from "vitest";
import type { SpellOptionDataModel } from "@starlights/api-client";
import { castingKind, facetValues, filterOptions, notMet, pickerOptions, requirementHint, SPELL_FACETS, spellDetails, spellFacets, spellHint, spellKind, toggleFacet, unavailableCount, rulesOf, sourceFacets, SOURCE_FACETS } from "./option-filters";

const fireball: SpellOptionDataModel = { level: 3, school: "Evocation", castingTime: "1 action", range: "150 feet", duration: "Instantaneous", components: "V, S, M", lists: ["Wizard", "Sorcerer", "Damaging Spell", "Spell Saving Throw", "UA Wizard"] };
const shield: SpellOptionDataModel = { level: 1, school: "Abjuration", castingTime: "1 reaction", range: "Self", duration: "1 round" };
const detect: SpellOptionDataModel = { level: 1, school: "Divination", castingTime: "1 action", concentration: true, ritual: true };
const light: SpellOptionDataModel = { level: 0, school: "Evocation", castingTime: "1 action" };

const option = (name: string, spell: SpellOptionDataModel, disabled = false) => ({ name, hint: spellHint(spell), disabled, facets: spellFacets(spell) });
const options = [option("Fireball", fireball), option("Shield", shield), option("Detect Magic", detect), option("Light", light, true)];

describe("spell facts", () => {
  it("names the level and school", () => {
    expect(spellKind(fireball)).toBe("3rd-level evocation");
    expect(spellKind(light)).toBe("Evocation cantrip");
    expect(spellHint(detect)).toBe("1st · Divination · Concentration · Ritual");
  });

  it("sorts casting times into action, bonus action, reaction or longer", () => {
    expect(castingKind("1 action")).toBe("Action");
    expect(castingKind("1 bonus action")).toBe("Bonus action");
    expect(castingKind("1 reaction, which you take when you are hit")).toBe("Reaction");
    expect(castingKind("10 minutes")).toBe("Longer");
    expect(castingKind(null)).toBeNull();
  });

  it("lists the figures it has", () => {
    expect(spellDetails(fireball).map((d) => d.label)).toEqual(["Casting time", "Range", "Duration", "Components", "Spell lists"]);
    expect(spellDetails(fireball).at(-1)?.value).toBe("Sorcerer, Wizard");
    expect(spellDetails(shield).map((d) => d.label)).toEqual(["Casting time", "Range", "Duration"]);
  });
});

describe("filtering a list", () => {
  it("keeps options with a ticked value of every group", () => {
    expect(filterOptions(options, "", { level: ["1st"] }).map((o) => o.name)).toEqual(["Shield", "Detect Magic"]);
    expect(filterOptions(options, "", { level: ["1st", "3rd"], school: ["Evocation"] }).map((o) => o.name)).toEqual(["Fireball"]);
    expect(filterOptions(options, "", { tags: ["Ritual"] }).map((o) => o.name)).toEqual(["Detect Magic"]);
    expect(filterOptions(options, "", { level: [] })).toHaveLength(4);
  });

  it("searches names and hints, and can leave out what can't be taken yet", () => {
    expect(filterOptions(options, "abjur", {}).map((o) => o.name)).toEqual(["Shield"]);
    expect(filterOptions(options, "", {}, true).map((o) => o.name)).not.toContain("Light");
  });

  // character legality: a picker lists what can be taken now; "Show all options" adds the rest, still disabled
  describe("a choice's picker", () => {
    const invocations = [
      { id: "agonizing", name: "Agonizing Blast" },
      { id: "thirsting", name: "Thirsting Blade", disabled: true, needs: "Pact of the Blade, level 5" },
      { id: "lifedrinker", name: "Lifedrinker", disabled: true, needs: "level 12" },
      { id: "mask", name: "Mask of Many Faces" },
    ];

    it("shows only the options the character can take by default", () => {
      expect(pickerOptions(invocations, "", {}, false).map((o) => o.id)).toEqual(["agonizing", "mask"]);
      expect(unavailableCount(invocations)).toBe(2);
    });

    it("shows every option when asked, the unavailable ones still disabled", () => {
      const all = pickerOptions(invocations, "", {}, true);
      expect(all.map((o) => o.id)).toEqual(["agonizing", "thirsting", "lifedrinker", "mask"]);
      expect(all.filter((o) => o.disabled).map((o) => o.id)).toEqual(["thirsting", "lifedrinker"]);
    });

    it("keeps an older pick that is no longer available in view, first, and does not count it", () => {
      expect(pickerOptions(invocations, "", {}, false, "lifedrinker").map((o) => o.id)).toEqual(["lifedrinker", "agonizing", "mask"]);
      expect(unavailableCount(invocations, "lifedrinker")).toBe(1);
      // the search still applies to it
      expect(pickerOptions(invocations, "mask", {}, false, "lifedrinker").map((o) => o.id)).toEqual(["mask"]);
    });
  });

  // the server tells three apart: met, not met, and what only the DM can tell
  it("hides what is not met, and lists what only the DM can tell with the question", () => {
    const met = { eligible: true, prerequisite: "Strength 13" };
    const unmet = { eligible: false, prerequisite: "Level 8+, Planescape Campaign", askDm: null };
    const unknown = { eligible: false, prerequisite: "Level 4+, Planescape Campaign", askDm: "Planescape Campaign" };
    expect([met, unmet, unknown, {}].map(notMet)).toEqual([false, true, false, false]);
    expect([met, unmet, unknown, {}, { eligible: false }].map(requirementHint)).toEqual([
      "Strength 13",
      "Needs Level 8+, Planescape Campaign",
      "Ask your DM: Planescape Campaign",
      null,
      "Needs something you don't have yet",
    ]);
  });

  it("offers chips only for groups that tell the options apart, in their own order", () => {
    const level = SPELL_FACETS.find((f) => f.key === "level")!;
    const tags = SPELL_FACETS.find((f) => f.key === "tags")!;
    expect(facetValues(options, level)).toEqual(["Cantrip", "1st", "3rd"]);
    expect(facetValues(options, tags)).toEqual(["Concentration", "Ritual"]);
    expect(facetValues([options[0], options[1]], tags)).toEqual([]);
    expect(facetValues([options[1], options[2]], level)).toEqual([]);
    expect(facetValues([{ name: "Skill" }], level)).toEqual([]);
  });

  it("toggles a chip on and off", () => {
    const on = toggleFacet({}, "level", "1st");
    expect(on).toEqual({ level: ["1st"] });
    expect(toggleFacet(on, "level", "1st")).toEqual({ level: [] });
  });
});

describe("rules and book filters", () => {
  it("reads the rules from the book's name", () => {
    expect(rulesOf("Player's Handbook (2024)")).toBe("2024");
    expect(rulesOf("Monster Manual (2025)")).toBe("2024");
    expect(rulesOf("Player's Handbook")).toBe("2014");
    expect(rulesOf("Tasha's Cauldron of Everything")).toBe("2014");
    // the server knows the later books by their release: its answer goes before the name
    expect(sourceFacets("Eberron: Forge of the Artificer", "2024")).toEqual({ rules: ["2024"], source: ["Eberron: Forge of the Artificer"] });
    expect(rulesOf(null)).toBe("2014");
    // Unearthed Arcana for the 2024 rules names its books so
    expect(rulesOf("Unearthed Arcana 2026: Villainous Options (2024 rules)")).toBe("2024");
    expect(rulesOf("Unearthed Arcana 2025: Subclasses Update (2024 Rules)")).toBe("2024");
    // a year outside parentheses is when it came out, not its rules
    expect(rulesOf("Unearthed Arcana 2026: Something")).toBe("2014");
    expect(rulesOf("Something (2024 rulings)")).toBe("2014");
  });

  it("gives an option its rules and book as filter values", () => {
    expect(sourceFacets("Player's Handbook (2024)")).toEqual({ rules: ["2024"], source: ["Player's Handbook (2024)"] });
    expect(sourceFacets(null)).toEqual({});
  });

  it("shows the groups only when they tell options apart", () => {
    const opts = [{ name: "A", facets: sourceFacets("Player's Handbook") }, { name: "B", facets: sourceFacets("Player's Handbook (2024)") }];
    expect(facetValues(opts, SOURCE_FACETS[0])).toEqual(["2024", "2014"]);
    expect(facetValues([opts[0]], SOURCE_FACETS[1])).toEqual([]);
  });
});

