
import {
  For,
  Index,
  Show,
  createComputed,
  createMemo,
  createSignal,
  type JSX,
} from "solid-js";
import { useKeyboard, useTerminalDimensions } from "@opentui/solid";
import type {
  BoxRenderable,
  MouseEvent as OpenTUIMouseEvent,
} from "@opentui/core";
import { t } from "../i18n";
import { useTheme } from "../theme";
import {
  EMOJI_CATEGORIES,
  recentCategory,
  type PickerCategoryData,
} from "./emojiPickerData";
import { CloseHint, ModalFrame } from "./Overlays";

const LEFT_BUTTON = 0;
const EMOJI_CELL_WIDTH = 4;
const RAIL_WIDTH = 5;
const MIN_BODY_ROWS = 8;
const CLOSE_ICON = "×";

function PickerGlyph(props: { glyph: string; color: string }): JSX.Element {
  return (
    <text wrapMode="none" selectable={false} fg={props.color}>
      {props.glyph}
    </text>
  );
}

export interface SmileyPickerProps {
  recentEmojis: readonly string[];
  onSelect(value: string): void;
  onClose(): void;
}

export function SmileyPicker(props: SmileyPickerProps): JSX.Element {
  const theme = useTheme();
  const dims = useTerminalDimensions();

  const [categoryIndex, setCategoryIndex] = createSignal(0);
  const [cursor, setCursor] = createSignal(0);
  const [hoveredCategory, setHoveredCategory] = createSignal<number | null>(
    null,
  );
  const [hoveredCell, setHoveredCell] = createSignal<number | null>(null);
  const [closeHovered, setCloseHovered] = createSignal(false);
  const [windowStartRow, setWindowStartRow] = createSignal(0);

  const cardWidth = () => Math.min(72, Math.max(36, dims().width - 6));
  const contentWidth = () => Math.max(20, cardWidth() - 6);
  const gridWidth = () => Math.max(8, contentWidth() - RAIL_WIDTH - 1);
  const bodyRows = () =>
    Math.max(MIN_BODY_ROWS, Math.min(9, dims().height - 12));
  const visibleRows = createMemo(() => bodyRows());

  const categories = createMemo<readonly PickerCategoryData[]>(() => [
    recentCategory(props.recentEmojis),
    ...EMOJI_CATEGORIES,
  ]);

  const categoryPosition = createMemo(() => {
    const count = categories().length;
    if (count === 0) return 0;
    return Math.max(0, Math.min(categoryIndex(), count - 1));
  });
  const emptyCategory = recentCategory([]);
  const activeCategory = createMemo<PickerCategoryData>(
    () => categories()[categoryPosition()] ?? emptyCategory,
    emptyCategory,
    {
      equals: (previous, next) =>
        previous.id === next.id &&
        previous.icon === next.icon &&
        previous.items === next.items,
    },
  );
  const items = createMemo(() => activeCategory().items);

  const cellWidth = () => EMOJI_CELL_WIDTH;
  const columns = createMemo(() =>
    Math.max(1, Math.floor(gridWidth() / cellWidth())),
  );

  const cursorIndex = createMemo(() => {
    const total = items().length;
    if (total === 0) return 0;
    return Math.max(0, Math.min(cursor(), total - 1));
  });
  const cursorRow = createMemo(() => Math.floor(cursorIndex() / columns()));
  const rowCount = createMemo(() =>
    Math.max(1, Math.ceil(items().length / columns())),
  );

  createComputed(() => {
    const total = rowCount();
    const size = Math.max(1, visibleRows());
    const maxStart = Math.max(0, total - size);
    const row = cursorRow();
    setWindowStartRow((previous) => {
      let next = Math.max(0, Math.min(previous, maxStart));
      if (row < next) next = row;
      else if (row >= next + size) next = row - size + 1;
      return Math.max(0, Math.min(next, maxStart));
    });
  });

  const visibleRowIndices = createMemo(() => {
    const total = rowCount();
    const start = windowStartRow();
    const count = Math.min(visibleRows(), Math.max(0, total - start));
    const rows: number[] = [];
    for (let row = 0; row < count; row += 1) rows.push(start + row);
    return rows;
  });

  const moveCursor = (next: number) => {
    const total = items().length;
    if (total === 0) {
      setCursor(0);
      return;
    }
    const clamped = Math.max(0, Math.min(next, total - 1));
    setCursor(clamped);
  };

  const selectCategory = (index: number) => {
    const count = categories().length;
    if (count === 0) return;
    setCategoryIndex(Math.max(0, Math.min(index, count - 1)));
    setCursor(0);
    setHoveredCategory(index);
    setHoveredCell(null);
  };

  const insertItem = (index: number) => {
    const item = items()[index];
    if (item === undefined) return;
    const recent = activeCategory().id === "recent";
    props.onSelect(item);
    if (recent) setCursor(0);
  };

  const handleCategoryMouseDown = (event: OpenTUIMouseEvent, index: number) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    selectCategory(index);
  };

  const handleCellMouseDown = (event: OpenTUIMouseEvent, index: number) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    setHoveredCell(index);
    setCursor(index);
    insertItem(index);
  };

  const handleCloseMouseDown = (event: OpenTUIMouseEvent) => {
    if (event.button !== LEFT_BUTTON) return;
    event.preventDefault();
    event.stopPropagation();
    props.onClose();
  };

  useKeyboard((key) => {
    if (key.name === "escape") {
      key.preventDefault();
      props.onClose();
      return;
    }
    if (key.name === "left") {
      key.preventDefault();
      moveCursor(cursorIndex() - 1);
      return;
    }
    if (key.name === "right") {
      key.preventDefault();
      moveCursor(cursorIndex() + 1);
      return;
    }
    if (key.name === "up") {
      key.preventDefault();
      moveCursor(cursorIndex() - columns());
      return;
    }
    if (key.name === "down") {
      key.preventDefault();
      moveCursor(cursorIndex() + columns());
      return;
    }
    if (key.name === "pageup") {
      key.preventDefault();
      moveCursor(cursorIndex() - columns() * visibleRows());
      return;
    }
    if (key.name === "pagedown") {
      key.preventDefault();
      moveCursor(cursorIndex() + columns() * visibleRows());
      return;
    }
    if (key.name === "home") {
      key.preventDefault();
      moveCursor(0);
      return;
    }
    if (key.name === "end") {
      key.preventDefault();
      moveCursor(items().length - 1);
      return;
    }
    if (key.name === "return" || key.name === "enter") {
      key.preventDefault();
      insertItem(cursorIndex());
    }
  });

  const closeBackground = () =>
    closeHovered() ? theme.background.hovered : theme.background.raised;
  const closeColor = () =>
    closeHovered() ? theme.text.base : theme.text.muted;

  return (
    <ModalFrame cardWidth={cardWidth()} paddingY={1} paddingX={2}>
      <box flexDirection="column" width="100%">
        <box
          flexDirection="row"
          width="100%"
          height={1}
          flexShrink={0}
          alignItems="center"
        >
          <box
            flexDirection="row"
            flexGrow={1}
            minWidth={0}
            overflow="hidden"
            alignItems="center"
          >
            <text wrapMode="none" truncate selectable={false} fg={theme.text.base}>
              <b>{t("picker.tab.emojis")}</b>
            </text>
          </box>
          <box
            width={3}
            height={1}
            flexShrink={0}
            justifyContent="center"
            alignItems="center"
            backgroundColor={closeBackground()}
            onMouseOver={() => setCloseHovered(true)}
            onMouseOut={() => setCloseHovered(false)}
            onMouseDown={handleCloseMouseDown}
          >
            <text wrapMode="none" selectable={false} fg={closeColor()}>
              {CLOSE_ICON}
            </text>
          </box>
        </box>

        <box
          width="100%"
          height={1}
          flexShrink={0}
          backgroundColor={theme.border.muted}
        />

        <box
          flexDirection="row"
          width="100%"
          height={bodyRows()}
          flexShrink={0}
          backgroundColor={theme.background.raised}
        >
          <box
            width={RAIL_WIDTH}
            height="100%"
            flexShrink={0}
            flexDirection="column"
            border={["right"]}
            borderColor={theme.border.base}
            backgroundColor={theme.background.raised}
          >
            <For each={categories()}>
              {(category, index) => {
                const selected = () => index() === categoryPosition();
                const hovered = () => hoveredCategory() === index();
                return (
                  <box
                    width={4}
                    height={1}
                    flexShrink={0}
                    justifyContent="center"
                    alignItems="center"
                    backgroundColor={
                      selected()
                        ? theme.background.selected
                        : hovered()
                          ? theme.background.hovered
                          : theme.background.raised
                    }
                    onMouseOver={() => setHoveredCategory(index())}
                    onMouseOut={() =>
                      setHoveredCategory((current) =>
                        current === index() ? null : current,
                      )
                    }
                    onMouseDown={(event) =>
                      handleCategoryMouseDown(event, index())
                    }
                  >
                    <PickerGlyph glyph={category.icon} color={theme.text.base} />
                  </box>
                );
              }}
            </For>
          </box>

          <box
            flexDirection="column"
            flexGrow={1}
            minWidth={0}
            height="100%"
            paddingLeft={1}
            overflow="hidden"
            backgroundColor={theme.background.raised}
          >
            <Show
              when={items().length > 0}
              fallback={
                <text
                  wrapMode="none"
                  truncate
                  height={1}
                  fg={theme.text.faint}
                >
                  {t("picker.recent.empty")}
                </text>
              }
            >
              <For each={visibleRowIndices()}>
                {(rowNumber) => {
                  const rowItems = createMemo(() => {
                    const cols = columns();
                    const start = rowNumber * cols;
                    return items().slice(start, start + cols);
                  });
                  return (
                    <box
                      flexDirection="row"
                      width="100%"
                      height={1}
                      flexShrink={0}
                      backgroundColor={theme.background.raised}
                    >
                      <Index each={rowItems()}>
                        {(item, offset) => {
                          const value = () => item() ?? "";
                          const index = () => rowNumber * columns() + offset;
                          const active = () => index() === cursorIndex();
                          const hovered = () => hoveredCell() === index();
                          const background = () =>
                            active()
                              ? theme.background.selected
                              : hovered()
                                ? theme.background.hovered
                                : theme.background.raised;
                          let cellRef: BoxRenderable | null = null;
                          return (
                            <box
                              ref={(element) => {
                                cellRef = element ?? null;
                              }}
                              width={cellWidth()}
                              height={1}
                              flexShrink={0}
                              justifyContent="center"
                              alignItems="center"
                              overflow="hidden"
                              backgroundColor={background()}
                              onMouseOver={() => setHoveredCell(index())}
                              onMouseOut={(event) => {
                                if (
                                  cellRef !== null &&
                                  event.x >= cellRef.x &&
                                  event.x < cellRef.x + cellRef.width &&
                                  event.y >= cellRef.y &&
                                  event.y < cellRef.y + cellRef.height
                                ) {
                                  return;
                                }
                                setHoveredCell((current) =>
                                  current === index() ? null : current,
                                );
                              }}
                              onMouseDown={(event) =>
                                handleCellMouseDown(event, index())
                              }
                            >
                              <PickerGlyph
                                glyph={value()}
                                color={theme.text.base}
                              />
                            </box>
                          );
                        }}
                      </Index>
                    </box>
                  );
                }}
              </For>
            </Show>
          </box>
        </box>

        <CloseHint
          text={t("picker.hint")}
          onClose={props.onClose}
          width="100%"
          height={1}
          wrapMode="none"
          truncate
        />
      </box>
    </ModalFrame>
  );
}
