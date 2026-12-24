// zeichenkodierung fuer die spinchat-protokolle: login-parameter der web-api sind
// latin-1 (iso-8859-1) percent-encodiert; der chat-gateway escaped bytes per %xx und
// uebertraegt je nach server-modus cesu-8 (im latin-1-string) oder direkt. cesu-8 kodiert
// utf-16-codeunits einzeln (emojis ausserhalb bmp -> zwei 3-byte-surrogate); eingehend
// kann aber auch echtes 4-byte-utf-8 kommen, der decoder akzeptiert beides (bmp identisch).

export function encodeLatin1Percent(input: string): string {
  let encoded = "";
  for (const ch of String(input)) {
    const cp = ch.codePointAt(0) ?? 0;
    const byte = cp <= 0xff ? cp : 0x3f;
    if (
      (byte >= 0x41 && byte <= 0x5a) ||
      (byte >= 0x61 && byte <= 0x7a) ||
      (byte >= 0x30 && byte <= 0x39) ||
      byte === 0x2d ||
      byte === 0x2e ||
      byte === 0x5f ||
      byte === 0x7e
    ) {
      encoded += String.fromCharCode(byte);
    } else {
      encoded += "%" + byte.toString(16).toUpperCase().padStart(2, "0");
    }
  }
  return encoded;
}

export function urlstr(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input.charAt(i);
    if (/^[A-Za-z0-9]$/.test(ch)) {
      out += ch;
    } else {
      const byte = input.charCodeAt(i) & 0xff;
      out += "%" + byte.toString(16).toUpperCase().padStart(2, "0");
    }
  }
  return out;
}

export function decodeWireLine(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charAt(i);
    if (ch === "%") {
      const hex = raw.substring(i + 1, i + 3).toUpperCase();
      if (/^[0-9A-F]{2}$/.test(hex)) {
        if (hex === "0A") {
          i += 2;
          continue;
        }
        out += String.fromCharCode(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

export function toWireText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const codeUnit = text.charCodeAt(i);
    if (codeUnit >= 0x0001 && codeUnit <= 0x007f) {
      out += String.fromCharCode(codeUnit);
    } else if (codeUnit > 0x07ff) {
      out += String.fromCharCode(
        0xe0 | ((codeUnit >> 12) & 0x0f),
        0x80 | ((codeUnit >> 6) & 0x3f),
        0x80 | (codeUnit & 0x3f),
      );
    } else {
      out += String.fromCharCode(
        0xc0 | ((codeUnit >> 6) & 0x1f),
        0x80 | (codeUnit & 0x3f),
      );
    }
  }
  return out;
}

export function fromWireText(wire: string): string {
  let out = "";
  let i = 0;
  const byteAt = (index: number) => wire.charCodeAt(index) & 0xff;
  while (i < wire.length) {
    const first = byteAt(i);
    if (first <= 0x7f) {
      out += String.fromCharCode(first);
      i += 1;
      continue;
    }
    if (first >= 0xc0 && first <= 0xdf) {
      const second = i + 1 < wire.length ? byteAt(i + 1) : -1;
      if (second >= 0x80 && second <= 0xbf) {
        const codeUnit = ((first & 0x1f) << 6) | (second & 0x3f);
        // c0 80 ist die nul-kodierung des web-clients; andere overlong-sequenzen sind ungueltig.
        if (codeUnit >= 0x80 || (first === 0xc0 && second === 0x80)) {
          out += String.fromCharCode(codeUnit);
          i += 2;
          continue;
        }
      }
      out += "\uFFFD";
      i += 1;
      continue;
    }
    if (first >= 0xe0 && first <= 0xef) {
      const second = i + 1 < wire.length ? byteAt(i + 1) : -1;
      const third = i + 2 < wire.length ? byteAt(i + 2) : -1;
      if (
        second >= 0x80 &&
        second <= 0xbf &&
        third >= 0x80 &&
        third <= 0xbf &&
        !(first === 0xe0 && second < 0xa0)
      ) {
        const codeUnit =
          ((first & 0x0f) << 12) | ((second & 0x3f) << 6) | (third & 0x3f);
        out += String.fromCharCode(codeUnit);
        i += 3;
        continue;
      }
      out += "\uFFFD";
      i += 1;
      continue;
    }
    if (first >= 0xf0 && first <= 0xf4) {
      const second = i + 1 < wire.length ? byteAt(i + 1) : -1;
      const third = i + 2 < wire.length ? byteAt(i + 2) : -1;
      const fourth = i + 3 < wire.length ? byteAt(i + 3) : -1;
      if (
        second >= 0x80 &&
        second <= 0xbf &&
        third >= 0x80 &&
        third <= 0xbf &&
        fourth >= 0x80 &&
        fourth <= 0xbf &&
        !(first === 0xf0 && second < 0x90) &&
        !(first === 0xf4 && second > 0x8f)
      ) {
        const codePoint =
          ((first & 0x07) << 18) |
          ((second & 0x3f) << 12) |
          ((third & 0x3f) << 6) |
          (fourth & 0x3f);
        out += String.fromCodePoint(codePoint);
        i += 4;
        continue;
      }
      out += "\uFFFD";
      i += 1;
      continue;
    }
    out += "\uFFFD";
    i += 1;
  }
  return out;
}

export function encodeOutgoingText(text: string, _serverMode: number): string {
  return toWireText(text);
}

export function decodeIncomingText(wire: string, serverMode: number): string {
  return (serverMode & 4) !== 0 ? wire : fromWireText(wire);
}

export function extractFields(line: string, maxFields: number): string[] {
  if (line.length === 0 || maxFields <= 0) return [];
  const result: string[] = [];
  let start = 0;
  while (result.length < maxFields - 1) {
    const idx = line.indexOf("#", start);
    if (idx < 0) break;
    result.push(line.substring(start, idx));
    start = idx + 1;
  }
  if (result.length < maxFields) {
    result.push(line.substring(start));
  }
  return result;
}

export function extractFieldsUtf(
  line: string,
  maxFields: number,
  utfIndex: number | null,
  serverMode: number,
): string[] {
  const fields = extractFields(line, maxFields);
  if (
    utfIndex !== null &&
    utfIndex >= 0 &&
    (serverMode & 4) === 0 &&
    fields.length > utfIndex
  ) {
    fields[utfIndex] = fromWireText(fields[utfIndex]!);
  }
  return fields;
}

export function decodeSimpleText(wire: string, serverMode: number): string {
  return (serverMode & 4) === 0 ? fromWireText(wire) : wire;
}
