import { describe, expect, test } from "bun:test";
import {
  spawn,
  type ChildProcessWithoutNullStreams,
} from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  isDaemonListening,
  requestDaemonShutdown,
} from "../src/daemon/connection";
import { resolveDaemonEndpoint } from "../src/daemon/endpoint";
import {
  buildRemoteShellCommand,
  buildSshArgs,
  connectRemoteDaemon,
  normalizeRemoteTarget,
  REMOTE_COMMAND_ENV,
  sanitizeRemoteError,
  type RemoteProcessSpawner,
} from "../src/daemon/remote";

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  message: string,
  timeoutMs = 3_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await predicate()) return;
    if (Date.now() > deadline) throw new Error(message);
    await sleep(25);
  }
}

function uniqueConfigDir(label: string): string {
  return join(
    process.cwd(),
    "tmp",
    `remote-${label}-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
  );
}

function testEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    [REMOTE_COMMAND_ENV]: undefined,
    ...overrides,
  };
}

describe("remote daemon", () => {
  test("validiert ziele und baut ssh- sowie shell-befehle", () => {
    expect(normalizeRemoteTarget("alice@example.com")).toBe("alice@example.com");
    expect(normalizeRemoteTarget("server")).toBe("server");
    for (const invalid of [
      "",
      "-oProxyCommand=id",
      "host name",
      "host;id",
      "a@b@c",
      "@host",
      "user@",
    ]) {
      expect(() => normalizeRemoteTarget(invalid)).toThrow();
    }
    expect(buildSshArgs("alice@example.com", "remote-command")).toEqual([
      "-T",
      "-o",
      "BatchMode=yes",
      "alice@example.com",
      "remote-command",
    ]);
    const fallback = buildRemoteShellCommand(["daemon", "stdio"], { env: {} });
    expect(fallback).toContain("command -v spinshell");
    expect(fallback).toContain('"$HOME/.local/bin/spinshell"');
    expect(fallback).toContain("daemon stdio");
    expect(
      buildRemoteShellCommand(["daemon", "status"], {
        env: { [REMOTE_COMMAND_ENV]: "bun /srv/spinshell/src/index.tsx" },
      }),
    ).toBe("bun /srv/spinshell/src/index.tsx daemon status");
    expect(
      sanitizeRemoteError("\x1b[31mPermission denied\x1b[0m\r\nline two\x07"),
    ).toBe("Permission denied line two");
  });

  test("verbindet ueber den stdio-proxy und startet den daemon bei bedarf", async () => {
    const configDir = uniqueConfigDir("stdio");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    let connection: Awaited<ReturnType<typeof connectRemoteDaemon>> | null =
      null;
    let proxyChild: ChildProcessWithoutNullStreams | null = null;
    let capturedCommand = "";
    let capturedArgs: readonly string[] = [];
    try {
      const spawnImpl: RemoteProcessSpawner = (command, args) => {
        capturedCommand = command;
        capturedArgs = args;
        proxyChild = spawn(
          process.execPath,
          [resolve(process.cwd(), "src", "index.tsx"), "daemon", "stdio"],
          {
            stdio: ["pipe", "pipe", "pipe"],
            env: testEnv({ SPINSHELL_CONFIG_DIR: configDir }),
            windowsHide: true,
          },
        );
        return proxyChild;
      };
      connection = await connectRemoteDaemon("alice@example.test", "attach", {
        spawnImpl,
        env: testEnv(),
        timeoutMs: 10_000,
      });
      expect(capturedCommand).toBe("ssh");
      expect(capturedArgs.slice(0, 4)).toEqual([
        "-T",
        "-o",
        "BatchMode=yes",
        "alice@example.test",
      ]);
      expect(capturedArgs[4]).toContain("daemon stdio");
      expect(connection.welcome.ok).toBe(true);
      expect(connection.welcome.hasSession).toBe(false);
      expect(await isDaemonListening(endpoint)).toBe(true);

      connection.close();
      connection = null;
      await waitFor(
        () =>
          proxyChild !== null &&
          (proxyChild.exitCode !== null || proxyChild.signalCode !== null),
        "stdio-proxy wurde nach dem trennen nicht beendet",
      );
      expect(proxyChild!.exitCode).toBe(0);
      expect(await requestDaemonShutdown(endpoint)).toBe(true);
      await waitFor(
        async () => !(await isDaemonListening(endpoint)),
        "remote daemon wurde nicht beendet",
      );
    } finally {
      connection?.close();
      await requestDaemonShutdown(endpoint).catch(() => false);
      await waitFor(
        async () => !(await isDaemonListening(endpoint)),
        "remote daemon wurde nicht beendet",
      ).catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  }, 15_000);

  test("gibt stderr des ssh-prozesses bei fehlgeschlagenem handshake weiter", async () => {
    const spawnImpl: RemoteProcessSpawner = () =>
      spawn(
        process.execPath,
        [
          "-e",
          "process.stderr.write('Permission denied (publickey).\\n'); process.exit(255);",
        ],
        { stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
      );
    await expect(
      connectRemoteDaemon("alice@example.test", "attach", {
        spawnImpl,
        env: testEnv(),
        timeoutMs: 3_000,
      }),
    ).rejects.toThrow("Permission denied (publickey).");
  });
});
