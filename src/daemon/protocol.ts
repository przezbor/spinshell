
import type {
  AutoAwayReplySettings,
  ChatState,
  ConnectionStatus,
  DialogPrivacySettings,
} from "../spinchat/chat/client";
import type { SpinSession } from "../spinchat/session";
import type { SpinTarget } from "../spinchat/targets";
import type { StateDelta } from "./stateDelta";

export const DAEMON_PROTOCOL_VERSION = 3;

export type DaemonMode = "attach" | "control";

export interface HelloMessage {
  type: "hello";
  version: number;
  mode: DaemonMode;
  resume?: boolean;
  select?: string;
}

export interface DaemonSessionSummary {
  id: string;
  username: string;
  target: SpinTarget;
  status: string;
  attached: boolean;
  connectionStatus: ConnectionStatus;
}

export interface WelcomeMessage {
  type: "welcome";
  ok: boolean;
  error?: string;
  hasSession?: boolean;
  attached?: boolean;
  target?: SpinTarget;
  session?: SpinSession;
  sessionId?: string;
  connectionStatus?: ConnectionStatus;
  state?: ChatState;
  sessions?: DaemonSessionSummary[];
}

export type DaemonAction =
  | "session.start"
  | "session.logout"
  | "session.reconnect"
  | "session.info"
  | "shutdown"
  | "shutdownIfIdle"
  | "setPrivacySettings"
  | "setAutoAwaySettings"
  | "setRejoinOnIdle"
  | "setShowAwayBackMessages"
  | "setMaxEntriesPerView"
  | "selectConsole"
  | "selectRoom"
  | "selectDialog"
  | "joinRoom"
  | "leaveRoom"
  | "clearRoomEntries"
  | "sendRoomMessage"
  | "sendRoomEmote"
  | "warnUser"
  | "hideUser"
  | "moderate"
  | "serverKickBan"
  | "serverMute"
  | "requestBanList"
  | "setRoomLock"
  | "openDialog"
  | "closeDialog"
  | "clearDialogEntries"
  | "sendDialogMessage"
  | "sendDialogEmote"
  | "sendDialogNotice"
  | "setDialogTyping"
  | "setAway"
  | "clearAway"
  | "clearActiveEntries";

export interface CommandMessage {
  type: "command";
  id?: string | number;
  action: DaemonAction;
  payload?: unknown;
}

export interface ResponseMessage {
  type: "response";
  id: string | number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

export type StateMessage =
  | { type: "state"; state: ChatState }
  | { type: "state"; delta: StateDelta };

export interface ShutdownMessage {
  type: "shutdown";
}

export type DaemonMessage =
  | WelcomeMessage
  | ResponseMessage
  | StateMessage
  | ShutdownMessage;

export type DaemonClientMessage = HelloMessage | CommandMessage;

export interface StartSessionPayload {
  target: SpinTarget;
  session: SpinSession;
  password?: string;
  rejoinOnIdle?: boolean;
  showAwayBackMessages?: boolean;
  maxEntriesPerView?: number;
  privacy?: Partial<DialogPrivacySettings>;
  autoAway?: Partial<AutoAwayReplySettings>;
  replaceSession?: boolean;
}

export function encodeDaemonMessage(message: DaemonClientMessage | DaemonMessage): string {
  return `${JSON.stringify(message)}\n`;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
