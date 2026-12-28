# Work in progress

**Two small fixes, waiting for the owner's OK to push** (2026-12-28). The state of the project: [FINAL_HANDOFF.md](FINAL_HANDOFF.md).

- Branch `fix/export-species-and-feature-level` from 97924b80 (v1.0.0), worktree of the same name in `~/starlights-worktrees`.
- Done and tested: 1047f4c7 (`CharacterExportFile.cs:Summarize` reads the species), 59adb66c (`sheet-figures.ts:featureLevel`,
  used by `sheet.ts:feature`: a class feature's text follows the class level, a feat's the character level).
- Tests: `Modules.Characters.Tests` 522 passed, web 707 passed (5 skipped: they need real lore data), web image built. Not run:
  the integration tests, a sheet in the browser.
- Next: with the owner's OK, publish checks, push, pull request. A deploy needs the API and the web image, no migration.
- The worktrees `fix-export-summary-species` and `fix-sheet-feature-class-level` hold the older, uncommitted versions: untouched
  until the owner agrees to remove them.

While a mission runs, this page says where it stands, so that the next session goes on without reading the conversation (skill
`starlights-session-handoff`): the task, branch and worktree; what is done and tested, done but not tested, begun, not begun; the
next step with file and symbol; what other agents must know about shared files. Keep it under 80 lines, replace old lines, and
empty it when the mission is merged. What stays true afterwards goes to [DECISIONS.md](DECISIONS.md) or the skill it belongs to.
