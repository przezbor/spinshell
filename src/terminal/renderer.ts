// renderer-konfiguration: main-screen statt alternate screen (windows terminal und vs code
// blenden dort den scrollbalken aus); exit per ctrl+c und eigene exit-signale sind aus,
// weil die app logout, stream-schluss und renderer-cleanup selbst steuert (signale ueber
// terminal/signals.ts); synchronized-output "always" plus software-cursor, weil opentui
// den hardware-cursor pro frame wechselt und wezterm frames sonst sichtbar zerfallen (auto liefert dort false).

import type { CliRendererConfig } from "@opentui/core";

export const APP_EXIT_SIGNALS = [
  "SIGINT",
  "SIGTERM",
  "SIGQUIT",
  "SIGABRT",
  "SIGHUP",
  "SIGPIPE",
  "SIGBREAK",
  "SIGBUS",
] as const satisfies readonly NodeJS.Signals[];

export const APP_RENDERER_CONFIG = {
  exitOnCtrlC: false,
  exitSignals: [] as NodeJS.Signals[],
  screenMode: "main-screen",
  synchronizedOutput: "always",
} as const satisfies Partial<CliRendererConfig>;

export const RENDERER_MAX_LISTENERS = 50;

export function applyRendererListenerLimit(renderer: {
  setMaxListeners(n: number): unknown;
}): void {
  renderer.setMaxListeners(RENDERER_MAX_LISTENERS);
}
