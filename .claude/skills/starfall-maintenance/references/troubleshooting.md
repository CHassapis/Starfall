# Troubleshooting workflows

Each: likely causes → where to look → how to check → the test to add.

## Content or engine?

First decide whether the content or Starfall is wrong. Read the element's XML (the Compendium entry, or
`GET /api/elements/compendium/batch?ids=…`): if its rules state the wrong thing or nothing, it is **content** → a
built-in correction in `ELM/Services/BuiltIn/BuiltInContent.cs` (`FixesDocument` append, `RuleCorrections`,
`UsageCorrections`), applied only while upstream lacks the fix, with a test in `AuroraImporterAppendTests.cs`; then
`import <index> --update` and reprocess. If the rules are right and the figure is wrong, it is **the engine**.

## A figure is wrong

1. Open the play sheet's "Why this value?" for the figure: the trace names every part and its source.
2. Statistic wrong → server: `StatisticsCalculator` (stacking groups: the highest of one `bonus=` group counts).
   Statistic right, figure wrong → web: `sheet-figures.ts`, `items.ts` (`armorClass`, `weaponLine`), `unarmed.ts`.
3. Different on the Battle view than the sheet → `battle-model.ts` reads the same sheet data; look for a second path.
4. Test: the figure's function in `WEB/lib/rules/*.test.ts` with hand-worked expected values.

## A feature is missing, doubled or not replaced

Causes: a requirement Starfall cannot read (in a rule it never holds; an option that asks for one is the DM's to allow,
see [content-compatibility.md](../../../../docs/content-compatibility.md#what-an-entry-asks-for-prerequisites)), a grant whose element is
missing (import report: `grant-unresolved`), a feature replacement (`… Feature Replacement`) not honoured, stale
registrations after a content change (reprocess). Look: `RegistrationProcessor`, `RequirementsExpression`; the
character's registrations (`GET /api/characters/{id}/registrations`). Test: `…Tests/Registrations/`.

## Items

Wrong or missing bonus: is the item active (equipped, and attuned when it needs it: `isActive`)? Does it have rules
(catalogue `hasRules`)? A bonus only in its text: the recogniser (`TextMechanics`) adds always-on ones; conditional
ones are manual by design; a correction otherwise. Two of the same item do not stack (`ItemStacking`). Base weapon
missing: `ItemCatalog` base candidates. Tests: `items.test.ts`, `TextMechanicsTests.cs`, `AuroraImporterAppendTests.cs`.

## Spell slots, preparation, free casts

Slots: `magic.ts` (`spellSlots`, multiclass table) against the books' table. Free casts and Mystic Arcanum:
`free-casts.ts` reads the granting feature's text; arcanum by the feature's name. Test: `magic.test.ts`,
`free-casts.test.ts`.

## Content does not import, or imports differently

Read the import report (Content page, or the import response's diagnostics: codes in
`Modules.Elements.Integration.Abstractions/ImportDiagnostic.cs`). A changed upstream format fails loudly
(`unreadable-file`, 5etools books without chapters). On the homelab, a nightly update that would change characters is
**held** (Content page) until promoted. Never import with `--replace` while people play.

The change is in the importer and nothing happens on the server: the XML is the same, so `--update` leaves the elements.
Raise `ImportVersion` (`AuroraImporter.cs`).

## Slow

A pick takes about a second on a server in use; most of it is the wait for the rules. Longer: how large are the event logs
(`EventLogPruning` empties them; the API's log says how many it removed), and how often do the rules run for one pick
(`ProcessingEventHandler`; `GetElementsReferencedByRequirements`: a pick that something else may hang on costs a full pass)?
Look at the database's disk reads before looking at the code.

Every pick, of every character, stays "pending": changes are worked off one after the other
(`DomainEventProcessingService`), and one that fails is tried again every second and holds up the rest, on purpose, so that
no change is lost. The API's log says "event processing failed" and names the event; repair the cause, not the queue.

## Sheets differ (printed vs play sheet)

Both read `useSheetData`; the printed sheet places values in `aurora-sheet.ts` (four attack rows, field names from the
templates). A value missing only in print is a placement problem there.

## Combat out of sync

Stale tab or lost change: `useSaveCombat` (revision, 409 replay, request ids), `CharacterCombat` validation. DM change
not seen by the player: the party effect endpoint and the player's next poll (fight 3 s, combat 20 s). Undo refused:
the field changed since (by design). Tests: `…Tests/Combat/`, `PartyCombatTests.cs`, `combat-save.test.ts`.

## Permissions and spoilers

Check the endpoint's `PlayerAccess` call, not the UI. Direct HTTP tests in
`src/tests/integration/Starlights.Integration.Tests/Tests/Security/`.

## Database migration or install/update failure

Migrations run in the two migration containers before the API; their logs say which failed. Kit installs: run
`deploy/maintenance/verify.sh`, then `update.sh --check`; `rollback.sh` returns to the kept image;
`restore.sh` restores a verified backup. See `docs/maintenance.md`.

The kit's content update ends in "The Compendium builder stopped": the lines above it are the builder's own error. A file
it cannot find or read is missing from the image (`deploy/backend.Dockerfile`; `lore-ingest/image.test.ts` compares).
