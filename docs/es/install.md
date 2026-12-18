<p align="center">
  <a href="../zh-CN/install.md">中文（简体）</a> |
  <a href="../en/install.md">English</a> |
  <a href="../fr/install.md">Français</a> |
  <a href="../de/install.md">Deutsch</a> |
  <a href="../id/install.md">Bahasa Indonesia</a> |
  <a href="../ja/install.md">日本語</a> |
  <a href="../ko/install.md">한국어</a> |
  <a href="../pt/install.md">Português</a> |
  <a href="../ru/install.md">Русский</a> |
  <a href="../es/install.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Instalar e iniciar

Cómo iniciar Comedy Harness (app de escritorio, versión para navegador o terminal), compilarlo tú mismo, usar los instaladores y llevar tus chats a otro dispositivo.

**En esta página:** [Iniciarlo](#start-it) · [La instalación y el desinstalador](#the-setup-and-the-uninstaller) · [Recompilar la app de escritorio](#rebuilding-the-desktop-app) · [Compilar y usar los instaladores](#building-and-using-the-installers) · [Pasar a otro dispositivo](#moving-to-another-device) · [Dónde se guarda cada cosa](#where-things-live)

<a id="start-it"></a>

## Iniciarlo

**App de escritorio (Windows):** abre `dist/Comedy Harness-win32-x64/Comedy Harness.exe`. Toda la carpeta `Comedy Harness-win32-x64` es portátil: cópiala donde quieras, o a una memoria USB, y ancla el `.exe` a Inicio o a la barra de tareas. No necesita Node.js.

**Un solo lanzador:** haz doble clic en **`Comedy Harness.cmd`**. Abre la app de escritorio si ya está compilada y, si no, la versión para navegador (`node server.js` en http://127.0.0.1:7777; solo necesita Node.js 20+).

**CLI de terminal (integrada):** haz clic en el botón `>_` en la parte inferior de la barra lateral o escribe `/cli` para abrirla en su propia ventana, trabajando con los mismos chats y la misma configuración que la app. Desde una terminal: `"Comedy Harness.cmd" cli` para el chat interactivo, o cualquier comando de la CLI como `"Comedy Harness.cmd" run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Enlaces en los prompts:** pega un enlace junto con tu pregunta (`https://site.org What is this?`) y el agente lo abre primero y responde a partir de la página, con cualquier modelo. Los enlaces que escribes se ponen rojos, como los enlaces de las respuestas, una vez que se confirma que apuntan a un sitio real.

**Actualizar:** cuando GitHub tiene una versión publicada más nueva que tu copia y todas sus comprobaciones están en verde, aparece un botón **Actualizar** a la izquierda del modo concentración (y el banner de la CLI dice `Update Now (run 'comedy upgrade' to update version)`). Los cambios de la rama `main` que aún no están en una versión publicada no muestran nada. El botón lleva la carpeta de código fuente a esa versión, recompila la app de escritorio y la vuelve a abrir. `update.bat` por sí solo actualiza los paquetes y recompila sin descargar cambios; `update.bat pull` descarga primero lo último de `main`.

**Después de actualizar**, Comedy Harness se vuelve a abrir solo, en Windows, macOS y Linux. Si la actualización falla, se abre la versión que tenías. Una copia instalada descarga la nueva versión, la comprueba, la pone en su sitio y se vuelve a abrir; una copia en la que no puede escribir (un paquete del sistema, un AppImage), o cuya carpeta también contiene otros archivos, te dice dónde está el archivo.

**Pantalla de carga:** mientras la app se abre, comprueba que tu configuración, chats, modelos, herramientas y conexión a internet estén y funcionen. **Omitir** (o Esc) la cierra al momento; desactívala en **Configuración → General**.

La app de escritorio y la versión para navegador guardan los chats en carpetas separadas (ver más abajo). Cuando la app de escritorio se inicia, incorpora los chats de la carpeta `data/` de la versión para navegador (gana la copia más reciente), así que los chats creados en cualquiera de las dos aparecen en la app. Los chats se guardan mientras una respuesta todavía se está transmitiendo y otra vez al cerrar la ventana, así que un fallo o un cierre repentino pierde como mucho un par de segundos. Un chat que se cerró en medio de una respuesta lo indica cuando lo vuelves a abrir («Esta respuesta se detuvo al cerrarse Comedy Harness. Envía “continúa” para que siga.»).

<a id="the-setup-and-the-uninstaller"></a>

## La instalación y el desinstalador

La instalación de Windows, la app de macOS abierta desde su imagen de disco y, en Linux, **Comedy Harness Setup** del archivo comprimido (o su `install.sh`) abren la misma ventana de instalación (`electron/setupmode.js`, `lib/setup/`). Pregunta tu idioma y la carpeta, y luego muestra una lista para marcar: **Ollama**, **Obsidian**, **Git** y **GitHub CLI**. Cada uno viene de la versión oficial de su creador y se comprueba con el SHA-256 que GitHub indica (en Windows, también la firma del editor) antes de ejecutarse; lo que ya está en el PC aparece marcado. Las herramientas propias de Comedy Harness siempre vienen también, a su carpeta de datos, para que luego no falte nada: Node.js cuando el PC no tiene uno lo bastante nuevo, CodeGraph, RTK, y los servidores de lenguaje y formateadores. REA no está en la lista: la app instala REA por sí sola la primera vez que se abre.

Después vienen las guías de Ollama (iniciarlo, descargar un modelo, hablar con él en una terminal), Obsidian (una bóveda, carpetas, notas, Markdown) y GitHub (una cuenta, `gh auth login`, `gh auth setup-git`, tu nombre y tu correo), con los pasos para Windows, macOS y Linux. **Configuración → General → Guía de configuración…** abre otra guía, dentro de la app: cómo usar Ollama, Obsidian y GitHub en Comedy Harness (dónde hacer clic, y preguntas para probar que van directas al cuadro de mensaje), con un botón **Instalar** para un programa que aún no está en el PC. Una copia que no pasó por la instalación (un zip portátil, el `.deb`) muestra esa guía al abrirse por primera vez. La instalación también puede poner los comandos `comedy` y `gh` en tu terminal, y una app instalada guarda una copia sencilla de su código en su carpeta de datos, para que el CLI de la terminal y las conexiones con los IDE funcionen sin la carpeta del código fuente.

**Desinstalar** (Aplicaciones instaladas, o **Configuración → General → Desinstalar Comedy Harness…**) abre la ventana del desinstalador. Quita todo lo que Comedy Harness puso en el PC: la carpeta de la app, el archivo de instalación con el que se instaló, los programas que descargó, sus cachés, los accesos directos y la entrada en Aplicaciones instaladas, el inicio con la sesión, los enlaces `comedy://`, sus conexiones en los IDE y navegadores, y el comando `comedy`. Lo que no se puede recuperar una vez borrado se conserva, salvo que lo desmarques: tus chats, tu configuración y tus claves, los archivos que la IA hizo para ti, tus propias habilidades y reglas en `~/.comedy`, y el trabajo sin terminar en sus copias worktree de Git. Los programas que instaló la instalación (Ollama con sus modelos, Obsidian, Git) solo se van si los marcas; tus bóvedas de Obsidian y tus proyectos nunca se tocan. La carpeta de la propia app desaparece un momento después de cerrar la ventana. La desinstalación silenciosa conserva todo lo que no se puede recuperar: `"<dir>\Comedy Harness.exe" --uninstall --silent` (una instalación más antigua también tiene `"<dir>\uninstall.cmd" /S`).

<a id="rebuilding-the-desktop-app"></a>

## Recompilar la app de escritorio

```bash
npm install
npm run icon
npm run package
```

`npm install` descarga Electron (unos 110 MB) y Electron Packager. La versión para navegador no necesita ninguno de los dos. Ejecuta `npm run app` para iniciar la app de escritorio desde el código fuente sin empaquetarla.

`npm run package` también configura los fusibles de Electron de la app (`scripts/fuses.mjs`: no se puede ejecutar como Node simple, no admite `NODE_OPTIONS` ni opciones del inspector, las cookies van cifradas y la app solo se carga desde su `app.asar`). `npm run package:linux` compila la app de Linux en cualquier PC. `npm run package:mac` necesita una Mac, o Windows con el modo de desarrollador o permisos de administrador (la app de macOS contiene enlaces simbólicos, y Windows solo permite crearlos en esos casos).

<a id="building-and-using-the-installers"></a>

## Compilar y usar los instaladores

Cada sistema operativo tiene un script instalador independiente y opcional en `scripts/installer/` que solo usa herramientas que ya trae el sistema (sin descargar NSIS, WiX, Inno Setup ni `appimagetool`). Toman una carpeta de la app ya empaquetada (`--app <dir>`, `--out <dir>`) y nunca ejecutan `electron-packager` por su cuenta.

- **Windows:** `npm run installer` compila `dist/Comedy Harness Setup <version>.exe`: un pequeño programa de instalación con el icono y la versión de la app, compilado con el compilador de C# que viene con Windows (.NET Framework 4), seguido de la app empaquetada en un solo zip. Al abrirlo, descomprime la app en una carpeta temporal tras una pequeña ventana con el icono de la app y abre desde allí la ventana de instalación. Esa ventana coloca la app por sí misma en `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, sin scripts ni aviso de administrador), con un acceso directo en el menú Inicio (y, si quieres, en el Escritorio) y una entrada en **Aplicaciones instaladas**. Ejecutar una instalación más nueva sobre una existente la actualiza en su sitio, y cada inicio de la app mantiene al día la versión en Aplicaciones instaladas, también después de **Actualizar Ahora**. Para ejecuciones silenciosas o con scripts: `"Comedy Harness Setup <version>.exe" /S` (donde estaba instalada, o si no en la carpeta predeterminada), con `/D=<dir>` y `/DESKTOP` o `/NODESKTOP`; `/Q` también funciona. La desinstalación silenciosa es `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (ejecútalo en macOS) compila `dist/Comedy Harness-<version>-x64.dmg` y `dist/Comedy Harness-<version>-arm64.dmg` con `hdiutil`, que contienen `Comedy Harness.app` y un enlace a `/Applications`. Abre el `.dmg` y arrastra la app a Aplicaciones. La app y la imagen de disco muestran el icono de la app (`build/icon.icns`, que crea `npm run icon`); antes, la app de Mac tenía el icono de Electron.
- **Linux:** `npm run installer:linux` (ejecútalo en Linux) compila un `.deb` para Debian/Ubuntu (`dpkg-deb`: se instala en `/opt/comedy-harness/`, con un lanzador `/usr/bin/comedy-harness` que desactiva los volcados de memoria mediante `ulimit`, una entrada `.desktop`, un icono hicolor y un script `postinst` que pone `chrome-sandbox` en `root:4755`) y un `.tar.gz` por usuario con `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, iconos; no hace falta root; en Ubuntu 24.04+ consulta la nota sobre `chrome-sandbox` que imprime `install.sh`). En el `.tar.gz`, un doble clic en **Comedy Harness Setup** abre la ventana de instalación, sin terminal. El `.deb` lleva datos AppStream (`/usr/share/metainfo`), así el instalador de software en el que se abre muestra la app con su nombre y su icono. No se compila AppImage porque necesita descargar `appimagetool`.
- **Actualizaciones:** GitHub Releases publica tanto los archivos `.zip` portátiles (que prefiere el actualizador integrado) como los instaladores anteriores, junto con `SHA256SUMS`.

<a id="moving-to-another-device"></a>

## Pasar a otro dispositivo

1. **⇅ Importar / Exportar → Exportar → Todos los Chats** guarda `comedy-harness-export-YYYY-MM-DD.json`.
2. Copia ese archivo al otro dispositivo (USB, correo, nube…).
3. En el otro dispositivo: **⇅ Importar / Exportar → Importar** y suelta el archivo.

Importar nunca borra nada. Si un chat existe en los dos dispositivos, gana la copia más reciente. Si la carpeta de trabajo de un chat no existe en el dispositivo nuevo, el chip de la carpeta se pone amarillo; haz clic en él para elegir otra carpeta.

<a id="where-things-live"></a>

## Dónde se guarda cada cosa

- **App de escritorio:** `%APPDATA%\Comedy Harness\data\`
- **Versión para navegador:** `data/` junto a `server.js`

Cada carpeta de datos contiene:

- `sessions/*.json`: un archivo por chat (los de la app y los de la CLI de terminal)
- `checkpoints/<chat>/`: copias de los archivos antes de que la IA los cambiara (para Revertir y `/rewind`)
- `settings.json`: la configuración, incluidas tus claves API (se quedan en esta computadora, cifradas con tu cuenta de Windows). Las claves únicas de DeepSeek más antiguas se pasan automáticamente a la nueva lista de claves

La ventana de la app de escritorio sigue funcionando en otro puerto si el 7778 está ocupado. Sus herramientas de desarrollo se abren con F12, y Ctrl+R la recarga.

Define `COMEDY_DATA` para guardar los datos en otro lugar, o `COMEDY_PORT` para cambiar el puerto.

---

[Todas las páginas](README.md) · [Funciones](features.md) →
