import { reveal } from "./obfuscation";
// nachrichten-/benachrichtigungsinfo ueber die web-api: liefert json-zaehler zu mails,
// gaestebuch, bild-/blogkommentaren und geschenken. login/passwort latin-1-percent-
// encodiert (nicht utf-8), zahlenfelder teils string/zahl; fehlerobjekte ohne zugangsdaten/session-daten.

import { PATHS } from "./endpoints";
import { encodeLatin1Percent } from "./encoding";
import type { SpinTarget } from "./targets";

export const MESSAGES_TIMEOUT_MS = 15_000;

export interface MessageInfo {
  totalMails: number;
  unreadMails: number;
  totalGbEntries: number;
  unreadGbEntries: number;
  unreadImageComments: number;
  unreadBlogComments: number;
  totalGifts: number;
  pendingGifts: number;
}

export type MessagesErrorCode =
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "invalid-response"
  | "invalid-credentials";

export class MessagesError extends Error {
  readonly code: MessagesErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: MessagesErrorCode, options?: { httpStatus?: number }) {
    super(
      `Spinchat message info request failed (${code}${options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""})`,
    );
    this.name = "MessagesError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export interface MessagesOptions {
  target: SpinTarget;
  user: string;
  password: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type MessagesLoader = (options: MessagesOptions) => Promise<MessageInfo>;

export function buildMessageInfoUrl(
  target: SpinTarget,
  user: string,
  password: string,
): string {
  const login = encodeLatin1Percent(user);
  const pw = encodeLatin1Percent(password);
  return (reveal("V0tLT0wFEBA=") + String(target.webHost) + String(PATHS.msginfo) + reveal("AFNQWFZRAg==") + String(login) + reveal("GU9IAg==") + String(pw) + reveal("GUxaTUlaTQI=") + String(target.serverPort));
}

function toCount(value: unknown): number {
  let parsed = 0;
  if (typeof value === "number" && Number.isFinite(value)) {
    parsed = value;
  } else if (typeof value === "string" && value.trim().length > 0) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) parsed = numeric;
  }
  return Math.max(0, Math.trunc(parsed));
}

function normalizeMessageInfo(data: Record<string, unknown>): MessageInfo {
  return {
    totalMails: toCount(data[reveal("S1BLXlNSXlZTTA==")]),
    unreadMails: toCount(data[reveal("SlFNWl5bUl5WU0w=")]),
    totalGbEntries: toCount(data[reveal("S1BLXlNYXVpRS01WWkw=")]),
    unreadGbEntries: toCount(data[reveal("SlFNWl5bWF1aUUtNVlpM")]),
    unreadImageComments: toCount(data[reveal("SlFNWl5bVlJeWFpcUFJSWlFLTA==")]),
    unreadBlogComments: toCount(data[reveal("SlFNWl5bXVNQWFxQUlJaUUtM")]),
    totalGifts: toCount(data[reveal("S1BLXlNYVllLTA==")]),
    pendingGifts: toCount(data[reveal("T1pRW1ZRWFhWWUtM")]),
  };
}

export async function fetchMessageInfo(
  options: MessagesOptions,
): Promise<MessageInfo> {
  const {
    target,
    user,
    password,
    fetchImpl = fetch,
    timeoutMs = MESSAGES_TIMEOUT_MS,
  } = options;

  const login = typeof user === "string" ? user.trim() : "";
  if (login.length === 0 || typeof password !== "string" || password.length === 0) {
    throw new MessagesError("invalid-credentials");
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

  try {
    let response: Response;
    try {
      response = await fetchImpl(buildMessageInfoUrl(target, login, password), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new MessagesError("timeout");
      throw new MessagesError("network");
    }

    if (!response.ok) {
      const code: MessagesErrorCode =
        response.status === 429
          ? "rate-limited"
          : response.status >= 500
            ? "server-error"
            : "http";
      throw new MessagesError(code, { httpStatus: response.status });
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      if (timedOut) throw new MessagesError("timeout");
      throw new MessagesError("invalid-response");
    }

    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      throw new MessagesError("invalid-response");
    }

    return normalizeMessageInfo(data as Record<string, unknown>);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
