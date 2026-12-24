// freundesliste ueber die spinchat-friends-api: get /api/friends?login=<user>&pw=<pass>
// liefert json als array von arrays mit sieben feldern pro freund (userid, username,
// userisonline, awaymessage, lastonline, unknown1, unknown2). login und passwort sind
// latin-1-percent-encodiert (nicht utf-8); fehlerobjekte ohne zugangsdaten/session-daten.

import { PATHS } from "./endpoints";
import { encodeLatin1Percent } from "./encoding";
import type { SpinTarget } from "./targets";

export const FRIENDS_TIMEOUT_MS = 15_000;

export interface Friend {
  userId: number;
  userName: string;
  userIsOnline: number;
  awayMessage: string;
  lastOnline: number;
  unknown1: string;
  unknown2: string;
}

export type FriendsErrorCode =
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "invalid-response"
  | "invalid-credentials";

export class FriendsError extends Error {
  readonly code: FriendsErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: FriendsErrorCode, options?: { httpStatus?: number }) {
    super(
      `Spinchat friends request failed (${code}${options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""})`,
    );
    this.name = "FriendsError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export interface FriendsOptions {
  target: SpinTarget;
  user: string;
  password: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type FriendsLoader = (options: FriendsOptions) => Promise<Friend[]>;

export function buildFriendsUrl(
  target: SpinTarget,
  user: string,
  password: string,
): string {
  const login = encodeLatin1Percent(user);
  const pw = encodeLatin1Percent(password);
  return `https://${target.webHost}${PATHS.friends}?login=${login}&pw=${pw}`;
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function toText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function normalizeFriend(row: unknown): Friend {
  if (!Array.isArray(row) || row.length < 7) {
    throw new FriendsError("invalid-response");
  }
  return {
    userId: toNumber(row[0]),
    userName: toText(row[1]),
    userIsOnline: toNumber(row[2]),
    awayMessage: toText(row[3]),
    lastOnline: toNumber(row[4]),
    unknown1: toText(row[5]),
    unknown2: toText(row[6]),
  };
}

export async function fetchFriends(
  options: FriendsOptions,
): Promise<Friend[]> {
  const {
    target,
    user,
    password,
    fetchImpl = fetch,
    timeoutMs = FRIENDS_TIMEOUT_MS,
  } = options;

  const login = typeof user === "string" ? user.trim() : "";
  if (login.length === 0 || typeof password !== "string" || password.length === 0) {
    throw new FriendsError("invalid-credentials");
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
      response = await fetchImpl(buildFriendsUrl(target, login, password), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new FriendsError("timeout");
      throw new FriendsError("network");
    }

    if (!response.ok) {
      const code: FriendsErrorCode =
        response.status === 429
          ? "rate-limited"
          : response.status >= 500
            ? "server-error"
            : "http";
      throw new FriendsError(code, { httpStatus: response.status });
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      if (timedOut) throw new FriendsError("timeout");
      throw new FriendsError("invalid-response");
    }

    if (!Array.isArray(data)) {
      throw new FriendsError("invalid-response");
    }

    return data.map(normalizeFriend);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
