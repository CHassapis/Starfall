/** Small pieces of wording shared by the Compendium's pages and its build script. */

const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "near", "nor", "of", "on", "onto", "or", "over", "than", "the", "to", "with", "without"]);

/** "scion of the outer planes" → "Scion of the Outer Planes"; capitals already there stay. */
export function titleCase(s: string): string {
  return s.replace(/[\p{L}\d][\p{L}\d'’]*/gu, (word, at: number) => (at > 0 && SMALL_WORDS.has(word.toLowerCase()) ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1)));
}

/** "a", "a or b", "a, b, or c". */
export function joinWords(list: string[], word: "or" | "and"): string {
  if (list.length < 3) return list.join(` ${word} `);
  return `${list.slice(0, -1).join(", ")}, ${word} ${list[list.length - 1]}`;
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** 2 → "two", 24 → "twenty-four"; a part of a whole and 100 or more stay in figures. */
export function numberWord(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 100) return fraction(n);
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
}

const FRACTIONS: [number, string][] = [
  [1 / 8, "⅛"], [1 / 6, "⅙"], [1 / 5, "⅕"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [2 / 5, "⅖"], [1 / 2, "½"],
  [3 / 5, "⅗"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [4 / 5, "⅘"], [5 / 6, "⅚"], [7 / 8, "⅞"],
];

/** 1.5 → "1½", 0.33 → "⅓"; a number without a common fraction keeps its decimals. */
export function fraction(n: number): string {
  const whole = Math.floor(n);
  const rest = n - whole;
  if (rest === 0) return String(n);
  const found = FRACTIONS.find(([value]) => Math.abs(value - rest) < 0.0075);
  return found ? `${whole || ""}${found[1]}` : String(n);
}

/**
 * Fills in {=amount1}, {=bonusWeapon}, {=dmgType/l}, {=baseName/at} … from the properties given. The letters after
 * the slash change the value, one after the other: v fraction, x number as a word, r/f/c round/floor/ceiling,
 * l/u/t lower case, upper case, title case, a "a" or "an" for the word.
 */
export function applyProperties(value: unknown, props: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    return value.replace(/\{=([^}/]+)(?:\/([a-z]+))?\}/g, (whole, path: string, letters = "") => {
      const v = props[path];
      if (v == null) return whole;
      let s = String(v);
      for (const letter of letters as string) {
        if (letter === "v") s = fraction(Number(s));
        else if (letter === "x") s = numberWord(Number(s));
        else if (letter === "r") s = String(Math.round(Number(s)));
        else if (letter === "f") s = String(Math.floor(Number(s)));
        else if (letter === "c") s = String(Math.ceil(Number(s)));
        else if (letter === "l") s = s.toLowerCase();
        else if (letter === "u") s = s.toUpperCase();
        else if (letter === "t") s = s.replace(/\b\w/g, (c) => c.toUpperCase());
        else if (letter === "a") s = /^[aeiou]/i.test(s) ? "an" : "a";
      }
      return s;
    });
  }
  if (Array.isArray(value)) return value.map((v) => applyProperties(v, props));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, applyProperties(v, props)]));
  return value;
}

/** Entries whose texts are filled in from the entry they stand in: a recipe's ingredients carry their own amounts. */
export function applyOwnProperties(value: unknown, props: Record<string, unknown> = {}): unknown {
  if (Array.isArray(value)) return value.map((v) => applyOwnProperties(v, props));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, applyOwnProperties(v, value as Record<string, unknown>)]));
  return typeof value === "string" ? applyProperties(value, props) : value;
}
