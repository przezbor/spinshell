import { reveal } from "../src/spinchat/obfuscation";

import { afterEach, describe, expect, test } from "bun:test";
import { testRender } from "@opentui/solid";
import {
  ImageRenderable,
  RGBA,
  ScrollBoxRenderable,
  TextAttributes,
  TextRenderable,
} from "@opentui/core";
import type { CapturedFrame, Renderable } from "@opentui/core";
import { App } from "../src/app/App";
import type { BrowserOpener } from "../src/app/browser";
import type {
  EmbedArtworkLoader,
  EmbedPreviewLoader,
} from "../src/app/embedPreviews";
import {
  DialogProfile,
  profilePhotoSize,
} from "../src/app/DialogProfile";
import { CURSOR_BLINK_INTERVAL_MS } from "../src/app/cursor";
import { createMemorySettingsStore } from "../src/app/persistence";
import type { ExistingSessionSummary } from "../src/app/types";
import type {
  MemorySettingsStore,
  SettingsStore,
} from "../src/app/persistence";
import { buildConsoleLogo } from "../src/app/consoleLogo";
import { buildWordmark } from "../src/app/wordmark";
import { en, formatTime, setLocale, type LocaleCode } from "../src/i18n";
import type { ChatClientOptions } from "../src/spinchat/chat/client";
import {
  dialogSayCommand,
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
  COLOR_SETTINGS,
  ThemeProvider,
  colorPalette,
  opencodeDark,
  type ThemePreference,
} from "../src/theme";
import {
  EmbedPreviewError,
  parseSpotifyEmbedLink,
  parseYouTubeEmbedLink,
  type EmbedLink,
  type EmbedPreview,
  type SpotifyPreview,
  type YouTubePreview,
} from "../src/spinchat/embeds";
import type {
  SpotifyNowPlaying,
  SpotifyNowPlayingService,
} from "../src/spotify/nowPlaying";
import {
  UpdateError,
  type AvailableUpdate,
  type UpdateService,
} from "../src/update";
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

function hasExactSpan(frame: CapturedFrame, text: string): boolean {
  return frame.lines.some((line) =>
    line.spans.some((span) => span.text.trim() === text),
  );
}

function findSpan(frame: CapturedFrame, needle: string) {
  for (const line of frame.lines) {
    for (const span of line.spans) {
      if (span.text.includes(needle)) return span;
    }
  }
  throw new Error(`Text nicht im Frame gefunden: ${needle}`);
}

function cellBackgroundAt(frame: CapturedFrame, x: number, y: number): RGBA {
  const line = frame.lines[y];
  if (!line) throw new Error(`Zeile nicht im Frame: ${y}`);
  let column = 0;
  for (const span of line.spans) {
    const width = span.width > 0 ? span.width : Array.from(span.text).length;
    if (x >= column && x < column + width) return span.bg;
    column += width;
  }
  throw new Error(`Zelle nicht im Frame: ${x},${y}`);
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

function findImageRenderables(root: Renderable): ImageRenderable[] {
  const hits: ImageRenderable[] = [];
  if (root instanceof ImageRenderable) hits.push(root);
  for (const child of root.getChildren()) {
    hits.push(...findImageRenderables(child));
  }
  return hits;
}

function findTextRenderables(root: Renderable): TextRenderable[] {
  const hits: TextRenderable[] = [];
  if (root instanceof TextRenderable) hits.push(root);
  for (const child of root.getChildren()) {
    hits.push(...findTextRenderables(child));
  }
  return hits;
}

function countRenderables(root: Renderable): number {
  let count = 1;
  for (const child of root.getChildren()) count += countRenderables(child);
  return count;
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
  test(reveal("RVpWWEsfaFBNW1JeTVQTH3dWU1laRVpWU1oTH29NUFJPSxMfclpLXkVaVlNaH0pRWx95UFBLWk0="), async () => {
    const h = await renderHome();
    try {
      const frame = h.frame();
      for (const row of buildWordmark().rows) {
        expect(frameHas(frame, row.spans.map((span) => span.text).join(""))).toBe(
          true,
        );
      }
      expect(
        frameHas(frame, "/login to sign in · /auth to set up"),
      ).toBe(true);
      expect(frameHas(frame, "Type a command…")).toBe(true);
      expect(frameHas(frame, reveal("fFdeSx/9iB9MT1ZREVtaH/2IH3haUVpNXlMf/YgfUFlZU1ZRWg=="))).toBe(true);
      expect(frameHas(frame, FOOTER_CREDIT)).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("SFpWTEsfXkpZH11aTEtaV1pRW1ofd1ZRS1pNWE1KUVsSbFpMTFZQUUwfUlZLH35KTEheV1NXVlFIWlZMH1dWUQ=="), async () => {
    const h = await renderHome({
      initialSessions: [{ id: "s1", username: "a", target: "spinchat" }],
    });
    try {
      const expected = en["home.sessions.one"].replace(
        "{sessions}",
        "a@spinchat",
      );
      expect(frameHas(h.frame(), expected)).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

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

  test(reveal("EF5KS1cf/IlZWVFaSx9bWlEfe1ZeU1BYH15TTB9yUFteUwQfekxcH0xcV1NWWvygSx9WV1E="), async () => {
    const h = await renderHome();
    try {
      await h.submit("/auth");
      let frame = h.frame();
      expect(frameHas(frame, "Credentials")).toBe(true);
      expect(frameHas(frame, "Nickname")).toBe(true);
      expect(frameHas(frame, "▸ Save")).toBe(true);
      expect(h.calls).toHaveLength(0);

      await pressEscape(h.setup);
      frame = h.frame();
      expect(frameHas(frame, "Nickname")).toBe(false);
      expect(frameHas(frame, "Type a command")).toBe(true);

      await h.submit("/help");
      expect(frameHas(h.frame(), en["home.help"])).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EFNQWFZRH1BXUVofZUpYXlFYTFteS1pRH0laTUhaVkxLH15KWR8QXkpLVw=="), async () => {
    const h = await renderHome();
    try {
      await h.submit("/login");
      expect(frameHas(h.frame(), en["home.credentialsRequired"])).toBe(true);
      expect(h.calls).toHaveLength(0);
      expect(h.factory.clients).toHaveLength(0);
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

  test(reveal("EE5KVksTHxBaR1ZLH0pRWx98S01TFHwfXVpaUVtaUR9bVloffk9P"), async () => {
    const quit = await renderHome();
    try {
      await quit.submit("/quit");
      expect(quit.exitCount).toBe(1);
      expect(quit.factory.clients).toHaveLength(0);
    } finally {
      await quit.setup.dispose();
    }

    const alias = await renderHome();
    try {
      await alias.submit("/exit");
      expect(alias.exitCount).toBe(1);
      expect(alias.factory.clients).toHaveLength(0);
    } finally {
      await alias.setup.dispose();
    }

    const ctrl = await renderHome();
    try {
      ctrl.setup.mockInput.pressKey("c", { ctrl: true });
      await ctrl.setup.flush();
      expect(ctrl.exitCount).toBe(1);
      expect(ctrl.factory.clients).toHaveLength(0);
    } finally {
      await ctrl.setup.dispose();
    }
  });

  test(reveal("EEtXWlJaH0haXFdMWlNLH1teTB9rV1pSWh9KUVsfTE9aVlxXWk1LH1pM"), async () => {
    const store = createMemorySettingsStore();
    const h = await renderHome({ settingsStore: store });
    try {
      await h.submit("/theme light");
      expect(frameHas(h.frame(), "Theme set to Light.")).toBe(true);
      expect(store.get().profiles[""]?.theme).toBe("light");

      await h.submit("/theme neon");
      expect(
        frameHas(h.frame(), "Unknown theme: neon. Available: dark, light, system."),
      ).toBe(true);
      expect(store.get().profiles[""]?.theme).toBe("light");
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EFNeUVgfSFpcV0xaU0sfW1ZaH2xPTV5cV1ofSlFbH0xPWlZcV1pNSx9MVlo="), async () => {
    const store = createMemorySettingsStore();
    const h = await renderHome({ settingsStore: store });
    try {
      await h.submit("/lang de");
      expect(frameHas(h.frame(), "Sprache auf Deutsch gesetzt.")).toBe(true);
      expect(frameHas(h.frame(), "Tippe einen Befehl…")).toBe(true);
      expect(store.get().profiles[""]?.locale).toBe("de");

      await h.submit("/lang en");
      expect(frameHas(h.frame(), "Language set to English.")).toBe(true);
      expect(frameHas(h.frame(), "Type a command…")).toBe(true);
      expect(store.get().profiles[""]?.locale).toBe("en");
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EExaS0tWUVhMH/yJWVlRWksfW1ZaH3pWUUxLWlNTSlFYWlEfSVBNH1taTR9+UVJaU1tKUVgfSlFbH0xPWlZcV1pNSx/8u1FbWk1KUVhaUQ=="), async () => {
    const store = createMemorySettingsStore();
    const h = await renderHome({ settingsStore: store });
    try {
      await h.submit("/settings");
      let frame = h.frame();
      expect(frameHas(frame, "Settings")).toBe(true);
      expect(frameHas(frame, "›Theme‹Dark›")).toBe(true);

      for (let i = 0; i < 10; i += 1) {
        h.setup.mockInput.pressArrow("down");
        await h.settle();
      }
      expect(frameHas(h.frame(), "›Show timestamps‹On›")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), "›Show timestamps‹Off›")).toBe(true);
      expect(store.get().profiles[""]?.showTimestamps).toBe(false);

      await pressEscape(h.setup);
      frame = h.frame();
      expect(frameHas(frame, "Settings")).toBe(false);
      await h.submit("/help");
      expect(frameHas(h.frame(), en["home.help"])).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("bFNeTFcSaVBNTFxXU/ybWFof/IlZWVFaURMfWVZTS1pNUR9KUVsf/INdWk1RWldSWlEffVpZWldTWg=="), async () => {
    const h = await renderHome();
    try {
      await h.setup.mockInput.typeText("/");
      await h.setup.flush();
      let frame = h.frame();
      expect(frameHas(frame, "› /login — Sign in with saved credentials")).toBe(
        true,
      );
      expect(frameHas(frame, "/auth — Set account and network")).toBe(true);
      expect(frameHas(frame, "/join")).toBe(false);

      await h.setup.mockInput.typeText("the");
      await h.setup.flush();
      frame = h.frame();
      expect(frameHas(frame, "› /theme [dark|light|system]")).toBe(true);
      expect(frameHas(frame, "/auth —")).toBe(false);

      h.setup.mockInput.pressTab();
      await h.setup.flush();
      frame = h.frame();
      expect(frameHas(frame, "Switch theme")).toBe(false);
      expect(frameHas(frame, "/theme")).toBe(true);

      await h.setup.mockInput.typeText("light");
      await h.setup.flush();
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      expect(frameHas(h.frame(), "Theme set to Light.")).toBe(true);

      await h.setup.mockInput.typeText("/");
      await h.setup.flush();
      const row = locateExactSpan(h.spans(), "/help");
      await h.setup.mockMouse.click(row.x, row.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), en["suggestions.hint"])).toBe(false);
      expect(frameHas(h.frame(), "/help")).toBe(true);

      for (let i = 0; i < 5; i += 1) h.setup.mockInput.pressBackspace();
      await h.setup.flush();
      await h.setup.mockInput.typeText("/");
      await h.setup.flush();
      const hint = locateSpan(h.spans(), en["suggestions.hint"]);
      await h.setup.mockMouse.click(hint.x, hint.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), en["suggestions.hint"])).toBe(false);
      expect(frameHas(h.frame(), en["command.help.desc"])).toBe(false);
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

  test(reveal("RVpWWEsfak9bXktaEnlaV1NaTR9WUh97Vl5TUFgfSlFbH1f8m1NLH1taUR9pWk1Z/INYXV5NVFpWS0xXVlFIWlZMH1FeXFcfdlFMS15TU15LVlBRTFlaV1NaTVE="), async () => {
    const update: AvailableUpdate = {
      version: "0.1.0",
      asset: {
        url: "https://example.com/spinshell.exe",
        sha256: "b".repeat(64),
        size: 4096,
      },
    };
    let checkCalls = 0;
    const checkFail = await renderHome({
      updateService: {
        check: async () => {
          checkCalls += 1;
          throw new UpdateError("check", "offline");
        },
        install: async () => {},
      },
    });
    try {
      await waitUntil(
        checkFail.setup,
        () => checkCalls >= 1,
        "Automatische Update-Prüfung wurde nicht ausgeführt",
      );
      await checkFail.settle();
      await checkFail.submit("/update");
      await waitUntil(
        checkFail.setup,
        () => frameHas(checkFail.frame(), en["home.update.checkFailed"]),
        "Prüffehler wurde nicht im Dialog gerendert",
      );
      expect(checkCalls).toBe(2);
      const skipHit = locateExactSpan(checkFail.spans(), "Skip");
      await checkFail.setup.mockMouse.click(skipHit.x, skipHit.y, 0);
      await checkFail.settle();
      expect(frameHas(checkFail.frame(), en["home.update.checkFailed"])).toBe(
        false,
      );
      expect(frameHas(checkFail.frame(), "Type a command…")).toBe(true);
    } finally {
      await checkFail.setup.dispose();
    }

    const installCalls: AvailableUpdate[] = [];
    const installFail = await renderHome({
      updateService: {
        check: async () => update,
        install: async (candidate) => {
          installCalls.push(candidate);
          throw new UpdateError("checksum", "digest mismatch");
        },
      },
    });
    try {
      await waitUntil(
        installFail.setup,
        () =>
          frameHas(
            installFail.frame(),
            "Update 0.1.0 available · run /update to install",
          ),
        "Update-Hinweis wurde nicht gerendert",
      );
      await installFail.submit("/update");
      await waitUntil(
        installFail.setup,
        () => frameHas(installFail.frame(), "Update available"),
        "Update-Dialog wurde nicht geöffnet",
      );
      installFail.setup.mockInput.pressEnter();
      await installFail.settle();
      await waitUntil(
        installFail.setup,
        () => frameHas(installFail.frame(), en["home.update.checksumFailed"]),
        "Checksum-Fehler wurde nicht gerendert",
      );
      expect(installCalls).toEqual([update]);
      expect(
        frameHas(
          installFail.frame(),
          "Update 0.1.0 available · run /update to install",
        ),
      ).toBe(false);
      await pressEscape(installFail.setup);
      expect(
        frameHas(installFail.frame(), en["home.update.checksumFailed"]),
      ).toBe(false);
      expect(
        frameHas(
          installFail.frame(),
          "Update 0.1.0 available · run /update to install",
        ),
      ).toBe(true);
    } finally {
      await installFail.setup.dispose();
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
  test(reveal("RVpWWEsfeVpTW1pNEx9xWktFSFpNVF5KTEheV1MfSlFbH2xPWlZcV1pNURJ9SktLUFETH1BXUVofXlFFSlJaU1taUQ=="), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      const frame = h.frame();
      expect(frameHas(frame, "Credentials")).toBe(true);
      expect(frameHas(frame, "Nickname")).toBe(true);
      expect(frameHas(frame, "Password")).toBe(true);
      expect(frameHas(frame, reveal("3aiwH0xPVlERW1of/YgfeFpRWk1eUw=="))).toBe(true);
      expect(frameHas(frame, reveal("3ai0H0xPVlFcV15LEVxQUg=="))).toBe(true);
      expect(frameHas(frame, "▸ Save")).toBe(true);
      expect(h.calls).toHaveLength(0);
      expect(h.factory.clients).toHaveLength(0);
    } finally {
      await h.setup.dispose();
    }
  });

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

  test(reveal("ekxcH0laTUhWTVlLH/y7UVtaTUpRWFpRH0pRWx9YVl1LH1tWWh9vTVBST0sSelZRWF5dWh9ZTVpW"), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "Temp", "geheim");
      await pressEscape(h.setup);
      expect(frameHas(h.frame(), "▸ Save")).toBe(false);
      expect(frameHas(h.frame(), "Temp")).toBe(false);

      await h.openCredentials();
      expect(frameHas(h.frame(), "Temp")).toBe(false);
      expect(frameHas(h.frame(), reveal("3aiwH0xPVlERW1of/YgfeFpRWk1eUw=="))).toBe(true);

      await pressEscape(h.setup);
      await h.submit("/help");
      expect(frameHas(h.frame(), "Setup: /auth")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("dFNWXFQfXkpZH1taUR93VlFIWlZMH11NVlxXSx9bWlEfe1ZeU1BYH15d"), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "Temp", "geheim");
      const hint = locateSpan(h.spans(), en["credentials.hint"]);
      await h.setup.mockMouse.click(hint.x, hint.y, 0);
      await wait(0);
      await h.setup.flush();
      expect(frameHas(h.frame(), "▸ Save")).toBe(false);
      expect(frameHas(h.frame(), "Credentials saved.")).toBe(false);

      await h.openCredentials();
      expect(frameHas(h.frame(), "Temp")).toBe(false);
      expect(h.calls).toHaveLength(0);
      expect(h.factory.clients).toHaveLength(0);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("U1paTVofeVpTW1pNH0haTVtaUR9JXlNWW1ZaTUsEH1j8g1NLVlhaH3pWUVheXVpRH1haU0taUR9Z/INNHxBTUFhWUQ=="), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      h.setup.mockInput.pressEnter();
      await h.setup.flush();
      expect(frameHas(h.frame(), "Enter your nickname.")).toBe(true);
      expect(h.calls).toHaveLength(0);

      await fillCredentials(h.setup, "Tester", "geheim");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      expect(frameHas(h.frame(), "Credentials saved.")).toBe(true);
      expect(h.calls).toHaveLength(0);

      await h.login();
      expect(h.calls).toHaveLength(1);
      expect(h.calls[0]!.user).toBe("Tester");
      expect(h.calls[0]!.password).toBe("geheim");
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("cVpLRUhaTVReSkxIXldTH09aTR9rXkxLXktKTR9IVk1bH0lQUR8QU1BYVlEfSVpNSFpRW1pL"), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      h.setup.mockInput.pressTab();
      h.setup.mockInput.pressTab();
      await h.setup.flush();
      h.setup.mockInput.pressArrow("right");
      await h.setup.flush();
      expect(frameHas(h.frame(), reveal("3aiwH0xPVlERW1of/Ygfek1QS1Zc"))).toBe(true);

      h.setup.mockInput.pressEnter();
      await h.setup.flush();
      await fillCredentials(h.setup, "Tester", "pw");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      expect(h.calls).toHaveLength(0);

      await h.login();
      expect(h.calls).toHaveLength(1);
      expect(h.calls[0]!.target.id).toBe("spin-erotic");
      expect(h.calls[0]!.user).toBe("Tester");
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("b15MTEhQTUsfXVNaVl1LH1JeTFRWWk1LH0pRWx9IVk1bH1FKTR9eUR8QU1BYVlEfXlNMH3RTXk1LWkdLH1haWFpdWlE="), async () => {
    const h = await renderApp();
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "Tester", "sup3r-s3cret");
      expect(h.frame()).not.toContain("sup3r-s3cret");
      expect(frameHas(h.frame(), "•".repeat(12))).toBe(true);

      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();
      expect(h.frame()).not.toContain("sup3r-s3cret");

      await h.login();
      expect(h.calls).toHaveLength(1);
      expect(h.calls[0]!.password).toBe("sup3r-s3cret");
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

  test(reveal("ekxcH11NVlxXSx9aVlFaH1NeSllaUVtaH35RUlpTW0pRWB9eXR9KUVsfVlhRUE1WWk1LH1teTB9MT/ybS1pNWh96TVhaXVFWTA=="), async () => {
    let resolveLogin!: (session: SpinSession) => void;
    const pending = new Promise<SpinSession>((resolve) => {
      resolveLogin = resolve;
    });
    let signal: AbortSignal | undefined;
    const h = await renderApp({
      loginFn: (options) => {
        signal = options.signal;
        return pending;
      },
    });
    try {
      await h.openCredentials();
      await fillCredentials(h.setup, "Tester", "pw");
      h.setup.mockInput.pressEnter();
      await wait(0);
      await h.setup.flush();

      await h.login();
      expect(h.calls).toHaveLength(1);
      expect(signal!.aborted).toBe(false);
      expect(frameHas(h.frame(), "Signing in…")).toBe(true);

      await pressEscape(h.setup);
      expect(signal!.aborted).toBe(true);
      const frame = h.frame();
      expect(frameHas(frame, "Signing in…")).toBe(false);
      expect(frameHas(frame, "Sign-in cancelled.")).toBe(true);

      resolveLogin(TEST_SESSION);
      await wait(0);
      await h.setup.flush();
      expect(h.factory.clients).toHaveLength(0);
    } finally {
      resolveLogin(TEST_SESSION);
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
}

async function renderChat(options: RenderChatOptions = {}) {
  const logoutUrls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (new URL(url).pathname === reveal("EFNQWFBKSw==")) {
      logoutUrls.push(url);
      return new Response(null, { status: 302 });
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
  const setup = await testRender(
    () => (
      <App
        client={harness.client}
        initialLocale={options.locale}
        settingsStore={settingsStore}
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
  test(reveal("elZRWF5dWllaU1sfU/ybTExLH1taUR98Sk1MUE0fSFpWXFcfXVNWUVRaUR9KUVsfXVNaUVtaSx9WV1EfUFdRWh95UFRKTB9eSkw="), async () => {
    const h = await renderChat({ room: null });
    try {
      const editor = h.setup.renderer.currentFocusedEditor;
      expect(editor).not.toBeNull();
      const cursorBackground = () => {
        const cursor = editor!.visualCursor;
        return cellBackgroundAt(
          h.spans(),
          Math.trunc(editor!.x) + cursor.visualCol,
          Math.trunc(editor!.y) + cursor.visualRow,
        );
      };
      const cursorColor = RGBA.fromHex(opencodeDark.accent[300]);
      const inputBackground = RGBA.fromHex(opencodeDark.background.raised);

      await h.settle();
      expect(cursorBackground().equals(cursorColor)).toBe(true);
      await waitUntil(
        h.setup,
        () => cursorBackground().equals(inputBackground),
        "Cursor wird beim Blinken nicht ausgeblendet",
      );
      await waitUntil(
        h.setup,
        () => cursorBackground().equals(cursorColor),
        "Cursor wird beim Blinken nicht wieder eingeblendet",
      );

      h.setup.renderer.emit("blur");
      await h.settle();
      expect(cursorBackground().equals(inputBackground)).toBe(true);
      await wait(CURSOR_BLINK_INTERVAL_MS + 60);
      await h.settle();
      expect(cursorBackground().equals(inputBackground)).toBe(true);

      h.setup.renderer.emit("focus");
      await h.settle();
      expect(cursorBackground().equals(cursorColor)).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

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

  test(reveal("ekxcH0xcV1NWWvygSx9RSk0fW15MH2lQTUxcV1NeWEwSb1BPSk8TH1teTB9R/JtcV0xLWh96TFwfU1paTUsfW1pRH3xQUk9QTFpN"), async () => {
    const h = await renderChat();
    try {
      await h.setup.mockInput.typeText("/zz");
      await h.settle();
      expect(frameHas(h.frame(), "No matching commands")).toBe(true);

      await pressEscape(h.setup);
      expect(frameHas(h.frame(), "No matching commands")).toBe(false);
      expect(frameHas(h.frame(), "/zz")).toBe(true);

      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(
        frameHas(h.frame(), "Unknown command: /zz. Type /help for a list."),
      ).toBe(true);

      await h.setup.mockInput.typeText("/");
      await h.settle();
      await pressEscape(h.setup);
      expect(frameHas(h.frame(), "Send an emote")).toBe(false);
      expect(frameHas(h.frame(), reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(false);

      await pressEscape(h.setup);
      expect(frameHas(h.frame(), reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(true);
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
      expect(frameHas(h.frame(), ":~/private/alice")).toBe(true);

      h.setup.mockInput.pressKey("\x1b[9;5u");
      await h.settle();
      expect(h.client.getState().activeView).toBeNull();
      expect(frameHas(h.frame(), ":~/console")).toBe(true);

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
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("bEteS0pMEndWUUhaVkxaH0xLWldaUR9NWlxXS0xd/INRW1ZYH1ZRH1taTR9zWlZMS1ofSlFbH0laTUxcV0hWUVtaUR9JUFEfTFpTXUxL"), async () => {
    const h = await renderChat();
    try {
      await h.submit("/zz");
      const message = "Unknown command: /zz. Type /help for a list.";
      expect(frameHas(h.frame(), message)).toBe(true);
      const start = locateSpan(h.spans(), message);
      expect(start.x + Bun.stringWidth(message)).toBe(99);

      await wait(4700);
      await h.settle();
      expect(frameHas(h.frame(), message)).toBe(false);
      expect(frameHas(h.frame(), en["connection.status.connected"])).toBe(true);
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

  test(reveal("EFFPH1NQWFZRH0VaVlhLH1pWUR9yUFteUx9SVksfVFNWXFRdXk1aUh9sT1BLVllGEnNWUVQ="), async () => {
    const authorizeUrl =
      "https://accounts.spotify.com/authorize?response_type=code&client_id=test-client&redirect_uri=https%3A%2F%2Fspotify.spinshell.xenoit.de%2Fcallback&state=state-123";
    const nowPlayingService: SpotifyNowPlayingService = {
      current: async () => null,
      login: (options) => {
        options?.onAuthorizeUrl?.(authorizeUrl);
        return new Promise<void>(() => {});
      },
      logout: async () => {},
    };
    const h = await renderChat({
      width: 80,
      height: 36,
      nowPlayingService,
    });
    try {
      await h.submit("/np login");
      const frame = h.frame();
      expect(boxHas(frame, en["spotify.login.title"])).toBe(true);
      expect(boxHas(frame, en["spotify.login.info"])).toBe(true);
      expect(boxHas(frame, authorizeUrl)).toBe(true);

      const hit = locateSpan(h.spans(), "accounts.spotify.com");
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      expect(h.openedUrls).toEqual([authorizeUrl]);

      await h.setup.mockInput.typeText("zzz");
      await h.settle();
      expect(frameHas(h.frame(), "zzz")).toBe(false);

      await pressEscape(h.setup);
      expect(boxHas(h.frame(), en["spotify.login.title"])).toBe(false);
      expect(frameHas(h.frame(), reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EFFPH1FKS0VLH1tWWh9sS15LSkxTWlZMS1ofUFdRWh9rTV5cVBJ7XktaUR9QW1pNH15US1ZJWh9+UUxWXFdL"), async () => {
    const noPlayback: SpotifyNowPlayingService = {
      current: async () => null,
      login: async () => {},
      logout: async () => {},
    };
    const inRoom = await renderChat({ nowPlayingService: noPlayback });
    try {
      await inRoom.submit("/np");
      expect(frameHas(inRoom.frame(), en["command.np.nothingPlaying"])).toBe(true);
      expect(inRoom.transport.sent).toEqual([]);
    } finally {
      await inRoom.setup.dispose();
    }

    const trackService: SpotifyNowPlayingService = {
      current: async () => ({ title: "Song", artist: "Artist", paused: false }),
      login: async () => {},
      logout: async () => {},
    };
    const noView = await renderChat({
      room: null,
      nowPlayingService: trackService,
    });
    try {
      await noView.submit("/np");
      expect(
        frameHas(noView.frame(), "Now playing: Song — Artist"),
      ).toBe(true);
      expect(noView.transport.sent).toEqual([]);
    } finally {
      await noView.setup.dispose();
    }
  });

  test(reveal("aVBNTFxXU/ybWFofTVpeWFZaTVpRH15KWR90U1ZcVB9KUVsfU15MTFpRH0xWXFcfT1pNH3dWUUhaVkwfXkpMXVNaUVtaUQ=="), async () => {
    const h = await renderChat({ room: null });
    try {
      await h.setup.mockInput.typeText("/");
      await h.settle();
      const row = locateExactSpan(h.spans(), "/join");
      await h.setup.mockMouse.click(row.x, row.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), en["suggestions.hint"])).toBe(false);
      expect(frameHas(h.frame(), en["command.join.desc"])).toBe(false);
      expect(frameHas(h.frame(), "/join")).toBe(true);
      expect(h.transport.sent).toEqual([]);

      for (let i = 0; i < 6; i += 1) h.setup.mockInput.pressBackspace();
      await h.setup.flush();
      await h.setup.mockInput.typeText("/");
      await h.settle();
      const hint = locateSpan(h.spans(), en["suggestions.hint"]);
      await h.setup.mockMouse.click(hint.x, hint.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), en["suggestions.hint"])).toBe(false);
      expect(frameHas(h.frame(), en["command.join.desc"])).toBe(false);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("b1laVlNLXkxLWlEf3bmuEN25rB9dU/ybS0taTVEfW0pNXFcfWFpMWlFbWktaH3FeXFdNVlxXS1pRH0pRWx9MS1pTU1pRH1taUR96UUtISk1ZH0hWWltaTR9XWk0="), async () => {
    const h = await renderChat();
    try {
      await h.submit("first message");
      await h.submit("second message");
      await h.setup.mockInput.typeText("draft");
      await h.settle();
      expect(frameHas(h.frame(), "draft")).toBe(true);

      h.setup.mockInput.pressArrow("up");
      await h.settle();
      expect(frameHas(h.frame(), "second message")).toBe(true);
      expect(frameHas(h.frame(), "draft")).toBe(false);

      h.setup.mockInput.pressArrow("up");
      await h.settle();
      expect(frameHas(h.frame(), "first message")).toBe(true);

      h.setup.mockInput.pressArrow("up");
      await h.settle();
      expect(frameHas(h.frame(), "first message")).toBe(true);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "second message")).toBe(true);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "draft")).toBe(true);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "draft")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("d1BSWhB6UVsfTE9NVlFYWlEfXVpWH1haWfyDU1NLWlIffFBST1BMWk0fVlIfa1pHSx9MS15LSx9WUh9rTV5RTFxNVk9L"), async () => {
    const h = await renderChat();
    try {
      await h.setup.mockInput.typeText("hello world");
      await h.settle();
      h.setup.mockInput.pressKey("\x1b[H");
      await h.setup.mockInput.typeText("X");
      await h.settle();
      expect(frameHas(h.frame(), "Xhello world")).toBe(true);

      h.setup.mockInput.pressKey("\x1b[F");
      await h.setup.mockInput.typeText("Y");
      await h.settle();
      expect(frameHas(h.frame(), "Xhello worldY")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });
});

describe(reveal("fFBRTFBTWg=="), () => {
  test(reveal("RVpWWEsfW15MH35sfHZ2EnNQWFAfSlFbH1n8m1NTSx9eSlkfTFxXUl5TWlEfa1pNUlZRXlNMH15KWR9bWlEffk9PEnFeUlpRH0VKTfyDXFQ="), async () => {
    const h = await renderChat({ room: null });
    try {
      const logo = buildConsoleLogo();
      const frame = h.frame();
      for (const row of logo.rows) {
        expect(frame).toContain(row.spans.map((span) => span.text).join(""));
      }
      expect(frameHas(frame, `v${packageJson.version}`)).toBe(false);
      expect(
        frameHas(frame, en["console.banner.greeting"].replace("{user}", "Tester")),
      ).toBe(true);
      expect(frameHas(frame, reveal("d1pTU1Afa1pMS1pNH/2IH0xPVlERW1o="))).toBe(false);
      expect(
        frameHas(frame, reveal("bVpLTVZaSVZRWB9MWkxMVlBRH3Z7H1lNUFIfSEhIEUxPVlERW1o=")),
      ).toBe(true);
      expect(frameHas(frame, en["sidebar.users"])).toBe(false);
      expect(frameHas(frame, en["sidebar.empty.users"])).toBe(false);
    } finally {
      await h.setup.dispose();
    }

    const narrow = await renderChat({ room: null, width: 58, height: 30 });
    try {
      const frame = narrow.frame();
      const firstRow = buildConsoleLogo().rows[0]!.spans
        .map((span) => span.text)
        .join("");
      expect(frame).not.toContain(firstRow);
      expect(frameHas(frame, en["app.name"])).toBe(true);
    } finally {
      await narrow.setup.dispose();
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
  test(reveal("bFZbWl1eTR9T/JtMTEsfTFZcVx9WUR9bWlEfelZRTEtaU1NKUVhaUR9RXlxXH1NWUVRMH0laTUxcV1ZaXVpRH0pRWx9IVk1bH1haTE9aVlxXWk1L"), async () => {
    const settingsStore = createMemorySettingsStore();
    const h = await renderChat({ width: 140, height: 36, settingsStore });
    try {
      expect(locateSpan(h.spans(), en["sidebar.rooms"]).x).toBeGreaterThan(70);

      await h.submit("/settings");
      for (let i = 0; i < 3; i += 1) {
        h.setup.mockInput.pressArrow("down");
        await h.settle();
      }
      expect(frameHas(h.frame(), "›Sidebar position‹Right›")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), "›Sidebar position‹Left›")).toBe(true);
      expect(settingsStore.get().profiles.tester?.sidebarPosition).toBe("left");

      await pressEscape(h.setup);
      expect(locateSpan(h.spans(), en["sidebar.rooms"]).x).toBeLessThan(70);
    } finally {
      await h.setup.dispose();
    }
  });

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

      const hit = locateSpan(h.spans(), reveal("HE5KVlpL"));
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

  test(reveal("bFZbWl1eTR9X/JtTSx9eU1NaH238m0pSWh9KUVsfe1ZeU1BYWh9MVlxXS11eTR9KUVsfVPyDTUVLH0VKWk1MSx9bVloffVpRSktFWk1TVkxLWg=="), async () => {
    const h = await renderChat({ width: 140, height: 40 });
    try {
      for (let i = 1; i <= 8; i += 1) {
        const name = `room${String(i).padStart(2, "0")}`;
        h.client.joinRoom(name);
        h.transport.joinAsSelf(name);
      }
      for (let i = 1; i <= 5; i += 1) {
        h.client.openDialog(`Dialog${String(i).padStart(2, "0")}`);
      }
      h.client.selectRoom("lobby");
      h.transport.roomUsers(
        "lobby",
        Array.from({ length: 15 }, (_, i) => ({
          nick: `User${String(i + 1).padStart(2, "0")}`,
          rights: 1,
          status: reveal("UgVZ"),
        })),
      );
      await h.settle();

      const frame = h.frame();
      expect(frameHas(frame, reveal("HE1QUFIPBw=="))).toBe(true);
      expect(frameHas(frame, "@dialog05")).toBe(true);
      expect(frameHas(frame, en["sidebar.users"])).toBe(true);
      expect(frameHas(frame, "User01")).toBe(true);
      expect(frameHas(frame, "User15")).toBe(false);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("b01QWVZTEnpWUUtNXlgf/IlZWVFaSx9bWlEfc1ZRVB9WUh9WUVVWRVZaTUtaUR99TVBITFpN"), async () => {
    const h = await renderChat({ width: 140, height: 36 });
    try {
      h.transport.roomUsers("lobby", [
        { nick: "Tester", rights: 17, status: reveal("UgVZ") },
        { nick: "Böb", rights: 3, status: reveal("UgVZ") },
      ]);
      await h.settle();

      await clickSidebarNick(h, "Böb");
      await clickExactText(h, "Profile...");
      expect(h.openedUrls).toEqual([
        reveal("V0tLT0wFEBBISEgRTE9WURFbWhBTUFhWURBMWktMWkxMVlBRAExaTExWUFECS1pMSxJMWkxMVlBREn59fA8ODQwLCgkIBwYES15NWFpLAhBXTxB9GnkJXRA="),
      ]);
      expect(frameHas(h.frame(), "Profile...")).toBe(false);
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

  test(reveal("cVZcVFleTV1aUR9YWlNLWlEfXkpcVx9Z/INNH3FWXFRMH1ZRH3VQVlESEHNaXklaEnpJWlFLTA=="), async () => {
    const customNick = "#123456";
    const settingsStore = createMemorySettingsStore({
      profiles: { tester: { colors: { "chat.nick": customNick } } },
    });
    const h = await renderChat({
      width: 140,
      height: 36,
      settingsStore,
    });
    try {
      h.transport.joinUser("lobby", "Alice", 3);
      h.transport.joinUser("lobby", "Bob", 4);
      await h.settle();
      h.transport.leaveUser("lobby", "Alice", reveal("fg=="));
      h.transport.leaveUser("lobby", "Bob", reveal("fg=="));
      await h.settle();

      const customRgba = RGBA.fromHex(customNick);
      const opRgba = RGBA.fromHex(opencodeDark.chat.nickOp);
      for (const fg of exactSpanForegrounds(h.spans(), "Alice")) {
        expect(fg.equals(customRgba)).toBe(true);
      }
      for (const fg of exactSpanForegrounds(h.spans(), "Bob")) {
        expect(fg.equals(opRgba)).toBe(true);
      }
      const nickSpans = h
        .spans()
        .lines.flatMap((line) => line.spans)
        .filter((span) => span.text.trim() === "Alice");
      expect(nickSpans.length).toBeGreaterThan(0);
      expect(
        nickSpans.every(
          (span) => (span.attributes & TextAttributes.BOLD) !== 0,
        ),
      ).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("ek1aVlhRVkwSa1pHS1leTV1aUR9Z/JtNXVpRH3VQVlESEx9zWl5JWhITH2xGTEtaUhIfSlFbH2heTVFKUVhMS1pHS1o="), async () => {
    const joinText = "#112233";
    const leaveText = "#445566";
    const systemText = "#778899";
    const warningText = "#aabbcc";
    const settingsStore = createMemorySettingsStore({
      profiles: {
        tester: {
          colors: {
            "chat.joinText": joinText,
            "chat.leaveText": leaveText,
            "chat.systemText": systemText,
            "chat.warningText": warningText,
          },
        },
      },
    });
    const h = await renderChat({ width: 140, height: 36, settingsStore });
    try {
      h.transport.joinUser("lobby", "Alice", 3);
      await h.settle();
      h.transport.leaveUser("lobby", "Alice", reveal("fg=="));
      await h.settle();
      h.transport.line(reveal("WFNQXV1GHH1QXRwOHA8cXkheRhwO"));
      await h.settle();
      h.transport.line(reveal("WFNQXV1GHHBPHAscDxxIXk1RHGtaTEtaTRxMS1BP"));
      await h.settle();

      const joinRgba = RGBA.fromHex(joinText);
      const leaveRgba = RGBA.fromHex(leaveText);
      const systemRgba = RGBA.fromHex(systemText);
      const warningRgba = RGBA.fromHex(warningText);
      for (const fg of exactSpanForegrounds(h.spans(), "joined the room.")) {
        expect(fg.equals(joinRgba)).toBe(true);
      }
      for (const fg of exactSpanForegrounds(h.spans(), "left the room.")) {
        expect(fg.equals(leaveRgba)).toBe(true);
      }
      for (const fg of exactSpanForegrounds(h.spans(), "is away.")) {
        expect(fg.equals(systemRgba)).toBe(true);
      }
      for (const fg of exactSpanForegrounds(h.spans(), "warned you: stop")) {
        expect(fg.equals(warningRgba)).toBe(true);
      }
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

  test(reveal("EFdaU08fRVpWWEsffVpZWldTWh9KUVsfTFxXU1Za/KBLH1JWSx96TFw="), async () => {
    const h = await renderChat();
    try {
      await h.submit("/help");
      let frame = h.frame();
      expect(frameHas(frame, "Slash commands")).toBe(true);
      expect(frameHas(frame, "/join")).toBe(true);
      expect(frameHas(frame, "Esc: close · Ctrl+P: command palette")).toBe(true);

      await pressEscape(h.setup);
      frame = h.frame();
      expect(frameHas(frame, "Slash commands")).toBe(false);
      expect(frameHas(frame, reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("UFdRWh97WkteXFcSeUpRVEtWUFEfWVpXU1pRH2tNWlFRWlESelZRS01eWB9KUVsfe1pLXlxXEndWUUhaVkw="), async () => {
    const h = await renderChat();
    try {
      await h.submit("/help");
      expect(frameHas(h.frame(), en["help.key.detach"])).toBe(false);
      await pressEscape(h.setup);
      await pressEscape(h.setup);
      expect(frameHas(h.frame(), en["clientMenu.title"])).toBe(true);
      expect(frameHas(h.frame(), en["clientMenu.detach"])).toBe(false);
      expect(frameHas(h.frame(), en["clientMenu.exit"])).toBe(true);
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
      const helpHint = locateSpan(h.spans(), en["help.hint"]);
      await h.setup.mockMouse.click(helpHint.x, helpHint.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), "Slash commands")).toBe(false);

      await h.submit("/session");
      const sessionHint = locateSpan(h.spans(), en["session.hint"]);
      await h.setup.mockMouse.click(sessionHint.x, sessionHint.y, 0);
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

  test(reveal("d1ZRS1pNWE1KUVsfU15aTExLH0xWXFcfVlEfW1pRH3leTV0SelZRTEtaU1NKUVhaUR9PWk0fd1pHEnpWUVheXVofXkpZH2xcV0heTUUfTFpLRVpR"), async () => {
    const settingsStore = createMemorySettingsStore();
    const sets: string[] = [];
    let current: string | null = null;
    const terminalBackground: TerminalBackgroundController = {
      get current() {
        return current;
      },
      set(color) {
        sets.push(color);
        current = color;
      },
      reset() {
        current = null;
      },
    };
    const h = await renderChat({
      width: 140,
      height: 40,
      settingsStore,
      terminalBackground,
    });
    try {
      await h.submit("/settings");
      await clickExactText(h, en["settings.tab.colors"]);
      const backgroundIndex = COLOR_SETTINGS.findIndex(
        (entry) => entry.id === "ui.background",
      );
      for (let i = 0; i < backgroundIndex; i += 1) {
        h.setup.mockInput.pressArrow("down");
        await h.settle();
      }
      expect(
        frameHas(h.frame(), en["settings.color.ui.background.desc"]),
      ).toBe(true);
      const hexHit = locateExactSpan(h.spans(), opencodeDark.background.base);
      await h.setup.mockMouse.click(hexHit.x, hexHit.y, 0);
      await h.settle();
      expect(frameHas(h.frame(), "Hex color for Background")).toBe(true);
      for (let i = 0; i < opencodeDark.background.base.length; i += 1) {
        h.setup.mockInput.pressBackspace();
      }
      await h.setup.mockInput.typeText("#000000");
      h.setup.mockInput.pressEnter();
      await h.settle();

      expect(settingsStore.get().profiles.tester?.colors).toEqual({
        "ui.background": "#000000",
      });
      expect(frameHas(h.frame(), "#000000")).toBe(true);
      expect(sets.at(-1)).toBe("#000000");
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("EExaS0tWUVhMH0VaVlhLH1tWWh96VlFMS1pTU0pRWFpRH0pRWx9MXFdTVlr8oEsfUlZLH3pMXA=="), async () => {
    const h = await renderChat();
    try {
      await h.submit("/settings");
      let frame = h.frame();
      expect(frameHas(frame, "Settings")).toBe(true);
      expect(frameHas(frame, "›Theme‹Dark›")).toBe(true);
      expect(frameHas(frame, "Language‹English›")).toBe(true);

      await pressEscape(h.setup);
      frame = h.frame();
      expect(frameHas(frame, "Settings")).toBe(false);
      expect(frameHas(frame, reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("ZVpWS0xPXlNLWh9T/JtMTEsfTFZcVx9WUR9bWlEfelZRTEtaU1NKUVhaUR9eSkxdU1pRW1pRH0pRWx9IVk1bH1haTE9aVlxXWk1L"), async () => {
    const settingsStore = createMemorySettingsStore();
    const h = await renderChat({ settingsStore });
    try {
      h.transport.say("lobby", "Alice", "hello world");
      await h.settle();
      const entry = h.client
        .getState()
        .rooms.lobby!.entries.find((item) => item.text === "hello world");
      expect(entry).toBeDefined();
      const stamp = `[${formatTime(entry!.ts)}]`;
      expect(frameHas(h.frame(), stamp)).toBe(true);

      await h.submit("/settings");
      for (let i = 0; i < 10; i += 1) {
        h.setup.mockInput.pressArrow("down");
        await h.settle();
      }
      expect(frameHas(h.frame(), "›Show timestamps‹On›")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), "›Show timestamps‹Off›")).toBe(true);
      expect(settingsStore.get().profiles.tester?.showTimestamps).toBe(false);

      await pressEscape(h.setup);
      const frame = h.frame();
      expect(frameHas(frame, "Show timestamps")).toBe(false);
      expect(frameHas(frame, stamp)).toBe(false);
      expect(frameHas(frame, "hello world")).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("fkheRhB9XlxUEnJaU1tKUVhaUR9TXkxMWlEfTFZcVx9WUR9bWlEfelZRTEtaU1NKUVhaUR9eXUxcV15TS1pRH0pRWx9IWk1bWlEfWFpMT1pWXFdaTUs="), async () => {
    const settingsStore = createMemorySettingsStore();
    const h = await renderChat({ settingsStore });
    try {
      h.transport.joinUser("lobby", "Bob");
      h.transport.line(reveal("WFNQXV1GHH1QXRwOHA8cXkheRhwO"));
      await h.settle();
      expect(frameHas(h.frame(), "[<Bob> is away.]")).toBe(true);

      await h.submit("/settings");
      for (let i = 0; i < 11; i += 1) {
        h.setup.mockInput.pressArrow("down");
        await h.settle();
      }
      expect(frameHas(h.frame(), "›Show away/back messages‹On›")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(frameHas(h.frame(), "›Show away/back messages‹Off›")).toBe(true);
      expect(settingsStore.get().profiles.tester?.showAwayBackMessages).toBe(
        false,
      );

      await pressEscape(h.setup);
      h.transport.line(reveal("WFNQXV1GHH1QXRwOHA8cXkheRhwP"));
      await h.settle();
      const frame = h.frame();
      expect(frameHas(frame, "[<Bob> is back.]")).toBe(false);
      expect(frameHas(frame, reveal("clpMTF5YWh8cU1BdXUbdv5k="))).toBe(true);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("a1pHS1lQTVJeS1ZaTUpRWB9YVlNLH1n8g00fcVZcVEwTH3xXXksTH31aUUpLRVpNU1ZMS1ofSlFbH3pWUVheXVofSlFbH0hWTVsfWFpMT1pWXFdaTUs="), async () => {
    const settingsStore = createMemorySettingsStore({
      profiles: {
        tester: {
          textFormatting: {
            nicknames: "italic",
            chat: "bold",
            userList: "italic",
            input: "bold",
          },
        },
      },
    });
    const h = await renderChat({ width: 140, height: 36, settingsStore });
    try {
      h.transport.joinUser("lobby", "Alice", 3);
      h.transport.say("lobby", "Alice", "hello world");
      await h.settle();
      await h.setup.mockInput.typeText("draft");
      await h.settle();

      const spans = h.spans().lines.flatMap((line) => line.spans);
      const spansWithText = (text: string) =>
        spans.filter((span) => span.text.trim() === text);
      const allHave = (
        items: typeof spans,
        attribute: (typeof TextAttributes)[keyof typeof TextAttributes],
      ) => items.length > 0 && items.every((span) => (span.attributes & attribute) !== 0);

      const messageSpans = spansWithText("hello world");
      expect(allHave(messageSpans, TextAttributes.BOLD)).toBe(true);
      expect(
        messageSpans.every((span) => (span.attributes & TextAttributes.ITALIC) === 0),
      ).toBe(true);
      expect(allHave(spansWithText("Alice"), TextAttributes.ITALIC)).toBe(true);
      expect(allHave(spansWithText("draft"), TextAttributes.BOLD)).toBe(true);

      for (let i = 0; i < 5; i += 1) h.setup.mockInput.pressBackspace();
      await h.settle();
      await h.submit("/settings");
      h.setup.mockInput.pressTab();
      await h.settle();
      h.setup.mockInput.pressTab();
      await h.settle();
      h.setup.mockInput.pressTab();
      await h.settle();
      expect(frameHas(h.frame(), "Formatting")).toBe(true);
      expect(frameHas(h.frame(), "Nicknames")).toBe(true);
      expect(frameHas(h.frame(), "Italic")).toBe(true);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "Chat text")).toBe(true);
      expect(frameHas(h.frame(), "Bold")).toBe(true);

      h.setup.mockInput.pressArrow("right");
      await h.settle();
      expect(settingsStore.get().profiles.tester?.textFormatting).toEqual({
        nicknames: "italic",
        chat: "italic",
        userList: "italic",
        input: "bold",
      });
      h.setup.mockInput.pressArrow("right");
      await h.settle();
      expect(settingsStore.get().profiles.tester?.textFormatting).toEqual({
        nicknames: "italic",
        userList: "italic",
        input: "bold",
      });
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("ek1I/JtXUUpRWFpRH1taTB9aVlhaUVpRH3FWXFRMH0haTVtaUR9XWk1JUE1YWldQXVpRH0pRWx9TXkxMWlEfTFZcVx9eXUxcV15TS1pR"), async () => {
    const h = await renderChat();
    try {
      h.transport.say("lobby", "Alice", "Hey Tester, kommst du?");
      h.transport.say("lobby", "Bob", "hello all");
      await h.settle();

      const mentionColor = RGBA.fromHex("#cd5c5c");
      expect(RGBA.fromHex(opencodeDark.chat.mention).equals(mentionColor)).toBe(
        true,
      );
      const mentionSpan = findSpan(h.spans(), "Hey Tester");
      const normalSpan = findSpan(h.spans(), "hello all");
      expect(mentionSpan.fg.equals(mentionColor)).toBe(true);
      expect((mentionSpan.attributes & TextAttributes.BOLD) !== 0).toBe(true);
      expect(mentionSpan.bg.equals(normalSpan.bg)).toBe(true);
      expect(normalSpan.fg.equals(mentionColor)).toBe(false);
      expect((normalSpan.attributes & TextAttributes.BOLD) === 0).toBe(true);

      await h.submit("/settings");
      for (let i = 0; i < 5; i++) h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "Highlight mentions")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      await pressEscape(h.setup);

      expect(frameHas(h.frame(), "Highlight mentions")).toBe(false);
      const disabledSpan = findSpan(h.spans(), "Hey Tester");
      expect(disabledSpan.fg.equals(normalSpan.fg)).toBe(true);
      expect((disabledSpan.attributes & TextAttributes.BOLD) === 0).toBe(true);
      expect(disabledSpan.bg.equals(normalSpan.bg)).toBe(true);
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

  test(reveal("EExaS0tWUVhMH0haUVtaSx9qT1teS1oSfFdaXFQTH29KWVlaTVhNWlFFWhMfa1pNUlZRXlNXVlFLWk1YTUpRWx9KUVsfeE1eWVZUT01QS1BUUFNTH15R"), async () => {
    const checks: number[] = [];
    const updateService: UpdateService = {
      check: async () => {
        checks.push(1);
        return null;
      },
      install: async () => {},
    };
    const sets: string[] = [];
    let resets = 0;
    let current: string | null = null;
    const terminalBackground: TerminalBackgroundController = {
      get current() {
        return current;
      },
      set(color) {
        sets.push(color);
        current = color;
      },
      reset() {
        resets += 1;
        current = null;
      },
    };
    const settingsStore = createMemorySettingsStore({
      profiles: {
        tester: { autoUpdateCheck: false, terminalBackground: false },
      },
    });
    const h = await renderChat({
      settingsStore,
      updateService,
      terminalBackground,
    });
    try {
      for (let i = 0; i < 300; i += 1) {
        h.transport.say("lobby", "Alice", `m${i}`);
      }
      await h.settle();
      expect(checks).toHaveLength(0);
      expect(sets).toHaveLength(0);
      expect(resets).toBeGreaterThan(0);

      await h.submit("/settings");
      for (let i = 0; i < 6; i += 1) h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "Auto-update check")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.autoUpdateCheck).toBe(true);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "Chat buffer limit")).toBe(true);
      h.setup.mockInput.pressArrow("left");
      await h.settle();
      expect(settingsStore.get().profiles.tester?.chatBufferLimit).toBe(250);
      expect(h.client.getState().rooms.lobby!.entries).toHaveLength(250);
      expect(h.client.getState().rooms.lobby!.entries.at(-1)?.text).toBe(
        "m299",
      );

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "Terminal background")).toBe(true);
      h.setup.mockInput.pressEnter();
      await h.settle();
      expect(settingsStore.get().profiles.tester?.terminalBackground).toBe(true);
      expect(sets.at(-1)).toBe(opencodeDark.background.base);

      h.setup.mockInput.pressArrow("down");
      await h.settle();
      expect(frameHas(h.frame(), "Graphics protocol")).toBe(true);
      expect(frameHas(h.frame(), "Auto")).toBe(true);
      h.setup.mockInput.pressArrow("right");
      await h.settle();
      expect(frameHas(h.frame(), "Sixel")).toBe(true);
      expect(settingsStore.get().profiles.tester?.imageProtocol).toBe("sixel");
      h.setup.mockInput.pressArrow("right");
      await h.settle();
      expect(frameHas(h.frame(), "Kitty")).toBe(true);
      expect(settingsStore.get().profiles.tester?.imageProtocol).toBe("kitty");
    } finally {
      await h.setup.dispose();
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

  test(reveal("W1ZaH1RKUkpTVlpNS1ofc1BYVlESeFpMXlJLRVpWSx9dU1pWXUsf/INdWk0fc1BYUEpLH0pRWx9xWkpMS15NSx9aTVdeU0taUQ=="), async () => {
    const base = (1 * 3600 + 2 * 60 + 3) * 1000;
    const store = createMemorySettingsStore({
      profiles: { tester: { loggedInMs: base } },
    });
    const first = await renderChat({ settingsStore: store, user: "Tester" });
    try {
      expect(first.frame()).toMatch(/\[01:02:0\d\]/);
      await wait(25);
      await first.submit(reveal("EFNQWFBKSw=="));
      const afterLogout = store.get().profiles.tester?.loggedInMs ?? 0;
      expect(afterLogout).toBeGreaterThan(base);
      expect(afterLogout).toBeLessThan(base + 10_000);
    } finally {
      await first.setup.dispose();
    }

    const restarted = await renderChat({ settingsStore: store, user: "Tester" });
    try {
      expect(restarted.frame()).toMatch(/\[01:02:0\d\]/);
      expect(restarted.frame()).not.toContain("[00:00:00]");
    } finally {
      await restarted.setup.dispose();
    }
  });
});


function findScrollBox(
  frame: { renderer: { root: unknown } },
  id: string,
): ScrollBoxRenderable {
  const root = frame.renderer.root as {
    findDescendantById?: (id: string) => unknown;
  };
  const node = root.findDescendantById?.(id);
  if (!(node instanceof ScrollBoxRenderable)) {
    throw new Error(`ScrollBox ${id} nicht gefunden`);
  }
  return node;
}

async function renderScrollChat() {
  const harness = createHarness();
  harness.client.joinRoom("lobby");
  harness.transport.joinAsSelf("lobby", 17);
  const users = Array.from({ length: 35 }, (_, i) => ({
    nick: `User${String(i + 1).padStart(2, "0")}`,
    rights: i === 0 ? 17 : 1,
    status: reveal("UgVZBU8="),
  }));
  harness.transport.roomUsers("lobby", users);
  for (let i = 1; i <= 60; i++) {
    harness.transport.say("lobby", "Alice", `message number ${i}`);
  }
  harness.transport.clearSent();

  const setup = await testRender(
    () => (
      <App
        client={harness.client}
        initialLocale="en"
        initialThemePreference="dark"
        settingsStore={createMemorySettingsStore()}
        updateService={null}
        onExit={() => {}}
      />
    ),
    { width: 100, height: 30, exitOnCtrlC: false },
  );

  const settle = async () => {
    await wait(0);
    await setup.flush();
    await setup.flush();
  };

  await settle();

  const transcript = () => findScrollBox(setup, "transcript-scroll");
  const usersBox = () => findScrollBox(setup, "sidebar-users-scroll");

  const wheel = async (
    x: number,
    y: number,
    direction: "up" | "down",
  ) => {
    await setup.mockMouse.moveTo(x, y);
    await setup.flush();
    await setup.mockMouse.scroll(x, y, direction);
    await settle();
  };

  return { setup, settle, transcript, usersBox, wheel };
}

describe(reveal("a01eUUxcTVZPSxJoWlxXTFpT"), () => {
  test(reveal("V/ybU0sfXVpMSlxXS1offFdeUVFaU0wfWFpSUEpRS1pLH0pRWx9NWlFbWk1LH0laTV1QTVhaUVofaVpNU/ybSllaH1pNTEsfXVpWUh9oWlxXTFpT"), async () => {
    const harness = createHarness();
    harness.client.joinRoom("lobby");
    harness.transport.joinAsSelf("lobby");
    harness.client.joinRoom("quiet");
    harness.transport.joinAsSelf("quiet");
    harness.transport.say("quiet", "Alice", "Alpha-Nachricht");
    harness.transport.say("lobby", "Bob", "Lobby-Nachricht");
    harness.client.selectRoom("lobby");
    harness.transport.clearSent();
    const setup = await testRender(
      () => (
        <App
          client={harness.client}
          initialLocale="en"
          initialThemePreference="dark"
          settingsStore={createMemorySettingsStore()}
          updateService={null}
          userInfoLoader={pendingUserInfoLoader}
          embedPreviewLoader={pendingEmbedPreviewLoader}
          embedArtworkLoader={pendingEmbedArtworkLoader}
          onExit={() => {}}
        />
      ),
      { width: 100, height: 30, exitOnCtrlC: false },
    );
    const settle = async () => {
      await wait(0);
      await setup.flush();
    };
    await settle();
    try {
      const transcript = () => findScrollBox(setup, "transcript-scroll");
      const texts = () => findTextRenderables(transcript());
      const hasText = (needle: string) =>
        texts().some((text) => text.plainText.includes(needle));

      expect(hasText("Lobby-Nachricht")).toBe(true);
      expect(hasText("Alpha-Nachricht")).toBe(false);
      expect(frameHas(setup.captureCharFrame(), "Lobby-Nachricht")).toBe(true);
      const lobbyText = texts().find((text) =>
        text.plainText.includes("Lobby-Nachricht"),
      );
      expect(lobbyText).toBeDefined();

      harness.client.selectRoom("quiet");
      await settle();
      expect(hasText("Alpha-Nachricht")).toBe(true);
      expect(frameHas(setup.captureCharFrame(), "Alpha-Nachricht")).toBe(true);
      expect(frameHas(setup.captureCharFrame(), "Lobby-Nachricht")).toBe(false);
      const quietText = texts().find((text) =>
        text.plainText.includes("Alpha-Nachricht"),
      );
      expect(quietText).toBeDefined();
      expect(texts().includes(lobbyText!)).toBe(true);
      const mountedNodes = countRenderables(transcript());

      harness.client.selectRoom("lobby");
      await settle();
      expect(frameHas(setup.captureCharFrame(), "Lobby-Nachricht")).toBe(true);
      expect(frameHas(setup.captureCharFrame(), "Alpha-Nachricht")).toBe(false);
      expect(texts().includes(lobbyText!)).toBe(true);
      expect(texts().includes(quietText!)).toBe(true);
      expect(countRenderables(transcript())).toBe(mountedNodes);

      harness.transport.say("quiet", "Alice", "Beta-Nachricht");
      await settle();
      expect(hasText("Beta-Nachricht")).toBe(false);
      expect(countRenderables(transcript())).toBe(mountedNodes);

      harness.client.selectRoom("quiet");
      await settle();
      expect(frameHas(setup.captureCharFrame(), "Beta-Nachricht")).toBe(true);
      expect(hasText("Beta-Nachricht")).toBe(true);
      expect(texts().includes(quietText!)).toBe(true);
      const afterNewMessage = countRenderables(transcript());
      expect(afterNewMessage).toBeGreaterThan(mountedNodes);

      for (let i = 0; i < 4; i += 1) {
        harness.client.selectRoom(i % 2 === 0 ? "lobby" : "quiet");
        await settle();
        expect(countRenderables(transcript())).toBe(afterNewMessage);
      }
      expect(texts().includes(lobbyText!)).toBe(true);
      expect(texts().includes(quietText!)).toBe(true);
    } finally {
      await setup.dispose();
    }
  });
});

describe(reveal("a01eUUxcTVZPSxJoVlFbUEhWUVg="), () => {
  test(reveal("TVpRW1pNSx9TXlFYWh9pWk1T/JtKWVofUUpNH15TTB9MVlxXS11eTVpMH3laUUxLWk0fUlZLH0pRSVpN/JtRW1pNS1pNH3haTF5SS1f8iVda"), async () => {
    const h = await renderChat();
    try {
      const transcript = () => findScrollBox(h.setup, "transcript-scroll");
      const texts = () => findTextRenderables(transcript());
      const hasText = (needle: string) =>
        texts().some((text) => text.plainText.includes(needle));
      const addBatch = (batch: number) => {
        for (let i = 0; i < 8; i += 1) {
          h.transport.say("lobby", "Alice", `b${batch}-m${i}`);
        }
        h.transport.say(
          "lobby",
          "Alice",
          `b${batch}-wrap ${"wort ".repeat(45)}`,
        );
        h.transport.emote("lobby", "Bob", `b${batch}-emote`);
        h.transport.say(
          "lobby",
          "Alice",
          `b${batch}-link https://youtu.be/dQw4w9WgXcQ`,
        );
      };

      for (let batch = 0; batch < 5; batch += 1) addBatch(batch);
      await h.settle();
      const baseHeight = transcript().scrollHeight;
      addBatch(5);
      await h.settle();
      const batchHeight = transcript().scrollHeight - baseHeight;
      expect(batchHeight).toBeGreaterThan(10);

      for (let batch = 6; batch < 12; batch += 1) addBatch(batch);
      await h.settle();
      const totalHeight = transcript().scrollHeight;
      expect(totalHeight).toBe(baseHeight + 7 * batchHeight);
      expect(hasText("b11-m7")).toBe(true);
      expect(hasText("b0-m0")).toBe(false);
      expect(frameHas(h.frame(), "b11-m7")).toBe(true);
      expect(texts().length).toBeLessThan(200);

      transcript().scrollTo(0);
      await h.settle();
      expect(hasText("b0-m0")).toBe(true);
      expect(frameHas(h.frame(), "b0-m0")).toBe(true);
      expect(hasText("b11-m7")).toBe(false);
      expect(transcript().scrollHeight).toBe(totalHeight);

      transcript().scrollTo(Infinity);
      await h.settle();
      expect(frameHas(h.frame(), "b11-m7")).toBe(true);
      expect(transcript().scrollHeight).toBe(totalHeight);

      h.transport.say("lobby", "Alice", "live-tail");
      await h.settle();
      expect(frameHas(h.frame(), "live-tail")).toBe(true);
      expect(transcript().scrollHeight).toBe(totalHeight + 1);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("V/ybU0sfSVpNXVBNWFpRWh9YTVD8oFofaVpNU/ybSllaH1ZSH3laUUxLWk0fSlFbH15US0peU1ZMVlpNSx9MVlofWk1MSx9dWlZSH2haXFdMWlM="), async () => {
    const harness = createHarness();
    for (const room of ["lobby", "quiet"]) {
      harness.client.joinRoom(room);
      harness.transport.joinAsSelf(room);
      for (let i = 0; i < 120; i += 1) {
        harness.transport.say(room, "Alice", `${room}-msg-${i}`);
      }
    }
    harness.client.selectRoom("lobby");
    harness.transport.clearSent();
    const setup = await testRender(
      () => (
        <App
          client={harness.client}
          initialLocale="en"
          initialThemePreference="dark"
          settingsStore={createMemorySettingsStore()}
          updateService={null}
          userInfoLoader={pendingUserInfoLoader}
          embedPreviewLoader={pendingEmbedPreviewLoader}
          embedArtworkLoader={pendingEmbedArtworkLoader}
          onExit={() => {}}
        />
      ),
      { width: 100, height: 30, exitOnCtrlC: false },
    );
    const settle = async () => {
      await wait(0);
      await setup.flush();
    };
    await settle();
    try {
      const transcript = () => findScrollBox(setup, "transcript-scroll");
      const texts = () => findTextRenderables(transcript());
      const hasText = (needle: string) =>
        texts().some((text) => text.plainText.includes(needle));

      expect(hasText("lobby-msg-119")).toBe(true);
      expect(hasText("lobby-msg-0")).toBe(false);
      expect(hasText("quiet-msg-119")).toBe(false);
      const lobbyNodes = countRenderables(transcript());

      harness.client.selectRoom("quiet");
      await settle();
      expect(frameHas(setup.captureCharFrame(), "quiet-msg-119")).toBe(true);
      expect(hasText("quiet-msg-0")).toBe(false);
      expect(hasText("lobby-msg-0")).toBe(false);
      const quietNodes = countRenderables(transcript());
      expect(quietNodes).toBeLessThan(lobbyNodes * 2 + 50);

      harness.client.selectRoom("lobby");
      await settle();
      expect(frameHas(setup.captureCharFrame(), "lobby-msg-119")).toBe(true);
      expect(hasText("lobby-msg-0")).toBe(false);

      harness.transport.say("quiet", "Alice", "quiet-neu");
      await settle();
      expect(hasText("quiet-neu")).toBe(false);
      expect(countRenderables(transcript())).toBe(quietNodes);

      harness.client.selectRoom("quiet");
      await settle();
      expect(frameHas(setup.captureCharFrame(), "quiet-neu")).toBe(true);
      expect(hasText("quiet-msg-0")).toBe(false);
    } finally {
      await setup.dispose();
    }
  });
});

describe(reveal("bFxNUFNTWlE="), () => {
  test(reveal("cl5KTE1eWx9MXE1QU1NLH1FKTR9bWlEffVpNWlZcVx9KUUtaTR9bWlIfcl5KTEVaVlhaTQ=="), async () => {
    const h = await renderScrollChat();
    try {
      const transcript = h.transcript();
      const users = h.usersBox();

      const transcriptStart = transcript.scrollTop;
      expect(transcriptStart).toBeGreaterThan(0);
      expect(users.scrollTop).toBe(0);

      await h.wheel(
        transcript.x + 10,
        transcript.y + Math.floor(transcript.height / 2),
        "up",
      );
      const transcriptAfterWheel = transcript.scrollTop;
      expect(transcriptAfterWheel).toBeLessThan(transcriptStart);
      expect(users.scrollTop).toBe(0);

      await h.wheel(
        users.x + 5,
        users.y + Math.floor(users.height / 2),
        "down",
      );
      expect(users.scrollTop).toBeGreaterThan(0);
      expect(transcript.scrollTop).toBe(transcriptAfterWheel);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("UFlZWlFaTB9wSVpNU15GH11TUFxUVlpNSx9bXkwfcl5KTE1eWx9bWk0fW15NSlFLWk1TVlpYWlFbWlEfflFMVlxXSw=="), async () => {
    const h = await renderScrollChat();
    try {
      const transcript = h.transcript();
      const start = transcript.scrollTop;

      await h.setup.mockInput.typeText("/help");
      await h.setup.flush();
      h.setup.mockInput.pressEnter();
      await h.settle();

      await h.wheel(2, 8, "up");
      expect(transcript.scrollTop).toBe(start);

      await pressEscape(h.setup);
      await h.settle();
      await h.wheel(2, 8, "up");
      expect(transcript.scrollTop).toBeLessThan(start);
    } finally {
      await h.setup.dispose();
    }
  });
});


function youtubeLink(input = "https://youtu.be/dQw4w9WgXcQ"): EmbedLink {
  const link = parseYouTubeEmbedLink(input);
  if (!link) throw new Error(`YouTube-Testlink ungültig: ${input}`);
  return link;
}

function spotifyLink(input = "https://open.spotify.com/track/abc123"): EmbedLink {
  const link = parseSpotifyEmbedLink(input);
  if (!link) throw new Error(`Spotify-Testlink ungültig: ${input}`);
  return link;
}

const YOUTUBE_PREVIEW: YouTubePreview = {
  provider: "youtube",
  videoId: "dQw4w9WgXcQ",
  title: "Testvideo",
  author: "Testkanal",
  thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  url: youtubeLink().url,
  embedUrl: youtubeLink().embedUrl,
};

interface RenderEmbedsOptions {
  embedPreviewLoader?: EmbedPreviewLoader;
  embedArtworkLoader?: EmbedArtworkLoader;
  settingsStore?: MemorySettingsStore;
  prepare?: (transport: ReturnType<typeof createHarness>["transport"]) => void;
}

async function renderEmbeds(options: RenderEmbedsOptions = {}) {
  const harness = createHarness();
  harness.client.joinRoom("lobby");
  harness.transport.joinAsSelf("lobby");
  harness.transport.clearSent();
  options.prepare?.(harness.transport);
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
        settingsStore={
          options.settingsStore ?? createMemorySettingsStore()
        }
        updateService={null}
        userInfoLoader={pendingUserInfoLoader}
        embedPreviewLoader={
          options.embedPreviewLoader ?? pendingEmbedPreviewLoader
        }
        embedArtworkLoader={
          options.embedArtworkLoader ?? pendingEmbedArtworkLoader
        }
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

  test(reveal("U/ybW0sfSlFbH1pRS1P8m1tLH3pSXVpbTB9eSvygWk1XXlNdH1taTB9rTV5RTFxNVk9LEmlWWkhPUE1LTA=="), async () => {
    const previewCalls: string[] = [];
    const artworkCalls: string[] = [];
    const tinyPng = Uint8Array.from(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
        "base64",
      ),
    );
    const h = await renderEmbeds({
      embedPreviewLoader: async (link) => {
        previewCalls.push(link.url);
        return YOUTUBE_PREVIEW;
      },
      embedArtworkLoader: async (url) => {
        artworkCalls.push(url);
        return tinyPng;
      },
      prepare: (transport) => {
        transport.say("lobby", "Alice", "Alt https://youtu.be/dQw4w9WgXcQ");
        for (let i = 0; i < 100; i++) {
          transport.say("lobby", "Bob", `Füllermeldung ${i}`);
        }
      },
    });
    try {
      await h.settle();
      const transcript = () =>
        findScrollBox(h.setup, "transcript-scroll");
      expect(transcript().scrollTop).toBeGreaterThan(0);
      expect(previewCalls).toEqual([]);
      expect(artworkCalls).toEqual([]);

      transcript().scrollTo(0);
      await h.settle();
      await waitUntil(
        h.setup,
        () =>
          previewCalls.length === 1 &&
          artworkCalls.length === 1 &&
          frameHas(h.frame(), "Testvideo") &&
          findRenderablesById(h.setup.renderer.root, "embed-artwork-image")
            .length === 1,
        "Embeds wurden beim Hereinscrollen nicht geladen",
      );
      const contentHeight = transcript().scrollHeight;

      transcript().scrollTo(transcript().scrollHeight);
      await h.settle();
      await waitUntil(
        h.setup,
        () =>
          findRenderablesById(h.setup.renderer.root, "embed-artwork-image")
            .length === 0,
        "Artwork wurde außerhalb des Viewports nicht entladen",
      );
      expect(transcript().scrollHeight).toBe(contentHeight);
      expect(previewCalls).toHaveLength(1);
      expect(artworkCalls).toHaveLength(1);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("eE1eWVZUT01QS1BUUFNTH1hWU0sfWfyDTR96Ul1aWxJ9VlNbWk0fSlFbHwVMUlZTWgUfXVNaVl1LH2taR0s="), async () => {
    const tinyPng = Uint8Array.from(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
        "base64",
      ),
    );
    const h = await renderEmbeds({
      settingsStore: createMemorySettingsStore({
        profiles: { tester: { imageProtocol: "kitty" } },
      }),
      embedPreviewLoader: async () => YOUTUBE_PREVIEW,
      embedArtworkLoader: async () => tinyPng,
      prepare: (transport) => {
        transport.say(
          "lobby",
          "Alice",
          "Hi :smile: https://youtu.be/dQw4w9WgXcQ",
        );
      },
    });
    try {
      await waitUntil(
        h.setup,
        () =>
          findImageRenderables(h.setup.renderer.root).length === 1 &&
          frameHas(h.frame(), "Testvideo"),
        "Embed-Bild wurde nicht gerendert",
      );
      expect(frameHas(h.frame(), ":smile:")).toBe(true);
      const images = findImageRenderables(h.setup.renderer.root);
      expect(images.map((image) => image.protocol)).toEqual(["kitty"]);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("RVpWWEsfWFpTXltaUVofZlBKa0pdWhJyWkteW15LWlETH0taVlNLH1taUR98XlxXWh9KUVsfVlhRUE1WWk1LH3lNWlJbU1ZRVEw="), async () => {
    const previewCalls: string[] = [];
    const artworkCalls: string[] = [];
    const previewLoader: EmbedPreviewLoader = async (link) => {
      previewCalls.push(link.url);
      return YOUTUBE_PREVIEW;
    };
    const artworkLoader: EmbedArtworkLoader = (url) => {
      artworkCalls.push(url);
      return new Promise<Uint8Array>(() => {});
    };
    const h = await renderEmbeds({
      embedPreviewLoader: previewLoader,
      embedArtworkLoader: artworkLoader,
    });
    try {
      h.transport.say(
        "lobby",
        "Alice",
        "Kein Link https://example.com/page und https://notyoutube.com/watch?v=dQw4w9WgXcQ",
      );
      await h.settle();
      expect(
        findRenderablesById(h.setup.renderer.root, "embed-card"),
      ).toHaveLength(0);
      expect(previewCalls).toEqual([]);

      h.transport.say(
        "lobby",
        "Alice",
        "Siehe https://youtu.be/dQw4w9WgXcQ",
      );
      h.transport.say(
        "lobby",
        "Bob",
        "Nochmal https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3",
      );
      await h.settle();
      await waitUntil(
        h.setup,
        () =>
          frameHas(h.frame(), "Testvideo") &&
          artworkCalls.length === 1,
        "Vorschau wurde nicht gerendert",
      );

      expect(previewCalls).toEqual([
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      ]);
      expect(artworkCalls).toEqual([
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      ]);
      expect(frameHas(h.frame(), "Testkanal")).toBe(true);
      expect(
        findRenderablesById(h.setup.renderer.root, "embed-card"),
      ).toHaveLength(2);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("RVpWWEsfXVpWH3laV1NaTVEfWlZRWh95XlNTXV5cVBJ0Xk1LWhMfW1ZaH0haVktaTVdWUR9bWlEfc1ZRVB/8iVlZUVpL"), async () => {
    const previewCalls: string[] = [];
    let artworkCalls = 0;
    const previewLoader: EmbedPreviewLoader = async (link) => {
      previewCalls.push(link.url);
      throw new EmbedPreviewError("rate-limited", { httpStatus: 429 });
    };
    const artworkLoader: EmbedArtworkLoader = async () => {
      artworkCalls += 1;
      return Uint8Array.from([1, 2, 3]);
    };
    const h = await renderEmbeds({
      embedPreviewLoader: previewLoader,
      embedArtworkLoader: artworkLoader,
    });
    try {
      h.transport.say(
        "lobby",
        "Alice",
        "Video https://youtu.be/dQw4w9WgXcQ",
      );
      await h.settle();
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Preview not available"),
        "Fallback-Karte wurde nicht gerendert",
      );

      expect(previewCalls).toEqual([
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      ]);
      expect(artworkCalls).toBe(0);

      const hit = locateSpan(h.spans(), "Preview not available");
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      expect(h.openedUrls).toEqual([
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      ]);
      expect(previewCalls).toHaveLength(1);
      expect(artworkCalls).toBe(0);
    } finally {
      await h.setup.dispose();
    }
  });

  test(reveal("RVpWWEsfWlZRWh9sT1BLVllGEmlQTUxcV15KH0pRWx/8iVlZUVpLH09aTR90U1ZcVB9bVlofVF5RUFFWTFxXWh9qbXM="), async () => {
    const previewLoader: EmbedPreviewLoader = async (link) => {
      if (link.provider !== "spotify") throw new Error("unerwartet");
      return {
        provider: "spotify",
        type: link.type,
        id: link.id,
        title: "Songtitel",
        artist: "Künstler",
        album: "Albumtitel",
        durationMs: 225_000,
        artworkUrl: "",
        url: link.url,
        embedUrl: link.embedUrl,
      } satisfies SpotifyPreview;
    };
    const h = await renderEmbeds({ embedPreviewLoader: previewLoader });
    try {
      h.transport.say(
        "lobby",
        "Alice",
        "Song https://open.spotify.com/intl-de/track/abc123?si=xyz",
      );
      await h.settle();
      await waitUntil(
        h.setup,
        () => frameHas(h.frame(), "Songtitel"),
        "Spotify-Vorschau wurde nicht gerendert",
      );

      const frame = h.frame();
      expect(frameHas(frame, "Spotify")).toBe(true);
      expect(frameHas(frame, "Track")).toBe(true);
      expect(frameHas(frame, "Künstler")).toBe(true);

      const hit = locateSpan(h.spans(), "Songtitel");
      await h.setup.mockMouse.click(hit.x, hit.y, 0);
      await h.settle();
      expect(h.openedUrls).toEqual([
        "https://open.spotify.com/track/abc123",
      ]);
      expect(spotifyLink().url).toBe("https://open.spotify.com/track/abc123");
    } finally {
      await h.setup.dispose();
    }
  });
});

describe(reveal("e1ZeU1BYT01QWVZT"), () => {
  test(reveal("b01QWVZTXVZTWx9RSktFSx9MS15RW15NW1L8m/ygVlgffkpLUA=="), async () => {
    const originalFetch = globalThis.fetch;
    const tinyPng = Uint8Array.from(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
        "base64",
      ),
    );
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      expect(url).toBe("https://cdn.example.com/alice.png");
      return new Response(tinyPng, {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    }) as unknown as typeof fetch;
    const imageEvents = { on: () => {}, off: () => {} };
    let setup: Setup | undefined;
    try {
      setup = await testRender(
        () => (
          <ThemeProvider theme={opencodeDark}>
            <DialogProfile
              state={{
                status: "loaded",
                nick: "Alice",
                info: {
                  login: "Alice",
                  firstname: "",
                  registered: 0,
                  id: 1,
                  age: 0,
                  sex: 0,
                  underage: 0,
                  online: 1,
                  nofake: 0,
                  single: 0,
                  notes: 0,
                  location: "",
                  lastlogin: "",
                  photourl: "",
                  fullphoto: "https://cdn.example.com/alice.png",
                  created: "",
                  aim: "",
                },
              }}
              width={28}
              imageEvents={imageEvents}
            />
          </ThemeProvider>
        ),
        { width: 80, height: 24, exitOnCtrlC: false },
      );
      await wait(0);
      await setup.flush();
      await waitUntil(
        setup,
        () =>
          findRenderablesById(
            setup!.renderer.root,
            "sidebar-profile-photo",
          ).length === 1,
        "Profilbild wurde nicht gerendert",
      );
      const photo = findRenderablesById(
        setup.renderer.root,
        "sidebar-profile-photo",
      )[0] as ImageRenderable;
      expect(photo.protocol).toBe("auto");
    } finally {
      globalThis.fetch = originalFetch;
      await setup?.dispose();
    }
  });

  test(reveal("b01QWVZTXVZTWx9NWkxaTUlWWk1LH09eTExaUVsfRUpNH31WU1tYTVBaTExaH29TXktFH1lKWk0fW1ZaH3leVEtaUQ=="), async () => {
    const originalFetch = globalThis.fetch;
    const widePng = Uint8Array.from(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAACgAAAAICAYAAACLUr1bAAAAIklEQVR4nGM4kWL0fzBjhoF2wKgDR0NwoNPYaBo8QeMQBACdmvRfYiLnAgAAAABJRU5ErkJggg==",
        "base64",
      ),
    );
    let resolvePhoto!: (response: Response) => void;
    globalThis.fetch = (() =>
      new Promise<Response>((resolve) => {
        resolvePhoto = resolve;
      })) as unknown as typeof fetch;
    const imageEvents = { on: () => {}, off: () => {} };
    let setup: Setup | undefined;
    try {
      setup = await testRender(
        () => (
          <ThemeProvider theme={opencodeDark}>
            <DialogProfile
              state={{
                status: "loaded",
                nick: "Alice",
                info: {
                  login: "Alice",
                  firstname: "",
                  registered: 0,
                  id: 1,
                  age: 0,
                  sex: 0,
                  underage: 0,
                  online: 1,
                  nofake: 0,
                  single: 0,
                  notes: 0,
                  location: "",
                  lastlogin: "",
                  photourl: "",
                  fullphoto: "https://cdn.example.com/alice.png",
                  created: "",
                  aim: "",
                },
              }}
              width={28}
              imageEvents={imageEvents}
            />
          </ThemeProvider>
        ),
        { width: 80, height: 24, exitOnCtrlC: false },
      );
      await wait(0);
      await setup.flush();
      const loadingFrame = setup.captureSpans();
      const loadingPhoto = locateSpan(
        loadingFrame,
        en["dialog.profile.photoLoading"],
      );
      const loadingFact = locateSpan(loadingFrame, en["dialog.profile.online"]);
      expect(loadingFact.y).toBe(profilePhotoSize(28).height + 1);
      expect(loadingFact.y).toBeGreaterThan(loadingPhoto.y);

      resolvePhoto(
        new Response(widePng, {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
      );
      await waitUntil(
        setup,
        () => {
          const photo = findRenderablesById(
            setup!.renderer.root,
            "sidebar-profile-photo",
          )[0];
          return photo !== undefined && photo.height === 3;
        },
        "Profilbild wurde nicht in der angepassten Groesse gerendert",
      );
      const photo = findRenderablesById(
        setup.renderer.root,
        "sidebar-profile-photo",
      )[0]!;
      const fact = locateSpan(setup.captureSpans(), en["dialog.profile.online"]);
      expect(photo.width).toBe(28);
      expect(photo.height).toBe(3);
      expect(photo.parent?.height).toBe(3);
      expect(fact.y).toBeGreaterThanOrEqual(photo.y + photo.height);
    } finally {
      globalThis.fetch = originalFetch;
      await setup?.dispose();
    }
  });
});
