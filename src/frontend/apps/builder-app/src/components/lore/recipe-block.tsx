/** A recipe: what it makes, its ingredients with their amounts filled in, equipment, steps and the cook's notes. */
import { useMemo, type ReactNode } from "react";
import { dietText } from "@/lib/lore/category-text";
import type { LoreEntry } from "@/lib/lore/types";
import { applyOwnProperties, titleCase } from "@/lib/lore/words";
import { Facts, Text } from "./facts";
import { Entry, RichText } from "./render";
import { Section } from "./stat-block";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const line = (v: unknown): string | null => (typeof v === "string" ? v : isObj(v) && typeof v.entry === "string" ? v.entry : null);

/** Lines as a list; a named part ("For the sauce") gets its name above a list of its own. */
function Lines({ list, ordered = false }: { list: unknown; ordered?: boolean }): ReactNode {
  const blocks: ReactNode[] = [];
  let run: string[] = [];
  const Tag = ordered ? "ol" : "ul";
  const flush = () => {
    if (!run.length) return;
    const lines = run;
    run = [];
    blocks.push(
      <Tag key={blocks.length} className={ordered ? "list-decimal space-y-2 pl-6 leading-relaxed" : "list-disc space-y-0.5 pl-5"}>
        {lines.map((text, i) => (
          <li key={i}>
            <RichText text={text} />
          </li>
        ))}
      </Tag>,
    );
  };
  for (const v of asArray(list)) {
    const text = line(v);
    if (text !== null) run.push(text);
    else {
      flush();
      if (isObj(v) && Array.isArray(v.entries)) {
        blocks.push(
          <div key={blocks.length} className="space-y-1">
            {typeof v.name === "string" && (
              <p className="font-semibold">
                <RichText text={v.name} />
              </p>
            )}
            <Lines list={v.entries} ordered={ordered} />
          </div>,
        );
      } else blocks.push(<Entry key={blocks.length} entry={v} depth={3} />);
    }
  }
  flush();
  return <div className="space-y-2 text-[0.95rem]">{blocks}</div>;
}

function servesText(serves: unknown): string {
  if (!isObj(serves)) return "";
  const n = serves.exact != null ? String(serves.exact) : serves.min != null ? `${String(serves.min)}${serves.max != null ? ` to ${String(serves.max)}` : " or more"}` : "";
  return `${n}${serves.note ? ` ${String(serves.note)}` : ""}`.trim();
}

export function RecipeBlock({ entry }: { entry: LoreEntry }) {
  const own = useMemo(() => ({ ingredients: applyOwnProperties(entry.ingredients), equipment: applyOwnProperties(entry.equipment) }), [entry]);
  return (
    <div className="@container space-y-3">
      <Facts
        facts={[
          ["Makes", entry.makes ? String(entry.makes) : ""],
          ["Serves", servesText(entry.serves)],
          ["Diet", dietText(entry.diet)],
          ["Allergens", asArray(entry.allergenGroups).map((a) => titleCase(String(a))).join(", ")],
          ["Also known as", asArray(entry.alias).join(", ")],
        ]}
      />
      <Section title="Ingredients">
        <Lines list={own.ingredients} />
      </Section>
      {asArray(own.equipment).length > 0 && (
        <Section title="Special Equipment">
          <Lines list={own.equipment} />
        </Section>
      )}
      <Section title="Instructions">
        <Lines list={entry.instructions} ordered />
      </Section>
      {asArray(entry.noteCook).length > 0 && (
        <Section title="Cook's Notes">
          <Text entries={entry.noteCook} depth={3} />
        </Section>
      )}
    </div>
  );
}
