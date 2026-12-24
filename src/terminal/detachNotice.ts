
import { buildWordmark, type WordmarkTone } from "../app/wordmark";
import type { DaemonSessionSummary } from "../daemon/protocol";
import { resolveTheme } from "../theme";

const RESET = "\x1b[0m";
const WORDMARK = buildWordmark();
const LABEL_WIDTH = 8;
const INDENT = "  ";
const LABEL_GAP = "  ";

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

function ansiForeground(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return "";
  return `\x1b[38;2;${rgb.r};${rgb.g};${rgb.b}m`;
}

function ansiBackground(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return "";
  return `\x1b[48;2;${rgb.r};${rgb.g};${rgb.b}m`;
}

function colorize(text: string, hex: string, color: boolean): string {
  if (!color) return text;
  const prefix = ansiForeground(hex);
  return prefix ? `${prefix}${text}${RESET}` : text;
}

function toneColors(): Record<WordmarkTone, string> {
  const theme = resolveTheme("dark");
  return {
    muted: theme.text.muted,
    mint: theme.logo.mint,
    strong: theme.text.base,
    shade: theme.logo.shade,
  };
}

function wordmarkLines(color: boolean): string[] {
  const colors = color ? toneColors() : null;
  return WORDMARK.rows.map((row) =>
    row.spans
      .map((span) => {
        if (!span.fg || !colors) return span.text;
        const foreground = ansiForeground(colors[span.fg]);
        const background = span.bg ? ansiBackground(colors[span.bg]) : "";
        if (!foreground && !background) return span.text;
        return `${foreground}${background}${span.text}${RESET}`;
      })
      .join(""),
  );
}

function detailLine(
  label: string,
  value: string,
  color: boolean,
): string {
  if (!color) {
    return `${INDENT}${label.padEnd(LABEL_WIDTH)}${LABEL_GAP}${value}`;
  }
  const theme = resolveTheme("dark");
  const renderedLabel = colorize(
    label.padEnd(LABEL_WIDTH),
    theme.text.muted,
    true,
  );
  const renderedValue = colorize(value, theme.text.base, true);
  return `${INDENT}${renderedLabel}${LABEL_GAP}${renderedValue}`;
}

export interface DetachNoticeOptions {
  session: DaemonSessionSummary | null;
  continueCommand: string;
  startCommand: string;
  color?: boolean;
}

export function detachNoticeText(options: DetachNoticeOptions): string {
  const color = options.color === true;
  const lines = [...wordmarkLines(color), ""];
  if (options.session) {
    const { id, username, target } = options.session;
    lines.push(
      detailLine("Session", `${id} · ${username}@${target.id}`, color),
      detailLine(
        "Continue",
        `${options.continueCommand} ${id}`,
        color,
      ),
    );
  } else {
    lines.push(
      detailLine("Session", "none", color),
      detailLine("Continue", options.startCommand, color),
    );
  }
  return lines.join("\n");
}

export function detachNoticeColorEnabled(
  stream: { isTTY?: boolean } = process.stdout,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    stream.isTTY === true &&
    !env.NO_COLOR &&
    env.TERM !== "dumb"
  );
}
