// iterm2-inline-bilder (osc 1337) fuer profilbilder und embed-artwork:
// bilder gehen an einen unsichtbaren marker-slot; ein rasterwechsel (leerzeichen ->
// geschuetztes leerzeichen) erzeugt unsichtbare zell-diffs, die das terminal das alte
// bild verwerfen lassen, danach folgt die neue sequenz verzoegert. nur das gewaehlte
// protokoll (sixel/kitty nativ oder osc 1337) nutzen, kein fallback; bausteine:
// erkennung, encoder, foto-abruf und overlay-controller.

import { CliRenderEvents } from "@opentui/core";

export const ITERM_IMAGE_WRITE_DELAY_MS = 50;
export const ITERM_IMAGE_SETTLE_DELAY_MS = 120;
export const ITERM_IMAGE_RETRY_DELAY_MS = 25;
export const ITERM_IMAGE_MAX_WRITE_ATTEMPTS = 80;

export const PROFILE_PHOTO_TIMEOUT_MS = 15_000;
export const PROFILE_PHOTO_MAX_BYTES = 4 * 1024 * 1024;

// base64 erst beim tatsaechlichen schreiben erzeugen und pro bildbytes teilen: gleiche
// bilder nutzen denselben string, nie sichtbare bilder halten keinen base64-string;
// die weakmap gibt ihn automatisch frei, sobald die bytes nicht mehr referenziert sind.
const base64ImageCache = new WeakMap<Uint8Array, string>();

function encodeBase64Image(image: Uint8Array): string {
  let encoded = base64ImageCache.get(image);
  if (encoded === undefined) {
    encoded = Buffer.from(
      image.buffer,
      image.byteOffset,
      image.byteLength,
    ).toString("base64");
    base64ImageCache.set(image, encoded);
  }
  return encoded;
}


export interface ItermImageNativeSession {
  write(bytes: Uint8Array): boolean;
}

export function getItermImageNativeSession(
  renderer: unknown,
): ItermImageNativeSession | null {
  const session = (renderer as { nativeSession?: unknown } | null)
    ?.nativeSession;
  if (
    session &&
    typeof (session as { write?: unknown }).write === "function"
  ) {
    return session as ItermImageNativeSession;
  }
  return null;
}


export interface ItermImageDimensions {
  width: number;
  height: number;
}

export interface ItermImageCellSize {
  width: number;
  height: number;
}

export type ItermImageFit = "width" | "height";

export interface ItermImageFitResult {
  fit: ItermImageFit;
  width: number;
  height: number;
}

const DEFAULT_CELL_SIZE: Readonly<ItermImageCellSize> = { width: 1, height: 2 };

function validImageDimensions(
  width: number,
  height: number,
): ItermImageDimensions | null {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 0x7fffffff ||
    height > 0x7fffffff
  ) {
    return null;
  }
  return { width, height };
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function readI32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]! |
    (bytes[offset + 1]! << 8) |
    (bytes[offset + 2]! << 16) |
    (bytes[offset + 3]! << 24)
  );
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let text = "";
  for (let index = 0; index < length; index += 1) {
    text += String.fromCharCode(bytes[offset + index]!);
  }
  return text;
}

function readPngDimensions(bytes: Uint8Array): ItermImageDimensions | null {
  if (bytes.length < 24) return null;
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let index = 0; index < signature.length; index += 1) {
    if (bytes[index] !== signature[index]) return null;
  }
  if (readU32BE(bytes, 8) !== 13 || asciiAt(bytes, 12, 4) !== "IHDR") {
    return null;
  }
  return validImageDimensions(readU32BE(bytes, 16), readU32BE(bytes, 20));
}

function readGifDimensions(bytes: Uint8Array): ItermImageDimensions | null {
  if (bytes.length < 10) return null;
  const signature = asciiAt(bytes, 0, 6);
  if (signature !== "GIF87a" && signature !== "GIF89a") return null;
  return validImageDimensions(readU16LE(bytes, 6), readU16LE(bytes, 8));
}

function isJpegStartOfFrame(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function readJpegDimensions(bytes: Uint8Array): ItermImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset]!;
    offset += 1;
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = readU16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      return null;
    }
    if (isJpegStartOfFrame(marker)) {
      if (segmentLength < 7) return null;
      const height = readU16BE(bytes, offset + 3);
      const width = readU16BE(bytes, offset + 5);
      return validImageDimensions(width, height);
    }
    offset += segmentLength;
  }
  return null;
}

function readWebpDimensions(bytes: Uint8Array): ItermImageDimensions | null {
  if (bytes.length < 20) return null;
  if (asciiAt(bytes, 0, 4) !== "RIFF" || asciiAt(bytes, 8, 4) !== "WEBP") {
    return null;
  }
  const fourcc = asciiAt(bytes, 12, 4);
  const chunkSize = readU32LE(bytes, 16);
  const dataOffset = 20;
  if (chunkSize > bytes.length - dataOffset) return null;

  if (fourcc === "VP8 ") {
    if (chunkSize < 10) return null;
    if (
      bytes[dataOffset + 3] !== 0x9d ||
      bytes[dataOffset + 4] !== 0x01 ||
      bytes[dataOffset + 5] !== 0x2a
    ) {
      return null;
    }
    return validImageDimensions(
      readU16LE(bytes, dataOffset + 6) & 0x3fff,
      readU16LE(bytes, dataOffset + 8) & 0x3fff,
    );
  }

  if (fourcc === "VP8L") {
    if (chunkSize < 5 || bytes[dataOffset] !== 0x2f) return null;
    const bits = readU32LE(bytes, dataOffset + 1);
    return validImageDimensions(
      (bits & 0x3fff) + 1,
      ((bits >>> 14) & 0x3fff) + 1,
    );
  }

  if (fourcc === "VP8X") {
    if (chunkSize < 10) return null;
    const width =
      1 +
      (bytes[dataOffset + 4]! |
        (bytes[dataOffset + 5]! << 8) |
        (bytes[dataOffset + 6]! << 16));
    const height =
      1 +
      (bytes[dataOffset + 7]! |
        (bytes[dataOffset + 8]! << 8) |
        (bytes[dataOffset + 9]! << 16));
    return validImageDimensions(width, height);
  }

  return null;
}

function readBmpDimensions(bytes: Uint8Array): ItermImageDimensions | null {
  if (bytes.length < 26 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    return null;
  }
  const dibSize = readU32LE(bytes, 14);
  if (dibSize === 12) {
    return validImageDimensions(readU16LE(bytes, 18), readU16LE(bytes, 20));
  }
  if (dibSize >= 40) {
    const width = readI32LE(bytes, 18);
    const height = readI32LE(bytes, 22);
    return validImageDimensions(width, Math.abs(height));
  }
  return null;
}

export function readImageDimensions(
  bytes: Uint8Array | null | undefined,
): ItermImageDimensions | null {
  if (!bytes || bytes.byteLength < 2) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return readPngDimensions(bytes);
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return readGifDimensions(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return readJpegDimensions(bytes);
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45
  ) {
    return readWebpDimensions(bytes);
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return readBmpDimensions(bytes);
  return null;
}

function normalizeCellSize(
  cellSize: ItermImageCellSize | null | undefined,
): ItermImageCellSize {
  if (
    !cellSize ||
    !Number.isFinite(cellSize.width) ||
    !Number.isFinite(cellSize.height) ||
    cellSize.width < 1 ||
    cellSize.height < 1
  ) {
    return { ...DEFAULT_CELL_SIZE };
  }
  return {
    width: Math.max(1, Math.trunc(cellSize.width)),
    height: Math.max(1, Math.trunc(cellSize.height)),
  };
}

export function cellSizeFromResolution(source: {
  readonly width: number;
  readonly height: number;
  readonly resolution?: { readonly width: number; readonly height: number } | null;
} | null | undefined): ItermImageCellSize {
  const resolution = source?.resolution;
  if (
    !source ||
    !resolution ||
    ![source.width, source.height, resolution.width, resolution.height].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  ) {
    return { ...DEFAULT_CELL_SIZE };
  }
  const width = Math.floor(resolution.width / source.width);
  const height = Math.floor(resolution.height / source.height);
  if (width < 1 || height < 1) return { ...DEFAULT_CELL_SIZE };
  return { width, height };
}

export function fitItermImageSize(
  image: ItermImageDimensions | null | undefined,
  availableWidth: number,
  maxHeight: number,
  cellSize?: ItermImageCellSize | null,
): ItermImageFitResult | null {
  if (
    !image ||
    !Number.isFinite(image.width) ||
    !Number.isFinite(image.height) ||
    image.width <= 0 ||
    image.height <= 0
  ) {
    return null;
  }
  const maxWidth = Math.trunc(availableWidth);
  const maxRows = Math.trunc(maxHeight);
  if (
    !Number.isFinite(maxWidth) ||
    !Number.isFinite(maxRows) ||
    maxWidth < 1 ||
    maxRows < 1
  ) {
    return null;
  }
  const cell = normalizeCellSize(cellSize);
  const aspect = Math.fround(image.width / image.height);

  const widthPx = maxWidth * cell.width;
  const heightPxAtFullWidth = Math.trunc(Math.fround(widthPx / aspect));
  const rowsAtFullWidth = Math.max(
    1,
    Math.ceil(heightPxAtFullWidth / cell.height),
  );
  if (rowsAtFullWidth <= maxRows) {
    return { fit: "width", width: maxWidth, height: rowsAtFullWidth };
  }

  const heightPx = maxRows * cell.height;
  const widthPxAtFullHeight = Math.trunc(Math.fround(heightPx * aspect));
  const colsAtFullHeight = Math.min(
    maxWidth,
    Math.max(1, Math.ceil(widthPxAtFullHeight / cell.width)),
  );
  return { fit: "height", width: colsAtFullHeight, height: maxRows };
}


export interface ItermImageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ItermImageCursorState {
  x: number;
  y: number;
  visible: boolean;
}

function encodeItermCursorRestore(
  cursor: ItermImageCursorState | null | undefined,
): string | null {
  if (!cursor) return null;
  if (!Number.isFinite(cursor.x) || !Number.isFinite(cursor.y)) return null;
  const x = Math.max(1, Math.trunc(cursor.x));
  const y = Math.max(1, Math.trunc(cursor.y));
  return (
    `\x1b[${y};${x}H` +
    (cursor.visible ? "\x1b[?25h" : "\x1b[?25l")
  );
}

export interface ItermImageTarget extends ItermImageRect {
  fit: ItermImageFit;
  background: string;
}

export interface OverlaySlotGeometry extends ItermImageRect {
  isDestroyed?: boolean;
}

export interface OverlayViewportGeometry extends ItermImageRect {
  isDestroyed?: boolean;
}

export interface ResolveItermImageTargetOptions {
  slot: OverlaySlotGeometry | null | undefined;
  viewport: OverlayViewportGeometry | null | undefined;
  terminalWidth: number;
  terminalHeight: number;
  fit: ItermImageFit;
  background: string;
  suspended?: boolean;
  isOccluded?: (rect: ItermImageRect) => boolean;
}

export function resolveItermImageTarget(
  options: ResolveItermImageTargetOptions,
): ItermImageTarget | null {
  if (options.suspended) return null;
  const { slot, viewport } = options;
  if (!slot || !viewport || slot.isDestroyed || viewport.isDestroyed) return null;

  const x = Math.trunc(slot.x);
  const y = Math.trunc(slot.y);
  const width = Math.trunc(slot.width);
  const height = Math.trunc(slot.height);
  const vx = Math.trunc(viewport.x);
  const vy = Math.trunc(viewport.y);
  const vw = Math.trunc(viewport.width);
  const vh = Math.trunc(viewport.height);
  const tw = Math.trunc(options.terminalWidth);
  const th = Math.trunc(options.terminalHeight);
  if (
    ![x, y, width, height, vx, vy, vw, vh, tw, th].every((value) =>
      Number.isFinite(value),
    )
  ) {
    return null;
  }
  if (width <= 0 || height <= 0 || vw <= 0 || vh <= 0) return null;
  if (x < 0 || y < 0 || x + width > tw || y + height > th) return null;
  if (x < vx || y < vy || x + width > vx + vw || y + height > vy + vh) {
    return null;
  }
  if (options.isOccluded?.({ x, y, width, height })) return null;
  return {
    x,
    y,
    width,
    height,
    fit: options.fit,
    background: options.background,
  };
}

export function itermImageTargetKey(
  target: ItermImageTarget | null | undefined,
): string {
  if (!target) return "";
  return `${target.x},${target.y},${target.width},${target.height},${target.fit},${target.background}`;
}

export function encodeItermImageSequence(
  target: ItermImageRect & { fit: ItermImageFit },
  base64Image: string,
  cursor?: ItermImageCursorState | null,
): string {
  const dimension =
    target.fit === "width"
      ? `width=${target.width}`
      : `height=${target.height}`;
  const restore =
    cursor === undefined
      ? "\x1b[?25l"
      : (encodeItermCursorRestore(cursor) ?? "\x1b[?25l");
  return (
    `\x1b[${target.y + 1};${target.x + 1}H` +
    "\x1b[?25h" +
    `\x1b]1337;File=inline=1;${dimension};` +
    `preserveAspectRatio=1;doNotMoveCursor=1:${base64Image}\x07` +
    restore
  );
}

export function createMarkerRaster(
  width: number,
  height: number,
  variant: 0 | 1,
): string {
  const columns = Math.max(1, Math.trunc(width));
  const rows = Math.max(1, Math.trunc(height));
  const line = (variant === 0 ? " " : "\u00a0").repeat(columns);
  return Array.from({ length: rows }, () => line).join("\n");
}

function parseHexColor(
  color: string,
): { r: number; g: number; b: number } | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  let hex = match[1]!;
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((char) => char + char)
      .join("");
  }
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

// zellfolge zum entfernen eines iterm2-bilds bauen: das protokoll kennt keinen
// loeschbefehl, bilder haengen an ihren zellen. deshalb die zellen des zuletzt
// angezeigten slots mit leerzeichen im slot-hintergrund ueberschreiben, auch wenn der
// marker-slot nicht mehr im baum steht oder das aktuelle ziel leer ist.
export function encodeItermImageClearSequence(
  target: ItermImageRect & { background?: string },
  cursor?: ItermImageCursorState | null,
): string {
  const x = Math.max(0, Math.trunc(target.x));
  const y = Math.max(0, Math.trunc(target.y));
  const width = Math.max(1, Math.trunc(target.width));
  const height = Math.max(1, Math.trunc(target.height));
  const rgb = target.background ? parseHexColor(target.background) : null;
  const style = rgb
    ? `\x1b[38;2;${rgb.r};${rgb.g};${rgb.b}m\x1b[48;2;${rgb.r};${rgb.g};${rgb.b}m`
    : "\x1b[0m";
  const spaces = " ".repeat(width);
  let out = style;
  for (let row = 0; row < height; row += 1) {
    out += `\x1b[${y + row + 1};${x + 1}H${spaces}`;
  }
  return `${out}\x1b[0m${encodeItermCursorRestore(cursor) ?? ""}`;
}


export type ProfilePhotoErrorCode =
  | "invalid-url"
  | "http"
  | "rate-limited"
  | "server-error"
  | "timeout"
  | "network"
  | "aborted"
  | "too-large"
  | "empty";

export class ProfilePhotoError extends Error {
  readonly code: ProfilePhotoErrorCode;
  readonly httpStatus: number | undefined;

  constructor(
    code: ProfilePhotoErrorCode,
    options?: { httpStatus?: number },
  ) {
    super(
      `Profile photo request failed (${code}${
        options?.httpStatus ? `, HTTP ${options.httpStatus}` : ""
      })`,
    );
    this.name = "ProfilePhotoError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

export interface FetchProfilePhotoOptions {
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
    const onAbort = () =>
      reject(new DOMException("Aborted", "AbortError"));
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

async function readLimitedBody(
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
      throw new ProfilePhotoError("too-large");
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
        throw new ProfilePhotoError("too-large");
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

export async function fetchProfilePhoto(
  url: string,
  options: FetchProfilePhotoOptions = {},
): Promise<Uint8Array> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ProfilePhotoError("invalid-url");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ProfilePhotoError("invalid-url");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? PROFILE_PHOTO_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? PROFILE_PHOTO_MAX_BYTES;
  const externalSignal = options.signal;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const abortError = (): ProfilePhotoError => {
    if (externalSignal?.aborted) return new ProfilePhotoError("aborted");
    if (timedOut) return new ProfilePhotoError("timeout");
    return new ProfilePhotoError("aborted");
  };

  try {
    let response: Response;
    try {
      response = await awaitWithSignal(
        Promise.resolve().then(() =>
          fetchImpl(parsed.toString(), {
            method: "GET",
            headers: { Accept: "image/*" },
            signal: controller.signal,
          }),
        ),
        controller.signal,
      );
    } catch {
      if (externalSignal?.aborted || timedOut) throw abortError();
      throw new ProfilePhotoError("network");
    }

    if (!response.ok) {
      const code: ProfilePhotoErrorCode =
        response.status === 429
          ? "rate-limited"
          : response.status >= 500
            ? "server-error"
            : "http";
      try {
        await response.body?.cancel();
      } catch {
      }
      throw new ProfilePhotoError(code, { httpStatus: response.status });
    }

    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {
      }
      throw new ProfilePhotoError("too-large");
    }

    let bytes: Uint8Array;
    try {
      bytes = await readLimitedBody(response, maxBytes, controller.signal);
    } catch (error) {
      if (error instanceof ProfilePhotoError) throw error;
      if (externalSignal?.aborted || timedOut) throw abortError();
      throw new ProfilePhotoError("network");
    }
    if (bytes.byteLength === 0) throw new ProfilePhotoError("empty");
    return bytes;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}


export interface ItermImageEventSource {
  on(event: CliRenderEvents, listener: () => void): unknown;
  off(event: CliRenderEvents, listener: () => void): unknown;
  requestRender?(): void;
  getCursorState?(): ItermImageCursorState | null | undefined;
}

export interface ItermImageEventHub extends ItermImageEventSource {
  dispose(): void;
}

// frame-/resize-listener vieler overlays auf einen einzigen renderer-listener je event
// buendeln: so gibt es auch bei einem raster mit vielen bildern keine listener-warnungen,
// und das overlay-cleanup bleibt unabhaengig von der hub-lebensdauer.
export function createItermImageEventHub(
  renderer: ItermImageEventSource,
): ItermImageEventHub {
  const listeners = new Map<CliRenderEvents, Set<() => void>>();
  const snapshots = new Map<CliRenderEvents, (() => void)[]>();
  const forwarders = new Map<CliRenderEvents, () => void>();
  let disposed = false;

  const ensureForwarder = (event: CliRenderEvents) => {
    if (forwarders.has(event)) return;
    const forwarder = () => {
      if (disposed) return;
      let snapshot = snapshots.get(event);
      if (!snapshot) {
        snapshot = [...(listeners.get(event) ?? [])];
        snapshots.set(event, snapshot);
      }
      const current = listeners.get(event);
      for (const listener of snapshot) {
        if (disposed) return;
        if (!current?.has(listener)) continue;
        listener();
      }
    };
    forwarders.set(event, forwarder);
    renderer.on(event, forwarder);
  };

  return {
    on(event, listener) {
      if (disposed) return;
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      if (!set.has(listener)) {
        set.add(listener);
        snapshots.delete(event);
      }
      ensureForwarder(event);
    },
    off(event, listener) {
      if (listeners.get(event)?.delete(listener)) {
        snapshots.delete(event);
      }
    },
    requestRender() {
      if (!disposed) renderer.requestRender?.();
    },
    getCursorState() {
      if (disposed) return null;
      return renderer.getCursorState?.();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const [event, forwarder] of forwarders) {
        renderer.off(event, forwarder);
      }
      forwarders.clear();
      snapshots.clear();
      listeners.clear();
    },
  };
}

export interface ItermImageOverlayOptions {
  renderer: ItermImageEventSource;
  write: (bytes: Uint8Array) => boolean;
  image?: Uint8Array;
  getImage?: () => Uint8Array;
  getTarget: () => ItermImageTarget | null;
  onToggleMarker: () => void;
  delayMs?: number;
  retryDelayMs?: number;
  maxWriteAttempts?: number;
  settleDelayMs?: number;
  onError?: (error: unknown) => void;
}

export interface ItermImageOverlay {
  refresh(): void;
  dispose(): void;
}

const FRAME_EVENT = CliRenderEvents.FRAME;
const RESIZE_EVENT = CliRenderEvents.RESIZE;

export function createItermImageOverlay(
  options: ItermImageOverlayOptions,
): ItermImageOverlay {
  const renderer = options.renderer;
  const delayMs = options.delayMs ?? ITERM_IMAGE_WRITE_DELAY_MS;
  const retryDelayMs = options.retryDelayMs ?? ITERM_IMAGE_RETRY_DELAY_MS;
  const settleDelayMs = options.settleDelayMs ?? ITERM_IMAGE_SETTLE_DELAY_MS;
  const requestedAttempts =
    options.maxWriteAttempts ?? ITERM_IMAGE_MAX_WRITE_ATTEMPTS;
  const maxWriteAttempts = Number.isFinite(requestedAttempts)
    ? Math.max(1, Math.trunc(requestedAttempts))
    : ITERM_IMAGE_MAX_WRITE_ATTEMPTS;

  let disposed = false;
  let failed = false;
  let displayKey = "";
  let displayedTarget: ItermImageTarget | null = null;
  let settleKey = "";
  let awaitingFrame = false;
  let forcePending = false;

  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let emitTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let emitTarget: ItermImageTarget | null = null;
  let emitKey = "";
  let retryAttempts = 0;

  const clearSettleTimer = () => {
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  };

  const clearTimers = () => {
    clearSettleTimer();
    if (emitTimer !== null) {
      clearTimeout(emitTimer);
      emitTimer = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const clearEmit = () => {
    if (emitTimer !== null) {
      clearTimeout(emitTimer);
      emitTimer = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    emitTarget = null;
    emitKey = "";
    retryAttempts = 0;
  };

  const resetDisplay = () => {
    displayKey = "";
    displayedTarget = null;
  };

  const reportError = (error: unknown) => {
    if (disposed || failed) return;
    failed = true;
    options.onError?.(error);
  };

  const needsRefresh = (key: string) => {
    if (key !== displayKey) return true;
    return forcePending && key !== "";
  };

  const toggleMarker = () => {
    awaitingFrame = true;
    options.onToggleMarker();
    renderer.requestRender?.();
  };

  const scheduleSettle = (key: string) => {
    if (!needsRefresh(key)) {
      clearSettleTimer();
      settleKey = key;
      return;
    }
    if (settleTimer !== null && settleKey === key) return;
    clearSettleTimer();
    settleKey = key;
    settleTimer = setTimeout(() => {
      settleTimer = null;
      onSettle();
    }, settleDelayMs);
  };

  const onSettle = () => {
    if (disposed || failed) return;
    if (awaitingFrame || emitTarget) return;
    const target = options.getTarget();
    const key = itermImageTargetKey(target);
    if (key !== settleKey) {
      scheduleSettle(key);
      return;
    }
    if (!needsRefresh(key)) return;
    forcePending = false;
    toggleMarker();
  };

  const flushEmit = () => {
    if (disposed || failed) return;
    const target = emitTarget;
    const key = emitKey;
    if (!target) return;

    const latestKey = itermImageTargetKey(options.getTarget());
    if (latestKey !== key) {
      clearEmit();
      scheduleSettle(latestKey);
      return;
    }

    let accepted = false;
    try {
      const image = options.getImage ? options.getImage() : options.image;
      if (!image) {
        clearEmit();
        return;
      }
      const cursor = renderer.getCursorState?.();
      const sequence = encodeItermImageSequence(
        target,
        encodeBase64Image(image),
        cursor,
      );
      accepted = options.write(Buffer.from(sequence, "utf8"));
    } catch (error) {
      clearEmit();
      resetDisplay();
      reportError(error);
      return;
    }

    if (accepted) {
      displayKey = key;
      displayedTarget = target;
      clearEmit();
      return;
    }

    retryAttempts += 1;
    if (retryAttempts >= maxWriteAttempts) {
      clearEmit();
      resetDisplay();
      reportError(new Error("iTerm2 image write stayed backpressured"));
      return;
    }
    retryTimer = setTimeout(() => {
      retryTimer = null;
      flushEmit();
    }, retryDelayMs);
  };

  const startEmit = (target: ItermImageTarget, key: string) => {
    clearEmit();
    emitTarget = target;
    emitKey = key;
    emitTimer = setTimeout(() => {
      emitTimer = null;
      flushEmit();
    }, delayMs);
  };

  const onFrame = () => {
    if (disposed || failed) return;

    if (awaitingFrame) {
      awaitingFrame = false;
      const target = options.getTarget();
      const key = itermImageTargetKey(target);
      if (target) {
        displayedTarget = null;
        displayKey = "";
        if (key === settleKey) {
          startEmit(target, key);
        } else {
          scheduleSettle(key);
        }
      } else {
        resetDisplay();
      }
      return;
    }

    const target = options.getTarget();
    const key = itermImageTargetKey(target);

    if (emitTarget) {
      if (key === emitKey && !(forcePending && key !== "")) return;
      clearEmit();
      scheduleSettle(key);
      return;
    }

    scheduleSettle(key);
  };

  const onResize = () => {
    if (disposed || failed) return;
    forcePending = true;
    renderer.requestRender?.();
  };

  const refresh = () => {
    if (disposed || failed) return;
    if (awaitingFrame || emitTarget) return;
    const target = options.getTarget();
    const key = itermImageTargetKey(target);
    if (key === "") return;
    clearSettleTimer();
    forcePending = true;
    onSettle();
  };

  renderer.on(FRAME_EVENT, onFrame);
  renderer.on(RESIZE_EVENT, onResize);

  return {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      const lastDisplayed = displayedTarget;
      clearTimers();
      emitTarget = null;
      emitKey = "";
      retryAttempts = 0;
      awaitingFrame = false;
      resetDisplay();
      renderer.off(FRAME_EVENT, onFrame);
      renderer.off(RESIZE_EVENT, onResize);
      // ein angezeigtes bild haengt an seinen zellen und ueberlebt das ausbauen des
      // marker-slots; deshalb die zuletzt belegten zellen zuverlaessig ueberschreiben,
      // auch wenn gettarget() schon leer ist.
      if (lastDisplayed && !failed) {
        try {
          const cursor = renderer.getCursorState?.();
          options.write(
            Buffer.from(
              encodeItermImageClearSequence(lastDisplayed, cursor),
              "utf8",
            ),
          );
        } catch {
        }
      }
    },
  };
}
