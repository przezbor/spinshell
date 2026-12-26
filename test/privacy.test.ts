import { describe, expect, test } from "bun:test";
import {
  parseSettings,
  parseSettingsDocument,
  serializeSettings,
} from "../src/app/persistence";
import {
  DEFAULT_PRIVACY_SETTINGS,
  parsePrivacySettings,
  privacySettingsOverrides,
  resolvePrivacySettings,
} from "../src/app/settings";
import { replaceAwayPlaceholders } from "../src/spinchat/chat/awayPlaceholders";
import type { DialogPrivacySettings } from "../src/spinchat/chat/client";
import { createHarness, TEST_SESSION, FakeTransport } from "./helpers";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function fetchWithFriends(friends: unknown): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (new URL(url).pathname === "/api/friends") {
      return jsonResponse(friends);
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

function consoleAfter(
  transport: FakeTransport,
  client: { getState(): { consoleEntries: Array<{ key: string; params?: Record<string, unknown> }> } },
  run: () => void,
): Array<[string, Record<string, unknown> | undefined]> {
  const before = client.getState().consoleEntries.length;
  run();
  return client
    .getState()
    .consoleEntries.slice(before)
    .map((entry) => [entry.key, entry.params]);
}

const ACCEPT_ALL: DialogPrivacySettings = {
  acceptMode: "all",
  limitDialogs: false,
  maxDialogs: "5",
  sendRejectNotification: true,
  rejectMessage: "NOTE: User won't accept any more dialogs.",
};

describe("ChatClient – Goofy-Konsolenzeilen", () => {
  test("Handshake protokolliert Session, Verbindung, Handshake und Login in Reihenfolge", () => {
    const h = createHarness({ connect: false });
    const initial = h.client.getState().consoleEntries;
    expect(initial.map((entry) => entry.key)).toEqual([
      "console.log.session",
      "console.log.sessionId",
      "console.log.secret",
      "console.log.connecting",
    ]);
    expect(initial[0]?.params).toEqual({ host: "www.spin.de" });
    expect(initial[1]?.params).toEqual({ session: `tes${"*".repeat(20)}789` });
    expect(initial[2]?.params).toEqual({ secret: `012${"*".repeat(26)}def` });
    expect(initial[3]?.params).toEqual({ port: 3003 });

    h.transport.state({ name: "streaming" });
    h.transport.state({ name: "streaming" });
    expect(
      h.client
        .getState()
        .consoleEntries.filter((entry) => entry.key === "console.log.streaming"),
    ).toHaveLength(1);

    h.transport.greet(5, 2);
    h.transport.line("a");
    const keys = h.client.getState().consoleEntries.map((entry) => entry.key);
    expect(keys.slice(-5)).toEqual([
      "console.log.streaming",
      "console.log.serverInfo",
      "console.log.handshake",
      "console.log.loggingIn",
      "console.log.loggedIn",
    ]);
    const loggingIn = h.client
      .getState()
      .consoleEntries.find((entry) => entry.key === "console.log.loggingIn");
    expect(loggingIn?.params).toEqual({ nick: "Tester" });
    expect(h.transport.sent).toEqual(["u#e#", "s", "W2#A#"]);

    const noSecrets = createHarness({
      connect: false,
      session: { session: "", secret: "" },
    });
    expect(
      noSecrets.client.getState().consoleEntries.map((entry) => entry.key),
    ).toEqual(["console.log.session", "console.log.connecting"]);
  });

  test("Server-, Freundes-, Benachrichtigungs- und Offline-Zeilen", () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    const serverLines = consoleAfter(transport, client, () => {
      transport.line("! 37");
      transport.line("s42");
      transport.line("s");
      transport.line("x  Alice  ");
      transport.line("x   ");
      transport.line("=g#Bob");
      transport.line("=h#Bob");
      transport.line("=i#Bob#kurz weg");
      transport.line("=j#Bob");
    });
    expect(serverLines).toEqual([
      ["console.log.serverRights", { rights: "37" }],
      ["console.log.serverUserCount", { count: 42 }],
      ["console.log.userOffline", { nick: "Alice" }],
      ["console.log.friendOnline", { nick: "Bob" }],
      ["console.log.friendOffline", { nick: "Bob" }],
      ["console.log.friendAway", { nick: "Bob", text: "kurz weg" }],
      ["console.log.friendReturn", { nick: "Bob" }],
    ]);
    expect(transport.sent).toEqual([]);

    const notifications = consoleAfter(transport, client, () => {
      transport.line(">e#NewFriend");
      transport.line(">q#Mailer");
      transport.line(">b#Guest#x");
      transport.line(">c#Gifter");
      transport.line(">d#Blogger#1");
    });
    expect(notifications).toEqual([
      ["console.log.friendRequest", { name: "NewFriend" }],
      ["console.log.notifications.mailSender", { sender: "Mailer" }],
      ["console.log.notifications.guestbookSender", { sender: "Guest#x" }],
      ["console.log.notifications.giftSender", { sender: "Gifter" }],
      ["console.log.notifications.blogCommentSender", { sender: "Blogger" }],
    ]);
  });
});

describe("ChatClient – Privacy und Dialogannahme", () => {
  test("Reject-Modus lehnt neue Dialoge ab, flattet den Text und sendet den Hinweis", () => {
    const reject: DialogPrivacySettings = {
      ...ACCEPT_ALL,
      acceptMode: "reject",
      rejectMessage: "NOTE: nope",
    };
    const { client, transport } = createHarness({ privacy: reject });
    transport.clearSent();
    transport.line("hAlice#0#0#a#Hi\n\r there\u0001  all");
    expect(client.getState().dialogs.alice).toBeUndefined();
    const entries = client.getState().consoleEntries;
    const last = entries[entries.length - 1];
    expect(last?.key).toBe("console.log.dialogRejected");
    expect(last?.params).toEqual({ nick: "Alice", text: "Hi there all" });
    expect(transport.sent).toEqual(["hAlice#0#a#NOTE: nope"]);

    client.setPrivacySettings({ ...ACCEPT_ALL, acceptMode: "all" });
    transport.line("hBob#0#0#a#hello");
    client.setPrivacySettings(reject);
    transport.line("hBob#0#0#a#second");
    expect(
      client.getState().dialogs.bob?.entries.map((entry) => entry.text),
    ).toContain("second");
  });

  test("Check/Sentinel loggt ohne Klammern; Send-Reject ist optional", () => {
    const reject: DialogPrivacySettings = {
      ...ACCEPT_ALL,
      acceptMode: "reject",
      sendRejectNotification: false,
      rejectMessage: "NOTE: nope",
    };
    const { client, transport } = createHarness({ privacy: reject });
    transport.clearSent();
    const checkEntries = consoleAfter(transport, client, () => {
      transport.line("hAlice#0#0#0#check");
    });
    expect(checkEntries).toEqual([
      ["console.log.dialogRejectedNoText", { nick: "Alice" }],
    ]);
    expect(client.getState().dialogs.alice).toBeUndefined();
    expect(transport.sent).toEqual([]);

    transport.line("hBob#0#0#0#[You feel a disturbance in the force]");
    const last = client.getState().consoleEntries.at(-1);
    expect(last?.key).toBe("console.log.dialogRejectedNoText");
    expect(last?.params).toEqual({ nick: "Bob" });

    const noMessage = createHarness({
      privacy: { ...ACCEPT_ALL, acceptMode: "reject", rejectMessage: "" },
    });
    noMessage.transport.clearSent();
    noMessage.transport.line("hCarol#0#0#0#check");
    expect(noMessage.transport.sent).toEqual([]);
  });

  test("Friends-only, friendsChannel und Dialoglimit", async () => {
    const friendsHarness = createHarness({
      password: "pw",
      fetchImpl: fetchWithFriends([
        ["1", " Alice ", "1", "brb", "1700000000", "u1", "u2"],
      ]),
      privacy: { ...ACCEPT_ALL, acceptMode: "friends" },
    });
    await settle();
    friendsHarness.transport.line("hALICE#0#0#a#hi");
    friendsHarness.transport.line("hBob#0#0#a#hi");
    expect(friendsHarness.client.getState().dialogs.alice).toBeDefined();
    expect(friendsHarness.client.getState().dialogs.bob).toBeUndefined();

    const channelHarness = createHarness({
      privacy: { ...ACCEPT_ALL, acceptMode: "friendsChannel" },
    });
    channelHarness.client.joinRoom("lobby");
    channelHarness.transport.joinAsSelf("lobby");
    channelHarness.transport.joinUser("lobby", "Alice");
    channelHarness.transport.line("hAlice#0#0#a#hi");
    channelHarness.transport.line("hBob#0#0#a#hi");
    expect(channelHarness.client.getState().dialogs.alice).toBeDefined();
    expect(channelHarness.client.getState().dialogs.bob).toBeUndefined();

    const limitHarness = createHarness({
      privacy: {
        ...ACCEPT_ALL,
        limitDialogs: true,
        maxDialogs: "1",
        sendRejectNotification: false,
      },
    });
    limitHarness.transport.line("hAlice#0#0#a#hi");
    limitHarness.transport.line("hBob#0#0#a#hi");
    expect(limitHarness.client.getState().dialogs.alice).toBeDefined();
    expect(limitHarness.client.getState().dialogs.bob).toBeUndefined();

    limitHarness.client.setPrivacySettings({
      ...ACCEPT_ALL,
      limitDialogs: true,
      maxDialogs: "abc",
    });
    limitHarness.transport.line("hCarol#0#0#a#hi");
    expect(limitHarness.client.getState().dialogs.carol).toBeDefined();
  });
});

describe("ChatClient – Auto-Away und eigene Abwesenheitszeilen", () => {
  test("Auto-Away antwortet mit platzierten Platzhaltern und überspringt Spieleinladungen", () => {
    let now = 1_000;
    const { client, transport } = createHarness({
      now: () => now,
      autoAway: { enabled: true, message: "AFK @away@ (@away:mm@)" },
    });
    expect(client.setAway("bin weg")).toBe(true);
    methodCheckConsole(client, "console.log.awayOn", { text: "bin weg" });
    transport.clearSent();

    transport.line("hZero#0#0#a#hi");
    expect(transport.sent.some((line) => line.startsWith("hZero#"))).toBe(
      false,
    );
    transport.clearSent();

    now = 62_000;
    const entries = consoleAfter(transport, client, () => {
      transport.line("hAlice#0#0#a#hi");
    });
    expect(transport.sent[0]).toBe("hAlice#0#a#AFK 00:01:01 (1.01666667)");
    expect(entries.some(([key]) => key === "console.log.dialogRejected")).toBe(
      false,
    );

    transport.clearSent();
    transport.line("hBob#0#0#0#invite#game#abc");
    expect(transport.sent.some((line) => line.startsWith("hBob#"))).toBe(false);

    expect(client.clearAway()).toBe(true);
    transport.clearSent();
    transport.line("hCarol#0#0#a#hi");
    expect(transport.sent.some((line) => line.startsWith("hCarol#0#a#"))).toBe(
      false,
    );
    const last = client.getState().consoleEntries.at(-1);
    expect(last?.key).toBe("console.log.awayOff");
  });

  test("setAway/clearAway protokollieren eigene Abwesenheit inkl. Platzhalter", () => {
    const { client } = createHarness();
    client.setAutoAwaySettings({ enabled: false, message: "AFK seit @away@" });
    client.setAway("Weg @away:msg@");
    expect(client.getState().away.text).toBe("Weg AFK seit 00:00:00");
    const onEntry = client
      .getState()
      .consoleEntries.find((entry) => entry.key === "console.log.awayOn");
    expect(onEntry?.params).toEqual({ text: "Weg AFK seit 00:00:00" });
    client.clearAway();
    const offEntry = client
      .getState()
      .consoleEntries.find((entry) => entry.key === "console.log.awayOff");
    expect(offEntry?.params).toBeUndefined();
  });
});

function methodCheckConsole(
  client: { getState(): { consoleEntries: Array<{ key: string; params?: Record<string, unknown> }> } },
  key: string,
  params: Record<string, unknown>,
): void {
  const entry = client.getState().consoleEntries.find((item) => item.key === key);
  expect(entry?.params).toEqual(params);
}

describe("persistence – Privacy", () => {
  test("Standardwerte entsprechen Goofy und nur Abweichungen werden gespeichert", () => {
    expect(DEFAULT_PRIVACY_SETTINGS).toEqual({
      acceptMode: "all",
      limitDialogs: false,
      maxDialogs: "5",
      sendRejectNotification: true,
      rejectMessage: "NOTE: User won't accept any more dialogs.",
      autoJoinMessage: true,
      joinMessage: "/me is using Goofy Client BETA.",
      autoLeaveMessage: true,
      leaveMessage: "/me is using Goofy Client BETA.",
      warningMessage: "You are breaking the channel rules!",
      autoAwayMessage: false,
      awayMessage: "AFK seit: @away@",
    });
    expect(parsePrivacySettings(DEFAULT_PRIVACY_SETTINGS)).toEqual({});
    expect(privacySettingsOverrides(DEFAULT_PRIVACY_SETTINGS)).toEqual({});

    expect(
      parseSettings({
        privacy: {
          acceptMode: "reject",
          limitDialogs: true,
          maxDialogs: "10",
          sendRejectNotification: true,
          autoAwayMessage: true,
          awayMessage: "AFK @away@",
          warningMessage: "stop",
        },
      }),
    ).toEqual({
      privacy: {
        acceptMode: "reject",
        limitDialogs: true,
        maxDialogs: "10",
        autoAwayMessage: true,
        awayMessage: "AFK @away@",
        warningMessage: "stop",
      },
    });
    expect(
      parseSettings({
        privacy: {
          acceptMode: "nope",
          limitDialogs: "yes",
          maxDialogs: 10,
          autoAwayMessage: 1,
          bogus: "x",
        },
      }),
    ).toEqual({});
    expect(parseSettings({ privacy: "x" })).toEqual({});
    expect(
      resolvePrivacySettings({ acceptMode: "friends" }),
    ).toMatchObject({ acceptMode: "friends", maxDialogs: "5" });

    const text = serializeSettings({
      profiles: {
        tester: {
          privacy: { acceptMode: "friends", sendRejectNotification: false },
        },
        defaults: { privacy: DEFAULT_PRIVACY_SETTINGS },
      },
    });
    expect(JSON.parse(text)).toEqual({
      profiles: {
        tester: {
          privacy: { acceptMode: "friends", sendRejectNotification: false },
        },
      },
    });
    expect(
      parseSettingsDocument({ privacy: { acceptMode: "friendsChannel" } }),
    ).toEqual({
      profiles: { "": { privacy: { acceptMode: "friendsChannel" } } },
    });
  });
});

describe("replaceAwayPlaceholders (Goofy AwayPlaceholderService)", () => {
  test("Standard-, Einzel- und zusammengesetzte Formate sowie @away:msg@", () => {
    const now = Date.UTC(2026, 11, 18, 16, 0, 0);
    const minutes = 60_000;
    const hours = 3_600_000;
    const days = 86_400_000;

    expect(replaceAwayPlaceholders("@away@", null, now)).toBe("00:00:00");
    expect(replaceAwayPlaceholders("@away@", now - 30 * minutes, now)).toBe(
      "00:30:00",
    );
    expect(
      replaceAwayPlaceholders(
        "@away@",
        now - (days + 2 * hours + 5 * minutes + 9_000),
        now,
      ),
    ).toBe("26:05:09");

    const start = now - 30 * minutes;
    expect(replaceAwayPlaceholders("@away:hh@", start, now)).toBe("0.5");
    expect(replaceAwayPlaceholders("@away:h@", start, now)).toBe("0.5");
    expect(replaceAwayPlaceholders("@awaytime:hh@", start, now)).toBe("0.5");
    expect(replaceAwayPlaceholders("@away:mm@", start, now)).toBe("30");
    expect(replaceAwayPlaceholders("@away:ss@", start, now)).toBe("1800");
    expect(replaceAwayPlaceholders("@away:dd@", now - 12 * hours, now)).toBe(
      "0.5",
    );

    const composite = now - (hours + 2 * minutes + 3_000);
    expect(
      replaceAwayPlaceholders("@away:hh:mm:ss@", composite, now),
    ).toBe("01:02:03");
    expect(replaceAwayPlaceholders("@away:hhmmss@", composite, now)).toBe(
      "010203",
    );
    expect(replaceAwayPlaceholders("@AWAY:HH-MM-SS@", composite, now)).toBe(
      "01-02-03",
    );
    expect(
      replaceAwayPlaceholders(
        "@away:d hh:mm:ss@",
        now - (days + 2 * hours + 3 * minutes + 4_000),
        now,
      ),
    ).toBe("1 02:03:04");

    expect(
      replaceAwayPlaceholders(
        "Out: @away:msg@ / @away@",
        start,
        now,
        () => "AFK since @away@ (@away:msg@)",
      ),
    ).toBe("Out: AFK since 00:30:00 () / 00:30:00");
    expect(replaceAwayPlaceholders("Out: @away:msg@ / @away@", start, now)).toBe(
      "Out:  / 00:30:00",
    );
    expect(replaceAwayPlaceholders("", start, now)).toBe("");
    expect(replaceAwayPlaceholders("@away@", now + minutes, now)).toBe(
      "00:00:00",
    );
  });
});
