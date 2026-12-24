// quellarchiv fuer releases: die zum bauen, starten und veroeffentlichen
// notwendigen dateien als tar.gz unter spinshell-<version>/...; tests,
// entwicklungsdoku, git-metadaten, lokale artefakte und geheimnisse bleiben draussen.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const ARCHIVE_ROOT_FILES = [
  "LICENSE",
  "README.de.md",
  "README.md",
  "bun.lock",
  "bunfig.toml",
  "package.json",
  "tsconfig.json",
] as const;

const ARCHIVE_DIRS = ["assets", "scripts", "src"] as const;

const TAR_BLOCK_SIZE = 512;
const encoder = new TextEncoder();

function writeField(
  block: Uint8Array,
  offset: number,
  length: number,
  value: string,
): void {
  const bytes = encoder.encode(value);
  if (bytes.length > length) {
    throw new Error(`tar-feld zu lang (${bytes.length} > ${length}): ${value}`);
  }
  block.set(bytes, offset);
}

function writeOctal(
  block: Uint8Array,
  offset: number,
  length: number,
  value: number,
): void {
  const digits = value.toString(8).padStart(length - 1, "0");
  if (digits.length > length - 1) {
    throw new Error(`tar-wert zu gross: ${value}`);
  }
  writeField(block, offset, length, `${digits}\0`);
}

function splitTarPath(fullPath: string): { name: string; prefix: string } {
  if (encoder.encode(fullPath).length <= 100) {
    return { name: fullPath, prefix: "" };
  }
  for (let index = fullPath.length - 1; index > 0; index -= 1) {
    if (fullPath[index] !== "/") continue;
    const prefix = fullPath.slice(0, index);
    const name = fullPath.slice(index + 1);
    if (
      encoder.encode(prefix).length <= 155 &&
      encoder.encode(name).length <= 100
    ) {
      return { name, prefix };
    }
  }
  throw new Error(`pfad zu lang fuer tar: ${fullPath}`);
}

function createTarHeader(path: string, size: number): Uint8Array {
  const header = new Uint8Array(TAR_BLOCK_SIZE);
  const { name, prefix } = splitTarPath(path);
  writeField(header, 0, 100, name);
  writeOctal(header, 100, 8, 0o644);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, size);
  writeOctal(header, 136, 12, 0);
  header.fill(0x20, 148, 156);
  header[156] = "0".charCodeAt(0);
  writeField(header, 257, 6, "ustar\0");
  writeField(header, 263, 2, "00");
  writeField(header, 345, 155, prefix);

  let checksum = 0;
  for (const byte of header) checksum += byte;
  writeField(
    header,
    148,
    8,
    `${checksum.toString(8).padStart(6, "0")}\0 `,
  );
  return header;
}

function paddingLength(size: number): number {
  const remainder = size % TAR_BLOCK_SIZE;
  return remainder === 0 ? 0 : TAR_BLOCK_SIZE - remainder;
}

export function collectSourceFiles(rootDir: string): string[] {
  const files: string[] = [];

  for (const name of ARCHIVE_ROOT_FILES) {
    const path = join(rootDir, name);
    if (existsSync(path) && statSync(path).isFile()) {
      files.push(name);
    }
  }

  const visit = (absDir: string, relDir: string): void => {
    if (!existsSync(absDir)) return;
    for (const entry of readdirSync(absDir, { withFileTypes: true })) {
      const rel = `${relDir}/${entry.name}`;
      const abs = join(absDir, entry.name);
      if (entry.isDirectory()) {
        visit(abs, rel);
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
  };

  for (const dir of ARCHIVE_DIRS) {
    visit(join(rootDir, dir), dir);
  }

  return files.sort();
}

export function buildSourceArchive(
  rootDir: string,
  version: string,
): Uint8Array {
  const chunks: Uint8Array[] = [];
  const archiveRoot = `spinshell-${version}`;

  for (const file of collectSourceFiles(rootDir)) {
    const data = readFileSync(join(rootDir, file));
    chunks.push(createTarHeader(`${archiveRoot}/${file}`, data.length));
    chunks.push(data);
    const padding = paddingLength(data.length);
    if (padding > 0) chunks.push(new Uint8Array(padding));
  }
  chunks.push(new Uint8Array(TAR_BLOCK_SIZE * 2));

  return Bun.gzipSync(Buffer.concat(chunks));
}

export function writeSourceArchive(
  rootDir: string,
  version: string,
  outfile: string,
): void {
  mkdirSync(dirname(outfile), { recursive: true });
  writeFileSync(outfile, buildSourceArchive(rootDir, version));
}
