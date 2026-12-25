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

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Plugins cachés

Des plugins sans bouton ni paramètre qui fonctionnent avec tous les modèles : la vision intégrée, le sélecteur de couleur, les images de vidéo, regarder une vidéo de plus près, l’ouïe, et les jeux de mots et les blagues.

**Sur cette page :** [Plugin caché : la vision intégrée](#hidden-plugin-built-in-vision) · [Plugin caché : le sélecteur de couleur](#hidden-plugin-the-colour-picker) · [Plugins cachés : images de vidéo et numéros d’image](#hidden-plugins-video-frames-and-picture-numbers) · [Plugin caché : regarder une vidéo de plus près](#hidden-plugin-looking-closer-at-a-video) · [Plugin caché : l’ouïe](#hidden-plugin-hearing) · [Plugins cachés : jeux de mots et blagues](#hidden-plugins-wordplay-and-jokes)

<a id="hidden-plugin-built-in-vision"></a>

## Plugin caché : la vision intégrée

Fonctionne pour toutes les IA de Comedy Harness (modèles locaux et cloud, tous les modes, agents assistants et CLI du terminal), de deux façons :

- **Modèles sans vision native :** joignez une image et la pastille affiche *Ce modèle ne prend pas en charge les images. Utiliser plutôt la vision intégrée de Comedy Harness ? Elle ne sera pas fiable à 100 %.* Dites oui et Comedy Harness mesure chaque image de cette discussion à partir de ses pixels ; le rapport complet (avec l’image en couleurs : une lettre par point, qui nomme sa couleur, `R` rouge, `B` bleu, `D` noir, `W` blanc…) accompagne l’image. Les captures d’écran du navigateur, de l’aperçu, des tests de bout en bout et de l’écran sont aussi mesurées, pour que les modèles aveugles puissent les examiner.
- **Modèles avec vision native (double source silencieuse) :** tourne discrètement en arrière-plan, sans avertissement ni carte visible, et donne au modèle à la fois l’image brute et des mesures compactes au pixel près (dimensions exactes, palette hex/RGB exacte, séparateurs de mise en page, marges et centrage du texte, rapports de contraste WCAG, métadonnées EXIF/PNG, OCR multi-passes avec cadres en pixels, tableaux reconstitués, et différences exactes en pixels et en texte quand on compare des images). Les captures d’écran des outils et du navigateur reçoivent elles aussi des mesures d’accompagnement silencieuses.

Tout modèle avec outils (avec ou sans vision, application ou CLI) peut aussi appeler `look_at_image` sur des images jointes ou des fichiers image pour zoomer sur une `region` (`"x,y,width,height"`, `"x 300-400, y 200-228"`, `"0%,0%,50%,50%"`, `"top half"`, `"top 20%"`), zoomer automatiquement sur du texte avec `find_text`, lire des couleurs exactes à des `points`, inspecter les marges de l’interface (`show: "layout"`), ou comparer deux images pixel par pixel (`compare` / `show: "diff"`).

Les mesures reposent sur les outils d’EveryInk portés en JavaScript (`lib/vision/`, modules intégrés de Node plus le décodeur d’images de Windows et un assistant OCR persistant et préchauffé) :

- détails de l’image, DPI et métadonnées PNG, lumière, écrêtage de l’exposition, netteté et profondeur de champ, EXIF (appareil, date, focale, ouverture, vitesse d’obturation, ISO, présence de GPS) ;
- l’arrière-plan (l’analyse d’arrière-plan d’EveryInk et son « rethink »), le cadre du sujet principal et les zones spatiales 3×3 pour les photos ;
- séparateurs structurels de mise en page (découpes en-tête, barre latérale, pied de page) et zones et formes (y compris pastilles et cadres bordés) avec marges intérieures du texte et écarts de centrage exacts ;
- OCR multi-passes (Standard, Pixel Boost, Colour-Channel Dark Mode, Adaptive Local Contrast, Scribble, Inverted, Binarized) avec une notation multilingue qui tient compte du CJK, du cyrillique et du code, des cadres de lignes, des couleurs hex de premier plan et d’arrière-plan, des niveaux de contraste WCAG et des tableaux multicolonnes reconstitués ;
- différence visuelle en pixels et en texte entre plusieurs images (similarité en %, cadres englobants des zones modifiées avec les couleurs avant→après, texte ajouté, supprimé ou modifié) ;
- palette de couleurs affinée, l’image en couleurs (ci-dessous), une image ASCII de luminosité sur demande (`show: "ascii"`), des contours de Sobel, le tout avec des règles en pixels, et les couleurs exactes à des points (celles du sélecteur de couleur, ci-dessous).

**L’image en couleurs** (2026-12-09, idée de l’utilisateur) : chaque lettre nomme à elle seule la couleur de son point : `R` rouge, `O` orange, `Y` jaune, `G` vert, `T` turquoise/cyan, `B` bleu, `P` violet, `M` rose/magenta, `C` marron (chocolat, car `B` est le bleu), `W` blanc, `S` gris (argent, ardoise), `D` noir (sombre). La minuscule est une teinte plus foncée de la même couleur (`b` bleu marine, `r` rouge foncé, `s` gris foncé, `w` gris clair). Un détail dessiné sur l’arrière-plan (du texte, un trait) l’emporte sur son point quand il en couvre 12 %, si bien que du texte noir sur fond blanc se lit `WDWDW`. La légende donne le hex propre à chaque lettre dans cette image. *Ce que le modèle reçoit comme image*, sur la carte, montre les lettres sur leurs couleurs.

La vision intégrée ne peut pas reconnaître ce qu’est un objet, une personne ou un animal, et les rapports pour les modèles aveugles le disent clairement. Les questions sur des images reçoivent aussi des lignes de mesure ciblées, placées juste à côté de la question. Code : `lib/vision/`, `public/plugins/vision.js`. Le lecteur de texte est celui de Windows ou d’Apple ; sous Linux, c’est Tesseract, une fois installé (`sudo apt install tesseract-ocr`). Sous Linux, le terminal et la version navigateur ouvrent les fichiers JPEG et WebP avec ImageMagick, GTK ou ffmpeg, selon ce qui est là.

<a id="hidden-plugin-the-colour-picker"></a>

## Plugin caché : le sélecteur de couleur

Aucun modèle ne devine une couleur à l’œil : `pick_color` (tous les modèles, application et CLI, `lib/vision/pick.js`) lit les couleurs dans les pixels, HEX et RGB d’abord et tous les autres formats avec `formats: "all"` (RGB %, 0-1, HSL, HSV/HSB, HWB, CMYK, OKLCH, OKLab, CIE Lab/LCH, décimal, 0x, ARGB Android/Flutter, SwiftUI, UIKit, Unity, xterm-256 et couleurs vraies, nom CSS le plus proche, contraste WCAG). Donnez des `points` (« x,y; x,y »), `find_text` (la couleur d’un texte et ce qui se trouve dessous), une `region`, ou rien pour obtenir les rôles de couleur de l’image : arrière-plan, surfaces, jusqu’à trois accents, texte, ce qui est dessiné sur l’accent, dégradés, et variables CSS prêtes à l’emploi.

La compression est nettoyée, car un JPEG transforme une couleur en plusieurs :
- un point est mesuré sur l’aplat dans lequel il se trouve (une baguette magique à partir du point, jamais au-delà d’un bord), et non sur un seul pixel ; la réponse dit sur quoi il se trouve : une couleur exacte, du bruit (combien de nuances, à quelle distance), un dégradé (dans quel sens), un détail fin (le trait, même depuis un point sur son bord anticrénelé) ou un bord (le côté auquel il appartient, et l’autre côté) ;
- les couleurs d’une image ne comptent que les pixels plats, chaque zone peinte étant mesurée séparément (une page et une carte à deux niveaux d’écart restent deux couleurs) ; les dégradés et les détails fins sont repérés à part des mélanges ;
- un JPEG déplace tout un aplat d’un ou deux niveaux (mesuré : 2 à la qualité 70, 3 à 35) ; les propres tables de quantification du fichier disent de combien, et une couleur de conception (la palette de Tailwind, les noms CSS, le blanc et le noir purs) n’est retenue que dans cette distance, avec la valeur mesurée à côté. Sur l’image de test à la qualité 70, l’arrière-plan, la carte, le bouton, le jaune et le dégradé sont revenus avec leurs couleurs d’origine exactes ;
- le texte fin dans un JPEG garde sa luminosité mais perd définitivement sa teinte (en dessous de l’arrondi propre au fichier), et la réponse le dit.

Un message qui demande de créer quelque chose avec les couleurs d’une image (« fais une interface avec les couleurs de cette image », « buatkan website pakai warna gambar ini », « この画像の色で作って » ; 10 langues) ou qui réclame un code couleur obtient les couleurs relevées avant que le modèle ne démarre, dans une note cachée à côté, si bien que même les modèles qui n’appellent jamais d’outils s’en servent. Code : `lib/vision/pick.js`, `public/plugins/colorpick.js`.

<a id="hidden-plugins-video-frames-and-picture-numbers"></a>

## Plugins cachés : images de vidéo et numéros d’image

- **Images de vidéo** (Paramètres → Général → *Montrer les vidéos à l’IA photogramme par photogramme*, activé par défaut) : une vidéo jointe devient ses photogrammes, 5 par seconde (un toutes les 0,2 s, 300 au plus ; une vidéo plus longue est répartie sur toute sa durée). Un photogramme qui ressemble à celui conservé avant lui n’est envoyé qu’une fois, et son étiquette indique quels numéros de photogramme il représente. Avant chaque requête, les photogrammes sont rassemblés sur quelques planches-contacts (de 2×2 à 4×4, d’autres grilles pour les vidéos hautes ou très larges), l’étiquette de chaque photogramme (`clip.mp4 #12 frame`) et son instant écrits dessous, si bien qu’une minute de vidéo tient en une poignée d’images. Le nombre de planches qu’un modèle reçoit dépend de sa fenêtre de contexte ; quand tous les photogrammes ne tiennent pas, il reçoit les photogrammes clés (le premier, le dernier, un toutes les 5 s, les plus gros changements). Dans la discussion, **N photogrammes** sous la vidéo ouvre chaque photogramme avec son étiquette. Désactivé, une vidéo donne 8 photogrammes fixes, comme avant. Sa piste sonore est mesurée par le plugin d’ouïe (ci-dessous).
- **Numéros d’image** : les images sont numérotées dans l’ordre où vous les joignez dans une discussion (**Image 1**, **Image 2**…), affichées sous chaque image et envoyées au modèle après chacune. *« Fais comme l’image 1, maintenant ça ressemble à l’image 2 »*, *« utilise les images 4 à 9 »*, *« la dernière image »*, *« le photogramme 12 »* et *« les photogrammes 10 à 20 »* se comprennent dans les 10 langues de l’application, et une note cachée indique de quelles images ou de quels photogrammes il s’agit (ou que l’un d’eux n’existe pas). Une image garde son numéro pour toujours.

Les deux fonctionnent pour tous les modèles qui voient les images, locaux et cloud ; Ollama, qui ne peut pas placer de texte entre les images, reçoit une note qui les liste dans l’ordre. La CLI du terminal numérote aussi les images mais ne sait pas lire les photogrammes de vidéo (pas de navigateur là-bas). Code : `public/plugins/videoframes.js`, `public/plugins/imagetags.js`.

<a id="hidden-plugin-looking-closer-at-a-video"></a>

## Plugin caché : regarder une vidéo de plus près

Cinq photogrammes par seconde suffisent pour suivre ce qui se passe, mais pas pour lire une trace d’erreur dans un coin ni pour voir ce qui s’est passé entre deux photogrammes. Tant qu’une discussion contient une vidéo, l’IA dispose de trois outils qui relisent la vidéo, dans la page de l’application, depuis le fichier lui-même :

- **`inspect_frame`** : un photogramme en taille réelle (les grandes vidéos à 2048 px au plus), par son étiquette (`frame: 12`) ou un instant, ou une région de celui-ci (`x 900-1280, y 620-720`, `top right quarter`, pourcentages), agrandie jusqu’à 4× pour lire les petits textes.
- **`scrub_clip`** : un court passage à 6 à 30 photogrammes par seconde sur une seule planche, chaque vignette avec son étiquette (`clip.mp4 #11 frame`, ou `clip.mp4 after #11` entre deux) et son instant (`0:02.15`) en dessous. Un passage trop long pour la cadence est raccourci, et la réponse dit où.
- **`diff_frames`** : ce qui a changé entre deux photogrammes (ou la même région des deux), mesuré par la comparaison de la vision intégrée : la quantité de changement, les zones modifiées de la plus grande à la plus petite avec leurs couleurs avant et après, dans les pixels propres de la vidéo, et, sous Windows, le texte qui a changé (seulement là où des pixels ont changé, pour qu’une petite ligne lue de deux façons ne soit pas signalée comme un changement). Les modèles qui voient reçoivent les deux photogrammes côte à côte, avec les zones modifiées cerclées et numérotées.

Un modèle qui ne voit pas reçoit à la place le rapport mesuré de la vision intégrée (une région est d’abord agrandie, pour que son lecteur de texte lise correctement les petits textes), et pas de `scrub_clip`. La vidéo est conservée au moment où elle est jointe, dans le stockage du plugin d’ouïe (`DATA/sounds`, 200 MB au plus par fichier et 2 GB en tout, les moins récemment utilisées partent en premier) : avec sa piste sonore quand elle est mesurée, ou seule quand elle n’en a pas. Une discussion plus ancienne, ou une vidéo supprimée depuis, a toujours les outils : ils disent clairement que l’original a disparu et qu’il faut joindre la vidéo de nouveau. La CLI du terminal n’a pas de navigateur, donc là-bas les outils disent qu’ils ont besoin de l’application. Code : `public/plugins/videotools.js` (plans, textes, définitions des outils), `public/app.js` (`runVideoTool`), `lib/videotools.js` (la route de comparaison), `lib/vision` (`compareFrames`).

<a id="hidden-plugin-hearing"></a>

## Plugin caché : l’ouïe

Aucun modèle ici n’entend le son, et Comedy Harness n’utilise l’entrée audio propre à aucun fournisseur ; tous les modèles reçoivent donc la même chose : du son converti en mesures qu’ils peuvent lire et en une image qu’ils peuvent regarder. Joignez un son (MP3, WAV, M4A, OGG, FLAC, AAC, Opus, AIFF et les autres, jusqu’à 15 minutes et 200 MB) et la pastille affiche sa durée et son volume. La piste sonore d’une vidéo est mesurée de la même façon, après ses photogrammes.

- **La Sound Sheet** (texte, pour tous les modèles) : durée, canaux et fréquence d’échantillonnage ; volume selon les normes de radiodiffusion (LUFS intégrés BS.1770, plage de volume, moment le plus fort, crête réelle) ; écrêtage avec ses instants ; passages calmes, silences, l’amorce et la fin ; stéréo (à quel point les deux côtés se ressemblent, ce qui se perd en mono, parties en opposition de phase) ; où se situe l’énergie, des sub-basses à l’air, par rapport à un bruit rose ; le rythme (BPM avec son degré de certitude, attaques) ; la tonalité ; la mélodie (la ligne de hauteur principale en notes avec leurs instants, de combien l’accord est décalé) ; et une courte chronologie des parties, chacune avec son volume, sa brillance et sa note principale. Le rythme et la tonalité disent à quel point ils sont sûrs, et quand ils ne le sont pas la fiche le dit (*no steady beat*, *not judged*) plutôt que de deviner.
- **L’image du son** (pour les modèles qui voient les images) : une image légendée avec la forme d’onde, l’écrêtage marqué en rouge, un spectrogramme sur un axe de fréquences musical (logarithmique) avec la ligne de hauteur dessinée dessus, et le volume au fil du temps par rapport aux repères de -14 et -23 LUFS. **Image du Son**, sous un son envoyé, l’ouvre.
- **`listen_to_sound`** : écouter de plus près une partie (`start`, `end` en secondes), une bande (`low_hz`, `high_hz`, par exemple seulement les basses ou seulement la tessiture de la voix), ou mettre deux sons côte à côte (`compare_with`). Il obtient une nouvelle fiche de cette seule partie et, dans l’application, une image aussi. Fonctionne dans l’application et dans la CLI du terminal.
- **Ce qu’il ne sait pas faire** : il ne transcrit pas la parole en texte et ne nomme pas ce qui produit un son (un chien, une guitare, une voix) ; les deux exigeraient le téléchargement d’un modèle, et la fiche le dit clairement.
- **Où il décode** : l’application décode dans la page (Web Audio) et mesure dans un worker en arrière-plan ; le fichier original est conservé pour `listen_to_sound` (`DATA/sounds`, 2 GB au plus, les plus anciens partent en premier), et celui d’une vidéo jointe pour les outils vidéo (ci-dessus). La CLI du terminal lit elle-même le WAV et les autres formats avec ffmpeg (`COMEDY_FFMPEG`), ou `afconvert` sous macOS.

`create_sound` vérifie ses propres rendus avec la même Sound Sheet et la même image. Code : `public/hearing/` (mesure, image, worker, côté page), `public/plugins/hearing.js` (fiche, outil et règle), `lib/hearing.js` (côté Node : WAV, ffmpeg, le stockage des sons).

<a id="hidden-plugins-wordplay-and-jokes"></a>

## Plugins cachés : jeux de mots et blagues

Deux plugins aident pour les blagues et les calembours fondés sur des sonorités proches, pour toutes les IA de Comedy Harness (modèles cloud et locaux, tous les modes, agents assistants et CLI du terminal). Ils n’ont ni bouton, ni paramètre, ni entrée dans les Compétences. Ils sont **désactivés tant que vous ne mettez pas un tag à un message** : écrivez `/j` (je plaisante) ou `/hj` (je plaisante à moitié) comme un mot à part entière, par exemple `why did the chicken cross the road /j`. Le code entre accents graves ou dans des blocs de code ne compte pas comme un tag. Sans tag, vos mots sont pris au pied de la lettre : un message ordinaire n’est donc jamais pris pour un calembour, et l’IA n’y répond pas comme à une blague de papa. L’IA peut aussi demander elle-même la même aide quand elle repère une blague : elle charge le guide intégré `skills/jokes-and-wordplay` avec `find_guide`. Big Brain (ci-dessous) n’en fait pas partie et lit toujours chaque message. Sur un message avec un tag, chaque plugin ajoute une courte règle à l’invite système et lit le message ; quand il trouve quelque chose, une note cachée part vers le modèle à côté de votre message. Les deux fonctionnent dans de nombreuses langues : la langue de chaque message est détectée (indonésien/malais, espagnol, portugais, français, allemand, italien, néerlandais, tagalog, turc, polonais, vietnamien, russe, grec, japonais, coréen, chinois, anglais) et on dit au modèle d’y répondre.

- **Jeux de mots** (`public/plugins/wordplay.js`) : lit votre message « à voix haute », dans sa propre langue, et repère les mots écrits comme ils se prononcent :
  - *Chat Gee Pete* = ChatGPT, *Claw Do* = Claude, *Tea chair* / *Teach her* / *Ti choir* = teacher, *Elel Em-ice* = LLMs, *impasta* = impostor + pasta ;
  - des lettres dites à la manière locale : en indonésien *Cet Ge Pe Te*, en espagnol *Chat Ge Pe Te*, en allemand *Tschätt Dschi Pi Ti*, et en français *chat, j'ai pété* (la façon dont ChatGPT sonne en français) ;
  - des noms dans d’autres écritures : クロード, 클로드, Клод, 克劳德 = Claude ; チャットGPT, 챗지피티, ЧатДжиПиТи = ChatGPT ; ainsi que des noms chinois comme 通义千问 (Qwen) et 豆包 (Doubao) ;
  - abréviations de chat et jeux de mots avec des chiffres : *wkwk*, *mager*, *hati2* (hati-hati), *jajaja*, *xq*, *salu2*, *mdr*, *n8* (Nacht), *ㅋㅋ*, *ㄱㅅ*, *gr8*, le chinois *520* (je t’aime) et *鸭梨* (压力, stress), le coréen *8282* (vite), le thaï *555* (hahaha).
  Les phrases ordinaires sont laissées tranquilles dans toutes les langues (« apprends-lui à coder », « Gemas banget », コーヒーを飲みたい). Si un petit modèle se contente de répéter l’orthographe du jeu de mots sans montrer qu’il l’a compris, le vrai nom est placé dans sa réponse.
- **Blagues** (`public/plugins/jokes.js`) : connaît environ 330 blagues classiques, devinettes et phrases d’accroche (blagues de papa, jeux de mots, anti-blagues, humour noir, absurde, pince-sans-rire, one-liners, programmeurs, science, IA, toc toc), dont environ 60 en indonésien, espagnol, portugais, français, allemand, italien, russe, japonais, coréen et chinois, chacune avec la raison pour laquelle elle est drôle. Il reconnaît aussi la forme de nouvelles blagues dans ces langues (« ¿Qué le dijo…? », « Apa bedanya…? », « Quel est le comble…? », « Treffen sich zwei… », « 왕이 넘어지면? », « 小明… »).
  - La mise en place d’une blague (« Pourquoi le poulet a-t-il traversé la route ? », « Kenapa matahari tenggelam? ») reçoit d’abord sa chute, pas un cours ; la réponse est vérifiée et refaite une fois si la chute manque. Une mise en place inconnue reçoit une chute inventée.
  - Une blague que vous racontez reçoit une réaction comme celle d’un ami, sans vérification des faits. Les blagues noires sont prises pour des blagues (mais un message qui ressemble à une vraie détresse, dans n’importe laquelle de ces langues, n’est jamais traité comme tel).
  - Les blagues toc toc se jouent à tour de rôle, quel que soit le camp qui les raconte, et dans la bonne langue (« Tok tok » → « Siapa? », « Toc toc » → « ¿Quién es? », « Klopf klopf » → « Wer ist da? »).
  - **Jeu de devinettes** : « donne-moi une devinette » / « tebak-tebakan dong » → l’IA en pose une et attend ; une mauvaise réponse reçoit un indice sans la solution, une bonne un bravo, « je donne ma langue au chat » la réponse.
  - « Je ne comprends pas » / « gak ngerti » / « no lo entiendo » explique la dernière blague : l’attente, le mot qui la renverse, pourquoi c’est drôle.
  - « Raconte-moi une blague noire / de papa / absurde / de programmeur (sur X) », une phrase d’accroche ou un calembour reçoit le fonctionnement de ce genre, des sonorités proches pour construire un calembour, et un classique adapté dans votre langue quand le recueil en a un. « Clashe-moi » reçoit un clash amical.
  - Une blague pure n’a besoin ni de recherche web ni d’outils : « Pourquoi la présentation PowerPoint a-t-elle traversé la route ? » ne fabrique donc pas de PowerPoint. Un message qui pourrait seulement être une blague garde la recherche et les outils.
- Parties communes : `lang.js` (dans quelle langue est un message), `sound.js` et `sound-intl.js` (orthographe → sons dans chaque langue et chaque écriture, et proximité de deux sons), `lexicon.js` et `lexicon-intl.js` (listes de mots, noms, homophones, doubles sens, argot et jeux de mots avec des chiffres), `jokebook.js` (les blagues et la matière à calembours), `jokes-intl.js` (formes de blagues dans d’autres langues), `index.js` (ce qu’appellent `app.js` et `cli.js`).
- `public/textrules.js` (les règles que reçoit chaque modèle) connaît aussi d’autres langues : une règle pour répondre dans la langue de l’utilisateur, une pertinence de recherche qui écarte les petits mots de chaque langue et ignore les accents, « cherche d’abord » pour les questions de fait comme *Sebutkan 5 karakter Silksong* ou *¿Quién creó Undertale?*, et la recherche dans les discussions précédentes pour *kemarin kita bahas…* ou *¿te acuerdas…?*.

---

← [Outils intégrés](tools.md) · [Toutes les pages](README.md) · [Environnements, Git et GitHub](git.md) →
