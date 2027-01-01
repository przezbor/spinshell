# spinshell

[English](README.md) | **Deutsch**

Terminal-Chat-Client für Spinchat (`spin.de` Allgemein, `spin.de` Erotik und `spinchat.com`), gebaut mit OpenTUI, SolidJS, TypeScript und Bun.

Rein lokale TUI-App für Chaträume, private Dialoge, Nutzerlisten, Moderation, Smileys, Profile, Themes und Deutsch/Englisch. Version `1.10.0`.

> **Inoffizielles Community-Projekt:** spinshell ist ein unabhängiger, inoffizieller Third-Party-Client und ein Community-Projekt von xeno. Es steht in keiner Verbindung zu spin.de, der Spin AG oder spinchat.com.

Der vollständige Quellcode liegt in diesem öffentlichen Repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); jedes Release enthält zusätzlich ein Quellpaket als `spinshell-<version>-source.tar.gz`.

## Voraussetzungen

- Bun ≥ 1.4.5 (nur für Entwicklung und Build)
- Terminal mit Unicode- und Farbunterstützung
- Spinchat-Account
- Für `/np`: lokale Wiedergabe (z. B. YouTube im Browser) wird ueber die System-Media-Session des Rechners erkannt, auf dem die TUI laeuft (Windows; unter Linux wird `playerctl` benoetigt); zusaetzlich kann per `/np login` ein Spotify-Konto verbunden werden (die Client-ID ist im Build enthalten, im Quellcode-Start per `SPOTIFY_CLIENT_ID`/`.env`, zur Laufzeit optional überschreibbar)
- Für `--remote`: OpenSSH-Client und nicht-interaktiver SSH-Login (Schluessel/Agent, Host-Key in `known_hosts`) zu einem Rechner mit installiertem spinshell

## Entwicklung

```bash
bun install
bun run start      # TUI starten
bun run typecheck
bun test
```

## Build & Installation

```bash
bun run build -- --all   # windows-x64, linux-x64, linux-arm64
```

Für den Windows-Installer wird Inno Setup 6 benötigt (`winget install --id JRSoftware.InnoSetup -e` oder `INNO_SETUP_ISCC` setzen). Ergebnisse liegen unter `dist/<plattform>/`.

`SPOTIFY_CLIENT_ID` aus der Build-Umgebung (Bun lädt auch `.env`) wird als Client-ID des Autors in das Binary eingebettet; ohne Wert warnt der Build und die Spotify-Anmeldung in `/np` bleibt unkonfiguriert. Zur Laufzeit hat eine gesetzte `SPOTIFY_CLIENT_ID` Vorrang vor der eingebetteten ID. Die Spotify-Anmeldung laeuft ueber den HTTPS-Callback-Broker `https://spotify.spinshell.xenoit.de`; die Spotify-App braucht die Redirect-URI `https://spotify.spinshell.xenoit.de/callback` (die Broker-Basis ist per `SPOTIFY_BROKER_URL` ueberschreibbar, die Redirect-URI ergibt sich als `<broker>/callback`). Ist der Broker nicht erreichbar, meldet `/np login`, dass die Spotify-Anmeldung voruebergehend nicht verfuegbar ist.

- **Windows:** `spinshell-1.10.0-windows-x64-setup.exe` installiert pro Benutzer nach `%LOCALAPPDATA%\Programs\spinshell` und trägt `spinshell` in den PATH ein.
- **Linux:** `./spinshell --install` (oder `./install.sh`) kopiert das Binary nach `~/.local/bin/spinshell`.
- Start: `spinshell` (Anmeldung über `/auth` und `/login`).

## Bedienung (Auszug)

- `/auth` Zugangsdaten einrichten, `/login` anmelden, `/settings` (auch vor der Anmeldung auf dem Start-Screen), `/help` Befehle anzeigen
- `/join <raum>`, `/rejoin` verlaesst den aktuellen Raum und betritt ihn erneut, `/channels` Kanaele durchsuchen und beitreten, `/msg <nick> [text]`, `/settings`, `/theme`, `/lang`, `/update`, `/quit`
- `/settings`: Grafikprotokoll für Bilder wählbar (Auto, Sixel, Kitty, iTerm2 – explizite Auswahl jeweils ohne Fallback auf andere Protokolle), Textformatierung (normal, fett, kursiv) für Nicknamen, Chat, Benutzerliste und Eingabefeld, Zeitspalte in Chat-Nachrichten sowie Away/Back-Meldungen in Räumen ein-/ausblendbar (pro Profil gespeichert)
- `/settings` → **Privacy**: Dialogannahme (alle, keine neuen, nur Freunde, Freunde und Channel), Dialoglimit, Ablehnungshinweis sowie automatische Join-/Leave-, Warn- und Abwesenheitsnachrichten; die automatische Abwesenheitsantwort nutzt die Goofy-Platzhalter (z. B. `@away@`) und wird bei aktiver Abwesenheit auf eingehende Dialoge gesendet
- `/settings` → **Templates**: Nicknamen-Darstellung sowie Chat-, Emote-, Hinweis-, Raum-/Dialog-Ereignis-, Verbindungs- und Now-Playing-Ausgaben mit `${variable}`-Platzhaltern anpassen, mit Live-Vorschau und Zuruecksetzen pro Vorlage (pro Profil gespeichert)
- `Tab` vervollständigt Nicks, `Ctrl+Tab` / `Ctrl+Shift+Tab` wechseln zwischen Konsole, offenen Räumen und Dialogen; `Ctrl+P` Command-Palette, `Ctrl+B` Sidebar, `Esc` schließt Overlays, bricht Eingabe oder Hinweis ab oder öffnet das Menü (Kanäle, Einstellungen, Trennen, Beenden), `Ctrl+C` beenden (fragt bei aktiver Verbindung nach)
- `Ctrl+A`, danach `D` (oder `Ctrl+D`) trennt die TUI vom Hintergrund-Daemon, ohne die Session abzumelden; `spinshell --continue` (Kurzform `--c` bzw. `-c`) verbindet sich wieder mit einer laufenden Session (mit Session bleiben Räume, Dialoge und Verlauf erhalten)
- `spinshell --remote <user@host>` nutzt den Hintergrund-Daemon auf einem anderen Rechner per SSH; `spinshell -c --remote <user@host>` setzt eine dort getrennte Session fort (siehe unten)
- Ohne `-c` öffnet `spinshell` immer eine neue Session am Start-Screen, auch wenn der Daemon bereits Sessions hält; der Start-Screen weist auf bestehende Sessions und das Fortsetzen hin
- `spinshell --no-daemon` startet die TUI ohne Hintergrund-Daemon: die Session läuft direkt im TUI-Prozess, Trennen/Wiederaufnehmen ist nicht verfügbar, und die Session endet mit der TUI
- `/quit`, `/exit`, `Ctrl+C` (bei aktiver Verbindung mit Rueckfrage) und Prozess-Signale melden die eigene Session ab und beenden den Datenstream; der Hintergrund-Daemon beendet sich nur, wenn keine weiteren Sessions oder TUIs mehr laufen

## Hintergrund-Session (Detach/Reattach)

`spinshell` startet standardmäßig einen lokalen Hintergrund-Daemon, der Sessions und Chatverbindungen hält; jede TUI verbindet sich per lokalem IPC (Unix-Socket bzw. Windows-Named-Pipe) mit höchstens einer Session. `spinshell --no-daemon` deaktiviert den Daemon und hält die Session direkt im TUI-Prozess. `Ctrl+A, D` sowie das Schließen des Terminals (SIGHUP) trennen nur die Oberfläche, die Session läuft weiter. Es können mehrere Instanzen und Sessions parallel laufen: ein normaler Start öffnet immer eine neue Instanz am Start-Screen (auch mehrfach, sodass mehrere Sessions durch Anmelden entstehen können), auch während der Daemon bereits andere Sessions hält. Eine noch verbundene alte TUI derselben Session (z. B. nach einer abgebrochenen SSH-Verbindung) wird bei der Übernahme getrennt und durch die neue ersetzt. Der Daemon lässt sich explizit steuern:

- `spinshell daemon start` startet ihn im Hintergrund (läuft bereits einer, bleibt er unverändert)
- `spinshell daemon stop` beendet ihn samt allen Sessions und trennt alle TUIs
- `spinshell daemon restart` startet ihn neu
- `spinshell daemon status` zeigt Laufzustand, Endpunkt, Anzahl der Sessions und Attach-Status
- `spinshell daemon session` listet alle vom Daemon gehaltenen Sessions (ID, Ziel, Benutzer, Status, Verbindung, Attach; Session-Token und Secret werden nicht ausgegeben)

Ohne aktive Session und ohne Anfragen beendet sich der Daemon nach einiger Zeit (5 Minuten) selbst; eine aktive Session, eine verbundene TUI oder eine Anfrage setzen den Idle-Timer zurück. `spinshell --continue` (Kurzform `--c` bzw. `-c`) setzt eine Oberfläche in einem beliebigen Terminal fort – mit Session inklusive Räumen, Dialogen und Verlauf. Ohne Auswahl wird bei genau einer Session diese übernommen; bei mehreren Sessions listet der Befehl die Sessions auf und verlangt `spinshell -c <session>`. Der Selektor ist die Session-ID (`s1`, `s2`, …), der Benutzername oder `benutzer@ziel` (z. B. `alice@spin-erotic`); mehrdeutige oder unbekannte Angaben nennen die verfügbaren Sessions.

### Entfernter Daemon per SSH

Mit `spinshell --remote <user@host>` verbindet sich die lokale TUI per SSH mit dem Hintergrund-Daemon auf einem anderen Rechner (z. B. einem Server). Die Chat-Session und die Verbindung bleiben dort; Bedienung und lokale `/np`-Erkennung laufen auf dem lokalen Rechner. Auf dem Server muss `spinshell` im `PATH` liegen (oder unter `~/.local/bin/spinshell`); alternativ lokal `SPINSHELL_REMOTE_COMMAND` setzen, z. B. `bun /srv/spinshell/src/index.tsx` (die Daemon-Argumente werden angehaengt). Der Standardbefehl erwartet eine POSIX-Shell auf dem Server; fuer einen Windows-Server `SPINSHELL_REMOTE_COMMAND` auf die Executable setzen (z. B. `C:\Tools\spinshell.exe`). Der SSH-Login muss ohne Rueckfrage funktionieren (Schluessel/Agent, Host-Key in `known_hosts`); SSH laeuft mit `BatchMode=yes`.

```bash
spinshell --remote user@host                 # neue Remote-Session starten (startet den Daemon bei Bedarf)
spinshell -c --remote user@host              # die einzelne getrennte Remote-Session fortsetzen
spinshell -c --remote user@host s2           # eine bestimmte Remote-Session fortsetzen
spinshell --remote user@host daemon status   # daemon start|stop|restart|status|session auf dem Server
```

Die Verbindung nutzt `ssh -T` und den internen Proxy `spinshell daemon stdio`, der das Protokoll an den Daemon-Socket auf dem Server weiterreicht und den Daemon bei Bedarf startet. Das Schliessen der lokalen TUI oder der SSH-Verbindung trennt nur; die Session bleibt auf dem Server und laesst sich spaeter mit `spinshell -c --remote ...` fortsetzen. `--remote` laesst sich mit run, `--continue`/`-c` und den `daemon`-Befehlen kombinieren, nicht mit `--no-daemon`, `--daemon`, `--install`/`--uninstall`.

Einschränkungen:

- Das Trennen überlebt das Schließen von Terminal und Shell, aber keinen Neustart oder das Abmelden des Benutzers. Unter Windows beendet ein Benutzer-Logout bzw. Reboot alle Prozesse des Benutzers.
- Standby, Netzwerkwechsel oder Verbindungsfehler können die Chatverbindung auch im Hintergrund verlieren; die Session bleibt dann bis zum erneuten Verbinden oder Beenden bestehen.
- Unter Linux können Systemd-User-Sessions mit `KillUserProcesses=yes` oder ohne Linger den Daemon beim Abmelden beenden (`loginctl enable-linger` kann das verhindern).
- Solange der Daemon läuft, kann die laufende Executable unter Windows das Ersetzen durch ein Update blockieren; vor einem Update ggf. `spinshell daemon stop` ausführen.

## Release & Updates

`bun run release` erzeugt `dist/release/` mit `latest.json`, den versionierten Binary-/Installer-Assets und dem Quellarchiv (`spinshell-<version>-source.tar.gz`). Alle Dateien aus `dist/release/` müssen als Release-Assets hochgeladen werden; das Quellarchiv gehört zu jedem Release. Das Quellpaket enthält den vollständigen Build-Quellcode ohne Tests und Entwicklungsdoku. Der Client lädt bei jeder Update-Prüfung (Start und `/update`) `https://github.com/przezbor/spinshell/releases/latest/download/latest.json` frisch (überschreibbar mit `SPINSHELL_UPDATE_URL`) und installiert Updates per `/update` nur als kompiliertes Standard-Binary.

## Lizenz

spinshell ist freie Software unter der **GNU General Public License, Version 3** (SPDX: `GPL-3.0-only`). Der vollständige Quellcode liegt in diesem öffentlichen Repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); jedes Release enthält zusätzlich ein Quellpaket als `spinshell-<version>-source.tar.gz`. Der vollständige Lizenztext steht in [LICENSE](LICENSE). Die Software wird ohne jegliche Gewährleistung bereitgestellt. spinshell ist ein inoffizielles Community-Projekt und ein Third-Party-Client von xeno und steht in keiner Verbindung zu spin.de, der Spin AG oder spinchat.com.
