/** What a content update did to the characters (the server's ContentCharacterReport). */
export type CharacterReportData = { updated: number; failed: string[]; changed: { character: string; changes: string[] }[] };

/** How many of one character's changes the page lists. */
const SHOWN = 12;

/** After a content update: the characters it couldn't update first, then what changed for whom. */
export function CharacterReport({ report }: { report: CharacterReportData }) {
  const all = report.updated + report.failed.length;
  return (
    <div className="space-y-2 text-sm">
      {report.failed.length > 0 && (
        <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-2">
          <span className="font-medium">Could not be updated, still as before: {report.failed.join(", ")}.</span> The server's log says why.
        </p>
      )}
      {report.changed.length === 0 ? (
        <p className="text-muted-foreground">
          {all} {all === 1 ? "character" : "characters"} compared: no figure, feature or spell changed.
        </p>
      ) : (
        <details className="rounded-md border p-2" open>
          <summary className="cursor-pointer font-medium">
            Changed for {report.changed.length} of {all} {all === 1 ? "character" : "characters"}
          </summary>
          <ul className="mt-2 space-y-1">
            {report.changed.map((c) => (
              <li key={c.character}>
                <span className="font-medium">{c.character}</span>: {c.changes.slice(0, SHOWN).join(", ")}
                {c.changes.length > SHOWN && <span className="text-muted-foreground"> and {c.changes.length - SHOWN} more</span>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Usually a correction in the books' data. If something looks wrong, the backup made before the update puts everything back (<code>deploy/maintenance/restore.sh</code>).
          </p>
        </details>
      )}
    </div>
  );
}
