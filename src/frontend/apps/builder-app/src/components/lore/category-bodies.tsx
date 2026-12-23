/** What each of the other categories shows above and around its text. */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useUnits } from "@/components/units-provider";
import { abilityBonuses, costText, featAbilityText, heightText, hirelingsText, modeTitle, spaceText } from "@/lib/lore/category-text";
import { alignmentText, sizeText, speedText, typeText } from "@/lib/lore/monster-text";
import { durationText } from "@/lib/lore/spell-text";
import { ABILITY_NAMES as ABILITY } from "@/lib/lore/tags";
import type { LoreEntry, LoreMeta } from "@/lib/lore/types";
import { Facts, NamedText, Prerequisite, SeeAlso, Text } from "./facts";
import { RecipeBlock } from "./recipe-block";
import { Entries, Entry, Picture, RichText } from "./render";
import { HeadingLevel } from "./render-context";
import { ObjectBlock, VehicleBlock } from "./vehicle-block";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A field that is a text, a list of texts, or an object with its text in `entry`. */
const words = (v: unknown): string => (isObj(v) ? String(v.entry ?? "") : asArray(v).join(", "));

function proficiencyList(list: unknown): string {
  return asArray(list)
    .map((p) => (typeof p === "string" ? p : isObj(p) ? (isObj(p.choose) ? `choose ${String(p.choose.count ?? 1)} from ${asArray(p.choose.from).join(", ")}` : String(p.proficiency ?? p.full ?? "")) : ""))
    .filter(Boolean)
    .join(", ");
}

function levelFeatures(features: Obj[], level: number): string {
  return features
    .filter((f) => f.level === level)
    .map((f) => String(f.name))
    .join(", ");
}

const PB = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6];

function ClassTable({ entry, features }: { entry: LoreEntry; features: Obj[] }) {
  const groups = asArray(entry.classTableGroups) as Obj[];
  const cols: { label: string; cells: unknown[] }[] = [];
  for (const g of groups) {
    const rows = (g.rows ?? g.rowsSpellProgression) as unknown[][] | undefined;
    asArray(g.colLabels).forEach((label, i) => cols.push({ label: String(label), cells: (rows ?? []).map((r) => r?.[i]) }));
  }
  const cell = (c: unknown): ReactNode => (isObj(c) ? (c.type === "bonus" ? `+${String(c.value)}` : c.type === "dice" ? asArray(c.toRoll).map((d) => `${String((d as Obj).number)}d${String((d as Obj).faces)}`).join("+") : c.value != null ? String(c.value) : "—") : c == null || c === 0 ? "—" : <RichText text={String(c)} />);
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b bg-muted/40">
            <th className="px-2 py-1 text-left">Level</th>
            <th className="px-2 py-1">PB</th>
            <th className="px-2 py-1 text-left">Features</th>
            {cols.map((c, i) => (
              <th key={i} className="px-2 py-1">
                <RichText text={c.label} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PB.map((pb, i) => (
            <tr key={i} className="even:bg-muted/30">
              <td className="px-2 py-1">{i + 1}</td>
              <td className="px-2 py-1 text-center">+{pb}</td>
              <td className="px-2 py-1">{levelFeatures(features, i + 1)}</td>
              {cols.map((c, j) => (
                <td key={j} className="px-2 py-1 text-center">
                  {cell(c.cells[i])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Features({ features }: { features: Obj[] }) {
  return (
    <div className="space-y-1 text-[0.95rem]">
      {features.map((f, i) => (
        <section key={i} id={`f-${String(f.level)}-${String(f.name).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} className="scroll-mt-20">
          <h3 className="mt-4 font-heading text-lg tracking-wide">
            <span className="text-muted-foreground">Level {String(f.level)}: </span>
            {String(f.name)}
          </h3>
          <HeadingLevel.Provider value={3}>
            <Entries entries={f.entries} depth={2} />
          </HeadingLevel.Provider>
        </section>
      ))}
    </div>
  );
}

function ClassBody({ entry }: { entry: LoreEntry }) {
  const features = (entry._features as Obj[] | undefined) ?? [];
  const parent = entry._class as Obj | undefined;
  if (parent) {
    return (
      <>
        <p className="text-sm text-muted-foreground">
          A <RichText text={`{@class ${String(parent.name)}|${String(parent.source)}}`} /> subclass.
        </p>
        <Features features={features} />
      </>
    );
  }
  const sp = (entry.startingProficiencies ?? {}) as Obj;
  const hd = entry.hd as Obj | undefined;
  const subs = (entry._subclasses as Obj[] | undefined) ?? [];
  const equipment = entry.startingEquipment as Obj | undefined;
  return (
    <>
      <Facts
        facts={[
          ["Hit die", hd ? `d${String(hd.faces)}` : ""],
          ["Primary ability", asArray(entry.primaryAbility).map((a) => Object.keys(a as Obj).map((k) => ABILITY[k] ?? k).join(" and ")).join(" or ")],
          ["Saving throws", asArray(entry.proficiency).map((a) => ABILITY[String(a)] ?? a).join(", ")],
          ["Armor", proficiencyList(sp.armor)],
          ["Weapons", proficiencyList(sp.weapons)],
          ["Tools", proficiencyList(sp.tools)],
          ["Skills", asArray(sp.skills).map((s) => (isObj(s) && isObj(s.choose) ? `choose ${String(s.choose.count ?? 2)} from ${asArray(s.choose.from).map((x) => cap(String(x))).join(", ")}` : isObj(s) && s.any ? `any ${String(s.any)}` : "")).join("; ")],
        ]}
      />
      {equipment && (
        <div className="text-sm">
          <p className="font-semibold">Starting equipment</p>
          <Entries entries={asArray(equipment.default ?? equipment.entries).map((e) => (typeof e === "string" ? e : e))} depth={3} />
        </div>
      )}
      <ClassTable entry={entry} features={features} />
      {subs.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-heading text-lg tracking-wide">{String(entry.subclassTitle ?? "Subclasses")}</h3>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {subs.map((s) => (
              <li key={String(s.key)}>
                <Link to={`/lore/classes/${String(s.key)}`} className="text-primary-text underline-offset-2 hover:underline">
                  {String(s.name)}
                </Link>{" "}
                <span className="text-xs text-muted-foreground">({String(s.source)})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Features features={features} />
    </>
  );
}

const SUITS: Record<string, string> = { Clubs: "♣", Diamonds: "♦", Hearts: "♥", Spades: "♠" };

/** "Two of Hearts", "Swords, 7", or nothing for a card outside the suits. */
function cardSubtitle(card: Obj): string {
  const suit = card.suit ? String(card.suit) : "";
  const value = card.valueName ? cap(String(card.valueName)) : card.value != null ? String(card.value) : "";
  if (!suit) return value;
  return `${value ? `${value} of ` : ""}${suit}${SUITS[suit] ? ` ${SUITS[suit]}` : ""}`;
}

function Cards({ cards }: { cards: Obj[] }) {
  return (
    <div className="grid gap-3 @lg:grid-cols-2">
      {cards.map((c, i) => (
        <article key={i} className="space-y-1 rounded-md border p-3">
          <h3 className="font-heading">{String(c.name)}</h3>
          {cardSubtitle(c) && cardSubtitle(c) !== c.name && <p className="text-xs italic text-muted-foreground">{cardSubtitle(c)}</p>}
          {isObj(c.face) && <Picture image={c.face} small />}
          <Entries entries={c.entries} depth={3} />
        </article>
      ))}
    </div>
  );
}

function SpeciesBody({ entry }: { entry: LoreEntry }) {
  const u = useUnits();
  const sight = (range: unknown) => (range ? (u.units === "metric" ? u.distance(Number(range)) : `${String(range)} ft.`) : "");
  const build = isObj(entry.heightAndWeight) ? entry.heightAndWeight : null;
  const types = asArray(entry.creatureTypes).map((t) => cap(typeText(t)));
  const tags = asArray(entry.creatureTypeTags).map(String);
  return (
    <>
      <Facts
        facts={[
          ["Ability scores", abilityBonuses(entry.ability)],
          // some say in words how tall they are ("Medium, about 4 to 7 feet"); others only have the size
          ["Size", isObj(entry.sizeEntry) ? words(entry.sizeEntry.entries ?? entry.sizeEntry) : sizeText(entry.size)],
          ["Speed", u.label(speedText(entry.speed))],
          ["Creature type", types.length || tags.length ? `${types.join(" or ") || "Humanoid"}${tags.length ? ` (${tags.join(", ")})` : ""}` : ""],
          ["Darkvision", sight(entry.darkvision)],
          ["Blindsight", sight(entry.blindsight)],
        ]}
      />
      {entry._race ? (
        <p className="text-sm text-muted-foreground">
          A subrace of <RichText text={`{@race ${String((entry._race as Obj).name)}|${String((entry._race as Obj).source)}}`} />.
        </p>
      ) : null}
      <Text entries={entry.entries} />
      {build && (
        <Entry
          entry={{
            type: "table",
            caption: "Random height and weight",
            colLabels: ["Base height", "Base weight", "Height modifier", "Weight modifier"],
            colStyles: ["text-center", "text-center", "text-center", "text-center"],
            rows: [[heightText(Number(build.baseHeight)), `${String(build.baseWeight)} lb.`, `+{@dice ${String(build.heightMod)}}`, `× ${/d/.test(String(build.weightMod ?? "")) ? `{@dice ${String(build.weightMod)}}` : String(build.weightMod ?? 1)} lb.`]],
          }}
          depth={3}
        />
      )}
    </>
  );
}

/** A trap's or hazard's parts: what sets it off and gives it away, then its text, then how it acts and is stopped. */
function TrapBody({ entry }: { entry: LoreEntry }) {
  // the 2017 rules (simple and complex traps) describe the trap first
  const textFirst = entry.trapHazType === "SMPL" || entry.trapHazType === "CMPX";
  const haunt = Number(entry.hauntBonus);
  const turns: Record<string, string> = { "1": "initiative count 10", "2": "initiative count 20", "3": "initiative count 20 and initiative count 10" };
  const part = (name: string, entries: unknown) => (entries == null || entries === "" ? null : <Entry entry={{ type: "entries", name, entries: asArray(entries) }} depth={3} />);
  const start = (
    <>
      {part("Trigger", entry.trigger)}
      {part("Duration", durationText(entry.duration))}
      {entry.hauntBonus != null && part("Haunt Bonus", String(entry.hauntBonus))}
      {entry.hauntBonus != null && part("Detection", `Noticed with a passive Wisdom ({@skill Perception}) score of ${10 + haunt} or higher.`)}
    </>
  );
  return (
    <div className="text-[0.95rem]">
      {!textFirst && start}
      <Entries entries={entry.entries} depth={2} />
      {textFirst && start}
      {part("Effect", entry.effect)}
      {entry.initiative != null && part("Initiative", `The trap acts on ${turns[String(entry.initiative)] ?? `initiative count ${String(entry.initiative)}`}${entry.initiativeNote ? ` (${String(entry.initiativeNote)})` : ""}.`)}
      {part("Active Elements", entry.eActive)}
      {part("Dynamic Elements", entry.eDynamic)}
      {part("Constant Elements", entry.eConstant)}
      {part("Countermeasures", entry.countermeasures)}
    </div>
  );
}

function PsionicBody({ entry }: { entry: LoreEntry }) {
  return (
    <div className="text-[0.95rem]">
      <Entries entries={entry.entries} depth={2} />
      {typeof entry.focus === "string" && <Entry entry={{ type: "entries", name: "Psychic Focus", entries: [entry.focus] }} depth={3} />}
      {(asArray(entry.modes) as Obj[]).map((m, i) => (
        <Entry
          key={i}
          entry={{
            type: "entries",
            name: modeTitle(m),
            entries: [...asArray(m.entries), ...(m.submodes ? [{ type: "list", items: (asArray(m.submodes) as Obj[]).map((s) => ({ type: "item", name: modeTitle(s), entries: s.entries })) }] : [])],
          }}
          depth={3}
        />
      ))}
    </div>
  );
}

function DeityBody({ entry }: { entry: LoreEntry }) {
  const more = isObj(entry.customProperties) ? Object.entries(entry.customProperties).map(([k, v]): [string, string] => [k, String(v)]) : [];
  return (
    <>
      <Facts
        facts={[
          ["Pantheon", words(entry.pantheon)],
          ["Alignment", alignmentText(entry.alignment)],
          ["Category", words(entry.category)],
          ["Domains", words(entry.domains)],
          ["Province", words(entry.province)],
          ["Dogma", words(entry.dogma)],
          ["Also known as", words(entry.altNames)],
          ["Home plane", words(entry.plane)],
          ["Typical worshipers", words(entry.worshipers)],
          ["Symbol", words(entry.symbol)],
          ["Favored weapons", words(entry.favoredWeapons)],
          ...more,
        ]}
      />
      {isObj(entry.symbolImg) && <Picture image={entry.symbolImg} small />}
      <Text entries={entry.entries} />
    </>
  );
}

/** The body of an entry in a category without a block of its own. */
export function OtherBody({ meta, category, entry }: { meta: LoreMeta; category: string; entry: LoreEntry }) {
  switch (category) {
    case "classes":
      return <ClassBody entry={entry} />;
    case "species":
      return <SpeciesBody entry={entry} />;
    case "vehicles":
      return <VehicleBlock meta={meta} entry={entry} />;
    case "objects":
      return <ObjectBlock entry={entry} />;
    case "recipes":
      return <RecipeBlock entry={entry} />;
    case "traps":
      return <TrapBody entry={entry} />;
    case "psionics":
      return <PsionicBody entry={entry} />;
    case "deities":
      return <DeityBody entry={entry} />;
    case "tables":
      return <Entry entry={{ ...entry, type: entry.tables ? "tableGroup" : "table", caption: undefined }} depth={3} />;
    case "feats":
      return (
        <>
          <Prerequisite entry={entry} />
          <NamedText name="Ability score increase" text={featAbilityText(entry.ability)} />
          <Text entries={entry.entries} />
        </>
      );
    case "optionalfeatures":
      return (
        <>
          <Prerequisite entry={entry} />
          <NamedText name="Cost" text={costText(entry.consumes)} />
          <Text entries={entry.entries} />
        </>
      );
    case "charoptions": {
      const kinds = asArray(entry.optionType);
      return (
        <>
          <Prerequisite entry={entry} />
          {kinds.includes("RF:B") && <p className="text-sm text-muted-foreground">Takes the place of the feature your background gives you.</p>}
          {kinds.includes("CS") && <NamedText name="How secrets work" text="{@adventure Character Secrets|IDRotF|0|character secrets}" />}
          <Text entries={entry.entries} />
        </>
      );
    }
    case "languages":
      return (
        <>
          <Facts facts={[["Typical speakers", words(entry.typicalSpeakers)], ["Origin", words(entry.origin)], ["Script", words(entry.script)], ["Dialects", [...asArray(entry.dialects)].map(String).sort().join(", ")]]} />
          {entry.dialects ? <p className="text-sm text-muted-foreground">Speakers of its different dialects understand one another.</p> : null}
          <Text entries={entry.entries} />
        </>
      );
    case "rewards":
      return (
        <>
          <Facts facts={[["Goals", words(entry.goal)], ["Typical cultists", words(entry.cultists)], ["Ability score adjustment", words(entry.abilityEntry)], ["Signature spells", words(entry.signatureSpells)]]} />
          <Text entries={entry.entries} />
          <SeeAlso entry={entry} />
        </>
      );
    case "decks":
      return (
        <>
          <Text entries={entry.entries} />
          <Text entries={(asArray(entry.spreads) as Obj[]).map((s) => ({ type: "entries", name: s.name, entries: s.entries }))} />
          <Cards cards={(entry._cards as Obj[] | undefined) ?? []} />
        </>
      );
    case "actions":
      return (
        <>
          <NamedText name="Optional rule" text={entry.fromVariant ? `{@variantrule ${String(entry.fromVariant)}}` : ""} />
          <Text entries={entry.entries} />
          <SeeAlso entry={entry} />
        </>
      );
    case "bastions":
      return (
        <>
          <Prerequisite entry={entry} />
          <Facts
            facts={[
              ["Space", spaceText(entry.space, entry.facilityType === "basic")],
              ["Hirelings", hirelingsText(entry.hirelings)],
              ["Orders", asArray(entry.orders).map((o) => cap(String(o))).join(", ")],
            ]}
          />
          <Text entries={entry.entries} />
        </>
      );
    default:
      return (
        <>
          <Prerequisite entry={entry} />
          <Text entries={entry.entries} />
        </>
      );
  }
}
