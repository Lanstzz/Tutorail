import assert from "node:assert/strict";
import { test } from "node:test";
import { createBeforeQuitHandler } from "../../electron/exit-coordinator";

function createDeferred<T>() {
  let resolve: (value: T | PromiseLike<T>) => void = () => undefined;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });

  return { promise, resolve };
}

function createQuitEvent() {
  let prevented = false;

  return {
    preventDefault() {
      prevented = true;
    },
    wasPrevented() {
      return prevented;
    },
  };
}

test("holds the application open until service shutdown completes", async () => {
  const shutdown = createDeferred<void>();
  let stopCalls = 0;
  let quitCalls = 0;
  const handler = createBeforeQuitHandler({
    stopService: () => {
      stopCalls += 1;
      return shutdown.promise;
    },
    quit: () => {
      quitCalls += 1;
    },
    reportError: () => undefined,
    onShutdownStarted: () => undefined,
  });
  const firstEvent = createQuitEvent();

  handler(firstEvent);

  assert.equal(firstEvent.wasPrevented(), true);
  assert.equal(stopCalls, 1);
  assert.equal(quitCalls, 0);

  shutdown.resolve();
  await shutdown.promise;

  assert.equal(quitCalls, 1);
});

test("reports a service stop failure before quitting", async () => {
  const order: string[] = [];
  const handler = createBeforeQuitHandler({
    stopService: () => Promise.reject(new Error("stop failed")),
    quit: () => {
      order.push("quit");
    },
    reportError: (error) => {
      order.push(error instanceof Error ? error.message : String(error));
    },
    onShutdownStarted: () => undefined,
  });

  handler(createQuitEvent());
  await new Promise<void>((resolve) => setImmediate(resolve));

  assert.deepEqual(order, ["stop failed", "quit"]);
});

test("prevents repeated quit requests from stopping the service twice", async () => {
  const shutdown = createDeferred<void>();
  let stopCalls = 0;
  let quitCalls = 0;
  const handler = createBeforeQuitHandler({
    stopService: () => {
      stopCalls += 1;
      return shutdown.promise;
    },
    quit: () => {
      quitCalls += 1;
    },
    reportError: () => undefined,
    onShutdownStarted: () => undefined,
  });
  const firstEvent = createQuitEvent();
  const repeatedEvent = createQuitEvent();

  handler(firstEvent);
  handler(repeatedEvent);

  assert.equal(firstEvent.wasPrevented(), true);
  assert.equal(repeatedEvent.wasPrevented(), true);
  assert.equal(stopCalls, 1);
  assert.equal(quitCalls, 0);

  shutdown.resolve();
  await shutdown.promise;

  assert.equal(quitCalls, 1);
});
