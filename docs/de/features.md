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

**Auf dieser Seite:** [Was es kann](#what-it-does) · [Jede Unterhaltung steht für sich](#every-conversation-is-its-own) · [Einen Chat abzweigen und der Fokusmodus](#fork-a-chat-and-focus-mode) · [Dokumente und Notebooks lesen](#reading-documents-and-notebooks) · [Obsidian-Notizen](#obsidian-notes) · [Tastenkürzel](#shortcuts)

<a id="what-it-does"></a>

## Was es kann

| Bereich | Funktionen |
|---|---|
| Projekte & Arbeitsbereich | Baum der **Projekte** mit verschachtelten Unterhaltungen, schnelles Hinzufügen und Filtern, **Kein Projekt** ganz unten im Ordnermenü (wirklich keins: kein Ordner, kein Pfad, ein durchgestrichenes Ordnersymbol; der Chat steht unter „Unterhaltungen“, der Agent hat keine Projektdateien und keine Befehle und liest oder schreibt nur Dateien, die du mit vollem Pfad nennst, und fragt vorher), Regeln und Berechtigungen pro Projekt, Vor-/Zurück-Navigation durch den Unterhaltungsverlauf, **Checkout-Modus** (`Local Checkout`, `Git Worktree`, `Git Branch`), **IDE öffnen** mit einem Klick (`Antigravity`, `VS Code`, `Explorer`), **Chat abzweigen** (`/fork`, die Schaltfläche **Abzweigung** an deinen Nachrichten, Rechtsklick auf eine Nachricht → **Chat ab hier abzweigen** oder das Titelmenü: eine Kopie bis zu dieser Stelle, das Original bleibt, wie es war), **Fokusmodus** (`/focus`, die Schaltfläche in der oberen Leiste oder `Alt+Shift+F`), **Umgebungen** (`Local`, `Git Worktree`, `SSH`, `WSL`; Hosts aus `~/.ssh/config` und installierte WSL-Distributionen werden für dich gefunden; jede mit eigenen Variablen und einem Einrichtungsskript; geöffnet über die Schaltfläche **Umgebungen** der Seitenleiste, den Umgebungen-Chip der Eingabeleiste, die Menüs von Ordner, Checkout und Titel oder `/env`; siehe [Umgebungen](git.md#environments-local-git-worktree-ssh-and-wsl)) und **Zusätzliche Ordner** für einen Chat (**+ → Ordner hinzufügen**, `/add-dir` oder `add_dir` im `manage_environment` der KI) |
| Git & GitHub | Git-Box im Dateibereich: **Branch-Umschalter** (wechseln, anlegen, löschen, den Standard-Branch hineinmergen), **Stashes**, eine **Merge-Konflikt-Leiste** (KI lösen lassen, Merge abbrechen), **Review-Notizen an Diff-Zeilen**, die als ein einziges Review an die KI gehen. **GitHub-Fenster mit 4 Tabs**: Pull Requests (Checks, Reviews, Review-Threads, Mergen, Auto-Merge, Entwurf/bereit), Issues, Aktionen (Job-Protokolle, fehlgeschlagene Aufträge erneut ausführen), Repos (suchen, klonen). Nutzt standardmäßig die **GitHub CLI (`gh`)** sowohl für die GitHub-Werkzeuge als auch für `git push`/`pull` (mit einer eingebauten Schritt-für-Schritt-Anleitung, solange `gh` noch nicht eingerichtet ist; unter **Einstellungen → Modelle & Schlüssel** lässt sich optional auf ein Token aus den Einstellungen, `GITHUB_TOKEN` oder Gits eigene Zugangsdaten zurückfallen). Eine lebendige **PR-Pille** in der oberen Leiste (der Pull Request des Branches mit Statuspunkt und einer Markierung für Beobachtung bzw. automatisches Beheben; ein Klick öffnet diesen PR im GitHub-Fenster). **PR-Beobachtung** mit den Schaltern **CI automatisch beheben** (ein Prompt zum Beheben mit dem fehlgeschlagenen Protokoll landet von selbst im Chat) und **Automatisch archivieren** (siehe [Git und GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)) |
| Berechtigungen am Chat | **Schild-🛡️-Popover direkt in der Eingabeleiste des Chats** (kein Graben in den Einstellungen nötig): Voreinstellungen wechseln (`Turbo`, `Workspace`, `Auto-Read`, `Ask`, `Sandbox`), den **Download-Wächter (fragt vor dem Herunterladen immer nach)** umschalten, Richtlinie für externe Dateien, Domain-Freigabelisten für Internet und Browser sowie Ausnahmen pro Projekt |
| Anpassungen & REA | Einheitliches Fenster **Anpassungen** mit **Markdown-Fähigkeiten** (`SKILL.md` in `skills/`, `.agents/skills`, `.comedy/skills` und `~/.agents/skills`), **Slash-Prompt-Fähigkeiten**, **Arbeitsbereichs- und eigenen Regeln**, **MCP-Servern** (gestartet und verbunden: hier hinzugefügt, von einer KI mit deinem OK oder aus der `.mcp.json` eines Projekts, sobald du es erlaubst; siehe unten), eingebautem **REA** (Reverse Engineer Anything): alle seine Werkzeuge, für jede KI, und eingebautem **CodeGraph**: eine Karte des Projektcodes, die die KI in einem Schritt durchsucht und die auf deine Bitte hin indexiert wird (siehe unten) |
| Nebenbereich (6 Tabs) | **Aufgaben** (der Plan des Agenten mit Fortschrittsring und Schritt-Zeitleiste, dazu jede Anleitung, die die KI nutzen kann, und welche sie gerade nutzt; die KI lädt sie von selbst), **Artefakte** (Markdown / HTML-Sandbox-Vorschau / Mermaid), **Agenten** (laufende Aktivität der Helfer-Subagenten), **Terminals** (interaktive Hintergrund-Prozesssitzungen mit stdin/kill), **Dateien** (nachverfolgte Änderungen mit `+add/-del` und das aktuelle `git status`) und **Browser** (ein echter Browser mit Tabs, die du und die KI gemeinsam nutzt, in der Desktop-App live im Bereich: Adressleiste, Zurück/Vor/Neu laden, KI-Berechtigung pro Website, Leseansicht, eine Leiste für Entwicklungsserver und Ansichtsfenster unter der Adressleiste; siehe [Der Browser-Tab](tools.md#the-browser-tab-shared-with-the-ai)) |
| Agent-Werkzeuge & Browser | `list_dir`, `read_file`, `search_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `batch_tools`, `run_command` (ein Server oder eine App, die weiterläuft, wandert in den Hintergrund, sobald sie oben ist, samt Adresse, damit der Agent sie öffnen und prüfen kann), `manage_task`, `package_app` (`update.bat` und ein Setup-Installationsprogramm für eine App, die er gebaut hat, siehe unten), `create_artifact`, `find_tool` und `find_guide` (laden bei Bedarf weitere Werkzeuge und Anleitungen; `use_skill` ist der ältere Name), `create_skill`, die `rea_*`-Werkzeuge von REA, `mcp_codegraph_explore` von CodeGraph, die `mcp_<server>_*`-Werkzeuge anderer MCP-Server und `manage_mcp` (MCP-Server hinzufügen und verbinden), `schedule_task`, `web_search`, `web_fetch`, **`web_interact`** (Tabs, eine Seitenübersicht mit Element-Referenzen, anklicken/tippen/auswählen/anhaken/drücken per Referenz, warten, Screenshots, Seitentext, Konsolen- und Netzwerkprotokolle, Dialoge: im Browser-Tab, den du siehst, und Screenshots gehen an Modelle, die Bilder sehen können), GitHubs `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos`, `manage_environment`, die Werkzeuge für Entwicklungsserver und Ansichtsfenster `preview_list`, `preview_start`, `preview_stop`, `preview_logs`, `preview_snapshot`, `preview_click`, `preview_fill`, `preview_eval`, `preview_screenshot`, `preview_console_logs`, `preview_network`, `preview_inspect`, `preview_resize`, Sitzungsschleifen `cron_create` / `cron_list` / `cron_delete` sowie `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode` (siehe [Vorschau des Entwicklungsservers](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides)) |
| Antworten zum Benutzen | Jedes Modell kann echte Bedienelemente in seine Nachricht setzen: Ranglisten mit Bildern und Abzeichen, Tabs, Spalten, Karten, Karussells, sortierbare Tabellen, Diagramme, Schieberegler mit Live-Ergebnissen, Quizfragen, Auswahlen und Formulare, die zurückantworten. Bitte darum, etwas zu sehen („zeig mir einen Frosch mit Hut“), und es findet passende echte Bilder im Web, jedes mit der Seite, von der es stammt (siehe [Antworten mit Bedienelementen und Bildern aus dem Web](tools.md#replies-with-interface-and-web-pictures)) |
| Computersteuerung & Medien | **Computersteuerung** für jede KI: `computer` sieht deinen Windows-Bildschirm, klickt, tippt und wechselt Fenster unter einer Leiste mit **Pause**, **Übernehmen** und **Stopp** (Esc), prüft Oberflächen mit pixelgenauem `zoom` und `measure` und fragt dich nach Passwörtern und CAPTCHAs. **Medienstudio**: `create_image` (SVG oder HTML zu PNG, einer echten `.svg` oder einer Windows-`.ico`), `create_sound` (48 Effekte, etwa 190 Instrumente, nach ihrer Physik modelliert, Schritte und Aufschläge auf 32 Materialien, echte Räume und Lautsprecher, Songs, gesprochene Sätze oder ein Klangmodul für eine App) und `create_video` (Canvas oder HTML zu MP4, WebM oder GIF mit Soundtrack; Filme aus 2D- und 3D-Einstellungen mit 75 Übergängen, 24 Effekten und einer Kamera, die wackelt, kreist und folgt), dazu `create_3d` (Three.js-Szenen als Bilder, Videos oder `.glb`/`.stl`/`.obj`-Modelle), im Chat angezeigt, abgespielt und gedreht. Siehe [Computersteuerung](tools.md#computer-use-the-ai-works-on-your-windows-desktop) und [Medienstudio](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code). |
| Modi | **Agent**, **Ziel-Modus** (`/goal`, autonome Prüfschleife), **Boost-Modus** (`/boost`, gründliche architektonische Sorgfalt), **Plan-Modus** (nur lesen + `submit_plan`) und **Chat-Modus** (Unterhaltung + nur Websuche-Werkzeuge) |
| Erwähnungen | Erweiterte **`@`-Erwähnungen** für `@file`, `@folder/`, `@skill:<name>`, `@rule:<name>` und `@chat:<name>` |
| Terminal-CLI | In der App eingebaut (Schaltfläche `>_` oder `/cli`) und im Starter (`Comedy Harness.cmd cli`): interaktive REPL + nicht interaktive Befehle `run`, `projects`, `skills`, `fetch`, `rea <file or app folder>` (ein erster Blick mit REA), `mcp` (MCP-Server; `mcp connect <name>`), `codegraph [index|rebuild]` (der Code-Index des Ordners), `doctor` (Einrichtungsprüfung), `env [list|discover|test <name>]` (Umgebungen), `pr [list|status|<number>]` (Pull Requests) und `serve`, mit denselben Bestätigungsregeln des Download-Wächters |
| Internet-Ton | Versteht Tonmarken wie `/s` (Sarkasmus), `/j` (Scherz), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` und gängigen Slang (ngl, fr, lowkey, no cap, 💀). Marken erscheinen in deinen Nachrichten als Hinweise; Shell-Schalter wie `del /s /q` bleiben unberührt. `/j` und `/hj` schalten außerdem die Helfer für Witze und Wortspiele ein (siehe [Versteckte Plugins](plugins.md#hidden-plugins-wordplay-and-jokes)) |
| Von Ollama & aus der Cloud | Lokale Modelle, Schieberegler für die Kontextlänge (`num_ctx`), Denkaufwand, Bildanhänge, für jedes Modell vermessene Klanganhänge, Textauszug aus PDF / Word / PowerPoint / Excel / Text, Drag-and-drop und Einfügen, lokale Modellverwaltung sowie 36 Cloud-Anbieter |
| Teamarbeit & Automatisierungen | Teamarbeit ist im Agent-, Ziel- und Boost-Modus immer an: Helfer-Subagenten (`delegate_task`; gemeinsam verteilte Helfer arbeiten gleichzeitig), **deine eigenen Helfer-Agenten** (Markdown-Dateien mit eigenen Werkzeugen, Modell und Anweisungen), ein Helfer kann in **seiner eigenen Git-Kopie** auf einem Branch arbeiten, und ein Prüfer-Helfer liest und startet die geänderten Dateien, bevor der Agent fertig ist. Nichts einzuschalten. **Automatisierungen** (`Automations` + `schedule_task`): alle paar Minuten, täglich, einmal zu einem Datum und einer Uhrzeit oder nach einem Cron-Zeitplan, vom Server von Comedy Harness ausgeführt, sodass sie weiterlaufen, während die Seite geschlossen ist (siehe unten). **Sitzungsschleifen** (`/loop` oder `cron_create`): derselbe Prompt alle paar Minuten erneut in diesem Chat, solange die App offen ist. Langzeitgedächtnis und ein Konfidenz-Abzeichen |
| Obsidian-Notizen | Verbinde deinen Vault einmal (**Einstellungen → Obsidian** oder pro Projekt). Danach fragst du in normalen Worten oder mit `/note`: anlegen, ergänzen, lesen, suchen, Ordner auflisten und Notizen verknüpfen, in echtem Obsidian-Markdown. Funktioniert auch mit kleinen lokalen Modellen (siehe unten) |
| Keine Anmeldung | **⇅ Importieren / Exportieren**: einzelne/alle Chats als `.json` (API-Schlüssel werden nie exportiert), Zusammenführen beim Import, Markdown-Export eines einzelnen Chats |

<a id="every-conversation-is-its-own"></a>

## Jede Unterhaltung steht für sich

- **Modell**: Ein Modell zu wählen ändert nur den Chat, in dem du bist. Andere Chats behalten ihres, und neue Chats starten mit dem Standard. Um den Standard zu ändern, öffne das Modellmenü und drücke unter *Neue Chats* auf **Dieses verwenden**.
- **Was du tippst**: Jeder Chat behält seinen eigenen ungesendeten Text und seine Anhänge. Wechselst du den Chat, zeigt das Feld den Entwurf dieses Chats oder nichts. Entwürfe überstehen ein Neuladen; Anhänge halten, bis die App geschlossen wird. Wenn du eine alte Nachricht bearbeitest, wird dein Entwurf beiseitegelegt und danach zurückgeholt.
- **Neue Chats** starten frisch: mit dem Standardmodell, dem Agent-Modus und der Berechtigung des Projekts. Nur der Projektordner kommt aus dem Chat, in dem du warst.
- **Die Schaltfläche +** öffnet ein Menü: **Dateien oder Fotos hinzufügen** (die Dateiauswahl wie bisher) und **Ordner hinzufügen**. Ein Ordner geht mit deiner Nachricht als Auflistung seines Inhalts mit, drei Ebenen tief, wobei generierte Ordner und große Dateien markiert statt aufgelistet werden. Die KI darf die Dateien eines von dir hinzugefügten Ordners lesen, ohne jedes Mal zu fragen (Schreiben dort fragt weiterhin).

<a id="fork-a-chat-and-focus-mode"></a>

## Einen Chat abzweigen und der Fokusmodus

- **Chat abzweigen**: `/fork` (der ganze Chat), die Schaltfläche **Abzweigung** an deinen Nachrichten, Rechtsklick auf eine Nachricht → **Chat ab hier abzweigen** oder **Chat abzweigen** im Titelmenü (Rechtsklick auf den Chat-Titel oder den Ordner-Chip). Es öffnet sich ein neuer Chat, benannt nach dem alten mit dem Zusatz „(fork)“, mit den Nachrichten bis zu dieser Stelle (bei einer Nachricht: bis zum Ende ihres Durchgangs) und der Einrichtung des Chats: Ordner, Umgebung, Checkout-Modus, Modell, Modus, Denken, Berechtigung und zusätzliche Ordner. Das Original bleibt, wie es war.
- **Fokusmodus**: `/focus`, die Schaltfläche in der oberen Leiste oder `Alt+Shift+F`. Nur die Unterhaltung und das Nachrichtenfeld: die Seitenleiste, der Seitenbereich, die Schaltflächen für Zurück, Vor, Suche und Bereiche, die Kontextanzeige und die PR-Pille treten zur Seite; der Chat-Titel und die Fokus-Schaltfläche bleiben. Die App merkt es sich über einen Neustart hinaus.

<a id="reading-documents-and-notebooks"></a>

## Dokumente und Notebooks lesen

`read_file` liest PDF-, Word-, PowerPoint- und Excel-Dateien als ihren Text und ein Jupyter-Notebook als nummerierte Zellen mit ihren Ausgaben; `notebook_edit` ersetzt, fügt ein oder löscht eine Zelle.

<a id="obsidian-notes"></a>

## Obsidian-Notizen

Wähle deinen Vault-Ordner einmal unter **Einstellungen → Obsidian** (den Ordner, den du in Obsidian geöffnet hast; Vaults, die Obsidian schon kennt, werden mit einem Klick angeboten). Ein Projekt kann in seinen Projekteinstellungen einen eigenen Vault haben. Ist kein Vault gesetzt, fragt die erste Notizanfrage danach, und ein in der Nachricht geschriebener Ordnerpfad wird direkt verwendet.

Dann fragst du in deinen eigenen Worten, zum Beispiel *Mach eine Notiz über Sauerteig-Ansätze*, *Füge „2-m-Pfähle kaufen“ zu meiner Notiz Gartenplan hinzu*, *Verknüpfe Tomatenpflege und Gartenplan*, *Durchsuche meine Notizen nach Basilikum*, *Fasse meine Notiz Gartenplan zusammen*, *Speichere diese Antwort als Obsidian-Notiz*. Oder nutze `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`. Auch die heutige Tagesnotiz funktioniert.

- **Echtes Obsidian-Markdown**: YAML-Frontmatter (`tags`, `created`), ein `# Title`, `##`-Abschnitte, Callouts, `[[wikilinks]]` unter `## Related` (beim Verknüpfen in beide Richtungen). Verknüpft wird nur mit Notizen, die es gibt.
- **Sicher**: Jeder Pfad wird geprüft, damit er im Vault bleibt (kein `..`, kein `.obsidian`, keine Links nach draußen), Namen werden von Zeichen befreit, die Windows oder Obsidian-Links nicht vertragen, und eine vorhandene Notiz (gleicher Name irgendwo im Vault) wird nie ersetzt: Du wirst gefragt, ob du ergänzen, beide behalten (`Name 2`) oder sie ersetzen willst.
- **Jedes Modell**: Kleine lokale Modelle müssen keine Werkzeuge aufrufen. Das Harness erkennt die Anfrage, das Modell schreibt nur den Text (eine JSON-Antwort), und die App baut die Notiz und speichert sie. Verknüpfen, Suchen und Ordner auflisten brauchen gar kein Modell. Cloud-Modelle mit Werkzeugen bekommen die `note_*`-Werkzeuge plus eine kurze Anleitung, nur bei Nachrichten über Notizen.
- **Karten**: Jedes Ergebnis zeigt eine Karte mit **In Obsidian öffnen** (`obsidian://`-Link) und **Im Ordner zeigen**.
- Code: `lib/obsidian.js` (Server), `public/notes.js` (Absichtsregeln, Anleitung, Karten), `autoNotes` in `public/app.js`, `skills/obsidian-notes/SKILL.md`.
- **Private Ordner**: Ein Vault-Ordner namens **DO NOT READ** (oder *Don't read*, *Never open*, *Do not touch* …) wird von keiner KI je aufgelistet, durchsucht, gelesen oder beschrieben.

<a id="project-notes-automatic"></a>

### Projektnotizen (automatisch)

Ist ein Vault verbunden, kennt jede KI, die an einem Projekt arbeitet, es ein bisschen so, wie Jarvis den Anzug kennt. Nichts einzuschalten:

- **Bevor sie loslegt**, sucht Comedy Harness den Ordner des Projekts im Vault. Es richtet sich nach dem Arbeitsordner (oder dem Ordner, in dem laut seinen Notizen das Projekt liegt) und nach einem Namen, den du nennst (*„meine App namens Calcy“*). Ohne Ordner oder bei deinem Home-Ordner prüft es außerdem ein Projekt, das die Nachricht nennt (*„behebe die Seitenleiste von Comedy Harness“*) oder beschreibt (*„die FastAPI-Werkzeug-App“*). Das Modell bekommt einen kurzen Überblick: was das Projekt ist, die Regeln aus seiner Notiz **Working With Me** und die letzte Arbeit.
- **Nach jeder Aufgabe**, die Werkzeuge am Projekt genutzt hat, schreibt das Harness einen Eintrag in die Notiz **Log YYYY-MM-DD** des Tages: was du verlangt hast, was getan wurde, die geänderten oder hinzugefügten Dateien, die ausgeführten Befehle und die geprüften Seiten, alles aus dem Werkzeugprotokoll. Regeln, die du während der Arbeit nennst (*„halte die Oberfläche immer dunkel“*, *„jangan pakai emoji“*, *„fass die Tests nie an“*), kommen mit Datum in **Working With Me**, jede nur einmal, zusammen mit den Modellen, die daran gearbeitet haben.
- **Noch kein Ordner?** Er wird am Ende der ersten Aufgabe angelegt, neben den anderen Projektordnern, die schon im Vault liegen (sonst ganz oben). Er trägt den Namen, den du genannt hast, den Namen des Projekts in Comedy Harness oder seines Ordners oder den schlichtesten Namen für das, was verlangt wurde (*Calculator Project* für eine Taschenrechner-App, *Timer Project* für eine Timer-App). Er bekommt **`<Name> - Project Context`** (was es ist, aus der README und deiner ersten Anfrage; wo es liegt; Links zu den Protokollen) und **Working With Me**.
- Notizen, die schon da sind (von dir oder einer anderen KI geschrieben), werden nur ergänzt, nie umgeschrieben. Funktioniert in der App, für jedes Modell und jeden Modus, und in der Terminal-CLI.
- Code: `lib/projectnotes.js` (die Vault-Seite), `public/projectnotes.js` (Regeln, Namen, Protokolleinträge), `loadProjectBrief` / `autoProjectLog` in `public/app.js`.

<a id="shortcuts"></a>

## Tastenkürzel

Ctrl+N neuer Chat · Ctrl+K Suche · Enter senden · Shift+Enter neue Zeile · Esc stoppen / abbrechen · Enter, während die KI antwortet, reiht die Nachricht ein (mehrere reihen sich der Reihe nach ein) · ↑ in einem leeren Feld holt die zuletzt eingereihte zurück · Alt+Shift+F Fokusmodus · Alt+Shift+Z zurückspulen · Rechtsklick auf den Chat-Titel oder den Ordner-Chip: in VS Code / Antigravity / Explorer öffnen, den Pfad kopieren

---

← [Installieren und starten](install.md) · [Alle Seiten](README.md) · [Agenten und Modi](agents.md) →
