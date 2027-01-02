<p align="center">
  <a href="../zh-CN/agents.md">中文（简体）</a> |
  <a href="../en/agents.md">English</a> |
  <a href="../fr/agents.md">Français</a> |
  <a href="../de/agents.md">Deutsch</a> |
  <a href="../id/agents.md">Bahasa Indonesia</a> |
  <a href="../ja/agents.md">日本語</a> |
  <a href="../ko/agents.md">한국어</a> |
  <a href="../pt/agents.md">Português</a> |
  <a href="../ru/agents.md">Русский</a> |
  <a href="../es/agents.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Agentes y modos

Cómo trabaja la IA en Comedy Harness: sus modos, los agentes ayudantes, las automatizaciones, las herramientas y guías que carga, y las reglas con las que trabaja.

Elige cómo trabaja la IA con el selector de modo junto al cuadro de mensaje, o con un comando de barra:

| Modo | Qué hace |
|---|---|
| **Agente** | El predeterminado. Lee, escribe y edita archivos, ejecuta comandos, usa el navegador y reparte partes del trabajo entre agentes ayudantes. |
| **Plan** | Solo lectura. Echa un vistazo y termina con un plan (`submit_plan`) para que lo apruebes antes de que cambie nada. |
| **Meta** | `/goal`: un bucle autónomo que sigue trabajando y comprobando hasta cumplir la meta. |
| **Boost** | `/boost`: rigor arquitectónico profundo para cambios grandes o complicados. |
| **Chat** | Solo conversar y herramientas web. |

El trabajo en equipo siempre está activo en los modos Agente, Meta y Boost, sin nada que activar: la IA reparte partes de un trabajo entre ayudantes (`delegate_task`; los ayudantes que se reparten juntos trabajan al mismo tiempo), puedes escribir **tus propios agentes ayudantes** (archivos Markdown con sus propias herramientas, modelo e instrucciones), un ayudante puede trabajar en **su propia copia de Git** en una rama, y un ayudante revisor lee y ejecuta los archivos modificados antes de que el agente termine. Tus propios modos personalizados y los límites de gasto están más abajo.

**Contenido:** [Modos personalizados y límites de gasto](#custom-modes-and-spend-caps) · [Tus propios agentes ayudantes y su propia copia de Git](#helper-agents-of-your-own-and-their-own-git-copy) · [Automatizaciones](#automations) · [Herramientas y guías a demanda](#tools-and-guides-on-demand) · [Ediciones quirúrgicas](#surgical-edits) · [Trabajo honesto: sin trampas con las pruebas, sin reescrituras](#honest-work-no-cheating-on-tests-no-rewrites) · [Archivos de reglas](#rules-files) · [Contexto, tokens y ejecución de herramientas](#context-tokens-and-tool-execution) · [Informes, errores por el camino, consultar datos y ayuda para los modelos pequeños](#reports-bugs-along-the-way-looking-things-up-and-help-for-small-models) · [Buena interfaz y proyectos grandes](#good-ui-and-big-projects) · [Dónde pone la IA los archivos nuevos: la carpeta Comedy Harness y su bloc de notas](#where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad) · [El ciclo de razonamiento y su traza](#the-reasoning-loop-and-its-trace) · [Esperar con un temporizador](#waiting-with-a-timer) · [Deshacer los cambios de archivos de la IA](#undo-the-ais-file-changes) · [Las apps salen listas para usar: update.bat y un instalador](#apps-ship-ready-to-use-updatebat-and-an-installer) · [Eventos en vivo y el índice de chats](#live-events-and-the-chat-index)

<a id="custom-modes-and-spend-caps"></a>

## Modos personalizados y límites de gasto

- **Tus propios modos.** Un archivo Markdown en `.comedy/modes/` (el del proyecto) o en `~/.comedy/modes/` (el tuyo; el del proyecto gana si el nombre coincide) agrega un modo junto a Agente, Plan, Meta, Boost y Chat. Los cinco nombres integrados no se pueden reutilizar (`lib/modes.js`):
  ```markdown
  ---
  name: docs-only
  description: Writes documentation, never code
  tools: read_file, search_files, write_file, edit_file
  editPaths: "*.md", docs/**
  preset: reads
  ---
  You write and tidy documentation. Never change code.
  ```
  `tools` es la lista de permitidas (los patrones como `write_*` funcionan; omítela para tener todas las herramientas). `editPaths` limita dónde pueden escribir las herramientas de escritura de archivos, solo dentro de la carpeta de trabajo; mientras está definida, los comandos solo se ejecutan si `tools` nombra `run_command`. `preset` es el permiso con el que empieza y `model` un modelo opcional. El cuerpo es la instrucción adicional del modo. El servidor aplica la lista de herramientas y las rutas en cada llamada, también dentro de `run_code`. El `/mode` del chat de terminal los enumera y `/mode <name>` cambia de modo. En la app aparecen en el menú de modos con una insignia **Personalizados**, y `/mode <name>` funciona allí también; a la IA se le comunican las reglas del modo y recibe solo sus herramientas. `GET /api/modes?ws=<folder>` los enumera.
- **Límites de Gasto.** `spendCapChat` (dólares estadounidenses por chat), `spendCapDaily` (todos los chats de hoy) y `spendWarnAt` (una fracción de un límite, `0.8` de forma predeterminada) en `settings.json` (`public/spendcap.js`). Antes de cada llamada al modelo, la app y el chat de terminal los comprueban: al llegar a `spendWarnAt` de un límite, avisa una vez, y al llegar al límite la ejecución se detiene con un mensaje que dice qué límite y cuánto se gastó. El costo es el que informa el proveedor (OpenRouter lo hace), o tu `modelPricing` (`{"provider:model": {"input": 0.5, "output": 1.5}}`, dólares por 1M de tokens); los modelos locales son gratuitos a menos que les pongas precio. `GET /api/spend/today` da el total de hoy. En la app están en Configuración → Modelos y Claves → **Precios y Gastos…**, y un chat detenido por un límite lo dice bajo su última respuesta.

<a id="helper-agents-of-your-own-and-their-own-git-copy"></a>

## Tus propios agentes ayudantes y su propia copia de Git

Un agente ayudante es un archivo Markdown en `.comedy/agents/` o `.agents/agents/` (el del proyecto) o en `~/.comedy/agents/` (el tuyo, para todos los proyectos; el del proyecto gana si el nombre coincide) (`lib/agents.js`):

```markdown
---
name: test-writer
description: Writes and runs unit tests for code it is pointed at
tools: read_file, search_files, write_file, edit_file, run_command
model: ollama:qwen2.5-coder:7b
steps: 30
isolation: worktree
---
You write small, focused tests with the project's own test runner. Run them before you report.
```

- El agente ve el nombre y la descripción de cada ayudante y le encarga trabajo con `delegate_task` (`agent: "test-writer"`). Omite `tools` para darles todas; se entienden los nombres de herramientas de otros sistemas (`Read`, `Grep`, `Bash`, `Edit`…). `model` es `inherit` (el modelo del chat) cuando se omite; `steps` es cuántas rondas de herramientas recibe (20, hasta 60). Personalizaciones los enumera.
- **`isolation: worktree`** (o el `isolation: "worktree"` de `delegate_task` para cualquier ayudante): el ayudante trabaja en su propia copia de Git del proyecto (`git worktree`, en `%TEMP%\comedy-worktrees\`), creada a partir del último commit, en una rama `comedy/helper-<name>-<id>`. Cuando termina, sus cambios se confirman en esa rama y la copia se elimina; el resultado nombra la rama y lo que cambió, así que varios ayudantes pueden cambiar los mismos archivos sin estorbarse. Tu carpeta no se toca, así que el revisor y las comprobaciones previas al “hecho” dejan esos cambios en paz. La pestaña Archivos enumera las ramas de los ayudantes con **Ver Diff**, **Fusionar** y **Eliminar**. Una carpeta que no es un repositorio de Git (o que todavía no tiene ningún commit) lo dice en vez de hacerlo.
- El modo de checkout Git Worktree ahora avisa cuando la carpeta tiene cambios sin confirmar (no están en la copia nueva).
- **`.worktreeinclude`**: un archivo en la raíz del repositorio (patrones de `.gitignore`, uno por línea) que enumera archivos locales ignorados que un worktree nuevo también necesita, como `.env.local` o una configuración de desarrollo. Cada archivo que coincide y que Git ignora se copia en un worktree nuevo, para el modo de checkout Git Worktree y para la copia de un ayudante (nunca sobre un archivo que ya está allí; como máximo 2000 archivos y 200 MB). Sin el archivo no se copia nada.
- **Mirar la rama de un worktree y unirla** (`lib/worktrees.js`): `GET /api/worktrees/diff?workspace=…&branch=…` muestra lo que cambió una rama desde que se separó de la actual, y `POST /api/worktrees/merge` (`workspace`, `branch`, opcionalmente `keepConflicts`) la fusiona con la rama actual. Se niega mientras el proyecto tenga cambios sin confirmar (los enumera), y ante un conflicto aborta la fusión y enumera los archivos en conflicto, a menos que `keepConflicts` deje la fusión abierta para que la resuelvas. En la pestaña Archivos, **Fusionar** pregunta primero; ante un conflicto eliges **Que la IA los Resuelva** (la fusión queda abierta y la IA recibe los archivos en conflicto como tu siguiente mensaje) o **Los Arreglo Yo**.

<a id="automations"></a>

## Automatizaciones

Las **Automatizaciones** (barra lateral, o el `schedule_task` de la IA) ejecutan un prompt según un horario, cada ejecución en un chat nuevo (“Automation: <name>”) en su carpeta de trabajo, con su propio modelo y permiso. Horarios: cada 15, 30, 60 o 360 minutos; a diario a una hora fija; **una vez** en una fecha y hora (se desactiva sola después); o **cron** (`minute hour day month weekday`, como `*/30 9-17 * * MON-FRI`; rangos, pasos, nombres, y día del mes o de la semana como lo hace cron). La ventana muestra la próxima ejecución antes de guardar, y la última ejecución de cada automatización (hecha, o por qué falló) con **Abrir Chat**. Una automatización cuya carpeta se movió o se eliminó no se ejecuta (antes seguía en otra carpeta); la ventana lo indica y te deja elegir una nueva.

- **El servidor de Comedy Harness las ejecuta** (`server.js`, `public/schedule.js`), con el agente de la CLI de terminal y sin ventana, así que siguen funcionando mientras la página está cerrada o recargada, siempre que el propio Comedy Harness esté en marcha (la app de escritorio: mientras su ventana está abierta; la versión para navegador: mientras `server.js` está en marcha). Antes solo se ejecutaban mientras la página estaba abierta.
- **Los recordatorios** están en la misma ventana: un texto y una hora, y aparece una notificación, sin ninguna IA. Consulta [El propio Comedy Harness](tools.md#comedy-harness-itself).
- Nadie vigila una ejecución: todo lo que necesitaría tu OK se responde con un no y las descargas nunca se ejecutan, así que elige el permiso que necesita (Lectura Automática, Espacio de Trabajo, Sandbox o Turbo). Una ejecución se detiene en su límite de tiempo: 30 minutos, salvo que elijas otro. El formulario también fija los días de la semana, el modelo y el nivel de pensamiento, y dice el horario con palabras; **Duplicar** crea una nueva a partir de otra. Cuando una ejecución termina, una notificación lo dice y un clic abre su chat.

<a id="tools-and-guides-on-demand"></a>

## Herramientas y guías a demanda

En vez de poner todas las herramientas y manuales en cada prompt, cada IA los busca cuando su tarea los necesita (el catálogo parcial de herramientas con función de búsqueda de OpenCode, y el catálogo de habilidades de DeepSeek Harness que solo guarda resúmenes):

- **Las herramientas de uso diario están cargadas**: `list_dir`, `read_file`, `search_files`, `find_files`, `write_file`, `edit_file`, `run_command`, `todo_write`, `ask_user`, `find_tool`, `find_guide`, `web_search`, `web_fetch`. El resto (`multi_edit`, `apply_patch`, `batch_tools`, `manage_task`, `read_tasks`, `package_app`, `create_artifact`, `web_interact`, `schedule_task`, `remember`…) se nombran en una línea del prompt.
- **`find_tool`** las busca según lo que el modelo quiere hacer (o por nombres exactos) y carga las coincidencias durante el resto del chat. Llamar a una por su nombre también la carga y ejecuta la llamada. Los modelos locales también las reciben ahora (antes las perdían por completo). Sin palabras, enumera todas las herramientas por grupos: las integradas, REA, cada servidor MCP (también los de un plugin) y cada extensión, y dice cuáles no están disponibles ahora y por qué. `all github`, o `all` y el nombre de un servidor, da un grupo con lo que hace cada herramienta.
- **La lista de herramientas conserva su orden.** Primero van las herramientas de uso diario, luego las extras cargadas en el orden en que se cargaron: una nueva va al final, una usada de nuevo conserva su sitio, y cuando hay más de 8 cargadas se va la que se usó hace más tiempo. La lista de herramientas es el principio de cada petición, así que el modelo (y la caché de prompts de un proveedor) no la vuelve a leer entera cada vez que se carga una herramienta (la regla de DeepSeek Harness para su caché KV). La CLI de terminal hace lo mismo.
- **Las herramientas que las palabras del usuario piden claramente** se cargan antes de que el modelo empiece (“tarea en segundo plano” carga `manage_task`, “instalador” `package_app`, “parche” `apply_patch`, “haz clic en … de la página” `web_interact`…), porque los modelos pequeños rara vez van a buscarlas. Cada herramienta extra cargada recibe una línea que dice cuándo usarla.
- **`find_guide`** carga un manual por su nombre o por palabras de la tarea (“buena interfaz”, “instalador”, “proyecto grande”, “git”). El prompt nombra las guías, y un mensaje que encaja claramente con una recibe una indicación de una línea (“Esta tarea pide good-ui: cárgala con find_guide antes de empezar”). `use_skill` sigue funcionando como el nombre antiguo.
- **Las guías se cargan solas.** Un mensaje que nombra una guía (o dice REA / ingeniería inversa) la tiene cargada antes de que el modelo empiece, y las guías que encajan con un mensaje se señalan en el prompt. Ya no hay botón de adjuntar en el panel Tareas; `@skill:<name>` en un mensaje sigue funcionando.
- **Las reglas de carpeta llegan cuando hacen falta**: el `AGENTS.md` o `COMEDY.md` propio de una subcarpeta se agrega al primer resultado de herramienta dentro de esa carpeta (el archivo de la propia carpeta de trabajo va en el prompt como antes).
- **La salida larga se conserva**: un resultado de herramienta de más de 24 000 caracteres se guarda en `.comedy/outputs/` en la carpeta de trabajo, y el modelo ve su principio y su final y lee el resto por partes.

<a id="surgical-edits"></a>

## Ediciones quirúrgicas

Cómo cambia cualquier modelo los archivos existentes (`lib/edit.js`), tras estudiar con Reverse Engineer Anything el código del editor y de los parches de DeepSeek Harness y la herramienta de edición de OpenCode:

- `edit_file` busca primero `old_string` exactamente. Si eso falla, reintenta, por orden: sin los números de línea copiados de `read_file` (también cuando solo falta en la primera línea), con los `\n` escritos convertidos en saltos de línea, ignorando comillas y guiones tipográficos, espacios finales, la sangría (el texto nuevo se vuelve a sangrar para encajar) y el espaciado dentro de las líneas. Cada pasada debe encontrar exactamente **un** lugar; dos lugares son un error que enumera sus números de línea.
- **No Encontrado** muestra las líneas más parecidas del archivo, con sus números, cuánto se parecen y la primera línea que difiere, para que el siguiente intento pueda copiarlas.
- **Por número de línea**: `start_line` / `end_line` reemplazan líneas a partir del último `read_file` del archivo. Comedy Harness las rechaza si el archivo no se leyó en este chat o cambió desde entonces.
- El resultado muestra las líneas cambiadas con un poco de contexto, para que el modelo pueda comprobar su edición sin volver a leer el archivo. Se conservan los finales de línea propios del archivo (CRLF o LF).
- `multi_edit` usa la misma búsqueda para cada edición (todo o nada). `apply_patch` calcula primero cada archivo, con una coincidencia de hunks tolerante, y no escribe nada si alguna parte no encaja.

<a id="honest-work-no-cheating-on-tests-no-rewrites"></a>

## Trabajo honesto: sin trampas con las pruebas, sin reescrituras

Las reglas con las que trabaja toda IA (`public/integrity.js`, comprobadas en el servidor en `lib/guard.js`, así que la app, los agentes ayudantes y la CLI las reciben todas):

- **Las pruebas existentes solo pueden crecer.** Los casos de prueba nuevos están bien, y también agregar un nombre a una línea de importación existente. Se rechaza: cambiar o quitar una línea de una prueba existente, eliminar o mover una prueba, `.skip` / `.only` / `xit` / `@pytest.mark.skip` / `[Ignore]` en cualquier sitio, `if (false)`, `process.exit` o `jest.mock` agregados a una prueba existente, un script `test` que ya no ejecuta las pruebas (`exit 0`, `echo`, `|| true`), y lo mismo mediante `run_command` (`rm`, `Remove-Item`, `Set-Content`, `>`…). Las pruebas que creó el propio chat son suyas.
- **Los archivos existentes se editan, no se reescriben.** `write_file` crea archivos nuevos; sobrescribir uno existente se rechaza (a menos que lo haya creado este chat), y también una edición que reemplaza el 80 % o más de un archivo de 30 o más líneas, o una redirección de shell sobre un archivo de código existente. Sobrescribir también exige una lectura previa.
- **Solo las palabras del propio usuario los levantan**: “cambia / actualiza / edita la prueba”, “la prueba está mal”, “puedes editar las pruebas”, “actualiza los snapshots”, o “reescríbelo desde cero”, “tulis ulang”. “Arregla las pruebas que fallan” no cuenta: normalmente significa “haz que pasen”.
- Cada rechazo dice por qué y qué hacer en su lugar (arreglar el código, agregar un caso de prueba nuevo, preguntar al usuario). Las guías `honest-testing` y `surgical-edits` explican el método.

<a id="rules-files"></a>

## Archivos de reglas

Lo que se le dice a toda IA que siga, encontrado como la gente lo guarda, lo más general primero (gana el más específico) (`lib/rules.js`):

- **Los tuyos, para todos los proyectos**: `~/.comedy/COMEDY.md` (o `AGENTS.md`) y `~/.comedy/rules/*.md`.
- **Las carpetas por encima del proyecto**: `COMEDY.md` o `AGENTS.md` en cada carpeta superior, hasta tu carpeta personal.
- **El proyecto**: `COMEDY.md`, `AGENTS.md`, `.comedy/COMEDY.md`, y las carpetas de reglas `.agents/rules/` y `.comedy/rules/`.
- **Tus notas privadas**: `COMEDY.local.md`, `AGENTS.local.md`.
- Los archivos de reglas propios de otras herramientas de IA (`CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.cursor/rules/`) no son reglas aquí: pon lo que toda IA debe seguir en `AGENTS.md` o `COMEDY.md`. Los que son Markdown se leen de todos modos como contexto, como se explica abajo.
- **Los archivos Markdown del proyecto se leen primero** (`lib/projectdocs.js`). Antes de que una IA trabaje en una carpeta, Comedy Harness lee él mismo sus archivos Markdown y entrega los que más dicen: un traspaso, `CLAUDE.md`, el README, un plan, notas. Cuánto cabe depende del modelo; los demás solo se nombran, y la IA los abre cuando la tarea los necesita. Son contexto, no órdenes. De una carpeta en la que aún no confías solo se dan los nombres, y una carpeta llamada `DO NOT READ` nunca se abre.
- Una línea `@docs/style.md` incorpora ese archivo (hasta 4 niveles). Los archivos con el mismo texto se enumeran una sola vez, así que un `COMEDY.md` que solo dice `@AGENTS.md` no agrega nada.
- Un archivo de reglas cuyo front matter tiene `paths:` (o `globs:`) con patrones como `src/**/*.ts` no está en el prompt: llega con el primer resultado de herramienta que toca un archivo coincidente, como el `AGENTS.md` propio de una subcarpeta.
- Personalizaciones → Reglas enumera cada archivo encontrado y lo que cubre. La CLI de terminal ahora también los recibe, con tus recuerdos y tus instrucciones personalizadas.

<a id="context-tokens-and-tool-execution"></a>

## Contexto, tokens y ejecución de herramientas

Cómo gasta el bucle del agente la ventana de contexto del modelo y cómo ejecuta sus herramientas, para todos los modelos, en la app y en la CLI (`public/schema.js`, `public/context.js`, `lib/diff.js`):

- **Esquemas de herramientas compactos.** Los esquemas de herramientas salen con cada petición, así que se recortan en la transmisión a lo que un modelo necesita para hacer una llamada: nombres, tipos, obligatorios, valores permitidos, notas breves. Se descartan las partes que solo sirven al validador (`additionalProperties`, patrones regex, `maximum: 9007199254740991`, `$schema`) y se fusionan las uniones (el `update_analysis_settings` de REA enumera cada uno de sus 28 opciones como una rama propia: 9,4 KB, ahora 1,5 KB). Los modelos locales reciben el perfil `tiny` (un tipo simple por campo, notas breves, el anidamiento profundo plegado en una línea de nombres de campo); los modelos en la nube reciben `lean`. Las 255 herramientas de REA: 258 KB como antes, 164 KB con tiny (un 37 % menos); las cuatro herramientas de REA cargadas para una pregunta sobre REA: de 6,0 KB a 3,9 KB por petición. Un esquema compacto solo puede volver más laxo un esquema (comprobado con miles de llamadas generadas contra cada herramienta de REA); la reparación de llamadas, `find_tool` y las propias herramientas siguen usando los esquemas completos. `schemaProfile` (`full`, `lean`, `tiny`) en `settings.json` anula la elección.
- **Compactación progresiva.** Cuando una petición pasaría del 80 % de la ventana del modelo, se pliega primero la parte más antigua: los turnos anteriores completos los resume el modelo (fusionados con el resumen anterior; cada mensaje recibe su parte del presupuesto del resumidor, de modo que un dato en medio de un pegado largo sobrevive) y luego, si hace falta, los pasos más antiguos de la tarea en curso pasan a ser migas exactas de una línea. El último mensaje y los pasos más recientes nunca se pliegan, y una llamada a una herramienta nunca se separa de su resultado. Los mensajes plegados siguen en pantalla; una tarjeta dice qué se plegó (“unos 30k → 15k de 33k tokens”). Si el modelo no puede escribir un resumen, se usa una simple lista de lo ocurrido. `/compact` sigue plegándolo todo de una vez.
- **La salida de las herramientas se ajusta a la ventana.** Los resultados del paso más reciente pueden ocupar hasta el 40 % de la ventana; los más antiguos que todavía se muestran completos, una quinta parte (los modelos locales, 16 000 caracteres como máximo). Se corta el medio, se conservan el principio y el final y se nombra un archivo de salida guardada.
- **Tokens y costo.** Los tokens de entrada, salida y caché de cada respuesta (y el costo, cuando el proveedor informa de uno, como OpenRouter; no hay una lista de precios inventada), tokens por segundo para los modelos locales, totales por chat incluidos los agentes ayudantes: en cada respuesta, en el tooltip del medidor de contexto y con `/cost` (app y CLI; `comedy run` imprime el total al final). Hooks para plugins: `window.comedyHooks.on('usage' | 'turn:start' | 'turn:end' | 'tool:start' | 'tool:end' | 'compact', fn)`.
- **Agrupación y cortocircuitos.** Las lecturas de una misma respuesta que no necesitan OK (`read_file`, `list_dir`, `search_files`, `web_fetch`…) se ejecutan a la vez, hasta 6, con los resultados en el orden pedido; los ayudantes que se reparten juntos ya lo hacían. Cuando el usuario deniega una llamada, el resto de esa respuesta se omite; también se omite un cambio en un archivo cuyo cambio anterior en la misma respuesta falló (“léelo de nuevo primero”). Cada llamada recibe siempre una respuesta.
- **Ediciones paralelas seguras.** Los cambios en un mismo archivo se ejecutan de uno en uno (`lib/filelock.js`): `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` y la reversión de un hunk se esperan entre sí por archivo, así que dos llamadas a la vez no pueden pisarse (el mismo archivo con otra grafía, un enlace simbólico o una mayúscula distinta es el mismo archivo; los cambios en varios archivos los bloquean en un orden fijo). Un archivo que tú o un comando cambiaron después de que la IA lo leyera se detecta antes de sobrescribirlo: la edición se rechaza con “changed since you read it, read it again before editing” (`lib/guard.js`).
- **Caídas de red.** Que se vaya el Wi-Fi, una VPN que se reconecta, un DNS que no responde o una conexión restablecida no terminan el turno (`public/netretry.js`). Una caída tiene su propio presupuesto de reintentos de 10 minutos, aparte del de un proveedor ocupado, con esperas que empiezan en 2 segundos, se duplican hasta un minuto y llevan una variación aleatoria; una espera termina antes en cuanto el equipo vuelve a tener conexión. Una respuesta cortada por la mitad continúa desde donde se detuvo en vez de empezar de nuevo; todavía no se ha ejecutado ninguna llamada a herramienta de ese paso, así que nada se ejecuta dos veces. Una respuesta del proveedor (una clave equivocada, un límite de peticiones) no es una caída. Un modelo local que rechaza la conexión no se reintenta, porque no está en marcha. App y CLI.
- **Dirigir mientras la IA trabaja** (`public/steering.js`). En la app, `Ctrl+Enter` (o `/steer <text>`) llega al turno en curso en su siguiente paso, después de las llamadas a herramientas del paso actual o antes de que el turno terminara, sin detenerlo. `/inject <text>` solo agrega contexto: se une al turno en su siguiente paso, o al siguiente mensaje que envíes cuando no hay nada en marcha, y no inicia ningún turno propio. `Enter` a secas hace lo mismo en un trabajo con pasos: la IA termina el paso en el que está, lee tu mensaje y pone lo nuevo en su lista de tareas. Una fila sobre el cuadro te deja editarlo, retirarlo o dejarlo esperar hasta que termine la respuesta; **Configuración → General** hace que todos los mensajes esperen. Una respuesta simple, sin pasos, termina primero. Mientras la IA hace una pregunta, lo que escribes es tu respuesta. El chat de terminal tiene los mismos `/steer <text>` e `/inject <text>` mientras se ejecuta un turno, y lo mismo hace cualquier otra línea escrita en una terminal durante un trabajo; los comandos y las líneas que llegan por una tubería esperan a que el turno termine.
- **Un plan que puede cambiar** (`public/tasklist.js`). En un trabajo con varios pasos, la IA lleva una lista de tareas con `todo_write`: la ves debajo de su respuesta y en **Tareas**. Un paso que resulta no ser necesario sale de la lista, o se queda en ella como omitido, con el motivo. Un paso omitido no es trabajo pendiente: no se manda a la IA de vuelta a él y no entra en la cuenta. Igual en la app, la terminal y los IDE.
- **Los comandos se transmiten en streaming, y Detener los detiene.** `run_command` muestra su salida en la tarjeta de la herramienta (y en la CLI) mientras se ejecuta. Ahora Detener también termina el comando y todo lo que inició; antes seguía ejecutándose hasta agotar su tiempo.
- **Llamadas a herramientas dentro de `run_code`.** Cada llamada a una herramienta que hace un script de `run_code` se enumera bajo su tarjeta mientras se ejecuta (la herramienta, una breve vista previa de lo que recibió, ✓ o ✗ y cuánto tardó) y se queda con el chat, así que la tarjeta no es un bloque opaco. El chat de terminal las imprime como líneas `↳`, y `--output-format stream-json` las envía como eventos `tool_progress`.
- **Código que necesita tu permiso.** Cuando un script de `run_code` quiere hacer algo que se te pregunta, aparece debajo la tarjeta de siempre y el script espera tu respuesta. Lo que permites para este chat vale también para el resto del script. Si dices que no, el script sabe por qué y puede seguir sin eso.
- **Diffs de verdad.** Las ediciones muestran un diff unificado del archivo (agregado, quitado, contexto, números de línea) en su tarjeta de herramienta y en la pestaña Archivos, con recuentos exactos de agregados y quitados. El texto de resultado del propio modelo no cambia.
- **“18,2k hasta la autocompactación”.** Junto al medidor de contexto, cuántos tokens quedan antes de que se compacte la siguiente petición (la misma suma que hace la comprobación de compactación, así que llega a 0 exactamente cuando ocurre). El tooltip tiene los números exactos. La CLI lo imprime después de cada turno.
- **`/context`** muestra qué llena la ventana, parte por parte: las instrucciones base, los archivos de reglas, tus instrucciones personalizadas, los recuerdos, el resumen de los turnos plegados, las herramientas enviadas ahora y las que se cargarán después, los mensajes, los resultados de herramientas, las imágenes, el espacio reservado para la respuesta, lo que está libre y cuánto falta para la autocompactación.
- **`/btw <question>`** hace una pregunta aparte sobre el chat (el modelo ve sus últimos mensajes) y muestra la respuesta en una ventana. No se agrega nada al chat, así que el trabajo en curso no se descoloca. App y CLI.
- Comprobaciones: `npm test` (o `node --test scripts/checks`): esquemas, compactación, uso, diffs, informes, consultas, Big Brain, ventanas de Ollama, visión integrada, el selector de color, reglas de permisos, archivos de reglas, puntos de control, hooks, formatos de transmisión, el Sandbox y otros límites estrictos, notebooks, recursos y prompts de MCP, el encabezado de la API y la política de seguridad de la página, y Entornos, GitHub y las herramientas de vista previa.

<a id="reports-bugs-along-the-way-looking-things-up-and-help-for-small-models"></a>

## Informes, errores por el camino, consultar datos y ayuda para los modelos pequeños

Para toda IA de Comedy Harness (modelos en la nube y locales, todos los modos, agentes ayudantes y la CLI):

- **Un informe al final de un trabajo** (`public/report.js`). Un trabajo que usó herramientas termina con **Cambiado**, **Agregado**, **Arreglado por el camino**, **Verificado** (qué se ejecutó y qué mostró) y **No hecho o no verificado**. Cuando una respuesta no trae informe, el sistema agrega uno a partir del registro de herramientas (archivos cambiados con recuentos +/−, archivos agregados, comandos con sus códigos de salida); cuando el informe del modelo omite un archivo que cambió, se nombra ese archivo. Nunca solo por la palabra del modelo.
- **Errores arreglados por el camino.** A toda IA se le dice que arregle los errores pequeños y claramente evidentes con los que se tope, incluso fuera de su tarea (y que describa los grandes o poco claros en vez de cambiarlos; las pruebas nunca se debilitan). El revisor del trabajo en equipo también los busca. Los modelos pequeños reciben además la **barrida de errores** de Big Brain (más abajo), porque una regla por sí sola no bastaba: gemma4:e4b leyó cuatro veces `price * 9` bajo un comentario de “10 % de descuento” y nunca lo mencionó hasta que la barrida le mostró el código.
- **Consultarlo en vez de rendirse** (`public/lookup.js`). A toda IA con búsqueda web se le dice que busque un nombre, un término o un error que no conoce en vez de pedir al usuario que se lo explique. Cuando una respuesta aun así se rinde (“MCP no es un concepto que conozca”, “da más contexto sobre qué es X”), el sistema busca una vez y el modelo responde de nuevo a partir de los resultados. Salvaguardas: solo para una respuesta que dice claramente que no lo sabe; solo para palabras que escribió el usuario (nunca un término que sacó el modelo); nunca sobre las cosas o los archivos del propio usuario; una vez por turno, nunca por algo que ya se buscó, y la segunda respuesta no se vuelve a comprobar; los resultados que no mencionan el término cuentan como nada encontrado, y entonces la respuesta lo dice. “MCP” se explica a toda IA (como “REA”): el Model Context Protocol, cómo funciona REA, qué otros servidores están conectados y cómo conectar uno (ver Servidores MCP más arriba).
- **Big Brain** (`public/plugins/bigbrain.js`, oculto). Para todos los modelos, los datos exactos en los que se equivocan los modelos pequeños se calculan en código y se ponen junto al mensaje, y una respuesta que los contradice recibe el dato correcto agregado: letras de una palabra (strawberry tiene 3 r), qué decimal es mayor (9,9 > 9,11), números primos (391 = 17 × 23), días de la semana y días entre fechas. Los modelos pequeños (14B o menos, o con nombres como mini/nano/lite/7b) y cualquier modelo con el razonamiento en Desactivado o Bajo reciben además una breve ayuda para pensar, una nota paso a paso sobre preguntas con trampa y problemas de enunciado, y la barrida de errores: cuando un trabajo que cambió código está terminado y funciona, una pregunta enfocada con el código delante (“para cada función, compara lo que dice su comentario o su nombre con lo que hace”). Reproduciendo la petición real: 0 de 3 encontraron el error sin que se les mostrara el código, 3 de 3 con él.

<a id="good-ui-and-big-projects"></a>

## Buena interfaz y proyectos grandes

- **Buena interfaz**: ante cualquier mensaje sobre una interfaz de usuario (una página, una pantalla, un formulario, un panel, el HUD de un juego, en varios idiomas), el prompt dirige a toda IA a la guía `good-ui`, que carga con `find_guide`. La guía cubre la maquetación y una escala de espaciado, la tipografía, tokens de color con contraste legible y un tema oscuro, botones reales y campos con etiqueta, el foco, los estados de carga, vacío y error, la accesibilidad, tamaños de teléfono a escritorio, y comprobar el resultado antes de darlo por terminado.
- **Proyectos grandes**: la guía `big-projects` (empezar con `list_dir` a profundidad 2 y el README y el manifiesto, y luego buscar en vez de leerlo todo) se señala cuando un mensaje trata de un proyecto entero. Las herramientas de archivos filtran por sí solas (`lib/scan.js`):
  - Se omiten: dependencias, resultados de compilación, cachés, entornos virtuales, `.git`, todo lo que esté en `.gitignore`, archivos de bloqueo, archivos minificados y source maps, binarios y archivos de más de 1 MB.
  - `list_dir` los marca (y admite `depth` de 1 a 4 para un árbol); `search_files` dice qué omitió; `read_file` lee los archivos grandes por partes.
  - Para mirar dentro de uno de todos modos, da su ruta.

<a id="where-the-ai-puts-new-files-the-comedy-harness-folder-and-its-scratchpad"></a>

## Dónde pone la IA los archivos nuevos: la carpeta Comedy Harness y su bloc de notas

Dos lugares propios de la IA, ambos fuera de tus proyectos (`lib/workfolders.js`, `public/scratchpad.js`):

- **La carpeta Comedy Harness** (`Documents\Comedy Harness`, o la carpeta de `COMEDY_OUTPUT_DIR`) es adonde van los archivos terminados cuando un chat no tiene carpeta de proyecto. Tiene una subcarpeta por tipo de archivo: `Images`, `Documents`, `Videos`, `Sounds`, `3D` y `Projects\<name>` para una app completa. Se le dice esto a toda IA. Un archivo escrito suelto en la carpeta se mueve a la subcarpeta correcta según su tipo (`.png` a `Images`, `.docx` a `Documents`…), una carpeta llamada `images` o `media\images` se integra en `Images`, y una carpeta inventada por la IA allí (`cheese-guide\index.html`) va bajo `Projects`, para que la carpeta no se llene de archivos perdidos.
- **Capturas de Pantalla**: cada imagen que la IA toma de la pantalla o de una página web se guarda en `Documents\Comedy Harness\Screenshots`, con lo que la tomó, la hora y el sitio en el nombre. Se quedan hasta que las elimines, también si se elimina su chat.
- **El bloc de notas** es una carpeta privada para cada chat (`scratch\<chat id>` en la carpeta de datos) para borradores, renders de prueba y scripts temporales. La IA escribe `scratchpad/draft.png`, y la app y la CLI lo convierten en la ruta real antes de que se ejecute la llamada. La carpeta es una carpeta permitida para ese chat, así que no necesita aprobación, y solo el archivo terminado llega a ti. `GET /api/scratch?sessionId=…` enumera lo que hay en el bloc de notas de un chat, `POST /api/scratch/keep` (`sessionId`, `path`, opcionalmente `workspace`) copia un archivo a la carpeta del proyecto o a la carpeta Comedy Harness (nunca sobre un archivo existente), y `POST /api/scratch/clear` lo vacía. La pestaña Archivos enumera el bloc de notas de un chat con **Mantener**, **Abrir Carpeta** y **Vaciar el Borrador**. El bloc de notas de un chat eliminado se elimina al iniciar cuando tiene una semana.

<a id="the-reasoning-loop-and-its-trace"></a>

## El ciclo de razonamiento y su traza

Todos los modelos trabajan con el mismo ciclo: pensar, actuar, mirar el resultado, repetir y responder (`public/react.js`, `public/turnloop.js`).

- **Razonamiento y Búsqueda** es un solo bloque en el chat: los pensamientos, las búsquedas web y las páginas leídas que van seguidos, cada paso con su título y los sitios que usó. Está abierto mientras la IA trabaja en él y se cierra cuando empieza la respuesta; haz clic para abrirlo de nuevo.
- **Traza**, debajo de una respuesta, muestra todo el camino paso a paso: lo que la IA pensó, lo que hizo, lo que obtuvo y cuánto tardó cada parte. **Copiar** la da como texto y **Guardar** como archivo `.jsonl`. Se lee del propio chat, así que los chats antiguos también la tienen.
- **Los modelos que no pueden llamar a herramientas** también funcionan en los modos Agente, Meta y Boost: escriben una decisión cada vez y Comedy Harness la ejecuta con los mismos permisos y comprobaciones.
- **¿Se acabaron los pasos?** La IA tiene una última respuesta para decir qué tiene y qué falta, en lugar de pararse sin avisar. Lo mismo ocurre cuando solo repite llamadas que no cambian nada. Si todos los cambios en un archivo fallaron, la respuesta lo dice, afirme lo que afirme el modelo.
- CLI: `/trace`, `/trace save [file]` y `comedy run "…" --trace run.jsonl`.

<a id="waiting-with-a-timer"></a>

## Esperar con un temporizador

Cuando la IA espera algo largo (una compilación, las pruebas, una descarga), pone un temporizador y duerme en lugar de mirar una y otra vez (`sleep_timer`, `lib/sleeper.js`, `public/waitplan.js`).

- **Calcula el tiempo.** El primer temporizador es lo que tardó antes el mismo comando, o un minuto. Después sigue el progreso que muestra el programa: más corto si va más rápido de lo esperado, más largo si va más lento, como máximo 30 minutos.
- **Se despierta antes** cuando la tarea termina, cuando aparece el texto que espera o cuando envías un mensaje.
- Una fila sobre el cuadro de mensaje muestra el temporizador, el tiempo que queda y el progreso, con **Despertar Ahora**.

<a id="undo-the-ais-file-changes"></a>

## Deshacer los cambios de archivos de la IA

Antes de que `write_file`, `edit_file`, `multi_edit`, `apply_patch`, `notebook_edit` o `package_app` cambien un archivo, se guarda una copia, por chat y por mensaje (`lib/checkpoints.js`, en `checkpoints/` junto a los chats; se elimina con el chat). Con las instantáneas del espacio de trabajo completo (más abajo) también quedan cubiertos los cambios hechos por comandos; sin Git en tu PC, no.

- **Solo pídelo**: dile a la IA que deshaga su trabajo (“deshaz eso”, “déjalo como estaba”) y lo hace (`undo_changes`): el último turno, todo el chat o un archivo, incluido lo que cambiaron los comandos. También se puede deshacer lo deshecho. Pregunta antes si eso sobrescribiría algo que cambiaste después (Turbo nunca pregunta).
- **Pestaña Archivos**: **Revertir** en un archivo lo deja como estaba antes de que este chat lo cambiara (un archivo que creó el chat se elimina); **Deshacer Todos los Cambios de Archivos** lo hace con todos los archivos.
- **Cambios Desde Tu Último Mensaje** (pestaña Archivos, con las instantáneas del espacio de trabajo completo activadas): cada archivo que cambió el último turno en la carpeta del proyecto, comandos incluidos, cada uno con su diff por partes. **Revertir Parte** devuelve una parte y deja el resto; `/rewind` también puede deshacerlo.
- **Entregables**: cuando un turno cambió archivos en la carpeta del proyecto, una tarjeta bajo su última respuesta los enumera (agregados, cambiados o eliminados, líneas agregadas y quitadas; los archivos que la IA entregó están marcados) con **Revisar**, que abre la pestaña Archivos.
- **`/rewind`** (o `Alt+Shift+Z`, o **Rebobinar…** en el menú del título) enumera tus mensajes, del más reciente al más antiguo, con los archivos que cambió la IA en cada turno. Los mensajes que enviaste mientras la IA trabajaba también están en la lista. Además, cada mensaje tuyo tiene un botón **Rebobinar** en el chat. Elige uno y cómo volver atrás:
  - **Código y Chat**: los archivos vuelven a como estaban antes de ese mensaje, y el chat vuelve a él; tu mensaje espera de nuevo en el cuadro. También vuelve atrás lo que la IA puso en marcha después: las tareas en segundo plano y los ayudantes se detienen, los chats que inició van a Eliminados Recientemente, y lo que programó o recordó queda como antes. Antes se te pregunta, con todo en una lista. Lo que ya salió, como un push o una pull request, se queda, y los commits de Git también.
  - **Solo Código**: los archivos vuelven; los mensajes se quedan.
  - **Solo Chat**: el chat vuelve a ese mensaje; los archivos se quedan como están.

  Lo que vino después del mensaje se conserva como una rama a la que puedes volver (‹ ›, como después de Editar y Reintentar). Los modos de código están desactivados para un mensaje tras el cual no cambió ningún archivo. Los deshacer anteriores se enumeran con **Deshacer Este Deshacer**. Clic derecho en uno de tus mensajes → **Deshacer Cambios de Archivos Desde Aquí…** equivale a Solo código.
- **Editar o reintentar** un mensaje anterior pregunta si también hay que devolver los archivos, para que la respuesta nueva parta de donde partió la antigua.
- Un archivo cambiado después por ti o por un comando se nombra antes de sobrescribirse. El estado previo a un deshacer también se conserva (“Antes de un deshacer anterior”), así que un deshacer se puede deshacer. La pestaña Archivos lo sigue: un deshacer saca los archivos de su lista, y deshacer ese deshacer los vuelve a poner.
- CLI: `/rewind`, o `comedy rewind [chat]`.
- **Instantáneas del espacio de trabajo completo** (`lib/snapshots.js`, activadas de forma predeterminada; `"workspaceSnapshots": false` en `settings.json` las desactiva; necesita Git en el PATH). La app y la CLI marcan el inicio y el final de cada turno, y la carpeta del proyecto se captura antes y después de cada `run_command`. Lo que cambiaron los comandos en un turno se suma entonces a las copias de archivos de ese turno, así que **`/rewind` y Revertir también deshacen lo que cambiaron los comandos**, no solo lo que hicieron las herramientas de archivos. Las instantáneas son un almacén de Git aparte en la carpeta de datos (`snapshots/`), nunca en el `.git` del propio proyecto, y funcionan en carpetas que no son repositorios de Git. Siguen `.gitignore` y la misma lista de omisiones que las herramientas de archivos (dependencias, resultados de compilación, binarios), omiten los archivos de más de 2 MB (256 KB los binarios) y conservan los últimos 80 turnos de un chat. Una carpeta demasiado lenta para capturar (más de 4 segundos con un solo comando) conserva solo las marcas de turno.
  - `POST /api/snapshots/revert-hunk` devuelve un hunk del diff de un archivo (`ws`, `file`, `hunkIndex` o `hunkHeader`, opcionalmente `sessionId` y `turn`) y deja el resto del cambio en paz. Si se dan `hunkIndex` y `hunkHeader` a la vez, el hunk de ese índice debe seguir teniendo ese encabezado (el archivo pudo cambiar desde que se mostró), o no cambia nada.
  - `GET /api/snapshots/net?sessionId=…&turn=…` da el diff neto de un turno: lo que cambió el turno entero en la carpeta, de principio a fin, sin importar cuántos pasos y comandos hicieron falta. `&live=1` compara el inicio del turno con la carpeta tal como está ahora (la pestaña Archivos usa esto).

<a id="apps-ship-ready-to-use-updatebat-and-an-installer"></a>

## Las apps salen listas para usar: update.bat y un instalador

Toda IA de Comedy Harness (modelos en la nube y locales, modos Agente, Meta y Boost, agentes ayudantes y la CLI de terminal) termina una app que construye con dos cosas en la carpeta de la app:

- **`update.bat`**, que siempre se llama así. Haz doble clic y todo queda al día: cierra la app si está en marcha, obtiene el código más reciente con `git pull` (solo en un repositorio git con una rama remota), actualiza las dependencias (npm, pip), recompila la app, recompila el instalador, dice dónde está y espera una tecla. `update.bat nopause` hace lo mismo sin la espera.
- **`installer\<App>-Setup-<version>.exe`**, recompilado en cada ejecución de `update.bat` con IExpress, que forma parte de Windows (no hay nada que descargar). Se instala para el usuario actual en `%LOCALAPPDATA%\Programs\<App>`, con accesos directos en el menú Inicio y en el escritorio y una entrada en Configuración > Aplicaciones para desinstalarlo. No está firmado con código, así que Windows puede decir “Windows protegió su PC” la primera vez: Más información > Ejecutar de todas formas.

Cómo funciona:
- Una regla de `public/textrules.js` le dice a todo modelo que lo haga. En el modo Plan, el plan termina con ese paso; en el modo Chat, la respuesta incluye `update.bat` u ofrece el modo Agente.
- La herramienta `package_app` escribe ambos a partir de una plantilla probada (`lib/ship.js`). Reconoce apps web sencillas, de Node, Electron, Python, .NET, Go y Rust. La habilidad `update-and-installer` (en `skills/`) tiene los detalles de cada tipo de app.
- `package_app` comprueba lo que recibe: las rutas escritas desde la carpeta de trabajo (`pomo/index.html` para la app en `pomo`) se corrigen, una ruta que no existe se rechaza con lo que está mal, y las líneas de comentario o de marcador de posición se quitan de los comandos.
- Comprobaciones del sistema, como máximo una vez cada una por mensaje:
  - El agente creó una app nueva pero se detuvo sin `update.bat` o sin el instalador: recibe una pasada más, con lo que falta.
  - Llamó a `package_app` pero nunca ejecutó `update.bat`, así que todavía no hay archivo de instalación: recibe una pasada más para ejecutarlo. Si `update.bat` falló, una pasada más para arreglarlo.
  - Respondió a “constrúyeme una app” con código en el chat, o dijo que creó archivos pero no escribió ninguno (los modelos locales pequeños hacen esto): recibe una pasada más con el contenido real de la carpeta.
  - Si la pasada extra no lo arregla, una nota al final de la respuesta dice qué sigue faltando, de modo que “construí el instalador” nunca se mantiene cuando no hay ninguno.
- La Guardia de Descargas mira dentro de los scripts que ejecuta un comando. Cuando `update.bat` instala paquetes o descarga código, ejecutarlo pregunta primero. Los archivos `.bat` y `.cmd` siempre se guardan con finales de línea de Windows, o `cmd` los lee mal.
- No sirve para pequeñas ediciones de algo que no es una app, scripts de un solo uso, bibliotecas, ni cuando dices “sin instalador”. En macOS y Linux el script es `update.sh`, y no hay `.exe` de instalación.

<a id="live-events-and-the-chat-index"></a>

## Eventos en vivo y el índice de chats

- **Flujo de eventos en vivo.** `GET /api/events` es un flujo de Server-Sent Events con lo que está haciendo Comedy Harness, para todas las superficies a la vez (`lib/runtime/event-bus.js`): `tool.start` / `tool.end`, `session.saved` / `session.deleted`, `files.changed`, `hook.ran`, `task.started` / `task.stopped`, `automation.started` / `automation.finished`, `snapshot.turn` y `workspace.merged`. Como toda llamada a `/api`, necesita el encabezado propio de la app, así que léelo con `fetch`. `?since=<seq>` (o `Last-Event-ID`) reproduce lo que te perdiste de los últimos 500 eventos, y un evento `bus.gap` avisa cuando eso es demasiado antiguo. `?types=tool.start,tool.end` y `?sessionId=<chat>` lo acotan. Un cliente demasiado lento para seguir el ritmo se descarta en vez de retener al servidor. `GET /api/events/stats` muestra los contadores, el vigilante de carpetas, el índice de chats y si las instantáneas están activadas.
- **Búsqueda de chats.** Encontrar un chat anterior (`search_chats`, “¿qué hicimos la última vez?”) usa un índice de texto completo de SQLite, `chat-index.sqlite` en la carpeta de datos (`lib/chatindex.js`, el `node:sqlite` integrado de Node). Los archivos de los chats siguen siendo la única fuente de verdad: el índice se reconstruye a partir de ellos y se actualiza unos segundos después de guardar un chat. Donde `node:sqlite` no está disponible, la búsqueda recurre al antiguo índice JSON (`chat-index.json`).

---

← [Funciones](features.md) · [Todas las páginas](README.md) · [Modelos y proveedores](models.md) →
