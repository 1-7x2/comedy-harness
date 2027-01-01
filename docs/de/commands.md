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

**Inhalt:** [Chats](#chats) · [Modi und Modelle](#modes) · [Code](#code) · [Git und GitHub](#git) · [Dateien, Bilder und Dokumente](#files) · [Notizen und Gedächtnis](#notes) · [Läuft von Selbst](#auto) · [App und Terminal](#app) · [Zahlen und Spaß](#fun) · [Gespeicherte Prompts](#saved-prompts)

<a id="chats"></a>

## Chats

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Neuen Chat beginnen |  | ✓ | ✓ | ✓ |
| `/compact` | Ältere Nachrichten zusammenfassen, um Kontext freizugeben. Ergänze, was bleiben soll: /compact &lt;Fokus&gt; | was bleiben soll | ✓ | ✓ | ✓ |
| `/handoff` | Einen neuen Chat aus einer kurzen Zusammenfassung dieses Chats starten: /handoff &lt;nächstes Ziel&gt; | das nächste Ziel | ✓ | ✓ | ✓ |
| `/tree` | Die Branches dieses Chats: zu einem wechseln oder eine Zusammenfassung mitnehmen | Terminal: eine Nummer oder summarize und eine Nummer | ✓ | ✓ |  |
| `/rewind` | Die Dateiänderungen der KI bis zu einer Nachricht zurücknehmen | Terminal: eine Nummer aus der Liste | ✓ | ✓ | ✓ |
| `/retry` | Die letzte Nachricht noch einmal beantworten. Die alte Antwort bleibt als Zweig |  | ✓ | ✓ | ✓ |
| `/edit` | Deine letzte Nachricht ändern und noch einmal senden | der neue Text | ✓ | ✓ |  |
| `/btw` | Eine Nebenfrage zu diesem Chat (wird nicht übernommen) | deine Frage (erforderlich) | ✓ | ✓ | ✓ |
| `/steer` | Während die KI arbeitet: Sie liest das bei ihrem nächsten Schritt, ohne Stopp (Strg+Enter) | was anders werden soll (erforderlich) | ✓ | ✓ |  |
| `/inject` | Kontext für den nächsten Schritt der KI oder deine nächste Nachricht, ohne eigenen Durchgang | der Kontext (erforderlich) | ✓ | ✓ |  |
| `/recap` | Eine kurze Zusammenfassung dieses Chats: was erledigt ist und was noch fehlt |  | ✓ | ✓ | ✓ |
| `/context` | Was das Kontextfenster füllt, Teil für Teil |  | ✓ | ✓ | ✓ |
| `/cost` | In diesem Chat genutzte Tokens (und die Kosten, wenn der Anbieter sie meldet) |  | ✓ | ✓ | ✓ |
| `/status` | Modell, Modus, Ordner, Branch, PR-Beobachtung und Schleifen |  | ✓ | ✓ | ✓ |
| `/insights` | Ein Bericht über deine Chats: Aktivität, Werkzeuge, Modelle, Projekte | Tage, zum Beispiel 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Diesen Chat umbenennen: /rename Neuer Name | der neue Name | ✓ | ✓ | ✓ |
| `/tag` | Diesen Chat markieren: /tag work (/tag -work nimmt es weg) | ein Tag | ✓ | ✓ |  |
| `/archive` | Diesen Chat aus den Listen ausblenden, ohne ihn zu löschen |  | ✓ | ✓ |  |
| `/unarchive` | Einen archivierten Chat zurück in die Listen holen |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | Diesen Chat anheften oder lösen |  |  | ✓ |  |
| `/search` | Chats nach Wörtern oder #Tag durchsuchen: /search &lt;query&gt; | Wörter oder #Tag (erforderlich) |  | ✓ |  |
| `/delete` | Einen Chat in Zuletzt Gelöscht verschieben: /delete [id] |  |  | ✓ |  |
| `/fork` | Diesen Chat in einen neuen abzweigen |  | ✓ | ✓ |  |
| `/copy` | Die letzte Antwort kopieren |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Diesen Chat als Datei speichern: /export json (alles davon), /export md oder /export html | json, md oder html · Terminal: json, md oder html und ein Dateiname | ✓ | ✓ | ✓ |
| `/md` | Diesen Chat als Markdown herunterladen | Terminal: ein Dateiname | ✓ | ✓ |  |
| `/import` | Einen als Datei gespeicherten Chat zurückholen: JSON, HTML, Markdown, eine Denkspur oder eine Schachpartie | Terminal: die Datei | ✓ | ✓ | ✓ |
| `/trace` | Wie die letzte Antwort zustande kam, Schritt für Schritt | Terminal: save und ein Dateiname | ✓ | ✓ |  |
| `/sessions` | Die Chats in diesem Ordner auflisten | all, für alle Chats |  | ✓ |  |
| `/resume` | Mit einem anderen Chat weitermachen: /resume &lt;id&gt; | die id des Chats (erforderlich) |  | ✓ |  |
| `/help` | Befehle anzeigen |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modi und Modelle

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Modus wechseln, auch deine eigenen: /mode &lt;Name&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | In den Plan-Modus wechseln | was geplant werden soll | ✓ | ✓ | ✓ |
| `/agent` | In den Agent-Modus wechseln | was zu tun ist | ✓ | ✓ | ✓ |
| `/chat` | In den Chat-Modus wechseln (keine Dateiänderungen oder Befehle) | deine Nachricht | ✓ | ✓ | ✓ |
| `/goal` | In den Ziel-Modus wechseln: arbeitet Schritt für Schritt, bis das Ziel erreicht ist | das Ziel | ✓ | ✓ | ✓ |
| `/boost` | In den Boost-Modus wechseln: plant zuerst, denkt länger nach und prüft die eigene Arbeit | was zu tun ist | ✓ | ✓ | ✓ |
| `/grill-me` | Fragen zu deinem Vorhaben beantworten, bis alle Entscheidungen getroffen sind | das Thema | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Denken: /think off\|on\|low\|medium\|high | off, on, low, medium oder high | ✓ | ✓ | ✓ |
| `/fast` | Schnellmodus: das schnelle Modell aus den Einstellungen oder Denken aus (nochmal: zurück) |  | ✓ | ✓ | ✓ |
| `/model` | Das Modell für diesen Chat wählen: /model &lt;name&gt; | der Name eines Modells | ✓ | ✓ | ✓ |
| `/models` | Lokale Ollama-Modelle verwalten |  | ✓ | ✓ |  |
| `/keys` | Gespeicherte API-Schlüssel verwalten: /keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | Was die KI ohne Nachfrage tun darf: /perm ask, reads, workspace, sandbox, auto, dontask oder turbo | ask, reads, workspace, sandbox, auto, dontask oder turbo | ✓ | ✓ | ✓ |
| `/style` | Wie Antworten geschrieben werden: /style concise, explanatory, learning oder default | concise, explanatory, learning oder default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Code

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Die Änderungen auf Bugs prüfen | was angesehen werden soll | ✓ | ✓ | ✓ |
| `/security-review` | Die Änderungen auf Sicherheitsprobleme prüfen | was angesehen werden soll | ✓ | ✓ | ✓ |
| `/simplify` | Kürzlich geänderten Code auf Klarheit prüfen | was angesehen werden soll | ✓ | ✓ | ✓ |
| `/verify` | Das Projekt durchgängig prüfen | was geprüft werden soll | ✓ | ✓ | ✓ |
| `/e2e` | End-to-End-Tests: /e2e führt sie aus, /e2e was getestet werden soll schreibt einen | was getestet werden soll | ✓ | ✓ | ✓ |
| `/init` | Die Projektanweisungsdatei erstellen oder aktualisieren |  | ✓ | ✓ | ✓ |
| `/deep-research` | Eine Frage gründlich recherchieren: /deep-research Thema | die Frage | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: eine App, Datei oder Seite untersuchen (ohne Text: der REA-Tab) | eine App, Datei oder Seite | ✓ | ✓ |  |
| `/ide` | Dieses Projekt im Editor oder Dateimanager öffnen |  | ✓ | ✓ |  |
| `/doctor` | Werkzeuge, Git, GitHub und Umgebungen prüfen |  | ✓ | ✓ |  |
| `/env`, `/environments` | Umgebungen: Ordner, Worktrees und entfernte Rechner | Terminal: discover | ✓ | ✓ |  |
| `/skill-doctor` | Alle Fähigkeiten prüfen: was falsch ist oder gut zu wissen |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | Wie schnell ist es? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://… | ein Befehl, eine Adresse oder model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git und GitHub

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Die geänderten Dateien anzeigen (Tab „Dateien“) |  | ✓ | ✓ | ✓ |
| `/branch` | Git-Branches: /branch öffnet sie, /branch Name wechselt | ein Branch | ✓ | ✓ |  |
| `/pr` | GitHub-Pull-Requests: /pr, /pr 12, /pr issues\|actions\|repos | eine Nummer oder issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Den PR dieses Branches beobachten und fehlgeschlagene Prüfungen selbst beheben: /autofix-pr [Nummer] | die Nummer des Pull Requests | ✓ | ✓ | ✓ |

<a id="files"></a>

## Dateien, Bilder und Dokumente

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Arbeitsordner wechseln | ein Ordner | ✓ | ✓ |  |
| `/add-dir` | Diesen Chat auch in einem anderen Ordner arbeiten lassen: /add-dir [Pfad] | ein Ordner | ✓ | ✓ |  |
| `/attach` | Eine Datei an deine nächste Nachricht hängen: /attach &lt;file&gt; (/attach clear nimmt sie weg) | eine Datei |  | ✓ |  |
| `/browser` | Den Tab „Browser“ öffnen oder zu einer Adresse gehen | eine Adresse oder Suchwörter | ✓ | ✓ |  |
| `/fetch` | Eine Webseite lesen: /fetch &lt;address&gt; | eine Adresse (erforderlich) |  | ✓ |  |
| `/click` | Einen Link der zuletzt gelesenen Seite öffnen: /click &lt;number or text&gt; | eine Nummer oder Text (erforderlich) |  | ✓ |  |
| `/terminal` | Ein Terminal im Arbeitsordner öffnen (Tab „Terminals“) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Den Text in den angehängten Bildern lesen | Terminal: eine Bilddatei | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Farbpalette der angehängten Bilder | Terminal: eine Bilddatei | ✓ | ✓ | ✓ |
| `/ratio` | Bild- und Videoformat für diesen Chat: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… oder default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | PowerPoint erstellen: /ppt Thema | das Thema | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Word-Dokument erstellen: /doc Thema | das Thema | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Excel-Tabelle erstellen: /sheet was sie erfasst | was sie erfasst | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notizen und Gedächtnis

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Obsidian-Notiz: /note Thema, /note add "Text" to Notiz, /note link A and B, /note search Wort | das Thema | ✓ | ✓ | ✓ |
| `/vault` | Deinen Obsidian-Vault wählen (Einstellungen → Obsidian) |  | ✓ | ✓ |  |
| `/about-me` | Wie die KI dir schreibt und wie sie dich nennt | Terminal: tone, nickname, pronouns, instructions… und was es werden soll | ✓ | ✓ |  |
| `/memory` | Was von einem Chat zum nächsten bleibt: /memory [summary\|chats\|project\|history] oder /memory add &lt;text&gt; | add und was gemerkt werden soll | ✓ | ✓ |  |
| `/learn` | Erkenntnisse oder eine Fähigkeit aus diesem Chat speichern | was angesehen werden soll | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Läuft von Selbst

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Eine Aufgabe an einen Hintergrund-Agenten geben: Er arbeitet allein (siehe Tab Agenten) | die Aufgabe (erforderlich) | ✓ | ✓ |  |
| `/tasks` | Was in diesem Chat läuft und lief, mit der Ausgabe (Tab „Terminals“) | Terminal: eine ID, stop &lt;ID&gt; oder clear | ✓ | ✓ | ✓ |
| `/loop` | Einen Prompt wiederholen: /loop 5m Prompt, /loop list, /loop stop [id\|all] | 5m und was zu tun ist | ✓ | ✓ |  |
| `/schedule` | Eine wiederkehrende Automatisierung planen |  | ✓ | ✓ |  |
| `/workflow` | Einen gespeicherten Workflow ausführen: /workflow name (ohne Namen: Liste) | der Name eines Workflows | ✓ | ✓ | ✓ |

<a id="app"></a>

## App und Terminal

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Projekte hinzufügen oder verwalten |  | ✓ | ✓ |  |
| `/tools` | Alle Werkzeuge der KI in diesem Chat, und welche sie hier nicht nutzen kann | ein Suchwort | ✓ | ✓ |  |
| `/skills` | Alle Fähigkeiten und Befehle, die du nutzen kannst |  | ✓ | ✓ |  |
| `/customizations` | Anpassungen Öffnen (Fähigkeiten, Regeln, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Fähigkeiten und Anpassungen neu laden |  | ✓ | ✓ | ✓ |
| `/focus` | Fokusmodus an oder aus (Alt+Umschalt+F) |  | ✓ |  |  |
| `/cli` | Terminal-CLI in einem neuen Fenster öffnen (dieselben Chats) |  | ✓ |  |  |
| `/settings` | Einstellungen öffnen oder eine suchen: /settings websuche | was du suchst · Terminal: ein Name und sein neuer Wert | ✓ | ✓ |  |
| `/offline` | Was ohne Internet nicht geht |  | ✓ | ✓ |  |
| `/update` | Plugins aktualisieren und MCP-Server neu starten |  | ✓ | ✓ |  |
| `/login` | Mit deiner eigenen OAuth-App bei einem Anbieter anmelden: /login &lt;provider&gt; | ein Anbieter |  | ✓ |  |
| `/logout` | Bei einem Anbieter abmelden: /logout &lt;provider&gt; | ein Anbieter |  | ✓ |  |
| `/statusline` | Die erste Zeile eines Befehls über der Eingabe zeigen: /statusline &lt;command&gt; (oder off) | ein Befehl oder off |  | ✓ |  |
| `/vim` | Vim-Tasten in der Eingabezeile, an oder aus |  |  | ✓ |  |
| `/exit`, `/quit` | Den Terminal-Chat verlassen |  |  | ✓ |  |

<a id="fun"></a>

## Zahlen und Spaß

| Befehl | Was er tut | Was folgen kann | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Exakter Rechner: /calc 15% von 240 | eine Rechnung, zum Beispiel 15% of 240 (erforderlich) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Würfeln: /roll d20, /roll 2d6+3 (ohne Typ = fragt, welcher Würfel) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Eine Münze werfen: /flip, /flip 5 | wie viele | ✓ | ✓ | ✓ |
| `/chess` | Schach gegen das Modell dieses Chats: /chess, /chess black 5, /chess 3+2, /chess no timer | black, eine Stufe, eine Uhr | ✓ | ✓ |  |
| `/block-cascade` | Block Cascade (fallende Blöcke) spielen, auch während eine Antwort geschrieben wird |  | ✓ | ✓ |  |
| `/joke` | Einen Witz erzählen (kostet keine Tokens, außer im Extra-Antwort-Modus) |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | Witzeln: Der Witz- und Wortspiel-Helfer liest diese Nachricht (/j oder /hj irgendwo darin) | dein Witz (erforderlich) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Gespeicherte Prompts

Deine eigenen gespeicherten Prompts (unter **Anpassungen → Fähigkeiten** angelegt) laufen in der App und im Terminal-Chat ebenfalls als `/name`. Alles, was du hinter dem Namen tippst, wird ans Ende des Prompts angehängt oder dort eingesetzt, wo `$ARGUMENTS` darin steht.

---

← [Terminal-CLI und Befehle](cli.md) · [Alle Seiten](README.md) · [Hooks, Erweiterungen und Speicher](extend.md) →
