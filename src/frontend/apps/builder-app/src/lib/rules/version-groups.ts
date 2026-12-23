/**
 * The same thing printed in several books (the 2014 and the 2024 Dwarf, a feat from a playtest and from its book), shown
 * as one row of a choice list that opens to all of them. Display only: every version keeps its own id, book, rules and
 * description, a character's picks are never changed, and nothing is merged.
 */

/** The rules a book is written for. */
export type BookRules = "2014" | "2024";

/** An option as the grouping sees it. */
export interface Versioned {
  id: string;
  name: string;
  source?: string | null;
  /** what kind of element it is, in a list of several: a Net that is gear is no version of the Net that is a weapon */
  type?: string | null;
  disabled?: boolean;
  /** the character has it */
  picked?: boolean;
}

/** One row: the version it stands for, and every version of it (that one first). */
export interface VersionGroup<T> {
  option: T;
  versions: T[];
}

/** What a character's rules say about which version to show first (lib/api/version-rules). */
export interface VersionRules {
  /** the rules its books are switched to: "2014", "2024"; "mixed" or null when both are on */
  edition?: string | null;
  /** with both on: the rules of its classes, for want of a book the reader prefers */
  lean?: string | null;
  /** which rules a book follows */
  rulesOf: (source: string | null | undefined) => BookRules;
}

export interface VersionPreference {
  rules?: VersionRules;
  /** books the reader picked a version from before, the latest first (lib/preferred-books) */
  books?: readonly string[];
}

/** A name without capitals, accents and kind of apostrophe. */
export const versionName = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** What the versions of one thing have in common: their name and their kind. */
export const versionKey = (o: Pick<Versioned, "name" | "type">) => `${o.type ?? ""}|${versionName(o.name)}`;

/** Several options of one name are versions of one thing when each is from a book of its own; else they are different things. */
const areVersions = (all: readonly Versioned[]) => all.length > 1 && all.every((o) => o.source) && new Set(all.map((o) => o.source)).size === all.length;

/** Whether another option of the list is a version of this one. */
export function hasVersions(option: Versioned, options: readonly Versioned[]): boolean {
  const key = versionKey(option);
  return areVersions(options.filter((o) => versionKey(o) === key));
}

/**
 * The options as rows, in the options' order. The row of a thing with several versions stands for the one the character
 * has; else for one it can take, of the rules its books are switched to, from a book the reader prefers, of its classes'
 * rules; else for the first. A second version the character has too keeps a row of its own.
 */
export function groupVersions<T extends Versioned>(options: readonly T[], { rules, books }: VersionPreference = {}): VersionGroup<T>[] {
  const byKey = new Map<string, T[]>();
  for (const o of options) {
    const key = versionKey(o);
    const list = byKey.get(key);
    if (list) list.push(o);
    else byKey.set(key, [o]);
  }
  const off = (o: T, wanted?: string | null) => Number(!!rules && (wanted === "2014" || wanted === "2024") && rules.rulesOf(o.source) !== wanted);
  const rank = (o: T): number[] => {
    const book = books?.indexOf(o.source ?? "") ?? -1;
    return [o.picked ? 0 : 1, o.disabled ? 1 : 0, off(o, rules?.edition), book < 0 ? Number.MAX_SAFE_INTEGER : book, off(o, rules?.lean)];
  };
  const compare = (a: number[], b: number[]) => a.map((x, i) => x - b[i]).find((d) => d !== 0) ?? 0;
  const rows: VersionGroup<T>[] = [];
  const done = new Set<string>();
  for (const o of options) {
    const key = versionKey(o);
    const all = byKey.get(key)!;
    if (!areVersions(all)) {
      rows.push({ option: o, versions: [o] });
      continue;
    }
    if (done.has(key)) continue;
    done.add(key);
    const sorted = all
      .map((x) => ({ x, r: rank(x) }))
      .sort((a, b) => compare(a.r, b.r))
      .map(({ x }) => x);
    const [first, ...rest] = sorted;
    rows.push({ option: first, versions: [first, ...rest.filter((x) => !x.picked)] });
    for (const x of rest.filter((x) => x.picked)) rows.push({ option: x, versions: [x] });
  }
  return rows;
}

/** One line of the list on screen: a row, or under an open row one of its other versions. */
export interface VersionLine<T> {
  option: T;
  /** how many versions the row has (1: nothing to open); 0 on a version's own line */
  versions: number;
  open: boolean;
}

/** The lines the list shows, with the versions of the open rows (by versionKey) under them. */
export function versionLines<T extends Versioned>(groups: readonly VersionGroup<T>[], open: ReadonlySet<string>): VersionLine<T>[] {
  return groups.flatMap(({ option, versions }) => {
    const isOpen = versions.length > 1 && open.has(versionKey(option));
    return [{ option, versions: versions.length, open: isOpen }, ...(isOpen ? versions.slice(1).map((v) => ({ option: v, versions: 0, open: false })) : [])];
  });
}

/** The open rows after opening or closing one. */
export function toggleRow(open: ReadonlySet<string>, option: Versioned, to = !open.has(versionKey(option))): ReadonlySet<string> {
  const next = new Set(open);
  if (to) next.add(versionKey(option));
  else next.delete(versionKey(option));
  return next;
}
