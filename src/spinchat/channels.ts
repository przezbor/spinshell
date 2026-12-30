import { reveal } from "./obfuscation";
// kanaluebersicht ueber die website: api-session in web-cookies tauschen, danach die
// kategorien aus der uebersicht sequenziell und gedrosselt laden. die antworten sind
// html; fehlerobjekte enthalten keine zugangsdaten, session- oder secret-werte.

import { PATHS } from "./endpoints";
import { buildBrowserLoginUrl } from "./session";
import type { SpinTarget } from "./targets";

export const CHANNELS_TIMEOUT_MS = 15_000;
export const CHANNELS_REQUEST_DELAY_MS = 250;
export const CHANNELS_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
export const CHANNEL_CATEGORIES = [
  reveal("Eg4="),
  reveal("Dw=="),
  reveal("Dg8="),
  reveal("Dg4="),
  reveal("Dgs="),
  reveal("Dgo="),
  reveal("Dg0="),
  reveal("Dgk="),
  reveal("Dgc="),
] as const;

export interface Channel {
  name: string;
  joinCode: string | null;
  infoCode: string | null;
  users: number;
  isGroup: boolean;
  category: string;
}

export type ChannelsErrorCode =
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "aborted"
  | "invalid-response"
  | "missing-session";

export class ChannelsError extends Error {
  readonly code: ChannelsErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: ChannelsErrorCode, options?: { httpStatus?: number }) {
    super(
      `Spinchat channels request failed (${code}${options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""})`,
    );
    this.name = "ChannelsError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export interface ChannelsOptions {
  target: SpinTarget;
  session: string;
  secret: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  delayMs?: number;
  signal?: AbortSignal;
}

export type ChannelsLoader = (options: ChannelsOptions) => Promise<Channel[]>;

export function buildChannelsUrl(target: SpinTarget): string {
  return `https://${target.webHost}${PATHS.chatRoot}`;
}

export function buildChannelsIndexUrl(
  target: SpinTarget,
  category: string,
): string {
  return (reveal("V0tLT0wFEBA=") + String(target.webHost) + String(PATHS.chatIndex) + reveal("AFxeSwI=") + String(encodeURIComponent(category)) + reveal("GUxQTUsCDw=="));
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = new RegExp(reveal("F2RhY0wCEAFiFBYXAAVjTBUCY0wVFwAFHRdkYR1iFRYdQxgXZGEYYhUWGEMXZGFjTB0YAgMBX2IUFhYWAA=="), "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw))) {
    const name = (match[1] ?? "").toLowerCase();
    if (!name || name in attrs) continue;
    attrs[name] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}

function decodeHtml(text: string): string {
  return text.replace(
    new RegExp(reveal("GRccR2QPEgZeElliFEMcY1sUQ15ST0NTS0NYS0NOSlBLQ15PUExDUV1MTxYE"), "gi"),
    (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower === reveal("XlJP")) return "&";
      if (lower === reveal("U0s=")) return "<";
      if (lower === reveal("WEs=")) return ">";
      if (lower === reveal("TkpQSw==")) return '"';
      if (lower === reveal("Xk9QTA==")) return "'";
      if (lower === reveal("UV1MTw==")) return "\u00a0";
      const code = lower.startsWith(reveal("HEc="))
        ? Number.parseInt(lower.slice(2), 16)
        : Number.parseInt(lower.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
        return match;
      }
      return String.fromCodePoint(code);
    },
  );
}

function stripTags(html: string): string {
  return html.replace(new RegExp(reveal("A2RhAWIVAQ=="), "g"), "");
}

function unescapeJavaScript(text: string): string {
  return text
    .replace(/\\\//g, "/")
    .replace(/\\u([0-9a-f]{4})/gi, (_match, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
}

function extractQueryParam(url: string, key: string): string | null {
  const hashIndex = url.indexOf(reveal("HA=="));
  const beforeHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = beforeHash.indexOf("?");
  if (queryIndex < 0) return null;
  const query = beforeHash.slice(queryIndex + 1);
  for (const part of query.split("&")) {
    if (!part) continue;
    const equalsIndex = part.indexOf("=");
    const rawKey = equalsIndex >= 0 ? part.slice(0, equalsIndex) : part;
    if (rawKey !== key) continue;
    const rawValue = equalsIndex >= 0 ? part.slice(equalsIndex + 1) : "";
    if (!rawValue) return null;
    let decoded = rawValue;
    try {
      decoded = decodeURIComponent(rawValue);
    } catch {
      decoded = rawValue;
    }
    return decoded.length > 0 ? decoded : null;
  }
  return null;
}

function resolveUrl(raw: string, baseUrl: string): string {
  const absolute = raw.startsWith("//") ? `https:${raw}` : raw;
  try {
    return new URL(absolute, baseUrl).toString();
  } catch {
    return absolute;
  }
}

interface Anchor {
  attrs: Record<string, string>;
  inner: string;
}

function findAnchors(html: string): Anchor[] {
  const anchors: Anchor[] = [];
  const pattern = new RegExp(reveal("A15jXRcXAAVkYQEdGGJDHWRhHWIVHUMYZGEYYhUYFhUWARdkY0xjbGIVABYDYxBeY0wVAQ=="), "gi");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    anchors.push({
      attrs: parseAttributes(match[1] ?? ""),
      inner: match[2] ?? "",
    });
  }
  return anchors;
}

function parseUsers(cell: string): number {
  const text = decodeHtml(stripTags(cell)).trim();
  if (text.length === 0) return 0;
  if (text.toUpperCase() === reveal("aXBzcw==")) return -1;
  if (!/^[+-]?\d+$/.test(text)) return 0;
  const parsed = Number.parseInt(text, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function findInfoCode(col1: string | null, baseUrl: string): string | null {
  if (col1 === null) return null;
  for (const anchor of findAnchors(col1)) {
    const href = decodeHtml(anchor.attrs.href ?? "");
    if (!href.includes(reveal("EFxXXksQTVBQUhJWUVlQ"))) continue;
    return extractQueryParam(resolveUrl(href, baseUrl), reveal("XA=="));
  }
  return null;
}

function hasGroupIcon(col1: string | null): boolean {
  if (col1 === null) return false;
  const pattern = new RegExp(reveal("A1ZSWGNdFxcABWRhAR0YYkMdZGEdYhUdQxhkYRhiFRgWFRYB"), "gi");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(col1))) {
    const attrs = parseAttributes(match[1] ?? "");
    if (decodeHtml(attrs.src ?? "").toLowerCase().includes(reveal("TVBQUhJYTVBKTw=="))) {
      return true;
    }
  }
  return false;
}

function isGroupCode(value: string | null): boolean {
  return value !== null && new RegExp(reveal("YWAXAAV/QxoLDxZYY1sUGw=="), "i").test(value);
}

function extractRoomTables(html: string): string[] {
  const tables: string[] = [];
  const tableOpen = new RegExp(reveal("A0teXVNaY10XFwAFZGEBHRhiQx1kYR1iFR1DGGRhGGIVGBYVFgE="), "gi");
  let match: RegExpExecArray | null;
  while ((match = tableOpen.exec(html))) {
    const attrs = parseAttributes(match[1] ?? "");
    const id = (attrs.id ?? "").trim().toLowerCase();
    const classes = (attrs.class ?? "").toLowerCase().split(/\s+/);
    if (id !== reveal("TVBQUlNWTEs=") && !classes.includes(reveal("TVBQUlNWTEs="))) continue;
    const contentStart = match.index + match[0].length;
    const closePattern = new RegExp(reveal("A2MQS15dU1pjTBUB"), "gi");
    closePattern.lastIndex = contentStart;
    const close = closePattern.exec(html);
    tables.push(html.slice(contentStart, close ? close.index : html.length));
  }
  return tables;
}

function parseChannelCategories(html: string): string[] {
  const selectOpen = new RegExp(reveal("A0xaU1pcS2NdFxcABWRhAR0YYkMdZGEdYhUdQxhkYRhiFRgWFRYB"), "gi");
  let match: RegExpExecArray | null;
  while ((match = selectOpen.exec(html))) {
    const attrs = parseAttributes(match[1] ?? "");
    const id = (attrs.id ?? "").trim().toLowerCase();
    const name = (attrs.name ?? "").trim().toLowerCase();
    if (id !== reveal("XF5L") && name !== reveal("XF5L")) continue;
    const contentStart = match.index + match[0].length;
    const closePattern = new RegExp(reveal("A2MQTFpTWlxLY0wVAQ=="), "gi");
    closePattern.lastIndex = contentStart;
    const close = closePattern.exec(html);
    const content = html.slice(
      contentStart,
      close ? close.index : html.length,
    );
    const categories: string[] = [];
    const optionPattern = new RegExp(reveal("A1BPS1ZQUWNdFxcABWRhAR0YYkMdZGEdYhUdQxhkYRhiFRgWFRYB"), "gi");
    let option: RegExpExecArray | null;
    while ((option = optionPattern.exec(content))) {
      const optionAttrs = parseAttributes(option[1] ?? "");
      const value = decodeHtml(optionAttrs.value ?? "").trim();
      if (!/^-?\d+$/.test(value) || value === reveal("Eg0=")) continue;
      if (categories.includes(value)) continue;
      categories.push(value);
    }
    return categories;
  }
  return [];
}

export function parseChannelsHtml(
  html: string,
  category: string,
  baseUrl = reveal("V0tLT0wFEBBISEgRTE9WURFbWg=="),
): Channel[] {
  const channels: Channel[] = [];
  for (const tableHtml of extractRoomTables(html)) {
    const rowPattern = new RegExp(reveal("A0tNY10XFwAFZGEBHRhiQx1kYR1iFR1DGGRhGGIVGBYVFgEXZGNMY2xiFQAWA2MQS01jTBUB"), "gi");
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowPattern.exec(tableHtml))) {
      const rowHtml = rowMatch[2] ?? "";
      let col1: string | null = null;
      let col2: string | null = null;
      let col3: string | null = null;
      const cellPattern =
        new RegExp(reveal("A0tbY10XFwAFZGEBHRhiQx1kYR1iFR1DGGRhGGIVGBYVFgEXZGNMY2xiFQAWA2MQS1tjTBUB"), "gi");
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellPattern.exec(rowHtml))) {
        const attrs = parseAttributes(cellMatch[1] ?? "");
        const classes = (attrs.class ?? "").toLowerCase();
        const inner = cellMatch[2] ?? "";
        if (col1 === null && classes.includes(reveal("XFBTDg=="))) col1 = inner;
        else if (col2 === null && classes.includes(reveal("XFBTDQ=="))) col2 = inner;
        else if (col3 === null && classes.includes(reveal("XFBTDA=="))) col3 = inner;
      }
      if (col2 === null) continue;
      const firstAnchor = findAnchors(col2)[0];
      if (!firstAnchor) continue;
      const name = decodeHtml(stripTags(firstAnchor.inner)).trim();
      if (!name) continue;

      const onclick = decodeHtml(firstAnchor.attrs.onclick ?? "");
      const joinMatch = new RegExp(reveal("TVpLSk1RY0wUVWMXGBdkYRhiFBYYYxY="), "").exec(onclick);
      const rawJoinCode = joinMatch?.[1];
      const unescapedJoinCode =
        rawJoinCode && rawJoinCode.length > 0
          ? unescapeJavaScript(rawJoinCode)
          : null;
      const joinCode =
        unescapedJoinCode && unescapedJoinCode.length > 0
          ? unescapedJoinCode
          : null;
      const infoCode = findInfoCode(col1, baseUrl);
      if (joinCode === null && infoCode === null) continue;
      const users = col3 === null ? 0 : parseUsers(col3);
      const isGroup =
        hasGroupIcon(col1) || isGroupCode(infoCode) || isGroupCode(joinCode);

      channels.push({
        name,
        joinCode,
        infoCode,
        users,
        isGroup,
        category,
      });
    }
  }
  return channels;
}

function hasInvalidSessionValue(value: unknown): boolean {
  return (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    /[\r\n]/.test(value)
  );
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new ChannelsError("aborted"));
  }
  if (!(ms > 0)) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ChannelsError("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const HTML_DECODER = new TextDecoder(reveal("VkxQEgcHCgYSDgo="));

interface RequestOptions {
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}

interface ActiveRequest {
  controller: AbortController;
  timedOut: boolean;
  externalAborted: boolean;
  dispose: () => void;
}

function startRequest(options: RequestOptions): ActiveRequest {
  const controller = new AbortController();
  const active: ActiveRequest = {
    controller,
    timedOut: false,
    externalAborted: false,
    dispose: () => {},
  };
  const timer = setTimeout(() => {
    active.timedOut = true;
    controller.abort();
  }, options.timeoutMs);
  const onExternalAbort = () => {
    active.externalAborted = true;
    controller.abort();
  };
  if (options.signal) {
    if (options.signal.aborted) {
      active.externalAborted = true;
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  active.dispose = () => {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  };
  return active;
}

function requestFailure(
  request: ActiveRequest,
  fallback: ChannelsErrorCode,
): ChannelsError {
  if (request.externalAborted) return new ChannelsError("aborted");
  if (request.timedOut) return new ChannelsError("timeout");
  return new ChannelsError(fallback);
}

async function readResponseHtml(
  response: Response,
  request: ActiveRequest,
): Promise<string> {
  try {
    const contentLength = response.headers.get("content-length");
    if (contentLength !== null) {
      const length = Number(contentLength);
      if (Number.isFinite(length) && length > CHANNELS_MAX_RESPONSE_BYTES) {
        throw new ChannelsError("invalid-response");
      }
    }
    let bytes: ArrayBuffer;
    try {
      bytes = await response.arrayBuffer();
    } catch {
      throw requestFailure(request, "invalid-response");
    }
    if (request.externalAborted) throw new ChannelsError("aborted");
    if (request.timedOut) throw new ChannelsError("timeout");
    if (bytes.byteLength > CHANNELS_MAX_RESPONSE_BYTES) {
      throw new ChannelsError("invalid-response");
    }
    return HTML_DECODER.decode(bytes);
  } finally {
    request.dispose();
  }
}

interface HtmlResponse {
  html: string;
  response: Response;
}

async function requestHtml(
  url: string,
  init: RequestInit,
  options: RequestOptions,
  allowRedirect = false,
): Promise<HtmlResponse> {
  const request = startRequest(options);
  if (request.externalAborted) {
    request.dispose();
    throw new ChannelsError("aborted");
  }
  let response: Response;
  try {
    response = await options.fetchImpl(url, {
      ...init,
      redirect: "manual",
      signal: request.controller.signal,
    });
  } catch {
    const error = requestFailure(request, "network");
    request.dispose();
    throw error;
  }
  if (request.externalAborted) {
    request.dispose();
    throw new ChannelsError("aborted");
  }
  if (request.timedOut) {
    request.dispose();
    throw new ChannelsError("timeout");
  }
  const ok = allowRedirect
    ? response.status >= 200 && response.status < 400
    : response.ok;
  if (!ok) {
    request.dispose();
    const code: ChannelsErrorCode =
      response.status === 429
        ? "rate-limited"
        : response.status >= 500
          ? "server-error"
          : "http";
    throw new ChannelsError(code, { httpStatus: response.status });
  }
  const html = await readResponseHtml(response, request);
  return { html, response };
}

interface LoginForm {
  action: string;
  fields: URLSearchParams;
}

function parseLoginForm(html: string, baseUrl: string): LoginForm | null {
  const formMatch =
    new RegExp(reveal("A1lQTVJjXRcXAAVkYQEdGGJDHWRhHWIVHUMYZGEYYhUYFhUWARdkY0xjbGIVABYDYxBZUE1SY0wVAQ=="), "i").exec(html);
  if (!formMatch) return null;
  const attrs = parseAttributes(formMatch[1] ?? "");
  const action = decodeHtml(attrs.action ?? "").trim();
  if (!action) return null;
  const fields = new URLSearchParams();
  const body = formMatch[2] ?? "";
  const inputPattern = new RegExp(reveal("A1ZRT0pLY10XFwAFZGEBHRhiQx1kYR1iFR1DGGRhGGIVGBYVFgE="), "gi");
  let match: RegExpExecArray | null;
  while ((match = inputPattern.exec(body))) {
    const inputAttrs = parseAttributes(match[1] ?? "");
    const name = decodeHtml(inputAttrs.name ?? "");
    if (!name) continue;
    fields.append(name, decodeHtml(inputAttrs.value ?? ""));
  }
  let resolved: URL;
  let base: URL;
  try {
    base = new URL(baseUrl);
    resolved = new URL(action, base);
  } catch {
    return null;
  }
  if (resolved.protocol !== reveal("V0tLT0wF") || resolved.origin !== base.origin) {
    return null;
  }
  return { action: resolved.toString(), fields };
}

function readSetCookies(response: Response): string[] {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }
  const raw = headers.get("set-cookie");
  if (!raw) return [];
  return raw.split(/,(?=\s*[^;=,\s]+=)/);
}

function storeCookies(response: Response, jar: Map<string, string>): void {
  for (const cookie of readSetCookies(response)) {
    const pair = cookie.split(";", 1)[0]?.trim() ?? "";
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (name.length === 0) continue;
    if (value.length === 0) jar.delete(name);
    else jar.set(name, value);
  }
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

export async function fetchChannels(
  options: ChannelsOptions,
): Promise<Channel[]> {
  const {
    target,
    session,
    secret,
    fetchImpl = fetch,
    timeoutMs = CHANNELS_TIMEOUT_MS,
    delayMs = CHANNELS_REQUEST_DELAY_MS,
  } = options;
  const signal = options.signal;

  if (hasInvalidSessionValue(session) || hasInvalidSessionValue(secret)) {
    throw new ChannelsError("missing-session");
  }
  if (signal?.aborted) throw new ChannelsError("aborted");

  const requestOptions: RequestOptions = { fetchImpl, timeoutMs, signal };
  const jar = new Map<string, string>();

  const loginUrl = buildBrowserLoginUrl(target, session);
  const loginPage = await requestHtml(
    loginUrl,
    {
      method: "GET",
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0",
      },
    },
    requestOptions,
  );
  storeCookies(loginPage.response, jar);
  const form = parseLoginForm(loginPage.html, loginUrl);
  if (!form) throw new ChannelsError("invalid-response");

  const postHeaders: Record<string, string> = {
    Accept: "text/html,application/xhtml+xml",
    "Content-Type": "application/x-www-form-urlencoded",
    Referer: loginUrl,
    "User-Agent": "Mozilla/5.0",
  };
  if (jar.size > 0) postHeaders.Cookie = cookieHeader(jar);
  const loginPost = await requestHtml(
    form.action,
    {
      method: "POST",
      headers: postHeaders,
      body: form.fields.toString(),
    },
    requestOptions,
    true,
  );
  storeCookies(loginPost.response, jar);

  const chatHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      Accept: "text/html,application/xhtml+xml",
      Referer: `https://${target.webHost}/`,
      "User-Agent": "Mozilla/5.0",
    };
    const cookies = cookieHeader(jar);
    if (cookies.length > 0) headers.Cookie = cookies;
    return headers;
  };

  const prime = await requestHtml(
    buildChannelsUrl(target),
    {
      method: "GET",
      headers: chatHeaders(),
    },
    requestOptions,
  );
  storeCookies(prime.response, jar);

  const discovered = parseChannelCategories(prime.html);
  const categories = discovered.length > 0 ? discovered : CHANNEL_CATEGORIES;

  const seen = new Set<string>();
  const channels: Channel[] = [];
  for (const category of categories) {
    await delay(delayMs, signal);
    const page = await requestHtml(
      buildChannelsIndexUrl(target, category),
      {
        method: "GET",
        headers: chatHeaders(),
      },
      requestOptions,
    );
    storeCookies(page.response, jar);
    const parsed = parseChannelsHtml(
      page.html,
      category,
      `https://${target.webHost}`,
    );
    for (const channel of parsed) {
      const key =
        channel.joinCode ?? channel.infoCode ?? `${channel.name}|${category}`;
      if (seen.has(key)) continue;
      seen.add(key);
      channels.push(channel);
    }
  }
  return channels;
}
