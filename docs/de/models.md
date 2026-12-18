<p align="center">
  <a href="../zh-CN/models.md">中文（简体）</a> |
  <a href="../en/models.md">English</a> |
  <a href="../fr/models.md">Français</a> |
  <a href="../de/models.md">Deutsch</a> |
  <a href="../id/models.md">Bahasa Indonesia</a> |
  <a href="../ja/models.md">日本語</a> |
  <a href="../ko/models.md">한국어</a> |
  <a href="../pt/models.md">Português</a> |
  <a href="../ru/models.md">Русский</a> |
  <a href="../es/models.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Modelle und Anbieter

Lokale Ollama-Modelle, andere Modellserver auf diesem PC, 36 Cloud-Anbieter, Preise, Denkaufwand und was Comedy Harness tut, damit kleine lokale Modelle Werkzeuge nutzen können.

**Auf dieser Seite:** [Modellanbieter](#model-providers) · [Modellserver und Preise](#model-servers-and-prices) · [Denkaufwand bei Cloud-Modellen](#thinking-effort-for-cloud-models) · [Das Kontextfenster lokaler Modelle richtet sich nach diesem PC](#context-window-for-local-models-follows-this-pc) · [Werkzeugaufrufe mit lokalen Modellen](#tool-calling-with-local-models) · [Kleine Modelle: robuste Aufrufe, bei der Sache bleiben, ehrlich abschließen](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## Modellanbieter

Wähle unter **Einstellungen → Modelle & Schlüssel** einen Anbieter, füge seinen Schlüssel ein, und seine Modelle erscheinen in der Modellauswahl. Schlüssel werden nur in der `settings.json` dieses Computers gespeichert, vom lokalen Server hinzugefügt (die Seite sieht sie nie) und nur an diesen Anbieter gesendet. Unter Windows sind sie **im Ruhezustand verschlüsselt**, und zwar mit deinem Windows-Konto (DPAPI, `lib/secrets.js`): API-Schlüssel, Schlüssel für die Websuche und die Tokens in der Umgebung und den Headern von MCP-Servern. Nur dein Windows-Konto auf diesem PC kann sie wieder lesen, sodass eine kopierte `settings.json` keine brauchbaren Schlüssel enthält (auf einem anderen PC oder Konto gelten sie als fehlend: füge sie erneut ein). Früher gespeicherte Schlüssel werden beim nächsten Start verschlüsselt.

| API-Stil | Anbieter |
|---|---|
| OpenAI-kompatibel | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot (+CN), Kimi For Coding, Z.AI (+Coding CN), Qwen Token Plan (3 Regionen), Xiaomi MiMo (+3 Token-Pläne), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen und Go, Cloudflare Workers AI und AI Gateway, Azure OpenAI, Custom |
| Anthropic Messages | Anthropic (Claude), MiniMax (+CN) |
| OpenAI Responses | Meta (Llama) |

Die Basis-URLs von Cloudflare und Azure enthalten einen `{PLACEHOLDER}` (Konto-ID, Gateway-ID oder Ressourcenname), den du ausfüllst. Abos, bei denen man sich nur in ihren eigenen Apps anmelden kann (GitHub Copilot, ChatGPT/Codex, Radius), sind nicht enthalten.

**Das Modellmenü** hat oben die Gruppe **Zuletzt verwendet**: die letzten 5 Modelle, die dir geantwortet haben (nur auswählen zählt nicht; `recentModels` in `settings.json`). Sie erscheint, sobald es mehr als 6 Modelle zum Durchblättern gibt, und verschwindet, solange du filterst, sodass eine Suche jedes Modell nur einmal auflistet. Ein **Auto Router** (`router:auto`, `--model router:auto` in der CLI) wählt für jeden Durchgang ein Modell danach, was der Durchgang braucht: Bilder oder Video, Werkzeuge und Programmieren, Länge der Nachricht, kurze Fragen und ein lokales Ollama-Modell, wenn du offline bist; Folge-Werkzeugaufrufe in einem Durchgang bleiben bei dem Modell, das ihn begonnen hat. Deine eigenen Regeln kommen in `virtualModels` (`lib/router.js`). Die Modellschaltfläche zeigt, wohin Auto den letzten Durchgang geschickt hat (`→ <model>`), und ihr Tooltip sagt, warum. Das x neben einem zuletzt verwendeten Modell nimmt es aus der Liste, **Löschen** leert die Liste, und ein Rechtsklick auf ein Modell heftet es oben an (`pinnedModels`). Die Nadel ist nur dort zu sehen, und ein Klick darauf löst das Modell wieder.

<a id="model-servers-and-prices"></a>

## Modellserver und Preise

Alles in Einstellungen → Modelle & Schlüssel. Nichts davon lädt von selbst etwas herunter.

- **Modellserver auf diesem PC** (`lib/localengines.js`, **Modellserver auf diesem PC…**). Neben Ollama werden LM Studio (Port 1234), `llama-server` und der `llama serve`-Router von llama.cpp (8080, 9931) und vLLM (8000) an ihren üblichen Ports gefunden, und **Server hinzufügen** nimmt jeden anderen OpenAI-kompatiblen Server auf diesem PC über seine Adresse auf. Es werden nur die eigenen Adressen dieses PCs (127.0.0.1, localhost, ::1) probiert; im Netzwerk wird nichts gescannt. Ihre Modelle erscheinen im Modellmenü mit ihrem Kontextfenster und dem, was sie können, und **Laden** / **Entladen** funktionieren, wo der Server sie hat. `GET /api/local-engines`, `POST /api/local-engines/load` und `/unload`. Strata wird ebenfalls erkannt, und **Strata auf diesem PC** listet seine gespeicherten Profile zum Hinzufügen. Ein Server mit **Beim Öffnen von Comedy Harness starten** startet von selbst, wenn die App öffnet und auf seinem Port nichts antwortet, wie Ollama, und stoppt innerhalb von 5 Sekunden, wenn die App schließt (nur was Comedy Harness gestartet hat, auch Ollama; ein selbst gestarteter Server bleibt): Strata über `strata runtime start --profile <profile>`, LM Studio über `lms server start`, jeder andere Server mit dem Befehl, der ihn gestartet hat (oder dem Startbefehl, der beim Hinzufügen eingegeben wurde) (`lib/serverstart.js`). Jeder Server heißt nach der App, die ihn betreibt (Strata, Jan, KoboldCpp, LM Studio…), erkannt am Programm auf seinem Port und an den Programmen, die es gestartet haben; die Engine darin (llama.cpp, vLLM) steht unter dem Namen (`lib/serverapps.js`).
- **Bei einem Anbieter anmelden** (`lib/provideroauth.js`, **Bei einem Anbieter anmelden…**; `/login` und `/logout` im Terminal-Chat). Für einen Anbieter, der OAuth-Anmeldung statt (oder neben) eines API-Schlüssels anbietet. Comedy Harness hat keine eigene OAuth-App: Du registrierst bei dem Anbieter eine und gibst ihre Client-ID, Adressen und Scopes ein. Die Anmeldung läuft in deinem Browser (PKCE) oder mit einem Code, den du auf der Seite des Anbieters eingibst; die Tokens werden in `settings.json` versiegelt und erneuern sich von selbst.
- **Preise & Ausgaben…** (`lib/modelcatalog.js`). **Modelldetails von models.dev aktuell halten** (standardmäßig an; die App fragt beim Start danach, sodass ein Server für sich allein dafür nie online geht) liest Kontextfenster, Preise pro Million Tokens und neue Modelle höchstens einmal am Tag von models.dev und hält sie in `models-catalog.json`; die in diese Version eingebaute Liste ist der Rückfall, auch offline, und dein eigenes `modelPricing` gewinnt. `/cost` nutzt diese Preise für eine Schätzung, wenn der Anbieter die Kosten nicht meldet. Dasselbe Fenster hat die Ausgabenlimits.

<a id="thinking-effort-for-cloud-models"></a>

## Denkaufwand bei Cloud-Modellen

- **Aufwand** (Aus, Auto, Niedrig, Mittel, Hoch im Modellmenü, oder `/think`) wirkt jetzt bei Cloud-Modellen, die denken, nicht nur bei lokalen: Anthropic bekommt ein Denkbudget (sein Denken wird mit jeder Antwort zurückgeschickt, wie es die API bei Werkzeugnutzung braucht), die Responses-API `reasoning.effort`, OpenRouter seine Einstellung `reasoning`, Gemini und andere Chat-Completions-Anbieter `reasoning_effort` (Aus schaltet es aus, wo der Anbieter das erlaubt). Ein Modell, das die Einstellung ablehnt, wird ohne sie noch einmal gefragt, und das Menü sagt dann, dass es keine Denksteuerung hat. Titel und Zusammenfassungen nutzen den Standard des Anbieters.
- Die Übertragungsformate liegen in `public/wire.js`, gemeinsam von der App und der CLI genutzt.

<a id="context-window-for-local-models-follows-this-pc"></a>

## Das Kontextfenster lokaler Modelle richtet sich nach diesem PC

Ollama wählt ein Standardfenster nach dem Speicher der GPU (4k unter 24 GiB), und die Ollama-App hat einen Schieberegler dafür. Comedy Harness fragt Ollama, statt diese Zahl zu übernehmen, die für Agentenarbeit zu klein ist (ein Durchgang beginnt bei etwa 5k): `lib/ollamactx.js` liest das eigene Limit und die Größe jedes Modells (`/api/show`, `/api/tags`), was ein Token Kontext in seinem KV-Cache kostet (16 KiB bei gemma4:e4b, passend zu den Größen, die Ollama protokolliert) und die GPU, die Ollama erkannt hat (sein Serverprotokoll; `nvidia-smi` als Rückfall). Ein Modell, das mit Luft auf die GPU passt, bekommt das Fenster, das dort passt (bis zu seinem eigenen Limit, höchstens 256k); eines, das die GPU füllt, läuft ohnehin teilweise auf der CPU und bekommt, was in den RAM passt, höchstens 32k; nie unter 16k. Eine größere Zahl, die in Ollamas eigenen Einstellungen gesetzt ist, wird befolgt. Das Fenster wächst weiterhin mit dem Chat, ausgehend vom Schieberegler in den Einstellungen. Einstellungen → Modelle & Schlüssel zeigt die GPU, den RAM und das Fenster jedes Modells; `GET /api/ollama/limits` hat die Zahlen. Auf der 6-GiB-Laptop-GPU ergibt das 32k für jedes installierte Modell (wie bisher), und die eigenen Limits der Modelle werden jetzt beachtet.

<a id="tool-calling-with-local-models"></a>

## Werkzeugaufrufe mit lokalen Modellen

Warum manche lokalen Modelle auf „bau mir eine App“ mit einer Anleitung statt mit ihren Werkzeugen antworteten und was Comedy Harness jetzt dagegen tut. Der Agentencode von OpenCode Desktop wurde mit Reverse Engineer Anything gelesen: REA öffnete `opencode-cli.exe`, das mitgelieferte JavaScript wurde aus seinem `.bun`-Abschnitt geholt, und der JavaScript-Analysator von REA kartierte die Module. Die eigenen Anfragen von Comedy Harness wurden mitgeschnitten und den Modellen noch einmal vorgespielt, um jede Idee zu testen.

- **Ein kurzer Prompt für lokale Modelle.** OpenCode baut seinen Systemprompt aus einer kurzen Basis plus einer Zeile Anleitung für jedes angebotene Werkzeug. Comedy Harness schickte lokalen Modellen bei jedem Agentendurchgang etwa 12 KB Regeln (Tonmarken, Wortspiele, Witze, Antwortstil …). An qwen2.5-coder:7b zurückgespielt, bekam dieser Prompt viermal von vier eine Anleitung. Ein kurzer Agentenprompt bekam Werkzeugaufrufe, und in der App schrieb dasselbe Modell dann die Dateien und führte sie aus. Lokale Modelle im Agent-, Goal-, Boost- und Plan-Modus bekommen jetzt den kurzen Prompt. Die Anleitungen kehren bei den Durchgängen zurück, die sie brauchen (eine Tonmarke, ein Wortspiel, ein Witz), und die Notizen der versteckten Plugins gehen weiterhin neben jede Nachricht.
- **Ein kleiner Startsatz an Werkzeugen** für jedes Modell (seit 2026-11-20, siehe „Werkzeuge und Anleitungen bei Bedarf“ unten): Die Alltagswerkzeuge sind geladen, und der Rest lädt, wenn das Modell sie beim Namen aufruft oder mit `find_tool` findet. Frühere Chats schlägt das Harness selbst nach.
- **Das Kontextfenster wächst mit dem Prompt.** Ollama verwirft stillschweigend den Anfang eines Prompts, der nicht in `num_ctx` passt, und am Anfang stehen die Anweisungen und Werkzeuge. Ein Agentendurchgang beginnt schon bei etwa 5k Tokens, sodass die alten festen 8k nach ein paar Dateischreibvorgängen voll waren. Das Fenster wächst jetzt in 8k-Schritten, bis zu dem, was das Modell unterstützt (von Ollama gelesen, wie OpenCode es tut) und 32k, oder mehr, wenn die Einstellungen es verlangen. Innerhalb eines Chats schrumpft es nie, weil jede Änderung das Modell neu lädt. Die Token-Anzeige zeigt das echte Limit.
- **Reparatur von Werkzeugaufrufen** (OpenCodes typisierte, wiederholbare Werkzeugfehler), in `public/toolrepair.js`:
  - Aufrufe unter den Namen anderer Harnesses (`bash`, `read`, `write`, `edit`, `grep`, `ls` …) oder Argumentnamen (`filePath`, `oldString`, `cmd`) werden auf die Werkzeuge von Comedy Harness abgebildet, und als Text gesendete Zahlen oder Wahrheitswerte werden korrigiert.
  - Alles, was noch falsch ist, geht als Fehler an das Modell zurück, den es beheben kann: „Tool 'x' not found. Available tools: …“ oder „Invalid parameters for tool 'x': missing …“.
  - Als Text geschriebene Werkzeugaufrufe (JSON in der Antwort) werden unter diesen Namen ebenfalls erkannt.
- **Wiederholungswächter** (OpenCodes „Doom-Loop“-Prüfung): Eine exakte Wiederholung des Aufrufs, der gerade fehlgeschlagen ist, wird nicht noch einmal ausgeführt. Das Modell bekommt den früheren Fehler und soll etwas ändern. Denselben Befehl nach der Korrektur einer Datei erneut auszuführen ist ein anderer Aufruf und läuft.
- **Wiederholungserinnerung** (die von DeepSeek Harness): Derselbe Aufruf, der gerade funktioniert hat und direkt noch einmal gemacht wird, bekommt eine Erinnerung, das schon vorhandene Ergebnis zu nutzen; ein rein lesender Aufruf wird kein drittes Mal ausgeführt.
- **Als Text geschriebene Aufrufe** werden ausgeführt: ein JSON-Werkzeugaufruf in der Antwort oder ein nacktes `find_guide honest-testing` / `read_file(calc.js)` (nur Nachschlagewerkzeuge, damit nie ein Satz als Befehl ausgeführt wird). Das funktioniert auch in der CLI.

Die Terminal-CLI macht dasselbe: das Fenster in der Größe des Prompts, Werkzeugreparatur, den Wiederholungswächter und einen kurzen Prompt für lokale Modelle.

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## Kleine Modelle: robuste Aufrufe, bei der Sache bleiben, ehrlich abschließen

Was ein 4B–8B-Modell (gemma4:e4b, qwen2.5-coder:7b) falsch macht und was das Harness dagegen tut, für jedes Modell (`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`):

- **Kaputte Werkzeugaufrufe werden repariert, nicht abgelehnt.** Vor dem Parsen: Kommas am Ende, Kommentare, einfache Anführungszeichen, Schlüssel ohne Anführungszeichen, `True`/`None`, rohe Zeilenumbrüche in Zeichenketten, Windows-Pfade mit einfachen Backslashes, nicht maskierte Anführungszeichen in Zeichenketten sowie fehlende schließende Anführungszeichen und Klammern. Auch Typen werden korrigiert: `"a.js, b.js"` wird zu einer Liste, eine Liste von Zeilen wird zu Text, eine als Objekt gesendete `package.json` wird als JSON geschrieben, `"12-14"` wird zu 12, eine einzelne Änderung wird zu einer Liste mit einem Eintrag. Ein als Text geschriebener Aufruf läuft (JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). Kann er trotzdem nicht laufen, ist der Fehler eine Zeile mit dem genauen Aufruf: `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **Der PC, wie er ist.** `run_command` nutzt Windows PowerShell 5.1, das kein `&&` hat; `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep` werden umgeschrieben (und das Ergebnis sagt, wie es lief). Der Prompt nennt, was installiert ist (Node, npm, git; kein Python). Ein fehlendes Paket bekommt einen schlichten nächsten Schritt („installiere chalk; der Nutzer wird zuerst gefragt; dann führe es erneut aus“), eine fehlende lokale Datei wird von einem fehlenden Paket unterschieden, und die Store-Meldung „Python was not found“ von Windows wird erklärt. Ein Pfad, den es nicht gibt, bekommt „Did you mean src/utils.js?“.
- **Arbeitsgedächtnis vs. Notizblock.** Die Aufgabe des Nutzers, was dieser Durchgang getan hat und was noch offen ist, werden bei jeder Anfrage hinter das letzte Werkzeugergebnis geheftet, wo die Nähe hilft. Ältere lange Werkzeugergebnisse werden zu einzeiligen Spuren (`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`), die letzten paar (4 bei einem lokalen Modell, 10 bei einem Cloud-Modell) bleiben vollständig, und eine Datei, die vor einer späteren Änderung gelesen wurde, wird als veraltet markiert. Der Chat auf dem Bildschirm behält alles.
- **Schleifen werden gestoppt, bevor sie laufen.** Ein identischer Aufruf, der in diesem Durchgang schon fehlgeschlagen ist, bekommt `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` Derselbe Versuch in anderen Worten (derselbe `old_string`, derselbe Befehl) wird nach zwei Fehlschlägen gestoppt, und drei Fehlschläge in Folge bringen „hör auf zu raten, sieh zuerst nach“. Eine erfolgreiche Änderung oder ein erfolgreicher Befehl setzt das zurück, sodass ein erneutes Ausführen der Tests nach einer Korrektur immer funktioniert.
- **Den Ansatz wechseln.** Jede KI wird angewiesen: Scheitert ein Vorgehen nach fairem Versuch weiterhin oder kommt falsch heraus (ein Fehler, der immer wiederkehrt, oder ein Ergebnis, das sie geprüft und als falsch befunden hat), hört sie auf, es zu wiederholen, wechselt zu einem zuverlässigeren Weg und sagt in einer Zeile, warum. Ein Bild, dessen SVG-Verläufe oder -Filter nicht gerendert werden, wird zum Beispiel in HTML/CSS neu gemacht. Eine Kurzfassung der Regel geht an kleine lokale Modelle (`SWITCH_RULE` in `public/textrules.js`). App und CLI.
- **Werkzeugmodus erzwingen.** Eine Antwort ohne Werkzeugaufruf, während die Aufgabe noch offen ist, bekommt einen SYSTEM-Anstoß, statt den Durchgang zu beenden: ein angekündigter, aber nicht ausgeführter Schritt („Ich führe jetzt die Tests aus“), ein für den Nutzer ausgeschriebener Befehl, eine Entschuldigung nach einem Fehler, offene Schritte der Aufgabenliste, „alle Tests bestehen“ direkt nach einem fehlgeschlagenen Lauf oder erfundene Werkzeugergebnisse als Text. Bis zu drei solcher Anstöße, insgesamt sechs pro Durchgang.
- **Geprüft vor „fertig“.** Wenn sich Code geändert hat, sucht das Harness nach einer umbenannten Funktion, die irgendwo im Projekt noch unter ihrem alten Namen verwendet wird (`main.js:1: const { getTotal } = …`), und verlangt, diese Stellen zu aktualisieren, und verlangt, die Prüfung des Projekts auszuführen, wenn seit der letzten Änderung nichts lief (`npm test`, `node main.js`, `python -m pytest`). Ist die Arbeit noch kaputt, wenn die Anstöße aufgebraucht sind, endet die Antwort mit einem schlichten Hinweis: „Not finished: getTotal was renamed to computeTotal, but it is still used in main.js:1.“
- **Installationen laufen über den Download-Wächter, nicht über den Chat.** Bei eingeschaltetem Wächter (dem Standard) wird jedem Modell gesagt, den Installationsbefehl auszuführen, wenn die Aufgabe ihn braucht: Comedy Harness hält an und fragt den Nutzer mit dem genauen Befehl, und bei „nein“ hört das Modell auf und sagt, was fehlt. (Mit der zusätzlichen Anweisung „frag zuerst“ fragte gemma4:e4b im Chat und hörte auf, also zwei Fragen für einen Download.) Bei ausgeschaltetem Wächter fragen Modelle zuerst mit `ask_user`.
- **Kein Schummeln durch Löschen der Funktion.** Ein Paket, das nur als ES-Modul vorliegt und mit `require()` geladen wird (chalk 6: `chalk.green is not a function`), bekommt die genaue Korrektur (`require('chalk').default`) und „entferne nicht den Code, der es nutzt“. Eine Änderung, die ein importiertes Paket ungenutzt lässt, obwohl es vorher genutzt wurde, sagt das in ihrem Ergebnis („chalk is still imported but no longer used… put it back and fix the real cause“).
- **Einrückung.** `read_file` gibt vor jeder Zeile `    7  ` aus, und kleine Modelle zählen diese Leerzeichen als Einrückung. Änderungen setzen jede Zeile mit der eigenen Einrückung der Datei wieder ein (Zeile für Zeile, auch wenn das Modell den Block flachgedrückt hat), auch bei Änderungen über Zeilenbereiche.
- Antworten werden von den eigenen Notizen des Harness bereinigt, wenn ein Modell sie zurückkopiert.
- **Dateien, die du nennst, sind deine Dateien.** Eine Nachricht, die eine Datei im Arbeitsordner nennt (`fix math.js`), bekommt einen Hinweis, wo sie liegt, dass es eine Datei des Projekts und keine Bibliothek, kein Paket und keine Website ist und dass man sie lesen soll; die Nachschlage-Suche im Web nach einem unbekannten Wort überspringt sie. gemma4:e4b suchte einmal im Web nach der Bibliothek „math.js“, statt die `math.js` des Projekts zu öffnen. App und CLI.
- **Ein Dateimuster als Suche.** `search_files` mit `*.js` (oder `**/*.ts`) als Muster listet diese Dateien nach Namen auf; früher suchte es den Text „*.js“ in Dateien, und eine Automatisierung meldete „no .js files“ neben `math.js`. Globs mit Ordnerteil (`src/*.ts`, `**/*.ts`) passen jetzt auch unter Windows.
- Die Aufgabennotiz, die unter die Werkzeugergebnisse eines Helfers geheftet wird, zitiert nur die erste Zeile seines Auftrags: Ganz zitiert, wurde nach einer einzeiligen Datei die Checkliste des Prüfers für den Inhalt der Datei gehalten.

---

← [Agenten und Modi](agents.md) · [Alle Seiten](README.md) · [Eingebaute Werkzeuge](tools.md) →
