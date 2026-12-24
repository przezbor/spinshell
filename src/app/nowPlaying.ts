// spotify-now-playing-aktionen auf slash-befehle und lokalisiertes feedback abbilden.
// service-fehler nur ueber ihren code auf command.np.error.* abbilden; unbekannte
// fehler fallen auf eine generische meldung zurueck, nie auf fehlertexte oder secrets.

import type { TranslationKey } from "../i18n";
import {
  SpotifyNowPlayingError,
  type SpotifyNowPlaying,
  type SpotifyNowPlayingErrorCode,
} from "../spotify/nowPlaying";
import type { Feedback } from "./types";

export type NowPlayingAction = "show" | "login" | "logout";

export function parseNowPlayingArgs(
  args: readonly string[],
): NowPlayingAction | null {
  if (args.length === 0) return "show";
  if (args.length > 1) return null;
  const value = args[0]?.trim().toLowerCase();
  if (value === "login") return "login";
  if (value === "logout") return "logout";
  return null;
}

export function nowPlayingPendingFeedback(
  action: NowPlayingAction,
): Feedback | null {
  if (action === "login") {
    return { key: "command.np.loginPending", tone: "info" };
  }
  if (action === "show") {
    return { key: "command.np.fetching", tone: "info" };
  }
  return null;
}

export function nowPlayingActionFeedback(action: NowPlayingAction): Feedback {
  if (action === "login") {
    return { key: "command.np.loggedIn", tone: "success" };
  }
  return { key: "command.np.loggedOut", tone: "success" };
}

export function playbackFeedback(result: SpotifyNowPlaying | null): Feedback {
  if (result === null) {
    return { key: "command.np.nothingPlaying", tone: "info" };
  }
  const { title, artist, paused } = result;
  if (paused) {
    if (artist.length > 0) {
      return {
        key: "command.np.paused",
        params: { artist, title },
        tone: "info",
      };
    }
    return {
      key: "command.np.pausedNoArtist",
      params: { title },
      tone: "info",
    };
  }
  if (artist.length > 0) {
    return {
      key: "command.np.playing",
      params: { artist, title },
      tone: "success",
    };
  }
  return {
    key: "command.np.playingNoArtist",
    params: { title },
    tone: "success",
  };
}

const ERROR_KEYS: Readonly<
  Record<SpotifyNowPlayingErrorCode, TranslationKey>
> = {
  "not-configured": "command.np.error.notConfigured",
  "redirect-invalid": "command.np.error.redirectInvalid",
  "not-authenticated": "command.np.error.notAuthenticated",
  "login-in-progress": "command.np.error.loginInProgress",
  "login-cancelled": "command.np.error.loginCancelled",
  "login-timeout": "command.np.error.loginTimeout",
  "auth-denied": "command.np.error.authDenied",
  "auth-failed": "command.np.error.authFailed",
  "callback-failed": "command.np.error.callbackFailed",
  browser: "command.np.error.browser",
  "reauth-required": "command.np.error.reauthRequired",
  forbidden: "command.np.error.forbidden",
  "rate-limited": "command.np.error.rateLimited",
  server: "command.np.error.server",
  timeout: "command.np.error.timeout",
  network: "command.np.error.network",
  "invalid-response": "command.np.error.invalidResponse",
  http: "command.np.error.http",
  aborted: "command.np.error.aborted",
};

export function nowPlayingErrorFeedback(error: unknown): Feedback {
  const code =
    error instanceof SpotifyNowPlayingError ? error.code : "http";
  return {
    key: ERROR_KEYS[code] ?? "command.np.error.http",
    tone: "error",
  };
}

export function nowPlayingResultFeedback(
  action: NowPlayingAction,
  result: SpotifyNowPlaying | null,
): Feedback {
  if (action === "show") return playbackFeedback(result);
  return nowPlayingActionFeedback(action);
}
