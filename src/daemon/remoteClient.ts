// client-proxy der tui fuer den hintergrund-daemon: erfuellt denselben vertrag wie der
// lokale client, haelt aber keinen transport und keine echte session. aktionen laufen
// optimistisch auf dem lokalen snapshot und gehen als ipc-kommando an den daemon;
// dessen state-pushes ersetzen den snapshot danach vollstaendig.

import {
  type ActiveView,
  type AutoAwayReplySettings,
  type BanEntry,
  type ChatClientContract,
  type ChatState,
  type ConsoleEntry,
  type DialogPrivacySettings,
  type DialogState,
  type EntryParam,
  type EntryParams,
  type RoomState,
  type RoomUserEntry,
  type SessionDetails,
  type TranscriptEntry,
} from "../spinchat/chat/client";
import { replaceAwayPlaceholders } from "../spinchat/chat/awayPlaceholders";
import { buildBrowserLoginUrl, type SpinSession } from "../spinchat/session";
import type { SpinTarget } from "../spinchat/targets";
import type { DaemonConnection } from "./connection";
import type { DaemonAction, StartSessionPayload } from "./protocol";

const DEFAULT_DIALOG_PRIVACY_SETTINGS: DialogPrivacySettings = {
  acceptMode: "all",
  limitDialogs: false,
  maxDialogs: "5",
  sendRejectNotification: true,
  rejectMessage: "NOTE: User won't accept any more dialogs.",
};

const DEFAULT_AUTO_AWAY_REPLY_SETTINGS: AutoAwayReplySettings = {
  enabled: false,
  message: "AFK seit: @away@",
};

const LOCAL_ENTRY_ID_PREFIX = "local-";

function sameParamValue(a: EntryParam, b: EntryParam): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) return false;
    }
    return true;
  }
  return a === b;
}

function sameParams(
  a: EntryParams | undefined,
  b: EntryParams | undefined,
): boolean {
  if (!a || !b) return a === b;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!sameParamValue(a[key]!, b[key]!)) return false;
  }
  return true;
}

function sameRecord<T>(
  a: Readonly<Record<string, T>> | undefined,
  b: Readonly<Record<string, T>> | undefined,
): boolean {
  if (!a || !b) return a === b;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

function sameEntry(a: TranscriptEntry, b: TranscriptEntry): boolean {
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.ts === b.ts &&
    a.nick === b.nick &&
    a.text === b.text &&
    a.self === b.self &&
    a.rights === b.rights &&
    a.key === b.key &&
    a.direction === b.direction &&
    a.warning === b.warning &&
    sameParams(a.params, b.params) &&
    sameRecord(a.nickStatuses, b.nickStatuses) &&
    sameRecord(a.nickRights, b.nickRights)
  );
}

function sameConsoleEntry(a: ConsoleEntry, b: ConsoleEntry): boolean {
  return (
    a.id === b.id &&
    a.ts === b.ts &&
    a.level === b.level &&
    a.key === b.key &&
    sameParams(a.params, b.params)
  );
}

function sameRoomUser(a: RoomUserEntry, b: RoomUserEntry): boolean {
  return a.nick === b.nick && a.rights === b.rights && a.status === b.status;
}

function sameBan(a: BanEntry, b: BanEntry): boolean {
  return a.nick === b.nick && a.reason === b.reason;
}

function reuseByIdentity<T>(
  previous: readonly T[] | undefined,
  incoming: readonly T[],
  keyOf: (item: T) => string,
  same: (a: T, b: T) => boolean,
): T[] {
  if (!previous || previous.length === 0) return [...incoming];
  const previousByKey = new Map<string, T>();
  for (const item of previous) previousByKey.set(keyOf(item), item);
  return incoming.map((item) => {
    const old = previousByKey.get(keyOf(item));
    return old !== undefined && same(old, item) ? old : item;
  });
}

// ipc-snapshot mit eigenen containern uebernehmen, unveraenderliche eintraege, nutzer
// und bannzeilen bei gleichem inhalt aber wiederverwenden, damit die ui ihre
// transcript-zeilen nicht bei jedem push neu aufbaut.
function reconcileChatState(previous: ChatState, state: ChatState): ChatState {
  const rooms: Record<string, RoomState> = {};
  for (const key of state.roomOrder) {
    const room = state.rooms[key];
    if (!room) continue;
    const old = previous.rooms[key];
    rooms[key] = {
      ...room,
      users: reuseByIdentity(
        old?.users,
        room.users,
        (user) => user.nick.toLowerCase(),
        sameRoomUser,
      ),
      entries: reuseByIdentity(
        old?.entries,
        room.entries,
        (entry) => entry.id,
        sameEntry,
      ),
      banList: reuseByIdentity(
        old?.banList,
        room.banList,
        (ban) => ban.nick,
        sameBan,
      ),
    };
  }
  const dialogs: Record<string, DialogState> = {};
  for (const key of state.dialogOrder) {
    const dialog = state.dialogs[key];
    if (!dialog) continue;
    const old = previous.dialogs[key];
    dialogs[key] = {
      ...dialog,
      entries: reuseByIdentity(
        old?.entries,
        dialog.entries,
        (entry) => entry.id,
        sameEntry,
      ),
    };
  }
  return {
    connection: { ...state.connection },
    latencyMs: state.latencyMs,
    latencyCountingSince: state.latencyCountingSince,
    serverMode: state.serverMode,
    serverRights: state.serverRights,
    user: state.user,
    rooms,
    roomOrder: [...state.roomOrder],
    dialogs,
    dialogOrder: [...state.dialogOrder],
    activeView: state.activeView ? { ...state.activeView } : null,
    away: { ...state.away },
    consoleEntries: reuseByIdentity(
      previous.consoleEntries,
      state.consoleEntries,
      (entry) => entry.id,
      sameConsoleEntry,
    ),
  };
}

function snapshotChatState(state: ChatState): ChatState {
  const rooms: Record<string, RoomState> = {};
  for (const key of state.roomOrder) {
    const room = state.rooms[key];
    if (!room) continue;
    rooms[key] = {
      ...room,
      users: [...room.users],
      entries: [...room.entries],
      banList: room.banList.map((ban) => ({ ...ban })),
    };
  }
  const dialogs: Record<string, DialogState> = {};
  for (const key of state.dialogOrder) {
    const dialog = state.dialogs[key];
    if (!dialog) continue;
    dialogs[key] = { ...dialog, entries: [...dialog.entries] };
  }
  return {
    connection: { ...state.connection },
    latencyMs: state.latencyMs,
    latencyCountingSince: state.latencyCountingSince,
    serverMode: state.serverMode,
    serverRights: state.serverRights,
    user: state.user,
    rooms,
    roomOrder: [...state.roomOrder],
    dialogs,
    dialogOrder: [...state.dialogOrder],
    activeView: state.activeView ? { ...state.activeView } : null,
    away: { ...state.away },
    consoleEntries: [...state.consoleEntries],
  };
}

function createInitialState(user: string): ChatState {
  return {
    connection: { status: "disconnected" },
    latencyMs: null,
    latencyCountingSince: null,
    serverMode: 0,
    serverRights: 0,
    user,
    rooms: {},
    roomOrder: [],
    dialogs: {},
    dialogOrder: [],
    activeView: null,
    away: { active: false, text: null },
    consoleEntries: [],
  };
}

export interface RemoteChatClientOptions {
  connection: DaemonConnection;
  target: SpinTarget;
  session: SpinSession;
  password?: string;
  rejoinOnIdle?: boolean;
  maxEntriesPerView?: number;
  privacy?: Partial<DialogPrivacySettings>;
  autoAway?: Partial<AutoAwayReplySettings>;
  replaceSession?: boolean;
  existingSession?: boolean;
}

export class RemoteChatClient implements ChatClientContract {
  private readonly ipc: DaemonConnection;
  private readonly remoteTarget: SpinTarget;
  private readonly remoteSession: SpinSession;
  private remotePassword: string | undefined;
  private readonly remoteExistingSession: boolean;
  private readonly remoteReplaceSession: boolean;
  private remoteStarted = false;
  private remoteClosed = false;
  private remoteState: ChatState;
  private readonly remoteListeners = new Set<() => void>();
  private readonly remoteStateOff: () => void;
  private readonly remoteCloseOff: () => void;
  private remoteLogoutPromise: Promise<void> | null = null;
  private remoteMaxEntries: number;
  private remoteRejoinOnIdle: boolean;
  private remotePrivacy: DialogPrivacySettings;
  private remoteAutoAway: AutoAwayReplySettings;
  private readonly remoteHiddenUsers = new Map<string, Set<string>>();
  private remoteEntrySeq = 0;
  private remoteAwayStartedAt: number | null = null;

  constructor(options: RemoteChatClientOptions) {
    this.ipc = options.connection;
    this.remoteTarget = options.target;
    this.remoteSession = options.session;
    this.remotePassword = options.password;
    this.remoteExistingSession = options.existingSession ?? false;
    this.remoteReplaceSession = options.replaceSession ?? false;
    this.remoteMaxEntries = Math.max(
      1,
      Math.floor(options.maxEntriesPerView ?? 500),
    );
    this.remoteRejoinOnIdle = options.rejoinOnIdle ?? false;
    this.remotePrivacy = {
      ...DEFAULT_DIALOG_PRIVACY_SETTINGS,
      ...options.privacy,
    };
    this.remoteAutoAway = {
      ...DEFAULT_AUTO_AWAY_REPLY_SETTINGS,
      ...options.autoAway,
    };

    const latest =
      options.connection.getLatestState() ?? options.connection.welcome.state;
    this.remoteState =
      options.existingSession && latest
        ? snapshotChatState(latest)
        : createInitialState(options.session.username);

    this.remoteStateOff = this.ipc.onState((state) => {
      if (this.remoteClosed) return;
      this.replaceState(state);
      this.emitRemote();
    });
    this.remoteCloseOff = this.ipc.onClose(() => {
      if (this.remoteClosed) return;
      this.remoteState = {
        ...this.remoteState,
        connection: { status: "error", reason: "daemon-disconnected", fatal: true },
        latencyMs: null,
        latencyCountingSince: null,
      };
      this.emitRemote();
    });
  }


  private emitRemote(): void {
    if (this.remoteListeners.size === 0) return;
    for (const listener of [...this.remoteListeners]) listener();
  }

  private send(action: DaemonAction, payload?: unknown): void {
    this.ipc.send(action, payload);
  }

  private replaceState(state: ChatState): void {
    const next = reconcileChatState(this.remoteState, state);
    const remaining = new Set(next.roomOrder);
    for (const key of [...this.remoteHiddenUsers.keys()]) {
      if (!remaining.has(key)) this.remoteHiddenUsers.delete(key);
    }
    this.remoteState = next;
  }

  private remoteIsConnected(): boolean {
    return this.remoteState.connection.status === "connected";
  }

  private remoteFindRoom(
    rawName: string,
  ): { key: string; room: RoomState } | null {
    const wanted = rawName.trim().toLowerCase();
    if (!wanted) return null;
    for (const key of this.remoteState.roomOrder) {
      if (key.toLowerCase() !== wanted) continue;
      const room = this.remoteState.rooms[key];
      if (room) return { key, room };
    }
    return null;
  }

  private remoteEnsureValidActiveView(): void {
    const state = this.remoteState;
    const view = state.activeView;
    if (view) {
      if (view.kind === "room" && state.rooms[view.id]) return;
      if (view.kind === "dialog" && state.dialogs[view.id]) return;
    }
    const firstRoom = state.roomOrder.find(
      (key) => state.rooms[key] !== undefined,
    );
    if (firstRoom) {
      const room = state.rooms[firstRoom];
      if (room) {
        state.activeView = { kind: "room", id: firstRoom };
        room.mentions = 0;
        return;
      }
    }
    const firstDialog = state.dialogOrder.find(
      (key) => state.dialogs[key] !== undefined,
    );
    if (firstDialog) {
      const dialog = state.dialogs[firstDialog];
      if (dialog) {
        state.activeView = { kind: "dialog", id: firstDialog };
        dialog.mentions = 0;
        return;
      }
    }
    state.activeView = null;
  }

  private remoteRemoveRoomInternal(key: string): void {
    if (!this.remoteState.rooms[key]) return;
    delete this.remoteState.rooms[key];
    this.remoteHiddenUsers.delete(key);
    this.remoteState.roomOrder = this.remoteState.roomOrder.filter(
      (name) => name !== key,
    );
    const view = this.remoteState.activeView;
    if (view?.kind === "room" && view.id === key) {
      this.remoteState.activeView = null;
      this.remoteEnsureValidActiveView();
    }
  }

  private remoteRemoveDialogInternal(key: string): void {
    if (!this.remoteState.dialogs[key]) return;
    delete this.remoteState.dialogs[key];
    this.remoteState.dialogOrder = this.remoteState.dialogOrder.filter(
      (entry) => entry !== key,
    );
    const view = this.remoteState.activeView;
    if (view?.kind === "dialog" && view.id === key) {
      this.remoteState.activeView = null;
      this.remoteEnsureValidActiveView();
    }
  }

  private remoteAppendDialogEntry(dialog: DialogState, entry: TranscriptEntry): void {
    const next = [...dialog.entries, entry];
    if (next.length > this.remoteMaxEntries) {
      next.splice(0, next.length - this.remoteMaxEntries);
    }
    dialog.entries = next;
  }

  private trimEntries(): boolean {
    const state = this.remoteState;
    const limit = this.remoteMaxEntries;
    let trimmed = false;
    for (const key of state.roomOrder) {
      const room = state.rooms[key];
      if (!room || room.entries.length <= limit) continue;
      room.entries = room.entries.slice(room.entries.length - limit);
      trimmed = true;
    }
    for (const key of state.dialogOrder) {
      const dialog = state.dialogs[key];
      if (!dialog || dialog.entries.length <= limit) continue;
      dialog.entries = dialog.entries.slice(dialog.entries.length - limit);
      trimmed = true;
    }
    if (state.consoleEntries.length > limit) {
      state.consoleEntries = state.consoleEntries.slice(
        state.consoleEntries.length - limit,
      );
      trimmed = true;
    }
    return trimmed;
  }


  setPrivacySettings(settings: DialogPrivacySettings): void {
    this.remotePrivacy = { ...settings };
    this.send("setPrivacySettings", { settings: { ...settings } });
  }

  setAutoAwaySettings(settings: AutoAwayReplySettings): void {
    this.remoteAutoAway = { ...settings };
    this.send("setAutoAwaySettings", { settings: { ...settings } });
  }

  connect(): void {
    if (this.remoteExistingSession || this.remoteStarted || this.remoteClosed) {
      return;
    }
    this.remoteStarted = true;
    this.remoteState.connection = { status: "connecting" };
    this.emitRemote();
    const payload: StartSessionPayload = {
      target: this.remoteTarget,
      session: this.remoteSession,
      rejoinOnIdle: this.remoteRejoinOnIdle,
      maxEntriesPerView: this.remoteMaxEntries,
      privacy: { ...this.remotePrivacy },
      autoAway: { ...this.remoteAutoAway },
    };
    if (this.remotePassword !== undefined) {
      payload.password = this.remotePassword;
    }
    if (this.remoteReplaceSession) {
      payload.replaceSession = true;
    }
    // das passwort wird nach dem start nicht mehr lokal gehalten.
    this.remotePassword = undefined;
    this.ipc.request("session.start", payload).catch(() => {
      if (this.remoteClosed) return;
      this.remoteState = {
        ...this.remoteState,
        connection: {
          status: "error",
          reason: "daemon-unavailable",
          fatal: true,
        },
      };
      this.emitRemote();
    });
  }

  close(): void {
    if (this.remoteClosed) return;
    this.remoteClosed = true;
    this.remoteState = {
      ...this.remoteState,
      connection: { status: "disconnected", reason: "client-closed" },
      latencyMs: null,
      latencyCountingSince: null,
    };
    this.remoteStateOff();
    this.remoteCloseOff();
    this.remoteListeners.clear();
    this.emitRemote();
  }

  logout(): Promise<void> {
    if (this.remoteLogoutPromise) return this.remoteLogoutPromise;
    this.close();
    this.remoteLogoutPromise = this.ipc
      .request("session.logout")
      .then(() => undefined)
      .finally(() => {
        this.remoteLogoutPromise = null;
      });
    return this.remoteLogoutPromise;
  }

  subscribe(listener: () => void): () => void {
    this.remoteListeners.add(listener);
    return () => {
      this.remoteListeners.delete(listener);
    };
  }

  getState(): ChatState {
    return snapshotChatState(this.remoteState);
  }

  getServerMode(): number {
    return this.remoteState.serverMode;
  }

  getTarget(): SpinTarget {
    return this.remoteTarget;
  }

  getSessionDetails(): SessionDetails {
    return {
      session: this.remoteSession.session,
      secret: this.remoteSession.secret,
      url: buildBrowserLoginUrl(this.remoteTarget, this.remoteSession.session),
    };
  }


  selectConsole(): void {
    this.remoteState.activeView = null;
    this.emitRemote();
    this.send("selectConsole");
  }

  selectRoom(room: string): boolean {
    const found = this.remoteFindRoom(room);
    if (!found) return false;
    this.remoteState.activeView = { kind: "room", id: found.key };
    found.room.mentions = 0;
    this.emitRemote();
    this.send("selectRoom", { room: found.key });
    return true;
  }

  selectDialog(nick: string): boolean {
    const key = nick.toLowerCase();
    const dialog = this.remoteState.dialogs[key];
    if (!dialog) return false;
    this.remoteState.activeView = { kind: "dialog", id: key };
    dialog.mentions = 0;
    this.emitRemote();
    this.send("selectDialog", { nick });
    return true;
  }

  joinRoom(rawName: string): boolean {
    const name = rawName.trim();
    if (name.length === 0) return false;
    const existing = this.remoteFindRoom(name);
    if (existing) {
      if (existing.room.status !== "failed") {
        this.remoteState.activeView = { kind: "room", id: existing.key };
        existing.room.mentions = 0;
        this.emitRemote();
        this.send("joinRoom", { room: name });
        return true;
      }
      this.remoteRemoveRoomInternal(existing.key);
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
      ownRights: 0,
      locked: false,
      banList: [],
    };
    this.remoteState.rooms[name] = room;
    this.remoteHiddenUsers.set(name, new Set());
    this.remoteState.roomOrder = [...this.remoteState.roomOrder, name];
    const view: ActiveView = { kind: "room", id: name };
    this.remoteState.activeView = view;
    room.mentions = 0;
    this.emitRemote();
    this.send("joinRoom", { room: name });
    return true;
  }

  setRejoinOnIdle(enabled: boolean): void {
    this.remoteRejoinOnIdle = enabled;
    this.send("setRejoinOnIdle", { enabled });
  }

  setMaxEntriesPerView(limit: number): void {
    if (!Number.isFinite(limit)) return;
    const next = Math.max(1, Math.floor(limit));
    this.remoteMaxEntries = next;
    if (this.trimEntries()) this.emitRemote();
    this.send("setMaxEntriesPerView", { limit: next });
  }

  leaveRoom(room: string): boolean {
    const found = this.remoteFindRoom(room);
    if (!found) return false;
    const name = found.room.name;
    this.remoteRemoveRoomInternal(found.key);
    this.emitRemote();
    this.send("leaveRoom", { room: name });
    return true;
  }

  clearRoomEntries(room: string): boolean {
    const found = this.remoteFindRoom(room);
    if (!found) return false;
    found.room.entries = [];
    this.emitRemote();
    this.send("clearRoomEntries", { room: found.room.name });
    return true;
  }

  sendRoomMessage(room: string, rawText: string): boolean {
    const text = rawText.trim();
    const roomState = this.remoteFindRoom(room)?.room;
    if (
      !text ||
      !roomState ||
      roomState.status !== "joined" ||
      !this.remoteIsConnected()
    ) {
      return false;
    }
    this.send("sendRoomMessage", { room: roomState.name, text });
    return true;
  }

  sendRoomEmote(room: string, rawText: string): boolean {
    const text = rawText.trim();
    const roomState = this.remoteFindRoom(room)?.room;
    if (
      !text ||
      !roomState ||
      roomState.status !== "joined" ||
      !this.remoteIsConnected()
    ) {
      return false;
    }
    this.send("sendRoomEmote", { room: roomState.name, text });
    return true;
  }

  warnUser(room: string, user: string, rawText: string): boolean {
    const text = rawText.trim();
    const roomState = this.remoteFindRoom(room)?.room;
    if (!user || !roomState || roomState.ownRights < 1 || !this.remoteIsConnected()) {
      return false;
    }
    this.send("warnUser", { room: roomState.name, user, text });
    return true;
  }

  hideUser(room: string, nick: string): boolean {
    const found = this.remoteFindRoom(room);
    if (!found || !nick.trim()) return false;
    if (nick.toLowerCase() === this.remoteState.user.toLowerCase()) return false;
    const key = nick.toLowerCase();
    const hidden = this.remoteHiddenUsers.get(found.key);
    if (hidden) hidden.add(key);
    else this.remoteHiddenUsers.set(found.key, new Set([key]));
    this.emitRemote();
    this.send("hideUser", { room: found.key, nick });
    return true;
  }

  isUserHidden(room: string, nick: string): boolean {
    const found = this.remoteFindRoom(room);
    if (!found) return false;
    return this.remoteHiddenUsers.get(found.key)?.has(nick.toLowerCase()) ?? false;
  }

  moderate(room: string, action: string, nick: string): boolean {
    const roomState = this.remoteFindRoom(room)?.room;
    if (!roomState || roomState.ownRights < 1 || !nick || !this.remoteIsConnected()) {
      return false;
    }
    this.send("moderate", { room: roomState.name, action, nick });
    return true;
  }

  serverKickBan(nick: string): boolean {
    const target = nick.trim();
    if (!target || this.remoteState.serverRights < 3 || !this.remoteIsConnected()) {
      return false;
    }
    this.send("serverKickBan", { nick: target });
    return true;
  }

  serverMute(nick: string): boolean {
    const target = nick.trim();
    if (!target || this.remoteState.serverRights < 3 || !this.remoteIsConnected()) {
      return false;
    }
    this.send("serverMute", { nick: target });
    return true;
  }

  requestBanList(room: string): boolean {
    const roomState = this.remoteFindRoom(room)?.room;
    if (!roomState || !this.remoteIsConnected()) return false;
    this.send("requestBanList", { room: roomState.name });
    return true;
  }

  setRoomLock(room: string, locked: boolean): boolean {
    const roomState = this.remoteFindRoom(room)?.room;
    if (!roomState || roomState.ownRights < 1 || !this.remoteIsConnected()) {
      return false;
    }
    this.send("setRoomLock", { room: roomState.name, locked });
    return true;
  }


  openDialog(rawNick: string): boolean {
    const nick = rawNick.trim();
    if (!nick) return false;
    if (nick.toLowerCase() === this.remoteState.user.toLowerCase()) {
      return false;
    }
    const key = nick.toLowerCase();
    const existing = this.remoteState.dialogs[key];
    if (existing) {
      this.remoteState.activeView = { kind: "dialog", id: key };
      existing.mentions = 0;
      this.emitRemote();
      this.send("openDialog", { nick: existing.nick });
      return true;
    }
    const dialog: DialogState = {
      nick,
      online: true,
      away: false,
      awayText: null,
      typing: false,
      mentions: 0,
      entries: [],
    };
    this.remoteState.dialogs[key] = dialog;
    this.remoteState.dialogOrder = [...this.remoteState.dialogOrder, key];
    this.remoteState.activeView = { kind: "dialog", id: key };
    dialog.mentions = 0;
    this.emitRemote();
    this.send("openDialog", { nick });
    return true;
  }

  closeDialog(nick: string): boolean {
    const key = nick.toLowerCase();
    const dialog = this.remoteState.dialogs[key];
    if (!dialog) return false;
    const dialogNick = dialog.nick;
    this.remoteRemoveDialogInternal(key);
    this.emitRemote();
    this.send("closeDialog", { nick: dialogNick });
    return true;
  }

  clearDialogEntries(nick: string): boolean {
    const dialog = this.remoteState.dialogs[nick.toLowerCase()];
    if (!dialog) return false;
    dialog.entries = [];
    this.emitRemote();
    this.send("clearDialogEntries", { nick: dialog.nick });
    return true;
  }

  sendDialogMessage(nick: string, rawText: string): boolean {
    const text = rawText.trim();
    const dialog = this.remoteState.dialogs[nick.toLowerCase()];
    if (!text || !dialog || !this.remoteIsConnected()) return false;
    this.send("sendDialogMessage", { nick: dialog.nick, text });
    return true;
  }

  sendDialogEmote(nick: string, rawText: string): boolean {
    const text = rawText.trim();
    const dialog = this.remoteState.dialogs[nick.toLowerCase()];
    if (!text || !dialog || !this.remoteIsConnected()) return false;
    this.send("sendDialogEmote", { nick: dialog.nick, text });
    return true;
  }

  sendDialogNotice(nick: string, rawText: string): boolean {
    const text = rawText.trim();
    const dialog = this.remoteState.dialogs[nick.toLowerCase()];
    if (!text || !dialog || !this.remoteIsConnected()) return false;
    this.send("sendDialogNotice", { nick: dialog.nick, text });
    this.remoteEntrySeq++;
    const entry: TranscriptEntry = {
      id: `${LOCAL_ENTRY_ID_PREFIX}${this.remoteEntrySeq}`,
      type: "notice",
      ts: Date.now(),
      nick: this.remoteState.user,
      text,
      self: true,
    };
    this.remoteAppendDialogEntry(dialog, entry);
    this.emitRemote();
    return true;
  }

  setDialogTyping(nick: string, typing: boolean): boolean {
    const dialog = this.remoteState.dialogs[nick.toLowerCase()];
    if (!dialog || !this.remoteIsConnected()) return false;
    this.send("setDialogTyping", { nick: dialog.nick, typing });
    return true;
  }


  setAway(rawText: string): boolean {
    const cleaned = rawText
      .slice(0, 200)
      .replace(/\d{5,}/g, "")
      .replace(/http:\/\/\S+/g, "")
      .replace(/www\.\s*[a-zA-Z0-9.]+/g, "");
    if (cleaned.trim().length === 0) return this.clearAway();
    const startedAt = Date.now();
    this.remoteAwayStartedAt = startedAt;
    const processed = replaceAwayPlaceholders(
      cleaned,
      startedAt,
      startedAt,
      () => this.remoteAutoAway.message,
    );
    this.remoteState.away = { active: true, text: processed };
    this.emitRemote();
    this.send("setAway", { text: rawText });
    return true;
  }

  clearAway(): boolean {
    if (!this.remoteState.away.active) return false;
    this.remoteState.away = { active: false, text: null };
    this.remoteAwayStartedAt = null;
    this.emitRemote();
    this.send("clearAway");
    return true;
  }

  clearActiveEntries(): boolean {
    const view = this.remoteState.activeView;
    if (!view) return false;
    if (view.kind === "room") return this.clearRoomEntries(view.id);
    return this.clearDialogEntries(view.id);
  }
}
