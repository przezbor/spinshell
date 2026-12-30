#!/usr/bin/env bun
// build immer ueber bun.build mit dem solid-plugin; die bun-cli wendet den
// solid-transform nicht an und erzeugt ein zur laufzeit abstuerzendes binary.

import solidPlugin from "@opentui/solid/bun-plugin";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { RELEASE_REPOSITORY } from "../src/update/manifest";
import {
  ALL_PLATFORMS,
  PLATFORMS,
  currentPlatform,
  isPlatformName,
  type PlatformName,
} from "./platforms";

interface BuildArgs {
  platforms: PlatformName[];
  outdir: string;
}

function parseArgs(argv: readonly string[]): BuildArgs {
  const selected: PlatformName[] = [];
  let all = false;
  let outdir = "dist";

  for (const arg of argv) {
    if (arg === "--all") {
      all = true;
      continue;
    }
    if (arg.startsWith("--platform=")) {
      const value = arg.slice("--platform=".length);
      if (!isPlatformName(value)) {
        throw new Error(
          `Unbekannte Plattform "${value}". Erlaubt: ${ALL_PLATFORMS.join(", ")}`,
        );
      }
      if (!selected.includes(value)) selected.push(value);
      continue;
    }
    if (arg.startsWith("--outdir=")) {
      outdir = arg.slice("--outdir=".length);
      continue;
    }
    throw new Error(`Unbekanntes Argument: ${arg}`);
  }

  return {
    platforms: all
      ? ALL_PLATFORMS
      : selected.length > 0
        ? selected
        : [currentPlatform()],
    outdir,
  };
}

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function writeText(path: string, content: string, mode?: number): void {
  writeFileSync(path, content, "utf8");
  if (mode !== undefined && process.platform !== "win32") {
    chmodSync(path, mode);
  }
}

function readPackageVersion(): string {
  const path = join(import.meta.dir, "..", "package.json");
  const parsed = JSON.parse(readFileSync(path, "utf8")) as { version?: unknown };
  if (typeof parsed.version !== "string" || parsed.version === "") {
    throw new Error(`Keine Version in ${path}`);
  }
  return parsed.version;
}

function readSpotifyClientId(): string {
  const value = process.env["SPOTIFY_CLIENT_ID"]?.trim() ?? "";
  if (value.length === 0) {
    console.warn(
      "! SPOTIFY_CLIENT_ID ist nicht gesetzt; /np bleibt in den Builds unkonfiguriert.",
    );
  }
  return value;
}

function windowsSetupName(version: string): string {
  return `spinshell-${version}-windows-x64-setup.exe`;
}

function findIscc(): string | null {
  const fromEnv = process.env.INNO_SETUP_ISCC;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const candidates = [
    join(
      process.env.LOCALAPPDATA ?? "",
      "Programs",
      "Inno Setup 6",
      "ISCC.exe",
    ),
    join(process.env["ProgramFiles(x86)"] ?? "", "Inno Setup 6", "ISCC.exe"),
    join(process.env.ProgramFiles ?? "", "Inno Setup 6", "ISCC.exe"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return Bun.which("iscc");
}

function buildWindowsInstaller(
  platform: PlatformName,
  outDir: string,
  version: string,
): string | null {
  if (process.platform !== "win32") {
    console.warn(
      `! ${platform}: Windows-Installer wird nur auf Windows gebaut (ISCC nicht verfuegbar)`,
    );
    return null;
  }
  const iscc = findIscc();
  if (!iscc) {
    throw new Error(
      "Inno Setup (ISCC.exe) nicht gefunden. Installation: winget install --id JRSoftware.InnoSetup -e (oder INNO_SETUP_ISCC setzen)",
    );
  }
  const script = resolve(import.meta.dir, "installer.iss");
  const result = Bun.spawnSync({
    cmd: [
      iscc,
      `/DMyAppVersion=${version}`,
      `/DMySourceDir=${outDir}`,
      `/O${outDir}`,
      script,
    ],
    stdout: "inherit",
    stderr: "inherit",
  });
  if (result.exitCode !== 0) {
    throw new Error(`Inno Setup fuer ${platform} fehlgeschlagen (Exit ${result.exitCode})`);
  }
  const setup = join(outDir, windowsSetupName(version));
  if (!existsSync(setup)) {
    throw new Error(`Inno Setup hat keinen Installer erzeugt: ${setup}`);
  }
  return setup;
}

function writeSetupFiles(
  platform: PlatformName,
  outDir: string,
  version: string,
): void {
  const releaseUrl = `https://github.com/${RELEASE_REPOSITORY}/releases/tag/v${version}`;
  if (platform.startsWith("windows")) {
    writeText(
      join(outDir, "README.txt"),
      [
        "spinshell - Windows x64",
        "=======================",
        "",
        `Install:    run ${windowsSetupName(version)}`,
        "            installs to %LOCALAPPDATA%\\Programs\\spinshell\\ and adds",
        "            that directory to your user PATH (no admin rights needed).",
        "Start:      open a new terminal and run: spinshell",
        "Uninstall:  Windows Settings > Apps, or run unins000.exe in the",
        "            installation directory.",
        "",
        `Custom install directory: ${windowsSetupName(version)} /DIR=C:\\Tools\\spinshell`,
        `Silent install:           ${windowsSetupName(version)} /VERYSILENT`,
        "",
        "License:    GNU GPL v3 (GPL-3.0-only); see LICENSE.",
        `Source:     ${releaseUrl}`,
        `            (spinshell-${version}-source.tar.gz in Releases)`,
        "",
        "Options:",
        "  spinshell --help      show help",
        "  spinshell --version   print the version",
        "",
      ].join("\r\n"),
    );
    return;
  }

  const shWrapper = (flag: string): string =>
    ["#!/bin/sh", "set -eu", 'DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)', `exec "$DIR/spinshell" ${flag} "$@"`, ""].join("\n");
  writeText(join(outDir, "install.sh"), shWrapper("--install"), 0o755);
  writeText(join(outDir, "uninstall.sh"), shWrapper("--uninstall"), 0o755);
  writeText(
    join(outDir, "README.txt"),
    [
      "spinshell - Linux",
      "=================",
      "",
      "Install:    ./install.sh (or: ./spinshell --install)",
      "            copies the binary to ~/.local/bin/spinshell (mode 0755).",
      "Start:      run: spinshell",
      "Uninstall:  ./uninstall.sh (or: spinshell --uninstall)",
      "",
      "Custom install directory: ./install.sh --dir=/opt/spinshell/bin",
      "",
      "License:    GNU GPL v3 (GPL-3.0-only); see LICENSE.",
      `Source:     ${releaseUrl}`,
      `            (spinshell-${version}-source.tar.gz in Releases)`,
      "",
      "Options:",
      "  spinshell --help      show help",
      "  spinshell --version   print the version",
      "",
    ].join("\n"),
    0o644,
  );
}

async function buildOne(
  platform: PlatformName,
  outdir: string,
  version: string,
  spotifyClientId: string,
): Promise<void> {
  const spec = PLATFORMS[platform];
  const outDir = resolve(outdir, platform);
  const outfile = resolve(outDir, spec.exeName);
  mkdirSync(outDir, { recursive: true });
  copyFileSync(
    resolve(import.meta.dir, "..", "LICENSE"),
    join(outDir, "LICENSE"),
  );

  const result = await Bun.build({
    entrypoints: [resolve(import.meta.dir, "..", "src/index.tsx")],
    target: "bun",
    minify: true,
    sourcemap: "none",
    plugins: [solidPlugin],
    define: {
      __SPINSHELL_SPOTIFY_CLIENT_ID__: JSON.stringify(spotifyClientId),
    },
    compile: {
      target: spec.bunTarget as Bun.Build.CompileTarget,
      outfile,
      ...(platform.startsWith("windows")
        ? {
            windows: {
              icon: resolve(
                import.meta.dir,
                "..",
                "assets",
                "spinshell.ico",
              ),
              title: "spinshell",
              publisher: "xeno",
              version: `${version}.0`,
              description:
                "spinshell – terminal chat client for Spinchat (spin.de and spinchat.com)",
              copyright: "© xeno",
            },
          }
        : {}),
      // beim build keine bunfig.toml oder .env aus dem arbeitsverzeichnis laden:
      // fremde preloads oder umgebungsvariablen wuerden das binary beeinflussen.
      autoloadBunfig: false,
      autoloadDotenv: false,
    },
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error(`Build für ${platform} fehlgeschlagen`);
  }
  if (!existsSync(outfile)) {
    throw new Error(`Build für ${platform} hat kein Binary erzeugt: ${outfile}`);
  }
  writeSetupFiles(platform, outDir, version);
  console.log(
    `✓ ${platform}: ${relative(process.cwd(), outfile)} (${formatSize(statSync(outfile).size)})`,
  );
  if (platform.startsWith("windows")) {
    const setup = buildWindowsInstaller(platform, outDir, version);
    if (setup) {
      console.log(
        `✓ ${platform}: ${relative(process.cwd(), setup)} (${formatSize(statSync(setup).size)})`,
      );
    }
  }
}

const args = parseArgs(process.argv.slice(2));
const version = readPackageVersion();
const spotifyClientId = readSpotifyClientId();
for (const platform of args.platforms) {
  await buildOne(platform, args.outdir, version, spotifyClientId);
}
console.log("Fertig. Installation auf dem Zielsystem: setup.exe (Windows) bzw. install.sh (Linux).");
