// An Aurora character file's list picks (a background's personality traits, ideals, …) name the item by its number;
// the content import keys each item by its owner and list (AuroraImporter.ListKey), and the two have to agree.
import { describe, expect, it } from "vitest";
import { auroraListItemId, refusalReason } from "./aurora-character-import";

describe("auroraListItemId", () => {
  it("keys a list item the way the content import does", () => {
    expect(auroraListItemId("ID_TEST_BACKGROUND", "Personality Trait", "6")).toBe("list:ID_TEST_BACKGROUND:Personality-Trait:6");
  });

  it("turns every run of other characters into one dash and trims them, like the server's regex", () => {
    expect(auroraListItemId("ID_X", "  Ideal (Lawful) ", "2")).toBe("list:ID_X:Ideal-Lawful:2");
    expect(auroraListItemId("ID_X", "Bond/Flaw", "10")).toBe("list:ID_X:Bond-Flaw:10");
  });
});

// a pick the server refuses (not an option of its choice here) is noted with the server's reason, and the import goes on
describe("refusalReason", () => {
  it("reads the first validation message of the error body", () => {
    expect(refusalReason(JSON.stringify({ statusCode: 400, message: "One or more errors occurred!", errors: { elementId: ["Ref Feat is not one of the options of Feat."] } }))).toBe(
      "Ref Feat is not one of the options of Feat.",
    );
  });

  it("falls back to the text, or a plain reason", () => {
    expect(refusalReason("Bad Request")).toBe("Bad Request");
    expect(refusalReason("")).toBe("not one of its options");
    expect(refusalReason(JSON.stringify({ errors: {} }))).toBe('{"errors":{}}');
  });
});
