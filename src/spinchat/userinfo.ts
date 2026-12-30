import { reveal } from "./obfuscation";
// nutzerprofil ueber die web-api: liefert json-profilfelder; login latin-1-percent-
// encodiert (nicht utf-8). id = 0 ist gueltig (privates/unbekanntes profil), kein
// fehler; fehlerobjekte ohne zugangsdaten/session-daten.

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
  return (reveal("V0tLT0wFEBA=") + String(target.webHost) + String(PATHS.userinfo) + reveal("AFNQWFZRAg==") + String(encodeLatin1Percent(nick)));
}

function absolutize(url: string): string {
  return url.startsWith("//") ? `https:${url}` : url;
}

function normalizeUserInfo(data: Record<string, unknown>): UserInfo {
  const field = (key: string): unknown => data[key];
  const photoValue = field(reveal("T1dQS1BKTVM="));
  const photourl = typeof photoValue === "string" ? photoValue : "";
  const fullPhotoValue = field(reveal("WUpTU09XUEtQ"));
  const fullphoto = typeof fullPhotoValue === "string" ? fullPhotoValue : "";
  const loginValue = field(reveal("U1BYVlE="));
  const firstNameValue = field(reveal("WVZNTEtRXlJa"));
  const locationValue = field(reveal("U1BcXktWUFE="));
  const lastLoginValue = field(reveal("U15MS1NQWFZR"));
  const createdValue = field(reveal("XE1aXktaWw=="));
  const aimValue = field(reveal("XlZS"));
  return {
    login: typeof loginValue === "string" ? loginValue : "",
    firstname: typeof firstNameValue === "string" ? firstNameValue : "",
    registered: Number(field(reveal("TVpYVkxLWk1aWw=="))) || 0,
    id: Number(field(reveal("Vls="))) || 0,
    age: Number(field(reveal("Xlha"))) || 0,
    sex: Number(field(reveal("TFpH"))) || 0,
    underage: Number(field(reveal("SlFbWk1eWFo="))) || 0,
    online: Number(field(reveal("UFFTVlFa"))) || 0,
    nofake: Number(field(reveal("UVBZXlRa"))) || 0,
    single: Number(field(reveal("TFZRWFNa"))) || 0,
    notes: Number(field(reveal("UVBLWkw="))) || 0,
    location: typeof locationValue === "string" ? locationValue : "",
    lastlogin: typeof lastLoginValue === "string" ? lastLoginValue : "",
    photourl: absolutize(photourl),
    fullphoto: absolutize(fullphoto),
    created: typeof createdValue === "string" ? createdValue : "",
    aim: typeof aimValue === "string" ? aimValue : "",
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
