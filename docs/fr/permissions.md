<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.fr.md) · [Toutes les pages](README.md)

# Autorisations et sécurité

Ce que l’IA peut faire sans demander, les limites strictes du serveur, le Sandbox, vos propres règles, la confiance accordée à un dossier de projet et la sécurité propre à l’application de bureau.

**Sommaire :** [Autorisations : limites strictes, Sandbox et vos propres règles](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [Faire confiance à un dossier de projet](#trusting-a-project-folder) · [Approuver depuis votre téléphone](#approve-from-your-phone) · [Sécurité de l’application de bureau](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## Autorisations : limites strictes, Sandbox et vos propres règles

Les cartes d’approbation demandent avant l’exécution d’un outil ; ces limites, elles, valent quoi que vous ayez demandé ou approuvé, côté serveur, pour l’application, les assistants, les automatisations, l’onglet Terminaux et la CLI (`lib/accessrules.js` `toolLimits`, `public/permrules.js`) :

- **Ce qui reste dans Comedy Harness ne demande rien à personne**, car rien ne change sur votre PC : son onglet Navigateur, sa mémoire, ses automatisations (seule la suppression demande), les assistants, le code dans la boîte fermée, et une nouvelle image, un nouveau son ou un nouveau document dans son propre dossier. **Toujours Demander** demande quand même. Ce qui demande toujours, quel que soit votre choix : un outil fait par une IA, acheter, envoyer ou supprimer sur un site, modifier un paramètre, supprimer une discussion, et les téléchargements. Les permissions, le sandbox, les clés et les adresses de serveurs ne sont jamais modifiés par l’IA, même avec votre accord.
- **Règles d’Autorisation** (pastille Autorisations → Listes Autorisées et Bloquées, pour tout ou par projet), une par ligne : `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)` (demande même en Turbo), `allow run_command(npm test)` (s’exécute sans demander), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. Le motif est comparé à la commande, au chemin du fichier (relatif au projet, ou complet), à l’adresse ou à la recherche, selon l’outil. Deny l’emporte sur ask, ask sur allow ; les téléchargements demandent toujours, et un allow ne lève jamais le Sandbox ni la liste de blocage.
- **La liste de commandes bloquées bloque toujours**, approuvées ou non, et compare des expressions entières : `format` arrête `format D:` mais pas `git log --format` ni `Format-Table`.
- **Le Sandbox est désormais réel** (il se comportait auparavant exactement comme Workspace). Les fichiers hors du dossier de travail ne sont ni lus ni écrits (les dossiers que vous avez ajoutés à la discussion restent lisibles) ; les commandes ne peuvent pas nommer de chemins en dehors de ce dossier (Windows et les programmes installés sont autorisés), en sortir avec `..`, atteindre le dossier personnel, s’exécuter en administrateur, ni modifier le registre, les services, les tâches planifiées, le pare-feu ou Windows Defender ; et elles s’exécutent sans les clés API, jetons et mots de passe présents dans l’environnement de Comedy Harness. Les fichiers qui ressemblent à des secrets (`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`… ; `.env.example` et les clés publiques sont acceptés) ne sont ni lus ni écrits par l’IA avec ce préréglage. Le Garde-Téléchargements demande toujours.
- **Le bac à sable du système d’exploitation, en plus** (Paramètres → Autorisations → Bac à Sable du Système ; `lib/sandbox.js`). Sous Windows, les commandes du préréglage Sandbox s’exécutent sous un utilisateur local distinct, `ComedySandbox`, aux droits réduits : il n’atteint que les dossiers de projet qui lui ont été confiés, n’a pas accès aux fichiers secrets du projet et ne peut pas lire vos propres fichiers. Sa création demande une seule fois les droits d’administrateur (**Configurer (administrateur)** : vous répondez à l’invite UAC de Windows ; son mot de passe aléatoire est scellé avec DPAPI), ce qui active aussi le bac à sable du système (Retirer le désactive) ; un avis sous le paramètre explique ce qui change quand il est actif, et **Tester** vérifie qu’une commande qui s’y exécute ne peut pas lire votre dossier personnel. Dans PowerShell, le projet apparaît comme le lecteur `ComedyWork:\` (PowerShell, sous cet utilisateur, ne peut pas regarder les dossiers au-dessus du projet, qui vous appartiennent). Il ne bloque pas le réseau sous Windows. Sous Linux, c’est bubblewrap (système en lecture seule, dossier personnel masqué sauf les chaînes d’outils comme nvm ou cargo, seul le projet est accessible en écriture, fichiers secrets masqués, pas de réseau quand Internet est sur Désactivé) ; sous macOS, sandbox-exec avec le même profil. `comedy sandbox install|uninstall|test` fait la même chose dans le terminal.
- **Secrets dans les Commandes** hors du préréglage Sandbox (Paramètres → Autorisations) : transmis (par défaut), masqués (la variable existe, sa valeur est un texte de remplacement) ou supprimés. Un proxy qui remettrait les valeurs masquées en place pour certains sites est volontairement écarté : pour HTTPS, il faudrait un certificat racine approuvé par tous les programmes (une modification du système), et Comedy Harness pourrait lire tout leur trafic.
- **Internet sur Désactivé l’est vraiment** pour les outils web de l’IA (le serveur les refuse aussi), et **Certains Sites** demande pour tout autre site.
- **Les outils web de l’IA n’ouvrent jamais Comedy Harness lui-même** (son API exécute des commandes et contient vos discussions), ni les adresses de lien local ou de métadonnées cloud, y compris via des redirections. Les serveurs locaux démarrés par l’IA (`localhost:3000`) s’ouvrent toujours. Chaque appel d’API exige l’en-tête propre à l’application, lectures comprises, si bien qu’une page ou un programme qui ne connaît que l’adresse ne peut pas lire les discussions.
- **Davantage de téléchargements sont repérés** : `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, tout ce qui est redirigé vers un shell (`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module`, et un script `.js`/`.py`/`.sh` qui installe des paquets ou enregistre quelque chose qu’il a récupéré.

<a id="trusting-a-project-folder"></a>

## Faire confiance à un dossier de projet

La configuration propre à un dossier (serveurs `.mcp.json`, `.comedy/hooks.json`, extensions de projet, lignes `!command` d’une compétence, `.comedy/launch.json`, règles du projet) peut exécuter des commandes sur votre PC ; elle ne se charge donc que lorsque vous faites confiance au dossier (`lib/trust.js`). Un dossier de votre liste de projets, ou dont vous avez déjà approuvé des éléments, compte comme de confiance.

- **Quatre états :** de confiance (conservé dans `trust.json` du dossier de données), session (jusqu’au redémarrage), restreint (lecture seule : pas de configuration du projet, pas d’écriture de fichiers ni de commandes dans ce dossier) et sans confiance (pas encore décidé).
- **CLI du terminal :** la première fois que vous ouvrez un dossier inconnu, elle liste ce qu’il contient et demande `[y]es permanently / [s]ession only / [r]estricted read-only`. `--trust` répond oui d’avance. `comedy trust [path]` fait confiance à un dossier, et `comedy trust list`, `status`, `session`, `restrict` et `revoke` (chacun avec un chemin facultatif) gèrent la liste.
- **Serveur :** `GET /api/trust?workspace=<folder>` indique si le dossier a `needsPrompt`, et `POST /api/trust` (`workspace`, `state` ou `action: "revoke"`) le définit.
- **Application :** le premier message dans un tel dossier pose la question : **Faire Confiance Définitivement**, **Faire Confiance Jusqu’à la Fermeture de l’Application** ou **Restreint (lecture seule)**. Paramètres → Autorisations → **Dossiers de Confiance…** les liste avec **Révoquer la Confiance**.
- **Clés enregistrées.** `GET /api/keyring/status` indique si les clés peuvent être scellées sur ce système ; sinon, la réponse contient un `warning` (par exemple, avec `COMEDY_PLAIN_KEYS=1`, les clés restent en clair dans `settings.json`), que Paramètres → Modèles et Clés affiche.

<a id="approve-from-your-phone"></a>

## Approuver depuis votre téléphone

Désactivé par défaut (Paramètres → Autorisations → **Approuver Depuis Votre Téléphone**) ; l’activer ouvre un port sur votre réseau domestique (`lib/phone.js`, `lib/phonealerts.js`). Pas de compte, et rien ne passe par Internet.

- **Associez une fois :** scannez le QR code, ou ouvrez l’adresse sur le téléphone et saisissez le code à 6 chiffres. Tant qu’elle est ouverte, la page montre les demandes de l’IA avec **Autoriser** et **Refuser**, et la discussion d’où elles viennent. Les questions que l’IA vous pose restent dans l’application. Associer de nouveau le même téléphone garde une seule entrée ; vous pouvez le renommer dans les Paramètres, et **Oublier Cette Association** sur le téléphone le retire aussi de la liste de votre PC.
- **Notifications (Android) :** un navigateur ne peut pas afficher de notifications depuis un réseau domestique ; l’application gratuite et open source [ntfy](https://ntfy.sh) s’en charge, sans compte. La page du téléphone indique les deux étapes : installez-la, puis appuyez sur **Connecter ntfy**. Dès lors, chaque demande est une notification avec **Autoriser** et **Refuser**, envoyée directement de votre PC au téléphone, et elle disparaît dès qu’on y a répondu, où que ce soit.
- **Si aucune n’arrive :** les Paramètres indiquent pour chaque téléphone si les notifications sont activées, et la page du téléphone peut en envoyer une de test. Laissez ntfy fonctionner en arrière-plan (certains téléphones mettent les applications en veille), et appuyez de nouveau sur **Connecter ntfy** si votre PC a changé d’adresse.
- **Sur iPhone et iPad**, ntfy ne peut pas recevoir de notifications directement d’un PC : les demandes ne s’affichent que tant que la page est ouverte.
- **Même Wi-Fi uniquement**, sauf avec une application de réseau privé comme Tailscale. La connexion est en simple HTTP : utilisez-la chez vous, pas sur un Wi-Fi public.
- **Comedy Chat sur Votre Téléphone** est un interrupteur à part, avec ses propres codes : il laisse l’[application Android](install.md#comedy-chat-the-android-app) utiliser les modèles de votre PC, et rien d’autre. Un téléphone associé pour l’un des deux ne peut pas faire l’autre.

<a id="desktop-app"></a>

## Sécurité de l’application de bureau

- La page dialogue avec la fenêtre par un petit pont de préchargement (`electron/preload.cjs` : boutons de la fenêtre, sélecteur de dossier), dont on vérifie qu’il vient bien de la page de l’application ; auparavant, il envoyait des messages de console que n’importe quel cadre de la page pouvait aussi écrire.
- Une Content-Security-Policy : des scripts uniquement issus de Comedy Harness lui-même, rien de récupéré depuis d’autres sites ni envoyé vers eux, aucun plug-in. Les artefacts HTML et les MCP Apps s’ouvrent depuis le schéma `comedy-art://` propre à l’application dans l’application de bureau (l’adresse d’aperçu dans un navigateur), une autre origine avec sa propre politique stricte.
- La fenêtre cachée qui ouvre des pages pour l’IA a sa propre session en mémoire (aucun des stockages de l’application, cookies effacés à la fermeture), ne peut pas ouvrir l’adresse de Comedy Harness et n’a accès ni à la caméra, ni au microphone, ni à la position.
- **Le sélecteur de dossier natif de Windows** dans l’application de bureau.
- **Notifications** : quand une réponse se termine ou attend votre accord alors que la fenêtre est en arrière-plan (Paramètres → Général les désactive).
- Les tâches de fond que l’IA a démarrées (serveurs de développement, surveillances) sont arrêtées à la fermeture de Comedy Harness ; elles continuaient auparavant de tourner et gardaient leurs ports.

---

← [Environnements, Git et GitHub](git.md) · [Toutes les pages](README.md) · [CLI du terminal et commandes](cli.md) →
