# Incremental ordered top-K report (ticket #15)

Generated 2026-12-03T11:23:50.920Z by `npm run bench:top50`.

## Environment

| Field | Value |
| --- | --- |
| Node | v26.14.0 |
| V8 | 14.6.202.34-node.58 |
| OS / arch | darwin 25.5.0 / arm64 |
| CPU | Apple M5 Max |
| Rows | 100000 |
| Top-K limit | 50 |
| Rounds (fresh OS processes) | 5 |
| Seed / spec gate trace | 20261202, deterministic updates of one current top-50 row |
| Write trace | deterministic random row + arbitrary 0–999 amount |

## Quiet-machine evidence

Preflight load: 5.49 / 5.61 / 4.80; postflight load: 44.53 / 17.33 / 9.70.

| Round | Load start | Load end | Node/Chrome/Playwright start | Node/Chrome/Playwright end | Other active start→end | Heavy start→end |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 5.49 / 5.61 / 4.80 | 5.12 / 5.46 / 4.82 | 46/4/0 | 46/4/0 | 0→0 | 0→0 |
| 2 | 5.12 / 5.46 / 4.82 | 5.93 / 5.60 / 4.93 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |
| 3 | 5.93 / 5.60 / 4.93 | 6.14 / 5.77 / 5.06 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |
| 4 | 6.14 / 5.77 / 5.06 | 10.14 / 7.59 / 5.87 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |
| 5 | 10.14 / 7.59 / 5.87 | 44.53 / 17.33 / 9.70 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |

Quiet monitor: 258 samples at 2000 ms; other node/chrome/playwright heavy: 0. Preflight/postflight heavy outside the benchmark tree: 0/0.

Process counts include idle development helpers; `active` and `heavy` exclude the benchmark process tree. The gate aborts if another node/chrome/playwright process reaches the heavy threshold.

## Method

- Packed public ESM entry. Tarball SHA-256: `83d998dba4dfc034c9e4b73366f24018df890970eda7bcdaf0ee5ded285fcbcb`.

- Gate dataset: 100,000 rows, 50% `status: pending`, 1,000 duplicated amount values, string ids with key-ascending tie order.
- Each round starts a fresh OS process, captures load/process/runtime evidence at start and end, fills the dataset, builds the subscription and shared amount index, then runs 100 warmup updates followed by 1,000 timed updates.
- A preflight/postflight `ps` snapshot plus a 2 s monitor excludes the benchmark process tree and records other node/chrome/playwright work; the gate aborts if another such process is heavy.
- Each timed interval starts before `orders.update(id, { amount })` and ends in the subscriber callback. Every timed gate delivery is compared with full `query.exec()` with the range index disabled and with an independent array model, outside the timed interval.
- The full re-execution comparison uses the same process after unsubscribing the incremental subscription and disabling the range index; it shares the already-maintained index write cost and runs 300 timed updates after 50 warmups.
- The multiple-subscriber comparison uses five independent subscriptions on the same query; latency ends at the last subscriber callback. Match-rate scenarios use 25%, 50%, and 75% boolean match fields.
- The random-target arbitrary-amount trace updates a random row to a random 0–999 amount. Latency covers `orders.update()` including the synchronous commit, index splice, and any notification. It is write-cost evidence for middle/head splices, not a second ordered top-K comparison.
- Unordered early-stop is a hand-rolled insertion-order model scan that stops after 50 matching rows. It is a model reference, not a library path; koidb delivers only ordered results.

## Spec gate: 100k rows, one subscriber

| Round | p50 ms | p99 ms | updates/s |
| ---: | ---: | ---: | ---: |
| 1 | 0.0727 | 0.1224 | 13554 |
| 2 | 0.0750 | 0.1420 | 13046 |
| 3 | 0.0707 | 0.1087 | 14042 |
| 4 | 0.0852 | 0.2088 | 10845 |
| 5 | 0.0789 | 0.1495 | 12200 |

- Pooled p50: **0.0775 ms**; pooled p99: **0.1481 ms**
- Per-round p99 median: 0.1420 ms (min 0.1087, max 0.2088)
- Median throughput: 13046 updates/s
- Target p99 < 16 ms every round and pooled: **PASS**
- 1 ms stretch every round and pooled: **PASS**

## Comparisons

| Mode | p50 median of round medians | p99 median of round p99s | aggregate p99 | median updates/s |
| --- | ---: | ---: | ---: | ---: |
| Incremental ordered top-K | 0.0750 ms | 0.1420 ms | 0.1481 ms | 13046 |
| Full re-execution | 52.8841 ms | 73.1987 ms | 240.7241 ms | 19 |
| Five subscribers | 0.0608 ms | 0.2710 ms | 0.5169 ms | 13368 |
| Incremental, 25% match | 0.0161 ms | 0.1018 ms | 0.1769 ms | 43630 |
| Incremental, 50% match | 0.0139 ms | 0.0847 ms | 0.1145 ms | 47512 |
| Incremental, 75% match | 0.0139 ms | 0.0728 ms | 0.1014 ms | 51433 |

Unordered limit early-stop cost reference: p50 0.0005 ms, p99 0.0017 ms over 1000 scans. Hand-rolled model scan, not a shipped library path; not order-preserving and not used for delivery.

## Random-target write trace (middle/head splices)

| Round | p50 ms | p99 ms | writes/s | deliveries |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.0559 | 0.1008 | 17853 | 0 |
| 2 | 0.0715 | 0.1271 | 14089 | 0 |
| 3 | 0.0694 | 0.1312 | 14238 | 0 |
| 4 | 0.0630 | 0.1167 | 14453 | 0 |
| 5 | 0.1005 | 0.1879 | 9736 | 0 |

- Pooled p50: **0.0681 ms**; pooled p99: **0.1729 ms**
- Per-round p99 median: 0.1271 ms (min 0.1008, max 0.1879)
- Median throughput: 14238 writes/s; median timed deliveries: 0
- This trace updates a random row to an arbitrary 0–999 amount, so the shared sorted array splices at arbitrary middle/head positions. The spec gate above instead updates current top rows near the index tail and is kept unchanged.

## Memory, cold start, size

| Measurement | Median |
| --- | ---: |
| Dataset fill | 93.0235 ms |
| Cold start (create + fill + subscribe/index build) | 214.6628 ms |
| Heap after fill + model | 71.8 MiB |
| Heap after subscription | 78.1 MiB |
| Subscription/index delta | 6.3 MiB |
| Core gzip | 5437 B of 10240 B (within budget) |
| Optional koi-offline gzip | 12202 B |
| Optional lokijs gzip | 20837 B |

Heap figures include the independent array model used for validation, so they are not a pure production-memory measurement. Core includes the top-K path; the offline entry is reported separately.

## Reproduce

```sh
npm ci
npm run bench:top50
```

Raw per-round JSON: `bench/results/top50.json`. This command was run 5 times in separate OS processes.
