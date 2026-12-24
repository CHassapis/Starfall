import type { SpellOptionDataModel } from "@starlights/api-client";
import { ordinal } from "./magic";

/** An option a choice list can filter: what it is called, a line under it, whether it can be taken, its filter values. */
export type FilterableOption = { name: string; hint?: string | null; disabled?: boolean; facets?: Record<string, string[]> };

/** What the server says about an option's own requirements. */
export type OptionRequirements = { prerequisite?: string | null; eligible?: boolean; askDm?: string | null };

/**
 * An option the character does not meet the requirements of: a list hides it until the player asks for all of them.
 * One Starfall cannot tell about (a campaign, an optional rule) is not hidden: it is listed, marked, for the DM to allow.
 */
export const notMet = (o: OptionRequirements) => o.eligible === false && !o.askDm;

/** An option's requirements for the line under its name. */
export function requirementHint(o: OptionRequirements): string | null {
  if (o.askDm) return `Ask your DM: ${o.askDm}`;
  if (o.eligible === false) return `Needs ${o.prerequisite || "something you don't have yet"}`;
  return o.prerequisite || null;
}

/** Something the player takes, or has, on their DM's word. */
export interface DmException {
  elementId: string;
  name: string;
  /** Why the DM is asked, as a sentence. */
  why: string;
  /** What is asked: "anyway" of what the character does not meet, "allow" of what Starfall cannot tell, "held" of what the character already has. */
  ask: "anyway" | "allow" | "held";
}

/** What the DM is asked about an option of a list: nothing (null) when the character may simply take it. */
export function exceptionFor({ elementId, name, prerequisite, eligible, askDm }: { elementId: string; name: string } & OptionRequirements): DmException | null {
  if (askDm) return { elementId, name, ask: "allow", why: `${name} asks for something Starfall cannot check: ${askDm}.` };
  if (eligible === false) return { elementId, name, ask: "anyway", why: `${name} needs ${prerequisite || "something this character doesn't have yet"}.` };
  return null;
}

/** A filter group of a choice list ("Level", "School"), with the order its chips come in when it has one. */
export type Facet = { key: string; label: string; order?: readonly string[] };

/** The chips ticked per filter group, by the group's key. */
export type FacetSelection = Record<string, readonly string[]>;

/**
 * The options left after the search text, the ticked chips and "only what I can take": an option shows when its
 * name or hint has the text, it has one of the ticked values of every group with a tick, and (when asked) it can be
 * taken now.
 */
export function filterOptions<T extends FilterableOption>(options: readonly T[], query: string, selection: FacetSelection, onlyAvailable = false): T[] {
  const q = query.trim().toLowerCase();
  const groups = Object.entries(selection).filter(([, values]) => values.length > 0);
  return options.filter(
    (o) =>
      (!q || o.name.toLowerCase().includes(q) || !!o.hint?.toLowerCase().includes(q)) &&
      (!onlyAvailable || !o.disabled) &&
      groups.every(([key, values]) => o.facets?.[key]?.some((v) => values.includes(v))),
  );
}

/**
 * What a choice's picker lists: by default only what the character can take now (the rest is disabled and the server
 * refuses it); with "Show all options" every option, the unavailable ones still disabled. The current pick stays
 * listed even when it is no longer available, so an older pick that the builder marks can be seen and replaced.
 */
export function pickerOptions<T extends FilterableOption & { id: string }>(
  options: readonly T[],
  query: string,
  selection: FacetSelection,
  showAll: boolean,
  value?: string | null,
): T[] {
  const list = filterOptions(options, query, selection, !showAll);
  const picked = options.find((o) => o.id === value);
  return picked && !list.includes(picked) && filterOptions([picked], query, selection).length ? [picked, ...list] : list;
}

/** How many options "Show all options" would add: the unavailable ones, not counting the current pick. */
export function unavailableCount(options: readonly (FilterableOption & { id: string })[], value?: string | null): number {
  return options.filter((o) => o.disabled && o.id !== value).length;
}

/**
 * The chips a filter group gets: the values its options have, in the group's order (others after it, A to Z). A
 * group is only worth showing when it tells the options apart, so one with fewer than two values gets none, except
 * a tag some options have and others don't (Ritual).
 */
export function facetValues(options: readonly FilterableOption[], facet: Facet): string[] {
  const values = new Set<string>();
  let without = 0;
  for (const o of options) {
    const own = o.facets?.[facet.key] ?? [];
    if (own.length === 0) without++;
    for (const v of own) values.add(v);
  }
  if (values.size === 0 || (values.size === 1 && without === 0)) return [];
  const rank = (v: string) => (facet.order?.includes(v) ? facet.order.indexOf(v) : Number.MAX_SAFE_INTEGER);
  return [...values].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Toggles one chip of a filter group. */
export function toggleFacet(selection: FacetSelection, key: string, value: string): FacetSelection {
  const current = selection[key] ?? [];
  return { ...selection, [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] };
}

// --- spells ---

export const SPELL_LEVELS = ["Cantrip", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"] as const;
export const SPELL_CASTING = ["Action", "Bonus action", "Reaction", "Longer"] as const;

/** The filter groups of a spell list. */
export const SPELL_FACETS: Facet[] = [
  { key: "level", label: "Level", order: SPELL_LEVELS },
  { key: "school", label: "School" },
  { key: "casting", label: "Casting", order: SPELL_CASTING },
  { key: "tags", label: "Tags", order: ["Concentration", "Ritual"] },
];

/** How long a spell takes to cast, as a filter chip: an action, a bonus action, a reaction, or longer (1 minute, 1 hour). */
export function castingKind(castingTime?: string | null): string | null {
  const t = castingTime?.toLowerCase().trim();
  if (!t) return null;
  if (t.includes("bonus")) return "Bonus action";
  if (t.includes("reaction")) return "Reaction";
  if (/\baction\b/.test(t)) return "Action";
  return "Longer";
}

/** A spell option's filter values. */
export function spellFacets(spell: SpellOptionDataModel): Record<string, string[]> {
  const casting = castingKind(spell.castingTime);
  return {
    level: [ordinal(spell.level)],
    school: spell.school ? [spell.school] : [],
    casting: casting ? [casting] : [],
    tags: [spell.concentration && "Concentration", spell.ritual && "Ritual"].filter((t): t is string => !!t),
  };
}

/** "3rd-level evocation", "Evocation cantrip". */
export function spellKind(spell: SpellOptionDataModel): string {
  const school = spell.school ?? "";
  if (spell.level === 0) return school ? `${school} cantrip` : "Cantrip";
  return `${ordinal(spell.level)}-level ${school.toLowerCase()}`.trim();
}

/** The short line under a spell in a list: "1st · Evocation · Concentration · Ritual". */
export function spellHint(spell: SpellOptionDataModel): string {
  return [ordinal(spell.level), spell.school, spell.concentration && "Concentration", spell.ritual && "Ritual"].filter(Boolean).join(" · ");
}

/** A spell's figures, as label and value, for the details under a list. */
export function spellDetails(spell: SpellOptionDataModel): { label: string; value: string }[] {
  const rows: [string, string | null | undefined][] = [
    ["Casting time", spell.castingTime],
    ["Range", spell.range],
    ["Duration", spell.duration],
    ["Components", spell.components],
    ["Spell lists", classLists(spell).join(", ") || null],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]).map(([label, value]) => ({ label, value }));
}

/**
 * The class lists a spell is on. Aurora's supports also carry tags for its own lists ("Damaging Spell", "Spell
 * Saving Throw") and playtest copies ("UA Artificer"), which a player doesn't pick by.
 */
export function classLists(spell: SpellOptionDataModel): string[] {
  return [...new Set((spell.lists ?? []).filter((l) => !/\bspells?\b/i.test(l) && !/^UA\b/.test(l)))].sort((a, b) => a.localeCompare(b));
}

/**
 * The filter groups of any choice list: the rules (2014 or 2024) and the book. A group shows only when it tells the
 * options apart (facetValues), so a list from one book has none.
 */
export const SOURCE_FACETS: Facet[] = [
  { key: "rules", label: "Rules", order: ["2024", "2014"] },
  { key: "source", label: "Book" },
];

/**
 * Which rules a book follows, from its name as the content gives it: the 2024 books carry "(2024)" (or a later year)
 * in their name, the Unearthed Arcana written for them "(2024 rules)" ("Unearthed Arcana 2026: Villainous Options
 * (2024 rules)"); everything else is 2014. A year outside parentheses ("Unearthed Arcana 2026: …") says when the book
 * came out, not its rules.
 */
export function rulesOf(source: string | null | undefined): "2014" | "2024" {
  return source && /\((?:202[4-9]|20[3-9]\d)(?: rules)?\)/i.test(source) ? "2024" : "2014";
}

/** An option's rules (as the server knows them, else from the book's name) and book, as filter values (no book: no values). */
export function sourceFacets(source: string | null | undefined, rules: "2014" | "2024" = rulesOf(source)): Record<string, string[]> {
  return source ? { rules: [rules], source: [source] } : {};
}

