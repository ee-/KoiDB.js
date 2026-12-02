import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { chromium, type BrowserContext, type Page } from "playwright";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "../support/static-server.js";
import { isRecord } from "../support/is-record.js";
import type { OfflineSupport } from "../../src/offline/index.js";
import type {
  OfflineErrorClassFact,
  OfflineInfo,
} from "./offline-harness.js";

type Channel = "chromium" | "chrome";

interface CreatedHandle {
  readonly handle: number;
  readonly info: OfflineInfo;
}

const root = fileURLToPath(new URL("../..", import.meta.url));

function parseChannel(args: readonly string[]): Channel {
  let channel: Channel = "chromium";
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--channel") {
      const value = args[index + 1];
      if (value === undefined) throw new Error("--channel requires a value");
      channel = parseChannelName(value);
      index += 1;
    } else if (argument.startsWith("--channel=")) {
      channel = parseChannelName(argument.slice("--channel=".length));
    }
  }
  return channel;
}

function parseChannelName(value: string): Channel {
  if (value === "chromium" || value === "chrome") return value;
  throw new Error(`Unknown channel "${value}"; expected chromium or chrome`);
}

function isMissingBrowser(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /is not found|Executable doesn't exist|not installed/i.test(message);
}

async function buildHarness(output: string): Promise<void> {
  const harness = join(root, "scripts/browser/offline-harness.ts");
  const offlineEntry = join(root, "dist/offline/index.js");
  const entry = [
    `import * as api from ${JSON.stringify(offlineEntry)};`,
    `import { install } from ${JSON.stringify(harness)};`,
    "install(api, window);",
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

function expectError(
  result: unknown,
  code: string,
  className: string,
): void {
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

function parseSupport(value: unknown): OfflineSupport {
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

const pageErrors: string[] = [];
const failures: string[] = [];
let checks = 0;

async function check(name: string, run: () => Promise<void>): Promise<void> {
  checks += 1;
  try {
    await run();
  } catch (error) {
    failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function main(): Promise<void> {
  const channel = parseChannel(process.argv.slice(2));
  const label = channel === "chrome" ? "Chrome Stable" : "Chromium";
  const output = await mkdtemp(join(tmpdir(), "koidb-offline-"));
  const profile = await mkdtemp(join(tmpdir(), "koidb-profile-"));
  let context: BrowserContext | undefined;

  try {
    await buildHarness(output);
    const server = await startStaticServer(output);
    try {
      try {
        context = await launchContext(profile, channel);
      } catch (error) {
        if (channel === "chrome" && isMissingBrowser(error)) {
          console.log(
            "offline-chrome: Chrome Stable is not installed; skipped real Chrome evidence (Chromium suite only).",
          );
          return;
        }
        throw error;
      }

      const freshPage = await openPage(context, server.url);
      const browser = await browserProduct(context, freshPage);
      const freshSupport = parseSupport(await call(freshPage, "probe"));
      await context.close();
      context = undefined;

      await seedSiteEngagement(profile, new URL(server.url).origin);

      const activeContext = await launchContext(profile, channel);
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

      console.log(`offline: ${label} ${browser}`);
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
        "offline: persist-denial and missing-locks checks are simulated with addInitScript",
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
        assert.equal(typeof meta.createdAt, "string");

        expectNull(await call(page, "close", created.handle));

        const opened = expectCreated(await call(page, "open", { name: "main" }));
        assert.equal(opened.info.dbId, mainDbId);
        assert.equal(opened.info.formatVersion, 1);
        assert.deepEqual(opened.info.collections, ["orders", "inventory"]);
        assert.equal(opened.info.version, 0);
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
      });

      await check("open rejects a newer format", async () => {
        expectNull(
          await call(page, "seedMeta", {
            name: "future",
            meta: {
              formatVersion: 99,
              dbId: "future-db",
              name: "future",
              collections: [],
              version: 0,
              createdAt: new Date().toISOString(),
            },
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

      await check("open reports missing metadata as not found", async () => {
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

        let opened: CreatedHandle | undefined;
        const deadline = Date.now() + 3_000;
        while (Date.now() < deadline) {
          const result = await call(contender, "open", { name: "takeover" });
          if (isRecord(result) && result.ok === true) {
            opened = expectCreated(result);
            break;
          }
          expectError(result, "busy", "OfflineBusyError");
          await delay(50);
        }
        if (opened === undefined) {
          throw new Error("takeover did not succeed after the owner page closed");
        }
        assert.equal(opened.info.dbId, created.info.dbId);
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

      if (pageErrors.length > 0) {
        failures.push(`page errors:\n${pageErrors.join("\n")}`);
      }
      if (failures.length > 0) {
        throw new Error(`offline checks failed:\n${failures.join("\n")}`);
      }
      console.log(`offline: ${checks} checks passed in ${label} ${browser}`);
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
