/**
 * Damage against a creature's resistance, immunity or vulnerability (Player's Handbook, both editions): immunity
 * takes it all, resistance halves it (rounded down), vulnerability doubles it, and both resistance and vulnerability
 * leave it as it is. On the encounter page the DM confirms how damage applies to a party member: the mode starts from
 * what the character's sheet says about the damage type (the server's defenses) and the DM can change it (Rage,
 * Stoneskin and other effects in play are named on the page, not worked out).
 */
export const DAMAGE_TYPES = ["Acid", "Bludgeoning", "Cold", "Fire", "Force", "Lightning", "Necrotic", "Piercing", "Poison", "Psychic", "Radiant", "Slashing", "Thunder"] as const;

export type DefenseMode = "full" | "half" | "double" | "none";

export const DEFENSE_MODES: { mode: DefenseMode; label: string }[] = [
  { mode: "full", label: "Full" },
  { mode: "half", label: "Half (resistant)" },
  { mode: "double", label: "Double (vulnerable)" },
  { mode: "none", label: "None (immune)" },
];

export interface Defenses {
  resistances: string[];
  immunities: string[];
  vulnerabilities: string[];
}

/** In words, as a sheet lists them: "Resists Cold, Fire", "Immune to Poison". */
export function defenseWords(defenses: Defenses): string[] {
  const words: [string, string[]][] = [
    ["Resists", defenses.resistances],
    ["Immune to", defenses.immunities],
    ["Vulnerable to", defenses.vulnerabilities],
  ];
  return words.filter(([, types]) => types.length > 0).map(([word, types]) => `${word} ${types.join(", ")}`);
}

const has = (list: string[], type: string) => list.some((d) => d.toLowerCase() === type.toLowerCase() || d.toLowerCase().startsWith(`${type.toLowerCase()} `));

/** How a damage type applies to a creature with these defenses; "full" when the type is not given. */
export function defenseFor(type: string | null | undefined, defenses: Defenses | null | undefined): DefenseMode {
  if (!type || !defenses) return "full";
  if (has(defenses.immunities, type)) return "none";
  const resistant = has(defenses.resistances, type);
  const vulnerable = has(defenses.vulnerabilities, type);
  return resistant && !vulnerable ? "half" : vulnerable && !resistant ? "double" : "full";
}

/** The damage after the mode. */
export function applyDefense(amount: number, mode: DefenseMode): number {
  switch (mode) {
    case "none":
      return 0;
    case "half":
      return Math.floor(amount / 2);
    case "double":
      return amount * 2;
    default:
      return amount;
  }
}
