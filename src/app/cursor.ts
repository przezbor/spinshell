// weich blinkender software-cursor: opentui blendet den hardware-cursor pro frame
// aus/ein, was bei schwankender frame-rate unregelmaessig blinkt. alle felder teilen
// sich einen controller/timer und zeichnen den cursor als post-process im frame-puffer;
// ohne feld- oder terminalfokus ist er unsichtbar und der timer gestoppt.

import type {
  CliRenderer,
  EditBufferRenderable,
  OptimizedBuffer,
} from "@opentui/core";
import { useRenderer } from "@opentui/solid";
import {
  createEffect,
  createSignal,
  onCleanup,
  type Accessor,
} from "solid-js";

export const CURSOR_BLINK_INTERVAL_MS = 530;

export interface BlinkingCursor {
  readonly visible: Accessor<boolean>;
  reset(): void;
}

interface BlinkToken {
  active: boolean;
}

interface BlinkController {
  readonly visible: Accessor<boolean>;
  add(token: BlinkToken): void;
  update(token: BlinkToken, active: boolean): void;
  reset(): void;
  remove(token: BlinkToken): void;
}

const controllers = new WeakMap<CliRenderer, BlinkController>();

function cursorGlyph(editor: EditBufferRenderable, offset: number): string {
  const glyph = editor.editBuffer.getTextRange(offset, offset + 1);
  if (glyph.length > 0) {
    return glyph === "\n" || glyph === "\r" || glyph === "\r\n" ? " " : glyph;
  }
  if (editor.plainText.length > 0) return " ";
  const placeholder = (editor as { placeholder?: unknown }).placeholder;
  if (typeof placeholder !== "string") return " ";
  return Array.from(placeholder)[0] ?? " ";
}

function drawSoftwareCursor(
  buffer: OptimizedBuffer,
  editor: EditBufferRenderable,
): void {
  const cursor = editor.visualCursor;
  const x = Math.trunc(editor.x) + cursor.visualCol;
  const y = Math.trunc(editor.y) + cursor.visualRow;
  if (x < 0 || y < 0 || x >= buffer.width || y >= buffer.height) return;
  const glyph = cursorGlyph(editor, cursor.offset);
  buffer.drawText(
    glyph,
    x,
    y,
    editor.backgroundColor,
    editor.cursorColor,
  );
}

function createController(renderer: CliRenderer): BlinkController {
  const [visible, setVisible] = createSignal(false);
  const tokens = new Set<BlinkToken>();
  let terminalFocused = true;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hasActiveToken = () => {
    for (const token of tokens) {
      if (token.active) return true;
    }
    return false;
  };

  const applyVisible = (next: boolean) => {
    if (visible() === next) return;
    setVisible(next);
    renderer.requestRender();
  };

  const stopTimer = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  };

  const schedule = () => {
    stopTimer();
    timer = setTimeout(() => {
      timer = undefined;
      if (!running) return;
      applyVisible(!visible());
      schedule();
    }, CURSOR_BLINK_INTERVAL_MS);
    const handle = timer as unknown as { unref?: () => void };
    handle.unref?.();
  };

  const sync = () => {
    const shouldRun = terminalFocused && hasActiveToken();
    if (shouldRun === running) return;
    running = shouldRun;
    if (shouldRun) {
      applyVisible(true);
      schedule();
    } else {
      stopTimer();
      applyVisible(false);
    }
  };

  const reset = () => {
    if (!running) return;
    applyVisible(true);
    schedule();
  };

  const handleFocus = () => {
    terminalFocused = true;
    sync();
  };

  const handleBlur = () => {
    terminalFocused = false;
    sync();
  };

  const postProcess = (buffer: OptimizedBuffer) => {
    if (!running || !visible()) return;
    const editor = renderer.currentFocusedEditor;
    if (!editor) return;
    drawSoftwareCursor(buffer, editor);
  };

  renderer.on("focus", handleFocus);
  renderer.on("blur", handleBlur);
  renderer.addPostProcessFn(postProcess);

  return {
    visible,
    add(token) {
      tokens.add(token);
    },
    update(token, active) {
      if (token.active === active) return;
      const activating = active && !token.active;
      token.active = active;
      const wasRunning = running;
      sync();
      if (activating && terminalFocused && wasRunning) reset();
    },
    reset,
    remove(token) {
      tokens.delete(token);
      sync();
      if (tokens.size > 0) return;
      running = false;
      stopTimer();
      renderer.off("focus", handleFocus);
      renderer.off("blur", handleBlur);
      renderer.removePostProcessFn(postProcess);
      controllers.delete(renderer);
    },
  };
}

export function useBlinkingCursor(
  active: () => boolean = () => true,
): BlinkingCursor {
  const renderer = useRenderer();
  let controller = controllers.get(renderer);
  if (!controller) {
    controller = createController(renderer);
    controllers.set(renderer, controller);
  }
  const token: BlinkToken = { active: false };
  controller.add(token);

  createEffect(() => {
    controller.update(token, active());
  });
  onCleanup(() => controller.remove(token));

  return {
    visible: controller.visible,
    reset: () => controller.reset(),
  };
}
