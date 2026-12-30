// link-vorschauen (youtube/spotify) laden und pro chat-screen cachen: jede url
// hoechstens einmal anfragen, fehler negativ cachen (keine retry-schleifen), beim
// unmount laufende abrufe abbrechen. tests injizieren loader ohne netz.

import { createSignal, type Accessor } from "solid-js";
import {
  EmbedPreviewError,
  embedLinkKey,
  fetchEmbedPreview,
  type EmbedLink,
  type EmbedPreview,
  type EmbedPreviewErrorCode,
} from "../spinchat/embeds";
import {
  PROFILE_PHOTO_MAX_BYTES,
  PROFILE_PHOTO_TIMEOUT_MS,
  fetchProfilePhoto,
} from "../terminal/itermImage";

export type EmbedPreviewLoader = (
  link: EmbedLink,
  options?: { signal?: AbortSignal },
) => Promise<EmbedPreview>;

export const defaultEmbedPreviewLoader: EmbedPreviewLoader = (link, options) =>
  fetchEmbedPreview(link, { signal: options?.signal });

export type EmbedPreviewErrorCodeOrUnknown =
  | EmbedPreviewErrorCode
  | "unknown";

export type EmbedPreviewState =
  | { status: "loading" }
  | { status: "loaded"; preview: EmbedPreview }
  | { status: "error"; errorCode: EmbedPreviewErrorCodeOrUnknown };

export interface EmbedPreviewCache {
  state(link: EmbedLink): Accessor<EmbedPreviewState>;
  load(link: EmbedLink): void;
  dispose(): void;
}

export function createEmbedPreviewCache(
  loader: EmbedPreviewLoader = defaultEmbedPreviewLoader,
): EmbedPreviewCache {
  interface Entry {
    state: Accessor<EmbedPreviewState>;
    setState: (value: EmbedPreviewState) => void;
    started: boolean;
    controller: AbortController | null;
  }

  const entries = new Map<string, Entry>();
  let disposed = false;

  const ensure = (key: string): Entry => {
    let entry = entries.get(key);
    if (!entry) {
      const [state, setState] = createSignal<EmbedPreviewState>({
        status: "loading",
      });
      entry = { state, setState, started: false, controller: null };
      entries.set(key, entry);
    }
    return entry;
  };

  const load = (link: EmbedLink): void => {
    const entry = ensure(embedLinkKey(link));
    if (entry.started || disposed) return;
    entry.started = true;

    const controller = new AbortController();
    entry.controller = controller;

    let promise: Promise<EmbedPreview>;
    try {
      promise = Promise.resolve(loader(link, { signal: controller.signal }));
    } catch (error) {
      promise = Promise.reject(error);
    }

    promise.then(
      (preview) => {
        if (entry.controller === controller) entry.controller = null;
        if (disposed || controller.signal.aborted) return;
        entry.setState({ status: "loaded", preview });
      },
      (error) => {
        if (entry.controller === controller) entry.controller = null;
        if (disposed || controller.signal.aborted) return;
        const errorCode: EmbedPreviewErrorCodeOrUnknown =
          error instanceof EmbedPreviewError ? error.code : "unknown";
        entry.setState({ status: "error", errorCode });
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
    state: (link) => ensure(embedLinkKey(link)).state,
    load,
    dispose,
  };
}

export type EmbedArtworkLoader = (
  url: string,
  options?: { signal?: AbortSignal },
) => Promise<Uint8Array>;

export const defaultEmbedArtworkLoader: EmbedArtworkLoader = (url, options) =>
  fetchProfilePhoto(url, {
    signal: options?.signal,
    timeoutMs: PROFILE_PHOTO_TIMEOUT_MS,
    maxBytes: PROFILE_PHOTO_MAX_BYTES,
  });

export type EmbedArtworkState =
  | { status: "loading" }
  | { status: "loaded"; bytes: Uint8Array }
  | { status: "error" };

export interface EmbedArtworkCache {
  state(url: string): Accessor<EmbedArtworkState>;
  load(url: string): void;
  dispose(): void;
}

export function createEmbedArtworkCache(
  loader: EmbedArtworkLoader = defaultEmbedArtworkLoader,
): EmbedArtworkCache {
  interface Entry {
    state: Accessor<EmbedArtworkState>;
    setState: (value: EmbedArtworkState) => void;
    started: boolean;
    controller: AbortController | null;
  }

  const entries = new Map<string, Entry>();
  let disposed = false;

  const ensure = (url: string): Entry => {
    let entry = entries.get(url);
    if (!entry) {
      const [state, setState] = createSignal<EmbedArtworkState>({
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
