# spinshell

[English](README.md) | **Deutsch**

Terminal-Chat-Client für Spinchat (`spin.de` Allgemein, `spin.de` Erotik und `spinchat.com`), gebaut mit OpenTUI, SolidJS, TypeScript und Bun.

Rein lokale TUI-App für Chaträume, private Dialoge, Nutzerlisten, Moderation, Smileys, Profile, Themes und Deutsch/Englisch. Version `1.2.0`.

> **Inoffizielles Community-Projekt:** spinshell ist ein unabhängiger, inoffizieller Third-Party-Client und ein Community-Projekt von xeno. Es steht in keiner Verbindung zu spin.de, der Spin AG oder spinchat.com.

Der vollständige Quellcode liegt in diesem öffentlichen Repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); jedes Release enthält zusätzlich ein Quellpaket als `spinshell-<version>-source.tar.gz`.

## Voraussetzungen

- Bun ≥ 1.4.5 (nur für Entwicklung und Build)
- Terminal mit Unicode- und Farbunterstützung
- Spinchat-Account
- Für `/np`: Spotify-Konto per `/np login` verbinden; die Client-ID ist im Build enthalten (im Quellcode-Start per `SPOTIFY_CLIENT_ID`/`.env`, zur Laufzeit optional überschreibbar)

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

`SPOTIFY_CLIENT_ID` aus der Build-Umgebung (Bun lädt auch `.env`) wird als Client-ID des Autors in das Binary eingebettet; ohne Wert warnt der Build und `/np` bleibt unkonfiguriert. Die Spotify-App braucht die Redirect-URI `http://127.0.0.1:8888/callback` (per `SPOTIFY_REDIRECT_URI` überschreibbar). Zur Laufzeit hat eine gesetzte `SPOTIFY_CLIENT_ID` Vorrang vor der eingebetteten ID.

- **Windows:** `spinshell-1.2.0-windows-x64-setup.exe` installiert pro Benutzer nach `%LOCALAPPDATA%\Programs\spinshell` und trägt `spinshell` in den PATH ein.
- **Linux:** `./spinshell --install` (oder `./install.sh`) kopiert das Binary nach `~/.local/bin/spinshell`.
- Start: `spinshell` (Anmeldung über `/auth` und `/login`).

## Bedienung (Auszug)

- `/auth` Zugangsdaten einrichten, `/login` anmelden, `/settings` (auch vor der Anmeldung auf dem Start-Screen), `/help` Befehle anzeigen
- `/join <raum>`, `/channels` Kanaele durchsuchen und beitreten, `/msg <nick> [text]`, `/settings`, `/theme`, `/lang`, `/update`, `/quit`
- `/settings`: Grafikprotokoll für Bilder und GIFs wählbar (Sixel, Kitty, iTerm2 – jeweils ohne Fallback auf andere Protokolle), Textformatierung (normal, fett, kursiv) für Nicknamen, Chat, Benutzerliste und Eingabefeld, Zeitspalte in Chat-Nachrichten ein-/ausblendbar (pro Profil gespeichert); animierte Spin.de-Smileys werden frame-weise abgespielt
- `/settings` → **Privacy**: Dialogannahme (alle, keine neuen, nur Freunde, Freunde und Channel), Dialoglimit, Ablehnungshinweis sowie automatische Join-/Leave-, Warn- und Abwesenheitsnachrichten; die automatische Abwesenheitsantwort nutzt die Goofy-Platzhalter (z. B. `@away@`) und wird bei aktiver Abwesenheit auf eingehende Dialoge gesendet
- `Ctrl+P` Command-Palette, `Ctrl+B` Sidebar, `Esc` Overlay schließen, `Ctrl+C` beenden
- `Ctrl+A`, danach `D` (oder `Ctrl+D`) trennt die TUI vom Hintergrund-Daemon, ohne die Session abzumelden; `spinshell --continue` (Kurzform `--c` bzw. `-c`) verbindet sich wieder mit einer laufenden Session (mit Session bleiben Räume, Dialoge und Verlauf erhalten)
- Gibt es bereits Hintergrund-Sessions, zeigt `spinshell` statt des Start-Screens wie `spinshell daemon status` einen Statusbericht mit Session-Liste und Auswahlhinweis im Terminal und beendet sich
- `/quit`, `/exit`, `Ctrl+C` und Prozess-Signale melden die eigene Session ab und beenden den Datenstream; der Hintergrund-Daemon beendet sich nur, wenn keine weiteren Sessions oder TUIs mehr laufen

## Hintergrund-Session (Detach/Reattach)

`spinshell` startet standardmäßig einen lokalen Hintergrund-Daemon, der Sessions und Chatverbindungen hält; jede TUI verbindet sich per lokalem IPC (Unix-Socket bzw. Windows-Named-Pipe) mit höchstens einer Session. `Ctrl+A, D` sowie das Schließen des Terminals (SIGHUP) trennen nur die Oberfläche, die Session läuft weiter. Es können mehrere Instanzen und Sessions parallel laufen: solange keine Session existiert, öffnet ein normaler Start eine neue Instanz am Start-Screen (auch mehrfach, sodass mehrere Sessions durch Anmelden entstehen können); gibt es bereits Sessions, gibt `spinshell` nur den Statusbericht samt Session-Liste und Auswahlhinweis im Terminal aus und beendet sich. Eine noch verbundene alte TUI derselben Session (z. B. nach einer abgebrochenen SSH-Verbindung) wird bei der Übernahme getrennt und durch die neue ersetzt. Der Daemon lässt sich explizit steuern:

- `spinshell daemon start` startet ihn im Hintergrund (läuft bereits einer, bleibt er unverändert)
- `spinshell daemon stop` beendet ihn samt allen Sessions und trennt alle TUIs
- `spinshell daemon restart` startet ihn neu
- `spinshell daemon status` zeigt Laufzustand, Endpunkt, Anzahl der Sessions und Attach-Status
- `spinshell daemon session` listet alle vom Daemon gehaltenen Sessions (ID, Ziel, Benutzer, Status, Verbindung, Attach; Session-Token und Secret werden nicht ausgegeben)

Ohne aktive Session und ohne Anfragen beendet sich der Daemon nach einiger Zeit (5 Minuten) selbst; eine aktive Session, eine verbundene TUI oder eine Anfrage setzen den Idle-Timer zurück. `spinshell --continue` (Kurzform `--c` bzw. `-c`) setzt eine Oberfläche in einem beliebigen Terminal fort – mit Session inklusive Räumen, Dialogen und Verlauf. Ohne Auswahl wird bei genau einer Session diese übernommen; bei mehreren Sessions listet der Befehl die Sessions auf und verlangt `spinshell -c <session>`. Der Selektor ist die Session-ID (`s1`, `s2`, …), der Benutzername oder `benutzer@ziel` (z. B. `alice@spin-erotic`); mehrdeutige oder unbekannte Angaben nennen die verfügbaren Sessions.

Einschränkungen:

- Das Trennen überlebt das Schließen von Terminal und Shell, aber keinen Neustart oder das Abmelden des Benutzers. Unter Windows beendet ein Benutzer-Logout bzw. Reboot alle Prozesse des Benutzers.
- Standby, Netzwerkwechsel oder Verbindungsfehler können die Chatverbindung auch im Hintergrund verlieren; die Session bleibt dann bis zum erneuten Verbinden oder Beenden bestehen.
- Unter Linux können Systemd-User-Sessions mit `KillUserProcesses=yes` oder ohne Linger den Daemon beim Abmelden beenden (`loginctl enable-linger` kann das verhindern).
- Solange der Daemon läuft, kann die laufende Executable unter Windows das Ersetzen durch ein Update blockieren; vor einem Update ggf. `spinshell daemon stop` ausführen.

## Release & Updates

`bun run release` erzeugt `dist/release/` mit `latest.json`, den versionierten Binary-/Installer-Assets und dem Quellarchiv (`spinshell-<version>-source.tar.gz`). Alle Dateien aus `dist/release/` müssen als Release-Assets hochgeladen werden; das Quellarchiv gehört zu jedem Release. Das Quellpaket enthält den vollständigen Build-Quellcode ohne Tests und Entwicklungsdoku. Der Client lädt bei jeder Update-Prüfung (Start und `/update`) `https://github.com/przezbor/spinshell/releases/latest/download/latest.json` frisch (überschreibbar mit `SPINSHELL_UPDATE_URL`) und installiert Updates per `/update` nur als kompiliertes Standard-Binary.

## Lizenz

spinshell ist freie Software unter der **GNU General Public License, Version 3** (SPDX: `GPL-3.0-only`). Der vollständige Quellcode liegt in diesem öffentlichen Repository ([`przezbor/spinshell`](https://github.com/przezbor/spinshell)); jedes Release enthält zusätzlich ein Quellpaket als `spinshell-<version>-source.tar.gz`. Der vollständige Lizenztext steht in [LICENSE](LICENSE). Die Software wird ohne jegliche Gewährleistung bereitgestellt. spinshell ist ein inoffizielles Community-Projekt und ein Third-Party-Client von xeno und steht in keiner Verbindung zu spin.de, der Spin AG oder spinchat.com.
