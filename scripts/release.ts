#!/usr/bin/env bun
// asset-urls zeigen fest auf tag v<version>, damit ein gecachtes manifest
// nicht auf ein spaeteres release zeigt.

import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import {
  MAX_UPDATE_ASSET_SIZE,
  RELEASE_REPOSITORY,
  parseUpdateManifest,
  type UpdateAsset,
  type UpdateManifest,
} from "../src/update/manifest";
import { parseVersion } from "../src/update/version";
import { ALL_PLATFORMS, PLATFORMS, type PlatformName } from "./platforms";
import { writeSourceArchive } from "./sourceArchive";

interface ReleaseArgs {
  outdir: string;
  releaseDir: string;
  baseUrl: string;
}

function defaultReleaseBaseUrl(): string {
  return `https://github.com/${RELEASE_REPOSITORY}/releases/download`;
}

function normalizeBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Ungültige Base-URL: ${value}`);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`Base-URL muss HTTPS ohne Zugangsdaten sein: ${value}`);
  }
  return value.replace(/\/+$/, "");
}

function parseArgs(argv: readonly string[]): ReleaseArgs {
  let outdir = "dist";
  let releaseDir = join("dist", "release");
  let baseUrl = defaultReleaseBaseUrl();

  for (const arg of argv) {
    if (arg.startsWith("--outdir=")) {
      outdir = arg.slice("--outdir=".length);
      continue;
    }
    if (arg.startsWith("--release-dir=")) {
      releaseDir = arg.slice("--release-dir=".length);
      continue;
    }
    if (arg.startsWith("--base-url=")) {
      baseUrl = normalizeBaseUrl(arg.slice("--base-url=".length));
      continue;
    }
    throw new Error(`Unbekanntes Argument: ${arg}`);
  }

  return { outdir, releaseDir, baseUrl };
}

function readPackageVersion(): string {
  const path = join(import.meta.dir, "..", "package.json");
  const parsed = JSON.parse(readFileSync(path, "utf8")) as {
    version?: unknown;
  };
  if (typeof parsed.version !== "string" || parsed.version === "") {
    throw new Error(`Keine Version in ${path}`);
  }
  return parsed.version;
}

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function releaseAssetName(
  platform: PlatformName,
  version: string,
): string {
  const extension = PLATFORMS[platform].exeName.endsWith(".exe")
    ? ".exe"
    : "";
  return `spinshell-${version}-${platform}-binary${extension}`;
}

function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function cleanReleaseArtifacts(releaseDir: string): void {
  if (!existsSync(releaseDir)) return;
  for (const name of readdirSync(releaseDir)) {
    if (
      name !== "latest.json" &&
      !/^spinshell-.+-(?:windows-x64(?:-(?:binary|setup))?\.exe|linux-(?:x64|arm64)(?:-binary)?|source\.tar\.gz)$/.test(
        name,
      )
    ) {
      continue;
    }
    const path = join(releaseDir, name);
    try {
      if (statSync(path).isFile()) unlinkSync(path);
    } catch {
    }
  }
}

const args = parseArgs(process.argv.slice(2));
const version = readPackageVersion();
if (parseVersion(version) === null) {
  throw new Error(`package.json enthält keine gültige SemVer-Version: ${version}`);
}

const outDir = resolve(args.outdir);
const releaseDir = resolve(args.releaseDir);
const tag = `v${version}`;
const assets: Partial<Record<PlatformName, UpdateAsset>> = {};
const missing: PlatformName[] = [];
const sources: Partial<Record<PlatformName, string>> = {};

for (const platform of ALL_PLATFORMS) {
  const source = resolve(outDir, platform, PLATFORMS[platform].exeName);
  if (!existsSync(source)) {
    missing.push(platform);
    continue;
  }
  const stat = statSync(source);
  if (!stat.isFile()) {
    throw new Error(`Kein Binary: ${source}`);
  }
  if (stat.size <= 0 || stat.size > MAX_UPDATE_ASSET_SIZE) {
    throw new Error(
      `Binary-Größe außerhalb des Update-Limits (${stat.size} Bytes): ${source}`,
    );
  }
  sources[platform] = source;
}

if (Object.keys(sources).length === 0) {
  throw new Error(
    `Keine Binaries unter ${outDir} gefunden. Zuerst bauen: bun run build -- --all`,
  );
}

cleanReleaseArtifacts(releaseDir);
mkdirSync(releaseDir, { recursive: true });

for (const platform of ALL_PLATFORMS) {
  const source = sources[platform];
  if (!source) continue;
  const assetName = releaseAssetName(platform, version);
  const target = join(releaseDir, assetName);
  copyFileSync(source, target);
  const size = statSync(target).size;
  const sha256 = sha256File(target);
  const url = `${args.baseUrl}/${encodeURIComponent(tag)}/${encodeURIComponent(assetName)}`;
  assets[platform] = { url, sha256, size };
  console.log(
    `✓ ${platform}: ${relative(process.cwd(), target)} (${formatSize(size)}, sha256 ${sha256.slice(0, 12)}…)`,
  );
}

for (const platform of missing) {
  console.warn(
    `! ${platform}: kein Binary unter ${relative(process.cwd(), resolve(outDir, platform))} (übersprungen)`,
  );
}

// der windows-installer gehoert ins release, steht aber nicht im manifest:
// das manifest enthaelt nur die selbst zu installierenden binaries.
const setupSource = resolve(
  outDir,
  "windows-x64",
  `spinshell-${version}-windows-x64-setup.exe`,
);
if (sources["windows-x64"] && existsSync(setupSource)) {
  const setupTarget = join(releaseDir, `spinshell-${version}-windows-x64-setup.exe`);
  copyFileSync(setupSource, setupTarget);
  console.log(
    `✓ windows-x64 setup: ${relative(process.cwd(), setupTarget)} (${formatSize(statSync(setupTarget).size)})`,
  );
}

const manifest: UpdateManifest = { version, assets };
if (!parseUpdateManifest(manifest)) {
  throw new Error("Erzeugtes Update-Manifest ist ungültig");
}

mkdirSync(releaseDir, { recursive: true });
const licenseTarget = join(releaseDir, "LICENSE");
copyFileSync(resolve(import.meta.dir, "..", "LICENSE"), licenseTarget);
console.log(`✓ license: ${relative(process.cwd(), licenseTarget)}`);
const sourcePath = join(releaseDir, `spinshell-${version}-source.tar.gz`);
writeSourceArchive(resolve(import.meta.dir, ".."), version, sourcePath);
const sourceSize = statSync(sourcePath).size;
const sourceSha256 = sha256File(sourcePath);
console.log(
  `✓ source: ${relative(process.cwd(), sourcePath)} (${formatSize(sourceSize)}, sha256 ${sourceSha256.slice(0, 12)}…)`,
);

const manifestPath = join(releaseDir, "latest.json");
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(
  `✓ manifest: ${relative(process.cwd(), manifestPath)} (Version ${version})`,
);
console.log(
  [
    "",
    "Nächste Schritte:",
    `  1. GitHub-Release mit Tag ${tag} anlegen (kein Prerelease).`,
    `  2. Alle Dateien aus ${relative(process.cwd(), releaseDir)} als Release-Assets hochladen (inklusive Quellarchiv).`,
    "  3. latest.json ist dann unter /releases/latest/download/latest.json erreichbar.",
  ].join("\n"),
);
