import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDb, type Key, type Scalar } from "../../src/index.js";

// Black-box: public module only. Invalid inputs are cast to `Any` because the
// public types forbid them; the runtime contract is what is under test.
type Any = any;

interface RangeRow {
  readonly id: Key;
  value?: Scalar;
  status?: Scalar;
  other?: Scalar;
}

function newRows() {
  return createDb().createCollection<RangeRow>("rows");
}

function ids(rows: ReadonlyArray<{ readonly id: Key }>): Key[] {
  return rows.map((row) => row.id);
}

describe("range: open and closed bounds", () => {
  it("applies gt, gte, lt, and lte exactly", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 0 });
    rows.insert({ id: "b", value: 1 });
    rows.insert({ id: "c", value: 2 });
    rows.insert({ id: "d", value: 3 });
    rows.insert({ id: "e", value: 4 });

    assert.deepEqual(
      ids(rows.range("value", { gt: 1, lt: 4 }).orderBy("value", "asc").exec()),
      ["c", "d"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: 1, lte: 4 }).orderBy("value", "asc").exec()),
      ["b", "c", "d", "e"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gt: 1, lte: 4 }).orderBy("value", "asc").exec()),
      ["c", "d", "e"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: 1, lt: 4 }).orderBy("value", "asc").exec()),
      ["b", "c", "d"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gt: 4 }).orderBy("value", "asc").exec()),
      [],
    );
    assert.deepEqual(
      ids(rows.range("value", { lte: 0 }).orderBy("value", "asc").exec()),
      ["a"],
    );
  });

  it("treats contradictory bounds as a valid empty range", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 1 });
    rows.insert({ id: "b", value: 2 });
    assert.deepEqual(
      rows.range("value", { gt: 10, lt: 2 }).orderBy("value", "asc").exec(),
      [],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: 2, lte: 2 }).orderBy("value", "asc").exec()),
      ["b"],
    );
    assert.deepEqual(
      rows.range("value", { gt: 2, lte: 2 }).exec(),
      [],
    );
  });
});

describe("range: value ranking and missing values", () => {
  function mixedRows() {
    const rows = newRows();
    rows.insert({ id: "s2", value: "B" });
    rows.insert({ id: "missing" });
    rows.insert({ id: "n", value: null });
    rows.insert({ id: 10, value: true });
    rows.insert({ id: 2, value: false });
    rows.insert({ id: "n5", value: 5 });
    rows.insert({ id: "n2", value: 2 });
    rows.insert({ id: "s1", value: "a" });
    return rows;
  }

  it("never matches a missing field, but matches null as a value", () => {
    const rows = mixedRows();
    assert.deepEqual(
      ids(rows.range("value", { gte: null }).orderBy("value", "asc").exec()),
      ["n", 2, 10, "n2", "n5", "s2", "s1"],
    );
    assert.deepEqual(
      ids(rows.range("value", { lte: null }).orderBy("value", "asc").exec()),
      ["n"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gt: null, lte: false }).orderBy("value", "asc").exec()),
      [2],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: false, lte: true }).orderBy("value", "asc").exec()),
      [2, 10],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: true, lt: "B" }).orderBy("value", "asc").exec()),
      [10, "n2", "n5"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gt: 5, lte: "B" }).orderBy("value", "asc").exec()),
      ["s2"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: "a" }).orderBy("value", "asc").exec()),
      ["s1"],
    );
    assert.deepEqual(
      rows.range("missing" as Any, { gte: null }).orderBy("missing" as Any, "asc").exec(),
      [],
    );
  });

  it("orders ranks missing, null, false, true, numbers, strings", () => {
    const rows = mixedRows();
    assert.deepEqual(
      ids(rows.range("value", { gte: null }).orderBy("value", "asc").exec()),
      ["n", 2, 10, "n2", "n5", "s2", "s1"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: null }).orderBy("value", "desc").exec()),
      ["s1", "s2", "n5", "n2", 10, 2, "n"],
    );
  });

  it("keeps insertion order when there is no orderBy", () => {
    const rows = mixedRows();
    assert.deepEqual(
      ids(rows.range("value", { gte: null }).exec()),
      ["s2", "n", 10, 2, "n5", "n2", "s1"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gt: false, lte: "B" }).exec()),
      ["s2", 10, "n5", "n2"],
    );
  });

  it("orders by another field after a range", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 1, other: "b" });
    rows.insert({ id: "b", value: 5, other: "a" });
    rows.insert({ id: "c", value: 3, other: "a" });
    rows.insert({ id: "d", value: 7, other: "c" });

    assert.deepEqual(
      ids(rows.range("value", { gte: 3 }).orderBy("other", "asc").exec()),
      ["b", "c", "d"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: 3 }).orderBy("other", "desc").limit(2).exec()),
      ["d", "b"],
    );
  });
});

describe("range: ordering, ties, and limit", () => {
  it("breaks descending value ties by key ascending", () => {
    const rows = newRows();
    for (const id of ["b", 10, "a", 2, "aa"] as Key[]) {
      rows.insert({ id, value: 1 });
    }
    rows.insert({ id: "z", value: 2 });
    rows.insert({ id: 5, value: 2 });

    assert.deepEqual(
      ids(rows.range("value", { gte: 1 }).orderBy("value", "desc").exec()),
      [5, "z", 2, 10, "a", "aa", "b"],
    );
    assert.deepEqual(
      ids(rows.range("value", { gte: 1 }).orderBy("value", "asc").exec()),
      [2, 10, "a", "aa", "b", 5, "z"],
    );
  });

  it("applies limit after bounds and ordering", () => {
    const rows = newRows();
    for (let index = 0; index < 6; index += 1) {
      rows.insert({ id: `r${index}`, value: index });
    }
    assert.deepEqual(
      ids(rows.range("value", { gte: 1 }).orderBy("value", "desc").limit(2).exec()),
      ["r5", "r4"],
    );
    assert.deepEqual(
      rows.range("value", { gte: 1 }).orderBy("value", "asc").limit(0).exec(),
      [],
    );
  });

  it("ANDs where conditions, repeated ranges, and repeated where calls", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 1, status: "open", other: 1 });
    rows.insert({ id: "b", value: 2, status: "open", other: 2 });
    rows.insert({ id: "c", value: 3, status: "paid", other: 3 });
    rows.insert({ id: "d", value: 4, status: "open", other: 4 });

    assert.deepEqual(
      ids(
        rows
          .where({ status: "open" })
          .range("value", { gte: 2 })
          .where({ other: 2 })
          .orderBy("value", "asc")
          .exec(),
      ),
      ["b"],
    );
    assert.deepEqual(
      ids(
        rows
          .range("value", { gte: 1 })
          .range("value", { lt: 4 })
          .range("other", { lte: 2 })
          .orderBy("value", "desc")
          .exec(),
      ),
      ["b", "a"],
    );
  });

  it("supports range as a collection convenience", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 1 });
    rows.insert({ id: "b", value: 2 });
    rows.insert({ id: "c", value: 3 });

    assert.deepEqual(
      ids(rows.range("value", { gt: 1, lte: 3 }).orderBy("value", "asc").exec()),
      ids(rows.where({}).range("value", { gt: 1, lte: 3 }).orderBy("value", "asc").exec()),
    );
  });

  it("ranges over mixed string and numeric keys", () => {
    const rows = newRows();
    for (const id of [2, 10, "1", "a", "B", -1] as Key[]) {
      rows.insert({ id, value: id });
    }
    assert.deepEqual(
      ids(rows.range("id", { gte: 2, lt: "a" }).orderBy("id", "asc").exec()),
      [2, 10, "1", "B"],
    );
    assert.deepEqual(
      ids(rows.range("id", { gte: "1", lt: "a" }).orderBy("id", "desc").exec()),
      ["B", "1"],
    );
  });
});

describe("range: live state and boundary snapshots", () => {
  it("snapshots bounds at range call time", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 1 });
    rows.insert({ id: "b", value: 5 });
    const bounds = { gte: 3 };
    const query = rows.range("value", bounds).orderBy("value", "asc");
    bounds.gte = 0;
    assert.deepEqual(ids(query.exec()), ["b"]);
  });

  it("re-executes against current state and returns copies", () => {
    const rows = newRows();
    const query = rows.range("value", { gte: 2 }).orderBy("value", "asc");
    assert.deepEqual(query.exec(), []);

    rows.insert({ id: "a", value: 1 });
    rows.insert({ id: "b", value: 2 });
    const first = query.exec();
    assert.deepEqual(ids(first), ["b"]);
    first[0]!.value = 99;
    assert.deepEqual(rows.get("b"), { id: "b", value: 2 });

    rows.update("b", { value: 0 });
    assert.deepEqual(query.exec(), []);
    rows.delete("b");
    rows.insert({ id: "c", value: 7 });
    assert.deepEqual(ids(query.exec()), ["c"]);
  });

  it("delivers range subscriptions from the indexed order", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 1 });
    rows.insert({ id: "b", value: 5 });
    rows.insert({ id: "c", value: 3 });
    const seen: string[] = [];
    const unsubscribe = rows
      .range("value", { gte: 2 })
      .orderBy("value", "asc")
      .subscribe((delivered) => {
        seen.push(ids(delivered).join(","));
      });

    rows.insert({ id: "d", value: 4 });
    rows.update("a", { value: 10 });
    rows.delete("d");
    unsubscribe();
    rows.insert({ id: "e", value: 6 });

    assert.deepEqual(seen, ["c,b", "c,d,b", "c,d,b,a", "c,b,a"]);
  });

  it("reads staged transaction state and rejects handles after a batch", () => {
    const db = createDb();
    const rows = db.createCollection<RangeRow>("rows");
    rows.insert({ id: "a", value: 1 });

    db.batch((tx) => {
      const target = tx.collection<RangeRow>("rows");
      target.insert({ id: "b", value: 5 });
      target.update("a", { value: 3 });
      assert.deepEqual(
        ids(target.range("value", { gte: 2 }).orderBy("value", "asc").exec()),
        ["a", "b"],
      );
      assert.deepEqual(target.range("value", { lt: 2 }).exec().map((row) => row.id), []);
    });
    assert.deepEqual(ids(rows.range("value", { gte: 2 }).orderBy("value", "asc").exec()), [
      "a",
      "b",
    ]);

    const version = db.version;
    assert.throws(() =>
      db.batch((tx) => {
        const target = tx.collection<RangeRow>("rows");
        target.insert({ id: "c", value: 9 });
        throw new Error("abort");
      }),
    );
    assert.equal(db.version, version);
    assert.deepEqual(ids(rows.range("value", { gte: 2 }).orderBy("value", "asc").exec()), [
      "a",
      "b",
    ]);
  });
});

describe("range: bound validation", () => {
  it("rejects invalid bounds at the range call boundary", () => {
    class BoundsClass {
      gte = 1;
    }
    const accessor: Record<string, unknown> = {};
    Object.defineProperty(accessor, "gte", { enumerable: true, get: () => 1 });
    const nonEnumerable: Record<string, unknown> = {};
    Object.defineProperty(nonEnumerable, "gte", { enumerable: false, value: 1 });
    const inherited = Object.create({ gte: 1 }) as Record<string, unknown>;

    const invalidBounds: Array<[string, unknown]> = [
      ["null", null],
      ["undefined", undefined],
      ["array", []],
      ["class instance", new BoundsClass()],
      ["date", new Date()],
      ["inherited prototype", inherited],
      ["nested object", { gte: { value: 1 } }],
      ["nested array", { gte: [1] }],
      ["undefined value", { gte: undefined }],
      ["function value", { gte: () => 1 }],
      ["symbol value", { gte: Symbol("value") }],
      ["bigint value", { gte: 1n }],
      ["NaN value", { gte: Number.NaN }],
      ["infinite value", { gte: Number.POSITIVE_INFINITY }],
      ["accessor", accessor],
      ["non-enumerable", nonEnumerable],
      ["symbol key", { [Symbol("extra")]: 1 }],
      ["unknown key", { gte: 1, eq: 1 }],
      ["empty", {}],
      ["both gt and gte", { gt: 1, gte: 2 }],
      ["both lt and lte", { lt: 1, lte: 2 }],
    ];

    const rows = newRows();
    for (const [label, bounds] of invalidBounds) {
      assert.throws(() => rows.range("value", bounds as Any), /Bounds/, label);
    }
  });

  it("rejects invalid direction and limit as before", () => {
    const rows = newRows();
    assert.throws(() => rows.range("value", { gte: 1 }).orderBy("value", "up" as Any), /direction/);
    assert.throws(() => rows.range("value", { gte: 1 }).limit(-1), /limit/);
  });

  it("does not let invalid bounds mutate existing query handles", () => {
    const rows = newRows();
    rows.insert({ id: "a", value: 1 });
    const base = rows.range("value", { gte: 0 });
    assert.throws(() => base.range("value", { gt: 1, gte: 2 } as Any), /Bounds/);
    assert.deepEqual(ids(base.exec()), ["a"]);
  });
});
