import DOMPurify from "dompurify";

/** An entry's text as it may be shown: sanitized, without the inline styles meant for Aurora's own viewer. `under`: the level of the heading above it. */
export const entryHtml = (html: string, under: number) => headingsUnder(DOMPurify.sanitize(html, { FORBID_ATTR: ["style"] }), under);

/**
 * Tells screen readers how the headings of a text follow the one above it. The books' texts start with <h4> or <h5>,
 * whatever page they are shown on, which reads as if a part were missing. What they look like stays.
 */
export function headingsUnder(html: string, under: number): string {
  const open: number[] = [];
  return html.replace(/<h([1-6])\b/gi, (tag, digit: string) => {
    const level = Number(digit);
    while (open.length && open.at(-1)! >= level) open.pop();
    open.push(level);
    return `${tag} aria-level="${Math.min(6, under + open.length)}"`;
  });
}
