# Release benchmark reference

Pre-registered before any five-round baseline is measured.

## Host

- Machine: Apple M5 Max, 18 physical / 18 logical cores, about 36 GiB RAM (38,654,705,664 bytes)
- OS: macOS 26.5.2 (build 25F84), arm64
- Node: v26.14.0, npm 10.9.8
- Browser: release browser rounds default to **real Google Chrome Stable 158.0.8127.89** via Playwright `channel: "chrome"` (`/Applications/Google Chrome.app`). The recorded version is `meta.environment.browser` (`chrome 158.0.8127.89`). Override with `KOIDB_RELEASE_BROWSER_CHANNEL=chromium` to use the bundled Chromium for Playwright 1.65.2 (`chromium-1255`, Chrome for Testing 159.0.8154.6); CI uses that bundled path because it has no Chrome Stable.
- Date pre-registered: 2026-12-03
- Seed: 20261202 (`BENCH_SEED` in `bench/core/dataset.ts`)
- Benchmarks run alone on the machine: no other builds, tests, or browsers during a round.

## Commands

Full baseline (five rounds per runtime, spec-compliant):

```sh
npm ci
npm run bench:release
```

Reduced smoke (one round, tiny scales; not a baseline, written to `bench/results/release/smoke.json`):

```sh
KOIDB_RELEASE_SMOKE=1 npm run bench:release
```

Overrides: `KOIDB_RELEASE_ROUNDS=<n>` sets rounds per runtime. Output is `bench/results/release/baseline.json`.

Estimated full-run duration: not yet measured. The reduced smoke (one round per runtime at 10k/20k rows) takes about 30 s on this host. The baseline uses 10k/100k rows, three repetitions, 8 prebuilt serial-insert stores, and five rounds per runtime; extrapolating from the smoke plus the suite's under-~10-minutes-per-runtime target, expect roughly one to two hours. Measure during the quiet window and record it here.

## Measurement definitions

- Each round is a fresh OS process. Node and browser rounds never share JIT state, heap, or a page.
- Browser rounds run sequentially, never concurrently.
- Point latency p50/p99 come from the per-operation timed pass; percentiles use nearest-rank.
- Throughput comes from separately timed operation loops.
- Retained memory is measured per round after forced GC: Node `heapUsed` after `global.gc()`, browser `Runtime.getHeapUsage().usedSize` after CDP `HeapProfiler.collectGarbage`. The loaded Koi store stays reachable through a global across the GC read, then is released.
- Gzip core size: the `koi` entry from `src/index.ts`, minified with esbuild and gzipped at level 9. Budget: 10,240 bytes, enforced by `bench/release.ts`. Optional comparison entries (LokiJS) are reported separately and are not budgeted.
- Clock resolution: `clockResolutionMs` per round, the smallest positive delta observed across 10,000 consecutive `performance.now()` pairs. A value of 0 means every observed pair was quantized to 0 ms in that runtime.
- Timer-pair overhead: `timerOverheadMs` per round, the calibrated empty `performance.now()` pair overhead (not a clock resolution measurement).
- Between-round spread: min, max, absolute range, and relative spread around the median across the five rounds.
- Raw per-round results are kept in the summary JSON.

## Status

The five-round baseline is **pending** a quiet machine window. No results are recorded in this document.
