// grafikprotokoll aufloesen: "auto" nutzt die opentui-ererkennung (kitty/sixel/etc.)
// und erkennt iterm2 selbst, weil opentui dafuer kein natives protokoll kennt.
// das aufgeloeste protokoll steuert native bilder und den iTerm2-osc-1337-overlay.

import { CliRenderEvents } from "@opentui/core";
import {
  createMemo,
  createSignal,
  onCleanup,
  type Accessor,
} from "solid-js";
import type { ItermImageEventSource } from "../terminal/itermImage";
import type { ImageProtocolPreference } from "./settings";

export type ResolvedImageProtocol = ImageProtocolPreference;

export interface ImageProtocolCapabilities {
  readonly terminal?: { readonly name?: string | null } | null;
  readonly multiplexer?: string | null;
  readonly image_protocol?: string | null;
}

export interface ImageProtocolRenderer {
  readonly capabilities: ImageProtocolCapabilities | null;
}

export function resolveImageProtocol(
  preference: ImageProtocolPreference,
  capabilities: ImageProtocolCapabilities | null | undefined,
): ResolvedImageProtocol {
  if (preference !== "auto") return preference;
  if (!capabilities) return "auto";
  if (capabilities.multiplexer !== "none") return "auto";
  const imageProtocol = capabilities.image_protocol;
  if (imageProtocol !== undefined && imageProtocol !== null && imageProtocol !== "auto") {
    return "auto";
  }
  const name = capabilities.terminal?.name?.trim().toLowerCase() ?? "";
  if (name === "iterm2" || name === "iterm.app") return "iterm2";
  return "auto";
}

export function nativeImageProtocol(
  protocol: ResolvedImageProtocol,
): "auto" | "sixel" | "kitty" {
  if (protocol === "sixel" || protocol === "kitty") return protocol;
  return "auto";
}

export function createResolvedImageProtocol(
  renderer: ImageProtocolRenderer,
  events: ItermImageEventSource,
  preference: Accessor<ImageProtocolPreference>,
): Accessor<ResolvedImageProtocol> {
  const [capabilities, setCapabilities] = createSignal<ImageProtocolCapabilities | null>(
    renderer.capabilities,
  );
  const sync = () => {
    const next = renderer.capabilities;
    if (capabilities() !== next) setCapabilities(next);
  };
  events.on(CliRenderEvents.CAPABILITIES, sync);
  sync();
  onCleanup(() => {
    events.off(CliRenderEvents.CAPABILITIES, sync);
  });
  return createMemo(() => resolveImageProtocol(preference(), capabilities()));
}
