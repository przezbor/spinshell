
const WORD_CHAR = /[\p{L}\p{N}_]/u;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function mentionsNick(text: string, nick: string): boolean {
  const trimmed = nick.trim();
  if (trimmed.length === 0 || text.length === 0) return false;
  const escaped = escapeRegExp(trimmed);
  const startsWord = WORD_CHAR.test(trimmed[0] ?? "");
  const endsWord = WORD_CHAR.test(trimmed[trimmed.length - 1] ?? "");
  const prefix = startsWord ? "(?<![\\p{L}\\p{N}_])" : "";
  const suffix = endsWord ? "(?![\\p{L}\\p{N}_])" : "";
  return new RegExp(`${prefix}${escaped}${suffix}`, "iu").test(text);
}
