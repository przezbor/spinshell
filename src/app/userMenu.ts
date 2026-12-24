
import type { ChatState, RoomState } from "../spinchat/chat/client";
import { isRegistered } from "../spinchat/chat/protocol";
import type { TranslationKey } from "../i18n";

export type UserMenuAction =
  | "profile"
  | "assign-color"
  | "private-chat"
  | "block-browser"
  | "block-local"
  | "op"
  | "deop"
  | "warn"
  | "kick"
  | "mute"
  | "demute"
  | "kick-ban"
  | "server-kick-ban"
  | "server-mute"
  | "cancel";

export type UserMenuEntry =
  | { kind: "divider" }
  | { kind: "action"; action: UserMenuAction; labelKey: TranslationKey };

function divider(): UserMenuEntry {
  return { kind: "divider" };
}

function action(
  name: UserMenuAction,
  labelKey: TranslationKey,
): UserMenuEntry {
  return { kind: "action", action: name, labelKey };
}

export function buildUserMenu(
  state: ChatState,
  room: RoomState,
  nick: string,
): UserMenuEntry[] {
  const entries: UserMenuEntry[] = [
    action("profile", "userMenu.profile"),
    action("assign-color", "userMenu.assignColor"),
  ];
  const lower = nick.toLowerCase();
  const isSelf = lower === state.user.toLowerCase();

  if (!isSelf) {
    entries.push(action("private-chat", "userMenu.privateChat"));
    const user = room.users.find((entry) => entry.nick.toLowerCase() === lower);
    // web-client: fehlender/ungueltiger eintrag oder registriertes konto (bit 2)
    // blockiert global im browser; sonst lokal ausblenden.
    const globalBlock =
      !user || !user.rights || isRegistered(user.rights);
    entries.push(
      globalBlock
        ? action("block-browser", "userMenu.block")
        : action("block-local", "userMenu.hide"),
    );

    if (room.ownRights > 0) {
      entries.push(divider());
      entries.push(action("op", "userMenu.op"));
      entries.push(action("deop", "userMenu.deop"));
      entries.push(divider());
      entries.push(action("warn", "userMenu.warn"));
      entries.push(action("kick", "userMenu.kick"));
      if (room.ownRights > 1) {
        entries.push(action("mute", "userMenu.mute"));
        entries.push(action("demute", "userMenu.demute"));
        entries.push(action("kick-ban", "userMenu.kickBan"));
        if (state.serverRights >= 3) {
          entries.push(divider());
          entries.push(action("server-kick-ban", "userMenu.serverKickBan"));
          entries.push(action("server-mute", "userMenu.serverMute"));
        }
      }
    }
  }

  entries.push(divider());
  entries.push(action("cancel", "userMenu.cancel"));
  return entries;
}

export function userMenuActionIndexes(
  entries: readonly UserMenuEntry[],
): number[] {
  const indexes: number[] = [];
  entries.forEach((entry, index) => {
    if (entry.kind === "action") indexes.push(index);
  });
  return indexes;
}
