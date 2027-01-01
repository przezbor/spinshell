
import {
  Show,
  batch,
  createEffect,
  createMemo,
  createRenderEffect,
  createSignal,
  onCleanup,
  onMount,
  type JSX,
} from "solid-js";
import { useKeyboard, useRenderer } from "@opentui/solid";
import { setLocale, type LocaleCode } from "../i18n";
import {
  ChatClient,
  type ChatClientContract,
  type ChatClientOptions,
} from "../spinchat/chat/client";
import type { ChannelsLoader } from "../spinchat/channels";
import {
  login as defaultLogin,
  type LoginOptions,
  type SpinSession,
} from "../spinchat/session";
import type { SpotifyNowPlayingService } from "../spotify/nowPlaying";
import type { UserInfoLoader } from "../spinchat/userinfo";
import {
  getTarget,
  type SpinTarget,
  type TargetId,
  type TargetOverrides,
} from "../spinchat/targets";
import {
  ThemeProvider,
  TRANSPARENT_COLOR,
  applyColorOverrides,
  parseColorOverrides,
  resolveTheme,
  type ColorOverrides,
  type ThemePreference,
} from "../theme";
import type { TerminalBackgroundController } from "../terminal/background";
import { ChatScreen } from "./ChatScreen";
import type { ClipboardIO } from "./clipboard";
import type { BrowserOpener } from "./browser";
import { loginErrorRef } from "./connection";
import type { Credentials } from "./CredentialsScreen";
import { HomeScreen } from "./HomeScreen";
import {
  createFileSettingsStore,
  parseSettingsDocument,
  profileKey,
  type PersistedSettings,
  type SettingsDocument,
  type SettingsStore,
  type StoredCredentials,
} from "./persistence";
import {
  DEFAULT_CHAT_BUFFER_LIMIT,
  DEFAULT_IMAGE_PROTOCOL,
  DEFAULT_SIDEBAR_POSITION,
  privacySettingsOverrides,
  resolvePrivacySettings,
  resolveTextFormatting,
  textFormattingOverrides,
  type ChatBufferLimit,
  type ImageProtocolPreference,
  type PrivacySettings,
  type SidebarPosition,
  type SidebarPreference,
  type TextFormatting,
} from "./settings";
import { parseUserColors, type UserColors } from "./userColors";
import { parseTemplateOverrides, type TemplateOverrides } from "./templates";
import type {
  EmbedArtworkLoader,
  EmbedPreviewLoader,
} from "./embedPreviews";
import {
  createDefaultUpdateService,
  isUpdateError,
  type AvailableUpdate,
  type UpdateService,
} from "../update";
import type {
  ExistingSessionSummary,
  Feedback,
  HomeUpdateState,
  MessageRef,
  UpdateCheckResult,
  UpdateInstallResult,
} from "./types";

export interface AppProps {
  initialLocale?: LocaleCode;
  initialThemePreference?: ThemePreference;
  initialRejoinOnIdle?: boolean;
  initialHighlightMentions?: boolean;
  initialSidebarPosition?: SidebarPosition;
  initialTransparentBackground?: boolean;
  initialAutoUpdateCheck?: boolean;
  initialChatBufferLimit?: ChatBufferLimit;
  initialTerminalBackground?: boolean;
  initialImageProtocol?: ImageProtocolPreference;
  initialShowTimestamps?: boolean;
  initialShowAwayBackMessages?: boolean;
  initialTextFormatting?: Partial<TextFormatting>;
  initialColorOverrides?: ColorOverrides;
  initialUserColors?: UserColors;
  initialPrivacySettings?: Partial<PrivacySettings>;
  initialTemplates?: TemplateOverrides;
  initialTarget?: TargetId;
  initialUser?: string;
  initialSessions?: ExistingSessionSummary[];
  client?: ChatClientContract;
  loginFn?: (options: LoginOptions) => Promise<SpinSession>;
  createClient?: (options: ChatClientOptions) => ChatClientContract;
  targetOverrides?: TargetOverrides;
  settingsStore?: SettingsStore | null;
  onExit?: () => void;
  onDetach?: () => void;
  onShutdownBackend?: () => void | Promise<void>;
  registerQuitHandler?: (quit: () => void) => () => void;
  terminalBackground?: TerminalBackgroundController;
  userInfoLoader?: UserInfoLoader;
  channelsLoader?: ChannelsLoader;
  embedPreviewLoader?: EmbedPreviewLoader;
  embedArtworkLoader?: EmbedArtworkLoader;
  clipboard?: ClipboardIO;
  openBrowser?: BrowserOpener;
  nowPlayingService?: SpotifyNowPlayingService;
  updateService?: UpdateService | null;
}

interface AppContentProps extends Omit<AppProps, "updateService"> {
  updateService: UpdateService | null;
  themePreference: ThemePreference;
  onThemePreference(preference: ThemePreference): void;
  sidebarPreference: SidebarPreference;
  onSidebarPreference(preference: SidebarPreference): void;
  sidebarPosition: SidebarPosition;
  onSidebarPosition(position: SidebarPosition): void;
  rejoinOnIdle: boolean;
  onRejoinOnIdle(enabled: boolean): void;
  highlightMentions: boolean;
  onHighlightMentions(enabled: boolean): void;
  autoUpdateCheck: boolean;
  onAutoUpdateCheck(enabled: boolean): void;
  chatBufferLimit: ChatBufferLimit;
  onChatBufferLimit(limit: ChatBufferLimit): void;
  terminalBackgroundSync: boolean;
  onTerminalBackground(enabled: boolean): void;
  imageProtocol: ImageProtocolPreference;
  onImageProtocol(preference: ImageProtocolPreference): void;
  showTimestamps: boolean;
  onShowTimestamps(enabled: boolean): void;
  showAwayBackMessages: boolean;
  onShowAwayBackMessages(enabled: boolean): void;
  textFormatting: TextFormatting;
  onTextFormatting(formatting: TextFormatting): void;
  transparentBackground: boolean;
  onTransparentBackground(enabled: boolean): void;
  colorOverrides: ColorOverrides;
  onColorOverrides(overrides: ColorOverrides): void;
  userColors: UserColors;
  onUserColors(colors: UserColors): void;
  privacy: PrivacySettings;
  onPrivacySettings(settings: PrivacySettings): void;
  templateOverrides: TemplateOverrides;
  onTemplateOverrides(overrides: TemplateOverrides): void;
  loggedInMs: number;
  onLoggedInMsChange(totalMs: number): void;
  onLocaleChange(code: string): LocaleCode;
  storedCredentials: StoredCredentials | null;
  onCredentialsPersist(credentials: StoredCredentials | null): void;
  onActiveUserChange(user: string): void;
}

function updateCheckErrorFeedback(error: unknown): Feedback {
  if (isUpdateError(error) && error.code === "not-supported") {
    return { key: "home.update.notSupported", tone: "error" };
  }
  return { key: "home.update.checkFailed", tone: "error" };
}

function updateInstallErrorFeedback(error: unknown): Feedback {
  if (isUpdateError(error)) {
    switch (error.code) {
      case "not-supported":
        return { key: "home.update.notSupported", tone: "error" };
      case "download":
        return { key: "home.update.downloadFailed", tone: "error" };
      case "checksum":
        return { key: "home.update.checksumFailed", tone: "error" };
      case "check":
        return { key: "home.update.checkFailed", tone: "error" };
      case "install":
      default:
        return { key: "home.update.installFailed", tone: "error" };
    }
  }
  return { key: "home.update.installFailed", tone: "error" };
}

function loadStoredDocument(store: SettingsStore | null): SettingsDocument {
  if (!store) return { profiles: {} };
  try {
    return parseSettingsDocument(store.load());
  } catch {
    return { profiles: {} };
  }
}

interface ResolvedProfileSettings {
  theme: ThemePreference;
  locale: LocaleCode;
  sidebar: SidebarPreference;
  sidebarPosition: SidebarPosition;
  rejoinOnIdle: boolean;
  highlightMentions: boolean;
  transparentBackground: boolean;
  autoUpdateCheck: boolean;
  chatBufferLimit: ChatBufferLimit;
  terminalBackground: boolean;
  imageProtocol: ImageProtocolPreference;
  showTimestamps: boolean;
  showAwayBackMessages: boolean;
  textFormatting: TextFormatting;
  colors: ColorOverrides;
  userColors: UserColors;
  privacy: PrivacySettings;
  templates: TemplateOverrides;
  loggedInMs: number;
}

export function App(props: AppProps): JSX.Element {
  const store =
    props.settingsStore === undefined
      ? createFileSettingsStore()
      : props.settingsStore;
  const storedDocument = loadStoredDocument(store);
  const storedCredentials = storedDocument.credentials ?? null;
  const initialProfileKey = profileKey(
    props.initialUser ??
      storedCredentials?.user ??
      props.client?.getState().user ??
      "",
  );
  let activeProfileKey = initialProfileKey;
  let document: SettingsDocument = {
    profiles: { ...storedDocument.profiles },
    ...(storedCredentials ? { credentials: { ...storedCredentials } } : {}),
  };

  const resolveProfileSettings = (
    key: string,
  ): ResolvedProfileSettings => {
    const stored = document.profiles[key] ?? {};
    return {
      theme: props.initialThemePreference ?? stored.theme ?? "dark",
      locale: props.initialLocale ?? stored.locale ?? "en",
      sidebar: stored.sidebar ?? null,
      sidebarPosition:
        props.initialSidebarPosition ??
        stored.sidebarPosition ??
        DEFAULT_SIDEBAR_POSITION,
      rejoinOnIdle: props.initialRejoinOnIdle ?? stored.rejoinOnIdle ?? false,
      highlightMentions:
        props.initialHighlightMentions ?? stored.highlightMentions ?? true,
      transparentBackground:
        props.initialTransparentBackground ??
        stored.transparentBackground ??
        false,
      autoUpdateCheck:
        props.initialAutoUpdateCheck ?? stored.autoUpdateCheck ?? true,
      chatBufferLimit:
        props.initialChatBufferLimit ??
        stored.chatBufferLimit ??
        DEFAULT_CHAT_BUFFER_LIMIT,
      terminalBackground:
        props.initialTerminalBackground ?? stored.terminalBackground ?? true,
      imageProtocol:
        props.initialImageProtocol ??
        stored.imageProtocol ??
        DEFAULT_IMAGE_PROTOCOL,
      showTimestamps:
        props.initialShowTimestamps ?? stored.showTimestamps ?? true,
      showAwayBackMessages:
        props.initialShowAwayBackMessages ??
        stored.showAwayBackMessages ??
        true,
      textFormatting: resolveTextFormatting({
        ...stored.textFormatting,
        ...props.initialTextFormatting,
      }),
      colors: parseColorOverrides(props.initialColorOverrides ?? stored.colors),
      userColors: parseUserColors(props.initialUserColors ?? stored.userColors),
      privacy: resolvePrivacySettings({
        ...stored.privacy,
        ...props.initialPrivacySettings,
      }),
      templates: parseTemplateOverrides({
        ...stored.templates,
        ...props.initialTemplates,
      }),
      loggedInMs: stored.loggedInMs ?? 0,
    };
  };
  const toPersistable = (
    settings: ResolvedProfileSettings,
  ): PersistedSettings => {
    const textFormatting = textFormattingOverrides(settings.textFormatting);
    const privacy = privacySettingsOverrides(settings.privacy);
    return {
      theme: settings.theme,
      locale: settings.locale,
      sidebar: settings.sidebar,
      sidebarPosition: settings.sidebarPosition,
      rejoinOnIdle: settings.rejoinOnIdle,
      highlightMentions: settings.highlightMentions,
      transparentBackground: settings.transparentBackground ? true : undefined,
      autoUpdateCheck: settings.autoUpdateCheck,
      chatBufferLimit: settings.chatBufferLimit,
      terminalBackground: settings.terminalBackground,
      imageProtocol:
        settings.imageProtocol === DEFAULT_IMAGE_PROTOCOL
          ? undefined
          : settings.imageProtocol,
      showTimestamps: settings.showTimestamps,
      showAwayBackMessages: settings.showAwayBackMessages,
      textFormatting:
        Object.keys(textFormatting).length > 0 ? textFormatting : undefined,
      privacy: Object.keys(privacy).length > 0 ? privacy : undefined,
      colors:
        Object.keys(settings.colors).length > 0 ? settings.colors : undefined,
      userColors:
        Object.keys(settings.userColors).length > 0
          ? settings.userColors
          : undefined,
      templates:
        Object.keys(settings.templates).length > 0
          ? settings.templates
          : undefined,
      loggedInMs: settings.loggedInMs > 0 ? settings.loggedInMs : undefined,
    };
  };

  const initial = resolveProfileSettings(initialProfileKey);
  setLocale(initial.locale);

  const [themePreference, setThemePreference] = createSignal<ThemePreference>(
    initial.theme,
  );
  const [sidebarPreference, setSidebarPreference] =
    createSignal<SidebarPreference>(initial.sidebar);
  const [sidebarPosition, setSidebarPosition] = createSignal<SidebarPosition>(
    initial.sidebarPosition,
  );
  const [rejoinOnIdle, setRejoinOnIdle] = createSignal<boolean>(
    initial.rejoinOnIdle,
  );
  const [highlightMentions, setHighlightMentions] = createSignal<boolean>(
    initial.highlightMentions,
  );
  const [autoUpdateCheck, setAutoUpdateCheck] = createSignal<boolean>(
    initial.autoUpdateCheck,
  );
  const [chatBufferLimit, setChatBufferLimit] = createSignal<ChatBufferLimit>(
    initial.chatBufferLimit,
  );
  const [terminalBackground, setTerminalBackground] = createSignal<boolean>(
    initial.terminalBackground,
  );
  const [imageProtocol, setImageProtocol] = createSignal<ImageProtocolPreference>(
    initial.imageProtocol,
  );
  const [showTimestamps, setShowTimestamps] = createSignal<boolean>(
    initial.showTimestamps,
  );
  const [showAwayBackMessages, setShowAwayBackMessages] = createSignal<boolean>(
    initial.showAwayBackMessages,
  );
  const [textFormatting, setTextFormatting] = createSignal<TextFormatting>(
    initial.textFormatting,
  );
  const [transparentBackground, setTransparentBackground] =
    createSignal<boolean>(initial.transparentBackground);
  const [colorOverrides, setColorOverrides] = createSignal<ColorOverrides>(
    initial.colors,
  );
  const [userColors, setUserColors] = createSignal<UserColors>(
    initial.userColors,
  );
  const [privacy, setPrivacy] = createSignal<PrivacySettings>(initial.privacy);
  const [templateOverrides, setTemplateOverrides] =
    createSignal<TemplateOverrides>(initial.templates);
  const [loggedInMs, setLoggedInMs] = createSignal<number>(
    initial.loggedInMs,
  );
  const resolvedTheme = createMemo(() =>
    applyColorOverrides(resolveTheme(themePreference()), colorOverrides()),
  );
  const updateService =
    props.updateService === undefined
      ? createDefaultUpdateService()
      : props.updateService;

  const renderer = useRenderer();
  // renderer-flaeche und (auf unterstuetzten windows-terminals) terminalhintergrund
  // vor dem ersten frame und bei jedem theme-wechsel nachfuehren, beim beenden
  // zuruecksetzen; transparent: renderer durchsichtig, hintergrund auf terminal-standard.
  createRenderEffect(() => {
    if (transparentBackground()) {
      renderer.setBackgroundColor(TRANSPARENT_COLOR);
      props.terminalBackground?.reset();
      return;
    }
    const base = resolvedTheme().background.base;
    renderer.setBackgroundColor(base);
    if (terminalBackground()) {
      props.terminalBackground?.set(base);
    } else {
      props.terminalBackground?.reset();
    }
  });
  onCleanup(() => {
    props.terminalBackground?.reset();
  });

  let currentProfile: PersistedSettings = toPersistable(initial);
  const saveDocument = () => {
    if (!store) return;
    try {
      store.save(document);
    } catch {
    }
  };
  const persist = (patch: Partial<PersistedSettings>) => {
    currentProfile = { ...currentProfile, ...patch };
    document = {
      ...document,
      profiles: { ...document.profiles, [activeProfileKey]: currentProfile },
    };
    saveDocument();
  };
  const persistCredentials = (credentials: StoredCredentials | null) => {
    document = {
      profiles: document.profiles,
      ...(credentials ? { credentials } : {}),
    };
    saveDocument();
  };
  const switchProfile = (user: string) => {
    const nextKey = profileKey(user);
    if (nextKey === activeProfileKey) return;
    activeProfileKey = nextKey;
    const settings = resolveProfileSettings(nextKey);
    currentProfile = toPersistable(settings);
    batch(() => {
      setThemePreference(settings.theme);
      setSidebarPreference(settings.sidebar);
      setSidebarPosition(settings.sidebarPosition);
      setRejoinOnIdle(settings.rejoinOnIdle);
      setHighlightMentions(settings.highlightMentions);
      setAutoUpdateCheck(settings.autoUpdateCheck);
      setChatBufferLimit(settings.chatBufferLimit);
      setTerminalBackground(settings.terminalBackground);
      setImageProtocol(settings.imageProtocol);
      setShowTimestamps(settings.showTimestamps);
      setShowAwayBackMessages(settings.showAwayBackMessages);
      setTextFormatting(settings.textFormatting);
      setTransparentBackground(settings.transparentBackground);
      setColorOverrides(settings.colors);
      setUserColors(settings.userColors);
      setPrivacy(settings.privacy);
      setTemplateOverrides(settings.templates);
      setLoggedInMs(settings.loggedInMs);
      setLocale(settings.locale);
    });
  };

  const updateThemePreference = (preference: ThemePreference) => {
    setThemePreference(preference);
    persist({ theme: preference });
  };
  const updateLocale = (code: string): LocaleCode => {
    const effective = setLocale(code);
    persist({ locale: effective });
    return effective;
  };
  const updateSidebarPreference = (preference: SidebarPreference) => {
    setSidebarPreference(preference);
    persist({ sidebar: preference });
  };
  const updateSidebarPosition = (position: SidebarPosition) => {
    setSidebarPosition(position);
    persist({ sidebarPosition: position });
  };
  const updateRejoinOnIdle = (enabled: boolean) => {
    setRejoinOnIdle(enabled);
    persist({ rejoinOnIdle: enabled });
  };
  const updateHighlightMentions = (enabled: boolean) => {
    setHighlightMentions(enabled);
    persist({ highlightMentions: enabled });
  };
  const updateAutoUpdateCheck = (enabled: boolean) => {
    setAutoUpdateCheck(enabled);
    persist({ autoUpdateCheck: enabled });
  };
  const updateChatBufferLimit = (limit: ChatBufferLimit) => {
    setChatBufferLimit(limit);
    persist({ chatBufferLimit: limit });
  };
  const updateTerminalBackground = (enabled: boolean) => {
    setTerminalBackground(enabled);
    persist({ terminalBackground: enabled });
  };
  const updateImageProtocol = (preference: ImageProtocolPreference) => {
    setImageProtocol(preference);
    persist({
      imageProtocol:
        preference === DEFAULT_IMAGE_PROTOCOL ? undefined : preference,
    });
  };
  const updateShowTimestamps = (enabled: boolean) => {
    setShowTimestamps(enabled);
    persist({ showTimestamps: enabled });
  };
  const updateShowAwayBackMessages = (enabled: boolean) => {
    setShowAwayBackMessages(enabled);
    persist({ showAwayBackMessages: enabled });
  };
  const updateTextFormatting = (formatting: TextFormatting) => {
    const sanitized = resolveTextFormatting(formatting);
    setTextFormatting(sanitized);
    const overrides = textFormattingOverrides(sanitized);
    persist({
      textFormatting: Object.keys(overrides).length > 0 ? overrides : undefined,
    });
  };
  const updateTransparentBackground = (enabled: boolean) => {
    setTransparentBackground(enabled);
    persist({ transparentBackground: enabled ? true : undefined });
  };
  const updateColorOverrides = (overrides: ColorOverrides) => {
    const sanitized = parseColorOverrides(overrides);
    setColorOverrides(sanitized);
    persist({
      colors: Object.keys(sanitized).length > 0 ? sanitized : undefined,
    });
  };
  const updateUserColors = (colors: UserColors) => {
    const sanitized = parseUserColors(colors);
    setUserColors(sanitized);
    persist({
      userColors: Object.keys(sanitized).length > 0 ? sanitized : undefined,
    });
  };
  const updatePrivacySettings = (settings: PrivacySettings) => {
    const sanitized = resolvePrivacySettings(settings);
    setPrivacy(sanitized);
    const overrides = privacySettingsOverrides(sanitized);
    persist({
      privacy: Object.keys(overrides).length > 0 ? overrides : undefined,
    });
  };
  const updateTemplateOverrides = (overrides: TemplateOverrides) => {
    const sanitized = parseTemplateOverrides(overrides);
    setTemplateOverrides(sanitized);
    persist({
      templates: Object.keys(sanitized).length > 0 ? sanitized : undefined,
    });
  };
  const updateLoggedInMs = (totalMs: number) => {
    const sanitized = Number.isFinite(totalMs)
      ? Math.max(0, Math.floor(totalMs))
      : 0;
    if (sanitized === loggedInMs()) return;
    setLoggedInMs(sanitized);
    persist({ loggedInMs: sanitized > 0 ? sanitized : undefined });
  };

  return (
    <ThemeProvider theme={resolvedTheme()}>
      <AppContent
        {...props}
        updateService={updateService}
        themePreference={themePreference()}
        onThemePreference={updateThemePreference}
        sidebarPreference={sidebarPreference()}
        onSidebarPreference={updateSidebarPreference}
        sidebarPosition={sidebarPosition()}
        onSidebarPosition={updateSidebarPosition}
        rejoinOnIdle={rejoinOnIdle()}
        onRejoinOnIdle={updateRejoinOnIdle}
        highlightMentions={highlightMentions()}
        onHighlightMentions={updateHighlightMentions}
        autoUpdateCheck={autoUpdateCheck()}
        onAutoUpdateCheck={updateAutoUpdateCheck}
        chatBufferLimit={chatBufferLimit()}
        onChatBufferLimit={updateChatBufferLimit}
        terminalBackgroundSync={terminalBackground()}
        onTerminalBackground={updateTerminalBackground}
        imageProtocol={imageProtocol()}
        onImageProtocol={updateImageProtocol}
        showTimestamps={showTimestamps()}
        onShowTimestamps={updateShowTimestamps}
        showAwayBackMessages={showAwayBackMessages()}
        onShowAwayBackMessages={updateShowAwayBackMessages}
        textFormatting={textFormatting()}
        onTextFormatting={updateTextFormatting}
        transparentBackground={transparentBackground()}
        onTransparentBackground={updateTransparentBackground}
        colorOverrides={colorOverrides()}
        onColorOverrides={updateColorOverrides}
        userColors={userColors()}
        onUserColors={updateUserColors}
        privacy={privacy()}
        onPrivacySettings={updatePrivacySettings}
        templateOverrides={templateOverrides()}
        onTemplateOverrides={updateTemplateOverrides}
        loggedInMs={loggedInMs()}
        onLoggedInMsChange={updateLoggedInMs}
        onLocaleChange={updateLocale}
        storedCredentials={storedCredentials}
        onCredentialsPersist={persistCredentials}
        onActiveUserChange={switchProfile}
      />
    </ThemeProvider>
  );
}

function AppContent(props: AppContentProps): JSX.Element {
  const renderer = useRenderer();

  const initialCredentials = props.storedCredentials;

  const [client, setClient] = createSignal<ChatClientContract | null>(
    props.client ?? null,
  );
  const [target, setTarget] = createSignal<TargetId>(
    props.initialTarget ?? initialCredentials?.target ?? "spin-general",
  );
  const [credentialsUser, setCredentialsUser] = createSignal(
    props.initialUser ??
      initialCredentials?.user ??
      props.client?.getState().user ??
      "",
  );
  const [credentialsPassword, setCredentialsPassword] = createSignal(
    initialCredentials?.password ?? "",
  );
  const [rememberCredentials, setRememberCredentials] = createSignal(
    initialCredentials !== null,
  );
  const [submitting, setSubmitting] = createSignal(false);
  const [loginError, setLoginError] = createSignal<MessageRef | null>(null);
  const [reconnecting, setReconnecting] = createSignal(false);
  const [reconnectError, setReconnectError] = createSignal<MessageRef | null>(
    null,
  );
  const [credentialsOpen, setCredentialsOpen] = createSignal(false);
  const [update, setUpdate] = createSignal<HomeUpdateState | null>(null);

  let loginAbort: AbortController | null = null;
  let updateAbort = new AbortController();
  let updateBusy = false;
  let knownUpdate: AvailableUpdate | null = null;
  let pendingCheck: Promise<AvailableUpdate | null> | null = null;
  let disposed = false;
  let exiting = false;
  let logoutTask: Promise<boolean> | null = null;
  let quitTask: Promise<boolean> | null = null;

  createEffect(() => {
    const active = client();
    if (active) active.setMaxEntriesPerView(props.chatBufferLimit);
  });

  createEffect(() => {
    const active = client();
    if (active) active.setShowAwayBackMessages(props.showAwayBackMessages ?? true);
  });

  const requestCheck = (): Promise<AvailableUpdate | null> => {
    const service = props.updateService;
    if (!service) {
      return Promise.reject(new Error("Update service unavailable"));
    }
    if (pendingCheck) return pendingCheck;
    const run = Promise.resolve().then(() =>
      service.check({ signal: updateAbort.signal }),
    );
    pendingCheck = run;
    const clear = () => {
      if (pendingCheck === run) pendingCheck = null;
    };
    void run.then(clear, clear);
    return run;
  };

  onMount(() => {
    const existing = client();
    if (existing) {
      existing.setMaxEntriesPerView(props.chatBufferLimit);
      existing.connect();
    }
    const service = props.updateService;
    if (!service) return;
    try {
      service.cleanup?.();
    } catch {
    }
    if (!props.autoUpdateCheck) return;
    void (async () => {
      try {
        const available = await requestCheck();
        if (disposed || !available || update() !== null) return;
        knownUpdate = available;
        setUpdate({ phase: "available", version: available.version });
      } catch {
      }
    })();
  });

  const abortLogin = () => {
    if (loginAbort) {
      const controller = loginAbort;
      loginAbort = null;
      controller.abort();
    }
  };

  onCleanup(() => {
    disposed = true;
    abortLogin();
    updateAbort.abort();
    const active = client();
    if (active) active.close();
  });

  const handleCheckUpdate = async (): Promise<UpdateCheckResult> => {
    const service = props.updateService;
    if (!service) {
      return {
        status: "error",
        feedback: { key: "home.update.notSupported", tone: "error" },
      };
    }
    if (updateBusy || update()?.phase === "installing") {
      return {
        status: "error",
        feedback: { key: "home.update.busy", tone: "error" },
      };
    }
    try {
      const candidate = await requestCheck();
      if (disposed) {
        return {
          status: "error",
          feedback: { key: "home.update.checkFailed", tone: "error" },
        };
      }
      knownUpdate = candidate;
      if (!candidate) {
        setUpdate(null);
        return { status: "up-to-date" };
      }
      setUpdate({ phase: "available", version: candidate.version });
      return { status: "available", version: candidate.version };
    } catch (error) {
      if (disposed) {
        return {
          status: "error",
          feedback: { key: "home.update.checkFailed", tone: "error" },
        };
      }
      return { status: "error", feedback: updateCheckErrorFeedback(error) };
    }
  };

  const handleInstallUpdate = async (): Promise<UpdateInstallResult> => {
    if (updateBusy) {
      return {
        status: "error",
        feedback: { key: "home.update.busy", tone: "error" },
      };
    }
    const service = props.updateService;
    if (!service) {
      return {
        status: "error",
        feedback: { key: "home.update.notSupported", tone: "error" },
      };
    }
    const currentState = update();
    if (currentState?.phase === "installed") {
      return { status: "installed", version: currentState.version };
    }
    if (currentState?.phase === "installing") {
      return {
        status: "error",
        feedback: { key: "home.update.busy", tone: "error" },
      };
    }
    updateBusy = true;
    try {
      let candidate: AvailableUpdate | null = null;
      if (currentState?.phase === "available" && knownUpdate) {
        candidate = knownUpdate;
      } else {
        try {
          candidate = await requestCheck();
        } catch (error) {
          return {
            status: "error",
            feedback: updateCheckErrorFeedback(error),
          };
        }
        if (disposed) {
          return {
            status: "error",
            feedback: { key: "home.update.checkFailed", tone: "error" },
          };
        }
        knownUpdate = candidate;
        if (!candidate) {
          setUpdate(null);
          return {
            status: "error",
            feedback: { key: "home.update.upToDate", tone: "info" },
          };
        }
        setUpdate({ phase: "available", version: candidate.version });
      }
      if (!candidate) {
        setUpdate(null);
        return {
          status: "error",
          feedback: { key: "home.update.upToDate", tone: "info" },
        };
      }
      setUpdate({ phase: "installing", version: candidate.version });
      try {
        await service.install(candidate, { signal: updateAbort.signal });
      } catch (error) {
        if (disposed) {
          return {
            status: "error",
            feedback: { key: "home.update.installFailed", tone: "error" },
          };
        }
        if (isUpdateError(error) && error.code === "not-supported") {
          knownUpdate = null;
          setUpdate(null);
        } else {
          if (
            isUpdateError(error) &&
            (error.code === "download" || error.code === "checksum")
          ) {
            knownUpdate = null;
          }
          setUpdate({ phase: "available", version: candidate.version });
        }
        return {
          status: "error",
          feedback: updateInstallErrorFeedback(error),
        };
      }
      if (disposed) {
        return { status: "installed", version: candidate.version };
      }
      knownUpdate = null;
      setUpdate({ phase: "installed", version: candidate.version });
      return { status: "installed", version: candidate.version };
    } finally {
      updateBusy = false;
    }
  };

  const quit = (): Promise<boolean> => {
    if (quitTask) return quitTask;
    exiting = true;
    abortLogin();
    setSubmitting(false);
    const active = client();
    const task = Promise.resolve().then(async (): Promise<boolean> => {
      if (active) {
        try {
          await active.logout();
        } catch {
          exiting = false;
          if (quitTask === task) quitTask = null;
          return false;
        }
      }
      if (props.onShutdownBackend) {
        try {
          await props.onShutdownBackend();
        } catch {
        }
      }
      if (props.onExit) {
        props.onExit();
      } else if (!renderer.isDestroyed) {
        renderer.destroy();
      }
      return true;
    });
    quitTask = task;
    return task;
  };

  const unregisterQuitHandler = props.registerQuitHandler?.(quit) ?? null;
  onCleanup(() => {
    unregisterQuitHandler?.();
  });

  let detachPrefixActive = false;
  let detachPrefixTimer: ReturnType<typeof setTimeout> | null = null;
  const clearDetachPrefix = () => {
    detachPrefixActive = false;
    if (detachPrefixTimer !== null) {
      clearTimeout(detachPrefixTimer);
      detachPrefixTimer = null;
    }
  };
  onCleanup(clearDetachPrefix);
  useKeyboard((key) => {
    if (!props.onDetach) return;
    if (key.eventType === "release") return;
    const name = key.name.toLowerCase();
    const ctrlA =
      name === "a" && key.ctrl && !key.meta && !key.shift && !key.option;
    if (detachPrefixActive) {
      const wantsDetach =
        name === "d" && !key.meta && !key.shift && !key.option;
      clearDetachPrefix();
      if (wantsDetach) {
        key.preventDefault();
        key.stopPropagation();
        props.onDetach?.();
        return;
      }
      if (ctrlA) {
        detachPrefixActive = true;
        detachPrefixTimer = setTimeout(clearDetachPrefix, 1_000);
        key.preventDefault();
        key.stopPropagation();
        return;
      }
    }
    if (ctrlA) {
      key.preventDefault();
      key.stopPropagation();
      detachPrefixActive = true;
      detachPrefixTimer = setTimeout(clearDetachPrefix, 1_000);
    }
  });

  const createChatClient = (
    loginTarget: SpinTarget,
    session: SpinSession,
    password: string,
    replaceSession = false,
  ): ChatClientContract => {
    const create =
      props.createClient ??
      ((options: ChatClientOptions) => new ChatClient(options));
    return create({
      target: loginTarget,
      session,
      password,
      rejoinOnIdle: props.rejoinOnIdle,
      showAwayBackMessages: props.showAwayBackMessages,
      maxEntriesPerView: props.chatBufferLimit,
      privacy: {
        acceptMode: props.privacy.acceptMode,
        limitDialogs: props.privacy.limitDialogs,
        maxDialogs: props.privacy.maxDialogs,
        sendRejectNotification: props.privacy.sendRejectNotification,
        rejectMessage: props.privacy.rejectMessage,
      },
      autoAway: {
        enabled: props.privacy.autoAwayMessage,
        message: props.privacy.awayMessage,
      },
      ...(replaceSession ? { replaceSession: true } : {}),
    });
  };

  const handleLogin = async () => {
    if (submitting()) return;
    setLoginError(null);
    const user = credentialsUser().trim();
    const password = credentialsPassword();
    if (user.length === 0 || password.length === 0) {
      setLoginError({ key: "home.credentialsRequired" });
      return;
    }
    setSubmitting(true);

    const loginTarget = getTarget(target(), props.targetOverrides);
    const controller = new AbortController();
    loginAbort = controller;

    try {
      const loginImpl = props.loginFn ?? defaultLogin;
      const session = await loginImpl({
        target: loginTarget,
        user,
        password,
        signal: controller.signal,
      });
      if (disposed || loginAbort !== controller) return;
      loginAbort = null;

      const nextUser = session.username || user;
      setCredentialsUser(nextUser);
      props.onActiveUserChange(nextUser);
      const nextClient = createChatClient(loginTarget, session, password);
      nextClient.connect();
      setSubmitting(false);
      setClient(nextClient);
    } catch (error) {
      if (disposed || loginAbort !== controller) return;
      loginAbort = null;
      setSubmitting(false);
      setLoginError(loginErrorRef(error));
    }
  };

  const handleReconnect = async () => {
    if (reconnecting() || submitting()) return;
    setReconnectError(null);
    const previous = client();
    const user = credentialsUser().trim();
    const password = credentialsPassword();
    const reconnect = previous?.reconnect;
    if (password.length === 0 && previous && reconnect) {
      setReconnecting(true);
      try {
        await reconnect.call(previous);
        if (disposed || client() !== previous) return;
        setReconnecting(false);
        setReconnectError(null);
      } catch (error) {
        if (disposed || client() !== previous) return;
        setReconnecting(false);
        const credentialsRequired =
          error instanceof Error && error.message === "credentials-required";
        setReconnectError(
          credentialsRequired
            ? { key: "home.credentialsRequired" }
            : loginErrorRef(error),
        );
      }
      return;
    }
    if (user.length === 0 || password.length === 0) {
      setReconnectError({ key: "home.credentialsRequired" });
      return;
    }
    setReconnecting(true);

    const loginTarget = getTarget(target(), props.targetOverrides);
    const controller = new AbortController();
    loginAbort = controller;

    try {
      const loginImpl = props.loginFn ?? defaultLogin;
      const session = await loginImpl({
        target: loginTarget,
        user,
        password,
        signal: controller.signal,
      });
      if (disposed || loginAbort !== controller) return;
      loginAbort = null;

      const nextClient = createChatClient(
        loginTarget,
        session,
        password,
        true,
      );
      nextClient.connect();
      // alte session nur lokal schliessen: sie kann inzwischen einem anderen fenster
      // gehoeren und darf nicht per logout abgemeldet werden.
      try {
        previous?.close();
      } catch {
      }
      setReconnecting(false);
      setReconnectError(null);
      setClient(nextClient);
    } catch (error) {
      if (disposed || loginAbort !== controller) return;
      loginAbort = null;
      setReconnecting(false);
      setReconnectError(loginErrorRef(error));
    }
  };

  const handleLogout = (): Promise<boolean> => {
    if (logoutTask) return logoutTask;
    abortLogin();
    const active = client();
    setLoginError(null);
    setReconnecting(false);
    setReconnectError(null);
    setSubmitting(false);
    setCredentialsOpen(false);
    if (!active) {
      setClient(null);
      return Promise.resolve(true);
    }
    const task = Promise.resolve().then(async (): Promise<boolean> => {
      try {
        await active.logout();
      } catch {
        if (logoutTask === task) logoutTask = null;
        return false;
      }
      if (disposed || client() !== active) {
        if (logoutTask === task) logoutTask = null;
        return true;
      }
      setClient(null);
      if (logoutTask === task) logoutTask = null;
      return true;
    });
    logoutTask = task;
    return task;
  };

  const handleOpenCredentials = () => {
    abortLogin();
    setSubmitting(false);
    setReconnecting(false);
    setReconnectError(null);
    setLoginError(null);
    setCredentialsOpen(true);
  };

  const handleSaveCredentials = (credentials: Credentials) => {
    setCredentialsUser(credentials.user);
    setCredentialsPassword(credentials.password);
    setTarget(credentials.target);
    setRememberCredentials(credentials.remember);
    props.onCredentialsPersist(
      credentials.remember
        ? {
            user: credentials.user,
            password: credentials.password,
            target: credentials.target,
          }
        : null,
    );
    props.onActiveUserChange(credentials.user);
    setLoginError(null);
    setReconnectError(null);
    setCredentialsOpen(false);
  };

  const handleCancelLogin = () => {
    abortLogin();
    setSubmitting(false);
    setReconnecting(false);
    setReconnectError(null);
    setLoginError(null);
  };

  const handleSubmit = () => {
    void handleLogin();
  };

  const handleThemePreference = (preference: ThemePreference) => {
    props.onThemePreference(preference);
  };

  return (
    <Show
      when={client()}
      keyed
      fallback={
        <HomeScreen
          credentialsOpen={credentialsOpen()}
          credentialsUser={credentialsUser()}
          credentialsPassword={credentialsPassword()}
          credentialsRemember={rememberCredentials()}
          onOpenCredentials={handleOpenCredentials}
          onCancelCredentials={() => setCredentialsOpen(false)}
          onSaveCredentials={handleSaveCredentials}
          target={target()}
          submitting={submitting()}
          error={loginError()}
          onLogin={handleSubmit}
          onCancelLogin={handleCancelLogin}
          onClearLoginError={() => setLoginError(null)}
          themePreference={props.themePreference}
          onThemePreference={handleThemePreference}
          sidebarPreference={props.sidebarPreference}
          onSidebarPreference={props.onSidebarPreference}
          sidebarPosition={props.sidebarPosition}
          onSidebarPosition={props.onSidebarPosition}
          rejoinOnIdle={props.rejoinOnIdle}
          onRejoinOnIdle={props.onRejoinOnIdle}
          highlightMentions={props.highlightMentions}
          onHighlightMentions={props.onHighlightMentions}
          showTimestamps={props.showTimestamps}
          onShowTimestamps={props.onShowTimestamps}
          showAwayBackMessages={props.showAwayBackMessages}
          onShowAwayBackMessages={props.onShowAwayBackMessages}
          autoUpdateCheck={props.autoUpdateCheck}
          onAutoUpdateCheck={props.onAutoUpdateCheck}
          chatBufferLimit={props.chatBufferLimit}
          onChatBufferLimit={props.onChatBufferLimit}
          terminalBackground={props.terminalBackgroundSync}
          onTerminalBackground={props.onTerminalBackground}
          imageProtocol={props.imageProtocol}
          onImageProtocol={props.onImageProtocol}
          textFormatting={props.textFormatting}
          onTextFormatting={props.onTextFormatting}
          transparentBackground={props.transparentBackground}
          onTransparentBackground={props.onTransparentBackground}
          colorOverrides={props.colorOverrides}
          onColorOverrides={props.onColorOverrides}
          privacySettings={props.privacy}
          onPrivacySettings={props.onPrivacySettings}
          templateOverrides={props.templateOverrides}
          onTemplateOverrides={props.onTemplateOverrides}
          onLocaleChange={props.onLocaleChange}
          onQuit={quit}
          existingSessions={props.initialSessions}
          update={update()}
          onCheckUpdate={handleCheckUpdate}
          onInstallUpdate={handleInstallUpdate}
        />
      }
    >
      {(activeClient) => (
        <ChatScreen
          client={activeClient}
          themePreference={props.themePreference}
          onLogout={handleLogout}
          onQuit={quit}
          onDetach={props.onDetach}
          onReconnect={() => {
            void handleReconnect();
          }}
          reconnecting={reconnecting()}
          reconnectError={reconnectError()}
          onThemePreference={handleThemePreference}
          sidebarPreference={props.sidebarPreference}
          onSidebarPreference={props.onSidebarPreference}
          sidebarPosition={props.sidebarPosition}
          onSidebarPosition={props.onSidebarPosition}
          rejoinOnIdle={props.rejoinOnIdle}
          onRejoinOnIdle={props.onRejoinOnIdle}
          highlightMentions={props.highlightMentions}
          onHighlightMentions={props.onHighlightMentions}
          autoUpdateCheck={props.autoUpdateCheck}
          onAutoUpdateCheck={props.onAutoUpdateCheck}
          chatBufferLimit={props.chatBufferLimit}
          onChatBufferLimit={props.onChatBufferLimit}
          terminalBackground={props.terminalBackgroundSync}
          onTerminalBackground={props.onTerminalBackground}
          imageProtocol={props.imageProtocol}
          onImageProtocol={props.onImageProtocol}
          showTimestamps={props.showTimestamps}
          onShowTimestamps={props.onShowTimestamps}
          showAwayBackMessages={props.showAwayBackMessages}
          onShowAwayBackMessages={props.onShowAwayBackMessages}
          textFormatting={props.textFormatting}
          onTextFormatting={props.onTextFormatting}
          transparentBackground={props.transparentBackground}
          onTransparentBackground={props.onTransparentBackground}
          colorOverrides={props.colorOverrides}
          onColorOverrides={props.onColorOverrides}
          userColors={props.userColors}
          onUserColors={props.onUserColors}
          privacySettings={props.privacy}
          onPrivacySettings={props.onPrivacySettings}
          templateOverrides={props.templateOverrides}
          onTemplateOverrides={props.onTemplateOverrides}
          loggedInMs={props.loggedInMs}
          onLoggedInMsChange={props.onLoggedInMsChange}
          onLocaleChange={props.onLocaleChange}
          userInfoLoader={props.userInfoLoader}
          channelsLoader={props.channelsLoader}
          embedPreviewLoader={props.embedPreviewLoader}
          embedArtworkLoader={props.embedArtworkLoader}
          clipboard={props.clipboard}
          openBrowser={props.openBrowser}
          nowPlayingService={props.nowPlayingService}
        />
      )}
    </Show>
  );
}
