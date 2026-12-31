
import { afterEach, describe, expect, test } from "bun:test";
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
  THEME_IDS,
  detectSystemVariant,
  getTheme,
  getThemeByVariant,
  isThemeId,
  opencodeDark,
  opencodeLight,
  resolveTheme,
} from "../src/theme";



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
