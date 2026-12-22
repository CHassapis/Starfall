import { useQuery } from "@tanstack/react-query";
import { ActivityIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { apiClient } from "@/lib/api-client";

/** One element the report names (GET /api/admin/content-health). */
export interface ContentHealthEntry {
  auroraId: string;
  name: string;
  type: string;
  source: string | null;
  effects: string[];
}

export interface ContentHealth {
  contentVersion: number;
  counts: Record<string, number>;
  byType: Record<string, Record<string, number>>;
  recognised: ContentHealthEntry[];
  conflicts: ContentHealthEntry[];
}

const KINDS: [key: string, label: string, hint: string][] = [
  ["structured", "Structured", "rules cover what the text states"],
  ["recognised", "Recognised", "a rule was added from the text"],
  ["partial", "Partial", "some effects automatic, others by hand"],
  ["manual", "Manual", "conditional, chance or unsupported: played by hand"],
  ["conflict", "Conflict", "text and rules disagree: nothing added, review"],
];

/**
 * Content health (P2-C1): how the content's mechanics reach the rules engine. Collapsed by default; conflicts are the
 * actionable part and open it. Players never see this (an admin page, an admin endpoint).
 */
export function ContentHealthSection() {
  const { data, error, isLoading } = useQuery({
    queryKey: ["admin-content-health"],
    queryFn: () => apiClient.get<ContentHealth>("/api/admin/content-health"),
    staleTime: 5 * 60_000,
  });
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby="content-health">
      <h2 id="content-health" className="flex items-center gap-2 font-medium">
        <ActivityIcon className="size-4 text-muted-foreground" /> Content health
      </h2>
      {isLoading ? (
        <Spinner />
      ) : error || !data ? (
        <p className="text-sm text-destructive">Could not read the content health report. {error?.message}</p>
      ) : (
        <details className="text-sm" open={data.conflicts.length > 0}>
          <summary className="cursor-pointer">
            {KINDS.filter(([key]) => key !== "structured")
              .map(([key, label]) => `${label} ${data.counts[key] ?? 0}`)
              .join(" · ")}
            {" · "}
            {data.counts.structured ?? 0} structured
          </summary>
          <p className="mt-2 text-muted-foreground">
            Magic items, feats, class and subclass features and species traits, by how their text and rules agree. Only magic items get rules
            added from their text (always-on effects, never conditional ones); everything else that is stated only in words is played by hand.
          </p>
          <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-[max-content_1fr]">
            {KINDS.map(([key, label, hint]) => (
              <div key={key} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>
                  {data.counts[key] ?? 0} <span className="text-muted-foreground">({hint})</span>
                </dd>
              </div>
            ))}
          </dl>
          {data.conflicts.length > 0 && (
            <>
              <h3 className="mt-3 font-medium text-amber-700 dark:text-amber-400">Conflicts to review</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {data.conflicts.map((c) => (
                  <li key={c.auroraId}>
                    {c.name} <span className="text-muted-foreground">({c.type}, {c.source ?? "unknown source"}): {c.effects.join(", ")}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.recognised.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer">Rules added from text ({data.recognised.length})</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {data.recognised.map((r) => (
                  <li key={r.auroraId}>
                    {r.name} <span className="text-muted-foreground">({r.source ?? "unknown source"}): {r.effects.join(", ")}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </details>
      )}
    </section>
  );
}
