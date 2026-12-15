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

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Modèles et fournisseurs

Les modèles Ollama locaux, les autres serveurs de modèles sur ce PC, 36 fournisseurs cloud, les prix, l’effort de réflexion, et ce que fait Comedy Harness pour que les petits modèles locaux puissent utiliser des outils.

**Sur cette page :** [Fournisseurs de modèles](#model-providers) · [Serveurs de modèles et prix](#model-servers-and-prices) · [Effort de réflexion des modèles cloud](#thinking-effort-for-cloud-models) · [La fenêtre de contexte des modèles locaux suit ce PC](#context-window-for-local-models-follows-this-pc) · [Appel d’outils avec les modèles locaux](#tool-calling-with-local-models) · [Petits modèles : appels robustes, rester sur la tâche, finir honnêtement](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## Fournisseurs de modèles

Choisissez un fournisseur dans **Paramètres → Modèles et clés**, collez sa clé, et ses modèles apparaissent dans le sélecteur de modèle. Les clés sont stockées uniquement dans le `settings.json` de cet ordinateur, ajoutées par le serveur local (la page ne les voit jamais), et envoyées uniquement à ce fournisseur. Sous Windows, elles sont **chiffrées au repos** avec votre compte Windows (DPAPI, `lib/secrets.js`) : clés d’API, clés de recherche web, et jetons dans l’environnement et les en-têtes des serveurs MCP. Seul votre compte Windows sur ce PC peut les relire : un `settings.json` copié ne contient donc aucune clé utilisable (sur un autre PC ou un autre compte, elles comptent comme absentes : collez-les de nouveau). Les clés enregistrées auparavant sont chiffrées au prochain démarrage.

| Style d’API | Fournisseurs |
|---|---|
| Compatible OpenAI | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot (+CN), Kimi For Coding, Z.AI (+Coding CN), Qwen Token Plan (3 régions), Xiaomi MiMo (+3 forfaits de jetons), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen et Go, Cloudflare Workers AI et AI Gateway, Azure OpenAI, Custom |
| Anthropic Messages | Anthropic (Claude), MiniMax (+CN) |
| OpenAI Responses | Meta (Llama) |

Les URL de base de Cloudflare et d’Azure contiennent un `{PLACEHOLDER}` (identifiant de compte, identifiant de passerelle ou nom de ressource) à remplir. Les abonnements auxquels seules leurs propres applications peuvent se connecter (GitHub Copilot, ChatGPT/Codex, Radius) ne sont pas inclus.

**Le menu des modèles** a en haut un groupe **Récemment utilisés** : les 5 derniers modèles que vous avez choisis ou avec lesquels vous avez envoyé (`recentModels` dans `settings.json`). Il s’affiche dès qu’il y a plus de 6 modèles à faire défiler, et se masque pendant que vous filtrez, pour qu’une recherche liste chaque modèle une seule fois. Un **Auto Router** (`router:auto`, `--model router:auto` dans la CLI) choisit un modèle pour chaque tour d’après ce dont le tour a besoin : images ou vidéo, outils et programmation, longueur du message, questions rapides, et un modèle Ollama local quand vous êtes hors ligne ; les appels d’outils qui suivent dans un tour restent sur le modèle qui l’a commencé. Vos propres règles vont dans `virtualModels` (`lib/router.js`). Le bouton du modèle montre où Auto a envoyé le dernier tour (`→ <model>`), et son infobulle dit pourquoi.

<a id="model-servers-and-prices"></a>

## Serveurs de modèles et prix

Tout se trouve dans Paramètres → Modèles et clés. Rien ici ne télécharge quoi que ce soit tout seul.

- **Serveurs de modèles sur ce PC** (`lib/localengines.js`, **Serveurs de modèles sur ce PC…**). Outre Ollama, LM Studio (port 1234), le `llama-server` de llama.cpp et le routeur `llama serve` (8080, 9931) ainsi que vLLM (8000) sont trouvés sur leurs ports habituels, et **Ajouter un serveur** accepte tout autre serveur compatible OpenAI sur ce PC, par son adresse. Seules les adresses propres à ce PC (127.0.0.1, localhost, ::1) sont essayées ; rien sur le réseau n’est analysé. Leurs modèles apparaissent dans le menu des modèles avec leur fenêtre de contexte et leurs capacités, et **Charger** / **Décharger** fonctionnent là où le serveur les propose. `GET /api/local-engines`, `POST /api/local-engines/load` et `/unload`. Strata est aussi détecté, et **Strata sur ce PC** liste ses profils enregistrés à ajouter. Un serveur avec **Le démarrer à l’ouverture de Comedy Harness** coché démarre de lui-même quand l’app s’ouvre et que rien ne répond sur son port, comme Ollama, et s’arrête en moins de 5 secondes à la fermeture (seulement ce que Comedy Harness a démarré, Ollama compris ; un serveur que vous avez démarré reste) : Strata via `strata runtime start --profile <profile>`, LM Studio via `lms server start`, tout autre serveur avec la commande qui l’a lancé (ou la commande de démarrage saisie à l’ajout) (`lib/serverstart.js`). Chaque serveur porte le nom de l’app qui le fait tourner (Strata, Jan, KoboldCpp, LM Studio…), trouvée d’après le programme sur son port et les programmes qui l’ont lancé ; le moteur qu’il contient (llama.cpp, vLLM) s’affiche sous le nom (`lib/serverapps.js`).
- **Se connecter à un fournisseur** (`lib/provideroauth.js`, **Se connecter à un fournisseur…** ; `/login` et `/logout` dans la discussion du terminal). Pour un fournisseur qui propose une connexion OAuth à la place d’une clé d’API (ou en plus). Comedy Harness n’a pas d’application OAuth à lui : vous en enregistrez une chez le fournisseur et indiquez son identifiant client, ses adresses et ses portées. La connexion se fait dans votre navigateur (PKCE) ou avec un code que vous saisissez sur la page du fournisseur ; les jetons sont scellés dans `settings.json` et renouvelés automatiquement.
- **Prix et dépenses…** (`lib/modelcatalog.js`). **Garder à jour les détails des modèles depuis models.dev** (activé par défaut ; l’application le demande au démarrage, si bien qu’un serveur seul ne se connecte jamais à Internet pour cela) lit les fenêtres de contexte, les prix par million de jetons et les nouveaux modèles sur models.dev au plus une fois par jour et les conserve dans `models-catalog.json` ; la liste intégrée à cette version sert de repli, hors ligne aussi, et vos propres `modelPricing` l’emportent. `/cost` utilise ces prix pour une estimation quand le fournisseur ne communique pas le coût. La même fenêtre contient les plafonds de dépenses.

<a id="thinking-effort-for-cloud-models"></a>

## Effort de réflexion des modèles cloud

- **L’effort** (Désactivé, Auto, Faible, Moyen, Élevé dans le menu du modèle, ou `/think`) fonctionne désormais pour les modèles cloud qui réfléchissent, pas seulement pour les locaux : Anthropic reçoit un budget de réflexion (sa réflexion est renvoyée avec chaque réponse, comme l’API l’exige pendant l’utilisation d’outils), l’API Responses `reasoning.effort`, OpenRouter son réglage `reasoning`, Gemini et les autres fournisseurs Chat Completions `reasoning_effort` (Désactivé le coupe là où le fournisseur le permet). Un modèle qui refuse le réglage est interrogé de nouveau sans lui, et le menu indique alors qu’il n’a pas de contrôle de la réflexion. Les titres et les résumés utilisent la valeur par défaut du fournisseur.
- Les formats d’échange vivent dans `public/wire.js`, partagé par l’application et la CLI.

<a id="context-window-for-local-models-follows-this-pc"></a>

## La fenêtre de contexte des modèles locaux suit ce PC

Ollama choisit une fenêtre par défaut d’après la mémoire du GPU (4k sous 24 GiB) et l’application Ollama a un curseur pour la régler. Comedy Harness interroge Ollama au lieu de recopier ce nombre, trop petit pour le travail d’agent (un tour démarre vers 5k) : `lib/ollamactx.js` lit la limite et la taille propres à chaque modèle (`/api/show`, `/api/tags`), ce que coûte un jeton de contexte dans son cache KV (16 KiB pour gemma4:e4b, conformément aux tailles consignées par Ollama) et le GPU qu’Ollama a détecté (son journal de serveur ; `nvidia-smi` en secours). Un modèle qui tient sur le GPU avec de la marge reçoit la fenêtre qui y tient (jusqu’à sa propre limite, 256k au plus) ; un modèle qui remplit le GPU tourne de toute façon en partie sur le CPU et reçoit ce qui tient dans la RAM, 32k au plus ; jamais moins de 16k. Un nombre plus grand défini dans les paramètres propres d’Ollama est respecté. La fenêtre continue de grandir avec la discussion, à partir du curseur des Paramètres. Paramètres → Modèles et clés montre le GPU, la RAM et la fenêtre de chaque modèle ; `GET /api/ollama/limits` donne les chiffres. Sur le GPU de portable de 6 GiB, cela donne 32k pour chaque modèle installé (comme avant), et les limites propres aux modèles sont désormais respectées.

<a id="tool-calling-with-local-models"></a>

## Appel d’outils avec les modèles locaux

Pourquoi certains modèles locaux répondaient à « construis-moi une application » par un tutoriel au lieu d’utiliser leurs outils, et ce que fait Comedy Harness à ce sujet désormais. Le code d’agent d’OpenCode Desktop a été lu avec Reverse Engineer Anything : REA a ouvert `opencode-cli.exe`, le JavaScript embarqué a été extrait de sa section `.bun`, et l’analyseur JavaScript de REA a cartographié les modules. Les propres requêtes de Comedy Harness ont été capturées et rejouées aux modèles pour tester chaque idée.

- **Un prompt court pour les modèles locaux.** OpenCode construit son prompt système à partir d’une courte base plus une ligne de consigne pour chaque outil proposé. Comedy Harness envoyait aux modèles locaux environ 12 KB de règles (étiquettes de ton, jeux de mots, blagues, style de réponse…) à chaque tour d’agent. Rejoué sur qwen2.5-coder:7b, ce prompt a donné un tutoriel quatre fois sur quatre. Un prompt d’agent court a donné des appels d’outils, et dans l’application le même modèle a ensuite écrit les fichiers et les a exécutés. Les modèles locaux en mode Agent, Goal, Boost et Plan reçoivent désormais le prompt court. Les guides reviennent aux tours qui en ont besoin (une étiquette de ton, un calembour, une blague), et les notes des plugins cachés accompagnent toujours chaque message.
- **Un petit jeu d’outils de départ** pour tous les modèles (depuis le 2026-11-20, voir « Outils et guides à la demande » plus bas) : les outils du quotidien sont chargés, et les autres se chargent quand le modèle les appelle par leur nom ou les trouve avec `find_tool`. Les discussions précédentes sont recherchées par le harnais lui-même.
- **La fenêtre de contexte grandit avec le prompt.** Ollama supprime silencieusement le début d’un prompt qui ne tient pas dans `num_ctx`, et le début est justement l’endroit des instructions et des outils. Un tour d’agent démarre déjà vers 5k jetons, si bien que l’ancien 8k fixe était plein après quelques écritures de fichiers. La fenêtre grandit maintenant par paliers de 8k, jusqu’à ce que le modèle prend en charge (lu auprès d’Ollama, comme le fait OpenCode) et 32k, ou plus si les Paramètres le demandent. Elle ne rétrécit jamais au sein d’une discussion, car chaque changement recharge le modèle. Le compteur de jetons montre la vraie limite.
- **Réparation des appels d’outils** (les erreurs d’outils typées et réessayables d’OpenCode), dans `public/toolrepair.js` :
  - Les appels sous les noms d’autres harnais (`bash`, `read`, `write`, `edit`, `grep`, `ls`…) ou sous des noms d’arguments (`filePath`, `oldString`, `cmd`) sont associés aux outils de Comedy Harness, et les nombres ou booléens envoyés sous forme de texte sont corrigés.
  - Tout ce qui reste faux retourne au modèle sous forme d’une erreur qu’il peut corriger : « Tool 'x' not found. Available tools: … » ou « Invalid parameters for tool 'x': missing … ».
  - Les appels d’outils écrits en texte (du JSON dans la réponse) sont aussi pris en compte sous ces noms.
- **Garde anti-répétition** (le contrôle de « doom loop » d’OpenCode) : la répétition exacte de l’appel qui vient d’échouer n’est pas réexécutée. Le modèle reçoit l’erreur précédente et on lui dit de changer quelque chose. Relancer la même commande après avoir corrigé un fichier est un autre appel et s’exécute.
- **Rappel de répétition** (celui de DeepSeek Harness) : le même appel qui vient de réussir, refait à la suite, reçoit un rappel d’utiliser le résultat déjà obtenu ; un appel en lecture seule n’est pas exécuté une troisième fois.
- **Les appels écrits en texte** sont exécutés : un appel d’outil JSON dans la réponse, ou un simple `find_guide honest-testing` / `read_file(calc.js)` (outils de consultation uniquement, pour qu’une phrase ne soit jamais exécutée comme une commande). Cela fonctionne aussi dans la CLI.

La CLI du terminal fait de même : la fenêtre dimensionnée selon le prompt, la réparation des appels d’outils, la garde anti-répétition et un prompt court pour les modèles locaux.

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## Petits modèles : appels robustes, rester sur la tâche, finir honnêtement

Ce que se trompe un modèle de 4B à 8B (gemma4:e4b, qwen2.5-coder:7b), et ce que fait le harnais à ce sujet, pour tous les modèles (`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`) :

- **Les appels d’outils cassés sont réparés, pas rejetés.** Avant l’analyse : virgules finales, commentaires, guillemets simples, clés sans guillemets, `True`/`None`, retours à la ligne bruts dans les chaînes, chemins Windows avec des barres obliques inverses simples, guillemets non échappés dans les chaînes, et guillemets et crochets fermants manquants. Les types sont corrigés aussi : `"a.js, b.js"` devient une liste, une liste de lignes devient du texte, un `package.json` envoyé comme objet est écrit en JSON, `"12-14"` devient 12, une modification isolée devient une liste d’un élément. Un appel écrit en texte s’exécute (JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). S’il ne peut toujours pas s’exécuter, l’erreur tient en une ligne avec l’appel exact : `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **Le PC tel qu’il est.** `run_command` utilise Windows PowerShell 5.1, qui n’a pas de `&&` ; `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep` sont réécrits (et le résultat dit comment la commande s’est exécutée). Le prompt nomme ce qui est installé (Node, npm, git ; pas de Python). Un paquet manquant reçoit une seule étape suivante claire (« installe chalk ; l’utilisateur est interrogé d’abord ; puis relance »), un fichier local manquant se distingue d’un paquet manquant, et le message du Store « Python was not found » de Windows est expliqué. Un chemin qui n’existe pas reçoit « Did you mean src/utils.js? ».
- **Mémoire de travail et brouillon.** La tâche de l’utilisateur, ce que ce tour a fait et ce qui reste ouvert sont épinglés après le dernier résultat d’outil de chaque requête, là où la récence aide. Les anciens longs résultats d’outils deviennent des repères d’une ligne (`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`), les derniers (4 pour un modèle local, 10 pour un modèle cloud) restent entiers, et un fichier lu avant une modification ultérieure est marqué périmé. La discussion affichée à l’écran garde tout.
- **Les boucles sont arrêtées avant de tourner.** Un appel identique qui a déjà échoué dans ce tour reçoit `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` La même tentative formulée autrement (le même `old_string`, la même commande) est arrêtée après deux échecs, et trois échecs d’affilée amènent « arrête de deviner, inspecte d’abord ». Une modification ou une commande réussie remet cela à zéro, si bien que relancer les tests après une correction fonctionne toujours.
- **Changer d’approche.** Toute IA reçoit la consigne suivante : quand une façon de faire échoue encore ou donne un mauvais résultat après un essai honnête (une erreur qui revient, ou un résultat qu’elle a vérifié et trouvé faux), elle cesse de la répéter, passe à une méthode plus fiable et dit pourquoi en une ligne. Une image dont les dégradés ou les filtres SVG ne s’affichent pas est refaite en HTML/CSS, par exemple. Une version courte de la règle va aux petits modèles locaux (`SWITCH_RULE` dans `public/textrules.js`). Application et CLI.
- **Mode outils forcé.** Une réponse sans appel d’outil alors que le travail est en attente reçoit un coup de pouce SYSTEM au lieu de terminer le tour : une étape annoncée mais non faite (« je vais maintenant lancer les tests »), une commande écrite pour l’utilisateur, des excuses après une erreur, des étapes de liste de tâches encore ouvertes, « tous les tests passent » juste après une exécution en échec, ou de faux résultats d’outils écrits en texte. Jusqu’à trois coups de pouce de ce genre, six en tout par tour.
- **Vérifié avant « terminé ».** Quand du code a changé, le harnais cherche une fonction renommée encore utilisée sous son ancien nom n’importe où dans le projet (`main.js:1: const { getTotal } = …`) et demande de mettre à jour ces endroits, et demande de lancer la vérification du projet quand rien ne s’est exécuté depuis le dernier changement (`npm test`, `node main.js`, `python -m pytest`). Si le travail est encore cassé quand les coups de pouce sont épuisés, la réponse se termine par une note claire : « Not finished: getTotal was renamed to computeTotal, but it is still used in main.js:1. »
- **Les installations passent par le Garde-téléchargements, pas par la discussion.** Avec la garde activée (par défaut), on dit à tout modèle de lancer la commande d’installation quand la tâche l’exige : Comedy Harness s’arrête et interroge l’utilisateur avec la commande exacte, et sur « non » le modèle s’arrête et dit ce qui manque. (Quand on lui disait aussi de « demander d’abord », gemma4:e4b demandait dans la discussion et s’arrêtait : deux demandes pour un seul téléchargement.) Avec la garde désactivée, les modèles demandent d’abord avec `ask_user`.
- **Pas de triche en supprimant la fonctionnalité.** Un paquet réservé aux modules ES chargé avec `require()` (chalk 6 : `chalk.green is not a function`) reçoit la correction exacte (`require('chalk').default`) et « ne supprime pas le code qui l’utilise ». Une modification qui laisse inutilisé un paquet importé alors qu’il servait avant le dit dans son résultat (« chalk is still imported but no longer used… put it back and fix the real cause »).
- **Indentation.** `read_file` imprime `    7  ` avant chaque ligne, et les petits modèles comptent ces espaces comme de l’indentation. Les modifications remettent chaque ligne à l’indentation propre du fichier (ligne par ligne, même quand le modèle a aplati le bloc), y compris pour les modifications par plage de lignes.
- Les réponses sont débarrassées des propres notes du harnais quand un modèle les recopie.
- **Les fichiers que vous nommez sont vos fichiers.** Un message qui nomme un fichier du dossier de travail (`fix math.js`) reçoit une note disant où il se trouve, que c’est un fichier du projet et non une bibliothèque, un paquet ou un site web, et qu’il faut le lire ; la recherche qui cherche un mot inconnu sur le web l’ignore. gemma4:e4b avait un jour cherché sur le web la bibliothèque « math.js » au lieu d’ouvrir le `math.js` du projet. Application et CLI.
- **Un motif de fichier comme recherche.** `search_files` avec `*.js` (ou `**/*.ts`) comme motif liste ces fichiers par leur nom ; avant, il cherchait le texte « *.js » dans les fichiers et une automatisation avait signalé « no .js files » à côté de `math.js`. Les globs avec une partie de dossier (`src/*.ts`, `**/*.ts`) fonctionnent désormais aussi sous Windows.
- La note de tâche épinglée sous les résultats d’outils d’un assistant ne cite que la première ligne de sa consigne : citée en entier après un fichier d’une ligne, la liste de contrôle du relecteur était prise pour le contenu du fichier.

---

← [Agents et modes](agents.md) · [Toutes les pages](README.md) · [Outils intégrés](tools.md) →
