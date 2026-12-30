
const WORD_CHAR = /[\p{L}\p{N}_]/u;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const mentionPatternCache = new Map<string, RegExp>();
const MENTION_PATTERN_CACHE_LIMIT = 256;

function mentionPattern(trimmed: string): RegExp {
  const cached = mentionPatternCache.get(trimmed);
  if (cached) return cached;
  const escaped = escapeRegExp(trimmed);
  const startsWord = WORD_CHAR.test(trimmed[0] ?? "");
  const endsWord = WORD_CHAR.test(trimmed[trimmed.length - 1] ?? "");
  const prefix = startsWord ? "(?<![\\p{L}\\p{N}_])" : "";
  const suffix = endsWord ? "(?![\\p{L}\\p{N}_])" : "";
  const pattern = new RegExp(`${prefix}${escaped}${suffix}`, "iu");
  if (mentionPatternCache.size >= MENTION_PATTERN_CACHE_LIMIT) {
    const oldest = mentionPatternCache.keys().next().value;
    if (oldest !== undefined) mentionPatternCache.delete(oldest);
  }
  mentionPatternCache.set(trimmed, pattern);
  return pattern;
}

export function mentionsNick(text: string, nick: string): boolean {
  const trimmed = nick.trim();
  if (trimmed.length === 0 || text.length === 0) return false;
  return mentionPattern(trimmed).test(text);
}
