import { beforeEach, describe, expect, it, vi } from "vitest";
import { preferredBooks, rememberBook } from "./preferred-books";

describe("the books someone picked a version from", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });

  it("the latest first, once each, a dozen at most", () => {
    expect(preferredBooks()).toEqual([]);
    for (const book of ["A", "B", "A", null, undefined, ""]) rememberBook(book);
    expect(preferredBooks()).toEqual(["A", "B"]);
    for (let i = 0; i < 20; i++) rememberBook(`Book ${i}`);
    expect(preferredBooks()).toHaveLength(12);
    expect(preferredBooks()[0]).toBe("Book 19");
  });

  it("nothing breaks on a full or closed store, or on something else in it", () => {
    store.set("starfall.preferred-books", "{oops");
    expect(preferredBooks()).toEqual([]);
    store.set("starfall.preferred-books", '["A", 3]');
    expect(preferredBooks()).toEqual(["A"]);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("full"); } });
    expect(() => rememberBook("A")).not.toThrow();
  });
});
