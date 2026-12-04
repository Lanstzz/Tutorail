import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const expectedNodeVersion = readFileSync(join(repositoryRoot, ".node-version"), "utf8").trim();
const requireFromProject = createRequire(join(repositoryRoot, "package.json"));
const electronExecutable = requireFromProject("electron");
const probe = `
const { createRequire } = require("node:module");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const requireFromProject = createRequire(join(process.cwd(), "package.json"));
const Database = requireFromProject("better-sqlite3");
const expectedNodeVersion = ${JSON.stringify(expectedNodeVersion)};

if (process.versions.node !== expectedNodeVersion) {
  throw new Error("Electron embeds Node " + process.versions.node + ", expected " + expectedNodeVersion);
}

const directory = mkdtempSync(join(tmpdir(), "tutorail-electron-runtime-"));
const databasePath = join(directory, "runtime.sqlite");

try {
  const database = new Database(databasePath);
  try {
    database.exec("CREATE TABLE runtime_probe (value TEXT NOT NULL)");
    database.prepare("INSERT INTO runtime_probe (value) VALUES (?)").run("ready");
  } finally {
    database.close();
  }

  const reopened = new Database(databasePath);
  try {
    const row = reopened.prepare("SELECT value FROM runtime_probe").get();
    if (row?.value !== "ready") {
      throw new Error("SQLite did not preserve the runtime probe value after reopening");
    }
  } finally {
    reopened.close();
  }

  console.log(JSON.stringify({
    node: process.versions.node,
    electron: process.versions.electron,
    napi: process.versions.napi,
    sqlite: "write-and-reopen-passed",
  }));
} finally {
  rmSync(directory, { recursive: true, force: true });
}
`;

if (process.versions.node !== expectedNodeVersion) {
  console.error(`Node ${expectedNodeVersion} is required, received ${process.versions.node}`);
  process.exitCode = 1;
} else {
  const result = spawnSync(electronExecutable, ["-e", probe], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    timeout: 20_000,
  });

  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }
  if (result.error) {
    console.error(result.error.message);
  }
  if (result.status !== 0) {
    process.exitCode = 1;
  }
}
