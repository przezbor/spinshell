import type { TranslationKey } from "../i18n";

export type ClientMenuAction = "channels" | "settings" | "detach" | "exit";

export interface ClientMenuEntry {
  action: ClientMenuAction;
  labelKey: TranslationKey;
}

export const CLIENT_MENU_ENTRIES: readonly ClientMenuEntry[] = [
  { action: "channels", labelKey: "clientMenu.channels" },
  { action: "settings", labelKey: "clientMenu.settings" },
  { action: "detach", labelKey: "clientMenu.detach" },
  { action: "exit", labelKey: "clientMenu.exit" },
];
