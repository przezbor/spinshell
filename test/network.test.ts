import { describe, expect, test } from "bun:test";
import { browserLaunchCommand, openExternalBrowser } from "../src/app/browser";
import {
  connectionReasonMessage,
  connectionStatusRef,
  formatConnectionTime,
  formatLag,
  loginErrorRef,
} from "../src/app/connection";
import type { MessageRef } from "../src/app/types";
import { de, en, translate } from "../src/i18n";
import {
  CLIENT_NAME,
  awayCommand,
  backCommand,
  buildLoginPacket,
  closeDialogCommand,
  dialogCheckCommand,
  dropCommand,
  dialogEmoteCommand,
  dialogNoticeCommand,
  dialogPongCommand,
  dialogSayCommand,
  dialogTypingCommand,
  isMuted,
  isOperator,
  isPermanentOperator,
  isRegistered,
  joinRoomCommand,
  keepaliveCommand,
  leaveRoomCommand,
  openDialogCommand,
  parseServerLine,
  roomEmoteCommand,
  roomModerationCommand,
  roomModeCommand,
  roomSayCommand,
  roomWarnCommand,
  sayPrivateCommand,
  sendDialogListCommand,
  serverKickBanCommand,
  serverMuteCommand,
  serverUserCountCommand,
  statusHasFlag,
  userListCommand,
  type ServerEvent,
} from "../src/spinchat/chat/protocol";
import {
  ChatTransport,
  type TransportState,
  type TransportTiming,
} from "../src/spinchat/chat/transport";
import {
  decodeIncomingText,
  decodeSimpleText,
  decodeWireLine,
  encodeLatin1Percent,
  encodeOutgoingText,
  extractFields,
  extractFieldsUtf,
  fromWireText,
  toWireText,
  urlstr,
} from "../src/spinchat/encoding";
import {
  CHANNELS_MAX_RESPONSE_BYTES,
  ChannelsError,
  buildChannelsIndexUrl,
  buildChannelsUrl,
  fetchChannels,
  parseChannelsHtml,
  type ChannelsErrorCode,
  type ChannelsOptions,
} from "../src/spinchat/channels";
import {
  FriendsError,
  buildFriendsUrl,
  fetchFriends,
  type FriendsErrorCode,
  type FriendsOptions,
} from "../src/spinchat/friends";
import {
  MessagesError,
  buildMessageInfoUrl,
  fetchMessageInfo,
  type MessagesErrorCode,
  type MessagesOptions,
} from "../src/spinchat/messages";
import {
  SessionError,
  browserProfileTarget,
  buildBrowserBlockUrl,
  buildBrowserLoginUrl,
  buildBrowserProfileUrl,
  buildLoginUrl,
  buildLogoutUrl,
  invalidateSession,
  login,
  type LoginOptions,
  type LogoutOptions,
  type SessionErrorCode,
} from "../src/spinchat/session";
import {
  DEFAULT_TARGETS,
  TARGET_IDS,
  getTarget,
  isTargetId,
} from "../src/spinchat/targets";
import {
  SpinPointsError,
  fetchSpinPoints,
} from "../src/spinchat/spinpoints";
import {
  UserInfoError,
  buildUserInfoUrl,
  fetchUserInfo,
  type UserInfoErrorCode,
  type UserInfoOptions,
} from "../src/spinchat/userinfo";
import { TEST_SESSION, testTarget } from "./helpers";

const target = getTarget("spin-general");
const erotic = getTarget("spin-erotic");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

function mockFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("Zeichenkodierung", () => {
  test("encodeLatin1Percent kodiert Latin-1-Bytes und Nicht-Latin-1 als '?'", () => {
    expect(encodeLatin1Percent("Ê")).toBe("%CA");
    expect(encodeLatin1Percent("ü")).toBe("%FC");
    expect(encodeLatin1Percent("Ê")).not.toBe("%C3%8A");
    expect(encodeLatin1Percent("a b;c&d=e")).toBe("a%20b%3Bc%26d%3De");
    expect(encodeLatin1Percent("€😀")).toBe("%3F%3F");
    expect(encodeLatin1Percent("AZaz09-._~")).toBe("AZaz09-._~");
  });

  test("urlstr und decodeWireLine kodieren/dekodieren Wire-Escapes", () => {
    expect(urlstr("a b\n#%")).toBe("a%20b%0A%23%25");
    expect(urlstr("üÊ")).toBe("%FC%CA");
    expect(decodeWireLine("groom%23a%23%231%23a%23Hi%20there")).toBe(
      "groom#a##1#a#Hi there",
    );
    expect(decodeWireLine("a%0Ab")).toBe("ab");
    expect(decodeWireLine("100%ZZ%2")).toBe("100%ZZ%2");
  });

  test("toWireText/fromWireText kodieren CESU-8 und akzeptieren UTF-8-Emojis", () => {
    const text = "Grüße 😀 ❤️ Ê";
    expect(fromWireText(toWireText(text))).toBe(text);
    expect(fromWireText(toWireText("a\u0000b"))).toBe("a\u0000b");
    expect(toWireText("ü")).toBe(String.fromCharCode(0xc3, 0xbc));
    expect(toWireText("😊")).toBe(
      String.fromCharCode(0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x8a),
    );
    expect(toWireText("😊")).not.toBe(
      String.fromCharCode(0xf0, 0x9f, 0x98, 0x8a),
    );
    expect(fromWireText(String.fromCharCode(0xc3))).toBe("\uFFFD");
    expect(fromWireText(String.fromCharCode(0xc3, 0xff))).toBe("\uFFFD\uFFFD");
    expect(
      fromWireText(String.fromCharCode(0xf0, 0x9f, 0x98, 0x84, 0xe2, 0x9c, 0xa8)),
    ).toBe("😄✨");
  });

  test("Server-Bit 4 steuert die Wire-Dekodierung", () => {
    const wire = toWireText("Grüße");
    expect(encodeOutgoingText("Grüße", 0)).toBe(wire);
    expect(encodeOutgoingText("Grüße", 4)).toBe(wire);
    expect(encodeOutgoingText("Hallo 😄", 4)).toBe(
      `Hallo ${String.fromCharCode(0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x84)}`,
    );
    expect(decodeIncomingText(wire, 0)).toBe("Grüße");
    expect(decodeIncomingText(wire, 4)).toBe(wire);
    expect(decodeSimpleText(wire, 0)).toBe("Grüße");
    expect(decodeSimpleText(wire, 5)).toBe(wire);
  });

  test("extractFields teilt in maxFields Felder und erhält leere Felder", () => {
    expect(extractFields("a#b#c#d", 3)).toEqual(["a", "b", "c#d"]);
    expect(extractFields("a##c#", 3)).toEqual(["a", "", "c#"]);
    expect(extractFields("abc", 2)).toEqual(["abc"]);
    expect(extractFields("", 3)).toEqual([]);
    expect(extractFields("a#b", 0)).toEqual([]);
  });

  test("extractFieldsUtf dekodiert nur das indizierte Feld ohne Bit 4", () => {
    const wire = toWireText("Grüße");
    const line = `room#${wire}`;
    expect(extractFieldsUtf(line, 2, 1, 0)).toEqual(["room", "Grüße"]);
    expect(extractFieldsUtf(line, 2, 1, 4)).toEqual(["room", wire]);
    expect(extractFieldsUtf(line, 2, null, 0)).toEqual(["room", wire]);
    expect(extractFieldsUtf(line, 2, 5, 0)).toEqual(["room", wire]);
  });
});

describe("targets", () => {
  test("alle drei Ziele sind konfiguriert und getTarget überschreibt ohne ID-Wechsel", () => {
    expect(TARGET_IDS).toEqual(["spin-general", "spin-erotic", "spinchat"]);
    expect(DEFAULT_TARGETS["spin-general"]).toMatchObject({
      webHost: "www.spin.de",
      chatHost: "hc.spin.de",
      serverPort: 3003,
      labelKey: "target.spinGeneral",
    });
    expect(DEFAULT_TARGETS["spin-erotic"]).toMatchObject({
      webHost: "www.spin.de",
      chatHost: "hc2.spin.de",
      serverPort: 3004,
      labelKey: "target.spinErotic",
    });
    expect(DEFAULT_TARGETS.spinchat).toMatchObject({
      webHost: "www.spinchat.com",
      chatHost: "hc.spinchat.com",
      serverPort: 3001,
      labelKey: "target.spinchat",
    });
    const target = getTarget("spin-erotic", {
      webHost: "localhost",
      chatHost: "chat.local",
      serverPort: 9999,
      id: "spinchat",
    } as never);
    expect(target).toMatchObject({
      id: "spin-erotic",
      webHost: "localhost",
      chatHost: "chat.local",
      serverPort: 9999,
      labelKey: "target.spinErotic",
    });
  });

  test("getTarget liefert eine Kopie und isTargetId prüft bekannte IDs", () => {
    const first = getTarget("spin-general");
    first.serverPort = 1;
    expect(DEFAULT_TARGETS["spin-general"].serverPort).toBe(3003);
    expect(getTarget("spin-general").serverPort).toBe(3003);
    expect(isTargetId("spinchat")).toBe(true);
    expect(isTargetId("spinchat.com")).toBe(false);
    expect(isTargetId("")).toBe(false);
  });
});

async function expectSessionError(
  promise: Promise<unknown>,
  code: SessionErrorCode,
  httpStatus?: number,
): Promise<SessionError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(SessionError);
    const sessionError = error as SessionError;
    expect(sessionError.code).toBe(code);
    expect(sessionError.httpStatus).toBe(httpStatus);
    return sessionError;
  }
  throw new Error(`expected SessionError(${code})`);
}

function sessionBaseOptions(overrides: Partial<LoginOptions>): LoginOptions {
  return {
    target,
    user: "Tester",
    password: "geheim",
    ...overrides,
  };
}

describe("Login-URLs", () => {
  test("buildLoginUrl nutzt Latin-1-Percent-Encoding und Ziel-Host/Port", () => {
    expect(buildLoginUrl(target, "ÊUser", "pä ss;1")).toBe(
      "https://www.spin.de/api/login?login=%CAUser;pw=p%E4%20ss%3B1;server=3003",
    );
    expect(buildLoginUrl(target, "ÊUser", "pä ss;1")).not.toContain("%C3%8A");
    const custom = getTarget("spinchat", { webHost: "localhost:8080", serverPort: 4000 });
    expect(buildLoginUrl(custom, "a", "b")).toBe(
      "https://localhost:8080/api/login?login=a;pw=b;server=4000",
    );
  });

  test("Browser-Login-, Profil- und Blockier-URLs kodieren Parameter", () => {
    expect(buildBrowserLoginUrl(target, "sess+1/2=3")).toBe(
      "https://www.spin.de/login/setsession?session=sess%2B1%2F2%3D3;target=/home",
    );
    expect(buildBrowserLoginUrl(target, "abc", "/hp/Bob/")).toBe(
      "https://www.spin.de/login/setsession?session=abc;target=/hp/Bob/",
    );
    expect(browserProfileTarget("Böb")).toBe("/hp/B%F6b/");
    expect(buildBrowserProfileUrl(target, "sess+1", "Böb")).toBe(
      "https://www.spin.de/login/setsession?session=sess%2B1;target=/hp/B%F6b/",
    );
    const spinchat = getTarget("spinchat");
    expect(buildBrowserBlockUrl(spinchat, "Bob")).toBe(
      "https://www.spinchat.com/relations/block?user=Bob",
    );
  });
});

describe("Spinpunkte", () => {
  test("akzeptiert nur HTTPS-Formularziele desselben Origins und ersetzt ungültige Entities", async () => {
    const posts: Array<{ url: string; body: string }> = [];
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
      const path = new URL(url).pathname;
      if (path === "/login/setsession" && init?.method === "POST") {
        posts.push({ url, body: String(init.body ?? "") });
        const headers = new Headers({ Location: "/loggedin?nochat=1" });
        headers.append("set-cookie", "session1=web-secret-1; Path=/");
        return new Response(null, { status: 303, headers });
      }
      if (path === "/login/setsession") {
        return new Response(
          '<form action="setsession" method="post">' +
            '<input type="hidden" name="session" value="a&#x110000;b&#999999999999999;c&#xD800;d">' +
            "</form>",
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (path === "/spinpoints/") {
        return new Response(
          "<p>Du hast aktuell <b>42</b> Spinpunkte.</p>",
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    await expect(
      fetchSpinPoints({ target, session: "sess", fetchImpl }),
    ).resolves.toEqual({ total: 42 });
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe("https://www.spin.de/login/setsession");
    expect(new URLSearchParams(posts[0]!.body).get("session")).toBe(
      "a\uFFFDb\uFFFDc\uFFFDd",
    );

    for (const action of [
      "https://evil.example/setsession",
      "http://www.spin.de/login/setsession",
    ]) {
      let calls = 0;
      const badFetch = (async () => {
        calls++;
        return new Response(
          `<form action="${action}" method="post"><input name="session" value="s"></form>`,
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }) as unknown as typeof fetch;
      let error: unknown;
      try {
        await fetchSpinPoints({ target, session: "sess", fetchImpl: badFetch });
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(SpinPointsError);
      expect((error as SpinPointsError).code).toBe("invalid-response");
      expect(calls).toBe(1);
    }
  });
});

describe("Kanaele", () => {
  test("parseChannelsHtml liest Raumlisten, Gruppen, Codes und Nutzerzahlen", () => {
    const html = `
      <table class="list" id="roomlist">
        <tr>
          <td class="col1"><a href="/chat/room-info?c=_%40g123"><img src="/img/room-group.png"></a></td>
          <td class="col2"><a href="#" onclick="return j('Comic \\/ Manga \\u0026 Co')"><b>Comic</b> &amp; Manga</a></td>
          <td class="col3">VOLL</td>
        </tr>
        <tr>
          <td class="col1"><a href="//www.spin.de/chat/room-info?foo=1&amp;c=ABC%201">Info</a></td>
          <td class="col2"><a onclick="return j('_@g42')">Gruppe</a></td>
          <td class="col3"> 12 </td>
        </tr>
        <tr>
          <td class="col1"><a href="/chat/room-info?c=_%40g777">Info</a></td>
          <td class="col2"><a>Nur Info-Gruppe</a></td>
          <td class="col3">3</td>
        </tr>
        <tr>
          <td class="col1"></td>
          <td class="col2"><a href="index?cat=11">Mehr regionale Chatr\u00e4ume...</a></td>
          <td class="col3"></td>
        </tr>
      </table>
      <table class="list ruler roomlist">
        <tr class="odd">
          <td class="col1"></td>
          <td class="col2"><a href="#" onclick="$('#statepartDEBY').slideToggle();return false;"><b>Bayern</b> <small>(21 R\u00e4ume)</small></a></td>
          <td class="col3">56</td>
        </tr>
        <tr class="even">
          <td class="col1"><a href="/chat/room-info?c=Ulm"><img src="/static/image/icon/room.png"></a></td>
          <td class="col2"><a onclick="return j('Ulm')">Ulm</a></td>
          <td class="col3"><a>2</a></td>
        </tr>
      </table>
    `;
    expect(parseChannelsHtml(html, "3", "https://www.spin.de")).toEqual([
      {
        name: "Comic & Manga",
        joinCode: "Comic / Manga & Co",
        infoCode: "_@g123",
        users: -1,
        isGroup: true,
        category: "3",
      },
      {
        name: "Gruppe",
        joinCode: "_@g42",
        infoCode: "ABC 1",
        users: 12,
        isGroup: true,
        category: "3",
      },
      {
        name: "Nur Info-Gruppe",
        joinCode: null,
        infoCode: "_@g777",
        users: 3,
        isGroup: true,
        category: "3",
      },
      {
        name: "Ulm",
        joinCode: "Ulm",
        infoCode: "Ulm",
        users: 2,
        isGroup: false,
        category: "3",
      },
    ]);
  });

  test("fetchChannels holt die Web-Session, primaet /chat/, laedt Kategorien gedrosselt und dedupliziert", async () => {
    expect(buildChannelsUrl(target)).toBe("https://www.spin.de/chat/");
    expect(buildChannelsIndexUrl(getTarget("spinchat"), "3")).toBe(
      "https://www.spinchat.com/chat/index?cat=3&sort=0",
    );

    const overviewHtml =
      '<select id="cat" name="cat">' +
      '<option value="-2">\u00dcbersicht</option>' +
      '<option value="-1">Alle</option>' +
      '<option value="0">Tempor\u00e4r</option>' +
      '<option value="11">Regional</option>' +
      "</select>";
    const categoryHtml =
      '<table id="roomlist"><tr>' +
      '<td class="col1"><a href="/chat/room-info?c=Info1">Info</a></td>' +
      '<td class="col2"><a onclick="return j(\'JoinOne\')">Gr\u00fc\u00dfe \u00a4</a></td>' +
      '<td class="col3">7</td>' +
      "</tr><tr>" +
      '<td class="col1"></td>' +
      '<td class="col2"><a onclick="return j(\'JoinOne\')">Duplicate</a></td>' +
      '<td class="col3">3</td>' +
      "</tr></table>";
    const isoBytes = (text: string): Uint8Array<ArrayBuffer> => {
      const bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i += 1) {
        bytes[i] = text.charCodeAt(i);
      }
      return bytes;
    };
    const { fetchImpl, calls } = mockFetch((url, init) => {
      const path = new URL(url).pathname;
      if (path === "/login/setsession") {
        if (init?.method === "POST") {
          const headers = new Headers({ Location: "/loggedin?nochat=1" });
          headers.append("set-cookie", "session1=web-secret-1; Path=/; HttpOnly");
          headers.append("set-cookie", "session2=web-secret-2; Path=/");
          return new Response(null, { status: 303, headers });
        }
        return new Response(
          '<form action="setsession" method="post">' +
            '<input type="hidden" name="session" value="sess-CHANNELS">' +
            '<input type="hidden" name="target" value="/home">' +
            "</form>",
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (path === "/chat/") {
        return new Response(isoBytes(overviewHtml), { status: 200 });
      }
      return new Response(isoBytes(categoryHtml), { status: 200 });
    });

    const result = await fetchChannels({
      target,
      session: "sess-CHANNELS",
      secret: "sec-CHANNELS",
      fetchImpl,
      delayMs: 0,
    });

    expect(calls).toHaveLength(6);
    expect(calls[0]!.url).toBe(
      buildBrowserLoginUrl(target, "sess-CHANNELS"),
    );
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[1]!.url).toBe("https://www.spin.de/login/setsession");
    expect(calls[1]!.init?.method).toBe("POST");
    expect(
      new URLSearchParams(String(calls[1]!.init?.body)).get("session"),
    ).toBe("sess-CHANNELS");
    expect(calls[2]!.url).toBe("https://www.spin.de/chat/");
    expect(calls[2]!.init?.method).toBe("GET");
    expect(calls[2]!.init?.headers).toEqual({
      Accept: "text/html,application/xhtml+xml",
      Referer: "https://www.spin.de/",
      "User-Agent": "Mozilla/5.0",
      Cookie: "session1=web-secret-1; session2=web-secret-2",
    });
    expect(calls[3]!.url).toBe(
      "https://www.spin.de/chat/index?cat=-1&sort=0",
    );
    expect(calls[4]!.url).toBe(
      "https://www.spin.de/chat/index?cat=0&sort=0",
    );
    expect(calls[5]!.url).toBe(
      "https://www.spin.de/chat/index?cat=11&sort=0",
    );
    expect(result).toEqual([
      {
        name: "Gr\u00fc\u00dfe \u20ac",
        joinCode: "JoinOne",
        infoCode: "Info1",
        users: 7,
        isGroup: false,
        category: "-1",
      },
    ]);
  });

  function channelsBaseOptions(
    overrides: Partial<ChannelsOptions> = {},
  ): ChannelsOptions {
    return {
      target,
      session: "sess-CHANNELS-SECRET",
      secret: "sec-CHANNELS-SECRET",
      delayMs: 0,
      ...overrides,
    };
  }

  async function expectChannelsError(
    promise: Promise<unknown>,
    code: ChannelsErrorCode,
    httpStatus?: number,
  ): Promise<ChannelsError> {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(ChannelsError);
      const channelsError = error as ChannelsError;
      expect(channelsError.code).toBe(code);
      expect(channelsError.httpStatus).toBe(httpStatus);
      return channelsError;
    }
    throw new Error(`expected ChannelsError(${code})`);
  }

  test("fetchChannels meldet Fehlerfamilien ohne Retry und ohne Secrets", async () => {
    const empty = mockFetch(() => {
      throw new Error("should not be called");
    });
    await expectChannelsError(
      fetchChannels(
        channelsBaseOptions({ session: "   ", fetchImpl: empty.fetchImpl }),
      ),
      "missing-session",
    );
    await expectChannelsError(
      fetchChannels(
        channelsBaseOptions({ secret: "bad\nvalue", fetchImpl: empty.fetchImpl }),
      ),
      "missing-session",
    );
    expect(empty.calls).toHaveLength(0);

    const cases: Array<{
      response: () => Response;
      code: ChannelsErrorCode;
      status?: number;
    }> = [
      {
        response: () => new Response("slow down", { status: 429 }),
        code: "rate-limited",
        status: 429,
      },
      {
        response: () => new Response("boom", { status: 503 }),
        code: "server-error",
        status: 503,
      },
      {
        response: () => new Response("nope", { status: 403 }),
        code: "http",
        status: 403,
      },
      {
        response: () =>
          new Response(new Uint8Array(CHANNELS_MAX_RESPONSE_BYTES + 1), {
            status: 200,
          }),
        code: "invalid-response",
      },
    ];
    for (const entry of cases) {
      const { fetchImpl, calls } = mockFetch(entry.response);
      const error = await expectChannelsError(
        fetchChannels(channelsBaseOptions({ fetchImpl })),
        entry.code,
        entry.status,
      );
      expect(calls).toHaveLength(1);
      const text = `${error.message} ${error.stack ?? ""}`;
      expect(text).not.toContain("sess-CHANNELS-SECRET");
      expect(text).not.toContain("sec-CHANNELS-SECRET");
    }

    const network = mockFetch(() => {
      throw new TypeError("connection refused");
    });
    await expectChannelsError(
      fetchChannels(channelsBaseOptions({ fetchImpl: network.fetchImpl })),
      "network",
    );
    expect(network.calls).toHaveLength(1);
  });

  test("fetchChannels bricht bei Timeout und externem Signal ab", async () => {
    const pendingFetch = () =>
      mockFetch(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            if (init?.signal?.aborted) {
              reject(new DOMException("Aborted", "AbortError"));
              return;
            }
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      );

    const timeout = pendingFetch();
    await expectChannelsError(
      fetchChannels(
        channelsBaseOptions({
          fetchImpl: timeout.fetchImpl,
          timeoutMs: 15,
        }),
      ),
      "timeout",
    );
    expect(timeout.calls).toHaveLength(1);

    const controller = new AbortController();
    const aborted = pendingFetch();
    const promise = fetchChannels(
      channelsBaseOptions({
        fetchImpl: aborted.fetchImpl,
        signal: controller.signal,
      }),
    );
    expect(aborted.calls).toHaveLength(1);
    controller.abort();
    await expectChannelsError(promise, "aborted");
  });
});

describe("login", () => {
  test("sendet genau einen GET-Request und normalisiert die Antwort", async () => {
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse({
        username: "Tester",
        status: "OK: fine",
        session: "sess-123",
        secret: "0123456789abcdef0123456789abcdef",
        url: "//p3.spin.de/irrelevant",
        user_id: "42",
        vip: 1,
        port: "3003",
      }),
    );
    const result = await login(sessionBaseOptions({ user: " Tester ", fetchImpl }));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      "https://www.spin.de/api/login?login=Tester;pw=geheim;server=3003",
    );
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.headers).toEqual({ Accept: "application/json" });
    expect(result).toEqual({
      username: "Tester",
      status: "OK: fine",
      session: "sess-123",
      secret: "0123456789abcdef0123456789abcdef",
      userId: 42,
      vip: true,
      port: 3003,
    });
  });

  test("Fehlerfamilien werden ohne Retry gemeldet", async () => {
    const empty = mockFetch(() => {
      throw new Error("should not be called");
    });
    await expectSessionError(
      login(sessionBaseOptions({ user: "   ", fetchImpl: empty.fetchImpl })),
      "rejected",
    );
    expect(empty.calls).toHaveLength(0);

    const cases: Array<{
      response: () => Response;
      code: SessionErrorCode;
      status?: number;
    }> = [
      { response: () => new Response("slow down", { status: 429 }), code: "rate-limited", status: 429 },
      { response: () => new Response("boom", { status: 503 }), code: "server-error", status: 503 },
      { response: () => new Response("nope", { status: 404 }), code: "http", status: 404 },
      { response: () => new Response("<html>not json</html>", { status: 200 }), code: "invalid-response" },
      { response: () => jsonResponse(null), code: "invalid-response" },
      { response: () => jsonResponse({ status: "FAIL: wrong password", session: "s", secret: "x" }), code: "rejected" },
      { response: () => jsonResponse({ status: "OK", session: "s", secret: "N/A" }), code: "incomplete" },
    ];
    for (const entry of cases) {
      const { fetchImpl, calls } = mockFetch(entry.response);
      await expectSessionError(login(sessionBaseOptions({ fetchImpl })), entry.code, entry.status);
      expect(calls).toHaveLength(1);
    }

    const network = mockFetch(() => {
      throw new TypeError("connection refused");
    });
    await expectSessionError(login(sessionBaseOptions({ fetchImpl: network.fetchImpl })), "network");
    expect(network.calls).toHaveLength(1);
  });

  test("Timeout/Abort brechen ab und Fehler enthalten keine Secrets", async () => {
    const timeout = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectSessionError(
      login(sessionBaseOptions({ fetchImpl: timeout.fetchImpl, timeoutMs: 15 })),
      "timeout",
    );
    expect(timeout.calls).toHaveLength(1);

    const controller = new AbortController();
    controller.abort();
    const aborted = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          if (init?.signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectSessionError(
      login(sessionBaseOptions({ fetchImpl: aborted.fetchImpl, signal: controller.signal })),
      "network",
    );
    expect(aborted.calls).toHaveLength(1);

    const secretFetch = mockFetch(() =>
      jsonResponse({
        status: "FAIL",
        session: "sess-SECRET-XYZ",
        secret: "sec-SECRET-ABC",
      }),
    );
    const error = await expectSessionError(
      login(
        sessionBaseOptions({
          user: "LoginUser-XYZ",
          password: "Passwort-XYZ",
          fetchImpl: secretFetch.fetchImpl,
        }),
      ),
      "rejected",
    );
    const text = `${error.message} ${error.stack ?? ""}`;
    expect(text).not.toContain("Passwort-XYZ");
    expect(text).not.toContain("LoginUser-XYZ");
    expect(text).not.toContain("sess-SECRET-XYZ");
    expect(text).not.toContain("sec-SECRET-ABC");
  });
});

function logoutBaseOptions(
  overrides: Partial<LogoutOptions>,
): LogoutOptions {
  return {
    target,
    session: "sess+1/2=3",
    secret: "sec+1/2=3",
    ...overrides,
  };
}

describe("Logout", () => {
  test("buildLogoutUrl nutzt den Web-Logout-Button mit Secret und kodiert Parameter", () => {
    expect(buildLogoutUrl(target, "sess+1/2=3", "sec+1/2=3")).toBe(
      "https://www.spin.de/logout?secret=sec%2B1%2F2%3D3",
    );
    expect(buildLogoutUrl(target, "sess+1/2=3", "")).toBe(
      "https://www.spin.de/logout?session=sess%2B1%2F2%3D3",
    );
    expect(buildLogoutUrl(getTarget("spinchat"), "s", "sec")).toBe(
      "https://www.spinchat.com/logout?secret=sec",
    );
  });

  test("invalidateSession sendet genau einen GET ohne Redirect-Folgen; Fehler ohne Retry/Secrets", async () => {
    const success = mockFetch(() => new Response(null, { status: 302 }));
    await invalidateSession(
      logoutBaseOptions({
        session: "sess-SECRET-XYZ",
        secret: "sec-SECRET-ABC",
        fetchImpl: success.fetchImpl,
      }),
    );
    expect(success.calls).toHaveLength(1);
    expect(success.calls[0]!.url).toBe(
      "https://www.spin.de/logout?secret=sec-SECRET-ABC",
    );
    expect(success.calls[0]!.init?.method).toBe("GET");
    expect(success.calls[0]!.init?.redirect).toBe("manual");

    const cases: Array<{
      response: () => Response;
      code: SessionErrorCode;
      status?: number;
    }> = [
      { response: () => new Response("slow down", { status: 429 }), code: "rate-limited", status: 429 },
      { response: () => new Response("boom", { status: 503 }), code: "server-error", status: 503 },
      { response: () => new Response("nope", { status: 404 }), code: "http", status: 404 },
    ];
    for (const entry of cases) {
      const { fetchImpl, calls } = mockFetch(entry.response);
      const error = await expectSessionError(
        invalidateSession(
          logoutBaseOptions({
            session: "sess-SECRET-XYZ",
            secret: "sec-SECRET-ABC",
            fetchImpl,
          }),
        ),
        entry.code,
        entry.status,
      );
      expect(calls).toHaveLength(1);
      const text = `${error.message} ${error.stack ?? ""}`;
      expect(text).not.toContain("sess-SECRET-XYZ");
      expect(text).not.toContain("sec-SECRET-ABC");
    }

    const network = mockFetch(() => {
      throw new TypeError("connection refused");
    });
    await expectSessionError(
      invalidateSession(logoutBaseOptions({ fetchImpl: network.fetchImpl })),
      "network",
    );
    expect(network.calls).toHaveLength(1);

    const timeout = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectSessionError(
      invalidateSession(
        logoutBaseOptions({ fetchImpl: timeout.fetchImpl, timeoutMs: 15 }),
      ),
      "timeout",
    );
    expect(timeout.calls).toHaveLength(1);
  });
});

async function expectUserInfoError(
  promise: Promise<unknown>,
  code: UserInfoErrorCode,
  httpStatus?: number,
): Promise<UserInfoError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(UserInfoError);
    const userInfoError = error as UserInfoError;
    expect(userInfoError.code).toBe(code);
    expect(userInfoError.httpStatus).toBe(httpStatus);
    return userInfoError;
  }
  throw new Error(`expected UserInfoError(${code})`);
}

function userInfoBaseOptions(overrides: Partial<UserInfoOptions>): UserInfoOptions {
  return {
    target,
    nick: "Alice",
    ...overrides,
  };
}

describe("buildUserInfoUrl", () => {
  test("baut die User-API-URL mit Latin-1-Percent-Encoding und Ziel-Host", () => {
    const url = buildUserInfoUrl(target, "ÊUser");
    expect(url).toBe("https://www.spin.de/api/userinfo?login=%CAUser");
    expect(url).not.toContain("%C3%8A");
    expect(buildUserInfoUrl(erotic, "a b")).toBe(
      "https://www.spin.de/api/userinfo?login=a%20b",
    );
    expect(buildUserInfoUrl(getTarget("spinchat"), "Alice")).toBe(
      "https://www.spinchat.com/api/userinfo?login=Alice",
    );
  });
});

describe("fetchUserInfo", () => {
  test("sendet genau einen GET-Request und normalisiert Antworten inklusive id=0", async () => {
    const first = mockFetch(() =>
      jsonResponse({
        login: "Alice",
        firstname: "Alice",
        registered: "1",
        id: "123",
        age: "29",
        sex: "2",
        underage: 0,
        online: 1,
        nofake: 1,
        single: "0",
        notes: 3,
        location: "Berlin",
        lastlogin: "2026-01-02 03:04:05",
        photourl: "//p3.spin.de/photo/abc.jpg",
        fullphoto: "https://p3.spin.de/photo/abc-full.jpg",
        created: "2020-01-01",
        aim: "dating",
      }),
    );
    const result = await fetchUserInfo(
      userInfoBaseOptions({ nick: " Alice ", fetchImpl: first.fetchImpl }),
    );
    expect(first.calls).toHaveLength(1);
    expect(first.calls[0]!.url).toBe(
      "https://www.spin.de/api/userinfo?login=Alice",
    );
    expect(first.calls[0]!.init?.method).toBe("GET");
    expect(first.calls[0]!.init?.headers).toEqual({ Accept: "application/json" });
    expect(result).toEqual({
      login: "Alice",
      firstname: "Alice",
      registered: 1,
      id: 123,
      age: 29,
      sex: 2,
      underage: 0,
      online: 1,
      nofake: 1,
      single: 0,
      notes: 3,
      location: "Berlin",
      lastlogin: "2026-01-02 03:04:05",
      photourl: "https://p3.spin.de/photo/abc.jpg",
      fullphoto: "https://p3.spin.de/photo/abc-full.jpg",
      created: "2020-01-01",
      aim: "dating",
    });

    const second = mockFetch(() =>
      jsonResponse({ login: "Ghost", id: 0, age: "unbekannt", photourl: null }),
    );
    const ghost = await fetchUserInfo(
      userInfoBaseOptions({ nick: "Ghost", fetchImpl: second.fetchImpl }),
    );
    expect(ghost).toEqual({
      login: "Ghost",
      firstname: "",
      registered: 0,
      id: 0,
      age: 0,
      sex: 0,
      underage: 0,
      online: 0,
      nofake: 0,
      single: 0,
      notes: 0,
      location: "",
      lastlogin: "",
      photourl: "",
      fullphoto: "",
      created: "",
      aim: "",
    });
  });

  test("Fehlerfamilien werden ohne Retry gemeldet; Meldungen ohne Secrets", async () => {
    const empty = mockFetch(() => {
      throw new Error("should not be called");
    });
    await expectUserInfoError(
      fetchUserInfo(userInfoBaseOptions({ nick: "   ", fetchImpl: empty.fetchImpl })),
      "invalid-nick",
    );
    expect(empty.calls).toHaveLength(0);

    const cases: Array<{
      response: () => Response;
      code: UserInfoErrorCode;
      status?: number;
    }> = [
      { response: () => new Response("slow down", { status: 429 }), code: "rate-limited", status: 429 },
      { response: () => new Response("boom", { status: 503 }), code: "server-error", status: 503 },
      { response: () => new Response("nope", { status: 404 }), code: "http", status: 404 },
      { response: () => new Response("<html>not json</html>", { status: 200 }), code: "invalid-response" },
      { response: () => jsonResponse(null), code: "invalid-response" },
      { response: () => jsonResponse([{ id: 1 }]), code: "invalid-response" },
    ];
    for (const entry of cases) {
      const { fetchImpl, calls } = mockFetch(entry.response);
      await expectUserInfoError(fetchUserInfo(userInfoBaseOptions({ fetchImpl })), entry.code, entry.status);
      expect(calls).toHaveLength(1);
    }

    const network = mockFetch(() => {
      throw new TypeError("connection refused");
    });
    await expectUserInfoError(
      fetchUserInfo(userInfoBaseOptions({ fetchImpl: network.fetchImpl })),
      "network",
    );
    expect(network.calls).toHaveLength(1);

    const secret = mockFetch(() =>
      new Response("boom", { status: 500 }),
    );
    const error = await expectUserInfoError(
      fetchUserInfo(
        userInfoBaseOptions({ nick: "GeheimUser", fetchImpl: secret.fetchImpl }),
      ),
      "server-error",
      500,
    );
    expect(error.message).not.toContain("GeheimUser");
  });

  test("Timeout und externes Abort-Signal brechen den Request ab", async () => {
    const timeout = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectUserInfoError(
      fetchUserInfo(userInfoBaseOptions({ fetchImpl: timeout.fetchImpl, timeoutMs: 15 })),
      "timeout",
    );
    expect(timeout.calls).toHaveLength(1);

    const controller = new AbortController();
    controller.abort();
    const aborted = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          if (init?.signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectUserInfoError(
      fetchUserInfo(
        userInfoBaseOptions({ fetchImpl: aborted.fetchImpl, signal: controller.signal }),
      ),
      "network",
    );
    expect(aborted.calls).toHaveLength(1);
  });
});

async function expectMessagesError(
  promise: Promise<unknown>,
  code: MessagesErrorCode,
  httpStatus?: number,
): Promise<MessagesError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(MessagesError);
    const messagesError = error as MessagesError;
    expect(messagesError.code).toBe(code);
    expect(messagesError.httpStatus).toBe(httpStatus);
    return messagesError;
  }
  throw new Error(`expected MessagesError(${code})`);
}

function messagesBaseOptions(overrides: Partial<MessagesOptions>): MessagesOptions {
  return {
    target,
    user: "Tester",
    password: "geheim",
    ...overrides,
  };
}

describe("buildMessageInfoUrl", () => {
  test("baut die Messages-API-URL mit Latin-1-Percent-Encoding und Server-Port", () => {
    const url = buildMessageInfoUrl(target, "ÊUser&Co", "pässwörd");
    expect(url).toBe(
      "https://www.spin.de/api/msginfo?login=%CAUser%26Co&pw=p%E4ssw%F6rd&server=3003",
    );
    expect(url).not.toContain("%C3%8A");
    const custom = getTarget("spin-general", {
      webHost: "localhost:8080",
      serverPort: 4000,
    });
    expect(buildMessageInfoUrl(custom, "A/B", "x y")).toBe(
      "https://localhost:8080/api/msginfo?login=A%2FB&pw=x%20y&server=4000",
    );
  });
});

describe("fetchMessageInfo", () => {
  test("sendet genau einen GET-Request und normalisiert die Antwort", async () => {
    const success = mockFetch(() =>
      jsonResponse({
        totalmails: "12",
        unreadmails: 2,
        totalgbentries: "7",
        unreadgbentries: "1",
        unreadimagecomments: 3,
        unreadblogcomments: "4",
        totalgifts: 5,
        pendinggifts: "2",
        unbekannt: "ignoriert",
      }),
    );
    const result = await fetchMessageInfo(
      messagesBaseOptions({ user: " Tester ", fetchImpl: success.fetchImpl }),
    );
    expect(success.calls).toHaveLength(1);
    expect(success.calls[0]!.url).toBe(
      "https://www.spin.de/api/msginfo?login=Tester&pw=geheim&server=3003",
    );
    expect(success.calls[0]!.init?.method).toBe("GET");
    expect(success.calls[0]!.init?.headers).toEqual({ Accept: "application/json" });
    expect(result).toEqual({
      totalMails: 12,
      unreadMails: 2,
      totalGbEntries: 7,
      unreadGbEntries: 1,
      unreadImageComments: 3,
      unreadBlogComments: 4,
      totalGifts: 5,
      pendingGifts: 2,
    });

    const malformed = mockFetch(() =>
      jsonResponse({
        totalmails: null,
        unreadmails: "keine-zahl",
        unreadgbentries: -5,
        pendinggifts: "2.9",
      }),
    );
    expect(
      await fetchMessageInfo(messagesBaseOptions({ fetchImpl: malformed.fetchImpl })),
    ).toEqual({
      totalMails: 0,
      unreadMails: 0,
      totalGbEntries: 0,
      unreadGbEntries: 0,
      unreadImageComments: 0,
      unreadBlogComments: 0,
      totalGifts: 0,
      pendingGifts: 2,
    });
  });

  test("Fehlerfamilien werden ohne Retry gemeldet; Meldungen ohne Credentials", async () => {
    const empty = mockFetch(() => {
      throw new Error("should not be called");
    });
    await expectMessagesError(
      fetchMessageInfo(messagesBaseOptions({ user: "   ", fetchImpl: empty.fetchImpl })),
      "invalid-credentials",
    );
    await expectMessagesError(
      fetchMessageInfo(messagesBaseOptions({ password: "", fetchImpl: empty.fetchImpl })),
      "invalid-credentials",
    );
    expect(empty.calls).toHaveLength(0);

    const cases: Array<{
      response: () => Response;
      code: MessagesErrorCode;
      status?: number;
    }> = [
      { response: () => new Response("slow down", { status: 429 }), code: "rate-limited", status: 429 },
      { response: () => new Response("boom", { status: 503 }), code: "server-error", status: 503 },
      { response: () => new Response("nope", { status: 404 }), code: "http", status: 404 },
      { response: () => new Response("<html>not json</html>", { status: 200 }), code: "invalid-response" },
      { response: () => jsonResponse(null), code: "invalid-response" },
      { response: () => jsonResponse([]), code: "invalid-response" },
      { response: () => jsonResponse("text"), code: "invalid-response" },
    ];
    for (const entry of cases) {
      const { fetchImpl, calls } = mockFetch(entry.response);
      await expectMessagesError(fetchMessageInfo(messagesBaseOptions({ fetchImpl })), entry.code, entry.status);
      expect(calls).toHaveLength(1);
    }

    const network = mockFetch(() => {
      throw new TypeError("connection refused");
    });
    await expectMessagesError(
      fetchMessageInfo(messagesBaseOptions({ fetchImpl: network.fetchImpl })),
      "network",
    );
    expect(network.calls).toHaveLength(1);

    const secret = mockFetch(() =>
      new Response("boom", { status: 500 }),
    );
    try {
      await fetchMessageInfo(
        messagesBaseOptions({
          user: "GeheimUser",
          password: "GeheimPasswort",
          fetchImpl: secret.fetchImpl,
        }),
      );
      throw new Error("expected failure");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain("GeheimUser");
      expect(message).not.toContain("GeheimPasswort");
    }
  });

  test("Timeout und externes Abort-Signal brechen den Request ab", async () => {
    const timeout = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectMessagesError(
      fetchMessageInfo(messagesBaseOptions({ fetchImpl: timeout.fetchImpl, timeoutMs: 15 })),
      "timeout",
    );
    expect(timeout.calls).toHaveLength(1);

    const controller = new AbortController();
    controller.abort();
    const aborted = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          if (init?.signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectMessagesError(
      fetchMessageInfo(
        messagesBaseOptions({ fetchImpl: aborted.fetchImpl, signal: controller.signal }),
      ),
      "network",
    );
    expect(aborted.calls).toHaveLength(1);
  });
});

async function expectFriendsError(
  promise: Promise<unknown>,
  code: FriendsErrorCode,
  httpStatus?: number,
): Promise<FriendsError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(FriendsError);
    const friendsError = error as FriendsError;
    expect(friendsError.code).toBe(code);
    expect(friendsError.httpStatus).toBe(httpStatus);
    return friendsError;
  }
  throw new Error(`expected FriendsError(${code})`);
}

function friendsBaseOptions(overrides: Partial<FriendsOptions>): FriendsOptions {
  return {
    target,
    user: "Tester",
    password: "geheim",
    ...overrides,
  };
}

describe("buildFriendsUrl", () => {
  test("baut die Friends-API-URL mit Latin-1-Percent-Encoding und Ziel-Host", () => {
    const url = buildFriendsUrl(target, "ÊUser&Co", "pässwörd");
    expect(url).toBe(
      "https://www.spin.de/api/friends?login=%CAUser%26Co&pw=p%E4ssw%F6rd",
    );
    expect(url).not.toContain("%C3%8A");
    expect(buildFriendsUrl(getTarget("spinchat"), "Alice", "pw")).toBe(
      "https://www.spinchat.com/api/friends?login=Alice&pw=pw",
    );
  });
});

describe("fetchFriends", () => {
  test("sendet genau einen GET-Request und normalisiert die Antwort", async () => {
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse([
        ["7", " Alice ", "1", "brb", "1700000000", "u1", "u2"],
        [42, "Bob", 0, null, "keine-zahl", 5, true],
      ]),
    );
    const result = await fetchFriends(
      friendsBaseOptions({ user: " Tester ", fetchImpl }),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      "https://www.spin.de/api/friends?login=Tester&pw=geheim",
    );
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.headers).toEqual({ Accept: "application/json" });
    expect(result).toEqual([
      {
        userId: 7,
        userName: " Alice ",
        userIsOnline: 1,
        awayMessage: "brb",
        lastOnline: 1700000000,
        unknown1: "u1",
        unknown2: "u2",
      },
      {
        userId: 42,
        userName: "Bob",
        userIsOnline: 0,
        awayMessage: "",
        lastOnline: 0,
        unknown1: "",
        unknown2: "",
      },
    ]);

    const empty = mockFetch(() => jsonResponse([]));
    expect(await fetchFriends(friendsBaseOptions({ fetchImpl: empty.fetchImpl }))).toEqual([]);

    const malformed = mockFetch(() =>
      jsonResponse([[null, null, null, null, null, null, null]]),
    );
    expect(await fetchFriends(friendsBaseOptions({ fetchImpl: malformed.fetchImpl }))).toEqual([
      {
        userId: 0,
        userName: "",
        userIsOnline: 0,
        awayMessage: "",
        lastOnline: 0,
        unknown1: "",
        unknown2: "",
      },
    ]);
  });

  test("Fehlerfamilien, Timeout/Abort und Fehlermeldungen ohne Credentials", async () => {
    const empty = mockFetch(() => {
      throw new Error("should not be called");
    });
    await expectFriendsError(
      fetchFriends(friendsBaseOptions({ user: "   ", fetchImpl: empty.fetchImpl })),
      "invalid-credentials",
    );
    await expectFriendsError(
      fetchFriends(friendsBaseOptions({ password: "", fetchImpl: empty.fetchImpl })),
      "invalid-credentials",
    );
    expect(empty.calls).toHaveLength(0);

    const cases: Array<{
      response: () => Response;
      code: FriendsErrorCode;
      status?: number;
    }> = [
      { response: () => new Response("slow down", { status: 429 }), code: "rate-limited", status: 429 },
      { response: () => new Response("boom", { status: 503 }), code: "server-error", status: 503 },
      { response: () => new Response("nope", { status: 404 }), code: "http", status: 404 },
      { response: () => new Response("<html>not json</html>", { status: 200 }), code: "invalid-response" },
      { response: () => jsonResponse(null), code: "invalid-response" },
      { response: () => jsonResponse({ friends: [] }), code: "invalid-response" },
      { response: () => jsonResponse([["only", "two"]]), code: "invalid-response" },
    ];
    for (const entry of cases) {
      const { fetchImpl, calls } = mockFetch(entry.response);
      await expectFriendsError(fetchFriends(friendsBaseOptions({ fetchImpl })), entry.code, entry.status);
      expect(calls).toHaveLength(1);
    }

    const network = mockFetch(() => {
      throw new TypeError("connection refused");
    });
    await expectFriendsError(
      fetchFriends(friendsBaseOptions({ fetchImpl: network.fetchImpl })),
      "network",
    );
    expect(network.calls).toHaveLength(1);

    const timeout = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectFriendsError(
      fetchFriends(friendsBaseOptions({ fetchImpl: timeout.fetchImpl, timeoutMs: 15 })),
      "timeout",
    );
    expect(timeout.calls).toHaveLength(1);

    const controller = new AbortController();
    controller.abort();
    const aborted = mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          if (init?.signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expectFriendsError(
      fetchFriends(friendsBaseOptions({ fetchImpl: aborted.fetchImpl, signal: controller.signal })),
      "network",
    );
    expect(aborted.calls).toHaveLength(1);

    const secret = mockFetch(() => new Response("boom", { status: 500 }));
    try {
      await fetchFriends(
        friendsBaseOptions({
          user: "GeheimUser",
          password: "GeheimPasswort",
          fetchImpl: secret.fetchImpl,
        }),
      );
      throw new Error("expected failure");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain("GeheimUser");
      expect(message).not.toContain("GeheimPasswort");
    }
  });
});

describe("browserLaunchCommand", () => {
  const url = "https://www.spin.de/relations/block?user=B%C3%B6b&x=1%202";

  test("baut plattformspezifische Aufrufe und lehnt ungültige/unsichere URLs ab", () => {
    expect(browserLaunchCommand(url, "win32")).toEqual({
      command: "rundll32.exe",
      args: ["url.dll,FileProtocolHandler", url],
    });
    expect(browserLaunchCommand(url, "darwin")).toEqual({
      command: "open",
      args: [url],
    });
    expect(browserLaunchCommand(url, "linux")).toEqual({
      command: "xdg-open",
      args: [url],
    });
    expect(() => browserLaunchCommand("keine url", "linux")).toThrow(
      "Invalid browser URL",
    );
    for (const unsafe of [
      "javascript:alert(1)",
      "file:///C:/Windows/System32/calc.exe",
      "ftp://example.com/file",
      "data:text/html,hi",
    ]) {
      expect(() => browserLaunchCommand(unsafe, "win32")).toThrow(
        "Unsupported browser URL protocol",
      );
    }
  });
});

describe("openExternalBrowser", () => {
  test("weist ungültige URLs und fremde Protokolle vor dem Start ab", async () => {
    await expect(openExternalBrowser("")).rejects.toThrow(
      "Invalid browser URL",
    );
    await expect(
      openExternalBrowser("javascript:alert(1)"),
    ).rejects.toThrow("Unsupported browser URL protocol");
  });
});

function expectKnownKey(ref: MessageRef): void {
  expect(ref.key in en).toBe(true);
  expect(ref.key in de).toBe(true);
}

describe("connectionReasonMessage", () => {
  test("bildet Fehler repräsentativ auf lokalisierte Meldungen ab", () => {
    const unknown = connectionReasonMessage("something-new");
    expect(unknown).toEqual({
      key: "connection.error.unknown",
      params: { code: "something-new" },
    });
    expect(connectionReasonMessage(undefined)).toEqual({
      key: "connection.error.unknown",
      params: { code: "unknown" },
    });

    const rateLimited = connectionReasonMessage("send-http-429");
    expect(rateLimited).toEqual({ key: "connection.error.rateLimited" });
    expect(connectionReasonMessage("http-429", 503)).toEqual({
      key: "connection.error.rateLimited",
    });
    expect(connectionReasonMessage("send-http-503")).toEqual({
      key: "connection.error.serverError",
      params: { status: 503 },
    });
    expect(connectionReasonMessage("send-http-403")).toEqual({
      key: "connection.error.httpClient",
      params: { status: 403 },
    });
    expect(connectionReasonMessage("send-weird")).toEqual({
      key: "connection.error.httpClient",
      params: { status: "?" },
    });

    const named: Array<[string, MessageRef["key"]]> = [
      ["reconnect-exhausted", "connection.error.reconnectExhausted"],
      ["kicked", "connection.error.kicked"],
      ["auth-failed", "connection.error.authFailed"],
      ["client-closed", "connection.error.clientClosed"],
    ];
    for (const [reason, key] of named) {
      const ref = connectionReasonMessage(reason);
      expect(ref).toEqual({ key });
      expectKnownKey(ref);
    }

    for (const ref of [unknown, rateLimited, connectionReasonMessage("kicked")]) {
      expectKnownKey(ref);
      expect(translate("en", ref.key, ref.params).length).toBeGreaterThan(0);
      expect(translate("de", ref.key, ref.params).length).toBeGreaterThan(0);
    }
  });
});

describe("connectionStatusRef", () => {
  test("bildet Status und Reconnect-Versuchsdaten ab", () => {
    expect(connectionStatusRef({ status: "connected" })).toEqual({
      key: "connection.status.connected",
    });
    expect(connectionStatusRef({ status: "error" })).toEqual({
      key: "connection.status.error",
    });
    const reconnecting = connectionStatusRef({
      status: "reconnecting",
      attempt: 2,
      maxAttempts: 6,
      retryInMs: 500,
    });
    expect(reconnecting).toEqual({
      key: "connection.status.reconnectingAttempt",
      params: { attempt: 2, maxAttempts: 6 },
    });
    expect(connectionStatusRef({ status: "reconnecting", attempt: 2 })).toEqual({
      key: "connection.status.reconnecting",
    });
    expect(connectionStatusRef({ status: "nonsense" as never })).toEqual({
      key: "connection.status.disconnected",
    });
    expectKnownKey(reconnecting);
    expect(translate("en", reconnecting.key, reconnecting.params)).toBe(
      "Reconnecting… (2/6)",
    );
  });
});

describe("formatConnectionTime", () => {
  test("formatiert Verbindungsdauer und Gesamtzeit des angemeldeten Nutzers", () => {
    expect(formatConnectionTime(0, 0)).toBe("00:00:00 [00:00:00]");
    expect(
      formatConnectionTime(
        (1 * 3600 + 2 * 60 + 3) * 1000,
        (27 * 3600 + 4 * 60 + 5) * 1000,
      ),
    ).toBe("01:02:03 [27:04:05]");
    expect(formatConnectionTime(-5000, -5000)).toBe("00:00:00 [00:00:00]");
  });
});

describe("formatLag", () => {
  test("formatiert Millisekunden wie WeeChat in Sekunden", () => {
    expect(formatLag(201, false)).toBe("0.201");
    expect(formatLag(201.9, false)).toBe("0.201");
    expect(formatLag(1000, false)).toBe("1.000");
    expect(formatLag(500, true)).toBe("0.500");
    expect(formatLag(2600, true)).toBe("3");
    expect(formatLag(-5, false)).toBe("0.000");
  });
});

describe("loginErrorRef", () => {
  test("bildet SessionErrors ab und gibt keine fremden Fehlerdetails preis", () => {
    expect(loginErrorRef(new SessionError("rejected"))).toEqual({
      key: "login.error.rejected",
    });
    expect(loginErrorRef(new SessionError("timeout"))).toEqual({
      key: "login.error.timeout",
    });
    const httpRef = loginErrorRef(new SessionError("http", { httpStatus: 403 }));
    expect(httpRef).toEqual({
      key: "login.error.http",
      params: { status: 403 },
    });
    expectKnownKey(httpRef);
    expect(loginErrorRef(new SessionError("server-error"))).toEqual({
      key: "login.error.serverError",
      params: { status: "?" },
    });

    const secret = "super-secret-password";
    for (const value of [new Error(`boom ${secret}`), secret, null]) {
      const ref = loginErrorRef(value);
      expect(ref).toEqual({
        key: "login.error.unknown",
        params: { code: "unknown" },
      });
      expect(JSON.stringify(ref)).not.toContain(secret);
      expectKnownKey(ref);
    }
  });
});

function parse(line: string, mode = 0): ServerEvent | null {
  return parseServerLine(line, mode);
}

const SMILE = String.fromCharCode(0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x8a);

describe("parseServerLine", () => {
  test("Grundkommandos, ignorierte und unbekannte Zeilen", () => {
    expect(parse("")).toBeNull();
    expect(parse(":0#1")).toEqual({ type: "server-info", mode: 0, version: 1 });
    expect(parse(":x#y")).toEqual({ type: "server-info", mode: 0, version: 1 });
    expect(parse("a")).toEqual({ type: "connected" });
    expect(parse("eA")).toEqual({ type: "disconnected", code: "A" });
    expect(parse("ba")).toEqual({ type: "auth", ok: true });
    expect(parse("bx")).toEqual({ type: "auth", ok: false });
    expect(parse("!37")).toEqual({ type: "server-rights", rights: 37, rightsText: "37" });
    expect(parse("!")).toEqual({ type: "server-rights", rights: 0, rightsText: "" });
    expect(parse("! 3\n7\t0x")).toEqual({
      type: "server-rights",
      rights: 3,
      rightsText: "370",
    });
    expect(parse("s42")).toEqual({ type: "server-user-count", count: 42 });
    expect(parse("s")).toEqual({ type: "server-user-count", count: null });
    expect(parse("#lost")).toEqual({ type: "connection-lost" });
    expect(parse("#error")).toEqual({ type: "connection-error" });
    for (const line of ["cx", "vx", "Jp", "r1", "$x", "q1", ",x"]) {
      expect(parse(line)).toBeNull();
    }
    expect(parse("Zfoo#bar")).toEqual({ type: "unknown", raw: "Zfoo#bar" });
  });

  test("Raumnachrichten inklusive Steuerung, CESU-8 und Bit-4-Semantik", () => {
    expect(parse("globby#Alice#3#a#Hello")).toEqual({
      type: "room-message",
      room: "lobby",
      nick: "Alice",
      rights: 3,
      kind: "say",
      rawKind: "a",
      text: "Hello",
      control: undefined,
    });
    expect(parse("globby#Alice#3#c#waves")).toMatchObject({ kind: "emote", text: "waves" });
    expect(parse("globby#Alice#3#e#echo")).toMatchObject({ kind: "echo", text: "echo" });
    expect(parse("globby#Alice#3#f#private echo")).toMatchObject({
      kind: "dialog-echo",
      text: "private echo",
    });
    expect(parse("globby#Alice#3#zzz#other")).toMatchObject({ kind: "other", text: "other" });
    expect(parse("globby#Alice#3#a#a#b#c")).toMatchObject({ text: "a#b#c" });
    expect(parse(`globby#Alice#3#a#Hallo ${SMILE}!`, 0)).toMatchObject({ text: "Hallo 😊!" });
    const wire = toWireText("Grüße");
    expect(parse(`globby#Alice#3#a#${wire}`, 0)).toMatchObject({ text: "Grüße" });
    expect(parse(`globby#Alice#3#a#${wire}`, 4)).toMatchObject({ text: wire });
    expect(
      parse(`globby#Op#17#0#warn#Bob#${toWireText("Halt dich zurück")}`),
    ).toMatchObject({
      kind: "control",
      control: { command: "warn", args: ["Bob", "Halt dich zurück"] },
    });
    expect(parse("globby#Op#17#0#ping")).toMatchObject({
      control: { command: "ping", args: [] },
    });
  });

  test("Dialognachrichten mit Defaults, CESU-8 und Bit 4", () => {
    expect(parse("hAlice#0#3#a#Hi")).toEqual({
      type: "dialog-message",
      nick: "Alice",
      flags: 0,
      rights: 3,
      kind: "say",
      rawKind: "a",
      text: "Hi",
    });
    expect(parse("hAlice#1#0#c#winkt")).toMatchObject({
      flags: 1,
      kind: "emote",
      text: "winkt",
    });
    expect(parse("hAlice#0#a#Hi")).toMatchObject({
      nick: "Alice",
      rights: 0,
      kind: "say",
      text: "Hi",
    });
    expect(parse("hAlice#0")).toBeNull();
    expect(parse(`hAlice#0#3#a#Hallo ${SMILE}!`, 0)).toMatchObject({ text: "Hallo 😊!" });
    const wire = toWireText("Grüße");
    expect(parse(`hAlice#0#3#a#${wire}`, 0)).toMatchObject({ text: "Grüße" });
    expect(parse(`hAlice#0#3#a#${wire}`, 4)).toMatchObject({ text: wire });
  });

  test("Dialog-Steuernachrichten werden intern geparst und dekodiert", () => {
    expect(parse("hAlice#0#0#0#keypress#1")).toMatchObject({
      type: "dialog-message",
      kind: "control",
      internal: { command: "keypress", typing: 1 },
    });
    expect(parse("hAlice#0#0#0#ping12345")).toMatchObject({
      internal: { command: "ping", pingSuffix: "12345" },
    });
    expect(parse(`hAlice#0#0#0#away#${toWireText("kurz weg")}`, 0)).toMatchObject({
      internal: { command: "away", awayText: "kurz weg" },
    });
    expect(
      parse(`hAlice#16#16#0#warn#lobby#${toWireText("Bitte fair")}`, 0),
    ).toMatchObject({
      rights: 16,
      internal: { command: "warn", room: "lobby", warnText: "Bitte fair" },
    });
    expect(parse("hAlice#0#0#0#irgendwas")).toMatchObject({
      internal: { command: "irgendwas", raw: "irgendwas" },
    });
  });

  test("Raumereignisse: Beitritt, Verlassen und Benutzerliste", () => {
    expect(parse("+lobby#a#Alice#-#3#f#1.2.3.4")).toEqual({
      type: "room-join",
      room: "lobby",
      joinType: "a",
      nick: "Alice",
      rights: 3,
      flags: "f",
      ip: "1.2.3.4",
    });
    expect(parse("+lobby#B#Bob#Op#1#f#1.2.3.4#Grund")).toEqual({
      type: "room-leave",
      room: "lobby",
      leaveType: "B",
      nick: "Bob",
      by: "Op",
      rights: 1,
      flags: "f",
      ip: "1.2.3.4",
      rest: "Grund",
    });
    expect(parse("jlobby#Alice:3:m:f:p#Bot:1:m:f:p#Bob:17:g:a:p#")).toEqual({
      type: "room-users",
      room: "lobby",
      users: [
        { nick: "Alice", rights: 3, status: "m:f:p" },
        { nick: "Bob", rights: 17, status: "g:a:p" },
      ],
    });
    expect(parse("jlobby#Carol:1")).toEqual({
      type: "room-users",
      room: "lobby",
      users: [{ nick: "Carol", rights: 1, status: "::" }],
    });
  });

  test("Rauminfo, Raummodus und Raumrechte", () => {
    expect(
      parse("plobby#Lobby%20DE#0#Willkommen hier#https://example.com#12"),
    ).toEqual({
      type: "room-info",
      room: "lobby",
      visibleName: "Lobby DE",
      topic: "Willkommen hier",
      homepage: "https://example.com",
      forumBoard: "12",
    });
    expect(parse("plobby##0#ab#abc#0")).toEqual({
      type: "room-info",
      room: "lobby",
      visibleName: "lobby",
      topic: null,
      homepage: null,
      forumBoard: null,
    });
    expect(parse("nlobby#1#Bob#Spam#Eve#")).toEqual({
      type: "room-mode",
      room: "lobby",
      mode: "1",
      fields: ["Bob", "Spam", "Eve", ""],
    });
    expect(parse("|lobby#a#Bob#Alice#extra")).toEqual({
      type: "room-rights",
      room: "lobby",
      action: "a",
      nick: "Bob",
      by: "Alice",
    });
  });

  test("Dialoge, Statuscodes, Benachrichtigungen und Offline-Meldungen", () => {
    expect(parse("u#e#Alice#Bob#")).toEqual({
      type: "dialog-list",
      nicks: ["Alice", "Bob"],
    });
    expect(parse("u#0#Alice#3")).toEqual({
      type: "dialog-blocked",
      nick: "Alice",
      reason: "3",
    });
    expect(parse("u#f#Alice")).toEqual({ type: "dialog-closed", nick: "Alice" });
    expect(parse("u#x#Alice")).toBeNull();
    expect(parse("=Alice#i#kurz weg")).toEqual({
      type: "dialog-state",
      nick: "Alice",
      state: "i",
      text: "kurz weg",
    });
    expect(parse("=g#Alice")).toEqual({ type: "friend-online", nick: "Alice" });
    expect(parse("=h#Alice")).toEqual({ type: "friend-offline", nick: "Alice" });
    expect(parse("=i#Alice#kurz weg")).toEqual({
      type: "friend-away",
      nick: "Alice",
      awayMessage: "kurz weg",
    });
    expect(parse("=i#Alice#a#b")).toEqual({
      type: "friend-away",
      nick: "Alice",
      awayMessage: "a#b",
    });
    expect(parse("=j#Alice")).toEqual({ type: "friend-back", nick: "Alice" });
    expect(parse("E0#Alice#nospam")).toEqual({
      type: "dialog-status",
      nick: "Alice",
      code: "nospam",
    });
    expect(parse("E1#lobby#nospam")).toEqual({
      type: "room-status",
      room: "lobby",
      code: "nospam",
    });
    expect(parse("E9#x#y")).toBeNull();
    expect(parse("xAlice")).toEqual({ type: "user-offline", nick: "Alice" });
    expect(parse(">c#a#b#c")).toEqual({
      type: "notification",
      notifType: "c",
      fields: ["a", "b#c"],
      raw: "c#a#b#c",
    });
    expect(parse(">a")).toEqual({
      type: "notification",
      notifType: "a",
      fields: [],
      raw: "a",
    });
  });
});

describe("Flags und Client-Kommandos", () => {
  test("Rechte- und Statusflags", () => {
    expect(isOperator(4)).toBe(true);
    expect(isOperator(8)).toBe(true);
    expect(isOperator(3)).toBe(false);
    expect(isPermanentOperator(4)).toBe(false);
    expect(isPermanentOperator(8)).toBe(true);
    expect(isPermanentOperator(16)).toBe(true);
    expect(isMuted(0)).toBe(true);
    expect(isMuted(1)).toBe(false);
    expect(isRegistered(2)).toBe(true);
    expect(isRegistered(0)).toBe(false);
    expect(statusHasFlag("m:f:p", "m")).toBe(true);
    expect(statusHasFlag("m:f:p", "a")).toBe(false);
    expect(statusHasFlag("", "a")).toBe(false);
  });

  test("buildLoginPacket", () => {
    expect(CLIENT_NAME).toBe("htmlchat 2015-04-01");
    expect(
      buildLoginPacket({ user: "Tester", session: "sess-1", dialogNicks: ["Alice", "Bob"] }),
    ).toBe("{4\nAhtmlchat 2015-04-01 ajax\naTester#sess-1\nu#e#Alice#Bob");
    expect(buildLoginPacket({ user: "U", session: "S" })).toBe(
      "{4\nAhtmlchat 2015-04-01 ajax\naU#S\nu#e#",
    );
  });

  test("Raum-, Abwesenheits- und Keepalive-Kommandos", () => {
    expect(joinRoomCommand("lobby")).toBe("clobby");
    expect(leaveRoomCommand("lobby")).toBe("dlobby");
    expect(userListCommand("lobby")).toBe("jlobby");
    expect(roomSayCommand("lobby", "Grüße", 0)).toBe(`globby#a#${toWireText("Grüße")}`);
    expect(roomSayCommand("lobby", "Hi 😊", 0)).toBe(`globby#a#Hi ${SMILE}`);
    expect(roomEmoteCommand("lobby", "winkt", 4)).toBe("globby#c#winkt");
    expect(roomWarnCommand("lobby", "Bob", "Halt", 0)).toBe("globby#0#warn#Bob#Halt");
    expect(roomModerationCommand("lobby", "C", "Bob")).toBe("|lobby#C#Bob#");
    expect(serverKickBanCommand("Bob")).toBe("2a#Bob");
    expect(serverMuteCommand("Bob")).toBe("EBob");
    expect(roomModeCommand("lobby", "1")).toBe("tlobby#1#");
    expect(awayCommand("Bin weg", 0)).toBe("W1#A#Bin weg");
    expect(awayCommand("Grüße", 0)).toBe(`W1#A#${toWireText("Grüße")}`);
    expect(backCommand()).toBe("W2#A#");
    expect(keepaliveCommand()).toBe("Jp");
    expect(dropCommand()).toBe("e");
  });

  test("Dialogkommandos enkodieren Text als CESU-8", () => {
    expect(openDialogCommand("Alice")).toBe("u#a#Alice");
    expect(closeDialogCommand("Alice")).toBe("u#b#Alice");
    expect(sendDialogListCommand(["Alice", "Bob"])).toBe("u#e#Alice#Bob");
    expect(dialogCheckCommand("Alice")).toBe("hAlice#0#0#check");
    expect(serverUserCountCommand()).toBe("s");
    expect(sayPrivateCommand("Alice", "Grüße #1")).toBe("hAlice#0#a#Grüße #1");
    expect(dialogSayCommand("Alice", "Grüße", 0)).toBe(
      `hAlice#1#a#${toWireText("Grüße")}`,
    );
    expect(dialogSayCommand("Alice", "Hi 😊", 0)).toBe(`hAlice#1#a#Hi ${SMILE}`);
    expect(dialogEmoteCommand("Alice", "winkt", 0)).toBe("hAlice#1#c#winkt");
    expect(dialogNoticeCommand("Alice", "Hinweis", 0)).toBe("hAlice#2#a#Hinweis");
    expect(dialogTypingCommand("Alice", true)).toBe("hAlice#2#0#keypress#1");
    expect(dialogPongCommand("Alice", "123")).toBe("hAlice#2#0#pong123");
  });
});

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function waitFor(
  predicate: () => boolean,
  message = "condition",
  timeoutMs = 1500,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error(`Timeout waiting for ${message}`);
    }
    await delay(1);
  }
}

interface FakeStreamHandle {
  readonly readable: ReadableStream<Uint8Array>;
  push(text: string): void;
  close(): void;
  fail(error?: unknown): void;
}

function createFakeStream(signal?: AbortSignal | null): FakeStreamHandle {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  let ended = false;
  const readable = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      ended = true;
    },
  });
  const handle: FakeStreamHandle = {
    readable,
    push(text) {
      if (ended) return;
      controller.enqueue(encoder.encode(text));
    },
    close() {
      if (ended) return;
      ended = true;
      controller.close();
    },
    fail(error) {
      if (ended) return;
      ended = true;
      controller.error(error ?? new Error("stream error"));
    },
  };
  if (signal) {
    const onAbort = () => handle.fail(new DOMException("Aborted", "AbortError"));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  return handle;
}

interface RecordedRequest {
  url: string;
  body: string;
  method: string;
  signal: AbortSignal | undefined;
}

type Outcome =
  | { kind: "stream" }
  | { kind: "text"; text: string }
  | { kind: "status"; status: number }
  | { kind: "hang" }
  | { kind: "hang-body" }
  | { kind: "throw" };

class FakeServer {
  readonly requests: RecordedRequest[] = [];
  readonly streams: FakeStreamHandle[] = [];
  private readonly connQueue: Outcome[] = [];
  private readonly inQueue: Outcome[] = [];

  queueConn(...outcomes: Outcome[]): void {
    this.connQueue.push(...outcomes);
  }

  queueIn(...outcomes: Outcome[]): void {
    this.inQueue.push(...outcomes);
  }

  connRequests(): RecordedRequest[] {
    return this.requests.filter((request) => request.url.endsWith("/conn"));
  }

  inRequests(): RecordedRequest[] {
    return this.requests.filter((request) => request.url.endsWith("/in"));
  }

  readonly fetchImpl = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const body = typeof init?.body === "string" ? init.body : "";
    const signal = init?.signal ?? undefined;
    this.requests.push({
      url,
      body,
      method: init?.method ?? "GET",
      signal: signal ?? undefined,
    });

    const isConn = url.endsWith("/conn");
    const queue = isConn ? this.connQueue : this.inQueue;
    const outcome: Outcome = queue.shift() ?? (isConn ? { kind: "stream" } : { kind: "text", text: "ok" });

    if (outcome.kind === "hang") {
      return new Promise<Response>(() => {});
    }
    if (outcome.kind === "hang-body") {
      return {
        ok: true,
        status: 200,
        text: () => new Promise<string>(() => {}),
      } as unknown as Response;
    }
    if (outcome.kind === "throw") {
      throw new TypeError("network down");
    }
    if (outcome.kind === "status") {
      return new Response("status", { status: outcome.status });
    }
    if (outcome.kind === "text") {
      return new Response(outcome.text, { status: 200 });
    }
    const stream = createFakeStream(signal);
    this.streams.push(stream);
    return new Response(stream.readable, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }) as unknown as typeof fetch;
}

const FAST_TIMING: TransportTiming = {
  heartbeatIntervalMs: 5,
  keepaliveIdleMs: 60_000,
  sendBatchDelayMs: 1,
  sendConfirmTimeoutMs: 60_000,
  maxResends: 2,
  streamIdleTimeoutMs: 60_000,
  connectTimeoutMs: 60_000,
  reconnectBaseDelayMs: 2,
  reconnectMaxDelayMs: 4,
  softReconnectDelayMs: 2,
  maxReconnectAttempts: 6,
  dropTimeoutMs: 60_000,
};

interface TransportHarness {
  transport: ChatTransport;
  server: FakeServer;
  events: ServerEvent[];
  states: TransportState[];
  latencies: number[];
  latencyStarts: number[];
}

function createTransportHarness(options: {
  timing?: Partial<TransportTiming>;
  loginPacket?: string;
  now?: () => number;
} = {}): TransportHarness {
  const server = new FakeServer();
  const events: ServerEvent[] = [];
  const states: TransportState[] = [];
  const latencies: number[] = [];
  const latencyStarts: number[] = [];
  const loginPacket = options.loginPacket ?? "LOGIN";
  const transport = new ChatTransport({
    target: testTarget(),
    user: TEST_SESSION.username,
    session: TEST_SESSION.session,
    createLoginPacket: () => loginPacket,
    onEvent: (event) => events.push(event),
    onState: (state) => states.push(state),
    onLatencyStart: (startedAtMs) => latencyStarts.push(startedAtMs),
    onLatency: (rttMs) => latencies.push(rttMs),
    fetchImpl: server.fetchImpl,
    timing: { ...FAST_TIMING, ...options.timing },
    ...(options.now ? { now: options.now } : {}),
  });
  return { transport, server, events, states, latencies, latencyStarts };
}

function streamAt(h: TransportHarness, index: number): FakeStreamHandle {
  const stream = h.server.streams[index];
  if (!stream) throw new Error(`Stream ${index} fehlt`);
  return stream;
}

function connAt(h: TransportHarness, index: number): RecordedRequest {
  const request = h.server.connRequests()[index];
  if (!request) throw new Error(`/conn-Request ${index} fehlt`);
  return request;
}

function inAt(h: TransportHarness, index: number): RecordedRequest {
  const request = h.server.inRequests()[index];
  if (!request) throw new Error(`/in-Request ${index} fehlt`);
  return request;
}

function lastState(h: TransportHarness): TransportState {
  const state = h.states.at(-1);
  if (!state) throw new Error("Kein Transportzustand aufgezeichnet");
  return state;
}

function parseInBody(request: RecordedRequest): Record<string, string | null> {
  const params = new URLSearchParams(request.body);
  return {
    sid: params.get("sid"),
    msg: params.get("msg"),
    snd: params.get("snd"),
    ack: params.get("ack"),
    ajax: params.get("ajax"),
  };
}

describe("ChatTransport", () => {
  test("öffnet /conn und sendet nach der Begrüßung das Login-Paket an /in", async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      expect(h.states[0]).toMatchObject({ name: "connecting", reason: "start", attempt: 0 });

      await waitFor(() => h.server.streams.length === 1, "/conn-Stream");
      await waitFor(() => h.states.some((s) => s.name === "streaming"), "streaming");

      const conn = connAt(h, 0);
      expect(conn.url).toBe("https://hc.spin.de/conn");
      expect(conn.method).toBe("POST");
      expect(conn.body).toMatch(/^ajax=1&sid=test-session-ABC0123456789&ign=\d+$/);

      h.transport.send("early");
      await delay(10);
      expect(h.server.inRequests()).toHaveLength(0);

      streamAt(h, 0).push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");
      expect(h.events).toContainEqual({ type: "server-info", mode: 0, version: 1 });

      const login = inAt(h, 0);
      expect(login.url).toBe("https://hc.spin.de/in");
      expect(login.method).toBe("POST");
      const parsed = parseInBody(login);
      expect(parsed.sid).toBe(TEST_SESSION.session);
      expect(parsed.msg).toBe("LOGIN\n");
      expect(parsed.snd).toBe("0");
      expect(parsed.ack).toBeNull();
      expect(parsed.ajax).toBe("1");
    } finally {
      h.transport.close();
    }
  });

  test("misst die Latenz vom Senden bis zur T#c#-Bestätigung", async () => {
    let now = 1000;
    const h = createTransportHarness({ now: () => now });
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "/conn-Stream");
      const stream = streamAt(h, 0);
      stream.push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");
      expect(h.latencyStarts).toEqual([1000]);

      now = 1202;
      stream.push("T#c#0\n");
      await waitFor(() => h.latencies.length === 1, "Login-Latenz");
      expect(h.latencies).toEqual([202]);

      now = 2000;
      h.transport.send("line");
      await waitFor(() => h.server.inRequests().length === 2, "Nachricht");
      expect(h.latencyStarts).toEqual([1000, 2000]);
      now = 2300;
      stream.push("T#c#1\n");
      await waitFor(() => h.latencies.length === 2, "Nachrichten-Latenz");
      expect(h.latencies).toEqual([202, 300]);
    } finally {
      h.transport.close();
    }
  });

  test("Flusskontrolle: nur ein unbestätigtes Paket, Zeilen werden gebündelt", async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);
      stream.push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");

      h.transport.send("line1");
      h.transport.send("line2");
      await delay(15);
      expect(h.server.inRequests()).toHaveLength(1);

      stream.push("T#c#0\n");
      await waitFor(() => h.server.inRequests().length === 2, "gebündeltes Paket");
      const second = parseInBody(inAt(h, 1));
      expect(second.msg).toBe("line1\nline2\n");
      expect(second.snd).toBe("1");

      h.transport.send("line3");
      await delay(15);
      expect(h.server.inRequests()).toHaveLength(2);
      stream.push("T#c#0\n");
      await delay(15);
      expect(h.server.inRequests()).toHaveLength(2);

      stream.push("T#c#1\n");
      await waitFor(() => h.server.inRequests().length === 3, "line3");
      const third = parseInBody(inAt(h, 2));
      expect(third.msg).toBe("line3\n");
      expect(third.snd).toBe("2");
    } finally {
      h.transport.close();
    }
  });

  test("close() beendet endgültig, bricht Streams ab und ignoriert weitere Sendungen", async () => {
    const h = createTransportHarness();
    h.transport.start();
    await waitFor(() => h.server.streams.length === 1, "Stream");
    const conn = connAt(h, 0);
    h.transport.send("queued");
    h.transport.close();

    expect(lastState(h)).toEqual({
      name: "closed",
      reason: "client-closed",
      fatal: false,
    });
    expect(conn.signal?.aborted).toBe(true);

    h.transport.close();
    expect(h.states.filter((state) => state.name === "closed")).toHaveLength(1);

    h.transport.send("ignored");
    await delay(20);
    expect(h.server.inRequests()).toHaveLength(0);

    h.transport.start();
    await delay(10);
    expect(h.server.connRequests()).toHaveLength(1);
  });

  test("drop() sendet e, wartet auf e-Antwort und Stream-Ende und verbindet nicht neu", async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);
      stream.push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");

      let dropped = false;
      const dropPromise = h.transport.drop().then(() => {
        dropped = true;
      });
      await waitFor(() => h.server.inRequests().length === 2, "Drop-Paket");
      const body = parseInBody(inAt(h, 1));
      expect(body.msg).toBe("e\n");
      expect(body.snd).toBe("1");

      stream.push("e\n");
      await delay(10);
      expect(dropped).toBe(false);
      expect(h.events.some((event) => event.type === "disconnected")).toBe(false);

      stream.close();
      await dropPromise;
      expect(dropped).toBe(true);
      expect(lastState(h)).toEqual({
        name: "closed",
        reason: "client-closed",
        fatal: false,
      });
      expect(h.states.some((state) => state.name === "reconnecting")).toBe(false);
      await delay(10);
      expect(h.server.connRequests()).toHaveLength(1);
    } finally {
      h.transport.close();
    }
  });

  test("drop() beendet nach Timeout auch ohne Serverantwort", async () => {
    const h = createTransportHarness({ timing: { dropTimeoutMs: 10 } });
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);
      stream.push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");

      await h.transport.drop();
      expect(lastState(h)).toEqual({
        name: "closed",
        reason: "client-closed",
        fatal: false,
      });
      expect(h.states.some((state) => state.name === "reconnecting")).toBe(false);
      expect(h.server.connRequests()).toHaveLength(1);
    } finally {
      h.transport.close();
    }
  });

  test("Stream-Verarbeitung puffert Zeilen, dekodiert %XX und ignoriert T#-Steuerzeilen", async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);

      stream.push(":0#1\nT#x#unbekannt\nglo");
      stream.push("bby%23Alice%233%23a%23Hi%20there\r\n\ngfoo");
      await waitFor(
        () => h.events.some((event) => event.type === "room-message"),
        "erste Raumnachricht",
      );
      const messages = h.events.filter(
        (event): event is Extract<ServerEvent, { type: "room-message" }> =>
          event.type === "room-message",
      );
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        room: "lobby",
        nick: "Alice",
        rights: 3,
        kind: "say",
        text: "Hi there",
      });

      stream.push("#Bob#1#c#%C3%BC\r\n");
      await waitFor(
        () => h.events.filter((event) => event.type === "room-message").length === 2,
        "zweite Raumnachricht",
      );
      const second = h.events.filter(
        (event): event is Extract<ServerEvent, { type: "room-message" }> =>
          event.type === "room-message",
      )[1]!;
      expect(second).toMatchObject({
        room: "foo",
        nick: "Bob",
        kind: "emote",
        text: "ü",
      });
      expect(h.events.filter((event) => event.type !== "room-message")).toEqual([
        { type: "server-info", mode: 0, version: 1 },
      ]);
    } finally {
      h.transport.close();
    }
  });

  test("Stream-Ende löst ack-Reconnect aus; Begrüßung setzt Zähler zurück", async () => {
    const h = createTransportHarness({
      timing: { reconnectBaseDelayMs: 5, reconnectMaxDelayMs: 5 },
    });
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream 1");
      const first = streamAt(h, 0);
      first.push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");
      first.push("T#s#3\nT#c#0\na\n");
      await waitFor(
        () => h.events.some((event) => event.type === "connected"),
        "verbunden",
      );

      first.close();
      await waitFor(
        () => h.states.some((state) => state.name === "reconnecting" && state.reason === "stream-ended"),
        "reconnecting",
      );
      const reconnecting = h.states.find(
        (state) => state.name === "reconnecting" && state.reason === "stream-ended",
      )!;
      expect(reconnecting.attempt).toBe(1);
      expect(reconnecting.retryInMs).toBe(5);

      await waitFor(() => h.server.streams.length === 2, "Stream 2");
      const params = new URLSearchParams(connAt(h, 1).body);
      expect(params.get("reconnect")).toBe("y");
      expect(params.get("ack")).toBe("3");

      streamAt(h, 1).push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 2, "Login-Paket 2");
      const login = parseInBody(inAt(h, 1));
      expect(login.msg).toBe("LOGIN\n");
      expect(login.snd).toBe("0");
      expect(login.ack).toBeNull();
    } finally {
      h.transport.close();
    }
  });

  test("HTTP-Fehler auf /conn sind fatal; Reconnect-Erschöpfung beendet ohne Endlosschleife", async () => {
    for (const status of [429, 500, 404]) {
      const h = createTransportHarness();
      try {
        h.server.queueConn({ kind: "status", status });
        h.transport.start();
        await waitFor(() => h.states.some((state) => state.name === "closed"), "closed");
        expect(lastState(h)).toMatchObject({
          name: "closed",
          reason: `http-${status}`,
          httpStatus: status,
          fatal: true,
        });
        await delay(20);
        expect(h.server.connRequests()).toHaveLength(1);
      } finally {
        h.transport.close();
      }
    }

    const exhausted = createTransportHarness({
      timing: {
        maxReconnectAttempts: 2,
        reconnectBaseDelayMs: 2,
        reconnectMaxDelayMs: 4,
      },
    });
    try {
      exhausted.server.queueConn(
        { kind: "throw" },
        { kind: "throw" },
        { kind: "throw" },
      );
      exhausted.transport.start();
      await waitFor(() => exhausted.states.some((state) => state.name === "closed"), "closed");
      expect(lastState(exhausted)).toMatchObject({
        name: "closed",
        reason: "reconnect-exhausted",
        fatal: true,
      });
      expect(exhausted.server.connRequests()).toHaveLength(3);
      await delay(20);
      expect(exhausted.server.connRequests()).toHaveLength(3);
    } finally {
      exhausted.transport.close();
    }
  });

  test("unbestätigtes Paket wird bis maxResends gesendet, danach send-unconfirmed", async () => {
    const h = createTransportHarness({
      timing: {
        heartbeatIntervalMs: 1,
        sendConfirmTimeoutMs: 4,
        maxResends: 1,
        sendBatchDelayMs: 1,
        reconnectBaseDelayMs: 50,
        reconnectMaxDelayMs: 50,
      },
    });
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      streamAt(h, 0).push(":0#1\n");
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");

      await waitFor(() => h.server.inRequests().length === 2, "Resend");
      const initial = parseInBody(inAt(h, 0));
      const resend = parseInBody(inAt(h, 1));
      expect(resend.snd).toBe(initial.snd);
      expect(resend.msg).toBe(initial.msg);

      await waitFor(
        () => h.states.some((state) => state.name === "reconnecting" && state.reason === "send-unconfirmed"),
        "send-unconfirmed",
      );
    } finally {
      h.transport.close();
    }
  });

  test("hängende /conn-/in-Requests laufen in Request-Timeouts; T#b#-Reconnects sind begrenzt", async () => {
    const conn = createTransportHarness({
      timing: {
        connectTimeoutMs: 8,
        heartbeatIntervalMs: 2,
        reconnectBaseDelayMs: 50,
        reconnectMaxDelayMs: 50,
      },
    });
    try {
      conn.server.queueConn({ kind: "hang" });
      conn.transport.start();
      await waitFor(
        () =>
          conn.states.some(
            (state) => state.name === "reconnecting" && state.reason === "connect-timeout",
          ),
        "connect-timeout ohne Antwort",
      );
      expect(conn.server.connRequests()).toHaveLength(1);
      expect(conn.server.connRequests()[0]!.signal?.aborted).toBe(true);
    } finally {
      conn.transport.close();
    }

    const send = createTransportHarness({
      timing: {
        connectTimeoutMs: 8,
        heartbeatIntervalMs: 60_000,
        reconnectBaseDelayMs: 50,
        reconnectMaxDelayMs: 50,
      },
    });
    try {
      send.transport.start();
      await waitFor(() => send.server.streams.length === 1, "Stream");
      send.server.queueIn({ kind: "hang-body" });
      streamAt(send, 0).push(":0#1\n");
      await waitFor(() => send.server.inRequests().length === 1, "Login-Paket");
      await waitFor(
        () =>
          send.states.some(
            (state) => state.name === "reconnecting" && state.reason === "send-timeout",
          ),
        "send-timeout beim Antworttext",
      );
      expect(send.server.inRequests()[0]!.signal?.aborted).toBe(true);
    } finally {
      send.transport.close();
    }

    const soft = createTransportHarness({
      timing: { softReconnectDelayMs: 2, maxReconnectAttempts: 2 },
    });
    try {
      soft.transport.start();
      await waitFor(() => soft.server.streams.length === 1, "Stream 1");
      streamAt(soft, 0).push("T#b#\n");
      await waitFor(() => soft.server.streams.length === 2, "Stream 2");
      streamAt(soft, 1).push("T#b#\n");
      await waitFor(() => soft.server.streams.length === 3, "Stream 3");
      streamAt(soft, 2).push("T#b#\n");
      await waitFor(() => soft.states.some((state) => state.name === "closed"), "closed");
      expect(lastState(soft)).toMatchObject({
        name: "closed",
        reason: "reconnect-exhausted",
        fatal: true,
      });
      expect(
        soft.states
          .filter((state) => state.name === "reconnecting")
          .map((state) => state.attempt),
      ).toEqual([1, 2]);
      await delay(15);
      expect(soft.server.connRequests()).toHaveLength(3);
    } finally {
      soft.transport.close();
    }
  });

  test("Connect- und Stream-Idle-Timeout lösen Reconnect aus", async () => {
    const connect = createTransportHarness({
      timing: {
        heartbeatIntervalMs: 1,
        connectTimeoutMs: 6,
        reconnectBaseDelayMs: 50,
        reconnectMaxDelayMs: 50,
      },
    });
    try {
      connect.transport.start();
      await waitFor(() => connect.server.streams.length === 1, "Stream");
      await waitFor(
        () => connect.states.some((state) => state.name === "reconnecting" && state.reason === "connect-timeout"),
        "connect-timeout",
      );
    } finally {
      connect.transport.close();
    }

    const idle = createTransportHarness({
      timing: {
        heartbeatIntervalMs: 2,
        streamIdleTimeoutMs: 8,
        keepaliveIdleMs: 60_000,
        reconnectBaseDelayMs: 50,
        reconnectMaxDelayMs: 50,
      },
    });
    try {
      idle.transport.start();
      await waitFor(() => idle.server.streams.length === 1, "Stream");
      streamAt(idle, 0).push(":0#1\n");
      await waitFor(
        () => idle.states.some((state) => state.name === "reconnecting" && state.reason === "idle-timeout"),
        "idle-timeout",
      );
    } finally {
      idle.transport.close();
    }
  });
});

