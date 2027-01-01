
import { createSignal, type JSX } from "solid-js";
import type { KeyEvent } from "@opentui/core";
import { getLocale, setLocale, type LocaleCode } from "../i18n";
import {
  COLOR_SETTINGS,
  cycleColor,
  getThemeColor,
  normalizeHexColor,
  useTheme,
  type ColorOverrides,
  type ColorSettingId,
  type ThemePreference,
} from "../theme";
import { SettingsOverlay } from "./Overlays";
import {
  TEMPLATE_DEFINITIONS,
  resolveTemplate,
  updateTemplateOverride,
  type TemplateId,
  type TemplateOverrides,
} from "./templates";
import {
  DEFAULT_CHAT_BUFFER_LIMIT,
  DEFAULT_IMAGE_PROTOCOL,
  DEFAULT_PRIVACY_SETTINGS,
  DEFAULT_SIDEBAR_POSITION,
  DEFAULT_TEXT_FORMATTING,
  SETTINGS_COLOR_ROW_COUNT,
  SETTINGS_PRIVACY_ROWS,
  SETTINGS_ROWS,
  SETTINGS_TRANSPARENCY_ROW,
  TEXT_FORMAT_AREAS,
  cycleAutoUpdateCheck,
  cycleChatBufferLimit,
  cycleDialogAcceptMode,
  cycleHighlightMentions,
  cycleImageProtocol,
  cycleIndex,
  cycleLocale,
  cycleRejoinOnIdle,
  cycleSettingsTab,
  cycleShowAwayBackMessages,
  cycleShowTimestamps,
  cycleSidebar,
  cycleSidebarPosition,
  cycleTerminalBackground,
  cycleTextFormat,
  cycleTheme,
  cycleTransparency,
  cycleValue,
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

function isEnterKey(key: { name: string }): boolean {
  return key.name === "return" || key.name === "enter";
}

export interface SettingsControllerOptions {
  themePreference: ThemePreference;
  onThemePreference?(preference: ThemePreference): void;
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
  onLocaleChange?(code: LocaleCode): LocaleCode;
}

export function createSettingsController(options: SettingsControllerOptions) {
  const theme = useTheme();
  const [settingsIndex, setSettingsIndex] = createSignal(0);
  const [settingsTab, setSettingsTab] = createSignal<SettingsTab>("general");
  const [colorIndex, setColorIndex] = createSignal(0);
  const [formatIndex, setFormatIndex] = createSignal(0);
  const [privacyIndex, setPrivacyIndex] = createSignal(0);
  const [editingPrivacyId, setEditingPrivacyId] =
    createSignal<PrivacyRowId | null>(null);
  const [privacyInput, setPrivacyInput] = createSignal("");
  const [privacyInputError, setPrivacyInputError] = createSignal(false);
  const [editingColor, setEditingColor] =
    createSignal<ColorSettingId | null>(null);
  const [colorInput, setColorInput] = createSignal("");
  const [colorInputError, setColorInputError] = createSignal(false);
  const [templateIndex, setTemplateIndex] = createSignal(0);
  const [editingTemplateId, setEditingTemplateId] =
    createSignal<TemplateId | null>(null);
  const [templateInput, setTemplateInput] = createSignal("");

  const privacySettings = (): PrivacySettings =>
    options.privacySettings ?? DEFAULT_PRIVACY_SETTINGS;
  const colorOverrides = (): ColorOverrides => options.colorOverrides ?? {};
  const templateOverrides = (): TemplateOverrides =>
    options.templateOverrides ?? {};
  const textFormatting = (): TextFormatting =>
    options.textFormatting ?? DEFAULT_TEXT_FORMATTING;

  const changeLocale = (code: LocaleCode): LocaleCode =>
    options.onLocaleChange ? options.onLocaleChange(code) : setLocale(code);

  const cancelPrivacyEdit = () => {
    setEditingPrivacyId(null);
    setPrivacyInput("");
    setPrivacyInputError(false);
  };

  const cancelColorEdit = () => {
    setEditingColor(null);
    setColorInput("");
    setColorInputError(false);
  };

  const cancelTemplateEdit = () => {
    setEditingTemplateId(null);
    setTemplateInput("");
  };

  const open = () => {
    setSettingsIndex(0);
    setSettingsTab("general");
    setColorIndex(0);
    setFormatIndex(0);
    setPrivacyIndex(0);
    setTemplateIndex(0);
    cancelPrivacyEdit();
    cancelColorEdit();
    cancelTemplateEdit();
  };

  const close = () => {
    cancelPrivacyEdit();
    cancelColorEdit();
    cancelTemplateEdit();
  };

  const changeSettingsTab = (tab: SettingsTab) => {
    cancelPrivacyEdit();
    cancelColorEdit();
    cancelTemplateEdit();
    setSettingsTab(tab);
  };

  const changeSetting = (index: number, direction: 1 | -1) => {
    const row = SETTINGS_ROWS[index];
    if (!row) return;
    if (row === "theme") {
      options.onThemePreference?.(
        cycleTheme(options.themePreference, direction),
      );
      return;
    }
    if (row === "language") {
      changeLocale(cycleLocale(getLocale(), direction));
      return;
    }
    if (row === "sidebar") {
      options.onSidebarPreference?.(
        cycleSidebar(options.sidebarPreference ?? null, direction),
      );
      return;
    }
    if (row === "sidebarPosition") {
      options.onSidebarPosition?.(
        cycleSidebarPosition(
          options.sidebarPosition ?? DEFAULT_SIDEBAR_POSITION,
          direction,
        ),
      );
      return;
    }
    if (row === "rejoinOnIdle") {
      options.onRejoinOnIdle?.(
        cycleRejoinOnIdle(options.rejoinOnIdle ?? false, direction),
      );
      return;
    }
    if (row === "highlightMentions") {
      options.onHighlightMentions?.(
        cycleHighlightMentions(options.highlightMentions ?? true, direction),
      );
      return;
    }
    if (row === "autoUpdateCheck") {
      options.onAutoUpdateCheck?.(
        cycleAutoUpdateCheck(options.autoUpdateCheck ?? true, direction),
      );
      return;
    }
    if (row === "chatBufferLimit") {
      options.onChatBufferLimit?.(
        cycleChatBufferLimit(
          options.chatBufferLimit ?? DEFAULT_CHAT_BUFFER_LIMIT,
          direction,
        ),
      );
      return;
    }
    if (row === "terminalBackground") {
      options.onTerminalBackground?.(
        cycleTerminalBackground(options.terminalBackground ?? true, direction),
      );
      return;
    }
    if (row === "imageProtocol") {
      options.onImageProtocol?.(
        cycleImageProtocol(
          options.imageProtocol ?? DEFAULT_IMAGE_PROTOCOL,
          direction,
        ),
      );
      return;
    }
    if (row === "showTimestamps") {
      options.onShowTimestamps?.(
        cycleShowTimestamps(options.showTimestamps ?? true, direction),
      );
      return;
    }
    if (row === "showAwayBackMessages") {
      options.onShowAwayBackMessages?.(
        cycleShowAwayBackMessages(
          options.showAwayBackMessages ?? true,
          direction,
        ),
      );
    }
  };


  const privacyTextRow = (row: PrivacyRowId): boolean =>
    row === "maximum" ||
    row === "rejectMessage" ||
    row === "joinMessage" ||
    row === "leaveMessage" ||
    row === "warning" ||
    row === "awayMessage";

  const privacyTextValue = (row: PrivacyRowId): string => {
    const settings = privacySettings();
    switch (row) {
      case "maximum":
        return settings.maxDialogs;
      case "rejectMessage":
        return settings.rejectMessage;
      case "joinMessage":
        return settings.joinMessage;
      case "leaveMessage":
        return settings.leaveMessage;
      case "warning":
        return settings.warningMessage;
      case "awayMessage":
        return settings.awayMessage;
      default:
        return "";
    }
  };

  const updatePrivacy = (patch: Partial<PrivacySettings>) => {
    options.onPrivacySettings?.({ ...privacySettings(), ...patch });
  };

  const beginPrivacyEdit = (row: PrivacyRowId) => {
    setEditingPrivacyId(row);
    setPrivacyInput(privacyTextValue(row));
    setPrivacyInputError(false);
  };

  const changePrivacySetting = (index: number, direction: 1 | -1) => {
    const row = SETTINGS_PRIVACY_ROWS[index];
    if (!row) return;
    if (privacyTextRow(row)) {
      beginPrivacyEdit(row);
      return;
    }
    const settings = privacySettings();
    switch (row) {
      case "acceptAll":
      case "rejectNew":
      case "friendsOnly":
      case "friendsChannel":
        updatePrivacy({
          acceptMode: cycleDialogAcceptMode(settings.acceptMode, direction),
        });
        return;
      case "limitDialogs":
        updatePrivacy({
          limitDialogs: cycleValue(
            [false, true],
            settings.limitDialogs,
            direction,
          ),
        });
        return;
      case "sendReject":
        updatePrivacy({
          sendRejectNotification: cycleValue(
            [false, true],
            settings.sendRejectNotification,
            direction,
          ),
        });
        return;
      case "autoJoin":
        updatePrivacy({
          autoJoinMessage: cycleValue(
            [false, true],
            settings.autoJoinMessage,
            direction,
          ),
        });
        return;
      case "autoLeave":
        updatePrivacy({
          autoLeaveMessage: cycleValue(
            [false, true],
            settings.autoLeaveMessage,
            direction,
          ),
        });
        return;
      case "autoAway":
        updatePrivacy({
          autoAwayMessage: cycleValue(
            [false, true],
            settings.autoAwayMessage,
            direction,
          ),
        });
        return;
    }
  };

  const activatePrivacyRow = (index: number) => {
    const row = SETTINGS_PRIVACY_ROWS[index];
    if (!row) return;
    const settings = privacySettings();
    switch (row) {
      case "acceptAll":
        updatePrivacy({ acceptMode: "all" });
        return;
      case "rejectNew":
        updatePrivacy({ acceptMode: "reject" });
        return;
      case "friendsOnly":
        updatePrivacy({ acceptMode: "friends" });
        return;
      case "friendsChannel":
        updatePrivacy({ acceptMode: "friendsChannel" });
        return;
      case "limitDialogs":
        updatePrivacy({ limitDialogs: !settings.limitDialogs });
        return;
      case "sendReject":
        updatePrivacy({
          sendRejectNotification: !settings.sendRejectNotification,
        });
        return;
      case "autoJoin":
        updatePrivacy({ autoJoinMessage: !settings.autoJoinMessage });
        return;
      case "autoLeave":
        updatePrivacy({ autoLeaveMessage: !settings.autoLeaveMessage });
        return;
      case "autoAway":
        updatePrivacy({ autoAwayMessage: !settings.autoAwayMessage });
        return;
      default:
        beginPrivacyEdit(row);
        return;
    }
  };

  const handlePrivacyInput = (value: string) => {
    setPrivacyInput(value);
    setPrivacyInputError(false);
  };

  const commitPrivacyEdit = () => {
    const row = editingPrivacyId();
    if (!row) return;
    const value = privacyInput();
    if (row === "maximum") {
      if (!/^\d+$/.test(value.trim())) {
        setPrivacyInputError(true);
        return;
      }
      updatePrivacy({ maxDialogs: value.trim() });
    } else if (row === "rejectMessage") {
      updatePrivacy({ rejectMessage: value });
    } else if (row === "joinMessage") {
      updatePrivacy({ joinMessage: value });
    } else if (row === "leaveMessage") {
      updatePrivacy({ leaveMessage: value });
    } else if (row === "warning") {
      updatePrivacy({ warningMessage: value });
    } else if (row === "awayMessage") {
      updatePrivacy({ awayMessage: value });
    }
    cancelPrivacyEdit();
  };


  const selectedFormatRow = () =>
    Math.max(0, Math.min(formatIndex(), TEXT_FORMAT_AREAS.length - 1));

  const changeTextFormat = (area: TextFormatArea, direction: 1 | -1) => {
    const current = textFormatting();
    options.onTextFormatting?.({
      ...current,
      [area]: cycleTextFormat(current[area], direction),
    });
  };


  const updateColorOverrides = (next: ColorOverrides) => {
    options.onColorOverrides?.(next);
  };

  const selectedColorRow = () =>
    Math.max(0, Math.min(colorIndex(), SETTINGS_COLOR_ROW_COUNT - 1));

  const selectedColorId = (): ColorSettingId | null =>
    COLOR_SETTINGS[selectedColorRow()]?.id ?? null;

  const changeColor = (id: ColorSettingId, direction: 1 | -1) => {
    const current = getThemeColor(theme, id);
    const next = cycleColor(theme, current, direction);
    updateColorOverrides({ ...colorOverrides(), [id]: next });
  };

  const changeTransparency = (direction: 1 | -1) => {
    const next = cycleTransparency(
      options.transparentBackground ?? false,
      direction,
    );
    options.onTransparentBackground?.(next);
  };

  const setTransparentBackground = (enabled: boolean) => {
    options.onTransparentBackground?.(enabled);
  };

  const resetColor = (id: ColorSettingId) => {
    const current = colorOverrides();
    if (!(id in current)) return;
    const next: ColorOverrides = { ...current };
    delete next[id];
    updateColorOverrides(next);
  };

  const resetAllColors = () => {
    updateColorOverrides({});
  };

  const beginColorEdit = (id: ColorSettingId) => {
    setEditingColor(id);
    setColorInput(getThemeColor(theme, id));
    setColorInputError(false);
  };

  const handleColorInput = (value: string) => {
    setColorInput(value);
    setColorInputError(false);
  };

  const commitColorEdit = () => {
    const id = editingColor();
    if (!id) return;
    const normalized = normalizeHexColor(colorInput());
    if (!normalized) {
      setColorInputError(true);
      return;
    }
    updateColorOverrides({ ...colorOverrides(), [id]: normalized });
    cancelColorEdit();
  };

  const selectedTemplateRow = () =>
    Math.max(0, Math.min(templateIndex(), TEMPLATE_DEFINITIONS.length - 1));

  const selectedTemplateDefinition = () =>
    TEMPLATE_DEFINITIONS[selectedTemplateRow()] ?? null;

  const beginTemplateEdit = (id: TemplateId) => {
    setEditingTemplateId(id);
    setTemplateInput(resolveTemplate(id, templateOverrides()));
  };

  const handleTemplateInput = (value: string) => {
    setTemplateInput(value);
  };

  const commitTemplateEdit = () => {
    const id = editingTemplateId();
    if (!id) return;
    options.onTemplateOverrides?.(
      updateTemplateOverride(templateOverrides(), id, templateInput()),
    );
    cancelTemplateEdit();
  };

  const resetTemplate = (id: TemplateId) => {
    const current = templateOverrides();
    if (!(id in current)) return;
    const next: TemplateOverrides = { ...current };
    delete next[id];
    options.onTemplateOverrides?.(next);
  };


  const handleKey = (key: KeyEvent, closeOverlay: () => void) => {
    if (editingTemplateId() !== null) {
      if (key.name === "escape") {
        key.preventDefault();
        cancelTemplateEdit();
        return;
      }
      if (isEnterKey(key)) {
        key.preventDefault();
        commitTemplateEdit();
        return;
      }
      if (key.name === "tab") {
        key.preventDefault();
        return;
      }
      return;
    }
    if (editingPrivacyId() !== null) {
      if (key.name === "escape") {
        key.preventDefault();
        cancelPrivacyEdit();
        return;
      }
      if (isEnterKey(key)) {
        key.preventDefault();
        commitPrivacyEdit();
        return;
      }
      if (key.name === "tab") {
        key.preventDefault();
        return;
      }
      return;
    }
    if (editingColor() !== null) {
      if (key.name === "escape") {
        key.preventDefault();
        cancelColorEdit();
        return;
      }
      if (isEnterKey(key)) {
        key.preventDefault();
        commitColorEdit();
        return;
      }
      if (key.name === "tab") {
        key.preventDefault();
        return;
      }
      return;
    }

    if (key.name === "escape") {
      key.preventDefault();
      closeOverlay();
      return;
    }
    if (key.name === "tab") {
      key.preventDefault();
      changeSettingsTab(cycleSettingsTab(settingsTab(), key.shift ? -1 : 1));
      return;
    }

    if (settingsTab() === "privacy") {
      if (key.name === "up" || key.name === "down") {
        key.preventDefault();
        const direction = key.name === "up" ? -1 : 1;
        setPrivacyIndex((current) =>
          cycleIndex(current, SETTINGS_PRIVACY_ROWS.length, direction),
        );
        return;
      }
      const index = Math.max(
        0,
        Math.min(privacyIndex(), SETTINGS_PRIVACY_ROWS.length - 1),
      );
      if (key.name === "left" || key.name === "right") {
        key.preventDefault();
        changePrivacySetting(index, key.name === "left" ? -1 : 1);
        return;
      }
      if (isEnterKey(key)) {
        key.preventDefault();
        activatePrivacyRow(index);
        return;
      }
      return;
    }

    if (settingsTab() === "general") {
      if (key.name === "up" || key.name === "down") {
        key.preventDefault();
        const direction = key.name === "up" ? -1 : 1;
        setSettingsIndex((current) =>
          cycleIndex(current, SETTINGS_ROWS.length, direction),
        );
        return;
      }
      if (
        key.name === "left" ||
        key.name === "right" ||
        isEnterKey(key)
      ) {
        key.preventDefault();
        const direction = key.name === "left" ? -1 : 1;
        const index = Math.max(
          0,
          Math.min(settingsIndex(), SETTINGS_ROWS.length - 1),
        );
        changeSetting(index, direction);
        return;
      }
      return;
    }

    if (settingsTab() === "formatting") {
      if (key.name === "up" || key.name === "down") {
        key.preventDefault();
        const direction = key.name === "up" ? -1 : 1;
        setFormatIndex((current) =>
          cycleIndex(current, TEXT_FORMAT_AREAS.length, direction),
        );
        return;
      }
      if (
        key.name === "left" ||
        key.name === "right" ||
        isEnterKey(key)
      ) {
        key.preventDefault();
        const direction = key.name === "left" ? -1 : 1;
        const area = TEXT_FORMAT_AREAS[selectedFormatRow()];
        if (area) changeTextFormat(area, direction);
        return;
      }
      return;
    }

    if (settingsTab() === "templates") {
      if (key.name === "up" || key.name === "down") {
        key.preventDefault();
        const direction = key.name === "up" ? -1 : 1;
        setTemplateIndex((current) =>
          cycleIndex(current, TEMPLATE_DEFINITIONS.length, direction),
        );
        return;
      }
      const definition = selectedTemplateDefinition();
      if (!definition) return;
      if (isEnterKey(key)) {
        key.preventDefault();
        beginTemplateEdit(definition.id);
        return;
      }
      if (key.name === "backspace" || key.name === "delete") {
        key.preventDefault();
        resetTemplate(definition.id);
        return;
      }
      return;
    }

    if (settingsTab() === "colors") {
      if (key.name === "up" || key.name === "down") {
        key.preventDefault();
        const direction = key.name === "up" ? -1 : 1;
        setColorIndex((current) =>
          cycleIndex(current, SETTINGS_COLOR_ROW_COUNT, direction),
        );
        return;
      }
      const id = selectedColorId();
      const transparencySelected =
        selectedColorRow() === SETTINGS_TRANSPARENCY_ROW;
      if (key.name === "left" || key.name === "right") {
        key.preventDefault();
        const direction = key.name === "left" ? -1 : 1;
        if (transparencySelected) changeTransparency(direction);
        else if (id) changeColor(id, direction);
        return;
      }
      if (isEnterKey(key)) {
        key.preventDefault();
        if (transparencySelected) {
          changeTransparency(1);
        } else if (id) {
          beginColorEdit(id);
        } else {
          resetAllColors();
        }
        return;
      }
      if (key.name === "backspace" || key.name === "delete") {
        key.preventDefault();
        if (id) resetColor(id);
        return;
      }
    }
  };

  return {
    open,
    close,
    handleKey,
    settingsIndex,
    setSettingsIndex,
    settingsTab,
    changeSettingsTab,
    colorIndex,
    setColorIndex,
    formatIndex,
    setFormatIndex,
    privacyIndex,
    setPrivacyIndex,
    editingPrivacyId,
    privacyInput,
    privacyInputError,
    editingColorId: editingColor,
    colorInput,
    colorInputError,
    themePreference: () => options.themePreference,
    sidebarPreference: (): SidebarPreference =>
      options.sidebarPreference ?? null,
    sidebarPosition: (): SidebarPosition =>
      options.sidebarPosition ?? DEFAULT_SIDEBAR_POSITION,
    rejoinOnIdle: (): boolean => options.rejoinOnIdle ?? false,
    highlightMentions: (): boolean => options.highlightMentions ?? true,
    showTimestamps: (): boolean => options.showTimestamps ?? true,
    showAwayBackMessages: (): boolean =>
      options.showAwayBackMessages ?? true,
    autoUpdateCheck: (): boolean => options.autoUpdateCheck ?? true,
    chatBufferLimit: (): ChatBufferLimit =>
      options.chatBufferLimit ?? DEFAULT_CHAT_BUFFER_LIMIT,
    terminalBackground: (): boolean => options.terminalBackground ?? true,
    imageProtocol: (): ImageProtocolPreference =>
      options.imageProtocol ?? DEFAULT_IMAGE_PROTOCOL,
    textFormatting,
    transparentBackground: (): boolean =>
      options.transparentBackground ?? false,
    colorOverrides,
    privacySettings,
    templateOverrides,
    templateIndex,
    setTemplateIndex,
    editingTemplateId,
    templateInput,
    changeSetting,
    changeTextFormat,
    changeColor,
    resetColor,
    resetAllColors,
    setTransparentBackground,
    changePrivacySetting,
    activatePrivacyRow,
    beginPrivacyEdit,
    handlePrivacyInput,
    commitPrivacyEdit,
    cancelPrivacyEdit,
    beginColorEdit,
    handleColorInput,
    commitColorEdit,
    cancelColorEdit,
    beginTemplateEdit,
    handleTemplateInput,
    commitTemplateEdit,
    cancelTemplateEdit,
    resetTemplate,
  };
}

export type SettingsController = ReturnType<typeof createSettingsController>;

export function SettingsControllerOverlay(props: {
  controller: SettingsController;
  onClose(): void;
}): JSX.Element {
  const controller = props.controller;
  return (
    <SettingsOverlay
      onClose={props.onClose}
      tab={controller.settingsTab()}
      onTabChange={controller.changeSettingsTab}
      selectedIndex={controller.settingsIndex()}
      themePreference={controller.themePreference()}
      sidebarPreference={controller.sidebarPreference()}
      sidebarPosition={controller.sidebarPosition()}
      rejoinOnIdle={controller.rejoinOnIdle()}
      highlightMentions={controller.highlightMentions()}
      autoUpdateCheck={controller.autoUpdateCheck()}
      chatBufferLimit={controller.chatBufferLimit()}
      terminalBackground={controller.terminalBackground()}
      imageProtocol={controller.imageProtocol()}
      showTimestamps={controller.showTimestamps()}
      showAwayBackMessages={controller.showAwayBackMessages()}
      colorOverrides={controller.colorOverrides()}
      colorIndex={controller.colorIndex()}
      privacySettings={controller.privacySettings()}
      privacyIndex={controller.privacyIndex()}
      editingPrivacyId={controller.editingPrivacyId()}
      privacyInput={controller.privacyInput()}
      privacyInputError={controller.privacyInputError()}
      textFormatting={controller.textFormatting()}
      formatIndex={controller.formatIndex()}
      editingColorId={controller.editingColorId()}
      colorInput={controller.colorInput()}
      colorInputError={controller.colorInputError()}
      onSelect={controller.setSettingsIndex}
      onChange={controller.changeSetting}
      onColorSelect={controller.setColorIndex}
      onFormatSelect={controller.setFormatIndex}
      onTextFormatChange={controller.changeTextFormat}
      onColorChange={controller.changeColor}
      onColorReset={controller.resetColor}
      onColorResetAll={controller.resetAllColors}
      transparentBackground={controller.transparentBackground()}
      onTransparentBackground={controller.setTransparentBackground}
      onPrivacySelect={controller.setPrivacyIndex}
      onPrivacyChange={controller.changePrivacySetting}
      onPrivacyActivate={controller.activatePrivacyRow}
      onBeginPrivacyEdit={controller.beginPrivacyEdit}
      onPrivacyInput={controller.handlePrivacyInput}
      onCommitPrivacyEdit={controller.commitPrivacyEdit}
      onCancelPrivacyEdit={controller.cancelPrivacyEdit}
      onBeginColorEdit={controller.beginColorEdit}
      onColorInput={controller.handleColorInput}
      onCommitColorEdit={controller.commitColorEdit}
      onCancelColorEdit={controller.cancelColorEdit}
      templateOverrides={controller.templateOverrides()}
      templateIndex={controller.templateIndex()}
      editingTemplateId={controller.editingTemplateId()}
      templateInput={controller.templateInput()}
      onTemplateSelect={controller.setTemplateIndex}
      onBeginTemplateEdit={controller.beginTemplateEdit}
      onTemplateInput={controller.handleTemplateInput}
      onCommitTemplateEdit={controller.commitTemplateEdit}
      onCancelTemplateEdit={controller.cancelTemplateEdit}
      onTemplateReset={controller.resetTemplate}
    />
  );
}
