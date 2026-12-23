/** What the 5etools data's short codes stand for, for the pages and the build script. */

export const FEAT_CATEGORIES: Record<string, string> = {
  D: "Dragonmark",
  DG: "Dark Gift",
  EB: "Epic Boon",
  FS: "Fighting Style",
  "FS:P": "Fighting Style Replacement (Paladin)",
  "FS:R": "Fighting Style Replacement (Ranger)",
  G: "General",
  O: "Origin",
};

/** Kinds of character creation options. */
export const OPTION_TYPES: Record<string, string> = {
  CS: "Character Secret",
  DG: "Dark Gift",
  OF: "Optional Feature",
  PTH: "Path",
  "RF:B": "Replacement Feature: Background",
  SG: "Supernatural Gift",
};

export const RULE_TYPES: Record<string, string> = { C: "Core", O: "Optional", P: "Prerelease", V: "Variant", VO: "Variant optional", VV: "Variant variant", U: "Unknown" };

export const LANGUAGE_TYPES: Record<string, string> = { standard: "Standard", exotic: "Exotic", rare: "Rare", secret: "Secret", dead: "Dead" };

export const VEHICLE_TYPES: Record<string, string> = {
  CREATURE: "Creature",
  ELEMENTAL_AIRSHIP: "Elemental airship",
  INFWAR: "Infernal war machine",
  OBJECT: "Object",
  SHIP: "Ship",
  SPELLJAMMER: "Spelljammer ship",
};

/** Kinds of traps and hazards; GEN says nothing about the kind. */
export const TRAP_TYPES: Record<string, string> = {
  CMPX: "Complex Trap",
  ENV: "Environmental Hazard",
  EST: "Eldritch Storm",
  HAUNT: "Haunted Trap",
  HAZ: "Hazard",
  MAG: "Magical Trap",
  MECH: "Mechanical Trap",
  SMPL: "Simple Trap",
  TRP: "Trap",
  WLD: "Wilderness Hazard",
  WTH: "Weather",
};

/** A recipe's diet (5etools' own names, in its js/filter-recipes.js). */
export const DIETS: Record<string, string> = { V: "Vegan", C: "Vegetarian", X: "Omnivore" };

export const DAMAGE_TYPES: Record<string, string> = {
  A: "acid", B: "bludgeoning", C: "cold", F: "fire", O: "force", L: "lightning", N: "necrotic", P: "piercing", I: "poison", Y: "psychic", R: "radiant", S: "slashing", T: "thunder",
};
