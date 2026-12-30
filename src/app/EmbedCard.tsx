
import {
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  type JSX,
} from "solid-js";
import { useRenderer } from "@opentui/solid";
import type {
  BoxRenderable,
  MouseEvent as OpenTUIMouseEvent,
  ScrollBoxRenderable,
} from "@opentui/core";
import { t, type TranslationKey } from "../i18n";
import {
  formatEmbedDuration,
  type EmbedLink,
  type SpotifyEmbedType,
} from "../spinchat/embeds";
import {
  createItermImageOverlay,
  createMarkerRaster,
  fitItermImageSize,
  getItermImageNativeSession,
  readImageDimensions,
  resolveItermImageTarget,
  type ItermImageCellSize,
  type ItermImageEventSource,
} from "../terminal/itermImage";
import { useTheme } from "../theme";
import type {
  EmbedArtworkCache,
  EmbedPreviewCache,
  EmbedPreviewState,
} from "./embedPreviews";
import { nativeImageProtocol } from "./imageProtocol";
import { useModalOwner, useOverlayOcclusion } from "./overlayOcclusion";
import type { ImageProtocolPreference } from "./settings";

export interface EmbedCardProps {
  link: EmbedLink;
  previewCache: EmbedPreviewCache;
  artworkCache: EmbedArtworkCache;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  imageProtocol: ImageProtocolPreference;
  cellSize: ItermImageCellSize | null;
  visible: boolean;
  onOpen(url: string): void;
}

type EmbedTypeKey = SpotifyEmbedType | "video";

const LEFT_BUTTON = 0;
const EMBED_CARD_WIDTH = 80;
const ARTWORK_SLOT_WIDTH = 8;
const ARTWORK_MAX_HEIGHT = 3;
const CARD_CHROME_WIDTH = 3;
const HEADER_GAP = 1;
const COLUMN_GAP = 1;
const ELLIPSIS = "...";

// kartenhoehe in zeilen fuer windowing im transcript; muss zu den bedingten
// textzeilen der karte passen (kopf + inhalt).
export function embedCardHeight(state: EmbedPreviewState): number {
  if (state.status === "loading") return 2;
  if (state.status === "error") return 3;
  const preview = state.preview;
  const artist =
    preview.provider === "youtube" ? preview.author : preview.artist;
  const album = preview.provider === "spotify" ? preview.album : "";
  const duration =
    preview.provider === "spotify"
      ? formatEmbedDuration(preview.durationMs)
      : "";
  const textRows =
    1 +
    (artist.length > 0 ? 1 : 0) +
    (album.length > 0 ? 1 : 0) +
    (duration.length > 0 ? 1 : 0);
  return 1 + Math.max(ARTWORK_MAX_HEIGHT, textRows);
}

const PROVIDER_GLYPHS: Record<EmbedLink["provider"], string> = {
  youtube: "▶",
  spotify: "♫",
};

const PROVIDER_LABEL_KEYS: Record<EmbedLink["provider"], TranslationKey> = {
  youtube: "embed.provider.youtube",
  spotify: "embed.provider.spotify",
};

const TYPE_LABEL_KEYS: Record<EmbedTypeKey, TranslationKey> = {
  video: "embed.type.video",
  track: "embed.type.track",
  album: "embed.type.album",
  playlist: "embed.type.playlist",
  artist: "embed.type.artist",
};

const GENERIC_KEYS: Record<
  "youtube" | "spotifyTrack" | "spotifyAlbum" | "spotifyPlaylist" | "spotifyArtist",
  TranslationKey
> = {
  youtube: "embed.generic.youtube",
  spotifyTrack: "embed.generic.spotifyTrack",
  spotifyAlbum: "embed.generic.spotifyAlbum",
  spotifyPlaylist: "embed.generic.spotifyPlaylist",
  spotifyArtist: "embed.generic.spotifyArtist",
};

function typeKeyForLink(link: EmbedLink): TranslationKey {
  return TYPE_LABEL_KEYS[link.provider === "youtube" ? "video" : link.type];
}

function genericKeyForLink(link: EmbedLink): TranslationKey {
  if (link.provider === "youtube") return GENERIC_KEYS.youtube;
  switch (link.type) {
    case "track":
      return GENERIC_KEYS.spotifyTrack;
    case "album":
      return GENERIC_KEYS.spotifyAlbum;
    case "playlist":
      return GENERIC_KEYS.spotifyPlaylist;
    case "artist":
      return GENERIC_KEYS.spotifyArtist;
  }
}

function displayWidth(text: string): number {
  return Bun.stringWidth(text);
}

function truncateText(text: string, maxWidth: number): string {
  if (maxWidth <= 0) return "";
  if (displayWidth(text) <= maxWidth) return text;
  const ellipsisWidth = displayWidth(ELLIPSIS);
  if (maxWidth <= ellipsisWidth) return ELLIPSIS.slice(0, maxWidth);
  const limit = maxWidth - ellipsisWidth;
  let width = 0;
  let result = "";
  for (const char of text) {
    const charWidth = displayWidth(char);
    if (width + charWidth > limit) break;
    result += char;
    width += charWidth;
  }
  return `${result}${ELLIPSIS}`;
}

function ArtworkPlaceholder(props: {
  width: number;
  height: number;
}): JSX.Element {
  const theme = useTheme();
  return (
    <box
      id="embed-artwork-placeholder"
      width={props.width}
      height={props.height}
      flexShrink={0}
      backgroundColor={theme.background.base}
    />
  );
}

function EmbedArtwork(props: {
  url: string;
  placeholder: { width: number; height: number };
  cache: EmbedArtworkCache;
  cellSize: ItermImageCellSize | null;
  imageProtocol: ImageProtocolPreference;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  visible: boolean;
}): JSX.Element {
  const renderer = useRenderer();
  const theme = useTheme();
  const occlusion = useOverlayOcclusion();
  const modalOwner = useModalOwner();
  const state = createMemo(() => props.cache.state(props.url)());
  const [decodeFailed, setDecodeFailed] = createSignal(false);
  const [overlayFailed, setOverlayFailed] = createSignal(false);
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

  const loaded = () => {
    if (decodeFailed()) return null;
    if (props.imageProtocol === "iterm2" && overlayFailed()) return null;
    const current = state();
    return current.status === "loaded" ? current : null;
  };
  const dimensions = createMemo(() => {
    const image = loaded();
    if (!image) return null;
    return readImageDimensions(image.bytes);
  });
  const fitted = createMemo(() => {
    const dims = dimensions();
    if (!dims) return null;
    return fitItermImageSize(
      dims,
      props.placeholder.width,
      ARTWORK_MAX_HEIGHT,
      props.cellSize,
    );
  });
  const slotWidth = () => fitted()?.width ?? props.placeholder.width;
  const slotHeight = () => fitted()?.height ?? props.placeholder.height;
  const overlayEnabled = () =>
    props.imageProtocol === "iterm2" &&
    !overlayFailed() &&
    loaded() !== null &&
    dimensions() !== null &&
    fitted() !== null;

  createEffect(() => {
    const image = loaded();
    const protocol = props.imageProtocol;
    const visible = props.visible;
    if (!visible || !image || protocol !== "iterm2" || overlayFailed()) return;

    const overlay = createItermImageOverlay({
      renderer: props.imageEvents,
      write: (bytes) => {
        const session = getItermImageNativeSession(renderer);
        if (!session) throw new Error("Terminal session unavailable");
        return session.write(bytes);
      },
      image: image.bytes,
      getTarget: () => {
        const geometry = fitted();
        if (!geometry) return null;
        return resolveItermImageTarget({
          slot: slotRef,
          viewport: props.viewport?.viewport ?? null,
          terminalWidth: renderer.width,
          terminalHeight: renderer.height,
          fit: geometry.fit,
          background: theme.background.raised,
          suspended: false,
          isOccluded: (rect) => occlusion?.isOccluded(rect, modalOwner) ?? false,
        });
      },
      onToggleMarker: () =>
        setMarkerFlip((value) => (value === 0 ? 1 : 0)),
      onError: () => setOverlayFailed(true),
    });
    renderer.requestRender();
    onCleanup(() => overlay.dispose());
  });

  const visibleImage = () => (props.visible ? loaded() : null);
  const placeholderWidth = () =>
    !props.visible && loaded() !== null
      ? slotWidth()
      : props.placeholder.width;
  const placeholderHeight = () =>
    !props.visible && loaded() !== null
      ? slotHeight()
      : props.placeholder.height;

  return (
    <Show
      when={visibleImage()}
      fallback={
        <ArtworkPlaceholder
          width={placeholderWidth()}
          height={placeholderHeight()}
        />
      }
    >
      {(image) => (
        <Show
          when={overlayEnabled()}
          fallback={
            <Show
              when={props.imageProtocol !== "iterm2"}
              fallback={
                <ArtworkPlaceholder
                  width={placeholderWidth()}
                  height={placeholderHeight()}
                />
              }
            >
              <image
                id="embed-artwork-image"
                source={image().bytes}
                width={slotWidth()}
                height={slotHeight()}
                protocol={nativeImageProtocol(props.imageProtocol)}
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
            id="embed-artwork-marker"
            width={slotWidth()}
            height={slotHeight()}
            flexShrink={0}
            backgroundColor={theme.background.raised}
          >
            <text
              fg={theme.background.raised}
              bg={theme.background.raised}
              wrapMode="none"
              selectable={false}
            >
              {createMarkerRaster(slotWidth(), slotHeight(), markerFlip())}
            </text>
          </box>
        </Show>
      )}
    </Show>
  );
}

export function EmbedCard(props: EmbedCardProps): JSX.Element {
  const theme = useTheme();
  const [hovered, setHovered] = createSignal(false);

  createEffect(() => {
    if (props.visible) props.previewCache.load(props.link);
  });
  const previewState = createMemo(() => props.previewCache.state(props.link)());
  const isLoading = () => previewState().status === "loading";
  const isError = () => previewState().status === "error";
  const loadedPreview = () => {
    const current = previewState();
    return current.status === "loaded" ? current.preview : null;
  };

  const accent = () =>
    props.link.provider === "youtube"
      ? theme.embed.youtube
      : theme.embed.spotify;
  const glyph = () => PROVIDER_GLYPHS[props.link.provider];
  const cardBackground = () =>
    hovered() ? theme.background.hovered : theme.background.raised;

  const [cardColumns, setCardColumns] = createSignal(EMBED_CARD_WIDTH);
  let cardRef: BoxRenderable | null = null;
  const bindCard = (element: BoxRenderable | null) => {
    if (cardRef) cardRef.onSizeChange = undefined;
    cardRef = element;
    if (!element) return;
    const sync = () => {
      const width = element.width;
      if (Number.isFinite(width) && width > 0) setCardColumns(width);
    };
    element.onSizeChange = sync;
    sync();
  };
  onCleanup(() => {
    if (cardRef) cardRef.onSizeChange = undefined;
    cardRef = null;
  });
  const contentColumns = () => Math.max(1, cardColumns() - CARD_CHROME_WIDTH);
  const textColumns = () =>
    Math.max(1, contentColumns() - ARTWORK_SLOT_WIDTH - COLUMN_GAP);
  const fit = (text: string) => truncateText(text, textColumns());
  const fitContent = (text: string) => truncateText(text, contentColumns());

  const handleMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onOpen(props.link.url);
  };

  return (
    <box
      ref={bindCard}
      id="embed-card"
      flexDirection="row"
      width={EMBED_CARD_WIDTH}
      maxWidth="100%"
      alignSelf="flex-start"
      flexShrink={0}
      backgroundColor={cardBackground()}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={handleMouseDown}
    >
      <box width={1} flexShrink={0} backgroundColor={accent()} />
      <box
        flexDirection="column"
        flexGrow={1}
        minWidth={0}
        paddingLeft={1}
        paddingRight={1}
      >
        <box
          flexDirection="row"
          width="100%"
          alignItems="center"
          gap={HEADER_GAP}
        >
          <text fg={accent()} selectable={false}>
            <b>{glyph()}</b>
          </text>
          <text fg={theme.text.base} selectable={false}>
            <b>{t(PROVIDER_LABEL_KEYS[props.link.provider])}</b>
          </text>
          <text fg={theme.text.faint} selectable={false}>
            ·
          </text>
          <text fg={theme.text.muted} selectable={false}>
            {t(typeKeyForLink(props.link))}
          </text>
          <box flexGrow={1} />
          <text
            fg={hovered() ? theme.accent[300] : theme.text.faint}
            selectable={false}
          >
            ↗
          </text>
        </box>

        <Switch>
          <Match when={isLoading()}>
            <text
              fg={theme.text.muted}
              wrapMode="none"
              selectable={false}
            >
              {fitContent(t("embed.loading"))}
            </text>
          </Match>
          <Match when={isError()}>
            <box flexDirection="column" width="100%" minWidth={0}>
              <text
                fg={theme.text.base}
                wrapMode="none"
                selectable={false}
              >
                <b>{fitContent(t(genericKeyForLink(props.link)))}</b>
              </text>
              <text
                fg={theme.text.faint}
                wrapMode="none"
                selectable={false}
              >
                {fitContent(t("embed.unavailable"))}
              </text>
            </box>
          </Match>
          <Match when={loadedPreview()}>
            {(preview) => {
              const artworkUrl = () => {
                const current = preview();
                return current.provider === "youtube"
                  ? current.thumbnailUrl
                  : current.artworkUrl;
              };
              const artistText = () => {
                const current = preview();
                return current.provider === "youtube"
                  ? current.author
                  : current.artist;
              };
              const artistLabel = () => {
                const current = preview();
                if (current.provider === "spotify" && current.type === "playlist") {
                  return t("embed.by", { name: current.artist });
                }
                return current.provider === "youtube"
                  ? current.author
                  : current.artist;
              };
              const albumText = () => {
                const current = preview();
                return current.provider === "spotify" ? current.album : "";
              };
              const durationText = () => {
                const current = preview();
                return current.provider === "spotify"
                  ? formatEmbedDuration(current.durationMs)
                  : "";
              };
              return (
                <box
                  flexDirection="row"
                  width="100%"
                  gap={COLUMN_GAP}
                  alignItems="flex-start"
                >
                  <box
                    width={ARTWORK_SLOT_WIDTH}
                    height={ARTWORK_MAX_HEIGHT}
                    flexShrink={0}
                    flexDirection="row"
                  >
                    <Show
                      when={artworkUrl().length > 0}
                      fallback={
                        <ArtworkPlaceholder
                          width={ARTWORK_SLOT_WIDTH}
                          height={ARTWORK_MAX_HEIGHT}
                        />
                      }
                    >
                      <EmbedArtwork
                        url={artworkUrl()}
                        placeholder={{
                          width: ARTWORK_SLOT_WIDTH,
                          height: ARTWORK_MAX_HEIGHT,
                        }}
                        cache={props.artworkCache}
                        cellSize={props.cellSize}
                        imageProtocol={props.imageProtocol}
                        viewport={props.viewport}
                        imageEvents={props.imageEvents}
                        visible={props.visible}
                      />
                    </Show>
                  </box>
                  <box
                    flexDirection="column"
                    flexGrow={1}
                    minWidth={0}
                  >
                    <text
                      fg={theme.text.base}
                      wrapMode="none"
                      selectable={false}
                    >
                      <b>{fit(preview().title)}</b>
                    </text>
                    <Show when={artistText().length > 0}>
                      <text
                        fg={theme.text.muted}
                        wrapMode="none"
                        selectable={false}
                      >
                        {fit(artistLabel())}
                      </text>
                    </Show>
                    <Show when={albumText().length > 0}>
                      <text
                        fg={theme.text.muted}
                        wrapMode="none"
                        selectable={false}
                      >
                        {fit(albumText())}
                      </text>
                    </Show>
                    <Show when={durationText().length > 0}>
                      <text
                        fg={theme.text.faint}
                        wrapMode="none"
                        selectable={false}
                      >
                        {durationText()}
                      </text>
                    </Show>
                  </box>
                </box>
              );
            }}
          </Match>
        </Switch>
      </box>
    </box>
  );
}
