<p align="center">
  <a href="../zh-CN/cli.md">中文（简体）</a> |
  <a href="../en/cli.md">English</a> |
  <a href="../fr/cli.md">Français</a> |
  <a href="../de/cli.md">Deutsch</a> |
  <a href="../id/cli.md">Bahasa Indonesia</a> |
  <a href="../ja/cli.md">日本語</a> |
  <a href="../ko/cli.md">한국어</a> |
  <a href="../pt/cli.md">Português</a> |
  <a href="../ru/cli.md">Русский</a> |
  <a href="../es/cli.md">Español</a>
</p>

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# CLI du terminal et commandes

La CLI du terminal, toutes les commandes slash de l’application et de la discussion dans le terminal, ainsi que `!command`, les tags, les branches, la passation et l’export.

**Sommaire :** [CLI du terminal](#terminal-cli) · [Commandes slash](#slash-commands) · [`!command`, tags, branches, passation et export](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## CLI du terminal

`comedy` est le même agent dans un terminal, et désormais beaucoup plus proche de l’application :

- **Affiche la réponse en continu** pendant qu’elle s’écrit (« Thinking… 1.2k tokens » d’abord). **Échap ou Ctrl+C l’interrompt**, ainsi qu’une commande en cours ; si rien ne s’exécute, Ctrl+C deux fois quitte.
- **Une zone de message comme celle de l’application** (`lib/cli/messagebox.js`), en bas d’un écran propre. **Entrée** envoie, **Maj+Entrée** (ou Ctrl+J, ou `\` et Entrée) fait une nouvelle ligne, et les flèches parcourent votre texte et vos messages précédents. `/` et `@` ouvrent leurs menus, et **Tab** prend la suggestion grise. Un long texte collé devient une courte marque. **Ctrl+G** ouvre le texte dans votre éditeur, **Maj+Tab** change le mode, **Alt+P** les autorisations.
- **Écrivez pendant que l’IA travaille :** votre message est lu après son étape en cours, et la réponse continue au-dessus de la zone.
- **Les discussions sont enregistrées avec celles de l’application** (`sessions/`) : elles apparaissent donc dans la barre latérale de l’application, et l’une comme l’autre peut les poursuivre. `comedy -c` reprend la discussion la plus récente du dossier, `comedy --resume [id]` en choisit une, `comedy sessions` les liste, `/resume <id>` bascule de l’une à l’autre.
- Les **mêmes règles, mémoires, instructions personnalisées, règles d’autorisation, hooks, Sandbox et points de contrôle** que l’application, et ses outils : `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (les assistants s’exécutent un par un), dés, pièce, calculatrice, fichiers Office et notes Obsidian.
- `comedy "why do the tests fail?"` pose la question et reste dans la discussion ; `-p "<prompt>"` (ou `run`) répond puis quitte ; `echo "…" | comedy run -` lit le prompt depuis un tube ; `--output-format json` (un seul objet de résultat) ou `stream-json` (un événement par ligne) pour les scripts ; `--max-turns`, `--effort`, `--yes` (comme Turbo ; les téléchargements demandent toujours), `--perm sandbox`, `--no-save`. Les options inconnues provoquent une erreur au lieu d’être ignorées.
- Vos prompts slash enregistrés fonctionnent dans le REPL (`/review the parser`), ainsi que `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context`, `/btw <question>`.
- Nouveautés dans le REPL : `/doctor`, `/env`, `/pr`, `/branch`, `/copy`, et les commandes de guides `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. Depuis le shell : `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. Les outils GitHub, Environnement, aperçu et bureau fonctionnent aussi dans `run` et dans le REPL.
- D’autres commandes depuis le shell : `comedy trust [list|status|session|restrict|revoke] [path]` (quels dossiers peuvent charger leur propre configuration), `comedy ci-init` (un workflow GitHub pour `/comedy` dans les tickets et les pull requests), `comedy sessions --archived`.
- Vos propres agents assistants et `isolation: "worktree"` fonctionnent aussi dans le `delegate_task` de la CLI. `--title "<name>"` nomme une nouvelle discussion.
- Anthropic et l’API Responses fonctionnent désormais dans la CLI (les résultats d’outils d’une même réponse repartaient auparavant en messages séparés, ce qu’Anthropic refuse).
- **Ce que fait la fenêtre de l’app aussi** : `comedy settings` montre ce que règle la fenêtre des paramètres et le change (`comedy settings style concise`, ou `/settings` dans une discussion). `comedy export-all` et `comedy import-all <file>` (avec `--vault`, aussi les notes de votre coffre Obsidian) emportent tout sur un autre PC, `comedy storage [clean]` et `comedy crash-log` font ce que font les boutons. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>` et `comedy mcp add <name> <address>` changent ce que changent la barre latérale et **Personnalisations**. `/browser` lit une page ou cherche sur le web, et `/chess` joue contre votre modèle : une partie commencée dans le terminal peut continuer dans l’app, et inversement.
- **Block Cascade en attendant** : appuyez sur Ctrl+T pendant qu’une réponse s’écrit, ou tapez `/block-cascade`. Le jeu s’arrête quand la réponse est prête ou que l’IA pose une question, et rien de la réponse n’est perdu. La fenêtre doit avoir 42 colonnes et 23 lignes.
- `comedy upgrade` met à jour Comedy Harness lui-même (uniquement quand `main` sur GitHub est plus récent et entièrement au vert ; le dossier des sources doit être sur `main`, sans rien de non validé). `comedy acp` le lance comme agent ACP pour un IDE ; `comedy setup-ide [--dry-run|--uninstall|--doctor]` connecte les IDE de votre PC. `/offline` liste ce qui ne fonctionnera pas sans Internet ; la bannière affiche « offline » quand il n’y en a pas.
- **Trace du Raisonnement** : `/trace` montre ce que l’IA a pensé, fait et vu au dernier tour ; `/trace save [file]` et `comedy run "…" --trace run.jsonl` l’écrivent en JSON Lines.

<a id="slash-commands"></a>

## Commandes slash

Pour le tableau complet de chaque commande, ses autres noms et où elle fonctionne (application, terminal ou IDE), voir [Commandes slash](commands.md).

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`, et `!command` (voir [`!command`, tags, branches, passation et export](#command-tags-branches-handoff-and-export))

Aussi dans l’application :

- **Environnements et configuration** : `/env` (Environnements), `/doctor` (Vérification de la Configuration), `/add-dir [path]` (un autre dossier dans lequel cette discussion peut travailler ; sans chemin, vous en choisissez un).
- **Git et GitHub** : `/pr` (la fenêtre GitHub ; `/pr 12` ouvre la pull request n° 12, `/pr issues|actions|repos` un autre onglet), `/autofix-pr [number]` (suit la pull request de cette branche, ou la n° indiquée, avec la Correction auto CI activée), `/branch` (l’encadré Git de l’onglet Fichiers ; `/branch <name>` change de branche), `/diff` (l’onglet Fichiers).
- **La discussion** : `/fork` (cette discussion devient une nouvelle discussion), `/focus` (active ou désactive le mode concentration), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (boucles de session), `/copy` (la dernière réponse dans le presse-papiers), `/status` (modèle, mode et autorisation, dossier et environnement, branche, suivi de PR, boucles), `/rename …` (comme `/title`), `/clear` (une nouvelle discussion, comme `/new`), `/reload-skills` (relit les compétences et les personnalisations).
- **Guides** : `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` chargent ce guide et lancent la tâche. Nommer un guide dans votre message (ou `@skill:code-review`) le charge toujours tout seul.

Dans la discussion de la CLI du terminal (REPL), aussi : `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (la dernière réponse dans le presse-papiers) `/clear`, et une commande par nouveau guide : `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. Davantage dans la discussion du terminal : `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode` (voir [`!command`, tags, branches, passation et export](#command-tags-branches-handoff-and-export)).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, tags, branches, passation et export

Dans l’application et dans la discussion du terminal (le REPL) ; les routes du serveur sont nommées. Rien ici ne change la façon dont une discussion est enregistrée : ce sont toujours les mêmes fichiers dans `sessions/`.

- **`!command`** exécute vous-même une commande shell, sans appel au modèle : `!git status`. Elle passe par les mêmes garde-fous que le `run_command` de l’IA (préréglage d’autorisation, liste de blocage, le Garde-Téléchargements demande d’abord), affiche la sortie et le code de sortie, et ajoute à la discussion une courte note `[Shell] $ …` (sortie tronquée à 4 000 caractères) pour que la prochaine réponse de l’IA sache ce que vous avez vu. Dans l’application, tapez `!git status` dans la zone de message : la sortie s’affiche dans une carte **Shell** de la discussion (code de sortie, durée), et une commande sur laquelle vos autorisations demandent reçoit d’abord l’approbation habituelle (`POST /api/shell-escape` : `sessionId`, `ws`, `command`).
- **`/tag <name>`** met un tag à la discussion (`/tag -<name>` en retire un). **`/archive`** la masque des listes de discussions sans la supprimer, **`/unarchive`** la ramène, et `comedy sessions --archived` liste celles qui sont masquées. `POST /api/sessions/tag`, `POST /api/sessions/archive` et `POST /api/sessions/bulk` (`ids`, `action` : `archive`, `unarchive`, `delete`, `export` ou `tag`) font de même pour l’application ; `GET /api/sessions?archived=1|0` filtre la liste. Dans l’application : clic droit sur une discussion → **Archiver** ou **Tags…** (les tags s’affichent sous la forme `#tag` dans la liste), **Afficher les Archivées** sous la liste des discussions, et **Sélectionner Plusieurs Discussions…** (filtre par titre ou `#tag`) pour archiver, taguer, exporter ou supprimer plusieurs discussions d’un coup. `comedy sessions --all` (ou `/sessions all`) liste tous les chats, pas seulement les 25 plus récents.
- **Branches.** `/edit <prompt>` remplace votre dernier message et `/retry` redemande la dernière réponse ; la version précédente est conservée comme branche au lieu d’être jetée. `/tree` liste les branches, `/tree <n>` passe à l’une d’elles, et `/tree summarize <n>` fait résumer une branche par le modèle et reporte le résumé dans celle où vous êtes (`public/sessiontree.js`). Dans l’application, `/tree` ouvre les branches avec **Passer à la Branche** et **Résumer dans Cette Branche**, et Modifier et Réessayer gardent les versions précédentes comme branches (‹ › sur le message). Une discussion dont les branches ont été créées dans le terminal s’ouvre sur sa branche actuelle et garde les autres.
- **`/handoff <next goal>`** démarre une nouvelle discussion à partir de celle-ci : un brouillon ciblé (ce qui a été demandé, les décisions clés, les fichiers touchés, les commandes exécutées, les étapes échouées, où l’on s’est arrêté, plus un court résumé du modèle quand un modèle est actif) s’affiche, et, si vous acceptez, il devient le premier message d’une nouvelle discussion liée à l’ancienne (`handoffFrom`). Dans l’application, le brouillon s’ouvre dans une fenêtre à modifier, avec un résumé du modèle (activé par défaut ; décochez pour éviter l’appel au modèle), et **Démarrer une Nouvelle Discussion** l’envoie.
- **`/compact <focus>`** replie la discussion en précisant quoi garder : `/compact keep the API decisions`. Application et CLI.
- **Export.** `GET /api/export?format=json|html|md` (ajoutez `&ids=<chat>,<chat>` pour certaines discussions, et `&sanitize=1` pour masquer d’abord les secrets et les chemins personnels) donne le JSON importable, une page HTML hors ligne ou du Markdown. Dans le terminal, `/export-html [file] [--sanitize]` enregistre la discussion en cours sous cette page HTML (`lib/exporthtml.js`). Dans l’application, **⇅ Importer / Exporter → Exporter** propose un **Format** (JSON, HTML ou Markdown) et **Masquer les secrets et les chemins personnels** (coché par défaut), et `/export html redact` (ou `md`, `json`) le fait pour la discussion ouverte. **Importer** relit tous ces fichiers : **⇅ Importer / Exporter → Importer**, `/import <file>` dans le terminal ou `comedy sessions import <file>` (`lib/chatimport.js`). Une trace du raisonnement (`.jsonl`) et une partie d’échecs (`.pgn`) conviennent aussi. Seul le JSON contient tout d’une discussion ; des autres fichiers revient ce qu’ils montrent.

---

← [Autorisations et sécurité](permissions.md) · [Toutes les pages](README.md) · [Commandes slash](commands.md) →
