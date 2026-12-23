import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useCharacterFacts } from "./inventory";

function Shown() {
  const { facts } = useCharacterFacts("c");
  return <>{facts ? `strength ${facts.strength}, has ${[...facts.has].join(" ")}` : "nothing yet"}</>;
}

/** What the hook says when these answers are there. */
function shown(answers: Record<string, unknown>) {
  const client = new QueryClient();
  for (const [key, data] of Object.entries(answers)) client.setQueryData(["builder", "c", "facts", ...key.split("|")], data);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Shown />
    </QueryClientProvider>,
  );
}

describe("a character's facts for the equipment", () => {
  const answers = {
    abilities: { abilityScores: [{ abbreviation: "STR", calculatedScore: 16, calculatedModifier: 3 }] },
    statistics: { statistics: [{ groupName: "proficiency", totalValue: 3 }] },
    registrations: { registrations: [{ associatedElementId: "b", children: [{ associatedElementId: "a" }] }] },
    "aurora-ids|a,b": new Set(["ID_SIZE_MEDIUM", "ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_COUNTS_AS_LARGER"]),
  };

  it("are there once every answer is", () => {
    expect(shown(answers)).toBe("strength 16, has ID_SIZE_MEDIUM ID_INTERNAL_GRANTS_WEIGHT_CAPACITY_COUNTS_AS_LARGER");
  });

  it.each(Object.keys(answers))("are not shown without %s", (missing) => {
    expect(shown(Object.fromEntries(Object.entries(answers).filter(([key]) => key !== missing)))).toBe("nothing yet");
  });
});
