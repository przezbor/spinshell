// spinchat-smileys (:name:-codes) getrennt von standard-unicode-emojis: feste liste
// gueltiger codes samt aliasen, gif von /static/smilies/<name>.gif (groesse aus der
// valid-smiley-liste). diese datei enthaelt nur metadaten, aufloesung und erkennung;
// sie ersetzt keine unicode-emojis und wandelt keine emojis in codes um.

import { PATHS } from "./endpoints";

export const SMILEY_DIMENSIONS: Readonly<
  Record<string, readonly [number, number]>
> = {
  cthulhu: [31, 27],
  frauen: [46, 46],
  rose: [34, 28],
  halloha: [25, 22],
  christmas: [22, 25],
  elk: [25, 19],
  steckenpferd: [60, 40],
  zungeraus2: [33, 19],
  stricke: [43, 29],
  bye: [40, 36],
  schmetterling: [21, 15],
  zungeraus3: [15, 15],
  flagge: [52, 39],
  biglaugh: [15, 31],
  verbeug: [29, 15],
  unicorn: [25, 25],
  matrose: [44, 40],
  ballons2: [47, 43],
  buntelinie: [103, 15],
  umarm: [37, 15],
  herz: [15, 15],
  love: [15, 22],
  baeh: [15, 15],
  herzchen: [35, 25],
  banger: [29, 25],
  popcorn: [35, 35],
  uglylove: [16, 25],
  snail2: [30, 17],
  herz2: [17, 15],
  herde: [63, 19],
  rolleyes: [15, 15],
  teetrinken: [32, 24],
  fleh: [27, 22],
  rofl: [39, 15],
  rabbit: [15, 25],
  tuer: [55, 35],
  sleep: [29, 22],
  gaehn: [15, 15],
  irre: [57, 38],
  teufel: [19, 24],
  cat: [19, 18],
  winki: [23, 34],
  duck: [24, 31],
  bunny2: [19, 30],
  guitar: [23, 22],
  date: [51, 36],
  pferd: [38, 34],
  kuh: [30, 20],
  dancingdog: [36, 38],
  verliebt: [19, 24],
  schimpf: [33, 36],
  goat: [18, 28],
  telefon: [22, 18],
  worm: [19, 18],
  kotz: [24, 15],
  jubel: [35, 22],
  grins: [15, 17],
  no: [15, 15],
  aetsch: [25, 22],
  basketball: [61, 20],
  music: [32, 25],
  krank: [15, 22],
  blush: [15, 15],
  minirabbit: [16, 24],
  shrug: [37, 15],
  chicken: [20, 34],
  troest: [37, 25],
  erstaunt: [15, 17],
  danke: [50, 37],
  hase2: [34, 28],
  uglybirthday: [44, 30],
  handkuss: [54, 24],
  angel1: [29, 21],
  uglybook: [23, 24],
  gemein: [15, 15],
  kiwi: [24, 15],
  banana2: [45, 73],
  strichmaennchen: [22, 21],
  blumen: [28, 29],
  rtfm: [26, 26],
  uglylol: [59, 50],
  ironie: [44, 46],
  knutscher2: [43, 22],
  haeschen: [17, 27],
  maedchen: [15, 20],
  orca: [38, 20],
  boxedin: [25, 20],
  schuechtern: [15, 15],
  rumble: [28, 21],
  langhaar: [28, 28],
  laola: [255, 31],
  haehae: [15, 15],
  ban: [60, 60],
  star: [57, 38],
  umarm3: [38, 21],
  facepalm: [21, 22],
  yeti: [38, 34],
  tanz3: [64, 24],
  jawdrop: [15, 30],
  baby: [15, 18],
  heul: [21, 16],
  baer: [20, 16],
  hamster: [68, 32],
  lach: [15, 15],
  danke2: [60, 42],
  hmpf: [31, 20],
  sagnix: [46, 37],
  clown: [28, 18],
  schleuder: [63, 24],
  dozier: [25, 19],
  tanz: [100, 20],
  badewanne: [60, 36],
  zwinker: [15, 15],
  wallbash: [25, 20],
  hahaha: [26, 16],
  mail: [45, 37],
  shakehead: [15, 15],
  huepfer: [40, 62],
  tanz2: [74, 22],
  brille: [15, 15],
  augenzucken: [18, 18],
  liebtermich: [38, 33],
  poptart: [53, 21],
  computer: [40, 20],
  loveeyes: [15, 15],
  augenwisch: [32, 17],
  elefant2: [31, 31],
  frown: [15, 15],
  nilpferd: [32, 34],
  lach2: [16, 16],
  serenade: [33, 56],
  bussi: [34, 15],
  kiss: [37, 18],
  mamapapakind: [50, 20],
  schaf: [30, 40],
  prost: [57, 28],
  rainbow: [20, 14],
  star2: [15, 15],
  questions: [15, 22],
  gaga: [23, 15],
  protestier: [73, 41],
  bat: [31, 18],
  spassbremse: [69, 59],
  hammer: [30, 30],
  heuldoch: [46, 33],
  ugly: [16, 16],
  klatsch: [31, 23],
  schwitz: [28, 20],
  gruebel: [21, 20],
  kaffee: [18, 18],
  knutscher: [48, 20],
  schildi: [23, 15],
  umarm2: [45, 30],
  alien: [15, 15],
  fisch: [39, 23],
  ok: [25, 18],
  grouphug: [114, 38],
  hdl: [40, 40],
  smile: [15, 15],
  duell: [100, 34],
  dancingbear: [32, 32],
  hunger: [30, 23],
  penguin: [32, 32],
  banana: [33, 35],
  cool: [15, 15],
  spam: [41, 46],
  pig: [15, 18],
  spider: [31, 41],
  cheerleader: [45, 30],
  checknix: [41, 41],
  traurig: [15, 15],
  offtopic: [41, 46],
  bunny: [15, 26],
  angel2: [42, 23],
  lol: [29, 27],
  dog: [36, 36],
  nurse: [25, 25],
  ballons: [32, 32],
};

export const SMILEY_ALIASES: Readonly<Record<string, string>> = {
  duel: "duell",
  hug3: "umarm3",
  coloredline: "buntelinie",
  yawn: "gaehn",
  dance2: "tanz2",
  hug2: "umarm2",
  hourse: "pferd",
  sunglasses: "cool",
  dance: "tanz",
  iloveyou: "herz",
  shy: "schuechtern",
  knitting: "stricke",
  hippo: "nilpferd",
  please: "fleh",
  hug: "umarm",
  flowers: "blumen",
  schwein: "pig",
  thanks: "danke",
  hase: "rabbit",
  mad: "irre",
  cry: "heul",
  bow: "verbeug",
  heart: "herz",
  sad: "traurig",
  devil: "teufel",
  tongue2: "zungeraus2",
  applause: "klatsch",
  cow: "kuh",
  sheep: "schaf",
  jumper: "huepfer",
  nerd: "brille",
  longhaired: "langhaar",
  balloons: "ballons",
  ponder: "gruebel",
  kiss2: "bussi",
  fish: "fisch",
  glasses: "brille",
  comfort: "troest",
};

export interface ResolvedSmiley {
  name: string;
  widthPx: number;
  heightPx: number;
}

export type SmileyToken = {
  kind: "smiley";
  code: string;
  smiley: ResolvedSmiley;
};

export type SmileyTextToken =
  | { kind: "text"; text: string }
  | SmileyToken;

export function resolveSmiley(rawName: string): ResolvedSmiley | null {
  const lower = rawName.toLowerCase();
  const canonical = SMILEY_ALIASES[lower] ?? lower;
  const dims = SMILEY_DIMENSIONS[canonical];
  if (!dims) return null;
  return { name: canonical, widthPx: dims[0], heightPx: dims[1] };
}

export function buildSmileyUrl(name: string, webHost: string): string {
  return `https://${webHost}${PATHS.smilies}${name}.gif`;
}

// kombiniertes muster wie im web-client: urls und e-mail-adressen als ganzes
// ueberspringen, damit :code:-folgen darin unveraendert bleiben.
const SMILEY_TOKEN_PATTERN =
  /(?:(?:https?|ftp|teamspeak):\/\/\S+|(?:[a-zA-Z0-9\-.+_]{2,80}@[a-zA-Z0-9][a-zA-Z0-9\-.]{2,100}\.[a-zA-Z]{2,20})|(?::[a-zA-Z0-9]{1,15}:))/g;

const SMILEY_CODE_PATTERN = /^:[a-zA-Z0-9]{1,15}:$/;

export function tokenizeSmileys(text: string): SmileyTextToken[] {
  if (text.length === 0) return [];
  if (!text.includes(":")) return [{ kind: "text", text }];

  const tokens: SmileyTextToken[] = [];
  const pushText = (value: string) => {
    if (value.length > 0) tokens.push({ kind: "text", text: value });
  };

  let last = 0;
  SMILEY_TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SMILEY_TOKEN_PATTERN.exec(text)) !== null) {
    const token = match[0];
    if (!SMILEY_CODE_PATTERN.test(token)) continue;
    const smiley = resolveSmiley(token.slice(1, -1));
    if (!smiley) continue;
    pushText(text.slice(last, match.index));
    tokens.push({ kind: "smiley", code: token, smiley });
    last = match.index + token.length;
  }
  pushText(text.slice(last));
  return tokens;
}

export function hasSmileys(text: string): boolean {
  return tokenizeSmileys(text).some((token) => token.kind === "smiley");
}

export const SMILEY_MAX_COLS = 10;
export const SMILEY_MAX_ROWS = 2;

export interface SmileyCellMetrics {
  width: number;
  height: number;
}

export type SmileyImageFit = "width" | "height";

export interface SmileyCellFit {
  width: number;
  height: number;
  fit: SmileyImageFit;
}

const DEFAULT_SMILEY_CELL: SmileyCellMetrics = { width: 1, height: 2 };

function normalizeSmileyCell(
  cell: SmileyCellMetrics | null | undefined,
): SmileyCellMetrics {
  if (
    !cell ||
    !Number.isFinite(cell.width) ||
    !Number.isFinite(cell.height) ||
    cell.width < 1 ||
    cell.height < 1
  ) {
    return { ...DEFAULT_SMILEY_CELL };
  }
  return {
    width: Math.max(1, Math.trunc(cell.width)),
    height: Math.max(1, Math.trunc(cell.height)),
  };
}

export function fitSmileyCellSize(
  widthPx: number,
  heightPx: number,
  cellSize?: SmileyCellMetrics | null,
): SmileyCellFit {
  if (
    !Number.isFinite(widthPx) ||
    !Number.isFinite(heightPx) ||
    widthPx <= 0 ||
    heightPx <= 0
  ) {
    return { width: 1, height: 1, fit: "width" };
  }
  const cell = normalizeSmileyCell(cellSize);
  const aspect = Math.fround(widthPx / heightPx);
  let cols = Math.max(1, Math.round(widthPx / cell.width));
  if (cols > SMILEY_MAX_COLS) {
    cols = SMILEY_MAX_COLS;
  }
  const pixelWidth = cols * cell.width;
  const pixelHeight = Math.max(
    1,
    Math.trunc(Math.fround(pixelWidth / aspect)),
  );
  let rows = Math.max(1, Math.ceil(pixelHeight / cell.height));
  if (rows <= SMILEY_MAX_ROWS) {
    return { width: cols, height: rows, fit: "width" };
  }
  rows = SMILEY_MAX_ROWS;
  const limitedHeight = rows * cell.height;
  const limitedWidth = Math.trunc(Math.fround(limitedHeight * aspect));
  cols = Math.min(
    SMILEY_MAX_COLS,
    Math.max(1, Math.ceil(limitedWidth / cell.width)),
  );
  return { width: cols, height: rows, fit: "height" };
}

export function smileyCellSize(
  widthPx: number,
  heightPx: number,
): { width: number; height: number } {
  const { width, height } = fitSmileyCellSize(widthPx, heightPx);
  return { width, height };
}
