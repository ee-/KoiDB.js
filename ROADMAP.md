# bananaDB (formerly KoiDB.js)

bananaDB is a small, typed, embedded database for browser applications and Node. Its first product workload is an interactive table that repeatedly reads, updates, filters, and sorts records. Measure improvements on that workload while preserving deterministic results, record isolation, and zero runtime dependencies in the core.

## v0.1 · In-memory baseline

The core is merged. It supports typed, flat records, primary-key CRUD, and single-collection queries with explicit re-execution. The recorded baseline reports a 1,444-byte gzip bundle. The recorded 100k-row read results remain provisional, and the baseline predates the final input-validation fix. See [benchmark report](bench/REPORT.md).

## v0.1.x · Reproduce the baseline and address the largest bottleneck

1. **Measure merged main.** Pin the commit, runtime versions, seed, and workload. Run at least five independent full-suite repeats on the same host in Node and Chromium. Record raw samples and between-run spread. Add WebKit coverage where runnable and identify it as WebKit rather than Safari. For sub-resolution browser operations, report batch throughput and mark individual latencies below timer resolution.
2. **Profile the hot paths.** Use YCSB A/B/C and the order update plus top-50 re-query at 10k and 100k rows. Include 100k-row retained memory and report bundle size. Investigate point-read allocations if profiling identifies them as material. If full sorting dominates re-query, compare bounded Top-K with the full-sort baseline across match rates and limits.
3. **Ship improvements supported by the measurements.** Replay identical inputs on baseline and candidate, alternate their run order, and require the improvement to exceed measured run-to-run variation. Check mixed-write throughput, retained memory, and bundle size for regressions. Keep the 10 KiB gzip ceiling. Require full tests and seeded differential agreement, including tie order and result-copy isolation.

Advance when the merged baseline is reproducible and the team can identify the next bottleneck from the data. Treat the 2M point reads/s and 200k mixed-workload updates/s as existing targets and report by runtime and scale.

## v0.2 · Single-collection query subscriptions

Let a browser app subscribe to an ordered query and receive a new result after a write changes that result. Start with full re-execution and use it as the correctness reference for any later incremental path. Define initial delivery, ordering, unsubscribe, and behavior when a listener writes or throws. Cover inserts, deletes, updates, ties, and top-50 backfill with seeded differential tests. Compare write-to-notification p50/p99 and write throughput with v0.1 explicit re-query, including multiple subscribers. Add incremental maintenance or a secondary index when the measured workload justifies its write and memory costs.

## v0.3 · Optional persistence

Support offline applications whose browser holds the only copy. Use IndexedDB for durable storage in tested desktop Chromium environments. Require a persistent storage grant, a transaction reporting strict durability, and exclusive writer ownership. Acknowledge a write only after the transaction completes. Test recovery after browser-process termination. Site data removal and device loss require a backup stored outside the site. Test reopen after an acknowledged write, interrupted writes, and corrupt data. Measure cold start, commit latency, and bytes written. Keep persistence optional and preserve the synchronous in-memory API.

## v0.4 · Atomic writes and safe concurrent access

Make a batch of changes across named collections visible as one commit. Readers see the state before or after commit. Subscribers receive a consistent result after commit. Validate rollback on a duplicate key in the last row of a batch. For the durable browser adapter, start with one writer per database. A second tab must either acquire ownership safely or receive a documented busy error. Test owner termination and takeover during a write. Publish the isolation level, contention policy, and failure model.

## v0.5–0.8 · Prove the interactive workload

Support typed range predicates and a secondary index for a demonstrated filter-and-sort workload. Verify index maintenance on insert, key changes, rollback, and delete. Maintain at least one live ordered top-K workload incrementally. Compare every result with full re-execution and an independent reference model. Use the same deterministic trace for all three paths.

Gate the release on p99 below 16 ms from a committed in-memory write to delivery of the correct top 50 over 100k rows. Pre-register the reference device and runtime, use one subscriber and a 50% match rate, and check at least 1,000 timed updates in each of five independent runs. Publish data shape, selectivity, subscriber count, runtime, write throughput, memory, and run-to-run spread. Track the blueprint's 1 ms ambition as a stretch target. Measure durable acknowledgement separately. Keep the 10 KiB budget on the v0.1 core entry point and report optional feature costs individually.

## v0.9 · Release candidate and upgrade rehearsal

Freeze the supported TypeScript API, query semantics, persistence format, error categories, and compatibility policy. Publish versioned fixtures, backup and restore instructions, supported browser and Node versions, and storage limits including quota and eviction. Preserve a recoverable copy on migration failure. Run a real application through offline edits, restart, backup, restore, and an upgrade from the preceding release candidate.

## v1.0 · General availability

Release once maintainers can link evidence for every gate below.

- **Correctness.** PR CI tests the public package and seeded differential traces. Scheduled tests extend the seeds and preserve failing traces. Cover ties, missing values, concurrent owners, rollback, and notification ordering.
- **Durability.** Inject interruption at each persistence boundary, quota exhaustion, and malformed data. After restart, verify each durably acknowledged commit under the documented failure model, atomic recovery of interrupted batches, and explicit errors on unrecoverable corruption.
- **Compatibility.** The released package opens supported historical fixtures. Exercise export, restore, migration, and interrupted migration with checks of keys, values, and query results. Document which older versions can read newer files and how to downgrade safely.
- **Runtime and performance.** Run the supported platform matrix, including real Safari if advertised. Publish reproducible interactive and storage benchmarks with variability, device details, and known limits.
- **Support and distribution.** Ship a license, security reporting channel, changelog, migration guide, and tested npm tarball. Assign release ownership. Resolve known wrong-result, acknowledged-data-loss, and destructive-upgrade defects before tagging GA.

These gates are project choices informed by [DuckDB's 1.0 rationale](https://duckdb.org/2024/06/03/announcing-duckdb-100), [SQLite's testing practices](https://www.sqlite.org/testing.html), and [Semantic Versioning](https://semver.org/).

## Later · Expand where workloads justify it

Evaluate joins when applications need to query related live data and pre-enrichment no longer fits. Evaluate columnar storage when large scans or retained memory dominate representative workloads. Use the same rule for secondary indexes, advanced incremental views, and multi-tab coordination. Introduce each when an application provides a concrete workload and the simpler baseline misses its target.
