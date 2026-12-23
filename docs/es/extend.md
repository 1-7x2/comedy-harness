<p align="center">
  <a href="../zh-CN/extend.md">中文（简体）</a> |
  <a href="../en/extend.md">English</a> |
  <a href="../fr/extend.md">Français</a> |
  <a href="../de/extend.md">Deutsch</a> |
  <a href="../id/extend.md">Bahasa Indonesia</a> |
  <a href="../ja/extend.md">日本語</a> |
  <a href="../ko/extend.md">한국어</a> |
  <a href="../pt/extend.md">Português</a> |
  <a href="../ru/extend.md">Русский</a> |
  <a href="../es/extend.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Hooks, extensiones y almacenamiento

Formas de ampliar Comedy Harness (hooks, extensiones, sidecars, webhooks y canales) y cómo mantiene ordenados el almacenamiento, las trazas de tiempos y la memoria.

**En esta página:** [Hooks](#hooks) · [Extensiones, sidecars, webhooks y canales](#extensions-sidecars-webhooks-and-channels) · [Almacenamiento, trazas y mantenimiento de la memoria](#storage-traces-and-memory-upkeep)

<a id="hooks"></a>

## Hooks

Tus propios comandos (o direcciones web) que se ejecutan en distintos puntos del trabajo de la IA, para todas las IA de la app y de la CLI (`lib/hooks.js`). `~/.comedy/hooks.json` es tuyo; el `.comedy/hooks.json` de un proyecto solo se ejecuta después de que lo permitas en Personalizaciones → Reglas, y vuelve a preguntar cuando el archivo cambia.

```json
{ "hooks": {
  "PreToolUse":       [{ "matcher": "run_command|write_file", "command": "node .comedy/check.js", "timeout": 30 }],
  "PostToolUse":      [{ "matcher": "edit_file", "command": "npx prettier --write \"$env:COMEDY_FILE\"" }],
  "UserPromptSubmit": [{ "command": "node .comedy/context.js" }],
  "SessionStart":     [{ "command": "git log --oneline -5" }],
  "Stop":             [{ "url": "http://localhost:9000/done" }],
  "PreCompact":       [{ "command": "echo compacting >> .comedy/log.txt" }]
} }
```

Un hook recibe el evento como JSON en su entrada estándar (o como cuerpo de un POST): `event`, `session_id`, `workspace`, y `tool_name`, `tool_input`, `tool_output` o `prompt` donde corresponda (también se definen `COMEDY_EVENT`, `COMEDY_TOOL` y `COMEDY_FILE`). El **código de salida 2** lo detiene (la llamada a la herramienta, o el mensaje, que se queda en el cuadro), con lo que haya impreso en stderr como motivo. El JSON en stdout puede decir `{"decision": "block" | "allow" | "ask", "reason": "…", "additionalContext": "…"}`; el texto sin formato es una nota para la IA. `matcher` es una expresión regular para el nombre de la herramienta. Los comandos se ejecutan como `run_command` (PowerShell). Un hook que falla o agota el tiempo no detiene nada.

**Los eventos** (`HOOK_EVENTS` en `lib/hooks.js`): `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `Notification`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `WorktreeCreate`, `WorktreeRemove`, `FileChanged`, `CwdChanged`, `TaskCreated`, `TaskCompleted`, `Elicitation` y `ElicitationResult`. La CLI de terminal ahora lanza los mismos eventos que la app, con los mismos campos (todos salvo `WorktreeCreate`, `WorktreeRemove` y `FileChanged`, que el servidor lanza para los worktrees y los archivos vigilados de la app). `comedy run --output-format stream-json --include-hook-events` imprime como evento cada hook que se ejecutó.

<a id="extensions-sidecars-webhooks-and-channels"></a>

## Extensiones, sidecars, webhooks y canales

Cuatro formas de ampliar Comedy Harness con tu propio código. Cada una ejecuta código en esta PC, así que nada arranca hasta que lo apruebas, y una aprobación vale para ese archivo exacto: si cambias el archivo, vuelve a preguntar. Funcionan en la versión para navegador y en la app de escritorio (las rutas están en `lib/extroutes.js`). En la app, Personalizaciones → **Extensiones y Sidecars** enumera las extensiones (activadas o desactivadas, **Confiar** para las propias de un proyecto, sus paneles), los sidecars (**Aprobar**, **Iniciar**, **Detener**, **Reiniciar**, **Registros**), las preguntas de los canales que te esperan y el servidor Git de la carpeta, con **Recargar Extensiones**; Configuración → General → **Webhooks…** edita el listener y sus reglas y muestra las entregas recientes.

- **Extensiones** (`lib/extensions.js`): archivos ESM en `~/.comedy/extensions/` (`*.mjs` o `<name>/index.mjs`), en el `.comedy/extensions/` de un proyecto (necesita tu OK y una carpeta de confianza) o en la carpeta `extensions/` de un plugin activado. Una extensión exporta `tools`, `commands`, `hooks`, `providers`, `virtualModels`, `panels` o `compaction` (o `defineMod({…})`). `/reload` en el chat de terminal, o `POST /api/reload`, las carga de nuevo sin reiniciar. `GET /api/extensions?workspace=…` las enumera, `POST /api/extensions/trust` (`workspace`, `key`, `trust`) aprueba una y `POST /api/extensions/toggle` activa o desactiva una.
- **Sidecars** (`lib/sidecars.js`): un programa que se mantiene en marcha junto a la app. Un `sidecar.json` en `~/.comedy/sidecars/<name>/` o en un plugin activado tiene `command`, `args`, `cwd`, `env`, `autoStart` y `restart` (un sidecar que falla se vuelve a iniciar al cabo de 1 segundo, duplicando la espera hasta 60, como máximo 10 veces de forma predeterminada). `GET /api/sidecars` los enumera con su estado, `POST /api/sidecars/approve`, `start`, `stop` y `restart` los controlan, y `GET /api/sidecars/logs?name=…` muestra las últimas 500 líneas de salida.
- **Webhooks entrantes** (`lib/webhooks.js`): un listener aparte, desactivado de forma predeterminada. En `settings.json`, `"webhooks": {"enabled": true, "host": "127.0.0.1", "port": 7789, "rules": […]}`; se queda en esta PC a menos que cambies `host`. Una regla tiene un `path`, los `events` que acepta (`*` para todos), un `secret` y una `action`: `notify` (una nota), `automation` (ejecuta una de tus Automatizaciones, `automationId`) o `cli` (una ejecución sin interfaz con tu `prompt`, su `permission` y `model`). Una petición debe llevar una firma HMAC-SHA256 válida (al estilo del `X-Hub-Signature-256` de GitHub) salvo que la regla diga `allowUnsigned`. `GET /api/webhooks/deliveries` muestra las últimas 100 entregas.
- **Canales** (`lib/channels.js`): los adaptadores de chat que registra un plugin, una extensión o un sidecar (una app de mensajería, por ejemplo) pueden recibir mensajes, responder y pedirte por mensaje que apruebes una llamada a una herramienta. `GET /api/channels` los enumera y muestra lo que espera una respuesta; `POST /api/channels/<id>/approval` (`id`, `decision`) responde.
- **Otros servidores Git.** Además de las herramientas de GitHub, la IA tiene `forge_prs`, `forge_issues`, `forge_checks` y `forge_repos`, que también funcionan con **GitLab** (`glab` si está instalado; si no, un token en Configuración o `GITLAB_TOKEN`) y **Gitea / Forgejo** (un token en Configuración o `GITEA_TOKEN` / `FORGEJO_TOKEN`), elegidos según el `git remote` de la carpeta; un servidor autoalojado va en el ajuste `forges` (`[{"host": "git.example.com", "kind": "gitlab", "baseUrl": "…"}]`). `GET /api/forge/status?workspace=…` dice en qué servidor está una carpeta y si has iniciado sesión (`lib/forge.js`). `comedy ci-init` escribe `.github/workflows/comedy.yml`, un flujo de trabajo que ejecuta el agente de terminal de Comedy Harness cuando alguien escribe `/comedy` en una incidencia o un pull request (`--dry-run` lo imprime, `--force` lo sobrescribe, y `--out`, `--trigger`, `--model`, `--perm` y `--max-turns` lo modifican); agrega una clave de proveedor de IA en los Secrets del repositorio.

<a id="storage-traces-and-memory-upkeep"></a>

## Almacenamiento, trazas y mantenimiento de la memoria

- **Almacenamiento y limpieza** (`lib/retention.js`). `GET /api/storage` muestra lo que guarda Comedy Harness y se puede limpiar, y `POST /api/storage/clean` (`dryRun`, `categories`, `retentionDays`) lo elimina. Solo se van los archivos con más de `retentionDays` (30 de forma predeterminada, en `settings.json`; `0` es Nunca: nada se va por antigüedad): salidas de herramientas demasiado grandes en `.comedy/outputs/`, copias huérfanas de puntos de control, datos de instantáneas antiguos, capturas de pantalla antiguas de la IA y lo que mostraron los comandos antiguos. Los chats y la configuración nunca se tocan. Mientras el servidor está activo, también se hace una limpieza por sí sola cada cierto tiempo. En la app: Configuración → General → **Almacenamiento y Trazas…** (qué se guarda, durante cuánto tiempo: de 7 días a un año o Nunca, y **Limpiar Ahora**, que explica el motivo cuando no hay nada lo bastante antiguo para quitar).
- **Trazas de tiempos** (`lib/telemetry.js`). Los pasos de cada turno (carga del modelo, primer token, generación, herramientas, hooks, compactación) se guardan como spans en `telemetry/<chat>.json` en la carpeta de datos, sin claves ni tokens. `GET /api/telemetry?sessionId=…` los lee. Nada sale de esta PC a menos que definas `otlpEndpoint` (la dirección de un recolector OTLP/HTTP JSON); está vacío de forma predeterminada. El chat de terminal registra los mismos spans, y `/insights` en la app termina con una cascada de tiempos de los últimos turnos del chat. El endpoint está en Configuración → General → **Almacenamiento y Trazas…**.
- **Limpieza de la memoria (Auto-Dream)** (`lib/memorystore.js`). `POST /api/memories/consolidate` (`dryRun`, `apply`, `useModel`, `staleDays`) fusiona los recuerdos duplicados, deja que gane la afirmación más reciente cuando dos se contradicen y elimina los antiguos; con `dryRun` solo informa. `"memoryConsolidation"` en `settings.json` lo ejecuta por sí solo cuando la app está inactiva (activado de forma predeterminada). En la ventana Memoria de la app: **Consolidar en Reposo (Auto-Dream)** y **Consolidar Ahora**, que muestra qué cambiaría antes de hacerlo. Solo toca De los Chats: [Información Guardada y Memoria del Proyecto](features.md#memory) nunca se reescriben.
- **Terminales.** La herramienta `read_terminal` de la IA lee el final de una terminal que tengas abierta en el panel Terminales (solo lectura, hasta 500 líneas; `GET /api/terms/recent?id=…&lines=…`). Con `"persistentTerminals": true`, los shells y su historial viven en un host en segundo plano y sobreviven a un reinicio del servidor (Configuración → General → **Mantener las terminales activas cuando la app se recarga**). En el cuadro de mensaje, `@terminal` adjunta la salida reciente de una terminal.
- **Etiqueta del Auto Router.** Con `router:auto`, el chat de terminal imprime qué modelo eligió para un turno y por qué (`auto → <model>`) y mantiene esa etiqueta en su línea de estado. La app la muestra en el botón del modelo.
- **Actualizaciones sin Git.** Para una instalación sin carpeta de código fuente, `GET /api/self-update/plan` puede ofrecer en su lugar una versión de GitHub: indica el archivo y su tamaño, no se descarga nada hasta `POST /api/self-update/confirm` (`confirm: true`, `tag`), y la descarga se comprueba con el `SHA256SUMS` de la versión antes de instalarla. Si no coincide, se elimina. En la app, el botón Actualizar pregunta primero, indicando el archivo y su tamaño.
- **Limpieza del sandbox.** `POST /api/sandbox/cleanup` (`all: true`) recupera los permisos de carpeta que se dieron al usuario del sandbox de Windows para los proyectos (ver el sandbox del sistema operativo más arriba): Configuración → Permisos → **Limpiar Permisos de Carpetas del Sandbox**.

---

← [Comandos de barra](commands.md) · [Todas las páginas](README.md) · [Novedades e historia](changelog.md) →
