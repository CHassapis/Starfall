# Phase 4B: what was taken from the community forks

Status: **complete** (merged and live since 2026-12-17). The requirements are the P4-B rows of
[DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md); the credits are in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).

## 1. Forks reviewed

| Fork | Branch, head | Author | Licence |
|---|---|---|---|
| AutomaticPotato/Starfall | `aurora-server`, `d1d79716` | Jeroen Jonker (@AutomaticPotato) | MIT (a fork of this repository) |
| giacomo-macrini/Starfall | `dev/local-setup`, `a49443e7` | Giacomo Macrini (@giacomo-macrini) | MIT (a fork of this repository) |

The heads were checked again on 2026-12-23: neither fork has a commit newer than the ones below. Each has no other
independent work (giacomo-macrini's `aurora-server` is a plain copy of ours). The French localisation fork is out of
scope by the owner's decision and was not opened.

## 2. Decision for each contribution

| Mission | Source commit | Was it missing here? | Decision | Starfall |
|---|---|---|---|---|
| 4B.1 local Windows development | `e3c271a0b07254297df8fad799d695e1a9f41825` | yes | taken as it is (`git cherry-pick -x`), then a build fix and wording | #70, `821f3e59` |
| 4B.2 CORS before the access checks | same commit | yes: a development preflight counted as an admin write and got 403 without CORS headers | taken; two regression tests added | #70 |
| 4B.3 Aspire starts only the app | `a49443e782199f156ea26a6fbfe8c1c8d2d5b159` | yes: three unused scaffolds were started | taken as it is; the sources stay, nothing is deleted | #70, `d03802e1` |
| 4B.4 ids on plain-http LAN addresses | `e2b1e2d7ca7cc7e36d80836eaa2e21e131105b93` | yes: "Add attack" and "Add companion" failed with `crypto.randomUUID is not a function` | **adapted**: Web Crypto random bytes instead of the fork's `Math.random` | #65, `d3c4e0d9` |
| 4B.5 print only the stat block | `2d23b7518f89cc65ca739317abb3df8ad7962dc9` | yes | taken as it is | #67, `a7cabfc3` |
| 4B.6 backups of a custom Compose install | `4bbca02d` (first taken as `97fc4727`) | no | in Starfall since #25 with the author's commit; ours also makes restore, update and rollback refuse that case. No change | #25, `0cd2b886` |
| 4B.7 Moon Druid, features a subclass replaces | `d1d797162fc1810e9dce5ef11acb19266f3a7370` | engine: no (#38 does the same and also re-runs the rules, keeps unknown terms harmless and caches per content version); one test case: yes | engine change **not taken**; its test scenario **adapted** | #69, `cf2b1f6a` |

Nothing was deferred. The only thing rejected is the fork's engine change in 4B.7, because newer code here covers it.

## 3. Authorship and licence

- The three cherry-picked commits have the contributors as their author in `aurora-server`, checked in the history
  after the merge (`git log --author`), with the source commit recorded by `-x`.
- The two adapted commits carry a `Co-authored-by` line with the name and address from the original commit's metadata.
- Contributors' own co-author lines (a coding assistant they used) are kept as written.
- Pull requests were merged with merge commits, never squashed, so the authorship survived.
- GitHub shows a contributor in its statistics only when the commit's address belongs to an account. That is outside
  this repository's control and is not promised.

## 4. Release awareness and forks (4B.9)

Starfall's own work (#71), no community code.

- **Content page, admins only**: the installed version and commit, the newest official release, whether it is newer,
  when it was last looked up, the release notes and the update command to copy.
- At most once a day, and only when an admin opens the page: two anonymous requests to GitHub. A failed look-up waits
  an hour. Nothing about the server, its characters or players is sent. There is no background service.
- `STARLIGHTS_RELEASE_CHECK=false` turns it off; `Updates:Repository` points a fork at its own releases.
- A fork or a changed copy is told that its version is not on the official history. An official release is then never
  offered as an update to install over it.
- `deploy/maintenance/update.sh` keeps all its safeguards (fast-forward only, refuses local changes, verified backup
  first). [maintenance.md](../maintenance.md) explains how an official clone, an unchanged fork, a changed fork and a
  ZIP download get new versions, without resets or forced pushes.

| Situation | How it was checked |
|---|---|
| Same version, older version, newer development build, diverged copy, unknown commit | unit test of the classification (six cases) |
| Drafts and prereleases left out | GitHub's "latest release" excludes them by definition |
| Turned off | integration test |
| GitHub not reachable, rate limit | code path reports "check failed" and tries again after an hour; read, not simulated |
| On a real server | live since 2026-12-17: the Content page shows the release line |
| Changes nothing | the check only reads; no Git command, file or database write is involved |

## 5. Tests added

| Test | What it holds |
|---|---|
| `AccessControlEndpointTests` (+2) | a preflight from another origin gets no CORS headers and the write behind it stays 403 and changes nothing; a preflight never stands in for the admin key |
| `id.test.ts` (6) | native ids, version-4 ids from random bytes, 2,000 unique ids within the server's length limit, no Web Crypto, short tokens |
| `entry-view.test.tsx` (2, the contributor's) | "Stat block only" hides the lore and keeps the stat block; a full print is unchanged |
| `RegistrationProcessorTests` (+2) | a character that already has a feature loses it when its replacement arrives, and keeps it otherwise |
| `ReleaseCheckTests` (7) | the classification above, and the off switch |

The removal test fails when Starfall's removal is switched off, so it guards the behaviour.

## 6. Verification

- **Ids on a plain-http address**: a browser with `randomUUID` removed: the old build throws, the new one opens the draft
  with no page error.
- **Printing**: Goblin printed from the test copy: 3 pages in full, 1 page with "Stat block only", armour class and actions
  included.
- **CORS**: the access-control suite. Production is served from one origin behind nginx and allows no other.
- **Backups**: the reconciliation read both versions of `backup.sh` and `lib.sh`; the restore rehearsals of Phase 3 ran on
  our version.
- **Feature replacement**: the unit tests above, and the regression gate over every real character on each release.
- **Local development**: CI builds the whole solution, the AppHost included. The Windows instructions were read
  against the code; **they were not run on a Windows machine**.

## 7. Size and dependencies

Six pull requests: 963 lines added and 59 removed (449 of code, 266 of tests, 157 of documentation and notices, 91 of the
generated API description). No new dependency, service or container; one new setting, the release check's off switch.

## 8. Limits and recommendation

- Running the development setup on real Windows is unverified.
- Both forks are fully reconciled. There is nothing left to integrate from them for v1.0.
