// anbindung an einen entfernten daemon per ssh: der lokale ssh-prozess traegt das
// neueline-json-protokoll ueber stdin/stdout, auf dem server vermittelt
// `spinshell daemon stdio` zwischen ssh und dem lokalen daemon-socket.

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { Duplex } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import {
  DaemonConnection,
  type DaemonConnectionOptions,
} from "./connection";
import type { DaemonMode } from "./protocol";

export const REMOTE_COMMAND_ENV = "SPINSHELL_REMOTE_COMMAND";
const DEFAULT_REMOTE_TIMEOUT_MS = 15_000;
const FAILURE_WAIT_MS = 500;
const MAX_STDERR_CHARS = 16 * 1024;
const MAX_FAILURE_TEXT_CHARS = 500;
const TARGET_PATTERN = /^[A-Za-z0-9._%+:@[\]-]+$/;

export function normalizeRemoteTarget(value: string): string {
  const target = value;
  if (target.length === 0) throw new Error("missing remote target");
  if (target.startsWith("-")) {
    throw new Error("remote target must not start with '-'");
  }
  if (/\s/.test(target)) {
    throw new Error("remote target must not contain whitespace");
  }
  if (!TARGET_PATTERN.test(target)) {
    throw new Error("remote target contains unsupported characters");
  }
  const parts = target.split("@");
  if (parts.length > 2 || parts.some((part) => part.length === 0)) {
    throw new Error("remote target must be [user@]host");
  }
  return target;
}

export interface RemoteEnvironment {
  [key: string]: string | undefined;
}

export interface RemoteCommandOptions {
  env?: RemoteEnvironment;
}

export function buildRemoteShellCommand(
  spinshellArgs: readonly string[],
  options: RemoteCommandOptions = {},
): string {
  const argsText = spinshellArgs.join(" ");
  const env = options.env ?? process.env;
  const override = env[REMOTE_COMMAND_ENV]?.trim();
  if (override) {
    return argsText.length > 0 ? `${override} ${argsText}` : override;
  }
  const run = (binary: string) =>
    argsText.length > 0 ? `exec ${binary} ${argsText}` : `exec ${binary}`;
  const lines = [
    `if command -v spinshell >/dev/null 2>&1; then ${run("spinshell")}; fi`,
    `if [ -x "$HOME/.local/bin/spinshell" ]; then ${run('"$HOME/.local/bin/spinshell"')}; fi`,
    `echo "spinshell not found on remote host (install it or set ${REMOTE_COMMAND_ENV})" >&2`,
    "exit 127",
  ];
  return lines.join("; ");
}

export function buildSshArgs(target: string, remoteCommand: string): string[] {
  const normalized = normalizeRemoteTarget(target);
  return ["-T", "-o", "BatchMode=yes", normalized, remoteCommand];
}

export function sanitizeRemoteError(value: string): string {
  const cleaned = value
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b[@-_]/g, "")
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join(" ");
  if (cleaned.length <= MAX_FAILURE_TEXT_CHARS) return cleaned;
  return cleaned.slice(-MAX_FAILURE_TEXT_CHARS);
}

export interface RemoteSpawnOptions {
  env: NodeJS.ProcessEnv;
  windowsHide: boolean;
}

export type RemoteProcessSpawner = (
  command: string,
  args: readonly string[],
  options: RemoteSpawnOptions,
) => ChildProcessWithoutNullStreams;

const defaultRemoteSpawn: RemoteProcessSpawner = (command, args, options) =>
  spawn(command, [...args], {
    stdio: ["pipe", "pipe", "pipe"],
    env: options.env,
    windowsHide: options.windowsHide,
  });

interface RemoteTransport {
  stream: Duplex;
  stderr(): string;
  spawnError(): Error | null;
  waitForExit(timeoutMs: number): Promise<void>;
}

class RemoteDuplex extends Duplex {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly stderrDecoder = new StringDecoder("utf8");
  private stderrBuffer = "";
  private spawnFailure: Error | null = null;
  private exited = false;
  private pushedEof = false;
  private readonly exitWaiters = new Set<() => void>();

  constructor(child: ChildProcessWithoutNullStreams) {
    super();
    this.child = child;

    child.stdout.on("data", (chunk: Buffer) => {
      if (this.destroyed) return;
      if (!this.push(chunk)) child.stdout.pause();
    });
    child.stdout.on("end", () => {
      this.endReadable();
    });
    child.stdout.on("error", (error) => {
      if (!this.destroyed) this.destroy(error);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      this.appendStderr(this.stderrDecoder.write(chunk));
    });
    child.stderr.on("error", () => {});
    child.stderr.on("end", () => {
      const rest = this.stderrDecoder.end();
      if (rest.length > 0) this.appendStderr(rest);
    });
    child.stdin.on("error", (error) => {
      if (!this.destroyed && !this.writableEnded) this.destroy(error);
    });
    child.on("error", (error) => {
      this.spawnFailure = error;
      this.markExited();
      if (!this.destroyed) this.destroy(error);
    });
    child.on("close", () => {
      this.markExited();
      this.endReadable();
      if (!this.destroyed) this.destroy();
    });
  }

  private appendStderr(text: string): void {
    this.stderrBuffer += text;
    if (this.stderrBuffer.length > MAX_STDERR_CHARS) {
      this.stderrBuffer = this.stderrBuffer.slice(-MAX_STDERR_CHARS);
    }
  }

  private endReadable(): void {
    if (this.pushedEof || this.destroyed) return;
    this.pushedEof = true;
    this.push(null);
  }

  private markExited(): void {
    if (this.exited) return;
    this.exited = true;
    for (const waiter of [...this.exitWaiters]) waiter();
    this.exitWaiters.clear();
  }

  stderr(): string {
    return this.stderrBuffer;
  }

  spawnError(): Error | null {
    return this.spawnFailure;
  }

  waitForExit(timeoutMs: number): Promise<void> {
    if (this.exited) return Promise.resolve();
    return new Promise((resolveWait) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = () => {
        if (timer !== null) clearTimeout(timer);
        this.exitWaiters.delete(finish);
        resolveWait();
      };
      timer = setTimeout(finish, timeoutMs);
      this.exitWaiters.add(finish);
    });
  }

  override _read(): void {
    this.child.stdout.resume();
  }

  override _write(
    chunk: Buffer | string,
    encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    if (this.destroyed || this.child.stdin.destroyed) {
      callback(new Error("remote connection is closed"));
      return;
    }
    if (this.child.stdin.writableEnded) {
      callback(new Error("remote connection is closed"));
      return;
    }
    try {
      this.child.stdin.write(chunk, encoding, (error) => {
        callback(error ?? undefined);
      });
    } catch (error) {
      callback(error instanceof Error ? error : undefined);
    }
  }

  override _final(callback: (error?: Error | null) => void): void {
    if (this.child.stdin.destroyed || this.child.stdin.writableEnded) {
      callback();
      return;
    }
    try {
      this.child.stdin.end(() => callback());
    } catch (error) {
      callback(error instanceof Error ? error : undefined);
    }
  }

  override _destroy(
    error: Error | null,
    callback: (error?: Error | null) => void,
  ): void {
    if (
      !this.exited &&
      this.child.exitCode === null &&
      this.child.signalCode === null
    ) {
      try {
        this.child.kill();
      } catch {
      }
    }
    callback(error);
  }
}

function createRemoteTransport(
  spawnImpl: RemoteProcessSpawner,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): RemoteTransport {
  const child = spawnImpl("ssh", args, {
    env,
    windowsHide: true,
  });
  const stream = new RemoteDuplex(child);
  // der transport wird auch waehrend des handshakes verworfen; ein fehlendes
  // fehler-listener wuerde den prozess sonst mit einem unbehandelten error beenden.
  stream.on("error", () => {});
  return {
    stream,
    stderr: () => stream.stderr(),
    spawnError: () => stream.spawnError(),
    waitForExit: (timeoutMs) => stream.waitForExit(timeoutMs),
  };
}

function failureText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface RemoteConnectionOptions extends DaemonConnectionOptions {
  env?: RemoteEnvironment;
  spawnImpl?: RemoteProcessSpawner;
}

export async function connectRemoteDaemon(
  target: string,
  mode: DaemonMode,
  options: RemoteConnectionOptions = {},
): Promise<DaemonConnection> {
  const normalized = normalizeRemoteTarget(target);
  const env = options.env ?? process.env;
  const remoteCommand = buildRemoteShellCommand(["daemon", "stdio"], { env });
  const sshArgs = buildSshArgs(normalized, remoteCommand);
  const spawnImpl = options.spawnImpl ?? defaultRemoteSpawn;

  let transport: RemoteTransport;
  try {
    transport = createRemoteTransport(spawnImpl, sshArgs, env);
  } catch (error) {
    throw new Error(`could not start ssh: ${failureText(error)}`);
  }

  try {
    return await DaemonConnection.connectTransport(transport.stream, mode, {
      timeoutMs: options.timeoutMs ?? DEFAULT_REMOTE_TIMEOUT_MS,
      ...(options.resume !== undefined ? { resume: options.resume } : {}),
      ...(options.select !== undefined ? { select: options.select } : {}),
    });
  } catch (error) {
    await transport.waitForExit(FAILURE_WAIT_MS);
    const detail =
      sanitizeRemoteError(transport.stderr()) ||
      (transport.spawnError() !== null
        ? sanitizeRemoteError(failureText(transport.spawnError()))
        : "");
    const message = failureText(error);
    throw new Error(detail.length > 0 ? `${message}: ${detail}` : message);
  }
}

export function runRemoteCommand(
  target: string,
  spinshellArgs: readonly string[],
  options: RemoteCommandOptions = {},
): Promise<number> {
  const normalized = normalizeRemoteTarget(target);
  const env = options.env ?? process.env;
  const remoteCommand = buildRemoteShellCommand(spinshellArgs, { env });
  const sshArgs = buildSshArgs(normalized, remoteCommand);
  return new Promise((resolveRun, rejectRun) => {
    let child: ChildProcessWithoutNullStreams | ReturnType<typeof spawn>;
    try {
      child = spawn("ssh", sshArgs, {
        stdio: "inherit",
        env: process.env,
      });
    } catch (error) {
      rejectRun(new Error(failureText(error)));
      return;
    }
    let settled = false;
    const finish = (code: number) => {
      if (settled) return;
      settled = true;
      resolveRun(code);
    };
    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      rejectRun(new Error(failureText(error)));
    });
    child.once("exit", (code) => {
      finish(code ?? 1);
    });
  });
}
