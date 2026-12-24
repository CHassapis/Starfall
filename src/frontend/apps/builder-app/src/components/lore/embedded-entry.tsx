/**
 * A stat block (or spell, item, …) printed inside a book's text: {"type": "statblock", "tag": "creature",
 * "name": "…", "source": "…"}, with its page's category and key where the book was built with them. Loads that
 * entry's file and shows it in a frame, or a link while it loads. A block the text carries whole
 * ("statblockInline") needs no loading, and one the book folds away starts closed.
 */
import type { ReactNode } from "react";
import { TAG_CATEGORY } from "@/lib/lore/categories";
import { tagKey, useLoreEntry } from "@/lib/lore/data";
import type { LoreEntry } from "@/lib/lore/types";
import { Spinner } from "@/components/ui/spinner";
import { useLoreRender } from "./render-context";
import { EntryView } from "./entry-view";
import { LoreLink } from "./lore-link";

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function Frame({ name, collapsed, children }: { name: string; collapsed: boolean; children: ReactNode }) {
  const look = "my-4 rounded-lg border bg-card/60 p-3 sm:p-4";
  if (!collapsed) return <div className={look}>{children}</div>;
  return (
    <details className={look}>
      <summary className="cursor-pointer font-heading text-lg">{name}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

export function EmbeddedEntry({ entry }: { entry: Record<string, unknown> }) {
  const { meta } = useLoreRender();
  const whole = entry.type === "statblockInline" ? (entry.statblockData as LoreEntry | undefined) : undefined;
  const tag = str(entry.tag) ?? str(entry.statblockType) ?? "creature";
  const title = str(entry.displayName) ?? whole?.name ?? str(entry.name) ?? "";
  const category = str(entry._category) ?? TAG_CATEGORY[tag];
  const known = !!category && !!meta.categories[category];
  const key = known && !whole ? (str(entry._key) ?? tagKey(meta, tag, str(entry.name) ?? "", str(entry.source))) : null;
  const loaded = useLoreEntry(meta, category ?? "", key);

  if (!known) return <p className="my-3 font-medium">{title}</p>;
  const shown = whole ?? loaded.data?.entry;
  return (
    <Frame name={title} collapsed={entry.collapsed === true}>
      {shown ? (
        <EntryView meta={meta} category={category} entry={entry.displayName ? { ...shown, name: title } : shown} compact />
      ) : loaded.isLoading ? (
        <Spinner className="mx-auto my-3 size-5" />
      ) : (
        <LoreLink category={category} k={key ?? ""}>
          {title}
        </LoreLink>
      )}
    </Frame>
  );
}
