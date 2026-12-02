# Offline application rehearsal

This directory holds a small, real application used for the KoiDB.js 1.0
release rehearsal. It is not a demo that reads `src/` directly: the driver packs
the package with `npm pack`, installs the tarball into a clean consumer, and
bundles `app.js` against the installed `koidb/offline` entry. If the published
entry fails to load, the rehearsal fails.

The app keeps orders and inventory in one durable offline database. It shows an
orders table backed by a live subscription, stages order and inventory edits,
saves both collections in one `db.batch`, and displays “Saved at version N” only
after that promise resolves. It can export a backup as a download, restore a
backup into a new database, and show the `busy` state in a second tab before
taking over after the owner exits.

## Run

```sh
npm ci
npm run test:rehearsal -- --channel chrome --out rehearsal/evidence/2026-12-03
```

`--channel chrome` is the default and requires installed Google Chrome Stable.
Use `--channel chromium` for the bundled Playwright Chromium used in CI. The
driver refuses to silently fall back from Chrome to Chromium.

The run needs a secure context. The local static server uses
`http://127.0.0.1:<port>`, which browsers treat as secure. The driver seeds each
persistent profile's site engagement before opening the app so the browser can
grant persistent storage. A real deployment must still ask users for persistent
storage and explain the supported browser matrix in
[`../docs/SUPPORT.md`](../docs/SUPPORT.md).

Outputs default to `test-results/rehearsal/<timestamp>/` (ignored by git). Pass
`--out` to keep a run in a tracked evidence directory. Each run writes:

- `summary.json` — steps, timing, environment, package hash, acknowledged
  records and subscription state, backup hashes, upgrade status;
- `summary.md` — the same result as a readable report;
- `screenshots/` — created, offline save, reopen after kill, busy, takeover,
  backup, fresh profile, restore, and upgrade when run;
- `backups/` — the backups downloaded outside the browser profiles, retained as
  evidence of the restore comparison.

`--keep-profiles` retains the temporary browser profiles for debugging. The
default deletes them.

## Covered path

1. Create a database once and verify the capability probe and persistent storage
   grant.
2. Stage orders and inventory and save one atomic batch.
3. Edit existing rows and save again.
4. Go offline, edit both collections, save, and verify the UI showed saved only
   after the batch promise resolved.
5. Export one committed backup to a file outside the site.
6. `SIGKILL` the browser process, relaunch the same profile, and verify every
   acknowledged order, inventory row, version, and subscription snapshot.
7. Open a second tab and observe `busy`; close the owner tab, retry, and verify
   takeover preserves the committed state.
8. Export the final backup, open a fresh persistent profile, prove the database
   is absent, restore the backup there, and verify every record and a fresh
   subscription snapshot. Re-export and compare the restored records with the
   source backup.

## Upgrade slot (#16)

The old-candidate upgrade step is deliberately pending, not simulated. After
issue #16 produces a fixture from the preceding candidate build, run the driver
with one of:

```sh
# A full Chromium profile containing the candidate database.
npm run test:rehearsal -- --channel chrome \
  --upgrade-profile /path/to/candidate-profile \
  --upgrade-db orders \
  --upgrade-expect /path/to/expected.json

# Or a candidate backup JSON.
npm run test:rehearsal -- --channel chrome \
  --upgrade-backup /path/to/candidate-backup.json \
  --upgrade-expect /path/to/expected.json
```

`--upgrade-expect` is required. It is a JSON object with any of `dbId`,
`version`, `collections`, `orders`, and `inventory`. `orders` and `inventory` are
the exact ordered subscription rows expected from the old data. The driver opens
the profile database or restores the backup, compares the supplied facts, then
exports a post-upgrade backup and records its hash. Without these flags the
summary records the step as `pending` with the #16 reason; it never reports a
fake pass.

The profile fixture must be a closed Chromium profile created by the candidate
build on the same origin. The driver copies it before launching, so the original
fixture is not modified.
