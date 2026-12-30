// selbstupdate des kompilierten binaries: download nahe der laufenden executable,
// groessen-/sha-256-pruefung, rechte setzen, atomarer tausch per rename. windows kann die
// laufende .exe nicht ersetzen/loeschen, aber umbenennen: aktuelle datei -> <exe>.old-<pid>-<hex>,
// staging an ihren platz; bei fehler zurueckbenennen. das backup bleibt auf windows bis
// prozessende gesperrt (aufraeumen beim start), auf posix sofort geloescht.

import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { UpdateError, errorMessage } from "./errors";
import { runWithTimeout } from "./http";
import {
  MAX_UPDATE_ASSET_SIZE,
  parseUpdateAsset,
  type UpdateAsset,
  type UpdatePlatform,
} from "./manifest";

export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 5 * 60 * 1000;
export const DEFAULT_RENAME_RETRY = { attempts: 20, delayMs: 10 } as const;

const BUSY_RENAME_CODES = new Set(["EPERM", "EACCES", "EBUSY", "ENOTEMPTY"]);

export interface RetryOptions {
  attempts: number;
  delayMs: number;
}

export interface SwapFs {
  renameSync(from: string, to: string): void;
  unlinkSync(path: string): void;
}

const DEFAULT_SWAP_FS: SwapFs = { renameSync, unlinkSync };

export interface SwapExecutableOptions {
  executablePath: string;
  stagingPath: string;
  retry?: Partial<RetryOptions>;
  fs?: SwapFs;
}

export interface InstallUpdateAssetOptions {
  executablePath: string;
  asset: UpdateAsset;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
  osPlatform?: NodeJS.Platform;
  retry?: Partial<RetryOptions>;
  fs?: SwapFs;
}

interface DownloadAssetOptions {
  stagingPath: string;
  asset: UpdateAsset;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}

export function isCompiledSpinshellBinary(main: string = Bun.main): boolean {
  return (
    /^\/\$bunfs(?:\/|$)/.test(main) ||
    /^[A-Za-z]:[\\/]~BUN(?:[\\/]|$)/i.test(main)
  );
}

export function expectedExecutableName(platform: UpdatePlatform): string {
  return platform === "windows-x64" ? "spinshell.exe" : "spinshell";
}

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function isBusyRenameError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && BUSY_RENAME_CODES.has(code);
}

function retryRename(
  fs: SwapFs,
  from: string,
  to: string,
  retry: RetryOptions,
): void {
  const attempts = Math.max(1, retry.attempts);
  for (let attempt = 0; ; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (!isBusyRenameError(error) || attempt + 1 >= attempts) throw error;
      sleepSync(retry.delayMs);
    }
  }
}

export function swapExecutable(options: SwapExecutableOptions): void {
  const fs = options.fs ?? DEFAULT_SWAP_FS;
  const retry: RetryOptions = {
    ...DEFAULT_RENAME_RETRY,
    ...options.retry,
  };
  const backupPath = `${options.executablePath}.old-${process.pid}-${randomBytes(4).toString("hex")}`;

  try {
    retryRename(fs, options.executablePath, backupPath, retry);
  } catch (error) {
    throw new UpdateError(
      "install",
      `Cannot replace executable: ${errorMessage(error)}`,
      { cause: error },
    );
  }

  try {
    retryRename(fs, options.stagingPath, options.executablePath, retry);
  } catch (error) {
    try {
      retryRename(fs, backupPath, options.executablePath, retry);
    } catch (rollbackError) {
      throw new UpdateError(
        "install",
        `Cannot replace executable and rollback failed: ${errorMessage(error)}`,
        { cause: rollbackError },
      );
    }
    throw new UpdateError(
      "install",
      `Cannot replace executable: ${errorMessage(error)}`,
      { cause: error },
    );
  }

  try {
    fs.unlinkSync(backupPath);
  } catch {
  }
}

async function downloadAndVerifyAsset(
  options: DownloadAssetOptions,
): Promise<void> {
  const { stagingPath, asset } = options;
  try {
    await runWithTimeout(
      { timeoutMs: options.timeoutMs, signal: options.signal },
      async (signal) => {
        let response: Response;
        try {
          response = await options.fetchImpl(asset.url, {
            method: "GET",
            headers: { accept: "application/octet-stream" },
            signal,
          });
        } catch (error) {
          if (signal.aborted) throw error;
          throw new UpdateError(
            "download",
            `Failed to download update: ${errorMessage(error)}`,
            { cause: error },
          );
        }
        if (!response.ok) {
          try {
            await response.body?.cancel();
          } catch {
          }
          throw new UpdateError(
            "download",
            `Update download failed (HTTP ${response.status})`,
          );
        }
        const body = response.body;
        if (!body) {
          throw new UpdateError("download", "Update download returned no body");
        }

        let fd: number;
        try {
          fd = openSync(stagingPath, "w", 0o600);
        } catch (error) {
          throw new UpdateError(
            "install",
            `Cannot create temporary update file: ${errorMessage(error)}`,
            { cause: error },
          );
        }

        const reader = body.getReader();
        const hash = createHash("sha256");
        let total = 0;
        try {
          for (;;) {
            let chunk: Awaited<ReturnType<typeof reader.read>>;
            try {
              chunk = await reader.read();
            } catch (error) {
              if (signal.aborted) throw error;
              throw new UpdateError(
                "download",
                `Update download interrupted: ${errorMessage(error)}`,
                { cause: error },
              );
            }
            if (chunk.done) break;
            const value = chunk.value;
            total += value.byteLength;
            if (total > asset.size) {
              try {
                await reader.cancel();
              } catch {
              }
              throw new UpdateError(
                "checksum",
                "Downloaded update size does not match manifest",
              );
            }
            hash.update(value);
            try {
              let offset = 0;
              while (offset < value.byteLength) {
                offset += writeSync(
                  fd,
                  value,
                  offset,
                  value.byteLength - offset,
                );
              }
            } catch (error) {
              throw new UpdateError(
                "install",
                `Cannot write temporary update file: ${errorMessage(error)}`,
                { cause: error },
              );
            }
          }
        } finally {
          try {
            reader.releaseLock();
          } catch {
          }
          try {
            closeSync(fd);
          } catch {
          }
        }

        if (total !== asset.size) {
          throw new UpdateError(
            "checksum",
            "Downloaded update size does not match manifest",
          );
        }
        const digest = hash.digest("hex").toLowerCase();
        if (digest !== asset.sha256) {
          throw new UpdateError(
            "checksum",
            "Downloaded update failed SHA-256 verification",
          );
        }
      },
    );
  } catch (error) {
    if (error instanceof UpdateError) throw error;
    const isAbort =
      error instanceof Error &&
      error.name === "AbortError";
    const reason = isAbort ? error.message : "";
    const message =
      reason === "Aborted"
        ? "Update download cancelled"
        : reason === "Timed out"
          ? "Update download timed out"
          : `Failed to download update: ${errorMessage(error)}`;
    throw new UpdateError("download", message, { cause: error });
  }
}

export async function installUpdateAsset(
  options: InstallUpdateAssetOptions,
): Promise<void> {
  const asset = parseUpdateAsset(options.asset);
  if (!asset) {
    throw new UpdateError("install", "Invalid update asset");
  }
  if (
    asset.size <= 0 ||
    asset.size > MAX_UPDATE_ASSET_SIZE ||
    !Number.isSafeInteger(asset.size)
  ) {
    throw new UpdateError("install", "Invalid update asset size");
  }
  const osPlatform = options.osPlatform ?? process.platform;
  const stagingPath = `${options.executablePath}.new-${process.pid}-${randomBytes(4).toString("hex")}`;

  try {
    await downloadAndVerifyAsset({
      stagingPath,
      asset,
      fetchImpl: options.fetchImpl ?? fetch,
      timeoutMs: options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
      signal: options.signal,
    });
    if (osPlatform !== "win32") {
      try {
        chmodSync(stagingPath, 0o755);
      } catch (error) {
        throw new UpdateError(
          "install",
          `Cannot mark update executable: ${errorMessage(error)}`,
          { cause: error },
        );
      }
    }
    try {
      swapExecutable({
        executablePath: options.executablePath,
        stagingPath,
        retry: options.retry,
        fs: options.fs,
      });
    } catch (error) {
      if (error instanceof UpdateError) throw error;
      throw new UpdateError(
        "install",
        `Cannot install update: ${errorMessage(error)}`,
        { cause: error },
      );
    }
  } catch (error) {
    try {
      rmSync(stagingPath, { force: true });
    } catch {
    }
    if (error instanceof UpdateError) throw error;
    throw new UpdateError(
      "install",
      `Cannot install update: ${errorMessage(error)}`,
      { cause: error },
    );
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function sweepStaleBackups(executablePath: string): void {
  const dir = dirname(executablePath);
  const base = basename(executablePath);
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  const backupPattern = new RegExp(
    `^${escapeRegExp(base)}\\.old-\\d+-[0-9a-f]+$`,
  );
  const stagingPattern = new RegExp(
    `^${escapeRegExp(base)}\\.new-\\d+-[0-9a-f]+$`,
  );
  const backups = entries.filter((name) => backupPattern.test(name));
  const staging = entries.filter((name) => stagingPattern.test(name));

  if (!existsSync(executablePath) && backups.length > 0) {
    const restoreCandidate = backups[0];
    if (restoreCandidate) {
      try {
        renameSync(join(dir, restoreCandidate), executablePath);
        backups.shift();
      } catch {
        return;
      }
    }
  }

  for (const name of backups) {
    try {
      rmSync(join(dir, name), { force: true });
    } catch {
    }
  }
  for (const name of staging) {
    try {
      rmSync(join(dir, name), { force: true });
    } catch {
    }
  }
}
