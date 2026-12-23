import { useId, useState, type ReactNode } from "react";
import type { SpellOptionDataModel } from "@starlights/api-client";
import { ElementDetails } from "@/components/element-details";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRulesOfBook } from "@/lib/api/version-rules";
import { preferredBooks, rememberBook } from "@/lib/preferred-books";
import { ordinal } from "@/lib/rules/magic";
import { groupVersions, versionKey, type VersionRules } from "@/lib/rules/version-groups";
import { useUnits } from "@/components/units-provider";

export interface SpellEntry {
  id: string;
  name: string;
  source?: string | null;
  sources?: string[];
  figures?: Partial<SpellOptionDataModel> | null;
  status?: string;
  requirement?: string | null;
  action?: ReactNode;
  details?: ReactNode;
  /** the character has it (learned, prepared, always prepared): its card shows this version */
  picked?: boolean;
  /** it can't be taken now */
  disabled?: boolean;
}

/** The versions of a card's spell, when several books have one of its name, and what choosing another does. */
interface SpellVersions {
  all: SpellEntry[];
  rulesOf: VersionRules["rulesOf"];
  onChange: (id: string) => void;
}

/** Shared accessible spell presentation; fetching descriptions waits until the player expands a row. */
export function SpellCard({ entry, versions }: { entry: SpellEntry; versions?: SpellVersions }) {
  const u = useUnits();
  const [expanded, setExpanded] = useState(false);
  const f = entry.figures;
  return (
    <article className="surface p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-40">
          <h4 className="font-semibold">{entry.name}</h4>
          <p className="text-sm text-muted-foreground">
            {f?.level === 0 ? "Cantrip" : f?.level != null ? `${ordinal(f.level)} level` : "Spell"}
            {f?.school ? ` · ${f.school}` : ""}
          </p>
        </div>
        {entry.action}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
        {entry.status && <span className="font-medium text-primary-text">{entry.status}</span>}
        {f?.concentration && <span>Concentration</span>}
        {f?.ritual && <span>Ritual</span>}
        {f?.castingTime && <span>{f.castingTime}</span>}
        {f?.range && <span>{u.label(f.range)}</span>}
      </div>
      {versions ? (
        <label className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          {versions.all.length} versions
          <select className="min-w-0 max-w-full flex-1 basis-48" aria-label={`Version of ${entry.name}`} value={entry.id} onChange={(e) => versions.onChange(e.target.value)}>
            {versions.all.map((v) => (
              <option key={v.id} value={v.id}>
                {[v.source, `${versions.rulesOf(v.source)} rules`, v.picked && v.status].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </label>
      ) : (
        entry.source && <p className="mt-1 text-sm text-muted-foreground">{entry.source}</p>
      )}
      {entry.requirement && <p className="mt-2 text-sm text-[var(--warning)]">{entry.requirement}</p>}
      <details className="mt-2 text-sm" onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary className="py-2 font-medium text-primary-text">
          Spell details<span className="sr-only"> for {entry.name}</span>
        </summary>
        {expanded && (
          <div className="space-y-3 pt-2">
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                ["Components", f?.components],
                ["Duration", f?.duration],
                ["Spell lists", f?.lists?.join(", ")],
              ]
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
            </dl>
            {entry.details}
            <ElementDetails id={entry.id} compact />
          </div>
        )}
      </details>
    </article>
  );
}

/**
 * Pagination uses the document scroll, never an inner scrolling list. A spell from several books is one card with a
 * menu of its versions: the one the character has, else of its rules (`rules`), else the reader's own pick.
 */
export function SpellBrowser({ entries, label, rules }: { entries: SpellEntry[]; label: string; rules?: Omit<VersionRules, "rulesOf"> }) {
  const id = useId();
  const rulesOf = useRulesOfBook();
  const [books] = useState(preferredBooks);
  // the versions chosen in the menus, by spell
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const [school, setSchool] = useState("");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(0);
  const schools = [...new Set(entries.map((e) => e.figures?.school).filter((s): s is string => !!s))].sort();
  const sources = [...new Set(entries.flatMap((e) => e.sources ?? (e.source ? [e.source] : [])))].sort();
  const levels = [...new Set(entries.map((e) => e.figures?.level).filter((l): l is number => l != null))].sort((a, b) => a - b);
  const visible = entries.filter(
    (e) =>
      (!query.trim() || e.name.toLowerCase().includes(query.trim().toLowerCase())) &&
      (!level || String(e.figures?.level) === level) &&
      (!school || e.figures?.school === school) &&
      (!source || e.source === source || e.sources?.includes(source)),
  );
  // grouped after the filters, so a card shows a version they left
  const groups = groupVersions(visible, { rules: { ...rules, rulesOf }, books });
  const pages = Math.max(1, Math.ceil(groups.length / 8));
  const current = Math.min(page, pages - 1);
  function change(update: () => void) {
    update();
    setPage(0);
  }
  function move(next: number) {
    setPage(next);
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }
  return (
    <div className="spell-browser space-y-3" id={id} style={{ scrollMarginTop: "6rem" }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm sm:col-span-3">
          Search {label}
          <Input className="mt-1" value={query} onChange={(e) => change(() => setQuery(e.target.value))} placeholder="Spell name…" />
        </label>
        <label className="min-w-0 text-sm">
          Spell level
          <select value={level} onChange={(e) => change(() => setLevel(e.target.value))}>
            <option value="">All levels</option>
            {levels.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? "Cantrips" : `${ordinal(n)} level`}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-sm">
          School
          <select value={school} onChange={(e) => change(() => setSchool(e.target.value))}>
            <option value="">All schools</option>
            {schools.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-sm">
          Source
          <select value={source} onChange={(e) => change(() => setSource(e.target.value))}>
            <option value="">All sources</option>
            {sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p role="status">
          {groups.length} {groups.length === 1 ? "spell" : "spells"}
          {groups.length > 8 ? ` · Page ${current + 1} of ${pages}` : ""}
        </p>
        {(query || level || school || source) && (
          <Button
            variant="ghost"
            onClick={() =>
              change(() => {
                setQuery("");
                setLevel("");
                setSchool("");
                setSource("");
              })
            }
          >
            Clear filters
          </Button>
        )}
      </div>
      {groups.length ? (
        <div className="grid items-start gap-3 xl:grid-cols-2">
          {groups.slice(current * 8, (current + 1) * 8).map(({ option, versions }) => {
            if (versions.length === 1) return <SpellCard key={option.id} entry={option} />;
            const key = versionKey(option);
            const entry = versions.find((v) => v.id === chosen[key]) ?? option;
            return (
              <SpellCard
                key={key}
                entry={entry}
                versions={{
                  all: versions,
                  rulesOf,
                  onChange: (to) => {
                    setChosen((was) => ({ ...was, [key]: to }));
                    rememberBook(versions.find((v) => v.id === to)?.source);
                  },
                }}
              />
            );
          })}
        </div>
      ) : (
        <p className="rounded-lg bg-muted p-4 text-sm">No spells match these filters. Try another search or clear the filters.</p>
      )}
      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-between gap-2" aria-label={`${label} pages`}>
          <Button variant="outline" disabled={current === 0} onClick={() => move(current - 1)}>
            Previous
          </Button>
          <span className="text-sm">
            {current + 1} / {pages}
          </span>
          <Button variant="outline" disabled={current === pages - 1} onClick={() => move(current + 1)}>
            Next
          </Button>
        </nav>
      )}
    </div>
  );
}
