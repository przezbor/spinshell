// nutzerprofil ueber die spinchat-user-api: get /api/userinfo?login=<nickname> liefert
// json-profilfelder (id, age, sex, photourl, ...); login latin-1-percent-encodiert
// (nicht utf-8). id = 0 ist gueltig (privates/unbekanntes profil), kein fehler;
// fehlerobjekte ohne zugangsdaten/session-daten.

import { PATHS } from "./endpoints";
import { encodeLatin1Percent } from "./encoding";
import type { SpinTarget } from "./targets";

export const USER_INFO_TIMEOUT_MS = 15_000;

export interface UserInfo {
  login: string;
  firstname: string;
  registered: number;
  id: number;
  age: number;
  sex: number;
  underage: number;
  online: number;
  nofake: number;
  single: number;
  notes: number;
  location: string;
  lastlogin: string;
  photourl: string;
  fullphoto: string;
  created: string;
  aim: string;
}

export type UserInfoErrorCode =
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "invalid-response"
  | "invalid-nick";

export class UserInfoError extends Error {
  readonly code: UserInfoErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: UserInfoErrorCode, options?: { httpStatus?: number }) {
    super(
      `Spinchat user info failed (${code}${options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""})`,
    );
    this.name = "UserInfoError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export interface UserInfoOptions {
  target: SpinTarget;
  nick: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type UserInfoLoader = (options: UserInfoOptions) => Promise<UserInfo>;

export function buildUserInfoUrl(target: SpinTarget, nick: string): string {
  return `https://${target.webHost}${PATHS.userinfo}?login=${encodeLatin1Percent(nick)}`;
}

function absolutize(url: string): string {
  return url.startsWith("//") ? `https:${url}` : url;
}

function normalizeUserInfo(data: Record<string, unknown>): UserInfo {
  const photourl = typeof data.photourl === "string" ? data.photourl : "";
  const fullphoto = typeof data.fullphoto === "string" ? data.fullphoto : "";
  return {
    login: typeof data.login === "string" ? data.login : "",
    firstname: typeof data.firstname === "string" ? data.firstname : "",
    registered: Number(data.registered) || 0,
    id: Number(data.id) || 0,
    age: Number(data.age) || 0,
    sex: Number(data.sex) || 0,
    underage: Number(data.underage) || 0,
    online: Number(data.online) || 0,
    nofake: Number(data.nofake) || 0,
    single: Number(data.single) || 0,
    notes: Number(data.notes) || 0,
    location: typeof data.location === "string" ? data.location : "",
    lastlogin: typeof data.lastlogin === "string" ? data.lastlogin : "",
    photourl: absolutize(photourl),
    fullphoto: absolutize(fullphoto),
    created: typeof data.created === "string" ? data.created : "",
    aim: typeof data.aim === "string" ? data.aim : "",
  };
}

export async function fetchUserInfo(options: UserInfoOptions): Promise<UserInfo> {
  const {
    target,
    nick,
    fetchImpl = fetch,
    timeoutMs = USER_INFO_TIMEOUT_MS,
  } = options;

  const name = typeof nick === "string" ? nick.trim() : "";
  if (name.length === 0) {
    throw new UserInfoError("invalid-nick");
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
      response = await fetchImpl(buildUserInfoUrl(target, name), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new UserInfoError("timeout");
      throw new UserInfoError("network");
    }

    if (!response.ok) {
      const code: UserInfoErrorCode =
        response.status === 429
          ? "rate-limited"
          : response.status >= 500
            ? "server-error"
            : "http";
      throw new UserInfoError(code, { httpStatus: response.status });
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      if (timedOut) throw new UserInfoError("timeout");
      throw new UserInfoError("invalid-response");
    }

    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      throw new UserInfoError("invalid-response");
    }

    return normalizeUserInfo(data as Record<string, unknown>);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
