/** An item's type line and price as words. */
import { stripTags } from "./tags.ts";
import type { LoreEntry } from "./types.ts";
import { joinWords, titleCase } from "./words.ts";

/** A price in copper pieces as coins: 1500 → "15 gp". */
export function valueText(cp: unknown): string {
  const n = Number(cp);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n % 100 === 0) return `${(n / 100).toLocaleString("en-US")} gp`;
  if (n % 10 === 0) return `${(n / 10).toLocaleString("en-US")} sp`;
  return `${n.toLocaleString("en-US")} cp`;
}

/** The data's words for items that are magic without a rarity, or whose rarity the book does not give. */
const RARITY_WORDS: Record<string, string> = { none: "", unknown: "", "unknown (magic)": "magic", varies: "rarity varies" };

/** "Wondrous Item (Tattoo), rare, major tier (requires attunement by a wizard)". */
export function itemSubtitle(e: LoreEntry): string {
  const type = String(e._type ?? "");
  const weapon = e.weaponCategory ? titleCase(String(e.weaponCategory)) : "";
  const isWeapon = /weapon/i.test(type);
  const kinds = [
    ...(e.wondrous ? [`Wondrous Item${e.tattoo ? " (Tattoo)" : ""}`] : []),
    ...(e.staff && !/staff/i.test(type) ? ["Staff"] : []),
    ...(type && !(e.wondrous && type === "Wondrous Item") && !(e.poison && type === "Poison") ? [weapon && isWeapon ? `${weapon} ${type}` : type] : []),
    ...(weapon && !isWeapon ? [`${weapon} Weapon`] : []),
    ...(e.firearm ? ["Firearm"] : []),
    ...(e.age ? [titleCase(String(e.age))] : []),
    ...(e.poison ? [`Poison${Array.isArray(e.poisonTypes) ? ` (${joinWords((e.poisonTypes as unknown[]).map((p) => titleCase(String(p))), "or")})` : ""}`] : []),
  ];
  const rarity = typeof e.rarity === "string" ? (RARITY_WORDS[e.rarity] ?? e.rarity) : "";
  // "by a wizard" is part of the sentence; "optional" stands in its place
  const by = typeof e.reqAttune === "string" ? stripTags(e.reqAttune) : "";
  const attune = by === "optional" ? " (attunement optional)" : e.reqAttune ? ` (requires attunement${by ? ` ${by}` : ""})` : "";
  return [...kinds, rarity, e.tier ? `${String(e.tier)} tier` : ""].filter(Boolean).join(", ") + attune;
}
