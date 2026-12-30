
import { HUE_NAMES, HUE_STEPS, type Theme } from "./tokens";

export const TRANSPARENT_COLOR = "transparent";

export type ColorSettingGroup = "chat" | "interface";

export const COLOR_SETTINGS = [
  { id: "chat.message", group: "chat", path: "chat.message" },
  { id: "chat.emote", group: "chat", path: "chat.emote" },
  { id: "chat.notice", group: "chat", path: "chat.notice" },
  { id: "chat.error", group: "chat", path: "chat.error" },
  { id: "chat.system", group: "chat", path: "chat.system" },
  { id: "chat.systemText", group: "chat", path: "chat.systemText" },
  { id: "chat.join", group: "chat", path: "chat.join" },
  { id: "chat.joinText", group: "chat", path: "chat.joinText" },
  { id: "chat.leave", group: "chat", path: "chat.leave" },
  { id: "chat.leaveText", group: "chat", path: "chat.leaveText" },
  { id: "chat.warning", group: "chat", path: "chat.warning" },
  { id: "chat.warningText", group: "chat", path: "chat.warningText" },
  { id: "chat.genderMale", group: "chat", path: "chat.genderMale" },
  { id: "chat.genderFemale", group: "chat", path: "chat.genderFemale" },
  { id: "chat.genderNeutral", group: "chat", path: "chat.genderNeutral" },
  { id: "chat.nick", group: "chat", path: "chat.nick" },
  { id: "chat.nickOwner", group: "chat", path: "chat.nickOwner" },
  { id: "chat.nickOp", group: "chat", path: "chat.nickOp" },
  { id: "chat.nickPrivate", group: "chat", path: "chat.nickPrivate" },
  { id: "chat.nickSelf", group: "chat", path: "chat.nickSelf" },
  { id: "chat.nickDialog", group: "chat", path: "chat.nickDialog" },
  { id: "chat.timestamp", group: "chat", path: "chat.timestamp" },
  { id: "chat.typing", group: "chat", path: "chat.typing" },
  { id: "chat.mention", group: "chat", path: "chat.mention" },
  { id: "ui.accent", group: "interface", path: "accent.300" },
  { id: "ui.accentHovered", group: "interface", path: "accent.200" },
  { id: "ui.interactive", group: "interface", path: "interactive.300" },
  { id: "ui.text", group: "interface", path: "text.base" },
  { id: "ui.textMuted", group: "interface", path: "text.muted" },
  { id: "ui.textFaint", group: "interface", path: "text.faint" },
  { id: "ui.background", group: "interface", path: "background.base" },
  { id: "ui.backgroundRaised", group: "interface", path: "background.raised" },
  { id: "ui.backgroundOverlay", group: "interface", path: "background.overlay" },
  { id: "ui.backgroundInput", group: "interface", path: "background.input" },
  {
    id: "ui.backgroundHovered",
    group: "interface",
    path: "background.hovered",
  },
  {
    id: "ui.backgroundSelected",
    group: "interface",
    path: "background.selected",
  },
  { id: "ui.border", group: "interface", path: "border.base" },
  { id: "ui.borderMuted", group: "interface", path: "border.muted" },
  { id: "ui.borderFocused", group: "interface", path: "border.focused" },
  { id: "ui.borderSelected", group: "interface", path: "border.selected" },
  { id: "ui.scrollbarTrack", group: "interface", path: "scrollbar.track" },
  { id: "ui.scrollbarThumb", group: "interface", path: "scrollbar.thumb" },
  { id: "ui.statusInfo", group: "interface", path: "status.info" },
  { id: "ui.statusSuccess", group: "interface", path: "status.success" },
  { id: "ui.statusWarning", group: "interface", path: "status.warning" },
  { id: "ui.statusError", group: "interface", path: "status.error" },
  { id: "ui.primary", group: "interface", path: "primary.base" },
  { id: "ui.primaryHovered", group: "interface", path: "primary.$hovered" },
  { id: "ui.primaryText", group: "interface", path: "primary.text" },
  { id: "ui.logoMint", group: "interface", path: "logo.mint" },
  { id: "ui.logoShade", group: "interface", path: "logo.shade" },
  { id: "ui.embedYoutube", group: "interface", path: "embed.youtube" },
  { id: "ui.embedSpotify", group: "interface", path: "embed.spotify" },
] as const satisfies readonly {
  id: string;
  group: ColorSettingGroup;
  path: string;
}[];

export type ColorSettingId = (typeof COLOR_SETTINGS)[number]["id"];

export type ColorOverrides = Partial<Record<ColorSettingId, string>>;

export interface ColorSettingDefinition {
  id: ColorSettingId;
  group: ColorSettingGroup;
  path: string;
}

const COLOR_SETTING_IDS = new Set<string>(
  COLOR_SETTINGS.map((entry) => entry.id),
);

const COLOR_SETTING_BY_ID = new Map<string, ColorSettingDefinition>(
  COLOR_SETTINGS.map((entry) => [entry.id, entry]),
);

export function isColorSettingId(value: string): value is ColorSettingId {
  return COLOR_SETTING_IDS.has(value);
}

export function normalizeHexColor(value: string): string | null {
  const trimmed = value.trim();
  const match = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(trimmed);
  if (!match) return null;
  const digits = match[1] ?? "";
  const full =
    digits.length === 3
      ? Array.from(digits, (char) => char + char).join("")
      : digits;
  return `#${full.toLowerCase()}`;
}

export function isHexColor(value: string): boolean {
  return normalizeHexColor(value) !== null;
}

export function parseColorOverrides(value: unknown): ColorOverrides {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const result: ColorOverrides = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!isColorSettingId(key)) continue;
    if (typeof raw !== "string") continue;
    const normalized = normalizeHexColor(raw);
    if (!normalized) continue;
    result[key] = normalized;
  }
  return result;
}

function splitPath(path: string): { section: string; key: string | number } {
  const separator = path.indexOf(".");
  if (separator < 0) return { section: path, key: "" };
  const section = path.slice(0, separator);
  const rawKey = path.slice(separator + 1);
  const key = /^\d+$/.test(rawKey) ? Number(rawKey) : rawKey;
  return { section, key };
}

function readPath(theme: Theme, path: string): string {
  const { section, key } = splitPath(path);
  const sectionValue = (theme as unknown as Record<string, unknown>)[section];
  if (typeof sectionValue !== "object" || sectionValue === null) return "";
  const value = (sectionValue as Record<string | number, unknown>)[key];
  return typeof value === "string" ? value : "";
}

function withColor(theme: Theme, path: string, color: string): Theme {
  const { section, key } = splitPath(path);
  const current = (theme as unknown as Record<string, unknown>)[section];
  if (typeof current !== "object" || current === null) return theme;
  const nextSection = {
    ...(current as Record<string | number, unknown>),
    [key]: color,
  };
  return { ...theme, [section]: nextSection } as Theme;
}

export function getThemeColor(theme: Theme, id: ColorSettingId): string {
  const definition = COLOR_SETTING_BY_ID.get(id);
  if (!definition) return "";
  return readPath(theme, definition.path);
}

export function defaultColor(theme: Theme, id: ColorSettingId): string {
  return getThemeColor(theme, id);
}

export function effectiveColor(
  theme: Theme,
  overrides: ColorOverrides,
  id: ColorSettingId,
): string {
  const raw = overrides[id];
  if (typeof raw === "string") {
    const normalized = normalizeHexColor(raw);
    if (normalized) return normalized;
  }
  return getThemeColor(theme, id);
}

export function applyColorOverrides(
  theme: Theme,
  overrides: ColorOverrides | undefined | null,
): Theme {
  if (!overrides) return theme;
  let result = theme;
  for (const [id, raw] of Object.entries(overrides)) {
    if (!isColorSettingId(id)) continue;
    if (typeof raw !== "string") continue;
    const color = normalizeHexColor(raw);
    if (!color) continue;
    const definition = COLOR_SETTING_BY_ID.get(id);
    if (!definition) continue;
    result = withColor(result, definition.path, color);
  }
  return result;
}

const PALETTE_EXTRA_COLORS = ["#000000", "#ffffff"] as const;

export const COLOR_PALETTE_COLUMNS = HUE_STEPS.length;

export function colorPalette(theme: Theme): string[] {
  const palette: string[] = [];
  for (const hue of HUE_NAMES) {
    const scale = theme.hues[hue];
    for (const step of HUE_STEPS) {
      palette.push(scale[step]);
    }
  }
  palette.push(...PALETTE_EXTRA_COLORS);
  return palette;
}

function rgbChannels(hex: string): [number, number, number] | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ];
}

export function cycleColor(
  theme: Theme,
  current: string,
  direction: 1 | -1,
): string {
  const palette = colorPalette(theme);
  if (palette.length === 0) return current;
  const normalized = normalizeHexColor(current)?.toLowerCase();
  let index = normalized
    ? palette.findIndex((color) => color.toLowerCase() === normalized)
    : -1;
  if (index < 0) {
    const target = rgbChannels(current);
    if (target) {
      let best = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      palette.forEach((color, candidateIndex) => {
        const candidate = rgbChannels(color);
        if (!candidate) return;
        const distance =
          (candidate[0] - target[0]) ** 2 +
          (candidate[1] - target[1]) ** 2 +
          (candidate[2] - target[2]) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = candidateIndex;
        }
      });
      index = best;
    } else {
      index = direction > 0 ? -1 : 0;
    }
  }
  const next = (index + direction + palette.length) % palette.length;
  return palette[next] ?? current;
}
