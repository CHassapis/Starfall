import { useCallback, useMemo } from "react";
import { useBuilderChoices } from "@/lib/api/builder";
import { editionOf, rulesOfBook, useCharacterSources, useSources } from "@/lib/api/sources";
import type { BookRules, VersionRules } from "@/lib/rules/version-groups";

/** Which rules a book follows, as the server says (its name decides while the list loads). */
export function useRulesOfBook(): (source: string | null | undefined) => BookRules {
  const books = useSources().data?.sources;
  return useCallback((source) => rulesOfBook(source, books), [books]);
}

/** Which version of a thing a character's choice lists show first: of the rules its books are switched to, else of its classes'. */
export function useVersionRules(characterId: string): VersionRules {
  const books = useSources().data?.sources;
  const restricted = useCharacterSources(characterId).data?.restricted;
  const choices = useBuilderChoices(characterId).data?.choices;
  const rulesOf = useRulesOfBook();
  return useMemo(() => {
    const classes = new Set((choices ?? []).filter((c) => c.section === "Class" && c.depth === 0 && c.selected).map((c) => rulesOf(c.selected!.source)));
    return { edition: books && restricted ? editionOf(restricted, books) : null, lean: classes.size === 1 ? [...classes][0] : null, rulesOf };
  }, [books, restricted, choices, rulesOf]);
}
