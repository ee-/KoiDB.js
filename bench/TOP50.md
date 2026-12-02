# Incremental ordered top-K report (ticket #15)

Generated 2026-12-02T22:46:42.016Z by `npm run bench:top50`.

## Environment

| Field | Value |
| --- | --- |
| Node | v26.14.0 |
| OS / arch | darwin 25.5.0 / arm64 |
| CPU | Apple M5 Max |
| Rows | 100000 |
| Top-K limit | 50 |
| Rounds (fresh OS processes) | 5 |
| Seed / trace | 20261202, deterministic updates of one current top-50 row |

## Method

- Gate dataset: 100,000 rows, 50% `status: pending`, 1,000 duplicated amount values, string ids with key-ascending tie order.
- Each round starts a fresh OS process, fills the dataset, builds the subscription and shared amount index, then runs 100 warmup updates followed by 1,000 timed updates.
- Each timed interval starts before `orders.update(id, { amount })` and ends in the subscriber callback. Validation against full `query.exec()` runs every 10 updates and against an independent array model every 50 updates, outside the timed interval.
- The full re-execution comparison uses the same process after unsubscribing the incremental subscription and disabling the range index; it shares the already-maintained index write cost and runs 300 timed updates after 50 warmups.
- The multiple-subscriber comparison uses five independent subscriptions on the same query; latency ends at the last subscriber callback. Match-rate scenarios use 25%, 50%, and 75% boolean match fields.
- Unordered early-stop is a manual insertion-order scan that stops after 50 matching rows. It is a cost reference only and is not an ordered result.

## Gate: 100k rows, one subscriber

| Round | p50 ms | p99 ms | updates/s |
| ---: | ---: | ---: | ---: |
| 1 | 0.0153 | 0.0729 | 49811 |
| 2 | 0.0153 | 0.0670 | 49851 |
| 3 | 0.0152 | 0.0707 | 50068 |
| 4 | 0.0148 | 0.0686 | 52133 |
| 5 | 0.0155 | 0.0815 | 45789 |

- Pooled p50: **0.0152 ms**; pooled p99: **0.0750 ms**
- Per-round p99 median: 0.0707 ms (min 0.0670, max 0.0815)
- Median throughput: 49851 updates/s
- Target p99 < 16 ms every round and pooled: **PASS**
- 1 ms stretch every round and pooled: **PASS**

## Comparisons

| Mode | p50 median of round medians | p99 median of round p99s | aggregate p99 | median updates/s |
| --- | ---: | ---: | ---: | ---: |
| Incremental ordered top-K | 0.0153 ms | 0.0707 ms | 0.0750 ms | 49851 |
| Full re-execution | 48.7283 ms | 60.0422 ms | 113.8982 ms | 20 |
| Five subscribers | 0.0592 ms | 0.1159 ms | 0.1382 ms | 14943 |
| Incremental, 25% match | 0.0162 ms | 0.1033 ms | 0.1031 ms | 42293 |
| Incremental, 50% match | 0.0133 ms | 0.0670 ms | 0.0654 ms | 53436 |
| Incremental, 75% match | 0.0134 ms | 0.0596 ms | 0.0635 ms | 57870 |

Unordered limit early-stop cost reference: p50 0.0005 ms, p99 0.0017 ms over 1000 scans. Not order-preserving; not used for delivery.

## Memory, cold start, size

| Measurement | Median |
| --- | ---: |
| Dataset fill | 85.9115 ms |
| Cold start (create + fill + subscribe/index build) | 185.5177 ms |
| Heap after fill + model | 71.5 MiB |
| Heap after subscription | 77.8 MiB |
| Subscription/index delta | 6.3 MiB |
| Core gzip | 5289 B of 10240 B (within budget) |
| Optional koi-offline gzip | 10863 B |
| Optional lokijs gzip | 20837 B |

Heap figures include the independent array model used for validation, so they are not a pure production-memory measurement. Core includes the top-K path; the offline entry is reported separately.

## Reproduce

```sh
npm ci
npm run bench:top50
```

Raw per-round JSON: `bench/results/top50.json`. This command was run 5 times in separate OS processes.
