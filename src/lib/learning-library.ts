import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

export type LearningSessionKind = "teach" | "practice" | "side_thread";

export type LearningSession = {
  sessionId: string;
  kind: LearningSessionKind;
  title: string;
  parentSessionId?: string;
  anchorEntryId?: string;
  anchorStepId?: string;
  creationRequestId: string;
  creationInputDigest: string;
  createdAt: string;
  updatedAt: string;
};

type LearningSessionRow = {
  session_id: string;
  kind: LearningSessionKind;
  title: string;
  parent_session_id: string | null;
  anchor_entry_id: string | null;
  anchor_step_id: string | null;
  creation_request_id: string;
  creation_input_digest: string;
  created_at: string;
  updated_at: string;
};

type CreateSessionInput = {
  clientRequestId: string;
  kind: "teach" | "practice";
};

const schemaVersion = 1;
const uuidV4Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readSchemaVersion(database: Database.Database): number {
  return database.pragma("user_version", { simple: true }) as number;
}

function migrate(database: Database.Database): void {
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

function toLearningSession(row: LearningSessionRow): LearningSession {
  return {
    sessionId: row.session_id,
    kind: row.kind,
    title: row.title,
    ...(row.parent_session_id === null ? {} : { parentSessionId: row.parent_session_id }),
    ...(row.anchor_entry_id === null ? {} : { anchorEntryId: row.anchor_entry_id }),
    ...(row.anchor_step_id === null ? {} : { anchorStepId: row.anchor_step_id }),
    creationRequestId: row.creation_request_id,
    creationInputDigest: row.creation_input_digest,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function creationInputDigest(kind: "teach" | "practice"): string {
  const normalizedInput = JSON.stringify({
    anchorEntryId: null,
    anchorStepId: null,
    kind,
    parentSessionId: null,
  });

  return createHash("sha256").update(normalizedInput, "utf8").digest("hex");
}

export function openLearningLibrary(databasePath: string) {
  mkdirSync(dirname(databasePath), { recursive: true });

  const database = new Database(databasePath);

  try {
    database.pragma("journal_mode = WAL");
    database.pragma("foreign_keys = ON");
    database.pragma("busy_timeout = 5000");
    migrate(database);
  } catch (error) {
    database.close();
    throw error;
  }

  const getSessionStatement = database.prepare(
    "SELECT * FROM learning_sessions WHERE session_id = ?",
  );
  const getSessionByRequestStatement = database.prepare(
    "SELECT * FROM learning_sessions WHERE creation_request_id = ?",
  );
  const insertSessionStatement = database.prepare(`
    INSERT INTO learning_sessions (
      session_id,
      kind,
      title,
      parent_session_id,
      anchor_entry_id,
      anchor_step_id,
      creation_request_id,
      creation_input_digest,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?)
  `);

  return {
    get schemaVersion() {
      return readSchemaVersion(database);
    },
    createSession(input: CreateSessionInput): LearningSession {
      if (!uuidV4Pattern.test(input.clientRequestId)) {
        throw new TypeError("clientRequestId must be a UUIDv4");
      }

      const digest = creationInputDigest(input.kind);
      const existingRow = getSessionByRequestStatement.get(input.clientRequestId) as LearningSessionRow | undefined;

      if (existingRow) {
        if (existingRow.creation_input_digest !== digest) {
          const error = new Error("The session request ID was reused with different input") as Error & { code: string };
          error.code = "idempotency_conflict";
          throw error;
        }

        return toLearningSession(existingRow);
      }

      const sessionId = randomUUID();
      const createdAt = new Date().toISOString();

      insertSessionStatement.run(
        sessionId,
        input.kind,
        "新会话",
        input.clientRequestId,
        digest,
        createdAt,
        createdAt,
      );

      const row = getSessionStatement.get(sessionId) as LearningSessionRow;
      return toLearningSession(row);
    },
    getSessionById(sessionId: string): LearningSession | null {
      const row = getSessionStatement.get(sessionId) as LearningSessionRow | undefined;
      return row ? toLearningSession(row) : null;
    },
    close(): void {
      if (database.open) {
        database.close();
      }
    },
  };
}
