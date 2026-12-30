import { afterEach, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { writeSourceArchive } from "../scripts/sourceArchive";

const rootDir = resolve(import.meta.dir, "..");
const tmpRoot = join(rootDir, "tmp");
const tempDirs: string[] = [];

function makeTempDir(): string {
  mkdirSync(tmpRoot, { recursive: true });
  const dir = mkdtempSync(join(tmpRoot, "release-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function readTarEntries(archive: Uint8Array): Map<string, Uint8Array> {
  const tar = Bun.gunzipSync(new Uint8Array(archive));
  const decoder = new TextDecoder();
  const entries = new Map<string, Uint8Array>();
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;

    const cString = (start: number, length: number): string => {
      const field = header.subarray(start, start + length);
      const end = field.indexOf(0);
      return decoder.decode(end === -1 ? field : field.subarray(0, end));
    };

    const name = cString(0, 100);
    const prefix = cString(345, 155);
    const fullName = prefix ? `${prefix}/${name}` : name;
    const size = Number.parseInt(cString(124, 12), 8);
    const dataStart = offset + 512;
    const data = tar.subarray(dataStart, dataStart + size);
    entries.set(fullName, data);
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

describe("Quellarchiv", () => {
  test("packt den build-quellcode ohne tests, entwicklungsdoku und lokale Artefakte", () => {
    const target = join(makeTempDir(), "spinshell-9.9.9-source.tar.gz");
    writeSourceArchive(rootDir, "9.9.9", target);

    const entries = readTarEntries(readFileSync(target));
    const names = [...entries.keys()];
    for (const required of [
      "spinshell-9.9.9/LICENSE",
      "spinshell-9.9.9/README.md",
      "spinshell-9.9.9/README.de.md",
      "spinshell-9.9.9/package.json",
      "spinshell-9.9.9/assets/spinshell.ico",
      "spinshell-9.9.9/scripts/build.ts",
      "spinshell-9.9.9/scripts/platforms.ts",
      "spinshell-9.9.9/scripts/installer.iss",
      "spinshell-9.9.9/scripts/release.ts",
      "spinshell-9.9.9/scripts/sourceArchive.ts",
      "spinshell-9.9.9/src/index.tsx",
    ]) {
      expect(names).toContain(required);
    }

    expect(new TextDecoder().decode(entries.get("spinshell-9.9.9/LICENSE"))).toBe(
      readFileSync(join(rootDir, "LICENSE"), "utf8"),
    );
    for (const forbidden of [
      "/AGENTS.md",
      "/test/",
      "/.gitattributes",
      "/.gitignore",
      "/.env",
      "/node_modules/",
      "/dist/",
      "/tmp/",
      "/.git/",
    ]) {
      expect(names.some((name) => name.includes(forbidden))).toBe(false);
    }
  });
});
