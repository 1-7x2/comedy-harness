<p align="center">
  <a href="../zh-CN/commands.md">中文（简体）</a> |
  <a href="../en/commands.md">English</a> |
  <a href="../fr/commands.md">Français</a> |
  <a href="../de/commands.md">Deutsch</a> |
  <a href="../id/commands.md">Bahasa Indonesia</a> |
  <a href="../ja/commands.md">日本語</a> |
  <a href="../ko/commands.md">한국어</a> |
  <a href="../pt/commands.md">Português</a> |
  <a href="../ru/commands.md">Русский</a> |
  <a href="../es/commands.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Comandos de barra

Todos los comandos `/` de Comedy Harness, desde una sola lista compartida: sus otros nombres, qué puede ir después y dónde funciona cada uno (en la app, en la CLI de terminal o en un IDE por ACP). Escribe `/` en el cuadro de mensaje o pulsa Tab en el chat de terminal para buscar y elegir uno, o ejecuta `/help` dentro de un chat. Consulta [CLI de terminal y comandos](cli.md) para `!command`, las opciones del shell y las herramientas de chat.

**En esta página:** [Chats](#chats) · [Modes and models](#modes) · [Código](#code) · [Git and GitHub](#git) · [Files, pictures and documents](#files) · [Notes and memory](#notes) · [Works by itself](#auto) · [App and terminal](#app) · [Numbers and fun](#fun) · [Prompts guardados](#saved-prompts)

<a id="chats"></a>

## Chats

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Iniciar una conversación nueva |  | ✓ | ✓ | ✓ |
| `/compact` | Resumir los mensajes antiguos para liberar contexto. Añade qué conservar: /compact &lt;enfoque&gt; | what to keep | ✓ | ✓ | ✓ |
| `/handoff` | Empezar un chat nuevo a partir de un resumen breve de este: /handoff &lt;próximo objetivo&gt; | the next goal | ✓ | ✓ | ✓ |
| `/tree` | Las ramas de este chat: cambia a una, o lleva un resumen contigo |  | ✓ | ✓ |  |
| `/rewind` | Deshacer los cambios de archivos de la IA hasta un mensaje |  | ✓ | ✓ | ✓ |
| `/retry` | Answer the last message again. The old answer stays as a branch |  | ✓ | ✓ | ✓ |
| `/edit` | Change your last message and send it again | the new text | ✓ | ✓ |  |
| `/btw` | Una pregunta aparte sobre este chat (no se añade) | your question (obligatorio) | ✓ | ✓ | ✓ |
| `/steer` | Mientras la IA trabaja: lo lee en su siguiente paso, sin detenerla (Ctrl+Enter) | what to change (obligatorio) | ✓ | ✓ |  |
| `/inject` | Contexto para el siguiente paso de la IA, o para tu siguiente mensaje, sin un turno propio | the context (obligatorio) | ✓ | ✓ |  |
| `/recap` | Un resumen breve de este chat: qué se hizo y qué falta |  | ✓ | ✓ | ✓ |
| `/context` | Qué llena la ventana de contexto, parte por parte |  | ✓ | ✓ | ✓ |
| `/cost` | Tokens usados en este chat (y el costo, cuando el proveedor lo informa) |  | ✓ | ✓ | ✓ |
| `/status` | Modelo, modo, carpeta, rama, seguimiento de PR y bucles |  | ✓ | ✓ | ✓ |
| `/insights` | Un informe de tus chats: actividad, herramientas, modelos, proyectos | days, like 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Cambiar nombre de este chat: /rename Nuevo nombre | the new name | ✓ | ✓ | ✓ |
| `/tag` | Tag this chat: /tag work (/tag -work takes it away) | a tag | ✓ | ✓ |  |
| `/archive` | Hide this chat from the lists without deleting it |  | ✓ | ✓ |  |
| `/unarchive` | Bring an archived chat back into the lists |  | ✓ | ✓ |  |
| `/fork` | Bifurcar este chat en uno nuevo |  | ✓ | ✓ |  |
| `/copy` | Copiar la última respuesta |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Save this chat as a file: /export json (can be imported again), /export md or /export html | json, md or html | ✓ | ✓ | ✓ |
| `/md` | Descargar este chat como Markdown |  | ✓ | ✓ |  |
| `/trace` | How the last answer was worked out, step by step |  | ✓ | ✓ |  |
| `/sessions` | List the chats in this folder |  |  | ✓ |  |
| `/resume` | Go on with another chat: /resume &lt;id&gt; | the chat’s id (obligatorio) |  | ✓ |  |
| `/help` | Mostrar comandos |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modes and models

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Cambiar de modo, también los tuyos: /mode &lt;nombre&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Cambiar al modo Plan | what to plan | ✓ | ✓ | ✓ |
| `/agent` | Cambiar al modo Agente | what to do | ✓ | ✓ | ✓ |
| `/chat` | Cambiar al modo Chat (sin herramientas de archivos/comandos) | your message | ✓ | ✓ | ✓ |
| `/goal` | Modo Meta autónomo de varios pasos (prompt opcional) | the goal | ✓ | ✓ | ✓ |
| `/boost` | Modo Boost de razonamiento profundo y riguroso (prompt opcional) | what to do | ✓ | ✓ | ✓ |
| `/grill-me` | Entrevista interactiva de arquitectura/diseño para resolver decisiones | the subject | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Razonamiento: /think off\|on\|low\|medium\|high | off, on, low, medium or high | ✓ | ✓ | ✓ |
| `/fast` | Modo rápido: el modelo rápido de Ajustes, o sin razonamiento (otra vez: volver) |  | ✓ | ✓ | ✓ |
| `/model` | Choose the model for this chat: /model &lt;name&gt; | a model’s name | ✓ | ✓ | ✓ |
| `/models` | Administrar modelos locales de Ollama |  | ✓ |  |  |
| `/perm` | What the AI may do without asking: /perm ask, reads, workspace, sandbox, auto, dontask or turbo | ask, reads, workspace, sandbox, auto, dontask or turbo | ✓ | ✓ | ✓ |
| `/style` | How answers are written: /style concise, explanatory, learning or default | concise, explanatory, learning or default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Código

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Revisar los cambios en busca de bugs | what to look at | ✓ | ✓ | ✓ |
| `/security-review` | Auditar los cambios en busca de problemas de seguridad | what to look at | ✓ | ✓ | ✓ |
| `/simplify` | Revisar la claridad del código modificado recientemente | what to look at | ✓ | ✓ | ✓ |
| `/verify` | Verificar el proyecto de extremo a extremo | what to check | ✓ | ✓ | ✓ |
| `/e2e` | Pruebas de extremo a extremo: /e2e las ejecuta, /e2e qué probar escribe una | what to test | ✓ | ✓ | ✓ |
| `/init` | Crear o actualizar el archivo de instrucciones del proyecto |  | ✓ | ✓ | ✓ |
| `/deep-research` | Investigar un tema a fondo: /deep-research tema | the question | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: inspeccionar una app, archivo o página (sin texto: la pestaña REA) | an app, file or page | ✓ | ✓ |  |
| `/ide` | Abrir el proyecto actual en el IDE / Explorador |  | ✓ |  |  |
| `/doctor` | Comprobación de configuración: herramientas, Git, GitHub y entornos |  | ✓ | ✓ |  |
| `/env`, `/environments` | Entornos: carpetas, worktrees y máquinas remotas |  | ✓ | ✓ |  |
| `/skill-doctor` | Revisar cada skill: qué falla o conviene saber |  | ✓ | ✓ |  |

<a id="git"></a>

## Git and GitHub

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Mostrar los archivos modificados (pestaña Archivos) |  | ✓ | ✓ | ✓ |
| `/branch` | Ramas de Git: /branch las abre, /branch nombre cambia de rama | a branch | ✓ | ✓ |  |
| `/pr` | Pull requests de GitHub: /pr, /pr 12, /pr issues\|actions\|repos | a number, or issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Seguir el PR de esta rama y arreglar comprobaciones fallidas automáticamente: /autofix-pr [número] | the pull request’s number | ✓ | ✓ | ✓ |

<a id="files"></a>

## Files, pictures and documents

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Cambiar la carpeta de trabajo | a folder | ✓ | ✓ |  |
| `/add-dir` | Dejar que este chat trabaje también en otra carpeta: /add-dir [ruta] | a folder | ✓ | ✓ |  |
| `/attach` | Attach a file to your next message: /attach &lt;file&gt; (/attach clear takes them away) | a file |  | ✓ |  |
| `/browser` | Abrir el panel del Navegador interactivo o ir a una URL | an address, or words to search for | ✓ |  |  |
| `/fetch` | Read a web page: /fetch &lt;address&gt; | an address (obligatorio) |  | ✓ |  |
| `/click` | Open a link of the page you read last: /click &lt;number or text&gt; | a number or text (obligatorio) |  | ✓ |  |
| `/terminal` | Abrir un terminal en la carpeta de trabajo (pestaña Terms) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Leer el texto de las imágenes adjuntas |  | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Paleta de colores de las imágenes adjuntas |  | ✓ | ✓ | ✓ |
| `/ratio` | Formato de imagen y vídeo para este chat: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… or default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Crear un PowerPoint: /ppt tema | the topic | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Crear un documento de Word: /doc tema | the topic | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Crear una hoja de Excel: /sheet qué registra | what it tracks | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notes and memory

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Nota de Obsidian: /note tema, /note add "texto" to Nota, /note link A and B, /note search palabra | the topic | ✓ | ✓ | ✓ |
| `/vault` | Elegir tu bóveda de Obsidian (Configuración → Obsidian) |  | ✓ | ✓ |  |
| `/learn` | Guardar lecciones reutilizables o un SKILL.md de esta sesión | what to look at | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Works by itself

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Pasar una tarea a un agente en segundo plano: trabaja solo (mira la pestaña Agentes) | the task (obligatorio) | ✓ | ✓ |  |
| `/loop` | Repetir un prompt: /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m and what to do | ✓ |  |  |
| `/schedule` | Programar una automatización recurrente |  | ✓ | ✓ |  |
| `/workflow` | Ejecutar un flujo guardado: /workflow nombre (sin nombre: lista) | a workflow’s name | ✓ | ✓ | ✓ |

<a id="app"></a>

## App and terminal

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Agregar o administrar espacios de trabajo de proyecto |  | ✓ | ✓ |  |
| `/skills` | Every skill and command you can use |  | ✓ | ✓ |  |
| `/customizations` | Abrir Personalizaciones (Habilidades, Reglas, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Recargar habilidades y personalizaciones |  | ✓ | ✓ | ✓ |
| `/focus` | Activar o desactivar el modo concentración (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Abrir la CLI de terminal en una ventana nueva (mismos chats) |  | ✓ |  |  |
| `/offline` | What won’t work without internet |  | ✓ | ✓ |  |
| `/update` | Update plugins and restart MCP servers |  | ✓ | ✓ |  |
| `/login` | Sign in to a provider with your own OAuth app: /login &lt;provider&gt; | a provider |  | ✓ |  |
| `/logout` | Sign out of a provider: /logout &lt;provider&gt; | a provider |  | ✓ |  |
| `/statusline` | Show a command’s first line above the prompt: /statusline &lt;command&gt; (or off) | a command, or off |  | ✓ |  |
| `/vim` | Vim keys on the input line, on or off |  |  | ✓ |  |
| `/exit`, `/quit` | Leave the terminal chat |  |  | ✓ |  |

<a id="fun"></a>

## Numbers and fun

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Calculadora exacta: /calc 15% de 240 | a sum, like 15% of 240 (obligatorio) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Tirar dados: /roll d20, /roll 2d6+3 (sin tipo = pregunta qué dado) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Lanzar una moneda: /flip, /flip 5 | how many | ✓ | ✓ | ✓ |
| `/chess` | Juega al ajedrez contra el modelo de este chat: /chess, /chess black 5, /chess 3+2, /chess no timer | black, a level, a clock | ✓ |  |  |
| `/joke` | Contar un chiste (sin gastar tokens) |  | ✓ | ✓ |  |
| `/j`, `/hj` | Bromeando: el ayudante de chistes y juegos de palabras lee este mensaje (/j o /hj en cualquier parte) | your joke (obligatorio) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompts guardados

Tus propios prompts guardados (añadidos en **Personalizaciones → Habilidades**) también se ejecutan como `/name`, tanto en la app como en el chat de terminal. Todo lo que escribas después del nombre se añade al final del prompt, o se coloca donde aparezca `$ARGUMENTS` en él.

---

← [CLI de terminal y comandos](cli.md) · [Todas las páginas](README.md) · [Hooks, extensiones y almacenamiento](extend.md) →
