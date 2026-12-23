// The books someone picked a version from, on this browser, the latest first: the next list with several versions of a
// thing shows that book's. A display preference only (lib/rules/version-groups).
const KEY = "starfall.preferred-books";
const KEPT = 12;

export function preferredBooks(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((b): b is string => typeof b === "string") : [];
  } catch {
    return [];
  }
}

export function rememberBook(book: string | null | undefined): void {
  if (!book) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([book, ...preferredBooks().filter((b) => b !== book)].slice(0, KEPT)));
  } catch {
    // private browsing: nothing is remembered
  }
}
