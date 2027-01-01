<p align="center">
  <a href="../zh-CN/git.md">中文（简体）</a> |
  <a href="../en/git.md">English</a> |
  <a href="../fr/git.md">Français</a> |
  <a href="../de/git.md">Deutsch</a> |
  <a href="../id/git.md">Bahasa Indonesia</a> |
  <a href="../ja/git.md">日本語</a> |
  <a href="../ko/git.md">한국어</a> |
  <a href="../pt/git.md">Português</a> |
  <a href="../ru/git.md">Русский</a> |
  <a href="../es/git.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Umgebungen, Git und GitHub

Wo ein Chat arbeitet (ein lokaler Ordner, ein Git-Worktree, SSH oder WSL), und die Git- und GitHub-Werkzeuge: Branches, Pull Requests, Issues, Aktionen und PR-Beobachtung.

**Inhalt:** [Umgebungen: Lokal, Git Worktree, SSH und WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git und GitHub: Branches, Pull Requests, Issues, Aktionen und PR-Beobachtung](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [Der eigene Branch der KI, Tests und Pull Requests](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## Umgebungen: Lokal, Git Worktree, SSH und WSL

Benannte Orte, an denen die KI arbeitet, jeder mit eigenen Variablen und einem Einrichtungsskript (`lib/environments.js`, `lib/wsl.js`). Sie werden in `settings.json` gehalten.

- **Vier Arten.** **Lokal** (ein Ordner auf deinem PC), **Git Worktree** (ein Git-Repository mit einem Basis-Branch und einem Branch-Präfix, standardmäßig `comedy/`), **SSH** (Host, Benutzer, Port, Schlüsseldatei und entfernter Ordner, genau wie ein SSH-Ordner: `ssh://user@host/path`) und **WSL** (eine Distribution und ein Linux-Ordner: `wsl://<distro>/path`). In einem WSL-Ordner laufen `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files` und `run_command` über `wsl.exe` innerhalb der Distribution; andere Werkzeuge brauchen einen Ordner unter Windows.
- **Für dich gefunden.** `discover` listet die Host-Aliasse in `~/.ssh/config` (und den Dateien, die sie per `Include` einbindet; nur gelesen, nie geändert), die installierten WSL-Distributionen (`wsl --list --verbose`, ohne die eigenen von Docker Desktop und Rancher Desktop) sowie den Git-Branch, den Standard-Branch und das Remote des Ordners auf.
- **Variablen.** `KEY=value`-Paare einer Umgebung gehen mit, wenn der Ordner des Chats der Ordner dieser Umgebung ist: an `run_command` auf deinem PC, in WSL und über SSH (dort als `export`-Zeilen vor jedem Befehl), an Vorschauserver und an ihr Einrichtungsskript. Namen dürfen nur aus Buchstaben, Ziffern und `_` bestehen. Befehle in der Sandbox bekommen sie nie.
- **Einrichtungsskripte.** Jede Umgebung kann eins haben; es läuft in der Umgebung (PowerShell unter Windows, die Shell über SSH und in WSL) und endet nach 5 Minuten. Ohne eins wird `.comedy/setup.ps1`, `.comedy/setup.cmd` oder `.comedy/setup.sh` im Ordner verwendet.
- **Testen** prüft, ob sie bereit ist: Der Ordner existiert (bei einem Worktree ein Repository mit mindestens einem Commit), oder `uname` und `pwd` antworten über SSH oder in WSL.
- Jede Umgebung hält außerdem eine Internet-Einstellung und eine Standardberechtigung (beide „Wie in den Einstellungen“, solange nichts geändert wird). Sie werden mit ihr gespeichert; die Standardberechtigung wird zur Berechtigung des Chats, wenn du die Umgebung mit **Hier Verwenden** (unten) wählst, und sonst entscheiden die eigene Berechtigung des Chats und die Einstellungen, was die KI darf.
- **Standardmäßig sicher.** Auflisten, Entdecken und Testen fragen nicht (außer bei „Immer Fragen“); eine Umgebung anlegen, ändern oder löschen, ihr Einrichtungsskript ausführen oder einen Ordner hinzufügen fragt vorher, außer im Turbo-Modus. In der Voreinstellung Sandbox laufen Befehle nicht in SSH- oder WSL-Ordnern, da sie dort nicht im Ordner gehalten werden können. Fehlt das Image eines Containers noch auf deinem PC, wird vor dem Herunterladen gefragt, auch in Turbo.
- **Zusätzliche Ordner.** `manage_environment` mit `add_dir` fügt dem Chat einen Ordner hinzu, wie **+ → Ordner Hinzufügen**: Die KI darf ihn lesen, ohne jedes Mal zu fragen (Schreiben dort fragt weiterhin).
- **Weitere Ordner in einer Umgebung.** Eine Umgebung vom Typ Lokal oder Git Worktree kann neben ihrem Hauptordner bis zu 20 weitere Ordner halten (**Weitere Ordner → Ordner Hinzufügen** beim Bearbeiten, oder `folders` in `manage_environment`). **Hier Verwenden** fügt sie alle dem Chat hinzu, genauso wie **+ → Ordner Hinzufügen**.
- **Anheften.** **Anheften** auf der Karte einer Umgebung hält sie ganz oben in der Liste der Umgebungen (und in `manage_environment list`), mit einer Stecknadel markiert. Beim Bearbeiten bleibt die Anheftung erhalten; **Lösen** nimmt sie weg.
- **In der App:** die Schaltfläche **Umgebungen** der Seitenleiste, der Chip **Umgebungen** in der Eingabeleiste (er zeigt die Umgebung des Chats und `+n` für zusätzliche Ordner), **Umgebungen…** im Ordnermenü, im Checkout-Menü und im Titelmenü (Rechtsklick auf den Chat-Titel oder den Ordner-Chip) oder `/env`. **Hier Verwenden** wendet eine auf den Chat an: Ihr Ordner wird zum Arbeitsordner des Chats, eine Git-Worktree-Umgebung setzt den Checkout-Modus Git Worktree (die anderen Lokaler Checkout), und eine Standardberechtigung außer „Wie in den Einstellungen“ wird zur Berechtigung des Chats.
- **Außerdem:** Frag die KI („füge eine WSL-Umgebung für Ubuntu in ~/app hinzu“); sie nutzt `manage_environment` (`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`). Terminal-CLI: `comedy env` listet sie auf, `comedy env discover`, `comedy env test <name or id>` und `/env` (`/env discover`) in der REPL.

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git und GitHub: Branches, Pull Requests, Issues, Aktionen und PR-Beobachtung

Die Git-Box im Dateibereich und das GitHub-Fenster (`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). Alles, was GitHub verändert, pusht oder Arbeit wegwirft, fragt vorher.

- **GitHub CLI (`gh`) standardmäßig, optional in den Einstellungen.** Standardmäßig (**GitHub CLI (gh) standardmäßig verwenden** unter **Einstellungen → Modelle & Schlüssel**) authentifiziert Comedy Harness die GitHub-Werkzeuge (`gh auth token`, im Speicher gehalten und nie der Seite gezeigt) und GitHub-HTTPS-`git push` / `git pull` / `git clone` (über `gh auth git-credential`, auch bei Befehlen, die die KI in `run_command` ausführt) über die GitHub CLI. Es erkennt `gh` auch in den üblichen Windows-Installationsordnern vor einem Neustart der Shell. Ist `gh` noch nicht installiert oder angemeldet, zeigt Comedy Harness eine kopierbare, betriebssystemspezifische Einrichtungsanleitung (unter Windows: `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git` und `auth status`). Die GitHub CLI ist optional: Schalte sie unter **Einstellungen → Modelle & Schlüssel** oder im GitHub-Fenster aus, um stattdessen ein Personal Access Token (auf deinem PC versiegelt), `GITHUB_TOKEN` / `GH_TOKEN` oder Gits eigene Zugangsdaten zu nutzen.
- **Branches.** Der Branch-Umschalter wechselt (ein Branch, der nur auf `origin` liegt, wird ausgecheckt, um ihm zu folgen), legt an, löscht (das erzwungene Löschen nicht gemergter Arbeit fragt noch einmal) und mergt den neuesten Standard-Branch von `origin` in den aktuellen.
- **Alle Stagen** und **Alle Unstagen** neben den beiden Listen (Dateien mit einem Merge-Konflikt bleiben außen vor), und Strg+Enter in der Nachricht committet. Solange Git arbeitet, warten die Knöpfe, ein zweiter Klick committet also nie doppelt.
- **Stashes**: sichern (auch unversionierte Dateien), Datei für Datei hineinschauen, **Übernehmen** (die Änderungen zurückholen und den Stash behalten), zurückholen (pop) und verwerfen (drop). Das Branch-Menü am Nachrichtenfeld hat eine Suche und **Alle Branches…**.
- **Merge-Konflikte**: Eine Leiste listet die Dateien im Konflikt auf, mit **KI Lösen Lassen** (behält, was beide Seiten meinten, entfernt die Markierungen, stagt die Dateien) und **Merge Abbrechen**.
- **Review-Notizen am Diff.** Hinterlasse an jeder Zeile des Diffs einer Datei eine Notiz („Was soll die KI in dieser Zeile ändern?“); **An die KI Senden** schickt alle als ein Review deiner nicht committeten Änderungen.
- **Das GitHub-Fenster, vier Tabs:**
  - **Pull Requests**: auflisten, suchen und filtern (meine, Review angefordert), anlegen, auschecken; Details mit Prüfungen, Kommentaren, Reviews und Review-Threads (löse sie auf); mergen (Squash, Merge oder Rebase), Auto-Merge, Entwurf ↔ bereit, genehmigen, Änderungen anfordern oder kommentieren, Kommentare an einzelnen Zeilen.
  - **Issues**: auflisten, lesen, anlegen, kommentieren, schließen und wieder öffnen.
  - **Aktionen**: Workflow-Läufe mit ihren Jobs und fehlgeschlagenen Schritten, das Job-Protokoll (oder **KI Beheben Lassen** mit angehängtem Protokoll), **Fehlgeschlagene Aufträge Erneut Ausführen**.
  - **Repos**: deine Repositorys, durchsuchbar, und **Klonen** (optional als Projekt hinzugefügt).
- **Was die KI dort kann, ohne zu klonen:** Dateien, Code und Commits eines Repositorys lesen (`github_code`), Releases ansehen, schreiben und veröffentlichen (`github_releases`), nachsehen, was auf dich wartet (`github_inbox`), und ein Repository anlegen oder forken. `forge_code`, `forge_releases` und `forge_inbox` machen dasselbe auf GitLab, Gitea, Forgejo und Codeberg. Im Planmodus schaut sie nur.
- **Die PR-Pille.** Hat der Branch des Chats einen Pull Request, zeigt die obere Leiste eine lebendige Pille: `#number`, einen Statuspunkt (Prüfungen bestanden, fehlgeschlagen oder laufend, gemergt, geschlossen) und, wenn der Pull Request beobachtet wird, ein Auge (oder einen Blitz, wenn CI automatisch beheben an ist). Beim Daraufzeigen erscheinen Titel und Status; ein Klick öffnet diesen Pull Request im GitHub-Fenster. Sie folgt Branch-Wechseln und wird bei SSH- oder WSL-Ordnern und in schmalen Fenstern nicht angezeigt.
- **PR-Beobachtung.** In den Details eines Pull Requests prüft **PR Beobachten** ihn jede Minute, solange Comedy Harness läuft (ein beobachteter Pull Request pro Chat); `/autofix-pr [number]` startet eine mit eingeschaltetem „CI Automatisch Beheben“. Schlagen Prüfungen fehl, kommen neue Review-Kommentare, bekommt der Branch Merge-Konflikte, bestehen alle Prüfungen oder wird der Pull Request gemergt oder geschlossen, hält die Beobachtung es fest, und die Desktop-App zeigt eine Benachrichtigung. Solange eine Beobachtung aktiv ist, holt die App diese Ereignisse alle 15 Sekunden ab. Ein gemergter oder geschlossener Pull Request beendet die Beobachtung, ebenso das Löschen des Chats.
  - **CI Automatisch Beheben**: Schlagen Prüfungen fehl, kommen Review-Kommentare oder treten Konflikte auf, sendet die App von selbst einen Prompt zum Beheben in den beobachteten Chat (eingereiht, wenn noch eine Antwort läuft): die fehlgeschlagenen Prüfungen mit dem Ende des Protokolls des fehlgeschlagenen Jobs, die ungelösten Review-Kommentare mit Datei und Zeile oder den zu lösenden Konflikt, und die KI behebt, testet, committet und pusht. Ohne „CI Automatisch Beheben“ ist das Ereignis nur ein Hinweis. Die KI kann die Beobachtung auch mit `github_watch_pr` (`status`) lesen und der Anleitung `autofix-pr` folgen.
  - **Automatisch Archivieren**: Wird der Pull Request gemergt oder geschlossen, wird der Chat gelöst und als archiviert markiert (er bleibt vorerst in der Seitenleiste; eine Archivansicht gibt es noch nicht).
- **Die Werkzeuge der KI**, für jedes Modell:
  - `github_prs`: `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues`: `list`, `get`, `create`, `update`, `comment`.
  - `github_checks`: `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`, `wait`.
  - `github_watch_pr`: `watch`, `unwatch`, `status`, `check_now`, mit `auto_fix` und `auto_archive`.
  - `github_repos`: `list`, `search`, `clone`.

  Das Repository ist das `origin` des Ordners (oder `repository: "owner/repo"`). Lesen fragt nie (außer bei „Immer Fragen“). Alles, was GitHub verändert, ein Klon oder eine Beobachtung mit `auto_fix` fragt vorher, außer im Turbo-Modus. Die Anleitung `git-github` erklärt sie.
- **Terminal-CLI:** `comedy pr` (offene Pull Requests; `comedy pr closed` oder `all`), `comedy pr status`, `comedy pr <number>`; in der REPL `/pr`, `/branch` (auflisten oder `/branch <name>` zum Wechseln) und `/autofix-pr [number]`.

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## Der eigene Branch der KI, Tests und Pull Requests

Comedy Harness setzt diese Regeln für jedes Modell im Code durch, in der App und in der CLI (`lib/gitflow.js`, `lib/testgate.js`):

- **Nie auf main.** Vor der ersten Änderung der KI in einem Repository, das auf seinem Haupt-Branch steht, bekommt sie einen neuen Branch, benannt nach deiner Anfrage und im Stil deiner anderen Branches. Nicht committete Änderungen kommen mit. Ist ein anderer Branch aktiv, bleibt sie dort. Sag „arbeite direkt auf main“, dann ändert sie Dateien in diesem Chat dort, bis du einen Branch verlangst; „committe das auf main“ gilt nur für diese eine Nachricht. Oder schalte die Regel unter **Einstellungen → Allgemein** aus.
- **Jederzeit umbenennen.** Der Branch steht im Nachrichtenfeld: Klick darauf, um ihn umzubenennen oder zu einem anderen zu wechseln. Vor einem Push oder Pull Request muss die KI ihm selbst einen passenden Namen geben (`rename_branch`).
- **Erst die ganze Testsuite.** `git commit` und Pull Requests warten, bis die gesamte Suite (`npm test`, `pytest`, `cargo test`…) mit genau diesem Inhalt bestanden hat. Eine einzelne Testdatei oder ein Lauf vor der letzten Änderung zählt nicht. Schlägt sie aus einem anderen Grund fehl, fragt die KI dich, und „trotzdem committen“ lässt es durch.
- **Dann fragt sie dich.** Nach einer Arbeit, die ein Repository mit Remote geändert hat: Pull Request öffnen, nur committen oder nicht jetzt.
- **Dann wartet sie auf CI.** Nach einem Push, einem Pull Request oder einem Merge wartet die KI von selbst auf die Prüfungen, bevor sie fertig ist, bei GitHub, GitLab und Gitea. Die Zeile über dem Nachrichtenfeld zeigt, wie viele erledigt sind; **Nicht Mehr Warten**, eine Nachricht von dir oder „warte nicht auf CI“ beendet das Warten, ebenso eine Stunde. Eine fehlgeschlagene Prüfung kommt mit dem Ende ihres Logs. Wurde eine Prüfung ohne Fehler gestoppt, zum Beispiel weil nie ein macOS-Rechner kam, sieht sich die KI die Ursache an und startet sie einmal neu. Stoppt sie wieder oder hat ein Mensch sie gestoppt, steht in der Antwort, warum es kein Ergebnis gibt, was die KI getan hat und was du jetzt tun kannst. Bei einem Projekt ohne CI wird nicht gewartet (`lib/ciwait.js`, `public/ciresult.js`).

Deine eigenen Commits und Pushes werden nie aufgehalten.

---

← [Versteckte Plugins](plugins.md) · [Alle Seiten](README.md) · [Berechtigungen und Sicherheit](permissions.md) →
