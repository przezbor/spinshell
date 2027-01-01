import { reveal } from "../src/spinchat/obfuscation";

import { describe, expect, test } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  DaemonConnection,
  isDaemonListening,
  requestDaemonShutdown,
} from "../src/daemon/connection";
import { resolveDaemonEndpoint } from "../src/daemon/endpoint";
import { RemoteChatClient } from "../src/daemon/remoteClient";
import { startDaemonServer } from "../src/daemon/server";
import type {
  DaemonSessionSummary,
  StateMessage,
} from "../src/daemon/protocol";
import {
  ChatClient,
  type ChatClientOptions,
} from "../src/spinchat/chat/client";
import type { LoginOptions, SpinSession } from "../src/spinchat/session";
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
    if (path === reveal("EFNQWFBKSw==")) {
      logoutUrls.push(url);
      return new Response(null, { status: 302 });
    }
    if (path === reveal("EF5PVhBZTVZaUVtM")) return jsonResponse([]);
    if (path === reveal("EF5PVhBSTFhWUVlQ")) {
      return jsonResponse({
        [reveal("S1BLXlNSXlZTTA==")]: 0,
        [reveal("SlFNWl5bUl5WU0w=")]: 0,
        [reveal("S1BLXlNYXVpRS01WWkw=")]: reveal("Dw=="),
        [reveal("SlFNWl5bWF1aUUtNVlpM")]: reveal("Dw=="),
        [reveal("SlFNWl5bVlJeWFpcUFJSWlFLTA==")]: 0,
        [reveal("SlFNWl5bXVNQWFxQUlJaUUtM")]: reveal("Dw=="),
        [reveal("S1BLXlNYVllLTA==")]: 0,
        [reveal("T1pRW1ZRWFhWWUtM")]: 0,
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

describe(reveal("e15aUlBR"), () => {
  test(reveal("V/ybU0sfW1ZaH2xaTExWUFEfXVpWUh97WkteXFcTH0xLWlNTSx9MVlofT1pNH21aXktLXlxXH0hWWltaTR9XWk0fSlFbH11aWlFbWksfTFZcVx9MXkpdWk0="), async () => {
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
        () => transport.sent.includes(reveal("XFNQXV1G")),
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
        reveal("EFNQWFZREExaS0xaTExWUFEATFpMTFZQUQI="),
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
        (reveal("V0tLT0wFEBA=") + String(target.webHost) + reveal("EFNQWFBKSwBMWlxNWksC") + String(encodeURIComponent(TEST_SESSION.secret))),
      ]);
      expect(server.getActiveClient()).toBeNull();
      expect(transport.sent).toContain(reveal("Wg=="));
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

  test(reveal("Wk1MWktFSx9aVlFaH15US1ZJWh9sWkxMVlBRH1JWSx9NWk9TXlxabFpMTFZQUR9QV1FaH3NQWFBKSw=="), async () => {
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
      expect(originalTransport.sent).not.toContain(reveal("Wg=="));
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

  test(reveal("WfyDV01LH1JaV01aTVofbFpMTFZQUUwfT15NXlNTWlMTH0j8m1dTSx9PWk0fbFpTWlRLUE0fSlFbH11aWlFbWksfTFZcVx9RSk0fUFdRWh9IWlZLWk1aH2xaTExWUFFMEGtqdkw="), async () => {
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

  test(reveal("XVpaUVtaSx9MVlxXH1BXUVofbFpMTFZQUR9RXlxXH1taUh92W1NaEmtWUlpQSksfSlFbH35RWU1eWFpRH0xaS0VaUR9bWlEfa1ZSWk0fRUpN/INcVA=="), async () => {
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

  test(reveal("TEteS1oST0pMV1pMH0xaUVtaUR9RXlxXH1taUh9aTUxLWlEfTFFeT0xXUEsfUUpNH1taU0teTA=="), async () => {
    const configDir = uniqueConfigDir("delta");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    const target = testTarget();
    const transports: FakeTransport[] = [];
    const safeFetch = createDaemonFetch([]);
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
    let server: Awaited<ReturnType<typeof startDaemonServer>> | null = null;
    let connection: DaemonConnection | null = null;
    try {
      server = await startDaemonServer({ endpoint, clientFactory });
      connection = await DaemonConnection.connect(endpoint, "attach");
      const remote = new RemoteChatClient({
        connection,
        target,
        session: TEST_SESSION,
        password: "pw",
      });
      const updates: StateMessage[] = [];
      connection.onState((message) => {
        updates.push(message);
      });
      remote.connect();
      await waitFor(
        () => transports.length === 1 && transports[0]!.started,
        "Session wurde nicht gestartet",
      );
      const transport = transports[0]!;
      transport.connect();
      await waitFor(
        () => remote.getState().connection.status === "connected",
        "Remote-Client wurde nicht verbunden",
      );
      await waitFor(() => updates.length > 0, "Initialer State-Push fehlt");
      expect("state" in updates[0]!).toBe(true);
      updates.length = 0;

      remote.joinRoom("lobby");
      await waitFor(
        () => transport.sent.includes(reveal("XFNQXV1G")),
        "Raumbeitritt wurde nicht gesendet",
      );
      transport.joinAsSelf("lobby", 17, "Tester");
      await waitFor(
        () => remote.getState().rooms["lobby"]?.status === "joined",
        "Raum wurde nicht beigetreten",
      );
      await waitFor(() => updates.length > 0, "State-Push fehlt");
      expect(updates.every((message) => "delta" in message)).toBe(true);
      updates.length = 0;

      transport.say("lobby", "Alice", "delta message");
      await waitFor(
        () =>
          remote
            .getState()
            .rooms["lobby"]?.entries.some(
              (entry) => entry.text === "delta message",
            ) ?? false,
        "Delta-Push mit Raumnachricht fehlt",
      );
      expect(updates.length).toBeGreaterThan(0);
      const message = updates.find(
        (entry) =>
          "delta" in entry &&
          entry.delta.rooms?.["lobby"]?.entries?.add?.some(
            (item) => item.text === "delta message",
          ) === true,
      );
      expect(message).toBeDefined();
      if (message && "delta" in message) {
        expect(message.delta.rooms?.["lobby"]?.users).toBeUndefined();
      }

      updates.length = 0;
      remote.openDialog("Alice");
      await waitFor(
        () => server!.getActiveClient()?.getState().dialogs["alice"] !== undefined,
        "Dialog wurde nicht geoeffnet",
      );
      remote.sendDialogNotice("Alice", "local notice");
      await waitFor(
        () =>
          remote
            .getState()
            .dialogs["alice"]?.entries.some(
              (entry) =>
                entry.text === "local notice" &&
                !entry.id.startsWith("local-"),
            ) ?? false,
        "Server-eintrag fuer Dialog-Hinweis fehlt",
      );
      const notices = remote
        .getState()
        .dialogs["alice"]?.entries.filter(
          (entry) => entry.text === "local notice",
        );
      expect(notices).toHaveLength(1);
    } finally {
      connection?.close();
      await server?.stop().catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  });

  test(reveal("WlZRH1NeUVhMXlJaTR9RWktFSFpNVBJTUFhQSksfXVNQXFRWWk1LH1RaVlFaH0haVktaTVpRH1teWlJQURJUUFJSXlFbUEw="), async () => {
    const configDir = uniqueConfigDir("logout");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    const target = testTarget();
    const transports: FakeTransport[] = [];
    const logoutUrls: string[] = [];
    const safeFetch = createDaemonFetch(logoutUrls);
    let releaseLogout: () => void = () => {};
    let logoutCalls = 0;
    let failNextLogout = true;
    class DeferredLogoutClient extends ChatClient {
      override logout(): Promise<void> {
        logoutCalls += 1;
        if (failNextLogout) {
          failNextLogout = false;
          return Promise.reject(new Error("logout failed"));
        }
        return new Promise<void>((resolve) => {
          releaseLogout = () => {
            releaseLogout = () => {};
            void super.logout().then(resolve, resolve);
          };
        });
      }
    }
    const clientFactory = (options: ChatClientOptions): ChatClient =>
      new DeferredLogoutClient({
        ...options,
        fetchImpl: options.fetchImpl ?? safeFetch,
        transportFactory: (transportOptions) => {
          const transport = new FakeTransport(transportOptions);
          transports.push(transport);
          return transport;
        },
      });
    let server: Awaited<ReturnType<typeof startDaemonServer>> | null = null;
    let connection: DaemonConnection | null = null;
    try {
      server = await startDaemonServer({ endpoint, clientFactory });
      connection = await DaemonConnection.connect(endpoint, "attach");
      const remote = new RemoteChatClient({
        connection,
        target,
        session: TEST_SESSION,
        password: "pw",
      });
      remote.connect();
      await waitFor(
        () => transports.length === 1 && transports[0]!.started,
        "Session wurde nicht gestartet",
      );
      // fehlgeschlagener logout entfernt die session nicht; sie bleibt nutzbar
      const failedLogout = connection.request("session.logout").then(
        () => "ok",
        () => "failed",
      );
      expect(await failedLogout).toBe("failed");
      expect(logoutCalls).toBe(1);
      expect(server.getActiveClient()).not.toBeNull();
      expect(transports[0]!.closed).toBe(false);
      const infoAfterFailure = await connection.request("session.info").then(
        () => "ok",
        () => "failed",
      );
      expect(infoAfterFailure).toBe("ok");

      // waehrend eines laufenden logout bleibt die session aktiv
      const logoutOutcome = connection.request("session.logout").then(
        () => "ok",
        () => "failed",
      );
      await waitFor(
        () => logoutCalls === 2 && server!.getActiveClient() !== null,
        "Session wurde zu frueh entfernt",
      );
      const infoOutcome = await Promise.race([
        connection.request("session.info").then(
          () => "ok",
          () => "failed",
        ),
        sleep(300).then(() => "blocked"),
      ]);
      expect(infoOutcome).toBe("ok");
      expect(transports[0]!.closed).toBe(false);
      releaseLogout();
      expect(await logoutOutcome).toBe("ok");
      expect(server.getActiveClient()).toBeNull();
      expect(transports[0]!.closed).toBe(true);
      expect(logoutUrls).toHaveLength(1);
    } finally {
      releaseLogout();
      connection?.close();
      await server?.stop().catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  });

  test(reveal("TVpcUFFRWlxLH1FeXFcfTVpPU15cWh9RSktFSx9YWkxPWlZcV1pNS1pMH09eTExIUE1LH1BXUVofU1BYUEpL"), async () => {
    const configDir = uniqueConfigDir("reconnect");
    mkdirSync(configDir, { recursive: true });
    const endpoint = resolveDaemonEndpoint({ configDir });
    const target = testTarget();
    const transports: FakeTransport[] = [];
    const clients: ChatClient[] = [];
    const clientOptions: ChatClientOptions[] = [];
    const loginCalls: LoginOptions[] = [];
    let invalidateCalls = 0;
    const logoutUrls: string[] = [];
    const safeFetch = createDaemonFetch(logoutUrls);
    const freshSession: SpinSession = {
      ...TEST_SESSION,
      session: "fresh-session-DEF9876543210",
      secret: "fedcba9876543210fedcba9876543210",
    };
    const privacySettings = {
      acceptMode: "friends" as const,
      limitDialogs: true,
      maxDialogs: "8",
      sendRejectNotification: false,
      rejectMessage: "nope",
    };
    const autoAwaySettings = {
      enabled: true,
      message: "away now",
    };
    const clientFactory = (options: ChatClientOptions): ChatClient => {
      clientOptions.push(options);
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
    const server = await startDaemonServer({
      endpoint,
      clientFactory,
      loginFn: async (options) => {
        loginCalls.push(options);
        return freshSession;
      },
      invalidateSessionFn: async () => {
        invalidateCalls += 1;
      },
    });
    let connection: DaemonConnection | null = null;
    try {
      connection = await DaemonConnection.connect(endpoint, "attach");
      const remote = new RemoteChatClient({
        connection,
        target,
        session: TEST_SESSION,
        password: "test-password",
        maxEntriesPerView: 50,
        rejoinOnIdle: true,
        showAwayBackMessages: false,
      });
      remote.connect();
      await waitFor(
        () => transports.length === 1 && transports[0]!.started,
        "Session wurde nicht gestartet",
      );
      const originalTransport = transports[0]!;
      originalTransport.connect();
      await waitFor(
        () => remote.getState().connection.status === "connected",
        "Session wurde nicht verbunden",
      );

      remote.setPrivacySettings(privacySettings);
      remote.setAutoAwaySettings(autoAwaySettings);
      remote.setMaxEntriesPerView(40);
      remote.setRejoinOnIdle(false);
      remote.setShowAwayBackMessages(true);

      originalTransport.disconnect(reveal("fA=="));
      await waitFor(
        () => remote.getState().connection.status === "error",
        "Replace wurde nicht als Verbindungsfehler sichtbar",
      );
      expect(originalTransport.closed).toBe(true);

      await remote.reconnect();
      expect(loginCalls).toHaveLength(1);
      expect(loginCalls[0]!.user).toBe(TEST_SESSION.username);
      expect(loginCalls[0]!.password).toBe("test-password");
      expect(loginCalls[0]!.target.id).toBe(target.id);
      expect(invalidateCalls).toBe(0);
      expect(logoutUrls).toEqual([]);
      expect(transports).toHaveLength(2);
      expect(transports[1]!.started).toBe(true);
      expect(originalTransport.sent).not.toContain(reveal("Wg=="));
      expect(clients[0]!.getState().connection.status).toBe("disconnected");
      expect(server.getActiveClient()).toBe(clients[1]!);
      expect(clientOptions[1]!.maxEntriesPerView).toBe(40);
      expect(clientOptions[1]!.rejoinOnIdle).toBe(false);
      expect(clientOptions[1]!.showAwayBackMessages).toBe(true);
      expect(clientOptions[1]!.privacy).toEqual(privacySettings);
      expect(clientOptions[1]!.autoAway).toEqual(autoAwaySettings);
      expect(remote.getSessionDetails().session).toBe(freshSession.session);
      expect(remote.getSessionDetails().secret).toBe(freshSession.secret);

      const nextTransport = transports[1]!;
      nextTransport.connect();
      await waitFor(
        () => remote.getState().connection.status === "connected",
        "Neue Session wurde nicht verbunden",
      );
      expect(remote.getSessionDetails().session).toBe(freshSession.session);
      expect(logoutUrls).toEqual([]);
    } finally {
      connection?.close();
      await server.stop().catch(() => {});
      rmSync(configDir, { recursive: true, force: true });
    }
  });

});
