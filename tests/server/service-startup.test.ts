import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { startService } from "../../service/server";

test("starts the local service after SQLite is ready and closes it cleanly", async () => {
  const directory = mkdtempSync(join(tmpdir(), "tutorail-service-"));
  const databasePath = join(directory, "tutorail.sqlite");
  const token = "test-capability-token";
  const service = await startService({
    appRoot: resolve(process.cwd()),
    databasePath,
    dev: false,
    serviceToken: token,
  });

  try {
    const unauthorizedResponse = await fetch(`${service.baseUrl}/api/health`, {
      headers: { origin: service.baseUrl },
    });
    assert.equal(unauthorizedResponse.status, 403);

    const healthResponse = await fetch(`${service.baseUrl}/api/health`, {
      headers: {
        origin: service.baseUrl,
        "x-tutorail-capability": token,
      },
    });
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(await healthResponse.json(), {
      status: "ready",
      database: "ready",
      schemaVersion: 1,
    });
  } finally {
    await service.close();
    rmSync(directory, { recursive: true, force: true });
  }

  await assert.rejects(fetch(`${service.baseUrl}/api/health`));
});
