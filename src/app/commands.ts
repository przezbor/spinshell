
import {
  LOCALE_CODES,
  isLocaleCode,
  localeDisplayName,
  t,
  tKey,
  type LocaleCode,
  type TranslationKey,
} from "../i18n";
import type {
  ChatClientContract,
  ChatState,
  DialogState,
  RoomState,
} from "../spinchat/chat/client";
import { reveal } from "../spinchat/obfuscation";
import type { ThemePreference } from "../theme";
import { themePreferenceKey } from "./connection";
import { parseNowPlayingArgs, type NowPlayingAction } from "./nowPlaying";
import { THEME_PREFERENCES } from "./settings";
import type { Feedback, OverlayState } from "./types";

export type CommandGroup = "chat" | "rooms" | "dialogs" | "moderation" | "app";

export const COMMAND_GROUP_KEYS: Readonly<Record<CommandGroup, TranslationKey>> = {
  chat: "command.group.chat",
  rooms: "command.group.rooms",
  dialogs: "command.group.dialogs",
  moderation: "command.group.moderation",
  app: "command.group.app",
};

export interface SlashCommand {
  name: string;
  args?: string;
  group: CommandGroup;
  descKey: TranslationKey;
}

export const HOME_COMMANDS: readonly SlashCommand[] = [
  { name: "login", group: "app", descKey: "command.login.desc" },
  { name: "auth", group: "app", descKey: "command.auth.desc" },
  { name: "update", group: "app", descKey: "command.update.desc" },
  { name: "theme", args: "[dark|light|system]", group: "app", descKey: "command.theme.desc" },
  { name: "lang", args: "[en|de]", group: "app", descKey: "command.lang.desc" },
  { name: "settings", group: "app", descKey: "command.settings.desc" },
  { name: "help", group: "app", descKey: "command.help.desc" },
  { name: "quit", group: "app", descKey: "command.quit.desc" },
  { name: "exit", group: "app", descKey: "command.quit.desc" },
];

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  { name: "me", args: "<text>", group: "chat", descKey: "command.me.desc" },
  { name: "think", args: "<text>", group: "chat", descKey: "command.think.desc" },
  { name: "notice", args: "<text>", group: "chat", descKey: "command.notice.desc" },
  { name: "away", args: "<message>", group: "chat", descKey: "command.away.desc" },
  { name: "back", group: "chat", descKey: "command.back.desc" },
  { name: "clear", group: "chat", descKey: "command.clear.desc" },
  { name: "join", args: "<room>", group: "rooms", descKey: "command.join.desc" },
  { name: "leave", args: "[room]", group: "rooms", descKey: "command.leave.desc" },
  { name: "rejoin", group: "rooms", descKey: "command.rejoin.desc" },
  { name: "channels", group: "rooms", descKey: "command.channels.desc" },
  { name: "msg", args: "<nick> [message]", group: "dialogs", descKey: "command.msg.desc" },
  { name: "close", args: "[nick|room]", group: "dialogs", descKey: "command.close.desc" },
  { name: "op", args: "<nick>", group: "moderation", descKey: "command.op.desc" },
  { name: "deop", args: "<nick>", group: "moderation", descKey: "command.deop.desc" },
  { name: "mute", args: "<nick>", group: "moderation", descKey: "command.mute.desc" },
  { name: "demute", args: "<nick>", group: "moderation", descKey: "command.demute.desc" },
  { name: "kick", args: "<nick>", group: "moderation", descKey: "command.kick.desc" },
  { name: "kickban", args: "<nick>", group: "moderation", descKey: "command.kickban.desc" },
  { name: "deban", args: "<nick>", group: "moderation", descKey: "command.deban.desc" },
  { name: "warn", args: "<nick> <message>", group: "moderation", descKey: "command.warn.desc" },
  { name: "banlist", group: "moderation", descKey: "command.banlist.desc" },
  { name: "lock", group: "moderation", descKey: "command.lock.desc" },
  { name: "unlock", group: "moderation", descKey: "command.unlock.desc" },
  { name: "help", group: "app", descKey: "command.help.desc" },
  { name: "session", group: "app", descKey: "command.session.desc" },
  { name: "settings", group: "app", descKey: "command.settings.desc" },
  { name: "theme", args: "[dark|light|system]", group: "app", descKey: "command.theme.desc" },
  { name: "lang", args: "[en|de]", group: "app", descKey: "command.lang.desc" },
  { name: "np", args: "[login|logout]", group: "app", descKey: "command.np.desc" },
  { name: "logout", group: "app", descKey: "command.logout.desc" },
  { name: "quit", group: "app", descKey: "command.quit.desc" },
  { name: "exit", group: "app", descKey: "command.quit.desc" },
];

export interface ParsedCommand {
  name: string;
  rawArgs: string;
  args: string[];
}

const COMMAND_PATTERN = /^\/([^\s]+)(?:\s+([\s\S]*))?$/;

export function isCommandInput(input: string): boolean {
  return COMMAND_PATTERN.test(input.trim());
}

export function parseCommand(input: string): ParsedCommand | null {
  const match = COMMAND_PATTERN.exec(input.trim());
  if (!match) return null;
  const rawName = match[1] ?? "";
  const name = rawName.toLowerCase();
  if (name.length === 0) return null;
  const rawArgs = (match[2] ?? "").trim();
  const args = rawArgs.length > 0 ? rawArgs.split(/\s+/) : [];
  return { name, rawArgs, args };
}

export function filterCommandList(
  commands: readonly SlashCommand[],
  query: string,
): readonly SlashCommand[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return commands;
  return commands.filter(
    (command) =>
      command.name.toLowerCase().includes(needle) ||
      `/${command.name}`.includes(needle) ||
      tKey(command.descKey).toLowerCase().includes(needle),
  );
}

export function filterCommands(query: string): readonly SlashCommand[] {
  return filterCommandList(SLASH_COMMANDS, query);
}

export interface CommandSuggestion {
  query: string;
  commands: readonly SlashCommand[];
}

export function suggestCommands(
  input: string,
  commands: readonly SlashCommand[] = SLASH_COMMANDS,
): CommandSuggestion | null {
  if (!input.startsWith("/") || /\s/.test(input)) return null;
  const query = input.slice(1);
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return { query, commands };
  const ranked = commands
    .map((command) => {
      const name = command.name.toLowerCase();
      let rank = -1;
      if (name === needle) rank = 0;
      else if (name.startsWith(needle)) rank = 1;
      else if (name.includes(needle) || `/${name}`.includes(needle)) rank = 2;
      else if (tKey(command.descKey).toLowerCase().includes(needle)) rank = 3;
      return { command, rank };
    })
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => entry.command);
  return { query, commands: ranked };
}

export interface CommandContext {
  client: ChatClientContract;
  state: ChatState;
  openOverlay(overlay: OverlayState): void;
  setThemePreference(preference: ThemePreference): void;
  setLocale(code: LocaleCode): LocaleCode;
  setFeedback(feedback: Feedback | null): void;
  nowPlaying(action: NowPlayingAction): void;
  logout(): void;
  quit(): void;
}

export function applyThemeCommand(
  value: string | undefined,
  setThemePreference: (preference: ThemePreference) => void,
): Feedback {
  const raw = (value ?? "").trim();
  if (raw.length === 0) return { key: "command.usage.theme", tone: "error" };
  const normalized = raw.toLowerCase();
  if (!(THEME_PREFERENCES as readonly string[]).includes(normalized)) {
    return {
      key: "command.themeInvalid",
      params: { name: raw, themes: THEME_PREFERENCES.join(", ") },
      tone: "error",
    };
  }
  const preference = normalized as ThemePreference;
  setThemePreference(preference);
  return {
    key: "command.themeSet",
    params: { theme: t(themePreferenceKey(preference)) },
    tone: "success",
  };
}

export function applyLangCommand(
  value: string | undefined,
  setLocale: (code: LocaleCode) => LocaleCode,
): Feedback {
  const raw = (value ?? "").trim();
  if (raw.length === 0) return { key: "command.usage.lang", tone: "error" };
  const normalized = raw.toLowerCase();
  if (!isLocaleCode(normalized)) {
    return {
      key: "command.langInvalid",
      params: { code: raw, codes: LOCALE_CODES.join(", ") },
      tone: "error",
    };
  }
  const effective = setLocale(normalized);
  return {
    key: "command.langSet",
    params: { language: localeDisplayName(effective) },
    tone: "success",
  };
}

type Params = Record<string, string | number>;

const MODERATION_ACTIONS: Readonly<Record<string, string>> = {
  op: reveal("Xg=="),
  deop: reveal("fg=="),
  mute: reveal("fQ=="),
  demute: reveal("XQ=="),
  kick: reveal("fA=="),
  kickban: reveal("ew=="),
  deban: reveal("Ww=="),
};

function activeRoom(state: ChatState): RoomState | null {
  const view = state.activeView;
  if (!view || view.kind !== "room") return null;
  return state.rooms[view.id] ?? null;
}

function findRoomByName(state: ChatState, rawName: string): RoomState | null {
  const wanted = rawName.trim().toLowerCase();
  if (!wanted) return null;
  for (const key of state.roomOrder) {
    const room = state.rooms[key];
    if (
      room &&
      (key.toLowerCase() === wanted || room.name.toLowerCase() === wanted)
    ) {
      return room;
    }
  }
  return null;
}

function activeDialog(state: ChatState): DialogState | null {
  const view = state.activeView;
  if (!view || view.kind !== "dialog") return null;
  return state.dialogs[view.id] ?? null;
}

export function executeCommand(input: string, ctx: CommandContext): boolean {
  const parsed = parseCommand(input);
  if (!parsed) return false;

  const info = (key: TranslationKey, params?: Params): void => {
    ctx.setFeedback({ key, params, tone: "info" });
  };
  const success = (key: TranslationKey, params?: Params): void => {
    ctx.setFeedback({ key, params, tone: "success" });
  };
  const fail = (key: TranslationKey, params?: Params): void => {
    ctx.setFeedback({ key, params, tone: "error" });
  };

  const requireJoinedRoom = (): RoomState | null => {
    const room = activeRoom(ctx.state);
    if (!room) {
      fail("command.notInRoom");
      return null;
    }
    if (room.status === "joining") {
      info("chat.room.joining", { room: room.visibleName || room.name });
      return null;
    }
    if (room.status !== "joined") {
      fail("command.notInRoom");
      return null;
    }
    return room;
  };

  const requireOperator = (room: RoomState): boolean => {
    if (room.ownRights < 1) {
      fail("command.notOperator");
      return false;
    }
    return true;
  };

  const connected = (): boolean => ctx.client.getState().connection.status === "connected";

  const { name, rawArgs, args } = parsed;

  switch (name) {
    case "join": {
      // raumname ist der gesamte rest, weil raeume leerzeichen enthalten duerfen.
      const room = rawArgs;
      if (!room) {
        fail("command.usage.join");
        return true;
      }
      if (!ctx.client.joinRoom(room)) {
        fail("command.usage.join");
        return true;
      }
      success("command.roomJoined", { room });
      return true;
    }

    case "leave": {
      const target = rawArgs.length > 0 ? rawArgs : activeRoom(ctx.state)?.name;
      if (!target) {
        fail("command.notInRoom");
        return true;
      }
      const room = findRoomByName(ctx.state, target);
      if (!room || !ctx.client.leaveRoom(room.name)) {
        fail("command.noRoom", { room: target });
        return true;
      }
      success("command.roomLeft", { room: room.name });
      return true;
    }

    case "rejoin": {
      const room = activeRoom(ctx.state);
      if (!room) {
        fail("command.notInRoom");
        return true;
      }
      const name = room.name;
      if (!ctx.client.leaveRoom(name) || !ctx.client.joinRoom(name)) {
        fail("command.notInRoom");
        return true;
      }
      success("command.roomRejoined", { room: name });
      return true;
    }

    case "channels": {
      ctx.openOverlay({ kind: "channels" });
      ctx.setFeedback(null);
      return true;
    }

    case "msg": {
      const nick = args[0];
      if (!nick) {
        fail("command.usage.msg");
        return true;
      }
      const message = rawArgs.slice(nick.length).trim();
      if (nick.toLowerCase() === ctx.state.user.toLowerCase()) {
        fail("command.selfDialog");
        return true;
      }
      if (!ctx.client.openDialog(nick)) {
        fail("command.selfDialog");
        return true;
      }
      const dialog = ctx.client.getState().dialogs[nick.toLowerCase()];
      const displayNick = dialog?.nick ?? nick;
      if (message.length > 0) {
        if (!ctx.client.sendDialogMessage(nick, message)) {
          fail("command.notSent");
          return true;
        }
      }
      info("command.dialogOpened", { nick: displayNick });
      return true;
    }

    case "close": {
      const closeDialogTarget = (dialog: DialogState): void => {
        if (!ctx.client.closeDialog(dialog.nick)) {
          fail("command.closeNotFound", { name: dialog.nick });
          return;
        }
        success("command.dialogClosed", { nick: dialog.nick });
      };
      const leaveRoomTarget = (room: RoomState): void => {
        if (!ctx.client.leaveRoom(room.name)) {
          fail("command.closeNotFound", { name: room.name });
          return;
        }
        success("command.roomLeft", { room: room.name });
      };

      const state = ctx.state;
      // raum- und nicknamen sind der gesamte rest, damit auch raeume mit leerzeichen
      // gefunden werden.
      const target = rawArgs.length > 0 ? rawArgs : undefined;
      if (!target) {
        const dialog = activeDialog(state);
        if (dialog) {
          closeDialogTarget(dialog);
          return true;
        }
        const room = activeRoom(state);
        if (room) {
          leaveRoomTarget(room);
          return true;
        }
        fail("command.noView");
        return true;
      }

      const matchedRoom = findRoomByName(state, target);
      if (matchedRoom && matchedRoom === activeRoom(state)) {
        leaveRoomTarget(matchedRoom);
        return true;
      }
      const dialog = state.dialogs[target.toLowerCase()];
      if (dialog) {
        closeDialogTarget(dialog);
        return true;
      }
      if (matchedRoom) {
        leaveRoomTarget(matchedRoom);
        return true;
      }
      fail("command.closeNotFound", { name: target });
      return true;
    }

    case "me":
    case "think": {
      if (rawArgs.length === 0) {
        fail(name === "think" ? "command.usage.think" : "command.usage.me");
        return true;
      }
      const text = name === "think" ? `.oO( ${rawArgs} )` : rawArgs;
      const view = ctx.state.activeView;
      if (!view) {
        fail("command.noView");
        return true;
      }
      if (view.kind === "room") {
        const room = ctx.state.rooms[view.id];
        if (!room) {
          fail("command.noView");
          return true;
        }
        if (!ctx.client.sendRoomEmote(room.name, text)) {
          if (!connected()) fail("command.notSent");
          else if (room.status !== "joined") fail("composer.blocked.notJoined");
          else fail("command.notSent");
          return true;
        }
        ctx.setFeedback(null);
        return true;
      }
      const dialog = ctx.state.dialogs[view.id];
      if (!dialog) {
        fail("command.noView");
        return true;
      }
      if (!ctx.client.sendDialogEmote(dialog.nick, text)) {
        fail("command.notSent");
        return true;
      }
      ctx.setFeedback(null);
      return true;
    }

    case "notice": {
      const text = rawArgs;
      if (text.length === 0) {
        fail("command.usage.notice");
        return true;
      }
      const dialog = activeDialog(ctx.state);
      if (!dialog) {
        fail("command.noDialog");
        return true;
      }
      if (!ctx.client.sendDialogNotice(dialog.nick, text)) {
        fail("command.notSent");
        return true;
      }
      ctx.setFeedback(null);
      return true;
    }

    case "away": {
      if (rawArgs.length === 0) {
        fail("command.usage.away");
        return true;
      }
      const wasAway = ctx.state.away.active;
      ctx.client.setAway(rawArgs);
      const after = ctx.client.getState().away;
      if (!after.active) {
        if (wasAway) success("command.awayCleared");
        else info("command.awayEmpty");
        return true;
      }
      success("command.awaySet", { text: after.text ?? "" });
      return true;
    }

    case "back": {
      if (!ctx.state.away.active) {
        info("command.notAway");
        return true;
      }
      ctx.client.clearAway();
      success("command.awayCleared");
      return true;
    }

    case "clear": {
      if (!ctx.state.activeView) {
        fail("command.noView");
        return true;
      }
      const active = activeRoom(ctx.state) ?? activeDialog(ctx.state);
      if (!active || active.entries.length === 0) {
        info("command.nothingToClear");
        return true;
      }
      ctx.client.clearActiveEntries();
      success("command.cleared");
      return true;
    }

    case "session": {
      ctx.openOverlay({ kind: "session" });
      ctx.setFeedback(null);
      return true;
    }

    case "help": {
      ctx.openOverlay({ kind: "help" });
      ctx.setFeedback(null);
      return true;
    }

    case "settings": {
      ctx.openOverlay({ kind: "settings" });
      ctx.setFeedback(null);
      return true;
    }

    case "theme": {
      ctx.setFeedback(applyThemeCommand(args[0], ctx.setThemePreference));
      return true;
    }

    case "lang": {
      ctx.setFeedback(applyLangCommand(args[0], ctx.setLocale));
      return true;
    }

    case "np": {
      const action = parseNowPlayingArgs(args);
      if (action === null) {
        fail("command.usage.np");
        return true;
      }
      ctx.nowPlaying(action);
      return true;
    }

    case "logout": {
      ctx.logout();
      return true;
    }

    case "quit":
    case "exit": {
      ctx.quit();
      return true;
    }

    case "warn": {
      const nick = args[0];
      const text = nick ? rawArgs.slice(nick.length).trim() : "";
      if (!nick || text.length === 0) {
        fail("command.usage.warn");
        return true;
      }
      const room = requireJoinedRoom();
      if (!room) return true;
      if (!requireOperator(room)) return true;
      if (!ctx.client.warnUser(room.name, nick, text)) {
        fail("command.notSent");
        return true;
      }
      success("command.warnSent", { nick });
      return true;
    }

    case "banlist": {
      const room = requireJoinedRoom();
      if (!room) {
        if (!activeRoom(ctx.state)) {
          fail("command.banListNoRoom");
        }
        return true;
      }
      if (!ctx.client.requestBanList(room.name)) {
        fail("command.notSent");
        return true;
      }
      ctx.openOverlay({ kind: "banlist", room: room.name });
      ctx.setFeedback(null);
      return true;
    }

    case "lock":
    case "unlock": {
      const room = requireJoinedRoom();
      if (!room) return true;
      if (!requireOperator(room)) return true;
      const lock = name === "lock";
      if (!ctx.client.setRoomLock(room.name, lock)) {
        fail("command.notSent");
        return true;
      }
      success(lock ? "command.lockRequested" : "command.unlockRequested", {
        room: room.visibleName || room.name,
      });
      return true;
    }

    default: {
      const action = MODERATION_ACTIONS[name];
      if (action) {
        const nick = args[0];
        if (!nick) {
          fail("command.usage.target.nick", { command: name });
          return true;
        }
        const room = requireJoinedRoom();
        if (!room) return true;
        if (!requireOperator(room)) return true;
        if (!ctx.client.moderate(room.name, action, nick)) {
          fail("command.notSent");
          return true;
        }
        success("command.moderationSent", { command: name, nick });
        return true;
      }
      fail("command.unknown", { name });
      return true;
    }
  }
}
