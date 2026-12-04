import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openLearningLibrary } from "../../src/server/learning/learning-library";

test("initializes the learning library and reads a saved session after reopening", () => {
  const directory = mkdtempSync(join(tmpdir(), "tutorail-library-"));
  const databasePath = join(directory, "tutorail.sqlite");

  try {
    const firstOpen = openLearningLibrary(databasePath);
    let sessionId = "";

    try {
      assert.equal(firstOpen.schemaVersion, 1);
      const session = firstOpen.createSession({
        clientRequestId: "7d69d532-d142-4ef1-9cab-c53e0c8bf220",
        kind: "teach",
      });
      sessionId = session.sessionId;
      assert.equal(session.title, "新会话");
    } finally {
      firstOpen.close();
    }

    const secondOpen = openLearningLibrary(databasePath);

    try {
      assert.equal(secondOpen.schemaVersion, 1);
      assert.equal(secondOpen.getSessionById(sessionId)?.kind, "teach");
      assert.equal(secondOpen.getSessionById(sessionId)?.title, "新会话");
    } finally {
      secondOpen.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
