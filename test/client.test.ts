import { reveal } from "../src/spinchat/obfuscation";
import { afterEach, describe, expect, test } from "bun:test";
import type {
  ClipboardOptions,
  ClipboardReadOptions,
  ClipboardReadResult,
  ClipboardService,
  ClipboardWriteOptions,
  ClipboardWriteResult,
  HostClipboardService,
  RendererClipboardBoundary,
  TerminalClipboardAdapter,
} from "@opentui/core";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  createRendererClipboard,
  sanitizeClipboardPaste,
} from "../src/app/clipboard";
import { isCommandInput, parseCommand } from "../src/app/commands";
import {
  collectNickCandidates,
  completeNick,
  findNickMatches,
  getNickWordAtCursor,
} from "../src/app/nickCompletion";
import { mentionsNick } from "../src/spinchat/chat/mentions";
import {
  createFileSettingsStore,
  createMemorySettingsStore,
  parseSettings,
  parseSettingsDocument,
  profileKey,
  serializeSettings,
} from "../src/app/persistence";
import {
  parseTextFormatting,
  resolveTextFormatting,
  textFormattingOverrides,
} from "../src/app/settings";
import {
  ChatClient,
  type ChatState,
  type RoomState,
  type TranscriptEntry,
} from "../src/spinchat/chat/client";
import {
  awayCommand,
  dialogNoticeCommand,
  dialogSayCommand,
  roomSayCommand,
  roomWarnCommand,
} from "../src/spinchat/chat/protocol";
import type { ChatTransportOptions } from "../src/spinchat/chat/transport";
import {
  createHarness,
  FakeTransport,
  TEST_SESSION,
  testTarget,
} from "./helpers";



function joinSelf(
  client: ChatClient,
  transport: FakeTransport,
  room: string,
  rights = 17,
): void {
  client.joinRoom(room);
  transport.joinAsSelf(room, rights);
}

function lastEntry(entries: readonly TranscriptEntry[]): TranscriptEntry {
  const entry = entries[entries.length - 1];
  if (!entry) throw new Error("Kein Transcript-Eintrag vorhanden");
  return entry;
}

describe(reveal("fFdeS3xTVlpRSx/dv6wfc1pdWlFMRUZUU0pMH0pRWx93XlFbTFdeVFo="), () => {
  test(reveal("XFBRUVpcSxcWH1ZMSx9WW1pST1BLWlFLBB9YWktsS15LWhcWH1NWWllaTUsfdFBPVlpRBB9cU1BMWhcWH11aWlFbWksfWlFbWPyDU0tWWA=="), () => {
    const createdOptions: ChatTransportOptions[] = [];
    const client = new ChatClient({
      target: testTarget(),
      session: TEST_SESSION,
      transportFactory: (options) => {
        createdOptions.push(options);
        return new FakeTransport(options);
      },
    });
    expect(client.getState().connection).toEqual({ status: "disconnected" });
    client.connect();
    client.connect();
    expect(createdOptions.length).toBe(1);
    expect(client.getState().connection).toEqual({ status: "connecting" });
    expect(createdOptions[0]!.user).toBe("Tester");
    expect(createdOptions[0]!.session).toBe(TEST_SESSION.session);

    const { client: live, transport } = createHarness();
    joinSelf(live, transport, "lobby");
    const snapshot = live.getState();
    snapshot.roomOrder.push("hacked");
    snapshot.rooms.lobby!.entries.length = 0;
    expect(live.getState().roomOrder).toEqual(["lobby"]);
    expect(live.getState().rooms.lobby!.entries.length).toBeGreaterThan(0);

    let calls = 0;
    live.subscribe(() => {
      calls++;
    });
    live.close();
    expect(transport.closed).toBe(true);
    expect(calls).toBe(1);
    expect(live.getState().connection).toEqual({
      status: "disconnected",
      reason: "client-closed",
    });
    transport.options.onEvent({ type: "server-rights", rights: 99, rightsText: "99" });
    live.connect();
    expect(live.getState().serverRights).toBe(0);
    expect(calls).toBe(1);
  });

  test(reveal("d15RW0xXXlRaH0xaS0VLH2xaTUlaTVteS1pREx9dWktNVktLH15KTExLWldaUVtaH238m0pSWh9KUVsfTFpRW1pLH35IXkY="), () => {
    const h = createHarness({ connect: false });
    expect(h.client.getState().connection).toEqual({ status: "connecting" });
    h.transport.greet(5, 2);
    expect(h.client.getState().serverMode).toBe(5);
    h.transport.line(reveal("HgwI"));
    expect(h.client.getState().serverRights).toBe(37);
    expect(h.client.joinRoom("lobby")).toBe(true);
    expect(h.client.joinRoom("talk")).toBe(true);
    h.transport.connect(4);
    expect(h.transport.sent).toEqual([reveal("ShxaHA=="), reveal("TA=="), reveal("XFNQXV1G"), reveal("XEteU1Q="), reveal("aA0cfhw=")]);
    expect(h.client.getState().connection).toEqual({ status: "connected" });

    const away = createHarness({ connect: false });
    expect(away.client.setAway("brb ü")).toBe(true);
    away.transport.connect(0);
    expect(away.transport.sent).toEqual([
      reveal("ShxaHA=="),
      reveal("TA=="),
      awayCommand("brb ü", 0),
    ]);
  });

});

describe(reveal("fFdeS3xTVlpRSx/dv6wfbfybSlJa"), () => {
  test(reveal("VVBWUW1QUFIQU1peSVptUFBSH0xaUVtaUR90UFJSXlFbUEwTH11aV15RW1pTUR9xXlJaUR9cXkxaElZRTFpRTFZLVkkfSlFbH0j8m1dTWlEfeV5TU11eXFQ="), () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    expect(client.joinRoom("bar")).toBe(true);
    expect(transport.sent).toEqual([reveal("XF1eTQ==")]);

    transport.joinAsSelf("Bar", 17);
    transport.roomUsers("Bar", [
      { nick: "Tester", rights: 17, status: reveal("WQ==") },
      { nick: "Alice", rights: 1, status: reveal("UgVZBU8=") },
    ]);
    transport.say("Bar", "Alice", "hallo");
    transport.line(reveal("T31eTRx9Xk0cDxwc"));
    expect(client.getState().roomOrder).toEqual(["bar"]);
    expect(client.getState().rooms.bar).toMatchObject({
      visibleName: "Bar",
      status: "joined",
      ownRights: 2,
    });

    transport.clearSent();
    expect(client.sendRoomMessage("BAR", "hi")).toBe(true);
    expect(transport.sent).toEqual([reveal("WF1eTRxeHFdW")]);
    client.openDialog("Alice");
    expect(client.selectRoom("BAR")).toBe(true);
    transport.clearSent();
    expect(client.joinRoom("Bar")).toBe(true);
    expect(transport.sent).toEqual([]);
    expect(client.leaveRoom("BAR")).toBe(true);
    expect(transport.sent).toEqual([reveal("W11eTQ==")]);
    expect(client.getState().roomOrder).toEqual([]);

    joinSelf(client, transport, "lobby");
    joinSelf(client, transport, "quiet");
    joinSelf(client, transport, "extra");
    transport.clearSent();
    expect(client.leaveRoom("extra")).toBe(true);
    expect(client.getState().activeView).toEqual({
      kind: "room",
      id: "lobby",
    });
    client.openDialog("Bob");
    client.selectRoom("lobby");
    expect(client.leaveRoom("lobby")).toBe(true);
    expect(client.getState().activeView).toEqual({
      kind: "room",
      id: "quiet",
    });
    expect(client.leaveRoom("quiet")).toBe(true);
    expect(client.getState().activeView).toEqual({
      kind: "dialog",
      id: "alice",
    });
  });

  test(reveal("bV5KUhJxXlxXTVZcV0taUR9TXlFbWlEfVlIfa01eUUxcTVZPSxMfd1ZYV1NWWFdLEmX8m1dTWk0fRfybV1NLH1FKTR9WUh93VlFLWk1YTUpRWw=="), () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    joinSelf(client, transport, "quiet");
    client.selectRoom("lobby");
    transport.clearSent();

    transport.say("lobby", "Alice", "hello");
    transport.say("lobby", "tester", "my line");
    transport.emote("lobby", "Tester", "nods");
    expect(client.getState().rooms.lobby!.mentions).toBe(0);
    expect(client.getState().rooms.lobby!.unread).toBe(0);
    const lobbyEntries = client.getState().rooms.lobby!.entries;
    expect(
      lobbyEntries.some(
        (entry) =>
          entry.type === "message" &&
          entry.text === "hello" &&
          entry.self === false,
      ),
    ).toBe(true);
    expect(
      lobbyEntries.some(
        (entry) =>
          entry.type === "message" &&
          entry.text === "my line" &&
          entry.self === true,
      ),
    ).toBe(true);
    expect(
      lobbyEntries.some(
        (entry) =>
          entry.type === "emote" && entry.text === "nods" && entry.self === true,
      ),
    ).toBe(true);

    transport.say("quiet", "Alice", "Hey Tester");
    transport.emote("quiet", "Alice", "Tester waves");
    transport.say("quiet", "Alice", "hello all");
    transport.emote("quiet", "tester", "Tester nods");
    transport.joinUser("quiet", "Bob");
    transport.leaveUser("quiet", "Bob", reveal("fg=="));
    expect(client.getState().rooms.quiet!.mentions).toBe(2);
    expect(client.getState().rooms.quiet!.unread).toBe(3);
    expect(client.selectRoom("quiet")).toBe(true);
    expect(client.getState().rooms.quiet!.mentions).toBe(0);
    expect(client.getState().rooms.quiet!.unread).toBe(0);
  });

  test(reveal("bFpRW1pRH1ZSH21eSlIfT038g1lLH2xLXktKTBMfa1pHSx9KUVsfaVpNXVZRW0pRWA=="), () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    client.joinRoom("waiting");
    transport.clearSent();

    expect(client.sendRoomMessage("lobby", "  hello  ")).toBe(true);
    expect(client.sendRoomMessage("lobby", "hällo")).toBe(true);
    expect(client.sendRoomEmote("lobby", "  waves  ")).toBe(true);
    expect(client.sendRoomMessage("lobby", "   ")).toBe(false);
    expect(client.sendRoomMessage("waiting", "hi")).toBe(false);
    expect(client.sendRoomMessage("missing", "hi")).toBe(false);
    expect(client.sendRoomEmote("lobby", "  ")).toBe(false);
    expect(transport.sent).toEqual([
      reveal("WFNQXV1GHF4cV1pTU1A="),
      roomSayCommand("lobby", "hällo", 0),
      reveal("WFNQXV1GHFwcSF5JWkw="),
    ]);

    transport.state({
      name: "closed",
      reason: "http-500",
      httpStatus: 500,
      fatal: true,
    });
    expect(client.sendRoomMessage("lobby", "hi")).toBe(false);
  });

  test(reveal("clBbWk1eS1ZQUUwSH0pRWx9sWk1JWk1eVEtWUFFaUR9PTfyDWVpRH21aXFdLWh9KUVsfaVpNXVZRW0pRWA=="), () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    joinSelf(client, transport, "low", 3);
    transport.clearSent();

    expect(client.warnUser("lobby", "Bob", "  stop  ")).toBe(true);
    expect(client.warnUser("low", "Bob", "reason")).toBe(false);
    expect(client.warnUser("lobby", "", "reason")).toBe(false);
    expect(client.moderate("lobby", reveal("fQ=="), "Bob")).toBe(true);
    expect(client.moderate("low", reveal("fQ=="), "Bob")).toBe(false);
    expect(client.moderate("lobby", reveal("Xg=="), "")).toBe(false);
    expect(client.serverKickBan("Bob")).toBe(false);
    transport.line(reveal("HgwI"));
    expect(client.serverKickBan("Bob")).toBe(true);
    expect(client.serverMute("Bob")).toBe(true);
    expect(client.serverKickBan("  ")).toBe(false);
    expect(transport.sent).toEqual([
      roomWarnCommand("lobby", "Bob", "stop", 0),
      reveal("Q1NQXV1GHH0cfVBdHA=="),
      reveal("DV4cfVBd"),
      reveal("en1QXQ=="),
    ]);

    transport.state({ name: "closed", reason: "http-500", fatal: true });
    expect(client.warnUser("lobby", "Bob", reveal("Rw=="))).toBe(false);
    expect(client.moderate("lobby", reveal("fQ=="), "Bob")).toBe(false);
    expect(client.serverKickBan("Bob")).toBe(false);
  });
});

describe(reveal("fFdeS3xTVlpRSx/dv6wfaVpNXVZRW0pRWA=="), () => {
  test(reveal("eV5LXlNaH3tWTFxQUVFaXEtMH0pRWx9+SktXEnlaV1NaTR9dWlpRW1pRH1taUR98U1ZaUUs="), () => {
    const kicked = createHarness();
    kicked.transport.disconnect(reveal("fg=="));
    expect(kicked.client.getState().connection).toEqual({
      status: "error",
      reason: "kicked",
      fatal: true,
      detail: reveal("fg=="),
    });
    expect(kicked.transport.closed).toBe(true);
    kicked.transport.state({
      name: "reconnecting",
      reason: "late",
      attempt: 1,
      maxAttempts: 6,
      retryInMs: 5,
    });
    expect(kicked.client.getState().connection.reason).toBe("kicked");

    const banned = createHarness();
    banned.transport.disconnect(reveal("fQ=="));
    expect(banned.client.getState().connection).toEqual({
      status: "error",
      reason: "banned",
      fatal: true,
      detail: reveal("fQ=="),
    });

    const auth = createHarness();
    auth.transport.line(reveal("XQ=="));
    expect(auth.client.getState().connection).toEqual({
      status: "error",
      reason: "auth-failed",
      fatal: true,
    });
    expect(auth.transport.closed).toBe(true);
  });

  test(reveal("bVpcUFFRWlxLH1JaU1taSx9pWk1TSkxLEx9dWktNVktLH238m0pSWh9RWkofSlFbH0xLWlNTSx97Vl5TUFhaH0hWWltaTR9XWk0="), () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    client.openDialog("Bob");
    client.selectRoom("lobby");
    transport.line(reveal("V31QXRwPHA8cDxxUWkZPTVpMTBwO"));

    transport.state({
      name: "reconnecting",
      reason: "stream-lost",
      attempt: 1,
      maxAttempts: 6,
      retryInMs: 500,
    });
    let state = client.getState();
    expect(state.connection).toEqual({
      status: "reconnecting",
      reason: "stream-lost",
      attempt: 1,
      maxAttempts: 6,
      retryInMs: 500,
    });
    expect(lastEntry(state.rooms.lobby!.entries).key).toBe("connection.lost");
    expect(lastEntry(state.dialogs.bob!.entries).key).toBe("connection.lost");
    expect(state.rooms.lobby!.mentions).toBe(0);
    expect(state.dialogs.bob!.mentions).toBe(0);

    transport.clearSent();
    transport.line(reveal("Xg=="));
    state = client.getState();
    expect(state.connection).toEqual({ status: "connected" });
    expect(transport.sent).toEqual([reveal("ShxaHH1QXQ=="), reveal("TA=="), reveal("XFNQXV1G"), reveal("aA0cfhw=")]);
    expect(state.rooms.lobby).toMatchObject({
      status: "joining",
      users: [],
      ownRights: 0,
    });
    expect(lastEntry(state.rooms.lobby!.entries).key).toBe(
      "connection.restored",
    );
    expect(state.dialogs.bob!.typing).toBe(false);
    expect(lastEntry(state.dialogs.bob!.entries).key).toBe(
      "connection.restored",
    );
    expect(state.consoleEntries.map((entry) => entry.key)).not.toContain(
      "console.log.rejoiningRoom",
    );
  });
});

describe(reveal("fFdeS3xTVlpRSx/dv6wfe1ZeU1BYWg=="), () => {
  test(reveal("e1ZeU1BYWh/8iVlZUVpRH0xWXFcfT1pNH31aWVpXUx9QW1pNH1pWUVhaV1pRW1pNH3FeXFdNVlxXSx9KUVsfRfybV1NaUR93VlhXU1ZYV0tM"), () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    expect(client.openDialog("   ")).toBe(false);
    expect(client.openDialog("tester")).toBe(false);
    expect(client.openDialog(" Alice ")).toBe(true);
    let state = client.getState();
    expect(state.dialogOrder).toEqual(["alice"]);
    expect(state.activeView).toEqual({ kind: "dialog", id: "alice" });
    expect(transport.sent).toEqual([reveal("ShxeHH5TVlxa"), reveal("V35TVlxaHA8cDxxcV1pcVA==")]);
    expect(client.closeDialog("Alice")).toBe(true);
    transport.clearSent();

    transport.line(reveal("V31QXRwPHA8cXhxXWkYfa1pMS1pN"));
    state = client.getState();
    expect(state.dialogOrder).toEqual(["bob"]);
    expect(state.dialogs.bob).toMatchObject({
      nick: "Bob",
      mentions: 1,
      unread: 1,
    });
    expect(state.activeView).toBeNull();
    expect(transport.sent).toEqual([reveal("ShxeHH1QXQ==")]);
    expect(client.selectDialog("bob")).toBe(true);
    expect(client.getState().dialogs.bob!.mentions).toBe(0);
    expect(client.getState().dialogs.bob!.unread).toBe(0);
    transport.line(reveal("V31QXRwPHA8cXhxMWlxQUVsfa1pMS1pN"));
    expect(client.getState().dialogs.bob!.mentions).toBe(0);
    expect(client.getState().dialogs.bob!.unread).toBe(0);
    client.selectConsole();
    transport.line(reveal("V31QXRwPHA8cXhxXWlNTUA=="));
    expect(client.getState().dialogs.bob!.mentions).toBe(0);
    expect(client.getState().dialogs.bob!.unread).toBe(1);
  });

  test(reveal("e1ZeU1BYEnFeXFdNVlxXS1pREx96UlBLWkwTH3FQS1ZcWkwfSlFbH2tWT09aUR9MWlFbWlEfT15MTFpRW1ofdFBSUl5RW1BM"), () => {
    const { client, transport } = createHarness();
    client.openDialog("Alice");
    transport.clearSent();

    expect(client.sendDialogMessage("alice", "  hi  ")).toBe(true);
    expect(client.sendDialogMessage("Alice", "ü")).toBe(true);
    expect(client.sendDialogEmote("ALICE", "waves")).toBe(true);
    expect(client.setDialogTyping("alice", true)).toBe(true);
    expect(client.sendDialogMessage("alice", "   ")).toBe(false);
    expect(client.sendDialogMessage("Ghost", "hi")).toBe(false);
    expect(client.sendDialogNotice("alice", "  note  ")).toBe(true);
    expect(transport.sent).toEqual([
      reveal("V35TVlxaHA4cXhxXVg=="),
      dialogSayCommand("Alice", "ü", 0),
      reveal("V35TVlxaHA4cXBxIXklaTA=="),
      reveal("V35TVlxaHA0cDxxUWkZPTVpMTBwO"),
      dialogNoticeCommand("Alice", "note", 0),
    ]);

    const dialog = client.getState().dialogs.alice!;
    expect(dialog.mentions).toBe(0);
    expect(dialog.entries).toHaveLength(1);
    expect(dialog.entries[0]).toMatchObject({
      type: "notice",
      nick: "Tester",
      text: "note",
      self: true,
    });
  });

});

describe(reveal("fFdeS3xTVlpRSx/dv6wffl1IWkxaUVdaVksfSlFbH31aWE1aUUVKUVg="), () => {
  test(reveal("fkheRh9MWktFWlETH11aTVpWUVZYWlEfSlFbH15KWVdaXVpR"), () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    expect(client.clearAway()).toBe(false);

    expect(
      client.setAway("call 12345 now http://spam.example/x and www.foo.com ok"),
    ).toBe(true);
    expect(client.getState().away.text).toBe("call  now  and  ok");
    expect(client.setAway(reveal("Xg==").repeat(250))).toBe(true);
    expect(client.getState().away.text).toBe(reveal("Xg==").repeat(200));
    expect(client.setAway("ü")).toBe(true);
    expect(transport.sent).toEqual([
      reveal("aA4cfhxcXlNTHx9RUEgfH15RWx8fUFQ="),
      (reveal("aA4cfhw=") + String(reveal("Xg==").repeat(200))),
      awayCommand("ü", 0),
    ]);

    expect(client.clearAway()).toBe(true);
    expect(client.getState().away).toEqual({ active: false, text: null });
    expect(transport.sent.at(-1)).toBe(reveal("aA0cfhw="));
  });

  test(reveal("Ul5HelFLTVZaTG9aTWlWWkgfXVpYTVpRRUsfbV5KUhITH3tWXlNQWBIfSlFbH3RQUUxQU1pREmtNXlFMXE1WT0ta"), () => {
    const { client, transport } = createHarness({ maxEntriesPerView: 3 });
    expect(client.getState().consoleEntries.map((entry) => entry.id)).toEqual([
      "c8",
      "c9",
      "c10",
    ]);

    joinSelf(client, transport, "lobby");
    for (let i = 1; i <= 5; i++) {
      transport.say("lobby", "Alice", `m${i}`);
    }
    expect(
      client.getState().rooms.lobby!.entries.map((entry) => entry.text),
    ).toEqual(["m3", "m4", "m5"]);

    client.openDialog("Bob");
    for (let i = 1; i <= 4; i++) {
      transport.line((reveal("V31QXRwPHA8cXhxb") + String(i)));
    }
    expect(
      client.getState().dialogs.bob!.entries.map((entry) => entry.text),
    ).toEqual(["d2", "d3", "d4"]);

    const lastConsoleIds = client
      .getState()
      .consoleEntries.slice(-2)
      .map((entry) => entry.id);
    let notifications = 0;
    const unsubscribe = client.subscribe(() => {
      notifications += 1;
    });
    client.setMaxEntriesPerView(2);
    expect(client.getState().consoleEntries.map((entry) => entry.id)).toEqual(
      lastConsoleIds,
    );
    expect(
      client.getState().rooms.lobby!.entries.map((entry) => entry.text),
    ).toEqual(["m4", "m5"]);
    expect(
      client.getState().dialogs.bob!.entries.map((entry) => entry.text),
    ).toEqual(["d3", "d4"]);
    expect(notifications).toBeGreaterThan(0);
    unsubscribe();
  });

  test(reveal("fFNWWlFLEnNQWB9FWlZYSx9sWkxMVlBRH0pRWx9sWlxNWksTH15dWk0fVFpWUVofb15MTEj8iU1LWk0="), () => {
    const { client, transport } = createHarness({ password: "geheim" });
    client.joinRoom("lobby");
    transport.joinAsSelf("lobby");
    transport.line(reveal("ShxaHH5TVlxa"));
    transport.line(reveal("HFpNTVBN"));
    client.getSessionDetails();

    const entries = client.getState().consoleEntries;
    const serialized = JSON.stringify(entries);
    expect(entries.map((entry) => entry.key)).toContain("console.log.sessionId");
    expect(entries.map((entry) => entry.key)).toContain("console.log.secret");
    expect(serialized).toContain(`tes${"*".repeat(20)}789`);
    expect(serialized).toContain(`012${"*".repeat(26)}def`);
    expect(serialized).not.toContain(TEST_SESSION.session);
    expect(serialized).not.toContain(TEST_SESSION.secret);
    expect(serialized).not.toContain("geheim");
    expect(client.getSessionDetails().session).toBe(TEST_SESSION.session);
    expect(client.getSessionDetails().secret).toBe(TEST_SESSION.secret);

    const empty = createHarness({
      session: { session: "", secret: "" },
    });
    const emptyKeys = empty.client
      .getState()
      .consoleEntries.map((entry) => entry.key);
    expect(emptyKeys).not.toContain("console.log.sessionId");
    expect(emptyKeys).not.toContain("console.log.secret");
  });
});


interface ApiFetchCall {
  url: string;
  method: string | undefined;
  signal: AbortSignal | null | undefined;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createApiFetch(handlers: {
  friends?: () => Response;
  messages?: () => Response;
  spinpoints?: () => Response;
}): { fetchImpl: typeof fetch; calls: ApiFetchCall[] } {
  const calls: ApiFetchCall[] = [];
  const fetchImpl = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url, method: init?.method, signal: init?.signal });
    const path = new URL(url).pathname;
    if (path === reveal("EF5PVhBZTVZaUVtM")) {
      return handlers.friends ? handlers.friends() : jsonResponse([]);
    }
    if (path === reveal("EF5PVhBSTFhWUVlQ")) {
      return handlers.messages
        ? handlers.messages()
        : jsonResponse({
            [reveal("S1BLXlNSXlZTTA==")]: 0,
            [reveal("SlFNWl5bUl5WU0w=")]: 0,
            [reveal("S1BLXlNYXVpRS01WWkw=")]: 0,
            [reveal("SlFNWl5bWF1aUUtNVlpM")]: 0,
            [reveal("SlFNWl5bVlJeWFpcUFJSWlFLTA==")]: 0,
            [reveal("SlFNWl5bXVNQWFxQUlJaUUtM")]: 0,
            [reveal("S1BLXlNYVllLTA==")]: 0,
            [reveal("T1pRW1ZRWFhWWUtM")]: 0,
          });
    }
    if (path === reveal("EFNQWFZREExaS0xaTExWUFE=")) {
      if (init?.method === "POST") {
        const headers = new Headers({ Location: reveal("EFNQWFhaW1ZRAFFQXFdeSwIO") });
        headers.append("set-cookie", "session1=web-secret-1; Path=/; HttpOnly");
        headers.append("set-cookie", "session2=web-secret-2; Path=/");
        return new Response(null, { status: 303, headers });
      }
      return new Response(
        reveal("A1lQTVIfXlxLVlBRAh1MWktMWkxMVlBRHR9SWktXUFsCHU9QTEsdAQ==") +
          reveal("A1ZRT0pLH0tGT1oCHVdWW1taUR0fUV5SWgIdTFpMTFZQUR0fSV5TSloCHUtaTEsSTFpMTFZQURJ+fXwPDg0MCwoJCAcGHQE=") +
          reveal("A1ZRT0pLH0tGT1oCHVdWW1taUR0fUV5SWgIdS15NWFpLHR9JXlNKWgIdEFdQUlodAQ==") +
          reveal("A11KS0tQUR9LRk9aAh1MSl1SVksdAXNQWFZRAxBdSktLUFEBAxBZUE1SAQ=="),
        { status: 200, headers: { "Content-Type": "text/html" } },
      );
    }
    if (path === reveal("EExPVlFPUFZRS0wQ")) {
      return handlers.spinpoints
        ? handlers.spinpoints()
        : new Response(
            reveal("A08BH3tKH1deTEsfXlRLSlpTUx8DXQELDQMQXQEfbE9WUU9KUVRLWhMfW15JUFEfDg8fWFpUXkpZS1ofb0pRVEtaH0pRWx8MDR9UUExLWlFTUExaH29KUVRLWhEfAxBPAQ=="),
            { status: 200, headers: { "Content-Type": "text/html" } },
          );
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe(reveal("fFdeS3xTVlpRSx/dv6wfaFpdEn5vdh9RXlxXH1taUh9zUFhWUQ=="), () => {
  test(reveal("U/ybW0sfeU1aSlFbWh9KUVsffVpRXlxXTVZcV0tWWEpRWFpRH1FeXFcfW1pSH3NQWFZRH1FKTR9aVlFSXlM="), async () => {
    const { fetchImpl, calls } = createApiFetch({
      friends: () =>
        jsonResponse([
          [reveal("Dg=="), " Alice ", reveal("Dg=="), " brb   now ", "1700000000", "u1", "u2"],
        ]),
      messages: () =>
        jsonResponse({
          [reveal("S1BLXlNSXlZTTA==")]: 10,
          [reveal("SlFNWl5bUl5WU0w=")]: 1,
          [reveal("S1BLXlNYXVpRS01WWkw=")]: 3,
          [reveal("SlFNWl5bWF1aUUtNVlpM")]: 0,
          [reveal("SlFNWl5bVlJeWFpcUFJSWlFLTA==")]: 1,
          [reveal("SlFNWl5bXVNQWFxQUlJaUUtM")]: 0,
          [reveal("S1BLXlNYVllLTA==")]: 7,
          [reveal("T1pRW1ZRWFhWWUtM")]: 2,
        }),
    });
    const { client, transport } = createHarness({
      password: "geheim",
      fetchImpl,
      connect: false,
    });
    expect(calls).toHaveLength(0);

    transport.greet();
    expect(calls).toHaveLength(0);
    transport.line(reveal("Xg=="));
    await settle();

    expect(calls).toHaveLength(5);
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
      reveal("EF5PVhBZTVZaUVtM"),
      reveal("EF5PVhBSTFhWUVlQ"),
      reveal("EFNQWFZREExaS0xaTExWUFE="),
      reveal("EFNQWFZREExaS0xaTExWUFE="),
      reveal("EExPVlFPUFZRS0wQ"),
    ]);
    const entries = client.getState().consoleEntries;
    const keys = entries.slice(10).map((entry) => entry.key);
    expect(keys).toContain("console.log.friends.summaryOnline.one");
    expect(keys).not.toContain("console.log.friends.online");
    const friendsEntry = entries.find(
      (entry) => entry.key === "console.log.friends.summaryOnline.one",
    );
    expect(friendsEntry?.params).toEqual({
      count: 1,
      online: 1,
      names: ["Alice"],
    });
    expect(keys).toContain("console.log.notifications.mail.one");
    expect(keys).toContain("console.log.spinpoints");
    expect(keys.indexOf("console.log.spinpoints")).toBeLessThan(
      keys.indexOf("console.log.notifications.mail.one"),
    );
    const spinpointsEntry = entries.find(
      (entry) => entry.key === "console.log.spinpoints",
    );
    expect(spinpointsEntry?.params).toEqual({ count: 42 });
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toContain("geheim");
    expect(serialized).not.toContain("web-secret");

    const before = entries.length;
    transport.state({
      name: "reconnecting",
      reason: "stream-lost",
      attempt: 1,
      maxAttempts: 6,
      retryInMs: 10,
    });
    transport.line(reveal("Xg=="));
    await settle();
    expect(calls).toHaveLength(5);
    expect(
      client
        .getState()
        .consoleEntries.slice(before)
        .some((entry) => entry.key.startsWith("console.log.friends")),
    ).toBe(false);
  });

  test(reveal("XFNQTFoXFh9dTVZcV0sfUFlZWlFaH35RWU1eWFpRH15dH0pRWx9JWk1IVk1ZSx9MT/ybS1offlFLSFBNS1pR"), async () => {
    const calls: string[] = [];
    const signals: Array<AbortSignal | null | undefined> = [];
    const resolvers: Array<(response: Response) => void> = [];
    const fetchImpl = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      calls.push(url);
      signals.push(init?.signal);
      return new Promise<Response>((resolve) => {
        resolvers.push(resolve);
      });
    }) as unknown as typeof fetch;

    const { client, transport } = createHarness({
      password: "geheim",
      fetchImpl,
      connect: false,
    });
    transport.connect();
    await settle();
    expect(calls).toHaveLength(3);
    expect(signals.every((signal) => signal?.aborted === false)).toBe(true);

    const before = client.getState().consoleEntries.length;
    client.close();
    expect(signals.every((signal) => signal?.aborted === true)).toBe(true);

    const friendsResolver = resolvers.find((_resolve, index) =>
      calls[index]!.includes(reveal("EF5PVhBZTVZaUVtM")),
    );
    const messagesResolver = resolvers.find((_resolve, index) =>
      calls[index]!.includes(reveal("EF5PVhBSTFhWUVlQ")),
    );
    const spinpointsResolver = resolvers.find((_resolve, index) =>
      calls[index]!.includes(reveal("EFNQWFZREExaS0xaTExWUFE=")),
    );
    friendsResolver!(
      jsonResponse([[reveal("Dg=="), "Alice", reveal("Dg=="), "brb", "1700000000", "", ""]]),
    );
    messagesResolver!(jsonResponse({ [reveal("SlFNWl5bUl5WU0w=")]: 5 }));
    spinpointsResolver!(new Response("", { status: 500 }));
    await settle();

    const added = client.getState().consoleEntries.slice(before);
    expect(added.map((entry) => entry.key)).toEqual([
      "console.log.connectionClosed",
    ]);
    expect(JSON.stringify(client.getState().consoleEntries)).not.toContain(
      "geheim",
    );
  });

  test(reveal("U1BYUEpLFxYfTFpRW1pLH1oTH0heTUtaSx9eSlkfe01QTx9KUVsfUlpTW1pLH1tWWh9oWl0SbFpMTFZQUR9YWlFeSh9aVlFSXlMfXl0="), async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    let respond: () => Promise<Response> = () =>
      Promise.resolve(new Response("boom", { status: 503 }));
    const fetchImpl = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      calls.push({ url, init });
      return respond();
    }) as unknown as typeof fetch;

    const { client, transport } = createHarness({ fetchImpl });
    transport.manualDrop = true;
    transport.clearSent();

    // fehlgeschlagene invalidation: kein drop, client bleibt offen und nutzbar
    await expect(client.logout()).rejects.toThrow();
    expect(calls).toHaveLength(1);
    expect(transport.sent).toEqual([]);
    expect(transport.closed).toBe(false);
    expect(client.getState().connection).toEqual({ status: "connected" });

    // erneuter versuch: erst invalidation abwarten, dann drop senden
    let releaseFetch: (response: Response) => void = () => {};
    respond = () =>
      new Promise<Response>((resolve) => {
        releaseFetch = resolve;
      });
    let settled = false;
    const pending = client.logout().then(() => {
      settled = true;
    });
    expect(calls).toHaveLength(2);
    expect(transport.sent).toEqual([]);
    expect(transport.closed).toBe(false);
    expect(settled).toBe(false);
    await Promise.resolve();
    expect(settled).toBe(false);

    releaseFetch(new Response(null, { status: 302 }));
    await settle();
    expect(transport.sent).toEqual([reveal("Wg==")]);
    expect(transport.closed).toBe(false);
    expect(settled).toBe(false);

    transport.line(reveal("Wns="));
    transport.completeDrop();
    await pending;
    expect(settled).toBe(true);
    expect(transport.closed).toBe(true);
    expect(client.getState().connection).toEqual({
      status: "disconnected",
      reason: "client-closed",
    });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe(
      (reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpcTVpLAg==") + String(TEST_SESSION.secret)),
    );
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.redirect).toBe("manual");
    expect(calls[0]!.init?.headers).toMatchObject({
      Cookie: `session1=${TEST_SESSION.session}; session2=${TEST_SESSION.session}`,
    });

    await client.logout();
    expect(calls).toHaveLength(2);
    expect(transport.sent).toEqual([reveal("Wg==")]);
  });
});



describe(reveal("bFNeTFcSfVpZWldTWh/dv6wfbVpYVkxLTUYfSlFbH29eTUxaTQ=="), () => {
  test(reveal("Wk1UWlFRSx9RSk0fWfyDV01aUVtaH31aWVpXU1ofSlFbH0tNWlFRSx9xXlJaEx9tUFdeTVhKUlpRS1ofSlFbH2tQVFpR"), () => {
    expect(isCommandInput("/join")).toBe(true);
    expect(isCommandInput("  /JOIN lobby  ")).toBe(true);
    expect(isCommandInput("hello /join")).toBe(false);
    expect(isCommandInput("/ join")).toBe(false);
    expect(isCommandInput("/")).toBe(false);

    expect(parseCommand("/join lobby")).toEqual({
      name: "join",
      rawArgs: "lobby",
      args: ["lobby"],
    });
    expect(parseCommand("  /JOIN   Lobby  ")).toEqual({
      name: "join",
      rawArgs: "Lobby",
      args: ["Lobby"],
    });
    expect(parseCommand("/me   waves   at   everyone  ")).toEqual({
      name: "me",
      rawArgs: "waves   at   everyone",
      args: ["waves", "at", "everyone"],
    });
    expect(parseCommand("/help   ")).toEqual({
      name: "help",
      rawArgs: "",
      args: [],
    });
    expect(parseCommand("hallo")).toBeNull();
    expect(parseCommand("/")).toBeNull();
  });

});

function roomState(
  name: string,
  users: Array<{ nick: string }>,
): RoomState {
  return {
    name,
    visibleName: name,
    topic: null,
    homepage: null,
    forumBoard: null,
    status: "joined",
    users: users.map((user) => ({ ...user, rights: 1, status: "" })),
    entries: [],
    mentions: 0,
    unread: 0,
    ownRights: 0,
    locked: false,
    banList: [],
  };
}

function chatState(overrides: Partial<ChatState> = {}): ChatState {
  return {
    connection: {
      status: "connected",
      attempt: 0,
      maxAttempts: 6,
    },
    latencyMs: null,
    latencyCountingSince: null,
    serverMode: 0,
    serverRights: 0,
    user: "Tester",
    rooms: {},
    roomOrder: [],
    dialogs: {},
    dialogOrder: [],
    activeView: null,
    away: { active: false, text: null },
    consoleEntries: [],
    ...overrides,
  };
}

function dialogState(nick: string) {
  return {
    nick,
    online: true,
    away: false,
    awayText: null,
    typing: false,
    mentions: 0,
    unread: 0,
    entries: [],
  };
}

describe(reveal("XFBST1NaS1pxVlxU"), () => {
  test(reveal("TF5SUlpTSx9VWh9RXlxXH35RTFZcV0sfbV5KUhITH3tWXlNQWBIfUFtaTR90UFFMUFNaURJxVlxUTA=="), () => {
    const candidates = ["Alice", "Alina", "Bob", "Tester"];
    const room = chatState({
      activeView: { kind: "room", id: "lobby" },
      rooms: {
        lobby: roomState("lobby", [
          { nick: "Alice" },
          { nick: "Bob" },
          { nick: "alice" },
          { nick: "Tester" },
        ]),
        other: roomState("other", [{ nick: "Zed" }]),
      },
      roomOrder: ["lobby", "other"],
    });
    expect(collectNickCandidates(room)).toEqual(["Alice", "Bob", "Tester"]);

    const dialog = chatState({
      activeView: { kind: "dialog", id: "alice" },
      dialogs: { alice: dialogState("Alice"), bob: dialogState("Bob") },
      dialogOrder: ["alice", "bob"],
    });
    expect(collectNickCandidates(dialog)).toEqual(["Alice", "Tester"]);

    const consoleView = chatState({
      activeView: null,
      dialogs: { alice: dialogState("Alice"), bob: dialogState("Bob") },
      dialogOrder: ["alice", "bob"],
    });
    expect(collectNickCandidates(consoleView)).toEqual([
      "Alice",
      "Bob",
      "Tester",
    ]);

    expect(
      findNickMatches("al", ["Tester", "Alina", "Bob", "ALICE", "alice"]),
    ).toEqual(["ALICE", "Alina"]);
    expect(findNickMatches("", ["Alice"])).toEqual([]);

    expect(getNickWordAtCursor("hallo Al", 8)).toEqual({
      start: 6,
      end: 8,
      query: "Al",
    });
    expect(getNickWordAtCursor("hallo Alice!", 8)).toEqual({
      start: 6,
      end: 12,
      query: "Al",
    });
    expect(getNickWordAtCursor("   ", 1)).toBeNull();
    expect(getNickWordAtCursor("Al", 0)).toBeNull();

    const first = completeNick({
      value: "al",
      cursor: 2,
      candidates,
      contextKey: "room:lobby",
    });
    expect(first?.value).toBe("Alice:");
    expect(first?.cursor).toBe(6);
    expect(first?.start).toBe(0);
    expect(first?.end).toBe(2);

    const second = completeNick({
      value: first!.value,
      cursor: first!.cursor,
      candidates,
      contextKey: "room:lobby",
      previous: first!.session,
    });
    expect(second?.value).toBe("Alina:");

    const wrapped = completeNick({
      value: second!.value,
      cursor: second!.cursor,
      candidates,
      contextKey: "room:lobby",
      previous: second!.session,
    });
    expect(wrapped?.value).toBe("Alice:");

    const backwards = completeNick({
      value: first!.value,
      cursor: first!.cursor,
      candidates,
      contextKey: "room:lobby",
      previous: first!.session,
      direction: -1,
    });
    expect(backwards?.value).toBe("Alina:");
  });
});

const tmpDirs: string[] = [];

function makeTempDir(): string {
  const dir = join(
    process.cwd(),
    "tmp",
    `settings-test-${process.pid}-${Math.random().toString(36).slice(2)}`,
  );
  mkdirSync(dir, { recursive: true });
  tmpDirs.push(dir);
  return dir;
}

describe(reveal("T1pNTFZMS1pRXFof3b+sH2leU1ZbVlpNSlFY"), () => {
  test(reveal("/INdWk1RVlJSSx9RSk0fXVpUXlFRS1ofeVpTW1pNH0pRWx9LTVpRUUsfZUpYXlFYTFteS1pRH0lQUR9vTVBZVlNaUQ=="), () => {
    const raw = {
      theme: "light",
      locale: "de",
      sidebar: false,
      sidebarPosition: "left",
      rejoinOnIdle: true,
      highlightMentions: false,
      transparentBackground: true,
      autoUpdateCheck: false,
      chatBufferLimit: 250,
      terminalBackground: false,
      imageProtocol: "iterm2",
      showTimestamps: false,
      showAwayBackMessages: false,
      textFormatting: {
        nicknames: "normal",
        chat: "italic",
        userList: "invalid",
        input: "bold",
        extra: "bold",
      },
      password: "secret",
      session: "abc",
      secret: "xyz",
      credentials: {
        user: "Tester",
        password: "geheim",
        target: "spin-erotic",
      },
    };
    expect(parseSettings(raw)).toEqual({
      theme: "light",
      locale: "de",
      sidebar: false,
      sidebarPosition: "left",
      rejoinOnIdle: true,
      highlightMentions: false,
      transparentBackground: true,
      autoUpdateCheck: false,
      chatBufferLimit: 250,
      terminalBackground: false,
      imageProtocol: "iterm2",
      showTimestamps: false,
      showAwayBackMessages: false,
      textFormatting: {
        nicknames: "normal",
        chat: "italic",
        input: "bold",
      },
    });
    expect(parseSettings({ imageProtocol: "auto" })).toEqual({
      imageProtocol: "auto",
    });
    expect(
      parseSettings({
        autoUpdateCheck: "yes",
        chatBufferLimit: 300,
        terminalBackground: 1,
        imageProtocol: "blocks",
        sidebarPosition: "middle",
        showTimestamps: "no",
        showAwayBackMessages: "no",
        textFormatting: { chat: "fett", nicknames: "bold" },
      }),
    ).toEqual({});
    expect(
      parseTextFormatting({ nicknames: "bold", chat: "normal", input: "italic" }),
    ).toEqual({ input: "italic" });
    expect(resolveTextFormatting({ chat: "bold" })).toEqual({
      nicknames: "bold",
      chat: "bold",
      userList: "normal",
      input: "normal",
    });
    expect(textFormattingOverrides(resolveTextFormatting({}))).toEqual({});
    expect(textFormattingOverrides({ chat: "italic", nicknames: "bold" })).toEqual({
      chat: "italic",
    });

    expect(
      parseSettingsDocument({
        credentials: {
          user: "  Tester  ",
          password: "geheim",
          target: "spin-erotic",
        },
      }),
    ).toEqual({
      profiles: {},
      credentials: {
        user: "Tester",
        password: "geheim",
        target: "spin-erotic",
      },
    });

    for (const credentials of [
      null,
      "text",
      42,
      [],
      {},
      { user: "   ", password: "pw", target: "spinchat" },
      { user: "Tester", password: "", target: "spinchat" },
      { user: "Tester", password: "pw", target: "unbekannt" },
      { user: 1, password: "pw", target: "spinchat" },
      { user: "Tester", password: 2, target: "spinchat" },
    ]) {
      expect(parseSettingsDocument({ credentials })).toEqual({ profiles: {} });
    }

    expect(
      parseSettingsDocument({
        theme: "light",
        credentials: {
          user: "  Schiach ",
          password: "geheim",
          target: "spinchat",
        },
      }),
    ).toEqual({
      profiles: { schiach: { theme: "light" } },
      credentials: {
        user: "Schiach",
        password: "geheim",
        target: "spinchat",
      },
    });
    expect(parseSettingsDocument({ theme: "light" })).toEqual({
      profiles: { "": { theme: "light" } },
    });
    expect(profileKey("  Schiach  ")).toBe("schiach");

    expect(
      parseSettings({
        userColors: {
          " Alice ": "#ABC",
          Bob: "bad",
          "  ": "#123456",
          Carol: 42,
        },
      }),
    ).toEqual({
      userColors: { alice: "#aabbcc" },
    });
    for (const userColors of [null, "text", 42, []]) {
      expect(parseSettings({ userColors })).toEqual({});
    }

    expect(parseSettings({ sidebar: null })).toEqual({ sidebar: null });
    expect(parseSettings({ loggedInMs: 1234.9 })).toEqual({ loggedInMs: 1234 });
    for (const loggedInMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "42", null, true, []]) {
      expect(parseSettings({ loggedInMs })).toEqual({});
    }
    expect(
      parseSettings({ theme: "neon", locale: "fr", sidebar: "auto" }),
    ).toEqual({});
    for (const value of [null, undefined, "text", 42, true, []]) {
      expect(parseSettings(value)).toEqual({});
      expect(parseSettingsDocument(value)).toEqual({ profiles: {} });
    }
  });
});

describe(reveal("T1pNTFZMS1pRXFof3b+sH3VscHEfSlFbH2xaTVZeU1ZMVlpNSlFY"), () => {
  test(reveal("XVpXXlFbWlNLH2BgT01QS1BgYBJsXFdT/INMTFpTH1ZRH29NUFlWU1pRH0pRWx9xSktFWk1ZXk1dWlEfXlNMH1pWWFpRWh97XktaUQ=="), () => {
    const raw = JSON.parse(
      reveal("RB1PTVBZVlNaTB0FRB1gYE9NUEtQYGAdBUQdS1daUlodBR1bXk1UHRMdSkxaTXxQU1BNTB0FRB1gYE9NUEtQYGAdBR0cfn18HUJCQkI="),
    ) as unknown;
    const document = parseSettingsDocument(raw);
    expect(Object.getPrototypeOf(document.profiles)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(document.profiles, "__proto__")).toBe(
      true,
    );
    const profile = document.profiles["__proto__"];
    expect(profile?.theme).toBe("dark");
    expect(
      Object.prototype.hasOwnProperty.call(profile?.userColors ?? {}, "__proto__"),
    ).toBe(true);
    expect(profile?.userColors?.["__proto__"]).toBe("#aabbcc");
    expect(({} as { theme?: string }).theme).toBeUndefined();
    expect(({} as { alice?: string }).alice).toBeUndefined();

    const serialized = serializeSettings(document);
    const parsed = JSON.parse(serialized) as {
      profiles: Record<string, { theme?: string }>;
    };
    expect(Object.getPrototypeOf(parsed.profiles)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(parsed.profiles, "__proto__")).toBe(
      true,
    );
    expect(parsed.profiles["__proto__"]?.theme).toBe("dark");
    expect(serialized).toContain('"__proto__"');

    const memory = createMemorySettingsStore(document);
    const copy = memory.load();
    expect(Object.getPrototypeOf(copy.profiles)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(copy.profiles, "__proto__")).toBe(
      true,
    );
    expect(({} as { theme?: string }).theme).toBeUndefined();
  });

});


describe(reveal("T1pNTFZMS1pRXFof3b+sH3teS1pWEmxLUE1a"), () => {
  afterEach(() => {
    while (tmpDirs.length > 0) {
      const dir = tmpDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  test(reveal("UlZYTVZaTUsfflNLWVBNUl5LH0pRWx90U15NS1pHSxJlSlheUVhMW15LWlEfXVpWUh9zXltaUQ=="), () => {
    const dir = makeTempDir();
    const path = join(dir, "settings.json");
    const store = createFileSettingsStore(path);

    writeFileSync(
      path,
      JSON.stringify({
        theme: "light",
        credentials: {
          user: "Tester",
          password: "alt-geheim",
          target: "spin-erotic",
        },
      }),
      "utf8",
    );
    const migratedExpected = {
      profiles: { tester: { theme: "light" as const } },
      credentials: {
        user: "Tester",
        password: "alt-geheim",
        target: "spin-erotic" as const,
      },
    };
    expect(store.load()).toEqual(migratedExpected);
    const migrated = readFileSync(path, "utf8");
    expect(migrated).not.toContain("alt-geheim");
    expect(migrated).not.toContain("Tester");
    const migratedJson = JSON.parse(migrated) as {
      profiles?: unknown;
      credentials?: unknown;
    };
    expect(migratedJson.profiles).toEqual({ tester: { theme: "light" } });
    expect(typeof migratedJson.credentials).toBe("string");
    expect(store.load()).toEqual(migratedExpected);

    writeFileSync(path, JSON.stringify({ locale: "de" }), "utf8");
    expect(store.load()).toEqual({ profiles: { "": { locale: "de" } } });

    writeFileSync(
      path,
      JSON.stringify({ theme: "dark", credentials: "fremd:AAAA" }),
      "utf8",
    );
    expect(store.load()).toEqual({
      profiles: { "": { theme: "dark" } },
    });
  });
});




describe(reveal("UlpRS1ZQUUwf3b+sH3pNVFpRUUpRWA=="), () => {
  test(reveal("Wk1UWlFRSx9bWlEfWlZYWlFaUR9xVlxUH1xeTFoSVlFMWlFMVktWSR9eUR9oUE1LWE1aUUVaUQ=="), () => {
    expect(mentionsNick("Hey XENO!", "xeno")).toBe(true);
    expect(mentionsNick("@xeno, kommst du?", "xeno")).toBe(true);
    expect(mentionsNick("xenomorph", "xeno")).toBe(false);
    expect(mentionsNick("xeno_1", "xeno")).toBe(false);
    expect(mentionsNick("hi a.b!", "a.b")).toBe(true);
    expect(mentionsNick("hi axb", "a.b")).toBe(false);
    expect(mentionsNick("hi _xeno", "_xeno")).toBe(true);
    expect(mentionsNick("foo_xeno", "_xeno")).toBe(false);
    expect(mentionsNick("hallo", "   ")).toBe(false);
  });
});

const ENCODER = new TextEncoder();

function textResult(
  text: string,
  mimeType = "text/plain",
): ClipboardReadResult {
  return {
    status: "read",
    representation: { mimeType, bytes: ENCODER.encode(text) },
  };
}

function createFakeRenderer(oscResult = true) {
  const oscWrites: string[] = [];
  let result = oscResult;
  let throwOnCopy = false;
  const renderer: RendererClipboardBoundary = {
    capabilities: { remote: false, osc52_support: "supported" },
    copyToClipboardOSC52(text: string): boolean {
      oscWrites.push(text);
      if (throwOnCopy) throw new Error("osc52 fehlgeschlagen");
      return result;
    },
    clearClipboardOSC52(): boolean {
      return true;
    },
  };
  return {
    renderer,
    oscWrites,
    setOscResult(value: boolean) {
      result = value;
    },
    setThrowOnCopy(value: boolean) {
      throwOnCopy = value;
    },
  };
}

function createFakeTerminal(remote = false): TerminalClipboardAdapter {
  return {
    remote,
    writeText: () => ({ status: "attempted", capability: "supported" }),
    clear: () => ({ status: "attempted", capability: "supported" }),
  };
}

function createFakeHost() {
  let disposes = 0;
  const host: HostClipboardService = {
    maxWriteBytes: 8 * 1024 * 1024,
    read: async () => ({ status: "empty" }),
    writeText: async () => ({ status: "written" }),
    clear: async () => ({ status: "cleared" }),
    dispose: async () => {
      disposes += 1;
    },
  };
  return {
    host,
    get disposes() {
      return disposes;
    },
  };
}

interface FakeServiceOptions {
  read?: (options: ClipboardReadOptions) => Promise<ClipboardReadResult>;
  writeText?: (
    text: string,
    options: ClipboardWriteOptions,
  ) => Promise<ClipboardWriteResult>;
  dispose?: () => Promise<void>;
}

function createFakeService(options: FakeServiceOptions = {}) {
  const reads: ClipboardReadOptions[] = [];
  const writes: { text: string; options: ClipboardWriteOptions }[] = [];
  let disposes = 0;
  const service: ClipboardService = {
    read(readOptions) {
      reads.push(readOptions);
      return options.read
        ? options.read(readOptions)
        : Promise.resolve({ status: "empty" });
    },
    writeText(text, writeOptions) {
      writes.push({ text, options: writeOptions });
      return options.writeText
        ? options.writeText(text, writeOptions)
        : Promise.resolve({
            host: { status: "written" },
            terminal: { status: "not-attempted", capability: "supported" },
          });
    },
    clear: async () => ({
      host: { status: "not-attempted" },
      terminal: { status: "not-attempted", capability: "unknown" },
    }),
    dispose: async () => {
      disposes += 1;
      if (options.dispose) await options.dispose();
    },
  };
  return {
    service,
    reads,
    writes,
    get disposes() {
      return disposes;
    },
  };
}

describe(reveal("TF5RVktWRVp8U1ZPXVBeTVtvXkxLWg=="), () => {
  test(reveal("WlFLWVpNUUsffnFsdhJsWk5KWlFFWlEfSlFbH2xLWkpaTUVaVlxXWlETH11aV/ybU0sfelJQVVZMH0pRWx9qUl1N/INcV1o="), () => {
    const input =
      "\x1b[31mHallo\x1b[0m 😊\nWelt\r\t!\x07\x7f\x85\x1b]0;Titel\x07Ende";
    expect(sanitizeClipboardPaste(input)).toBe("Hallo 😊\nWelt\r\t!Ende");
    expect(sanitizeClipboardPaste("Grüße 👋 :smile:")).toBe(
      "Grüße 👋 :smile:",
    );
  });
});

describe(reveal("XE1aXktabVpRW1pNWk18U1ZPXVBeTVsf3b+sH2xcV01aVl1aUQ=="), () => {
  test(reveal("Wk1FWkpYSx97VlpRTEtaH1NeRUYfSlFbH0xcV01aVl1LH/yDXVpNH11aTEsSXkleVlNeXVNa"), async () => {
    const fakeRenderer = createFakeRenderer();
    const fakeHost = createFakeHost();
    const terminal = createFakeTerminal(false);
    const fakeService = createFakeService();
    const seenOptions: ClipboardOptions[] = [];
    let hostCalls = 0;
    let terminalCalls = 0;
    let serviceCalls = 0;

    const clipboard = createRendererClipboard(fakeRenderer.renderer, {
      createHostClipboard: () => {
        hostCalls += 1;
        return fakeHost.host;
      },
      createClipboard: (options) => {
        serviceCalls += 1;
        seenOptions.push(options);
        return fakeService.service;
      },
      createTerminalAdapter: () => {
        terminalCalls += 1;
        return terminal;
      },
    });

    expect(await clipboard.writeText("")).toBe(false);
    expect(hostCalls).toBe(0);

    expect(await clipboard.writeText("Hallo 😊")).toBe(true);
    expect(hostCalls).toBe(1);
    expect(terminalCalls).toBe(1);
    expect(serviceCalls).toBe(1);
    expect(seenOptions[0]?.host).toBe(fakeHost.host);
    expect(seenOptions[0]?.terminal).toBe(terminal);
    expect(fakeService.writes).toEqual([
      { text: "Hallo 😊", options: { destination: "best-available" } },
    ]);
    expect(fakeRenderer.oscWrites).toEqual([]);

    expect(await clipboard.writeText("Zweiter")).toBe(true);
    expect(hostCalls).toBe(1);
    expect(serviceCalls).toBe(1);

    const failedRenderer = createFakeRenderer();
    const failed = createFakeService({
      writeText: async () => ({
        host: { status: "failed", error: new Error("host") },
        terminal: { status: "local-failure", capability: "unknown" },
      }),
    });
    const failedClipboard = createRendererClipboard(failedRenderer.renderer, {
      createHostClipboard: () => createFakeHost().host,
      createClipboard: () => failed.service,
    });
    expect(await failedClipboard.writeText("Text")).toBe(false);
    expect(failedRenderer.oscWrites).toEqual([]);
  });

});

