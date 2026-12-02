import type { BenchSuiteResult, SizeInfo } from "./core/types.js";
import type { RetainedScale } from "./core/retained.js";

export const CORE_GZIP_BUDGET_BYTES = 10_240;
export const BASELINE_MIN_ROUNDS = 5;

export interface ReleaseRound {
readonly round: number;
readonly result: BenchSuiteResult;
readonly retained: RetainedScale[];
}

export interface Spread {
readonly median: number;
readonly min: number;
readonly max: number;
// (max - min) / median; 0 when median is 0.
readonly relative: number;
}

// One aggregated case: each metric is the median of that metric across rounds, with spread.
export interface AggregateCase {
readonly key: string;
readonly metrics: Record<string, Spread>;
}

export interface ReleaseAggregate {
readonly point: AggregateCase[];
readonly coldStart: AggregateCase[];
readonly bulkLoad: AggregateCase[];
readonly serialInsert: AggregateCase[];
readonly orderBackfill: AggregateCase[];
readonly retained: AggregateCase[];
readonly clockResolutionMs: Spread;
}

export interface ReleaseSummary {
readonly runtime: string;
readonly rounds: number;
readonly browserVersions: string[];
readonly sizes: { readonly core: SizeInfo; readonly optional: SizeInfo[] } | undefined;
readonly coreBudgetBytes: number;
readonly coreWithinBudget: boolean | undefined;
readonly clockResolutionMs: number[];
readonly aggregate: ReleaseAggregate;
readonly raw: ReleaseRound[];
}

// Throws on any round that is empty, malformed, or missing a configured scale, so a broken
// round can never be averaged into a summary.
export function validateRound(round: ReleaseRound, runtime?: string): void {
const { result } = round;
const where = `round ${round.round}`;
if (runtime !== undefined && result.meta.runtime !== runtime) {
throw new Error(`${where}: runtime ${result.meta.runtime}, expected ${runtime}`);
}
if (result.pointWorkloads.length === 0) throw new Error(`${where}: no point workloads`);
const rows = new Set(result.pointWorkloads.map((point) => point.scale));
for (const config of result.meta.scales) {
if (!rows.has(config.rows)) throw new Error(`${where}: missing point scale ${config.rows}`);
}
if (result.bulkLoad.length === 0) throw new Error(`${where}: no bulk load results`);
if (result.serialInsert.length === 0) throw new Error(`${where}: no serial insert results`);
if (result.orderBackfill.length === 0) throw new Error(`${where}: no order backfill results`);
if (result.coldStart.length === 0) throw new Error(`${where}: no cold start results`);
if (!result.meta.validation.ok) throw new Error(`${where}: validation failed`);
if (!Number.isFinite(result.meta.timerOverheadMs)) throw new Error(`${where}: timerOverheadMs is not finite`);
const retainedRows = new Set(round.retained.map((entry) => entry.scale));
for (const config of result.meta.scales) {
if (!retainedRows.has(config.rows)) throw new Error(`${where}: missing retained scale ${config.rows}`);
}
for (const entry of round.retained) {
if (!Number.isFinite(entry.retainedBytes)) throw new Error(`${where}: retained bytes not finite at ${entry.scale}`);
}
}

export function median(values: readonly number[]): number {
if (values.length === 0) throw new Error("median of empty series");
const sorted = values.slice().sort((a, b) => a - b);
const middle = Math.floor(sorted.length / 2);
return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function spread(values: readonly number[]): Spread {
if (values.length === 0) throw new Error("spread of empty series");
const min = Math.min(...values);
const max = Math.max(...values);
const mid = median(values);
return { median: mid, min, max, relative: mid === 0 ? 0 : (max - min) / Math.abs(mid) };
}

// Groups one metric family across rounds. Every round must contain exactly the same keys, and
// every metric value must be finite; otherwise the aggregate would silently drop data.
function aggregateFamily<T>(
rounds: ReleaseRound[],
family: string,
items: (round: ReleaseRound) => readonly T[],
key: (item: T) => string,
metrics: (item: T) => Record<string, number>,
): AggregateCase[] {
const perRound = rounds.map((round) => {
const map = new Map<string, Record<string, number>>();
for (const item of items(round)) {
const k = key(item);
if (map.has(k)) throw new Error(`round ${round.round}: duplicate ${family} case ${k}`);
map.set(k, metrics(item));
}
return { round: round.round, map };
});
const keys = [...perRound[0]!.map.keys()].sort();
if (keys.length === 0) throw new Error(`${family}: no cases in round ${perRound[0]!.round}`);
for (const { round, map } of perRound) {
if (map.size !== keys.length || keys.some((k) => !map.has(k))) {
throw new Error(`${family}: round ${round} case set differs from round ${perRound[0]!.round}`);
}
}
return keys.map((k) => {
const names = Object.keys(perRound[0]!.map.get(k)!);
const out: Record<string, Spread> = {};
for (const name of names) {
const values = perRound.map(({ map }) => {
const value = map.get(k)![name];
if (value === undefined || !Number.isFinite(value)) {
throw new Error(`${family} ${k}: metric ${name} missing or not finite`);
}
return value;
});
out[name] = spread(values);
}
return { key: k, metrics: out };
});
}

export function aggregateRelease(rounds: ReleaseRound[]): ReleaseAggregate {
if (rounds.length === 0) throw new Error("aggregate of no rounds");
const point = aggregateFamily(
rounds,
"point",
(round) => round.result.pointWorkloads,
(p) => `${p.scale}|${p.workload}|${p.implementation}`,
(p) => ({
throughput: p.aggregate.medianThroughput,
p50Ms: p.aggregate.medianP50Ms,
p99Ms: p.aggregate.medianP99Ms,
readThroughput: p.aggregate.reads.medianThroughput,
readP50Ms: p.aggregate.reads.medianP50Ms,
readP99Ms: p.aggregate.reads.medianP99Ms,
updateThroughput: p.aggregate.updates.medianThroughput,
updateP50Ms: p.aggregate.updates.medianP50Ms,
updateP99Ms: p.aggregate.updates.medianP99Ms,
}),
);
const coldStart = aggregateFamily(
rounds,
"coldStart",
(round) => round.result.coldStart,
(c) => `${c.scale}|${c.implementation}`,
(c) => ({ meanMs: c.meanMs, p50Ms: c.p50Ms, p99Ms: c.p99Ms, minMs: c.minMs, maxMs: c.maxMs }),
);
const bulkLoad = aggregateFamily(
rounds,
"bulkLoad",
(round) => round.result.bulkLoad,
(b) => `${b.scale}|${b.implementation}`,
(b) => ({ throughput: b.aggregate.medianThroughput, p50Ms: b.aggregate.medianP50Ms, p99Ms: b.aggregate.medianP99Ms }),
);
const serialInsert = aggregateFamily(
rounds,
"serialInsert",
(round) => round.result.serialInsert,
(s) => `${s.scale}|${s.implementation}`,
(s) => ({ throughput: s.aggregate.medianThroughput, p50Ms: s.aggregate.medianP50Ms, p99Ms: s.aggregate.medianP99Ms }),
);
const orderBackfill = aggregateFamily(
rounds,
"orderBackfill",
(round) => round.result.orderBackfill,
(o) => `${o.scale}|${o.implementation}`,
(o) => ({
elapsedMs: o.aggregate.medianElapsedMs,
p50RoundMs: o.aggregate.medianP50RoundMs,
p99RoundMs: o.aggregate.medianP99RoundMs,
}),
);
const retained = aggregateFamily(
rounds,
"retained",
(round) => round.retained,
(r) => `${r.scale}`,
(r) => ({ retainedBytes: r.retainedBytes, loadedBytes: r.loadedBytes, baselineBytes: r.baselineBytes }),
);
return {
point,
coldStart,
bulkLoad,
serialInsert,
orderBackfill,
retained,
clockResolutionMs: spread(rounds.map((round) => round.result.meta.timerOverheadMs)),
};
}

// Refuses to label fewer than the spec minimum as a baseline. Smoke runs are always labelled smoke.
export function assertBaselineRounds(rounds: number, smoke: boolean): void {
if (!smoke && rounds < BASELINE_MIN_ROUNDS) {
throw new Error(
`refusing to write a baseline from ${rounds} round(s); need at least ${BASELINE_MIN_ROUNDS}. Use KOIDB_RELEASE_SMOKE=1 for a reduced run.`,
);
}
}

export function summarizeRelease(
runtime: string,
rounds: ReleaseRound[],
sizes: { core: SizeInfo; optional: SizeInfo[] } | undefined,
): ReleaseSummary {
if (rounds.length === 0) throw new Error(`${runtime}: no rounds`);
for (const round of rounds) validateRound(round, runtime);
const browserVersions = rounds.map((round) => {
const version = round.result.meta.environment.browser;
if (runtime === "browser" && (version === undefined || version.length === 0)) {
throw new Error(`round ${round.round}: browser version not recorded`);
}
return version ?? "";
});
const coreWithinBudget = sizes === undefined ? undefined : sizes.core.gzipBytes <= CORE_GZIP_BUDGET_BYTES;
return {
runtime,
rounds: rounds.length,
browserVersions,
sizes,
coreBudgetBytes: CORE_GZIP_BUDGET_BYTES,
coreWithinBudget,
clockResolutionMs: rounds.map((round) => round.result.meta.timerOverheadMs),
aggregate: aggregateRelease(rounds),
raw: rounds,
};
}

// Markdown table from a summary: medians with min..max and relative spread per case.
export function formatReleaseMarkdown(summary: ReleaseSummary): string {
const fmt = (s: Spread) => `${s.median.toFixed(3)} [${s.min.toFixed(3)}..${s.max.toFixed(3)}] ±${(s.relative * 100).toFixed(1)}%`;
const lines = [`## ${summary.runtime} (${summary.rounds} rounds)`, "", `clock resolution ms: ${fmt(summary.aggregate.clockResolutionMs)}`, ""];
const section = (title: string, cases: AggregateCase[]) => {
lines.push(`### ${title}`, "", "| case | metric | median [min..max] spread |", "| --- | --- | --- |");
for (const c of cases) for (const [name, s] of Object.entries(c.metrics)) lines.push(`| ${c.key} | ${name} | ${fmt(s)} |`);
lines.push("");
};
section("Point workloads (scale|workload|implementation)", summary.aggregate.point);
section("Cold start", summary.aggregate.coldStart);
section("Bulk load", summary.aggregate.bulkLoad);
section("Serial insert", summary.aggregate.serialInsert);
section("Order backfill", summary.aggregate.orderBackfill);
section("Retained memory (Koi, bytes)", summary.aggregate.retained);
return lines.join("\n");
}
