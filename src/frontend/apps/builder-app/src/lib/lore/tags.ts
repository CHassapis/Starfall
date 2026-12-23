/**
 * The {@tag …} markup inside 5etools text: "{@spell fireball}", "{@b bold {@i and italic}}",
 * "{@creature goblin|MM|goblins}". parseTags turns a string into plain text and tag nodes (nested tags parsed
 * too); the renderer decides what each tag looks like. Written for this app; it follows the markup as the
 * 5etools data uses it, not 5etools' code.
 */

export interface TagNode {
  tag: string;
  /** the text after the tag name, split at the top-level "|" */
  args: string[];
  /** the raw text after the tag name */
  text: string;
}

export type TextNode = string | TagNode;

/** Where the matching "}" of the "{" at `start` is, counting nested braces; -1 when it never closes. */
function closingBrace(s: string, start: number): number {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

/** Splits at "|" that are not inside a nested tag. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of s) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    if (ch === "|" && depth === 0) {
      out.push(current);
      current = "";
    } else current += ch;
  }
  out.push(current);
  return out;
}

export function parseTags(source: string): TextNode[] {
  const s = source.replaceAll("&nbsp;", "\u00a0");
  const out: TextNode[] = [];
  let i = 0;
  let plain = "";
  while (i < s.length) {
    if (s[i] === "{" && s[i + 1] === "@") {
      const end = closingBrace(s, i);
      if (end < 0) break;
      const inner = s.slice(i + 2, end);
      const space = inner.search(/\s/);
      const tag = space < 0 ? inner : inner.slice(0, space);
      const text = space < 0 ? "" : inner.slice(space + 1);
      if (plain) out.push(plain);
      plain = "";
      out.push({ tag, args: splitArgs(text), text });
      i = end + 1;
    } else {
      plain += s[i];
      i++;
    }
  }
  plain += s.slice(i);
  if (plain) out.push(plain);
  return out;
}

/** Which part of a reference is the text it shows, for the kinds that do not keep it third ("{@card Fool|Deck|DMG|the Fool}"). */
const SHOWN_AT: Record<string, number> = { card: 3, deity: 3, quickref: 4, subclass: 4, subclassFluff: 4, classFeature: 5, subclassFeature: 7 };

/** The text a reference shows: its own words when it has them, else the name. */
export function displayText(node: TagNode): string {
  const shown = node.args[SHOWN_AT[node.tag] ?? 2];
  return shown?.trim() ? shown : (node.args[0] ?? "");
}

/** Text with every tag replaced by what it shows: for search, titles and plain summaries. */
export function stripTags(s: string): string {
  return parseTags(s)
    .map((n) => (typeof n === "string" ? n : stripTags(plainTagText(n))))
    .join("");
}

const ATTACK_KIND: Record<string, string> = { m: "Melee", r: "Ranged", g: "Magical", a: "Area" };
const ATTACK_WITH: Record<string, string> = { w: "Weapon", s: "Spell", p: "Power" };

/** "mw,rw" → "Melee or Ranged Weapon Attack:"; "m,r" → "Melee or Ranged Attack Roll:". */
function attackText(kinds: string, end: string): string {
  const groups = kinds.toLowerCase().split(",").map((g) => [...g.trim()]).filter((g) => g.length);
  const words = groups.map((g, i) => {
    // what a later group repeats is said once, at the end
    const later = new Set(groups.slice(i + 1).flat());
    const word = (names: Record<string, string>) => g.filter((c) => names[c] && !later.has(c)).map((c) => names[c])[0];
    return [word(ATTACK_KIND), word(ATTACK_WITH)].filter(Boolean).join(" ");
  });
  return [words.filter(Boolean).join(" or "), end].filter(Boolean).join(" ");
}

const ORDINALS = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth"];
/** "5" → "+5"; a formula that is no number ("PB") gets its plus sign too. */
const bonus = (n: string) => (/^\s*[-+]/.test(n) ? n.trim() : `+${n.trim()}`);
export const ABILITY_NAMES: Record<string, string> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

/** A roll with a number the reader has to know, by that number's name: "1d8 + summonSpellLevel" → "1d8 + the spell's level", "d100 + #$prompt_number:title=Enter a Modifier$#" → "d100 + Modifier". */
const askedNumbers = (roll: string) =>
  roll
    .replaceAll("summonSpellLevel", "the spell's level")
    .replaceAll("summonClassLevel", "your class level")
    .replace(/#\$prompt_number[^$]*\$#/g, (prompt) => /title=Enter (?:an? |your )?([a-z][^,$]*)/i.exec(prompt)?.[1] ?? "modifier");

/** What a tag reads as, without links or styling. */
export function plainTagText(n: TagNode): string {
  const [a = "", b = "", c = ""] = n.args;
  switch (n.tag) {
    case "atk":
      return attackText(n.text, "Attack:");
    case "atkr":
      return attackText(n.text, "Attack Roll:");
    case "h":
      return "Hit: ";
    case "m":
      return "Miss: ";
    case "hom":
      return "Hit or Miss: ";
    case "hit":
    case "d20":
    case "initiative":
      return askedNumbers(b || bonus(a));
    // "str 18" → "18 (+4)"; "con 3" and "animal_handling 5" → "+3", "+5"
    case "ability": {
      const score = Number(a.split(" ")[1]);
      return b || (Number.isFinite(score) ? `${score} (${bonus(String(Math.floor((score - 10) / 2)))})` : a);
    }
    case "savingThrow":
    case "skillCheck":
      return b || bonus(a.trim().split(/\s+/).slice(1).join(" "));
    case "dc":
      return `DC ${b || a}`;
    case "dcYourSpellSave":
      return a || "your spell save DC";
    case "hitYourSpellAttack":
      return a || "your spell attack modifier";
    case "recharge":
      return a ? `(Recharge ${a}${a === "6" ? "" : "–6"})` : "(Recharge 6)";
    case "chance":
      return b || `${a} percent`;
    case "dice":
    case "damage":
    case "autodice":
      return askedNumbers(b || a.replaceAll(";", "/"));
    case "scaledice":
    case "scaledamage":
      return n.args[4] || c || a;
    case "actSave":
      return `${ABILITY_NAMES[a] ?? a} Saving Throw:`;
    case "actSaveFail":
      return a ? `${ORDINALS[Number(a)] ?? a} Failure:` : "Failure:";
    case "actSaveFailBy":
      return `Failure by ${a} or More:`;
    case "actSaveSuccess":
      return "Success:";
    case "actSaveSuccessOrFail":
      return "Failure or Success:";
    case "actTrigger":
      return "Trigger:";
    case "actResponse":
      return a === "d" ? "Response—" : "Response:";
    case "coinflip":
      return a || "flip a coin";
    case "note":
    case "b":
    case "bold":
    case "i":
    case "italic":
    case "u":
    case "underline":
    case "u2":
    case "underlineDouble":
    case "s":
    case "strike":
    case "s2":
    case "strikeDouble":
    case "sup":
    case "sub":
    case "kbd":
    case "code":
    case "comic":
    case "comicH1":
    case "comicH2":
    case "comicH3":
    case "comicH4":
    case "comicNote":
      return n.text;
    case "color":
    case "highlight":
    case "style":
    case "font":
    case "help":
    case "tip":
    case "footnote":
    case "link":
    case "5etools":
    case "5etoolsImg":
    case "5etoolsAudio":
    case "filter":
    case "book":
    case "adventure":
    case "loader":
      return a;
    case "homebrew":
      return a || "[…]";
    // "{@area B13|04d}" is "area B13", with "u" "Area B13", with "x" just "B13"
    case "area":
      return c.includes("x") ? a : `${c.includes("u") ? "Area" : "area"} ${a}`;
    // the word that goes with an amount: "{@unit 2|egg|eggs}" → "eggs"
    case "unit":
      return Number(a) > 1 ? c || `${b}s` : b;
    default:
      return displayText(n);
  }
}
