import { CheckIcon, ChevronsUpDownIcon, InfoIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { RulesTag, VersionToggle } from "@/components/version-toggle";
import { facetValues, pickerOptions, toggleFacet, unavailableCount, type Facet, type FacetSelection } from "@/lib/rules/option-filters";
import { preferredBooks, rememberBook } from "@/lib/preferred-books";
import { groupVersions, hasVersions, toggleRow, versionLines, type VersionRules } from "@/lib/rules/version-groups";
import { cn } from "@/lib/utils";

export type SearchSelectOption = {
  id: string;
  name: string;
  hint?: string | null;
  disabled?: boolean;
  /** The book it is from: options of one name from several books share a row (their versions). */
  source?: string | null;
  /** Its values per filter group (see the list's facets): level, school… */
  facets?: Record<string, string[]>;
  /** What it is, in a few words, for the details strip ("3rd-level evocation"). */
  kind?: string | null;
  /** Its figures, for the details strip (casting time, range…). */
  details?: { label: string; value: string }[];
  /** What it needs, for the details strip ("Wizard Level 5"). */
  needs?: string | null;
  /** What it asks for that Starfall cannot check: listed like the others, taken on the DM's word (onTakeAnyway). */
  askDm?: string | null;
};

// long lists (all spells, all feats) render the first matches only; typing narrows them down
const MAX_SHOWN = 200;

/**
 * A dropdown with a search box, like Aurora's selection lists: type to filter, arrows + Enter to pick.
 * Options are usually loaded when the list opens (see onOpenChange). onHighlight reports the option under the
 * mouse or keyboard so a description panel can follow along.
 */
export function SearchSelect({
  value,
  valueLabel,
  valueHint,
  options,
  loading,
  placeholder = "Choose…",
  disabled,
  className,
  onOpenChange,
  onSelect,
  onTakeAnyway,
  onClear,
  onHighlight,
  facets,
  rules,
}: {
  value?: string | null;
  valueLabel?: string | null;
  valueHint?: string | null;
  options?: SearchSelectOption[];
  loading?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  onOpenChange?: (open: boolean) => void;
  onSelect: (id: string) => void;
  /**
   * Taking an option on the DM's word (the caller confirms it and the server keeps a note of it): one the character does
   * not meet the requirements of, offered under it when it is highlighted, or one only the DM can tell about.
   */
  onTakeAnyway?: (id: string) => void;
  onClear?: () => void;
  onHighlight?: (id: string | null) => void;
  /** Filter groups for its options (spells: level, school, casting, tags); chips show for the groups that tell them apart. */
  facets?: Facet[];
  /** The character's rules: which version of a thing from several books its row shows (useVersionRules). */
  rules?: VersionRules;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [selection, setSelection] = useState<FacetSelection>({});
  // only the options the character can take now (or the DM can allow), unless the player asks to see all of them (what
  // a later level brings, why one is out of reach); the unavailable ones stay disabled either way, the server refuses
  // them too
  const [showAll, setShowAll] = useState(false);
  const [showFilters, setShowFilters] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  // a search box that drives a grid (ARIA's combobox with a grid): the rows hold buttons, which an option may not
  const listId = useId();
  const rowId = (row: number) => `${listId}-${row}`;
  const label = placeholder.replace(/…$/, "");

  const groups = useMemo(
    () => (facets ?? []).map((facet) => ({ facet, values: facetValues(options ?? [], facet) })).filter((g) => g.values.length > 0),
    [facets, options],
  );
  const ticked = Object.values(selection).reduce((n, v) => n + v.length, 0);
  const unavailable = useMemo(() => unavailableCount(options ?? [], value), [options, value]);
  const hasFilters = groups.length > 0;
  const hasDetails = useMemo(() => (options ?? []).some((o) => o.details?.length || o.kind || o.needs), [options]);

  const filtered = useMemo(() => pickerOptions(options ?? [], query, selection, showAll, value), [options, query, selection, showAll, value]);
  // one row for each thing, whatever number of books have it; the open rows show every version
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [books, setBooks] = useState<readonly string[]>([]);
  const lines = useMemo(
    () => versionLines(groupVersions(filtered.map((o) => (o.id === value ? { ...o, picked: true } : o)), { rules, books }), opened),
    [filtered, value, rules, books, opened],
  );
  const shownLines = useMemo(() => lines.slice(0, MAX_SHOWN), [lines]);
  const shown = useMemo(() => shownLines.map((l) => l.option), [shownLines]);

  // start on the current pick when the list opens or its options arrive; when they arrive again (the character was worked
  // out anew meanwhile) the highlight stays on the option the player was at
  const highlighted = useRef<string | null>(null);
  useEffect(() => {
    const at = (id?: string | null) => (id ? shown.findIndex((o) => o.id === id) : -1);
    if (open) setActive(Math.max(0, at(highlighted.current) >= 0 ? at(highlighted.current) : at(value)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options]);

  const activeId = open ? (shown[active]?.id ?? null) : null;
  useEffect(() => {
    highlighted.current = activeId;
    onHighlight?.(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      setQuery("");
      setSelection({});
      setShowAll(false);
      setOpened(new Set());
    } else {
      setBooks(preferredBooks());
      // the chips start open on a wide screen and folded on a phone, where the list needs the room
      setShowFilters(typeof window === "undefined" || window.matchMedia("(min-width: 640px)").matches);
    }
    onOpenChange?.(next);
  }

  function tick(key: string, value: string) {
    setSelection((s) => toggleFacet(s, key, value));
    setActive(0);
  }

  const current = shown[active];

  function pick(option: SearchSelectOption) {
    if (option.disabled && option.id !== value) return;
    if (option.askDm && option.id !== value) return takeAnyway(option);
    // a version chosen over others: its book comes first in the next lists
    if (hasVersions(option, options ?? [])) rememberBook(option.source);
    changeOpen(false);
    if (option.id !== value) onSelect(option.id);
  }

  function takeAnyway(option: SearchSelectOption) {
    changeOpen(false);
    onTakeAnyway?.(option.id);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && shownLines[active]?.versions > 1 && e.currentTarget.value.length === 0) {
      // (with a search typed the arrows move in the text)
      e.preventDefault();
      setOpened((was) => toggleRow(was, shownLines[active].option, e.key === "ArrowRight"));
    } else if (e.key === "Enter" && shown[active]) {
      e.preventDefault();
      pick(shown[active]);
    }
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border bg-background px-3 text-left text-sm shadow-xs transition-colors hover:bg-muted/50 disabled:pointer-events-none disabled:opacity-50",
            !valueLabel && "border-dashed",
            className,
          )}
        >
          <span className="min-w-0 truncate">
            {valueLabel ? (
              <>
                {valueLabel}
                {valueHint && <span className="text-muted-foreground"> · {valueHint}</span>}
              </>
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
          </span>
          <ChevronsUpDownIcon className="size-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        collisionPadding={8}
        // never taller than the room on screen: the search and filters stay in view, the list scrolls
        className={cn(
          "flex max-h-[var(--radix-popover-content-available-height)] w-[var(--radix-popover-trigger-width)] min-w-72 max-w-[calc(100vw-2rem)] flex-col p-0",
          // a list with filters needs room for chips and rows: asking for it makes the list open upward near the bottom
          hasFilters && "min-h-[min(24rem,calc(100dvh-2rem))] max-sm:min-h-[min(16rem,calc(100dvh-2rem))]",
        )}
      >
        <div className="flex shrink-0 items-center gap-2 border-b px-3">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            role="combobox"
            aria-label={`${label}: search`}
            aria-autocomplete="list"
            aria-haspopup="grid"
            aria-expanded={shown.length > 0}
            aria-controls={shown.length > 0 ? listId : undefined}
            aria-activedescendant={current ? rowId(active) : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search…"
            className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {hasFilters && (
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={cn(
                "flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted max-sm:min-h-9",
                (showFilters || ticked > 0) && "text-foreground",
              )}
            >
              <SlidersHorizontalIcon className="size-3.5" /> Filters{ticked > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{ticked}</span>}
            </button>
          )}
        </div>
        {unavailable > 0 && (
          // outside the folding filters, so a phone shows it too: the list hides what can't be taken yet
          <label className="flex shrink-0 cursor-pointer items-center gap-1.5 border-b px-3 py-1.5 text-xs text-muted-foreground max-sm:min-h-9">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => {
                setShowAll(e.target.checked);
                setActive(0);
              }}
              className="size-4 accent-primary"
            />
            Show all options ({unavailable} not available yet)
          </label>
        )}
        {hasFilters && showFilters && (
          <div className="flex max-h-44 shrink-0 flex-col gap-1.5 overflow-y-auto border-b px-3 py-2 max-sm:max-h-28">
            {groups.map(({ facet, values }) => (
              <div key={facet.key} className="flex items-center gap-1.5">
                <span className="w-14 shrink-0 text-[11px] uppercase tracking-wide text-muted-foreground">{facet.label}</span>
                <div className="flex min-w-0 gap-1 overflow-x-auto pb-0.5">
                  {values.map((value) => {
                    const on = selection[facet.key]?.includes(value) ?? false;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={on}
                        onClick={() => tick(facet.key, value)}
                        className={cn(
                          "h-7 shrink-0 rounded-full border px-2.5 text-xs whitespace-nowrap max-sm:min-h-9",
                          on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                        )}
                      >
                        {value}
                        <span className="ms-1 text-[10px] opacity-70">{options?.filter((o) => o.facets?.[facet.key]?.includes(value)).length ?? 0}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {ticked > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {ticked > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelection({});
                      setActive(0);
                    }}
                    className="h-7 px-1 text-xs text-muted-foreground underline-offset-2 hover:underline max-sm:min-h-9"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {loading ? (
          <div className="flex justify-center p-4">
            <Spinner className="size-5" />
          </div>
        ) : shown.length === 0 ? (
          <p className="p-4 text-center text-sm text-muted-foreground">{ticked > 0 || query ? "Nothing matches; change the filters or the search." : "No options"}</p>
        ) : (
          <div ref={listRef} id={listId} role="grid" aria-label={label} className="max-h-72 min-h-36 flex-1 overflow-y-auto py-1 max-sm:min-h-24">
            {shownLines.map(({ option, versions, open: versionsOpen }, i) => (
              <div
                key={option.id}
                id={rowId(i)}
                data-index={i}
                role="row"
                aria-selected={option.id === value}
                aria-disabled={option.disabled || undefined}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(option)}
                className={cn(
                  "flex cursor-pointer items-start gap-2 px-3 py-1.5 text-sm",
                  i === active && "bg-muted",
                  option.disabled && "cursor-not-allowed text-muted-foreground",
                  versions === 0 && "border-l-2 border-primary/40 ps-8",
                )}
              >
                <div role="gridcell" className="flex min-w-0 flex-1 items-start gap-2">
                  <CheckIcon className={cn("mt-0.5 size-4 shrink-0", option.id === value ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate">{option.name}</span>
                      {versions !== 1 && rules && <RulesTag rules={rules.rulesOf(option.source)} />}
                    </span>
                    {option.hint && <span className="block truncate text-xs text-muted-foreground">{option.hint}</span>}
                  </span>
                </div>
                {versions > 1 && (
                  <div role="gridcell" className="shrink-0 self-center">
                    <VersionToggle
                      name={option.name}
                      versions={versions}
                      open={versionsOpen}
                      onToggle={() => {
                        setActive(i);
                        setOpened((was) => toggleRow(was, option));
                      }}
                    />
                  </div>
                )}
                {hasDetails && (
                  // on a phone a tap picks, so the details have their own button
                  <div role="gridcell" className="-my-1 -me-2 shrink-0">
                    <button
                      type="button"
                      aria-label={`Details of ${option.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActive(i);
                      }}
                      className={cn("flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-background max-sm:size-9", i === active && "text-foreground")}
                    >
                      <InfoIcon className="size-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {hasDetails && current && (current.kind || current.details?.length || current.needs) && (
          <div aria-live="polite" data-option-details className="max-h-40 shrink-0 overflow-y-auto border-t bg-muted/40 px-3 py-2 text-xs max-sm:max-h-28">
            <p className="font-medium text-foreground">
              {current.name}
              {current.kind && <span className="font-normal text-muted-foreground"> · {current.kind}</span>}
            </p>
            {current.details && current.details.length > 0 && (
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                {current.details.map((d) => (
                  <div key={d.label} className="contents">
                    <dt className="text-muted-foreground">{d.label}</dt>
                    <dd className="min-w-0 break-words">{d.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {current.needs && (
              <p className={cn("mt-1", current.disabled ? "text-destructive" : current.askDm ? "text-[var(--warning)]" : "text-muted-foreground")}>
                Needs {current.needs}
                {current.disabled ? ": not met yet" : current.askDm ? ": ask your DM, Starfall cannot check it" : ": met"}
              </p>
            )}
            {(current.disabled || current.askDm) && current.id !== value && onTakeAnyway && (
              <button
                type="button"
                onClick={() => takeAnyway(current)}
                className="mt-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground max-sm:min-h-9"
              >
                {current.disabled ? "Take it anyway (your DM agreed)…" : "Take it (your DM agreed)…"}
              </button>
            )}
          </div>
        )}
        {lines.length > MAX_SHOWN && (
          <p className="shrink-0 border-t px-3 py-1.5 text-xs text-muted-foreground">
            Showing {MAX_SHOWN} of {lines.length}. Type to narrow down.
          </p>
        )}
        {value && onClear && (
          <button
            type="button"
            onClick={() => {
              changeOpen(false);
              onClear();
            }}
            className="flex w-full shrink-0 items-center gap-2 border-t px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
          >
            <XIcon className="size-4" /> Clear choice
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
