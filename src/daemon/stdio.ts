// interner stdio-proxy fuer `spinshell daemon stdio`: verbindet stdin/stdout
// (vom lokalen ssh-prozess) roh mit dem daemon-socket auf dem server und startet
// den daemon bei bedarf. stdout gehoert ausschliesslich dem protokoll; meldungen
// gehen nur auf stderr.

import { connect, type Socket } from "node:net";
import type { Readable, Writable } from "node:stream";
import { spawnDaemonProcess } from "./connection";
import { resolveDaemonEndpoint } from "./endpoint";

const RETRY_DELAY_MS = 50;
const RETRY_TIMEOUT_MS = 5_000;
const FLUSH_TIMEOUT_MS = 1_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function connectSocketOnce(endpoint: string, timeoutMs: number): Promise<Socket> {
  return new Promise((resolveConnect, rejectConnect) => {
    const socket = connect(endpoint);
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      socket.off("connect", onConnect);
      socket.off("error", onError);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) {
        socket.destroy();
        rejectConnect(error);
        return;
      }
      socket.on("error", () => {});
      resolveConnect(socket);
    };
    const onConnect = () => {
      finish();
    };
    const onError = (error: Error) => {
      finish(error);
    };
    const timer = setTimeout(() => {
      finish(new Error("daemon connection timed out"));
    }, timeoutMs);
    timer.unref?.();
    socket.once("connect", onConnect);
    socket.once("error", onError);
  });
}

async function openDaemonSocket(
  endpoint: string,
  options: {
    autoStart: boolean;
    spawnDaemon: () => void;
  },
): Promise<Socket> {
  try {
    return await connectSocketOnce(endpoint, 500);
  } catch (firstError) {
    if (!options.autoStart) throw firstError;
    try {
      options.spawnDaemon();
    } catch {
      throw new Error("could not start the background daemon");
    }
    const deadline = Date.now() + RETRY_TIMEOUT_MS;
    let lastError = firstError;
    while (Date.now() < deadline) {
      try {
        return await connectSocketOnce(endpoint, 250);
      } catch (error) {
        lastError = error;
        await sleep(RETRY_DELAY_MS);
      }
    }
    throw lastError;
  }
}

export interface RunDaemonStdioOptions {
  endpoint?: string;
  autoStart?: boolean;
  spawnDaemon?: () => void;
  input?: Readable;
  output?: Writable;
  errorOutput?: Writable;
}

export async function runDaemonStdio(
  options: RunDaemonStdioOptions = {},
): Promise<number> {
  const endpoint = options.endpoint ?? resolveDaemonEndpoint();
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const errorOutput = options.errorOutput ?? process.stderr;

  let socket: Socket;
  try {
    socket = await openDaemonSocket(endpoint, {
      autoStart: options.autoStart ?? true,
      spawnDaemon: options.spawnDaemon ?? (() => spawnDaemonProcess()),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "connection failed";
    errorOutput.write(
      `Could not connect to the background daemon (${reason}).\n`,
    );
    return 1;
  }

  return new Promise<number>((resolveRun) => {
    let finished = false;
    let finishing = false;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;

    const onInputData = (chunk: Buffer | string) => {
      if (finished || socket.destroyed) return;
      try {
        if (!socket.write(chunk)) input.pause();
      } catch {
      }
    };
    const onInputEnd = () => {
      if (finished || socket.destroyed) return;
      try {
        socket.end();
      } catch {
      }
    };
    const onInputError = () => {
      if (finished) return;
      socket.destroy();
      finishAfterFlush(0);
    };
    const onSocketDrain = () => {
      if (!finished) input.resume();
    };
    const onSocketData = (chunk: Buffer) => {
      if (finished) return;
      try {
        if (!output.write(chunk)) socket.pause();
      } catch {
      }
    };
    const onOutputDrain = () => {
      if (!finished && !socket.destroyed) socket.resume();
    };
    const onOutputError = () => {
      if (finished) return;
      socket.destroy();
      finish(0);
    };
    const onSocketError = () => {
      if (finished) return;
      errorOutput.write("Connection to the background daemon failed.\n");
      finishAfterFlush(1);
    };
    const onSocketEnd = () => {
      finishAfterFlush(0);
    };
    const onSignal = () => {
      if (finished) return;
      socket.destroy();
      finish(0);
    };

    const cleanup = () => {
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      input.off("data", onInputData);
      input.off("end", onInputEnd);
      input.off("error", onInputError);
      output.off("drain", onOutputDrain);
      output.off("error", onOutputError);
      socket.off("drain", onSocketDrain);
      socket.off("data", onSocketData);
      socket.off("error", onSocketError);
      socket.off("end", onSocketEnd);
      socket.off("close", onSocketEnd);
      process.off("SIGINT", onSignal);
      process.off("SIGTERM", onSignal);
      process.off("SIGHUP", onSignal);
    };

    const finish = (code: number) => {
      if (finished) return;
      finished = true;
      cleanup();
      input.pause();
      if (!socket.destroyed) socket.destroy();
      resolveRun(code);
    };

    const finishAfterFlush = (code: number) => {
      if (finished || finishing) return;
      finishing = true;
      input.pause();
      socket.pause();
      let completed = false;
      const complete = () => {
        if (completed) return;
        completed = true;
        if (flushTimer !== null) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        finish(code);
      };
      flushTimer = setTimeout(complete, FLUSH_TIMEOUT_MS);
      flushTimer.unref?.();
      try {
        output.write("", complete);
      } catch {
        complete();
      }
    };

    input.on("data", onInputData);
    input.on("end", onInputEnd);
    input.on("error", onInputError);
    output.on("drain", onOutputDrain);
    output.on("error", onOutputError);
    socket.on("drain", onSocketDrain);
    socket.on("data", onSocketData);
    socket.on("error", onSocketError);
    socket.on("end", onSocketEnd);
    socket.on("close", onSocketEnd);
    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);
    process.on("SIGHUP", onSignal);

    input.resume();
  });
}
