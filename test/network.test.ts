import { reveal } from "../src/spinchat/obfuscation";
import { describe, expect, test } from "bun:test";
import packageJson from "../package.json";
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

describe(reveal("ZVpWXFdaUVRQW1ZaTUpRWA=="), () => {
  test(reveal("WlFcUFtac15LVlEOb1pNXFpRSx9UUFtWWk1LH3NeS1ZREg4SfUZLWkwfSlFbH3FWXFdLEnNeS1ZREg4fXlNMHxgAGA=="), () => {
    expect(encodeLatin1Percent("Ê")).toBe("%CA");
    expect(encodeLatin1Percent("ü")).toBe("%FC");
    expect(encodeLatin1Percent("Ê")).not.toBe("%C3%8A");
    expect(encodeLatin1Percent("a b;c&d=e")).toBe("a%20b%3Bc%26d%3De");
    expect(encodeLatin1Percent("€😀")).toBe("%3F%3F");
    expect(encodeLatin1Percent("AZaz09-._~")).toBe("AZaz09-._~");
  });

  test(reveal("Sk1TTEtNH0pRWx9bWlxQW1poVk1ac1ZRWh9UUFtWWk1aURBbWlRQW1ZaTVpRH2hWTVoSekxcXk9aTA=="), () => {
    expect(urlstr(reveal("Xh9dNRwa"))).toBe(reveal("XhoND10aD34aDQwaDQo="));
    expect(urlstr("üÊ")).toBe("%FC%CA");
    expect(decodeWireLine(reveal("WE1QUFIaDQxeGg0MGg0MDhoNDF4aDQx3VhoND0tXWk1a"))).toBe(
      reveal("WE1QUFIcXhwcDhxeHHdWH0tXWk1a"),
    );
    expect(decodeWireLine("a%0Ab")).toBe("ab");
    expect(decodeWireLine("100%ZZ%2")).toBe("100%ZZ%2");
  });

  test(reveal("S1BoVk1aa1pHSxBZTVBSaFZNWmtaR0sfVFBbVlpNWlEffHpsahIHH0pRWx9eVEVaT0tWWk1aUR9qa3kSBxJ6UlBVVkw="), () => {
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

  test(reveal("bFpNSVpNEn1WSx8LH0xLWkpaTUsfW1ZaH2hWTVoSe1pUUFtWWk1KUVg="), () => {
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

  test(reveal("WkdLTV5cS3lWWlNbTB9LWlZTSx9WUR9SXkd5VlpTW0wfeVpTW1pNH0pRWx9aTVf8m1NLH1NaWk1aH3laU1taTQ=="), () => {
    expect(extractFields(reveal("XhxdHFwcWw=="), 3)).toEqual([reveal("Xg=="), reveal("XQ=="), reveal("XBxb")]);
    expect(extractFields(reveal("XhwcXBw="), 3)).toEqual([reveal("Xg=="), "", reveal("XBw=")]);
    expect(extractFields("abc", 2)).toEqual(["abc"]);
    expect(extractFields("", 3)).toEqual([]);
    expect(extractFields(reveal("Xhxd"), 0)).toEqual([]);
  });

  test(reveal("WkdLTV5cS3lWWlNbTGpLWR9bWlRQW1ZaTUsfUUpNH1teTB9WUVtWRVZaTUtaH3laU1sfUFdRWh99VksfCw=="), () => {
    const wire = toWireText("Grüße");
    const line = (reveal("TVBQUhw=") + String(wire));
    expect(extractFieldsUtf(line, 2, 1, 0)).toEqual(["room", "Grüße"]);
    expect(extractFieldsUtf(line, 2, 1, 4)).toEqual(["room", wire]);
    expect(extractFieldsUtf(line, 2, null, 0)).toEqual(["room", wire]);
    expect(extractFieldsUtf(line, 2, 5, 0)).toEqual(["room", wire]);
  });
});

describe(reveal("S15NWFpLTA=="), () => {
  test(reveal("XlNTWh9bTVpWH2VWWlNaH0xWUVsfVFBRWVZYSk1WWk1LH0pRWx9YWktrXk1YWksf/INdWk1MXFdNWlZdSx9QV1FaH3Z7EmhaXFdMWlM="), () => {
    expect(TARGET_IDS).toEqual(["spin-general", "spin-erotic", "spinchat"]);
    expect(DEFAULT_TARGETS["spin-general"]).toMatchObject({
      webHost: reveal("SEhIEUxPVlERW1o="),
      chatHost: reveal("V1wRTE9WURFbWg=="),
      serverPort: 3003,
      labelKey: "target.spinGeneral",
    });
    expect(DEFAULT_TARGETS["spin-erotic"]).toMatchObject({
      webHost: reveal("SEhIEUxPVlERW1o="),
      chatHost: reveal("V1wNEUxPVlERW1o="),
      serverPort: 3004,
      labelKey: "target.spinErotic",
    });
    expect(DEFAULT_TARGETS.spinchat).toMatchObject({
      webHost: reveal("SEhIEUxPVlFcV15LEVxQUg=="),
      chatHost: reveal("V1wRTE9WUVxXXksRXFBS"),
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

  test(reveal("WFpLa15NWFpLH1NWWllaTUsfWlZRWh90UE9WWh9KUVsfVkxrXk1YWkt2Wx9PTfyDWUsfXVpUXlFRS1ofdntM"), () => {
    const first = getTarget("spin-general");
    first.serverPort = 1;
    expect(DEFAULT_TARGETS["spin-general"].serverPort).toBe(3003);
    expect(getTarget("spin-general").serverPort).toBe(3003);
    expect(isTargetId("spinchat")).toBe(true);
    expect(isTargetId(reveal("TE9WUVxXXksRXFBS"))).toBe(false);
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

describe(reveal("c1BYVlESam1zTA=="), () => {
  test(reveal("XUpWU1tzUFhWUWpNUx9RSktFSx9zXktWURIOEm9aTVxaUUsSelFcUFtWUVgfSlFbH2VWWlMSd1BMSxBvUE1L"), () => {
    expect(buildLoginUrl(target, "ÊUser", "pä ss;1")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQU1BYVlEAU1BYVlECGnx+akxaTQRPSAJPGnoLGg0PTEwaDH0OBExaTUlaTQIMDw8M"),
    );
    expect(buildLoginUrl(target, "ÊUser", "pä ss;1")).not.toContain("%C3%8A");
    const custom = getTarget("spinchat", { webHost: "localhost:8080", serverPort: 4000 });
    expect(buildLoginUrl(custom, reveal("Xg=="), reveal("XQ=="))).toBe(
      reveal("V0tLT0wFEBBTUFxeU1dQTEsFBw8HDxBeT1YQU1BYVlEAU1BYVlECXgRPSAJdBExaTUlaTQILDw8P"),
    );
  });

  test(reveal("fU1QSExaTRJzUFhWURITH29NUFlWUxIfSlFbH31TUFxUVlpNEmptc0wfVFBbVlpNWlEfb15NXlJaS1pN"), () => {
    expect(buildBrowserLoginUrl(target, "sess+1/2=3")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhWURBMWktMWkxMVlBRAExaTExWUFECTFpMTBoNfQ4aDXkNGgx7DARLXk1YWksCEFdQUlo="),
    );
    expect(buildBrowserLoginUrl(target, "abc", reveal("EFdPEH1QXRA="))).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhWURBMWktMWkxMVlBRAExaTExWUFECXl1cBEteTVhaSwIQV08QfVBdEA=="),
    );
    expect(browserProfileTarget("Böb")).toBe(reveal("EFdPEH0aeQldEA=="));
    expect(buildBrowserProfileUrl(target, "sess+1", "Böb")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhWURBMWktMWkxMVlBRAExaTExWUFECTFpMTBoNfQ4ES15NWFpLAhBXTxB9GnkJXRA="),
    );
    const spinchat = getTarget("spinchat");
    expect(buildBrowserBlockUrl(spinchat, "Bob")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WUVxXXksRXFBSEE1aU15LVlBRTBBdU1BcVABKTFpNAn1QXQ=="),
    );
  });
});

describe(reveal("bE9WUU9KUVRLWg=="), () => {
  test(reveal("XlRFWk9LVlpNSx9RSk0fd2trb2wSeVBNUkpTXk1FVlpTWh9bWkxMWlNdWlEfcE1WWFZRTB9KUVsfWk1MWktFSx9KUVj8g1NLVlhaH3pRS1ZLVlpM"), async () => {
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
      if (path === reveal("EFNQWFZREExaS0xaTExWUFE=") && init?.method === "POST") {
        posts.push({ url, body: String(init.body ?? "") });
        const headers = new Headers({ Location: reveal("EFNQWFhaW1ZRAFFQXFdeSwIO") });
        headers.append("set-cookie", "session1=web-secret-1; Path=/");
        return new Response(null, { status: 303, headers });
      }
      if (path === reveal("EFNQWFZREExaS0xaTExWUFE=")) {
        return new Response(
          reveal("A1lQTVIfXlxLVlBRAh1MWktMWkxMVlBRHR9SWktXUFsCHU9QTEsdAQ==") +
            reveal("A1ZRT0pLH0tGT1oCHVdWW1taUR0fUV5SWgIdTFpMTFZQUR0fSV5TSloCHV4ZHEcODg8PDw8EXRkcBgYGBgYGBgYGBgYGBgYGBFwZHEd7Bw8PBFsdAQ==") +
            reveal("AxBZUE1SAQ=="),
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (path === reveal("EExPVlFPUFZRS0wQ")) {
        return new Response(
          reveal("A08Be0ofV15MSx9eVEtKWlNTHwNdAQsNAxBdAR9sT1ZRT0pRVEtaEQMQTwE="),
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    await expect(
      fetchSpinPoints({ target, session: "sess", fetchImpl }),
    ).resolves.toEqual({ total: 42 });
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toBe(reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhWURBMWktMWkxMVlBR"));
    expect(
      new URLSearchParams(posts[0]!.body).get(reveal("TFpMTFZQUQ==")),
    ).toBe("a\uFFFDb\uFFFDc\uFFFDd");

    for (const action of [
      reveal("V0tLT0wFEBBaSVZTEVpHXlJPU1oQTFpLTFpMTFZQUQ=="),
      reveal("V0tLTwUQEEhISBFMT1ZREVtaEFNQWFZREExaS0xaTExWUFE="),
    ]) {
      let calls = 0;
      const badFetch = (async () => {
        calls++;
        return new Response(
          (reveal("A1lQTVIfXlxLVlBRAh0=") + String(action) + reveal("HR9SWktXUFsCHU9QTEsdAQNWUU9KSx9RXlJaAh1MWkxMVlBRHR9JXlNKWgIdTB0BAxBZUE1SAQ==")),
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

describe(reveal("dF5RXlpTWg=="), () => {
  test(reveal("T15NTFp8V15RUVpTTHdLUlMfU1ZaTEsfbV5KUlNWTEtaURMfeE1KT09aURMffFBbWkwfSlFbH3FKS0VaTUVeV1NaUQ=="), () => {
    const html = reveal("NR8fHx8fHwNLXl1TWh9cU15MTAIdU1ZMSx0fVlsCHU1QUFJTVkxLHQE1Hx8fHx8fHx8DS00BNR8fHx8fHx8fHx8DS1sfXFNeTEwCHVxQUw4dAQNeH1dNWlkCHRBcV15LEE1QUFISVlFZUABcAmAaCw9YDg0MHQEDVlJYH0xNXAIdEFZSWBBNUFBSElhNUEpPEU9RWB0BAxBeAQMQS1sBNR8fHx8fHx8fHx8DS1sfXFNeTEwCHVxQUw0dAQNeH1dNWlkCHRwdH1BRXFNWXFQCHU1aS0pNUR9VFxh8UFJWXB9jEB9yXlFYXh9jSg8PDQkffFAYFh0BA10BfFBSVlwDEF0BHxleUk8EH3JeUVheAxBeAQMQS1sBNR8fHx8fHx8fHx8DS1sfXFNeTEwCHVxQUwwdAWlwc3MDEEtbATUfHx8fHx8fHwMQS00BNR8fHx8fHx8fA0tNATUfHx8fHx8fHx8fA0tbH1xTXkxMAh1cUFMOHQEDXh9XTVpZAh0QEEhISBFMT1ZREVtaEFxXXksQTVBQUhJWUVlQAFlQUAIOGV5STwRcAn59fBoNDw4dAXZRWVADEF4BAxBLWwE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDR0BA14fUFFcU1ZcVAIdTVpLSk1RH1UXGGB/WAsNGBYdAXhNSk9PWgMQXgEDEEtbATUfHx8fHx8fHx8fA0tbH1xTXkxMAh1cUFMMHQEfDg0fAxBLWwE1Hx8fHx8fHx8DEEtNATUfHx8fHx8fHwNLTQE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDh0BA14fV01aWQIdEFxXXksQTVBQUhJWUVlQAFwCYBoLD1gICAgdAXZRWVADEF4BAxBLWwE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDR0BA14BcUpNH3ZRWVASeE1KT09aAxBeAQMQS1sBNR8fHx8fHx8fHx8DS1sfXFNeTEwCHVxQUwwdAQwDEEtbATUfHx8fHx8fHwMQS00BNR8fHx8fHx8fA0tNATUfHx8fHx8fHx8fA0tbH1xTXkxMAh1cUFMOHQEDEEtbATUfHx8fHx8fHx8fA0tbH1xTXkxMAh1cUFMNHQEDXh9XTVpZAh1WUVtaRwBcXksCDg4dAXJaV00fTVpYVlBRXlNaH3xXXktN/JtKUloREREDEF4BAxBLWwE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDB0BAxBLWwE1Hx8fHx8fHx8DEEtNATUfHx8fHx8DEEteXVNaATUfHx8fHx8DS15dU1ofXFNeTEwCHVNWTEsfTUpTWk0fTVBQUlNWTEsdATUfHx8fHx8fHwNLTR9cU15MTAIdUFtbHQE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDh0BAxBLWwE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDR0BA14fV01aWQIdHB0fUFFcU1ZcVAIdGxcYHExLXktaT15NS3t6fWYYFhFMU1ZbWmtQWFhTWhcWBE1aS0pNUR9ZXlNMWgQdAQNdAX1eRlpNUQMQXQEfA0xSXlNTARcNDh9t/JtKUloWAxBMUl5TUwEDEF4BAxBLWwE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDB0BCgkDEEtbATUfHx8fHx8fHwMQS00BNR8fHx8fHx8fA0tNH1xTXkxMAh1aSVpRHQE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDh0BA14fV01aWQIdEFxXXksQTVBQUhJWUVlQAFwCalNSHQEDVlJYH0xNXAIdEExLXktWXBBWUl5YWhBWXFBREE1QUFIRT1FYHQEDEF4BAxBLWwE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDR0BA14fUFFcU1ZcVAIdTVpLSk1RH1UXGGpTUhgWHQFqU1IDEF4BAxBLWwE1Hx8fHx8fHx8fHwNLWx9cU15MTAIdXFBTDB0BA14BDQMQXgEDEEtbATUfHx8fHx8fHwMQS00BNR8fHx8fHwMQS15dU1oBNR8fHx8=");
    expect(parseChannelsHtml(html, reveal("DA=="), reveal("V0tLT0wFEBBISEgRTE9WURFbWg=="))).toEqual([
      {
        name: "Comic & Manga",
        joinCode: "Comic / Manga & Co",
        infoCode: reveal("YH9YDg0M"),
        users: -1,
        isGroup: true,
        category: reveal("DA=="),
      },
      {
        name: "Gruppe",
        joinCode: reveal("YH9YCw0="),
        infoCode: "ABC 1",
        users: 12,
        isGroup: true,
        category: reveal("DA=="),
      },
      {
        name: "Nur Info-Gruppe",
        joinCode: null,
        infoCode: reveal("YH9YCAgI"),
        users: 3,
        isGroup: true,
        category: reveal("DA=="),
      },
      {
        name: "Ulm",
        joinCode: "Ulm",
        infoCode: "Ulm",
        users: 2,
        isGroup: false,
        category: reveal("DA=="),
      },
    ]);
  });

  test(reveal("WVpLXFd8V15RUVpTTB9XUFNLH1tWWh9oWl0SbFpMTFZQURMfT01WUl5aSx8QXFdeSxATH1NeWltLH3ReS1pYUE1WWlEfWFpbTVBMTFpTSx9KUVsfW1pbSk9TVkVWWk1L"), async () => {
    expect(buildChannelsUrl(target)).toBe(reveal("V0tLT0wFEBBISEgRTE9WURFbWhBcV15LEA=="));
    expect(buildChannelsIndexUrl(getTarget("spinchat"), reveal("DA=="))).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WUVxXXksRXFBSEFxXXksQVlFbWkcAXF5LAgwZTFBNSwIP"),
    );

    const overviewHtml =
      reveal("A0xaU1pcSx9WWwIdXF5LHR9RXlJaAh1cXksdAQ==") +
      reveal("A1BPS1ZQUR9JXlNKWgIdEg0dAfyjXVpNTFZcV0sDEFBPS1ZQUQE=") +
      reveal("A1BPS1ZQUR9JXlNKWgIdEg4dAX5TU1oDEFBPS1ZQUQE=") +
      reveal("A1BPS1ZQUR9JXlNKWgIdDx0Ba1pST1BN/JtNAxBQT0tWUFEB") +
      reveal("A1BPS1ZQUR9JXlNKWgIdDg4dAW1aWFZQUV5TAxBQT0tWUFEB") +
      reveal("AxBMWlNaXEsB");
    const categoryHtml =
      reveal("A0teXVNaH1ZbAh1NUFBSU1ZMSx0BA0tNAQ==") +
      reveal("A0tbH1xTXkxMAh1cUFMOHQEDXh9XTVpZAh0QXFdeSxBNUFBSElZRWVAAXAJ2UVlQDh0BdlFZUAMQXgEDEEtbAQ==") +
      reveal("A0tbH1xTXkxMAh1cUFMNHQEDXh9QUVxTVlxUAh1NWktKTVEfVRcYdVBWUXBRWhgWHQF4TfyD/KBaH/2bAxBeAQMQS1sB") +
      reveal("A0tbH1xTXkxMAh1cUFMMHQEIAxBLWwE=") +
      reveal("AxBLTQEDS00B") +
      reveal("A0tbH1xTXkxMAh1cUFMOHQEDEEtbAQ==") +
      reveal("A0tbH1xTXkxMAh1cUFMNHQEDXh9QUVxTVlxUAh1NWktKTVEfVRcYdVBWUXBRWhgWHQF7Sk9TVlxeS1oDEF4BAxBLWwE=") +
      reveal("A0tbH1xTXkxMAh1cUFMMHQEMAxBLWwE=") +
      reveal("AxBLTQEDEEteXVNaAQ==");
    const isoBytes = (text: string): Uint8Array<ArrayBuffer> => {
      const bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i += 1) {
        bytes[i] = text.charCodeAt(i);
      }
      return bytes;
    };
    const { fetchImpl, calls } = mockFetch((url, init) => {
      const path = new URL(url).pathname;
      if (path === reveal("EFNQWFZREExaS0xaTExWUFE=")) {
        if (init?.method === "POST") {
          const headers = new Headers({ Location: reveal("EFNQWFhaW1ZRAFFQXFdeSwIO") });
          headers.append("set-cookie", "session1=web-secret-1; Path=/; HttpOnly");
          headers.append("set-cookie", "session2=web-secret-2; Path=/");
          return new Response(null, { status: 303, headers });
        }
        return new Response(
          reveal("A1lQTVIfXlxLVlBRAh1MWktMWkxMVlBRHR9SWktXUFsCHU9QTEsdAQ==") +
            reveal("A1ZRT0pLH0tGT1oCHVdWW1taUR0fUV5SWgIdTFpMTFZQUR0fSV5TSloCHUxaTEwSfHd+cXF6c2wdAQ==") +
            reveal("A1ZRT0pLH0tGT1oCHVdWW1taUR0fUV5SWgIdS15NWFpLHR9JXlNKWgIdEFdQUlodAQ==") +
            reveal("AxBZUE1SAQ=="),
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (path === reveal("EFxXXksQ")) {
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
    expect(calls[1]!.url).toBe(reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhWURBMWktMWkxMVlBR"));
    expect(calls[1]!.init?.method).toBe("POST");
    expect(
      new URLSearchParams(String(calls[1]!.init?.body)).get(reveal("TFpMTFZQUQ==")),
    ).toBe("sess-CHANNELS");
    expect(calls[2]!.url).toBe(reveal("V0tLT0wFEBBISEgRTE9WURFbWhBcV15LEA=="));
    expect(calls[2]!.init?.method).toBe("GET");
    expect(calls[2]!.init?.headers).toEqual({
      Accept: "text/html,application/xhtml+xml",
      Referer: reveal("V0tLT0wFEBBISEgRTE9WURFbWhA="),
      "User-Agent": "Mozilla/5.0",
      Cookie: "session1=web-secret-1; session2=web-secret-2",
    });
    expect(calls[3]!.url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBcV15LEFZRW1pHAFxeSwISDhlMUE1LAg8="),
    );
    expect(calls[4]!.url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBcV15LEFZRW1pHAFxeSwIPGUxQTUsCDw=="),
    );
    expect(calls[5]!.url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBcV15LEFZRW1pHAFxeSwIODhlMUE1LAg8="),
    );
    expect(result).toEqual([
      {
        name: "Gr\u00fc\u00dfe \u20ac",
        joinCode: "JoinOne",
        infoCode: "Info1",
        users: 7,
        isGroup: false,
        category: reveal("Eg4="),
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

  test(reveal("WVpLXFd8V15RUVpTTB9SWlNbWksfeVpXU1pNWV5SVlNWWlEfUFdRWh9tWktNRh9KUVsfUFdRWh9sWlxNWktM"), async () => {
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

  test(reveal("WVpLXFd8V15RUVpTTB9dTVZcV0sfXVpWH2tWUlpQSksfSlFbH1pHS1pNUVpSH2xWWFFeUx9eXQ=="), async () => {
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

describe(reveal("U1BYVlE="), () => {
  test(reveal("TFpRW1pLH1haUV5KH1pWUVpRH3h6axJtWk5KWkxLH0pRWx9RUE1SXlNWTFZaTUsfW1ZaH35RS0hQTUs="), async () => {
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse({
        [reveal("SkxaTVFeUlo=")]: "Tester",
        [reveal("TEteS0pM")]: reveal("cHQFH1lWUVo="),
        [reveal("TFpMTFZQUQ==")]: "sess-123",
        [reveal("TFpcTVpL")]: "0123456789abcdef0123456789abcdef",
        [reveal("Sk1T")]: reveal("EBBPDBFMT1ZREVtaEFZNTVpTWkleUUs="),
        [reveal("SkxaTWBWWw==")]: "42",
        [reveal("SVZP")]: 1,
        [reveal("T1BNSw==")]: "3003",
      }),
    );
    const result = await login(sessionBaseOptions({ user: " Tester ", fetchImpl }));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQU1BYVlEAU1BYVlECa1pMS1pNBE9IAlhaV1pWUgRMWk1JWk0CDA8PDA=="),
    );
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.headers).toEqual({ Accept: "application/json" });
    expect(result).toEqual({
      username: "Tester",
      status: reveal("cHQFH1lWUVo="),
      session: "sess-123",
      secret: "0123456789abcdef0123456789abcdef",
      userId: 42,
      vip: true,
      port: 3003,
    });
  });

  test(reveal("eVpXU1pNWV5SVlNWWlEfSFpNW1pRH1BXUVofbVpLTUYfWFpSWlNbWks="), async () => {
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
      { response: () => new Response(reveal("A1dLUlMBUVBLH1VMUFEDEFdLUlMB"), { status: 200 }), code: "invalid-response" },
      { response: () => jsonResponse(null), code: "invalid-response" },
      { response: () => jsonResponse({ [reveal("TEteS0pM")]: reveal("eX52cwUfSE1QUVgfT15MTEhQTVs="), [reveal("TFpMTFZQUQ==")]: reveal("TA=="), [reveal("TFpcTVpL")]: reveal("Rw==") }), code: "rejected" },
      { response: () => jsonResponse({ [reveal("TEteS0pM")]: reveal("cHQ="), [reveal("TFpMTFZQUQ==")]: reveal("TA=="), [reveal("TFpcTVpL")]: reveal("cRB+") }), code: "incomplete" },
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

  test(reveal("a1ZSWlBKSxB+XVBNSx9dTVpcV1pRH15dH0pRWx95WldTWk0fWlFLV15TS1pRH1RaVlFaH2xaXE1aS0w="), async () => {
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
        [reveal("TEteS0pM")]: reveal("eX52cw=="),
        [reveal("TFpMTFZQUQ==")]: "sess-SECRET-XYZ",
        [reveal("TFpcTVpL")]: "sec-SECRET-ABC",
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

describe(reveal("c1BYUEpL"), () => {
  test(reveal("XUpWU1tzUFhQSktqTVMfUUpLRUsfW1pRH2haXRJzUFhQSksSfUpLS1BRH1JWSx9sWlxNWksfSlFbH1RQW1ZaTUsfb15NXlJaS1pN"), () => {
    expect(buildLogoutUrl(target, "sess+1/2=3", "sec+1/2=3")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpcTVpLAkxaXBoNfQ4aDXkNGgx7DA=="),
    );
    expect(buildLogoutUrl(target, "sess+1/2=3", "")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpMTFZQUQJMWkxMGg19DhoNeQ0aDHsM"),
    );
    expect(buildLogoutUrl(getTarget("spinchat"), reveal("TA=="), "sec")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WUVxXXksRXFBSEFNQWFBKSwBMWlxNWksCTFpc"),
    );
  });

  test(reveal("VlFJXlNWW15LWmxaTExWUFEfTFpRW1pLH1haUV5KH1pWUVpRH3h6ax9QV1FaH21aW1ZNWlxLEnlQU1haUQQfeVpXU1pNH1BXUVofbVpLTUYQbFpcTVpLTA=="), async () => {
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
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpcTVpLAkxaXBJsenxtemsSfn18"),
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

describe(reveal("XUpWU1tqTFpNdlFZUGpNUw=="), () => {
  test(reveal("XV5KSx9bVlofakxaTRJ+b3YSam1zH1JWSx9zXktWURIOEm9aTVxaUUsSelFcUFtWUVgfSlFbH2VWWlMSd1BMSw=="), () => {
    const url = buildUserInfoUrl(target, "ÊUser");
    expect(url).toBe(reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQSkxaTVZRWVAAU1BYVlECGnx+akxaTQ=="));
    expect(url).not.toContain("%C3%8A");
    expect(buildUserInfoUrl(erotic, "a b")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQSkxaTVZRWVAAU1BYVlECXhoND10="),
    );
    expect(buildUserInfoUrl(getTarget("spinchat"), "Alice")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WUVxXXksRXFBSEF5PVhBKTFpNVlFZUABTUFhWUQJ+U1ZcWg=="),
    );
  });
});

describe(reveal("WVpLXFdqTFpNdlFZUA=="), () => {
  test(reveal("TFpRW1pLH1haUV5KH1pWUVpRH3h6axJtWk5KWkxLH0pRWx9RUE1SXlNWTFZaTUsfflFLSFBNS1pRH1ZRVFNKTFZJWh9WWwIP"), async () => {
    const first = mockFetch(() =>
      jsonResponse({
        [reveal("U1BYVlE=")]: "Alice",
        [reveal("WVZNTEtRXlJa")]: "Alice",
        [reveal("TVpYVkxLWk1aWw==")]: reveal("Dg=="),
        [reveal("Vls=")]: "123",
        [reveal("Xlha")]: "29",
        [reveal("TFpH")]: reveal("DQ=="),
        [reveal("SlFbWk1eWFo=")]: 0,
        [reveal("UFFTVlFa")]: 1,
        [reveal("UVBZXlRa")]: 1,
        [reveal("TFZRWFNa")]: reveal("Dw=="),
        [reveal("UVBLWkw=")]: 3,
        [reveal("U1BcXktWUFE=")]: "Berlin",
        [reveal("U15MS1NQWFZR")]: "2026-01-02 03:04:05",
        [reveal("T1dQS1BKTVM=")]: reveal("EBBPDBFMT1ZREVtaEE9XUEtQEF5dXBFVT1g="),
        [reveal("WUpTU09XUEtQ")]: reveal("V0tLT0wFEBBPDBFMT1ZREVtaEE9XUEtQEF5dXBJZSlNTEVVPWA=="),
        [reveal("XE1aXktaWw==")]: "2020-01-01",
        [reveal("XlZS")]: reveal("W15LVlFY"),
      }),
    );
    const result = await fetchUserInfo(
      userInfoBaseOptions({ nick: " Alice ", fetchImpl: first.fetchImpl }),
    );
    expect(first.calls).toHaveLength(1);
    expect(first.calls[0]!.url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQSkxaTVZRWVAAU1BYVlECflNWXFo="),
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
      photourl: reveal("V0tLT0wFEBBPDBFMT1ZREVtaEE9XUEtQEF5dXBFVT1g="),
      fullphoto: reveal("V0tLT0wFEBBPDBFMT1ZREVtaEE9XUEtQEF5dXBJZSlNTEVVPWA=="),
      created: "2020-01-01",
      aim: reveal("W15LVlFY"),
    });

    const second = mockFetch(() =>
      jsonResponse({ [reveal("U1BYVlE=")]: "Ghost", [reveal("Vls=")]: 0, [reveal("Xlha")]: "unbekannt", [reveal("T1dQS1BKTVM=")]: null }),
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

  test(reveal("eVpXU1pNWV5SVlNWWlEfSFpNW1pRH1BXUVofbVpLTUYfWFpSWlNbWksEH3JaU1tKUVhaUR9QV1FaH2xaXE1aS0w="), async () => {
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
      { response: () => new Response(reveal("A1dLUlMBUVBLH1VMUFEDEFdLUlMB"), { status: 200 }), code: "invalid-response" },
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

  test(reveal("a1ZSWlBKSx9KUVsfWkdLWk1RWkwffl1QTUsSbFZYUV5TH11NWlxXWlEfW1pRH21aTkpaTEsfXl0="), async () => {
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

describe(reveal("XUpWU1tyWkxMXlhadlFZUGpNUw=="), () => {
  test(reveal("XV5KSx9bVlofclpMTF5YWkwSfm92Emptcx9SVksfc15LVlESDhJvWk1cWlFLEnpRXFBbVlFYH0pRWx9sWk1JWk0Sb1BNSw=="), () => {
    const url = buildMessageInfoUrl(target, "ÊUser&Co", "pässwörd");
    expect(url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQUkxYVlFZUABTUFhWUQIafH5qTFpNGg0JfFAZT0gCTxp6C0xMSBp5CU1bGUxaTUlaTQIMDw8M"),
    );
    expect(url).not.toContain("%C3%8A");
    const custom = getTarget("spin-general", {
      webHost: "localhost:8080",
      serverPort: 4000,
    });
    expect(buildMessageInfoUrl(custom, "A/B", "x y")).toBe(
      reveal("V0tLT0wFEBBTUFxeU1dQTEsFBw8HDxBeT1YQUkxYVlFZUABTUFhWUQJ+Gg15fRlPSAJHGg0PRhlMWk1JWk0CCw8PDw=="),
    );
  });
});

describe(reveal("WVpLXFdyWkxMXlhadlFZUA=="), () => {
  test(reveal("TFpRW1pLH1haUV5KH1pWUVpRH3h6axJtWk5KWkxLH0pRWx9RUE1SXlNWTFZaTUsfW1ZaH35RS0hQTUs="), async () => {
    const success = mockFetch(() =>
      jsonResponse({
        [reveal("S1BLXlNSXlZTTA==")]: "12",
        [reveal("SlFNWl5bUl5WU0w=")]: 2,
        [reveal("S1BLXlNYXVpRS01WWkw=")]: reveal("CA=="),
        [reveal("SlFNWl5bWF1aUUtNVlpM")]: reveal("Dg=="),
        [reveal("SlFNWl5bVlJeWFpcUFJSWlFLTA==")]: 3,
        [reveal("SlFNWl5bXVNQWFxQUlJaUUtM")]: reveal("Cw=="),
        [reveal("S1BLXlNYVllLTA==")]: 5,
        [reveal("T1pRW1ZRWFhWWUtM")]: reveal("DQ=="),
        unbekannt: "ignoriert",
      }),
    );
    const result = await fetchMessageInfo(
      messagesBaseOptions({ user: " Tester ", fetchImpl: success.fetchImpl }),
    );
    expect(success.calls).toHaveLength(1);
    expect(success.calls[0]!.url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQUkxYVlFZUABTUFhWUQJrWkxLWk0ZT0gCWFpXWlZSGUxaTUlaTQIMDw8M"),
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
        [reveal("S1BLXlNSXlZTTA==")]: null,
        [reveal("SlFNWl5bUl5WU0w=")]: "keine-zahl",
        [reveal("SlFNWl5bWF1aUUtNVlpM")]: -5,
        [reveal("T1pRW1ZRWFhWWUtM")]: "2.9",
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

  test(reveal("eVpXU1pNWV5SVlNWWlEfSFpNW1pRH1BXUVofbVpLTUYfWFpSWlNbWksEH3JaU1tKUVhaUR9QV1FaH3xNWltaUUtWXlNM"), async () => {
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
      { response: () => new Response(reveal("A1dLUlMBUVBLH1VMUFEDEFdLUlMB"), { status: 200 }), code: "invalid-response" },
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

  test(reveal("a1ZSWlBKSx9KUVsfWkdLWk1RWkwffl1QTUsSbFZYUV5TH11NWlxXWlEfW1pRH21aTkpaTEsfXl0="), async () => {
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

describe(reveal("XUpWU1t5TVZaUVtMak1T"), () => {
  test(reveal("XV5KSx9bVlofeU1WWlFbTBJ+b3YSam1zH1JWSx9zXktWURIOEm9aTVxaUUsSelFcUFtWUVgfSlFbH2VWWlMSd1BMSw=="), () => {
    const url = buildFriendsUrl(target, "ÊUser&Co", "pässwörd");
    expect(url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQWU1WWlFbTABTUFhWUQIafH5qTFpNGg0JfFAZT0gCTxp6C0xMSBp5CU1b"),
    );
    expect(url).not.toContain("%C3%8A");
    expect(buildFriendsUrl(getTarget("spinchat"), "Alice", "pw")).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WUVxXXksRXFBSEF5PVhBZTVZaUVtMAFNQWFZRAn5TVlxaGU9IAk9I"),
    );
  });
});

describe(reveal("WVpLXFd5TVZaUVtM"), () => {
  test(reveal("TFpRW1pLH1haUV5KH1pWUVpRH3h6axJtWk5KWkxLH0pRWx9RUE1SXlNWTFZaTUsfW1ZaH35RS0hQTUs="), async () => {
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse([
        [reveal("CA=="), " Alice ", reveal("Dg=="), "brb", "1700000000", "u1", "u2"],
        [42, "Bob", 0, null, "keine-zahl", 5, true],
      ]),
    );
    const result = await fetchFriends(
      friendsBaseOptions({ user: " Tester ", fetchImpl }),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      reveal("V0tLT0wFEBBISEgRTE9WURFbWhBeT1YQWU1WWlFbTABTUFhWUQJrWkxLWk0ZT0gCWFpXWlZS"),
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

  test(reveal("eVpXU1pNWV5SVlNWWlETH2tWUlpQSksQfl1QTUsfSlFbH3laV1NaTVJaU1tKUVhaUR9QV1FaH3xNWltaUUtWXlNM"), async () => {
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
      { response: () => new Response(reveal("A1dLUlMBUVBLH1VMUFEDEFdLUlMB"), { status: 200 }), code: "invalid-response" },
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

describe(reveal("XU1QSExaTXNeSlFcV3xQUlJeUVs="), () => {
  const url = reveal("V0tLT0wFEBBISEgRTE9WURFbWhBNWlNeS1ZQUUwQXVNQXFQASkxaTQJ9GnwMGn0JXRlHAg4aDQ8N");

  test(reveal("XV5KSx9PU15LS1lQTVJMT1pFVllWTFxXWh9+SllNSllaH0pRWx9TWldRSx9KUVj8g1NLVlhaEEpRTFZcV1pNWh9qbXNMH15d"), () => {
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

describe(reveal("UE9aUXpHS1pNUV5TfU1QSExaTQ=="), () => {
  test(reveal("SFpWTEsfSlFY/INTS1ZYWh9qbXNMH0pRWx9ZTVpSW1ofb01QS1BUUFNTWh9JUE0fW1pSH2xLXk1LH15d"), async () => {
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

describe(reveal("XFBRUVpcS1ZQUW1aXkxQUXJaTExeWFo="), () => {
  test(reveal("XVZTW1pLH3laV1NaTR9NWk9N/JtMWlFLXktWSR9eSlkfU1BUXlNWTFZaTUtaH3JaU1tKUVhaUR9eXQ=="), () => {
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

describe(reveal("XFBRUVpcS1ZQUWxLXktKTG1aWQ=="), () => {
  test(reveal("XVZTW1pLH2xLXktKTB9KUVsfbVpcUFFRWlxLEmlaTUxKXFdMW15LWlEfXl0="), () => {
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

describe(reveal("WVBNUl5LfFBRUVpcS1ZQUWtWUlo="), () => {
  test(reveal("WVBNUl5LVlpNSx9pWk1dVlFbSlFYTFteSlpNH0pRWx94WkxeUktFWlZLH1taTB9eUVhaUlpTW1pLWlEfcUpLRVpNTA=="), () => {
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

describe(reveal("WVBNUl5Lc15Y"), () => {
  test(reveal("WVBNUl5LVlpNSx9yVlNTVkxaVEpRW1pRH0hWWh9oWlp8V15LH1ZRH2xaVEpRW1pR"), () => {
    expect(formatLag(201, false)).toBe("0.201");
    expect(formatLag(201.9, false)).toBe("0.201");
    expect(formatLag(1000, false)).toBe("1.000");
    expect(formatLag(500, true)).toBe("0.500");
    expect(formatLag(2600, true)).toBe(reveal("DA=="));
    expect(formatLag(-5, false)).toBe("0.000");
  });
});

describe(reveal("U1BYVlF6TU1QTW1aWQ=="), () => {
  test(reveal("XVZTW1pLH2xaTExWUFF6TU1QTUwfXl0fSlFbH1hWXUsfVFpWUVofWU1aUltaUR95WldTWk1bWkteVlNMH09NWlZM"), () => {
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

describe(reveal("T15NTFpsWk1JWk1zVlFa"), () => {
  test(reveal("eE1KUVtUUFJSXlFbUEwTH1ZYUVBNVlpNS1ofSlFbH0pRXVpUXlFRS1ofZVpWU1pR"), () => {
    expect(parse("")).toBeNull();
    expect(parse(reveal("BQ8cDg=="))).toEqual({ type: "server-info", mode: 0, version: 1 });
    expect(parse(reveal("BUccRg=="))).toEqual({ type: "server-info", mode: 0, version: 1 });
    expect(parse(reveal("Xg=="))).toEqual({ type: "connected" });
    expect(parse(reveal("Wn4="))).toEqual({ type: "disconnected", code: reveal("fg==") });
    expect(parse(reveal("XV4="))).toEqual({ type: "auth", ok: true });
    expect(parse(reveal("XUc="))).toEqual({ type: "auth", ok: false });
    expect(parse(reveal("HgwI"))).toEqual({ type: "server-rights", rights: 37, rightsText: "37" });
    expect(parse(reveal("Hg=="))).toEqual({ type: "server-rights", rights: 0, rightsText: "" });
    expect(parse(reveal("Hh8MNQg2D0c="))).toEqual({
      type: "server-rights",
      rights: 3,
      rightsText: "370",
    });
    expect(parse(reveal("TAsN"))).toEqual({ type: "server-user-count", count: 42 });
    expect(parse(reveal("TA=="))).toEqual({ type: "server-user-count", count: null });
    expect(parse(reveal("HFNQTEs="))).toEqual({ type: "connection-lost" });
    expect(parse(reveal("HFpNTVBN"))).toEqual({ type: "connection-error" });
    for (const line of [reveal("XEc="), reveal("SUc="), reveal("dU8="), reveal("TQ4="), reveal("G0c="), reveal("Tg4="), reveal("E0c=")]) {
      expect(parse(line)).toBeNull();
    }
    expect(parse(reveal("ZVlQUBxdXk0="))).toEqual({ type: "unknown", raw: reveal("ZVlQUBxdXk0=") });
  });

  test(reveal("bV5KUlFeXFdNVlxXS1pRH1ZRVFNKTFZJWh9sS1pKWk1KUVgTH3x6bGoSBx9KUVsffVZLEgsSbFpSXlFLVlQ="), () => {
    expect(parse(reveal("WFNQXV1GHH5TVlxaHAwcXhx3WlNTUA=="))).toEqual({
      type: "room-message",
      room: "lobby",
      nick: "Alice",
      rights: 3,
      kind: "say",
      rawKind: reveal("Xg=="),
      text: "Hello",
      control: undefined,
    });
    expect(parse(reveal("WFNQXV1GHH5TVlxaHAwcXBxIXklaTA=="))).toMatchObject({ kind: "emote", text: "waves" });
    expect(parse(reveal("WFNQXV1GHH5TVlxaHAwcWhxaXFdQ"))).toMatchObject({ kind: "echo", text: "echo" });
    expect(parse(reveal("WFNQXV1GHH5TVlxaHAwcWRxPTVZJXktaH1pcV1A="))).toMatchObject({
      kind: "dialog-echo",
      text: "private echo",
    });
    expect(parse(reveal("WFNQXV1GHH5TVlxaHAwcRUVFHFBLV1pN"))).toMatchObject({ kind: "other", text: "other" });
    expect(parse(reveal("WFNQXV1GHH5TVlxaHAwcXhxeHF0cXA=="))).toMatchObject({ text: reveal("XhxdHFw=") });
    expect(parse((reveal("WFNQXV1GHH5TVlxaHAwcXhx3XlNTUB8=") + String(SMILE) + reveal("Hg==")), 0)).toMatchObject({ text: "Hallo 😊!" });
    const wire = toWireText("Grüße");
    expect(parse((reveal("WFNQXV1GHH5TVlxaHAwcXhw=") + String(wire)), 0)).toMatchObject({ text: "Grüße" });
    expect(parse((reveal("WFNQXV1GHH5TVlxaHAwcXhw=") + String(wire)), 4)).toMatchObject({ text: wire });
    expect(
      parse((reveal("WFNQXV1GHHBPHA4IHA8cSF5NURx9UF0c") + String(toWireText("Halt dich zurück")))),
    ).toMatchObject({
      kind: "control",
      control: { command: reveal("SF5NUQ=="), args: ["Bob", "Halt dich zurück"] },
    });
    expect(parse(reveal("WFNQXV1GHHBPHA4IHA8cT1ZRWA=="))).toMatchObject({
      control: { command: reveal("T1ZRWA=="), args: [] },
    });
  });

  test(reveal("e1ZeU1BYUV5cV01WXFdLWlEfUlZLH3taWV5KU0tMEx98emxqEgcfSlFbH31WSx8L"), () => {
    expect(parse(reveal("V35TVlxaHA8cDBxeHHdW"))).toEqual({
      type: "dialog-message",
      nick: "Alice",
      flags: 0,
      rights: 3,
      kind: "say",
      rawKind: reveal("Xg=="),
      text: "Hi",
    });
    expect(parse(reveal("V35TVlxaHA4cDxxcHEhWUVRL"))).toMatchObject({
      flags: 1,
      kind: "emote",
      text: "winkt",
    });
    expect(parse(reveal("V35TVlxaHA8cXhx3Vg=="))).toMatchObject({
      nick: "Alice",
      rights: 0,
      kind: "say",
      text: "Hi",
    });
    expect(parse(reveal("V35TVlxaHA8="))).toBeNull();
    expect(parse((reveal("V35TVlxaHA8cDBxeHHdeU1NQHw==") + String(SMILE) + reveal("Hg==")), 0)).toMatchObject({ text: "Hallo 😊!" });
    const wire = toWireText("Grüße");
    expect(parse((reveal("V35TVlxaHA8cDBxeHA==") + String(wire)), 0)).toMatchObject({ text: "Grüße" });
    expect(parse((reveal("V35TVlxaHA8cDBxeHA==") + String(wire)), 4)).toMatchObject({ text: wire });
  });

  test(reveal("e1ZeU1BYEmxLWkpaTVFeXFdNVlxXS1pRH0haTVtaUR9WUUtaTVEfWFpPXk1MSx9KUVsfW1pUUFtWWk1L"), () => {
    expect(parse(reveal("V35TVlxaHA8cDxwPHFRaRk9NWkxMHA4="))).toMatchObject({
      type: "dialog-message",
      kind: "control",
      internal: { command: reveal("VFpGT01aTEw="), typing: 1 },
    });
    expect(parse(reveal("V35TVlxaHA8cDxwPHE9WUVgODQwLCg=="))).toMatchObject({
      internal: { command: reveal("T1ZRWA=="), pingSuffix: "12345" },
    });
    expect(parse((reveal("V35TVlxaHA8cDxwPHF5IXkYc") + String(toWireText("kurz weg"))), 0)).toMatchObject({
      internal: { command: reveal("XkheRg=="), awayText: "kurz weg" },
    });
    expect(
      parse((reveal("V35TVlxaHA4JHA4JHA8cSF5NURxTUF1dRhw=") + String(toWireText("Bitte fair"))), 0),
    ).toMatchObject({
      rights: 16,
      internal: { command: reveal("SF5NUQ=="), room: "lobby", warnText: "Bitte fair" },
    });
    expect(parse(reveal("V35TVlxaHA8cDxwPHFZNWFpRW0heTA=="))).toMatchObject({
      internal: { command: "irgendwas", raw: "irgendwas" },
    });
  });

  test(reveal("bV5KUlpNWlZYUVZMTFoFH31aVktNVktLEx9pWk1TXkxMWlEfSlFbH31aUUpLRVpNU1ZMS1o="), () => {
    expect(parse(reveal("FFNQXV1GHF4cflNWXFocEhwMHFkcDhENEQwRCw=="))).toEqual({
      type: "room-join",
      room: "lobby",
      joinType: reveal("Xg=="),
      nick: "Alice",
      rights: 3,
      flags: reveal("WQ=="),
      ip: "1.2.3.4",
    });
    expect(parse(reveal("FFNQXV1GHH0cfVBdHHBPHA4cWRwOEQ0RDBELHHhNSlFb"))).toEqual({
      type: "room-leave",
      room: "lobby",
      leaveType: reveal("fQ=="),
      nick: "Bob",
      by: "Op",
      rights: 1,
      flags: reveal("WQ=="),
      ip: "1.2.3.4",
      rest: "Grund",
    });
    expect(parse(reveal("VVNQXV1GHH5TVlxaBQwFUgVZBU8cfVBLBQ4FUgVZBU8cfVBdBQ4IBVgFXgVPHA=="))).toEqual({
      type: "room-users",
      room: "lobby",
      users: [
        { nick: "Alice", rights: 3, status: reveal("UgVZBU8=") },
        { nick: "Bob", rights: 17, status: reveal("WAVeBU8=") },
      ],
    });
    expect(parse(reveal("VVNQXV1GHHxeTVBTBQ4="))).toEqual({
      type: "room-users",
      room: "lobby",
      users: [{ nick: "Carol", rights: 1, status: reveal("BQU=") }],
    });
  });

  test(reveal("bV5KUlZRWVATH21eSlJSUFtKTB9KUVsfbV5KUk1aXFdLWg=="), () => {
    expect(
      parse(reveal("T1NQXV1GHHNQXV1GGg0Pe3ocDxxoVlNTVFBSUlpRH1dWWk0cV0tLT0wFEBBaR15ST1NaEVxQUhwODQ==")),
    ).toEqual({
      type: "room-info",
      room: "lobby",
      visibleName: "Lobby DE",
      topic: "Willkommen hier",
      homepage: "https://example.com",
      forumBoard: "12",
    });
    expect(parse(reveal("T1NQXV1GHBwPHF5dHF5dXBwP"))).toEqual({
      type: "room-info",
      room: "lobby",
      visibleName: "lobby",
      topic: null,
      homepage: null,
      forumBoard: null,
    });
    expect(parse(reveal("UVNQXV1GHA4cfVBdHGxPXlIceklaHA=="))).toEqual({
      type: "room-mode",
      room: "lobby",
      mode: reveal("Dg=="),
      fields: ["Bob", "Spam", "Eve", ""],
    });
    expect(parse(reveal("Q1NQXV1GHF4cfVBdHH5TVlxaHFpHS01e"))).toEqual({
      type: "room-rights",
      room: "lobby",
      action: reveal("Xg=="),
      nick: "Bob",
      by: "Alice",
    });
  });

  test(reveal("e1ZeU1BYWhMfbEteS0pMXFBbWkwTH31aUV5cV01WXFdLVlhKUVhaUR9KUVsfcFlZU1ZRWhJyWlNbSlFYWlE="), () => {
    expect(parse(reveal("ShxaHH5TVlxaHH1QXRw="))).toEqual({
      type: "dialog-list",
      nicks: ["Alice", "Bob"],
    });
    expect(parse(reveal("ShwPHH5TVlxaHAw="))).toEqual({
      type: "dialog-blocked",
      nick: "Alice",
      reason: reveal("DA=="),
    });
    expect(parse(reveal("ShxZHH5TVlxa"))).toEqual({ type: "dialog-closed", nick: "Alice" });
    expect(parse(reveal("ShxHHH5TVlxa"))).toBeNull();
    expect(parse(reveal("An5TVlxaHFYcVEpNRR9IWlg="))).toEqual({
      type: "dialog-state",
      nick: "Alice",
      state: reveal("Vg=="),
      text: "kurz weg",
    });
    expect(parse(reveal("AlgcflNWXFo="))).toEqual({ type: "friend-online", nick: "Alice" });
    expect(parse(reveal("AlccflNWXFo="))).toEqual({ type: "friend-offline", nick: "Alice" });
    expect(parse(reveal("AlYcflNWXFocVEpNRR9IWlg="))).toEqual({
      type: "friend-away",
      nick: "Alice",
      awayMessage: "kurz weg",
    });
    expect(parse(reveal("AlYcflNWXFocXhxd"))).toEqual({
      type: "friend-away",
      nick: "Alice",
      awayMessage: reveal("Xhxd"),
    });
    expect(parse(reveal("AlUcflNWXFo="))).toEqual({ type: "friend-back", nick: "Alice" });
    expect(parse(reveal("eg8cflNWXFocUVBMT15S"))).toEqual({
      type: "dialog-status",
      nick: "Alice",
      code: reveal("UVBMT15S"),
    });
    expect(parse(reveal("eg4cU1BdXUYcUVBMT15S"))).toEqual({
      type: "room-status",
      room: "lobby",
      code: reveal("UVBMT15S"),
    });
    expect(parse(reveal("egYcRxxG"))).toBeNull();
    expect(parse(reveal("R35TVlxa"))).toEqual({ type: "user-offline", nick: "Alice" });
    expect(parse(reveal("AVwcXhxdHFw="))).toEqual({
      type: "notification",
      notifType: reveal("XA=="),
      fields: [reveal("Xg=="), reveal("XRxc")],
      raw: reveal("XBxeHF0cXA=="),
    });
    expect(parse(reveal("AV4="))).toEqual({
      type: "notification",
      notifType: reveal("Xg=="),
      fields: [],
      raw: reveal("Xg=="),
    });
  });
});

describe(reveal("eVNeWEwfSlFbH3xTVlpRSxJ0UFJSXlFbUEw="), () => {
  test(reveal("bVpcV0taEh9KUVsfbEteS0pMWVNeWEw="), () => {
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
    expect(statusHasFlag(reveal("UgVZBU8="), reveal("Ug=="))).toBe(true);
    expect(statusHasFlag(reveal("UgVZBU8="), reveal("Xg=="))).toBe(false);
    expect(statusHasFlag("", reveal("Xg=="))).toBe(false);
  });

  test(reveal("XUpWU1tzUFhWUW9eXFRaSw=="), () => {
    const clientName = `${packageJson.name} ${packageJson.version} ${packageJson.author}`;
    expect(CLIENT_NAME).toBe(clientName);
    expect(
      buildLoginPacket({ user: "Tester", session: "sess-1", dialogNicks: ["Alice", "Bob"] }),
    ).toBe((reveal("RAs1fg==") + String(clientName) + reveal("H15VXkc1XmtaTEtaTRxMWkxMEg41ShxaHH5TVlxaHH1QXQ==")));
    expect(buildLoginPacket({ user: reveal("ag=="), session: reveal("bA==") })).toBe(
      (reveal("RAs1fg==") + String(clientName) + reveal("H15VXkc1XmocbDVKHFoc")),
    );
  });

  test(reveal("bV5KUhITH35dSFpMWlFXWlZLTBIfSlFbH3RaWk9eU1ZJWhJ0UFJSXlFbUEw="), () => {
    expect(joinRoomCommand("lobby")).toBe(reveal("XFNQXV1G"));
    expect(leaveRoomCommand("lobby")).toBe(reveal("W1NQXV1G"));
    expect(userListCommand("lobby")).toBe(reveal("VVNQXV1G"));
    expect(roomSayCommand("lobby", "Grüße", 0)).toBe((reveal("WFNQXV1GHF4c") + String(toWireText("Grüße"))));
    expect(roomSayCommand("lobby", "Hi 😊", 0)).toBe((reveal("WFNQXV1GHF4cd1Yf") + String(SMILE)));
    expect(roomEmoteCommand("lobby", "winkt", 4)).toBe(reveal("WFNQXV1GHFwcSFZRVEs="));
    expect(roomWarnCommand("lobby", "Bob", "Halt", 0)).toBe(reveal("WFNQXV1GHA8cSF5NURx9UF0cd15TSw=="));
    expect(roomModerationCommand("lobby", reveal("fA=="), "Bob")).toBe(reveal("Q1NQXV1GHHwcfVBdHA=="));
    expect(serverKickBanCommand("Bob")).toBe(reveal("DV4cfVBd"));
    expect(serverMuteCommand("Bob")).toBe(reveal("en1QXQ=="));
    expect(roomModeCommand("lobby", reveal("Dg=="))).toBe(reveal("S1NQXV1GHA4c"));
    expect(awayCommand("Bin weg", 0)).toBe(reveal("aA4cfhx9VlEfSFpY"));
    expect(awayCommand("Grüße", 0)).toBe((reveal("aA4cfhw=") + String(toWireText("Grüße"))));
    expect(backCommand()).toBe(reveal("aA0cfhw="));
    expect(keepaliveCommand()).toBe(reveal("dU8="));
    expect(dropCommand()).toBe(reveal("Wg=="));
  });

  test(reveal("e1ZeU1BYVFBSUl5RW1BMH1pRVFBbVlpNWlEfa1pHSx9eU0wffHpsahIH"), () => {
    expect(openDialogCommand("Alice")).toBe(reveal("ShxeHH5TVlxa"));
    expect(closeDialogCommand("Alice")).toBe(reveal("ShxdHH5TVlxa"));
    expect(sendDialogListCommand(["Alice", "Bob"])).toBe(reveal("ShxaHH5TVlxaHH1QXQ=="));
    expect(dialogCheckCommand("Alice")).toBe(reveal("V35TVlxaHA8cDxxcV1pcVA=="));
    expect(serverUserCountCommand()).toBe(reveal("TA=="));
    expect(sayPrivateCommand("Alice", reveal("eE38g/ygWh8cDg=="))).toBe(reveal("V35TVlxaHA8cXhx4TfyD/KBaHxwO"));
    expect(dialogSayCommand("Alice", "Grüße", 0)).toBe(
      (reveal("V35TVlxaHA4cXhw=") + String(toWireText("Grüße"))),
    );
    expect(dialogSayCommand("Alice", "Hi 😊", 0)).toBe((reveal("V35TVlxaHA4cXhx3Vh8=") + String(SMILE)));
    expect(dialogEmoteCommand("Alice", "winkt", 0)).toBe(reveal("V35TVlxaHA4cXBxIVlFUSw=="));
    expect(dialogNoticeCommand("Alice", "Hinweis", 0)).toBe(reveal("V35TVlxaHA0cXhx3VlFIWlZM"));
    expect(dialogTypingCommand("Alice", true)).toBe(reveal("V35TVlxaHA0cDxxUWkZPTVpMTBwO"));
    expect(dialogPongCommand("Alice", "123")).toBe(reveal("V35TVlxaHA0cDxxPUFFYDg0M"));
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
    return this.requests.filter((request) => request.url.endsWith(reveal("EFxQUVE=")));
  }

  inRequests(): RecordedRequest[] {
    return this.requests.filter((request) => request.url.endsWith(reveal("EFZR")));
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

    const isConn = url.endsWith(reveal("EFxQUVE="));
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
  const loginPacket = options.loginPacket ?? reveal("c3B4dnE=");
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
  if (!request) throw new Error((reveal("EFxQUVESbVpOSlpMSx8=") + String(index) + reveal("H1laV1NL")));
  return request;
}

function inAt(h: TransportHarness, index: number): RecordedRequest {
  const request = h.server.inRequests()[index];
  if (!request) throw new Error((reveal("EFZREm1aTkpaTEsf") + String(index) + reveal("H1laV1NL")));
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
    sid: params.get(reveal("TFZb")),
    msg: params.get(reveal("UkxY")),
    snd: params.get(reveal("TFFb")),
    ack: params.get(reveal("XlxU")),
    ajax: params.get(reveal("XlVeRw==")),
  };
}

describe(reveal("fFdeS2tNXlFMT1BNSw=="), () => {
  test(reveal("/IlZWVFaSx8QXFBRUR9KUVsfTFpRW1pLH1FeXFcfW1pNH31aWE38g/ygSlFYH1teTB9zUFhWURJvXlRaSx9eUR8QVlE="), async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      expect(h.states[0]).toMatchObject({ name: "connecting", reason: "start", attempt: 0 });

      await waitFor(() => h.server.streams.length === 1, reveal("EFxQUVESbEtNWl5S"));
      await waitFor(() => h.states.some((s) => s.name === "streaming"), "streaming");

      const conn = connAt(h, 0);
      expect(conn.url).toBe(reveal("V0tLT0wFEBBXXBFMT1ZREVtaEFxQUVE="));
      expect(conn.method).toBe("POST");
      expect(conn.body).toMatch(new RegExp(reveal("YV5VXkcCDhlMVlsCS1pMSxJMWkxMVlBREn59fA8ODQwLCgkIBwYZVlhRAmNbFBs="), ""));

      h.transport.send("early");
      await delay(10);
      expect(h.server.inRequests()).toHaveLength(0);

      streamAt(h, 0).push(reveal("BQ8cDjU="));
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");
      expect(h.events).toContainEqual({ type: "server-info", mode: 0, version: 1 });

      const login = inAt(h, 0);
      expect(login.url).toBe(reveal("V0tLT0wFEBBXXBFMT1ZREVtaEFZR"));
      expect(login.method).toBe("POST");
      const parsed = parseInBody(login);
      expect(parsed.sid).toBe(TEST_SESSION.session);
      expect(parsed.msg).toBe(reveal("c3B4dnE1"));
      expect(parsed.snd).toBe(reveal("Dw=="));
      expect(parsed.ack).toBeNull();
      expect(parsed.ajax).toBe(reveal("Dg=="));
    } finally {
      h.transport.close();
    }
  });

  test(reveal("UlZMTEsfW1ZaH3NeS1pRRR9JUFIfbFpRW1pRH11WTB9FSk0faxxcHBJ9WkxL/JtLVlhKUVg="), async () => {
    let now = 1000;
    const h = createTransportHarness({ now: () => now });
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, reveal("EFxQUVESbEtNWl5S"));
      const stream = streamAt(h, 0);
      stream.push(reveal("BQ8cDjU="));
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");
      expect(h.latencyStarts).toEqual([1000]);

      now = 1202;
      stream.push(reveal("axxcHA81"));
      await waitFor(() => h.latencies.length === 1, "Login-Latenz");
      expect(h.latencies).toEqual([202]);

      now = 2000;
      h.transport.send("line");
      await waitFor(() => h.server.inRequests().length === 2, "Nachricht");
      expect(h.latencyStarts).toEqual([1000, 2000]);
      now = 2300;
      stream.push(reveal("axxcHA41"));
      await waitFor(() => h.latencies.length === 2, "Nachrichten-Latenz");
      expect(h.latencies).toEqual([202, 300]);
    } finally {
      h.transport.close();
    }
  });

  test(reveal("eVNKTExUUFFLTVBTU1oFH1FKTR9aVlEfSlFdWkxL/JtLVlhLWkwfb15UWksTH2VaVlNaUR9IWk1bWlEfWFpd/INRW1pTSw=="), async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);
      stream.push(reveal("BQ8cDjU="));
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");

      h.transport.send("line1");
      h.transport.send("line2");
      await delay(15);
      expect(h.server.inRequests()).toHaveLength(1);

      stream.push(reveal("axxcHA81"));
      await waitFor(() => h.server.inRequests().length === 2, "gebündeltes Paket");
      const second = parseInBody(inAt(h, 1));
      expect(second.msg).toBe("line1\nline2\n");
      expect(second.snd).toBe(reveal("Dg=="));

      h.transport.send("line3");
      await delay(15);
      expect(h.server.inRequests()).toHaveLength(2);
      stream.push(reveal("axxcHA81"));
      await delay(15);
      expect(h.server.inRequests()).toHaveLength(2);

      stream.push(reveal("axxcHA41"));
      await waitFor(() => h.server.inRequests().length === 3, "line3");
      const third = parseInBody(inAt(h, 2));
      expect(third.msg).toBe("line3\n");
      expect(third.snd).toBe(reveal("DQ=="));
    } finally {
      h.transport.close();
    }
  });

  test(reveal("XFNQTFoXFh9dWlpRW1pLH1pRW1j8g1NLVlgTH11NVlxXSx9sS01aXlJMH15dH0pRWx9WWFFQTVZaTUsfSFpWS1pNWh9sWlFbSlFYWlE="), async () => {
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

  test(reveal("W01QTxcWH0xaUVtaSx9aEx9IXk1LWksfXkpZH1oSflFLSFBNSx9KUVsfbEtNWl5SEnpRW1ofSlFbH0laTV1WUVtaSx9RVlxXSx9RWko="), async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);
      stream.push(reveal("BQ8cDjU="));
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");

      let dropped = false;
      const dropPromise = h.transport.drop().then(() => {
        dropped = true;
      });
      await waitFor(() => h.server.inRequests().length === 2, "Drop-Paket");
      const body = parseInBody(inAt(h, 1));
      expect(body.msg).toBe(reveal("WjU="));
      expect(body.snd).toBe(reveal("Dg=="));

      stream.push(reveal("WjU="));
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

  test(reveal("W01QTxcWH11aWlFbWksfUV5cVx9rVlJaUEpLH15KXFcfUFdRWh9sWk1JWk1eUUtIUE1L"), async () => {
    const h = createTransportHarness({ timing: { dropTimeoutMs: 10 } });
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);
      stream.push(reveal("BQ8cDjU="));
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

  test(reveal("bEtNWl5SEmlaTV5NXVpWS0pRWB9PSllZWk1LH2VaVlNaURMfW1pUUFtWWk1LHxpnZx9KUVsfVlhRUE1WWk1LH2scEmxLWkpaTUVaVlNaUQ=="), async () => {
    const h = createTransportHarness();
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream");
      const stream = streamAt(h, 0);

      stream.push(reveal("BQ8cDjVrHEccSlFdWlReUVFLNVhTUA=="));
      stream.push(reveal("XV1GGg0MflNWXFoaDQwMGg0MXhoNDHdWGg0PS1daTVoyNTVYWVBQ"));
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

      stream.push(reveal("HH1QXRwOHFwcGnwMGn18MjU="));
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

  test(reveal("bEtNWl5SEnpRW1ofU/yJTEsfXlxUEm1aXFBRUVpcSx9eSkwEH31aWE38g/ygSlFYH0xaS0VLH2X8m1dTWk0fRUpN/INcVA=="), async () => {
    const h = createTransportHarness({
      timing: { reconnectBaseDelayMs: 5, reconnectMaxDelayMs: 5 },
    });
    try {
      h.transport.start();
      await waitFor(() => h.server.streams.length === 1, "Stream 1");
      const first = streamAt(h, 0);
      first.push(reveal("BQ8cDjU="));
      await waitFor(() => h.server.inRequests().length === 1, "Login-Paket");
      first.push(reveal("axxMHAw1axxcHA81XjU="));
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
      expect(params.get(reveal("TVpcUFFRWlxL"))).toBe(reveal("Rg=="));
      expect(params.get(reveal("XlxU"))).toBe(reveal("DA=="));

      streamAt(h, 1).push(reveal("BQ8cDjU="));
      await waitFor(() => h.server.inRequests().length === 2, "Login-Paket 2");
      const login = parseInBody(inAt(h, 1));
      expect(login.msg).toBe(reveal("c3B4dnE1"));
      expect(login.snd).toBe(reveal("Dw=="));
      expect(login.ack).toBeNull();
    } finally {
      h.transport.close();
    }
  });

  test(reveal("d2trbxJ5WldTWk0fXkpZHxBcUFFRH0xWUVsfWV5LXlMEH21aXFBRUVpcSxJ6TUxcV/yJT1lKUVgfXVpaUVtaSx9QV1FaH3pRW1NQTExcV1NaVlla"), async () => {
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

  test(reveal("SlFdWkxL/JtLVlhLWkwfb15UWksfSFZNWx9dVkwfUl5HbVpMWlFbTB9YWkxaUVtaSxMfW15RXlxXH0xaUVsSSlFcUFFZVk1SWls="), async () => {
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
      streamAt(h, 0).push(reveal("BQ8cDjU="));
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

  test(reveal("V/ybUVhaUVtaHxBcUFFREhBWURJtWk5KWkxLTB9TXkpZWlEfVlEfbVpOSlpMSxJrVlJaUEpLTAQfaxxdHBJtWlxQUVFaXEtMH0xWUVsfXVpYTVpRRUs="), async () => {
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
      streamAt(send, 0).push(reveal("BQ8cDjU="));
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
      streamAt(soft, 0).push(reveal("axxdHDU="));
      await waitFor(() => soft.server.streams.length === 2, "Stream 2");
      streamAt(soft, 1).push(reveal("axxdHDU="));
      await waitFor(() => soft.server.streams.length === 3, "Stream 3");
      streamAt(soft, 2).push(reveal("axxdHDU="));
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

  test(reveal("fFBRUVpcSxIfSlFbH2xLTVpeUhJ2W1NaEmtWUlpQSksfU/yJTFpRH21aXFBRUVpcSx9eSkw="), async () => {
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
      streamAt(idle, 0).push(reveal("BQ8cDjU="));
      await waitFor(
        () => idle.states.some((state) => state.name === "reconnecting" && state.reason === "idle-timeout"),
        "idle-timeout",
      );
    } finally {
      idle.transport.close();
    }
  });
});

