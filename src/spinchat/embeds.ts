// youtube-/spotify-links erkennen und vorschaudaten abrufen: framework-unabhaengiger
// parser, extraktion aus nachrichtentext, normalisierung und abgesicherter http-abruf
// (nur http(s), timeout, groessenlimit, abbrechen, keine retries). vorschau nutzt nur
// oeffentliche endpunkte (youtube oembed, spotify-embed-seite) ohne zugangsdaten/geheimnisse.

export type EmbedProvider = "youtube" | "spotify";
export type SpotifyEmbedType = "track" | "album" | "playlist" | "artist";

export interface YouTubeEmbedLink {
  provider: "youtube";
  videoId: string;
  url: string;
  embedUrl: string;
}

export interface SpotifyEmbedLink {
  provider: "spotify";
  type: SpotifyEmbedType;
  id: string;
  url: string;
  embedUrl: string;
}

export type EmbedLink = YouTubeEmbedLink | SpotifyEmbedLink;

export interface YouTubePreview {
  provider: "youtube";
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  url: string;
  embedUrl: string;
}

export interface SpotifyPreview {
  provider: "spotify";
  type: SpotifyEmbedType;
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  artworkUrl: string;
  url: string;
  embedUrl: string;
}

export type EmbedPreview = YouTubePreview | SpotifyPreview;

export type EmbedPreviewErrorCode =
  | "invalid-url"
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "invalid-response"
  | "too-large"
  | "empty"
  | "aborted";

export class EmbedPreviewError extends Error {
  readonly code: EmbedPreviewErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: EmbedPreviewErrorCode, options?: { httpStatus?: number }) {
    super(
      `Embed preview request failed (${code}${
        options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""
      })`,
    );
    this.name = "EmbedPreviewError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export const EMBED_PREVIEW_TIMEOUT_MS = 6_000;
export const EMBED_PREVIEW_MAX_BYTES = 1024 * 1024;

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_ID_PATTERN = /^[A-Za-z0-9]+$/;
const SPOTIFY_TYPES: ReadonlySet<string> = new Set([
  "track",
  "album",
  "playlist",
  "artist",
]);
const YOUTUBE_HOSTS: ReadonlySet<string> = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);
const SPOTIFY_HOST = "open.spotify.com";

const YOUTUBE_WATCH_BASE = "https://www.youtube.com/watch?v=";
const YOUTUBE_EMBED_BASE = "https://www.youtube.com/embed/";
const YOUTUBE_THUMBNAIL_BASE = "https://i.ytimg.com/vi/";
const SPOTIFY_WEB_BASE = "https://open.spotify.com/";
const SPOTIFY_EMBED_BASE = "https://open.spotify.com/embed/";


function parseUrlInput(raw: string): URL | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  let candidate = trimmed;
  if (candidate.startsWith("//")) {
    candidate = `https:${candidate}`;
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    if (!/^https?:\/\//i.test(candidate)) return null;
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    return null;
  } else {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.hostname.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function pathSegments(parsed: URL): string[] {
  return parsed.pathname.split("/").filter((segment) => segment.length > 0);
}

export function parseYouTubeEmbedLink(input: string): YouTubeEmbedLink | null {
  const parsed = parseUrlInput(input);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  const segments = pathSegments(parsed);
  let videoId: string | null = null;

  if (host === "youtu.be") {
    if (segments.length === 1) {
      const candidate = segments[0]!;
      if (YOUTUBE_ID_PATTERN.test(candidate)) videoId = candidate;
    }
  } else if (YOUTUBE_HOSTS.has(host)) {
    const first = segments[0];
    if (first === "watch" && segments.length === 1) {
      const candidate = parsed.searchParams.get("v");
      if (candidate !== null && YOUTUBE_ID_PATTERN.test(candidate)) {
        videoId = candidate;
      }
    } else if (
      (first === "shorts" || first === "embed" || first === "v") &&
      segments.length === 2
    ) {
      const candidate = segments[1]!;
      if (YOUTUBE_ID_PATTERN.test(candidate)) videoId = candidate;
    }
  }

  if (!videoId) return null;
  return {
    provider: "youtube",
    videoId,
    url: `${YOUTUBE_WATCH_BASE}${videoId}`,
    embedUrl: `${YOUTUBE_EMBED_BASE}${videoId}`,
  };
}

export function parseSpotifyEmbedLink(input: string): SpotifyEmbedLink | null {
  const parsed = parseUrlInput(input);
  if (!parsed) return null;
  if (parsed.hostname.toLowerCase() !== SPOTIFY_HOST) return null;
  let segments = pathSegments(parsed);
  if (segments.length > 0 && /^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(segments[0]!)) {
    segments = segments.slice(1);
  }
  if (segments.length !== 2) return null;
  const type = segments[0]!;
  const id = segments[1]!;
  if (!SPOTIFY_TYPES.has(type) || !SPOTIFY_ID_PATTERN.test(id)) return null;
  const spotifyType = type as SpotifyEmbedType;
  return {
    provider: "spotify",
    type: spotifyType,
    id,
    url: `${SPOTIFY_WEB_BASE}${spotifyType}/${id}`,
    embedUrl: `${SPOTIFY_EMBED_BASE}${spotifyType}/${id}`,
  };
}

export function parseEmbedUrl(input: string): EmbedLink | null {
  return parseYouTubeEmbedLink(input) ?? parseSpotifyEmbedLink(input);
}

export function embedLinkKey(link: EmbedLink): string {
  return link.url;
}

const EMBED_URL_CANDIDATE =
  /(?:https?:\/\/|\/\/)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*(?:youtube\.com|youtu\.be|open\.spotify\.com)(?::\d+)?(?:[/?#][^\s<>"'`]*)?/gi;

const TRAILING_URL_PUNCTUATION = /[.,;:!?)\]}>'"“”‘’„‚»«…]+$/u;
const BOUNDARY_REJECT_BEFORE = /[A-Za-z0-9_.\-/@=?&%:#]/;

// ersten unterstuetzten link im text suchen: kandidaten nur an wortgrenzen (keine
// eingebetteten/aehnlichen hosts, keine verschachtelten urls in pfad/query) und ohne
// nachfolgende interpunktion.
export function extractEmbedLink(text: string): EmbedLink | null {
  if (!text) return null;
  const pattern = new RegExp(EMBED_URL_CANDIDATE.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match[0].length === 0) {
      pattern.lastIndex += 1;
      continue;
    }
    const start = match.index;
    if (start > 0) {
      const before = text[start - 1]!;
      if (BOUNDARY_REJECT_BEFORE.test(before)) continue;
    }
    const trimmed = match[0].replace(TRAILING_URL_PUNCTUATION, "");
    if (trimmed.length === 0) continue;
    const link = parseEmbedUrl(trimmed);
    if (link) return link;
  }
  return null;
}


const HTML_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  copy: "©",
  reg: "®",
  trade: "™",
};

export function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi,
    (entity, body: string) => {
      if (body.startsWith("#")) {
        const hex = body[1] === "x" || body[1] === "X";
        const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
        if (
          !Number.isFinite(codePoint) ||
          codePoint <= 0 ||
          codePoint > 0x10ffff
        ) {
          return entity;
        }
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return entity;
        }
      }
      return HTML_ENTITIES[body.toLowerCase()] ?? entity;
    },
  );
}

function normalizeText(value: string): string {
  return decodeHtmlEntities(value)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const candidate = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export function cleanYouTubeAuthor(raw: string): string {
  let value = normalizeText(raw);
  value = value.replace(/\s*-\s*topic$/i, "");
  value = value.replace(/vevo/gi, "");
  return value.replace(/\s+/g, " ").trim();
}

export function formatEmbedDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return "";
  const totalSeconds = Math.floor(durationMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}


function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function defaultYouTubeThumbnail(videoId: string): string {
  return `${YOUTUBE_THUMBNAIL_BASE}${videoId}/hqdefault.jpg`;
}

function normalizeYouTubePreview(
  data: unknown,
  link: YouTubeEmbedLink,
): YouTubePreview {
  const record = asRecord(data);
  if (!record) throw new EmbedPreviewError("invalid-response");
  const rawTitle = typeof record.title === "string" ? record.title : "";
  const title = normalizeText(rawTitle);
  if (title.length === 0) throw new EmbedPreviewError("invalid-response");
  const author =
    typeof record.author_name === "string"
      ? cleanYouTubeAuthor(record.author_name)
      : "";
  const rawThumbnail =
    typeof record.thumbnail_url === "string"
      ? normalizeHttpUrl(record.thumbnail_url)
      : null;
  const thumbnailUrl =
    rawThumbnail ?? defaultYouTubeThumbnail(link.videoId);
  return {
    provider: "youtube",
    videoId: link.videoId,
    title,
    author,
    thumbnailUrl,
    url: link.url,
    embedUrl: link.embedUrl,
  };
}

interface SpotifyArtworkCandidate {
  url: string;
  size: number | null;
}

function positiveNumber(value: unknown): number | null {
  const number =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim().length > 0
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(number) && number > 0 ? number : null;
}

function artworkSize(record: Record<string, unknown>): number | null {
  for (const key of ["width", "maxWidth", "height", "maxHeight"] as const) {
    const size = positiveNumber(record[key]);
    if (size !== null) return size;
  }
  return null;
}

function collectSpotifyArtworkCandidates(
  entity: Record<string, unknown>,
): SpotifyArtworkCandidate[] {
  const candidates: SpotifyArtworkCandidate[] = [];
  const visit = (value: unknown): void => {
    if (value === null || value === undefined) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    const record = asRecord(value);
    if (!record) return;
    const rawUrl =
      typeof record.url === "string"
        ? record.url
        : typeof record.uri === "string"
          ? record.uri
          : "";
    if (rawUrl.length > 0) {
      const url = normalizeHttpUrl(rawUrl);
      if (url) {
        candidates.push({ url, size: artworkSize(record) });
      }
    }
  };
  const visualIdentity = asRecord(entity.visualIdentity);
  if (visualIdentity) visit(visualIdentity.image);
  const coverArt = asRecord(entity.coverArt);
  if (coverArt) visit(coverArt.sources);
  return candidates;
}

function pickSpotifyArtwork(entity: Record<string, unknown>): string {
  const candidates = collectSpotifyArtworkCandidates(entity);
  if (candidates.length === 0) return "";
  const sized = candidates.filter(
    (candidate): candidate is SpotifyArtworkCandidate & { size: number } =>
      candidate.size !== null,
  );
  const pool = sized.length > 0 ? sized : candidates;
  let best = pool[0]!;
  let bestDistance = best.size !== null ? Math.abs(best.size - 300) : Infinity;
  for (const candidate of pool.slice(1)) {
    if (candidate.size === null) continue;
    const distance = Math.abs(candidate.size - 300);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best.url;
}

function spotifyArtists(entity: Record<string, unknown>): string {
  const artists = entity.artists;
  if (!Array.isArray(artists)) return "";
  const names: string[] = [];
  for (const item of artists) {
    if (typeof item === "string") {
      const name = normalizeText(item);
      if (name.length > 0) names.push(name);
      continue;
    }
    const record = asRecord(item);
    if (!record || typeof record.name !== "string") continue;
    const name = normalizeText(record.name);
    if (name.length > 0) names.push(name);
  }
  return names.join(", ");
}

function spotifyTrackAlbum(entity: Record<string, unknown>): string {
  for (const key of ["album", "albumOfTrack"]) {
    const value = entity[key];
    if (typeof value === "string") {
      const name = normalizeText(value);
      if (name.length > 0) return name;
      continue;
    }
    const record = asRecord(value);
    if (!record) continue;
    const raw =
      typeof record.name === "string"
        ? record.name
        : typeof record.title === "string"
          ? record.title
          : "";
    const name = normalizeText(raw);
    if (name.length > 0) return name;
  }
  return "";
}

function spotifySubtitle(entity: Record<string, unknown>): string {
  return typeof entity.subtitle === "string"
    ? normalizeText(entity.subtitle)
    : "";
}

function spotifyEntityFromHtml(html: string): Record<string, unknown> | null {
  const match =
    /<script\b[^>]*\bid\s*=\s*["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(
      html,
    );
  if (!match) return null;
  try {
    const data = JSON.parse(match[1]!) as unknown;
    const root = asRecord(data);
    const props = asRecord(root?.props);
    const pageProps = asRecord(props?.pageProps);
    const state = asRecord(pageProps?.state);
    const pageData = asRecord(state?.data);
    return asRecord(pageData?.entity);
  } catch {
    return null;
  }
}

function spotifyHtmlTitle(html: string): string {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!match) return "";
  return normalizeText(match[1]!)
    .replace(/\s*[|–—-]\s*Spotify\b.*$/i, "")
    .trim();
}

function normalizeSpotifyPreview(
  html: string,
  link: SpotifyEmbedLink,
): SpotifyPreview {
  const entity = spotifyEntityFromHtml(html);
  let title = "";
  if (entity) {
    const rawName =
      typeof entity.name === "string"
        ? entity.name
        : typeof entity.title === "string"
          ? entity.title
          : "";
    title = normalizeText(rawName);
  }
  if (title.length === 0) title = spotifyHtmlTitle(html);
  if (title.length === 0) throw new EmbedPreviewError("invalid-response");

  let artist = "";
  let album = "";
  let durationMs = 0;
  let artworkUrl = "";
  if (entity) {
    artworkUrl = pickSpotifyArtwork(entity);
    if (link.type === "track") {
      artist = spotifyArtists(entity);
      album = spotifyTrackAlbum(entity);
      const duration = positiveNumber(entity.duration);
      if (duration !== null) durationMs = Math.trunc(duration);
    } else if (link.type === "album" || link.type === "playlist") {
      artist = spotifySubtitle(entity);
    }
  }

  return {
    provider: "spotify",
    type: link.type,
    id: link.id,
    title,
    artist,
    album,
    durationMs,
    artworkUrl,
    url: link.url,
    embedUrl: link.embedUrl,
  };
}


export interface FetchEmbedPreviewOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  signal?: AbortSignal;
}

function awaitWithSignal<T>(
  promise: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) {
    void promise.catch(() => {});
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function readLimitedBytes(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const body = response.body;
  if (!body) {
    const buffer = new Uint8Array(
      await awaitWithSignal(response.arrayBuffer(), signal),
    );
    if (buffer.byteLength > maxBytes) {
      throw new EmbedPreviewError("too-large");
    }
    return buffer;
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await awaitWithSignal(reader.read(), signal);
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
        }
        throw new EmbedPreviewError("too-large");
      }
      chunks.push(value);
    }
  } finally {
    if (signal.aborted) {
      void reader.cancel().catch(() => {});
    }
    try {
      reader.releaseLock();
    } catch {
    }
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function fetchEmbedText(
  url: string,
  accept: string,
  options: FetchEmbedPreviewOptions,
): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new EmbedPreviewError("invalid-url");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new EmbedPreviewError("invalid-url");
  }

  const externalSignal = options.signal;
  if (externalSignal?.aborted) throw new EmbedPreviewError("aborted");

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? EMBED_PREVIEW_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? EMBED_PREVIEW_MAX_BYTES;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const abortError = (): EmbedPreviewError => {
    if (externalSignal?.aborted) return new EmbedPreviewError("aborted");
    if (timedOut) return new EmbedPreviewError("timeout");
    return new EmbedPreviewError("aborted");
  };

  try {
    let response: Response;
    try {
      response = await awaitWithSignal(
        Promise.resolve().then(() =>
          fetchImpl(parsed.toString(), {
            method: "GET",
            headers: { Accept: accept },
            signal: controller.signal,
          }),
        ),
        controller.signal,
      );
    } catch {
      if (externalSignal?.aborted || timedOut) throw abortError();
      throw new EmbedPreviewError("network");
    }

    if (!response.ok) {
      const code: EmbedPreviewErrorCode =
        response.status === 429
          ? "rate-limited"
          : response.status >= 500
            ? "server-error"
            : "http";
      try {
        await response.body?.cancel();
      } catch {
      }
      throw new EmbedPreviewError(code, { httpStatus: response.status });
    }

    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {
      }
      throw new EmbedPreviewError("too-large");
    }

    let bytes: Uint8Array;
    try {
      bytes = await readLimitedBytes(response, maxBytes, controller.signal);
    } catch (error) {
      if (error instanceof EmbedPreviewError) throw error;
      if (externalSignal?.aborted || timedOut) throw abortError();
      throw new EmbedPreviewError("network");
    }
    if (bytes.byteLength === 0) throw new EmbedPreviewError("empty");
    try {
      return new TextDecoder().decode(bytes);
    } catch {
      throw new EmbedPreviewError("invalid-response");
    }
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function fetchEmbedPreview(
  link: EmbedLink,
  options: FetchEmbedPreviewOptions = {},
): Promise<EmbedPreview> {
  if (link.provider === "youtube") {
    const oembedUrl =
      `https://www.youtube.com/oembed?url=${encodeURIComponent(link.url)}` +
      "&format=json";
    const text = await fetchEmbedText(oembedUrl, "application/json", options);
    let data: unknown;
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      throw new EmbedPreviewError("invalid-response");
    }
    return normalizeYouTubePreview(data, link);
  }

  const html = await fetchEmbedText(link.embedUrl, "text/html", options);
  return normalizeSpotifyPreview(html, link);
}
