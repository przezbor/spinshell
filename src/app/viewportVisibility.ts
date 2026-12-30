
import {
  CliRenderEvents,
  type BoxRenderable,
  type ScrollBoxRenderable,
} from "@opentui/core";
import { createEffect, onCleanup, type Accessor } from "solid-js";
import type { ItermImageEventSource } from "../terminal/itermImage";

export const VIEWPORT_ENTER_MARGIN_ROWS = 8;
export const VIEWPORT_EXIT_MARGIN_ROWS = 24;

export interface VerticalSpan {
  readonly y: number;
  readonly height: number;
}

function validSpan(span: VerticalSpan): boolean {
  return (
    Number.isFinite(span.y) &&
    Number.isFinite(span.height) &&
    span.height > 0
  );
}

export function verticalSpansNear(
  item: VerticalSpan,
  viewport: VerticalSpan,
  marginRows: number,
): boolean {
  if (!validSpan(item) || !validSpan(viewport)) return false;
  const margin = Number.isFinite(marginRows) ? Math.max(0, marginRows) : 0;
  return (
    item.y + item.height > viewport.y - margin &&
    item.y < viewport.y + viewport.height + margin
  );
}

export interface ViewportPresence {
  register(
    element: BoxRenderable,
    onChange: (visible: boolean) => void,
  ): () => void;
  dispose(): void;
}

export function createViewportPresence(
  viewport: Accessor<ScrollBoxRenderable | null>,
  events: ItermImageEventSource,
): ViewportPresence {
  interface Target {
    element: BoxRenderable;
    onChange: (visible: boolean) => void;
    visible: boolean;
  }

  const targets = new Map<symbol, Target>();
  let disposed = false;

  const evaluate = () => {
    if (disposed) return;
    const box = viewport();
    const vp = box?.viewport;
    const viewportValid =
      vp !== undefined &&
      !vp.isDestroyed &&
      validSpan({ y: vp.y, height: vp.height });
    const viewportHeight = viewportValid ? vp.height : 0;
    const exitMargin = Math.max(
      VIEWPORT_EXIT_MARGIN_ROWS,
      Math.ceil(viewportHeight),
    );

    for (const target of targets.values()) {
      const element = target.element;
      let next = false;
      if (viewportValid && !element.isDestroyed) {
        const span = { y: element.y, height: element.height };
        next = target.visible
          ? verticalSpansNear(span, vp, exitMargin)
          : verticalSpansNear(span, vp, VIEWPORT_ENTER_MARGIN_ROWS);
      }
      if (next === target.visible) continue;
      target.visible = next;
      target.onChange(next);
    }
  };

  events.on(CliRenderEvents.FRAME, evaluate);
  events.on(CliRenderEvents.RESIZE, evaluate);
  createEffect(() => {
    viewport();
    evaluate();
  });

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    events.off(CliRenderEvents.FRAME, evaluate);
    events.off(CliRenderEvents.RESIZE, evaluate);
    targets.clear();
  };
  onCleanup(dispose);

  return {
    register(element, onChange) {
      const id = Symbol("viewport-presence");
      targets.set(id, { element, onChange, visible: false });
      return () => {
        targets.delete(id);
      };
    },
    dispose,
  };
}
