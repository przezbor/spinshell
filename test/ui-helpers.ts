
import type { TestRendererSetup } from "@opentui/core/testing";
import type { ClipboardIO } from "../src/app/clipboard";
import {
  ChatClient,
  type ChatClientOptions,
} from "../src/spinchat/chat/client";
import { FakeTransport } from "./helpers";

export function compact(text: string): string {
  return text.replace(/\s+/g, "");
}

export function frameHas(frame: string, needle: string): boolean {
  return compact(frame).includes(compact(needle));
}

export function frameLines(frame: string): string[] {
  return frame.split("\n").map((line) => line.replace(/\s+$/g, ""));
}

export function findLine(frame: string, needle: string): string | undefined {
  return frameLines(frame).find((line) =>
    compact(line).includes(compact(needle)),
  );
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// esc liefert opentui erst nach dem escape-timeout als key-event.
export async function pressEscape(setup: TestRendererSetup): Promise<void> {
  setup.mockInput.pressEscape();
  await wait(80);
  await setup.flush();
}

export interface FakeClipboard extends ClipboardIO {
  text: string | null;
  readonly writes: string[];
  reads: number;
  disposed: boolean;
  readError: Error | null;
  writeResult: boolean;
}

export function createFakeClipboard(
  initialText: string | null = null,
): FakeClipboard {
  const fake: FakeClipboard = {
    text: initialText,
    writes: [],
    reads: 0,
    disposed: false,
    readError: null,
    writeResult: true,
    async readText() {
      fake.reads += 1;
      if (fake.disposed) return null;
      if (fake.readError) throw fake.readError;
      return fake.text;
    },
    async writeText(text: string) {
      fake.writes.push(text);
      if (fake.disposed || !fake.writeResult) return false;
      fake.text = text;
      return true;
    },
    dispose() {
      fake.disposed = true;
    },
  };
  return fake;
}

export interface FakeClientFactory {
  createClient(options: ChatClientOptions): ChatClient;
  clients: ChatClient[];
  transports: FakeTransport[];
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function createSafeApiFetch(): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const path = new URL(url).pathname;
    if (path === "/logout") {
      return new Response(null, { status: 302 });
    }
    if (path === "/api/friends") return jsonResponse([]);
    if (path === "/api/msginfo") {
      return jsonResponse({
        totalmails: 0,
        unreadmails: 0,
        totalgbentries: "0",
        unreadgbentries: "0",
        unreadimagecomments: 0,
        unreadblogcomments: "0",
        totalgifts: 0,
        pendinggifts: 0,
      });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

export function createFakeClientFactory(): FakeClientFactory {
  const clients: ChatClient[] = [];
  const transports: FakeTransport[] = [];
  const safeFetch = createSafeApiFetch();
  return {
    clients,
    transports,
    createClient(options: ChatClientOptions): ChatClient {
      const client = new ChatClient({
        ...options,
        fetchImpl: options.fetchImpl ?? safeFetch,
        transportFactory: (transportOptions) => {
          const transport = new FakeTransport(transportOptions);
          transports.push(transport);
          return transport;
        },
      });
      clients.push(client);
      return client;
    },
  };
}
