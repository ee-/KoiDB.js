import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  canonicalJson,
  validateBackup,
} from "../../src/offline/backup.js";

type Json = Record<string, unknown>;

function baseContent(): Json {
  return {
    format: "koidb-backup",
    formatVersion: 1,
    exportedAt: "2026-12-03T00:00:00.000Z",
    database: {
      dbId: "db-1",
      name: "main",
      collections: ["orders", "stock"],
      sequences: { orders: 2, stock: 1 },
      version: 1,
      createdAt: "2026-12-03T00:00:00.000Z",
    },
    records: [
      {
        collection: "orders",
        sequence: 0,
        id: "a",
        value: { id: "a", amount: 1 },
      },
      {
        collection: "orders",
        sequence: 1,
        id: 2,
        value: { id: 2, amount: 2 },
      },
      {
        collection: "stock",
        sequence: 0,
        id: "s",
        value: { id: "s", quantity: 3 },
      },
    ],
  };
}

function sign(content: Json): Json {
  return {
    ...content,
    checksum: {
      algorithm: "SHA-256",
      value: createHash("sha256").update(canonicalJson(content)).digest("hex"),
    },
  };
}

function signed(mutate: (content: Json) => void): Json {
  const content = baseContent();
  mutate(content);
  return sign(content);
}

function recordsOf(content: Json): Json[] {
  return content.records as Json[];
}

function databaseOf(content: Json): Json {
  return content.database as Json;
}

function codeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code: unknown = Reflect.get(error, "code");
  return typeof code === "string" ? code : undefined;
}

async function rejectsWithCode(
  operation: Promise<unknown>,
  code: string,
): Promise<void> {
  await assert.rejects(operation, (error: unknown) => {
    assert.equal(codeOf(error), code);
    return true;
  });
}

test("canonical JSON sorts object keys and preserves array order", () => {
  assert.equal(
    canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] }),
    '{"a":[{"c":3,"d":2}],"b":1}',
  );
});

test("a valid backup validates from an object and from JSON text", async () => {
  const backup = sign(baseContent());
  const fromObject = await validateBackup(backup);
  assert.equal(fromObject.meta.dbId, "db-1");
  assert.equal(fromObject.meta.name, "main");
  assert.equal(fromObject.meta.version, 1);
  assert.deepEqual(fromObject.meta.collections, ["orders", "stock"]);
  assert.deepEqual(fromObject.meta.sequences, { orders: 2, stock: 1 });
  assert.deepEqual(
    fromObject.records.map((record) => [record.collection, record.sequence, record.id]),
    [
      ["orders", 0, "a"],
      ["orders", 1, 2],
      ["stock", 0, "s"],
    ],
  );

  const fromText = await validateBackup(JSON.stringify(backup));
  assert.deepEqual(fromText.records, fromObject.records);
});

test("checksums survive a JSON text round-trip for numbers", async () => {
  const content = baseContent();
  (recordsOf(content)[0].value as Json).amount = -0;
  const backup = sign(content);
  const validated = await validateBackup(JSON.stringify(backup));
  assert.equal(validated.records[0].value.amount, 0);
});

test("backup format and version failures are typed", async () => {
  const unknownFormat = sign(baseContent());
  unknownFormat.format = "other";
  await rejectsWithCode(validateBackup(unknownFormat), "corruption");

  const oldVersion = sign(baseContent());
  oldVersion.formatVersion = 0;
  await rejectsWithCode(validateBackup(oldVersion), "corruption");

  const newVersion = sign(baseContent());
  newVersion.formatVersion = 2;
  await rejectsWithCode(validateBackup(newVersion), "format_too_new");

  await rejectsWithCode(
    validateBackup('{"format":"koidb-backup"'),
    "corruption",
  );
});

test("checksum and content structure are both required", async () => {
  const flipped = sign(baseContent());
  const checksum = flipped.checksum as Json;
  const value = checksum.value;
  if (typeof value !== "string") throw new Error("checksum value is not a string");
  checksum.value = `${value[0] === "0" ? "1" : "0"}${value.slice(1)}`;
  await rejectsWithCode(validateBackup(flipped), "corruption");

  const changedRecord = sign(baseContent());
  recordsOf(changedRecord)[0].value = { id: "a", amount: 99 };
  await rejectsWithCode(validateBackup(changedRecord), "corruption");

  const extraTopLevel = sign(baseContent());
  extraTopLevel.extra = true;
  await rejectsWithCode(validateBackup(extraTopLevel), "corruption");
});

test("metadata shape and sequence counters are validated", async () => {
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        databaseOf(content).sequences = { orders: 2, stock: 1, audit: 0 };
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        databaseOf(content).sequences = { orders: 2 };
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        databaseOf(content).sequences = { orders: 1, stock: 1 };
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        databaseOf(content).collections = ["orders", "orders"];
      }),
    ),
    "corruption",
  );
});

test("record keys, rows, duplicates, bounds, and order are validated", async () => {
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        recordsOf(content)[0].id = "a";
        recordsOf(content)[1] = {
          collection: "orders",
          sequence: 1,
          id: "a",
          value: { id: "a", amount: 2 },
        };
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        recordsOf(content)[0].id = "different";
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        recordsOf(content)[0].sequence = 2;
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        recordsOf(content)[1].sequence = 0;
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        recordsOf(content)[0].collection = "stock";
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        recordsOf(content)[0].value = { id: "a", nested: { amount: 1 } };
      }),
    ),
    "corruption",
  );
  await rejectsWithCode(
    validateBackup(
      signed((content) => {
        recordsOf(content)[0].id = "";
      }),
    ),
    "corruption",
  );
});
