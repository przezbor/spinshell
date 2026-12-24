// session-login/-logout ueber die spinchat-web-api: get /api/login?login=<user>;pw=<pass>;server=<port>
// liefert json mit session, secret, status, username usw. (login/passwort latin-1-percent-
// encodiert, nicht utf-8); logout per get /logout?secret=<secret>. fehlerobjekte enthalten
// nie login, passwort, session oder secret.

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
  return `https://${target.webHost}${PATHS.login}?login=${login};pw=${pw};server=${target.serverPort}`;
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

    const status = typeof record.status === "string" ? record.status : "";
    if (!status.startsWith("OK")) {
      throw new SessionError("rejected");
    }

    const session = typeof record.session === "string" ? record.session : "";
    const secret = typeof record.secret === "string" ? record.secret : "";
    if (
      session.length === 0 ||
      session === "N/A" ||
      secret.length === 0 ||
      secret === "N/A"
    ) {
      throw new SessionError("incomplete");
    }

    const username =
      typeof record.username === "string" && record.username.length > 0
        ? record.username
        : user.trim();

    return {
      username,
      status,
      session,
      secret,
      userId: toNumber(record.user_id),
      vip: Boolean(record.vip),
      port: toNumber(record.port),
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

// zielseite nach browser-login ueber die api-session: /login/setsession zeigt erst eine
// bestaetigung, der post setzt danach die session-cookies samt setup=...nologin=1 und
// leitet auf /loggedin weiter; der web-chat bleibt so aus und kollidiert nicht mit der tui.
export const BROWSER_LOGIN_TARGET = "/home";

// browser-login-link bauen: die session-id steht zwangslaeufig in der url (und kurz in
// den browser-argumenten), weil /login/setsession sie als query erwartet. ein lokaler
// post-/loopback-handoff waere ohne verifizierten server-endpunkt unzuverlaessig; den
// link nur auf ausdrueckliche nutzeraktion (/session) oeffnen, nie loggen oder persistieren.
export function buildBrowserLoginUrl(
  target: SpinTarget,
  session: string,
  targetPath: string = BROWSER_LOGIN_TARGET,
): string {
  return `https://${target.webHost}${PATHS.setsession}?session=${encodeURIComponent(session)};target=${targetPath}`;
}

export interface LogoutOptions {
  target: SpinTarget;
  session: string;
  secret: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

// web-logout-link wie der logout-button der website: get /logout?secret=<secret>
// (fallback session, falls secret fehlt); session und secret url-kodieren.
export function buildLogoutUrl(
  target: SpinTarget,
  session: string,
  secret: string,
): string {
  const query =
    secret.length > 0
      ? `secret=${encodeURIComponent(secret)}`
      : `session=${encodeURIComponent(session)}`;
  return `https://${target.webHost}${PATHS.logout}?${query}`;
}

// web-session ueber den logout-link ungueltig machen: genau ein get-request ohne
// wiederholungen, redirects nicht verfolgen; 2xx/3xx gelten als erfolg, fehler als
// sessionerror ohne session/secret im text.
export async function invalidateSession(options: LogoutOptions): Promise<void> {
  const {
    target,
    session,
    secret,
    fetchImpl = fetch,
    timeoutMs = LOGOUT_TIMEOUT_MS,
  } = options;

  if (session.length === 0 && secret.length === 0) return;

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
        headers: { Accept: "text/html" },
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
  return `https://${target.webHost}${PATHS.block}?user=${urlstr(nick)}`;
}
