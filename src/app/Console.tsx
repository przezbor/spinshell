
import { For, Show, createMemo, type JSX } from "solid-js";
import { formatTime, t, tKey } from "../i18n";
import type {
  ChatState,
  ConsoleEntry,
  ConsoleEntryLevel,
} from "../spinchat/chat/client";
import type { SpinTarget } from "../spinchat/targets";
import { useTheme } from "../theme";
import { ConsoleLogo } from "./Logo";
import { buildConsoleLogo } from "./consoleLogo";
import packageJson from "../../package.json";

const CONSOLE_LOGO_WIDTH = buildConsoleLogo().width;
const BANNER_VERSION_GAP = 2;

export interface ConsoleProps {
  state: ChatState;
  target: SpinTarget;
  width: number;
}

export function Console(props: ConsoleProps): JSX.Element {
  const theme = useTheme();

  const timeColumnWidth = createMemo(() => {
    let width = 0;
    for (const entry of props.state.consoleEntries) {
      const entryWidth = Bun.stringWidth(`[${formatTime(entry.ts)}]`);
      if (entryWidth > width) width = entryWidth;
    }
    return width;
  });

  const versionLabel = () =>
    t("console.banner.version", { version: packageJson.version });

  const showVersion = () =>
    props.width >=
    CONSOLE_LOGO_WIDTH + BANNER_VERSION_GAP + Bun.stringWidth(versionLabel());

  const levelColor = (level: ConsoleEntryLevel) => {
    switch (level) {
      case "success":
        return theme.status.success;
      case "warning":
        return theme.status.warning;
      case "error":
        return theme.status.error;
      case "info":
      default:
        return theme.text.muted;
    }
  };

  const LogRow = (rowProps: {
    entry: ConsoleEntry;
    timeWidth: number;
  }): JSX.Element => (
    <box
      flexDirection="row"
      flexShrink={0}
      width="100%"
      alignItems="flex-start"
    >
      <box width={rowProps.timeWidth} flexShrink={0} height={1}>
        <text wrapMode="none" fg={theme.text.faint}>
          {`[${formatTime(rowProps.entry.ts)}]`}
        </text>
      </box>
      <box
        flexDirection="row"
        alignItems="flex-start"
        flexGrow={1}
        minWidth={0}
        marginLeft={1}
        border={["left"]}
        borderColor={theme.border.base}
        paddingLeft={1}
      >
        <text wrapMode="word" width="100%">
          <span style={{ fg: levelColor(rowProps.entry.level) }}>
            {tKey(rowProps.entry.key, rowProps.entry.params)}
          </span>
        </text>
      </box>
    </box>
  );

  return (
    <box flexDirection="column" width="100%">
      <Show
        when={props.width >= CONSOLE_LOGO_WIDTH}
        fallback={
          <text wrapMode="none" fg={theme.accent[300]}>
            <b>{t("app.name")}</b>
          </text>
        }
      >
        <box
          flexDirection="row"
          alignItems="center"
          flexShrink={0}
          gap={BANNER_VERSION_GAP}
        >
          <ConsoleLogo />
          <Show when={showVersion()}>
            <text wrapMode="none" fg={theme.text.muted}>
              {versionLabel()}
            </text>
          </Show>
        </box>
      </Show>
      <text wrapMode="word" fg={theme.text.faint}>
        {t("app.footer", { version: packageJson.version })}
      </text>
      <box height={1} flexShrink={0} />
      <text wrapMode="word" fg={theme.text.base}>
        {t("console.banner.greeting", {
          user: props.state.user,
          target: tKey(props.target.labelKey),
        })}
      </text>
      <text wrapMode="word" fg={theme.text.faint}>
        {t("console.banner.hint")}
      </text>
      <box height={1} flexShrink={0} />
      <Show
        when={props.state.consoleEntries.length > 0}
        fallback={
          <text wrapMode="word" fg={theme.text.faint}>
            {t("console.empty")}
          </text>
        }
      >
        <For each={props.state.consoleEntries}>
          {(entry) => (
            <LogRow entry={entry} timeWidth={timeColumnWidth()} />
          )}
        </For>
      </Show>
    </box>
  );
}
