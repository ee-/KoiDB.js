import type { CommitChanges } from "../internal.js";

export interface OfflineCommit {
  readonly version: number;
  readonly changes: CommitChanges;
}

export type OfflineCommitListener = (commit: OfflineCommit) => void;

export class OfflineCommitBus {
  readonly #listeners = new Set<OfflineCommitListener>();

  add(listener: OfflineCommitListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  clear(): void {
    this.#listeners.clear();
  }

  notify(commit: OfflineCommit): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(commit);
      } catch {
        // Subscriber error isolation belongs to the subscription layer (#11).
      }
    }
  }
}
