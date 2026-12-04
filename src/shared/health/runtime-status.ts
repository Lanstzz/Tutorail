export type LearningLibraryReadiness =
  | { ready: true; schemaVersion: number }
  | { ready: false; schemaVersion: null };

export function getLearningLibraryReadiness(
  schemaVersionValue: string | undefined,
): LearningLibraryReadiness {
  const schemaVersion = Number(schemaVersionValue);

  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    return { ready: false, schemaVersion: null };
  }

  return { ready: true, schemaVersion };
}
