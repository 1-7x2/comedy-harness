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

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# CLI de terminal y comandos

La CLI de terminal, todos los comandos de barra de la app y del chat de terminal, y `!command`, etiquetas, ramas, traspaso y exportación.

**Contenido:** [CLI de terminal](#terminal-cli) · [Comandos de barra](#slash-commands) · [`!command`, etiquetas, ramas, traspaso y exportación](#command-tags-branches-handoff-and-export)

<a id="terminal-cli"></a>

## CLI de terminal

`comedy` es el mismo agente en una terminal, y ahora mucho más cercano a la app:

- **Muestra la respuesta en streaming** mientras se escribe (primero “Thinking… 1.2k tokens”). **Esc o Ctrl+C detiene** la respuesta y cualquier comando en ejecución; si no hay nada en ejecución, Ctrl+C dos veces sale.
- **Un cuadro de mensaje como el de la aplicación** (`lib/cli/messagebox.js`), al pie de una pantalla limpia. **Enter** envía, **Mayús+Enter** (o Ctrl+J, o `\` y Enter) hace una línea nueva, y las flechas recorren tu texto y tus mensajes anteriores. `/` y `@` abren sus menús, y **Tab** acepta la sugerencia gris. Un texto largo pegado se convierte en una marca corta. **Ctrl+G** abre el texto en tu editor, **Mayús+Tab** cambia el modo, **Alt+P** los permisos.
- **Escribe mientras la IA trabaja:** tu mensaje se lee después de su paso actual, y la respuesta sigue encima del cuadro.
- **Los chats se guardan junto con los de la app** (`sessions/`), así que aparecen en la barra lateral de la app y cualquiera de las dos puede continuarlos: `comedy -c` continúa el chat más reciente de la carpeta, `comedy --resume [id]` elige uno, `comedy sessions` los enumera, `/resume <id>` cambia de uno a otro.
- Las **mismas reglas, memorias, instrucciones personalizadas, reglas de permisos, hooks, Sandbox y puntos de control** que la app, y las herramientas de la app: `manage_task`, `read_tasks`, `notebook_edit`, `create_artifact`, `create_skill`, `todo_write`, `ask_user`, `remember`, `search_chats`, `delegate_task` (los ayudantes trabajan de uno en uno), dados, moneda, la calculadora, archivos de Office y notas de Obsidian.
- `comedy "why do the tests fail?"` pregunta y se queda en el chat; `-p "<prompt>"` (o `run`) responde y sale; `echo "…" | comedy run -` lee el prompt de una tubería; `--output-format json` (un objeto de resultado) o `stream-json` (un evento por línea) para scripts; `--max-turns`, `--effort`, `--yes` (como Turbo; las descargas siguen preguntando), `--perm sandbox`, `--no-save`. Las opciones desconocidas son un error en vez de ignorarse.
- Tus prompts de barra guardados funcionan en el REPL (`/review the parser`), y también `/effort`, `/rewind`, `/sessions`, `/tasks`, `/context`, `/btw <question>`.
- Novedades en el REPL: `/doctor`, `/env`, `/pr`, `/branch`, `/copy`, y los comandos de guía `/code-review`, `/security-review`, `/simplify`, `/verify`, `/init`, `/autofix-pr`, `/deep-research`. Desde el shell: `comedy doctor`, `comedy env [list|discover|test <name>]`, `comedy pr [list|status|<number>]`. Las herramientas de GitHub, Entornos, vista previa y escritorio funcionan también en `run` y en el REPL.
- Más comandos desde el shell: `comedy trust [list|status|session|restrict|revoke] [path]` (qué carpetas pueden cargar su propia configuración), `comedy ci-init` (un flujo de trabajo de GitHub para `/comedy` en incidencias y pull requests), `comedy sessions --archived`.
- Tus propios agentes ayudantes y `isolation: "worktree"` funcionan también en el `delegate_task` de la CLI. `--title "<name>"` pone nombre a un chat nuevo.
- Anthropic y la API Responses ahora funcionan en la CLI (los resultados de herramientas de una respuesta antes volvían como mensajes separados, algo que Anthropic rechaza).
- **También lo que hace la ventana de la app**: `comedy settings` muestra lo que ajusta la ventana de Configuración y lo cambia (`comedy settings style concise`, o `/settings` en un chat). `comedy export-all` y `comedy import-all <file>` (con `--vault`, también las notas de tu bóveda de Obsidian) llevan todo a otro PC, y `comedy storage [clean]` y `comedy crash-log` hacen lo que hacen los botones. `comedy projects add <folder>`, `comedy projects set <name> command "npm test"`, `comedy prompts add <name> "<prompt>"`, `comedy env add <name> <folder>`, `comedy schedule add "daily at 9:00" "<prompt>"`, `comedy schedule change <name> when "mon at 7:30"`, `comedy schedule remind "17:00" "call mom"`, `comedy skills off <name>` y `comedy mcp add <name> <address>` cambian lo que cambian la barra lateral y **Personalizaciones**. `/browser` lee una página o busca en la web, y `/chess` juega contra tu modelo: una partida empezada en la terminal puede seguir en la app, y al revés.
- **Block Cascade mientras esperas**: pulsa Ctrl+T mientras se escribe una respuesta, o escribe `/block-cascade`. El juego se detiene cuando la respuesta está lista o la IA pregunta algo, y no se pierde nada de la respuesta. La ventana necesita 42 columnas y 23 líneas.
- `comedy upgrade` actualiza el propio Comedy Harness (solo cuando `main` en GitHub es más reciente y todo está en verde; la carpeta del código fuente debe estar en `main` sin nada sin confirmar). `comedy acp` lo ejecuta como un agente ACP para un IDE; `comedy setup-ide [--dry-run|--uninstall|--doctor]` conecta los IDE de tu PC. `/offline` enumera lo que no funcionará sin internet; el banner dice “offline” cuando no hay conexión.
- **Traza de Razonamiento**: `/trace` muestra lo que la IA pensó, hizo y vio en el último turno; `/trace save [file]` y `comedy run "…" --trace run.jsonl` la escriben como JSON Lines.

<a id="slash-commands"></a>

## Comandos de barra

Para ver la tabla completa de cada comando, sus otros nombres y dónde funciona cada uno (app, terminal o IDE), consulta [Comandos de barra](commands.md).

`/new` `/compact` `/rewind` `/context` `/btw …` `/cost` `/plan` `/agent` `/goal` `/boost` `/grill-me` `/browser` `/learn` `/schedule` `/customizations` `/projects` `/rea` `/ide` `/chat` `/think on|off|low|medium|high` `/title …` `/export` `/md` `/folder` `/models` `/note …` `/vault` `/memory …` `/import …` `/tools …` `/block-cascade` `/joke` `/help` `/tree` `/handoff …` `/mode …` `/steer …` `/inject …`, y `!command` (ver [`!command`, etiquetas, ramas, traspaso y exportación](#command-tags-branches-handoff-and-export))

También en la app:

- **Entornos y configuración**: `/env` (Entornos), `/doctor` (Comprobación de Configuración), `/add-dir [path]` (otra carpeta en la que este chat puede trabajar; sin ruta, eliges una).
- **Git y GitHub**: `/pr` (la ventana de GitHub; `/pr 12` abre el pull request n.º 12, `/pr issues|actions|repos` otra pestaña), `/autofix-pr [number]` (sigue el pull request de esta rama, o el n.º number, con Autocorregir CI activado), `/branch` (el recuadro Git de la pestaña Archivos; `/branch <name>` cambia de rama), `/diff` (la pestaña Archivos).
- **El chat**: `/fork` (este chat en uno nuevo), `/focus` (activa o desactiva el modo concentración), `/loop 5m prompt`, `/loop list`, `/loop stop [id|all]` (bucles de sesión), `/copy` (la última respuesta al portapapeles), `/status` (modelo, modo y permiso, carpeta y entorno, rama, seguimiento de PR, bucles), `/rename …` (como `/title`), `/clear` (un chat nuevo, como `/new`), `/reload-skills` (vuelve a leer las habilidades y las personalizaciones).
- **Guías**: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/deep-research <topic>` cargan esa guía y empiezan el trabajo. Nombrar una guía en tu mensaje (o `@skill:code-review`) sigue cargándola por sí solo.

En el chat de la CLI de terminal (REPL) también: `/doctor` `/env [discover]` `/pr [status|<number>]` `/branch [name]` `/diff` `/copy` (la última respuesta al portapapeles) `/clear`, y un comando por cada guía nueva: `/code-review [what]` `/security-review [what]` `/simplify [what]` `/verify [what]` `/init` `/autofix-pr [number]` `/deep-research <topic>`. Más en el chat de terminal: `!command`, `/tag`, `/archive`, `/unarchive`, `/tree`, `/edit`, `/retry`, `/handoff <goal>`, `/export-html`, `/compact <focus>`, `/steer`, `/inject`, `/mode` (ver [`!command`, etiquetas, ramas, traspaso y exportación](#command-tags-branches-handoff-and-export)).

<a id="command-tags-branches-handoff-and-export"></a>

## `!command`, etiquetas, ramas, traspaso y exportación

En la app y en el chat de terminal (el REPL); se nombran las rutas del servidor. Nada de esto cambia cómo se guarda un chat: siguen siendo los mismos archivos en `sessions/`.

- **`!command`** ejecuta tú mismo un comando de shell, sin llamar a ningún modelo: `!git status`. Pasa por las mismas protecciones que el `run_command` de la IA (ajuste de permisos, lista de bloqueo; la Guardia de Descargas pregunta primero), muestra la salida y el código de salida, y agrega al chat una breve nota `[Shell] $ …` (salida cortada a 4000 caracteres) para que la siguiente respuesta de la IA sepa lo que viste. En la app, escribe `!git status` en el cuadro de mensaje: la salida aparece como una tarjeta **Shell** en el chat (código de salida, tiempo), y un comando por el que tu permiso pregunta recibe primero la aprobación habitual (`POST /api/shell-escape`: `sessionId`, `ws`, `command`).
- **`/tag <name>`** etiqueta el chat (`/tag -<name>` quita una). **`/archive`** lo oculta de las listas de chats sin eliminarlo, **`/unarchive`** lo devuelve, y `comedy sessions --archived` enumera los ocultos. `POST /api/sessions/tag`, `POST /api/sessions/archive` y `POST /api/sessions/bulk` (`ids`, `action`: `archive`, `unarchive`, `delete`, `export` o `tag`) hacen lo mismo para la app; `GET /api/sessions?archived=1|0` filtra la lista. En la app: clic derecho en un chat → **Archivar** o **Etiquetas…** (las etiquetas aparecen como `#tag` en la lista), **Mostrar Archivados** debajo de la lista de chats, y **Seleccionar Varios Chats…** (filtra por título o `#tag`) para archivar, etiquetar, exportar o eliminar varios a la vez. `comedy sessions --all` (o `/sessions all`) lista todos los chats, no solo los 25 más nuevos.
- **Ramas.** `/edit <prompt>` reemplaza tu último mensaje y `/retry` vuelve a pedir la última respuesta; la versión anterior se conserva como una rama en vez de tirarse. `/tree` enumera las ramas, `/tree <n>` cambia a una, y `/tree summarize <n>` hace que el modelo resuma una rama y lleva el resumen a la rama en la que estás (`public/sessiontree.js`). En la app, `/tree` abre las ramas con **Cambiar a la Rama** y **Resumir en Esta Rama**, y Editar y Reintentar conservan las versiones anteriores como ramas (‹ › en el mensaje). Un chat con ramas creadas en la terminal se abre en su rama actual y conserva las demás.
- **`/handoff <next goal>`** inicia un chat nuevo a partir de este: se muestra un borrador centrado (lo que se pidió, las decisiones clave, los archivos tocados, los comandos ejecutados, los pasos fallidos, dónde se quedó, y un breve resumen del modelo cuando hay un modelo activo) y, si dices que sí, se convierte en el primer mensaje de un chat nuevo enlazado con el anterior (`handoffFrom`). En la app el borrador se abre en una ventana para editarlo, con un resumen del modelo (activado de forma predeterminada; desmárcalo para omitir la llamada al modelo), y **Iniciar Chat Nuevo** lo envía.
- **`/compact <focus>`** condensa el chat e indica qué conservar: `/compact keep the API decisions`. En la app y en la CLI.
- **Exportar.** `GET /api/export?format=json|html|md` (agrega `&ids=<chat>,<chat>` para algunos chats, y `&sanitize=1` para ocultar antes los secretos y las rutas personales) da el JSON importable, una página HTML sin conexión o Markdown. En la terminal, `/export-html [file] [--sanitize]` guarda el chat actual como esa página HTML (`lib/exporthtml.js`). En la app, **⇅ Importar / Exportar → Exportar** tiene un **Formato** (JSON, HTML o Markdown) y **Ocultar secretos y rutas personales** (marcado de forma predeterminada), y `/export html redact` (o `md`, `json`) lo hace con el chat abierto. **Importar** vuelve a leer todos estos archivos: **⇅ Importar / Exportar → Importar**, `/import <file>` en la terminal o `comedy sessions import <file>` (`lib/chatimport.js`). También admite una traza de razonamiento (`.jsonl`) y una partida de ajedrez (`.pgn`). Solo el JSON tiene todo lo de un chat; de los demás archivos vuelve lo que muestran.

---

← [Permisos y seguridad](permissions.md) · [Todas las páginas](README.md) · [Comandos de barra](commands.md) →
