import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { arch, cpus, platform, release, tmpdir, totalmem, version as osVersion } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { type BrowserContext, type Page } from "playwright";
import { isRecord } from "../support/is-record.js";
import {
  browserProduct,
  killBrowserForProfile,
  launchContext,
  launchSeededProfile,
  launchWithRetry,
  seedProfile,
  type PersistentChannel,
} from "../support/persistent-profile.js";
import { startStaticServer, type StaticServer } from "../support/static-server.js";

const root = fileURLToPath(new URL("../..", import.meta.url));

type StepStatus = "passed" | "failed" | "pending";
type Row = Record<string, string | number | boolean | null>;

interface ErrorFact {
  readonly name: string;
  readonly code: string;
  readonly message: string;
}

interface Snapshot {
  readonly ready: boolean;
  readonly support: {
    readonly indexedDB: boolean;
    readonly locks: boolean;
    readonly persistApi: boolean;
    readonly persisted: boolean | null;
    readonly strictDurability: boolean;
  } | null;
  readonly persisted: boolean | null;
  readonly online: boolean;
  readonly connection: {
    readonly state: string;
    readonly name: string;
    readonly error: ErrorFact | null;
  };
  readonly db:
    | null
    | {
        readonly name: string;
        readonly dbId: string;
        readonly formatVersion: number;
        readonly version: number;
        readonly collections: string[];
        readonly error?: ErrorFact;
      };
  readonly pending: unknown[];
  readonly saving: boolean;
  readonly lastSave:
    | null
    | {
        readonly state: string;
        readonly version: number | null;
        readonly startedAt: string;
        readonly promiseResolvedAt: string | null;
        readonly savedShownAt: string | null;
        readonly error: ErrorFact | null;
        readonly edits: unknown[];
      };
  readonly lastExport:
    | null
    | {
        readonly version: number;
        readonly exportedAt: string;
        readonly bytes: number;
        readonly checksum: string;
        readonly records: number;
        readonly at: string;
      };
  readonly lastRestore:
    | null
    | {
        readonly name: string;
        readonly dbId: string;
        readonly version: number;
        readonly at: string;
      };
  readonly acknowledged: Array<{
    readonly version: number;
    readonly promiseResolvedAt: string;
    readonly savedShownAt: string;
    readonly edits: unknown[];
  }>;
  readonly subscription: {
    readonly orders: {
      readonly deliveries: number;
      readonly lastVersion: number | null;
      readonly rows: Row[];
      readonly error: ErrorFact | null;
    };
    readonly inventory: {
      readonly deliveries: number;
      readonly lastVersion: number | null;
      readonly rows: Row[];
      readonly error: ErrorFact | null;
    };
  };
}

interface StepResult {
  readonly id: string;
  readonly title: string;
  readonly status: StepStatus;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly facts?: unknown;
  readonly error?: string;
  readonly pendingReason?: string;
}

interface Acknowledgement {
  readonly label: string;
  readonly at: string;
  readonly dbId: string;
  readonly version: number;
  readonly orders: Row[];
  readonly inventory: Row[];
  readonly subscription: { readonly orders: number; readonly inventory: number };
}

interface PackFacts {
  readonly name: string;
  readonly version: string;
  readonly filename: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly bundleInputs: string[];
}

interface BackupFacts {
  readonly file: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly version: number;
  readonly dbId: string;
  readonly records: number;
  readonly exportedAt: string;
}

interface Options {
  readonly channel: PersistentChannel;
  readonly out: string;
  readonly keepProfiles: boolean;
  readonly upgradeProfile: string | undefined;
  readonly upgradeBackup: string | undefined;
  readonly upgradeDb: string | undefined;
  readonly upgradeExpect: string | undefined;
}

function optionValue(args: readonly string[], index: number, name: string): string {
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${name} requires a value`);
  }
  return value;
}

function parseChannel(value: string): PersistentChannel {
  if (value === "chromium" || value === "chrome") return value;
  throw new Error(`Unknown channel "${value}"; expected chromium or chrome`);
}

function parseOptions(args: readonly string[]): Options {
  let channel: PersistentChannel = "chrome";
  let out: string | undefined;
  let keepProfiles = false;
  let upgradeProfile: string | undefined;
  let upgradeBackup: string | undefined;
  let upgradeDb: string | undefined;
  let upgradeExpect: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    if (argument === "--channel") {
      channel = parseChannel(optionValue(args, index, "--channel"));
      index += 1;
    } else if (argument.startsWith("--channel=")) {
      channel = parseChannel(argument.slice("--channel=".length));
    } else if (argument === "--out") {
      out = optionValue(args, index, "--out");
      index += 1;
    } else if (argument.startsWith("--out=")) {
      out = argument.slice("--out=".length);
    } else if (argument === "--keep-profiles") {
      keepProfiles = true;
    } else if (argument === "--upgrade-profile") {
      upgradeProfile = optionValue(args, index, "--upgrade-profile");
      index += 1;
    } else if (argument.startsWith("--upgrade-profile=")) {
      upgradeProfile = argument.slice("--upgrade-profile=".length);
    } else if (argument === "--upgrade-backup") {
      upgradeBackup = optionValue(args, index, "--upgrade-backup");
      index += 1;
    } else if (argument.startsWith("--upgrade-backup=")) {
      upgradeBackup = argument.slice("--upgrade-backup=".length);
    } else if (argument === "--upgrade-db") {
      upgradeDb = optionValue(args, index, "--upgrade-db");
      index += 1;
    } else if (argument.startsWith("--upgrade-db=")) {
      upgradeDb = argument.slice("--upgrade-db=".length);
    } else if (argument === "--upgrade-expect") {
      upgradeExpect = optionValue(args, index, "--upgrade-expect");
      index += 1;
    } else if (argument.startsWith("--upgrade-expect=")) {
      upgradeExpect = argument.slice("--upgrade-expect=".length);
    } else {
      throw new Error(`Unknown rehearsal option "${argument}"`);
    }
  }

  if (upgradeProfile !== undefined && upgradeBackup !== undefined) {
    throw new Error("Use only one of --upgrade-profile or --upgrade-backup");
  }
  if ((upgradeProfile !== undefined || upgradeBackup !== undefined) && upgradeExpect === undefined) {
    throw new Error(
      "--upgrade-profile/--upgrade-backup require --upgrade-expect with the old-version facts to verify",
    );
  }
  if (upgradeProfile !== undefined && upgradeDb === undefined) {
    throw new Error("--upgrade-profile requires --upgrade-db with the existing database name");
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return {
    channel,
    out: resolve(out ?? join(root, "test-results/rehearsal", stamp)),
    keepProfiles,
    upgradeProfile,
    upgradeBackup,
    upgradeDb,
    upgradeExpect,
  };
}

function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function nowIso(): string {
  return new Date().toISOString();
}

function expectSnapshot(value: unknown): Snapshot {
  if (!isRecord(value)) throw new Error("Rehearsal snapshot is not an object");
  if (value.ready !== true) throw new Error("Rehearsal app did not report ready");
  if (!isRecord(value.connection)) throw new Error("Rehearsal snapshot has no connection");
  if (!isRecord(value.subscription)) throw new Error("Rehearsal snapshot has no subscription");
  for (const name of ["orders", "inventory"] as const) {
    const entry = value.subscription[name];
    if (!isRecord(entry) || !Array.isArray(entry.rows)) {
      throw new Error(`Rehearsal snapshot has no ${name} subscription rows`);
    }
  }
  if (value.db !== null && !isRecord(value.db)) {
    throw new Error("Rehearsal snapshot has a malformed database");
  }
  if (!Array.isArray(value.acknowledged)) {
    throw new Error("Rehearsal snapshot has no acknowledged log");
  }
  return value as unknown as Snapshot;
}

async function snapshot(page: Page): Promise<Snapshot> {
  const value: unknown = await page.evaluate(() => {
    const api = Reflect.get(window, "__rehearsal") as
      | { snapshot: () => Promise<unknown> }
      | undefined;
    if (api === undefined) throw new Error("Rehearsal app is not installed");
    return api.snapshot();
  });
  return expectSnapshot(value);
}

async function openApp(context: BrowserContext, url: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(
    () => {
      const api = Reflect.get(window, "__rehearsal") as { ready?: boolean } | undefined;
      return api !== undefined && api.ready === true;
    },
    undefined,
    { timeout: 20_000 },
  );
  return page;
}

async function waitForState(
  page: Page,
  selector: string,
  state: string,
  timeout = 15_000,
): Promise<void> {
  await page.waitForSelector(`${selector}[data-state="${state}"]`, { timeout });
}

async function textOf(page: Page, selector: string): Promise<string> {
  return (await page.locator(selector).textContent()) ?? "";
}

async function fill(page: Page, selector: string, value: string): Promise<void> {
  await page.locator(selector).fill(value);
}

async function click(page: Page, selector: string): Promise<void> {
  await page.locator(selector).click();
}

function orderKey(record: Row): string {
  return String(record.id);
}

function sortOrders(rows: readonly Row[]): Row[] {
  return [...rows].sort((left, right) => {
    const leftAmount = Number(left.amount);
    const rightAmount = Number(right.amount);
    if (leftAmount !== rightAmount) return rightAmount - leftAmount;
    const leftId = orderKey(left);
    const rightId = orderKey(right);
    return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
  });
}

function sortInventory(rows: readonly Row[]): Row[] {
  return [...rows].sort((left, right) => {
    const leftId = String(left.id);
    const rightId = String(right.id);
    return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
  });
}

function normalizeOrders(rows: readonly Row[]): Row[] {
  return sortOrders(rows).map((row) => ({
    id: row.id,
    status: row.status,
    amount: row.amount,
    note: row.note,
  }));
}

function normalizeInventory(rows: readonly Row[]): Row[] {
  return sortInventory(rows).map((row) => ({
    id: row.id,
    quantity: row.quantity,
  }));
}

async function readDomOrders(page: Page): Promise<Row[]> {
  const rows = await page.$$eval("#orders-body tr", (elements) =>
    elements.map((element) => {
      const cells = Array.from(element.querySelectorAll("td")).map(
        (cell) => cell.textContent ?? "",
      );
      return {
        id: cells[0] ?? "",
        status: cells[1] ?? "",
        amount: Number(cells[2]),
        note: cells[3] ?? "",
      };
    }),
  );
  return rows;
}

async function readDomInventory(page: Page): Promise<Row[]> {
  const rows = await page.$$eval("#inventory-body tr", (elements) =>
    elements.map((element) => {
      const cells = Array.from(element.querySelectorAll("td")).map(
        (cell) => cell.textContent ?? "",
      );
      return { id: cells[0] ?? "", quantity: Number(cells[1]) };
    }),
  );
  return rows;
}

async function verifyRenderedState(page: Page, snap: Snapshot): Promise<void> {
  if (snap.db === null) throw new Error("verifyRenderedState requires an open database");
  const domOrders = await readDomOrders(page);
  const expectedOrders = normalizeOrders(snap.subscription.orders.rows).map((row) => ({
    ...row,
    note: row.note === null ? "" : String(row.note),
  }));
  assert.deepEqual(domOrders, expectedOrders, "orders table does not match the subscription");

  const domInventory = await readDomInventory(page);
  const expectedInventory = normalizeInventory(snap.subscription.inventory.rows);
  assert.deepEqual(
    domInventory,
    expectedInventory.map((row) => ({ id: String(row.id), quantity: Number(row.quantity) })),
    "inventory table does not match the subscription",
  );

}

async function stageOrder(
  page: Page,
  order: { readonly id: string; readonly status: string; readonly amount: number; readonly note: string | null },
): Promise<void> {
  await fill(page, "#order-id", order.id);
  await page.locator("#order-status").selectOption(order.status);
  await fill(page, "#order-amount", String(order.amount));
  await fill(page, "#order-note", order.note ?? "");
  await click(page, "#stage-order");
}

async function stageInventory(
  page: Page,
  item: { readonly id: string; readonly quantity: number },
): Promise<void> {
  await fill(page, "#inventory-id", item.id);
  await fill(page, "#inventory-quantity", String(item.quantity));
  await click(page, "#stage-inventory");
}

async function saveAndVerify(
  page: Page,
  expectedVersion: number,
  expectedOrders: readonly Row[],
  expectedInventory: readonly Row[],
): Promise<Snapshot> {
  await click(page, "#save");
  await waitForState(page, "#save-status", "saved");
  const status = await textOf(page, "#save-status");
  assert.equal(status, `Saved at version ${expectedVersion}.`, "save status text");
  const snap = await snapshot(page);
  assert.equal(snap.lastSave?.state, "saved");
  assert.equal(snap.lastSave?.version, expectedVersion);
  assert.ok(snap.lastSave?.promiseResolvedAt !== null);
  assert.ok(snap.lastSave?.savedShownAt !== null);
  assert.ok(
    Date.parse(snap.lastSave.savedShownAt) >= Date.parse(snap.lastSave.promiseResolvedAt),
    "the saved label was shown before the batch promise resolved",
  );
  assert.equal(snap.db?.version, expectedVersion);
  assert.deepEqual(normalizeOrders(snap.subscription.orders.rows), normalizeOrders(expectedOrders));
  assert.deepEqual(
    normalizeInventory(snap.subscription.inventory.rows),
    normalizeInventory(expectedInventory),
  );
  await verifyRenderedState(page, snap);
  return snap;
}

function recordAcknowledgement(label: string, snap: Snapshot): Acknowledgement {
  if (snap.db === null) throw new Error(`No database at acknowledgement ${label}`);
  if (snap.connection.error !== null) {
    throw new Error(`Acknowledgement ${label} has connection error ${snap.connection.error.code}`);
  }
  return {
    label,
    at: nowIso(),
    dbId: snap.db.dbId,
    version: snap.db.version,
    orders: normalizeOrders(snap.subscription.orders.rows),
    inventory: normalizeInventory(snap.subscription.inventory.rows),
    subscription: {
      orders: snap.subscription.orders.deliveries,
      inventory: snap.subscription.inventory.deliveries,
    },
  };
}

function assertAcknowledged(label: string, expected: Acknowledgement, actual: Snapshot): void {
  if (actual.db === null) throw new Error(`${label}: no database open`);
  assert.equal(actual.db.dbId, expected.dbId, `${label}: dbId changed`);
  assert.equal(actual.db.version, expected.version, `${label}: version changed`);
  assert.deepEqual(normalizeOrders(actual.subscription.orders.rows), expected.orders, `${label}: orders changed`);
  assert.deepEqual(
    normalizeInventory(actual.subscription.inventory.rows),
    expected.inventory,
    `${label}: inventory changed`,
  );
  assert.equal(actual.subscription.orders.deliveries, 1, `${label}: subscription did not rebuild from committed state`);
  assert.equal(actual.subscription.inventory.deliveries, 1, `${label}: inventory subscription did not rebuild`);
  assert.ok(
    actual.connection.state === "open" || actual.connection.state === "restored",
    `${label}: connection is not open (${actual.connection.state})`,
  );
  assert.equal(actual.persisted, true, `${label}: persistent storage is not protected`);
}

interface BackupRecordView {
  readonly collection: string;
  readonly sequence: number;
  readonly id: string | number;
  readonly value: Row;
}

interface BackupView {
  readonly format: string;
  readonly formatVersion: number;
  readonly exportedAt: string;
  readonly database: {
    readonly dbId: string;
    readonly name: string;
    readonly collections: string[];
    readonly sequences: Record<string, number>;
    readonly version: number;
    readonly createdAt: string;
  };
  readonly records: BackupRecordView[];
  readonly checksum: { readonly algorithm: string; readonly value: string };
}

function expectBackup(value: unknown): BackupView {
  if (!isRecord(value)) throw new Error("Backup is not an object");
  if (value.format !== "koidb-backup" || value.formatVersion !== 1) {
    throw new Error("Backup has an unexpected format or version");
  }
  if (!isRecord(value.database) || !Array.isArray(value.records) || !isRecord(value.checksum)) {
    throw new Error("Backup is missing database, records, or checksum");
  }
  if (
    typeof value.database.dbId !== "string" ||
    typeof value.database.name !== "string" ||
    !Array.isArray(value.database.collections) ||
    typeof value.database.version !== "number" ||
    typeof value.database.createdAt !== "string"
  ) {
    throw new Error("Backup database metadata is malformed");
  }
  if (
    value.checksum.algorithm !== "SHA-256" ||
    typeof value.checksum.value !== "string" ||
    !/^[0-9a-f]{64}$/.test(value.checksum.value)
  ) {
    throw new Error("Backup checksum is malformed");
  }
  for (const record of value.records) {
    if (
      !isRecord(record) ||
      typeof record.collection !== "string" ||
      typeof record.sequence !== "number" ||
      (typeof record.id !== "string" && typeof record.id !== "number") ||
      !isRecord(record.value)
    ) {
      throw new Error("Backup record is malformed");
    }
  }
  return value as unknown as BackupView;
}

function backupRows(backup: BackupView): { orders: Row[]; inventory: Row[] } {
  const orders: Row[] = [];
  const inventory: Row[] = [];
  for (const record of backup.records) {
    if (record.collection === "orders") orders.push(record.value);
    else if (record.collection === "inventory") inventory.push(record.value);
    else throw new Error(`Unexpected backup collection ${record.collection}`);
  }
  return { orders: normalizeOrders(orders), inventory: normalizeInventory(inventory) };
}

async function verifyBackupFile(
  path: string,
  expected: Acknowledgement,
): Promise<BackupFacts> {
  const text = await readFile(path, "utf8");
  const backup = expectBackup(JSON.parse(text) as unknown);
  assert.equal(backup.database.dbId, expected.dbId, "backup dbId");
  assert.equal(backup.database.version, expected.version, "backup version");
  assert.deepEqual(backup.database.collections, ["orders", "inventory"], "backup collections");
  const rows = backupRows(backup);
  assert.deepEqual(rows.orders, expected.orders, "backup orders");
  assert.deepEqual(rows.inventory, expected.inventory, "backup inventory");
  assert.equal(
    backup.records.length,
    expected.orders.length + expected.inventory.length,
    "backup record count",
  );
  return {
    file: path,
    sha256: sha256(text),
    bytes: Buffer.byteLength(text, "utf8"),
    version: backup.database.version,
    dbId: backup.database.dbId,
    records: backup.records.length,
    exportedAt: backup.exportedAt,
  };
}

function summaryResult(steps: readonly StepResult[]): "passed" | "failed" | "pending-upgrade" {
  if (steps.some((step) => step.status === "failed")) return "failed";
  if (steps.some((step) => step.status === "pending")) return "pending-upgrade";
  return "passed";
}

function renderMarkdown(summary: {
  readonly generatedAt: string;
  readonly result: string;
  readonly commit: { readonly sha: string; readonly dirty: boolean };
  readonly package: PackFacts;
  readonly environment: {
    readonly browser: string;
    readonly channel: string;
    readonly node: string;
    readonly os: string;
    readonly arch: string;
  };
  readonly steps: readonly StepResult[];
  readonly acknowledgement: Acknowledgement | null;
  readonly backups: readonly BackupFacts[];
  readonly screenshots: readonly string[];
  readonly upgrade: unknown;
  readonly pending: readonly string[];
}): string {
  const stepRows = summary.steps
    .map(
      (step) =>
        `| ${step.id} | ${step.status} | ${step.durationMs} ms | ${step.error ?? step.pendingReason ?? ""} |`,
    )
    .join("\n");
  const ack = summary.acknowledgement;
  const backupRows = summary.backups
    .map(
      (backup) =>
        `| ${basename(backup.file)} | v${backup.version} | ${backup.records} | ${backup.sha256} |`,
    )
    .join("\n");
  const screenshotRows = summary.screenshots.map((file) => `- [${basename(file)}](${file})`).join("\n");
  return `# KoiDB.js offline rehearsal

- Generated: ${summary.generatedAt}
- Last observed result: **${summary.result}**
- Commit: \`${summary.commit.sha}\`${summary.commit.dirty ? " (worktree dirty)" : ""}
- Package: ${summary.package.name}@${summary.package.version}, \`${summary.package.filename}\`, SHA-256 \`${summary.package.sha256}\`
- Browser: ${summary.environment.browser} (${summary.environment.channel})
- Host: ${summary.environment.os} ${summary.environment.arch}; Node ${summary.environment.node}

## Steps

| Step | Result | Duration | Detail |
| --- | --- | ---: | --- |
${stepRows}

## Acknowledged state

${ack === null ? "No acknowledged state recorded." : `- Database id: \`${ack.dbId}\`
- Version: ${ack.version}
- Orders: ${ack.orders.length} (${ack.orders.map((row) => String(row.id)).join(", ")})
- Inventory: ${ack.inventory.length} (${ack.inventory.map((row) => String(row.id)).join(", ")})
- Subscription deliveries at acknowledgement: orders ${ack.subscription.orders}, inventory ${ack.subscription.inventory}`}

## Backups

| File | Version | Records | SHA-256 |
| --- | ---: | ---: | --- |
${backupRows || "| — | — | — | — |"}

## Screenshots

${screenshotRows || "No screenshots."}

## Upgrade slot

${JSON.stringify(summary.upgrade, null, 2)}

${summary.pending.length === 0 ? "" : `## Pending\n\n${summary.pending.map((item) => `- ${item}`).join("\n")}\n`}`;
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const out = options.out;
  await mkdir(join(out, "screenshots"), { recursive: true });
  await mkdir(join(out, "backups"), { recursive: true });
  const workspace = await mkdtemp(join(tmpdir(), "koidb-rehearsal-"));

  const steps: StepResult[] = [];
  const screenshots: string[] = [];
  const backups: BackupFacts[] = [];
  const acknowledgements: Acknowledgement[] = [];
  const pageErrors: string[] = [];
  let server: StaticServer | undefined;
  let ownerContext: BrowserContext | undefined;
  let restoreContext: BrowserContext | undefined;
  let upgradeContext: BrowserContext | undefined;
  let ownerProfile: string | undefined;
  let secondPage: Page | undefined;
  let restoreProfile: string | undefined;
  let restorePage: Page | undefined;
  let packageFacts: PackFacts | undefined;
  let lastAcknowledgement: Acknowledgement | null = null;
  let upgradeFacts: unknown = {
    status: "pending",
    issue: "#16",
    reason:
      "The old-candidate upgrade fixture is not available yet. Pass --upgrade-profile with --upgrade-db, or --upgrade-backup, plus --upgrade-expect after #16 lands.",
  };
  let failure: Error | null = null;

  const runStep = async <T>(
    id: string,
    title: string,
    fn: () => Promise<T> | T,
  ): Promise<T> => {
    const startedAt = nowIso();
    const start = Date.now();
    try {
      const facts = await fn();
      steps.push({
        id,
        title,
        status: "passed",
        startedAt,
        durationMs: Date.now() - start,
        facts,
      });
      console.log(`rehearsal: ${id} passed`);
      return facts;
    } catch (error) {
      steps.push({
        id,
        title,
        status: "failed",
        startedAt,
        durationMs: Date.now() - start,
        error: messageOf(error),
      });
      console.error(`rehearsal: ${id} failed: ${messageOf(error)}`);
      throw error;
    }
  };

  const screenshot = async (page: Page, name: string): Promise<void> => {
    const path = join(out, "screenshots", name);
    await page.screenshot({ path, fullPage: true });
    screenshots.push(relative(out, path));
  };

  const download = async (
    page: Page,
    selector: string,
    filename: string,
  ): Promise<string> => {
    const path = join(out, "backups", filename);
    const pending = page.waitForEvent("download");
    await click(page, selector);
    const event = await pending;
    await event.saveAs(path);
    return path;
  };

  try {
    packageFacts = await runStep(
      "pack-and-build",
      "Pack the release tarball, install it, and build the app from the installed entries",
      async () => {
        const packDirectory = join(workspace, "pack");
        const consumer = join(workspace, "consumer");
        const serve = join(workspace, "serve");
        await mkdir(packDirectory, { recursive: true });
        await mkdir(consumer, { recursive: true });
        await mkdir(serve, { recursive: true });
        await writeFile(
          join(consumer, "package.json"),
          JSON.stringify(
            { name: "koidb-rehearsal-consumer", private: true, version: "0.0.0", type: "module" },
            null,
            2,
          ),
        );
        const packOutput = execFileSync(
          "npm",
          ["pack", "--json", "--pack-destination", packDirectory],
          { cwd: root, encoding: "utf8" },
        );
        const packed = JSON.parse(packOutput) as Array<{
          filename: string;
          files: Array<{ path: string }>;
        }>;
        const manifest = packed[0];
        if (manifest === undefined) throw new Error("npm pack produced no artifact");
        const packedPaths = new Set(manifest.files.map((file) => file.path));
        for (const required of [
          "package.json",
          "dist/index.js",
          "dist/index.d.ts",
          "dist/offline/index.js",
          "dist/offline/index.d.ts",
          "LICENSE",
          "README.md",
          "CHANGELOG.md",
          "MIGRATION.md",
          "SECURITY.md",
        ]) {
          if (!packedPaths.has(required)) {
            throw new Error(`Tarball is missing ${required}`);
          }
        }
        const tarball = join(packDirectory, manifest.filename);
        const tarballBytes = await readFile(tarball);
        const manifestJson = JSON.parse(
          await readFile(join(root, "package.json"), "utf8"),
        ) as { name: string; version: string };
        execFileSync("npm", ["install", "--no-audit", "--no-fund", tarball], {
          cwd: consumer,
          encoding: "utf8",
          stdio: "pipe",
        });
        for (const file of ["app.js", "index.html", "styles.css"]) {
          await copyFile(join(root, "rehearsal", file), join(consumer, file));
        }
        const result = await build({
          entryPoints: [join(consumer, "app.js")],
          absWorkingDir: consumer,
          bundle: true,
          format: "esm",
          platform: "browser",
          target: ["es2022"],
          outfile: join(serve, "bundle.js"),
          metafile: true,
          logLevel: "silent",
        });
        const inputs = Object.keys(result.metafile?.inputs ?? {});
        if (!inputs.some((input) => input.includes("node_modules/koidb/dist/offline/index.js"))) {
          throw new Error("The app bundle did not resolve koidb/offline from the installed tarball");
        }
        if (!inputs.some((input) => input.includes("node_modules/koidb/dist/"))) {
          throw new Error("The app bundle has no packed koidb entry");
        }
        if (inputs.some((input) => input.includes("/src/"))) {
          throw new Error("The app bundle resolved source files instead of the packed dist");
        }
        await copyFile(join(consumer, "index.html"), join(serve, "index.html"));
        await copyFile(join(consumer, "styles.css"), join(serve, "styles.css"));
        return {
          name: manifestJson.name,
          version: manifestJson.version,
          filename: manifest.filename,
          sha256: sha256(tarballBytes),
          bytes: tarballBytes.byteLength,
          bundleInputs: inputs.filter((input) => input.includes("koidb")),
        };
      },
    );

    server = await startStaticServer(join(workspace, "serve"));
    const appUrl = server.url;
    const origin = new URL(appUrl).origin;

    await runStep("owner-profile", "Launch a seeded persistent owner profile", async () => {
      ownerProfile = join(workspace, "profiles", "owner");
      await mkdir(ownerProfile, { recursive: true });
      await seedProfile(ownerProfile, options.channel, origin, { width: 1200, height: 900 });
      ownerContext = await launchContext(ownerProfile, options.channel, { width: 1200, height: 900 });
      return { profile: relative(workspace, ownerProfile) };
    });

    let page = await openApp(ownerContext!, appUrl);
    page.on("pageerror", (error) => pageErrors.push(String(error)));

    await runStep(
      "support",
      "Verify IndexedDB, Web Locks, Persistence API, and strict durability",
      async () => {
        const snap = await snapshot(page);
        assert.ok(snap.support !== null, "support probe missing");
        assert.equal(snap.support.indexedDB, true);
        assert.equal(snap.support.locks, true);
        assert.equal(snap.support.persistApi, true);
        assert.equal(snap.support.strictDurability, true);
        const product = await browserProduct(ownerContext!, page);
        return { support: snap.support, product };
      },
    );

    await runStep("create", "Create the offline database once", async () => {
      await fill(page, "#db-name", "rehearsal-orders");
      await click(page, "#create");
      await waitForState(page, "#connection-status", "created");
      const snap = await snapshot(page);
      assert.ok(snap.db !== null, "create did not attach a database");
      assert.equal(snap.db.name, "rehearsal-orders");
      assert.equal(snap.db.formatVersion, 1);
      assert.equal(snap.db.version, 0);
      assert.deepEqual(snap.db.collections, ["orders", "inventory"]);
      assert.equal(snap.persisted, true, "persistent storage was not granted");
      await verifyRenderedState(page, snap);
      await screenshot(page, "01-created.png");
      return { dbId: snap.db.dbId, version: snap.db.version, support: snap.support };
    });

    const firstOrders: Row[] = [
      { id: "o-1001", status: "open", amount: 420, note: "Packaging tape" },
      { id: "o-1002", status: "paid", amount: 180, note: "Shipping labels" },
      { id: "o-1003", status: "open", amount: 260, note: "Boxes" },
      { id: "o-1004", status: "backorder", amount: 95, note: "Bubble wrap" },
    ];
    const firstInventory: Row[] = [
      { id: "tape", quantity: 24 },
      { id: "labels", quantity: 50 },
      { id: "boxes", quantity: 12 },
    ];

    await runStep("save-1", "Stage orders and inventory, then save one atomic batch", async () => {
      for (const order of firstOrders) {
        await stageOrder(page, {
          id: String(order.id),
          status: String(order.status),
          amount: Number(order.amount),
          note: order.note === null ? null : String(order.note),
        });
      }
      for (const item of firstInventory) {
        await stageInventory(page, {
          id: String(item.id),
          quantity: Number(item.quantity),
        });
      }
      const snap = await saveAndVerify(page, 1, firstOrders, firstInventory);
      const ack = recordAcknowledgement("save-1", snap);
      acknowledgements.push(ack);
      return { version: snap.db?.version, deliveries: snap.subscription.orders.deliveries };
    });
    lastAcknowledgement = acknowledgements[acknowledgements.length - 1]!;

    const secondOrders: Row[] = [
      { id: "o-1001", status: "open", amount: 430, note: "Packaging tape" },
      { id: "o-1002", status: "paid", amount: 180, note: "Shipping labels" },
      { id: "o-1003", status: "paid", amount: 265, note: "Boxes" },
      { id: "o-1004", status: "backorder", amount: 95, note: "Bubble wrap" },
    ];
    const secondInventory: Row[] = [
      { id: "tape", quantity: 20 },
      { id: "labels", quantity: 45 },
      { id: "boxes", quantity: 12 },
    ];
    await runStep("save-2", "Edit existing orders and inventory, then save", async () => {
      await page.locator('#orders-body tr[data-id="o-1001"] button[data-action="edit-order"]').click();
      await fill(page, "#order-amount", "430");
      await click(page, "#stage-order");
      await stageOrder(page, {
        id: "o-1003",
        status: "paid",
        amount: 265,
        note: "Boxes",
      });
      await page.locator('#inventory-body tr[data-id="tape"] button[data-action="edit-inventory"]').click();
      await fill(page, "#inventory-quantity", "20");
      await click(page, "#stage-inventory");
      await stageInventory(page, { id: "labels", quantity: 45 });
      const snap = await saveAndVerify(page, 2, secondOrders, secondInventory);
      acknowledgements.push(recordAcknowledgement("save-2", snap));
      return { version: snap.db?.version };
    });
    lastAcknowledgement = acknowledgements[acknowledgements.length - 1]!;

    const thirdOrders: Row[] = [
      ...secondOrders,
      { id: "o-1005", status: "open", amount: 310, note: "Stretch film" },
    ];
    const thirdInventory: Row[] = [
      { id: "tape", quantity: 20 },
      { id: "labels", quantity: 45 },
      { id: "boxes", quantity: 10 },
    ];
    await runStep("offline-save", "Edit while offline and show saved only after the batch resolves", async () => {
      await ownerContext!.setOffline(true);
      await page.waitForFunction(() => navigator.onLine === false);
      await waitForState(page, "#network-status", "offline");
      await stageOrder(page, {
        id: "o-1005",
        status: "open",
        amount: 310,
        note: "Stretch film",
      });
      await page.locator('#inventory-body tr[data-id="boxes"] button[data-action="edit-inventory"]').click();
      await fill(page, "#inventory-quantity", "10");
      await click(page, "#stage-inventory");
      const snap = await saveAndVerify(page, 3, thirdOrders, thirdInventory);
      assert.equal(snap.online, false, "the page did not remain offline during the save");
      await screenshot(page, "02-offline-saved.png");
      acknowledgements.push(recordAcknowledgement("offline-save", snap));
      await ownerContext!.setOffline(false);
      return { offline: true, version: snap.db?.version };
    });
    lastAcknowledgement = acknowledgements[acknowledgements.length - 1]!;

    await runStep(
      "backup-before-kill",
      "Export a committed backup outside the site before terminating the browser",
      async () => {
        const path = await download(page, "#export", "backup-before-kill.json");
        await waitForState(page, "#export-status", "done");
        const facts = await verifyBackupFile(path, lastAcknowledgement!);
        backups.push(facts);
        await screenshot(page, "03-exported-before-kill.png");
        return facts;
      },
    );

    await runStep("kill", "Terminate the browser process without a clean close", async () => {
      killBrowserForProfile(ownerProfile!);
      await Promise.race([ownerContext!.close().catch(() => {}), delay(5_000)]);
      ownerContext = undefined;
      await delay(750);
      return { killed: true };
    });

    ownerContext = await launchWithRetry(ownerProfile!, options.channel, {
      width: 1200,
      height: 900,
    });
    page = await openApp(ownerContext, appUrl);
    page.on("pageerror", (error) => pageErrors.push(String(error)));

    await runStep("reopen-after-kill", "Reopen the same profile and verify every acknowledged record and order", async () => {
      await fill(page, "#db-name", "rehearsal-orders");
      await click(page, "#open");
      await waitForState(page, "#connection-status", "open");
      const snap = await snapshot(page);
      assertAcknowledged("reopen-after-kill", lastAcknowledgement!, snap);
      assert.equal(snap.db?.version, 3);
      await verifyRenderedState(page, snap);
      await screenshot(page, "04-reopened-after-kill.png");
      return { version: snap.db?.version, dbId: snap.db?.dbId };
    });

    await runStep("takeover-busy", "A second tab receives busy and does not steal the lock", async () => {
      const second = await openApp(ownerContext!, appUrl);
      second.on("pageerror", (error) => pageErrors.push(String(error)));
      await fill(second, "#db-name", "rehearsal-orders");
      await click(second, "#open");
      await waitForState(second, "#connection-status", "busy");
      const snap = await snapshot(second);
      assert.equal(snap.connection.state, "busy");
      assert.equal(snap.connection.error?.code, "busy");
      assert.equal(snap.db, null);
      await screenshot(second, "05-second-tab-busy.png");
      secondPage = second;
      return { code: snap.connection.error?.code };
    });

    if (secondPage === undefined) throw new Error("Second tab page was not retained");
    const takeoverPage: Page = secondPage;
    await page.close();
    await runStep("takeover", "Take over after the owner tab closes and verify committed state", async () => {
      let opened = false;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        await click(takeoverPage, "#retry");
        try {
          await waitForState(takeoverPage, "#connection-status", "open", 1_000);
          opened = true;
          break;
        } catch {
          const snap = await snapshot(takeoverPage);
          if (snap.connection.state !== "busy") {
            throw new Error(
              `takeover retry failed with ${snap.connection.state}: ${snap.connection.error?.code ?? "unknown"}`,
            );
          }
          await delay(250);
        }
      }
      if (!opened) throw new Error("takeover did not succeed after the owner tab closed");
      const snap = await snapshot(takeoverPage);
      assertAcknowledged("takeover", lastAcknowledgement!, snap);
      await verifyRenderedState(takeoverPage, snap);
      await screenshot(takeoverPage, "06-takeover.png");
      return { version: snap.db?.version, dbId: snap.db?.dbId };
    });
    page = takeoverPage;

    const finalBackup = await runStep(
      "backup-final",
      "Export the final committed backup from the takeover tab",
      async () => {
        const path = await download(page, "#export", "backup-final.json");
        await waitForState(page, "#export-status", "done");
        const facts = await verifyBackupFile(path, lastAcknowledgement!);
        backups.push(facts);
        await screenshot(page, "07-final-backup.png");
        return facts;
      },
    );

    await runStep("fresh-profile", "Open a fresh browser profile and prove the original database is absent", async () => {
      const seeded = await launchSeededProfile(options.channel, origin, {
        width: 1200,
        height: 900,
      });
      restoreProfile = seeded.profile;
      restoreContext = seeded.context;
      const freshPage = await openApp(restoreContext, appUrl);
      freshPage.on("pageerror", (error) => pageErrors.push(String(error)));
      await fill(freshPage, "#db-name", "rehearsal-orders");
      await click(freshPage, "#open");
      await waitForState(freshPage, "#connection-status", "error");
      const snap = await snapshot(freshPage);
      assert.equal(snap.connection.error?.code, "not_found");
      assert.equal(snap.db, null);
      restorePage = freshPage;
      await screenshot(freshPage, "08-fresh-profile-missing.png");
      return { code: snap.connection.error?.code };
    });

    if (restorePage === undefined) throw new Error("Fresh profile page was not retained");
    const restoredPage: Page = restorePage;

    await runStep("restore-fresh", "Restore the off-site backup into the fresh profile and verify every record", async () => {
      await restoredPage.setInputFiles("#restore-file", finalBackup.file);
      await fill(restoredPage, "#restore-name", "rehearsal-orders");
      await click(restoredPage, "#restore-button");
      await waitForState(restoredPage, "#restore-status", "done");
      await waitForState(restoredPage, "#connection-status", "restored");
      const snap = await snapshot(restoredPage);
      assertAcknowledged("restore", lastAcknowledgement!, snap);
      assert.equal(snap.lastRestore?.dbId, lastAcknowledgement!.dbId);
      await verifyRenderedState(restoredPage, snap);
      await screenshot(restoredPage, "09-restored-fresh-profile.png");

      const path = await download(restoredPage, "#export", "backup-restored.json");
      await waitForState(restoredPage, "#export-status", "done");
      const restoredFacts = await verifyBackupFile(path, lastAcknowledgement!);
      const source = expectBackup(JSON.parse(await readFile(finalBackup.file, "utf8")));
      const restored = expectBackup(JSON.parse(await readFile(path, "utf8")));
      assert.deepEqual(restored.records, source.records, "restored records do not match the backup");
      assert.equal(restored.database.name, source.database.name);
      assert.equal(restored.database.dbId, source.database.dbId);
      assert.equal(restored.database.version, source.database.version);
      backups.push({ ...restoredFacts, file: path });
      return { version: snap.db?.version, dbId: snap.db?.dbId };
    });

    if (options.upgradeProfile !== undefined || options.upgradeBackup !== undefined) {
      const expectPath = options.upgradeExpect!;
      const expectations = JSON.parse(await readFile(expectPath, "utf8")) as unknown;
      upgradeFacts = await runStep(
        "upgrade",
        "Open or restore a candidate old-version database and verify its records (#16)",
        async () => {
          let upgradePage: Page;
          if (options.upgradeProfile !== undefined) {
            const profile = join(workspace, "profiles", "upgrade");
            await cp(options.upgradeProfile!, profile, { recursive: true });
            await seedProfile(profile, options.channel, origin, { width: 1200, height: 900 });
            upgradeContext = await launchWithRetry(profile, options.channel, {
              width: 1200,
              height: 900,
            });
            upgradePage = await openApp(upgradeContext, appUrl);
            await fill(upgradePage, "#db-name", options.upgradeDb!);
            await click(upgradePage, "#open");
          } else {
            const seeded = await launchSeededProfile(options.channel, origin, {
              width: 1200,
              height: 900,
            });
            upgradeContext = seeded.context;
            upgradePage = await openApp(upgradeContext, appUrl);
            await upgradePage.setInputFiles("#restore-file", resolve(options.upgradeBackup!));
            await fill(upgradePage, "#restore-name", "rehearsal-upgrade");
            await click(upgradePage, "#restore-button");
          }
          await waitForState(
            upgradePage,
            "#connection-status",
            options.upgradeProfile !== undefined ? "open" : "restored",
          );
          const snap = await snapshot(upgradePage);
          assert.ok(snap.db !== null, "upgrade did not open a database");
          if (isRecord(expectations)) {
            if (typeof expectations.dbId === "string") assert.equal(snap.db.dbId, expectations.dbId);
            if (typeof expectations.version === "number") assert.equal(snap.db.version, expectations.version);
            if (Array.isArray(expectations.collections)) {
              assert.deepEqual(snap.db.collections, expectations.collections);
            }
            if (Array.isArray(expectations.orders)) {
              assert.deepEqual(normalizeOrders(snap.subscription.orders.rows), normalizeOrders(expectations.orders as Row[]));
            }
            if (Array.isArray(expectations.inventory)) {
              assert.deepEqual(
                normalizeInventory(snap.subscription.inventory.rows),
                normalizeInventory(expectations.inventory as Row[]),
              );
            }
          }
          const path = await download(upgradePage, "#export", "backup-after-upgrade.json");
          await waitForState(upgradePage, "#export-status", "done");
          const bytes = await readFile(path);
          const after = expectBackup(JSON.parse(bytes.toString("utf8")) as unknown);
          backups.push({
            file: path,
            sha256: sha256(bytes),
            bytes: bytes.byteLength,
            version: after.database.version,
            dbId: after.database.dbId,
            records: after.records.length,
            exportedAt: after.exportedAt,
          });
          await screenshot(upgradePage, "10-upgrade.png");
          return {
            mode: options.upgradeProfile !== undefined ? "profile" : "backup",
            dbId: snap.db.dbId,
            version: snap.db.version,
            records: after.records.length,
          };
        },
      );
    } else {
      steps.push({
        id: "upgrade",
        title: "Open or restore a candidate old-version database and verify its records (#16)",
        status: "pending",
        startedAt: nowIso(),
        durationMs: 0,
        pendingReason:
          "Waiting for #16: pass --upgrade-profile with --upgrade-db, or --upgrade-backup, plus --upgrade-expect.",
      });
    }

    if (pageErrors.length > 0) {
      throw new Error(`Page errors:\n${pageErrors.join("\n")}`);
    }
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
  } finally {
    await Promise.race([
      (async () => {
        await restoreContext?.close().catch(() => {});
        await upgradeContext?.close().catch(() => {});
        await ownerContext?.close().catch(() => {});
      })(),
      delay(10_000),
    ]);
    await server?.close().catch(() => {});
    if (!options.keepProfiles) {
      await rm(workspace, { recursive: true, force: true });
    } else {
      console.log(`rehearsal: kept workspace ${workspace}`);
    }

    const commitSha = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    const dirty = execFileSync("git", ["status", "--porcelain"], {
      cwd: root,
      encoding: "utf8",
    })
      .split("\n")
      .filter((line) => line.length > 0);
    const environment = {
      node: process.version,
      npm: execFileSync("npm", ["--version"], { encoding: "utf8" }).trim(),
      os: `${platform()} ${release()} ${osVersion()}`,
      arch: arch(),
      cpu: cpus()[0]?.model ?? "unknown",
      totalMemoryBytes: totalmem(),
      browser: (() => {
        const facts = steps.find((step) => step.id === "support")?.facts;
        if (isRecord(facts) && typeof facts.product === "string") return facts.product;
        return "unknown";
      })(),
      channel: options.channel,
      headless: true,
    };
    const stepsForEvidence = steps.map((step) => {
      if (!isRecord(step.facts) || typeof step.facts.file !== "string") return step;
      return {
        ...step,
        facts: { ...step.facts, file: relative(out, step.facts.file) },
      };
    });
    const summary = {
      schemaVersion: 1,
      ticket: 17,
      generatedAt: nowIso(),
      result:
        failure === null
          ? summaryResult(steps)
          : "failed",
      commit: { sha: commitSha, dirty: dirty.length > 0, dirtyFiles: dirty.slice(0, 20) },
      package: packageFacts ?? null,
      environment,
      steps: stepsForEvidence,
      acknowledgements,
      acknowledgement: lastAcknowledgement,
      backups: backups.map((backup) => ({
        ...backup,
        file: relative(out, backup.file),
      })),
      screenshots,
      upgrade: upgradeFacts,
      pending: steps
        .filter((step) => step.status === "pending")
        .map((step) => `${step.id}: ${step.pendingReason ?? ""}`),
      failure: failure === null ? null : { message: failure.message, stack: failure.stack },
      pageErrors,
    };
    await writeFile(join(out, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
    if (packageFacts !== undefined && lastAcknowledgement !== null) {
      await writeFile(
        join(out, "summary.md"),
        `${renderMarkdown({
          generatedAt: summary.generatedAt,
          result: summary.result,
          commit: summary.commit,
          package: packageFacts,
          environment,
          steps: stepsForEvidence,
          acknowledgement: lastAcknowledgement,
          backups,
          screenshots,
          upgrade: upgradeFacts,
          pending: summary.pending,
        })}\n`,
      );
    }
    console.log(`rehearsal: evidence ${relative(root, out)} (${summary.result})`);
  }

  if (failure !== null) {
    console.error(`rehearsal: failed: ${failure.message}`);
    process.exitCode = 1;
  }
}

await main();
