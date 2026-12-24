// terminalhintergrund per osc 11/111: auf windows terminal und vs code auf
// theme.background.base setzen und beim beenden wiederherstellen, damit neben dem
// zeichenraster keine dunklen raender sichtbar sind. bewusst nur windows, echtes tty
// und diese terminals: keine multiplexer, kein ghostty (osc 11 kommt nicht zuverlaessig
// durch bzw. liefert nach override/reset veraltete farben).

export const OSC_RESET_BACKGROUND = "\x1b]111\x07";

const HEX_COLOR = /^#([0-9a-fA-F]{6})$/;

function normalizeHexColor(color: string): string | null {
  const match = HEX_COLOR.exec(color.trim());
  return match ? `#${match[1]!.toLowerCase()}` : null;
}

export function formatOsc11Background(color: string): string | null {
  const normalized = normalizeHexColor(color);
  if (!normalized) return null;
  const rgb = normalized.slice(1);
  return `\x1b]11;rgb:${rgb.slice(0, 2)}/${rgb.slice(2, 4)}/${rgb.slice(4, 6)}\x07`;
}

export interface TerminalBackgroundEnv {
  platform?: string;
  env?: Record<string, string | undefined>;
  isTTY?: boolean;
}

export function supportsTerminalBackground(
  context: TerminalBackgroundEnv = {},
): boolean {
  const platform = context.platform ?? process.platform;
  if (platform !== "win32") return false;
  const isTTY = context.isTTY ?? Boolean(process.stdout.isTTY);
  if (!isTTY) return false;

  const env = context.env ?? process.env;
  if (env.TMUX || env.STY || env.ZELLIJ) return false;
  const termProgram = env.TERM_PROGRAM ?? "";
  const term = env.TERM ?? "";
  if (termProgram === "ghostty" || /ghostty/i.test(term)) return false;

  return (
    Boolean(env.WT_SESSION) ||
    termProgram === "vscode" ||
    termProgram === "Windows_Terminal"
  );
}

export interface TerminalBackgroundWriter {
  write(chunk: string): unknown;
}

export interface TerminalBackgroundOptions {
  writer?: TerminalBackgroundWriter;
  supported?: boolean;
  context?: TerminalBackgroundEnv;
}

export interface TerminalBackgroundController {
  readonly current: string | null;
  set(color: string): void;
  reset(): void;
}

export function createTerminalBackgroundController(
  options: TerminalBackgroundOptions = {},
): TerminalBackgroundController {
  const supported =
    options.supported ?? supportsTerminalBackground(options.context);
  const writer: TerminalBackgroundWriter = options.writer ?? process.stdout;
  let current: string | null = null;

  const emit = (sequence: string): void => {
    try {
      writer.write(sequence);
    } catch {
    }
  };

  return {
    get current() {
      return current;
    },
    set(color) {
      if (!supported) return;
      const normalized = normalizeHexColor(color);
      if (!normalized || normalized === current) return;
      const sequence = formatOsc11Background(normalized);
      if (!sequence) return;
      current = normalized;
      emit(sequence);
    },
    reset() {
      if (!supported || current === null) return;
      current = null;
      emit(OSC_RESET_BACKGROUND);
    },
  };
}
