/**
 * An open tab outlives its build: after an update the server has new files under new names, and a page this tab had
 * not opened yet can no longer be loaded. The error page (pages/error-page.tsx) then loads the site again.
 */

/** Whether an error says that the files of a page could not be loaded; every browser has its own words for it. */
export function isLoadFailure(error: unknown): boolean {
  return /dynamically imported module|importing a module script failed|unable to preload css/i.test(error instanceof Error ? error.message : String(error));
}

/** Whether an index.html belongs to another build: its entry script, named after its contents, is not `entry`. */
export function isOtherBuild(entry: string | null, indexHtml: string): boolean {
  const theirs = indexHtml.match(/<script[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/)?.[1];
  return !!entry && !!theirs && theirs !== entry;
}

/** Whether the server has another build now than the one this tab runs. False when it does not answer. */
export async function hasNewBuild(): Promise<boolean> {
  const entry = document.querySelector('script[type="module"][src]')?.getAttribute("src") ?? null;
  const response = await fetch(import.meta.env.BASE_URL, { cache: "no-store" }).catch(() => null);
  return !!response?.ok && isOtherBuild(entry, await response.text());
}
