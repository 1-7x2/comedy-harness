<p align="center">
  <img src="build/icon.png" width="112" alt="Comedy-Harness-Logo">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Ein Local-first-Harness für KI-Agenten, für Ollama und 36 Cloud-Modellanbieter.<br>Keine Anmeldung, kein Konto, keine Cloud-Synchronisierung: Deine Chats sind einfache Dateien, die du exportieren und importieren kannst.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Neueste Version" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Build-Status" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="MIT-Lizenz" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/de/tools.md"><img alt="Eingebaute Werkzeuge: 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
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

**Windows**, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** und **Linux**, in einem Terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

Das lädt das Setup der neuesten Version herunter, prüft es und öffnet es. Führe es jederzeit wieder aus, um die neueste Version zu bekommen. Oder lade eine Datei selbst unter [Releases](https://github.com/1-7x2/comedy-harness/releases/latest) herunter:

| Plattform | Download |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe` (Installationsprogramm) oder `comedy-harness-<version>-windows-x64.zip` (portabel) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` oder `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` oder `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` oder `comedy-harness-<version>-linux-x64.zip` |
| Android (Comedy Chat, nur für Chats) | `comedy-chat-<version>-android.apk` |

Die Setups sind noch nicht codesigniert, deshalb warnen Windows oder macOS dich beim ersten Öffnen eventuell. `SHA256SUMS` in jedem Release listet die Prüfsumme jeder Datei.

Das Setup bietet auch Ollama, Obsidian, Git und GitHub CLI an, richtet CodeGraph und RTK ein und zeigt, wie man sie benutzt. Mehr unter [Setup und Deinstallation](docs/de/install.md#the-setup-and-the-uninstaller).

Die Terminal-CLI ist mit dabei: Tippe `comedy` in ein Terminal. Mehr dazu unter [Installieren und starten](docs/de/install.md).

Zum ersten Mal hier? Die [Anleitung](https://1-7x2.github.io/comedy-harness/docs/guide/de/) zeigt die Grundlagen, jede mit einem Bild.

### Modelle

Lokale Modelle über [Ollama](https://ollama.com) (sowie LM Studio, llama.cpp oder vLLM) oder 36 Cloud-Anbieter wie DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral und xAI. Schlüssel werden lokal gespeichert (unter Windows mit deinem Windows-Konto versiegelt). Mehr über [Modelle und Anbieter](docs/de/models.md).

### Agenten

Comedy Harness hat fünf Modi, zwischen denen du neben dem Nachrichtenfeld wechselst:

- **Agent** - der Standard: liest, schreibt und bearbeitet Dateien, führt Befehle aus, nutzt den Browser und gibt Arbeit an Helfer-Agenten ab
- **Plan** - nur lesend: schaut sich um und endet mit einem Plan, den du freigibst
- **Ziel** - `/goal`: arbeitet und prüft so lange weiter, bis das Ziel erreicht ist
- **Boost** - `/boost`: tiefe architektonische Gründlichkeit für große oder knifflige Änderungen
- **Chat** - nur reden, dazu Web-Werkzeuge

Teamarbeit ist immer an: Helfer arbeiten gleichzeitig, du kannst eigene Helfer-Agenten in Markdown schreiben, ein Helfer kann in seiner eigenen Git-Kopie arbeiten, und ein prüfender Helfer kontrolliert die geänderten Dateien, bevor der Agent fertig ist. Mehr über [Agenten](docs/de/agents.md).

### Was es kann

- **Eingebaute Werkzeuge**: [REA](docs/de/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/de/tools.md#codegraph-built-in-a-map-of-the-projects-code), [MCP-Server](docs/de/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), ein [Browser-Tab](docs/de/tools.md#the-browser-tab-shared-with-the-ai), den du mit der KI teilst, [Hintergrundaufgaben](docs/de/tools.md#background-tasks-what-runs-and-ran-in-a-chat), die jedes Modell wieder lesen kann, [Computersteuerung](docs/de/tools.md#computer-use-the-ai-works-on-your-windows-desktop) und ein [Medienstudio](docs/de/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) für Bilder, Klänge, Videos und 3D
- **[Werkzeuge, die es selbst macht](docs/de/tools.md#tools-an-ai-makes)**: Kann keines, was du brauchst, macht die KI eines. Es fragt dich bei jeder Benutzung, und jedes Modell kann es benutzen und reparieren
- **Eingebaute Websuche**: [mehrere Suchmaschinen auf einmal](docs/de/tools.md#web-search-more-providers), ohne Schlüssel und ohne Installation, und du bestimmst, wie viele Ergebnisse eine Antwort holt
- **Frag nach der App selbst**: [deine Chats, eine Einstellung, ein Reminder oder wie etwas geht](docs/de/tools.md#comedy-harness-itself), in der App und im Terminal
- **Kleine Aufgaben, genau erledigt**: [Word als PDF, Text auf einem Foto, unkenntliche Gesichter](docs/de/tools.md#files-documents-and-data), [gezählte Wörter, Passwörter und QR-Codes](docs/de/tools.md#exact-answers)
- **Versteckte Plugins** für jedes Modell: [eingebaute Bilderkennung](docs/de/plugins.md#hidden-plugin-built-in-vision), [der Farbwähler](docs/de/plugins.md#hidden-plugin-the-colour-picker), [Videoframes](docs/de/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [Hören](docs/de/plugins.md#hidden-plugin-hearing) sowie [Wortspiele und Witze](docs/de/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[Personalisierung](docs/de/features.md#personalization)**: Ton, eigene Anweisungen, dein Spitzname und deine Pronomen, an die sich jedes Modell in jedem Chat hält
- **Gedächtnis** in drei Teilen, jeder mit eigenem Schalter: [Gedächtnis-Zusammenfassung, Aus Chats und Projektgedächtnis](docs/de/features.md#memory)
- **Projekte**: [lokale, Git-Worktree-, SSH- und WSL-Umgebungen](docs/de/git.md#environments-local-git-worktree-ssh-and-wsl), [Git und GitHub](docs/de/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) mit Pull Requests, Issues, Aktionen und PR-Beobachtung sowie [Obsidian-Notizen](docs/de/features.md#obsidian-notes)
- **Von Haus aus vorsichtig**: [zuerst die Markdown-Dateien des Projekts lesen](docs/de/agents.md#rules-files), [ein eigener Branch, die ganze Testsuite, eine Frage vor einem Pull Request und danach das CI-Ergebnis](docs/de/git.md#the-ais-own-branch-tests-and-pull-requests), [ein Timer, während sie wartet](docs/de/agents.md#waiting-with-a-timer) und [ein Denkverlauf zu jeder Antwort](docs/de/agents.md#the-reasoning-loop-and-its-trace), mit jedem Modell
- **Sicherheit**: [Berechtigungsvoreinstellungen, harte Grenzen und die Sandbox](docs/de/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [Regeln für ehrliche Arbeit](docs/de/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (kein Schummeln bei Tests) und [Rückgängigmachen der Dateiänderungen der KI](docs/de/agents.md#undo-the-ais-file-changes)
- **Während du wartest**: [Block Cascade](docs/de/features.md#what-it-does) in der App und im [Terminal](docs/de/cli.md#terminal-cli) und [Schach](docs/de/features.md#what-it-does) gegen dein Modell mit einer vollständigen Partieanalyse
- **Auf dem Handy**: [Comedy Chat](docs/de/install.md#comedy-chat-the-android-app), die Android-App für Chats, mit einem API-Schlüssel oder den Modellen auf deinem eigenen PC
- **Überall**: die Desktop-App, die Browserversion und die [Terminal-CLI](docs/de/cli.md#terminal-cli), in 10 Sprachen, unter Windows, macOS und Linux

Siehe [alle Funktionen](docs/de/features.md#what-it-does).

### Dokumentation

| Seite | Was drinsteht |
| --- | --- |
| [Anleitung mit Bildern](https://1-7x2.github.io/comedy-harness/docs/guide/de/) | Die Grundlagen, eine nach der anderen: Nachrichten, Modelle, Schalter, Menüs, Rechtsklick, Berechtigungen |
| [Installieren und starten](docs/de/install.md) | Installieren, starten, Setup und Deinstallation, Umzug auf ein anderes Gerät |
| [Funktionen](docs/de/features.md) | Alles auf einen Blick, Chats, Dokumente, Obsidian-Notizen, Tastenkürzel |
| [Agenten und Modi](docs/de/agents.md) | Modi, Helfer-Agenten, Automatisierungen, Werkzeuge und Leitfäden nach Bedarf, Regeln für ehrliche Arbeit |
| [Modelle und Anbieter](docs/de/models.md) | Anbieter, lokale Modellserver, Preise, Werkzeugaufrufe mit kleinen Modellen |
| [Eingebaute Werkzeuge](docs/de/tools.md) | REA, CodeGraph, MCP, der Browser-Tab, Computersteuerung, das Medienstudio und mehr |
| [Versteckte Plugins](docs/de/plugins.md) | Bilderkennung, Farbwähler, Videoframes, Hören, Wortspiele und Witze |
| [Umgebungen, Git und GitHub](docs/de/git.md) | Lokal, Git Worktree, SSH, WSL, Pull Requests, Issues, Aktionen, PR-Beobachtung |
| [Berechtigungen und Sicherheit](docs/de/permissions.md) | Voreinstellungen, harte Grenzen, die Sandbox, einem Ordner vertrauen |
| [Terminal-CLI und Befehle](docs/de/cli.md) | Die CLI, Slash-Befehle, `!command`, Übergabe und Export |
| [Slash-Befehle](docs/de/commands.md) | Alle `/`-Befehle und wo jeder funktioniert |
| [Hooks, Erweiterungen und Speicher](docs/de/extend.md) | Hooks, Erweiterungen, Webhooks, Kanäle, Speicher und Traces |
| [Neuigkeiten und Geschichte](docs/de/changelog.md) | Die neuesten Runden, wie es gebaut wurde |

### Mitwirken

Fehlerberichte und Ideen sind in den [Issues](https://github.com/1-7x2/comedy-harness/issues) willkommen. Bevor du einen Pull Request öffnest, lies den [Leitfaden zum Mitwirken](CONTRIBUTING.md). Um ein Sicherheitsproblem zu melden, sieh dir die [Sicherheitsrichtlinie](SECURITY.md) an.

### Lizenz

Comedy Harness steht unter der [MIT-Lizenz](LICENSE). Die in `public/vendor/` mitgelieferten Bibliotheken behalten ihre eigenen Lizenzen, aufgeführt in [LICENSES.txt](public/vendor/LICENSES.txt).
