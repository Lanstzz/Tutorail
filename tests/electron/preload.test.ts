import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BRIDGE_GLOBAL_NAME, createTutorailBridge } from "../../electron/preload";
import {
  DESKTOP_BRIDGE_CHANNEL,
  DESKTOP_BRIDGE_GLOBAL,
} from "../../src/shared/contracts/desktop-bridge";

test("只向 Renderer 暴露 allowlist 中的两个能力", () => {
  const bridge = createTutorailBridge(() => Promise.resolve({ ok: true, value: null }));

  assert.deepEqual(Object.keys(bridge).sort(), ["getAppInfo", "getServiceStatus"]);
  assert.equal("invoke" in bridge, false);
});

test("用共享通道与 capability 名调用主进程", async () => {
  const calls: Array<{ channel: string; capability: string }> = [];
  const bridge = createTutorailBridge((channel, capability) => {
    calls.push({ channel, capability });
    return Promise.resolve({ ok: true, value: { version: "0.1.0", platform: "darwin" } });
  });

  await bridge.getAppInfo();
  await bridge.getServiceStatus();

  assert.deepEqual(calls, [
    { channel: DESKTOP_BRIDGE_CHANNEL, capability: "app.getInfo" },
    { channel: DESKTOP_BRIDGE_CHANNEL, capability: "runtime.getStatus" },
  ]);
});

test("主进程调用失败时返回 internal_error 信封且不泄露异常消息", async () => {
  const bridge = createTutorailBridge(() => Promise.reject(new Error("secret-token-abc")));
  const result = await bridge.getServiceStatus();

  assert.equal(result.ok, false);

  if (result.ok) {
    assert.fail("expected the bridge to report an internal error");
  }

  assert.equal(result.error.code, "internal_error");
  assert.equal(result.error.category, "internal");
  assert.equal(result.error.retryable, false);
  assert.equal(result.error.userMessage.includes("secret-token-abc"), false);
});

test("挂到 window 的全局名与共享契约一致", () => {
  assert.equal(BRIDGE_GLOBAL_NAME, DESKTOP_BRIDGE_GLOBAL);
});

test("preload 在渲染沙箱中只值导入 electron", () => {
  const source = readFileSync(join(process.cwd(), "electron", "preload.ts"), "utf8");
  const runtimeImports = source
    .split("\n")
    .filter((line) => line.startsWith("import") && !line.startsWith("import type"))
    .map((line) => line.match(/from "([^"]+)"/)?.[1] ?? "");

  assert.deepEqual(runtimeImports, ["electron"]);
});
