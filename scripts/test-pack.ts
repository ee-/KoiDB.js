import { build } from "esbuild";
import { chromium, type Browser } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer, type StaticServer } from "./support/static-server.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), "koidb-pack-"));
let server: StaticServer | undefined;
let browser: Browser | undefined;

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path)));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

try {
  const rootManifest = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  if (Object.keys(rootManifest.dependencies ?? {}).length > 0) {
    throw new Error("package.json must not declare runtime dependencies");
  }

  const packDirectory = join(temporary, "pack");
  const consumer = join(temporary, "consumer");
  const web = join(temporary, "web");
  await mkdir(packDirectory, { recursive: true });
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
  for (const required of ["package.json", "dist/index.js", "dist/index.d.ts"]) {
    if (!packedPaths.has(required)) {
      throw new Error(`Tarball is missing ${required}`);
    }
  }
  console.log(`pack: tarball ${manifest.filename} contains dist declarations and runtime`);

  const tarball = join(packDirectory, manifest.filename);
  await mkdir(consumer, { recursive: true });
  await writeFile(
    join(consumer, "package.json"),
    JSON.stringify({ name: "koidb-consumer", private: true, version: "0.0.0", type: "module" }, null, 2),
  );
  await writeFile(
    join(consumer, "consumer.mjs"),
    `import { createDb } from "koidb";

const db = createDb();
const orders = db.createCollection("orders");
orders.insert({ id: "1", status: "open", amount: 10 });
orders.insert({ id: 1, status: "numeric", amount: 20 });
if (orders.get("1")?.status !== "open") throw new Error("string key read failed");
if (orders.get(1)?.status !== "numeric") throw new Error("numeric key read failed");
if (orders.get("missing") !== undefined) throw new Error("missing key must return undefined");
const copy = orders.get("1");
copy.status = "mutated";
if (orders.get("1")?.status !== "open") throw new Error("result copy leaked");
let duplicate = false;
try {
  orders.insert({ id: "1", status: "duplicate" });
} catch {
  duplicate = true;
}
if (!duplicate) throw new Error("duplicate key was accepted");
let invalidKey = false;
try {
  orders.get("");
} catch {
  invalidKey = true;
}
if (!invalidKey) throw new Error("invalid key was accepted");
globalThis.__koidbConsumer = {
  ok: true,
  stringKey: orders.get("1").status,
  numberKey: orders.get(1).status,
};
console.log("pack-consumer-node: ok");
`,
  );
  await writeFile(
    join(consumer, "consumer.ts"),
    `import { createDb, type Collection, type Key } from "koidb";

interface Order {
  readonly id: string;
  readonly status: string;
  readonly amount: number;
}

const db = createDb();
const orders: Collection<Order> = db.createCollection<Order>("orders");
orders.insert({ id: "1", status: "open", amount: 10 });
const found: Order | undefined = orders.get("1");
const key: Key = found?.id ?? "none";
if (found && found.amount < 0) throw new Error(String(key));
export {};
`,
  );
  await writeFile(
    join(consumer, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: [],
        },
        include: ["consumer.ts"],
      },
      null,
      2,
    ),
  );

  execFileSync("npm", ["install", "--no-audit", "--no-fund", tarball], {
    cwd: consumer,
    encoding: "utf8",
  });

  const installedDirectory = join(consumer, "node_modules/koidb");
  const installedManifest = JSON.parse(
    await readFile(join(installedDirectory, "package.json"), "utf8"),
  ) as {
    dependencies?: Record<string, string>;
    exports?: Record<string, unknown>;
    types?: string;
  };
  if (Object.keys(installedManifest.dependencies ?? {}).length > 0) {
    throw new Error("Published package declares runtime dependencies");
  }
  if (installedManifest.types !== "./dist/index.d.ts" || installedManifest.exports === undefined) {
    throw new Error("Published package does not expose declarations");
  }
  console.log("pack: zero runtime dependencies");

  const distFiles = await listFiles(join(installedDirectory, "dist"));
  for (const file of distFiles) {
    if (!file.endsWith(".js") && !file.endsWith(".d.ts")) continue;
    const text = await readFile(file, "utf8");
    const patterns: Array<[RegExp, string]> = [
      [/\bnode:/, "Node builtin import"],
      [/\brequire\s*\(/, "CommonJS require"],
      [/\beval\s*\(/, "eval"],
      [/\bnew\s+Function\b/, "new Function"],
    ];
    for (const [pattern, label] of patterns) {
      if (pattern.test(text)) {
        throw new Error(`${relative(installedDirectory, file)} contains ${label}`);
      }
    }
    for (const match of text.matchAll(/\bfrom\s+["']([^"']+)["']/g)) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) {
        throw new Error(`${relative(installedDirectory, file)} has bare import ${specifier}`);
      }
    }
  }
  console.log(`pack: dist ${distFiles.length} files free of Node, require, eval, new Function`);

  const nodeOutput = execFileSync(process.execPath, ["consumer.mjs"], {
    cwd: consumer,
    encoding: "utf8",
  });
  if (!nodeOutput.includes("pack-consumer-node: ok")) {
    throw new Error(`Unexpected Node consumer output: ${nodeOutput}`);
  }
  console.log("pack: Node ESM consumer import ok");

  execFileSync(
    join(root, "node_modules/.bin/tsc"),
    ["-p", join(consumer, "tsconfig.json")],
    { cwd: consumer, encoding: "utf8" },
  );
  console.log("pack: consumer TypeScript resolved declarations");

  await mkdir(web, { recursive: true });
  await build({
    entryPoints: [join(consumer, "consumer.mjs")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    outfile: join(web, "consumer.js"),
  });
  await writeFile(
    join(web, "index.html"),
    '<!doctype html><html><body><script type="module" src="/consumer.js"></script></body></html>',
  );

  server = await startStaticServer(web);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.goto(`${server.url}/index.html`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__koidbConsumer !== undefined, undefined, {
    timeout: 15_000,
  });
  const browserResult = await page.evaluate(() => window.__koidbConsumer);
  if (pageErrors.length > 0) {
    throw new Error(`Browser consumer page errors:\n${pageErrors.join("\n")}`);
  }
  if (browserResult === undefined || !browserResult.ok) {
    throw new Error("Packaged consumer failed in Chromium");
  }
  console.log("pack: Chromium consumer bundle ok");
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
  if (process.env.KEEP_PACK_TEMP === "1") {
    console.log(`pack: kept ${temporary}`);
  } else {
    await rm(temporary, { recursive: true, force: true });
  }
}
