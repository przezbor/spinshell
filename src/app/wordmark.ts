
export type WordmarkTone = "muted" | "mint" | "strong" | "shade";

export interface WordmarkSpan {
  text: string;
  fg: WordmarkTone | null;
  bg?: WordmarkTone;
}

export interface WordmarkRow {
  spans: WordmarkSpan[];
}

export interface Wordmark {
  width: number;
  height: number;
  rows: WordmarkRow[];
}

type Glyph = readonly [string, string, string, string, string, string, string];

const GLYPHS: Readonly<Record<string, Glyph>> = {
  p: ["....", "####", "#..#", "#ss#", "#ss#", "####", "#..."],
  n: ["....", "###.", "#..#", "#ss#", "#ss#", "#ss#", "...."],
  s: ["....", "####", "#...", "####", "sss#", "####", "...."],
  h: ["....", "#..#", "#..#", "####", "#ss#", "#ss#", "...."],
  e: ["....", "####", "#...", "####", "#sss", "####", "...."],
  i: ["..", "##", "..", "##", "##", "##", ".."],
  l: ["..", "##", "##", "##", "##", "##", ".."],
};

const SEGMENTS: readonly {
  text: string;
  tone: Exclude<WordmarkTone, "shade">;
}[] = [
  { text: "spin", tone: "strong" },
  { text: "shell", tone: "mint" },
];

const GLYPH_ROWS = 7;
const TOP_PADDING_ROWS = 1;
const PIXEL_ROWS = GLYPH_ROWS + TOP_PADDING_ROWS;
const GLYPH_GAP = 1;

type PixelRow = (WordmarkTone | null)[];

function buildPixels(): PixelRow[] {
  const grid: PixelRow[] = Array.from({ length: GLYPH_ROWS }, () => []);
  let first = true;

  for (const segment of SEGMENTS) {
    for (const char of Array.from(segment.text)) {
      const glyph = GLYPHS[char];
      if (!glyph) {
        throw new Error(`Wordmark: unbekanntes Zeichen "${char}"`);
      }
      const width = Array.from(glyph[0] ?? "").length;
      if (!first) {
        for (let y = 0; y < GLYPH_ROWS; y += 1) {
          for (let gap = 0; gap < GLYPH_GAP; gap += 1) {
            grid[y]?.push(null);
          }
        }
      }
      first = false;

      for (let y = 0; y < GLYPH_ROWS; y += 1) {
        const row = glyph[y] ?? "";
        const pixels = Array.from(row);
        const target = grid[y];
        for (let x = 0; x < width; x += 1) {
          const value = pixels[x] ?? ".";
          const tone =
            value === "#"
              ? segment.tone
              : value === "s"
                ? "shade"
                : null;
          target?.push(tone);
        }
      }
    }
  }

  return grid;
}

interface Cell {
  char: string;
  fg: WordmarkTone | null;
  bg?: WordmarkTone;
}

function combineCell(
  top: WordmarkTone | null,
  bottom: WordmarkTone | null,
): Cell {
  if (!top && !bottom) return { char: " ", fg: null };
  if (top && !bottom) return { char: "▀", fg: top };
  if (!top && bottom) return { char: "▄", fg: bottom };
  if (top === bottom) return { char: "█", fg: top };
  return { char: "▀", fg: top, bg: bottom ?? undefined };
}

export function buildWordmark(): Wordmark {
  const pixels = buildPixels();
  const width = pixels[0]?.length ?? 0;
  const blankRow: PixelRow = Array.from({ length: width }, () => null);
  const rows: WordmarkRow[] = [];

  for (let y = 0; y < PIXEL_ROWS; y += 2) {
    const topRow = y === 0 ? blankRow : (pixels[y - 1] ?? blankRow);
    const bottomRow = pixels[y] ?? blankRow;
    const spans: WordmarkSpan[] = [];

    for (let x = 0; x < width; x += 1) {
      const cell = combineCell(topRow[x] ?? null, bottomRow[x] ?? null);
      const previous = spans[spans.length - 1];
      if (
        previous &&
        previous.fg === cell.fg &&
        previous.bg === cell.bg &&
        previous.fg !== null
      ) {
        previous.text += cell.char;
      } else {
        spans.push({
          text: cell.char,
          fg: cell.fg,
          ...(cell.bg ? { bg: cell.bg } : {}),
        });
      }
    }

    rows.push({ spans });
  }

  return { width, height: rows.length, rows };
}
