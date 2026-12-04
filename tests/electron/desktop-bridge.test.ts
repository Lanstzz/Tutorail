import assert from "node:assert/strict";
import { test } from "node:test";
import type { ServiceStatus } from "../../src/shared/contracts/desktop-bridge";
import { createDesktopBridge } from "../../electron/desktop-bridge";

const serviceOrigin = "http://127.0.0.1:43127";

function createBridge(getServiceStatus = (): ServiceStatus => ({ state: "ready" })) {
  return createDesktopBridge({
    appInfo: { version: "0.1.0", platform: "darwin" },
    serviceOrigin,
    getServiceStatus,
  });
}

test("返回 allowlist 中的 app.getInfo 值信封", async () => {
  const bridge = createBridge();

  assert.deepEqual(await bridge.invoke("app.getInfo", `${serviceOrigin}/`), {
    ok: true,
    value: { version: "0.1.0", platform: "darwin" },
  });
});

test("runtime.getStatus 读取主进程维护的服务状态", async () => {
  const bridge = createBridge(() => ({ state: "failed" }));

  assert.deepEqual(await bridge.invoke("runtime.getStatus", `${serviceOrigin}/`), {
    ok: true,
    value: { state: "failed" },
  });
});

test("拒绝 allowlist 之外的 capability", async () => {
  const bridge = createBridge();
  const result = await bridge.invoke("fs.readFile", `${serviceOrigin}/`);

  assert.equal(result.ok, false);

  if (result.ok) {
    assert.fail("expected the bridge to reject an unknown capability");
  }

  assert.equal(result.error.code, "capability_denied");
  assert.equal(result.error.category, "permission");
  assert.equal(result.error.retryable, false);
});

test("拒绝来自本机服务源之外的调用", async () => {
  const bridge = createBridge();
  const result = await bridge.invoke("app.getInfo", "http://127.0.0.1:5000/");

  assert.equal(result.ok, false);

  if (result.ok) {
    assert.fail("expected the bridge to reject an untrusted sender");
  }

  assert.equal(result.error.code, "capability_denied");
});

test("拒绝没有 senderFrame 的调用", async () => {
  const bridge = createBridge();
  const result = await bridge.invoke("app.getInfo", "");

  assert.equal(result.ok, false);
});

test("主进程处理失败转成 internal_error 且不泄露异常消息", async () => {
  const bridge = createBridge(() => {
    throw new Error("secret-token-abc");
  });
  const result = await bridge.invoke("runtime.getStatus", `${serviceOrigin}/`);

  assert.equal(result.ok, false);

  if (result.ok) {
    assert.fail("expected the bridge to report an internal error");
  }

  assert.equal(result.error.code, "internal_error");
  assert.equal(result.error.category, "internal");
  assert.equal(result.error.retryable, false);
  assert.equal(result.error.userMessage.includes("secret-token-abc"), false);
});
