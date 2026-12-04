import { isServiceMessage, type ServiceMessage } from "../src/shared/contracts/service-protocol";

type ServiceProcess = {
  on(event: "message", listener: (message: unknown) => void): ServiceProcess;
  once(event: "exit", listener: (code: number) => void): ServiceProcess;
  postMessage(message: unknown): void;
  kill(): void;
};

type UtilityProcessForkOptions = {
  cwd: string;
  env: NodeJS.ProcessEnv;
  serviceName: string;
  stdio: "inherit";
};

type UtilityProcessHost = {
  fork(scriptPath: string, args: string[], options: UtilityProcessForkOptions): ServiceProcess;
};

type ServiceSupervisorOptions = {
  utilityProcess: UtilityProcessHost;
  scriptPath: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  startupTimeoutMs?: number;
  shutdownTimeoutMs?: number;
};

export function createServiceSupervisor(options: ServiceSupervisorOptions) {
  const startupTimeoutMs = options.startupTimeoutMs ?? 30_000;
  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? 5_000;
  const exitListeners = new Set<(code: number) => void>();
  const errorListeners = new Set<(error: Error) => void>();
  let child: ServiceProcess | null = null;
  let exitCode: number | undefined;
  let ready = false;
  let startupFailure = false;
  let intentionalStop = false;
  let startPromise: Promise<{ baseUrl: string }> | null = null;
  let stopPromise: Promise<void> | null = null;
  let resolveStop: (() => void) | null = null;

  function start(): Promise<{ baseUrl: string }> {
    if (startPromise) {
      return startPromise;
    }

    child = options.utilityProcess.fork(options.scriptPath, [], {
      cwd: options.cwd,
      env: options.env,
      serviceName: "Tutorail local service",
      stdio: "inherit",
    });

    const serviceProcess = child;

    startPromise = new Promise((resolve, reject) => {
      let settled = false;
      const startupTimer = setTimeout(() => {
        if (settled) {
          return;
        }

        settled = true;
        startupFailure = true;
        intentionalStop = true;
        serviceProcess.kill();
        reject(new Error("The local service did not become ready before the startup timeout"));
      }, startupTimeoutMs);

      const handleMessage = (message: unknown) => {
        if (!isServiceMessage(message)) {
          return;
        }

        if (message.type === "ready" && !settled) {
          if (!Number.isInteger(message.port) || message.port < 1 || message.port > 65_535) {
            settled = true;
            startupFailure = true;
            clearTimeout(startupTimer);
            serviceProcess.kill();
            reject(new Error("The local service returned an invalid port"));
            return;
          }

          settled = true;
          ready = true;
          clearTimeout(startupTimer);
          resolve({ baseUrl: `http://127.0.0.1:${message.port}` });
        }

        if (message.type === "error") {
          const error = new Error(message.message);

          if (!settled) {
            settled = true;
            startupFailure = true;
            intentionalStop = true;
            clearTimeout(startupTimer);
            serviceProcess.kill();
            reject(error);
            return;
          }

          for (const listener of errorListeners) {
            listener(error);
          }

          serviceProcess.kill();
          return;
        }

        if (message.type === "closed") {
          resolveStop?.();
          child?.kill();
        }
      };

      serviceProcess.on("message", handleMessage);
      serviceProcess.once("exit", (code) => {
        exitCode = code;

        if (!settled) {
          settled = true;
          clearTimeout(startupTimer);
          reject(new Error(`The local service exited before becoming ready with code ${code}`));
        }

        resolveStop?.();

        if (!intentionalStop && ready) {
          for (const listener of exitListeners) {
            listener(code);
          }
        }
      });
    });

    return startPromise;
  }

  function stop(): Promise<void> {
    if (!child || exitCode !== undefined || (startupFailure && !ready)) {
      return Promise.resolve();
    }

    if (stopPromise) {
      return stopPromise;
    }

    intentionalStop = true;
    stopPromise = new Promise((resolve) => {
      let complete = false;
      const shutdownTimer = setTimeout(() => {
        if (complete) {
          return;
        }

        complete = true;
        child?.kill();
        resolve();
      }, shutdownTimeoutMs);

      resolveStop = () => {
        if (complete) {
          return;
        }

        complete = true;
        clearTimeout(shutdownTimer);
        resolve();
      };

      child?.postMessage({ type: "shutdown" });
    });

    return stopPromise;
  }

  function onExit(listener: (code: number) => void): () => void {
    exitListeners.add(listener);
    return () => exitListeners.delete(listener);
  }

  function onError(listener: (error: Error) => void): () => void {
    errorListeners.add(listener);
    return () => errorListeners.delete(listener);
  }

  return { start, stop, onExit, onError };
}
