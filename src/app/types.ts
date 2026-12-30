
import type { TranslationKey } from "../i18n";
import type { TargetId } from "../spinchat/targets";

export type FeedbackTone = "info" | "success" | "error";

export interface ExistingSessionSummary {
  id: string;
  username: string;
  target: TargetId;
}

export interface MessageRef {
  key: TranslationKey;
  params?: Record<string, string | number>;
}

export interface Feedback extends MessageRef {
  tone: FeedbackTone;
}

export interface HomeUpdateState {
  phase: "available" | "installing" | "installed";
  version: string;
}

export type UpdateCheckResult =
  | { status: "available"; version: string }
  | { status: "up-to-date" }
  | { status: "error"; feedback: Feedback };

export type UpdateInstallResult =
  | { status: "installed"; version: string }
  | { status: "error"; feedback: Feedback };

export type OverlayState =
  | { kind: "help" }
  | { kind: "session" }
  | { kind: "spotify-login"; url: string }
  | { kind: "settings" }
  | { kind: "palette" }
  | { kind: "picker" }
  | { kind: "banlist"; room: string }
  | { kind: "topic"; room: string }
  | { kind: "user-menu"; room: string; nick: string }
  | { kind: "user-color"; room: string; nick: string }
  | { kind: "channels" }
  | { kind: "client-menu" }
  | { kind: "quit-confirm" };

export type ScrollRegister = (el: { scrollBy: (delta: number | { x: number; y: number }, unit?: "absolute" | "viewport" | "content" | "step") => void; scrollTo: (position: number | { x: number; y: number }) => void } | null) => void;
