// update-dienst: manifest abfragen, plattform-asset waehlen, kompiliertes binary
// installieren; keine retries, timeout, jede pruefung laedt das manifest frisch (kein cache),
// installation nur fuer das kompilierte spinshell-binary mit standard-dateinamen.

import { rmSync } from "node:fs";
import { basename, join } from "node:path";
import packageJson from "../../package.json";
import { defaultConfigDir } from "../app/persistence";
import { UpdateError, errorMessage, isUpdateError } from "./errors";
import { runWithTimeout } from "./http";
import {
  expectedExecutableName,
  installUpdateAsset,
  isCompiledSpinshellBinary,
  sweepStaleBackups,
  type RetryOptions,
} from "./install";
import {
  UPDATE_URL_ENV,
  isValidHttpsUrl,
  parseUpdateAsset,
  parseUpdateManifest,
  platformForRuntime,
  resolveUpdateManifestUrl,
  selectUpdateAsset,
  type UpdateAsset,
  type UpdateManifest,
  type UpdatePlatform,
} from "./manifest";
import { parseVersion, isNewerVersion } from "./version";

export const DEFAULT_CHECK_TIMEOUT_MS = 8_000;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_MANIFEST_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
  }
}

async function readLimitedManifestText(response: Response): Promise<string> {
  const body = response.body;
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_MANIFEST_BYTES) {
        throw new UpdateError("check", "Update manifest is too large");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export interface AvailableUpdate {
  version: string;
  asset: UpdateAsset;
}

export interface UpdateCheckOptions {
  signal?: AbortSignal;
}

export interface UpdateInstallOptions {
  signal?: AbortSignal;
}

export interface UpdateService {
  check(options?: UpdateCheckOptions): Promise<AvailableUpdate | null>;
  install(update: AvailableUpdate, options?: UpdateInstallOptions): Promise<void>;
  cleanup?(): void;
}

export interface UpdateServiceOptions {
  manifestUrl?: string;
  fetchImpl?: typeof fetch;
  currentVersion?: string;
  platform?: UpdatePlatform | null;
  execPath?: string;
  isCompiled?: boolean;
  checkTimeoutMs?: number;
  downloadTimeoutMs?: number;
  retry?: Partial<RetryOptions>;
}

export function createUpdateService(
  options: UpdateServiceOptions = {},
): UpdateService {
  const manifestUrl = options.manifestUrl ?? resolveUpdateManifestUrl();
  const fetchImpl = options.fetchImpl ?? fetch;
  const currentVersion = options.currentVersion ?? packageJson.version;
  const platform =
    options.platform === undefined
      ? platformForRuntime()
      : options.platform;
  const execPath = options.execPath ?? process.execPath;
  const compiled = options.isCompiled ?? isCompiledSpinshellBinary();
  const checkTimeoutMs = options.checkTimeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
  const downloadTimeoutMs =
    options.downloadTimeoutMs ?? 5 * 60 * 1000;

  const resolveAvailable = (
    manifest: UpdateManifest,
  ): AvailableUpdate | null => {
    if (!platform) return null;
    if (!isNewerVersion(manifest.version, currentVersion)) return null;
    const asset = selectUpdateAsset(manifest, platform);
    if (!asset) return null;
    return { version: manifest.version, asset };
  };

  const fetchManifest = async (
    signal?: AbortSignal,
  ): Promise<UpdateManifest> => {
    if (!isValidHttpsUrl(manifestUrl)) {
      throw new UpdateError("check", "Update manifest URL must be HTTPS");
    }
    try {
      return await runWithTimeout(
        { timeoutMs: checkTimeoutMs, signal },
        async (requestSignal) => {
          let currentUrl = manifestUrl;
          let response: Response | null = null;
          for (let redirects = 0; ;) {
            let nextResponse: Response;
            try {
              nextResponse = await fetchImpl(currentUrl, {
                method: "GET",
                headers: { accept: "application/json" },
                redirect: "manual",
                signal: requestSignal,
              });
            } catch (error) {
              if (requestSignal.aborted) throw error;
              throw new UpdateError(
                "check",
                `Could not fetch update manifest: ${errorMessage(error)}`,
                { cause: error },
              );
            }
            if (REDIRECT_STATUSES.has(nextResponse.status)) {
              const location = nextResponse.headers.get("location");
              await cancelResponseBody(nextResponse);
              if (!location || redirects >= MAX_MANIFEST_REDIRECTS) {
                throw new UpdateError(
                  "check",
                  "Update manifest redirect is invalid",
                );
              }
              let resolved: URL;
              try {
                resolved = new URL(location, currentUrl);
              } catch {
                throw new UpdateError(
                  "check",
                  "Update manifest redirect is invalid",
                );
              }
              if (!isValidHttpsUrl(resolved.toString())) {
                throw new UpdateError(
                  "check",
                  "Update manifest redirect must be HTTPS",
                );
              }
              redirects++;
              currentUrl = resolved.toString();
              continue;
            }
            response = nextResponse;
            break;
          }
          if (!response.ok) {
            await cancelResponseBody(response);
            throw new UpdateError(
              "check",
              `Update manifest request failed (HTTP ${response.status})`,
            );
          }
          const contentLength = response.headers.get("content-length");
          if (contentLength !== null) {
            const length = Number(contentLength);
            if (Number.isFinite(length) && length > MAX_MANIFEST_BYTES) {
              await cancelResponseBody(response);
              throw new UpdateError("check", "Update manifest is too large");
            }
          }
          let text: string;
          try {
            text = await readLimitedManifestText(response);
          } catch (error) {
            if (requestSignal.aborted) throw error;
            if (error instanceof UpdateError) throw error;
            throw new UpdateError(
              "check",
              `Could not read update manifest: ${errorMessage(error)}`,
              { cause: error },
            );
          }
          let raw: unknown;
          try {
            raw = JSON.parse(text);
          } catch (error) {
            throw new UpdateError(
              "check",
              "Update manifest is not valid JSON",
              { cause: error },
            );
          }
          const manifest = parseUpdateManifest(raw);
          if (!manifest) {
            throw new UpdateError("check", "Update manifest is invalid");
          }
          return manifest;
        },
      );
    } catch (error) {
      if (error instanceof UpdateError) throw error;
      const isAbort = error instanceof Error && error.name === "AbortError";
      const reason = isAbort ? error.message : "";
      const message =
        reason === "Aborted"
          ? "Update check cancelled"
          : reason === "Timed out"
            ? "Update check timed out"
            : `Could not check for updates: ${errorMessage(error)}`;
      throw new UpdateError("check", message, { cause: error });
    }
  };

  const check = async (
    checkOptions: UpdateCheckOptions = {},
  ): Promise<AvailableUpdate | null> => {
    const manifest = await fetchManifest(checkOptions.signal);
    return resolveAvailable(manifest);
  };

  const requireInstallPlatform = (): UpdatePlatform => {
    if (!compiled) {
      throw new UpdateError(
        "not-supported",
        "Self-update requires the compiled spinshell binary",
      );
    }
    if (!platform) {
      throw new UpdateError(
        "not-supported",
        "Self-update is not supported on this platform",
      );
    }
    const expected = expectedExecutableName(platform);
    const actual = basename(execPath);
    const matches =
      platform === "windows-x64"
        ? actual.toLowerCase() === expected.toLowerCase()
        : actual === expected;
    if (!matches) {
      throw new UpdateError(
        "not-supported",
        "Self-update requires the standard executable name",
      );
    }
    return platform;
  };

  const install = async (
    update: AvailableUpdate,
    installOptions: UpdateInstallOptions = {},
  ): Promise<void> => {
    const targetPlatform = requireInstallPlatform();
    if (parseVersion(update.version) === null) {
      throw new UpdateError("install", "Invalid update version");
    }
    const asset = parseUpdateAsset(update.asset);
    if (!asset) {
      throw new UpdateError("install", "Invalid update asset");
    }
    try {
      await installUpdateAsset({
        executablePath: execPath,
        asset,
        fetchImpl,
        timeoutMs: downloadTimeoutMs,
        signal: installOptions.signal,
        osPlatform: targetPlatform === "windows-x64" ? "win32" : "linux",
        retry: options.retry,
      });
    } catch (error) {
      if (isUpdateError(error)) throw error;
      throw new UpdateError(
        "install",
        `Cannot install update: ${errorMessage(error)}`,
        { cause: error },
      );
    }
  };

  const cleanup = (): void => {
    try {
      rmSync(join(defaultConfigDir(), "update.json"), { force: true });
    } catch {
    }
    if (!compiled || !platform) return;
    const expected = expectedExecutableName(platform);
    const actual = basename(execPath);
    const matches =
      platform === "windows-x64"
        ? actual.toLowerCase() === expected.toLowerCase()
        : actual === expected;
    if (!matches) return;
    try {
      sweepStaleBackups(execPath);
    } catch {
    }
  };

  return { check, install, cleanup };
}

export function createDefaultUpdateService(
  options: UpdateServiceOptions = {},
): UpdateService | null {
  const compiled = options.isCompiled ?? isCompiledSpinshellBinary();
  const envOverride =
    options.manifestUrl !== undefined ||
    (process.env[UPDATE_URL_ENV]?.trim() ?? "").length > 0;
  if (!compiled && !envOverride) return null;
  return createUpdateService({
    ...options,
    manifestUrl: options.manifestUrl ?? resolveUpdateManifestUrl(),
    isCompiled: compiled,
  });
}
