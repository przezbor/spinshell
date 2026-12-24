// spinchat-chatprotokoll (zeilenprotokoll ueber den http-gateway): serverzeile =
// <kommando><rest>, rest meist <part1>#<part2>; die regeln spiegeln den web-client
// (parseline, roomevent, message) wider.

import {
  decodeIncomingText,
  decodeSimpleText,
  encodeOutgoingText,
  extractFields,
  extractFieldsUtf,
} from "../encoding";

export const CLIENT_NAME = "htmlchat 2015-04-01";

export type RoomMessageKind = "say" | "emote" | "echo" | "dialog-echo" | "control" | "other";
export type DialogMessageKind = "say" | "emote" | "control" | "other";

export interface RoomUserEntry {
  nick: string;
  rights: number;
  status: string;
}

export interface ControlCommand {
  command: string;
  args: string[];
}

export interface DialogInternal {
  command: string;
  awayText?: string;
  pingSuffix?: string;
  typing?: number;
  room?: string;
  warnText?: string;
  game?: string;
  raw: string;
}

export type ServerEvent =
  | { type: "server-info"; mode: number; version: number }
  | { type: "connected" }
  | { type: "disconnected"; code: string }
  | { type: "auth"; ok: boolean }
  | { type: "server-rights"; rights: number; rightsText: string }
  | {
      type: "room-message";
      room: string;
      nick: string;
      rights: number;
      kind: RoomMessageKind;
      rawKind: string;
      text: string;
      control?: ControlCommand;
    }
  | {
      type: "room-join";
      room: string;
      joinType: string;
      nick: string;
      rights: number;
      flags: string;
      ip: string;
    }
  | {
      type: "room-leave";
      room: string;
      leaveType: string;
      nick: string;
      by: string;
      rights: number;
      flags: string;
      ip: string;
      rest: string;
    }
  | { type: "room-users"; room: string; users: RoomUserEntry[] }
  | {
      type: "room-info";
      room: string;
      visibleName: string;
      topic: string | null;
      homepage: string | null;
      forumBoard: string | null;
    }
  | { type: "room-mode"; room: string; mode: string; fields: string[] }
  | { type: "room-rights"; room: string; action: string; nick: string; by: string }
  | {
      type: "dialog-message";
      nick: string;
      flags: number;
      rights: number;
      kind: DialogMessageKind;
      rawKind: string;
      text: string;
      internal?: DialogInternal;
    }
  | { type: "dialog-list"; nicks: string[] }
  | { type: "dialog-blocked"; nick: string; reason: string }
  | { type: "dialog-closed"; nick: string }
  | { type: "dialog-state"; nick: string; state: string; text: string | null }
  | { type: "dialog-status"; nick: string; code: string }
  | { type: "room-status"; room: string; code: string }
  | { type: "user-offline"; nick: string }
  | { type: "server-user-count"; count: number | null }
  | { type: "friend-online"; nick: string }
  | { type: "friend-offline"; nick: string }
  | { type: "friend-away"; nick: string; awayMessage: string }
  | { type: "friend-back"; nick: string }
  | { type: "connection-lost" }
  | { type: "connection-error" }
  | { type: "notification"; notifType: string; fields: string[]; raw: string }
  | { type: "unknown"; raw: string };

function splitLimited(text: string, limit: number): string[] {
  return extractFields(text, limit);
}

function parseControlCommand(text: string): ControlCommand {
  const idx = text.indexOf("#");
  if (idx < 0) return { command: text, args: [] };
  return {
    command: text.substring(0, idx),
    args: extractFields(text.substring(idx + 1), 2),
  };
}

function parseDialogInternal(raw: string, serverMode: number): DialogInternal {
  if (raw.startsWith("away#")) {
    return {
      command: "away",
      awayText: decodeIncomingText(raw.substring(5), serverMode),
      raw,
    };
  }
  if (raw.startsWith("ping")) {
    return { command: "ping", pingSuffix: raw.substring(4), raw };
  }
  if (raw.startsWith("keypress#")) {
    return { command: "keypress", typing: parseInt(raw.substring(9), 10) || 0, raw };
  }
  if (raw.startsWith("warn#")) {
    const fields = extractFields(raw.substring(5), 2);
    return {
      command: "warn",
      room: fields[0] ?? "",
      warnText: fields[1] !== undefined ? decodeIncomingText(fields[1], serverMode) : "",
      raw,
    };
  }
  if (raw.startsWith("invite#game#")) {
    const fields = extractFields(raw.substring(12), 2);
    return { command: "invite", game: decodeIncomingText(fields[0] ?? "", serverMode), raw };
  }
  return { command: raw, raw };
}

function mapRoomMessageKind(rawKind: string): RoomMessageKind {
  switch (rawKind) {
    case "a":
      return "say";
    case "c":
      return "emote";
    case "e":
      return "echo";
    case "f":
      return "dialog-echo";
    case "0":
      return "control";
    default:
      return "other";
  }
}

function mapDialogMessageKind(rawKind: string): DialogMessageKind {
  switch (rawKind) {
    case "a":
      return "say";
    case "c":
      return "emote";
    case "0":
      return "control";
    default:
      return "other";
  }
}

function parseInteger(value: string | undefined): number {
  const n = parseInt(value ?? "", 10);
  return Number.isFinite(n) ? n : 0;
}

export function parseServerLine(line: string, serverMode = 0): ServerEvent | null {
  if (!line) return null;
  const com = line.charAt(0);
  const rest = line.substring(1);

  const hash = rest.indexOf("#");
  const part1 = hash >= 0 ? rest.substring(0, hash) : rest;
  const part2 = hash >= 0 ? rest.substring(hash + 1) : "";

  switch (com) {
    case ":": {
      return {
        type: "server-info",
        mode: parseInteger(part1),
        version: parseInteger(part2) || 1,
      };
    }
    case "a":
      return { type: "connected" };
    case "e":
      return { type: "disconnected", code: rest };
    case "b":
      return { type: "auth", ok: rest === "a" };
    case "!": {
      const rights = parseInt(rest, 10);
      const rawText = rest.replace(/[\n\r\t ]/g, "");
      const index = rawText.indexOf('0');
      const rightsText = index >= 0 ? rawText.substring(0, index + 1) : rawText;
      return {
        type: "server-rights",
        rights: Number.isFinite(rights) ? rights : 0,
        rightsText,
      };
    }
    case "g": {
      const tmp = extractFields(part2, 4);
      const nick = tmp[0] ?? "";
      const rights = parseInteger(tmp[1]);
      const rawKind = tmp[2] ?? "";
      const rawText = tmp[3] ?? "";
      const kind = mapRoomMessageKind(rawKind);
      // der web-client extrahiert feld 3 mit extract(part2, 4, 3) und dekodiert es damit
      // unabhaengig vom nachrichtentyp genau einmal.
      const text = decodeIncomingText(rawText, serverMode);
      return {
        type: "room-message",
        room: part1,
        nick,
        rights,
        kind,
        rawKind,
        text,
        control: kind === "control" ? parseControlCommand(text) : undefined,
      };
    }
    case "h": {
      const nick = part1;
      let tmp = extractFields(part2, 4);
      let flags = parseInteger(tmp[0]);
      let rights = parseInteger(tmp[1]);
      let rawKind = tmp[2] ?? "";
      let rawText = tmp[3] ?? "";
      if (tmp.length === 3) {
        rights = 0;
        rawKind = tmp[1] ?? "";
        rawText = tmp[2] ?? "";
      } else if (tmp.length < 3) {
        return null;
      }
      const kind = mapDialogMessageKind(rawKind);
      if (kind === "control") {
        return {
          type: "dialog-message",
          nick,
          flags,
          rights,
          kind,
          rawKind,
          text: rawText,
          internal: parseDialogInternal(rawText, serverMode),
        };
      }
      const text =
        (serverMode & 4) === 0 ? decodeIncomingText(rawText, serverMode) : rawText;
      return { type: "dialog-message", nick, flags, rights, kind, rawKind, text };
    }
    case "|": {
      const tmp = extractFields(part2, 4);
      return {
        type: "room-rights",
        room: part1,
        action: tmp[0] ?? "",
        nick: tmp[1] ?? "",
        by: tmp[2] ?? "",
      };
    }
    case "j": {
      const entries = part2.split("#").filter((entry) => entry.length > 0);
      const users: RoomUserEntry[] = [];
      for (const entry of entries) {
        const fields = entry.split(":");
        const nick = fields[0] ?? "";
        if (!nick || nick.toLowerCase() === "bot") continue;
        users.push({
          nick,
          rights: parseInteger(fields[1]),
          status: [fields[2] ?? "", fields[3] ?? "", fields[4] ?? ""].join(":"),
        });
      }
      return { type: "room-users", room: part1, users };
    }
    case "p": {
      const a = part2.split("#");
      let visibleName = a[0] ?? "";
      try {
        visibleName = unescape(visibleName);
      } catch {
      }
      if (!visibleName) visibleName = part1;
      let topic = a[2] ? a[2] : null;
      let homepage = a[3] ? a[3] : null;
      let forumBoard = a[4] ? a[4] : null;
      if (topic && topic.length < 3) topic = null;
      if (homepage && homepage.length < 7) homepage = null;
      if (!forumBoard || forumBoard === "0") forumBoard = null;
      return { type: "room-info", room: part1, visibleName, topic, homepage, forumBoard };
    }
    case "n": {
      const mode = part2.charAt(0);
      const payload = part2.length >= 2 ? part2.substring(2) : "";
      const fields = payload.length > 0 ? payload.split("#") : [];
      return { type: "room-mode", room: part1, mode, fields };
    }
    case "+": {
      const tmp = extractFields(part2, 7);
      const first = tmp[0] ?? "";
      if (first.length === 1 && first >= "a" && first <= "z") {
        return {
          type: "room-join",
          room: part1,
          joinType: first,
          nick: tmp[1] ?? "",
          rights: parseInteger(tmp[3]),
          flags: tmp[4] ?? "",
          ip: tmp[5] ?? "",
        };
      }
      return {
        type: "room-leave",
        room: part1,
        leaveType: first,
        nick: tmp[1] ?? "",
        by: tmp[2] ?? "",
        rights: parseInteger(tmp[3]),
        flags: tmp[4] ?? "",
        ip: tmp[5] ?? "",
        rest: tmp[6] ?? "",
      };
    }
    case "u": {
      const tmp = part2.split("#");
      switch (tmp[0]) {
        case "0":
          return { type: "dialog-blocked", nick: tmp[1] ?? "", reason: tmp[2] ?? "" };
        case "e":
          return { type: "dialog-list", nicks: tmp.slice(1).filter((nick) => nick.length > 0) };
        case "f":
          return { type: "dialog-closed", nick: tmp[1] ?? "" };
        default:
          return null;
      }
    }
    case "=": {
      if (part1.length === 1 && (part1 === "g" || part1 === "h" || part1 === "i" || part1 === "j")) {
        if (part1 === "g") return { type: "friend-online", nick: part2 };
        if (part1 === "h") return { type: "friend-offline", nick: part2 };
        if (part1 === "j") {
          return { type: "friend-back", nick: part2.split("#")[0] ?? "" };
        }
        const awayParts = part2.split("#");
        const nick = awayParts[0] ?? "";
        const awayMessage = awayParts.slice(1).join("#");
        return {
          type: "friend-away",
          nick,
          awayMessage: decodeSimpleText(awayMessage, serverMode),
        };
      }
      const tmp = extractFields(part2, 2);
      const state = tmp[0] ?? "";
      let text: string | null = tmp[1] !== undefined ? tmp[1] : null;
      if (text !== null) text = decodeSimpleText(text, serverMode);
      return { type: "dialog-state", nick: part1, state, text };
    }
    case "E": {
      const tmp = rest.split("#");
      const scope = tmp[0] ?? "";
      const target = tmp[1] ?? "";
      let code = tmp.slice(2).join("#");
      if (code.startsWith("custom")) {
        code = "custom" + decodeSimpleText(code.substring(6), serverMode);
      }
      if (scope === "0") return { type: "dialog-status", nick: target, code };
      if (scope === "1") return { type: "room-status", room: target, code };
      return null;
    }
    case "x":
      return { type: "user-offline", nick: rest };
    case "s": {
      const raw = rest.trim();
      if (raw.length === 0) return { type: "server-user-count", count: null };
      const count = parseInt(raw, 10);
      return {
        type: "server-user-count",
        count: Number.isFinite(count) ? count : null,
      };
    }
    case "#": {
      if (rest === "lost") return { type: "connection-lost" };
      if (rest === "error") return { type: "connection-error" };
      return null;
    }
    case ">": {
      const notifType = rest.charAt(0);
      let payload = rest.substring(1);
      if (payload.startsWith("#")) payload = payload.substring(1);
      const fields =
        notifType === "z" || notifType === "c"
          ? extractFields(payload, 2)
          : payload.length > 0
            ? payload.split("#")
            : [];
      return { type: "notification", notifType, fields, raw: rest };
    }
    case "c":
    case "v":
    case "J":
    case "r":
    case "$":
    case "q":
    case ",":
      return null;
    default:
      return { type: "unknown", raw: line };
  }
}


export function isOperator(rights: number): boolean {
  return (rights & 12) !== 0;
}

export function isPermanentOperator(rights: number): boolean {
  return (rights & 24) !== 0;
}

export function isMuted(rights: number): boolean {
  return (rights & 1) === 0;
}

export function isRegistered(rights: number): boolean {
  return (rights & 2) !== 0;
}

export function statusHasFlag(status: string, flag: string): boolean {
  return status.split(":").some((part) => part.includes(flag));
}


export interface LoginPacketOptions {
  user: string;
  session: string;
  dialogNicks?: string[];
  clientName?: string;
  transportLabel?: string;
}

export function buildLoginPacket(options: LoginPacketOptions): string {
  const dialogs = options.dialogNicks ?? [];
  return [
    "{4",
    `A${options.clientName ?? CLIENT_NAME} ${options.transportLabel ?? "ajax"}`,
    `a${options.user}#${options.session}`,
    `u#e#${dialogs.join("#")}`,
  ].join("\n");
}

export function joinRoomCommand(room: string): string {
  return `c${room}`;
}

export function leaveRoomCommand(room: string): string {
  return `d${room}`;
}

export function roomSayCommand(room: string, text: string, serverMode: number): string {
  return `g${room}#a#${encodeOutgoingText(text, serverMode)}`;
}

export function roomEmoteCommand(room: string, text: string, serverMode: number): string {
  return `g${room}#c#${encodeOutgoingText(text, serverMode)}`;
}

export function roomWarnCommand(
  room: string,
  user: string,
  text: string,
  serverMode: number,
): string {
  return `g${room}#0#warn#${user}#${encodeOutgoingText(text, serverMode)}`;
}

export function userListCommand(room: string): string {
  return `j${room}`;
}

export function roomModerationCommand(room: string, action: string, nick: string): string {
  return `|${room}#${action}#${nick}#`;
}

export function serverKickBanCommand(nick: string): string {
  return `2a#${nick}`;
}

export function serverMuteCommand(nick: string): string {
  return `E${nick}`;
}

export function roomModeCommand(room: string, mode: "1" | "d" | "D"): string {
  return `t${room}#${mode}#`;
}

export function openDialogCommand(nick: string): string {
  return `u#a#${nick}`;
}

export function closeDialogCommand(nick: string): string {
  return `u#b#${nick}`;
}

export function sendDialogListCommand(nicks: string[]): string {
  return `u#e#${nicks.join("#")}`;
}

export function dialogCheckCommand(nick: string): string {
  return `h${nick}#0#0#check`;
}

export function serverUserCountCommand(): string {
  return "s";
}

export function sayPrivateCommand(nick: string, text: string): string {
  return `h${nick}#0#a#${text}`;
}

export function dialogSayCommand(
  nick: string,
  text: string,
  serverMode: number,
): string {
  return `h${nick}#1#a#${encodeOutgoingText(text, serverMode)}`;
}

export function dialogEmoteCommand(
  nick: string,
  text: string,
  serverMode: number,
): string {
  return `h${nick}#1#c#${encodeOutgoingText(text, serverMode)}`;
}

export function dialogNoticeCommand(
  nick: string,
  text: string,
  serverMode: number,
): string {
  return `h${nick}#2#a#${encodeOutgoingText(text, serverMode)}`;
}

export function dialogTypingCommand(nick: string, typing: boolean): string {
  return `h${nick}#2#0#keypress#${typing ? "1" : "0"}`;
}

export function dialogPongCommand(nick: string, suffix: string): string {
  return `h${nick}#2#0#pong${suffix}`;
}

export function awayCommand(text: string, serverMode: number): string {
  return `W1#A#${encodeOutgoingText(text, serverMode)}`;
}

export function backCommand(): string {
  return "W2#A#";
}

export function keepaliveCommand(): string {
  return "Jp";
}

export function dropCommand(): string {
  return "e";
}
