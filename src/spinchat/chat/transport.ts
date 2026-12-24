// http-gateway-transport (wie htmlchat.js): post /conn?ajax=1&sid=<session>&ign=<ms>
// oeffnet einen langen streaming-response; nach der begruessung geht das login-paket per
// post /in raus. pro paket wird snd hochgezaehlt und bestaetigt (nur ein paket offen);
// serverbefehle setzen die naechste msgid, loesen soft-reconnect aus oder beenden den stream;
// bei verlust reconnect mit reconnect=y&ack=<msgid-1> und backoff, 429/5xx/http-fehler sofort ab (server-schonung).

import { PATHS } from "../endpoints";
import { decodeWireLine, urlstr } from "../encoding";
import type { SpinTarget } from "../targets";
import { dropCommand, parseServerLine, type ServerEvent } from "./protocol";

export type TransportStateName =
  | "connecting"
  | "streaming"
  | "reconnecting"
  | "closed";

export interface TransportState {
  name: TransportStateName;
  reason?: string;
  attempt?: number;
  maxAttempts?: number;
  retryInMs?: number;
  fatal?: boolean;
  httpStatus?: number;
}

export interface TransportTiming {
  heartbeatIntervalMs: number;
  keepaliveIdleMs: number;
  sendBatchDelayMs: number;
  sendConfirmTimeoutMs: number;
  maxResends: number;
  streamIdleTimeoutMs: number;
  connectTimeoutMs: number;
  reconnectBaseDelayMs: number;
  reconnectMaxDelayMs: number;
  softReconnectDelayMs: number;
  maxReconnectAttempts: number;
  dropTimeoutMs: number;
}

export const DEFAULT_TRANSPORT_TIMING: TransportTiming = {
  heartbeatIntervalMs: 1000,
  keepaliveIdleMs: 17_000,
  sendBatchDelayMs: 25,
  sendConfirmTimeoutMs: 5_000,
  maxResends: 3,
  streamIdleTimeoutMs: 45_000,
  connectTimeoutMs: 15_000,
  reconnectBaseDelayMs: 500,
  reconnectMaxDelayMs: 10_000,
  softReconnectDelayMs: 100,
  maxReconnectAttempts: 6,
  dropTimeoutMs: 5_000,
};

export interface ChatTransportOptions {
  target: SpinTarget;
  user: string;
  session: string;
  createLoginPacket: () => string;
  onEvent: (event: ServerEvent) => void;
  onState: (state: TransportState) => void;
  onLatencyStart?: (startedAtMs: number) => void;
  onLatency?: (rttMs: number) => void;
  fetchImpl?: typeof fetch;
  now?: () => number;
  timing?: Partial<TransportTiming>;
}

type TimerHandle = ReturnType<typeof setTimeout>;

interface InFlightPacket {
  packet: string;
  snd: number;
  sentAt: number;
  resends: number;
}

export class ChatTransport {
  private readonly opts: ChatTransportOptions;
  private readonly timing: TransportTiming;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  private started = false;
  private closed = false;
  private dropping = false;
  private dropPromise: Promise<void> | null = null;
  private dropResolve: (() => void) | null = null;
  private dropTimer: TimerHandle | null = null;

  private generation = 0;
  private activeGeneration: number | null = null;

  private streamAbort: AbortController | null = null;
  private connectTimer: TimerHandle | null = null;
  private sendAbort: AbortController | null = null;
  private sendTimer: TimerHandle | null = null;
  private sendSeq = 0;
  private sending = false;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private flushTimer: TimerHandle | null = null;
  private reconnectTimer: TimerHandle | null = null;

  private queue: string[] = [];
  private inFlight: InFlightPacket | null = null;
  private sndid = 0;
  private highestSendReceipt = -1;
  private msgid = 0;
  private reconnectCount = 0;
  private reconnectAttempt = 0;

  private hasGreeted = false;
  private receivedInSession = 0;
  private lastReceiveAt = 0;
  private lastSendAt = 0;
  private lastConnectAt = 0;
  private serverModeValue = 0;

  constructor(options: ChatTransportOptions) {
    this.opts = options;
    this.timing = { ...DEFAULT_TRANSPORT_TIMING, ...options.timing };
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => Date.now());
  }

  get serverMode(): number {
    return this.serverModeValue;
  }

  start(): void {
    if (this.started || this.closed) return;
    this.started = true;
    this.startHeartbeat();
    this.openStream(false, "start");
  }

  send(line: string): void {
    if (this.closed || this.dropping) return;
    this.queue.push(line);
    this.scheduleFlush();
  }

  reconnect(reason = "requested"): void {
    if (this.closed || this.dropping) return;
    this.triggerSoftReconnect(reason);
  }

  drop(timeoutMs: number = this.timing.dropTimeoutMs): Promise<void> {
    if (this.dropPromise) return this.dropPromise;
    if (this.closed) return Promise.resolve();
    this.dropping = true;
    this.dropPromise = new Promise<void>((resolve) => {
      this.dropResolve = resolve;
    });
    if (!this.started || this.activeGeneration === null || !this.hasGreeted) {
      this.finishDrop();
      return this.dropPromise;
    }
    this.clearReconnectTimer();
    this.abortSendRequest();
    this.inFlight = null;
    this.clearFlushTimer();
    this.queue = [dropCommand()];
    this.scheduleFlush(0);
    const timeout =
      Number.isFinite(timeoutMs) && timeoutMs > 0
        ? timeoutMs
        : this.timing.dropTimeoutMs;
    this.dropTimer = setTimeout(() => {
      this.dropTimer = null;
      this.finishDrop();
    }, timeout);
    return this.dropPromise;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.generation++;
    this.cleanup();
    this.opts.onState({ name: "closed", reason: "client-closed", fatal: false });
    this.settleDrop();
  }


  private isCurrent(generation: number): boolean {
    return !this.closed && generation === this.generation;
  }

  private openStream(forceReconnect: boolean, reason: string): void {
    if (this.closed || this.dropping) return;
    const generation = ++this.generation;
    const isReconnect = forceReconnect || this.reconnectCount > 0;
    const params: string[] = [];
    if (isReconnect) {
      params.push("reconnect=y");
      if (this.msgid > 0) params.push(`ack=${this.msgid - 1}`);
    }
    params.push(`sid=${encodeURIComponent(this.opts.session)}`);
    params.push(`ign=${this.now()}`);
    this.reconnectCount++;

    this.hasGreeted = false;
    this.receivedInSession = 0;
    this.lastConnectAt = this.now();
    this.lastReceiveAt = this.lastConnectAt;

    this.opts.onState({
      name: "connecting",
      reason,
      attempt: this.reconnectAttempt,
      maxAttempts: this.timing.maxReconnectAttempts,
    });

    const controller = new AbortController();
    this.streamAbort = controller;
    const url = `https://${this.opts.target.chatHost}${PATHS.conn}`;
    const body = `ajax=1&${params.join("&")}`;
    void this.consumeStream(generation, url, body, controller);
  }

  private async consumeStream(
    generation: number,
    url: string,
    body: string,
    controller: AbortController,
  ): Promise<void> {
    let response: Response;
    let timedOut = false;
    const connectTimer = setTimeout(() => {
      if (this.connectTimer === connectTimer) this.connectTimer = null;
      if (!this.isCurrent(generation)) return;
      timedOut = true;
      controller.abort();
      this.handleStreamLost(generation, "connect-timeout");
    }, this.timing.connectTimeoutMs);
    this.connectTimer = connectTimer;
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: controller.signal,
      });
    } catch {
      if (this.connectTimer === connectTimer) {
        clearTimeout(connectTimer);
        this.connectTimer = null;
      }
      if (timedOut || !this.isCurrent(generation)) return;
      this.handleStreamLost(generation, "network");
      return;
    }
    if (this.connectTimer === connectTimer) {
      clearTimeout(connectTimer);
      this.connectTimer = null;
    }

    if (!this.isCurrent(generation)) {
      void response.body?.cancel().catch(() => {});
      return;
    }

    if (response.status === 429 || response.status >= 500) {
      this.stopFatal(
        response.status === 429 ? "http-429" : `http-${response.status}`,
        response.status,
      );
      return;
    }
    if (!response.ok) {
      this.stopFatal(`http-${response.status}`, response.status);
      return;
    }
    if (!response.body) {
      this.handleStreamLost(generation, "empty-stream");
      return;
    }

    this.activeGeneration = generation;
    this.streamAbort = controller;
    this.opts.onState({ name: "streaming" });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (!this.isCurrent(generation)) {
          void reader.cancel().catch(() => {});
          return;
        }
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline = buffer.indexOf("\n");
        while (newline >= 0) {
          const rawLine = buffer.substring(0, newline);
          buffer = buffer.substring(newline + 1);
          this.handleRawLine(rawLine);
          if (!this.isCurrent(generation)) {
            void reader.cancel().catch(() => {});
            return;
          }
          newline = buffer.indexOf("\n");
        }
      }
    } catch {
      if (!this.isCurrent(generation)) return;
      if (this.dropping) {
        this.finishDrop();
        return;
      }
      this.handleStreamLost(generation, "stream-error");
      return;
    }

    if (!this.isCurrent(generation)) return;
    if (this.dropping) {
      this.finishDrop();
      return;
    }
    this.handleStreamLost(generation, "stream-ended");
  }

  private handleRawLine(rawLine: string): void {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    const decoded = decodeWireLine(line);
    this.noteReceive();
    if (decoded.length === 0) return;
    this.handleDecodedLine(decoded);
  }

  private noteReceive(): void {
    this.lastReceiveAt = this.now();
    this.receivedInSession++;
  }

  private handleDecodedLine(line: string): void {
    if (line.charAt(0) === "T") {
      this.handleControlLine(line);
      return;
    }

    if (this.dropping && line.charAt(0) === "e") {
      return;
    }

    if (line.charAt(0) === ":") {
      this.handleGreeting();
    }

    const event = parseServerLine(line, this.serverModeValue);
    if (!event) return;
    if (event.type === "server-info") {
      this.serverModeValue = event.mode;
    } else if (event.type === "connected") {
      this.reconnectAttempt = 0;
    }
    this.opts.onEvent(event);
  }

  private handleControlLine(line: string): void {
    if (line.startsWith("T#c#")) {
      const receipt = parseInt(line.substring(4), 10);
      if (Number.isFinite(receipt) && receipt > this.highestSendReceipt) {
        this.highestSendReceipt = receipt;
      }
      if (this.inFlight && this.highestSendReceipt >= this.inFlight.snd) {
        const confirmed = this.inFlight;
        this.inFlight = null;
        const rtt = Math.max(0, this.now() - confirmed.sentAt);
        this.opts.onLatency?.(rtt);
        this.scheduleFlush();
      }
      return;
    }
    if (line.startsWith("T#s#")) {
      const next = parseInt(line.substring(4), 10);
      if (!Number.isFinite(next)) return;
      const id = next + 1;
      if (id < this.msgid && id !== 1) return;
      this.msgid = id;
      return;
    }
    if (line.startsWith("T#b#")) {
      if (this.dropping) return;
      this.triggerSoftReconnect("server-reset");
      return;
    }
    if (line.startsWith("T#a#")) {
      if (this.dropping) {
        this.finishDrop();
        return;
      }
      // serverseitig geschlossene session: wie im web-client mit frischen zaehlern neu
      // verbinden (kein reconnect=y/ack).
      this.msgid = 0;
      this.sndid = 0;
      this.highestSendReceipt = -1;
      this.inFlight = null;
      this.queue = [];
      this.reconnectCount = 0;
      this.handleStreamLost(this.generation, "session-closed");
    }
  }

  private handleGreeting(): void {
    if (this.dropping) return;
    // wie im web-client: ab dem zweiten reconnect-stream werden die sequenzzaehler beim
    // empfang der begruessung zurueckgesetzt (der server hat fehlende nachrichten ueber ack nachgeliefert).
    if (this.reconnectCount > 1) {
      this.msgid = 0;
      this.sndid = 0;
      this.highestSendReceipt = -1;
      this.inFlight = null;
      this.reconnectCount = 0;
    }

    this.abortSendRequest();
    this.clearFlushTimer();
    this.hasGreeted = true;

    const loginPacket = this.opts.createLoginPacket();
    this.queue = [loginPacket];
    this.inFlight = null;
    this.scheduleFlush();
  }

  private triggerSoftReconnect(reason: string): void {
    if (this.closed || this.dropping) return;
    this.reconnectAttempt++;
    if (this.reconnectAttempt > this.timing.maxReconnectAttempts) {
      this.stopFatal("reconnect-exhausted");
      return;
    }
    this.generation++;
    this.abortStream();
    this.abortSendRequest();
    this.clearFlushTimer();
    const delay = this.timing.softReconnectDelayMs;
    this.opts.onState({
      name: "reconnecting",
      reason,
      attempt: this.reconnectAttempt,
      maxAttempts: this.timing.maxReconnectAttempts,
      retryInMs: delay,
    });
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closed && !this.dropping) this.openStream(true, reason);
    }, delay);
  }

  private handleStreamLost(generation: number, reason: string): void {
    if (this.closed || generation !== this.generation) return;
    if (this.dropping) {
      this.finishDrop();
      return;
    }
    this.generation++;
    this.abortStream();
    this.abortSendRequest();
    this.clearFlushTimer();

    this.reconnectAttempt++;
    if (this.reconnectAttempt > this.timing.maxReconnectAttempts) {
      this.stopFatal("reconnect-exhausted");
      return;
    }

    const delay = Math.min(
      this.timing.reconnectMaxDelayMs,
      this.timing.reconnectBaseDelayMs * 2 ** (this.reconnectAttempt - 1),
    );

    this.opts.onState({
      name: "reconnecting",
      reason,
      attempt: this.reconnectAttempt,
      maxAttempts: this.timing.maxReconnectAttempts,
      retryInMs: delay,
    });

    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closed && !this.dropping) this.openStream(false, reason);
    }, delay);
  }


  private scheduleFlush(delay: number = this.timing.sendBatchDelayMs): void {
    if (this.closed || this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, delay);
  }

  private clearFlushTimer(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private flush(): void {
    if (this.closed || !this.hasGreeted || this.activeGeneration === null) return;
    if (this.sending) return;

    if (this.inFlight) {
      if (this.highestSendReceipt >= this.inFlight.snd) {
        this.inFlight = null;
      } else {
        return;
      }
    }
    if (this.queue.length === 0) return;

    const packet = this.queue.join("\n") + "\n";
    this.queue = [];
    const snd = this.sndid;
    this.sndid++;
    this.inFlight = { packet, snd, sentAt: this.now(), resends: 0 };
    this.opts.onLatencyStart?.(this.inFlight.sentAt);
    this.postPacket(packet, snd);
  }

  private postPacket(packet: string, snd: number): void {
    const token = ++this.sendSeq;
    const controller = new AbortController();
    this.sendAbort = controller;
    this.sending = true;
    this.lastSendAt = this.now();

    const ack = this.msgid > 0 ? `&ack=${this.msgid - 1}` : "";
    const body = `sid=${encodeURIComponent(this.opts.session)}&msg=${urlstr(packet)}&snd=${snd}${ack}&ajax=1&ign=${this.now()}`;
    const url = `https://${this.opts.target.chatHost}${PATHS.send}`;
    const generation = this.generation;
    let settled = false;
    const clearSendTimer = (): void => {
      if (this.sendTimer !== null) {
        clearTimeout(this.sendTimer);
        this.sendTimer = null;
      }
    };
    const sendTimer = setTimeout(() => {
      if (this.sendTimer === sendTimer) this.sendTimer = null;
      if (settled || token !== this.sendSeq || this.closed) return;
      settled = true;
      controller.abort();
      this.sending = false;
      this.sendAbort = null;
      this.handleStreamLost(generation, "send-timeout");
    }, this.timing.connectTimeoutMs);
    this.sendTimer = sendTimer;

    void (async () => {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body,
          signal: controller.signal,
        });
      } catch {
        if (token !== this.sendSeq || settled || this.closed) return;
        settled = true;
        clearSendTimer();
        this.sending = false;
        this.sendAbort = null;
        this.handleStreamLost(generation, "send-network");
        return;
      }

      if (token !== this.sendSeq || settled || this.closed) return;

      if (response.status === 429 || response.status >= 500) {
        settled = true;
        clearSendTimer();
        this.sending = false;
        this.sendAbort = null;
        this.stopFatal(
          response.status === 429 ? "http-429" : `http-${response.status}`,
          response.status,
        );
        return;
      }
      if (!response.ok) {
        settled = true;
        clearSendTimer();
        this.sending = false;
        this.sendAbort = null;
        this.handleStreamLost(generation, `send-http-${response.status}`);
        return;
      }

      let text = "";
      try {
        text = await response.text();
      } catch {
      }
      if (token !== this.sendSeq || settled || this.closed) return;
      settled = true;
      clearSendTimer();
      this.sending = false;
      this.sendAbort = null;

      if (text.trim() === '<html class="failed"></html>') {
        this.handleStreamLost(generation, "send-failed");
        return;
      }
      this.scheduleFlush();
    })();
  }


  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(
      () => this.heartbeat(),
      this.timing.heartbeatIntervalMs,
    );
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private heartbeat(): void {
    if (this.closed || this.dropping || this.activeGeneration === null) return;
    const now = this.now();

    if (this.receivedInSession === 0) {
      if (now - this.lastConnectAt > this.timing.connectTimeoutMs) {
        this.handleStreamLost(this.activeGeneration, "connect-timeout");
      }
      return;
    }

    if (now - this.lastReceiveAt > this.timing.streamIdleTimeoutMs) {
      this.handleStreamLost(this.activeGeneration, "idle-timeout");
      return;
    }

    if (this.hasGreeted && this.inFlight && !this.sending) {
      if (this.highestSendReceipt >= this.inFlight.snd) {
        this.inFlight = null;
        this.scheduleFlush();
      } else if (now - this.inFlight.sentAt >= this.timing.sendConfirmTimeoutMs) {
        if (this.inFlight.resends >= this.timing.maxResends) {
          this.handleStreamLost(this.activeGeneration, "send-unconfirmed");
          return;
        }
        this.inFlight.resends++;
        this.inFlight.sentAt = now;
        this.opts.onLatencyStart?.(now);
        this.postPacket(this.inFlight.packet, this.inFlight.snd);
        return;
      }
    }

    if (
      this.hasGreeted &&
      this.sndid > 0 &&
      this.queue.length === 0 &&
      !this.sending &&
      this.inFlight === null &&
      now - this.lastSendAt > this.timing.keepaliveIdleMs
    ) {
      this.queue.push("Jp");
      this.scheduleFlush(0);
    }
  }

  private abortStream(): void {
    this.activeGeneration = null;
    this.hasGreeted = false;
    this.receivedInSession = 0;
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.streamAbort) {
      this.streamAbort.abort();
      this.streamAbort = null;
    }
  }

  private abortSendRequest(): void {
    this.sendSeq++;
    this.sending = false;
    if (this.sendTimer !== null) {
      clearTimeout(this.sendTimer);
      this.sendTimer = null;
    }
    if (this.sendAbort) {
      this.sendAbort.abort();
      this.sendAbort = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearDropTimer(): void {
    if (this.dropTimer !== null) {
      clearTimeout(this.dropTimer);
      this.dropTimer = null;
    }
  }

  private settleDrop(): void {
    const resolve = this.dropResolve;
    this.dropResolve = null;
    resolve?.();
  }

  private finishDrop(): void {
    if (this.closed) {
      this.settleDrop();
      return;
    }
    this.closed = true;
    this.generation++;
    this.cleanup();
    this.opts.onState({ name: "closed", reason: "client-closed", fatal: false });
    this.settleDrop();
  }

  private stopFatal(reason: string, httpStatus?: number): void {
    if (this.closed) return;
    if (this.dropping) {
      this.finishDrop();
      return;
    }
    this.closed = true;
    this.generation++;
    this.cleanup();
    this.opts.onState({
      name: "closed",
      reason,
      fatal: true,
      httpStatus,
    });
  }

  private cleanup(): void {
    this.abortStream();
    this.abortSendRequest();
    this.clearFlushTimer();
    this.clearReconnectTimer();
    this.clearDropTimer();
    this.stopHeartbeat();
  }
}
