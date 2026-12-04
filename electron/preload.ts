import { contextBridge, ipcRenderer } from "electron";
import type {
  AppInfo,
  BridgeCapability,
  BridgeError,
  BridgeResult,
  ServiceStatus,
  TutorailBridge,
} from "../src/shared/contracts/desktop-bridge";

const BRIDGE_CHANNEL = "tutorail:bridge";
export const BRIDGE_GLOBAL_NAME = "tutorail";

type BridgeInvoke = (channel: string, capability: BridgeCapability) => Promise<unknown>;

const internalError: BridgeError = {
  code: "internal_error",
  category: "internal",
  retryable: true,
  userMessage: "桌面桥接调用失败，请稍后重试。",
};

function call<T>(invoke: BridgeInvoke, capability: BridgeCapability): Promise<BridgeResult<T>> {
  return invoke(BRIDGE_CHANNEL, capability).then(
    (result) => result as BridgeResult<T>,
    () => ({ ok: false, error: internalError }) as BridgeResult<T>,
  );
}

export function createTutorailBridge(invoke: BridgeInvoke): TutorailBridge {
  return {
    getAppInfo: () => call<AppInfo>(invoke, "app.getInfo"),
    getServiceStatus: () => call<ServiceStatus>(invoke, "runtime.getStatus"),
  };
}

if (contextBridge !== undefined) {
  contextBridge.exposeInMainWorld(
    BRIDGE_GLOBAL_NAME,
    createTutorailBridge((channel, capability) => ipcRenderer.invoke(channel, capability)),
  );
}
