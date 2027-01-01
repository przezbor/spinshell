
import {
  For,
  Show,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  useContext,
  type JSX,
} from "solid-js";
import { Portal, useTerminalDimensions } from "@opentui/solid";
import type {
  BoxRenderable,
  MouseEvent as OpenTUIMouseEvent,
  ScrollBoxRenderable,
} from "@opentui/core";
import {
  formatNumber,
  getLocale,
  localeDisplayName,
  t,
  tKey,
  tPlural,
  type TranslationKey,
} from "../i18n";
import type {
  Channel,
  ChannelsErrorCode,
} from "../spinchat/channels";
import type {
  ChatClientContract,
  ChatState,
  ConnectionInfo,
} from "../spinchat/chat/client";
import { isOperator, isPermanentOperator } from "../spinchat/chat/protocol";
import {
  COLOR_SETTINGS,
  effectiveColor,
  normalizeHexColor,
  useTheme,
  type ColorOverrides,
  type ColorSettingId,
  type ThemePreference,
} from "../theme";
import {
  COMMAND_GROUP_KEYS,
  SLASH_COMMANDS,
  filterCommands,
  type CommandGroup,
} from "./commands";
import { connectionReasonMessage, themePreferenceKey } from "./connection";
import { useBlinkingCursor } from "./cursor";
import {
  ModalOwnerContext,
  OverlayOcclusionContext,
  createOverlayOcclusionRegistry,
} from "./overlayOcclusion";
import {
  SETTINGS_COLOR_ROW_COUNT,
  SETTINGS_PRIVACY_ROWS,
  SETTINGS_RESET_ALL_ROW,
  SETTINGS_TABS,
  SETTINGS_TRANSPARENCY_ROW,
  TEXT_FORMAT_AREAS,
  autoUpdateCheckKey,
  colorSettingDescKey,
  colorSettingLabelKey,
  cycleTransparency,
  highlightMentionsKey,
  imageProtocolKey,
  privacyRowDescKey,
  privacyRowLabelKey,
  rejoinOnIdleKey,
  showAwayBackMessagesKey,
  showTimestampsKey,
  sidebarPositionKey,
  sidebarPreferenceKey,
  terminalBackgroundKey,
  textFormatAreaDescKey,
  textFormatAreaLabelKey,
  textFormatKey,
  transparencyKey,
  type ChatBufferLimit,
  type ImageProtocolPreference,
  type PrivacyRowId,
  type PrivacySettings,
  type SettingsTab,
  type SidebarPosition,
  type SidebarPreference,
  type TextFormatArea,
  type TextFormatting,
} from "./settings";
import type { MessageRef, ScrollRegister } from "./types";
import type { ClientMenuEntry } from "./clientMenu";
import type { UserMenuEntry } from "./userMenu";
import {
  TEMPLATE_DEFINITIONS,
  TEMPLATE_GROUPS,
  previewTemplate,
  resolveNicknameTemplate,
  resolveTemplate,
  templateVariables,
  type TemplateId,
  type TemplateOverrides,
} from "./templates";

const LEFT_BUTTON = 0;

// portal haengt seinen wrapper als letztes normales kind an renderer.root und landet bei
// vollbild-apps unterhalb des sichtbaren bereichs; deshalb mounten overlays in eine eigene
// absolut positionierte vollbild-ebene ueber der app.

const OverlayMountContext = createContext<OverlayHostContext>();

interface OverlayHostContext {
  mount: () => BoxRenderable | null;
  registerOverlay(): () => void;
}

export interface OverlayHostProps {
  children: JSX.Element;
}

export function OverlayHost(props: OverlayHostProps): JSX.Element {
  const [mount, setMount] = createSignal<BoxRenderable | null>(null);
  const [overlayCount, setOverlayCount] = createSignal(0);
  const occlusion = createOverlayOcclusionRegistry();
  const registerOverlay = () => {
    setOverlayCount((count) => count + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      setOverlayCount((count) => Math.max(0, count - 1));
    };
  };
  const active = () => overlayCount() > 0;
  const context: OverlayHostContext = { mount, registerOverlay };
  return (
    <OverlayOcclusionContext.Provider value={occlusion}>
      <OverlayMountContext.Provider value={context}>
        {props.children}
        <box
          ref={(el) => setMount(el ?? null)}
          position="absolute"
          left={0}
          top={0}
          width={active() ? "100%" : 0}
          height={active() ? "100%" : 0}
          zIndex={100}
          flexDirection="column"
        />
      </OverlayMountContext.Provider>
    </OverlayOcclusionContext.Provider>
  );
}

interface ModalFrameProps {
  cardWidth: number;
  cardHeight?: number;
  paddingY?: number;
  paddingX?: number;
  title: JSX.Element;
  onClose(): void;
  children: JSX.Element;
}

function ModalEscButton(props: { onClose(): void }): JSX.Element {
  const theme = useTheme();
  const [hovered, setHovered] = createSignal(false);
  const handleMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onClose();
  };
  return (
    <box
      flexShrink={0}
      paddingLeft={1}
      paddingRight={1}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={handleMouseDown}
    >
      <text
        wrapMode="none"
        fg={hovered() ? theme.text.base : theme.text.muted}
        selectable={false}
      >
        {t("common.esc")}
      </text>
    </box>
  );
}

export function ModalFrame(props: ModalFrameProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const host = useContext(OverlayMountContext);
  if (!host) {
    throw new Error("ModalFrame must be used within an OverlayHost");
  }
  const occlusion = useContext(OverlayOcclusionContext);
  const owner = Symbol("modal");
  const mount = host.mount;
  let cardRef: BoxRenderable | null = null;
  onMount(() => {
    onCleanup(host.registerOverlay());
    if (occlusion) {
      onCleanup(
        occlusion.register(owner, () => {
          if (!cardRef || cardRef.isDestroyed) return null;
          const { x, y, width, height } = cardRef;
          if (
            ![x, y, width, height].every((value) => Number.isFinite(value)) ||
            width <= 0 ||
            height <= 0
          ) {
            return null;
          }
          return { x, y, width, height };
        }),
      );
    }
  });

  return (
    <Show when={mount()}>
      {(layer) => (
        <Portal mount={layer()}>
          <box
            position="absolute"
            left={0}
            top={0}
            width={dims().width}
            height={dims().height}
            zIndex={100}
            flexDirection="column"
            alignItems="center"
            justifyContent="center"
          >
            <box
              ref={(element) => {
                cardRef = element ?? null;
              }}
              width={props.cardWidth}
              height={props.cardHeight}
              flexDirection="column"
              backgroundColor={theme.background.raised}
              border
              borderStyle="rounded"
              borderColor={theme.border.base}
              paddingLeft={props.paddingX ?? 2}
              paddingRight={props.paddingX ?? 2}
              paddingTop={props.paddingY ?? 1}
              paddingBottom={props.paddingY ?? 1}
            >
              <ModalOwnerContext.Provider value={owner}>
                <box
                  flexDirection="row"
                  width="100%"
                  alignItems="center"
                  justifyContent="space-between"
                  gap={2}
                  flexShrink={0}
                >
                  <box flexGrow={1} minWidth={0}>
                    {props.title}
                  </box>
                  <ModalEscButton onClose={props.onClose} />
                </box>
                {props.children}
              </ModalOwnerContext.Provider>
            </box>
          </box>
        </Portal>
      )}
    </Show>
  );
}

function scrollbarOptions(theme: ReturnType<typeof useTheme>) {
  return {
    trackOptions: {
      backgroundColor: theme.scrollbar.track,
      foregroundColor: theme.scrollbar.thumb,
    },
  };
}

export interface CloseHintProps {
  text: string;
  onClose(): void;
  marginTop?: number;
  width?: number | "100%";
  height?: number;
  wrapMode?: "word" | "none";
  truncate?: boolean;
  flexShrink?: number;
}

export function CloseHint(props: CloseHintProps): JSX.Element {
  const theme = useTheme();
  const [hovered, setHovered] = createSignal(false);
  const handleMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onClose();
  };
  return (
    <box
      width={props.width ?? "100%"}
      flexShrink={props.flexShrink ?? 0}
      marginTop={props.marginTop}
      onMouseOver={() => setHovered(true)}
      onMouseOut={() => setHovered(false)}
      onMouseDown={handleMouseDown}
    >
      <text
        fg={hovered() ? theme.text.base : theme.text.faint}
        wrapMode={props.wrapMode ?? "word"}
        width={props.width ?? "100%"}
        height={props.height}
        truncate={props.truncate}
        selectable={false}
      >
        {props.text}
      </text>
    </box>
  );
}


export interface SessionOverlayProps {
  client: ChatClientContract;
  onOpenUrl(url: string): void;
  onClose(): void;
}

export function SessionOverlay(props: SessionOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const details = createMemo(() => props.client.getSessionDetails());
  const cardWidth = () => Math.min(76, Math.max(32, dims().width - 6));
  const [urlHovered, setUrlHovered] = createSignal(false);

  const handleUrlMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onOpenUrl(details().url);
  };

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]}>
          <b>{t("session.title")}</b>
        </text>
      }
    >
      <text fg={theme.status.warning} wrapMode="word">
        {t("session.warning")}
      </text>

      <box flexDirection="column" width="100%" marginTop={1}>
        <text fg={theme.text.muted}>
          <b>{t("session.sessionId")}</b>
        </text>
        <box
          width="100%"
          backgroundColor={theme.background.input}
          paddingLeft={1}
          paddingRight={1}
        >
          <text fg={theme.text.base} wrapMode="char">
            {details().session}
          </text>
        </box>
      </box>

      <box flexDirection="column" width="100%" marginTop={1}>
        <text fg={theme.text.muted}>
          <b>{t("session.secret")}</b>
        </text>
        <box
          width="100%"
          backgroundColor={theme.background.input}
          paddingLeft={1}
          paddingRight={1}
        >
          <text fg={theme.text.base} wrapMode="char">
            {details().secret}
          </text>
        </box>
      </box>

      <box flexDirection="column" width="100%" marginTop={1}>
        <text fg={theme.text.muted}>
          <b>{t("session.loginUrl")}</b>
        </text>
        <box
          width="100%"
          backgroundColor={
            urlHovered()
              ? theme.background.hovered
              : theme.background.input
          }
          paddingLeft={1}
          paddingRight={1}
          onMouseOver={() => setUrlHovered(true)}
          onMouseOut={() => setUrlHovered(false)}
          onMouseDown={handleUrlMouseDown}
        >
          <text
            fg={urlHovered() ? theme.accent[300] : theme.status.info}
            wrapMode="char"
            selectable={false}
          >
            <a href={details().url}>
              <u>{details().url}</u>
            </a>
          </text>
        </box>
      </box>

      <Show when={dims().height >= 22}>
        <text fg={theme.text.faint} wrapMode="word" marginTop={1}>
          {t("session.browserHint")}
        </text>
      </Show>
    </ModalFrame>
  );
}


export interface SpotifyLoginOverlayProps {
  url: string;
  onOpenUrl(url: string): void;
  onClose(): void;
}

export function SpotifyLoginOverlay(
  props: SpotifyLoginOverlayProps,
): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(76, Math.max(32, dims().width - 6));
  const [urlHovered, setUrlHovered] = createSignal(false);

  const handleUrlMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onOpenUrl(props.url);
  };

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]}>
          <b>{t("spotify.login.title")}</b>
        </text>
      }
    >
      <text fg={theme.text.base} wrapMode="word">
        {t("spotify.login.info")}
      </text>

      <box flexDirection="column" width="100%" marginTop={1}>
        <text fg={theme.text.muted}>
          <b>{t("spotify.login.url")}</b>
        </text>
        <box
          width="100%"
          backgroundColor={
            urlHovered()
              ? theme.background.hovered
              : theme.background.input
          }
          paddingLeft={1}
          paddingRight={1}
          onMouseOver={() => setUrlHovered(true)}
          onMouseOut={() => setUrlHovered(false)}
          onMouseDown={handleUrlMouseDown}
        >
          <text
            fg={urlHovered() ? theme.accent[300] : theme.status.info}
            wrapMode="char"
            selectable={false}
          >
            <a href={props.url}>
              <u>{props.url}</u>
            </a>
          </text>
        </box>
      </box>

      <Show when={dims().height >= 22}>
        <text fg={theme.text.faint} wrapMode="word" marginTop={1}>
          {t("spotify.login.browserHint")}
        </text>
      </Show>
    </ModalFrame>
  );
}


export interface QuitConfirmOverlayProps {
  selected: "yes" | "no";
  onSelect(choice: "yes" | "no"): void;
  onConfirm(): void;
  onCancel(): void;
}

const QUIT_CONFIRM_BUTTONS = [
  { choice: "yes", labelKey: "common.yes" },
  { choice: "no", labelKey: "common.no" },
] as const;

export function QuitConfirmOverlay(
  props: QuitConfirmOverlayProps,
): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(56, Math.max(32, dims().width - 6));

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onCancel}
      title={
        <text fg={theme.accent[300]} wrapMode="word" width="100%">
          <b>{t("quit.confirm.title")}</b>
        </text>
      }
    >
      <text fg={theme.text.muted} wrapMode="word" width="100%" marginTop={1}>
        {t("quit.confirm.body")}
      </text>
      <box
        flexDirection="row"
        width="100%"
        justifyContent="flex-end"
        gap={1}
        marginTop={1}
        flexShrink={0}
      >
        <For each={QUIT_CONFIRM_BUTTONS}>
          {(button) => {
            const active = () => props.selected === button.choice;
            return (
              <box
                paddingLeft={1}
                paddingRight={1}
                backgroundColor={
                  active() ? theme.primary.base : undefined
                }
                onMouseOver={() => props.onSelect(button.choice)}
                onMouseDown={(event) => {
                  if (event.button !== LEFT_BUTTON) return;
                  event.preventDefault();
                  event.stopPropagation();
                  props.onSelect(button.choice);
                  if (button.choice === "yes") props.onConfirm();
                  else props.onCancel();
                }}
              >
                <text
                  wrapMode="none"
                  fg={active() ? theme.primary.text : theme.text.muted}
                  selectable={false}
                >
                  {t(button.labelKey)}
                </text>
              </box>
            );
          }}
        </For>
      </box>
    </ModalFrame>
  );
}


const COMMAND_GROUPS: readonly CommandGroup[] = [
  "chat",
  "rooms",
  "dialogs",
  "moderation",
  "app",
];

const SHORTCUTS: readonly { key: TranslationKey; desc: TranslationKey }[] = [
  { key: "help.key.tab", desc: "help.key.tab.desc" },
  { key: "help.key.views", desc: "help.key.views.desc" },
  { key: "help.key.palette", desc: "help.key.palette.desc" },
  { key: "help.key.sidebar", desc: "help.key.sidebar.desc" },
  { key: "help.key.close", desc: "help.key.close.desc" },
  { key: "help.key.detach", desc: "help.key.detach.desc" },
  { key: "help.key.escape", desc: "help.key.escape.desc" },
  { key: "help.key.scroll", desc: "help.key.scroll.desc" },
  { key: "help.key.quit", desc: "help.key.quit.desc" },
];

export interface HelpOverlayProps {
  registerScroll?: ScrollRegister;
  showDetach?: boolean;
  onClose(): void;
}

export function HelpOverlay(props: HelpOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(86, Math.max(32, dims().width - 6));
  const cardHeight = () => Math.max(10, dims().height - 4);

  const groups = createMemo(() =>
    COMMAND_GROUPS.map((group) => ({
      group,
      labelKey: COMMAND_GROUP_KEYS[group],
      commands: SLASH_COMMANDS.filter((command) => command.group === group),
    })),
  );
  const shortcuts = () =>
    props.showDetach === false
      ? SHORTCUTS.filter((shortcut) => shortcut.key !== "help.key.detach")
      : SHORTCUTS;

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      cardHeight={cardHeight()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]} flexShrink={0}>
          <b>{t("help.title")}</b>
        </text>
      }
    >
      <scrollbox
        ref={(el) => props.registerScroll?.(el ?? null)}
        flexGrow={1}
        flexShrink={1}
        minHeight={0}
        width="100%"
        verticalScrollbarOptions={scrollbarOptions(theme)}
      >
        <box
          flexDirection="column"
          width="100%"
          paddingRight={1}
          paddingBottom={1}
        >
          <text fg={theme.text.muted}>
            <b>{t("help.commands")}</b>
          </text>
          <For each={groups()}>
            {(group) => (
              <box flexDirection="column" width="100%" marginTop={1}>
                <text fg={theme.interactive[300]}>
                  <b>{t(group.labelKey)}</b>
                </text>
                <For each={group.commands}>
                  {(command) => (
                    <text wrapMode="word" width="100%">
                      <span style={{ fg: theme.text.faint }}>{"  "}</span>
                      <span style={{ fg: theme.accent[300] }}>
                        /{command.name}
                      </span>
                      <Show when={command.args}>
                        <span style={{ fg: theme.text.faint }}>
                          {" "}
                          {command.args}
                        </span>
                      </Show>
                      <span style={{ fg: theme.text.muted }}>
                        {" — "}
                        {tKey(command.descKey)}
                      </span>
                    </text>
                  )}
                </For>
              </box>
            )}
          </For>

          <box flexDirection="column" width="100%" marginTop={1}>
            <text fg={theme.text.muted}>
              <b>{t("help.keys")}</b>
            </text>
            <For each={shortcuts()}>
              {(shortcut) => (
                <box flexDirection="row" width="100%" gap={2}>
                  <box width={26} flexShrink={0}>
                    <text wrapMode="none" fg={theme.accent[300]}>
                      {t(shortcut.key)}
                    </text>
                  </box>
                  <box flexGrow={1} minWidth={0}>
                    <text wrapMode="word" fg={theme.text.muted}>
                      {t(shortcut.desc)}
                    </text>
                  </box>
                </box>
              )}
            </For>
          </box>
        </box>
      </scrollbox>
      <CloseHint
        text={t("help.hint")}
        onClose={props.onClose}
        marginTop={1}
      />
    </ModalFrame>
  );
}


const COLOR_GROUPS: readonly {
  group: "chat" | "interface";
  labelKey: TranslationKey;
}[] = [
  { group: "chat", labelKey: "settings.colors.group.chat" },
  { group: "interface", labelKey: "settings.colors.group.interface" },
];

const GROUPED_COLORS = COLOR_GROUPS.map(({ group, labelKey }) => ({
  group,
  labelKey,
  entries: COLOR_SETTINGS.map((definition, index) => ({
    definition,
    index,
  })).filter(({ definition }) => definition.group === group),
}));

interface SettingsTabButtonProps {
  label: string;
  active: boolean;
  hovered: boolean;
  onHover(hovered: boolean): void;
  onActivate(): void;
}

function SettingsTabButton(props: SettingsTabButtonProps): JSX.Element {
  const theme = useTheme();
  const handleMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onHover(true);
    props.onActivate();
  };
  return (
    <box
      height={1}
      flexShrink={0}
      paddingLeft={1}
      paddingRight={1}
      justifyContent="center"
      alignItems="center"
      backgroundColor={
        props.active
          ? theme.background.selected
          : props.hovered
            ? theme.background.hovered
            : theme.background.raised
      }
      onMouseOver={() => props.onHover(true)}
      onMouseOut={() => props.onHover(false)}
      onMouseDown={handleMouseDown}
    >
      <Show
        when={props.active}
        fallback={
          <text
            wrapMode="none"
            selectable={false}
            fg={props.hovered ? theme.text.base : theme.text.muted}
          >
            {props.label}
          </text>
        }
      >
        <text wrapMode="none" selectable={false} fg={theme.text.base}>
          <b>{props.label}</b>
        </text>
      </Show>
    </box>
  );
}

export interface SettingsOverlayProps {
  onClose(): void;
  tab: SettingsTab;
  onTabChange(tab: SettingsTab): void;
  selectedIndex: number;
  themePreference: ThemePreference;
  sidebarPreference: SidebarPreference;
  sidebarPosition: SidebarPosition;
  rejoinOnIdle: boolean;
  highlightMentions: boolean;
  autoUpdateCheck: boolean;
  chatBufferLimit: ChatBufferLimit;
  terminalBackground: boolean;
  imageProtocol: ImageProtocolPreference;
  showTimestamps: boolean;
  showAwayBackMessages: boolean;
  textFormatting: TextFormatting;
  formatIndex: number;
  privacySettings: PrivacySettings;
  privacyIndex: number;
  editingPrivacyId: PrivacyRowId | null;
  privacyInput: string;
  privacyInputError: boolean;
  colorOverrides: ColorOverrides;
  colorIndex: number;
  editingColorId: ColorSettingId | null;
  colorInput: string;
  colorInputError: boolean;
  transparentBackground: boolean;
  templateOverrides: TemplateOverrides;
  templateIndex: number;
  editingTemplateId: TemplateId | null;
  templateInput: string;
  onTransparentBackground(enabled: boolean): void;
  onSelect(index: number): void;
  onChange(index: number, direction: 1 | -1): void;
  onFormatSelect(index: number): void;
  onTextFormatChange(area: TextFormatArea, direction: 1 | -1): void;
  onColorSelect(index: number): void;
  onColorChange(id: ColorSettingId, direction: 1 | -1): void;
  onColorReset(id: ColorSettingId): void;
  onColorResetAll(): void;
  onPrivacySelect(index: number): void;
  onPrivacyChange(index: number, direction: 1 | -1): void;
  onPrivacyActivate(index: number): void;
  onBeginPrivacyEdit(row: PrivacyRowId): void;
  onPrivacyInput(value: string): void;
  onCommitPrivacyEdit(): void;
  onCancelPrivacyEdit(): void;
  onBeginColorEdit(id: ColorSettingId): void;
  onColorInput(value: string): void;
  onCommitColorEdit(): void;
  onCancelColorEdit(): void;
  onTemplateSelect(index: number): void;
  onBeginTemplateEdit(id: TemplateId): void;
  onTemplateInput(value: string): void;
  onCommitTemplateEdit(): void;
  onCancelTemplateEdit(): void;
  onTemplateReset(id: TemplateId): void;
}

export function SettingsOverlay(props: SettingsOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const blink = useBlinkingCursor(
    () =>
      props.editingPrivacyId !== null ||
      props.editingColorId !== null ||
      props.editingTemplateId !== null,
  );
  const cardWidth = () => Math.min(72, Math.max(36, dims().width - 6));
  const settingsCardHeight = () =>
    props.tab === "templates"
      ? Math.min(30, Math.max(18, dims().height - 4))
      : Math.min(26, Math.max(16, dims().height - 4));
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);
  const [hoveredColorIndex, setHoveredColorIndex] = createSignal<number | null>(
    null,
  );
  const [hoveredFormatIndex, setHoveredFormatIndex] = createSignal<
    number | null
  >(null);
  const [hoveredPrivacyIndex, setHoveredPrivacyIndex] = createSignal<
    number | null
  >(null);
  const [hoveredTemplateIndex, setHoveredTemplateIndex] = createSignal<
    number | null
  >(null);
  const [hoveredTab, setHoveredTab] = createSignal<SettingsTab | null>(null);
  let generalScrollRef: ScrollBoxRenderable | null = null;
  let privacyScrollRef: ScrollBoxRenderable | null = null;
  let colorScrollRef: ScrollBoxRenderable | null = null;
  let formatScrollRef: ScrollBoxRenderable | null = null;
  let templateScrollRef: ScrollBoxRenderable | null = null;

  const rows = createMemo(() => [
    {
      id: "theme",
      label: t("settings.theme"),
      value: t(themePreferenceKey(props.themePreference)),
      description: t("settings.theme.desc"),
    },
    {
      id: "language",
      label: t("settings.language"),
      value: localeDisplayName(getLocale()),
      description: t("settings.language.desc"),
    },
    {
      id: "sidebar",
      label: t("settings.sidebar"),
      value: t(sidebarPreferenceKey(props.sidebarPreference)),
      description: t("settings.sidebar.desc"),
    },
    {
      id: "sidebarPosition",
      label: t("settings.sidebarPosition"),
      value: t(sidebarPositionKey(props.sidebarPosition)),
      description: t("settings.sidebarPosition.desc"),
    },
    {
      id: "rejoinOnIdle",
      label: t("settings.rejoinOnIdle"),
      value: t(rejoinOnIdleKey(props.rejoinOnIdle)),
      description: t("settings.rejoinOnIdle.desc"),
    },
    {
      id: "highlightMentions",
      label: t("settings.highlightMentions"),
      value: t(highlightMentionsKey(props.highlightMentions)),
      description: t("settings.highlightMentions.desc"),
    },
    {
      id: "autoUpdateCheck",
      label: t("settings.autoUpdateCheck"),
      value: t(autoUpdateCheckKey(props.autoUpdateCheck)),
      description: t("settings.autoUpdateCheck.desc"),
    },
    {
      id: "chatBufferLimit",
      label: t("settings.chatBufferLimit"),
      value: formatNumber(props.chatBufferLimit),
      description: t("settings.chatBufferLimit.desc"),
    },
    {
      id: "terminalBackground",
      label: t("settings.terminalBackground"),
      value: t(terminalBackgroundKey(props.terminalBackground)),
      description: t("settings.terminalBackground.desc"),
    },
    {
      id: "imageProtocol",
      label: t("settings.imageProtocol"),
      value: t(imageProtocolKey(props.imageProtocol)),
      description: t("settings.imageProtocol.desc"),
    },
    {
      id: "showTimestamps",
      label: t("settings.showTimestamps"),
      value: t(showTimestampsKey(props.showTimestamps)),
      description: t("settings.showTimestamps.desc"),
    },
    {
      id: "showAwayBackMessages",
      label: t("settings.showAwayBackMessages"),
      value: t(showAwayBackMessagesKey(props.showAwayBackMessages)),
      description: t("settings.showAwayBackMessages.desc"),
    },
  ]);

  const selected = () => {
    const count = rows().length;
    if (count === 0) return 0;
    return Math.max(0, Math.min(props.selectedIndex, count - 1));
  };

  const isSelected = (index: number) => index === selected();
  const isHovered = (index: number) => hoveredIndex() === index;

  const rowBackground = (index: number) => {
    if (isSelected(index)) return theme.background.selected;
    if (isHovered(index)) return theme.background.hovered;
    return undefined;
  };

  const labelColor = (index: number) =>
    isSelected(index) || isHovered(index) ? theme.text.base : theme.text.muted;

  const valueColor = (index: number) => {
    if (isSelected(index)) return theme.accent[300];
    if (isHovered(index)) return theme.text.base;
    return theme.text.muted;
  };

  const formatRows = createMemo(() =>
    TEXT_FORMAT_AREAS.map((area) => ({
      area,
      label: t(textFormatAreaLabelKey(area)),
      value: t(textFormatKey(props.textFormatting[area])),
      description: t(textFormatAreaDescKey(area)),
    })),
  );

  const selectedFormatIndex = () => {
    if (TEXT_FORMAT_AREAS.length <= 0) return 0;
    return Math.max(
      0,
      Math.min(props.formatIndex, TEXT_FORMAT_AREAS.length - 1),
    );
  };
  const isFormatSelected = (index: number) =>
    index === selectedFormatIndex();
  const isFormatHovered = (index: number) => hoveredFormatIndex() === index;

  const formatRowBackground = (index: number) => {
    if (isFormatSelected(index)) return theme.background.selected;
    if (isFormatHovered(index)) return theme.background.hovered;
    return undefined;
  };

  const formatLabelColor = (index: number) =>
    isFormatSelected(index) || isFormatHovered(index)
      ? theme.text.base
      : theme.text.muted;

  const formatValueColor = (index: number) => {
    if (isFormatSelected(index)) return theme.accent[300];
    if (isFormatHovered(index)) return theme.text.base;
    return theme.text.muted;
  };

  interface PrivacyRowModel {
    id: PrivacyRowId;
    label: string;
    value: string;
    description: string;
    text: boolean;
  }

  const privacyRows = createMemo<PrivacyRowModel[]>(() => {
    const settings = props.privacySettings;
    const onOff = (value: boolean) =>
      t(value ? "settings.privacy.on" : "settings.privacy.off");
    const selectedState = (selected: boolean) =>
      t(
        selected
          ? "settings.privacy.selected"
          : "settings.privacy.unselected",
      );
    return SETTINGS_PRIVACY_ROWS.map((id) => {
      let value = "";
      let text = false;
      switch (id) {
        case "acceptAll":
          value = selectedState(settings.acceptMode === "all");
          break;
        case "rejectNew":
          value = selectedState(settings.acceptMode === "reject");
          break;
        case "friendsOnly":
          value = selectedState(settings.acceptMode === "friends");
          break;
        case "friendsChannel":
          value = selectedState(settings.acceptMode === "friendsChannel");
          break;
        case "limitDialogs":
          value = onOff(settings.limitDialogs);
          break;
        case "maximum":
          value = settings.maxDialogs;
          text = true;
          break;
        case "sendReject":
          value = onOff(settings.sendRejectNotification);
          break;
        case "rejectMessage":
          value = settings.rejectMessage;
          text = true;
          break;
        case "autoJoin":
          value = onOff(settings.autoJoinMessage);
          break;
        case "joinMessage":
          value = settings.joinMessage;
          text = true;
          break;
        case "autoLeave":
          value = onOff(settings.autoLeaveMessage);
          break;
        case "leaveMessage":
          value = settings.leaveMessage;
          text = true;
          break;
        case "warning":
          value = settings.warningMessage;
          text = true;
          break;
        case "autoAway":
          value = onOff(settings.autoAwayMessage);
          break;
        case "awayMessage":
          value = settings.awayMessage;
          text = true;
          break;
      }
      return {
        id,
        label: t(privacyRowLabelKey(id)),
        value,
        description: t(privacyRowDescKey(id)),
        text,
      };
    });
  });

  const selectedPrivacyIndex = () => {
    if (SETTINGS_PRIVACY_ROWS.length <= 0) return 0;
    return Math.max(
      0,
      Math.min(props.privacyIndex, SETTINGS_PRIVACY_ROWS.length - 1),
    );
  };
  const isPrivacySelected = (index: number) =>
    index === selectedPrivacyIndex();
  const isPrivacyHovered = (index: number) =>
    hoveredPrivacyIndex() === index;

  const privacyRowBackground = (index: number) => {
    if (isPrivacySelected(index)) return theme.background.selected;
    if (isPrivacyHovered(index)) return theme.background.hovered;
    return undefined;
  };

  const privacyLabelColor = (index: number) =>
    isPrivacySelected(index) || isPrivacyHovered(index)
      ? theme.text.base
      : theme.text.muted;

  const privacyValueColor = (index: number) => {
    if (isPrivacySelected(index)) return theme.accent[300];
    if (isPrivacyHovered(index)) return theme.text.base;
    return theme.text.muted;
  };

  const editingPrivacyDefinition = () =>
    props.editingPrivacyId
      ? (privacyRows().find((row) => row.id === props.editingPrivacyId) ?? null)
      : null;

  const selectedColorIndex = () => {
    if (SETTINGS_COLOR_ROW_COUNT <= 0) return 0;
    return Math.max(
      0,
      Math.min(props.colorIndex, SETTINGS_COLOR_ROW_COUNT - 1),
    );
  };
  const selectedColorDefinition = () => {
    const index = selectedColorIndex();
    return index < COLOR_SETTINGS.length
      ? (COLOR_SETTINGS[index] ?? null)
      : null;
  };
  const editingDefinition = () =>
    props.editingColorId
      ? (COLOR_SETTINGS.find((entry) => entry.id === props.editingColorId) ??
        null)
      : null;
  const isColorSelected = (index: number) => index === selectedColorIndex();
  const isColorHovered = (index: number) => hoveredColorIndex() === index;

  const colorRowBackground = (index: number) => {
    if (isColorSelected(index)) return theme.background.selected;
    if (isColorHovered(index)) return theme.background.hovered;
    return undefined;
  };

  const colorLabelColor = (index: number) =>
    isColorSelected(index) || isColorHovered(index)
      ? theme.text.base
      : theme.text.muted;

  const colorValueColor = (index: number) => {
    if (isColorSelected(index)) return theme.accent[300];
    if (isColorHovered(index)) return theme.text.base;
    return theme.text.muted;
  };

  const colorOf = (id: ColorSettingId) =>
    effectiveColor(theme, props.colorOverrides, id);

  const isOverridden = (id: ColorSettingId) => {
    const raw = props.colorOverrides[id];
    return typeof raw === "string" && normalizeHexColor(raw) !== null;
  };

  interface TemplateRowModel {
    id: TemplateId;
    group: string;
    index: number;
    label: string;
    value: string;
    overridden: boolean;
  }

  const templateGroups = createMemo(() => {
    const overrides = props.templateOverrides;
    const rows: TemplateRowModel[] = TEMPLATE_DEFINITIONS.map(
      (definition, index) => {
        const raw = overrides[definition.id];
        return {
          id: definition.id,
          group: definition.group,
          index,
          label: t(definition.labelKey),
          value: resolveTemplate(definition.id, overrides),
          overridden: typeof raw === "string" && raw.trim().length > 0,
        };
      },
    );
    return TEMPLATE_GROUPS.map((group) => ({
      id: group.id,
      label: t(group.labelKey),
      rows: rows.filter((row) => row.group === group.id),
    }));
  });

  const selectedTemplateIndex = () => {
    if (TEMPLATE_DEFINITIONS.length <= 0) return 0;
    return Math.max(
      0,
      Math.min(props.templateIndex, TEMPLATE_DEFINITIONS.length - 1),
    );
  };
  const selectedTemplate = () =>
    TEMPLATE_DEFINITIONS[selectedTemplateIndex()] ?? null;
  const isTemplateSelected = (index: number) =>
    index === selectedTemplateIndex();
  const isTemplateHovered = (index: number) =>
    hoveredTemplateIndex() === index;

  const templateRowBackground = (index: number) => {
    if (isTemplateSelected(index)) return theme.background.selected;
    if (isTemplateHovered(index)) return theme.background.hovered;
    return undefined;
  };

  const templateLabelColor = (index: number) =>
    isTemplateSelected(index) || isTemplateHovered(index)
      ? theme.text.base
      : theme.text.muted;

  const templateValueColor = (index: number) => {
    if (isTemplateSelected(index)) return theme.accent[300];
    if (isTemplateHovered(index)) return theme.text.base;
    return theme.text.muted;
  };

  const editingTemplateDefinition = () =>
    props.editingTemplateId
      ? (TEMPLATE_DEFINITIONS.find(
          (definition) => definition.id === props.editingTemplateId,
        ) ?? null)
      : null;

  const templateVariablesText = () => {
    const definition = selectedTemplate();
    if (!definition) return t("settings.templates.variablesNone");
    const names = templateVariables(definition.id);
    if (names.length === 0) return t("settings.templates.variablesNone");
    return names.map((name) => `\${${name}}`).join(", ");
  };

  const templatePreview = createMemo(() => {
    const definition = selectedTemplate();
    if (!definition) return "";
    const locale = getLocale();
    const editing = props.editingTemplateId === definition.id;
    const template = editing
      ? props.templateInput
      : resolveTemplate(definition.id, props.templateOverrides, locale);
    const nicknameTemplate =
      editing && definition.id === "nickname"
        ? props.templateInput
        : resolveNicknameTemplate(props.templateOverrides, locale);
    return previewTemplate(definition.id, template, nicknameTemplate, locale);
  });

  const selectedDescription = () => {
    if (props.editingColorId) {
      const editing = editingDefinition();
      if (editing) {
        return t("settings.colors.edit", {
          name: t(colorSettingLabelKey(editing.id)),
        });
      }
    }
    const definition = selectedColorDefinition();
    if (definition) return t(colorSettingDescKey(definition.id));
    if (selectedColorIndex() === SETTINGS_TRANSPARENCY_ROW) {
      return t("settings.colors.transparency.desc");
    }
    return t("settings.colors.resetAll.desc");
  };

  createEffect(() => {
    if (props.tab !== "general") return;
    const row = rows()[selected()];
    const scroll = generalScrollRef;
    if (!row || !scroll || scroll.isDestroyed) return;
    scroll.scrollChildIntoView(`settings-row-${row.id}`, { align: "nearest" });
  });

  createEffect(() => {
    if (props.tab !== "privacy") return;
    const row = privacyRows()[selectedPrivacyIndex()];
    const scroll = privacyScrollRef;
    if (!row || !scroll || scroll.isDestroyed) return;
    scroll.scrollChildIntoView(`settings-privacy-${row.id}`, {
      align: "nearest",
    });
  });

  createEffect(() => {
    if (props.tab !== "formatting") return;
    const row = formatRows()[selectedFormatIndex()];
    const scroll = formatScrollRef;
    if (!row || !scroll || scroll.isDestroyed) return;
    scroll.scrollChildIntoView(`settings-format-${row.area}`, {
      align: "nearest",
    });
  });

  createEffect(() => {
    if (props.tab !== "colors") return;
    const index = selectedColorIndex();
    const targetId =
      index === SETTINGS_TRANSPARENCY_ROW
        ? "settings-color-transparency"
        : index === SETTINGS_RESET_ALL_ROW
          ? "settings-color-reset-all"
          : `settings-color-${COLOR_SETTINGS[index]?.id ?? ""}`;
    const scroll = colorScrollRef;
    if (!scroll || scroll.isDestroyed) return;
    scroll.scrollChildIntoView(targetId, { align: "nearest" });
  });

  createEffect(() => {
    if (props.tab !== "templates") return;
    const definition = selectedTemplate();
    const scroll = templateScrollRef;
    if (!definition || !scroll || scroll.isDestroyed) return;
    scroll.scrollChildIntoView(`settings-template-${definition.id}`, {
      align: "nearest",
    });
  });

  const changeTab = (tab: SettingsTab) => {
    if (tab === props.tab) return;
    props.onCancelPrivacyEdit();
    props.onCancelColorEdit();
    props.onCancelTemplateEdit();
    props.onTabChange(tab);
  };

  const handleRowMouseDown = (event: OpenTUIMouseEvent, index: number) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onSelect(index);
  };

  const handleValueMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    direction: 1 | -1,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onSelect(index);
    props.onChange(index, direction);
  };

  const handleFormatRowMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onFormatSelect(index);
  };

  const handlePrivacyRowMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelPrivacyEdit();
    props.onPrivacySelect(index);
    const row = privacyRows()[index];
    if (!row) return;
    if (row.text) props.onBeginPrivacyEdit(row.id);
    else props.onPrivacyActivate(index);
  };

  const handlePrivacyValueMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    direction: 1 | -1,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelPrivacyEdit();
    props.onPrivacySelect(index);
    props.onPrivacyChange(index, direction);
  };

  const handlePrivacyValueActivateMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelPrivacyEdit();
    props.onPrivacySelect(index);
    props.onPrivacyActivate(index);
  };

  const handlePrivacyTextMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    row: PrivacyRowId,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelPrivacyEdit();
    props.onPrivacySelect(index);
    props.onBeginPrivacyEdit(row);
  };

  const handleFormatValueMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    area: TextFormatArea,
    direction: 1 | -1,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onFormatSelect(index);
    props.onTextFormatChange(area, direction);
  };

  const handleColorRowMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelColorEdit();
    props.onColorSelect(index);
  };

  const handleColorValueMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    id: ColorSettingId,
    direction: 1 | -1,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelColorEdit();
    props.onColorSelect(index);
    props.onColorChange(id, direction);
  };

  const handleColorEditMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    id: ColorSettingId,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelColorEdit();
    props.onColorSelect(index);
    props.onBeginColorEdit(id);
  };

  const handleColorResetMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    id: ColorSettingId,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelColorEdit();
    props.onColorSelect(index);
    if (isOverridden(id)) props.onColorReset(id);
  };

  const handleTransparencyRowMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelColorEdit();
    props.onColorSelect(SETTINGS_TRANSPARENCY_ROW);
  };

  const handleTransparencyValueMouseDown = (
    event: OpenTUIMouseEvent,
    direction: 1 | -1,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelColorEdit();
    props.onColorSelect(SETTINGS_TRANSPARENCY_ROW);
    props.onTransparentBackground(
      cycleTransparency(props.transparentBackground, direction),
    );
  };

  const handleResetAllMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelColorEdit();
    props.onColorSelect(SETTINGS_RESET_ALL_ROW);
    props.onColorResetAll();
  };

  const handleTemplateRowMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    id: TemplateId,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelTemplateEdit();
    props.onTemplateSelect(index);
    props.onBeginTemplateEdit(id);
  };

  const handleTemplateResetMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    id: TemplateId,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onCancelTemplateEdit();
    props.onTemplateSelect(index);
    const raw = props.templateOverrides[id];
    if (typeof raw === "string" && raw.trim().length > 0) {
      props.onTemplateReset(id);
    }
  };

  const tabLabel = (tab: SettingsTab) => {
    if (tab === "general") return t("settings.tab.general");
    if (tab === "privacy") return t("settings.tab.privacy");
    if (tab === "colors") return t("settings.tab.colors");
    if (tab === "formatting") return t("settings.tab.formatting");
    return t("settings.tab.templates");
  };

  const tabSubtitle = () => {
    if (props.tab === "general") return t("settings.subtitle");
    if (props.tab === "privacy") return t("settings.privacy.subtitle");
    if (props.tab === "colors") return t("settings.colors.subtitle");
    if (props.tab === "formatting") return t("settings.formatting.subtitle");
    return t("settings.templates.subtitle");
  };

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      cardHeight={settingsCardHeight()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]} flexShrink={0}>
          <b>{t("settings.title")}</b>
        </text>
      }
    >
      <text fg={theme.text.muted} wrapMode="word" flexShrink={0}>
        {tabSubtitle()}
      </text>

      <box
        flexDirection="row"
        width="100%"
        gap={1}
        marginTop={1}
        flexShrink={0}
      >
        <For each={SETTINGS_TABS}>
          {(tab) => (
            <SettingsTabButton
              label={tabLabel(tab)}
              active={props.tab === tab}
              hovered={hoveredTab() === tab}
              onHover={(hovered) =>
                setHoveredTab((current) =>
                  hovered ? tab : current === tab ? null : current,
                )
              }
              onActivate={() => changeTab(tab)}
            />
          )}
        </For>
      </box>

      <Show when={props.tab === "general"}>
        <scrollbox
          ref={(el) => {
            generalScrollRef = el ?? null;
          }}
          flexGrow={1}
          flexShrink={1}
          minHeight={0}
          width="100%"
          marginTop={1}
          verticalScrollbarOptions={scrollbarOptions(theme)}
        >
          <box
            flexDirection="column"
            width="100%"
            paddingRight={1}
            paddingBottom={1}
          >
            <For each={rows()}>
              {(row, index) => {
                return (
                  <box
                    id={`settings-row-${row.id}`}
                    flexDirection="column"
                    width="100%"
                    marginTop={index() > 0 ? 1 : 0}
                    onMouseOver={() => setHoveredIndex(index())}
                    onMouseOut={() =>
                      setHoveredIndex((current) =>
                        current === index() ? null : current,
                      )
                    }
                  >
                    <box
                      flexDirection="row"
                      width="100%"
                      height={1}
                      gap={1}
                      paddingLeft={1}
                      paddingRight={1}
                      backgroundColor={rowBackground(index())}
                      onMouseDown={(event) => handleRowMouseDown(event, index())}
                    >
                      <text
                        wrapMode="none"
                        selectable={false}
                        fg={
                          isSelected(index())
                            ? theme.accent[300]
                            : theme.text.faint
                        }
                      >
                        {isSelected(index()) ? "›" : " "}
                      </text>
                      <box flexGrow={1} minWidth={0}>
                        <text
                          wrapMode="none"
                          truncate
                          selectable={false}
                          fg={labelColor(index())}
                        >
                          <b>{row.label}</b>
                        </text>
                      </box>
                      <box flexDirection="row" flexShrink={0}>
                        <box
                          paddingRight={1}
                          onMouseDown={(event) =>
                            handleValueMouseDown(event, index(), -1)
                          }
                        >
                          <text
                            wrapMode="none"
                            selectable={false}
                            fg={valueColor(index())}
                          >
                            ‹
                          </text>
                        </box>
                        <box
                          onMouseDown={(event) =>
                            handleValueMouseDown(event, index(), 1)
                          }
                        >
                          <text
                            wrapMode="none"
                            selectable={false}
                            fg={valueColor(index())}
                          >
                            {row.value}
                          </text>
                        </box>
                        <box
                          paddingLeft={1}
                          onMouseDown={(event) =>
                            handleValueMouseDown(event, index(), 1)
                          }
                        >
                          <text
                            wrapMode="none"
                            selectable={false}
                            fg={valueColor(index())}
                          >
                            ›
                          </text>
                        </box>
                      </box>
                    </box>
                    <text
                      wrapMode="word"
                      width="100%"
                      paddingLeft={3}
                      paddingRight={1}
                      fg={theme.text.faint}
                    >
                      {row.description}
                    </text>
                  </box>
                );
              }}
            </For>
          </box>
        </scrollbox>

        <CloseHint
          text={t("settings.hint")}
          onClose={props.onClose}
          marginTop={1}
        />
        <text fg={theme.text.faint} wrapMode="word" flexShrink={0}>
          {t("settings.hint.mouse")}
        </text>
        <text fg={theme.text.faint} wrapMode="word" flexShrink={0}>
          {t("settings.hint.tabs")}
        </text>
      </Show>

      <Show when={props.tab === "privacy"}>
        <scrollbox
          ref={(el) => {
            privacyScrollRef = el ?? null;
          }}
          flexGrow={1}
          flexShrink={1}
          minHeight={0}
          width="100%"
          marginTop={1}
          verticalScrollbarOptions={scrollbarOptions(theme)}
        >
          <box
            flexDirection="column"
            width="100%"
            paddingRight={1}
            paddingBottom={1}
          >
            <For each={privacyRows()}>
              {(row, index) => (
                <box
                  id={`settings-privacy-${row.id}`}
                  flexDirection="column"
                  width="100%"
                  marginTop={index() > 0 ? 1 : 0}
                  onMouseOver={() => setHoveredPrivacyIndex(index())}
                  onMouseOut={() =>
                    setHoveredPrivacyIndex((current) =>
                      current === index() ? null : current,
                    )
                  }
                >
                  <Show
                    when={row.id === "acceptAll" || row.id === "autoJoin"}
                  >
                    <text
                      fg={theme.interactive[300]}
                      wrapMode="none"
                      selectable={false}
                      flexShrink={0}
                    >
                      <b>
                        {t(
                          row.id === "acceptAll"
                            ? "settings.privacy.group.dialog"
                            : "settings.privacy.group.autoMessages",
                        )}
                      </b>
                    </text>
                  </Show>
                  <box
                    flexDirection="row"
                    width="100%"
                    height={1}
                    gap={1}
                    paddingLeft={1}
                    paddingRight={1}
                    backgroundColor={privacyRowBackground(index())}
                    onMouseDown={(event) =>
                      handlePrivacyRowMouseDown(event, index())
                    }
                  >
                    <text
                      wrapMode="none"
                      selectable={false}
                      fg={
                        isPrivacySelected(index())
                          ? theme.accent[300]
                          : theme.text.faint
                      }
                    >
                      {isPrivacySelected(index()) ? "›" : " "}
                    </text>
                    <box flexGrow={1} minWidth={0}>
                      <text
                        wrapMode="none"
                        truncate
                        selectable={false}
                        fg={privacyLabelColor(index())}
                      >
                        <b>{row.label}</b>
                      </text>
                    </box>
                    <Show
                      when={!row.text}
                      fallback={
                        <box
                          flexShrink={1}
                          minWidth={0}
                          onMouseDown={(event) =>
                            handlePrivacyTextMouseDown(
                              event,
                              index(),
                              row.id,
                            )
                          }
                        >
                          <text
                            wrapMode="none"
                            truncate
                            selectable={false}
                            fg={privacyValueColor(index())}
                          >
                            {row.value}
                          </text>
                        </box>
                      }
                    >
                      <box flexDirection="row" flexShrink={0}>
                        <box
                          paddingRight={1}
                          onMouseDown={(event) =>
                            handlePrivacyValueMouseDown(event, index(), -1)
                          }
                        >
                          <text
                            wrapMode="none"
                            selectable={false}
                            fg={privacyValueColor(index())}
                          >
                            ‹
                          </text>
                        </box>
                        <box
                          onMouseDown={(event) =>
                            handlePrivacyValueActivateMouseDown(event, index())
                          }
                        >
                          <text
                            wrapMode="none"
                            selectable={false}
                            fg={privacyValueColor(index())}
                          >
                            {row.value}
                          </text>
                        </box>
                        <box
                          paddingLeft={1}
                          onMouseDown={(event) =>
                            handlePrivacyValueMouseDown(event, index(), 1)
                          }
                        >
                          <text
                            wrapMode="none"
                            selectable={false}
                            fg={privacyValueColor(index())}
                          >
                            ›
                          </text>
                        </box>
                      </box>
                    </Show>
                  </box>
                  <text
                    wrapMode="word"
                    width="100%"
                    paddingLeft={3}
                    paddingRight={1}
                    fg={theme.text.faint}
                  >
                    {row.description}
                  </text>
                </box>
              )}
            </For>
          </box>
        </scrollbox>

        <Show when={props.editingPrivacyId}>
          <box
            flexDirection="column"
            width="100%"
            marginTop={1}
            flexShrink={0}
          >
            <text
              fg={theme.text.muted}
              wrapMode="none"
              truncate
              flexShrink={0}
            >
              {t("settings.privacy.edit", {
                name: editingPrivacyDefinition()?.label ?? "",
              })}
            </text>
            <box
              width="100%"
              height={3}
              flexShrink={0}
              border
              borderStyle="rounded"
              borderColor={theme.border.focused}
              backgroundColor={theme.background.input}
              paddingLeft={1}
              paddingRight={1}
            >
              <input
                width="100%"
                value={props.privacyInput}
                focused
                onInput={(value) => {
                  blink.reset();
                  props.onPrivacyInput(value);
                }}
                backgroundColor={theme.background.input}
                focusedBackgroundColor={theme.background.input}
                textColor={theme.text.base}
                focusedTextColor={theme.text.base}
                cursorColor={theme.accent[300]}
                showCursor={false}
              />
            </box>
            <text
              fg={
                props.privacyInputError
                  ? theme.status.error
                  : theme.text.faint
              }
              wrapMode="none"
              truncate
              width="100%"
            >
              {props.privacyInputError
                ? t("settings.privacy.invalidNumber")
                : t("settings.privacy.editHint")}
            </text>
          </box>
        </Show>

        <Show when={!props.editingPrivacyId}>
          <CloseHint
            text={t("settings.privacy.hint")}
            onClose={props.onClose}
            marginTop={1}
          />
          <text
            fg={theme.text.faint}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.privacy.hint.mouse")}
          </text>
          <text
            fg={theme.text.faint}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.hint.tabs")}
          </text>
        </Show>
      </Show>

      <Show when={props.tab === "colors"}>
        <scrollbox
          ref={(el) => {
            colorScrollRef = el ?? null;
          }}
          flexGrow={1}
          flexShrink={1}
          minHeight={0}
          width="100%"
          marginTop={1}
          verticalScrollbarOptions={scrollbarOptions(theme)}
        >
          <box
            flexDirection="column"
            width="100%"
            paddingRight={1}
            paddingBottom={1}
          >
            <For each={GROUPED_COLORS}>
              {(group, groupIndex) => (
                <box
                  flexDirection="column"
                  width="100%"
                  marginTop={groupIndex() > 0 ? 1 : 0}
                >
                  <text
                    fg={theme.interactive[300]}
                    wrapMode="none"
                    selectable={false}
                    flexShrink={0}
                  >
                    <b>{t(group.labelKey)}</b>
                  </text>
                  <For each={group.entries}>
                    {(item) => {
                      const definition = item.definition;
                      const index = item.index;
                      const selectedRow = () => isColorSelected(index);
                      const hoveredRow = () => isColorHovered(index);
                      const overridden = () => isOverridden(definition.id);
                      const color = () => colorOf(definition.id);
                      return (
                        <box
                          id={`settings-color-${definition.id}`}
                          flexDirection="row"
                          width="100%"
                          height={1}
                          flexShrink={0}
                          alignItems="center"
                          paddingLeft={1}
                          paddingRight={1}
                          backgroundColor={colorRowBackground(index)}
                          onMouseOver={() => setHoveredColorIndex(index)}
                          onMouseOut={() =>
                            setHoveredColorIndex((current) =>
                              current === index ? null : current,
                            )
                          }
                          onMouseDown={(event) =>
                            handleColorRowMouseDown(event, index)
                          }
                        >
                          <box width={2} flexShrink={0}>
                            <text
                              wrapMode="none"
                              selectable={false}
                              fg={
                                selectedRow()
                                  ? theme.accent[300]
                                  : theme.text.faint
                              }
                            >
                              {selectedRow() ? "› " : "  "}
                            </text>
                          </box>
                          <box width={2} flexShrink={0}>
                            <text
                              wrapMode="none"
                              selectable={false}
                              fg={color()}
                            >
                              {"██"}
                            </text>
                          </box>
                          <box flexGrow={1} minWidth={0} paddingLeft={1}>
                            <text
                              wrapMode="none"
                              truncate
                              selectable={false}
                              fg={colorLabelColor(index)}
                            >
                              <b>{t(colorSettingLabelKey(definition.id))}</b>
                            </text>
                          </box>
                          <box
                            flexDirection="row"
                            flexShrink={0}
                            alignItems="center"
                          >
                            <box
                              paddingRight={1}
                              onMouseDown={(event) =>
                                handleColorValueMouseDown(
                                  event,
                                  index,
                                  definition.id,
                                  -1,
                                )
                              }
                            >
                              <text
                                wrapMode="none"
                                selectable={false}
                                fg={colorValueColor(index)}
                              >
                                ‹
                              </text>
                            </box>
                            <box
                              onMouseDown={(event) =>
                                handleColorEditMouseDown(
                                  event,
                                  index,
                                  definition.id,
                                )
                              }
                            >
                              <text
                                wrapMode="none"
                                selectable={false}
                                fg={colorValueColor(index)}
                              >
                                {color()}
                              </text>
                            </box>
                            <box
                              paddingLeft={1}
                              onMouseDown={(event) =>
                                handleColorValueMouseDown(
                                  event,
                                  index,
                                  definition.id,
                                  1,
                                )
                              }
                            >
                              <text
                                wrapMode="none"
                                selectable={false}
                                fg={colorValueColor(index)}
                              >
                                ›
                              </text>
                            </box>
                            <box
                              width={2}
                              flexShrink={0}
                              justifyContent="flex-end"
                              onMouseDown={(event) =>
                                handleColorResetMouseDown(
                                  event,
                                  index,
                                  definition.id,
                                )
                              }
                            >
                              <Show when={overridden()}>
                                <text
                                  wrapMode="none"
                                  selectable={false}
                                  fg={
                                    selectedRow() || hoveredRow()
                                      ? theme.accent[300]
                                      : theme.text.muted
                                  }
                                >
                                  ↺
                                </text>
                              </Show>
                            </box>
                          </box>
                        </box>
                      );
                    }}
                  </For>
                </box>
              )}
            </For>

            <box
              id="settings-color-transparency"
              flexDirection="row"
              width="100%"
              height={1}
              flexShrink={0}
              alignItems="center"
              marginTop={1}
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={colorRowBackground(SETTINGS_TRANSPARENCY_ROW)}
              onMouseOver={() =>
                setHoveredColorIndex(SETTINGS_TRANSPARENCY_ROW)
              }
              onMouseOut={() =>
                setHoveredColorIndex((current) =>
                  current === SETTINGS_TRANSPARENCY_ROW ? null : current,
                )
              }
              onMouseDown={handleTransparencyRowMouseDown}
            >
              <box width={2} flexShrink={0}>
                <text
                  wrapMode="none"
                  selectable={false}
                  fg={
                    isColorSelected(SETTINGS_TRANSPARENCY_ROW)
                      ? theme.accent[300]
                      : theme.text.faint
                  }
                >
                  {isColorSelected(SETTINGS_TRANSPARENCY_ROW) ? "› " : "  "}
                </text>
              </box>
              <box width={2} flexShrink={0}>
                <text
                  wrapMode="none"
                  selectable={false}
                  fg={colorLabelColor(SETTINGS_TRANSPARENCY_ROW)}
                >
                  ◐
                </text>
              </box>
              <box flexGrow={1} minWidth={0} paddingLeft={1}>
                <text
                  wrapMode="none"
                  truncate
                  selectable={false}
                  fg={colorLabelColor(SETTINGS_TRANSPARENCY_ROW)}
                >
                  <b>{t("settings.colors.transparency")}</b>
                </text>
              </box>
              <box
                flexDirection="row"
                flexShrink={0}
                alignItems="center"
              >
                <box
                  paddingRight={1}
                  onMouseDown={(event) =>
                    handleTransparencyValueMouseDown(event, -1)
                  }
                >
                  <text
                    wrapMode="none"
                    selectable={false}
                    fg={colorValueColor(SETTINGS_TRANSPARENCY_ROW)}
                  >
                    ‹
                  </text>
                </box>
                <box
                  onMouseDown={(event) =>
                    handleTransparencyValueMouseDown(event, 1)
                  }
                >
                  <text
                    wrapMode="none"
                    selectable={false}
                    fg={colorValueColor(SETTINGS_TRANSPARENCY_ROW)}
                  >
                    {t(transparencyKey(props.transparentBackground))}
                  </text>
                </box>
                <box
                  paddingLeft={1}
                  onMouseDown={(event) =>
                    handleTransparencyValueMouseDown(event, 1)
                  }
                >
                  <text
                    wrapMode="none"
                    selectable={false}
                    fg={colorValueColor(SETTINGS_TRANSPARENCY_ROW)}
                  >
                    ›
                  </text>
                </box>
              </box>
            </box>

            <box
              id="settings-color-reset-all"
              flexDirection="row"
              width="100%"
              height={1}
              flexShrink={0}
              alignItems="center"
              marginTop={1}
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={colorRowBackground(SETTINGS_RESET_ALL_ROW)}
              onMouseOver={() =>
                setHoveredColorIndex(SETTINGS_RESET_ALL_ROW)
              }
              onMouseOut={() =>
                setHoveredColorIndex((current) =>
                  current === SETTINGS_RESET_ALL_ROW ? null : current,
                )
              }
              onMouseDown={handleResetAllMouseDown}
            >
              <box width={2} flexShrink={0}>
                <text
                  wrapMode="none"
                  selectable={false}
                  fg={
                    isColorSelected(SETTINGS_RESET_ALL_ROW)
                      ? theme.accent[300]
                      : theme.text.faint
                  }
                >
                  {isColorSelected(SETTINGS_RESET_ALL_ROW) ? "› " : "  "}
                </text>
              </box>
              <box width={2} flexShrink={0}>
                <text
                  wrapMode="none"
                  selectable={false}
                  fg={theme.status.warning}
                >
                  ↺
                </text>
              </box>
              <box flexGrow={1} minWidth={0} paddingLeft={1}>
                <text
                  wrapMode="none"
                  truncate
                  selectable={false}
                  fg={colorLabelColor(SETTINGS_RESET_ALL_ROW)}
                >
                  <b>{t("settings.colors.resetAll")}</b>
                </text>
              </box>
            </box>
          </box>
        </scrollbox>

        <text
          fg={theme.text.faint}
          wrapMode="word"
          width="100%"
          marginTop={1}
          flexShrink={0}
        >
          {selectedDescription()}
        </text>

        <Show when={props.editingColorId}>
          <box
            flexDirection="column"
            width="100%"
            marginTop={1}
            flexShrink={0}
          >
            <box
              width="100%"
              height={3}
              flexShrink={0}
              border
              borderStyle="rounded"
              borderColor={theme.border.focused}
              backgroundColor={theme.background.input}
              paddingLeft={1}
              paddingRight={1}
            >
              <input
                width="100%"
                value={props.colorInput}
                focused
                onInput={(value) => {
                  blink.reset();
                  props.onColorInput(value);
                }}
                placeholder={t("settings.colors.placeholder")}
                placeholderColor={theme.text.faint}
                backgroundColor={theme.background.input}
                focusedBackgroundColor={theme.background.input}
                textColor={theme.text.base}
                focusedTextColor={theme.text.base}
                cursorColor={theme.accent[300]}
                showCursor={false}
              />
            </box>
            <text
              fg={
                props.colorInputError ? theme.status.error : theme.text.faint
              }
              wrapMode="none"
              truncate
              width="100%"
            >
              {props.colorInputError
                ? t("settings.colors.invalid")
                : t("settings.colors.editHint")}
            </text>
          </box>
        </Show>

        <Show when={!props.editingColorId}>
          <CloseHint
            text={t("settings.colors.hint")}
            onClose={props.onClose}
            marginTop={1}
          />
          <text
            fg={theme.text.faint}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.colors.hint.mouse")}
          </text>
          <text
            fg={theme.text.faint}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.hint.tabs")}
          </text>
        </Show>
      </Show>

      <Show when={props.tab === "formatting"}>
        <scrollbox
          ref={(el) => {
            formatScrollRef = el ?? null;
          }}
          flexGrow={1}
          flexShrink={1}
          minHeight={0}
          width="100%"
          marginTop={1}
          verticalScrollbarOptions={scrollbarOptions(theme)}
        >
          <box
            flexDirection="column"
            width="100%"
            paddingRight={1}
            paddingBottom={1}
          >
            <For each={formatRows()}>
              {(row, index) => (
                <box
                  id={`settings-format-${row.area}`}
                  flexDirection="column"
                  width="100%"
                  marginTop={index() > 0 ? 1 : 0}
                  onMouseOver={() => setHoveredFormatIndex(index())}
                  onMouseOut={() =>
                    setHoveredFormatIndex((current) =>
                      current === index() ? null : current,
                    )
                  }
                >
                  <box
                    flexDirection="row"
                    width="100%"
                    height={1}
                    gap={1}
                    paddingLeft={1}
                    paddingRight={1}
                    backgroundColor={formatRowBackground(index())}
                    onMouseDown={(event) =>
                      handleFormatRowMouseDown(event, index())
                    }
                  >
                    <text
                      wrapMode="none"
                      selectable={false}
                      fg={
                        isFormatSelected(index())
                          ? theme.accent[300]
                          : theme.text.faint
                      }
                    >
                      {isFormatSelected(index()) ? "›" : " "}
                    </text>
                    <box flexGrow={1} minWidth={0}>
                      <text
                        wrapMode="none"
                        truncate
                        selectable={false}
                        fg={formatLabelColor(index())}
                      >
                        <b>{row.label}</b>
                      </text>
                    </box>
                    <box flexDirection="row" flexShrink={0}>
                      <box
                        paddingRight={1}
                        onMouseDown={(event) =>
                          handleFormatValueMouseDown(
                            event,
                            index(),
                            row.area,
                            -1,
                          )
                        }
                      >
                        <text
                          wrapMode="none"
                          selectable={false}
                          fg={formatValueColor(index())}
                        >
                          ‹
                        </text>
                      </box>
                      <box
                        onMouseDown={(event) =>
                          handleFormatValueMouseDown(
                            event,
                            index(),
                            row.area,
                            1,
                          )
                        }
                      >
                        <text
                          wrapMode="none"
                          selectable={false}
                          fg={formatValueColor(index())}
                        >
                          {row.value}
                        </text>
                      </box>
                      <box
                        paddingLeft={1}
                        onMouseDown={(event) =>
                          handleFormatValueMouseDown(
                            event,
                            index(),
                            row.area,
                            1,
                          )
                        }
                      >
                        <text
                          wrapMode="none"
                          selectable={false}
                          fg={formatValueColor(index())}
                        >
                          ›
                        </text>
                      </box>
                    </box>
                  </box>
                  <text
                    wrapMode="word"
                    width="100%"
                    paddingLeft={3}
                    paddingRight={1}
                    fg={theme.text.faint}
                  >
                    {row.description}
                  </text>
                </box>
              )}
            </For>
          </box>
        </scrollbox>

        <CloseHint
          text={t("settings.hint")}
          onClose={props.onClose}
          marginTop={1}
        />
        <text fg={theme.text.faint} wrapMode="word" flexShrink={0}>
          {t("settings.hint.mouse")}
        </text>
        <text fg={theme.text.faint} wrapMode="word" flexShrink={0}>
          {t("settings.hint.tabs")}
        </text>
      </Show>

      <Show when={props.tab === "templates"}>
        <scrollbox
          ref={(el) => {
            templateScrollRef = el ?? null;
          }}
          flexGrow={1}
          flexShrink={1}
          minHeight={0}
          width="100%"
          marginTop={1}
          verticalScrollbarOptions={scrollbarOptions(theme)}
        >
          <box
            flexDirection="column"
            width="100%"
            paddingRight={1}
            paddingBottom={1}
          >
            <For each={templateGroups()}>
              {(group, groupIndex) => (
                <box
                  flexDirection="column"
                  width="100%"
                  marginTop={groupIndex() > 0 ? 1 : 0}
                >
                  <text
                    fg={theme.interactive[300]}
                    wrapMode="none"
                    selectable={false}
                    flexShrink={0}
                  >
                    <b>{group.label}</b>
                  </text>
                  <For each={group.rows}>
                    {(row) => {
                      const selected = () => isTemplateSelected(row.index);
                      const hovered = () => isTemplateHovered(row.index);
                      return (
                        <box
                          id={`settings-template-${row.id}`}
                          flexDirection="row"
                          width="100%"
                          height={1}
                          flexShrink={0}
                          alignItems="center"
                          paddingLeft={1}
                          paddingRight={1}
                          backgroundColor={templateRowBackground(row.index)}
                          onMouseOver={() =>
                            setHoveredTemplateIndex(row.index)
                          }
                          onMouseOut={() =>
                            setHoveredTemplateIndex((current) =>
                              current === row.index ? null : current,
                            )
                          }
                          onMouseDown={(event) =>
                            handleTemplateRowMouseDown(
                              event,
                              row.index,
                              row.id,
                            )
                          }
                        >
                          <box width={2} flexShrink={0}>
                            <text
                              wrapMode="none"
                              selectable={false}
                              fg={
                                selected()
                                  ? theme.accent[300]
                                  : theme.text.faint
                              }
                            >
                              {selected() ? "› " : "  "}
                            </text>
                          </box>
                          <box flexGrow={1} minWidth={0}>
                            <text
                              wrapMode="none"
                              truncate
                              selectable={false}
                              fg={templateLabelColor(row.index)}
                            >
                              <b>{row.label}</b>
                            </text>
                          </box>
                          <box
                            flexShrink={1}
                            minWidth={0}
                            paddingLeft={2}
                          >
                            <text
                              wrapMode="none"
                              truncate
                              selectable={false}
                              fg={templateValueColor(row.index)}
                            >
                              {row.value}
                            </text>
                          </box>
                          <box
                            width={2}
                            flexShrink={0}
                            justifyContent="flex-end"
                            onMouseDown={(event) =>
                              handleTemplateResetMouseDown(
                                event,
                                row.index,
                                row.id,
                              )
                            }
                          >
                            <Show when={row.overridden}>
                              <text
                                wrapMode="none"
                                selectable={false}
                                fg={
                                  selected() || hovered()
                                    ? theme.accent[300]
                                    : theme.text.muted
                                }
                              >
                                ↺
                              </text>
                            </Show>
                          </box>
                        </box>
                      );
                    }}
                  </For>
                </box>
              )}
            </For>
          </box>
        </scrollbox>

        <Show when={props.editingTemplateId}>
          <box
            flexDirection="column"
            width="100%"
            marginTop={1}
            flexShrink={0}
          >
            <text
              fg={theme.text.muted}
              wrapMode="none"
              truncate
              flexShrink={0}
            >
              {t("settings.templates.edit", {
                name: editingTemplateDefinition()
                  ? t(editingTemplateDefinition()!.labelKey)
                  : "",
              })}
            </text>
            <box
              width="100%"
              height={3}
              flexShrink={0}
              border
              borderStyle="rounded"
              borderColor={theme.border.focused}
              backgroundColor={theme.background.input}
              paddingLeft={1}
              paddingRight={1}
            >
              <input
                width="100%"
                value={props.templateInput}
                focused
                onInput={(value) => {
                  blink.reset();
                  props.onTemplateInput(value);
                }}
                placeholder={t("settings.templates.placeholder")}
                placeholderColor={theme.text.faint}
                backgroundColor={theme.background.input}
                focusedBackgroundColor={theme.background.input}
                textColor={theme.text.base}
                focusedTextColor={theme.text.base}
                cursorColor={theme.accent[300]}
                showCursor={false}
              />
            </box>
            <text
              fg={theme.text.faint}
              wrapMode="none"
              truncate
              width="100%"
            >
              {t("settings.templates.editHint")}
            </text>
          </box>
        </Show>

        <box
          flexDirection="column"
          width="100%"
          marginTop={1}
          flexShrink={0}
        >
          <text
            fg={theme.text.faint}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.templates.variables", {
              variables: templateVariablesText(),
            })}
          </text>
          <text
            fg={theme.text.base}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.templates.preview", {
              preview: templatePreview(),
            })}
          </text>
        </box>

        <Show when={!props.editingTemplateId}>
          <CloseHint
            text={t("settings.templates.hint")}
            onClose={props.onClose}
            marginTop={1}
          />
          <text
            fg={theme.text.faint}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.templates.hint.mouse")}
          </text>
          <text
            fg={theme.text.faint}
            wrapMode="word"
            width="100%"
            flexShrink={0}
          >
            {t("settings.hint.tabs")}
          </text>
        </Show>
      </Show>
    </ModalFrame>
  );
}


export interface UserMenuOverlayProps {
  nick: string;
  entries: readonly UserMenuEntry[];
  selectedIndex: number;
  onSelect(index: number): void;
  onActivate(index: number): void;
  onClose(): void;
}

export function UserMenuOverlay(props: UserMenuOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(56, Math.max(30, dims().width - 6));
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);

  const handleMouseDown = (event: OpenTUIMouseEvent, index: number) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onSelect(index);
    props.onActivate(index);
  };

  const sectionDivider = () => (
    <box
      width="100%"
      height={1}
      flexShrink={0}
      border={["top"]}
      borderColor={theme.border.base}
    />
  );

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onClose}
      title={
        <text
          fg={theme.accent[300]}
          wrapMode="none"
          truncate
          width="100%"
          flexShrink={0}
        >
          <b>{props.nick}</b>
        </text>
      }
    >
      <box flexDirection="column" width="100%" marginTop={1}>
        <For each={props.entries}>
          {(entry, index) => {
            const rowIndex = () => index();
            if (entry.kind === "divider") return sectionDivider();
            const selected = () => props.selectedIndex === rowIndex();
            const hovered = () => hoveredIndex() === rowIndex();
            return (
              <box
                flexDirection="row"
                width="100%"
                height={1}
                flexShrink={0}
                backgroundColor={
                  selected()
                    ? theme.background.selected
                    : hovered()
                      ? theme.background.hovered
                      : undefined
                }
                onMouseOver={() => setHoveredIndex(rowIndex())}
                onMouseOut={() =>
                  setHoveredIndex((current) =>
                    current === rowIndex() ? null : current,
                  )
                }
                onMouseDown={(event) => handleMouseDown(event, rowIndex())}
              >
                <text
                  wrapMode="none"
                  truncate
                  width="100%"
                  selectable={false}
                >
                  <span
                    style={{
                      fg: selected() ? theme.accent[300] : theme.text.faint,
                    }}
                  >
                    {selected() ? "› " : "  "}
                  </span>
                  <span
                    style={{
                      fg: selected() ? theme.text.base : theme.text.muted,
                    }}
                  >
                    {t(entry.labelKey)}
                  </span>
                </text>
              </box>
            );
          }}
        </For>
      </box>
      <CloseHint
        text={t("userMenu.hint")}
        onClose={props.onClose}
        marginTop={1}
      />
    </ModalFrame>
  );
}


export interface ClientMenuOverlayProps {
  entries: readonly ClientMenuEntry[];
  selectedIndex: number;
  onSelect(index: number): void;
  onActivate(index: number): void;
  onClose(): void;
}

export function ClientMenuOverlay(props: ClientMenuOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(42, Math.max(28, dims().width - 6));
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);

  const handleMouseDown = (event: OpenTUIMouseEvent, index: number) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onSelect(index);
    props.onActivate(index);
  };

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onClose}
      title={
        <text
          fg={theme.accent[300]}
          wrapMode="none"
          truncate
          width="100%"
          flexShrink={0}
        >
          <b>{t("clientMenu.title")}</b>
        </text>
      }
    >
      <box flexDirection="column" width="100%" marginTop={1}>
        <For each={props.entries}>
          {(entry, index) => {
            const rowIndex = () => index();
            const selected = () => props.selectedIndex === rowIndex();
            const hovered = () => hoveredIndex() === rowIndex();
            return (
              <box
                flexDirection="row"
                width="100%"
                height={1}
                flexShrink={0}
                backgroundColor={
                  selected()
                    ? theme.background.selected
                    : hovered()
                      ? theme.background.hovered
                      : undefined
                }
                onMouseOver={() => setHoveredIndex(rowIndex())}
                onMouseOut={() =>
                  setHoveredIndex((current) =>
                    current === rowIndex() ? null : current,
                  )
                }
                onMouseDown={(event) => handleMouseDown(event, rowIndex())}
              >
                <text
                  wrapMode="none"
                  truncate
                  width="100%"
                  selectable={false}
                >
                  <span
                    style={{
                      fg: selected() ? theme.accent[300] : theme.text.faint,
                    }}
                  >
                    {selected() ? "› " : "  "}
                  </span>
                  <span
                    style={{
                      fg: selected() ? theme.text.base : theme.text.muted,
                    }}
                  >
                    {t(entry.labelKey)}
                  </span>
                </text>
              </box>
            );
          }}
        </For>
      </box>
      <CloseHint
        text={t("clientMenu.hint")}
        onClose={props.onClose}
        marginTop={1}
      />
    </ModalFrame>
  );
}

export interface UserColorOverlayProps {
  nick: string;
  currentColor?: string;
  palette: readonly string[];
  columns: number;
  selectedIndex: number;
  onSelect(index: number): void;
  onApply(color: string): void;
  onReset(): void;
  onClose(): void;
}

export function UserColorOverlay(props: UserColorOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(58, Math.max(34, dims().width - 6));
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);
  const resetIndex = () => props.palette.length;
  const selectedIndex = () =>
    Math.max(0, Math.min(props.selectedIndex, resetIndex()));
  const isSelected = (index: number) => selectedIndex() === index;
  const isHovered = (index: number) => hoveredIndex() === index;

  const rows = createMemo(() => {
    const columns = Math.max(1, Math.floor(props.columns));
    const result: Array<Array<{ index: number; color: string }>> = [];
    for (let start = 0; start < props.palette.length; start += columns) {
      const row: Array<{ index: number; color: string }> = [];
      const end = Math.min(start + columns, props.palette.length);
      for (let index = start; index < end; index += 1) {
        const color = props.palette[index];
        if (color) row.push({ index, color });
      }
      result.push(row);
    }
    return result;
  });

  const handleSwatchMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
    color: string,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onSelect(index);
    props.onApply(color);
  };

  const handleResetMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onSelect(resetIndex());
    props.onReset();
  };

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]} flexShrink={0}>
          <b>{t("userColor.title")}</b>
        </text>
      }
    >
      <text fg={theme.text.muted} wrapMode="word" flexShrink={0}>
        {t("userColor.subtitle", { nick: props.nick })}
      </text>
      <text fg={theme.text.faint} wrapMode="none" truncate flexShrink={0}>
        {t("userColor.current", {
          color: props.currentColor ?? t("userColor.default"),
        })}
      </text>

      <box flexDirection="column" width="100%" marginTop={1}>
        <For each={rows()}>
          {(row) => (
            <box flexDirection="row" width="100%">
              <For each={row}>
                {(cell) => (
                  <box
                    width={3}
                    height={1}
                    flexShrink={0}
                    backgroundColor={
                      isSelected(cell.index)
                        ? theme.background.selected
                        : isHovered(cell.index)
                          ? theme.background.hovered
                          : undefined
                    }
                    onMouseOver={() => setHoveredIndex(cell.index)}
                    onMouseOut={() =>
                      setHoveredIndex((current) =>
                        current === cell.index ? null : current,
                      )
                    }
                    onMouseDown={(event) =>
                      handleSwatchMouseDown(event, cell.index, cell.color)
                    }
                  >
                    <text wrapMode="none" selectable={false}>
                      <span
                        style={{
                          fg: isSelected(cell.index)
                            ? theme.accent[300]
                            : theme.text.faint,
                        }}
                      >
                        {isSelected(cell.index) ? "›" : " "}
                      </span>
                      <span style={{ fg: cell.color }}>{"██"}</span>
                    </text>
                  </box>
                )}
              </For>
            </box>
          )}
        </For>
      </box>

      <box
        flexDirection="row"
        width="100%"
        height={1}
        flexShrink={0}
        marginTop={1}
        paddingLeft={1}
        paddingRight={1}
        backgroundColor={
          isSelected(resetIndex())
            ? theme.background.selected
            : isHovered(resetIndex())
              ? theme.background.hovered
              : undefined
        }
        onMouseOver={() => setHoveredIndex(resetIndex())}
        onMouseOut={() =>
          setHoveredIndex((current) =>
            current === resetIndex() ? null : current,
          )
        }
        onMouseDown={handleResetMouseDown}
      >
        <text wrapMode="none" width="100%" selectable={false}>
          <span
            style={{
              fg: isSelected(resetIndex())
                ? theme.accent[300]
                : theme.text.faint,
            }}
          >
            {isSelected(resetIndex()) ? "› " : "  "}
          </span>
          <span
            style={{
              fg: isSelected(resetIndex())
                ? theme.text.base
                : theme.text.muted,
            }}
          >
            {t("userColor.reset")}
          </span>
        </text>
      </box>

      <CloseHint
        text={t("userColor.hint")}
        onClose={props.onClose}
        marginTop={1}
      />
    </ModalFrame>
  );
}


export interface PaletteOverlayProps {
  query: string;
  selectedIndex: number;
  onQueryChange(query: string): void;
  onActivate(index: number): void;
  onClose(): void;
}

export function PaletteOverlay(props: PaletteOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const blink = useBlinkingCursor();
  const cardWidth = () => Math.min(70, Math.max(32, dims().width - 6));
  const listWindow = () => Math.max(3, Math.min(10, dims().height - 12));
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);

  const filtered = createMemo(() => filterCommands(props.query));
  const selected = createMemo(() => {
    const count = filtered().length;
    if (count === 0) return 0;
    return Math.max(0, Math.min(props.selectedIndex, count - 1));
  });
  const windowStart = createMemo(() => {
    const list = filtered();
    const size = listWindow();
    if (list.length <= size) return 0;
    const center = Math.floor(size / 2);
    const maxStart = list.length - size;
    return Math.max(0, Math.min(selected() - center, maxStart));
  });
  const visible = createMemo(() => {
    const start = windowStart();
    return filtered().slice(start, start + listWindow());
  });

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]}>
          <b>{t("palette.title")}</b>
        </text>
      }
    >
      <box
        width="100%"
        height={3}
        border
        borderStyle="rounded"
        borderColor={theme.border.focused}
        backgroundColor={theme.background.input}
        paddingLeft={1}
        paddingRight={1}
        marginTop={1}
      >
        <input
          width="100%"
          value={props.query}
          focused
          onInput={(value) => {
            blink.reset();
            props.onQueryChange(value);
          }}
          placeholder={t("palette.placeholder")}
          placeholderColor={theme.text.faint}
          backgroundColor={theme.background.input}
          focusedBackgroundColor={theme.background.input}
          textColor={theme.text.base}
          focusedTextColor={theme.text.base}
          cursorColor={theme.accent[300]}
          showCursor={false}
        />
      </box>

      <box
        flexDirection="column"
        width="100%"
        height={listWindow()}
        marginTop={1}
        overflow="hidden"
      >
        <Show
          when={filtered().length > 0}
          fallback={
            <text fg={theme.text.faint} paddingLeft={1}>
              {t("palette.empty")}
            </text>
          }
        >
          <For each={visible()}>
            {(command, index) => {
              const actualIndex = () => windowStart() + index();
              const active = () => actualIndex() === selected();
              const hovered = () => hoveredIndex() === actualIndex();
              const handleRowMouseDown = (event: OpenTUIMouseEvent) => {
                if (event.button !== LEFT_BUTTON) return;
                event.preventDefault();
                event.stopPropagation();
                props.onActivate(actualIndex());
              };
              return (
                <box
                  width="100%"
                  height={1}
                  flexShrink={0}
                  paddingLeft={1}
                  paddingRight={1}
                  backgroundColor={
                    active()
                      ? theme.background.selected
                      : hovered()
                        ? theme.background.hovered
                        : undefined
                  }
                  onMouseOver={() => setHoveredIndex(actualIndex())}
                  onMouseOut={() =>
                    setHoveredIndex((current) =>
                      current === actualIndex() ? null : current,
                    )
                  }
                  onMouseDown={handleRowMouseDown}
                >
                  <text
                    wrapMode="none"
                    truncate
                    width="100%"
                    selectable={false}
                  >
                    <span
                      style={{
                        fg: active() ? theme.accent[300] : theme.text.faint,
                      }}
                    >
                      {active() ? "› " : "  "}
                    </span>
                    <b>
                      <span
                        style={{
                          fg: active() ? theme.accent[300] : theme.text.base,
                        }}
                      >
                        /{command.name}
                      </span>
                    </b>
                    <span style={{ fg: theme.text.faint }}>
                      {command.args ? ` ${command.args}` : ""}
                    </span>
                    <span style={{ fg: theme.text.muted }}>
                      {" — "}
                      {tKey(command.descKey)}
                    </span>
                  </text>
                </box>
              );
            }}
          </For>
        </Show>
      </box>

      <CloseHint
        text={t("palette.hint")}
        onClose={props.onClose}
        marginTop={1}
      />
    </ModalFrame>
  );
}


export interface BanListOverlayProps {
  room: string;
  state: ChatState;
  registerScroll?: ScrollRegister;
  onClose(): void;
}

export function BanListOverlay(props: BanListOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(72, Math.max(32, dims().width - 6));
  const cardHeight = () => Math.min(22, Math.max(10, dims().height - 4));
  const room = () => props.state.rooms[props.room] ?? null;
  const bans = () => room()?.banList ?? [];

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      cardHeight={cardHeight()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]} flexShrink={0}>
          <b>{t("banlist.title")}</b>
        </text>
      }
    >
      <text fg={theme.text.muted} wrapMode="none" truncate flexShrink={0}>
        {t("banlist.room", {
          room: room()?.visibleName ?? props.room,
        })}
      </text>
      <scrollbox
        ref={(el) => props.registerScroll?.(el ?? null)}
        flexGrow={1}
        flexShrink={1}
        minHeight={0}
        width="100%"
        marginTop={1}
        verticalScrollbarOptions={scrollbarOptions(theme)}
      >
        <box
          flexDirection="column"
          width="100%"
          paddingRight={1}
          paddingBottom={1}
        >
          <Show
            when={bans().length > 0}
            fallback={
              <text fg={theme.text.faint} wrapMode="word">
                {t("banlist.empty")}
              </text>
            }
          >
            <For each={bans()}>
              {(ban) => (
                <text wrapMode="word" width="100%">
                  <span style={{ fg: theme.accent[300] }}>{ban.nick}</span>
                  <span style={{ fg: theme.text.muted }}>
                    {": "}
                    {ban.reason}
                  </span>
                </text>
              )}
            </For>
          </Show>
        </box>
      </scrollbox>
    </ModalFrame>
  );
}


export interface ChannelsOverlayProps {
  status: "loading" | "loaded" | "error";
  channels: readonly Channel[];
  errorCode: ChannelsErrorCode | "unknown" | null;
  selectedIndex: number;
  registerScroll?: ScrollRegister;
  onActivate(index: number): void;
  onClose(): void;
}

function channelsErrorKey(
  code: ChannelsErrorCode | "unknown" | null,
): TranslationKey {
  switch (code) {
    case "http":
      return "channels.error.http";
    case "rate-limited":
      return "channels.error.rateLimited";
    case "server-error":
      return "channels.error.server";
    case "timeout":
      return "channels.error.timeout";
    case "network":
      return "channels.error.network";
    case "invalid-response":
      return "channels.error.invalidResponse";
    case "missing-session":
      return "channels.error.missingSession";
    case "aborted":
    case "unknown":
    default:
      return "channels.error.unknown";
  }
}

export function ChannelsOverlay(props: ChannelsOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(72, Math.max(32, dims().width - 6));
  const cardHeight = () => Math.min(22, Math.max(10, dims().height - 6));
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);
  let scrollRef: ScrollBoxRenderable | null = null;

  const selectedIndex = () => {
    const count = props.channels.length;
    if (count === 0) return 0;
    return Math.max(0, Math.min(props.selectedIndex, count - 1));
  };

  createEffect(() => {
    if (props.status !== "loaded" || props.channels.length === 0) return;
    const scroll = scrollRef;
    if (!scroll || scroll.isDestroyed) return;
    scroll.scrollChildIntoView(`channel-row-${selectedIndex()}`, {
      align: "nearest",
    });
  });

  const handleRowMouseDown = (
    event: OpenTUIMouseEvent,
    index: number,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    if (props.status !== "loaded") return;
    props.onActivate(index);
  };

  const usersLabel = (channel: Channel) => {
    if (channel.users < 0) return t("channels.usersFull");
    return tPlural(channel.users, {
      one: t("sidebar.usersCount.one"),
      other: t("sidebar.usersCount.other"),
    });
  };

  const hintText = () =>
    props.status === "error"
      ? t("channels.retryHint")
      : t("channels.hint");

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      cardHeight={cardHeight()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]} flexShrink={0}>
          <b>{t("channels.title")}</b>
        </text>
      }
    >
      <text fg={theme.text.muted} wrapMode="word" flexShrink={0}>
        {t("channels.subtitle")}
      </text>
      <scrollbox
        ref={(el) => {
          scrollRef = el ?? null;
          props.registerScroll?.(el ?? null);
        }}
        flexGrow={1}
        flexShrink={1}
        minHeight={0}
        width="100%"
        marginTop={1}
        verticalScrollbarOptions={scrollbarOptions(theme)}
      >
        <box
          flexDirection="column"
          width="100%"
          paddingRight={1}
          paddingBottom={1}
        >
          <Show when={props.status === "loading"}>
            <text fg={theme.text.faint} wrapMode="word">
              {t("channels.loading")}
            </text>
          </Show>
          <Show when={props.status === "error"}>
            <text fg={theme.status.error} wrapMode="word">
              {t(channelsErrorKey(props.errorCode))}
            </text>
          </Show>
          <Show when={props.status === "loaded"}>
            <Show
              when={props.channels.length > 0}
              fallback={
                <text fg={theme.text.faint} wrapMode="word">
                  {t("channels.empty")}
                </text>
              }
            >
              <For each={props.channels}>
                {(channel, index) => {
                  const rowIndex = () => index();
                  const selected = () => selectedIndex() === rowIndex();
                  const hovered = () => hoveredIndex() === rowIndex();
                  return (
                    <box
                      id={`channel-row-${rowIndex()}`}
                      flexDirection="row"
                      width="100%"
                      height={1}
                      flexShrink={0}
                      backgroundColor={
                        selected()
                          ? theme.background.selected
                          : hovered()
                            ? theme.background.hovered
                            : undefined
                      }
                      onMouseOver={() => setHoveredIndex(rowIndex())}
                      onMouseOut={() =>
                        setHoveredIndex((current) =>
                          current === rowIndex() ? null : current,
                        )
                      }
                      onMouseDown={(event) =>
                        handleRowMouseDown(event, rowIndex())
                      }
                    >
                      <text
                        wrapMode="none"
                        selectable={false}
                        flexShrink={0}
                        fg={
                          selected() ? theme.accent[300] : theme.text.faint
                        }
                      >
                        {selected() ? "› " : "  "}
                      </text>
                      <box flexGrow={1} minWidth={0}>
                        <text
                          wrapMode="none"
                          truncate
                          width="100%"
                          selectable={false}
                          fg={
                            selected() || hovered()
                              ? theme.text.base
                              : theme.text.muted
                          }
                        >
                          {channel.name}
                        </text>
                      </box>
                      <Show when={channel.isGroup}>
                        <text
                          wrapMode="none"
                          selectable={false}
                          flexShrink={0}
                          paddingLeft={1}
                          fg={
                            selected()
                              ? theme.accent[300]
                              : theme.text.faint
                          }
                        >
                          {t("channels.group")}
                        </text>
                      </Show>
                      <text
                        wrapMode="none"
                        selectable={false}
                        flexShrink={0}
                        paddingLeft={1}
                        fg={
                          selected()
                            ? theme.text.base
                            : theme.text.muted
                        }
                      >
                        {usersLabel(channel)}
                      </text>
                    </box>
                  );
                }}
              </For>
            </Show>
          </Show>
        </box>
      </scrollbox>
      <CloseHint
        text={hintText()}
        onClose={props.onClose}
        marginTop={1}
      />
    </ModalFrame>
  );
}


export interface RoomInfoOverlayProps {
  room: string;
  state: ChatState;
  onClose(): void;
}

export function RoomInfoOverlay(props: RoomInfoOverlayProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(64, Math.max(32, dims().width - 6));
  const room = createMemo(() => props.state.rooms[props.room] ?? null);
  const label = () => {
    const current = room();
    return `#${current?.visibleName || current?.name || props.room}`;
  };
  const statusLabel = () => {
    const current = room();
    if (!current) return "";
    switch (current.status) {
      case "joining":
        return t("room.info.joining");
      case "joined":
        return t("room.info.joined");
      case "failed":
      default:
        return t("room.info.failed");
    }
  };
  const statusColor = () => {
    const current = room();
    if (!current) return theme.text.faint;
    switch (current.status) {
      case "joining":
        return theme.status.warning;
      case "joined":
        return theme.status.success;
      default:
        return theme.status.error;
    }
  };
  const rightsLabel = () => {
    const current = room();
    if (!current || current.ownRights <= 0) return "";
    const self = current.users.find(
      (user) => user.nick.toLowerCase() === props.state.user.toLowerCase(),
    );
    if (self) {
      if (isPermanentOperator(self.rights)) {
        return t("room.info.rights.permOp");
      }
      if (isOperator(self.rights)) {
        return current.ownRights === 1
          ? t("room.info.rights.tempOp")
          : t("room.info.rights.op");
      }
    }
    return current.ownRights === 1
      ? t("room.info.rights.tempOp")
      : t("room.info.rights.op");
  };
  const topicText = () => {
    const topic = room()?.topic?.trim() ?? "";
    return topic.length > 0
      ? t("room.info.topic", { topic })
      : t("room.info.topicEmpty");
  };

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onClose}
      title={
        <text fg={theme.accent[300]} flexShrink={0}>
          <b>{label()}</b>
        </text>
      }
    >
      <Show when={room()}>
        {(current) => (
          <text wrapMode="word" width="100%" marginTop={1}>
            <span style={{ fg: statusColor() }}>
              <b>{statusLabel()}</b>
            </span>
            <Show when={current().locked}>
              <span style={{ fg: theme.status.warning }}>
                {" · "}[{t("room.info.locked")}]
              </span>
            </Show>
            <Show when={rightsLabel().length > 0}>
              <span style={{ fg: theme.accent[300] }}>
                {" · "}[{rightsLabel()}]
              </span>
            </Show>
            <span style={{ fg: theme.text.faint }}>
              {" · "}
              {tPlural(current().users.length, {
                one: t("sidebar.usersCount.one"),
                other: t("sidebar.usersCount.other"),
              })}
            </span>
          </text>
        )}
      </Show>
      <text fg={theme.text.muted} wrapMode="word" width="100%" marginTop={1}>
        {topicText()}
      </text>
    </ModalFrame>
  );
}


export interface ConnectionErrorOverlayProps {
  connection: ConnectionInfo;
  onReturnToStart(): void;
  onReconnect(): void;
  reconnecting: boolean;
  reconnectError: MessageRef | null;
}

export function ConnectionErrorOverlay(
  props: ConnectionErrorOverlayProps,
): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const cardWidth = () => Math.min(66, Math.max(32, dims().width - 6));
  const [returnHovered, setReturnHovered] = createSignal(false);
  const [reconnectHovered, setReconnectHovered] = createSignal(false);
  const message = createMemo(() =>
    connectionReasonMessage(props.connection.reason, props.connection.httpStatus),
  );
  const titleKey = () =>
    props.connection.reason === "second-window"
      ? "connection.error.secondWindowTitle"
      : "connection.status.error";
  const code = () => {
    const reason = props.connection.reason;
    const detail = props.connection.detail;
    if (reason && detail && detail !== reason) return `${reason} · ${detail}`;
    if (reason) return reason;
    if (detail) return detail;
    return "";
  };

  const handleReturnMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onReturnToStart();
  };

  const handleReconnectMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    if (props.reconnecting) return;
    props.onReconnect();
  };

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      onClose={props.onReturnToStart}
      title={
        <text fg={theme.status.error}>
          <b>{t(titleKey())}</b>
        </text>
      }
    >
      <text fg={theme.text.base} wrapMode="word" marginTop={1}>
        {tKey(message().key, message().params)}
      </text>
      <Show when={code().length > 0}>
        <text fg={theme.text.faint} wrapMode="char" marginTop={1}>
          {code()}
        </text>
      </Show>
      <Show when={props.reconnectError}>
        {(error) => (
          <text fg={theme.status.error} wrapMode="word" marginTop={1}>
            {tKey(error().key, error().params)}
          </text>
        )}
      </Show>
      <box
        flexDirection="row"
        width="100%"
        justifyContent="flex-end"
        gap={1}
        marginTop={1}
        flexShrink={0}
      >
        <box
          paddingLeft={1}
          paddingRight={1}
          backgroundColor={
            returnHovered() ? theme.background.hovered : undefined
          }
          onMouseOver={() => setReturnHovered(true)}
          onMouseOut={() => setReturnHovered(false)}
          onMouseDown={handleReturnMouseDown}
        >
          <text
            wrapMode="none"
            fg={returnHovered() ? theme.text.base : theme.text.muted}
            selectable={false}
          >
            {t("connection.error.returnToStart")}
          </text>
        </box>
        <box
          paddingLeft={1}
          paddingRight={1}
          backgroundColor={
            reconnectHovered() && !props.reconnecting
              ? theme.primary.base
              : undefined
          }
          onMouseOver={() => {
            if (!props.reconnecting) setReconnectHovered(true);
          }}
          onMouseOut={() => setReconnectHovered(false)}
          onMouseDown={handleReconnectMouseDown}
        >
          <text
            wrapMode="none"
            fg={
              props.reconnecting
                ? theme.text.faint
                : reconnectHovered()
                  ? theme.primary.text
                  : theme.text.muted
            }
            selectable={false}
          >
            {props.reconnecting
              ? t("connection.status.reconnecting")
              : t("connection.error.reconnect")}
          </text>
        </box>
      </box>
      <text fg={theme.text.faint} wrapMode="word" marginTop={1}>
        {t("connection.error.hint")}
      </text>
    </ModalFrame>
  );
}
