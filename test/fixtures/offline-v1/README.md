# rc.1 offline fixture

These files were produced from the real `koidb@1.0.0-rc.1` candidate at commit
`08d451960fa2cbb4f1ddb0bc0f25d71aa1f30b76` in Chrome Stable
`158.0.8127.89` on macOS 26.5.2 arm64. See `provenance.json` for steps,
tarball hash, fixture hashes, and the creation timestamp/DB identity.

- `rc1-db.json` — raw IndexedDB meta and records exported with `getAll`/
  `getAllKeys`.
- `rc1-backup.json` — the rc.1 client's own v1 `exportBackup()` result.
- `v1-client.iife.js` — the installed rc.1 package bundled for browser use.
  Its SHA-256 is recorded in provenance.

Reproduce and verify with:

```sh
npm run fixture:v1
```

The script loads the frozen v1 client, creates the same `rc1-orders` database
and batches in Chrome, exports raw IDB and a v1 backup, validates both, and
compares schema, collection order, sequence counters, committed version, every
record key/value/order, content hashes, and the frozen-client hash. Since the
old client generates random dbId/timestamps, those fields are treated as
volatile; all data and format invariants are compared. Reproduced artifacts
and a verification JSON are written under `test-results/fixture-v1/`.
