import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const expectedNodeVersion = readFileSync(join(repositoryRoot, ".node-version"), "utf8").trim();
const packageJson = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8"));
const expectedNpmVersion = packageJson.packageManager?.match(/^npm@(.+)$/)?.[1];
const nodeEngine = packageJson.devEngines?.runtime;
const npmEngine = packageJson.devEngines?.packageManager;
const npmUserAgent = process.env.npm_config_user_agent ?? "";
const actualNpmVersion = npmUserAgent.match(/(?:^|\s)npm\/([^\s]+)/)?.[1];
const failures = [];

if (process.versions.node !== expectedNodeVersion) {
  failures.push(`Node ${expectedNodeVersion} is required, received ${process.versions.node}`);
}

if (!expectedNpmVersion || actualNpmVersion !== expectedNpmVersion) {
  failures.push(`npm ${expectedNpmVersion ?? "from packageManager"} is required, received ${actualNpmVersion || "unknown"}`);
}

if (
  nodeEngine?.name !== "node" ||
  nodeEngine.version !== expectedNodeVersion ||
  nodeEngine.onFail !== "error"
) {
  failures.push("devEngines.runtime must match .node-version and fail on mismatch");
}

if (
  npmEngine?.name !== "npm" ||
  npmEngine.version !== expectedNpmVersion ||
  npmEngine.onFail !== "error"
) {
  failures.push("devEngines.packageManager must match packageManager and fail on mismatch");
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(failure);
  }
  process.exitCode = 1;
} else {
  console.log(`Runtime baseline passed with Node ${process.versions.node} and npm ${actualNpmVersion}`);
}
