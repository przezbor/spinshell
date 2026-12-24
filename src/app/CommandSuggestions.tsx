
import { Index, Show, createMemo, createSignal, type JSX } from "solid-js";
import { useTerminalDimensions } from "@opentui/solid";
import type { MouseEvent as OpenTUIMouseEvent } from "@opentui/core";
import { t, tKey } from "../i18n";
import { useTheme } from "../theme";
import type { SlashCommand } from "./commands";

const MAX_VISIBLE = 8;
const LEFT_BUTTON = 0;

export interface CommandSuggestionsProps {
  commands: readonly SlashCommand[];
  selectedIndex: number;
  onChoose?(command: SlashCommand): void;
  onDismiss?(): void;
}

export function CommandSuggestions(
  props: CommandSuggestionsProps,
): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();
  const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);
  const [hintHovered, setHintHovered] = createSignal(false);

  const listWindow = () =>
    Math.max(3, Math.min(MAX_VISIBLE, dims().height - 12));

  const selected = createMemo(() => {
    const count = props.commands.length;
    if (count === 0) return 0;
    return Math.max(0, Math.min(props.selectedIndex, count - 1));
  });

  const windowStart = createMemo(() => {
    const count = props.commands.length;
    const size = listWindow();
    if (count <= size) return 0;
    const center = Math.floor(size / 2);
    return Math.max(0, Math.min(selected() - center, count - size));
  });

  const visible = createMemo(() =>
    props.commands.slice(windowStart(), windowStart() + listWindow()),
  );

  return (
    <box
      position="absolute"
      bottom="100%"
      left={0}
      width="100%"
      zIndex={20}
      flexDirection="column"
      backgroundColor={theme.background.overlay}
      border
      borderStyle="rounded"
      borderColor={theme.border.base}
      paddingLeft={1}
      paddingRight={1}
    >
      <Show
        when={props.commands.length > 0}
        fallback={
          <text fg={theme.text.faint} height={1} wrapMode="none" truncate>
            {t("palette.empty")}
          </text>
        }
      >
        <Index each={visible()}>
          {(command, index) => {
            const actualIndex = () => windowStart() + index;
            const active = () => actualIndex() === selected();
            const hovered = () => hoveredIndex() === actualIndex();
            const handleRowMouseDown = (event: OpenTUIMouseEvent) => {
              if (event.button !== LEFT_BUTTON) return;
              event.preventDefault();
              event.stopPropagation();
              props.onChoose?.(command());
            };
            return (
              <box
                width="100%"
                height={1}
                flexShrink={0}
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
                      /{command().name}
                    </span>
                  </b>
                  <Show when={command().args}>
                    <span style={{ fg: theme.text.faint }}>
                      {" "}
                      {command().args}
                    </span>
                  </Show>
                  <span style={{ fg: theme.text.muted }}>
                    {" — "}
                    {tKey(command().descKey)}
                  </span>
                </text>
              </box>
            );
          }}
        </Index>
      </Show>
      <box
        height={1}
        flexShrink={0}
        onMouseOver={() => setHintHovered(true)}
        onMouseOut={() => setHintHovered(false)}
        onMouseDown={(event) => {
          if (event.button !== LEFT_BUTTON) return;
          event.preventDefault();
          event.stopPropagation();
          props.onDismiss?.();
        }}
      >
        <text
          fg={
            hintHovered() && props.onDismiss
              ? theme.text.base
              : theme.text.faint
          }
          height={1}
          wrapMode="none"
          truncate
          selectable={false}
        >
          {t("suggestions.hint")}
        </text>
      </box>
    </box>
  );
}
