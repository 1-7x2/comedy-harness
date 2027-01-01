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

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Environnements, Git et GitHub

Où travaille une discussion (un dossier local, un worktree Git, SSH ou WSL), et les outils Git et GitHub : branches, pull requests, tickets, Actions et Suivi de PR.

**Sommaire :** [Environnements : Local, Git Worktree, SSH et WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git et GitHub : branches, pull requests, tickets, Actions et Suivi de PR](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [La branche de l’IA, les tests et les pull requests](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## Environnements : Local, Git Worktree, SSH et WSL

Des lieux nommés dans lesquels l’IA travaille, chacun avec ses propres variables et son script de configuration (`lib/environments.js`, `lib/wsl.js`). Ils sont conservés dans `settings.json`.

- **Quatre types.** **Local** (un dossier sur votre PC), **Git Worktree** (un dépôt Git, avec une branche de base et un préfixe de branche, `comedy/` par défaut), **SSH** (hôte, utilisateur, port, fichier de clé et dossier distant, comme un dossier SSH : `ssh://user@host/path`) et **WSL** (une distribution et un dossier Linux : `wsl://<distro>/path`). Dans un dossier WSL, `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files` et `run_command` s’exécutent dans la distribution via `wsl.exe` ; les autres outils demandent un dossier sous Windows.
- **Trouvés pour vous.** `discover` liste les alias d’hôtes de `~/.ssh/config` (et des fichiers qu’il `Include` ; en lecture seule, jamais modifiés), les distributions WSL installées (`wsl --list --verbose`, sans celles que Docker Desktop et Rancher Desktop gardent pour eux), ainsi que la branche Git du dossier, sa branche par défaut et son remote.
- **Variables.** Les paires `KEY=value` d’un environnement accompagnent la discussion quand son dossier est celui de cet environnement : pour `run_command` sur votre PC, dans WSL et par SSH (là sous forme de lignes `export` devant chaque commande), pour les serveurs d’aperçu et pour son script de configuration. Les noms ne peuvent contenir que des lettres, des chiffres et `_`. Les commandes du Sandbox ne les reçoivent jamais.
- **Scripts de configuration.** Chaque environnement peut en avoir un ; il s’exécute dans l’environnement (PowerShell sous Windows, le shell par SSH et dans WSL) et s’arrête au bout de 5 minutes. Sans script, `.comedy/setup.ps1`, `.comedy/setup.cmd` ou `.comedy/setup.sh` du dossier est utilisé.
- **Tester** vérifie qu’il est prêt : le dossier existe (pour un worktree, un dépôt avec au moins un commit), ou `uname` et `pwd` répondent par SSH ou dans WSL.
- Chaque environnement conserve aussi un paramètre Internet et une autorisation par défaut (tous deux « Comme dans Paramètres » tant qu’on n’y touche pas). Ils sont enregistrés avec lui ; l’autorisation par défaut devient celle de la discussion quand vous choisissez l’environnement avec **Utiliser Ici** (voir plus bas), et sinon ce sont l’autorisation propre à la discussion et les Paramètres qui décident de ce que l’IA peut faire.
- **Sûr par défaut.** Lister, découvrir et tester ne demandent rien (sauf en Toujours demander) ; créer, modifier ou supprimer un environnement, exécuter son script de configuration ou ajouter un dossier demande d’abord, sauf en Turbo. Dans le préréglage Sandbox, les commandes ne s’exécutent pas dans les dossiers SSH ou WSL, car on ne peut pas les y confiner au dossier. Si l’image d’un conteneur n’est pas encore sur votre PC, on vous demande avant de la télécharger, même en Turbo.
- **Dossiers Supplémentaires.** `manage_environment` avec `add_dir` ajoute un dossier à la discussion, comme **+ → Ajouter un Dossier** : l’IA peut le lire sans demander à chaque fois (y écrire demande toujours).
- **Plusieurs dossiers dans un environnement.** Un environnement Local ou Git Worktree peut garder jusqu’à 20 autres dossiers en plus du principal (**Autres Dossiers → Ajouter un Dossier** à la modification, ou `folders` dans `manage_environment`). **Utiliser Ici** les ajoute tous à la discussion, comme **+ → Ajouter un Dossier**.
- **Épingles.** **Épingler** sur la carte d’un environnement le garde tout en haut de la liste Environnements (et de `manage_environment list`), marqué d’une épingle. Le modifier garde l’épingle ; **Désépingler** la retire.
- **Dans l’application :** le bouton **Environnements** de la barre latérale, la pastille **Environnements** de la zone de saisie (elle montre l’environnement de la discussion, et `+n` pour les dossiers supplémentaires), **Environnements…** dans le menu des dossiers, le menu de checkout et le menu du titre (clic droit sur le titre de la discussion ou la pastille du dossier), ou `/env`. **Utiliser Ici** l’applique à la discussion : son dossier devient le dossier de travail de la discussion, un environnement Git Worktree règle le mode de checkout sur Git Worktree (les autres sur Checkout Local), et une autorisation par défaut autre que « Comme dans Paramètres » devient celle de la discussion.
- **Aussi :** demandez à l’IA (« ajoute un environnement WSL pour Ubuntu dans ~/app »), qui utilise `manage_environment` (`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`). CLI du terminal : `comedy env` les liste, `comedy env discover`, `comedy env test <name or id>`, et `/env` (`/env discover`) dans le REPL.

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git et GitHub : branches, pull requests, tickets, Actions et Suivi de PR

L’encadré Git du panneau Fichiers et la fenêtre GitHub (`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). Tout ce qui modifie GitHub, pousse ou jette du travail demande d’abord.

- **GitHub CLI (`gh`) par défaut, facultatif dans les Paramètres.** Par défaut (**Utiliser GitHub CLI (gh) par défaut** dans **Paramètres → Modèles et Clés**), Comedy Harness authentifie les outils GitHub (`gh auth token`, gardé en mémoire et jamais exposé à la page) ainsi que les `git push` / `git pull` / `git clone` HTTPS de GitHub (via `gh auth git-credential`, y compris les commandes lancées par l’IA dans `run_command`) par GitHub CLI. Il détecte `gh` même dans les dossiers d’installation standard de Windows avant un redémarrage du shell. Si `gh` n’est pas encore installé ou connecté, Comedy Harness affiche un tutoriel de configuration copiable, propre à l’OS (sous Windows : `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git` et `auth status`). GitHub CLI est facultatif : désactivez-le dans **Paramètres → Modèles et Clés** ou dans la fenêtre GitHub pour utiliser à la place un jeton d’accès personnel (scellé sur votre PC), `GITHUB_TOKEN` / `GH_TOKEN`, ou les identifiants propres de Git.
- **Branches.** Le sélecteur de branche change de branche (une branche qui n’existe que sur `origin` est récupérée pour la suivre), en crée, en supprime (supprimer de force un travail non fusionné redemande) et fusionne la dernière branche par défaut d’`origin` dans la branche courante.
- **Tout Indexer** et **Tout Désindexer** à côté des deux listes (les fichiers en conflit de fusion sont laissés de côté), et Ctrl+Entrée dans le message valide. Pendant que Git travaille, les boutons attendent : un second clic ne valide jamais deux fois.
- **Stashs** : enregistrer (fichiers non suivis compris), regarder dedans fichier par fichier, **Appliquer** (récupérer les modifications et garder le stash), restaurer (pop) et abandonner (drop). Le menu des branches dans la zone de message a une recherche et **Toutes les Branches…**.
- **Conflits de Fusion** : une barre liste les fichiers en conflit, avec **Demander à l’IA de Résoudre** (garder ce que voulaient les deux côtés, retirer les marqueurs, indexer les fichiers) et **Annuler la Fusion**.
- **Notes de relecture sur le diff.** Laissez une note sur n’importe quelle ligne du diff d’un fichier (« Que doit changer l’IA sur cette ligne ? ») ; **Envoyer à l’IA** les envoie toutes comme une seule relecture de vos modifications non validées.
- **La fenêtre GitHub, quatre onglets :**
  - **Pull Requests** : lister, chercher et filtrer (les miennes, relecture demandée), créer, extraire ; détails avec vérifications, commentaires, relectures et fils de relecture (à résoudre) ; fusionner (squash, merge ou rebase), fusion automatique, brouillon ↔ prête, approuver, demander des changements ou commenter, commentaires sur des lignes précises.
  - **Tickets** : lister, lire, créer, commenter, fermer et rouvrir.
  - **Actions** : exécutions de workflows avec leurs jobs et leurs étapes en échec, le journal du job (ou **Demander à l’IA de Corriger** avec le journal joint), **Relancer les Tâches Échouées**.
  - **Dépôts** : vos dépôts, avec recherche, et **Cloner** (éventuellement ajouté comme projet).
- **Ce que l’IA peut y faire sans cloner :** lire les fichiers, le code et les commits d’un dépôt (`github_code`), voir, écrire et publier des releases (`github_releases`), regarder ce qui vous attend (`github_inbox`), et créer ou forker un dépôt. `forge_code`, `forge_releases` et `forge_inbox` font la même chose sur GitLab, Gitea, Forgejo et Codeberg. En mode Plan, elle ne fait que regarder.
- **La pastille PR.** Quand la branche de la discussion a une pull request, la barre du haut affiche une pastille en direct : `#number`, un point d’état (vérifications réussies, en échec ou en cours, fusionnée, fermée) et, quand la pull request est suivie, un œil (ou un éclair avec la Correction auto CI activée). Survolez-la pour voir le titre et l’état ; cliquez dessus pour ouvrir cette pull request dans la fenêtre GitHub. Elle suit les changements de branche, et n’apparaît pas pour les dossiers SSH ou WSL ni dans les fenêtres étroites.
- **Suivi de PR.** Dans les détails d’une pull request, **Suivre la PR** la vérifie chaque minute tant que Comedy Harness tourne (une pull request suivie par discussion) ; `/autofix-pr [number]` en démarre un avec la Correction auto CI activée. Quand des vérifications échouent, que de nouveaux commentaires de relecture arrivent, que la branche a des conflits de fusion, que toutes les vérifications réussissent, ou que la pull request est fusionnée ou fermée, le suivi l’enregistre et l’application de bureau affiche une notification. Tant qu’un suivi est actif, l’application récupère ces événements toutes les 15 secondes. Une pull request fusionnée ou fermée met fin au suivi, tout comme la suppression de la discussion.
  - **Correction Auto CI** : quand des vérifications échouent, que des commentaires de relecture arrivent ou que des conflits apparaissent, l’application envoie d’elle-même un prompt de correction dans la discussion suivie (mis en file d’attente si une réponse est encore en cours) : les vérifications en échec avec la fin du journal du job en échec, les commentaires de relecture non résolus avec fichier et ligne, ou le conflit à résoudre, et l’IA corrige, teste, valide et pousse. Sans Correction auto, l’événement n’est qu’un avis. L’IA peut aussi lire le suivi avec `github_watch_pr` (`status`) et suivre le guide `autofix-pr`.
  - **Archivage Auto** : quand la pull request est fusionnée ou fermée, la discussion est désépinglée et marquée comme archivée (elle reste pour l’instant dans la barre latérale ; il n’y a pas encore de vue des archives).
- **Les outils de l’IA**, pour tous les modèles :
  - `github_prs` : `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues` : `list`, `get`, `create`, `update`, `comment`.
  - `github_checks` : `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`, `wait`.
  - `github_watch_pr` : `watch`, `unwatch`, `status`, `check_now`, avec `auto_fix` et `auto_archive`.
  - `github_repos` : `list`, `search`, `clone`.

  Le dépôt est l’`origin` du dossier (ou `repository: "owner/repo"`). Lire ne demande jamais (sauf en Toujours demander). Tout ce qui modifie GitHub, un clonage, ou un suivi avec `auto_fix` demande d’abord, sauf en Turbo. Le guide `git-github` les explique.
- **CLI du terminal :** `comedy pr` (pull requests ouvertes ; `comedy pr closed` ou `all`), `comedy pr status`, `comedy pr <number>` ; dans le REPL `/pr`, `/branch` (liste, ou `/branch <name>` pour changer) et `/autofix-pr [number]`.

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## La branche de l’IA, les tests et les pull requests

Comedy Harness impose ces règles à tous les modèles dans le code, dans l’application et la CLI (`lib/gitflow.js`, `lib/testgate.js`) :

- **Jamais sur main.** Avant la première modification de l’IA dans un dépôt qui est sur sa branche principale, elle reçoit une nouvelle branche, nommée d’après votre demande et dans le style de vos autres branches. Les modifications non commitées suivent. Si une autre branche est active, elle y reste. Dites « travaille directement sur main » et elle modifie les fichiers là dans cette discussion, jusqu’à ce que vous demandiez une branche ; « commite-le sur main » ne vaut que pour ce message. Ou désactivez la règle dans **Paramètres → Général**.
- **Renommez-la quand vous voulez.** La branche s’affiche dans la zone de message : cliquez dessus pour la renommer ou passer à une autre. Avant un push ou une pull request, l’IA doit elle-même lui donner un nom adapté (`rename_branch`).
- **Toute la suite de tests d’abord.** `git commit` et les pull requests attendent que toute la suite (`npm test`, `pytest`, `cargo test`…) soit passée sur exactement ce contenu. Un seul fichier de test, ou une exécution d’avant la dernière modification, ne compte pas. Si elle échoue pour une autre raison, l’IA vous demande, et « commit quand même » laisse passer.
- **Ensuite elle vous demande.** Après un travail qui a modifié un dépôt avec un distant : ouvrir une pull request, commiter seulement, ou pas maintenant.
- **Puis elle attend la CI.** Après un push, une pull request ou une fusion, l’IA attend les vérifications avant de terminer, sans qu’on le lui demande, sur GitHub, GitLab et Gitea. La ligne au-dessus de la zone de message indique combien sont terminées ; **Ne Plus Attendre**, un message de votre part ou « n’attends pas la CI » met fin à l’attente, tout comme une heure écoulée. Une vérification échouée arrive avec la fin de son journal. Si une vérification a été arrêtée sans erreur, par exemple parce qu’aucune machine macOS n’est jamais venue, l’IA regarde la cause et la relance une fois. Si elle s’arrête encore, ou si une personne l’a arrêtée, la réponse dit pourquoi il n’y a pas de résultat, ce que l’IA a fait et ce que vous pouvez faire. Un projet sans CI n’est pas attendu (`lib/ciwait.js`, `public/ciresult.js`).

Vos propres commits et pushs ne sont jamais retenus.

---

← [Plugins cachés](plugins.md) · [Toutes les pages](README.md) · [Autorisations et sécurité](permissions.md) →
