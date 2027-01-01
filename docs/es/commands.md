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

**Contenido:** [Chats](#chats) · [Modos y Modelos](#modes) · [Código](#code) · [Git y GitHub](#git) · [Archivos, Imágenes y Documentos](#files) · [Notas y Memoria](#notes) · [Funciona Solo](#auto) · [App y Terminal](#app) · [Números y Diversión](#fun) · [Prompts Guardados](#saved-prompts)

<a id="chats"></a>

## Chats

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/new`, `/clear` | Iniciar un chat nuevo |  | ✓ | ✓ | ✓ |
| `/compact` | Resumir los mensajes antiguos para liberar contexto. Agrega qué conservar: /compact &lt;enfoque&gt; | qué conservar | ✓ | ✓ | ✓ |
| `/handoff` | Empezar un chat nuevo a partir de un resumen breve de este: /handoff &lt;próxima meta&gt; | la próxima meta | ✓ | ✓ | ✓ |
| `/tree` | Las ramas de este chat: cambia a una, o lleva un resumen contigo | Terminal: un número, o summarize y un número | ✓ | ✓ |  |
| `/rewind` | Deshacer los cambios de archivos de la IA hasta un mensaje | Terminal: un número de la lista | ✓ | ✓ | ✓ |
| `/retry` | Responder de nuevo al último mensaje. La respuesta anterior queda como rama |  | ✓ | ✓ | ✓ |
| `/edit` | Cambiar tu último mensaje y enviarlo de nuevo | el texto nuevo | ✓ | ✓ |  |
| `/btw` | Una pregunta aparte sobre este chat (no se agrega) | tu pregunta (obligatorio) | ✓ | ✓ | ✓ |
| `/steer` | Mientras la IA trabaja: lo lee en su siguiente paso, sin detenerla (Ctrl+Enter) | qué cambiar (obligatorio) | ✓ | ✓ |  |
| `/inject` | Contexto para el siguiente paso de la IA, o para tu siguiente mensaje, sin un turno propio | el contexto (obligatorio) | ✓ | ✓ |  |
| `/recap` | Un resumen breve de este chat: qué se hizo y qué falta |  | ✓ | ✓ | ✓ |
| `/context` | Qué llena la ventana de contexto, parte por parte |  | ✓ | ✓ | ✓ |
| `/cost` | Tokens usados en este chat (y el costo, cuando el proveedor lo informa) |  | ✓ | ✓ | ✓ |
| `/status` | Modelo, modo, carpeta, rama, seguimiento de PR y bucles |  | ✓ | ✓ | ✓ |
| `/insights` | Un informe de tus chats: actividad, herramientas, modelos, proyectos | días, como 30 | ✓ | ✓ | ✓ |
| `/rename`, `/title` | Cambiar nombre de este chat: /rename Nuevo nombre | el nombre nuevo | ✓ | ✓ | ✓ |
| `/tag` | Etiquetar este chat: /tag work (/tag -work la quita) | una etiqueta | ✓ | ✓ |  |
| `/archive` | Ocultar este chat de las listas sin eliminarlo |  | ✓ | ✓ |  |
| `/unarchive` | Devolver un chat archivado a las listas |  | ✓ | ✓ |  |
| `/pin`, `/unpin` | Fijar o soltar este chat |  |  | ✓ |  |
| `/search` | Buscar chats por palabras o #etiqueta: /search &lt;query&gt; | palabras o #etiqueta (obligatorio) |  | ✓ |  |
| `/delete` | Mover un chat a Eliminados Recientemente: /delete [id] |  |  | ✓ |  |
| `/fork` | Bifurcar este chat en uno nuevo |  | ✓ | ✓ |  |
| `/copy` | Copiar la última respuesta |  | ✓ | ✓ |  |
| `/export`, `/export-html` | Guardar este chat como archivo: /export json (completo), /export md o /export html | json, md o html · Terminal: json, md o html, y un nombre de archivo | ✓ | ✓ | ✓ |
| `/md` | Descargar este chat como Markdown | Terminal: un nombre de archivo | ✓ | ✓ |  |
| `/import` | Recuperar un chat guardado como archivo: JSON, HTML, Markdown, un registro de razonamiento o una partida de ajedrez | Terminal: el archivo | ✓ | ✓ | ✓ |
| `/trace` | Cómo se llegó a la última respuesta, paso a paso | Terminal: save y un nombre de archivo | ✓ | ✓ |  |
| `/sessions` | Ver los chats de esta carpeta | all, para ver todos los chats |  | ✓ |  |
| `/resume` | Seguir con otro chat: /resume &lt;id&gt; | el id del chat (obligatorio) |  | ✓ |  |
| `/help` | Mostrar comandos |  | ✓ | ✓ | ✓ |

<a id="modes"></a>

## Modos y Modelos

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/mode` | Cambiar de modo, también los tuyos: /mode &lt;nombre&gt; | agent, plan, goal, boost, chat… | ✓ | ✓ | ✓ |
| `/plan` | Cambiar al Modo Plan | qué planear | ✓ | ✓ | ✓ |
| `/agent` | Cambiar al Modo Agente | qué hacer | ✓ | ✓ | ✓ |
| `/chat` | Cambiar al Modo Chat (sin editar archivos ni ejecutar comandos) | tu mensaje | ✓ | ✓ | ✓ |
| `/goal` | Cambiar al Modo Meta: trabaja paso a paso hasta cumplir la meta | la meta | ✓ | ✓ | ✓ |
| `/boost` | Cambiar al Modo Boost: primero planifica, piensa más tiempo y revisa su propio trabajo | qué hacer | ✓ | ✓ | ✓ |
| `/grill-me` | Responder preguntas sobre tu plan hasta tomar todas las decisiones | el tema | ✓ | ✓ | ✓ |
| `/think`, `/effort` | Razonamiento: /think off\|on\|low\|medium\|high | off, on, low, medium o high | ✓ | ✓ | ✓ |
| `/fast` | Modo Rápido: el modelo rápido de Configuración, o sin razonamiento (otra vez: volver) |  | ✓ | ✓ | ✓ |
| `/model` | Elegir el modelo de este chat: /model &lt;name&gt; | el nombre de un modelo | ✓ | ✓ | ✓ |
| `/models` | Administrar modelos locales de Ollama |  | ✓ | ✓ |  |
| `/keys` | Gestionar las claves de API guardadas: /keys, /keys add &lt;provider&gt;, /keys remove &lt;provider&gt; |  |  | ✓ |  |
| `/perm` | Qué puede hacer la IA sin preguntar: /perm ask, reads, workspace, sandbox, auto, dontask o turbo | ask, reads, workspace, sandbox, auto, dontask o turbo | ✓ | ✓ | ✓ |
| `/style` | Cómo se escriben las respuestas: /style concise, explanatory, learning o default | concise, explanatory, learning o default | ✓ | ✓ | ✓ |

<a id="code"></a>

## Código

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/code-review` | Revisar los cambios en busca de bugs | qué mirar | ✓ | ✓ | ✓ |
| `/security-review` | Auditar los cambios en busca de problemas de seguridad | qué mirar | ✓ | ✓ | ✓ |
| `/simplify` | Revisar la claridad del código modificado recientemente | qué mirar | ✓ | ✓ | ✓ |
| `/verify` | Verificar el proyecto de extremo a extremo | qué comprobar | ✓ | ✓ | ✓ |
| `/e2e` | Pruebas de extremo a extremo: /e2e las ejecuta, /e2e qué probar escribe una | qué probar | ✓ | ✓ | ✓ |
| `/init` | Crear o actualizar el archivo de instrucciones del proyecto |  | ✓ | ✓ | ✓ |
| `/deep-research` | Investigar un tema a fondo: /deep-research tema | la pregunta | ✓ | ✓ | ✓ |
| `/rea` | Reverse Engineer Anything: inspeccionar una app, archivo o página (sin texto: la pestaña REA) | una app, un archivo o una página | ✓ | ✓ |  |
| `/ide` | Abrir este proyecto en tu editor o gestor de archivos |  | ✓ | ✓ |  |
| `/doctor` | Comprobar tus herramientas, Git, GitHub y entornos |  | ✓ | ✓ |  |
| `/env`, `/environments` | Entornos: carpetas, worktrees y máquinas remotas | Terminal: discover | ✓ | ✓ |  |
| `/skill-doctor` | Revisar cada habilidad: qué falla o conviene saber |  | ✓ | ✓ |  |
| `/benchmark`, `/bench` | ¿Qué tan rápido es? /benchmark node a.js vs node b.js, /benchmark model, /benchmark https://… | un comando, una dirección o model | ✓ | ✓ | ✓ |

<a id="git"></a>

## Git y GitHub

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/diff` | Mostrar los archivos modificados (pestaña Archivos) |  | ✓ | ✓ | ✓ |
| `/branch` | Ramas de Git: /branch las abre, /branch nombre cambia de rama | una rama | ✓ | ✓ |  |
| `/pr` | Pull requests de GitHub: /pr, /pr 12, /pr issues\|actions\|repos | un número, o issues, actions, repos | ✓ | ✓ |  |
| `/autofix-pr` | Seguir el PR de esta rama y arreglar comprobaciones fallidas automáticamente: /autofix-pr [número] | el número del pull request | ✓ | ✓ | ✓ |

<a id="files"></a>

## Archivos, Imágenes y Documentos

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/folder` | Cambiar la carpeta de trabajo | una carpeta | ✓ | ✓ |  |
| `/add-dir` | Dejar que este chat trabaje también en otra carpeta: /add-dir [ruta] | una carpeta | ✓ | ✓ |  |
| `/attach` | Adjuntar un archivo a tu próximo mensaje: /attach &lt;file&gt; (/attach clear los quita) | un archivo |  | ✓ |  |
| `/browser` | Abrir la pestaña Navegador o ir a una dirección | una dirección, o palabras para buscar | ✓ | ✓ |  |
| `/fetch` | Leer una página web: /fetch &lt;address&gt; | una dirección (obligatorio) |  | ✓ |  |
| `/click` | Abrir un enlace de la última página leída: /click &lt;number or text&gt; | un número o texto (obligatorio) |  | ✓ |  |
| `/terminal` | Abrir una terminal en la carpeta de trabajo (pestaña Terminales) |  | ✓ |  |  |
| `/ocr`, `/readtext` | Leer el texto de las imágenes adjuntas | Terminal: un archivo de imagen | ✓ | ✓ | ✓ |
| `/palette`, `/colors`, `/colours` | Paleta de colores de las imágenes adjuntas | Terminal: un archivo de imagen | ✓ | ✓ | ✓ |
| `/ratio` | Formato de imagen y vídeo para este chat: /ratio 16:9, /ratio 9:16, /ratio default | 16:9, 9:16, 1:1… o default | ✓ | ✓ |  |
| `/ppt`, `/pptx`, `/slides`, `/presentation` | Crear un PowerPoint: /ppt tema | el tema | ✓ | ✓ | ✓ |
| `/doc`, `/docx`, `/word` | Crear un documento de Word: /doc tema | el tema | ✓ | ✓ | ✓ |
| `/sheet`, `/xlsx`, `/excel` | Crear una hoja de Excel: /sheet qué registra | qué registra | ✓ | ✓ | ✓ |

<a id="notes"></a>

## Notas y Memoria

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/note`, `/notes`, `/obsidian` | Nota de Obsidian: /note tema, /note add "texto" to Nota, /note link A and B, /note search palabra | el tema | ✓ | ✓ | ✓ |
| `/vault` | Elegir tu bóveda de Obsidian (Configuración → Obsidian) |  | ✓ | ✓ |  |
| `/about-me` | Cómo te escribe la IA y cómo te llama | Terminal: tone, nickname, pronouns, instructions… y qué poner | ✓ | ✓ |  |
| `/memory` | Lo que se conserva de un chat a otro: /memory [summary\|chats\|project\|history], o /memory add &lt;text&gt; | add, y lo que hay que recordar | ✓ | ✓ |  |
| `/learn` | Guardar lecciones o una habilidad de este chat | qué mirar | ✓ | ✓ | ✓ |

<a id="auto"></a>

## Funciona Solo

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/bg` | Pasar una tarea a un agente en segundo plano: trabaja solo (mira la pestaña Agentes) | la tarea (obligatorio) | ✓ | ✓ |  |
| `/tasks` | Lo que se ejecuta y se ejecutó en este chat, y lo que mostró (pestaña Terminales) | Terminal: un id, stop &lt;id&gt; o clear | ✓ | ✓ | ✓ |
| `/loop` | Repetir un prompt: /loop 5m prompt, /loop list, /loop stop [id\|all] | 5m y qué hacer | ✓ | ✓ |  |
| `/schedule` | Programar una automatización recurrente |  | ✓ | ✓ |  |
| `/workflow` | Ejecutar un flujo guardado: /workflow nombre (sin nombre: lista) | el nombre de un flujo | ✓ | ✓ | ✓ |

<a id="app"></a>

## App y Terminal

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/projects` | Agregar o administrar proyectos |  | ✓ | ✓ |  |
| `/tools` | Todas las herramientas de la IA en este chat, y cuáles no puede usar aquí | una palabra que buscar | ✓ | ✓ |  |
| `/skills` | Todas las habilidades y comandos que puedes usar |  | ✓ | ✓ |  |
| `/customizations` | Abrir Personalizaciones (Habilidades, Reglas, REA, MCP) |  | ✓ |  |  |
| `/reload-skills`, `/reload` | Recargar habilidades y personalizaciones |  | ✓ | ✓ | ✓ |
| `/focus` | Activar o desactivar el Modo Concentración (Alt+Shift+F) |  | ✓ |  |  |
| `/cli` | Abrir la CLI de terminal en una ventana nueva (mismos chats) |  | ✓ |  |  |
| `/settings` | Abre Configuración o busca una opción: /settings búsqueda web | lo que buscas · Terminal: un nombre y su nuevo valor | ✓ | ✓ |  |
| `/offline` | Qué no funciona sin internet |  | ✓ | ✓ |  |
| `/update` | Actualizar los plugins y reiniciar los servidores MCP |  | ✓ | ✓ |  |
| `/login` | Iniciar sesión en un proveedor con tu propia app OAuth: /login &lt;provider&gt; | un proveedor |  | ✓ |  |
| `/logout` | Cerrar sesión en un proveedor: /logout &lt;provider&gt; | un proveedor |  | ✓ |  |
| `/statusline` | Mostrar la primera línea de un comando encima del prompt: /statusline &lt;command&gt; (u off) | un comando, u off |  | ✓ |  |
| `/vim` | Teclas de Vim en la línea de entrada, sí o no |  |  | ✓ |  |
| `/exit`, `/quit` | Salir del chat de la terminal |  |  | ✓ |  |

<a id="fun"></a>

## Números y Diversión

| Comando | Qué hace | Qué puede seguir | App | Terminal | IDE |
|---|---|---|:---:|:---:|:---:|
| `/calc`, `/calculate`, `/math` | Calculadora exacta: /calc 15% de 240 | una cuenta, como 15% of 240 (obligatorio) | ✓ | ✓ | ✓ |
| `/roll`, `/dice` | Tirar dados: /roll d20, /roll 2d6+3 (sin tipo = pregunta qué dado) | d20, 2d6+3… | ✓ | ✓ | ✓ |
| `/flip`, `/coin` | Lanzar una moneda: /flip, /flip 5 | cuántas | ✓ | ✓ | ✓ |
| `/chess` | Juega al ajedrez contra el modelo de este chat: /chess, /chess black 5, /chess 3+2, /chess no timer | black, un nivel, un reloj | ✓ | ✓ |  |
| `/block-cascade` | Juega a Block Cascade (bloques que caen), también mientras se escribe una respuesta |  | ✓ | ✓ |  |
| `/joke` | Contar un chiste (sin gastar tokens, salvo en el Modo Respuesta Extra) |  | ✓ | ✓ | ✓ |
| `/j`, `/hj` | Bromeando: el ayudante de chistes y juegos de palabras lee este mensaje (/j o /hj en cualquier parte) | tu broma (obligatorio) | ✓ | ✓ | ✓ |

<a id="saved-prompts"></a>

## Prompts Guardados

Tus propios prompts guardados (añadidos en **Personalizaciones → Habilidades**) también se ejecutan como `/name`, tanto en la app como en el chat de terminal. Todo lo que escribas después del nombre se añade al final del prompt, o se coloca donde aparezca `$ARGUMENTS` en él.

---

← [CLI de terminal y comandos](cli.md) · [Todas las páginas](README.md) · [Hooks, extensiones y almacenamiento](extend.md) →
