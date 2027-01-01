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

**Sommaire :** [Discussions](#chats) · [Modes et Modèles](#modes) · [Code](#code) · [Git et GitHub](#git) · [Fichiers, Images et Documents](#files) · [Notes et Mémoire](#notes) · [Travaille Tout Seul](#auto) · [Application et Terminal](#app) · [Chiffres et Détente](#fun) · [Prompts Enregistrés](#saved-prompts)

<a id="chats"></a>

## Discussions

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Commencer une nouvelle discussion |  | ✓ | ✓ | ✓ |
| `/compact` | Résumer les anciens messages pour libérer du contexte. Ajoutez ce qu’il faut garder : /compact &lt;sujet&gt; | ce qu’il faut garder | ✓ | ✓ | ✓ |
| `/handoff` | Démarrer une nouvelle discussion à partir d’un court résumé de celle-ci : /handoff &lt;prochain objectif&gt; | le prochain objectif | ✓ | ✓ | ✓ |
| `/tree` | Les branches de cette discussion : passez à l’une d’elles, ou reportez-y un résumé | Terminal: un numéro, ou summarize et un numéro | ✓ | ✓ |  |
| `/rewind` | Annuler les modifications de fichiers de l’IA jusqu’à un message | Terminal: un numéro de la liste | ✓ | ✓ | ✓ |
| `/retry` | Répondre à nouveau au dernier message. L’ancienne réponse reste comme branche |  | ✓ | ✓ | ✓ |
| `/edit` | Modifier votre dernier message et le renvoyer | le nouveau texte | ✓ | ✓ |  |
| `/btw` | Une question annexe sur cette discussion (pas ajoutée) | votre question (obligatoire) | ✓ | ✓ | ✓ |
| `/steer` | Pendant que l’IA travaille : elle le lit à sa prochaine étape, sans l’arrêter (Ctrl+Entrée) | ce qu’il faut changer (obligatoire) | ✓ | ✓ |  |
| `/inject` | Contexte pour la prochaine étape de l’IA, ou pour votre prochain message, sans tour à lui seul | le contexte (obligatoire) | ✓ | ✓ |  |
| `/recap` | Un court récapitulatif de cette discussion : ce qui est fait et ce qui reste |  | ✓ | ✓ | ✓ |
| `/context` | Ce qui remplit la fenêtre de contexte, partie par partie |  | ✓ | ✓ | ✓ |
| `/cost` | Tokens utilisés dans cette discussion (et le coût, si le fournisseur l’indique) |  | ✓ | ✓ | ✓ |
| `/status` | Modèle, mode, dossier, branche, suivi de PR et boucles |  | ✓ | ✓ | ✓ |
| `/insights` | Un rapport sur vos discussions : activité, outils, modèles, projets | nombre de jours, comme 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Renommer cette discussion : /rename Nouveau nom | le nouveau nom | ✓ | ✓ | ✓ |
| `/tag` | Taguer cette discussion : /tag work (/tag -work l’enlève) | un tag | ✓ | ✓ |  |
| `/archive` | Masquer cette discussion dans les listes sans la supprimer |  | ✓ | ✓ |  |
| `/unarchive` | Remettre une discussion archivée dans les listes |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | Épingler ou détacher cette discussion |  |  | ✓ |  |
| `/search` | Chercher des discussions par mots ou #tag : /search &lt;query&gt; | mots ou #tag (obligatoire) |  | ✓ |  |
| `/delete` | Déplacer une discussion dans Supprimés Récemment : /delete [id] |  |  | ✓ |  |
| `/fork` | Dupliquer cette discussion dans une nouvelle |  | ✓ | ✓ |  |
| `/copy` | Copier la dernière réponse |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Enregistrer cette discussion dans un fichier : /export json (en entier), /export md ou /export html | json, md ou html · Terminal: json, md ou html, et un nom de fichier | ✓ | ✓ | ✓ |
| `/md` | Télécharger cette discussion en Markdown | Terminal: un nom de fichier | ✓ | ✓ |  |
| `/import` | Récupérer une discussion enregistrée dans un fichier : JSON, HTML, Markdown, une trace ou une partie d’échecs | Terminal: le fichier | ✓ | ✓ | ✓ |
| `/trace` | Comment la dernière réponse a été obtenue, étape par étape | Terminal: save et un nom de fichier | ✓ | ✓ |  |
| `/sessions` | Lister les discussions de ce dossier | all, pour toutes les discussions |  | ✓ |  |
| `/resume` | Reprendre une autre discussion : /resume &lt;id&gt; | l’id de la discussion (obligatoire) |  | ✓ |  |
| `/help` | Afficher les commandes |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes et Modèles

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Changer de mode, y compris les vôtres : /mode &lt;nom&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Passer en Mode Plan | ce qu’il faut planifier | ✓ | ✓ | ✓ |
| `/agent` | Passer en Mode Agent | ce qu’il faut faire | ✓ | ✓ | ✓ |
| `/chat` | Passer en Mode Discussion (aucune modification de fichier ni commande) | votre message | ✓ | ✓ | ✓ |
| `/goal` | Passer en Mode Objectif : travaille étape par étape jusqu’à ce que l’objectif soit atteint | l’objectif | ✓ | ✓ | ✓ |
| `/boost` | Passer en Mode Boost : planifie d’abord, réfléchit plus longtemps et vérifie son propre travail | ce qu’il faut faire | ✓ | ✓ | ✓ |
| `/grill-me` | Répondre à des questions sur votre projet jusqu’à ce que tout soit décidé | le sujet | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Réflexion : /think off\|on\|low\|medium\|high | off, on, low, medium ou high | ✓ | ✓ | ✓ |
| `/fast` | Mode Rapide : le modèle rapide des Paramètres, ou réflexion coupée (à nouveau : retour) |  | ✓ | ✓ | ✓ |
| `/model` | Choisir le modèle de cette discussion : /model &lt;name&gt; | le nom d’un modèle | ✓ | ✓ | ✓ |
| `/models` | Gérer les modèles Ollama locaux |  | ✓ | ✓ |  |
| `/keys` | Gérer les clés API enregistrées : /keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | Ce que l’IA peut faire sans demander : /perm ask, reads, workspace, sandbox, auto, dontask ou turbo | ask, reads, workspace, sandbox, auto, dontask ou turbo | ✓ | ✓ | ✓ |
| `/style` | Comment les réponses sont écrites : /style concise, explanatory, learning ou default | concise, explanatory, learning ou default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Code

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Examiner les modifications à la recherche de bugs | ce qu’il faut regarder | ✓ | ✓ | ✓ |
| `/security-review` | Auditer les modifications à la recherche de problèmes de sécurité | ce qu’il faut regarder | ✓ | ✓ | ✓ |
| `/simplify` | Relire le code récemment modifié pour plus de clarté | ce qu’il faut regarder | ✓ | ✓ | ✓ |
| `/verify` | Vérifier le projet de bout en bout | ce qu’il faut vérifier | ✓ | ✓ | ✓ |
| `/e2e` | Tests de bout en bout : /e2e les lance, /e2e ce qu’il faut tester en écrit un | ce qu’il faut tester | ✓ | ✓ | ✓ |
| `/init` | Créer ou mettre à jour le fichier d’instructions du projet |  | ✓ | ✓ | ✓ |
| `/deep-research` | Approfondir une question : /deep-research sujet | la question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything : inspecter une application, un fichier ou une page (sans texte : l’onglet REA) | une application, un fichier ou une page | ✓ | ✓ |  |
| `/ide` | Ouvrir ce projet dans votre éditeur ou gestionnaire de fichiers |  | ✓ | ✓ |  |
| `/doctor` | Vérifier vos outils, Git, GitHub et vos environnements |  | ✓ | ✓ |  |
| `/env`, `/environments` | Environnements : dossiers, worktrees et machines distantes | Terminal: discover | ✓ | ✓ |  |
| `/skill-doctor` | Vérifier chaque compétence : ce qui ne va pas ou bon à savoir |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | Est-ce rapide ? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://… | une commande, une adresse ou model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git et GitHub

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Afficher les fichiers modifiés (onglet Fichiers) |  | ✓ | ✓ | ✓ |
| `/branch` | Branches Git : /branch les ouvre, /branch nom bascule dessus | une branche | ✓ | ✓ |  |
| `/pr` | Pull requests GitHub : /pr, /pr 12, /pr issues\|actions\|repos | un numéro, ou issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Suivre la PR de cette branche et corriger automatiquement les vérifications en échec : /autofix-pr [numéro] | le numéro de la pull request | ✓ | ✓ | ✓ |

<a id="files"></a>

## Fichiers, Images et Documents

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Changer le dossier de travail | un dossier | ✓ | ✓ |  |
| `/add-dir` | Laisser cette discussion travailler aussi dans un autre dossier : /add-dir [chemin] | un dossier | ✓ | ✓ |  |
| `/attach` | Joindre un fichier à votre prochain message : /attach &lt;file&gt; (/attach clear les enlève) | un fichier |  | ✓ |  |
| `/browser` | Ouvrir l’onglet Navigateur ou aller à une adresse | une adresse, ou des mots à chercher | ✓ | ✓ |  |
| `/fetch` | Lire une page web : /fetch &lt;address&gt; | une adresse (obligatoire) |  | ✓ |  |
| `/click` | Ouvrir un lien de la dernière page lue : /click &lt;number or text&gt; | un numéro ou du texte (obligatoire) |  | ✓ |  |
| `/terminal` | Ouvrir un terminal dans le dossier de travail (onglet Terminaux) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Lire le texte des images jointes | Terminal: un fichier image | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Palette de couleurs des images jointes | Terminal: un fichier image | ✓ | ✓ | ✓ |
| `/ratio` | Format des images et vidéos de cette discussion : /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… ou default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Créer un PowerPoint : /ppt sujet | le sujet | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Créer un document Word : /doc sujet | le sujet | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Créer une feuille Excel : /sheet ce qu’elle suit | ce qu’elle suit | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes et Mémoire

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Note Obsidian : /note sujet, /note add "texte" to Note, /note link A and B, /note search mot | le sujet | ✓ | ✓ | ✓ |
| `/vault` | Choisir votre coffre Obsidian (Paramètres → Obsidian) |  | ✓ | ✓ |  |
| `/about-me` | Comment l’IA vous écrit et vous appelle | Terminal: tone, nickname, pronouns, instructions… et quoi mettre | ✓ | ✓ |  |
| `/memory` | Ce qui est gardé d’une discussion à l’autre : /memory [summary\|chats\|project\|history], ou /memory add &lt;text&gt; | add, et ce qu’il faut retenir | ✓ | ✓ |  |
| `/learn` | Enregistrer des leçons ou une compétence de cette discussion | ce qu’il faut regarder | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Travaille Tout Seul

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Confier une tâche à un agent en arrière-plan : il travaille seul (voir l’onglet Agents) | la tâche (obligatoire) | ✓ | ✓ |  |
| `/tasks` | Ce qui tourne et a tourné dans cette discussion, et ce qui a été affiché (onglet Terminaux) | Terminal: un id, stop &lt;id&gt; ou clear | ✓ | ✓ | ✓ |
| `/loop` | Répéter un prompt : /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m et ce qu’il faut faire | ✓ | ✓ |  |
| `/schedule` | Planifier une automatisation récurrente |  | ✓ | ✓ |  |
| `/workflow` | Lancer un workflow enregistré : /workflow nom (sans nom : la liste) | le nom d’un workflow | ✓ | ✓ | ✓ |

<a id="app"></a>

## Application et Terminal

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Ajouter ou gérer des projets |  | ✓ | ✓ |  |
| `/tools` | Tous les outils de l’IA dans cette discussion, et ceux qu’elle ne peut pas utiliser ici | un mot à chercher | ✓ | ✓ |  |
| `/skills` | Toutes les compétences et commandes disponibles |  | ✓ | ✓ |  |
| `/customizations` | Ouvrir les Personnalisations (Compétences, Règles, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Recharger les compétences et personnalisations |  | ✓ | ✓ | ✓ |
| `/focus` | Activer ou désactiver le Mode Concentration (Alt+Maj+F) |  | ✓ |  |  |
| `/cli` | Ouvrir la CLI du terminal dans une nouvelle fenêtre (mêmes discussions) |  | ✓ |  |  |
| `/settings` | Ouvrir Paramètres, ou en chercher un : /settings recherche web | ce que vous cherchez · Terminal: un nom, et sa nouvelle valeur | ✓ | ✓ |  |
| `/offline` | Ce qui ne marche pas sans internet |  | ✓ | ✓ |  |
| `/update` | Mettre à jour les plugins et redémarrer les serveurs MCP |  | ✓ | ✓ |  |
| `/login` | Se connecter à un fournisseur avec votre propre application OAuth : /login &lt;provider&gt; | un fournisseur |  | ✓ |  |
| `/logout` | Se déconnecter d’un fournisseur : /logout &lt;provider&gt; | un fournisseur |  | ✓ |  |
| `/statusline` | Afficher la première ligne d’une commande au-dessus de l’invite : /statusline &lt;command&gt; (ou off) | une commande, ou off |  | ✓ |  |
| `/vim` | Touches Vim sur la ligne de saisie, activées ou non |  |  | ✓ |  |
| `/exit`, `/quit` | Quitter la discussion du terminal |  |  | ✓ |  |

<a id="fun"></a>

## Chiffres et Détente

| Commande | Ce qu’elle fait | Ce qui peut suivre | Application | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Calculatrice exacte : /calc 15% de 240 | un calcul, comme 15% of 240 (obligatoire) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Lancer des dés : /roll d20, /roll 2d6+3 (sans type = demande quel dé) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Lancer une pièce : /flip, /flip 5 | combien | ✓ | ✓ | ✓ |
| `/chess` | Jouer aux échecs contre le modèle de cette discussion : /chess, /chess black 5, /chess 3+2, /chess no timer | black, un niveau, une pendule | ✓ | ✓ |  |
| `/block-cascade` | Jouer à Block Cascade (blocs qui tombent), même pendant qu’une réponse s’écrit |  | ✓ | ✓ |  |
| `/joke` | Raconter une blague (sans dépenser de tokens, sauf en Mode Réponse en Plus) |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | Blague : l’assistant blagues et jeux de mots lit ce message (/j ou /hj n’importe où dedans) | votre blague (obligatoire) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompts Enregistrés

Vos propres prompts enregistrés (ajoutés dans **Personnalisations → Compétences**) se lancent aussi avec `/name`, dans l’application comme dans la discussion du terminal. Tout ce que vous tapez après le nom s’ajoute à la fin du prompt, ou prend la place de `$ARGUMENTS` s’il y figure.

---

← [CLI du terminal et commandes](cli.md) · [Toutes les pages](README.md) · [Hooks, extensions et stockage](extend.md) →
