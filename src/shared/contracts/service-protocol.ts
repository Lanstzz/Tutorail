export type ServiceMessage =
  | { type: "ready"; port: number }
  | { type: "error"; message: string }
  | { type: "closed" };

export type ShutdownMessage = { type: "shutdown" };

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isServiceMessage(message: unknown): message is ServiceMessage {
  if (!isRecord(message)) {
    return false;
  }

  if (message.type === "ready") {
    return typeof message.port === "number";
  }

  if (message.type === "error") {
    return typeof message.message === "string";
  }

  return message.type === "closed";
}

export function isShutdownMessage(message: unknown): message is ShutdownMessage {
  return isRecord(message) && message.type === "shutdown";
}
