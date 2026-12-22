# Starfall v1.0: final verification

2026-12-22. Verified code: `ef9f6239` (`aurora-server`), live on the owner's server. **v1.0.0 is not tagged**; that
waits for the owner's review of this page and of [the release notes](../releases/v1.0.0.md).

## What was checked, on the combined code

Pull requests passing one by one do not show that they work together, so everything below ran on the merged result. The
gate ran on a candidate holding every open branch; the merged code was then compared with it and is the same git tree.

| Check | Result |
|---|---|
| CI on `ef9f6239` (build, unit, integration with SQL Server, web) | pass |
| Characters tests | 465, 0 failed |
| Elements tests | 304, 0 failed, 9 skipped (they need private data) |
| Web tests, clean `npm ci` | 545 passed, 5 skipped |
| API and web images | build |
| Private gate: every real character on a copy, all five content indexes re-imported, all reprocessed | 31 of 31 unchanged, 0 failed |
| Private gate: comparison with the players' Aurora files | 38 checks, 0 regressions; 6 differ from Aurora, the same 6 as before |
| Private gate: generated characters | 9 of 20 built, 0 failed; the 15-minute limit left 11 unbuilt |
| Live: figures before and after the deploy | 31 of 31 identical |
| Live: read-only browser pass, 1440 and 390 px wide | 36 pages, no errors, none empty, no policy violations |
| Live: API errors, pending migrations, public door, Content health conflicts | 0, none, 401, 0 |
| Open Dependabot alerts | 3 medium (minimatch ×2, postcss-selector-parser), down from 27; reasons in the Phase 3 report |

## Independent review (R1–R8)

All eight findings are closed; the tracker has each one. R1, R2, R3 and R4 were real defects and are fixed (#94, #96).
R5 led to restored rules and a documented decision not to remove old generated copies (#99). R6 found two more faults in
the nightly update, fixed. R7 is #97. R8 is the table above.

## Known gaps

- Not verified: Windows installs, physical phones and tablets.
- Generated characters: a full set of 20 has not been built within the time limit in one run.
- One developer test that needs private data, `EverythingTranslates_WhenAuroraHasNoneOfIt`, fails with data that
  includes a pull request's World of Warcraft book. It predates this work, is skipped in CI and affects no player.
- Deferred past v1.0 with reasons in the tracker: version grouping in pickers (P4-V), linked descriptions (P4-K),
  combined feature presentation (P4-F).

## For the owner

1. Tag v1.0.0 from the reviewed code, or name what must change first.
2. Whether work finished after this verification goes in before the tag (it then needs the gate again) or after it:
   #101 (reprocess drops rules the content no longer has), #102 (companions on the sheet and in the simulator) and the
   branch `fix/caster-edition-from-class`.
3. The decisions listed in section 5 of the [plan](DEVELOPMENT_PLAN.md).
