<p align="center">
  <a href="../zh-CN/extend.md">中文（简体）</a> |
  <a href="../en/extend.md">English</a> |
  <a href="../fr/extend.md">Français</a> |
  <a href="../de/extend.md">Deutsch</a> |
  <a href="../id/extend.md">Bahasa Indonesia</a> |
  <a href="../ja/extend.md">日本語</a> |
  <a href="../ko/extend.md">한국어</a> |
  <a href="../pt/extend.md">Português</a> |
  <a href="../ru/extend.md">Русский</a> |
  <a href="../es/extend.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Hooks, Erweiterungen und Speicher

Wege, Comedy Harness zu erweitern (Hooks, Erweiterungen, Sidecars, Webhooks und Kanäle), und wie es Speicher, Timing-Traces und Gedächtnis aufgeräumt hält.

**Auf dieser Seite:** [Hooks](#hooks) · [Erweiterungen, Sidecars, Webhooks und Kanäle](#extensions-sidecars-webhooks-and-channels) · [Speicher, Traces und Gedächtnispflege](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## Hooks

Deine eigenen Befehle (oder Webadressen), die an bestimmten Punkten der Arbeit der KI laufen, für jede KI in der App und der CLI (`lib/hooks.js`). `~/.comedy/hooks.json` gehört dir; die `.comedy/hooks.json` eines Projekts läuft erst, nachdem du sie unter Anpassungen → Regeln erlaubt hast, und fragt erneut, wenn sich die Datei ändert.

```json
{ "hooks": {
  "PreToolUse":       [{ "matcher": "run_command|write_file", "command": "node .comedy/check.js", "timeout": 30 }],
  "PostToolUse":      [{ "matcher": "edit_file", "command": "npx prettier --write \"$env:COMEDY_FILE\"" }],
  "UserPromptSubmit": [{ "command": "node .comedy/context.js" }],
  "SessionStart":     [{ "command": "git log --oneline -5" }],
  "Stop":             [{ "url": "http://localhost:9000/done" }],
  "PreCompact":       [{ "command": "echo compacting >> .comedy/log.txt" }]
} }
```

Ein Hook bekommt das Ereignis als JSON auf seiner Standardeingabe (oder als POST-Body): `event`, `session_id`, `workspace` und `tool_name`, `tool_input`, `tool_output` oder `prompt`, wo sie zutreffen (`COMEDY_EVENT`, `COMEDY_TOOL` und `COMEDY_FILE` sind ebenfalls gesetzt). **Exit-Code 2** stoppt es (den Werkzeugaufruf oder die Nachricht, die im Feld bleibt), mit dem, was auf stderr ausgegeben wurde, als Grund. JSON auf stdout kann `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}` sagen; einfacher Text ist eine Notiz für die KI. `matcher` ist ein regulärer Ausdruck für den Werkzeugnamen. Befehle laufen wie `run_command` (PowerShell). Ein Hook, der fehlschlägt oder das Zeitlimit überschreitet, stoppt nichts.

**Die Ereignisse** (`HOOK_EVENTS` in `lib/hooks.js`): `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation` und `ElicitationResult`. Die Terminal-CLI löst jetzt dieselben Ereignisse mit denselben Feldern aus wie die App (alle außer `WorktreeCreate`, `WorktreeRemove` und `FileChanged`, die der Server für die Worktrees und beobachteten Dateien der App auslöst). `comedy run --output-format stream-json --include-hook-events` gibt jeden gelaufenen Hook als Ereignis aus.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## Erweiterungen, Sidecars, Webhooks und Kanäle

Vier Wege, Comedy Harness mit eigenem Code zu ergänzen. Jeder führt Code auf diesem PC aus, deshalb startet nichts, bevor du es freigibst, und eine Freigabe gilt für genau diese Datei: Änderst du die Datei, fragt es erneut. Sie funktionieren in der Browserversion und der Desktop-App (die Routen stehen in `lib/extroutes.js`). In der App listet Anpassungen → **Erweiterungen & Sidecars** die Erweiterungen (an oder aus, **Vertrauen** für die eines Projekts, ihre Bereiche), die Sidecars (**Freigeben**, **Starten**, **Stoppen**, **Neu Starten**, **Protokolle**), die auf dich wartenden Fragen der Kanäle und die Git-Plattform des Ordners auf, mit **Erweiterungen Neu Laden**; Einstellungen → Allgemein → **Webhooks…** bearbeitet den Listener und seine Regeln und zeigt die letzten Zustellungen.

- **Erweiterungen** (`lib/extensions.js`): ESM-Dateien in `~/.comedy/extensions/` (`*.mjs` oder `<name>/index.mjs`), im `.comedy/extensions/` eines Projekts (braucht dein OK und einen vertrauenswürdigen Ordner) oder im Ordner `extensions/` eines aktivierten Plugins. Eine Erweiterung exportiert `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels` oder `compaction` (oder `defineMod({…})`). `/reload` im Terminal-Chat oder `POST /api/reload` lädt sie ohne Neustart erneut. `GET /api/extensions?workspace=…` listet sie auf, `POST /api/extensions/trust` (`workspace`, `key`, `trust`) gibt eine frei, und `POST /api/extensions/toggle` schaltet eine an oder aus.
- **Sidecars** (`lib/sidecars.js`): ein Programm, das neben der App weiterläuft. Eine `sidecar.json` in `~/.comedy/sidecars/<name>/` oder in einem aktivierten Plugin hat `command`, `args`, `cwd`, `env`, `autoStart` und `restart` (ein abgestürzter Sidecar wird nach 1 Sekunde neu gestartet, mit Verdopplung bis 60, standardmäßig höchstens 10-mal). `GET /api/sidecars` listet sie mit ihrem Zustand auf, `POST /api/sidecars/approve`, `start`, `stop` und `restart` steuern sie, und `GET /api/sidecars/logs?name=…` zeigt die letzten 500 Ausgabezeilen.
- **Eingehende Webhooks** (`lib/webhooks.js`): ein eigener Listener, standardmäßig aus. In `settings.json`: `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`; er bleibt auf diesem PC, solange du `host` nicht änderst. Eine Regel hat einen `path`, die `events`, die sie annimmt (`*` für alle), ein `secret` und eine `action`: `notify` (eine Notiz), `automation` (eine deiner Automatisierungen ausführen, `automationId`) oder `cli` (ein Lauf ohne Oberfläche mit deinem `prompt`, seiner `permission` und `model`). Eine Anfrage muss eine gültige HMAC-SHA256-Signatur tragen (im Stil von GitHubs `X-Hub-Signature-256`), sofern die Regel nicht `allowUnsigned` sagt. `GET /api/webhooks/deliveries` zeigt die letzten 100 Zustellungen.
- **Kanäle** (`lib/channels.js`): Chat-Adapter, die ein Plugin, eine Erweiterung oder ein Sidecar registriert (etwa eine Messenger-App), können Nachrichten empfangen, antworten und dich per Nachricht bitten, einen Werkzeugaufruf freizugeben. `GET /api/channels` listet sie und das, was auf eine Antwort wartet; `POST /api/channels/<id>/approval` (`id`, `decision`) antwortet.
- **Andere Git-Plattformen.** Neben den GitHub-Werkzeugen hat die KI `forge_prs`, `forge_issues`, `forge_checks` und `forge_repos`, die auch mit **GitLab** (`glab`, wenn installiert, sonst ein Token in den Einstellungen oder `GITLAB_TOKEN`) und **Gitea / Forgejo** (ein Token in den Einstellungen oder `GITEA_TOKEN` / `FORGEJO_TOKEN`) funktionieren, anhand des `git remote` des Ordners gewählt; ein selbst gehosteter Host kommt in die Einstellung `forges` (`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…` sagt, auf welchem Host ein Ordner liegt und ob du angemeldet bist (`lib/forge.js`). `comedy ci-init` schreibt `.github/workflows/comedy.yml`, einen Workflow, der den Terminal-Agenten von Comedy Harness ausführt, wenn jemand `/comedy` an ein Issue oder einen Pull Request schreibt (`--dry-run` gibt ihn aus, `--force` überschreibt, `--out`, `--trigger`, `--model`, `--perm` und `--max-turns` ändern ihn); füge den Schlüssel eines KI-Anbieters in den Secrets des Repositorys hinzu.

<a id="storage-traces-and-memory-upkeep"></a>

## Speicher, Traces und Gedächtnispflege

- **Speicher und Aufräumen** (`lib/retention.js`). `GET /api/storage` zeigt, was Comedy Harness aufbewahrt und aufgeräumt werden kann, und `POST /api/storage/clean` (`dryRun`, `categories`, `retentionDays`) entfernt es. Nur Dateien, die älter als `retentionDays` sind (standardmäßig 30, in `settings.json`; `0` heißt Nie: nichts geht nach Alter), werden entfernt: übergroße Werkzeugausgaben in `.comedy/outputs/`, verwaiste Checkpoint-Kopien, alte Schnappschussdaten, alte Screenshots der KI und die Ausgaben alter Befehle. Chats und Einstellungen werden nie angetastet. Ein Aufräumen läuft außerdem von selbst hin und wieder, solange der Server läuft. In der App: Einstellungen → Allgemein → **Speicher & Traces…** (was aufbewahrt wird, wie lange: 7 Tage bis ein Jahr oder Nie, und **Jetzt Bereinigen**, das sagt, warum, wenn nichts alt genug zum Entfernen ist).
- **Timing-Traces** (`lib/telemetry.js`). Die Schritte jedes Durchgangs (Modell laden, erstes Token, Generierung, Werkzeuge, Hooks, Verdichtung) werden als Spans in `telemetry/<chat>.json` im Datenordner gehalten, mit entfernten Schlüsseln und Tokens. `GET /api/telemetry?sessionId=…` liest sie. Nichts verlässt diesen PC, solange du nicht `otlpEndpoint` setzt (die Adresse eines OTLP/HTTP-JSON-Collectors); standardmäßig ist es leer. Der Terminal-Chat zeichnet dieselben Spans auf, und `/insights` in der App endet mit einem Timing-Wasserfall der letzten Durchgänge des Chats. Der Endpunkt steht unter Einstellungen → Allgemein → **Speicher & Traces…**.
- **Gedächtnis aufräumen (Auto-Dream)** (`lib/memorystore.js`). `POST /api/memories/consolidate` (`dryRun`, `apply`, `useModel`, `staleDays`) führt doppelte Erinnerungen zusammen, lässt die neuere Aussage gewinnen, wenn zwei einander widersprechen, und entfernt alte; mit `dryRun` berichtet es nur. `"memoryConsolidation"` in `settings.json` führt es von selbst aus, wenn die App im Leerlauf ist (standardmäßig an). Im Gedächtnisfenster der App: **Im Leerlauf Konsolidieren (Auto-Dream)** und **Jetzt Konsolidieren**, das zeigt, was sich ändern würde, bevor es das tut. Es betrifft nur Aus Chats: [Gespeicherte Infos und Projektgedächtnis](features.md#memory) werden nie umgeschrieben.
- **Terminals.** Das Werkzeug `read_terminal` der KI liest das Ende eines Terminals, das du im Bereich „Terminals“ geöffnet hast (nur lesend, bis zu 500 Zeilen; `GET /api/terms/recent?id=…&lines=…`). Mit `"persistentTerminals": true` leben die Shells und ihr Scrollback in einem Hintergrund-Host und überstehen einen Neustart des Servers (Einstellungen → Allgemein → **Terminals beim Neuladen der App weiterlaufen lassen**). Im Nachrichtenfeld hängt `@terminal` die letzte Ausgabe eines Terminals an.
- **Auto-Router-Beschriftung.** Mit `router:auto` gibt der Terminal-Chat aus, welches Modell er für einen Durchgang gewählt hat und warum (`auto → <model>`), und behält diese Beschriftung in seiner Statuszeile. Die App zeigt sie auf der Modellschaltfläche.
- **Aktualisierungen ohne Git.** Bei einer Installation ohne Quellordner kann `GET /api/self-update/plan` stattdessen ein GitHub-Release anbieten: Es nennt die Datei und ihre Größe, nichts wird heruntergeladen, bevor `POST /api/self-update/confirm` (`confirm: true`, `tag`) kommt, und der Download wird vor der Installation gegen die `SHA256SUMS` des Releases geprüft. Bei Abweichung wird er gelöscht. In der App fragt die Schaltfläche „Aktualisieren“ vorher und nennt die Datei und ihre Größe.
- **Sandbox aufräumen.** `POST /api/sandbox/cleanup` (`all: true`) nimmt die Ordnerberechtigungen zurück, die der Sandbox-Benutzer von Windows für Projekte bekommen hat (siehe die Betriebssystem-Sandbox oben): Einstellungen → Berechtigungen → **Sandbox-Ordnerberechtigungen Aufräumen**.

---

← [Slash-Befehle](commands.md) · [Alle Seiten](README.md) · [Neuigkeiten und Geschichte](changelog.md) →
