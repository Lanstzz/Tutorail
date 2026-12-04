import {
  isBridgeCapability,
  type AppInfo,
  type BridgeResult,
  type ServiceStatus,
} from "../src/shared/contracts/desktop-bridge";
import { isServiceOrigin } from "./service-origin";

type DesktopBridgeOptions = {
  appInfo: AppInfo;
  serviceOrigin: string;
  getServiceStatus: () => ServiceStatus;
};

const capabilityDenied = {
  code: "capability_denied",
  category: "permission",
  retryable: false,
  userMessage: "桌面桥接拒绝了这次调用。",
} as const;

const internalError = {
  code: "internal_error",
  category: "internal",
  retryable: false,
  userMessage: "桌面桥接发生内部错误，请重新启动应用。",
} as const;

export function createDesktopBridge(options: DesktopBridgeOptions) {
  return {
    async invoke(capability: unknown, senderUrl: string): Promise<BridgeResult<unknown>> {
      if (!isServiceOrigin(senderUrl, options.serviceOrigin) || !isBridgeCapability(capability)) {
        return { ok: false, error: capabilityDenied };
      }

      try {
        switch (capability) {
          case "app.getInfo":
            return { ok: true, value: options.appInfo };
          case "runtime.getStatus":
            return { ok: true, value: options.getServiceStatus() };
        }
      } catch {
        return { ok: false, error: internalError };
      }
    },
  };
}
