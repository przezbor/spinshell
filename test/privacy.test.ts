import { reveal } from "../src/spinchat/obfuscation";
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
    if (new URL(url).pathname === reveal("EF5PVhBZTVZaUVtM")) {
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
  maxDialogs: reveal("Cg=="),
  sendRejectNotification: true,
  rejectMessage: "NOTE: User won't accept any more dialogs.",
};

describe(reveal("fFdeS3xTVlpRSx/dv6wfeFBQWUYSdFBRTFBTWlFFWlZTWlE="), () => {
  test(reveal("d15RW0xXXlRaH09NUEtQVFBTU1ZaTUsfbFpMTFZQURMfaVpNXVZRW0pRWBMfd15RW0xXXlRaH0pRWx9zUFhWUR9WUR9tWlZXWlFZUFNYWg=="), () => {
    const h = createHarness({ connect: false });
    const initial = h.client.getState().consoleEntries;
    expect(initial.map((entry) => entry.key)).toEqual([
      "console.log.session",
      "console.log.sessionId",
      "console.log.secret",
      "console.log.connecting",
    ]);
    expect(initial[0]?.params).toEqual({ host: reveal("SEhIEUxPVlERW1o=") });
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
    h.transport.line(reveal("Xg=="));
    const keys = h.client.getState().consoleEntries.map((entry) => entry.key);
    expect(keys.slice(-7)).toEqual([
      "console.log.streaming",
      "console.log.serverInfo",
      "console.log.handshake",
      "console.log.sendingClientAuth",
      "console.log.loggingIn",
      "console.log.sendingPassword",
      "console.log.loggedIn",
    ]);
    const loggingIn = h.client
      .getState()
      .consoleEntries.find((entry) => entry.key === "console.log.loggingIn");
    expect(loggingIn?.params).toEqual({ nick: "Tester" });
    expect(h.transport.sent).toEqual([reveal("ShxaHA=="), reveal("TA=="), reveal("aA0cfhw=")]);

    const noSecrets = createHarness({
      connect: false,
      session: { session: "", secret: "" },
    });
    expect(
      noSecrets.client.getState().consoleEntries.map((entry) => entry.key),
    ).toEqual(["console.log.session", "console.log.connecting"]);
  });

  test(reveal("bFpNSVpNEhMfeU1aSlFbWkwSEx99WlFeXFdNVlxXS1ZYSlFYTBIfSlFbH3BZWVNWUVoSZVpWU1pR"), () => {
    const { client, transport } = createHarness();
    transport.clearSent();
    const serverLines = consoleAfter(transport, client, () => {
      transport.line(reveal("Hh8MCA=="));
      transport.line(reveal("TAsN"));
      transport.line(reveal("TA=="));
      transport.line(reveal("Rx8fflNWXFofHw=="));
      transport.line(reveal("Rx8fHw=="));
      transport.line(reveal("AlgcfVBd"));
      transport.line(reveal("AlccfVBd"));
      transport.line(reveal("AlYcfVBdHFRKTUUfSFpY"));
      transport.line(reveal("AlUcfVBd"));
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
      transport.line(reveal("AVoccVpIeU1WWlFb"));
      transport.line(reveal("AU4ccl5WU1pN"));
      transport.line(reveal("AV0ceEpaTEscRw=="));
      transport.line(reveal("AVwceFZZS1pN"));
      transport.line(reveal("AVscfVNQWFhaTRwO"));
    });
    expect(notifications).toEqual([
      ["console.log.friendRequest", { name: "NewFriend" }],
      ["console.log.notifications.mailSender", { sender: "Mailer" }],
      ["console.log.notifications.guestbookSender", { sender: reveal("eEpaTEscRw==") }],
      ["console.log.notifications.giftSender", { sender: "Gifter" }],
      ["console.log.notifications.blogCommentSender", { sender: "Blogger" }],
    ]);
  });
});

describe(reveal("fFdeS3xTVlpRSx/dv6wfb01WSV5cRh9KUVsfe1ZeU1BYXlFRXldSWg=="), () => {
  test(reveal("bVpVWlxLEnJQW0pMH1NaV1FLH1FaSlofe1ZeU1BYWh9eXRMfWVNeS0taSx9bWlEfa1pHSx9KUVsfTFpRW1pLH1taUR93VlFIWlZM"), () => {
    const reject: DialogPrivacySettings = {
      ...ACCEPT_ALL,
      acceptMode: "reject",
      rejectMessage: "NOTE: nope",
    };
    const { client, transport } = createHarness({ privacy: reject });
    transport.clearSent();
    transport.line(reveal("V35TVlxaHA8cDxxeHHdWNTIfS1daTVo+Hx9eU1M="));
    expect(client.getState().dialogs.alice).toBeUndefined();
    const entries = client.getState().consoleEntries;
    const last = entries[entries.length - 1];
    expect(last?.key).toBe("console.log.dialogRejected");
    expect(last?.params).toEqual({ nick: "Alice", text: "Hi there all" });
    expect(transport.sent).toEqual([reveal("V35TVlxaHA8cXhxxcGt6BR9RUE9a")]);

    client.setPrivacySettings({ ...ACCEPT_ALL, acceptMode: "all" });
    transport.line(reveal("V31QXRwPHA8cXhxXWlNTUA=="));
    client.setPrivacySettings(reject);
    transport.line(reveal("V31QXRwPHA8cXhxMWlxQUVs="));
    expect(
      client.getState().dialogs.bob?.entries.map((entry) => entry.text),
    ).toContain("second");
  });

  test(reveal("fFdaXFQQbFpRS1ZRWlMfU1BYWEsfUFdRWh90U15SUlpNUQQfbFpRWxJtWlVaXEsfVkxLH1BPS1ZQUV5T"), () => {
    const reject: DialogPrivacySettings = {
      ...ACCEPT_ALL,
      acceptMode: "reject",
      sendRejectNotification: false,
      rejectMessage: "NOTE: nope",
    };
    const { client, transport } = createHarness({ privacy: reject });
    transport.clearSent();
    const checkEntries = consoleAfter(transport, client, () => {
      transport.line(reveal("V35TVlxaHA8cDxwPHFxXWlxU"));
    });
    expect(checkEntries).toEqual([
      ["console.log.dialogRejectedNoText", { nick: "Alice" }],
    ]);
    expect(client.getState().dialogs.alice).toBeUndefined();
    expect(transport.sent).toEqual([]);

    transport.line(reveal("V31QXRwPHA8cDxxkZlBKH1laWlMfXh9bVkxLSk1dXlFcWh9WUR9LV1ofWVBNXFpi"));
    const last = client.getState().consoleEntries.at(-1);
    expect(last?.key).toBe("console.log.dialogRejectedNoText");
    expect(last?.params).toEqual({ nick: "Bob" });

    const noMessage = createHarness({
      privacy: { ...ACCEPT_ALL, acceptMode: "reject", rejectMessage: "" },
    });
    noMessage.transport.clearSent();
    noMessage.transport.line(reveal("V3xeTVBTHA8cDxwPHFxXWlxU"));
    expect(noMessage.transport.sent).toEqual([]);
  });

  test(reveal("eU1WWlFbTBJQUVNGEx9ZTVZaUVtMfFdeUVFaUx9KUVsfe1ZeU1BYU1ZSVks="), async () => {
    const friendsHarness = createHarness({
      password: "pw",
      fetchImpl: fetchWithFriends([
        [reveal("Dg=="), " Alice ", reveal("Dg=="), "brb", "1700000000", "u1", "u2"],
      ]),
      privacy: { ...ACCEPT_ALL, acceptMode: "friends" },
    });
    await settle();
    friendsHarness.transport.line(reveal("V35zdnx6HA8cDxxeHFdW"));
    friendsHarness.transport.line(reveal("V31QXRwPHA8cXhxXVg=="));
    expect(friendsHarness.client.getState().dialogs.alice).toBeDefined();
    expect(friendsHarness.client.getState().dialogs.bob).toBeUndefined();

    const channelHarness = createHarness({
      privacy: { ...ACCEPT_ALL, acceptMode: "friendsChannel" },
    });
    channelHarness.client.joinRoom("lobby");
    channelHarness.transport.joinAsSelf("lobby");
    channelHarness.transport.joinUser("lobby", "Alice");
    channelHarness.transport.line(reveal("V35TVlxaHA8cDxxeHFdW"));
    channelHarness.transport.line(reveal("V31QXRwPHA8cXhxXVg=="));
    expect(channelHarness.client.getState().dialogs.alice).toBeDefined();
    expect(channelHarness.client.getState().dialogs.bob).toBeUndefined();

    const limitHarness = createHarness({
      privacy: {
        ...ACCEPT_ALL,
        limitDialogs: true,
        maxDialogs: reveal("Dg=="),
        sendRejectNotification: false,
      },
    });
    limitHarness.transport.line(reveal("V35TVlxaHA8cDxxeHFdW"));
    limitHarness.transport.line(reveal("V31QXRwPHA8cXhxXVg=="));
    expect(limitHarness.client.getState().dialogs.alice).toBeDefined();
    expect(limitHarness.client.getState().dialogs.bob).toBeUndefined();

    limitHarness.client.setPrivacySettings({
      ...ACCEPT_ALL,
      limitDialogs: true,
      maxDialogs: "abc",
    });
    limitHarness.transport.line(reveal("V3xeTVBTHA8cDxxeHFdW"));
    expect(limitHarness.client.getState().dialogs.carol).toBeDefined();
  });
});

describe(reveal("fFdeS3xTVlpRSx/dv6wffkpLUBJ+SF5GH0pRWx9aVlhaUVoffl1IWkxaUVdaVktMRVpWU1pR"), () => {
  test(reveal("fkpLUBJ+SF5GH15RS0hQTUtaSx9SVksfT1NeS0VWWk1LWlEfb1NeS0VXXlNLWk1RH0pRWx/8g11aTUxPTVZRWEsfbE9WWlNaVlFTXltKUVhaUQ=="), () => {
    let now = 1_000;
    const { client, transport } = createHarness({
      now: () => now,
      autoAway: {
        enabled: true,
        message: reveal("fnl0H39eSF5Gfx8Xf15IXkYFUlJ/Fg=="),
      },
    });
    expect(client.setAway("bin weg")).toBe(true);
    methodCheckConsole(client, "console.log.awayOn", { text: "bin weg" });
    transport.clearSent();

    transport.line(reveal("V2VaTVAcDxwPHF4cV1Y="));
    expect(transport.sent.some((line) => line.startsWith(reveal("V2VaTVAc")))).toBe(
      false,
    );
    transport.clearSent();

    now = 62_000;
    const entries = consoleAfter(transport, client, () => {
      transport.line(reveal("V35TVlxaHA8cDxxeHFdW"));
    });
    expect(transport.sent[0]).toBe(reveal("V35TVlxaHA8cXhx+eXQfDw8FDw4FDw4fFw4RDw4JCQkJCQgW"));
    expect(entries.some(([key]) => key === "console.log.dialogRejected")).toBe(
      false,
    );

    transport.clearSent();
    transport.line(reveal("V31QXRwPHA8cDxxWUUlWS1ocWF5SWhxeXVw="));
    expect(transport.sent.some((line) => line.startsWith(reveal("V31QXRw=")))).toBe(false);

    expect(client.clearAway()).toBe(true);
    transport.clearSent();
    transport.line(reveal("V3xeTVBTHA8cDxxeHFdW"));
    expect(transport.sent.some((line) => line.startsWith(reveal("V3xeTVBTHA8cXhw=")))).toBe(
      false,
    );
    const last = client.getState().consoleEntries.at(-1);
    expect(last?.key).toBe("console.log.awayOff");
  });

  test(reveal("TFpLfkheRhBcU1peTX5IXkYfT01QS1BUUFNTVlpNWlEfWlZYWlFaH35dSFpMWlFXWlZLH1ZRVFMRH29TXktFV15TS1pN"), () => {
    const { client } = createHarness();
    client.setAutoAwaySettings({
      enabled: false,
      message: reveal("fnl0H0xaVksff15IXkZ/"),
    });
    client.setAway(reveal("aFpYH39eSF5GBVJMWH8="));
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

describe(reveal("T1pNTFZMS1pRXFof3b+sH29NVkleXEY="), () => {
  test(reveal("bEteUVteTVtIWk1LWh9aUUtMT01aXFdaUR94UFBZRh9KUVsfUUpNH35dSFpWXFdKUVhaUR9IWk1bWlEfWFpMT1pWXFdaTUs="), () => {
    expect(DEFAULT_PRIVACY_SETTINGS).toEqual({
      acceptMode: "all",
      limitDialogs: false,
      maxDialogs: reveal("Cg=="),
      sendRejectNotification: true,
      rejectMessage: "NOTE: User won't accept any more dialogs.",
      autoJoinMessage: true,
      joinMessage: "/me is using Goofy Client BETA.",
      autoLeaveMessage: true,
      leaveMessage: "/me is using Goofy Client BETA.",
      warningMessage: "You are breaking the channel rules!",
      autoAwayMessage: false,
      awayMessage: reveal("fnl0H0xaVksFH39eSF5Gfw=="),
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
          awayMessage: reveal("fnl0H39eSF5Gfw=="),
          warningMessage: "stop",
        },
      }),
    ).toEqual({
      privacy: {
        acceptMode: "reject",
        limitDialogs: true,
        maxDialogs: "10",
        autoAwayMessage: true,
        awayMessage: reveal("fnl0H39eSF5Gfw=="),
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
          bogus: reveal("Rw=="),
        },
      }),
    ).toEqual({});
    expect(parseSettings({ privacy: reveal("Rw==") })).toEqual({});
    expect(
      resolvePrivacySettings({ acceptMode: "friends" }),
    ).toMatchObject({ acceptMode: "friends", maxDialogs: reveal("Cg==") });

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

describe(reveal("TVpPU15cWn5IXkZvU15cWldQU1taTUwfF3hQUFlGH35IXkZvU15cWldQU1taTWxaTUlWXFoW"), () => {
  test(reveal("bEteUVteTVsSEx96VlFFWlMSH0pRWx9FSkxeUlJaUVhaTFpLRUtaH3lQTVJeS1ofTFBIVloff15IXkYFUkxYfw=="), () => {
    const now = Date.UTC(2026, 11, 18, 16, 0, 0);
    const minutes = 60_000;
    const hours = 3_600_000;
    const days = 86_400_000;

    expect(replaceAwayPlaceholders(reveal("f15IXkZ/"), null, now)).toBe(
      "00:00:00",
    );
    expect(
      replaceAwayPlaceholders(reveal("f15IXkZ/"), now - 30 * minutes, now),
    ).toBe("00:30:00");
    expect(
      replaceAwayPlaceholders(
        reveal("f15IXkZ/"),
        now - (days + 2 * hours + 5 * minutes + 9_000),
        now,
      ),
    ).toBe("26:05:09");

    const start = now - 30 * minutes;
    expect(
      replaceAwayPlaceholders(reveal("f15IXkYFV1d/"), start, now),
    ).toBe("0.5");
    expect(
      replaceAwayPlaceholders(reveal("f15IXkYFV38="), start, now),
    ).toBe("0.5");
    expect(
      replaceAwayPlaceholders(reveal("f15IXkZLVlJaBVdXfw=="), start, now),
    ).toBe("0.5");
    expect(
      replaceAwayPlaceholders(reveal("f15IXkYFUlJ/"), start, now),
    ).toBe("30");
    expect(
      replaceAwayPlaceholders(reveal("f15IXkYFTEx/"), start, now),
    ).toBe("1800");
    expect(
      replaceAwayPlaceholders(
        reveal("f15IXkYFW1t/"),
        now - 12 * hours,
        now,
      ),
    ).toBe("0.5");

    const composite = now - (hours + 2 * minutes + 3_000);
    expect(
      replaceAwayPlaceholders(
        reveal("f15IXkYFV1cFUlIFTEx/"),
        composite,
        now,
      ),
    ).toBe("01:02:03");
    expect(
      replaceAwayPlaceholders(reveal("f15IXkYFV1dSUkxMfw=="), composite, now),
    ).toBe("010203");
    expect(
      replaceAwayPlaceholders(reveal("f35ofmYFd3cScnISbGx/"), composite, now),
    ).toBe("01-02-03");
    expect(
      replaceAwayPlaceholders(
        reveal("f15IXkYFWx9XVwVSUgVMTH8="),
        now - (days + 2 * hours + 3 * minutes + 4_000),
        now,
      ),
    ).toBe("1 02:03:04");

    expect(
      replaceAwayPlaceholders(
        reveal("cEpLBR9/XkheRgVSTFh/HxAff15IXkZ/"),
        start,
        now,
        () => reveal("fnl0H0xWUVxaH39eSF5Gfx8Xf15IXkYFUkxYfxY="),
      ),
    ).toBe("Out: AFK since 00:30:00 () / 00:30:00");
    expect(
      replaceAwayPlaceholders(
        reveal("cEpLBR9/XkheRgVSTFh/HxAff15IXkZ/"),
        start,
        now,
      ),
    ).toBe("Out:  / 00:30:00");
    expect(replaceAwayPlaceholders("", start, now)).toBe("");
    expect(
      replaceAwayPlaceholders(reveal("f15IXkZ/"), now + minutes, now),
    ).toBe("00:00:00");
  });
});
