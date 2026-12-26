# spinshell

**English** | [Deutsch](README.de.md)

Terminal chat client for Spinchat (`spin.de` General, `spin.de` Erotic and `spinchat.com`), built with OpenTUI, SolidJS, TypeScript and Bun.

Purely local TUI app for chat rooms, private conversations, user lists, moderation, smileys, profiles, themes and German/English. Version `1.2.0`.

> **Unofficial community project:** spinshell is an independent, unofficial third-party client and community project by xeno. It is not affiliated with, endorsed by, or connected to spin.de, Spin AG, or spinchat.com.

The complete corresponding source code is hosted in this public repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); every release also includes a source package as `spinshell-<version>-source.tar.gz`.

## Requirements

- Bun ≥ 1.4.5 (development and build only)
- Terminal with Unicode and color support
- Spinchat account
- For `/np`: connect a Spotify account via `/np login`; the client ID is embedded in the build (when running from source via `SPOTIFY_CLIENT_ID`/`.env`; can optionally be overridden at runtime)

## Development

```bash
bun install
bun run start      # start the TUI
bun run typecheck
bun test
```

## Build & Installation

```bash
bun run build -- --all   # windows-x64, linux-x64, linux-arm64
```

The Windows installer requires Inno Setup 6 (`winget install --id JRSoftware.InnoSetup -e` or set `INNO_SETUP_ISCC`). Output is placed under `dist/<platform>/`.

`SPOTIFY_CLIENT_ID` from the build environment (Bun also loads `.env`) is embedded into the binary as the author's client ID; without a value the build warns and `/np` remains unconfigured. The Spotify app requires the redirect URI `http://127.0.0.1:8888/callback` (overridable via `SPOTIFY_REDIRECT_URI`). At runtime, a set `SPOTIFY_CLIENT_ID` takes precedence over the embedded ID.

- **Windows:** `spinshell-1.2.0-windows-x64-setup.exe` installs per user to `%LOCALAPPDATA%\Programs\spinshell` and adds `spinshell` to PATH.
- **Linux:** `./spinshell --install` (or `./install.sh`) copies the binary to `~/.local/bin/spinshell`.
- Start: `spinshell` (log in via `/auth` and `/login`).

## Usage (excerpt)

- `/auth` configure credentials, `/login` log in, `/settings` (also available on the start screen before login), `/help` show commands
- `/join <room>`, `/channels` browse channels and join one, `/msg <nick> [text]`, `/settings`, `/theme`, `/lang`, `/update`, `/quit`
- `/settings`: graphics protocol for images and GIFs selectable (Sixel, Kitty, iTerm2 – each without fallback to other protocols), text formatting (normal, bold, italic) for nicknames, chat, user list and input field, time column in chat messages toggleable, sidebar position (right or left) selectable (saved per profile); animated Spin.de smileys are played frame by frame
- `/settings` → **Privacy**: conversation acceptance (all, no new, friends only, friends and channel), conversation limit, rejection notice and automatic join/leave, warning and away messages; the automatic away reply uses the Goofy placeholders (e.g. `@away@`) and is sent to incoming conversations while away is active
- `Ctrl+P` command palette, `Ctrl+B` sidebar, `Esc` close overlay, `Ctrl+C` quit
- `Ctrl+A`, then `D` (or `Ctrl+D`) detaches the TUI from the background daemon without logging out the session; `spinshell --continue` (short form `--c` or `-c`) reconnects to a running session (rooms, conversations and history are preserved)
- If background sessions already exist, `spinshell` shows a status report with session list and selection hint in the terminal instead of the start screen, like `spinshell daemon status`, and exits
- `/quit`, `/exit`, `Ctrl+C` and process signals log out the own session and close the data stream; the background daemon exits only when no further sessions or TUIs are running

## Background Session (Detach/Reattach)

`spinshell` starts a local background daemon by default that keeps sessions and chat connections alive; each TUI connects to at most one session via local IPC (Unix socket or Windows named pipe). `Ctrl+A, D` and closing the terminal (SIGHUP) only detach the UI; the session keeps running. Multiple instances and sessions can run in parallel: as long as no session exists, a normal start opens a new instance at the start screen (multiple times as well, so that multiple sessions can be created by logging in); if sessions already exist, `spinshell` only prints the status report including session list and selection hint in the terminal and exits. An old TUI still connected to the same session (e.g. after an aborted SSH connection) is disconnected and replaced by the new one when taking over. The daemon can be controlled explicitly:

- `spinshell daemon start` starts it in the background (if one is already running, it stays unchanged)
- `spinshell daemon stop` stops it along with all sessions and disconnects all TUIs
- `spinshell daemon restart` restarts it
- `spinshell daemon status` shows running state, endpoint, number of sessions and attach status
- `spinshell daemon session` lists all sessions held by the daemon (ID, target, user, status, connection, attach; session token and secret are not printed)

Without an active session and without requests, the daemon exits by itself after some time (5 minutes); an active session, a connected TUI or a request resets the idle timer. `spinshell --continue` (short form `--c` or `-c`) resumes a UI in any terminal – with session including rooms, conversations and history. Without a selection, the single session is taken over; with multiple sessions the command lists the sessions and requires `spinshell -c <session>`. The selector is the session ID (`s1`, `s2`, …), the username or `user@target` (e.g. `alice@spin-erotic`); ambiguous or unknown values list the available sessions.

Limitations:

- Detaching survives closing the terminal and shell, but not a reboot or logging out of the user. On Windows, a user logout or reboot terminates all processes of the user.
- Standby, network changes or connection errors can cause the chat connection to be lost in the background as well; the session remains until reconnecting or ending.
- On Linux, systemd user sessions with `KillUserProcesses=yes` or without linger can terminate the daemon on logout (`loginctl enable-linger` can prevent this).
- While the daemon is running, the running executable on Windows can block replacement by an update; before updating, run `spinshell daemon stop` if necessary.

## Release & Updates

`bun run release` creates `dist/release/` with `latest.json`, the versioned binary/installer assets and the source archive (`spinshell-<version>-source.tar.gz`). Upload all files from `dist/release/` as release assets; the source archive is part of every release. The source package contains the complete build sources without tests and development docs. On every update check (startup and `/update`), the client fetches `https://github.com/przezbor/spinshell/releases/latest/download/latest.json` fresh (overridable via `SPINSHELL_UPDATE_URL`) and installs updates via `/update` only as a compiled standard binary.

## License

spinshell is free software licensed under the **GNU General Public License, version 3** (SPDX: `GPL-3.0-only`). The complete corresponding source code is available in this public repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); every release also includes a source package as `spinshell-<version>-source.tar.gz`. See [LICENSE](LICENSE) for the full license text. The software is provided without any warranty. spinshell is an unofficial community project and third-party client by xeno, not affiliated with spin.de, Spin AG, or spinchat.com.
