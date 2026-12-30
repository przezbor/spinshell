
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  type JSX,
} from "solid-js";
import { useKeyboard, useTerminalDimensions } from "@opentui/solid";
import type { MouseEvent as OpenTUIMouseEvent } from "@opentui/core";
import { t, tKey } from "../i18n";
import { useTheme } from "../theme";
import packageJson from "../../package.json";
import { ModalFrame } from "./Overlays";
import { ShimmerText } from "./ShimmerText";
import type { Feedback } from "./types";

const LEFT_BUTTON = 0;

function isEnterKey(key: { name: string }): boolean {
  return (
    key.name === "return" ||
    key.name === "enter" ||
    key.name === "kpenter" ||
    key.name === "linefeed"
  );
}

export type UpdateModalView =
  | { phase: "checking" }
  | { phase: "available"; version: string }
  | { phase: "installing"; version: string }
  | { phase: "installed"; version: string }
  | { phase: "up-to-date" }
  | { phase: "error"; feedback: Feedback };

export interface UpdateModalProps {
  view: UpdateModalView;
  onInstall(version: string): void;
  onClose(): void;
  onQuit(): void;
}

interface DialogButton {
  id: "skip" | "update" | "restart";
  label: string;
  run(): void;
}

export function UpdateModal(props: UpdateModalProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const [active, setActive] = createSignal(0);

  const cardWidth = () => Math.min(60, Math.max(32, dims().width - 6));

  const available = () =>
    props.view.phase === "available" ? props.view : null;
  const installing = () =>
    props.view.phase === "installing" ? props.view : null;
  const installed = () =>
    props.view.phase === "installed" ? props.view : null;
  const errorView = () => (props.view.phase === "error" ? props.view : null);

  const buttons = createMemo<DialogButton[]>(() => {
    const view = props.view;
    if (view.phase === "installing") return [];
    const list: DialogButton[] = [
      { id: "skip", label: t("update.skip"), run: () => props.onClose() },
    ];
    if (view.phase === "available") {
      list.push({
        id: "update",
        label: t("update.install"),
        run: () => props.onInstall(view.version),
      });
    } else if (view.phase === "installed") {
      list.push({
        id: "restart",
        label: t("update.restart"),
        run: () => props.onQuit(),
      });
    }
    return list;
  });

  createEffect(() => {
    setActive(Math.max(0, buttons().length - 1));
  });

  const move = (step: number) => {
    const count = buttons().length;
    if (count === 0) return;
    setActive((value) => (value + step + count) % count);
  };

  useKeyboard((key) => {
    if (key.ctrl && key.name === "c") {
      key.preventDefault();
      props.onQuit();
      return;
    }
    if (key.name === "escape") {
      key.preventDefault();
      props.onClose();
      return;
    }
    if (key.name === "tab") {
      key.preventDefault();
      move(key.shift ? -1 : 1);
      return;
    }
    if (key.name === "left") {
      key.preventDefault();
      move(-1);
      return;
    }
    if (key.name === "right") {
      key.preventDefault();
      move(1);
      return;
    }
    if (isEnterKey(key)) {
      const list = buttons();
      if (list.length === 0) return;
      key.preventDefault();
      const button = list[Math.max(0, Math.min(active(), list.length - 1))];
      button?.run();
    }
  });

  const handleCloseMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onClose();
  };

  const title = () => {
    const phase = props.view.phase;
    if (phase === "installing") {
      return t("update.title.installing", { app: t("app.product") });
    }
    if (phase === "available") return t("update.title.available");
    return t("update.title.generic");
  };

  return (
    <ModalFrame cardWidth={cardWidth()}>
      <box
        flexDirection="row"
        width="100%"
        alignItems="center"
        justifyContent="space-between"
        flexShrink={0}
      >
        <text wrapMode="none" selectable={false}>
          <b>{title()}</b>
        </text>
        <text
          wrapMode="none"
          fg={theme.text.muted}
          selectable={false}
          onMouseDown={handleCloseMouseDown}
        >
          {t("update.esc")}
        </text>
      </box>

      <box flexDirection="column" width="100%" marginTop={1} flexShrink={0}>
        <Show when={props.view.phase === "checking"}>
          <ShimmerText
            text={t("home.update.checking")}
            baseColor={theme.text.muted}
            highlightColor={theme.text.base}
          />
        </Show>

        <Show when={available()}>
          {(view) => (
            <box flexDirection="column" width="100%">
              <text wrapMode="none" selectable={false}>
                <b>
                  <span style={{ fg: theme.accent[300] }}>
                    {t("update.versionChange", {
                      current: packageJson.version,
                      next: view().version,
                    })}
                  </span>
                </b>
              </text>
              <text
                fg={theme.text.muted}
                wrapMode="word"
                width="100%"
                marginTop={1}
                selectable={false}
              >
                {t("update.availableBody", { app: t("app.product") })}
              </text>
            </box>
          )}
        </Show>

        <Show when={installing()}>
          {(view) => (
            <ShimmerText
              text={t("update.installing", {
                app: t("app.product"),
                version: view().version,
              })}
              baseColor={theme.text.muted}
              highlightColor={theme.text.base}
            />
          )}
        </Show>

        <Show when={installed()}>
          {(view) => (
            <box flexDirection="column" width="100%">
              <text wrapMode="none" selectable={false}>
                <b>
                  <span style={{ fg: theme.status.success }}>
                    {t("update.installedHeadline", { version: view().version })}
                  </span>
                </b>
              </text>
              <text
                fg={theme.text.muted}
                wrapMode="word"
                width="100%"
                marginTop={1}
                selectable={false}
              >
                {t("update.installedBody", { app: t("app.product") })}
              </text>
            </box>
          )}
        </Show>

        <Show when={props.view.phase === "up-to-date"}>
          <text
            fg={theme.text.muted}
            wrapMode="word"
            width="100%"
            selectable={false}
          >
            {t("home.update.upToDate")}
          </text>
        </Show>

        <Show when={errorView()}>
          {(view) => (
            <text
              fg={theme.status.error}
              wrapMode="word"
              width="100%"
              selectable={false}
            >
              {tKey(view().feedback.key, view().feedback.params)}
            </text>
          )}
        </Show>
      </box>

      <Show when={buttons().length > 0}>
        <box
          flexDirection="row"
          width="100%"
          justifyContent="flex-end"
          gap={1}
          marginTop={1}
          flexShrink={0}
        >
          <For each={buttons()}>
            {(button, index) => (
              <box
                paddingLeft={1}
                paddingRight={1}
                backgroundColor={
                  active() === index() ? theme.primary.base : undefined
                }
                onMouseOver={() => setActive(index())}
                onMouseDown={(event) => {
                  if (event.button !== LEFT_BUTTON) return;
                  event.preventDefault();
                  event.stopPropagation();
                  setActive(index());
                  button.run();
                }}
              >
                <text
                  wrapMode="none"
                  fg={
                    active() === index()
                      ? theme.primary.text
                      : theme.text.muted
                  }
                  selectable={false}
                >
                  {button.label}
                </text>
              </box>
            )}
          </For>
        </box>
      </Show>
    </ModalFrame>
  );
}
