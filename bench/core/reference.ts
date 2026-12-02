import type { BenchKey, BenchPatch, BenchRecord, BenchStore } from "./types.js";

export function compareKeys(a: BenchKey, b: BenchKey): number {
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function projectRecord(record: BenchRecord): BenchRecord {
  return {
    id: record.id,
    status: record.status,
    amount: record.amount,
    payload: record.payload,
    region: record.region,
    note: record.note,
  };
}

export function canonicalRecord(record: BenchRecord | undefined): string {
  if (record === undefined) return "undefined";
  return JSON.stringify(projectRecord(record));
}

export function top50(rows: readonly BenchRecord[]): BenchRecord[] {
  return rows
    .filter((record) => record.status === "pending")
    .slice()
    .sort((a, b) => {
      if (a.amount !== b.amount) return b.amount - a.amount;
      return compareKeys(a.id, b.id);
    })
    .slice(0, 50)
    .map(projectRecord);
}

export function stateDigest(rows: readonly BenchRecord[]): string {
  const ordered = rows.map(projectRecord).sort((a, b) => compareKeys(a.id, b.id));
  let hash = 0x811c9dc5;
  for (const record of ordered) {
    const text = canonicalRecord(record);
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return `${ordered.length}:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export class ReferenceStore implements BenchStore {
  readonly #rows = new Map<BenchKey, BenchRecord>();

  insert(record: BenchRecord): void {
    this.#rows.set(record.id, projectRecord(record));
  }

  get(id: BenchKey): BenchRecord | undefined {
    const record = this.#rows.get(id);
    return record === undefined ? undefined : projectRecord(record);
  }

  update(id: BenchKey, patch: BenchPatch): boolean {
    const current = this.#rows.get(id);
    if (current === undefined) return false;
    this.#rows.set(id, { ...current, ...patch });
    return true;
  }

  all(): BenchRecord[] {
    return [...this.#rows.values()].map(projectRecord);
  }

  top50Pending(): BenchRecord[] {
    return top50([...this.#rows.values()]);
  }
}
