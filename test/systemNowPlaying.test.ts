import { describe, expect, test } from "bun:test";
import { createCombinedNowPlayingService } from "../src/app/nowPlayingService";
import {
  createSystemNowPlaying,
  type SystemMediaCommandRunner,
} from "../src/media/systemNowPlaying";
import {
  SpotifyNowPlayingError,
  type SpotifyNowPlayingService,
} from "../src/spotify/nowPlaying";

describe("system now playing", () => {
  test("reads windows smtc and prefers the playing session", async () => {
    const calls: Array<{ command: string; args: readonly string[] }> = [];
    const runner: SystemMediaCommandRunner = async (command, args) => {
      calls.push({ command, args });
      return JSON.stringify([
        {
          title: "Paused Video - YouTube",
          artist: "Channel",
          playing: false,
          appId: "Chrome",
        },
        {
          title: "Song - YouTube Music",
          artist: "",
          playing: true,
          appId: "msedge",
        },
      ]);
    };
    const system = createSystemNowPlaying({ platform: "win32", runner });
    expect(await system.current()).toEqual({
      title: "Song",
      artist: "",
      paused: false,
    });
    expect(calls[0]?.command).toBe("powershell.exe");
  });

  test("reads linux mpris via playerctl and falls back to null on errors", async () => {
    const runner: SystemMediaCommandRunner = async (command, args) => {
      const joined = args.join(" ");
      if (command !== "playerctl") throw new Error("missing");
      if (joined === "-l") return "chromium.instance1\nspotify\n";
      if (joined === "-p chromium.instance1 status") return "Paused\n";
      if (joined === "-p chromium.instance1 metadata --format {{artist}}\t{{title}}") {
        return "Channel\tVideo - YouTube\n";
      }
      if (joined === "-p spotify status") return "Stopped\n";
      return "";
    };
    const system = createSystemNowPlaying({ platform: "linux", runner });
    expect(await system.current()).toEqual({
      title: "Video",
      artist: "Channel",
      paused: true,
    });

    const missing = createSystemNowPlaying({
      platform: "linux",
      runner: async () => {
        throw new Error("missing");
      },
    });
    expect(await missing.current()).toBeNull();
  });
});

describe("combined now playing", () => {
  const spotifyService = (
    current: SpotifyNowPlayingService["current"],
  ): SpotifyNowPlayingService => ({
    current,
    login: async () => {},
    logout: async () => {},
  });

  test("prefers playing local playback and falls back to spotify", async () => {
    let spotifyCalls = 0;
    const playingLocal = createCombinedNowPlayingService({
      system: {
        current: async () => ({ title: "Video", artist: "Channel", paused: false }),
      },
      spotify: spotifyService(async () => {
        spotifyCalls += 1;
        return { title: "Song", artist: "Artist", paused: false };
      }),
    });
    expect(await playingLocal.current()).toEqual({
      title: "Video",
      artist: "Channel",
      paused: false,
    });
    expect(spotifyCalls).toBe(0);

    const pausedLocal = createCombinedNowPlayingService({
      system: {
        current: async () => ({ title: "Video", artist: "", paused: true }),
      },
      spotify: spotifyService(async () => ({
        title: "Song",
        artist: "Artist",
        paused: false,
      })),
    });
    expect(await pausedLocal.current()).toEqual({
      title: "Song",
      artist: "Artist",
      paused: false,
    });

    const localWithoutSpotify = createCombinedNowPlayingService({
      system: {
        current: async () => ({ title: "Video", artist: "", paused: true }),
      },
      spotify: spotifyService(async () => {
        throw new SpotifyNowPlayingError("not-authenticated");
      }),
    });
    expect(await localWithoutSpotify.current()).toEqual({
      title: "Video",
      artist: "",
      paused: true,
    });

    const unavailable = createCombinedNowPlayingService({
      system: {
        current: async () => {
          throw new Error("unavailable");
        },
      },
      spotify: spotifyService(async () => ({
        title: "Song",
        artist: "Artist",
        paused: false,
      })),
    });
    expect(await unavailable.current()).toEqual({
      title: "Song",
      artist: "Artist",
      paused: false,
    });

    const nothing = createCombinedNowPlayingService({
      system: { current: async () => null },
      spotify: spotifyService(async () => {
        throw new SpotifyNowPlayingError("not-authenticated");
      }),
    });
    await expect(nothing.current()).rejects.toBeInstanceOf(
      SpotifyNowPlayingError,
    );
  });
});
