
import { afterEach, describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { CliRenderEvents } from "@opentui/core";
import {
  profilePhotoSize,
  selectProfilePhoto,
} from "../src/app/DialogProfile";
import {
  createEmbedArtworkCache,
  createEmbedPreviewCache,
  defaultEmbedArtworkLoader,
  defaultEmbedPreviewLoader,
} from "../src/app/embedPreviews";
import {
  EMOJI_CATEGORIES,
  RECENT_EMOJI_LIMIT,
  RECENT_ICON,
  recentCategory,
} from "../src/app/emojiPickerData";
import {
  playbackFeedback,
  nowPlayingActionFeedback,
  nowPlayingErrorFeedback,
  nowPlayingPendingFeedback,
  nowPlayingResultFeedback,
  parseNowPlayingArgs,
} from "../src/app/nowPlaying";
import { inflateSync } from "node:zlib";
import {
  createSmileyImageCache,
} from "../src/app/smileyImages";
import { createOverlayOcclusionRegistry } from "../src/app/overlayOcclusion";
import { decodeGifFrames, getDecodedGif } from "../src/app/gifFrames";
import {
  encodePngRgba,
  getPngForRgba,
} from "../src/terminal/pngEncode";
import {
  createFileSpotifyTokenStore,
  parseSpotifyTokens,
  parseSpotifyTokensJson,
  serializeSpotifyTokens,
} from "../src/app/spotifyTokens";
import { tKey, type TranslationKey } from "../src/i18n";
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
  buildSmileyUrl,
  fitSmileyCellSize,
  hasSmileys,
  resolveSmiley,
  smileyCellSize,
  tokenizeSmileys,
  type SmileyTextToken,
} from "../src/spinchat/smileys";
import {
  DEFAULT_SPOTIFY_REDIRECT_URI,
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
  normalizeSpotifyRedirectUri,
  parseCurrentlyPlaying,
  parseSpotifyCallback,
  resolveSpotifyClientId,
  type SpotifyAuthorizeContext,
  type SpotifyNowPlayingErrorCode,
} from "../src/spotify/nowPlaying";
import {
  OSC_RESET_BACKGROUND,
  createTerminalBackgroundController,
  supportsTerminalBackground,
} from "../src/terminal/background";
import {
  ProfilePhotoError,
  cellSizeFromResolution,
  createItermImageEventHub,
  createItermImageOverlay,
  encodeItermImageClearSequence,
  encodeItermImageSequence,
  fetchProfilePhoto,
  fitItermImageSize,
  readImageDimensions,
  resolveItermImageTarget,
  type ItermImageCursorState,
  type ItermImageEventSource,
  type ItermImageTarget,
  type ProfilePhotoErrorCode,
} from "../src/terminal/itermImage";
import {
  APP_RENDERER_CONFIG,
  RENDERER_MAX_LISTENERS,
  applyRendererListenerLimit,
} from "../src/terminal/renderer";
import { installQuitSignalHandlers } from "../src/terminal/signals";
import { APP_TERMINAL_TITLE, applyTerminalTitle } from "../src/terminal/title";
import { opencodeDark, opencodeLight } from "../src/theme";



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

function spotifyHtml(
  entity: unknown,
  title = "Fallback title | Spotify",
): string {
  const data = {
    props: { pageProps: { state: { data: { entity } } } },
  };
  return (
    `<html><head><title>${title}</title></head><body>` +
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>` +
    "</body></html>"
  );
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

  test("Spotify: liest Track-Metadaten/Artwork und fällt auf HTML-Titel zurück", async () => {
    const link = parseSpotifyEmbedLink(
      "https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT",
    )!;
    const { fetchImpl, calls } = mockFetch(() =>
      new Response(
        spotifyHtml({
          name: "  Song &amp; More ",
          artists: [{ name: "Alice" }, { name: " Bob " }, { name: "" }, {}],
          album: { name: "Album X" },
          duration: 215_432,
          coverArt: {
            sources: [
              { url: "https://i.scdn.co/image/64", width: 64, height: 64 },
              { url: "https://i.scdn.co/image/300", width: 300, height: 300 },
              { url: "https://i.scdn.co/image/640", width: 640, height: 640 },
            ],
          },
        }),
        { status: 200, headers: { "content-type": "text/html" } },
      ),
    );
    const preview = await fetchEmbedPreview(link, { fetchImpl });
    expect(preview).toEqual({
      provider: "spotify",
      type: "track",
      id: "4cOdK2wGLETKBW3PvgPWqT",
      title: "Song & More",
      artist: "Alice, Bob",
      album: "Album X",
      durationMs: 215_432,
      artworkUrl: "https://i.scdn.co/image/300",
      url: "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
      embedUrl:
        "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT",
    );

    const fallback = mockFetch(
      () => new Response("<title>Song &amp; Artist | Spotify</title>"),
    );
    expect(
      await fetchEmbedPreview(
        parseSpotifyEmbedLink("https://open.spotify.com/album/xyz")!,
        { fetchImpl: fallback.fetchImpl },
      ),
    ).toMatchObject({
      provider: "spotify",
      type: "album",
      title: "Song & Artist",
      artist: "",
    });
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

describe("Standard-Loader", () => {
  test("defaultEmbedArtworkLoader lädt Bildbytes und meldet 429 ohne Wiederholung", async () => {
    const originalFetch = globalThis.fetch;
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      calls.push({ url: String(input), init });
      return new Response(png, {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    }) as unknown as typeof fetch;
    try {
      const bytes = await defaultEmbedArtworkLoader("https://i.scdn.co/image/abc");
      expect(Array.from(bytes)).toEqual(Array.from(png));
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe("https://i.scdn.co/image/abc");
      expect(calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);

      let rateLimitedCalls = 0;
      globalThis.fetch = (async () => {
        rateLimitedCalls += 1;
        return new Response("zu viel", { status: 429 });
      }) as unknown as typeof fetch;
      let rejected: unknown;
      try {
        await defaultEmbedArtworkLoader("https://i.scdn.co/image/abc");
      } catch (error) {
        rejected = error;
      }
      expect((rejected as { code?: string }).code).toBe("rate-limited");
      expect(rateLimitedCalls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("defaultEmbedPreviewLoader nutzt oEmbed und reicht Abbruchsignale weiter", async () => {
    const originalFetch = globalThis.fetch;
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ title: "Titel", author_name: "Kanal" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    try {
      const preview = await defaultEmbedPreviewLoader(youtubePreviewLink());
      expect(preview).toMatchObject({
        provider: "youtube",
        videoId: "dQw4w9WgXcQ",
        title: "Titel",
        author: "Kanal",
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe(
        "https://www.youtube.com/oembed?url=" +
          encodeURIComponent("https://www.youtube.com/watch?v=dQw4w9WgXcQ") +
          "&format=json",
      );

      let fetchCalls = 0;
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        return new Promise<Response>(() => {});
      }) as unknown as typeof fetch;
      const preAborted = new AbortController();
      preAborted.abort();
      let rejected: unknown;
      try {
        await defaultEmbedPreviewLoader(youtubePreviewLink(), {
          signal: preAborted.signal,
        });
      } catch (error) {
        rejected = error;
      }
      expect(rejected).toBeInstanceOf(EmbedPreviewError);
      expect((rejected as EmbedPreviewError).code).toBe("aborted");
      expect(fetchCalls).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

function reconstruct(tokens: readonly SmileyTextToken[]): string {
  return tokens
    .map((token) => (token.kind === "text" ? token.text : token.code))
    .join("");
}

describe("Smiley-Metadaten", () => {
  test("löst kanonische Namen und Aliasse auf, baut GIF-URLs und lehnt Unbekanntes ab", () => {
    expect(resolveSmiley("hammer")).toEqual({
      name: "hammer",
      widthPx: 30,
      heightPx: 30,
    });
    expect(resolveSmiley("SMILE")).toEqual({
      name: "smile",
      widthPx: 15,
      heightPx: 15,
    });
    expect(resolveSmiley("hug")?.name).toBe("umarm");
    expect(resolveSmiley("HEART")?.name).toBe("herz");
    expect(resolveSmiley("unbekannt")).toBeNull();
    expect(resolveSmiley("")).toBeNull();

    expect(buildSmileyUrl("hammer", "www.spin.de")).toBe(
      "https://www.spin.de/static/smilies/hammer.gif",
    );
    expect(buildSmileyUrl("smile", "www.spinchat.com")).toBe(
      "https://www.spinchat.com/static/smilies/smile.gif",
    );
  });
});

describe("tokenizeSmileys", () => {
  test("erkennt bekannte Codes und Aliasse und lässt Unbekanntes im Text", () => {
    const tokens = tokenizeSmileys("Hallo :smile: und :HUG: :unknown:");
    expect(tokens).toEqual([
      { kind: "text", text: "Hallo " },
      {
        kind: "smiley",
        code: ":smile:",
        smiley: { name: "smile", widthPx: 15, heightPx: 15 },
      },
      { kind: "text", text: " und " },
      {
        kind: "smiley",
        code: ":HUG:",
        smiley: { name: "umarm", widthPx: 37, heightPx: 15 },
      },
      { kind: "text", text: " :unknown:" },
    ]);
    expect(reconstruct(tokens)).toBe("Hallo :smile: und :HUG: :unknown:");

    for (const text of ["", "normaler Text", ":unbekannt:", ":smile"]) {
      const plain = tokenizeSmileys(text);
      expect(plain.every((token) => token.kind === "text")).toBe(true);
      expect(reconstruct(plain)).toBe(text);
    }
  });

  test("überspringt URLs und E-Mail-Adressen; hasSmileys erkennt nur echte Codes", () => {
    const url = "Siehe https://example.com/:smile: hier :lol:";
    const urlTokens = tokenizeSmileys(url);
    expect(urlTokens.filter((token) => token.kind === "smiley")).toEqual([
      {
        kind: "smiley",
        code: ":lol:",
        smiley: { name: "lol", widthPx: 29, heightPx: 27 },
      },
    ]);
    expect(reconstruct(urlTokens)).toBe(url);

    const mail = "mail test@example.com :smile:";
    const mailTokens = tokenizeSmileys(mail);
    expect(mailTokens.filter((token) => token.kind === "smiley")).toHaveLength(1);
    expect(reconstruct(mailTokens)).toBe(mail);

    expect(hasSmileys(":hammer:")).toBe(true);
    expect(hasSmileys(":unbekannt:")).toBe(false);
    expect(hasSmileys("https://example.com/:smile:")).toBe(false);
    expect(hasSmileys("test@example.com :smile:")).toBe(true);
  });
});

describe("Smiley-Zellmaße", () => {
  test("rechnet Pixelmaße in begrenzte Terminalzellen um", () => {
    expect(smileyCellSize(15, 15)).toEqual({ width: 4, height: 2 });
    expect(smileyCellSize(0, 15)).toEqual({ width: 1, height: 1 });
    const cell = { width: 7, height: 16 };
    expect(fitSmileyCellSize(15, 15, cell)).toEqual({
      width: 2,
      height: 1,
      fit: "width",
    });
    expect(fitSmileyCellSize(15, 62, cell)).toEqual({
      width: 1,
      height: 2,
      fit: "height",
    });
    expect(fitSmileyCellSize(255, 31, cell)).toEqual({
      width: 10,
      height: 1,
      fit: "width",
    });
  });
});

const URL_A = "https://www.spin.de/static/smilies/hammer.gif";

describe("createSmileyImageCache", () => {
  test("lädt jede URL einmal und cacht Fehler sowie leere Antworten negativ", async () => {
    const calls: string[] = [];
    let resolveImage!: (bytes: Uint8Array) => void;
    const cache = createSmileyImageCache((url) => {
      calls.push(url);
      return new Promise<Uint8Array>((resolve) => {
        resolveImage = resolve;
      });
    });
    const failing = createSmileyImageCache(async () => {
      throw new Error("network");
    });
    const empty = createSmileyImageCache(async () => new Uint8Array());
    try {
      const state = cache.state(URL_A);
      expect(state()).toEqual({ status: "loading" });
      cache.load(URL_A);
      cache.load(URL_A);
      await flush();
      expect(calls).toEqual([URL_A]);

      const bytes = Uint8Array.from([1, 2, 3]);
      resolveImage(bytes);
      await flush();
      expect(state()).toEqual({ status: "loaded", bytes });
      cache.load(URL_A);
      await flush();
      expect(calls).toEqual([URL_A]);

      const errorState = failing.state(URL_A);
      failing.load(URL_A);
      await flush();
      expect(errorState()).toEqual({ status: "error" });
      failing.load(URL_A);
      await flush();
      expect(errorState()).toEqual({ status: "error" });

      const emptyState = empty.state(URL_A);
      empty.load(URL_A);
      await flush();
      expect(emptyState()).toEqual({ status: "error" });
    } finally {
      cache.dispose();
      failing.dispose();
      empty.dispose();
    }
  });

  test("dispose bricht laufende Abrufe ab und verwirft späte Antworten", async () => {
    let signal: AbortSignal | undefined;
    let resolveImage!: (bytes: Uint8Array) => void;
    const cache = createSmileyImageCache((_url, options) => {
      signal = options?.signal;
      return new Promise<Uint8Array>((resolve) => {
        resolveImage = resolve;
      });
    });
    try {
      const state = cache.state(URL_A);
      cache.load(URL_A);
      expect(signal?.aborted).toBe(false);
      cache.dispose();
      expect(signal?.aborted).toBe(true);

      resolveImage(Uint8Array.from([1]));
      await flush();
      expect(state()).toEqual({ status: "loading" });
    } finally {
      cache.dispose();
    }
  });
});

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const PNG_BYTES = Uint8Array.from([1, 2, 3, 4, 5]);
const PNG_BASE64 = Buffer.from(PNG_BYTES).toString("base64");

async function expectPhotoError(
  promise: Promise<unknown>,
  code: ProfilePhotoErrorCode,
  httpStatus?: number,
): Promise<ProfilePhotoError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ProfilePhotoError);
    const photoError = error as ProfilePhotoError;
    expect(photoError.code).toBe(code);
    expect(photoError.httpStatus).toBe(httpStatus);
    return photoError;
  }
  throw new Error(`expected ProfilePhotoError(${code})`);
}

class FakeRenderer implements ItermImageEventSource {
  private readonly listeners = new Map<CliRenderEvents, Set<() => void>>();
  renders = 0;
  cursor: ItermImageCursorState | null | undefined = undefined;

  on(event: CliRenderEvents, listener: () => void): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return this;
  }

  off(event: CliRenderEvents, listener: () => void): this {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  requestRender(): void {
    this.renders += 1;
  }

  getCursorState(): ItermImageCursorState | null | undefined {
    return this.cursor;
  }

  emit(event: CliRenderEvents): void {
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener();
  }

  listenerCount(event: CliRenderEvents): number {
    return this.listeners.get(event)?.size ?? 0;
  }
}

const TARGET_A: ItermImageTarget = {
  x: 1,
  y: 2,
  width: 3,
  height: 4,
  fit: "width",
  background: "#101010",
};

function expectedSequence(
  target: ItermImageTarget,
  base64 = PNG_BASE64,
): string {
  const dimension =
    target.fit === "width"
      ? `width=${target.width}`
      : `height=${target.height}`;
  return (
    `\x1b[${target.y + 1};${target.x + 1}H` +
    "\x1b[?25h" +
    `\x1b]1337;File=inline=1;${dimension};` +
    `preserveAspectRatio=1;doNotMoveCursor=1:${base64}\x07` +
    "\x1b[?25l"
  );
}

function decodeWrite(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("utf8");
}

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

describe("Geometrie", () => {
  test("berechnet Zellmaße, Fit, Ziel-Begrenzung und lehnt ungültige Maße ab", () => {
    expect(
      cellSizeFromResolution({
        width: 110,
        height: 34,
        resolution: { width: 770, height: 612 },
      }),
    ).toEqual({ width: 7, height: 18 });
    expect(cellSizeFromResolution(null)).toEqual({ width: 1, height: 2 });
    expect(
      cellSizeFromResolution({
        width: 0,
        height: 30,
        resolution: { width: 800, height: 600 },
      }),
    ).toEqual({ width: 1, height: 2 });

    const cells = { width: 7, height: 18 };
    expect(
      fitItermImageSize({ width: 1600, height: 900 }, 27, 14, cells),
    ).toEqual({ fit: "width", width: 27, height: 6 });
    expect(
      fitItermImageSize({ width: 300, height: 450 }, 27, 14, cells),
    ).toEqual({ fit: "height", width: 24, height: 14 });
    expect(
      fitItermImageSize({ width: 10000, height: 10 }, 27, 14, cells),
    ).toEqual({ fit: "width", width: 27, height: 1 });
    expect(
      fitItermImageSize({ width: 100, height: 100 }, 0, 14, cells),
    ).toBeNull();
    expect(fitItermImageSize(null, 27, 14, cells)).toBeNull();

    const base = {
      slot: { x: 5, y: 2, width: 10, height: 5 },
      viewport: { x: 0, y: 0, width: 100, height: 30 },
      terminalWidth: 100,
      terminalHeight: 40,
      fit: "width" as const,
      background: "#101010",
    };
    expect(resolveItermImageTarget(base)).toEqual({
      x: 5,
      y: 2,
      width: 10,
      height: 5,
      fit: "width",
      background: "#101010",
    });
    expect(
      resolveItermImageTarget({
        ...base,
        slot: { x: 5.9, y: 2.8, width: 10.7, height: 5.2 },
      }),
    ).toEqual({
      x: 5,
      y: 2,
      width: 10,
      height: 5,
      fit: "width",
      background: "#101010",
    });
    expect(resolveItermImageTarget({ ...base, suspended: true })).toBeNull();
    expect(
      resolveItermImageTarget({
        ...base,
        isOccluded: (rect) => rect.x === 5 && rect.width === 10,
      }),
    ).toBeNull();
    expect(
      resolveItermImageTarget({
        ...base,
        slot: { x: -1, y: 2, width: 10, height: 5 },
      }),
    ).toBeNull();
    expect(
      resolveItermImageTarget({
        ...base,
        slot: { x: 5, y: 2, width: 0, height: 5 },
      }),
    ).toBeNull();
  });
});

describe("encodeItermImageSequence", () => {
  test("baut die Sequenz für Breiten-/Höhen-Fit und stellt den Cursor wieder her", () => {
    expect(encodeItermImageSequence(TARGET_A, PNG_BASE64)).toBe(
      expectedSequence(TARGET_A),
    );
    const heightTarget: ItermImageTarget = { ...TARGET_A, fit: "height" };
    expect(encodeItermImageSequence(heightTarget, PNG_BASE64)).toBe(
      expectedSequence(heightTarget),
    );

    const withoutHide = expectedSequence(TARGET_A).slice(
      0,
      -"\x1b[?25l".length,
    );
    expect(
      encodeItermImageSequence(TARGET_A, PNG_BASE64, {
        x: 27,
        y: 5,
        visible: true,
      }),
    ).toBe(`${withoutHide}\x1b[5;27H\x1b[?25h`);
    expect(
      encodeItermImageSequence(TARGET_A, PNG_BASE64, {
        x: Number.NaN,
        y: 1,
        visible: true,
      }),
    ).toBe(expectedSequence(TARGET_A));
  });
});

describe("fetchProfilePhoto", () => {
  test("lädt Bildbytes, schützt vor fremden Protokollen und meldet Fehler ohne Retry", async () => {
    const success = mockFetch(() =>
      new Response(PNG_BYTES, { headers: { "content-type": "image/png" } }),
    );
    const bytes = await fetchProfilePhoto("https://cdn.example.com/a.png", {
      fetchImpl: success.fetchImpl,
    });
    expect(Array.from(bytes)).toEqual(Array.from(PNG_BYTES));
    expect(success.calls).toHaveLength(1);
    expect(success.calls[0]!.init?.method).toBe("GET");

    const invalid = mockFetch(() => new Response(PNG_BYTES));
    for (const value of [
      "file:///tmp/a.png",
      "data:image/png;base64,AAAA",
      "relative/path.png",
    ]) {
      await expectPhotoError(
        fetchProfilePhoto(value, { fetchImpl: invalid.fetchImpl }),
        "invalid-url",
      );
    }
    expect(invalid.calls).toHaveLength(0);

    const limited = mockFetch(
      () => new Response("fehler", { status: 429 }),
    );
    await expectPhotoError(
      fetchProfilePhoto("https://cdn.example.com/a.png", {
        fetchImpl: limited.fetchImpl,
      }),
      "rate-limited",
      429,
    );
    expect(limited.calls).toHaveLength(1);

    const declared = mockFetch(
      () =>
        new Response(new Uint8Array(5), {
          headers: { "content-length": "5" },
        }),
    );
    await expectPhotoError(
      fetchProfilePhoto("https://cdn.example.com/a.png", {
        fetchImpl: declared.fetchImpl,
        maxBytes: 4,
      }),
      "too-large",
    );
    expect(declared.calls).toHaveLength(1);

    const hanging = mockFetch(() => new Promise<Response>(() => {}));
    await expectPhotoError(
      fetchProfilePhoto("https://cdn.example.com/a.png", {
        fetchImpl: hanging.fetchImpl,
        timeoutMs: 15,
      }),
      "timeout",
    );
    expect(hanging.calls).toHaveLength(1);
  });
});

describe("createItermImageOverlay", () => {
  test("begrenzt Backpressure-Versuche, cleart beim Dispose und räumt Listener ab", async () => {
    const renderer = new FakeRenderer();
    const writes: string[] = [];
    const errors: unknown[] = [];
    let toggles = 0;
    const overlay = createItermImageOverlay({
      renderer,
      write: (bytes) => {
        writes.push(decodeWrite(bytes));
        return false;
      },
      image: PNG_BYTES,
      getTarget: () => TARGET_A,
      onToggleMarker: () => {
        toggles += 1;
      },
      delayMs: 2,
      retryDelayMs: 2,
      settleDelayMs: 2,
      maxWriteAttempts: 3,
      onError: (error) => errors.push(error),
    });

    renderer.emit(CliRenderEvents.FRAME);
    await wait(10);
    renderer.emit(CliRenderEvents.FRAME);
    await wait(40);
    expect(writes).toHaveLength(3);
    expect(new Set(writes).size).toBe(1);
    expect(writes[0]).toBe(expectedSequence(TARGET_A));
    expect(errors).toHaveLength(1);

    renderer.emit(CliRenderEvents.FRAME);
    renderer.emit(CliRenderEvents.FRAME);
    await wait(20);
    expect(writes).toHaveLength(3);
    expect(toggles).toBe(1);
    expect(errors).toHaveLength(1);
    overlay.dispose();
    expect(renderer.listenerCount(CliRenderEvents.FRAME)).toBe(0);
    expect(renderer.listenerCount(CliRenderEvents.RESIZE)).toBe(0);

    const renderer2 = new FakeRenderer();
    const writes2: string[] = [];
    let target: ItermImageTarget | null = TARGET_A;
    const overlay2 = createItermImageOverlay({
      renderer: renderer2,
      write: (bytes) => {
        writes2.push(decodeWrite(bytes));
        return true;
      },
      image: PNG_BYTES,
      getTarget: () => target,
      onToggleMarker: () => {},
      delayMs: 2,
      settleDelayMs: 2,
    });
    renderer2.emit(CliRenderEvents.FRAME);
    await wait(10);
    renderer2.emit(CliRenderEvents.FRAME);
    await wait(15);
    expect(writes2).toEqual([expectedSequence(TARGET_A)]);

    target = null;
    overlay2.dispose();
    expect(writes2).toEqual([
      expectedSequence(TARGET_A),
      encodeItermImageClearSequence(TARGET_A),
    ]);
    expect(renderer2.listenerCount(CliRenderEvents.FRAME)).toBe(0);
    expect(renderer2.listenerCount(CliRenderEvents.RESIZE)).toBe(0);
  });

  test("koalesziert Zielwechsel beim Scrollen bis das Ziel ruht", async () => {
    const renderer = new FakeRenderer();
    const writes: string[] = [];
    let target: ItermImageTarget = TARGET_A;
    let toggles = 0;
    const overlay = createItermImageOverlay({
      renderer,
      write: (bytes) => {
        writes.push(decodeWrite(bytes));
        return true;
      },
      image: PNG_BYTES,
      getTarget: () => target,
      onToggleMarker: () => {
        toggles += 1;
      },
      delayMs: 5,
      settleDelayMs: 150,
    });

    target = { ...TARGET_A, y: 3 };
    renderer.emit(CliRenderEvents.FRAME);
    await wait(20);
    target = { ...TARGET_A, y: 4 };
    renderer.emit(CliRenderEvents.FRAME);
    await wait(20);
    target = { ...TARGET_A, y: 5 };
    renderer.emit(CliRenderEvents.FRAME);
    expect(toggles).toBe(0);
    expect(writes).toHaveLength(0);

    await wait(200);
    expect(toggles).toBe(1);
    renderer.emit(CliRenderEvents.FRAME);
    await wait(20);
    expect(writes).toEqual([expectedSequence(target)]);
    overlay.dispose();
  });
  test("refresh schreibt geänderte Bildbytes für animierte GIF-Frames neu", async () => {
    const renderer = new FakeRenderer();
    const writes: string[] = [];
    const nextBytes = Uint8Array.from([9, 8, 7]);
    let current = PNG_BYTES;
    let toggles = 0;
    const overlay = createItermImageOverlay({
      renderer,
      write: (bytes) => {
        writes.push(decodeWrite(bytes));
        return true;
      },
      getImage: () => current,
      getTarget: () => TARGET_A,
      onToggleMarker: () => {
        toggles += 1;
      },
      delayMs: 2,
      settleDelayMs: 2,
    });

    renderer.emit(CliRenderEvents.FRAME);
    await wait(10);
    expect(toggles).toBe(1);
    renderer.emit(CliRenderEvents.FRAME);
    await wait(10);
    expect(writes).toEqual([expectedSequence(TARGET_A)]);

    current = nextBytes;
    overlay.refresh();
    expect(toggles).toBe(2);
    renderer.emit(CliRenderEvents.FRAME);
    await wait(10);
    expect(writes).toEqual([
      expectedSequence(TARGET_A),
      expectedSequence(TARGET_A, Buffer.from(nextBytes).toString("base64")),
    ]);
    overlay.dispose();
  });
});

const GIF_FIXTURE_BASE64 =
  "R0lGODlhAgACAIEAAP8AAAD/AAAA/////yH5BAQKAAAALAAAAAACAAIAAAIEBMMQBQAh+QQIAAAAACwBAAAAAQABAAACAlQBACH5BA0CAAMALAAAAQACAAEAAAICFFcAIfkEAAcAAAAsAAAAAAEAAQAAAgJUAQA7";

describe("GIF-Frames und PNG-Encoding", () => {
  test("dekodiert animierte GIFs mit Transparenz, Subrects, Disposal und Verzögerungen", () => {
    const bytes = Uint8Array.from(Buffer.from(GIF_FIXTURE_BASE64, "base64"));
    const decoded = decodeGifFrames(bytes);
    expect(decoded).not.toBeNull();
    expect(decoded!.width).toBe(2);
    expect(decoded!.height).toBe(2);
    expect(decoded!.frames.map((frame) => frame.delayMs)).toEqual([
      100, 100, 20, 70,
    ]);
    const pixel = (frame: number, x: number, y: number) => {
      const start = (y * 2 + x) * 4;
      return Array.from(decoded!.frames[frame]!.rgba.slice(start, start + 4));
    };
    const red = [255, 0, 0, 255];
    const green = [0, 255, 0, 255];
    const blue = [0, 0, 255, 255];
    const clear = [0, 0, 0, 0];

    expect([pixel(0, 0, 0), pixel(0, 1, 0), pixel(0, 0, 1), pixel(0, 1, 1)]).toEqual([
      red,
      green,
      green,
      red,
    ]);
    expect(pixel(1, 1, 0)).toEqual(blue);
    expect(pixel(2, 0, 0)).toEqual(red);
    expect(pixel(2, 1, 0)).toEqual(clear);
    expect(pixel(2, 0, 1)).toEqual(blue);
    expect(pixel(2, 1, 1)).toEqual(red);
    expect(pixel(3, 0, 0)).toEqual(blue);
    expect(pixel(3, 1, 0)).toEqual(clear);
    expect(pixel(3, 0, 1)).toEqual(green);
    expect(pixel(3, 1, 1)).toEqual(red);

    const cached = getDecodedGif(bytes);
    expect(cached).toEqual(decoded);
    expect(getDecodedGif(bytes)).toBe(cached);
  });

  test("encodiert RGBA-Frames als PNG mit Stride und cached", () => {
    const rgba = Uint8Array.from([
      255, 0, 0, 255, 0, 0, 0, 0, 9, 9,
      0, 0, 255, 255, 0, 255, 0, 255, 8, 8,
    ]);
    const png = encodePngRgba(rgba, 2, 2, 10);
    expect(Array.from(png.slice(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(view.getUint32(16, false)).toBe(2);
    expect(view.getUint32(20, false)).toBe(2);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6);

    let offset = 8;
    let idat: Uint8Array | null = null;
    while (offset + 12 <= png.length) {
      const length = view.getUint32(offset, false);
      const type = Buffer.from(png.slice(offset + 4, offset + 8)).toString(
        "ascii",
      );
      if (type === "IDAT") {
        idat = png.slice(offset + 8, offset + 8 + length);
      }
      offset += 12 + length;
    }
    expect(idat).not.toBeNull();
    expect(Array.from(inflateSync(idat!))).toEqual([
      0, 255, 0, 0, 255, 0, 0, 0, 0,
      0, 0, 0, 255, 255, 0, 255, 0, 255,
    ]);
    expect(getPngForRgba(rgba, 2, 2, 10)).toBe(getPngForRgba(rgba, 2, 2, 10));
  });
});

describe("createOverlayOcclusionRegistry", () => {
  test("meldet nur echte Überdeckung und blendet das eigene Modal aus", () => {
    const registry = createOverlayOcclusionRegistry();
    const own = Symbol("own");
    const other = Symbol("other");
    const releaseOwn = registry.register(own, () => ({
      x: 10,
      y: 5,
      width: 20,
      height: 10,
    }));
    registry.register(other, () => ({ x: 40, y: 5, width: 10, height: 10 }));

    const insideOwn = { x: 12, y: 6, width: 4, height: 2 };
    expect(registry.isOccluded(insideOwn)).toBe(true);
    expect(registry.isOccluded(insideOwn, own)).toBe(false);
    expect(registry.isOccluded({ x: 35, y: 6, width: 2, height: 2 }, own)).toBe(
      false,
    );
    expect(registry.isOccluded({ x: 39, y: 6, width: 2, height: 2 }, own)).toBe(
      true,
    );

    releaseOwn();
    expect(registry.isOccluded(insideOwn)).toBe(false);
  });
});

describe("createItermImageEventHub", () => {
  test("bündelt Listener auf einen Renderer-Forwarder und räumt sie beim Dispose ab", () => {
    const renderer = new FakeRenderer();
    const hub = createItermImageEventHub(renderer);
    const calls: string[] = [];
    const first = () => calls.push("first");
    const second = () => calls.push("second");
    hub.on(CliRenderEvents.FRAME, first);
    hub.on(CliRenderEvents.FRAME, second);
    hub.on(CliRenderEvents.RESIZE, first);

    expect(renderer.listenerCount(CliRenderEvents.FRAME)).toBe(1);
    expect(renderer.listenerCount(CliRenderEvents.RESIZE)).toBe(1);
    renderer.emit(CliRenderEvents.FRAME);
    expect(calls).toEqual(["first", "second"]);

    hub.off(CliRenderEvents.FRAME, first);
    renderer.emit(CliRenderEvents.FRAME);
    expect(calls).toEqual(["first", "second", "second"]);

    hub.dispose();
    expect(renderer.listenerCount(CliRenderEvents.FRAME)).toBe(0);
    expect(renderer.listenerCount(CliRenderEvents.RESIZE)).toBe(0);
    renderer.emit(CliRenderEvents.RESIZE);
    expect(calls).toHaveLength(3);
  });
});


function fakeWriter() {
  const writes: string[] = [];
  return {
    writes,
    write(chunk: string) {
      writes.push(chunk);
      return true;
    },
  };
}

describe("Terminalhintergrund – Unterstützungserkennung", () => {
  test("akzeptiert unterstützte Windows-Terminals mit TTY", () => {
    expect(
      supportsTerminalBackground({
        platform: "win32",
        isTTY: true,
        env: { WT_SESSION: "session" },
      }),
    ).toBe(true);
    expect(
      supportsTerminalBackground({
        platform: "win32",
        isTTY: true,
        env: { TERM_PROGRAM: "vscode" },
      }),
    ).toBe(true);
    expect(
      supportsTerminalBackground({
        platform: "win32",
        isTTY: true,
        env: { TERM_PROGRAM: "Windows_Terminal" },
      }),
    ).toBe(true);
  });

  test("lehnt andere Plattformen, fehlende TTY, Multiplexer und Ghostty ab", () => {
    for (const context of [
      { platform: "linux", isTTY: true, env: { WT_SESSION: "session" } },
      { platform: "win32", isTTY: false, env: { WT_SESSION: "session" } },
      { platform: "win32", isTTY: true, env: { TERM_PROGRAM: "conhost" } },
      { platform: "win32", isTTY: true, env: { WT_SESSION: "session", TMUX: "1" } },
      {
        platform: "win32",
        isTTY: true,
        env: { WT_SESSION: "session", TERM_PROGRAM: "ghostty" },
      },
    ] as const) {
      expect(supportsTerminalBackground(context)).toBe(false);
    }
  });
});

describe("Terminalhintergrund – Controller", () => {
  test("setzt und entfernt den Hintergrund idempotent und bleibt ohne Support stumm", () => {
    const writer = fakeWriter();
    const controller = createTerminalBackgroundController({
      writer,
      supported: true,
    });
    expect(controller.current).toBeNull();

    controller.set(opencodeDark.background.base);
    controller.set("#0E0E10");
    expect(writer.writes).toEqual(["\x1b]11;rgb:0e/0e/10\x07"]);
    expect(controller.current).toBe("#0e0e10");

    controller.set(opencodeLight.background.base);
    expect(writer.writes).toHaveLength(2);

    controller.set("transparent");
    controller.reset();
    controller.reset();
    expect(writer.writes).toEqual([
      "\x1b]11;rgb:0e/0e/10\x07",
      "\x1b]11;rgb:f4/f4/f5\x07",
      OSC_RESET_BACKGROUND,
    ]);
    expect(controller.current).toBeNull();

    const unsupportedWriter = fakeWriter();
    const unsupported = createTerminalBackgroundController({
      writer: unsupportedWriter,
      supported: false,
    });
    unsupported.set("#0e0e10");
    unsupported.reset();
    expect(unsupportedWriter.writes).toEqual([]);
    expect(unsupported.current).toBeNull();
  });
});


describe("Renderer-Konfiguration", () => {
  test("rendert im Hauptscreen und überlässt Ctrl+C dem Quit-Pfad der App", () => {
    expect(APP_RENDERER_CONFIG.screenMode).toBe("main-screen");
    expect(APP_RENDERER_CONFIG.exitOnCtrlC).toBe(false);
    expect(APP_RENDERER_CONFIG.exitSignals).toEqual([]);
  });

  test("leitet Prozess-Signale an den Quit-Pfad der App statt an den Renderer", () => {
    const createRenderer = () => {
      const emitter = new EventEmitter() as EventEmitter & {
        destroy: () => void;
      };
      let destroys = 0;
      emitter.destroy = () => {
        destroys += 1;
        emitter.emit("destroy");
      };
      return { emitter, destroys: () => destroys };
    };

    const earlyTarget = new EventEmitter();
    const early = createRenderer();
    installQuitSignalHandlers({
      target: earlyTarget,
      renderer: early.emitter,
      getQuitHandler: () => null,
    });
    earlyTarget.emit("SIGTERM");
    expect(early.destroys()).toBe(1);
    expect(earlyTarget.listenerCount("SIGTERM")).toBe(0);

    const target = new EventEmitter();
    const renderer = createRenderer();
    let quitCalls = 0;
    installQuitSignalHandlers({
      target,
      renderer: renderer.emitter,
      getQuitHandler: () => () => {
        quitCalls += 1;
      },
    });
    target.emit("SIGINT");
    target.emit("SIGTERM");
    expect(quitCalls).toBe(1);
    expect(renderer.destroys()).toBe(0);
    renderer.emitter.emit("destroy");
    expect(target.listenerCount("SIGINT")).toBe(0);

    const hangupTarget = new EventEmitter();
    const hangupRenderer = createRenderer();
    let hangupQuits = 0;
    let hangupCalls = 0;
    installQuitSignalHandlers({
      target: hangupTarget,
      renderer: hangupRenderer.emitter,
      getQuitHandler: () => () => {
        hangupQuits += 1;
      },
      onHangup: () => {
        hangupCalls += 1;
      },
    });
    hangupTarget.emit("SIGHUP");
    expect(hangupCalls).toBe(1);
    expect(hangupQuits).toBe(0);
    expect(hangupRenderer.destroys()).toBe(0);
    hangupRenderer.emitter.emit("destroy");
    expect(hangupTarget.listenerCount("SIGHUP")).toBe(0);
  });

  test("erhöht das Listener-Limit des Renderers für viele UI-Hooks", () => {
    const emitter = new EventEmitter();
    applyRendererListenerLimit(emitter);
    expect(emitter.getMaxListeners()).toBe(RENDERER_MAX_LISTENERS);
    expect(RENDERER_MAX_LISTENERS).toBeGreaterThan(10);
  });

  test("setzt den Terminaltitel auf den App-Namen und ignoriert Fehler", () => {
    const titles: string[] = [];
    applyTerminalTitle({
      setTerminalTitle(title) {
        titles.push(title);
      },
    });
    expect(titles).toEqual([APP_TERMINAL_TITLE]);
    expect(APP_TERMINAL_TITLE).toBe("spinshell");
    expect(() =>
      applyTerminalTitle({
        setTerminalTitle() {
          throw new Error("kein TTY");
        },
      }),
    ).not.toThrow();
  });
});

describe("selectProfilePhoto", () => {
  test("bevorzugt fullphoto, ergänzt https und fällt sicher auf photourl zurück", () => {
    expect(
      selectProfilePhoto({
        photourl: "//cdn.example.com/alice.png",
        fullphoto: "//cdn.example.com/full.png",
      }),
    ).toBe("https://cdn.example.com/full.png");
    expect(
      selectProfilePhoto({
        photourl: "//cdn.example.com/alice.png",
        fullphoto: "javascript:alert(1)",
      }),
    ).toBe("https://cdn.example.com/alice.png");
    expect(
      selectProfilePhoto({ photourl: "file:///etc/passwd", fullphoto: "" }),
    ).toBeNull();
    for (const value of [
      "",
      "data:image/png;base64,AAAA",
      "javascript:alert(1)",
      "relative/path.png",
    ]) {
      expect(selectProfilePhoto({ photourl: value, fullphoto: "" })).toBeNull();
    }
  });
});

describe("profilePhotoSize", () => {
  test("skaliert mit der Sidebar-Breite und bleibt positiv", () => {
    expect(profilePhotoSize(27)).toEqual({ width: 27, height: 14 });
    expect(profilePhotoSize(15)).toEqual({ width: 15, height: 8 });
    expect(profilePhotoSize(24).width).toBeGreaterThan(
      profilePhotoSize(18).width,
    );
    for (const width of [1, 0, -5]) {
      expect(profilePhotoSize(width)).toEqual({ width: 1, height: 1 });
    }
    expect(profilePhotoSize(2.9)).toEqual({ width: 2, height: 1 });
  });
});

const FORBIDDEN_VARIATION = /[\uFE0E\uFE0F\u200D]/;

function expectSafePickerGlyph(glyph: string, label: string): void {
  expect(Array.from(glyph).length, label).toBe(1);
  expect(FORBIDDEN_VARIATION.test(glyph), label).toBe(false);
  expect(Bun.stringWidth(glyph), label).toBe(2);
}

describe("Smiley-Picker-Daten", () => {
  test("Emoji-Kategorien und Zuletzt-Kategorie sind eindeutig und sicher darstellbar", () => {
    for (const category of EMOJI_CATEGORIES) {
      expect(category.items.length).toBeGreaterThan(0);
      expect(new Set(category.items).size).toBe(category.items.length);
      for (const item of category.items) {
        expectSafePickerGlyph(item, `${category.id}:${item}`);
      }
      expectSafePickerGlyph(category.icon, category.id);
    }
    const ids = EMOJI_CATEGORIES.map((category) => category.id);
    expect(new Set(ids).size).toBe(ids.length);

    expectSafePickerGlyph(RECENT_ICON, "recent");
    expect(RECENT_EMOJI_LIMIT).toBeGreaterThan(0);
    const category = recentCategory(["😀"]);
    expect(category.id).toBe("recent");
    expect(category.icon).toBe(RECENT_ICON);
    expect(category.items).toEqual(["😀"]);
  });
});


const CLIENT_ID = "test-client-id";
const REDIRECT_URI = "http://127.0.0.1:8888/callback";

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
  test("erzwingt Loopback-Redirect, PKCE ohne Secret und prüft den Callback-State", () => {
    const verifier = generateCodeVerifier();
    expect(verifier).toHaveLength(43);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(
      codeChallengeS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    ).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    const state = generateState();
    expect(state.length).toBeGreaterThanOrEqual(32);
    expect(state).toMatch(/^[A-Za-z0-9_-]+$/);

    expect(normalizeSpotifyRedirectUri(DEFAULT_SPOTIFY_REDIRECT_URI)).toBe(
      "http://127.0.0.1:8888/callback",
    );
    expect(normalizeSpotifyRedirectUri("http://[::1]:8888/callback")).toBe(
      "http://[::1]:8888/callback",
    );
    for (const value of [
      "https://127.0.0.1:8888/callback",
      "http://localhost:8888/callback",
      "http://127.0.0.1/callback",
      "http://user:pass@127.0.0.1:8888/callback",
      "http://127.0.0.1:8888/callback?x=1",
      "http://127.0.0.1:8888/callback#frag",
    ]) {
      expectSyncCode(
        () => normalizeSpotifyRedirectUri(value),
        "redirect-invalid",
      );
    }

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

    expect(
      parseSpotifyCallback(
        "http://127.0.0.1:8888/callback?code=code-1&state=state-1",
        "state-1",
      ),
    ).toBe("code-1");
    expectSyncCode(
      () =>
        parseSpotifyCallback(
          "http://127.0.0.1:8888/callback?code=code-1&state=wrong",
          "state-1",
        ),
      "callback-failed",
    );
    expectSyncCode(
      () =>
        parseSpotifyCallback(
          "http://127.0.0.1:8888/callback?error=access_denied&state=state-1",
          "state-1",
        ),
      "auth-denied",
    );
  });

  test("bevorzugt Options-/Umgebungs-Client-ID vor der eingebetteten Build-ID", () => {
    expect(
      resolveSpotifyClientId(
        { clientId: "  explicit  ", env: { SPOTIFY_CLIENT_ID: "env" } },
        "embedded",
      ),
    ).toBe("explicit");
    expect(
      resolveSpotifyClientId(
        { env: { SPOTIFY_CLIENT_ID: "  env  " } },
        "embedded",
      ),
    ).toBe("env");
    expect(
      resolveSpotifyClientId(
        { env: { SPOTIFY_CLIENT_ID: "   " } },
        "  embedded  ",
      ),
    ).toBe("embedded");
    expectSyncCode(
      () => resolveSpotifyClientId({ env: {} }, "   "),
      "not-configured",
    );
  });
});

describe("Spotify Now-Playing – Antwort-Parsing", () => {
  test("bildet Track/Episode ab und lehnt ungültige Antworten ab", () => {
    expect(parseCurrentlyPlaying(trackPayload())).toEqual({
      title: "Song Title",
      artist: "Artist A, Artist B",
      paused: false,
    });
    expect(
      parseCurrentlyPlaying(
        trackPayload({
          is_playing: false,
          item: {
            type: "track",
            name: "  Solo  ",
            artists: [{ name: "  " }, { name: "Nur Einer" }, {}],
          },
        }),
      ),
    ).toEqual({ title: "Solo", artist: "Nur Einer", paused: true });
    expect(
      parseCurrentlyPlaying({
        is_playing: true,
        item: {
          type: "episode",
          name: "Folge 1",
          show: { name: "Mein Podcast" },
        },
      }),
    ).toEqual({ title: "Folge 1", artist: "Mein Podcast", paused: false });
    expect(parseCurrentlyPlaying({ item: null })).toBeNull();

    for (const payload of [
      null,
      {},
      { is_playing: true },
      { item: "x", is_playing: true },
      { item: { type: "ad", name: "Werbung" }, is_playing: true },
      { item: { type: "track", name: "Titel" }, is_playing: "yes" },
    ]) {
      expectSyncCode(() => parseCurrentlyPlaying(payload), "invalid-response");
    }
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
    const badRedirect = createSpotifyNowPlayingService({
      env: {},
      clientId: CLIENT_ID,
      redirectUri: "http://localhost:8888/callback",
      fetchImpl: (() => {
        fetched += 1;
        return Promise.resolve(new Response());
      }) as unknown as typeof fetch,
      authorize: async () => {
        authorized += 1;
        return "code";
      },
    });
    await expectCode(badRedirect.login(), "redirect-invalid");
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
      redirectUri: REDIRECT_URI,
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
    const authorizeUrl = new URL(seen!.authorizeUrl);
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
      redirectUri: REDIRECT_URI,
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
      redirectUri: REDIRECT_URI,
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
      redirectUri: REDIRECT_URI,
      tokenStore: failedStore,
      fetchImpl: failed.fetchImpl,
      authorize: async () => "code",
    });
    await expectCode(failedService.login(), "auth-failed");
    expect(failed.calls).toHaveLength(1);
    expect(failedStore.load()).toBeNull();
  });
});

describe("Spotify Now-Playing – Feedback-Abbildung", () => {
  test("bildet Argumente, Wiedergabe, Aktionen und Fehler auf lokalisierte Meldungen ab", () => {
    expect(parseNowPlayingArgs([])).toBe("show");
    expect(parseNowPlayingArgs(["LOGIN"])).toBe("login");
    expect(parseNowPlayingArgs([" logout "])).toBe("logout");
    expect(parseNowPlayingArgs(["foo"])).toBeNull();
    expect(parseNowPlayingArgs(["login", "extra"])).toBeNull();

    expect(
      playbackFeedback({ title: "Song", artist: "Artist", paused: false }),
    ).toEqual({
      key: "command.np.playing",
      params: { title: "Song", artist: "Artist" },
      tone: "success",
    });
    expect(
      playbackFeedback({ title: "Song", artist: "", paused: true }),
    ).toEqual({
      key: "command.np.pausedNoArtist",
      params: { title: "Song" },
      tone: "info",
    });
    expect(playbackFeedback(null)).toEqual({
      key: "command.np.nothingPlaying",
      tone: "info",
    });
    expect(nowPlayingPendingFeedback("login")).toEqual({
      key: "command.np.loginPending",
      tone: "info",
    });
    expect(nowPlayingActionFeedback("logout")).toEqual({
      key: "command.np.loggedOut",
      tone: "success",
    });
    expect(nowPlayingResultFeedback("logout", null)).toEqual({
      key: "command.np.loggedOut",
      tone: "success",
    });

    const expected: Array<[SpotifyNowPlayingErrorCode, TranslationKey]> = [
      ["not-configured", "command.np.error.notConfigured"],
      ["reauth-required", "command.np.error.reauthRequired"],
      ["rate-limited", "command.np.error.rateLimited"],
      ["timeout", "command.np.error.timeout"],
    ];
    for (const [code, key] of expected) {
      const feedback = nowPlayingErrorFeedback(
        new SpotifyNowPlayingError(code),
      );
      expect(feedback).toEqual({ key, tone: "error" });
      expect(tKey(key as Parameters<typeof tKey>[0])).not.toBe(key);
    }
    const unknown = nowPlayingErrorFeedback(new Error("secret-token"));
    expect(unknown).toEqual({ key: "command.np.error.http", tone: "error" });
    expect(tKey(unknown.key as Parameters<typeof tKey>[0])).not.toContain(
      "secret-token",
    );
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

  test("Service integriert den Datei-Store für Login, Abruf und Logout", async () => {
    const dir = makeTempDir();
    const path = join(dir, "spotify-token.json");
    const store = createFileSpotifyTokenStore(path);
    let mode: "token" | "current" = "token";
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (mode === "token") {
        expect(url).toBe("https://accounts.spotify.com/api/token");
        return new Response(
          JSON.stringify({
            access_token: "file-access",
            refresh_token: "file-refresh",
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      expect(url).toContain("/me/player/currently-playing");
      return new Response(
        JSON.stringify({
          is_playing: true,
          item: {
            type: "track",
            name: "File Song",
            artists: [{ name: "File Artist" }],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const service = createSpotifyNowPlayingService({
      env: {},
      clientId: "file-client",
      redirectUri: "http://127.0.0.1:8888/callback",
      tokenStore: store,
      fetchImpl,
      now: () => 1_000,
      authorize: async () => "file-code",
    });
    await service.login();
    expect(existsSync(path)).toBe(true);
    expect(store.load()).toEqual({
      accessToken: "file-access",
      refreshToken: "file-refresh",
      expiresAt: 3_601_000,
    });
    mode = "current";
    expect(await service.current()).toEqual({
      title: "File Song",
      artist: "File Artist",
      paused: false,
    });
    await service.logout();
    expect(existsSync(path)).toBe(false);
    expect(store.load()).toBeNull();
  });
});
