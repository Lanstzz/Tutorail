import { createHash, randomUUID } from "node:crypto";
import {
  openSqliteLearningSessionStore,
  type PersistedLearningSession,
  type PersistedLearningSessionKind,
} from "../persistence/sqlite/learning-session-store";

export type LearningSessionKind = PersistedLearningSessionKind;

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

type CreateSessionInput = {
  clientRequestId: string;
  kind: "teach" | "practice";
};

const uuidV4Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toLearningSession(record: PersistedLearningSession): LearningSession {
  return {
    sessionId: record.sessionId,
    kind: record.kind,
    title: record.title,
    ...(record.parentSessionId === null ? {} : { parentSessionId: record.parentSessionId }),
    ...(record.anchorEntryId === null ? {} : { anchorEntryId: record.anchorEntryId }),
    ...(record.anchorStepId === null ? {} : { anchorStepId: record.anchorStepId }),
    creationRequestId: record.creationRequestId,
    creationInputDigest: record.creationInputDigest,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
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
  const store = openSqliteLearningSessionStore(databasePath);

  return {
    get schemaVersion() {
      return store.schemaVersion;
    },
    createSession(input: CreateSessionInput): LearningSession {
      if (!uuidV4Pattern.test(input.clientRequestId)) {
        throw new TypeError("clientRequestId must be a UUIDv4");
      }

      const digest = creationInputDigest(input.kind);
      const existingRecord = store.getSessionByCreationRequestId(input.clientRequestId);

      if (existingRecord) {
        if (existingRecord.creationInputDigest !== digest) {
          const error = new Error("The session request ID was reused with different input") as Error & { code: string };
          error.code = "idempotency_conflict";
          throw error;
        }

        return toLearningSession(existingRecord);
      }

      const sessionId = randomUUID();
      const createdAt = new Date().toISOString();
      const record: PersistedLearningSession = {
        sessionId,
        kind: input.kind,
        title: "新会话",
        parentSessionId: null,
        anchorEntryId: null,
        anchorStepId: null,
        creationRequestId: input.clientRequestId,
        creationInputDigest: digest,
        createdAt,
        updatedAt: createdAt,
      };

      store.insertSession(record);
      const createdRecord = store.getSessionById(sessionId);

      if (!createdRecord) {
        throw new Error("The created learning session could not be read from SQLite");
      }

      return toLearningSession(createdRecord);
    },
    getSessionById(sessionId: string): LearningSession | null {
      const record = store.getSessionById(sessionId);
      return record ? toLearningSession(record) : null;
    },
    close(): void {
      store.close();
    },
  };
}
