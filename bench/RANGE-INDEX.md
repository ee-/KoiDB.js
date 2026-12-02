# Range index report (ticket #14)

Measured on 2026-12-03 with `npm run bench:range` on the host below. The
command prints the full JSON, writes `bench/results/range-index.json`, and
prints the table rendered here; numbers are not hand-picked.

## Environment

| Field | Value |
| --- | --- |
| Node | v26.14.0 |
| OS / arch | darwin 25.5.0 / arm64 |
| CPU | Apple M5 Max |
| Rows | 50,000 for read/write, 20,000 for memory |
| Core | esbuild minified, gzip level 9 |

## Method

- Dataset: ids `o0..o49999`, `amount = (i * 2654435761) % 100000` (0–99,999),
  plus `note`, `status`, and `mixed` fields. A separate deterministic dataset
  with eight numeric fields is used for the memory pass.
- Read case: 400 timed queries per repetition, three repetitions, median
  reported; 50, 20, and 20 warmups. The timed bound sequence restarts from the
  same seed after warmup. Each query selects a 1,000-wide (about 1%) `amount`
  window, orders by `amount` ascending, and limits to 50. Query construction,
  filtering, ordering, result copies, and the `limit` are included. The indexed
  runs build the `amount` index before timing; the full scan runs set
  `setRangeIndexEnabled(false)`. Every run returns the same checksum.
- Write cases: 2,000 timed operations after 100 warmups per run, three fresh
  stores per case, median reported. The indexed store builds one `amount`
  index first; the plain store has no index. `updateIndexed` changes `amount`,
  `updateOther` changes `note`, `insertIndexed` inserts a new key, and
  `deleteIndexed` deletes an existing key. Checksums match between indexed and
  plain stores.
- Memory: one store with 20,000 rows and eight numeric fields. One index is
  built per field on the same store; `global.gc()` runs before and after each
  build, and the report uses the median incremental `heapUsed` delta of the
  eight builds. The store and indexes stay reachable.
- Core size: `measureSizes()` from `bench/size.ts`, the same bundling method as
  the release report (10,240-byte gzip budget).

## Results

| Measurement | Result |
| --- | ---: |
| Range + orderBy amount asc + limit 50, indexed | 82,285 ns/query (12,153 queries/s) |
| Same query, full scan | 1,503,459 ns/query (665 queries/s) |
| Read speedup | **18.27x** |
| Update indexed amount | 58,451 vs 2,466 ns/op (**23.7x** cost) |
| Update unrelated note | 2,033 vs 1,888 ns/op (1.08x) |
| Insert new key | 11,942 vs 629 ns/op (**19.0x** cost) |
| Delete key | 22,922 vs 564 ns/op (**40.7x** cost) |
| One index, 20,000 rows | 1,297,608 B (64.9 B/row/field) |
| Core gzip | **4,592 B of 10,240 B** (within budget; v0.1 baseline was 2,939 B) |

Across repeated full benchmark invocations on this host the read speedup was
12–18x (the full-scan baseline moved between about 1.0 and 1.5 ms), indexed-field
updates 19.7–25.7x, unrelated updates 0.96–1.5x (including the reviewer's
1.49–1.5x run), inserts 19–27x, deletes 39–63x, and memory stayed at
64.9 B/row/field. Treat the write ratios as order-of-magnitude: the plain-store
baselines move more between runs than the indexed costs, and the
unrelated-update ratio has no stable fixed overhead.
The core bundle also carries the subscription and offline code merged from
`main` before this branch; the range work itself remains within the shared
10 KiB budget.

## Interpretation

- The index narrows 50,000 rows to about 1,000 candidates before filtering,
  ordering, and copying, so ordered narrow ranges win on reads. Without an
  `orderBy`, or when `orderBy` names a different field, the query still uses the
  full scan to preserve insertion order or the requested ordering.
- The index is a sorted array of `{key, value}` entries. Insertion and deletion
  move array elements, so maintaining an indexed value costs O(n) per write;
  an update that leaves the indexed value unchanged only pays an equality
  check. This is the code-size tradeoff: a balanced tree would lower write cost
  but add much more implementation and cannot fit the same 10 KiB budget
  comfortably.
- Memory is linear in the number of rows that have the indexed field, plus the
  sorted-array capacity. An index is created lazily by the first eligible
  ordered range query on a collection field and then maintained on every
  commit, including batch commits; aborted batches change nothing and pay no
  maintenance.
- The index is internal. The public result contract is the same with the index
  enabled or disabled; `test/unit/range-index.test.ts` and the seeded
  differential in `test/scenario/range.ts` compare indexed results, the
  independent array model, and the full-scan path step by step.

## Reproduce

```sh
npm ci
npm run bench:range
npm test
```
