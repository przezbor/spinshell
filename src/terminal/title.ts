
export const APP_TERMINAL_TITLE = "spinshell";

export interface TerminalTitleRenderer {
  setTerminalTitle(title: string): void;
}

export function applyTerminalTitle(
  renderer: TerminalTitleRenderer,
  title: string = APP_TERMINAL_TITLE,
): void {
  try {
    renderer.setTerminalTitle(title);
  } catch {
  }
}
