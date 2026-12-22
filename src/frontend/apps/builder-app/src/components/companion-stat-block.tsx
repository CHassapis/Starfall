/**
 * A character's Aurora companion as a stat block: the server's figures (AC, hit points, speeds, proficiency bonus),
 * the stat block's words and its traits' and actions' texts, read from the companion element's setters.
 */
import { useQuery } from "@tanstack/react-query";
import DOMPurify from "dompurify";
import { apiClient } from "@/lib/api-client";
import type { SheetCompanion } from "@/lib/rules/companions";

interface Entry {
  id: string;
  name: string;
  description: string;
  sheet: { alt: string | null } | null;
}

/** The traits' and actions' elements, by their Aurora ids (in the stat block's order). */
function useCompanionParts(auroraIds: string[]) {
  return useQuery({
    queryKey: ["companion-parts", auroraIds.join(",")],
    enabled: auroraIds.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      const { elements } = await apiClient.post<{ ids: string[] }, { elements: Record<string, string> }>("/api/elements/aurora-lookup", { ids: auroraIds });
      const ids = auroraIds.map((a) => elements[a]).filter(Boolean);
      if (!ids.length) return new Map<string, Entry>();
      const { entries } = await apiClient.get<{ entries: Entry[] }>(`/api/elements/compendium/batch?ids=${ids.join(",")}`);
      const byId = new Map(entries.map((e) => [e.id, e]));
      return new Map(auroraIds.flatMap((a) => (elements[a] && byId.get(elements[a]) ? [[a, byId.get(elements[a])!] as const] : [])));
    },
  });
}

function Line({ label, value }: { label: string; value: string | number | null }) {
  if (value === null || value === "") return null;
  return (
    <p className="text-sm">
      <span className="font-semibold">{label}</span> {value}
    </p>
  );
}

export function CompanionStatBlock({ companion: c }: { companion: SheetCompanion }) {
  const parts = useCompanionParts([...c.traitIds, ...c.actionIds]);
  const section = (title: string, ids: string[]) => {
    const found = ids.map((id) => parts.data?.get(id)).filter((e): e is Entry => !!e);
    if (!found.length) return null;
    return (
      <div className="mt-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
        {found.map((e) => (
          <div key={e.id} className="mt-1">
            <p className="text-sm font-medium">{e.sheet?.alt || e.name}</p>
            <div className="text-sm text-muted-foreground [&_p]:my-1" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(e.description, { FORBID_ATTR: ["style"] }) }} />
          </div>
        ))}
      </div>
    );
  };
  return (
    <div className="rounded-lg bg-muted p-3">
      <p className="font-medium">{c.name}</p>
      {c.kind && <p className="text-sm italic text-muted-foreground">{c.kind}</p>}
      <div className="mt-1 space-y-0.5">
        <Line label="AC" value={c.armorClass} />
        <Line label="Hit Points" value={c.hitPoints} />
        <Line label="Speed" value={c.speed} />
        <Line label="Proficiency Bonus" value={c.proficiencyBonus ? `+${c.proficiencyBonus}` : null} />
        <Line label="Resistances" value={c.resistances} />
        <Line label="Immunities" value={c.immunities} />
        <Line label="Condition Immunities" value={c.conditionImmunities} />
        <Line label="Senses" value={c.senses} />
        <Line label="Languages" value={c.languages} />
      </div>
      {section("Traits", c.traitIds)}
      {section("Actions", c.actionIds)}
    </div>
  );
}
