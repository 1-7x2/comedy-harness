<p align="center">
  <a href="../zh-CN/features.md">中文（简体）</a> |
  <a href="../en/features.md">English</a> |
  <a href="../fr/features.md">Français</a> |
  <a href="../de/features.md">Deutsch</a> |
  <a href="../id/features.md">Bahasa Indonesia</a> |
  <a href="../ja/features.md">日本語</a> |
  <a href="../ko/features.md">한국어</a> |
  <a href="../pt/features.md">Português</a> |
  <a href="../ru/features.md">Русский</a> |
  <a href="../es/features.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Funktionen

Alles, was Comedy Harness kann, auf einen Blick, dazu wie Chats, Entwürfe, Dokumente und Obsidian-Notizen funktionieren. Die Details stehen auf den anderen Seiten.

**Inhalt:** [Was es kann](#what-it-does) · [Jeder Chat steht für sich](#every-conversation-is-its-own) · [Einen Chat abzweigen und der Fokusmodus](#fork-a-chat-and-focus-mode) · [Personalisierung](#personalization) · [Gedächtnis](#memory) · [Dokumente und Notebooks lesen](#reading-documents-and-notebooks) · [Obsidian-Notizen](#obsidian-notes) · [Tastenkürzel](#shortcuts)

<a id="what-it-does"></a>

## Was es kann

| Bereich | Funktionen |
|---|---|
| Projekte & Arbeitsbereich | Baum der **Projekte** mit den Chats darin, schnelles Hinzufügen und Filtern, **Kein Projekt** ganz unten im Ordnermenü (wirklich keins: kein Ordner, kein Pfad, ein durchgestrichenes Ordnersymbol; der Chat steht unter **Chats**, der Agent hat keine Projektdateien und keine Befehle und liest oder schreibt nur Dateien, die du mit vollem Pfad nennst, und fragt vorher), Regeln und Berechtigungen pro Projekt, vor und zurück durch die Chats, die offen waren, **Checkout-Modus** (**Lokaler Checkout**, **Git Worktree**, **Git Branch**), **IDE öffnen** mit einem Klick (Antigravity, VS Code, Datei-Explorer), **Chat Abzweigen** (`/fork`, die Schaltfläche **Abzweigen** an deinen Nachrichten, Rechtsklick auf eine Nachricht → **Chat Ab Hier Abzweigen** oder das Titelmenü: eine Kopie bis zu dieser Stelle, das Original bleibt, wie es war), **Fokusmodus** (`/focus`, die Schaltfläche in der oberen Leiste oder `Alt+Shift+F`), **Umgebungen** (**Lokal**, **Git Worktree**, **SSH**, **WSL**; Hosts aus `~/.ssh/config` und installierte WSL-Distributionen werden für dich gefunden; jede mit eigenen Variablen und einem Einrichtungsskript; geöffnet über die Schaltfläche **Umgebungen** der Seitenleiste, den Umgebungen-Chip der Eingabeleiste, die Menüs von Ordner, Checkout und Titel oder `/env`; siehe [Umgebungen](git.md#environments-local-git-worktree-ssh-and-wsl)) und **Zusätzliche Ordner** für einen Chat (**+ → Ordner Hinzufügen**, `/add-dir` oder `add_dir` im `manage_environment` der KI) |
| Git & GitHub | Git-Box im Dateibereich: **Branch-Umschalter** (wechseln, anlegen, löschen, den Standard-Branch hineinmergen), **Stashes**, eine **Merge-Konflikt-Leiste** (KI lösen lassen, Merge abbrechen), **Review-Notizen an Diff-Zeilen**, die als ein einziges Review an die KI gehen. **GitHub-Fenster mit 4 Tabs**: Pull Requests (Prüfungen, Reviews, Review-Threads, Mergen, Auto-Merge, Entwurf/bereit), Issues, Aktionen (Job-Protokolle, fehlgeschlagene Aufträge erneut ausführen), Repos (suchen, klonen). Nutzt standardmäßig die **GitHub CLI (`gh`)** sowohl für die GitHub-Werkzeuge als auch für `git push`/`pull` (mit einer eingebauten Schritt-für-Schritt-Anleitung, solange `gh` noch nicht eingerichtet ist; unter **Einstellungen → Modelle & Schlüssel** lässt sich optional auf ein Token aus den Einstellungen, `GITHUB_TOKEN` oder Gits eigene Zugangsdaten zurückfallen). Eine lebendige **PR-Pille** in der oberen Leiste (der Pull Request des Branches mit Statuspunkt und einer Markierung für Beobachtung bzw. automatisches Beheben; ein Klick öffnet diesen PR im GitHub-Fenster). **PR-Beobachtung** mit den Schaltern **CI Automatisch Beheben** (ein Prompt zum Beheben mit dem fehlgeschlagenen Protokoll landet von selbst im Chat) und **Automatisch Archivieren** (siehe [Git und GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)) |
| Berechtigungen am Chat | **Schild-🛡️-Popover direkt in der Eingabeleiste des Chats** (kein Graben in den Einstellungen nötig): Voreinstellungen wechseln (**Turbo**, **Arbeitsbereich**, **Auto-Lesen**, **Fragen**, **Sandbox**), den **Download-Wächter (fragt vor dem Herunterladen immer nach)** umschalten, Richtlinie für externe Dateien, Domain-Freigabelisten für Internet und Browser sowie Ausnahmen pro Projekt |
| Schalter und Kästchen | Jeder fragt nach, bevor er sich ändert, damit ein versehentlicher Klick nichts verstellt: in der App, im Setup und im Deinstallationsprogramm. Häkchen, die nur etwas aus einer Liste auswählen, fragen nicht |
| Anpassungen & REA | Einheitliches Fenster **Anpassungen** mit **Markdown-Fähigkeiten** (`SKILL.md` in `skills/`, `.agents/skills`, `.comedy/skills` und `~/.agents/skills`), **Slash-Prompt-Fähigkeiten**, **Arbeitsbereichs- und eigenen Regeln**, **MCP-Servern** (gestartet und verbunden: hier hinzugefügt, von einer KI mit deinem OK oder aus der `.mcp.json` eines Projekts, sobald du es erlaubst; siehe unten), eingebautem **REA** (Reverse Engineer Anything): alle seine Werkzeuge, für jede KI, und eingebautem **CodeGraph**: eine Karte des Projektcodes, die die KI in einem Schritt durchsucht und die auf deine Bitte hin indexiert wird (siehe unten) |
| Nebenbereich (6 Tabs) | **Aufgaben** (der Plan des Agenten mit Fortschrittsring und Schritt-Zeitleiste: Der Schritt, an dem er arbeitet, dreht sich, bis er fertig ist, ein ausgelassener bekommt ein Kreuz; dazu **Werkzeuge**, alles, was die KI in diesem Chat nutzen kann, und jede Anleitung, die die KI nutzen kann, und welche sie gerade nutzt; die KI lädt sie von selbst), **Artefakte** (Markdown / HTML-Sandbox-Vorschau / Mermaid), **Agenten** (was jeder Helfer gerade tut), **Terminals** (was in diesem Chat läuft und lief, jeweils mit Ausgabe, Dauer und einer Schaltfläche zum Stoppen, daneben deine eigenen Terminals; siehe [Hintergrundaufgaben](tools.md#background-tasks-what-runs-and-ran-in-a-chat)), **Dateien** (nachverfolgte Änderungen mit `+add/-del` und das aktuelle `git status`) und **Browser** (ein echter Browser mit Tabs, die du und die KI gemeinsam nutzt, in der Desktop-App live im Bereich: Adressleiste, Zurück/Vor/Neu laden, KI-Berechtigung pro Website, Leseansicht, eine Leiste für Entwicklungsserver und Ansichtsfenster unter der Adressleiste; siehe [Der Browser-Tab](tools.md#the-browser-tab-shared-with-the-ai)) |
| Agent-Werkzeuge & Browser | `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `move_file`, `copy_file`, `delete_file`, `rename_symbol`, `batch_tools`, `run_command` (ein Server oder eine App, die weiterläuft, wandert in den Hintergrund, sobald sie oben ist, samt Adresse, damit der Agent sie öffnen und prüfen kann), `manage_task`, `read_tasks`, `package_app` (`update.bat` und ein Setup-Installationsprogramm für eine App, die er gebaut hat, siehe unten), `create_artifact`, `edit_document`, `create_pdf`, `edit_image`, `edit_media`, `read_database`, `http_request`, `ask_secret`, `find_tool` und `find_guide` (laden bei Bedarf weitere Werkzeuge und Anleitungen; `use_skill` ist der ältere Name), `create_skill`, die `rea_*`-Werkzeuge von REA, `mcp_codegraph_explore` von CodeGraph, die `mcp_<server>_*`-Werkzeuge anderer MCP-Server und `manage_mcp` (MCP-Server hinzufügen und verbinden), `schedule_task`, `manage_automations`, `web_search`, `web_fetch`, **`web_interact`** (Tabs, eine Seitenübersicht mit Element-Referenzen, anklicken/tippen/auswählen/anhaken/drücken per Referenz, warten, Screenshots, Seitentext, Konsolen- und Netzwerkprotokolle, Dialoge: im Browser-Tab, den du siehst, und Screenshots gehen an Modelle, die Bilder sehen können), GitHubs `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos`, `manage_environment`, den Entwicklungsserver des Projekts mit `preview_server`, Sitzungsschleifen `cron_create` / `cron_list` / `cron_delete` sowie `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode` (siehe [Vorschau des Entwicklungsservers](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides)) |
| Antworten zum Benutzen | Jedes Modell kann echte Bedienelemente in seine Nachricht setzen: Ranglisten mit Bildern und Abzeichen, Tabs, Spalten, Karten, Karussells, sortierbare Tabellen, Diagramme, Schieberegler mit Live-Ergebnissen, Quizfragen, Auswahlen und Formulare, die zurückantworten. Bitte darum, etwas zu sehen („zeig mir einen Frosch mit Hut“), und es findet passende echte Bilder im Web, jedes mit der Seite, von der es stammt (siehe [Antworten mit Bedienelementen und Bildern aus dem Web](tools.md#replies-with-interface-and-web-pictures)) |
| Computersteuerung & Medien | **Computersteuerung** für jede KI: `computer` sieht deinen Bildschirm, klickt, tippt und wechselt Fenster unter einer Leiste mit **Pause**, **Übernehmen** und **Stoppen** (Esc), prüft Oberflächen mit pixelgenauem `zoom` und `measure` und fragt dich nach Passwörtern und CAPTCHAs. **Medienstudio**: `create_image` (SVG oder HTML zu PNG, einer echten `.svg` oder einer Windows-`.ico`), `create_sound` (48 Effekte, etwa 190 Instrumente, nach ihrer Physik modelliert, Schritte und Aufschläge auf 32 Materialien, echte Räume und Lautsprecher, Songs, gesprochene Sätze oder ein Klangmodul für eine App) und `create_video` (Canvas oder HTML zu MP4, WebM oder GIF mit Soundtrack; Filme aus 2D- und 3D-Einstellungen mit 75 Übergängen, 24 Effekten und einer Kamera, die wackelt, kreist und folgt), dazu `create_3d` (Three.js-Szenen als Bilder, Videos oder `.glb`/`.stl`/`.obj`-Modelle), im Chat angezeigt, abgespielt und gedreht. Siehe [Computersteuerung](tools.md#computer-use-the-ai-works-on-your-windows-desktop) und [Medienstudio](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code). |
| Modi | **Agent-Modus**, **Ziel-Modus** (`/goal`, autonome Prüfschleife), **Boost-Modus** (`/boost`, gründliche architektonische Sorgfalt), **Plan-Modus** (nur lesen + `submit_plan`) und **Chat-Modus** (nur reden + Web-Werkzeuge) |
| Erwähnungen | **`@`-Erwähnungen** für `@file`, `@folder/`, `@image`, `@artifact:<name>`, `@note:<name>`, `@skill:<name>`, `@rule:<name>`, `@terminal` und `@chat:<name>`. Jede Gruppe zeigt, wie viele es gibt, und **Mehr anzeigen** bringt den Rest |
| Formatierung | Antworten können **fett**, *kursiv*, ~~durchgestrichen~~, unterstrichen, markiert, <small>klein</small> oder farbig sein, mit H<sub>2</sub>O und x<sup>2</sup>, Tabellen, Aufgabenlisten, Kästen, Formeln, Diagrammen, Fußnoten, Spoilern und Definitionslisten. Gleich in der App, in einem exportierten Chat und, so gut es geht, im Terminal |
| Spiele und Rechner | **Schach** gegen das Modell des Chats (`/chess`), mit einer Partieanalyse, die jeden Zug von Brillant bis Grober Fehler bewertet, sagt warum und die Bewertung als anklickbare Kurve zeichnet. **Block Cascade**, ein Spiel mit fallenden Blöcken, während du wartest (**Block Cascade Spielen** neben Stoppen oder `/block-cascade`). Ein exakter **Rechner** (`/calc`), den jedes Modell nutzt: Eine Rechnung, die er lösen kann, geht nie ins Web. |
| Terminal-CLI | In der App eingebaut (Schaltfläche `>_` oder `/cli`), oder `comedy` in einem Terminal: interaktive REPL + nicht interaktive Befehle `run`, `projects`, `skills`, `fetch`, `rea <file or app folder>` (ein erster Blick mit REA), `mcp` (MCP-Server; `mcp connect <name>`), `codegraph [index|rebuild]` (der Code-Index des Ordners), `doctor` (Einrichtungsprüfung), `env [list|discover|test <name>]` (Umgebungen), `pr [list|status|<number>]` (Pull Requests) und `serve`, mit denselben Bestätigungsregeln des Download-Wächters |
| Internet-Ton | Versteht Tonmarken wie `/s` (Sarkasmus), `/j` (Scherz), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` und gängigen Slang (ngl, fr, lowkey, no cap, 💀). Marken erscheinen in deinen Nachrichten als Hinweise; Shell-Schalter wie `del /s /q` bleiben unberührt. `/j` und `/hj` schalten außerdem die Helfer für Witze und Wortspiele ein (siehe [Versteckte Plugins](plugins.md#hidden-plugins-wordplay-and-jokes)) |
| Von Ollama & aus der Cloud | Lokale Modelle, Schieberegler für die Kontextlänge (`num_ctx`), Denkaufwand, Bildanhänge, für jedes Modell vermessene Klanganhänge, Textauszug aus PDF / Word / PowerPoint / Excel / Text, Drag-and-drop und Einfügen, lokale Modellverwaltung sowie 36 Cloud-Anbieter |
| Teamarbeit & Automatisierungen | Teamarbeit ist im Agent-, Ziel- und Boost-Modus immer an: Helfer (`delegate_task`; gemeinsam verteilte Helfer arbeiten gleichzeitig), **deine eigenen Helfer-Agenten** (Markdown-Dateien mit eigenen Werkzeugen, Modell und Anweisungen), ein Helfer kann in **seiner eigenen Git-Kopie** auf einem Branch arbeiten, und ein Prüfer-Helfer liest und startet die geänderten Dateien, bevor der Agent fertig ist. Nichts einzuschalten. **Automatisierungen** (`Automations` + `schedule_task`): alle paar Minuten, täglich, einmal zu einem Datum und einer Uhrzeit oder nach einem Cron-Zeitplan, vom Server von Comedy Harness ausgeführt, sodass sie weiterlaufen, während die Seite geschlossen ist (siehe unten). **Sitzungsschleifen** (`/loop` oder `cron_create`): derselbe Prompt alle paar Minuten erneut in diesem Chat, solange die App offen ist. [Gedächtnis](#memory) von einem Chat zum nächsten und ein Konfidenz-Abzeichen |
| Obsidian-Notizen | Verbinde deinen Vault einmal (**Einstellungen → Obsidian** oder pro Projekt). Danach fragst du in normalen Worten oder mit `/note`: Notizen anlegen, ergänzen, korrigieren, umbenennen, verschieben, löschen, lesen, suchen und verknüpfen und Ordner auflisten, in echtem Obsidian-Markdown. Funktioniert auch mit kleinen lokalen Modellen (siehe unten) |
| Keine Anmeldung | **⇅ Importieren / Exportieren**: einzelne/alle Chats als `.json` (API-Schlüssel werden nie exportiert), Zusammenführen beim Import, Markdown-Export eines einzelnen Chats. Auch was als HTML oder Markdown exportiert wurde, ein Denkverlauf und eine Schachpartie lassen sich importieren. **Alles Exportieren** und **Alles Importieren** in der oberen Leiste nehmen alles auf einmal mit: Einstellungen, Gedächtnis, Chats, Dateien und, wenn du willst, Obsidian-Notizen und gesperrte API-Schlüssel |

<a id="every-conversation-is-its-own"></a>

## Jeder Chat steht für sich

- **Modell**: Ein Modell zu wählen ändert nur den Chat, in dem du bist. Andere Chats behalten ihres, und neue Chats starten mit dem Standard. Um den Standard zu ändern, öffne das Modellmenü und drücke unter *Neue Chats* auf **Dieses verwenden**.
- **Was du tippst**: Jeder Chat behält seinen eigenen ungesendeten Text und seine Anhänge. Wechselst du den Chat, zeigt das Feld den Entwurf dieses Chats oder nichts. Entwürfe überstehen ein Neuladen; Anhänge halten, bis die App geschlossen wird. Wenn du eine alte Nachricht bearbeitest, wird dein Entwurf beiseitegelegt und danach zurückgeholt.
- **Neue Chats** starten frisch: mit dem Standardmodell, dem Agent-Modus und der Berechtigung des Projekts. Nur der Projektordner kommt aus dem Chat, in dem du warst.
- **Die Schaltfläche +** öffnet ein Menü: **Dateien oder Fotos Hinzufügen** (die Dateiauswahl wie bisher) und **Ordner Hinzufügen**. Ein Ordner geht mit deiner Nachricht als Auflistung seines Inhalts mit, drei Ebenen tief, wobei generierte Ordner und große Dateien markiert statt aufgelistet werden. Die KI darf die Dateien eines von dir hinzugefügten Ordners lesen, ohne jedes Mal zu fragen (Schreiben dort fragt weiterhin). Ein Ordner lässt sich auch in den Chat ziehen oder einfügen. Eine gescannte PDF wird Seite für Seite gelesen (bis zu 30 Seiten, und ein Modell, das Bilder sieht, bekommt auch die ersten 8; unter Linux braucht es dafür `poppler-utils`), und ein Text über 120.000 Zeichen wird gekürzt, was sein Chip sagt.

<a id="fork-a-chat-and-focus-mode"></a>

## Einen Chat abzweigen und der Fokusmodus

- **Chat Abzweigen**: `/fork` (der ganze Chat), die Schaltfläche **Abzweigen** an deinen Nachrichten, Rechtsklick auf eine Nachricht → **Chat Ab Hier Abzweigen** oder **Chat Abzweigen** im Titelmenü (Rechtsklick auf den Chat-Titel oder den Ordner-Chip). Es öffnet sich ein neuer Chat, benannt nach dem alten mit dem Zusatz „(fork)“, mit den Nachrichten bis zu dieser Stelle (bei einer Nachricht: bis zum Ende ihres Durchgangs) und der Einrichtung des Chats: Ordner, Umgebung, Checkout-Modus, Modell, Modus, Denken, Berechtigung und zusätzliche Ordner. Das Original bleibt, wie es war.
- **Fokusmodus**: `/focus`, die Schaltfläche in der oberen Leiste oder `Alt+Shift+F`. Nur der Chat und das Nachrichtenfeld: die Seitenleiste, der Seitenbereich, die Schaltflächen für Zurück, Vor, Suche und Bereiche, die Kontextanzeige und die PR-Pille treten zur Seite; der Chat-Titel und die Fokus-Schaltfläche bleiben. Die App merkt es sich über einen Neustart hinaus.

<a id="personalization"></a>

## Personalisierung

**Personalisierung** in der Seitenleiste sagt, wie die KI dir schreibt und wer du für sie bist.

- **Grundstil und Ton**: sieben eingebaute, oder mit **Eigenen Ton Hinzufügen…** ein eigener: ein Name wie „Schroff“ und, wenn du mehr sagen willst, wie er klingt.
- **Wärme**, **Begeisterung**, **Emoji**, **Überschriften und Listen** und **Visuelle Antworten** drehen jeweils eine Sache auf oder ab.
- **Eigene Anweisungen**, **Spitzname**, **Pronomen**, **Beruf** und **Mehr Über Dich**. Wenn ein Modell über dich schreibt, nimmt es deinen Spitznamen und they/them, bis du etwas anderes willst: „nenn mich Rafi“ oder „my pronouns are she/her“ in irgendeinem Chat reicht.

Es gehört zum Systemprompt jedes Modells (`public/personalization.js`), mit einer kurzen Erinnerung neben deiner neuesten Nachricht. So nutzt es sich in langen Chats nicht ab, und das Verdichten nimmt nichts weg. Im Terminal können `comedy personalization` und `/about-me` dasselbe.

Mit **Extra-Antwort-Modus**, dem Schalter direkt unter **In Chats Nutzen**, beantwortet ein echtes Modell alles, auch das, was Comedy Harness sonst selbst beantwortet: Würfel, Münzen, Rechnen, die Farben und den Text eines Bildes, `/joke`. Comedy Harness würfelt und rechnet weiterhin selbst; das Modell schreibt die Antwort um das Ergebnis herum, und eine ohne das genaue Ergebnis wird neu geschrieben. Das dauert etwas länger und kostet Tokens. Im Terminal: `comedy personalization extra on`.

<a id="memory"></a>

## Gedächtnis

Was von einem Chat zum nächsten behalten wird, liegt an drei getrennten Orten, damit du und die KI deine eigenen Worte immer von etwas unterscheiden könnt, das sie aufgeschnappt hat. **Gedächtnis** in der Seitenleiste hat für jeden einen Tab mit eigenem Schalter **In Chats Nutzen**: Ausgeschaltet bleibt alles auf deinem PC, aber kein Chat bekommt es und nichts kommt dazu.

| Gedächtnis | Was darin steht | Wer es schreibt |
| --- | --- | --- |
| **Gedächtnis-Zusammenfassung** | Wer du bist, auf einer Seite: über dich, Arbeit und Projekte, was du magst, wie du Antworten magst, was gerade los ist | Jede Nachricht, die etwas Bleibendes über dich sagt, ändert sie, Zeile für Zeile (`public/memorysummary.js`). Was du dort schreibst oder die KI sich merken lässt, bleibt Wort für Wort. |
| **Aus Chats** | Die kleinen Dinge: Vorlieben, Menschen, Gewohnheiten, Termine | Es wird aus dem gelernt, was du in deinen Chats sagst, und von selbst aufgeräumt. Was immer wieder vorkommt, wandert in die Gedächtnis-Zusammenfassung. Jeder Chat bekommt es, und es bleibt, wenn du den Chat löschst, aus dem es kommt. Schaltest du bei einer Erinnerung **Immer Mitgeben** aus, wird sie nur genutzt, wenn sie passt, und verschwindet mit ihren Chats. |
| **Projektgedächtnis** | Notizen zu einem Ordner oder Git-Repository: Entscheidungen, Arbeitsweisen, wo was liegt, Lehren | Die KI, während sie dort arbeitet (`project_memory`), und du. Alle Worktrees eines Repositorys teilen sie sich. Es sind Markdown-Dateien im Datenordner, nicht in deinem Repository. |

Was in einem Chat gesagt wird, bleibt im eigenen Kontext dieses Chats, und der funktioniert auch, wenn alle drei ausgeschaltet sind.

- **Frag einfach.** „Was weißt du über mich?“, „Hast du etwas aus einem anderen Chat benutzt?“ oder „Vergiss, dass ich yarn benutze“ funktionieren in jedem Chat.
- **Sag es ihr.** Unter der Zusammenfassung kannst du „Ich bin nach Osaka gezogen“ oder „Vergiss meine Katze“ schreiben. Jede Änderung wird mit deinen Worten verglichen, und **Rückgängig** nimmt sie zurück.
- **Nachfragen, Wie Es War**: Beginnt ein neuer Chat mit einem Hallo, fragt die KI vielleicht nach etwas, das gerade los war, zu jeder Sache einmal.
- **Verlauf** listet auf, was in den letzten 30 Tagen hinzukam, geändert und gelöscht wurde und von wem. **Zurückholen** macht eine Änderung oder Löschung rückgängig.
- **Aus Chats Lernen** (`lib/learnmemory.js`) liest nur deine eigenen Worte, während nichts läuft, mit dem Modell deines Chats. Was wie ein Passwort, ein Schlüssel oder ein Token aussieht, wird nie behalten.
- **Scherze bleiben draußen** (`public/joking.js`). Was als Scherz oder Sarkasmus markiert ist („jk“, `/s`, `/j`, „nur ein Scherz“, in zehn Sprachen), wird nie zur Erinnerung. Beim Rest wird das Modell deines Chats noch einmal gefragt, ob du es ernst meinst. Schreibst du direkt nach einer Nachricht „jk“, wird zurückgenommen, was sie hinzugefügt hat.
- **Exportieren und importieren.** Das Menü im Gedächtnisfenster speichert Gedächtnis-Zusammenfassung und Aus Chats als eine Datei, die Notizen eines Projekts als eine andere, und liest beide wieder ein.
- **Im Terminal** können `comedy memory` und `/memory` dasselbe (`comedy memory help` listet alles auf).

<a id="reading-documents-and-notebooks"></a>

## Dokumente und Notebooks lesen

`read_file` liest PDF-, Word-, PowerPoint- und Excel-Dateien als ihren Text und ein Jupyter-Notebook als nummerierte Zellen mit ihren Ausgaben; `notebook_edit` ersetzt, fügt ein oder löscht eine Zelle. `edit_document` ändert eine Word-, Excel- oder PowerPoint-Datei direkt (siehe [Dateien, Dokumente und Daten](tools.md#files-documents-and-data)).

<a id="obsidian-notes"></a>

## Obsidian-Notizen

Wähle deinen Vault-Ordner einmal unter **Einstellungen → Obsidian** (den Ordner, den du in Obsidian geöffnet hast; Vaults, die Obsidian schon kennt, werden mit einem Klick angeboten). Ein Projekt kann in seinen Projekteinstellungen einen eigenen Vault haben. Ist kein Vault gesetzt, fragt die erste Notizanfrage danach, und ein in der Nachricht geschriebener Ordnerpfad wird direkt verwendet.

Dann fragst du in deinen eigenen Worten, zum Beispiel *Mach eine Notiz über Sauerteig-Ansätze*, *Füge „2-m-Pfähle kaufen“ zu meiner Notiz Gartenplan hinzu*, *Verknüpfe Tomatenpflege und Gartenplan*, *Durchsuche meine Notizen nach Basilikum*, *Fasse meine Notiz Gartenplan zusammen*, *Speichere diese Antwort als Obsidian-Notiz*. Oder nutze `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`. Auch die heutige Tagesnotiz funktioniert.

- **Echtes Obsidian-Markdown**: YAML-Frontmatter (`tags`, `created`), ein `# Title`, `##`-Abschnitte, Callouts, `[[wikilinks]]` unter `## Related` (beim Verknüpfen in beide Richtungen). Verknüpft wird nur mit Notizen, die es gibt.
- **Sicher**: Jeder Pfad wird geprüft, damit er im Vault bleibt (kein `..`, kein `.obsidian`, keine Links nach draußen), Namen werden von Zeichen befreit, die Windows oder Obsidian-Links nicht vertragen, und eine vorhandene Notiz (gleicher Name irgendwo im Vault) wird nie ersetzt: Du wirst gefragt, ob du ergänzen, beide behalten (`Name 2`) oder sie ersetzen willst.
- **Jedes Modell**: Kleine lokale Modelle müssen keine Werkzeuge aufrufen. Das Harness erkennt die Anfrage, das Modell schreibt nur den Text (eine JSON-Antwort), und die App baut die Notiz und speichert sie. Verknüpfen, Suchen und Ordner auflisten brauchen gar kein Modell. Cloud-Modelle mit Werkzeugen bekommen die `note_*`-Werkzeuge plus eine kurze Anleitung, nur bei Nachrichten über Notizen.
- **Karten**: Jedes Ergebnis zeigt eine Karte mit **In Obsidian Öffnen** (`obsidian://`-Link) und **Im Ordner Zeigen**.
- **Eine Notiz ändern** (`note_edit`): *Ersetze in meiner Notiz Garten Montag durch Dienstag*, *Benenne meine Notiz Tomatenpflege in Tomaten um*, *Lösche die Notiz Alte Ideen*. Links in anderen Notizen folgen dem neuen Namen, eine gelöschte Notiz kommt in den Papierkorb des Vaults, und `undo_changes` macht es rückgängig. Das kann jedes Modell, auch ein kleines lokales.
- Code: `lib/obsidian.js` (Server), `public/notes.js` (Absichtsregeln, Anleitung, Karten), `autoNotes` in `public/notesflow.js`, `skills/obsidian-notes/SKILL.md`.
- **Private Ordner**: Ein Vault-Ordner namens **DO NOT READ** (oder *Don't read*, *Never open*, *Do not touch* …) wird von keiner KI je aufgelistet, durchsucht, gelesen oder beschrieben.

<a id="project-notes-automatic"></a>

### Projektnotizen (automatisch)

Ist ein Vault verbunden, kennt jede KI, die an einem Projekt arbeitet, es ein bisschen so, wie Jarvis den Anzug kennt. Nichts einzuschalten:

- **Bevor sie loslegt**, sucht Comedy Harness den Ordner des Projekts im Vault. Es richtet sich nach dem Arbeitsordner (oder dem Ordner, in dem laut seinen Notizen das Projekt liegt) und nach einem Namen, den du nennst (*„meine App namens Calcy“*). Ohne Ordner oder bei deinem Home-Ordner prüft es außerdem ein Projekt, das die Nachricht nennt (*„behebe die Seitenleiste von Comedy Harness“*) oder beschreibt (*„die FastAPI-Werkzeug-App“*). Das Modell bekommt einen kurzen Überblick: was das Projekt ist, die Regeln aus seiner Notiz **Working With Me** und die letzte Arbeit.
- **Nach jeder Aufgabe**, die Werkzeuge am Projekt genutzt hat, schreibt das Harness einen Eintrag in die Notiz **Log YYYY-MM-DD** des Tages: was du verlangt hast, was getan wurde, die geänderten oder hinzugefügten Dateien, die ausgeführten Befehle und die geprüften Seiten, alles aus dem Werkzeugprotokoll. Regeln, die du während der Arbeit nennst (*„halte die Oberfläche immer dunkel“*, *„jangan pakai emoji“*, *„fass die Tests nie an“*), kommen mit Datum in **Working With Me**, jede nur einmal, zusammen mit den Modellen, die daran gearbeitet haben.
- **Noch kein Ordner?** Er wird am Ende der ersten Aufgabe angelegt, neben den anderen Projektordnern, die schon im Vault liegen (sonst ganz oben). Er trägt den Namen, den du genannt hast, den Namen des Projekts in Comedy Harness oder seines Ordners oder den schlichtesten Namen für das, was verlangt wurde (*Calculator Project* für eine Taschenrechner-App, *Timer Project* für eine Timer-App). Er bekommt **`<Name> - Project Context`** (was es ist, aus der README und deiner ersten Anfrage; wo es liegt; Links zu den Protokollen) und **Working With Me**.
- **Sortiere ihn, wenn du magst.** Der Ordner eines Projekts kann einen Unterordner `important` haben (was zuerst zu lesen ist: diese beiden Notizen, eine Erledigt-Liste, deine Regeln) und einen Unterordner `Logs` (der Verlauf). Comedy Harness findet seine Notizen in beiden, sagt der KI, wo die wichtigen liegen, und schreibt das Protokoll des Tages nach `Logs`.
- Notizen, die schon da sind (von dir oder einer anderen KI geschrieben), werden nur ergänzt, nie umgeschrieben. Funktioniert in der App, für jedes Modell und jeden Modus, und in der Terminal-CLI.
- Code: `lib/projectnotes.js` (die Vault-Seite), `public/projectnotes.js` (Regeln, Namen, Protokolleinträge), `loadProjectBrief` / `autoProjectLog` in `public/projectinfo.js`.

<a id="shortcuts"></a>

## Tastenkürzel

Strg+N neuer Chat · Strg+K Suche · Enter senden · Umschalt+Enter neue Zeile · Esc stoppen / abbrechen · Enter, während die KI arbeitet, schickt ihr eine Nachricht, die sie nach dem aktuellen Schritt liest · ↑ in einem leeren Feld holt die zuletzt eingereihte zurück oder das, was du zuletzt gesendet hast · Alt+Umschalt+F Fokusmodus · Alt+Umschalt+Z zurückspulen · Rechtsklick auf den Chat-Titel oder den Ordner-Chip: in VS Code / Antigravity / Explorer öffnen, den Pfad kopieren · Auf dem Mac: ⌘ statt Strg, und ⌘[ und ⌘] für zurück und vor

**Ohne Maus:** Tab erreicht die Chatliste einmal; ↑ und ↓ gehen durch sie, Enter öffnet, F2 benennt um, ← und → schließen und öffnen ein Projekt. Menüs öffnen sich mit Enter: ↑ ↓ oder ein Anfangsbuchstabe bewegt, Esc schließt. Tab bleibt in einem Fenster, und nach dem Schließen bist du wieder da, wo du warst. Die Menüs „/“ und „@“, das Schachbrett (Pfeile und Enter) und die Zeilen eines Diffs (Enter fügt einen Kommentar hinzu) gehen genauso und werden von Screenreadern vorgelesen. In Ton- und Videoplayern springen ← und → 5 Sekunden.

---

← [Installieren und starten](install.md) · [Alle Seiten](README.md) · [Agenten und Modi](agents.md) →
