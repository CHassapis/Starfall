/** What the pages of several categories share: a box of facts, running text, prerequisites, links to related entries. */
import type { ReactNode } from "react";
import { prerequisiteText } from "@/lib/lore/prereq";
import type { LoreEntry } from "@/lib/lore/types";
import { titleCase } from "@/lib/lore/words";
import { Entries, RichText } from "./render";

export type Fact = [label: string, value: ReactNode];

/** Label and value pairs; those without a value are left out. */
export function Facts({ facts }: { facts: Fact[] }) {
  const shown = facts.filter(([, v]) => v !== "" && v != null && v !== false);
  if (!shown.length) return null;
  return (
    <dl className="grid gap-x-4 gap-y-1.5 rounded-md border bg-muted/30 p-3 text-sm @lg:grid-cols-2">
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
          <dd>{typeof value === "string" ? <RichText text={value} /> : value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Text({ entries, depth = 2 }: { entries: unknown; depth?: number }) {
  if (entries == null) return null;
  return (
    <div className="text-[0.95rem]">
      <Entries entries={entries} depth={depth} />
    </div>
  );
}

/** "Prerequisite: Level 4+", in a line of its own. */
export function NamedText({ name, text }: { name: string; text: string }) {
  if (!text) return null;
  return (
    <p className="text-sm">
      <span className="font-semibold">{name}: </span>
      <RichText text={text} />
    </p>
  );
}

export const Prerequisite = ({ entry }: { entry: LoreEntry }) => <NamedText name="Prerequisite" text={prerequisiteText(entry.prerequisite)} />;

const RELATED: [field: string, tag: string][] = [
  ["seeAlsoAction", "action"],
  ["seeAlsoDeck", "deck"],
  ["seeAlsoFacility", "facility"],
  ["seeAlsoVehicle", "vehicle"],
];

/** The entries of other lists the book points to: the ship an item is, the facility a charm comes from. */
export function SeeAlso({ entry }: { entry: LoreEntry }) {
  const links = RELATED.flatMap(([field, tag]) => {
    const uids = entry[field];
    return (Array.isArray(uids) ? (uids as unknown[]) : []).map((uid) => {
      const [name, source = ""] = String(uid).split("|");
      return `{@${tag} ${name}|${source}|${titleCase(name)}}`;
    });
  });
  return <NamedText name="See also" text={links.join(", ")} />;
}
