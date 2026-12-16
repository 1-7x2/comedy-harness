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

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Commandes slash

Toutes les commandes `/` de Comedy Harness, issues d’une seule liste partagée : leurs autres noms, ce qui peut les suivre et où chacune fonctionne (l’application, la CLI du terminal ou un IDE connecté via ACP). Tapez `/` dans la zone de message ou appuyez sur Tab dans la discussion du terminal pour en chercher et en choisir une, ou lancez `/help` dans une discussion. Voir [CLI du terminal et commandes](cli.md) pour `!command`, les options du shell et les outils de discussion.

**Sur cette page :** [Chats](#chats) · [Modes and models](#modes) · [Code](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [Prompts enregistrés](#saved-prompts)

<a id="chats"></a>

## Chats

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Commencer une nouvelle conversation |  | ✓ | ✓ | ✓ |
| `/compact` | Résumer les anciens messages pour libérer du contexte. Ajoutez ce qu’il faut garder : /compact &lt;sujet&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | Démarrer une nouvelle discussion à partir d’un court résumé de celle-ci : /handoff &lt;prochain objectif&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | Les branches de cette discussion : passez à l’une d’elles, ou reportez-y un résumé |  | ✓ | ✓ |  |
| `/rewind` | Annuler les modifications de fichiers de l’IA jusqu’à un message |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | Une question annexe sur ce chat (pas ajoutée) | your question (obligatoire) | ✓ | ✓ | ✓ |
| `/steer` | Pendant que l’IA travaille : elle le lit à sa prochaine étape, sans l’arrêter (Ctrl+Enter) | what to change (obligatoire) | ✓ | ✓ |  |
| `/inject` | Contexte pour la prochaine étape de l’IA, ou pour votre prochain message, sans tour à lui seul | the context (obligatoire) | ✓ | ✓ |  |
| `/recap` | Un court récapitulatif de ce chat : ce qui est fait et ce qui reste |  | ✓ | ✓ | ✓ |
| `/context` | Ce qui remplit la fenêtre de contexte, partie par partie |  | ✓ | ✓ | ✓ |
| `/cost` | Tokens utilisés dans cette discussion (et le coût, si le fournisseur l’indique) |  | ✓ | ✓ | ✓ |
| `/status` | Modèle, mode, dossier, branche, suivi de PR et boucles |  | ✓ | ✓ | ✓ |
| `/insights` | Un rapport sur vos chats : activité, outils, modèles, projets | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Renommer cette discussion : /rename Nouveau nom | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | Dupliquer cette discussion dans une nouvelle |  | ✓ | ✓ |  |
| `/copy` | Copier la dernière réponse |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | Télécharger cette discussion en Markdown |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (obligatoire) |  | ✓ |  |
| `/help` | Afficher les commandes |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Changer de mode, y compris les vôtres : /mode &lt;nom&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Passer en mode Plan | what to plan | ✓ | ✓ | ✓ |
| `/agent` | Passer en mode Agent | what to do | ✓ | ✓ | ✓ |
| `/chat` | Passer en mode Discussion (sans outils fichiers/commandes) | your message | ✓ | ✓ | ✓ |
| `/goal` | Mode Objectif autonome en plusieurs étapes (prompt facultatif) | the goal | ✓ | ✓ | ✓ |
| `/boost` | Mode Boost de raisonnement approfondi et rigoureux (prompt facultatif) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | Entretien interactif d’architecture/conception pour trancher les décisions | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Réflexion : /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | Mode rapide : le modèle rapide des Réglages, ou réflexion coupée (à nouveau : retour) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | Gérer les modèles Ollama locaux |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Code

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Examiner les modifications à la recherche de bugs | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | Auditer les modifications à la recherche de problèmes de sécurité | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | Relire le code récemment modifié pour plus de clarté | what to look at | ✓ | ✓ | ✓ |
| `/verify` | Vérifier le projet de bout en bout | what to check | ✓ | ✓ | ✓ |
| `/e2e` | Tests de bout en bout : /e2e les lance, /e2e ce qu’il faut tester en écrit un | what to test | ✓ | ✓ | ✓ |
| `/init` | Créer ou mettre à jour le fichier d’instructions du projet |  | ✓ | ✓ | ✓ |
| `/deep-research` | Approfondir une question : /deep-research sujet | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything : inspecter une appli, un fichier ou une page (sans texte : l’onglet REA) | an app, file or page | ✓ | ✓ |  |
| `/ide` | Ouvrir le projet actuel dans l’IDE / l’Explorateur |  | ✓ |  |  |
| `/doctor` | Vérification de la configuration : outils, Git, GitHub et environnements |  | ✓ | ✓ |  |
| `/env`, `/environments` | Environnements : dossiers, worktrees et machines distantes |  | ✓ | ✓ |  |
| `/skill-doctor` | Vérifier chaque skill : ce qui ne va pas ou bon à savoir |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Afficher les fichiers modifiés (onglet Fichiers) |  | ✓ | ✓ | ✓ |
| `/branch` | Branches Git : /branch les ouvre, /branch nom bascule dessus | a branch | ✓ | ✓ |  |
| `/pr` | Pull requests GitHub : /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Suivre la PR de cette branche et corriger automatiquement les vérifications en échec : /autofix-pr [numéro] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Changer le dossier de travail | a folder | ✓ | ✓ |  |
| `/add-dir` | Laisser cette discussion travailler aussi dans un autre dossier : /add-dir [chemin] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | Ouvrir le panneau du Navigateur interactif ou aller à une URL | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (obligatoire) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (obligatoire) |  | ✓ |  |
| `/terminal` | Ouvrir un terminal dans le dossier de travail (onglet Terms) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Lire le texte des images jointes |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Palette de couleurs des images jointes |  | ✓ | ✓ | ✓ |
| `/ratio` | Format des images et vidéos de cette discussion : /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Créer un PowerPoint : /ppt sujet | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Créer un document Word : /doc sujet | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Créer une feuille Excel : /sheet ce qu’elle suit | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Note Obsidian : /note sujet, /note add "texte" to Note, /note link A and B, /note search mot | the topic | ✓ | ✓ | ✓ |
| `/vault` | Choisir votre coffre Obsidian (Paramètres → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | Enregistrer des leçons réutilisables ou un SKILL.md de cette session | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Confier une tâche à un agent en arrière-plan : il travaille seul (voir l’onglet Agents) | the task (obligatoire) | ✓ | ✓ |  |
| `/loop` | Répéter un prompt : /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | Planifier une automatisation récurrente |  | ✓ | ✓ |  |
| `/workflow` | Lancer un workflow enregistré : /workflow nom (sans nom : la liste) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Ajouter ou gérer des espaces de travail de projet |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | Ouvrir les Personnalisations (Compétences, Règles, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Recharger les compétences et personnalisations |  | ✓ | ✓ | ✓ |
| `/focus` | Activer ou désactiver le mode concentration (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Ouvrir la CLI du terminal dans une nouvelle fenêtre (mêmes discussions) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Calculatrice exacte : /calc 15% de 240 | a sum, like 15% of 240 (obligatoire) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Lancer des dés : /roll d20, /roll 2d6+3 (sans type = demande quel dé) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Lancer une pièce : /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | Jouer aux échecs contre le modèle de ce chat : /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | Raconter une blague (sans dépenser de tokens) |  | ✓ | ✓ |  |
| `/j`, `/hj` | Blague : l’assistant blagues et jeux de mots lit ce message (/j ou /hj n’importe où dedans) | your joke (obligatoire) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompts enregistrés

Vos propres prompts enregistrés (ajoutés dans **Personnalisations → Compétences**) se lancent aussi avec `/name`, dans l’application comme dans la discussion du terminal. Tout ce que vous tapez après le nom s’ajoute à la fin du prompt, ou prend la place de `$ARGUMENTS` s’il y figure.

---

← [CLI du terminal et commandes](cli.md) · [Toutes les pages](README.md) · [Hooks, extensions et stockage](extend.md) →
