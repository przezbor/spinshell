
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  type JSX,
} from "solid-js";
import { useKeyboard, useTerminalDimensions } from "@opentui/solid";
import type { MouseEvent as OpenTUIMouseEvent } from "@opentui/core";
import {
  setLocale,
  t,
  tKey,
  type LocaleCode,
  type TranslationKey,
} from "../i18n";
import { DEFAULT_TARGETS, type TargetId } from "../spinchat/targets";
import {
  TRANSPARENT_COLOR,
  useTheme,
  type ColorOverrides,
  type ThemePreference,
} from "../theme";
import packageJson from "../../package.json";
import {
  HOME_COMMANDS,
  SLASH_COMMANDS,
  applyLangCommand,
  applyThemeCommand,
  isCommandInput,
  parseCommand,
  suggestCommands,
  type SlashCommand,
} from "./commands";
import { CommandSuggestions } from "./CommandSuggestions";
import { CredentialsScreen, type Credentials } from "./CredentialsScreen";
import { useBlinkingCursor } from "./cursor";
import { Wordmark } from "./Logo";
import { OverlayHost } from "./Overlays";
import {
  SettingsControllerOverlay,
  createSettingsController,
} from "./SettingsController";
import type {
  ChatBufferLimit,
  ImageProtocolPreference,
  PrivacySettings,
  SidebarPosition,
  SidebarPreference,
  TextFormatting,
} from "./settings";
import type { TemplateOverrides } from "./templates";
import { UpdateModal, type UpdateModalView } from "./UpdateModal";
import type {
  ExistingSessionSummary,
  Feedback,
  HomeUpdateState,
  MessageRef,
  UpdateCheckResult,
  UpdateInstallResult,
} from "./types";

const FEEDBACK_TIMEOUT_MS = 4500;
const LEFT_BUTTON = 0;

function isEnterKey(key: { name: string }): boolean {
  return key.name === "return" || key.name === "enter";
}

export interface HomeScreenProps {
  credentialsOpen: boolean;
  credentialsUser: string;
  credentialsPassword: string;
  credentialsRemember: boolean;
  onOpenCredentials(): void;
  onCancelCredentials(): void;
  onSaveCredentials(credentials: Credentials): void;
  target: TargetId;
  submitting: boolean;
  error: MessageRef | null;
  onLogin(): void;
  onCancelLogin(): void;
  onClearLoginError?(): void;
  themePreference: ThemePreference;
  onThemePreference(preference: ThemePreference): void;
  onLocaleChange?(code: LocaleCode): LocaleCode;
  onQuit(): void;
  sidebarPreference?: SidebarPreference;
  onSidebarPreference?(preference: SidebarPreference): void;
  sidebarPosition?: SidebarPosition;
  onSidebarPosition?(position: SidebarPosition): void;
  rejoinOnIdle?: boolean;
  onRejoinOnIdle?(enabled: boolean): void;
  highlightMentions?: boolean;
  onHighlightMentions?(enabled: boolean): void;
  showTimestamps?: boolean;
  onShowTimestamps?(enabled: boolean): void;
  showAwayBackMessages?: boolean;
  onShowAwayBackMessages?(enabled: boolean): void;
  autoUpdateCheck?: boolean;
  onAutoUpdateCheck?(enabled: boolean): void;
  chatBufferLimit?: ChatBufferLimit;
  onChatBufferLimit?(limit: ChatBufferLimit): void;
  terminalBackground?: boolean;
  onTerminalBackground?(enabled: boolean): void;
  imageProtocol?: ImageProtocolPreference;
  onImageProtocol?(preference: ImageProtocolPreference): void;
  textFormatting?: TextFormatting;
  onTextFormatting?(formatting: TextFormatting): void;
  transparentBackground?: boolean;
  onTransparentBackground?(enabled: boolean): void;
  colorOverrides?: ColorOverrides;
  onColorOverrides?(overrides: ColorOverrides): void;
  privacySettings?: PrivacySettings;
  onPrivacySettings?(settings: PrivacySettings): void;
  templateOverrides?: TemplateOverrides;
  onTemplateOverrides?(overrides: TemplateOverrides): void;
  existingSessions?: ExistingSessionSummary[];
  update?: HomeUpdateState | null;
  onCheckUpdate?(): Promise<UpdateCheckResult>;
  onInstallUpdate?(): Promise<UpdateInstallResult>;
}

export function HomeScreen(props: HomeScreenProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();

  const [inputValue, setInputValue] = createSignal("");
  const [feedbackValue, setFeedbackValue] = createSignal<Feedback | null>(null);
  const [hoveredHint, setHoveredHint] = createSignal<"login" | "auth" | null>(
    null,
  );
  const [suggestionIndex, setSuggestionIndex] = createSignal(0);
  const [suggestionsDismissed, setSuggestionsDismissed] = createSignal(false);
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  const [updateModalOpen, setUpdateModalOpen] = createSignal(false);
  const [updateView, setUpdateView] = createSignal<UpdateModalView>({
    phase: "checking",
  });

  const suggestions = createMemo(() => {
    if (suggestionsDismissed() || settingsOpen()) return null;
    return suggestCommands(inputValue(), HOME_COMMANDS);
  });

  let disposed = false;
  let updateRequestId = 0;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  const clearFeedbackTimer = () => {
    if (feedbackTimer !== undefined) {
      clearTimeout(feedbackTimer);
      feedbackTimer = undefined;
    }
  };
  onCleanup(() => {
    disposed = true;
    clearFeedbackTimer();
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

  const clearFeedback = () => {
    setFeedback(null);
    props.onClearLoginError?.();
  };


  const closeUpdateModal = () => {
    setUpdateModalOpen(false);
  };

  const startUpdateCheck = async (): Promise<void> => {
    const requestId = ++updateRequestId;
    setUpdateView({ phase: "checking" });
    setUpdateModalOpen(true);
    const runCheck = props.onCheckUpdate;
    if (!runCheck) {
      setUpdateView({
        phase: "error",
        feedback: { key: "home.update.notSupported", tone: "error" },
      });
      return;
    }
    try {
      const result = await runCheck();
      if (disposed || requestId !== updateRequestId) return;
      if (result.status === "available") {
        setUpdateView({ phase: "available", version: result.version });
      } else if (result.status === "up-to-date") {
        setUpdateView({ phase: "up-to-date" });
      } else {
        setUpdateView({ phase: "error", feedback: result.feedback });
      }
    } catch {
      if (disposed || requestId !== updateRequestId) return;
      setUpdateView({
        phase: "error",
        feedback: { key: "home.update.checkFailed", tone: "error" },
      });
    }
  };

  const startUpdateInstall = async (version: string): Promise<void> => {
    const requestId = ++updateRequestId;
    setUpdateView({ phase: "installing", version });
    const runInstall = props.onInstallUpdate;
    if (!runInstall) {
      setUpdateView({
        phase: "error",
        feedback: { key: "home.update.notSupported", tone: "error" },
      });
      return;
    }
    try {
      const result = await runInstall();
      if (disposed || requestId !== updateRequestId) return;
      if (result.status === "installed") {
        setUpdateView({ phase: "installed", version: result.version });
      } else {
        setUpdateView({ phase: "error", feedback: result.feedback });
      }
    } catch {
      if (disposed || requestId !== updateRequestId) return;
      setUpdateView({
        phase: "error",
        feedback: { key: "home.update.installFailed", tone: "error" },
      });
    }
  };

  const openUpdateModal = () => {
    const current = props.update;
    if (current?.phase === "installed") {
      setUpdateView({ phase: "installed", version: current.version });
      setUpdateModalOpen(true);
      return;
    }
    if (current?.phase === "installing") {
      setUpdateView({ phase: "installing", version: current.version });
      setUpdateModalOpen(true);
      return;
    }
    if (current?.phase === "available") {
      setUpdateView({ phase: "available", version: current.version });
      setUpdateModalOpen(true);
      return;
    }
    void startUpdateCheck();
  };

  const changeLocale = (code: LocaleCode): LocaleCode =>
    props.onLocaleChange ? props.onLocaleChange(code) : setLocale(code);

  const settingsController = createSettingsController(props);
  const openSettings = () => {
    clearFeedback();
    setSuggestionsDismissed(true);
    settingsController.open();
    setSettingsOpen(true);
  };
  const closeSettings = () => {
    settingsController.close();
    setSettingsOpen(false);
  };

  const targetLabel = () => tKey(DEFAULT_TARGETS[props.target].labelKey);

  createEffect(() => {
    const error = props.error;
    if (!error) return;
    clearFeedbackTimer();
    setFeedbackValue({ key: error.key, params: error.params, tone: "error" });
  });

  const boxWidth = () => Math.max(12, Math.min(84, dims().width - 4));
  const helperWidth = () =>
    Bun.stringWidth(
      `${t("home.command.login")} ${t("home.tagline")} ${t("home.command.auth")} ${t("home.tagline.credentials")}`,
    );
  const showLogo = () => dims().width >= 40 && dims().height >= 16;
  const showHelper = () => showLogo() && helperWidth() <= boxWidth();
  const inputFocused = () =>
    !props.credentialsOpen &&
    !props.submitting &&
    !updateModalOpen() &&
    !settingsOpen();
  const blink = useBlinkingCursor(inputFocused);
  const hasCredentials = () =>
    props.credentialsUser.trim().length > 0 &&
    props.credentialsPassword.length > 0;

  const hintText = () => {
    if (props.submitting) return t("login.submitting");
    const current = feedbackValue();
    return current ? tKey(current.key, current.params) : "";
  };

  const sessionNotice = () => {
    const list = props.existingSessions ?? [];
    if (list.length === 0) return null;
    const sessions = list
      .map((entry) => `${entry.username}@${entry.target}`)
      .join(", ");
    return list.length === 1
      ? { text: t("home.sessions.one", { sessions }), color: theme.status.info }
      : {
          text: t("home.sessions.many", {
            count: list.length,
            sessions,
          }),
          color: theme.status.info,
        };
  };

  const updateNotice = () => {
    if (updateModalOpen()) return null;
    const current = props.update;
    if (!current) return null;
    const key: TranslationKey =
      current.phase === "installing"
        ? "home.update.installing"
        : current.phase === "installed"
          ? "home.update.installed"
          : "home.update.available";
    const color =
      current.phase === "installing"
        ? theme.status.info
        : current.phase === "installed"
          ? theme.status.success
          : theme.status.warning;
    return {
      text: tKey(key, { version: current.version }),
      color,
    };
  };

  const hintColor = () => {
    if (props.submitting) return theme.status.info;
    const current = feedbackValue();
    if (!current) return theme.text.faint;
    if (current.tone === "success") return theme.status.success;
    if (current.tone === "error") return theme.status.error;
    return theme.status.info;
  };

  const footerCredit = () => t("app.footer", { version: packageJson.version });

  const footerHints = () => [
    { id: "run", key: t("home.key.run"), desc: t("home.key.run.desc") },
    { id: "quit", key: t("home.key.quit"), desc: t("home.key.quit.desc") },
  ];

  const visibleFooterHints = () => {
    const hints = footerHints();
    const width = dims().width;
    const appWidth =
      width >= 56 ? Bun.stringWidth(footerCredit()) + 2 : 0;
    const budget = Math.max(0, width - 2 - appWidth);
    const widths = new Map(
      hints.map((hint) => [
        hint.id,
        Bun.stringWidth(hint.key) + 1 + Bun.stringWidth(hint.desc),
      ]),
    );
    const picked = new Set<string>();
    let used = 0;
    for (const id of ["quit", "run"]) {
      const hintWidth = widths.get(id) ?? 0;
      const needed = used + (picked.size > 0 ? 2 : 0) + hintWidth;
      if (needed > budget) continue;
      picked.add(id);
      used = needed;
    }
    return hints.filter((hint) => picked.has(hint.id));
  };


  const handleInput = (value: string) => {
    // ein programmatisch gesetzter input-wert (z. b. nach tab) loest ebenfalls input
    // aus und darf das popup nicht wieder oeffnen.
    const programmatic = value === inputValue();
    setInputValue(value);
    blink.reset();
    if (programmatic) return;
    setSuggestionIndex(0);
    setSuggestionsDismissed(false);
    if (feedbackValue() !== null) setFeedback(null);
    if (props.error) props.onClearLoginError?.();
  };

  const acceptSuggestion = (command: SlashCommand, execute: boolean) => {
    setSuggestionIndex(0);
    setSuggestionsDismissed(true);
    if (execute && !command.args) {
      handleSubmit(`/${command.name}`);
      return;
    }
    setInputValue(`/${command.name}${command.args ? " " : ""}`);
  };

  const handleSubmit = (rawValue: string) => {
    const text = rawValue.trim();
    setInputValue("");
    if (text.length === 0) return;

    if (!isCommandInput(text)) {
      setFeedback({ key: "home.notSignedIn", tone: "error" });
      return;
    }

    const parsed = parseCommand(text);
    if (!parsed) return;

    switch (parsed.name) {
      case "auth":
        clearFeedback();
        props.onOpenCredentials();
        return;
      case "update":
        clearFeedback();
        if (!updateModalOpen()) openUpdateModal();
        return;
      case "settings":
        if (!settingsOpen()) openSettings();
        return;
      case "login":
        if (props.submitting) return;
        if (!hasCredentials()) {
          setFeedback({ key: "home.credentialsRequired", tone: "error" });
          return;
        }
        setFeedback(null);
        props.onLogin();
        return;
      case "quit":
      case "exit":
        setFeedback(null);
        props.onQuit();
        return;
      case "theme":
        setFeedback(applyThemeCommand(parsed.args[0], props.onThemePreference));
        return;
      case "lang":
        setFeedback(applyLangCommand(parsed.args[0], changeLocale));
        return;
      case "help":
        setFeedback({ key: "home.help", tone: "info" });
        return;
      default: {
        const known = SLASH_COMMANDS.some(
          (command) => command.name === parsed.name,
        );
        if (known) {
          setFeedback({
            key: "home.loginRequired",
            params: { command: parsed.name },
            tone: "error",
          });
        } else {
          setFeedback({
            key: "command.unknown",
            params: { name: parsed.name },
            tone: "error",
          });
        }
        return;
      }
    }
  };


  const handleLoginHintMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    if (
      props.credentialsOpen ||
      updateModalOpen() ||
      settingsOpen() ||
      props.submitting
    )
      return;
    if (!hasCredentials()) {
      setFeedback({ key: "home.credentialsRequired", tone: "error" });
      return;
    }
    setFeedback(null);
    props.onLogin();
  };

  const handleAuthHintMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    if (props.credentialsOpen || updateModalOpen() || settingsOpen()) return;
    clearFeedback();
    props.onOpenCredentials();
  };


  useKeyboard((key) => {
    if (props.credentialsOpen || updateModalOpen()) return;
    if (key.ctrl && key.name === "c") {
      key.preventDefault();
      props.onQuit();
      return;
    }
    if (settingsOpen()) {
      settingsController.handleKey(key, closeSettings);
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
      if (isEnterKey(key) || key.name === "tab") {
        key.preventDefault();
        const enter = isEnterKey(key);
        const command =
          list[Math.max(0, Math.min(suggestionIndex(), list.length - 1))];
        if (!command) {
          setSuggestionsDismissed(true);
          if (enter) handleSubmit(inputValue());
          return;
        }
        if (
          enter &&
          command.name.toLowerCase() === currentSuggestions.query.toLowerCase()
        ) {
          handleSubmit(inputValue());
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

    if (key.name === "escape") {
      key.preventDefault();
      if (props.submitting) {
        props.onCancelLogin();
        setFeedback({ key: "home.loginCancelled", tone: "info" });
        return;
      }
      if (inputValue().length > 0) setInputValue("");
      if (feedbackValue() !== null || props.error) clearFeedback();
    }
  });

  const handleSaveCredentials = (credentials: Credentials) => {
    props.onSaveCredentials(credentials);
    setFeedback({
      key: credentials.remember
        ? "home.credentialsSavedLocally"
        : "home.credentialsSaved",
      tone: "success",
    });
  };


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
          flexDirection="column"
          flexGrow={1}
          minHeight={0}
          width="100%"
          alignItems="center"
          justifyContent="center"
          paddingLeft={1}
          paddingRight={1}
        >
          <box flexDirection="column" alignItems="center" width={boxWidth()}>
            <Show when={showLogo()}>
              <box flexDirection="column" alignItems="center" width="100%">
                <Wordmark />
                <Show when={showHelper()}>
                  <box flexDirection="row" marginTop={1}>
                    <text
                      wrapMode="none"
                      selectable={false}
                      onMouseOver={() => setHoveredHint("login")}
                      onMouseOut={() =>
                        setHoveredHint((current) =>
                          current === "login" ? null : current,
                        )
                      }
                      onMouseDown={handleLoginHintMouseDown}
                    >
                      <b>
                        <span
                          style={{
                            fg:
                              hoveredHint() === "login"
                                ? theme.accent[200]
                                : theme.accent[300],
                          }}
                        >
                          {t("home.command.login")}
                        </span>
                      </b>
                    </text>
                    <text
                      wrapMode="none"
                      fg={theme.text.muted}
                      selectable={false}
                    >
                      {` ${t("home.tagline")} `}
                    </text>
                    <text
                      wrapMode="none"
                      selectable={false}
                      onMouseOver={() => setHoveredHint("auth")}
                      onMouseOut={() =>
                        setHoveredHint((current) =>
                          current === "auth" ? null : current,
                        )
                      }
                      onMouseDown={handleAuthHintMouseDown}
                    >
                      <b>
                        <span
                          style={{
                            fg:
                              hoveredHint() === "auth"
                                ? theme.accent[200]
                                : theme.accent[300],
                          }}
                        >
                          {t("home.command.auth")}
                        </span>
                      </b>
                    </text>
                    <text
                      wrapMode="none"
                      fg={theme.text.muted}
                      selectable={false}
                    >
                      {` ${t("home.tagline.credentials")}`}
                    </text>
                  </box>
                </Show>
              </box>
            </Show>

            <box position="relative" width="100%" marginTop={1}>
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
              >
                <box width={1} flexShrink={0} backgroundColor={theme.accent[300]} />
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
                      flexGrow={1}
                      minWidth={0}
                      value={inputValue()}
                      focused={inputFocused()}
                      onInput={handleInput}
                      onSubmit={handleSubmit}
                      placeholder={t("home.placeholder")}
                      placeholderColor={theme.text.faint}
                      backgroundColor={theme.background.raised}
                      focusedBackgroundColor={theme.background.raised}
                      textColor={theme.text.base}
                      focusedTextColor={theme.text.base}
                      cursorColor={theme.accent[300]}
                      showCursor={false}
                    />
                  </box>
                  <box
                    flexDirection="row"
                    width="100%"
                    height={1}
                    alignItems="center"
                    marginTop={1}
                  >
                    <text wrapMode="none" truncate width="100%" selectable={false}>
                      <b>
                        <span style={{ fg: theme.accent[300] }}>
                          {t("home.meta.mode")}
                        </span>
                      </b>
                      <span style={{ fg: theme.text.faint }}>{" · "}</span>
                      <span style={{ fg: theme.text.muted }}>
                        {targetLabel()}
                      </span>
                      <span style={{ fg: theme.text.faint }}>{" · "}</span>
                      <span style={{ fg: theme.status.warning }}>
                        {t("home.meta.offline")}
                      </span>
                    </text>
                  </box>
                </box>
              </box>
            </box>

            <box
              flexDirection="column"
              width="100%"
              marginTop={1}
              alignItems="center"
            >
              <text
                wrapMode="none"
                truncate
                width="100%"
                height={1}
                textAlign="center"
                paddingLeft={3}
                paddingRight={3}
                fg={updateNotice()?.color ?? theme.text.faint}
                selectable={false}
              >
                {updateNotice()?.text ?? ""}
              </text>
              <text
                wrapMode="none"
                truncate
                width="100%"
                height={1}
                textAlign="center"
                paddingLeft={3}
                paddingRight={3}
                fg={sessionNotice()?.color ?? theme.text.faint}
                selectable={false}
              >
                {sessionNotice()?.text ?? ""}
              </text>
              <text
                wrapMode="none"
                truncate
                width="100%"
                height={1}
                textAlign="center"
                paddingLeft={3}
                paddingRight={3}
                fg={hintColor()}
                selectable={false}
              >
                {hintText()}
              </text>
            </box>
          </box>
        </box>

        <box
          flexDirection="row"
          width="100%"
          height={1}
          flexShrink={0}
          paddingLeft={1}
          paddingRight={1}
          alignItems="center"
          gap={2}
        >
          <box flexGrow={1} minWidth={0}>
            <Show when={dims().width >= 56}>
              <text wrapMode="none" truncate fg={theme.text.faint}>
                {footerCredit()}
              </text>
            </Show>
          </box>
          <box
            flexDirection="row"
            flexShrink={0}
            gap={2}
            alignItems="center"
          >
            <For each={visibleFooterHints()}>
              {(hint) => (
                <text wrapMode="none" selectable={false}>
                  <b>
                    <span style={{ fg: theme.text.base }}>{hint.key}</span>
                  </b>
                  <span style={{ fg: theme.text.muted }}> {hint.desc}</span>
                </text>
              )}
            </For>
          </box>
        </box>

        <Show when={settingsOpen()}>
          <SettingsControllerOverlay
            controller={settingsController}
            onClose={closeSettings}
          />
        </Show>

        <Show when={props.credentialsOpen}>
          <CredentialsScreen
            initialTarget={props.target}
            initialUser={props.credentialsUser}
            initialPassword={props.credentialsPassword}
            initialRemember={props.credentialsRemember}
            onSave={handleSaveCredentials}
            onCancel={props.onCancelCredentials}
            onQuit={props.onQuit}
          />
        </Show>

        <Show when={updateModalOpen()}>
          <UpdateModal
            view={updateView()}
            onInstall={(version) => {
              void startUpdateInstall(version);
            }}
            onClose={closeUpdateModal}
            onQuit={props.onQuit}
          />
        </Show>
      </OverlayHost>
    </box>
  );
}
