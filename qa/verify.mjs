import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const npmCliPath = process.env.npm_execpath;
const totalBudgetMs = 60_000;
const startedAt = Date.now();
const checks = [
  { name: "runtime baseline", args: ["run", "runtime:check"] },
  { name: "lint", args: ["run", "lint"] },
  { name: "client dependency and source boundaries", args: ["run", "check:client-boundaries"] },
  { name: "typecheck", args: ["run", "typecheck"] },
  { name: "build", args: ["run", "build"] },
  { name: "tests", args: ["run", "test:unit"] },
  { name: "Electron runtime probe", args: ["run", "runtime:probe"] },
];

if (!npmCliPath) {
  console.error("Run verification through npm run verify");
  process.exitCode = 1;
} else {
  let failed = false;

  for (const check of checks) {
    const remainingMs = totalBudgetMs - (Date.now() - startedAt);
    if (remainingMs <= 0) {
      console.error(`${check.name}: NOT RUN because the 60 second verify budget was exhausted`);
      failed = true;
      continue;
    }

    console.log(`\n[verify] ${check.name}`);
    const result = await runNpmCommand(check.args, remainingMs);

    if (result.status === "passed") {
      console.log(`[verify] ${check.name}: PASS`);
    } else {
      console.error(`[verify] ${check.name}: ${result.status.toUpperCase()}`);
      if (result.message) {
        console.error(result.message);
      }
      failed = true;
    }
  }

  const elapsedMs = Date.now() - startedAt;
  console.log(`\n[verify] completed in ${elapsedMs} ms`);
  if (failed) {
    console.error("Verification failed");
    process.exitCode = 1;
  } else {
    console.log("Verification passed");
  }
}

function runNpmCommand(args, timeoutMs) {
  return new Promise((resolve) => {
    let finished = false;
    let timedOut = false;
    const command = spawn(process.execPath, [npmCliPath, ...args], {
      cwd: repositoryRoot,
      detached: process.platform !== "win32",
      env: process.env,
      stdio: "inherit",
    });

    const timeout = setTimeout(() => {
      timedOut = true;
      if (command.pid) {
        if (process.platform === "win32") {
          spawnSync("taskkill", ["/pid", String(command.pid), "/t", "/f"], {
            stdio: "ignore",
          });
        } else {
          try {
            process.kill(-command.pid, "SIGKILL");
          } catch {
            command.kill("SIGKILL");
          }
        }
      }
      finish({ status: "timed_out" });
    }, timeoutMs);

    command.once("error", (error) => {
      finish({ status: "failed", message: error.message });
    });

    command.once("exit", (code, signal) => {
      if (timedOut) {
        finish({ status: "timed_out" });
        return;
      }
      finish({
        status: code === 0 ? "passed" : "failed",
        message: signal ? `Process exited after signal ${signal}` : undefined,
      });
    });

    function finish(result) {
      if (finished) {
        return;
      }
      finished = true;
      clearTimeout(timeout);
      resolve(result);
    }
  });
}
