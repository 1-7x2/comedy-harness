<p align="center">
  <a href="../zh-CN/install.md">中文（简体）</a> |
  <a href="../en/install.md">English</a> |
  <a href="../fr/install.md">Français</a> |
  <a href="../de/install.md">Deutsch</a> |
  <a href="../id/install.md">Bahasa Indonesia</a> |
  <a href="../ja/install.md">日本語</a> |
  <a href="../ko/install.md">한국어</a> |
  <a href="../pt/install.md">Português</a> |
  <a href="../ru/install.md">Русский</a> |
  <a href="../es/install.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Installieren und starten

Wie du Comedy Harness installierst und startest (Desktop-App, Browserversion oder Terminal), was Setup und Deinstallation tun und wie du deine Chats auf ein anderes Gerät bringst.

**Inhalt:** [Installieren](#install-it) · [Starten](#start-it) · [Setup und Deinstallation](#the-setup-and-the-uninstaller) · [Die Installationsprogramme bauen und nutzen](#building-and-using-the-installers) · [Comedy Chat, die Android-App](#comedy-chat-the-android-app) · [Umzug auf ein anderes Gerät](#moving-to-another-device) · [Wo was liegt](#where-things-live)

<a id="install-it"></a>

## Installieren

**Windows**, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** und **Linux**, in einem Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

Das lädt das Setup der neuesten Version herunter, prüft es gegen seine SHA-256-Prüfsumme und öffnet es. Führe es jederzeit wieder aus, um die neueste Version zu bekommen: Deine Chats und Einstellungen bleiben. Die Dateien jedes Releases, auch portable, liegen außerdem unter [Releases](https://github.com/1-7x2/comedy-harness/releases/latest).

<a id="start-it"></a>

## Starten

**Desktop-App:** Öffne **Comedy Harness** über das Startmenü oder den Desktop (Windows), unter Programme (macOS) oder bei deinen Apps (Linux). Die portable Zip-Datei braucht kein Setup: Entpacke sie irgendwo oder auf einen USB-Stick und öffne darin `Comedy Harness.exe`.

**Browserversion:** Tippe `comedy serve` in ein Terminal und öffne http://127.0.0.1:7777. Sie arbeitet mit denselben Chats und Einstellungen wie die App. Behält Windows diesen Port für sich, nimmt sie einen freien, und das Terminal zeigt die Adresse.

**Terminal-CLI (eingebaut):** Klicke unten in der Seitenleiste auf die Schaltfläche `>_` oder tippe `/cli`, um sie in einem eigenen Fenster zu öffnen; sie arbeitet mit denselben Chats und Einstellungen wie die App. Aus einem Terminal: `comedy` für den interaktiven Chat oder ein beliebiger CLI-Befehl wie `comedy run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Links in Prompts:** Füge einen Link zusammen mit deiner Frage ein (`https://site.org What is this?`), dann öffnet der Agent ihn zuerst und antwortet anhand der Seite, mit jedem Modell. Links, die du tippst, werden rot wie Links in Antworten, sobald feststeht, dass sie auf eine echte Seite zeigen.

**Aktualisieren:** Wenn es auf GitHub eine neuere Version (Release) als deine Kopie gibt und jede Prüfung daran grün ist, erscheint links neben dem Fokusmodus eine Schaltfläche **Aktualisieren** (und das Banner der CLI zeigt `Update Now (run 'comedy upgrade' to update version)`). Änderungen im Branch `main`, die noch in keinem Release stecken, zeigen nichts an.

**Nach einem Update** öffnet sich Comedy Harness von selbst wieder, unter Windows, macOS und Linux. Ein kleines Fenster zeigt, was gerade passiert, bis die App wieder offen ist. Schlägt das Update fehl, öffnet sich stattdessen die bisherige Version. Eine installierte Kopie lädt die neue Version, prüft sie, setzt sie ein und öffnet sich wieder; eine Kopie, in die sie nicht schreiben darf (ein Systempaket, ein AppImage) oder in deren Ordner auch andere Dateien liegen, sagt dir, wo die Datei liegt.

**Aus dem Quellordner:** Unter Windows schließt `update.bat` Comedy Harness und baut die App aus dem Code im Ordner. Führe vorher `git pull` aus, oder nimm `update.bat pull` für beides. Ist Comedy Harness auf deinem PC auch installiert, bekommt die installierte Kopie den neuen Build ebenfalls, damit das Startmenü dieselbe Version öffnet. Die installierte Kopie bleibt, wie sie ist, wenn sie neuer ist, wenn sie geöffnet ist oder wenn der Ordner auf einem anderen Branch als `main` steht. Unter macOS und Linux baust du die App mit `npm run package:mac` oder `npm run package:linux` und aktualisierst die installierte Kopie danach mit `node scripts/installer/installed.mjs`.

**Ladebildschirm:** Beim Öffnen prüft die App, ob deine Einstellungen, Chats, Modelle, Werkzeuge und die Internetverbindung da sind und funktionieren. **Überspringen** (oder Esc) schließt ihn sofort; ausschalten kannst du ihn unter **Einstellungen → Allgemein**.

App, Terminal und Browserversion teilen sich einen Ordner für Chats und Einstellungen (siehe unten), sodass ein Chat aus einem auch in den anderen erscheint. Chats werden gespeichert, während eine Antwort noch gestreamt wird, und noch einmal beim Schließen des Fensters, sodass ein Absturz oder plötzliches Schließen höchstens ein paar Sekunden kostet. Ein Chat, der mitten in einer Antwort geschlossen wurde, sagt das, wenn du ihn wieder öffnest („Diese Antwort wurde unterbrochen, als Comedy Harness geschlossen wurde. Sende ‚weiter‘, damit sie fortgesetzt wird.“).

<a id="the-setup-and-the-uninstaller"></a>

## Setup und Deinstallation

Das Windows-Setup, die macOS-App aus ihrem Disk-Image und unter Linux **Comedy Harness Setup** im Archiv (oder sein `install.sh`) öffnen dasselbe Setup-Fenster (`electron/setupmode.js`, `lib/setup/`). Es fragt nach deiner Sprache und dem Ordner und zeigt dann eine Checkliste: **Ollama**, **Obsidian**, **Git** und **GitHub CLI**. Jedes kommt aus dem offiziellen Release seines Herstellers und wird vor dem Start mit der SHA-256 geprüft, die GitHub dafür angibt (unter Windows auch die Signatur des Herstellers); was schon auf dem PC ist, wird so markiert. Comedy Harness’ eigene Werkzeuge kommen immer mit, in seinen Datenordner, damit später nichts fehlt: Node.js, wenn der PC keine ausreichend neue Version hat, CodeGraph, RTK sowie die Sprachserver und Formatierer. REA ist nicht dabei: Die App installiert REA beim ersten Start selbst.

Danach kommen Anleitungen für Ollama (starten, ein Modell herunterladen, im Terminal mit ihm reden), Obsidian (ein Vault, Ordner, Notizen, Markdown) und GitHub (ein Konto, `gh auth login`, `gh auth setup-git`, dein Name und deine E-Mail), mit den Schritten für Windows, macOS und Linux. **Einstellungen → Allgemein → Einrichtungsanleitung…** öffnet eine andere Anleitung, in der App: wie du Ollama, Obsidian und GitHub in Comedy Harness benutzt (wohin du klickst, und Fragen zum Ausprobieren, die direkt ins Nachrichtenfeld kommen), mit einem **Installieren**-Knopf für ein Programm, das noch nicht auf dem PC ist. Eine Kopie ohne Setup (ein portables Zip, das `.deb`) zeigt diese Anleitung beim ersten Start. Das Setup kann auch die Befehle `comedy` und `gh` ins Terminal bringen, und eine installierte App hält eine einfache Kopie ihres Codes in ihrem Datenordner, damit die Terminal-CLI und die IDE-Verbindungen ohne Quellordner funktionieren.

**Deinstallieren** (Installierte Apps oder **Einstellungen → Allgemein → Comedy Harness Deinstallieren…**) öffnet das Fenster zum Deinstallieren. Es entfernt alles, was Comedy Harness auf den PC gebracht hat: den Ordner der App, die Setup-Datei, mit der sie installiert wurde, die heruntergeladenen Programme, die Caches, Verknüpfungen und den Eintrag in Installierte Apps, den Start bei der Anmeldung, `comedy://`-Links, die Verbindungen in IDEs und Browsern und den Befehl `comedy`. Was sich nach dem Löschen nicht wiederherstellen lässt, bleibt, außer du nimmst den Haken weg: deine Chats, deine Einstellungen und Schlüssel, die Dateien, die die KI für dich gemacht hat, deine eigenen Fähigkeiten und Regeln in `~/.comedy` und unfertige Arbeit in den Git-Worktree-Kopien. Programme, die das Setup installiert hat (Ollama mit seinen Modellen, Obsidian, Git), gehen nur, wenn du sie anhakst; deine Obsidian-Vaults und deine Projekte werden nie angerührt. Der eigene Ordner der App verschwindet kurz nach dem Schließen des Fensters. Eine stille Deinstallation behält alles, was sich nicht wiederherstellen lässt: `"<dir>\Comedy Harness.exe" --uninstall --silent` (eine ältere Installation hat auch `"<dir>\uninstall.cmd" /S`).

<a id="building-and-using-the-installers"></a>

## Die Installationsprogramme bauen und nutzen

Jedes Betriebssystem hat unter `scripts/installer/` ein optionales eigenständiges Installer-Skript, das nur Werkzeuge nutzt, die das Betriebssystem schon mitbringt (kein Download von NSIS, WiX, Inno Setup oder `appimagetool`). Sie nehmen einen bereits paketierten App-Ordner (`--app <dir>`, `--out <dir>`) und führen `electron-packager` nie selbst aus.

- **Windows:** `npm run installer` baut `dist/comedy-harness-<version>-windows-x64.exe`: ein kleines Setup-Programm mit dem Symbol und der Version der App, kompiliert mit dem C#-Compiler, der in Windows steckt (.NET Framework 4), mit der paketierten App als ein Zip dahinter. Geöffnet entpackt es die App hinter einem kleinen Fenster mit dem Symbol der App in einen temporären Ordner und öffnet von dort das Setup-Fenster. Das Setup-Fenster bringt die App selbst nach `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, kein Skript, keine Administrator-Abfrage), mit einer Startmenü-Verknüpfung (optional einer Desktop-Verknüpfung) und einem Eintrag in **Installierte Apps**. Ein neueres Setup über einer Installation aktualisiert sie an Ort und Stelle, und jeder Start der App hält die Version in Installierte Apps aktuell, auch nach **Jetzt Aktualisieren**. Für stille oder skriptgesteuerte Durchläufe: `"comedy-harness-<version>-windows-x64.exe" /S` (dorthin, wo sie zuvor installiert war, sonst in den Standardordner), mit `/D=<dir>` und `/DESKTOP` oder `/NODESKTOP`; `/Q` geht auch. Die stille Deinstallation ist `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (unter macOS ausführen) baut mit `hdiutil` `dist/comedy-harness-<version>-macos-x64.dmg` und `dist/comedy-harness-<version>-macos-arm64.dmg`, die `Comedy Harness.app` und einen Link auf `/Applications` enthalten. Öffne die `.dmg` und zieh die App in „Programme“. Die App und das Disk-Image zeigen das Symbol der App (`build/icon.icns`, von `npm run icon` erzeugt); vorher hatte die Mac-App das Symbol von Electron.
- **Linux:** `npm run installer:linux` (unter Linux ausführen) baut ein `.deb` für Debian/Ubuntu (`dpkg-deb`: installiert nach `/opt/comedy-harness/`, Starter `/usr/bin/comedy-harness` mit per `ulimit` abgeschalteten Core-Dumps, `.desktop`-Eintrag, hicolor-Symbol und ein `postinst`-Skript, das `chrome-sandbox` auf `root:4755` setzt) und ein `.tar.gz` pro Benutzer mit `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, Symbole; kein Root nötig; unter Ubuntu 24.04+ beachte den Hinweis zu `chrome-sandbox`, den `install.sh` ausgibt). Im `.tar.gz` öffnet ein Doppelklick auf **Comedy Harness Setup** das Setup-Fenster, ohne Terminal. Das `.deb` bringt AppStream-Daten mit (`/usr/share/metainfo`), damit das Programm zum Installieren, in dem es sich öffnet, die App mit Namen und Symbol zeigt. Ein AppImage wird nicht gebaut, weil es ein heruntergeladenes `appimagetool` braucht.
- **Updates:** GitHub Releases veröffentlichen sowohl die portablen `.zip`-Archive (die der eingebaute Selbst-Updater bevorzugt) als auch die oben genannten Installationsprogramme, zusammen mit `SHA256SUMS`.

<a id="comedy-chat-the-android-app"></a>

## Comedy Chat, die Android-App

Comedy Chat ist Comedy Harness auf dem Handy, nur für Chats (`android/`). `android/README.md` sagt, wie man es baut und wie es funktioniert.

- **So bekommst du es:** Öffne auf dem Handy [Releases](https://github.com/1-7x2/comedy-harness/releases/latest), lade `comedy-chat-<version>-android.apk` herunter und öffne die Datei. Android fragt einmal, ob dein Browser Apps installieren darf, weil diese nicht aus dem Play Store kommt. Sie braucht Android 8 oder neuer. Gibt es eine neue Version, erscheint oben in der App **Aktualisieren** (`lib/phoneupdate.js`): Die App holt und prüft sie, Android fragt dich, und sie kommt über die alte. Beim ersten Mal fragt Android auch, ob Comedy Chat Apps installieren darf. Deine Chats bleiben.
- **Was es hat:** den Chat-Modus mit einer Websuche, die auf dem Handy selbst läuft, Bildern aus dem Web, Fotos, Videos (Bild für Bild) und Dateien, die du anhängst, den Word-, Excel- und PowerPoint-Dateien, Bildern und Klängen, die die KI macht, Personalisierung, Gedächtnis, Schach und den anderen Befehlen für Chats, in denselben zehn Sprachen. Was einen PC braucht, fehlt: Ordner, Befehle, Computersteuerung, der Browser, die anderen Modi und das Erstellen von Videos und 3D.
- **Modelle:** Cloud-Modelle funktionieren mit einem API-Schlüssel. Android sperrt den Schlüssel auf dem Handy, und er geht nur an diesen Anbieter. Die Modelle auf deinem PC funktionieren über dasselbe WLAN, ohne Schlüssel.
- **Deinen PC verbinden:** Schalte auf dem PC Einstellungen → Berechtigungen → **Comedy Chat auf Deinem Handy** ein (standardmäßig aus, `lib/phonemodels.js`). Öffne auf dem Handy Einstellungen → **Dein PC**, tippe auf **Meinen PC Finden** und gib den 6-stelligen Code ein, oder scanne den QR-Code mit der Kamera. Das Handy kann dann die Modelle auf dem PC nutzen und sonst nichts: keine Dateien, keine Chats, keine Befehle, und es kann kein Modell herunterladen oder löschen.
- **Einfach auf dem Handy** (`public/phoneways.js`): Tippe auf den Namen eines Chats für sein Menü, mit **In Diesem Chat Suchen** und **Teilen…**, oder auf **⋮** neben einem Chat in der Seitenleiste. Ein Wisch öffnet und schließt die Seitenleiste. Die Kamera ist neben dem **+**, und Teilen in jeder anderen App legt Text, Links, Bilder und Dateien ins Nachrichtenfeld. Was die KI macht, hat **Öffnen**, **Speichern Als…** und **Teilen…** auf seiner Karte.
- **Während du es nutzt:** Der PC muss an und Comedy Harness offen sein. Die Verbindung ist einfaches HTTP: Nutze sie zu Hause, nicht im öffentlichen WLAN. Eine Antwort geht weiter, während du in einer anderen App bist, und eine Benachrichtigung sagt, wenn sie fertig ist.
- **Deine Daten bleiben getrennt:** Chats, Gedächtnis und Einstellungen liegen nur auf dem Handy, und wer die App entfernt, löscht sie. **Alles Exportieren** sichert sie vorher in einer Datei. **Alles Importieren** öffnet diese Datei auf einem anderen Handy oder in Comedy Harness auf einem PC, und eine Datei vom PC lässt sich auf dem Handy öffnen. Die Dateien, die deine Chats zeigen, kommen in beide Richtungen mit.

<a id="moving-to-another-device"></a>

## Umzug auf ein anderes Gerät

**Alles auf einmal:** **Alles Exportieren** oben in der Leiste speichert eine einzige Datei, `comedy-harness-everything-YYYY-MM-DD.zip`, mit deinen Einstellungen und der Personalisierung, dem Gedächtnis, den Chats samt Bildern, `Documents\Comedy Harness`, Plugins und deinen eigenen Agenten und Hooks. Wenn du willst, kommen Notizen aus einem Obsidian-Vault mit (du wählst, welche) und deine API-Schlüssel, mit einem Passwort gesperrt. Auf dem anderen Gerät, egal mit welchem System, öffnest du die Datei mit **Alles Importieren**.

Nichts, was du dort hast, wird ersetzt: Eine Datei mit gleichem Namen kommt als „Name (imported)“ neben deine. Nur die Einstellungen übernehmen die Werte aus der Datei, und eine Kopie der vorherigen bleibt als `settings-before-import.json` im Datenordner. Heruntergeladene Werkzeuge und Modelle, Logs, Kopien zum Rückgängigmachen, vertraute Ordner und gekoppelte Handys sind nicht in der Datei. Importiere nur eine Datei, die du selbst gemacht hast, denn sie kann Dinge mitbringen, die Programme starten (Hooks, Automatisierungen, MCP-Server).

**Nur Chats:**

1. **⇅ Importieren / Exportieren → Exportieren → Alle Chats** speichert `comedy-harness-export-YYYY-MM-DD.json`.
2. Kopiere diese Datei auf das andere Gerät (USB, E-Mail, Cloud-Speicher…).
3. Auf dem anderen Gerät: **⇅ Importieren / Exportieren → Importieren**, dann die Datei hineinziehen.

Importieren löscht nie etwas. Gibt es einen Chat auf beiden Geräten, gewinnt die neuere Kopie. Gibt es den Arbeitsordner eines Chats auf dem neuen Gerät nicht, wird der Ordner-Chip gelb; klicke darauf, um einen anderen Ordner zu wählen. Ein als HTML oder Markdown gespeicherter Chat lässt sich genauso importieren.

<a id="where-things-live"></a>

## Wo was liegt

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

Jeder Datenordner enthält:

- `sessions/*.json`: eine Datei pro Chat (die der App und die der Terminal-CLI)
- `checkpoints/<chat>/`: Kopien von Dateien, bevor die KI sie geändert hat (für Zurücksetzen und `/rewind`)
- `settings.json`: Einstellungen, einschließlich deiner API-Schlüssel (lokal gespeichert, verschlüsselt mit deinem Windows-Konto). Ältere einzelne DeepSeek-Schlüssel werden automatisch in die neue Schlüsselliste übernommen
- `logs/crash.log`: was App, Terminal oder Browserversion zum Absturz gebracht hat, mit Uhrzeit, Version, System und der Stelle im Code. Die Datei kommt mit dem ersten Absturz, Schlüssel werden entfernt, und nichts wird gesendet. **Einstellungen → Allgemein → Absturzprotokoll Zeigen** öffnet ihren Ordner. Comedy Agent hat ein eigenes in `~/.comedy-agent/logs/`

Das Fenster der Desktop-App arbeitet auf einem anderen Port weiter, wenn 7778 belegt ist. Ihre Entwicklertools öffnen sich mit F12, und Strg+R lädt sie neu.

Setze `COMEDY_DATA`, um die Daten woanders abzulegen, oder `COMEDY_PORT`, um den Port zu ändern.

---

[Alle Seiten](README.md) · [Funktionen](features.md) →
