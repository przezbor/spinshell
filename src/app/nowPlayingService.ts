// now-playing-quellen kombinieren: lokal laufende system-medien (z. b. youtube im
// browser) haben vorrang, wenn sie gerade spielen; sonst entscheidet die spotify-api.
// login/logout betreffen weiterhin nur spotify.

import type { SystemMediaNowPlaying } from "../media/systemNowPlaying";
import {
  SpotifyNowPlayingError,
  type SpotifyNowPlaying,
  type SpotifyNowPlayingService,
} from "../spotify/nowPlaying";

export interface NowPlayingSources {
  system: SystemMediaNowPlaying;
  spotify: SpotifyNowPlayingService;
}

export function createCombinedNowPlayingService(
  sources: NowPlayingSources,
): SpotifyNowPlayingService {
  const { system, spotify } = sources;
  return {
    async current(options = {}) {
      const signal = options.signal;
      let local: SpotifyNowPlaying | null = null;
      try {
        local = await system.current({ signal });
      } catch {
        if (signal?.aborted) throw new SpotifyNowPlayingError("aborted");
        local = null;
      }
      if (local && !local.paused) return local;
      try {
        const remote = await spotify.current(options);
        if (remote) return remote;
        return local;
      } catch (error) {
        if (local && !signal?.aborted) return local;
        throw error;
      }
    },
    login(options) {
      return spotify.login(options);
    },
    logout() {
      return spotify.logout();
    },
  };
}
