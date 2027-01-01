import { reveal } from "./obfuscation";
// session-login/-logout ueber die web-api: antworten sind json, zugangsdaten werden
// latin-1-percent-kodiert (nicht utf-8). fehlerobjekte enthalten nie login, passwort,
// session oder secret.

import { PATHS } from "./endpoints";
import { encodeLatin1Percent, urlstr } from "./encoding";
import type { SpinTarget } from "./targets";

export const LOGIN_TIMEOUT_MS = 15_000;
export const LOGOUT_TIMEOUT_MS = 10_000;

export interface SpinSession {
  username: string;
  status: string;
  session: string;
  secret: string;
  userId: number | null;
  vip: boolean;
  port: number | null;
}

export type SessionErrorCode =
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "invalid-response"
  | "rejected"
  | "incomplete";

export class SessionError extends Error {
  readonly code: SessionErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: SessionErrorCode, options?: { httpStatus?: number }) {
    super(
      `Spinchat session request failed (${code}${options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""})`,
    );
    this.name = "SessionError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export interface LoginOptions {
  target: SpinTarget;
  user: string;
  password: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export function buildLoginUrl(
  target: SpinTarget,
  user: string,
  password: string,
): string {
  const login = encodeLatin1Percent(user);
  const pw = encodeLatin1Percent(password);
  return (reveal("V0tLT0wFEBA=") + String(target.webHost) + String(PATHS.login) + reveal("AFNQWFZRAg==") + String(login) + reveal("BE9IAg==") + String(pw) + reveal("BExaTUlaTQI=") + String(target.serverPort));
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export async function login(options: LoginOptions): Promise<SpinSession> {
  const {
    target,
    user,
    password,
    fetchImpl = fetch,
    timeoutMs = LOGIN_TIMEOUT_MS,
  } = options;

  if (typeof user !== "string" || user.trim().length === 0) {
    throw new SessionError("rejected");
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
      response = await fetchImpl(buildLoginUrl(target, user.trim(), password), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new SessionError("timeout");
      throw new SessionError("network");
    }

    if (!response.ok) {
      const code: SessionErrorCode =
        response.status === 429
          ? "rate-limited"
          : response.status >= 500
            ? "server-error"
            : "http";
      throw new SessionError(code, { httpStatus: response.status });
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      if (timedOut) throw new SessionError("timeout");
      throw new SessionError("invalid-response");
    }

    if (typeof data !== "object" || data === null) {
      throw new SessionError("invalid-response");
    }
    const record = data as Record<string, unknown>;

    const statusValue = record[reveal("TEteS0pM")];
    const status = typeof statusValue === "string" ? statusValue : "";
    if (!status.startsWith(reveal("cHQ="))) {
      throw new SessionError("rejected");
    }

    const sessionValue = record[reveal("TFpMTFZQUQ==")];
    const session = typeof sessionValue === "string" ? sessionValue : "";
    const secretValue = record[reveal("TFpcTVpL")];
    const secret = typeof secretValue === "string" ? secretValue : "";
    if (
      session.length === 0 ||
      session === reveal("cRB+") ||
      secret.length === 0 ||
      secret === reveal("cRB+")
    ) {
      throw new SessionError("incomplete");
    }

    const usernameValue = record[reveal("SkxaTVFeUlo=")];
    const username =
      typeof usernameValue === "string" && usernameValue.length > 0
        ? usernameValue
        : user.trim();

    return {
      username,
      status,
      session,
      secret,
      userId: toNumber(record[reveal("SkxaTWBWWw==")]),
      vip: Boolean(record[reveal("SVZP")]),
      port: toNumber(record[reveal("T1BNSw==")]),
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

// zielseite nach browser-login ueber die api-session: der post setzt danach die
// session-cookies und leitet weiter; der web-chat bleibt so aus und kollidiert nicht
// mit der tui.
export const BROWSER_LOGIN_TARGET = reveal("EFdQUlo=");

// browser-login-link bauen: die session-id steht zwangslaeufig in der url (und kurz in
// den browser-argumenten), weil der server sie als query erwartet. ein lokaler
// post-/loopback-handoff waere ohne verifizierten server-endpunkt unzuverlaessig; den
// link nur auf ausdrueckliche nutzeraktion (/session) oeffnen, nie loggen oder persistieren.
export function buildBrowserLoginUrl(
  target: SpinTarget,
  session: string,
  targetPath: string = BROWSER_LOGIN_TARGET,
): string {
  return (reveal("V0tLT0wFEBA=") + String(target.webHost) + String(PATHS.setsession) + reveal("AExaTExWUFEC") + String(encodeURIComponent(session)) + reveal("BEteTVhaSwI=") + String(targetPath));
}

export interface LogoutOptions {
  target: SpinTarget;
  session: string;
  secret: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

// web-logout-link wie der logout-button der website (fallback session, falls secret
// fehlt); session und secret url-kodieren.
export function buildLogoutUrl(
  target: SpinTarget,
  session: string,
  secret: string,
): string {
  const query =
    secret.length > 0
      ? (reveal("TFpcTVpLAg==") + String(encodeURIComponent(secret)))
      : (reveal("TFpMTFZQUQI=") + String(encodeURIComponent(session)));
  return `https://${target.webHost}${PATHS.logout}?${query}`;
}

// web-session ueber den logout-link ungueltig machen: genau ein get-request ohne
// wiederholungen, redirects nicht verfolgen; der server ordnet die session nur ueber
// die session-cookies zu, deshalb session1/session2 mitschicken. 2xx/3xx gelten als
// erfolg, fehler als sessionerror ohne session/secret im text.
export async function invalidateSession(options: LogoutOptions): Promise<void> {
  const {
    target,
    session,
    secret,
    fetchImpl = fetch,
    timeoutMs = LOGOUT_TIMEOUT_MS,
  } = options;

  if (session.length === 0 && secret.length === 0) return;

  const headers: Record<string, string> = { Accept: "text/html" };
  if (session.length > 0) {
    headers.Cookie = `session1=${session}; session2=${session}`;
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
      response = await fetchImpl(buildLogoutUrl(target, session, secret), {
        method: "GET",
        redirect: "manual",
        headers,
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new SessionError("timeout");
      throw new SessionError("network");
    }

    const ok =
      response.type === "opaqueredirect" ||
      (response.status >= 200 && response.status < 400);
    if (!ok) {
      const code: SessionErrorCode =
        response.status === 429
          ? "rate-limited"
          : response.status >= 500
            ? "server-error"
            : "http";
      throw new SessionError(code, { httpStatus: response.status });
    }
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export function browserProfileTarget(nick: string): string {
  return `${PATHS.profile}${urlstr(nick)}/`;
}

export function buildBrowserProfileUrl(
  target: SpinTarget,
  session: string,
  nick: string,
): string {
  return buildBrowserLoginUrl(target, session, browserProfileTarget(nick));
}

export function buildBrowserBlockUrl(target: SpinTarget, nick: string): string {
  return (reveal("V0tLT0wFEBA=") + String(target.webHost) + String(PATHS.block) + reveal("AEpMWk0C") + String(urlstr(nick)));
}
