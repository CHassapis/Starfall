# Architecture map

Starfall = a .NET 10 API (FastEndpoints, EF Core, SQL Server) and a React + TypeScript web app (Vite, Tailwind,
react-query), deployed with Docker Compose. One modular monolith; no other services.

```
browser ──/api──▶ nginx (web image: the built app, /api proxy, Compendium data, art)
                     └─▶ API (src/apps/Starlights.Application)
                           ├─ Elements module   src/modules/elements/…     content: import, catalogue, homebrew
                           └─ Characters module src/modules/characters/…   characters, rules engine, campaigns
                                         └─▶ SQL Server (schemas: elements, characters)
```

- **Content** (rules elements) comes from Aurora Legacy XML, its configured pull requests, 5etools (translated where
  Aurora lacks something) and homebrew, imported by index (`AuroraLegacy.index`, `pull-requests`, `homebrew`,
  `5etools`, `starlights`). Precedence and recognition: `docs/content-compatibility.md`.
- **A character** is a tree of registrations (what it chose and was granted) processed by the rules engine
  (`RegistrationProcessor`), plus JSON columns for inventory, extras, magic, combat and story. Statistics are
  worked out from the registered elements' rules; the web app turns them into figures (`sheetFigures`).
- **Writes that two people can race** (inventory, combat, trades, gifts) hold the character rows
  (`ICharactersRepository.LockAsync`) and carry a revision; a stale write gets 409 and is replayed on fresh state.
- **Events**: a saved change writes an event, and a service handles it moments later (the rules run then). That is why the
  builder waits after a pick. Handled events are deleted after a day.
- **Access**: no accounts. Players may lock their characters with a password (tokens signed over it); campaigns have a
  DM password; the admin key or master unlock guards `/api/admin` and content writes. Spoilers are filtered on the
  server (`CampaignView`, `FightView`).
- **Web app**: pages in `src/frontend/apps/builder-app/src/pages`, pure rules in `…/lib/rules` (each with a test),
  sheet assembly in `…/lib/api/sheet.ts`, printed sheet in `…/lib/aurora-sheet.ts`.

Deeper: `docs/ai/ARCHITECTURE.md`, `docs/ai/FRONTEND_GUIDE.md`, `.claude/skills/starlights-architecture`,
`docs/api/README.md` (the HTTP API).
