# Incremental ordered top-K report (ticket #15)

Generated 2026-12-03T00:01:56.604Z by `npm run bench:top50`.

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

Preflight load: 3.36 / 4.64 / 5.62; postflight load: 5.97 / 5.20 / 5.66.

| Round | Load start | Load end | Node/Chrome/Playwright start | Node/Chrome/Playwright end | Other active start→end | Heavy start→end |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3.36 / 4.64 / 5.62 | 3.43 / 4.53 / 5.55 | 46/4/0 | 46/4/0 | 0→0 | 0→0 |
| 2 | 3.43 / 4.53 / 5.55 | 3.92 / 4.56 / 5.52 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |
| 3 | 3.92 / 4.56 / 5.52 | 4.06 / 4.53 / 5.48 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |
| 4 | 4.45 / 4.60 / 5.50 | 7.46 / 5.39 / 5.74 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |
| 5 | 7.46 / 5.39 / 5.74 | 5.97 / 5.20 / 5.66 | 45/4/0 | 45/4/0 | 0→0 | 0→0 |

Quiet monitor: 79 samples at 2000 ms; other node/chrome/playwright heavy: 0. Preflight/postflight heavy outside the benchmark tree: 0/0.

Process counts include idle development helpers; `active` and `heavy` exclude the benchmark process tree. The gate aborts if another node/chrome/playwright process reaches the heavy threshold.

## Method

- Gate dataset: 100,000 rows, 50% `status: pending`, 1,000 duplicated amount values, string ids with key-ascending tie order.
- Each round starts a fresh OS process, captures load/process/runtime evidence at start and end, fills the dataset, builds the subscription and shared amount index, then runs 100 warmup updates followed by 1,000 timed updates.
- A preflight/postflight `ps` snapshot plus a 2 s monitor excludes the benchmark process tree and records other node/chrome/playwright work; the gate aborts if another such process is heavy.
- Each timed interval starts before `orders.update(id, { amount })` and ends in the subscriber callback. Validation against full `query.exec()` runs every 10 updates and against an independent array model every 50 updates, outside the timed interval.
- The full re-execution comparison uses the same process after unsubscribing the incremental subscription and disabling the range index; it shares the already-maintained index write cost and runs 300 timed updates after 50 warmups.
- The multiple-subscriber comparison uses five independent subscriptions on the same query; latency ends at the last subscriber callback. Match-rate scenarios use 25%, 50%, and 75% boolean match fields.
- The random-target arbitrary-amount trace updates a random row to a random 0–999 amount. Latency covers `orders.update()` including the synchronous commit, index splice, and any notification. It is write-cost evidence for middle/head splices, not a second ordered top-K comparison.
- Unordered early-stop is a hand-rolled insertion-order model scan that stops after 50 matching rows. It is a model reference, not a library path; koidb delivers only ordered results.

## Spec gate: 100k rows, one subscriber

| Round | p50 ms | p99 ms | updates/s |
| ---: | ---: | ---: | ---: |
| 1 | 0.0139 | 0.0677 | 54032 |
| 2 | 0.0148 | 0.0742 | 51566 |
| 3 | 0.0138 | 0.0646 | 55005 |
| 4 | 0.0151 | 0.0927 | 43796 |
| 5 | 0.0149 | 0.0731 | 50265 |

- Pooled p50: **0.0145 ms**; pooled p99: **0.0781 ms**
- Per-round p99 median: 0.0731 ms (min 0.0646, max 0.0927)
- Median throughput: 51566 updates/s
- Target p99 < 16 ms every round and pooled: **PASS**
- 1 ms stretch every round and pooled: **PASS**

## Comparisons

| Mode | p50 median of round medians | p99 median of round p99s | aggregate p99 | median updates/s |
| --- | ---: | ---: | ---: | ---: |
| Incremental ordered top-K | 0.0148 ms | 0.0731 ms | 0.0781 ms | 51566 |
| Full re-execution | 47.2939 ms | 61.9163 ms | 166.0834 ms | 21 |
| Five subscribers | 0.0572 ms | 0.1150 ms | 0.1218 ms | 14911 |
| Incremental, 25% match | 0.0155 ms | 0.0931 ms | 0.0937 ms | 47335 |
| Incremental, 50% match | 0.0130 ms | 0.0571 ms | 0.0571 ms | 58523 |
| Incremental, 75% match | 0.0130 ms | 0.0566 ms | 0.0583 ms | 60238 |

Unordered limit early-stop cost reference: p50 0.0005 ms, p99 0.0017 ms over 1000 scans. Hand-rolled model scan, not a shipped library path; not order-preserving and not used for delivery.

## Random-target write trace (middle/head splices)

| Round | p50 ms | p99 ms | writes/s | deliveries |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.0637 | 0.1143 | 14064 | 0 |
| 2 | 0.0627 | 0.1111 | 15321 | 0 |
| 3 | 0.0784 | 0.1758 | 12089 | 0 |
| 4 | 0.0769 | 0.1731 | 12256 | 0 |
| 5 | 0.0722 | 0.1270 | 13217 | 0 |

- Pooled p50: **0.0700 ms**; pooled p99: **0.1586 ms**
- Per-round p99 median: 0.1270 ms (min 0.1111, max 0.1758)
- Median throughput: 13217 writes/s; median timed deliveries: 0
- This trace updates a random row to an arbitrary 0–999 amount, so the shared sorted array splices at arbitrary middle/head positions. The spec gate above instead updates current top rows near the index tail and is kept unchanged.

## Memory, cold start, size

| Measurement | Median |
| --- | ---: |
| Dataset fill | 84.6383 ms |
| Cold start (create + fill + subscribe/index build) | 185.2840 ms |
| Heap after fill + model | 71.8 MiB |
| Heap after subscription | 78.1 MiB |
| Subscription/index delta | 6.3 MiB |
| Core gzip | 5305 B of 10240 B (within budget) |
| Optional koi-offline gzip | 12223 B |
| Optional lokijs gzip | 20837 B |

Heap figures include the independent array model used for validation, so they are not a pure production-memory measurement. Core includes the top-K path; the offline entry is reported separately.

## Reproduce

```sh
npm ci
npm run bench:top50
```

Raw per-round JSON: `bench/results/top50.json`. This command was run 5 times in separate OS processes.
