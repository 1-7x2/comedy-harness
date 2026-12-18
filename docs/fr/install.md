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

Comment démarrer Comedy Harness (application de bureau, version navigateur ou terminal), le compiler vous-même, utiliser les programmes d’installation et transférer vos discussions sur un autre appareil.

**Sur cette page :** [Le démarrer](#start-it) · [La configuration et le désinstalleur](#the-setup-and-the-uninstaller) · [Recompiler l’application de bureau](#rebuilding-the-desktop-app) · [Compiler et utiliser les programmes d’installation](#building-and-using-the-installers) · [Passer à un autre appareil](#moving-to-another-device) · [Où se trouvent les choses](#where-things-live)

<a id="start-it"></a>

## Le démarrer

**Application de bureau (Windows) :** ouvrez `dist/Comedy Harness-win32-x64/Comedy Harness.exe`. Tout le dossier `Comedy Harness-win32-x64` est portable : copiez-le n’importe où, ou sur une clé USB, et épinglez le `.exe` au menu Démarrer ou à la barre des tâches. Il n’a pas besoin de Node.js.

**Un seul lanceur :** double-cliquez sur **`Comedy Harness.cmd`**. Il ouvre l’application de bureau si elle est compilée, sinon la version navigateur (`node server.js` sur http://127.0.0.1:7777, qui ne demande que Node.js 20+).

**CLI du terminal (intégrée) :** cliquez sur le bouton `>_` en bas de la barre latérale ou tapez `/cli` pour l’ouvrir dans sa propre fenêtre ; elle travaille sur les mêmes discussions et les mêmes paramètres que l’application. Depuis un terminal : `"Comedy Harness.cmd" cli` pour la discussion interactive, ou n’importe quelle commande de la CLI comme `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Liens dans les prompts :** collez un lien avec votre question (`https://site.org What is this?`) et l’agent l’ouvre d’abord, puis répond à partir de la page, avec n’importe quel modèle. Les liens que vous tapez deviennent rouges, comme les liens dans les réponses, une fois confirmé qu’ils pointent vers un vrai site.

**Mises à jour :** quand GitHub propose une version publiée plus récente que votre copie et que toutes ses vérifications sont au vert, un bouton **Mettre à jour** apparaît à gauche du mode concentration (et la bannière de la CLI affiche `Update Now (run 'comedy upgrade' to update version)`). Les changements de la branche `main` qui ne sont pas encore dans une version publiée n’affichent rien. Le bouton amène le dossier de sources à cette version, recompile l’application de bureau et la rouvre. `update.bat` seul actualise les paquets et recompile sans récupérer ; `update.bat pull` récupère d’abord le dernier état de `main`.

**Après une mise à jour**, Comedy Harness se rouvre tout seul, sous Windows, macOS et Linux. Si la mise à jour échoue, la version que vous aviez s’ouvre à la place. Une copie installée télécharge la nouvelle version, la vérifie, la met en place et se rouvre ; une copie où elle ne peut pas écrire (un paquet système, une AppImage), ou dont le dossier contient aussi d’autres fichiers, vous dit où est le fichier.

**Écran de chargement :** pendant l’ouverture, l’app vérifie que vos paramètres, discussions, modèles, outils et connexion internet sont là et fonctionnent. **Passer** (ou Échap) le ferme aussitôt ; désactivez-le dans **Paramètres → Général**.

L’application de bureau et la version navigateur gardent des dossiers de discussions séparés (voir plus bas). Au démarrage, l’application de bureau intègre les discussions du dossier `data/` de la version navigateur (les copies les plus récentes l’emportent), si bien que les discussions créées dans l’une ou l’autre apparaissent dans l’application. Les discussions sont enregistrées pendant qu’une réponse s’affiche encore, puis à nouveau à la fermeture de la fenêtre : un plantage ou une fermeture brutale fait perdre au plus quelques secondes. Une discussion fermée au milieu d’une réponse le signale quand vous la rouvrez (« Cette réponse s’est arrêtée quand Comedy Harness s’est fermé. Envoyez « continue » pour la laisser reprendre. »).

<a id="the-setup-and-the-uninstaller"></a>

## La configuration et le désinstalleur

La configuration Windows, l’app macOS ouverte depuis son image disque et, sous Linux, **Comedy Harness Setup** dans l’archive (ou son `install.sh`) ouvrent la même fenêtre de configuration (`electron/setupmode.js`, `lib/setup/`). Elle demande votre langue et le dossier, puis montre une liste à cocher : **Ollama**, **Obsidian**, **Git** et **GitHub CLI**. Chacun vient de la version officielle de son éditeur et est vérifié avec le SHA-256 que GitHub indique (sous Windows, aussi la signature de l’éditeur) avant d’être lancé ; ce qui est déjà sur le PC est signalé. Les outils propres à Comedy Harness viennent toujours aussi, dans son dossier de données, pour que rien ne manque plus tard : Node.js quand le PC n’en a pas d’assez récent, CodeGraph, RTK, et les serveurs de langage et formateurs. REA n’en fait pas partie : l’app installe REA d’elle-même à son premier démarrage.

Viennent ensuite les guides d’Ollama (le lancer, télécharger un modèle, lui parler dans un terminal), d’Obsidian (un coffre, des dossiers, des notes, le Markdown) et de GitHub (un compte, `gh auth login`, `gh auth setup-git`, votre nom et votre e-mail), avec les étapes pour Windows, macOS et Linux. **Paramètres → Général → Guide de configuration…** ouvre un autre guide, dans l’app : comment utiliser Ollama, Obsidian et GitHub dans Comedy Harness (où cliquer, et des questions à essayer qui vont directement dans la zone de message), avec un bouton **Installer** pour un programme qui n’est pas encore sur le PC. Une copie installée sans la configuration (un zip portable, le `.deb`) affiche ce guide à son premier démarrage. La configuration peut aussi mettre les commandes `comedy` et `gh` dans votre terminal, et une app installée garde une simple copie de son code dans son dossier de données, pour que le CLI du terminal et les connexions aux IDE marchent sans le dossier source.

**Désinstaller** (Applications installées, ou **Paramètres → Général → Désinstaller Comedy Harness…**) ouvre la fenêtre du désinstalleur. Elle supprime tout ce que Comedy Harness a mis sur le PC : le dossier de l’app, le fichier d’installation utilisé, les programmes téléchargés, ses caches, ses raccourcis et son entrée dans Applications installées, le démarrage à l’ouverture de session, les liens `comedy://`, ses connexions aux IDE et navigateurs, et la commande `comedy`. Ce qui ne peut pas être récupéré une fois supprimé est gardé, sauf si vous le décochez : vos conversations, vos paramètres et clés, les fichiers que l’IA a créés pour vous, vos propres compétences et règles dans `~/.comedy`, et le travail inachevé dans ses copies worktree de Git. Les programmes installés par la configuration (Ollama et ses modèles, Obsidian, Git) ne partent que si vous les cochez ; vos coffres Obsidian et vos projets ne sont jamais touchés. Le dossier de l’app disparaît un instant après la fermeture de la fenêtre. Une désinstallation silencieuse garde tout ce qui ne peut pas être récupéré : `"<dir>\Comedy Harness.exe" --uninstall --silent` (une installation plus ancienne a aussi `"<dir>\uninstall.cmd" /S`).

<a id="rebuilding-the-desktop-app"></a>

## Recompiler l’application de bureau

```bash
npm install
npm run icon
npm run package
```

`npm install` télécharge Electron (environ 110 MB) et Electron Packager. La version navigateur n’a besoin ni de l’un ni de l’autre. Lancez `npm run app` pour démarrer l’application de bureau depuis les sources sans l’empaqueter.

`npm run package` règle aussi les fusibles Electron de l’application (`scripts/fuses.mjs` : pas d’exécution comme simple Node, pas de `NODE_OPTIONS` ni d’options d’inspecteur, cookies chiffrés, l’application uniquement depuis son `app.asar`). `npm run package:linux` compile l’application Linux sur n’importe quel PC. `npm run package:mac` demande un Mac, ou Windows avec le mode développeur ou des droits d’administrateur (l’application macOS contient des liens symboliques, que Windows ne laisse créer qu’à ceux-là).

<a id="building-and-using-the-installers"></a>

## Compiler et utiliser les programmes d’installation

Chaque OS dispose d’un script facultatif de programme d’installation autonome sous `scripts/installer/`, qui n’utilise que des outils déjà fournis avec l’OS (pas de téléchargement de NSIS, WiX, Inno Setup ou `appimagetool`). Ils prennent un dossier d’application déjà empaqueté (`--app <dir>`, `--out <dir>`) et ne lancent jamais `electron-packager` eux-mêmes.

- **Windows :** `npm run installer` compile `dist/Comedy Harness Setup <version>.exe` : un petit programme d’installation avec l’icône et la version de l’app, compilé avec le compilateur C# fourni avec Windows (.NET Framework 4), suivi de l’app empaquetée en un seul zip. Ouvert, il décompresse l’app dans un dossier temporaire derrière une petite fenêtre à l’icône de l’app, puis ouvre de là la fenêtre de configuration. Celle-ci place elle-même l’app dans `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, sans script ni demande d’administrateur), avec un raccourci dans le menu Démarrer (raccourci sur le Bureau en option) et une entrée dans **Applications installées**. Lancer une installation plus récente par-dessus une installation la met à jour sur place, et chaque démarrage de l’app garde à jour la version affichée dans Applications installées, y compris après **Mettre à jour maintenant**. Pour les exécutions silencieuses ou scriptées : `"Comedy Harness Setup <version>.exe" /S` (là où elle était installée, sinon dans le dossier par défaut), avec `/D=<dir>` et `/DESKTOP` ou `/NODESKTOP` ; `/Q` marche aussi. La désinstallation silencieuse est `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS :** `npm run installer:mac` (à lancer sous macOS) compile `dist/Comedy Harness-<version>-x64.dmg` et `dist/Comedy Harness-<version>-arm64.dmg` avec `hdiutil` ; ils contiennent `Comedy Harness.app` et un lien vers `/Applications`. Ouvrez le `.dmg` et faites glisser l’application dans Applications. L’application et l’image disque affichent l’icône de l’app (`build/icon.icns`, créée par `npm run icon`) ; avant, l’app Mac avait l’icône d’Electron.
- **Linux :** `npm run installer:linux` (à lancer sous Linux) compile un `.deb` pour Debian/Ubuntu (`dpkg-deb` : s’installe dans `/opt/comedy-harness/`, lanceur `/usr/bin/comedy-harness` avec les core dumps désactivés via `ulimit`, entrée `.desktop`, icône hicolor, et un script `postinst` qui règle `chrome-sandbox` sur `root:4755`) et un `.tar.gz` par utilisateur avec `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, icônes — pas besoin de root ; sous Ubuntu 24.04+, voir la note sur `chrome-sandbox` affichée par `install.sh`). Dans le `.tar.gz`, un double-clic sur **Comedy Harness Setup** ouvre la fenêtre de configuration, sans terminal. Le `.deb` contient des données AppStream (`/usr/share/metainfo`), pour que l’installateur de logiciels dans lequel il s’ouvre affiche l’app avec son nom et son icône. Aucune AppImage n’est compilée, car il faudrait télécharger `appimagetool`.
- **Mises à jour :** les GitHub Releases publient à la fois les archives `.zip` portables (que le système de mise à jour intégré préfère) et les programmes d’installation ci-dessus, accompagnés de `SHA256SUMS`.

<a id="moving-to-another-device"></a>

## Passer à un autre appareil

1. **⇅ Importer / Exporter → Exporter → Toutes les discussions** enregistre `comedy-harness-export-YYYY-MM-DD.json`.
2. Copiez ce fichier sur l’autre appareil (clé USB, e-mail, stockage cloud…).
3. Sur l’autre appareil : **⇅ Importer / Exporter → Importer**, puis déposez-y le fichier.

L’importation ne supprime jamais rien. Si une discussion existe sur les deux appareils, la copie la plus récente l’emporte. Si le dossier de travail d’une discussion n’existe pas sur le nouvel appareil, la pastille du dossier devient jaune ; cliquez dessus pour choisir un autre dossier.

<a id="where-things-live"></a>

## Où se trouvent les choses

- **Application de bureau :** `%APPDATA%\Comedy Harness\data\`
- **Version navigateur :** `data/` à côté de `server.js`

Chaque dossier de données contient :

- `sessions/*.json` : un fichier par discussion (celles de l’application et celles de la CLI du terminal)
- `checkpoints/<chat>/` : des copies des fichiers avant que l’IA ne les modifie (pour Rétablir et `/rewind`)
- `settings.json` : les paramètres, y compris vos clés API (elles restent sur cet ordinateur, chiffrées avec votre compte Windows). Les anciennes clés DeepSeek uniques sont déplacées automatiquement dans la nouvelle liste de clés

La fenêtre de l’application de bureau continue de fonctionner sur un autre port si le 7778 est occupé. Ses outils de développement s’ouvrent avec F12, et Ctrl+R la recharge.

Définissez `COMEDY_DATA` pour stocker les données ailleurs, ou `COMEDY_PORT` pour changer de port.

---

[Toutes les pages](README.md) · [Fonctionnalités](features.md) →
