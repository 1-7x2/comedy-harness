<p align="center">
  <a href="../zh-CN/extend.md">中文（简体）</a> |
  <a href="../en/extend.md">English</a> |
  <a href="../fr/extend.md">Français</a> |
  <a href="../de/extend.md">Deutsch</a> |
  <a href="../id/extend.md">Bahasa Indonesia</a> |
  <a href="../ja/extend.md">日本語</a> |
  <a href="../ko/extend.md">한국어</a> |
  <a href="../pt/extend.md">Português</a> |
  <a href="../ru/extend.md">Русский</a> |
  <a href="../es/extend.md">Español</a>
</p>

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Hooks, extensions et stockage

Les façons d’étendre Comedy Harness (hooks, extensions, sidecars, webhooks et canaux) et comment il garde en ordre le stockage, les traces de durée et la mémoire.

**Sommaire :** [Hooks](#hooks) · [Extensions, sidecars, webhooks et canaux](#extensions-sidecars-webhooks-and-channels) · [Stockage, traces et entretien de la mémoire](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## Hooks

Vos propres commandes (ou adresses web) qui s’exécutent à certains moments du travail de l’IA, pour toutes les IA de l’application et de la CLI (`lib/hooks.js`). `~/.comedy/hooks.json` est à vous ; le `.comedy/hooks.json` d’un projet ne s’exécute qu’après que vous l’avez autorisé dans Personnalisations → Règles, et redemande quand le fichier change.

```json
{ "hooks": {
  "PreToolUse":       [{ "matcher": "run_command|write_file", "command": "node .comedy/check.js", "timeout": 30 }],
  "PostToolUse":      [{ "matcher": "edit_file", "command": "npx prettier --write \"$env:COMEDY_FILE\"" }],
  "UserPromptSubmit": [{ "command": "node .comedy/context.js" }],
  "SessionStart":     [{ "command": "git log --oneline -5" }],
  "Stop":             [{ "url": "http://localhost:9000/done" }],
  "PreCompact":       [{ "command": "echo compacting >> .comedy/log.txt" }]
} }
```

Un hook reçoit l’événement en JSON sur son entrée standard (ou comme corps de POST) : `event`, `session_id`, `workspace`, et `tool_name`, `tool_input`, `tool_output` ou `prompt` selon le cas (`COMEDY_EVENT`, `COMEDY_TOOL` et `COMEDY_FILE` sont aussi définis). **Le code de sortie 2** l’arrête (l’appel d’outil, ou le message, qui reste dans la zone de saisie), avec ce qu’il a écrit sur stderr comme raison. Du JSON sur stdout peut dire `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}` ; du texte brut est une note pour l’IA. `matcher` est une expression régulière sur le nom de l’outil. Les commandes s’exécutent comme `run_command` (PowerShell). Un hook qui échoue ou dépasse le délai n’arrête rien.

**Les événements** (`HOOK_EVENTS` dans `lib/hooks.js`) : `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation` et `ElicitationResult`. La CLI du terminal déclenche désormais les mêmes événements que l’application, avec les mêmes champs (tous sauf `WorktreeCreate`, `WorktreeRemove` et `FileChanged`, que le serveur déclenche pour les worktrees et les fichiers surveillés de l’application). `comedy run --output-format stream-json --include-hook-events` affiche chaque hook exécuté comme un événement.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## Extensions, sidecars, webhooks et canaux

Quatre façons d’ajouter vos propres éléments à Comedy Harness avec votre code. Chacune exécute du code sur votre PC : rien ne démarre donc tant que vous ne l’avez pas approuvé, et une approbation vaut pour ce fichier précis : modifiez-le et la question est reposée. Elles fonctionnent dans la version navigateur et dans l’application de bureau (les routes sont dans `lib/extroutes.js`). Dans l’application, Personnalisations → **Extensions et Sidecars** liste les extensions (activées ou non, **Faire Confiance** pour celles d’un projet, leurs panneaux), les sidecars (**Approuver**, **Démarrer**, **Arrêter**, **Redémarrer**, **Journaux**), les questions des canaux qui vous attendent et la forge Git du dossier, avec **Recharger les Extensions** ; Paramètres → Général → **Webhooks…** modifie l’écouteur et ses règles et montre les dernières réceptions.

- **Extensions** (`lib/extensions.js`) : des fichiers ESM dans `~/.comedy/extensions/` (`*.mjs` ou `<name>/index.mjs`), dans le `.comedy/extensions/` d’un projet (demande votre accord et un dossier de confiance) ou dans le dossier `extensions/` d’un plugin activé. Une extension exporte `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels` ou `compaction` (ou `defineMod({…})`). `/reload` dans la discussion du terminal, ou `POST /api/reload`, les recharge sans redémarrage. `GET /api/extensions?workspace=…` les liste, `POST /api/extensions/trust` (`workspace`, `key`, `trust`) en approuve une et `POST /api/extensions/toggle` en active ou désactive une.
- **Sidecars** (`lib/sidecars.js`) : un programme maintenu en marche à côté de l’application. Un `sidecar.json` dans `~/.comedy/sidecars/<name>/` ou dans un plugin activé comporte `command`, `args`, `cwd`, `env`, `autoStart` et `restart` (un sidecar qui plante est relancé après 1 seconde, délai doublé jusqu’à 60, 10 fois au plus par défaut). `GET /api/sidecars` les liste avec leur état, `POST /api/sidecars/approve`, `start`, `stop` et `restart` les pilotent, et `GET /api/sidecars/logs?name=…` montre les 500 dernières lignes de sortie.
- **Webhooks entrants** (`lib/webhooks.js`) : un écouteur séparé, désactivé par défaut. Dans `settings.json`, `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}` ; il reste sur votre PC sauf si vous changez `host`. Une règle a un `path`, les `events` qu’elle accepte (`*` pour tous), un `secret` et une `action` : `notify` (une note), `automation` (lancer l’une de vos Automatisations, `automationId`) ou `cli` (une exécution sans interface avec votre `prompt`, son `permission` et son `model`). Une requête doit porter une signature HMAC-SHA256 valide (dans le style `X-Hub-Signature-256` de GitHub), sauf si la règle indique `allowUnsigned`. `GET /api/webhooks/deliveries` montre les 100 dernières réceptions.
- **Canaux** (`lib/channels.js`) : des adaptateurs de discussion qu’un plugin, une extension ou un sidecar enregistre (une messagerie, par exemple) peuvent recevoir des messages, répondre et vous demander d’approuver un appel d’outil par message. `GET /api/channels` les liste avec ce qui attend une réponse ; `POST /api/channels/<id>/approval` (`id`, `decision`) répond.
- **Autres hébergeurs Git.** Outre les outils GitHub, l’IA dispose de `forge_prs`, `forge_issues`, `forge_checks` et `forge_repos`, qui fonctionnent aussi avec **GitLab** (`glab` s’il est installé, sinon un jeton dans les Paramètres ou `GITLAB_TOKEN`) et **Gitea / Forgejo** (un jeton dans les Paramètres ou `GITEA_TOKEN` / `FORGEJO_TOKEN`), choisis d’après le `git remote` du dossier ; un hébergeur auto-hébergé se place dans le paramètre `forges` (`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…` indique sur quel hébergeur se trouve un dossier et si vous êtes connecté (`lib/forge.js`). `comedy ci-init` écrit `.github/workflows/comedy.yml`, un workflow qui lance l’agent du terminal de Comedy Harness quand quelqu’un écrit `/comedy` sur un ticket ou une pull request (`--dry-run` l’affiche, `--force` l’écrase, `--out`, `--trigger`, `--model`, `--perm` et `--max-turns` le modifient) ; ajoutez une clé de fournisseur d’IA dans les Secrets du dépôt.

<a id="storage-traces-and-memory-upkeep"></a>

## Stockage, traces et entretien de la mémoire

- **Stockage et nettoyage** (`lib/retention.js`). `GET /api/storage` montre ce que Comedy Harness conserve et qui peut être nettoyé, et `POST /api/storage/clean` (`dryRun`, `categories`, `retentionDays`) le supprime. Seuls partent les fichiers plus vieux que `retentionDays` (30 par défaut, dans `settings.json` ; `0` signifie Jamais : rien ne part selon l’âge) : les sorties d’outils trop volumineuses dans `.comedy/outputs/`, les copies de points de contrôle orphelines, les anciennes données de snapshots, les anciennes captures d’écran de l’IA et ce que d’anciennes commandes ont affiché. Les discussions et les paramètres ne sont jamais touchés. Un nettoyage s’exécute aussi tout seul de temps en temps tant que le serveur tourne. Dans l’application : Paramètres → Général → **Stockage et Traces…** (ce qui est conservé, combien de temps : de 7 jours à un an ou Jamais, et **Nettoyer Maintenant**, qui explique pourquoi quand rien n’est assez ancien pour être supprimé).
- **Traces de durée** (`lib/telemetry.js`). Les étapes de chaque tour (chargement du modèle, premier jeton, génération, outils, hooks, compactage) sont conservées sous forme de spans dans `telemetry/<chat>.json` du dossier de données, clés et jetons retirés. `GET /api/telemetry?sessionId=…` les lit. Rien ne quitte votre PC sauf si vous définissez `otlpEndpoint` (l’adresse d’un collecteur OTLP/HTTP JSON) ; il est vide par défaut. La discussion du terminal enregistre les mêmes spans, et `/insights` dans l’application se termine par une cascade de durées des derniers tours de la discussion. Le point de terminaison se règle dans Paramètres → Général → **Stockage et Traces…**.
- **Nettoyage de la mémoire (Auto-Dream)** (`lib/memorystore.js`). `POST /api/memories/consolidate` (`dryRun`, `apply`, `useModel`, `staleDays`) fusionne les souvenirs en double, laisse l’énoncé le plus récent l’emporter quand deux se contredisent et élague les anciens ; avec `dryRun`, il se contente de rapporter. `"memoryConsolidation"` dans `settings.json` le lance tout seul quand l’application est inactive (activé par défaut). Dans la fenêtre Mémoire de l’application : **Consolider en Veille (Auto-Dream)**, et **Consolider Maintenant**, qui montre ce qui changerait avant de le faire. Cela ne touche que Tiré des Discussions : [Infos Enregistrées et Mémoire du Projet](features.md#memory) ne sont jamais réécrites.
- **Terminaux.** L’outil `read_terminal` de l’IA lit la fin d’un terminal que vous avez ouvert dans le panneau Terminaux (lecture seule, jusqu’à 500 lignes ; `GET /api/terms/recent?id=…&lines=…`). Avec `"persistentTerminals": true`, les shells et leur historique vivent dans un hôte en arrière-plan et survivent à un redémarrage du serveur (Paramètres → Général → **Garder les terminaux actifs quand l’application se recharge**). Dans la zone de message, `@terminal` joint la sortie récente d’un terminal.
- **Étiquette du routeur automatique.** Avec `router:auto`, la discussion du terminal affiche quel modèle elle a choisi pour un tour et pourquoi (`auto → <model>`) et garde cette étiquette dans sa ligne d’état. L’application l’affiche sur le bouton du modèle.
- **Mises à jour sans Git.** Pour une installation sans dossier de sources, `GET /api/self-update/plan` peut proposer une version GitHub à la place : il nomme le fichier et sa taille, rien n’est téléchargé avant `POST /api/self-update/confirm` (`confirm: true`, `tag`), et le téléchargement est vérifié avec le `SHA256SUMS` de la version avant l’installation. En cas de différence, il est supprimé. Dans l’application, le bouton Mettre à jour demande d’abord, en nommant le fichier et sa taille.
- **Nettoyage du Sandbox.** `POST /api/sandbox/cleanup` (`all: true`) reprend les autorisations de dossiers accordées à l’utilisateur du bac à sable Windows pour les projets (voir le bac à sable du système plus haut) : Paramètres → Autorisations → **Nettoyer les Autorisations de Dossiers du Bac à Sable**.

---

← [Commandes slash](commands.md) · [Toutes les pages](README.md) · [Nouveautés et historique](changelog.md) →
