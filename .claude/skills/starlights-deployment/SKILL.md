---
name: starlights-deployment
description: Load before testing Starfall against real data, deploying it to the homelab, rolling back or publishing to GitHub. Covers the test copy, the deploy routine (backup, rollback images, build, content re-import), live checks and the publish checks.
---

# Starfall deployment (homelab)

Live = `~/homelab/compose/starlights` (containers `starlights-web`, `starlights-api`, `starlights-db`); it builds
from `~/starlights` at whatever `aurora-server` points to. Nothing is tried on live first.

1. **Test copy** — `~/homelab/scripts/starlights-test-copy.sh refresh` (backs up live, restores it as
   `starlights_copy`), `up` (API :8094 built from `~/starlights`), `web` (:8097), checks `compare`,
   `compare-magic`, `compare-sheet`, `battle-check`, then `down`. It builds from `~/starlights`, so fast-forward the
   local `aurora-server` to your branch first (not pushed, can be undone with `git reset --keep`).
2. **Deploy** (needs the user's go-ahead): commands in [reference.md](reference.md).
   - check for active players (requests from `100.x` Tailscale addresses in `docker logs --since 20m starlights-web`);
     `172.24.0.1` is the server itself (your own scripts);
   - verified backup (`BACKUP … WITH CHECKSUM` + `RESTORE VERIFYONLY`), tag rollback images;
   - `STARLIGHTS_COMMIT=$(git -C ~/starlights rev-parse --short HEAD) docker compose build -q`, then
     `docker compose up -d --no-deps --force-recreate starlights-api starlights-web` (plain `up -d` may keep an old web
     image; without `--no-deps` it also recreates the database container, e.g. onto a newly pulled SQL Server image);
   - importer changed → `--update` imports (AuroraLegacy.index, pull-requests, homebrew, starlights, 5etools; only the
     elements whose stored XML differs are made again) + `reprocess`, only with nobody playing (a full `--replace`
     during play broke a level-up);
   - a version with a migration: `docker compose run --rm --no-deps starlights-migrate-elements`, then `…-characters`,
     after the build and before `up`; going back then needs the backup unless the old image was tried on the new database;
   - the Compendium's builder changed (`FORMAT` in `lore-ingest/ingest.ts`): `~/homelab/scripts/starlights-lore-ingest.sh`;
   - checks: version via `/api/admin/status`, character snapshot before/after (`starlights-snapshot.py`), content health
     without conflicts, a read-only Playwright pass over the pages, public door still 401, 0 `[ERR]` lines in
     `docker logs starlights-api`.
3. **Publish**: `~/homelab/scripts/starlights-publish.sh --check` (exit 0 = pass; it reads every object of every branch
   and tag for passwords, private names, private kinds of file and complete fonts, so commit first), then push your
   **feature branch** and open a pull request to `aurora-server`; CI ("Build & Test
   Solution") runs on it and must pass. `aurora-server` itself takes no direct, force or deleting pushes (repository
   rulesets, see docs/ai/CI.md): it changes only by merging a pull request, which the owner does. The repo is
   public: commit messages factual, no exploit recipes, no book text.
4. **Afterwards**: remove test leftovers (`starlights_copy`, test `.bak`, `:test` images) and empty
   `docs/ai/CLAUDE_HANDOFF.md`; `docs/ai/FINAL_HANDOFF.md` when something in it changed.

Web-only changes (nothing outside `src/frontend`) can use `~/homelab/scripts/starlights-deploy-web.sh [branch]`.

## Shared deploy lock (several sessions)
Sessions share one `~/starlights` checkout, one test copy and one live deploy. Run every step that moves the main
checkout (fast-forward to a branch, reset), uses the test copy (`refresh`, `up`, `web`, `admin`, `compare`, `down`)
or deploys inside one shell command that holds the lock first:
`exec 9>~/.cache/starfall-deploy.lock; flock 9; …` (the lock ends with the command). Leave `~/starlights` on
`aurora-server`, clean, at `mine/aurora-server`.

## Regression gate (before any deploy that can change figures)
`~/homelab/scripts/starlights-regression-gate.sh <ref> [--accept FILE] [--all-indexes] [--full]` (homelab repo; takes the
shared lock itself): fresh test copy, the candidate built on it, `import --update` of AuroraLegacy.index, pull-requests and
homebrew (`--all-indexes`: 5etools and the built-in extras too), reprocess, every character compared with live, the players'
Aurora files as a second opinion, generated characters (`--full`: all of them, for a release). Exit 0 pass, 1 regression (an
unexpected change or a failed reprocess), 2 could not run. Expected changes are accepted only by naming the characters in a
file, a written decision. The public half is CI: reference characters with hand-worked figures; SQL Server suites fail, not skip,
when `STARFALL_REQUIRE_SQLSERVER` is set (CI sets it). Deploy commands: `docker compose build -q` (the backend
image is built by the migrate-elements service) and `docker compose up -d --no-deps --force-recreate starlights-api
starlights-web` (without `--no-deps` Compose recreates the database when its image changed).

