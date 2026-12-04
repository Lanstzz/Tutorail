import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { app, BrowserWindow, dialog, utilityProcess } from "electron";
import { createBeforeQuitHandler } from "./exit-coordinator";
import { createServiceSupervisor } from "./service-supervisor";
import { errorMessage } from "../src/shared/contracts/service-protocol";

let serviceBaseUrl: string | undefined;
let serviceSupervisor: ReturnType<typeof createServiceSupervisor> | undefined;
let isShuttingDown = false;
let serviceFailureReported = false;
const isWindowSmoke = process.env.TUTORAIL_ELECTRON_SMOKE === "1";

function reportMainProcessError(title: string, error: unknown): void {
  console.error(title, error);
  if (!isWindowSmoke) {
    dialog.showErrorBox(title, errorMessage(error));
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForServiceHealth(baseUrl: string, serviceToken: string): Promise<void> {
  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        headers: {
          origin: baseUrl,
          "x-tutorail-capability": serviceToken,
        },
        signal: AbortSignal.timeout(1_000),
      });

      if (response.ok) {
        const status = (await response.json()) as {
          status?: unknown;
          database?: unknown;
          schemaVersion?: unknown;
        };

        if (
          status.status === "ready" &&
          status.database === "ready" &&
          Number.isInteger(status.schemaVersion)
        ) {
          return;
        }
      }
    } catch {
      if (isShuttingDown) {
        throw new Error("Tutorail 正在退出");
      }
    }

    await delay(150);
  }

  throw new Error("本机服务在 30 秒内未就绪");
}

async function openMainWindow(baseUrl: string): Promise<void> {
  const window = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 600,
    show: false,
    backgroundColor: "#f4f5f3",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, targetUrl) => {
    if (new URL(targetUrl).origin !== new URL(baseUrl).origin) {
      event.preventDefault();
    }
  });
  window.once("ready-to-show", () => {
    window.show();
    if (isWindowSmoke) {
      console.log("[window-smoke] window shown");
      setTimeout(() => window.close(), 250);
    }
  });
  await window.loadURL(baseUrl);
}

async function startApplication(): Promise<void> {
  const appRoot = app.getAppPath();
  const databasePath = join(app.getPath("userData"), "tutorail.sqlite");
  const serviceToken = randomBytes(32).toString("hex");

  serviceSupervisor = createServiceSupervisor({
    utilityProcess,
    scriptPath: join(appRoot, "dist", "service", "server.js"),
    cwd: appRoot,
    env: {
      ...process.env,
      NODE_ENV: app.isPackaged ? "production" : "development",
      TUTORAIL_APP_ROOT: appRoot,
      TUTORAIL_DATABASE_PATH: databasePath,
      TUTORAIL_SERVICE_TOKEN: serviceToken,
    },
  });

  serviceSupervisor.onExit((code) => {
    if (isShuttingDown || serviceFailureReported) {
      return;
    }

    reportMainProcessError(
      "本机服务意外退出",
      new Error(`Tutorail 本机服务已退出，退出码 ${code}。`),
    );
    app.quit();
  });

  serviceSupervisor.onError((error) => {
    serviceFailureReported = true;
    reportMainProcessError("本机服务发生错误", error);
    app.quit();
  });

  const service = await serviceSupervisor.start();
  serviceBaseUrl = service.baseUrl;
  await waitForServiceHealth(service.baseUrl, serviceToken);
  await openMainWindow(service.baseUrl);
}

app.on(
  "before-quit",
  createBeforeQuitHandler({
    stopService: () => serviceSupervisor?.stop(),
    quit: () => app.quit(),
    reportError: (error) => reportMainProcessError("退出本机服务失败", error),
    onShutdownStarted: () => {
      isShuttingDown = true;
    },
  }),
);

app.on("activate", () => {
  if (serviceBaseUrl && BrowserWindow.getAllWindows().length === 0) {
    openMainWindow(serviceBaseUrl).catch((error: unknown) => {
      reportMainProcessError("重新打开 Tutorail 窗口失败", error);
    });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.whenReady().then(() => startApplication()).catch((error: unknown) => {
  if (!isShuttingDown) {
    reportMainProcessError("Tutorail 启动失败", error);
  }

  app.quit();
});
