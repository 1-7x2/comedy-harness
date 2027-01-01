<p align="center">
  <a href="../zh-CN/install.md">中文（简体）</a> |
  <a href="../en/install.md">English</a> |
  <a href="../fr/install.md">Français</a> |
  <a href="../de/install.md">Deutsch</a> |
  <a href="../id/install.md">Bahasa Indonesia</a> |
  <a href="../ja/install.md">日本語</a> |
  <a href="../ko/install.md">한국어</a> |
  <a href="../pt/install.md">Português</a> |
  <a href="../ru/install.md">Русский</a> |
  <a href="../es/install.md">Español</a>
</p>

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Installer et démarrer

Comment installer et démarrer Comedy Harness (application de bureau, version navigateur ou terminal), ce que font la configuration et le désinstalleur, et comment transférer vos discussions sur un autre appareil.

**Sommaire :** [L’installer](#install-it) · [Le démarrer](#start-it) · [La configuration et le désinstalleur](#the-setup-and-the-uninstaller) · [Compiler et utiliser les programmes d’installation](#building-and-using-the-installers) · [Comedy Chat, l’application Android](#comedy-chat-the-android-app) · [Passer à un autre appareil](#moving-to-another-device) · [Où se trouvent les choses](#where-things-live)

<a id="install-it"></a>

## L’installer

**Windows**, dans PowerShell :

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** et **Linux**, dans un terminal :

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

La commande télécharge le programme d’installation de la dernière version, le vérifie avec son SHA-256 et l’ouvre. Relancez-la quand vous voulez pour avoir la dernière version : vos discussions et vos paramètres restent. Les fichiers de chaque version, portables compris, sont aussi dans les [Releases](https://github.com/1-7x2/comedy-harness/releases/latest).

<a id="start-it"></a>

## Le démarrer

**Application de bureau :** ouvrez **Comedy Harness** depuis le menu Démarrer ou le bureau (Windows), depuis Applications (macOS) ou depuis vos applications (Linux). Le zip portable n’a pas besoin d’installation : décompressez-le n’importe où, ou sur une clé USB, et ouvrez `Comedy Harness.exe`.

**Version navigateur :** tapez `comedy serve` dans un terminal et ouvrez http://127.0.0.1:7777. Elle travaille sur les mêmes discussions et les mêmes paramètres que l’application. Si Windows garde ce port pour lui, elle en prend un libre, et le terminal montre l’adresse.

**CLI du terminal (intégrée) :** cliquez sur le bouton `>_` en bas de la barre latérale ou tapez `/cli` pour l’ouvrir dans sa propre fenêtre ; elle travaille sur les mêmes discussions et les mêmes paramètres que l’application. Depuis un terminal : `comedy` pour la discussion interactive, ou n’importe quelle commande de la CLI comme `comedy run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Liens dans les prompts :** collez un lien avec votre question (`https://site.org What is this?`) et l’agent l’ouvre d’abord, puis répond à partir de la page, avec n’importe quel modèle. Les liens que vous tapez deviennent rouges, comme les liens dans les réponses, une fois confirmé qu’ils pointent vers un vrai site.

**Mises à jour :** quand GitHub propose une version publiée plus récente que votre copie et que toutes ses vérifications sont au vert, un bouton **Mettre à Jour** apparaît à gauche du mode concentration (et la bannière de la CLI affiche `Update Now (run 'comedy upgrade' to update version)`). Les changements de la branche `main` qui ne sont pas encore dans une version publiée n’affichent rien.

**Après une mise à jour**, Comedy Harness se rouvre tout seul, sous Windows, macOS et Linux. Une petite fenêtre montre ce qui se passe jusqu’à ce que l’application soit de nouveau ouverte. Si la mise à jour échoue, la version que vous aviez s’ouvre à la place. Une copie installée télécharge la nouvelle version, la vérifie, la met en place et se rouvre ; une copie où elle ne peut pas écrire (un paquet système, une AppImage), ou dont le dossier contient aussi d’autres fichiers, vous dit où est le fichier.

**Depuis le dossier source :** sous Windows, `update.bat` ferme Comedy Harness et compile l’application à partir du code du dossier. Lancez d’abord `git pull`, ou utilisez `update.bat pull` pour faire les deux. Si Comedy Harness est aussi installé sur votre PC, la copie installée reçoit également la nouvelle version, et le menu Démarrer ouvre donc la même. La copie installée reste telle quelle si elle est plus récente, si elle est ouverte ou si le dossier est sur une autre branche que `main`. Sous macOS et Linux, compilez l’application avec `npm run package:mac` ou `npm run package:linux`, puis lancez `node scripts/installer/installed.mjs` pour mettre à jour la copie installée.

**Écran de chargement :** pendant l’ouverture, l’application vérifie que vos paramètres, discussions, modèles, outils et connexion internet sont là et fonctionnent. **Passer** (ou Échap) le ferme aussitôt ; désactivez-le dans **Paramètres → Général**.

L’application, le terminal et la version navigateur partagent un même dossier pour les discussions et les paramètres (voir plus bas) : une discussion créée dans l’une apparaît dans les autres. Les discussions sont enregistrées pendant qu’une réponse s’affiche encore, puis à nouveau à la fermeture de la fenêtre : un plantage ou une fermeture brutale fait perdre au plus quelques secondes. Une discussion fermée au milieu d’une réponse le signale quand vous la rouvrez (« Cette réponse s’est arrêtée quand Comedy Harness s’est fermé. Envoyez « continue » pour la laisser reprendre. »).

<a id="the-setup-and-the-uninstaller"></a>

## La configuration et le désinstalleur

La configuration Windows, l’application macOS ouverte depuis son image disque et, sous Linux, **Comedy Harness Setup** dans l’archive (ou son `install.sh`) ouvrent la même fenêtre de configuration (`electron/setupmode.js`, `lib/setup/`). Elle demande votre langue et le dossier, puis montre une liste à cocher : **Ollama**, **Obsidian**, **Git** et **GitHub CLI**. Chacun vient de la version officielle de son éditeur et est vérifié avec le SHA-256 que GitHub indique (sous Windows, aussi la signature de l’éditeur) avant d’être lancé ; ce qui est déjà sur le PC est signalé. Les outils propres à Comedy Harness viennent toujours aussi, dans son dossier de données, pour que rien ne manque plus tard : Node.js quand le PC n’en a pas d’assez récent, CodeGraph, RTK, et les serveurs de langage et formateurs. REA n’en fait pas partie : l’application installe REA d’elle-même à son premier démarrage.

Viennent ensuite les guides d’Ollama (le lancer, télécharger un modèle, lui parler dans un terminal), d’Obsidian (un coffre, des dossiers, des notes, le Markdown) et de GitHub (un compte, `gh auth login`, `gh auth setup-git`, votre nom et votre e-mail), avec les étapes pour Windows, macOS et Linux. **Paramètres → Général → Guide de Configuration…** ouvre un autre guide, dans l’application : comment utiliser Ollama, Obsidian et GitHub dans Comedy Harness (où cliquer, et des questions à essayer qui vont directement dans la zone de message), avec un bouton **Installer** pour un programme qui n’est pas encore sur le PC. Une copie installée sans la configuration (un zip portable, le `.deb`) affiche ce guide à son premier démarrage. La configuration peut aussi mettre les commandes `comedy` et `gh` dans votre terminal, et une application installée garde une simple copie de son code dans son dossier de données, pour que le CLI du terminal et les connexions aux IDE marchent sans le dossier source.

**Désinstaller** (Applications installées, ou **Paramètres → Général → Désinstaller Comedy Harness…**) ouvre la fenêtre du désinstalleur. Elle supprime tout ce que Comedy Harness a mis sur le PC : le dossier de l’application, le fichier d’installation utilisé, les programmes téléchargés, ses caches, ses raccourcis et son entrée dans Applications installées, le démarrage à l’ouverture de session, les liens `comedy://`, ses connexions aux IDE et navigateurs, et la commande `comedy`. Ce qui ne peut pas être récupéré une fois supprimé est gardé, sauf si vous le décochez : vos discussions, vos paramètres et clés, les fichiers que l’IA a créés pour vous, vos propres compétences et règles dans `~/.comedy`, et le travail inachevé dans ses copies worktree de Git. Les programmes installés par la configuration (Ollama et ses modèles, Obsidian, Git) ne partent que si vous les cochez ; vos coffres Obsidian et vos projets ne sont jamais touchés. Le dossier de l’application disparaît un instant après la fermeture de la fenêtre. Une désinstallation silencieuse garde tout ce qui ne peut pas être récupéré : `"<dir>\Comedy Harness.exe" --uninstall --silent` (une installation plus ancienne a aussi `"<dir>\uninstall.cmd" /S`).

<a id="building-and-using-the-installers"></a>

## Compiler et utiliser les programmes d’installation

Chaque OS dispose d’un script facultatif de programme d’installation autonome sous `scripts/installer/`, qui n’utilise que des outils déjà fournis avec l’OS (pas de téléchargement de NSIS, WiX, Inno Setup ou `appimagetool`). Ils prennent un dossier d’application déjà empaqueté (`--app <dir>`, `--out <dir>`) et ne lancent jamais `electron-packager` eux-mêmes.

- **Windows :** `npm run installer` compile `dist/comedy-harness-<version>-windows-x64.exe` : un petit programme d’installation avec l’icône et la version de l’application, compilé avec le compilateur C# fourni avec Windows (.NET Framework 4), suivi de l’application empaquetée en un seul zip. Ouvert, il décompresse l’application dans un dossier temporaire derrière une petite fenêtre à l’icône de l’application, puis ouvre de là la fenêtre de configuration. Celle-ci place elle-même l’application dans `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, sans script ni demande d’administrateur), avec un raccourci dans le menu Démarrer (raccourci sur le Bureau en option) et une entrée dans **Applications installées**. Lancer une installation plus récente par-dessus une installation la met à jour sur place, et chaque démarrage de l’application garde à jour la version affichée dans Applications installées, y compris après **Mettre à Jour Maintenant**. Pour les exécutions silencieuses ou scriptées : `"comedy-harness-<version>-windows-x64.exe" /S` (là où elle était installée, sinon dans le dossier par défaut), avec `/D=<dir>` et `/DESKTOP` ou `/NODESKTOP` ; `/Q` marche aussi. La désinstallation silencieuse est `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS :** `npm run installer:mac` (à lancer sous macOS) compile `dist/comedy-harness-<version>-macos-x64.dmg` et `dist/comedy-harness-<version>-macos-arm64.dmg` avec `hdiutil` ; ils contiennent `Comedy Harness.app` et un lien vers `/Applications`. Ouvrez le `.dmg` et faites glisser l’application dans Applications. L’application et l’image disque affichent l’icône de l’application (`build/icon.icns`, créée par `npm run icon`) ; avant, l’application Mac avait l’icône d’Electron.
- **Linux :** `npm run installer:linux` (à lancer sous Linux) compile un `.deb` pour Debian/Ubuntu (`dpkg-deb` : s’installe dans `/opt/comedy-harness/`, lanceur `/usr/bin/comedy-harness` avec les core dumps désactivés via `ulimit`, entrée `.desktop`, icône hicolor, et un script `postinst` qui règle `chrome-sandbox` sur `root:4755`) et un `.tar.gz` par utilisateur avec `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, icônes, pas besoin de root ; sous Ubuntu 24.04+, voir la note sur `chrome-sandbox` affichée par `install.sh`). Dans le `.tar.gz`, un double-clic sur **Comedy Harness Setup** ouvre la fenêtre de configuration, sans terminal. Le `.deb` contient des données AppStream (`/usr/share/metainfo`), pour que l’installateur de logiciels dans lequel il s’ouvre affiche l’application avec son nom et son icône. Aucune AppImage n’est compilée, car il faudrait télécharger `appimagetool`.
- **Mises à jour :** les GitHub Releases publient à la fois les archives `.zip` portables (que le système de mise à jour intégré préfère) et les programmes d’installation ci-dessus, accompagnés de `SHA256SUMS`.

<a id="comedy-chat-the-android-app"></a>

## Comedy Chat, l’application Android

Comedy Chat, c’est Comedy Harness sur un téléphone, pour les discussions uniquement (`android/`). `android/README.md` explique comment elle est compilée et comment elle fonctionne.

- **L’obtenir :** sur le téléphone, ouvrez [Releases](https://github.com/1-7x2/comedy-harness/releases/latest), téléchargez `comedy-chat-<version>-android.apk` et ouvrez le fichier. Android demande une fois si votre navigateur peut installer des applications, car celle-ci ne vient pas du Play Store. Il faut Android 8 ou plus récent. Quand il y a une nouvelle version, **Mettre à Jour** apparaît en haut de l’application (`lib/phoneupdate.js`) : l’application la télécharge et la vérifie, Android vous demande votre accord, et elle s’installe par-dessus l’ancienne. La première fois, Android demande aussi si Comedy Chat peut installer des applications. Vos discussions restent.
- **Ce qu’elle contient :** le Mode Discussion avec une recherche web qui tourne sur le téléphone lui-même, des images du web, les photos, vidéos (image par image) et fichiers que vous joignez, les fichiers Word, Excel et PowerPoint, les images et les sons que l’IA fait, la Touche Personnelle, la Mémoire, les échecs et les autres commandes pour les discussions, dans les mêmes dix langues. Ce qui demande un PC n’y est pas : les dossiers, les commandes, l’utilisation de l’ordinateur, le navigateur, les autres modes et la création de vidéos et de 3D.
- **Modèles :** les modèles cloud fonctionnent avec une clé API. Android verrouille la clé sur le téléphone, et elle n’est envoyée qu’à ce fournisseur. Les modèles de votre PC fonctionnent sur le même Wi-Fi, sans clé.
- **Connecter votre PC :** sur le PC, activez Paramètres → Autorisations → **Comedy Chat sur Votre Téléphone** (désactivé par défaut, `lib/phonemodels.js`). Sur le téléphone, ouvrez Paramètres → **Votre PC**, touchez **Trouver Mon PC** et saisissez le code à 6 chiffres, ou scannez le code QR avec l’appareil photo. Le téléphone peut alors utiliser les modèles du PC et rien d’autre : ni fichiers, ni discussions, ni commandes, et il ne peut ni télécharger ni supprimer un modèle.
- **Facile sur un téléphone** (`public/phoneways.js`) : touchez le nom d’une discussion pour son menu, avec **Rechercher dans Cette Discussion** et **Partager…**, ou **⋮** à côté d’une discussion dans la barre latérale. Un glissement ouvre et ferme la barre latérale. L’appareil photo est à côté du **+**, et Partager dans toute autre app met du texte, des liens, des images et des fichiers dans la zone de message. Ce que l’IA fait a **Ouvrir**, **Enregistrer Sous…** et **Partager…** sur sa carte.
- **Pendant l’utilisation :** le PC doit être allumé, avec Comedy Harness ouvert. La connexion est en HTTP simple : utilisez-la chez vous, pas sur un Wi-Fi public. Une réponse continue pendant que vous êtes dans une autre app, et une notification dit quand elle est terminée.
- **Vos données restent à part :** les discussions, la mémoire et les paramètres sont uniquement sur le téléphone, et retirer l’application les supprime. **Tout Exporter** les enregistre d’abord dans un fichier. **Tout Importer** ouvre ce fichier sur un autre téléphone ou dans Comedy Harness sur un PC, et un fichier du PC s’ouvre sur le téléphone. Les fichiers que montrent vos discussions suivent dans les deux sens.

<a id="moving-to-another-device"></a>

## Passer à un autre appareil

**Tout d’un coup :** **Tout Exporter**, dans la barre du haut, enregistre un seul fichier, `comedy-harness-everything-YYYY-MM-DD.zip`, avec vos paramètres et votre Touche Personnelle, la mémoire, les discussions et leurs images, `Documents\Comedy Harness`, les plugins et vos propres agents et hooks. Si vous le voulez, il emporte aussi des notes d’un coffre Obsidian (vous choisissez lesquelles) et vos clés API, verrouillées par un mot de passe. Sur l’autre appareil, quel que soit son système, ouvrez le fichier avec **Tout Importer**.

Rien de ce que vous avez là-bas n’est remplacé : un fichier du même nom est placé à côté du vôtre sous le nom « nom (imported) ». Seuls les paramètres prennent les valeurs du fichier, et une copie des précédents reste dans le dossier de données sous le nom `settings-before-import.json`. Les outils et modèles téléchargés, les journaux, les copies pour annuler, les dossiers approuvés et les téléphones associés ne sont pas dans le fichier. N’importez qu’un fichier que vous avez fait vous-même, car il peut apporter de quoi lancer des programmes (hooks, automatisations, serveurs MCP).

**Seulement les discussions :**

1. **⇅ Importer / Exporter → Exporter → Toutes les Discussions** enregistre `comedy-harness-export-YYYY-MM-DD.json`.
2. Copiez ce fichier sur l’autre appareil (clé USB, e-mail, stockage cloud…).
3. Sur l’autre appareil : **⇅ Importer / Exporter → Importer**, puis déposez-y le fichier.

L’importation ne supprime jamais rien. Si une discussion existe sur les deux appareils, la copie la plus récente l’emporte. Si le dossier de travail d’une discussion n’existe pas sur le nouvel appareil, la pastille du dossier devient jaune ; cliquez dessus pour choisir un autre dossier. Une discussion enregistrée en HTML ou en Markdown s’importe de la même façon.

<a id="where-things-live"></a>

## Où se trouvent les choses

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

Chaque dossier de données contient :

- `sessions/*.json` : un fichier par discussion (celles de l’application et celles de la CLI du terminal)
- `checkpoints/<chat>/` : des copies des fichiers avant que l’IA ne les modifie (pour Rétablir et `/rewind`)
- `settings.json` : les paramètres, y compris vos clés API (stockées localement, chiffrées avec votre compte Windows). Les anciennes clés DeepSeek uniques sont déplacées automatiquement dans la nouvelle liste de clés
- `logs/crash.log` : ce qui a fait planter l’application, le terminal ou la version navigateur, avec l’heure, la version, le système et l’endroit du code. Le fichier arrive avec le premier plantage, les clés en sont retirées et rien n’est envoyé. **Paramètres → Général → Afficher le Journal des Plantages** ouvre son dossier. Comedy Agent a le sien dans `~/.comedy-agent/logs/`

La fenêtre de l’application de bureau continue de fonctionner sur un autre port si le 7778 est occupé. Ses outils de développement s’ouvrent avec F12, et Ctrl+R la recharge.

Définissez `COMEDY_DATA` pour stocker les données ailleurs, ou `COMEDY_PORT` pour changer de port.

---

[Toutes les pages](README.md) · [Fonctionnalités](features.md) →
