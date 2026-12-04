import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SERVICE_CAPABILITY_HEADER,
  withServiceCapability,
} from "../../electron/capability-injection";

const serviceOrigin = "http://127.0.0.1:43127";
const options = { serviceOrigin, serviceToken: "capability-token" };

test("为本机服务的 /api/ 请求注入能力凭据", () => {
  const headers = withServiceCapability(
    { url: `${serviceOrigin}/api/health`, requestHeaders: { origin: serviceOrigin } },
    options,
  );

  assert.deepEqual(headers, {
    origin: serviceOrigin,
    [SERVICE_CAPABILITY_HEADER]: "capability-token",
  });
});

test("不改动页面与静态资源请求", () => {
  const headers = withServiceCapability(
    { url: `${serviceOrigin}/`, requestHeaders: { accept: "text/html" } },
    options,
  );

  assert.deepEqual(headers, { accept: "text/html" });
  assert.equal(SERVICE_CAPABILITY_HEADER in headers, false);
});

test("不为其他来源的 /api/ 请求注入能力凭据", () => {
  const headers = withServiceCapability(
    { url: "http://127.0.0.1:8080/api/health", requestHeaders: {} },
    options,
  );

  assert.deepEqual(headers, {});
});

test("不改动无法解析的请求地址", () => {
  const headers = withServiceCapability({ url: "not a url", requestHeaders: {} }, options);

  assert.deepEqual(headers, {});
});

test("覆盖 Renderer 自带的同名请求头", () => {
  const headers = withServiceCapability(
    {
      url: `${serviceOrigin}/api/health`,
      requestHeaders: { [SERVICE_CAPABILITY_HEADER]: "renderer-supplied" },
    },
    options,
  );

  assert.equal(headers[SERVICE_CAPABILITY_HEADER], "capability-token");
});
