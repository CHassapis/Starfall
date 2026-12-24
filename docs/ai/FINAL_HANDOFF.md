# Starfall: handover

**v1.0.0 is released and live** (2026-12; [release notes](../releases/v1.0.0.md), [what was checked](V1_0_FINAL_VERIFICATION.md)).
Starfall is in **maintenance mode**. This is the one current handover; documents marked "Historical" only say how it came about.

## What to read for what

| For | Read |
|---|---|
| The rules of working here, what needs the owner's go-ahead | [DEVELOPMENT_DIRECTIVE.md](DEVELOPMENT_DIRECTIVE.md) |
| A bug, a wrong figure, content, an update, a deployment | the skill `.claude/skills/starfall-maintenance` (plain Markdown, for any agent or person) |
| Where code lives | [ARCHITECTURE.md](ARCHITECTURE.md), [FRONTEND_GUIDE.md](FRONTEND_GUIDE.md), skill `starlights-architecture` |
| How books become rules; what is automatic, what is by hand | [content-compatibility.md](../content-compatibility.md) |
| Why something is as it is | [DECISIONS.md](DECISIONS.md), the phase reports, [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) (closed) |
| The HTTP API | [docs/api/README.md](../api/README.md) |
| CI, the repository's rules | [CI.md](CI.md) |
| An install from the kit | [installation.md](../installation.md), [maintenance.md](../maintenance.md) |

Skills for one subject (`.claude/skills/starlights-*`): architecture, database, deployment, dnd-rules, encounters, homebrew,
campaign-ops (a DM's notes into entries, only after approval), session-handoff. For the web app: `.agents/skills/`.

## In short

- **Server**: .NET 10, FastEndpoints, EF Core, SQL Server. `src/apps/Starlights.Application` (start, access gates, content update),
  `src/modules/characters` (characters, the rules engine, campaigns, players), `src/modules/elements` (books, homebrew, items).
- **Web app**: React, TypeScript, Vite. `src/frontend/apps/builder-app/src`: `pages/`, `lib/api/`, rules without a page in
  `lib/rules/`.
- **Database**: schema `characters` (every choice is a registration; inventory, magic, combat, extras and story are JSON columns),
  schema `elements` (the books as imported). One migration since v0.11.1: `Registration.ExceptionAllowedAt`.
- **Access**: no accounts. A player may lock their characters with a password; campaigns have a DM password; the master password or
  the admin key opens the administration.

## The owner's server (homelab)

- `~/homelab/compose/starlights`: containers `starlights-db`, `starlights-api`, `starlights-web`, and two that run a migration and
  stop. Built from `~/starlights` at `aurora-server`. LAN door :8093; the public door :8098 asks everyone for the site password.
- Data in `~/homelab/config/`: `starlights/` (database, portraits, homebrew), `starlights-lore/` (the built Compendium),
  `starlights-aurora-prs/` (Aurora's open pull requests), `starlights-art/`, `starlights-ua/` (sources of the private playtest files).
- **By itself**: 03:30 new content, tried on a copy first and held when a character would change (Sundays also a backup); 05:15 an
  encrypted backup to a private repository; every two hours a check from outside of the backup's age and the public door.
- **Before a deployment**: the regression gate (`~/homelab/scripts/starlights-regression-gate.sh`): the candidate on a copy of the
  live database, every character compared. **Deploying, going back**: skill `starlights-deployment`.
- **Recovery**: homelab README, "Recovering from an off-site backup"; rehearsed with `starlights-dr-rehearsal.sh` (19 seconds).

## Limits not in the release notes

- A character file needs the same books, homebrew included, on the server that reads it; another version of the content is refused.
- An install made with `--skip-content` cannot save homebrew until the books are imported.
- Opening the builder makes a save point as soon as nothing is being worked out for the character (usually a quarter of a
  second). An edit made before that belongs to the save point: Discard keeps it.
- A campaign page is one answer. With several hundred entries that is 1 to 2 MB: slow over a weak connection.

## Open, for the owner

Section 5 of [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md#5-owner-decisions). Nothing in it keeps Starfall from working.
