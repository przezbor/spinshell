
// inkrementelle state-aenderungen fuer den daemon-ipc: der server vergleicht seinen
// zuletzt gesendeten chat-zustand mit dem aktuellen und schickt nur geaenderte
// felder, neue/entfernte eintraege und rooms/dialogs. die anwendung ist idempotent
// genug fuer optimistische lokale aenderungen der tui.

import type {
  ActiveView,
  AwayState,
  BanEntry,
  ChatState,
  ConnectionInfo,
  ConsoleEntry,
  DialogState,
  EntryParam,
  EntryParams,
  RoomState,
  RoomStatus,
  RoomUserEntry,
  TranscriptEntry,
} from "../spinchat/chat/client";

export const LOCAL_ENTRY_ID_PREFIX = "local-";

export interface EntriesDelta<T> {
  /** vollstaendiger ersatz der liste */
  set?: T[];
  /** ids entfernter eintraege (z.b. gekuerzte historie) */
  remove?: string[];
  /** am ende angehaengte eintraege */
  add?: T[];
}

export interface RoomDelta {
  name?: string;
  visibleName?: string;
  topic?: string | null;
  homepage?: string | null;
  forumBoard?: string | null;
  status?: RoomStatus;
  users?: RoomUserEntry[];
  entries?: EntriesDelta<TranscriptEntry>;
  mentions?: number;
  unread?: number;
  ownRights?: 0 | 1 | 2;
  locked?: boolean;
  banList?: BanEntry[];
  /** null entfernt das optionale feld */
  joinErrorCode?: string | null;
  /** null entfernt das optionale feld */
  joinErrorRest?: string | null;
}

export interface DialogDelta {
  nick?: string;
  online?: boolean;
  away?: boolean;
  awayText?: string | null;
  typing?: boolean;
  mentions?: number;
  unread?: number;
  entries?: EntriesDelta<TranscriptEntry>;
}

export interface StateDelta {
  connection?: ConnectionInfo;
  latencyMs?: number | null;
  latencyCountingSince?: number | null;
  serverMode?: number;
  serverRights?: number;
  user?: string;
  activeView?: ActiveView | null;
  away?: AwayState;
  /** immer enthalten: autoritative reihenfolge, damit lokale extra-keys verschwinden */
  roomOrder: string[];
  dialogOrder: string[];
  rooms?: Record<string, RoomDelta>;
  dialogs?: Record<string, DialogDelta>;
  consoleEntries?: EntriesDelta<ConsoleEntry>;
}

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
  if (a === b) return true;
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
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.ts === b.ts &&
    a.level === b.level &&
    a.key === b.key &&
    sameParams(a.params, b.params)
  );
}

function sameRoomUser(a: RoomUserEntry, b: RoomUserEntry): boolean {
  if (a === b) return true;
  return a.nick === b.nick && a.rights === b.rights && a.status === b.status;
}

function sameBan(a: BanEntry, b: BanEntry): boolean {
  if (a === b) return true;
  return a.nick === b.nick && a.reason === b.reason;
}

function sameRoomUserList(
  a: readonly RoomUserEntry[],
  b: readonly RoomUserEntry[],
): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (!sameRoomUser(a[index]!, b[index]!)) return false;
  }
  return true;
}

function sameBanList(a: readonly BanEntry[], b: readonly BanEntry[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (!sameBan(a[index]!, b[index]!)) return false;
  }
  return true;
}

function sameStringList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function sameConnection(a: ConnectionInfo, b: ConnectionInfo): boolean {
  return (
    a.status === b.status &&
    a.reason === b.reason &&
    a.httpStatus === b.httpStatus &&
    a.attempt === b.attempt &&
    a.maxAttempts === b.maxAttempts &&
    a.retryInMs === b.retryInMs &&
    a.fatal === b.fatal &&
    a.detail === b.detail
  );
}

function sameActiveView(
  a: ActiveView | null,
  b: ActiveView | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.kind === b.kind && a.id === b.id;
}

function sameAway(a: AwayState, b: AwayState): boolean {
  return a.active === b.active && a.text === b.text;
}

function sameItemList<T>(
  a: readonly T[],
  b: readonly T[],
  same: (left: T, right: T) => boolean,
): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index]!;
    const right = b[index]!;
    if (left !== right && !same(left, right)) return false;
  }
  return true;
}

function diffEntries<T extends { id: string }>(
  previous: readonly T[] | undefined,
  next: readonly T[],
  same: (left: T, right: T) => boolean,
): EntriesDelta<T> | undefined {
  const prev = previous ?? [];
  if (sameItemList(prev, next, same)) return undefined;
  if (next.length === 0) return { set: [] };
  if (prev.length === 0) return { add: [...next] };
  const previousIndex = new Map<string, number>();
  for (let index = 0; index < prev.length; index += 1) {
    previousIndex.set(prev[index]!.id, index);
  }
  const start = previousIndex.get(next[0]!.id);
  if (start === undefined) return { set: [...next] };
  let overlap = 0;
  while (
    overlap < next.length &&
    start + overlap < prev.length
  ) {
    const oldItem = prev[start + overlap]!;
    const newItem = next[overlap]!;
    if (oldItem.id !== newItem.id || !same(oldItem, newItem)) break;
    overlap += 1;
  }
  if (overlap === 0) return { set: [...next] };
  const delta: EntriesDelta<T> = {};
  const removed: string[] = [];
  for (let index = 0; index < start; index += 1) {
    removed.push(prev[index]!.id);
  }
  for (let index = start + overlap; index < prev.length; index += 1) {
    removed.push(prev[index]!.id);
  }
  if (removed.length > 0) delta.remove = removed;
  if (overlap < next.length) delta.add = [...next.slice(overlap)];
  return delta;
}

function fullRoomDelta(room: RoomState): RoomDelta {
  const delta: RoomDelta = {
    name: room.name,
    visibleName: room.visibleName,
    topic: room.topic,
    homepage: room.homepage,
    forumBoard: room.forumBoard,
    status: room.status,
    users: [...room.users],
    entries: { set: [...room.entries] },
    mentions: room.mentions,
    unread: room.unread,
    ownRights: room.ownRights,
    locked: room.locked,
    banList: room.banList.map((ban) => ({ ...ban })),
  };
  if (room.joinErrorCode !== undefined) {
    delta.joinErrorCode = room.joinErrorCode;
  }
  if (room.joinErrorRest !== undefined) {
    delta.joinErrorRest = room.joinErrorRest;
  }
  return delta;
}

function diffRoom(
  previous: RoomState | undefined,
  next: RoomState,
): RoomDelta | undefined {
  if (!previous) return fullRoomDelta(next);
  const delta: RoomDelta = {};
  let changed = false;
  const assign = <K extends keyof RoomDelta>(
    key: K,
    value: RoomDelta[K],
  ): void => {
    delta[key] = value;
    changed = true;
  };
  if (previous.name !== next.name) assign("name", next.name);
  if (previous.visibleName !== next.visibleName) {
    assign("visibleName", next.visibleName);
  }
  if (previous.topic !== next.topic) assign("topic", next.topic);
  if (previous.homepage !== next.homepage) {
    assign("homepage", next.homepage);
  }
  if (previous.forumBoard !== next.forumBoard) {
    assign("forumBoard", next.forumBoard);
  }
  if (previous.status !== next.status) assign("status", next.status);
  if (!sameRoomUserList(previous.users, next.users)) {
    assign("users", [...next.users]);
  }
  const entries = diffEntries(previous.entries, next.entries, sameEntry);
  if (entries) assign("entries", entries);
  if (previous.mentions !== next.mentions) {
    assign("mentions", next.mentions);
  }
  if (previous.unread !== next.unread) {
    assign("unread", next.unread);
  }
  if (previous.ownRights !== next.ownRights) {
    assign("ownRights", next.ownRights);
  }
  if (previous.locked !== next.locked) assign("locked", next.locked);
  if (!sameBanList(previous.banList, next.banList)) {
    assign("banList", next.banList.map((ban) => ({ ...ban })));
  }
  if (previous.joinErrorCode !== next.joinErrorCode) {
    assign("joinErrorCode", next.joinErrorCode ?? null);
  }
  if (previous.joinErrorRest !== next.joinErrorRest) {
    assign("joinErrorRest", next.joinErrorRest ?? null);
  }
  return changed ? delta : undefined;
}

function fullDialogDelta(dialog: DialogState): DialogDelta {
  return {
    nick: dialog.nick,
    online: dialog.online,
    away: dialog.away,
    awayText: dialog.awayText,
    typing: dialog.typing,
    mentions: dialog.mentions,
    unread: dialog.unread,
    entries: { set: [...dialog.entries] },
  };
}

function diffDialog(
  previous: DialogState | undefined,
  next: DialogState,
): DialogDelta | undefined {
  if (!previous) return fullDialogDelta(next);
  const delta: DialogDelta = {};
  let changed = false;
  const assign = <K extends keyof DialogDelta>(
    key: K,
    value: DialogDelta[K],
  ): void => {
    delta[key] = value;
    changed = true;
  };
  if (previous.nick !== next.nick) assign("nick", next.nick);
  if (previous.online !== next.online) assign("online", next.online);
  if (previous.away !== next.away) assign("away", next.away);
  if (previous.awayText !== next.awayText) {
    assign("awayText", next.awayText);
  }
  if (previous.typing !== next.typing) assign("typing", next.typing);
  if (previous.mentions !== next.mentions) {
    assign("mentions", next.mentions);
  }
  if (previous.unread !== next.unread) {
    assign("unread", next.unread);
  }
  const entries = diffEntries(previous.entries, next.entries, sameEntry);
  if (entries) assign("entries", entries);
  return changed ? delta : undefined;
}

export function diffChatState(
  previous: ChatState,
  next: ChatState,
): StateDelta | null {
  const delta: StateDelta = {
    roomOrder: [...next.roomOrder],
    dialogOrder: [...next.dialogOrder],
  };
  let changed =
    !sameStringList(previous.roomOrder, next.roomOrder) ||
    !sameStringList(previous.dialogOrder, next.dialogOrder);
  if (!sameConnection(previous.connection, next.connection)) {
    delta.connection = { ...next.connection };
    changed = true;
  }
  if (previous.latencyMs !== next.latencyMs) {
    delta.latencyMs = next.latencyMs;
    changed = true;
  }
  if (previous.latencyCountingSince !== next.latencyCountingSince) {
    delta.latencyCountingSince = next.latencyCountingSince;
    changed = true;
  }
  if (previous.serverMode !== next.serverMode) {
    delta.serverMode = next.serverMode;
    changed = true;
  }
  if (previous.serverRights !== next.serverRights) {
    delta.serverRights = next.serverRights;
    changed = true;
  }
  if (previous.user !== next.user) {
    delta.user = next.user;
    changed = true;
  }
  if (!sameActiveView(previous.activeView, next.activeView)) {
    delta.activeView = next.activeView ? { ...next.activeView } : null;
    changed = true;
  }
  if (!sameAway(previous.away, next.away)) {
    delta.away = { ...next.away };
    changed = true;
  }
  const rooms: Record<string, RoomDelta> = {};
  let hasRooms = false;
  for (const key of next.roomOrder) {
    const room = next.rooms[key];
    if (!room) continue;
    const patch = diffRoom(previous.rooms[key], room);
    if (patch) {
      rooms[key] = patch;
      hasRooms = true;
      changed = true;
    }
  }
  if (hasRooms) delta.rooms = rooms;
  const dialogs: Record<string, DialogDelta> = {};
  let hasDialogs = false;
  for (const key of next.dialogOrder) {
    const dialog = next.dialogs[key];
    if (!dialog) continue;
    const patch = diffDialog(previous.dialogs[key], dialog);
    if (patch) {
      dialogs[key] = patch;
      hasDialogs = true;
      changed = true;
    }
  }
  if (hasDialogs) delta.dialogs = dialogs;
  const consoleEntries = diffEntries(
    previous.consoleEntries,
    next.consoleEntries,
    sameConsoleEntry,
  );
  if (consoleEntries) {
    delta.consoleEntries = consoleEntries;
    changed = true;
  }
  return changed ? delta : null;
}

function reuseByIdentity<T>(
  previous: readonly T[] | undefined,
  incoming: readonly T[],
  keyOf: (item: T) => string,
  same: (left: T, right: T) => boolean,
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
export function reconcileChatState(previous: ChatState, state: ChatState): ChatState {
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

export function snapshotChatState(state: ChatState): ChatState {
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

function applyEntriesDelta<T extends { id: string }>(
  previous: readonly T[] | undefined,
  delta: EntriesDelta<T>,
  same: (left: T, right: T) => boolean,
): T[] {
  if (delta.set !== undefined) {
    return reuseByIdentity(previous, delta.set, (item) => item.id, same);
  }
  let entries = previous ? [...previous] : [];
  entries = entries.filter(
    (entry) => !entry.id.startsWith(LOCAL_ENTRY_ID_PREFIX),
  );
  if (delta.remove && delta.remove.length > 0) {
    const removed = new Set(delta.remove);
    entries = entries.filter((entry) => !removed.has(entry.id));
  }
  if (delta.add && delta.add.length > 0) {
    const existing = new Set(entries.map((entry) => entry.id));
    for (const entry of delta.add) {
      if (existing.has(entry.id)) continue;
      entries.push(entry);
      existing.add(entry.id);
    }
  }
  return entries;
}

function applyRoomDelta(
  old: RoomState | undefined,
  key: string,
  patch: RoomDelta,
): RoomState {
  const base: RoomState = old ?? {
    name: patch.name ?? key,
    visibleName: patch.visibleName ?? patch.name ?? key,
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
  const room: RoomState = {
    name: patch.name !== undefined ? patch.name : base.name,
    visibleName:
      patch.visibleName !== undefined ? patch.visibleName : base.visibleName,
    topic: patch.topic !== undefined ? patch.topic : base.topic,
    homepage: patch.homepage !== undefined ? patch.homepage : base.homepage,
    forumBoard:
      patch.forumBoard !== undefined ? patch.forumBoard : base.forumBoard,
    status: patch.status !== undefined ? patch.status : base.status,
    users:
      patch.users !== undefined
        ? reuseByIdentity(
            base.users,
            patch.users,
            (user) => user.nick.toLowerCase(),
            sameRoomUser,
          )
        : base.users,
    entries:
      patch.entries !== undefined
        ? applyEntriesDelta(base.entries, patch.entries, sameEntry)
        : base.entries,
    mentions: patch.mentions !== undefined ? patch.mentions : base.mentions,
    unread: patch.unread !== undefined ? patch.unread : base.unread,
    ownRights: patch.ownRights !== undefined ? patch.ownRights : base.ownRights,
    locked: patch.locked !== undefined ? patch.locked : base.locked,
    banList:
      patch.banList !== undefined
        ? reuseByIdentity(
            base.banList,
            patch.banList,
            (ban) => ban.nick,
            sameBan,
          )
        : base.banList,
  };
  let joinErrorCode = base.joinErrorCode;
  if (patch.joinErrorCode === null) joinErrorCode = undefined;
  else if (patch.joinErrorCode !== undefined) {
    joinErrorCode = patch.joinErrorCode;
  }
  if (joinErrorCode !== undefined) room.joinErrorCode = joinErrorCode;
  let joinErrorRest = base.joinErrorRest;
  if (patch.joinErrorRest === null) joinErrorRest = undefined;
  else if (patch.joinErrorRest !== undefined) {
    joinErrorRest = patch.joinErrorRest;
  }
  if (joinErrorRest !== undefined) room.joinErrorRest = joinErrorRest;
  return room;
}

function applyDialogDelta(
  old: DialogState | undefined,
  key: string,
  patch: DialogDelta,
): DialogState {
  const base: DialogState = old ?? {
    nick: patch.nick ?? key,
    online: false,
    away: false,
    awayText: null,
    typing: false,
    mentions: 0,
    unread: 0,
    entries: [],
  };
  return {
    nick: patch.nick !== undefined ? patch.nick : base.nick,
    online: patch.online !== undefined ? patch.online : base.online,
    away: patch.away !== undefined ? patch.away : base.away,
    awayText: patch.awayText !== undefined ? patch.awayText : base.awayText,
    typing: patch.typing !== undefined ? patch.typing : base.typing,
    mentions: patch.mentions !== undefined ? patch.mentions : base.mentions,
    unread: patch.unread !== undefined ? patch.unread : base.unread,
    entries:
      patch.entries !== undefined
        ? applyEntriesDelta(base.entries, patch.entries, sameEntry)
        : base.entries,
  };
}

export function applyStateDelta(
  previous: ChatState,
  delta: StateDelta,
): ChatState {
  const roomOrder: string[] = [];
  const rooms: Record<string, RoomState> = {};
  for (const key of delta.roomOrder) {
    const old = previous.rooms[key];
    const patch = delta.rooms?.[key];
    if (patch) {
      rooms[key] = applyRoomDelta(old, key, patch);
      roomOrder.push(key);
    } else if (old) {
      rooms[key] = old;
      roomOrder.push(key);
    }
  }
  const dialogOrder: string[] = [];
  const dialogs: Record<string, DialogState> = {};
  for (const key of delta.dialogOrder) {
    const old = previous.dialogs[key];
    const patch = delta.dialogs?.[key];
    if (patch) {
      dialogs[key] = applyDialogDelta(old, key, patch);
      dialogOrder.push(key);
    } else if (old) {
      dialogs[key] = old;
      dialogOrder.push(key);
    }
  }
  return {
    connection:
      delta.connection !== undefined
        ? { ...delta.connection }
        : { ...previous.connection },
    latencyMs:
      delta.latencyMs !== undefined ? delta.latencyMs : previous.latencyMs,
    latencyCountingSince:
      delta.latencyCountingSince !== undefined
        ? delta.latencyCountingSince
        : previous.latencyCountingSince,
    serverMode:
      delta.serverMode !== undefined ? delta.serverMode : previous.serverMode,
    serverRights:
      delta.serverRights !== undefined
        ? delta.serverRights
        : previous.serverRights,
    user: delta.user !== undefined ? delta.user : previous.user,
    rooms,
    roomOrder,
    dialogs,
    dialogOrder,
    activeView:
      delta.activeView !== undefined
        ? delta.activeView
          ? { ...delta.activeView }
          : null
        : previous.activeView
          ? { ...previous.activeView }
          : null,
    away: delta.away !== undefined ? { ...delta.away } : { ...previous.away },
    consoleEntries:
      delta.consoleEntries !== undefined
        ? applyEntriesDelta(
            previous.consoleEntries,
            delta.consoleEntries,
            sameConsoleEntry,
          )
        : previous.consoleEntries,
  };
}
