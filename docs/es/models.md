<p align="center">
  <a href="../zh-CN/models.md">中文（简体）</a> |
  <a href="../en/models.md">English</a> |
  <a href="../fr/models.md">Français</a> |
  <a href="../de/models.md">Deutsch</a> |
  <a href="../id/models.md">Bahasa Indonesia</a> |
  <a href="../ja/models.md">日本語</a> |
  <a href="../ko/models.md">한국어</a> |
  <a href="../pt/models.md">Português</a> |
  <a href="../ru/models.md">Русский</a> |
  <a href="../es/models.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Modelos y proveedores

Modelos locales de Ollama, otros servidores de modelos en esta PC, 36 proveedores en la nube, precios, esfuerzo de razonamiento y lo que hace Comedy Harness para que los modelos locales pequeños puedan usar herramientas.

**En esta página:** [Proveedores de modelos](#model-providers) · [Servidores de modelos y precios](#model-servers-and-prices) · [Esfuerzo de razonamiento para los modelos en la nube](#thinking-effort-for-cloud-models) · [La ventana de contexto de los modelos locales sigue a esta PC](#context-window-for-local-models-follows-this-pc) · [Llamadas a herramientas con modelos locales](#tool-calling-with-local-models) · [Modelos pequeños: llamadas robustas, no perder el hilo, terminar con honestidad](#small-models-robust-calls-staying-on-task-finishing-honestly)

<a id="model-providers"></a>

## Proveedores de modelos

Elige un proveedor en **Configuración → Modelos y claves**, pega su clave y sus modelos aparecen en el selector de modelos. Las claves se guardan solo en el `settings.json` de este equipo, las agrega el servidor local (la página nunca las ve) y se envían únicamente a ese proveedor. En Windows están **cifradas en reposo** con tu cuenta de Windows (DPAPI, `lib/secrets.js`): las claves API, las claves de búsqueda web y los tokens del entorno y de los encabezados de los servidores MCP. Solo tu cuenta de Windows en esta PC puede volver a leerlas, así que un `settings.json` copiado no contiene claves utilizables (en otra PC o cuenta se consideran ausentes: vuelve a pegarlas). Las claves guardadas antes se cifran en el siguiente inicio.

| Estilo de API | Proveedores |
|---|---|
| Compatible con OpenAI | DeepSeek, OpenAI, Google Gemini, xAI, Mistral, Groq, OpenRouter, Together, Fireworks, Cerebras, Hugging Face, NVIDIA, Moonshot (+CN), Kimi For Coding, Z.AI (+Coding CN), Qwen Token Plan (3 regiones), Xiaomi MiMo (+3 planes de tokens), Ant Ling, Baseten, Vercel AI Gateway, OpenCode Zen y Go, Cloudflare Workers AI y AI Gateway, Azure OpenAI, Personalizado |
| Anthropic Messages | Anthropic (Claude), MiniMax (+CN) |
| OpenAI Responses | Meta (Llama) |

Las URL base de Cloudflare y Azure contienen un `{PLACEHOLDER}` (ID de cuenta, ID de gateway o nombre de recurso) que hay que rellenar. No se incluyen las suscripciones a las que solo se puede iniciar sesión desde sus propias apps (GitHub Copilot, ChatGPT/Codex, Radius).

**El menú de modelos** tiene arriba un grupo **Usados recientemente**: los últimos 5 modelos que te respondieron (elegir uno no basta; `recentModels` en `settings.json`). Aparece cuando hay más de 6 modelos por los que desplazarse, y se oculta mientras filtras, para que una búsqueda muestre cada modelo una sola vez. Un **Auto Router** (`router:auto`, `--model router:auto` en la CLI) elige un modelo para cada turno según lo que el turno necesita: imágenes o video, herramientas y programación, longitud del mensaje, preguntas rápidas, y un modelo local de Ollama cuando no tienes conexión; las llamadas a herramientas que siguen dentro de un turno se quedan en el modelo que lo empezó. Tus propias reglas van en `virtualModels` (`lib/router.js`). El botón del modelo muestra adónde envió Auto el último turno (`→ <model>`), y su tooltip dice por qué. La x junto a un modelo usado recientemente lo quita de la lista, **Borrar** vacía la lista, y un clic derecho en cualquier modelo lo fija arriba (`pinnedModels`). El alfiler solo se ve allí, y un clic en él deja de fijar el modelo.

<a id="model-servers-and-prices"></a>

## Servidores de modelos y precios

Todo en Configuración → Modelos y claves. Nada de esto descarga nada por sí solo.

- **Servidores de modelos en esta PC** (`lib/localengines.js`, **Servidores de modelos en esta PC…**). Además de Ollama, LM Studio (puerto 1234), el `llama-server` de llama.cpp y el router `llama serve` (8080, 9931) y vLLM (8000) se encuentran en sus puertos habituales, y **Agregar un servidor** admite cualquier otro servidor compatible con OpenAI de esta PC mediante su dirección. Solo se prueban las direcciones propias de esta PC (127.0.0.1, localhost, ::1); no se escanea nada de la red. Sus modelos aparecen en el menú de modelos con su ventana de contexto y lo que pueden hacer, y **Cargar** / **Descargar de memoria** funcionan donde el servidor los tiene. `GET /api/local-engines`, `POST /api/local-engines/load` y `/unload`. Strata también se detecta, y **Strata en este PC** lista sus perfiles guardados para añadirlos. Un servidor con **Iniciarlo al abrir Comedy Harness** marcado se inicia solo cuando la app se abre y nada responde en su puerto, como Ollama, y se detiene en menos de 5 segundos al cerrarla (solo lo que inició Comedy Harness, también Ollama; un servidor que iniciaste tú sigue): Strata con `strata runtime start --profile <profile>`, LM Studio con `lms server start`, cualquier otro servidor con el comando que lo inició (o el comando de inicio escrito al añadirlo) (`lib/serverstart.js`). Cada servidor lleva el nombre de la app que lo ejecuta (Strata, Jan, KoboldCpp, LM Studio…), detectada por el programa de su puerto y los programas que lo iniciaron; el motor que lleva dentro (llama.cpp, vLLM) aparece bajo el nombre (`lib/serverapps.js`).
- **Iniciar sesión en un proveedor** (`lib/provideroauth.js`, **Iniciar sesión en un proveedor…**; `/login` y `/logout` en el chat de terminal). Para un proveedor que ofrece inicio de sesión con OAuth en lugar de una clave API (o además de ella). Comedy Harness no tiene una app OAuth propia: registras una con el proveedor e introduces su ID de cliente, sus direcciones y sus scopes. El inicio de sesión se hace en tu navegador (PKCE) o con un código que escribes en la página del proveedor; los tokens se sellan en `settings.json` y se renuevan solos.
- **Precios y gastos…** (`lib/modelcatalog.js`). **Mantener al día los detalles de los modelos desde models.dev** (activado de forma predeterminada; la app lo pide al iniciarse, así que un servidor por sí solo nunca se conecta a internet para esto) lee de models.dev, como mucho una vez al día, las ventanas de contexto, los precios por millón de tokens y los modelos nuevos, y los guarda en `models-catalog.json`; la lista integrada en esta versión es la alternativa, también sin conexión, y tu propio `modelPricing` prevalece. `/cost` usa estos precios para una estimación cuando el proveedor no informa del costo. La misma ventana tiene los límites de gasto.

<a id="thinking-effort-for-cloud-models"></a>

## Esfuerzo de razonamiento para los modelos en la nube

- El **esfuerzo** (Desactivado, Automático, Bajo, Medio, Alto en el menú de modelos, o `/think`) ahora funciona con los modelos en la nube que razonan, no solo con los locales: Anthropic recibe un presupuesto de razonamiento (su razonamiento se devuelve con cada respuesta, como exige la API durante el uso de herramientas), la API Responses recibe `reasoning.effort`, OpenRouter su ajuste `reasoning`, y Gemini y otros proveedores de Chat Completions `reasoning_effort` (Desactivado lo apaga donde el proveedor lo permite). A un modelo que rechaza el ajuste se le vuelve a preguntar sin él, y entonces el menú indica que no tiene control de razonamiento. Los títulos y los resúmenes usan el valor predeterminado del proveedor.
- Los formatos de transmisión están en `public/wire.js`, compartido por la app y la CLI.

<a id="context-window-for-local-models-follows-this-pc"></a>

## La ventana de contexto de los modelos locales sigue a esta PC

Ollama elige una ventana predeterminada según la memoria de la GPU (4k por debajo de 24 GiB) y la app de Ollama tiene un control deslizante para ella. Comedy Harness le pregunta a Ollama en vez de copiar ese número, que es demasiado pequeño para el trabajo de un agente (un turno empieza cerca de 5k): `lib/ollamactx.js` lee el límite y el tamaño propios de cada modelo (`/api/show`, `/api/tags`), lo que cuesta un token de contexto en su caché KV (16 KiB para gemma4:e4b, de acuerdo con los tamaños que registra Ollama) y la GPU que Ollama detectó (su registro del servidor; `nvidia-smi` como alternativa). Un modelo que cabe en la GPU con margen recibe la ventana que cabe allí (hasta su propio límite, 256k como máximo); uno que llena la GPU se ejecuta en parte en la CPU de todos modos y recibe lo que cabe en la RAM, 32k como máximo; nunca menos de 16k. Se respeta un número mayor definido en los ajustes propios de Ollama. La ventana sigue creciendo con el chat, a partir del control deslizante de Configuración. Configuración → Modelos y claves muestra la GPU, la RAM y la ventana de cada modelo; `GET /api/ollama/limits` tiene los números. En la GPU de portátil de 6 GiB esto da 32k para todos los modelos instalados (como antes), y ahora se respetan los límites propios de los modelos.

<a id="tool-calling-with-local-models"></a>

## Llamadas a herramientas con modelos locales

Por qué algunos modelos locales respondían a «hazme una app» con un tutorial en vez de usar sus herramientas, y qué hace Comedy Harness al respecto ahora. El código del agente de OpenCode Desktop se leyó con Reverse Engineer Anything: REA abrió `opencode-cli.exe`, se extrajo el JavaScript incluido de su sección `.bun` y el analizador de JavaScript de REA trazó el mapa de los módulos. Las propias peticiones de Comedy Harness se capturaron y se reprodujeron en los modelos para probar cada idea.

- **Un prompt corto para los modelos locales.** OpenCode construye su prompt de sistema con una base corta más una línea de indicaciones por cada herramienta que ofrece. Comedy Harness enviaba a los modelos locales unos 12 KB de reglas (etiquetas de tono, juegos de palabras, chistes, estilo de respuesta…) en cada turno de agente. Reproducido en qwen2.5-coder:7b, ese prompt obtuvo un tutorial cuatro veces de cuatro. Un prompt de agente corto obtuvo llamadas a herramientas, y en la app el mismo modelo después escribió los archivos y los ejecutó. Los modelos locales en los modos Agente, Meta, Boost y Plan ahora reciben el prompt corto. Las guías vuelven en los turnos que las necesitan (una etiqueta de tono, un juego de palabras, un chiste), y las notas de los plugins ocultos siguen yendo junto a cada mensaje.
- **Un conjunto inicial pequeño de herramientas** para todos los modelos (desde el 2026-11-20, ver «Herramientas y guías a demanda» más abajo): se cargan las herramientas de uso diario, y el resto se carga cuando el modelo las llama por su nombre o las encuentra con `find_tool`. Los chats anteriores los busca el propio sistema.
- **La ventana de contexto crece con el prompt.** Ollama descarta en silencio el principio de un prompt que no cabe en `num_ctx`, y el principio es donde están las instrucciones y las herramientas. Un turno de agente ya empieza cerca de los 5k tokens, así que los 8k fijos de antes se llenaban tras unas pocas escrituras de archivos. Ahora la ventana crece en pasos de 8k, hasta lo que admite el modelo (leído de Ollama, como hace OpenCode) y 32k, o más si lo pide Configuración. Nunca se reduce dentro de un chat, porque cada cambio recarga el modelo. El medidor de tokens muestra el límite real.
- **Reparación de llamadas a herramientas** (los errores de herramienta tipados y reintentables de OpenCode), en `public/toolrepair.js`:
  - Las llamadas con nombres de otros sistemas (`bash`, `read`, `write`, `edit`, `grep`, `ls`…) o nombres de argumentos (`filePath`, `oldString`, `cmd`) se asignan a las herramientas de Comedy Harness, y los números o booleanos enviados como texto se corrigen.
  - Todo lo que sigue mal vuelve al modelo como un error que puede corregir: «Tool 'x' not found. Available tools: …» o «Invalid parameters for tool 'x': missing …».
  - Las llamadas a herramientas escritas como texto (JSON en la respuesta) también se recogen con esos nombres.
- **Protección contra repeticiones** (la comprobación del «doom loop» de OpenCode): una repetición exacta de la llamada que acaba de fallar no se vuelve a ejecutar. El modelo recibe el error anterior y se le dice que cambie algo. Ejecutar el mismo comando otra vez después de arreglar un archivo es una llamada distinta y se ejecuta.
- **Recordatorio de repetición** (el de DeepSeek Harness): la misma llamada que acaba de funcionar, hecha de nuevo seguida, recibe un recordatorio para que use el resultado que ya tiene; una llamada de solo lectura no se ejecuta una tercera vez.
- **Las llamadas escritas como texto** se ejecutan: una llamada JSON a una herramienta en la respuesta, o un `find_guide honest-testing` / `read_file(calc.js)` a secas (solo herramientas de consulta, para que una frase nunca se ejecute como comando). Esto también funciona en la CLI.

La CLI de terminal hace lo mismo: la ventana dimensionada según el prompt, la reparación de llamadas, la protección contra repeticiones y un prompt corto para los modelos locales.

<a id="small-models-robust-calls-staying-on-task-finishing-honestly"></a>

## Modelos pequeños: llamadas robustas, no perder el hilo, terminar con honestidad

En qué se equivoca un modelo de 4B–8B (gemma4:e4b, qwen2.5-coder:7b) y qué hace el sistema al respecto, para todos los modelos (`public/toolrepair.js`, `public/steer.js`, `lib/shellfix.js`):

- **Las llamadas a herramientas rotas se reparan, no fallan.** Antes de interpretarlas: comas finales, comentarios, comillas simples, claves sin comillas, `True`/`None`, saltos de línea sin escapar en cadenas, rutas de Windows con una sola barra invertida, comillas sin escapar dentro de cadenas, y comillas y corchetes de cierre que faltan. También se corrigen los tipos: `"a.js, b.js"` pasa a ser una lista, una lista de líneas pasa a ser texto, un `package.json` enviado como objeto se escribe como JSON, `"12-14"` pasa a ser 12, una sola edición pasa a ser una lista de una. Una llamada escrita como texto se ejecuta (JSON, `find_guide good-ui`, `[read_file utils.js]`, ``run_command `node main.js` ``). Si aun así no se puede ejecutar, el error es de una línea con la llamada exacta: `Invalid call: edit_file needs "path". Expected: edit_file(path, new_string, old_string?, …)`.
- **El PC tal como es.** `run_command` usa Windows PowerShell 5.1, que no tiene `&&`; `&&`, `||`, `ls -la`, `rm -rf`, `mkdir -p`, `touch`, `export X=1`, `X=1 cmd`, `2>/dev/null`, `| head`, `| grep` se reescriben (y el resultado dice cómo se ejecutó). El prompt nombra lo que está instalado (Node, npm, git; sin Python). A un paquete que falta se le da un siguiente paso claro («instala chalk; se le pregunta antes al usuario; luego vuelve a ejecutarlo»), un archivo local que falta se distingue de un paquete que falta, y se explica el mensaje «Python was not found» de la Store de Windows. A una ruta que no existe se le responde «Did you mean src/utils.js?».
- **Memoria de trabajo frente a bloc de notas.** La tarea del usuario, lo que ha hecho este turno y lo que sigue abierto se fijan después del último resultado de herramienta de cada petición, donde lo reciente ayuda. Los resultados largos y más antiguos de herramientas pasan a ser migas de una línea (`[run_command \`npm test\`: exit code 1; last line: AssertionError…]`), los últimos pocos (4 para un modelo local, 10 para uno en la nube) se conservan completos, y un archivo leído antes de una edición posterior se marca como obsoleto. El chat en pantalla lo conserva todo.
- **Los bucles se detienen antes de ejecutarse.** Una llamada idéntica que ya falló en este turno recibe `SYSTEM: You called the identical command with identical arguments that previously failed. You must change your strategy or inspect the files first.` El mismo intento con otras palabras (el mismo `old_string`, el mismo comando) se detiene tras dos fallos, y tres fallos seguidos traen «deja de adivinar, inspecciona primero». Una edición o un comando correctos lo borran, así que volver a ejecutar las pruebas después de una corrección siempre funciona.
- **Cambiar de enfoque.** A toda IA se le dice que, cuando una forma de hacer algo sigue fallando o sale mal tras un intento razonable (un error que no deja de volver, o un resultado que comprobó y vio que está mal), deja de repetirla, cambia a una forma más fiable y explica por qué en una línea. Una imagen cuyos degradados o filtros SVG no se renderizan, por ejemplo, se rehace en HTML/CSS. A los modelos locales pequeños llega una versión corta de la regla (`SWITCH_RULE` en `public/textrules.js`). App y CLI.
- **Forzar el modo de herramientas.** Una respuesta sin llamada a una herramienta mientras el trabajo está pendiente recibe un empujón de SYSTEM en vez de terminar el turno: un paso anunciado y no dado («ahora ejecutaré las pruebas»), un comando escrito para que lo ejecute el usuario, una disculpa tras un error, pasos abiertos de la lista de tareas, «todas las pruebas pasan» justo después de una ejecución fallida, o resultados de herramientas inventados escritos como texto. Hasta tres empujones de este tipo, seis en total por turno.
- **Comprobado antes de «hecho».** Cuando el código cambió, el sistema busca en todo el proyecto una función renombrada que todavía se use con su nombre antiguo (`main.js:1: const { getTotal } = …`) y pide que se actualicen esos lugares, y pide ejecutar la comprobación del proyecto cuando no se ha ejecutado nada desde el último cambio (`npm test`, `node main.js`, `python -m pytest`). Si el trabajo sigue roto cuando se acaban los empujones, la respuesta termina con una nota clara: «No terminado: getTotal se renombró a computeTotal, pero todavía se usa en main.js:1.».
- **Las instalaciones pasan por la Guardia de descargas, no por el chat.** Con la guardia activada (lo predeterminado), a todos los modelos se les dice que ejecuten el comando de instalación cuando la tarea lo necesite: Comedy Harness se detiene y pregunta al usuario con el comando exacto, y si responde «no», el modelo se detiene y dice qué falta. (Cuando además se le decía «pregunta primero», gemma4:e4b preguntaba en el chat y se detenía: dos preguntas para una descarga.) Con la guardia desactivada, los modelos preguntan primero con `ask_user`.
- **Sin trampas borrando la función.** Un paquete que es solo de módulos ES cargado con `require()` (chalk 6: `chalk.green is not a function`) recibe la corrección exacta (`require('chalk').default`) y «no elimines el código que lo usa». Una edición que deja sin usar un paquete importado que antes se usaba lo dice en su resultado («chalk is still imported but no longer used… put it back and fix the real cause»).
- **Sangría.** `read_file` imprime `    7  ` antes de cada línea, y los modelos pequeños cuentan esos espacios como sangría. Las ediciones devuelven cada línea a la sangría propia del archivo (línea por línea, aunque el modelo haya aplanado el bloque), también en las ediciones por rango de líneas.
- Las respuestas se limpian de las notas propias del sistema cuando un modelo las copia de vuelta.
- **Los archivos que nombras son tus archivos.** Un mensaje que nombra un archivo de la carpeta de trabajo (`fix math.js`) recibe una nota que dice dónde está, que es un archivo del proyecto y no una biblioteca, un paquete ni un sitio web, y que hay que leerlo; la búsqueda que consulta la web por una palabra desconocida lo omite. Una vez gemma4:e4b buscó en la web la biblioteca «math.js» en vez de abrir el `math.js` del proyecto. App y CLI.
- **Un patrón de archivos como búsqueda.** `search_files` con `*.js` (o `**/*.ts`) como patrón enumera esos archivos por nombre; antes buscaba el texto «*.js» dentro de los archivos y una automatización informó «no .js files» junto a `math.js`. Los globs con una parte de carpeta (`src/*.ts`, `**/*.ts`) ahora también coinciden en Windows.
- La nota de la tarea fijada bajo los resultados de herramientas de un ayudante cita solo la primera línea de su encargo: citada entera tras un archivo de una línea, la lista de comprobación del revisor se tomaba por el contenido del archivo.

---

← [Agentes y modos](agents.md) · [Todas las páginas](README.md) · [Herramientas integradas](tools.md) →
