export type BenchKey = string | number;

export interface BenchRecord {
  readonly id: BenchKey;
  readonly status: "pending" | "done";
  readonly amount: number;
  readonly payload: string;
  readonly region: string;
  readonly note: string | null;
}

export type BenchPatch = Partial<Pick<BenchRecord, "status" | "amount" | "payload">>;

export interface BenchStore {
  insert(record: BenchRecord): void;
  get(id: BenchKey): BenchRecord | undefined;
  update(id: BenchKey, patch: BenchPatch): boolean;
  all(): BenchRecord[];
  top50Pending(): BenchRecord[];
}

export interface BenchImplementation {
  readonly name: string;
  create(): BenchStore;
}

export interface PointOp {
  readonly kind: "read" | "update";
  readonly key: BenchKey;
  readonly patch?: BenchPatch;
}

export interface BenchRun {
  readonly operations: number;
  readonly elapsedMs: number;
  readonly throughput: number;
  readonly p50Ms: number;
  readonly p99Ms: number;
}

export interface OpKindStats {
  readonly count: number;
  readonly throughput: number;
  readonly p50Ms: number;
  readonly p99Ms: number;
}

export interface PointRun extends BenchRun {
  readonly reads: OpKindStats;
  readonly updates: OpKindStats;
}

export interface OpKindAggregate {
  readonly count: number;
  readonly medianThroughput: number;
  readonly medianP50Ms: number;
  readonly medianP99Ms: number;
}

export interface PointResult {
  readonly scale: number;
  readonly workload: string;
  readonly implementation: string;
  readonly runs: PointRun[];
  readonly aggregate: {
    readonly medianThroughput: number;
    readonly medianP50Ms: number;
    readonly medianP99Ms: number;
    readonly reads: OpKindAggregate;
    readonly updates: OpKindAggregate;
  };
}

export interface ColdStartResult {
  readonly scale: number;
  readonly implementation: string;
  readonly samples: number;
  readonly meanMs: number;
  readonly p50Ms: number;
  readonly p99Ms: number;
  readonly minMs: number;
  readonly maxMs: number;
}

export interface BulkLoadRun {
  readonly rows: number;
  readonly elapsedMs: number;
  readonly throughput: number;
  readonly p50Ms: number;
  readonly p99Ms: number;
}

export interface BulkLoadResult {
  readonly scale: number;
  readonly implementation: string;
  readonly runs: BulkLoadRun[];
  readonly aggregate: {
    readonly medianThroughput: number;
    readonly medianP50Ms: number;
    readonly medianP99Ms: number;
  };
}

export interface SerialInsertResult {
  readonly scale: number;
  readonly implementation: string;
  readonly inserts: number;
  readonly batches: number;
  readonly runs: BenchRun[];
  readonly aggregate: {
    readonly medianThroughput: number;
    readonly medianP50Ms: number;
    readonly medianP99Ms: number;
  };
}

export interface OrderRun {
  readonly rounds: number;
  readonly elapsedMs: number;
  readonly p50RoundMs: number;
  readonly p99RoundMs: number;
  readonly validated: boolean;
}

export interface OrderBackfillResult {
  readonly scale: number;
  readonly implementation: string;
  readonly rounds: number;
  readonly runs: OrderRun[];
  readonly aggregate: {
    readonly medianElapsedMs: number;
    readonly medianP50RoundMs: number;
    readonly medianP99RoundMs: number;
  };
}

export interface SizeInfo {
  readonly implementation: string;
  readonly minifiedBytes: number;
  readonly gzipBytes: number;
}

export interface ScaleConfig {
  readonly rows: number;
  readonly opCount: number;
  readonly warmupOps: number;
  readonly repetitions: number;
}

export interface BenchMeta {
  readonly suite: string;
  readonly runtime: string;
  readonly versions: Record<string, string>;
  readonly environment: Record<string, string>;
  readonly seed: number;
  readonly pointThroughputReplays: number;
  readonly scales: ScaleConfig[];
  readonly coldStartSamples: number;
  readonly bulkLoadRepetitions: number;
  readonly serialInsertRepetitions: number;
  readonly serialInsertCount: number;
  readonly serialInsertBatches: number;
  readonly serialThroughputStores: number;
  readonly orderRounds: number;
  readonly orderRepetitions: number;
  readonly percentileMethod: string;
  readonly clock: string;
  readonly timerOverheadMs: number;
  readonly clockResolutionMs: number;
  readonly validation: {
    readonly ok: boolean;
    readonly checks: number;
    readonly method: string;
  };
  readonly caveats: string[];
}

export interface BenchSuiteResult {
  readonly meta: BenchMeta;
  readonly pointWorkloads: PointResult[];
  readonly coldStart: ColdStartResult[];
  readonly bulkLoad: BulkLoadResult[];
  readonly serialInsert: SerialInsertResult[];
  readonly orderBackfill: OrderBackfillResult[];
  readonly size?: SizeInfo[];
}
