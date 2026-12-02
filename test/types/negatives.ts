import { createDb, type Key } from "../../src/index.js";

interface Order {
  readonly id: string;
  readonly status: string;
  readonly amount: number;
  readonly paid: boolean;
  readonly note: string | null;
}

interface Event {
  readonly id: number;
  readonly name: string;
}

const db = createDb();
const orders = db.createCollection<Order>("orders");

// @ts-expect-error amount must be a number
orders.insert({ id: "a", status: "open", amount: "10", paid: false, note: null });

// @ts-expect-error status must be a string
orders.insert({ id: "a", status: 1, amount: 10, paid: false, note: null });

// @ts-expect-error a record must include every field
orders.insert({ id: "a", status: "open", paid: false, note: null });

// @ts-expect-error fields accept scalars only; nested records are rejected
orders.insert({ id: "a", status: "open", amount: 10, paid: false, note: { text: "x" } });

// @ts-expect-error unknown fields are rejected for an explicit record type
orders.insert({ id: "a", status: "open", amount: 10, paid: false, note: null, meta: { source: "web" } });

// @ts-expect-error get expects the order's string key
orders.get(1);

const draft: Order = { id: "a", status: "open", amount: 10, paid: false, note: null };
// @ts-expect-error the record key is readonly
draft.id = "b";

const events = db.createCollection<Event>("events");
events.get(1);

// @ts-expect-error numeric-id collections require a number key
events.get("1");

// @ts-expect-error an id must be a string or number
db.createCollection<{ readonly id: boolean }>("bad");

const widenedKey: Key = Math.random() > 0.5 ? "a" : 1;
// @ts-expect-error a widened Key does not fit a string-keyed collection
orders.get(widenedKey);
