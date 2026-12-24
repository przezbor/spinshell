// lokaler ipc-endpunkt des daemons je konfigurationsverzeichnis: windows nutzt eine
// named pipe, unix einen socket neben settings.json; zu lange unix-socket-pfade fallen
// auf einen gehashten pfad im temp-verzeichnis zurueck.

import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { defaultConfigDir } from "../app/persistence";

const MAX_UNIX_SOCKET_PATH_BYTES = 100;

function endpointHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

export interface DaemonEndpointContext {
  configDir?: string;
  platform?: NodeJS.Platform;
  tmpDir?: string;
}

export function resolveDaemonEndpoint(context: DaemonEndpointContext = {}): string {
  const configDir = context.configDir ?? defaultConfigDir();
  const platform = context.platform ?? process.platform;

  if (platform === "win32") {
    const normalized = resolve(configDir).replace(/\\/g, "/").toLowerCase();
    return `\\\\.\\pipe\\spinshell-${endpointHash(normalized)}`;
  }

  const preferred = join(configDir, "daemon.sock");
  if (Buffer.byteLength(preferred, "utf8") <= MAX_UNIX_SOCKET_PATH_BYTES) {
    return preferred;
  }
  const fallbackBase = context.tmpDir ?? tmpdir();
  return join(
    fallbackBase,
    `spinshell-${endpointHash(resolve(configDir))}.sock`,
  );
}
