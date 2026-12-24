
import packageJson from "../package.json";

export const CLI_NAME = "spinshell";

export type DaemonControlCommand =
  | "start"
  | "stop"
  | "restart"
  | "status"
  | "session";

export type CliAction =
  | { kind: "run" }
  | { kind: "continue"; session?: string }
  | { kind: "daemon" }
  | { kind: "daemon-control"; command: DaemonControlCommand }
  | { kind: "print"; text: string; exitCode: number }
  | { kind: "install"; dir: string | null }
  | { kind: "uninstall"; dir: string | null };

type CliMode =
  | "run"
  | "install"
  | "uninstall"
  | "continue"
  | "daemon"
  | "daemon-control";

export function cliVersionText(): string {
  return `${CLI_NAME} ${packageJson.version}`;
}

export interface CliHelpOptions {
  color?: boolean;
}

interface CliHelpRow {
  name: string;
  arg?: string;
  description: string;
}

interface HelpPalette {
  heading(text: string): string;
  command(text: string): string;
  option(text: string): string;
  arg(text: string): string;
  description(text: string): string;
}

function helpPalette(color: boolean): HelpPalette {
  if (!color) {
    const plain = (text: string) => text;
    return {
      heading: plain,
      command: plain,
      option: plain,
      arg: plain,
      description: plain,
    };
  }
  const reset = "\x1b[0m";
  const style = (open: string) => (text: string) => `${open}${text}${reset}`;
  return {
    heading: style("\x1b[1;38;5;250m"),
    command: style("\x1b[38;5;39m"),
    option: style("\x1b[38;5;114m"),
    arg: style("\x1b[38;5;245m"),
    description: style("\x1b[38;5;252m"),
  };
}

function helpColorEnabled(options: CliHelpOptions): boolean {
  if (options.color !== undefined) return options.color;
  return (
    process.stdout.isTTY === true &&
    !process.env.NO_COLOR &&
    process.env.TERM !== "dumb"
  );
}

function formatHelpRow(
  row: CliHelpRow,
  labelWidth: number,
  palette: HelpPalette,
): string {
  const rawLabel = row.arg ? `${row.name} ${row.arg}` : row.name;
  const label = row.arg
    ? `${palette.option(row.name)} ${palette.arg(row.arg)}`
    : palette.option(row.name);
  const padding = " ".repeat(Math.max(2, labelWidth - rawLabel.length));
  return `  ${label}${padding}${palette.description(row.description)}`;
}

export function cliHelpText(options: CliHelpOptions = {}): string {
  const palette = helpPalette(helpColorEnabled(options));
  const isWindows = process.platform === "win32";

  const commands: CliHelpRow[] = [
    { name: "daemon start", description: "Start the background daemon" },
    { name: "daemon stop", description: "Stop the background daemon" },
    { name: "daemon restart", description: "Restart the background daemon" },
    {
      name: "daemon status",
      description: "Show daemon state, endpoint, session and attach status",
    },
    { name: "daemon session", description: "List sessions held by the daemon" },
  ];
  const flags: CliHelpRow[] = [
    {
      name: "--continue, --c, -c",
      arg: "[<session>]",
      description:
        "Reattach to a session held by the background daemon (default: the only one)",
    },
    ...(isWindows
      ? []
      : [
          {
            name: "--install",
            arg: "[--dir=<dir>]",
            description: "Install this binary and add it to PATH (Linux only)",
          },
          {
            name: "--uninstall",
            arg: "[--dir=<dir>]",
            description:
              "Remove the binary and its PATH entry (Linux only)",
          },
        ]),
  ];
  const environment: CliHelpRow[] = [
    {
      name: "SPINSHELL_CONFIG_DIR",
      description: "Override the configuration directory",
    },
    {
      name: "SPINSHELL_UPDATE_URL",
      description: "Override the update manifest URL (HTTPS only)",
    },
    {
      name: "SPINSHELL_NO_ANIMATION",
      description: "Disable the pre-TUI startup animation",
    },
    { name: "NO_COLOR", description: "Disable colors" },
  ];
  const globalFlags: CliHelpRow[] = [
    { name: "--help, -h", description: "Show help information" },
    { name: "--version, -v", description: "Show version information" },
  ];

  const allRows = [...commands, ...flags, ...environment, ...globalFlags];
  const longestLabel = allRows.reduce(
    (max, row) =>
      Math.max(max, row.name.length + (row.arg ? row.arg.length + 1 : 0)),
    0,
  );
  const labelWidth = Math.max(26, longestLabel) + 2;
  const row = (entry: CliHelpRow) =>
    formatHelpRow(entry, labelWidth, palette);

  const usage = [
    `  ${palette.command(CLI_NAME)} ${palette.arg("[--continue [<session>]]")}`,
    `  ${palette.command(CLI_NAME)} ${palette.arg("daemon <command>")}`,
    ...(isWindows
      ? []
      : [
          `  ${palette.command(CLI_NAME)} ${palette.arg("--install [--dir=<dir>]")}`,
          `  ${palette.command(CLI_NAME)} ${palette.arg("--uninstall [--dir=<dir>]")}`,
        ]),
  ];

  const section = (title: string, lines: string[]) => [
    palette.heading(title),
    ...lines,
  ];

  return [
    ...section("DESCRIPTION", [
      `  ${palette.description("Terminal chat client for Spinchat (spin.de, spinchat.com)")}`,
      "",
      `  ${palette.description("Starts the TUI backed by a background daemon. Ctrl+A, D detaches;")}`,
      `  ${palette.description("if sessions already exist, prints the daemon status and exits.")}`,
      `  ${palette.description("Use -c [<session>] (--continue) to resume one; multiple sessions")}`,
      `  ${palette.description("can run at once. The daemon exits after 5 minutes without a")}`,
      `  ${palette.description("session or requests.")}`,
    ]),
    "",
    ...section("USAGE", usage),
    "",
    ...section("COMMANDS", commands.map(row)),
    "",
    ...section("FLAGS", flags.map(row)),
    "",
    ...section("ENVIRONMENT", environment.map(row)),
    "",
    ...section("GLOBAL FLAGS", globalFlags.map(row)),
  ].join("\n");
}

function usageError(message: string): CliAction {
  return { kind: "print", text: `${message}\n\n${cliHelpText()}`, exitCode: 2 };
}

const MODE_ARGS: Record<string, CliMode> = {
  "--install": "install",
  "--uninstall": "uninstall",
  "--continue": "continue",
  "--c": "continue",
  "-c": "continue",
  "--daemon": "daemon",
};

const DAEMON_COMMANDS: readonly DaemonControlCommand[] = [
  "start",
  "stop",
  "restart",
  "status",
  "session",
];

function isDaemonControlCommand(value: string): value is DaemonControlCommand {
  return (DAEMON_COMMANDS as readonly string[]).includes(value);
}

export function parseCliArgs(argv: readonly string[]): CliAction {
  let mode: CliMode = "run";
  let dir: string | null = null;
  let daemonCommand: DaemonControlCommand | null = null;
  let continueSession: string | null = null;

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      return { kind: "print", text: cliHelpText(), exitCode: 0 };
    }
    if (arg === "--version" || arg === "-v") {
      return { kind: "print", text: cliVersionText(), exitCode: 0 };
    }
    if (arg === "daemon") {
      if (mode !== "run") return usageError("Conflicting arguments");
      mode = "daemon-control";
      continue;
    }
    const requestedMode = MODE_ARGS[arg];
    if (requestedMode) {
      if (mode !== "run" && mode !== requestedMode) {
        return usageError("Conflicting arguments");
      }
      mode = requestedMode;
      continue;
    }
    if (arg.startsWith("--dir=")) {
      const value = arg.slice("--dir=".length);
      if (value.length === 0) return usageError("Missing value for --dir");
      dir = value;
      continue;
    }
    if (mode === "daemon-control" && !arg.startsWith("-")) {
      if (daemonCommand !== null) {
        return usageError(`Unknown argument: ${arg}`);
      }
      if (!isDaemonControlCommand(arg)) {
        return usageError(`Unknown daemon command: ${arg}`);
      }
      daemonCommand = arg;
      continue;
    }
    if (mode === "continue" && !arg.startsWith("-")) {
      if (continueSession !== null) {
        return usageError(`Unknown argument: ${arg}`);
      }
      continueSession = arg;
      continue;
    }
    return usageError(`Unknown argument: ${arg}`);
  }

  if (mode === "install" || mode === "uninstall") {
    return mode === "install"
      ? { kind: "install", dir }
      : { kind: "uninstall", dir };
  }
  if (dir !== null) return usageError("--dir requires --install or --uninstall");
  switch (mode) {
    case "continue":
      return continueSession !== null
        ? { kind: "continue", session: continueSession }
        : { kind: "continue" };
    case "daemon":
      return { kind: "daemon" };
    case "daemon-control":
      if (daemonCommand === null) {
        return usageError(
          "Missing daemon command (start, stop, restart, status, session)",
        );
      }
      return { kind: "daemon-control", command: daemonCommand };
    default:
      return { kind: "run" };
  }
}
