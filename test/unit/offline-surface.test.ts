import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BACKUP_FORMAT_VERSION,
  FORMAT_VERSION,
  LEGACY_FORMAT_VERSION,
  OFFLINE_ERROR_CODES,
} from "../../src/offline/index.js";

test("offline format and error-code surface is frozen", () => {
  assert.equal(FORMAT_VERSION, 2);
  assert.equal(LEGACY_FORMAT_VERSION, 1);
  assert.equal(BACKUP_FORMAT_VERSION, 2);
  assert.deepEqual([...OFFLINE_ERROR_CODES], [
    "capability",
    "permission",
    "busy",
    "not_found",
    "already_exists",
    "format_too_new",
    "corruption",
    "quota",
    "conflict",
  ]);
  assert.equal(Object.isFrozen(OFFLINE_ERROR_CODES), true);
  assert.throws(
    () => (OFFLINE_ERROR_CODES as unknown as string[]).push("future_code"),
    TypeError,
  );
  assert.equal(OFFLINE_ERROR_CODES.length, 9);
});
