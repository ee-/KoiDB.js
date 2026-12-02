import { QueryImpl } from "../query.js";
import type { CollectionRecord, Query, Row } from "../types.js";
import { copyRecord, validateKey } from "../validate.js";
import type { OfflineCollection } from "./types.js";
import type { OfflineCollectionState } from "./transaction.js";

export class OfflineCollectionImpl<T extends CollectionRecord<T>>
  implements OfflineCollection<T>
{
  readonly #state: () => OfflineCollectionState;

  constructor(state: () => OfflineCollectionState) {
    this.#state = state;
  }

  get(id: T["id"]): T | undefined {
    validateKey(id);
    const stored: Row | undefined = this.#state().rows.get(id);
    if (stored === undefined) return undefined;
    return copyRecord(stored) as T;
  }

  where(conditions: Partial<T>): Query<T> {
    return new QueryImpl<T>(() => this.#state().rows.entries()).where(conditions);
  }
}
