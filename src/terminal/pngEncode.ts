
import { deflateSync } from "node:zlib";

const PNG_SIGNATURE = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (!crcTable) {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let value = n;
      for (let bit = 0; bit < 8; bit += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      table[n] = value >>> 0;
    }
    crcTable = table;
  }
  return crcTable;
}

function crc32(bytes: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = table[(crc ^ bytes[index]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let index = 0; index < 4; index += 1) {
    chunk[4 + index] = type.charCodeAt(index);
  }
  chunk.set(data, 8);
  view.setUint32(
    8 + data.length,
    crc32(chunk.subarray(4, 8 + data.length)),
    false,
  );
  return chunk;
}

export function encodePngRgba(
  rgba: Uint8Array,
  width: number,
  height: number,
  stride = width * 4,
): Uint8Array {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 0x7fffffff ||
    height > 0x7fffffff
  ) {
    throw new RangeError("PNG dimensions must be positive integers");
  }
  const rowBytes = width * 4;
  if (!Number.isInteger(stride) || stride < rowBytes) {
    throw new RangeError("PNG stride must cover the full row");
  }
  if (rgba.length < stride * height) {
    throw new RangeError("RGBA buffer is smaller than the PNG dimensions");
  }

  const ihdr = new Uint8Array(13);
  const headerView = new DataView(ihdr.buffer);
  headerView.setUint32(0, width, false);
  headerView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let row = 0; row < height; row += 1) {
    const target = row * (rowBytes + 1);
    raw[target] = 0;
    const source = row * stride;
    raw.set(rgba.subarray(source, source + rowBytes), target + 1);
  }
  const compressed = deflateSync(raw);

  const ihdrChunk = writeChunk("IHDR", ihdr);
  const idatChunk = writeChunk("IDAT", compressed);
  const iendChunk = writeChunk("IEND", new Uint8Array(0));
  const png = new Uint8Array(
    PNG_SIGNATURE.length +
      ihdrChunk.length +
      idatChunk.length +
      iendChunk.length,
  );
  let offset = 0;
  for (const part of [PNG_SIGNATURE, ihdrChunk, idatChunk, iendChunk]) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

const pngCache = new WeakMap<Uint8Array, Map<string, Uint8Array>>();

export function getPngForRgba(
  rgba: Uint8Array,
  width: number,
  height: number,
  stride = width * 4,
): Uint8Array {
  let entries = pngCache.get(rgba);
  if (!entries) {
    entries = new Map();
    pngCache.set(rgba, entries);
  }
  const key = `${width}x${height}@${stride}`;
  let png = entries.get(key);
  if (!png) {
    png = encodePngRgba(rgba, width, height, stride);
    entries.set(key, png);
  }
  return png;
}
