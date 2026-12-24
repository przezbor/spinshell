
import { describe, expect, test } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  DaemonConnection,
  daemonSpawnCommand,
  isDaemonListening,
  requestDaemonShutdown,
} from "../src/daemon/connection";
import { resolveDaemonEndpoint } from "../src/daemon/endpoint";
import { RemoteChatClient } from "../src/daemon/remoteClient";
import { startDaemonServer } from "../src/daemon/server";
import type { DaemonSessionSummary } from "../src/daemon/protocol";
import {
  ChatClient,
  type ChatClientOptions,
} from "../src/spinchat/chat/client";
import { FakeTransport, TEST_SESSION, testTarget } from "./helpers";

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
    await sleep(5);
  }
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function createDaemonFetch(logoutUrls: string[]): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const path = new URL(url).pathname;
    if (path === "/logout") {
      logoutUrls.push(url);
      return new Response(null, { status: 302 });
    }
    if (path === "/api/friends") return jsonResponse([]);
    if (path === "/api/msginfo") {
      return jsonResponse({
        totalmails: 0,
        unreadmails: 0,
        totalgbentries: "0",
        unreadgbentries: "0",
        unreadimagecomments: 0,
        unreadblogcomments: "0",
        totalgifts: 0,
        pendinggifts: 0,
      });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

function uniqueConfigDir(label: string): string {
  return join(
    process.cwd(),
    "tmp",
    `daemon-${label}-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
  );
}

describe("Daemon", () => {
  test("hält die Session beim Detach, stellt sie per Reattach wieder her und beendet sich sauber", async () => {
    const configDir = uniqueConfigDir("lifecycle");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    const target = testTarget();
    const transports: FakeTransport[] = [];
    const logoutUrls: string[] = [];
    const safeFetch = createDaemonFetch(logoutUrls);
    const clientFactory = (options: ChatClientOptions): ChatClient =>
      new ChatClient({
        ...options,
        fetchImpl: options.fetchImpl ?? safeFetch,
        transportFactory: (transportOptions) => {
          const transport = new FakeTransport(transportOptions);
          transports.push(transport);
          return transport;
        },
      });

    const server = await startDaemonServer({
      endpoint,
      clientFactory,
    });
    let first: DaemonConnection | null = null;
    let second: DaemonConnection | null = null;
    let reattach: DaemonConnection | null = null;
    try {
      first = await DaemonConnection.connect(endpoint, "attach");
      expect(first.welcome.ok).toBe(true);
      expect(first.welcome.hasSession).toBe(false);

      const remote = new RemoteChatClient({
        connection: first,
        target,
        session: TEST_SESSION,
        password: "test-password",
        maxEntriesPerView: 50,
      });
      remote.connect();
      await waitFor(
        () => transports.length === 1 && transports[0]!.started,
        "Daemon hat die Chat-Session nicht gestartet",
      );
      const transport = transports[0]!;
      transport.connect();
      await waitFor(
        () => remote.getState().connection.status === "connected",
        "Remote-Client wurde nicht verbunden",
      );

      const control = await DaemonConnection.connect(endpoint, "control");
      const ownInfo = await first.request<DaemonSessionSummary>("session.info");
      expect(ownInfo.id).toBe("s1");
      expect(ownInfo.username).toBe(TEST_SESSION.username);
      expect(ownInfo.target.id).toBe(target.id);
      expect(ownInfo.connectionStatus).toBe("connected");
      expect(JSON.stringify(ownInfo)).not.toContain(TEST_SESSION.secret);
      try {
        expect(control.welcome.ok).toBe(true);
        expect(control.welcome.hasSession).toBe(true);
        expect(control.welcome.attached).toBe(true);
        expect(control.welcome.target?.id).toBe(target.id);
        expect(control.welcome.session).toBeUndefined();
        expect(control.welcome.connectionStatus).toBe("connected");
        expect(JSON.stringify(control.welcome)).not.toContain("test-password");
        expect(JSON.stringify(control.welcome)).not.toContain(
          TEST_SESSION.session,
        );
        expect(JSON.stringify(control.welcome)).not.toContain(
          TEST_SESSION.secret,
        );
      } finally {
        control.close();
      }

      remote.joinRoom("lobby");
      await waitFor(
        () => transport.sent.includes("clobby"),
        "Raumbeitritt wurde nicht an den Transport gesendet",
      );
      transport.joinAsSelf("lobby", 17, "Tester");
      transport.say("lobby", "Alice", "hello from daemon");
      await waitFor(
        () =>
          remote
            .getState()
            .rooms["lobby"]?.entries.some(
              (entry) => entry.text === "hello from daemon",
            ) ?? false,
        "State-Push mit Raumnachricht fehlt",
      );

      const snapshot = remote.getState();
      const helloEntry = snapshot.rooms["lobby"]?.entries.find(
        (entry) => entry.text === "hello from daemon",
      );
      expect(helloEntry).toBeDefined();
      snapshot.roomOrder.push("mutated");
      snapshot.rooms["lobby"]!.entries.length = 0;
      expect(remote.getState().roomOrder).toEqual(["lobby"]);
      expect(
        remote
          .getState()
          .rooms["lobby"]?.entries.includes(helloEntry!),
      ).toBe(true);

      transport.say("lobby", "Alice", "second from daemon");
      await waitFor(
        () =>
          remote
            .getState()
            .rooms["lobby"]?.entries.some(
              (entry) => entry.text === "second from daemon",
            ) ?? false,
        "State-Push mit zweiter Raumnachricht fehlt",
      );
      expect(
        remote
          .getState()
          .rooms["lobby"]?.entries.find(
            (entry) => entry.text === "hello from daemon",
          ),
      ).toBe(helloEntry);

      expect(remote.sendRoomMessage("lobby", "reply")).toBe(true);
      await waitFor(
        () => transport.sent.some((line) => line.includes("reply")),
        "Nachricht wurde nicht über den Daemon gesendet",
      );

      remote.close();
      expect(server.isAttached()).toBe(true);
      expect(server.getActiveClient()).not.toBeNull();
      expect(transport.closed).toBe(false);

      let firstShutdown = false;
      first.onShutdown(() => {
        firstShutdown = true;
      });
      second = await DaemonConnection.connect(endpoint, "attach", {
        resume: true,
      });
      expect(second.welcome.ok).toBe(true);
      expect(second.welcome.hasSession).toBe(true);
      expect(second.welcome.target?.id).toBe(target.id);
      expect(second.welcome.session?.session).toBe(TEST_SESSION.session);
      expect(
        second.welcome.state?.rooms["lobby"]?.entries.some(
          (entry) => entry.text === "hello from daemon",
        ),
      ).toBe(true);
      await waitFor(() => firstShutdown, "alte TUI wurde nicht getrennt");
      await first.waitForClose(1_000);
      first.close();
      first = null;
      expect(server.isAttached()).toBe(true);

      second.close();
      second = null;
      await waitFor(() => !server.isAttached(), "TUI wurde nicht getrennt");
      expect(server.getActiveClient()).not.toBeNull();
      expect(transport.closed).toBe(false);
      await sleep(420);
      expect(server.getActiveClient()).not.toBeNull();
      expect(await isDaemonListening(endpoint)).toBe(true);

      reattach = await DaemonConnection.connect(endpoint, "attach", {
        resume: true,
      });
      expect(reattach.welcome.ok).toBe(true);
      expect(reattach.welcome.hasSession).toBe(true);
      expect(reattach.welcome.target?.id).toBe(target.id);
      expect(reattach.welcome.session?.session).toBe(TEST_SESSION.session);
      expect(
        reattach.welcome.state?.rooms["lobby"]?.entries.some(
          (entry) => entry.text === "hello from daemon",
        ),
      ).toBe(true);

      const resumed = new RemoteChatClient({
        connection: reattach,
        target: reattach.welcome.target!,
        session: reattach.welcome.session!,
        existingSession: true,
      });
      expect(resumed.getTarget()).toEqual(target);
      expect(resumed.getSessionDetails().session).toBe(TEST_SESSION.session);
      expect(resumed.getSessionDetails().url).toContain(
        "/login/setsession?session=",
      );
      resumed.connect();
      expect(
        resumed
          .getState()
          .rooms["lobby"]?.entries.some(
            (entry) => entry.text === "hello from daemon",
          ),
      ).toBe(true);
      expect(transports).toHaveLength(1);
      expect(resumed.sendRoomMessage("lobby", "after reattach")).toBe(true);
      await waitFor(
        () => transport.sent.some((line) => line.includes("after reattach")),
        "Nachricht nach Reattach wurde nicht gesendet",
      );

      await resumed.logout();
      expect(logoutUrls).toEqual([
        `https://${target.webHost}/logout?secret=${encodeURIComponent(TEST_SESSION.secret)}`,
      ]);
      expect(server.getActiveClient()).toBeNull();
      expect(transport.sent).toContain("e");
      expect(transport.closed).toBe(true);
      expect(await isDaemonListening(endpoint)).toBe(true);

      let shutdownNotified = false;
      reattach.onShutdown(() => {
        shutdownNotified = true;
      });
      expect(await requestDaemonShutdown(endpoint)).toBe(true);
      await server.stopped;
      expect(shutdownNotified).toBe(true);
      expect(await isDaemonListening(endpoint)).toBe(false);
    } finally {
      first?.close();
      second?.close();
      reattach?.close();
      await server.stop().catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  });

  test("ersetzt eine aktive Session mit replaceSession ohne Logout", async () => {
    const configDir = uniqueConfigDir("replace");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    const target = testTarget();
    const transports: FakeTransport[] = [];
    const clients: ChatClient[] = [];
    const logoutUrls: string[] = [];
    const safeFetch = createDaemonFetch(logoutUrls);
    const clientFactory = (options: ChatClientOptions): ChatClient => {
      const client = new ChatClient({
        ...options,
        fetchImpl: options.fetchImpl ?? safeFetch,
        transportFactory: (transportOptions) => {
          const transport = new FakeTransport(transportOptions);
          transports.push(transport);
          return transport;
        },
      });
      clients.push(client);
      return client;
    };

    const server = await startDaemonServer({ endpoint, clientFactory });
    let connection: DaemonConnection | null = null;
    let replacement: RemoteChatClient | null = null;
    try {
      connection = await DaemonConnection.connect(endpoint, "attach");
      const original = new RemoteChatClient({
        connection,
        target,
        session: TEST_SESSION,
        password: "test-password",
      });
      original.connect();
      await waitFor(
        () => transports.length === 1 && transports[0]!.started,
        "Ursprüngliche Session wurde nicht gestartet",
      );
      const originalTransport = transports[0]!;
      originalTransport.connect();
      await waitFor(
        () => original.getState().connection.status === "connected",
        "Ursprüngliche Session wurde nicht verbunden",
      );

      await expect(
        connection.request("session.start", {
          target,
          session: TEST_SESSION,
          password: "test-password",
        }),
      ).rejects.toThrow("session-active");
      expect(transports).toHaveLength(1);
      expect(originalTransport.closed).toBe(false);
      expect(server.getActiveClient()).toBe(clients[0]!);

      replacement = new RemoteChatClient({
        connection,
        target,
        session: TEST_SESSION,
        password: "test-password",
        replaceSession: true,
      });
      replacement.connect();
      await waitFor(
        () => transports.length === 2 && transports[1]!.started,
        "Ersatz-Session wurde nicht gestartet",
      );
      const replacementTransport = transports[1]!;
      replacementTransport.connect();
      await waitFor(
        () => replacement!.getState().connection.status === "connected",
        "Ersatz-Session wurde nicht verbunden",
      );
      expect(originalTransport.closed).toBe(true);
      expect(originalTransport.sent).not.toContain("e");
      expect(logoutUrls).toEqual([]);
      expect(server.getActiveClient()).toBe(clients[1]!);
      expect(clients[0]!.getState().connection.status).toBe("disconnected");
    } finally {
      replacement?.close();
      connection?.close();
      await server.stop().catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  });

  test("führt mehrere Sessions parallel, wählt per Selektor und beendet sich nur ohne weitere Sessions/TUIs", async () => {
    const configDir = uniqueConfigDir("multi");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    const general = testTarget("spin-general");
    const forgedGeneral = {
      ...general,
      webHost: "evil.invalid",
      chatHost: "evil.invalid",
      serverPort: 1,
    };
    const erotic = testTarget("spin-erotic");
    const transports: FakeTransport[] = [];
    const logoutUrls: string[] = [];
    const safeFetch = createDaemonFetch(logoutUrls);
    const clientFactory = (options: ChatClientOptions): ChatClient =>
      new ChatClient({
        ...options,
        fetchImpl: options.fetchImpl ?? safeFetch,
        transportFactory: (transportOptions) => {
          const transport = new FakeTransport(transportOptions);
          transports.push(transport);
          return transport;
        },
      });
    const aliceGeneral = {
      ...TEST_SESSION,
      username: "alice",
      session: "alice-general-token",
      secret: "alice-general-secret",
    };
    const aliceErotic = {
      ...TEST_SESSION,
      username: "alice",
      session: "alice-erotic-token",
      secret: "alice-erotic-secret",
    };
    const server = await startDaemonServer({ endpoint, clientFactory });
    const connections: DaemonConnection[] = [];
    const connectAttach = async (
      options: { resume?: boolean; select?: string } = {},
    ) => {
      const connection = await DaemonConnection.connect(
        endpoint,
        "attach",
        options,
      );
      connections.push(connection);
      return connection;
    };
    try {
      const connA = await connectAttach();
      expect(connA.welcome.ok).toBe(true);
      expect(connA.welcome.hasSession).toBe(false);
      expect(connA.welcome.sessions).toEqual([]);
      const remoteA = new RemoteChatClient({
        connection: connA,
        target: forgedGeneral,
        session: aliceGeneral,
        password: "pw",
      });
      remoteA.connect();
      await waitFor(
        () => transports.length === 1 && transports[0]!.started,
        "Alice (allgemein) wurde nicht gestartet",
      );
      expect(server.getActiveClients()[0]?.getTarget()).toEqual(general);
      transports[0]!.connect();
      await waitFor(
        () => remoteA.getState().connection.status === "connected",
        "Alice (allgemein) wurde nicht verbunden",
      );

      const connB = await connectAttach();
      expect(connB.welcome.ok).toBe(true);
      expect(connB.welcome.hasSession).toBe(false);
      expect(connB.welcome.sessions).toHaveLength(1);
      expect(connB.welcome.sessions?.[0]).toMatchObject({
        id: "s1",
        username: "alice",
        attached: true,
      });
      expect(connB.welcome.sessions?.[0]?.target.id).toBe("spin-general");
      const remoteB = new RemoteChatClient({
        connection: connB,
        target: erotic,
        session: aliceErotic,
        password: "pw",
      });
      remoteB.connect();
      await waitFor(
        () => transports.length === 2 && transports[1]!.started,
        "Alice (Erotik) wurde nicht gestartet",
      );
      transports[1]!.connect();
      await waitFor(
        () => remoteB.getState().connection.status === "connected",
        "Alice (Erotik) wurde nicht verbunden",
      );

      const control = await DaemonConnection.connect(endpoint, "control");
      try {
        expect(control.welcome.hasSession).toBe(true);
        expect(
          control.welcome.sessions?.map((entry) => [
            entry.id,
            entry.username,
            entry.target.id,
            entry.attached,
          ]),
        ).toEqual([
          ["s1", "alice", "spin-general", true],
          ["s2", "alice", "spin-erotic", true],
        ]);
        expect(control.welcome.session).toBeUndefined();
        expect(JSON.stringify(control.welcome)).not.toContain(
          "alice-erotic-secret",
        );
        expect(JSON.stringify(control.welcome)).not.toContain(
          "alice-erotic-token",
        );
      } finally {
        control.close();
      }

      const cli = Bun.spawn(
        [process.execPath, resolve(process.cwd(), "src", "index.tsx")],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            SPINSHELL_CONFIG_DIR: configDir,
            NO_COLOR: "1",
          },
          stdin: "ignore",
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const cliTimeout = setTimeout(() => cli.kill(), 4_000);
      let cliExit: number;
      let cliOut: string;
      let cliErr: string;
      try {
        [cliExit, cliOut, cliErr] = await Promise.all([
          cli.exited,
          new Response(cli.stdout as ReadableStream<Uint8Array>).text(),
          new Response(cli.stderr as ReadableStream<Uint8Array>).text(),
        ]);
      } finally {
        clearTimeout(cliTimeout);
      }
      expect(cliErr).toBe("");
      expect(cliExit).toBe(0);
      expect(cliOut).toContain("Background daemon: running");
      expect(cliOut).toContain(`Endpoint: ${endpoint}`);
      expect(cliOut).toContain("Sessions: 2");
      expect(cliOut).toContain("Active sessions:");
      expect(cliOut).toContain("s1  alice@spin-general");
      expect(cliOut).toContain("s2  alice@spin-erotic");
      expect(cliOut).toContain("spinshell -c <session>");

      const connC = await connectAttach();
      expect(connC.welcome.ok).toBe(true);
      expect(connC.welcome.hasSession).toBe(false);
      expect(connC.welcome.sessions).toHaveLength(2);
      connC.close();

      const rejected = async (select?: string) => {
        const connection = await connectAttach({
          resume: true,
          ...(select !== undefined ? { select } : {}),
        });
        const welcome = connection.welcome;
        connection.close();
        return welcome;
      };
      expect((await rejected()).error).toBe("multiple-sessions");
      expect((await rejected("missing")).error).toBe("session-not-found");
      expect((await rejected("alice")).error).toBe("session-ambiguous");

      let connBClosed = false;
      connB.onShutdown(() => {
        connBClosed = true;
      });
      let connAClosed = false;
      connA.onShutdown(() => {
        connAClosed = true;
      });
      const resumedB = await connectAttach({
        resume: true,
        select: "alice@spin-erotic",
      });
      expect(resumedB.welcome.ok).toBe(true);
      expect(resumedB.welcome.hasSession).toBe(true);
      expect(resumedB.welcome.sessionId).toBe("s2");
      expect(resumedB.welcome.target?.id).toBe("spin-erotic");
      expect(resumedB.welcome.sessions).toHaveLength(2);
      await waitFor(
        () => connBClosed,
        "Alte TUI der gewählten Session wurde nicht getrennt",
      );
      await connB.waitForClose(1_000);
      connB.close();
      expect(connAClosed).toBe(false);
      expect(server.getActiveClients()).toHaveLength(2);

      const resumedClient = new RemoteChatClient({
        connection: resumedB,
        target: resumedB.welcome.target!,
        session: resumedB.welcome.session!,
        existingSession: true,
      });
      expect(resumedClient.getState().connection.status).toBe("connected");
      await resumedClient.logout();
      expect(logoutUrls).toHaveLength(1);
      expect(logoutUrls[0]).toContain("alice-erotic-secret");
      expect(transports[1]!.closed).toBe(true);
      expect(transports[0]!.closed).toBe(false);
      const afterLogout = await DaemonConnection.connect(endpoint, "control");
      try {
        expect(afterLogout.welcome.sessions?.map((entry) => entry.id)).toEqual(
          ["s1"],
        );
      } finally {
        afterLogout.close();
      }

      await resumedB.request("shutdownIfIdle");
      expect(await isDaemonListening(endpoint)).toBe(true);
      resumedB.close();

      const resumedA = await connectAttach({ resume: true, select: "s1" });
      expect(resumedA.welcome.ok).toBe(true);
      expect(resumedA.welcome.sessionId).toBe("s1");
      expect(resumedA.welcome.session?.username).toBe("alice");
      await waitFor(
        () => connAClosed,
        "Alte TUI der Session s1 wurde nicht getrennt",
      );
      await connA.waitForClose(1_000);
      connA.close();
      const finalClient = new RemoteChatClient({
        connection: resumedA,
        target: resumedA.welcome.target!,
        session: resumedA.welcome.session!,
        existingSession: true,
      });
      await finalClient.logout();
      expect(logoutUrls).toHaveLength(2);
      expect(transports[0]!.closed).toBe(true);
      await resumedA.request("shutdownIfIdle").catch(() => undefined);
      await server.stopped;
      expect(await isDaemonListening(endpoint)).toBe(false);
    } finally {
      for (const connection of connections) {
        try {
          connection.close();
        } catch {
        }
      }
      await server.stop().catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  });

  test("beendet sich ohne Session nach dem Idle-Timeout und Anfragen setzen den Timer zurück", async () => {
    const configDir = uniqueConfigDir("idle");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    const timeoutMs = 500;
    const server = await startDaemonServer({
      endpoint,
      idleTimeoutMs: timeoutMs,
    });
    let first: DaemonConnection | null = null;
    try {
      let stopped = false;
      void server.stopped.then(() => {
        stopped = true;
      });
      await sleep(350);
      const probe = await DaemonConnection.connect(endpoint, "control");
      expect(probe.welcome.ok).toBe(true);
      expect(probe.welcome.hasSession).toBe(false);
      expect(probe.welcome.attached).toBe(false);
      probe.close();
      await sleep(300);
      expect(stopped).toBe(false);
      expect(await isDaemonListening(endpoint)).toBe(true);

      first = await DaemonConnection.connect(endpoint, "attach");
      expect(first.welcome.hasSession).toBe(false);
      const second = await DaemonConnection.connect(endpoint, "attach");
      expect(second.welcome.hasSession).toBe(false);
      await first.request("shutdownIfIdle");
      expect(stopped).toBe(false);
      second.close();
      first.close();
      first = null;
      await waitFor(() => !server.isAttached(), "TUI wurden nicht getrennt");
      await waitFor(
        () => stopped,
        "Daemon wurde nach Idle-Timeout nicht beendet",
        timeoutMs + 2_000,
      );
      expect(await isDaemonListening(endpoint)).toBe(false);
    } finally {
      await server.stop().catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  });

  test("Daemon-Startbefehl nutzt im Quellcode-Start das Skript und im Binary die Executable", () => {
    const script = resolve(process.cwd(), "src", "index.tsx");
    expect(
      daemonSpawnCommand({
        argv: ["bun", script],
        execPath: "bun",
        exists: (path) => path === script,
        cwd: process.cwd(),
      }),
    ).toEqual(["bun", script, "--daemon"]);
    expect(
      daemonSpawnCommand({
        argv: ["spinshell.exe"],
        execPath: "C:\\Program Files\\spinshell\\spinshell.exe",
        exists: () => true,
        cwd: process.cwd(),
      }),
    ).toEqual(["C:\\Program Files\\spinshell\\spinshell.exe", "--daemon"]);
  });
});
