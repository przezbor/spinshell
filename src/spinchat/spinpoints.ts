import { reveal } from "./obfuscation";
// spinpunkte des eingeloggten accounts ueber die website: api-session in
// web-session-cookies tauschen, danach liefert eine server-gerenderte html-seite den
// punktestand (kein json-endpunkt). cookies nur im arbeitsspeicher, nie
// protokolliert/persistiert; fehlerobjekte enthalten weder session noch cookies.

import { PATHS } from "./endpoints";
import { buildBrowserLoginUrl } from "./session";
import type { SpinTarget } from "./targets";

export const SPIN_POINTS_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;

export interface SpinPoints {
  total: number;
}

export type SpinPointsErrorCode =
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "invalid-response"
  | "invalid-session";

export class SpinPointsError extends Error {
  readonly code: SpinPointsErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: SpinPointsErrorCode, options?: { httpStatus?: number }) {
    super(
      `Spinchat spin points request failed (${code}${options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""})`,
    );
    this.name = "SpinPointsError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export interface SpinPointsOptions {
  target: SpinTarget;
  session: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type SpinPointsLoader = (
  options: SpinPointsOptions,
) => Promise<SpinPoints>;

export function buildSpinPointsUrl(target: SpinTarget): string {
  return `https://${target.webHost}${PATHS.spinpoints}`;
}

function decodeCodePoint(value: number): string {
  if (
    !Number.isInteger(value) ||
    value <= 0 ||
    value > 0x10ffff ||
    (value >= 0xd800 && value <= 0xdfff)
  ) {
    return "\uFFFD";
  }
  return String.fromCodePoint(value);
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(new RegExp(reveal("GRxHF2QPEgZeElliFBYE"), "gi"), (_match, hex: string) =>
      decodeCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(new RegExp(reveal("GRwXY1sUFgQ="), "g"), (_match, dec: string) =>
      decodeCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(new RegExp(reveal("GU5KUEsE"), "gi"), '"')
    .replace(new RegExp(reveal("GV5PUEwEQxkcDAYE"), "gi"), "'")
    .replace(new RegExp(reveal("GVNLBA=="), "gi"), "<")
    .replace(new RegExp(reveal("GVhLBA=="), "gi"), ">")
    .replace(new RegExp(reveal("GV5STwQ="), "gi"), "&");
}

function readAttribute(tag: string, name: string): string | null {
  const match = new RegExp(
    reveal("Y10=") + name + reveal("Y0wVAmNMFRcABR0XZGEdYhUWHUMYF2RhGGIVFhhDF2RhY0wBYhQWFg=="),
    reveal("Vg=="),
  ).exec(tag);
  if (!match) return null;
  return decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? "");
}

interface LoginForm {
  action: string;
  fields: URLSearchParams;
}

function parseLoginForm(html: string, baseUrl: string): LoginForm | null {
  const formMatch = new RegExp(reveal("A1lQTVJjXWRhAWIVARdkY0xjbGIVABYDYxBZUE1SAQ=="), "i").exec(html);
  if (!formMatch) return null;
  const formTag = new RegExp(reveal("A1lQTVJjXWRhAWIVAQ=="), "i").exec(formMatch[0])?.[0] ?? "";
  const action = readAttribute(formTag, reveal("XlxLVlBR"));
  if (!action) return null;
  const fields = new URLSearchParams();
  const body = formMatch[1] ?? "";
  for (const input of body.matchAll(new RegExp(reveal("A1ZRT0pLY11kYQFiFQE="), "gi"))) {
    const tag = input[0];
    const name = readAttribute(tag, reveal("UV5SWg=="));
    if (!name) continue;
    fields.append(name, readAttribute(tag, reveal("SV5TSlo=")) ?? "");
  }
  let resolved: URL;
  let base: URL;
  try {
    base = new URL(baseUrl);
    resolved = new URL(action, base);
  } catch {
    return null;
  }
  // formularziele nur als https-url auf demselben origin wie die login-seite
  // akzeptieren, damit die session nicht an fremde hosts oder per http geht.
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

export function parseSpinPointsHtml(html: string): number {
  const match =
    new RegExp(reveal("e0ofV15MSx9eVEtKWlNTY0wVA10BY0wVF2RjWxETY0xiFAAWY0wVA2MQXQFjTBVsT1ZRT0pRVEta"), "i").exec(html);
  const digits = match?.[1]?.replace(/[^\d]/g, "") ?? "";
  if (digits.length === 0) {
    throw new SpinPointsError("invalid-response");
  }
  const total = Number(digits);
  if (!Number.isFinite(total)) {
    throw new SpinPointsError("invalid-response");
  }
  return total;
}

type StreamChunk =
  | { done: true; value?: undefined }
  | { done: false; value: Uint8Array };

function readStreamChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
): Promise<StreamChunk> {
  if (signal.aborted) return Promise.reject(new Error("aborted"));
  return new Promise<StreamChunk>((resolve, reject) => {
    const onAbort = () => reject(new Error("aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    reader.read().then(
      (result) => {
        signal.removeEventListener("abort", onAbort);
        if (result.done) resolve({ done: true });
        else resolve({ done: false, value: result.value });
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function readLimitedText(
  response: Response,
  signal: AbortSignal,
): Promise<string> {
  const body = response.body;
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await readStreamChunk(reader, signal);
      if (signal.aborted) throw new Error("aborted");
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RESPONSE_BYTES) {
        throw new SpinPointsError("invalid-response");
      }
      text += decoder.decode(value, { stream: true });
    }
    if (signal.aborted) throw new Error("aborted");
    text += decoder.decode();
    return text;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

function statusError(status: number): SpinPointsError {
  const code: SpinPointsErrorCode =
    status === 429
      ? "rate-limited"
      : status >= 500
        ? "server-error"
        : "http";
  return new SpinPointsError(code, { httpStatus: status });
}

export async function fetchSpinPoints(
  options: SpinPointsOptions,
): Promise<SpinPoints> {
  const {
    target,
    session,
    fetchImpl = fetch,
    timeoutMs = SPIN_POINTS_TIMEOUT_MS,
  } = options;

  const sessionId = typeof session === "string" ? session.trim() : "";
  if (sessionId.length === 0) {
    throw new SpinPointsError("invalid-session");
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const abortError = (): SpinPointsError =>
    new SpinPointsError(timedOut ? "timeout" : "network");

  const request = async (
    url: string,
    init: RequestInit,
    allowRedirect = false,
  ): Promise<Response> => {
    if (controller.signal.aborted) throw abortError();
    let response: Response;
    try {
      response = await fetchImpl(url, {
        ...init,
        redirect: "manual",
        signal: controller.signal,
      });
    } catch {
      throw abortError();
    }
    const ok = allowRedirect
      ? response.status >= 200 && response.status < 400
      : response.ok;
    if (!ok) throw statusError(response.status);
    return response;
  };

  const readText = async (response: Response): Promise<string> => {
    try {
      return await readLimitedText(response, controller.signal);
    } catch (error) {
      if (timedOut) throw new SpinPointsError("timeout");
      if (error instanceof SpinPointsError) throw error;
      throw new SpinPointsError("invalid-response");
    }
  };

  try {
    const jar = new Map<string, string>();
    const loginUrl = buildBrowserLoginUrl(target, sessionId);

    const loginResponse = await request(loginUrl, {
      method: "GET",
      headers: { Accept: "text/html" },
    });
    storeCookies(loginResponse, jar);
    const loginHtml = await readText(loginResponse);
    const form = parseLoginForm(loginHtml, loginUrl);
    if (!form) throw new SpinPointsError("invalid-response");

    const postResponse = await request(
      form.action,
      {
        method: "POST",
        headers: {
          Accept: "text/html",
          "Content-Type": "application/x-www-form-urlencoded",
          ...(jar.size > 0 ? { Cookie: cookieHeader(jar) } : {}),
          Referer: loginUrl,
        },
        body: form.fields.toString(),
      },
      true,
    );
    storeCookies(postResponse, jar);

    const pointsResponse = await request(buildSpinPointsUrl(target), {
      method: "GET",
      headers: {
        Accept: "text/html",
        ...(jar.size > 0 ? { Cookie: cookieHeader(jar) } : {}),
      },
    });
    const pointsHtml = await readText(pointsResponse);
    return { total: parseSpinPointsHtml(pointsHtml) };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
