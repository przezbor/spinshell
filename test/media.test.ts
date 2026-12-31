
import { afterEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  createEmbedArtworkCache,
  createEmbedPreviewCache,
} from "../src/app/embedPreviews";
import {
  createFileSpotifyTokenStore,
  parseSpotifyTokens,
  parseSpotifyTokensJson,
  serializeSpotifyTokens,
} from "../src/app/spotifyTokens";
import {
  EmbedPreviewError,
  embedLinkKey,
  extractEmbedLink,
  fetchEmbedPreview,
  parseEmbedUrl,
  parseSpotifyEmbedLink,
  parseYouTubeEmbedLink,
  type EmbedLink,
  type EmbedPreviewErrorCode,
  type YouTubeEmbedLink,
  type YouTubePreview,
} from "../src/spinchat/embeds";
import {
  DEFAULT_SPOTIFY_BROKER_URL,
  SPOTIFY_CURRENTLY_PLAYING_ENDPOINT,
  SPOTIFY_SCOPE,
  SPOTIFY_TOKEN_ENDPOINT,
  SpotifyNowPlayingError,
  buildSpotifyAuthorizeUrl,
  codeChallengeS256,
  createMemorySpotifyTokenStore,
  createSpotifyNowPlayingService,
  generateCodeVerifier,
  generateState,
  normalizeSpotifyBrokerUrl,
  resolveSpotifyBrokerUrl,
  type SpotifyAuthorizeContext,
  type SpotifyNowPlayingErrorCode,
} from "../src/spotify/nowPlaying";
import { readImageDimensions } from "../src/terminal/itermImage";



interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

function mockFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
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
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

async function expectEmbedError(
  promise: Promise<unknown>,
  code: EmbedPreviewErrorCode,
  httpStatus?: number,
): Promise<EmbedPreviewError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(EmbedPreviewError);
    const embedError = error as EmbedPreviewError;
    expect(embedError.code).toBe(code);
    expect(embedError.httpStatus).toBe(httpStatus);
    return embedError;
  }
  throw new Error(`expected EmbedPreviewError(${code})`);
}

function youtubeLink(videoId = "dQw4w9WgXcQ"): YouTubeEmbedLink {
  const link = parseYouTubeEmbedLink(`https://www.youtube.com/watch?v=${videoId}`);
  if (!link) throw new Error("YouTube-Testlink ungültig");
  return link;
}

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

describe("Link-Erkennung und Host-Schutz", () => {
  test("YouTube: erkennt gängige Formate und liefert die kanonische URL", () => {
    const id = "dQw4w9WgXcQ";
    for (const input of [
      `https://www.youtube.com/watch?v=${id}&t=42s&list=PL123`,
      `https://youtu.be/${id}?t=42`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/embed/${id}`,
      `https://www.youtube.com/v/${id}`,
      `youtu.be/${id}`,
      `https://WWW.YOUTUBE.COM/watch?v=${id}`,
    ]) {
      expect(parseYouTubeEmbedLink(input), input).toEqual({
        provider: "youtube",
        videoId: id,
        url: `https://www.youtube.com/watch?v=${id}`,
        embedUrl: `https://www.youtube.com/embed/${id}`,
      });
    }
  });

  test("YouTube: lehnt ungültige IDs, Pfade, fremde Hosts und Protokolle ab", () => {
    const id = "dQw4w9WgXcQ";
    for (const input of [
      "",
      `https://www.youtube.com/watch?v=${id}x`,
      `https://youtu.be/${id}/extra`,
      `https://www.youtube.com/channel/${id}`,
      `https://youtube.com.evil.example/watch?v=${id}`,
      `https://notyoutube.com/watch?v=${id}`,
      `https://youtube.com@evil.example/watch?v=${id}`,
      `ftp://www.youtube.com/watch?v=${id}`,
      `javascript:alert(1)//youtube.com/watch?v=${id}`,
      `file://youtube.com/watch?v=${id}`,
      "https://youtu.be/abcdefghij!",
    ]) {
      expect(parseYouTubeEmbedLink(input), input).toBeNull();
    }
  });

  test("Spotify: erkennt Typen/kanonische URLs und lehnt fremde Hosts ab", () => {
    for (const type of ["track", "album", "playlist", "artist"] as const) {
      for (const input of [
        `https://open.spotify.com/${type}/AbC123`,
        `open.spotify.com/${type}/AbC123`,
        `https://open.spotify.com/intl-de/${type}/AbC123?si=xyz`,
        `https://OPEN.SPOTIFY.COM/${type}/AbC123`,
      ]) {
        expect(parseSpotifyEmbedLink(input), input).toEqual({
          provider: "spotify",
          type,
          id: "AbC123",
          url: `https://open.spotify.com/${type}/AbC123`,
          embedUrl: `https://open.spotify.com/embed/${type}/AbC123`,
        });
      }
    }

    for (const input of [
      "https://open.spotify.com/show/abc123",
      "https://open.spotify.com/track/abc-def",
      "https://open.spotify.com.evil.example/track/abc123",
      "https://open.spotify.com@evil.example/track/abc123",
      "spotify:track:abc123",
      "ftp://open.spotify.com/track/abc123",
    ]) {
      expect(parseSpotifyEmbedLink(input), input).toBeNull();
    }

    const yt = parseEmbedUrl("https://youtu.be/dQw4w9WgXcQ");
    const sp = parseEmbedUrl("https://open.spotify.com/intl-en/track/abc123");
    expect(yt?.provider).toBe("youtube");
    expect(sp?.provider).toBe("spotify");
    expect(parseEmbedUrl("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(embedLinkKey(yt!)).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(embedLinkKey(sp!)).toBe("https://open.spotify.com/track/abc123");
  });

  test("extractEmbedLink findet Links im Text und ignoriert Fremd-/Schachtel-Hosts", () => {
    const id = "dQw4w9WgXcQ";
    expect(
      extractEmbedLink(`Schau mal: (https://youtu.be/${id}). Das ist gut!`),
    ).toMatchObject({
      provider: "youtube",
      videoId: id,
      url: `https://www.youtube.com/watch?v=${id}`,
    });
    expect(
      extractEmbedLink("(open.spotify.com/intl-de/track/abc123?si=xyz)"),
    ).toMatchObject({
      provider: "spotify",
      type: "track",
      id: "abc123",
      url: "https://open.spotify.com/track/abc123",
    });
    expect(
      extractEmbedLink(
        `https://example.com/youtu.be/${id} ` +
          `https://evil.youtube.com/watch?v=${id} ` +
          `https://open.spotify.com/album/abc123`,
      ),
    ).toMatchObject({ provider: "spotify", type: "album", id: "abc123" });
    for (const text of [
      `https://evil.example/?u=https://youtu.be/${id}`,
      `foo@youtu.be/${id}`,
      "mailto:test@youtube.com",
    ]) {
      expect(extractEmbedLink(text), text).toBeNull();
    }
  });
});

describe("fetchEmbedPreview – Erfolgsfälle", () => {
  test("YouTube: lädt oEmbed einmalig und normalisiert Metadaten/Thumbnail", async () => {
    const link = youtubeLink();
    const { fetchImpl, calls } = mockFetch(() =>
      jsonResponse({
        title: "  Tom &amp; Jerry\nVideo  ",
        author_name: "Artist - Topic",
        thumbnail_url: "//i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      }),
    );
    const preview = await fetchEmbedPreview(link, { fetchImpl });
    expect(preview).toEqual({
      provider: "youtube",
      videoId: "dQw4w9WgXcQ",
      title: "Tom & Jerry Video",
      author: "Artist",
      thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      "https://www.youtube.com/oembed?url=" +
        encodeURIComponent("https://www.youtube.com/watch?v=dQw4w9WgXcQ") +
        "&format=json",
    );
    expect(calls[0]!.init?.method).toBe("GET");

    const unsafeThumb = mockFetch(() =>
      jsonResponse({
        title: "Video",
        author_name: "Kanal",
        thumbnail_url: "javascript:alert(1)",
      }),
    );
    const fallback = await fetchEmbedPreview(link, {
      fetchImpl: unsafeThumb.fetchImpl,
    });
    if (fallback.provider === "youtube") {
      expect(fallback.thumbnailUrl).toBe(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      );
    }
  });
});

describe("fetchEmbedPreview – Fehlerfälle", () => {
  test("meldet HTTP-, Netzwerk- und Antwortfehler ohne Wiederholung", async () => {
    const link = youtubeLink();
    const limited = mockFetch(() => new Response("error", { status: 429 }));
    await expectEmbedError(
      fetchEmbedPreview(link, { fetchImpl: limited.fetchImpl }),
      "rate-limited",
      429,
    );
    expect(limited.calls).toHaveLength(1);

    const rejecting = mockFetch(() => {
      throw new Error("offline");
    });
    await expectEmbedError(
      fetchEmbedPreview(link, { fetchImpl: rejecting.fetchImpl }),
      "network",
    );
    expect(rejecting.calls).toHaveLength(1);

    const invalid = mockFetch(() =>
      jsonResponse({ title: 123 }),
    );
    await expectEmbedError(
      fetchEmbedPreview(link, { fetchImpl: invalid.fetchImpl }),
      "invalid-response",
    );
  });

  test("bricht bei Timeout, Abbruch, Größenüberschreitung und unsicheren Zielen ab", async () => {
    const link = youtubeLink();
    const hang = mockFetch(() => new Promise<Response>(() => {}));
    await expectEmbedError(
      fetchEmbedPreview(link, { fetchImpl: hang.fetchImpl, timeoutMs: 20 }),
      "timeout",
    );
    expect(hang.calls).toHaveLength(1);

    const preAborted = new AbortController();
    preAborted.abort();
    let calls = 0;
    const abortFetch = (async () => {
      calls += 1;
      return new Promise<Response>(() => {});
    }) as unknown as typeof fetch;
    await expectEmbedError(
      fetchEmbedPreview(link, {
        fetchImpl: abortFetch,
        signal: preAborted.signal,
      }),
      "aborted",
    );
    expect(calls).toBe(0);

    const tooLarge = mockFetch(
      () => new Response("0123456789", { status: 200 }),
    );
    await expectEmbedError(
      fetchEmbedPreview(link, { fetchImpl: tooLarge.fetchImpl, maxBytes: 9 }),
      "too-large",
    );
    expect(tooLarge.calls).toHaveLength(1);

    const { fetchImpl, calls: badCalls } = mockFetch(() => jsonResponse({}));
    const bad = {
      provider: "spotify",
      type: "track",
      id: "abc",
      url: "https://open.spotify.com/track/abc",
      embedUrl: "file:///etc/passwd",
    } as EmbedLink;
    await expectEmbedError(
      fetchEmbedPreview(bad, { fetchImpl }),
      "invalid-url",
    );
    expect(badCalls).toHaveLength(0);
  });
});


const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

function youtubePreviewLink(id = "dQw4w9WgXcQ"): EmbedLink {
  const link = parseYouTubeEmbedLink(`https://www.youtube.com/watch?v=${id}`);
  if (!link) throw new Error("YouTube-Testlink ungültig");
  return link;
}

function spotifyLink(
  type: "track" | "album" | "playlist" | "artist" = "track",
  id = "abc123",
): EmbedLink {
  const link = parseSpotifyEmbedLink(`https://open.spotify.com/${type}/${id}`);
  if (!link) throw new Error("Spotify-Testlink ungültig");
  return link;
}

const YOUTUBE_PREVIEW: YouTubePreview = {
  provider: "youtube",
  videoId: "dQw4w9WgXcQ",
  title: "Testvideo",
  author: "Kanal",
  thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
};

describe("Embed-Caches", () => {
  test("laden pro kanonischem Schlüssel einmal und cachen Fehler negativ", async () => {
    const previewCalls: string[] = [];
    let resolvePreview!: (preview: YouTubePreview) => void;
    const previewCache = createEmbedPreviewCache((link) => {
      previewCalls.push(link.url);
      return new Promise<YouTubePreview>((resolve) => {
        resolvePreview = resolve;
      });
    });
    const failingCache = createEmbedPreviewCache(async (link) => {
      if (link.provider === "youtube") {
        throw new EmbedPreviewError("rate-limited", { httpStatus: 429 });
      }
      throw new Error("kaputt");
    });

    const artworkCalls: string[] = [];
    let resolveArtwork!: (bytes: Uint8Array) => void;
    const artworkCache = createEmbedArtworkCache((url) => {
      artworkCalls.push(url);
      return new Promise<Uint8Array>((resolve) => {
        resolveArtwork = resolve;
      });
    });
    const emptyArtwork = createEmbedArtworkCache(async () => new Uint8Array());
    const artworkUrl = "https://i.scdn.co/image/aaa";

    try {
      const canonical = youtubePreviewLink();
      const short = parseYouTubeEmbedLink("https://youtu.be/dQw4w9WgXcQ")!;
      const stateA = previewCache.state(canonical);
      const stateB = previewCache.state(short);
      expect(stateA()).toEqual({ status: "loading" });
      await flush();
      expect(previewCalls).toHaveLength(0);

      previewCache.load(canonical);
      previewCache.load(short);
      await flush();
      expect(previewCalls).toEqual([canonical.url]);

      resolvePreview(YOUTUBE_PREVIEW);
      await flush();
      expect(stateA()).toEqual({ status: "loaded", preview: YOUTUBE_PREVIEW });
      expect(stateB()).toEqual({ status: "loaded", preview: YOUTUBE_PREVIEW });
      previewCache.load(short);
      await flush();
      expect(previewCalls).toHaveLength(1);

      const rateState = failingCache.state(youtubePreviewLink());
      const unknownState = failingCache.state(spotifyLink());
      failingCache.load(youtubePreviewLink());
      failingCache.load(spotifyLink());
      await flush();
      expect(rateState()).toEqual({
        status: "error",
        errorCode: "rate-limited",
      });
      expect(unknownState()).toEqual({ status: "error", errorCode: "unknown" });
      failingCache.load(spotifyLink());
      await flush();

      const artState = artworkCache.state(artworkUrl);
      artworkCache.load(artworkUrl);
      artworkCache.load(artworkUrl);
      await flush();
      expect(artworkCalls).toEqual([artworkUrl]);
      const bytes = Uint8Array.from([1, 2, 3]);
      resolveArtwork(bytes);
      await flush();
      expect(artState()).toEqual({ status: "loaded", bytes });
      artworkCache.load(artworkUrl);
      await flush();
      expect(artworkCalls).toHaveLength(1);

      const emptyState = emptyArtwork.state(artworkUrl);
      emptyArtwork.load(artworkUrl);
      await flush();
      expect(emptyState()).toEqual({ status: "error" });
    } finally {
      previewCache.dispose();
      failingCache.dispose();
      artworkCache.dispose();
      emptyArtwork.dispose();
    }
  });

  test("dispose bricht laufende Abrufe ab und verwirft späte Antworten", async () => {
    let previewSignal: AbortSignal | undefined;
    let resolvePreview!: (preview: YouTubePreview) => void;
    const previewCache = createEmbedPreviewCache((_link, options) => {
      previewSignal = options?.signal;
      return new Promise<YouTubePreview>((resolve) => {
        resolvePreview = resolve;
      });
    });
    let artworkSignal: AbortSignal | undefined;
    const artworkCache = createEmbedArtworkCache((_url, options) => {
      artworkSignal = options?.signal;
      return new Promise<Uint8Array>(() => {});
    });
    try {
      const link = youtubePreviewLink();
      const previewState = previewCache.state(link);
      previewCache.load(link);
      const artworkState = artworkCache.state("https://i.scdn.co/image/aaa");
      artworkCache.load("https://i.scdn.co/image/aaa");
      expect(previewSignal?.aborted).toBe(false);
      expect(artworkSignal?.aborted).toBe(false);

      previewCache.dispose();
      artworkCache.dispose();
      expect(previewSignal?.aborted).toBe(true);
      expect(artworkSignal?.aborted).toBe(true);

      resolvePreview(YOUTUBE_PREVIEW);
      await flush();
      expect(previewState()).toEqual({ status: "loading" });
      expect(artworkState()).toEqual({ status: "loading" });
    } finally {
      previewCache.dispose();
      artworkCache.dispose();
    }
  });
});

function putU16LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

function putU32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function putU32BE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function pngWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  putU32BE(bytes, 8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  putU32BE(bytes, 16, width);
  putU32BE(bytes, 20, height);
  bytes[24] = 8;
  bytes[25] = 6;
  return bytes;
}

function gifWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(13);
  bytes.set(Buffer.from("GIF89a", "ascii"), 0);
  putU16LE(bytes, 6, width);
  putU16LE(bytes, 8, height);
  return bytes;
}

function jpegWithSize(width: number, height: number): Uint8Array {
  const app0Payload = new Uint8Array(14);
  const sofPayload = Uint8Array.from([
    8,
    (height >>> 8) & 0xff,
    height & 0xff,
    (width >>> 8) & 0xff,
    width & 0xff,
    3,
  ]);
  const parts: number[] = [0xff, 0xd8];
  const pushSegment = (marker: number, payload: Uint8Array) => {
    parts.push(0xff, marker, (payload.length + 2) >>> 8, (payload.length + 2) & 0xff);
    parts.push(...payload);
  };
  pushSegment(0xe0, app0Payload);
  pushSegment(0xc0, sofPayload);
  parts.push(0xff, 0xd9);
  return Uint8Array.from(parts);
}

function webpWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(25);
  bytes.set(Buffer.from("RIFF", "ascii"), 0);
  putU32LE(bytes, 4, 17);
  bytes.set(Buffer.from("WEBP", "ascii"), 8);
  bytes.set(Buffer.from("VP8L", "ascii"), 12);
  putU32LE(bytes, 16, 5);
  bytes[20] = 0x2f;
  const bits = (width - 1) | ((height - 1) << 14);
  putU32LE(bytes, 21, bits >>> 0);
  return bytes;
}

function bmpWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(54);
  bytes[0] = 0x42;
  bytes[1] = 0x4d;
  putU32LE(bytes, 14, 40);
  putU32LE(bytes, 18, width);
  putU32LE(bytes, 22, height);
  return bytes;
}

describe("readImageDimensions", () => {
  test("liest PNG, GIF, JPEG, WebP und BMP und lehnt Ungültiges ab", () => {
    expect(readImageDimensions(pngWithSize(400, 300))).toEqual({
      width: 400,
      height: 300,
    });
    expect(readImageDimensions(gifWithSize(120, 80))).toEqual({
      width: 120,
      height: 80,
    });
    expect(readImageDimensions(jpegWithSize(640, 480))).toEqual({
      width: 640,
      height: 480,
    });
    expect(readImageDimensions(webpWithSize(1920, 1080))).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(readImageDimensions(bmpWithSize(64, -48))).toEqual({
      width: 64,
      height: 48,
    });

    expect(readImageDimensions(null)).toBeNull();
    expect(readImageDimensions(new Uint8Array())).toBeNull();
    expect(readImageDimensions(pngWithSize(400, 300).slice(0, 20))).toBeNull();
    expect(readImageDimensions(pngWithSize(0, 300))).toBeNull();
    expect(readImageDimensions(gifWithSize(0, 10))).toBeNull();
    expect(readImageDimensions(webpWithSize(150, 99).slice(0, 22))).toBeNull();
  });
});

const CLIENT_ID = "test-client-id";
const BROKER_URL = DEFAULT_SPOTIFY_BROKER_URL;
const REDIRECT_URI = `${BROKER_URL}/callback`;

interface NowPlayingFetchCall {
  url: string;
  init?: RequestInit;
}

function createFetchMock(
  handler: (call: NowPlayingFetchCall) => Response | Promise<Response>,
): { fetchImpl: typeof fetch; calls: NowPlayingFetchCall[] } {
  const calls: NowPlayingFetchCall[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const call = { url, init };
    calls.push(call);
    return await handler(call);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function nowPlayingJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function requestHeaders(call: NowPlayingFetchCall): Headers {
  return new Headers(call.init?.headers);
}

function requestBody(call: NowPlayingFetchCall): URLSearchParams {
  return new URLSearchParams(
    typeof call.init?.body === "string" ? call.init.body : "",
  );
}

function tokenResponse(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    access_token: "access-1",
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: "refresh-1",
    ...overrides,
  };
}

function trackPayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    is_playing: true,
    item: {
      type: "track",
      name: "Song Title",
      artists: [{ name: "Artist A" }, { name: "Artist B" }],
    },
    ...overrides,
  };
}

async function expectCode(
  promise: Promise<unknown>,
  code: SpotifyNowPlayingErrorCode,
): Promise<SpotifyNowPlayingError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(SpotifyNowPlayingError);
    const typed = error as SpotifyNowPlayingError;
    expect(typed.code).toBe(code);
    expect(typed.message).toBe(code);
    return typed;
  }
  throw new Error(`Expected rejection with ${code}`);
}

function expectSyncCode(
  action: () => unknown,
  code: SpotifyNowPlayingErrorCode,
): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(SpotifyNowPlayingError);
    expect((error as SpotifyNowPlayingError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ${code}`);
}

describe("Spotify Now-Playing – OAuth-Helfer", () => {
  test("erzwingt HTTPS-Broker, PKCE ohne Secret und baut die Authorize-URL", () => {
    const verifier = generateCodeVerifier();
    expect(verifier).toHaveLength(43);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(
      codeChallengeS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    ).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    const state = generateState();
    expect(state.length).toBeGreaterThanOrEqual(32);
    expect(state).toMatch(/^[A-Za-z0-9_-]+$/);

    expect(normalizeSpotifyBrokerUrl(DEFAULT_SPOTIFY_BROKER_URL)).toBe(
      DEFAULT_SPOTIFY_BROKER_URL,
    );
    expect(normalizeSpotifyBrokerUrl(" https://broker.example/base/ ")).toBe(
      "https://broker.example/base",
    );
    for (const value of [
      "",
      "spotify.spinshell.xenoit.de",
      "http://spotify.spinshell.xenoit.de",
      "https://user:pass@broker.example",
      "https://broker.example/callback?x=1",
      "https://broker.example/callback#frag",
    ]) {
      expectSyncCode(
        () => normalizeSpotifyBrokerUrl(value),
        "broker-invalid",
      );
    }
    expect(resolveSpotifyBrokerUrl({ env: {} })).toBe(DEFAULT_SPOTIFY_BROKER_URL);
    expect(
      resolveSpotifyBrokerUrl({
        env: { SPOTIFY_BROKER_URL: "  https://broker.example/  " },
      }),
    ).toBe("https://broker.example");
    expect(
      resolveSpotifyBrokerUrl({ brokerUrl: "https://explicit.example" }),
    ).toBe("https://explicit.example");

    const url = new URL(
      buildSpotifyAuthorizeUrl({
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        state: "state-123",
        codeChallenge: "challenge-abc",
      }),
    );
    expect(url.origin + url.pathname).toBe(
      "https://accounts.spotify.com/authorize",
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(url.searchParams.get("scope")).toBe(SPOTIFY_SCOPE);
    expect(url.searchParams.get("state")).toBe("state-123");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-abc");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.has("client_secret")).toBe(false);
  });

});

describe("Spotify Now-Playing – current()", () => {
  test("prüft Auth-Zustand, refresht Tokens und bildet API-Fehler ab", async () => {
    const unusedFetch = (async () => {
      throw new Error("fetch darf nicht laufen");
    }) as unknown as typeof fetch;
    const unconfigured = createSpotifyNowPlayingService({
      env: {},
      fetchImpl: unusedFetch,
    });
    await expectCode(unconfigured.current(), "not-configured");
    const unauthenticated = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: createMemorySpotifyTokenStore(),
      fetchImpl: unusedFetch,
    });
    await expectCode(unauthenticated.current(), "not-authenticated");

    const valid = createFetchMock(() => nowPlayingJsonResponse(trackPayload()));
    const validService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: createMemorySpotifyTokenStore({
        accessToken: "valid-access",
        refreshToken: "valid-refresh",
        expiresAt: 200_000,
      }),
      fetchImpl: valid.fetchImpl,
      now: () => 1_000,
    });
    expect(await validService.current()).toEqual({
      title: "Song Title",
      artist: "Artist A, Artist B",
      paused: false,
    });
    expect(valid.calls).toHaveLength(1);
    expect(valid.calls[0]?.url).toBe(
      `${SPOTIFY_CURRENTLY_PLAYING_ENDPOINT}?additional_types=track,episode`,
    );
    expect(valid.calls[0]?.init?.method).toBe("GET");
    expect(requestHeaders(valid.calls[0]!).get("authorization")).toBe(
      "Bearer valid-access",
    );

    const refreshing = createFetchMock((call) => {
      if (call.url === SPOTIFY_TOKEN_ENDPOINT) {
        return nowPlayingJsonResponse(
          tokenResponse({
            access_token: "new-access",
            refresh_token: "rotated-refresh",
          }),
        );
      }
      return nowPlayingJsonResponse(trackPayload());
    });
    const refreshStore = createMemorySpotifyTokenStore({
      accessToken: "old-access",
      refreshToken: "old-refresh",
      expiresAt: 50_000,
    });
    const refreshService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: refreshStore,
      fetchImpl: refreshing.fetchImpl,
      now: () => 10_000,
    });
    expect((await refreshService.current())?.title).toBe("Song Title");
    expect(refreshing.calls.map((call) => call.url)).toEqual([
      SPOTIFY_TOKEN_ENDPOINT,
      `${SPOTIFY_CURRENTLY_PLAYING_ENDPOINT}?additional_types=track,episode`,
    ]);
    const refreshCall = refreshing.calls[0]!;
    expect(refreshCall.init?.method).toBe("POST");
    const refreshBody = requestBody(refreshCall);
    expect(refreshBody.get("grant_type")).toBe("refresh_token");
    expect(refreshBody.get("refresh_token")).toBe("old-refresh");
    expect(refreshBody.get("client_id")).toBe(CLIENT_ID);
    expect(refreshBody.has("client_secret")).toBe(false);
    expect(requestHeaders(refreshing.calls[1]!).get("authorization")).toBe(
      "Bearer new-access",
    );
    expect(refreshStore.load()).toEqual({
      accessToken: "new-access",
      refreshToken: "rotated-refresh",
      expiresAt: 10_000 + 3_600_000,
    });

    let apiCalls = 0;
    const retry = createFetchMock((call) => {
      if (call.url === SPOTIFY_TOKEN_ENDPOINT) {
        return nowPlayingJsonResponse({
          access_token: "fresh-access",
          token_type: "Bearer",
          expires_in: 3600,
        });
      }
      apiCalls += 1;
      if (apiCalls === 1) return nowPlayingJsonResponse({ error: "expired" }, 401);
      return nowPlayingJsonResponse(trackPayload());
    });
    const retryStore = createMemorySpotifyTokenStore({
      accessToken: "stale-access",
      refreshToken: "refresh-x",
      expiresAt: 200_000,
    });
    const retryService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: retryStore,
      fetchImpl: retry.fetchImpl,
      now: () => 5_000,
    });
    expect((await retryService.current())?.title).toBe("Song Title");
    expect(retry.calls).toHaveLength(3);
    expect(requestHeaders(retry.calls[2]!).get("authorization")).toBe(
      "Bearer fresh-access",
    );
    expect(retryStore.load()).toEqual({
      accessToken: "fresh-access",
      refreshToken: "refresh-x",
      expiresAt: 5_000 + 3_600_000,
    });

    const denied = createFetchMock((call) => {
      if (call.url === SPOTIFY_TOKEN_ENDPOINT) {
        return nowPlayingJsonResponse(tokenResponse({ access_token: "fresh-access" }));
      }
      return nowPlayingJsonResponse({ error: "unauthorized" }, 401);
    });
    const deniedStore = createMemorySpotifyTokenStore({
      accessToken: "stale-access",
      refreshToken: "refresh-x",
      expiresAt: 200_000,
    });
    const deniedService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: deniedStore,
      fetchImpl: denied.fetchImpl,
      now: () => 5_000,
    });
    await expectCode(deniedService.current(), "reauth-required");
    expect(denied.calls).toHaveLength(3);
    expect(deniedStore.load()).toBeNull();

    const limited = createFetchMock(() =>
      nowPlayingJsonResponse({ error: "slow down" }, 429),
    );
    const limitedService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: createMemorySpotifyTokenStore({
        accessToken: "access",
        refreshToken: "refresh",
        expiresAt: 200_000,
      }),
      fetchImpl: limited.fetchImpl,
      now: () => 1_000,
    });
    await expectCode(limitedService.current(), "rate-limited");
    expect(limited.calls).toHaveLength(1);

    const preAborted = new AbortController();
    preAborted.abort();
    await expectCode(
      validService.current({ signal: preAborted.signal }),
      "aborted",
    );
    const timeoutService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: createMemorySpotifyTokenStore({
        accessToken: "access",
        refreshToken: "refresh",
        expiresAt: 200_000,
      }),
      fetchImpl: (() => new Promise<Response>(() => {})) as unknown as typeof fetch,
      now: () => 1_000,
      apiTimeoutMs: 15,
    });
    await expectCode(timeoutService.current(), "timeout");
  });
});

describe("Spotify Now-Playing – login()/logout()", () => {
  test("tauscht PKCE-Code ohne Secret, verhindert Parallel-Logins und cleart beim Logout", async () => {
    let authorized = 0;
    let fetched = 0;
    const unconfigured = createSpotifyNowPlayingService({
      env: {},
      fetchImpl: (() => {
        fetched += 1;
        return Promise.resolve(new Response());
      }) as unknown as typeof fetch,
      authorize: async () => {
        authorized += 1;
        return "code";
      },
    });
    await expectCode(unconfigured.login(), "not-configured");
    const badBroker = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      brokerUrl: "http://localhost:8787",
      fetchImpl: (() => {
        fetched += 1;
        return Promise.resolve(new Response());
      }) as unknown as typeof fetch,
      authorize: async () => {
        authorized += 1;
        return "code";
      },
    });
    await expectCode(badBroker.login(), "broker-invalid");
    expect(authorized).toBe(0);
    expect(fetched).toBe(0);

    const store = createMemorySpotifyTokenStore();
    let seen: SpotifyAuthorizeContext | null = null;
    const success = createFetchMock((call) => {
      expect(call.url).toBe(SPOTIFY_TOKEN_ENDPOINT);
      expect(call.init?.method).toBe("POST");
      return nowPlayingJsonResponse(
        tokenResponse({
          access_token: "login-access",
          refresh_token: "login-refresh",
          expires_in: 3600,
        }),
      );
    });
    const service = createSpotifyNowPlayingService({
      env: { SPOTIFY_CLIENT_ID: "  env-client  " },
      tokenStore: store,
      fetchImpl: success.fetchImpl,
      now: () => 10_000,
      authorize: async (context) => {
        seen = context;
        return "auth-code-123";
      },
    });
    await service.login();
    expect(seen).not.toBeNull();
    expect(seen!.redirectUri).toBe(REDIRECT_URI);
    const authorizeUrl = new URL(seen!.authorizeUrl);
    expect(authorizeUrl.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(authorizeUrl.searchParams.get("client_id")).toBe("env-client");
    expect(authorizeUrl.searchParams.get("scope")).toBe(SPOTIFY_SCOPE);
    expect(authorizeUrl.searchParams.get("code_challenge_method")).toBe(
      "S256",
    );
    expect(authorizeUrl.searchParams.get("state")).toBe(seen!.expectedState);
    const challenge = authorizeUrl.searchParams.get("code_challenge") ?? "";
    expect(challenge.length).toBeGreaterThan(0);
    expect(success.calls).toHaveLength(1);
    const body = requestBody(success.calls[0]!);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("auth-code-123");
    expect(body.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(body.get("client_id")).toBe("env-client");
    expect(body.has("client_secret")).toBe(false);
    const verifier = body.get("code_verifier") ?? "";
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(codeChallengeS256(verifier)).toBe(challenge);
    expect(store.load()).toEqual({
      accessToken: "login-access",
      refreshToken: "login-refresh",
      expiresAt: 10_000 + 3_600_000,
    });

    let authorizeCalls = 0;
    const busyService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      fetchImpl: (() => {
        throw new Error("kein Netzaufruf erwartet");
      }) as unknown as typeof fetch,
      authorize: () => {
        authorizeCalls += 1;
        return new Promise<string>(() => {});
      },
    });
    const controller = new AbortController();
    const first = busyService.login({ signal: controller.signal });
    await expectCode(busyService.login(), "login-in-progress");
    expect(authorizeCalls).toBe(1);
    controller.abort();
    await expectCode(first, "login-cancelled");
    await expectCode(
      busyService.login({ signal: AbortSignal.abort() }),
      "login-cancelled",
    );
    expect(authorizeCalls).toBe(1);

    const logoutStore = createMemorySpotifyTokenStore({
      accessToken: "a",
      refreshToken: "r",
      expiresAt: 999_999,
    });
    const authorizeSignals: AbortSignal[] = [];
    const logoutService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: logoutStore,
      fetchImpl: (() => {
        throw new Error("kein Netzaufruf erwartet");
      }) as unknown as typeof fetch,
      authorize: (context) => {
        authorizeSignals.push(context.signal);
        return new Promise<string>(() => {});
      },
    });
    const pending = logoutService.login();
    await Promise.resolve();
    await logoutService.logout();
    await expectCode(pending, "login-cancelled");
    expect(authorizeSignals[0]?.aborted).toBe(true);
    expect(logoutStore.load()).toBeNull();

    const failedStore = createMemorySpotifyTokenStore();
    const failed = createFetchMock(() => nowPlayingJsonResponse({ error: "x" }, 400));
    const failedService = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      tokenStore: failedStore,
      fetchImpl: failed.fetchImpl,
      authorize: async () => "code",
    });
    await expectCode(failedService.login(), "auth-failed");
    expect(failed.calls).toHaveLength(1);
    expect(failedStore.load()).toBeNull();
  });

});

const tmpDirs: string[] = [];

function makeTempDir(): string {
  const dir = join(
    process.cwd(),
    "tmp",
    `spotify-tokens-test-${process.pid}-${Math.random().toString(36).slice(2)}`,
  );
  mkdirSync(dir, { recursive: true });
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

const SAMPLE = {
  accessToken: "access-token-value",
  refreshToken: "refresh-token-value",
  expiresAt: 1_700_000_000_000,
};

describe("spotifyTokens – Validierung & Serialisierung", () => {
  test("akzeptiert nur gültige Tokens und schreibt keine fremden Felder", () => {
    expect(parseSpotifyTokens(SAMPLE)).toEqual(SAMPLE);
    expect(parseSpotifyTokens({ ...SAMPLE, extra: "ignored" })).toEqual(SAMPLE);

    for (const invalid of [
      null,
      {},
      { ...SAMPLE, accessToken: "" },
      { ...SAMPLE, refreshToken: null },
      { ...SAMPLE, expiresAt: 0 },
      { ...SAMPLE, expiresAt: Number.NaN },
      { ...SAMPLE, expiresAt: "1700000000000" },
    ]) {
      expect(parseSpotifyTokens(invalid)).toBeNull();
    }

    const serialized = serializeSpotifyTokens(SAMPLE);
    expect(serialized.endsWith("\n")).toBe(true);
    expect(parseSpotifyTokensJson(serialized)).toEqual(SAMPLE);
    expect(parseSpotifyTokensJson("{broken")).toBeNull();
    expect(parseSpotifyTokensJson("null")).toBeNull();

    const withExtra = serializeSpotifyTokens({
      ...SAMPLE,
      ...({ hidden: "secret" } as object),
    });
    expect(withExtra).not.toContain("hidden");
    expect(withExtra).not.toContain("secret");
  });
});

describe("spotifyTokens – Datei-Store", () => {
  test("speichert atomar und behandelt ungültige oder beschädigte Dateien wie fehlende Tokens", () => {
    const dir = makeTempDir();
    const path = join(dir, "nested", "spotify-token.json");
    const store = createFileSpotifyTokenStore(path);

    expect(store.load()).toBeNull();
    store.save(SAMPLE);
    expect(existsSync(path)).toBe(true);
    expect(store.load()).toEqual(SAMPLE);
    expect(readdirSync(dirname(path))).toEqual(["spotify-token.json"]);

    const updated = {
      accessToken: "new-access",
      refreshToken: "new-refresh",
      expiresAt: 1_800_000_000_000,
    };
    store.save(updated);
    expect(store.load()).toEqual(updated);
    store.clear();
    expect(existsSync(path)).toBe(false);
    expect(store.load()).toBeNull();
    store.clear();

    store.save({ accessToken: "", refreshToken: "", expiresAt: -1 });
    expect(existsSync(path)).toBe(false);

    writeFileSync(path, "{not json", "utf8");
    expect(store.load()).toBeNull();
    writeFileSync(path, JSON.stringify({ accessToken: "only" }), "utf8");
    expect(store.load()).toBeNull();

    store.save(SAMPLE);
    store.save({ accessToken: "x", refreshToken: "y", expiresAt: Number.NaN });
    expect(store.load()).toEqual(SAMPLE);

    const blockingFile = join(dir, "blocker");
    writeFileSync(blockingFile, "not a directory", "utf8");
    const impossibleStore = createFileSpotifyTokenStore(
      join(blockingFile, "spotify-token.json"),
    );
    expect(() => impossibleStore.save(SAMPLE)).not.toThrow();
    expect(impossibleStore.load()).toBeNull();
    expect(() => impossibleStore.clear()).not.toThrow();
    expect(readdirSync(dir)).toContain("blocker");
  });
});
