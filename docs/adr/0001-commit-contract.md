# ADR 0001: Commit contract

- Status: Accepted
- Date: 2026-12-03

## Context

Atomic batches, query subscriptions, and the optional durable browser adapter must agree on what a commit is and when it becomes visible. This contract governs the in-memory core and every later storage and subscription ticket.

## Decision

1. **Commit unit.** Every mutation is published as one commit. Direct collection insert/update/delete is a one-write commit. `db.batch(fn)` groups all writes made through its Transaction into one commit. Normal return commits; throw aborts all. Nested `batch` throws. `createCollection` inside a batch throws. A thenable returned by `fn` is an error and aborts the batch.
2. **Validation.** Every input is validated and snapshotted before staging. Failure of any operation aborts the entire batch and discards prior staged writes. Duplicate ids are checked against the staged state.
3. **Visibility.** Inside a batch, tx reads see staged writes. Outside, readers see the last committed state until publish. An in-memory batch publishes synchronously at batch end except when publication is queued behind an active notification. A data-changing commit increments `db.version` exactly once; no-op commits and aborts do not.
4. **Commit delta.** In-memory commits expose per-collection changed keys with before/after rows. Incremental subscriptions must match full re-execution. Offline subscriptions re-execute against committed state.
5. **Subscription delivery.** `query.subscribe(listener, onError?)` synchronously delivers the current ordered result as fresh copies on subscribe. After each commit each subscription is evaluated at most once, in commit order. Notify only when the ordered result changed (values or order). Listener exceptions are caught and passed to `onError` if provided, otherwise swallowed; the subscription stays active and other listeners still run. Writes during a listener call commit after the current notification and are announced later in commit order. `unsubscribe` is idempotent and suppresses queued notifications.
6. **Ordering.** Query/result order is exactly v0.1 semantics; ties use key ascending (numeric keys before string keys). Notification order equals commit order.
7. **Durable commit (later tickets).** An offline commit resolves only after the IndexedDB readwrite transaction with durability `"strict"` fires `complete`; `onsuccess` never acknowledges. After `complete`, update committed memory state, increment version, then notify. Subscriber delivery may run inside the same `complete` callback before the batch promise resolves; delivery and promise resolution both observe the committed state. Rejected commits change nothing and notify nobody.
8. **Open/takeover.** Memory state is rebuilt from persisted committed state before serving reads or subscriptions. Offline close invalidates subscriptions immediately before awaiting an in-flight commit, clears queued notifications, and skips later subscribers in a delivery already in progress. Subscriptions and reads after close reject; reopening builds a new session from persisted committed state. Writers hold a database-level exclusive Web Lock; other writers get `Busy`; locks are never stolen on timeout.

## Consequences

- Direct writes keep the synchronous v0.1 API and are their own commits.
- The core carries one internal commit path with a per-collection changed-key delta. The offline path delivers subscriptions after its strict storage transaction completes.
- Validation, versioning, and ordering rules are shared by memory and durable modes.
- Direct collection writes inside a batch throw and poison the batch; writes inside a batch must go through the transaction.
- Nested `db.batch` and `createCollection` inside a batch poison the outer batch and abort it even when the caller catches the error, just like direct writes inside a batch.
- Any failed transaction operation aborts the whole batch, even when the callback catches the error.
- Transaction, transaction-collection, and batch-created query handles are invalid once the batch ends; using them throws.
- Point writes stage deltas by key. Querying a modified collection or reinserting a deleted key materializes its staged map to preserve iteration order. Direct writes outside notification do O(1) staging. A direct write requested during notification copies its collection to stage the write for later publication.
- Async callbacks are rejected as thenables; the returned promise is neutralised so its rejection cannot surface as an unhandled rejection.
- `query.subscribe` is rejected inside a batch and poisons it; a transaction-created query also rejects subscription.
- Listener and `onError` callbacks are synchronous. Listener thenables are consumed and their rejections routed to `onError` when present; `onError` thenables are consumed and swallowed.
- Writes made during a subscription's initial synchronous delivery are queued after it; for a top-level in-memory subscribe they are announced before `subscribe()` returns. Offline batches are asynchronous, so their writes are announced after `subscribe()` returns.
- Offline notification runs in the transaction `complete` callback, before the batch promise resolves; both observe committed state.
- Offline close drops queued notifications and skips later subscribers in an in-progress delivery; a closed session cannot serve new subscriptions or reads.
