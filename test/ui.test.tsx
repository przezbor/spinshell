import { reveal } from "../src/spinchat/obfuscation";

import { afterEach, describe, expect, test } from "bun:test";
import { testRender } from "@opentui/solid";
import { RGBA } from "@opentui/core";
import type { CapturedFrame, Renderable } from "@opentui/core";
import { App } from "../src/app/App";
import type { BrowserOpener } from "../src/app/browser";
import type {
  EmbedArtworkLoader,
  EmbedPreviewLoader,
} from "../src/app/embedPreviews";
import { createMemorySettingsStore } from "../src/app/persistence";
import type { ExistingSessionSummary } from "../src/app/types";
import type {
  MemorySettingsStore,
  SettingsStore,
} from "../src/app/persistence";
import { en, setLocale, type LocaleCode } from "../src/i18n";
import type {
  ChatClient,
  ChatClientContract,
  ChatClientOptions,
} from "../src/spinchat/chat/client";
import {
  closeDialogCommand,
  dialogSayCommand,
  leaveRoomCommand,
  roomSayCommand,
} from "../src/spinchat/chat/protocol";
import {
  SessionError,
  type LoginOptions,
  type SpinSession,
} from "../src/spinchat/session";
import type { TargetId } from "../src/spinchat/targets";
import type { TerminalBackgroundController } from "../src/terminal/background";
import {
  colorPalette,
  opencodeDark,
  type ThemePreference,
} from "../src/theme";
import type { EmbedLink, EmbedPreview } from "../src/spinchat/embeds";
import type {
  SpotifyNowPlaying,
  SpotifyNowPlayingService,
} from "../src/spotify/nowPlaying";
import type { AvailableUpdate, UpdateService } from "../src/update";
import type { UserInfo, UserInfoLoader } from "../src/spinchat/userinfo";
import type {
  Channel,
  ChannelsLoader,
  ChannelsOptions,
} from "../src/spinchat/channels";
import { createHarness, TEST_SESSION } from "./helpers";
import {
  compact,
  createFakeClientFactory,
  createFakeClipboard,
  frameHas,
  pressEscape,
  wait,
} from "./ui-helpers";
import packageJson from "../package.json";

afterEach(() => {
  setLocale("en");
});

type Setup = Awaited<ReturnType<typeof testRender>>;

const pendingUserInfoLoader: UserInfoLoader = () =>
  new Promise<UserInfo>(() => {});
const pendingChannelsLoader: ChannelsLoader = () =>
  new Promise<Channel[]>(() => {});
const pendingEmbedPreviewLoader: EmbedPreviewLoader = () => new Promise(() => {});
const pendingEmbedArtworkLoader: EmbedArtworkLoader = () =>
  new Promise<Uint8Array>(() => {});
const pendingNowPlayingService: SpotifyNowPlayingService = {
  current: () => new Promise<SpotifyNowPlaying | null>(() => {}),
  login: () => new Promise<void>(() => {}),
  logout: () => new Promise<void>(() => {}),
};

function boxHas(frame: string, needle: string): boolean {
  return compact(frame.replace(/[│─╭╮╰╯]/g, "")).includes(compact(needle));
}

interface Point {
  x: number;
  y: number;
}

function locateSpan(
  frame: CapturedFrame,
  needle: string,
  minX = 0,
): Point {
  for (let y = 0; y < frame.lines.length; y++) {
    let x = 0;
    for (const span of frame.lines[y]!.spans) {
      const index = span.text.indexOf(needle);
      if (index >= 0) {
        const prefix = Array.from(span.text.slice(0, index)).reduce(
          (width, char) => width + Bun.stringWidth(char),
          0,
        );
        if (x + prefix >= minX) return { x: x + prefix, y };
      }
      x += span.width > 0 ? span.width : Array.from(span.text).length;
    }
  }
  throw new Error(`Text nicht im Frame gefunden: ${needle}`);
}

function locateExactSpan(frame: CapturedFrame, text: string): Point {
  for (let y = 0; y < frame.lines.length; y++) {
    let x = 0;
    for (const span of frame.lines[y]!.spans) {
      if (span.text.trim() === text) return { x, y };
      x += span.width > 0 ? span.width : Array.from(span.text).length;
    }
  }
  throw new Error(`Exakter Text nicht im Frame gefunden: ${text}`);
}

function locateCloseOnRow(frame: CapturedFrame, label: string): Point {
  const anchor = locateSpan(frame, label, 110);
  const line = frame.lines[anchor.y];
  if (!line) throw new Error(`Zeile nicht gefunden: ${label}`);
  let x = 0;
  for (const span of line.spans) {
    const index = span.text.indexOf("×");
    if (index >= 0) {
      const prefix = Array.from(span.text.slice(0, index)).reduce(
        (width, char) => width + Bun.stringWidth(char),
        0,
      );
      return { x: x + prefix, y: anchor.y };
    }
    x += span.width > 0 ? span.width : Array.from(span.text).length;
  }
  throw new Error(`Schliessen-Icon nicht in Zeile gefunden: ${label}`);
}

function hasExactSpan(frame: CapturedFrame, text: string): boolean {
  return frame.lines.some((line) =>
    line.spans.some((span) => span.text.trim() === text),
  );
}

function exactSpanForegrounds(
  frame: CapturedFrame,
  needle: string,
): RGBA[] {
  const result: RGBA[] = [];
  for (const line of frame.lines) {
    for (const span of line.spans) {
      if (span.text.trim() === needle) result.push(span.fg);
    }
  }
  if (result.length === 0) {
    throw new Error(`Text nicht im Frame gefunden: ${needle}`);
  }
  return result;
}

function findRenderablesById(root: Renderable, id: string): Renderable[] {
  const hits: Renderable[] = [];
  if (root.id === id) hits.push(root);
  for (const child of root.getChildren()) {
    hits.push(...findRenderablesById(child, id));
  }
  return hits;
}

async function waitUntil(
  setup: Setup,
  predicate: () => boolean,
  message: string,
): Promise<void> {
  const deadline = Date.now() + 2000;
  for (;;) {
    await wait(10);
    await setup.flush();
    if (predicate()) return;
    if (Date.now() > deadline) throw new Error(message);
  }
}


const FOOTER_CREDIT = en["app.footer"].replace(
  "{version}",
  packageJson.version,
);

interface RenderHomeOptions {
  locale?: LocaleCode | null;
  theme?: ThemePreference | null;
  initialTarget?: TargetId;
  initialUser?: string;
  initialSessions?: ExistingSessionSummary[];
  settingsStore?: SettingsStore | null;
  loginFn?: (options: LoginOptions) => Promise<SpinSession>;
  updateService?: UpdateService | null;
}

async function renderHome(options: RenderHomeOptions = {}) {
  const calls: LoginOptions[] = [];
  const factory = createFakeClientFactory();
  let exits = 0;
  const initialTheme =
    options.theme === undefined ? "dark" : (options.theme ?? undefined);
  const initialLocale =
    options.locale === undefined ? "en" : (options.locale ?? undefined);

  const setup = await testRender(
    () => (
      <App
        initialLocale={initialLocale}
        initialThemePreference={initialTheme}
        initialTarget={options.initialTarget}
        initialUser={options.initialUser}
        initialSessions={options.initialSessions}
        settingsStore={
          options.settingsStore === undefined ? null : options.settingsStore
        }
        updateService={
          options.updateService === undefined ? null : options.updateService
        }
        loginFn={async (loginOptions) => {
          calls.push(loginOptions);
          if (options.loginFn) return options.loginFn(loginOptions);
          return TEST_SESSION;
        }}
        createClient={factory.createClient}
        onExit={() => {
          exits += 1;
        }}
      />
    ),
    { width: 80, height: 24, exitOnCtrlC: false },
  );
  await setup.flush();

  const submit = async (text: string) => {
    await setup.mockInput.typeText(text);
    await setup.flush();
    setup.mockInput.pressEnter();
    await wait(0);
    await setup.flush();
  };

  const settle = async () => {
    await wait(0);
    await setup.flush();
  };

  return {
    setup,
    calls,
    factory,
    submit,
    settle,
    get exitCount() {
      return exits;
    },
    frame: () => setup.captureCharFrame(),
    spans: () => setup.captureSpans(),
  };
}

describe(reveal("d1BSWmxcTVpaUQ=="), () => {
  test(reveal("U1BUXlNaH31aWVpXU1ofSlFbH3pWUVheXVpRH1JaU1taUR93VlFIWlZMWh9eSlkfW1pSH2xLXk1LEmxcTVpaUQ=="), async () => {
    const h = await renderHome();
    try {
      await h.submit("hello");
      expect(frameHas(h.frame(), en["home.notSignedIn"])).toBe(true);
      expect(h.calls).toHaveLength(0);

      await h.submit("/nope");
      expect(
        frameHas(h.frame(), "Unknown command: /nope. Type /help for a list."),
      ).toBe(true);

      await h.submit("/help");
      expect(frameHas(h.frame(), en["home.help"])).toBe(true);
      expect(h.factory.clients).toHaveLength(0);

      await h.submit("/update");
      expect(frameHas(h.frame(), en["home.update.notSupported"])).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("VFNWXFRdXk1aH3dWUUhaVkxaH/yJWVlRWlEfEF5KS1cfSlFbH0xLXk1LWlEfEFNQWFZR"), async () => {
    const h = await renderHome();
    try {
      let hit = locateExactSpan(h.spans(), "/auth");
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), "Nickname")).toBe(true);
      await pressEscape(h.setup);

      hit = locateExactSpan(h.spans(), "/login");
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), en["home.credentialsRequired"])).toBe(true);
      expect(h.calls).toHaveLength(0);

      hit = locateExactSpan(h.spans(), "/auth");
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      await fillCredentials(h.setup, "Tester", "geheim");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();

      hit = locateExactSpan(h.spans(), "/login");
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await waitUntil(
        h.setup,
        () => h.calls.length === 1,
        "Anmeldung wurde nicht gestartet",
      );
      expect(h.calls[0]!.user).toBe("Tester");
      expect(h.calls[0]!.password).toBe("geheim");
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("Wk1UWlFRSx9qT1teS1pMH11aVlIfbEteTUsTH0VaVlhLH0xWWh9KUUtaTR9bWk0fb01QUk9LEn1QRx9KUVsfVlFMS15TU1ZaTUsfT1pNH2pPW15LWhJ7Vl5TUFg="), async () => {
    const update: AvailableUpdate = {
      version: "0.1.0",
      asset: {
        url: "https://example.com/spinshell.exe",
        sha256: "a".repeat(64),
        size: 4096,
      },
    };
    const checks: number[] = [];
    const installs: AvailableUpdate[] = [];
    let cleanups = 0;
    let releaseInstall: (() => void) | undefined;
    const installGate = new Promise<void>((resolve) => {
      releaseInstall = resolve;
    });
    const service: UpdateService = {
      check: async () => {
        checks.push(1);
        return update;
      },
      install: async (candidate) => {
        installs.push(candidate);
        await installGate;
      },
      cleanup: () => {
        cleanups += 1;
      },
    };
    const h = await renderHome({ updateService: service });
    try {
      await waitUntil(
        h.setup,
        () =>
          frameHas(
            h.frame(),
            "Update 0.1.0 available · run /update to install",
          ),
        "Update-Hinweis wurde nicht gerendert",
      );
      expect(cleanups).toBe(1);
      expect(checks).toHaveLength(1);
      const lines = h.frame().split("\n");
      const noticeLine = lines.findIndex((line) =>
        line.includes("Update 0.1.0 available · run /update to install"),
      );
      const noticeCount = lines.filter((line) =>
        line.includes("Update 0.1.0 available · run /update to install"),
      ).length;
      const promptLine = lines.findIndex((line) =>
        line.includes("Type a command…"),
      );
      expect(noticeCount).toBe(1);
      expect(noticeLine).toBeGreaterThan(promptLine);

      await h.submit("/update");
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Update available"),
        "Update-Dialog wurde nicht geöffnet",
      );
      let frame = h.frame();
      expect(frameHas(frame, `v${packageJson.version} → v0.1.0`)).toBe(true);
      expect(frameHas(frame, "Skip")).toBe(true);
      expect(frameHas(frame, "Restart")).toBe(false);
      expect(
        frameHas(frame, "Update 0.1.0 available · run /update to install"),
      ).toBe(false);
      expect(checks).toHaveLength(1);

      const updateHit = locateExactSpan(h.spans(), "Update");
      await h.setup.mockMouse.click(updateHit.x, updateHit.y, 0);
      await h.settle();
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Installing spinshell 0.1.0…"),
        "Installationsstatus wurde nicht gerendert",
      );
      frame = h.frame();
      expect(frameHas(frame, "Updating spinshell")).toBe(true);
      expect(frameHas(frame, "Skip")).toBe(false);
      expect(frameHas(frame, "Restart")).toBe(false);
      const labels = h
        .spans()
        .lines.flatMap((line) => line.spans.map((span) => span.text.trim()));
      expect(labels).not.toContain("Update");
      expect(installs).toEqual([update]);

      releaseInstall?.();
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Update 0.1.0 installed"),
        "Erfolgsmeldung wurde nicht gerendert",
      );
      frame = h.frame();
      expect(
        boxHas(
          frame,
          "Restart closes spinshell; start it again to use the new version.",
        ),
      ).toBe(true);
      expect(frameHas(frame, "Skip")).toBe(true);
      const restartHit = locateExactSpan(h.spans(), "Restart");
      await h.setup.mockMouse.click(restartHit.x, restartHit.y, 0);
      await h.settle();
      expect(h.exitCount).toBe(1);
    } finally {
      await h.setup.dispose();
    }
  });

});


interface RenderAppOptions {
  initialUser?: string;
  initialTarget?: TargetId;
  loginFn?: (options: LoginOptions) => Promise<SpinSession>;
  settingsStore?: SettingsStore | null;
}

async function renderApp(options: RenderAppOptions = {}) {
  const calls: LoginOptions[] = [];
  const clientOptions: ChatClientOptions[] = [];
  const factory = createFakeClientFactory();

  const setup = await testRender(
    () => (
      <App
        initialLocale="en"
        initialUser={options.initialUser}
        initialTarget={options.initialTarget}
        settingsStore={
          options.settingsStore === undefined ? null : options.settingsStore
        }
        updateService={null}
        loginFn={async (loginOptions) => {
          calls.push(loginOptions);
          if (options.loginFn) return options.loginFn(loginOptions);
          return TEST_SESSION;
        }}
        createClient={(clientOptionValues) => {
          clientOptions.push(clientOptionValues);
          return factory.createClient(clientOptionValues);
        }}
        onExit={() => {}}
      />
    ),
    { width: 80, height: 24, exitOnCtrlC: false },
  );
  await setup.flush();

  const submit = async (text: string) => {
    await setup.mockInput.typeText(text);
    await setup.flush();
    setup.mockInput.pressEnter();
    await wait(0);
    await setup.flush();
  };

  return {
    setup,
    calls,
    clientOptions,
    factory,
    submit,
    openCredentials: () => submit("/auth"),
    login: () => submit("/login"),
    frame: () => setup.captureCharFrame(),
    spans: () => setup.captureSpans(),
  };
}

async function fillCredentials(
  setup: Setup,
  user: string,
  password: string,
): Promise<void> {
  await setup.mockInput.typeText(user);
  setup.mockInput.pressTab();
  await setup.flush();
  await setup.mockInput.typeText(password);
  await setup.flush();
}

describe(reveal("ZUpYXlFYTFteS1pREntWXlNQWA=="), () => {
  test(reveal("bE9aVlxXWk1RH0tNVlJSSx9bWlEfcVZcVBMfUl5MVFZaTUsfW15MH29eTExIUE1LH0pRWx9SWlNbWksfUVZcV0sfXlE="), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "  Tester  ", "super-secret-pw");
      expect(frameHas(h.frame(), "•".repeat(15))).toBe(true);
      expect(h.frame()).not.toContain("super-secret-pw");

      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      expect(frameHas(h.frame(), "▸ Save")).toBe(false);
      expect(frameHas(h.frame(), "Credentials saved.")).toBe(true);
      expect(h.calls).toHaveLength(0);

      await h.openCredentials();
      expect(frameHas(h.frame(), "Tester")).toBe(true);
      expect(frameHas(h.frame(), "•".repeat(15))).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("UFdRWh98V1pcVF1QRx9dU1pWXVpRH2VKWF5RWExbXktaUR9RSk0fVlIffk1dWlZLTExPWlZcV1pN"), async () => {
    const store = createMemorySettingsStore();
    const h = await renderApp({ settingsStore: store });
    try {
      await h.openCredentials();
      expect(frameHas(h.frame(), "[ ] Remember credentials")).toBe(true);
      await fillCredentials(h.setup, "Tester", "geheim");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      expect(frameHas(h.frame(), "Credentials saved.")).toBe(true);
      expect(store.get().credentials).toBeUndefined();
    } finally {
      await h.setup.dispose();
    }

    const restarted = await renderApp({ settingsStore: store });
    try {
      await restarted.openCredentials();
      expect(frameHas(restarted.frame(), "Your nickname")).toBe(true);
      expect(frameHas(restarted.frame(), "[ ] Remember credentials")).toBe(true);
    } finally {
      await restarted.setup.dispose();
    }
  });

  test(reveal("UlZLH3xXWlxUXVBHH0haTVtaUR9lSlheUVhMW15LWlEf/INdWk0fWlZRWlEfcVpKTEteTUsfWFpTXltaUQ=="), async () => {
    const store = createMemorySettingsStore();
    const first = await renderApp({ settingsStore: store });
    try {
      await first.openCredentials();
      await fillCredentials(first.setup, "Tester", "super-secret-pw");
      first.setup.mockInput.pressTab();
      first.setup.mockInput.pressTab();
      await first.setup.flush();
      first.setup.mockInput.pressKey(" ");
      await first.setup.flush();
      expect(frameHas(first.frame(), "[x] Remember credentials")).toBe(true);
      expect(frameHas(first.frame(), "Saved locally, encrypted.")).toBe(true);

      first.setup.mockInput.pressEnter();
      await wait(0);
      await first.setup.flush();
      expect(frameHas(first.frame(), "Credentials saved locally.")).toBe(true);
      expect(store.get().credentials).toEqual({
        user: "Tester",
        password: "super-secret-pw",
        target: "spin-general",
      });
    } finally {
      await first.setup.dispose();
    }

    const second = await renderApp({ settingsStore: store });
    try {
      await second.openCredentials();
      expect(frameHas(second.frame(), "Tester")).toBe(true);
      expect(frameHas(second.frame(), "[x] Remember credentials")).toBe(true);

      await pressEscape(second.setup);
      await second.login();
      const chatFrame = await second.setup.waitForFrame((candidate) =>
        candidate.includes("Hello Tester"),
      );
      expect(chatFrame).toContain("spinshell");
      expect(second.calls).toHaveLength(1);
      expect(second.calls[0]!.user).toBe("Tester");
      expect(second.calls[0]!.password).toBe("super-secret-pw");
      expect(second.calls[0]!.target.id).toBe("spin-general");
    } finally {
      await second.setup.dispose();
    }
  });
});

describe(reveal("b01QUk9LEnNQWFZR"), () => {
  test(reveal("Wk1ZUFNYTVpWXFdaTR9zUFhWUR/8iVlZUVpLH1taUR98V15LH0pRWx9RSktFSx9bVlofZUpYXlFYTFteS1pR"), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "  Tester  ", "super-secret-pw");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      expect(h.calls).toHaveLength(0);

      await h.login();
      const chatFrame = await h.setup.waitForFrame((candidate) =>
        candidate.includes("Hello Tester"),
      );
      expect(h.calls).toHaveLength(1);
      expect(h.calls[0]!.user).toBe("Tester");
      expect(h.calls[0]!.password).toBe("super-secret-pw");
      expect(h.calls[0]!.target.id).toBe("spin-general");
      expect(chatFrame).toContain("spinshell");
      expect(chatFrame).toContain("Hello Tester");
      expect(chatFrame).not.toContain(reveal("d1pTU1Afa1pMS1pNH/2IH0xPVlERW1o="));
      expect(chatFrame).not.toContain("super-secret-pw");
      expect(h.factory.clients).toHaveLength(1);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("Xl1YWlNaV1FLWk0fc1BYVlEfRVpWWEsfW1ZaH3laV1NaTVJaU1tKUVgfSlFbH1pNU15KXUsfWlZRWlEfWk1RWkpLWlEfaVpNTEpcVw=="), async () => {
    let attempt = 0;
    const h = await renderApp({
      loginFn: async () => {
        attempt += 1;
        if (attempt === 1) throw new SessionError("rejected");
        return TEST_SESSION;
      },
    });
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "Tester", "falsch");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();

      await h.login();
      const errorFrame = await h.setup.waitForFrame((candidate) =>
        compact(candidate).includes(
          compact("Login was rejected. Check nickname, password, and network."),
        ),
      );
      expect(frameHas(errorFrame, FOOTER_CREDIT)).toBe(true);
      expect(h.calls).toHaveLength(1);
      expect(h.factory.clients).toHaveLength(0);

      await h.login();
      const chatFrame = await h.setup.waitForFrame((candidate) =>
        candidate.includes("Hello Tester"),
      );
      expect(chatFrame).toContain("spinshell");
      expect(h.calls).toHaveLength(2);
      expect(h.factory.clients).toHaveLength(1);
    } finally {
      await h.setup.dispose();
    }
  });

});

describe(reveal("aVpNXVZRW0pRWExZWldTWk0="), () => {
  test(reveal("RVpWWEsfGGxaTExWUFEfTVpPU15cWlsYH0pRWx9JWk1dVlFbWksfT1pNH3RTVlxUH1JWSx9RWkpaTR9sWkxMVlBRH1FaSg=="), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "Tester", "pw");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      await h.login();
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Hello Tester"),
        "Chat wurde nicht geöffnet",
      );
      expect(h.factory.clients).toHaveLength(1);
      expect(h.factory.transports).toHaveLength(1);

      const firstTransport = h.factory.transports[0]!;
      firstTransport.connect();
      await wait(0);
      await h.setup.flush();
      firstTransport.disconnect(reveal("fA=="));
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), en["connection.error.secondWindowTitle"]),
        "Session-replaced-Overlay fehlt",
      );
      const replacedFrame = h.frame();
      expect(
        boxHas(
          replacedFrame,
          "This session was replaced by a newer window. Reconnect to",
        ),
      ).toBe(true);
      expect(boxHas(replacedFrame, "start a new session.")).toBe(true);
      expect(frameHas(replacedFrame, en["connection.error.returnToStart"])).toBe(
        true,
      );
      expect(frameHas(replacedFrame, en["connection.error.reconnect"])).toBe(
        true,
      );
      expect(frameHas(replacedFrame, en["connection.error.hint"])).toBe(true);
      expect(
        hasExactSpan(h.spans(), en["connection.error.secondWindowTitle"]),
      ).toBe(true);
      expect(hasExactSpan(h.spans(), en["connection.status.error"])).toBe(false);

      const reconnectHit = locateExactSpan(
        h.spans(),
        en["connection.error.reconnect"],
      );
      await h.setup.mockMouse.click(reconnectHit.x, reconnectHit.y, 0);
      await waitUntil(
        h.setup,
        () =>
          h.factory.clients.length === 2 &&
          !frameHas(h.frame(), en["connection.error.secondWindowTitle"]),
        "Reconnect hat keinen neuen Client geöffnet",
      );
      expect(frameHas(h.frame(), "Hello Tester")).toBe(true);
      expect(h.calls).toHaveLength(2);
      expect(h.calls[1]!.user).toBe("Tester");
      expect(h.calls[1]!.password).toBe("pw");
      expect(h.clientOptions[0]?.replaceSession).toBeUndefined();
      expect(h.clientOptions[1]?.replaceSession).toBe(true);
      expect(h.factory.transports).toHaveLength(2);
      expect(firstTransport.closed).toBe(true);
      expect(firstTransport.sent).not.toContain(reveal("Wg=="));
      expect(h.factory.clients[0]!.getState().connection).toEqual({
        status: "disconnected",
        reason: "client-closed",
      });

      const secondTransport = h.factory.transports[1]!;
      secondTransport.connect();
      await wait(0);
      await h.setup.flush();
      secondTransport.disconnect(reveal("ZQ=="));
      await waitUntil(
        h.setup,
        () => hasExactSpan(h.spans(), en["connection.status.error"]),
        "Allgemeiner Verbindungsfehler fehlt",
      );
      expect(
        hasExactSpan(h.spans(), en["connection.error.secondWindowTitle"]),
      ).toBe(false);
      expect(frameHas(h.frame(), en["connection.error.returnToStart"])).toBe(
        true,
      );

      const returnHit = locateExactSpan(
        h.spans(),
        en["connection.error.returnToStart"],
      );
      await h.setup.mockMouse.click(returnHit.x, returnHit.y, 0);
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Type a command"),
        "Rückkehr zum Start-Screen fehlt",
      );
      expect(h.factory.transports[1]!.closed).toBe(true);
      expect(h.calls).toHaveLength(2);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("TVpcUFFRWlxLH1BXUVofT15MTEhQTUsfUUpLRUsfXFNWWlFLH01aXFBRUVpcSx9KUVsfUlpTW1pLH1laV1NaUVtaH0VKWF5RWExbXktaUQ=="), async () => {
    const loginCalls: LoginOptions[] = [];
    let reconnectCalls = 0;
    const h = await renderChat({
      loginFn: async (options) => {
        loginCalls.push(options);
        throw new Error("login not expected");
      },
      decorateClient: (client) =>
        new Proxy(client, {
          get(target, property) {
            if (property === "reconnect") {
              return async () => {
                reconnectCalls += 1;
                throw new Error("credentials-required");
              };
            }
            const value = Reflect.get(target, property, target);
            return typeof value === "function" ? value.bind(target) : value;
          },
        }) as ChatClientContract,
    });
    try {
      h.transport.disconnect(reveal("fA=="));
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), en["connection.error.secondWindowTitle"]),
        "Session-replaced-Overlay fehlt",
      );
      const reconnectHit = locateExactSpan(
        h.spans(),
        en["connection.error.reconnect"],
      );
      await h.setup.mockMouse.click(reconnectHit.x, reconnectHit.y, 0);
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), en["home.credentialsRequired"]),
        "Hinweis auf fehlende Zugangsdaten fehlt",
      );
      expect(reconnectCalls).toBe(1);
      expect(loginCalls).toHaveLength(0);
    } finally {
      await h.setup.dispose();
    }
  });
});


interface RenderChatOptions {
  width?: number;
  height?: number;
  locale?: LocaleCode;
  user?: string;
  room?: string | null;
  rights?: number;
  settingsStore?: MemorySettingsStore;
  updateService?: UpdateService | null;
  terminalBackground?: TerminalBackgroundController;
  nowPlayingService?: SpotifyNowPlayingService;
  channelsLoader?: ChannelsLoader;
  onDetach?: () => void;
  onShutdownBackend?: () => void | Promise<void>;
  loginFn?: (options: LoginOptions) => Promise<SpinSession>;
  decorateClient?: (client: ChatClient) => ChatClientContract;
}

async function renderChat(options: RenderChatOptions = {}) {
  const logoutUrls: string[] = [];
  let logoutStatus = 302;
  const fetchImpl = (async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (new URL(url).pathname === reveal("EFNQWFBKSw==")) {
      logoutUrls.push(url);
      return new Response(null, { status: logoutStatus });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  const harness = createHarness({
    fetchImpl,
    ...(options.user ? { session: { username: options.user } } : {}),
  });
  const room = options.room === undefined ? "lobby" : options.room;
  if (room !== null) {
    harness.client.joinRoom(room);
    harness.transport.joinAsSelf(room, options.rights ?? 17);
  }
  harness.transport.clearSent();

  const openedUrls: string[] = [];
  const openBrowser: BrowserOpener = (url: string) => {
    openedUrls.push(url);
  };

  const settingsStore = options.settingsStore ?? createMemorySettingsStore();
  let exits = 0;
  const chatClient = options.decorateClient
    ? options.decorateClient(harness.client)
    : harness.client;
  const setup = await testRender(
    () => (
      <App
        client={chatClient}
        initialLocale={options.locale}
        settingsStore={settingsStore}
        loginFn={options.loginFn}
        updateService={
          options.updateService === undefined ? null : options.updateService
        }
        terminalBackground={options.terminalBackground}
        userInfoLoader={pendingUserInfoLoader}
        channelsLoader={options.channelsLoader ?? pendingChannelsLoader}
        embedPreviewLoader={pendingEmbedPreviewLoader}
        embedArtworkLoader={pendingEmbedArtworkLoader}
        clipboard={createFakeClipboard()}
        openBrowser={openBrowser}
        nowPlayingService={
          options.nowPlayingService ?? pendingNowPlayingService
        }
        onDetach={options.onDetach}
        onShutdownBackend={options.onShutdownBackend}
        onExit={() => {
          exits += 1;
        }}
      />
    ),
    {
      width: options.width ?? 100,
      height: options.height ?? 30,
      exitOnCtrlC: false,
    },
  );

  const settle = async () => {
    await wait(0);
    await setup.flush();
  };

  const submit = async (text: string) => {
    await setup.mockInput.typeText(text);
    await setup.flush();
    setup.mockInput.pressEnter();
    await settle();
  };

  await settle();

  return {
    setup,
    client: harness.client,
    transport: harness.transport,
    openedUrls,
    logoutUrls,
    settingsStore,
    settle,
    submit,
    setLogoutStatus(status: number) {
      logoutStatus = status;
    },
    get exitCount() {
      return exits;
    },
    frame: () => setup.captureCharFrame(),
    spans: () => setup.captureSpans(),
  };
}

type ChatHarness = Awaited<ReturnType<typeof renderChat>>;

async function clickSidebarNick(h: ChatHarness, nick: string): Promise<void> {
  const hit = locateSpan(h.spans(), nick, 110);
  await h.setup.mockMouse.click(hit.x, hit.y, 0);
  await h.settle();
}

async function clickExactText(h: ChatHarness, text: string): Promise<void> {
  const hit = locateExactSpan(h.spans(), text);
  await h.setup.mockMouse.click(hit.x, hit.y, 0);
  await h.settle();
}

describe(reveal("fFBST1BMWk0fGR9sU15MVxJpUE1MXFdT/JtYWg=="), () => {
  test(reveal("elFLWk0fTFpRW1pLH1pWUVofbV5KUlFeXFdNVlxXSxMfRVpWWEsfW15MH3pcV1AfSlFbH1ZYUVBNVlpNSx9TWlpNWh96VlFYXl1aUQ=="), async () => {
    const h = await renderChat();
    try {
      await h.submit("hello world");
      expect(h.transport.sent).toEqual([reveal("WFNQXV1GHF4cV1pTU1AfSFBNU1s=")]);
      expect(frameHas(h.frame(), "hello world")).toBe(false);

      h.transport.say("lobby", "Tester", "hello world");
      await h.settle();
      expect(frameHas(h.frame(), "<Tester> │ hello world")).toBe(true);

      h.transport.say("lobby", "Alice", "hi there");
      await h.settle();
      expect(frameHas(h.frame(), "<Alice> │ hi there")).toBe(true);

      await h.submit("   ");
      expect(h.transport.sent).toEqual([reveal("WFNQXV1GHF4cV1pTU1AfSFBNU1s=")]);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("GBAYEnpWUVheXVofWVZTS1pNSx98V15LEn1aWVpXU1ofSlFbH2teXR9JWk1JUFNTTEv8m1FbVlhL"), async () => {
    const h = await renderChat({ room: null });
    try {
      await h.setup.mockInput.typeText("/");
      await h.settle();
      let frame = h.frame();
      expect(frameHas(frame, "› /me <text> — Send an emote")).toBe(true);
      expect(frameHas(frame, "/join <room> — Join a room")).toBe(true);
      expect(frameHas(frame, "/auth")).toBe(false);

      await h.setup.mockInput.typeText("jo");
      await h.settle();
      frame = h.frame();
      expect(frameHas(frame, "› /join <room> — Join a room")).toBe(true);
      expect(frameHas(frame, "/me <text>")).toBe(false);

      h.setup.mockInput.pressTab();
      await h.settle();
      expect(frameHas(h.frame(), "Join a room")).toBe(false);
      expect(h.transport.sent).toEqual([]);

      await h.setup.mockInput.typeText("lobby");
      await h.setup.flush();
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(h.transport.sent).toEqual([reveal("XFNQXV1G")]);
      expect(frameHas(h.frame(), "Joining room lobby…")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("a15dH0laTUlQU1NMS/ybUVtWWEsfcVZcVEwEH3xLTVMUa15dH0haXFdMWlNLH0VIVkxcV1pRH3RQUUxQU1oTH21eSlIfSlFbH3tWXlNQWA=="), async () => {
    const h = await renderChat();
    try {
      h.transport.roomUsers("lobby", [
        { nick: "Tester", rights: 17, status: reveal("UgVZ") },
        { nick: "Alice", rights: 3, status: reveal("UgVZ") },
      ]);
      h.client.openDialog("Alice");
      h.client.selectRoom("lobby");
      await h.settle();
      expect(h.client.getState().activeView).toEqual({
        kind: "room",
        id: "lobby",
      });

      await h.setup.mockInput.typeText("ali");
      await h.setup.flush();
      h.setup.mockInput.pressTab();
      await h.settle();
      expect(frameHas(h.frame(), "Alice:")).toBe(true);
      expect(h.client.getState().activeView).toEqual({
        kind: "room",
        id: "lobby",
      });

      await pressEscape(h.setup);
      h.setup.mockInput.pressTab();
      await h.settle();
      expect(h.client.getState().activeView).toEqual({
        kind: "room",
        id: "lobby",
      });

      h.setup.mockInput.pressKey("\x1b[9;5u");
      await h.settle();
      expect(h.client.getState().activeView).toEqual({
        kind: "dialog",
        id: "alice",
      });
      expect(frameHas(h.frame(), "Tester@spin.de:~/dialogs/alice$")).toBe(true);

      h.setup.mockInput.pressKey("\x1b[9;5u");
      await h.settle();
      expect(h.client.getState().activeView).toBeNull();
      expect(frameHas(h.frame(), "Tester@spin.de:~$")).toBe(true);

      h.setup.mockInput.pressKey("\x1b[9;5u");
      await h.settle();
      expect(h.client.getState().activeView).toEqual({
        kind: "room",
        id: "lobby",
      });

      h.setup.mockInput.pressKey("\x1b[9;6u");
      await h.settle();
      expect(h.client.getState().activeView).toBeNull();

      h.setup.mockInput.pressKey("\x1b[9;3u");
      await h.settle();
      expect(h.client.getState().activeView).toEqual({
        kind: "room",
        id: "lobby",
      });
      expect(frameHas(h.frame(), "Tester@spin.de:~/rooms/lobby#")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("d1peW1pNEm9NUFJPSwUfbV5KUh9RSktFSx97UFNTXk0fUFdRWh9yUFtaTV5LVlBRTE1aXFdLWg=="), async () => {
    const h = await renderChat({ rights: 1 });
    try {
      expect(frameHas(h.frame(), "Tester@spin.de:~/rooms/lobby$")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EFFPH0xcV01aVl1LH0laTVn8g1hdXk1aH2tNXlxUEnZRWVBMH1ZRH1taUR9eVEtWSVpRH21eSlIfUFtaTR97Vl5TUFg="), async () => {
    let track: SpotifyNowPlaying | null = {
      title: "Song",
      artist: "Artist",
      paused: false,
    };
    const nowPlayingService: SpotifyNowPlayingService = {
      current: async () => track,
      login: async () => {},
      logout: async () => {},
    };
    const h = await renderChat({ nowPlayingService });
    try {
      await h.submit("/np");
      expect(h.transport.sent).toEqual([
        roomSayCommand("lobby", "Now playing: Song — Artist", 0),
      ]);
      expect(frameHas(h.frame(), en["connection.status.connected"])).toBe(true);

      await h.submit("/msg Alice");
      h.transport.clearSent();
      track = { title: "Song", artist: "", paused: true };
      await h.submit("/np");
      expect(h.transport.sent).toEqual([
        dialogSayCommand("Alice", "Paused: Song", 0),
      ]);
      expect(frameHas(h.frame(), en["connection.status.connected"])).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

});

describe(reveal("bfybSlJaHxkfe1ZeU1BYWg=="), () => {
  test(reveal("EFVQVlEfSlFbHxBTWl5JWh9dWktNWktaUR9KUVsfSVpNU15MTFpRH1pWUVpRH21eSlI="), async () => {
    const h = await renderChat({ room: null });
    try {
      await h.submit("/join lobby");
      expect(h.transport.sent).toEqual([reveal("XFNQXV1G")]);
      expect(frameHas(h.frame(), "Joining room lobby…")).toBe(true);

      h.transport.joinAsSelf("lobby");
      await h.settle();
      expect(frameHas(h.frame(), "<Tester> joined the room.")).toBe(true);

      h.transport.clearSent();
      await h.submit("hello");
      expect(h.transport.sent).toEqual([reveal("WFNQXV1GHF4cV1pTU1A=")]);

      h.transport.clearSent();
      await h.submit("/leave");
      expect(h.transport.sent).toEqual([reveal("W1NQXV1G")]);
      const frame = h.frame();
      expect(frameHas(frame, "You left room lobby.")).toBe(true);
      expect(frameHas(frame, "No rooms joined")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EFJMWB/8iVlZUVpLH1pWUVpRH3tWXlNQWBMfTFpRW1pLH0pRWx9aUk9Z/JtRWEsfcV5cV01WXFdLWlE="), async () => {
    const h = await renderChat();
    try {
      await h.submit("/msg Alice");
      expect(h.transport.sent).toEqual([reveal("ShxeHH5TVlxa"), reveal("V35TVlxaHA8cDxxcV1pcVA==")]);
      let frame = h.frame();
      expect(frameHas(frame, "@Alice")).toBe(true);
      expect(frameHas(frame, "Private dialog with Alice.")).toBe(true);

      h.transport.clearSent();
      await h.submit("hi Alice");
      expect(h.transport.sent).toEqual([reveal("V35TVlxaHA4cXhxXVh9+U1ZcWg==")]);

      h.transport.line(reveal("V35TVlxaHA4cDBxeHFdWH35TVlxa"));
      await h.settle();
      expect(frameHas(h.frame(), "<Tester> │ hi Alice")).toBe(true);

      h.transport.line(reveal("V35TVlxaHA8cDxxeHFdaU1NQ"));
      await h.settle();
      frame = h.frame();
      expect(frameHas(frame, "<Alice> │ hello")).toBe(true);
      expect(frameHas(frame, "<Tester> │ hi Alice")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });
});

describe(reveal("bFZbWl1eTR8ZH31aUUpLRVpNUlpR/IM="), () => {
  test(reveal("dFNWXFQfXkpZH1pWUVpRH3FWXFQf/IlZWVFaSx9bXkwfclpR/IMfSlFbH0xLXk1LWksfWlZRWlEfb01WSV5LXFdeSw=="), async () => {
    const h = await renderChat({ width: 140, height: 36 });
    try {
      h.transport.roomUsers("lobby", [
        { nick: "Tester", rights: 17, status: reveal("UgVZ") },
        { nick: "Alice", rights: 3, status: reveal("UgVZ") },
      ]);
      await h.settle();
      h.transport.clearSent();

      await clickSidebarNick(h, "Alice");
      expect(frameHas(h.frame(), "Profile...")).toBe(true);

      await clickExactText(h, "Private chat...");
      expect(h.transport.sent).toEqual([reveal("ShxeHH5TVlxa"), reveal("V35TVlxaHA8cDxxcV1pcVA==")]);
      expect(frameHas(h.frame(), "Private dialog with Alice.")).toBe(true);
      expect(frameHas(h.frame(), "Profile...")).toBe(false);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("bFZbWl1eTR9FWlZYSx93VlhXU1ZYV0tMH0pRWx9RWkpaH3tWXlNQWBJxXlxXTVZcV0taUR9eU0wfZfybV1NaTQ=="), async () => {
    const h = await renderChat({ width: 140, height: 36 });
    try {
      h.client.joinRoom("quiet");
      h.transport.joinAsSelf("quiet");
      h.client.selectRoom("lobby");
      await h.settle();

      h.transport.say("quiet", "Alice", "Hey Tester");
      h.transport.emote("quiet", "Alice", "Tester waves");
      h.transport.say("quiet", "Alice", "hello all");
      h.transport.line(reveal("V31QXRwPHA8cXhxXWlNTUA=="));
      h.transport.line(reveal("V31QXRwPHA8cXhxeWF5WUQ=="));
      await h.settle();

      expect(frameHas(h.frame(), reveal("HE5KVlpLHxcNFg=="))).toBe(true);
      expect(frameHas(h.frame(), "@bob (2)")).toBe(true);
      expect(h.client.getState().rooms.quiet!.unread).toBe(3);
      expect(h.client.getState().dialogs.bob!.unread).toBe(2);

      const hit = locateSpan(h.spans(), reveal("HE5KVlpL").slice(1));
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();

      expect(h.client.getState().rooms.quiet!.mentions).toBe(0);
      expect(h.client.getState().rooms.quiet!.unread).toBe(0);
      expect(frameHas(h.frame(), reveal("HE5KVlpLHxcNFg=="))).toBe(false);
      expect(frameHas(h.frame(), "@bob (2)")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("bFZbWl1eTR9MXFdTVlpMTEsfbV5KUh9KUVsfe1ZeU1BYH09aTR/8qA=="), async () => {
    const h = await renderChat({ width: 140, height: 36 });
    try {
      h.client.openDialog("Alice");
      h.client.selectConsole();
      h.transport.clearSent();
      await h.settle();

      const lines = h.frame().split("\n");
      expect(lines.filter((line) => line.includes("×"))).toHaveLength(2);
      const consoleLine = lines.find((line) => line.includes("$console"));
      expect(consoleLine).toBeDefined();
      expect(consoleLine).not.toContain("×");

      const roomClose = locateCloseOnRow(h.spans(), "lobby");
      await h.setup.mockMouse.click(roomClose.x, roomClose.y, 0);
      await h.settle();
      expect(h.client.getState().roomOrder).toEqual([]);
      expect(h.client.getState().dialogOrder).toEqual(["alice"]);
      expect(h.transport.sent).toContain(leaveRoomCommand("lobby"));
      expect(h.client.getState().activeView).toBeNull();

      h.transport.clearSent();
      const dialogClose = locateCloseOnRow(h.spans(), "alice");
      await h.setup.mockMouse.click(dialogClose.x, dialogClose.y, 0);
      await h.settle();
      expect(h.client.getState().dialogOrder).toEqual([]);
      expect(h.transport.sent).toContain(closeDialogCommand("Alice"));
      expect(h.client.getState().activeView).toBeNull();
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("bFZbWl1eTRJ9Wk1aVlxXWh9UU15PT1pRH0xWXFcfRUofSlFbH0VaVlhaUR9+VEtWSVZLXlpLH1ZSH2tWS1pT"), async () => {
    const h = await renderChat({ width: 140, height: 36 });
    try {
      const sidebarHas = (needle: string) =>
        h
          .frame()
          .split("\n")
          .some((line) => frameHas(line.slice(110), needle));

      h.client.openDialog("Bob");
      h.client.selectRoom("lobby");
      await h.settle();
      expect(sidebarHas("#lobby")).toBe(true);
      expect(sidebarHas("@bob")).toBe(true);

      const roomsHit = locateSpan(h.spans(), en["sidebar.rooms"], 110);
      await h.setup.mockMouse.click(roomsHit.x, roomsHit.y, 0);
      await h.settle();
      expect(sidebarHas("#lobby")).toBe(false);
      expect(sidebarHas(en["sidebar.rooms"])).toBe(true);

      const dialogsHit = locateSpan(h.spans(), en["sidebar.dialogs"], 110);
      await h.setup.mockMouse.click(dialogsHit.x, dialogsHit.y, 0);
      await h.settle();
      expect(sidebarHas("@bob")).toBe(false);
      expect(sidebarHas(en["sidebar.dialogs"])).toBe(true);

      h.client.joinRoom("quiet");
      h.transport.joinAsSelf("quiet");
      h.client.selectRoom("lobby");
      await h.settle();
      h.transport.say("quiet", "Alice", "Hey Tester");
      h.transport.line(reveal("V31QXRwPHA8cXhxXWlNTUA=="));
      h.transport.line(reveal("V31QXRwPHA8cXhxeWF5WUQ=="));
      await h.settle();

      expect(h.client.getState().rooms.quiet!.mentions).toBe(1);
      expect(h.client.getState().dialogs.bob!.unread).toBe(2);
      expect(sidebarHas("#quiet")).toBe(false);
      expect(sidebarHas("@bob")).toBe(false);
      expect(sidebarHas(en["sidebar.rooms"])).toBe(true);
      expect(sidebarHas(en["sidebar.dialogs"])).toBe(true);

      await h.setup.mockMouse.click(dialogsHit.x, dialogsHit.y, 0);
      await h.settle();
      expect(sidebarHas("@bob (2)")).toBe(true);
      expect(sidebarHas("#quiet")).toBe(false);

      await h.setup.mockMouse.click(roomsHit.x, roomsHit.y, 0);
      await h.settle();
      expect(sidebarHas("#quiet (1)")).toBe(true);
      expect(sidebarHas("@bob (2)")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("eV5NXVofRUpIWlZMWlEfWfybTV1LH3FeXFdNVlxXS1pRH0xLXktLH3FWXFRMEx9PWk1MVkxLVlpNSx9KUVsfTFpLRUsfRUpN/INcVA=="), async () => {
    const h = await renderChat({ width: 140, height: 36 });
    try {
      h.transport.roomUsers("lobby", [
        { nick: "Tester", rights: 17, status: reveal("UgVZ") },
        { nick: "Alice", rights: 3, status: reveal("UgVZ") },
      ]);
      h.transport.say("lobby", "Alice", "hi there");
      await h.settle();

      const palette = colorPalette(opencodeDark);
      const chosen = palette[8]!;
      const chosenRgba = RGBA.fromHex(chosen);
      const messageDefault = RGBA.fromHex(opencodeDark.chat.message);
      expect(
        exactSpanForegrounds(h.spans(), "hi there").every((fg) =>
          fg.equals(messageDefault),
        ),
      ).toBe(true);

      await clickSidebarNick(h, "Alice");
      await clickExactText(h, "Assign color...");
      expect(frameHas(h.frame(), "Choose a color for Alice.")).toBe(true);
      for (let i = 0; i < 8; i += 1) {
        h.setup.mockInput.pressArrow("right");
      }
      await h.settle();
      h.setup.mockInput.pressEnter();
      await h.settle();

      expect(h.settingsStore.get().profiles.tester?.userColors).toEqual({
        alice: chosen,
      });
      expect(frameHas(h.frame(), `Assigned ${chosen} to Alice.`)).toBe(true);
      expect(frameHas(h.frame(), "Choose a color for Alice.")).toBe(false);
      const nickDefault = RGBA.fromHex(opencodeDark.chat.nick);
      for (const fg of exactSpanForegrounds(h.spans(), "Alice")) {
        expect(fg.equals(nickDefault)).toBe(true);
      }
      for (const fg of exactSpanForegrounds(h.spans(), "hi there")) {
        expect(fg.equals(chosenRgba)).toBe(true);
      }

      await clickSidebarNick(h, "Alice");
      await clickExactText(h, "Assign color...");
      expect(frameHas(h.frame(), `Current: ${chosen}`)).toBe(true);
      h.setup.mockInput.pressKey("r");
      await h.settle();

      expect(h.settingsStore.get().profiles.tester?.userColors).toBeUndefined();
      expect(frameHas(h.frame(), "Removed color for Alice.")).toBe(true);
      expect(frameHas(h.frame(), "Choose a color for Alice.")).toBe(false);
      expect(
        exactSpanForegrounds(h.spans(), "hi there").every((fg) =>
          fg.equals(messageDefault),
        ),
      ).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

});

describe(reveal("cElaTVNeRkwfGR99WllaV1Na"), () => {
  test(reveal("EExaTExWUFEfRVpWWEsfe1pLXlZTTBMfXVNQXFRWWk1LH3pWUVheXVpRH0pRWx/8iVlZUVpLH1taUR99TVBITFpNEnNQWFZREnNWUVQ="), async () => {
    const h = await renderChat();
    try {
      await h.submit("/session");
      const url = h.client.getSessionDetails().url;
      const frame = h.frame();
      expect(boxHas(frame, "Session details")).toBe(true);
      expect(frameHas(frame, "test-session-ABC0123456789")).toBe(true);
      expect(frameHas(frame, "0123456789abcdef0123456789abcdef")).toBe(true);
      expect(frameHas(frame, "Browser login link")).toBe(true);
      expect(boxHas(frame, url)).toBe(true);

      const hit = locateSpan(h.spans(), reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhWURBMWktMWkxMVlBR"));
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      expect(h.openedUrls).toEqual([url]);
      expect(boxHas(h.frame(), "Session details")).toBe(true);

      await h.setup.mockInput.typeText("zzz");
      await h.settle();
      expect(frameHas(h.frame(), "zzz")).toBe(false);

      await pressEscape(h.setup);
      expect(frameHas(h.frame(), "Session details")).toBe(false);
      expect(frameHas(h.frame(), reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(true);

      await h.submit("after");
      expect(h.transport.sent).toEqual([reveal("WFNQXV1GHF4cXllLWk0=")]);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("ekxcH/yJWVlRWksfW15MH3xTVlpRSxJyWlH8gx9KUVsfWfyDV01LH3ReUfybU1oTH3pWUUxLWlNTSlFYWlETH2tNWlFRWlEfSlFbH31aWlFbWlEfXkpM"), async () => {
    let detaches = 0;
    const h = await renderChat({
      onDetach: () => {
        detaches += 1;
      },
    });
    try {
      await h.setup.mockInput.typeText("hallo");
      await h.settle();
      await pressEscape(h.setup);
      expect(frameHas(h.frame(), en["clientMenu.hint"])).toBe(false);
      expect(frameHas(h.frame(), reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(true);

      await h.submit("/zzz");
      expect(
        frameHas(
          h.frame(),
          "Unknown command: /zzz. Type /help for a list.",
        ),
      ).toBe(true);
      await pressEscape(h.setup);
      expect(frameHas(h.frame(), en["clientMenu.hint"])).toBe(false);
      expect(
        frameHas(
          h.frame(),
          "Unknown command: /zzz. Type /help for a list.",
        ),
      ).toBe(false);

      await pressEscape(h.setup);
      expect(frameHas(h.frame(), en["clientMenu.title"])).toBe(true);
      expect(frameHas(h.frame(), en["clientMenu.channels"])).toBe(true);
      expect(frameHas(h.frame(), en["clientMenu.settings"])).toBe(true);
      expect(frameHas(h.frame(), en["clientMenu.detach"])).toBe(true);
      expect(frameHas(h.frame(), en["clientMenu.exit"])).toBe(true);

      await pressEscape(h.setup);
      expect(frameHas(h.frame(), en["clientMenu.hint"])).toBe(false);

      await pressEscape(h.setup);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), en["channels.title"])).toBe(true);
      await pressEscape(h.setup);

      await pressEscape(h.setup);
      h.setup.mockInput.pressArrow("down");
      await h.settle();
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), en["settings.subtitle"])).toBe(true);
      await pressEscape(h.setup);

      await pressEscape(h.setup);
      h.setup.mockInput.pressArrow("down");
      h.setup.mockInput.pressArrow("down");
      await h.settle();
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(detaches).toBe(1);
      expect(h.exitCount).toBe(0);
      expect(h.logoutUrls).toEqual([]);
      expect(h.transport.closed).toBe(false);

      await pressEscape(h.setup);
      h.setup.mockInput.pressArrow("down");
      h.setup.mockInput.pressArrow("down");
      h.setup.mockInput.pressArrow("down");
      await h.settle();
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(h.exitCount).toBe(1);
      expect(h.transport.closed).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("cElaTVNeRhJ3VlFIWlZMWh9MXFdTVlr8oFpRH09aTR9yXkpMVFNWXFQ="), async () => {
    const h = await renderChat();
    try {
      await h.submit("/help");
      const helpEsc = locateExactSpan(h.spans(), en["common.esc"]);
      await h.setup.mockMouse.click(helpEsc.x, helpEsc.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), "Slash commands")).toBe(false);

      await h.submit("/session");
      const sessionEsc = locateExactSpan(h.spans(), en["common.esc"]);
      await h.setup.mockMouse.click(sessionEsc.x, sessionEsc.y, 0);
      await h.settle();
      expect(boxHas(h.frame(), "Session details")).toBe(false);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EFxXXlFRWlNMH1P8m1tLH3ReUfybU1oTH0j8m1dTSx9PWk0fb1laVlNLXkxLWh9KUVsfXVpLTVZLSx9bWlEfdVBWUXxQW1o="), async () => {
    const loaderCalls: ChannelsOptions[] = [];
    let resolveChannels: ((list: Channel[]) => void) | null = null;
    const h = await renderChat({
      channelsLoader: (options) => {
        loaderCalls.push(options);
        return new Promise<Channel[]>((resolve) => {
          resolveChannels = resolve;
        });
      },
    });
    try {
      await h.submit("/channels");
      expect(loaderCalls).toHaveLength(1);
      expect(loaderCalls[0]!.session).toBe(TEST_SESSION.session);
      expect(loaderCalls[0]!.secret).toBe(TEST_SESSION.secret);
      expect(frameHas(h.frame(), en["channels.loading"])).toBe(true);

      resolveChannels!([
        {
          name: "Chat Lounge",
          joinCode: "JoinLounge",
          infoCode: "InfoLounge",
          users: 12,
          isGroup: false,
          category: reveal("Dw=="),
        },
        {
          name: "Sternenmeer",
          joinCode: "JoinGroup",
          infoCode: null,
          users: -1,
          isGroup: true,
          category: reveal("Dw=="),
        },
      ]);
      await h.settle();
      await h.settle();
      const listFrame = h.frame();
      expect(frameHas(listFrame, "Chat Lounge")).toBe(true);
      expect(frameHas(listFrame, "Sternenmeer")).toBe(true);
      expect(frameHas(listFrame, "12")).toBe(true);
      expect(frameHas(listFrame, en["channels.group"])).toBe(true);
      expect(frameHas(listFrame, en["channels.usersFull"])).toBe(true);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      h.setup.mockInput.pressEnter();
      await h.settle();

      expect(h.transport.sent).toEqual([reveal("XHVQVlF4TVBKTw==")]);
      const frame = h.frame();
      expect(frameHas(frame, "Joining room Sternenmeer")).toBe(true);
      expect(frameHas(frame, en["channels.subtitle"])).toBe(false);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("elZRTEtaU1NKUVhMT01QWVZTWh9IWk1bWlEfT01QH3FWXFRRXlJaH1haS01aUVFLH1haU15bWlEfSlFbH1haTE9aVlxXWk1L"), async () => {
    const store = createMemorySettingsStore({
      profiles: {
        schiach: { theme: "light", chatBufferLimit: 250 },
        xeno: { theme: "dark", chatBufferLimit: 1000 },
        foobar: { theme: "system" },
      },
    });

    const schiach = await renderChat({
      settingsStore: store,
      user: "Schiach",
    });
    try {
      await schiach.submit("/settings");
      expect(frameHas(schiach.frame(), "›Theme‹Light›")).toBe(true);
      await pressEscape(schiach.setup);

      await schiach.submit("/theme system");
      expect(store.get().profiles.schiach).toMatchObject({
        theme: "system",
        chatBufferLimit: 250,
      });
      expect(store.get().profiles.xeno).toEqual({
        theme: "dark",
        chatBufferLimit: 1000,
      });
      expect(store.get().profiles.foobar).toEqual({ theme: "system" });
    } finally {
      await schiach.setup.dispose();
    }

    const xeno = await renderChat({ settingsStore: store, user: "xeno" });
    try {
      await xeno.submit("/settings");
      expect(frameHas(xeno.frame(), "›Theme‹Dark›")).toBe(true);
      await pressEscape(xeno.setup);

      await xeno.submit("/theme light");
      expect(store.get().profiles.xeno).toMatchObject({
        theme: "light",
        chatBufferLimit: 1000,
      });
      expect(store.get().profiles.schiach).toMatchObject({
        theme: "system",
        chatBufferLimit: 250,
      });
      expect(store.get().profiles.foobar).toEqual({ theme: "system" });
    } finally {
      await xeno.setup.dispose();
    }
  });

  test(reveal("b01WSV5cRhJrXl0fSPybV1NLH3tWXlNQWE1aWFpTUR9KUVsfTE9aVlxXWk1LH3BJWk1NVltaTA=="), async () => {
    const settingsStore = createMemorySettingsStore();
    const h = await renderChat({ width: 140, height: 40, settingsStore });
    try {
      await h.submit("/settings");
      h.setup.mockInput.pressTab();
      await h.settle();
      expect(frameHas(h.frame(), "Privacy")).toBe(true);
      expect(frameHas(h.frame(), "Accept all dialogs")).toBe(true);
      expect(frameHas(h.frame(), "Reject new dialogs")).toBe(true);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.privacy).toEqual({
        acceptMode: "reject",
      });

      for (let i = 0; i < 4; i += 1) {
        h.setup.mockInput.pressArrow("down");
        await h.settle();
      }
      expect(frameHas(h.frame(), "Maximum")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      h.setup.mockInput.pressBackspace();
      await h.setup.mockInput.typeText("3");
      await h.settle();
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.privacy).toMatchObject({
        acceptMode: "reject",
        maxDialogs: "3",
      });

      for (let i = 0; i < 8; i += 1) {
        h.setup.mockInput.pressArrow("down");
        await h.settle();
      }
      expect(frameHas(h.frame(), "Activate auto away message")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.privacy).toMatchObject({
        acceptMode: "reject",
        maxDialogs: "3",
        autoAwayMessage: true,
      });
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("a1pST1NeS1pMH0teXR9aW1ZLTBMfT01aSVZaSEwTH09aTUxWTEtMH15RWx9NWlFbWk1MH1xKTEtQUh9LWlJPU15LWkw="), async () => {
    const settingsStore = createMemorySettingsStore();
    const h = await renderChat({
      width: 140,
      height: 40,
      locale: "en",
      settingsStore,
    });
    try {
      await h.submit("/settings");
      for (let i = 0; i < 4; i += 1) {
        h.setup.mockInput.pressTab();
      }
      await h.settle();
      let frame = h.frame();
      expect(frameHas(frame, "Templates")).toBe(true);
      expect(frameHas(frame, "Nickname")).toBe(true);
      expect(frameHas(frame, "Variables: ${user}")).toBe(true);
      expect(frameHas(frame, "Preview: <Alice>")).toBe(true);

      h.setup.mockInput.pressEnter();
      await h.settle();
      for (let i = 0; i < 9; i += 1) {
        h.setup.mockInput.pressBackspace();
      }
      await h.settle();
      await h.setup.mockInput.typeText("${user}");
      await h.settle();
      expect(frameHas(h.frame(), "Preview: Alice")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.templates).toEqual({
        nickname: "${user}",
      });
      expect(frameHas(h.frame(), "Preview: Alice")).toBe(true);

      h.setup.mockInput.pressBackspace();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.templates).toBeUndefined();
      expect(frameHas(h.frame(), "Preview: <Alice>")).toBe(true);

      for (let i = 0; i < 4; i += 1) {
        h.setup.mockInput.pressArrow("down");
      }
      await h.settle();
      frame = h.frame();
      expect(frameHas(frame, "User joins room")).toBe(true);
      expect(
        frameHas(frame, "Variables: ${room}, ${nick}, ${user}"),
      ).toBe(true);
      expect(
        frameHas(frame, "Preview: [<Alice> joined the room.]"),
      ).toBe(true);

      h.setup.mockInput.pressEnter();
      await h.settle();
      for (let i = 0; i < 26; i += 1) {
        h.setup.mockInput.pressBackspace();
      }
      await h.settle();
      await h.setup.mockInput.typeText(
        "[User ${user} joined channel #${room}.]",
      );
      await h.settle();
      expect(
        frameHas(h.frame(), "Preview: [User <Alice> joined channel #lobby.]"),
      ).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.templates).toEqual({
        "room.userJoined": "[User ${user} joined channel #${room}.]",
      });

      await pressEscape(h.setup);
      h.transport.joinUser("lobby", "*Velinelle*");
      await h.settle();
      expect(
        frameHas(h.frame(), "[User <*Velinelle*> joined channel #lobby.]"),
      ).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("fEpMS1BSH0taUk9TXktaTB9NWlFbWk0fTF5ZWlNGH15RWx9ZUE1SXksfcVBIH29TXkZWUVgfUEpLT0pL"), async () => {
    const track: SpotifyNowPlaying = {
      title: "Song",
      artist: "Artist",
      paused: false,
    };
    const nowPlayingService: SpotifyNowPlayingService = {
      current: async () => track,
      login: async () => {},
      logout: async () => {},
    };
    const settingsStore = createMemorySettingsStore({
      profiles: {
        tester: {
          templates: {
            "room.userJoined": "[User ${user} joined channel #${room}.]",
            "chat.message": "[${nick}] ${text}",
            "command.np.playing": "${artist} - ${title}",
          },
        },
      },
    });
    const h = await renderChat({
      settingsStore,
      nowPlayingService,
      locale: "en",
    });
    try {
      h.transport.joinUser("lobby", "Alice");
      await h.settle();
      expect(
        frameHas(h.frame(), "[User <Alice> joined channel #lobby.]"),
      ).toBe(true);

      h.transport.say(
        "lobby",
        "Alice",
        "[b] <i> `code` #tag [x] ${user}",
      );
      await h.settle();
      expect(
        frameHas(
          h.frame(),
          "<Alice> │ [<Alice>] [b] <i> `code` #tag [x] ${user}",
        ),
      ).toBe(true);

      await h.submit("/np");
      expect(h.transport.sent).toEqual([
        roomSayCommand("lobby", "Artist - Song", 0),
      ]);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EEtXWlJaH0pRWx8QU15RWB9IWlxXTFpTUR9rV1pSWh9KUVsfbE9NXlxXWg=="), async () => {
    const h = await renderChat();
    try {
      await h.submit("/theme light");
      expect(frameHas(h.frame(), "Theme set to Light.")).toBe(true);

      await h.submit("/theme neon");
      expect(
        frameHas(h.frame(), "Unknown theme: neon. Available: dark, light, system."),
      ).toBe(true);

      await h.submit("/lang de");
      expect(frameHas(h.frame(), "Sprache auf Deutsch gesetzt.")).toBe(true);
      expect(frameHas(h.frame(), reveal("cV5cV01WXFdLH15RHxxTUF1dRt2/mQ=="))).toBe(true);

      await h.submit("/lang fr");
      expect(
        frameHas(h.frame(), "Unbekannte Sprache: fr. Verfuegbar: en, de."),
      ).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("fEtNUxRvH/yJWVlRWksfW1ZaH3xQUlJeUVsSb15TWktLWhMfWVZTS1pNSx9KUVsfWfyDWEsffVpZWldTWh9aVlE="), async () => {
    const h = await renderChat({ room: null });
    try {
      h.setup.mockInput.pressKey("p", { ctrl: true });
      await h.settle();
      expect(frameHas(h.frame(), "Type to filter commands…")).toBe(true);

      await h.setup.mockInput.typeText("join");
      await h.settle();
      expect(frameHas(h.frame(), "› /join <room>")).toBe(true);
      expect(frameHas(h.frame(), "/me <text>")).toBe(false);

      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), "Type to filter commands…")).toBe(false);

      await h.setup.mockInput.typeText("lobby");
      await h.setup.flush();
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(h.transport.sent).toEqual([reveal("XFNQXV1G")]);

      h.setup.mockInput.pressKey("p", { ctrl: true });
      await h.settle();
      await h.setup.mockInput.typeText("help");
      await h.settle();
      const row = locateExactSpan(h.spans(), "/help");
      await h.setup.mockMouse.click(row.x, row.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), "Type to filter commands…")).toBe(false);
      expect(frameHas(h.frame(), "Slash commands")).toBe(false);
      expect(frameHas(h.frame(), "/help")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EE5KVksfSlFbHxBaR1ZLH11aWlFbWlEfW1pRH3xTVlpRSx9KUVsfUlpTW1pRH1tWWh9sWkxMVlBRH15d"), async () => {
    const expectedLogout = (reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpcTVpLAg==") + String(TEST_SESSION.secret));
    const quit = await renderChat();
    try {
      await quit.submit("/quit");
      expect(quit.exitCount).toBe(1);
      expect(quit.client.getState().connection.status).toBe("disconnected");
      expect(quit.transport.closed).toBe(true);
      expect(quit.transport.sent).toEqual([reveal("Wg==")]);
      expect(quit.logoutUrls).toEqual([expectedLogout]);
    } finally {
      await quit.setup.dispose();
    }

    const alias = await renderChat();
    try {
      await alias.submit("/exit");
      expect(alias.exitCount).toBe(1);
      expect(alias.transport.closed).toBe(true);
      expect(alias.transport.sent).toEqual([reveal("Wg==")]);
      expect(alias.logoutUrls).toEqual([expectedLogout]);
    } finally {
      await alias.setup.dispose();
    }
  });

  test(reveal("fEtNUxR8H1lNXlhLH11aVh9eVEtWSVpNH3xXXktJWk1dVlFbSlFYH1FeXFcfSlFbH11aWlFbWksfUUpNH1FeXFcffVpMS/ybS1ZYSlFY"), async () => {
    const expectedLogout = (reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpcTVpLAg==") + String(TEST_SESSION.secret));
    const h = await renderChat();
    try {
      h.setup.mockInput.pressKey("c", { ctrl: true });
      await h.settle();
      expect(h.exitCount).toBe(0);
      expect(h.transport.closed).toBe(false);
      expect(h.logoutUrls).toEqual([]);
      expect(frameHas(h.frame(), en["quit.confirm.title"])).toBe(true);
      expect(frameHas(h.frame(), en["quit.confirm.body"])).toBe(true);
      expect(hasExactSpan(h.spans(), en["common.yes"])).toBe(true);
      expect(hasExactSpan(h.spans(), en["common.no"])).toBe(true);

      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), en["quit.confirm.title"])).toBe(false);
      expect(h.exitCount).toBe(0);
      expect(h.transport.closed).toBe(false);
      expect(h.logoutUrls).toEqual([]);

      h.setup.mockInput.pressKey("c", { ctrl: true });
      await h.settle();
      expect(frameHas(h.frame(), en["quit.confirm.title"])).toBe(true);
      h.setup.mockInput.pressArrow("left");
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(h.exitCount).toBe(1);
      expect(h.transport.closed).toBe(true);
      expect(h.transport.sent).toEqual([reveal("Wg==")]);
      expect(h.logoutUrls).toEqual([expectedLogout]);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EFNQWFBKSx9LTVpRUUsfW1ZaH2laTV1WUVtKUVgTH1JaU1taSx9bVlofbFpMTFZQUR9eXR9KUVsfVFpXTUsfRUpSH2xLXk1LEmxcTVpaUR9FSk38g1xU"), async () => {
    const h = await renderChat();
    try {
      await h.submit(reveal("EFNQWFBKSw=="));
      expect(h.transport.closed).toBe(true);
      expect(h.transport.sent).toEqual([reveal("Wg==")]);
      expect(h.client.getState().connection).toEqual({
        status: "disconnected",
        reason: "client-closed",
      });
      expect(h.logoutUrls).toEqual([
        (reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpcTVpLAg==") + String(TEST_SESSION.secret)),
      ]);
      expect(frameHas(h.frame(), "Type a command")).toBe(true);
      expect(h.exitCount).toBe(0);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("WVpXU1haTFxXU15YWlFaTR9TUFhQSksfSlFbH05KVksfU15MTFpRH1taUR9cU1ZaUUsfUFlZWlE="), async () => {
    const h = await renderChat();
    try {
      h.setLogoutStatus(503);
      await h.submit("/logout");
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), en["chat.logoutFailed"]),
        "Hinweis auf fehlgeschlagenen Logout fehlt",
      );
      expect(h.exitCount).toBe(0);
      expect(h.transport.closed).toBe(false);
      expect(h.transport.sent).toEqual([]);
      expect(h.client.getState().connection.status).toBe("connected");
      expect(h.logoutUrls).toHaveLength(1);

      h.setLogoutStatus(302);
      await h.submit("/logout");
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Type a command"),
        "Rueckkehr zum Start-Screen fehlt",
      );
      expect(h.transport.closed).toBe(true);
      expect(h.transport.sent).toEqual([reveal("Wg==")]);
      expect(h.logoutUrls).toHaveLength(2);
      expect(h.exitCount).toBe(0);
    } finally {
      await h.setup.dispose();
    }

    const quit = await renderChat();
    try {
      quit.setLogoutStatus(503);
      await quit.submit("/quit");
      await waitUntil(
        quit.setup,
        () => frameHas(quit.frame(), en["chat.logoutFailed"]),
        "Hinweis auf fehlgeschlagenen Quit fehlt",
      );
      expect(quit.exitCount).toBe(0);
      expect(quit.transport.closed).toBe(false);
      expect(quit.transport.sent).toEqual([]);
      expect(quit.client.getState().connection.status).toBe("connected");
      expect(quit.logoutUrls).toHaveLength(1);

      quit.setLogoutStatus(302);
      await quit.submit("/quit");
      await waitUntil(
        quit.setup,
        () => quit.exitCount === 1,
        "Quit nach erfolgreichem Logout fehlt",
      );
      expect(quit.transport.closed).toBe(true);
      expect(quit.transport.sent).toEqual([reveal("Wg==")]);
      expect(quit.logoutUrls).toHaveLength(2);
    } finally {
      await quit.setup.dispose();
    }
  });

  test(reveal("fEtNUxR+Ex97H0tNWlFRSx9bVlofa2p2H1BXUVofc1BYUEpLH0pRWx9X/JtTSx9bVlofa15MS1pRH15KTB9bWk0felZRWF5dWg=="), async () => {
    let detaches = 0;
    let shutdowns = 0;
    const h = await renderChat({
      onDetach: () => {
        detaches += 1;
      },
      onShutdownBackend: () => {
        shutdowns += 1;
      },
    });
    try {
      h.setup.mockInput.typeText("x");
      await h.settle();
      h.setup.mockInput.pressKey("a", { ctrl: true });
      h.setup.mockInput.pressKey("y");
      await h.settle();
      expect(detaches).toBe(0);

      h.setup.mockInput.pressKey("a", { ctrl: true });
      h.setup.mockInput.pressKey("d");
      await h.settle();
      expect(detaches).toBe(1);
      expect(shutdowns).toBe(0);
      expect(h.exitCount).toBe(0);
      expect(h.transport.closed).toBe(false);
      expect(h.logoutUrls).toEqual([]);
      expect(h.client.getState().connection.status).toBe("connected");

      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(h.transport.sent).toEqual([reveal("WFNQXV1GHF4cR0Y=")]);

      h.setup.mockInput.pressKey("c", { ctrl: true });
      await h.settle();
      expect(h.exitCount).toBe(0);
      h.setup.mockInput.pressArrow("left");
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(h.exitCount).toBe(1);
      expect(h.transport.closed).toBe(true);
      expect(h.transport.sent).toEqual([reveal("WFNQXV1GHF4cR0Y="), reveal("Wg==")]);
      expect(h.logoutUrls).toEqual([
        (reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhQSksATFpcTVpLAg==") + String(TEST_SESSION.secret)),
      ]);
    } finally {
      await h.setup.dispose();
    }
  });

});

interface RenderEmbedsOptions {
  embedPreviewLoader?: EmbedPreviewLoader;
}

async function renderEmbeds(options: RenderEmbedsOptions = {}) {
  const harness = createHarness();
  harness.client.joinRoom("lobby");
  harness.transport.joinAsSelf("lobby");
  harness.transport.clearSent();
  const openedUrls: string[] = [];
  const openBrowser: BrowserOpener = (url) => {
    openedUrls.push(url);
  };
  const setup = await testRender(
    () => (
      <App
        client={harness.client}
        initialLocale="en"
        initialThemePreference="dark"
        settingsStore={createMemorySettingsStore()}
        updateService={null}
        userInfoLoader={pendingUserInfoLoader}
        embedPreviewLoader={
          options.embedPreviewLoader ?? pendingEmbedPreviewLoader
        }
        embedArtworkLoader={pendingEmbedArtworkLoader}
        clipboard={createFakeClipboard()}
        openBrowser={openBrowser}
        onExit={() => {}}
      />
    ),
    { width: 110, height: 30, exitOnCtrlC: false },
  );

  const settle = async () => {
    await wait(0);
    await setup.flush();
  };
  await settle();

  return {
    setup,
    transport: harness.transport,
    openedUrls,
    settle,
    frame: () => setup.captureCharFrame(),
    spans: () => setup.captureSpans(),
  };
}

describe(reveal("fFdeS2xcTVpaUR/dv6wfc1ZRVBJpUE1MXFdeShJ0Xk1LWlE="), () => {
  test(reveal("RVpWWEsfW1ZaH1NeW1pRW1ofdF5NS1oTH/yJWVlRWksfT1pNH3NWUVRMVFNWXFQfW1ZaH1ReUVBRVkxcV1ofam1zH0pRWx9dTVZcV0sfXVpWUh9qUVJQSlFLH15d"), async () => {
    const previewCalls: Array<{ link: EmbedLink; signal?: AbortSignal }> = [];
    const previewLoader: EmbedPreviewLoader = (link, options) => {
      previewCalls.push({ link, signal: options?.signal });
      return new Promise<EmbedPreview>(() => {});
    };
    const h = await renderEmbeds({ embedPreviewLoader: previewLoader });
    let disposed = false;
    try {
      h.transport.say(
        "lobby",
        "Alice",
        "Schau https://youtu.be/dQw4w9WgXcQ an",
      );
      await h.settle();
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Loading preview…"),
        "Lade-Karte wurde nicht gerendert",
      );

      expect(previewCalls).toHaveLength(1);
      expect(previewCalls[0]!.link.url).toBe(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      );
      expect(previewCalls[0]!.signal).toBeInstanceOf(AbortSignal);
      expect(previewCalls[0]!.signal?.aborted).toBe(false);

      const frame = h.frame();
      expect(frameHas(frame, "YouTube")).toBe(true);
      expect(frameHas(frame, "Video")).toBe(true);
      expect(
        findRenderablesById(h.setup.renderer.root, "embed-card"),
      ).toHaveLength(1);

      const hit = locateSpan(h.spans(), "Loading preview…");
      await h.setup.mockMouse.click(hit.x, hit.y, 2);
      await h.settle();
      expect(h.openedUrls).toEqual([]);

      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      expect(h.openedUrls).toEqual([
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      ]);
      expect(previewCalls).toHaveLength(1);

      await h.setup.dispose();
      disposed = true;
      expect(previewCalls[0]!.signal?.aborted).toBe(true);
    } finally {
      if (!disposed) await h.setup.dispose();
    }
  });

});
