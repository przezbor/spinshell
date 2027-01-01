import { reveal } from "../obfuscation";

import { fetchFriends, type Friend } from "../friends";
import { fetchMessageInfo, type MessageInfo } from "../messages";
import {
  buildBrowserLoginUrl,
  invalidateSession,
  type SpinSession,
} from "../session";
import { fetchSpinPoints, type SpinPoints } from "../spinpoints";
import type { SpinTarget } from "../targets";
import { mentionsNick } from "./mentions";
import { compareUserNicks } from "./userSort";
import { replaceAwayPlaceholders } from "./awayPlaceholders";
import {
  awayCommand,
  backCommand,
  buildLoginPacket,
  closeDialogCommand,
  dialogCheckCommand,
  dialogEmoteCommand,
  dialogNoticeCommand,
  dialogPongCommand,
  dialogSayCommand,
  dialogTypingCommand,
  isOperator,
  isPermanentOperator,
  joinRoomCommand,
  leaveRoomCommand,
  openDialogCommand,
  roomEmoteCommand,
  roomModerationCommand,
  roomModeCommand,
  roomSayCommand,
  roomWarnCommand,
  sayPrivateCommand,
  sendDialogListCommand,
  serverKickBanCommand,
  serverMuteCommand,
  serverUserCountCommand,
  userListCommand,
  type RoomUserEntry,
  type ServerEvent,
} from "./protocol";
import {
  ChatTransport,
  type ChatTransportOptions,
  type TransportState,
  type TransportTiming,
} from "./transport";

export type { RoomUserEntry };

export const MAX_ENTRIES_PER_VIEW = 500;

function maskConsoleValue(value: string): string {
  const codePoints = Array.from(value);
  if (codePoints.length <= 6) return "*".repeat(codePoints.length);
  const stars = "*".repeat(codePoints.length - 6);
  return `${codePoints.slice(0, 3).join("")}${stars}${codePoints.slice(-3).join("")}`;
}

const LOGIN_LOGOUT_REJOIN_WINDOW_MS = 5_000;

export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "reconnecting"
  | "connected"
  | "error";

export interface ConnectionInfo {
  status: ConnectionStatus;
  reason?: string;
  httpStatus?: number;
  attempt?: number;
  maxAttempts?: number;
  retryInMs?: number;
  fatal?: boolean;
  detail?: string;
}

export type DialogAcceptMode = "all" | "reject" | "friends" | "friendsChannel";

export interface DialogPrivacySettings {
  acceptMode: DialogAcceptMode;
  limitDialogs: boolean;
  maxDialogs: string;
  sendRejectNotification: boolean;
  rejectMessage: string;
}

export interface AutoAwayReplySettings {
  enabled: boolean;
  message: string;
}

const DEFAULT_DIALOG_PRIVACY_SETTINGS: DialogPrivacySettings = {
  acceptMode: "all",
  limitDialogs: false,
  maxDialogs: reveal("Cg=="),
  sendRejectNotification: true,
  rejectMessage: "NOTE: User won't accept any more dialogs.",
};

const DEFAULT_AUTO_AWAY_REPLY_SETTINGS: AutoAwayReplySettings = {
  enabled: false,
  message: reveal("fnl0H0xaVksFH39eSF5Gfw=="),
};

const DIALOG_CHECK_SENTINEL = reveal("ZGZQSh9ZWlpTH14fW1ZMS0pNXV5RXFofVlEfS1daH1lQTVxaYg==");

export type TranscriptEntryType =
  | "message"
  | "emote"
  | "system"
  | "notice"
  | "error";

export type EntryParam = string | number | readonly string[];
export type EntryParams = Record<string, EntryParam>;

export type ConsoleEntryLevel = "info" | "success" | "warning" | "error";

export interface ConsoleEntry {
  id: string;
  ts: number;
  level: ConsoleEntryLevel;
  key: string;
  params?: EntryParams;
}

export interface TranscriptEntry {
  id: string;
  type: TranscriptEntryType;
  ts: number;
  nick?: string;
  text?: string;
  self?: boolean;
  rights?: number;
  nickStatuses?: Record<string, string>;
  nickRights?: Record<string, number>;
  key?: string;
  params?: EntryParams;
  direction?: "in" | "out";
  warning?: boolean;
}

export type RoomStatus = "joining" | "joined" | "failed";

export interface BanEntry {
  nick: string;
  reason: string;
}

export interface RoomState {
  name: string;
  visibleName: string;
  topic: string | null;
  homepage: string | null;
  forumBoard: string | null;
  status: RoomStatus;
  users: RoomUserEntry[];
  entries: TranscriptEntry[];
  mentions: number;
  unread: number;
  ownRights: 0 | 1 | 2;
  locked: boolean;
  banList: BanEntry[];
  joinErrorCode?: string;
  joinErrorRest?: string;
}

export interface DialogState {
  nick: string;
  online: boolean;
  away: boolean;
  awayText: string | null;
  typing: boolean;
  mentions: number;
  unread: number;
  entries: TranscriptEntry[];
}

export type ActiveView =
  | { kind: "room"; id: string }
  | { kind: "dialog"; id: string };

export interface AwayState {
  active: boolean;
  text: string | null;
}

export interface ChatState {
  connection: ConnectionInfo;
  latencyMs: number | null;
  latencyCountingSince: number | null;
  serverMode: number;
  serverRights: number;
  user: string;
  rooms: Record<string, RoomState>;
  roomOrder: string[];
  dialogs: Record<string, DialogState>;
  dialogOrder: string[];
  activeView: ActiveView | null;
  away: AwayState;
  consoleEntries: ConsoleEntry[];
}

export interface SessionDetails {
  session: string;
  secret: string;
  url: string;
}

export interface ChatClientContract {
  setPrivacySettings(settings: DialogPrivacySettings): void;
  setAutoAwaySettings(settings: AutoAwayReplySettings): void;
  connect(): void;
  close(): void;
  logout(): Promise<void>;
  // optional: proxy-clients mit daemon-gebundener session koennen die verbindung
  // ohne erneute passworteingabe neu aufbauen.
  reconnect?(): Promise<void>;
  subscribe(listener: () => void): () => void;
  getState(): ChatState;
  getConnectionStatus(): ConnectionStatus;
  getServerMode(): number;
  getTarget(): SpinTarget;
  getSessionDetails(): SessionDetails;
  selectConsole(): void;
  selectRoom(room: string): boolean;
  selectDialog(nick: string): boolean;
  joinRoom(rawName: string): boolean;
  setRejoinOnIdle(enabled: boolean): void;
  setShowAwayBackMessages(enabled: boolean): void;
  setMaxEntriesPerView(limit: number): void;
  leaveRoom(room: string): boolean;
  clearRoomEntries(room: string): boolean;
  sendRoomMessage(room: string, rawText: string): boolean;
  sendRoomEmote(room: string, rawText: string): boolean;
  warnUser(room: string, user: string, rawText: string): boolean;
  hideUser(room: string, nick: string): boolean;
  isUserHidden(room: string, nick: string): boolean;
  moderate(room: string, action: string, nick: string): boolean;
  serverKickBan(nick: string): boolean;
  serverMute(nick: string): boolean;
  requestBanList(room: string): boolean;
  setRoomLock(room: string, locked: boolean): boolean;
  openDialog(rawNick: string): boolean;
  closeDialog(nick: string): boolean;
  clearDialogEntries(nick: string): boolean;
  sendDialogMessage(nick: string, rawText: string): boolean;
  sendDialogEmote(nick: string, rawText: string): boolean;
  sendDialogNotice(nick: string, rawText: string): boolean;
  setDialogTyping(nick: string, typing: boolean): boolean;
  setAway(rawText: string): boolean;
  clearAway(): boolean;
  clearActiveEntries(): boolean;
}

export interface ChatTransportHandle {
  readonly serverMode: number;
  start(): void;
  send(line: string): void;
  reconnect(reason?: string): void;
  drop(): Promise<void>;
  close(): void;
}

export type ChatTransportFactory = (
  options: ChatTransportOptions,
) => ChatTransportHandle;

export interface ChatClientOptions {
  target: SpinTarget;
  session: SpinSession;
  // passwort nur fuer die web-abfragen nach dem login; wird nie protokolliert oder
  // persistiert.
  password?: string;
  transportFactory?: ChatTransportFactory;
  timing?: Partial<TransportTiming>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  maxEntriesPerView?: number;
  rejoinOnIdle?: boolean;
  showAwayBackMessages?: boolean;
  privacy?: Partial<DialogPrivacySettings>;
  autoAway?: Partial<AutoAwayReplySettings>;
  replaceSession?: boolean;
}

const defaultTransportFactory: ChatTransportFactory = (options) =>
  new ChatTransport(options);

interface ConsoleMessageRef {
  key: string;
  params?: EntryParams;
}

interface PendingIdleLeave {
  nick: string;
  status?: string;
  rights?: number;
}

function connectionErrorEntry(
  reason: string | undefined,
  httpStatus?: number,
): ConsoleMessageRef {
  if (!reason) {
    return { key: "connection.error.unknown", params: { code: "unknown" } };
  }
  if (reason === "http-429" || reason === "send-http-429") {
    return { key: "connection.error.rateLimited" };
  }
  const httpMatch = /^(?:send-)?http-(\d+)$/.exec(reason);
  if (httpMatch) {
    const raw = httpMatch[1];
    const parsed = raw !== undefined ? Number(raw) : NaN;
    const status: string | number = Number.isFinite(parsed)
      ? parsed
      : (httpStatus ?? "?");
    const numeric = Number(status);
    if (Number.isFinite(numeric) && numeric >= 500) {
      return { key: "connection.error.serverError", params: { status } };
    }
    return { key: "connection.error.httpClient", params: { status } };
  }
  if (reason.startsWith("send-")) {
    return {
      key: "connection.error.httpClient",
      params: { status: httpStatus ?? "?" },
    };
  }
  switch (reason) {
    case "reconnect-exhausted":
      return { key: "connection.error.reconnectExhausted" };
    case "kicked":
      return { key: "connection.error.kicked" };
    case "banned":
      return { key: "connection.error.banned" };
    case "second-window":
      return { key: "connection.error.secondWindow" };
    case "auth-failed":
      return { key: "connection.error.authFailed" };
    case "disconnected":
      return { key: "connection.error.disconnected" };
    case "client-closed":
      return { key: "connection.error.clientClosed" };
    default:
      return { key: "connection.error.unknown", params: { code: reason } };
  }
}

function friendDisplayName(friend: Friend): string {
  const name = friend.userName.trim();
  return name.length > 0 ? name : (reveal("HA==") + String(friend.userId));
}

function friendKey(friend: Friend): string {
  return friend.userId > 0
    ? `id:${friend.userId}`
    : `name:${friendDisplayName(friend).toLowerCase()}`;
}

function friendMap(friends: readonly Friend[]): Map<string, Friend> {
  const map = new Map<string, Friend>();
  for (const friend of friends) map.set(friendKey(friend), friend);
  return map;
}

function parseDialogLimit(value: string): number | null {
  const match = /^\s*([+-]?\d+)\s*$/.exec(value);
  if (!match) return null;
  const raw = match[1];
  if (raw === undefined) return null;
  const parsed = Number(raw);
  if (
    !Number.isFinite(parsed) ||
    parsed < -2_147_483_648 ||
    parsed > 2_147_483_647
  ) {
    return null;
  }
  return parsed;
}

const JOIN_ERROR_CODES = new Set([
  reveal("ew=="),
  reveal("eQ=="),
  reveal("eA=="),
  reveal("dw=="),
  reveal("dg=="),
  reveal("dQ=="),
  reveal("dA=="),
  reveal("cQ=="),
  reveal("cA=="),
  reveal("bw=="),
  reveal("bA=="),
  reveal("aw=="),
  reveal("ag=="),
]);

export class ChatClient implements ChatClientContract {
  private readonly target: SpinTarget;
  private readonly session: SpinSession;
  private readonly user: string;
  private password: string | undefined;
  private readonly transportFactory: ChatTransportFactory;
  private readonly timing: Partial<TransportTiming> | undefined;
  private readonly fetchImpl: typeof fetch | undefined;
  private readonly now: () => number;
  private maxEntries: number;
  private rejoinOnIdle: boolean;
  private showAwayBackMessages: boolean;
  private privacy: DialogPrivacySettings;
  private autoAway: AutoAwayReplySettings;

  private transport: ChatTransportHandle | null = null;
  private started = false;
  private closed = false;
  private closedByUser = false;
  private loggingOut = false;
  private terminalConnection: ConnectionInfo | null = null;
  private postLoginStarted = false;
  private postLoginController: AbortController | null = null;
  private friendFetchController: AbortController | null = null;
  private friendFetchQueued = false;
  private logoutController: AbortController | null = null;
  private logoutPromise: Promise<void> | null = null;

  private connection: ConnectionInfo = { status: "disconnected" };
  private latencyMs: number | null = null;
  private latencyCountingSince: number | null = null;
  private serverMode = 0;
  private serverRights = 0;
  private hasConnectedOnce = false;
  private showReconnectMessage = false;
  private loginLogoutRejoinUntil = 0;
  private loggedStreamEstablished = false;
  private loggedHandshake = false;
  private loggedLoggingIn = false;
  private friendNames = new Set<string>();
  private knownFriends: Map<string, Friend> | null = null;
  private awayStartedAt: number | null = null;

  private readonly rooms: Record<string, RoomState> = {};
  private roomOrder: string[] = [];
  private readonly hiddenUsers = new Map<string, Set<string>>();
  private readonly dialogs: Record<string, DialogState> = {};
  private dialogOrder: string[] = [];
  private activeView: ActiveView | null = null;
  private away: AwayState = { active: false, text: null };

  private readonly listeners = new Set<() => void>();
  private entrySeq = 0;
  private consoleSeq = 0;
  private consoleEntries: ConsoleEntry[] = [];

  private readonly pendingIdleLeaves = new Map<string, PendingIdleLeave[]>();
  private idleLeaveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: ChatClientOptions) {
    this.target = options.target;
    this.session = options.session;
    this.user = options.session.username;
    this.password = options.password;
    this.transportFactory = options.transportFactory ?? defaultTransportFactory;
    this.timing = options.timing;
    this.fetchImpl = options.fetchImpl;
    this.now = options.now ?? (() => Date.now());
    this.maxEntries = options.maxEntriesPerView ?? MAX_ENTRIES_PER_VIEW;
    this.rejoinOnIdle = options.rejoinOnIdle ?? false;
    this.showAwayBackMessages = options.showAwayBackMessages ?? true;
    this.privacy = {
      ...DEFAULT_DIALOG_PRIVACY_SETTINGS,
      ...options.privacy,
    };
    this.autoAway = {
      ...DEFAULT_AUTO_AWAY_REPLY_SETTINGS,
      ...options.autoAway,
    };
  }

  setPrivacySettings(settings: DialogPrivacySettings): void {
    this.privacy = { ...settings };
  }

  setAutoAwaySettings(settings: AutoAwayReplySettings): void {
    this.autoAway = { ...settings };
  }


  connect(): void {
    if (this.started || this.closed) return;
    this.started = true;
    this.connection = { status: "connecting" };
    this.resetConnectionLogFlags();
    this.resetLatency();
    this.logConsole("info", "console.log.session", {
      host: this.target.webHost,
    });
    if (this.session.session.length > 0) {
      this.logConsole("info", "console.log.sessionId", {
        session: maskConsoleValue(this.session.session),
      });
    }
    if (this.session.secret.length > 0) {
      this.logConsole("info", "console.log.secret", {
        secret: maskConsoleValue(this.session.secret),
      });
    }
    this.logConsole("info", "console.log.connecting", {
      port: this.target.serverPort,
    });
    this.emit();

    const transportOptions: ChatTransportOptions = {
      target: this.target,
      user: this.user,
      session: this.session.session,
      createLoginPacket: () =>
        buildLoginPacket({
          user: this.user,
          session: this.session.session,
          dialogNicks: this.dialogOrder
            .map((key) => this.dialogs[key]?.nick)
            .filter((nick): nick is string => typeof nick === "string"),
        }),
      onEvent: (event) => this.handleEvent(event),
      onState: (state) => this.handleTransportState(state),
      onLatencyStart: (startedAtMs) => this.handleLatencyStart(startedAtMs),
      onLatency: (rttMs) => this.handleLatency(rttMs),
    };
    if (this.timing) transportOptions.timing = this.timing;
    if (this.fetchImpl) transportOptions.fetchImpl = this.fetchImpl;
    transportOptions.now = this.now;

    this.transport = this.transportFactory(transportOptions);
    this.transport.start();
  }

  close(): void {
    this.logoutController?.abort();
    if (this.closed) return;
    this.closed = true;
    this.closedByUser = true;
    this.terminalConnection = null;
    this.resetLatency();
    this.password = undefined;
    this.postLoginController?.abort();
    this.postLoginController = null;
    this.abortFriendFetch();
    this.clearPendingIdleLeaves();
    this.logConsole("info", "console.log.connectionClosed");
    const transport = this.transport;
    if (transport) {
      transport.close();
    }
    if (this.connection.status !== "disconnected") {
      this.connection = { status: "disconnected", reason: "client-closed" };
      this.emit();
    }
    this.listeners.clear();
  }

  // session abmelden: zuerst die web-session genau einmal ueber den abmelde-link
  // ungueltig machen; erst danach die chat-verbindung geordnet trennen und den client
  // schliessen. keine wiederholungen; bei einem fehler bleibt der client offen, damit
  // ein erneuter versuch moeglich ist. ein spaeteres close() bricht einen laufenden
  // request ab und beendet den vorgang.
  logout(): Promise<void> {
    if (this.logoutPromise) return this.logoutPromise;
    this.loggingOut = true;
    this.closedByUser = true;
    const controller = new AbortController();
    this.logoutController = controller;
    const options: Parameters<typeof invalidateSession>[0] = {
      target: this.target,
      session: this.session.session,
      secret: this.session.secret,
      signal: controller.signal,
    };
    if (this.fetchImpl) options.fetchImpl = this.fetchImpl;
    const run = (async () => {
      try {
        await invalidateSession(options);
      } catch (error) {
        if (controller.signal.aborted && this.closed) {
          if (this.logoutController === controller) {
            this.logoutController = null;
          }
          return;
        }
        if (this.logoutController === controller) this.logoutController = null;
        this.logoutPromise = null;
        if (!this.closed) {
          this.loggingOut = false;
          this.closedByUser = false;
        }
        throw error;
      }
      if (controller.signal.aborted) {
        if (this.logoutController === controller) this.logoutController = null;
        return;
      }
      const transport = this.transport;
      if (transport) {
        try {
          await transport.drop();
        } catch {
        }
      }
      if (this.logoutController === controller) this.logoutController = null;
      if (!this.closed) this.close();
    })();
    this.logoutPromise = run;
    return run;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): ChatState {
    const rooms: Record<string, RoomState> = {};
    for (const key of this.roomOrder) {
      const room = this.rooms[key];
      if (room) {
        rooms[key] = {
          ...room,
          users: [...room.users],
          entries: [...room.entries],
          banList: room.banList.map((ban) => ({ ...ban })),
        };
      }
    }
    const dialogs: Record<string, DialogState> = {};
    for (const key of this.dialogOrder) {
      const dialog = this.dialogs[key];
      if (dialog) {
        dialogs[key] = { ...dialog, entries: [...dialog.entries] };
      }
    }
    return {
      connection: { ...this.connection },
      latencyMs: this.latencyMs,
      latencyCountingSince: this.latencyCountingSince,
      serverMode: this.serverMode,
      serverRights: this.serverRights,
      user: this.user,
      rooms,
      roomOrder: [...this.roomOrder],
      dialogs,
      dialogOrder: [...this.dialogOrder],
      activeView: this.activeView ? { ...this.activeView } : null,
      away: { ...this.away },
      consoleEntries: [...this.consoleEntries],
    };
  }

  getConnectionStatus(): ConnectionStatus {
    return this.connection.status;
  }

  getServerMode(): number {
    return this.serverMode;
  }

  getTarget(): SpinTarget {
    return this.target;
  }

  getSessionDetails(): SessionDetails {
    return {
      session: this.session.session,
      secret: this.session.secret,
      url: buildBrowserLoginUrl(this.target, this.session.session),
    };
  }

  private findRoom(
    rawName: string,
  ): { key: string; room: RoomState } | null {
    const wanted = rawName.trim().toLowerCase();
    if (!wanted) return null;
    for (const key of this.roomOrder) {
      if (key.toLowerCase() !== wanted) continue;
      const room = this.rooms[key];
      if (room) return { key, room };
    }
    return null;
  }


  selectConsole(): void {
    this.activeView = null;
    this.emit();
  }

  selectRoom(room: string): boolean {
    const found = this.findRoom(room);
    if (!found) return false;
    this.activeView = { kind: "room", id: found.key };
    found.room.mentions = 0;
    found.room.unread = 0;
    this.emit();
    return true;
  }

  selectDialog(nick: string): boolean {
    const key = nick.toLowerCase();
    const dialog = this.dialogs[key];
    if (!dialog) return false;
    this.activeView = { kind: "dialog", id: key };
    dialog.mentions = 0;
    dialog.unread = 0;
    this.emit();
    return true;
  }

  joinRoom(rawName: string): boolean {
    return this.joinRoomInternal(rawName, true);
  }

  setRejoinOnIdle(enabled: boolean): void {
    this.rejoinOnIdle = enabled;
  }

  setShowAwayBackMessages(enabled: boolean): void {
    this.showAwayBackMessages = enabled;
  }

  setMaxEntriesPerView(limit: number): void {
    if (!Number.isFinite(limit)) return;
    const next = Math.max(1, Math.floor(limit));
    if (next === this.maxEntries) return;
    this.maxEntries = next;
    let trimmed = false;
    for (const key of this.roomOrder) {
      const room = this.rooms[key];
      if (!room || room.entries.length <= next) continue;
      room.entries = room.entries.slice(room.entries.length - next);
      trimmed = true;
    }
    for (const key of this.dialogOrder) {
      const dialog = this.dialogs[key];
      if (!dialog || dialog.entries.length <= next) continue;
      dialog.entries = dialog.entries.slice(dialog.entries.length - next);
      trimmed = true;
    }
    if (this.consoleEntries.length > next) {
      this.consoleEntries = this.consoleEntries.slice(
        this.consoleEntries.length - next,
      );
      trimmed = true;
    }
    if (trimmed) this.emit();
  }

  private joinRoomInternal(rawName: string, focus: boolean): boolean {
    const name = rawName.trim();
    if (name.length === 0) return false;
    const existing = this.findRoom(name);
    if (existing) {
      if (existing.room.status !== "failed") {
        if (focus) {
          this.activeView = { kind: "room", id: existing.key };
          existing.room.mentions = 0;
          existing.room.unread = 0;
          this.emit();
        }
        return true;
      }
      this.removeRoomInternal(existing.key);
    }

    const room: RoomState = {
      name,
      visibleName: name,
      topic: null,
      homepage: null,
      forumBoard: null,
      status: "joining",
      users: [],
      entries: [],
      mentions: 0,
      unread: 0,
      ownRights: 0,
      locked: false,
      banList: [],
    };
    this.rooms[name] = room;
    this.hiddenUsers.set(name, new Set());
    this.roomOrder = [...this.roomOrder, name];
    if (focus) {
      this.activeView = { kind: "room", id: name };
      room.mentions = 0;
      room.unread = 0;
    }
    if (this.isConnected()) {
      this.transport?.send(joinRoomCommand(name));
    }
    this.emit();
    return true;
  }

  leaveRoom(room: string): boolean {
    const found = this.findRoom(room);
    if (!found) return false;
    if (this.isConnected()) {
      this.transport?.send(leaveRoomCommand(found.room.name));
    }
    this.removeRoomInternal(found.key);
    this.emit();
    return true;
  }

  private removeRoomInternal(room: string): void {
    const found = this.findRoom(room);
    if (!found) return;
    const { key } = found;
    delete this.rooms[key];
    this.hiddenUsers.delete(key);
    this.cancelPendingIdleLeavesForRoom(key);
    this.roomOrder = this.roomOrder.filter((name) => name !== key);
    if (this.activeView?.kind === "room" && this.activeView.id === key) {
      this.activeView = null;
      this.ensureValidActiveView();
    }
  }

  clearRoomEntries(room: string): boolean {
    const found = this.findRoom(room);
    if (!found) return false;
    found.room.entries = [];
    this.emit();
    return true;
  }

  sendRoomMessage(room: string, rawText: string): boolean {
    const text = rawText.trim();
    const state = this.findRoom(room)?.room;
    if (!text || !state || state.status !== "joined" || !this.isConnected()) {
      return false;
    }
    this.transport?.send(roomSayCommand(state.name, text, this.serverMode));
    return true;
  }

  sendRoomEmote(room: string, rawText: string): boolean {
    const text = rawText.trim();
    const state = this.findRoom(room)?.room;
    if (!text || !state || state.status !== "joined" || !this.isConnected()) {
      return false;
    }
    this.transport?.send(roomEmoteCommand(state.name, text, this.serverMode));
    return true;
  }

  warnUser(room: string, user: string, rawText: string): boolean {
    const text = rawText.trim();
    const state = this.findRoom(room)?.room;
    if (!user || !state || state.ownRights < 1 || !this.isConnected()) {
      return false;
    }
    this.transport?.send(roomWarnCommand(state.name, user, text, this.serverMode));
    return true;
  }

  hideUser(room: string, nick: string): boolean {
    const found = this.findRoom(room);
    if (!found || !nick.trim()) return false;
    if (nick.toLowerCase() === this.user.toLowerCase()) return false;
    const key = nick.toLowerCase();
    const hidden = this.hiddenUsers.get(found.key);
    if (hidden) {
      hidden.add(key);
    } else {
      this.hiddenUsers.set(found.key, new Set([key]));
    }
    this.emit();
    return true;
  }

  isUserHidden(room: string, nick: string): boolean {
    const found = this.findRoom(room);
    if (!found) return false;
    return this.hiddenUsers.get(found.key)?.has(nick.toLowerCase()) ?? false;
  }

  moderate(room: string, action: string, nick: string): boolean {
    const state = this.findRoom(room)?.room;
    if (!state || state.ownRights < 1 || !nick || !this.isConnected()) {
      return false;
    }
    this.transport?.send(roomModerationCommand(state.name, action, nick));
    return true;
  }

  serverKickBan(nick: string): boolean {
    const target = nick.trim();
    if (!target || this.serverRights < 3 || !this.isConnected()) return false;
    this.transport?.send(serverKickBanCommand(target));
    return true;
  }

  serverMute(nick: string): boolean {
    const target = nick.trim();
    if (!target || this.serverRights < 3 || !this.isConnected()) return false;
    this.transport?.send(serverMuteCommand(target));
    return true;
  }

  requestBanList(room: string): boolean {
    const state = this.findRoom(room)?.room;
    if (!state || !this.isConnected()) return false;
    this.transport?.send(roomModeCommand(state.name, reveal("Dg==")));
    return true;
  }

  setRoomLock(room: string, locked: boolean): boolean {
    const state = this.findRoom(room)?.room;
    if (!state || state.ownRights < 1 || !this.isConnected()) return false;
    this.transport?.send(roomModeCommand(state.name, locked ? reveal("Ww==") : reveal("ew==")));
    return true;
  }


  openDialog(rawNick: string): boolean {
    const nick = rawNick.trim();
    if (!nick) return false;
    if (nick.toLowerCase() === this.user.toLowerCase()) return false;
    const existing = this.dialogs[nick.toLowerCase()];
    if (existing) {
      this.activeView = { kind: "dialog", id: nick.toLowerCase() };
      existing.mentions = 0;
      existing.unread = 0;
      this.emit();
      return true;
    }
    const dialog = this.createDialog(nick, false);
    this.activeView = { kind: "dialog", id: dialog.nick.toLowerCase() };
    dialog.mentions = 0;
    dialog.unread = 0;
    this.emit();
    return true;
  }

  private createDialog(nick: string, auto: boolean): DialogState {
    const key = nick.toLowerCase();
    const existing = this.dialogs[key];
    if (existing) return existing;
    const dialog: DialogState = {
      nick,
      online: true,
      away: false,
      awayText: null,
      typing: false,
      mentions: 0,
      unread: 0,
      entries: [],
    };
    this.dialogs[key] = dialog;
    this.dialogOrder = [...this.dialogOrder, key];
    if (this.isConnected()) {
      this.transport?.send(openDialogCommand(nick));
      if (!auto) this.transport?.send(dialogCheckCommand(nick));
    }
    return dialog;
  }

  closeDialog(nick: string): boolean {
    const key = nick.toLowerCase();
    const dialog = this.dialogs[key];
    if (!dialog) return false;
    if (this.isConnected()) this.transport?.send(closeDialogCommand(dialog.nick));
    this.removeDialogInternal(key);
    this.emit();
    return true;
  }

  private removeDialogInternal(key: string): void {
    if (!this.dialogs[key]) return;
    delete this.dialogs[key];
    this.dialogOrder = this.dialogOrder.filter((entry) => entry !== key);
    if (this.activeView?.kind === "dialog" && this.activeView.id === key) {
      this.activeView = null;
      this.ensureValidActiveView();
    }
  }

  clearDialogEntries(nick: string): boolean {
    const dialog = this.dialogs[nick.toLowerCase()];
    if (!dialog) return false;
    dialog.entries = [];
    this.emit();
    return true;
  }

  sendDialogMessage(nick: string, rawText: string): boolean {
    const text = rawText.trim();
    const dialog = this.dialogs[nick.toLowerCase()];
    if (!text || !dialog || !this.isConnected()) return false;
    this.transport?.send(dialogSayCommand(dialog.nick, text, this.serverMode));
    return true;
  }

  sendDialogEmote(nick: string, rawText: string): boolean {
    const text = rawText.trim();
    const dialog = this.dialogs[nick.toLowerCase()];
    if (!text || !dialog || !this.isConnected()) return false;
    this.transport?.send(dialogEmoteCommand(dialog.nick, text, this.serverMode));
    return true;
  }

  sendDialogNotice(nick: string, rawText: string): boolean {
    const text = rawText.trim();
    const dialog = this.dialogs[nick.toLowerCase()];
    if (!text || !dialog || !this.isConnected()) return false;
    this.transport?.send(
      dialogNoticeCommand(dialog.nick, text, this.serverMode),
    );
    this.appendDialogEntry(
      dialog,
      this.makeEntry({
        type: "notice",
        nick: this.user,
        text,
        self: true,
      }),
    );
    this.emit();
    return true;
  }

  setDialogTyping(nick: string, typing: boolean): boolean {
    const dialog = this.dialogs[nick.toLowerCase()];
    if (!dialog || !this.isConnected()) return false;
    this.transport?.send(dialogTypingCommand(dialog.nick, typing));
    return true;
  }


  setAway(rawText: string): boolean {
    const cleaned = rawText
      .slice(0, 200)
      .replace(/\d{5,}/g, "")
      .replace(/http:\/\/\S+/g, "")
      .replace(/www\.\s*[a-zA-Z0-9.]+/g, "");
    if (cleaned.trim().length === 0) return this.clearAway();
    const startedAt = this.now();
    this.awayStartedAt = startedAt;
    const processed = replaceAwayPlaceholders(
      cleaned,
      startedAt,
      startedAt,
      () => this.autoAway.message,
    );
    this.away = { active: true, text: processed };
    if (this.isConnected()) {
      this.transport?.send(awayCommand(processed, this.serverMode));
    }
    this.logConsole("info", "console.log.awayOn", { text: processed });
    this.emit();
    return true;
  }

  clearAway(): boolean {
    if (!this.away.active) return false;
    if (this.isConnected()) this.transport?.send(backCommand());
    this.away = { active: false, text: null };
    this.awayStartedAt = null;
    this.logConsole("info", "console.log.awayOff");
    this.emit();
    return true;
  }

  clearActiveEntries(): boolean {
    const view = this.activeView;
    if (!view) return false;
    if (view.kind === "room") return this.clearRoomEntries(view.id);
    return this.clearDialogEntries(view.id);
  }


  private isConnected(): boolean {
    return (
      !this.closed &&
      !this.loggingOut &&
      this.connection.status === "connected"
    );
  }

  private resetLatency(): void {
    this.latencyMs = null;
    this.latencyCountingSince = null;
  }

  private resetConnectionLogFlags(): void {
    this.loggedStreamEstablished = false;
    this.loggedHandshake = false;
    this.loggedLoggingIn = false;
  }

  private handleLatencyStart(startedAtMs: number): void {
    if (this.closed || this.loggingOut || this.terminalConnection) return;
    if (
      this.connection.status === "disconnected" ||
      this.connection.status === "error"
    ) {
      return;
    }
    if (!Number.isFinite(startedAtMs)) return;
    this.latencyMs = null;
    this.latencyCountingSince = startedAtMs;
    this.emit();
  }

  private handleLatency(rttMs: number): void {
    if (this.closed || this.loggingOut || this.terminalConnection) return;
    if (
      this.connection.status === "disconnected" ||
      this.connection.status === "error"
    ) {
      return;
    }
    if (!Number.isFinite(rttMs)) return;
    const truncated = Math.max(0, Math.floor(rttMs));
    if (
      this.latencyMs === truncated &&
      this.latencyCountingSince === null
    ) {
      return;
    }
    this.latencyMs = truncated;
    this.latencyCountingSince = null;
    this.emit();
  }

  private handleTransportState(state: TransportState): void {
    if (this.closed || this.loggingOut || this.terminalConnection) return;
    switch (state.name) {
      case "connecting": {
        const reconnecting =
          (state.attempt ?? 0) > 0 ||
          this.connection.status === "reconnecting";
        this.resetLatency();
        this.resetConnectionLogFlags();
        this.connection = {
          status: reconnecting ? "reconnecting" : "connecting",
          reason: state.reason,
          attempt: state.attempt,
          maxAttempts: state.maxAttempts,
        };
        if (reconnecting) this.markConnectionLostNotice();
        this.emit();
        return;
      }
      case "reconnecting": {
        this.resetLatency();
        this.resetConnectionLogFlags();
        this.connection = {
          status: "reconnecting",
          reason: state.reason,
          attempt: state.attempt,
          maxAttempts: state.maxAttempts,
          retryInMs: state.retryInMs,
        };
        this.markConnectionLostNotice();
        const attempt = Math.max(1, state.attempt ?? 1);
        const maxAttempts = Math.max(attempt, state.maxAttempts ?? attempt);
        this.logConsole("warning", "console.log.reconnecting", {
          attempt,
          maxAttempts,
        });
        this.emit();
        return;
      }
      case "streaming": {
        if (!this.loggedStreamEstablished) {
          this.loggedStreamEstablished = true;
          this.logConsole("info", "console.log.streaming");
        }
        this.emit();
        return;
      }
      case "closed": {
        this.resetLatency();
        if (this.closedByUser) {
          this.connection = { status: "disconnected", reason: "client-closed" };
          this.emit();
          return;
        }
        const conn: ConnectionInfo = {
          status: "error",
          reason: state.reason ?? "closed",
          fatal: state.fatal ?? true,
        };
        if (state.httpStatus !== undefined) conn.httpStatus = state.httpStatus;
        if (state.reason && /^http-\d+$/.test(state.reason)) conn.fatal = true;
        this.terminalConnection = conn;
        this.connection = conn;
        const ref = connectionErrorEntry(conn.reason, state.httpStatus);
        this.logConsole("error", ref.key, ref.params);
        this.emit();
        return;
      }
    }
  }

  private markConnectionLostNotice(): void {
    if (!this.hasConnectedOnce || this.showReconnectMessage) return;
    this.showReconnectMessage = true;
    this.logConsole("warning", "connection.lost");
    const entry = (): TranscriptEntry =>
      this.systemEntry("connection.lost");
    for (const key of this.roomOrder) {
      const room = this.rooms[key];
      if (room && room.status !== "failed") {
        this.appendRoomEntry(room, entry());
      }
    }
    for (const key of this.dialogOrder) {
      const dialog = this.dialogs[key];
      if (dialog) {
        this.appendDialogEntry(dialog, entry());
      }
    }
  }

  private terminate(reason: string, detail?: string): void {
    if (this.terminalConnection) return;
    this.resetLatency();
    const conn: ConnectionInfo = { status: "error", reason, fatal: true };
    if (detail !== undefined) conn.detail = detail;
    this.terminalConnection = conn;
    this.connection = conn;
    const ref = connectionErrorEntry(reason);
    this.logConsole("error", ref.key, ref.params);
    this.emit();
    this.transport?.close();
  }


  private handleEvent(event: ServerEvent): void {
    if (this.closed || this.loggingOut) return;
    if (
      event.type !== "room-leave" ||
      !this.isBatchedIdleLeave(event)
    ) {
      this.flushIdleLeaves();
    }
    switch (event.type) {
      case "server-info":
        this.serverMode = event.mode;
        this.logConsole("info", "console.log.serverInfo", {
          mode: event.mode,
          version: event.version,
        });
        if (!this.loggedHandshake) {
          this.loggedHandshake = true;
          this.logConsole("info", "console.log.handshake");
          this.logConsole("info", "console.log.sendingClientAuth");
          if (!this.loggedLoggingIn) {
            this.loggedLoggingIn = true;
            this.logConsole("info", "console.log.loggingIn", {
              nick: this.user,
            });
          }
          this.logConsole("info", "console.log.sendingPassword");
        }
        this.emit();
        return;
      case "connected":
        this.handleConnected();
        return;
      case "disconnected": {
        const kind = event.code.charAt(0);
        if (kind === reveal("fg==")) this.terminate("kicked", event.code);
        else if (kind === reveal("fQ==")) this.terminate("banned", event.code);
        else if (kind === reveal("fA==")) this.terminate("second-window", event.code);
        else this.terminate("disconnected", event.code);
        return;
      }
      case "auth":
        if (!event.ok) this.terminate("auth-failed");
        return;
      case "server-rights":
        this.serverRights = event.rights;
        if (event.rightsText.length > 0) {
          this.logConsole("info", "console.log.serverRights", {
            rights: event.rightsText,
          });
        }
        this.emit();
        return;
      case "room-message":
        this.handleRoomMessage(event);
        return;
      case "room-join":
        this.handleRoomJoin(event);
        return;
      case "room-leave":
        this.handleRoomLeave(event);
        return;
      case "room-users":
        this.handleRoomUsers(event);
        return;
      case "room-info":
        this.handleRoomInfo(event);
        return;
      case "room-mode":
        this.handleRoomMode(event);
        return;
      case "room-rights":
        this.handleRoomRights(event);
        return;
      case "dialog-message":
        this.handleDialogMessage(event);
        return;
      case "dialog-list":
        this.handleDialogList(event.nicks);
        return;
      case "dialog-blocked":
        this.handleDialogBlocked(event.nick, event.reason);
        return;
      case "dialog-closed":
        this.handleDialogClosed(event.nick);
        return;
      case "dialog-state":
        this.handleDialogState(event.nick, event.state, event.text);
        return;
      case "dialog-status":
        this.handleDialogStatus(event.nick, event.code);
        return;
      case "room-status":
        this.handleRoomStatus(event.room, event.code);
        return;
      case "user-offline":
        this.handleUserOffline(event.nick);
        return;
      case "server-user-count":
        if (event.count !== null) {
          this.logConsole("info", "console.log.serverUserCount", {
            count: event.count,
          });
          this.emit();
        }
        return;
      case "friend-online":
        this.logConsole("info", "console.log.friendOnline", {
          nick: event.nick,
        });
        this.emit();
        return;
      case "friend-offline":
        this.logConsole("info", "console.log.friendOffline", {
          nick: event.nick,
        });
        this.emit();
        return;
      case "friend-away":
        this.logConsole("info", "console.log.friendAway", {
          nick: event.nick,
          text: event.awayMessage,
        });
        this.emit();
        return;
      case "friend-back":
        this.logConsole("info", "console.log.friendReturn", {
          nick: event.nick,
        });
        this.emit();
        return;
      case "connection-lost":
        this.markConnectionLostNotice();
        this.emit();
        this.transport?.reconnect("connection-lost");
        return;
      case "connection-error":
        this.logConsole("warning", "console.log.connectionFailed");
        this.markConnectionLostNotice();
        this.emit();
        this.transport?.reconnect("connection-error");
        return;
      case "notification":
        this.handleNotification(event);
        return;
      case "unknown":
        return;
    }
  }

  private handleNotification(
    event: Extract<ServerEvent, { type: "notification" }>,
  ): void {
    const first = event.fields[0] ?? "";
    switch (event.notifType) {
      case reveal("Wg=="):
        if (first.length > 0) {
          this.logConsole("info", "console.log.friendRequest", { name: first });
          this.emit();
        }
        return;
      case reveal("Uw=="):
        this.requestFriendsFetch("refresh");
        return;
      case reveal("Tg=="):
        if (first.length > 0) {
          this.logConsole("info", "console.log.notifications.mailSender", {
            sender: first,
          });
          this.emit();
        }
        return;
      case reveal("XQ=="):
      case reveal("XA=="): {
        const sender = event.raw.substring(2);
        if (sender.length > 0) {
          this.logConsole(
            "info",
            event.notifType === reveal("XQ==")
              ? "console.log.notifications.guestbookSender"
              : "console.log.notifications.giftSender",
            { sender },
          );
          this.emit();
        }
        return;
      }
      case reveal("Ww=="):
        if (first.length > 0) {
          this.logConsole(
            "info",
            "console.log.notifications.blogCommentSender",
            { sender: first },
          );
          this.emit();
        }
        return;
      default:
        return;
    }
  }

  private handleConnected(): void {
    const wasFirstConnect = !this.hasConnectedOnce;
    this.hasConnectedOnce = true;
    this.loginLogoutRejoinUntil = this.now() + LOGIN_LOGOUT_REJOIN_WINDOW_MS;
    this.connection = { status: "connected" };
    const transport = this.transport;

    if (!this.loggedLoggingIn) {
      this.loggedLoggingIn = true;
      this.logConsole("info", "console.log.loggingIn", { nick: this.user });
    }

    transport?.send(
      sendDialogListCommand(
        this.dialogOrder
          .map((key) => this.dialogs[key]?.nick)
          .filter((nick): nick is string => typeof nick === "string"),
      ),
    );
    transport?.send(serverUserCountCommand());

    if (this.showReconnectMessage) {
      this.showReconnectMessage = false;
      this.logConsole("success", "connection.restored");
      const restoredEntry = (): TranscriptEntry =>
        this.systemEntry("connection.restored");
      for (const key of [...this.roomOrder]) {
        const room = this.rooms[key];
        if (!room || room.status === "failed") continue;
        room.status = "joining";
        room.users = [];
        room.ownRights = 0;
        room.locked = false;
        room.banList = [];
        room.joinErrorCode = undefined;
        room.joinErrorRest = undefined;
        this.appendRoomEntry(room, restoredEntry());
        transport?.send(joinRoomCommand(room.name));
      }
      for (const key of this.dialogOrder) {
        const dialog = this.dialogs[key];
        if (!dialog) continue;
        dialog.typing = false;
        this.appendDialogEntry(dialog, restoredEntry());
      }
    } else {
      if (wasFirstConnect) {
        this.logConsole("success", "console.log.loggedIn", {
          nick: this.user,
        });
        this.startPostLoginRequests();
      }
      for (const key of [...this.roomOrder]) {
        const room = this.rooms[key];
        if (room && room.status === "joining") {
          transport?.send(joinRoomCommand(room.name));
        }
      }
    }

    if (this.away.active && this.away.text !== null) {
      transport?.send(awayCommand(this.away.text, this.serverMode));
    } else {
      transport?.send(backCommand());
    }
    this.emit();
  }


  // nach dem ersten erfolgreichen login einmalig freundesliste,
  // benachrichtigungsinfo und punktestand laden und lokalisiert im client-log
  // zusammenfassen. zugangsdaten und cookies nie protokollieren; close() bricht offene
  // anfragen ab.
  private startPostLoginRequests(): void {
    if (this.postLoginStarted || this.closed) return;
    const password = this.password;
    if (!password) return;
    this.postLoginStarted = true;
    const controller = new AbortController();
    this.postLoginController = controller;
    const fetchImpl = this.fetchImpl ?? fetch;
    const baseOptions = {
      target: this.target,
      user: this.user,
      password,
      fetchImpl,
      signal: controller.signal,
    };

    this.requestFriendsFetch("initial");
    const messageInfo = fetchMessageInfo(baseOptions);
    const spinPointsLog = fetchSpinPoints({
      target: this.target,
      session: this.session.session,
      fetchImpl,
      signal: controller.signal,
    }).then(
      (points) => this.logSpinPointsResult(points),
      () => this.logPostLoginFailure("console.log.spinpoints.failed"),
    );
    void messageInfo.then(
      (info) =>
        spinPointsLog.then(() => this.logMessageInfoResult(info)),
      () =>
        spinPointsLog.then(() =>
          this.logPostLoginFailure("console.log.notifications.failed"),
        ),
    );
  }

  private abortFriendFetch(): void {
    this.friendFetchController?.abort();
    this.friendFetchController = null;
    this.friendFetchQueued = false;
  }

  private requestFriendsFetch(reason: "initial" | "refresh"): void {
    if (this.closed || this.loggingOut) return;
    const password = this.password;
    if (!password) return;
    if (this.friendFetchController) {
      if (reason === "refresh") this.friendFetchQueued = true;
      return;
    }
    const controller = new AbortController();
    this.friendFetchController = controller;
    const fetchImpl = this.fetchImpl ?? fetch;
    void fetchFriends({
      target: this.target,
      user: this.user,
      password,
      fetchImpl,
      signal: controller.signal,
    })
      .then(
        (friends) => {
          if (this.closed || this.loggingOut || controller.signal.aborted) {
            return;
          }
          if (reason === "initial" || this.knownFriends === null) {
            this.logFriendsResult(friends);
          } else {
            this.logFriendsChange(friends);
          }
        },
        () => {
          if (this.closed || this.loggingOut || controller.signal.aborted) {
            return;
          }
          this.logPostLoginFailure("console.log.friends.failed");
        },
      )
      .finally(() => {
        if (this.friendFetchController !== controller) return;
        this.friendFetchController = null;
        if (this.friendFetchQueued) {
          this.friendFetchQueued = false;
          this.requestFriendsFetch("refresh");
        }
      });
  }

  private logFriendsChange(friends: readonly Friend[]): void {
    if (this.closed) return;
    const previous = this.knownFriends;
    if (previous === null) {
      this.logFriendsResult(friends);
      return;
    }
    const next = friendMap(friends);
    this.knownFriends = next;
    this.friendNames = new Set(
      friends.map((friend) => friendDisplayName(friend).toLowerCase()),
    );
    let changed = false;
    for (const [key, friend] of previous) {
      if (next.has(key)) continue;
      this.logConsole("info", "console.log.friends.removed", {
        name: friendDisplayName(friend),
      });
      changed = true;
    }
    for (const [key, friend] of next) {
      if (previous.has(key)) continue;
      this.logConsole("info", "console.log.friends.added", {
        name: friendDisplayName(friend),
      });
      changed = true;
    }
    if (changed) this.emit();
  }

  private logFriendsResult(friends: readonly Friend[]): void {
    if (this.closed) return;
    this.knownFriends = friendMap(friends);
    this.friendNames = new Set(
      friends.map((friend) => friendDisplayName(friend).toLowerCase()),
    );
    if (friends.length === 0) {
      this.logConsole("info", "console.log.friends.empty");
      this.emit();
      return;
    }
    const online = friends.filter((friend) => friend.userIsOnline > 0);
    const onlineNames = online.map(friendDisplayName);
    const summaryBase =
      friends.length === 1 ? "one" : "other";
    if (online.length > 0) {
      this.logConsole(
        "info",
        `console.log.friends.summaryOnline.${summaryBase}`,
        {
          count: friends.length,
          online: online.length,
          names: onlineNames,
        },
      );
    } else {
      this.logConsole("info", `console.log.friends.summary.${summaryBase}`, {
        count: friends.length,
        online: 0,
      });
    }
    if (online.length > 0) {
      for (const friend of online) {
        const away = friend.awayMessage.replace(/\s+/g, " ").trim();
        if (away.length === 0) continue;
        this.logConsole("info", "console.log.friends.away", {
          nick: friendDisplayName(friend),
          text: away,
        });
      }
    }
    this.emit();
  }

  private logMessageInfoResult(info: MessageInfo): void {
    if (this.closed) return;
    const buckets: ReadonlyArray<readonly [string, number]> = [
      ["console.log.notifications.mail", info.unreadMails],
      ["console.log.notifications.guestbook", info.unreadGbEntries],
      ["console.log.notifications.gift", info.pendingGifts],
      ["console.log.notifications.imageComment", info.unreadImageComments],
      ["console.log.notifications.blogComment", info.unreadBlogComments],
    ];
    let any = false;
    for (const [base, count] of buckets) {
      if (count <= 0) continue;
      this.logConsole(
        "info",
        `${base}.${count === 1 ? "one" : "other"}`,
        { count },
      );
      any = true;
    }
    if (!any) this.logConsole("info", "console.log.notifications.none");
    this.emit();
  }

  private logSpinPointsResult(points: SpinPoints): void {
    if (this.closed) return;
    this.logConsole("info", "console.log.spinpoints", {
      count: points.total,
    });
    this.emit();
  }

  private logPostLoginFailure(key: string): void {
    if (this.closed) return;
    this.logConsole("error", key);
    this.emit();
  }


  private handleRoomMessage(
    event: Extract<ServerEvent, { type: "room-message" }>,
  ): void {
    const found = this.findRoom(event.room);
    if (!found) return;
    const { key, room } = found;
    const hidden = this.hiddenUsers.get(key);
    if (
      hidden &&
      event.nick.toLowerCase() !== this.user.toLowerCase() &&
      hidden.has(event.nick.toLowerCase())
    ) {
      return;
    }
    const self = event.nick.toLowerCase() === this.user.toLowerCase();
    switch (event.kind) {
      case "say":
      case "echo":
      case "dialog-echo": {
        this.appendRoomEntry(
          room,
          this.makeEntry({
            type: "message",
            nick: event.nick,
            text: event.text,
            self,
            rights: event.rights,
          }),
        );
        this.emit();
        return;
      }
      case "emote": {
        this.appendRoomEntry(
          room,
          this.makeEntry({
            type: "emote",
            nick: event.nick,
            text: event.text,
            self,
            rights: event.rights,
          }),
        );
        this.emit();
        return;
      }
      case "control":
        this.handleRoomControl(room, event);
        return;
      default:
        return;
    }
  }

  private handleRoomControl(
    room: RoomState,
    event: Extract<ServerEvent, { type: "room-message" }>,
  ): void {
    const control = event.control;
    if (!control) return;

    if (control.command === reveal("XkheRg==")) {
      const targetLower = event.nick.toLowerCase();
      const isAway = control.args[0] === reveal("Dg==");
      let changed = false;
      room.users = room.users.map((user) => {
        if (user.nick.toLowerCase() !== targetLower) return user;
        const base = user.status.replace(new RegExp(reveal("Xg=="), "g"), "");
        const status = isAway ? (base + reveal("Xg==")) : base;
        if (status === user.status) return user;
        changed = true;
        return { ...user, status };
      });
      if (this.showAwayBackMessages) {
        this.appendRoomEntry(
          room,
          this.systemEntry(isAway ? "room.userAway" : "room.userBack", {
            nick: event.nick,
            room: event.room,
          }),
        );
        changed = true;
      }
      if (changed) this.emit();
      return;
    }

    if (control.command === reveal("SF5NUQ==")) {
      if (!isOperator(event.rights)) return;
      const warned = control.args[0] ?? "";
      const warnText = control.args[1] ?? "";
      const warnedLower = warned.toLowerCase();
      let entry: TranscriptEntry | null = null;
      if (warnedLower === this.user.toLowerCase()) {
        entry =
          warnText.length > 0
            ? {
                ...this.systemEntry("room.warned.selfReason", {
                  op: event.nick,
                  text: warnText,
                  room: event.room,
                }),
                warning: true,
              }
            : {
                ...this.systemEntry("room.warned.self", {
                  op: event.nick,
                  room: event.room,
                }),
                warning: true,
              };
      } else if (
        room.ownRights > 0 &&
        room.users.some((user) => user.nick.toLowerCase() === warnedLower)
      ) {
        entry = {
          ...this.systemEntry("room.warned.other", {
            user: warned,
            op: event.nick,
            room: event.room,
          }),
          warning: true,
        };
      }
      if (entry) {
        this.appendRoomEntry(room, entry);
        this.emit();
      }
    }
  }

  private handleRoomJoin(
    event: Extract<ServerEvent, { type: "room-join" }>,
  ): void {
    const room = this.findRoom(event.room)?.room;
    if (!room) return;
    if (event.nick.toLowerCase() === reveal("XVBL")) return;

    const entry: RoomUserEntry = {
      nick: event.nick,
      rights: event.rights,
      status: event.flags,
    };
    const index = room.users.findIndex(
      (user) => user.nick.toLowerCase() === event.nick.toLowerCase(),
    );
    if (index >= 0) {
      const next = [...room.users];
      next[index] = entry;
      room.users = next;
    } else {
      room.users = [...room.users, entry];
    }

    if (event.nick.toLowerCase() === this.user.toLowerCase()) {
      room.status = "joined";
      room.joinErrorCode = undefined;
      room.joinErrorRest = undefined;
      room.ownRights = isPermanentOperator(event.rights)
        ? 2
        : isOperator(event.rights)
          ? 1
          : 0;
      room.locked = false;
      room.banList = [];
    }

    this.appendRoomEntry(
      room,
      this.systemEntry(
        "room.userJoined",
        { nick: event.nick, room: event.room },
        "in",
        event.flags ? { [event.nick]: event.flags } : undefined,
        event.nick && event.nick !== "-"
          ? { [event.nick]: event.rights }
          : undefined,
      ),
    );
    this.emit();
  }

  private handleRoomLeave(
    event: Extract<ServerEvent, { type: "room-leave" }>,
  ): void {
    const isSelf = event.nick.toLowerCase() === this.user.toLowerCase();
    const found = this.findRoom(event.room);
    if (!found) {
      if (
        isSelf &&
        event.leaveType === reveal("bQ==") &&
        this.now() <= this.loginLogoutRejoinUntil
      ) {
        this.joinRoomInternal(event.room, false);
      }
      return;
    }
    const { key, room } = found;
    if (event.leaveType === reveal("eg==")) return;
    if (event.nick.toLowerCase() === reveal("XVBL")) return;

    const statuses = new Map<string, string>();
    const rights = new Map<string, number>();
    for (const user of room.users) {
      statuses.set(user.nick.toLowerCase(), user.status);
      rights.set(user.nick.toLowerCase(), user.rights);
    }
    if (event.flags) statuses.set(event.nick.toLowerCase(), event.flags);
    const statusOf = (nick: string): string | undefined =>
      statuses.get(nick.toLowerCase());
    const rightsOf = (nick: string): number | undefined => {
      const lower = nick.toLowerCase();
      const known = rights.get(lower);
      if (known !== undefined) return known;
      return lower === event.nick.toLowerCase() ? event.rights : undefined;
    };

    if (!isSelf && event.leaveType === reveal("cw==")) {
      room.users = room.users.filter(
        (user) => user.nick.toLowerCase() !== event.nick.toLowerCase(),
      );
      this.queueIdleLeave(
        key,
        event.nick,
        statusOf(event.nick),
        rightsOf(event.nick),
      );
      this.emit();
      return;
    }

    if (isSelf && event.leaveType === reveal("bA==") && event.rest) {
      const wasActive =
        this.activeView?.kind === "room" && this.activeView.id === key;
      this.removeRoomInternal(key);
      this.joinRoomInternal(event.rest, wasActive);
      this.emit();
      return;
    }

    room.users = room.users.filter(
      (user) => user.nick.toLowerCase() !== event.nick.toLowerCase(),
    );

    if (isSelf) {
      room.status = "failed";
      room.ownRights = 0;
      room.users = [];
      room.joinErrorCode = event.leaveType;
      if (event.rest) room.joinErrorRest = event.rest;
    }

    const entry = this.makeLeaveEntry(event, isSelf, statusOf, rightsOf);
    if (entry) {
      if (isSelf && entry.key) {
        this.logConsole(
          entry.type === "error" ? "error" : "info",
          entry.key,
          entry.params,
        );
      }
      this.appendRoomEntry(room, entry);
    }

    if (isSelf && event.leaveType === reveal("cw==") && this.rejoinOnIdle) {
      room.status = "joining";
      room.joinErrorCode = undefined;
      room.joinErrorRest = undefined;
      if (this.isConnected()) {
        this.logConsole("info", "console.log.rejoiningRoom", {
          room: room.visibleName || room.name,
        });
        this.transport?.send(joinRoomCommand(room.name));
      }
    }
    this.emit();
  }

  private isBatchedIdleLeave(
    event: Extract<ServerEvent, { type: "room-leave" }>,
  ): boolean {
    if (event.leaveType !== reveal("cw==")) return false;
    const nick = event.nick.toLowerCase();
    if (nick === this.user.toLowerCase() || nick === reveal("XVBL")) return false;
    return this.findRoom(event.room) !== null;
  }

  private queueIdleLeave(
    roomKey: string,
    nick: string,
    status?: string,
    rights?: number,
  ): void {
    const leave: PendingIdleLeave = { nick };
    if (status) leave.status = status;
    if (rights !== undefined) leave.rights = rights;
    const pending = this.pendingIdleLeaves.get(roomKey);
    if (pending) pending.push(leave);
    else this.pendingIdleLeaves.set(roomKey, [leave]);
    if (this.idleLeaveTimer !== undefined) return;
    this.idleLeaveTimer = setTimeout(() => {
      this.idleLeaveTimer = undefined;
      if (this.closed) {
        this.pendingIdleLeaves.clear();
        return;
      }
      this.flushIdleLeaves();
    }, 0);
  }

  private flushIdleLeaves(): void {
    if (this.idleLeaveTimer !== undefined) {
      clearTimeout(this.idleLeaveTimer);
      this.idleLeaveTimer = undefined;
    }
    if (this.pendingIdleLeaves.size === 0) return;
    const batches = [...this.pendingIdleLeaves];
    this.pendingIdleLeaves.clear();
    if (this.closed) return;
    let appended = false;
    for (const [key, leaves] of batches) {
      const room = this.rooms[key];
      if (!room || leaves.length === 0) continue;
      const first = leaves[0];
      if (first === undefined) continue;
      const nickStatuses: Record<string, string> = {};
      const nickRights: Record<string, number> = {};
      for (const leave of leaves) {
        if (leave.status) nickStatuses[leave.nick] = leave.status;
        if (leave.rights !== undefined) nickRights[leave.nick] = leave.rights;
      }
      const entry =
        leaves.length === 1
          ? this.systemEntry(
              "room.userIdle",
              { nick: first.nick, room: room.name },
              "out",
              nickStatuses,
              nickRights,
            )
          : this.systemEntry(
              "room.usersIdle",
              { nicks: leaves.map((leave) => leave.nick), room: room.name },
              "out",
              nickStatuses,
              nickRights,
            );
      this.appendRoomEntry(room, entry);
      appended = true;
    }
    if (appended) this.emit();
  }

  private cancelPendingIdleLeavesForRoom(roomKey: string): void {
    this.pendingIdleLeaves.delete(roomKey);
    if (
      this.pendingIdleLeaves.size === 0 &&
      this.idleLeaveTimer !== undefined
    ) {
      clearTimeout(this.idleLeaveTimer);
      this.idleLeaveTimer = undefined;
    }
  }

  private clearPendingIdleLeaves(): void {
    if (this.idleLeaveTimer !== undefined) {
      clearTimeout(this.idleLeaveTimer);
      this.idleLeaveTimer = undefined;
    }
    this.pendingIdleLeaves.clear();
  }

  private makeLeaveEntry(
    event: Extract<ServerEvent, { type: "room-leave" }>,
    isSelf: boolean,
    statusOf: (nick: string) => string | undefined,
    rightsOf: (nick: string) => number | undefined,
  ): TranscriptEntry | null {
    const code = event.leaveType;
    const nick = event.nick;
    const by = event.by;
    const hasBy = by.length > 0 && by !== "-";
    const nickStatuses: Record<string, string> = {};
    const nickRights: Record<string, number> = {};
    for (const name of hasBy ? [nick, by] : [nick]) {
      const status = statusOf(name);
      if (status) nickStatuses[name] = status;
      const rights = rightsOf(name);
      if (rights !== undefined) nickRights[name] = rights;
    }
    const leaveEntry = (
      key: string,
      params: EntryParams,
      type: "system" | "error" = "system",
    ): TranscriptEntry => ({
      ...this.systemEntry(key, params, "out", nickStatuses, nickRights),
      type,
    });

    if (isSelf) {
      if (JOIN_ERROR_CODES.has(code)) {
        const key = `room.joinError.${code}`;
        const params: EntryParams = { room: event.room };
        if (event.rest) params.rest = event.rest;
        return { ...this.systemEntry(key, params), type: "error" };
      }
      switch (code) {
        case reveal("fg=="):
          return leaveEntry("room.selfLeft", { room: event.room });
        case reveal("fQ=="):
          return leaveEntry(
            hasBy ? "room.kickedBy" : "room.kicked",
            hasBy ? { room: event.room, by } : { room: event.room },
            "error",
          );
        case reveal("fA=="):
        case reveal("cg=="):
          return leaveEntry(
            "room.serverKicked",
            { room: event.room },
            "error",
          );
        case reveal("cw=="):
          return leaveEntry("room.selfIdle", { room: event.room });
        case reveal("bg=="):
        case reveal("bQ=="):
          return leaveEntry("room.selfLogout", { room: event.room });
        default:
          return leaveEntry(
            "room.selfLeftGeneric",
            { room: event.room, code },
            "error",
          );
      }
    }

    switch (code) {
      case reveal("fg=="):
        return leaveEntry("room.userLeft", { nick, room: event.room });
      case reveal("fQ=="):
        return hasBy
          ? leaveEntry("room.userKickedBy", {
              nick,
              by,
              room: event.room,
            })
          : leaveEntry("room.userKicked", { nick, room: event.room });
      case reveal("fA=="):
      case reveal("cg=="):
        return leaveEntry("room.userServerKicked", {
          nick,
          room: event.room,
        });
      case reveal("cw=="):
        return leaveEntry("room.userIdle", { nick, room: event.room });
      case reveal("bg=="):
      case reveal("bQ=="):
        return leaveEntry("room.userLogout", { nick, room: event.room });
      default:
        return hasBy
          ? leaveEntry("room.userRemovedBy", {
              nick,
              by,
              room: event.room,
            })
          : leaveEntry("room.userLeft", { nick, room: event.room });
    }
  }

  private handleRoomUsers(
    event: Extract<ServerEvent, { type: "room-users" }>,
  ): void {
    const room = this.findRoom(event.room)?.room;
    if (!room) return;
    const existing = new Map(
      room.users.map((user) => [user.nick.toLowerCase(), user]),
    );
    const merged = event.users.map((user) => {
      const previous = existing.get(user.nick.toLowerCase());
      if (
        previous &&
        previous.nick === user.nick &&
        previous.rights === user.rights &&
        previous.status === user.status
      ) {
        return previous;
      }
      return user;
    });
    merged.sort((a, b) => compareUserNicks(a.nick, b.nick));
    room.users = merged;
    this.emit();
  }

  private handleRoomInfo(
    event: Extract<ServerEvent, { type: "room-info" }>,
  ): void {
    const room = this.findRoom(event.room)?.room;
    if (!room) return;
    room.visibleName = event.visibleName || event.room;
    room.topic = event.topic;
    room.homepage = event.homepage;
    room.forumBoard = event.forumBoard;
    this.emit();
  }

  private handleRoomMode(
    event: Extract<ServerEvent, { type: "room-mode" }>,
  ): void {
    const room = this.findRoom(event.room)?.room;
    if (!room) return;
    switch (event.mode) {
      case reveal("Dg=="): {
        const list: BanEntry[] = [];
        for (let i = 0; i < event.fields.length; i += 2) {
          const nick = event.fields[i] ?? "";
          if (!nick) continue;
          list.push({ nick, reason: event.fields[i + 1] ?? "" });
        }
        room.banList = list;
        break;
      }
      case reveal("Ww=="):
        room.locked = true;
        break;
      case reveal("ew=="):
        room.locked = false;
        break;
      default:
        return;
    }
    this.emit();
  }

  private handleRoomRights(
    event: Extract<ServerEvent, { type: "room-rights" }>,
  ): void {
    const room = this.findRoom(event.room)?.room;
    if (!room) return;
    const action = event.action;
    const targetLower = event.nick.toLowerCase();

    if (
      action === reveal("Xg==") ||
      action === reveal("fg==") ||
      action === reveal("XQ==") ||
      action === reveal("fQ==")
    ) {
      room.users = room.users.map((user) => {
        if (user.nick.toLowerCase() !== targetLower) return user;
        let rights = user.rights;
        if (action === reveal("Xg==")) rights |= event.by === "-" ? 8 : 4;
        else if (action === reveal("fg==")) rights &= ~12;
        else if (action === reveal("fQ==")) rights &= ~1;
        else if (action === reveal("XQ==")) rights |= 1;
        if (rights === user.rights) return user;
        return { ...user, rights };
      });
    }

    const isSelf = targetLower === this.user.toLowerCase();
    if (action === reveal("Xg==") && isSelf) {
      room.ownRights = event.by === "-" ? 2 : 1;
    } else if (action === reveal("fg==") && isSelf) {
      room.ownRights = 0;
    }
    if ((action === reveal("Xg==") || action === reveal("fg==")) && isSelf && this.isConnected()) {
      this.transport?.send(userListCommand(room.name));
    }

    const entry = this.makeRightsEntry(action, event.nick, event.by, room.name);
    if (entry) {
      this.appendRoomEntry(room, entry);
    }
    this.emit();
  }

  private makeRightsEntry(
    action: string,
    nick: string,
    by: string,
    room: string,
  ): TranscriptEntry | null {
    const hasBy = by.length > 0 && by !== "-";
    switch (action) {
      case reveal("Xg=="):
        return hasBy
          ? this.systemEntry("room.rights.op", { nick, by, room })
          : this.systemEntry("room.rights.opSystem", { nick, room });
      case reveal("fg=="):
        return hasBy
          ? this.systemEntry("room.rights.deop", { nick, by, room })
          : this.systemEntry("room.rights.deopSystem", { nick, room });
      case reveal("fQ=="):
        return hasBy
          ? this.systemEntry("room.rights.mute", { nick, by, room })
          : this.systemEntry("room.rights.muteSystem", { nick, room });
      case reveal("XQ=="):
        return hasBy
          ? this.systemEntry("room.rights.demute", { nick, by, room })
          : this.systemEntry("room.rights.demuteSystem", { nick, room });
      case reveal("Ww=="):
        return hasBy
          ? this.systemEntry("room.rights.deban", { nick, by, room })
          : this.systemEntry("room.rights.debanSystem", { nick, room });
      default:
        return null;
    }
  }

  private handleRoomStatus(roomName: string, code: string): void {
    const room = this.findRoom(roomName)?.room;
    if (!room) return;
    let entry: TranscriptEntry | null = null;
    if (code === reveal("UVBMT15S")) {
      entry = this.systemEntry(reveal("TVBQUhFMS15LSkwRUVBMT15S"), {
        room: roomName,
      });
    } else if (code === reveal("UVBLWlJPUE9M")) {
      entry = this.systemEntry(reveal("TVBQUhFMS15LSkwRUVBLWlJPUE9M"), {
        room: roomName,
      });
    } else if (code.startsWith(reveal("XEpMS1BS"))) {
      entry = {
        ...this.makeEntry({ type: "system" }),
        text: code.substring(6),
        params: { room: roomName },
      };
    }
    if (!entry) return;
    this.appendRoomEntry(room, entry);
    this.emit();
  }


  private handleDialogMessage(
    event: Extract<ServerEvent, { type: "dialog-message" }>,
  ): void {
    const key = event.nick.toLowerCase();
    const echo = (event.flags & 1) !== 0;

    if (!event.text.startsWith(reveal("VlFJVktaHFheUloc"))) {
      this.sendAutoAwayReplyIfNeeded(event.nick);
    }

    if (event.kind === "control") {
      const internal = event.internal;
      if (!internal) return;
      const existing = this.dialogs[key];
      switch (internal.command) {
        case reveal("T1ZRWA=="):
          if (internal.raw.length < 14) {
            this.transport?.send(
              dialogPongCommand(event.nick, internal.pingSuffix ?? ""),
            );
          }
          return;
        case reveal("VFpGT01aTEw="): {
          if (!existing) return;
          const typing = (internal.typing ?? 0) > 0;
          if (existing.typing !== typing) {
            existing.typing = typing;
            this.emit();
          }
          return;
        }
        case reveal("XkheRg=="): {
          if (!existing) return;
          const awayText = internal.awayText ?? "";
          if (!existing.away || existing.awayText !== awayText) {
            existing.away = true;
            existing.awayText = awayText;
            this.emit();
          }
          return;
        }
        case reveal("SF5NUQ=="): {
          if ((event.rights & 0x10) !== 0x10) return;
          const roomName = internal.room ?? "";
          const room = this.findRoom(roomName)?.room;
          const entry = {
            ...this.makeEntry({ type: "system", warning: true }),
            text: internal.warnText ?? "",
          };
          if (room) {
            this.appendRoomEntry(room, entry);
          } else {
            this.appendToActiveView(entry);
          }
          this.emit();
          return;
        }
        default:
          break;
      }

      const isDialogCheck =
        event.rawKind === reveal("Dw==") &&
        (event.text === reveal("XFdaXFQ=") || event.text === DIALOG_CHECK_SENTINEL);
      if (!isDialogCheck) return;
      if (existing) {
        this.appendDialogEntry(
          existing,
          this.noticeEntryRaw(DIALOG_CHECK_SENTINEL, false),
        );
        this.emit();
        return;
      }
      if (!this.shouldAcceptIncomingDialog(event.nick)) {
        this.rejectIncomingDialog(event.nick, DIALOG_CHECK_SENTINEL);
        return;
      }
      const accepted = this.createDialog(event.nick, true);
      this.appendDialogEntry(
        accepted,
        this.noticeEntry("dialog.newIncoming", { nick: event.nick }),
      );
      this.emit();
      return;
    }

    if (event.nick === reveal("fVBL")) return;
    const text = event.text;
    const isNotice = new RegExp(reveal("YRdxcGt6Q35ofmYWBQ=="), "").test(text);
    if (echo && isNotice) return;

    let dialog = this.dialogs[key];
    if (!dialog) {
      if (echo) return;
      if (isNotice) return;
      const canOpenDialog =
        event.rawKind === reveal("Xg==") || event.rawKind === reveal("XA==") || event.rawKind === reveal("Wg==");
      if (!canOpenDialog) return;
      if (!this.shouldAcceptIncomingDialog(event.nick)) {
        this.rejectIncomingDialog(event.nick, text);
        return;
      }
      dialog = this.createDialog(event.nick, true);
      this.appendDialogEntry(
        dialog,
        this.noticeEntry("dialog.newIncoming", { nick: event.nick }),
      );
    }

    if (!echo) {
      if (dialog.away) {
        dialog.away = false;
        dialog.awayText = null;
        this.appendDialogEntry(
          dialog,
          this.systemEntry("dialog.away.off", { nick: dialog.nick }),
        );
      }
      dialog.typing = false;
    }

    if (isNotice) {
      const clean = text.replace(new RegExp(reveal("YRdxcGt6Q35ofmYWBWNMAA=="), ""), "");
      this.appendDialogEntry(dialog, this.noticeEntryRaw(clean, false));
    } else {
      const type: TranscriptEntryType =
        event.kind === "emote" ? "emote" : "message";
      this.appendDialogEntry(
        dialog,
        this.makeEntry({
          type,
          nick: echo ? this.user : event.nick,
          text,
          self: echo,
        }),
      );
    }
    this.emit();
  }

  private sendAutoAwayReplyIfNeeded(user: string): void {
    if (!this.autoAway.enabled) return;
    const startedAt = this.awayStartedAt;
    if (startedAt === null) return;
    if (!this.transport) return;
    const now = this.now();
    if ((now - startedAt) / 1000 <= 0) return;
    const message = replaceAwayPlaceholders(
      this.autoAway.message,
      startedAt,
      now,
      () => this.autoAway.message,
    );
    if (message.trim().length === 0) return;
    this.transport.send(sayPrivateCommand(user, message));
  }

  private shouldAcceptIncomingDialog(user: string): boolean {
    try {
      const settings = this.privacy;
      let accept = true;
      switch (settings.acceptMode) {
        case "all":
          accept = true;
          break;
        case "reject":
          accept = false;
          break;
        case "friends":
          accept = this.isFriend(user);
          break;
        case "friendsChannel":
          accept = this.isFriend(user) || this.isUserInAnyChannel(user);
          break;
        default:
          accept = true;
          break;
      }
      if (accept && settings.limitDialogs) {
        const limit = parseDialogLimit(settings.maxDialogs);
        if (limit !== null && this.dialogOrder.length >= limit) {
          accept = false;
        }
      }
      return accept;
    } catch {
      return false;
    }
  }

  private isFriend(user: string): boolean {
    return this.friendNames.has(user.trim().toLowerCase());
  }

  private isUserInAnyChannel(user: string): boolean {
    const wanted = user.trim().toLowerCase();
    for (const key of this.roomOrder) {
      const room = this.rooms[key];
      if (!room || room.status !== "joined") continue;
      if (room.users.some((entry) => entry.nick.toLowerCase() === wanted)) {
        return true;
      }
    }
    return false;
  }

  private rejectIncomingDialog(user: string, content: string): void {
    const flattened = content
      .replace(/\n/g, "")
      .replace(/\r/g, "")
      .replace(/\u0001/g, "")
      .replace(/\s+/g, " ");
    if (flattened === DIALOG_CHECK_SENTINEL) {
      this.logConsole("info", "console.log.dialogRejectedNoText", { nick: user });
    } else {
      this.logConsole("info", "console.log.dialogRejected", {
        nick: user,
        text: flattened,
      });
    }
    if (
      this.privacy.sendRejectNotification &&
      this.privacy.rejectMessage.length > 0
    ) {
      this.transport?.send(sayPrivateCommand(user, this.privacy.rejectMessage));
    }
    this.emit();
  }

  private handleDialogList(nicks: string[]): void {
    for (const nick of nicks) {
      if (!nick) continue;
      const key = nick.toLowerCase();
      if (this.dialogs[key]) continue;
      if (key === this.user.toLowerCase()) continue;
      this.createDialog(nick, true);
    }
    this.logConsole("info", "console.log.dialogList", {
      count: this.dialogOrder.length,
    });
    this.emit();
  }

  private handleDialogBlocked(nick: string, reason: string): void {
    const key = reason === reveal("DA==")
      ? "dialog.blocked.toomany"
      : reason === reveal("Dg==")
        ? "dialog.blocked.contact"
        : "dialog.blocked.general";
    this.logConsole("warning", key, { nick });
    const entry = {
      ...this.noticeEntry(key, { nick }),
      type: "error" as const,
    };
    const dialog = this.dialogs[nick.toLowerCase()];
    if (dialog) {
      this.appendDialogEntry(dialog, entry);
    } else {
      this.appendToActiveView(entry);
    }
    this.emit();
  }

  private handleDialogClosed(nick: string): void {
    const key = nick.toLowerCase();
    if (!this.dialogs[key]) return;
    this.removeDialogInternal(key);
    this.emit();
  }

  private handleDialogState(
    nick: string,
    state: string,
    text: string | null,
  ): void {
    const dialog = this.dialogs[nick.toLowerCase()];
    if (!dialog) return;
    let entry: TranscriptEntry | null = null;
    switch (state) {
      case reveal("WA=="):
        dialog.online = true;
        entry = this.systemEntry("dialog.state.online", { nick: dialog.nick });
        break;
      case reveal("Vw=="):
        dialog.online = false;
        dialog.typing = false;
        entry = this.systemEntry("dialog.state.offline", { nick: dialog.nick });
        break;
      case reveal("VA=="):
        dialog.online = true;
        entry = this.systemEntry("dialog.state.reconnect", {
          nick: dialog.nick,
        });
        break;
      case reveal("VQ=="):
        if (dialog.away) {
          dialog.away = false;
          dialog.awayText = null;
          entry = this.systemEntry("dialog.away.off", { nick: dialog.nick });
        }
        break;
      case reveal("Vg=="): {
        if (text !== null) dialog.awayText = text;
        if (!dialog.away) {
          dialog.away = true;
          entry =
            text !== null && text.length > 0
              ? this.systemEntry("dialog.away.onWithText", {
                  nick: dialog.nick,
                  text,
                })
              : this.systemEntry("dialog.away.on", { nick: dialog.nick });
        }
        break;
      }
      default:
        return;
    }
    if (entry) {
      this.appendDialogEntry(dialog, entry);
    }
    this.emit();
  }

  private handleDialogStatus(nick: string, code: string): void {
    const dialog = this.dialogs[nick.toLowerCase()];
    if (!dialog) return;
    let entry: TranscriptEntry | null = null;
    if (code === reveal("UVBMT15S")) {
      entry = this.systemEntry(reveal("W1ZeU1BYEUxLXktKTBFRUExPXlI="));
    } else if (code.startsWith(reveal("XEpMS1BS"))) {
      entry = {
        ...this.makeEntry({ type: "system" }),
        text: code.substring(6),
      };
    }
    if (!entry) return;
    this.appendDialogEntry(dialog, entry);
    this.emit();
  }

  private handleUserOffline(nick: string): void {
    const username = nick.trim();
    if (username.length === 0) return;
    this.logConsole("info", "console.log.userOffline", { nick: username });
    const dialog = this.dialogs[username.toLowerCase()];
    if (!dialog) {
      this.emit();
      return;
    }
    dialog.online = false;
    dialog.typing = false;
    this.appendDialogEntry(
      dialog,
      this.systemEntry("dialog.state.offline", { nick: dialog.nick }),
    );
    this.emit();
  }


  private logConsole(
    level: ConsoleEntryLevel,
    key: string,
    params?: EntryParams,
  ): void {
    this.consoleSeq++;
    const entry: ConsoleEntry = {
      id: `c${this.consoleSeq}`,
      ts: this.now(),
      level,
      key,
    };
    if (params) entry.params = params;
    const next = [...this.consoleEntries, entry];
    if (next.length > this.maxEntries) {
      next.splice(0, next.length - this.maxEntries);
    }
    this.consoleEntries = next;
  }

  private makeEntry(
    entry: Omit<TranscriptEntry, "id" | "ts">,
  ): TranscriptEntry {
    this.entrySeq++;
    return { ...entry, id: `e${this.entrySeq}`, ts: this.now() };
  }

  private systemEntry(
    key: string,
    params?: EntryParams,
    direction?: TranscriptEntry["direction"],
    nickStatuses?: Record<string, string>,
    nickRights?: Record<string, number>,
  ): TranscriptEntry {
    const entry: TranscriptEntry = { ...this.makeEntry({ type: "system", key }) };
    if (params) entry.params = params;
    if (direction) entry.direction = direction;
    if (nickStatuses && Object.keys(nickStatuses).length > 0) {
      entry.nickStatuses = nickStatuses;
    }
    if (nickRights && Object.keys(nickRights).length > 0) {
      entry.nickRights = nickRights;
    }
    return entry;
  }

  private noticeEntry(key: string, params?: EntryParams): TranscriptEntry {
    const entry: TranscriptEntry = {
      ...this.makeEntry({ type: "notice", key }),
    };
    if (params) entry.params = params;
    return entry;
  }

  private noticeEntryRaw(text: string, self: boolean): TranscriptEntry {
    return this.makeEntry({ type: "notice", text, self });
  }

  private appendEntryTo(
    target: { entries: TranscriptEntry[] },
    entry: TranscriptEntry,
  ): void {
    const next = [...target.entries, entry];
    if (next.length > this.maxEntries) {
      next.splice(0, next.length - this.maxEntries);
    }
    target.entries = next;
  }

  private appendRoomEntry(room: RoomState, entry: TranscriptEntry): void {
    this.appendEntryTo(room, entry);
    if (this.isActiveRoom(room.name) || !this.isIncomingMessageEntry(entry)) {
      return;
    }
    room.unread++;
    if (this.isMentionEntry(entry)) room.mentions++;
  }

  private appendDialogEntry(
    dialog: DialogState,
    entry: TranscriptEntry,
  ): void {
    this.appendEntryTo(dialog, entry);
    if (
      this.isActiveDialog(dialog.nick.toLowerCase()) ||
      !this.isIncomingMessageEntry(entry)
    ) {
      return;
    }
    dialog.unread++;
    if (this.isMentionEntry(entry)) dialog.mentions++;
  }

  private isIncomingMessageEntry(entry: TranscriptEntry): boolean {
    if (entry.self) return false;
    return entry.type === "message" || entry.type === "emote";
  }

  private isMentionEntry(entry: TranscriptEntry): boolean {
    return mentionsNick(entry.text ?? "", this.user);
  }

  private appendToActiveView(entry: TranscriptEntry): void {
    const view = this.activeView;
    if (!view) return;
    if (view.kind === "room") {
      const room = this.rooms[view.id];
      if (room) this.appendRoomEntry(room, entry);
    } else {
      const dialog = this.dialogs[view.id];
      if (dialog) this.appendDialogEntry(dialog, entry);
    }
  }

  private isActiveRoom(name: string): boolean {
    return this.activeView?.kind === "room" && this.activeView.id === name;
  }

  private isActiveDialog(key: string): boolean {
    return this.activeView?.kind === "dialog" && this.activeView.id === key;
  }

  private ensureValidActiveView(): void {
    const view = this.activeView;
    if (view) {
      if (view.kind === "room" && this.rooms[view.id]) return;
      if (view.kind === "dialog" && this.dialogs[view.id]) return;
    }
    const firstRoom = this.roomOrder.find((key) => this.rooms[key] !== undefined);
    if (firstRoom) {
      const room = this.rooms[firstRoom];
      if (room) {
        this.activeView = { kind: "room", id: firstRoom };
        room.mentions = 0;
        room.unread = 0;
        return;
      }
    }
    const firstDialog = this.dialogOrder.find(
      (key) => this.dialogs[key] !== undefined,
    );
    if (firstDialog) {
      const dialog = this.dialogs[firstDialog];
      if (dialog) {
        this.activeView = { kind: "dialog", id: firstDialog };
        dialog.mentions = 0;
        dialog.unread = 0;
        return;
      }
    }
    this.activeView = null;
  }

  private emit(): void {
    if (this.listeners.size === 0) return;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}
