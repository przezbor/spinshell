
import {
  createClipboard as defaultCreateClipboard,
  createHostClipboard as defaultCreateHostClipboard,
  createRendererClipboardAdapter as defaultCreateTerminalAdapter,
  stripAnsiSequences,
  type ClipboardOptions,
  type ClipboardService,
  type HostClipboardService,
  type RendererClipboardBoundary,
  type TerminalClipboardAdapter,
} from "@opentui/core";

export interface ClipboardIO {
  readText(): Promise<string | null>;
  writeText(text: string): Promise<boolean>;
  dispose?(): void | Promise<void>;
}

export interface RendererClipboardDeps {
  createHostClipboard?: () => HostClipboardService;
  createClipboard?: (options: ClipboardOptions) => ClipboardService;
  createTerminalAdapter?: (
    renderer: RendererClipboardBoundary,
  ) => TerminalClipboardAdapter;
}

export function sanitizeClipboardPaste(text: string): string {
  return stripAnsiSequences(text).replace(
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g,
    "",
  );
}

function disposeHostQuietly(host: HostClipboardService): void {
  try {
    void Promise.resolve(host.dispose()).catch(() => undefined);
  } catch {
  }
}

export function createRendererClipboard(
  renderer: RendererClipboardBoundary,
  deps: RendererClipboardDeps = {},
): ClipboardIO {
  const createHost = deps.createHostClipboard ?? defaultCreateHostClipboard;
  const createService = deps.createClipboard ?? defaultCreateClipboard;
  const createTerminal =
    deps.createTerminalAdapter ?? defaultCreateTerminalAdapter;

  let service: ClipboardService | null = null;
  let creationFailed = false;
  let disposed = false;
  let disposePromise: Promise<void> | null = null;

  const fallbackWrite = (text: string): boolean => {
    try {
      return renderer.copyToClipboardOSC52(text);
    } catch {
      return false;
    }
  };

  const getService = (): ClipboardService | null => {
    if (service) return service;
    if (creationFailed || disposed) return null;

    let host: HostClipboardService | null = null;
    try {
      host = createHost();
      const terminal = createTerminal(renderer);
      service = createService({ host, terminal });
      return service;
    } catch {
      creationFailed = true;
      if (host) disposeHostQuietly(host);
      return null;
    }
  };

  const readText = async (): Promise<string | null> => {
    if (disposed) return null;
    const active = getService();
    if (!active) return null;

    try {
      const result = await active.read({
        preferredTypes: ["text/plain"],
        selection: "clipboard",
      });
      if (disposed || result.status !== "read") return null;

      const { mimeType, bytes } = result.representation;
      const essence =
        mimeType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
      if (essence !== "text/plain" || bytes.byteLength === 0) return null;
      return new TextDecoder().decode(bytes);
    } catch {
      return null;
    }
  };

  const writeText = async (text: string): Promise<boolean> => {
    if (disposed || text.length === 0) return false;
    const active = getService();
    if (!active) return fallbackWrite(text);

    try {
      const result = await active.writeText(text, {
        destination: "best-available",
      });
      if (disposed) return false;
      return (
        result.host.status === "written" ||
        result.terminal.status === "attempted"
      );
    } catch {
      return false;
    }
  };

  const dispose = (): Promise<void> => {
    if (disposePromise) return disposePromise;
    disposed = true;
    const active = service;
    service = null;
    disposePromise = (async () => {
      if (!active) return;
      try {
        await active.dispose();
      } catch {
      }
    })();
    return disposePromise;
  };

  return { readText, writeText, dispose };
}
