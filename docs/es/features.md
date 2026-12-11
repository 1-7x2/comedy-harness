<p align="center">
  <a href="../zh-CN/features.md">中文（简体）</a> |
  <a href="../en/features.md">English</a> |
  <a href="../fr/features.md">Français</a> |
  <a href="../de/features.md">Deutsch</a> |
  <a href="../id/features.md">Bahasa Indonesia</a> |
  <a href="../ja/features.md">日本語</a> |
  <a href="../ko/features.md">한국어</a> |
  <a href="../pt/features.md">Português</a> |
  <a href="../ru/features.md">Русский</a> |
  <a href="../es/features.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Funciones

Todo lo que hace Comedy Harness, de un vistazo, y cómo funcionan los chats, los borradores, los documentos y las notas de Obsidian. Las demás páginas tienen los detalles.

**En esta página:** [Qué hace](#what-it-does) · [Cada conversación es independiente](#every-conversation-is-its-own) · [Bifurcar un chat y el modo concentración](#fork-a-chat-and-focus-mode) · [Leer documentos y notebooks](#reading-documents-and-notebooks) · [Notas de Obsidian](#obsidian-notes) · [Atajos](#shortcuts)

<a id="what-it-does"></a>

## Qué hace

| Área | Funciones |
|---|---|
| Proyectos y espacio de trabajo | Árbol de **Proyectos** con conversaciones anidadas, agregar/filtrar rápido, **Sin proyecto** al final del menú de carpetas (de verdad ninguno: sin carpeta, sin ruta, un icono de carpeta tachada; el chat queda en Conversaciones, el agente no tiene archivos de proyecto ni comandos, y solo lee o escribe los archivos que nombras con su ruta completa, preguntando antes), reglas y permisos por proyecto, navegación Atrás/Adelante por el historial de conversaciones, **Modo de checkout** (`Local Checkout`, `Git Worktree`, `Git Branch`), **Abrir IDE** con un clic (`Antigravity`, `VS Code`, `Explorer`), **Bifurcar chat** (`/fork`, el botón **Bifurcar** en tus mensajes, clic derecho en un mensaje → **Bifurcar el chat desde aquí**, o el menú del título: una copia hasta ese punto; el original queda como estaba), **modo concentración** (`/focus`, el botón de la barra superior o `Alt+Shift+F`), **Entornos** (`Local`, `Git Worktree`, `SSH`, `WSL`; los hosts de `~/.ssh/config` y las distribuciones de WSL instaladas se encuentran por ti; cada uno con sus propias variables y su script de configuración; se abren desde el botón **Entornos** de la barra lateral, el chip Entornos del cuadro de mensaje, los menús de carpeta, checkout y título, o `/env`; ver [Entornos](git.md#environments-local-git-worktree-ssh-and-wsl)) y **carpetas adicionales** para un chat (**+ → Agregar carpeta**, `/add-dir`, o `add_dir` de `manage_environment` desde la IA) |
| Git y GitHub | Recuadro Git del panel Archivos: **selector de ramas** (cambiar, crear, eliminar, incorporar la rama predeterminada con una fusión), **stashes**, una **barra de conflictos de fusión** (Pedir a la IA que los resuelva, Abortar fusión), **notas de revisión en líneas del diff** que se envían a la IA como una sola revisión. **Ventana de GitHub, 4 pestañas**: Pull requests (comprobaciones, revisiones, hilos de revisión, fusionar, fusión automática, borrador/listo), Incidencias, Acciones (registros de trabajos, volver a ejecutar los trabajos fallidos), Repos (buscar, clonar). Usa **GitHub CLI (`gh`) de forma predeterminada** tanto para las herramientas de GitHub como para `git push`/`pull` (con un tutorial de configuración paso a paso integrado cuando `gh` todavía no está configurado; opcional en **Configuración → Modelos y claves** para recurrir a un token de la configuración, a `GITHUB_TOKEN` o a las credenciales propias de Git). Una **píldora de PR** en vivo en la barra superior (el pull request de la rama con un punto de estado y una marca de seguimiento / autocorrección; haz clic en ella para ver ese PR en la ventana de GitHub). **Seguimiento de PR** con los interruptores **Autocorregir CI** (un prompt de corrección con el registro del fallo entra solo en el chat) y **Autoarchivar** (ver [Git y GitHub](git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch)) |
| Permisos junto al chat | **Ventana emergente del escudo 🛡️ justo en la barra del cuadro de mensaje** (sin tener que buscar en Configuración): cambia de ajuste predefinido (`Turbo`, `Workspace`, `Auto-Read`, `Ask`, `Sandbox`), activa o desactiva la **Guardia de descargas (siempre pregunta antes de descargar)**, la política de archivos externos, las listas de dominios permitidos de internet/navegador y las excepciones por proyecto |
| Personalizaciones y REA | Ventana unificada de **Personalizaciones** con **Habilidades Markdown** (`SKILL.md` en `skills/`, `.agents/skills`, `.comedy/skills` y `~/.agents/skills`), **Habilidades de prompts de barra**, **Reglas del espacio de trabajo y personalizadas**, **Servidores MCP** (iniciados y conectados: agregados aquí, por una IA con tu OK o desde el `.mcp.json` de un proyecto una vez que lo permites; ver más abajo), **REA** (Reverse Engineer Anything) integrado: todas sus herramientas, para cualquier IA, y **CodeGraph** integrado: un mapa del código del proyecto en el que la IA busca en un solo paso, indexado cuando lo pides (ver más abajo) |
| Panel auxiliar (6 pestañas) | **Tareas** (el plan del agente con un anillo de progreso y una línea de tiempo de pasos, además de todas las guías que la IA puede usar y cuáles está usando; la IA las carga sola), **Artefactos** (Markdown / vista previa HTML en sandbox / Mermaid), **Agentes** (actividad en vivo de los subagentes ayudantes), **Terminales** (sesiones interactivas de procesos en segundo plano con stdin/kill), **Archivos** (cambios rastreados `+add/-del` + `git status` en vivo) y **Navegador** (un navegador real con pestañas que compartes con la IA, en vivo en el panel de la app de escritorio: barra de direcciones, atrás/adelante/recargar, permiso de la IA por sitio, vista de lectura, una franja de servidor de desarrollo y viewport bajo la barra de direcciones; ver [la pestaña Navegador](tools.md#the-browser-tab-shared-with-the-ai)) |
| Herramientas del agente y navegador | `list_dir`, `read_file`, `search_files`, `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `batch_tools`, `run_command` (un servidor o una app que sigue en marcha pasa a segundo plano en cuanto arranca, con su dirección, para que el agente pueda abrirlo y comprobarlo), `manage_task`, `package_app` (`update.bat` y un instalador para una app que construyó, ver más abajo), `create_artifact`, `find_tool` y `find_guide` (cargan más herramientas y guías cuando hacen falta; `use_skill` es el nombre antiguo), `create_skill`, las herramientas `rea_*` de REA, `mcp_codegraph_explore` de CodeGraph, las herramientas `mcp_<server>_*` de otros servidores MCP y `manage_mcp` (agregar y conectar servidores MCP), `schedule_task`, `web_search`, `web_fetch`, **`web_interact`** (pestañas, una instantánea de la página con referencias a elementos, hacer clic/escribir/seleccionar/marcar/pulsar por referencia, esperar, capturas de pantalla, texto de la página, registros de consola y de red, diálogos: en la pestaña Navegador que ves, y las capturas llegan a los modelos que pueden ver imágenes), `github_prs`, `github_issues`, `github_checks`, `github_watch_pr`, `github_repos` de GitHub, `manage_environment`, las herramientas de servidor de desarrollo y viewport `preview_list`, `preview_start`, `preview_stop`, `preview_logs`, `preview_snapshot`, `preview_click`, `preview_fill`, `preview_eval`, `preview_screenshot`, `preview_console_logs`, `preview_network`, `preview_inspect`, `preview_resize`, los bucles de sesión `cron_create` / `cron_list` / `cron_delete`, y `read_clipboard`, `write_clipboard`, `list_windows`, `open_application`, `present_files`, `push_notification`, `mcp_resources`, `list_agents`, `enter_plan_mode` / `exit_plan_mode` (ver [Vista previa del servidor de desarrollo](tools.md#dev-server-preview-desktop-helpers-session-loops-and-new-guides)) |
| Respuestas que se pueden usar | Cualquier modelo puede poner una interfaz real en su mensaje: clasificaciones con imágenes e insignias, pestañas, columnas, tarjetas, carruseles, tablas que se ordenan, gráficos, deslizadores con resultados en vivo, cuestionarios, opciones y formularios que responden. Pide ver algo («muéstrame una rana con sombrero») y encuentra en la web imágenes reales que encajan, cada una con la página de la que viene (consulta [Respuestas con interfaz e imágenes de la web](tools.md#replies-with-interface-and-web-pictures)) |
| Uso del ordenador y multimedia | **Uso del ordenador** para cualquier IA: `computer` ve tu pantalla de Windows, hace clic, escribe y cambia de ventana bajo una barra con **Pausar**, **Tomar el control** y **Detener** (Esc), revisa la interfaz con `zoom` y `measure` exactos al píxel, y te pide las contraseñas y los CAPTCHA. **Estudio multimedia**: `create_image` (SVG o HTML a PNG, un `.svg` de verdad, o un `.ico` de Windows), `create_sound` (48 efectos, unos 190 instrumentos modelados a partir de su física, pasos e impactos sobre 32 materiales, salas y altavoces reales, canciones, frases habladas, o un módulo de sonido para una app) y `create_video` (canvas o HTML a MP4, WebM o GIF con banda sonora; películas con tomas 2D y 3D, 75 transiciones, 24 efectos y una cámara que tiembla, orbita y sigue), además de `create_3d` (escenas de Three.js como imágenes, videos o modelos `.glb`/`.stl`/`.obj`), que se muestran, se reproducen y se giran en el chat. Ver [Uso del ordenador](tools.md#computer-use-the-ai-works-on-your-windows-desktop) y [Estudio multimedia](tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code). |
| Modos | **Agente**, **modo Meta** (`/goal`, bucle autónomo con verificación), **modo Boost** (`/boost`, rigor arquitectónico profundo), **modo Plan** (solo lectura + `submit_plan`) y **modo Chat** (solo conversación + herramientas web) |
| Menciones | **Menciones con `@`** mejoradas para `@file`, `@folder/`, `@skill:<name>`, `@rule:<name>` y `@chat:<name>` |
| CLI de terminal | Integrada en la app (botón `>_` o `/cli`) y en el lanzador (`Comedy Harness.cmd cli`): REPL interactivo + `run` no interactivo, `projects`, `skills`, `fetch`, `rea <file or app folder>` (un primer vistazo con REA), `mcp` (servidores MCP; `mcp connect <name>`), `codegraph [index|rebuild]` (el índice de código de la carpeta), `doctor` (comprobación de la configuración), `env [list|discover|test <name>]` (Entornos), `pr [list|status|<number>]` (pull requests) y `serve`, con las mismas reglas de confirmación de la Guardia de descargas |
| Tono de internet | Entiende etiquetas de tono como `/s` (sarcasmo), `/j` (broma), `/hj`, `/srs`, `/lh`, `/gen`, `/nm` y la jerga común (ngl, fr, lowkey, no cap, 💀). Las etiquetas se muestran como pistas en tus mensajes; los modificadores de shell como `del /s /q` no se tocan. `/j` y `/hj` también activan los ayudantes de chistes y juegos de palabras (ver [Plugins ocultos](plugins.md#hidden-plugins-wordplay-and-jokes)) |
| De Ollama y la nube | Modelos locales, control deslizante de longitud de contexto (`num_ctx`), esfuerzo de razonamiento, adjuntos de visión, adjuntos de sonido medidos para todos los modelos, extracción de PDF / Word / PowerPoint / Excel / texto, arrastrar y soltar y pegar, administración de modelos locales, además de 36 proveedores en la nube |
| Trabajo en equipo y automatizaciones | El trabajo en equipo siempre está activo en los modos Agente, Meta y Boost: subagentes ayudantes (`delegate_task`; los ayudantes que se reparten juntos trabajan al mismo tiempo), **tus propios agentes ayudantes** (archivos Markdown con sus propias herramientas, modelo e instrucciones), un ayudante puede trabajar en **su propia copia de Git** en una rama, y un ayudante revisor lee y ejecuta los archivos modificados antes de que el agente termine. No hay nada que activar. **Automatizaciones** (`Automations` + `schedule_task`): cada pocos minutos, a diario, una vez en una fecha y hora, o con un horario cron, ejecutadas por el servidor de Comedy Harness para que sigan funcionando aunque la página esté cerrada (ver más abajo). **Bucles de sesión** (`/loop` o `cron_create`): el mismo prompt otra vez en este chat cada pocos minutos mientras la app está abierta. Memoria a largo plazo y una insignia de confianza |
| Notas de Obsidian | Conecta tu bóveda una vez (**Configuración → Obsidian**, o por proyecto). Luego pide en palabras normales o con `/note`: crear, agregar, leer, buscar, listar carpetas y enlazar notas, en Markdown real de Obsidian. También funciona con modelos locales pequeños (ver más abajo) |
| Sin inicio de sesión | **⇅ Importar / Exportar**: uno o todos los chats a `.json` (las claves API nunca se exportan), fusión al importar, exportación de un chat a Markdown |

<a id="every-conversation-is-its-own"></a>

## Cada conversación es independiente

- **Modelo**: elegir un modelo solo cambia el chat en el que estás. Los demás chats conservan el suyo, y los chats nuevos empiezan con el predeterminado. Para cambiar el predeterminado, abre el menú de modelos y pulsa **Usar este** debajo de *Chats nuevos*.
- **Lo que escribes**: cada chat conserva su propio texto sin enviar y sus adjuntos. Cambia de chat y el cuadro muestra el borrador de ese chat, o nada. Los borradores sobreviven a una recarga; los adjuntos duran hasta que se cierra la app. Editar un mensaje antiguo aparta tu borrador y lo recupera después.
- **Los chats nuevos** empiezan de cero: el modelo predeterminado, el modo Agente y el permiso del proyecto. Solo la carpeta del proyecto viene del chat en el que estabas.
- **El botón +** abre un menú: **Agregar archivos o fotos** (el selector de archivos, como antes) y **Agregar carpeta**. Una carpeta viaja con tu mensaje como una lista de lo que contiene, con tres niveles de profundidad, y las carpetas generadas y los archivos grandes se marcan en lugar de listarse. La IA puede leer los archivos de una carpeta que agregaste sin preguntar cada vez (escribir allí sigue preguntando).

<a id="fork-a-chat-and-focus-mode"></a>

## Bifurcar un chat y el modo concentración

- **Bifurcar chat**: `/fork` (todo el chat), el botón **Bifurcar** en tus mensajes, clic derecho en un mensaje → **Bifurcar el chat desde aquí**, o **Bifurcar chat** en el menú del título (clic derecho en el título del chat o en el chip de la carpeta). Se abre un chat nuevo con el nombre del anterior y “(bifurcación)”, con los mensajes hasta ese punto (desde un mensaje: hasta el final de su turno) y la configuración del chat: carpeta, entorno, modo de checkout, modelo, modo, razonamiento, permiso y carpetas adicionales. El original queda como estaba.
- **Modo concentración**: `/focus`, el botón de la barra superior o `Alt+Shift+F`. Solo la conversación y el cuadro de mensaje: la barra lateral, el panel lateral, los botones de atrás, adelante, búsqueda y paneles, el medidor de contexto y la píldora de PR se apartan; el título del chat y el botón de concentración se quedan. La app lo recuerda después de reiniciar.

<a id="reading-documents-and-notebooks"></a>

## Leer documentos y notebooks

`read_file` lee archivos PDF, Word, PowerPoint y Excel como texto, y un notebook de Jupyter como celdas numeradas con sus salidas; `notebook_edit` reemplaza, inserta o elimina una celda.

<a id="obsidian-notes"></a>

## Notas de Obsidian

Elige la carpeta de tu bóveda una vez en **Configuración → Obsidian** (la carpeta que abriste en Obsidian; las bóvedas que Obsidian ya conoce se ofrecen con un clic). Un proyecto puede tener su propia bóveda en su Configuración del proyecto. Si no hay ninguna bóveda definida, la primera petición de nota la pide, y una ruta de carpeta escrita en el mensaje se usa directamente.

Luego pide con tus propias palabras, por ejemplo *Haz una nota sobre masa madre*, *Agrega "comprar estacas de 6 ft" a mi nota Garden Plan*, *Enlaza Tomato Care y Garden Plan*, *Busca albahaca en mis notas*, *Resume mi nota Garden Plan*, *Guarda esa respuesta como nota de Obsidian*. O usa `/note topic`, `/note add "text" to Note`, `/note link A and B`, `/note search word`. La nota diaria de hoy también funciona.

- **Markdown real de Obsidian**: frontmatter YAML (`tags`, `created`), un `# Title`, secciones `##`, callouts, `[[wikilinks]]` bajo `## Related` (en ambos sentidos al enlazar). Los enlaces solo se crean hacia notas que existen.
- **Seguro**: cada ruta se comprueba para que no salga de la bóveda (sin `..`, sin `.obsidian`, sin enlaces que lleven fuera), los nombres se limpian de caracteres que Windows o los enlaces de Obsidian no admiten, y una nota existente (con el mismo nombre en cualquier parte de la bóveda) nunca se reemplaza: se te pregunta si quieres agregarle contenido, conservar ambas (`Name 2`) o reemplazarla.
- **Todos los modelos**: los modelos locales pequeños no tienen que llamar herramientas. El arnés detecta la petición, el modelo escribe solo el texto (una respuesta JSON) y la app construye y guarda la nota. Enlazar, buscar y listar carpetas no necesita ningún modelo. Los modelos en la nube con herramientas reciben las herramientas `note_*` y una guía breve, solo para los mensajes sobre notas.
- **Tarjetas**: cada resultado muestra una tarjeta con **Abrir en Obsidian** (enlace `obsidian://`) y **Mostrar en la carpeta**.
- Código: `lib/obsidian.js` (servidor), `public/notes.js` (reglas de intención, guía, tarjetas), `autoNotes` en `public/app.js`, `skills/obsidian-notes/SKILL.md`.
- **Carpetas privadas**: una carpeta de la bóveda llamada **DO NOT READ** (o *Don't read*, *Never open*, *Do not touch*…) nunca se lista, busca, lee ni escribe por ninguna IA.

<a id="project-notes-automatic"></a>

### Notas del proyecto (automáticas)

Con una bóveda conectada, cada IA que trabaja en un proyecto lo conoce, un poco como Jarvis conoce el traje. No hay nada que activar:

- **Antes de empezar**, Comedy Harness busca la carpeta del proyecto en la bóveda. Se guía por la carpeta de trabajo (o la carpeta en la que sus notas dicen que vive el proyecto) y por un nombre que tú le des (*“mi app llamada Calcy”*). Sin carpeta, o con tu carpeta personal, también busca un proyecto que el mensaje nombre (*“arregla la barra lateral de comedy harness”*) o describa (*“la app de herramientas en FastAPI”*). El modelo recibe un resumen breve: qué es el proyecto, las reglas de su nota **Working With Me** y el trabajo más reciente.
- **Después de cada trabajo** que usó herramientas en el proyecto, el arnés escribe una entrada en la nota **Log YYYY-MM-DD** de ese día: lo que pediste, lo que se hizo, los archivos cambiados o agregados, los comandos ejecutados y las páginas revisadas, todo tomado del registro de herramientas. Las reglas que indicas mientras trabajas (*“mantén siempre la interfaz oscura”*, *“jangan pakai emoji”*, *“nunca toques las pruebas”*) van a **Working With Me** con la fecha, cada una solo una vez, junto con los modelos que trabajaron en ello.
- **¿Todavía no hay carpeta?** Se crea al final del primer trabajo, junto a las demás carpetas de proyectos que ya hay en la bóveda (si no, en el nivel superior). Su nombre sale del nombre que diste, del nombre del proyecto en Comedy Harness o de su carpeta, o del nombre más sencillo para lo que se pidió (*Calculator Project* para una app de calculadora, *Timer Project* para una app de temporizador). Recibe **`<Name> - Project Context`** (qué es, a partir del README y de tu primera petición; dónde vive; enlaces a los registros) y **Working With Me**.
- Las notas que ya existen (escritas por ti o por otra IA) solo reciben contenido nuevo; nunca se reescriben. Funciona en la app, con todos los modelos y modos, y en la CLI de terminal.
- Código: `lib/projectnotes.js` (el lado de la bóveda), `public/projectnotes.js` (reglas, nombres, entradas del registro), `loadProjectBrief` / `autoProjectLog` en `public/app.js`.

<a id="shortcuts"></a>

## Atajos

Ctrl+N chat nuevo · Ctrl+K buscar · Enter enviar · Shift+Enter nueva línea · Esc detener / cancelar · Enter mientras la IA responde pone el mensaje en cola (varios se encolan en orden) · ↑ en un cuadro vacío recupera el último en cola · Alt+Shift+F modo concentración · Alt+Shift+Z rebobinar · clic derecho en el título del chat o en el chip de la carpeta: abrir en VS Code / Antigravity / Explorer, copiar la ruta

---

← [Instalar e iniciar](install.md) · [Todas las páginas](README.md) · [Agentes y modos](agents.md) →
