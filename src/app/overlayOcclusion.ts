// ueberdeckungs-registry fuer modale fenster und native bild-overlays: jedes modalframe
// registriert seine kartenflaeche; ein overlay liefert in gettarget() nur dann null, wenn
// seine slot-flaeche wirklich von einem fremden modal verdeckt wird. so werden bilder
// nicht bei jedem modal disposed/neu aufgebaut (flackern); eigene modale per owner-id.

import { createContext, useContext } from "solid-js";

export interface OverlayOcclusionRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface OverlayOcclusionRegistry {
  register(
    owner: symbol,
    getRect: () => OverlayOcclusionRect | null,
  ): () => void;
  isOccluded(
    rect: OverlayOcclusionRect,
    ignoredOwner?: symbol | null,
  ): boolean;
}

function rectsOverlap(
  a: OverlayOcclusionRect,
  b: OverlayOcclusionRect,
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function createOverlayOcclusionRegistry(): OverlayOcclusionRegistry {
  const entries = new Map<symbol, () => OverlayOcclusionRect | null>();
  return {
    register(owner, getRect) {
      entries.set(owner, getRect);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (entries.get(owner) === getRect) entries.delete(owner);
      };
    },
    isOccluded(rect, ignoredOwner) {
      for (const [owner, getRect] of entries) {
        if (ignoredOwner && owner === ignoredOwner) continue;
        const other = getRect();
        if (!other) continue;
        if (rectsOverlap(rect, other)) return true;
      }
      return false;
    },
  };
}

export const OverlayOcclusionContext =
  createContext<OverlayOcclusionRegistry | null>(null);

export const ModalOwnerContext = createContext<symbol | null>(null);

export function useOverlayOcclusion(): OverlayOcclusionRegistry | null {
  return useContext(OverlayOcclusionContext);
}

export function useModalOwner(): symbol | null {
  return useContext(ModalOwnerContext);
}
