import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { createServiceSupervisor } from "../electron/service-supervisor";

class FakeServiceProcess extends EventEmitter {
  messages: unknown[] = [];
  killed = false;

  postMessage(message: unknown): void {
    this.messages.push(message);

    if (typeof message === "object" && message !== null && "type" in message && message.type === "shutdown") {
      queueMicrotask(() => this.emit("message", { type: "closed" }));
    }
  }

  kill(): void {
    this.killed = true;
  }
}

test("waits for service readiness and terminates after shutdown acknowledgement", async () => {
  const child = new FakeServiceProcess();
  const supervisor = createServiceSupervisor({
    utilityProcess: {
      fork: () => child,
    },
    scriptPath: "/app/dist/service/server.js",
    cwd: "/app",
    env: process.env,
    startupTimeoutMs: 1000,
    shutdownTimeoutMs: 1000,
  });

  const start = supervisor.start();
  child.emit("message", { type: "ready", port: 43127 });

  assert.deepEqual(await start, { baseUrl: "http://127.0.0.1:43127" });
  await supervisor.stop();

  assert.deepEqual(child.messages, [{ type: "shutdown" }]);
  assert.equal(child.killed, true);
});
