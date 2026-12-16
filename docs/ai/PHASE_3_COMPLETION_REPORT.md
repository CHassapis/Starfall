# Phase 3: final hardening, verification and v1.0 release

Status: **gap analysis only** (2026-12-16). Baseline `aurora-server` 582fa39a (code 1ed505ee, live). No code changed,
no pull request, nothing pushed, merged, deployed or tagged. All checks below were read-only; nothing was tried on
production beyond GET requests that answer 401/403. Sections marked *(later)* are filled in as missions finish.

Phases 1 and 2 are in progress, not complete: Phase 1 mission 1 is in review (#55) and mission 2 is under way; Phase 2
has a gap analysis (`docs/phase-2-gap-analysis`) and no merged mission. Every Phase 3 item below says whether it can
start now or waits for them.

## 1. Repository baseline

| Item | State on 2026-12-16 |
|---|---|
| Branch / head | `aurora-server` 582fa39a (#54, handoff notes) on top of 1ed505ee (#53). Remote `mine` matches. |
| Live | API and web built from 1ed505ee (`STARLIGHTS_COMMIT` in the image), containers recreated 2026-12-16 10:28 local. SQL Server 2022 Express. |
| Releases | Tags v0.10.0, v0.11.0, v0.11.1. **142 commits / 41 merged pull requests (#21–#54) since v0.11.1 are unreleased.** |
| Open work | #55 (Phase 1 mission 1) in CI; worktrees for Phase 1 and 2 reports, free casts, and two older fix branches (`fix/export-summary-species`, `fix/sheet-feature-class-level`, both at fbea1764, not merged). |
| CI | `.github/workflows/ci.yml` on every PR and push to `aurora-server`. Last 200 runs: 100 success, 4 failure, 35 cancelled (superseded), rest running. Rulesets: PR + green CI required, no force push or deletion. |
| Size | 125 endpoint classes; OpenAPI 148 paths / 195 operations; ~718 .NET test methods in 119 files; 40 Vitest files. |
| Data (counts only) | 31 characters, 1 campaign, 1 player record, which has a password (inferred: players without a password have no record). Database 767 MB used (Express cap: 10 GB per database). |
| Docs read | `CLAUDE.md`, `AGENTS.md`, `docs/ai/` (CLAUDE_HANDOFF, FINAL_HANDOFF, PROJECT_STATUS, DECISIONS, CI, DEVELOPMENT_DIRECTIVE), README, `docs/installation.md`, the deployment skill, the Phase 1 and Phase 2 reports, homelab `starlights-*` scripts and compose file. |

## 2. Initial gap analysis

Severity: **Critical** (data loss or exposure now), **High** (likely to cause loss/exposure or blocks v1.0),
**Medium** (real defect or missing safety net with a workaround), **Low** (hygiene, docs, defence in depth).
"Confirmed" means reproduced or read directly from code/config/data; "hypothetical" means the code allows it but
it has not been reproduced.

### Mission 1: security hardening

**What exists (verified):**
- Content writes (`/api/elements` non-GET, `/initialize`) and `/api/admin` (except unlock) need the admin key or the
  admin token (`Program.cs` middleware, fixed-time compare). All homebrew writes, including the XML upload, sit under
  `/api/elements`, so the XML surface is admin-only. 15 HTTP-level access-control tests
  (`AccessControlEndpointTests`).
- Everything under `/api/characters/{id}` of a password-locked player needs that player's token (middleware, case- and
  GUID-format-insensitive, fails closed). Campaign endpoints check DM/campaign tokens in each endpoint; server-side
  filtering in `CampaignView.Entries` and `FightView.ForPlayers` (unit-tested).
- Passwords: PBKDF2-SHA256, 210,000 iterations, 16-byte salt. Tokens: HMAC-SHA256 over name, expiry and the current
  password hash, 180 days; changing a password ends its tokens (admin: changing the master password). A campaign
  needs a DM password unless the admin creates it; the one live campaign has one.
- Rate limits: nginx 6 requests/minute per visitor on every unlock route (any letter case), 20 r/s (burst 200) per
  visitor on the public door; `UnlockLimiter` 5 tries/minute per account in the API.
- Uploads: portraits/story/campaign images checked by magic bytes (JPEG/PNG/WebP), 3 MB, random 128-bit names, name
  regex on read; homebrew XML 5 MB; nginx body limit 8 MB. Content download (`GitHubArchive`): no redirects, size and
  file-count caps, rejects `..`, absolute paths, links and anything outside the target (tested).
- Exposure: public door answers **401** for `/` and `/api/...` (checked locally and end to end through the Funnel
  address); only `/manifest.webmanifest` and `/icons/` answer 200 without the password, by design (static branding
  for "Add to Home Screen", DECISIONS 2026-10-21); Tailscale passes the visitor's address in `X-Forwarded-For`, so per-visitor limits work. LAN door: admin
  routes 403. OpenAPI/Scalar only in development. Headers: nosniff, `X-Frame-Options`, referrer policy, HSTS.
  README and `docs/installation.md` say never to forward ports or use Funnel without a site password; the community
  compose file publishes only the LAN port and `installer.py` generates random SA/admin/master secrets.
- Dependencies (.NET): `dotnet list package --vulnerable --include-transitive` on the application (all modules
  transitively) and service defaults: **no vulnerable packages**. `System.Security.Cryptography.Pkcs` resolves to the
  pinned 10.0.13 (the old advisory is closed); SqlClient 6.1.1.

**Confirmed defects:**

| # | Finding | Severity |
|---|---|---|
| S1a | **The web server (nginx) image is behind upstream security releases.** Builds reuse cached `FROM` images (no `--pull`, no refresh since early October). Upstream nginx has published several security releases since the cached one, some in core HTTP request handling (others in TLS, HTTP/2–3 and modules this config doesn't use). nginx is the one component a visitor reaches *before* the site password on the public door. Exact versions and the per-CVE applicability check are kept out of this public file (owner's private notes). | High |
| S1b | The same applies to the .NET runtime image (several servicing releases behind), Node (in the API image, for the Compendium build) and the SQL Server image. The runtime is reached only after the site password (public door) or from the LAN/tailnet. | Medium |
| S2 | **npm audit: 25 advisories** (1 critical, 7 high, 17 moderate), not 9 as the handoff says. By what ships in the browser bundle: dompurify 3.4.16 (advisories need SAFE_FOR_TEMPLATES, the XHTML parser or IN_PLACE; the app uses only `FORBID_ATTR`), react-router 7.18.4 (SSR / turbo-stream; the app is a client-side `createBrowserRouter`), zod 4.4.3 (memory use when validating in the user's own browser): **none applies**, all have non-major fixes. The rest is build tooling: vite dev server, shadcn CLI and its MCP SDK / hono / express / dotenvx tree (listed under `dependencies` of `packages/ui-framework`, so `--omit=dev` misreports them as runtime), eslint, cross-spawn (Windows). `@tailwindcss/typography` needs a major. | Low (bundle) / Low (tooling) |
| S3 | **No HTTP-level tests for campaign privacy.** Spoiler filtering is unit-tested on the view functions, but no test calls the campaign, fight, notes, export, trade or item-effect endpoints as a non-DM and checks hidden entries, DM notes and other players' hit points stay out. | Medium |
| S4 | Comment in `HomebrewEndpoints.cs` says "XDocument.Parse refuses DTDs". It doesn't: probe on .NET 10 shows internal entities are expanded (capped at 10 million characters), external entities resolve to nothing. No XXE; bounded expansion on an admin-only route. The comment is wrong and the cap is implicit. | Low |
| S5 | .NET AppHost (Aspire 13.4.6) has a critical and a high advisory. Development launcher only; not in any image. | Low (dev-only) |

**Hypothetical concerns (to test, not reproduced):**
- `UnlockLimiter` counts per account across all visitors: anyone can make a player's (or the admin's) unlock wait a
  minute by trying wrong passwords. Inconvenience, not a bypass.
- Token key = `Players:TokenKey`, else the admin key. Without a separate token key, a leaked admin key lets
  someone forge any token; the admin key already grants admin, so this adds only player/DM impersonation.
- Story and portrait images are served outside the lock gate; their names are random 128-bit values, so only someone
  who already saw the story can fetch them.
- No Content-Security-Policy header. HTML from content is sanitised (DOMPurify, 3 sinks); a CSP would be defence in depth.
- The Compendium build (`node`) inherits the API's environment (connection string, admin key, master password). It runs
  only first-party code: `lore-ingest` reads 5etools' `parser.js`/`render.js` as text and never executes them. Keep it
  that way, or clear the environment.
- Character import (`/api/characters/import`, player-reachable): JSON with embedded images, each checked like an
  upload. Size relies on nginx 8 MB. Needs a malformed/oversized-file test.

**Intentional limits (owner's design):** no accounts; a player without a password, and their characters, are open
to anyone who reaches the site; anyone may start a campaign; the LAN door has no site password; tokens can't be
revoked one by one (change the password).

**Plan:** (a) security review of every endpoint against an access matrix (who may read/write), as HTTP integration
tests for S3: hidden entries, DM notes, fight HP, export, trade, item effect, notes scopes, a locked character via
every route family; (b) rebuild the web image with fresh base images as its own small deploy soon (S1a, owner's OK), the API image with the next deploy (S1b), `--pull` in the deploy routine and a monthly check; (c) npm bumps
without majors (dompurify, react-router, zod, vite, typescript-eslint) between missions, then re-audit; (d) explicit
`XmlReaderSettings` (DTD prohibited) for homebrew uploads and fix the comment; (e) a CSP trial on a disposable
install. **Starts now:** (a) for existing endpoints, (b) planning, (d), (e). **Waits:** authorisation tests for new
Phase 1/2 endpoints (free casts, combat operations, duplication) after they merge; dependency bumps between missions
(lockfiles are shared with open branches).

### Mission 2: data integrity and concurrency

**What exists (verified):** inventory, combat, trades, gifts, item effects, reprocess and Discard take
`ICharactersRepository.LockAsync` (database `UPDLOCK` row locks in key order, in one transaction). Inventory carries a
revision (stale PUTs get 409). Discard restores name, sources, story, extras, inventory and magic plus all
components/registrations from the snapshot; combat is not in it. Trades and DM gifts write into open builder
snapshots, so Discard neither returns a traded item nor removes a gift.

**Confirmed defects:** none reproduced yet.

**Hypothetical (read from code, to reproduce on a disposable install):**

| # | Concern | Severity if real |
|---|---|---|
| D1 | **Battle-view inventory changes during an open builder session.** Using a potion, charges or ammunition writes inventory; only trades and gifts update the snapshot, so a later Discard in the builder would undo those uses. | Medium |
| D2 | Extras (add/remove), story, magic (prepared spells), sources and rename are read-modify-write with no lock and no revision (`Version = 1` on magic is a schema version). Two tabs: last writer wins; two quick extra adds could lose one. | Low–Medium |
| D3 | Reprocess during an open builder: Discard restores the pre-reprocess registrations and inventory. | Low (rerun reprocess) |
| D4 | Known limit still listed: an edit in the first seconds after levelling isn't undone by Discard. Re-check. | Low |

**Historical contradictions to check:** "content updates need `--replace` + reprocess only while nobody plays"
(a replace during play broke a level-up): confirm whether the nightly `--update` imports and reprocess are safe during
play; homebrew save on a `--skip-content` install (two different descriptions in the handoffs, see mission 8).

**Plan:** a concurrency test set on a disposable install (parallel requests, two simulated tabs): D1–D4, trade vs Save,
gift vs Discard, two DMs ending a fight, reprocess during a builder session; controlled failures (API killed mid-import,
SQL stopped mid-request, disk full on uploads) with a before/after character snapshot. **Waits:** combat concurrency
on Phase 2 mission 01 (it adds a combat revision and server operations); content-update safety on Phase 2 mission 08
(validation on update). D1–D4 and the failure tests can start now.

### Mission 3: backup and disaster recovery

**What exists (verified on the server):**

| Layer | What | When | Kept |
|---|---|---|---|
| Off-site | Encrypted (gpg AES-256) database (event log left out), portraits, homebrew; ~86 MB; GitHub releases in a private repository | nightly 05:15; last run 2026-12-16 OK, verified before upload | 14 newest + newest of each of 12 months |
| Weekly | `weekly-starlights.bak` (verified) in the SQL volume; `.bak.gz` + portraits/homebrew tar on the backup drive | Sundays 03:30 (via the nightly job) | newest only |
| Pre-deploy | `starlights-*-pre-*.bak`, verified | each deploy | until the next Sunday |
| Rollback images | `starlights-backend/web:rollback-<sha>` | each deploy | 16 tags now; no pruning rule (cleaned by hand) |

**Unique data vs downloadable:** unique: the database (characters, campaigns, players, homebrew elements and the
imported rule ids characters point at), portraits/story/campaign pictures, homebrew files, `compose/starlights/.env`
and the htpasswd (passwords, admin key; in the owner's password manager, not in any backup by design), the off-site
passphrase and token. **Also unique and not in the off-site backup:** five home-page pictures in `config/starlights-art`
(`home-1..5.webp`, not bundled; the other four files there are identical to the bundled art). Downloadable again: Aurora
Legacy and its pull requests, 5etools and the Compendium build, images.

**Obsolete:** "the test copy's `refresh` deletes every older `starlights-*.bak`". Fixed in the homelab repository
(55c5a14, 2026-12-08): the test copy now writes `test-copy-*.bak` and prunes only those (seen today: two test-copy
backups made, the older removed, pre-deploy backups kept). **Still true, by policy (owner, 2026-10-23):** the Sunday
weekly job deletes every pre-deploy `starlights-*.bak` older than the new weekly. The 7–8 December pre-deploy backups
named in older notes are gone for that reason.

**Confirmed gaps:**

| # | Finding | Severity |
|---|---|---|
| B1 | **No recent restore rehearsal from off-site into an isolated environment**: none in the off-site job's log, the last known check is the owner's note of 2026-10-14; no measured RTO. `restore-copy` restores into the *live* SQL instance as `starlights_copy` (the instance and SA login are shared with production). | High (for v1.0) |
| B2 | **RPO is 24 h and there is no point-in-time restore**: FULL recovery model, but all 214 recorded backups are `COPY_ONLY` and there are no log backups (the log is 647 MB allocated, 5 MB used). Because no ordinary full backup was ever taken, the log chain never started and the log truncates as under SIMPLE. One full backup without `COPY_ONLY` (a manual `BACKUP`, or a tool) would start the chain, and with no log backups the log would then grow until the disk fills. | Medium (accept or change) |
| B3 | **Backup failure visibility depends on the server**: alerts go to ntfy on the same host and only on failure. If cron or the server stops, nothing is sent. No dead-man's switch. | Medium |
| B4 | The `home-1..5.webp` pictures are outside every Starfall backup (probably in Duplicati's set with the rest of `homelab/config`; not verified). | Low |
| B5 | Rollback for migrations: images roll back, the schema doesn't. Every deploy's rollback is "restore the pre-deploy `.bak`", which disappears on Sunday. | Medium (policy question) |

**Plan (rehearsal, not run yet):** 1) on a disposable SQL container on its own Docker network (never the live
instance), `starlights-offsite-backup.sh restore <tag> <dir>` → restore the database → start an API/web from the
tag's commit against it → character snapshot and sheet checks against the test copy; 2) time each step (download,
decrypt, restore, first page) for RTO; RPO from the backup time; 3) the same from the weekly `.bak.gz` on the backup
drive (local path); 4) a clean-install inputs checklist (`.env` values, htpasswd, passphrase, token, the art folder,
Tailscale serve/funnel config, cron lines) tested by building from a fresh clone; 5) decide with the owner: keep one
pre-deploy backup beyond Sunday, log backups or not, a dead-man's check (e.g. Uptime Kuma push monitor or an external
heartbeat). **Starts now** (rehearsal is read-only for production). Needs the owner's OK to download a backup.

### Mission 4: performance baseline and storage maintenance

**Not measured yet.** A `docker stats` snapshot taken today was contaminated by another session's build/test work and
is not reported. Storage, measured: root filesystem 70% used (137 GB free); SQL backup folder 4.5 GB (6 `.bak` + the
off-site staging folder); database files 776 MB data + 648 MB log, the same again for the test copy while it exists;
Docker (whole server) 61.8 GB images, build cache 16.9 GB (12.9 GB reclaimable); 23 `starlights-*` image tags.

**Plan:** at a quiet time, on the test copy (never live): p50/p95 of character list, sheet data, builder choices, item
catalog, spell index, campaign page, PDF generation (Playwright), cold start after restart; SQL waits and top queries
(read-only DMVs); web bundle sizes from the build. Storage: rollback-image and build-cache pruning rule (keep last N),
log file size decision (B2), Express 10 GB headroom trend. **Starts now.**

### Mission 5: technical debt and maintainability

**Confirmed:** CI merge skew: the 15 Dec red `aurora-server` run was a Vitest failure (`items.test.ts`, First Wound
+3) from two PRs that were each green; the next merge fixed it. Lint (38 errors + 1 warning per PROJECT_STATUS) is not
in CI. Two stale fix branches with worktrees (fbea1764) are neither merged nor closed.
**Unconfirmed:** the intermittent `ReorderElementRulesEndpointTests` failure; none of the readable failed runs showed
it, which neither confirms nor clears it.
**Plan:** confirmed defects only: require branches to be up to date before merging (or re-run CI on the merge result),
decide on lint in CI, close or merge the two old branches (owner). **Waits:** review of the Phase 2 recognisers
(mission 06) after it lands.

### Mission 6: installation and devices

**What exists:** `deploy/setup.sh` + `installer.py`, maintenance scripts (backup/verify/restore/update/rollback),
`deploy/installer-tests/docker_smoke.py`; all verified on disposable Linux installs on 2026-10-20, 142 commits ago.
**Unverified:** Windows/WSL2 and `setup.ps1` (never run on Windows); PWA install only in emulation (iPhone 13, Pixel 7).
**Plan:** Linux kit from a fresh clone of the release candidate on a disposable install (`docker_smoke.py --run`,
then update from v0.11.1, backup/verify/restore/rollback); a device matrix that says physical vs emulated per row
(desktop Chrome/Firefox/Safari, iPhone Safari + installed PWA, Android Chrome + PWA, tablet); Windows stays
"unverified" unless really run. **Starts now** for the kit; device runs need the owner's devices.

### Mission 7: final integrated regression *(plan only)*

After Phases 1–2 and Phase 3 missions 1–6 merge: test copy of live, every character before/after (snapshot, sheets,
battle check, compare-magic/compare-sheet), the access matrix, the concurrency set, a full content `--replace` +
reprocess, the community kit install/update, then a release candidate tag only with the owner's OK. **Waits** on all.

### Mission 8: documentation and v1.0 preparation

**Obsolete or contradictory statements (confirmed):**

| Where | Statement | Now |
|---|---|---|
| FINAL_HANDOFF, PROJECT_STATUS | v0.11.1 live as `24fd60b`; "maintenance mode"; "Parallel work: none" | live 1ed505ee, 142 commits unreleased; Phases 1–3 running |
| FINAL_HANDOFF | "No CI runs were returned for the verified remote baseline" | CI runs on every PR (100 of 104 finished runs green) |
| CLAUDE_HANDOFF | "Task (open): warnings and errors" | merged as #33 long ago |
| CLAUDE_HANDOFF, PROJECT_STATUS | "9 npm advisories" | 25 by npm's count (S2) |
| CLAUDE_HANDOFF "How to verify", deployment skill | `~/.cache/starlights-test/mk2/e2e-setup.sh`, `pw/mk2-e2e.mjs`, `pw/sheet-pdfs.mjs`, `deploy-cf3eb56/deploy.sh` | deleted (2026-11-23 clean-up); the disposable-install and PDF-check recipes need rewriting before missions 2, 3, 6, 7 |
| FINAL_HANDOFF vs CLAUDE_HANDOFF | homebrew on a `--skip-content` install "errors" vs "needs `/api/elements/initialize` first" | one limit, two descriptions: test and keep one |
| HomebrewEndpoints.cs | "XDocument.Parse refuses DTDs" | wrong (S4) |
| nginx.conf, Program.cs comments | "the Cloudflare address", "Cloudflare Access" | the public door is Tailscale Funnel; check and reword |
| Mission brief | test copy refresh deletes older `starlights-*.bak` | fixed 2026-12-08 (mission 3) |

**OpenAPI:** structurally accurate by construction: an integration test fails when `docs/api/openapi.json` differs
from the endpoints. It doesn't describe security: no scheme for `X-Player-Token` / `X-Admin-Key`, no per-operation
"who may call this" (only `docs/api/README.md` explains the headers). **Waits** for Phase 1/2 endpoints.

**Licensing and attribution (owner decides):** MIT © Bas Driessen kept; README has a licence/credits section; sheet
fonts are OFL 1.1 with licence files and renamed as the OFL requires. Open: `public/images` (5 upstream pictures,
one with an artist's name in its file name: `spiritdragon_olivierbernard_full.jpg`), `public/portraits` (20 upstream
portraits), the 27 Aurora sheet-template PDFs with D&D logos, and the bundled background art: README records "no grant
on record; the owner chose to publish them". For v1.0: confirm or replace each, and add a third-party notice
listing them.

**Plan:** reconcile the handoffs into one current status doc; README pass; OpenAPI security description; licensing
table + NOTICE; `docs/releases/V1_0_RELEASE_NOTES.md` draft *(later)*. **Starts now** for docs and licensing;
OpenAPI and release notes wait.

## 3. What starts now and what waits

| Can start now (no Phase 1/2 dependency) | Waits on Phase 1/2 |
|---|---|
| Security review + HTTP access tests for existing endpoints (S3); XML settings (S4); CSP trial | Authorisation tests for new endpoints (free casts, combat operations, duplication) |
| Web image refresh (S1a, deploy needs OK); base-image refresh routine (S1b); npm bumps *between* missions (S2) | Combat concurrency (Phase 2 mission 01) |
| Backup retention decision, DR rehearsal on an isolated SQL container (B1–B5) | Content-update safety (Phase 2 mission 08) |
| Performance baseline on the test copy; storage pruning rules | Recogniser review (Phase 2 mission 06) |
| D1–D4 reproduction, failure tests | OpenAPI security description, release notes, final regression |
| Linux kit on a disposable install; device matrix; docs and licensing | |

## 4. Proposed order (one mission and pull request each)

1. **Verification recipes** (docs only): rewrite the disposable-install and sheet-PDF recipes that no longer exist;
   every later mission depends on them.
2. **DR rehearsal** (homelab scripts only, no app change): isolated restore from off-site and from the weekly copy,
   measured RTO/RPO, clean-install checklist, owner decisions on retention, log backups and a dead-man's switch.
3. **Security tests + small fixes**: HTTP access matrix tests (S3), XML settings (S4), CSP if the trial is clean.
4. **Concurrency reproduction** (D1–D4) and controlled failures; fixes as separate missions if confirmed.
5. **Performance baseline + storage rules.**
6. **Dependency and base-image refresh** (between Phase 1/2 merges; deploy only with the owner's OK).
7. **Install and devices** on the release candidate.
8. **Docs, OpenAPI, licensing, v1.0 notes**, then **final regression** and the release decision.

### Decisions for the owner

- Pre-deploy backups: keep the newest one past Sunday (rollback for migrations), or keep today's rule.
- RPO: is 24 h acceptable, or add log backups / more frequent off-site runs? And the recovery model: switch to
  SIMPLE (matches today's behaviour, removes the log-growth trap) or keep FULL with log backups.
- Web server refresh (S1a): rebuild the web image with fresh base images soon, as its own small deploy.
- A dead-man's switch for the nightly and off-site jobs (where should a missing run be noticed?).
- Licensing: keep, replace or remove the upstream pictures, portraits and sheet-template logos for v1.0.
- Lint in CI and "branch must be up to date" before merge.
- The two unmerged 2026-10 fix branches: merge or close.

## 5. Missions completed *(later)*
## 6. Security review results and access matrix *(later)*
## 7. Disaster recovery rehearsal: RTO/RPO measured *(later)*
## 8. Performance baseline *(later)*
## 9. Installation and device matrix *(later)*
## 10. Final integrated regression *(later)*
## 11. Documentation, OpenAPI and licensing *(later)*
## 12. Pull requests *(later)*
## 13. v1.0 recommendation *(later)*
