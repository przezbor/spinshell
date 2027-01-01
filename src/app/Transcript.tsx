
import { For, Show, createEffect, createMemo, createSignal, onCleanup, type JSX } from "solid-js";
import { useRenderer } from "@opentui/solid";
import {
  TextBuffer,
  TextBufferView,
  type BoxRenderable,
  type ScrollBoxRenderable,
} from "@opentui/core";
import {
  formatTime,
  getLocale,
  t,
  translate,
  type LocaleCode,
} from "../i18n";
import type { RoomUserEntry, TranscriptEntry } from "../spinchat/chat/client";
import { extractEmbedLink, type EmbedLink } from "../spinchat/embeds";
import { EmbedCard, embedCardHeight } from "./EmbedCard";
import type {
  EmbedArtworkCache,
  EmbedPreviewCache,
} from "./embedPreviews";
import type {
  ItermImageCellSize,
  ItermImageEventSource,
} from "../terminal/itermImage";
import { createItermImageMetrics } from "./imageOverlay";
import {
  DEFAULT_IMAGE_PROTOCOL,
  DEFAULT_TEXT_FORMATTING,
  textFormatStyle,
  type ImageProtocolPreference,
  type TextFormat,
  type TextFormatting,
} from "./settings";
import {
  applyNicknameTemplate,
  renderNicknameSegments,
  resolveEntryTemplate,
  resolveNicknameTemplate,
  segmentsToText,
  templateSignature,
  type TemplateOverrides,
  type TemplateSegment,
} from "./templates";
import {
  createViewportPresence,
  type ViewportPresence,
} from "./viewportVisibility";
import { useTheme } from "../theme";
import { mentionsNick } from "../spinchat/chat/mentions";
import {
  findRoomUser,
  resolveNickColor,
  userBracketColor,
  userColorFor,
  type UserColors,
} from "./userColors";

export interface TranscriptProps {
  entries: readonly TranscriptEntry[];
  emptyText: string;
  typingNick?: string | null;
  users?: readonly RoomUserEntry[];
  viewport?: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  imageProtocol?: ImageProtocolPreference;
  ownNick?: string;
  highlightMentions?: boolean;
  showTimestamps?: boolean;
  userColors?: UserColors;
  textFormatting?: TextFormatting;
  templateOverrides?: TemplateOverrides;
  embedPreviewCache: EmbedPreviewCache;
  embedArtworkCache: EmbedArtworkCache;
  active?: boolean;
  onOpenEmbed(url: string): void;
}

interface ColumnWidths {
  time: number;
  prefix: number;
}

interface EntryMetrics {
  prefixWidth: number;
  nicknameTemplate: string;
  timeLocale: LocaleCode | null;
  timeWidth: number;
}

interface EntryTextMetrics {
  locale: LocaleCode;
  signature: string;
  text: string;
  link: EmbedLink | null;
  width: number;
  lines: number;
}

interface EntryLayout {
  offsets: number[];
  total: number;
}

interface WindowSlice {
  start: number;
  end: number;
  top: number;
  bottom: number;
  entries: readonly TranscriptEntry[];
}

const entryMetricsCache = new WeakMap<TranscriptEntry, EntryMetrics>();
const entryTextMetricsCache = new WeakMap<TranscriptEntry, EntryTextMetrics>();
const WINDOW_THRESHOLD = 80;
const WINDOW_OVERSCAN_ROWS = 8;
const EMPTY_ENTRIES: readonly TranscriptEntry[] = [];
const EMPTY_WINDOW: WindowSlice = {
  start: 0,
  end: 0,
  top: 0,
  bottom: 0,
  entries: EMPTY_ENTRIES,
};

function entryContentText(entry: TranscriptEntry, locale: LocaleCode): string {
  if (entry.key) return translate(locale, entry.key, entry.params);
  return entry.text ?? "";
}

function entryEmbedLink(
  entry: TranscriptEntry,
  content: string,
): EmbedLink | null {
  if (entry.type !== "message" && entry.type !== "emote") return null;
  return extractEmbedLink(content);
}

function prefixMarker(entry: TranscriptEntry): "-->" | "<--" | "-!-" | null {
  if (entry.direction === "in") return "-->";
  if (entry.direction === "out") return "<--";
  if (entry.warning) return "-!-";
  return null;
}

function resolveEntry(
  entry: TranscriptEntry,
  overrides: TemplateOverrides | undefined,
  locale: LocaleCode,
) {
  if (entry.type === "message" || entry.type === "emote") {
    return resolveEntryTemplate(
      {
        type: entry.type,
        text: entryContentText(entry, locale),
        nick: entry.nick,
      },
      overrides,
      locale,
    );
  }
  if (entry.key) {
    return resolveEntryTemplate(
      { type: entry.type, key: entry.key, params: entry.params },
      overrides,
      locale,
    );
  }
  return resolveEntryTemplate(
    { type: entry.type, text: entry.text ?? "" },
    overrides,
    locale,
  );
}

function entryMetrics(
  entry: TranscriptEntry,
  nicknameTemplate: string,
): EntryMetrics {
  let metrics = entryMetricsCache.get(entry);
  if (metrics && metrics.nicknameTemplate === nicknameTemplate) return metrics;
  let prefixWidth = 0;
  if (entry.type === "message" || entry.type === "emote") {
    const nickText = entry.nick;
    if (nickText) {
      const nickWidth = Bun.stringWidth(
        applyNicknameTemplate(nickText, nicknameTemplate),
      );
      if (nickWidth > prefixWidth) prefixWidth = nickWidth;
    }
  }
  const marker = prefixMarker(entry);
  if (marker) {
    const markerWidth = Bun.stringWidth(marker);
    if (markerWidth > prefixWidth) prefixWidth = markerWidth;
  }
  metrics = {
    prefixWidth,
    nicknameTemplate,
    timeLocale: null,
    timeWidth: 0,
  };
  entryMetricsCache.set(entry, metrics);
  return metrics;
}

function eventNickValue<T>(
  values: Record<string, T> | undefined,
  nick: string,
): T | undefined {
  if (!values) return undefined;
  if (Object.prototype.hasOwnProperty.call(values, nick)) return values[nick];
  const lower = nick.toLowerCase();
  for (const [key, value] of Object.entries(values)) {
    if (key.toLowerCase() === lower) return value;
  }
  return undefined;
}

interface StyledSpan {
  text: string;
  style: { fg: string; bold?: true; italic?: true };
}

function spanStyle(
  fg: string,
  format: TextFormat,
  bold = false,
): StyledSpan["style"] {
  const style: StyledSpan["style"] = { fg, ...textFormatStyle(format) };
  if (bold) style.bold = true;
  return style;
}

function noticeSpans(
  segments: readonly TemplateSegment[],
  prefix: string,
  fg: string,
  format: TextFormat,
): StyledSpan[] {
  const display = segmentsToText(segments);
  const spans: StyledSpan[] = [];
  if (prefix.length === 0 || !display.startsWith(prefix)) {
    for (const segment of segments) {
      if (segment.text.length === 0) continue;
      spans.push({ text: segment.text, style: spanStyle(fg, format) });
    }
    return spans;
  }
  let remaining = prefix.length;
  for (const segment of segments) {
    if (segment.text.length === 0) continue;
    if (remaining <= 0) {
      spans.push({ text: segment.text, style: spanStyle(fg, format) });
      continue;
    }
    if (segment.text.length <= remaining) {
      spans.push({ text: segment.text, style: spanStyle(fg, format, true) });
      remaining -= segment.text.length;
      continue;
    }
    const head = segment.text.slice(0, remaining);
    const tail = segment.text.slice(remaining);
    spans.push({ text: head, style: spanStyle(fg, format, true) });
    if (tail.length > 0) {
      spans.push({ text: tail, style: spanStyle(fg, format) });
    }
    remaining = 0;
  }
  return spans;
}

function EntryView(props: {
  entry: TranscriptEntry;
  columns: ColumnWidths;
  users?: readonly RoomUserEntry[];
  cellSize: ItermImageCellSize;
  imageProtocol: ImageProtocolPreference;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  ownNick?: string;
  highlightMentions?: boolean;
  showTimestamps: boolean;
  userColors?: UserColors;
  textFormatting: TextFormatting;
  templateOverrides?: TemplateOverrides;
  embedPreviewCache: EmbedPreviewCache;
  embedArtworkCache: EmbedArtworkCache;
  presence: ViewportPresence;
  active: boolean;
  onOpenEmbed(url: string): void;
}): JSX.Element {
  const theme = useTheme();
  const entry = props.entry;
  const type = entry.type;
  const formatting = () => props.textFormatting;
  const locale = () => getLocale();
  const content = () => entryContentText(entry, locale());
  const resolved = createMemo(() =>
    resolveEntry(entry, props.templateOverrides, locale()),
  );
  const nicknameTemplate = createMemo(() =>
    resolveNicknameTemplate(props.templateOverrides, locale()),
  );
  const timeLabel = () => `[${formatTime(entry.ts)}]`;
  const hasNick = type === "message" || type === "emote";
  const marker = hasNick ? null : prefixMarker(entry);

  const eventTextColor = () => {
    if (entry.warning) return theme.chat.warningText;
    if (entry.direction === "out") return theme.chat.leaveText;
    if (entry.direction === "in") return theme.chat.joinText;
    return theme.chat.systemText;
  };
  const eventColor = () =>
    entry.warning
      ? theme.chat.warning
      : entry.direction === "out"
        ? theme.chat.leave
        : entry.direction === "in"
          ? theme.chat.join
          : theme.chat.system;
  const assignedColor = () => userColorFor(props.userColors, entry.nick);
  const messageColor = () => assignedColor() ?? theme.chat.message;
  const emoteColor = () => assignedColor() ?? theme.chat.emote;
  const isMention = () => {
    if (props.highlightMentions !== true || entry.self) return false;
    if (!hasNick) return false;
    const ownNick = props.ownNick;
    if (!ownNick) return false;
    return mentionsNick(content(), ownNick);
  };

  const prefixSpans = createMemo<StyledSpan[]>(() => {
    if (!hasNick) return [];
    const users = props.users;
    const user = users && entry.nick ? findRoomUser(users, entry.nick) : undefined;
    const bracket = userBracketColor(theme, user);
    const nick = resolveNickColor(theme, {
      nick: entry.nick,
      self: entry.self,
      users,
      rights: entry.rights,
    });
    const format = formatting().nicknames;
    return renderNicknameSegments(entry.nick ?? "", nicknameTemplate()).map(
      (segment) => ({
        text: segment.text,
        style: spanStyle(segment.kind === "nick" ? nick : bracket, format),
      }),
    );
  });

  const messageSpans = createMemo<StyledSpan[]>(() => {
    if (!hasNick) return [];
    const mention = isMention();
    const chatFormat = formatting().chat;
    const nickFormat = formatting().nicknames;
    const normalColor = type === "message" ? messageColor() : emoteColor();
    const users = props.users;
    const user = users && entry.nick ? findRoomUser(users, entry.nick) : undefined;
    const bracket = userBracketColor(theme, user);
    const nick = resolveNickColor(theme, {
      nick: entry.nick,
      self: entry.self,
      users,
      rights: entry.rights,
    });
    const spans: StyledSpan[] = [];
    for (const segment of resolved().segments) {
      if (segment.text.length === 0) continue;
      if (segment.kind === "nick") {
        spans.push({ text: segment.text, style: spanStyle(nick, nickFormat) });
      } else if (segment.kind === "nickWrapper") {
        spans.push({
          text: segment.text,
          style: spanStyle(bracket, nickFormat),
        });
      } else if (segment.kind === "value") {
        spans.push({
          text: segment.text,
          style: mention
            ? spanStyle(theme.chat.mention, "bold")
            : spanStyle(normalColor, chatFormat),
        });
      } else {
        spans.push({
          text: segment.text,
          style: spanStyle(theme.text.muted, chatFormat),
        });
      }
    }
    return spans;
  });

  const systemSpans = createMemo<StyledSpan[]>(() => {
    if (type !== "system") return [];
    const chatFormat = formatting().chat;
    const nickFormat = formatting().nicknames;
    const spans: StyledSpan[] = [];
    for (const segment of resolved().segments) {
      if (segment.text.length === 0) continue;
      if (segment.kind === "bracket") {
        spans.push({ text: segment.text, style: { fg: eventColor() } });
        continue;
      }
      if (segment.kind === "nick" || segment.kind === "nickWrapper") {
        const nick = segment.nick ?? "";
        const user = props.users ? findRoomUser(props.users, nick) : undefined;
        const status = eventNickValue(entry.nickStatuses, nick) ?? user?.status;
        if (segment.kind === "nickWrapper") {
          spans.push({
            text: segment.text,
            style: spanStyle(
              userBracketColor(
                theme,
                status !== undefined ? { status } : undefined,
              ),
              nickFormat,
            ),
          });
          continue;
        }
        const rights = user?.rights ?? eventNickValue(entry.nickRights, nick);
        spans.push({
          text: segment.text,
          style: spanStyle(
            resolveNickColor(theme, {
              nick,
              self:
                props.ownNick !== undefined &&
                nick.toLowerCase() === props.ownNick.toLowerCase(),
              users: props.users,
              status,
              rights,
            }),
            nickFormat,
          ),
        });
        continue;
      }
      spans.push({
        text: segment.text,
        style: spanStyle(eventTextColor(), chatFormat),
      });
    }
    return spans;
  });

  const noticeLineSpans = createMemo<StyledSpan[]>(() => {
    if (type !== "notice") return [];
    return noticeSpans(
      resolved().segments,
      t("transcript.noticePrefix"),
      theme.chat.notice,
      formatting().chat,
    );
  });

  const errorSpans = createMemo<StyledSpan[]>(() => {
    if (type !== "error") return [];
    const format = formatting().chat;
    const spans: StyledSpan[] = [];
    for (const segment of resolved().segments) {
      if (segment.text.length === 0) continue;
      spans.push({
        text: segment.text,
        style: spanStyle(theme.chat.error, format),
      });
    }
    return spans;
  });

  let prefixNode: JSX.Element;
  if (hasNick) {
    prefixNode = (
      <text
        width={props.columns.prefix}
        flexShrink={0}
        height={1}
        wrapMode="none"
        textAlign="right"
      >
        <For each={prefixSpans()}>
          {(segment) => <span style={segment.style}>{segment.text}</span>}
        </For>
      </text>
    );
  } else if (marker) {
    prefixNode = (
      <text
        width={props.columns.prefix}
        flexShrink={0}
        height={1}
        wrapMode="none"
        textAlign="right"
        fg={eventColor()}
      >
        {marker}
      </text>
    );
  } else {
    prefixNode = (
      <box width={props.columns.prefix} flexShrink={0} height={1} />
    );
  }

  const renderSpans = (spans: () => StyledSpan[]) => (
    <For each={spans()}>
      {(segment) => <span style={segment.style}>{segment.text}</span>}
    </For>
  );

  let contentNode: JSX.Element;
  if (hasNick) {
    contentNode = (
      <text wrapMode="word" width="100%">
        {renderSpans(messageSpans)}
      </text>
    );
  } else if (type === "system") {
    contentNode = (
      <text wrapMode="word" width="100%">
        {renderSpans(systemSpans)}
      </text>
    );
  } else if (type === "notice") {
    contentNode = (
      <text wrapMode="word" width="100%">
        {renderSpans(noticeLineSpans)}
      </text>
    );
  } else {
    contentNode = (
      <text wrapMode="word" width="100%">
        {renderSpans(errorSpans)}
      </text>
    );
  }

  const embedLink: EmbedLink | null = hasNick
    ? extractEmbedLink(content())
    : null;
  let rootElement: BoxRenderable | null = null;
  let embedNode: JSX.Element = null;
  if (embedLink) {
    const [mediaVisible, setMediaVisible] = createSignal(false);
    let releasePresence: (() => void) | null = null;
    createEffect(() => {
      const active = props.active;
      releasePresence?.();
      releasePresence = null;
      if (!active || !rootElement) {
        setMediaVisible(false);
        return;
      }
      releasePresence = props.presence.register(rootElement, setMediaVisible);
      onCleanup(() => {
        releasePresence?.();
        releasePresence = null;
      });
    });
    onCleanup(() => {
      releasePresence?.();
      releasePresence = null;
    });
    embedNode = (
      <EmbedCard
        link={embedLink}
        previewCache={props.embedPreviewCache}
        artworkCache={props.embedArtworkCache}
        viewport={props.viewport}
        imageProtocol={props.imageProtocol}
        cellSize={props.cellSize}
        imageEvents={props.imageEvents}
        visible={mediaVisible()}
        onOpen={props.onOpenEmbed}
      />
    );
  }
  const contentBody = embedNode ? [contentNode, embedNode] : contentNode;

  return (
    <box
      ref={(element) => {
        rootElement = element ?? null;
      }}
      flexDirection="row"
      flexShrink={0}
      width="100%"
      alignItems="flex-start"
    >
      {props.showTimestamps ? (
        <text
          width={props.columns.time}
          flexShrink={0}
          height={1}
          wrapMode="none"
          fg={theme.chat.timestamp}
        >
          {timeLabel()}
        </text>
      ) : null}
      <box
        flexDirection="row"
        alignItems="flex-start"
        flexGrow={1}
        minWidth={0}
        marginLeft={props.showTimestamps ? 1 : 0}
        border={["left"]}
        borderColor={theme.border.base}
        paddingLeft={1}
      >
        {props.columns.prefix > 0 ? prefixNode : null}
        <box
          flexDirection="column"
          flexGrow={1}
          minWidth={0}
          marginLeft={1}
          border={["left"]}
          borderColor={theme.border.base}
          paddingLeft={1}
        >
          {contentBody}
        </box>
      </box>
    </box>
  );
}

export function Transcript(props: TranscriptProps): JSX.Element {
  const theme = useTheme();
  const renderer = useRenderer();
  const { cellSize } = createItermImageMetrics(
    renderer,
    props.imageEvents,
  );
  const presence = createViewportPresence(
    () => props.viewport ?? null,
    props.imageEvents,
  );

  const imageProtocol = () =>
    props.imageProtocol ?? DEFAULT_IMAGE_PROTOCOL;
  const textFormatting = () => props.textFormatting ?? DEFAULT_TEXT_FORMATTING;
  const timestampsVisible = () => props.showTimestamps ?? true;
  const active = () => props.active ?? true;

  const [rootWidth, setRootWidth] = createSignal(0);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewportHeight, setViewportHeight] = createSignal(0);
  const [stickBottom, setStickBottom] = createSignal(true);
  let rootRef: BoxRenderable | null = null;
  const bindRoot = (element: BoxRenderable | null) => {
    if (rootRef) rootRef.onSizeChange = undefined;
    rootRef = element;
    if (!element) return;
    const sync = () => {
      const width = element.width;
      if (Number.isFinite(width) && width > 0) setRootWidth(Math.trunc(width));
    };
    element.onSizeChange = sync;
    sync();
  };
  onCleanup(() => {
    if (rootRef) rootRef.onSizeChange = undefined;
    rootRef = null;
  });

  const measureBuffer = TextBuffer.create(
    renderer.widthMethod,
    renderer.nativeScene,
    false,
  );
  const measureView = TextBufferView.create(measureBuffer);
  measureView.setWrapMode("word");
  onCleanup(() => {
    measureView.destroy();
    measureBuffer.destroy();
  });

  createEffect(() => {
    const box = props.viewport ?? null;
    if (!active() || !box || box.isDestroyed) return;
    const sync = () => {
      if (box.isDestroyed) return;
      const vp = box.viewport;
      if (!vp.isDestroyed) {
        const height = vp.height;
        if (Number.isFinite(height) && height > 0) {
          setViewportHeight(Math.trunc(height));
        }
      }
      syncPosition();
    };
    const syncPosition = () => {
      if (box.isDestroyed) return;
      const top = box.scrollTop;
      if (Number.isFinite(top)) setScrollTop(Math.max(0, Math.trunc(top)));
      const following =
        box.stickyScroll === true && box.stickyStart === "bottom";
      const max = following
        ? Math.max(0, box.scrollHeight - box.viewport.height)
        : 0;
      setStickBottom(following && Number.isFinite(top) && top >= max - 1);
    };
    const handleScroll = () => {
      syncPosition();
    };
    box.verticalScrollBar.on("change", handleScroll);
    box.viewport.on("resize", sync);
    sync();
    onCleanup(() => {
      if (box.isDestroyed) return;
      box.verticalScrollBar.off("change", handleScroll);
      box.viewport.off("resize", sync);
    });
  });

  const columns = createMemo<ColumnWidths>((previous) => {
    const showTimestamps = timestampsVisible();
    const locale = getLocale();
    const nicknameTemplate = resolveNicknameTemplate(
      props.templateOverrides,
      locale,
    );
    let time = 0;
    let prefix = 0;
    for (const entry of props.entries) {
      const metrics = entryMetrics(entry, nicknameTemplate);
      if (showTimestamps) {
        if (metrics.timeLocale !== locale) {
          metrics.timeWidth = Bun.stringWidth(`[${formatTime(entry.ts)}]`);
          metrics.timeLocale = locale;
        }
        if (metrics.timeWidth > time) time = metrics.timeWidth;
      }
      if (metrics.prefixWidth > prefix) prefix = metrics.prefixWidth;
    }
    if (previous && previous.time === time && previous.prefix === prefix) {
      return previous;
    }
    return { time, prefix };
  });

  const entryLayout = createMemo<EntryLayout | null>(() => {
    const width = rootWidth();
    if (width <= 0) return null;
    const showTimestamps = timestampsVisible();
    const cols = columns();
    const locale = getLocale();
    const overrides = props.templateOverrides;
    const signature = templateSignature(overrides, locale);
    const contentWidth =
      width -
      (showTimestamps ? cols.time + 1 : 0) -
      2 -
      (cols.prefix > 0 ? cols.prefix : 0) -
      3;
    if (contentWidth <= 0) return null;
    const entries = props.entries;
    const offsets = new Array<number>(entries.length + 1);
    offsets[0] = 0;
    let total = 0;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!;
      let metrics = entryTextMetricsCache.get(entry);
      if (
        !metrics ||
        metrics.locale !== locale ||
        metrics.signature !== signature
      ) {
        const content = entryContentText(entry, locale);
        const resolved = resolveEntry(entry, overrides, locale);
        metrics = {
          locale,
          signature,
          text: resolved.text,
          link: entryEmbedLink(entry, content),
          width: -1,
          lines: 1,
        };
        entryTextMetricsCache.set(entry, metrics);
      }
      if (metrics.width !== contentWidth) {
        measureBuffer.setText(metrics.text);
        const measured = measureView.measureForDimensions(contentWidth, 1);
        metrics.lines = Math.max(1, measured?.lineCount ?? 1);
        metrics.width = contentWidth;
      }
      let height = metrics.lines;
      if (metrics.link) {
        const previewState = props.embedPreviewCache.state(metrics.link)();
        height += embedCardHeight(previewState);
      }
      total += height;
      offsets[i + 1] = total;
    }
    return { offsets, total };
  });

  const windowSlice = createMemo<WindowSlice>((previous) => {
    const entries = props.entries;
    const count = entries.length;
    if (count <= WINDOW_THRESHOLD) {
      if (
        previous &&
        previous.start === 0 &&
        previous.end === count &&
        previous.top === 0 &&
        previous.bottom === 0 &&
        previous.entries === entries
      ) {
        return previous;
      }
      return { start: 0, end: count, top: 0, bottom: 0, entries };
    }
    const layout = entryLayout();
    if (!layout) {
      if (previous && previous.start === 0 && previous.end === 0 && previous.top === 0 && previous.bottom === 0) {
        return previous;
      }
      return EMPTY_WINDOW;
    }
    const offsets = layout.offsets;
    const height = Math.max(0, viewportHeight());
    // am klebenden unteren rand die neue gesamthoehe samt scrollbox-padding
    // nutzen, statt auf das naechste layout-event zu warten.
    const top = stickBottom()
      ? Math.max(0, layout.total + 2 - height)
      : Math.max(0, scrollTop());
    const rangeTop = top - 1 - WINDOW_OVERSCAN_ROWS;
    const rangeBottom = top + height - 1 + WINDOW_OVERSCAN_ROWS;

    let low = 0;
    let high = count;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (offsets[mid + 1]! > rangeTop) high = mid;
      else low = mid + 1;
    }
    const start = low;

    low = 0;
    high = count;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (offsets[mid]! >= rangeBottom) high = mid;
      else low = mid + 1;
    }
    const end = Math.max(start, low);
    const topHeight = offsets[start]!;
    const bottomHeight = layout.total - offsets[end]!;
    const slice = entries.slice(start, end);
    if (
      previous &&
      previous.start === start &&
      previous.end === end &&
      previous.top === topHeight &&
      previous.bottom === bottomHeight &&
      previous.entries.length === slice.length &&
      previous.entries.every((entry, index) => entry === slice[index])
    ) {
      return previous;
    }
    return {
      start,
      end,
      top: topHeight,
      bottom: bottomHeight,
      entries: slice,
    };
  });

  return (
    <box ref={bindRoot} flexDirection="column" width="100%">
      <Show
        when={props.entries.length > 0}
        fallback={
          <text fg={theme.text.faint} wrapMode="word" paddingLeft={1}>
            {props.emptyText}
          </text>
        }
      >
        <Show when={windowSlice().top > 0}>
          <box
            flexShrink={0}
            width="100%"
            height={windowSlice().top}
          />
        </Show>
        <For each={windowSlice().entries}>
          {(entry) => (
            <EntryView
              entry={entry}
              columns={columns()}
              users={props.users}
              cellSize={cellSize()}
              imageProtocol={imageProtocol()}
              viewport={props.viewport ?? null}
              imageEvents={props.imageEvents}
              ownNick={props.ownNick}
              highlightMentions={props.highlightMentions}
              showTimestamps={timestampsVisible()}
              userColors={props.userColors}
              textFormatting={textFormatting()}
              templateOverrides={props.templateOverrides}
              embedPreviewCache={props.embedPreviewCache}
              embedArtworkCache={props.embedArtworkCache}
              presence={presence}
              active={active()}
              onOpenEmbed={props.onOpenEmbed}
            />
          )}
        </For>
        <Show when={windowSlice().bottom > 0}>
          <box
            flexShrink={0}
            width="100%"
            height={windowSlice().bottom}
          />
        </Show>
      </Show>
      <Show when={props.typingNick}>
        {(nick) => (
          <box
            flexDirection="row"
            flexShrink={0}
            width="100%"
            alignItems="flex-start"
          >
            <Show when={timestampsVisible()}>
              <box width={columns().time} flexShrink={0} height={1} />
            </Show>
            <box
              flexDirection="row"
              alignItems="flex-start"
              flexGrow={1}
              minWidth={0}
              marginLeft={timestampsVisible() ? 1 : 0}
              border={["left"]}
              borderColor={theme.border.base}
              paddingLeft={1}
            >
              <Show when={columns().prefix > 0}>
                <box
                  width={columns().prefix}
                  flexShrink={0}
                  height={1}
                />
              </Show>
              <box
                flexDirection="column"
                flexGrow={1}
                minWidth={0}
                marginLeft={1}
                border={["left"]}
                borderColor={theme.border.base}
                paddingLeft={1}
              >
                <text wrapMode="word" width="100%">
                  <span style={{ fg: theme.chat.typing }}>
                    {t("transcript.typing", { nick: nick() })}
                  </span>
                </text>
              </box>
            </box>
          </box>
        )}
      </Show>
    </box>
  );
}
