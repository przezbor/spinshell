// hintergrund-daemon: haelt echte chat-sessions im speicher und bedient mehrere
// tui-instanzungen per ipc. jede tui haengt an hoechstens einer session; beim trennen
// (detach, terminal zu, sighup) bleibt sie bestehen. --continue uebernimmt sie samt
// verlauf und trennt eine verwaiste alte tui; normaler start oeffnet eine neue instanz am
// start-screen und weist auf bestehende sessions hin.

import { chmodSync, lstatSync, mkdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { createServer, type Server, type Socket } from "node:net";
import {
  ChatClient,
  type AutoAwayReplySettings,
  type ChatClientOptions,
  type ChatState,
  type DialogAcceptMode,
  type DialogPrivacySettings,
} from "../spinchat/chat/client";
import {
  invalidateSession,
  login,
  SessionError,
  type LoginOptions,
  type SpinSession,
} from "../spinchat/session";
import { getTarget, isTargetId, type SpinTarget } from "../spinchat/targets";
import { isDaemonListening } from "./connection";
import { diffChatState } from "./stateDelta";
import {
  DAEMON_PROTOCOL_VERSION,
  encodeDaemonMessage,
  isRecord,
  type CommandMessage,
  type DaemonAction,
  type DaemonClientMessage,
  type DaemonMessage,
  type DaemonMode,
  type DaemonSessionSummary,
  type ResponseMessage,
  type StartSessionPayload,
  type StateMessage,
  type WelcomeMessage,
} from "./protocol";

const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_STATE_PUSH_INTERVAL_MS = 50;
const DEFAULT_MAX_SOCKET_BUFFER_BYTES = 1024 * 1024;
const HANDSHAKE_TIMEOUT_MS = 5_000;
const MAX_INBOUND_LINE_CHARS = 1024 * 1024;

export class DaemonAlreadyRunningError extends Error {
  constructor() {
    super("daemon already running");
    this.name = "DaemonAlreadyRunningError";
  }
}

export interface DaemonServerOptions {
  endpoint?: string;
  configDir?: string;
  clientFactory?: (options: ChatClientOptions) => ChatClient;
  loginFn?: typeof login;
  invalidateSessionFn?: typeof invalidateSession;
  idleTimeoutMs?: number;
  statePushMinIntervalMs?: number;
  maxSocketBufferBytes?: number;
}

export interface DaemonServer {
  readonly endpoint: string;
  readonly stopped: Promise<void>;
  stop(): Promise<void>;
  getActiveClient(): ChatClient | null;
  getActiveClients(): ChatClient[];
  isAttached(): boolean;
}

interface ActiveSessionSettings {
  rejoinOnIdle?: boolean;
  showAwayBackMessages?: boolean;
  maxEntriesPerView?: number;
  privacy?: Partial<DialogPrivacySettings>;
  autoAway?: Partial<AutoAwayReplySettings>;
}

interface ActiveSession {
  id: string;
  client: ChatClient;
  target: SpinTarget;
  session: SpinSession;
  password: string | undefined;
  settings: ActiveSessionSettings;
  unsubscribe: () => void;
  connection: ConnectionState | null;
  lastPushAt: number;
  pushTimer: ReturnType<typeof setTimeout> | null;
  /** zuletzt erfolgreich gesendeter vollstaendiger stand als basis fuer deltas */
  pushedState: ChatState | null;
  reconnecting: boolean;
  reconnectAbort: AbortController | null;
}

type ConnectionRole = "pending" | "attached" | "control" | "rejected";

interface ConnectionState {
  socket: Socket;
  role: ConnectionRole;
  buffer: string;
  session: ActiveSession | null;
  waitingDrain: boolean;
  handshakeTimer: ReturnType<typeof setTimeout> | null;
}

function payloadRecord(payload: unknown): Record<string, unknown> {
  return isRecord(payload) ? payload : {};
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function parseTarget(value: unknown): SpinTarget | null {
  if (!isRecord(value)) return null;
  const rawId = value["id"];
  if (typeof rawId !== "string" || !isTargetId(rawId)) return null;
  // nur die ziel-id vom ipc-aufrufer uebernehmen; host und port stammen immer aus der
  // lokalen zieldefinition, nie aus dem payload.
  return getTarget(rawId);
}

function parseSession(value: unknown): SpinSession | null {
  if (!isRecord(value)) return null;
  const username = readString(value, "username");
  const session = readString(value, "session");
  if (username.length === 0 || session.length === 0) return null;
  const status = readString(value, "status");
  const secret = readString(value, "secret");
  const userId = value["userId"];
  const port = value["port"];
  return {
    username,
    status: status.length > 0 ? status : "OK",
    session,
    secret,
    userId:
      typeof userId === "number" && Number.isFinite(userId) ? userId : null,
    vip: Boolean(value["vip"]),
    port: typeof port === "number" && Number.isFinite(port) ? port : null,
  };
}

function isDialogAcceptMode(value: unknown): value is DialogAcceptMode {
  return (
    value === "all" ||
    value === "reject" ||
    value === "friends" ||
    value === "friendsChannel"
  );
}

function parsePartialPrivacy(
  value: unknown,
): Partial<DialogPrivacySettings> | undefined {
  if (!isRecord(value)) return undefined;
  const result: Partial<DialogPrivacySettings> = {};
  if (isDialogAcceptMode(value["acceptMode"])) {
    result.acceptMode = value["acceptMode"];
  }
  if (typeof value["limitDialogs"] === "boolean") {
    result.limitDialogs = value["limitDialogs"];
  }
  if (typeof value["maxDialogs"] === "string") {
    result.maxDialogs = value["maxDialogs"];
  }
  if (typeof value["sendRejectNotification"] === "boolean") {
    result.sendRejectNotification = value["sendRejectNotification"];
  }
  if (typeof value["rejectMessage"] === "string") {
    result.rejectMessage = value["rejectMessage"];
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function parsePrivacySettings(value: unknown): DialogPrivacySettings {
  if (!isRecord(value)) throw new Error("invalid-settings");
  const acceptMode = value["acceptMode"];
  if (!isDialogAcceptMode(acceptMode)) throw new Error("invalid-settings");
  const limitDialogs = value["limitDialogs"];
  const maxDialogs = value["maxDialogs"];
  const sendRejectNotification = value["sendRejectNotification"];
  const rejectMessage = value["rejectMessage"];
  if (
    typeof limitDialogs !== "boolean" ||
    typeof maxDialogs !== "string" ||
    typeof sendRejectNotification !== "boolean" ||
    typeof rejectMessage !== "string"
  ) {
    throw new Error("invalid-settings");
  }
  return {
    acceptMode,
    limitDialogs,
    maxDialogs,
    sendRejectNotification,
    rejectMessage,
  };
}

function parseAutoAwaySettings(value: unknown): AutoAwayReplySettings {
  if (!isRecord(value)) throw new Error("invalid-settings");
  const enabled = value["enabled"];
  const message = value["message"];
  if (typeof enabled !== "boolean" || typeof message !== "string") {
    throw new Error("invalid-settings");
  }
  return { enabled, message };
}

function parsePartialAutoAway(
  value: unknown,
): Partial<AutoAwayReplySettings> | undefined {
  if (!isRecord(value)) return undefined;
  const result: Partial<AutoAwayReplySettings> = {};
  if (typeof value["enabled"] === "boolean") result.enabled = value["enabled"];
  if (typeof value["message"] === "string") result.message = value["message"];
  return Object.keys(result).length > 0 ? result : undefined;
}

function parseStartPayload(payload: unknown): ChatClientOptions | null {
  const record = payloadRecord(payload);
  const target = parseTarget(record["target"]);
  const session = parseSession(record["session"]);
  if (!target || !session) return null;
  const options: ChatClientOptions = { target, session };
  if (typeof record["password"] === "string") {
    options.password = record["password"];
  }
  if (typeof record["rejoinOnIdle"] === "boolean") {
    options.rejoinOnIdle = record["rejoinOnIdle"];
  }
  if (typeof record["showAwayBackMessages"] === "boolean") {
    options.showAwayBackMessages = record["showAwayBackMessages"];
  }
  if (
    typeof record["maxEntriesPerView"] === "number" &&
    Number.isFinite(record["maxEntriesPerView"])
  ) {
    options.maxEntriesPerView = record["maxEntriesPerView"];
  }
  const privacy = parsePartialPrivacy(record["privacy"]);
  if (privacy) options.privacy = privacy;
  const autoAway = parsePartialAutoAway(record["autoAway"]);
  if (autoAway) options.autoAway = autoAway;
  if (record["replaceSession"] === true) options.replaceSession = true;
  return options;
}

function settingsFromOptions(options: ChatClientOptions): ActiveSessionSettings {
  const settings: ActiveSessionSettings = {};
  if (options.rejoinOnIdle !== undefined) {
    settings.rejoinOnIdle = options.rejoinOnIdle;
  }
  if (options.showAwayBackMessages !== undefined) {
    settings.showAwayBackMessages = options.showAwayBackMessages;
  }
  if (options.maxEntriesPerView !== undefined) {
    settings.maxEntriesPerView = options.maxEntriesPerView;
  }
  if (options.privacy) settings.privacy = { ...options.privacy };
  if (options.autoAway) settings.autoAway = { ...options.autoAway };
  return settings;
}

function optionsFromSession(
  target: SpinTarget,
  session: SpinSession,
  password: string,
  settings: ActiveSessionSettings,
): ChatClientOptions {
  const options: ChatClientOptions = { target, session, password };
  if (settings.rejoinOnIdle !== undefined) {
    options.rejoinOnIdle = settings.rejoinOnIdle;
  }
  if (settings.showAwayBackMessages !== undefined) {
    options.showAwayBackMessages = settings.showAwayBackMessages;
  }
  if (settings.maxEntriesPerView !== undefined) {
    options.maxEntriesPerView = settings.maxEntriesPerView;
  }
  if (settings.privacy) options.privacy = { ...settings.privacy };
  if (settings.autoAway) options.autoAway = { ...settings.autoAway };
  return options;
}

function sessionErrorReason(error: unknown): string {
  if (error instanceof SessionError) {
    const status = error.httpStatus;
    return status !== undefined && Number.isFinite(status)
      ? `session-${error.code}:${status}`
      : `session-${error.code}`;
  }
  return "session-failed";
}

function sendJson(socket: Socket, message: DaemonMessage): boolean {
  if (socket.destroyed || !socket.writable) return false;
  try {
    socket.write(encodeDaemonMessage(message));
    return true;
  } catch {
    return false;
  }
}

export async function startDaemonServer(
  options: DaemonServerOptions = {},
): Promise<DaemonServer> {
  const endpoint = options.endpoint ?? "";
  if (endpoint.length === 0) throw new Error("missing daemon endpoint");
  const isWindows = process.platform === "win32";
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  const statePushMinIntervalMs = Math.max(
    0,
    options.statePushMinIntervalMs ?? DEFAULT_STATE_PUSH_INTERVAL_MS,
  );
  const maxSocketBufferBytes = Math.max(
    1,
    options.maxSocketBufferBytes ?? DEFAULT_MAX_SOCKET_BUFFER_BYTES,
  );
  const clientFactory =
    options.clientFactory ??
    ((clientOptions: ChatClientOptions) => new ChatClient(clientOptions));
  const loginFn = options.loginFn ?? login;
  const invalidateSessionFn = options.invalidateSessionFn ?? invalidateSession;

  if (!isWindows) {
    const socketDir = dirname(endpoint);
    mkdirSync(socketDir, { recursive: true, mode: 0o700 });
    // privates konfigverzeichnis schuetzen; das gemeinsam genutzte system-temp-verzeichnis
    // (fallback bei zu langem socket-pfad) nicht umgestalten, dort schuetzt der socket-modus 0600.
    if (resolve(socketDir) !== resolve(tmpdir())) {
      try {
        chmodSync(socketDir, 0o700);
      } catch {
      }
    }
    let existing: ReturnType<typeof lstatSync> | null = null;
    try {
      existing = lstatSync(endpoint);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (existing) {
      const uid = process.getuid?.();
      if (!existing.isSocket() || (uid !== undefined && existing.uid !== uid)) {
        throw new Error("unsafe daemon endpoint");
      }
      if (await isDaemonListening(endpoint, 300)) {
        throw new DaemonAlreadyRunningError();
      }
      try {
        unlinkSync(endpoint);
      } catch {
      }
    }
  }

  const sockets = new Set<ConnectionState>();
  const sessions = new Map<string, ActiveSession>();
  let sessionCounter = 0;
  let shuttingDown = false;
  const pendingPushSessions = new Set<ActiveSession>();
  const pendingLogouts = new Set<Promise<void>>();
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let commandChain: Promise<void> = Promise.resolve();
  let server: Server;

  let resolveStopped!: () => void;
  const stopped = new Promise<void>((resolve) => {
    resolveStopped = resolve;
  });
  let shutdownTask: Promise<void> | null = null;

  const hasAttachedConnection = (except?: ConnectionState): boolean => {
    for (const connection of sockets) {
      if (connection === except) continue;
      if (connection.role === "attached") return true;
    }
    return false;
  };

  const cancelIdle = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const scheduleIdleIfNeeded = () => {
    if (shuttingDown) return;
    cancelIdle();
    if (sessions.size > 0 || sockets.size > 0) return;
    if (!Number.isFinite(idleTimeoutMs) || idleTimeoutMs <= 0) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (
        !shuttingDown &&
        sessions.size === 0 &&
        sockets.size === 0
      ) {
        void beginShutdown(null, undefined);
      }
    }, idleTimeoutMs);
    idleTimer.unref?.();
  };

  function clearPendingPush(entry: ActiveSession): void {
    if (entry.pushTimer !== null) {
      clearTimeout(entry.pushTimer);
      entry.pushTimer = null;
    }
    pendingPushSessions.delete(entry);
  }

  function pushState(entry: ActiveSession): void {
    const connection = entry.connection;
    if (!connection || shuttingDown) return;
    if (sessions.get(entry.id) !== entry) return;
    const state = entry.client.getState();
    let message: StateMessage;
    if (entry.pushedState === null) {
      message = { type: "state", state };
    } else {
      const delta = diffChatState(entry.pushedState, state);
      if (!delta) {
        entry.pushedState = state;
        return;
      }
      message = { type: "state", delta };
    }
    if (sendJson(connection.socket, message)) {
      entry.pushedState = state;
    }
  }

  function armDrain(connection: ConnectionState): void {
    if (connection.waitingDrain) return;
    connection.waitingDrain = true;
    connection.socket.once("drain", () => {
      connection.waitingDrain = false;
      if (shuttingDown) return;
      const current = connection.session;
      if (current && pendingPushSessions.has(current)) {
        armPushTimer(current, 0);
      }
    });
  }

  function armPushTimer(entry: ActiveSession, delayMs: number): void {
    if (shuttingDown || entry.pushTimer !== null) return;
    if (!pendingPushSessions.has(entry)) return;
    const connection = entry.connection;
    if (!connection || connection.waitingDrain) return;
    entry.pushTimer = setTimeout(() => {
      entry.pushTimer = null;
      flushPush(entry);
    }, delayMs);
    (entry.pushTimer as unknown as { unref?: () => void }).unref?.();
  }

  // neuesten zustand erst senden, wenn der socket wieder aufnahmefaehig ist; nie
  // mehrere vollstaendige snapshots hintereinander in den schreibpuffer legen.
  function flushPush(entry: ActiveSession): void {
    if (shuttingDown || !pendingPushSessions.has(entry)) return;
    const connection = entry.connection;
    if (!connection || sessions.get(entry.id) !== entry) {
      pendingPushSessions.delete(entry);
      return;
    }
    const socket = connection.socket;
    if (socket.destroyed || !socket.writable) {
      pendingPushSessions.delete(entry);
      return;
    }
    if (connection.waitingDrain) {
      armDrain(connection);
      return;
    }
    if (socket.writableLength > maxSocketBufferBytes) {
      armDrain(connection);
      return;
    }
    pendingPushSessions.delete(entry);
    entry.lastPushAt = Date.now();
    pushState(entry);
    if (
      !socket.destroyed &&
      socket.writable &&
      socket.writableLength > maxSocketBufferBytes
    ) {
      armDrain(connection);
    }
  }

  function schedulePush(entry: ActiveSession): void {
    if (shuttingDown) return;
    const connection = entry.connection;
    if (!connection) return;
    const socket = connection.socket;
    if (socket.destroyed || !socket.writable) return;
    if (sessions.get(entry.id) !== entry) return;
    pendingPushSessions.add(entry);
    if (connection.waitingDrain || entry.pushTimer !== null) return;
    const elapsed = Date.now() - entry.lastPushAt;
    const delay = Math.max(0, statePushMinIntervalMs - elapsed);
    armPushTimer(entry, delay);
  }

  const summarizeSession = (entry: ActiveSession): DaemonSessionSummary => ({
    id: entry.id,
    username: entry.session.username,
    target: entry.target,
    status: entry.session.status,
    attached: entry.connection !== null,
    connectionStatus: entry.client.getConnectionStatus(),
  });

  const allSummaries = (): DaemonSessionSummary[] =>
    [...sessions.values()].map(summarizeSession);

  const selectSession = (selector: string): ActiveSession => {
    if (sessions.size === 0) throw new Error("no-session");
    const wanted = selector.trim();
    if (wanted.length === 0) {
      if (sessions.size === 1) return sessions.values().next().value!;
      throw new Error("multiple-sessions");
    }
    const byId = sessions.get(wanted) ?? sessions.get(wanted.toLowerCase());
    if (byId) return byId;
    const lower = wanted.toLowerCase();
    const at = lower.lastIndexOf("@");
    if (at > 0) {
      const name = lower.slice(0, at).trim();
      const targetSelector = lower.slice(at + 1).trim();
      const matches = [...sessions.values()].filter(
        (entry) =>
          entry.session.username.toLowerCase() === name &&
          (entry.target.id.toLowerCase() === targetSelector ||
            entry.target.webHost.toLowerCase() === targetSelector),
      );
      if (matches.length === 1) return matches[0]!;
      if (matches.length > 1) throw new Error("session-ambiguous");
      throw new Error("session-not-found");
    }
    const matches = [...sessions.values()].filter(
      (entry) => entry.session.username.toLowerCase() === lower,
    );
    if (matches.length === 1) return matches[0]!;
    if (matches.length > 1) throw new Error("session-ambiguous");
    throw new Error("session-not-found");
  };

  const detachConnection = (connection: ConnectionState) => {
    const bound = connection.session;
    connection.session = null;
    if (bound && bound.connection === connection) {
      bound.connection = null;
      clearPendingPush(bound);
      bound.pushedState = null;
    }
  };

  const removeActiveSession = (entry: ActiveSession) => {
    if (sessions.get(entry.id) === entry) sessions.delete(entry.id);
    clearPendingPush(entry);
    const bound = entry.connection;
    entry.connection = null;
    if (bound && bound.session === entry) bound.session = null;
    entry.reconnectAbort?.abort();
    entry.reconnectAbort = null;
    entry.reconnecting = false;
    entry.unsubscribe();
    entry.password = undefined;
    entry.pushedState = null;
  };

  const discardFreshSession = async (
    target: SpinTarget,
    session: SpinSession,
  ): Promise<void> => {
    try {
      await invalidateSessionFn({
        target,
        session: session.session,
        secret: session.secret,
      });
    } catch {
    }
  };

  const trackLogout = (entry: ActiveSession): Promise<void> => {
    let task: Promise<void>;
    try {
      task = Promise.resolve(entry.client.logout());
    } catch (error) {
      task = Promise.reject(error);
    }
    pendingLogouts.add(task);
    const release = () => {
      pendingLogouts.delete(task);
    };
    void task.then(release, release);
    return task;
  };

  const disconnectPreviousAttachment = (previous: ConnectionState) => {
    detachConnection(previous);
    previous.role = "rejected";
    if (sendJson(previous.socket, { type: "shutdown" })) {
      try {
        previous.socket.end();
      } catch {
        previous.socket.destroy();
      }
    } else {
      previous.socket.destroy();
    }
    const forceTimer = setTimeout(() => {
      if (!previous.socket.destroyed) previous.socket.destroy();
    }, 1_000);
    forceTimer.unref?.();
    previous.socket.once("close", () => clearTimeout(forceTimer));
  };

  const sendResponse = (
    connection: ConnectionState | null,
    id: string | number | undefined,
    ok: boolean,
    value?: unknown,
    error?: string,
  ) => {
    if (!connection || id === undefined) return;
    const response: ResponseMessage = { type: "response", id, ok };
    if (value !== undefined) response.value = value;
    if (error !== undefined) response.error = error;
    sendJson(connection.socket, response);
  };

  const applyClientAction = (
    entry: ActiveSession,
    action: DaemonAction,
    payload: unknown,
  ): unknown => {
    const client = entry.client;
    const record = payloadRecord(payload);
    const str = (key: string) => readString(record, key);
    switch (action) {
      case "setPrivacySettings": {
        const settings = parsePrivacySettings(record["settings"]);
        client.setPrivacySettings(settings);
        entry.settings.privacy = { ...settings };
        return undefined;
      }
      case "setAutoAwaySettings": {
        const settings = parseAutoAwaySettings(record["settings"]);
        client.setAutoAwaySettings(settings);
        entry.settings.autoAway = { ...settings };
        return undefined;
      }
      case "setRejoinOnIdle": {
        const enabled = record["enabled"];
        if (typeof enabled !== "boolean") throw new Error("invalid-payload");
        client.setRejoinOnIdle(enabled);
        entry.settings.rejoinOnIdle = enabled;
        return undefined;
      }
      case "setShowAwayBackMessages": {
        const enabled = record["enabled"];
        if (typeof enabled !== "boolean") throw new Error("invalid-payload");
        client.setShowAwayBackMessages(enabled);
        entry.settings.showAwayBackMessages = enabled;
        return undefined;
      }
      case "setMaxEntriesPerView": {
        const limit = record["limit"];
        if (typeof limit !== "number" || !Number.isFinite(limit)) {
          throw new Error("invalid-payload");
        }
        client.setMaxEntriesPerView(limit);
        entry.settings.maxEntriesPerView = limit;
        return undefined;
      }
      case "selectConsole":
        client.selectConsole();
        return undefined;
      case "selectRoom":
        return client.selectRoom(str("room"));
      case "selectDialog":
        return client.selectDialog(str("nick"));
      case "joinRoom":
        return client.joinRoom(str("room"));
      case "leaveRoom":
        return client.leaveRoom(str("room"));
      case "clearRoomEntries":
        return client.clearRoomEntries(str("room"));
      case "sendRoomMessage":
        return client.sendRoomMessage(str("room"), str("text"));
      case "sendRoomEmote":
        return client.sendRoomEmote(str("room"), str("text"));
      case "warnUser":
        return client.warnUser(str("room"), str("user"), str("text"));
      case "hideUser":
        return client.hideUser(str("room"), str("nick"));
      case "moderate":
        return client.moderate(str("room"), str("action"), str("nick"));
      case "serverKickBan":
        return client.serverKickBan(str("nick"));
      case "serverMute":
        return client.serverMute(str("nick"));
      case "requestBanList":
        return client.requestBanList(str("room"));
      case "setRoomLock": {
        const locked = record["locked"];
        if (typeof locked !== "boolean") throw new Error("invalid-payload");
        return client.setRoomLock(str("room"), locked);
      }
      case "openDialog":
        return client.openDialog(str("nick"));
      case "closeDialog":
        return client.closeDialog(str("nick"));
      case "clearDialogEntries":
        return client.clearDialogEntries(str("nick"));
      case "sendDialogMessage":
        return client.sendDialogMessage(str("nick"), str("text"));
      case "sendDialogEmote":
        return client.sendDialogEmote(str("nick"), str("text"));
      case "sendDialogNotice":
        return client.sendDialogNotice(str("nick"), str("text"));
      case "setDialogTyping": {
        const typing = record["typing"];
        if (typeof typing !== "boolean") throw new Error("invalid-payload");
        return client.setDialogTyping(str("nick"), typing);
      }
      case "setAway":
        return client.setAway(str("text"));
      case "clearAway":
        return client.clearAway();
      case "clearActiveEntries":
        return client.clearActiveEntries();
      default:
        throw new Error("unknown-action");
    }
  };

  const startSession = (
    connection: ConnectionState,
    payload: unknown,
  ): void => {
    if (shuttingDown) throw new Error("shutting-down");
    const clientOptions = parseStartPayload(payload);
    if (!clientOptions) throw new Error("invalid-session");
    const replaceSession = clientOptions.replaceSession === true;
    const previous = connection.session;
    if (previous !== null && !replaceSession) throw new Error("session-active");
    if (previous !== null) {
      removeActiveSession(previous);
      try {
        // alte session nicht abmelden: sie kann bereits einem anderen fenster gehoeren.
        // nur den lokalen stream schliessen.
        previous.client.close();
      } catch {
      }
    }
    const client = clientFactory(clientOptions);
    const entry: ActiveSession = {
      id: `s${++sessionCounter}`,
      client,
      target: clientOptions.target,
      session: clientOptions.session,
      password: clientOptions.password,
      settings: settingsFromOptions(clientOptions),
      unsubscribe: () => {},
      connection,
      lastPushAt: 0,
      pushTimer: null,
      pushedState: null,
      reconnecting: false,
      reconnectAbort: null,
    };
    entry.unsubscribe = client.subscribe(() => {
      schedulePush(entry);
    });
    sessions.set(entry.id, entry);
    connection.session = entry;
    cancelIdle();
    try {
      client.connect();
    } catch {
      removeActiveSession(entry);
      try {
        client.close();
      } catch {
      }
      scheduleIdleIfNeeded();
      throw new Error("start-failed");
    }
    schedulePush(entry);
  };

  const reconnectSession = async (
    entry: ActiveSession,
    connection: ConnectionState,
    password: string,
    abort: AbortController,
  ): Promise<SpinSession> => {
    const stillActive = () =>
      !abort.signal.aborted &&
      !shuttingDown &&
      sessions.get(entry.id) === entry &&
      entry.connection === connection &&
      connection.session === entry;
    try {
      let freshSession: SpinSession;
      try {
        freshSession = await loginFn({
          target: entry.target,
          user: entry.session.username,
          password,
          signal: abort.signal,
        });
      } catch (error) {
        if (!stillActive()) throw new Error("reconnect-cancelled");
        throw new Error(sessionErrorReason(error));
      }
      if (!stillActive()) {
        await discardFreshSession(entry.target, freshSession);
        throw new Error("reconnect-cancelled");
      }
      const options = optionsFromSession(
        entry.target,
        freshSession,
        password,
        entry.settings,
      );
      let nextClient: ChatClient | null = null;
      try {
        nextClient = clientFactory(options);
        nextClient.connect();
      } catch {
        if (nextClient) {
          try {
            nextClient.close();
          } catch {
          }
        }
        await discardFreshSession(entry.target, freshSession);
        if (!stillActive()) throw new Error("reconnect-cancelled");
        throw new Error("start-failed");
      }
      if (nextClient === null) throw new Error("start-failed");
      if (!stillActive()) {
        try {
          nextClient.close();
        } catch {
        }
        await discardFreshSession(entry.target, freshSession);
        throw new Error("reconnect-cancelled");
      }
      entry.unsubscribe();
      try {
        // alte session nur lokal schliessen: sie kann bereits einem anderen fenster
        // gehoeren und darf nicht abgemeldet werden.
        entry.client.close();
      } catch {
      }
      entry.client = nextClient;
      entry.session = freshSession;
      entry.unsubscribe = nextClient.subscribe(() => {
        schedulePush(entry);
      });
      entry.pushedState = null;
      entry.lastPushAt = 0;
      clearPendingPush(entry);
      schedulePush(entry);
      return freshSession;
    } finally {
      if (entry.reconnectAbort === abort) {
        entry.reconnectAbort = null;
        entry.reconnecting = false;
      }
    }
  };

  const beginShutdown = (
    requester: ConnectionState | null,
    requestId: string | number | undefined,
  ): Promise<void> => {
    if (shutdownTask) {
      sendResponse(requester, requestId, true);
      return shutdownTask;
    }
    shutdownTask = (async () => {
      shuttingDown = true;
      cancelIdle();
      const entries = [...sessions.values()];
      sessions.clear();
      for (const entry of entries) {
        clearPendingPush(entry);
        entry.reconnectAbort?.abort();
        entry.reconnectAbort = null;
        entry.reconnecting = false;
        entry.unsubscribe();
        entry.password = undefined;
        entry.pushedState = null;
        const bound = entry.connection;
        entry.connection = null;
        if (bound) {
          bound.session = null;
          bound.role = "rejected";
          if (bound !== requester) {
            sendJson(bound.socket, { type: "shutdown" });
          }
        }
      }
      sendResponse(requester, requestId, true);
      for (const connection of sockets) {
        if (connection === requester) continue;
        if (connection.role === "attached") {
          connection.role = "rejected";
          sendJson(connection.socket, { type: "shutdown" });
        }
      }
      const closing = [...sockets];
      const closePromise = new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      // socket-datei sofort entfernen, damit ein parallel gestarteter daemon nicht mit dem
      // alten pfad kollidiert und spaeteres aufraeumen keinen neuen socket loescht.
      if (!isWindows) {
        try {
          const stats = lstatSync(endpoint);
          const uid = process.getuid?.();
          if (
            stats.isSocket() &&
            (uid === undefined || stats.uid === uid)
          ) {
            unlinkSync(endpoint);
          }
        } catch {
        }
      }
      for (const connection of closing) {
        const socket = connection.socket;
        if (socket.destroyed) continue;
        let finished = false;
        const cleanup = () => {
          if (finished) return;
          finished = true;
          clearTimeout(forceTimer);
          if (!socket.destroyed) socket.destroy();
        };
        const forceTimer = setTimeout(cleanup, 150);
        forceTimer.unref?.();
        socket.once("close", cleanup);
        try {
          socket.end();
        } catch {
          cleanup();
        }
      }
      const logoutTasks = [
        ...pendingLogouts,
        ...entries.map((entry) => trackLogout(entry)),
      ];
      await Promise.allSettled(logoutTasks);
      await closePromise;
      resolveStopped();
    })();
    return shutdownTask;
  };

  const handleCommand = async (
    connection: ConnectionState,
    message: CommandMessage,
  ): Promise<void> => {
    const { action, id } = message;
    try {
      if (connection.role !== "attached" && connection.role !== "control") {
        throw new Error("not-attached");
      }
      if (action === "shutdown") {
        if (shuttingDown) {
          sendResponse(connection, id, true);
          return;
        }
        await beginShutdown(connection, id);
        return;
      }
      if (shuttingDown) throw new Error("shutting-down");
      if (connection.role === "control") throw new Error("control-only");

      if (action === "shutdownIfIdle") {
        if (sessions.size === 0 && !hasAttachedConnection(connection)) {
          await beginShutdown(connection, id);
        } else {
          sendResponse(connection, id, true);
        }
        return;
      }
      if (action === "session.start") {
        startSession(connection, message.payload);
        sendResponse(connection, id, true);
        return;
      }
      if (action === "session.logout") {
        const entry = connection.session;
        if (!entry) {
          sendResponse(connection, id, true);
          return;
        }
        // session erst nach erfolgreicher invalidation entfernen; bei einem fehler
        // bleibt sie fuer einen erneuten versuch nutzbar. der netzwerk-logout darf die
        // globale kommando-kette fuer andere verbindungen nicht blockieren.
        const task = trackLogout(entry);
        void task.then(
          () => {
            removeActiveSession(entry);
            scheduleIdleIfNeeded();
            sendResponse(connection, id, true);
          },
          () => {
            sendResponse(connection, id, false, undefined, "logout-failed");
          },
        );
        return;
      }
      if (action === "session.reconnect") {
        const entry = connection.session;
        if (!entry) throw new Error("no-session");
        if (entry.reconnecting) throw new Error("reconnect-in-progress");
        const password = entry.password;
        if (!password) throw new Error("credentials-required");
        const abort = new AbortController();
        entry.reconnecting = true;
        entry.reconnectAbort = abort;
        // der web-login darf die globale kommando-kette fuer andere verbindungen
        // nicht blockieren.
        const task = reconnectSession(entry, connection, password, abort);
        void task.then(
          (session) => {
            sendResponse(connection, id, true, session);
          },
          (error) => {
            sendResponse(
              connection,
              id,
              false,
              undefined,
              error instanceof Error ? error.message : "reconnect-failed",
            );
          },
        );
        return;
      }
      if (action === "session.info") {
        const own = connection.session;
        if (!own) throw new Error("no-session");
        sendResponse(connection, id, true, summarizeSession(own));
        return;
      }
      const current = connection.session;
      if (!current) throw new Error("no-session");
      const value = applyClientAction(current, action, message.payload);
      sendResponse(connection, id, true, value);
      schedulePush(current);
    } catch (error) {
      sendResponse(
        connection,
        id,
        false,
        undefined,
        error instanceof Error ? error.message : "command-failed",
      );
      if (connection.session) schedulePush(connection.session);
    }
  };

  const enqueueCommand = (
    connection: ConnectionState,
    message: CommandMessage,
  ): void => {
    commandChain = commandChain.then(
      () => handleCommand(connection, message),
      () => handleCommand(connection, message),
    );
  };

  const handleHello = (connection: ConnectionState, message: DaemonClientMessage) => {
    if (connection.role !== "pending") return;
    if (connection.handshakeTimer !== null) {
      clearTimeout(connection.handshakeTimer);
      connection.handshakeTimer = null;
    }
    if (shuttingDown) {
      const welcome: WelcomeMessage = {
        type: "welcome",
        ok: false,
        error: "shutting-down",
      };
      sendJson(connection.socket, welcome);
      connection.role = "rejected";
      connection.socket.end();
      return;
    }
    if (
      message.type !== "hello" ||
      message.version !== DAEMON_PROTOCOL_VERSION
    ) {
      const welcome: WelcomeMessage = {
        type: "welcome",
        ok: false,
        error: "protocol",
      };
      sendJson(connection.socket, welcome);
      connection.role = "rejected";
      connection.socket.end();
      return;
    }
    const mode: DaemonMode = message.mode;
    if (mode === "control") {
      connection.role = "control";
      const summaries = allSummaries();
      const first = sessions.values().next().value as ActiveSession | undefined;
      const welcome: WelcomeMessage = {
        type: "welcome",
        ok: true,
        hasSession: sessions.size > 0,
        attached: hasAttachedConnection(),
        sessions: summaries,
      };
      if (first) {
        welcome.target = first.target;
        welcome.sessionId = first.id;
        welcome.connectionStatus = first.client.getConnectionStatus();
      }
      sendJson(connection.socket, welcome);
      return;
    }
    if (mode !== "attach") {
      const welcome: WelcomeMessage = {
        type: "welcome",
        ok: false,
        error: "protocol",
      };
      sendJson(connection.socket, welcome);
      connection.role = "rejected";
      connection.socket.end();
      return;
    }
    if (message.resume === true) {
      const selector =
        typeof message.select === "string" ? message.select : "";
      let targetSession: ActiveSession;
      try {
        targetSession = selectSession(selector);
      } catch (error) {
        const welcome: WelcomeMessage = {
          type: "welcome",
          ok: false,
          error:
            error instanceof Error ? error.message : "session-not-found",
          sessions: allSummaries(),
        };
        sendJson(connection.socket, welcome);
        connection.role = "rejected";
        connection.socket.end();
        return;
      }
      if (
        targetSession.connection !== null &&
        targetSession.connection !== connection
      ) {
        disconnectPreviousAttachment(targetSession.connection);
      }
      connection.role = "attached";
      connection.session = targetSession;
      targetSession.connection = connection;
      targetSession.pushedState = null;
      cancelIdle();
      const state = targetSession.client.getState();
      const welcome: WelcomeMessage = {
        type: "welcome",
        ok: true,
        hasSession: true,
        attached: true,
        target: targetSession.target,
        session: { ...targetSession.session },
        sessionId: targetSession.id,
        connectionStatus: targetSession.client.getConnectionStatus(),
        state,
        sessions: allSummaries(),
      };
      if (sendJson(connection.socket, welcome)) {
        targetSession.pushedState = state;
      }
      return;
    }
    connection.role = "attached";
    connection.session = null;
    cancelIdle();
    const welcome: WelcomeMessage = {
      type: "welcome",
      ok: true,
      hasSession: false,
      attached: true,
      sessions: allSummaries(),
    };
    sendJson(connection.socket, welcome);
  };

  const handleMessage = (
    connection: ConnectionState,
    raw: unknown,
  ): void => {
    if (!isRecord(raw) || typeof raw["type"] !== "string") return;
    if (raw["type"] === "hello") {
      handleHello(connection, raw as unknown as DaemonClientMessage);
      return;
    }
    if (raw["type"] === "command") {
      const command = raw as unknown as CommandMessage;
      if (typeof command.action !== "string") return;
      if (connection.role === "pending" || connection.role === "rejected") {
        if (command.id !== undefined) {
          sendResponse(connection, command.id, false, undefined, "not-attached");
        }
        return;
      }
      enqueueCommand(connection, command);
    }
  };

  const handleConnection = (socket: Socket) => {
    const connection: ConnectionState = {
      socket,
      role: "pending",
      buffer: "",
      session: null,
      waitingDrain: false,
      handshakeTimer: null,
    };
    sockets.add(connection);
    cancelIdle();
    connection.handshakeTimer = setTimeout(() => {
      connection.handshakeTimer = null;
      if (connection.role === "pending") socket.destroy();
    }, HANDSHAKE_TIMEOUT_MS);
    (connection.handshakeTimer as unknown as { unref?: () => void }).unref?.();
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string | Buffer) => {
      connection.buffer +=
        typeof chunk === "string" ? chunk : chunk.toString("utf8");
      if (connection.buffer.length > MAX_INBOUND_LINE_CHARS) {
        socket.destroy();
        return;
      }
      let newline = connection.buffer.indexOf("\n");
      while (newline >= 0) {
        const line = connection.buffer.slice(0, newline);
        connection.buffer = connection.buffer.slice(newline + 1);
        newline = connection.buffer.indexOf("\n");
        if (!line.trim()) continue;
        try {
          handleMessage(connection, JSON.parse(line));
        } catch {
        }
      }
    });
    socket.on("error", () => {
    });
    socket.on("close", () => {
      if (connection.handshakeTimer !== null) {
        clearTimeout(connection.handshakeTimer);
        connection.handshakeTimer = null;
      }
      sockets.delete(connection);
      detachConnection(connection);
      scheduleIdleIfNeeded();
    });
  };

  server = createServer(handleConnection);
  const previousUmask = isWindows ? null : process.umask(0o177);
  let listenError: unknown = null;
  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(endpoint);
    });
  } catch (error) {
    listenError = error;
  } finally {
    if (previousUmask !== null) process.umask(previousUmask);
  }
  if (listenError !== null) {
    if (await isDaemonListening(endpoint, 300)) {
      throw new DaemonAlreadyRunningError();
    }
    throw listenError;
  }
  server.on("error", () => {
  });
  if (!isWindows) {
    try {
      chmodSync(endpoint, 0o600);
    } catch {
    }
  }

  scheduleIdleIfNeeded();

  return {
    endpoint,
    stopped,
    stop: () => beginShutdown(null, undefined),
    getActiveClient: () => sessions.values().next().value?.client ?? null,
    getActiveClients: () =>
      [...sessions.values()].map((entry) => entry.client),
    isAttached: () => hasAttachedConnection(),
  };
}
