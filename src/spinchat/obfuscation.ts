// zentrale kosmetische verschleierung fuer protokoll-literale: xor mit maske,
// base64-kodiert; reveal() dekodiert einmal und cached das ergebnis.

const MASK = 0x3f;
const cache = new Map<string, string>();

export function reveal(encoded: string): string {
  const cached = cache.get(encoded);
  if (cached !== undefined) return cached;
  const bytes = Uint8Array.from(
    atob(encoded),
    (char) => char.charCodeAt(0) ^ MASK,
  );
  const decoded = new TextDecoder().decode(bytes);
  cache.set(encoded, decoded);
  return decoded;
}
