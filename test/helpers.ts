
import {
  ChatClient,
  type ChatClientOptions,
  type ChatTransportFactory,
  type ChatTransportHandle,
} from "../src/spinchat/chat/client";
import {
  parseServerLine,
  type ServerEvent,
} from "../src/spinchat/chat/protocol";
import type {
  ChatTransportOptions,
  TransportState,
} from "../src/spinchat/chat/transport";
import type { SpinSession } from "../src/spinchat/session";
import {
  getTarget,
  type SpinTarget,
  type TargetId,
  type TargetOverrides,
} from "../src/spinchat/targets";

export const TEST_SESSION: SpinSession = {
  username: "Tester",
  status: "OK",
  session: "test-session-ABC0123456789",
  secret: "0123456789abcdef0123456789abcdef",
  userId: 42,
  vip: false,
  port: 3003,
};

export function testTarget(
  id: TargetId = "spin-general",
  overrides?: TargetOverrides,
): SpinTarget {
  return getTarget(id, overrides);
}

export class FakeTransport implements ChatTransportHandle {
  serverMode = 0;
  started = false;
  closed = false;
  manualDrop = false;
  readonly sent: string[] = [];
  readonly reconnectReasons: string[] = [];
  readonly options: ChatTransportOptions;
  private dropPromise: Promise<void> | null = null;
  private dropResolve: (() => void) | null = null;

  constructor(options: ChatTransportOptions) {
    this.options = options;
  }

  start(): void {
    this.started = true;
  }

  send(line: string): void {
    if (!this.closed) this.sent.push(line);
  }

  reconnect(reason?: string): void {
    this.reconnectReasons.push(reason ?? "requested");
    this.options.onState({
      name: "reconnecting",
      reason: reason ?? "requested",
      attempt: 1,
      maxAttempts: 6,
      retryInMs: 0,
    });
  }

  drop(): Promise<void> {
    if (this.dropPromise) return this.dropPromise;
    if (this.closed) return Promise.resolve();
    this.sent.push("e");
    this.dropPromise = new Promise<void>((resolve) => {
      this.dropResolve = resolve;
    });
    if (!this.manualDrop) this.completeDrop();
    return this.dropPromise;
  }

  completeDrop(): void {
    const resolve = this.dropResolve;
    this.dropResolve = null;
    if (!this.closed) {
      this.closed = true;
      this.options.onState({
        name: "closed",
        reason: "client-closed",
        fatal: false,
      });
    }
    resolve?.();
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.options.onState({
        name: "closed",
        reason: "client-closed",
        fatal: false,
      });
    }
    this.completeDrop();
  }

  line(raw: string): void {
    if (this.closed) return;
    const event = parseServerLine(raw, this.serverMode);
    if (event) this.event(event);
  }

  event(event: ServerEvent): void {
    if (this.closed) return;
    if (event.type === "server-info") this.serverMode = event.mode;
    this.options.onEvent(event);
  }

  state(state: TransportState): void {
    this.options.onState(state);
  }

  latencyStart(startedAtMs: number): void {
    if (this.closed) return;
    this.options.onLatencyStart?.(startedAtMs);
  }

  latency(rttMs: number): void {
    if (this.closed) return;
    this.options.onLatency?.(rttMs);
  }

  greet(mode = 0, version = 1): void {
    this.line(`:${mode}#${version}`);
  }

  connect(mode = 0): void {
    this.greet(mode);
    this.line("a");
  }

  disconnect(code: string): void {
    this.line(`e${code}`);
  }

  joinAsSelf(room: string, rights = 17, nick = this.options.user): void {
    this.line(`+${room}#a#${nick}#-#${rights}#f#127.0.0.1`);
  }

  joinUser(room: string, nick: string, rights = 3, flags = "f"): void {
    this.line(`+${room}#a#${nick}#-#${rights}#${flags}#127.0.0.1`);
  }

  leaveUser(
    room: string,
    nick: string,
    leaveType = "A",
    by = "-",
    flags = "f",
  ): void {
    this.line(`+${room}#${leaveType}#${nick}#${by}#1#${flags}#127.0.0.1`);
  }

  roomUsers(
    room: string,
    users: Array<{ nick: string; rights?: number; status?: string }>,
  ): void {
    const entries = users.map((user) => {
      const parts = (user.status ?? "m:f:p").split(":");
      return `${user.nick}:${user.rights ?? 1}:${parts[0] ?? ""}:${parts[1] ?? ""}:${parts[2] ?? ""}`;
    });
    this.line(`j${room}#${entries.join("#")}`);
  }

  say(room: string, nick: string, text: string, rights = 1): void {
    this.line(`g${room}#${nick}#${rights}#a#${text}`);
  }

  emote(room: string, nick: string, text: string, rights = 1): void {
    this.line(`g${room}#${nick}#${rights}#c#${text}`);
  }

  clearSent(): void {
    this.sent.length = 0;
  }
}

export interface TestClientHarness {
  client: ChatClient;
  transport: FakeTransport;
}

export interface HarnessOptions {
  target?: SpinTarget;
  session?: Partial<SpinSession>;
  password?: string;
  fetchImpl?: typeof fetch;
  maxEntriesPerView?: number;
  now?: () => number;
  connect?: boolean;
  rejoinOnIdle?: boolean;
  privacy?: ChatClientOptions["privacy"];
  autoAway?: ChatClientOptions["autoAway"];
}

export function createHarness(options: HarnessOptions = {}): TestClientHarness {
  let created: FakeTransport | null = null;
  const transportFactory: ChatTransportFactory = (transportOptions) => {
    created = new FakeTransport(transportOptions);
    return created;
  };
  const safeFetch = (async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (new URL(url).pathname === "/logout") {
      return new Response(null, { status: 302 });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  const clientOptions: ChatClientOptions = {
    target: options.target ?? testTarget(),
    session: { ...TEST_SESSION, ...options.session },
    transportFactory,
    fetchImpl: options.fetchImpl ?? safeFetch,
  };
  if (options.password !== undefined) {
    clientOptions.password = options.password;
  }
  if (options.maxEntriesPerView !== undefined) {
    clientOptions.maxEntriesPerView = options.maxEntriesPerView;
  }
  if (options.now) {
    clientOptions.now = options.now;
  }
  if (options.rejoinOnIdle !== undefined) {
    clientOptions.rejoinOnIdle = options.rejoinOnIdle;
  }
  if (options.privacy !== undefined) {
    clientOptions.privacy = options.privacy;
  }
  if (options.autoAway !== undefined) {
    clientOptions.autoAway = options.autoAway;
  }
  const client = new ChatClient(clientOptions);
  client.connect();
  if (!created) throw new Error("FakeTransport wurde nicht erzeugt");
  const transport: FakeTransport = created;
  if (options.connect !== false) transport.connect();
  return { client, transport };
}
