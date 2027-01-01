
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  type JSX,
} from "solid-js";
import { useKeyboard, useRenderer, useTerminalDimensions } from "@opentui/solid";
import {
  TextAttributes,
  type InputRenderable,
  type MouseEvent as OpenTUIMouseEvent,
  type ScrollBoxRenderable,
} from "@opentui/core";
import { setLocale, t, tKey, type LocaleCode } from "../i18n";
import packageJson from "../../package.json";
import type {
  ActiveView,
  ChatClientContract,
  ChatState,
  DialogState,
  RoomState,
  RoomUserEntry,
  TranscriptEntry,
} from "../spinchat/chat/client";
import { reveal } from "../spinchat/obfuscation";
import {
  buildBrowserBlockUrl,
  buildBrowserProfileUrl,
} from "../spinchat/session";
import {
  UserInfoError,
  fetchUserInfo,
  type UserInfoLoader,
} from "../spinchat/userinfo";
import {
  ChannelsError,
  fetchChannels,
  type Channel,
  type ChannelsErrorCode,
  type ChannelsLoader,
} from "../spinchat/channels";
import {
  COLOR_PALETTE_COLUMNS,
  TRANSPARENT_COLOR,
  colorPalette,
  useTheme,
  type ColorOverrides,
  type ThemePreference,
} from "../theme";
import {
  executeCommand,
  filterCommands,
  isCommandInput,
  suggestCommands,
  type CommandContext,
  type SlashCommand,
} from "./commands";
import { CommandSuggestions } from "./CommandSuggestions";
import { Console } from "./Console";
import { useBlinkingCursor } from "./cursor";
import {
  collectNickCandidates,
  completeNick,
  type NickCompletionResult,
  type NickCompletionSession,
} from "./nickCompletion";
import { RECENT_EMOJI_LIMIT } from "./emojiPickerData";
import { SmileyPicker } from "./SmileyPicker";
import {
  createRendererClipboard,
  sanitizeClipboardPaste,
  type ClipboardIO,
} from "./clipboard";
import {
  connectionStatusRef,
  formatConnectionTime,
  formatLag,
} from "./connection";
import {
  BanListOverlay,
  ChannelsOverlay,
  ClientMenuOverlay,
  ConnectionErrorOverlay,
  HelpOverlay,
  OverlayHost,
  PaletteOverlay,
  QuitConfirmOverlay,
  RoomInfoOverlay,
  SessionOverlay,
  SpotifyLoginOverlay,
  UserColorOverlay,
  UserMenuOverlay,
} from "./Overlays";
import {
  SettingsControllerOverlay,
  createSettingsController,
} from "./SettingsController";
import { openExternalBrowser, type BrowserOpener } from "./browser";
import {
  nowPlayingErrorFeedback,
  nowPlayingPendingFeedback,
  nowPlayingResultFeedback,
  playbackFeedback,
  type NowPlayingAction,
} from "./nowPlaying";
import { createFileSpotifyTokenStore } from "./spotifyTokens";
import { createCombinedNowPlayingService } from "./nowPlayingService";
import { createSystemNowPlaying } from "../media/systemNowPlaying";
import {
  createSpotifyNowPlayingService,
  type SpotifyNowPlaying,
  type SpotifyNowPlayingService,
} from "../spotify/nowPlaying";
import {
  DEFAULT_IMAGE_PROTOCOL,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_TEXT_FORMATTING,
  type ChatBufferLimit,
  type ImageProtocolPreference,
  type PrivacySettings,
  type SidebarPosition,
  type SidebarPreference,
  type TextFormat,
  type TextFormatting,
} from "./settings";
import { Sidebar } from "./Sidebar";
import {
  type DialogProfileErrorCode,
  type DialogProfileState,
} from "./DialogProfile";
import {
  createItermImageEventHub,
  type ItermImageEventSource,
} from "../terminal/itermImage";
import { Transcript } from "./Transcript";
import {
  formatFeedbackText,
  type TemplateOverrides,
} from "./templates";
import {
  createEmbedArtworkCache,
  createEmbedPreviewCache,
  type EmbedArtworkCache,
  type EmbedArtworkLoader,
  type EmbedPreviewCache,
  type EmbedPreviewLoader,
} from "./embedPreviews";
import { createResolvedImageProtocol } from "./imageProtocol";
import type {
  Feedback,
  MessageRef,
  OverlayState,
  ScrollRegister,
} from "./types";
import {
  buildUserMenu,
  userMenuActionIndexes,
  type UserMenuAction,
} from "./userMenu";
import { CLIENT_MENU_ENTRIES } from "./clientMenu";
import {
  removeUserColor,
  setUserColor,
  userColorFor,
  type UserColors,
} from "./userColors";

type ActionOutcome = boolean | void | Promise<boolean | void>;

export interface ChatScreenProps {
  client: ChatClientContract;
  onLogout(): ActionOutcome;
  onQuit(): ActionOutcome;
  onDetach?(): void;
  onReconnect?(): void;
  reconnecting?: boolean;
  reconnectError?: MessageRef | null;
  themePreference: ThemePreference;
  onThemePreference?(preference: ThemePreference): void;
  sidebarPreference: SidebarPreference;
  onSidebarPreference?(preference: SidebarPreference): void;
  sidebarPosition: SidebarPosition;
  onSidebarPosition?(position: SidebarPosition): void;
  rejoinOnIdle: boolean;
  onRejoinOnIdle?(enabled: boolean): void;
  highlightMentions?: boolean;
  onHighlightMentions?(enabled: boolean): void;
  autoUpdateCheck?: boolean;
  onAutoUpdateCheck?(enabled: boolean): void;
  chatBufferLimit?: ChatBufferLimit;
  onChatBufferLimit?(limit: ChatBufferLimit): void;
  terminalBackground?: boolean;
  onTerminalBackground?(enabled: boolean): void;
  imageProtocol?: ImageProtocolPreference;
  onImageProtocol?(preference: ImageProtocolPreference): void;
  showTimestamps?: boolean;
  onShowTimestamps?(enabled: boolean): void;
  showAwayBackMessages?: boolean;
  onShowAwayBackMessages?(enabled: boolean): void;
  textFormatting?: TextFormatting;
  onTextFormatting?(formatting: TextFormatting): void;
  transparentBackground?: boolean;
  onTransparentBackground?(enabled: boolean): void;
  colorOverrides?: ColorOverrides;
  onColorOverrides?(overrides: ColorOverrides): void;
  userColors?: UserColors;
  onUserColors?(colors: UserColors): void;
  privacySettings?: PrivacySettings;
  onPrivacySettings?(settings: PrivacySettings): void;
  templateOverrides?: TemplateOverrides;
  onTemplateOverrides?(overrides: TemplateOverrides): void;
  loggedInMs?: number;
  onLoggedInMsChange?(totalMs: number): void;
  onLocaleChange?(code: LocaleCode): LocaleCode;
  userInfoLoader?: UserInfoLoader;
  channelsLoader?: ChannelsLoader;
  embedPreviewLoader?: EmbedPreviewLoader;
  embedArtworkLoader?: EmbedArtworkLoader;
  clipboard?: ClipboardIO;
  openBrowser?: BrowserOpener;
  nowPlayingService?: SpotifyNowPlayingService;
}

interface ScrollTarget {
  scrollBy(
    delta: number | { x: number; y: number },
    unit?: "absolute" | "viewport" | "content" | "step",
  ): void;
  scrollTo(position: number | { x: number; y: number }): void;
}

const FEEDBACK_TIMEOUT_MS = 4500;
const CONNECTION_TIME_TICK_MS = 60_000;
const LOGIN_TIME_PERSIST_INTERVAL_MS = 5000;
const LAG_TICK_MS = 1000;
const MESSAGE_HISTORY_LIMIT = 200;
const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;
const SIDEBAR_RIGHT_ICON = "◨";
const SIDEBAR_LEFT_ICON = "◧";
const SMILEY_FACE_PIXELS = [
  ".####.",
  "#.##.#",
  "######",
  ".#..#.",
] as const;
const BRAILLE_LEFT_BITS = [0x01, 0x02, 0x04, 0x40] as const;
const BRAILLE_RIGHT_BITS = [0x08, 0x10, 0x20, 0x80] as const;

function buildBrailleIcon(rows: readonly string[]): string {
  const width = rows[0]?.length ?? 0;
  let icon = "";
  for (let x = 0; x < width; x += 2) {
    let bits = 0;
    for (let y = 0; y < 4; y += 1) {
      const row = rows[y] ?? "";
      if (row[x] === "#") bits |= BRAILLE_LEFT_BITS[y] ?? 0;
      if (row[x + 1] === "#") bits |= BRAILLE_RIGHT_BITS[y] ?? 0;
    }
    icon += String.fromCodePoint(0x2800 + bits);
  }
  return icon;
}

const SMILEY_BUTTON_ICON = buildBrailleIcon(SMILEY_FACE_PIXELS);

function isEnterKey(key: { name: string }): boolean {
  return key.name === "return" || key.name === "enter";
}

const EMPTY_ENTRIES: readonly TranscriptEntry[] = [];

function keepSameItems<T>(
  previous: readonly T[] | undefined,
  next: readonly T[],
): readonly T[] {
  if (
    previous &&
    previous.length === next.length &&
    previous.every((item, index) => item === next[index])
  ) {
    return previous;
  }
  return next;
}

function viewKeyOf(view: ActiveView): string {
  return `${view.kind}:${view.id}`;
}

interface MountedTranscriptViewProps {
  viewKind: "room" | "dialog";
  viewId: string;
  active: boolean;
  state: ChatState;
  viewport: ScrollBoxRenderable | null;
  imageEvents: ItermImageEventSource;
  imageProtocol: ImageProtocolPreference;
  showTimestamps: boolean;
  ownNick?: string;
  highlightMentions?: boolean;
  userColors?: UserColors;
  textFormatting: TextFormatting;
  templateOverrides?: TemplateOverrides;
  embedPreviewCache: EmbedPreviewCache;
  embedArtworkCache: EmbedArtworkCache;
  onOpenEmbed(url: string): void;
}

function MountedTranscriptView(
  props: MountedTranscriptViewProps,
): JSX.Element {
  const entries = createMemo<readonly TranscriptEntry[]>((previous) => {
    if (!props.active) return previous ?? EMPTY_ENTRIES;
    const snapshot = props.state;
    const next =
      props.viewKind === "room"
        ? (snapshot.rooms[props.viewId]?.entries ?? EMPTY_ENTRIES)
        : (snapshot.dialogs[props.viewId]?.entries ?? EMPTY_ENTRIES);
    return keepSameItems(previous, next);
  });

  const users = createMemo<readonly RoomUserEntry[] | undefined>(
    (previous) => {
      if (!props.active) return previous;
      if (props.viewKind !== "room") return undefined;
      const room = props.state.rooms[props.viewId];
      if (!room) return undefined;
      return keepSameItems(previous, room.users);
    },
  );

  const emptyText = createMemo<string>((previous) => {
    if (!props.active) return previous ?? "";
    const snapshot = props.state;
    if (props.viewKind === "room") {
      const room = snapshot.rooms[props.viewId];
      if (room?.status === "joining") {
        return t("room.info.joiningHint", {
          room: room.visibleName || room.name,
        });
      }
      return t("chat.noEntries");
    }
    const dialog = snapshot.dialogs[props.viewId];
    if (dialog) {
      return t("chat.dialog.placeholder", { nick: dialog.nick });
    }
    return t("chat.noEntries");
  });

  const typingNick = createMemo<string | null>((previous) => {
    if (!props.active) return previous ?? null;
    if (props.viewKind !== "dialog") return null;
    const dialog = props.state.dialogs[props.viewId];
    return dialog?.typing ? dialog.nick : null;
  });

  return (
    <box visible={props.active} flexDirection="column" width="100%">
      <Transcript
        entries={entries()}
        emptyText={emptyText()}
        typingNick={typingNick()}
        users={users()}
        viewport={props.viewport}
        imageEvents={props.imageEvents}
        imageProtocol={props.imageProtocol}
        showTimestamps={props.showTimestamps}
        ownNick={props.ownNick}
        highlightMentions={props.highlightMentions}
        userColors={props.userColors}
        textFormatting={props.textFormatting}
        templateOverrides={props.templateOverrides}
        embedPreviewCache={props.embedPreviewCache}
        embedArtworkCache={props.embedArtworkCache}
        active={props.active}
        onOpenEmbed={props.onOpenEmbed}
      />
    </box>
  );
}

export function ChatScreen(props: ChatScreenProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const renderer = useRenderer();
  const imageEvents = createItermImageEventHub({
    on: (event, listener) => renderer.on(event, listener),
    off: (event, listener) => renderer.off(event, listener),
    requestRender: () => renderer.requestRender(),
    getCursorState: () => renderer.getCursorState(),
  });
  onCleanup(() => imageEvents.dispose());
  const resolvedImageProtocol = createResolvedImageProtocol(
    renderer,
    imageEvents,
    () => props.imageProtocol ?? DEFAULT_IMAGE_PROTOCOL,
  );
  const embedPreviewCache = createEmbedPreviewCache(props.embedPreviewLoader);
  const embedArtworkCache = createEmbedArtworkCache(props.embedArtworkLoader);
  onCleanup(() => {
    embedPreviewCache.dispose();
    embedArtworkCache.dispose();
  });

  let ownedClipboard: ClipboardIO | null = null;
  const clipboard = (): ClipboardIO => {
    if (props.clipboard) return props.clipboard;
    if (!ownedClipboard) ownedClipboard = createRendererClipboard(renderer);
    return ownedClipboard;
  };
  onCleanup(() => {
    const active = ownedClipboard;
    ownedClipboard = null;
    try {
      void Promise.resolve(active?.dispose?.()).catch(() => undefined);
    } catch {
    }
  });

  const [state, setState] = createSignal<ChatState>(props.client.getState());
  const [clock, setClock] = createSignal(Date.now());
  const [lagClock, setLagClock] = createSignal(Date.now());
  const [connectedAt, setConnectedAt] = createSignal<number | null>(null);
  const loginBaseMs = Math.max(0, Math.floor(props.loggedInMs ?? 0));
  const loginStartedAt = Date.now();
  let lastReportedLoggedInMs = loginBaseMs;
  const currentLoggedInMs = (now: number) =>
    loginBaseMs + Math.max(0, now - loginStartedAt);
  const reportLoggedInMs = (now = Date.now()) => {
    const total = currentLoggedInMs(now);
    if (total === lastReportedLoggedInMs) return;
    lastReportedLoggedInMs = total;
    props.onLoggedInMsChange?.(total);
  };
  const runAction = async (action: () => ActionOutcome) => {
    let ok = true;
    try {
      ok = (await action()) !== false;
    } catch {
      ok = false;
    }
    if (!ok && !unmounted) {
      setFeedback({ key: "chat.logoutFailed", tone: "error" });
    }
  };
  const requestLogout = () => {
    reportLoggedInMs();
    void runAction(() => props.onLogout());
  };
  const requestQuit = () => {
    reportLoggedInMs();
    void runAction(() => props.onQuit());
  };
  const [inputValue, setInputValue] = createSignal("");
  const [overlay, setOverlay] = createSignal<OverlayState | null>(null);
  const [quitConfirmChoice, setQuitConfirmChoice] = createSignal<
    "yes" | "no"
  >("no");
  const [paletteQuery, setPaletteQuery] = createSignal("");
  const [paletteIndex, setPaletteIndex] = createSignal(0);
  const settingsController = createSettingsController(props);
  const [userMenuIndex, setUserMenuIndex] = createSignal(0);
  const [userColorIndex, setUserColorIndex] = createSignal(0);
  const [clientMenuIndex, setClientMenuIndex] = createSignal(0);
  const [feedback, setFeedbackValue] = createSignal<Feedback | null>(null);
  const [suggestionIndex, setSuggestionIndex] = createSignal(0);
  const [suggestionsDismissed, setSuggestionsDismissed] = createSignal(false);
  const [headerHovered, setHeaderHovered] = createSignal(false);
  const [sidebarToggleHovered, setSidebarToggleHovered] = createSignal(false);
  const [smileyButtonHovered, setSmileyButtonHovered] = createSignal(false);
  const [recentEmojis, setRecentEmojis] = createSignal<readonly string[]>([]);
  const [dialogProfiles, setDialogProfiles] = createSignal<
    ReadonlyMap<string, DialogProfileState>
  >(new Map());
  const [channels, setChannels] = createSignal<readonly Channel[]>([]);
  const [channelsStatus, setChannelsStatus] = createSignal<
    "loading" | "loaded" | "error"
  >("loading");
  const [channelsError, setChannelsError] = createSignal<
    ChannelsErrorCode | "unknown" | null
  >(null);
  const [channelsIndex, setChannelsIndex] = createSignal(0);

  const changeLocale = (code: LocaleCode): LocaleCode =>
    props.onLocaleChange ? props.onLocaleChange(code) : setLocale(code);

  createEffect(() => {
    props.client.setRejoinOnIdle(props.rejoinOnIdle);
  });

  createEffect(() => {
    props.client.setShowAwayBackMessages(props.showAwayBackMessages ?? true);
  });

  const privacySettings = (): PrivacySettings =>
    props.privacySettings ?? DEFAULT_PRIVACY_SETTINGS;

  createEffect(() => {
    const settings = privacySettings();
    props.client.setPrivacySettings({
      acceptMode: settings.acceptMode,
      limitDialogs: settings.limitDialogs,
      maxDialogs: settings.maxDialogs,
      sendRejectNotification: settings.sendRejectNotification,
      rejectMessage: settings.rejectMessage,
    });
    props.client.setAutoAwaySettings({
      enabled: settings.autoAwayMessage,
      message: settings.awayMessage,
    });
  });

  let transcriptRef: ScrollBoxRenderable | null = null;
  const [transcriptViewport, setTranscriptViewport] =
    createSignal<ScrollBoxRenderable | null>(null);
  let composerInput: InputRenderable | null = null;
  let overlayScrollRef: ScrollTarget | null = null;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let clockTimer: ReturnType<typeof setInterval> | undefined;
  let lagTimer: ReturnType<typeof setInterval> | undefined;
  let loginPersistTimer: ReturnType<typeof setInterval> | undefined;
  let unsubscribe: (() => void) | null = null;
  let unmounted = false;
  let nowPlayingRun = 0;
  let activeNowPlayingAbort: AbortController | null = null;
  let ownedNowPlayingService: SpotifyNowPlayingService | null = null;
  let nickCompletionSession: NickCompletionSession | null = null;
  let applyingNickCompletion = false;
  const sentMessages: string[] = [];
  let historyIndex: number | null = null;
  let historyDraft = "";
  const dialogProfileCache = new Map<string, DialogProfileState>();
  const dialogProfileControllers = new Map<string, AbortController>();
  let channelsRun = 0;
  let channelsAbort: AbortController | null = null;
  let channelsCache: readonly Channel[] | null = null;


  onMount(() => {
    unsubscribe = props.client.subscribe(() => {
      setState(props.client.getState());
    });
    setState(props.client.getState());
    loginPersistTimer = setInterval(() => {
      reportLoggedInMs(Date.now());
    }, LOGIN_TIME_PERSIST_INTERVAL_MS);
    (loginPersistTimer as unknown as { unref?: () => void }).unref?.();
  });

  const connectionStatus = createMemo(() => state().connection.status);
  createEffect(() => {
    const status = connectionStatus();
    if (status !== "connected") {
      setConnectedAt(null);
      if (clockTimer !== undefined) {
        clearInterval(clockTimer);
        clockTimer = undefined;
      }
      return;
    }
    const now = Date.now();
    setClock(now);
    setConnectedAt((previous) => previous ?? now);
    if (clockTimer === undefined) {
      clockTimer = setInterval(() => {
        setClock(Date.now());
      }, CONNECTION_TIME_TICK_MS);
      (clockTimer as unknown as { unref?: () => void }).unref?.();
    }
  });

  const latencyCountingSince = createMemo(() => state().latencyCountingSince);
  createEffect(() => {
    const countingSince = latencyCountingSince();
    if (lagTimer !== undefined) {
      clearInterval(lagTimer);
      lagTimer = undefined;
    }
    if (countingSince === null) return;
    setLagClock(Date.now());
    lagTimer = setInterval(() => {
      setLagClock(Date.now());
    }, LAG_TICK_MS);
    (lagTimer as unknown as { unref?: () => void }).unref?.();
  });

  const clearFeedbackTimer = () => {
    if (feedbackTimer !== undefined) {
      clearTimeout(feedbackTimer);
      feedbackTimer = undefined;
    }
  };

  onCleanup(() => {
    unmounted = true;
    reportLoggedInMs();
    nowPlayingRun += 1;
    activeNowPlayingAbort?.abort();
    activeNowPlayingAbort = null;
    unsubscribe?.();
    unsubscribe = null;
    for (const controller of dialogProfileControllers.values()) {
      controller.abort();
    }
    dialogProfileControllers.clear();
    channelsRun += 1;
    channelsAbort?.abort();
    channelsAbort = null;
    clearFeedbackTimer();
    if (clockTimer !== undefined) {
      clearInterval(clockTimer);
      clockTimer = undefined;
    }
    if (lagTimer !== undefined) {
      clearInterval(lagTimer);
      lagTimer = undefined;
    }
    if (loginPersistTimer !== undefined) {
      clearInterval(loginPersistTimer);
      loginPersistTimer = undefined;
    }
  });

  const setFeedback = (next: Feedback | null) => {
    clearFeedbackTimer();
    setFeedbackValue(next);
    if (next) {
      feedbackTimer = setTimeout(() => {
        feedbackTimer = undefined;
        setFeedbackValue(null);
      }, FEEDBACK_TIMEOUT_MS);
      const handle = feedbackTimer as unknown as { unref?: () => void };
      handle.unref?.();
    }
  };


  const activeRoom = createMemo<RoomState | null>(() => {
    const snapshot = state();
    const view = snapshot.activeView;
    if (!view || view.kind !== "room") return null;
    return snapshot.rooms[view.id] ?? null;
  });

  const activeDialog = createMemo<DialogState | null>(() => {
    const snapshot = state();
    const view = snapshot.activeView;
    if (!view || view.kind !== "dialog") return null;
    return snapshot.dialogs[view.id] ?? null;
  });

  const selectedSidebarUser = createMemo<string | null>(() => {
    const current = overlay();
    return current?.kind === "user-menu" ? current.nick : null;
  });

  const spotifyLoginOverlay = createMemo(() => {
    const current = overlay();
    return current?.kind === "spotify-login" ? current : null;
  });


  const updateDialogProfile = (key: string, profile: DialogProfileState) => {
    dialogProfileCache.set(key, profile);
    setDialogProfiles(new Map(dialogProfileCache));
  };

  const loadDialogProfile = (nick: string) => {
    const key = nick.toLowerCase();
    if (dialogProfileCache.has(key)) return;

    const controller = new AbortController();
    dialogProfileControllers.set(key, controller);
    updateDialogProfile(key, { status: "loading", nick });

    const loader = props.userInfoLoader ?? fetchUserInfo;
    void (async () => {
      try {
        const info = await loader({
          target: props.client.getTarget(),
          nick,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        updateDialogProfile(key, { status: "loaded", nick, info });
      } catch (error) {
        if (controller.signal.aborted) return;
        const errorCode: DialogProfileErrorCode =
          error instanceof UserInfoError ? error.code : "unknown";
        updateDialogProfile(key, { status: "error", nick, errorCode });
      } finally {
        if (dialogProfileControllers.get(key) === controller) {
          dialogProfileControllers.delete(key);
        }
      }
    })();
  };

  createEffect(() => {
    const dialog = activeDialog();
    if (dialog) loadDialogProfile(dialog.nick);
  });

  const activeDialogProfile = createMemo<DialogProfileState | null>(() => {
    const dialog = activeDialog();
    if (!dialog) return null;
    return dialogProfiles().get(dialog.nick.toLowerCase()) ?? null;
  });

  const ownNick = createMemo(() => state().user);

  const viewKey = createMemo(() => {
    const view = state().activeView;
    return view ? viewKeyOf(view) : "console";
  });

  const [visitedViewKeys, setVisitedViewKeys] = createSignal<
    readonly string[]
  >([]);

  const transcriptViewKeys = createMemo<readonly string[]>((previous) => {
    const snapshot = state();
    const valid = new Set<string>();
    for (const key of snapshot.roomOrder) {
      if (snapshot.rooms[key]) valid.add(viewKeyOf({ kind: "room", id: key }));
    }
    for (const key of snapshot.dialogOrder) {
      if (snapshot.dialogs[key]) {
        valid.add(viewKeyOf({ kind: "dialog", id: key }));
      }
    }
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const key of visitedViewKeys()) {
      if (valid.has(key) && !seen.has(key)) {
        keys.push(key);
        seen.add(key);
      }
    }
    const active = snapshot.activeView;
    if (active) {
      const key = viewKeyOf(active);
      if (valid.has(key) && !seen.has(key)) {
        keys.push(key);
        seen.add(key);
      }
    }
    if (
      previous &&
      previous.length === keys.length &&
      previous.every((key, index) => key === keys[index])
    ) {
      return previous;
    }
    return keys;
  });

  createEffect(() => {
    const keys = transcriptViewKeys();
    const current = visitedViewKeys();
    if (
      current.length === keys.length &&
      current.every((key, index) => key === keys[index])
    ) {
      return;
    }
    setVisitedViewKeys(keys);
  });

  const terminalError = () => state().connection.status === "error";

  const suggestions = createMemo(() => {
    if (suggestionsDismissed() || overlay() !== null || terminalError()) {
      return null;
    }
    return suggestCommands(inputValue());
  });

  const nickCandidates = createMemo(() => collectNickCandidates(state()));

  const target = () => props.client.getTarget();

  const viewPrompt = createMemo(() => {
    const host = target().webHost.replace(/^www\./i, "");
    const identity = `${state().user}@${host}`;
    const room = activeRoom();
    if (room) {
      const moderator = room.ownRights > 0;
      return {
        identity,
        directory: `~/rooms/${(room.visibleName || room.name).toLowerCase()}`,
        prompt: moderator ? "#" : "$",
        moderator,
      };
    }
    const dialog = activeDialog();
    if (dialog) {
      return {
        identity,
        directory: `~/dialogs/${dialog.nick.toLowerCase()}`,
        prompt: "$",
        moderator: false,
      };
    }
    return { identity, directory: "~", prompt: "$", moderator: false };
  });

  const headerLabelHovered = () =>
    headerHovered() && activeRoom() !== null;

  const connectionLabel = () => {
    const ref = connectionStatusRef(state().connection);
    return tKey(ref.key, ref.params);
  };

  const connectionTimeLabel = () => {
    const since = connectedAt();
    if (since === null) return null;
    const now = clock();
    return formatConnectionTime(now - since, currentLoggedInMs(now));
  };

  const lagLabel = () => {
    const countingSince = state().latencyCountingSince;
    if (countingSince !== null) {
      const elapsed = Math.max(0, Math.floor(lagClock() - countingSince));
      return t("connection.lag", { lag: formatLag(elapsed, true) });
    }
    const latency = state().latencyMs;
    if (latency === null) return t("connection.lagUnavailable");
    return t("connection.lag", { lag: formatLag(latency, false) });
  };

  const lagColor = () =>
    state().latencyCountingSince !== null
      ? theme.status.warning
      : theme.text.faint;

  const connectionColor = () => {
    switch (state().connection.status) {
      case "connected":
        return theme.status.success;
      case "connecting":
      case "reconnecting":
        return theme.status.warning;
      case "error":
        return theme.status.error;
      default:
        return theme.text.faint;
    }
  };

  const connectionDot = () => {
    switch (state().connection.status) {
      case "connected":
        return "●";
      case "connecting":
      case "reconnecting":
        return "◌";
      default:
        return "○";
    }
  };

  const sidebarVisible = createMemo(() => {
    const preference = props.sidebarPreference;
    if (preference !== null) return preference;
    return dims().width >= 90;
  });

  const sidebarOnLeft = () => props.sidebarPosition === "left";

  const sidebarWidth = () =>
    Math.min(30, Math.max(18, dims().width - 24));

  const consoleWidth = () =>
    Math.max(
      1,
      dims().width - (sidebarVisible() ? sidebarWidth() : 0) - 3,
    );

  const separatorLine = (junction: "┬" | "┴" | null) => {
    const width = Math.max(1, dims().width);
    if (junction === null || !sidebarVisible()) return "─".repeat(width);
    const sidebarColumn = sidebarOnLeft()
      ? sidebarWidth() - 1
      : width - sidebarWidth();
    const column = Math.max(
      0,
      Math.min(width - 1, sidebarColumn),
    );
    return (
      "─".repeat(column) +
      junction +
      "─".repeat(width - column - 1)
    );
  };

  const composerFocused = () => !terminalError() && overlay() === null;
  const blink = useBlinkingCursor(composerFocused);

  const handleChatAreaMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button === RIGHT_BUTTON) {
      const selection = renderer.getSelection();
      if (!selection) return;
      const bounds = selection.bounds;
      const inside =
        event.x >= bounds.x &&
        event.x < bounds.x + bounds.width &&
        event.y >= bounds.y &&
        event.y < bounds.y + bounds.height;
      if (!inside) return;
      const text = selection.getSelectedText();
      if (text.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        void clipboard()
          .writeText(text)
          .catch(() => undefined);
      } catch {
      }
      return;
    }
    if (event.button !== LEFT_BUTTON) return;
    if (!composerFocused()) return;
    event.preventDefault();
    composerInput?.focus();
  };

  const handleComposerMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== RIGHT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    if (!composerFocused() || unmounted) return;
    composerInput?.focus();
    void (async () => {
      try {
        const text = await clipboard().readText();
        if (text === null || unmounted || !composerFocused()) return;
        const input = composerInput;
        if (!input || input.isDestroyed) return;
        const sanitized = sanitizeClipboardPaste(text);
        if (sanitized.length === 0) return;
        input.insertText(sanitized);
      } catch {
      }
    })();
  };

  const insertIntoComposer = (text: string) => {
    const input = composerInput;
    if (!input || input.isDestroyed) {
      setInputValue((current) => current + text);
      return;
    }
    input.insertText(text);
  };

  const openSmileyPicker = () => {
    if (terminalError() || overlay() !== null) return;
    openOverlay({ kind: "picker" });
  };

  const handleSmileyButtonMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    if (!composerFocused()) return;
    openSmileyPicker();
  };

  const handlePickerSelect = (value: string) => {
    insertIntoComposer(value);
    setRecentEmojis((list) =>
      [value, ...list.filter((entry) => entry !== value)].slice(
        0,
        RECENT_EMOJI_LIMIT,
      ),
    );
  };

  const composerPlaceholder = () => {
    const dialog = activeDialog();
    if (dialog) {
      return t("composer.placeholder.dialog", { nick: dialog.nick });
    }
    const room = activeRoom();
    if (room) {
      return t("composer.placeholder.room", {
        room: room.visibleName || room.name,
      });
    }
    return t("composer.placeholder.none");
  };

  const feedbackColor = () => {
    const current = feedback();
    if (!current) return theme.text.faint;
    if (current.tone === "success") return theme.status.success;
    if (current.tone === "error") return theme.status.error;
    return theme.status.info;
  };

  const banlistRoom = createMemo(() => {
    const current = overlay();
    return current?.kind === "banlist" ? current.room : null;
  });

  const topicRoom = createMemo(() => {
    const current = overlay();
    return current?.kind === "topic" ? current.room : null;
  });


  const registerOverlayScroll: ScrollRegister = (el) => {
    overlayScrollRef = el;
  };

  const abortChannelsLoad = () => {
    channelsRun += 1;
    channelsAbort?.abort();
    channelsAbort = null;
  };

  const loadChannels = () => {
    abortChannelsLoad();
    const runId = channelsRun;
    const controller = new AbortController();
    channelsAbort = controller;
    setChannels([]);
    setChannelsStatus("loading");
    setChannelsError(null);
    setChannelsIndex(0);

    let details: ReturnType<ChatClientContract["getSessionDetails"]>;
    let target: ReturnType<ChatClientContract["getTarget"]>;
    try {
      details = props.client.getSessionDetails();
      target = props.client.getTarget();
    } catch {
      if (unmounted || runId !== channelsRun) return;
      channelsAbort = null;
      setChannelsStatus("error");
      setChannelsError("unknown");
      return;
    }
    const loader = props.channelsLoader ?? fetchChannels;
    void (async () => {
      try {
        const loaded = await loader({
          target,
          session: details.session,
          secret: details.secret,
          signal: controller.signal,
        });
        if (unmounted || runId !== channelsRun || controller.signal.aborted) {
          return;
        }
        channelsCache = loaded;
        setChannels(loaded);
        setChannelsIndex((index) =>
          loaded.length === 0 ? 0 : Math.max(0, Math.min(index, loaded.length - 1)),
        );
        setChannelsError(null);
        setChannelsStatus("loaded");
      } catch (error) {
        if (unmounted || runId !== channelsRun || controller.signal.aborted) {
          return;
        }
        const code: ChannelsErrorCode | "unknown" =
          error instanceof ChannelsError && error.code !== "aborted"
            ? error.code
            : "unknown";
        setChannelsStatus("error");
        setChannelsError(code);
      } finally {
        if (channelsAbort === controller) channelsAbort = null;
      }
    })();
  };

  const activateChannel = (index: number) => {
    const current = overlay();
    if (current?.kind !== "channels" || channelsStatus() !== "loaded") return;
    const list = channels();
    if (list.length === 0) return;
    const channel = list[Math.max(0, Math.min(index, list.length - 1))];
    if (!channel) return;
    if (!props.client.joinRoom(channel.joinCode || channel.name)) {
      setFeedback({
        key: "channels.joinFailed",
        params: { channel: channel.name },
        tone: "error",
      });
      return;
    }
    closeOverlay();
    setFeedback({
      key: "command.roomJoined",
      params: { room: channel.name },
      tone: "success",
    });
  };

  const openOverlay = (next: OverlayState) => {
    overlayScrollRef = null;
    nickCompletionSession = null;
    setSuggestionsDismissed(true);
    setSuggestionIndex(0);
    if (next.kind !== "channels") {
      abortChannelsLoad();
    }
    if (next.kind === "channels") {
      setChannelsIndex(0);
      setChannelsError(null);
      if (channelsCache) {
        abortChannelsLoad();
        setChannels(channelsCache);
        setChannelsStatus("loaded");
      } else {
        loadChannels();
      }
    }
    if (next.kind === "palette") {
      setPaletteQuery("");
      setPaletteIndex(0);
    }
    if (next.kind === "settings") {
      settingsController.open();
    }
    if (next.kind === "user-menu") {
      setUserMenuIndex(0);
    }
    if (next.kind === "client-menu") {
      setClientMenuIndex(0);
    }
    if (next.kind === "user-color") {
      const palette = colorPalette(theme);
      const current = userColorFor(userColors(), next.nick);
      const match = current
        ? palette.findIndex(
            (color) => color.toLowerCase() === current.toLowerCase(),
          )
        : -1;
      setUserColorIndex(match >= 0 ? match : 0);
    }
    setOverlay(next);
  };

  const closeOverlay = () => {
    overlayScrollRef = null;
    if (overlay()?.kind === "channels") abortChannelsLoad();
    settingsController.close();
    setOverlay(null);
    if (composerFocused()) composerInput?.focus();
  };

  const openQuitConfirm = () => {
    setQuitConfirmChoice("no");
    openOverlay({ kind: "quit-confirm" });
  };

  const openPalette = () => {
    openOverlay({ kind: "palette" });
  };

  const openRoomInfo = () => {
    const room = activeRoom();
    if (!room) return;
    openOverlay({ kind: "topic", room: room.name });
  };

  const userMenuView = createMemo(() => {
    const current = overlay();
    if (current?.kind !== "user-menu") return null;
    const snapshot = state();
    const room = snapshot.rooms[current.room];
    if (!room) return null;
    return {
      current,
      entries: buildUserMenu(snapshot, room, current.nick),
    };
  });

  const openUserMenu = (nick: string) => {
    const room = activeRoom();
    if (!room) return;
    openOverlay({ kind: "user-menu", room: room.name, nick });
  };

  const userColorTarget = createMemo(() => {
    const current = overlay();
    if (current?.kind !== "user-color") return null;
    return { room: current.room, nick: current.nick };
  });

  const paletteForTheme = () => colorPalette(theme);

  const moveUserColor = (direction: "left" | "right" | "up" | "down") => {
    const paletteCount = paletteForTheme().length;
    const total = paletteCount + 1;
    const current = Math.max(0, Math.min(userColorIndex(), total - 1));
    const onReset = current >= paletteCount;
    let next = current;
    if (direction === "left") {
      next = onReset
        ? Math.max(0, paletteCount - 1)
        : (current - 1 + paletteCount) % paletteCount;
    } else if (direction === "right") {
      next = onReset ? 0 : (current + 1) % paletteCount;
    } else if (direction === "up") {
      next = onReset
        ? Math.max(0, paletteCount - 1)
        : Math.max(0, current - COLOR_PALETTE_COLUMNS);
    } else {
      next =
        onReset || current + COLOR_PALETTE_COLUMNS >= paletteCount
          ? paletteCount
          : current + COLOR_PALETTE_COLUMNS;
    }
    setUserColorIndex(next);
  };

  const applyUserColor = (color: string) => {
    const target = userColorTarget();
    if (!target) return;
    const applied = setUserColor(userColors(), target.nick, color);
    const normalized = userColorFor(applied, target.nick) ?? color;
    props.onUserColors?.(applied);
    closeOverlay();
    setFeedback({
      key: "userColor.applied",
      params: { nick: target.nick, color: normalized },
      tone: "success",
    });
  };

  const resetUserColor = () => {
    const target = userColorTarget();
    if (!target) return;
    props.onUserColors?.(removeUserColor(userColors(), target.nick));
    closeOverlay();
    setFeedback({
      key: "userColor.resetDone",
      params: { nick: target.nick },
      tone: "info",
    });
  };

  const activateSelectedUserColor = () => {
    const palette = paletteForTheme();
    const index = userColorIndex();
    if (index >= palette.length) {
      resetUserColor();
      return;
    }
    const color = palette[index];
    if (color) applyUserColor(color);
  };

  const clientMenuEntries = () =>
    props.onDetach
      ? CLIENT_MENU_ENTRIES
      : CLIENT_MENU_ENTRIES.filter((entry) => entry.action !== "detach");

  const moveClientMenu = (direction: 1 | -1) => {
    const count = clientMenuEntries().length;
    if (count === 0) return;
    const current = Math.max(0, Math.min(clientMenuIndex(), count - 1));
    setClientMenuIndex((current + direction + count) % count);
  };

  const activateClientMenuEntry = (index: number) => {
    const entry = clientMenuEntries()[index];
    if (!entry) return;
    switch (entry.action) {
      case "channels":
        setFeedback(null);
        openOverlay({ kind: "channels" });
        return;
      case "settings":
        setFeedback(null);
        openOverlay({ kind: "settings" });
        return;
      case "detach":
        reportLoggedInMs();
        closeOverlay();
        props.onDetach?.();
        return;
      case "exit":
        closeOverlay();
        requestQuit();
        return;
    }
  };

  const moveUserMenu = (direction: 1 | -1) => {
    const view = userMenuView();
    if (!view) return;
    const indexes = userMenuActionIndexes(view.entries);
    if (indexes.length === 0) return;
    const current = indexes.indexOf(userMenuIndex());
    const base = current >= 0 ? current : direction > 0 ? -1 : 0;
    const next = (base + direction + indexes.length) % indexes.length;
    const index = indexes[next];
    if (index !== undefined) setUserMenuIndex(index);
  };

  const openBrowserLink = (url: string) => {
    const opener = props.openBrowser ?? openExternalBrowser;
    try {
      const result = opener(url);
      void Promise.resolve(result).catch(() => {
        if (!unmounted) {
          setFeedback({ key: "userMenu.browserError", tone: "error" });
        }
      });
    } catch {
      if (!unmounted) {
        setFeedback({ key: "userMenu.browserError", tone: "error" });
      }
    }
  };

  const activateUserMenuEntry = (index: number) => {
    const view = userMenuView();
    const entry = view?.entries[index];
    if (!view || !entry || entry.kind !== "action") return;
    const { room, nick } = view.current;
    const action: UserMenuAction = entry.action;
    closeOverlay();
    switch (action) {
      case "cancel":
        return;
      case "profile": {
        const details = props.client.getSessionDetails();
        openBrowserLink(
          buildBrowserProfileUrl(target(), details.session, nick),
        );
        return;
      }
      case "assign-color":
        openOverlay({ kind: "user-color", room, nick });
        return;
      case "private-chat":
        props.client.openDialog(nick);
        return;
      case "block-browser":
        openBrowserLink(buildBrowserBlockUrl(target(), nick));
        return;
      case "block-local":
        if (props.client.hideUser(room, nick)) {
          setFeedback({
            key: "userMenu.hidden",
            params: { nick },
            tone: "info",
          });
        }
        return;
      case "op":
        props.client.moderate(room, reveal("Xg=="), nick);
        return;
      case "deop":
        props.client.moderate(room, reveal("fg=="), nick);
        return;
      case "warn":
        props.client.warnUser(room, nick, "");
        return;
      case "kick":
        props.client.moderate(room, reveal("fA=="), nick);
        return;
      case "mute":
        props.client.moderate(room, reveal("fQ=="), nick);
        return;
      case "demute":
        props.client.moderate(room, reveal("XQ=="), nick);
        return;
      case "kick-ban":
        props.client.moderate(room, reveal("ew=="), nick);
        return;
      case "server-kick-ban":
        props.client.serverKickBan(nick);
        return;
      case "server-mute":
        props.client.serverMute(nick);
        return;
    }
  };

  const handlePaletteQueryChange = (query: string) => {
    setPaletteQuery(query);
    setPaletteIndex(0);
  };

  const textFormatting = () => props.textFormatting ?? DEFAULT_TEXT_FORMATTING;

  const formatAttributes = (format: TextFormat): number => {
    if (format === "bold") return TextAttributes.BOLD;
    if (format === "italic") return TextAttributes.ITALIC;
    return TextAttributes.NONE;
  };

  const userColors = () => props.userColors ?? {};

  const selectPaletteCommand = (indexOverride?: number) => {
    const list = filterCommands(paletteQuery());
    if (list.length === 0) {
      closeOverlay();
      return;
    }
    const rawIndex = indexOverride ?? paletteIndex();
    const index = Math.max(0, Math.min(rawIndex, list.length - 1));
    setPaletteIndex(index);
    const command = list[index];
    if (!command) {
      closeOverlay();
      return;
    }
    setInputValue(`/${command.name}${command.args ? " " : ""}`);
    setFeedback(null);
    closeOverlay();
  };


  const resolveNowPlayingService = (): SpotifyNowPlayingService => {
    if (props.nowPlayingService) return props.nowPlayingService;
    if (!ownedNowPlayingService) {
      ownedNowPlayingService = createCombinedNowPlayingService({
        system: createSystemNowPlaying(),
        spotify: createSpotifyNowPlayingService({
          tokenStore: createFileSpotifyTokenStore(),
          openBrowser: (url) =>
            (props.openBrowser ?? openExternalBrowser)(url),
        }),
      });
    }
    return ownedNowPlayingService;
  };

  const sendNowPlayingToActiveView = (
    result: SpotifyNowPlaying,
  ): boolean => {
    const message = playbackFeedback(result);
    const text = formatFeedbackText(message, props.templateOverrides);
    const state = props.client.getState();
    const view = state.activeView;
    if (!view) return false;
    if (view.kind === "room") {
      const room = state.rooms[view.id];
      return room ? props.client.sendRoomMessage(room.name, text) : false;
    }
    const dialog = state.dialogs[view.id];
    return dialog ? props.client.sendDialogMessage(dialog.nick, text) : false;
  };

  const runNowPlaying = (action: NowPlayingAction) => {
    nowPlayingRun += 1;
    const runId = nowPlayingRun;
    activeNowPlayingAbort?.abort();
    const controller =
      action === "logout" ? null : new AbortController();
    activeNowPlayingAbort = controller;
    setFeedback(nowPlayingPendingFeedback(action));
    void (async () => {
      try {
        const service = resolveNowPlayingService();
        let result: SpotifyNowPlaying | null = null;
        if (action === "show") {
          result = await service.current({ signal: controller?.signal });
        } else if (action === "login") {
          await service.login({
            signal: controller?.signal,
            onAuthorizeUrl: (url) => {
              if (unmounted || runId !== nowPlayingRun) return;
              openOverlay({ kind: "spotify-login", url });
            },
          });
        } else {
          await service.logout();
        }
        if (unmounted || runId !== nowPlayingRun) return;
        if (activeNowPlayingAbort === controller) {
          activeNowPlayingAbort = null;
        }
        if (overlay()?.kind === "spotify-login") closeOverlay();
        if (action === "show" && result && sendNowPlayingToActiveView(result)) {
          setFeedback(null);
          return;
        }
        setFeedback(nowPlayingResultFeedback(action, result));
      } catch (error) {
        if (unmounted || runId !== nowPlayingRun) return;
        if (activeNowPlayingAbort === controller) {
          activeNowPlayingAbort = null;
        }
        if (overlay()?.kind === "spotify-login") closeOverlay();
        setFeedback(nowPlayingErrorFeedback(error));
      }
    })();
  };

  const runCommand = (input: string) => {
    const ctx: CommandContext = {
      client: props.client,
      state: state(),
      openOverlay: (next) => openOverlay(next),
      setThemePreference: (preference) => {
        props.onThemePreference?.(preference);
      },
      setLocale: (code) => changeLocale(code),
      setFeedback: (next) => setFeedback(next),
      nowPlaying: (action) => runNowPlaying(action),
      logout: () => requestLogout(),
      quit: () => requestQuit(),
    };
    executeCommand(input, ctx);
  };

  const handleComposerInput = (value: string) => {
    // ein programmatisch gesetzter input-wert (z. b. nach tab) loest ebenfalls input
    // aus und darf das popup nicht wieder oeffnen.
    const programmatic = value === inputValue();
    setInputValue(value);
    blink.reset();
    if (applyingNickCompletion) return;
    nickCompletionSession = null;
    if (programmatic) return;
    setSuggestionIndex(0);
    setSuggestionsDismissed(false);
  };

  const composerCursorIndex = (input: InputRenderable, text: string): number => {
    try {
      return Math.max(
        0,
        Math.min(
          input.editBuffer.cellOffsetToStringIndex(input.cursorOffset),
          text.length,
        ),
      );
    } catch {
      return Math.max(0, Math.min(input.cursorOffset, text.length));
    }
  };

  const applyNickCompletion = (
    input: InputRenderable,
    result: NickCompletionResult,
  ) => {
    applyingNickCompletion = true;
    try {
      const buffer = input.editBuffer;
      const startCell = buffer.stringIndexToCellOffset(result.start);
      const endCell = buffer.stringIndexToCellOffset(result.end);
      input.setSelection(startCell, endCell);
      input.insertText(result.replacement);
      const cursorIndex = Math.max(
        0,
        Math.min(result.cursor, input.plainText.length),
      );
      input.setCursor(0, buffer.stringIndexToCellOffset(cursorIndex));
    } finally {
      applyingNickCompletion = false;
    }
  };

  const tryNickCompletion = (direction: 1 | -1): boolean => {
    const input = composerInput;
    if (!input || input.isDestroyed) return false;
    const text = input.plainText;
    const cursor = composerCursorIndex(input, text);
    const result = completeNick({
      value: text,
      cursor,
      candidates: nickCandidates(),
      contextKey: viewKey(),
      previous: nickCompletionSession,
      direction,
    });
    if (!result) {
      nickCompletionSession = null;
      return false;
    }
    if (result.value !== text) applyNickCompletion(input, result);
    nickCompletionSession = result.session;
    return true;
  };

  const acceptSuggestion = (command: SlashCommand, execute: boolean) => {
    nickCompletionSession = null;
    setSuggestionIndex(0);
    setSuggestionsDismissed(true);
    if (execute && !command.args) {
      handleComposerSubmit(`/${command.name}`);
      return;
    }
    setInputValue(`/${command.name}${command.args ? " " : ""}`);
  };

  const resetHistoryNavigation = () => {
    historyIndex = null;
    historyDraft = "";
  };

  const rememberSentMessage = (text: string) => {
    if (sentMessages[sentMessages.length - 1] === text) return;
    sentMessages.push(text);
    if (sentMessages.length > MESSAGE_HISTORY_LIMIT) {
      sentMessages.splice(0, sentMessages.length - MESSAGE_HISTORY_LIMIT);
    }
  };

  const navigateHistory = (direction: 1 | -1) => {
    if (sentMessages.length === 0) return;
    if (direction === -1) {
      if (historyIndex === null) {
        historyDraft = inputValue();
        historyIndex = sentMessages.length - 1;
      } else if (historyIndex > 0) {
        historyIndex -= 1;
      }
      nickCompletionSession = null;
      setInputValue(sentMessages[historyIndex] ?? "");
      return;
    }
    if (historyIndex === null) return;
    if (historyIndex < sentMessages.length - 1) {
      historyIndex += 1;
      nickCompletionSession = null;
      setInputValue(sentMessages[historyIndex] ?? "");
      return;
    }
    const draft = historyDraft;
    historyIndex = null;
    historyDraft = "";
    nickCompletionSession = null;
    setInputValue(draft);
  };

  const handleComposerSubmit = (rawValue: string) => {
    const text = rawValue.trim();
    nickCompletionSession = null;
    resetHistoryNavigation();
    setInputValue("");
    if (text.length === 0) return;

    if (isCommandInput(text)) {
      runCommand(text);
      return;
    }

    const snapshot = state();
    const view = snapshot.activeView;
    if (!view) {
      setFeedback({ key: "composer.blocked.noView", tone: "error" });
      return;
    }
    if (snapshot.connection.status !== "connected") {
      setFeedback({ key: "composer.blocked.disconnected", tone: "error" });
      return;
    }
    if (view.kind === "room") {
      const room = snapshot.rooms[view.id];
      if (!room || room.status !== "joined") {
        setFeedback({ key: "composer.blocked.notJoined", tone: "error" });
        return;
      }
      if (!props.client.sendRoomMessage(room.name, text)) {
        setFeedback({ key: "composer.blocked.disconnected", tone: "error" });
        return;
      }
      rememberSentMessage(text);
      setFeedback(null);
      return;
    }
    const dialog = snapshot.dialogs[view.id];
    if (!dialog) {
      setFeedback({ key: "composer.blocked.noView", tone: "error" });
      return;
    }
    if (!props.client.sendDialogMessage(dialog.nick, text)) {
      setFeedback({ key: "composer.blocked.disconnected", tone: "error" });
      return;
    }
    rememberSentMessage(text);
    setFeedback(null);
  };


  const scrollTranscriptBy = (delta: number, unit: "viewport" | "step") => {
    if (!transcriptRef || transcriptRef.isDestroyed) return;
    transcriptRef.scrollBy(delta, unit);
  };

  const scrollTranscriptTo = (position: number) => {
    if (!transcriptRef || transcriptRef.isDestroyed) return;
    transcriptRef.scrollTo(position);
  };

  const scrollOverlayBy = (delta: number, unit: "viewport" | "step") => {
    overlayScrollRef?.scrollBy(delta, unit);
  };

  const scrollOverlayTo = (position: number) => {
    overlayScrollRef?.scrollTo(position);
  };

  createEffect(() => {
    const key = viewKey();
    if (!key) return;
    nickCompletionSession = null;
    scrollTranscriptTo(Infinity);
  });


  const cycleView = (direction: 1 | -1) => {
    const snapshot = state();
    const views: Array<ActiveView | null> = [null];
    for (const key of snapshot.roomOrder) {
      if (snapshot.rooms[key]) views.push({ kind: "room", id: key });
    }
    for (const key of snapshot.dialogOrder) {
      if (snapshot.dialogs[key]) views.push({ kind: "dialog", id: key });
    }

    const current = snapshot.activeView;
    const index = current
      ? views.findIndex(
          (view) =>
            view !== null &&
            view.kind === current.kind &&
            view.id === current.id,
        )
      : 0;
    const nextIndex =
      index < 0
        ? 0
        : (index + direction + views.length) % views.length;
    const next = views[nextIndex];
    if (next === undefined) return;
    if (next === null) props.client.selectConsole();
    else if (next.kind === "room") props.client.selectRoom(next.id);
    else props.client.selectDialog(next.id);
  };

  const handleSidebarSelect = (select: () => void) => {
    if (!composerFocused()) return;
    select();
    if (composerFocused()) composerInput?.focus();
  };

  const toggleSidebar = () => {
    props.onSidebarPreference?.(!sidebarVisible());
  };


  useKeyboard((key) => {
    if (key.ctrl && key.name === "c") {
      key.preventDefault();
      if (state().connection.status !== "connected") {
        requestQuit();
        return;
      }
      if (overlay()?.kind === "quit-confirm") return;
      openQuitConfirm();
      return;
    }

    if (terminalError()) {
      if (isEnterKey(key)) {
        key.preventDefault();
        requestLogout();
        return;
      }
      if (
        key.name.toLowerCase() === "r" &&
        !key.ctrl &&
        !key.meta &&
        !key.shift &&
        !key.option
      ) {
        key.preventDefault();
        if (!props.reconnecting) props.onReconnect?.();
        return;
      }
      if (key.name === "escape") key.preventDefault();
      return;
    }

    if (key.ctrl && key.name === "p") {
      key.preventDefault();
      openPalette();
      return;
    }

    const currentSuggestions = suggestions();
    if (currentSuggestions) {
      const list = currentSuggestions.commands;
      if (key.name === "up" || key.name === "down") {
        key.preventDefault();
        if (list.length > 0) {
          setSuggestionIndex((index) => {
            const current = Math.max(0, Math.min(index, list.length - 1));
            return key.name === "up"
              ? (current - 1 + list.length) % list.length
              : (current + 1) % list.length;
          });
        }
        return;
      }
      if (
        isEnterKey(key) ||
        (key.name === "tab" && !key.ctrl && !key.meta && !key.option)
      ) {
        key.preventDefault();
        const enter = isEnterKey(key);
        const command =
          list[Math.max(0, Math.min(suggestionIndex(), list.length - 1))];
        if (!command) {
          setSuggestionsDismissed(true);
          if (enter) handleComposerSubmit(inputValue());
          return;
        }
        if (
          enter &&
          command.name.toLowerCase() === currentSuggestions.query.toLowerCase()
        ) {
          handleComposerSubmit(inputValue());
          return;
        }
        acceptSuggestion(command, enter);
        return;
      }
      if (key.name === "escape") {
        key.preventDefault();
        setSuggestionsDismissed(true);
        return;
      }
    }

    const currentOverlay = overlay();
    if (currentOverlay) {
      if (currentOverlay.kind === "quit-confirm") {
        if (key.name === "escape") {
          key.preventDefault();
          closeOverlay();
          return;
        }
        if (!key.ctrl && !key.meta && key.name.toLowerCase() === "y") {
          key.preventDefault();
          requestQuit();
          return;
        }
        if (!key.ctrl && !key.meta && key.name.toLowerCase() === "n") {
          key.preventDefault();
          closeOverlay();
          return;
        }
        if (
          key.name === "left" ||
          key.name === "right" ||
          key.name === "tab"
        ) {
          key.preventDefault();
          setQuitConfirmChoice((choice) =>
            choice === "yes" ? "no" : "yes",
          );
          return;
        }
        if (isEnterKey(key)) {
          key.preventDefault();
          if (quitConfirmChoice() === "yes") requestQuit();
          else closeOverlay();
          return;
        }
        return;
      }

      if (currentOverlay.kind === "settings") {
        settingsController.handleKey(key, closeOverlay);
        return;
      }

      if (key.name === "escape") {
        key.preventDefault();
        closeOverlay();
        return;
      }

      if (currentOverlay.kind === "picker") {
        return;
      }

      if (currentOverlay.kind === "client-menu") {
        if (key.name === "up" || key.name === "down") {
          key.preventDefault();
          moveClientMenu(key.name === "up" ? -1 : 1);
          return;
        }
        if (isEnterKey(key)) {
          key.preventDefault();
          activateClientMenuEntry(clientMenuIndex());
          return;
        }
        return;
      }

      if (currentOverlay.kind === "user-menu") {
        if (key.name === "up" || key.name === "down") {
          key.preventDefault();
          moveUserMenu(key.name === "up" ? -1 : 1);
          return;
        }
        if (isEnterKey(key)) {
          key.preventDefault();
          activateUserMenuEntry(userMenuIndex());
          return;
        }
        return;
      }

      if (currentOverlay.kind === "user-color") {
        if (
          key.name === "left" ||
          key.name === "right" ||
          key.name === "up" ||
          key.name === "down"
        ) {
          key.preventDefault();
          moveUserColor(key.name);
          return;
        }
        if (isEnterKey(key)) {
          key.preventDefault();
          activateSelectedUserColor();
          return;
        }
        if (
          !key.ctrl &&
          !key.meta &&
          key.name.toLowerCase() === "r"
        ) {
          key.preventDefault();
          resetUserColor();
          return;
        }
        return;
      }

      if (currentOverlay.kind === "palette") {
        if (key.name === "up" || key.name === "down") {
          key.preventDefault();
          const count = filterCommands(paletteQuery()).length;
          if (count > 0) {
            const current = Math.max(
              0,
              Math.min(paletteIndex(), count - 1),
            );
            const next =
              key.name === "up"
                ? (current - 1 + count) % count
                : (current + 1) % count;
            setPaletteIndex(next);
          }
          return;
        }
        if (isEnterKey(key)) {
          key.preventDefault();
          selectPaletteCommand();
          return;
        }
        return;
      }

      if (currentOverlay.kind === "channels") {
        if (key.name === "up" || key.name === "down") {
          key.preventDefault();
          const list = channels();
          const count = list.length;
          if (channelsStatus() === "loaded" && count > 0) {
            const current = Math.max(
              0,
              Math.min(channelsIndex(), count - 1),
            );
            const next =
              key.name === "up"
                ? (current - 1 + count) % count
                : (current + 1) % count;
            setChannelsIndex(next);
          }
          return;
        }
        if (isEnterKey(key)) {
          key.preventDefault();
          if (channelsStatus() === "error") {
            loadChannels();
          } else if (channelsStatus() === "loaded") {
            activateChannel(channelsIndex());
          }
          return;
        }
      }

      if (key.name === "pageup") {
        key.preventDefault();
        scrollOverlayBy(-1, "viewport");
        return;
      }
      if (key.name === "pagedown") {
        key.preventDefault();
        scrollOverlayBy(1, "viewport");
        return;
      }
      if (key.name === "home") {
        key.preventDefault();
        scrollOverlayTo(0);
        return;
      }
      if (key.name === "end") {
        key.preventDefault();
        scrollOverlayTo(Infinity);
        return;
      }
      if (key.name === "up") {
        key.preventDefault();
        scrollOverlayBy(-1, "step");
        return;
      }
      if (key.name === "down") {
        key.preventDefault();
        scrollOverlayBy(1, "step");
        return;
      }
      return;
    }

    if (key.ctrl && key.name === "b") {
      key.preventDefault();
      toggleSidebar();
      return;
    }

    if (key.ctrl && key.name === "w") {
      key.preventDefault();
      const dialog = activeDialog();
      if (dialog) props.client.closeDialog(dialog.nick);
      return;
    }

    if (key.name === "tab") {
      key.preventDefault();
      if (key.ctrl || key.meta || key.option) {
        cycleView(key.shift ? -1 : 1);
        return;
      }
      tryNickCompletion(key.shift ? -1 : 1);
      return;
    }

    if (key.name === "pageup") {
      key.preventDefault();
      scrollTranscriptBy(-1, "viewport");
      return;
    }
    if (key.name === "pagedown") {
      key.preventDefault();
      scrollTranscriptBy(1, "viewport");
      return;
    }
    if (key.name === "home") {
      if (composerFocused() && inputValue().length > 0) return;
      key.preventDefault();
      scrollTranscriptTo(0);
      return;
    }
    if (key.name === "end") {
      if (composerFocused() && inputValue().length > 0) return;
      key.preventDefault();
      scrollTranscriptTo(Infinity);
      return;
    }
    if (key.name === "up") {
      key.preventDefault();
      navigateHistory(-1);
      return;
    }
    if (key.name === "down") {
      key.preventDefault();
      navigateHistory(1);
      return;
    }
    if (key.name === "escape") {
      key.preventDefault();
      nickCompletionSession = null;
      resetHistoryNavigation();
      const hadInput = inputValue().length > 0;
      const hadFeedback = feedback() !== null;
      if (hadInput) setInputValue("");
      if (hadFeedback) setFeedback(null);
      if (!hadInput && !hadFeedback) openOverlay({ kind: "client-menu" });
      return;
    }
  });


  const sidebarPanel = () => (
    <box
      width={sidebarWidth()}
      height="100%"
      flexShrink={0}
      border={[sidebarOnLeft() ? "right" : "left"]}
      borderColor={theme.border.base}
    >
      <Sidebar
        state={state()}
        activeRoom={activeRoom()}
        activeDialog={activeDialog()}
        dialogProfile={activeDialogProfile()}
        imageEvents={imageEvents}
        imageProtocol={resolvedImageProtocol()}
        width={sidebarWidth()}
        onSelectConsole={() =>
          handleSidebarSelect(() => props.client.selectConsole())
        }
        onSelectRoom={(room) =>
          handleSidebarSelect(() => {
            props.client.selectRoom(room);
          })
        }
        onSelectDialog={(nick) =>
          handleSidebarSelect(() => {
            props.client.selectDialog(nick);
          })
        }
        onCloseRoom={(room) =>
          handleSidebarSelect(() => {
            props.client.leaveRoom(room);
          })
        }
        onCloseDialog={(nick) =>
          handleSidebarSelect(() => {
            props.client.closeDialog(nick);
          })
        }
        onSelectUser={(nick) =>
          handleSidebarSelect(() => openUserMenu(nick))
        }
        selectedUser={selectedSidebarUser()}
        textFormatting={textFormatting()}
      />
    </box>
  );

  return (
    <box
      flexDirection="column"
      width="100%"
      height="100%"
      backgroundColor={
        props.transparentBackground
          ? TRANSPARENT_COLOR
          : theme.background.base
      }
    >
      <OverlayHost>
      <box
        flexDirection="row"
        width="100%"
        height={1}
        flexShrink={0}
        backgroundColor={theme.background.raised}
        paddingLeft={1}
        paddingRight={1}
        alignItems="center"
      >
        <box
          flexDirection="row"
          alignItems="center"
          flexGrow={1}
          flexBasis={0}
          minWidth={0}
          overflow="hidden"
        >
          <box
            flexDirection="row"
            height={1}
            alignItems="center"
            paddingRight={1}
            flexShrink={1}
            minWidth={0}
            overflow="hidden"
            backgroundColor={
              headerLabelHovered() ? theme.background.hovered : undefined
            }
            onMouseOver={() => setHeaderHovered(true)}
            onMouseOut={() => setHeaderHovered(false)}
            onMouseDown={(event) => {
              if (event.button !== LEFT_BUTTON) return;
              event.preventDefault();
              event.stopPropagation();
              openRoomInfo();
            }}
          >
            <text wrapMode="none">
              <span style={{ fg: theme.status.success }}>
                {viewPrompt().identity}
              </span>
              <span style={{ fg: theme.text.faint }}>:</span>
              <span style={{ fg: theme.status.info }}>
                {viewPrompt().directory}
              </span>
              <span
                style={{
                  fg: viewPrompt().moderator
                    ? theme.status.error
                    : theme.text.base,
                }}
              >
                {viewPrompt().prompt}
              </span>
            </text>
          </box>
        </box>

        <box
          flexDirection="row"
          height={1}
          alignItems="center"
          paddingLeft={1}
          paddingRight={1}
          flexShrink={1}
          minWidth={0}
          overflow="hidden"
        >
          <text wrapMode="none">
            <span style={{ fg: theme.accent[300] }}>
              {t("app.name", { version: packageJson.version })}
            </span>
          </text>
        </box>

        <box
          flexDirection="row"
          justifyContent="flex-end"
          alignItems="center"
          flexGrow={1}
          flexBasis={0}
          minWidth={0}
          overflow="hidden"
        >
          <box
            flexDirection="row"
            justifyContent="center"
            alignItems="center"
            height={1}
            width={3}
            flexShrink={0}
            backgroundColor={
              sidebarToggleHovered()
                ? theme.background.hovered
                : undefined
            }
            onMouseOver={() => setSidebarToggleHovered(true)}
            onMouseOut={() => setSidebarToggleHovered(false)}
            onMouseDown={(event) => {
              if (event.button !== LEFT_BUTTON) return;
              event.preventDefault();
              event.stopPropagation();
              toggleSidebar();
            }}
          >
            <text
              wrapMode="none"
              selectable={false}
              fg={sidebarVisible() ? theme.accent[300] : theme.text.muted}
            >
              {sidebarOnLeft() ? SIDEBAR_LEFT_ICON : SIDEBAR_RIGHT_ICON}
            </text>
          </box>
        </box>
      </box>

      <box width="100%" height={1} flexShrink={0}>
        <text wrapMode="none" selectable={false} fg={theme.border.base}>
          {separatorLine("┬")}
        </text>
      </box>

      <box
        flexDirection="row"
        flexGrow={1}
        minHeight={0}
        width="100%"
        alignItems="stretch"
      >
        <Show when={sidebarOnLeft() && sidebarVisible()}>
          {sidebarPanel()}
        </Show>

        <box
          flexDirection="column"
          flexGrow={1}
          minWidth={0}
          height="100%"
        >
          <box
            flexDirection="column"
            flexGrow={1}
            minHeight={0}
            width="100%"
            onMouseDown={handleChatAreaMouseDown}
          >
            <scrollbox
              id="transcript-scroll"
              ref={(el) => {
                transcriptRef = el ?? null;
                setTranscriptViewport(el ?? null);
              }}
              flexGrow={1}
              minHeight={0}
              width="100%"
              stickyScroll
              stickyStart="bottom"
              verticalScrollbarOptions={{
                trackOptions: {
                  backgroundColor: theme.scrollbar.track,
                  foregroundColor: theme.scrollbar.thumb,
                },
              }}
            >
              <box
                flexDirection="column"
                width="100%"
                paddingLeft={1}
                paddingRight={1}
                paddingTop={1}
                paddingBottom={1}
              >
                <box
                  visible={viewKey() !== "console"}
                  flexDirection="column"
                  width="100%"
                >
                  <For each={transcriptViewKeys()}>
                    {(key) => {
                      const separator = key.indexOf(":");
                      const viewKind = key.slice(0, separator) as
                        | "room"
                        | "dialog";
                      const viewId = key.slice(separator + 1);
                      return (
                        <MountedTranscriptView
                          viewKind={viewKind}
                          viewId={viewId}
                          active={viewKey() === key}
                          state={state()}
                          viewport={transcriptViewport()}
                          imageEvents={imageEvents}
                          imageProtocol={resolvedImageProtocol()}
                          showTimestamps={props.showTimestamps ?? true}
                          ownNick={ownNick()}
                          highlightMentions={props.highlightMentions ?? true}
                          userColors={userColors()}
                          textFormatting={textFormatting()}
                          templateOverrides={props.templateOverrides}
                          embedPreviewCache={embedPreviewCache}
                          embedArtworkCache={embedArtworkCache}
                          onOpenEmbed={openBrowserLink}
                        />
                      );
                    }}
                  </For>
                </box>
                <Show when={viewKey() === "console"}>
                  <Console state={state()} width={consoleWidth()} />
                </Show>
              </box>
            </scrollbox>
          </box>

          <box
            flexDirection="column"
            width="100%"
            flexShrink={0}
          >
            <box position="relative" width="100%">
              <Show when={suggestions()}>
                {(current) => (
                  <CommandSuggestions
                    commands={current().commands}
                    selectedIndex={suggestionIndex()}
                    onChoose={(command) => acceptSuggestion(command, false)}
                    onDismiss={() => setSuggestionsDismissed(true)}
                  />
                )}
              </Show>
              <box
                flexDirection="row"
                width="100%"
                backgroundColor={theme.background.raised}
                onMouseDown={handleComposerMouseDown}
              >
                <box
                  width={1}
                  flexShrink={0}
                  backgroundColor={theme.accent[300]}
                />
                <box
                  flexDirection="column"
                  flexGrow={1}
                  minWidth={0}
                  paddingLeft={2}
                  paddingRight={2}
                  paddingTop={1}
                  paddingBottom={1}
                >
                  <box
                    flexDirection="row"
                    width="100%"
                    height={1}
                    alignItems="center"
                  >
                    <input
                      ref={(element) => {
                        composerInput = element ?? null;
                      }}
                      flexGrow={1}
                      minWidth={0}
                      value={inputValue()}
                      attributes={formatAttributes(textFormatting().input)}
                      focused={composerFocused()}
                      onInput={handleComposerInput}
                      onSubmit={handleComposerSubmit}
                      placeholder={composerPlaceholder()}
                      placeholderColor={theme.text.faint}
                      backgroundColor={theme.background.raised}
                      focusedBackgroundColor={theme.background.raised}
                      textColor={theme.text.base}
                      focusedTextColor={theme.text.base}
                      cursorColor={theme.accent[300]}
                      showCursor={false}
                    />
                    <box
                      width={3}
                      height={1}
                      flexShrink={0}
                      justifyContent="center"
                      alignItems="center"
                      onMouseOver={() => setSmileyButtonHovered(true)}
                      onMouseOut={() => setSmileyButtonHovered(false)}
                      onMouseDown={handleSmileyButtonMouseDown}
                    >
                      <text
                        wrapMode="none"
                        selectable={false}
                        fg={
                          smileyButtonHovered() || overlay()?.kind === "picker"
                            ? theme.hues.yellow[
                                theme.variant === "dark" ? 400 : 600
                              ]
                            : theme.text.muted
                        }
                      >
                        {SMILEY_BUTTON_ICON}
                      </text>
                    </box>
                  </box>
                </box>
              </box>
            </box>
          </box>
        </box>

        <Show when={!sidebarOnLeft() && sidebarVisible()}>
          {sidebarPanel()}
        </Show>
      </box>

      <box width="100%" height={1} flexShrink={0}>
        <text wrapMode="none" selectable={false} fg={theme.border.base}>
          {separatorLine("┴")}
        </text>
      </box>

      <box
        flexDirection="row"
        width="100%"
        height={1}
        flexShrink={0}
        backgroundColor={theme.background.raised}
        paddingLeft={1}
        paddingRight={1}
        alignItems="center"
      >
        <Show
          when={feedback()}
          fallback={
            <text
              wrapMode="none"
              truncate
              width="100%"
              height={1}
              attributes={0}
            >
              <span style={{ fg: connectionColor() }}>
                {connectionDot()} {connectionLabel()}
              </span>
              <Show when={connectionTimeLabel()}>
                {(label) => (
                  <span style={{ fg: theme.text.faint }}>
                    {" · "}
                    {label()}
                  </span>
                )}
              </Show>
              <span style={{ fg: lagColor() }}>
                {" · "}
                {lagLabel()}
              </span>
              <Show when={state().away.active}>
                <span style={{ fg: theme.status.warning }}>
                  {" "}
                  [{t("chat.awayBadge")}]
                </span>
              </Show>
            </text>
          }
        >
          {(current) => (
            <text
              wrapMode="none"
              truncate
              textAlign="right"
              width="100%"
              height={1}
              attributes={0}
              fg={feedbackColor()}
            >
              {formatFeedbackText(current(), props.templateOverrides)}
            </text>
          )}
        </Show>
      </box>

      <Show when={terminalError()}>
        <ConnectionErrorOverlay
          connection={state().connection}
          onReturnToStart={requestLogout}
          onReconnect={() => props.onReconnect?.()}
          reconnecting={props.reconnecting ?? false}
          reconnectError={props.reconnectError ?? null}
        />
      </Show>
      <Show when={!terminalError()}>
        <Show when={overlay()?.kind === "picker"}>
          <SmileyPicker
            recentEmojis={recentEmojis()}
            onSelect={handlePickerSelect}
            onClose={closeOverlay}
          />
        </Show>
        <Show when={overlay()?.kind === "session"}>
          <SessionOverlay
            client={props.client}
            onOpenUrl={openBrowserLink}
            onClose={closeOverlay}
          />
        </Show>
        <Show when={spotifyLoginOverlay()}>
          {(current) => (
            <SpotifyLoginOverlay
              url={current().url}
              onOpenUrl={openBrowserLink}
              onClose={closeOverlay}
            />
          )}
        </Show>
        <Show when={overlay()?.kind === "quit-confirm"}>
          <QuitConfirmOverlay
            selected={quitConfirmChoice()}
            onSelect={setQuitConfirmChoice}
            onConfirm={requestQuit}
            onCancel={closeOverlay}
          />
        </Show>
        <Show when={overlay()?.kind === "client-menu"}>
          <ClientMenuOverlay
            entries={clientMenuEntries()}
            selectedIndex={clientMenuIndex()}
            onSelect={setClientMenuIndex}
            onActivate={activateClientMenuEntry}
            onClose={closeOverlay}
          />
        </Show>
        <Show when={userMenuView()}>
          {(view) => (
            <UserMenuOverlay
              nick={view().current.nick}
              entries={view().entries}
              selectedIndex={userMenuIndex()}
              onSelect={setUserMenuIndex}
              onActivate={activateUserMenuEntry}
              onClose={closeOverlay}
            />
          )}
        </Show>
        <Show when={userColorTarget()}>
          {(target) => (
            <UserColorOverlay
              nick={target().nick}
              currentColor={userColorFor(userColors(), target().nick)}
              palette={paletteForTheme()}
              columns={COLOR_PALETTE_COLUMNS}
              selectedIndex={userColorIndex()}
              onSelect={setUserColorIndex}
              onApply={applyUserColor}
              onReset={resetUserColor}
              onClose={closeOverlay}
            />
          )}
        </Show>
        <Show when={overlay()?.kind === "settings"}>
          <SettingsControllerOverlay
            controller={settingsController}
            onClose={closeOverlay}
          />
        </Show>
        <Show when={overlay()?.kind === "help"}>
          <HelpOverlay
            registerScroll={registerOverlayScroll}
            showDetach={Boolean(props.onDetach)}
            onClose={closeOverlay}
          />
        </Show>
        <Show when={overlay()?.kind === "palette"}>
          <PaletteOverlay
            query={paletteQuery()}
            selectedIndex={paletteIndex()}
            onQueryChange={handlePaletteQueryChange}
            onActivate={(index) => selectPaletteCommand(index)}
            onClose={closeOverlay}
          />
        </Show>
        <Show when={overlay()?.kind === "channels"}>
          <ChannelsOverlay
            status={channelsStatus()}
            channels={channels()}
            errorCode={channelsError()}
            selectedIndex={channelsIndex()}
            registerScroll={registerOverlayScroll}
            onActivate={(index) => {
              setChannelsIndex(index);
              activateChannel(index);
            }}
            onClose={closeOverlay}
          />
        </Show>
        <Show when={banlistRoom()}>
          {(room) => (
            <BanListOverlay
              room={room()}
              state={state()}
              registerScroll={registerOverlayScroll}
              onClose={closeOverlay}
            />
          )}
        </Show>
        <Show when={topicRoom()}>
          {(room) => (
            <RoomInfoOverlay
              room={room()}
              state={state()}
              onClose={closeOverlay}
            />
          )}
        </Show>
      </Show>
      </OverlayHost>
    </box>
  );
}
