
import type { ChatState } from "../spinchat/chat/client";
import { compareUserNicks } from "../spinchat/chat/userSort";

export interface NickCompletionSession {
  readonly start: number;
  readonly end: number;
  readonly matches: readonly string[];
  readonly index: number;
  readonly suffix: string;
  readonly expectedValue: string;
  readonly expectedCursor: number;
  readonly contextKey: string;
}

export interface NickCompletionRequest {
  value: string;
  cursor: number;
  candidates: readonly string[];
  contextKey: string;
  previous?: NickCompletionSession | null;
  direction?: 1 | -1;
}

export interface NickCompletionResult {
  value: string;
  cursor: number;
  start: number;
  end: number;
  replacement: string;
  session: NickCompletionSession;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(value, max));
}

function sortUniqueNicks(nicks: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of nicks) {
    const nick = raw.trim();
    if (nick.length === 0) continue;
    const key = nick.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(nick);
  }
  unique.sort(compareUserNicks);
  return unique;
}

export function collectNickCandidates(state: ChatState): string[] {
  const nicks: string[] = [];
  if (state.user) nicks.push(state.user);

  const view = state.activeView;
  if (view?.kind === "room") {
    const room = state.rooms[view.id];
    if (room) {
      for (const user of room.users) nicks.push(user.nick);
    }
  } else if (view?.kind === "dialog") {
    const dialog = state.dialogs[view.id];
    if (dialog) nicks.push(dialog.nick);
  } else {
    for (const key of state.dialogOrder) {
      const dialog = state.dialogs[key];
      if (dialog) nicks.push(dialog.nick);
    }
  }

  return sortUniqueNicks(nicks);
}

export function findNickMatches(
  query: string,
  candidates: readonly string[],
): string[] {
  if (query.length === 0) return [];
  const needle = query.toLowerCase();
  const seen = new Set<string>();
  const matches: string[] = [];
  for (const raw of candidates) {
    const nick = raw.trim();
    if (nick.length === 0) continue;
    const key = nick.toLowerCase();
    if (seen.has(key)) continue;
    if (!key.startsWith(needle)) continue;
    seen.add(key);
    matches.push(nick);
  }
  matches.sort(compareUserNicks);
  return matches;
}

export interface NickWordRange {
  start: number;
  end: number;
  query: string;
}

export function getNickWordAtCursor(
  value: string,
  cursor: number,
): NickWordRange | null {
  const position = clamp(cursor, 0, value.length);
  const isWhitespace = (char: string) => /\s/.test(char);

  let start = position;
  while (start > 0 && !isWhitespace(value[start - 1] ?? "")) start -= 1;
  let end = position;
  while (end < value.length && !isWhitespace(value[end] ?? "")) end += 1;

  if (start === end) return null;
  const query = value.slice(start, position);
  if (query.length === 0) return null;
  return { start, end, query };
}

export function completeNick(
  request: NickCompletionRequest,
): NickCompletionResult | null {
  const { value, contextKey, candidates } = request;
  const cursor = clamp(request.cursor, 0, value.length);
  const direction = request.direction ?? 1;
  const previous = request.previous ?? null;

  if (
    previous &&
    previous.contextKey === contextKey &&
    previous.expectedValue === value &&
    previous.expectedCursor === cursor &&
    previous.matches.length > 0 &&
    previous.start >= 0 &&
    previous.end >= previous.start &&
    previous.end <= value.length
  ) {
    const count = previous.matches.length;
    const current = clamp(previous.index, 0, count - 1);
    const nextIndex = (current + direction + count) % count;
    const replacement = `${previous.matches[nextIndex] ?? ""}${previous.suffix}`;
    const { start, end } = previous;
    const nextValue =
      value.slice(0, start) + replacement + value.slice(end);
    const nextCursor = start + replacement.length;
    const session: NickCompletionSession = {
      ...previous,
      end: nextCursor,
      index: nextIndex,
      expectedValue: nextValue,
      expectedCursor: nextCursor,
    };
    return {
      value: nextValue,
      cursor: nextCursor,
      start,
      end,
      replacement,
      session,
    };
  }

  const word = getNickWordAtCursor(value, cursor);
  if (!word) return null;
  const matches = findNickMatches(word.query, candidates);
  if (matches.length === 0) return null;

  const suffix = value.slice(0, word.start).trim().length === 0 ? ":" : "";
  const index = direction < 0 ? matches.length - 1 : 0;
  const replacement = `${matches[index] ?? ""}${suffix}`;
  const nextValue =
    value.slice(0, word.start) + replacement + value.slice(word.end);
  const nextCursor = word.start + replacement.length;
  const session: NickCompletionSession = {
    start: word.start,
    end: nextCursor,
    matches,
    index,
    suffix,
    expectedValue: nextValue,
    expectedCursor: nextCursor,
    contextKey,
  };
  return {
    value: nextValue,
    cursor: nextCursor,
    start: word.start,
    end: word.end,
    replacement,
    session,
  };
}
