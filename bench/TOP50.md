# Incremental ordered top-K report (ticket #15)

Generated 2026-12-02T22:35:56.044Z by `npm run bench:top50`.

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
| 1 | 0.0144 | 0.0681 | 53071 |
| 2 | 0.0153 | 0.0876 | 47125 |
| 3 | 0.0150 | 0.0757 | 50618 |
| 4 | 0.0166 | 0.1027 | 37541 |
| 5 | 0.0161 | 0.0779 | 45420 |

- Pooled p50: **0.0155 ms**; pooled p99: **0.0854 ms**
- Per-round p99 median: 0.0779 ms (min 0.0681, max 0.1027)
- Median throughput: 47125 updates/s
- Target p99 < 16 ms every round and pooled: **PASS**
- 1 ms stretch every round and pooled: **PASS**

## Comparisons

| Mode | p50 median of round medians | p99 median of round p99s | aggregate p99 | median updates/s |
| --- | ---: | ---: | ---: | ---: |
| Incremental ordered top-K | 0.0153 ms | 0.0779 ms | 0.0854 ms | 47125 |
| Full re-execution | 55.2724 ms | 112.3975 ms | 167.9944 ms | 16 |
| Five subscribers | 0.0597 ms | 0.1796 ms | 0.2440 ms | 13801 |
| Incremental, 25% match | 0.0155 ms | 0.0983 ms | 0.1123 ms | 45555 |
| Incremental, 50% match | 0.0133 ms | 0.0659 ms | 0.0661 ms | 54840 |
| Incremental, 75% match | 0.0137 ms | 0.0639 ms | 0.0648 ms | 53931 |

Unordered limit early-stop cost reference: p50 0.0005 ms, p99 0.0017 ms over 1000 scans. Not order-preserving; not used for delivery.

## Memory, cold start, size

| Measurement | Median |
| --- | ---: |
| Dataset fill | 88.6715 ms |
| Cold start (create + fill + subscribe/index build) | 203.2880 ms |
| Heap after fill + model | 71.5 MiB |
| Heap after subscription | 77.8 MiB |
| Subscription/index delta | 6.3 MiB |
| Core gzip | 5289 B of 10240 B (within budget) |
| Optional koi-offline gzip | 8958 B |
| Optional lokijs gzip | 20837 B |

Heap figures include the independent array model used for validation, so they are not a pure production-memory measurement. Core includes the top-K path; the offline entry is reported separately.

## Reproduce

```sh
npm ci
npm run bench:top50
```

Raw per-round JSON: `bench/results/top50.json`. This command was run 5 times in separate OS processes.
