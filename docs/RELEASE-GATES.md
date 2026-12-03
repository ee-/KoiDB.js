# KoiDB.js 1.0 release gates

This record covers the candidate built before the rename to bananaDB. The
recorded tarball digests refer to `koidb`. Publication is paused.

This is the final gate record for GitHub issue #17 and release spec #5. Every row
has a rerunnable command, a measured result, an evidence link, and a verdict.
The release owner decides whether to merge, tag, and publish; this table does not
perform any of those actions.

- Release owner: **@ee-** (Tian Wang)
- Ticket: [#17](https://github.com/ee-/bananaDB/issues/17)
- Parent spec: [#5](https://github.com/ee-/bananaDB/issues/5)
- Release candidate main: `3208c14ace3546569f1b10ab8ef280143e6407e8`
  (`#27` on top of `#29`, `#26`, and the rest of the feature queue)
- Clean evidence commit: `7e26845ab202a5d55a29cc168e148c72dface459`
- Package under test: `koidb@1.0.0`, tarball `koidb-1.0.0.tgz`,
  **50,277 bytes**, SHA-256
  `caf54ede6aa821f99269b4df67dfb91c202b6d6e1a1afbf977a2096956abfa6b`
- Engineering gates: **PASS** for the measured rows below.
- Release status: **BLOCKED** on human-owned gates and publication authorization:
  (A) the release owner must confirm the pre-registered host is the actual
  reference device; (B) a named real application/adopter must run the release
  candidate and accept the result; (C) the release owner must authorize the tag,
  npm publication, and GitHub Release. The project-built rehearsal is engineering
  evidence, not an external adopter run.

| Gate | Promise | Commit/PR | Rerunnable command | Measured result | Evidence | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Core correctness | Typed CRUD, queries, atomic batches, subscriptions, and top-K results agree with an independent array model; no known wrong result. | `3208c14`; PRs [#19](https://github.com/ee-/bananaDB/pull/19), [#21](https://github.com/ee-/bananaDB/pull/21), [#23](https://github.com/ee-/bananaDB/pull/23), [#27](https://github.com/ee-/bananaDB/pull/27) | `npm run test:unit && npm run test:acceptance && npm run test:seeds` | 73 unit tests and 238 acceptance tests passed. Seeded differential, batch, subscription, range, and top-K scenarios passed; `npm run test:seeds` passed seeds 1, 42, 20261202 and order backfill. | [`test/unit`](../test/unit), [`test/acceptance`](../test/acceptance), [`test/scenario`](../test/scenario) | **PASS** |
| Browser and packed consumer | The public browser entry and the packed tarball entry behave the same as Node. | `3208c14` + this PR | `npm run test:browser && npm run test:pack` | Browser suite: 17 checks. Packed consumer: Node ESM, TypeScript declarations, Chromium import, and 85 packed offline checks passed. | [`scripts/browser`](../scripts/browser), [`scripts/test-pack.ts`](../scripts/test-pack.ts) | **PASS** |
| Durable commit and recovery | A batch resolves only after strict IndexedDB completion; a browser-process kill preserves every acknowledged commit; interruption before commit leaves no partial batch. | `3208c14`; PRs [#20](https://github.com/ee-/bananaDB/pull/20), [#22](https://github.com/ee-/bananaDB/pull/22), [#24](https://github.com/ee-/bananaDB/pull/24), [#25](https://github.com/ee-/bananaDB/pull/25) | `npm run test:offline && npm run test:chrome:required && npm run test:rehearsal -- --channel chrome` | Chromium 159.0.8154.6: 85 checks. Chrome Stable 158.0.8127.89: 85 checks. Rehearsal: offline save at v3, SIGKILL, reopen, second-tab `busy`, takeover preserved 5 orders, 3 inventory rows, version 3, and a rebuilt subscription. | [`rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/summary.md`](../rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/summary.md) | **PASS** |
| Injected faults and quota | Quota rejection, interrupted writes, and missing/failed storage operations preserve old data and never acknowledge a failed save. | `08d4519`; [PR #26](https://github.com/ee-/bananaDB/pull/26) | `npm run test:fault` | 16 seeded fault scenarios ran inside the 85-check suite. They cover kill at each pre-acknowledgement boundary, quota at the meta/record put, transaction abort, version conflict, corrupt record/meta, newer format/schema, permission denial, and missing Web Locks. All passed. | [PR #26](https://github.com/ee-/bananaDB/pull/26), [`scripts/browser/offline.ts`](../scripts/browser/offline.ts) | **PASS** |
| v1 upgrade and downgrade | The real rc.1 fixture and frozen v1 client migrate to v2 with every record/order/sequence/version preserved; interrupted migration retains a restorable recovery copy; a v1 client refuses v2. | `382d1d1`; [PR #29](https://github.com/ee-/bananaDB/pull/29) + this PR | `npm run test:upgrade && npm run test:rehearsal -- --channel chrome` | `test:upgrade`: 12 checks in Chromium 159.0.8154.6. Rehearsal: rc.1 v1 DB (version 2, sequences `{orders:3,inventory:2}`) migrated to v2 with 5 records, same `dbId`/`createdAt`, v2 backup checksums; checked-in `rc1-backup.json` restored as v2 with 4 records and sequences `{orders:3,stock:1}`; frozen v1 client returned `format_too_new` for both database and backup; interrupted meta-boundary migration retained a v1 recovery backup, restored it to v2, proved the v1 DB intact, retried, and cleared the copy. | [Rehearsal summary](../rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/summary.md), [`MIGRATION.md`](../MIGRATION.md) | **PASS** |
| Backup and restore | Export is one committed point; restore is validated into a new database, never overwrites the source, and preserves values, order, counters, version, and id. | `e5cdbe7`; [PR #25](https://github.com/ee-/bananaDB/pull/25) + this PR | `npm run test:offline && npm run test:rehearsal -- --channel chrome` | Offline suite covers round-trip, malformed/truncated/checksum/unknown-format rejection, same-name fresh-profile restore, and source preservation. Rehearsal exported v3 outside the profile and restored in a fresh profile: 8 records, same `dbId`, version, collection order, checksum-valid v2 backup, fresh subscription. | [`docs/adr/0003-backup-format.md`](adr/0003-backup-format.md), [rehearsal summary](../rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/summary.md) | **PASS** |
| Interactive performance | 100,000 orders, 50% pending, one subscriber, update one current top-50 row, deliver the correct top 50; five independent quiet rounds; p99 from committed in-memory update to delivery <16 ms (1 ms stretch). | `3208c14`; [PR #27](https://github.com/ee-/bananaDB/pull/27) | `npm run bench:top50` | Per-round p99 **0.0677, 0.0742, 0.0646, 0.0927, 0.0731 ms** (range **0.0646–0.0927 ms**); pooled p99 **0.0781 ms**; p50 **0.0145 ms**; median **51,566 updates/s**. Every round and pooled result passes <16 ms and the 1 ms stretch. Five subscribers p99 0.1150 ms; full re-execution p99 61.9163 ms (per-round median). | [`bench/TOP50.md`](https://github.com/ee-/bananaDB/blob/86be982b58630960966ef39e43a0b0a8f1ad3434/bench/TOP50.md), [`bench/results/top50.json`](https://github.com/ee-/bananaDB/blob/86be982b58630960966ef39e43a0b0a8f1ad3434/bench/results/top50.json) | **PASS** |
| Reference device confirmation | The pre-registered release host is the actual reference device for the 1.0 performance claim, confirmed by the release owner. | **HUMAN-OWNED** | Review `bench/REFERENCE.md`; `npm run bench:top50` | Host record: Apple M5 Max, macOS 26.5.2 arm64, Node v26.14.0, Chrome Stable 158.0.8127.89. Engineering p99 0.0646–0.0927 ms passed; owner confirmation of this device is **not recorded**. | [`bench/REFERENCE.md`](../bench/REFERENCE.md), [`bench/TOP50.md`](https://github.com/ee-/bananaDB/blob/86be982b58630960966ef39e43a0b0a8f1ad3434/bench/TOP50.md) | **HUMAN-OWNED / OPEN** |
| Size and optional modules | Core ESM gzip ≤10 KiB; optional modules reported separately. | `3208c14` + this PR | `npm run verify:release && npm run bench:top50` | `verify:release` from the packed tarball: core **5,319 B** gzip of 10,240 B (minified 16,767 B); `koidb/offline` **12,220 B** gzip (minified 42,080 B), reported without a budget. `bench:top50` recorded core **5,305 B** and offline **12,223 B**. Both core measurements are within budget. | [`package-verification.md`](../rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/package-verification.md), [`bench/TOP50.md`](https://github.com/ee-/bananaDB/blob/86be982b58630960966ef39e43a0b0a8f1ad3434/bench/TOP50.md) | **PASS** |
| Recorded runtime baseline | Reproducible five-round Node and browser baseline with pinned host, runtime, seed, and command. | `b4cbfe5`; [PR #18](https://github.com/ee-/bananaDB/pull/18) | `npm run bench:release` | Five Node and five Chrome Stable 158.0.8127.89 rounds recorded on 2026-12-02 (395 s). That baseline records point workloads; the interactive gate above is the #15 quiet-run evidence. | [`bench/REFERENCE.md`](../bench/REFERENCE.md), [`bench/results/release/baseline.json`](../bench/results/release/baseline.json) | **PASS (baseline)** |
| Distribution and license | Packed tarball contains runtime, declarations, MIT license, security channel, changelog, migration guide, and support matrix; zero runtime dependencies; no Node built-ins, `require`, `eval`, or `new Function` in browser entries; Node ESM and browser consumers load from the installed tarball. | `3208c14` + this PR | `npm run verify:release && npm run test:pack` | 14 verification checks passed, including a `node-18-rejected` negative check: a manifest declaring `>=18` fails. 50,277-byte tarball, 24 JavaScript files with relative imports only, zero dependencies, MIT license, both exports and declarations, Node ESM, TypeScript, and Chromium consumers passed. | [`package-verification.md`](../rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/package-verification.md), [`scripts/release-verify.ts`](../scripts/release-verify.ts) | **PASS** |
| CI | Types, Node, browser, offline, and pack checks run on every push/PR for Node 20 and 22. | [PR #28](https://github.com/ee-/bananaDB/pull/28) | GitHub Actions `ci` workflow (`.github/workflows/ci.yml`) | All four Node 20/22 `test` jobs passed on the final pushed head. | [PR #28 checks](https://github.com/ee-/bananaDB/pull/28/checks), [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | **PASS** |
| Support, limits, and ownership | Publish tested browser/device/OS and Node range, known limits, error handling, security channel, migration rules, changelog, and a named release owner. | This PR | Review [`docs/SUPPORT.md`](SUPPORT.md), [`SECURITY.md`](../SECURITY.md), [`CHANGELOG.md`](../CHANGELOG.md), [`MIGRATION.md`](../MIGRATION.md) | Support matrix pins Google Chrome Stable 158.0.8127.89 on macOS 26.5.2 arm64 (Apple M5 Max) and CI Chromium 1255 / Chrome for Testing 159.0.8154.6 on Node 20/22. `engines.node` is `>=20`; Node 18 is EOL and unsupported. Limits cover power loss, eviction, site-data deletion, single-writer, quota, migration space, browser support, and backup integrity. Owner is @ee-. | [`docs/SUPPORT.md`](SUPPORT.md), [`SECURITY.md`](../SECURITY.md), [`CHANGELOG.md`](../CHANGELOG.md), [`MIGRATION.md`](../MIGRATION.md) | **PASS** |
| Real offline application rehearsal | A real app runs from the packed tarball through offline editing, browser termination, takeover, off-site backup, restore in a fresh profile, rc.1 upgrade, v1 downgrade refusal, and interrupted-migration recovery; every acknowledged record/order/subscription is verified. | This PR; upgrade from [#29](https://github.com/ee-/bananaDB/pull/29) | `npm run test:rehearsal -- --channel chrome` | All 22 steps passed in Chrome Stable 158.0.8127.89 from the installed tarball, not `src/`: v0 create, v1 batch save, v2 edit, v3 offline save, export, SIGKILL, reopen, busy, takeover, final export, fresh-profile `not_found`, restore, fixture provenance, v1 creation, v2 migration, v1 refusal, fixture restore, interrupted migration, recovery restore, v1-intact check, retry, and recovery cleanup. | [`summary.md`](../rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/summary.md), [`package-verification.md`](../rehearsal/evidence/2026-12-03-chrome-158.0.8127.89/package-verification.md) | **PASS (PROJECT-BUILT)** |
| Named real offline application/adopter | A named, real application or external adopter runs the release candidate and accepts the offline results. | **HUMAN-OWNED** | External run; no repository-only command can satisfy this gate | No external adopter run is recorded. The `rehearsal/` app is project-built engineering evidence; it does not satisfy this gate. | [`rehearsal/README.md`](../rehearsal/README.md) | **HUMAN-OWNED / OPEN** |

## Review follow-up

The release-candidate follow-up reran the [Top-50 workload from the packed
ESM entry](../bench/TOP50.md). The report records the tarball digest, runtime,
five independent processes, and full-query and reference-model checks for
every timed update. The source and packed offline suites each passed 86 checks,
including the new missing-record scenario in the 17-seed fault matrix.

The packed offline suite also measured eight consecutive one-record insert
batches in Chrome for Testing 159.0.8154.6, Node v22.23.2, on macOS 26.5.2 arm64
with a persistent browser profile and one active collection-query subscriber.
The browser clock measured from immediately before calling `db.batch` through
strict IndexedDB completion and then through promise resolution. Reproduce with
`npm run test:pack` and locate the packed offline subscription latency output.

| Interval | Samples (ms, rounded to the browser clock's 0.1 ms resolution) |
| --- | --- |
| Batch start to strict transaction complete | 0.9, 0.5, 0.6, 0.5, 0.4, 0.6, 0.4, 0.4 |
| Batch start to acknowledgement | 1.0, 0.5, 0.6, 0.5, 0.4, 0.6, 0.4, 0.4 |

These samples describe the one-row workload and its subscription delivery.

The final package passed all 14 checks in `npm run verify:release`. The
50,423-byte archive has SHA-256
`1bd97ac76c5e7d039c9cae89051fc67a962962ed6cddcd534f764b0d6e4379e9`.
Its core is 5,449 B gzip against the 10,240 B budget. All 46 runtime and
declaration files matched the benchmark package byte for byte after the review
documentation edits.

## Release decision

**Engineering gates PASS; release is BLOCKED.** The measured engineering rows
have executed evidence on the release-candidate tree: correctness, durability,
injected faults, v1 upgrade and downgrade refusal, interrupted-migration
recovery, backup/restore, the five-round 16 ms/1 ms performance gate, the 10 KiB
core budget, the packed tarball, CI, support documentation, and the project-built
rehearsal.

Release remains blocked on:

- **(A) Reference device confirmation** — the release owner must confirm that
  the pre-registered Apple M5 Max/macOS 26.5.2/Chrome Stable 158.0.8127.89 host
  is the actual 1.0 reference device. The measurement is not a substitute for
  that human confirmation.
- **(B) Named real application/adopter** — a named external application or
  adopter must run the release candidate and accept the offline result. The
  `rehearsal/` app is project-built evidence, not third-party adoption.
- **(C) Publish authorization** — the release owner must authorize the merge,
  `v1.0.0` tag, npm publication, and GitHub Release. This PR intentionally does
  none of those.
