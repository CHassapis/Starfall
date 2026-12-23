/**
 * Renders 5etools "entries" (nested JSON of paragraphs, named sections, lists, tables, insets, read-aloud boxes,
 * quotes, pictures and stat blocks, with {@tag} markup in the text) as the app's own themed components.
 * Written for this app; it follows the data's structure, not 5etools' renderer.
 */
import { Fragment, useContext, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { TAG_CATEGORY } from "@/lib/lore/categories";
import { imageUrl, tagKey } from "@/lib/lore/data";
import { parseDice, roll } from "@/lib/lore/dice";
import { spellGroups } from "@/lib/lore/monster-text";
import { parseTags, plainTagText, stripTags, type TagNode } from "@/lib/lore/tags";
import { cn } from "@/lib/utils";
import { showRoll } from "./dice-toast";
import { LoreLink } from "./lore-link";
import { EmbeddedEntry } from "./embedded-entry";
import { HeadingLevel, RenderContext, useLoreRender, type LoreRenderContext } from "./render-context";

import { useUnits } from "@/components/units-provider";
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export function LoreRenderProvider({ value, children }: { value: LoreRenderContext; children: ReactNode }) {
  return <RenderContext.Provider value={value}>{children}</RenderContext.Provider>;
}

// ---------------------------------------------------------------- inline text

/** Text with {@tag} markup. */
export function RichText({ text }: { text: string }) {
  return <>{parseTags(text).map((n, i) => (typeof n === "string" ? <Fragment key={i}>{n}</Fragment> : <Tag key={i} node={n} />))}</>;
}

function DiceTag({ expression, label, title }: { expression: string; label: ReactNode; title: string }) {
  const parsed = parseDice(expression);
  if (!parsed) return <span className="font-medium">{label}</span>;
  return (
    <button
      type="button"
      className="rounded-sm font-medium text-primary-text underline decoration-primary-text/40 decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-ring"
      title={`Roll ${expression}`}
      onClick={() => showRoll(title, expression, roll(parsed))}
    >
      {label}
    </button>
  );
}

function Tag({ node }: { node: TagNode }) {
  const { meta, book } = useLoreRender();
  const [a = "", b = ""] = node.args;
  switch (node.tag) {
    case "b":
    case "bold":
      return <strong><RichText text={node.text} /></strong>;
    case "i":
    case "italic":
      return <em><RichText text={node.text} /></em>;
    case "u":
    case "underline":
    case "u2":
    case "underlineDouble":
      return <u><RichText text={node.text} /></u>;
    case "s":
    case "strike":
    case "s2":
    case "strikeDouble":
      return <s><RichText text={node.text} /></s>;
    case "sup":
      return <sup><RichText text={node.text} /></sup>;
    case "sub":
      return <sub><RichText text={node.text} /></sub>;
    case "code":
    case "kbd":
      return <code className="rounded bg-muted px-1 font-mono text-[0.9em]">{node.text}</code>;
    case "note":
      return <span className="italic text-muted-foreground"><RichText text={node.text} /></span>;
    case "color":
    case "highlight":
    case "style":
    case "font":
    case "help":
    case "comic":
    case "comicH1":
    case "comicH2":
    case "comicH3":
    case "comicH4":
    case "comicNote":
    case "tip":
      return <RichText text={a} />;
    case "footnote":
      return (
        <>
          <RichText text={a} />
          {b && <sup className="ml-0.5 text-muted-foreground" title={b}>*</sup>}
        </>
      );
    case "atk":
    case "atkr":
    case "h":
    case "m":
    case "hom":
    case "actSave":
    case "actSaveFail":
    case "actSaveFailBy":
    case "actSaveSuccess":
    case "actSaveSuccessOrFail":
    case "actTrigger":
    case "actResponse":
      return <em>{plainTagText(node)}</em>;
    case "hit":
    case "d20":
      return <DiceTag expression={`1d20${/^\s*[-+]/.test(a) ? a : `+${a}`}`} label={<RichText text={plainTagText(node)} />} title="d20" />;
    case "dice":
    case "damage":
    case "autodice":
      return <DiceTag expression={a} label={<RichText text={plainTagText(node)} />} title={node.tag === "damage" ? "Damage" : "Roll"} />;
    case "scaledice":
    case "scaledamage":
      return <DiceTag expression={node.args[2] || a} label={plainTagText(node)} title="Roll" />;
    case "chance":
      return <DiceTag expression="1d100" label={plainTagText(node)} title={`Chance (${a} or under)`} />;
    case "recharge":
      return <DiceTag expression="1d6" label={plainTagText(node)} title={`Recharge (${a || 6}${a && a !== "6" ? "–6" : ""})`} />;
    case "link":
      return (
        <a href={b} target="_blank" rel="noopener noreferrer" className="text-primary-text underline underline-offset-2">
          {a}
        </a>
      );
    case "book":
    case "adventure": {
      const id = b;
      const chapter = node.args[2];
      const header = node.args[3];
      const to = `/lore/${node.tag === "book" ? "books" : "adventures"}/${encodeURIComponent(id.toLowerCase())}${chapter ? `?ch=${chapter}` : ""}${header ? `#${encodeURIComponent(header)}` : ""}`;
      return id ? <Link to={to} className="text-primary-text underline-offset-2 hover:underline"><RichText text={a} /></Link> : <RichText text={a} />;
    }
    case "area": {
      const id = b;
      const chapter = book && id ? book.chapterOf?.(id) : undefined;
      const label = <RichText text={plainTagText(node)} />;
      if (!book || chapter === undefined) return <span className="font-medium">{label}</span>;
      return (
        <Link to={`/lore/${book.kind}/${encodeURIComponent(book.id)}?ch=${chapter}#e-${encodeURIComponent(id)}`} className="text-primary-text underline-offset-2 hover:underline">
          {label}
        </Link>
      );
    }
    default: {
      const category = TAG_CATEGORY[node.tag];
      const shown = <RichText text={plainTagText(node)} />;
      if (!category) return shown;
      const key = tagKey(meta, node.tag, a, b, node.args[2]);
      if (!meta.categories[category]) return <span className="underline decoration-muted-foreground/40 decoration-dotted underline-offset-4">{shown}</span>;
      return (
        <LoreLink category={category} k={key}>
          {shown}
        </LoreLink>
      );
    }
  }
}

// ---------------------------------------------------------------- blocks

/** `depth` is how the heading looks (0 to 2), `level` which heading it is for the page's outline. */
function Heading({ depth, level, id, children }: { depth: number; level: number; id?: string; children: ReactNode }) {
  const Tag = `h${Math.min(level, 6)}` as "h2" | "h3" | "h4" | "h5" | "h6";
  const look = depth <= 0 ? "mt-6 text-2xl tracking-wide" : depth === 1 ? "mt-5 text-xl tracking-wide" : "mt-4 text-lg";
  return (
    <Tag id={id ? `e-${id}` : undefined} className={cn("scroll-mt-20 font-heading first:mt-0", look)}>
      {children}
    </Tag>
  );
}

/** A list of entries. depth 0 is a book's chapter level; named entries deeper than 2 run into their first paragraph. */
export function Entries({ entries, depth = 0 }: { entries: unknown; depth?: number }) {
  return (
    <>
      {asArray(entries).map((e, i) => (
        <Entry key={i} entry={e} depth={depth} />
      ))}
    </>
  );
}

function Paragraph({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("my-2 leading-relaxed first:mt-0 last:mb-0", className)}>{children}</p>;
}

/** A name that runs into its text: it ends in a full stop, unless it ends in a mark of its own or asks for none. */
const runInName = (name: string, dot: unknown = true) => (dot === false || /[.,!?;:"]$/.test(name) ? name : `${name}.`);

/** A named entry from depth 3 on: its name in bold italics, running into the first paragraph. */
function RunIn({ name, entries, id, dot }: { name: string; entries: unknown; id?: string; dot?: unknown }) {
  const list = asArray(entries);
  const [first, ...rest] = list;
  const lead = (
    <strong className="font-semibold italic">
      <RichText text={runInName(name, dot)} />
    </strong>
  );
  return (
    <div id={id ? `e-${id}` : undefined} className="my-2 scroll-mt-20">
      {typeof first === "string" ? (
        <Paragraph>
          {lead} <RichText text={first} />
        </Paragraph>
      ) : (
        <>
          <Paragraph>{lead}</Paragraph>
          {first !== undefined && <Entry entry={first} depth={3} />}
        </>
      )}
      <Entries entries={rest} depth={3} />
    </div>
  );
}

export function Entry({ entry, depth = 0 }: { entry: unknown; depth?: number }): ReactNode {
  const under = useContext(HeadingLevel);
  if (typeof entry === "string") return <Paragraph><RichText text={entry} /></Paragraph>;
  if (typeof entry === "number") return <Paragraph>{entry}</Paragraph>;
  if (!isObj(entry)) return null;
  const type = str(entry.type) ?? "entries";
  const name = str(entry.name);
  const id = str(entry.id);

  switch (type) {
    case "section":
    case "entries":
    case "chapter": {
      if (!name) return <Entries entries={entry.entries} depth={depth} />;
      if (depth >= 3) return <RunIn name={name} entries={entry.entries} id={id} />;
      const look = type === "section" ? Math.min(depth, 0) : depth;
      const level = under === null ? Math.max(0, look) + 2 : under + 1;
      return (
        <section>
          <Heading depth={look} level={level} id={id}>
            <RichText text={name} />
          </Heading>
          <HeadingLevel.Provider value={level}>
            <Entries entries={entry.entries} depth={depth + 1} />
          </HeadingLevel.Provider>
        </section>
      );
    }
    case "inset":
    case "variant":
    case "variantInner":
      return (
        <aside id={id ? `e-${id}` : undefined} className="my-4 scroll-mt-20 rounded-md border bg-muted/40 px-4 py-3 text-[0.95em]">
          {name && <p className="mb-1.5 font-heading text-base">{type === "variant" ? `Variant: ` : ""}<RichText text={name} /></p>}
          <Entries entries={entry.entries} depth={3} />
        </aside>
      );
    case "insetReadaloud":
      return (
        <aside id={id ? `e-${id}` : undefined} className="my-4 scroll-mt-20 rounded-r-md border-l-4 border-primary/60 bg-primary/5 px-4 py-3 font-serif text-[0.95em] leading-relaxed">
          {name && <p className="mb-1.5 font-heading text-base">{name}</p>}
          <Entries entries={entry.entries} depth={3} />
        </aside>
      );
    case "actions":
    case "variantSub":
      return name ? <RunIn name={name} entries={entry.entries} id={id} /> : <Entries entries={entry.entries} depth={3} />;
    case "quote":
      return (
        <figure className="my-4 border-l-2 pl-4 italic text-muted-foreground">
          <blockquote>
            <Entries entries={entry.entries} depth={3} />
          </blockquote>
          {(asArray(entry.by).length > 0 || str(entry.from)) && (
            <figcaption className="mt-1 text-right text-sm not-italic">
              — <RichText text={asArray(entry.by).map(String).join(", ")} />
              {str(entry.from) && <>{asArray(entry.by).length > 0 && ", "}<em><RichText text={str(entry.from)!} /></em></>}
            </figcaption>
          )}
        </figure>
      );
    case "list":
      return <List entry={entry} />;
    case "item":
    case "itemSub":
    case "itemSpell":
      return name ? <RunIn name={name} entries={entry.entries ?? entry.entry} dot={entry.nameDot} /> : <Entries entries={entry.entries ?? entry.entry} depth={depth} />;
    case "table":
      return (
        <>
          <Entries entries={entry.intro} depth={3} />
          <Table table={entry} />
          <Entries entries={entry.outro} depth={3} />
        </>
      );
    case "tableGroup":
      return (
        <>
          {asArray(entry.tables).map((t, i) => (
            <Table key={i} table={t as Obj} />
          ))}
        </>
      );
    case "image":
      return <Picture image={entry} />;
    case "gallery":
      return (
        <div className="my-4">
          {name && <p className="mb-2 font-heading text-base"><RichText text={name} /></p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {asArray(entry.images).map((im, i) => (
              <Picture key={i} image={im as Obj} small />
            ))}
          </div>
        </div>
      );
    case "hr":
      return <hr className="my-4" />;
    case "inline":
    case "inlineBlock":
      return <Sentence parts={asArray(entry.entries)} />;
    case "link":
      return <Paragraph><InlineEntry entry={entry} /></Paragraph>;
    case "dice":
    case "bonus":
    case "bonusSpeed":
      return <Paragraph><InlineEntry entry={entry} /></Paragraph>;
    case "abilityDc":
    case "abilityAttackMod":
    case "abilityGeneric":
      return <AbilityBox entry={entry} />;
    case "options":
      return <Entries entries={entry.entries} depth={Math.max(depth, 3)} />;
    case "flowchart":
    case "flowBlock":
      return (
        <div className="my-3 rounded-md border px-4 py-3">
          {name && <p className="mb-1 font-heading">{name}</p>}
          <Entries entries={entry.entries ?? entry.blocks} depth={3} />
        </div>
      );
    case "statblock":
    case "statblockInline":
      return <EmbeddedEntry entry={entry} />;
    case "refClassFeature":
    case "refSubclassFeature":
    case "refOptionalfeature": {
      const ref = str(entry.classFeature) ?? str(entry.subclassFeature) ?? str(entry.optionalfeature) ?? "";
      return <Paragraph className="font-medium">{ref.split("|")[0]}</Paragraph>;
    }
    case "attack":
      return (
        <Paragraph>
          <em>{({ MW: "Melee Weapon Attack:", RW: "Ranged Weapon Attack:", MS: "Melee Spell Attack:", RS: "Ranged Spell Attack:" } as Record<string, string>)[str(entry.attackType) ?? ""] ?? "Attack:"}</em>{" "}
          {asArray(entry.attackEntries).map((e, i) => (typeof e === "string" ? <RichText key={i} text={e} /> : null))} <em>Hit:</em>{" "}
          {asArray(entry.hitEntries).map((e, i) => (typeof e === "string" ? <RichText key={i} text={e} /> : null))}
        </Paragraph>
      );
    case "spellcasting":
      return <Spellcasting entry={entry} />;
    case "wrapper":
      return <Entries entries={entry.wrappeds ?? entry.wrapped} depth={depth} />;
    case "homebrew":
      return null;
    default:
      if (entry.entries) return name ? <RunIn name={name} entries={entry.entries} id={id} /> : <Entries entries={entry.entries} depth={depth} />;
      if (entry.entry) return <Entry entry={entry.entry} depth={depth} />;
      return null;
  }
}

const INLINE_TYPES = new Set(["link", "dice", "bonus", "bonusSpeed", "inline"]);
const isInline = (e: unknown): boolean => typeof e === "string" || (isObj(e) && INLINE_TYPES.has(String(e.type)));

/** A paragraph put together from parts, broken where a block (a list) stands between them. */
function Sentence({ parts }: { parts: unknown[] }) {
  const runs: unknown[][] = [];
  for (const part of parts) {
    const last = runs.at(-1);
    if (last && isInline(part) && isInline(last[0])) last.push(part);
    else runs.push([part]);
  }
  return (
    <>
      {runs.map((run, i) =>
        isInline(run[0]) ? (
          <Paragraph key={i}>
            {run.map((e, j) => (
              <InlineEntry key={j} entry={e} />
            ))}
          </Paragraph>
        ) : (
          <Entry key={i} entry={run[0]} depth={3} />
        ),
      )}
    </>
  );
}

/** Entries that sit inside a sentence (an "inline" entry's parts). */
function InlineEntry({ entry }: { entry: unknown }) {
  const u = useUnits();
  if (typeof entry === "string") return <RichText text={entry} />;
  if (!isObj(entry)) return null;
  switch (entry.type) {
    case "link": {
      const href = entry.href as Obj | undefined;
      const url = href?.type === "external" ? str(href.url) : undefined;
      return url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary-text underline underline-offset-2">
          {str(entry.entry) ?? str(entry.text)}
        </a>
      ) : (
        <span>{str(entry.entry) ?? str(entry.text)}</span>
      );
    }
    case "dice": {
      const toRoll = asArray(entry.toRoll) as Obj[];
      const expression = toRoll.map((d) => `${d.number ?? 1}d${d.faces}${d.modifier ? `${Number(d.modifier) >= 0 ? "+" : ""}${d.modifier}` : ""}`).join("+");
      return <DiceTag expression={expression} label={expression} title="Roll" />;
    }
    case "bonus":
      return <>{Number(entry.value) >= 0 ? "+" : ""}{String(entry.value)}</>;
    case "bonusSpeed":
      return <>{Number(entry.value) >= 0 ? "+" : ""}{u.units === "metric" ? u.distance(Number(entry.value)) : `${String(entry.value)} ft.`}</>;
    default:
      return <Entries entries={entry.entries} depth={3} />;
  }
}

function List({ entry }: { entry: Obj }) {
  const style = str(entry.style) ?? "";
  const columns = typeof entry.columns === "number" ? entry.columns : 1;
  const bare = style.includes("list-no-bullets") || style.includes("list-hang");
  const Tag = style.includes("decimal") ? "ol" : "ul";
  const name = str(entry.name);
  const list = (
    <Tag
      start={Tag === "ol" && typeof entry.start === "number" ? entry.start : undefined}
      className={cn(
        "my-2 space-y-1 pl-5",
        bare ? "list-none pl-0" : Tag === "ol" ? "list-decimal" : "list-disc",
        columns > 1 && "sm:columns-2 sm:gap-8 lg:columns-3",
      )}
    >
      {asArray(entry.items).map((item, i) => (
        <li key={i} className="break-inside-avoid leading-relaxed">
          {typeof item === "string" ? (
            <RichText text={item} />
          ) : isObj(item) && (item.type === "item" || item.type === "itemSub" || item.type === "itemSpell") ? (
            <ListItem item={item} />
          ) : (
            <Entry entry={item} depth={3} />
          )}
        </li>
      ))}
    </Tag>
  );
  if (!name) return list;
  return (
    <div className="my-2">
      <p className="font-semibold">
        <RichText text={name} />
      </p>
      {list}
    </div>
  );
}

function ListItem({ item }: { item: Obj }) {
  const name = str(item.name);
  const body = asArray(item.entries ?? item.entry);
  const [first, ...rest] = body;
  return (
    <>
      {name && (
        <strong className="font-semibold">
          <RichText text={runInName(name, item.nameDot)} />{" "}
        </strong>
      )}
      {typeof first === "string" ? <RichText text={first} /> : first !== undefined ? <Entry entry={first} depth={3} /> : null}
      <Entries entries={rest} depth={3} />
    </>
  );
}

/** The numbers of a roll that give a table row: "7", "01–04". */
function rollText(roll: Obj): string {
  const n = (v: unknown) => String(v).padStart(roll.pad ? 2 : 0, "0");
  if (roll.exact !== undefined) return n(roll.exact);
  return `${n(roll.min)}${roll.max !== undefined && roll.max !== roll.min ? `–${n(roll.max)}` : ""}`;
}

function cellText(cell: unknown): ReactNode {
  if (typeof cell === "string") return <RichText text={cell} />;
  if (typeof cell === "number") return String(cell);
  if (!isObj(cell)) return null;
  // the book's own words for a roll ("4 or lower") stand in place of its numbers
  if (cell.type === "cell" || cell.type === "cellHeader") return cell.entry !== undefined ? cellText(cell.entry) : isObj(cell.roll) ? rollText(cell.roll) : null;
  return <Entry entry={cell} depth={3} />;
}

/** How many columns a cell covers. */
const spanOf = (cell: unknown): number => (isObj(cell) && typeof cell.width === "number" ? cell.width : 1);

function Table({ table }: { table: Obj }) {
  // most tables have one row of headings; some group columns under a heading above it
  const headings = Array.isArray(table.colLabelRows) ? (table.colLabelRows as unknown[]).map(asArray) : [asArray(table.colLabels)];
  const columns = Math.max(0, ...headings.map((row) => row.reduce((n: number, c) => n + spanOf(c), 0)));
  const styles = asArray(table.colStyles).map((s) => String(s));
  const align = (i: number) => (styles[i]?.includes("text-center") ? "text-center" : styles[i]?.includes("text-right") ? "text-right" : "text-left");
  const rows = asArray(table.rows);
  return (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        {str(table.caption) && (
          <caption className="mb-1 text-left font-heading text-base">
            <RichText text={str(table.caption)!} />
          </caption>
        )}
        {columns > 0 && (
          <thead>
            {headings.map((row, r) => (
              <tr key={r} className={cn(r === headings.length - 1 && "border-b")}>
                {row.map((l, i) =>
                  // a column the book gives no heading gets an empty cell: an empty heading would be read out as one
                  l === "" ? (
                    <td key={i} />
                  ) : (
                    <th key={i} scope={spanOf(l) > 1 ? "colgroup" : "col"} colSpan={spanOf(l) > 1 ? spanOf(l) : undefined} className={cn("px-2 py-1.5 font-semibold", spanOf(l) > 1 ? "text-center" : align(i))}>
                      {cellText(l)}
                    </th>
                  ),
                )}
              </tr>
            ))}
          </thead>
        )}
        <tbody>
          {rows.map((row, r) => {
            const cells = isObj(row) && row.type === "row" ? asArray(row.row) : asArray(row);
            return (
              <tr key={r} className="even:bg-muted/40">
                {cells.map((c, i) => (
                  <td key={i} className={cn("px-2 py-1.5 align-top", align(i))}>
                    {cellText(c)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {asArray(table.footnotes).length > 0 && (
        <div className="mt-1 text-xs text-muted-foreground">
          <Entries entries={table.footnotes} depth={3} />
        </div>
      )}
    </div>
  );
}

/** A picture from the image repository, loaded only when it scrolls near, and left out when it is missing. */
export function Picture({ image, small = false }: { image: Obj; small?: boolean }) {
  const { meta } = useLoreRender();
  const [failed, setFailed] = useState(false);
  const url = imageUrl(meta, image.href);
  if (!url || failed) return null;
  const title = str(image.title);
  const width = typeof image.width === "number" ? image.width : undefined;
  const height = typeof image.height === "number" ? image.height : undefined;
  return (
    <figure className={cn("my-4", small ? "" : "flex flex-col items-center")}>
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={title ? undefined : "The picture in full"} className="block">
        <img
          src={url}
          alt={str(image.altText) ?? (title ? stripTags(title) : "")}
          loading="lazy"
          decoding="async"
          width={width}
          height={height}
          onError={() => setFailed(true)}
          className={cn("h-auto max-w-full rounded-md", small ? "max-h-48 w-full object-cover" : "max-h-[32rem] w-auto")}
        />
      </a>
      {(title || str(image.credit)) && (
        <figcaption className="mt-1 text-center text-xs text-muted-foreground">
          {title && <RichText text={title} />}
          {str(image.credit) && <span className="block">Art: <RichText text={str(image.credit)!} /></span>}
        </figcaption>
      )}
    </figure>
  );
}

const ABILITY: Record<string, string> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma", spellcasting: "spellcasting ability" };

function AbilityBox({ entry }: { entry: Obj }) {
  const name = str(entry.name) ?? "";
  const choices = asArray(entry.attributes).map((a) => ABILITY[String(a)] ?? String(a));
  const abilities = choices.length ? `${choices.join(" or ")} modifier${choices.length > 1 ? " (your choice)" : ""}` : "";
  const text =
    entry.type === "abilityDc"
      ? `${name} save DC = 8 + your proficiency bonus + your ${abilities}`
      : entry.type === "abilityAttackMod"
        ? `${name} attack modifier = your proficiency bonus + your ${abilities}`
        : `${name ? `${name} = ` : ""}${[str(entry.entry) ?? str(entry.text), abilities].filter(Boolean).join(" ")}`;
  return <p className="mx-auto my-3 w-fit rounded-md border px-3 py-1.5 text-center text-sm font-medium"><RichText text={text} /></p>;
}

/** A creature's spellcasting: its intro, then its lists of spells by how often it casts them, or by level. */
function Spellcasting({ entry }: { entry: Obj }) {
  return (
    <div className="my-2">
      <RunIn name={str(entry.name) ?? "Spellcasting"} entries={asArray(entry.headerEntries)} />
      {spellGroups(entry).length > 0 && (
        <ul className="my-1 list-none space-y-0.5 pl-4 text-[0.95em]">
          {spellGroups(entry).map((g) => (
            <li key={g.label}>
              {g.label}:{" "}
              {g.spells.length === 0
                ? "—"
                : g.spells.map((spell, i) => (
                    <Fragment key={i}>
                      {i > 0 && ", "}
                      <RichText text={spell} />
                    </Fragment>
                  ))}
            </li>
          ))}
        </ul>
      )}
      <Entries entries={entry.footerEntries} depth={3} />
    </div>
  );
}
