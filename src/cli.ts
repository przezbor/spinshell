
import packageJson from "../package.json";
import {
  normalizeRemoteTarget,
  REMOTE_COMMAND_ENV,
} from "./daemon/remote";

export const CLI_NAME = "spinshell";

export type DaemonControlCommand =
  | "start"
  | "stop"
  | "restart"
  | "status"
  | "session"
  | "stdio";

export type CliAction =
  | { kind: "run"; noDaemon?: boolean; remote?: string }
  | { kind: "continue"; session?: string; remote?: string }
  | { kind: "daemon" }
  | {
      kind: "daemon-control";
      command: DaemonControlCommand;
      remote?: string;
    }
  | { kind: "print"; text: string; exitCode: number }
  | { kind: "install"; dir: string | null }
  | { kind: "uninstall"; dir: string | null };

type CliMode =
  | "run"
  | "run-direct"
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
      name: "--no-daemon",
      description:
        "Run without the background daemon; the session ends when the TUI exits",
    },
    {
      name: "--continue, --c, -c",
      arg: "[<session>]",
      description:
        "Reattach to a session held by the background daemon (default: the only one)",
    },
    {
      name: "--remote",
      arg: "<user@host>",
      description:
        "Use the background daemon on a remote host via SSH (run, --continue, daemon commands)",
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
    {
      name: REMOTE_COMMAND_ENV,
      description:
        "Override the remote spinshell command for --remote (daemon arguments are appended)",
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
    `  ${palette.command(CLI_NAME)} ${palette.arg("[--remote <user@host>] [--continue [<session>]]")}`,
    `  ${palette.command(CLI_NAME)} ${palette.arg("--no-daemon")}`,
    `  ${palette.command(CLI_NAME)} ${palette.arg("[--remote <user@host>] daemon <command>")}`,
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
      `  ${palette.description("Starts the TUI backed by a background daemon and opens a new")}`,
      `  ${palette.description("session. Ctrl+A, D detaches; use -c [<session>] (--continue) to")}`,
      `  ${palette.description("resume a session held by the daemon. Multiple sessions can run")}`,
      `  ${palette.description("at once. The daemon exits after 5 minutes without a session or")}`,
      `  ${palette.description("requests. With --remote <user@host>, the TUI connects over SSH")}`,
      `  ${palette.description("to the daemon on that host (non-interactive SSH login required).")}`,
      `  ${palette.description("With --no-daemon the TUI runs without the daemon and")}`,
      `  ${palette.description("no detach/reattach; the session ends when the TUI exits.")}`,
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
  "--no-daemon": "run-direct",
};

const DAEMON_COMMANDS: readonly DaemonControlCommand[] = [
  "start",
  "stop",
  "restart",
  "status",
  "session",
  "stdio",
];

function isDaemonControlCommand(value: string): value is DaemonControlCommand {
  return (DAEMON_COMMANDS as readonly string[]).includes(value);
}

function withRemote<T extends object>(
  action: T,
  remote: string | null,
): T & { remote?: string } {
  return remote === null ? action : { ...action, remote };
}

export function parseCliArgs(argv: readonly string[]): CliAction {
  let mode: CliMode = "run";
  let dir: string | null = null;
  let daemonCommand: DaemonControlCommand | null = null;
  let continueSession: string | null = null;
  let remote: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === "--help" || arg === "-h") {
      return { kind: "print", text: cliHelpText(), exitCode: 0 };
    }
    if (arg === "--version" || arg === "-v") {
      return { kind: "print", text: cliVersionText(), exitCode: 0 };
    }
    if (arg === "--remote" || arg.startsWith("--remote=")) {
      if (remote !== null) {
        return usageError("--remote may only be specified once");
      }
      let value: string;
      if (arg === "--remote") {
        const next = argv[index + 1];
        if (next === undefined || next.startsWith("-")) {
          return usageError("Missing value for --remote");
        }
        value = next;
        index += 1;
      } else {
        value = arg.slice("--remote=".length);
      }
      if (value.length === 0) {
        return usageError("Missing value for --remote");
      }
      try {
        remote = normalizeRemoteTarget(value);
      } catch (error) {
        return usageError(
          `Invalid --remote value: ${error instanceof Error ? error.message : "invalid target"}`,
        );
      }
      continue;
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
    if (remote !== null) {
      return usageError("--remote cannot be combined with --install or --uninstall");
    }
    return mode === "install"
      ? { kind: "install", dir }
      : { kind: "uninstall", dir };
  }
  if (dir !== null) return usageError("--dir requires --install or --uninstall");
  if (remote !== null) {
    if (mode === "run-direct") {
      return usageError("--remote cannot be combined with --no-daemon");
    }
    if (mode === "daemon") {
      return usageError("--remote cannot be combined with --daemon");
    }
    if (mode === "daemon-control" && daemonCommand === "stdio") {
      return usageError("--remote cannot be combined with daemon stdio");
    }
  }
  switch (mode) {
    case "continue":
      return withRemote(
        continueSession !== null
          ? { kind: "continue" as const, session: continueSession }
          : { kind: "continue" as const },
        remote,
      );
    case "daemon":
      return { kind: "daemon" };
    case "daemon-control":
      if (daemonCommand === null) {
        return usageError(
          "Missing daemon command (start, stop, restart, status, session)",
        );
      }
      return withRemote(
        { kind: "daemon-control" as const, command: daemonCommand },
        remote,
      );
    case "run-direct":
      return { kind: "run", noDaemon: true };
    default:
      return withRemote({ kind: "run" as const }, remote);
  }
}
