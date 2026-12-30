
import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  UPDATE_URL_ENV,
  UpdateError,
  compareVersions,
  createDefaultUpdateService,
  createUpdateService,
  installUpdateAsset,
  isNewerVersion,
  parseUpdateManifest,
  resolveUpdateManifestUrl,
  sweepStaleBackups,
  swapExecutable,
  type SwapFs,
  type UpdateAsset,
  type UpdateErrorCode,
  type UpdateManifest,
  type UpdatePlatform,
} from "../src/update";

const tmpRoot = resolve(import.meta.dir, "..", "tmp");
const tempDirs: string[] = [];

function makeTempDir(): string {
  mkdirSync(tmpRoot, { recursive: true });
  const dir = mkdtempSync(join(tmpRoot, "update-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

const SHA_A = "a".repeat(64);

function makeAsset(overrides: Partial<UpdateAsset> = {}): UpdateAsset {
  return {
    url: "https://example.com/spinshell",
    sha256: SHA_A,
    size: 123,
    ...overrides,
  };
}

function makeManifest(
  version: string,
  platforms: readonly UpdatePlatform[] = ["linux-x64"],
): UpdateManifest {
  const assets: Partial<Record<UpdatePlatform, UpdateAsset>> = {};
  for (const platform of platforms) assets[platform] = makeAsset();
  return { version, assets };
}

function fakeFetch(body: Uint8Array): typeof fetch {
  return (async () =>
    new Response(body as unknown as BodyInit, {
      status: 200,
      headers: { "content-length": String(body.byteLength) },
    })) as unknown as typeof fetch;
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Erwartete Ablehnung");
}

async function expectUpdateError(
  promise: Promise<unknown>,
  code: UpdateErrorCode,
): Promise<void> {
  const error = await catchError(promise);
  expect(error).toBeInstanceOf(UpdateError);
  expect((error as UpdateError).code).toBe(code);
}

describe("Update – Version und Manifest", () => {
  test("vergleicht SemVer-Versionen und validiert Manifest/Assets", () => {
    expect(isNewerVersion("0.1.0", "0.1.0-beta.1")).toBe(true);
    expect(isNewerVersion("0.1.0", "0.1.0")).toBe(false);
    expect(isNewerVersion("0.1.0-beta.2", "0.1.0-beta.1")).toBe(true);
    expect(isNewerVersion("0.1.0", "0.1.0-rc.1")).toBe(true);
    expect(compareVersions("0.1.0+build.1", "0.1.0")).toBe(0);
    expect(compareVersions("bad", "0.1.0")).toBeNull();

    const valid = parseUpdateManifest({
      version: "0.1.0",
      assets: {
        "linux-x64": {
          url: "https://example.com/spinshell",
          sha256: SHA_A.toUpperCase(),
          size: 123,
        },
      },
    });
    expect(valid).toEqual({
      version: "0.1.0",
      assets: {
        "linux-x64": {
          url: "https://example.com/spinshell",
          sha256: SHA_A,
          size: 123,
        },
      },
    });
    expect(
      parseUpdateManifest({
        version: "0.1.0",
        assets: {
          "linux-x64": {
            url: "http://example.com/spinshell",
            sha256: SHA_A,
            size: 123,
          },
        },
      }),
    ).toBeNull();
    expect(
      parseUpdateManifest({
        version: "0.1.0",
        assets: {
          "linux-x64": {
            url: "https://example.com/spinshell",
            sha256: "abc",
            size: 123,
          },
        },
      }),
    ).toBeNull();
    expect(
      parseUpdateManifest({
        version: "0.1.0",
        assets: { "linux-x64": "nope" },
      }),
    ).toBeNull();
    expect(parseUpdateManifest({ version: "nope", assets: {} })).toBeNull();
    expect(parseUpdateManifest({ version: "0.1.0" })).toBeNull();

    expect(
      resolveUpdateManifestUrl({
        [UPDATE_URL_ENV]: "https://mirror.example/latest.json",
      }),
    ).toBe("https://mirror.example/latest.json");
    expect(resolveUpdateManifestUrl({})).toContain(
      "/releases/latest/download/latest.json",
    );
  });
});

describe("Update-Dienst", () => {
  test("lädt das Manifest bei jeder Prüfung frisch und wiederholt Anfragen nicht", async () => {
    let fetchCalls = 0;
    let version = "0.1.0";
    let fail = false;
    const fetchImpl = (async () => {
      fetchCalls += 1;
      if (fail) throw new Error("offline");
      return new Response(JSON.stringify(makeManifest(version)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const service = createUpdateService({
      manifestUrl: "https://example.com/latest.json",
      fetchImpl,
      currentVersion: "0.1.0-beta.1",
      platform: "linux-x64",
      isCompiled: true,
      execPath: "/usr/local/bin/spinshell",
    });

    const first = await service.check();
    expect(first?.version).toBe("0.1.0");
    expect(first?.asset).toEqual(makeManifest("0.1.0").assets["linux-x64"]);
    expect(fetchCalls).toBe(1);

    version = "0.1.1";
    expect((await service.check())?.version).toBe("0.1.1");
    expect(fetchCalls).toBe(2);

    fail = true;
    await expectUpdateError(service.check(), "check");
    expect(fetchCalls).toBe(3);
  });

  test("Standarddienst bleibt außerhalb kompilierter Binaries inert; Installation nur für Standard-Binary", async () => {
    const previous = process.env[UPDATE_URL_ENV];
    delete process.env[UPDATE_URL_ENV];
    try {
      expect(createDefaultUpdateService({ isCompiled: false })).toBeNull();
    } finally {
      if (previous === undefined) delete process.env[UPDATE_URL_ENV];
      else process.env[UPDATE_URL_ENV] = previous;
    }

    const neverFetch = (async () => {
      throw new Error("darf nicht abgefragt werden");
    }) as unknown as typeof fetch;
    const devService = createUpdateService({
      manifestUrl: "https://example.com/latest.json",
      fetchImpl: neverFetch,
      currentVersion: "0.1.0",
      platform: "linux-x64",
      isCompiled: false,
      execPath: "/usr/local/bin/spinshell",
    });
    await expectUpdateError(
      devService.install({ version: "0.1.0", asset: makeAsset() }),
      "not-supported",
    );

    const renamedService = createUpdateService({
      manifestUrl: "https://example.com/latest.json",
      fetchImpl: neverFetch,
      currentVersion: "0.1.0",
      platform: "linux-x64",
      isCompiled: true,
      execPath: "/usr/local/bin/other-name",
    });
    await expectUpdateError(
      renamedService.install({ version: "0.1.0", asset: makeAsset() }),
      "not-supported",
    );
  });

  test("Manifest-Abfrage begrenzt die Body-Größe und folgt nur HTTPS-Redirects", async () => {
    const serviceOptions = {
      manifestUrl: "https://example.com/latest.json",
      currentVersion: "0.1.0-beta.1",
      platform: "linux-x64" as const,
      isCompiled: true,
      execPath: "/usr/local/bin/spinshell",
    };
    const oversizedFetch = (async () =>
      new Response("x".repeat(256 * 1024 + 1), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as unknown as typeof fetch;
    const oversized = await catchError(
      createUpdateService({
        ...serviceOptions,
        fetchImpl: oversizedFetch,
      }).check(),
    );
    expect(oversized).toBeInstanceOf(UpdateError);
    expect((oversized as UpdateError).code).toBe("check");
    expect((oversized as UpdateError).message).toContain("too large");

    const requested: string[] = [];
    const redirectFetch = (async (
      input: string | URL | Request,
    ): Promise<Response> => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      requested.push(url);
      if (url === "https://example.com/latest.json") {
        return new Response(null, {
          status: 302,
          headers: { location: "/v2/latest.json" },
        });
      }
      return new Response(JSON.stringify(makeManifest("0.2.0")), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const service = createUpdateService({
      ...serviceOptions,
      fetchImpl: redirectFetch,
    });
    expect((await service.check())?.version).toBe("0.2.0");
    expect(requested).toEqual([
      "https://example.com/latest.json",
      "https://example.com/v2/latest.json",
    ]);

    let httpRedirectCalls = 0;
    const insecureFetch = (async () => {
      httpRedirectCalls++;
      return new Response(null, {
        status: 302,
        headers: { location: "http://example.com/latest.json" },
      });
    }) as unknown as typeof fetch;
    const insecure = await catchError(
      createUpdateService({
        ...serviceOptions,
        fetchImpl: insecureFetch,
      }).check(),
    );
    expect(insecure).toBeInstanceOf(UpdateError);
    expect((insecure as UpdateError).code).toBe("check");
    expect((insecure as UpdateError).message).toContain("HTTPS");
    expect(httpRedirectCalls).toBe(1);

    let loopCalls = 0;
    const loopFetch = (async () => {
      loopCalls++;
      return new Response(null, {
        status: 302,
        headers: {
          location: `https://example.com/loop-${loopCalls}.json`,
        },
      });
    }) as unknown as typeof fetch;
    const loopError = await catchError(
      createUpdateService({
        ...serviceOptions,
        fetchImpl: loopFetch,
      }).check(),
    );
    expect(loopError).toBeInstanceOf(UpdateError);
    expect((loopError as UpdateError).code).toBe("check");
    expect((loopError as UpdateError).message).toContain("redirect");
    expect(loopCalls).toBe(6);
  });
});

describe("Update – Installation und Aufräumen", () => {
  test("Download prüft Größe/SHA-256 und tauscht das Binary nur nach erfolgreicher Verifikation", async () => {
    const dir = makeTempDir();
    const exe = join(dir, "spinshell.exe");
    writeFileSync(exe, "old-binary");
    const next = Buffer.from("new-binary");
    const sha256 = createHash("sha256").update(next).digest("hex");
    const asset: UpdateAsset = {
      url: "https://example.com/spinshell.exe",
      sha256,
      size: next.byteLength,
    };

    await expectUpdateError(
      installUpdateAsset({
        executablePath: exe,
        asset: { ...asset, sha256: "f".repeat(64) },
        osPlatform: "win32",
        fetchImpl: fakeFetch(next),
      }),
      "checksum",
    );
    expect(readFileSync(exe, "utf8")).toBe("old-binary");
    expect(readdirSync(dir)).toEqual(["spinshell.exe"]);

    await installUpdateAsset({
      executablePath: exe,
      asset,
      osPlatform: "win32",
      fetchImpl: fakeFetch(next),
      retry: { attempts: 1, delayMs: 0 },
    });
    expect(readFileSync(exe, "utf8")).toBe("new-binary");
    expect(readdirSync(dir)).toEqual(["spinshell.exe"]);
  });

  test("wiederholt belegte Renames und rollt bei Fehlern zurück", () => {
    const dir = makeTempDir();
    const exe = join(dir, "spinshell.exe");
    const staging = join(dir, "spinshell.exe.new-1-abcd");
    const files = new Map<string, string>([
      [exe, "old"],
      [staging, "new"],
    ]);
    let executableRenameAttempts = 0;
    const fs: SwapFs = {
      renameSync(from, to) {
        if (from === exe) {
          executableRenameAttempts += 1;
          if (executableRenameAttempts <= 2) {
            throw Object.assign(new Error("busy"), { code: "EPERM" });
          }
        }
        if (from === staging) {
          throw Object.assign(new Error("locked"), { code: "EACCES" });
        }
        const value = files.get(from);
        if (value === undefined) {
          throw Object.assign(new Error("missing"), { code: "ENOENT" });
        }
        files.delete(from);
        files.set(to, value);
      },
      unlinkSync(path) {
        files.delete(path);
      },
    };

    let thrown: unknown;
    try {
      swapExecutable({
        executablePath: exe,
        stagingPath: staging,
        fs,
        retry: { attempts: 3, delayMs: 0 },
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(UpdateError);
    expect((thrown as UpdateError).code).toBe("install");
    expect(executableRenameAttempts).toBe(3);
    expect(files.get(exe)).toBe("old");
    expect(files.get(staging)).toBe("new");
    expect(files.size).toBe(2);
  });

  test("sweepStaleBackups entfernt alte Backups/Staging-Dateien und stellt ein fehlendes Binary wieder her", () => {
    const dir = makeTempDir();
    const exe = join(dir, "spinshell.exe");
    writeFileSync(exe, "current");
    writeFileSync(join(dir, "spinshell.exe.old-123-abcd"), "old");
    writeFileSync(join(dir, "spinshell.exe.new-456-ef01"), "staging");
    writeFileSync(join(dir, "spinshell.exe.old-notpid"), "keep");
    writeFileSync(join(dir, "other.txt"), "keep");

    sweepStaleBackups(exe);
    expect(existsSync(join(dir, "spinshell.exe.old-123-abcd"))).toBe(false);
    expect(existsSync(join(dir, "spinshell.exe.new-456-ef01"))).toBe(false);
    expect(existsSync(join(dir, "spinshell.exe.old-notpid"))).toBe(true);
    expect(existsSync(join(dir, "other.txt"))).toBe(true);
    expect(readFileSync(exe, "utf8")).toBe("current");

    rmSync(exe);
    writeFileSync(join(dir, "spinshell.exe.old-42-deadbeef"), "rescue");
    sweepStaleBackups(exe);
    expect(readFileSync(exe, "utf8")).toBe("rescue");
    expect(existsSync(join(dir, "spinshell.exe.old-42-deadbeef"))).toBe(false);
  });
});
