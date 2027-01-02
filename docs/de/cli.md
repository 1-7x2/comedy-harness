<p align="center">
  <a href="../zh-CN/cli.md">中文（简体）</a> |
  <a href="../en/cli.md">English</a> |
  <a href="../fr/cli.md">Français</a> |
  <a href="../de/cli.md">Deutsch</a> |
  <a href="../id/cli.md">Bahasa Indonesia</a> |
  <a href="../ja/cli.md">日本語</a> |
  <a href="../ko/cli.md">한국어</a> |
  <a href="../pt/cli.md">Português</a> |
  <a href="../ru/cli.md">Русский</a> |
  <a href="../es/cli.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Terminal-CLI und Befehle

Die Terminal-CLI, jeder Slash-Befehl in der App und im Terminal-Chat sowie `!command`, Tags, Branches, Übergabe und Export.

**Inhalt:** [Terminal-CLI](#terminal-cli) · [Slash-Befehle](#slash-commands) · [`!command`, Tags, Branches, Übergabe und Export](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## Terminal-CLI

`comedy` ist derselbe Agent in einem Terminal und jetzt der App deutlich ähnlicher:

- **Streamt** die Antwort, während sie geschrieben wird (zuerst „Thinking… 1.2k tokens“). **Esc oder Strg+C stoppt** die Antwort und einen laufenden Befehl; läuft nichts, beendet zweimal Strg+C das Programm.
- **Ein Nachrichtenfeld wie in der App** (`lib/cli/messagebox.js`), unten auf einem aufgeräumten Bildschirm. **Enter** sendet, **Umschalt+Enter** (oder Strg+J, oder `\` und Enter) macht eine neue Zeile, und die Pfeiltasten gehen durch deinen Text und deine früheren Nachrichten. `/` und `@` öffnen ihre Menüs, und **Tab** übernimmt den grauen Vorschlag. Ein langer eingefügter Text wird zu einer kurzen Marke. **Strg+G** öffnet den Text in deinem Editor, **Umschalt+Tab** wechselt den Modus, **Alt+P** die Berechtigungen.
- **Schreib weiter, während die KI arbeitet:** Deine Nachricht wird nach ihrem aktuellen Schritt gelesen, und die Antwort geht über dem Feld weiter.
- **Chats werden mit denen der App gespeichert** (`sessions/`), sodass sie in der Seitenleiste der App erscheinen und beide weitermachen können: `comedy -c` setzt den neuesten Chat im Ordner fort, `comedy --resume [id]` wählt einen aus, `comedy sessions` listet sie auf, `/resume <id>` wechselt.
- Dieselben **Regeln, Erinnerungen, eigenen Anweisungen, Berechtigungsregeln, Hooks, Sandbox und Checkpoints** wie in der App und die Werkzeuge der App: `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (Helfer laufen nacheinander), Würfel, Münze, der Rechner, Office-Dateien und Obsidian-Notizen.
- `comedy "why do the tests fail?"` fragt und bleibt im Chat; `-p "<prompt>"` (oder `run`) antwortet und beendet sich; `echo "…" | comedy run -` liest den Prompt aus einer Pipe; `--output-format json` (ein Ergebnisobjekt) oder `stream-json` (ein Ereignis pro Zeile) für Skripte; `--max-turns`, `--effort`, `--yes` (wie Turbo; Downloads fragen weiterhin), `--perm sandbox`, `--no-save`. Unbekannte Optionen sind ein Fehler, statt ignoriert zu werden.
- Deine gespeicherten Slash-Prompts funktionieren in der REPL (`/review the parser`), ebenso `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context`, `/btw <question>`.
- Neu in der REPL: `/doctor`, `/env`, `/pr`, `/branch`, `/copy` und die Anleitungsbefehle `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. Aus der Shell: `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. Die Werkzeuge für GitHub, Umgebungen, Vorschau und Desktop funktionieren auch in `run` und der REPL.
- Weitere Befehle aus der Shell: `comedy trust [list|status|session|restrict|revoke] [path]` (welche Ordner ihre eigene Einrichtung laden dürfen), `comedy ci-init` (ein GitHub-Workflow für `/comedy` bei Issues und Pull Requests), `comedy sessions --archived`.
- Deine eigenen Helfer-Agenten und `isolation: "worktree"` funktionieren auch im `delegate_task` der CLI. `--title "<name>"` benennt einen neuen Chat.
- Anthropic und die Responses-API funktionieren jetzt in der CLI (Werkzeugergebnisse einer Antwort gingen früher als einzelne Nachrichten zurück, was Anthropic ablehnt).
- **Auch das, was das Fenster der App kann**: `comedy settings` zeigt, was das Einstellungsfenster einstellt, und ändert es (`comedy settings style concise`, oder `/settings` in einem Chat). `comedy export-all` und `comedy import-all <file>` (mit `--vault` auch die Notizen deines Obsidian-Vaults) nehmen alles auf einen anderen PC mit, `comedy storage [clean]` und `comedy crash-log` tun, was die Knöpfe tun. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>` und `comedy mcp add <name> <address>` ändern, was die Seitenleiste und **Anpassungen** ändern. `/browser` liest eine Seite oder sucht im Web, und `/chess` spielt gegen dein Modell: Eine im Terminal begonnene Partie kann in der App weitergehen, und umgekehrt.
- **Block Cascade, während du wartest**: Drück Strg+T, während eine Antwort geschrieben wird, oder tipp `/block-cascade`. Das Spiel hält an, wenn die Antwort fertig ist oder die KI etwas fragt, und von der Antwort geht nichts verloren. Das Fenster braucht 42 Spalten und 23 Zeilen.
- `comedy upgrade` aktualisiert Comedy Harness selbst (nur wenn `main` auf GitHub neuer und komplett grün ist; der Quellordner muss auf `main` stehen und nichts Uncommittetes haben). `comedy acp` führt es als ACP-Agent für eine IDE aus; `comedy setup-ide [--dry-run|--uninstall|--doctor]` verbindet die IDEs auf deinem PC. `/offline` listet auf, was ohne Internet nicht funktioniert; das Banner sagt „offline“, wenn es keins gibt.
- **Denkverlauf**: `/trace` zeigt, was die KI im letzten Zug gedacht, getan und gesehen hat; `/trace save [file]` und `comedy run "…" --trace run.jsonl` schreiben ihn als JSON Lines.

<a id="slash-commands"></a>

## Slash-Befehle

Die vollständige Tabelle aller Befehle mit ihren weiteren Namen und wo sie funktionieren (App, Terminal oder IDE) findest du unter [Slash-Befehle](commands.md).

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …` und `!command` (siehe [`!command`, Tags, Branches, Übergabe und Export](#command-tags-branches-handoff-and-export))

Außerdem in der App:

- **Umgebungen und Einrichtung**: `/env` (Umgebungen), `/doctor` (Einrichtungsprüfung), `/add-dir [path]` (ein weiterer Ordner, in dem dieser Chat arbeiten darf; ohne Pfad wählst du einen aus).
- **Git und GitHub**: `/pr` (das GitHub-Fenster; `/pr 12` öffnet Pull Request Nr. 12, `/pr issues|actions|repos` einen anderen Tab), `/autofix-pr [number]` (den Pull Request dieses Branches oder Nr. number beobachten, mit eingeschaltetem „CI Automatisch Beheben“), `/branch` (die Git-Box im Tab „Dateien“; `/branch <name>` wechselt), `/diff` (der Tab „Dateien“).
- **Der Chat**: `/fork` (diesen Chat in einen neuen), `/focus` (Fokusmodus an oder aus), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (Sitzungsschleifen), `/copy` (die letzte Antwort in die Zwischenablage), `/status` (Modell, Modus und Berechtigung, Ordner und Umgebung, Branch, PR-Beobachtung, Schleifen), `/rename …` (wie `/title`), `/clear` (ein neuer Chat, wie `/new`), `/reload-skills` (Fähigkeiten und Anpassungen neu einlesen).
- **Anleitungen**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` laden diese Anleitung und starten die Aufgabe. Nennst du eine Anleitung in deiner Nachricht (oder `@skill:code-review`), wird sie weiterhin von selbst geladen.

Im Chat der Terminal-CLI (REPL) außerdem: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (die letzte Antwort in die Zwischenablage) `/clear` und ein Befehl pro neuer Anleitung: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. Mehr im Terminal-Chat: `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode` (siehe [`!command`, Tags, Branches, Übergabe und Export](#command-tags-branches-handoff-and-export)).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, Tags, Branches, Übergabe und Export

In der App und im Terminal-Chat (der REPL); die Routen des Servers sind genannt. Nichts davon ändert, wie ein Chat gespeichert wird: Es sind weiterhin dieselben Dateien in `sessions/`.

- **`!command`** führt selbst einen Shell-Befehl aus, ohne Modellaufruf: `!git status`. Er läuft durch dieselben Wächter wie das `run_command` der KI (Berechtigungsvoreinstellung, Sperrliste, der Download-Wächter fragt zuerst), gibt die Ausgabe und den Exit-Code aus und fügt dem Chat eine kurze Notiz `[Shell] $ …` hinzu (Ausgabe bei 4.000 Zeichen gekürzt), damit die nächste Antwort der KI weiß, was du gesehen hast. Tippe in der App `!git status` ins Nachrichtenfeld: Die Ausgabe erscheint als **Shell**-Karte im Chat (Exit-Code, Zeit), und ein Befehl, bei dem deine Berechtigung nachfragt, bekommt zuerst die übliche Freigabe (`POST /api/shell-escape`: `sessionId`, `ws`, `command`).
- **`/tag <name>`** versieht den Chat mit einer Bezeichnung (`/tag -<name>` entfernt eine). **`/archive`** blendet ihn aus den Chatlisten aus, ohne ihn zu löschen, **`/unarchive`** holt ihn zurück, und `comedy sessions --archived` listet die ausgeblendeten auf. `POST /api/sessions/tag`, `POST /api/sessions/archive` und `POST /api/sessions/bulk` (`ids`, `action`: `archive`, `unarchive`, `delete`, `export` oder `tag`) tun dasselbe für die App; `GET /api/sessions?archived=1|0` filtert die Liste. In der App: Rechtsklick auf einen Chat → **Archivieren** oder **Tags…** (Tags erscheinen in der Liste als `#tag`), **Archivierte Anzeigen** unter der Chatliste und **Mehrere Chats Auswählen…** (nach Titel oder `#tag` filtern), um mehrere auf einmal zu archivieren, zu taggen, zu exportieren oder zu löschen. `comedy sessions --all` (oder `/sessions all`) listet alle Chats, nicht nur die neuesten 25.
- **Branches.** `/edit <prompt>` ersetzt deine letzte Nachricht und `/retry` fragt die letzte Antwort erneut an; die frühere Version bleibt als Branch erhalten, statt weggeworfen zu werden. `/tree` listet die Branches auf, `/tree <n>` wechselt zu einem, und `/tree summarize <n>` lässt das Modell einen Branch zusammenfassen und trägt die Zusammenfassung in den ein, auf dem du bist (`public/sessiontree.js`). In der App öffnet `/tree` die Branches mit **Zum Branch Wechseln** und **In Diesen Branch Zusammenfassen**, und Bearbeiten und Wiederholen halten frühere Versionen als Branches vor (‹ › an der Nachricht). Ein Chat mit im Terminal erstellten Branches öffnet sich auf seinem aktuellen Branch und behält die anderen.
- **`/handoff <next goal>`** startet aus diesem Chat einen neuen: Ein fokussierter Entwurf (was verlangt wurde, wichtige Entscheidungen, berührte Dateien, ausgeführte Befehle, fehlgeschlagene Schritte, wo es aufgehört hat, dazu eine kurze Modellzusammenfassung, wenn ein Modell an ist) wird angezeigt, und mit deinem Ja wird er zur ersten Nachricht eines neuen, mit dem alten verknüpften Chats (`handoffFrom`). In der App öffnet sich der Entwurf in einem Fenster zum Bearbeiten, mit einer Modellzusammenfassung (standardmäßig an; entferne den Haken, um den Modellaufruf zu überspringen), und **Neuen Chat Starten** sendet ihn.
- **`/compact <focus>`** faltet den Chat und sagt, was zu behalten ist: `/compact keep the API decisions`. App und CLI.
- **Export.** `GET /api/export?format=json|html|md` (mit `&ids=<chat>,<chat>` für einzelne Chats und `&sanitize=1`, um vorher Geheimnisse und persönliche Pfade zu schwärzen) liefert das importierbare JSON, eine Offline-HTML-Seite oder Markdown. Im Terminal speichert `/export-html [file] [--sanitize]` den aktuellen Chat als diese HTML-Seite (`lib/exporthtml.js`). In der App hat **⇅ Importieren / Exportieren → Exportieren** ein **Format** (JSON, HTML oder Markdown) und **Geheimnisse & persönliche Pfade schwärzen** (standardmäßig angehakt), und `/export html redact` (oder `md`, `json`) erledigt es für den geöffneten Chat. **Importieren** liest alle diese Dateien wieder ein: **⇅ Importieren / Exportieren → Importieren**, `/import <file>` im Terminal oder `comedy sessions import <file>` (`lib/chatimport.js`). Auch ein Denkverlauf (`.jsonl`) und eine Schachpartie (`.pgn`) gehen. Nur das JSON enthält alles aus einem Chat; aus den anderen Dateien kommt zurück, was sie zeigen.

---

← [Berechtigungen und Sicherheit](permissions.md) · [Alle Seiten](README.md) · [Slash-Befehle](commands.md) →
