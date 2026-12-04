import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const electronPath = require("electron");
const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const readyMarker = "[window-smoke] window shown";
const bridgeMarker = "[window-smoke] bridge getAppInfo,getServiceStatus";
const timeoutMs = 45_000;
let recentOutput = "";
let windowWasShown = false;
let bridgeVerified = false;
let timedOut = false;

const electron = spawn(electronPath, ["--no-sandbox", repositoryRoot], {
  cwd: repositoryRoot,
  detached: process.platform !== "win32",
  env: {
    ...process.env,
    ELECTRON_ENABLE_LOGGING: "1",
    TUTORAIL_ELECTRON_SMOKE: "1",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

electron.stdout.on("data", (chunk) => forwardOutput(process.stdout, chunk));
electron.stderr.on("data", (chunk) => forwardOutput(process.stderr, chunk));

const timeout = setTimeout(() => {
  timedOut = true;
  stopElectron("SIGTERM");
  setTimeout(() => stopElectron("SIGKILL"), 3_000).unref();
}, timeoutMs);

const result = await new Promise((resolve) => {
  electron.once("error", (error) => resolve({ error }));
  electron.once("exit", (code, signal) => resolve({ code, signal }));
});

clearTimeout(timeout);

if (timedOut) {
  console.error(`Electron window smoke exceeded ${timeoutMs} ms`);
  process.exitCode = 1;
} else if ("error" in result) {
  console.error(`Unable to start Electron: ${result.error.message}`);
  process.exitCode = 1;
} else if (result.code !== 0) {
  const exitReason = result.signal ? `signal ${result.signal}` : `exit code ${result.code}`;
  console.error(`Electron exited with ${exitReason}`);
  process.exitCode = 1;
} else if (!windowWasShown) {
  console.error("Electron exited without showing a window");
  process.exitCode = 1;
} else if (!bridgeVerified) {
  console.error("Electron window smoke did not confirm the desktop bridge");
  process.exitCode = 1;
} else {
  console.log("Electron window smoke passed");
}

function forwardOutput(stream, chunk) {
  const output = chunk.toString();
  stream.write(output);
  recentOutput = `${recentOutput}${output}`.slice(-bridgeMarker.length * 2);
  if (recentOutput.includes(readyMarker)) {
    windowWasShown = true;
  }
  if (recentOutput.includes(bridgeMarker)) {
    bridgeVerified = true;
  }
}

function stopElectron(signal) {
  if (!electron.pid) {
    return;
  }

  try {
    if (process.platform === "win32") {
      electron.kill(signal);
    } else {
      process.kill(-electron.pid, signal);
    }
  } catch (error) {
    if (error.code !== "ESRCH") {
      console.error(`Unable to stop Electron: ${error.message}`);
    }
  }
}
