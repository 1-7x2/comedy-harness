<p align="center">
  <a href="../zh-CN/agents.md">中文（简体）</a> |
  <a href="../en/agents.md">English</a> |
  <a href="../fr/agents.md">Français</a> |
  <a href="../de/agents.md">Deutsch</a> |
  <a href="../id/agents.md">Bahasa Indonesia</a> |
  <a href="../ja/agents.md">日本語</a> |
  <a href="../ko/agents.md">한국어</a> |
  <a href="../pt/agents.md">Português</a> |
  <a href="../ru/agents.md">Русский</a> |
  <a href="../es/agents.md">Español</a>
</p>

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Agents et modes

Comment l’IA travaille dans Comedy Harness : ses modes, les agents assistants, les automatisations, les outils et guides qu’elle charge, et les règles qu’elle suit.

Choisissez la façon de travailler de l’IA avec le sélecteur de mode à côté de la zone de message, ou avec une commande slash :

| Mode | Ce qu’il fait |
|---|---|
| **Agent** | Le mode par défaut. Lit, écrit et modifie des fichiers, exécute des commandes, utilise le navigateur et confie des parties du travail à des agents assistants. |
| **Plan** | Lecture seule. Elle regarde autour d’elle et termine par un plan (`submit_plan`) que vous approuvez avant que quoi que ce soit change. |
| **Objectif** | `/goal` : une boucle autonome qui continue de travailler et de vérifier jusqu’à ce que l’objectif soit atteint. |
| **Boost** | `/boost` : une rigueur architecturale poussée pour les changements importants ou délicats. |
| **Discussion** | Discuter et outils web uniquement. |

Le travail d’équipe est toujours actif dans les modes Agent, Objectif et Boost, sans rien à activer : l’IA confie des parties d’une tâche à des assistants (`delegate_task` ; les assistants lancés ensemble travaillent en même temps), vous pouvez écrire **vos propres agents assistants** (des fichiers Markdown avec leurs propres outils, modèle et instructions), un assistant peut travailler dans **sa propre copie Git** sur une branche, et un assistant relecteur lit et exécute les fichiers modifiés avant que l’agent ait terminé. Vos propres modes personnalisés et vos plafonds de dépenses sont plus bas.

**Sommaire :** [Modes personnalisés et plafonds de dépenses](#custom-modes-and-spend-caps) · [Vos propres agents assistants, et leur propre copie Git](#helper-agents-of-your-own-and-their-own-git-copy) · [Automatisations](#automations) · [Outils et guides à la demande](#tools-and-guides-on-demand) · [Modifications chirurgicales](#surgical-edits) · [Un travail honnête : pas de triche sur les tests, pas de réécritures](#honest-work-no-cheating-on-tests-no-rewrites) · [Fichiers de règles](#rules-files) · [Contexte, jetons et exécution des outils](#context-tokens-and-tool-execution) · [Rapports, bugs en chemin, recherches, et aide pour les petits modèles](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [Bonne interface et gros projets](#good-ui-and-big-projects) · [Où l’IA range les nouveaux fichiers : le dossier Comedy Harness et son brouillon](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [La boucle de raisonnement et sa trace](#the-reasoning-loop-and-its-trace) · [Attendre avec un minuteur](#waiting-with-a-timer) · [Annuler les modifications de fichiers de l’IA](#undo-the-ais-file-changes) · [Des applications livrées prêtes à l’emploi : update.bat et un programme d’installation](#apps-ship-ready-to-use-updatebat-and-an-installer) · [Événements en direct et index des discussions](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## Modes personnalisés et plafonds de dépenses

- **Vos propres modes.** Un fichier Markdown dans `.comedy/modes/` (celui du projet) ou `~/.comedy/modes/` (le vôtre ; celui du projet l’emporte à nom égal) ajoute un mode à côté d’Agent, Plan, Objectif, Boost et Discussion. Les cinq noms intégrés ne peuvent pas être réutilisés (`lib/modes.js`) :
  ```markdown
  ---
  name: docs-only
  description: Writes documentation, never code
  tools: read_file, search_files, write_file, edit_file
  editPaths: "*.md", docs/**
  preset: reads
  ---
  You write and tidy documentation. Never change code.
  ```
  `tools` est la liste d’autorisation (les motifs comme `write_*` fonctionnent ; omettez-le pour tous les outils). `editPaths` limite les endroits où les outils d’écriture de fichiers peuvent écrire, dans le dossier de travail uniquement ; tant qu’il est défini, les commandes ne s’exécutent que si `tools` nomme `run_command`. `preset` est l’autorisation de départ et `model` un modèle facultatif. Le corps est l’instruction supplémentaire du mode. Le serveur applique la liste d’outils et les chemins à chaque appel, y compris dans `run_code`. La commande `/mode` de la discussion du terminal les liste et `/mode <name>` en change. Dans l’application, ils figurent dans le menu des modes avec un badge **Personnalisés**, et `/mode <name>` y fonctionne aussi ; l’IA connaît les règles du mode et ne reçoit que ses outils. `GET /api/modes?ws=<folder>` les liste.
- **Plafonds de Dépenses.** `spendCapChat` (dollars américains par discussion), `spendCapDaily` (toutes les discussions du jour) et `spendWarnAt` (une fraction d’un plafond, `0.8` par défaut) dans `settings.json` (`public/spendcap.js`). Avant chaque appel au modèle, l’application et la discussion du terminal les vérifient : à `spendWarnAt` d’un plafond, elles avertissent une fois, et au plafond l’exécution s’arrête avec un message qui dit quel plafond et combien a été dépensé. Le coût est celui que rapporte le fournisseur (OpenRouter le fait), ou vos `modelPricing` (`{"provider:model": {"input": 0.5, "output": 1.5}}`, en dollars par million de jetons) ; les modèles locaux sont gratuits sauf si vous leur donnez un prix. `GET /api/spend/today` donne le total du jour. Dans l’application, ils se trouvent dans Paramètres → Modèles et Clés → **Prix et Dépenses…**, et une discussion arrêtée par un plafond le dit sous sa dernière réponse.

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## Vos propres agents assistants, et leur propre copie Git

Un agent assistant est un fichier Markdown dans `.comedy/agents/` ou `.agents/agents/` (ceux du projet) ou `~/.comedy/agents/` (les vôtres, pour tous les projets ; celui du projet l’emporte à nom égal) (`lib/agents.js`) :

```markdown
---
name: test-writer
description: Writes and runs unit tests for code it is pointed at
tools: read_file, search_files, write_file, edit_file, run_command
model: ollama:qwen2.5-coder:7b
steps: 30
isolation: worktree
---
You write small, focused tests with the project's own test runner. Run them before you report.
```

- L’agent voit le nom et la description de chaque assistant et lui confie du travail avec `delegate_task` (`agent: "test-writer"`). Omettez `tools` pour les donner tous ; les noms d’outils d’autres harnais (`Read`, `Grep`, `Bash`, `Edit`…) sont compris. `model` vaut `inherit` (le modèle de la discussion) quand il est omis ; `steps` est le nombre de tours d’outils accordés (20, jusqu’à 60). Personnalisations les liste.
- **`isolation: worktree`** (ou `isolation: "worktree"` de `delegate_task` pour n’importe quel assistant) : l’assistant travaille dans sa propre copie Git du projet (`git worktree`, dans `%TEMP%\comedy-worktrees\`), créée à partir du dernier commit, sur une branche `comedy/helper-<name>-<id>`. Quand il a terminé, ses modifications sont validées sur cette branche et la copie est supprimée ; le résultat nomme la branche et ce qui a changé, si bien que plusieurs assistants peuvent modifier les mêmes fichiers sans se gêner. Votre dossier n’est pas touché : le relecteur et les vérifications avant « terminé » laissent donc ces modifications tranquilles. L’onglet Fichiers liste les branches des assistants avec **Voir le Diff**, **Fusionner** et **Supprimer**. Un dossier qui n’est pas un dépôt Git (ou qui n’a pas encore de commit) le dit à la place.
- Le mode de checkout Git Worktree indique désormais quand le dossier contient des modifications non validées (elles ne sont pas dans la nouvelle copie).
- **`.worktreeinclude`** : un fichier à la racine du dépôt (motifs `.gitignore`, un par ligne) qui liste les fichiers locaux ignorés dont un nouveau worktree a aussi besoin, comme `.env.local` ou une configuration de développement. Chaque fichier qui correspond et que Git ignore est copié dans un nouveau worktree, pour le mode de checkout Git Worktree et pour la copie d’un assistant (jamais par-dessus un fichier déjà présent ; 2000 fichiers et 200 MB au plus). Rien n’est copié sans ce fichier.
- **Regarder la branche d’un worktree et la fusionner** (`lib/worktrees.js`) : `GET /api/worktrees/diff?workspace=…&branch=…` montre ce qu’une branche a changé depuis qu’elle a quitté la branche courante, et `POST /api/worktrees/merge` (`workspace`, `branch`, éventuellement `keepConflicts`) la fusionne dans la branche courante. Il refuse tant que le projet a des modifications non validées (il les liste), et en cas de conflit il annule la fusion et liste les fichiers en conflit, sauf si `keepConflicts` laisse la fusion ouverte pour que vous la résolviez. Dans l’onglet Fichiers, **Fusionner** demande d’abord ; en cas de conflit, vous choisissez **Laisser l’IA les Résoudre** (la fusion reste ouverte et l’IA reçoit les fichiers en conflit comme votre message suivant) ou **Je les Corrige Moi-Même**.

<a id="automations"></a>

## Automatisations

Les **Automatisations** (barre latérale, ou le `schedule_task` de l’IA) exécutent un prompt selon un calendrier, chaque exécution dans une nouvelle discussion (« Automatisation : <name> ») dans son dossier de travail, avec son propre modèle et sa propre autorisation. Calendriers : toutes les 15, 30, 60 ou 360 minutes ; chaque jour à une heure donnée ; **une fois** à une date et une heure (elle se désactive ensuite d’elle-même) ; ou **cron** (`minute hour day month weekday`, comme `*/30 9-17 * * MON-FRI` ; plages, pas, noms, et jour du mois ou de la semaine comme le fait cron). La fenêtre montre la prochaine exécution avant l’enregistrement, et la dernière exécution de chaque automatisation (terminée, ou pourquoi elle a échoué) avec **Ouvrir la Discussion**. Une automatisation dont le dossier a été déplacé ou supprimé ne s’exécute pas (avant, elle continuait dans un autre dossier) ; la fenêtre le dit et vous laisse en choisir un nouveau.

- **Le serveur de Comedy Harness les exécute** (`server.js`, `public/schedule.js`), avec l’agent de la CLI du terminal et sans fenêtre, si bien qu’elles continuent quand la page est fermée ou rechargée, tant que Comedy Harness lui-même tourne (application de bureau : tant que sa fenêtre est ouverte ; version navigateur : tant que `server.js` tourne). Avant, elles ne s’exécutaient que page ouverte.
- **Les rappels** sont dans la même fenêtre : un texte et une heure, et une notification s’affiche, sans IA. Voir [Comedy Harness lui-même](tools.md#comedy-harness-itself).
- Personne ne surveille une exécution : tout ce qui demanderait votre accord reçoit la réponse non et les téléchargements ne s’exécutent jamais ; choisissez donc l’autorisation dont elle a besoin (Lecture Auto, Espace de Travail, Sandbox ou Turbo). Une exécution s’arrête à sa limite de temps : 30 minutes, sauf si vous en choisissez une autre. Le formulaire fixe aussi les jours de la semaine, le modèle et le niveau de réflexion, et dit l’horaire avec des mots ; **Dupliquer** en crée une nouvelle à partir d’une autre. Quand une exécution est terminée, une notification le dit et un clic ouvre sa discussion.

<a id="tools-and-guides-on-demand"></a>

## Outils et guides à la demande

Au lieu de mettre chaque outil et chaque guide dans chaque prompt, chaque IA les cherche quand sa tâche en a besoin (le catalogue d’outils partiel d’OpenCode avec une fonction de recherche, et le catalogue de compétences de DeepSeek Harness qui ne contient que des résumés) :

- **Les outils du quotidien sont chargés** : `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. Les autres (`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `read_tasks`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember`…) sont nommés sur une ligne du prompt.
- **`find_tool`** les cherche selon ce que le modèle veut faire (ou par leurs noms exacts) et charge les résultats pour le reste de la discussion. En appeler un par son nom le charge aussi et exécute l’appel. Les modèles locaux y ont droit aussi maintenant (ils les perdaient complètement avant). Sans mot, il donne la liste de tous les outils, par groupes : les outils intégrés, REA, chaque serveur MCP (aussi ceux d’un plugin) et chaque extension, et dit lesquels ne sont pas disponibles en ce moment et pourquoi. `all github`, ou `all` et le nom d’un serveur, donne un groupe avec ce que fait chaque outil.
- **La liste des outils garde son ordre.** Les outils du quotidien viennent d’abord, puis les outils supplémentaires chargés dans l’ordre où ils l’ont été : un nouveau va à la fin, un outil réutilisé garde sa place, et quand plus de 8 sont chargés, celui qui a servi il y a le plus longtemps part. La liste des outils est le début de chaque requête, si bien que le modèle (et le cache de prompt d’un fournisseur) ne la relit pas en entier chaque fois qu’un outil se charge (la règle de DeepSeek Harness pour son cache KV). La CLI du terminal fait de même.
- **Les outils que les mots de l’utilisateur appellent clairement** se chargent avant que le modèle démarre (« tâche de fond » charge `manage_task`, « installer » `package_app`, « patch » `apply_patch`, « clique … sur la page » `web_interact`…), car les petits modèles vont rarement les chercher. Chaque outil supplémentaire chargé reçoit une ligne qui dit quand l’utiliser.
- **`find_guide`** charge un guide par son nom ou par des mots décrivant la tâche (« bonne interface », « installer », « gros projet », « git »). Le prompt nomme les guides, et un message qui en correspond clairement à un reçoit une indication d’une ligne (« This task calls for good-ui: load it with find_guide before you start »). `use_skill` fonctionne toujours, sous son ancien nom.
- **Les guides se chargent tout seuls.** Un message qui nomme un guide (ou dit REA / reverse engineer) le charge avant que le modèle démarre, et les guides qui conviennent à un message sont indiqués dans le prompt. Il n’y a plus de bouton de jointure dans le panneau Tâches ; `@skill:<name>` dans un message fonctionne toujours.
- **Les règles de dossier arrivent au besoin** : l’`AGENTS.md` ou le `COMEDY.md` propre à un sous-dossier est ajouté au premier résultat d’outil dans ce dossier (le fichier du dossier de travail est dans le prompt comme avant).
- **Les longues sorties sont conservées** : un résultat d’outil de plus de 24 000 caractères est enregistré dans `.comedy/outputs/` du dossier de travail, et le modèle en voit le début et la fin et lit le reste par morceaux.

<a id="surgical-edits"></a>

## Modifications chirurgicales

Comment chaque modèle modifie des fichiers existants (`lib/edit.js`), après étude du code d’édition et de patch de DeepSeek Harness et de l’outil d’édition d’OpenCode avec Reverse Engineer Anything :

- `edit_file` cherche d’abord une correspondance exacte avec `old_string`. En cas d’échec, il réessaie, dans l’ordre : sans les numéros de ligne copiés de `read_file` (aussi quand seule la première ligne en manque), avec des `\n` écrits en toutes lettres transformés en sauts de ligne, en ignorant les guillemets et tirets typographiques, les espaces de fin de ligne, l’indentation (le nouveau texte est ré-indenté pour s’ajuster) et l’espacement à l’intérieur des lignes. Chaque passe doit trouver exactement **un** endroit ; deux endroits donnent une erreur qui liste leurs numéros de ligne.
- **Introuvable** montre les lignes les plus proches du fichier, avec leurs numéros, leur degré de ressemblance et la première ligne qui diffère, pour que l’essai suivant puisse les copier.
- **Par numéro de ligne** : `start_line` / `end_line` remplacent des lignes d’après le dernier `read_file` du fichier. Comedy Harness les refuse si le fichier n’a pas été lu dans cette discussion ou a changé depuis.
- Le résultat montre les lignes modifiées avec un peu de contexte, pour que le modèle puisse vérifier sa modification sans relire le fichier. Les fins de ligne propres au fichier (CRLF ou LF) sont conservées.
- `multi_edit` utilise la même recherche de correspondance pour chaque modification (tout ou rien). `apply_patch` calcule d’abord tous les fichiers, avec une correspondance indulgente des blocs, et n’écrit rien si une partie ne convient pas.

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## Un travail honnête : pas de triche sur les tests, pas de réécritures

Les règles auxquelles toute IA est soumise (`public/integrity.js`, vérifiées sur le serveur dans `lib/guard.js`, si bien que l’application, les agents assistants et la CLI les reçoivent toutes) :

- **Les tests existants ne peuvent que s’enrichir.** De nouveaux cas de test sont acceptés, tout comme l’ajout d’un nom à une ligne d’import existante. Refusés : modifier ou supprimer une ligne d’un test existant, supprimer ou déplacer un test, `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]` n’importe où, `if (false)`, `process.exit` ou `jest.mock` ajouté à un test existant, un script `test` qui n’exécute plus les tests (`exit 0`, `echo`, `|| true`), et la même chose via `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>`…). Les tests que la discussion a créés elle-même lui appartiennent.
- **Les fichiers existants sont modifiés, pas réécrits.** `write_file` crée de nouveaux fichiers ; en écraser un existant est refusé (sauf si cette discussion l’a créé), tout comme une modification qui remplace 80 % ou plus d’un fichier de 30 lignes ou plus, ou une redirection shell par-dessus un fichier de code existant. Écraser exige aussi une lecture préalable.
- **Seuls les propres mots de l’utilisateur les lèvent** : « change / mets à jour / modifie le test », « le test est faux », « tu peux modifier les tests », « mets à jour les snapshots », ou « réécris-le de zéro », « tulis ulang ». « Corrige les tests qui échouent » ne compte pas : cela veut généralement dire « fais-les passer ».
- Chaque refus dit pourquoi et quoi faire à la place (corriger le code, ajouter un nouveau cas de test, demander à l’utilisateur). Les guides `honest-testing` et `surgical-edits` expliquent la méthode.

<a id="rules-files"></a>

## Fichiers de règles

Ce que toute IA doit suivre, trouvé comme les gens les rangent, du plus général au plus précis (le plus précis l’emporte) (`lib/rules.js`) :

- **Les vôtres, pour tous les projets** : `~/.comedy/COMEDY.md` (ou `AGENTS.md`) et `~/.comedy/rules/*.md`.
- **Les dossiers au-dessus du projet** : `COMEDY.md` ou `AGENTS.md` dans chaque dossier parent, jusqu’à votre dossier personnel.
- **Le projet** : `COMEDY.md`, `AGENTS.md`, `.comedy/COMEDY.md`, et les dossiers de règles `.agents/rules/` et `.comedy/rules/`.
- **Vos notes privées** : `COMEDY.local.md`, `AGENTS.local.md`.
- Les fichiers de règles propres à d’autres outils d’IA (`CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/`) ne sont pas des règles ici : mettez ce que toute IA doit suivre dans `AGENTS.md` ou `COMEDY.md`. Ceux en Markdown sont tout de même lus comme contexte, voir ci-dessous.
- **Les fichiers Markdown du projet sont lus en premier** (`lib/projectdocs.js`). Avant qu’une IA travaille sur un dossier, Comedy Harness lit lui-même ses fichiers Markdown et transmet ceux qui en disent le plus : une passation, `CLAUDE.md`, le README, un plan, des notes. La quantité dépend du modèle ; les autres sont seulement nommés, et l’IA les ouvre quand la tâche en a besoin. C’est du contexte, pas des ordres. D’un dossier auquel vous ne faites pas encore confiance, seuls les noms sont donnés, et un dossier appelé `DO NOT READ` n’est jamais ouvert.
- Une ligne `@docs/style.md` intègre ce fichier (jusqu’à 4 niveaux). Les fichiers au texte identique ne sont listés qu’une fois, si bien qu’un `COMEDY.md` qui dit seulement `@AGENTS.md` n’ajoute rien.
- Un fichier de règles dont l’en-tête (front matter) contient `paths:` (ou `globs:`) avec des motifs comme `src/**/*.ts` n’est pas dans le prompt : il arrive avec le premier résultat d’outil qui touche un fichier correspondant, comme l’`AGENTS.md` propre à un sous-dossier.
- Personnalisations → Règles liste chaque fichier trouvé et ce qu’il couvre. La CLI du terminal les reçoit désormais aussi, avec vos souvenirs et vos instructions personnalisées.

<a id="context-tokens-and-tool-execution"></a>

## Contexte, jetons et exécution des outils

Comment la boucle de l’agent dépense la fenêtre de contexte du modèle et exécute ses outils, pour tous les modèles, dans l’application et dans la CLI (`public/schema.js`, `public/context.js`, `lib/diff.js`) :

- **Schémas d’outils compacts.** Les schémas d’outils partent avec chaque requête ; ils sont donc réduits, sur le fil, à ce dont un modèle a besoin pour faire un appel : noms, types, obligatoires, valeurs permises, courtes notes. Les parties réservées au validateur (`additionalProperties`, motifs regex, `maximum: 9007199254740991`, `$schema`) sont supprimées et les unions fusionnées (le `update_analysis_settings` de REA liste chacun de ses 28 paramètres comme une branche à part : 9,4 KB, maintenant 1,5 KB). Les modèles locaux reçoivent le profil `tiny` (un seul type simple par champ, notes courtes, imbrication profonde repliée en une ligne de noms de champs) ; les modèles cloud reçoivent `lean`. Les 255 outils de REA : 258 KB comme avant, 164 KB en tiny (37 % de moins) ; les quatre outils REA chargés pour une question sur REA : de 6,0 KB à 3,9 KB par requête. Un schéma compact ne fait jamais que desserrer un schéma (vérifié sur des milliers d’appels générés contre chaque outil REA) ; la réparation d’appels, `find_tool` et les outils eux-mêmes utilisent toujours les schémas complets. `schemaProfile` (`full`, `lean`, `tiny`) dans `settings.json` remplace ce choix.
- **Compactage progressif.** Quand une requête dépasserait 80 % de la fenêtre du modèle, la partie la plus ancienne est repliée en premier : des tours entiers précédents sont résumés par le modèle (fusionnés avec le résumé d’avant ; chaque message reçoit sa part du budget du résumeur, si bien qu’un fait au milieu d’un long collage survit), puis, si nécessaire, les plus anciennes étapes de la tâche en cours deviennent des repères exacts d’une ligne. Le dernier message et les étapes les plus récentes ne sont jamais repliés, et un appel d’outil n’est jamais séparé de son résultat. Les messages repliés restent à l’écran ; une carte dit ce qui a été replié (« environ 30k → 15k sur 33k jetons »). Si le modèle ne parvient pas à écrire un résumé, une simple liste de ce qui s’est passé est utilisée. `/compact` replie toujours tout d’un coup.
- **Sortie des outils dimensionnée selon la fenêtre.** Les résultats de la dernière étape peuvent occuper jusqu’à 40 % de la fenêtre ; les plus anciens, encore montrés en entier, un cinquième (modèles locaux : 16 000 caractères au plus). Le milieu est coupé, le début et la fin sont conservés, et un fichier de sortie enregistré est nommé.
- **Jetons et coût.** Pour chaque réponse, les jetons en entrée, en sortie et en cache (et le coût, quand le fournisseur en communique un, comme OpenRouter ; il n’y a pas de liste de prix inventée), les jetons par seconde pour les modèles locaux, les totaux par discussion, assistants compris : sur chaque réponse, dans l’infobulle du compteur de contexte et avec `/cost` (application et CLI ; `comedy run` affiche le total à la fin). Points d’accroche pour les plugins : `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **Regroupement et courts-circuits.** Les lectures d’une même réponse qui n’exigent aucun accord (`read_file`, `list_dir`, `search_files`, `web_fetch`…) s’exécutent en même temps, jusqu’à 6, avec les résultats dans l’ordre demandé ; les assistants lancés ensemble le faisaient déjà. Dès que l’utilisateur refuse un appel, le reste de cette réponse est ignoré ; une modification d’un fichier dont la modification précédente dans la même réponse a échoué est ignorée aussi (« relis-le d’abord »). Chaque appel reçoit tout de même une réponse.
- **Modifications parallèles sûres.** Les modifications d’un même fichier s’exécutent l’une après l’autre (`lib/filelock.js`) : `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` et l’annulation d’un seul bloc s’attendent mutuellement par fichier, si bien que deux appels simultanés ne peuvent pas s’écraser (le même fichier sous une autre graphie, un lien symbolique ou une casse différente est le même fichier ; les modifications de plusieurs fichiers les verrouillent dans un ordre fixe). Un fichier que vous ou une commande avez modifié après sa lecture par l’IA est repéré avant d’être écrasé : la modification est refusée avec « changed since you read it, read it again before editing » (`lib/guard.js`).
- **Coupures de réseau.** Le Wi-Fi qui disparaît, un VPN qui se reconnecte, un DNS qui ne répond pas ou une connexion réinitialisée ne mettent pas fin au tour (`public/netretry.js`). Une panne a son propre budget de nouvelles tentatives de 10 minutes, distinct de celui d’un fournisseur occupé, avec des attentes qui commencent à 2 secondes, doublent jusqu’à une minute et sont randomisées ; une attente se termine plus tôt dès que l’ordinateur est de nouveau en ligne. Une réponse coupée au milieu reprend là où elle s’est arrêtée au lieu de recommencer ; aucun appel d’outil de cette étape n’a encore été exécuté, donc rien ne s’exécute deux fois. Une réponse du fournisseur (une mauvaise clé, une limite de débit) n’est pas une panne. Un modèle local qui refuse la connexion n’est pas relancé, puisqu’il ne tourne pas. Application et CLI.
- **Orienter l’IA pendant qu’elle travaille** (`public/steering.js`). Dans l’application, `Ctrl+Enter` (ou `/steer <text>`) atteint le tour en cours à son étape suivante, après les appels d’outils de l’étape courante ou avant la fin du tour, sans l’arrêter. `/inject <text>` n’ajoute que du contexte : il rejoint le tour à son étape suivante, ou le prochain message que vous envoyez quand rien ne s’exécute, et ne démarre aucun tour de lui-même. `Enter` seul fait de même pour un travail en plusieurs étapes : l’IA finit l’étape en cours, lit votre message et ajoute ce qui est nouveau à sa liste de tâches. Une ligne au-dessus de la zone permet de le modifier, de le reprendre ou de le laisser attendre la fin de la réponse ; **Paramètres → Général** fait attendre tous les messages. Une simple réponse, sans étapes, se termine d’abord. Pendant que l’IA pose une question, ce que vous tapez est votre réponse. La discussion du terminal a les mêmes `/steer <text>` et `/inject <text>` pendant qu’un tour s’exécute, tout comme n’importe quelle autre ligne tapée dans un terminal pendant un travail ; les commandes et les lignes reçues par un tube attendent la fin du tour.
- **Un plan qui peut changer** (`public/tasklist.js`). Pour un travail en plusieurs étapes, l’IA tient une liste de tâches avec `todo_write` : vous la voyez sous sa réponse et dans **Tâches**. Une étape qui s’avère inutile quitte la liste, ou y reste comme ignorée, avec la raison. Une étape ignorée n’est pas du travail en attente : l’IA n’y est pas renvoyée et elle ne compte pas. De même dans l’application, le terminal et les IDE.
- **Les commandes s’affichent en continu, et Arrêter les arrête.** `run_command` montre sa sortie dans la carte de l’outil (et dans la CLI) pendant qu’elle s’exécute. Arrêter met maintenant aussi fin à la commande et à tout ce qu’elle a lancé ; avant, elle continuait jusqu’à son délai.
- **Appels d’outils dans `run_code`.** Chaque appel d’outil que fait un script `run_code` est listé sous sa carte pendant qu’il s’exécute (l’outil, un court aperçu de ce qu’il a reçu, ✓ ou ✗ et sa durée) et reste avec la discussion, si bien que la carte n’est pas un bloc opaque. La discussion du terminal les affiche comme des lignes `↳`, et `--output-format stream-json` les envoie comme des événements `tool_progress`.
- **Du code qui a besoin de votre accord.** Quand un script `run_code` veut faire une chose pour laquelle on vous demande, la carte habituelle apparaît dessous, et le script attend votre réponse. Ce que vous autorisez pour cette discussion vaut aussi pour la suite du script. Si vous refusez, le script sait pourquoi et peut continuer sans cela.
- **De vrais diffs.** Les modifications montrent un diff unifié du fichier (ajouts, suppressions, contexte, numéros de ligne) dans la carte de leur outil et dans l’onglet Fichiers, avec des totaux exacts d’ajouts et de suppressions. Le texte de résultat du modèle lui-même ne change pas.
- **« 18,2k avant compactage auto ».** À côté du compteur de contexte, combien de jetons il reste avant que la requête suivante soit compactée (le même calcul que celui du contrôle de compactage, si bien qu’il atteint 0 exactement à ce moment). L’infobulle donne les chiffres exacts. La CLI l’affiche après chaque tour.
- **`/context`** montre ce qui remplit la fenêtre, partie par partie : les instructions de base, les fichiers de règles, vos instructions personnalisées, les souvenirs, le résumé des tours repliés, les outils envoyés maintenant et ceux chargés plus tard, les messages, les résultats d’outils, les images, la place réservée à la réponse, ce qui est libre et la distance jusqu’au compactage auto.
- **`/btw <question>`** pose une question annexe sur la discussion (le modèle voit ses derniers messages) et montre la réponse dans une fenêtre. Rien n’est ajouté à la discussion, si bien que le travail en cours n’est pas perturbé. Application et CLI.
- Vérifications : `npm test` (ou `node --test scripts/checks`) : schémas, compactage, utilisation, diffs, rapports, recherches, Big Brain, fenêtres Ollama, vision intégrée, sélecteur de couleur, règles d’autorisation, fichiers de règles, points de contrôle, hooks, formats d’échange, le Sandbox et les autres limites strictes, notebooks, ressources et prompts MCP, l’en-tête d’API et la politique de sécurité de la page, ainsi que les Environnements, GitHub et les outils d’aperçu.

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## Rapports, bugs en chemin, recherches, et aide pour les petits modèles

Pour toute IA de Comedy Harness (modèles cloud et locaux, tous les modes, agents assistants et CLI) :

- **Un rapport à la fin d’une tâche** (`public/report.js`). Une tâche qui a utilisé des outils se termine par **Modifié**, **Ajouté**, **Corrigé au passage**, **Vérifié** (ce qui a été exécuté et ce que cela a montré) et **Non fait ou non vérifié**. Quand une réponse n’a pas de rapport, le harnais en ajoute un à partir du journal des outils (fichiers modifiés avec les totaux +/−, fichiers ajoutés, commandes avec leurs codes de sortie) ; quand le rapport du modèle omet un fichier qu’il a modifié, le fichier est nommé. Jamais sur la seule parole du modèle.
- **Bugs corrigés au passage.** On dit à toute IA de corriger les petits bugs manifestement évidents qu’elle croise, même en dehors de sa tâche (et de décrire les bugs importants ou flous au lieu de les modifier ; les tests ne sont jamais affaiblis). Le relecteur du travail d’équipe les cherche aussi. Les petits modèles reçoivent en plus le **balayage de bugs** de Big Brain (ci-dessous), car une règle seule ne suffisait pas : gemma4:e4b a lu `price * 9` sous un commentaire « 10 % de réduction » quatre fois sans jamais le mentionner, jusqu’à ce que le balayage lui montre le code.
- **Chercher plutôt qu’abandonner** (`public/lookup.js`). On dit à toute IA dotée de la recherche web de chercher un nom, un terme ou une erreur qu’elle ne connaît pas au lieu de demander à l’utilisateur de l’expliquer. Quand une réponse abandonne tout de même (« MCP is not a concept I know », « provide more context on what X is »), le harnais cherche une fois et le modèle répond de nouveau à partir des résultats. Garde-fous : seulement pour une réponse qui dit clairement qu’elle ne sait pas ; seulement pour des mots écrits par l’utilisateur (jamais un terme que le modèle a lui-même amené) ; jamais à propos des affaires ou fichiers de l’utilisateur ; une fois par tour, jamais pour ce qui a déjà été cherché, et la seconde réponse n’est pas revérifiée ; des résultats qui ne mentionnent pas le terme comptent pour rien trouvé, et la réponse le dit alors. « MCP » est expliqué à toute IA (comme « REA ») : le Model Context Protocol, le fonctionnement de REA, quels autres serveurs sont connectés, et comment en connecter un (voir Serveurs MCP plus haut).
- **Big Brain** (`public/plugins/bigbrain.js`, caché). Pour tous les modèles, les faits exacts que les petits modèles ratent sont calculés dans le code et placés à côté du message, et une réponse qui les contredit reçoit le bon fait en complément : les lettres d’un mot (strawberry a 3 r), quel nombre décimal est le plus grand (9.9 > 9.11), les nombres premiers (391 = 17 × 23), les jours de la semaine et le nombre de jours entre deux dates. Les petits modèles (14B et moins, ou des noms comme mini/nano/lite/7b) et tout modèle dont la réflexion est sur Désactivé ou Faible reçoivent aussi une courte aide à la réflexion, une note pas à pas sur les questions piège et les problèmes en énoncé, et le balayage de bugs : une fois qu’une tâche qui a modifié du code est terminée et fonctionne, une question ciblée avec le code sous les yeux (« pour chaque fonction, compare ce que dit son commentaire ou son nom avec ce qu’elle fait »). En rejouant la vraie requête : 0 sur 3 ont trouvé le bug sans le code montré, 3 sur 3 avec.

<a id="good-ui-and-big-projects"></a>

## Bonne interface et gros projets

- **Bonne interface** : sur tout message qui parle d’une interface utilisateur (une page, un écran, un formulaire, un tableau de bord, un HUD de jeu, dans plusieurs langues), le prompt oriente toute IA vers le guide `good-ui`, qu’elle charge avec `find_guide`. Le guide couvre la mise en page et une échelle d’espacement, la typographie, des jetons de couleur à contraste lisible et un thème sombre, de vrais boutons et des champs étiquetés, le focus, les états de chargement, vide et d’erreur, l’accessibilité, des tailles du téléphone au bureau, et la vérification du résultat avant de le déclarer terminé.
- **Gros projets** : le guide `big-projects` (commencer par `list_dir` en profondeur 2 et le README et le manifeste, puis chercher au lieu de tout lire) est indiqué quand un message concerne un projet entier. Les outils de fichiers filtrent d’eux-mêmes (`lib/scan.js`) :
  - Ignorés : dépendances, sorties de compilation, caches, environnements virtuels, `.git`, tout ce qui est dans `.gitignore`, fichiers de verrouillage, fichiers minifiés et source maps, binaires, et fichiers de plus de 1 MB.
  - `list_dir` les marque (et accepte `depth` de 1 à 4 pour une arborescence) ; `search_files` dit ce qu’il a ignoré ; `read_file` lit les gros fichiers par morceaux.
  - Pour regarder malgré tout à l’intérieur de l’un d’eux, donnez son chemin.

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## Où l’IA range les nouveaux fichiers : le dossier Comedy Harness et son brouillon

Deux emplacements propres à l’IA, tous deux hors de vos projets (`lib/workfolders.js`, `public/scratchpad.js`) :

- **Le dossier Comedy Harness** (`Documents\Comedy Harness`, ou le dossier de `COMEDY_OUTPUT_DIR`) est l’endroit où vont les fichiers terminés quand une discussion n’a pas de dossier de projet. Il a un sous-dossier par type de fichier : `Images`, `Documents`, `Videos`, `Sounds`, `3D`, et `Projects\<name>` pour une application entière. Toute IA en est informée. Un fichier écrit en vrac dans le dossier est déplacé dans le bon sous-dossier selon son type (`.png` dans `Images`, `.docx` dans `Documents`…), un dossier nommé `images` ou `media\images` est fondu dans `Images`, et un dossier que l’IA a inventé à cet endroit (`cheese-guide\index.html`) va sous `Projects`, pour que le dossier ne se remplisse pas de fichiers égarés.
- **Captures d’Écran** : chaque image que l’IA prend de l’écran ou d’une page Web est enregistrée dans `Documents\Comedy Harness\Screenshots`, nommée d’après l’outil, l’heure et le site. Elles restent jusqu’à ce que vous les supprimiez, même si leur discussion est supprimée.
- **Le brouillon** est un dossier privé pour chaque discussion (`scratch\<chat id>` dans le dossier de données) pour les ébauches, les rendus d’essai et les scripts temporaires. L’IA écrit `scratchpad/draft.png`, et l’application et la CLI le transforment en vrai chemin avant l’exécution de l’appel. Le dossier est un dossier autorisé pour cette discussion : il n’a donc besoin d’aucune approbation, et seul le fichier terminé vous est remis. `GET /api/scratch?sessionId=…` liste le contenu du brouillon d’une discussion, `POST /api/scratch/keep` (`sessionId`, `path`, éventuellement `workspace`) copie un fichier dans le dossier du projet ou dans le dossier Comedy Harness (jamais par-dessus un fichier existant), et `POST /api/scratch/clear` le vide. L’onglet Fichiers liste le brouillon d’une discussion avec **Garder**, **Ouvrir le Dossier** et **Vider le Brouillon**. Le brouillon d’une discussion supprimée est retiré au démarrage dès qu’il a une semaine.

<a id="the-reasoning-loop-and-its-trace"></a>

## La boucle de raisonnement et sa trace

Tous les modèles travaillent dans la même boucle : réfléchir, agir, regarder le résultat, recommencer, puis répondre (`public/react.js`, `public/turnloop.js`).

- **Réflexion et Recherche** est un seul bloc dans la discussion : les réflexions, les recherches Web et les pages lues qui se suivent, chaque étape avec son titre et les sites utilisés. Il est ouvert pendant que l’IA y travaille et se ferme quand la réponse commence ; cliquez dessus pour le rouvrir.
- **Trace**, sous une réponse, montre tout le chemin étape par étape : ce que l’IA a pensé, ce qu’elle a fait, ce qui est revenu et le temps de chaque partie. **Copier** la donne en texte, **Enregistrer** en fichier `.jsonl`. Elle est lue dans la discussion elle-même : les anciennes discussions en ont donc une aussi.
- **Les modèles qui ne savent pas appeler d’outils** fonctionnent aussi en modes Agent, Objectif et Boost : ils écrivent une décision à la fois, et Comedy Harness l’exécute avec les mêmes autorisations et vérifications.
- **Plus d’étapes ?** L’IA a une dernière réponse pour dire ce qu’elle a et ce qui n’est pas fait, au lieu de s’arrêter sans rien dire. Il en va de même quand elle ne fait que répéter des appels qui ne changent rien. Si toutes les modifications d’un fichier ont échoué, la réponse le dit, quoi qu’affirme le modèle.
- CLI : `/trace`, `/trace save [file]` et `comedy run "…" --trace run.jsonl`.

<a id="waiting-with-a-timer"></a>

## Attendre avec un minuteur

Quand l’IA attend quelque chose de long (une compilation, une suite de tests, un téléchargement), elle règle un minuteur et dort au lieu de vérifier sans cesse (`sleep_timer`, `lib/sleeper.js`, `public/waitplan.js`).

- **Elle estime le temps.** Le premier minuteur correspond à la durée habituelle de la même commande, ou à une minute. Ensuite elle suit la progression affichée par le programme : plus court si ça va plus vite que prévu, plus long si ça va moins vite, 30 minutes au plus.
- **Elle se réveille plus tôt** quand la tâche se termine, quand le texte attendu apparaît ou quand vous envoyez un message.
- Une ligne au-dessus de la zone de message montre le minuteur, le temps restant et la progression, avec **Réveiller Maintenant**.

<a id="undo-the-ais-file-changes"></a>

## Annuler les modifications de fichiers de l’IA

Avant que `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` ou `package_app` modifient un fichier, une copie est conservée, par discussion et par message (`lib/checkpoints.js`, dans `checkpoints/` à côté des discussions ; supprimée avec la discussion). Avec les instantanés de tout l’espace de travail (ci-dessous), les changements faits par des commandes sont couverts aussi ; sans Git sur votre PC, ils ne le sont pas.

- **Il suffit de demander** : dites à l’IA d’annuler son travail (« annule ça », « remets comme avant ») et elle le fait (`undo_changes`) : le dernier tour, toute la discussion ou un fichier, y compris ce que les commandes ont changé. Une annulation peut aussi être annulée. Elle demande d’abord si cela écraserait quelque chose que vous avez modifié depuis (Turbo ne demande jamais).
- **Onglet Fichiers** : **Rétablir** sur un fichier le remet comme il était avant que cette discussion le modifie (un fichier créé par la discussion est supprimé) ; **Annuler Toutes les Modifications de Fichiers** le fait pour tous les fichiers.
- **Modifications Depuis Votre Dernier Message** (onglet Fichiers, avec les instantanés de tout l’espace de travail activés) : chaque fichier que le dernier tour a modifié dans le dossier du projet, commandes comprises, chacun avec son diff en parties. **Rétablir la Partie** remet une partie en place et laisse le reste ; `/rewind` peut aussi l’annuler.
- **Livrables** : quand un tour a modifié des fichiers dans le dossier du projet, une carte sous sa dernière réponse les liste (ajoutés, modifiés ou supprimés, lignes ajoutées et supprimées ; les fichiers que l’IA a remis sont marqués) avec **Relire**, qui ouvre l’onglet Fichiers.
- **`/rewind`** (ou `Alt+Shift+Z`, ou **Remonter…** dans le menu du titre) liste vos messages, du plus récent au plus ancien, avec les fichiers que l’IA a modifiés à chaque tour. Les messages que vous avez envoyés pendant que l’IA travaillait sont aussi dans la liste. Chacun de vos messages a en plus un bouton **Remonter** dans la discussion. Choisissez-en un et la façon de revenir en arrière :
  - **Code et Discussion** : les fichiers reviennent comme avant ce message, et la discussion y revient ; votre message attend de nouveau dans la zone de saisie. Ce que l’IA a mis en route ensuite revient aussi en arrière : les tâches en arrière-plan et les assistants s’arrêtent, les discussions qu’elle a lancées vont dans Supprimées Récemment, et ce qu’elle a planifié ou mémorisé est comme avant. On vous demande d’abord, avec tout dans une liste. Ce qui est déjà parti, comme un push ou une pull request, reste, et les commits Git aussi.
  - **Code Uniquement** : les fichiers reviennent ; les messages restent.
  - **Discussion Uniquement** : la discussion revient à ce message ; les fichiers restent tels quels.

  Ce qui a suivi le message est conservé comme une branche vers laquelle vous pouvez revenir (‹ ›, comme après Modifier et Réessayer). Les modes de code sont désactivés pour un message après lequel aucun fichier n’a changé. Les annulations précédentes sont listées avec **Annuler Cette Annulation**. Clic droit sur l’un de vos messages → **Annuler les Modifications de Fichiers à Partir d’Ici…** équivaut à Code uniquement.
- **Modifier ou réessayer** un message précédent demande s’il faut aussi remettre les fichiers en place, pour que la nouvelle réponse parte de là où partait l’ancienne.
- Un fichier modifié ensuite par vous ou par une commande est nommé avant d’être écrasé. L’état avant une annulation est conservé lui aussi (« Avant une annulation précédente »), si bien qu’une annulation peut être annulée. L’onglet Fichiers suit : une annulation retire les fichiers de sa liste, et annuler cette annulation les y remet.
- CLI : `/rewind`, ou `comedy rewind [chat]`.
- **Instantanés de tout l’espace de travail** (`lib/snapshots.js`, activés par défaut ; `"workspaceSnapshots": false` dans `settings.json` les désactive ; exige Git dans le PATH). L’application et la CLI marquent le début et la fin de chaque tour, et le dossier du projet est pris en instantané avant et après chaque `run_command`. Ce que les commandes ont changé pendant un tour rejoint alors les copies de fichiers de ce tour, si bien que **`/rewind` et Rétablir annulent aussi ce que les commandes ont changé**, pas seulement ce qu’ont fait les outils de fichiers. Les instantanés sont un dépôt Git à part dans le dossier de données (`snapshots/`), jamais dans le `.git` du projet, et ils fonctionnent dans des dossiers qui ne sont pas des dépôts Git. Ils suivent `.gitignore` et la même liste d’exclusion que les outils de fichiers (dépendances, sorties de compilation, binaires), ignorent les fichiers de plus de 2 MB (256 KB pour les binaires) et gardent les 80 derniers tours d’une discussion. Un dossier trop lent à prendre en instantané (plus de 4 secondes pour une commande) ne garde que les repères de tour.
  - `POST /api/snapshots/revert-hunk` remet en place un bloc du diff d’un fichier (`ws`, `file`, `hunkIndex` ou `hunkHeader`, éventuellement `sessionId` et `turn`) et laisse le reste de la modification intact. Si `hunkIndex` et `hunkHeader` sont donnés ensemble, le bloc à cet indice doit toujours avoir cet en-tête (le fichier a pu changer depuis son affichage), sinon rien ne change.
  - `GET /api/snapshots/net?sessionId=…&turn=…` donne le diff net d’un tour : ce que le tour entier a changé dans le dossier, du début à la fin, quel que soit le nombre d’étapes et de commandes. `&live=1` compare le début du tour avec le dossier tel qu’il est maintenant (l’onglet Fichiers l’utilise).

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## Des applications livrées prêtes à l’emploi : update.bat et un programme d’installation

Toute IA de Comedy Harness (modèles cloud et locaux, modes Agent, Objectif et Boost, agents assistants et CLI du terminal) termine une application qu’elle construit avec deux éléments dans le dossier de l’application :

- **`update.bat`**, toujours nommé ainsi. Double-cliquez dessus et tout est à jour : il ferme l’application si elle tourne, récupère le dernier code avec `git pull` (uniquement dans un dépôt git avec une branche distante), met à jour les dépendances (npm, pip), recompile l’application, recompile le programme d’installation, dit où il se trouve et attend une touche. `update.bat nopause` fait la même chose sans attendre.
- **`installer\<App>-Setup-<version>.exe`**, recompilé à chaque exécution de `update.bat` avec IExpress, qui fait partie de Windows (rien à télécharger). Il s’installe pour l’utilisateur courant dans `%LOCALAPPDATA%\Programs\<App>`, avec des raccourcis dans le menu Démarrer et sur le Bureau et une entrée dans Paramètres > Applications pour le désinstaller. Il n’est pas signé, si bien que Windows peut afficher « Windows a protégé votre ordinateur » la première fois : Informations complémentaires > Exécuter quand même.

Fonctionnement :
- Une règle de `public/textrules.js` dit à tout modèle de le faire. En mode Plan, le plan se termine par cette étape ; en mode Chat, la réponse inclut `update.bat` ou propose le mode Agent.
- L’outil `package_app` écrit les deux à partir d’un modèle testé (`lib/ship.js`). Il reconnaît les applications web simples, Node, Electron, Python, .NET, Go et Rust. La compétence `update-and-installer` (dans `skills/`) donne les détails pour chaque type d’application.
- `package_app` vérifie ce qu’on lui donne : les chemins écrits depuis le dossier de travail (`pomo/index.html` pour l’application dans `pomo`) sont corrigés, un chemin qui n’existe pas est refusé en disant ce qui ne va pas, et les lignes de commentaire ou de remplissage sont retirées des commandes.
- Vérifications du harnais, au plus une fois chacune par message :
  - L’agent a créé une nouvelle application mais s’est arrêté sans `update.bat` ni programme d’installation : il reçoit un passage de plus, avec ce qui manque.
  - Il a appelé `package_app` mais n’a jamais exécuté `update.bat`, donc il n’y a pas encore de fichier d’installation : il reçoit un passage de plus pour l’exécuter. Si `update.bat` a échoué, un passage de plus pour le corriger.
  - Il a répondu à « construis-moi une application » par du code dans la discussion, ou a dit avoir créé des fichiers sans en écrire aucun (les petits modèles locaux font cela) : il reçoit un passage de plus avec le vrai contenu du dossier.
  - Si le passage supplémentaire ne règle rien, une note à la fin de la réponse dit ce qui manque encore, si bien que « j’ai construit le programme d’installation » ne reste jamais affiché quand il n’y en a pas.
- Le Garde-Téléchargements regarde à l’intérieur des scripts qu’une commande exécute. Quand `update.bat` installe des paquets ou récupère du code, l’exécuter demande d’abord. Les fichiers `.bat` et `.cmd` sont toujours enregistrés avec des fins de ligne Windows, sinon `cmd` les lit de travers.
- Pas pour de petites modifications de quelque chose qui n’est pas une application, des scripts ponctuels, des bibliothèques, ni quand vous dites « pas de programme d’installation ». Sous macOS et Linux, le script est `update.sh`, et il n’y a pas de `.exe` d’installation.

<a id="live-events-and-the-chat-index"></a>

## Événements en direct et index des discussions

- **Flux d’événements en direct.** `GET /api/events` est un flux Server-Sent Events de ce que fait Comedy Harness, pour toutes les surfaces à la fois (`lib/runtime/event-bus.js`) : `tool.start` / `tool.end`, `session.saved` / `session.deleted`, `files.changed`, `hook.ran`, `task.started` / `task.stopped`, `automation.started` / `automation.finished`, `snapshot.turn` et `workspace.merged`. Comme tout appel `/api`, il exige l’en-tête propre à l’application : lisez-le donc avec `fetch`. `?since=<seq>` (ou `Last-Event-ID`) rejoue ce que vous avez manqué parmi les 500 derniers événements, et un événement `bus.gap` dit quand c’est trop ancien. `?types=tool.start,tool.end` et `?sessionId=<chat>` le restreignent. Un client trop lent pour suivre est déconnecté au lieu de retarder le serveur. `GET /api/events/stats` montre les compteurs, l’observateur de dossiers, l’index des discussions et si les instantanés sont actifs.
- **Recherche dans les discussions.** Retrouver une discussion précédente (`search_chats`, « qu’avons-nous fait la dernière fois ? ») utilise un index SQLite en texte intégral, `chat-index.sqlite` dans le dossier de données (`lib/chatindex.js`, le `node:sqlite` intégré à Node). Les fichiers de discussion restent la seule source de vérité : l’index est reconstruit à partir d’eux et mis à jour quelques secondes après l’enregistrement d’une discussion. Là où `node:sqlite` n’est pas disponible, la recherche se replie sur l’ancien index JSON (`chat-index.json`).

---

← [Fonctionnalités](features.md) · [Toutes les pages](README.md) · [Modèles et fournisseurs](models.md) →
