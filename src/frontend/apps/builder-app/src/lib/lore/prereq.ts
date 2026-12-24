/**
 * Prerequisites (feats, class options, backgrounds, bastion facilities) as one line of text with {@tags}.
 *
 * The data is a list of alternatives; within one, every part is needed. Inside a part a list means "or" and several
 * keys of one object mean "and": [{ dex: 13, wis: 13 }] is Dexterity and Wisdom, [{ int: 13 }, { wis: 13 }] either.
 * A kind this does not know is shown as it is written, never left out: a requirement nobody sees reads as none.
 */
import { alignmentText } from "./monster-text.ts";
import { FEAT_CATEGORIES } from "./names.ts";
import { ABILITY_NAMES } from "./tags.ts";
import { joinWords, numberWord, titleCase } from "./words.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const either = (parts: string[]) => joinWords(parts.filter(Boolean), "or");
const all = (parts: string[]) => joinWords(parts.filter(Boolean), "and");

/** The order the parts are read in, whatever order the data has them in. */
const ORDER = [
  "level", "pact", "patron", "spell", "race", "alignment", "ability", "proficiency", "expertise", "spellcasting", "spellcasting2020", "spellcastingFeature",
  "spellcastingPrepared", "spellcastingFocus", "psionics", "feature", "feat", "featCategory", "optionalfeature", "background", "item", "itemType", "itemProperty",
  "campaign", "culture", "membership", "group", "other", "otherSummary", "exclusiveFeatCategory",
];
const place = (kind: string) => (ORDER.includes(kind) ? ORDER.indexOf(kind) : ORDER.length);

const FOCUS: Record<string, string> = { arcane: "Arcane Focus", druid: "Druidic Focus", holy: "Holy Symbol", artisansTool: "Artisan's Tools" };
const PACTS = new Set(["Blade", "Chain", "Talisman", "Tome"]);
const article = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

function ref(tag: string, uid: string): string {
  const [name, source, display] = uid.split("|");
  return `{@${tag} ${titleCase(name)}${source || display ? `|${source ?? ""}` : ""}${display ? `|${titleCase(display)}` : ""}}`;
}

function levelText(v: unknown): string {
  if (!isObj(v)) return `Level ${String(v)}+`;
  const subclass = isObj(v.subclass) ? ` (${String(v.subclass.name)})` : "";
  const cls = isObj(v.class) ? `${String(v.class.name)}${subclass}` : subclass.trim();
  // everyone is level 1; the class is what such a requirement asks for
  return [Number(v.level) === 1 && cls ? "" : `Level ${String(v.level)}+`, cls].filter(Boolean).join(" ");
}

/** "Dexterity and Wisdom 13+", "Dexterity 13+ and Wisdom 15+". */
function abilitiesText(scores: unknown): string {
  if (!isObj(scores)) return String(scores);
  const entries = Object.entries(scores);
  const name = (ability: string) => ABILITY_NAMES[ability] ?? ability;
  if (new Set(entries.map(([, n]) => n)).size === 1) return `${all(entries.map(([ability]) => name(ability)))} ${String(entries[0][1])}+`;
  return all(entries.map(([ability, n]) => `${name(ability)} ${String(n)}+`));
}

function spellText(v: unknown): string {
  if (isObj(v)) return String(v.entry ?? v.entrySummary ?? v.choose ?? "");
  const [uid, suffix] = String(v).split("#");
  if (suffix === "c") return `${ref("spell", uid)} cantrip`;
  if (suffix === "x") return "{@spell Hex} spell or a warlock feature that curses";
  return ref("spell", uid);
}

function proficiencyText(v: unknown): string {
  if (!isObj(v)) return String(v);
  return all(
    Object.entries(v).map(([kind, what]) => {
      const names = list(what).map((x) => titleCase(String(x)));
      switch (kind) {
        case "armor":
          return what === "shield" ? "Proficiency with shields" : `Proficiency with ${String(what)} armor`;
        case "weapon":
        case "weaponGroup":
          return `Proficiency with ${String(what)} weapons`;
        case "skill":
          return what === true ? "Proficiency in a skill" : `Proficiency in ${all(names)}`;
        case "tool":
          return what === true ? "Proficiency with a tool" : `Proficiency with ${all(names)}`;
        default:
          return `Proficiency with ${all(names)} (${kind})`;
      }
    }),
  );
}

/** "Proficiency with Calligrapher's Supplies or Painter's Supplies" rather than the words twice. */
function proficienciesText(options: unknown[]): string {
  const single = options.every((o) => isObj(o) && Object.keys(o).length === 1 && Array.isArray(Object.values(o)[0]) && (Object.values(o)[0] as unknown[]).length === 1);
  const kinds = new Set(options.flatMap((o) => (isObj(o) ? Object.keys(o) : [])));
  if (options.length > 1 && single && kinds.size === 1) {
    const [kind] = kinds;
    const names = either(options.map((o) => titleCase(String(((o as Obj)[kind] as unknown[])[0]))));
    if (kind === "skill") return `Proficiency in ${names}`;
    if (kind === "tool") return `Proficiency with ${names}`;
  }
  return either(options.map(proficiencyText));
}

function named(v: unknown, detail: string): string {
  if (!isObj(v)) return titleCase(String(v));
  const name = v.displayEntry ? String(v.displayEntry) : titleCase(String(v.name ?? ""));
  return `${name}${v[detail] ? ` (${titleCase(String(v[detail]))})` : ""}`;
}

/** The words of a value this file has no sentence for. */
function plainWords(v: unknown): string {
  if (Array.isArray(v)) return either(v.map(plainWords));
  if (isObj(v)) return String(v.entry ?? v.displayEntry ?? v.name ?? "") || all(Object.entries(v).map(([k, x]) => `${k} ${plainWords(x)}`.trim()));
  return v === true ? "" : String(v ?? "");
}

function part(kind: string, v: unknown): string {
  switch (kind) {
    case "level":
      return levelText(v);
    case "pact":
      return either(list(v).map((p) => (PACTS.has(String(p)) ? `Pact of the ${String(p)}` : String(p))));
    case "patron":
      return `${either(list(v).map(String))} patron`;
    case "spell":
      return either(list(v).map(spellText));
    case "race":
      return either(list(v).map((r) => named(r, "subrace")));
    case "background":
      return either(list(v).map((b) => named(b, "")));
    case "alignment":
      return alignmentText(v);
    case "ability": {
      const options = list(v);
      const scores = new Set(options.flatMap((o) => (isObj(o) ? Object.values(o) : [])));
      // "Intelligence or Wisdom 13+", when each asks for one ability and all for the same score
      if (scores.size === 1 && options.every((o) => isObj(o) && Object.keys(o).length === 1)) return `${either(options.map((o) => ABILITY_NAMES[Object.keys(o as Obj)[0]] ?? Object.keys(o as Obj)[0]))} ${String([...scores][0])}+`;
      return either(options.map(abilitiesText));
    }
    case "proficiency":
      return proficienciesText(list(v));
    case "expertise":
      return either(list(v).map((e) => (isObj(e) ? all(Object.entries(e).map(([k, what]) => (what === true ? `Expertise in a ${k}` : `Expertise in ${either(list(what).map((x) => titleCase(String(x))))}`))) : String(e))));
    case "spellcasting":
      return "The ability to cast at least one spell";
    case "spellcasting2020":
      return "Spellcasting or Pact Magic feature";
    case "spellcastingFeature":
      return "Spellcasting feature";
    case "spellcastingPrepared":
      return "Spellcasting feature from a class that prepares spells";
    case "spellcastingFocus": {
      const kinds = v === true ? [] : list(v).map((f) => FOCUS[String(f)] ?? String(f));
      return kinds.length ? `Ability to use ${either([article(kinds[0]), ...kinds.slice(1)])} as a spellcasting focus` : "Ability to use a spellcasting focus";
    }
    case "psionics":
      return "Psionic Talent feature or Wild Talent feat";
    case "feature":
      return `${either(list(v).map(String))} feature`;
    case "feat":
      return either(list(v).map((f) => ref("feat", String(f))));
    case "optionalfeature":
      return either(list(v).map((f) => ref("optfeature", String(f))));
    case "featCategory":
      return `Any ${either(list(v).map((c) => (isObj(c) ? `${numberWord(Number(c.count ?? 1))} ${FEAT_CATEGORIES[String(c.category)] ?? String(c.category)}` : (FEAT_CATEGORIES[String(c)] ?? String(c)))))} feat${list(v).some(isObj) ? "s" : ""}`;
    case "exclusiveFeatCategory":
      return `No other ${either(list(v).map((c) => FEAT_CATEGORIES[String(c)] ?? String(c)))} feat`;
    // written out in the data, not names of items: "A suit of armor (requires attunement)"
    case "item":
      return either(list(v).map(String));
    case "campaign":
      return `${either(list(v).map(String))} campaign`;
    case "culture":
      return `${either(list(v).map(String))} culture`;
    case "membership":
      return `Membership in the ${either(list(v).map(String))}`;
    case "group":
      return `${either(list(v).map((g) => titleCase(String(g))))} group`;
    case "other":
      return String(v);
    case "otherSummary":
      return isObj(v) ? String(v.entry ?? v.entrySummary ?? "") : String(v);
    default: {
      const words = plainWords(v);
      return `${cap(kind.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase())}${words ? `: ${words}` : ""}`;
    }
  }
}

function one(alternative: Obj): string {
  const parts = Object.entries(alternative)
    .filter(([kind]) => kind !== "note")
    .sort(([a], [b]) => place(a) - place(b))
    .map(([kind, v]) => part(kind, v))
    .filter(Boolean);
  const text = parts.join(parts.some((p) => / or /.test(p)) ? "; " : ", ");
  return [text, typeof alternative.note === "string" ? alternative.note : ""].filter(Boolean).join(". ");
}

export function prerequisiteText(prerequisite: unknown): string {
  return list(prerequisite)
    .map((p) => (isObj(p) ? one(p) : String(p)))
    .filter(Boolean)
    .join("; or ");
}
