
import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_LOCALE,
  FALLBACK_LOCALE,
  LOCALES,
  LOCALE_CODES,
  de,
  en,
  formatDateTime,
  formatNumber,
  formatTime,
  getLocale,
  interpolate,
  isLocaleCode,
  localeDisplayName,
  setLocale,
  t,
  tKey,
  tPlural,
  translate,
} from "../src/i18n";
import {
  DEFAULT_THEME_ID,
  HUE_NAMES,
  HUE_STEPS,
  THEME_IDS,
  applyColorOverrides,
  colorPalette,
  cycleColor,
  detectSystemVariant,
  effectiveColor,
  getTheme,
  getThemeByVariant,
  isThemeId,
  normalizeHexColor,
  opencodeDark,
  opencodeLight,
  parseColorOverrides,
  resolveTheme,
  type ColorOverrides,
} from "../src/theme";
import { buildWordmark } from "../src/app/wordmark";
import { detachNoticeText } from "../src/terminal/detachNotice";
import { getTarget } from "../src/spinchat/targets";



function luminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("Theme – Kontrast und Kernauflösung", () => {
  test("Dark/Light-Kontrast, Alias-Skalen und Fokusfarben", () => {
    expect(luminance(opencodeDark.background.base)).toBeLessThan(40);
    expect(luminance(opencodeDark.text.base)).toBeGreaterThan(200);
    expect(luminance(opencodeLight.background.base)).toBeGreaterThan(200);
    expect(luminance(opencodeLight.text.base)).toBeLessThan(60);

    for (const theme of [opencodeDark, opencodeLight]) {
      expect(theme.accent).toEqual(theme.hues.blue);
      expect(theme.interactive).toEqual(theme.hues.cyan);
      expect(theme.neutral).toEqual(theme.hues.gray);
      expect(theme.border.focused).toBe(
        theme.hues.blue[theme.variant === "dark" ? 400 : 600],
      );
      expect(theme.background.base).toBe(
        theme.hues.gray[theme.variant === "dark" ? 900 : 100],
      );
      for (const action of ["primary", "secondary", "destructive"] as const) {
        expect(theme[action].base).not.toBe(theme[action].$disabled);
      }
    }
  });
});

describe("Theme – Registry und Auswahl", () => {
  test("löst Theme-IDs, Varianten und System-Erkennung auf", () => {
    expect(THEME_IDS).toEqual(["opencode-dark", "opencode-light"]);
    expect(DEFAULT_THEME_ID).toBe("opencode-dark");
    expect(isThemeId("opencode-dark")).toBe(true);
    expect(isThemeId("light")).toBe(false);
    expect(getTheme("opencode-light")).toBe(opencodeLight);
    expect(getTheme("unbekannt")).toBe(opencodeDark);
    expect(getThemeByVariant("dark")).toBe(opencodeDark);
    expect(getThemeByVariant("light")).toBe(opencodeLight);

    expect(detectSystemVariant({})).toBe("dark");
    expect(detectSystemVariant({ OPENTUI_THEME: "opencode-light" })).toBe(
      "light",
    );
    expect(detectSystemVariant({ COLORFGBG: "0;15" })).toBe("light");
    expect(detectSystemVariant({ TERM_BACKGROUND: "light" })).toBe("light");
    expect(
      detectSystemVariant({ OPENTUI_THEME: "dark", COLORFGBG: "0;15" }),
    ).toBe("dark");

    expect(resolveTheme("dark", {})).toBe(opencodeDark);
    expect(resolveTheme("light", {})).toBe(opencodeLight);
    expect(resolveTheme("system", { TERM_BACKGROUND: "light" })).toBe(
      opencodeLight,
    );
    expect(resolveTheme("system", { OPENTUI_THEME: "dark" })).toBe(
      opencodeDark,
    );
    expect(resolveTheme("neon" as never, { TERM_BACKGROUND: "light" })).toBe(
      opencodeDark,
    );
  });
});

describe("Theme – konfigurierbare Farben", () => {
  test("validiert, filtert und wendet Overrides ohne Basis-Mutation an", () => {
    expect(normalizeHexColor(" #AbC ")).toBe("#aabbcc");
    expect(normalizeHexColor("#12345")).toBeNull();

    expect(parseColorOverrides(null)).toEqual({});
    expect(parseColorOverrides(["chat.join"])).toEqual({});
    expect(
      parseColorOverrides({
        "chat.join": " #ABC ",
        "ui.background": "#A1B2C3",
        "chat.emote": "not-a-color",
        "chat.message": 123,
        unknown: "#fff",
      }),
    ).toEqual({
      "chat.join": "#aabbcc",
      "ui.background": "#a1b2c3",
    });

    const overrides: ColorOverrides = {
      "chat.join": "#010203",
      "chat.message": "#AABBCC",
      "ui.background": "#112233",
      "ui.accent": "#778899",
      "ui.logoMint": "#abcdef",
    };
    expect(effectiveColor(opencodeDark, {}, "chat.join")).toBe(
      opencodeDark.chat.join,
    );
    expect(effectiveColor(opencodeDark, overrides, "chat.join")).toBe(
      "#010203",
    );
    expect(
      effectiveColor(opencodeDark, { "chat.join": "bad" }, "chat.join"),
    ).toBe(opencodeDark.chat.join);

    const baseChatJoin = opencodeDark.chat.join;
    const baseBackground = opencodeDark.background.base;
    const baseAccent = opencodeDark.accent[300];
    const baseHues = opencodeDark.hues.blue;
    const themed = applyColorOverrides(opencodeDark, overrides);
    expect(themed).not.toBe(opencodeDark);
    expect(themed.chat.join).toBe("#010203");
    expect(themed.chat.message).toBe("#aabbcc");
    expect(themed.background.base).toBe("#112233");
    expect(themed.background.input).toBe(opencodeDark.background.input);
    expect(themed.accent[300]).toBe("#778899");
    expect(themed.accent).not.toBe(opencodeDark.accent);
    expect(themed.interactive).toBe(opencodeDark.interactive);
    expect(themed.hues.blue).toBe(baseHues);
    expect(themed.logo.mint).toBe("#abcdef");
    expect(themed.logo.shade).toBe(opencodeDark.logo.shade);

    expect(opencodeDark.chat.join).toBe(baseChatJoin);
    expect(opencodeDark.background.base).toBe(baseBackground);
    expect(opencodeDark.accent[300]).toBe(baseAccent);
    expect(applyColorOverrides(opencodeDark, { "chat.join": "bad" })).toBe(
      opencodeDark,
    );
  });

  test("Farbpalette enthaelt alle Hue-Stufen sowie Schwarz und Weiss", () => {
    const palette = colorPalette(opencodeDark);
    for (const hue of HUE_NAMES) {
      for (const step of HUE_STEPS) {
        expect(palette).toContain(opencodeDark.hues[hue][step]);
      }
    }
    expect(palette).toContain(opencodeDark.background.base);
    expect(palette).toContain("#000000");
    expect(palette).toContain("#ffffff");
    expect(cycleColor(opencodeDark, "#000000", 1)).toBe("#ffffff");
    expect(cycleColor(opencodeDark, "#ffffff", -1)).toBe("#000000");
    expect(
      applyColorOverrides(opencodeDark, { "ui.background": "#000000" })
        .background.base,
    ).toBe("#000000");
  });
});

describe("Theme – visuelle Konsistenz", () => {
  test("UI-Komponenten enthalten keine rohen Hex-Farbwerte", () => {
    const files: string[] = [];
    const appDir = join(import.meta.dir, "..", "src", "app");
    for (const name of readdirSync(appDir)) {
      if (name.endsWith(".ts") || name.endsWith(".tsx")) {
        files.push(join(appDir, name));
      }
    }
    files.push(join(import.meta.dir, "..", "src", "index.tsx"));
    const hexPattern = /#[0-9a-fA-F]{3,8}\b/;
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(hexPattern.test(source), `Hex-Farbe in ${file}`).toBe(false);
    }
  });
});


afterEach(() => {
  setLocale("en");
});

function placeholders(template: string): string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(/\{([A-Za-z0-9_]+)\}/g)) {
    names.add(match[1]!);
  }
  return [...names].sort();
}

describe("i18n – Locales", () => {
  test("Englisch ist Standard-/Fallbacksprache und die Registry enthält alle Codes", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(FALLBACK_LOCALE).toBe("en");
    expect(getLocale()).toBe("en");
    expect(LOCALE_CODES).toEqual(["en", "de"]);
    for (const code of LOCALE_CODES) {
      expect(LOCALES[code]).toBeDefined();
    }
    expect(LOCALES.en).toBe(en);
    expect(LOCALES.de).toBe(de);
    expect(localeDisplayName("en")).toBe("English");
    expect(localeDisplayName("de")).toBe("Deutsch");
  });

  test("Deutsch deckt dieselben Schlüssel/Platzhalter ab, alle Werte nicht leer", () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
    for (const code of LOCALE_CODES) {
      for (const [key, value] of Object.entries(LOCALES[code])) {
        expect(typeof value, `${code}:${key}`).toBe("string");
        expect(value.trim().length, `${code}:${key}`).toBeGreaterThan(0);
      }
    }
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect(placeholders(de[key]), `Platzhalter in ${key}`).toEqual(
        placeholders(en[key]),
      );
    }
  });

  test("de.ts enthält keine Umlaute oder ß (ASCII-Umschreibung)", () => {
    const source = readFileSync(
      join(import.meta.dir, "..", "src", "i18n", "locales", "de.ts"),
      "utf8",
    );
    expect(/[äöüÄÖÜß]/.test(source)).toBe(false);
  });
});

describe("i18n – Sprache umschalten", () => {
  test("setLocale ignoriert unbekannte Codes; t/tKey/translate nutzen aktive bzw. gewünschte Sprache mit Fallback", () => {
    expect(isLocaleCode("en")).toBe(true);
    expect(isLocaleCode("DE")).toBe(false);
    expect(isLocaleCode("fr")).toBe(false);

    expect(setLocale("de")).toBe("de");
    expect(getLocale()).toBe("de");
    expect(t("credentials.save")).toBe(de["credentials.save"]);
    expect(setLocale("fr")).toBe("de");
    expect(getLocale()).toBe("de");
    expect(t("command.roomJoined", { room: "lobby" })).toBe(
      "Betrete Raum lobby…",
    );
    expect(tKey("connection.lost")).toBe(de["connection.lost"]);
    expect(translate("en", "credentials.save")).toBe("Save");
    expect(translate("de", "gibt.es.nicht")).toBe("gibt.es.nicht");
    expect(tKey("gibt.es.nicht")).toBe("gibt.es.nicht");

    expect(setLocale("en")).toBe("en");
    expect(t("command.roomJoined", { room: "lobby" })).toBe(
      "Joining room lobby…",
    );
    expect(tKey("gibt.es.nicht")).toBe("gibt.es.nicht");
  });
});

describe("i18n – Interpolation, Plural und Formatierung", () => {
  test("interpolate ersetzt bekannte Platzhalter, lässt Unbekanntes stehen und formatiert Listen", () => {
    expect(interpolate("Hello {name}!")).toBe("Hello {name}!");
    expect(interpolate("{a} + {b} = {a}", { a: 1, b: "zwei" })).toBe(
      "1 + zwei = 1",
    );
    expect(interpolate("Wert: {value}", { value: 0 })).toBe("Wert: 0");
    expect(interpolate("Hi {name}", { other: "x" })).toBe("Hi {name}");
    expect(interpolate("{nicks} left", { nicks: ["Alice", "Bob"] })).toBe(
      "Alice and Bob left",
    );
    expect(interpolate("{nicks}", { nicks: [] })).toBe("");
    expect(
      translate("de", "room.usersIdle", { nicks: ["Alice", "Bob"] }),
    ).toBe("Alice und Bob haben den Raum verlassen (zu lange stumm).");
  });

  test("tPlural wählt Form und formatiert count samt Parametern in der aktiven Sprache", () => {
    const forms = { one: "{count} message", other: "{count} messages" };
    expect(tPlural(1, forms)).toBe("1 message");
    expect(tPlural(0, forms)).toBe("0 messages");
    expect(tPlural(2500, forms)).toBe("2,500 messages");

    const withRoom = {
      one: "{count} user in {room}",
      other: "{count} users in {room}",
    };
    expect(tPlural(1, withRoom, { room: "lobby" })).toBe("1 user in lobby");
    expect(tPlural(3, withRoom, { room: "lobby" })).toBe("3 users in lobby");

    setLocale("de");
    const deForms = { one: "{count} Nachricht", other: "{count} Nachrichten" };
    expect(tPlural(1, deForms)).toBe("1 Nachricht");
    expect(tPlural(2500, deForms)).toBe("2.500 Nachrichten");
  });

  test("formatNumber/formatTime/formatDateTime nutzen Intl der aktiven Sprache", () => {
    const date = new Date(2024, 0, 2, 14, 5, 0);
    const normalize = (value: string) => value.replace(/\s+/g, " ");

    expect(formatNumber(1234.5)).toBe("1,234.5");
    expect(formatNumber(0.25, { style: "percent" })).toBe("25%");
    expect(formatTime(date, { hour: "2-digit", minute: "2-digit", hour12: false })).toBe(
      "14:05",
    );
    expect(normalize(formatTime(date))).toBe("02:05 PM");
    expect(normalize(formatDateTime(date))).toBe("01/02/2024, 02:05 PM");

    setLocale("de");
    expect(formatNumber(1234.5)).toBe("1.234,5");
    expect(normalize(formatTime(date))).toBe("14:05");
    expect(normalize(formatDateTime(date))).toBe("02.01.2024, 14:05");

    expect(formatTime(new Date(NaN))).toBe("");
    expect(formatDateTime(Number.NaN)).toBe("");
  });
});


function rowText(row: ReturnType<typeof buildWordmark>["rows"][number]): string {
  return row.spans.map((span) => span.text).join("");
}

describe("Wordmark", () => {
  test("baut das Pixel-Wordmark spinshell als 38×4-Halbblockraster", () => {
    const wordmark = buildWordmark();
    expect(wordmark.width).toBe(38);
    expect(wordmark.height).toBe(4);
    expect(wordmark.rows).toHaveLength(4);
    for (const row of wordmark.rows) {
      expect(Array.from(rowText(row))).toHaveLength(38);
      for (const span of row.spans) {
        expect(span.text.length).toBeGreaterThan(0);
        expect(span.text).toMatch(/^[ ▀▄█]+$/);
      }
    }
    expect(buildWordmark()).toEqual(wordmark);
  });
});

describe("Detach-Hinweis", () => {
  test("zeigt Wordmark, Session und Fortsetzen-Befehl in spinshell-Syntax", () => {
    const wordmark = buildWordmark().rows.map((row) =>
      row.spans.map((span) => span.text).join(""),
    );
    const text = detachNoticeText({
      session: {
        id: "s1",
        username: "alice",
        target: getTarget("spin-erotic"),
        status: "OK",
        attached: true,
        connectionStatus: "connected",
      },
      continueCommand: "spinshell -c",
      startCommand: "spinshell",
    });
    expect(text.split("\n").slice(0, wordmark.length)).toEqual(wordmark);
    expect(text).toContain("Session   s1 · alice@spin-erotic");
    expect(text).toContain("Continue  spinshell -c s1");
    expect(text).not.toContain("\x1b[");

    const withoutSession = detachNoticeText({
      session: null,
      continueCommand: "spinshell -c",
      startCommand: "spinshell",
    });
    expect(withoutSession).toContain("Continue  spinshell");
  });
});
