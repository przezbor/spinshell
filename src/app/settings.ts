
import { LOCALE_CODES, type LocaleCode, type TranslationKey } from "../i18n";
import { reveal } from "../spinchat/obfuscation";
import {
  COLOR_SETTINGS,
  type ColorSettingId,
  type ThemePreference,
} from "../theme";

export type SidebarPreference = boolean | null;

export type SidebarPosition = "right" | "left";

export const DEFAULT_SIDEBAR_POSITION: SidebarPosition = "right";

export const SIDEBAR_POSITIONS: readonly SidebarPosition[] = ["right", "left"];

export type SettingsTab =
  | "general"
  | "privacy"
  | "colors"
  | "formatting"
  | "templates";

export const SETTINGS_TABS: readonly SettingsTab[] = [
  "general",
  "privacy",
  "colors",
  "formatting",
  "templates",
];

export type DialogAcceptMode = "all" | "reject" | "friends" | "friendsChannel";

export const DIALOG_ACCEPT_MODES: readonly DialogAcceptMode[] = [
  "all",
  "reject",
  "friends",
  "friendsChannel",
];

export function isDialogAcceptMode(value: unknown): value is DialogAcceptMode {
  return (
    typeof value === "string" &&
    (DIALOG_ACCEPT_MODES as readonly string[]).includes(value)
  );
}

export interface PrivacySettings {
  acceptMode: DialogAcceptMode;
  limitDialogs: boolean;
  maxDialogs: string;
  sendRejectNotification: boolean;
  rejectMessage: string;
  autoJoinMessage: boolean;
  joinMessage: string;
  autoLeaveMessage: boolean;
  leaveMessage: string;
  warningMessage: string;
  autoAwayMessage: boolean;
  awayMessage: string;
}

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  acceptMode: "all",
  limitDialogs: false,
  maxDialogs: "5",
  sendRejectNotification: true,
  rejectMessage: "NOTE: User won't accept any more dialogs.",
  autoJoinMessage: true,
  joinMessage: "Hello everyone!",
  autoLeaveMessage: true,
  leaveMessage: "/me vanishes in a puff of smoke.",
  warningMessage: "You are breaking the channel rules!",
  autoAwayMessage: false,
  awayMessage: reveal("fnl0H0xaVksFH39eSF5Gfw=="),
};

export type PrivacyRowId =
  | "acceptAll"
  | "rejectNew"
  | "friendsOnly"
  | "friendsChannel"
  | "limitDialogs"
  | "maximum"
  | "sendReject"
  | "rejectMessage"
  | "autoJoin"
  | "joinMessage"
  | "autoLeave"
  | "leaveMessage"
  | "warning"
  | "autoAway"
  | "awayMessage";

export const SETTINGS_PRIVACY_ROWS: readonly PrivacyRowId[] = [
  "acceptAll",
  "rejectNew",
  "friendsOnly",
  "friendsChannel",
  "limitDialogs",
  "maximum",
  "sendReject",
  "rejectMessage",
  "autoJoin",
  "joinMessage",
  "autoLeave",
  "leaveMessage",
  "warning",
  "autoAway",
  "awayMessage",
];

export function privacyRowLabelKey(row: PrivacyRowId): TranslationKey {
  return `settings.privacy.${row}`;
}

export function privacyRowDescKey(row: PrivacyRowId): TranslationKey {
  return `settings.privacy.${row}.desc`;
}

export function parsePrivacySettings(value: unknown): Partial<PrivacySettings> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const source = value as Record<string, unknown>;
  const result: Partial<PrivacySettings> = {};
  const acceptMode = source["acceptMode"];
  if (
    isDialogAcceptMode(acceptMode) &&
    acceptMode !== DEFAULT_PRIVACY_SETTINGS.acceptMode
  ) {
    result.acceptMode = acceptMode;
  }
  const booleanFields = [
    "limitDialogs",
    "sendRejectNotification",
    "autoJoinMessage",
    "autoLeaveMessage",
    "autoAwayMessage",
  ] as const;
  for (const field of booleanFields) {
    const raw = source[field];
    if (
      typeof raw === "boolean" &&
      raw !== DEFAULT_PRIVACY_SETTINGS[field]
    ) {
      result[field] = raw;
    }
  }
  const stringFields = [
    "maxDialogs",
    "rejectMessage",
    "joinMessage",
    "leaveMessage",
    "warningMessage",
    "awayMessage",
  ] as const;
  for (const field of stringFields) {
    const raw = source[field];
    if (
      typeof raw === "string" &&
      raw !== DEFAULT_PRIVACY_SETTINGS[field]
    ) {
      result[field] = raw;
    }
  }
  return result;
}

export function resolvePrivacySettings(
  overrides?: Partial<PrivacySettings> | null,
): PrivacySettings {
  return { ...DEFAULT_PRIVACY_SETTINGS, ...parsePrivacySettings(overrides) };
}

export function privacySettingsOverrides(
  settings: Partial<PrivacySettings>,
): Partial<PrivacySettings> {
  return parsePrivacySettings(resolvePrivacySettings(settings));
}

export function cycleDialogAcceptMode(
  current: DialogAcceptMode,
  direction: 1 | -1,
): DialogAcceptMode {
  return cycleValue(
    DIALOG_ACCEPT_MODES,
    isDialogAcceptMode(current) ? current : "all",
    direction,
  );
}

export type TextFormat = "normal" | "bold" | "italic";

export type TextFormatArea = "nicknames" | "chat" | "userList" | "input";

export type TextFormatting = Record<TextFormatArea, TextFormat>;

export const TEXT_FORMATS: readonly TextFormat[] = ["normal", "bold", "italic"];

export const TEXT_FORMAT_AREAS: readonly TextFormatArea[] = [
  "nicknames",
  "chat",
  "userList",
  "input",
];

export const DEFAULT_TEXT_FORMATTING: TextFormatting = {
  nicknames: "bold",
  chat: "normal",
  userList: "normal",
  input: "normal",
};

export function isTextFormat(value: unknown): value is TextFormat {
  return (
    typeof value === "string" &&
    (TEXT_FORMATS as readonly string[]).includes(value)
  );
}

export function parseTextFormatting(
  value: unknown,
): Partial<TextFormatting> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const source = value as Record<string, unknown>;
  const result: Partial<TextFormatting> = {};
  for (const area of TEXT_FORMAT_AREAS) {
    const format = source[area];
    if (isTextFormat(format) && format !== DEFAULT_TEXT_FORMATTING[area]) {
      result[area] = format;
    }
  }
  return result;
}

export function resolveTextFormatting(
  overrides?: Partial<TextFormatting> | null,
): TextFormatting {
  return { ...DEFAULT_TEXT_FORMATTING, ...parseTextFormatting(overrides) };
}

export function textFormattingOverrides(
  formatting: Partial<TextFormatting>,
): Partial<TextFormatting> {
  const resolved = resolveTextFormatting(formatting);
  const overrides: Partial<TextFormatting> = {};
  for (const area of TEXT_FORMAT_AREAS) {
    if (resolved[area] !== DEFAULT_TEXT_FORMATTING[area]) {
      overrides[area] = resolved[area];
    }
  }
  return overrides;
}

export function cycleTextFormat(
  current: TextFormat,
  direction: 1 | -1,
): TextFormat {
  return cycleValue(TEXT_FORMATS, current, direction);
}

export function textFormatKey(format: TextFormat): TranslationKey {
  return `settings.formatting.${format}`;
}

export function textFormatAreaLabelKey(area: TextFormatArea): TranslationKey {
  return `settings.formatting.${area}`;
}

export function textFormatAreaDescKey(area: TextFormatArea): TranslationKey {
  return `settings.formatting.${area}.desc`;
}

export function textFormatStyle(
  format: TextFormat,
): { bold?: true; italic?: true } {
  if (format === "bold") return { bold: true };
  if (format === "italic") return { italic: true };
  return {};
}

export function cycleSettingsTab(
  current: SettingsTab,
  direction: 1 | -1,
): SettingsTab {
  return cycleValue(SETTINGS_TABS, current, direction);
}

export const SETTINGS_TRANSPARENCY_ROW = COLOR_SETTINGS.length;

export const SETTINGS_RESET_ALL_ROW = COLOR_SETTINGS.length + 1;

export const SETTINGS_COLOR_ROW_COUNT = COLOR_SETTINGS.length + 2;

export function colorSettingLabelKey(id: ColorSettingId): TranslationKey {
  return `settings.color.${id}`;
}

export function colorSettingDescKey(id: ColorSettingId): TranslationKey {
  return `settings.color.${id}.desc`;
}

export type SettingsRowId =
  | "theme"
  | "language"
  | "sidebar"
  | "sidebarPosition"
  | "rejoinOnIdle"
  | "highlightMentions"
  | "autoUpdateCheck"
  | "chatBufferLimit"
  | "terminalBackground"
  | "imageProtocol"
  | "showTimestamps"
  | "showAwayBackMessages";

export const SETTINGS_ROWS: readonly SettingsRowId[] = [
  "theme",
  "language",
  "sidebar",
  "sidebarPosition",
  "rejoinOnIdle",
  "highlightMentions",
  "autoUpdateCheck",
  "chatBufferLimit",
  "terminalBackground",
  "imageProtocol",
  "showTimestamps",
  "showAwayBackMessages",
];

export const CHAT_BUFFER_LIMITS = [100, 250, 500, 1000, 2000] as const;

export type ChatBufferLimit = (typeof CHAT_BUFFER_LIMITS)[number];

export const DEFAULT_CHAT_BUFFER_LIMIT: ChatBufferLimit = 500;

export function isChatBufferLimit(value: unknown): value is ChatBufferLimit {
  return (
    typeof value === "number" &&
    (CHAT_BUFFER_LIMITS as readonly number[]).includes(value)
  );
}

export const THEME_PREFERENCES: readonly ThemePreference[] = [
  "dark",
  "light",
  "system",
];

export const SIDEBAR_PREFERENCES: readonly SidebarPreference[] = [
  null,
  true,
  false,
];

export const REJOIN_ON_IDLE_VALUES: readonly boolean[] = [false, true];

export const HIGHLIGHT_MENTIONS_VALUES: readonly boolean[] = [false, true];

export const TRANSPARENCY_VALUES: readonly boolean[] = [false, true];

export const AUTO_UPDATE_CHECK_VALUES: readonly boolean[] = [false, true];

export const TERMINAL_BACKGROUND_VALUES: readonly boolean[] = [false, true];

export const SHOW_TIMESTAMPS_VALUES: readonly boolean[] = [false, true];

export const SHOW_AWAY_BACK_MESSAGES_VALUES: readonly boolean[] = [
  false,
  true,
];

export type ImageProtocolPreference =
  | "auto"
  | "sixel"
  | "kitty"
  | "iterm2";

export const IMAGE_PROTOCOL_PREFERENCES: readonly ImageProtocolPreference[] = [
  "auto",
  "sixel",
  "kitty",
  "iterm2",
];

export const DEFAULT_IMAGE_PROTOCOL: ImageProtocolPreference = "auto";

export function isImageProtocolPreference(
  value: unknown,
): value is ImageProtocolPreference {
  return (
    typeof value === "string" &&
    (IMAGE_PROTOCOL_PREFERENCES as readonly string[]).includes(value)
  );
}

export function cycleValue<T>(
  values: readonly T[],
  current: T,
  direction: 1 | -1,
): T {
  if (values.length === 0) return current;
  const index = values.indexOf(current);
  const base = index < 0 ? 0 : index;
  const next = (base + direction + values.length) % values.length;
  return next >= 0 && next < values.length ? (values[next] as T) : current;
}

export function cycleIndex(
  current: number,
  count: number,
  direction: 1 | -1,
): number {
  if (count <= 0) return 0;
  const clamped = Math.max(0, Math.min(current, count - 1));
  return (clamped + direction + count) % count;
}

export function cycleTheme(
  current: ThemePreference,
  direction: 1 | -1,
): ThemePreference {
  return cycleValue(THEME_PREFERENCES, current, direction);
}

export function cycleLocale(
  current: LocaleCode,
  direction: 1 | -1,
): LocaleCode {
  return cycleValue(LOCALE_CODES, current, direction);
}

export function cycleSidebar(
  current: SidebarPreference,
  direction: 1 | -1,
): SidebarPreference {
  return cycleValue(SIDEBAR_PREFERENCES, current, direction);
}

export function isSidebarPosition(value: unknown): value is SidebarPosition {
  return (
    typeof value === "string" &&
    (SIDEBAR_POSITIONS as readonly string[]).includes(value)
  );
}

export function cycleSidebarPosition(
  current: SidebarPosition,
  direction: 1 | -1,
): SidebarPosition {
  return cycleValue(
    SIDEBAR_POSITIONS,
    isSidebarPosition(current) ? current : DEFAULT_SIDEBAR_POSITION,
    direction,
  );
}

export function cycleRejoinOnIdle(
  current: boolean,
  direction: 1 | -1,
): boolean {
  return cycleValue(REJOIN_ON_IDLE_VALUES, current, direction);
}

export function cycleHighlightMentions(
  current: boolean,
  direction: 1 | -1,
): boolean {
  return cycleValue(HIGHLIGHT_MENTIONS_VALUES, current, direction);
}

export function cycleTransparency(
  current: boolean,
  direction: 1 | -1,
): boolean {
  return cycleValue(TRANSPARENCY_VALUES, current, direction);
}

export function cycleAutoUpdateCheck(
  current: boolean,
  direction: 1 | -1,
): boolean {
  return cycleValue(AUTO_UPDATE_CHECK_VALUES, current, direction);
}

export function cycleTerminalBackground(
  current: boolean,
  direction: 1 | -1,
): boolean {
  return cycleValue(TERMINAL_BACKGROUND_VALUES, current, direction);
}

export function cycleShowTimestamps(
  current: boolean,
  direction: 1 | -1,
): boolean {
  return cycleValue(SHOW_TIMESTAMPS_VALUES, current, direction);
}

export function cycleShowAwayBackMessages(
  current: boolean,
  direction: 1 | -1,
): boolean {
  return cycleValue(SHOW_AWAY_BACK_MESSAGES_VALUES, current, direction);
}

export function cycleImageProtocol(
  current: ImageProtocolPreference,
  direction: 1 | -1,
): ImageProtocolPreference {
  return cycleValue(
    IMAGE_PROTOCOL_PREFERENCES,
    isImageProtocolPreference(current) ? current : DEFAULT_IMAGE_PROTOCOL,
    direction,
  );
}

export function cycleChatBufferLimit(
  current: number,
  direction: 1 | -1,
): ChatBufferLimit {
  return cycleValue(
    CHAT_BUFFER_LIMITS,
    isChatBufferLimit(current) ? current : DEFAULT_CHAT_BUFFER_LIMIT,
    direction,
  );
}

export function sidebarPreferenceKey(
  preference: SidebarPreference,
): TranslationKey {
  if (preference === null) return "settings.sidebar.auto";
  return preference ? "settings.sidebar.shown" : "settings.sidebar.hidden";
}

export function sidebarPositionKey(position: SidebarPosition): TranslationKey {
  return `settings.sidebarPosition.${position}`;
}

export function rejoinOnIdleKey(enabled: boolean): TranslationKey {
  return enabled ? "settings.rejoinOnIdle.on" : "settings.rejoinOnIdle.off";
}

export function highlightMentionsKey(enabled: boolean): TranslationKey {
  return enabled
    ? "settings.highlightMentions.on"
    : "settings.highlightMentions.off";
}

export function transparencyKey(enabled: boolean): TranslationKey {
  return enabled
    ? "settings.colors.transparency.on"
    : "settings.colors.transparency.off";
}

export function autoUpdateCheckKey(enabled: boolean): TranslationKey {
  return enabled
    ? "settings.autoUpdateCheck.on"
    : "settings.autoUpdateCheck.off";
}

export function terminalBackgroundKey(enabled: boolean): TranslationKey {
  return enabled
    ? "settings.terminalBackground.on"
    : "settings.terminalBackground.off";
}

export function imageProtocolKey(
  preference: ImageProtocolPreference,
): TranslationKey {
  return `settings.imageProtocol.${preference}`;
}

export function showTimestampsKey(enabled: boolean): TranslationKey {
  return enabled
    ? "settings.showTimestamps.on"
    : "settings.showTimestamps.off";
}

export function showAwayBackMessagesKey(enabled: boolean): TranslationKey {
  return enabled
    ? "settings.showAwayBackMessages.on"
    : "settings.showAwayBackMessages.off";
}
