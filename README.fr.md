<p align="center">
  <img src="build/icon.png" width="112" alt="Logo de Comedy Harness">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Un harnais d’agents IA pensé d’abord pour le local, pour Ollama et 36 fournisseurs de modèles cloud.<br>Pas de connexion, pas de compte, pas de synchronisation cloud : vos discussions sont de simples fichiers que vous pouvez exporter et importer.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Dernière version" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="État de la compilation" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/fr/tools.md"><img alt="Outils intégrés : 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.zh-CN.md">中文（简体）</a> |
  <a href="README.md">English</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.id.md">Bahasa Indonesia</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.es.md">Español</a>
</p>

---

### Installation

**Windows**, dans PowerShell :

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** et **Linux**, dans un terminal :

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

La commande télécharge le programme d’installation de la dernière version, le vérifie et l’ouvre. Relancez-la quand vous voulez pour avoir la dernière version. Ou téléchargez vous-même un fichier depuis les [Releases](https://github.com/1-7x2/comedy-harness/releases/latest) :

| Plateforme | Téléchargement |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe` (programme d’installation) ou `comedy-harness-<version>-windows-x64.zip` (portable) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` ou `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` ou `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` ou `comedy-harness-<version>-linux-x64.zip` |
| Android (Comedy Chat, pour les discussions uniquement) | `comedy-chat-<version>-android.apk` |

Les programmes d’installation ne sont pas encore signés, Windows ou macOS peuvent donc vous avertir la première fois que vous en ouvrez un. Le fichier `SHA256SUMS` de chaque release donne la somme de contrôle de chaque fichier.

La configuration propose aussi Ollama, Obsidian, Git et GitHub CLI, met CodeGraph et RTK en place et montre comment s’en servir. Plus dans [La configuration et le désinstalleur](docs/fr/install.md#the-setup-and-the-uninstaller).

La CLI du terminal est fournie avec : tapez `comedy` dans un terminal. Plus de détails dans [Installer et démarrer](docs/fr/install.md).

C’est votre première fois ? Le [guide](https://1-7x2.github.io/comedy-harness/docs/guide/fr/) montre les bases, avec une image pour chacune.

### Modèles

Des modèles locaux via [Ollama](https://ollama.com) (ainsi que LM Studio, llama.cpp ou vLLM), ou 36 fournisseurs cloud comme DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral et xAI. Les clés sont stockées localement (sous Windows, scellées avec votre compte Windows). En savoir plus sur les [modèles et fournisseurs](docs/fr/models.md).

### Agents

Comedy Harness propose cinq modes, que vous choisissez à côté de la zone de message :

- **Agent** - le mode par défaut : lit, écrit et modifie des fichiers, lance des commandes, utilise le navigateur et confie du travail à des agents assistants
- **Plan** - lecture seule : explore, puis termine par un plan que vous validez
- **Objectif** - `/goal` : continue de travailler et de vérifier jusqu’à ce que l’objectif soit atteint
- **Boost** - `/boost` : une rigueur architecturale approfondie pour les changements importants ou délicats
- **Discussion** - discuter et outils web uniquement

Le travail d’équipe est toujours actif : des assistants travaillent en même temps, vous pouvez écrire vos propres agents assistants en Markdown, un assistant peut travailler dans sa propre copie Git, et un assistant relecteur vérifie les fichiers modifiés avant que l’agent ne termine. En savoir plus sur les [agents](docs/fr/agents.md).

### Ce qu’il fait

- **Outils intégrés** : [REA](docs/fr/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/fr/tools.md#codegraph-built-in-a-map-of-the-projects-code), les [serveurs MCP](docs/fr/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), un [onglet Navigateur](docs/fr/tools.md#the-browser-tab-shared-with-the-ai) que vous partagez avec l’IA, des [tâches en arrière-plan](docs/fr/tools.md#background-tasks-what-runs-and-ran-in-a-chat) que tous les modèles peuvent relire, l’[utilisation de l’ordinateur](docs/fr/tools.md#computer-use-the-ai-works-on-your-windows-desktop) et un [studio multimédia](docs/fr/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) pour les images, les sons, les vidéos et la 3D
- **[Des outils qu’elle crée elle-même](docs/fr/tools.md#tools-an-ai-makes)** : quand aucun ne sait faire ce qu’il vous faut, l’IA en crée un. Il vous demande à chaque utilisation, et chaque modèle peut s’en servir et le réparer
- **Recherche web intégrée** : [plusieurs moteurs de recherche à la fois](docs/fr/tools.md#web-search-more-providers), sans clé et sans rien à installer, et vous choisissez combien de résultats une réponse rapporte
- **Demandez à propos de l’application** : [vos discussions, un paramètre, un rappel, ou comment marche quelque chose](docs/fr/tools.md#comedy-harness-itself), dans l’application et dans le terminal
- **De petites tâches, faites exactement** : [Word en PDF, texte sur une photo, visages masqués](docs/fr/tools.md#files-documents-and-data), [mots comptés, mots de passe et QR codes](docs/fr/tools.md#exact-answers)
- **Plugins cachés** pour tous les modèles : [la vision intégrée](docs/fr/plugins.md#hidden-plugin-built-in-vision), [le sélecteur de couleur](docs/fr/plugins.md#hidden-plugin-the-colour-picker), [les images de vidéo](docs/fr/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [l’ouïe](docs/fr/plugins.md#hidden-plugin-hearing) et [les jeux de mots et les blagues](docs/fr/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[Touche Personnelle](docs/fr/features.md#personalization)** : ton, instructions personnalisées, votre surnom et vos pronoms, respectés par chaque modèle dans chaque discussion
- **Mémoire** en trois parties, chacune avec son interrupteur : [Résumé de la Mémoire, Tiré des Discussions et Mémoire du Projet](docs/fr/features.md#memory)
- **Projets** : [environnements Local, Git Worktree, SSH et WSL](docs/fr/git.md#environments-local-git-worktree-ssh-and-wsl), [Git et GitHub](docs/fr/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) avec les pull requests, les tickets, Actions et le Suivi de PR, et les [notes Obsidian](docs/fr/features.md#obsidian-notes)
- **Prudente par défaut** : [les fichiers Markdown du projet lus en premier](docs/fr/agents.md#rules-files), [sa propre branche, toute la suite de tests, une question avant une pull request et le résultat de la CI après](docs/fr/git.md#the-ais-own-branch-tests-and-pull-requests), [un minuteur pendant qu’elle attend](docs/fr/agents.md#waiting-with-a-timer) et [une trace du raisonnement pour chaque réponse](docs/fr/agents.md#the-reasoning-loop-and-its-trace), avec n’importe quel modèle
- **Sécurité** : [préréglages d’autorisation, limites strictes et le Sandbox](docs/fr/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [règles de travail honnête](docs/fr/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (pas de triche sur les tests) et l’[annulation des modifications de fichiers faites par l’IA](docs/fr/agents.md#undo-the-ais-file-changes)
- **En attendant** : [Block Cascade](docs/fr/features.md#what-it-does) dans l’application et le [terminal](docs/fr/cli.md#terminal-cli), et des [échecs](docs/fr/features.md#what-it-does) contre votre modèle avec une analyse complète de la partie
- **Sur votre téléphone** : [Comedy Chat](docs/fr/install.md#comedy-chat-the-android-app), l’application Android pour les discussions, avec une clé API ou les modèles de votre propre PC
- **Partout** : l’application de bureau, la version navigateur et la [CLI du terminal](docs/fr/cli.md#terminal-cli), en 10 langues, sous Windows, macOS et Linux

Voir [toutes les fonctionnalités](docs/fr/features.md#what-it-does).

### Documentation

| Page | Contenu |
| --- | --- |
| [Guide en images](https://1-7x2.github.io/comedy-harness/docs/guide/fr/) | Les bases, une par une : messages, modèles, interrupteurs, menus, clic droit, autorisations |
| [Installer et démarrer](docs/fr/install.md) | L’installer, la démarrer, la configuration et le désinstalleur, passer à un autre appareil |
| [Fonctionnalités](docs/fr/features.md) | Tout en un coup d’œil, les discussions, les documents, les notes Obsidian, les raccourcis |
| [Agents et modes](docs/fr/agents.md) | Les modes, les agents assistants, les automatisations, les outils et guides à la demande, les règles de travail honnête |
| [Modèles et fournisseurs](docs/fr/models.md) | Les fournisseurs, les serveurs de modèles locaux, les prix, l’appel d’outils avec les petits modèles |
| [Outils intégrés](docs/fr/tools.md) | REA, CodeGraph, MCP, l’onglet Navigateur, l’utilisation de l’ordinateur, le studio multimédia et plus encore |
| [Plugins cachés](docs/fr/plugins.md) | Vision, sélecteur de couleur, images de vidéo, ouïe, jeux de mots et blagues |
| [Environnements, Git et GitHub](docs/fr/git.md) | Local, Git Worktree, SSH, WSL, pull requests, tickets, Actions, Suivi de PR |
| [Autorisations et sécurité](docs/fr/permissions.md) | Préréglages, limites strictes, le Sandbox, faire confiance à un dossier |
| [CLI du terminal et commandes](docs/fr/cli.md) | La CLI, les commandes slash, `!command`, la passation et l’export |
| [Commandes slash](docs/fr/commands.md) | Toutes les commandes `/` et où chacune fonctionne |
| [Hooks, extensions et stockage](docs/fr/extend.md) | Hooks, extensions, webhooks, canaux, stockage et traces |
| [Nouveautés et historique](docs/fr/changelog.md) | Les dernières vagues de fonctionnalités, comment il a été construit |

### Contribuer

Les rapports de bugs et les idées sont les bienvenus dans les [Issues](https://github.com/1-7x2/comedy-harness/issues). Avant d’ouvrir une pull request, lisez le [guide de contribution](CONTRIBUTING.md). Pour signaler un problème de sécurité, consultez la [politique de sécurité](SECURITY.md).

### Licence

Comedy Harness est sous [licence MIT](LICENSE). Les bibliothèques fournies dans `public/vendor/` conservent leurs propres licences, listées dans [LICENSES.txt](public/vendor/LICENSES.txt).
