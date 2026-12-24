// url validieren und als einzelnes argument direkt an das systemprogramm uebergeben
// (keine shell, keine interpolation), damit nicks mit sonderzeichen keine befehle
// einschleusen koennen.

import { spawn } from "node:child_process";

export type BrowserOpener = (url: string) => Promise<void> | void;

export interface BrowserLaunchCommand {
  command: string;
  args: string[];
}

export function browserLaunchCommand(
  url: string,
  platform: string = process.platform,
): BrowserLaunchCommand {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Invalid browser URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Unsupported browser URL protocol");
  }
  if (platform === "win32") {
    return {
      command: "rundll32.exe",
      args: ["url.dll,FileProtocolHandler", url],
    };
  }
  if (platform === "darwin") {
    return { command: "open", args: [url] };
  }
  return { command: "xdg-open", args: [url] };
}

export function openExternalBrowser(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let launch: BrowserLaunchCommand;
    try {
      launch = browserLaunchCommand(url);
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve();
    };
    let child;
    try {
      child = spawn(launch.command, launch.args, {
        shell: false,
        stdio: "ignore",
        windowsHide: true,
      });
    } catch (error) {
      finish(error instanceof Error ? error : new Error("Browser launch failed"));
      return;
    }
    child.once("error", (error) => finish(error));
    child.once("exit", (code) => {
      if (code === 0) finish();
      else finish(new Error(`Browser launch failed (${code ?? "unknown"})`));
    });
  });
}
