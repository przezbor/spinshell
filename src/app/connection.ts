
import type { TranslationKey } from "../i18n";
import { SessionError } from "../spinchat/session";
import type { ConnectionInfo } from "../spinchat/chat/client";
import type { Theme, ThemePreference } from "../theme";
import type { MessageRef } from "./types";

function parseHttpStatus(match: RegExpExecArray | null, fallback?: number): string | number {
  const raw = match?.[1];
  if (raw) {
    const numeric = Number(raw);
    return Number.isFinite(numeric) ? numeric : raw;
  }
  return fallback ?? "?";
}

export function connectionReasonMessage(
  reason: string | undefined,
  httpStatus?: number,
): MessageRef {
  if (!reason) {
    return { key: "connection.error.unknown", params: { code: "unknown" } };
  }

  if (reason === "http-429" || reason === "send-http-429") {
    return { key: "connection.error.rateLimited" };
  }

  const httpMatch = /^(?:send-)?http-(\d+)$/.exec(reason);
  if (httpMatch) {
    const status = parseHttpStatus(httpMatch, httpStatus);
    const numeric = Number(status);
    if (Number.isFinite(numeric) && numeric >= 500) {
      return { key: "connection.error.serverError", params: { status } };
    }
    return { key: "connection.error.httpClient", params: { status } };
  }
  if (reason.startsWith("send-")) {
    return { key: "connection.error.httpClient", params: { status: httpStatus ?? "?" } };
  }

  switch (reason) {
    case "reconnect-exhausted":
      return { key: "connection.error.reconnectExhausted" };
    case "kicked":
      return { key: "connection.error.kicked" };
    case "banned":
      return { key: "connection.error.banned" };
    case "second-window":
      return { key: "connection.error.secondWindow" };
    case "auth-failed":
      return { key: "connection.error.authFailed" };
    case "disconnected":
      return { key: "connection.error.disconnected" };
    case "client-closed":
      return { key: "connection.error.clientClosed" };
    default:
      return { key: "connection.error.unknown", params: { code: reason } };
  }
}

export function connectionStatusRef(connection: ConnectionInfo): MessageRef {
  switch (connection.status) {
    case "connected":
      return { key: "connection.status.connected" };
    case "connecting":
      return { key: "connection.status.connecting" };
    case "reconnecting":
      if (connection.attempt !== undefined && connection.maxAttempts !== undefined) {
        return {
          key: "connection.status.reconnectingAttempt",
          params: {
            attempt: connection.attempt,
            maxAttempts: connection.maxAttempts,
          },
        };
      }
      return { key: "connection.status.reconnecting" };
    case "error":
      return { key: "connection.status.error" };
    case "disconnected":
    default:
      return { key: "connection.status.disconnected" };
  }
}

// login-fehler auf eine feste meldung abbilden; niemals originale fehlermeldungen
// uebernehmen, da sie zugangsdaten enthalten koennen.
export function loginErrorRef(error: unknown): MessageRef {
  if (error instanceof SessionError) {
    switch (error.code) {
      case "rejected":
        return { key: "login.error.rejected" };
      case "http":
        return {
          key: "login.error.http",
          params: { status: error.httpStatus ?? "?" },
        };
      case "rate-limited":
        return { key: "login.error.rateLimited" };
      case "server-error":
        return {
          key: "login.error.serverError",
          params: { status: error.httpStatus ?? "?" },
        };
      case "timeout":
        return { key: "login.error.timeout" };
      case "network":
        return { key: "login.error.network" };
      case "invalid-response":
        return { key: "login.error.invalidResponse" };
      case "incomplete":
        return { key: "login.error.incomplete" };
    }
  }
  return { key: "login.error.unknown", params: { code: "unknown" } };
}

export function themePreferenceKey(preference: ThemePreference): TranslationKey {
  switch (preference) {
    case "light":
      return "theme.light";
    case "system":
      return "theme.system";
    case "dark":
    default:
      return "theme.dark";
  }
}

export function themeNameKey(theme: Theme): TranslationKey {
  return theme.variant === "light" ? "theme.opencodeLight" : "theme.opencodeDark";
}

const pad2 = (value: number): string => String(value).padStart(2, "0");

export function formatLag(lagMs: number, counting: boolean): string {
  const ms = Math.max(0, Math.floor(lagMs));
  if (counting && ms >= 1000) return String(Math.round(ms / 1000));
  return (ms / 1000).toFixed(3);
}

export function formatConnectionTime(
  connectedMs: number,
  loggedInMs: number,
): string {
  const formatClock = (ms: number): string => {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  };
  return `${formatClock(connectedMs)} [${formatClock(loggedInMs)}]`;
}
