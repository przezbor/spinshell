
import { For, Show, createEffect, createMemo, createSignal, onCleanup, type JSX } from "solid-js";
import { useRenderer } from "@opentui/solid";
import {
  NativeImage,
  type BoxRenderable,
  type ScrollBoxRenderable,
} from "@opentui/core";
import { formatTime, t, tKey } from "../i18n";
import type { RoomUserEntry, TranscriptEntry } from "../spinchat/chat/client";
import { extractEmbedLink, type EmbedLink } from "../spinchat/embeds";
import { EmbedCard } from "./EmbedCard";
import type {
  EmbedArtworkCache,
  EmbedPreviewCache,
} from "./embedPreviews";
import {
  buildSmileyUrl,
  fitSmileyCellSize,
  tokenizeSmileys,
  type SmileyCellMetrics,
  type SmileyTextToken,
  type SmileyToken,
} from "../spinchat/smileys";
import { getDecodedGif } from "./gifFrames";
import { getPngForRgba } from "../terminal/pngEncode";
import {
  createItermImageOverlay,
  createMarkerRaster,
  getItermImageNativeSession,
  resolveItermImageTarget,
  type ItermImageEventSource,
} from "../terminal/itermImage";
import { createItermImageMetrics } from "./imageOverlay";
import { useModalOwner, useOverlayOcclusion } from "./overlayOcclusion";
import {
  DEFAULT_TEXT_FORMATTING,
  textFormatStyle,
  type ImageProtocolPreference,
  type TextFormat,
  type TextFormatting,
} from "./settings";
import {
  createViewportPresence,
  type ViewportPresence,
} from "./viewportVisibility";
import { useTheme } from "../theme";
import { mentionsNick } from "../spinchat/chat/mentions";
import type { SmileyImageCache } from "./smileyImages";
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
  smileyCache: SmileyImageCache;
  smileyWebHost: string;
  viewport?: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  imageProtocol?: ImageProtocolPreference;
  ownNick?: string;
  highlightMentions?: boolean;
  showTimestamps?: boolean;
  userColors?: UserColors;
  textFormatting?: TextFormatting;
  embedPreviewCache: EmbedPreviewCache;
  embedArtworkCache: EmbedArtworkCache;
  onOpenEmbed(url: string): void;
}

interface ColumnWidths {
  time: number;
  prefix: number;
}

function prefixMarker(entry: TranscriptEntry): "-->" | "<--" | "-!-" | null {
  if (entry.direction === "in") return "-->";
  if (entry.direction === "out") return "<--";
  if (entry.warning) return "-!-";
  return null;
}

type FlowMode = "message" | "emote" | "notice";

type FlowItem =
  | { kind: "text"; text: string }
  | { kind: "smiley"; token: SmileyToken };

const EVENT_NICK_PARAM_KEYS = ["nick", "user", "op", "by", "nicks"] as const;

interface EventSegment {
  text: string;
  color: string;
  nick?: boolean;
}

function eventMarker(params: NonNullable<TranscriptEntry["params"]>): string {
  const values: string[] = [];
  for (const value of Object.values(params)) {
    if (typeof value === "string") values.push(value);
    else if (Array.isArray(value)) values.push(...value);
  }
  let marker = "\uE000";
  while (values.some((value) => value.includes(marker))) marker += "\uE000";
  return marker;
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

function splitFlowText(text: string): string[] {
  return text.match(/\s*\S+\s*|\s+/g) ?? [];
}

function buildFlowRows(tokens: readonly SmileyTextToken[]): FlowItem[][] {
  const rows: FlowItem[][] = [[]];
  const current = () => rows[rows.length - 1]!;
  for (const token of tokens) {
    if (token.kind === "smiley") {
      current().push({ kind: "smiley", token });
      continue;
    }
    const lines = token.text.split("\n");
    lines.forEach((line, index) => {
      if (index > 0) rows.push([]);
      for (const part of splitFlowText(line)) {
        current().push({ kind: "text", text: part });
      }
    });
  }
  return rows;
}

function FlowText(props: {
  text: string;
  color: string;
  format?: TextFormat;
}): JSX.Element {
  return (
    <text wrapMode="none">
      <span
        style={{
          fg: props.color,
          ...textFormatStyle(props.format ?? "normal"),
        }}
      >
        {props.text}
      </span>
    </text>
  );
}

const SMILEY_ITERM_WRITE_DELAY_MS = 16;
const SMILEY_ITERM_SETTLE_DELAY_MS = 30;

function SmileyFlowImage(props: {
  token: SmileyToken;
  url: string;
  cache: SmileyImageCache;
  color: string;
  cellSize: SmileyCellMetrics | null;
  imageProtocol: ImageProtocolPreference;
  textFormat: TextFormat;
  visible: boolean;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  background: string;
}): JSX.Element {
  const renderer = useRenderer();
  const occlusion = useOverlayOcclusion();
  const modalOwner = useModalOwner();
  const state = props.cache.state(props.url);
  const [decodeFailed, setDecodeFailed] = createSignal(false);
  const [overlayFailed, setOverlayFailed] = createSignal(false);
  const [animatedFrames, setAnimatedFrames] = createSignal<
    readonly NativeImage[] | null
  >(null);
  const [frameIndex, setFrameIndex] = createSignal(0);
  const [markerFlip, setMarkerFlip] = createSignal<0 | 1>(0);
  let slotRef: BoxRenderable | null = null;

  createEffect(() => {
    if (props.visible) props.cache.load(props.url);
  });
  createEffect(() => {
    props.url;
    props.imageProtocol;
    setDecodeFailed(false);
    setOverlayFailed(false);
  });
  const fit = createMemo(() =>
    fitSmileyCellSize(
      props.token.smiley.widthPx,
      props.token.smiley.heightPx,
      props.cellSize,
    ),
  );
  const loaded = () => {
    if (decodeFailed()) return null;
    if (props.imageProtocol === "iterm2" && overlayFailed()) return null;
    const current = state();
    return current.status === "loaded" ? current : null;
  };

  const visibleImage = () => (props.visible ? loaded() : null);
  const showUnloadedPlaceholder = () => !props.visible && loaded() !== null;
  const overlayEnabled = () =>
    props.imageProtocol === "iterm2" &&
    !overlayFailed() &&
    visibleImage() !== null;

  createEffect(() => {
    const protocol = props.imageProtocol;
    const image = loaded();
    const visible = props.visible;
    setAnimatedFrames(null);
    if (!visible || !image || protocol === "iterm2") return;
    const decoded = getDecodedGif(image.bytes);
    if (!decoded) return;
    const frames: NativeImage[] = [];
    try {
      for (const frame of decoded.frames) {
        frames.push(
          NativeImage.fromRgba(
            frame.rgba,
            decoded.width,
            decoded.height,
            decoded.width * 4,
          ),
        );
      }
    } catch {
      for (const frame of frames) frame.dispose();
      return;
    }
    setAnimatedFrames(frames);
    setFrameIndex(0);
    let index = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      const frame = decoded.frames[index];
      if (!frame) return;
      timer = setTimeout(() => {
        timer = null;
        index = (index + 1) % frames.length;
        setFrameIndex(index);
        schedule();
      }, frame.delayMs);
    };
    schedule();
    onCleanup(() => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      setAnimatedFrames(null);
      for (const frame of frames) frame.dispose();
    });
  });

  createEffect(() => {
    const protocol = props.imageProtocol;
    const image = loaded();
    const visible = props.visible;
    if (protocol !== "iterm2" || !visible || !image || overlayFailed()) return;
    const decoded = getDecodedGif(image.bytes);
    let index = 0;
    const overlay = createItermImageOverlay({
      renderer: props.imageEvents,
      write: (bytes) => {
        const session = getItermImageNativeSession(renderer);
        if (!session) throw new Error("Terminal session unavailable");
        return session.write(bytes);
      },
      getImage: () => {
        if (!decoded) return image.bytes;
        const frame = decoded.frames[index] ?? decoded.frames[0]!;
        return getPngForRgba(frame.rgba, decoded.width, decoded.height);
      },
      getTarget: () => {
        const currentFit = fit();
        return resolveItermImageTarget({
          slot: slotRef,
          viewport: props.viewport?.viewport ?? null,
          terminalWidth: renderer.width,
          terminalHeight: renderer.height,
          fit: currentFit.fit,
          background: props.background,
          suspended: false,
          isOccluded: (rect) =>
            occlusion?.isOccluded(rect, modalOwner) ?? false,
        });
      },
      onToggleMarker: () =>
        setMarkerFlip((value) => (value === 0 ? 1 : 0)),
      onError: () => setOverlayFailed(true),
      delayMs: SMILEY_ITERM_WRITE_DELAY_MS,
      settleDelayMs: SMILEY_ITERM_SETTLE_DELAY_MS,
    });
    renderer.requestRender();
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (decoded) {
      const schedule = () => {
        const frame = decoded.frames[index];
        if (!frame) return;
        timer = setTimeout(() => {
          timer = null;
          index = (index + 1) % decoded.frames.length;
          overlay.refresh();
          schedule();
        }, frame.delayMs);
      };
      schedule();
    }
    onCleanup(() => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      overlay.dispose();
    });
  });

  const nativeSource = (image: { bytes: Uint8Array }) => {
    const frames = animatedFrames();
    if (frames && frames.length > 0) {
      return frames[frameIndex() % frames.length]!;
    }
    return image.bytes;
  };
  const nativeProtocol = () =>
    props.imageProtocol === "kitty" ? "kitty" : "sixel";

  return (
    <Show
      when={visibleImage()}
      fallback={
        <Show
          when={showUnloadedPlaceholder()}
          fallback={
            <FlowText
              text={props.token.code}
              color={props.color}
              format={props.textFormat}
            />
          }
        >
          <box width={fit().width} height={fit().height} flexShrink={0} />
        </Show>
      }
    >
      {(image) => (
        <Show
          when={overlayEnabled()}
          fallback={
            <Show
              when={props.imageProtocol !== "iterm2"}
              fallback={
                <FlowText
                  text={props.token.code}
                  color={props.color}
                  format={props.textFormat}
                />
              }
            >
              <image
                source={nativeSource(image())}
                width={fit().width}
                height={fit().height}
                protocol={nativeProtocol()}
                fit="fit"
                flexShrink={0}
                onError={() => setDecodeFailed(true)}
              />
            </Show>
          }
        >
          <box
            ref={(element) => {
              slotRef = element ?? null;
            }}
            width={fit().width}
            height={fit().height}
            flexShrink={0}
            backgroundColor={props.background}
          >
            <text
              fg={props.background}
              bg={props.background}
              wrapMode="none"
              selectable={false}
            >
              {createMarkerRaster(fit().width, fit().height, markerFlip())}
            </text>
          </box>
        </Show>
      )}
    </Show>
  );
}

function FlowContent(props: {
  tokens: readonly SmileyTextToken[];
  mode: FlowMode;
  cache: SmileyImageCache;
  webHost: string;
  cellSize: SmileyCellMetrics | null;
  imageProtocol: ImageProtocolPreference;
  textFormat: TextFormat;
  visible: boolean;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  background: string;
  overrideColor?: string;
}): JSX.Element {
  const theme = useTheme();
  const rows = createMemo(() => buildFlowRows(props.tokens));
  const contentColor = () =>
    props.mode === "notice"
      ? theme.chat.notice
      : (props.overrideColor ??
        (props.mode === "emote" ? theme.chat.emote : theme.chat.message));

  return (
    <box flexDirection="column" width="100%">
      <For each={rows()}>
        {(row, rowIndex) => (
          <box flexDirection="row" flexWrap="wrap" width="100%">
            <Show when={rowIndex() === 0}>
              <Show when={props.mode === "emote"}>
                <FlowText text="* " color={theme.text.muted} />
              </Show>
              <Show when={props.mode === "notice"}>
                <FlowText
                  text={`${t("transcript.noticePrefix")} `}
                  color={theme.chat.notice}
                  format="bold"
                />
              </Show>
            </Show>
            <Show when={row.length === 0}>
              <FlowText
                text=" "
                color={contentColor()}
                format={props.textFormat}
              />
            </Show>
            <For each={row}>
              {(item) =>
                item.kind === "text" ? (
                  <FlowText
                    text={item.text}
                    color={contentColor()}
                    format={props.textFormat}
                  />
                ) : (
                  <SmileyFlowImage
                    token={item.token}
                    url={buildSmileyUrl(item.token.smiley.name, props.webHost)}
                    cache={props.cache}
                    color={contentColor()}
                    cellSize={props.cellSize}
                    imageProtocol={props.imageProtocol}
                    textFormat={props.textFormat}
                    visible={props.visible}
                    viewport={props.viewport}
                    imageEvents={props.imageEvents}
                    background={props.background}
                  />
                )
              }
            </For>
          </box>
        )}
      </For>
    </box>
  );
}

function EntryView(props: {
  entry: TranscriptEntry;
  columns: ColumnWidths;
  users?: readonly RoomUserEntry[];
  smileyCache: SmileyImageCache;
  smileyWebHost: string;
  cellSize: SmileyCellMetrics | null;
  imageProtocol: ImageProtocolPreference;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  ownNick?: string;
  highlightMentions?: boolean;
  showTimestamps: boolean;
  userColors?: UserColors;
  textFormatting: TextFormatting;
  embedPreviewCache: EmbedPreviewCache;
  embedArtworkCache: EmbedArtworkCache;
  presence: ViewportPresence;
  onOpenEmbed(url: string): void;
}): JSX.Element {
  const theme = useTheme();
  const formatting = () => props.textFormatting;
  const entry = () => props.entry;
  const timeLabel = () => `[${formatTime(entry().ts)}]`;
  const content = () => {
    const current = entry();
    if (current.key) return tKey(current.key as string, current.params);
    return current.text ?? "";
  };
  const isFlowEntry = () => {
    const type = entry().type;
    return type === "message" || type === "emote" || type === "notice";
  };
  const flowTokens = createMemo<SmileyTextToken[]>(() =>
    isFlowEntry() ? tokenizeSmileys(content()) : [],
  );
  const hasFlowSmileys = createMemo(() =>
    flowTokens().some((token) => token.kind === "smiley"),
  );
  const embedLink = createMemo<EmbedLink | null>(() => {
    const current = entry();
    if (current.type !== "message" && current.type !== "emote") return null;
    return extractEmbedLink(content());
  });
  const [mediaVisible, setMediaVisible] = createSignal(false);
  let releasePresence: (() => void) | null = null;
  const bindRoot = (element: BoxRenderable | null) => {
    releasePresence?.();
    releasePresence = null;
    if (!element) return;
    if (!hasFlowSmileys() && !embedLink()) return;
    releasePresence = props.presence.register(element, setMediaVisible);
  };
  onCleanup(() => {
    releasePresence?.();
    releasePresence = null;
  });
  const eventTextColor = () =>
    entry().direction === "out"
      ? theme.chat.leaveText
      : entry().direction === "in"
        ? theme.chat.joinText
        : theme.chat.message;
  const eventSegments = createMemo<EventSegment[]>(() => {
    const current = entry();
    const single = (text: string): EventSegment[] => [
      { text, color: eventTextColor() },
    ];
    const params = current.params;
    if (current.type !== "system" || !current.key || !params) {
      return single(content());
    }
    const marker = eventMarker(params);
    const colors = new Map<string, string>();
    const markedParams: Record<
      string,
      string | number | readonly string[]
    > = { ...params };
    let hasNickParam = false;
    const wrapNick = (nick: string): string => {
      const bracketId = String(colors.size);
      const baseId = String(colors.size + 1);
      const user = props.users ? findRoomUser(props.users, nick) : undefined;
      const status =
        eventNickValue(current.nickStatuses, nick) ?? user?.status;
      const rights =
        user?.rights ?? eventNickValue(current.nickRights, nick);
      colors.set(
        bracketId,
        userBracketColor(theme, status !== undefined ? { status } : undefined),
      );
      colors.set(
        baseId,
        resolveNickColor(theme, {
          nick,
          self:
            props.ownNick !== undefined &&
            nick.toLowerCase() === props.ownNick.toLowerCase(),
          users: props.users,
          status,
          rights,
          userColors: props.userColors,
        }),
      );
      hasNickParam = true;
      return (
        `${marker}${bracketId}${marker}<` +
        `${marker}${baseId}${marker}${nick}` +
        `${marker}${bracketId}${marker}>` +
        `${marker}e${marker}`
      );
    };
    for (const key of EVENT_NICK_PARAM_KEYS) {
      const value = params[key];
      if (typeof value === "string") {
        if (value.length > 0 && value !== "-") {
          markedParams[key] = wrapNick(value);
        }
      } else if (Array.isArray(value)) {
        markedParams[key] = value.map((item) =>
          item.length > 0 && item !== "-" ? wrapNick(item) : item,
        );
      }
    }
    if (!hasNickParam) return single(content());
    const marked = tKey(current.key, markedParams);
    const segments: EventSegment[] = [];
    const markerPattern = new RegExp(`${marker}(\\d+|e)${marker}`, "g");
    let active: string | null = null;
    let last = 0;
    let match: RegExpExecArray | null;
    const pushText = (text: string): void => {
      if (!text) return;
      const color =
        active !== null
          ? (colors.get(active) ?? eventTextColor())
          : eventTextColor();
      const nick = active !== null;
      segments.push({ text, color, ...(nick ? { nick: true } : {}) });
    };
    while ((match = markerPattern.exec(marked)) !== null) {
      pushText(marked.slice(last, match.index));
      const code = match[1];
      active = code === "e" ? null : (code ?? null);
      last = match.index + match[0].length;
    }
    pushText(marked.slice(last));
    return segments.length > 0 ? segments : single("");
  });
  const hasNick = () =>
    entry().type === "message" || entry().type === "emote";
  const markerLabel = () => prefixMarker(entry());
  const eventColor = () =>
    entry().warning
      ? theme.chat.warning
      : entry().direction === "out"
        ? theme.chat.leave
        : entry().direction === "in"
          ? theme.chat.join
          : theme.chat.system;
  const roomUser = () => {
    const current = entry();
    const roomUsers = props.users;
    if (!roomUsers || !current.nick) return undefined;
    return findRoomUser(roomUsers, current.nick);
  };
  const assignedColor = () => userColorFor(props.userColors, entry().nick);
  const messageColor = () => assignedColor() ?? theme.chat.message;
  const emoteColor = () => assignedColor() ?? theme.chat.emote;
  const nickColor = () => {
    const current = entry();
    return resolveNickColor(theme, {
      nick: current.nick,
      self: current.self,
      users: props.users,
      rights: current.rights,
      userColors: props.userColors,
    });
  };
  const bracketColor = () => userBracketColor(theme, roomUser());
  const isMention = () => {
    const current = entry();
    if (props.highlightMentions !== true || current.self) return false;
    if (current.type !== "message" && current.type !== "emote") return false;
    return mentionsNick(content(), props.ownNick ?? "");
  };

  return (
    <box
      ref={bindRoot}
      flexDirection="row"
      flexShrink={0}
      width="100%"
      alignItems="flex-start"
    >
      <Show when={props.showTimestamps}>
        <box width={props.columns.time} flexShrink={0} height={1}>
          <text wrapMode="none" fg={theme.chat.timestamp}>
            {timeLabel()}
          </text>
        </box>
      </Show>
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
        <Show when={props.columns.prefix > 0}>
          <box
            width={props.columns.prefix}
            flexShrink={0}
            height={1}
            flexDirection="row"
            justifyContent="flex-end"
          >
            <Show when={hasNick()}>
              <text wrapMode="none">
                <span
                  style={{
                    fg: bracketColor(),
                    ...textFormatStyle(formatting().nicknames),
                  }}
                >
                  {"<"}
                </span>
                <span
                  style={{
                    fg: nickColor(),
                    ...textFormatStyle(formatting().nicknames),
                  }}
                >
                  {entry().nick ?? ""}
                </span>
                <span
                  style={{
                    fg: bracketColor(),
                    ...textFormatStyle(formatting().nicknames),
                  }}
                >
                  {">"}
                </span>
              </text>
            </Show>
            <Show when={!hasNick() && markerLabel()}>
              {(marker) => (
                <text wrapMode="none" fg={eventColor()}>
                  {marker()}
                </text>
              )}
            </Show>
          </box>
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
          <Show when={entry().type === "message"}>
            <Show
              when={hasFlowSmileys()}
              fallback={
                <text wrapMode="word" width="100%">
                  <span
                    style={{
                      fg: isMention() ? theme.chat.mention : messageColor(),
                      ...textFormatStyle(
                        isMention() ? "bold" : formatting().chat,
                      ),
                    }}
                  >
                    {content()}
                  </span>
                </text>
              }
            >
              <FlowContent
                tokens={flowTokens()}
                mode="message"
                cache={props.smileyCache}
                webHost={props.smileyWebHost}
                cellSize={props.cellSize}
                imageProtocol={props.imageProtocol}
                textFormat={isMention() ? "bold" : formatting().chat}
                visible={mediaVisible()}
                viewport={props.viewport}
                imageEvents={props.imageEvents}
                background={theme.background.base}
                overrideColor={
                  isMention() ? theme.chat.mention : assignedColor()
                }
              />
            </Show>
          </Show>
          <Show when={entry().type === "emote"}>
            <Show
              when={hasFlowSmileys()}
              fallback={
                <text wrapMode="word" width="100%">
                  <span style={{ fg: theme.text.muted }}>* </span>
                  <span
                    style={{
                      fg: isMention() ? theme.chat.mention : emoteColor(),
                      ...textFormatStyle(
                        isMention() ? "bold" : formatting().chat,
                      ),
                    }}
                  >
                    {content()}
                  </span>
                </text>
              }
            >
              <FlowContent
                tokens={flowTokens()}
                mode="emote"
                cache={props.smileyCache}
                webHost={props.smileyWebHost}
                cellSize={props.cellSize}
                imageProtocol={props.imageProtocol}
                textFormat={isMention() ? "bold" : formatting().chat}
                visible={mediaVisible()}
                viewport={props.viewport}
                imageEvents={props.imageEvents}
                background={theme.background.base}
                overrideColor={
                  isMention() ? theme.chat.mention : assignedColor()
                }
              />
            </Show>
          </Show>
          <Show when={entry().type === "system"}>
            <text wrapMode="word" width="100%">
              <span style={{ fg: eventColor() }}>{"["}</span>
              <For each={eventSegments()}>
                {(segment) => (
                  <span
                    style={{
                      fg: segment.color,
                      ...textFormatStyle(
                        segment.nick
                          ? formatting().nicknames
                          : formatting().chat,
                      ),
                    }}
                  >
                    {segment.text}
                  </span>
                )}
              </For>
              <span style={{ fg: eventColor() }}>{"]"}</span>
            </text>
          </Show>
          <Show when={entry().type === "notice"}>
            <Show
              when={hasFlowSmileys()}
              fallback={
                <text wrapMode="word" width="100%">
                  <b>
                    <span style={{ fg: theme.chat.notice }}>
                      {t("transcript.noticePrefix")}
                    </span>
                  </b>
                  <span
                    style={{
                      fg: theme.chat.notice,
                      ...textFormatStyle(formatting().chat),
                    }}
                  >
                    {" "}
                    {content()}
                  </span>
                </text>
              }
            >
              <FlowContent
                tokens={flowTokens()}
                mode="notice"
                cache={props.smileyCache}
                webHost={props.smileyWebHost}
                cellSize={props.cellSize}
                imageProtocol={props.imageProtocol}
                textFormat={formatting().chat}
                visible={mediaVisible()}
                viewport={props.viewport}
                imageEvents={props.imageEvents}
                background={theme.background.base}
              />
            </Show>
          </Show>
          <Show when={entry().type === "error"}>
            <text wrapMode="word" width="100%">
              <span
                style={{
                  fg: theme.chat.error,
                  ...textFormatStyle(formatting().chat),
                }}
              >
                {content()}
              </span>
            </text>
          </Show>
          <Show when={embedLink()}>
            {(link) => (
              <EmbedCard
                link={link()}
                previewCache={props.embedPreviewCache}
                artworkCache={props.embedArtworkCache}
                viewport={props.viewport}
                imageProtocol={props.imageProtocol}
                cellSize={props.cellSize}
                imageEvents={props.imageEvents}
                visible={mediaVisible()}
                onOpen={props.onOpenEmbed}
              />
            )}
          </Show>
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

  const imageProtocol = () => props.imageProtocol ?? "sixel";
  const textFormatting = () => props.textFormatting ?? DEFAULT_TEXT_FORMATTING;
  const timestampsVisible = () => props.showTimestamps ?? true;
  const smileyCellSize = (): SmileyCellMetrics | null => cellSize();

  const columns = createMemo<ColumnWidths>((previous) => {
    const showTimestamps = timestampsVisible();
    let time = 0;
    let prefix = 0;
    for (const entry of props.entries) {
      if (showTimestamps) {
        const timeWidth = Bun.stringWidth(`[${formatTime(entry.ts)}]`);
        if (timeWidth > time) time = timeWidth;
      }
      if (entry.type === "message" || entry.type === "emote") {
        const nickText = entry.nick;
        if (nickText) {
          const nickWidth = Bun.stringWidth(`<${nickText}>`);
          if (nickWidth > prefix) prefix = nickWidth;
        }
      }
      const marker = prefixMarker(entry);
      if (marker) {
        const markerWidth = Bun.stringWidth(marker);
        if (markerWidth > prefix) prefix = markerWidth;
      }
    }
    if (previous && previous.time === time && previous.prefix === prefix) {
      return previous;
    }
    return { time, prefix };
  });

  return (
    <box flexDirection="column" width="100%">
      <Show
        when={props.entries.length > 0}
        fallback={
          <text fg={theme.text.faint} wrapMode="word" paddingLeft={1}>
            {props.emptyText}
          </text>
        }
      >
        <For each={props.entries}>
          {(entry) => (
            <EntryView
              entry={entry}
              columns={columns()}
              users={props.users}
              smileyCache={props.smileyCache}
              smileyWebHost={props.smileyWebHost}
              cellSize={smileyCellSize()}
              imageProtocol={imageProtocol()}
              viewport={props.viewport ?? null}
              imageEvents={props.imageEvents}
              ownNick={props.ownNick}
              highlightMentions={props.highlightMentions}
              showTimestamps={timestampsVisible()}
              userColors={props.userColors}
              textFormatting={textFormatting()}
              embedPreviewCache={props.embedPreviewCache}
              embedArtworkCache={props.embedArtworkCache}
              presence={presence}
              onOpenEmbed={props.onOpenEmbed}
            />
          )}
        </For>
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
