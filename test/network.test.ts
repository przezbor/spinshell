import { reveal } from "../src/spinchat/obfuscation";
import { describe, expect, test } from "bun:test";
import packageJson from "../package.json";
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
  encodeLatin1Percent,
  fromWireText,
  toWireText,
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
  SessionError,
  buildBrowserLoginUrl,
  buildLoginUrl,
  invalidateSession,
  login,
  type LoginOptions,
  type LogoutOptions,
  type SessionErrorCode,
} from "../src/spinchat/session";
import { getTarget } from "../src/spinchat/targets";
import {
  SpinPointsError,
  fetchSpinPoints,
} from "../src/spinchat/spinpoints";
import { TEST_SESSION, testTarget } from "./helpers";

const target = getTarget("spin-general");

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
    expect(success.calls[0]!.init?.headers).toMatchObject({
      Accept: "text/html",
      Cookie: "session1=sess-SECRET-XYZ; session2=sess-SECRET-XYZ",
    });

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

      streamAt(h, 1).push(reveal("axxMHAo1axxcHA41"));
      streamAt(h, 1).close();
      await waitFor(() => h.server.streams.length === 3, "Stream 3");
      const secondParams = new URLSearchParams(connAt(h, 2).body);
      expect(secondParams.get(reveal("TVpcUFFRWlxL"))).toBe(reveal("Rg=="));
      expect(secondParams.get(reveal("XlxU"))).toBe(reveal("Cg=="));

      streamAt(h, 2).push(reveal("BQ8cDjU="));
      await waitFor(() => h.server.inRequests().length === 3, "Login-Paket 3");
      const secondLogin = parseInBody(inAt(h, 2));
      expect(secondLogin.msg).toBe(reveal("c3B4dnE1"));
      expect(secondLogin.snd).toBe(reveal("Dw=="));
      expect(secondLogin.ack).toBeNull();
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
});

