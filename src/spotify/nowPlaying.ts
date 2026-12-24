// spotify now-playing: oauth 2.0 authorization code mit pkce (loopback) und abruf des
// aktuellen titels; framework-unabhaengig. die client-id ist oeffentlich (kein
// client-secret); der build bettet die autoren-id per define ein, die env-variable
// spotify_client_id ueberschreibt sie. tokens nur ueber einen injizierbaren store.
// server-schonung: timeout/abbruch, keine retries bei fehler/429/5xx; nur ein einzelner
// refresh-retry bei abgelaufenem access-token bzw. 401 ist erlaubt.

import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { getLocale, tKey } from "../i18n";
import { openExternalBrowser } from "../app/browser";

export const DEFAULT_SPOTIFY_REDIRECT_URI =
  "http://127.0.0.1:8888/callback";
export const SPOTIFY_AUTHORIZE_ENDPOINT =
  "https://accounts.spotify.com/authorize";
export const SPOTIFY_TOKEN_ENDPOINT = "https://accounts.spotify.com/api/token";
export const SPOTIFY_CURRENTLY_PLAYING_ENDPOINT =
  "https://api.spotify.com/v1/me/player/currently-playing";
export const SPOTIFY_SCOPE = "user-read-currently-playing";
export const SPOTIFY_REFRESH_MARGIN_MS = 60_000;

// wird von scripts/build.ts per bun.build-define durch die client-id des autors ersetzt;
// im quellcode-start fehlt die konstante, typeof liefert dann gefahrlos "undefined".
declare const __SPINSHELL_SPOTIFY_CLIENT_ID__: string;

const DEFAULT_API_TIMEOUT_MS = 10_000;
const DEFAULT_TOKEN_TIMEOUT_MS = 10_000;
const DEFAULT_LOGIN_TIMEOUT_MS = 300_000;
const MAX_RESPONSE_BYTES = 256 * 1024;

export type SpotifyNowPlayingErrorCode =
  | "not-configured"
  | "redirect-invalid"
  | "not-authenticated"
  | "login-in-progress"
  | "login-cancelled"
  | "login-timeout"
  | "auth-denied"
  | "auth-failed"
  | "callback-failed"
  | "browser"
  | "reauth-required"
  | "forbidden"
  | "rate-limited"
  | "server"
  | "timeout"
  | "network"
  | "invalid-response"
  | "http"
  | "aborted";

export class SpotifyNowPlayingError extends Error {
  readonly code: SpotifyNowPlayingErrorCode;

  constructor(code: SpotifyNowPlayingErrorCode) {
    super(code);
    this.name = "SpotifyNowPlayingError";
    this.code = code;
  }
}

export interface SpotifyTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface SpotifyTokenStore {
  load(): SpotifyTokens | null;
  save(tokens: SpotifyTokens): void;
  clear(): void;
}

export function createMemorySpotifyTokenStore(
  initial: SpotifyTokens | null = null,
): SpotifyTokenStore {
  let stored = initial ? { ...initial } : null;
  return {
    load(): SpotifyTokens | null {
      return stored ? { ...stored } : null;
    },
    save(tokens: SpotifyTokens): void {
      stored = { ...tokens };
    },
    clear(): void {
      stored = null;
    },
  };
}

export interface SpotifyNowPlaying {
  title: string;
  artist: string;
  paused: boolean;
}

export interface SpotifyRequestOptions {
  signal?: AbortSignal;
}

export interface SpotifyAuthorizeContext {
  authorizeUrl: string;
  redirectUri: string;
  expectedState: string;
  timeoutMs: number;
  signal: AbortSignal;
}

export type SpotifyAuthorizer = (
  context: SpotifyAuthorizeContext,
) => Promise<string>;

export interface SpotifyNowPlayingService {
  current(options?: SpotifyRequestOptions): Promise<SpotifyNowPlaying | null>;
  login(options?: SpotifyRequestOptions): Promise<void>;
  logout(): Promise<void>;
}

export interface SpotifyNowPlayingOptions {
  env?: Record<string, string | undefined>;
  clientId?: string;
  redirectUri?: string;
  fetchImpl?: typeof fetch;
  openBrowser?: (url: string) => Promise<void> | void;
  authorize?: SpotifyAuthorizer;
  tokenStore?: SpotifyTokenStore;
  now?: () => number;
  apiTimeoutMs?: number;
  tokenTimeoutMs?: number;
  loginTimeoutMs?: number;
}


export function generateCodeVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function codeChallengeS256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function generateState(): string {
  return randomBytes(32).toString("base64url");
}

// loopback-redirect-uri validieren: nur http://127.0.0.1:<port>/... oder
// http://[::1]:<port>/... mit explizitem port, ohne zugangsdaten, query oder fragment;
// liefert die kanonische url.
export function normalizeSpotifyRedirectUri(raw: string): string {
  const value = raw.trim();
  if (value.length === 0 || /\s/.test(value)) {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  const explicit = /^http:\/\/(127\.0\.0\.1|\[::1\]):(\d+)(?:[/?#]|$)/i.exec(
    value,
  );
  if (!explicit) {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  const portText = explicit[2] ?? "";
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  if (parsed.protocol !== "http:") {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "[::1]") {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  if (parsed.search.length > 0 || parsed.hash.length > 0) {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  if (value.includes("?") || value.includes("#")) {
    throw new SpotifyNowPlayingError("redirect-invalid");
  }
  return parsed.toString();
}

export function resolveSpotifyClientId(
  options: Pick<SpotifyNowPlayingOptions, "clientId" | "env"> = {},
  buildClientId: string =
    typeof __SPINSHELL_SPOTIFY_CLIENT_ID__ === "string"
      ? __SPINSHELL_SPOTIFY_CLIENT_ID__
      : "",
): string {
  if (options.clientId !== undefined) {
    const explicit = options.clientId.trim();
    if (explicit.length === 0) {
      throw new SpotifyNowPlayingError("not-configured");
    }
    return explicit;
  }
  const env = options.env ?? process.env;
  const configured = env["SPOTIFY_CLIENT_ID"]?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  const embedded = buildClientId.trim();
  if (embedded.length > 0) {
    return embedded;
  }
  throw new SpotifyNowPlayingError("not-configured");
}

function resolveRedirectUri(options: SpotifyNowPlayingOptions): string {
  if (options.redirectUri !== undefined) {
    return normalizeSpotifyRedirectUri(options.redirectUri);
  }
  const env = options.env ?? process.env;
  const configured = env["SPOTIFY_REDIRECT_URI"]?.trim();
  return normalizeSpotifyRedirectUri(
    configured && configured.length > 0
      ? configured
      : DEFAULT_SPOTIFY_REDIRECT_URI,
  );
}

export function buildSpotifyAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(SPOTIFY_AUTHORIZE_ENDPOINT);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", SPOTIFY_SCOPE);
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("code_challenge", input.codeChallenge);
  return url.toString();
}

export function parseSpotifyCallback(
  requestUrl: string | URL,
  expectedState: string,
): string {
  let url: URL;
  try {
    url = requestUrl instanceof URL ? requestUrl : new URL(requestUrl);
  } catch {
    throw new SpotifyNowPlayingError("callback-failed");
  }
  const state = url.searchParams.get("state");
  if (!state || state !== expectedState) {
    throw new SpotifyNowPlayingError("callback-failed");
  }
  const error = url.searchParams.get("error");
  if (error !== null) {
    if (error === "access_denied") {
      throw new SpotifyNowPlayingError("auth-denied");
    }
    throw new SpotifyNowPlayingError("auth-failed");
  }
  const code = url.searchParams.get("code");
  if (!code || code.length === 0) {
    throw new SpotifyNowPlayingError("callback-failed");
  }
  return code;
}


export function parseCurrentlyPlaying(
  payload: unknown,
): SpotifyNowPlaying | null {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  const source = payload as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(source, "item")) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  const item = source["item"];
  if (item === null) return null;
  if (typeof item !== "object" || Array.isArray(item)) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  const isPlaying = source["is_playing"];
  if (typeof isPlaying !== "boolean") {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  const media = item as Record<string, unknown>;
  const type = media["type"];
  if (type !== "track" && type !== "episode") {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  const rawTitle = media["name"];
  if (typeof rawTitle !== "string" || rawTitle.trim().length === 0) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  const title = rawTitle.trim();
  let artist = "";
  if (type === "track") {
    const artists = media["artists"];
    if (artists !== undefined) {
      if (!Array.isArray(artists)) {
        throw new SpotifyNowPlayingError("invalid-response");
      }
      const names: string[] = [];
      for (const entry of artists) {
        if (
          typeof entry === "object" &&
          entry !== null &&
          !Array.isArray(entry)
        ) {
          const name = (entry as Record<string, unknown>)["name"];
          if (typeof name === "string" && name.trim().length > 0) {
            names.push(name.trim());
          }
        }
      }
      artist = names.join(", ");
    }
  } else {
    const show = media["show"];
    if (show !== undefined && show !== null) {
      if (
        typeof show !== "object" ||
        Array.isArray(show)
      ) {
        throw new SpotifyNowPlayingError("invalid-response");
      }
      const showName = (show as Record<string, unknown>)["name"];
      if (typeof showName === "string" && showName.trim().length > 0) {
        artist = showName.trim();
      }
    }
  }
  return { title, artist, paused: !isPlaying };
}


interface BoundedResponse {
  status: number;
  text: string;
}

interface RequestTextOptions {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs: number;
  externalSignal?: AbortSignal;
  abortCode: SpotifyNowPlayingErrorCode;
}

function awaitWithSignal<T>(
  promise: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) {
    void promise.catch(() => {});
    return Promise.reject(new Error("aborted"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error("aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

// fetch-anfrage mit timeout, externem abbruchsignal und begrenzter antwortgroesse
// ausfuehren; abbrueche, timeouts und netzfehler klassifizieren, ohne anfrage- oder
// antwortdetails in fehlermeldungen zu uebernehmen.
async function requestText(
  fetchImpl: typeof fetch,
  options: RequestTextOptions,
): Promise<BoundedResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs);
  (timer as unknown as { unref?: () => void }).unref?.();
  const onExternalAbort = () => controller.abort();
  if (options.externalSignal) {
    if (options.externalSignal.aborted) {
      controller.abort();
    } else {
      options.externalSignal.addEventListener("abort", onExternalAbort, {
        once: true,
      });
    }
  }
  const classifyFailure = (): SpotifyNowPlayingError => {
    if (options.externalSignal?.aborted) {
      return new SpotifyNowPlayingError(options.abortCode);
    }
    if (timedOut) return new SpotifyNowPlayingError("timeout");
    return new SpotifyNowPlayingError("network");
  };

  try {
    let response: Response;
    try {
      response = await awaitWithSignal(
        Promise.resolve().then(() =>
          fetchImpl(options.url, {
            method: options.method ?? "GET",
            headers: options.headers,
            body: options.body,
            signal: controller.signal,
          }),
        ),
        controller.signal,
      );
    } catch (error) {
      if (error instanceof SpotifyNowPlayingError) throw error;
      throw classifyFailure();
    }

    if (response.status === 204) {
      return { status: 204, text: "" };
    }
    const contentLength = response.headers.get("content-length");
    if (contentLength !== null) {
      const declared = Number(contentLength);
      if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
        throw new SpotifyNowPlayingError("invalid-response");
      }
    }
    let buffer: ArrayBuffer;
    try {
      buffer = await awaitWithSignal(response.arrayBuffer(), controller.signal);
    } catch (error) {
      if (error instanceof SpotifyNowPlayingError) throw error;
      throw classifyFailure();
    }
    if (buffer.byteLength > MAX_RESPONSE_BYTES) {
      throw new SpotifyNowPlayingError("invalid-response");
    }
    return {
      status: response.status,
      text: new TextDecoder().decode(buffer),
    };
  } finally {
    clearTimeout(timer);
    options.externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

function parseJsonResponse(text: string): unknown {
  if (text.trim().length === 0) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new SpotifyNowPlayingError("invalid-response");
  }
}

interface TokenPayload {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number;
}

function parseTokenPayload(text: string): TokenPayload {
  const parsed = parseJsonResponse(text);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed)
  ) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  const source = parsed as Record<string, unknown>;
  const accessToken = source["access_token"];
  const refreshToken = source["refresh_token"];
  const expiresIn = source["expires_in"];
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  if (
    refreshToken !== undefined &&
    (typeof refreshToken !== "string" || refreshToken.length === 0)
  ) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  if (
    typeof expiresIn !== "number" ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new SpotifyNowPlayingError("invalid-response");
  }
  return {
    accessToken,
    refreshToken:
      typeof refreshToken === "string" ? refreshToken : null,
    expiresInSeconds: expiresIn,
  };
}


function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderCallbackPage(key: string): string {
  const message = escapeHtml(tKey(key));
  const locale = getLocale();
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${message}</title>
</head>
<body>
<p>${message}</p>
</body>
</html>
`;
}

// standard-autorisierung: lokalen http-listener nur auf der loopback-adresse aus der
// redirect-uri starten, authorize-url im browser oeffnen und auf genau einen callback
// mit passendem state warten.
function authorizeViaLoopback(
  context: SpotifyAuthorizeContext,
  openBrowser: (url: string) => Promise<void> | void,
): Promise<string> {
  const redirect = new URL(context.redirectUri);
  const host = redirect.hostname === "[::1]" ? "::1" : "127.0.0.1";
  const port = redirect.port.length > 0 ? Number(redirect.port) : 80;
  const callbackPath = redirect.pathname;

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let server: ReturnType<typeof createServer> | null = null;

    const finish = (
      error: SpotifyNowPlayingError | null,
      code?: string,
    ): void => {
      if (settled) return;
      settled = true;
      context.signal.removeEventListener("abort", onAbort);
      if (server) {
        const active = server;
        server = null;
        try {
          active.close();
        } catch {
        }
      }
      if (error) reject(error);
      else resolve(code ?? "");
    };

    const onAbort = () => {
      finish(new SpotifyNowPlayingError("login-cancelled"));
    };

    if (context.signal.aborted) {
      finish(new SpotifyNowPlayingError("login-cancelled"));
      return;
    }
    context.signal.addEventListener("abort", onAbort, { once: true });

    server = createServer((req, res) => {
      let requestUrl: URL;
      try {
        requestUrl = new URL(req.url ?? "/", context.redirectUri);
      } catch {
        res.statusCode = 400;
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(renderCallbackPage("spotify.callback.notFound"));
        return;
      }
      if (req.method !== "GET" || requestUrl.pathname !== callbackPath) {
        res.statusCode = 404;
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(renderCallbackPage("spotify.callback.notFound"));
        return;
      }

      let code: string | null = null;
      let error: SpotifyNowPlayingError | null = null;
      try {
        code = parseSpotifyCallback(requestUrl, context.expectedState);
      } catch (caught) {
        error =
          caught instanceof SpotifyNowPlayingError
            ? caught
            : new SpotifyNowPlayingError("callback-failed");
      }
      const pageKey =
        error === null
          ? "spotify.callback.success"
          : error.code === "auth-denied"
            ? "spotify.callback.denied"
            : "spotify.callback.failed";
      res.statusCode = error === null ? 200 : 400;
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.setHeader("cache-control", "no-store");
      res.end(renderCallbackPage(pageKey));
      finish(error, code ?? undefined);
    });

    server.on("error", () => {
      finish(new SpotifyNowPlayingError("callback-failed"));
    });

    server.listen(port, host, () => {
      if (settled) return;
      let opened: Promise<void> | void;
      try {
        opened = openBrowser(context.authorizeUrl);
      } catch {
        finish(new SpotifyNowPlayingError("browser"));
        return;
      }
      Promise.resolve(opened).catch(() => {
        finish(new SpotifyNowPlayingError("browser"));
      });
    });
  });
}


export function createSpotifyNowPlayingService(
  options: SpotifyNowPlayingOptions = {},
): SpotifyNowPlayingService {
  const fetchImpl = options.fetchImpl ?? fetch;
  const openBrowser = options.openBrowser ?? openExternalBrowser;
  const now = options.now ?? Date.now;
  const tokenStore = options.tokenStore ?? createMemorySpotifyTokenStore();
  const apiTimeoutMs = options.apiTimeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const tokenTimeoutMs = options.tokenTimeoutMs ?? DEFAULT_TOKEN_TIMEOUT_MS;
  const loginTimeoutMs = options.loginTimeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS;
  const authorize: SpotifyAuthorizer =
    options.authorize ??
    ((context) => authorizeViaLoopback(context, openBrowser));

  let loginBusy = false;
  let activeLoginController: AbortController | null = null;

  const safeLoad = (): SpotifyTokens | null => {
    try {
      const loaded = tokenStore.load();
      if (
        !loaded ||
        typeof loaded.accessToken !== "string" ||
        loaded.accessToken.length === 0 ||
        typeof loaded.refreshToken !== "string" ||
        loaded.refreshToken.length === 0 ||
        typeof loaded.expiresAt !== "number" ||
        !Number.isFinite(loaded.expiresAt) ||
        loaded.expiresAt <= 0
      ) {
        return null;
      }
      return { ...loaded };
    } catch {
      return null;
    }
  };
  const safeSave = (tokens: SpotifyTokens): void => {
    try {
      tokenStore.save(tokens);
    } catch {
    }
  };
  const safeClear = (): void => {
    try {
      tokenStore.clear();
    } catch {
    }
  };

  const exchangeAuthorizationCode = async (
    code: string,
    verifier: string,
    clientId: string,
    redirectUri: string,
    signal: AbortSignal,
  ): Promise<SpotifyTokens> => {
    const body = new URLSearchParams();
    body.set("grant_type", "authorization_code");
    body.set("code", code);
    body.set("redirect_uri", redirectUri);
    body.set("client_id", clientId);
    body.set("code_verifier", verifier);
    const response = await requestText(fetchImpl, {
      url: SPOTIFY_TOKEN_ENDPOINT,
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: body.toString(),
      timeoutMs: tokenTimeoutMs,
      externalSignal: signal,
      abortCode: "login-cancelled",
    });
    if (response.status === 429) {
      throw new SpotifyNowPlayingError("rate-limited");
    }
    if (response.status >= 500) {
      throw new SpotifyNowPlayingError("server");
    }
    if (response.status < 200 || response.status >= 300) {
      throw new SpotifyNowPlayingError("auth-failed");
    }
    const payload = parseTokenPayload(response.text);
    if (payload.refreshToken === null) {
      throw new SpotifyNowPlayingError("invalid-response");
    }
    return {
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      expiresAt: now() + payload.expiresInSeconds * 1000,
    };
  };

  const refreshTokens = async (
    current: SpotifyTokens,
    clientId: string,
    signal: AbortSignal | undefined,
    abortCode: SpotifyNowPlayingErrorCode,
  ): Promise<SpotifyTokens> => {
    const body = new URLSearchParams();
    body.set("grant_type", "refresh_token");
    body.set("refresh_token", current.refreshToken);
    body.set("client_id", clientId);
    const response = await requestText(fetchImpl, {
      url: SPOTIFY_TOKEN_ENDPOINT,
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: body.toString(),
      timeoutMs: tokenTimeoutMs,
      externalSignal: signal,
      abortCode,
    });
    if (response.status === 400 || response.status === 401) {
      safeClear();
      throw new SpotifyNowPlayingError("reauth-required");
    }
    if (response.status === 429) {
      throw new SpotifyNowPlayingError("rate-limited");
    }
    if (response.status >= 500) {
      throw new SpotifyNowPlayingError("server");
    }
    if (response.status < 200 || response.status >= 300) {
      throw new SpotifyNowPlayingError("http");
    }
    const payload = parseTokenPayload(response.text);
    const next: SpotifyTokens = {
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken ?? current.refreshToken,
      expiresAt: now() + payload.expiresInSeconds * 1000,
    };
    safeSave(next);
    return next;
  };

  const requestCurrent = async (
    accessToken: string,
    signal: AbortSignal | undefined,
  ): Promise<BoundedResponse> => {
    const url = `${SPOTIFY_CURRENTLY_PLAYING_ENDPOINT}?additional_types=track,episode`;
    return requestText(fetchImpl, {
      url,
      method: "GET",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
      timeoutMs: apiTimeoutMs,
      externalSignal: signal,
      abortCode: "aborted",
    });
  };

  const mapApiStatus = (status: number): SpotifyNowPlayingErrorCode => {
    if (status === 403) return "forbidden";
    if (status === 429) return "rate-limited";
    if (status >= 500) return "server";
    return "http";
  };

  return {
    async current(currentOptions: SpotifyRequestOptions = {}) {
      const signal = currentOptions.signal;
      if (signal?.aborted) {
        throw new SpotifyNowPlayingError("aborted");
      }
      const clientId = resolveSpotifyClientId(options);
      let tokens = safeLoad();
      if (!tokens) {
        throw new SpotifyNowPlayingError("not-authenticated");
      }
      if (tokens.expiresAt - now() <= SPOTIFY_REFRESH_MARGIN_MS) {
        tokens = await refreshTokens(tokens, clientId, signal, "aborted");
      }
      let response = await requestCurrent(tokens.accessToken, signal);
      let refreshedOn401 = false;
      if (response.status === 401) {
        refreshedOn401 = true;
        tokens = await refreshTokens(tokens, clientId, signal, "aborted");
        response = await requestCurrent(tokens.accessToken, signal);
      }
      if (response.status === 401 && refreshedOn401) {
        safeClear();
        throw new SpotifyNowPlayingError("reauth-required");
      }
      if (response.status === 204) return null;
      if (response.status !== 200) {
        throw new SpotifyNowPlayingError(mapApiStatus(response.status));
      }
      return parseCurrentlyPlaying(parseJsonResponse(response.text));
    },

    async login(loginOptions: SpotifyRequestOptions = {}) {
      if (loginBusy) {
        throw new SpotifyNowPlayingError("login-in-progress");
      }
      loginBusy = true;
      const externalSignal = loginOptions.signal;
      const controller = new AbortController();
      activeLoginController = controller;
      const onExternalAbort = () => controller.abort();
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else {
          externalSignal.addEventListener("abort", onExternalAbort, {
            once: true,
          });
        }
      }
      try {
        if (controller.signal.aborted) {
          throw new SpotifyNowPlayingError("login-cancelled");
        }
        const clientId = resolveSpotifyClientId(options);
        const redirectUri = resolveRedirectUri(options);
        const verifier = generateCodeVerifier();
        const state = generateState();
        const authorizeUrl = buildSpotifyAuthorizeUrl({
          clientId,
          redirectUri,
          state,
          codeChallenge: codeChallengeS256(verifier),
        });

        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, loginTimeoutMs);
        (timer as unknown as { unref?: () => void }).unref?.();
        let code: string;
        try {
          code = await awaitWithSignal(
            Promise.resolve().then(() =>
              authorize({
                authorizeUrl,
                redirectUri,
                expectedState: state,
                timeoutMs: loginTimeoutMs,
                signal: controller.signal,
              }),
            ),
            controller.signal,
          );
        } catch (error) {
          if (timedOut) {
            throw new SpotifyNowPlayingError("login-timeout");
          }
          if (error instanceof SpotifyNowPlayingError) {
            if (error.code === "aborted") {
              throw new SpotifyNowPlayingError("login-cancelled");
            }
            throw error;
          }
          if (controller.signal.aborted) {
            throw new SpotifyNowPlayingError("login-cancelled");
          }
          throw new SpotifyNowPlayingError("callback-failed");
        } finally {
          clearTimeout(timer);
        }
        if (controller.signal.aborted) {
          throw new SpotifyNowPlayingError("login-cancelled");
        }
        if (typeof code !== "string" || code.length === 0) {
          throw new SpotifyNowPlayingError("callback-failed");
        }
        const tokens = await exchangeAuthorizationCode(
          code,
          verifier,
          clientId,
          redirectUri,
          controller.signal,
        );
        safeSave(tokens);
      } finally {
        externalSignal?.removeEventListener("abort", onExternalAbort);
        if (activeLoginController === controller) {
          activeLoginController = null;
        }
        loginBusy = false;
      }
    },

    async logout() {
      activeLoginController?.abort();
      activeLoginController = null;
      safeClear();
    },
  };
}
