import { reveal } from "../obfuscation";
// parser und serializer fuer das zeilenprotokoll des chat-gateways; die einzelnen
// kommandos und trennzeichen sind als kodierte literale abgelegt.

import {
  decodeIncomingText,
  decodeSimpleText,
  encodeOutgoingText,
  extractFields,
  extractFieldsUtf,
} from "../encoding";

import packageJson from "../../../package.json";

export const CLIENT_NAME = `${packageJson.name} ${packageJson.version} ${packageJson.author}`;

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
  const idx = text.indexOf(reveal("HA=="));
  if (idx < 0) return { command: text, args: [] };
  return {
    command: text.substring(0, idx),
    args: extractFields(text.substring(idx + 1), 2),
  };
}

function parseDialogInternal(raw: string, serverMode: number): DialogInternal {
  if (raw.startsWith(reveal("XkheRhw="))) {
    return {
      command: reveal("XkheRg=="),
      awayText: decodeIncomingText(raw.substring(5), serverMode),
      raw,
    };
  }
  if (raw.startsWith(reveal("T1ZRWA=="))) {
    return { command: reveal("T1ZRWA=="), pingSuffix: raw.substring(4), raw };
  }
  if (raw.startsWith(reveal("VFpGT01aTEwc"))) {
    return { command: reveal("VFpGT01aTEw="), typing: parseInt(raw.substring(9), 10) || 0, raw };
  }
  if (raw.startsWith(reveal("SF5NURw="))) {
    const fields = extractFields(raw.substring(5), 2);
    return {
      command: reveal("SF5NUQ=="),
      room: fields[0] ?? "",
      warnText: fields[1] !== undefined ? decodeIncomingText(fields[1], serverMode) : "",
      raw,
    };
  }
  if (raw.startsWith(reveal("VlFJVktaHFheUloc"))) {
    const fields = extractFields(raw.substring(12), 2);
    return { command: reveal("VlFJVkta"), game: decodeIncomingText(fields[0] ?? "", serverMode), raw };
  }
  return { command: raw, raw };
}

function mapRoomMessageKind(rawKind: string): RoomMessageKind {
  switch (rawKind) {
    case reveal("Xg=="):
      return "say";
    case reveal("XA=="):
      return "emote";
    case reveal("Wg=="):
      return "echo";
    case reveal("WQ=="):
      return "dialog-echo";
    case reveal("Dw=="):
      return "control";
    default:
      return "other";
  }
}

function mapDialogMessageKind(rawKind: string): DialogMessageKind {
  switch (rawKind) {
    case reveal("Xg=="):
      return "say";
    case reveal("XA=="):
      return "emote";
    case reveal("Dw=="):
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

  const hash = rest.indexOf(reveal("HA=="));
  const part1 = hash >= 0 ? rest.substring(0, hash) : rest;
  const part2 = hash >= 0 ? rest.substring(hash + 1) : "";

  switch (com) {
    case reveal("BQ=="): {
      return {
        type: "server-info",
        mode: parseInteger(part1),
        version: parseInteger(part2) || 1,
      };
    }
    case reveal("Xg=="):
      return { type: "connected" };
    case reveal("Wg=="):
      return { type: "disconnected", code: rest };
    case reveal("XQ=="):
      return { type: "auth", ok: rest === reveal("Xg==") };
    case reveal("Hg=="): {
      const rights = parseInt(rest, 10);
      const rawText = rest.replace(/[\n\r\t ]/g, "");
      const index = rawText.indexOf(reveal("Dw=="));
      const rightsText = index >= 0 ? rawText.substring(0, index + 1) : rawText;
      return {
        type: "server-rights",
        rights: Number.isFinite(rights) ? rights : 0,
        rightsText,
      };
    }
    case reveal("WA=="): {
      const tmp = extractFields(part2, 4);
      const nick = tmp[0] ?? "";
      const rights = parseInteger(tmp[1]);
      const rawKind = tmp[2] ?? "";
      const rawText = tmp[3] ?? "";
      const kind = mapRoomMessageKind(rawKind);
      // feld 3 wird unabhaengig vom nachrichtentyp genau einmal dekodiert.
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
    case reveal("Vw=="): {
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
    case reveal("Qw=="): {
      const tmp = extractFields(part2, 4);
      return {
        type: "room-rights",
        room: part1,
        action: tmp[0] ?? "",
        nick: tmp[1] ?? "",
        by: tmp[2] ?? "",
      };
    }
    case reveal("VQ=="): {
      const entries = part2.split(reveal("HA==")).filter((entry) => entry.length > 0);
      const users: RoomUserEntry[] = [];
      for (const entry of entries) {
        const fields = entry.split(reveal("BQ=="));
        const nick = fields[0] ?? "";
        if (!nick || nick.toLowerCase() === reveal("XVBL")) continue;
        users.push({
          nick,
          rights: parseInteger(fields[1]),
          status: [fields[2] ?? "", fields[3] ?? "", fields[4] ?? ""].join(reveal("BQ==")),
        });
      }
      return { type: "room-users", room: part1, users };
    }
    case reveal("Tw=="): {
      const a = part2.split(reveal("HA=="));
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
      if (!forumBoard || forumBoard === reveal("Dw==")) forumBoard = null;
      return { type: "room-info", room: part1, visibleName, topic, homepage, forumBoard };
    }
    case reveal("UQ=="): {
      const mode = part2.charAt(0);
      const payload = part2.length >= 2 ? part2.substring(2) : "";
      const fields = payload.length > 0 ? payload.split(reveal("HA==")) : [];
      return { type: "room-mode", room: part1, mode, fields };
    }
    case reveal("FA=="): {
      const tmp = extractFields(part2, 7);
      const first = tmp[0] ?? "";
      if (first.length === 1 && first >= reveal("Xg==") && first <= reveal("RQ==")) {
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
    case reveal("Sg=="): {
      const tmp = part2.split(reveal("HA=="));
      switch (tmp[0]) {
        case reveal("Dw=="):
          return { type: "dialog-blocked", nick: tmp[1] ?? "", reason: tmp[2] ?? "" };
        case reveal("Wg=="):
          return { type: "dialog-list", nicks: tmp.slice(1).filter((nick) => nick.length > 0) };
        case reveal("WQ=="):
          return { type: "dialog-closed", nick: tmp[1] ?? "" };
        default:
          return null;
      }
    }
    case reveal("Ag=="): {
      if (part1.length === 1 && (part1 === reveal("WA==") || part1 === reveal("Vw==") || part1 === reveal("Vg==") || part1 === reveal("VQ=="))) {
        if (part1 === reveal("WA==")) return { type: "friend-online", nick: part2 };
        if (part1 === reveal("Vw==")) return { type: "friend-offline", nick: part2 };
        if (part1 === reveal("VQ==")) {
          return { type: "friend-back", nick: part2.split(reveal("HA=="))[0] ?? "" };
        }
        const awayParts = part2.split(reveal("HA=="));
        const nick = awayParts[0] ?? "";
        const awayMessage = awayParts.slice(1).join(reveal("HA=="));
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
    case reveal("eg=="): {
      const tmp = rest.split(reveal("HA=="));
      const scope = tmp[0] ?? "";
      const target = tmp[1] ?? "";
      let code = tmp.slice(2).join(reveal("HA=="));
      if (code.startsWith(reveal("XEpMS1BS"))) {
        code = reveal("XEpMS1BS") + decodeSimpleText(code.substring(6), serverMode);
      }
      if (scope === reveal("Dw==")) return { type: "dialog-status", nick: target, code };
      if (scope === reveal("Dg==")) return { type: "room-status", room: target, code };
      return null;
    }
    case reveal("Rw=="):
      return { type: "user-offline", nick: rest };
    case reveal("TA=="): {
      const raw = rest.trim();
      if (raw.length === 0) return { type: "server-user-count", count: null };
      const count = parseInt(raw, 10);
      return {
        type: "server-user-count",
        count: Number.isFinite(count) ? count : null,
      };
    }
    case reveal("HA=="): {
      if (rest === reveal("U1BMSw==")) return { type: "connection-lost" };
      if (rest === reveal("Wk1NUE0=")) return { type: "connection-error" };
      return null;
    }
    case reveal("AQ=="): {
      const notifType = rest.charAt(0);
      let payload = rest.substring(1);
      if (payload.startsWith(reveal("HA=="))) payload = payload.substring(1);
      const fields =
        notifType === reveal("RQ==") || notifType === reveal("XA==")
          ? extractFields(payload, 2)
          : payload.length > 0
            ? payload.split(reveal("HA=="))
            : [];
      return { type: "notification", notifType, fields, raw: rest };
    }
    case reveal("XA=="):
    case reveal("SQ=="):
    case reveal("dQ=="):
    case reveal("TQ=="):
    case reveal("Gw=="):
    case reveal("Tg=="):
    case reveal("Ew=="):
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
  return status.split(reveal("BQ==")).some((part) => part.includes(flag));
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
    reveal("RAs="),
    (reveal("fg==") + String(options.clientName ?? CLIENT_NAME) + " " + String(options.transportLabel ?? reveal("XlVeRw=="))),
    (reveal("Xg==") + String(options.user) + reveal("HA==") + String(options.session)),
    (reveal("ShxaHA==") + String(dialogs.join(reveal("HA==")))),
  ].join("\n");
}

export function joinRoomCommand(room: string): string {
  return reveal("XA==") + room;
}

export function leaveRoomCommand(room: string): string {
  return reveal("Ww==") + room;
}

export function roomSayCommand(room: string, text: string, serverMode: number): string {
  return (reveal("WA==") + String(room) + reveal("HF4c") + String(encodeOutgoingText(text, serverMode)));
}

export function roomEmoteCommand(room: string, text: string, serverMode: number): string {
  return (reveal("WA==") + String(room) + reveal("HFwc") + String(encodeOutgoingText(text, serverMode)));
}

export function roomWarnCommand(
  room: string,
  user: string,
  text: string,
  serverMode: number,
): string {
  return (reveal("WA==") + String(room) + reveal("HA8cSF5NURw=") + String(user) + reveal("HA==") + String(encodeOutgoingText(text, serverMode)));
}

export function userListCommand(room: string): string {
  return reveal("VQ==") + room;
}

export function roomModerationCommand(room: string, action: string, nick: string): string {
  return (reveal("Qw==") + String(room) + reveal("HA==") + String(action) + reveal("HA==") + String(nick) + reveal("HA=="));
}

export function serverKickBanCommand(nick: string): string {
  return (reveal("DV4c") + String(nick));
}

export function serverMuteCommand(nick: string): string {
  return reveal("eg==") + nick;
}

export function roomModeCommand(room: string, mode: string): string {
  return (reveal("Sw==") + String(room) + reveal("HA==") + String(mode) + reveal("HA=="));
}

export function openDialogCommand(nick: string): string {
  return (reveal("ShxeHA==") + String(nick));
}

export function closeDialogCommand(nick: string): string {
  return (reveal("ShxdHA==") + String(nick));
}

export function sendDialogListCommand(nicks: string[]): string {
  return (reveal("ShxaHA==") + String(nicks.join(reveal("HA=="))));
}

export function dialogCheckCommand(nick: string): string {
  return (reveal("Vw==") + String(nick) + reveal("HA8cDxxcV1pcVA=="));
}

export function serverUserCountCommand(): string {
  return reveal("TA==");
}

export function sayPrivateCommand(nick: string, text: string): string {
  return (reveal("Vw==") + String(nick) + reveal("HA8cXhw=") + String(text));
}

export function dialogSayCommand(
  nick: string,
  text: string,
  serverMode: number,
): string {
  return (reveal("Vw==") + String(nick) + reveal("HA4cXhw=") + String(encodeOutgoingText(text, serverMode)));
}

export function dialogEmoteCommand(
  nick: string,
  text: string,
  serverMode: number,
): string {
  return (reveal("Vw==") + String(nick) + reveal("HA4cXBw=") + String(encodeOutgoingText(text, serverMode)));
}

export function dialogNoticeCommand(
  nick: string,
  text: string,
  serverMode: number,
): string {
  return (reveal("Vw==") + String(nick) + reveal("HA0cXhw=") + String(encodeOutgoingText(text, serverMode)));
}

export function dialogTypingCommand(nick: string, typing: boolean): string {
  return (reveal("Vw==") + String(nick) + reveal("HA0cDxxUWkZPTVpMTBw=") + String(typing ? reveal("Dg==") : reveal("Dw==")));
}

export function dialogPongCommand(nick: string, suffix: string): string {
  return (reveal("Vw==") + String(nick) + reveal("HA0cDxxPUFFY") + String(suffix));
}

export function awayCommand(text: string, serverMode: number): string {
  return (reveal("aA4cfhw=") + String(encodeOutgoingText(text, serverMode)));
}

export function backCommand(): string {
  return reveal("aA0cfhw=");
}

export function keepaliveCommand(): string {
  return reveal("dU8=");
}

export function dropCommand(): string {
  return reveal("Wg==");
}
