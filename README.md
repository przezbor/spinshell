# spinshell

**English** | [Deutsch](README.de.md)

Terminal chat client for Spinchat (`spin.de` General, `spin.de` Erotic and `spinchat.com`), built with OpenTUI, SolidJS, TypeScript and Bun.

Purely local TUI app for chat rooms, private conversations, user lists, moderation, smileys, profiles, themes and German/English. Version `1.10.0`.

> **Unofficial community project:** spinshell is an independent, unofficial third-party client and community project by xeno. It is not affiliated with, endorsed by, or connected to spin.de, Spin AG, or spinchat.com.

The complete corresponding source code is hosted in this public repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); every release also includes a source package as `spinshell-<version>-source.tar.gz`.

## Requirements

- Bun ≥ 1.4.5 (development and build only)
- Terminal with Unicode and color support
- Spinchat account
- For `/np`: local playback (e.g. YouTube in the browser) is detected via the system media session of the machine running the TUI (Windows; on Linux `playerctl` is required); a Spotify account can additionally be connected via `/np login` (the client ID is embedded in the build when running from source via `SPOTIFY_CLIENT_ID`/`.env`; can optionally be overridden at runtime)
- For `--remote`: OpenSSH client and non-interactive SSH login (key/agent, host key in `known_hosts`) to a host with spinshell installed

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

`SPOTIFY_CLIENT_ID` from the build environment (Bun also loads `.env`) is embedded into the binary as the author's client ID; without a value the build warns and Spotify login in `/np` remains unconfigured. At runtime, a set `SPOTIFY_CLIENT_ID` takes precedence over the embedded ID. Spotify login goes through the HTTPS callback broker `https://spotify.spinshell.xenoit.de`; the Spotify app requires the redirect URI `https://spotify.spinshell.xenoit.de/callback` (the broker base is overridable via `SPOTIFY_BROKER_URL`; the redirect URI is derived as `<broker>/callback`). If the broker is unreachable, `/np login` reports that Spotify login is temporarily unavailable.

- **Windows:** `spinshell-1.10.0-windows-x64-setup.exe` installs per user to `%LOCALAPPDATA%\Programs\spinshell` and adds `spinshell` to PATH.
- **Linux:** `./spinshell --install` (or `./install.sh`) copies the binary to `~/.local/bin/spinshell`.
- Start: `spinshell` (log in via `/auth` and `/login`).

## Usage (excerpt)

- `/auth` configure credentials, `/login` log in, `/settings` (also available on the start screen before login), `/help` show commands
- `/join <room>`, `/rejoin` leave and rejoin the current room, `/channels` browse channels and join one, `/msg <nick> [text]`, `/settings`, `/theme`, `/lang`, `/update`, `/quit`
- `/settings`: graphics protocol for images selectable (Auto, Sixel, Kitty, iTerm2 – each explicit choice without fallback to other protocols), text formatting (normal, bold, italic) for nicknames, chat, user list and input field, time column in chat messages and away/back notices in rooms toggleable, sidebar position (right or left) selectable (saved per profile)
- `/settings` → **Privacy**: conversation acceptance (all, no new, friends only, friends and channel), conversation limit, rejection notice and automatic join/leave, warning and away messages; the automatic away reply uses the Goofy placeholders (e.g. `@away@`) and is sent to incoming conversations while away is active
- `/settings` → **Templates**: customize nickname formatting plus chat, emote, notice, room/dialog event, connection, and Now Playing output with `${variable}` placeholders, live preview, and per-template reset (saved per profile)
- `Tab` completes nicknames, `Ctrl+Tab` / `Ctrl+Shift+Tab` switch between console, open rooms and dialogs; `Ctrl+P` command palette, `Ctrl+B` sidebar, `Esc` closes overlays, cancels input or feedback, or opens the menu (Channels, Settings, Detach, Exit), `Ctrl+C` quit (asks for confirmation while connected)
- `Ctrl+A`, then `D` (or `Ctrl+D`) detaches the TUI from the background daemon without logging out the session; `spinshell --continue` (short form `--c` or `-c`) reconnects to a running session (rooms, conversations and history are preserved)
- `spinshell --remote <user@host>` uses the background daemon on another host via SSH; `spinshell -c --remote <user@host>` resumes a session detached there (see below)
- Without `-c`, `spinshell` always opens a new session at the start screen, even if the daemon already holds sessions; the start screen points out existing sessions and how to resume them
- `spinshell --no-daemon` runs the TUI without the background daemon: the session lives in the TUI process, detach/reattach is unavailable, and the session ends when the TUI exits
- `/quit`, `/exit`, `Ctrl+C` (with confirmation while connected) and process signals log out the own session and close the data stream; the background daemon exits only when no further sessions or TUIs are running

## Background Session (Detach/Reattach)

`spinshell` starts a local background daemon by default that keeps sessions and chat connections alive; each TUI connects to at most one session via local IPC (Unix socket or Windows named pipe). `spinshell --no-daemon` disables the daemon and keeps the session directly in the TUI process. `Ctrl+A, D` and closing the terminal (SIGHUP) only detach the UI; the session keeps running. Multiple instances and sessions can run in parallel: a normal start always opens a new instance at the start screen (multiple times as well, so that multiple sessions can be created by logging in), even while other sessions are held by the daemon. An old TUI still connected to the same session (e.g. after an aborted SSH connection) is disconnected and replaced by the new one when taking over. The daemon can be controlled explicitly:

- `spinshell daemon start` starts it in the background (if one is already running, it stays unchanged)
- `spinshell daemon stop` stops it along with all sessions and disconnects all TUIs
- `spinshell daemon restart` restarts it
- `spinshell daemon status` shows running state, endpoint, number of sessions and attach status
- `spinshell daemon session` lists all sessions held by the daemon (ID, target, user, status, connection, attach; session token and secret are not printed)

Without an active session and without requests, the daemon exits by itself after some time (5 minutes); an active session, a connected TUI or a request resets the idle timer. `spinshell --continue` (short form `--c` or `-c`) resumes a UI in any terminal – with session including rooms, conversations and history. Without a selection, the single session is taken over; with multiple sessions the command lists the sessions and requires `spinshell -c <session>`. The selector is the session ID (`s1`, `s2`, …), the username or `user@target` (e.g. `alice@spin-erotic`); ambiguous or unknown values list the available sessions.

### Remote Daemon via SSH

With `spinshell --remote <user@host>`, the local TUI connects via SSH to the background daemon on another machine (e.g. a server). The chat session and connection stay on the server; UI input and local `/np` detection run on the local machine. The server needs `spinshell` in `PATH` (or at `~/.local/bin/spinshell`); alternatively set `SPINSHELL_REMOTE_COMMAND` locally, e.g. `bun /srv/spinshell/src/index.tsx` (the daemon arguments are appended). The default remote command expects a POSIX shell on the server; for a Windows server, set `SPINSHELL_REMOTE_COMMAND` to the executable (e.g. `C:\Tools\spinshell.exe`). SSH must log in non-interactively (key/agent, host key in `known_hosts`); SSH runs with `BatchMode=yes`.

```bash
spinshell --remote user@host                 # start a new remote session (starts the daemon if needed)
spinshell -c --remote user@host              # resume the single detached remote session
spinshell -c --remote user@host s2           # resume a specific remote session
spinshell --remote user@host daemon status   # daemon start|stop|restart|status|session on the server
```

The connection uses `ssh -T` and the internal proxy `spinshell daemon stdio`, which pipes the protocol to the daemon socket on the server and starts the daemon if needed. Closing the local TUI or SSH connection only detaches; the session stays on the server and can be resumed later with `spinshell -c --remote ...`. `--remote` combines with run, `--continue`/`-c` and the `daemon` commands; it cannot be combined with `--no-daemon`, `--daemon`, `--install`/`--uninstall`.

Limitations:

- Detaching survives closing the terminal and shell, but not a reboot or logging out of the user. On Windows, a user logout or reboot terminates all processes of the user.
- Standby, network changes or connection errors can cause the chat connection to be lost in the background as well; the session remains until reconnecting or ending.
- On Linux, systemd user sessions with `KillUserProcesses=yes` or without linger can terminate the daemon on logout (`loginctl enable-linger` can prevent this).
- While the daemon is running, the running executable on Windows can block replacement by an update; before updating, run `spinshell daemon stop` if necessary.

## Release & Updates

`bun run release` creates `dist/release/` with `latest.json`, the versioned binary/installer assets and the source archive (`spinshell-<version>-source.tar.gz`). Upload all files from `dist/release/` as release assets; the source archive is part of every release. The source package contains the complete build sources without tests and development docs. On every update check (startup and `/update`), the client fetches `https://github.com/przezbor/spinshell/releases/latest/download/latest.json` fresh (overridable via `SPINSHELL_UPDATE_URL`) and installs updates via `/update` only as a compiled standard binary.

## License

spinshell is free software licensed under the **GNU General Public License, version 3** (SPDX: `GPL-3.0-only`). The complete corresponding source code is available in this public repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); every release also includes a source package as `spinshell-<version>-source.tar.gz`. See [LICENSE](LICENSE) for the full license text. The software is provided without any warranty. spinshell is an unofficial community project and third-party client by xeno, not affiliated with spin.de, Spin AG, or spinchat.com.
