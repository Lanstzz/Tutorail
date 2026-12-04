import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import next from "next";
import { openLearningLibrary } from "../src/server/learning/learning-library";
import { errorMessage, isShutdownMessage } from "../src/shared/contracts/service-protocol";

type StartServiceOptions = {
  appRoot: string;
  databasePath: string;
  serviceToken: string;
  dev: boolean;
  host?: string;
  port?: number;
};

type LocalService = {
  baseUrl: string;
  close(): Promise<void>;
};

function tokenMatches(expectedToken: string, providedToken: string | undefined): boolean {
  if (!providedToken) {
    return false;
  }

  const expected = Buffer.from(expectedToken, "utf8");
  const provided = Buffer.from(providedToken, "utf8");
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

function rejectRequest(response: import("node:http").ServerResponse, code: string): void {
  response.statusCode = 403;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.end(JSON.stringify({ code }));
}

async function closeServiceResources(
  server: ReturnType<typeof createServer> | undefined,
  nextApp: ReturnType<typeof next> | undefined,
  learningLibrary: ReturnType<typeof openLearningLibrary>,
): Promise<void> {
  try {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  } finally {
    try {
      await nextApp?.close();
    } finally {
      learningLibrary.close();
    }
  }
}

export async function startService(options: StartServiceOptions): Promise<LocalService> {
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 0;

  if (!options.serviceToken) {
    throw new Error("A service capability token is required");
  }

  const learningLibrary = openLearningLibrary(options.databasePath);
  let nextApp: ReturnType<typeof next> | undefined;
  let server: ReturnType<typeof createServer> | undefined;

  try {
    process.env.TUTORAIL_SCHEMA_VERSION = String(learningLibrary.schemaVersion);
    nextApp = next({
      dev: options.dev,
      dir: options.appRoot,
      hostname: host,
      port: requestedPort,
    });
    await nextApp.prepare();

    const requestHandler = nextApp.getRequestHandler();
    let baseUrl = "";

    server = createServer((request, response) => {
      const expectedHost = new URL(baseUrl).host;
      const origin = request.headers.origin;
      const requestUrl = new URL(request.url ?? "/", baseUrl);
      const isApiRequest = requestUrl.pathname.startsWith("/api/");
      const isUnsafeMethod = !["GET", "HEAD", "OPTIONS"].includes(request.method ?? "GET");

      if (
        request.headers.host !== expectedHost ||
        (origin !== undefined && origin !== baseUrl) ||
        (isApiRequest && isUnsafeMethod && origin !== baseUrl)
      ) {
        rejectRequest(response, "origin_forbidden");
        return;
      }

      if (
        isApiRequest &&
        (typeof request.headers["x-tutorail-capability"] !== "string" ||
          !tokenMatches(options.serviceToken, request.headers["x-tutorail-capability"]))
      ) {
        rejectRequest(response, "capability_denied");
        return;
      }

      void requestHandler(request, response).catch((error: unknown) => {
        if (!response.headersSent) {
          response.statusCode = 500;
          response.end();
        }

        console.error(error);
      });
    });

    await new Promise<void>((resolve, reject) => {
      const handleError = (error: Error) => reject(error);
      server?.once("error", handleError);
      server?.listen(requestedPort, host, () => {
        server?.off("error", handleError);
        resolve();
      });
    });

    const address = server.address() as AddressInfo;
    baseUrl = `http://${host}:${address.port}`;

    let closePromise: Promise<void> | undefined;
    return {
      baseUrl,
      close(): Promise<void> {
        if (!closePromise) {
          closePromise = closeServiceResources(server, nextApp, learningLibrary);
        }

        return closePromise;
      },
    };
  } catch (error) {
    await closeServiceResources(server, nextApp, learningLibrary);
    throw error;
  }
}

type ParentPort = {
  on(event: "message", listener: (event: MessageEvent) => void): void;
  postMessage(message: unknown): void;
};

function reportServiceError(parentPort: ParentPort | undefined, error: unknown): void {
  console.error(error);
  parentPort?.postMessage({ type: "error", message: errorMessage(error) });
}

async function runUtilityProcess(): Promise<void> {
  const parentPort = (process as NodeJS.Process & { parentPort?: ParentPort }).parentPort;

  if (!parentPort) {
    throw new Error("The local service must run as an Electron utility process");
  }

  const databasePath = process.env.TUTORAIL_DATABASE_PATH;
  const serviceToken = process.env.TUTORAIL_SERVICE_TOKEN;
  const appRoot = process.env.TUTORAIL_APP_ROOT;

  if (!databasePath || !serviceToken || !appRoot) {
    throw new Error("The local service is missing required startup configuration");
  }

  const service = await startService({
    appRoot,
    databasePath,
    serviceToken,
    dev: process.env.NODE_ENV !== "production",
  });

  parentPort.postMessage({ type: "ready", port: Number(new URL(service.baseUrl).port) });
  parentPort.on("message", (event) => {
    if (!isShutdownMessage(event.data)) {
      return;
    }

    service.close().then(
      () => parentPort.postMessage({ type: "closed" }),
      (error: unknown) => reportServiceError(parentPort, error),
    );
  });
}

if (require.main === module) {
  runUtilityProcess().catch((error: unknown) => {
    const parentPort = (process as NodeJS.Process & { parentPort?: ParentPort }).parentPort;
    reportServiceError(parentPort, error);
  });
}
