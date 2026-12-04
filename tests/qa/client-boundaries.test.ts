import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const projectRoot = resolve(process.cwd());
const fixturesRoot = join(projectRoot, "tests/qa/fixtures/client-boundaries");
const checkerPath = join(projectRoot, "qa/check-client-boundaries.mjs");

test("allows valid entries and explanatory comments about lint directives", () => {
  const result = runFixture("allowed-boundaries");

  assert.equal(result.status, 0, result.output);
});

test("finds forbidden dependencies through aliases, re-exports, and literal imports", () => {
  const result = runFixture("client-dependencies");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /better-sqlite3/);
  assert.match(result.output, /dependency=@db .*reason=SQLite dependency is forbidden/);
  assert.match(result.output, /node:fs/);
  assert.match(result.output, /dependency=fs/);
  assert.match(result.output, /dependency=@electron .*reason=Electron dependency is forbidden/);
  assert.match(result.output, /electron/);
  assert.match(result.output, /src\/server\/persistence\/sqlite\/store\.ts/);
  assert.match(result.output, /entry=src\/client\/entry\.tsx/);
  assert.match(result.output, /file=src\/client\/entry\.tsx:\d+/);
});

test("rejects non-literal dynamic imports from a client entry", () => {
  const result = runFixture("non-literal-dynamic-import");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /non-literal dynamic import/);
  assert.match(result.output, /entry=src\/client\/entry\.tsx/);
});

test("rejects forbidden modules in TypeScript import type expressions", () => {
  const result = runFixture("type-import-expression");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /dependency=node:fs/);
  assert.match(result.output, /entry=src\/client\/entry\.tsx/);
  assert.match(result.output, /file=src\/client\/entry\.tsx:\d+/);
});

test("rejects page and layout dependencies on server modules and SQLite", () => {
  const result = runFixture("page-boundaries");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /src\/server\/providers\/model\.ts/);
  assert.match(result.output, /better-sqlite3/);
  assert.match(result.output, /page or layout entry=app\/page\.tsx/);
  assert.match(result.output, /page or layout entry=app\/layout\.tsx/);
  assert.match(result.output, /dependency=@provider .*model Provider packages/);
  assert.match(result.output, /non-literal dynamic import in page or layout dependency closure/);
  assert.match(result.output, /app entry=app\/not-found\.tsx/);
  assert.match(result.output, /path=app\/not-found\.tsx -> src\/client\/server-proxy\.ts/);
});

test("limits shared modules to shared files and approved packages", () => {
  const result = runFixture("shared-boundaries");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /src\/server\/providers\/model\.ts/);
  assert.match(result.output, /unapproved-package/);
  assert.match(result.output, /non-literal dynamic import in shared dependency closure/);
});

test("detects lint-disable directives in comments", () => {
  const result = runFixture("lint-disable");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /eslint-disable/);
  assert.match(result.output, /src\/shared\/disabled\.ts/);
});

test("discovers instrumentation-client as a browser entry", () => {
  const result = runFixture("instrumentation-entry");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /entry=src\/instrumentation-client\.ts/);
  assert.match(result.output, /node:fs/);
});

test("reads use-client directives after a BOM, shebang, and comments", () => {
  const result = runFixture("client-directive-prefix");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /entry=src\/client\/entry\.tsx/);
  assert.match(result.output, /node:fs/);
});

test("discovers explicitly registered browser entries", () => {
  const result = runFixture("explicit-entry");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /entry=custom-entry\.ts/);
  assert.match(result.output, /electron/);
});

test("checks JavaScript page entries and QA scripts outside tsconfig", () => {
  const result = runFixture("javascript-source-boundaries");

  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, /page or layout entry=app\/page\.js/);
  assert.match(result.output, /qa\/disable-lint\.mjs:1 contains an eslint-disable directive/);
});

function runFixture(name: string): { status: number | null; output: string } {
  const fixturePath = join(fixturesRoot, name);
  const temporaryRoot = mkdtempSync(join(tmpdir(), "tutorail-client-boundaries-"));

  try {
    cpSync(fixturePath, join(temporaryRoot, "fixture"), { recursive: true });
    const projectPath = join(temporaryRoot, "fixture");
    materializeSourceFiles(projectPath);

    if (name === "client-directive-prefix") {
      const entryPath = join(projectPath, "src/client/entry.tsx");
      writeFileSync(entryPath, `\uFEFF${readFileSync(entryPath, "utf8")}`);
    }

    const result = spawnSync(process.execPath, [checkerPath, projectPath], {
      cwd: projectRoot,
      encoding: "utf8",
    });

    if (result.error) {
      throw result.error;
    }

    return {
      status: result.status,
      output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
    };
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
}

function materializeSourceFiles(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = join(directory, entry.name);

    if (entry.isDirectory()) {
      materializeSourceFiles(entryPath);
    } else if (entry.name.endsWith(".fixture")) {
      renameSync(entryPath, entryPath.slice(0, -".fixture".length));
    }
  }
}
