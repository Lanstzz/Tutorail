import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { migrateLearningSessions } from "./migrations/001-learning-sessions";

export type PersistedLearningSessionKind = "teach" | "practice" | "side_thread";

export type PersistedLearningSession = {
  sessionId: string;
  kind: PersistedLearningSessionKind;
  title: string;
  parentSessionId: string | null;
  anchorEntryId: string | null;
  anchorStepId: string | null;
  creationRequestId: string;
  creationInputDigest: string;
  createdAt: string;
  updatedAt: string;
};

type LearningSessionRow = {
  session_id: string;
  kind: PersistedLearningSessionKind;
  title: string;
  parent_session_id: string | null;
  anchor_entry_id: string | null;
  anchor_step_id: string | null;
  creation_request_id: string;
  creation_input_digest: string;
  created_at: string;
  updated_at: string;
};

function toPersistedLearningSession(row: LearningSessionRow): PersistedLearningSession {
  return {
    sessionId: row.session_id,
    kind: row.kind,
    title: row.title,
    parentSessionId: row.parent_session_id,
    anchorEntryId: row.anchor_entry_id,
    anchorStepId: row.anchor_step_id,
    creationRequestId: row.creation_request_id,
    creationInputDigest: row.creation_input_digest,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function openSqliteLearningSessionStore(databasePath: string) {
  mkdirSync(dirname(databasePath), { recursive: true });

  const database = new Database(databasePath);

  try {
    database.pragma("journal_mode = WAL");
    database.pragma("foreign_keys = ON");
    database.pragma("busy_timeout = 5000");
    migrateLearningSessions(database);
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
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  return {
    get schemaVersion() {
      return database.pragma("user_version", { simple: true }) as number;
    },
    getSessionById(sessionId: string): PersistedLearningSession | undefined {
      const row = getSessionStatement.get(sessionId) as LearningSessionRow | undefined;
      return row ? toPersistedLearningSession(row) : undefined;
    },
    getSessionByCreationRequestId(requestId: string): PersistedLearningSession | undefined {
      const row = getSessionByRequestStatement.get(requestId) as LearningSessionRow | undefined;
      return row ? toPersistedLearningSession(row) : undefined;
    },
    insertSession(session: PersistedLearningSession): void {
      insertSessionStatement.run(
        session.sessionId,
        session.kind,
        session.title,
        session.parentSessionId,
        session.anchorEntryId,
        session.anchorStepId,
        session.creationRequestId,
        session.creationInputDigest,
        session.createdAt,
        session.updatedAt,
      );
    },
    close(): void {
      if (database.open) {
        database.close();
      }
    },
  };
}
