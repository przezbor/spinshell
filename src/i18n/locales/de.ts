
import { reveal } from "../../spinchat/obfuscation";
import type { Locale } from "./en";

export const de: Locale = {
  "app.name": ":: spinshell v{version} ::",
  "app.product": "spinshell",
  "app.footer": "v{version}",
  "common.esc": "esc",
  "common.on": "an",
  "common.off": "aus",
  "common.yes": "Ja",
  "common.no": "Nein",
  "quit.confirm.title": "spinshell beenden?",
  "quit.confirm.body":
    "Eine aktive Chatverbindung wird getrennt.",

  "home.tagline": "zum Anmelden ·",
  "home.command.login": "/login",
  "home.command.auth": "/auth",
  "home.tagline.credentials": "zum Einrichten",
  "home.placeholder": "Tippe einen Befehl…",
  "home.meta.mode": "Chat",
  "home.meta.offline": "offline",
  "home.key.run": "Enter",
  "home.key.run.desc": "ausfuehren",
  "home.key.quit": "Ctrl+C",
  "home.key.quit.desc": "beenden",
  "home.help":
    "Zugang: /auth · Anmelden: /login · /settings /theme /lang /update /quit",
  "home.loginRequired": "Melde dich mit /login an, um /{command} zu nutzen.",
  "home.notSignedIn": "Du bist nicht angemeldet. Tippe /login, um dich anzumelden.",
  "home.credentialsRequired":
    "Lege Zugangsdaten mit /auth fest, bevor du dich anmeldest.",
  "home.credentialsSaved": "Zugangsdaten gespeichert.",
  "home.credentialsSavedLocally": "Zugangsdaten lokal gespeichert.",
  "home.loginCancelled": "Anmeldung abgebrochen.",
  "home.update.available": "Update {version} verfuegbar · /update zum Installieren",
  "home.update.installing": "Update {version} wird installiert…",
  "home.update.installed":
    "Update {version} installiert · spinshell neu starten, um es zu nutzen",
  "home.update.checking": "Suche nach Updates…",
  "home.update.upToDate": "Du nutzt bereits die neueste Version.",
  "home.update.busy": "Ein Update laeuft bereits.",
  "home.update.checkFailed": "Updates konnten nicht geprueft werden.",
  "home.update.downloadFailed": "Update konnte nicht heruntergeladen werden.",
  "home.update.checksumFailed":
    "Das heruntergeladene Update konnte nicht verifiziert werden.",
  "home.update.installFailed": "Update konnte nicht installiert werden.",
  "home.update.notSupported":
    "Selbstupdate wird in dieser Installation nicht unterstuetzt.",
  "home.sessions.one":
    "1 Hintergrund-Session: {sessions} · fortsetzen mit spinshell -c <session>",
  "home.sessions.many":
    "{count} Hintergrund-Sessions: {sessions} · fortsetzen mit spinshell -c <session>",
  "update.title.available": "Update verfuegbar",
  "update.title.installing": "{app} wird aktualisiert",
  "update.title.generic": "Update",
  "update.versionChange": "v{current} → v{next}",
  "update.availableBody":
    "Ein Update ist verfuegbar. Nach der Installation wirst du aufgefordert, {app} neu zu starten.",
  "update.installing": "Installiere {app} {version}…",
  "update.installedHeadline": "Update {version} installiert",
  "update.installedBody":
    "Ein Neustart schliesst {app}; starte es danach neu, um die neue Version zu nutzen.",
  "update.skip": "Spaeter",
  "update.install": "Update",
  "update.restart": "Neustart",

  "target.label": "Netzwerk",
  "target.spinGeneral": "spin.de · Allgemein",
  "target.spinErotic": "spin.de · Erotik",
  "target.spinchat": "spinchat.com",

  "credentials.title": "Zugangsdaten",
  "credentials.subtitle": "Lege Konto und Netzwerk fuer /login fest.",
  "credentials.save": "Speichern",
  "credentials.remember": "Zugangsdaten speichern",
  "credentials.rememberHint": "Leertaste: umschalten · Enter: speichern",
  "credentials.rememberNote": "Lokal verschluesselt gespeichert.",
  "credentials.hint": "Tab: Feld · ←/→: Netzwerk · Enter: speichern",

  "login.submitting": "Anmeldung laeuft…",
  "login.privacyNote":
    "Zugangsdaten werden nur an das gewaehlte Netzwerk gesendet.",
  "login.targetHint": "←/→ oder Tab wechselt das Netzwerk",
  "login.nickname": "Nickname",
  "login.nicknamePlaceholder": "Dein Nickname",
  "login.password": "Passwort",
  "login.passwordPlaceholder": "Dein Passwort",
  "login.error.nicknameRequired": "Gib deinen Nickname ein.",
  "login.error.passwordRequired": "Gib dein Passwort ein.",
  "login.error.rejected":
    "Anmeldung abgelehnt. Pruefe Nickname, Passwort und Netzwerk.",
  "login.error.http": "Anmeldung fehlgeschlagen (HTTP {status}).",
  "login.error.rateLimited":
    "Zu viele Anmeldeversuche. Bitte warte, bevor du es erneut versuchst.",
  "login.error.serverError":
    "Der Spinchat-Server meldet einen Fehler (HTTP {status}). Bitte versuche es spaeter erneut.",
  "login.error.timeout":
    "Zeitueberschreitung bei der Anmeldung. Pruefe deine Verbindung und versuche es erneut.",
  "login.error.network":
    "Der Spinchat-Server ist nicht erreichbar. Pruefe deine Verbindung.",
  "login.error.invalidResponse":
    "Der Server hat eine unerwartete Antwort geliefert.",
  "login.error.incomplete":
    "Die Anmeldung war erfolgreich, aber der Server hat keine nutzbare Session geliefert. Bitte versuche es erneut.",
  "login.error.unknown": "Anmeldung fehlgeschlagen ({code}).",

  "connection.status.disconnected": "Getrennt",
  "connection.status.connecting": "Verbinde…",
  "connection.status.reconnecting": "Verbinde neu…",
  "connection.status.reconnectingAttempt":
    "Verbinde neu… ({attempt}/{maxAttempts})",
  "connection.status.connected": "Verbunden",
  "connection.status.error": "Verbindung fehlgeschlagen",
  "connection.lag": "[Lag: {lag}]",
  "connection.lagUnavailable": "[Lag: –]",

  "connection.error.rateLimited":
    "Der Server begrenzt Anfragen (HTTP 429). Bitte warte, bevor du dich erneut verbindest.",
  "connection.error.httpClient":
    "Die Chat-Verbindung ist fehlgeschlagen (HTTP {status}).",
  "connection.error.serverError":
    "Der Chat-Server meldet einen Fehler (HTTP {status}). Bitte versuche es spaeter erneut.",
  "connection.error.reconnectExhausted":
    "Die Verbindung ging verloren und konnte nicht wiederhergestellt werden. Bitte versuche es spaeter erneut.",
  "connection.error.kicked": "Du wurdest vom Server getrennt.",
  "connection.error.banned": "Du wurdest vom Server gebannt.",
  "connection.error.secondWindow":
    "Diese Session wurde durch ein neueres Fenster ersetzt. Verbinde dich neu, um eine neue Session zu starten.",
  "connection.error.secondWindowTitle": "Session ersetzt",
  "connection.error.authFailed":
    "Die Chat-Authentifizierung ist fehlgeschlagen. Deine Session ist moeglicherweise abgelaufen.",
  "connection.error.disconnected": "Du wurdest vom Server getrennt.",
  "connection.error.clientClosed": "Die Verbindung wurde geschlossen.",
  "connection.error.unknown": "Die Verbindung wurde geschlossen ({code}).",
  "connection.error.returnToStart": "Zurueck zum Startbildschirm",
  "connection.error.reconnect": "Neu verbinden",
  "connection.error.hint":
    "Enter: zurueck zum Startbildschirm · R: neu verbinden · Ctrl+C: beenden",

  "connection.lost": "Verbindung verloren. Verbinde neu…",
  "connection.restored": "Verbindung wiederhergestellt.",

  "chat.awayBadge": "ABWESEND",
  "chat.view.console": "Konsole",
  "chat.view.room": "Raum",
  "chat.view.dialog": "Dialog",
  "chat.noEntries": "Noch keine Nachrichten.",
  "chat.logoutFailed": "Abmelden fehlgeschlagen. Die Session ist weiterhin aktiv.",
  "chat.dialog.placeholder": "Privater Dialog mit {nick}.",
  "chat.room.joining": "Betrete Raum {room}…",

  "room.info.joining": "Trete bei…",
  "room.info.joined": "Im Raum",
  "room.info.failed": "Nicht beigetreten",
  "room.info.locked": "Gesperrt",
  "room.info.topic": "Thema: {topic}",
  "room.info.topicEmpty": "Kein Thema gesetzt",
  "room.info.rights.op": "Op",
  "room.info.rights.permOp": "Perm-Op",
  "room.info.rights.tempOp": "Temp-Op",
  "room.info.joiningHint": "Warte auf den Serverbeitritt zu Raum {room}…",
  "composer.placeholder.room": "Nachricht an #{room}…",
  "composer.placeholder.dialog": "Nachricht an {nick}…",
  "composer.placeholder.none": "Tippe einen Befehl…",
  "composer.blocked.noView":
    "Oeffne einen Raum oder Dialog, bevor du eine Nachricht sendest.",
  "composer.blocked.notJoined":
    "Betrete den Raum, bevor du Nachrichten sendest.",
  "composer.blocked.disconnected":
    "Nicht verbunden – Nachricht nicht gesendet.",
  "composer.blocked.empty": "Nichts zu senden.",

  "tabs.hint": "Ctrl+Tab: naechste Ansicht · Ctrl+W: aktuellen Dialog schliessen",
  "tabs.unread": "{count} ungelesen",

  "sidebar.console": "Status",
  "sidebar.console.entry": "console",
  "sidebar.rooms": "Raeume",
  "sidebar.dialogs": "Dialoge",
  "sidebar.users": "Benutzer",
  "sidebar.empty.rooms": "Keine Raeume beigetreten",
  "sidebar.empty.dialogs": "Keine offenen Dialoge",
  "sidebar.empty.users": "Keine Benutzer",
  "sidebar.joining": "trete bei…",
  "sidebar.failed": "fehlgeschlagen",
  "sidebar.you": "du",
  "sidebar.usersCount.one": "{count} Benutzer",
  "sidebar.usersCount.other": "{count} Benutzer",

  "console.footer":
    "geschrieben von xeno · GPL-3.0-only · ohne Gewaehrleistung · forken, anpassen, teilen · Stern auf GitHub freut mich",
  "console.banner.greeting": "Hallo {user},",
  "console.banner.hint":
    "Mit /join <Raum> einen Chatraum betreten oder mit /msg <Nick> einen privaten Dialog oeffnen. /help zeigt alle Befehle.",
  "console.empty": "Noch keine Client-Log-Eintraege.",
  "console.log.session": "Session-ID von {host} holen",
  "console.log.sessionId": "Session: {session}",
  "console.log.secret": "Secret: {secret}",
  "console.log.connecting": "Verbinde mit Chat-Server auf Port {port}...",
  "console.log.streaming": "Serververbindung hergestellt.",
  "console.log.handshake": "Server-Handshake starten...",
  "console.log.sendingClientAuth": "Sende Client-Authentifizierung...",
  "console.log.sendingPassword": "Sende Passwort...",
  "console.log.loggingIn": "Als '{nick}' einloggen...",
  "console.log.loggedIn": "Erfolgreich als '{nick}' angemeldet.",
  "console.log.reconnecting":
    "Verbinde neu… (Versuch {attempt}/{maxAttempts})",
  "console.log.serverInfo":
    "Serverbegruessung erhalten (Modus {mode}, Version {version}).",
  "console.log.serverRights": "Server-Rechte: {rights}",
  "console.log.serverUserCount": "Server-Benutzeranzahl: {count}",
  "console.log.userOffline": "Benutzer '{nick}' ist nicht online (mehr).",
  "console.log.friendRequest": "Neue Freundsanfrage: {name}",
  "console.log.friendOnline": "Freund '{nick}' ist jetzt online.",
  "console.log.friendOffline": "Freund '{nick}' ist jetzt offline.",
  "console.log.friendAway": "Freund '{nick}' ist weg: {text}",
  "console.log.friendReturn": "Freund '{nick}' ist nicht mehr weg.",
  "console.log.notifications.mailSender": "Neue Mail von: {sender}",
  "console.log.notifications.guestbookSender": "Neuer Gaestebucheintrag von: {sender}",
  "console.log.notifications.giftSender": "Neues Geschenk von: {sender}",
  "console.log.notifications.blogCommentSender": "Neuer Blog-Kommentar von: {sender}",
  "console.log.awayOn": "Du bist weg. ({text})",
  "console.log.awayOff": "Du bist nicht mehr weg.",
  "console.log.dialogRejected": "Dialog abgelehnt: {nick} ({text})",
  "console.log.dialogRejectedNoText": "Dialog abgelehnt: {nick}",
  "console.log.dialogList": "Dialogliste geladen ({count} offen).",
  "console.log.rejoiningRoom": "Betrete Raum {room} erneut…",
  "console.log.connectionClosed": "Verbindung geschlossen.",
  "console.log.connectionFailed": "Server meldet einen Verbindungsfehler.",
  "console.log.friends.empty": "Deine Freundesliste ist leer.",
  "console.log.friends.summary.one":
    "Du hast {count} Freund ({online} online).",
  "console.log.friends.summary.other":
    "Du hast {count} Freunde ({online} online).",
  "console.log.friends.summaryOnline.one":
    "Du hast {count} Freund ({online} online): {names}.",
  "console.log.friends.summaryOnline.other":
    "Du hast {count} Freunde ({online} online): {names}.",
  "console.log.friends.away": "{nick} ist abwesend: {text}.",
  "console.log.friends.added":
    "Deine Freundesliste hat sich geaendert: {name} hat dich als Freund hinzugefuegt.",
  "console.log.friends.removed":
    "Deine Freundesliste hat sich geaendert: {name} hat dich als Freund entfernt.",
  "console.log.friends.failed":
    "Deine Freundesliste konnte nicht geladen werden.",
  "console.log.notifications.mail.one": "{count} neue E-Mail.",
  "console.log.notifications.mail.other": "{count} neue E-Mails.",
  "console.log.notifications.guestbook.one":
    "{count} neuer Gaestebucheintrag.",
  "console.log.notifications.guestbook.other":
    "{count} neue Gaestebucheintraege.",
  "console.log.notifications.gift.one": "{count} neues Geschenk.",
  "console.log.notifications.gift.other": "{count} neue Geschenke.",
  "console.log.notifications.imageComment.one":
    "{count} neuer Bildkommentar.",
  "console.log.notifications.imageComment.other":
    "{count} neue Bildkommentare.",
  "console.log.notifications.blogComment.one":
    "{count} neuer Blogkommentar.",
  "console.log.notifications.blogComment.other":
    "{count} neue Blogkommentare.",
  "console.log.notifications.none": "Keine neuen Benachrichtigungen.",
  "console.log.notifications.failed":
    "Benachrichtigungen konnten nicht geladen werden.",
  "console.log.spinpoints": "Spinpunkte: {count}.",
  "console.log.spinpoints.failed":
    "Spinpunkte konnten nicht geladen werden.",

  "transcript.noticePrefix": "Hinweis",
  "transcript.typing": "{nick} schreibt…",
  "transcript.time": "{time}",

  "embed.loading": "Vorschau wird geladen…",
  "embed.unavailable": "Keine Vorschau verfuegbar · Link oeffnen",
  "embed.by": "von {name}",
  "embed.provider.youtube": "YouTube",
  "embed.provider.spotify": "Spotify",
  "embed.type.video": "Video",
  "embed.type.track": "Titel",
  "embed.type.album": "Album",
  "embed.type.playlist": "Playlist",
  "embed.type.artist": "Kuenstler",
  "embed.generic.youtube": "YouTube-Video",
  "embed.generic.spotifyTrack": "Spotify-Titel",
  "embed.generic.spotifyAlbum": "Spotify-Album",
  "embed.generic.spotifyPlaylist": "Spotify-Playlist",
  "embed.generic.spotifyArtist": "Spotify-Kuenstler",

  "command.group.chat": "Chat",
  "command.group.rooms": "Raeume",
  "command.group.dialogs": "Private Dialoge",
  "command.group.moderation": "Raum-Moderation",
  "command.group.app": "Anwendung",
  "command.login.desc": "Mit gespeicherten Zugangsdaten anmelden",
  "command.auth.desc": "Konto und Netzwerk einrichten",
  "command.update.desc": "Nach Updates suchen und installieren",
  "command.join.desc": "Raum betreten (oder dorthin wechseln)",
  "command.leave.desc": "Aktuellen Raum verlassen",
  "command.rejoin.desc": "Aktuellen Raum verlassen und erneut betreten",
  "command.channels.desc": "Kanaele durchsuchen und einem Raum beitreten",
  "command.msg.desc": "Privaten Dialog oeffnen",
  "command.close.desc": "Aktuellen Dialog oder Raum schliessen",
  "command.me.desc": "Emote in den aktuellen Raum oder Dialog senden",
  "command.think.desc": "Gedanken-Emote in den aktuellen Raum oder Dialog senden",
  "command.notice.desc": "Hinweis im aktuellen Dialog senden",
  "command.session.desc": "Session-Daten fuer den Browser anzeigen",
  "command.settings.desc": "Einstellungen oeffnen (Theme, Sprache, Farben, Sidebar)",
  "command.away.desc": "Abwesenheitsnachricht setzen",
  "command.back.desc": "Abwesenheitsstatus aufheben",
  "command.clear.desc": "Aktuelles Transcript leeren",
  "command.theme.desc": "Theme wechseln (dark, light, system)",
  "command.lang.desc": "Sprache wechseln (en, de)",
  "command.np.desc": "Aktuell gespielten Titel anzeigen",
  "command.help.desc": "Verfuegbare Befehle und Tastenkuerzel anzeigen",
  "command.quit.desc": "Client beenden",
  "command.logout.desc": "Abmelden und zum Start-Screen zurueckkehren",
  "command.op.desc": "Temporaere Operator-Rechte vergeben",
  "command.deop.desc": "Operator-Rechte entziehen",
  "command.mute.desc": "Benutzer im Raum stummschalten",
  "command.demute.desc": "Stummschaltung eines Benutzers aufheben",
  "command.kick.desc": "Benutzer aus dem Raum werfen",
  "command.kickban.desc": "Benutzer werfen und bannen",
  "command.deban.desc": "Benutzer von der Bannliste entfernen",
  "command.warn.desc": "Benutzer verwarnen",
  "command.banlist.desc": "Bannliste des Raums anzeigen",
  "command.lock.desc": "Raum sperren",
  "command.unlock.desc": "Raum entsperren",

  "command.unknown": "Unbekannter Befehl: /{name}. /help zeigt alle Befehle.",
  "command.usage.join": "Verwendung: /join <Raum>",
  "command.usage.leave": "Verwendung: /leave [Raum]",
  "command.usage.msg": "Verwendung: /msg <Nick> [Nachricht]",
  "command.usage.close": "Verwendung: /close [Nick|Raum]",
  "command.usage.me": "Verwendung: /me <Text>",
  "command.usage.think": "Verwendung: /think <Text>",
  "command.usage.notice": "Verwendung: /notice <Text>",
  "command.usage.away": "Verwendung: /away <Nachricht>",
  "command.usage.target.nick": "Verwendung: /{command} <Nick>",
  "command.usage.warn": "Verwendung: /warn <Nick> <Nachricht>",
  "command.usage.theme": "Verwendung: /theme [dark|light|system]",
  "command.usage.lang": "Verwendung: /lang [en|de]",
  "command.usage.np": "Verwendung: /np [login|logout]",
  "command.notInRoom": "Betrete zuerst einen Raum.",
  "command.noRoom": "Du bist nicht im Raum {room}.",
  "command.noView": "Oeffne zuerst einen Raum oder Dialog.",
  "command.notOperator": "Du benoetigst Operator-Rechte in diesem Raum.",
  "command.noDialog": "Oeffne zuerst einen Dialog.",
  "command.closeNotFound":
    "Kein Dialog und kein Raum mit dem Namen {name} ist geoeffnet.",
  "command.selfDialog": "Du kannst keinen Dialog mit dir selbst oeffnen.",
  "command.roomJoined": "Betrete Raum {room}…",
  "command.roomLeft": "Du hast Raum {room} verlassen.",
  "command.roomRejoined": "Betrete Raum {room} erneut…",
  "command.dialogOpened": "Dialog mit {nick} geoeffnet.",
  "command.dialogClosed": "Dialog mit {nick} geschlossen.",
  "command.awaySet": "Du bist jetzt abwesend: {text}",
  "command.awayCleared": "Du bist wieder da.",
  "command.notAway": "Du bist nicht abwesend.",
  "command.awayEmpty":
    "Die Abwesenheitsnachricht ist nach dem Entfernen von Zahlen und Links leer, daher bist du wieder da.",
  "command.themeSet": "Theme auf {theme} gesetzt.",
  "command.themeInvalid":
    "Unbekanntes Theme: {name}. Verfuegbar: {themes}.",
  "command.langSet": "Sprache auf {language} gesetzt.",
  "command.langInvalid":
    "Unbekannte Sprache: {code}. Verfuegbar: {codes}.",
  "command.cleared": "Transcript geleert.",
  "command.nothingToClear": "Es gibt kein Transcript zum Leeren.",
  "command.banListHeader": "Bannliste fuer {room}:",
  "command.banListEmpty": "Die Bannliste von {room} ist leer.",
  "command.banListEntry": "{nick}: {reason}",
  "command.banListNoRoom": "Betrete einen Raum, um dessen Bannliste zu sehen.",
  "command.lockRequested": "Sperranfrage fuer {room} gesendet.",
  "command.unlockRequested": "Entsperranfrage fuer {room} gesendet.",
  "command.moderationSent": "Moderationsaktion gesendet: /{command} {nick}",
  "command.warnSent": "Verwarnung an {nick} gesendet.",
  "command.notSent": "Nicht gesendet – du bist nicht verbunden.",
  "command.np.fetching": "Aktuelle Wiedergabe wird abgerufen…",
  "command.np.loginPending":
    "Warte auf die Spotify-Autorisierung im Browser…",
  "command.np.playing": "Laeuft gerade: {title} — {artist}",
  "command.np.playingNoArtist": "Laeuft gerade: {title}",
  "command.np.paused": "Pausiert: {title} — {artist}",
  "command.np.pausedNoArtist": "Pausiert: {title}",
  "command.np.nothingPlaying": "Es laeuft gerade nichts.",
  "command.np.loggedIn": "Spotify-Anmeldung abgeschlossen.",
  "command.np.loggedOut": "Spotify-Anmeldung entfernt.",
  "command.np.error.notConfigured":
    "Spotify ist in diesem Build nicht konfiguriert.",
  "command.np.error.brokerInvalid":
    "SPOTIFY_BROKER_URL muss eine HTTPS-URL sein (zum Beispiel https://spotify.spinshell.xenoit.de).",
  "command.np.error.notAuthenticated":
    "Nicht bei Spotify angemeldet. Starte zuerst /np login.",
  "command.np.error.loginInProgress":
    "Eine Spotify-Anmeldung laeuft bereits.",
  "command.np.error.loginCancelled": "Spotify-Anmeldung abgebrochen.",
  "command.np.error.loginTimeout":
    "Spotify-Anmeldung zeitlich abgelaufen. Starte /np login erneut.",
  "command.np.error.authDenied": "Spotify-Autorisierung wurde abgelehnt.",
  "command.np.error.authFailed": "Spotify-Autorisierung fehlgeschlagen.",
  "command.np.error.unavailable":
    "Die Spotify-Anmeldung ist voruebergehend nicht verfuegbar. Versuche es spaeter erneut.",
  "command.np.error.reauthRequired":
    "Spotify-Anmeldung abgelaufen. Starte /np login erneut.",
  "command.np.error.forbidden":
    "Spotify verweigert den Zugriff auf den aktuell gespielten Titel.",
  "command.np.error.rateLimited":
    "Spotify begrenzt gerade die Anfragen. Versuche es kurz spaeter erneut.",
  "command.np.error.server":
    "Spotify ist derzeit nicht erreichbar. Versuche es kurz spaeter erneut.",
  "command.np.error.timeout": "Die Spotify-Anfrage hat das Zeitlimit ueberschritten.",
  "command.np.error.network": "Spotify konnte nicht erreicht werden.",
  "command.np.error.invalidResponse":
    "Spotify hat eine unerwartete Antwort geliefert.",
  "command.np.error.http": "Die Spotify-Anfrage ist fehlgeschlagen.",
  "command.np.error.aborted": "Die Spotify-Anfrage wurde abgebrochen.",

  "palette.title": "Befehle",
  "palette.placeholder": "Tippen zum Filtern der Befehle…",
  "palette.empty": "Keine passenden Befehle",
  "palette.hint": "↑/↓: auswaehlen · Enter: einfuegen",

  "suggestions.hint": "↑/↓: auswaehlen · Enter: einfuegen · Esc: schliessen",

  "picker.tab.emojis": "Emojis",
  "picker.recent.empty": "Noch nichts verwendet.",
  "picker.hint": "←↑↓→: waehlen · Enter: einfuegen",

  "help.title": "Hilfe",
  "help.commands": "Slash-Befehle",
  "help.keys": "Tastenkuerzel",
  "help.key.column": "Taste",
  "help.action.column": "Aktion",
  "help.key.tab": "Tab / Shift+Tab",
  "help.key.tab.desc": "Nicks im Eingabefeld vervollstaendigen",
  "help.key.views": "Ctrl+Tab / Ctrl+Shift+Tab",
  "help.key.views.desc":
    "Zwischen Konsole, offenen Raeumen und Dialogen wechseln",
  "help.key.palette": "Ctrl+P",
  "help.key.palette.desc": "Befehlspalette oeffnen",
  "help.key.sidebar": "Ctrl+B",
  "help.key.sidebar.desc": "Sidebar ein- oder ausblenden",
  "help.key.close": "Ctrl+W",
  "help.key.close.desc": "Aktuellen Dialog schliessen",
  "help.key.detach": "Ctrl+A, D",
  "help.key.detach.desc":
    "Oberflaeche trennen; spaeter mit `spinshell --continue` fortsetzen",
  "help.key.escape": "Esc",
  "help.key.escape.desc":
    "Overlays schliessen, Eingabe abbrechen oder Menue oeffnen",
  "help.key.scroll": "PgUp / PgDn / Home / End",
  "help.key.scroll.desc": "Transcript scrollen",
  "help.key.quit": "Ctrl+C",
  "help.key.quit.desc": "Client beenden",
  "help.hint": "Ctrl+P: Befehlspalette",
  "help.args": "Argumente",

  "session.title": "Session-Daten",
  "session.warning":
    "Halte diese Daten geheim. Wer Session-ID oder Secret kennt, kann auf dein Konto zugreifen.",
  "session.sessionId": "Session-ID",
  "session.secret": "Secret",
  "session.loginUrl": "Browser-Login-Link",
  "session.browserHint":
    "Oeffne diesen Link im Browser und klicke auf den Bestaetigungs-Button. Der Web-Chat bleibt deaktiviert und stoert diesen Client nicht.",

  "spotify.login.title": "Spotify-Anmeldung",
  "spotify.login.info":
    "Melde dich im Browser bei Spotify an, um dein Konto zu verbinden. spinshell wartet im Hintergrund auf die Bestaetigung.",
  "spotify.login.url": "Spotify-Login-Link",
  "spotify.login.browserHint":
    "Falls sich der Browser nicht automatisch geoeffnet hat, nutze den Link oben. Die Anmeldung wird nach der Freigabe automatisch abgeschlossen.",

  "settings.title": "Einstellungen",
  "settings.subtitle": "Darstellung, Sprache, Layout und Verhalten anpassen.",
  "settings.tab.general": "Allgemein",
  "settings.tab.colors": "Farben",
  "settings.tab.formatting": "Formatierung",
  "settings.tab.templates": "Vorlagen",
  "settings.theme": "Theme",
  "settings.theme.desc": "Dunkel, hell oder Systemeinstellung",
  "settings.language": "Sprache",
  "settings.language.desc": "Sprache der Oberflaeche",
  "settings.sidebar": "Sidebar",
  "settings.sidebar.auto": "Automatisch",
  "settings.sidebar.shown": "Sichtbar",
  "settings.sidebar.hidden": "Ausgeblendet",
  "settings.sidebar.desc":
    "Automatisch blendet die Sidebar bei schmalen Terminals aus",
  "settings.sidebarPosition": "Sidebar-Position",
  "settings.sidebarPosition.right": "Rechts",
  "settings.sidebarPosition.left": "Links",
  "settings.sidebarPosition.desc": "Sidebar rechts oder links anzeigen",
  "settings.rejoinOnIdle": "Rejoin bei Idle",
  "settings.rejoinOnIdle.off": "Aus",
  "settings.rejoinOnIdle.on": "An",
  "settings.rejoinOnIdle.desc":
    "Raum nach zu langer Stummheit automatisch wieder betreten",
  "settings.highlightMentions": "Erwaehnungen hervorheben",
  "settings.highlightMentions.off": "Aus",
  "settings.highlightMentions.on": "An",
  "settings.highlightMentions.desc":
    "Chat-Nachrichten kennzeichnen, die deinen Nicknamen erwaehnen",
  "settings.autoUpdateCheck": "Update-Check beim Start",
  "settings.autoUpdateCheck.off": "Aus",
  "settings.autoUpdateCheck.on": "An",
  "settings.autoUpdateCheck.desc":
    "Beim Start im Hintergrund nach Updates suchen",
  "settings.chatBufferLimit": "Chat-Pufferlimit",
  "settings.chatBufferLimit.desc":
    "Maximale Eintraege pro Raum, Dialog und Konsole",
  "settings.terminalBackground": "Terminalhintergrund",
  "settings.terminalBackground.off": "Aus",
  "settings.terminalBackground.on": "An",
  "settings.terminalBackground.desc":
    "Terminalhintergrund an das aktive Theme anpassen (OSC 11)",
  "settings.imageProtocol": "Grafikprotokoll",
  "settings.imageProtocol.auto": "Auto",
  "settings.imageProtocol.sixel": "Sixel",
  "settings.imageProtocol.kitty": "Kitty",
  "settings.imageProtocol.iterm2": "iTerm2",
  "settings.imageProtocol.desc":
    "Protokoll fuer Bilder in Chat, Profilbildern und Linkvorschauen",
  "settings.showTimestamps": "Zeitstempel anzeigen",
  "settings.showTimestamps.off": "Aus",
  "settings.showTimestamps.on": "An",
  "settings.showTimestamps.desc":
    "Zeitspalte in Chat-Nachrichten anzeigen",
  "settings.showAwayBackMessages": "Away/Back-Meldungen anzeigen",
  "settings.showAwayBackMessages.off": "Aus",
  "settings.showAwayBackMessages.on": "An",
  "settings.showAwayBackMessages.desc":
    "Abwesenheits- und Rueckkehr-Meldungen in Raeumen anzeigen",
  "settings.hint":
    "↑/↓: auswaehlen · ←/→: aendern · Enter: wechseln",
  "settings.hint.mouse": "Maus: Wert oder ‹ › anklicken, um zu wechseln",
  "settings.hint.tabs": "Tab / Shift+Tab: Tab wechseln",

  "settings.tab.privacy": "Datenschutz",
  "settings.privacy.subtitle":
    "Dialogannahme steuern und automatische Nachrichten konfigurieren.",
  "settings.privacy.group.dialog": "Dialog",
  "settings.privacy.group.autoMessages": "Auto-Nachrichten",
  "settings.privacy.acceptAll": "Alle Dialoge annehmen",
  "settings.privacy.acceptAll.desc": "Alle eingehenden Dialoge annehmen.",
  "settings.privacy.rejectNew": "Neue Dialoge ablehnen",
  "settings.privacy.rejectNew.desc":
    "Dialoge von Nutzern ohne offenen Dialog ablehnen.",
  "settings.privacy.friendsOnly": "Nur Dialoge von Freunden annehmen",
  "settings.privacy.friendsOnly.desc":
    "Neue Dialoge nur aus der Freundesliste annehmen.",
  "settings.privacy.friendsChannel": "Nur Freunde und Channel annehmen",
  "settings.privacy.friendsChannel.desc":
    "Freunde und Nutzer in einem eigenen Raum annehmen.",
  "settings.privacy.limitDialogs": "Anzahl Dialoge begrenzen",
  "settings.privacy.limitDialogs.desc":
    "Neue Dialoge ablehnen, wenn das Maximum offen ist.",
  "settings.privacy.maximum": "Maximum",
  "settings.privacy.maximum.desc":
    "Maximale Anzahl offener Dialoge (ganze Zahl).",
  "settings.privacy.sendReject": "Ablehnungshinweis senden",
  "settings.privacy.sendReject.desc":
    "Ablehnungstext an den Nutzer senden.",
  "settings.privacy.rejectMessage": "Ablehnungstext",
  "settings.privacy.rejectMessage.desc":
    "Nachricht bei abgelehntem Dialog.",
  "settings.privacy.autoJoin": "Auto-Join-Nachricht aktivieren",
  "settings.privacy.autoJoin.desc": "Automatische Join-Nachricht nutzen.",
  "settings.privacy.joinMessage": "Join-Nachricht",
  "settings.privacy.joinMessage.desc":
    `Text fuer automatische Joins (${reveal("f15IXkZ/")}-Platzhalter erlaubt).`,
  "settings.privacy.autoLeave": "Auto-Leave-Nachricht aktivieren",
  "settings.privacy.autoLeave.desc": "Automatische Leave-Nachricht nutzen.",
  "settings.privacy.leaveMessage": "Leave-Nachricht",
  "settings.privacy.leaveMessage.desc":
    "Text fuer automatische Leaves.",
  "settings.privacy.warning": "Warnung",
  "settings.privacy.warning.desc": "Warntext fuer die Warn-Aktion.",
  "settings.privacy.warningMessage": "Warntext",
  "settings.privacy.warningMessage.desc":
    "Warntext fuer die Warn-Aktion.",
  "settings.privacy.autoAway": "Auto-Away-Nachricht aktivieren",
  "settings.privacy.autoAway.desc":
    "Abwesenheitsantwort auf eingehende Dialoge senden.",
  "settings.privacy.awayMessage": "Abwesenheitsnachricht",
  "settings.privacy.awayMessage.desc":
    `Auto-Away-Text (${reveal("f15IXkZ/")}-Platzhalter erlaubt).`,
  "settings.privacy.on": "An",
  "settings.privacy.off": "Aus",
  "settings.privacy.selected": "Ausgewaehlt",
  "settings.privacy.unselected": "Nicht ausgewaehlt",
  "settings.privacy.hint":
    "Hoch/Runter: waehlen - Links/Rechts: aendern - Enter: wechseln/bearbeiten",
  "settings.privacy.hint.mouse":
    "Maus: Wert oder < > anklicken, um zu wechseln",
  "settings.privacy.edit": "Bearbeiten: {name}",
  "settings.privacy.editHint": "Enter: uebernehmen - Esc: abbrechen",
  "settings.privacy.invalidNumber": "Bitte eine ganze Zahl eingeben.",

  "settings.formatting.subtitle":
    "Darstellung von Nicknamen, Chat-Text, Benutzerliste und Eingabefeld waehlen.",
  "settings.formatting.nicknames": "Nicknamen",
  "settings.formatting.nicknames.desc":
    "Nicknamen im Chat und in Systemereignissen",
  "settings.formatting.chat": "Chat-Text",
  "settings.formatting.chat.desc":
    "Nachrichten-, Emote-, Hinweis- und Systemtext",
  "settings.formatting.userList": "Benutzerliste",
  "settings.formatting.userList.desc":
    "Nicknamen in der Sidebar-Benutzerliste",
  "settings.formatting.input": "Eingabefeld",
  "settings.formatting.input.desc": "Text im Chat-Eingabefeld",
  "settings.formatting.normal": "Normal",
  "settings.formatting.bold": "Fett",
  "settings.formatting.italic": "Kursiv",

  "settings.templates.subtitle":
    "Ausgabe von Nicknamen, Chat, Ereignissen und Now Playing anpassen.",
  "settings.templates.group.general": "Allgemein",
  "settings.templates.group.chat": "Chat",
  "settings.templates.group.room": "Raumereignisse",
  "settings.templates.group.dialog": "Dialogereignisse",
  "settings.templates.group.connection": "Verbindung",
  "settings.templates.group.nowPlaying": "Now Playing",
  "settings.templates.row.nickname": "Nickname",
  "settings.templates.row.chat.message": "Chat-Nachricht",
  "settings.templates.row.chat.emote": "Emote",
  "settings.templates.row.chat.notice": "Hinweis",
  "settings.templates.row.room.userJoined": "Nutzer betritt Raum",
  "settings.templates.row.room.userAway": "Nutzer ist abwesend",
  "settings.templates.row.room.userBack": "Nutzer ist zurueck",
  "settings.templates.row.room.joinError.D":
    "Beitrittsfehler: kein Zugang",
  "settings.templates.row.room.joinError.F":
    "Beitrittsfehler: gesperrt",
  "settings.templates.row.room.joinError.G":
    "Beitrittsfehler: Erstellung deaktiviert",
  "settings.templates.row.room.joinError.H":
    "Beitrittsfehler: nur registrierte Nutzer",
  "settings.templates.row.room.joinError.I":
    "Beitrittsfehler: nur VIP",
  "settings.templates.row.room.joinError.J":
    "Beitrittsfehler: zu viele Raeume",
  "settings.templates.row.room.joinError.K":
    "Beitrittsfehler: ungueltiger Raumname",
  "settings.templates.row.room.joinError.N":
    "Beitrittsfehler: zu schneller Beitritt",
  "settings.templates.row.room.joinError.O":
    "Beitrittsfehler: Account zu neu",
  "settings.templates.row.room.joinError.P":
    "Beitrittsfehler: nur Mitglieder",
  "settings.templates.row.room.joinError.S":
    "Beitrittsfehler: nicht verfuegbar",
  "settings.templates.row.room.joinError.T":
    "Beitrittsfehler: Raum voll",
  "settings.templates.row.room.joinError.U":
    "Beitrittsfehler: zu viele Raeume betreten",
  "settings.templates.row.room.selfLeft": "Du verlaesst Raum",
  "settings.templates.row.room.selfLogout":
    "Du verlaesst Raum (Logout)",
  "settings.templates.row.room.kicked": "Du wirst gekickt",
  "settings.templates.row.room.kickedBy":
    "Du wirst von Nutzer gekickt",
  "settings.templates.row.room.serverKicked":
    "Du wirst vom Server gekickt",
  "settings.templates.row.room.selfIdle": "Du verlaesst Raum (idle)",
  "settings.templates.row.room.selfLeftGeneric":
    "Du verlaesst Raum (Code)",
  "settings.templates.row.room.userLeft": "Nutzer verlaesst Raum",
  "settings.templates.row.room.userLogout":
    "Nutzer verlaesst Raum (Logout)",
  "settings.templates.row.room.userKicked":
    "Nutzer von Operator gekickt",
  "settings.templates.row.room.userKickedBy": "Nutzer von Nutzer gekickt",
  "settings.templates.row.room.userServerKicked":
    "Nutzer vom Server gekickt",
  "settings.templates.row.room.userIdle":
    "Nutzer verlaesst Raum (idle)",
  "settings.templates.row.room.usersIdle":
    "Nutzer verlassen Raum (idle)",
  "settings.templates.row.room.userRemovedBy":
    "Nutzer von Nutzer entfernt",
  "settings.templates.row.room.rights.op":
    "Operator vergeben (durch Nutzer)",
  "settings.templates.row.room.rights.opSystem":
    "Operator vergeben (System)",
  "settings.templates.row.room.rights.deop":
    "Operator entzogen (durch Nutzer)",
  "settings.templates.row.room.rights.deopSystem":
    "Operator entzogen (System)",
  "settings.templates.row.room.rights.mute":
    "Nutzer stummgeschaltet (durch Nutzer)",
  "settings.templates.row.room.rights.muteSystem":
    "Nutzer stummgeschaltet (System)",
  "settings.templates.row.room.rights.demute":
    "Stummschaltung aufgehoben (durch Nutzer)",
  "settings.templates.row.room.rights.demuteSystem":
    "Stummschaltung aufgehoben (System)",
  "settings.templates.row.room.rights.deban":
    "Nutzer entbannt (durch Nutzer)",
  "settings.templates.row.room.rights.debanSystem":
    "Nutzer entbannt (System)",
  "settings.templates.row.room.status.nospam": "No-Spam-Modus",
  "settings.templates.row.room.status.notempops":
    "Temporaere Operatoren deaktiviert",
  "settings.templates.row.room.warned.self": "Du wirst verwarnt",
  "settings.templates.row.room.warned.selfReason":
    "Du wirst verwarnt (Grund)",
  "settings.templates.row.room.warned.other": "Nutzer verwarnt",
  "settings.templates.row.dialog.newIncoming": "Eingehender Dialog",
  "settings.templates.row.dialog.blocked.toomany":
    "Dialog blockiert (zu viele)",
  "settings.templates.row.dialog.blocked.contact":
    "Dialog blockiert (Kontakt)",
  "settings.templates.row.dialog.blocked.general": "Dialog blockiert",
  "settings.templates.row.dialog.state.online": "Nutzer online",
  "settings.templates.row.dialog.state.offline": "Nutzer offline",
  "settings.templates.row.dialog.state.reconnect":
    "Nutzer verbindet neu",
  "settings.templates.row.dialog.away.off": "Nutzer nicht mehr abwesend",
  "settings.templates.row.dialog.away.on": "Nutzer abwesend",
  "settings.templates.row.dialog.away.onWithText":
    "Nutzer abwesend (mit Text)",
  "settings.templates.row.dialog.status.nospam":
    "Dialog No-Spam-Modus",
  "settings.templates.row.connection.lost": "Verbindung verloren",
  "settings.templates.row.connection.restored":
    "Verbindung wiederhergestellt",
  "settings.templates.row.command.np.playing": "Laeuft",
  "settings.templates.row.command.np.playingNoArtist":
    "Laeuft (ohne Interpret)",
  "settings.templates.row.command.np.paused": "Pausiert",
  "settings.templates.row.command.np.pausedNoArtist":
    "Pausiert (ohne Interpret)",
  "settings.templates.row.command.np.nothingPlaying": "Nichts spielt",
  "settings.templates.hint":
    "Hoch/Runter: waehlen · Enter: bearbeiten · Entf: zuruecksetzen",
  "settings.templates.hint.mouse":
    "Maus: Zeile anklicken zum Bearbeiten, ↺ zum Zuruecksetzen",
  "settings.templates.edit": "Bearbeiten: {name}",
  "settings.templates.placeholder": "Vorlage",
  "settings.templates.editHint": "Enter: uebernehmen · Esc: abbrechen",
  "settings.templates.variables": "Variablen: {variables}",
  "settings.templates.variablesNone": "keine",
  "settings.templates.preview": "Vorschau: {preview}",

  "settings.colors.subtitle":
    "Chat- und Oberflaechenfarben anpassen. Aenderungen wirken sofort.",
  "settings.colors.group.chat": "Chat",
  "settings.colors.group.interface": "Oberflaeche",
  "settings.colors.hint":
    "↑/↓: auswaehlen · ←/→: Farbe · Enter: Hex bearbeiten · Entf: zuruecksetzen",
  "settings.colors.hint.mouse":
    "Maus: ‹ › anklicken zum Wechseln, Hex-Wert anklicken zum Bearbeiten, ↺ zum Zuruecksetzen",
  "settings.colors.edit": "Hex-Farbe fuer {name}",
  "settings.colors.placeholder": "#rrggbb",
  "settings.colors.editHint": "Enter: uebernehmen · Esc: abbrechen",
  "settings.colors.invalid": "Ungueltige Hex-Farbe – nutze #rrggbb.",
  "settings.colors.transparency": "Transparenz",
  "settings.colors.transparency.desc":
    "Terminalhintergrund durchscheinen lassen, statt das Fenster zu fuellen",
  "settings.colors.transparency.off": "Aus",
  "settings.colors.transparency.on": "An",
  "settings.colors.resetAll": "Alle Farben zuruecksetzen",
  "settings.colors.resetAll.desc":
    "Alle Farben auf die Standardwerte des aktiven Themes zuruecksetzen",
  "settings.color.chat.message": "Nachrichtentext",
  "settings.color.chat.message.desc": "Text normaler Chat-Nachrichten",
  "settings.color.chat.emote": "Emote-Text",
  "settings.color.chat.emote.desc": "Text von /me-Emotes",
  "settings.color.chat.notice": "Hinweis-Text",
  "settings.color.chat.notice.desc": "Text von /notice-Ankuendigungen",
  "settings.color.chat.error": "Fehlermeldungen",
  "settings.color.chat.error.desc": "Text lokaler Fehlereintraege",
  "settings.color.chat.system": "System-Klammern",
  "settings.color.chat.system.desc": "Klammern neutraler Systemereignisse",
  "settings.color.chat.systemText": "System-Text",
  "settings.color.chat.systemText.desc": "Text neutraler Systemereignisse",
  "settings.color.chat.join": "Beitritts-Klammern",
  "settings.color.chat.join.desc":
    "Klammern und Pfeile von Nutzern, die einen Raum betreten",
  "settings.color.chat.joinText": "Beitritts-Text",
  "settings.color.chat.joinText.desc":
    "Text von Nutzern, die einen Raum betreten",
  "settings.color.chat.leave": "Verlassen-Klammern",
  "settings.color.chat.leave.desc":
    "Klammern und Pfeile von Nutzern, die einen Raum verlassen oder gekickt werden",
  "settings.color.chat.leaveText": "Verlassen-Text",
  "settings.color.chat.leaveText.desc":
    "Text von Nutzern, die einen Raum verlassen oder gekickt werden",
  "settings.color.chat.warning": "Warnungs-Klammern",
  "settings.color.chat.warning.desc":
    "Marker und Klammern von Warnungen im Verlauf",
  "settings.color.chat.warningText": "Warnungs-Text",
  "settings.color.chat.warningText.desc":
    "Text hervorgehobener Warnungen im Verlauf",
  "settings.color.chat.genderMale": "Maennliche Gender-Farbe",
  "settings.color.chat.genderMale.desc":
    "Klammern und Symbole maennlicher Nutzer",
  "settings.color.chat.genderFemale": "Weibliche Gender-Farbe",
  "settings.color.chat.genderFemale.desc":
    "Klammern und Symbole weiblicher Nutzer",
  "settings.color.chat.genderNeutral": "Neutrale Gender-Farbe",
  "settings.color.chat.genderNeutral.desc":
    "Klammern fuer Nutzer ohne Gender-Flag",
  "settings.color.chat.nick": "Nicknamen",
  "settings.color.chat.nick.desc": "Standardfarbe fuer Nicknamen",
  "settings.color.chat.nickOwner": "Raumbesitzer",
  "settings.color.chat.nickOwner.desc":
    "Nicknamen permanenter Operatoren",
  "settings.color.chat.nickOp": "Operatoren",
  "settings.color.chat.nickOp.desc": "Nicknamen von Raum-Operatoren",
  "settings.color.chat.nickPrivate": "Private Nutzer",
  "settings.color.chat.nickPrivate.desc": "Nicknamen mit privatem Status",
  "settings.color.chat.nickSelf": "Eigener Nickname",
  "settings.color.chat.nickSelf.desc": "Dein Nickname im Verlauf",
  "settings.color.chat.nickDialog": "Dialog-Nicknamen",
  "settings.color.chat.nickDialog.desc": "Nicknamen in privaten Dialogen",
  "settings.color.chat.timestamp": "Zeitstempel",
  "settings.color.chat.timestamp.desc": "Zeitspalte im Verlauf",
  "settings.color.chat.typing": "Tippanzeige",
  "settings.color.chat.typing.desc": "Tipp-Hinweis in privaten Dialogen",
  "settings.color.chat.mention": "Erwaehnungs-Hervorhebung",
  "settings.color.chat.mention.desc":
    "Textfarbe von Nachrichten, die deinen Nicknamen erwaehnen",
  "settings.color.ui.accent": "Akzent",
  "settings.color.ui.accent.desc":
    "Fokus, Hervorhebungen und aktive Steuerelemente",
  "settings.color.ui.accentHovered": "Akzent (Hover)",
  "settings.color.ui.accentHovered.desc":
    "Hover-Farbe fuer hervorgehobene Links und Hinweise",
  "settings.color.ui.interactive": "Interaktiv",
  "settings.color.ui.interactive.desc": "Sekundaere Hervorhebungen und Links",
  "settings.color.ui.text": "Text",
  "settings.color.ui.text.desc": "Primaere Textfarbe",
  "settings.color.ui.textMuted": "Gedaempfter Text",
  "settings.color.ui.textMuted.desc": "Sekundaere Textfarbe",
  "settings.color.ui.textFaint": "Blasser Text",
  "settings.color.ui.textFaint.desc": "Hinweise und tertiaerer Text",
  "settings.color.ui.background": "Hintergrund",
  "settings.color.ui.background.desc": "Hauptfenster-Hintergrund",
  "settings.color.ui.backgroundRaised": "Erhoehter Hintergrund",
  "settings.color.ui.backgroundRaised.desc":
    "Panels, Karten und Composer",
  "settings.color.ui.backgroundOverlay": "Overlay-Hintergrund",
  "settings.color.ui.backgroundOverlay.desc": "Hintergrund fuer Overlays",
  "settings.color.ui.backgroundInput": "Eingabehintergrund",
  "settings.color.ui.backgroundInput.desc": "Hintergrund von Eingabefeldern",
  "settings.color.ui.backgroundHovered": "Hover-Hintergrund",
  "settings.color.ui.backgroundHovered.desc":
    "Hervorhebung fuer ueberfahrene Eintraege",
  "settings.color.ui.backgroundSelected": "Auswahlhintergrund",
  "settings.color.ui.backgroundSelected.desc":
    "Hervorhebung fuer ausgewaehlte Eintraege",
  "settings.color.ui.border": "Rahmen",
  "settings.color.ui.border.desc": "Standard-Rahmenfarbe",
  "settings.color.ui.borderMuted": "Gedaempfter Rahmen",
  "settings.color.ui.borderMuted.desc": "Dezente Trennlinien und Rahmen",
  "settings.color.ui.borderFocused": "Fokus-Rahmen",
  "settings.color.ui.borderFocused.desc": "Rahmen fokussierter Eingaben",
  "settings.color.ui.borderSelected": "Auswahlrahmen",
  "settings.color.ui.borderSelected.desc": "Rahmen ausgewaehlter Elemente",
  "settings.color.ui.scrollbarTrack": "Scrollbalken-Spur",
  "settings.color.ui.scrollbarTrack.desc": "Hintergrund von Scrollbalken",
  "settings.color.ui.scrollbarThumb": "Scrollbalken-Griff",
  "settings.color.ui.scrollbarThumb.desc": "Beweglicher Scrollbalken-Griff",
  "settings.color.ui.statusInfo": "Info-Status",
  "settings.color.ui.statusInfo.desc": "Informationsstatus und Hinweise",
  "settings.color.ui.statusSuccess": "Erfolgs-Status",
  "settings.color.ui.statusSuccess.desc":
    "Erfolg und Verbindungsstatus",
  "settings.color.ui.statusWarning": "Warnstatus",
  "settings.color.ui.statusWarning.desc":
    "Warnungen und Verbindungsaufbau",
  "settings.color.ui.statusError": "Fehlerstatus",
  "settings.color.ui.statusError.desc":
    "Fehler und Verbindungsfehler",
  "settings.color.ui.primary": "Primaere Aktion",
  "settings.color.ui.primary.desc": "Hintergrund primaerer Aktionen",
  "settings.color.ui.primaryHovered": "Primaere Aktion (Hover)",
  "settings.color.ui.primaryHovered.desc":
    "Hover-Hintergrund primaerer Aktionen",
  "settings.color.ui.primaryText": "Text primaerer Aktion",
  "settings.color.ui.primaryText.desc": "Text auf primaeren Aktionen",
  "settings.color.ui.logoMint": "Logo-Akzent",
  "settings.color.ui.logoMint.desc":
    "Minzfarbe des spinshell-Schriftzugs",
  "settings.color.ui.logoShade": "Logo-Schatten",
  "settings.color.ui.logoShade.desc":
    "Schattierte Pixel des spinshell-Schriftzugs",
  "settings.color.ui.embedYoutube": "YouTube-Akzent",
  "settings.color.ui.embedYoutube.desc":
    "Akzentfarbe fuer YouTube-Einbettungen",
  "settings.color.ui.embedSpotify": "Spotify-Akzent",
  "settings.color.ui.embedSpotify.desc":
    "Akzentfarbe fuer Spotify-Einbettungen",

  "banlist.title": "Bannliste",
  "banlist.room": "Raum: {room}",
  "banlist.empty": "Keine gebannten Benutzer in diesem Raum.",

  "channels.title": "Kanaele",
  "channels.subtitle": "Kanal waehlen und mit Enter beitreten.",
  "channels.loading": "Kanaele werden geladen…",
  "channels.empty": "Keine Kanaele verfuegbar.",
  "channels.group": "Gruppe",
  "channels.usersFull": "Voll",
  "channels.hint": "Hoch/Runter: waehlen · Enter: beitreten",
  "channels.retryHint": "Enter: erneut versuchen",
  "channels.joinFailed": "Beitritt zu {channel} fehlgeschlagen.",
  "channels.error.http": "Kanalabfrage fehlgeschlagen (HTTP-Fehler).",
  "channels.error.rateLimited":
    "Kanalabfrage wurde gedrosselt. Bitte spaeter erneut versuchen.",
  "channels.error.server":
    "Serverfehler bei der Kanalabfrage. Bitte spaeter erneut versuchen.",
  "channels.error.timeout": "Zeitueberschreitung bei der Kanalabfrage.",
  "channels.error.network":
    "Kanalabfrage fehlgeschlagen (Netzwerkfehler).",
  "channels.error.invalidResponse":
    "Ungueltige Antwort der Kanal-API.",
  "channels.error.missingSession":
    "Nicht angemeldet. Bitte erneut einloggen, um Kanaele zu laden.",
  "channels.error.unknown": "Kanaele konnten nicht geladen werden.",

  "theme.dark": "Dunkel",
  "theme.light": "Hell",
  "theme.system": "System",
  "theme.opencodeDark": "OpenCode Dark",
  "theme.opencodeLight": "OpenCode Light",
  "lang.en": "English",
  "lang.de": "Deutsch",

  "room.userJoined": "{nick} hat den Raum betreten.",
  "room.userAway": "{nick} ist abwesend.",
  "room.userBack": "{nick} ist zurueck.",
  "room.joinError.D": "Raum {room} ist fuer dich nicht zugaenglich.",
  "room.joinError.F": "Raum {room} ist gesperrt.",
  "room.joinError.G": "Das Erstellen von Raeumen ist deaktiviert.",
  "room.joinError.H": "Raum {room} ist nur fuer registrierte Benutzer.",
  "room.joinError.I": "Raum {room} ist nur fuer VIP-Benutzer.",
  "room.joinError.J": "Raum {room} konnte nicht angelegt werden (zu viele Raeume).",
  "room.joinError.K":
    "Raum {room} konnte nicht angelegt werden (unzulaessiger Raumname).",
  "room.joinError.N":
    "Du betrittst Raeume zu schnell. Bitte warte einen Moment.",
  "room.joinError.O":
    "Raum {room} ist fuer dein Account-Alter nicht verfuegbar.",
  "room.joinError.P": "Raum {room} ist nur fuer Mitglieder.",
  "room.joinError.S": "Raum {room} kann im Moment nicht betreten werden.",
  "room.joinError.T": "Raum {room} ist voll.",
  "room.joinError.U": "Du hast zu viele Raeume betreten.",
  "room.selfLeft": "Du hast Raum {room} verlassen.",
  "room.selfLogout": "Du hast Raum {room} verlassen (Logout).",
  "room.kicked": "Du wurdest aus Raum {room} geworfen (von einem Operator).",
  "room.kickedBy": "Du wurdest aus Raum {room} geworfen (von {by}).",
  "room.serverKicked": "Du wurdest aus Raum {room} geworfen (vom Server).",
  "room.selfIdle": "Du hast Raum {room} verlassen (zu lange stumm).",
  "room.selfLeftGeneric": "Du hast Raum {room} verlassen ({code}).",
  "room.userLeft": "{nick} hat den Raum verlassen.",
  "room.userLogout": "{nick} hat den Raum verlassen (Logout).",
  "room.userKicked":
    "{nick} hat den Raum verlassen (von einem Operator gekickt).",
  "room.userKickedBy": "{nick} hat den Raum verlassen (von {by} gekickt).",
  "room.userServerKicked":
    "{nick} hat den Raum verlassen (vom Server gekickt).",
  "room.userIdle": "{nick} hat den Raum verlassen (zu lange stumm).",
  "room.usersIdle": "{nicks} haben den Raum verlassen (zu lange stumm).",
  "room.userRemovedBy": "{nick} hat den Raum verlassen (von {by} entfernt).",
  "room.rights.op": "{by} hat {nick} zum Operator gemacht.",
  "room.rights.opSystem": "{nick} ist jetzt Operator.",
  "room.rights.deop": "{by} hat {nick} die Operator-Rechte entzogen.",
  "room.rights.deopSystem": "{nick} ist kein Operator mehr.",
  "room.rights.mute": "{by} hat {nick} stummgeschaltet.",
  "room.rights.muteSystem": "{nick} wurde stummgeschaltet.",
  "room.rights.demute": "{by} hat die Stummschaltung von {nick} aufgehoben.",
  "room.rights.demuteSystem": "Die Stummschaltung von {nick} wurde aufgehoben.",
  "room.rights.deban": "{by} hat {nick} entbannt.",
  "room.rights.debanSystem": "{nick} wurde entbannt.",
  "room.status.nospam": "Dieser Raum ist im No-Spam-Modus.",
  "room.status.notempops":
    "Temporaere Operatoren sind in diesem Raum deaktiviert.",
  "room.warned.self": "{op} hat dich verwarnt.",
  "room.warned.selfReason": "{op} hat dich verwarnt: {text}",
  "room.warned.other": "{op} hat {user} verwarnt.",

  "dialog.newIncoming": "{nick} hat einen privaten Dialog mit dir begonnen.",
  "dialog.blocked.toomany":
    "Du kannst keinen Dialog mit {nick} oeffnen: Zu viele Dialoge sind geoeffnet.",
  "dialog.blocked.contact":
    "Du kannst keinen Dialog mit {nick} oeffnen: Kontakt blockiert.",
  "dialog.blocked.general": "Du kannst keinen Dialog mit {nick} oeffnen.",
  "dialog.state.online": "{nick} ist online.",
  "dialog.state.offline": "{nick} ist offline.",
  "dialog.state.reconnect": "{nick} verbindet sich neu.",
  "dialog.away.off": "{nick} ist nicht mehr abwesend.",
  "dialog.away.on": "{nick} ist abwesend.",
  "dialog.away.onWithText": "{nick} ist abwesend: {text}",
  "dialog.status.nospam": "Dieser Dialog ist im No-Spam-Modus.",

  "dialog.profile.heading": "Profil",
  "dialog.profile.loading": "Profil wird geladen…",
  "dialog.profile.photoLoading": "Foto wird geladen…",
  "dialog.profile.unavailable": "Profil nicht verfuegbar.",
  "dialog.profile.photoError": "Foto konnte nicht geladen werden.",
  "dialog.profile.online": "Online",
  "dialog.profile.offline": "Offline",
  "dialog.profile.sex.male": "Maennlich",
  "dialog.profile.sex.female": "Weiblich",
  "dialog.profile.age.one": "{count} Jahr alt",
  "dialog.profile.age.other": "{count} Jahre alt",
  "dialog.profile.location": "Aus {location}",
  "dialog.profile.aim.newFriends": "Sucht neue Freunde",
  "dialog.profile.aim.dating": "Auf Partnersuche",
  "dialog.profile.aim.meet": "Will sich treffen",
  "dialog.profile.nofake": "Gepruefter Nutzer",
  "dialog.profile.underage": "Minderjaehrig",
  "dialog.profile.unknown": "Privates oder unbekanntes Profil.",
  "dialog.profile.error.http": "Profilabfrage fehlgeschlagen (HTTP-Fehler).",
  "dialog.profile.error.rateLimited":
    "Profilabfrage wurde gedrosselt. Bitte spaeter erneut versuchen.",
  "dialog.profile.error.serverError":
    "Serverfehler bei der Profilabfrage. Bitte spaeter erneut versuchen.",
  "dialog.profile.error.timeout": "Zeitueberschreitung bei der Profilabfrage.",
  "dialog.profile.error.network":
    "Profilabfrage fehlgeschlagen (Netzwerkfehler).",
  "dialog.profile.error.invalidResponse":
    "Ungueltige Antwort der Profil-API.",
  "dialog.profile.error.invalidNick": "Ungueltiger Nickname.",
  "dialog.profile.error.unknown": "Profilabfrage fehlgeschlagen.",

  "clientMenu.title": "Menue",
  "clientMenu.channels": "Kanaele...",
  "clientMenu.settings": "Einstellungen...",
  "clientMenu.detach": "Trennen",
  "clientMenu.exit": "Beenden",
  "clientMenu.hint": "Hoch/Runter: waehlen · Enter: ausfuehren",

  "userMenu.profile": "Profil...",
  "userMenu.assignColor": "Farbe zuweisen...",
  "userMenu.privateChat": "Privatchat...",
  "userMenu.block": "Blockieren...",
  "userMenu.hide": "Blockieren",
  "userMenu.op": "Op",
  "userMenu.deop": "Deop",
  "userMenu.warn": "Verwarnen",
  "userMenu.kick": "Kick",
  "userMenu.mute": "Mute",
  "userMenu.demute": "Demute",
  "userMenu.kickBan": "Kick & Ban",
  "userMenu.serverKickBan": "Serverkick & Ban",
  "userMenu.serverMute": "Servermute",
  "userMenu.cancel": "-- abbrechen --",
  "userMenu.hint": "Hoch/Runter: waehlen · Enter: ausfuehren",
  "userMenu.hidden":
    "[Die Nachrichten von {nick} werden bis zum erneuten Betreten des Chatraums nicht mehr angezeigt.]",
  "userMenu.browserError": "Der Browser konnte nicht geoeffnet werden.",

  "userColor.title": "Farbe zuweisen",
  "userColor.subtitle": "Waehle eine Farbe fuer {nick}.",
  "userColor.current": "Aktuell: {color}",
  "userColor.default": "Standard",
  "userColor.reset": "Auf Standard zuruecksetzen",
  "userColor.hint":
    "Pfeiltasten: waehlen · Enter: uebernehmen · R: zuruecksetzen",
  "userColor.applied": "Farbe fuer {nick} auf {color} gesetzt.",
  "userColor.resetDone": "Farbe fuer {nick} entfernt.",
};
