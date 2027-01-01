
import { createSignal } from "solid-js";
import { en, type Locale, type TranslationKey } from "./locales/en";
import { de } from "./locales/de";

export type { Locale, TranslationKey };
export { en, de };

export const LOCALE_CODES = ["en", "de"] as const;
export type LocaleCode = (typeof LOCALE_CODES)[number];
export const DEFAULT_LOCALE: LocaleCode = "en";
export const FALLBACK_LOCALE: LocaleCode = "en";

export const LOCALES: Readonly<Record<LocaleCode, Locale>> = {
  en,
  de,
};

export function isLocaleCode(value: string): value is LocaleCode {
  return (LOCALE_CODES as readonly string[]).includes(value);
}

const [activeLocale, setActiveLocale] = createSignal<LocaleCode>(DEFAULT_LOCALE);

export function getLocale(): LocaleCode {
  return activeLocale();
}

export function setLocale(code: string): LocaleCode {
  if (isLocaleCode(code)) {
    setActiveLocale(code);
    return code;
  }
  return activeLocale();
}

export type TranslationParam = string | number | readonly string[];
export type TranslationParams = Record<string, TranslationParam>;

function lookup(code: LocaleCode, key: string): string | undefined {
  const table: Record<string, string> = LOCALES[code];
  return table[key];
}

const listFormatCache = new Map<string, Intl.ListFormat>();
const pluralRulesCache = new Map<string, Intl.PluralRules>();
const numberFormatCache = new Map<string, Intl.NumberFormat>();
const dateTimeFormatCache = new Map<string, Intl.DateTimeFormat>();
const formattedTimeCache = new Map<string, string>();
const FORMATTED_TIME_CACHE_LIMIT = 512;

function optionsKey(options: Intl.DateTimeFormatOptions | undefined): string {
  return options ? JSON.stringify(options) : "";
}

export interface ListPart {
  type: "element" | "literal";
  value: string;
}

function getListFormat(locale: LocaleCode): Intl.ListFormat | null {
  try {
    const key = `${locale}|long|conjunction`;
    let formatter = listFormatCache.get(key);
    if (!formatter) {
      formatter = new Intl.ListFormat(locale, {
        style: "long",
        type: "conjunction",
      });
      listFormatCache.set(key, formatter);
    }
    return formatter;
  } catch {
    return null;
  }
}

export function formatList(
  items: readonly string[],
  locale: LocaleCode = activeLocale(),
): string {
  try {
    const formatter = getListFormat(locale);
    if (formatter) return formatter.format(items);
  } catch {
  }
  return items.join(", ");
}

export function formatListParts(
  items: readonly string[],
  locale: LocaleCode = activeLocale(),
): ListPart[] {
  if (items.length === 0) return [];
  try {
    const formatter = getListFormat(locale);
    if (formatter) {
      return formatter.formatToParts(items).map((part) => ({
        type: part.type === "element" ? "element" : "literal",
        value: part.value,
      }));
    }
  } catch {
  }
  const parts: ListPart[] = [];
  items.forEach((item, index) => {
    if (index > 0) parts.push({ type: "literal", value: ", " });
    parts.push({ type: "element", value: item });
  });
  return parts;
}

export function interpolate(
  template: string,
  params?: TranslationParams,
  locale: LocaleCode = activeLocale(),
): string {
  if (!params) return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) return match;
    const value = params[name];
    if (value === undefined) return match;
    if (Array.isArray(value)) return formatList(value, locale);
    return String(value);
  });
}

export function translate(
  code: LocaleCode,
  key: string,
  params?: TranslationParams,
): string {
  const template =
    lookup(code, key) ?? lookup(FALLBACK_LOCALE, key) ?? key;
  return interpolate(template, params, code);
}

export function t(key: TranslationKey, params?: TranslationParams): string {
  return translate(activeLocale(), key, params);
}

export function tKey(key: string, params?: TranslationParams): string {
  return translate(activeLocale(), key, params);
}

export interface PluralForms {
  one: string;
  other: string;
}

export function tPlural(
  count: number,
  forms: PluralForms,
  params?: TranslationParams,
): string {
  const locale = activeLocale();
  let rule: Intl.LDMLPluralRule;
  try {
    let rules = pluralRulesCache.get(locale);
    if (!rules) {
      rules = new Intl.PluralRules(locale);
      pluralRulesCache.set(locale, rules);
    }
    rule = rules.select(count);
  } catch {
    rule = count === 1 ? "one" : "other";
  }
  const template = rule === "one" ? forms.one : forms.other;
  return interpolate(
    template,
    {
      count: formatNumber(count, undefined, locale),
      ...params,
    },
    locale,
  );
}

type DateInput = number | Date;

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  locale: LocaleCode = activeLocale(),
): string {
  const key = `${locale}|${optionsKey(options)}`;
  let formatter = numberFormatCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberFormatCache.set(key, formatter);
  }
  return formatter.format(value);
}

function cachedDateTimeFormat(
  locale: LocaleCode,
  defaults: Intl.DateTimeFormatOptions,
  options?: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const resolved = { ...defaults, ...options };
  const key = `${locale}|${optionsKey(resolved)}`;
  let formatter = dateTimeFormatCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, resolved);
    dateTimeFormatCache.set(key, formatter);
  }
  return formatter;
}

export function formatTime(
  value: DateInput,
  options?: Intl.DateTimeFormatOptions,
): string {
  const locale = activeLocale();
  const date = toDate(value);
  const timestamp = date.getTime();
  if (Number.isNaN(timestamp)) return "";
  if (options === undefined) {
    const key = `${locale}|${Math.floor(timestamp / 60_000)}`;
    const cached = formattedTimeCache.get(key);
    if (cached !== undefined) return cached;
    const formatted = cachedDateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
    if (formattedTimeCache.size >= FORMATTED_TIME_CACHE_LIMIT) {
      const oldest = formattedTimeCache.keys().next().value;
      if (oldest !== undefined) formattedTimeCache.delete(oldest);
    }
    formattedTimeCache.set(key, formatted);
    return formatted;
  }
  return cachedDateTimeFormat(
    locale,
    { hour: "2-digit", minute: "2-digit" },
    options,
  ).format(date);
}

export function formatDateTime(
  value: DateInput,
  options?: Intl.DateTimeFormatOptions,
): string {
  const locale = activeLocale();
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "";
  return cachedDateTimeFormat(
    locale,
    {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    },
    options,
  ).format(date);
}

export function localeDisplayName(code: LocaleCode): string {
  const key = `lang.${code}` satisfies TranslationKey;
  return `lang.${code}` in LOCALES[code] ? LOCALES[code][key] : code;
}
