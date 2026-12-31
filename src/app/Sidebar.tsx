
import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import type {
  MouseEvent as OpenTUIMouseEvent,
  ScrollBoxRenderable,
} from "@opentui/core";
import { t, tPlural } from "../i18n";
import type {
  ChatState,
  DialogState,
  RoomState,
  RoomUserEntry,
} from "../spinchat/chat/client";
import {
  isMuted,
  statusHasFlag,
} from "../spinchat/chat/protocol";
import { reveal } from "../spinchat/obfuscation";
import { compareUserNicks } from "../spinchat/chat/userSort";
import { useTheme } from "../theme";
import type { ItermImageEventSource } from "../terminal/itermImage";
import {
  textFormatStyle,
  type ImageProtocolPreference,
  type TextFormatting,
} from "./settings";
import { DialogProfile, type DialogProfileState } from "./DialogProfile";
import { userBracketColor, userNickColor } from "./userColors";

export interface SidebarProps {
  state: ChatState;
  activeRoom: RoomState | null;
  activeDialog: DialogState | null;
  dialogProfile: DialogProfileState | null;
  imageEvents: ItermImageEventSource;
  imageProtocol?: ImageProtocolPreference;
  width: number;
  onSelectConsole?(): void;
  onSelectRoom?(room: string): void;
  onSelectDialog?(nick: string): void;
  onSelectUser?(nick: string): void;
  selectedUser?: string | null;
  textFormatting?: TextFormatting;
}

const AWAY_MARKER = "💤 ";
const LEFT_BUTTON = 0;

function wrappedLineCount(text: string, maxWidth: number): number {
  const width = Math.max(1, Math.floor(maxWidth));
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 1;

  let lines = 1;
  let used = 0;
  for (const word of words) {
    const wordWidth = Bun.stringWidth(word);
    if (used > 0 && used + 1 + wordWidth <= width) {
      used += 1 + wordWidth;
      continue;
    }
    if (used > 0) {
      lines += 1;
      used = 0;
    }
    if (wordWidth <= width) {
      used = wordWidth;
      continue;
    }
    lines += Math.floor((wordWidth - 1) / width);
    used = wordWidth % width || width;
  }
  return lines;
}

export function Sidebar(props: SidebarProps): JSX.Element {
  const theme = useTheme();
  const [hoveredKey, setHoveredKey] = createSignal<string | null>(null);
  const [profileScroll, setProfileScroll] =
    createSignal<ScrollBoxRenderable | null>(null);

  const handleRowMouseDown = (
    event: OpenTUIMouseEvent,
    onSelect?: () => void,
  ) => {
    if (event.button !== LEFT_BUTTON) return;
    if (!onSelect) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect();
  };

  const hoverBackground = (key: string) =>
    hoveredKey() === key ? theme.background.hovered : undefined;

  const clearHover = (key: string) =>
    setHoveredKey((current) => (current === key ? null : current));

  const userColor = (user: RoomUserEntry) => userNickColor(theme, user);

  const userFormat = () =>
    textFormatStyle(props.textFormatting?.userList ?? "normal");

  const users = createMemo<RoomUserEntry[]>((previous) => {
    const list = props.activeRoom?.users ?? [];
    const sorted = [...list].sort((a, b) =>
      compareUserNicks(a.nick, b.nick),
    );
    if (
      previous &&
      previous.length === sorted.length &&
      previous.every((user, index) => user === sorted[index])
    ) {
      return previous;
    }
    return sorted;
  });

  const isSelf = (nick: string): boolean =>
    nick.toLowerCase() === props.state.user.toLowerCase();

  const consoleActive = () => props.state.activeView === null;

  const isAway = (user: RoomUserEntry): boolean =>
    statusHasFlag(user.status, reveal("Xg=="));

  const sectionTextWidth = () => Math.max(1, props.width - 3);

  const roomsSectionHeight = () =>
    props.state.roomOrder.length > 0
      ? 1 + props.state.roomOrder.length
      : 1 +
        wrappedLineCount(t("sidebar.empty.rooms"), sectionTextWidth());

  const dialogsSectionHeight = () =>
    props.state.dialogOrder.length > 0
      ? 1 + props.state.dialogOrder.length
      : 1 +
        wrappedLineCount(t("sidebar.empty.dialogs"), sectionTextWidth());

  const topContentHeight = createMemo(
    () =>
      1 +
      2 +
      1 +
      roomsSectionHeight() +
      1 +
      dialogsSectionHeight(),
  );

  const verticalScrollbarOptions = () => ({
    trackOptions: {
      backgroundColor: theme.scrollbar.track,
      foregroundColor: theme.scrollbar.thumb,
    },
  });

  return (
    <box
      width="100%"
      height="100%"
      flexDirection="column"
      overflow="hidden"
      backgroundColor={theme.background.raised}
    >
      <scrollbox
        flexGrow={0}
        flexShrink={0}
        minHeight={0}
        height={topContentHeight()}
        maxHeight="100%"
        width="100%"
        stickyScroll
        stickyStart="top"
        verticalScrollbarOptions={verticalScrollbarOptions()}
      >
        <box
          flexDirection="column"
          width="100%"
          paddingTop={1}
        >
          <box
            flexDirection="column"
            width="100%"
            paddingLeft={1}
            paddingRight={1}
          >
            <text fg={theme.text.muted}>
              <b>{t("sidebar.console")}</b>
            </text>
            <box
              flexDirection="row"
              width="100%"
              height={1}
              backgroundColor={hoverBackground("console")}
              onMouseOver={() => setHoveredKey("console")}
              onMouseOut={() => clearHover("console")}
              onMouseDown={(event) =>
                handleRowMouseDown(event, props.onSelectConsole)
              }
            >
              <text
                wrapMode="none"
                truncate
                width="100%"
                selectable={false}
                fg={theme.text.base}
              >
                <span
                  style={{
                    fg: consoleActive() ? theme.accent[300] : theme.text.faint,
                  }}
                >
                  {consoleActive() ? "› " : "  "}
                </span>
                <span style={{ fg: theme.accent[300] }}>$</span>
                <span
                  style={{
                    fg: consoleActive() ? theme.text.base : theme.text.muted,
                  }}
                >
                  {t("sidebar.console.entry")}
                </span>
              </text>
            </box>
          </box>

          <box
            width="100%"
            height={1}
            flexShrink={0}
            border={["top"]}
            borderColor={theme.border.base}
          />

          <box
            flexDirection="column"
            width="100%"
            paddingLeft={1}
            paddingRight={1}
          >
            <text fg={theme.text.muted}>
              <b>{t("sidebar.rooms")}</b>
            </text>
            <Show
              when={props.state.roomOrder.length > 0}
              fallback={
                <text fg={theme.text.faint} wrapMode="word">
                  {t("sidebar.empty.rooms")}
                </text>
              }
            >
              <For each={props.state.roomOrder}>
                {(key) => {
                  const room = () => props.state.rooms[key];
                  const active = () => props.activeRoom?.name === key;
                  const label = () =>
                    (room()?.visibleName ?? key).toLowerCase();
                  const suffix = () => {
                    const r = room();
                    if (!r) return "";
                    if (r.status === "joining") return ` (${t("sidebar.joining")})`;
                    if (r.status === "failed") return ` (${t("sidebar.failed")})`;
                    return "";
                  };
                  const hoverKey = () => `room:${key}`;
                  return (
                    <box
                      flexDirection="row"
                      width="100%"
                      height={1}
                      backgroundColor={hoverBackground(hoverKey())}
                      onMouseOver={() => setHoveredKey(hoverKey())}
                      onMouseOut={() => clearHover(hoverKey())}
                      onMouseDown={(event) =>
                        handleRowMouseDown(event, () =>
                          props.onSelectRoom?.(key),
                        )
                      }
                    >
                      <text
                        wrapMode="none"
                        truncate
                        width="100%"
                        selectable={false}
                        fg={theme.text.base}
                      >
                        <span style={{ fg: active() ? theme.accent[300] : theme.text.faint }}>
                          {active() ? "› " : "  "}
                        </span>
                        <span style={{ fg: theme.accent[300] }}>#</span>
                        <span
                          style={{
                            fg: active()
                              ? theme.text.base
                              : (room()?.unread ?? 0) > 0
                                ? theme.status.info
                                : theme.text.muted,
                          }}
                        >
                          {label()}
                        </span>
                        <span style={{ fg: theme.text.faint }}>{suffix()}</span>
                        <Show when={(room()?.mentions ?? 0) > 0}>
                          <span style={{ fg: theme.status.warning }}>
                            {" "}
                            ({room()?.mentions})
                          </span>
                        </Show>
                      </text>
                    </box>
                  );
                }}
              </For>
            </Show>
          </box>

          <box
            width="100%"
            height={1}
            flexShrink={0}
            border={["top"]}
            borderColor={theme.border.base}
          />

          <box
            flexDirection="column"
            width="100%"
            paddingLeft={1}
            paddingRight={1}
          >
            <text fg={theme.text.muted}>
              <b>{t("sidebar.dialogs")}</b>
            </text>
            <Show
              when={props.state.dialogOrder.length > 0}
              fallback={
                <text fg={theme.text.faint} wrapMode="word">
                  {t("sidebar.empty.dialogs")}
                </text>
              }
            >
              <For each={props.state.dialogOrder}>
                {(key) => {
                  const dialog = () => props.state.dialogs[key];
                  const active = () => props.activeDialog?.nick.toLowerCase() === key;
                  const hoverKey = () => `dialog:${key}`;
                  return (
                    <box
                      flexDirection="row"
                      width="100%"
                      height={1}
                      backgroundColor={hoverBackground(hoverKey())}
                      onMouseOver={() => setHoveredKey(hoverKey())}
                      onMouseOut={() => clearHover(hoverKey())}
                      onMouseDown={(event) =>
                        handleRowMouseDown(event, () =>
                          props.onSelectDialog?.(key),
                        )
                      }
                    >
                      <text
                        wrapMode="none"
                        truncate
                        width="100%"
                        selectable={false}
                        fg={theme.text.base}
                      >
                        <span style={{ fg: active() ? theme.accent[300] : theme.text.faint }}>
                          {active() ? "› " : "  "}
                        </span>
                        <span style={{ fg: theme.accent[300] }}>@</span>
                        <span style={{ fg: active() ? theme.text.base : theme.text.muted }}>
                          {(dialog()?.nick ?? key).toLowerCase()}
                        </span>
                        <Show when={dialog()?.away}>
                          <span style={{ fg: theme.status.warning }}>
                            {" "}
                            [{t("sidebar.badge.away")}]
                          </span>
                        </Show>
                        <Show when={(dialog()?.unread ?? 0) > 0}>
                          <span style={{ fg: theme.status.warning }}>
                            {" "}
                            ({dialog()?.unread})
                          </span>
                        </Show>
                      </text>
                    </box>
                  );
                }}
              </For>
            </Show>
          </box>
        </box>
      </scrollbox>

      <Show when={props.activeDialog || props.activeRoom}>
        <box
          width="100%"
          height={1}
          flexShrink={0}
          border={["top"]}
          borderColor={theme.border.base}
        />

        <Show
          when={props.activeDialog}
          fallback={
            <box
              flexDirection="column"
              flexGrow={1}
              minHeight={0}
              width="100%"
            >
              <text
                wrapMode="none"
                truncate
                fg={theme.text.muted}
                flexShrink={0}
                paddingLeft={1}
                paddingRight={1}
              >
                <b>{t("sidebar.users")}</b>
                <span style={{ fg: theme.text.faint }}>
                  {" · "}
                  {tPlural(users().length, {
                    one: t("sidebar.usersCount.one"),
                    other: t("sidebar.usersCount.other"),
                  })}
                </span>
              </text>
              <box
                width="100%"
                height={1}
                flexShrink={0}
                border={["top"]}
                borderColor={theme.border.base}
              />
              <scrollbox
                id="sidebar-users-scroll"
                flexGrow={1}
                flexShrink={1}
                minHeight={0}
                width="100%"
                stickyScroll
                stickyStart="top"
                verticalScrollbarOptions={verticalScrollbarOptions()}
              >
                <box
                  flexDirection="column"
                  width="100%"
                  paddingLeft={1}
                  paddingRight={1}
                  paddingTop={1}
                  paddingBottom={1}
                >
                  <Show
                    when={users().length > 0}
                    fallback={
                      <text fg={theme.text.faint} wrapMode="word">
                        {t("sidebar.empty.users")}
                      </text>
                    }
                  >
                    <For each={users()}>
                      {(user) => {
                        const hoverKey = () => `user:${user.nick.toLowerCase()}`;
                        const selected = () =>
                          props.selectedUser?.toLowerCase() ===
                          user.nick.toLowerCase();
                        return (
                          <box
                            flexDirection="row"
                            width="100%"
                            height={1}
                            backgroundColor={
                              selected()
                                ? theme.background.selected
                                : hoverBackground(hoverKey())
                            }
                            onMouseOver={() => setHoveredKey(hoverKey())}
                            onMouseOut={() => clearHover(hoverKey())}
                            onMouseDown={(event) =>
                              handleRowMouseDown(event, () =>
                                props.onSelectUser?.(user.nick),
                              )
                            }
                          >
                            <text wrapMode="none" truncate width="100%" selectable={false} fg={theme.text.base}>
                              <span
                                style={{
                                  fg: isAway(user)
                                    ? theme.status.info
                                    : theme.text.faint,
                                }}
                              >
                                {isAway(user) ? AWAY_MARKER : "   "}
                              </span>
                              <span
                                style={{
                                  fg: userBracketColor(theme, user),
                                  ...userFormat(),
                                }}
                              >
                                {"<"}
                              </span>
                              <span
                                style={{
                                  fg: userColor(user),
                                  strikethrough: isMuted(user.rights),
                                  ...userFormat(),
                                }}
                              >
                                {user.nick}
                              </span>
                              <span
                                style={{
                                  fg: userBracketColor(theme, user),
                                  ...userFormat(),
                                }}
                              >
                                {">"}
                              </span>
                              <Show when={isSelf(user.nick)}>
                                <span style={{ fg: theme.text.faint }}>
                                  {" "}
                                  ({t("sidebar.you")})
                                </span>
                              </Show>
                            </text>
                          </box>
                        );
                      }}
                    </For>
                  </Show>
                </box>
              </scrollbox>
            </box>
          }
        >
          {(dialog) => (
            <box
              flexDirection="column"
              flexGrow={1}
              minHeight={0}
              width="100%"
            >
              <text
                wrapMode="none"
                truncate
                fg={theme.text.muted}
                flexShrink={0}
                paddingLeft={1}
                paddingRight={1}
              >
                <b>{t("dialog.profile.heading")}</b>
                <span style={{ fg: theme.text.faint }}>
                  {" · @"}
                  {dialog().nick}
                </span>
              </text>
              <box
                width="100%"
                height={1}
                flexShrink={0}
                border={["top"]}
                borderColor={theme.border.base}
              />
              <scrollbox
                id="sidebar-profile-scroll"
                ref={(element) => setProfileScroll(element ?? null)}
                flexGrow={1}
                flexShrink={1}
                minHeight={0}
                width="100%"
                stickyScroll
                stickyStart="top"
                verticalScrollbarOptions={verticalScrollbarOptions()}
              >
                <box
                  flexDirection="column"
                  width="100%"
                  paddingLeft={1}
                  paddingRight={1}
                  paddingTop={1}
                  paddingBottom={1}
                >
                  <DialogProfile
                    state={props.dialogProfile}
                    width={sectionTextWidth()}
                    viewport={profileScroll()}
                    imageEvents={props.imageEvents}
                    imageProtocol={props.imageProtocol}
                  />
                </box>
              </scrollbox>
            </box>
          )}
        </Show>
      </Show>
    </box>
  );
}
