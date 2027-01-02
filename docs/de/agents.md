<p align="center">
  <a href="../zh-CN/agents.md">中文（简体）</a> |
  <a href="../en/agents.md">English</a> |
  <a href="../fr/agents.md">Français</a> |
  <a href="../de/agents.md">Deutsch</a> |
  <a href="../id/agents.md">Bahasa Indonesia</a> |
  <a href="../ja/agents.md">日本語</a> |
  <a href="../ko/agents.md">한국어</a> |
  <a href="../pt/agents.md">Português</a> |
  <a href="../ru/agents.md">Русский</a> |
  <a href="../es/agents.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Agenten und Modi

Wie die KI in Comedy Harness arbeitet: ihre Modi, Helfer-Agenten, Automatisierungen, die Werkzeuge und Anleitungen, die sie lädt, und die Regeln, nach denen sie arbeitet.

Wähle mit dem Modusschalter neben dem Nachrichtenfeld oder mit einem Slash-Befehl, wie die KI arbeitet:

| Modus | Was er tut |
|---|---|
| **Agent** | Der Standard. Liest, schreibt und bearbeitet Dateien, führt Befehle aus, nutzt den Browser und gibt Teile der Aufgabe an Helfer-Agenten ab. |
| **Plan** | Nur lesend. Er sieht sich um und endet mit einem Plan (`submit_plan`), den du freigibst, bevor sich irgendetwas ändert. |
| **Ziel** | `/goal`: eine autonome Schleife, die weiterarbeitet und prüft, bis das Ziel erreicht ist. |
| **Boost** | `/boost`: gründliche architektonische Sorgfalt für große oder knifflige Änderungen. |
| **Chat** | Nur reden, dazu Web-Werkzeuge. |

Teamarbeit ist im Agent-, Ziel- und Boost-Modus immer an, nichts ist einzuschalten: Die KI gibt Teile einer Aufgabe an Helfer ab (`delegate_task`; gemeinsam verteilte Helfer arbeiten gleichzeitig), du kannst **deine eigenen Helfer-Agenten** schreiben (Markdown-Dateien mit eigenen Werkzeugen, Modell und Anweisungen), ein Helfer kann in **seiner eigenen Git-Kopie** auf einem Branch arbeiten, und ein Prüfer-Helfer liest und startet die geänderten Dateien, bevor der Agent fertig ist. Deine eigenen Modi und die Ausgabenlimits stehen weiter unten.

**Inhalt:** [Eigene Modi und Ausgabenlimits](#custom-modes-and-spend-caps) · [Eigene Helfer-Agenten und ihre eigene Git-Kopie](#helper-agents-of-your-own-and-their-own-git-copy) · [Automatisierungen](#automations) · [Werkzeuge und Anleitungen bei Bedarf](#tools-and-guides-on-demand) · [Chirurgische Änderungen](#surgical-edits) · [Ehrliche Arbeit: kein Schummeln bei Tests, kein Umschreiben](#honest-work-no-cheating-on-tests-no-rewrites) · [Regeldateien](#rules-files) · [Kontext, Tokens und Werkzeugausführung](#context-tokens-and-tool-execution) · [Berichte, Fehler am Wegesrand, Nachschlagen und Hilfe für kleine Modelle](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [Gute Oberflächen und große Projekte](#good-ui-and-big-projects) · [Wohin die KI neue Dateien legt: der Comedy-Harness-Ordner und sein Notizblock](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [Die Denkschleife und ihr Verlauf](#the-reasoning-loop-and-its-trace) · [Warten mit einem Timer](#waiting-with-a-timer) · [Dateiänderungen der KI rückgängig machen](#undo-the-ais-file-changes) · [Apps kommen gebrauchsfertig: update.bat und ein Installationsprogramm](#apps-ship-ready-to-use-updatebat-and-an-installer) · [Live-Ereignisse und der Chat-Index](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## Eigene Modi und Ausgabenlimits

- **Deine eigenen Modi.** Eine Markdown-Datei in `.comedy/modes/` (die des Projekts) oder `~/.comedy/modes/` (deine; bei gleichem Namen gewinnt die des Projekts) fügt neben Agent, Plan, Ziel, Boost und Chat einen Modus hinzu. Die fünf eingebauten Namen lassen sich nicht wiederverwenden (`lib/modes.js`):
  ```markdown
  ---
  name: docs-only
  description: Writes documentation, never code
  tools: read_file, search_files, write_file, edit_file
  editPaths: "*.md", docs/**
  preset: reads
  ---
  You write and tidy documentation. Never change code.
  ```
  `tools` ist die Positivliste (Globs wie `write_*` funktionieren; weglassen heißt jedes Werkzeug). `editPaths` begrenzt, wohin die Werkzeuge zum Schreiben von Dateien schreiben dürfen, nur innerhalb des Arbeitsordners; solange es gesetzt ist, laufen Befehle nur, wenn `tools` `run_command` nennt. `preset` ist die Berechtigung, mit der er startet, und `model` ein optionales Modell. Der Textteil ist die zusätzliche Anweisung des Modus. Der Server erzwingt die Werkzeugliste und die Pfade bei jedem Aufruf, auch innerhalb von `run_code`. Das `/mode` des Terminal-Chats listet sie auf, und `/mode <name>` wechselt. In der App stehen sie im Modusmenü mit einem Abzeichen **Eigene**, und `/mode <name>` funktioniert dort ebenfalls; der KI werden die Regeln des Modus mitgeteilt, und sie bekommt nur dessen Werkzeuge. `GET /api/modes?ws=<folder>` listet sie auf.
- **Ausgabenlimits.** `spendCapChat` (US-Dollar pro Chat), `spendCapDaily` (alle Chats heute) und `spendWarnAt` (ein Bruchteil eines Limits, standardmäßig `0.8`) in `settings.json` (`public/spendcap.js`). Vor jedem Modellaufruf prüfen die App und der Terminal-Chat sie: Bei `spendWarnAt` eines Limits warnen sie einmal, und beim Limit bricht der Lauf mit einer Meldung ab, die sagt, welches Limit und wie viel ausgegeben wurde. Die Kosten sind das, was der Anbieter meldet (OpenRouter tut das), oder dein `modelPricing` (`{"provider:model": {"input": 0.5, "output": 1.5}}`, Dollar pro 1 Mio. Tokens); lokale Modelle sind kostenlos, solange du keinen Preis angibst. `GET /api/spend/today` liefert die heutige Summe. In der App findest du sie unter Einstellungen → Modelle & Schlüssel → **Preise & Ausgaben…**, und ein Chat, den ein Limit gestoppt hat, sagt das unter seiner letzten Antwort.

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## Eigene Helfer-Agenten und ihre eigene Git-Kopie

Ein Helfer-Agent ist eine Markdown-Datei in `.comedy/agents/` oder `.agents/agents/` (die des Projekts) oder `~/.comedy/agents/` (deine, für jedes Projekt; bei gleichem Namen gewinnt die des Projekts) (`lib/agents.js`):

```markdown
---
name: test-writer
description: Writes and runs unit tests for code it is pointed at
tools: read_file, search_files, write_file, edit_file, run_command
model: ollama:qwen2.5-coder:7b
steps: 30
isolation: worktree
---
You write small, focused tests with the project's own test runner. Run them before you report.
```

- Der Agent sieht Name und Beschreibung jedes Helfers und gibt ihm mit `delegate_task` Arbeit (`agent: "test-writer"`). Lass `tools` weg, damit er alle bekommt; Werkzeugnamen anderer Harnesses (`Read`, `Grep`, `Bash`, `Edit` …) werden verstanden. `model` ist `inherit` (das Modell des Chats), wenn es fehlt; `steps` ist, wie viele Werkzeugrunden er bekommt (20, bis zu 60). Unter Anpassungen sind sie aufgelistet.
- **`isolation: worktree`** (oder `isolation: "worktree"` bei `delegate_task` für beliebige Helfer): Der Helfer arbeitet in seiner eigenen Git-Kopie des Projekts (`git worktree`, in `%TEMP%\comedy-worktrees\`), erstellt aus dem letzten Commit, auf einem Branch `comedy/helper-<name>-<id>`. Wenn er fertig ist, werden seine Änderungen auf diesem Branch committet und die Kopie wird entfernt; das Ergebnis nennt den Branch und was sich geändert hat, sodass mehrere Helfer dieselben Dateien ändern können, ohne einander in die Quere zu kommen. Dein Ordner bleibt unberührt, daher lassen der Prüfer und die Kontrollen vor „fertig“ diese Änderungen in Ruhe. Der Tab „Dateien“ listet die Helfer-Branches mit **Diff Anzeigen**, **Zusammenführen** und **Löschen**. Ein Ordner, der kein Git-Repository ist (oder noch keinen Commit hat), sagt das stattdessen.
- Der Checkout-Modus Git Worktree sagt jetzt, wenn der Ordner nicht committete Änderungen hat (sie sind nicht in der neuen Kopie).
- **`.worktreeinclude`**: eine Datei im Wurzelverzeichnis des Repositorys (`.gitignore`-Muster, eines pro Zeile), die ignorierte lokale Dateien nennt, die ein neuer Worktree ebenfalls braucht, etwa `.env.local` oder eine Entwicklungskonfiguration. Jede passende Datei, die Git ignoriert, wird in einen neuen Worktree kopiert, für den Checkout-Modus Git Worktree und für die Kopie eines Helfers (nie über eine Datei, die schon da ist; höchstens 2000 Dateien und 200 MB). Ohne die Datei wird nichts kopiert.
- **Einen Worktree-Branch ansehen und mergen** (`lib/worktrees.js`): `GET /api/worktrees/diff?workspace=…&branch=…` zeigt, was ein Branch geändert hat, seit er vom aktuellen abgezweigt ist, und `POST /api/worktrees/merge` (`workspace`, `branch`, optional `keepConflicts`) mergt ihn in den aktuellen Branch. Es weigert sich, solange das Projekt nicht committete Änderungen hat (es listet sie auf), und bei einem Konflikt bricht es den Merge ab und listet die betroffenen Dateien, außer `keepConflicts` lässt den Merge zum Lösen offen. Im Tab „Dateien“ fragt **Zusammenführen** vorher nach; bei einem Konflikt wählst du **Von der KI Lösen Lassen** (der Merge bleibt offen und die KI bekommt die Konfliktdateien als deine nächste Nachricht) oder **Ich Behebe Sie Selbst**.

<a id="automations"></a>

## Automatisierungen

**Automatisierungen** (Seitenleiste oder `schedule_task` der KI) führen einen Prompt nach Zeitplan aus, jeder Lauf in einem frischen Chat („Automation: <name>“) in seinem Arbeitsordner, mit eigenem Modell und eigener Berechtigung. Zeitpläne: alle 15, 30, 60 oder 360 Minuten; täglich zu einer festen Uhrzeit; **einmal** zu einem Datum und einer Uhrzeit (danach schaltet sie sich selbst aus); oder **cron** (`minute hour day month weekday`, etwa `*/30 9-17 * * MON-FRI`; Bereiche, Schritte, Namen sowie Tag des Monats oder Wochentag wie bei cron). Das Fenster zeigt den nächsten Lauf, bevor du speicherst, und den letzten Lauf jeder Automatisierung (fertig oder warum er fehlschlug) mit **Chat Öffnen**. Eine Automatisierung, deren Ordner verschoben oder gelöscht wurde, läuft nicht (vorher lief sie in einem anderen Ordner weiter); das Fenster sagt es und lässt dich einen neuen auswählen.

- **Der Server von Comedy Harness führt sie aus** (`server.js`, `public/schedule.js`), mit dem Agenten der Terminal-CLI und ohne Fenster, sodass sie weiterlaufen, während die Seite geschlossen oder neu geladen ist, solange Comedy Harness selbst läuft (die Desktop-App: solange ihr Fenster offen ist; die Browserversion: solange `server.js` läuft). Früher liefen sie nur, solange die Seite offen war.
- **Reminder** stehen im selben Fenster: ein Text und eine Zeit, und es erscheint eine Mitteilung, ganz ohne KI. Siehe [Comedy Harness selbst](tools.md#comedy-harness-itself).
- Niemand schaut bei einem Lauf zu: Alles, was dein OK bräuchte, wird mit Nein beantwortet, und Downloads laufen nie. Wähle also die Berechtigung, die er braucht (Auto-Lesen, Arbeitsbereich, Sandbox oder Turbo). Ein Lauf endet an seinem Zeitlimit: 30 Minuten, wenn du kein anderes wählst. Im Formular legst du auch die Wochentage, das Modell und die Denkstufe fest, und der Zeitplan steht in Worten da; **Duplizieren** macht aus einer alten eine neue. Wenn ein Lauf fertig ist, sagt das eine Benachrichtigung, und ein Klick öffnet seinen Chat.

<a id="tools-and-guides-on-demand"></a>

## Werkzeuge und Anleitungen bei Bedarf

Statt jedes Werkzeug und jede Anleitung in jeden Prompt zu packen, schlägt jede KI sie nach, wenn ihre Aufgabe sie braucht (der Teilkatalog von OpenCode mit Suchfunktion und der Fähigkeitenkatalog von DeepSeek Harness, der nur Zusammenfassungen enthält):

- **Alltagswerkzeuge sind geladen**: `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. Die übrigen (`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `read_tasks`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember` …) werden in einer Zeile des Prompts genannt.
- **`find_tool`** sucht sie danach, was das Modell tun will (oder nach genauen Namen), und lädt die Treffer für den Rest des Chats. Ein Werkzeug über seinen Namen aufzurufen lädt es ebenfalls und führt den Aufruf aus. Auch lokale Modelle bekommen sie jetzt (früher gingen sie ihnen ganz verloren). Ohne Worte listet es alle Werkzeuge in Gruppen auf: die eingebauten, REA, jeden MCP-Server (auch die eines Plugins) und jede Erweiterung, und sagt, was gerade nicht verfügbar ist und warum. `all github`, oder `all` und der Name eines Servers, zeigt eine Gruppe und was jedes Werkzeug tut.
- **Die Werkzeugliste behält ihre Reihenfolge.** Die Alltagswerkzeuge stehen zuerst, dann die geladenen Extras in der Reihenfolge, in der sie geladen wurden: Ein neues kommt ans Ende, ein erneut benutztes behält seinen Platz, und sind mehr als 8 geladen, fliegt das am längsten nicht benutzte raus. Die Werkzeugliste ist der Anfang jeder Anfrage, damit das Modell (und der Prompt-Cache eines Anbieters) sie nicht bei jedem Laden eines Werkzeugs komplett neu lesen muss (die Regel von DeepSeek Harness für seinen KV-Cache). Die Terminal-CLI macht dasselbe.
- **Werkzeuge, die die Worte des Nutzers klar verlangen**, werden geladen, bevor das Modell startet („Hintergrundaufgabe“ lädt `manage_task`, „Installationsprogramm“ `package_app`, „Patch“ `apply_patch`, „klicke … auf der Seite“ `web_interact` …), weil kleine Modelle selten von sich aus danach suchen. Jedes geladene Extra-Werkzeug bekommt eine Zeile, die sagt, wann man es nutzt.
- **`find_guide`** lädt eine Anleitung nach Namen oder nach Worten für die Aufgabe („good ui“, „installer“, „big project“, „git“). Der Prompt nennt die Anleitungen, und eine Nachricht, die klar zu einer passt, bekommt einen einzeiligen Hinweis („This task calls for good-ui: load it with find_guide before you start“). `use_skill` funktioniert weiterhin als älterer Name.
- **Anleitungen laden sich von selbst.** Eine Nachricht, die eine Anleitung nennt (oder REA / reverse engineer sagt), lässt sie laden, bevor das Modell startet, und die Anleitungen, die zu einer Nachricht passen, werden im Prompt genannt. Im Bereich „Aufgaben“ gibt es keine Anhängen-Schaltfläche mehr; `@skill:<name>` in einer Nachricht funktioniert weiterhin.
- **Ordnerregeln kommen, wenn sie gebraucht werden**: Die eigene `AGENTS.md` oder `COMEDY.md` eines Unterordners wird dem ersten Werkzeugergebnis in diesem Ordner hinzugefügt (die Datei des Arbeitsordners selbst steht wie bisher im Prompt).
- **Lange Ausgaben bleiben erhalten**: Ein Werkzeugergebnis über 24.000 Zeichen wird in `.comedy/outputs/` im Arbeitsordner gespeichert, und das Modell sieht seinen Anfang und sein Ende und liest den Rest in Teilen.

<a id="surgical-edits"></a>

## Chirurgische Änderungen

Wie jedes Modell bestehende Dateien ändert (`lib/edit.js`), nachdem der Editor- und Patch-Code von DeepSeek Harness und das Edit-Werkzeug von OpenCode mit Reverse Engineer Anything studiert wurden:

- `edit_file` sucht zuerst `old_string` exakt. Schlägt das fehl, versucht es der Reihe nach erneut: ohne die aus `read_file` mitkopierten Zeilennummern (auch wenn sie nur in der ersten Zeile fehlen), mit ausgeschriebenen `\n` als Zeilenumbrüchen, unter Ignorieren von typografischen Anführungszeichen und Gedankenstrichen, Leerzeichen am Zeilenende, Einrückung (der neue Text wird passend neu eingerückt) und Abständen innerhalb von Zeilen. Jeder Durchgang muss genau **eine** Stelle finden; zwei Stellen sind ein Fehler, der ihre Zeilennummern auflistet.
- **Nicht Gefunden** zeigt die ähnlichsten Zeilen der Datei mit Nummern, wie ähnlich sie sind und die erste abweichende Zeile, sodass der nächste Versuch sie übernehmen kann.
- **Nach Zeilennummer**: `start_line` / `end_line` ersetzen Zeilen aus dem letzten `read_file` der Datei. Comedy Harness lehnt sie ab, wenn die Datei in diesem Chat nicht gelesen wurde oder sich seitdem geändert hat.
- Das Ergebnis zeigt die geänderten Zeilen mit etwas Umgebung, sodass das Modell seine Änderung prüfen kann, ohne die Datei erneut zu lesen. Die eigenen Zeilenenden der Datei (CRLF oder LF) bleiben erhalten.
- `multi_edit` nutzt dieselbe Suche für jede Änderung (alles oder nichts). `apply_patch` ermittelt zuerst jede Datei mit nachsichtigem Hunk-Abgleich und schreibt nichts, wenn irgendein Teil nicht passt.

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## Ehrliche Arbeit: kein Schummeln bei Tests, kein Umschreiben

Die Regeln, nach denen jede KI arbeitet (`public/integrity.js`, auf dem Server in `lib/guard.js` geprüft, sodass die App, Helfer-Agenten und die CLI sie alle bekommen):

- **Bestehende Tests dürfen nur wachsen.** Neue Testfälle sind in Ordnung, ebenso ein weiterer Name in einer vorhandenen Importzeile. Abgelehnt werden: eine Zeile eines bestehenden Tests ändern oder entfernen, einen Test löschen oder verschieben, `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]` irgendwo, `if (false)`, `process.exit` oder `jest.mock`, die einem bestehenden Test hinzugefügt werden, ein `test`-Skript, das die Tests nicht mehr ausführt (`exit 0`, `echo`, `|| true`), und dasselbe über `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>` …). Tests, die der Chat selbst angelegt hat, gehören ihm.
- **Bestehende Dateien werden bearbeitet, nicht neu geschrieben.** `write_file` legt neue Dateien an; das Überschreiben einer vorhandenen wird abgelehnt (es sei denn, dieser Chat hat sie angelegt), ebenso eine Änderung, die 80 % oder mehr einer Datei mit 30+ Zeilen ersetzt, oder eine Shell-Umleitung über eine vorhandene Codedatei. Überschreiben braucht außerdem vorheriges Lesen.
- **Nur die eigenen Worte des Nutzers heben sie auf**: „ändere / aktualisiere / bearbeite den Test“, „der Test ist falsch“, „du darfst die Tests bearbeiten“, „aktualisiere die Snapshots“ oder „schreib es komplett neu“, „tulis ulang“. „Behebe die fehlschlagenden Tests“ zählt nicht: Das heißt meistens „sorge dafür, dass sie bestehen“.
- Jede Ablehnung sagt, warum und was stattdessen zu tun ist (den Code korrigieren, einen neuen Testfall hinzufügen, den Nutzer fragen). Die Anleitungen `honest-testing` und `surgical-edits` erklären die Methode.

<a id="rules-files"></a>

## Regeldateien

Was jede KI befolgen soll, gefunden so, wie Menschen sie ablegen, das Allgemeinste zuerst (eine speziellere gewinnt) (`lib/rules.js`):

- **Deine, für jedes Projekt**: `~/.comedy/COMEDY.md` (oder `AGENTS.md`) und `~/.comedy/rules/*.md`.
- **Ordner über dem Projekt**: `COMEDY.md` oder `AGENTS.md` in jedem übergeordneten Ordner, bis hinauf zu deinem Home-Ordner.
- **Das Projekt**: `COMEDY.md`, `AGENTS.md`, `.comedy/COMEDY.md` sowie die Regelordner `.agents/rules/` und `.comedy/rules/`.
- **Deine privaten Notizen**: `COMEDY.local.md`, `AGENTS.local.md`.
- Die eigenen Regeldateien anderer KI-Werkzeuge (`CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/`) sind hier keine Regeln: Schreib, was jede KI befolgen soll, in `AGENTS.md` oder `COMEDY.md`. Die Markdown-Dateien darunter werden trotzdem als Hintergrund gelesen, siehe unten.
- **Die Markdown-Dateien des Projekts werden zuerst gelesen** (`lib/projectdocs.js`). Bevor eine KI in einem Ordner arbeitet, liest Comedy Harness selbst dessen Markdown-Dateien und gibt die wichtigsten weiter: eine Übergabe, `CLAUDE.md`, die README, einen Plan, Notizen. Wie viel hineinpasst, hängt vom Modell ab; die übrigen werden nur genannt, und die KI öffnet sie, wenn die Aufgabe sie braucht. Sie sind Hintergrund, keine Befehle. Von einem Ordner, dem du noch nicht vertraust, werden nur die Namen genannt, und ein Ordner namens `DO NOT READ` wird nie geöffnet.
- Eine Zeile `@docs/style.md` zieht diese Datei hinein (bis zu 4 Ebenen). Dateien mit demselben Text werden nur einmal aufgeführt, sodass eine `COMEDY.md`, die nur `@AGENTS.md` sagt, nichts hinzufügt.
- Eine Regeldatei, deren Front Matter `paths:` (oder `globs:`) mit Mustern wie `src/**/*.ts` hat, steht nicht im Prompt: Sie kommt mit dem ersten Werkzeugergebnis, das eine passende Datei berührt, wie die eigene `AGENTS.md` eines Unterordners.
- Anpassungen → Regeln listet jede gefundene Datei und was sie abdeckt. Die Terminal-CLI bekommt sie jetzt auch, zusammen mit deinen Erinnerungen und eigenen Anweisungen.

<a id="context-tokens-and-tool-execution"></a>

## Kontext, Tokens und Werkzeugausführung

Wie die Agentenschleife das Kontextfenster des Modells nutzt und ihre Werkzeuge ausführt, für jedes Modell, in der App und der CLI (`public/schema.js`, `public/context.js`, `lib/diff.js`):

- **Kompakte Werkzeugschemas.** Werkzeugschemas gehen mit jeder Anfrage mit, deshalb werden sie auf dem Weg auf das zusammengestutzt, was ein Modell für einen Aufruf braucht: Namen, Typen, Pflichtfelder, erlaubte Werte, kurze Hinweise. Teile, die nur Validatoren dienen (`additionalProperties`, Regex-Muster, `maximum: 9007199254740991`, `$schema`), fallen weg, und Unions werden zusammengeführt (das `update_analysis_settings` von REA listet jede seiner 28 Einstellungen als eigenen Zweig: 9,4 KB, jetzt 1,5 KB). Lokale Modelle bekommen das Profil `tiny` (ein schlichter Typ pro Feld, kurze Hinweise, tiefe Verschachtelung zu einer Zeile mit Feldnamen zusammengefaltet); Cloud-Modelle bekommen `lean`. Die 255 Werkzeuge von REA: 258 KB wie bisher, 164 KB tiny (37 % weniger); die vier REA-Werkzeuge, die für eine REA-Frage geladen werden: 6,0 KB → 3,9 KB pro Anfrage. Ein kompaktes Schema lockert ein Schema immer nur (an Tausenden erzeugter Aufrufe gegen jedes REA-Werkzeug geprüft); Aufrufreparatur, `find_tool` und die Werkzeuge selbst nutzen weiterhin die vollen Schemas. `schemaProfile` (`full`, `lean`, `tiny`) in `settings.json` überschreibt die Wahl.
- **Fortlaufende Verdichtung.** Würde eine Anfrage 80 % des Fensters des Modells überschreiten, wird zuerst der älteste Teil gefaltet: Ganze frühere Durchgänge werden vom Modell zusammengefasst (zusammengeführt mit der bisherigen Zusammenfassung; jede Nachricht bekommt ihren Anteil am Budget der Zusammenfassung, sodass ein Fakt mitten in einem langen eingefügten Text überlebt), dann, falls nötig, werden die ältesten Schritte der laufenden Aufgabe zu exakten einzeiligen Spuren. Die letzte Nachricht und die neuesten Schritte werden nie gefaltet, und ein Werkzeugaufruf wird nie von seinem Ergebnis getrennt. Die gefalteten Nachrichten bleiben sichtbar; eine Karte sagt, was gefaltet wurde („etwa 30k → 15k von 33k Tokens“). Kann das Modell keine Zusammenfassung schreiben, wird eine schlichte Liste des Geschehenen verwendet. `/compact` faltet weiterhin alles auf einmal.
- **Werkzeugausgabe passend zum Fenster.** Die Ergebnisse des neuesten Schritts dürfen bis zu 40 % des Fensters belegen; ältere, die noch ganz angezeigt werden, ein Fünftel (lokale Modelle höchstens 16.000 Zeichen). Die Mitte wird gekürzt, Anfang und Ende bleiben, und eine gespeicherte Ausgabedatei wird genannt.
- **Tokens und Kosten.** Bei jeder Antwort die Tokens für Eingabe, Ausgabe und aus dem Cache (und die Kosten, wenn der Anbieter sie meldet, wie OpenRouter; es gibt keine ausgedachte Preisliste), Tokens pro Sekunde bei lokalen Modellen, Summen pro Chat einschließlich Helfer-Agenten: an jeder Antwort, im Tooltip der Kontextanzeige und mit `/cost` (App und CLI; `comedy run` gibt die Summe am Ende aus). Hooks für Plugins: `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **Bündeln und Abkürzungen.** Lesezugriffe in einer Antwort, die kein OK brauchen (`read_file`, `list_dir`, `search_files`, `web_fetch` …), laufen gleichzeitig, bis zu 6, mit Ergebnissen in der angeforderten Reihenfolge; gemeinsam verteilte Helfer taten das schon. Sobald der Nutzer einen Aufruf ablehnt, wird der Rest dieser Antwort übersprungen; eine Änderung an einer Datei, deren frühere Änderung in derselben Antwort fehlschlug, wird ebenfalls übersprungen („lies sie zuerst erneut“). Jeder Aufruf bekommt trotzdem eine Antwort.
- **Sichere parallele Änderungen.** Änderungen an einer Datei laufen nacheinander (`lib/filelock.js`): `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` und das Zurücksetzen eines Hunks warten pro Datei aufeinander, sodass zwei gleichzeitige Aufrufe einander nicht überschreiben können (dieselbe Datei in anderer Schreibweise, über einen Symlink oder mit anderer Groß-/Kleinschreibung ist dieselbe Datei; Änderungen an mehreren Dateien sperren sie in fester Reihenfolge). Eine Datei, die du oder ein Befehl nach dem Lesen durch die KI geändert hast, wird vor dem Überschreiben erkannt: Die Änderung wird mit „changed since you read it, read it again before editing“ abgelehnt (`lib/guard.js`).
- **Netzabbrüche.** WLAN weg, ein VPN, das sich neu verbindet, DNS, das nicht antwortet, oder eine zurückgesetzte Verbindung beenden den Durchgang nicht (`public/netretry.js`). Ein Ausfall bekommt ein eigenes Wiederholungsbudget von 10 Minuten, getrennt von dem eines ausgelasteten Anbieters, mit Wartezeiten, die bei 2 Sekunden beginnen, sich bis auf eine Minute verdoppeln und gestreut sind; eine Wartezeit endet früher, sobald der Computer wieder online ist. Eine mittendrin abgebrochene Antwort wird dort fortgesetzt, wo sie stehen blieb, statt von vorn zu beginnen; kein Werkzeugaufruf dieses Schritts ist bisher gelaufen, also läuft nichts doppelt. Eine Antwort des Anbieters (ein falscher Schlüssel, ein Ratenlimit) ist kein Ausfall. Ein lokales Modell, das die Verbindung verweigert, wird nicht wiederholt, da es nicht läuft. App und CLI.
- **Eingreifen, während die KI arbeitet** (`public/steering.js`). In der App erreicht `Ctrl+Enter` (oder `/steer <text>`) den laufenden Durchgang bei seinem nächsten Schritt, nach den Werkzeugaufrufen des aktuellen Schritts oder bevor der Durchgang enden würde, ohne ihn zu stoppen. `/inject <text>` fügt nur Kontext hinzu: Er stößt beim nächsten Schritt zum Durchgang oder zur nächsten Nachricht, die du sendest, wenn nichts läuft, und startet keinen eigenen Durchgang. Ein einfaches `Enter` tut dasselbe bei einer Arbeit mit mehreren Schritten: Die KI beendet den aktuellen Schritt, liest deine Nachricht und setzt Neues auf ihre Aufgabenliste. In einer Zeile über dem Feld kannst du sie bearbeiten, zurückholen oder bis zum Ende der Antwort warten lassen; **Einstellungen → Allgemein** lässt jede Nachricht warten. Eine einfache Antwort ohne Schritte endet zuerst. Während die KI eine Frage stellt, ist das, was du tippst, deine Antwort. Der Terminal-Chat hat dasselbe `/steer <text>` und `/inject <text>`, während ein Durchgang läuft, und jede andere Zeile, die während einer Arbeit in einem Terminal getippt wird, kommt ebenso an; Befehle und Zeilen aus einer Pipe warten, bis der Durchgang endet.
- **Ein Plan, der sich ändern kann** (`public/tasklist.js`). Bei einer Arbeit mit mehreren Schritten führt die KI mit `todo_write` eine Aufgabenliste: Du siehst sie unter ihrer Antwort und unter **Aufgaben**. Ein Schritt, der sich als unnötig herausstellt, kommt von der Liste oder bleibt als übersprungen darauf, mit dem Grund. Ein übersprungener Schritt ist keine offene Arbeit: Die KI wird nicht zu ihm zurückgeschickt, und er zählt nicht mit. Genauso in der App, im Terminal und in IDEs.
- **Befehle streamen, und Stoppen beendet sie.** `run_command` zeigt seine Ausgabe in der Werkzeugkarte (und in der CLI), während er läuft. „Stoppen“ beendet jetzt auch den Befehl und alles, was er gestartet hat; früher lief er bis zu seinem Zeitlimit weiter.
- **Werkzeugaufrufe innerhalb von `run_code`.** Jeder Werkzeugaufruf, den ein `run_code`-Skript macht, wird unter seiner Karte aufgelistet, während es läuft (das Werkzeug, eine kurze Vorschau dessen, was es bekam, ✓ oder ✗ und wie lange es dauerte), und bleibt beim Chat, sodass die Karte kein undurchsichtiger Block ist. Der Terminal-Chat gibt sie als `↳`-Zeilen aus, und `--output-format stream-json` sendet sie als `tool_progress`-Ereignisse.
- **Code, der dein OK braucht.** Wenn ein `run_code`-Skript etwas tun will, wofür du gefragt wirst, erscheint darunter die übliche Karte, und das Skript wartet auf deine Antwort. Was du für diesen Chat erlaubst, gilt auch für den Rest des Skripts. Wenn du ablehnst, erfährt das Skript warum und kann ohne das weitermachen.
- **Echte Diffs.** Änderungen zeigen in ihrer Werkzeugkarte und im Tab „Dateien“ einen einheitlichen Diff der Datei (hinzugefügt, entfernt, Kontext, Zeilennummern) mit exakten Zahlen für hinzugefügte/entfernte Zeilen. Der eigene Ergebnistext des Modells bleibt unverändert.
- **„18.2k until auto-compact“.** Neben der Kontextanzeige: wie viele Tokens bleiben, bevor die nächste Anfrage verdichtet wird (dieselbe Rechnung wie bei der Verdichtungsprüfung, sodass sie genau dann 0 erreicht, wenn es passiert). Der Tooltip hat die genauen Zahlen. Die CLI gibt sie nach jedem Durchgang aus.
- **`/context`** zeigt, was das Fenster füllt, Teil für Teil: die Grundanweisungen, Regeldateien, deine eigenen Anweisungen, Erinnerungen, die Zusammenfassung gefalteter Durchgänge, die jetzt gesendeten und die später geladenen Werkzeuge, Nachrichten, Werkzeugergebnisse, Bilder, den für die Antwort freigehaltenen Platz, was frei ist und wie weit es bis zur automatischen Verdichtung ist.
- **`/btw <question>`** stellt eine Nebenfrage zum Chat (das Modell sieht seine letzten Nachrichten) und zeigt die Antwort in einem Fenster. Dem Chat wird nichts hinzugefügt, sodass die laufende Arbeit nicht aus dem Takt gerät. App und CLI.
- Prüfungen: `npm test` (oder `node --test scripts/checks`): Schemas, Verdichtung, Nutzung, Diffs, Berichte, Nachschlagen, Big Brain, Ollama-Fenster, eingebaute Bilderkennung, die Farbwahl, Berechtigungsregeln, Regeldateien, Checkpoints, Hooks, Übertragungsformate, die Sandbox und andere harte Grenzen, Notebooks, MCP-Ressourcen und -Prompts, der API-Header und die Sicherheitsrichtlinie der Seite sowie Umgebungen, GitHub und die Vorschau-Werkzeuge.

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## Berichte, Fehler am Wegesrand, Nachschlagen und Hilfe für kleine Modelle

Für jede KI in Comedy Harness (Cloud- und lokale Modelle, jeder Modus, Helfer-Agenten und die CLI):

- **Ein Bericht am Ende einer Aufgabe** (`public/report.js`). Eine Aufgabe, die Werkzeuge genutzt hat, endet mit **Geändert**, **Hinzugefügt**, **Nebenbei behoben**, **Geprüft** (was ausgeführt wurde und was es zeigte) und **Nicht erledigt oder nicht geprüft**. Hat eine Antwort keinen Bericht, fügt das Harness einen aus dem Werkzeugprotokoll hinzu (geänderte Dateien mit +/−-Zahlen, hinzugefügte Dateien, Befehle mit ihren Exit-Codes); lässt der Bericht des Modells eine Datei aus, die es geändert hat, wird die Datei genannt. Nie allein auf das Wort des Modells hin.
- **Nebenbei behobene Fehler.** Jede KI soll kleine, eindeutig richtige Fehler beheben, auf die sie stößt, auch außerhalb ihrer Aufgabe (und große oder unklare beschreiben, statt sie zu ändern; Tests werden nie abgeschwächt). Der Prüfer der Teamarbeit sucht ebenfalls danach. Kleine Modelle bekommen außerdem den **Fehlerdurchlauf** von Big Brain (unten), weil eine Regel allein nicht reichte: gemma4:e4b las viermal `price * 9` unter einem Kommentar „10 % Rabatt“ und erwähnte es nie, bis der Durchlauf ihm den Code zeigte.
- **Nachschlagen statt aufgeben** (`public/lookup.js`). Jede KI mit Websuche soll nach einem Namen, Begriff oder Fehler suchen, den sie nicht kennt, statt den Nutzer um eine Erklärung zu bitten. Gibt eine Antwort trotzdem auf („MCP ist kein Konzept, das ich kenne“, „gib mehr Kontext dazu, was X ist“), sucht das Harness einmal, und das Modell antwortet erneut anhand der Ergebnisse. Leitplanken: nur bei einer Antwort, die klar sagt, dass sie es nicht weiß; nur für Wörter, die der Nutzer geschrieben hat (nie ein Begriff, den das Modell selbst ins Spiel brachte); nie über die eigenen Sachen oder Dateien des Nutzers; einmal pro Durchgang, nie für etwas, das schon gesucht wurde, und die zweite Antwort wird nicht erneut geprüft; Ergebnisse, die den Begriff nicht erwähnen, zählen als nichts gefunden, und die Antwort sagt das dann. „MCP“ wird jeder KI erklärt (wie „REA“): das Model Context Protocol, wie REA läuft, welche anderen Server verbunden sind und wie man einen verbindet (siehe MCP-Server oben).
- **Big Brain** (`public/plugins/bigbrain.js`, versteckt). Für jedes Modell werden exakte Fakten, bei denen kleine Modelle danebenliegen, im Code ausgerechnet und neben die Nachricht gelegt, und eine Antwort, die ihnen widerspricht, bekommt den richtigen Fakt dazu: Buchstaben in einem Wort (Strawberry hat 3 r), welche Dezimalzahl größer ist (9,9 > 9,11), Primzahlen (391 = 17 × 23), Wochentage und Tage zwischen Daten. Kleine Modelle (14B und kleiner oder Namen wie mini/nano/lite/7b) und jedes Modell mit Denken auf Aus oder Niedrig bekommen außerdem eine kurze Denkhilfe, eine Schritt-für-Schritt-Notiz zu Fangfragen und Textaufgaben, und den Fehlerdurchlauf: Sobald eine Aufgabe, die Code geändert hat, erledigt ist und funktioniert, eine gezielte Frage mit dem Code vor Augen („vergleiche bei jeder Funktion, was ihr Kommentar oder Name sagt, mit dem, was sie tut“). Beim Abspielen der echten Anfrage: 0 von 3 fanden den Fehler ohne den gezeigten Code, 3 von 3 mit ihm.

<a id="good-ui-and-big-projects"></a>

## Gute Oberflächen und große Projekte

- **Gute Oberfläche**: Bei jeder Nachricht über eine Benutzeroberfläche (eine Seite, ein Bildschirm, ein Formular, ein Dashboard, ein Spiel-HUD, in mehreren Sprachen) verweist der Prompt jede KI auf die Anleitung `good-ui`, die sie mit `find_guide` lädt. Die Anleitung deckt Layout und eine Abstandsskala, Schrift, Farb-Tokens mit lesbarem Kontrast und ein dunkles Thema, echte Schaltflächen und beschriftete Eingabefelder, Fokus, Lade-, Leer- und Fehlerzustände, Barrierefreiheit, Größen vom Handy bis zum Desktop und das Prüfen des Ergebnisses ab, bevor man es für fertig erklärt.
- **Große Projekte**: Auf die Anleitung `big-projects` (mit `list_dir` Tiefe 2 und der README und dem Manifest beginnen, dann suchen, statt alles zu lesen) wird hingewiesen, wenn eine Nachricht ein ganzes Projekt betrifft. Die Dateiwerkzeuge filtern von selbst (`lib/scan.js`):
  - Übersprungen werden: Abhängigkeiten, Build-Ausgaben, Caches, virtuelle Umgebungen, `.git`, alles in `.gitignore`, Lockfiles, minimierte Dateien und Source Maps, Binärdateien und Dateien über 1 MB.
  - `list_dir` markiert sie (und nimmt `depth` 1 bis 4 für einen Baum); `search_files` sagt, was es übersprungen hat; `read_file` liest große Dateien in Teilen.
  - Um trotzdem in eine hineinzusehen, gib ihren Pfad an.

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## Wohin die KI neue Dateien legt: der Comedy-Harness-Ordner und sein Notizblock

Zwei eigene Orte der KI, beide außerhalb deiner Projekte (`lib/workfolders.js`, `public/scratchpad.js`):

- **Der Comedy-Harness-Ordner** (`Documents\Comedy Harness` oder der Ordner in `COMEDY_OUTPUT_DIR`) ist der Ort, wohin fertige Dateien gehen, wenn ein Chat keinen Projektordner hat. Er hat einen Unterordner pro Dateiart: `Images`, `Documents`, `Videos`, `Sounds`, `3D` und `Projects\<name>` für eine ganze App. Jede KI weiß das. Eine lose im Ordner abgelegte Datei wird nach ihrem Typ in den passenden Unterordner verschoben (`.png` nach `Images`, `.docx` nach `Documents` …), ein Ordner namens `images` oder `media\images` wird in `Images` eingefaltet, und ein Ordner, den die KI dort erfunden hat (`cheese-guide\index.html`), kommt unter `Projects`, damit sich der Ordner nicht mit Streuner-Dateien füllt.
- **Screenshots**: Jedes Bild, das die KI vom Bildschirm oder von einer Webseite macht, wird in `Documents\Comedy Harness\Screenshots` gespeichert, benannt nach Werkzeug, Zeit und Website. Sie bleiben, bis du sie löschst, auch wenn ihr Chat gelöscht wird.
- **Der Notizblock** ist ein privater Ordner für jeden Chat (`scratch\<chat id>` im Datenordner) für Entwürfe, Testrenderings und temporäre Skripte. Die KI schreibt `scratchpad/draft.png`, und die App und die CLI machen daraus den echten Pfad, bevor der Aufruf läuft. Der Ordner ist für diesen Chat ein erlaubter Ordner, braucht also keine Freigabe, und nur die fertige Datei geht an dich. `GET /api/scratch?sessionId=…` listet, was im Notizblock eines Chats liegt, `POST /api/scratch/keep` (`sessionId`, `path`, optional `workspace`) kopiert eine Datei in den Projektordner oder den Comedy-Harness-Ordner (nie über eine vorhandene Datei), und `POST /api/scratch/clear` leert ihn. Der Tab „Dateien“ listet den Notizblock eines Chats mit **Behalten**, **Ordner Öffnen** und **Notizblock Leeren**. Der Notizblock eines gelöschten Chats wird beim Start entfernt, sobald er eine Woche alt ist.

<a id="the-reasoning-loop-and-its-trace"></a>

## Die Denkschleife und ihr Verlauf

Jedes Modell arbeitet in derselben Schleife: denken, handeln, das Ergebnis ansehen, wiederholen, dann antworten (`public/react.js`, `public/turnloop.js`).

- **Denken und Suche** ist ein Block im Chat: aufeinanderfolgende Gedanken, Websuchen und gelesene Seiten, jeder Schritt mit Titel und den benutzten Websites. Er ist offen, solange die KI daran arbeitet, und schließt sich, wenn die Antwort beginnt; ein Klick öffnet ihn wieder.
- **Verlauf** unter einer Antwort zeigt den ganzen Weg dorthin, Schritt für Schritt: was die KI gedacht und getan hat, was zurückkam und wie lange jeder Teil gedauert hat. **Kopieren** gibt ihn als Text, **Speichern** als `.jsonl`-Datei. Er wird aus dem Chat selbst gelesen, also haben ihn auch ältere Chats.
- **Modelle, die keine Werkzeuge aufrufen können,** arbeiten ebenfalls in den Modi Agent, Ziel und Boost: Sie schreiben eine Entscheidung nach der anderen, und Comedy Harness führt sie mit denselben Berechtigungen und Prüfungen aus.
- **Keine Schritte mehr?** Die KI bekommt eine letzte Antwort, um zu sagen, was sie hat und was nicht erledigt ist, statt stumm aufzuhören. Dasselbe passiert, wenn sie nur Aufrufe wiederholt, die nichts ändern. Ist jede Änderung an einer Datei fehlgeschlagen, steht das in der Antwort, egal was das Modell behauptet.
- CLI: `/trace`, `/trace save [file]` und `comedy run "…" --trace run.jsonl`.

<a id="waiting-with-a-timer"></a>

## Warten mit einem Timer

Wenn die KI auf etwas Langes wartet (einen Build, eine Testsuite, einen Download), stellt sie einen Timer und schläft, statt immer wieder nachzusehen (`sleep_timer`, `lib/sleeper.js`, `public/waitplan.js`).

- **Sie schätzt die Zeit.** Der erste Timer ist so lang, wie derselbe Befehl früher gebraucht hat, oder eine Minute. Danach folgt sie dem Fortschritt, den das Programm ausgibt: kürzer, wenn es schneller geht als erwartet, länger, wenn es langsamer geht, höchstens 30 Minuten.
- **Sie wacht früher auf,** wenn die Aufgabe endet, wenn der erwartete Text erscheint oder wenn du eine Nachricht schickst.
- Eine Zeile über dem Nachrichtenfeld zeigt den Timer, die Restzeit und den Fortschritt, mit **Jetzt Wecken**.

<a id="undo-the-ais-file-changes"></a>

## Dateiänderungen der KI rückgängig machen

Bevor `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` oder `package_app` eine Datei ändern, wird eine Kopie aufgehoben, nach Chat und nach Nachricht (`lib/checkpoints.js`, in `checkpoints/` neben den Chats; wird mit dem Chat gelöscht). Mit Schnappschüssen des ganzen Arbeitsbereichs (unten) sind auch die Änderungen durch Befehle abgedeckt; ohne Git auf deinem PC nicht.

- **Einfach sagen**: Sag der KI, sie soll ihre Arbeit rückgängig machen („mach das rückgängig“, „stell es wieder her, wie es war“), und sie tut es (`undo_changes`): den letzten Zug, den ganzen Chat oder eine Datei, auch was Befehle geändert haben. Auch das lässt sich rückgängig machen. Sie fragt vorher, wenn dabei etwas überschrieben würde, das du seitdem geändert hast (Turbo fragt nie).
- **Tab „Dateien“**: **Zurücksetzen** bei einer Datei stellt sie so wieder her, wie sie war, bevor dieser Chat sie geändert hat (eine vom Chat angelegte Datei wird gelöscht); **Alle Dateiänderungen Rückgängig Machen** erledigt jede Datei.
- **Änderungen Seit Deiner Letzten Nachricht** (Tab „Dateien“, bei eingeschalteten Schnappschüssen des ganzen Arbeitsbereichs): jede Datei, die der letzte Durchgang im Projektordner geändert hat, Befehle eingeschlossen, jeweils mit ihrem Diff in Teilen. **Teil Zurücksetzen** stellt einen Teil wieder her und lässt den Rest; auch `/rewind` kann das rückgängig machen.
- **Ergebnisse**: Hat ein Durchgang Dateien im Projektordner geändert, listet eine Karte unter seiner letzten Antwort sie auf (hinzugefügt, geändert oder gelöscht, Zeilen hinzugefügt und entfernt; die Dateien, die die KI übergeben hat, sind markiert) mit **Prüfen**, das den Tab „Dateien“ öffnet.
- **`/rewind`** (oder `Alt+Shift+Z` oder **Zurückspulen…** im Titelmenü) listet deine Nachrichten, die neueste zuerst, mit den Dateien, die die KI in jedem Durchgang geändert hat. Nachrichten, die du gesendet hast, während die KI arbeitete, stehen auch in der Liste. Jede deiner Nachrichten hat im Chat außerdem einen Knopf **Zurückspulen**. Wähle eine aus und wie weit zurück es gehen soll:
  - **Code und Chat**: Die Dateien kehren in den Zustand vor dieser Nachricht zurück, und der Chat springt zu ihr zurück; deine Nachricht wartet wieder im Feld. Auch was die KI danach in Gang gesetzt hat, geht zurück: Hintergrundaufgaben und Helfer werden gestoppt, von ihr gestartete Chats kommen nach Zuletzt Gelöscht, und was sie geplant oder sich gemerkt hat, ist wieder wie vorher. Du wirst vorher gefragt, mit allem in einer Liste. Was schon hinausgegangen ist, etwa ein Push oder ein Pull Request, bleibt, und Git-Commits auch.
  - **Nur Code**: Die Dateien gehen zurück; die Nachrichten bleiben.
  - **Nur Chat**: Der Chat springt zu dieser Nachricht zurück; die Dateien bleiben, wie sie sind.

  Was nach der Nachricht kam, bleibt als Branch erhalten, zu dem du zurückwechseln kannst (‹ ›, wie nach Bearbeiten und Wiederholen). Die Code-Modi sind bei einer Nachricht ausgeschaltet, nach der sich keine Dateien geändert haben. Frühere Rückgängigmachungen sind mit **Rückgängig Wieder Aufheben** aufgelistet. Rechtsklick auf eine deiner Nachrichten → **Dateiänderungen Ab Hier Rückgängig Machen…** entspricht „Nur Code“.
- **Eine frühere Nachricht bearbeiten oder wiederholen** fragt, ob auch die Dateien zurückgesetzt werden sollen, damit die neue Antwort dort anfängt, wo die alte angefangen hat.
- Eine Datei, die du oder ein Befehl danach geändert hat, wird vor dem Überschreiben genannt. Auch der Zustand vor einer Rückgängigmachung wird aufgehoben („Vor einer früheren Rücknahme“), sodass sich eine Rückgängigmachung rückgängig machen lässt. Der Tab „Dateien“ folgt dem: Eine Rückgängigmachung nimmt die Dateien von seiner Liste, und das Aufheben dieser Rückgängigmachung bringt sie wieder darauf.
- CLI: `/rewind` oder `comedy rewind [chat]`.
- **Schnappschüsse des ganzen Arbeitsbereichs** (`lib/snapshots.js`, standardmäßig an; `"workspaceSnapshots": false` in `settings.json` schaltet sie aus; braucht Git im PATH). Die App und die CLI markieren Anfang und Ende jedes Durchgangs, und der Projektordner wird vor und nach jedem `run_command` als Schnappschuss gesichert. Was Befehle in einem Durchgang geändert haben, kommt dann zu den Dateikopien dieses Durchgangs, sodass **`/rewind` und Zurücksetzen auch rückgängig machen, was Befehle geändert haben**, nicht nur das, was die Dateiwerkzeuge taten. Die Schnappschüsse sind ein eigener Git-Speicher im Datenordner (`snapshots/`), nie im `.git` des Projekts, und sie funktionieren in Ordnern, die keine Git-Repositorys sind. Sie folgen `.gitignore` und derselben Überspringliste wie die Dateiwerkzeuge (Abhängigkeiten, Build-Ausgaben, Binärdateien), überspringen Dateien über 2 MB (256 KB bei Binärdateien) und behalten die letzten 80 Durchgänge eines Chats. Ein Ordner, der zu langsam für einen Schnappschuss ist (über 4 Sekunden für einen Befehl), behält nur die Durchgangsmarken.
  - `POST /api/snapshots/revert-hunk` stellt einen Hunk des Diffs einer Datei wieder her (`ws`, `file`, `hunkIndex` oder `hunkHeader`, optional `sessionId` und `turn`) und lässt den Rest der Änderung in Ruhe. Werden `hunkIndex` und `hunkHeader` beide angegeben, muss der Hunk an diesem Index noch diesen Header haben (die Datei kann sich seit der Anzeige geändert haben), sonst ändert sich nichts.
  - `GET /api/snapshots/net?sessionId=…&turn=…` liefert den Netto-Diff eines Durchgangs: was der ganze Durchgang im Ordner geändert hat, von Anfang bis Ende, egal wie viele Schritte und Befehle es waren. `&live=1` vergleicht den Anfang des Durchgangs mit dem Ordner, wie er jetzt ist (der Tab „Dateien“ nutzt das).

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## Apps kommen gebrauchsfertig: update.bat und ein Installationsprogramm

Jede KI in Comedy Harness (Cloud- und lokale Modelle, Agent-, Ziel- und Boost-Modus, Helfer-Agenten und die Terminal-CLI) schließt eine App, die sie baut, mit zwei Dingen im Ordner der App ab:

- **`update.bat`**, immer so benannt. Mit einem Doppelklick ist alles auf dem neuesten Stand: Es schließt die App, falls sie läuft, holt den neuesten Code mit `git pull` (nur in einem Git-Repository mit einem Remote-Branch), aktualisiert die Abhängigkeiten (npm, pip), baut die App neu, baut das Installationsprogramm neu, sagt, wo es liegt, und wartet auf eine Taste. `update.bat nopause` tut dasselbe ohne das Warten.
- **`installer\<App>-Setup-<version>.exe`**, bei jedem Lauf von `update.bat` mit IExpress neu gebaut, das Teil von Windows ist (nichts herunterzuladen). Es installiert für den aktuellen Benutzer nach `%LOCALAPPDATA%\Programs\<App>`, mit Verknüpfungen im Startmenü und auf dem Desktop und einem Eintrag unter Einstellungen > Apps zum Deinstallieren. Es ist nicht codesigniert, daher kann Windows beim ersten Mal „Der Computer wurde durch Windows geschützt“ sagen: Weitere Informationen > Trotzdem ausführen.

So funktioniert es:
- Eine Regel in `public/textrules.js` sagt jedem Modell, dass es das tun soll. Im Plan-Modus endet der Plan mit diesem Schritt; im Chat-Modus enthält die Antwort `update.bat` oder bietet den Agent-Modus an.
- Das Werkzeug `package_app` schreibt beide aus einer getesteten Vorlage (`lib/ship.js`). Es erkennt schlichte Web-, Node-, Electron-, Python-, .NET-, Go- und Rust-Apps. Die Fähigkeit `update-and-installer` (in `skills/`) hat die Einzelheiten für jede Art von App.
- `package_app` prüft, was es bekommt: Pfade, die vom Arbeitsordner aus geschrieben sind (`pomo/index.html` für die App in `pomo`), werden korrigiert, ein Pfad, der nicht existiert, wird mit dem Grund abgelehnt, und Kommentar- oder Platzhalterzeilen werden aus den Befehlen entfernt.
- Prüfungen durch das Harness, höchstens je einmal pro Nachricht:
  - Der Agent hat eine neue App gebaut, aber ohne `update.bat` oder das Installationsprogramm aufgehört: Er bekommt einen weiteren Durchgang, mit dem, was fehlt.
  - Er hat `package_app` aufgerufen, aber `update.bat` nie ausgeführt, also gibt es noch keine Setup-Datei: Er bekommt einen weiteren Durchgang, um es auszuführen. Ist `update.bat` fehlgeschlagen, einen weiteren Durchgang zum Beheben.
  - Er hat auf „bau mir eine App“ mit Code im Chat geantwortet oder gesagt, er habe Dateien erstellt, aber keine geschrieben (kleine lokale Modelle tun das): Er bekommt einen weiteren Durchgang mit dem echten Inhalt des Ordners.
  - Behebt der Zusatzdurchgang es nicht, sagt ein Hinweis am Ende der Antwort, was noch fehlt, sodass „Ich habe das Installationsprogramm gebaut“ nie stehen bleibt, wenn es keins gibt.
- Der Download-Wächter sieht in die Skripte hinein, die ein Befehl ausführt. Installiert `update.bat` Pakete oder zieht Code, fragt das Ausführen zuerst nach. `.bat`- und `.cmd`-Dateien werden immer mit Windows-Zeilenenden gespeichert, sonst liest `cmd` sie falsch.
- Nicht für kleine Änderungen an etwas, das keine App ist, einmalige Skripte, Bibliotheken oder wenn du „kein Installationsprogramm“ sagst. Unter macOS und Linux heißt das Skript `update.sh`, und es gibt keine Setup-`.exe`.

<a id="live-events-and-the-chat-index"></a>

## Live-Ereignisse und der Chat-Index

- **Live-Ereignisstrom.** `GET /api/events` ist ein Server-Sent-Events-Strom dessen, was Comedy Harness gerade tut, für alle Oberflächen gleichzeitig (`lib/runtime/event-bus.js`): `tool.start` / `tool.end`, `session.saved` / `session.deleted`, `files.changed`, `hook.ran`, `task.started` / `task.stopped`, `automation.started` / `automation.finished`, `snapshot.turn` und `workspace.merged`. Wie jeder `/api`-Aufruf braucht er den eigenen Header der App, lies ihn also mit `fetch`. `?since=<seq>` (oder `Last-Event-ID`) spielt das Verpasste aus den letzten 500 Ereignissen noch einmal ab, und ein `bus.gap`-Ereignis sagt, wenn das zu alt ist. `?types=tool.start,tool.end` und `?sessionId=<chat>` grenzen ihn ein. Ein Client, der zu langsam nachkommt, wird abgehängt, statt den Server aufzuhalten. `GET /api/events/stats` zeigt die Zähler, den Ordnerbeobachter, den Chat-Index und ob Schnappschüsse an sind.
- **Chat-Suche.** Das Finden eines früheren Chats (`search_chats`, „was haben wir letztes Mal gemacht?“) nutzt einen SQLite-Volltextindex, `chat-index.sqlite` im Datenordner (`lib/chatindex.js`, das eingebaute `node:sqlite` von Node). Die Chatdateien bleiben die einzige Quelle der Wahrheit: Der Index wird aus ihnen neu aufgebaut und ein paar Sekunden nach dem Speichern eines Chats aktualisiert. Wo `node:sqlite` nicht verfügbar ist, fällt die Suche auf den älteren JSON-Index (`chat-index.json`) zurück.

---

← [Funktionen](features.md) · [Alle Seiten](README.md) · [Modelle und Anbieter](models.md) →
