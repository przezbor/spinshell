// persistente spotify-tokens in separater datei neben settings.json: nie in settings
// oder logs. datei mit rechten 0600 atomar ueber eine temporaere datei ersetzen;
// fehler still ignorieren, ungueltige/unvollstaendige inhalte wie fehlende tokens behandeln.

import {
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type {
  SpotifyTokenStore,
  SpotifyTokens,
} from "../spotify/nowPlaying";
import {
  defaultConfigDir,
  type SettingsPathContext,
} from "./persistence";

export function defaultSpotifyTokenPath(
  context: SettingsPathContext = {},
): string {
  return join(defaultConfigDir(context), "spotify-token.json");
}

export function parseSpotifyTokens(value: unknown): SpotifyTokens | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const source = value as Record<string, unknown>;
  const accessToken = source["accessToken"];
  const refreshToken = source["refreshToken"];
  const expiresAt = source["expiresAt"];
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    return null;
  }
  if (typeof refreshToken !== "string" || refreshToken.length === 0) {
    return null;
  }
  if (
    typeof expiresAt !== "number" ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= 0
  ) {
    return null;
  }
  return { accessToken, refreshToken, expiresAt };
}

export function parseSpotifyTokensJson(text: string): SpotifyTokens | null {
  try {
    return parseSpotifyTokens(JSON.parse(text));
  } catch {
    return null;
  }
}

export function serializeSpotifyTokens(tokens: SpotifyTokens): string {
  return `${JSON.stringify(
    {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
    },
    null,
    2,
  )}\n`;
}

let tempCounter = 0;

export function createFileSpotifyTokenStore(
  path: string = defaultSpotifyTokenPath(),
): SpotifyTokenStore {
  return {
    load(): SpotifyTokens | null {
      try {
        return parseSpotifyTokensJson(readFileSync(path, "utf8"));
      } catch {
        return null;
      }
    },
    save(tokens: SpotifyTokens): void {
      const valid = parseSpotifyTokens(tokens);
      if (!valid) return;
      let tmpPath: string | null = null;
      try {
        mkdirSync(dirname(path), { recursive: true });
        tempCounter += 1;
        tmpPath = `${path}.${process.pid}.${tempCounter}.tmp`;
        writeFileSync(tmpPath, serializeSpotifyTokens(valid), {
          encoding: "utf8",
          mode: 0o600,
        });
        renameSync(tmpPath, path);
        tmpPath = null;
      } catch {
        if (tmpPath !== null) {
          try {
            unlinkSync(tmpPath);
          } catch {
          }
        }
      }
    },
    clear(): void {
      try {
        unlinkSync(path);
      } catch {
      }
    },
  };
}
