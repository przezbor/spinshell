
import type { Theme, ThemeVariant } from "../tokens";
import { opencodeDark } from "./dark";
import { opencodeLight } from "./light";

export const THEME_IDS = ["opencode-dark", "opencode-light"] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME_ID: ThemeId = "opencode-dark";

export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  "opencode-dark": opencodeDark,
  "opencode-light": opencodeLight,
};

export function isThemeId(value: string): value is ThemeId {
  return (THEME_IDS as readonly string[]).includes(value);
}

export function getTheme(id: string): Theme {
  return isThemeId(id) ? (THEMES[id] ?? opencodeDark) : opencodeDark;
}

export function getThemeByVariant(variant: ThemeVariant): Theme {
  return variant === "light" ? opencodeLight : opencodeDark;
}

export type ThemePreference = "dark" | "light" | "system";

export function detectSystemVariant(
  env: Record<string, string | undefined> = process.env,
): ThemeVariant {
  for (const key of ["OPENTUI_THEME", "COLORFGBG", "TERM_BACKGROUND"]) {
    const value = env[key];
    if (!value) continue;
    const lower = value.toLowerCase();
    if (lower.includes("light")) return "light";
    if (lower.includes("dark")) return "dark";
    if (key === "COLORFGBG") {
      const bg = lower.split(";").pop();
      if (bg === "15" || bg === "7") return "light";
    }
  }
  return "dark";
}

export function resolveTheme(
  preference: ThemePreference,
  env?: Record<string, string | undefined>,
): Theme {
  if (preference === "light") return opencodeLight;
  if (preference === "system") {
    return getThemeByVariant(detectSystemVariant(env));
  }
  return opencodeDark;
}

export { opencodeDark, opencodeLight };
