
import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import { useKeyboard, usePaste, useTerminalDimensions } from "@opentui/solid";
import type {
  BoxRenderable,
  InputRenderable,
  KeyEvent,
  MouseEvent as OpenTUIMouseEvent,
} from "@opentui/core";
import { t, tKey } from "../i18n";
import {
  DEFAULT_TARGETS,
  TARGET_IDS,
  type TargetId,
} from "../spinchat/targets";
import { useTheme } from "../theme";
import { CloseHint, ModalFrame } from "./Overlays";
import { useBlinkingCursor } from "./cursor";
import type { MessageRef } from "./types";

type FocusIndex = 0 | 1 | 2 | 3;
type FieldIndex = 0 | 1;
type CursorPlacement = "keep" | "end" | "click";

const PASSWORD_MASK = "•";

const LEFT_BUTTON = 0;

function isEnterKey(key: { name: string }): boolean {
  return (
    key.name === "return" ||
    key.name === "enter" ||
    key.name === "kpenter" ||
    key.name === "linefeed"
  );
}

const CARD_CHROME_X = 6;
const FIELD_COLUMN_GAP = 3;
const SIDE_BY_SIDE_MIN_WIDTH = 64;
const SIDE_BY_SIDE_MAX_WIDTH = 80;
const STACKED_MAX_WIDTH = 72;

export interface Credentials {
  user: string;
  password: string;
  target: TargetId;
  remember: boolean;
}

export interface CredentialsScreenProps {
  initialTarget: TargetId;
  initialUser?: string;
  initialPassword?: string;
  initialRemember?: boolean;
  onSave(credentials: Credentials): void;
  onCancel(): void;
  onQuit(): void;
}

export function CredentialsScreen(props: CredentialsScreenProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();

  const [nickname, setNickname] = createSignal(props.initialUser ?? "");
  const [password, setPassword] = createSignal(props.initialPassword ?? "");
  const [passwordCursor, setPasswordCursor] = createSignal(
    Array.from(props.initialPassword ?? "").length,
  );
  const [selectedTarget, setSelectedTarget] = createSignal<TargetId>(
    props.initialTarget,
  );
  const [remember, setRemember] = createSignal(props.initialRemember ?? false);
  const [focusIndex, setFocusIndex] = createSignal<FocusIndex>(0);
  const [localError, setLocalError] = createSignal<MessageRef | null>(null);
  const [hoveredField, setHoveredField] = createSignal<FieldIndex | null>(null);
  const [hoveredTarget, setHoveredTarget] = createSignal<TargetId | null>(null);
  const [rememberHovered, setRememberHovered] = createSignal(false);
  const [saveHovered, setSaveHovered] = createSignal(false);

  let nicknameBox: BoxRenderable | undefined;
  let nicknameInput: InputRenderable | undefined;
  let passwordBox: BoxRenderable | undefined;

  // passwortfeld hat kein fokussiertes input (opentui kann nicht maskieren); eingabe
  // laeuft ueber den globalen tastatur-handler und wird als maskenzeichen gerendert.
  // klartext bleibt ausschliesslich im signal.
  const passwordChars = createMemo(() => Array.from(password()));
  const passwordFocused = () => focusIndex() === 1;
  const blink = useBlinkingCursor(
    () => focusIndex() === 0 || focusIndex() === 1,
  );
  const passwordCursorVisible = () =>
    passwordFocused() && blink.visible();

  const updatePassword = (next: string, cursor: number) => {
    setPassword(next);
    const max = Array.from(next).length;
    setPasswordCursor(Math.max(0, Math.min(cursor, max)));
    blink.reset();
    if (localError()) setLocalError(null);
  };

  const replacePasswordRange = (
    start: number,
    deleteCount: number,
    insert: string,
  ) => {
    const chars = Array.from(password());
    const at = Math.max(0, Math.min(start, chars.length));
    const inserted = Array.from(insert);
    const next = [
      ...chars.slice(0, at),
      ...inserted,
      ...chars.slice(at + deleteCount),
    ];
    updatePassword(next.join(""), at + inserted.length);
  };

  const insertPasswordText = (text: string) => {
    const clean = text.replace(/[\u0000-\u001f\u007f]/g, "");
    if (clean.length === 0) return;
    replacePasswordRange(passwordCursor(), 0, clean);
  };

  const cycleFocus = (delta: number) => {
    const next = (((focusIndex() + delta) % 4) + 4) % 4;
    setFocusIndex(next as FocusIndex);
    if (next === 0 || next === 1) blink.reset();
  };

  const toggleRemember = () => {
    setRemember((value) => !value);
    if (localError()) setLocalError(null);
  };

  const cycleTarget = (delta: number) => {
    const index = TARGET_IDS.indexOf(selectedTarget());
    const base = index < 0 ? 0 : index;
    const count = TARGET_IDS.length;
    const next = TARGET_IDS[(((base + delta) % count) + count) % count];
    if (!next) return;
    setSelectedTarget(next);
    setLocalError(null);
  };

  const save = () => {
    const user = nickname().trim();
    if (user.length === 0) {
      setLocalError({ key: "login.error.nicknameRequired" });
      setFocusIndex(0);
      return;
    }
    if (password().length === 0) {
      setLocalError({ key: "login.error.passwordRequired" });
      setFocusIndex(1);
      return;
    }
    setLocalError(null);
    props.onSave({
      user,
      password: password(),
      target: selectedTarget(),
      remember: remember(),
    });
  };


  const handleFieldMouseDown = (
    event: OpenTUIMouseEvent,
    index: FieldIndex,
    cursor: CursorPlacement,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    setFocusIndex(index);
    blink.reset();
    if (index === 0) {
      if (cursor === "keep" || !nicknameBox || !nicknameInput) return;
      const contentLeft = nicknameBox.screenX + 2;
      const max = Bun.stringWidth(nickname());
      const col = cursor === "end" ? max : event.x - contentLeft;
      nicknameInput.setCursor(0, Math.max(0, Math.min(col, max)));
      return;
    }
    if (cursor !== "click" || !passwordBox) return;
    const contentLeft = passwordBox.screenX + 2;
    const max = passwordChars().length;
    setPasswordCursor(Math.max(0, Math.min(event.x - contentLeft, max)));
  };

  const selectTarget = (id: TargetId) => {
    setFocusIndex(2);
    setLocalError(null);
    if (selectedTarget() !== id) setSelectedTarget(id);
  };

  const handleRememberMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    setFocusIndex(3);
    toggleRemember();
  };

  const hoverTarget = (id: TargetId) => {
    setHoveredTarget(id);
  };

  const leaveTarget = (id: TargetId) => {
    setHoveredTarget((current) => (current === id ? null : current));
  };

  const handlePasswordKey = (key: KeyEvent): boolean => {
    const name = key.name;
    const chars = Array.from(password());
    const cursor = Math.max(0, Math.min(passwordCursor(), chars.length));

    if (isEnterKey(key)) {
      save();
      return true;
    }
    if (name === "backspace") {
      if (cursor > 0) replacePasswordRange(cursor - 1, 1, "");
      return true;
    }
    if (name === "delete") {
      if (cursor < chars.length) replacePasswordRange(cursor, 1, "");
      return true;
    }
    if (name === "left") {
      setPasswordCursor(Math.max(0, cursor - 1));
      blink.reset();
      return true;
    }
    if (name === "right") {
      setPasswordCursor(Math.min(chars.length, cursor + 1));
      blink.reset();
      return true;
    }
    if (name === "home") {
      setPasswordCursor(0);
      blink.reset();
      return true;
    }
    if (name === "end") {
      setPasswordCursor(chars.length);
      blink.reset();
      return true;
    }
    if (key.ctrl && !key.meta && !key.super && !key.hyper) {
      if (name === "u") {
        if (chars.length > 0) updatePassword("", 0);
        return true;
      }
      if (name === "a") {
        setPasswordCursor(0);
        blink.reset();
        return true;
      }
      if (name === "e") {
        setPasswordCursor(chars.length);
        blink.reset();
        return true;
      }
      return false;
    }
    if (key.ctrl || key.meta || key.super || key.hyper) return false;
    if (name === "space") {
      replacePasswordRange(cursor, 0, " ");
      return true;
    }
    const sequence = key.sequence;
    if (sequence && !/[\u0000-\u001f\u007f]/.test(sequence)) {
      replacePasswordRange(cursor, 0, sequence);
      return true;
    }
    return false;
  };

  usePaste((event) => {
    if (focusIndex() !== 1) return;
    event.preventDefault();
    insertPasswordText(new TextDecoder().decode(event.bytes));
  });

  useKeyboard((key) => {
    if (key.ctrl && key.name === "c") {
      key.preventDefault();
      props.onQuit();
      return;
    }
    if (key.name === "escape") {
      key.preventDefault();
      props.onCancel();
      return;
    }

    if (key.name === "tab") {
      key.preventDefault();
      cycleFocus(key.shift ? -1 : 1);
      return;
    }

    if (focusIndex() === 3) {
      if (key.name === "space") {
        key.preventDefault();
        toggleRemember();
        return;
      }
      if (isEnterKey(key)) {
        key.preventDefault();
        save();
      }
      return;
    }

    if (focusIndex() === 2) {
      if (key.name === "left") {
        key.preventDefault();
        cycleTarget(-1);
        return;
      }
      if (key.name === "right") {
        key.preventDefault();
        cycleTarget(1);
        return;
      }
      if (key.name === "return" || key.name === "enter") {
        key.preventDefault();
        setFocusIndex(0);
      }
      return;
    }

    if (focusIndex() === 1 && handlePasswordKey(key)) {
      key.preventDefault();
    }
  });


  const maskedBefore = () => {
    const count = passwordChars().length;
    if (!passwordFocused()) return PASSWORD_MASK.repeat(count);
    return PASSWORD_MASK.repeat(Math.min(passwordCursor(), count));
  };
  const cursorAtChar = () =>
    passwordFocused() && passwordCursor() < passwordChars().length;
  const cursorGlyph = () => {
    if (!passwordFocused()) return "";
    return cursorAtChar() ? PASSWORD_MASK : " ";
  };
  const cursorStyle = () => {
    if (!passwordCursorVisible()) return { fg: theme.text.base };
    return {
      fg: cursorAtChar() ? theme.background.input : theme.accent[300],
      bg: theme.accent[300],
    };
  };
  const maskedAfter = () => {
    const count = passwordChars().length;
    if (!passwordFocused()) return "";
    const consumed =
      Math.min(passwordCursor(), count) + (cursorAtChar() ? 1 : 0);
    return PASSWORD_MASK.repeat(Math.max(0, count - consumed));
  };

  const sideBySide = () => dims().width >= SIDE_BY_SIDE_MIN_WIDTH;
  const cardWidth = () =>
    sideBySide()
      ? Math.min(SIDE_BY_SIDE_MAX_WIDTH, Math.max(56, dims().width - 6))
      : Math.max(20, Math.min(STACKED_MAX_WIDTH, dims().width - 6));
  const innerWidth = () => Math.max(20, cardWidth() - CARD_CHROME_X);
  const targetColumnWidth = () => {
    const longest = Math.max(
      ...TARGET_IDS.map((id) => tKey(DEFAULT_TARGETS[id].labelKey).length),
    );
    return Math.min(28, longest + 3);
  };
  const fieldColumnWidth = () =>
    Math.max(20, innerWidth() - targetColumnWidth() - FIELD_COLUMN_GAP);

  const compactCard = () => dims().height < 25;
  const showSubtitle = () => dims().height >= 24;
  const stackedMargins = () => (dims().height >= 28 ? 1 : 0);

  const fieldBorder = (index: FieldIndex) => {
    if (focusIndex() === index) return theme.border.focused;
    if (hoveredField() === index) return theme.border.selected;
    return theme.border.base;
  };
  const fieldLabel = (index: FieldIndex) => {
    if (focusIndex() === index) return theme.accent[300];
    if (hoveredField() === index) return theme.text.base;
    return theme.text.muted;
  };

  const targetLabel = () => {
    if (focusIndex() === 2) return theme.accent[300];
    if (hoveredTarget() !== null) return theme.text.base;
    return theme.text.muted;
  };

  const optionBackground = (id: TargetId) => {
    const active = selectedTarget() === id;
    const hovered = hoveredTarget() === id;
    if (active) {
      return focusIndex() === 2 || hovered
        ? theme.background.selected
        : theme.background.hovered;
    }
    return hovered ? theme.background.hovered : undefined;
  };

  const optionForeground = (id: TargetId) => {
    const active = selectedTarget() === id;
    if (active) return theme.accent[300];
    if (focusIndex() === 2 || hoveredTarget() === id) return theme.text.base;
    return theme.text.muted;
  };

  const rememberLabelColor = () => {
    if (focusIndex() === 3) return theme.accent[300];
    if (rememberHovered()) return theme.text.base;
    return theme.text.muted;
  };
  const rememberBackground = () => {
    if (focusIndex() === 3) return theme.background.selected;
    if (rememberHovered()) return theme.background.hovered;
    return undefined;
  };
  const rememberBoxColor = () => {
    if (remember()) return theme.accent[300];
    return rememberLabelColor();
  };

  const saveBackground = () =>
    saveHovered() ? theme.primary.$hovered : theme.primary.base;
  const saveForeground = () => theme.primary.text;

  const targetOption = (id: TargetId, vertical: boolean): JSX.Element => (
    <box
      height={1}
      width={vertical ? "100%" : "auto"}
      flexShrink={0}
      marginRight={vertical ? undefined : 1}
      paddingRight={1}
      backgroundColor={optionBackground(id)}
      onMouseOver={() => hoverTarget(id)}
      onMouseOut={() => leaveTarget(id)}
      onMouseDown={(event) => {
        if (event.button !== LEFT_BUTTON) return;
        event.preventDefault();
        event.stopPropagation();
        selectTarget(id);
      }}
    >
      <text wrapMode="none" fg={optionForeground(id)} selectable={false}>
        {selectedTarget() === id ? "● " : "○ "}
        {tKey(DEFAULT_TARGETS[id].labelKey)}
      </text>
    </box>
  );

  const nicknameField = (): JSX.Element => (
    <box
      flexDirection="column"
      width="100%"
      onMouseOver={() => {
        setHoveredField(0);
      }}
      onMouseOut={() => {
        setHoveredField((current) => (current === 0 ? null : current));
      }}
    >
      <text
        fg={fieldLabel(0)}
        wrapMode="none"
        selectable={false}
        onMouseDown={(event) => handleFieldMouseDown(event, 0, "end")}
      >
        <b>{t("login.nickname")}</b>
      </text>
      <box
        ref={(element) => {
          nicknameBox = element;
        }}
        width="100%"
        height={3}
        border
        borderStyle="rounded"
        borderColor={fieldBorder(0)}
        backgroundColor={theme.background.input}
        paddingLeft={1}
        paddingRight={1}
        onMouseDown={(event) => handleFieldMouseDown(event, 0, "click")}
      >
        <input
          ref={(element) => {
            nicknameInput = element;
          }}
          width="100%"
          value={nickname()}
          focused={focusIndex() === 0}
          onInput={(value) => {
            setNickname(value);
            blink.reset();
            if (localError()) setLocalError(null);
          }}
          onSubmit={save}
          placeholder={t("login.nicknamePlaceholder")}
          placeholderColor={theme.text.faint}
          backgroundColor={theme.background.input}
          focusedBackgroundColor={theme.background.input}
          textColor={theme.text.base}
          focusedTextColor={theme.text.base}
          cursorColor={theme.accent[300]}
          showCursor={false}
        />
      </box>
    </box>
  );

  const passwordField = (): JSX.Element => (
    <box
      flexDirection="column"
      width="100%"
      onMouseOver={() => {
        setHoveredField(1);
      }}
      onMouseOut={() => {
        setHoveredField((current) => (current === 1 ? null : current));
      }}
    >
      <text
        fg={fieldLabel(1)}
        wrapMode="none"
        selectable={false}
        onMouseDown={(event) => handleFieldMouseDown(event, 1, "keep")}
      >
        <b>{t("login.password")}</b>
      </text>
      <box
        ref={(element) => {
          passwordBox = element;
        }}
        width="100%"
        height={3}
        border
        borderStyle="rounded"
        borderColor={fieldBorder(1)}
        backgroundColor={theme.background.input}
        paddingLeft={1}
        paddingRight={1}
        onMouseDown={(event) => handleFieldMouseDown(event, 1, "click")}
      >
        <Show
          when={passwordChars().length > 0}
          fallback={
            <text
              width="100%"
              wrapMode="none"
              fg={theme.text.faint}
              selectable={false}
            >
              <Show when={passwordCursorVisible()}>
                <span
                  style={{
                    fg: theme.background.input,
                    bg: theme.accent[300],
                  }}
                >
                  {" "}
                </span>
              </Show>
              <span style={{ fg: theme.text.faint }}>
                {passwordFocused()
                  ? ` ${t("login.passwordPlaceholder")}`
                  : t("login.passwordPlaceholder")}
              </span>
            </text>
          }
        >
          <text
            width="100%"
            wrapMode="none"
            fg={theme.text.base}
            height={1}
            selectable={false}
          >
            <span>{maskedBefore()}</span>
            <span style={cursorStyle()}>{cursorGlyph()}</span>
            <span>{maskedAfter()}</span>
          </text>
        </Show>
      </box>
    </box>
  );

  const networkBlock = (vertical: boolean): JSX.Element => (
    <box
      flexDirection="column"
      width={vertical ? targetColumnWidth() : "100%"}
      flexShrink={vertical ? 0 : undefined}
    >
      <text wrapMode="none" truncate fg={targetLabel()} selectable={false}>
        <b>
          {focusIndex() === 2 ? "› " : "  "}
          {t("target.label")}
        </b>
      </text>
      <box
        flexDirection={vertical ? "column" : "row"}
        flexWrap={vertical ? undefined : "wrap"}
        width="100%"
      >
        <For each={TARGET_IDS}>
          {(id) => targetOption(id, vertical)}
        </For>
      </box>
    </box>
  );

  const rememberRow = (): JSX.Element => (
    <box
      flexDirection="row"
      width="100%"
      height={1}
      flexShrink={0}
      marginTop={sideBySide() ? 1 : stackedMargins()}
      backgroundColor={rememberBackground()}
      onMouseOver={() => setRememberHovered(true)}
      onMouseOut={() => setRememberHovered(false)}
      onMouseDown={handleRememberMouseDown}
    >
      <text
        wrapMode="none"
        truncate
        selectable={false}
        fg={rememberLabelColor()}
      >
        <b>
          <span style={{ fg: rememberBoxColor() }}>
            {remember() ? "[x]" : "[ ]"}
          </span>
        </b>
        <span> {t("credentials.remember")}</span>
      </text>
    </box>
  );

  const stackedBody = (): JSX.Element => (
    <box
      flexDirection="column"
      width="100%"
      marginTop={stackedMargins()}
    >
      {networkBlock(false)}
      {nicknameField()}
      {passwordField()}
    </box>
  );

  const sideBySideBody = (): JSX.Element => (
    <box
      flexDirection="row"
      width="100%"
      alignItems="flex-start"
      marginTop={compactCard() ? 0 : 1}
    >
      <box flexDirection="column" width={fieldColumnWidth()} flexShrink={0}>
        {nicknameField()}
        {passwordField()}
      </box>
      <box width={FIELD_COLUMN_GAP} flexShrink={0} />
      {networkBlock(true)}
    </box>
  );

  return (
    <ModalFrame
      cardWidth={cardWidth()}
      paddingY={compactCard() ? 0 : 1}
      onClose={props.onCancel}
      title={
        <text wrapMode="none" truncate selectable={false}>
          <b>
            <span style={{ fg: theme.accent[300] }}>
              {t("credentials.title")}
            </span>
          </b>
        </text>
      }
    >
      <Show when={showSubtitle()}>
        <text fg={theme.text.muted} wrapMode="word" selectable={false}>
          {t("credentials.subtitle")}
        </text>
      </Show>

      {sideBySide() ? sideBySideBody() : stackedBody()}

      {rememberRow()}

      <box
        flexDirection="row"
        alignSelf="flex-start"
        height={1}
        flexShrink={0}
        marginTop={sideBySide() ? 1 : stackedMargins()}
        backgroundColor={saveBackground()}
        paddingLeft={2}
        paddingRight={2}
        onMouseOver={() => setSaveHovered(true)}
        onMouseOut={() => setSaveHovered(false)}
        onMouseDown={(event) => {
          if (event.button !== LEFT_BUTTON) return;
          event.preventDefault();
          event.stopPropagation();
          save();
        }}
      >
        <text wrapMode="none" fg={saveForeground()} selectable={false}>
          <b>{`▸ ${t("credentials.save")}`}</b>
        </text>
      </box>

      <box width="100%" height={2} flexShrink={0}>
        <Show
          when={localError()}
          fallback={
            <text
              fg={remember() ? theme.status.warning : theme.text.faint}
              wrapMode="word"
              width="100%"
              selectable={false}
            >
              {remember()
                ? t("credentials.rememberNote")
                : t("login.privacyNote")}
            </text>
          }
        >
          {(error) => (
            <text
              fg={theme.status.error}
              wrapMode="word"
              width="100%"
              selectable={false}
            >
              {tKey(error().key, error().params)}
            </text>
          )}
        </Show>
      </box>

      <Show when={dims().height >= 22}>
        <CloseHint
          text={
            focusIndex() === 2
              ? t("login.targetHint")
              : focusIndex() === 3
                ? t("credentials.rememberHint")
                : t("credentials.hint")
          }
          onClose={props.onCancel}
          marginTop={sideBySide() ? 1 : stackedMargins()}
          wrapMode="none"
          truncate
        />
      </Show>
    </ModalFrame>
  );
}
