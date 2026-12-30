// lokale system-media-session als now-playing-quelle (windows smtc, linux mpris ueber
// playerctl). laeuft im TUI-prozess und ist damit unabhaengig davon, wo der daemon
// laeuft. alle fehler ausser einem abbruch fuehren zu null, damit /np auf spotify
// zurueckfaellt; es werden keine externen daten gesendet.

import { spawn } from "node:child_process";

const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_OUTPUT_BYTES = 64 * 1024;
const TITLE_SUFFIX = /\s+[-–—]\s+(?:YouTube(?:\s+Music)?)$/i;

export interface SystemMediaTrack {
  title: string;
  artist: string;
  paused: boolean;
}

export interface SystemMediaSession {
  title: string;
  artist: string;
  playing: boolean;
  appId?: string;
}

export interface SystemMediaRequestOptions {
  signal?: AbortSignal;
}

export interface SystemMediaNowPlaying {
  current(options?: SystemMediaRequestOptions): Promise<SystemMediaTrack | null>;
}

export interface SystemMediaCommandOptions {
  signal?: AbortSignal;
  timeoutMs: number;
}

export type SystemMediaCommandRunner = (
  command: string,
  args: readonly string[],
  options: SystemMediaCommandOptions,
) => Promise<string>;

export interface SystemMediaNowPlayingOptions {
  platform?: NodeJS.Platform;
  runner?: SystemMediaCommandRunner;
  timeoutMs?: number;
}

export function normalizeMediaText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeMediaTitle(value: unknown): string {
  const text = normalizeMediaText(value);
  const stripped = text.replace(TITLE_SUFFIX, "").trim();
  return stripped.length > 0 ? stripped : text;
}

export function normalizeMediaSession(raw: {
  title?: unknown;
  artist?: unknown;
  playing?: unknown;
  appId?: unknown;
}): SystemMediaSession | null {
  const title = normalizeMediaTitle(raw.title);
  if (title.length === 0) return null;
  const appId = normalizeMediaText(raw.appId);
  const session: SystemMediaSession = {
    title,
    artist: normalizeMediaText(raw.artist),
    playing: raw.playing === true,
  };
  if (appId.length > 0) session.appId = appId;
  return session;
}

export function parseWindowsMediaSessions(output: string): SystemMediaSession[] {
  const trimmed = output.trim();
  if (trimmed.length === 0) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const sessions: SystemMediaSession[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const session = normalizeMediaSession({
      title: record.title,
      artist: record.artist,
      playing: record.playing,
      appId: record.appId,
    });
    if (session) sessions.push(session);
  }
  return sessions;
}

export function parsePlayerctlMetadata(output: string): {
  title: string;
  artist: string;
} {
  const line = output.replace(/\r?\n$/, "");
  const tab = line.indexOf("\t");
  if (tab < 0) {
    return { title: normalizeMediaTitle(line), artist: "" };
  }
  return {
    title: normalizeMediaTitle(line.slice(tab + 1)),
    artist: normalizeMediaText(line.slice(0, tab)),
  };
}

export function selectSystemMediaSession(
  sessions: readonly SystemMediaSession[],
): SystemMediaSession | null {
  for (const session of sessions) {
    if (session.playing) return session;
  }
  return sessions[0] ?? null;
}

const WINDOWS_ENCODED_SCRIPT = Buffer.from(
  `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($operation, $resultType) {
  $task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($operation))
  $task.Wait(-1) | Out-Null
  $task.Result
}
$manager = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$sessions = $manager.GetSessions()
$results = @()
foreach ($session in $sessions) {
  try {
    $status = $session.GetPlaybackInfo().PlaybackStatus.ToString()
    if ($status -ne 'Playing' -and $status -ne 'Paused') { continue }
    $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    if ($null -eq $props) { continue }
    $title = $props.Title
    if ([string]::IsNullOrWhiteSpace($title)) { continue }
    $results += [pscustomobject]@{
      title = $title
      artist = $props.Artist
      playing = ($status -eq 'Playing')
      appId = $session.SourceAppUserModelId
    }
  } catch { continue }
}
ConvertTo-Json -InputObject @($results) -Compress -Depth 3
`,
  "utf16le",
).toString("base64");

function createAbortError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}

function runCommandDefault(
  command: string,
  args: readonly string[],
  options: SystemMediaCommandOptions,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const { signal, timeoutMs } = options;
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, [...args], {
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch (error) {
      reject(error instanceof Error ? error : new Error("spawn failed"));
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    function settle(error: Error | null): void {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (error) {
        child.stdout?.destroy();
        try {
          child.kill();
        } catch {
        }
        reject(error);
      } else {
        resolve(Buffer.concat(chunks).toString("utf8"));
      }
    }
    function onAbort(): void {
      settle(createAbortError());
    }
    timer = setTimeout(() => settle(new Error("command timed out")), timeoutMs);
    timer.unref?.();
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.on("data", (chunk: Buffer | string) => {
      const buffer =
        typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
      totalBytes += buffer.length;
      if (totalBytes > MAX_OUTPUT_BYTES) {
        settle(new Error("command output too large"));
        return;
      }
      chunks.push(buffer);
    });
    child.once("error", (error) => settle(error));
    child.once("close", (code) => {
      if (code === 0) settle(null);
      else settle(new Error(`command failed (${code ?? "unknown"})`));
    });
  });
}

async function queryWindowsSessions(
  runner: SystemMediaCommandRunner,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<SystemMediaSession[]> {
  const output = await runner(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      WINDOWS_ENCODED_SCRIPT,
    ],
    { signal, timeoutMs },
  );
  return parseWindowsMediaSessions(output);
}

async function queryPlayerctlSessions(
  runner: SystemMediaCommandRunner,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<SystemMediaSession[]> {
  const listed = await runner("playerctl", ["-l"], { signal, timeoutMs });
  const names = listed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const sessions: SystemMediaSession[] = [];
  for (const name of names) {
    if (signal?.aborted) throw createAbortError();
    try {
      const status = (
        await runner("playerctl", ["-p", name, "status"], { signal, timeoutMs })
      ).trim().toLowerCase();
      if (status !== "playing" && status !== "paused") continue;
      const metadata = await runner(
        "playerctl",
        ["-p", name, "metadata", "--format", "{{artist}}\t{{title}}"],
        { signal, timeoutMs },
      );
      const parsed = parsePlayerctlMetadata(metadata);
      if (parsed.title.length === 0) continue;
      sessions.push({ ...parsed, playing: status === "playing" });
    } catch {
      if (signal?.aborted) throw createAbortError();
    }
  }
  return sessions;
}

export function createSystemNowPlaying(
  options: SystemMediaNowPlayingOptions = {},
): SystemMediaNowPlaying {
  const platform = options.platform ?? process.platform;
  const runner = options.runner ?? runCommandDefault;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return {
    async current(
      request: SystemMediaRequestOptions = {},
    ): Promise<SystemMediaTrack | null> {
      const signal = request.signal;
      if (signal?.aborted) throw createAbortError();
      let sessions: SystemMediaSession[];
      try {
        if (platform === "win32") {
          sessions = await queryWindowsSessions(runner, signal, timeoutMs);
        } else if (platform === "linux") {
          sessions = await queryPlayerctlSessions(runner, signal, timeoutMs);
        } else {
          return null;
        }
      } catch {
        if (signal?.aborted) throw createAbortError();
        return null;
      }
      if (signal?.aborted) throw createAbortError();
      const selected = selectSystemMediaSession(sessions);
      if (!selected) return null;
      return {
        title: selected.title,
        artist: selected.artist,
        paused: !selected.playing,
      };
    },
  };
}
