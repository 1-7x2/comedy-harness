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

Wie du Comedy Harness startest (Desktop-App, Browserversion oder Terminal), es selbst baust, die Installationsprogramme nutzt und deine Chats auf ein anderes Gerät bringst.

**Auf dieser Seite:** [Starten](#start-it) · [Setup und Deinstallation](#the-setup-and-the-uninstaller) · [Die Desktop-App neu bauen](#rebuilding-the-desktop-app) · [Die Installationsprogramme bauen und nutzen](#building-and-using-the-installers) · [Umzug auf ein anderes Gerät](#moving-to-another-device) · [Wo was liegt](#where-things-live)

<a id="start-it"></a>

## Starten

**Desktop-App (Windows):** Öffne `dist/Comedy Harness-win32-x64/Comedy Harness.exe`. Der ganze Ordner `Comedy Harness-win32-x64` ist portabel: Kopiere ihn irgendwohin oder auf einen USB-Stick und hefte die `.exe` an Start oder die Taskleiste an. Node.js wird dafür nicht gebraucht.

**Ein Starter:** Doppelklicke **`Comedy Harness.cmd`**. Er öffnet die Desktop-App, wenn sie gebaut ist, sonst die Browserversion (`node server.js` auf http://127.0.0.1:7777, braucht nur Node.js 20+).

**Terminal-CLI (eingebaut):** Klicke unten in der Seitenleiste auf die Schaltfläche `>_` oder tippe `/cli`, um sie in einem eigenen Fenster zu öffnen; sie arbeitet mit denselben Chats und Einstellungen wie die App. Aus einem Terminal: `"Comedy Harness.cmd" cli` für den interaktiven Chat oder ein beliebiger CLI-Befehl wie `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Links in Prompts:** Füge einen Link zusammen mit deiner Frage ein (`https://site.org What is this?`), dann öffnet der Agent ihn zuerst und antwortet anhand der Seite, mit jedem Modell. Links, die du tippst, werden rot wie Links in Antworten, sobald feststeht, dass sie auf eine echte Seite zeigen.

**Aktualisieren:** Wenn es auf GitHub eine neuere Version (Release) als deine Kopie gibt und jede Prüfung daran grün ist, erscheint links neben dem Fokusmodus eine Schaltfläche **Aktualisieren** (und das Banner der CLI zeigt `Update Now (run 'comedy upgrade' to update version)`). Änderungen im Branch `main`, die noch in keinem Release stecken, zeigen nichts an. Die Schaltfläche bringt den Quellordner auf dieses Release, baut die Desktop-App neu und öffnet sie wieder. `update.bat` allein aktualisiert die Pakete und baut neu, ohne zu pullen; `update.bat pull` holt vorher den neuesten Stand von `main`.

**Nach einem Update** öffnet sich Comedy Harness von selbst wieder, unter Windows, macOS und Linux. Schlägt das Update fehl, öffnet sich stattdessen die bisherige Version. Eine installierte Kopie lädt die neue Version, prüft sie, setzt sie ein und öffnet sich wieder; eine Kopie, in die sie nicht schreiben darf (ein Systempaket, ein AppImage) oder in deren Ordner auch andere Dateien liegen, sagt dir, wo die Datei liegt.

**Ladebildschirm:** Beim Öffnen prüft die App, ob deine Einstellungen, Chats, Modelle, Werkzeuge und die Internetverbindung da sind und funktionieren. **Überspringen** (oder Esc) schließt ihn sofort; ausschalten kannst du ihn unter **Einstellungen → Allgemein**.

Desktop-App und Browserversion haben getrennte Chat-Ordner (siehe unten). Beim Start übernimmt die Desktop-App die Chats aus dem Ordner `data/` der Browserversion (neuere Kopien gewinnen), sodass in beiden erstellte Chats in der App erscheinen. Chats werden gespeichert, während eine Antwort noch gestreamt wird, und noch einmal beim Schließen des Fensters, sodass ein Absturz oder plötzliches Schließen höchstens ein paar Sekunden kostet. Ein Chat, der mitten in einer Antwort geschlossen wurde, sagt das, wenn du ihn wieder öffnest („Diese Antwort wurde unterbrochen, als Comedy Harness geschlossen wurde. Sende ‚weiter‘, damit sie fortgesetzt wird.“).

<a id="the-setup-and-the-uninstaller"></a>

## Setup und Deinstallation

Das Windows-Setup, die macOS-App aus ihrem Disk-Image und unter Linux **Comedy Harness Setup** im Archiv (oder sein `install.sh`) öffnen dasselbe Setup-Fenster (`electron/setupmode.js`, `lib/setup/`). Es fragt nach deiner Sprache und dem Ordner und zeigt dann eine Checkliste: **Ollama**, **Obsidian**, **Git** und **GitHub CLI**. Jedes kommt aus dem offiziellen Release seines Herstellers und wird vor dem Start mit der SHA-256 geprüft, die GitHub dafür angibt (unter Windows auch die Signatur des Herstellers); was schon auf dem PC ist, wird so markiert. Comedy Harness’ eigene Werkzeuge kommen immer mit, in seinen Datenordner, damit später nichts fehlt: Node.js, wenn der PC keine ausreichend neue Version hat, CodeGraph, RTK sowie die Sprachserver und Formatierer. REA ist nicht dabei: Die App installiert REA beim ersten Start selbst.

Danach kommen Anleitungen für Ollama (starten, ein Modell herunterladen, im Terminal mit ihm reden), Obsidian (ein Tresor, Ordner, Notizen, Markdown) und GitHub (ein Konto, `gh auth login`, `gh auth setup-git`, dein Name und deine E-Mail), mit den Schritten für Windows, macOS und Linux. **Einstellungen → Allgemein → Einrichtungsanleitung…** öffnet eine andere Anleitung, in der App: wie du Ollama, Obsidian und GitHub in Comedy Harness benutzt (wohin du klickst, und Fragen zum Ausprobieren, die direkt ins Nachrichtenfeld kommen), mit einem **Installieren**-Knopf für ein Programm, das noch nicht auf dem PC ist. Eine Kopie ohne Setup (ein portables Zip, das `.deb`) zeigt diese Anleitung beim ersten Start. Das Setup kann auch die Befehle `comedy` und `gh` ins Terminal bringen, und eine installierte App hält eine einfache Kopie ihres Codes in ihrem Datenordner, damit die Terminal-CLI und die IDE-Verbindungen ohne Quellordner funktionieren.

**Deinstallieren** (Installierte Apps oder **Einstellungen → Allgemein → Comedy Harness Deinstallieren…**) öffnet das Fenster zum Deinstallieren. Es entfernt alles, was Comedy Harness auf den PC gebracht hat: den Ordner der App, die Setup-Datei, mit der sie installiert wurde, die heruntergeladenen Programme, die Caches, Verknüpfungen und den Eintrag in Installierte Apps, den Start bei der Anmeldung, `comedy://`-Links, die Verbindungen in IDEs und Browsern und den Befehl `comedy`. Was sich nach dem Löschen nicht wiederherstellen lässt, bleibt, außer du nimmst den Haken weg: deine Chats, deine Einstellungen und Schlüssel, die Dateien, die die KI für dich gemacht hat, deine eigenen Skills und Regeln in `~/.comedy` und unfertige Arbeit in den Git-Worktree-Kopien. Programme, die das Setup installiert hat (Ollama mit seinen Modellen, Obsidian, Git), gehen nur, wenn du sie anhakst; deine Obsidian-Tresore und deine Projekte werden nie angerührt. Der eigene Ordner der App verschwindet kurz nach dem Schließen des Fensters. Eine stille Deinstallation behält alles, was sich nicht wiederherstellen lässt: `"<dir>\Comedy Harness.exe" --uninstall --silent` (eine ältere Installation hat auch `"<dir>\uninstall.cmd" /S`).

<a id="rebuilding-the-desktop-app"></a>

## Die Desktop-App neu bauen

```bash
npm install
npm run icon
npm run package
```

`npm install` lädt Electron (etwa 110 MB) und Electron Packager herunter. Die Browserversion braucht keins von beiden. Mit `npm run app` startest du die Desktop-App aus dem Quellcode, ohne sie zu paketieren.

`npm run package` setzt außerdem die Electron-Fuses der App (`scripts/fuses.mjs`: kein Ausführen als reines Node, keine `NODE_OPTIONS`- oder Inspector-Flags, verschlüsselte Cookies, die App nur aus ihrer `app.asar`). `npm run package:linux` baut die Linux-App auf jedem PC. `npm run package:mac` braucht einen Mac oder Windows mit Entwicklermodus oder Administratorrechten (die macOS-App enthält symbolische Links, die Windows nur dann anlegen lässt).

<a id="building-and-using-the-installers"></a>

## Die Installationsprogramme bauen und nutzen

Jedes Betriebssystem hat unter `scripts/installer/` ein optionales eigenständiges Installer-Skript, das nur Werkzeuge nutzt, die das Betriebssystem schon mitbringt (kein Download von NSIS, WiX, Inno Setup oder `appimagetool`). Sie nehmen einen bereits paketierten App-Ordner (`--app <dir>`, `--out <dir>`) und führen `electron-packager` nie selbst aus.

- **Windows:** `npm run installer` baut `dist/Comedy Harness Setup <version>.exe`: ein kleines Setup-Programm mit dem Symbol und der Version der App, kompiliert mit dem C#-Compiler, der in Windows steckt (.NET Framework 4), mit der paketierten App als ein Zip dahinter. Geöffnet entpackt es die App hinter einem kleinen Fenster mit dem Symbol der App in einen temporären Ordner und öffnet von dort das Setup-Fenster. Das Setup-Fenster bringt die App selbst nach `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, kein Skript, keine Administrator-Abfrage), mit einer Startmenü-Verknüpfung (optional einer Desktop-Verknüpfung) und einem Eintrag in **Installierte Apps**. Ein neueres Setup über einer Installation aktualisiert sie an Ort und Stelle, und jeder Start der App hält die Version in Installierte Apps aktuell, auch nach **Jetzt Aktualisieren**. Für stille oder skriptgesteuerte Durchläufe: `"Comedy Harness Setup <version>.exe" /S` (dorthin, wo sie zuvor installiert war, sonst in den Standardordner), mit `/D=<dir>` und `/DESKTOP` oder `/NODESKTOP`; `/Q` geht auch. Die stille Deinstallation ist `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (unter macOS ausführen) baut mit `hdiutil` `dist/Comedy Harness-<version>-x64.dmg` und `dist/Comedy Harness-<version>-arm64.dmg`, die `Comedy Harness.app` und einen Link auf `/Applications` enthalten. Öffne die `.dmg` und zieh die App in „Programme“. Die App und das Disk-Image zeigen das Symbol der App (`build/icon.icns`, von `npm run icon` erzeugt); vorher hatte die Mac-App das Symbol von Electron.
- **Linux:** `npm run installer:linux` (unter Linux ausführen) baut ein `.deb` für Debian/Ubuntu (`dpkg-deb`: installiert nach `/opt/comedy-harness/`, Starter `/usr/bin/comedy-harness` mit per `ulimit` abgeschalteten Core-Dumps, `.desktop`-Eintrag, hicolor-Symbol und ein `postinst`-Skript, das `chrome-sandbox` auf `root:4755` setzt) und ein `.tar.gz` pro Benutzer mit `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, Symbole — kein Root nötig; unter Ubuntu 24.04+ beachte den Hinweis zu `chrome-sandbox`, den `install.sh` ausgibt). Im `.tar.gz` öffnet ein Doppelklick auf **Comedy Harness Setup** das Setup-Fenster, ohne Terminal. Das `.deb` bringt AppStream-Daten mit (`/usr/share/metainfo`), damit das Programm zum Installieren, in dem es sich öffnet, die App mit Namen und Symbol zeigt. Ein AppImage wird nicht gebaut, weil es ein heruntergeladenes `appimagetool` braucht.
- **Updates:** GitHub Releases veröffentlichen sowohl die portablen `.zip`-Archive (die der eingebaute Selbst-Updater bevorzugt) als auch die oben genannten Installationsprogramme, zusammen mit `SHA256SUMS`.

<a id="moving-to-another-device"></a>

## Umzug auf ein anderes Gerät

1. **⇅ Importieren / Exportieren → Exportieren → Alle Chats** speichert `comedy-harness-export-YYYY-MM-DD.json`.
2. Kopiere diese Datei auf das andere Gerät (USB, E-Mail, Cloud-Speicher…).
3. Auf dem anderen Gerät: **⇅ Importieren / Exportieren → Importieren**, dann die Datei hineinziehen.

Importieren löscht nie etwas. Gibt es einen Chat auf beiden Geräten, gewinnt die neuere Kopie. Gibt es den Arbeitsordner eines Chats auf dem neuen Gerät nicht, wird der Ordner-Chip gelb; klicke darauf, um einen anderen Ordner zu wählen.

<a id="where-things-live"></a>

## Wo was liegt

- **Desktop-App:** `%APPDATA%\Comedy Harness\data\`
- **Browserversion:** `data/` neben `server.js`

Jeder Datenordner enthält:

- `sessions/*.json`: eine Datei pro Chat (die der App und die der Terminal-CLI)
- `checkpoints/<chat>/`: Kopien von Dateien, bevor die KI sie geändert hat (für Zurücksetzen und `/rewind`)
- `settings.json`: Einstellungen, einschließlich deiner API-Schlüssel (sie bleiben auf diesem Computer, verschlüsselt mit deinem Windows-Konto). Ältere einzelne DeepSeek-Schlüssel werden automatisch in die neue Schlüsselliste übernommen

Das Fenster der Desktop-App arbeitet auf einem anderen Port weiter, wenn 7778 belegt ist. Ihre Entwicklertools öffnen sich mit F12, und Ctrl+R lädt sie neu.

Setze `COMEDY_DATA`, um die Daten woanders abzulegen, oder `COMEDY_PORT`, um den Port zu ändern.

---

[Alle Seiten](README.md) · [Funktionen](features.md) →
