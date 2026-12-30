
import { HOSTS } from "./endpoints";
import { reveal } from "./obfuscation";

export type TargetId = "spin-general" | "spin-erotic" | "spinchat";

export type TargetLabelKey =
  | "target.spinGeneral"
  | "target.spinErotic"
  | "target.spinchat";

export interface SpinTarget {
  id: TargetId;
  labelKey: TargetLabelKey;
  webHost: string;
  chatHost: string;
  serverPort: number;
}

export const TARGET_IDS: readonly TargetId[] = [
  "spin-general",
  "spin-erotic",
  "spinchat",
];

export const DEFAULT_TARGETS: Readonly<Record<TargetId, SpinTarget>> = {
  "spin-general": {
    id: "spin-general",
    labelKey: "target.spinGeneral",
    webHost: HOSTS.spinWeb,
    chatHost: HOSTS.spinChat,
    serverPort: Number(reveal("DA8PDA==")),
  },
  "spin-erotic": {
    id: "spin-erotic",
    labelKey: "target.spinErotic",
    webHost: HOSTS.spinWeb,
    chatHost: HOSTS.spinChat2,
    serverPort: Number(reveal("DA8PCw==")),
  },
  spinchat: {
    id: "spinchat",
    labelKey: "target.spinchat",
    webHost: HOSTS.spinchatWeb,
    chatHost: HOSTS.spinchatChat,
    serverPort: Number(reveal("DA8PDg==")),
  },
};

export type TargetOverrides = Partial<
  Pick<SpinTarget, "webHost" | "chatHost" | "serverPort">
>;

export function getTarget(
  id: TargetId,
  overrides?: TargetOverrides,
): SpinTarget {
  const base = DEFAULT_TARGETS[id];
  return { ...base, ...overrides, id };
}

export function isTargetId(value: string): value is TargetId {
  return (TARGET_IDS as readonly string[]).includes(value);
}
