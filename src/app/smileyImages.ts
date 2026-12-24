
import { createSignal, type Accessor } from "solid-js";
import { fetchProfilePhoto } from "../terminal/itermImage";

export type SmileyImageLoader = (
  url: string,
  options?: { signal?: AbortSignal },
) => Promise<Uint8Array>;

export const SMILEY_IMAGE_TIMEOUT_MS = 10_000;
export const SMILEY_IMAGE_MAX_BYTES = 512 * 1024;

export const defaultSmileyImageLoader: SmileyImageLoader = (url, options) =>
  fetchProfilePhoto(url, {
    signal: options?.signal,
    timeoutMs: SMILEY_IMAGE_TIMEOUT_MS,
    maxBytes: SMILEY_IMAGE_MAX_BYTES,
  });

export type SmileyImageState =
  | { status: "loading" }
  | { status: "loaded"; bytes: Uint8Array }
  | { status: "error" };

export interface SmileyImageCache {
  state(url: string): Accessor<SmileyImageState>;
  load(url: string): void;
  dispose(): void;
}

export function createSmileyImageCache(
  loader: SmileyImageLoader = defaultSmileyImageLoader,
): SmileyImageCache {
  interface Entry {
    state: Accessor<SmileyImageState>;
    setState: (value: SmileyImageState) => void;
    started: boolean;
    controller: AbortController | null;
  }

  const entries = new Map<string, Entry>();
  let disposed = false;

  const ensure = (url: string): Entry => {
    let entry = entries.get(url);
    if (!entry) {
      const [state, setState] = createSignal<SmileyImageState>({
        status: "loading",
      });
      entry = { state, setState, started: false, controller: null };
      entries.set(url, entry);
    }
    return entry;
  };

  const load = (url: string): void => {
    const entry = ensure(url);
    if (entry.started || disposed) return;
    entry.started = true;

    const controller = new AbortController();
    entry.controller = controller;

    let promise: Promise<Uint8Array>;
    try {
      promise = Promise.resolve(loader(url, { signal: controller.signal }));
    } catch (error) {
      promise = Promise.reject(error);
    }

    promise.then(
      (bytes) => {
        if (entry.controller === controller) entry.controller = null;
        if (disposed || controller.signal.aborted) return;
        if (bytes.byteLength === 0) {
          entry.setState({ status: "error" });
        } else {
          entry.setState({ status: "loaded", bytes });
        }
      },
      () => {
        if (entry.controller === controller) entry.controller = null;
        if (disposed || controller.signal.aborted) return;
        entry.setState({ status: "error" });
      },
    );
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const entry of entries.values()) {
      entry.controller?.abort();
      entry.controller = null;
    }
    entries.clear();
  };

  return {
    state: (url) => ensure(url).state,
    load,
    dispose,
  };
}
