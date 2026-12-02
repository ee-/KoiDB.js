import { rowsEqual } from "./internal.js";
import { consumeThenable, isThenable } from "./thenable.js";
import type { Row } from "./types.js";
import { copyRecord } from "./validate.js";

/** A query can be subscribed only when it is bound to a database. */
export interface QuerySubscriptionHost {
  subscribe(
    evaluate: () => Row[],
    listener: (rows: Row[]) => void,
    onError?: (error: unknown) => void,
  ): () => void;
}

interface Subscription {
  active: boolean;
  evaluate: (() => Row[]) | undefined;
  listener: ((rows: Row[]) => void) | undefined;
  onError: ((error: unknown) => void) | undefined;
  lastResult: Row[] | undefined;
}

interface PendingNotification {
  readonly subscription: Subscription;
  readonly rows: Row[];
}

function copyRows(rows: readonly Row[]): Row[] {
  return rows.map(copyRecord);
}

function rowsArrayEqual(a: readonly Row[], b: readonly Row[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (!rowsEqual(a[index], b[index])) return false;
  }
  return true;
}

function reportError(subscription: Subscription, error: unknown): void {
  const onError = subscription.onError;
  if (onError === undefined) return;
  try {
    const returned: unknown = onError(error);
    if (isThenable(returned)) {
      consumeThenable(returned, () => {});
    }
  } catch {
    // A throwing error handler must not interrupt other listeners.
  }
}

export class SubscriptionStore implements QuerySubscriptionHost {
  readonly #subscriptions = new Set<Subscription>();
  readonly #queue: PendingNotification[][] = [];
  #delivering = false;

  subscribe(
    evaluate: () => Row[],
    listener: (rows: Row[]) => void,
    onError?: (error: unknown) => void,
  ): () => void {
    if (typeof listener !== "function") {
      throw new Error("Subscription listener must be a function");
    }
    if (onError !== undefined && typeof onError !== "function") {
      throw new Error("Subscription onError must be a function");
    }

    const initial = evaluate();
    const subscription: Subscription = {
      active: true,
      evaluate,
      listener,
      onError,
      lastResult: initial,
    };
    this.#subscriptions.add(subscription);

    const outerDelivery = this.#delivering;
    if (!outerDelivery) this.#delivering = true;
    try {
      this.#deliver(subscription, copyRows(initial));
    } finally {
      if (!outerDelivery) {
        try {
          this.#drain();
        } finally {
          this.#delivering = false;
        }
      }
    }

    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      subscription.active = false;
      this.#subscriptions.delete(subscription);
      subscription.evaluate = undefined;
      subscription.listener = undefined;
      subscription.onError = undefined;
      subscription.lastResult = undefined;
    };
  }

  /**
   * Invalidates every subscription and discards queued notifications.
   * Offline close uses this before waiting for an in-flight commit.
   */
  close(): void {
    for (const subscription of this.#subscriptions) {
      subscription.active = false;
      subscription.evaluate = undefined;
      subscription.listener = undefined;
      subscription.onError = undefined;
      subscription.lastResult = undefined;
    }
    this.#subscriptions.clear();
    this.#queue.length = 0;
  }

  /** Called once for each data-changing commit, after its state is published. */
  publish(): void {
    const notifications: PendingNotification[] = [];
    for (const subscription of this.#subscriptions) {
      if (!subscription.active) continue;
      const evaluate = subscription.evaluate;
      if (evaluate === undefined) continue;

      let result: Row[];
      try {
        result = evaluate();
      } catch (error) {
        reportError(subscription, error);
        continue;
      }

      if (
        subscription.lastResult !== undefined &&
        rowsArrayEqual(result, subscription.lastResult)
      ) {
        continue;
      }

      subscription.lastResult = result;
      notifications.push({
        subscription,
        rows: copyRows(result),
      });
    }

    if (notifications.length === 0) return;

    this.#queue.push(notifications);
    if (this.#delivering) return;

    this.#delivering = true;
    try {
      this.#drain();
    } finally {
      this.#delivering = false;
    }
  }

  #drain(): void {
    while (this.#queue.length > 0) {
      const notifications = this.#queue.shift()!;
      for (const notification of notifications) {
        const subscription = notification.subscription;
        if (!subscription.active) continue;
        this.#deliver(subscription, notification.rows);
      }
    }
  }

  #deliver(subscription: Subscription, rows: Row[]): void {
    const listener = subscription.listener;
    if (listener === undefined) return;
    try {
      const returned: unknown = listener(rows);
      if (isThenable(returned)) {
        consumeThenable(returned, (reason) => reportError(subscription, reason));
      }
    } catch (error) {
      reportError(subscription, error);
    }
  }
}
