type BeforeQuitEvent = {
  preventDefault(): void;
};

type ExitCoordinatorOptions = {
  stopService(): Promise<void> | undefined;
  quit(): void;
  reportError(error: unknown): void;
  onShutdownStarted(): void;
};

export function createBeforeQuitHandler(options: ExitCoordinatorOptions) {
  let serviceStopPromise: Promise<void> | undefined;
  let shutdownComplete = false;

  return (event: BeforeQuitEvent): void => {
    if (shutdownComplete) {
      return;
    }

    if (serviceStopPromise) {
      event.preventDefault();
      return;
    }

    const stopPromise = options.stopService();
    if (!stopPromise) {
      return;
    }

    serviceStopPromise = stopPromise;
    event.preventDefault();
    options.onShutdownStarted();

    serviceStopPromise.then(
      () => {
        shutdownComplete = true;
        options.quit();
      },
      (error: unknown) => {
        options.reportError(error);
        shutdownComplete = true;
        options.quit();
      },
    );
  };
}
