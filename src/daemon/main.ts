// einstieg des hintergrund-daemons (spinshell --daemon), laeuft abgekoppelt ohne
// terminal. auf unix ignoriert er sighup/sigpipe, damit das schliessen des terminals
// nur die tui trennt; sigint/sigterm beenden ihn sauber (logout + aufraeumen).

import { resolveDaemonEndpoint } from "./endpoint";
import {
  DaemonAlreadyRunningError,
  startDaemonServer,
  type DaemonServerOptions,
} from "./server";

export interface RunDaemonOptions {
  endpoint?: string;
  clientFactory?: DaemonServerOptions["clientFactory"];
  idleTimeoutMs?: DaemonServerOptions["idleTimeoutMs"];
}

function ignoreSignal(signal: NodeJS.Signals): void {
  try {
    process.on(signal, () => {});
  } catch {
  }
}

export async function runDaemon(options: RunDaemonOptions = {}): Promise<number> {
  const endpoint = options.endpoint ?? resolveDaemonEndpoint();
  if (process.platform !== "win32") {
    ignoreSignal("SIGHUP");
    ignoreSignal("SIGPIPE");
  }

  let server: Awaited<ReturnType<typeof startDaemonServer>>;
  try {
    const serverOptions: DaemonServerOptions = { endpoint };
    if (options.clientFactory) serverOptions.clientFactory = options.clientFactory;
    if (options.idleTimeoutMs !== undefined) {
      serverOptions.idleTimeoutMs = options.idleTimeoutMs;
    }
    server = await startDaemonServer(serverOptions);
  } catch (error) {
    if (error instanceof DaemonAlreadyRunningError) return 0;
    return 1;
  }

  const requestStop = () => {
    void server.stop();
  };
  const stopSignals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
  for (const signal of stopSignals) {
    try {
      process.on(signal, requestStop);
    } catch {
    }
  }
  try {
    await server.stopped;
    return 0;
  } finally {
    for (const signal of stopSignals) {
      try {
        process.off(signal, requestStop);
      } catch {
      }
    }
  }
}
