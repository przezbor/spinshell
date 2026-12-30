// update-manifest (latest.json) und plattformzuordnung. format: { version, assets: {
// "windows-x64": { url, sha256, size }, ... } }. nur https-asset-urls, sha-256 in hex
// und positive begrenzte groesse akzeptieren; unbekannte plattform-eintraege ignorieren.

import { parseVersion } from "./version";

export const UPDATE_PLATFORMS = [
  "windows-x64",
  "linux-x64",
  "linux-arm64",
] as const;

export type UpdatePlatform = (typeof UPDATE_PLATFORMS)[number];

export const MAX_UPDATE_ASSET_SIZE = 512 * 1024 * 1024;
export const UPDATE_URL_ENV = "SPINSHELL_UPDATE_URL";
export const RELEASE_REPOSITORY = "przezbor/spinshell";
export const DEFAULT_UPDATE_MANIFEST_URL = `https://github.com/${RELEASE_REPOSITORY}/releases/latest/download/latest.json`;

export interface UpdateAsset {
  url: string;
  sha256: string;
  size: number;
}

export interface UpdateManifest {
  version: string;
  assets: Partial<Record<UpdatePlatform, UpdateAsset>>;
}

export function isUpdatePlatform(value: unknown): value is UpdatePlatform {
  return (
    typeof value === "string" &&
    (UPDATE_PLATFORMS as readonly string[]).includes(value)
  );
}

export function isValidHttpsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.hostname.length > 0
  );
}

export function parseUpdateAsset(value: unknown): UpdateAsset | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const source = value as Record<string, unknown>;
  const url = source["url"];
  const sha256 = source["sha256"];
  const size = source["size"];
  if (
    typeof url !== "string" ||
    !isValidHttpsUrl(url) ||
    typeof sha256 !== "string" ||
    !/^[0-9a-fA-F]{64}$/.test(sha256) ||
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > MAX_UPDATE_ASSET_SIZE
  ) {
    return null;
  }
  return { url, sha256: sha256.toLowerCase(), size };
}

export function parseUpdateManifest(value: unknown): UpdateManifest | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const source = value as Record<string, unknown>;
  const version = source["version"];
  if (typeof version !== "string" || parseVersion(version) === null) {
    return null;
  }
  const assetsRaw = source["assets"];
  if (
    typeof assetsRaw !== "object" ||
    assetsRaw === null ||
    Array.isArray(assetsRaw)
  ) {
    return null;
  }
  const assetsRecord = assetsRaw as Record<string, unknown>;
  const assets: Partial<Record<UpdatePlatform, UpdateAsset>> = {};
  for (const platform of UPDATE_PLATFORMS) {
    if (!Object.prototype.hasOwnProperty.call(assetsRecord, platform)) continue;
    const asset = parseUpdateAsset(assetsRecord[platform]);
    if (!asset) return null;
    assets[platform] = asset;
  }
  return { version, assets };
}

export function selectUpdateAsset(
  manifest: UpdateManifest,
  platform: UpdatePlatform,
): UpdateAsset | null {
  return manifest.assets[platform] ?? null;
}

export function platformForRuntime(
  platform: string = process.platform,
  arch: string = process.arch,
): UpdatePlatform | null {
  if (platform === "win32" && arch === "x64") return "windows-x64";
  if (platform === "linux" && arch === "x64") return "linux-x64";
  if (platform === "linux" && arch === "arm64") return "linux-arm64";
  return null;
}

export function resolveUpdateManifestUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const override = env[UPDATE_URL_ENV]?.trim();
  return override && override.length > 0
    ? override
    : DEFAULT_UPDATE_MANIFEST_URL;
}
