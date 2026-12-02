import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import {
  chromium,
  type BrowserContext,
  type ConsoleMessage,
  type Page,
} from "playwright";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "../support/static-server.js";
import { isRecord } from "../support/is-record.js";
import type {
  CommitFailureMode,
  OfflineBatchOperation,
  OfflineBatchResult,
  OfflineCommitNotifications,
  OfflineErrorClassFact,
  OfflineInfo,
  OfflineLoadedRecord,
  OfflineSeedRecord,
  OfflineStartedBatch,
  OfflineTransactionFact,
} from "./offline-harness.js";

type Channel = "chromium" | "chrome";

interface CreatedHandle {
  readonly handle: number;
  readonly info: OfflineInfo;
}

interface RunnerOptions {
  readonly channel: Channel;
  readonly entry: string;
  readonly label: string;
  readonly requireChrome: boolean;
}

const root = fileURLToPath(new URL("../..", import.meta.url));

function parseChannelName(value: string): Channel {
  if (value === "chromium" || value === "chrome") return value;
  throw new Error(`Unknown channel "${value}"; expected chromium or chrome`);
}

function optionValue(args: readonly string[], index: number, flag: string): string {
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${flag} requires a value`);
  }
  return value;
}

function parseOptions(args: readonly string[]): RunnerOptions {
  let channel: Channel = "chromium";
  let entry: string | undefined;
  let label: string | undefined;
  let requireChrome = process.env.KOIDB_REQUIRE_CHROME === "1";

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--channel") {
      channel = parseChannelName(optionValue(args, index, "--channel"));
      index += 1;
    } else if (argument.startsWith("--channel=")) {
      channel = parseChannelName(argument.slice("--channel=".length));
    } else if (argument === "--entry") {
      entry = optionValue(args, index, "--entry");
      index += 1;
    } else if (argument.startsWith("--entry=")) {
      entry = argument.slice("--entry=".length);
    } else if (argument === "--label") {
      label = optionValue(args, index, "--label");
      index += 1;
    } else if (argument.startsWith("--label=")) {
      label = argument.slice("--label=".length);
    } else if (argument === "--require-chrome") {
      requireChrome = true;
    }
  }

  return {
    channel,
    entry: entry ?? join(root, "dist/offline/index.js"),
    label: label ?? (channel === "chrome" ? "Chrome Stable" : "Chromium"),
    requireChrome,
  };
}

function isMissingBrowser(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /is not found|Executable doesn't exist|not installed/i.test(message);
}

async function buildHarness(output: string, entryPoint: string): Promise<void> {
  const harness = join(root, "scripts/browser/offline-harness.ts");
  const storeEntry = join(dirname(entryPoint), "store.js");
  const entry = [
    `import * as api from ${JSON.stringify(entryPoint)};`,
    `import * as offlineStore from ${JSON.stringify(storeEntry)};`,
    `import { install } from ${JSON.stringify(harness)};`,
    "install(api, offlineStore, window);",
  ].join("\n");
  await build({
    stdin: { contents: entry, resolveDir: root, loader: "ts" },
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    outfile: join(output, "bundle.js"),
    logLevel: "silent",
  });
  await writeFile(
    join(output, "index.html"),
    '<!doctype html><html><body><script type="module" src="/bundle.js"></script></body></html>',
  );
}

function launchContext(profile: string, channel: Channel): Promise<BrowserContext> {
  return chromium.launchPersistentContext(profile, {
    headless: true,
    channel,
    viewport: { width: 900, height: 700 },
  });
}

async function launchWithRetry(
  profile: string,
  channel: Channel,
): Promise<BrowserContext> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await launchContext(profile, channel);
    } catch (error) {
      lastError = error;
      await delay(500);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Could not relaunch the browser: ${String(lastError)}`);
}

function killBrowserForProfile(profile: string): void {
  let output = "";
  try {
    output = execFileSync("pgrep", ["-f", profile], { encoding: "utf8" });
  } catch {
    throw new Error("Could not find the browser process to kill");
  }
  const pids = output
    .split(/\s+/)
    .filter((value) => value.length > 0)
    .map((value) => Number(value))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  if (pids.length === 0) throw new Error("Could not find the browser process to kill");
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // A child process may already have exited.
    }
  }
}

async function browserProduct(context: BrowserContext, page: Page): Promise<string> {
  const session = await context.newCDPSession(page);
  try {
    const version: unknown = await session.send("Browser.getVersion");
    if (isRecord(version) && typeof version.product === "string") return version.product;
    return "unknown";
  } finally {
    await session.detach();
  }
}

async function seedSiteEngagement(profile: string, origin: string): Promise<void> {
  const preferencesPath = join(profile, "Default", "Preferences");
  const parsed: unknown = JSON.parse(await readFile(preferencesPath, "utf8"));
  if (!isRecord(parsed)) throw new Error("Chrome Preferences is not an object");
  const profileSection = ensureRecord(parsed, "profile");
  const contentSettings = ensureRecord(profileSection, "content_settings");
  const exceptions = ensureRecord(contentSettings, "exceptions");
  const engagement = ensureRecord(exceptions, "site_engagement");
  const now = Date.now() * 1000 + 11644473600000000;
  engagement[`${origin},*`] = {
    last_modified: String(now),
    setting: {
      lastEngagementTime: now,
      lastShortcutLaunchTime: 0,
      pointsAddedToday: 100,
      rawScore: 100,
    },
  };
  await writeFile(preferencesPath, JSON.stringify(parsed));
}

function ensureRecord(
  parent: Record<string, unknown>,
  key: string,
): Record<string, unknown> {
  const value = parent[key];
  if (isRecord(value)) return value;
  const created: Record<string, unknown> = {};
  parent[key] = created;
  return created;
}

function fixtureMeta(
  name: string,
  collections: readonly string[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const sequences: Record<string, number> = {};
  for (const collection of collections) sequences[collection] = 0;
  return {
    formatVersion: 1,
    dbId: `fixture-${name}`,
    name,
    collections: [...collections],
    sequences,
    version: 0,
    createdAt: "2026-12-03T00:00:00.000Z",
    ...overrides,
  };
}

function expectOk(result: unknown): unknown {
  if (!isRecord(result) || result.ok !== true) {
    throw new Error(`Expected success, got ${describeResult(result)}`);
  }
  return result.value;
}

function expectNull(result: unknown): void {
  assert.equal(expectOk(result), null);
}

function describeResult(value: unknown): string {
  if (isRecord(value) && value.ok === false) {
    return `${String(value.name)} (${String(value.code)}): ${String(value.message)}`;
  }
  return JSON.stringify(value);
}

function expectError(result: unknown, code: string, className: string): void {
  if (!isRecord(result) || result.ok !== false) {
    throw new Error(`Expected ${className}, got ${describeResult(result)}`);
  }
  const name = result.name;
  const message = result.message;
  const actualCode = result.code;
  const classes = result.classes;
  if (
    typeof name !== "string" ||
    typeof message !== "string" ||
    typeof actualCode !== "string" ||
    !Array.isArray(classes)
  ) {
    throw new Error(`Malformed error result: ${describeResult(result)}`);
  }
  const classNames: string[] = [];
  for (const entry of classes) {
    if (typeof entry !== "string") {
      throw new Error(`Malformed error classes: ${describeResult(result)}`);
    }
    classNames.push(entry);
  }
  assert.equal(actualCode, code);
  assert.equal(name, className);
  assert.ok(classNames.includes(className), `missing ${className} in ${classNames.join(", ")}`);
  assert.ok(classNames.includes("OfflineError"), "error does not extend OfflineError");
}

function expectRejected(result: unknown): void {
  if (!isRecord(result) || result.ok !== false) {
    throw new Error(`Expected rejection, got ${describeResult(result)}`);
  }
  if (
    typeof result.name !== "string" ||
    typeof result.message !== "string" ||
    !(result.code === null || typeof result.code === "string") ||
    !Array.isArray(result.classes)
  ) {
    throw new Error(`Malformed rejection: ${describeResult(result)}`);
  }
}

function expectBooleanValue(result: unknown): boolean {
  const value = expectOk(result);
  if (typeof value !== "boolean") throw new Error("Expected a boolean result");
  return value;
}

function expectNotifications(result: unknown): OfflineCommitNotifications {
  const value = expectOk(result);
  if (!isRecord(value)) throw new Error("Malformed notifications result");
  const count = value.count;
  const lastVersion = value.lastVersion;
  if (
    typeof count !== "number" ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !(lastVersion === null || (typeof lastVersion === "number" && Number.isSafeInteger(lastVersion)))
  ) {
    throw new Error("Malformed notifications result");
  }
  return { count, lastVersion };
}

function expectNumberValue(result: unknown): number {
  const value = expectOk(result);
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error("Expected a safe integer result");
  }
  return value;
}

function expectBatch(result: unknown): OfflineBatchResult {
  const value = expectOk(result);
  if (!isRecord(value)) throw new Error("Malformed batch result");
  const version = value.version;
  const reads = value.reads;
  const completeFired = value.completeFired;
  const transactionValues = value.transactions;
  if (
    typeof version !== "number" ||
    !Number.isSafeInteger(version) ||
    !Array.isArray(reads) ||
    typeof completeFired !== "boolean" ||
    !Array.isArray(transactionValues)
  ) {
    throw new Error("Malformed batch result");
  }
  const transactions: OfflineTransactionFact[] = [];
  for (const entry of transactionValues) {
    if (!isRecord(entry)) throw new Error("Malformed transaction fact");
    const stores = entry.stores;
    const mode = entry.mode;
    const durability = entry.durability;
    if (
      !Array.isArray(stores) ||
      !stores.every((store) => typeof store === "string") ||
      typeof mode !== "string" ||
      !(durability === null || typeof durability === "string")
    ) {
      throw new Error("Malformed transaction fact");
    }
    transactions.push({
      stores: stores.filter((store): store is string => typeof store === "string"),
      mode,
      durability,
    });
  }
  return { version, reads, completeFired, transactions };
}

function expectStrictCommit(result: OfflineBatchResult): void {
  assert.equal(result.transactions.length, 1);
  const transaction = result.transactions[0];
  assert.deepEqual(transaction.stores, ["records", "meta"]);
  assert.equal(transaction.mode, "readwrite");
  assert.equal(transaction.durability, "strict");
}

function expectNoTransactions(result: OfflineBatchResult): void {
  assert.equal(result.transactions.length, 0);
}

function expectStrictBatch(result: unknown): OfflineBatchResult {
  const batch = expectBatch(result);
  expectStrictCommit(batch);
  return batch;
}

function expectStarted(result: unknown): OfflineStartedBatch {
  const value = expectOk(result);
  if (!isRecord(value)) throw new Error("Malformed started batch");
  const pending = value.pending;
  if (typeof pending !== "number" || !Number.isSafeInteger(pending)) {
    throw new Error("Malformed started batch");
  }
  return { pending, before: value.before };
}

function expectArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Expected an array");
  return value;
}

function idsOf(rows: readonly unknown[]): unknown[] {
  return rows.map((row) => (isRecord(row) ? row.id : undefined));
}

function parseInfo(value: unknown): OfflineInfo {
  if (!isRecord(value)) throw new Error("Malformed database info");
  const name = value.name;
  const dbId = value.dbId;
  const formatVersion = value.formatVersion;
  const version = value.version;
  const collections = value.collections;
  if (
    typeof name !== "string" ||
    typeof dbId !== "string" ||
    typeof formatVersion !== "number" ||
    typeof version !== "number" ||
    !Array.isArray(collections)
  ) {
    throw new Error("Malformed database info");
  }
  const collectionNames: string[] = [];
  for (const collection of collections) {
    if (typeof collection !== "string") throw new Error("Malformed collection list");
    collectionNames.push(collection);
  }
  return { name, dbId, formatVersion, version, collections: collectionNames };
}

function expectCreated(result: unknown): CreatedHandle {
  const value = expectOk(result);
  if (!isRecord(value)) throw new Error("Malformed create/open result");
  const handle = value.handle;
  if (typeof handle !== "number" || !Number.isSafeInteger(handle)) {
    throw new Error("Malformed database handle");
  }
  return { handle, info: parseInfo(value.info) };
}

function parseSupport(value: unknown): {
  indexedDB: boolean;
  locks: boolean;
  persistApi: boolean;
  persisted: boolean | null;
  strictDurability: boolean;
} {
  if (!isRecord(value)) throw new Error("Malformed support probe");
  const indexedDB = value.indexedDB;
  const locks = value.locks;
  const persistApi = value.persistApi;
  const persisted = value.persisted;
  const strictDurability = value.strictDurability;
  if (
    typeof indexedDB !== "boolean" ||
    typeof locks !== "boolean" ||
    typeof persistApi !== "boolean" ||
    !(persisted === null || typeof persisted === "boolean") ||
    typeof strictDurability !== "boolean"
  ) {
    throw new Error("Malformed support probe");
  }
  return { indexedDB, locks, persistApi, persisted, strictDurability };
}

function expectMeta(result: unknown): Record<string, unknown> {
  const value = expectOk(result);
  if (!isRecord(value)) throw new Error("Malformed database metadata");
  assert.equal(typeof value.formatVersion, "number");
  assert.equal(typeof value.dbId, "string");
  assert.equal(typeof value.name, "string");
  assert.equal(typeof value.version, "number");
  assert.ok(Array.isArray(value.collections));
  assert.ok(isRecord(value.sequences));
  assert.equal(typeof value.createdAt, "string");
  return value;
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error("Expected a string array");
  const strings: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") throw new Error("Expected a string array");
    strings.push(entry);
  }
  return strings;
}

function parseLoadedRecords(value: unknown): OfflineLoadedRecord[] {
  if (!Array.isArray(value)) throw new Error("Expected loaded records");
  const records: OfflineLoadedRecord[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) throw new Error("Malformed loaded record");
    const collection = entry.collection;
    const sequence = entry.sequence;
    const id = entry.id;
    const row = entry.value;
    if (
      typeof collection !== "string" ||
      typeof sequence !== "number" ||
      !Number.isSafeInteger(sequence) ||
      sequence < 0 ||
      !(typeof id === "string" || typeof id === "number") ||
      !isRecord(row)
    ) {
      throw new Error("Malformed loaded record");
    }
    const valueRow: Record<string, string | number | boolean | null> = {};
    for (const [key, field] of Object.entries(row)) {
      if (
        !(
          field === null ||
          typeof field === "string" ||
          typeof field === "boolean" ||
          (typeof field === "number" && Number.isFinite(field))
        )
      ) {
        throw new Error("Malformed loaded record value");
      }
      valueRow[key] = field;
    }
    records.push({ collection, sequence, id, value: valueRow });
  }
  return records;
}

function parseFacts(value: unknown): OfflineErrorClassFact[] {
  if (!Array.isArray(value)) throw new Error("Expected error class facts");
  const facts: OfflineErrorClassFact[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) throw new Error("Malformed error class fact");
    const name = entry.name;
    const code = entry.code;
    const extendsBase = entry.extendsBase;
    const isError = entry.isError;
    if (
      typeof name !== "string" ||
      typeof code !== "string" ||
      typeof extendsBase !== "boolean" ||
      typeof isError !== "boolean"
    ) {
      throw new Error("Malformed error class fact");
    }
    facts.push({ name, code, extendsBase, isError });
  }
  return facts;
}

async function openPage(
  context: BrowserContext,
  url: string,
  initScript?: string,
): Promise<Page> {
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  if (initScript !== undefined) await page.addInitScript({ content: initScript });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(
    () => window.__koidbOffline !== undefined,
    null,
    { timeout: 15_000 },
  );
  return page;
}

async function call(page: Page, method: string, arg?: unknown): Promise<unknown> {
  return page.evaluate(
    ({ method: name, arg: argument }) => {
      const api = window.__koidbOffline;
      if (api === undefined) throw new Error("Offline test API is not installed");
      const fn: unknown = Reflect.get(api, name);
      if (typeof fn !== "function") {
        throw new Error(`Unknown offline test method: ${name}`);
      }
      return fn.call(api, argument);
    },
    { method, arg },
  );
}

async function callArgs(
  page: Page,
  method: string,
  args: readonly unknown[],
): Promise<unknown> {
  return page.evaluate(
    ({ method: name, args: parameters }) => {
      const api = window.__koidbOffline;
      if (api === undefined) throw new Error("Offline test API is not installed");
      const fn: unknown = Reflect.get(api, name);
      if (typeof fn !== "function") {
        throw new Error(`Unknown offline test method: ${name}`);
      }
      return Reflect.apply(fn, api, parameters);
    },
    { method, args },
  );
}

async function idbOpens(page: Page): Promise<number> {
  const value: unknown = await page.evaluate(() =>
    Reflect.get(window, "__offlineIdbOpens"),
  );
  if (typeof value !== "number") throw new Error("IndexedDB open counter is missing");
  return value;
}

const pageErrors: string[] = [];
const failures: string[] = [];
let checks = 0;

async function check(name: string, run: () => Promise<void>): Promise<void> {
  checks += 1;
  if (process.env.KOIDB_DEBUG_OFFLINE === "1") {
    console.log(`offline-debug: start ${name}`);
  }
  try {
    await run();
    if (process.env.KOIDB_DEBUG_OFFLINE === "1") {
      console.log(`offline-debug: pass ${name}`);
    }
  } catch (error) {
    failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    if (process.env.KOIDB_DEBUG_OFFLINE === "1") {
      console.log(`offline-debug: fail ${name}`);
    }
  }
}

async function pollTakeover(
  contender: Page,
  name: string,
  expectedDbId: string,
): Promise<CreatedHandle> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const result = await call(contender, "open", { name });
    if (isRecord(result) && result.ok === true) {
      const opened = expectCreated(result);
      assert.equal(opened.info.dbId, expectedDbId);
      return opened;
    }
    expectError(result, "busy", "OfflineBusyError");
    await delay(100);
  }
  throw new Error(`takeover did not succeed for "${name}"`);
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const output = await mkdtemp(join(tmpdir(), "koidb-offline-"));
  const profile = await mkdtemp(join(tmpdir(), "koidb-profile-"));
  let context: BrowserContext | undefined;

  try {
    await buildHarness(output, options.entry);
    const server = await startStaticServer(output);
    try {
      try {
        context = await launchContext(profile, options.channel);
      } catch (error) {
        if (options.channel === "chrome" && isMissingBrowser(error)) {
          if (options.requireChrome) {
            throw new Error(
              "Chrome Stable is required for this run but is not installed",
              { cause: error },
            );
          }
          console.log(
            "offline-chrome: Chrome Stable is not installed; skipped real Chrome evidence (Chromium suite only). Set KOIDB_REQUIRE_CHROME=1 to require Chrome.",
          );
          return;
        }
        throw error;
      }

      const freshPage = await openPage(context, server.url);
      const browser = await browserProduct(context, freshPage);
      const freshSupport = parseSupport(await call(freshPage, "probe"));
      expectError(
        await call(freshPage, "create", { name: "fresh-denied" }),
        "permission",
        "OfflinePermissionError",
      );
      const freshDbs = parseStringArray(await call(freshPage, "listDbs"));
      assert.ok(
        !freshDbs.includes("koidb:fresh-denied"),
        "fresh-profile create wrote a database despite denied persistence",
      );
      await context.close();
      context = undefined;

      await seedSiteEngagement(profile, new URL(server.url).origin);

      const activeContext = await launchContext(profile, options.channel);
      context = activeContext;
      const page = await openPage(activeContext, server.url);
      const seededSupport = parseSupport(await call(page, "probe"));
      const grant: unknown = await page.evaluate(async () => ({
        granted: await navigator.storage.persist(),
        persisted: await navigator.storage.persisted(),
      }));
      if (
        !isRecord(grant) ||
        typeof grant.granted !== "boolean" ||
        typeof grant.persisted !== "boolean"
      ) {
        throw new Error("Malformed persistence grant result");
      }
      const grantedSupport = parseSupport(await call(page, "probe"));

      console.log(`offline: ${options.label} ${browser}`);
      console.log(
        `offline: fresh profile persisted=${String(freshSupport.persisted)} strictDurability=${freshSupport.strictDurability}`,
      );
      console.log(
        `offline: seeded profile persisted-before-request=${String(seededSupport.persisted)} strictDurability=${seededSupport.strictDurability}`,
      );
      console.log(
        `offline: persist() granted=${grant.granted} persisted=${grant.persisted}`,
      );
      console.log(
        `offline: seeded profile persisted-after-request=${String(grantedSupport.persisted)}`,
      );
      console.log(
        "offline: fresh profile persist denial is real: create returns permission and leaves no database",
      );
      console.log(
        "offline: injected persist denial, missing-API, ignored-durability, quota, and read-failure checks are simulated with addInitScript",
      );

      assert.equal(freshSupport.indexedDB, true);
      assert.equal(freshSupport.locks, true);
      assert.equal(freshSupport.persistApi, true);
      assert.equal(freshSupport.strictDurability, true);
      assert.equal(typeof freshSupport.persisted, "boolean");
      assert.equal(seededSupport.strictDurability, true);
      assert.equal(grant.granted, true, "seeded profile did not grant persistent storage");
      assert.equal(grant.persisted, true, "persistent storage grant was not observable");
      assert.equal(grantedSupport.persisted, true);

      let mainDbId = "";

      await check("create, inspect, close, and reopen", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "main",
            collections: ["orders", "inventory"],
          }),
        );
        mainDbId = created.info.dbId;
        assert.equal(created.info.name, "main");
        assert.equal(created.info.formatVersion, 1);
        assert.equal(created.info.version, 0);
        assert.deepEqual(created.info.collections, ["orders", "inventory"]);
        assert.ok(created.info.dbId.length > 0);

        const meta = expectMeta(await call(page, "readMeta", "main"));
        assert.equal(meta.formatVersion, 1);
        assert.equal(meta.dbId, mainDbId);
        assert.equal(meta.name, "main");
        assert.equal(meta.version, 0);
        assert.deepEqual(meta.collections, ["orders", "inventory"]);
        assert.deepEqual(meta.sequences, { orders: 0, inventory: 0 });
        assert.equal(typeof meta.createdAt, "string");

        expectNull(await call(page, "close", created.handle));

        const opened = expectCreated(await call(page, "open", { name: "main" }));
        assert.equal(opened.info.dbId, mainDbId);
        assert.equal(opened.info.formatVersion, 1);
        assert.deepEqual(opened.info.collections, ["orders", "inventory"]);
        assert.equal(opened.info.version, 0);
        expectNull(await call(page, "close", opened.handle));
      });

      await check("sequence counters handle prototype-like collection names", async () => {
        const name = "prototype-collections";
        const created = expectCreated(
          await call(page, "create", {
            name,
            collections: ["__proto__", "constructor"],
          }),
        );
        // Reopening re-parses both counters; Playwright's serialization may drop
        // an own "__proto__" key, so storage is verified through the open path.
        expectNull(await call(page, "close", created.handle));
        const opened = expectCreated(await call(page, "open", { name }));
        assert.deepEqual(opened.info.collections, ["__proto__", "constructor"]);
        expectNull(await call(page, "close", opened.handle));
      });

      await check("create rejects an existing database without overwriting it", async () => {
        const before = expectMeta(await call(page, "readMeta", "main"));
        expectError(
          await call(page, "create", { name: "main" }),
          "already_exists",
          "OfflineAlreadyExistsError",
        );
        const after = expectMeta(await call(page, "readMeta", "main"));
        assert.equal(after.dbId, before.dbId);
        assert.equal(after.formatVersion, 1);
      });

      await check("open reports a missing database without creating it", async () => {
        expectError(
          await call(page, "open", { name: "missing" }),
          "not_found",
          "OfflineNotFoundError",
        );
        const names = parseStringArray(await call(page, "listDbs"));
        assert.ok(!names.includes("koidb:missing"));
        assert.equal(expectOk(await call(page, "readMeta", "missing")), null);
      });

      await check("committed records load in sequence order", async () => {
        const name = "ordered";
        expectNull(
          await call(page, "seedMeta", {
            name,
            meta: fixtureMeta(name, ["orders", "inventory"], {
              sequences: { orders: 10, inventory: 10 },
            }),
          }),
        );
        expectNull(
          await call(page, "seedRecords", {
            name,
            records: [
              { collection: "orders", sequence: 5, id: "a", value: { id: "a", amount: 1 } },
              { collection: "inventory", sequence: 3, id: "y", value: { id: "y", amount: 5 } },
              { collection: "orders", sequence: 2, id: "b", value: { id: "b", amount: 2 } },
              { collection: "inventory", sequence: 1, id: "z", value: { id: "z", amount: 4 } },
            ] satisfies readonly OfflineSeedRecord[],
          }),
        );
        const loaded = parseLoadedRecords(
          expectOk(
            await call(page, "loadRecords", {
              name,
              collections: ["orders", "inventory"],
              sequences: { orders: 10, inventory: 10 },
            }),
          ),
        );
        assert.deepEqual(loaded.map((record) => record.id), ["b", "a", "z", "y"]);
        assert.deepEqual(loaded.map((record) => record.sequence), [2, 5, 1, 3]);
        assert.deepEqual(loaded.map((record) => record.value.amount), [2, 1, 4, 5]);
      });

      await check("open rejects a newer format", async () => {
        expectNull(
          await call(page, "seedMeta", {
            name: "future",
            meta: fixtureMeta("future", [], { formatVersion: 99 }),
          }),
        );
        expectError(
          await call(page, "open", { name: "future" }),
          "format_too_new",
          "OfflineFormatTooNewError",
        );
        const meta = expectMeta(await call(page, "readMeta", "future"));
        assert.equal(meta.formatVersion, 99);
      });

      await check("open rejects corrupt metadata", async () => {
        expectNull(
          await call(page, "seedMeta", {
            name: "corrupt",
            meta: "not-a-database",
          }),
        );
        expectError(
          await call(page, "open", { name: "corrupt" }),
          "corruption",
          "OfflineCorruptionError",
        );
        assert.equal(expectOk(await call(page, "readMeta", "corrupt")), "not-a-database");
      });

      await check("open rejects wrong metadata fields and schema", async () => {
        const wrongName = "wrong-name";
        expectNull(
          await call(page, "seedMeta", {
            name: wrongName,
            meta: fixtureMeta("other-name", ["orders"]),
          }),
        );
        expectError(
          await call(page, "open", { name: wrongName }),
          "corruption",
          "OfflineCorruptionError",
        );

        const invalidMetas: Array<readonly [string, Record<string, unknown>]> = [
          ["meta-empty-id", fixtureMeta("meta-empty-id", ["orders"], { dbId: "" })],
          ["meta-bad-sequence", fixtureMeta("meta-bad-sequence", ["orders"], {
            sequences: { orders: -1 },
          })],
          ["meta-sequence-extra", fixtureMeta("meta-sequence-extra", ["orders"], {
            sequences: { orders: 0, extra: 0 },
          })],
          [
            "meta-nonplain-sequences",
            fixtureMeta("meta-nonplain-sequences", [], { sequences: new Date() }),
          ],
        ];
        const missingSequences = fixtureMeta("meta-no-sequences", ["orders"]);
        delete missingSequences.sequences;
        invalidMetas.push(["meta-no-sequences", missingSequences]);
        for (const [name, meta] of invalidMetas) {
          expectNull(await call(page, "seedMeta", { name, meta }));
          expectError(
            await call(page, "open", { name }),
            "corruption",
            "OfflineCorruptionError",
          );
        }

        const schemaName = "schema-two";
        expectNull(
          await call(page, "seedMeta", {
            name: schemaName,
            meta: fixtureMeta(schemaName, ["orders"]),
            version: 2,
          }),
        );
        expectError(
          await call(page, "open", { name: schemaName }),
          "format_too_new",
          "OfflineFormatTooNewError",
        );

        const noRecords = "missing-records";
        expectNull(
          await call(page, "seedMeta", {
            name: noRecords,
            meta: fixtureMeta(noRecords, ["orders"]),
            omitRecordsStore: true,
          }),
        );
        expectError(
          await call(page, "open", { name: noRecords }),
          "corruption",
          "OfflineCorruptionError",
        );
      });

      await check("open rejects malformed record keys and values", async () => {
        const cases: Array<{
          readonly name: string;
          readonly key: IDBValidKey;
          readonly value: unknown;
        }> = [
          { name: "record-bad-key", key: "not-a-triplet", value: { id: "a" } },
          {
            name: "record-bad-sequence",
            key: ["orders", "not-a-number", "a"],
            value: { id: "a" },
          },
          { name: "record-negative-sequence", key: ["orders", -1, "a"], value: { id: "a" } },
          { name: "record-empty-id", key: ["orders", 1, ""], value: { id: "" } },
          { name: "record-id-mismatch", key: ["orders", 1, "a"], value: { id: "b" } },
          {
            name: "record-non-plain",
            key: ["orders", 1, "a"],
            value: { id: "a", nested: { value: 1 } },
          },
          {
            name: "record-bad-scalar",
            key: ["orders", 1, "a"],
            value: { id: "a", amount: [] },
          },
          { name: "record-unlisted-collection", key: ["other", 1, "a"], value: { id: "a" } },
        ];
        for (const fixture of cases) {
          expectNull(
            await call(page, "seedMeta", {
              name: fixture.name,
              meta: fixtureMeta(fixture.name, ["orders"], {
                sequences: { orders: 10 },
              }),
            }),
          );
          expectNull(
            await call(page, "seedRawRecord", {
              name: fixture.name,
              key: fixture.key,
              value: fixture.value,
            }),
          );
          expectError(
            await call(page, "open", { name: fixture.name }),
            "corruption",
            "OfflineCorruptionError",
          );
        }

        const beyondCounter = "record-beyond-counter";
        expectNull(
          await call(page, "seedMeta", {
            name: beyondCounter,
            meta: fixtureMeta(beyondCounter, ["orders"], {
              sequences: { orders: 1 },
            }),
          }),
        );
        expectNull(
          await call(page, "seedRawRecord", {
            name: beyondCounter,
            key: ["orders", 5, "a"],
            value: { id: "a" },
          }),
        );
        expectError(
          await call(page, "loadRecords", {
            name: beyondCounter,
            collections: ["orders"],
            sequences: { orders: 1 },
          }),
          "corruption",
          "OfflineCorruptionError",
        );
        expectError(
          await call(page, "open", { name: beyondCounter }),
          "corruption",
          "OfflineCorruptionError",
        );

        const duplicateId = "duplicate-id";
        expectNull(
          await call(page, "seedMeta", {
            name: duplicateId,
            meta: fixtureMeta(duplicateId, ["orders"], {
              sequences: { orders: 10 },
            }),
          }),
        );
        expectNull(
          await call(page, "seedRecords", {
            name: duplicateId,
            records: [
              { collection: "orders", sequence: 1, id: "a", value: { id: "a" } },
              { collection: "orders", sequence: 2, id: "a", value: { id: "a" } },
            ],
          }),
        );
        expectError(
          await call(page, "open", { name: duplicateId }),
          "corruption",
          "OfflineCorruptionError",
        );

        const duplicateSequence = "duplicate-sequence";
        expectNull(
          await call(page, "seedMeta", {
            name: duplicateSequence,
            meta: fixtureMeta(duplicateSequence, ["orders"], {
              sequences: { orders: 10 },
            }),
          }),
        );
        expectNull(
          await call(page, "seedRecords", {
            name: duplicateSequence,
            records: [
              { collection: "orders", sequence: 1, id: "a", value: { id: "a" } },
              { collection: "orders", sequence: 1, id: "b", value: { id: "b" } },
            ],
          }),
        );
        expectError(
          await call(page, "open", { name: duplicateSequence }),
          "corruption",
          "OfflineCorruptionError",
        );
      });

      await check("open reports missing metadata as not found and writes none", async () => {
        expectNull(
          await call(page, "seedMeta", {
            name: "no-meta",
            meta: null,
            omitMeta: true,
          }),
        );
        expectError(
          await call(page, "open", { name: "no-meta" }),
          "not_found",
          "OfflineNotFoundError",
        );
        assert.equal(expectOk(await call(page, "readMeta", "no-meta")), null);

        expectNull(
          await call(page, "seedMeta", {
            name: "no-meta-store",
            meta: null,
            omitMeta: true,
            omitMetaStore: true,
          }),
        );
        expectError(
          await call(page, "open", { name: "no-meta-store" }),
          "corruption",
          "OfflineCorruptionError",
        );
      });

      expectNull(await callArgs(page, "installCompletionProbe", []));

      await check("durable batch commits orders and stock atomically", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "durable",
            collections: ["orders", "stock"],
          }),
        );
        const handle = created.handle;
        const batch = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open", amount: 10 },
              },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open", amount: 20 },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 100 },
              },
              { kind: "get", collection: "orders", id: "o1" },
              {
                kind: "query",
                collection: "orders",
                conditions: { status: "open" },
              },
            ],
          ]),
        );
        assert.equal(batch.version, 1);
        assert.deepEqual(batch.reads[0], { id: "o1", status: "open", amount: 10 });
        assert.deepEqual(batch.reads[1], [
          { id: "o1", status: "open", amount: 10 },
          { id: "o2", status: "open", amount: 20 },
        ]);
        assert.equal(expectNumberValue(await callArgs(page, "version", [handle])), 1);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "orders", "o1"])),
          { id: "o1", status: "open", amount: 10 },
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "stock", "s1"])),
          { id: "s1", quantity: 100 },
        );
        const meta = expectMeta(await call(page, "readMeta", "durable"));
        assert.equal(meta.version, 1);
        assert.deepEqual(meta.sequences, { orders: 2, stock: 1 });

        expectNull(await call(page, "close", handle));
        const reopened = expectCreated(await call(page, "open", { name: "durable" }));
        assert.equal(reopened.info.version, 1);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [reopened.handle, "orders", "o2"])),
          { id: "o2", status: "open", amount: 20 },
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [reopened.handle, "stock", "s1"])),
          { id: "s1", quantity: 100 },
        );
        const ordered = expectArray(
          expectOk(
            await callArgs(page, "query", [
              reopened.handle,
              {
                collection: "orders",
                orderBy: "amount",
                direction: "desc",
              },
            ]),
          ),
        );
        assert.deepEqual(ordered, [
          { id: "o2", status: "open", amount: 20 },
          { id: "o1", status: "open", amount: 10 },
        ]);
        expectNull(await call(page, "close", reopened.handle));
      });

      await check("reads before commit resolution see old state", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "visibility",
            collections: ["orders", "stock"],
          }),
        );
        const handle = created.handle;
        expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 1 },
              },
            ],
          ]),
        );

        const started = expectStarted(
          await callArgs(page, "startBatch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s2", quantity: 2 },
              },
              { kind: "get", collection: "orders", id: "o2" },
            ],
            { collection: "orders", id: "o2" },
          ]),
        );
        assert.equal(started.before, undefined);

        const committed = expectStrictBatch(
          await callArgs(page, "awaitBatch", [started.pending]),
        );
        assert.equal(committed.version, 2);
        assert.deepEqual(committed.reads[0], { id: "o2", status: "open" });
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "orders", "o2"])),
          { id: "o2", status: "open" },
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "stock", "s2"])),
          { id: "s2", quantity: 2 },
        );
        expectNull(await call(page, "close", handle));
      });

      await check("sequence order survives reopen and delete-reinsert moves to the end", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "ordered-durable",
            collections: ["orders"],
          }),
        );
        const handle = created.handle;
        const inserted = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open", amount: 1 },
              },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open", amount: 2 },
              },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o3", status: "open", amount: 3 },
              },
            ],
          ]),
        );
        assert.equal(inserted.version, 1);
        const firstMeta = expectMeta(await call(page, "readMeta", "ordered-durable"));
        assert.deepEqual(firstMeta.sequences, { orders: 3 });

        expectNull(await call(page, "close", handle));
        let reopened = expectCreated(
          await call(page, "open", { name: "ordered-durable" }),
        );
        let rows = expectArray(
          expectOk(
            await callArgs(page, "query", [
              reopened.handle,
              { collection: "orders" },
            ]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o1", "o2", "o3"]);
        assert.equal(reopened.info.version, 1);

        const moved = expectStrictBatch(
          await callArgs(page, "batch", [
            reopened.handle,
            [
              { kind: "delete", collection: "orders", id: "o2" },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "reopened", amount: 22 },
              },
            ],
          ]),
        );
        assert.equal(moved.version, 2);
        const movedMeta = expectMeta(
          await call(page, "readMeta", "ordered-durable"),
        );
        assert.deepEqual(movedMeta.sequences, { orders: 4 });
        rows = expectArray(
          expectOk(
            await callArgs(page, "query", [
              reopened.handle,
              { collection: "orders" },
            ]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o1", "o3", "o2"]);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [reopened.handle, "orders", "o2"])),
          { id: "o2", status: "reopened", amount: 22 },
        );

        expectNull(await call(page, "close", reopened.handle));
        reopened = expectCreated(
          await call(page, "open", { name: "ordered-durable" }),
        );
        assert.equal(reopened.info.version, 2);
        rows = expectArray(
          expectOk(
            await callArgs(page, "query", [
              reopened.handle,
              { collection: "orders" },
            ]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o1", "o3", "o2"]);
        const reopenedMeta = expectMeta(
          await call(page, "readMeta", "ordered-durable"),
        );
        assert.deepEqual(reopenedMeta.sequences, { orders: 4 });

        const updated = expectStrictBatch(
          await callArgs(page, "batch", [
            reopened.handle,
            [
              {
                kind: "update",
                collection: "orders",
                id: "o1",
                patch: { status: "paid" },
              },
            ],
          ]),
        );
        assert.equal(updated.version, 3);
        rows = expectArray(
          expectOk(
            await callArgs(page, "query", [
              reopened.handle,
              { collection: "orders" },
            ]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o1", "o3", "o2"]);
        expectNull(await call(page, "close", reopened.handle));
        reopened = expectCreated(
          await call(page, "open", { name: "ordered-durable" }),
        );
        assert.equal(reopened.info.version, 3);
        rows = expectArray(
          expectOk(
            await callArgs(page, "query", [
              reopened.handle,
              { collection: "orders" },
            ]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o1", "o3", "o2"]);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [reopened.handle, "orders", "o1"])),
          { id: "o1", status: "paid", amount: 1 },
        );
        expectNull(await call(page, "close", reopened.handle));
      });

      await check("delete-reinsert commits only when final rows or order change", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "reinsert-order",
            collections: ["orders"],
          }),
        );
        const handle = created.handle;
        expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o3", status: "open" },
              },
            ],
          ]),
        );

        const lastUnchanged = expectBatch(
          await callArgs(page, "batch", [
            handle,
            [
              { kind: "delete", collection: "orders", id: "o3" },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o3", status: "open" },
              },
            ],
          ]),
        );
        expectNoTransactions(lastUnchanged);
        assert.equal(lastUnchanged.version, 1);
        let rows = expectArray(
          expectOk(
            await callArgs(page, "query", [handle, { collection: "orders" }]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o1", "o2", "o3"]);
        let meta = expectMeta(await call(page, "readMeta", "reinsert-order"));
        assert.deepEqual(meta.sequences, { orders: 3 });

        const firstMoved = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              { kind: "delete", collection: "orders", id: "o1" },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
            ],
          ]),
        );
        assert.equal(firstMoved.version, 2);
        rows = expectArray(
          expectOk(
            await callArgs(page, "query", [handle, { collection: "orders" }]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o2", "o3", "o1"]);
        meta = expectMeta(await call(page, "readMeta", "reinsert-order"));
        assert.deepEqual(meta.sequences, { orders: 4 });
        expectNull(await call(page, "close", handle));
        const reopened = expectCreated(
          await call(page, "open", { name: "reinsert-order" }),
        );
        rows = expectArray(
          expectOk(
            await callArgs(page, "query", [
              reopened.handle,
              { collection: "orders" },
            ]),
          ),
        );
        assert.deepEqual(idsOf(rows), ["o2", "o3", "o1"]);
        assert.equal(reopened.info.version, 2);
        expectNull(await call(page, "close", reopened.handle));
      });

      await check("invalid, duplicate, thrown, and thenable batches abort without changes", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "abort-batch",
            collections: ["orders", "stock"],
          }),
        );
        const handle = created.handle;
        expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open", amount: 1 },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 10 },
              },
            ],
          ]),
        );

        const assertUnchanged = async (): Promise<void> => {
          assert.equal(expectNumberValue(await callArgs(page, "version", [handle])), 1);
          assert.deepEqual(
            expectOk(await callArgs(page, "read", [handle, "orders", "o1"])),
            { id: "o1", status: "open", amount: 1 },
          );
          assert.deepEqual(
            expectOk(await callArgs(page, "read", [handle, "stock", "s1"])),
            { id: "s1", quantity: 10 },
          );
          assert.equal(
            expectOk(await callArgs(page, "read", [handle, "orders", "o2"])),
            undefined,
          );
          const meta = expectMeta(await call(page, "readMeta", "abort-batch"));
          assert.equal(meta.version, 1);
        };

        expectRejected(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "duplicate" },
              },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
            ],
          ]),
        );
        await assertUnchanged();

        expectRejected(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "again" },
              },
            ],
          ]),
        );
        await assertUnchanged();

        expectRejected(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "", status: "invalid" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s2", quantity: 2 },
              },
            ],
          ]),
        );
        await assertUnchanged();

        expectRejected(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "update",
                collection: "orders",
                id: "o1",
                patch: { id: "renamed" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s2", quantity: 2 },
              },
            ],
          ]),
        );
        await assertUnchanged();

        expectRejected(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              { kind: "throw" },
            ],
          ]),
        );
        await assertUnchanged();

        expectRejected(await callArgs(page, "batchThenable", [handle]));
        await assertUnchanged();

        expectNull(await call(page, "close", handle));
        const reopened = expectCreated(
          await call(page, "open", { name: "abort-batch" }),
        );
        assert.equal(reopened.info.version, 1);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [reopened.handle, "orders", "o1"])),
          { id: "o1", status: "open", amount: 1 },
        );
        assert.equal(
          expectOk(
            await callArgs(page, "read", [reopened.handle, "orders", "o2"]),
          ),
          undefined,
        );

        const retried = expectStrictBatch(
          await callArgs(page, "batch", [
            reopened.handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s2", quantity: 2 },
              },
            ],
          ]),
        );
        assert.equal(retried.version, 2);
        expectNull(await call(page, "close", reopened.handle));
      });

      await check("injected quota and abort reject without changing state, then retry succeeds", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "injected-failure",
            collections: ["orders", "stock"],
          }),
        );
        let handle = created.handle;
        expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open", amount: 1 },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 100 },
              },
            ],
          ]),
        );
        expectNull(await callArgs(page, "installCommitFailureInjection", []));

        expectNull(await callArgs(page, "setCommitFailureMode", ["quota"]));
        expectError(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "update",
                collection: "stock",
                id: "s1",
                patch: { quantity: 50 },
              },
            ],
          ]),
          "quota",
          "OfflineQuotaError",
        );
        assert.equal(expectNumberValue(await callArgs(page, "version", [handle])), 1);
        assert.equal(
          expectOk(await callArgs(page, "read", [handle, "orders", "o2"])),
          undefined,
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "stock", "s1"])),
          { id: "s1", quantity: 100 },
        );
        expectNull(await callArgs(page, "setCommitFailureMode", ["none"]));

        expectNull(await call(page, "close", handle));
        let reopened = expectCreated(
          await call(page, "open", { name: "injected-failure" }),
        );
        handle = reopened.handle;
        assert.equal(reopened.info.version, 1);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "stock", "s1"])),
          { id: "s1", quantity: 100 },
        );

        let committed = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "update",
                collection: "stock",
                id: "s1",
                patch: { quantity: 50 },
              },
            ],
          ]),
        );
        assert.equal(committed.version, 2);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "stock", "s1"])),
          { id: "s1", quantity: 50 },
        );

        expectNull(await callArgs(page, "setCommitFailureMode", ["abort"]));
        expectError(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o3", status: "open" },
              },
              {
                kind: "update",
                collection: "stock",
                id: "s1",
                patch: { quantity: 25 },
              },
            ],
          ]),
          "corruption",
          "OfflineCorruptionError",
        );
        assert.equal(expectNumberValue(await callArgs(page, "version", [handle])), 2);
        assert.equal(
          expectOk(await callArgs(page, "read", [handle, "orders", "o3"])),
          undefined,
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "stock", "s1"])),
          { id: "s1", quantity: 50 },
        );
        expectNull(await callArgs(page, "setCommitFailureMode", ["none"]));

        committed = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o3", status: "open" },
              },
              {
                kind: "update",
                collection: "stock",
                id: "s1",
                patch: { quantity: 25 },
              },
            ],
          ]),
        );
        assert.equal(committed.version, 3);
        expectNull(await callArgs(page, "removeCommitFailureInjection", []));
        expectNull(await call(page, "close", handle));
      });

      await check("async quota abort after a record put rejects without publishing", async () => {
        const failurePage = await openPage(activeContext, server.url);
        const created = expectCreated(
          await call(failurePage, "create", {
            name: "async-quota",
            collections: ["orders", "stock"],
          }),
        );
        const handle = created.handle;
        expectBatch(
          await callArgs(failurePage, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 100 },
              },
            ],
          ]),
        );
        expectNull(await callArgs(failurePage, "observeCommits", [handle]));
        expectNull(await callArgs(failurePage, "resetCommitNotifications", []));
        expectNull(
          await callArgs(failurePage, "installCommitFailureInjection", []),
        );
        expectNull(
          await callArgs(failurePage, "setCommitFailureMode", ["async-quota"]),
        );
        expectError(
          await callArgs(failurePage, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "update",
                collection: "stock",
                id: "s1",
                patch: { quantity: 50 },
              },
            ],
          ]),
          "quota",
          "OfflineQuotaError",
        );
        assert.equal(
          expectNumberValue(await callArgs(failurePage, "version", [handle])),
          1,
        );
        assert.equal(
          expectOk(await callArgs(failurePage, "read", [handle, "orders", "o2"])),
          undefined,
        );
        assert.deepEqual(
          expectOk(await callArgs(failurePage, "read", [handle, "stock", "s1"])),
          { id: "s1", quantity: 100 },
        );
        let notifications = expectNotifications(
          await callArgs(failurePage, "commitNotifications", []),
        );
        assert.equal(notifications.count, 0);
        assert.equal(notifications.lastVersion, null);

        expectNull(
          await callArgs(failurePage, "setCommitFailureMode", ["none"]),
        );
        const retried = expectBatch(
          await callArgs(failurePage, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "update",
                collection: "stock",
                id: "s1",
                patch: { quantity: 50 },
              },
            ],
          ]),
        );
        assert.equal(retried.version, 2);
        notifications = expectNotifications(
          await callArgs(failurePage, "commitNotifications", []),
        );
        assert.equal(notifications.count, 1);
        assert.equal(notifications.lastVersion, 2);
        expectNull(
          await callArgs(failurePage, "removeCommitFailureInjection", []),
        );
        expectNull(await call(failurePage, "close", handle));
        await failurePage.close();
      });

      await check("meta version conflict rejects and writes no records", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "conflict-batch",
            collections: ["orders"],
          }),
        );
        const handle = created.handle;
        expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
            ],
          ]),
        );
        expectNull(await call(page, "bumpMetaVersion", "conflict-batch"));
        const persisted = expectMeta(await call(page, "readMeta", "conflict-batch"));
        assert.equal(persisted.version, 2);

        expectError(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
            ],
          ]),
          "conflict",
          "OfflineConflictError",
        );
        assert.equal(expectNumberValue(await callArgs(page, "version", [handle])), 1);
        assert.equal(
          expectOk(await callArgs(page, "read", [handle, "orders", "o2"])),
          undefined,
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "orders", "o1"])),
          { id: "o1", status: "open" },
        );

        expectNull(await call(page, "close", handle));
        const reopened = expectCreated(
          await call(page, "open", { name: "conflict-batch" }),
        );
        assert.equal(reopened.info.version, 2);
        assert.equal(
          expectOk(
            await callArgs(page, "read", [reopened.handle, "orders", "o2"]),
          ),
          undefined,
        );
        assert.deepEqual(
          expectOk(
            await callArgs(page, "read", [reopened.handle, "orders", "o1"]),
          ),
          { id: "o1", status: "open" },
        );
        expectNull(await call(page, "close", reopened.handle));
      });

      await check("commit resolves after the IDB complete event", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "completion-probe",
            collections: ["orders", "stock"],
          }),
        );
        const handle = created.handle;
        const committed = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 1 },
              },
            ],
          ]),
        );
        assert.equal(committed.version, 1);
        assert.equal(committed.completeFired, true);
        expectNull(await call(page, "close", handle));
      });

      await check("reads during commit stay old until complete publishes once", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "inflight-publish",
            collections: ["orders", "stock"],
          }),
        );
        const handle = created.handle;
        expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 1 },
              },
            ],
          ]),
        );
        expectNull(await callArgs(page, "observeCommits", [handle]));
        expectNull(await callArgs(page, "resetCommitNotifications", []));
        expectNull(await callArgs(page, "armCompleteBlock", []));
        const started = expectStarted(
          await callArgs(page, "startBatch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s2", quantity: 2 },
              },
            ],
          ]),
        );

        let blocked = false;
        const deadline = Date.now() + 3_000;
        while (Date.now() < deadline) {
          blocked = expectBooleanValue(
            await callArgs(page, "isCompleteBlocked", []),
          );
          if (blocked) break;
          await delay(20);
        }
        assert.ok(blocked, "commit did not block before IDB completion handler");

        assert.equal(expectNumberValue(await callArgs(page, "version", [handle])), 1);
        assert.equal(
          expectOk(await callArgs(page, "read", [handle, "orders", "o2"])),
          undefined,
        );
        assert.equal(
          expectOk(await callArgs(page, "read", [handle, "stock", "s2"])),
          undefined,
        );
        let notifications = expectNotifications(
          await callArgs(page, "commitNotifications", []),
        );
        assert.equal(notifications.count, 0);
        assert.equal(notifications.lastVersion, null);

        expectNull(await callArgs(page, "releaseCompleteBlock", []));
        const committed = expectStrictBatch(
          await callArgs(page, "awaitBatch", [started.pending]),
        );
        assert.equal(committed.version, 2);
        assert.equal(committed.completeFired, true);
        assert.equal(expectNumberValue(await callArgs(page, "version", [handle])), 2);
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "orders", "o2"])),
          { id: "o2", status: "open" },
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [handle, "stock", "s2"])),
          { id: "s2", quantity: 2 },
        );
        notifications = expectNotifications(
          await callArgs(page, "commitNotifications", []),
        );
        assert.equal(notifications.count, 1);
        assert.equal(notifications.lastVersion, 2);
        expectNull(await call(page, "close", handle));
      });

      await check("commit bus notifies once and isolates listener errors", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "commit-observer",
            collections: ["orders"],
          }),
        );
        const handle = created.handle;
        expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
            ],
          ]),
        );
        expectNull(await callArgs(page, "observeCommits", [handle]));
        expectNull(await callArgs(page, "resetCommitNotifications", []));

        const noOp = expectBatch(await callArgs(page, "batch", [handle, []]));
        expectNoTransactions(noOp);
        let notifications = expectNotifications(
          await callArgs(page, "commitNotifications", []),
        );
        assert.equal(notifications.count, 0);
        assert.equal(notifications.lastVersion, null);

        expectRejected(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "duplicate" },
              },
            ],
          ]),
        );
        notifications = expectNotifications(
          await callArgs(page, "commitNotifications", []),
        );
        assert.equal(notifications.count, 0);

        const committed = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o2", status: "open" },
              },
            ],
          ]),
        );
        assert.equal(committed.version, 2);
        notifications = expectNotifications(
          await callArgs(page, "commitNotifications", []),
        );
        assert.equal(notifications.count, 1);
        assert.equal(notifications.lastVersion, 2);

        const listenerDb = expectCreated(
          await call(page, "create", {
            name: "listener-isolation",
            collections: ["orders"],
          }),
        );
        expectNull(await callArgs(page, "observeCommits", [listenerDb.handle, true]));
        expectNull(await callArgs(page, "resetCommitNotifications", []));
        const isolated = expectStrictBatch(
          await callArgs(page, "batch", [
            listenerDb.handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
            ],
          ]),
        );
        assert.equal(isolated.version, 1);
        notifications = expectNotifications(
          await callArgs(page, "commitNotifications", []),
        );
        assert.equal(notifications.count, 1);
        assert.equal(notifications.lastVersion, 1);
        expectNull(await call(page, "close", listenerDb.handle));
        expectNull(await call(page, "close", handle));
      });

      await check("no-op batches do not bump version or consume sequences", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "noop-batch",
            collections: ["orders"],
          }),
        );
        const handle = created.handle;
        const baseline = expectStrictBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
            ],
          ]),
        );
        assert.equal(baseline.version, 1);

        const noOp = async (operations: readonly OfflineBatchOperation[]): Promise<void> => {
          const batch = expectBatch(
            await callArgs(page, "batch", [handle, operations]),
          );
          expectNoTransactions(batch);
          assert.equal(batch.version, 1);
        };

        await noOp([]);
        await noOp([
          {
            kind: "update",
            collection: "orders",
            id: "o1",
            patch: { status: "open" },
          },
        ]);
        await noOp([
          {
            kind: "update",
            collection: "orders",
            id: "missing",
            patch: { status: "open" },
          },
        ]);
        await noOp([
          {
            kind: "insert",
            collection: "orders",
            record: { id: "o2", status: "open" },
          },
          { kind: "delete", collection: "orders", id: "o2" },
        ]);
        await noOp([
          { kind: "delete", collection: "orders", id: "o1" },
          {
            kind: "insert",
            collection: "orders",
            record: { id: "o1", status: "open" },
          },
        ]);

        const meta = expectMeta(await call(page, "readMeta", "noop-batch"));
        assert.equal(meta.version, 1);
        assert.deepEqual(meta.sequences, { orders: 1 });
        expectNull(await call(page, "close", handle));
        const reopened = expectCreated(
          await call(page, "open", { name: "noop-batch" }),
        );
        assert.equal(reopened.info.version, 1);
        expectNull(await call(page, "close", reopened.handle));
      });

      await check("transaction probe detects a non-strict durability downgrade", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "durability-probe",
            collections: ["orders"],
          }),
        );
        const handle = created.handle;
        expectNull(await callArgs(page, "setDurabilityOverride", ["default"]));
        const batch = expectBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
            ],
          ]),
        );
        assert.equal(batch.transactions.length, 1);
        assert.deepEqual(batch.transactions[0].stores, ["records", "meta"]);
        assert.equal(batch.transactions[0].mode, "readwrite");
        assert.equal(batch.transactions[0].durability, "default");
        assert.notEqual(batch.transactions[0].durability, "strict");
        assert.throws(() => expectStrictCommit(batch));
        expectNull(await callArgs(page, "setDurabilityOverride", [null]));
        expectNull(await call(page, "close", handle));
      });

      expectNull(await callArgs(page, "removeCompletionProbe", []));

      await check("closed handles reject reads and batch returns a catchable rejection", async () => {
        const created = expectCreated(
          await call(page, "create", {
            name: "closed-db",
            collections: ["orders"],
          }),
        );
        const handle = created.handle;
        expectBatch(
          await callArgs(page, "batch", [
            handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open" },
              },
            ],
          ]),
        );
        const retained = expectNumberValue(
          await callArgs(page, "retainCollection", [handle, "orders"]),
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "readRetained", [retained, "o1"])),
          { id: "o1", status: "open" },
        );
        expectNull(await call(page, "close", handle));

        expectRejected(await callArgs(page, "readRetained", [retained, "o1"]));
        expectRejected(
          await callArgs(page, "queryRetained", [retained, {}]),
        );
        expectRejected(
          await callArgs(page, "read", [handle, "orders", "o1"]),
        );
        expectRejected(await callArgs(page, "version", [handle]));
        const outcome = expectOk(
          await callArgs(page, "batchClosedCatch", [handle]),
        );
        assert.equal(outcome, "rejected");

        const reopened = expectCreated(
          await call(page, "open", { name: "closed-db" }),
        );
        assert.deepEqual(
          expectOk(await callArgs(page, "read", [reopened.handle, "orders", "o1"])),
          { id: "o1", status: "open" },
        );
        expectNull(await call(page, "close", reopened.handle));
      });

      await check("second page is busy, then opens after the owner closes", async () => {
        const owner = expectCreated(await call(page, "open", { name: "main" }));
        const second = await openPage(activeContext, server.url);
        expectError(
          await call(second, "create", { name: "main" }),
          "busy",
          "OfflineBusyError",
        );
        expectError(
          await call(second, "open", { name: "main" }),
          "busy",
          "OfflineBusyError",
        );
        await delay(150);
        expectError(
          await call(second, "open", { name: "main" }),
          "busy",
          "OfflineBusyError",
        );
        expectNull(await call(page, "close", owner.handle));
        const reopened = expectCreated(await call(second, "open", { name: "main" }));
        assert.equal(reopened.info.dbId, mainDbId);
        expectNull(await call(second, "close", reopened.handle));
        await second.close();
      });

      await check("busy, missing, and existing paths do not open IndexedDB", async () => {
        const owner = expectCreated(await call(page, "open", { name: "main" }));
        const counterPage = await openPage(
          activeContext,
          server.url,
          `(() => {
            const original = IDBFactory.prototype.open;
            let opens = 0;
            Object.defineProperty(window, "__offlineIdbOpens", {
              get: () => opens,
              configurable: true,
            });
            IDBFactory.prototype.open = function(...args) {
              opens += 1;
              return original.apply(this, args);
            };
          })();`,
        );
        expectError(
          await call(counterPage, "create", { name: "main" }),
          "busy",
          "OfflineBusyError",
        );
        expectError(
          await call(counterPage, "open", { name: "missing-counter" }),
          "not_found",
          "OfflineNotFoundError",
        );
        expectNull(await call(page, "close", owner.handle));
        expectError(
          await call(counterPage, "create", { name: "main" }),
          "already_exists",
          "OfflineAlreadyExistsError",
        );
        assert.equal(await idbOpens(counterPage), 0);
        await counterPage.close();
      });

      await check("closed owner page releases the lock for takeover", async () => {
        const owner = await openPage(activeContext, server.url);
        const created = expectCreated(
          await call(owner, "create", { name: "takeover" }),
        );
        const contender = await openPage(activeContext, server.url);
        expectError(
          await call(contender, "open", { name: "takeover" }),
          "busy",
          "OfflineBusyError",
        );
        await owner.close();
        const opened = await pollTakeover(contender, "takeover", created.info.dbId);
        expectNull(await call(contender, "close", opened.handle));
        await contender.close();
      });

      await check("simulated persist denial maps to permission", async () => {
        const denied = await openPage(
          activeContext,
          server.url,
          `(() => {
            const storage = navigator.storage;
            const deny = (target) => {
              Object.defineProperty(target, "persist", {
                value: async () => false,
                configurable: true,
              });
              Object.defineProperty(target, "persisted", {
                value: async () => false,
                configurable: true,
              });
            };
            try {
              deny(storage);
            } catch {
              deny(Object.getPrototypeOf(storage));
            }
          })();`,
        );
        expectError(
          await call(denied, "create", { name: "denied" }),
          "permission",
          "OfflinePermissionError",
        );
        await denied.close();
      });

      await check("simulated missing locks maps to capability", async () => {
        const noLocks = await openPage(
          activeContext,
          server.url,
          `Object.defineProperty(Navigator.prototype, "locks", {
            get: () => undefined,
            configurable: true,
          });`,
        );
        expectError(
          await call(noLocks, "create", { name: "no-locks" }),
          "capability",
          "OfflineCapabilityError",
        );
        await noLocks.close();

        const partialLocks = await openPage(
          activeContext,
          server.url,
          `Object.defineProperty(Navigator.prototype, "locks", {
            value: {},
            configurable: true,
          });`,
        );
        const support = parseSupport(await call(partialLocks, "probe"));
        assert.equal(support.locks, false);
        expectError(
          await call(partialLocks, "create", { name: "partial-locks" }),
          "capability",
          "OfflineCapabilityError",
        );
        await partialLocks.close();
      });

      await check("simulated missing IndexedDB maps to capability", async () => {
        const noIdb = await openPage(
          activeContext,
          server.url,
          `Object.defineProperty(window, "indexedDB", {
            value: undefined,
            configurable: true,
          });`,
        );
        expectError(
          await call(noIdb, "create", { name: "no-idb" }),
          "capability",
          "OfflineCapabilityError",
        );
        await noIdb.close();
      });

      await check("simulated missing persist API maps to capability", async () => {
        const noPersist = await openPage(
          activeContext,
          server.url,
          `(() => {
            const storage = navigator.storage;
            const remove = (target) => {
              Object.defineProperty(target, "persist", {
                value: undefined,
                configurable: true,
              });
              Object.defineProperty(target, "persisted", {
                value: undefined,
                configurable: true,
              });
            };
            try {
              remove(storage);
            } catch {
              remove(Object.getPrototypeOf(storage));
            }
          })();`,
        );
        expectError(
          await call(noPersist, "create", { name: "no-persist" }),
          "capability",
          "OfflineCapabilityError",
        );
        await noPersist.close();
      });

      await check("ignored strict durability option maps to capability", async () => {
        const noStrict = await openPage(
          activeContext,
          server.url,
          `(() => {
            const original = IDBDatabase.prototype.transaction;
            IDBDatabase.prototype.transaction = function(storeNames, mode) {
              return original.call(this, storeNames, mode);
            };
          })();`,
        );
        expectError(
          await call(noStrict, "create", { name: "no-strict" }),
          "capability",
          "OfflineCapabilityError",
        );
        await noStrict.close();
      });

      await check("quota on metadata write cleans up and allows retry", async () => {
        const quotaPage = await openPage(
          activeContext,
          server.url,
          `(() => {
            const original = IDBObjectStore.prototype.put;
            Object.defineProperty(window, "__restorePut", {
              value: () => {
                IDBObjectStore.prototype.put = original;
              },
              configurable: true,
            });
            IDBObjectStore.prototype.put = function(...args) {
              if (this.name === "meta") {
                throw new DOMException("quota", "QuotaExceededError");
              }
              return original.apply(this, args);
            };
          })();`,
        );
        expectError(
          await call(quotaPage, "create", { name: "quota-db" }),
          "quota",
          "OfflineQuotaError",
        );
        const names = parseStringArray(await call(quotaPage, "listDbs"));
        assert.ok(!names.includes("koidb:quota-db"), "failed create left a database");
        await quotaPage.evaluate(() => {
          const restore: unknown = Reflect.get(window, "__restorePut");
          if (typeof restore === "function") restore();
        });
        const created = expectCreated(
          await call(quotaPage, "create", { name: "quota-db" }),
        );
        assert.equal(created.info.name, "quota-db");
        expectNull(await call(quotaPage, "close", created.handle));
        await quotaPage.close();
      });

      await check("post-upgrade read failure cleans up and allows retry", async () => {
        const readFailPage = await openPage(
          activeContext,
          server.url,
          `(() => {
            const originalKeys = IDBObjectStore.prototype.getAllKeys;
            const originalAll = IDBObjectStore.prototype.getAll;
            Object.defineProperty(window, "__restoreReads", {
              value: () => {
                IDBObjectStore.prototype.getAllKeys = originalKeys;
                IDBObjectStore.prototype.getAll = originalAll;
              },
              configurable: true,
            });
            IDBObjectStore.prototype.getAllKeys = function(...args) {
              if (this.name === "records") {
                throw new DOMException("read failed", "UnknownError");
              }
              return originalKeys.apply(this, args);
            };
            IDBObjectStore.prototype.getAll = function(...args) {
              if (this.name === "records") {
                throw new DOMException("read failed", "UnknownError");
              }
              return originalAll.apply(this, args);
            };
          })();`,
        );
        expectError(
          await call(readFailPage, "create", { name: "read-failure" }),
          "corruption",
          "OfflineCorruptionError",
        );
        const names = parseStringArray(await call(readFailPage, "listDbs"));
        assert.ok(!names.includes("koidb:read-failure"), "failed create left a database");
        await readFailPage.evaluate(() => {
          const restore: unknown = Reflect.get(window, "__restoreReads");
          if (typeof restore === "function") restore();
        });
        const created = expectCreated(
          await call(readFailPage, "create", { name: "read-failure" }),
        );
        assert.equal(created.info.name, "read-failure");
        expectNull(await call(readFailPage, "close", created.handle));
        await readFailPage.close();
      });

      await check("failed open releases the lock for a same-name retry", async () => {
        const name = "open-failure";
        expectNull(
          await call(page, "seedMeta", {
            name,
            meta: fixtureMeta(name, ["orders"], { dbId: "" }),
          }),
        );
        expectError(
          await call(page, "open", { name }),
          "corruption",
          "OfflineCorruptionError",
        );
        expectError(
          await call(page, "open", { name }),
          "corruption",
          "OfflineCorruptionError",
        );
      });

      await check("exported error classes expose stable codes", async () => {
        const facts = parseFacts(await call(page, "errorClassFacts"));
        const expected: Record<string, string> = {
          OfflineCapabilityError: "capability",
          OfflinePermissionError: "permission",
          OfflineBusyError: "busy",
          OfflineNotFoundError: "not_found",
          OfflineAlreadyExistsError: "already_exists",
          OfflineFormatTooNewError: "format_too_new",
          OfflineCorruptionError: "corruption",
          OfflineQuotaError: "quota",
          OfflineConflictError: "conflict",
        };
        for (const [name, code] of Object.entries(expected)) {
          const fact = facts.find((entry) => entry.name === name);
          if (fact === undefined) throw new Error(`missing error class ${name}`);
          assert.equal(fact.code, code);
          assert.equal(fact.extendsBase, true);
          assert.equal(fact.isError, true);
        }
      });

      await check("browser SIGKILL preserves acknowledged batches and never exposes partial writes", async () => {
        const owner = await openPage(activeContext, server.url);
        const created = expectCreated(
          await call(owner, "create", {
            name: "kill-recovery",
            collections: ["orders", "stock"],
          }),
        );
        const contender = await openPage(activeContext, server.url);
        expectError(
          await call(contender, "open", { name: "kill-recovery" }),
          "busy",
          "OfflineBusyError",
        );

        const acknowledged = expectBatch(
          await callArgs(owner, "batch", [
            created.handle,
            [
              {
                kind: "insert",
                collection: "orders",
                record: { id: "o1", status: "open", amount: 1 },
              },
              {
                kind: "insert",
                collection: "stock",
                record: { id: "s1", quantity: 100 },
              },
            ],
          ]),
        );
        assert.equal(acknowledged.version, 1);

        killBrowserForProfile(profile);
        await Promise.race([
          activeContext.close().catch(() => {}),
          delay(5_000),
        ]);
        context = undefined;
        await delay(500);
        const recoveredContext = await launchWithRetry(profile, options.channel);
        context = recoveredContext;
        const recoveredPage = await openPage(recoveredContext, server.url);
        const reopened = expectCreated(
          await call(recoveredPage, "open", { name: "kill-recovery" }),
        );
        assert.equal(reopened.info.dbId, created.info.dbId);
        assert.equal(reopened.info.version, 1);
        assert.deepEqual(
          expectOk(await callArgs(recoveredPage, "read", [reopened.handle, "orders", "o1"])),
          { id: "o1", status: "open", amount: 1 },
        );
        assert.deepEqual(
          expectOk(await callArgs(recoveredPage, "read", [reopened.handle, "stock", "s1"])),
          { id: "s1", quantity: 100 },
        );
        const recoveredMeta = expectMeta(
          await call(recoveredPage, "readMeta", "kill-recovery"),
        );
        assert.equal(recoveredMeta.version, 1);
        assert.deepEqual(recoveredMeta.sequences, { orders: 1, stock: 1 });

        const blockedStart = callArgs(recoveredPage, "startBatchBlocking", [
          reopened.handle,
          [
            {
              kind: "insert",
              collection: "orders",
              record: { id: "o2", status: "open", amount: 2 },
            },
            {
              kind: "insert",
              collection: "stock",
              record: { id: "s2", quantity: 200 },
            },
          ],
        ]);
        await delay(100);
        killBrowserForProfile(profile);
        await blockedStart.catch(() => {});
        await Promise.race([
          recoveredContext.close().catch(() => {}),
          delay(5_000),
        ]);
        context = undefined;
        await delay(500);
        const finalContext = await launchWithRetry(profile, options.channel);
        context = finalContext;
        const finalPage = await openPage(finalContext, server.url);
        const finalDb = expectCreated(
          await call(finalPage, "open", { name: "kill-recovery" }),
        );
        const order2 = expectOk(
          await callArgs(finalPage, "read", [finalDb.handle, "orders", "o2"]),
        );
        const stock2 = expectOk(
          await callArgs(finalPage, "read", [finalDb.handle, "stock", "s2"]),
        );
        const present = order2 !== undefined && stock2 !== undefined;
        const absent = order2 === undefined && stock2 === undefined;
        assert.equal(present, false, "blocked batch committed before the kill");
        assert.ok(absent, "killed batch left a partial write");
        console.log("offline: killed-batch outcome=absent (blocked before commit)");
        assert.equal(finalDb.info.version, 1);
        const finalMeta = expectMeta(
          await call(finalPage, "readMeta", "kill-recovery"),
        );
        assert.equal(finalMeta.version, 1);
        assert.deepEqual(finalMeta.sequences, { orders: 1, stock: 1 });

        expectNull(
          await callArgs(finalPage, "installMidTransactionBlock", []),
        );
        let midBlocked = false;
        const midSignal = new Promise<void>((resolve) => {
          const listener = (message: ConsoleMessage): void => {
            if (message.text() === "__koidb_mid_transaction_blocked__") {
              midBlocked = true;
              finalPage.off("console", listener);
              resolve();
            }
          };
          finalPage.on("console", listener);
        });
        const midStart = callArgs(finalPage, "startBatch", [
          finalDb.handle,
          [
            {
              kind: "insert",
              collection: "orders",
              record: { id: "o2", status: "open", amount: 2 },
            },
            {
              kind: "insert",
              collection: "stock",
              record: { id: "s2", quantity: 200 },
            },
          ],
        ]);
        await Promise.race([midSignal, delay(3_000)]);
        assert.ok(midBlocked, "transaction did not block after a record put");
        killBrowserForProfile(profile);
        await midStart.catch(() => {});
        await Promise.race([
          finalContext.close().catch(() => {}),
          delay(5_000),
        ]);
        context = undefined;
        await delay(500);
        const midContext = await launchWithRetry(profile, options.channel);
        context = midContext;
        const midPage = await openPage(midContext, server.url);
        const midDb = expectCreated(
          await call(midPage, "open", { name: "kill-recovery" }),
        );
        assert.equal(midDb.info.version, 1);
        assert.equal(
          expectOk(await callArgs(midPage, "read", [midDb.handle, "orders", "o2"])),
          undefined,
        );
        assert.equal(
          expectOk(await callArgs(midPage, "read", [midDb.handle, "stock", "s2"])),
          undefined,
        );
        const midMeta = expectMeta(
          await call(midPage, "readMeta", "kill-recovery"),
        );
        assert.equal(midMeta.version, 1);
        assert.deepEqual(midMeta.sequences, { orders: 1, stock: 1 });
        console.log(
          "offline: mid-transaction-kill outcome=absent (blocked after record put)",
        );
        expectNull(await call(midPage, "close", midDb.handle));
        await midContext.close();
        context = undefined;
      });

      if (pageErrors.length > 0) {
        failures.push(`page errors:\n${pageErrors.join("\n")}`);
      }
      if (failures.length > 0) {
        throw new Error(`offline checks failed:\n${failures.join("\n")}`);
      }
      console.log(`offline: ${checks} checks passed in ${options.label} ${browser}`);
    } finally {
      await server.close();
    }
  } finally {
    await context?.close().catch(() => {});
    await rm(output, { recursive: true, force: true });
    await rm(profile, { recursive: true, force: true });
  }
}

await main();
