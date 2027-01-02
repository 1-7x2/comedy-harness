<p align="center">
  <img src="build/icon.png" width="112" alt="Logo de Comedy Harness">
</p>
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/wordmark-light.svg">
    <img src="docs/wordmark-dark.svg" width="252" height="40" alt="Comedy Harness">
  </picture>
</p>
<p align="center">Un arnés de agentes de IA que da prioridad a lo local, para Ollama y 36 proveedores de modelos en la nube.<br>Sin inicio de sesión, sin cuenta, sin sincronización en la nube: tus chats son archivos simples que puedes exportar e importar.</p>
<p align="center">
  <a href="https://github.com/1-7x2/comedy-harness/releases/latest"><img alt="Última versión" src="https://img.shields.io/github/v/release/1-7x2/comedy-harness?style=flat-square&label=release"></a>
  <a href="https://github.com/1-7x2/comedy-harness/actions/workflows/build.yml"><img alt="Estado de la compilación" src="https://img.shields.io/github/actions/workflow/status/1-7x2/comedy-harness/build.yml?branch=main&style=flat-square&label=build"></a>
  <a href="LICENSE"><img alt="Licencia MIT" src="https://img.shields.io/badge/license-MIT-green?style=flat-square"></a>
  <a href="docs/es/tools.md"><img alt="Herramientas integradas: 140" src="https://img.shields.io/badge/built--in_tools-140-ED2553?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.zh-CN.md">中文（简体）</a> |
  <a href="README.md">English</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.de.md">Deutsch</a> |
  <a href="README.id.md">Bahasa Indonesia</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.ko.md">한국어</a> |
  <a href="README.pt.md">Português</a> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.es.md">Español</a>
</p>

---

### Instalación

**Windows**, en PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** y **Linux**, en una terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

Descarga el instalador de la versión más reciente, lo comprueba y lo abre. Ejecútalo de nuevo cuando quieras para tener la última versión. O descarga tú mismo un archivo desde [Releases](https://github.com/1-7x2/comedy-harness/releases/latest):

| Plataforma | Descarga |
| --- | --- |
| Windows | `comedy-harness-<version>-windows-x64.exe` (instalador) o `comedy-harness-<version>-windows-x64.zip` (portátil) |
| macOS (Apple Silicon) | `comedy-harness-<version>-macos-arm64.dmg` o `comedy-harness-<version>-macos-arm64.zip` |
| macOS (Intel) | `comedy-harness-<version>-macos-x64.dmg` o `comedy-harness-<version>-macos-x64.zip` |
| Linux | `comedy-harness-<version>-linux-x64.deb`, `comedy-harness-<version>-linux-x64.tar.gz` o `comedy-harness-<version>-linux-x64.zip` |
| Android (Comedy Chat, solo para chats) | `comedy-chat-<version>-android.apk` |

Los instaladores todavía no tienen firma de código, así que Windows o macOS pueden mostrarte una advertencia la primera vez que abras uno. `SHA256SUMS` en cada versión lista la suma de comprobación de cada archivo.

La instalación también ofrece Ollama, Obsidian, Git y GitHub CLI, deja listos CodeGraph y RTK y explica cómo usarlos. Más en [La instalación y el desinstalador](docs/es/install.md#the-setup-and-the-uninstaller).

La CLI de terminal viene incluida: escribe `comedy` en una terminal. Más detalles en [Instalar e iniciar](docs/es/install.md).

¿Es tu primera vez? La [guía](https://1-7x2.github.io/comedy-harness/docs/guide/es/) muestra lo básico, con una imagen para cada cosa.

### Modelos

Modelos locales a través de [Ollama](https://ollama.com) (y LM Studio, llama.cpp o vLLM), o 36 proveedores en la nube como DeepSeek, OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral y xAI. Las claves se guardan localmente (en Windows, selladas con tu cuenta de Windows). Más información sobre [modelos y proveedores](docs/es/models.md).

### Agentes

Comedy Harness tiene cinco modos que cambias junto al cuadro de mensaje:

- **Agente** - el predeterminado: lee, escribe y edita archivos, ejecuta comandos, usa el navegador y reparte trabajo entre agentes ayudantes
- **Plan** - solo lectura: explora y termina con un plan para que lo apruebes
- **Meta** - `/goal`: sigue trabajando y comprobando hasta cumplir la meta
- **Boost** - `/boost`: rigor arquitectónico profundo para cambios grandes o delicados
- **Chat** - solo conversar y herramientas web

El trabajo en equipo siempre está activo: los ayudantes trabajan al mismo tiempo, puedes escribir tus propios agentes ayudantes en Markdown, un ayudante puede trabajar en su propia copia de Git y un ayudante revisor comprueba los archivos modificados antes de que el agente termine. Más información sobre los [agentes](docs/es/agents.md).

### Qué hace

- **Herramientas integradas**: [REA](docs/es/tools.md#rea-reverse-engineer-anything-built-in) (Reverse Engineer Anything), [CodeGraph](docs/es/tools.md#codegraph-built-in-a-map-of-the-projects-code), [servidores MCP](docs/es/tools.md#mcp-servers-yours-your-projects-and-the-ones-an-ai-connects), una [pestaña Navegador](docs/es/tools.md#the-browser-tab-shared-with-the-ai) que compartes con la IA, [tareas en segundo plano](docs/es/tools.md#background-tasks-what-runs-and-ran-in-a-chat) que cualquier modelo puede volver a leer, [uso de la computadora](docs/es/tools.md#computer-use-the-ai-works-on-your-windows-desktop) y un [estudio multimedia](docs/es/tools.md#media-studio-pictures-icons-sounds-videos-and-3d-made-with-code) para imágenes, sonidos, vídeos y 3D
- **[Herramientas que hace ella misma](docs/es/tools.md#tools-an-ai-makes)**: cuando ninguna puede hacer lo que necesitas, la IA hace una. Te pregunta en cada uso, y cualquier modelo puede usarla y repararla
- **Búsqueda web integrada**: [varios buscadores a la vez](docs/es/tools.md#web-search-more-providers), sin clave y sin instalar nada, y tú eliges cuántos resultados trae una respuesta
- **Pregunta por la propia app**: [tus chats, la configuración, un recordatorio o cómo funciona algo](docs/es/tools.md#comedy-harness-itself), en la app y en la terminal
- **Tareas pequeñas, hechas con exactitud**: [Word a PDF, texto en una foto, caras ocultas](docs/es/tools.md#files-documents-and-data), [palabras contadas, contraseñas y códigos QR](docs/es/tools.md#exact-answers)
- **Plugins ocultos** para todos los modelos: [visión integrada](docs/es/plugins.md#hidden-plugin-built-in-vision), [el selector de color](docs/es/plugins.md#hidden-plugin-the-colour-picker), [fotogramas de vídeo](docs/es/plugins.md#hidden-plugins-video-frames-and-picture-numbers), [oído](docs/es/plugins.md#hidden-plugin-hearing) y [juegos de palabras y chistes](docs/es/plugins.md#hidden-plugins-wordplay-and-jokes)
- **[Toque Personal](docs/es/features.md#personalization)**: tono, instrucciones personalizadas, tu apodo y tus pronombres, que cada modelo respeta en todos los chats
- **Memoria** en tres partes, cada una con su interruptor: [Resumen de la Memoria, De los Chats y Memoria del Proyecto](docs/es/features.md#memory)
- **Proyectos**: [entornos Local, Git Worktree, SSH y WSL](docs/es/git.md#environments-local-git-worktree-ssh-and-wsl), [Git y GitHub](docs/es/git.md#git-and-github-branches-pull-requests-issues-actions-and-pr-watch) con pull requests, incidencias, Acciones y Seguimiento de PR, y [notas de Obsidian](docs/es/features.md#obsidian-notes)
- **Cuidadosa de forma predeterminada**: [los archivos Markdown del proyecto leídos primero](docs/es/agents.md#rules-files), [su propia rama, todas las pruebas, una pregunta antes de un pull request y después el resultado de CI](docs/es/git.md#the-ais-own-branch-tests-and-pull-requests), [un temporizador mientras espera](docs/es/agents.md#waiting-with-a-timer) y [una traza de razonamiento en cada respuesta](docs/es/agents.md#the-reasoning-loop-and-its-trace), con cualquier modelo
- **Seguridad**: [ajustes de permisos, límites estrictos y el Sandbox](docs/es/permissions.md#permissions-hard-limits-the-sandbox-and-your-own-rules), [reglas de trabajo honesto](docs/es/agents.md#honest-work-no-cheating-on-tests-no-rewrites) (nada de hacer trampa en las pruebas) y [deshacer los cambios de archivos de la IA](docs/es/agents.md#undo-the-ais-file-changes)
- **Mientras esperas**: [Block Cascade](docs/es/features.md#what-it-does) en la app y en el [terminal](docs/es/cli.md#terminal-cli), y [ajedrez](docs/es/features.md#what-it-does) contra tu modelo con una revisión completa de la partida
- **En tu teléfono**: [Comedy Chat](docs/es/install.md#comedy-chat-the-android-app), la aplicación de Android para chats, con una clave de API o los modelos de tu propio PC
- **En todas partes**: la app de escritorio, la versión para navegador y la [CLI de terminal](docs/es/cli.md#terminal-cli), en 10 idiomas, en Windows, macOS y Linux

Consulta [todas las funciones](docs/es/features.md#what-it-does).

### Documentación

| Página | Qué contiene |
| --- | --- |
| [Guía con imágenes](https://1-7x2.github.io/comedy-harness/docs/guide/es/) | Lo básico, paso a paso: mensajes, modelos, interruptores, menús, clic derecho, permisos |
| [Instalar e iniciar](docs/es/install.md) | Instalarla, iniciarla, la instalación y el desinstalador, pasar a otro dispositivo |
| [Funciones](docs/es/features.md) | Todo de un vistazo, chats, documentos, notas de Obsidian, atajos |
| [Agentes y modos](docs/es/agents.md) | Modos, agentes ayudantes, automatizaciones, herramientas y guías bajo demanda, reglas de trabajo honesto |
| [Modelos y proveedores](docs/es/models.md) | Proveedores, servidores de modelos locales, precios, llamadas a herramientas con modelos pequeños |
| [Herramientas integradas](docs/es/tools.md) | REA, CodeGraph, MCP, la pestaña Navegador, el uso de la computadora, el estudio multimedia y más |
| [Plugins ocultos](docs/es/plugins.md) | Visión, selector de color, fotogramas de vídeo, oído, juegos de palabras y chistes |
| [Entornos, Git y GitHub](docs/es/git.md) | Local, Git Worktree, SSH, WSL, pull requests, incidencias, Acciones, Seguimiento de PR |
| [Permisos y seguridad](docs/es/permissions.md) | Ajustes predefinidos, límites estrictos, el Sandbox, confiar en una carpeta |
| [CLI de terminal y comandos](docs/es/cli.md) | La CLI, los comandos de barra, `!command`, traspaso y exportación |
| [Comandos de barra](docs/es/commands.md) | Todos los comandos `/` y dónde funciona cada uno |
| [Hooks, extensiones y almacenamiento](docs/es/extend.md) | Hooks, extensiones, webhooks, canales, almacenamiento y trazas |
| [Novedades e historia](docs/es/changelog.md) | Las rondas más recientes, cómo se construyó |

### Contribuir

Los informes de errores y las ideas son bienvenidos en [Issues](https://github.com/1-7x2/comedy-harness/issues). Antes de abrir un pull request, lee la [guía para contribuir](CONTRIBUTING.md). Para informar de un problema de seguridad, consulta la [política de seguridad](SECURITY.md).

### Licencia

Comedy Harness tiene [licencia MIT](LICENSE). Las bibliotecas incluidas en `public/vendor/` conservan sus propias licencias, que se enumeran en [LICENSES.txt](public/vendor/LICENSES.txt).
