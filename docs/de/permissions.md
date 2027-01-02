<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Berechtigungen und Sicherheit

Was die KI ohne Nachfrage tun darf, die harten Grenzen des Servers, die Sandbox, deine eigenen Regeln, einem Projektordner vertrauen und die eigene Sicherheit der Desktop-App.

**Inhalt:** [Berechtigungen: harte Grenzen, die Sandbox und deine eigenen Regeln](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [Einem Projektordner vertrauen](#trusting-a-project-folder) · [Vom Handy aus freigeben](#approve-from-your-phone) · [Sicherheit der Desktop-App](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## Berechtigungen: harte Grenzen, die Sandbox und deine eigenen Regeln

Die Freigabekarten fragen, bevor ein Werkzeug läuft; diese Grenzen gelten, egal was verlangt oder freigegeben wurde, auf dem Server, gleichermaßen für die App, Helfer, Automatisierungen, den Tab „Terminals“ und die CLI (`lib/accessrules.js` `toolLimits`, `public/permrules.js`):

- **Was in Comedy Harness bleibt, fragt niemanden**, weil es auf deinem PC nichts ändert: der Browser-Tab, das Gedächtnis, die Automatisierungen (nur das Löschen fragt), Helfer, Code in der geschlossenen Box und ein neues Bild, ein neuer Ton oder ein neues Dokument im eigenen Ordner. **Immer Fragen** fragt trotzdem. Was immer fragt, egal was du gewählt hast: ein Werkzeug, das eine KI gemacht hat, Kaufen, Senden oder Löschen auf einer Website, eine Einstellung ändern, einen Chat löschen und Downloads. Berechtigungen, die Sandbox, Schlüssel und Serveradressen ändert die KI nie, auch nicht mit deinem OK.
- **Berechtigungsregeln** (Berechtigungs-Pille → Freigabe- & Sperrlisten, für alles oder pro Projekt), eine pro Zeile: `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)` (fragt auch im Turbo-Modus), `allow run_command(npm test)` (läuft ohne Nachfrage), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. Das Muster wird je nach Werkzeug gegen den Befehl, den Dateipfad (relativ zum Projekt oder vollständig), die Adresse oder die Suche geprüft. Deny schlägt ask, ask schlägt allow; Downloads fragen weiterhin, und ein allow hebt nie die Sandbox oder die Sperrliste auf.
- **Die Befehls-Sperrliste blockiert immer**, freigegeben oder nicht, und passt auf ganze Wendungen: `format` stoppt `format D:`, aber nicht `git log --format` oder `Format-Table`.
- **Die Sandbox ist jetzt echt** (früher verhielt sie sich genau wie Workspace). Dateien außerhalb des Arbeitsordners werden weder gelesen noch geschrieben (Ordner, die du dem Chat hinzugefügt hast, können weiterhin gelesen werden); Befehle dürfen keine Pfade außerhalb nennen (Windows und installierte Programme sind in Ordnung), nicht mit `..` hinausklettern, nicht an den Home-Ordner heran, nicht als Administrator laufen und nicht die Registrierung, Dienste, geplante Aufgaben, die Firewall oder Windows Defender ändern; und sie laufen ohne die API-Schlüssel, Tokens und Passwörter in der Umgebung von Comedy Harness. Dateien, die wie Geheimnisse aussehen (`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json` …; `.env.example` und öffentliche Schlüssel sind in Ordnung), werden von der KI in dieser Voreinstellung weder gelesen noch geschrieben. Der Download-Wächter fragt weiterhin.
- **Die eigene Sandbox des Betriebssystems obendrauf** (Einstellungen → Berechtigungen → Sandbox des Betriebssystems; `lib/sandbox.js`). Unter Windows laufen Befehle der Voreinstellung Sandbox als eigener lokaler Benutzer, `ComedySandbox`, mit wenigen Rechten: Er erreicht nur die Projektordner, die ihm gegeben wurden, bekommt die geheimen Dateien des Projekts verweigert und kann deine eigenen Dateien nicht lesen. Ihn anzulegen braucht einmal Administratorrechte (**Einrichten (Administrator)**: Du beantwortest die UAC-Abfrage von Windows; sein Zufallspasswort wird mit DPAPI versiegelt), was zugleich die Betriebssystem-Sandbox einschaltet (Entfernen schaltet sie aus); ein Hinweis unter der Einstellung sagt, was sich ändert, wenn sie an ist, und **Testen** prüft, dass ein Befehl darin deinen Home-Ordner nicht lesen kann. In PowerShell erscheint das Projekt als Laufwerk `ComedyWork:\` (PowerShell darf als dieser Benutzer die Ordner über dem Projekt, die dir gehören, nicht ansehen). Das Netzwerk blockiert sie unter Windows nicht. Unter Linux ist es bubblewrap (das System schreibgeschützt, der Home-Ordner verborgen bis auf Toolchains wie nvm oder cargo, nur das Projekt beschreibbar, geheime Dateien verborgen, kein Netzwerk, wenn Internet auf Aus steht); unter macOS sandbox-exec mit demselben Profil. `comedy sandbox install|uninstall|test` tut im Terminal dasselbe.
- **Geheimnisse in Befehlen** außerhalb der Voreinstellung Sandbox (Einstellungen → Berechtigungen): durchgereicht (der Standard), maskiert (die Variable ist da, ihr Wert ist ein Platzhalter) oder entfernt. Ein Proxy, der maskierte Werte für ausgewählte Websites wieder einsetzt, bleibt absichtlich außen vor: Für HTTPS bräuchte er ein Stammzertifikat, dem jedes Programm vertraut (eine Systemänderung), und er würde Comedy Harness erlauben, den gesamten Verkehr dieser Programme zu lesen.
- **Internet Aus ist wirklich aus** für die Web-Werkzeuge der KI (der Server lehnt sie ebenfalls ab), und **Einige Websites** fragt bei jeder anderen Website.
- **Die Web-Werkzeuge der KI öffnen nie Comedy Harness selbst** (seine API führt Befehle aus und hält deine Chats), und auch keine Link-Local- oder Cloud-Metadaten-Adressen, auch nicht über Weiterleitungen. Lokale Server, die die KI gestartet hat (`localhost:3000`), öffnen sich weiterhin. Jeder API-Aufruf braucht den eigenen Header der App, auch lesende, sodass eine Seite oder ein Programm, das nur die Adresse kennt, keine Chats lesen kann.
- **Mehr Downloads werden erkannt**: `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, alles, was in eine Shell geleitet wird (`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module` und ein `.js`/`.py`/`.sh`-Skript, das Pakete installiert oder etwas speichert, das es abgerufen hat.

<a id="trusting-a-project-folder"></a>

## Einem Projektordner vertrauen

Die eigene Einrichtung eines Ordners (`.mcp.json`-Server, `.comedy/hooks.json`, Projekterweiterungen, die `!command`-Zeilen einer Fähigkeit, `.comedy/launch.json`, Projektregeln) kann Befehle auf deinem PC ausführen, deshalb wird sie erst geladen, wenn du dem Ordner vertraust (`lib/trust.js`). Ein Ordner in deiner Projektliste oder einer, dessen Einträge du schon freigegeben hast, gilt als vertrauenswürdig.

- **Vier Zustände:** vertraut (in `trust.json` im Datenordner gespeichert), Sitzung (bis zum Neustart), eingeschränkt (nur lesen: keine Projekteinrichtung, keine Dateischreibvorgänge oder Befehle in diesem Ordner) und nicht vertraut (noch nicht entschieden).
- **Terminal-CLI:** Beim ersten Öffnen eines unbekannten Ordners listet sie auf, was der Ordner enthält, und fragt `[y]es permanently / [s]ession only / [r]estricted read-only`. `--trust` sagt vorab ja. `comedy trust [path]` vertraut einem Ordner, und `comedy trust list`, `status`, `session`, `restrict` und `revoke` (jeweils mit optionalem Pfad) verwalten die Liste.
- **Server:** `GET /api/trust?workspace=<folder>` sagt, ob der Ordner `needsPrompt`, und `POST /api/trust` (`workspace`, `state` oder `action: "revoke"`) setzt es.
- **App:** Die erste Nachricht in einem solchen Ordner fragt: **Dauerhaft Vertrauen**, **Vertrauen, Bis die App Geschlossen Wird** oder **Eingeschränkt (nur lesen)**. Einstellungen → Berechtigungen → **Vertrauenswürdige Ordner…** listet sie mit **Vertrauen Widerrufen** auf.
- **Gespeicherte Schlüssel.** `GET /api/keyring/status` sagt, ob Schlüssel auf diesem System versiegelt werden können; falls nicht, enthält es eine `warning` (zum Beispiel bleiben Schlüssel mit `COMEDY_PLAIN_KEYS=1` im Klartext in `settings.json`), die Einstellungen → Modelle & Schlüssel anzeigt.

<a id="approve-from-your-phone"></a>

## Vom Handy aus freigeben

Standardmäßig aus (Einstellungen → Berechtigungen → **Vom Handy aus Freigeben**); beim Einschalten wird ein Port in deinem Heimnetz geöffnet (`lib/phone.js`, `lib/phonealerts.js`). Kein Konto, und nichts läuft über das Internet.

- **Einmal koppeln:** Scanne den QR-Code oder öffne die Adresse auf dem Handy und gib den 6-stelligen Code ein. Solange die Seite offen ist, zeigt sie die Anfragen der KI mit **Erlauben** und **Ablehnen** und den Chat, aus dem sie kommen. Fragen der KI an dich bleiben in der App. Koppelst du dasselbe Handy noch einmal, bleibt es bei einem Eintrag. In den Einstellungen kannst du es umbenennen, und **Diese Kopplung Vergessen** auf dem Handy nimmt es auch aus der Liste deines PCs.
- **Benachrichtigungen (Android):** Ein Browser kann keine Benachrichtigungen aus einem Heimnetz anzeigen, deshalb übernimmt das die kostenlose Open-Source-App [ntfy](https://ntfy.sh), ohne Konto. Die Seite auf dem Handy zeigt die zwei Schritte: App installieren, dann **ntfy Verbinden** antippen. Ab dann ist jede Anfrage eine Benachrichtigung mit **Erlauben** und **Ablehnen**, direkt von deinem PC an das Handy, und sie verschwindet, sobald sie irgendwo beantwortet ist.
- **Wenn keine kommt:** Die Einstellungen zeigen für jedes Handy, ob Benachrichtigungen an sind, und die Seite auf dem Handy kann eine Testbenachrichtigung senden. Lass ntfy im Hintergrund laufen (manche Handys legen Apps schlafen) und tippe erneut auf **ntfy Verbinden**, wenn dein PC eine neue Adresse bekommen hat.
- **Auf iPhone und iPad** kann ntfy keine Benachrichtigungen direkt von einem PC empfangen, deshalb erscheinen Anfragen nur, solange die Seite offen ist.
- **Nur im selben WLAN**, außer du nutzt eine App für private Netze wie Tailscale. Die Verbindung ist einfaches HTTP: Nutze sie zu Hause, nicht im öffentlichen WLAN.
- **Comedy Chat auf Deinem Handy** ist ein eigener Schalter mit eigenen Codes: Damit kann die [Android-App](install.md#comedy-chat-the-android-app) die Modelle auf deinem PC nutzen und sonst nichts. Ein Handy, das für das eine gekoppelt ist, kann das andere nicht.

<a id="desktop-app"></a>

## Sicherheit der Desktop-App

- Die Seite spricht mit dem Fenster über eine kleine Preload-Brücke (`electron/preload.cjs`: Fensterschaltflächen, die Ordnerauswahl), von der geprüft wird, dass sie von der eigenen Seite der App kommt; früher sendete sie Konsolenmeldungen, die auch jeder andere Frame auf der Seite schreiben konnte.
- Eine Content-Security-Policy: Skripte nur von Comedy Harness selbst, nichts wird von anderen Websites geholt oder dorthin gesendet, keine Plugins. HTML-Artefakte und MCP Apps öffnen sich in der Desktop-App über das eigene Schema `comedy-art://` der App (im Browser über die Vorschauadresse), einen anderen Origin mit eigener strenger Richtlinie.
- Das versteckte Fenster, das Seiten für die KI öffnet, hat seine eigene Sitzung im Arbeitsspeicher (nichts vom Speicher der App, Cookies sind beim Schließen weg), darf die Adresse von Comedy Harness nicht öffnen und bekommt weder Kamera noch Mikrofon noch Standort.
- **Die eigene Ordnerauswahl von Windows** in der Desktop-App.
- **Benachrichtigungen**: wenn eine Antwort fertig ist oder dein OK braucht, während das Fenster im Hintergrund ist (Einstellungen → Allgemein schaltet sie aus).
- Hintergrundaufgaben, die die KI gestartet hat (Entwicklungsserver, Beobachter), werden beendet, wenn Comedy Harness schließt; früher liefen sie weiter und hielten ihre Ports besetzt.

---

← [Umgebungen, Git und GitHub](git.md) · [Alle Seiten](README.md) · [Terminal-CLI und Befehle](cli.md) →
