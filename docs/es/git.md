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

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Entornos, Git y GitHub

Dónde trabaja un chat (una carpeta local, un worktree de Git, SSH o WSL) y las herramientas de Git y GitHub: ramas, pull requests, incidencias, Acciones y Seguimiento de PR.

**Contenido:** [Entornos: Local, Git Worktree, SSH y WSL](#environments-local-git-worktree-ssh-and-wsl) · [Git y GitHub: ramas, pull requests, incidencias, Acciones y Seguimiento de PR](#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) · [La rama propia de la IA, las pruebas y los pull requests](#the-ais-own-branch-tests-and-pull-requests)

<a id="environments-local-git-worktree-ssh-and-wsl"></a>

## Entornos: Local, Git Worktree, SSH y WSL

Lugares con nombre en los que trabaja la IA, cada uno con sus propias variables y su script de configuración (`lib/environments.js`, `lib/wsl.js`). Se guardan en `settings.json`.

- **Cuatro tipos.** **Local** (una carpeta de tu PC), **Git Worktree** (un repositorio de Git, con una rama base y un prefijo de rama, `comedy/` de forma predeterminada), **SSH** (host, usuario, puerto, archivo de clave y carpeta remota, igual que una carpeta SSH: `ssh://user@host/path`) y **WSL** (una distribución y una carpeta de Linux: `wsl://<distro>/path`). En una carpeta de WSL, `list_dir`, `read_file`, `write_file`, `edit_file`, `multi_edit`, `search_files` y `run_command` se ejecutan dentro de la distribución mediante `wsl.exe`; las demás herramientas necesitan una carpeta en Windows.
- **Se encuentran por ti.** `discover` enumera los alias de host de `~/.ssh/config` (y de los archivos que incluye con `Include`; solo se leen, nunca se cambian), las distribuciones de WSL instaladas (`wsl --list --verbose`, sin las propias de Docker Desktop y Rancher Desktop) y la rama de Git de la carpeta, su rama predeterminada y su remoto.
- **Variables.** Los pares `KEY=value` de un entorno se aplican cuando la carpeta del chat es la de ese entorno: a `run_command` en tu PC, en WSL y por SSH (allí como líneas `export` delante de cada comando), a los servidores de vista previa y a su script de configuración. Los nombres deben ser letras, dígitos y `_`. Los comandos en sandbox nunca las reciben.
- **Scripts de configuración.** Cada entorno puede tener uno; se ejecuta dentro del entorno (PowerShell en Windows, el shell por SSH y en WSL) y se detiene a los 5 minutos. Si no hay ninguno, se usa `.comedy/setup.ps1`, `.comedy/setup.cmd` o `.comedy/setup.sh` de la carpeta.
- **Probar** comprueba que todo está listo: que la carpeta existe (en un worktree, un repositorio con al menos un commit), o que `uname` y `pwd` responden por SSH o en WSL.
- Cada entorno guarda además un ajuste de internet y un permiso predeterminado (ambos “Igual Que en Configuración” mientras no los cambies). Se guardan con él; el permiso predeterminado pasa a ser el permiso del chat cuando eliges el entorno con **Usar Aquí** (más abajo), y en los demás casos deciden lo que puede hacer la IA el permiso propio del chat y la Configuración.
- **Seguro de forma predeterminada.** Enumerar, descubrir y probar no preguntan (salvo en Preguntar siempre); crear, cambiar o eliminar un entorno, ejecutar su script de configuración o agregar una carpeta pregunta antes, salvo en Turbo. En el ajuste predefinido Sandbox los comandos no se ejecutan en carpetas SSH ni WSL, porque allí no se pueden mantener dentro de la carpeta. Si la imagen de un contenedor aún no está en tu PC, se pregunta antes de descargarla, también en Turbo.
- **Carpetas Adicionales.** `manage_environment` con `add_dir` agrega una carpeta al chat, como **+ → Agregar Carpeta**: la IA puede leerla sin preguntar cada vez (escribir allí sigue preguntando).
- **Más Carpetas en un entorno.** Un entorno Local o Git Worktree puede guardar hasta 20 carpetas más además de la principal (**Más Carpetas → Agregar Carpeta** al editarlo, o `folders` en `manage_environment`). **Usar Aquí** las agrega todas al chat, igual que **+ → Agregar Carpeta**.
- **Fijados.** **Fijar** en la tarjeta de un entorno lo mantiene arriba del todo en la lista de Entornos (y en `manage_environment list`), marcado con una chincheta. Al editarlo se conserva; **Desfijar** lo quita.
- **En la app:** el botón **Entornos** de la barra lateral, el chip **Entornos** del cuadro de mensaje (muestra el entorno del chat y `+n` si hay carpetas adicionales), **Entornos…** en el menú de carpeta, en el menú de checkout y en el menú del título (clic derecho en el título del chat o en el chip de carpeta), o `/env`. **Usar Aquí** aplica uno al chat: su carpeta pasa a ser la carpeta de trabajo del chat, un entorno Git Worktree activa el modo de checkout Git Worktree (los demás, Checkout Local), y un permiso predeterminado distinto de “Igual Que en Configuración” pasa a ser el permiso del chat.
- **También:** pídeselo a la IA (“agrega un entorno WSL para Ubuntu en ~/app”), que usa `manage_environment` (`list`, `get`, `discover`, `create`, `update`, `delete`, `test`, `run_setup`, `set_default`, `add_dir`). CLI de terminal: `comedy env` los enumera, `comedy env discover`, `comedy env test <name or id>`, y `/env` (`/env discover`) en el REPL.

<a id="git-and-github-branches-pull-requests-issues-actions-and-pr-watch"></a>

## Git y GitHub: ramas, pull requests, incidencias, Acciones y Seguimiento de PR

El recuadro Git del panel Archivos y la ventana de GitHub (`public/gitpane.js`, `lib/git.js`, `lib/github.js`, `lib/prwatch.js`). Todo lo que cambia GitHub, hace un push o tira trabajo a la basura pregunta antes.

- **GitHub CLI (`gh`) de forma predeterminada, opcional en Configuración.** De forma predeterminada (**Usar GitHub CLI (gh) de forma predeterminada** en **Configuración → Modelos y Claves**), Comedy Harness autentica las herramientas de GitHub (`gh auth token`, que se guarda en memoria y nunca se expone a la página) y los `git push` / `git pull` / `git clone` HTTPS de GitHub (mediante `gh auth git-credential`, incluidos los comandos que ejecuta la IA en `run_command`) a través de GitHub CLI. Detecta `gh` incluso en las carpetas de instalación estándar de Windows antes de reiniciar el shell. Si `gh` todavía no está instalado o no has iniciado sesión, Comedy Harness muestra un tutorial de configuración copiable, específico de tu sistema operativo (en Windows: `winget install --id GitHub.cli`, `& "C:\Program Files\GitHub CLI\gh.exe" auth login`, `auth setup-git` y `auth status`). GitHub CLI es opcional: desactívalo en **Configuración → Modelos y Claves** o en la ventana de GitHub para usar en su lugar un token de acceso personal (sellado en tu PC), `GITHUB_TOKEN` / `GH_TOKEN` o las credenciales propias de Git.
- **Ramas.** El selector de ramas cambia de rama (una rama que solo está en `origin` se descarga para seguirla), crea, elimina (forzar la eliminación de trabajo sin fusionar vuelve a preguntar) e incorpora a la rama actual la última rama predeterminada de `origin` mediante una fusión.
- **Preparar Todo** y **Quitar Todo de Preparados** junto a las dos listas (los archivos con un conflicto de fusión quedan fuera), y Ctrl+Enter en el mensaje confirma. Mientras Git trabaja los botones esperan, así que un segundo clic nunca confirma dos veces.
- **Stashes**: guardar (también los archivos sin seguimiento), ver su contenido archivo por archivo, **Aplicar** (traer los cambios de vuelta y conservar el stash), recuperar (pop) y descartar (drop). El menú de ramas del cuadro de mensaje tiene búsqueda y **Todas las Ramas…**.
- **Conflictos de Fusión**: una barra enumera los archivos en conflicto, con **Pedir a la IA Que los Resuelva** (conservar lo que quería cada lado, quitar los marcadores y preparar los archivos con stage) y **Abortar Fusión**.
- **Notas de revisión en el diff.** Deja una nota en cualquier línea del diff de un archivo (“¿Qué debería cambiar la IA en esta línea?”); **Enviar a la IA** las envía todas juntas como una sola revisión de tus cambios sin confirmar.
- **La ventana de GitHub, cuatro pestañas:**
  - **Pull Requests**: enumerar, buscar y filtrar (los míos, revisión solicitada), crear, descargar con checkout; detalles con comprobaciones, comentarios, revisiones e hilos de revisión (resolverlos); fusionar (squash, merge o rebase), fusión automática, borrador ↔ listo, aprobar, solicitar cambios o comentar, comentarios en líneas concretas.
  - **Incidencias**: enumerar, leer, crear, comentar, cerrar y reabrir.
  - **Acciones**: ejecuciones de flujos de trabajo con sus trabajos y los pasos fallidos, el registro del trabajo (o **Pedir a la IA Que Lo Arregle** con el registro adjunto), **Volver a Ejecutar Trabajos Fallidos**.
  - **Repos**: tus repositorios, con búsqueda, y **Clonar** (opcionalmente agregado como proyecto).
- **Lo que la IA puede hacer allí sin clonar:** leer los archivos, el código y los commits de un repositorio (`github_code`), ver, escribir y publicar releases (`github_releases`), mirar lo que te espera (`github_inbox`) y crear o bifurcar un repositorio. `forge_code`, `forge_releases` y `forge_inbox` hacen lo mismo en GitLab, Gitea, Forgejo y Codeberg. En el modo Plan solo mira.
- **La píldora de PR.** Cuando la rama del chat tiene un pull request, la barra superior muestra una píldora en vivo: `#number`, un punto de estado (comprobaciones correctas, fallidas o en curso, fusionado, cerrado) y, cuando el pull request está en seguimiento, un ojo (o un rayo si la autocorrección de CI está activada). Pasa el cursor para ver su título y su estado; haz clic para abrir ese pull request en la ventana de GitHub. Sigue los cambios de rama, y no se muestra en carpetas SSH o WSL ni en ventanas estrechas.
- **Seguimiento de PR.** En los detalles de un pull request, **Seguir PR** lo comprueba cada minuto mientras Comedy Harness está en marcha (un pull request en seguimiento por chat); `/autofix-pr [number]` inicia uno con Autocorregir CI activado. Cuando fallan las comprobaciones, llegan comentarios de revisión nuevos, la rama tiene conflictos de fusión, todas las comprobaciones pasan, o el pull request se fusiona o se cierra, el seguimiento lo registra y la app de escritorio muestra una notificación. Mientras hay un seguimiento activo, la app recoge estos eventos cada 15 segundos. Un pull request fusionado o cerrado termina el seguimiento, igual que eliminar el chat.
  - **Autocorregir CI**: cuando fallan las comprobaciones, llegan comentarios de revisión o aparecen conflictos, la app envía por sí sola un prompt de corrección al chat en seguimiento (en cola si todavía hay una respuesta en curso): las comprobaciones fallidas con el final del registro del trabajo que falló, los comentarios de revisión sin resolver con archivo y línea, o el conflicto que hay que resolver, y la IA corrige, prueba, hace commit y push. Sin Autocorregir, el evento es solo un aviso. La IA también puede leer el seguimiento con `github_watch_pr` (`status`) y seguir la guía `autofix-pr`.
  - **Autoarchivar**: cuando el pull request se fusiona o se cierra, el chat se desfija y se marca como archivado (por ahora sigue en la barra lateral; todavía no hay una vista de archivados).
- **Las herramientas de la IA**, para cualquier modelo:
  - `github_prs`: `status`, `list`, `for_branch`, `get`, `create`, `update`, `merge`, `auto_merge`, `comment`, `review`, `inline_comment`, `resolve_thread`, `checkout`.
  - `github_issues`: `list`, `get`, `create`, `update`, `comment`.
  - `github_checks`: `pr_checks`, `workflows`, `runs`, `jobs`, `job_logs`, `rerun_failed`, `trigger`, `wait`.
  - `github_watch_pr`: `watch`, `unwatch`, `status`, `check_now`, con `auto_fix` y `auto_archive`.
  - `github_repos`: `list`, `search`, `clone`.

  El repositorio es el `origin` de la carpeta (o `repository: "owner/repo"`). Leer nunca pregunta (salvo en Preguntar siempre). Todo lo que cambia GitHub, un clon o un seguimiento con `auto_fix` pregunta antes, salvo en Turbo. La guía `git-github` los explica.
- **CLI de terminal:** `comedy pr` (pull requests abiertos; `comedy pr closed` o `all`), `comedy pr status`, `comedy pr <number>`; en el REPL, `/pr`, `/branch` (enumera, o `/branch <name>` para cambiar) y `/autofix-pr [number]`.

<a id="the-ais-own-branch-tests-and-pull-requests"></a>

## La rama propia de la IA, las pruebas y los pull requests

Comedy Harness hace cumplir estas reglas a todos los modelos por código, en la app y en la CLI (`lib/gitflow.js`, `lib/testgate.js`):

- **Nunca en main.** Antes del primer cambio de la IA en un repositorio que está en su rama principal, recibe una rama nueva, con un nombre sacado de tu petición y al estilo de tus otras ramas. Los cambios sin commit van con ella. Si hay otra rama activa, se queda en ella. Di “trabaja directamente en main” y cambiará archivos ahí en este chat hasta que pidas una rama; “haz commit en main” vale solo para ese mensaje. O desactiva la regla en **Configuración → General**.
- **Cámbiale el nombre cuando quieras.** La rama aparece en el cuadro de mensaje: haz clic para cambiarle el nombre o pasar a otra. Antes de un push o un pull request, la IA tiene que ponerle ella misma un nombre adecuado (`rename_branch`).
- **Primero todas las pruebas.** `git commit` y los pull requests esperan hasta que toda la suite (`npm test`, `pytest`, `cargo test`…) haya pasado con exactamente este contenido. Un solo archivo de pruebas, o una ejecución anterior al último cambio, no cuenta. Si falla por otro motivo, la IA te pregunta, y “haz commit de todos modos” lo deja pasar.
- **Después te pregunta.** Tras un trabajo que cambió un repositorio con remoto: abrir un pull request, solo hacer commit o ahora no.
- **Después espera a CI.** Tras un push, un pull request o una fusión, la IA espera a las comprobaciones antes de terminar, sin que se lo pidas, en GitHub, GitLab y Gitea. La fila sobre el cuadro de mensaje dice cuántas están hechas; **Dejar de Esperar**, un mensaje tuyo o “no esperes a CI” terminan la espera, y también una hora. Una comprobación fallida llega con el final de su registro. Si una se detuvo sin error, por ejemplo porque nunca llegó una máquina macOS, la IA mira la causa y la ejecuta otra vez una sola vez. Si se detiene de nuevo, o la detuvo una persona, la respuesta dice por qué no hay resultado, qué hizo la IA y qué puedes hacer ahora. En un proyecto sin CI no se espera (`lib/ciwait.js`, `public/ciresult.js`).

Tus propios commits y pushes nunca se retienen.

---

← [Plugins ocultos](plugins.md) · [Todas las páginas](README.md) · [Permisos y seguridad](permissions.md) →
