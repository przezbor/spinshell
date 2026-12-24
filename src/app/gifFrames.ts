
export interface GifFrame {
  readonly rgba: Uint8Array;
  readonly delayMs: number;
}

export interface DecodedGif {
  readonly width: number;
  readonly height: number;
  readonly frames: readonly GifFrame[];
}

const MAX_GIF_DIMENSION = 4096;
const MAX_GIF_PIXELS = 1024 * 1024;
const MAX_GIF_FRAMES = 256;
const MAX_TOTAL_RASTER_BYTES = 64 * 1024 * 1024;

const DEFAULT_FRAME_DELAY_MS = 100;
const MIN_FRAME_DELAY_MS = 20;

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let text = "";
  for (let index = 0; index < length; index += 1) {
    text += String.fromCharCode(bytes[offset + index]!);
  }
  return text;
}

interface GraphicControl {
  disposal: number;
  delayCs: number;
  hasTransparency: boolean;
  transparentIndex: number;
}

const DEFAULT_GRAPHIC_CONTROL: GraphicControl = {
  disposal: 0,
  delayCs: 0,
  hasTransparency: false,
  transparentIndex: 0,
};

function readSubBlocks(
  bytes: Uint8Array,
  start: number,
): { data: Uint8Array; nextOffset: number } | null {
  const chunks: Uint8Array[] = [];
  let offset = start;
  let total = 0;
  for (;;) {
    if (offset >= bytes.length) return null;
    const length = bytes[offset++]!;
    if (length === 0) break;
    if (offset + length > bytes.length) return null;
    chunks.push(bytes.subarray(offset, offset + length));
    total += length;
    offset += length;
  }
  const data = new Uint8Array(total);
  let position = 0;
  for (const chunk of chunks) {
    data.set(chunk, position);
    position += chunk.length;
  }
  return { data, nextOffset: offset };
}

function decodeLzw(
  data: Uint8Array,
  minCodeSize: number,
  output: Uint8Array,
): boolean {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);
  for (let index = 0; index < clearCode; index += 1) {
    suffix[index] = index;
  }

  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let previous = -1;
  let outputPosition = 0;
  let bitBuffer = 0;
  let bitCount = 0;
  let bytePosition = 0;

  while (outputPosition < output.length) {
    while (bitCount < codeSize) {
      if (bytePosition >= data.length) return false;
      bitBuffer |= data[bytePosition++]! << bitCount;
      bitCount += 8;
    }
    const code = bitBuffer & ((1 << codeSize) - 1);
    bitBuffer >>>= codeSize;
    bitCount -= codeSize;

    if (code === clearCode) {
      codeSize = minCodeSize + 1;
      nextCode = endCode + 1;
      previous = -1;
      continue;
    }
    if (code === endCode) break;
    if (previous < 0) {
      if (code >= clearCode) return false;
      if (outputPosition >= output.length) return false;
      output[outputPosition++] = code;
      previous = code;
      continue;
    }

    let inCode = code;
    let isKwKwK = false;
    if (code === nextCode) {
      isKwKwK = true;
      inCode = previous;
    } else if (code > nextCode) {
      return false;
    }

    let stackSize = 0;
    let current = inCode;
    while (current >= clearCode) {
      if (current >= 4096 || stackSize >= stack.length) return false;
      stack[stackSize++] = suffix[current]!;
      current = prefix[current]!;
      if (current < 0 || current >= 4096) return false;
    }
    const firstChar = current & 0xff;
    stack[stackSize++] = firstChar;

    while (stackSize > 0) {
      if (outputPosition >= output.length) return false;
      output[outputPosition++] = stack[--stackSize]!;
    }
    if (isKwKwK) {
      if (outputPosition >= output.length) return false;
      output[outputPosition++] = firstChar;
    }

    if (nextCode < 4096) {
      prefix[nextCode] = previous;
      suffix[nextCode] = firstChar;
      nextCode += 1;
      if (nextCode === 1 << codeSize && codeSize < 12) {
        codeSize += 1;
      }
    }
    previous = code;
  }
  return outputPosition === output.length;
}

function buildRowOrder(
  height: number,
  interlaced: boolean,
): Uint16Array | null {
  const order = new Uint16Array(height);
  if (!interlaced) {
    for (let row = 0; row < height; row += 1) order[row] = row;
    return order;
  }
  let position = 0;
  const passes: readonly (readonly [number, number])[] = [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ];
  for (const [start, step] of passes) {
    for (let row = start; row < height; row += step) {
      if (position >= height) return null;
      order[position++] = row;
    }
  }
  return position === height ? order : null;
}

function applyDisposal(
  canvas: Uint8Array,
  canvasWidth: number,
  canvasHeight: number,
  rect: { left: number; top: number; width: number; height: number },
  disposal: number,
  restore: Uint8Array | null,
): Uint8Array {
  if (disposal === 2) {
    for (let row = 0; row < rect.height; row += 1) {
      const y = rect.top + row;
      if (y >= canvasHeight) break;
      const start = (y * canvasWidth + rect.left) * 4;
      const end = start + Math.min(rect.width, canvasWidth - rect.left) * 4;
      canvas.fill(0, start, end);
    }
    return canvas;
  }
  if (disposal === 3 && restore) return restore;
  return canvas;
}

export function decodeGifFrames(bytes: Uint8Array): DecodedGif | null {
  if (bytes.length < 13) return null;
  const signature = asciiAt(bytes, 0, 6);
  if (signature !== "GIF87a" && signature !== "GIF89a") return null;
  const width = readU16LE(bytes, 6);
  const height = readU16LE(bytes, 8);
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_GIF_DIMENSION ||
    height > MAX_GIF_DIMENSION ||
    width * height > MAX_GIF_PIXELS
  ) {
    return null;
  }
  const canvasBytes = width * height * 4;

  const packed = bytes[10]!;
  let offset = 13;
  let globalPalette: Uint8Array | null = null;
  if ((packed & 0x80) !== 0) {
    const count = 1 << ((packed & 0x07) + 1);
    const size = count * 3;
    if (offset + size > bytes.length) return null;
    globalPalette = bytes.subarray(offset, offset + size);
    offset += size;
  }

  let canvas: Uint8Array = new Uint8Array(canvasBytes);
  const frames: GifFrame[] = [];
  let control = DEFAULT_GRAPHIC_CONTROL;

  while (offset < bytes.length) {
    const introducer = bytes[offset++]!;
    if (introducer === 0x3b) break;

    if (introducer === 0x21) {
      if (offset >= bytes.length) return null;
      const label = bytes[offset++]!;
      const block = readSubBlocks(bytes, offset);
      if (!block) return null;
      offset = block.nextOffset;
      if (label === 0xf9 && block.data.length >= 4) {
        const flags = block.data[0]!;
        control = {
          disposal: (flags >> 2) & 0x07,
          delayCs: block.data[1]! | (block.data[2]! << 8),
          hasTransparency: (flags & 0x01) !== 0,
          transparentIndex: block.data[3]!,
        };
      }
      continue;
    }

    if (introducer !== 0x2c) return null;
    if (offset + 9 > bytes.length) return null;
    const left = readU16LE(bytes, offset);
    const top = readU16LE(bytes, offset + 2);
    const frameWidth = readU16LE(bytes, offset + 4);
    const frameHeight = readU16LE(bytes, offset + 6);
    const imageFlags = bytes[offset + 8]!;
    offset += 9;

    if (
      frameWidth < 1 ||
      frameHeight < 1 ||
      frameWidth > width ||
      frameHeight > height ||
      left + frameWidth > width ||
      top + frameHeight > height
    ) {
      return null;
    }

    let palette = globalPalette;
    if ((imageFlags & 0x80) !== 0) {
      const count = 1 << ((imageFlags & 0x07) + 1);
      const size = count * 3;
      if (offset + size > bytes.length) return null;
      palette = bytes.subarray(offset, offset + size);
      offset += size;
    }
    if (!palette) return null;
    const paletteColors = Math.floor(palette.length / 3);

    if (offset >= bytes.length) return null;
    const minCodeSize = bytes[offset++]!;
    if (minCodeSize < 2 || minCodeSize > 11) return null;
    const compressed = readSubBlocks(bytes, offset);
    if (!compressed) return null;
    offset = compressed.nextOffset;

    const indices = new Uint8Array(frameWidth * frameHeight);
    if (!decodeLzw(compressed.data, minCodeSize, indices)) return null;

    const rowOrder = buildRowOrder(frameHeight, (imageFlags & 0x40) !== 0);
    if (!rowOrder) return null;

    if (frames.length >= MAX_GIF_FRAMES) return null;
    if (frames.length + 1 > Math.floor(MAX_TOTAL_RASTER_BYTES / canvasBytes)) {
      return null;
    }

    const restore = control.disposal === 3 ? canvas.slice() : null;
    for (let sourceRow = 0; sourceRow < frameHeight; sourceRow += 1) {
      const targetRow = top + rowOrder[sourceRow]!;
      for (let x = 0; x < frameWidth; x += 1) {
        const colorIndex = indices[sourceRow * frameWidth + x]!;
        if (control.hasTransparency && colorIndex === control.transparentIndex) {
          continue;
        }
        if (colorIndex >= paletteColors) continue;
        const source = colorIndex * 3;
        const target = (targetRow * width + left + x) * 4;
        canvas[target] = palette[source]!;
        canvas[target + 1] = palette[source + 1]!;
        canvas[target + 2] = palette[source + 2]!;
        canvas[target + 3] = 255;
      }
    }

    const delayMs =
      control.delayCs <= 0
        ? DEFAULT_FRAME_DELAY_MS
        : Math.max(MIN_FRAME_DELAY_MS, control.delayCs * 10);
    frames.push({ rgba: canvas.slice(), delayMs });

    canvas = applyDisposal(
      canvas,
      width,
      height,
      { left, top, width: frameWidth, height: frameHeight },
      control.disposal,
      restore,
    );
    control = DEFAULT_GRAPHIC_CONTROL;
  }

  if (frames.length < 2) return null;
  return { width, height, frames };
}

const decodedCache = new WeakMap<Uint8Array, DecodedGif | null>();

export function getDecodedGif(bytes: Uint8Array): DecodedGif | null {
  if (decodedCache.has(bytes)) return decodedCache.get(bytes) ?? null;
  const decoded = decodeGifFrames(bytes);
  decodedCache.set(bytes, decoded);
  return decoded;
}
