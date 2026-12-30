
import { For, createMemo, createSignal, type JSX } from "solid-js";
import { onAnimationTick } from "@opentui/solid";

const FPS = 30;
const DURATION_MS = 1200;
const GLOW_HALF_WIDTH = 8;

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

function smoothstep(value: number): number {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped * clamped * (3 - 2 * clamped);
}

export interface ShimmerTextProps {
  text: string;
  baseColor: string;
  highlightColor: string;
}

export function ShimmerText(props: ShimmerTextProps): JSX.Element {
  const chars = createMemo(() => Array.from(props.text));
  const base = createMemo(() => parseHex(props.baseColor));
  const highlight = createMemo(() => parseHex(props.highlightColor));
  const [elapsed, setElapsed] = createSignal(0);

  onAnimationTick(FPS, (deltaTime) => {
    setElapsed((value) => (value + deltaTime) % DURATION_MS);
  });

  const colorAt = (column: number): string => {
    const from = base();
    const to = highlight();
    if (!from || !to) return props.baseColor;
    const width = Math.max(1, chars().length);
    const progress = elapsed() / DURATION_MS;
    const eased = 0.5 - 0.5 * Math.cos(progress * Math.PI * 2);
    const front = -GLOW_HALF_WIDTH + eased * (width + GLOW_HALF_WIDTH * 2);
    const intensity = smoothstep(
      1 - Math.abs(column - front) / GLOW_HALF_WIDTH,
    );
    return mixHex(from, to, intensity);
  };

  return (
    <text wrapMode="none" fg={props.baseColor} selectable={false}>
      <For each={chars()}>
        {(char, index) => (
          <span style={{ fg: colorAt(index()) }}>{char}</span>
        )}
      </For>
    </text>
  );
}
