// persistente app-einstellungen pro normalisiertem nick unter profiles (trim +
// kleinschreibung; "" fuer unbekannten nick). zugangsdaten gelten global, nur nach
// ausdruecklicher zustimmung und verschluesselt (dpapi bzw. aes-256-gcm); nie klartext,
// session/secret nie persistiert. alte flache/klartext-dateien werden beim laden migriert;
// les-/schreibfehler stoeren nicht, ungueltige/fremde felder werden ignoriert.

import {
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { isLocaleCode, type LocaleCode } from "../i18n";
import { isTargetId, type TargetId } from "../spinchat/targets";
import {
  parseColorOverrides,
  type ColorOverrides,
  type ThemePreference,
} from "../theme";
import {
  createPlatformCredentialCipher,
  credentialKeyPathForSettings,
  type CredentialCipher,
} from "./credentialCipher";
import {
  DEFAULT_IMAGE_PROTOCOL,
  isChatBufferLimit,
  isImageProtocolPreference,
  isSidebarPosition,
  parsePrivacySettings,
  parseTextFormatting,
  THEME_PREFERENCES,
  type ChatBufferLimit,
  type ImageProtocolPreference,
  type PrivacySettings,
  type SidebarPosition,
  type SidebarPreference,
  type TextFormatting,
} from "./settings";
import { parseUserColors, type UserColors } from "./userColors";
import { parseTemplateOverrides, type TemplateOverrides } from "./templates";

export interface StoredCredentials {
  user: string;
  password: string;
  target: TargetId;
}

export interface PersistedSettings {
  theme?: ThemePreference;
  locale?: LocaleCode;
  sidebar?: SidebarPreference;
  sidebarPosition?: SidebarPosition;
  rejoinOnIdle?: boolean;
  highlightMentions?: boolean;
  transparentBackground?: boolean;
  autoUpdateCheck?: boolean;
  chatBufferLimit?: ChatBufferLimit;
  terminalBackground?: boolean;
  imageProtocol?: ImageProtocolPreference;
  showTimestamps?: boolean;
  showAwayBackMessages?: boolean;
  textFormatting?: Partial<TextFormatting>;
  privacy?: Partial<PrivacySettings>;
  colors?: ColorOverrides;
  userColors?: UserColors;
  templates?: TemplateOverrides;
  loggedInMs?: number;
}

export interface SettingsDocument {
  profiles: Record<string, PersistedSettings>;
  credentials?: StoredCredentials;
}

export type SettingsStore = {
  load(): SettingsDocument;
  save(settings: SettingsDocument): void;
};

export type MemorySettingsStore = SettingsStore & {
  get(): SettingsDocument;
};

export function profileKey(nick: string): string {
  return nick.trim().toLowerCase();
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return (
    typeof value === "string" &&
    (THEME_PREFERENCES as readonly string[]).includes(value)
  );
}

export function isSidebarPreference(
  value: unknown,
): value is SidebarPreference {
  return value === null || typeof value === "boolean";
}

export function parseStoredCredentials(
  value: unknown,
): StoredCredentials | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const source = value as Record<string, unknown>;
  const user = source["user"];
  const password = source["password"];
  const target = source["target"];
  if (typeof user !== "string") return null;
  const trimmedUser = user.trim();
  if (trimmedUser.length === 0) return null;
  if (typeof password !== "string" || password.length === 0) return null;
  if (typeof target !== "string" || !isTargetId(target)) return null;
  return { user: trimmedUser, password, target };
}

let defaultCipher: CredentialCipher | null = null;

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function readOwn(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

// eigenen eintrag definieren, ohne den __proto__-setter auszuloesen.
function defineRecordEntry<T>(
  target: Record<string, T>,
  key: string,
  value: T,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

type PersistedFieldParsers = {
  [K in keyof PersistedSettings]-?: (
    value: unknown,
  ) => PersistedSettings[K] | undefined;
};

const PERSISTED_FIELD_PARSERS: PersistedFieldParsers = {
  theme: (value) => (isThemePreference(value) ? value : undefined),
  locale: (value) =>
    typeof value === "string" && isLocaleCode(value) ? value : undefined,
  sidebar: (value) => (isSidebarPreference(value) ? value : undefined),
  sidebarPosition: (value) =>
    isSidebarPosition(value) ? value : undefined,
  rejoinOnIdle: (value) =>
    typeof value === "boolean" ? value : undefined,
  highlightMentions: (value) =>
    typeof value === "boolean" ? value : undefined,
  transparentBackground: (value) =>
    typeof value === "boolean" ? value : undefined,
  autoUpdateCheck: (value) =>
    typeof value === "boolean" ? value : undefined,
  chatBufferLimit: (value) =>
    isChatBufferLimit(value) ? value : undefined,
  terminalBackground: (value) =>
    typeof value === "boolean" ? value : undefined,
  imageProtocol: (value) =>
    isImageProtocolPreference(value) ? value : undefined,
  showTimestamps: (value) =>
    typeof value === "boolean" ? value : undefined,
  showAwayBackMessages: (value) =>
    typeof value === "boolean" ? value : undefined,
  textFormatting: (value) => {
    const parsed = parseTextFormatting(value);
    return Object.keys(parsed).length > 0 ? parsed : undefined;
  },
  privacy: (value) => {
    const parsed = parsePrivacySettings(value);
    return Object.keys(parsed).length > 0 ? parsed : undefined;
  },
  colors: (value) => {
    const parsed = parseColorOverrides(value);
    return Object.keys(parsed).length > 0 ? parsed : undefined;
  },
  userColors: (value) => {
    const parsed = parseUserColors(value);
    return Object.keys(parsed).length > 0 ? parsed : undefined;
  },
  templates: (value) => {
    const parsed = parseTemplateOverrides(value);
    return Object.keys(parsed).length > 0 ? parsed : undefined;
  },
  loggedInMs: (value) => {
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0
    ) {
      return undefined;
    }
    const normalized = Math.min(
      Math.floor(value),
      Number.MAX_SAFE_INTEGER,
    );
    return normalized > 0 ? normalized : undefined;
  },
};

const PERSISTED_FIELD_KEYS = Object.keys(
  PERSISTED_FIELD_PARSERS,
) as (keyof PersistedSettings)[];

function getDefaultCredentialCipher(): CredentialCipher {
  if (!defaultCipher) {
    defaultCipher = createPlatformCredentialCipher(
      join(defaultConfigDir(), "credentials.key"),
    );
  }
  return defaultCipher;
}

function parseCredentialsField(
  value: unknown,
  cipher: CredentialCipher,
): StoredCredentials | null {
  if (typeof value === "string") {
    const plaintext = cipher.decrypt(value);
    if (plaintext === null) return null;
    try {
      return parseStoredCredentials(JSON.parse(plaintext));
    } catch {
      return null;
    }
  }
  return parseStoredCredentials(value);
}

export function parseSettings(raw: unknown): PersistedSettings {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  const source = raw as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of PERSISTED_FIELD_KEYS) {
    if (!hasOwn(source, key)) continue;
    const parsed = PERSISTED_FIELD_PARSERS[key](source[key]);
    if (parsed !== undefined) result[key] = parsed;
  }
  return result as PersistedSettings;
}

export function parseSettingsDocument(
  raw: unknown,
  cipher: CredentialCipher = getDefaultCredentialCipher(),
): SettingsDocument {
  const document: SettingsDocument = { profiles: {} };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return document;
  }
  const source = raw as Record<string, unknown>;
  const credentials = parseCredentialsField(readOwn(source, "credentials"), cipher);
  const profilesRaw = readOwn(source, "profiles");
  if (
    typeof profilesRaw === "object" &&
    profilesRaw !== null &&
    !Array.isArray(profilesRaw)
  ) {
    for (const [rawKey, rawProfile] of Object.entries(
      profilesRaw as Record<string, unknown>,
    )) {
      const key = profileKey(rawKey);
      if (key.length === 0 && rawKey.length > 0) continue;
      const settings = parseSettings(rawProfile);
      if (Object.keys(settings).length === 0) continue;
      defineRecordEntry(document.profiles, key, settings);
    }
  } else {
    const settings = parseSettings(source);
    const key = credentials ? profileKey(credentials.user) : "";
    if (Object.keys(settings).length > 0) {
      defineRecordEntry(document.profiles, key, settings);
    }
  }
  if (credentials) document.credentials = credentials;
  return document;
}

export function parseSettingsJson(
  text: string,
  cipher: CredentialCipher = getDefaultCredentialCipher(),
): SettingsDocument {
  try {
    return parseSettingsDocument(JSON.parse(text), cipher);
  } catch {
    return { profiles: {} };
  }
}

interface SerializedSettingsDocument {
  profiles: Record<string, PersistedSettings>;
  credentials?: string;
}

function serializeProfile(settings: PersistedSettings): PersistedSettings {
  const payload: Record<string, unknown> = {};
  for (const key of PERSISTED_FIELD_KEYS) {
    if (!hasOwn(settings as unknown as Record<string, unknown>, key)) continue;
    const parsed = PERSISTED_FIELD_PARSERS[key](settings[key]);
    if (parsed === undefined) continue;
    if (key === "imageProtocol" && parsed === DEFAULT_IMAGE_PROTOCOL) continue;
    payload[key] = parsed;
  }
  return payload as PersistedSettings;
}

export function serializeSettings(
  settings: SettingsDocument,
  cipher: CredentialCipher = getDefaultCredentialCipher(),
): string {
  const profiles: Record<string, PersistedSettings> = {};
  for (const [rawKey, rawProfile] of Object.entries(settings.profiles ?? {})) {
    const key = profileKey(rawKey);
    if (key.length === 0 && rawKey.length > 0) continue;
    const serialized = serializeProfile(parseSettings(rawProfile));
    if (Object.keys(serialized).length > 0) {
      defineRecordEntry(profiles, key, serialized);
    }
  }
  const payload: SerializedSettingsDocument = { profiles };
  const credentials = parseStoredCredentials(settings.credentials);
  if (credentials) {
    const encrypted = cipher.encrypt(JSON.stringify(credentials));
    // niemals klartext schreiben: scheitert die verschluesselung, bleibt das feld weg;
    // die uebrigen einstellungen werden trotzdem gespeichert.
    if (encrypted !== null && encrypted.length > 0) {
      payload.credentials = encrypted;
    }
  }
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export interface SettingsPathContext {
  env?: Record<string, string | undefined>;
  platform?: NodeJS.Platform;
  home?: string;
}

export function defaultConfigDir(context: SettingsPathContext = {}): string {
  const env = context.env ?? process.env;
  const platform = context.platform ?? process.platform;
  const home = context.home ?? homedir();

  const dirOverride = env["SPINSHELL_CONFIG_DIR"]?.trim();
  if (dirOverride && dirOverride.length > 0) {
    return dirOverride;
  }

  if (platform === "win32") {
    const appData = env["APPDATA"]?.trim();
    const base =
      appData && appData.length > 0
        ? appData
        : join(home, "AppData", "Roaming");
    return join(base, "spinshell");
  }

  const xdg = env["XDG_CONFIG_HOME"]?.trim();
  const base = xdg && xdg.length > 0 ? xdg : join(home, ".config");
  return join(base, "spinshell");
}

export function defaultSettingsPath(
  context: SettingsPathContext = {},
): string {
  return join(defaultConfigDir(context), "settings.json");
}

export interface FileSettingsStoreOptions {
  cipher?: CredentialCipher;
}

let tempCounter = 0;

function writeSettingsFile(
  path: string,
  settings: SettingsDocument,
  cipher: CredentialCipher,
): void {
  mkdirSync(dirname(path), { recursive: true });
  tempCounter += 1;
  const tmpPath = `${path}.${process.pid}.${tempCounter}.tmp`;
  try {
    writeFileSync(tmpPath, serializeSettings(settings, cipher), {
      encoding: "utf8",
      mode: 0o600,
    });
    renameSync(tmpPath, path);
  } catch (error) {
    try {
      unlinkSync(tmpPath);
    } catch {
    }
    throw error;
  }
}

const LEGACY_SETTING_KEYS: readonly string[] = [
  ...PERSISTED_FIELD_KEYS,
  "credentials",
];

function hasProfilesObject(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return false;
  }
  const profiles = readOwn(raw as Record<string, unknown>, "profiles");
  return (
    typeof profiles === "object" && profiles !== null && !Array.isArray(profiles)
  );
}

function hasLegacyFlatFormat(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return false;
  }
  if (hasProfilesObject(raw)) return false;
  const source = raw as Record<string, unknown>;
  return LEGACY_SETTING_KEYS.some((key) => hasOwn(source, key));
}

function hasPlaintextCredentialsObject(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return false;
  }
  const credentials = readOwn(
    raw as Record<string, unknown>,
    "credentials",
  );
  return (
    typeof credentials === "object" &&
    credentials !== null &&
    !Array.isArray(credentials)
  );
}

export function createFileSettingsStore(
  path: string = defaultSettingsPath(),
  options: FileSettingsStoreOptions = {},
): SettingsStore {
  const cipher =
    options.cipher ??
    createPlatformCredentialCipher(credentialKeyPathForSettings(path));
  return {
    load(): SettingsDocument {
      let text: string;
      try {
        text = readFileSync(path, "utf8");
      } catch {
        return { profiles: {} };
      }
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return { profiles: {} };
      }
      const settings = parseSettingsDocument(raw, cipher);
      const migratedLegacy =
        hasLegacyFlatFormat(raw) &&
        (Object.keys(settings.profiles).length > 0 ||
          settings.credentials !== undefined);
      if (migratedLegacy || hasPlaintextCredentialsObject(raw)) {
        try {
          writeSettingsFile(path, settings, cipher);
        } catch {
        }
      }
      return settings;
    },
    save(settings: SettingsDocument): void {
      try {
        writeSettingsFile(path, settings, cipher);
      } catch {
      }
    },
  };
}

function copyPersistedSettings(settings: PersistedSettings): PersistedSettings {
  const copy: PersistedSettings = { ...settings };
  if (settings.textFormatting !== undefined) {
    copy.textFormatting = { ...settings.textFormatting };
  }
  if (settings.privacy !== undefined) {
    copy.privacy = { ...settings.privacy };
  }
  if (settings.colors !== undefined) copy.colors = { ...settings.colors };
  if (settings.userColors !== undefined) {
    copy.userColors = { ...settings.userColors };
  }
  if (settings.templates !== undefined) {
    copy.templates = { ...settings.templates };
  }
  return copy;
}

function copySettingsDocument(document: SettingsDocument): SettingsDocument {
  const copy: SettingsDocument = { profiles: {} };
  for (const [key, profile] of Object.entries(document.profiles)) {
    defineRecordEntry(copy.profiles, key, copyPersistedSettings(profile));
  }
  if (document.credentials !== undefined) {
    copy.credentials = { ...document.credentials };
  }
  return copy;
}

export function createMemorySettingsStore(
  initial: SettingsDocument = { profiles: {} },
): MemorySettingsStore {
  let stored: SettingsDocument = parseSettingsDocument(initial);
  return {
    load(): SettingsDocument {
      return copySettingsDocument(stored);
    },
    save(settings: SettingsDocument): void {
      stored = parseSettingsDocument(settings);
    },
    get(): SettingsDocument {
      return copySettingsDocument(stored);
    },
  };
}
