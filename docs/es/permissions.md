<p align="center">
  <a href="../zh-CN/permissions.md">中文（简体）</a> |
  <a href="../en/permissions.md">English</a> |
  <a href="../fr/permissions.md">Français</a> |
  <a href="../de/permissions.md">Deutsch</a> |
  <a href="../id/permissions.md">Bahasa Indonesia</a> |
  <a href="../ja/permissions.md">日本語</a> |
  <a href="../ko/permissions.md">한국어</a> |
  <a href="../pt/permissions.md">Português</a> |
  <a href="../ru/permissions.md">Русский</a> |
  <a href="../es/permissions.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Permisos y seguridad

Lo que la IA puede hacer sin preguntar, los límites estrictos del servidor, el Sandbox, tus propias reglas, confiar en una carpeta de proyecto y la seguridad propia de la app de escritorio.

**Contenido:** [Permisos: límites estrictos, el Sandbox y tus propias reglas](#permissions-hard-limits-the-sandbox-and-your-own-rules) · [Confiar en una carpeta de proyecto](#trusting-a-project-folder) · [Aprobar desde tu teléfono](#approve-from-your-phone) · [Seguridad de la app de escritorio](#desktop-app)

<a id="permissions-hard-limits-the-sandbox-and-your-own-rules"></a>

## Permisos: límites estrictos, el Sandbox y tus propias reglas

Las tarjetas de aprobación preguntan antes de que se ejecute una herramienta; estos límites se mantienen pase lo que pase con lo pedido o aprobado, en el servidor, tanto para la app como para los ayudantes, las automatizaciones, la pestaña Terminales y la CLI (`lib/accessrules.js` `toolLimits`, `public/permrules.js`):

- **Lo que se queda dentro de Comedy Harness no pregunta a nadie**, porque no cambia nada en tu PC: su pestaña Navegador, su memoria, sus automatizaciones (solo borrar una pregunta), los ayudantes, el código en la caja cerrada y una imagen, un sonido o un documento nuevo en su propia carpeta. **Preguntar Siempre** sí pregunta. Lo que siempre pregunta, elijas lo que elijas: una herramienta hecha por una IA, comprar, enviar o borrar en un sitio web, cambiar la configuración, eliminar un chat, y las descargas. La IA nunca cambia los permisos, el sandbox, las claves ni las direcciones de servidores, ni siquiera con tu permiso.
- **Reglas de Permisos** (botón de Permisos → Listas Permitidas y Bloqueadas, para todo o por proyecto), una por línea: `deny read_file(**/.env)`, `deny edit_file(src/legacy/**)`, `ask run_command(git push*)` (pregunta incluso en Turbo), `allow run_command(npm test)` (se ejecuta sin preguntar), `deny web_fetch(domain:example.com)`, `ask mcp_github_*`. El patrón se compara con el comando, la ruta del archivo (relativa al proyecto, o completa), la dirección o la búsqueda, según la herramienta. Denegar gana a preguntar, y preguntar a permitir; las descargas siguen preguntando, y un permiso nunca levanta el Sandbox ni la lista de bloqueo.
- **La lista de comandos bloqueados siempre bloquea**, estén aprobados o no, y compara frases completas: `format` detiene `format D:` pero no `git log --format` ni `Format-Table`.
- **El Sandbox ahora es de verdad** (antes se comportaba exactamente como Workspace). Los archivos fuera de la carpeta de trabajo ni se leen ni se escriben (las carpetas que agregaste al chat sí se pueden leer); los comandos no pueden nombrar rutas fuera de ella (Windows y los programas instalados no hay problema), salir de ella con `..`, llegar a la carpeta personal, ejecutarse como administrador, ni cambiar el registro, los servicios, las tareas programadas, el firewall o Windows Defender; y se ejecutan sin las claves de API, los tokens y las contraseñas del entorno de Comedy Harness. Los archivos que parecen secretos (`.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json`…; `.env.example` y las claves públicas no hay problema) la IA ni los lee ni los escribe en este ajuste predefinido. La Guardia de Descargas sigue preguntando.
- **El propio sandbox del sistema operativo, además** (Configuración → Permisos → Sandbox del Sistema Operativo; `lib/sandbox.js`). En Windows, los comandos del ajuste Sandbox se ejecutan como un usuario local aparte, `ComedySandbox`, con pocos derechos: solo llega a las carpetas de proyecto que se le dieron, se le niegan los archivos secretos del proyecto y no puede leer tus propios archivos. Crearlo necesita derechos de administrador una vez (**Configurar (administrador)**: respondes al aviso UAC de Windows; su contraseña aleatoria se sella con DPAPI), lo que también activa el sandbox del sistema operativo (Quitar lo desactiva); un aviso bajo el ajuste dice qué cambia cuando está activado, y **Probar** comprueba que un comando dentro de él no puede leer tu carpeta personal. En PowerShell el proyecto aparece como la unidad `ComedyWork:\` (PowerShell, como ese usuario, no puede ver las carpetas por encima del proyecto, que son tuyas). No bloquea la red en Windows. En Linux es bubblewrap (el sistema en solo lectura, la carpeta personal oculta salvo cadenas de herramientas como nvm o cargo, solo el proyecto con escritura, los archivos secretos ocultos, sin red cuando Internet está desactivado); en macOS, sandbox-exec con el mismo perfil. `comedy sandbox install|uninstall|test` hace lo mismo en la terminal.
- **Secretos en los Comandos** fuera del ajuste Sandbox (Configuración → Permisos): se transmiten (lo predeterminado), se enmascaran (la variable existe, pero su valor es un marcador) o se quitan. Se deja fuera a propósito un proxy que vuelva a poner los valores enmascarados en los sitios elegidos: para HTTPS necesitaría un certificado raíz en el que confíen todos los programas (un cambio del sistema), y permitiría a Comedy Harness leer todo su tráfico.
- **Internet desactivado de verdad está desactivado** para las herramientas web de la IA (el servidor también las rechaza), y **Algunos Sitios** pregunta por cualquier otro sitio.
- **Las herramientas web de la IA nunca abren el propio Comedy Harness** (su API ejecuta comandos y guarda tus chats), ni direcciones de enlace local o de metadatos de la nube, tampoco a través de redirecciones. Los servidores locales que inició la IA (`localhost:3000`) sí se abren. Cada llamada a la API necesita el encabezado propio de la app, también las de lectura, así que una página o un programa que solo conozca la dirección no puede leer los chats.
- **Se detectan más descargas**: `irm`/`Invoke-RestMethod`, `WebClient.DownloadFile`, `certutil -urlcache`, cualquier cosa canalizada a un shell (`curl … | sh`, `irm … | iex`), `uvx`/`pipx`/`Install-Module`, y un script `.js`/`.py`/`.sh` que instala paquetes o guarda algo que descargó.

<a id="trusting-a-project-folder"></a>

## Confiar en una carpeta de proyecto

La configuración propia de una carpeta (servidores de `.mcp.json`, `.comedy/hooks.json`, extensiones del proyecto, las líneas `!command` de una habilidad, `.comedy/launch.json`, reglas del proyecto) puede ejecutar comandos en tu PC, así que no se carga hasta que confías en la carpeta (`lib/trust.js`). Una carpeta de tu lista de Proyectos, o una cuyos elementos ya aprobaste, cuenta como de confianza.

- **Cuatro estados:** de confianza (se guarda en `trust.json` en la carpeta de datos), de sesión (hasta que se reinicie), restringida (solo lectura: sin configuración del proyecto, sin escritura de archivos ni comandos en esa carpeta) y sin confianza (aún sin decidir).
- **CLI de terminal:** la primera vez que abres una carpeta desconocida, enumera lo que contiene y pregunta `[y]es permanently / [s]ession only / [r]estricted read-only`. `--trust` dice que sí desde el principio. `comedy trust [path]` da confianza a una carpeta, y `comedy trust list`, `status`, `session`, `restrict` y `revoke` (cada uno con una ruta opcional) administran la lista.
- **Servidor:** `GET /api/trust?workspace=<folder>` dice si la carpeta tiene `needsPrompt`, y `POST /api/trust` (`workspace`, `state` o `action: "revoke"`) lo establece.
- **App:** el primer mensaje en una carpeta así pregunta: **Confiar de Forma Permanente**, **Confiar Hasta Que Se Cierre la App** o **Restringida (solo lectura)**. Configuración → Permisos → **Carpetas de Confianza…** las enumera con **Revocar la Confianza**.
- **Claves guardadas.** `GET /api/keyring/status` dice si las claves se pueden sellar en este sistema; si no, trae un `warning` (por ejemplo, con `COMEDY_PLAIN_KEYS=1` las claves quedan en texto plano en `settings.json`), que Configuración → Modelos y Claves muestra.

<a id="approve-from-your-phone"></a>

## Aprobar desde tu teléfono

Desactivado de forma predeterminada (Configuración → Permisos → **Aprobar Desde Tu Teléfono**); al activarlo se abre un puerto en tu red doméstica (`lib/phone.js`, `lib/phonealerts.js`). Sin cuenta, y nada pasa por internet.

- **Empareja una vez:** escanea el código QR, o abre la dirección en el teléfono y escribe el código de 6 dígitos. Mientras está abierta, la página muestra las peticiones de la IA con **Permitir** y **Denegar**, y el chat del que vienen. Las preguntas que te hace la IA se quedan en la app. Si emparejas el mismo teléfono otra vez, sigue habiendo una sola entrada; puedes cambiarle el nombre en Configuración, y **Olvidar Este Emparejamiento** en el teléfono también lo quita de la lista de tu PC.
- **Notificaciones (Android):** un navegador no puede mostrar notificaciones desde una red doméstica, así que lo hace la app gratuita y de código abierto [ntfy](https://ntfy.sh), sin cuenta. La página del teléfono tiene los dos pasos: instálala y pulsa **Conectar ntfy**. Desde entonces, cada petición es una notificación con **Permitir** y **Denegar**, enviada directamente de tu PC al teléfono, y desaparece en cuanto se responde en cualquier sitio.
- **Si no llega ninguna:** Configuración muestra para cada teléfono si las notificaciones están activadas, y la página del teléfono puede enviar una de prueba. Deja que ntfy funcione en segundo plano (algunos teléfonos duermen las apps) y pulsa **Conectar ntfy** otra vez si tu PC tiene una dirección nueva.
- **En iPhone y iPad**, ntfy no puede recibir notificaciones directamente de un PC, así que las peticiones solo se ven mientras la página está abierta.
- **Solo en la misma Wi-Fi**, salvo que uses una app de red privada como Tailscale. La conexión es HTTP sin cifrar: úsala en casa, no en una Wi-Fi pública.
- **Comedy Chat en Tu Teléfono** es un interruptor aparte, con sus propios códigos: deja que la [aplicación de Android](install.md#comedy-chat-the-android-app) use los modelos de tu PC, y nada más. Un teléfono emparejado para una de las dos cosas no puede hacer la otra.

<a id="desktop-app"></a>

## Seguridad de la app de escritorio

- La página habla con la ventana a través de un pequeño puente de preload (`electron/preload.cjs`: los botones de la ventana, el selector de carpetas), comprobado para que venga de la propia página de la app; antes enviaba mensajes de consola en los que también podía escribir cualquier marco de la página.
- Una Content-Security-Policy: scripts solo del propio Comedy Harness, nada que se descargue de otros sitios ni se envíe a ellos, sin plugins. Los artefactos HTML y las MCP Apps se abren desde el esquema propio `comedy-art://` de la app en la app de escritorio (la dirección de vista previa en un navegador), otro origen con su propia política estricta.
- La ventana oculta que abre páginas para la IA tiene su propia sesión en memoria (nada del almacenamiento de la app, las cookies desaparecen al cerrar), no puede abrir la dirección de Comedy Harness y no tiene cámara, micrófono ni ubicación.
- **El selector de carpetas propio de Windows** en la app de escritorio.
- **Notificaciones**: cuando una respuesta termina o necesita tu OK mientras la ventana está en segundo plano (Configuración → General las desactiva).
- Las tareas en segundo plano que inició la IA (servidores de desarrollo, vigilantes) se detienen cuando Comedy Harness se cierra; antes seguían en marcha y retenían sus puertos.

---

← [Entornos, Git y GitHub](git.md) · [Todas las páginas](README.md) · [CLI de terminal y comandos](cli.md) →
