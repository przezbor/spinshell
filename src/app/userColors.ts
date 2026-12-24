
import type { RoomUserEntry } from "../spinchat/chat/client";
import {
  isOperator,
  isPermanentOperator,
  statusHasFlag,
} from "../spinchat/chat/protocol";
import { normalizeHexColor, type Theme } from "../theme";

export type UserColors = Record<string, string>;

export function userColorKey(nick: string): string {
  return nick.trim().toLowerCase();
}

export function parseUserColors(value: unknown): UserColors {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const result: UserColors = {};
  for (const [rawKey, rawValue] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const key = userColorKey(rawKey);
    if (key.length === 0 || typeof rawValue !== "string") continue;
    const normalized = normalizeHexColor(rawValue);
    if (!normalized) continue;
    Object.defineProperty(result, key, {
      value: normalized,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return result;
}

export function userColorFor(
  colors: UserColors | undefined,
  nick: string | undefined,
): string | undefined {
  if (!colors || !nick) return undefined;
  const key = userColorKey(nick);
  return key.length > 0 ? colors[key] : undefined;
}

export function setUserColor(
  colors: UserColors,
  nick: string,
  color: string,
): UserColors {
  const key = userColorKey(nick);
  const normalized = normalizeHexColor(color);
  if (key.length === 0 || !normalized) return colors;
  return { ...colors, [key]: normalized };
}

export function removeUserColor(colors: UserColors, nick: string): UserColors {
  const key = userColorKey(nick);
  if (
    key.length === 0 ||
    !Object.prototype.hasOwnProperty.call(colors, key)
  ) {
    return colors;
  }
  const next = { ...colors };
  delete next[key];
  return next;
}

// nickname-farbe: permanente operatoren (inkl. owner) rot, temporaere operatoren blau,
// private profile (p) grau, alle uebrigen weiss; rollenfarbe vor dem p-flag.
export function userNickColor(
  theme: Theme,
  user: Pick<RoomUserEntry, "rights" | "status">,
): string {
  if (isPermanentOperator(user.rights)) return theme.chat.nickOwner;
  if (isOperator(user.rights)) return theme.chat.nickOp;
  return statusHasFlag(user.status, "p") ? theme.chat.nickPrivate : theme.chat.nick;
}

export interface NickColorContext {
  nick?: string;
  self?: boolean;
  users?: readonly RoomUserEntry[];
  status?: string;
  rights?: number;
  userColors?: UserColors;
}

export function resolveNickColor(
  theme: Theme,
  context: NickColorContext,
): string {
  const assigned = userColorFor(context.userColors, context.nick);
  if (assigned) return assigned;
  if (context.users === undefined) {
    return context.self ? theme.chat.nickSelf : theme.chat.nickDialog;
  }
  const user = context.nick
    ? findRoomUser(context.users, context.nick)
    : undefined;
  if (user) return userNickColor(theme, user);
  if (context.rights !== undefined || context.status !== undefined) {
    return userNickColor(theme, {
      rights: context.rights ?? 0,
      status: context.status ?? "",
    });
  }
  return theme.chat.nick;
}

export function findRoomUser(
  users: readonly RoomUserEntry[],
  nick: string,
): RoomUserEntry | undefined {
  const lower = nick.toLowerCase();
  return users.find((user) => user.nick.toLowerCase() === lower);
}

function genderColor(theme: Theme, status: string): string | null {
  if (statusHasFlag(status, "m")) return theme.chat.genderMale;
  if (statusHasFlag(status, "f")) return theme.chat.genderFemale;
  return null;
}

export function userGenderColor(
  theme: Theme,
  status: string | undefined,
): string {
  return genderColor(theme, status ?? "") ?? theme.chat.nick;
}

export function userBracketColor(
  theme: Theme,
  user: Pick<RoomUserEntry, "status"> | undefined,
): string {
  return genderColor(theme, user?.status ?? "") ?? theme.chat.genderNeutral;
}
