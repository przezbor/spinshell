
import { existsSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { resolve } from "node:path";
import type { Duplex } from "node:stream";
import {
  DAEMON_PROTOCOL_VERSION,
  encodeDaemonMessage,
  isRecord,
  type CommandMessage,
  type DaemonAction,
  type DaemonClientMessage,
  type DaemonMessage,
  type DaemonMode,
  type StateMessage,
  type WelcomeMessage,
} from "./protocol";
import type { ChatState } from "../spinchat/chat/client";
import { applyStateDelta } from "./stateDelta";

const MAX_BUFFER_CHARS = 32 * 1024 * 1024;

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function connectSocket(endpoint: string, timeoutMs: number): Promise<Socket> {
  return new Promise((resolveConnect, rejectConnect) => {
    const socket = connect(endpoint);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      socket.destroy();
      rejectConnect(new Error("daemon connection timed out"));
    }, timeoutMs);
    timer.unref?.();

    const cleanup = () => {
      clearTimeout(timer);
      socket.off("connect", onConnect);
      socket.off("error", onError);
    };
    const onConnect = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolveConnect(socket);
    };
    const onError = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      socket.destroy();
      rejectConnect(error);
    };
    socket.once("connect", onConnect);
    socket.once("error", onError);
  });
}

export interface DaemonConnectionOptions {
  timeoutMs?: number;
  resume?: boolean;
  select?: string;
}

export class DaemonConnection {
  readonly welcome: WelcomeMessage;
  private readonly socket: Duplex;
  private buffer = "";
  private nextRequestId = 0;
  private closed = false;
  private locallyClosed = false;
  private readonly pending = new Map<
    string,
    {
      resolve(value: unknown): void;
      reject(error: Error): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private readonly stateListeners = new Set<(message: StateMessage) => void>();
  private readonly shutdownListeners = new Set<() => void>();
  private readonly closeListeners = new Set<() => void>();
  private latestState: ChatState | null = null;

  private constructor(socket: Duplex, welcome: WelcomeMessage) {
    this.socket = socket;
    this.welcome = welcome;
    if (welcome.state) this.latestState = welcome.state;
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string | Buffer) => {
      this.handleData(typeof chunk === "string" ? chunk : chunk.toString("utf8"));
    });
    socket.on("error", () => {
    });
    socket.on("close", () => {
      this.handleClose();
    });
  }

  static async connect(
    endpoint: string,
    mode: DaemonMode,
    options: DaemonConnectionOptions = {},
  ): Promise<DaemonConnection> {
    const timeoutMs = options.timeoutMs ?? 5_000;
    const socket = await connectSocket(endpoint, timeoutMs);
    return DaemonConnection.connectTransport(socket, mode, options);
  }

  static async connectTransport(
    socket: Duplex,
    mode: DaemonMode,
    options: DaemonConnectionOptions = {},
  ): Promise<DaemonConnection> {
    const timeoutMs = options.timeoutMs ?? 5_000;
    const startedAt = Date.now();
    let welcome: WelcomeMessage | null = null;
    let welcomeResolve: ((message: WelcomeMessage) => void) | null = null;
    let welcomeReject: ((error: Error) => void) | null = null;
    let welcomeTimer: ReturnType<typeof setTimeout> | null = null;

    const welcomePromise = new Promise<WelcomeMessage>((resolveWelcome, rejectWelcome) => {
      welcomeResolve = resolveWelcome;
      welcomeReject = rejectWelcome;
    });
    const remaining = Math.max(50, timeoutMs - (Date.now() - startedAt));
    welcomeTimer = setTimeout(() => {
      welcomeTimer = null;
      welcomeReject?.(new Error("daemon handshake timed out"));
      socket.destroy();
    }, remaining);
    welcomeTimer.unref?.();

    let handshakeSettled = false;
    const deliverWelcome = (message: WelcomeMessage) => {
      if (handshakeSettled) return;
      handshakeSettled = true;
      if (welcomeTimer) {
        clearTimeout(welcomeTimer);
        welcomeTimer = null;
      }
      welcome = message;
      welcomeResolve?.(message);
    };

    let buffer = "";
    const onData = (chunk: string | Buffer) => {
      // daten nach dem welcome (z. b. state-push im selben chunk) nicht verwerfen,
      // sondern fuer die spaetere verbindung aufheben.
      buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
      if (handshakeSettled) return;
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (!line.trim()) {
          newline = buffer.indexOf("\n");
          continue;
        }
        try {
          const parsed: unknown = JSON.parse(line);
          if (isRecord(parsed) && parsed["type"] === "welcome") {
            deliverWelcome(parsed as unknown as WelcomeMessage);
            return;
          }
        } catch {
          break;
        }
        newline = buffer.indexOf("\n");
      }
    };
    const onClose = () => {
      if (handshakeSettled) return;
      handshakeSettled = true;
      if (welcomeTimer) clearTimeout(welcomeTimer);
      welcomeReject?.(new Error("daemon closed connection during handshake"));
    };
    socket.on("data", onData);
    socket.once("close", onClose);

    const writeHello = () => {
      const hello: DaemonClientMessage = {
        type: "hello",
        version: DAEMON_PROTOCOL_VERSION,
        mode,
      };
      if (options.resume) hello.resume = true;
      if (options.select !== undefined) hello.select = options.select;
      socket.write(encodeDaemonMessage(hello));
    };
    socket.once("error", () => {
      onClose();
    });
    writeHello();

    try {
      welcome = await welcomePromise;
    } catch (error) {
      socket.off("data", onData);
      socket.off("close", onClose);
      socket.destroy();
      throw error;
    } finally {
      socket.off("data", onData);
      socket.off("close", onClose);
      if (welcomeTimer) clearTimeout(welcomeTimer);
    }
    if (!welcome) throw new Error("daemon handshake failed");

    const connection = new DaemonConnection(socket, welcome);
    if (buffer.length > 0) connection.handleData(buffer);
    return connection;
  }

  private handleData(chunk: string): void {
    this.buffer += chunk;
    if (this.buffer.length > MAX_BUFFER_CHARS) {
      this.socket.destroy();
      return;
    }
    let newline = this.buffer.indexOf("\n");
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      newline = this.buffer.indexOf("\n");
      if (!line.trim()) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue;
      }
      if (!isRecord(parsed)) continue;
      this.handleMessage(parsed as unknown as DaemonMessage);
    }
  }

  private handleMessage(message: DaemonMessage): void {
    switch (message.type) {
      case "state": {
        const stateMessage = message as StateMessage;
        if ("delta" in stateMessage) {
          if (this.latestState) {
            this.latestState = applyStateDelta(
              this.latestState,
              stateMessage.delta,
            );
          }
        } else {
          this.latestState = stateMessage.state;
        }
        this.emitState(stateMessage);
        return;
      }
      case "response": {
        const pending = this.pending.get(String(message.id));
        if (!pending) return;
        this.pending.delete(String(message.id));
        clearTimeout(pending.timer);
        if (message.ok) pending.resolve(message.value);
        else pending.reject(new Error(message.error ?? "daemon command failed"));
        return;
      }
      case "shutdown":
        for (const listener of [...this.shutdownListeners]) listener();
        return;
      default:
        return;
    }
  }

  private handleClose(): void {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("daemon connection closed"));
    }
    this.pending.clear();
    if (!this.locallyClosed) {
      for (const listener of [...this.closeListeners]) listener();
    }
  }

  private write(message: DaemonClientMessage): boolean {
    if (this.closed || this.socket.destroyed || !this.socket.writable) {
      return false;
    }
    try {
      this.socket.write(encodeDaemonMessage(message));
      return true;
    } catch {
      return false;
    }
  }

  send(action: DaemonAction, payload?: unknown): void {
    const message: CommandMessage = { type: "command", action };
    if (payload !== undefined) message.payload = payload;
    this.write(message);
  }

  request<T = unknown>(
    action: DaemonAction,
    payload?: unknown,
    timeoutMs = 20_000,
  ): Promise<T> {
    return new Promise<T>((resolveRequest, rejectRequest) => {
      if (this.closed || this.socket.destroyed) {
        rejectRequest(new Error("daemon connection closed"));
        return;
      }
      const id = `r${++this.nextRequestId}`;
      const timer = setTimeout(() => {
        const pending = this.pending.get(id);
        if (!pending) return;
        this.pending.delete(id);
        rejectRequest(new Error(`daemon request timed out: ${action}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => resolveRequest(value as T),
        reject: rejectRequest,
        timer,
      });
      const message: CommandMessage = { type: "command", id, action };
      if (payload !== undefined) message.payload = payload;
      if (!this.write(message)) {
        clearTimeout(timer);
        this.pending.delete(id);
        rejectRequest(new Error("daemon connection closed"));
      }
    });
  }

  getLatestState(): ChatState | null {
    return this.latestState;
  }

  onState(listener: (message: StateMessage) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onShutdown(listener: () => void): () => void {
    this.shutdownListeners.add(listener);
    return () => {
      this.shutdownListeners.delete(listener);
    };
  }

  onClose(listener: () => void): () => void {
    this.closeListeners.add(listener);
    return () => {
      this.closeListeners.delete(listener);
    };
  }

  private emitState(message: StateMessage): void {
    for (const listener of [...this.stateListeners]) listener(message);
  }

  waitForClose(timeoutMs: number): Promise<void> {
    if (this.closed) return Promise.resolve();
    return new Promise((resolve) => {
      let off: () => void = () => {};
      const timer = setTimeout(() => {
        off();
        resolve();
      }, timeoutMs);
      timer.unref?.();
      off = this.onClose(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  close(): void {
    if (this.closed) return;
    this.locallyClosed = true;
    this.closed = true;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("daemon connection closed"));
    }
    this.pending.clear();
    this.stateListeners.clear();
    this.shutdownListeners.clear();
    this.closeListeners.clear();
    try {
      this.socket.end();
    } catch {
      this.socket.destroy();
    }
  }
}

export function isDaemonListening(
  endpoint: string,
  timeoutMs = 400,
): Promise<boolean> {
  return new Promise((resolveCheck) => {
    const socket = connect(endpoint);
    let settled = false;
    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.on("error", () => {});
      socket.destroy();
      resolveCheck(result);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    timer.unref?.();
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

export interface DaemonSpawnOptions {
  argv?: readonly string[];
  execPath?: string;
  exists?: (path: string) => boolean;
  cwd?: string;
}

export function daemonSpawnCommand(options: DaemonSpawnOptions = {}): string[] {
  const argv = options.argv ?? process.argv;
  const execPath = options.execPath ?? process.execPath;
  const exists = options.exists ?? existsSync;
  const cwd = options.cwd ?? process.cwd();
  const entry = argv[1];
  if (entry) {
    const resolved = resolve(cwd, entry);
    if (
      /\.(?:[cm]?[jt]sx?)$/i.test(resolved) &&
      exists(resolved)
    ) {
      return [execPath, resolved, "--daemon"];
    }
  }
  return [execPath, "--daemon"];
}

export function spawnDaemonProcess(options: DaemonSpawnOptions = {}): void {
  const command = daemonSpawnCommand(options);
  const child = Bun.spawn(command, {
    detached: true,
    stdio: ["ignore", "ignore", "ignore"],
    windowsHide: true,
    cwd: options.cwd ?? process.cwd(),
    env: process.env,
  });
  const handle = child as unknown as { unref?: () => void };
  handle.unref?.();
}

export interface ConnectRetryOptions extends DaemonConnectionOptions {
  attempts?: number;
  delayMs?: number;
}

export async function connectDaemonWithRetry(
  endpoint: string,
  mode: DaemonMode,
  options: ConnectRetryOptions = {},
): Promise<DaemonConnection> {
  const attempts = options.attempts ?? 80;
  const delayMs = options.delayMs ?? 50;
  const timeoutMs = options.timeoutMs ?? 5_000;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await DaemonConnection.connect(endpoint, mode, options);
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await sleep(delayMs);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("daemon connection failed");
}

export async function requestDaemonShutdown(
  endpoint: string,
  timeoutMs = 5_000,
): Promise<boolean> {
  let connection: DaemonConnection;
  try {
    connection = await DaemonConnection.connect(endpoint, "control", {
      timeoutMs: Math.min(timeoutMs, 2_000),
    });
  } catch {
    return false;
  }
  try {
    if (!connection.welcome.ok) return false;
    await connection.request("shutdown", undefined, timeoutMs);
    // kurz warten, bis der daemon den listener geschlossen hat, damit ein
    // anschliessender neustart nicht auf die alte instanz trifft.
    await connection.waitForClose(Math.min(timeoutMs, 1_500));
    return true;
  } catch {
    return true;
  } finally {
    connection.close();
  }
}
