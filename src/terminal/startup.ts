
import { resolveTheme } from "../theme";

const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const FRAME_INTERVAL_MS = 80;
const MIN_SPIN_MS = 380;
const FINAL_HOLD_MS = 140;
const CLEAR_LINE = "\r\x1b[2K";
const RESET = "\x1b[0m";

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(color: string): Rgb | null {
  const match = /^#([0-9a-fA-F]{6})$/.exec(color.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1]!, 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

function mixHex(from: Rgb, to: Rgb, amount: number): string {
  const mix = (a: number, b: number) => Math.round(a + (b - a) * amount);
  const channel = (value: number) => value.toString(16).padStart(2, "0");
  return `#${channel(mix(from.r, to.r))}${channel(mix(from.g, to.g))}${channel(mix(from.b, to.b))}`;
}

function ansiForeground(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return "";
  return `\x1b[38;2;${rgb.r};${rgb.g};${rgb.b}m`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface StartupAnimationOptions {
  stream?: { write(chunk: string): unknown; isTTY?: boolean };
  color?: boolean;
}

export interface StartupAnimation {
  readonly active: boolean;
  setLabel(label: string): void;
  complete(label: string): Promise<void>;
  stop(): void;
}

class TerminalStartupAnimation implements StartupAnimation {
  private readonly stream: { write(chunk: string): unknown; isTTY?: boolean };
  private readonly color: boolean;
  private readonly mint: Rgb | null;
  private readonly mintHex: string;
  private readonly cyan: Rgb | null;
  private readonly success: string;
  private readonly startedAt = Date.now();
  private label: string;
  private tick = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private completed = false;

  readonly active: boolean;

  constructor(
    label: string,
    options: StartupAnimationOptions,
  ) {
    this.stream = options.stream ?? process.stdout;
    this.label = label;
    const enabled =
      Boolean(this.stream.isTTY) &&
      process.env.TERM !== "dumb" &&
      !process.env.SPINSHELL_NO_ANIMATION;
    this.active = enabled;
    this.color = enabled && options.color !== false && !process.env.NO_COLOR;
    const theme = resolveTheme("dark");
    this.mintHex = theme.logo.mint;
    this.mint = parseHex(this.mintHex);
    this.cyan = parseHex(theme.hues.cyan[300]);
    this.success = theme.status.success;
    if (!enabled) return;
    this.timer = setInterval(() => this.renderFrame(), FRAME_INTERVAL_MS);
    const handle = this.timer as unknown as { unref?: () => void };
    handle.unref?.();
    this.renderFrame();
  }

  private write(chunk: string): void {
    try {
      this.stream.write(chunk);
    } catch {
    }
  }

  private colorize(hex: string, text: string): string {
    if (!this.color) return text;
    const prefix = ansiForeground(hex);
    return prefix ? `${prefix}${text}${RESET}` : text;
  }

  private renderFrame(): void {
    if (this.stopped || this.completed || !this.active) return;
    const frame = SPINNER_FRAMES[this.tick % SPINNER_FRAMES.length]!;
    const pulse =
      0.5 - 0.5 * Math.cos((this.tick / SPINNER_FRAMES.length) * Math.PI * 2);
    let spinnerColor = this.mintHex;
    if (this.mint && this.cyan) {
      spinnerColor = mixHex(this.mint, this.cyan, pulse);
    }
    this.write(
      `${CLEAR_LINE}${this.colorize(spinnerColor, frame)} ${this.label}`,
    );
    this.tick += 1;
  }

  setLabel(label: string): void {
    this.label = label;
    this.renderFrame();
  }

  async complete(label: string): Promise<void> {
    if (!this.active || this.stopped || this.completed) return;
    this.completed = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const elapsed = Date.now() - this.startedAt;
    if (elapsed < MIN_SPIN_MS) {
      await sleep(MIN_SPIN_MS - elapsed);
      if (this.stopped) return;
    }
    const mark = this.color ? this.colorize(this.success, "✔") : "✔";
    this.write(`${CLEAR_LINE}${mark} ${label}`);
    await sleep(FINAL_HOLD_MS);
    if (this.stopped) return;
    this.stopped = true;
    this.write(CLEAR_LINE);
  }

  stop(): void {
    if (!this.active || this.stopped) return;
    this.stopped = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.write(CLEAR_LINE);
  }
}

class SilentStartupAnimation implements StartupAnimation {
  readonly active = false;
  setLabel(_label: string): void {}
  async complete(_label: string): Promise<void> {}
  stop(): void {}
}

export function createStartupAnimation(
  label: string,
  options: StartupAnimationOptions = {},
): StartupAnimation {
  const stream = options.stream ?? process.stdout;
  if (
    !stream.isTTY ||
    process.env.TERM === "dumb" ||
    process.env.SPINSHELL_NO_ANIMATION
  ) {
    return new SilentStartupAnimation();
  }
  return new TerminalStartupAnimation(label, options);
}
