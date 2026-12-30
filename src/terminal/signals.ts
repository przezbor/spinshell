// prozess-signale (sigint, sigterm usw.) laufen ueber denselben quit-pfad wie /quit
// und ctrl+c: erst session abmelden und offene verbindungen schliessen, dann renderer
// zerstoeren; opentuis eigene exit-listener sind deaktiviert. im daemon-modus trennt
// sighup (terminal zu) nur die tui, ohne logout.

import { APP_EXIT_SIGNALS } from "./renderer";

export interface QuitSignalTarget {
  on(event: string, listener: () => void): unknown;
  off(event: string, listener: () => void): unknown;
}

export interface QuitSignalRenderer {
  destroy(): void;
  once(event: "destroy", listener: () => void): unknown;
}

export interface QuitSignalOptions {
  target?: QuitSignalTarget;
  renderer: QuitSignalRenderer;
  getQuitHandler: () => (() => void) | null;
  signals?: readonly string[];
  onHangup?: () => void;
}

export function installQuitSignalHandlers(
  options: QuitSignalOptions,
): () => void {
  const target = options.target ?? process;
  const signals = options.signals ?? APP_EXIT_SIGNALS;
  const attached: { signal: string; listener: () => void }[] = [];
  let quitting = false;
  let removed = false;

  const handleSignal = (signal: string) => {
    if (quitting) return;
    quitting = true;
    if (signal === "SIGHUP" && options.onHangup) {
      options.onHangup();
      return;
    }
    const quit = options.getQuitHandler();
    if (quit) {
      quit();
      return;
    }
    options.renderer.destroy();
  };

  for (const signal of signals) {
    const listener = () => handleSignal(signal);
    try {
      target.on(signal, listener);
      attached.push({ signal, listener });
    } catch {
    }
  }

  const remove = () => {
    if (removed) return;
    removed = true;
    for (const entry of attached) {
      target.off(entry.signal, entry.listener);
    }
  };
  options.renderer.once("destroy", remove);
  return remove;
}
