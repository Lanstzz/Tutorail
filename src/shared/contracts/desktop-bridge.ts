export const DESKTOP_BRIDGE_CHANNEL = "tutorail:bridge";

export const DESKTOP_BRIDGE_GLOBAL = "tutorail";

export type BridgeCapability = "app.getInfo" | "runtime.getStatus";

export const BRIDGE_CAPABILITIES = [
  "app.getInfo",
  "runtime.getStatus",
] as const satisfies readonly BridgeCapability[];

export function isBridgeCapability(value: unknown): value is BridgeCapability {
  return (
    typeof value === "string" &&
    BRIDGE_CAPABILITIES.some((capability) => capability === value)
  );
}

export type AppInfo = {
  version: string;
  platform: string;
};

export type ServiceState = "starting" | "ready" | "failed";

export type ServiceStatus = {
  state: ServiceState;
};

export type BridgeError = {
  code: "capability_denied" | "internal_error";
  category: "permission" | "internal";
  retryable: boolean;
  userMessage: string;
};

export type BridgeResult<T> = { ok: true; value: T } | { ok: false; error: BridgeError };

export type TutorailBridge = {
  getAppInfo(): Promise<BridgeResult<AppInfo>>;
  getServiceStatus(): Promise<BridgeResult<ServiceStatus>>;
};
