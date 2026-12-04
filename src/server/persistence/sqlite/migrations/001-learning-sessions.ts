import type Database from "better-sqlite3";

const schemaVersion = 1;

function readSchemaVersion(database: Database.Database): number {
  return database.pragma("user_version", { simple: true }) as number;
}

export function migrateLearningSessions(database: Database.Database): void {
  const currentVersion = readSchemaVersion(database);

  if (currentVersion > schemaVersion) {
    throw new Error(`Learning library schema ${currentVersion} is newer than supported schema ${schemaVersion}`);
  }

  if (currentVersion === 0) {
    database.transaction(() => {
      database.exec(`
        CREATE TABLE learning_sessions (
          session_id TEXT PRIMARY KEY,
          kind TEXT NOT NULL CHECK (kind IN ('teach', 'practice', 'side_thread')),
          title TEXT NOT NULL,
          parent_session_id TEXT,
          anchor_entry_id TEXT,
          anchor_step_id TEXT,
          creation_request_id TEXT NOT NULL UNIQUE,
          creation_input_digest TEXT NOT NULL
            CHECK (length(creation_input_digest) = 64 AND creation_input_digest NOT GLOB '*[^0-9a-f]*'),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (parent_session_id) REFERENCES learning_sessions(session_id) ON DELETE CASCADE,
          CHECK (
            (kind = 'side_thread' AND parent_session_id IS NOT NULL AND anchor_entry_id IS NOT NULL)
            OR
            (kind IN ('teach', 'practice') AND parent_session_id IS NULL AND anchor_entry_id IS NULL AND anchor_step_id IS NULL)
          ),
          CHECK (parent_session_id IS NULL OR parent_session_id != session_id)
        );
      `);
      database.pragma("user_version = 1");
    })();
  }
}
