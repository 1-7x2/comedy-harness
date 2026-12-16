<p align="center">
  <img src="build/icon.png" width="112" alt="Comedy-Harness-Logo">
</p>
<h1 align="center">Comedy Harness</h1>
<p align="center">Ein Local-first-Harness für KI-Agenten, für Ollama und 36 Cloud-Modellanbieter.<br>Keine Anmeldung, kein Konto, keine Cloud-Synchronisierung: Deine Chats sind einfache Dateien, die du exportieren und importieren kannst.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Neueste Version" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Build-Status" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT-Lizenz" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.zh-CN.md">中文（简体）</a> |
  <a href="README.md">English</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.id.md">Bahasa Indonesia</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.es.md">Español</a>
</p>

---

### Installation

Lade das neueste Setup unter [Releases](https://github.com/1-7x2/comedy-harness/releases/latest) herunter:

| Plattform | Download |
| --- | --- |
| Windows | `Comedy.Harness.Setup.<version>.exe` (Installationsprogramm) oder `Comedy.Harness-win32-x64.zip` (portabel) |
| macOS (Apple Silicon) | `Comedy.Harness-<version>-arm64.dmg` oder `Comedy.Harness-darwin-arm64.zip` |
| macOS (Intel) | `Comedy.Harness-<version>-x64.dmg` oder `Comedy.Harness-darwin-x64.zip` |
| Linux | `comedy-harness_<version>_amd64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` oder `Comedy.Harness-linux-x64.zip` |

Die Setups sind noch nicht codesigniert, deshalb warnen Windows oder macOS dich beim ersten Öffnen eventuell. `SHA256SUMS` in jedem Release listet die Prüfsumme jeder Datei.

Das Setup bietet auch Ollama, Obsidian, Git und GitHub CLI an, richtet REA, CodeGraph und RTK ein und zeigt, wie man sie benutzt. Mehr unter [Setup und Deinstallation](docs/de/install.md#the-setup-and-the-uninstaller).

Oder starte es aus dem Quellcode mit [Node.js](https://nodejs.org) 20 oder neuer:

```bash
git clone https://github.com/1-7x2/comedy-harness.git
cd comedy-harness
node server.js                 # the browser version, on http://127.0.0.1:7777
npm install && npm run app     # the desktop app, from source
```

Unter Windows doppelklickst du `Comedy Harness.cmd`: Es öffnet die Desktop-App, wenn sie gebaut ist, sonst die Browserversion. Die Terminal-CLI ist mit dabei (`"Comedy Harness.cmd" cli`). Mehr dazu unter [Installieren und starten](docs/de/install.md).

### Modelle

Lokale Modelle über [Ollama](https://ollama.com) (sowie LM Studio, llama.cpp oder vLLM auf diesem PC) oder 36 Cloud-Anbieter wie DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral und xAI. Schlüssel bleiben auf diesem PC (unter Windows mit deinem Windows-Konto versiegelt). Mehr über [Modelle und Anbieter](docs/de/models.md).

### Agenten

Comedy Harness hat fünf Modi, zwischen denen du neben dem Nachrichtenfeld wechselst:

- **Agent** - der Standard: liest, schreibt und bearbeitet Dateien, führt Befehle aus, nutzt den Browser und gibt Arbeit an Helfer-Agenten ab
- **Plan** - nur lesend: schaut sich um und endet mit einem Plan, den du freigibst
- **Ziel** - `/goal`: arbeitet und prüft so lange weiter, bis das Ziel erreicht ist
- **Boost** - `/boost`: tiefe architektonische Gründlichkeit für große oder knifflige Änderungen
- **Chat** - nur Unterhaltung und Web-Werkzeuge

Teamarbeit ist immer an: Helfer-Subagenten arbeiten gleichzeitig, du kannst eigene Helfer-Agenten in Markdown schreiben, ein Helfer kann in seiner eigenen Git-Kopie arbeiten, und ein prüfender Helfer kontrolliert die geänderten Dateien, bevor der Agent fertig ist. Mehr über [Agenten](docs/de/agents.md).

### Was es kann

- **Eingebaute Werkzeuge**: [REA](docs/de/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/de/tools.md#codegraph-built-in-a-map-of-the-projects-code), [MCP-Server](docs/de/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), ein [Browser-Tab](docs/de/tools.md#the-browser-tab-shared-with-the-ai), den du mit der KI teilst, [Computersteuerung](docs/de/tools.md#computer-use-the-ai-works-on-your-windows-desktop) und ein [Medienstudio](docs/de/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) für Bilder, Klänge, Videos und 3D
- **Versteckte Plugins** für jedes Modell: [eingebaute Bilderkennung](docs/de/plugins.md#hidden-plugin-built-in-vision), [der Farbwähler](docs/de/plugins.md#hidden-plugin-the-colour-picker), [Videoframes](docs/de/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [Hören](docs/de/plugins.md#hidden-plugin-hearing) sowie [Wortspiele und Witze](docs/de/plugins.md#hidden-plugins-wordplay-and-jokes)
- **Projekte**: [lokale, Git-Worktree-, SSH- und WSL-Umgebungen](docs/de/git.md#environments-local-git-worktree-ssh-and-wsl), [Git und GitHub](docs/de/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) mit Pull Requests, Issues, Actions und PR-Beobachtung sowie [Obsidian-Notizen](docs/de/features.md#obsidian-notes)
- **Von Haus aus vorsichtig**: [ein eigener Branch, die ganze Testsuite und eine Frage vor einem Pull Request](docs/de/git.md#the-ais-own-branch-tests-and-pull-requests), [ein Timer, während sie wartet](docs/de/agents.md#waiting-with-a-timer) und [ein Denkverlauf zu jeder Antwort](docs/de/agents.md#the-reasoning-loop-and-its-trace), mit jedem Modell
- **Sicherheit**: [Berechtigungsvoreinstellungen, harte Grenzen und die Sandbox](docs/de/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [Regeln für ehrliche Arbeit](docs/de/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (kein Schummeln bei Tests) und [Rückgängigmachen der Dateiänderungen der KI](docs/de/agents.md#undo-the-ais-file-changes)
- **Überall**: die Desktop-App, die Browserversion und die [Terminal-CLI](docs/de/cli.md#terminal-cli), in 10 Sprachen, unter Windows, macOS und Linux

Siehe [alle Funktionen](docs/de/features.md#what-it-does).

### Dokumentation

| Seite | Was drinsteht |
| --- | --- |
| [Installieren und starten](docs/de/install.md) | Die App starten, sie bauen, die Installationsprogramme, Umzug auf ein anderes Gerät |
| [Funktionen](docs/de/features.md) | Alles auf einen Blick, Chats, Dokumente, Obsidian-Notizen, Tastenkürzel |
| [Agenten und Modi](docs/de/agents.md) | Modi, Helfer-Agenten, Automatisierungen, Werkzeuge und Leitfäden nach Bedarf, Regeln für ehrliche Arbeit |
| [Modelle und Anbieter](docs/de/models.md) | Anbieter, lokale Modellserver, Preise, Werkzeugaufrufe mit kleinen Modellen |
| [Eingebaute Werkzeuge](docs/de/tools.md) | REA, CodeGraph, MCP, der Browser-Tab, Computersteuerung, das Medienstudio und mehr |
| [Versteckte Plugins](docs/de/plugins.md) | Bilderkennung, Farbwähler, Videoframes, Hören, Wortspiele und Witze |
| [Umgebungen, Git und GitHub](docs/de/git.md) | Lokal, Git Worktree, SSH, WSL, Pull Requests, Issues, Actions, PR-Beobachtung |
| [Berechtigungen und Sicherheit](docs/de/permissions.md) | Voreinstellungen, harte Grenzen, die Sandbox, einem Ordner vertrauen |
| [Terminal-CLI und Befehle](docs/de/cli.md) | Die CLI, Slash-Befehle, `!command`, Übergabe und Export |
| [Slash-Befehle](docs/de/commands.md) | Alle `/`-Befehle und wo jeder funktioniert |
| [Hooks, Erweiterungen und Speicher](docs/de/extend.md) | Hooks, Erweiterungen, Webhooks, Kanäle, Speicher und Traces |
| [Neuigkeiten und Geschichte](docs/de/changelog.md) | Die neuesten Runden, wie es gebaut wurde |

### Mitwirken

Fehlerberichte und Ideen sind in den [Issues](https://github.com/1-7x2/comedy-harness/issues) willkommen. Bevor du einen Pull Request öffnest, lies den [Leitfaden zum Mitwirken](CONTRIBUTING.md). Um ein Sicherheitsproblem zu melden, sieh dir die [Sicherheitsrichtlinie](SECURITY.md) an.

### Lizenz

Comedy Harness steht unter der [MIT-Lizenz](LICENSE). Die in `public/vendor/` mitgelieferten Bibliotheken behalten ihre eigenen Lizenzen, aufgeführt in [LICENSES.txt](public/vendor/LICENSES.txt).
