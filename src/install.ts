
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const EXE_STEM = "spinshell";

export type InstallAction = "install" | "uninstall";

export function defaultInstallDir(): string {
  return join(homedir(), ".local", "bin");
}

function isCompiledBinary(): boolean {
  return /^\/\$bunfs\//.test(Bun.main);
}

function dirOnUnixPath(dir: string): boolean {
  const normalized = dir.replace(/\/+$/, "");
  const entries = (process.env.PATH ?? "")
    .split(":")
    .map((entry) => entry.replace(/\/+$/, ""));
  return entries.includes(normalized);
}

function formatPath(dir: string): string {
  const home = homedir();
  return dir.startsWith(home) ? `~${dir.slice(home.length)}` : dir;
}

function install(source: string, destDir: string): void {
  const dest = join(destDir, EXE_STEM);
  mkdirSync(destDir, { recursive: true });
  copyFileSync(source, dest);
  chmodSync(dest, 0o755);
  console.log(`✓ installed: ${formatPath(dest)}`);

  if (dirOnUnixPath(destDir)) {
    console.log("  Run `spinshell` in a terminal.");
  } else {
    const display = formatPath(destDir);
    console.log(`! ${display} is not on PATH. Add it to your shell configuration:`);
    console.log(`  export PATH="${display}:$PATH"`);
  }
}

function uninstall(destDir: string): void {
  const dest = join(destDir, EXE_STEM);
  if (existsSync(dest)) {
    rmSync(dest, { force: true });
    console.log(`✓ removed: ${formatPath(dest)}`);
  } else {
    console.log(`  not present: ${formatPath(dest)}`);
  }

  if (existsSync(destDir) && readdirSync(destDir).length === 0) {
    rmSync(destDir, { recursive: true, force: true });
  }
}

export function runInstallAction(
  action: InstallAction,
  dir: string | null,
  source: string = process.execPath,
): number {
  if (process.platform === "win32") {
    console.error(
      "spinshell: on Windows install and uninstall with the setup installer (spinshell-<version>-setup.exe / Settings > Apps)",
    );
    return 1;
  }
  const destDir = dir ? resolve(dir) : resolve(defaultInstallDir());
  try {
    if (action === "install") {
      if (!isCompiledBinary()) {
        throw new Error(
          "self-install requires the compiled spinshell binary (run `bun run build` and start dist/<platform>/spinshell --install)",
        );
      }
      install(source, destDir);
    } else {
      uninstall(destDir);
    }
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`spinshell: ${message}`);
    return 1;
  }
}
