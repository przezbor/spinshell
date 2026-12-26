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
import {
  COMMAND_GROUP_KEYS,
  HOME_COMMANDS,
  SLASH_COMMANDS,
  executeCommand,
  filterCommands,
  isCommandInput,
  parseCommand,
  suggestCommands,
  type CommandContext,
  type CommandGroup,
} from "../src/app/commands";
import {
  collectNickCandidates,
  completeNick,
  findNickMatches,
  getNickWordAtCursor,
  type NickCompletionSession,
} from "../src/app/nickCompletion";
import { mentionsNick } from "../src/spinchat/chat/mentions";
import type { NowPlayingAction } from "../src/app/nowPlaying";
import type { CredentialCipher } from "../src/app/credentialCipher";
import {
  createFileSettingsStore,
  createMemorySettingsStore,
  defaultSettingsPath,
  parseSettings,
  parseSettingsDocument,
  parseSettingsJson,
  profileKey,
  serializeSettings,
} from "../src/app/persistence";
import {
  SETTINGS_COLOR_ROW_COUNT,
  SETTINGS_RESET_ALL_ROW,
  SETTINGS_TABS,
  SETTINGS_TRANSPARENCY_ROW,
  TEXT_FORMAT_AREAS,
  TEXT_FORMATS,
  autoUpdateCheckKey,
  colorSettingDescKey,
  colorSettingLabelKey,
  cycleAutoUpdateCheck,
  cycleChatBufferLimit,
  cycleHighlightMentions,
  cycleImageProtocol,
  cycleIndex,
  cycleLocale,
  cycleRejoinOnIdle,
  cycleSettingsTab,
  cycleShowTimestamps,
  cycleSidebar,
  cycleSidebarPosition,
  cycleTerminalBackground,
  cycleTextFormat,
  cycleTheme,
  cycleTransparency,
  cycleValue,
  highlightMentionsKey,
  imageProtocolKey,
  parseTextFormatting,
  rejoinOnIdleKey,
  resolveTextFormatting,
  showTimestampsKey,
  sidebarPositionKey,
  sidebarPreferenceKey,
  terminalBackgroundKey,
  textFormatAreaDescKey,
  textFormatAreaLabelKey,
  textFormatKey,
  textFormattingOverrides,
  transparencyKey,
} from "../src/app/settings";
import type { FeedbackTone, OverlayState } from "../src/app/types";
import {
  buildUserMenu,
  userMenuActionIndexes,
  type UserMenuAction,
  type UserMenuEntry,
} from "../src/app/userMenu";
import {
  de,
  en,
  setLocale,
  type LocaleCode,
  type TranslationKey,
} from "../src/i18n";
import {
  ChatClient,
  type ChatState,
  type RoomState,
  type RoomUserEntry,
  type TranscriptEntry,
} from "../src/spinchat/chat/client";
import {
  awayCommand,
  backCommand,
  closeDialogCommand,
  dialogCheckCommand,
  dialogEmoteCommand,
  dialogNoticeCommand,
  dialogSayCommand,
  joinRoomCommand,
  leaveRoomCommand,
  openDialogCommand,
  roomEmoteCommand,
  roomModeCommand,
  roomModerationCommand,
  roomSayCommand,
  roomWarnCommand,
} from "../src/spinchat/chat/protocol";
import type { ChatTransportOptions } from "../src/spinchat/chat/transport";
import { COLOR_SETTINGS, type ThemePreference } from "../src/theme";
import {
  createHarness,
  FakeTransport,
  TEST_SESSION,
  type HarnessOptions,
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

describe("ChatClient – Lebenszyklus und Handshake", () => {
  test("connect() ist idempotent; getState() liefert Kopien; close() beendet endgültig", () => {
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

  test("Handshake setzt Serverdaten, betritt ausstehende Räume und sendet Away", () => {
    const h = createHarness({ connect: false });
    expect(h.client.getState().connection).toEqual({ status: "connecting" });
    h.transport.greet(5, 2);
    expect(h.client.getState().serverMode).toBe(5);
    h.transport.line("!37");
    expect(h.client.getState().serverRights).toBe(37);
    expect(h.client.joinRoom("lobby")).toBe(true);
    expect(h.client.joinRoom("talk")).toBe(true);
    h.transport.connect(4);
    expect(h.transport.sent).toEqual(["u#e#", "s", "clobby", "ctalk", "W2#A#"]);
    expect(h.client.getState().connection).toEqual({ status: "connected" });

    const away = createHarness({ connect: false });
    expect(away.client.setAway("brb ü")).toBe(true);
    away.transport.connect(0);
    expect(away.transport.sent).toEqual([
      "u#e#",
      "s",
      awayCommand("brb ü", 0),
    ]);
  });

  test("Latenz zählt während der Messung und wird in ganzen Millisekunden gespeichert", () => {
    const { client, transport } = createHarness();
    transport.latencyStart(1000);
    expect(client.getState().latencyCountingSince).toBe(1000);
    expect(client.getState().latencyMs).toBeNull();
    transport.latency(201.9);
    expect(client.getState().latencyCountingSince).toBeNull();
    expect(client.getState().latencyMs).toBe(201);
    transport.reconnect("test");
    expect(client.getState().latencyMs).toBeNull();
    expect(client.getState().latencyCountingSince).toBeNull();
  });
});

describe("ChatClient – Räume", () => {
  test("joinRoom/leaveRoom senden Kommandos, behandeln Namen case-insensitiv und wählen Fallback", () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    expect(client.joinRoom("bar")).toBe(true);
    expect(transport.sent).toEqual(["cbar"]);

    transport.joinAsSelf("Bar", 17);
    transport.roomUsers("Bar", [
      { nick: "Tester", rights: 17, status: "f" },
      { nick: "Alice", rights: 1, status: "m:f:p" },
    ]);
    transport.say("Bar", "Alice", "hallo");
    transport.line("pBar#Bar#0##");
    expect(client.getState().roomOrder).toEqual(["bar"]);
    expect(client.getState().rooms.bar).toMatchObject({
      visibleName: "Bar",
      status: "joined",
      ownRights: 2,
    });

    transport.clearSent();
    expect(client.sendRoomMessage("BAR", "hi")).toBe(true);
    expect(transport.sent).toEqual(["gbar#a#hi"]);
    client.openDialog("Alice");
    expect(client.selectRoom("BAR")).toBe(true);
    transport.clearSent();
    expect(client.joinRoom("Bar")).toBe(true);
    expect(transport.sent).toEqual([]);
    expect(client.leaveRoom("BAR")).toBe(true);
    expect(transport.sent).toEqual(["dbar"]);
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

  test("Raum-Nachrichten landen im Transcript, Highlight-Zähler zählt nur im Hintergrund", () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    joinSelf(client, transport, "quiet");
    client.selectRoom("lobby");
    transport.clearSent();

    transport.say("lobby", "Alice", "hello");
    transport.say("lobby", "tester", "my line");
    transport.emote("lobby", "Tester", "nods");
    expect(client.getState().rooms.lobby!.mentions).toBe(0);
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
    transport.emote("quiet", "tester", "Tester nods");
    transport.joinUser("quiet", "Bob");
    transport.leaveUser("quiet", "Bob", "A");
    expect(client.getState().rooms.quiet!.mentions).toBe(2);
    expect(client.selectRoom("quiet")).toBe(true);
    expect(client.getState().rooms.quiet!.mentions).toBe(0);
  });

  test("Senden im Raum prüft Status, Text und Verbindung", () => {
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
      "globby#a#hello",
      roomSayCommand("lobby", "hällo", 0),
      "globby#c#waves",
    ]);

    transport.state({
      name: "closed",
      reason: "http-500",
      httpStatus: 500,
      fatal: true,
    });
    expect(client.sendRoomMessage("lobby", "hi")).toBe(false);
  });

  test("Moderations- und Serveraktionen prüfen Rechte und Verbindung", () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    joinSelf(client, transport, "low", 3);
    transport.clearSent();

    expect(client.warnUser("lobby", "Bob", "  stop  ")).toBe(true);
    expect(client.warnUser("low", "Bob", "reason")).toBe(false);
    expect(client.warnUser("lobby", "", "reason")).toBe(false);
    expect(client.moderate("lobby", "B", "Bob")).toBe(true);
    expect(client.moderate("low", "B", "Bob")).toBe(false);
    expect(client.moderate("lobby", "a", "")).toBe(false);
    expect(client.serverKickBan("Bob")).toBe(false);
    transport.line("!37");
    expect(client.serverKickBan("Bob")).toBe(true);
    expect(client.serverMute("Bob")).toBe(true);
    expect(client.serverKickBan("  ")).toBe(false);
    expect(transport.sent).toEqual([
      roomWarnCommand("lobby", "Bob", "stop", 0),
      "|lobby#B#Bob#",
      "2a#Bob",
      "EBob",
    ]);

    transport.state({ name: "closed", reason: "http-500", fatal: true });
    expect(client.warnUser("lobby", "Bob", "x")).toBe(false);
    expect(client.moderate("lobby", "B", "Bob")).toBe(false);
    expect(client.serverKickBan("Bob")).toBe(false);
  });
});

describe("ChatClient – Verbindung", () => {
  test("Fatale Disconnects und Auth-Fehler beenden den Client", () => {
    const kicked = createHarness();
    kicked.transport.disconnect("A");
    expect(kicked.client.getState().connection).toEqual({
      status: "error",
      reason: "kicked",
      fatal: true,
      detail: "A",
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
    banned.transport.disconnect("B");
    expect(banned.client.getState().connection).toEqual({
      status: "error",
      reason: "banned",
      fatal: true,
      detail: "B",
    });

    const auth = createHarness();
    auth.transport.line("b");
    expect(auth.client.getState().connection).toEqual({
      status: "error",
      reason: "auth-failed",
      fatal: true,
    });
    expect(auth.transport.closed).toBe(true);
  });

  test("Reconnect meldet Verlust, betritt Räume neu und stellt Dialoge wieder her", () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    client.openDialog("Bob");
    client.selectRoom("lobby");
    transport.line("hBob#0#0#0#keypress#1");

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
    transport.line("a");
    state = client.getState();
    expect(state.connection).toEqual({ status: "connected" });
    expect(transport.sent).toEqual(["u#e#Bob", "s", "clobby", "W2#A#"]);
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
  });
});

describe("ChatClient – Dialoge", () => {
  test("Dialoge öffnen sich per Befehl oder eingehender Nachricht und zählen Highlights", () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    expect(client.openDialog("   ")).toBe(false);
    expect(client.openDialog("tester")).toBe(false);
    expect(client.openDialog(" Alice ")).toBe(true);
    let state = client.getState();
    expect(state.dialogOrder).toEqual(["alice"]);
    expect(state.activeView).toEqual({ kind: "dialog", id: "alice" });
    expect(transport.sent).toEqual(["u#a#Alice", "hAlice#0#0#check"]);
    expect(client.closeDialog("Alice")).toBe(true);
    transport.clearSent();

    transport.line("hBob#0#0#a#hey Tester");
    state = client.getState();
    expect(state.dialogOrder).toEqual(["bob"]);
    expect(state.dialogs.bob).toMatchObject({ nick: "Bob", mentions: 1 });
    expect(state.activeView).toBeNull();
    expect(transport.sent).toEqual(["u#a#Bob"]);
    expect(client.selectDialog("bob")).toBe(true);
    expect(client.getState().dialogs.bob!.mentions).toBe(0);
    transport.line("hBob#0#0#a#second Tester");
    expect(client.getState().dialogs.bob!.mentions).toBe(0);
  });

  test("Dialog-Nachrichten, Emotes, Notices und Tippen senden passende Kommandos", () => {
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
      "hAlice#1#a#hi",
      dialogSayCommand("Alice", "ü", 0),
      "hAlice#1#c#waves",
      "hAlice#2#0#keypress#1",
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

  test("Dialoge schließen per closeDialog oder Server-Ereignis mit Fallback", () => {
    const { client, transport } = createHarness();
    joinSelf(client, transport, "lobby");
    client.openDialog("Alice");
    transport.clearSent();

    expect(client.closeDialog("ALICE")).toBe(true);
    expect(transport.sent).toEqual(["u#b#Alice"]);
    expect(client.getState().activeView).toEqual({
      kind: "room",
      id: "lobby",
    });

    client.openDialog("Bob");
    transport.line("u#f#bob");
    expect(client.getState().dialogs.bob).toBeUndefined();
    expect(client.getState().activeView).toEqual({
      kind: "room",
      id: "lobby",
    });
    expect(client.closeDialog("missing")).toBe(false);
  });

  test("Dialogstatus aktualisiert Online, Away und Tippen", () => {
    const { client, transport } = createHarness();
    client.openDialog("Alice");

    transport.line("=Alice#i#gone");
    expect(client.getState().dialogs.alice).toMatchObject({
      away: true,
      awayText: "gone",
    });
    transport.line("hAlice#0#0#0#keypress#1");
    expect(client.getState().dialogs.alice!.typing).toBe(true);

    transport.line("hAlice#0#0#a#hello");
    let dialog = client.getState().dialogs.alice!;
    expect(dialog.away).toBe(false);
    expect(dialog.awayText).toBeNull();
    expect(dialog.typing).toBe(false);
    const entries = dialog.entries;
    expect(entries[entries.length - 2]).toMatchObject({
      key: "dialog.away.off",
    });
    expect(lastEntry(entries)).toMatchObject({
      type: "message",
      text: "hello",
    });

    transport.line("xALICE");
    dialog = client.getState().dialogs.alice!;
    expect(dialog.online).toBe(false);
    expect(lastEntry(dialog.entries)).toMatchObject({
      key: "dialog.state.offline",
    });
  });
});

describe("ChatClient – Abwesenheit und Begrenzung", () => {
  test("Away setzen, bereinigen und aufheben", () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    expect(client.clearAway()).toBe(false);

    expect(
      client.setAway("call 12345 now http://spam.example/x and www.foo.com ok"),
    ).toBe(true);
    expect(client.getState().away.text).toBe("call  now  and  ok");
    expect(client.setAway("a".repeat(250))).toBe(true);
    expect(client.getState().away.text).toBe("a".repeat(200));
    expect(client.setAway("ü")).toBe(true);
    expect(transport.sent).toEqual([
      "W1#A#call  now  and  ok",
      `W1#A#${"a".repeat(200)}`,
      awayCommand("ü", 0),
    ]);

    expect(client.clearAway()).toBe(true);
    expect(client.getState().away).toEqual({ active: false, text: null });
    expect(transport.sent.at(-1)).toBe("W2#A#");
  });

  test("maxEntriesPerView begrenzt Raum-, Dialog- und Konsolen-Transcripte", () => {
    const { client, transport } = createHarness({ maxEntriesPerView: 3 });
    expect(client.getState().consoleEntries.map((entry) => entry.id)).toEqual([
      "c6",
      "c7",
      "c8",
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
      transport.line(`hBob#0#0#a#d${i}`);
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

  test("Client-Log zeigt Session und Secret, aber keine Passwörter", () => {
    const { client, transport } = createHarness({ password: "geheim" });
    client.joinRoom("lobby");
    transport.joinAsSelf("lobby");
    transport.line("u#e#Alice");
    transport.line("#error");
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
    if (path === "/api/friends") {
      return handlers.friends ? handlers.friends() : jsonResponse([]);
    }
    if (path === "/api/msginfo") {
      return handlers.messages
        ? handlers.messages()
        : jsonResponse({
            totalmails: 0,
            unreadmails: 0,
            totalgbentries: 0,
            unreadgbentries: 0,
            unreadimagecomments: 0,
            unreadblogcomments: 0,
            totalgifts: 0,
            pendinggifts: 0,
          });
    }
    if (path === "/login/setsession") {
      if (init?.method === "POST") {
        const headers = new Headers({ Location: "/loggedin?nochat=1" });
        headers.append("set-cookie", "session1=web-secret-1; Path=/; HttpOnly");
        headers.append("set-cookie", "session2=web-secret-2; Path=/");
        return new Response(null, { status: 303, headers });
      }
      return new Response(
        '<form action="setsession" method="post">' +
          '<input type="hidden" name="session" value="test-session-ABC0123456789">' +
          '<input type="hidden" name="target" value="/home">' +
          '<button type="submit">Login</button></form>',
        { status: 200, headers: { "Content-Type": "text/html" } },
      );
    }
    if (path === "/spinpoints/") {
      return handlers.spinpoints
        ? handlers.spinpoints()
        : new Response(
            "<p> Du hast aktuell <b>42</b> Spinpunkte, davon 10 gekaufte Punkte und 32 kostenlose Punkte. </p>",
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

describe("ChatClient – Web-API nach dem Login", () => {
  test("lädt Freunde und Benachrichtigungen nach dem Login nur einmal", async () => {
    const { fetchImpl, calls } = createApiFetch({
      friends: () =>
        jsonResponse([
          ["1", " Alice ", "1", " brb   now ", "1700000000", "u1", "u2"],
        ]),
      messages: () =>
        jsonResponse({
          totalmails: 10,
          unreadmails: 1,
          totalgbentries: 3,
          unreadgbentries: 0,
          unreadimagecomments: 1,
          unreadblogcomments: 0,
          totalgifts: 7,
          pendinggifts: 2,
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
    transport.line("a");
    await settle();

    expect(calls).toHaveLength(5);
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
      "/api/friends",
      "/api/msginfo",
      "/login/setsession",
      "/login/setsession",
      "/spinpoints/",
    ]);
    const entries = client.getState().consoleEntries;
    const keys = entries.slice(8).map((entry) => entry.key);
    expect(keys).toContain("console.log.friends.summary.one");
    expect(keys).toContain("console.log.friends.online");
    expect(keys).toContain("console.log.notifications.mail.one");
    expect(keys).toContain("console.log.spinpoints");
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
    transport.line("a");
    await settle();
    expect(calls).toHaveLength(5);
    expect(
      client
        .getState()
        .consoleEntries.slice(before)
        .some((entry) => entry.key.startsWith("console.log.friends")),
    ).toBe(false);
  });

  test("Fehler einer Abfrage blockieren die andere nicht", async () => {
    const { fetchImpl, calls } = createApiFetch({
      friends: () => new Response("boom", { status: 500 }),
      messages: () => jsonResponse({ unreadmails: 2 }),
      spinpoints: () => new Response("boom", { status: 500 }),
    });
    const { client } = createHarness({ password: "pw", fetchImpl });
    await settle();

    expect(calls).toHaveLength(5);
    expect(
      client
        .getState()
        .consoleEntries.slice(8)
        .map((entry) => [entry.level, entry.key]),
    ).toEqual([
      ["error", "console.log.friends.failed"],
      ["info", "console.log.notifications.mail.other"],
      ["error", "console.log.spinpoints.failed"],
    ]);
  });

  test("close() bricht offene Anfragen ab und verwirft späte Antworten", async () => {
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
      calls[index]!.includes("/api/friends"),
    );
    const messagesResolver = resolvers.find((_resolve, index) =>
      calls[index]!.includes("/api/msginfo"),
    );
    const spinpointsResolver = resolvers.find((_resolve, index) =>
      calls[index]!.includes("/login/setsession"),
    );
    friendsResolver!(
      jsonResponse([["1", "Alice", "1", "brb", "1700000000", "", ""]]),
    );
    messagesResolver!(jsonResponse({ unreadmails: 5 }));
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

  test("logout() sendet e, wartet auf Drop und meldet die Web-Session genau einmal ab", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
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
      return new Response(null, { status: 302 });
    }) as unknown as typeof fetch;

    const { client, transport } = createHarness({ fetchImpl });
    transport.manualDrop = true;
    transport.clearSent();
    let settled = false;
    const pending = client.logout().then(() => {
      settled = true;
    });
    expect(transport.sent).toEqual(["e"]);
    expect(transport.closed).toBe(false);
    expect(calls).toHaveLength(0);
    await Promise.resolve();
    expect(settled).toBe(false);

    transport.line("eD");
    transport.completeDrop();
    await pending;
    expect(settled).toBe(true);
    expect(transport.closed).toBe(true);
    expect(client.getState().connection).toEqual({
      status: "disconnected",
      reason: "client-closed",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      `https://www.spin.de/logout?secret=${TEST_SESSION.secret}`,
    );
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.redirect).toBe("manual");

    await client.logout();
    expect(calls).toHaveLength(1);
    expect(transport.sent).toEqual(["e"]);
  });
});



const EXPECTED_COMMANDS = [
  "me",
  "notice",
  "away",
  "back",
  "clear",
  "join",
  "leave",
  "channels",
  "msg",
  "close",
  "op",
  "deop",
  "mute",
  "demute",
  "kick",
  "kickban",
  "deban",
  "warn",
  "banlist",
  "lock",
  "unlock",
  "help",
  "session",
  "settings",
  "theme",
  "lang",
  "np",
  "logout",
  "quit",
  "exit",
];

function joinCommandRoom(
  transport: FakeTransport,
  client: { joinRoom(room: string): boolean },
  room: string,
  rights = 17,
): void {
  client.joinRoom(room);
  transport.joinAsSelf(room, rights);
}

function createCommandHarness(options: HarnessOptions = {}) {
  const harness = createHarness(options);
  harness.transport.clearSent();
  const overlays: OverlayState[] = [];
  const themes: ThemePreference[] = [];
  const feedbacks: Array<{
    key: TranslationKey;
    params?: Record<string, string | number>;
    tone: FeedbackTone;
  } | null> = [];
  const locales: LocaleCode[] = [];
  const nowPlayingActions: NowPlayingAction[] = [];
  let quitCount = 0;
  let logoutCount = 0;

  const ctx: CommandContext = {
    client: harness.client,
    get state() {
      return harness.client.getState();
    },
    openOverlay(overlay) {
      overlays.push(overlay);
    },
    setThemePreference(preference) {
      themes.push(preference);
    },
    setLocale(code) {
      locales.push(code);
      return setLocale(code);
    },
    setFeedback(feedback) {
      feedbacks.push(feedback);
    },
    nowPlaying(action) {
      nowPlayingActions.push(action);
    },
    logout() {
      logoutCount++;
    },
    quit() {
      quitCount++;
    },
  };

  return {
    ...harness,
    ctx,
    overlays,
    themes,
    feedbacks,
    locales,
    nowPlayingActions,
    get quitCount() {
      return quitCount;
    },
    get logoutCount() {
      return logoutCount;
    },
    get feedback() {
      return feedbacks[feedbacks.length - 1] ?? null;
    },
    run(input: string) {
      return executeCommand(input, ctx);
    },
  };
}

type CommandTestHarness = ReturnType<typeof createCommandHarness>;

function expectFeedback(
  h: CommandTestHarness,
  key: TranslationKey,
  tone: FeedbackTone,
  params?: Record<string, string | number>,
): void {
  const feedback = h.feedback;
  expect(feedback).not.toBeNull();
  expect(feedback?.key).toBe(key);
  expect(feedback?.tone).toBe(tone);
  if (params !== undefined) {
    expect(feedback?.params).toEqual(params);
  } else {
    expect(feedback?.params).toBeUndefined();
  }
}

describe("Slash-Befehle – Registry und Parser", () => {
  afterEach(() => {
    setLocale("en");
  });

  test("Registry enthält alle Befehle mit gültigen Gruppen und Beschreibungen", () => {
    expect(SLASH_COMMANDS.map((command) => command.name)).toEqual(
      EXPECTED_COMMANDS,
    );
    const names = SLASH_COMMANDS.map((command) => command.name);
    expect(new Set(names).size).toBe(names.length);
    const groups = Object.keys(COMMAND_GROUP_KEYS) as CommandGroup[];
    for (const command of SLASH_COMMANDS) {
      expect(groups).toContain(command.group);
      expect(en[command.descKey].length).toBeGreaterThan(0);
      expect(de[command.descKey].length).toBeGreaterThan(0);
    }
    expect(HOME_COMMANDS.map((command) => command.name)).toEqual([
      "login",
      "auth",
      "update",
      "theme",
      "lang",
      "settings",
      "help",
      "quit",
      "exit",
    ]);
  });

  test("erkennt nur führende Befehle und trennt Name, Rohargumente und Token", () => {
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

  test("filtert nach Name/Beschreibung und schlägt nur bei /-Eingabe vor", () => {
    expect(filterCommands("")).toBe(SLASH_COMMANDS);
    expect(filterCommands("JOIN").map((command) => command.name)).toEqual([
      "join",
      "channels",
    ]);
    expect(
      filterCommands("operator").map((command) => command.name),
    ).toEqual(["op", "deop"]);
    expect(filterCommands("xyz-gibt-es-nicht")).toEqual([]);

    setLocale("de");
    expect(
      filterCommands("Bannliste").map((command) => command.name),
    ).toEqual(["deban", "banlist"]);
    setLocale("en");

    expect(suggestCommands("hello")).toBeNull();
    expect(suggestCommands("/join lobby")).toBeNull();
    expect(suggestCommands("/")).toEqual({
      query: "",
      commands: SLASH_COMMANDS,
    });
    expect(
      suggestCommands("/jo")?.commands.map((command) => command.name),
    ).toEqual(["join", "channels"]);
    expect(
      suggestCommands("/auth", HOME_COMMANDS)?.commands.map(
        (command) => command.name,
      ),
    ).toEqual(["auth"]);
  });
});

describe("executeCommand – Grundlagen", () => {
  afterEach(() => {
    setLocale("en");
  });

  test("Nicht-Befehle, unbekannte Befehle und /quit", () => {
    const h = createCommandHarness();
    expect(h.run("hello world")).toBe(false);
    expect(h.run("/")).toBe(false);
    expect(h.run("text /join lobby")).toBe(false);
    expect(h.feedbacks).toEqual([]);
    expect(h.transport.sent).toEqual([]);

    expect(h.run("/foobar")).toBe(true);
    expectFeedback(h, "command.unknown", "error", { name: "foobar" });
    expect(h.run("/FOO bar baz")).toBe(true);
    expectFeedback(h, "command.unknown", "error", { name: "foo" });

    expect(h.run("/quit")).toBe(true);
    expect(h.quitCount).toBe(1);
    expect(h.run("/exit")).toBe(true);
    expect(h.quitCount).toBe(2);
    expect(h.run("/logout")).toBe(true);
    expect(h.logoutCount).toBe(1);
  });
});

describe("executeCommand – Räume und Dialoge", () => {
  afterEach(() => {
    setLocale("en");
  });

  test("/join und /leave steuern Räume und Fokus", () => {
    const h = createCommandHarness();
    expect(h.run("/join")).toBe(true);
    expectFeedback(h, "command.usage.join", "error");

    expect(h.run("/join lobby")).toBe(true);
    expectFeedback(h, "command.roomJoined", "success", { room: "lobby" });
    expect(h.transport.sent).toEqual([joinRoomCommand("lobby")]);
    expect(h.client.getState().rooms.lobby).toMatchObject({
      status: "joining",
    });
    expect(h.client.getState().activeView).toEqual({
      kind: "room",
      id: "lobby",
    });

    h.transport.joinAsSelf("lobby", 17);
    h.transport.clearSent();
    expect(h.run("/join lobby")).toBe(true);
    expectFeedback(h, "command.roomJoined", "success", { room: "lobby" });
    expect(h.transport.sent).toEqual([]);

    expect(h.run("/leave nirgendwo")).toBe(true);
    expectFeedback(h, "command.noRoom", "error", { room: "nirgendwo" });
    expect(h.run("/leave")).toBe(true);
    expectFeedback(h, "command.roomLeft", "success", { room: "lobby" });
    expect(h.transport.sent).toEqual([leaveRoomCommand("lobby")]);
    expect(h.client.getState().activeView).toBeNull();

    expect(h.run("/leave")).toBe(true);
    expectFeedback(h, "command.notInRoom", "error");

    h.transport.clearSent();
    expect(h.run("/join Sie sucht ihn")).toBe(true);
    expectFeedback(h, "command.roomJoined", "success", { room: "Sie sucht ihn" });
    expect(h.transport.sent).toEqual([joinRoomCommand("Sie sucht ihn")]);
    h.transport.joinAsSelf("Sie sucht ihn", 1);
    h.transport.clearSent();

    expect(h.run("/leave Sie sucht ihn")).toBe(true);
    expectFeedback(h, "command.roomLeft", "success", { room: "Sie sucht ihn" });
    expect(h.transport.sent).toEqual([leaveRoomCommand("Sie sucht ihn")]);

    expect(h.run("/join Sie sucht ihn")).toBe(true);
    h.transport.joinAsSelf("Sie sucht ihn", 1);
    h.transport.clearSent();
    expect(h.run("/close Sie sucht ihn")).toBe(true);
    expectFeedback(h, "command.roomLeft", "success", { room: "Sie sucht ihn" });
    expect(h.transport.sent).toEqual([leaveRoomCommand("Sie sucht ihn")]);
  });

  test("/msg und /close öffnen, beschreiben und schließen Dialoge", () => {
    const h = createCommandHarness();
    expect(h.run("/msg")).toBe(true);
    expectFeedback(h, "command.usage.msg", "error");
    expect(h.run("/msg Tester")).toBe(true);
    expectFeedback(h, "command.selfDialog", "error");

    expect(h.run("/msg Alice hallo   du")).toBe(true);
    expectFeedback(h, "command.dialogOpened", "info", { nick: "Alice" });
    expect(h.transport.sent).toEqual([
      openDialogCommand("Alice"),
      dialogCheckCommand("Alice"),
      dialogSayCommand("Alice", "hallo   du", 0),
    ]);
    expect(h.client.getState().activeView).toEqual({
      kind: "dialog",
      id: "alice",
    });

    h.transport.clearSent();
    h.feedbacks.length = 0;
    expect(h.run("/msg alice hi")).toBe(true);
    expectFeedback(h, "command.dialogOpened", "info", { nick: "Alice" });
    expect(h.transport.sent).toEqual([dialogSayCommand("Alice", "hi", 0)]);

    h.transport.clearSent();
    expect(h.run("/close")).toBe(true);
    expectFeedback(h, "command.dialogClosed", "success", { nick: "Alice" });
    expect(h.transport.sent).toEqual([closeDialogCommand("Alice")]);
    expect(h.client.getState().activeView).toBeNull();

    expect(h.run("/close")).toBe(true);
    expectFeedback(h, "command.noView", "error");
    expect(h.run("/close bob")).toBe(true);
    expectFeedback(h, "command.closeNotFound", "error", { name: "bob" });
  });

  test("/me und /notice senden Emotes und Hinweise", () => {
    const h = createCommandHarness();
    expect(h.run("/me")).toBe(true);
    expectFeedback(h, "command.usage.me", "error");
    expect(h.run("/me winkt")).toBe(true);
    expectFeedback(h, "command.noView", "error");

    h.client.joinRoom("lobby");
    h.transport.clearSent();
    expect(h.run("/me winkt")).toBe(true);
    expectFeedback(h, "composer.blocked.notJoined", "error");

    h.transport.joinAsSelf("lobby", 17);
    h.transport.clearSent();
    expect(h.run("/me   winkt allen  ")).toBe(true);
    expect(h.transport.sent).toEqual([
      roomEmoteCommand("lobby", "winkt allen", 0),
    ]);

    h.run("/msg Alice");
    h.transport.clearSent();
    h.feedbacks.length = 0;
    expect(h.run("/me tanzt")).toBe(true);
    expect(h.transport.sent).toEqual([dialogEmoteCommand("Alice", "tanzt", 0)]);

    expect(h.run("/notice")).toBe(true);
    expectFeedback(h, "command.usage.notice", "error");
    h.transport.clearSent();
    expect(h.run("/notice   bitte lesen  ")).toBe(true);
    expect(h.transport.sent).toEqual([
      dialogNoticeCommand("Alice", "bitte lesen", 0),
    ]);
    const entries = h.client.getState().dialogs.alice!.entries;
    expect(entries[entries.length - 1]).toMatchObject({
      type: "notice",
      nick: "Tester",
      text: "bitte lesen",
      self: true,
    });

    h.transport.clearSent();
    h.transport.state({
      name: "reconnecting",
      reason: "network",
      attempt: 1,
      maxAttempts: 6,
      retryInMs: 50,
    });
    expect(h.run("/notice hallo")).toBe(true);
    expectFeedback(h, "command.notSent", "error");
    expect(h.transport.sent).toEqual([]);
  });

  test("/away, /back und /clear aktualisieren Status und Transcript", () => {
    const h = createCommandHarness();
    expect(h.run("/away")).toBe(true);
    expectFeedback(h, "command.usage.away", "error");
    expect(h.run("/back")).toBe(true);
    expectFeedback(h, "command.notAway", "info");

    expect(h.run("/away   Mittagspause  ")).toBe(true);
    expectFeedback(h, "command.awaySet", "success", {
      text: "Mittagspause",
    });
    expect(h.transport.sent).toEqual([awayCommand("Mittagspause", 0)]);
    expect(h.client.getState().away).toEqual({
      active: true,
      text: "Mittagspause",
    });

    h.transport.clearSent();
    expect(h.run("/back")).toBe(true);
    expectFeedback(h, "command.awayCleared", "success");
    expect(h.transport.sent).toEqual([backCommand()]);
    expect(h.client.getState().away).toEqual({ active: false, text: null });

    expect(h.run("/away 123456")).toBe(true);
    expectFeedback(h, "command.awayEmpty", "info");

    expect(h.run("/clear")).toBe(true);
    expectFeedback(h, "command.noView", "error");

    joinCommandRoom(h.transport, h.client, "lobby");
    h.transport.say("lobby", "Bob", "hallo");
    expect(h.run("/clear")).toBe(true);
    expectFeedback(h, "command.cleared", "success");
    expect(h.client.getState().rooms.lobby!.entries).toEqual([]);
  });
});

describe("executeCommand – Moderation", () => {
  afterEach(() => {
    setLocale("en");
  });

  test("Moderationsbefehle prüfen Rechte und senden Kommandos", () => {
    const h = createCommandHarness();
    expect(h.run("/warn")).toBe(true);
    expectFeedback(h, "command.usage.warn", "error");
    expect(h.run("/warn bob stop")).toBe(true);
    expectFeedback(h, "command.notInRoom", "error");

    h.client.joinRoom("lobby");
    h.transport.clearSent();
    expect(h.run("/warn bob stop")).toBe(true);
    expectFeedback(h, "chat.room.joining", "info", { room: "lobby" });

    h.transport.joinAsSelf("lobby", 1);
    h.transport.clearSent();
    expect(h.run("/warn bob stop")).toBe(true);
    expectFeedback(h, "command.notOperator", "error");

    h.transport.line("|lobby#a#Tester#Mod");
    h.transport.clearSent();
    expect(h.run("/warn bob   stop  ")).toBe(true);
    expectFeedback(h, "command.warnSent", "success", { nick: "bob" });
    expect(h.transport.sent).toEqual([
      roomWarnCommand("lobby", "bob", "stop", 0),
    ]);

    h.transport.clearSent();
    expect(h.run("/kick bob")).toBe(true);
    expectFeedback(h, "command.moderationSent", "success", {
      command: "kick",
      nick: "bob",
    });
    expect(h.transport.sent).toEqual([
      roomModerationCommand("lobby", "C", "bob"),
    ]);

    h.transport.clearSent();
    expect(h.run("/op")).toBe(true);
    expectFeedback(h, "command.usage.target.nick", "error", {
      command: "op",
    });
    expect(h.run("/lock")).toBe(true);
    expectFeedback(h, "command.lockRequested", "success", { room: "lobby" });
    expect(h.run("/banlist")).toBe(true);
    expect(h.overlays).toEqual([{ kind: "banlist", room: "lobby" }]);
    expect(h.transport.sent).toEqual([
      roomModeCommand("lobby", "d"),
      roomModeCommand("lobby", "1"),
    ]);

    h.transport.clearSent();
    h.transport.state({
      name: "reconnecting",
      reason: "network",
      attempt: 1,
      maxAttempts: 6,
      retryInMs: 50,
    });
    expect(h.run("/kick bob")).toBe(true);
    expectFeedback(h, "command.notSent", "error");
    expect(h.transport.sent).toEqual([]);
  });
});

describe("executeCommand – Anwendung", () => {
  afterEach(() => {
    setLocale("en");
  });

  test("Theme/Sprache validieren, Overlays öffnen und /np steuern", () => {
    const h = createCommandHarness();
    expect(h.run("/theme")).toBe(true);
    expectFeedback(h, "command.usage.theme", "error");
    expect(h.run("/theme neon")).toBe(true);
    expectFeedback(h, "command.themeInvalid", "error", {
      name: "neon",
      themes: "dark, light, system",
    });
    expect(h.run("/theme LIGHT")).toBe(true);
    expectFeedback(h, "command.themeSet", "success", { theme: "Light" });
    expect(h.themes).toEqual(["light"]);

    expect(h.run("/lang")).toBe(true);
    expectFeedback(h, "command.usage.lang", "error");
    expect(h.run("/lang fr")).toBe(true);
    expectFeedback(h, "command.langInvalid", "error", {
      code: "fr",
      codes: "en, de",
    });
    expect(h.run("/lang de")).toBe(true);
    expectFeedback(h, "command.langSet", "success", {
      language: "Deutsch",
    });
    expect(h.locales).toEqual(["de"]);
    setLocale("en");

    expect(h.run("/session")).toBe(true);
    expect(h.run("/help")).toBe(true);
    expect(h.run("/settings")).toBe(true);
    expect(h.run("/channels")).toBe(true);
    expect(h.overlays).toEqual([
      { kind: "session" },
      { kind: "help" },
      { kind: "settings" },
      { kind: "channels" },
    ]);

    expect(h.run("/np")).toBe(true);
    expect(h.run("/np login")).toBe(true);
    expect(h.nowPlayingActions).toEqual(["show", "login"]);
    expect(h.run("/np foo")).toBe(true);
    expectFeedback(h, "command.usage.np", "error");
  });
});



function makeState(overrides: Partial<ChatState> = {}): ChatState {
  return {
    connection: { status: "connected" },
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

function makeRoom(overrides: Partial<RoomState> = {}): RoomState {
  return {
    name: "lobby",
    visibleName: "lobby",
    topic: null,
    homepage: null,
    forumBoard: null,
    status: "joined",
    users: [],
    entries: [],
    mentions: 0,
    ownRights: 0,
    locked: false,
    banList: [],
    ...overrides,
  };
}

function actions(entries: readonly UserMenuEntry[]): UserMenuAction[] {
  return entries.flatMap((entry) =>
    entry.kind === "action" ? [entry.action] : [],
  );
}

function user(nick: string, rights: number): RoomUserEntry {
  return { nick, rights, status: "m:f" };
}

describe("buildUserMenu", () => {
  test("eigenes Menü enthält nur Profil, Farbzuweisung und Abbrechen", () => {
    const room = makeRoom({
      ownRights: 2,
      users: [user("Tester", 17), user("Bob", 3)],
    });
    const entries = buildUserMenu(
      makeState({ serverRights: 37 }),
      room,
      "tester",
    );

    expect(actions(entries)).toEqual(["profile", "assign-color", "cancel"]);
    expect(entries.map((entry) => entry.kind)).toEqual([
      "action",
      "action",
      "divider",
      "action",
    ]);
  });

  test("Blockieren und Moderationsaktionen folgen Registrierung und Rechten", () => {
    const room = makeRoom({
      ownRights: 2,
      users: [user("Tester", 17), user("Local", 1), user("Reg", 3)],
    });
    const state = makeState({ serverRights: 3 });

    expect(actions(buildUserMenu(state, room, "Local"))).toEqual([
      "profile",
      "assign-color",
      "private-chat",
      "block-local",
      "op",
      "deop",
      "warn",
      "kick",
      "mute",
      "demute",
      "kick-ban",
      "server-kick-ban",
      "server-mute",
      "cancel",
    ]);
    expect(actions(buildUserMenu(state, room, "Reg"))).toContain(
      "block-browser",
    );
    expect(actions(buildUserMenu(state, room, "Missing"))).toContain(
      "block-browser",
    );

    const guest = buildUserMenu(
      makeState(),
      makeRoom({ ownRights: 0, users: [user("Bob", 3)] }),
      "Bob",
    );
    expect(actions(guest)).toEqual([
      "profile",
      "assign-color",
      "private-chat",
      "block-browser",
      "cancel",
    ]);

    const opOnly = buildUserMenu(
      makeState({ serverRights: 37 }),
      makeRoom({ ownRights: 1, users: [user("Bob", 3)] }),
      "Bob",
    );
    expect(actions(opOnly)).toEqual([
      "profile",
      "assign-color",
      "private-chat",
      "block-browser",
      "op",
      "deop",
      "warn",
      "kick",
      "cancel",
    ]);
  });

  test("userMenuActionIndexes liefert nur auswählbare Aktionszeilen", () => {
    const entries: UserMenuEntry[] = [
      { kind: "action", action: "profile", labelKey: "userMenu.profile" },
      { kind: "divider" },
      { kind: "divider" },
      { kind: "action", action: "op", labelKey: "userMenu.op" },
      { kind: "divider" },
      { kind: "action", action: "cancel", labelKey: "userMenu.cancel" },
    ];
    expect(userMenuActionIndexes(entries)).toEqual([0, 3, 5]);
    expect(userMenuActionIndexes([])).toEqual([]);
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
    entries: [],
  };
}

describe("collectNickCandidates", () => {
  test("sammelt je nach Ansicht Raum-, Dialog- oder Konsolen-Nicks", () => {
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
  });
});

describe("findNickMatches und getNickWordAtCursor", () => {
  test("findet Präfix-Treffer case-insensitiv und das Wort am Cursor", () => {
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
  });
});

describe("completeNick", () => {
  const candidates = ["Alice", "Alina", "Bob", "Tester"];

  test("vervollständigt das erste Wort mit Doppelpunkt und wechselt durch Treffer", () => {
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

  test("ergänzt nur das erste Wort und verwirft geänderte Sitzungen", () => {
    const middle = completeNick({
      value: "hallo al du",
      cursor: 8,
      candidates,
      contextKey: "room:lobby",
    });
    expect(middle?.value).toBe("hallo Alice du");
    expect(middle?.cursor).toBe(11);
    expect(middle?.replacement).toBe("Alice");

    const suffix = completeNick({
      value: "al rest",
      cursor: 2,
      candidates,
      contextKey: "room:lobby",
    });
    expect(suffix?.value).toBe("Alice: rest");

    const first = completeNick({
      value: "al",
      cursor: 2,
      candidates,
      contextKey: "room:lobby",
    });
    const session = first!.session as NickCompletionSession;
    expect(
      completeNick({
        value: "alx",
        cursor: 3,
        candidates,
        contextKey: "room:lobby",
        previous: session,
      }),
    ).toBeNull();
    expect(
      completeNick({
        value: "zz",
        cursor: 2,
        candidates,
        contextKey: "room:lobby",
      }),
    ).toBeNull();
  });
});



const testCipher: CredentialCipher = {
  scheme: "test",
  encrypt(plaintext) {
    return `test:${Buffer.from(plaintext, "utf8").toString("base64")}`;
  },
  decrypt(payload) {
    if (!payload.startsWith("test:")) return null;
    return Buffer.from(payload.slice("test:".length), "base64").toString(
      "utf8",
    );
  },
};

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

describe("persistence – Validierung", () => {
  test("übernimmt nur bekannte Felder und trennt Zugangsdaten von Profilen", () => {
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
      textFormatting: {
        nicknames: "normal",
        chat: "italic",
        input: "bold",
      },
    });
    expect(
      parseSettings({
        autoUpdateCheck: "yes",
        chatBufferLimit: 300,
        terminalBackground: 1,
        imageProtocol: "blocks",
        sidebarPosition: "middle",
        showTimestamps: "no",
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

describe("persistence – JSON und Serialisierung", () => {
  test("kaputtes JSON wird verworfen, Ausgabe enthält Profile und nur gesetzte Felder", () => {
    expect(parseSettingsJson("{kaputt")).toEqual({ profiles: {} });
    expect(parseSettingsJson("null")).toEqual({ profiles: {} });
    expect(parseSettingsJson('["light"]')).toEqual({ profiles: {} });
    expect(parseSettingsJson('{"theme":"system","x":1}')).toEqual({
      profiles: { "": { theme: "system" } },
    });

    const text = serializeSettings({
      profiles: {
        schiach: {
          sidebar: true,
          sidebarPosition: "left",
          rejoinOnIdle: true,
          highlightMentions: false,
          transparentBackground: true,
          autoUpdateCheck: false,
          chatBufferLimit: 1000,
          terminalBackground: false,
          imageProtocol: "kitty",
          showTimestamps: false,
          textFormatting: { nicknames: "normal", chat: "italic" },
          locale: "de",
          theme: "light",
        },
        xeno: { theme: "dark", chatBufferLimit: 250 },
        foobar: { theme: "system" },
      },
    });
    expect(text.endsWith("\n")).toBe(true);
    expect(Object.keys(JSON.parse(text) as object)).toEqual(["profiles"]);
    expect(JSON.parse(text)).toEqual({
      profiles: {
        schiach: {
          theme: "light",
          locale: "de",
          sidebar: true,
          sidebarPosition: "left",
          rejoinOnIdle: true,
          highlightMentions: false,
          transparentBackground: true,
          autoUpdateCheck: false,
          chatBufferLimit: 1000,
          terminalBackground: false,
          imageProtocol: "kitty",
          showTimestamps: false,
          textFormatting: { nicknames: "normal", chat: "italic" },
        },
        xeno: { theme: "dark", chatBufferLimit: 250 },
        foobar: { theme: "system" },
      },
    });

    const withCredentials = serializeSettings(
      {
        profiles: {
          " Alice ": {
            theme: "dark",
            colors: {
              "ui.background": "#A1B2C3",
              "chat.join": " #abc ",
              "chat.emote": "bad",
            },
            userColors: {
              " Alice ": "#ABC",
              Bob: "bad",
            },
          },
          Xeno: { theme: "light" },
        },
        credentials: {
          user: "Tester",
          password: "geheim",
          target: "spinchat",
        },
      },
      testCipher,
    );
    const parsed = JSON.parse(withCredentials) as {
      credentials: string;
      profiles: Record<
        string,
        {
          theme: string;
          colors?: Record<string, string>;
          userColors?: Record<string, string>;
        }
      >;
    };
    expect(parsed.profiles.alice!.theme).toBe("dark");
    expect(parsed.profiles.alice!.colors).toEqual({
      "chat.join": "#aabbcc",
      "ui.background": "#a1b2c3",
    });
    expect(parsed.profiles.alice!.userColors).toEqual({ alice: "#aabbcc" });
    expect(parsed.profiles.xeno).toEqual({ theme: "light" });
    expect(parsed.credentials.startsWith("test:")).toBe(true);
    expect(withCredentials).not.toContain("geheim");
    expect(withCredentials).not.toContain("Tester");
    expect(parseSettingsJson(withCredentials, testCipher)).toEqual({
      profiles: {
        alice: {
          theme: "dark",
          colors: { "chat.join": "#aabbcc", "ui.background": "#a1b2c3" },
          userColors: { alice: "#aabbcc" },
        },
        xeno: { theme: "light" },
      },
      credentials: {
        user: "Tester",
        password: "geheim",
        target: "spinchat",
      },
    });

    expect(
      JSON.parse(
        serializeSettings({
          profiles: {
            xeno: { theme: "dark", userColors: { Bob: "bad" } },
          },
        }),
      ),
    ).toEqual({ profiles: { xeno: { theme: "dark" } } });

    const failingCipher: CredentialCipher = {
      scheme: "fail",
      encrypt: () => null,
      decrypt: () => null,
    };
    expect(
      JSON.parse(
        serializeSettings(
          {
            profiles: { schiach: { theme: "dark" } },
            credentials: {
              user: "Tester",
              password: "geheim",
              target: "spinchat",
            },
          },
          failingCipher,
        ),
      ),
    ).toEqual({ profiles: { schiach: { theme: "dark" } } });
    expect(JSON.parse(serializeSettings({ profiles: {} }))).toEqual({
      profiles: {},
    });
  });

  test("behandelt __proto__-Schlüssel in Profilen und Nutzerfarben als eigene Daten", () => {
    const raw = JSON.parse(
      '{"profiles":{"__proto__":{"theme":"dark","userColors":{"__proto__":"#ABC"}}}}',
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

  test("serialisiert und lädt die kumulierte Login-Gesamtzeit pro Profil", () => {
    const text = serializeSettings({
      profiles: {
        Tester: { loggedInMs: 3_723_000 },
        zero: { theme: "dark", loggedInMs: 0 },
      },
    });
    expect(JSON.parse(text)).toEqual({
      profiles: {
        tester: { loggedInMs: 3_723_000 },
        zero: { theme: "dark" },
      },
    });
    expect(parseSettingsJson(text)).toEqual({
      profiles: {
        tester: { loggedInMs: 3_723_000 },
        zero: { theme: "dark" },
      },
    });
    expect(
      parseSettingsDocument({
        profiles: { tester: { loggedInMs: 3_723_000 } },
      }),
    ).toEqual({ profiles: { tester: { loggedInMs: 3_723_000 } } });
  });
});

describe("persistence – Standardpfad", () => {
  test("nutzt plattformspezifische Verzeichnisse und SPINSHELL_CONFIG_DIR", () => {
    const home = join("C:", "Users", "tester");
    expect(
      defaultSettingsPath({
        platform: "win32",
        home,
        env: { APPDATA: join("D:", "AppData", "Roaming") },
      }),
    ).toBe(join("D:", "AppData", "Roaming", "spinshell", "settings.json"));
    expect(
      defaultSettingsPath({
        platform: "win32",
        home,
        env: { APPDATA: "   " },
      }),
    ).toBe(join(home, "AppData", "Roaming", "spinshell", "settings.json"));
    expect(
      defaultSettingsPath({
        platform: "linux",
        home: join("/home", "tester"),
        env: { XDG_CONFIG_HOME: join("/xdg", "config") },
      }),
    ).toBe(join("/xdg", "config", "spinshell", "settings.json"));
    expect(
      defaultSettingsPath({
        platform: "darwin",
        home: join("/home", "tester"),
        env: {},
      }),
    ).toBe(join("/home", "tester", ".config", "spinshell", "settings.json"));
    expect(
      defaultSettingsPath({
        platform: "win32",
        home,
        env: { SPINSHELL_CONFIG_DIR: join("D:", "custom") },
      }),
    ).toBe(join("D:", "custom", "settings.json"));
  });
});

describe("persistence – Datei-Store", () => {
  afterEach(() => {
    while (tmpDirs.length > 0) {
      const dir = tmpDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  test("speichert, lädt und legt fehlende Verzeichnisse an", () => {
    const dir = makeTempDir();
    const path = join(dir, "nested", "config", "settings.json");
    const store = createFileSettingsStore(path);

    expect(store.load()).toEqual({ profiles: {} });
    store.save({
      profiles: {
        schiach: {
          theme: "light",
          locale: "de",
          sidebar: false,
          rejoinOnIdle: true,
        },
        xeno: { theme: "dark", chatBufferLimit: 1000 },
      },
    });
    const saved = {
      profiles: {
        schiach: {
          theme: "light" as const,
          locale: "de" as const,
          sidebar: false,
          rejoinOnIdle: true,
        },
        xeno: { theme: "dark" as const, chatBufferLimit: 1000 as const },
      },
    };
    expect(store.load()).toEqual(saved);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(saved);

    store.save({ profiles: { xeno: { theme: "system", sidebar: null } } });
    expect(store.load()).toEqual({
      profiles: { xeno: { theme: "system", sidebar: null } },
    });
  });

  test("ignoriert kaputte Dateien, fremde Felder und Schreibfehler", () => {
    const dir = makeTempDir();
    const path = join(dir, "settings.json");
    const store = createFileSettingsStore(path);

    writeFileSync(path, "{kaputt", "utf8");
    expect(store.load()).toEqual({ profiles: {} });

    writeFileSync(
      path,
      JSON.stringify({
        theme: "neon",
        locale: "de",
        password: "secret",
        session: "abc",
      }),
      "utf8",
    );
    expect(store.load()).toEqual({ profiles: { "": { locale: "de" } } });

    store.save({
      profiles: { tester: { theme: "dark" } },
      credentials: {
        user: "Tester",
        password: "geheim",
        target: "spinchat",
      },
    });
    const savedText = readFileSync(path, "utf8");
    expect(savedText).not.toContain("geheim");
    expect(savedText).not.toContain("Tester");
    const savedJson = JSON.parse(savedText) as {
      profiles: unknown;
      credentials?: unknown;
    };
    expect(savedJson.profiles).toEqual({ tester: { theme: "dark" } });
    expect(typeof savedJson.credentials).toBe("string");
    expect(store.load()).toEqual({
      profiles: { tester: { theme: "dark" } },
      credentials: {
        user: "Tester",
        password: "geheim",
        target: "spinchat",
      },
    });
    store.save({ profiles: { tester: { theme: "dark" } } });
    expect(store.load()).toEqual({ profiles: { tester: { theme: "dark" } } });
    expect(readFileSync(path, "utf8")).not.toContain("geheim");

    const blocked = join(dir, "blocked");
    mkdirSync(blocked, { recursive: true });
    const blockedStore = createFileSettingsStore(blocked);
    expect(() =>
      blockedStore.save({ profiles: { xeno: { theme: "light" } } }),
    ).not.toThrow();
    expect(blockedStore.load()).toEqual({ profiles: {} });
  });

  test("migriert Altformat und Klartext-Zugangsdaten beim Laden", () => {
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

describe("persistence – Memory-Store", () => {
  test("liefert Kopien und filtert ungültige Felder und Farben", () => {
    const store = createMemorySettingsStore({
      profiles: {
        schiach: { theme: "dark", locale: "fr" as never },
        xeno: { theme: "light" },
      },
    });
    expect(store.get()).toEqual({
      profiles: {
        schiach: { theme: "dark" },
        xeno: { theme: "light" },
      },
    });

    const loaded = store.load();
    loaded.profiles.schiach!.theme = "light";
    loaded.profiles.xeno = {};
    expect(store.get().profiles.schiach!.theme).toBe("dark");
    expect(store.get().profiles.xeno).toEqual({ theme: "light" });

    const credentials = {
      user: "Tester",
      password: "geheim",
      target: "spin-erotic",
    } as const;
    const withCredentials = createMemorySettingsStore({
      profiles: {},
      credentials,
    });
    expect(withCredentials.get()).toEqual({ profiles: {}, credentials });
    expect(
      createMemorySettingsStore({
        profiles: { tester: { theme: "dark" } },
        credentials: { user: "", password: "pw", target: "spinchat" },
      }).get(),
    ).toEqual({ profiles: { tester: { theme: "dark" } } });

    const colors = { "chat.join": "#ABC", "ui.accent": "#112233" };
    const withColors = createMemorySettingsStore({
      profiles: { xeno: { colors } },
    });
    expect(withColors.get()).toEqual({
      profiles: {
        xeno: {
          colors: { "chat.join": "#aabbcc", "ui.accent": "#112233" },
        },
      },
    });
    colors["chat.join"] = "#000000";
    const copy = withColors.load();
    copy.profiles.xeno!.colors!["ui.accent"] = "#ffffff";
    expect(withColors.get().profiles.xeno!.colors).toEqual({
      "chat.join": "#aabbcc",
      "ui.accent": "#112233",
    });

    withColors.save({
      profiles: {
        xeno: {
          colors: {
            "chat.emote": "bad",
            "chat.leave": "#DEF",
            unknown: "#fff",
          } as Record<string, string>,
        },
      },
    });
    expect(withColors.get()).toEqual({
      profiles: { xeno: { colors: { "chat.leave": "#ddeeff" } } },
    });

    const userColors = { " Alice ": "#ABC" };
    const withUserColors = createMemorySettingsStore({
      profiles: { foobar: { userColors } },
    });
    expect(withUserColors.get()).toEqual({
      profiles: { foobar: { userColors: { alice: "#aabbcc" } } },
    });
    userColors[" Alice "] = "#000000";
    const userColorCopy = withUserColors.load();
    userColorCopy.profiles.foobar!.userColors!.alice = "#ffffff";
    expect(withUserColors.get().profiles.foobar!.userColors).toEqual({
      alice: "#aabbcc",
    });

    const textFormatting: {
      chat?: "normal" | "bold" | "italic";
    } = { chat: "italic" };
    const withFormatting = createMemorySettingsStore({
      profiles: { tester: { textFormatting } },
    });
    textFormatting.chat = "bold";
    const formattingCopy = withFormatting.load();
    formattingCopy.profiles.tester!.textFormatting!.chat = "normal";
    expect(withFormatting.get().profiles.tester?.textFormatting).toEqual({
      chat: "italic",
    });
    withFormatting.save({
      profiles: {
        tester: {
          textFormatting: { nicknames: "bold", chat: "italic" },
        },
      },
    });
    expect(withFormatting.get().profiles.tester?.textFormatting).toEqual({
      chat: "italic",
    });
  });
});



describe("settings – Wertezyklen", () => {
  test("Theme, Sprache, Sidebar, Rejoin und Transparenz laufen mit Wrap-around", () => {
    expect(cycleTheme("dark", 1)).toBe("light");
    expect(cycleTheme("light", 1)).toBe("system");
    expect(cycleTheme("system", 1)).toBe("dark");
    expect(cycleTheme("dark", -1)).toBe("system");

    expect(cycleLocale("en", 1)).toBe("de");
    expect(cycleLocale("de", 1)).toBe("en");

    expect(cycleSidebar(null, 1)).toBe(true);
    expect(cycleSidebar(true, 1)).toBe(false);
    expect(cycleSidebar(false, 1)).toBe(null);
    expect(cycleSidebar(null, -1)).toBe(false);
    expect(cycleSidebarPosition("right", 1)).toBe("left");
    expect(cycleSidebarPosition("left", 1)).toBe("right");
    expect(cycleSidebarPosition("right", -1)).toBe("left");

    expect(cycleRejoinOnIdle(false, 1)).toBe(true);
    expect(cycleRejoinOnIdle(true, 1)).toBe(false);
    expect(cycleHighlightMentions(true, 1)).toBe(false);
    expect(cycleHighlightMentions(false, 1)).toBe(true);
    expect(cycleTransparency(false, 1)).toBe(true);
    expect(cycleTransparency(true, 1)).toBe(false);
    expect(cycleAutoUpdateCheck(true, 1)).toBe(false);
    expect(cycleAutoUpdateCheck(false, 1)).toBe(true);
    expect(cycleTerminalBackground(true, 1)).toBe(false);
    expect(cycleTerminalBackground(false, 1)).toBe(true);
    expect(cycleImageProtocol("sixel", 1)).toBe("kitty");
    expect(cycleImageProtocol("kitty", 1)).toBe("iterm2");
    expect(cycleImageProtocol("iterm2", 1)).toBe("sixel");
    expect(cycleImageProtocol("sixel", -1)).toBe("iterm2");
    expect(cycleShowTimestamps(true, 1)).toBe(false);
    expect(cycleShowTimestamps(false, 1)).toBe(true);
    expect(cycleShowTimestamps(true, -1)).toBe(false);
    expect(cycleChatBufferLimit(500, 1)).toBe(1000);
    expect(cycleChatBufferLimit(2000, 1)).toBe(100);
    expect(cycleChatBufferLimit(500, -1)).toBe(250);
    expect(cycleChatBufferLimit(250, -1)).toBe(100);
    expect(cycleChatBufferLimit(100, -1)).toBe(2000);
    expect(cycleChatBufferLimit(300, 1)).toBe(1000);
    expect(cycleTextFormat("normal", 1)).toBe("bold");
    expect(cycleTextFormat("bold", 1)).toBe("italic");
    expect(cycleTextFormat("italic", 1)).toBe("normal");
    expect(cycleTextFormat("normal", -1)).toBe("italic");

    expect(cycleIndex(0, 3, 1)).toBe(1);
    expect(cycleIndex(2, 3, 1)).toBe(0);
    expect(cycleIndex(0, 3, -1)).toBe(2);
    expect(cycleIndex(99, 3, 1)).toBe(0);
    expect(cycleIndex(0, 0, 1)).toBe(0);
    expect(cycleValue(["a", "b"], "x", 1)).toBe("b");
    expect(cycleValue([], "x", 1)).toBe("x");
  });
});

describe("settings – Schlüssel und Tabs", () => {
  test("Tabs wechseln und alle Wertschlüssel existieren in beiden Sprachen", () => {
    expect(SETTINGS_TABS).toEqual(["general", "privacy", "colors", "formatting"]);
    expect(cycleSettingsTab("general", 1)).toBe("privacy");
    expect(cycleSettingsTab("privacy", 1)).toBe("colors");
    expect(cycleSettingsTab("colors", 1)).toBe("formatting");
    expect(cycleSettingsTab("formatting", 1)).toBe("general");
    expect(cycleSettingsTab("general", -1)).toBe("formatting");

    const keys = [
      sidebarPreferenceKey(null),
      sidebarPreferenceKey(true),
      sidebarPreferenceKey(false),
      sidebarPositionKey("right"),
      sidebarPositionKey("left"),
      rejoinOnIdleKey(false),
      rejoinOnIdleKey(true),
      highlightMentionsKey(false),
      highlightMentionsKey(true),
      autoUpdateCheckKey(false),
      autoUpdateCheckKey(true),
      terminalBackgroundKey(false),
      terminalBackgroundKey(true),
      imageProtocolKey("sixel"),
      imageProtocolKey("kitty"),
      imageProtocolKey("iterm2"),
      showTimestampsKey(false),
      showTimestampsKey(true),
      transparencyKey(false),
      transparencyKey(true),
    ] as const;
    expect(keys).toEqual([
      "settings.sidebar.auto",
      "settings.sidebar.shown",
      "settings.sidebar.hidden",
      "settings.sidebarPosition.right",
      "settings.sidebarPosition.left",
      "settings.rejoinOnIdle.off",
      "settings.rejoinOnIdle.on",
      "settings.highlightMentions.off",
      "settings.highlightMentions.on",
      "settings.autoUpdateCheck.off",
      "settings.autoUpdateCheck.on",
      "settings.terminalBackground.off",
      "settings.terminalBackground.on",
      "settings.imageProtocol.sixel",
      "settings.imageProtocol.kitty",
      "settings.imageProtocol.iterm2",
      "settings.showTimestamps.off",
      "settings.showTimestamps.on",
      "settings.colors.transparency.off",
      "settings.colors.transparency.on",
    ]);
    for (const key of keys) {
      expect(en[key].trim().length).toBeGreaterThan(0);
      expect(de[key].trim().length).toBeGreaterThan(0);
    }

    for (const area of TEXT_FORMAT_AREAS) {
      const labelKey = textFormatAreaLabelKey(area);
      const descKey = textFormatAreaDescKey(area);
      expect(labelKey).toBe(`settings.formatting.${area}`);
      expect(descKey).toBe(`settings.formatting.${area}.desc`);
      for (const locale of [en, de]) {
        expect(locale[labelKey].trim().length).toBeGreaterThan(0);
        expect(locale[descKey].trim().length).toBeGreaterThan(0);
        expect(locale[labelKey]).not.toBe(locale[descKey]);
      }
    }
    for (const format of TEXT_FORMATS) {
      const key = textFormatKey(format);
      expect(key).toBe(`settings.formatting.${format}`);
      for (const locale of [en, de]) {
        expect(locale[key].trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe("settings – Farben", () => {
  test("Farbzeilen und alle Labels/Beschreibungen existieren in beiden Sprachen", () => {
    expect(SETTINGS_TRANSPARENCY_ROW).toBe(COLOR_SETTINGS.length);
    expect(SETTINGS_RESET_ALL_ROW).toBe(COLOR_SETTINGS.length + 1);
    expect(SETTINGS_COLOR_ROW_COUNT).toBe(COLOR_SETTINGS.length + 2);

    for (const entry of COLOR_SETTINGS) {
      const labelKey = colorSettingLabelKey(entry.id);
      const descKey = colorSettingDescKey(entry.id);
      expect(labelKey).toBe(`settings.color.${entry.id}`);
      expect(descKey).toBe(`settings.color.${entry.id}.desc`);
      for (const locale of [en, de]) {
        expect(locale[labelKey].trim().length).toBeGreaterThan(0);
        expect(locale[descKey].trim().length).toBeGreaterThan(0);
        expect(locale[labelKey]).not.toBe(locale[descKey]);
      }
    }
  });
});

describe("mentions – Erkennung", () => {
  test("erkennt den eigenen Nick case-insensitiv an Wortgrenzen", () => {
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

describe("sanitizeClipboardPaste", () => {
  test("entfernt ANSI-Sequenzen und Steuerzeichen, behält Emojis und Umbrüche", () => {
    const input =
      "\x1b[31mHallo\x1b[0m 😊\nWelt\r\t!\x07\x7f\x85\x1b]0;Titel\x07Ende";
    expect(sanitizeClipboardPaste(input)).toBe("Hallo 😊\nWelt\r\t!Ende");
    expect(sanitizeClipboardPaste("Grüße 👋 :smile:")).toBe(
      "Grüße 👋 :smile:",
    );
  });
});

describe("createRendererClipboard – Schreiben", () => {
  test("erzeugt Dienste lazy und schreibt über best-available", async () => {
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

  test("fällt bei Host-Fehlern dauerhaft auf OSC-52 zurück und meldet Fehler", async () => {
    const fakeRenderer = createFakeRenderer(true);
    let hostCalls = 0;
    let serviceCalls = 0;
    const clipboard = createRendererClipboard(fakeRenderer.renderer, {
      createHostClipboard: () => {
        hostCalls += 1;
        throw new Error("kein natives Clipboard");
      },
      createClipboard: () => {
        serviceCalls += 1;
        return createFakeService().service;
      },
    });

    expect(await clipboard.writeText("erster 😊")).toBe(true);
    expect(await clipboard.writeText("zweiter")).toBe(true);
    expect(hostCalls).toBe(1);
    expect(serviceCalls).toBe(0);
    expect(fakeRenderer.oscWrites).toEqual(["erster 😊", "zweiter"]);
    expect(await clipboard.readText()).toBeNull();
    expect(hostCalls).toBe(1);

    fakeRenderer.setOscResult(false);
    expect(await clipboard.writeText("Nochmal")).toBe(false);
    fakeRenderer.setThrowOnCopy(true);
    expect(await clipboard.writeText("Fehler")).toBe(false);

    const serviceRenderer = createFakeRenderer();
    const rejecting = createFakeService({
      writeText: async () => {
        throw new Error("write kaputt");
      },
    });
    const rejectingClipboard = createRendererClipboard(
      serviceRenderer.renderer,
      {
        createHostClipboard: () => createFakeHost().host,
        createClipboard: () => rejecting.service,
      },
    );
    expect(await rejectingClipboard.writeText("Text")).toBe(false);
    expect(serviceRenderer.oscWrites).toEqual([]);

    const partialRenderer = createFakeRenderer(true);
    const partialHost = createFakeHost();
    const partialClipboard = createRendererClipboard(partialRenderer.renderer, {
      createHostClipboard: () => partialHost.host,
      createTerminalAdapter: () => createFakeTerminal(),
      createClipboard: () => {
        throw new Error("Service kaputt");
      },
    });
    expect(await partialClipboard.writeText("Fallback")).toBe(true);
    await Promise.resolve();
    expect(partialHost.disposes).toBe(1);
    expect(partialRenderer.oscWrites).toEqual(["Fallback"]);
  });
});

describe("createRendererClipboard – Lesen und Dispose", () => {
  test("liest text/plain, liefert bei Fehlern null und disposed idempotent", async () => {
    const fakeRenderer = createFakeRenderer();
    const fakeService = createFakeService({
      read: async () =>
        textResult("Hallo 😊 :smile:", "Text/Plain; charset=utf-8"),
    });
    const clipboard = createRendererClipboard(fakeRenderer.renderer, {
      createHostClipboard: () => createFakeHost().host,
      createClipboard: () => fakeService.service,
    });

    expect(await clipboard.readText()).toBe("Hallo 😊 :smile:");
    expect(fakeService.reads).toEqual([
      { preferredTypes: ["text/plain"], selection: "clipboard" },
    ]);
    expect(fakeRenderer.oscWrites).toEqual([]);

    const readCases: ClipboardReadResult[] = [
      { status: "empty" },
      textResult("<b>Hallo</b>", "text/html"),
      textResult("Text", ""),
      { status: "failed", error: new Error("kaputt") },
    ];
    for (const result of readCases) {
      const renderer = createFakeRenderer();
      const service = createFakeService({ read: async () => result });
      const reader = createRendererClipboard(renderer.renderer, {
        createHostClipboard: () => createFakeHost().host,
        createClipboard: () => service.service,
      });
      expect(await reader.readText()).toBeNull();
    }

    const rejecting = createFakeService({
      read: async () => {
        throw new Error("read kaputt");
      },
    });
    const rejectingClipboard = createRendererClipboard(fakeRenderer.renderer, {
      createHostClipboard: () => createFakeHost().host,
      createClipboard: () => rejecting.service,
    });
    expect(await rejectingClipboard.readText()).toBeNull();

    const brokenHost = createRendererClipboard(fakeRenderer.renderer, {
      createHostClipboard: () => {
        throw new Error("Host kaputt");
      },
      createClipboard: () => createFakeService().service,
    });
    expect(await brokenHost.readText()).toBeNull();

    const disposeService = createFakeService({
      dispose: async () => {
        throw new Error("dispose kaputt");
      },
    });
    const disposable = createRendererClipboard(fakeRenderer.renderer, {
      createHostClipboard: () => createFakeHost().host,
      createClipboard: () => disposeService.service,
    });
    expect(await disposable.writeText("vorher")).toBe(true);
    const first = disposable.dispose?.();
    const second = disposable.dispose?.();
    expect(second).toBe(first);
    await expect(first).resolves.toBeUndefined();
    expect(disposeService.disposes).toBe(1);
    expect(await disposable.writeText("danach")).toBe(false);
    expect(disposeService.writes).toHaveLength(1);
  });
});
