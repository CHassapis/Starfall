# Operations

Owner approval is needed for push, merge, deploy, tags and any production change (`docs/ai/DEVELOPMENT_DIRECTIVE.md`).

## Change routine

1. A worktree on its own short-lived branch from `aurora-server`; never edit another agent's files.
2. Tests (testing.md), then the publish checks (no secrets, no book text, no character files in history).
3. Push the feature branch, open a pull request to `aurora-server`; CI must pass (rulesets refuse direct pushes).
4. With the owner's OK: merge, then deploy.

## Deploy (any install)

1. Snapshot every character's figures; take a verified database backup (`BACKUP … WITH CHECKSUM` and
   `RESTORE VERIFYONLY`); tag the running images as a rollback point.
2. Build, then recreate **only** the API and web containers with `--no-deps`
   (`docker compose up -d --no-deps --force-recreate <api> <web>`): without it Compose follows the dependency chain
   and recreates the database too. Run migrations on their own first when a release has them.
3. Content code changed: `import <index> --update` for each index, homebrew too, then reprocess, only while nobody plays.
   An install from the kit does it with `./admin.sh update --force`. The Compendium's builder changed (`FORMAT`): build its
   data again.
4. Verify: status endpoint shows the new commit, snapshot identical (or only the expected changes), no API errors,
   the public entry point still asks for its password, a read-only browser check.

Community-kit installs do all of this with `deploy/maintenance/update.sh` (backup, kept image, migrations, checks)
and undo it with `rollback.sh`; `restore.sh` restores a verified backup. Rolling back an image does not undo a
migration: restore the backup taken before it.

## Backups and recovery

What must be kept: the database (characters, campaigns, players, homebrew records), portraits, campaign pictures,
custom art, the homebrew folder and the server's settings file. Content (Aurora, 5etools) can be downloaded again.
Kit: `deploy/maintenance/backup.sh` and `verify.sh`; see `docs/maintenance.md`. Test a restore on a disposable install,
never over production.

## Security and dependencies

Patch versions within the same major first; record any accepted advisory with its reason (runtime vs build-only).
Never weaken access checks to make a feature or a test pass. Report findings without printing secrets.

## Community contributions

Keep authorship: `git cherry-pick -x <sha>` for a commit taken as is; an adaptation commit names the source repository,
full commit and a verified `Co-authored-by`. Record it in `THIRD_PARTY_NOTICES.md` and the release notes. Do not open
issues or pull requests elsewhere on the owner's behalf.
