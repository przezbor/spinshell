#!/usr/bin/env bun

import { writeSync } from "node:fs";
import { createCliRenderer, type CliRenderer } from "@opentui/core";
import { render } from "@opentui/solid";
import { App } from "./app/App";
import type { ExistingSessionSummary } from "./app/types";
import { CLI_NAME, parseCliArgs, type DaemonControlCommand } from "./cli";
import {
  DaemonConnection,
  connectDaemonWithRetry,
  isDaemonListening,
  requestDaemonShutdown,
  spawnDaemonProcess,
} from "./daemon/connection";
import { resolveDaemonEndpoint } from "./daemon/endpoint";
import { runDaemon } from "./daemon/main";
import {
  type DaemonSessionSummary,
  type WelcomeMessage,
} from "./daemon/protocol";
import { RemoteChatClient } from "./daemon/remoteClient";
import { runInstallAction } from "./install";
import type {
  ChatClientContract,
  ChatClientOptions,
} from "./spinchat/chat/client";
import type { TargetId } from "./spinchat/targets";
import { createTerminalBackgroundController } from "./terminal/background";
import {
  APP_RENDERER_CONFIG,
  applyRendererListenerLimit,
} from "./terminal/renderer";
import { installQuitSignalHandlers } from "./terminal/signals";
import {
  createStartupAnimation,
  type StartupAnimation,
} from "./terminal/startup";
import {
  detachNoticeColorEnabled,
  detachNoticeText,
} from "./terminal/detachNotice";
import { applyTerminalTitle } from "./terminal/title";

const cli = parseCliArgs(process.argv.slice(2));
if (cli.kind === "print") {
  console.log(cli.text);
  process.exit(cli.exitCode);
}
if (cli.kind === "install" || cli.kind === "uninstall") {
  process.exit(runInstallAction(cli.kind, cli.dir));
}
if (cli.kind === "daemon") {
  process.exit(await runDaemon());
}

const endpoint = resolveDaemonEndpoint();

async function runStop(): Promise<number> {
  if (!(await isDaemonListening(endpoint, 600))) {
    console.log("No background daemon is running.");
    return 0;
  }
  const stopped = await requestDaemonShutdown(endpoint);
  if (!stopped) {
    console.error("Could not stop the background daemon.");
    return 1;
  }
  console.log("Background daemon stopped.");
  return 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

type DaemonStartResult =
  | "started"
  | "already-running"
  | "shutting-down"
  | "failed";

async function probeDaemonControl(
  timeoutMs = 1_500,
): Promise<DaemonConnection | null> {
  try {
    return await DaemonConnection.connect(endpoint, "control", { timeoutMs });
  } catch {
    return null;
  }
}

async function startDaemonIfNeeded(): Promise<DaemonStartResult> {
  if (await isDaemonListening(endpoint, 300)) {
    const existing = await probeDaemonControl();
    if (!existing) return "failed";
    try {
      if (existing.welcome.ok) return "already-running";
      return existing.welcome.error === "shutting-down"
        ? "shutting-down"
        : "failed";
    } finally {
      existing.close();
    }
  }
  spawnDaemonProcess();
  let connection: DaemonConnection;
  try {
    connection = await connectDaemonWithRetry(endpoint, "control");
  } catch {
    return "failed";
  }
  try {
    if (connection.welcome.ok) return "started";
    return connection.welcome.error === "shutting-down"
      ? "shutting-down"
      : "failed";
  } finally {
    connection.close();
  }
}

function reportDaemonStartFailure(result: DaemonStartResult): number {
  if (result === "shutting-down") {
    console.error("The background daemon is shutting down. Try again.");
  } else {
    console.error("Could not start the background daemon.");
  }
  return 1;
}

async function runDaemonStart(): Promise<number> {
  const result = await startDaemonIfNeeded();
  if (result === "started") {
    console.log("Background daemon started.");
    return 0;
  }
  if (result === "already-running") {
    console.log("Background daemon is already running.");
    return 0;
  }
  return reportDaemonStartFailure(result);
}

async function runDaemonRestart(): Promise<number> {
  let wasRunning = false;
  if (await isDaemonListening(endpoint, 600)) {
    wasRunning = true;
    const stopped = await requestDaemonShutdown(endpoint);
    if (!stopped) {
      console.error("Could not stop the background daemon.");
      return 1;
    }
    const deadline = Date.now() + 5_000;
    while (await isDaemonListening(endpoint, 200)) {
      if (Date.now() >= deadline) {
        console.error("Could not stop the background daemon.");
        return 1;
      }
      await sleep(50);
    }
  }
  const result = await startDaemonIfNeeded();
  if (result === "started" || result === "already-running") {
    console.log(
      wasRunning && result === "started"
        ? "Background daemon restarted."
        : result === "already-running"
          ? "Background daemon is already running."
          : "Background daemon started.",
    );
    return 0;
  }
  return reportDaemonStartFailure(result);
}

async function runDaemonStatus(): Promise<number> {
  const connection = await probeDaemonControl();
  if (!connection) {
    console.log("Background daemon: not running");
    return 1;
  }
  try {
    if (!connection.welcome.ok) {
      if (connection.welcome.error === "shutting-down") {
        console.log("Background daemon: shutting down");
      } else {
        console.log("Background daemon: not running");
      }
      return 1;
    }
    console.log(daemonStatusText(connection.welcome));
    return 0;
  } finally {
    connection.close();
  }
}

const TARGET_LABELS: Record<TargetId, string> = {
  "spin-general": "spin.de · General",
  "spin-erotic": "spin.de · Erotic",
  spinchat: "spinchat.com",
};

function welcomeSessions(welcome: WelcomeMessage): DaemonSessionSummary[] {
  if (welcome.sessions) return welcome.sessions;
  if (welcome.hasSession && welcome.target && welcome.session) {
    return [
      {
        id: welcome.sessionId ?? "s1",
        username: welcome.session.username,
        target: welcome.target,
        status: welcome.session.status,
        attached: welcome.attached === true,
        connectionStatus: welcome.connectionStatus ?? "disconnected",
      },
    ];
  }
  return [];
}

function daemonStatusText(welcome: WelcomeMessage): string {
  return [
    "Background daemon: running",
    `Endpoint: ${endpoint}`,
    `Sessions: ${welcomeSessions(welcome).length}`,
    `Attached: ${welcome.attached === true ? "yes" : "no"}`,
  ].join("\n");
}

function sessionListLines(
  sessions: readonly DaemonSessionSummary[],
): string[] {
  return sessions.map((entry) => {
    const label = TARGET_LABELS[entry.target.id] ?? entry.target.id;
    return `  ${entry.id}  ${entry.username}@${entry.target.id} · ${label} · ${entry.connectionStatus}${entry.attached ? " · attached" : ""}`;
  });
}

// bei bestehenden sessions denselben statusbericht wie "daemon status" samt
// session-liste ausgeben; true bedeutet, die tui nicht zu starten.
async function reportExistingSessions(): Promise<boolean> {
  if (!(await isDaemonListening(endpoint, 300))) return false;
  const connection = await probeDaemonControl();
  if (!connection) return false;
  try {
    if (!connection.welcome.ok) return false;
    const sessions = welcomeSessions(connection.welcome);
    if (sessions.length === 0) return false;
    const lines = [
      daemonStatusText(connection.welcome),
      "",
      "Active sessions:",
      ...sessionListLines(sessions),
      sessions.length === 1
        ? "Resume with `spinshell -c <session>` (or `spinshell -c` for the only session)."
        : "Choose one with `spinshell -c <session>`.",
    ];
    console.log(lines.join("\n"));
    return true;
  } finally {
    connection.close();
  }
}

function toExistingSessionSummaries(
  connection: DaemonConnection,
): ExistingSessionSummary[] {
  const welcome = connection.welcome;
  const currentId = welcome.sessionId;
  return welcomeSessions(welcome)
    .filter((entry) => entry.id !== currentId)
    .map((entry) => ({
      id: entry.id,
      username: entry.username,
      target: entry.target.id,
    }));
}

async function runDaemonSession(): Promise<number> {
  const connection = await probeDaemonControl();
  if (!connection) {
    console.log("Background daemon: not running");
    return 1;
  }
  try {
    if (!connection.welcome.ok) {
      if (connection.welcome.error === "shutting-down") {
        console.log("Background daemon: shutting down");
      } else {
        console.log("Background daemon: not running");
      }
      return 1;
    }
    const sessions = welcomeSessions(connection.welcome);
    if (sessions.length === 0) {
      console.log("No active sessions.");
      return 0;
    }
    const lines = [`Active sessions: ${sessions.length}`];
    for (const entry of sessions) {
      lines.push(
        [
          `- ${entry.id} ${entry.username}@${entry.target.id}`,
          `  Target: ${TARGET_LABELS[entry.target.id] ?? entry.target.id}`,
          `  Status: ${entry.status}`,
          `  Connection: ${entry.connectionStatus}`,
          `  Attached: ${entry.attached ? "yes" : "no"}`,
        ].join("\n"),
      );
    }
    console.log(lines.join("\n"));
    return 0;
  } finally {
    connection.close();
  }
}

async function runDaemonControl(command: DaemonControlCommand): Promise<number> {
  switch (command) {
    case "start":
      return runDaemonStart();
    case "stop":
      return runStop();
    case "restart":
      return runDaemonRestart();
    case "status":
      return runDaemonStatus();
    case "session":
      return runDaemonSession();
  }
}

async function attachDefault(
  animation: StartupAnimation,
): Promise<DaemonConnection | null> {
  if (await isDaemonListening(endpoint)) {
    animation.setLabel("Connecting to background spinshell...");
  } else {
    animation.setLabel("Starting background spinshell daemon...");
    spawnDaemonProcess();
  }

  let connection: DaemonConnection;
  try {
    connection = await connectDaemonWithRetry(endpoint, "attach");
  } catch {
    animation.stop();
    console.error("Could not start the background daemon.");
    return null;
  }
  if (!connection.welcome.ok) {
    const error = connection.welcome.error;
    connection.close();
    animation.stop();
    if (error === "already-attached") {
      console.error(
        "The background spinshell is already attached in another terminal.",
      );
    } else if (error === "shutting-down") {
      console.error("The background daemon is shutting down. Try again.");
    } else {
      console.error(
        `Could not attach to the background daemon (${error ?? "unknown error"}).`,
      );
    }
    return null;
  }
  return connection;
}

async function attachExisting(
  animation: StartupAnimation,
  selector?: string,
): Promise<DaemonConnection | null> {
  let connection: DaemonConnection;
  try {
    connection = await DaemonConnection.connect(endpoint, "attach", {
      timeoutMs: 1_500,
      resume: true,
      ...(selector !== undefined ? { select: selector } : {}),
    });
  } catch {
    animation.stop();
    console.error("No background spinshell is running. Start spinshell first.");
    return null;
  }
  if (!connection.welcome.ok) {
    const error = connection.welcome.error;
    const sessions = welcomeSessions(connection.welcome);
    connection.close();
    animation.stop();
    if (error === "multiple-sessions") {
      console.error(
        "Multiple background sessions are running. Choose one with `spinshell -c <session>`:",
      );
      for (const line of sessionListLines(sessions)) console.error(line);
    } else if (error === "session-not-found") {
      console.error(
        selector !== undefined && selector.trim().length > 0
          ? `No background session matches "${selector.trim()}". Choose one with \`spinshell -c <session>\`:`
          : "No background session matches the selection. Choose one with `spinshell -c <session>`:",
      );
      for (const line of sessionListLines(sessions)) console.error(line);
    } else if (error === "session-ambiguous") {
      console.error(
        "Multiple background sessions match the selection. Choose one with `spinshell -c <session>` (user@target):",
      );
      for (const line of sessionListLines(sessions)) console.error(line);
    } else if (error === "no-session") {
      console.error("No background spinshell session is running.");
    } else if (error === "shutting-down") {
      console.error("The background daemon is shutting down. Try again.");
    } else {
      console.error(
        `Could not attach to the background daemon (${error ?? "unknown error"}).`,
      );
    }
    return null;
  }
  if (
    connection.welcome.hasSession &&
    (!connection.welcome.target || !connection.welcome.session)
  ) {
    connection.close();
    animation.stop();
    console.error("The background spinshell has an incomplete session.");
    return null;
  }
  return connection;
}

if (cli.kind === "daemon-control") {
  process.exit(await runDaemonControl(cli.command));
}

function isSourceEntry(): boolean {
  const entry = process.argv[1] ?? "";
  return /\.(?:[cm]?[jt]sx?)$/i.test(entry);
}

function reattachCommand(): string {
  return isSourceEntry() ? "bun run start --continue" : `${CLI_NAME} -c`;
}

function startCommand(): string {
  return isSourceEntry() ? "bun run start" : CLI_NAME;
}

let connection: DaemonConnection | null = null;
let initialClient: ChatClientContract | null = null;
let initialTarget: ReturnType<typeof resolveInitialTarget> = undefined;
let initialSessions: ExistingSessionSummary[] = [];

function resolveInitialTarget(
  value: NonNullable<DaemonConnection["welcome"]["target"]> | undefined,
) {
  return value?.id;
}

function restoreExistingSession(connection: DaemonConnection): boolean {
  const welcome = connection.welcome;
  if (!welcome.hasSession) return true;
  const target = welcome.target;
  const session = welcome.session;
  if (!target || !session) return false;
  initialClient = new RemoteChatClient({
    connection,
    target,
    session,
    existingSession: true,
  });
  initialTarget = resolveInitialTarget(target);
  return true;
}

if (cli.kind === "continue") {
  const animation = createStartupAnimation(
    "Reattaching to background spinshell...",
  );
  connection = await attachExisting(animation, cli.session);
  if (!connection) {
    animation.stop();
    process.exit(1);
  }
  const resumed = restoreExistingSession(connection);
  if (!resumed || !connection.welcome.hasSession) {
    connection.close();
    animation.stop();
    console.error("The background spinshell has an incomplete session.");
    process.exit(1);
  }
  initialSessions = toExistingSessionSummaries(connection);
  await animation.complete("session restored");
} else {
  if (await reportExistingSessions()) {
    process.exit(0);
  }
  const animation = createStartupAnimation("Starting spinshell...");
  connection = await attachDefault(animation);
  if (!connection) {
    animation.stop();
    process.exit(1);
  }
  if (!restoreExistingSession(connection)) {
    connection.close();
    animation.stop();
    console.error("The background spinshell has an incomplete session.");
    process.exit(1);
  }
  initialSessions = toExistingSessionSummaries(connection);
  await animation.complete("spinshell is ready");
}

const sharedConnection = connection;

// renderer-groesse unter windows mit der terminalgroesse synchron halten: sigwinch
// feuert dort nicht zuverlaessig und bun aktualisiert columns/rows teils erst nach
// _refreshsize(); sonst bleibt die app nach maximieren/vergroessern auf alter flaeche.
function watchWindowsTerminalSize(renderer: CliRenderer): void {
  if (process.platform !== "win32") return;
  const stdout = process.stdout;
  const refreshable = stdout as unknown as { _refreshSize?: () => void };
  let syncing = false;

  const syncSize = () => {
    if (syncing || renderer.isDestroyed) return;
    syncing = true;
    try {
      refreshable._refreshSize?.();
      const width = stdout.columns;
      const height = stdout.rows;
      if (!width || !height) return;
      if (width === renderer.width && height === renderer.height) return;
      renderer.resize(width, height);
    } finally {
      syncing = false;
    }
  };

  const timer = setInterval(syncSize, 200);
  const handle = timer as unknown as { unref?: () => void };
  handle.unref?.();
  stdout.on("resize", syncSize);
  renderer.once("destroy", () => {
    clearInterval(timer);
    stdout.off("resize", syncSize);
  });
  syncSize();
}

const renderer = await createCliRenderer(APP_RENDERER_CONFIG);
applyRendererListenerLimit(renderer);
applyTerminalTitle(renderer);
watchWindowsTerminalSize(renderer);

let appQuit: (() => void) | null = null;
let currentConnection: DaemonConnection | null = sharedConnection;
let detaching = false;

const closeConnection = () => {
  const current = currentConnection;
  currentConnection = null;
  if (!current) return;
  try {
    current.close();
  } catch {
  }
};

let exiting = false;
const exitTui = (notice?: string) => {
  if (exiting) return;
  exiting = true;
  closeConnection();
  if (!renderer.isDestroyed) renderer.destroy();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (notice) {
      try {
        writeSync(1, `\n${notice}\n`);
      } catch {
      }
    }
    process.exit(0);
  };
  const fallback = setTimeout(finish, 1_500);
  const handle = fallback as unknown as { unref?: () => void };
  handle.unref?.();
  Promise.resolve(renderer.closed).then(
    () => {
      clearTimeout(fallback);
      finish();
    },
    () => {
      clearTimeout(fallback);
      finish();
    },
  );
};

const detach = (announce = false) => {
  if (detaching) return;
  detaching = true;
  if (!announce) {
    exitTui();
    return;
  }
  const active = currentConnection;
  const sessionSummary = active
    ? active
        .request<DaemonSessionSummary>("session.info", undefined, 500)
        .catch(() => null)
    : Promise.resolve(null);
  void sessionSummary.then((session) => {
    exitTui(
      detachNoticeText({
        session,
        continueCommand: reattachCommand(),
        startCommand: startCommand(),
        color: detachNoticeColorEnabled(),
      }),
    );
  });
};

const shutdownBackend = async () => {
  const current = currentConnection;
  if (current) {
    try {
      await current.request("shutdownIfIdle", undefined, 2_500);
    } catch {
    }
  }
  closeConnection();
};

renderer.once("destroy", () => {
  closeConnection();
});

sharedConnection.onShutdown(() => {
  if (detaching) return;
  detaching = true;
  exitTui();
});

installQuitSignalHandlers({
  renderer,
  getQuitHandler: () => appQuit,
  onHangup: () => detach(false),
});

const terminalBackground = createTerminalBackgroundController();

const createClientBridge = (options: ChatClientOptions): ChatClientContract => {
  const activeConnection = currentConnection;
  if (!activeConnection) {
    throw new Error("background daemon connection is closed");
  }
  const remoteOptions = {
    connection: activeConnection,
    target: options.target,
    session: options.session,
    existingSession: false,
    ...(options.password !== undefined ? { password: options.password } : {}),
    ...(options.rejoinOnIdle !== undefined
      ? { rejoinOnIdle: options.rejoinOnIdle }
      : {}),
    ...(options.maxEntriesPerView !== undefined
      ? { maxEntriesPerView: options.maxEntriesPerView }
      : {}),
    ...(options.privacy !== undefined ? { privacy: options.privacy } : {}),
    ...(options.autoAway !== undefined ? { autoAway: options.autoAway } : {}),
    ...(options.replaceSession ? { replaceSession: true } : {}),
  };
  return new RemoteChatClient(remoteOptions);
};

await render(
  () => (
    <App
      terminalBackground={terminalBackground}
      initialTarget={initialTarget}
      initialSessions={initialSessions}
      client={initialClient ?? undefined}
      createClient={createClientBridge}
      onDetach={() => detach(true)}
      onShutdownBackend={shutdownBackend}
      onExit={() => exitTui()}
      registerQuitHandler={(quit) => {
        appQuit = quit;
        return () => {
          if (appQuit === quit) appQuit = null;
        };
      }}
    />
  ),
  renderer,
);
