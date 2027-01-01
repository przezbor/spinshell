// vorlagen fuer nickname-, chat- und ereignis-ausgaben. platzhalter werden in
// einem einzigen durchlauf ersetzt; eingesetzte werte werden nie erneut als
// vorlage geparst. unterstuetzt ${name} und {name}.

import {
  formatList,
  formatListParts,
  getLocale,
  tKey,
  translate,
  type LocaleCode,
  type TranslationKey,
} from "../i18n";
import type { Feedback } from "./types";

const CHAT_TEMPLATE_IDS = [
  "chat.message",
  "chat.emote",
  "chat.notice",
] as const;

const ROOM_TEMPLATE_IDS = [
  "room.userJoined",
  "room.userAway",
  "room.userBack",
  "room.joinError.D",
  "room.joinError.F",
  "room.joinError.G",
  "room.joinError.H",
  "room.joinError.I",
  "room.joinError.J",
  "room.joinError.K",
  "room.joinError.N",
  "room.joinError.O",
  "room.joinError.P",
  "room.joinError.S",
  "room.joinError.T",
  "room.joinError.U",
  "room.selfLeft",
  "room.selfLogout",
  "room.kicked",
  "room.kickedBy",
  "room.serverKicked",
  "room.selfIdle",
  "room.selfLeftGeneric",
  "room.userLeft",
  "room.userLogout",
  "room.userKicked",
  "room.userKickedBy",
  "room.userServerKicked",
  "room.userIdle",
  "room.usersIdle",
  "room.userRemovedBy",
  "room.rights.op",
  "room.rights.opSystem",
  "room.rights.deop",
  "room.rights.deopSystem",
  "room.rights.mute",
  "room.rights.muteSystem",
  "room.rights.demute",
  "room.rights.demuteSystem",
  "room.rights.deban",
  "room.rights.debanSystem",
  "room.status.nospam",
  "room.status.notempops",
  "room.warned.self",
  "room.warned.selfReason",
  "room.warned.other",
] as const;

const DIALOG_TEMPLATE_IDS = [
  "dialog.newIncoming",
  "dialog.blocked.toomany",
  "dialog.blocked.contact",
  "dialog.blocked.general",
  "dialog.state.online",
  "dialog.state.offline",
  "dialog.state.reconnect",
  "dialog.away.off",
  "dialog.away.on",
  "dialog.away.onWithText",
  "dialog.status.nospam",
] as const;

const CONNECTION_TEMPLATE_IDS = [
  "connection.lost",
  "connection.restored",
] as const;

export const NOW_PLAYING_TEMPLATE_IDS = [
  "command.np.playing",
  "command.np.playingNoArtist",
  "command.np.paused",
  "command.np.pausedNoArtist",
  "command.np.nothingPlaying",
] as const;

export const TEMPLATE_IDS = [
  "nickname",
  ...CHAT_TEMPLATE_IDS,
  ...ROOM_TEMPLATE_IDS,
  ...DIALOG_TEMPLATE_IDS,
  ...CONNECTION_TEMPLATE_IDS,
  ...NOW_PLAYING_TEMPLATE_IDS,
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export type TemplateGroup =
  | "general"
  | "chat"
  | "room"
  | "dialog"
  | "connection"
  | "nowPlaying";

export const TEMPLATE_GROUPS: readonly {
  id: TemplateGroup;
  labelKey: TranslationKey;
}[] = [
  { id: "general", labelKey: "settings.templates.group.general" },
  { id: "chat", labelKey: "settings.templates.group.chat" },
  { id: "room", labelKey: "settings.templates.group.room" },
  { id: "dialog", labelKey: "settings.templates.group.dialog" },
  { id: "connection", labelKey: "settings.templates.group.connection" },
  { id: "nowPlaying", labelKey: "settings.templates.group.nowPlaying" },
];

export interface TemplateDefinition {
  id: TemplateId;
  group: TemplateGroup;
  labelKey: TranslationKey;
}

function groupOf(id: TemplateId): TemplateGroup {
  if (id === "nickname") return "general";
  if (id.startsWith("chat.")) return "chat";
  if (id.startsWith("room.")) return "room";
  if (id.startsWith("dialog.")) return "dialog";
  if (id.startsWith("connection.")) return "connection";
  return "nowPlaying";
}

export const TEMPLATE_DEFINITIONS: readonly TemplateDefinition[] =
  TEMPLATE_IDS.map((id) => ({
    id,
    group: groupOf(id),
    labelKey: `settings.templates.row.${id}` as TranslationKey,
  }));

const TEMPLATE_ID_SET: ReadonlySet<string> = new Set(TEMPLATE_IDS);

export function isTemplateId(value: string): value is TemplateId {
  return TEMPLATE_ID_SET.has(value);
}

export type TemplateOverrides = Partial<Record<TemplateId, string>>;

export function parseTemplateOverrides(value: unknown): TemplateOverrides {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const result: TemplateOverrides = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!isTemplateId(key)) continue;
    if (typeof raw !== "string" || raw.trim().length === 0) continue;
    result[key] = raw;
  }
  return result;
}

export function updateTemplateOverride(
  overrides: TemplateOverrides | undefined,
  id: TemplateId,
  template: string,
): TemplateOverrides {
  const next: TemplateOverrides = { ...(overrides ?? {}) };
  if (template.trim().length === 0) {
    delete next[id];
    return next;
  }
  next[id] = template;
  return next;
}

const SYSTEM_TEMPLATE_IDS: ReadonlySet<TemplateId> = new Set<TemplateId>([
  "room.userJoined",
  "room.userAway",
  "room.userBack",
  "room.selfLeft",
  "room.selfLogout",
  "room.selfIdle",
  "room.userLeft",
  "room.userLogout",
  "room.userKicked",
  "room.userKickedBy",
  "room.userServerKicked",
  "room.userIdle",
  "room.usersIdle",
  "room.userRemovedBy",
  "room.rights.op",
  "room.rights.opSystem",
  "room.rights.deop",
  "room.rights.deopSystem",
  "room.rights.mute",
  "room.rights.muteSystem",
  "room.rights.demute",
  "room.rights.demuteSystem",
  "room.rights.deban",
  "room.rights.debanSystem",
  "room.status.nospam",
  "room.status.notempops",
  "room.warned.self",
  "room.warned.selfReason",
  "room.warned.other",
  "dialog.state.online",
  "dialog.state.offline",
  "dialog.state.reconnect",
  "dialog.away.off",
  "dialog.away.on",
  "dialog.away.onWithText",
  "dialog.status.nospam",
  "connection.lost",
  "connection.restored",
]);

const NOTICE_TEMPLATE_IDS: ReadonlySet<TemplateId> = new Set<TemplateId>([
  "dialog.newIncoming",
]);

const PLACEHOLDER_PATTERN = /\$\{([A-Za-z0-9_]+)\}|\{([A-Za-z0-9_]+)\}/g;
const NICK_VARIABLES: ReadonlySet<string> = new Set([
  "nick",
  "user",
  "op",
  "by",
  "nicks",
]);

function normalizePlaceholders(text: string): string {
  return text.replace(PLACEHOLDER_PATTERN, (_match, dollar?: string, plain?: string) => {
    const name = dollar ?? plain ?? "";
    return "$" + "{" + name + "}";
  });
}

export function defaultTemplate(
  id: TemplateId,
  locale: LocaleCode = getLocale(),
): string {
  switch (id) {
    case "nickname":
      return "<${user}>";
    case "chat.message":
      return "${text}";
    case "chat.emote":
      return "* ${text}";
    case "chat.notice":
      return translate(locale, "transcript.noticePrefix") + " ${text}";
  }
  const localized = normalizePlaceholders(translate(locale, id));
  if (NOTICE_TEMPLATE_IDS.has(id)) {
    return translate(locale, "transcript.noticePrefix") + " " + localized;
  }
  if (SYSTEM_TEMPLATE_IDS.has(id)) return "[" + localized + "]";
  return localized;
}

export function resolveTemplate(
  id: TemplateId,
  overrides: TemplateOverrides | undefined,
  locale: LocaleCode = getLocale(),
): string {
  const custom = overrides?.[id];
  if (typeof custom === "string" && custom.trim().length > 0) return custom;
  return defaultTemplate(id, locale);
}

export function resolveNicknameTemplate(
  overrides: TemplateOverrides | undefined,
  locale: LocaleCode = getLocale(),
): string {
  return resolveTemplate("nickname", overrides, locale);
}

export type TemplateToken =
  | { kind: "text"; text: string }
  | { kind: "variable"; name: string; raw: string };

export function tokenizeTemplate(template: string): TemplateToken[] {
  const tokens: TemplateToken[] = [];
  const pattern = new RegExp(PLACEHOLDER_PATTERN.source, "g");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(template)) !== null) {
    if (match.index > last) {
      tokens.push({ kind: "text", text: template.slice(last, match.index) });
    }
    const name = match[1] ?? match[2] ?? "";
    tokens.push({ kind: "variable", name, raw: match[0] });
    last = match.index + match[0].length;
  }
  if (last < template.length) {
    tokens.push({ kind: "text", text: template.slice(last) });
  }
  return tokens;
}

export type TemplateSegmentKind =
  | "literal"
  | "value"
  | "bracket"
  | "nick"
  | "nickWrapper";

export interface TemplateSegment {
  text: string;
  kind: TemplateSegmentKind;
  nick?: string;
}

export function segmentsToText(segments: readonly TemplateSegment[]): string {
  let result = "";
  for (const segment of segments) result += segment.text;
  return result;
}

function pushLiteral(segments: TemplateSegment[], text: string): void {
  if (text.length === 0) return;
  let buffer = "";
  const flush = () => {
    if (buffer.length > 0) {
      segments.push({ text: buffer, kind: "literal" });
      buffer = "";
    }
  };
  for (const char of text) {
    if (char === "[" || char === "]") {
      flush();
      segments.push({ text: char, kind: "bracket" });
    } else {
      buffer += char;
    }
  }
  flush();
}

function renderNicknameSegmentsInternal(
  nick: string,
  nicknameTemplate: string,
): TemplateSegment[] {
  const segments: TemplateSegment[] = [];
  for (const token of tokenizeTemplate(nicknameTemplate)) {
    if (token.kind === "text") {
      if (token.text.length > 0) {
        segments.push({
          text: token.text,
          kind: "nickWrapper",
          nick,
        });
      }
    } else if (token.name === "user" || token.name === "nick") {
      segments.push({ text: nick, kind: "nick", nick });
    } else {
      segments.push({ text: token.raw, kind: "literal" });
    }
  }
  return segments;
}

export function renderNicknameSegments(
  nick: string,
  nicknameTemplate: string,
): TemplateSegment[] {
  return renderNicknameSegmentsInternal(nick, nicknameTemplate);
}

export function applyNicknameTemplate(
  nick: string,
  nicknameTemplate: string,
  locale: LocaleCode = getLocale(),
): string {
  void locale;
  return segmentsToText(renderNicknameSegmentsInternal(nick, nicknameTemplate));
}

export type TemplateParam = string | number | readonly string[];
export type TemplateParams = Record<string, TemplateParam>;

function resolveParam(
  params: TemplateParams,
  name: string,
): TemplateParam | undefined {
  if (Object.prototype.hasOwnProperty.call(params, name)) {
    const value = params[name];
    if (value !== undefined) return value;
  }
  if (name === "user" && Object.prototype.hasOwnProperty.call(params, "nick")) {
    return params["nick"];
  }
  if (name === "nick" && Object.prototype.hasOwnProperty.call(params, "user")) {
    return params["user"];
  }
  return undefined;
}

function pushNickValue(
  segments: TemplateSegment[],
  value: TemplateParam,
  nicknameTemplate: string,
  locale: LocaleCode,
): void {
  if (Array.isArray(value)) {
    const items = value as readonly string[];
    if (items.length === 0) return;
    const rendered = items.map((item) =>
      item.length === 0 || item === "-"
        ? [{ text: item, kind: "value" as const }]
        : renderNicknameSegmentsInternal(item, nicknameTemplate),
    );
    const parts = formatListParts(
      rendered.map((item) => segmentsToText(item)),
      locale,
    );
    let elementIndex = 0;
    for (const part of parts) {
      if (part.type === "element") {
        const itemSegments = rendered[elementIndex];
        elementIndex += 1;
        if (itemSegments) segments.push(...itemSegments);
      } else if (part.value.length > 0) {
        segments.push({ text: part.value, kind: "value" });
      }
    }
    return;
  }
  const text = String(value);
  if (text.length === 0 || text === "-") {
    segments.push({ text, kind: "value" });
    return;
  }
  segments.push(...renderNicknameSegmentsInternal(text, nicknameTemplate));
}

export interface TemplateRenderOptions {
  nicknameTemplate: string;
  locale?: LocaleCode;
}

export function renderTemplateSegments(
  template: string,
  params: TemplateParams | undefined,
  options: TemplateRenderOptions,
): TemplateSegment[] {
  const locale = options.locale ?? getLocale();
  const source = params ?? {};
  const segments: TemplateSegment[] = [];
  for (const token of tokenizeTemplate(template)) {
    if (token.kind === "text") {
      pushLiteral(segments, token.text);
      continue;
    }
    const value = resolveParam(source, token.name);
    if (value === undefined) {
      pushLiteral(segments, token.raw);
      continue;
    }
    if (NICK_VARIABLES.has(token.name)) {
      pushNickValue(segments, value, options.nicknameTemplate, locale);
      continue;
    }
    if (Array.isArray(value)) {
      const joined = formatList(value.map(String), locale);
      segments.push({ text: joined, kind: "value" });
    } else {
      segments.push({ text: String(value), kind: "value" });
    }
  }
  return segments;
}

export type EntryTemplateType =
  | "message"
  | "emote"
  | "system"
  | "notice"
  | "error";

export interface EntryTemplateSource {
  type: EntryTemplateType;
  key?: string;
  text?: string;
  nick?: string;
  params?: TemplateParams;
}

export interface ResolvedEntryTemplate {
  id: TemplateId | null;
  segments: TemplateSegment[];
  text: string;
}

export function resolveEntryTemplate(
  source: EntryTemplateSource,
  overrides: TemplateOverrides | undefined,
  locale: LocaleCode = getLocale(),
): ResolvedEntryTemplate {
  const nicknameTemplate = resolveNicknameTemplate(overrides, locale);
  const finish = (
    segments: TemplateSegment[],
    id: TemplateId | null = null,
  ): ResolvedEntryTemplate => ({
    id,
    segments,
    text: segmentsToText(segments),
  });
  switch (source.type) {
    case "message":
    case "emote": {
      const id: TemplateId =
        source.type === "message" ? "chat.message" : "chat.emote";
      const template = resolveTemplate(id, overrides, locale);
      const params: TemplateParams = { text: source.text ?? "" };
      if (source.nick !== undefined) {
        params["nick"] = source.nick;
        params["user"] = source.nick;
      }
      return finish(
        renderTemplateSegments(template, params, {
          nicknameTemplate,
          locale,
        }),
        id,
      );
    }
    case "system": {
      if (source.key) {
        if (isTemplateId(source.key)) {
          const template = resolveTemplate(source.key, overrides, locale);
          return finish(
            renderTemplateSegments(template, source.params, {
              nicknameTemplate,
              locale,
            }),
            source.key,
          );
        }
        const localized = translate(locale, source.key);
        const inner = renderTemplateSegments(localized, source.params, {
          nicknameTemplate,
          locale,
        });
        return finish([
          { text: "[", kind: "bracket" },
          ...inner,
          { text: "]", kind: "bracket" },
        ]);
      }
      const inner = renderTemplateSegments(
        "${text}",
        { text: source.text ?? "" },
        { nicknameTemplate, locale },
      );
      return finish([
        { text: "[", kind: "bracket" },
        ...inner,
        { text: "]", kind: "bracket" },
      ]);
    }
    case "notice": {
      if (source.key) {
        if (isTemplateId(source.key)) {
          const template = resolveTemplate(source.key, overrides, locale);
          return finish(
            renderTemplateSegments(template, source.params, {
              nicknameTemplate,
              locale,
            }),
            source.key,
          );
        }
        const prefix = translate(locale, "transcript.noticePrefix");
        const localized = translate(locale, source.key);
        const inner = renderTemplateSegments(localized, source.params, {
          nicknameTemplate,
          locale,
        });
        return finish([
          { text: prefix + " ", kind: "literal" },
          ...inner,
        ]);
      }
      const template = resolveTemplate("chat.notice", overrides, locale);
      return finish(
        renderTemplateSegments(
          template,
          { text: source.text ?? "" },
          { nicknameTemplate, locale },
        ),
        "chat.notice",
      );
    }
    case "error": {
      if (source.key) {
        if (isTemplateId(source.key)) {
          const template = resolveTemplate(source.key, overrides, locale);
          return finish(
            renderTemplateSegments(template, source.params, {
              nicknameTemplate,
              locale,
            }),
            source.key,
          );
        }
        const localized = translate(locale, source.key);
        return finish(
          renderTemplateSegments(localized, source.params, {
            nicknameTemplate,
            locale,
          }),
        );
      }
      return finish(
        renderTemplateSegments(
          "${text}",
          { text: source.text ?? "" },
          { nicknameTemplate, locale },
        ),
      );
    }
  }
}

export function formatTemplateById(
  id: TemplateId,
  params: TemplateParams | undefined,
  overrides: TemplateOverrides | undefined,
  locale: LocaleCode = getLocale(),
): string {
  const template = resolveTemplate(id, overrides, locale);
  const nicknameTemplate = resolveNicknameTemplate(overrides, locale);
  return segmentsToText(
    renderTemplateSegments(template, params, {
      nicknameTemplate,
      locale,
    }),
  );
}

const NOW_PLAYING_TEMPLATE_ID_SET: ReadonlySet<string> = new Set(
  NOW_PLAYING_TEMPLATE_IDS,
);

export function formatFeedbackText(
  feedback: Pick<Feedback, "key" | "params">,
  overrides?: TemplateOverrides,
): string {
  const key = feedback.key;
  if (isTemplateId(key) && NOW_PLAYING_TEMPLATE_ID_SET.has(key)) {
    return formatTemplateById(key, feedback.params, overrides);
  }
  return tKey(key, feedback.params);
}

const TEMPLATE_BASE_VARIABLES: Partial<Record<TemplateId, readonly string[]>> =
  {
    nickname: ["user"],
    "chat.message": ["text", "nick", "user"],
    "chat.emote": ["text", "nick", "user"],
    "chat.notice": ["text"],
    "room.userJoined": ["room", "nick", "user"],
    "room.userAway": ["room", "nick", "user"],
    "room.userBack": ["room", "nick", "user"],
    "room.kickedBy": ["room", "by"],
    "room.selfLeftGeneric": ["room", "code"],
    "room.userLeft": ["room", "nick", "user"],
    "room.userLogout": ["room", "nick", "user"],
    "room.userKicked": ["room", "nick", "user"],
    "room.userKickedBy": ["room", "nick", "user", "by"],
    "room.userServerKicked": ["room", "nick", "user"],
    "room.userIdle": ["room", "nick", "user"],
    "room.usersIdle": ["room", "nicks"],
    "room.userRemovedBy": ["room", "nick", "user", "by"],
    "room.rights.op": ["room", "nick", "user", "by"],
    "room.rights.opSystem": ["room", "nick", "user"],
    "room.rights.deop": ["room", "nick", "user", "by"],
    "room.rights.deopSystem": ["room", "nick", "user"],
    "room.rights.mute": ["room", "nick", "user", "by"],
    "room.rights.muteSystem": ["room", "nick", "user"],
    "room.rights.demute": ["room", "nick", "user", "by"],
    "room.rights.demuteSystem": ["room", "nick", "user"],
    "room.rights.deban": ["room", "nick", "user", "by"],
    "room.rights.debanSystem": ["room", "nick", "user"],
    "room.warned.self": ["room", "op"],
    "room.warned.selfReason": ["room", "op", "text"],
    "room.warned.other": ["room", "op", "user", "nick"],
    "dialog.newIncoming": ["nick", "user"],
    "dialog.blocked.toomany": ["nick", "user"],
    "dialog.blocked.contact": ["nick", "user"],
    "dialog.blocked.general": ["nick", "user"],
    "dialog.state.online": ["nick", "user"],
    "dialog.state.offline": ["nick", "user"],
    "dialog.state.reconnect": ["nick", "user"],
    "dialog.away.off": ["nick", "user"],
    "dialog.away.on": ["nick", "user"],
    "dialog.away.onWithText": ["nick", "user", "text"],
    "command.np.playing": ["title", "artist"],
    "command.np.playingNoArtist": ["title"],
    "command.np.paused": ["title", "artist"],
    "command.np.pausedNoArtist": ["title"],
  };

function placeholdersOf(template: string): string[] {
  const names: string[] = [];
  const pattern = new RegExp(PLACEHOLDER_PATTERN.source, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(template)) !== null) {
    const name = match[1] ?? match[2];
    if (name) names.push(name);
  }
  return names;
}

const variablesCache = new Map<TemplateId, readonly string[]>();

export function templateVariables(id: TemplateId): readonly string[] {
  const cached = variablesCache.get(id);
  if (cached) return cached;
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    names.push(name);
  };
  for (const name of TEMPLATE_BASE_VARIABLES[id] ?? []) add(name);
  if (groupOf(id) === "room") add("room");
  for (const locale of ["en", "de"] as const) {
    for (const name of placeholdersOf(defaultTemplate(id, locale))) {
      add(name);
    }
  }
  if (seen.has("nick")) add("user");
  if (seen.has("user")) add("nick");
  const result: readonly string[] = names;
  variablesCache.set(id, result);
  return result;
}

const TEMPLATE_SAMPLE_PARAMS: TemplateParams = {
  nick: "Alice",
  user: "Alice",
  op: "Bob",
  by: "Bob",
  nicks: ["Alice", "Bob"],
  room: "lobby",
  text: "hello world",
  code: "D",
  artist: "Artist",
  title: "Song",
};

export function previewTemplate(
  id: TemplateId,
  template: string,
  nicknameTemplate: string,
  locale: LocaleCode = getLocale(),
): string {
  if (id === "nickname") {
    return segmentsToText(renderNicknameSegmentsInternal("Alice", template));
  }
  return segmentsToText(
    renderTemplateSegments(template, TEMPLATE_SAMPLE_PARAMS, {
      nicknameTemplate,
      locale,
    }),
  );
}

export function templateSignature(
  overrides: TemplateOverrides | undefined,
  locale: LocaleCode = getLocale(),
): string {
  const parts: string[] = [locale];
  if (overrides) {
    for (const id of TEMPLATE_IDS) {
      const value = overrides[id];
      if (typeof value === "string" && value.trim().length > 0) {
        parts.push(id, value);
      }
    }
  }
  return parts.join("\u001f");
}
