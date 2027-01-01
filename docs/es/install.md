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

Cómo instalar e iniciar Comedy Harness (app de escritorio, versión para navegador o terminal), qué hacen la instalación y el desinstalador, y cómo llevar tus chats a otro dispositivo.

**Contenido:** [Instalarlo](#install-it) · [Iniciarlo](#start-it) · [La instalación y el desinstalador](#the-setup-and-the-uninstaller) · [Compilar y usar los instaladores](#building-and-using-the-installers) · [Comedy Chat, la aplicación de Android](#comedy-chat-the-android-app) · [Pasar a otro dispositivo](#moving-to-another-device) · [Dónde se guarda cada cosa](#where-things-live)

<a id="install-it"></a>

## Instalarlo

**Windows**, en PowerShell:

```powershell
irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
```

**macOS** y **Linux**, en una terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
```

Descarga el instalador de la versión más reciente, lo comprueba con su SHA-256 y lo abre. Ejecútalo de nuevo cuando quieras para tener la última versión: tus chats y tu configuración se conservan. Los archivos de cada versión, también los portátiles, están además en [Releases](https://github.com/1-7x2/comedy-harness/releases/latest).

<a id="start-it"></a>

## Iniciarlo

**App de escritorio:** abre **Comedy Harness** desde el menú Inicio o el escritorio (Windows), desde Aplicaciones (macOS) o desde tus aplicaciones (Linux). El zip portátil no necesita instalación: descomprímelo donde quieras, o en una memoria USB, y abre `Comedy Harness.exe`.

**Versión para navegador:** escribe `comedy serve` en una terminal y abre http://127.0.0.1:7777. Trabaja con los mismos chats y la misma configuración que la app. Si Windows se queda con ese puerto, toma uno libre, y la terminal muestra la dirección.

**CLI de terminal (integrada):** haz clic en el botón `>_` en la parte inferior de la barra lateral o escribe `/cli` para abrirla en su propia ventana, trabajando con los mismos chats y la misma configuración que la app. Desde una terminal: `comedy` para el chat interactivo, o cualquier comando de la CLI como `comedy run "prompt"`, `projects`, `skills`, `fetch <url>`, `rea <file>`, `serve`, `--help`.

**Enlaces en los prompts:** pega un enlace junto con tu pregunta (`https://site.org What is this?`) y el agente lo abre primero y responde a partir de la página, con cualquier modelo. Los enlaces que escribes se ponen rojos, como los enlaces de las respuestas, una vez que se confirma que apuntan a un sitio real.

**Actualizar:** cuando GitHub tiene una versión publicada más nueva que tu copia y todas sus comprobaciones están en verde, aparece un botón **Actualizar** a la izquierda del modo concentración (y el banner de la CLI dice `Update Now (run 'comedy upgrade' to update version)`). Los cambios de la rama `main` que aún no están en una versión publicada no muestran nada.

**Después de actualizar**, Comedy Harness se vuelve a abrir solo, en Windows, macOS y Linux. Una ventana pequeña muestra qué está haciendo hasta que la app se abre de nuevo. Si la actualización falla, se abre la versión que tenías. Una copia instalada descarga la nueva versión, la comprueba, la pone en su sitio y se vuelve a abrir; una copia en la que no puede escribir (un paquete del sistema, un AppImage), o cuya carpeta también contiene otros archivos, te dice dónde está el archivo.

**Desde la carpeta del código:** en Windows, `update.bat` cierra Comedy Harness y compila la app con el código de la carpeta. Ejecuta antes `git pull`, o usa `update.bat pull` para hacer las dos cosas. Si Comedy Harness también está instalado en tu PC, la copia instalada recibe igualmente la nueva compilación, así que el menú Inicio abre la misma versión. La copia instalada se queda como está cuando es más nueva, cuando está abierta o cuando la carpeta está en una rama que no es `main`. En macOS y Linux, compila la app con `npm run package:mac` o `npm run package:linux` y luego ejecuta `node scripts/installer/installed.mjs` para actualizar la copia instalada.

**Pantalla de carga:** mientras la app se abre, comprueba que tu configuración, chats, modelos, herramientas y conexión a internet estén y funcionen. **Omitir** (o Esc) la cierra al momento; desactívala en **Configuración → General**.

La app, la terminal y la versión para navegador comparten una carpeta para los chats y la configuración (ver más abajo), así que un chat creado en una aparece en las demás. Los chats se guardan mientras una respuesta todavía se está transmitiendo y otra vez al cerrar la ventana, así que un fallo o un cierre repentino pierde como mucho un par de segundos. Un chat que se cerró en medio de una respuesta lo indica cuando lo vuelves a abrir (“Esta respuesta se detuvo al cerrarse Comedy Harness. Envía “continúa” para que siga.”).

<a id="the-setup-and-the-uninstaller"></a>

## La instalación y el desinstalador

La instalación de Windows, la app de macOS abierta desde su imagen de disco y, en Linux, **Comedy Harness Setup** del archivo comprimido (o su `install.sh`) abren la misma ventana de instalación (`electron/setupmode.js`, `lib/setup/`). Pregunta tu idioma y la carpeta, y luego muestra una lista para marcar: **Ollama**, **Obsidian**, **Git** y **GitHub CLI**. Cada uno viene de la versión oficial de su creador y se comprueba con el SHA-256 que GitHub indica (en Windows, también la firma del editor) antes de ejecutarse; lo que ya está en el PC aparece marcado. Las herramientas propias de Comedy Harness siempre vienen también, a su carpeta de datos, para que luego no falte nada: Node.js cuando el PC no tiene uno lo bastante nuevo, CodeGraph, RTK, y los servidores de lenguaje y formateadores. REA no está en la lista: la app instala REA por sí sola la primera vez que se abre.

Después vienen las guías de Ollama (iniciarlo, descargar un modelo, hablar con él en una terminal), Obsidian (una bóveda, carpetas, notas, Markdown) y GitHub (una cuenta, `gh auth login`, `gh auth setup-git`, tu nombre y tu correo), con los pasos para Windows, macOS y Linux. **Configuración → General → Guía de Configuración…** abre otra guía, dentro de la app: cómo usar Ollama, Obsidian y GitHub en Comedy Harness (dónde hacer clic, y preguntas para probar que van directas al cuadro de mensaje), con un botón **Instalar** para un programa que aún no está en el PC. Una copia que no pasó por la instalación (un zip portátil, el `.deb`) muestra esa guía al abrirse por primera vez. La instalación también puede poner los comandos `comedy` y `gh` en tu terminal, y una app instalada guarda una copia sencilla de su código en su carpeta de datos, para que el CLI de la terminal y las conexiones con los IDE funcionen sin la carpeta del código fuente.

**Desinstalar** (Aplicaciones instaladas, o **Configuración → General → Desinstalar Comedy Harness…**) abre la ventana del desinstalador. Quita todo lo que Comedy Harness puso en el PC: la carpeta de la app, el archivo de instalación con el que se instaló, los programas que descargó, sus cachés, los accesos directos y la entrada en Aplicaciones instaladas, el inicio con la sesión, los enlaces `comedy://`, sus conexiones en los IDE y navegadores, y el comando `comedy`. Lo que no se puede recuperar una vez eliminado se conserva, salvo que lo desmarques: tus chats, tu configuración y tus claves, los archivos que la IA hizo para ti, tus propias habilidades y reglas en `~/.comedy`, y el trabajo sin terminar en sus copias worktree de Git. Los programas que instaló la instalación (Ollama con sus modelos, Obsidian, Git) solo se van si los marcas; tus bóvedas de Obsidian y tus proyectos nunca se tocan. La carpeta de la propia app desaparece un momento después de cerrar la ventana. La desinstalación silenciosa conserva todo lo que no se puede recuperar: `"<dir>\Comedy Harness.exe" --uninstall --silent` (una instalación más antigua también tiene `"<dir>\uninstall.cmd" /S`).

<a id="building-and-using-the-installers"></a>

## Compilar y usar los instaladores

Cada sistema operativo tiene un script instalador independiente y opcional en `scripts/installer/` que solo usa herramientas que ya trae el sistema (sin descargar NSIS, WiX, Inno Setup ni `appimagetool`). Toman una carpeta de la app ya empaquetada (`--app <dir>`, `--out <dir>`) y nunca ejecutan `electron-packager` por su cuenta.

- **Windows:** `npm run installer` compila `dist/comedy-harness-<version>-windows-x64.exe`: un pequeño programa de instalación con el icono y la versión de la app, compilado con el compilador de C# que viene con Windows (.NET Framework 4), seguido de la app empaquetada en un solo zip. Al abrirlo, descomprime la app en una carpeta temporal tras una pequeña ventana con el icono de la app y abre desde allí la ventana de instalación. Esa ventana coloca la app por sí misma en `%LOCALAPPDATA%\Programs\Comedy Harness` (`lib/setup/place.js`, sin scripts ni aviso de administrador), con un acceso directo en el menú Inicio (y, si quieres, en el Escritorio) y una entrada en **Aplicaciones instaladas**. Ejecutar una instalación más nueva sobre una existente la actualiza en su sitio, y cada inicio de la app mantiene al día la versión en Aplicaciones instaladas, también después de **Actualizar Ahora**. Para ejecuciones silenciosas o con scripts: `"comedy-harness-<version>-windows-x64.exe" /S` (donde estaba instalada, o si no en la carpeta predeterminada), con `/D=<dir>` y `/DESKTOP` o `/NODESKTOP`; `/Q` también funciona. La desinstalación silenciosa es `"<dir>\Comedy Harness.exe" --uninstall --silent`.
- **macOS:** `npm run installer:mac` (ejecútalo en macOS) compila `dist/comedy-harness-<version>-macos-x64.dmg` y `dist/comedy-harness-<version>-macos-arm64.dmg` con `hdiutil`, que contienen `Comedy Harness.app` y un enlace a `/Applications`. Abre el `.dmg` y arrastra la app a Aplicaciones. La app y la imagen de disco muestran el icono de la app (`build/icon.icns`, que crea `npm run icon`); antes, la app de Mac tenía el icono de Electron.
- **Linux:** `npm run installer:linux` (ejecútalo en Linux) compila un `.deb` para Debian/Ubuntu (`dpkg-deb`: se instala en `/opt/comedy-harness/`, con un lanzador `/usr/bin/comedy-harness` que desactiva los volcados de memoria mediante `ulimit`, una entrada `.desktop`, un icono hicolor y un script `postinst` que pone `chrome-sandbox` en `root:4755`) y un `.tar.gz` por usuario con `install.sh` / `uninstall.sh` (`~/.local/opt/comedy-harness`, `~/.local/bin`, `~/.local/share/applications`, iconos; no hace falta root; en Ubuntu 24.04+ consulta la nota sobre `chrome-sandbox` que imprime `install.sh`). En el `.tar.gz`, un doble clic en **Comedy Harness Setup** abre la ventana de instalación, sin terminal. El `.deb` lleva datos AppStream (`/usr/share/metainfo`), así el instalador de software en el que se abre muestra la app con su nombre y su icono. No se compila AppImage porque necesita descargar `appimagetool`.
- **Actualizaciones:** GitHub Releases publica tanto los archivos `.zip` portátiles (que prefiere el actualizador integrado) como los instaladores anteriores, junto con `SHA256SUMS`.

<a id="comedy-chat-the-android-app"></a>

## Comedy Chat, la aplicación de Android

Comedy Chat es Comedy Harness en un teléfono, solo para chats (`android/`). `android/README.md` dice cómo se compila y cómo funciona.

- **Cómo conseguirla:** en el teléfono, abre [Releases](https://github.com/1-7x2/comedy-harness/releases/latest), descarga `comedy-chat-<version>-android.apk` y abre el archivo. Android pregunta una vez si tu navegador puede instalar aplicaciones, porque esta no viene de Play Store. Necesita Android 8 o posterior. Cuando hay una versión nueva, **Actualizar** aparece arriba en la aplicación (`lib/phoneupdate.js`): la aplicación la descarga y la comprueba, Android te pregunta y se instala sobre la anterior. La primera vez, Android también pregunta si Comedy Chat puede instalar aplicaciones. Tus chats se quedan.
- **Qué tiene:** el Modo Chat con una búsqueda web que corre en el propio teléfono, imágenes de la web, fotos, vídeos (fotograma a fotograma) y archivos que adjuntas, los archivos de Word, Excel y PowerPoint, las imágenes y los sonidos que hace la IA, Toque Personal, Memoria, ajedrez y los demás comandos para chats, en los mismos diez idiomas. Lo que necesita un PC no está: carpetas, comandos, uso de la computadora, el navegador, los demás modos y la creación de vídeos y 3D.
- **Modelos:** los modelos en la nube funcionan con una clave de API. Android bloquea la clave en el teléfono, y solo se envía a ese proveedor. Los modelos de tu PC funcionan por el mismo Wi-Fi, sin clave.
- **Conectar tu PC:** en el PC, activa Configuración → Permisos → **Comedy Chat en Tu Teléfono** (desactivado por defecto, `lib/phonemodels.js`). En el teléfono, abre Configuración → **Tu PC**, toca **Buscar Mi PC** y escribe el código de 6 dígitos, o escanea el código QR con la cámara. El teléfono puede entonces usar los modelos del PC y nada más: ni archivos, ni chats, ni comandos, y no puede descargar ni eliminar un modelo.
- **Fácil en un teléfono** (`public/phoneways.js`): toca el nombre de un chat para su menú, con **Buscar en Este Chat** y **Compartir…**, o **⋮** junto a un chat en la barra lateral. Un deslizamiento abre y cierra la barra lateral. La cámara está junto al **+**, y Compartir en cualquier otra app pone texto, enlaces, imágenes y archivos en el cuadro de mensaje. Lo que hace la IA tiene **Abrir**, **Guardar Como…** y **Compartir…** en su tarjeta.
- **Mientras lo usas:** el PC tiene que estar en marcha y con Comedy Harness abierto. La conexión es HTTP simple: úsala en casa, no en un Wi-Fi público. Una respuesta sigue mientras estás en otra app, y una notificación dice cuándo termina.
- **Tus datos van aparte:** los chats, la memoria y la configuración están solo en el teléfono, y quitar la aplicación los elimina. **Exportar Todo** los guarda antes en un archivo. **Importar Todo** abre ese archivo en otro teléfono o en Comedy Harness en un PC, y un archivo del PC se abre en el teléfono. Los archivos que muestran tus chats vienen en ambos sentidos.

<a id="moving-to-another-device"></a>

## Pasar a otro dispositivo

**Todo de una vez:** **Exportar Todo**, en la barra de arriba, guarda un solo archivo, `comedy-harness-everything-YYYY-MM-DD.zip`, con tu configuración y tu Toque Personal, la memoria, los chats con sus imágenes, `Documents\Comedy Harness`, los plugins y tus propios agentes y hooks. Si quieres, también lleva notas de una bóveda de Obsidian (tú eliges cuáles) y tus claves de API, protegidas con una contraseña. En el otro dispositivo, tenga el sistema que tenga, abre el archivo con **Importar Todo**.

No se reemplaza nada de lo que tienes allí: un archivo con el mismo nombre se pone junto al tuyo como “nombre (imported)”. Solo la configuración toma los valores del archivo, y una copia de la anterior queda en la carpeta de datos como `settings-before-import.json`. Las herramientas y los modelos descargados, los registros, las copias para deshacer, las carpetas de confianza y los teléfonos vinculados no están en el archivo. Importa solo un archivo que hiciste tú, porque puede traer cosas que ejecutan programas (hooks, automatizaciones, servidores MCP).

**Solo los chats:**

1. **⇅ Importar / Exportar → Exportar → Todos los Chats** guarda `comedy-harness-export-YYYY-MM-DD.json`.
2. Copia ese archivo al otro dispositivo (USB, correo, nube…).
3. En el otro dispositivo: **⇅ Importar / Exportar → Importar** y suelta el archivo.

Importar nunca elimina nada. Si un chat existe en los dos dispositivos, gana la copia más reciente. Si la carpeta de trabajo de un chat no existe en el dispositivo nuevo, el chip de la carpeta se pone amarillo; haz clic en él para elegir otra carpeta. Un chat guardado como HTML o Markdown se puede importar igual.

<a id="where-things-live"></a>

## Dónde se guarda cada cosa

- **Windows:** `%APPDATA%\Comedy Harness\data\`
- **macOS:** `~/Library/Application Support/Comedy Harness/data/`
- **Linux:** `~/.config/Comedy Harness/data/`

Cada carpeta de datos contiene:

- `sessions/*.json`: un archivo por chat (los de la app y los de la CLI de terminal)
- `checkpoints/<chat>/`: copias de los archivos antes de que la IA los cambiara (para Revertir y `/rewind`)
- `settings.json`: la configuración, incluidas tus claves de API (guardadas localmente, cifradas con tu cuenta de Windows). Las claves únicas de DeepSeek más antiguas se pasan automáticamente a la nueva lista de claves
- `logs/crash.log`: qué hizo fallar la app, la terminal o la versión para navegador, con la hora, la versión, el sistema y el lugar en el código. Aparece con el primer fallo, se quitan las claves y no se envía nada. **Configuración → General → Mostrar el Registro de Fallos** abre su carpeta. Comedy Agent tiene el suyo en `~/.comedy-agent/logs/`

La ventana de la app de escritorio sigue funcionando en otro puerto si el 7778 está ocupado. Sus herramientas de desarrollo se abren con F12, y Ctrl+R la recarga.

Define `COMEDY_DATA` para guardar los datos en otro lugar, o `COMEDY_PORT` para cambiar el puerto.

---

[Todas las páginas](README.md) · [Funciones](features.md) →
