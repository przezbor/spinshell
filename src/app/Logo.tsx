
import { For, type JSX } from "solid-js";
import { useTheme } from "../theme";
import {
  buildConsoleLogo,
  type ConsoleLogoTone,
} from "./consoleLogo";
import { buildWordmark, type WordmarkTone } from "./wordmark";

const WORDMARK = buildWordmark();
const CONSOLE_LOGO = buildConsoleLogo();

export function Wordmark(): JSX.Element {
  const theme = useTheme();

  const toneColor = (tone: WordmarkTone): string => {
    switch (tone) {
      case "muted":
        return theme.text.muted;
      case "mint":
        return theme.logo.mint;
      case "strong":
        return theme.text.base;
      case "shade":
        return theme.logo.shade;
    }
  };

  return (
    <box flexDirection="column" alignItems="center">
      <For each={WORDMARK.rows}>
        {(row) => (
          <text wrapMode="none">
            <For each={row.spans}>
              {(span) => (
                <span
                  style={{
                    fg: span.fg
                      ? toneColor(span.fg)
                      : theme.background.base,
                    ...(span.bg ? { bg: toneColor(span.bg) } : {}),
                  }}
                >
                  {span.text}
                </span>
              )}
            </For>
          </text>
        )}
      </For>
    </box>
  );
}

export function ConsoleLogo(): JSX.Element {
  const theme = useTheme();

  const toneColor = (tone: ConsoleLogoTone): string =>
    tone === "mint" ? theme.logo.mint : theme.text.base;

  return (
    <box flexDirection="column">
      <For each={CONSOLE_LOGO.rows}>
        {(row) => (
          <text wrapMode="none">
            <For each={row.spans}>
              {(span) => (
                <span style={{ fg: toneColor(span.fg) }}>{span.text}</span>
              )}
            </For>
          </text>
        )}
      </For>
    </box>
  );
}
