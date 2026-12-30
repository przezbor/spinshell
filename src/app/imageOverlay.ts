// gemeinsame renderer-anbindung fuer native bild-overlays: zellmasse synchron halten.
// die pixelaufloesung meldet der renderer erst auf csi 14 t; frame-listener daher nur
// bis zur ersten gueltigen aufloesung halten, danach genuegen capabilities/resize ueber den event-hub.

import { createSignal, onCleanup, type Accessor } from "solid-js";
import { CliRenderEvents } from "@opentui/core";
import {
  cellSizeFromResolution,
  type ItermImageCellSize,
  type ItermImageEventSource,
} from "../terminal/itermImage";

export interface ItermImageRenderer {
  readonly width: number;
  readonly height: number;
  readonly resolution:
    | { readonly width: number; readonly height: number }
    | null
    | undefined;
}

export interface ItermImageMetrics {
  cellSize: Accessor<ItermImageCellSize>;
}

function hasValidResolution(renderer: ItermImageRenderer): boolean {
  const resolution = renderer.resolution;
  return (
    resolution !== null &&
    resolution !== undefined &&
    Number.isFinite(renderer.width) &&
    renderer.width > 0 &&
    Number.isFinite(renderer.height) &&
    renderer.height > 0 &&
    Number.isFinite(resolution.width) &&
    resolution.width > 0 &&
    Number.isFinite(resolution.height) &&
    resolution.height > 0
  );
}

export function createItermImageMetrics(
  renderer: ItermImageRenderer,
  events: ItermImageEventSource,
): ItermImageMetrics {
  const [cellSize, setCellSize] = createSignal<ItermImageCellSize>(
    cellSizeFromResolution(renderer),
  );
  let watchingResolution = false;

  const sync = () => {
    if (!hasValidResolution(renderer)) {
      if (!watchingResolution) {
        watchingResolution = true;
        events.on(CliRenderEvents.FRAME, sync);
      }
      return;
    }
    if (watchingResolution) {
      watchingResolution = false;
      events.off(CliRenderEvents.FRAME, sync);
    }
    const next = cellSizeFromResolution(renderer);
    const previous = cellSize();
    if (previous.width !== next.width || previous.height !== next.height) {
      setCellSize(next);
    }
  };

  events.on(CliRenderEvents.CAPABILITIES, sync);
  events.on(CliRenderEvents.RESIZE, sync);
  sync();

  onCleanup(() => {
    events.off(CliRenderEvents.CAPABILITIES, sync);
    events.off(CliRenderEvents.RESIZE, sync);
    if (watchingResolution) {
      watchingResolution = false;
      events.off(CliRenderEvents.FRAME, sync);
    }
  });

  return { cellSize };
}
