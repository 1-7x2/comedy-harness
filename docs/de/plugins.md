<p align="center">
  <a href="../zh-CN/plugins.md">中文（简体）</a> |
  <a href="../en/plugins.md">English</a> |
  <a href="../fr/plugins.md">Français</a> |
  <a href="../de/plugins.md">Deutsch</a> |
  <a href="../id/plugins.md">Bahasa Indonesia</a> |
  <a href="../ja/plugins.md">日本語</a> |
  <a href="../ko/plugins.md">한국어</a> |
  <a href="../pt/plugins.md">Português</a> |
  <a href="../ru/plugins.md">Русский</a> |
  <a href="../es/plugins.md">Español</a>
</p>

[← Comedy Harness](../../README.de.md) · [Alle Seiten](README.md)

# Versteckte Plugins

Plugins ohne Schaltfläche oder Einstellung, die für jedes Modell arbeiten: eingebaute Bilderkennung, der Farbwähler, Videoframes, genaueres Hinsehen bei einem Video, Hören sowie Wortspiele und Witze.

**Auf dieser Seite:** [Verstecktes Plugin: eingebaute Bilderkennung](#hidden-plugin-built-in-vision) · [Verstecktes Plugin: der Farbwähler](#hidden-plugin-the-colour-picker) · [Versteckte Plugins: Videoframes und Bildnummern](#hidden-plugins-video-frames-and-picture-numbers) · [Verstecktes Plugin: genauer hinsehen bei einem Video](#hidden-plugin-looking-closer-at-a-video) · [Verstecktes Plugin: Hören](#hidden-plugin-hearing) · [Versteckte Plugins: Wortspiele und Witze](#hidden-plugins-wordplay-and-jokes)

<a id="hidden-plugin-built-in-vision"></a>

## Verstecktes Plugin: eingebaute Bilderkennung

Funktioniert für jede KI in Comedy Harness (lokale und Cloud-Modelle, jeder Modus, Helfer-Agenten und die Terminal-CLI), auf zwei Arten:

- **Modelle ohne eigene Bilderkennung:** Hängst du ein Bild an, sagt der Chip *Dieses Modell unterstützt keine Bilder. Stattdessen die eingebaute Bilderkennung von Comedy Harness verwenden? Sie ist nicht zu 100 % genau.* Sagst du ja, vermisst Comedy Harness jedes Bild dieses Chats anhand seiner Pixel; der vollständige Bericht (mit dem Farbbild: ein Buchstabe pro Stelle, der ihre Farbe nennt, `R` Rot, `B` Blau, `D` Schwarz, `W` Weiß …) reist mit dem Bild mit. Auch Screenshots von Browser, Vorschau, End-to-End-Tests und Bildschirm werden vermessen, damit blinde Modelle sie untersuchen können.
- **Modelle mit eigener Bilderkennung (stille doppelte Quelle):** läuft leise im Hintergrund ohne Warnung oder sichtbare Karte und gibt dem Modell sowohl das Rohbild als auch kompakte, pixelgenaue Messungen (exakte Abmessungen, exakte Hex-/RGB-Palette, Layout-Trennlinien, Textabstände/Zentrierung, WCAG-Kontrastverhältnisse, EXIF-/PNG-Metadaten, mehrstufige OCR mit Pixelrahmen, rekonstruierte Tabellen und exakte Pixel- und Text-Diffs beim Vergleich von Bildern). Auch Screenshots von Werkzeugen und Browser bekommen stille begleitende Messungen.

Jedes Modell mit Werkzeugen (mit oder ohne Bilderkennung, App oder CLI) kann außerdem `look_at_image` auf angehängte Bilder oder Bilddateien anwenden, um in eine `region` hineinzuzoomen (`"x,y,width,height"`, `"x 300-400, y 200-228"`, `"0%,0%,50%,50%"`, `"top half"`, `"top 20%"`), mit `find_text` automatisch auf Text zu zoomen, an `points` exakte Farben zu lesen, Abstände der Oberfläche zu prüfen (`show: "layout"`) oder zwei Bilder pixelweise zu vergleichen (`compare` / `show: "diff"`).

Die Messungen entstehen aus den nach JavaScript portierten Werkzeugen von EveryInk (`lib/vision/`, Node-Bordmittel plus der Bilddecoder von Windows und ein dauerhaft warmer OCR-Helfer):

- Bilddetails, DPI-/PNG-Metadaten, Licht, abgeschnittene Belichtung, Schärfe und Tiefenschärfe, EXIF (Kamera, Datum, Brennweite, Blende, Verschlusszeit, ISO, Vorhandensein von GPS);
- der Hintergrund (EveryInks Hintergrundscan und „Rethink“), der Rahmen des Hauptmotivs und räumliche 3×3-Zonen für Fotos;
- strukturelle Layout-Trennlinien (Aufteilungen in Kopfzeile/Seitenleiste/Fußzeile) und Flächen/Formen (einschließlich Pillen und umrandeter Rahmen) mit exakten inneren Textabständen und Zentrierungsversätzen;
- mehrstufige OCR (Standard, Pixel Boost, Farbkanal-Dunkelmodus, Adaptiver lokaler Kontrast, Scribble, Invertiert, Binarisiert) mit mehrsprachiger, CJK-/Kyrillisch-/Code-bewusster Bewertung, Zeilenrahmen, Hex-Farben für Vorder- und Hintergrund, WCAG-Kontrastbewertungen und rekonstruierten mehrspaltigen Tabellen;
- visueller Pixel- und Text-Diff über mehrere Bilder (Ähnlichkeit in %, geänderte Rahmen mit Farben von vorher→nachher, hinzugefügter/entfernter/geänderter Text);
- verfeinerte Farbpalette, das Farbbild (unten), auf Wunsch ein ASCII-Helligkeitsbild (`show: "ascii"`), Sobel-Umrisse, alles mit Pixellinealen, und exakte Farben an Punkten (die des Farbwählers, unten).

**Das Farbbild** (2026-12-09, die Idee des Nutzers): Jeder Buchstabe nennt von sich aus die Farbe seiner Stelle: `R` Rot, `O` Orange, `Y` Gelb, `G` Grün, `T` Türkis/Cyan, `B` Blau, `P` Violett, `M` Pink/Magenta, `C` Braun (Chocolate, weil `B` für Blau steht), `W` Weiß, `S` Grau (Silber, Schiefer), `D` Schwarz (Dark). Kleinbuchstaben sind ein dunklerer Ton derselben Farbe (`b` Marineblau, `r` Dunkelrot, `s` Dunkelgrau, `w` Hellgrau). Ein auf den Hintergrund gezeichnetes Detail (Text, eine Linie) gewinnt seine Stelle, wenn es 12 % davon bedeckt, sodass schwarzer Text auf Weiß als `WDWDW` gelesen wird. Die Legende gibt für jeden Buchstaben sein eigenes Hex in diesem Bild an. Die Karte *Was das Modell als Bild bekommt* zeigt die Buchstaben auf ihren Farben.

Die eingebaute Bilderkennung kann nicht erkennen, was ein Objekt, eine Person oder ein Tier ist, und die Berichte für blinde Modelle sagen das klar. Fragen zu Bildern bekommen außerdem gezielte Messzeilen direkt neben die Frage gelegt. Code: `lib/vision/`, `public/plugins/vision.js`. Den Text liest Windows oder macOS selbst; unter Linux ist es Tesseract, sobald du es installierst (`sudo apt install tesseract-ocr`). Unter Linux öffnen das Terminal und die Browser-Version JPEG- und WebP-Dateien mit ImageMagick, GTK oder ffmpeg, je nachdem, was da ist.

<a id="hidden-plugin-the-colour-picker"></a>

## Verstecktes Plugin: der Farbwähler

Kein Modell schätzt eine Farbe nach Augenmaß: `pick_color` (jedes Modell, App und CLI, `lib/vision/pick.js`) liest Farben aus den Pixeln, zuerst HEX und RGB und mit `formats: "all"` jedes andere Format (RGB %, 0-1, HSL, HSV/HSB, HWB, CMYK, OKLCH, OKLab, CIE Lab/LCH, dezimal, 0x, Android/Flutter-ARGB, SwiftUI, UIKit, Unity, xterm-256 und True Colour, nächster CSS-Name, WCAG-Kontrast). Gib `points` („x,y; x,y“), `find_text` (die Farbe eines Textes und worauf er sitzt), eine `region` an oder nichts für die Farbrollen des Bildes: Hintergrund, Flächen, bis zu drei Akzente, Text, was auf den Akzent gezeichnet ist, Verläufe und fertige CSS-Variablen.

Kompression wird herausgerechnet, denn ein JPEG macht aus einer Farbe viele:
- Ein Punkt wird über die flache Fläche gemessen, in der er sitzt (ein Zauberstab vom Punkt aus, nie über eine Kante hinweg), nicht an einem Pixel; die Antwort sagt, worauf er sitzt: eine exakte Farbe, Rauschen (wie viele Töne, wie weit auseinander), ein Verlauf (in welche Richtung), ein dünnes Detail (der Strich, auch von einem Punkt an seinem geglätteten Rand aus) oder eine Kante (zu welcher Seite er gehört und die andere Seite);
- Die Farben eines Bildes zählen nur flache Pixel, jede gemalte Fläche wird für sich gemessen (eine Seite und eine Karte im Abstand von zwei Stufen bleiben zwei Farben); Verläufe und dünne Details werden getrennt von Mischungen gefunden;
- Ein JPEG verschiebt eine ganze flache Fläche um ein, zwei Stufen (gemessen: 2 bei Qualität 70, 3 bei 35); die eigenen Quantisierungstabellen der Datei sagen, wie weit, und eine Designfarbe (die Palette von Tailwind, die CSS-Namen, reines Weiß und Schwarz) wird nur innerhalb dieses Abstands übernommen, mit dem gemessenen Wert daneben. Beim Testbild mit Qualität 70 kamen Hintergrund, Karte, Schaltfläche, Gelb und Verlauf als ihre exakten Originalfarben zurück;
- Dünner Text in einem JPEG behält seine Helligkeit, verliert aber den Farbton für immer (unterhalb der eigenen Rundung der Datei), und die Antwort sagt das.

Eine Nachricht, die etwas in den Farben eines Bildes machen lässt („mach eine Oberfläche in den Farben dieses Bildes“, „buatkan website pakai warna gambar ini“, „この画像の色で作って“; 10 Sprachen) oder nach einem Farbcode fragt, bekommt die Farben ausgewählt, bevor das Modell startet, in einer versteckten Notiz daneben, damit auch Modelle, die nie Werkzeuge aufrufen, sie nutzen. Code: `lib/vision/pick.js`, `public/plugins/colorpick.js`.

<a id="hidden-plugins-video-frames-and-picture-numbers"></a>

## Versteckte Plugins: Videoframes und Bildnummern

- **Videoframes** (Einstellungen → Allgemein → *Videos der KI Bild für Bild zeigen (5 pro Sekunde)*, standardmäßig an): Ein angehängtes Video wird zu seinen Frames, 5 pro Sekunde (eines alle 0,2 s, höchstens 300; ein längeres Video wird über seine ganze Länge verteilt). Ein Frame, der genauso aussieht wie der zuvor behaltene, wird einmal gesendet, und sein Tag sagt, für welche Framenummern er steht. Vor jeder Anfrage werden die Frames auf ein paar Kontaktbögen gekachelt (2×2 bis 4×4, andere Raster für hohe und sehr breite Videos), das Tag jedes Frames (`clip.mp4 #12 frame`) und seine Zeit darunter geschrieben, sodass eine Minute Video eine Handvoll Bilder ist. Wie viele Bögen ein Modell bekommt, richtet sich nach seinem Kontextfenster; passen nicht alle Frames hinein, bekommt es die Schlüsselframes (den ersten, den letzten, einen alle 5 s, die größten Änderungen). Im Chat öffnet **N Einzelbilder** unter dem Video jeden Frame mit seinem Tag. Ausgeschaltet, liefert ein Video wie früher 8 Standbilder. Seine Tonspur wird vom Hör-Plugin vermessen (unten).
- **Bildnummern**: Bilder werden in der Reihenfolge nummeriert, in der du sie in einem Chat anhängst (**Bild 1**, **Bild 2** …), unter jedem Bild angezeigt und nach jedem an das Modell gesendet. *„Mach es wie Bild 1, jetzt sieht es aus wie Bild 2“*, *„nimm die Bilder 4–9“*, *„das letzte Bild“*, *„Frame 12“* und *„Frames 10–20“* werden in den 10 Sprachen der App gelesen, und eine versteckte Notiz sagt, welche Bilder oder Frames das sind (oder dass eines nicht existiert). Ein Bild behält seine Nummer für immer.

Beides funktioniert für jedes Modell, das Bilder sieht, lokal und in der Cloud; Ollama, das keinen Text zwischen Bilder setzen kann, bekommt eine Notiz, die sie der Reihe nach aufzählt. Die Terminal-CLI nummeriert Bilder ebenfalls, kann aber keine Videoframes lesen (dort gibt es keinen Browser). Code: `public/plugins/videoframes.js`, `public/plugins/imagetags.js`.

<a id="hidden-plugin-looking-closer-at-a-video"></a>

## Verstecktes Plugin: genauer hinsehen bei einem Video

Fünf Frames pro Sekunde reichen, um zu verfolgen, was passiert, aber nicht, um einen Stacktrace in einer Ecke zu lesen oder zu sehen, was zwischen zwei Frames geschah. Solange ein Chat ein Video hat, bekommt die KI drei Werkzeuge, die das Video noch einmal lesen, auf der Seite der App, aus der Datei selbst:

- **`inspect_frame`**: ein Frame in voller Größe (große Videos höchstens 2048 px), über sein Tag (`frame: 12`) oder eine Zeit, oder ein Bereich davon (`x 900-1280, y 620-720`, `top right quarter`, Prozentangaben), bis zu 4× vergrößert, damit kleiner Text lesbar wird.
- **`scrub_clip`**: ein kurzer Abschnitt mit 6 bis 30 Frames pro Sekunde auf einem Bogen, jede Kachel mit ihrem Tag (`clip.mp4 #11 frame`, oder `clip.mp4 after #11` dazwischen) und ihrer Zeit (`0:02.15`) darunter. Ein für die Rate zu langer Abschnitt wird gekürzt, und die Antwort sagt, wo.
- **`diff_frames`**: was sich zwischen zwei Frames (oder demselben Bereich beider) geändert hat, vermessen mit dem Vergleich der eingebauten Bilderkennung: wie viel sich geändert hat, die geänderten Bereiche, die größten zuerst, mit ihren Farben vorher und nachher, in den eigenen Pixeln des Videos, und unter Windows der Text, der sich geändert hat (nur dort, wo sich Pixel geändert haben, damit eine kleine, auf zwei Arten gelesene Zeile nicht als Änderung gemeldet wird). Modelle, die sehen, bekommen die beiden Frames nebeneinander, mit umrandeten und nummerierten geänderten Bereichen.

Ein Modell, das nicht sehen kann, bekommt stattdessen den gemessenen Bericht der eingebauten Bilderkennung statt Bildern (ein Bereich wird vorher vergrößert, damit sein Textleser kleinen Text richtig liest) und kein `scrub_clip`. Das Video wird beim Anhängen aufbewahrt, im Speicher des Hör-Plugins (`DATA/sounds`, höchstens 200 MB pro Datei und 2 GB insgesamt, die am längsten nicht genutzten gehen zuerst): mit seiner Tonspur, wenn sie vermessen wird, oder allein, wenn es keine hat. Ein Chat von früher oder ein inzwischen entferntes Video hat die Werkzeuge weiterhin: Sie sagen klar, dass das Original weg ist und das Video erneut angehängt werden muss. Die Terminal-CLI hat keinen Browser, deshalb sagen die Werkzeuge dort, dass sie die App brauchen. Code: `public/plugins/videotools.js` (Pläne, Texte, Werkzeugdefinitionen), `public/app.js` (`runVideoTool`), `lib/videotools.js` (die Vergleichsroute), `lib/vision` (`compareFrames`).

<a id="hidden-plugin-hearing"></a>

## Verstecktes Plugin: Hören

Kein Modell hier hört Ton, und Comedy Harness nutzt keine eigene Audioeingabe irgendeines Anbieters, deshalb bekommt jedes Modell dasselbe: Ton, umgewandelt in Messwerte, die es lesen kann, und ein Bild, das es ansehen kann. Hänge einen Ton an (MP3, WAV, M4A, OGG, FLAC, AAC, Opus, AIFF und die übrigen, bis zu 15 Minuten und 200 MB), und der Chip zeigt seine Länge und Lautheit. Die Tonspur eines Videos wird nach seinen Frames genauso vermessen.

- **Das Klangblatt** (Text, für jedes Modell): Länge, Kanäle und Samplerate; Lautheit nach den Rundfunknormen (integrierte LUFS nach BS.1770, Lautheitsbereich, lautester Moment, True Peak); Übersteuerung mit ihren Zeitpunkten; leise Stellen, Lücken, der Vorlauf und das Ausklingen; Stereo (wie ähnlich sich die Seiten sind, was in Mono verloren geht, gegenphasige Teile); wo die Energie von Subbass bis Luft liegt, im Vergleich zu rosa Rauschen; der Takt (BPM mit der Sicherheit, Einsätze); die Tonart; die Melodie (die Hauptton-Linie als Noten mit Zeiten, wie weit die Stimmung daneben liegt); und eine kurze Zeitleiste der Abschnitte, jeder mit Lautheit, Helligkeit und Hauptton. Takt und Tonart sagen, wie sicher sie sind, und wenn sie es nicht sind, sagt das Blatt das (*kein gleichmäßiger Takt*, *nicht beurteilt*), statt zu raten.
- **Das Klangbild** (für Modelle, die Bilder sehen): ein beschriftetes Bild mit der Wellenform, Übersteuerung rot markiert, einem Spektrogramm auf einer musikalischen (logarithmischen) Frequenzachse mit der darauf gezeichneten Tonhöhenlinie und der Lautheit über die Zeit gegenüber den Marken -14 und -23 LUFS. **Klangbild** unter einem gesendeten Ton öffnet es.
- **`listen_to_sound`**: genauer in einen Abschnitt hineinhören (`start`, `end` in Sekunden), in ein Band (`low_hz`, `high_hz`, z. B. nur den Bass oder nur den Stimmbereich) oder zwei Töne nebeneinanderstellen (`compare_with`). Es bekommt ein neues Blatt nur für diesen Teil und in der App auch ein Bild davon. Funktioniert in der App und der Terminal-CLI.
- **Was es nicht kann**: Es verwandelt Sprache nicht in Text und benennt nicht, was ein Geräusch macht (ein Hund, eine Gitarre, eine Stimme); beides bräuchte einen Modell-Download, und das Blatt sagt das klar.
- **Wo es dekodiert**: Die App dekodiert auf der Seite (Web Audio) und vermisst in einem Hintergrund-Worker; die Originaldatei wird für `listen_to_sound` aufbewahrt (`DATA/sounds`, höchstens 2 GB, die älteste fliegt zuerst raus), und die eines angehängten Videos für die Videowerkzeuge (oben). Die Terminal-CLI liest WAV selbst und andere Formate mit ffmpeg (`COMEDY_FFMPEG`), unter macOS mit `afconvert`.

`create_sound` prüft seine eigenen Renderings mit demselben Klangblatt und Klangbild. Code: `public/hearing/` (Messung, Bild, Worker, Seitenseite), `public/plugins/hearing.js` (Blatt, Werkzeug und Regel), `lib/hearing.js` (Node-Seite: WAV, ffmpeg, der Klangspeicher).

<a id="hidden-plugins-wordplay-and-jokes"></a>

## Versteckte Plugins: Wortspiele und Witze

Zwei Plugins helfen bei Witzen und Wortspielen mit ähnlichem Klang, für jede KI in Comedy Harness (Cloud- und lokale Modelle, jeder Modus, Helfer-Agenten und die Terminal-CLI). Sie haben keine Schaltfläche, keine Einstellung und keinen Eintrag bei den Fähigkeiten. Sie sind **aus, bis du eine Nachricht markierst**: Schreib `/j` (scherzend) oder `/hj` (halb scherzend) als eigenes Wort, etwa `why did the chicken cross the road /j`. Code in Backticks oder Codeblöcken zählt nicht als Marke. Ohne Marke werden deine Worte wörtlich genommen, sodass eine gewöhnliche Nachricht nie für ein Wortspiel gehalten wird und die KI nicht wie mit einem Papa-Witz darauf antwortet. Die KI kann dieselbe Hilfe auch selbst anfordern, wenn sie einen Witz erkennt: Sie lädt die eingebaute Anleitung `skills/jokes-and-wordplay` mit `find_guide`. Big Brain (unten) gehört nicht dazu und liest weiterhin jede Nachricht. Bei einer markierten Nachricht fügt jedes Plugin dem Systemprompt eine kurze Regel hinzu und liest die Nachricht; findet es etwas, geht eine versteckte Notiz neben deiner Nachricht an das Modell. Beide funktionieren in vielen Sprachen: Die Sprache jeder Nachricht wird erkannt (Indonesisch/Malaiisch, Spanisch, Portugiesisch, Französisch, Deutsch, Italienisch, Niederländisch, Tagalog, Türkisch, Polnisch, Vietnamesisch, Russisch, Griechisch, Japanisch, Koreanisch, Chinesisch, Englisch), und dem Modell wird gesagt, darin zu antworten.

- **Wortspiele** (`public/plugins/wordplay.js`): liest deine Nachricht „laut“ in ihrer eigenen Sprache und erkennt Wörter, die so geschrieben sind, wie sie klingen:
  - *Chat Gee Pete* = ChatGPT, *Claw Do* = Claude, *Tea chair* / *Teach her* / *Ti choir* = teacher, *Elel Em-ice* = LLMs, *impasta* = impostor + pasta;
  - Buchstaben, so gesprochen, wie es in der jeweiligen Sprache üblich ist: Indonesisch *Cet Ge Pe Te*, Spanisch *Chat Ge Pe Te*, Deutsch *Tschätt Dschi Pi Ti* und Französisch *chat, j'ai pété* (wie ChatGPT auf Französisch klingt);
  - Namen in anderen Schriften: クロード, 클로드, Клод, 克劳德 = Claude; チャットGPT, 챗지피티, ЧатДжиПиТи = ChatGPT; dazu chinesische Namen wie 通义千问 (Qwen) und 豆包 (Doubao);
  - Chat-Kürzel und Zahlenspiele: *wkwk*, *mager*, *hati2* (hati-hati), *jajaja*, *xq*, *salu2*, *mdr*, *n8* (Nacht), *ㅋㅋ*, *ㄱㅅ*, *gr8*, chinesisch *520* (ich liebe dich) und *鸭梨* (压力, Stress), koreanisch *8282* (schnell), thailändisch *555* (hahaha).
  Gewöhnliche Sätze bleiben in jeder Sprache unberührt („teach her how to code“, „Gemas banget“, コーヒーを飲みたい). Wiederholt ein kleines Modell nur die Schreibweise des Wortspiels, ohne zu zeigen, dass es sie verstanden hat, wird der echte Name in seine Antwort gesetzt.
- **Witze** (`public/plugins/jokes.js`): kennt etwa 330 klassische Witze, Rätsel und Anmachsprüche (Papa-Witze, Wortspiele, Antiwitze, schwarzer Humor, Absurdes, trockener Humor, Einzeiler, Programmierer-, Wissenschafts-, KI-Witze, Klopf-klopf), etwa 60 davon auf Indonesisch, Spanisch, Portugiesisch, Französisch, Deutsch, Italienisch, Russisch, Japanisch, Koreanisch und Chinesisch, jeweils mit dem Grund, warum er lustig ist. Es erkennt auch die Formen neuer Witze in diesen Sprachen („¿Qué le dijo…?“, „Apa bedanya…?“, „Quel est le comble…?“, „Treffen sich zwei…“, „왕이 넘어지면?“, „小明…“).
  - Ein Witzanfang („Warum ging das Huhn über die Straße?“, „Kenapa matahari tenggelam?“) bekommt zuerst seine Pointe, keinen Vortrag; die Antwort wird geprüft und einmal neu gemacht, wenn die Pointe fehlt. Ein unbekannter Anfang bekommt eine erfundene Pointe.
  - Ein Witz, den du erzählst, bekommt eine Reaktion wie von einem Freund, ohne Faktencheck. Schwarzer Humor wird als Witz genommen (aber eine Nachricht, die nach echter Not klingt, wird in keiner dieser Sprachen je so behandelt).
  - Klopf-klopf-Witze werden im Wechsel gespielt, gleich welche Seite sie erzählt, und in der richtigen Sprache („Tok tok“ → „Siapa?“, „Toc toc“ → „¿Quién es?“, „Klopf klopf“ → „Wer ist da?“).
  - **Rätselspiel**: „gib mir ein Rätsel“ / „tebak-tebakan dong“ → die KI stellt eins und wartet; eine falsche Antwort bekommt einen Hinweis ohne die Lösung, eine richtige einen Jubel, „ich gebe auf“ die Lösung.
  - „Ich verstehe es nicht“ / „gak ngerti“ / „no lo entiendo“ erklärt den letzten Witz: die Erwartung, das Wort, das sie kippt, warum das lustig ist.
  - „Erzähl mir einen schwarzen / Papa- / absurden / Programmierer-Witz (über X)“, ein Anmachspruch oder ein Wortspiel bekommt, wie diese Art funktioniert, Wörter mit ähnlichem Klang, aus denen sich ein Wortspiel bauen lässt, und einen passenden Klassiker in deiner Sprache, wenn das Buch einen hat. „Roast me“ bekommt einen freundlichen Roast.
  - Ein reiner Witz braucht keine Websuche und keine Werkzeuge, sodass „Warum ging die PowerPoint-Präsentation über die Straße?“ keine PowerPoint baut. Eine Nachricht, die nur ein Witz sein könnte, behält Suche und Werkzeuge.
- Gemeinsame Teile: `lang.js` (in welcher Sprache eine Nachricht ist), `sound.js` und `sound-intl.js` (Schreibweise → Laute in jeder Sprache und Schrift und wie nah sich zwei Laute sind), `lexicon.js` und `lexicon-intl.js` (Wortlisten, Namen, Homophone, Doppeldeutigkeiten, Slang und Zahlenspiele), `jokebook.js` (die Witze und das Material für Wortspiele), `jokes-intl.js` (Witzformen in anderen Sprachen), `index.js` (was `app.js` und `cli.js` aufrufen).
- `public/textrules.js` (die Regeln, die jedes Modell bekommt) kennt ebenfalls andere Sprachen: eine Regel, in der Sprache des Nutzers zu antworten, Suchrelevanz, die die Füllwörter jeder Sprache weglässt und Akzente ignoriert, „erst nachschlagen“ bei Faktenfragen wie *Sebutkan 5 karakter Silksong* oder *¿Quién creó Undertale?* und Nachschlagen in früheren Chats bei *kemarin kita bahas…* oder *¿te acuerdas…?*.

---

← [Eingebaute Werkzeuge](tools.md) · [Alle Seiten](README.md) · [Umgebungen, Git und GitHub](git.md) →
