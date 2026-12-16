<p align="center">
  <a href="../zh-CN/commands.md">中文（简体）</a> |
  <a href="../en/commands.md">English</a> |
  <a href="../fr/commands.md">Français</a> |
  <a href="../de/commands.md">Deutsch</a> |
  <a href="../id/commands.md">Bahasa Indonesia</a> |
  <a href="../ja/commands.md">日本語</a> |
  <a href="../ko/commands.md">한국어</a> |
  <a href="../pt/commands.md">Português</a> |
  <a href="../ru/commands.md">Русский</a> |
  <a href="../es/commands.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Slash-Befehle

Jeder `/`-Befehl in Comedy Harness aus einer gemeinsamen Liste: seine weiteren Namen, was dahinter stehen kann und wo er funktioniert (in der App, in der Terminal-CLI oder in einer IDE über ACP). Tippe `/` ins Nachrichtenfeld oder drücke Tab im Terminal-Chat, um einen Befehl zu suchen und auszuwählen, oder führe `/help` im Chat aus. Siehe [Terminal-CLI und Befehle](cli.md) für `!command`, Shell-Optionen und Chat-Werkzeuge.

**Auf dieser Seite:** [Chats](#chats) · [Modes and models](#modes) · [Code](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [Gespeicherte Prompts](#saved-prompts)

<a id="chats"></a>

## Chats

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Neue Unterhaltung beginnen |  | ✓ | ✓ | ✓ |
| `/compact` | Ältere Nachrichten zusammenfassen, um Kontext freizugeben. Ergänze, was bleiben soll: /compact &lt;Fokus&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | Einen neuen Chat aus einer kurzen Zusammenfassung dieses Chats starten: /handoff &lt;nächstes Ziel&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | Die Branches dieses Chats: zu einem wechseln oder eine Zusammenfassung mitnehmen |  | ✓ | ✓ |  |
| `/rewind` | Die Dateiänderungen der KI bis zu einer Nachricht zurücknehmen |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | Eine Nebenfrage zu diesem Chat (wird nicht übernommen) | your question (erforderlich) | ✓ | ✓ | ✓ |
| `/steer` | Während die KI arbeitet: Sie liest das bei ihrem nächsten Schritt, ohne Stopp (Ctrl+Enter) | what to change (erforderlich) | ✓ | ✓ |  |
| `/inject` | Kontext für den nächsten Schritt der KI oder deine nächste Nachricht, ohne eigenen Durchgang | the context (erforderlich) | ✓ | ✓ |  |
| `/recap` | Eine kurze Zusammenfassung dieses Chats: was erledigt ist und was noch fehlt |  | ✓ | ✓ | ✓ |
| `/context` | Was das Kontextfenster füllt, Teil für Teil |  | ✓ | ✓ | ✓ |
| `/cost` | In diesem Chat genutzte Tokens (und die Kosten, wenn der Anbieter sie meldet) |  | ✓ | ✓ | ✓ |
| `/status` | Modell, Modus, Ordner, Branch, PR-Beobachtung und Schleifen |  | ✓ | ✓ | ✓ |
| `/insights` | Ein Bericht über deine Chats: Aktivität, Werkzeuge, Modelle, Projekte | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Diesen Chat umbenennen: /rename Neuer Name | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | Diesen Chat in einen neuen abzweigen |  | ✓ | ✓ |  |
| `/copy` | Die letzte Antwort kopieren |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | Diesen Chat als Markdown herunterladen |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (erforderlich) |  | ✓ |  |
| `/help` | Befehle anzeigen |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Modus wechseln, auch deine eigenen: /mode &lt;Name&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | In den Plan-Modus wechseln | what to plan | ✓ | ✓ | ✓ |
| `/agent` | In den Agent-Modus wechseln | what to do | ✓ | ✓ | ✓ |
| `/chat` | In den Chat-Modus wechseln (ohne Datei-/Befehlswerkzeuge) | your message | ✓ | ✓ | ✓ |
| `/goal` | Autonomer mehrstufiger Ziel-Modus (Prompt optional) | the goal | ✓ | ✓ | ✓ |
| `/boost` | Boost-Modus mit gründlichem, tiefem Nachdenken (Prompt optional) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | Interaktives Architektur-/Design-Interview, um Entscheidungen zu klären | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Denken: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | Schnellmodus: das schnelle Modell aus den Einstellungen oder Denken aus (nochmal: zurück) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | Lokale Ollama-Modelle verwalten |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Code

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Die Änderungen auf Bugs prüfen | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | Die Änderungen auf Sicherheitsprobleme prüfen | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | Kürzlich geänderten Code auf Klarheit prüfen | what to look at | ✓ | ✓ | ✓ |
| `/verify` | Das Projekt durchgängig prüfen | what to check | ✓ | ✓ | ✓ |
| `/e2e` | End-to-End-Tests: /e2e führt sie aus, /e2e was getestet werden soll schreibt einen | what to test | ✓ | ✓ | ✓ |
| `/init` | Die Projektanweisungsdatei erstellen oder aktualisieren |  | ✓ | ✓ | ✓ |
| `/deep-research` | Eine Frage gründlich recherchieren: /deep-research Thema | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: eine App, Datei oder Seite untersuchen (ohne Text: der REA-Tab) | an app, file or page | ✓ | ✓ |  |
| `/ide` | Aktuelles Projekt in IDE / Explorer öffnen |  | ✓ |  |  |
| `/doctor` | Einrichtungsprüfung: Werkzeuge, Git, GitHub und Umgebungen |  | ✓ | ✓ |  |
| `/env`, `/environments` | Umgebungen: Ordner, Worktrees und entfernte Rechner |  | ✓ | ✓ |  |
| `/skill-doctor` | Alle Skills prüfen: was falsch ist oder gut zu wissen |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Die geänderten Dateien anzeigen (Tab „Dateien“) |  | ✓ | ✓ | ✓ |
| `/branch` | Git-Branches: /branch öffnet sie, /branch Name wechselt | a branch | ✓ | ✓ |  |
| `/pr` | GitHub-Pull-Requests: /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Den PR dieses Branches beobachten und fehlgeschlagene Prüfungen selbst beheben: /autofix-pr [Nummer] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Arbeitsordner wechseln | a folder | ✓ | ✓ |  |
| `/add-dir` | Diesen Chat auch in einem anderen Ordner arbeiten lassen: /add-dir [Pfad] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | Interaktiven Browser öffnen oder eine URL aufrufen | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (erforderlich) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (erforderlich) |  | ✓ |  |
| `/terminal` | Ein Terminal im Arbeitsordner öffnen (Tab Terms) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Den Text in den angehängten Bildern lesen |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Farbpalette der angehängten Bilder |  | ✓ | ✓ | ✓ |
| `/ratio` | Bild- und Videoformat für diesen Chat: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | PowerPoint erstellen: /ppt Thema | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Word-Dokument erstellen: /doc Thema | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Excel-Tabelle erstellen: /sheet was sie erfasst | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian-Notiz: /note Thema, /note add "Text" to Notiz, /note link A and B, /note search Wort | the topic | ✓ | ✓ | ✓ |
| `/vault` | Deinen Obsidian-Vault wählen (Einstellungen → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | Wiederverwendbare Erkenntnisse oder eine SKILL.md aus dieser Sitzung speichern | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Eine Aufgabe an einen Hintergrund-Agenten geben: Er arbeitet allein (siehe Tab Agenten) | the task (erforderlich) | ✓ | ✓ |  |
| `/loop` | Einen Prompt wiederholen: /loop 5m Prompt, /loop list, /loop stop [id\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | Eine wiederkehrende Automatisierung planen |  | ✓ | ✓ |  |
| `/workflow` | Einen gespeicherten Workflow ausführen: /workflow name (ohne Namen: Liste) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Projekt-Arbeitsbereiche hinzufügen oder verwalten |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | Anpassungen öffnen (Fähigkeiten, Regeln, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Fähigkeiten und Anpassungen neu laden |  | ✓ | ✓ | ✓ |
| `/focus` | Fokusmodus an oder aus (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Terminal-CLI in einem neuen Fenster öffnen (dieselben Chats) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Exakter Rechner: /calc 15% von 240 | a sum, like 15% of 240 (erforderlich) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Würfeln: /roll d20, /roll 2d6+3 (ohne Typ = fragt, welcher Würfel) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Eine Münze werfen: /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | Schach gegen das Modell dieses Chats: /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | Einen Witz erzählen (kostet keine Tokens) |  | ✓ | ✓ |  |
| `/j`, `/hj` | Witzeln: Der Witz- und Wortspiel-Helfer liest diese Nachricht (/j oder /hj irgendwo darin) | your joke (erforderlich) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Gespeicherte Prompts

Deine eigenen gespeicherten Prompts (unter **Anpassungen → Fähigkeiten** angelegt) laufen in der App und im Terminal-Chat ebenfalls als `/name`. Alles, was du hinter dem Namen tippst, wird ans Ende des Prompts angehängt oder dort eingesetzt, wo `$ARGUMENTS` darin steht.

---

← [Terminal-CLI und Befehle](cli.md) · [Alle Seiten](README.md) · [Hooks, Erweiterungen und Speicher](extend.md) →
