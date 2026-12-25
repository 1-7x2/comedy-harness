<p align="center">
  <a href="../zh-CN/plugins.md">中文（简体）</a> |
  <a href="../en/plugins.md">English</a> |
  <a href="../fr/plugins.md">Français</a> |
  <a href="../de/plugins.md">Deutsch</a> |
  <a href="../id/plugins.md">Bahasa Indonesia</a> |
  <a href="../ja/plugins.md">日本語</a> |
  <a href="../ko/plugins.md">한국어</a> |
  <a href="../pt/plugins.md">Português</a> |
  <a href="../ru/plugins.md">Русский</a> |
  <a href="../es/plugins.md">Español</a>
</p>

[← Comedy Harness](../../README.es.md) · [Todas las páginas](README.md)

# Plugins ocultos

Plugins sin botón ni ajuste que funcionan con todos los modelos: visión integrada, el selector de color, fotogramas de vídeo, mirar un vídeo más de cerca, oído, y juegos de palabras y chistes.

**En esta página:** [Plugin oculto: visión integrada](#hidden-plugin-built-in-vision) · [Plugin oculto: el selector de color](#hidden-plugin-the-colour-picker) · [Plugins ocultos: fotogramas de vídeo y números de imagen](#hidden-plugins-video-frames-and-picture-numbers) · [Plugin oculto: mirar un vídeo más de cerca](#hidden-plugin-looking-closer-at-a-video) · [Plugin oculto: oído](#hidden-plugin-hearing) · [Plugins ocultos: juegos de palabras y chistes](#hidden-plugins-wordplay-and-jokes)

<a id="hidden-plugin-built-in-vision"></a>

## Plugin oculto: visión integrada

Funciona con todas las IA de Comedy Harness (modelos locales y en la nube, todos los modos, agentes ayudantes y la CLI de terminal), de dos maneras:

- **Modelos sin visión nativa:** adjuntas una imagen y el chip dice *Este modelo no admite imágenes. ¿Usar en su lugar la visión integrada de Comedy Harness? No será 100 % exacta.* Si dices que sí, Comedy Harness mide todas las imágenes de ese chat a partir de sus píxeles; el informe completo (con la imagen de color: una letra por zona que nombra su color, `R` rojo, `B` azul, `D` negro, `W` blanco…) viaja junto con la imagen. Las capturas de pantalla del navegador, de la vista previa, de e2e y de la pantalla también se miden para que los modelos ciegos puedan inspeccionarlas.
- **Modelos con visión nativa (doble fuente silenciosa):** se ejecuta en silencio en segundo plano, sin aviso ni tarjeta visible, y da al modelo tanto la imagen original como unas mediciones compactas exactas al píxel (dimensiones exactas, paleta hex/RGB exacta, divisiones de la maquetación, relleno y centrado del texto, relaciones de contraste WCAG, metadatos EXIF/PNG, OCR de varias pasadas con cajas en píxeles, tablas reconstruidas, y diferencias exactas de píxeles y de texto al comparar imágenes). Las capturas de pantalla de herramientas y del navegador también reciben mediciones complementarias silenciosas.

Cualquier modelo con herramientas (con visión o sin ella, en la app o en la CLI) también puede llamar a `look_at_image` sobre imágenes adjuntas o archivos de imagen para ampliar una `region` (`"x,y,width,height"`, `"x 300-400, y 200-228"`, `"0%,0%,50%,50%"`, `"top half"`, `"top 20%"`), ampliar automáticamente hasta el texto con `find_text`, leer los colores exactos en `points`, inspeccionar el relleno de la interfaz (`show: "layout"`) o comparar píxel a píxel dos imágenes (`compare` / `show: "diff"`).

Las mediciones se construyen con las herramientas de EveryInk portadas a JavaScript (`lib/vision/`, funciones integradas de Node más el decodificador de imágenes de Windows y un ayudante de OCR persistente y siempre caliente):

- detalles de la imagen, metadatos de DPI/PNG, luz, recorte de exposición, nitidez y profundidad de campo, EXIF (cámara, fecha, distancia focal, apertura, obturador, ISO, presencia de GPS);
- el fondo (el análisis de fondo de EveryInk y su “rethink”), la caja del sujeto principal y zonas espaciales de 3×3 para las fotos;
- divisiones estructurales de la maquetación (cabecera, barra lateral, pie) y áreas y formas (incluidas las píldoras y los marcos con borde) con el relleno interior exacto del texto y los desplazamientos de centrado;
- OCR de varias pasadas (Estándar, Pixel Boost, Modo oscuro por canal de color, Contraste local adaptativo, Garabato, Invertido, Binarizado) con una puntuación multilingüe que reconoce CJK, cirílico y código, cajas de línea, colores hex de primer plano y fondo, valoraciones de contraste WCAG y tablas de varias columnas reconstruidas;
- diferencia visual de píxeles y texto entre varias imágenes (% de similitud, cajas delimitadoras de los cambios con los colores antes→después, texto agregado, quitado o cambiado);
- paleta de colores refinada, la imagen de color (más abajo), una imagen ASCII de brillo bajo petición (`show: "ascii"`), contornos de Sobel, todo con reglas de píxeles, y los colores exactos en puntos (los del selector de color, más abajo).

**La imagen de color** (2026-12-09, idea del usuario): cada letra nombra por sí sola el color de su zona: `R` rojo, `O` naranja, `Y` amarillo, `G` verde, `T` turquesa/cian, `B` azul, `P` morado, `M` rosa/magenta, `C` marrón (chocolate, ya que `B` es azul), `W` blanco, `S` gris (plata, pizarra), `D` negro (oscuro). La minúscula es un tono más oscuro del mismo color (`b` azul marino, `r` rojo oscuro, `s` gris oscuro, `w` gris claro). Un detalle dibujado sobre el fondo (texto, una línea) gana su zona cuando la cubre en un 12 %, así que el texto negro sobre blanco se lee `WDWDW`. La leyenda da el hex propio de cada letra en esa imagen. *Lo que el modelo recibe como imagen*, en la tarjeta, muestra las letras sobre sus colores.

La visión integrada no puede reconocer qué es un objeto, una persona o un animal, y los informes para modelos ciegos lo dicen con claridad. Las preguntas sobre imágenes también reciben líneas de medición centradas colocadas justo al lado de la pregunta. Código: `lib/vision/`, `public/plugins/vision.js`. El lector de texto es el propio de Windows o de Apple; en Linux es Tesseract, cuando lo instalas (`sudo apt install tesseract-ocr`). En Linux, la terminal y la versión de navegador abren archivos JPEG y WebP con ImageMagick, GTK o ffmpeg, el que haya.

<a id="hidden-plugin-the-colour-picker"></a>

## Plugin oculto: el selector de color

Ningún modelo adivina un color a ojo: `pick_color` (todos los modelos, app y CLI, `lib/vision/pick.js`) lee los colores de los píxeles, primero HEX y RGB y todos los demás formatos con `formats: "all"` (RGB %, 0-1, HSL, HSV/HSB, HWB, CMYK, OKLCH, OKLab, CIE Lab/LCH, decimal, 0x, ARGB de Android/Flutter, SwiftUI, UIKit, Unity, xterm-256 y color verdadero, nombre CSS más cercano, contraste WCAG). Dale `points` (“x,y; x,y”), `find_text` (el color de un texto y sobre qué está), una `region`, o nada para obtener los roles de color de la imagen: fondo, superficies, hasta tres acentos, texto, lo que se dibuja sobre el acento, degradados y variables CSS listas para usar.

Se elimina la compresión, porque un JPEG convierte un color en muchos:
- un punto se mide sobre el área plana en la que está (una varita mágica desde el punto, sin cruzar nunca un borde), no sobre un solo píxel; la respuesta dice sobre qué está: un color exacto, ruido (cuántos tonos, a qué distancia), un degradado (en qué dirección), un detalle fino (el trazo, incluso desde un punto de su borde suavizado) o un borde (el lado al que pertenece y el otro lado);
- los colores de una imagen solo cuentan píxeles planos, y cada área pintada se mide por separado (una página y una tarjeta a dos pasos de distancia siguen siendo dos colores); los degradados y los detalles finos se encuentran aparte de las mezclas;
- un JPEG desplaza toda un área plana uno o dos pasos (medido: 2 con calidad 70, 3 con 35); las propias tablas de cuantización del archivo dicen cuánto, y un color de diseño (la paleta de Tailwind, los nombres CSS, el blanco y el negro puros) solo se toma dentro de esa distancia, con el valor medido al lado. En la imagen de prueba con calidad 70, el fondo, la tarjeta, el botón, el amarillo y el degradado volvieron como sus colores originales exactos;
- el texto fino en un JPEG conserva su luminosidad pero pierde el tinte para siempre (por debajo del propio redondeo del archivo), y la respuesta lo dice.

Un mensaje que pide hacer algo con los colores de una imagen (“haz una interfaz con los colores de esta imagen”, “buatkan website pakai warna gambar ini”, “この画像の色で作って”; 10 idiomas) o que pide un código de color hace que los colores se elijan antes de que el modelo empiece, en una nota oculta a su lado, de modo que los modelos que nunca llaman a herramientas también los usan. Código: `lib/vision/pick.js`, `public/plugins/colorpick.js`.

<a id="hidden-plugins-video-frames-and-picture-numbers"></a>

## Plugins ocultos: fotogramas de vídeo y números de imagen

- **Fotogramas de vídeo** (Configuración → General → *Mostrar los vídeos a la IA fotograma a fotograma (5 por segundo)*, activado de forma predeterminada): un vídeo adjunto se convierte en sus fotogramas, 5 por segundo (uno cada 0,2 s, 300 como máximo; un vídeo más largo se reparte a lo largo de toda su duración). Un fotograma que se ve igual que el conservado antes se envía una sola vez, y su etiqueta dice qué números de fotograma representa. Antes de cada petición, los fotogramas se disponen en unas pocas hojas de contactos (de 2×2 a 4×4, otras cuadrículas para vídeos altos y muy anchos), con la etiqueta de cada fotograma (`clip.mp4 #12 frame`) y su tiempo escritos debajo, de modo que un minuto de vídeo son un puñado de imágenes. La cantidad de hojas que recibe un modelo depende de su ventana de contexto; cuando no caben todos los fotogramas, recibe los fotogramas clave (el primero, el último, uno cada 5 s, los mayores cambios). En el chat, **N fotogramas** bajo el vídeo abre todos los fotogramas con su etiqueta. Con la opción desactivada, un vídeo da 8 fotogramas fijos, como antes. Su pista de sonido la mide el plugin de oído (más abajo).
- **Números de imagen**: las imágenes se numeran en el orden en que las adjuntas en un chat (**Imagen 1**, **Imagen 2**…), se muestran bajo cada imagen y se envían al modelo después de cada una. *“Hazlo como la imagen 1, ahora se parece a la imagen 2”*, *“usa las imágenes 4-9”*, *“la última imagen”*, *“fotograma 12”* y *“fotogramas 10-20”* se leen en los 10 idiomas de la app, y una nota oculta dice a qué imágenes o fotogramas se refieren (o que uno no existe). Una imagen conserva su número para siempre.

Ambos funcionan con todos los modelos que ven imágenes, locales y en la nube; Ollama, que no puede poner texto entre imágenes, recibe una nota que las enumera por orden. La CLI de terminal también numera las imágenes, pero no puede leer fotogramas de vídeo (allí no hay navegador). Código: `public/plugins/videoframes.js`, `public/plugins/imagetags.js`.

<a id="hidden-plugin-looking-closer-at-a-video"></a>

## Plugin oculto: mirar un vídeo más de cerca

Cinco fotogramas por segundo bastan para seguir lo que ocurre, pero no para leer un seguimiento de pila en una esquina ni para ver lo que pasó entre dos fotogramas. Mientras un chat tiene un vídeo, la IA recibe tres herramientas que vuelven a leer el vídeo, en la página de la app, a partir del propio archivo:

- **`inspect_frame`**: un fotograma a tamaño completo (los vídeos grandes, 2048 px como máximo), por su etiqueta (`frame: 12`) o un tiempo, o una región de él (`x 900-1280, y 620-720`, `top right quarter`, porcentajes), ampliada hasta 4× para poder leer el texto pequeño.
- **`scrub_clip`**: un tramo corto a de 6 a 30 fotogramas por segundo en una sola hoja, cada baldosa con su etiqueta (`clip.mp4 #11 frame`, o `clip.mp4 after #11` entre dos) y su tiempo (`0:02.15`) debajo. Un tramo demasiado largo para esa frecuencia se acorta, y la respuesta dice dónde.
- **`diff_frames`**: qué cambió entre dos fotogramas (o la misma región de ambos), medido con la comparación de la visión integrada: cuánto cambió, las áreas cambiadas de mayor a menor con sus colores antes y después, en los píxeles propios del vídeo, y en Windows el texto que cambió (solo donde cambiaron píxeles, para que una línea pequeña leída de dos maneras no se informe como un cambio). Los modelos que ven reciben los dos fotogramas uno al lado del otro con las áreas cambiadas delineadas y numeradas.

Un modelo que no ve recibe en lugar de imágenes el informe medido de la visión integrada (una región se amplía primero, para que su lector de texto acierte con el texto pequeño), y no tiene `scrub_clip`. El vídeo se conserva cuando se adjunta, en el almacén del plugin de oído (`DATA/sounds`, como máximo 200 MB por archivo y 2 GB en total, se van primero los que se usaron hace más tiempo): con su pista de sonido cuando se mide, o solo cuando no la tiene. Un chat anterior, o un vídeo eliminado desde entonces, sigue teniendo las herramientas: dicen con claridad que el original ya no está y que hay que volver a adjuntar el vídeo. La CLI de terminal no tiene navegador, así que allí las herramientas dicen que necesitan la app. Código: `public/plugins/videotools.js` (planes, textos, definiciones de herramientas), `public/app.js` (`runVideoTool`), `lib/videotools.js` (la ruta de comparación), `lib/vision` (`compareFrames`).

<a id="hidden-plugin-hearing"></a>

## Plugin oculto: oído

Aquí ningún modelo oye sonido, y Comedy Harness no usa la entrada de audio propia de ningún proveedor, así que todos los modelos reciben lo mismo: el sonido convertido en mediciones que puede leer y una imagen que puede mirar. Adjunta un sonido (MP3, WAV, M4A, OGG, FLAC, AAC, Opus, AIFF y el resto, hasta 15 minutos y 200 MB) y el chip muestra su duración y su sonoridad. La pista de sonido de un vídeo se mide de la misma manera, después de sus fotogramas.

- **La Hoja de sonido** (texto, para todos los modelos): duración, canales y frecuencia de muestreo; sonoridad según los estándares de radiodifusión (LUFS integrados BS.1770, rango de sonoridad, el momento más fuerte, pico real); recorte con sus tiempos; partes silenciosas, huecos, la entrada y la cola; estéreo (cuánto se parecen los lados, lo que se pierde en mono, partes en contrafase); dónde se concentra la energía desde los subgraves hasta el aire, comparada con el ruido rosa; el pulso (BPM con su grado de seguridad, ataques); la tonalidad; la melodía (la línea tonal principal como notas con tiempos, cuánto se desvía la afinación); y una breve línea de tiempo de las partes, cada una con su sonoridad, su brillo y su nota principal. El pulso y la tonalidad dicen lo seguros que están, y cuando no lo están, la hoja lo dice (*sin pulso estable*, *no se valora*) en vez de adivinar.
- **La imagen del sonido** (para los modelos que ven imágenes): una imagen etiquetada con la forma de onda con el recorte marcado en rojo, un espectrograma con un eje de frecuencias musical (logarítmico) y la línea tonal dibujada encima, y la sonoridad a lo largo del tiempo frente a las marcas de -14 y -23 LUFS. **Imagen del Sonido** bajo un sonido enviado la abre.
- **`listen_to_sound`**: escuchar de cerca una parte (`start`, `end` en segundos), una banda (`low_hz`, `high_hz`, por ejemplo solo los graves o solo el rango de la voz), o poner dos sonidos uno al lado del otro (`compare_with`). Recibe una hoja nueva solo de esa parte y, en la app, también una imagen de ella. Funciona en la app y en la CLI de terminal.
- **Lo que no puede hacer**: no convierte el habla en texto ni nombra lo que produce un sonido (un perro, una guitarra, una voz); ambas cosas requerirían descargar un modelo, y la hoja lo dice con claridad.
- **Dónde decodifica**: la app decodifica en la página (Web Audio) y mide en un worker en segundo plano; el archivo original se conserva para `listen_to_sound` (`DATA/sounds`, 2 GB como máximo, se va primero el más antiguo), y el de un vídeo adjunto para las herramientas de vídeo (más arriba). La CLI de terminal lee WAV por sí misma y otros formatos con ffmpeg (`COMEDY_FFMPEG`), o con `afconvert` en macOS.

`create_sound` comprueba sus propios renders con la misma Hoja de sonido e imagen. Código: `public/hearing/` (medición, imagen, worker, lado de la página), `public/plugins/hearing.js` (hoja, herramienta y regla), `lib/hearing.js` (lado de Node: WAV, ffmpeg, el almacén de sonidos).

<a id="hidden-plugins-wordplay-and-jokes"></a>

## Plugins ocultos: juegos de palabras y chistes

Dos plugins ayudan con los chistes y los juegos de palabras por semejanza de sonido, para todas las IA de Comedy Harness (modelos en la nube y locales, todos los modos, agentes ayudantes y la CLI de terminal). No tienen botón, ajuste ni entrada en Habilidades. Están **desactivados hasta que etiquetas un mensaje**: escribe `/j` (en broma) o `/hj` (medio en broma) como una palabra aparte, como `why did the chicken cross the road /j`. El código entre comillas invertidas o en bloques de código no cuenta como etiqueta. Sin etiqueta, tus palabras se leen al pie de la letra, así que un mensaje normal nunca se toma por un juego de palabras, y la IA no lo responde como un chiste malo de padre. La IA también puede pedir por sí misma la misma ayuda cuando detecta un chiste: carga la guía integrada `skills/jokes-and-wordplay` con `find_guide`. Big Brain (más abajo) no forma parte de esto y sigue leyendo todos los mensajes. En un mensaje etiquetado, cada plugin agrega una regla corta al prompt de sistema y lee el mensaje; cuando encuentra algo, una nota oculta llega al modelo junto a tu mensaje. Ambos funcionan en muchos idiomas: se detecta el idioma de cada mensaje (indonesio/malayo, español, portugués, francés, alemán, italiano, neerlandés, tagalo, turco, polaco, vietnamita, ruso, griego, japonés, coreano, chino, inglés) y se le dice al modelo que responda en él.

- **Juegos de palabras** (`public/plugins/wordplay.js`): lee tu mensaje “en voz alta”, en su propio idioma, y detecta palabras escritas como suenan:
  - *Chat Gee Pete* = ChatGPT, *Claw Do* = Claude, *Tea chair* / *Teach her* / *Ti choir* = teacher, *Elel Em-ice* = LLMs, *impasta* = impostor + pasta;
  - letras dichas a la manera local: en indonesio *Cet Ge Pe Te*, en español *Chat Ge Pe Te*, en alemán *Tschätt Dschi Pi Ti*, y en francés *chat, j'ai pété* (cómo suena ChatGPT en francés);
  - nombres en otras escrituras: クロード, 클로드, Клод, 克劳德 = Claude; チャットGPT, 챗지피티, ЧатДжиПиТи = ChatGPT; además de nombres chinos como 通义千问 (Qwen) y 豆包 (Doubao);
  - abreviaturas de chat y juegos de palabras con números: *wkwk*, *mager*, *hati2* (hati-hati), *jajaja*, *xq*, *salu2*, *mdr*, *n8* (Nacht), *ㅋㅋ*, *ㄱㅅ*, *gr8*, el chino *520* (te quiero) y *鸭梨* (压力, estrés), el coreano *8282* (date prisa), el tailandés *555* (jajaja).
  Las frases normales se dejan en paz en todos los idiomas (“teach her how to code”, “Gemas banget”, コーヒーを飲みたい). Si un modelo pequeño se limita a repetir la grafía del juego de palabras sin mostrar que lo entendió, el nombre real se pone en su respuesta.
- **Chistes** (`public/plugins/jokes.js`): conoce unos 330 chistes clásicos, adivinanzas y frases para ligar (de padre, juegos de palabras, antichistes, humor negro, absurdos, secos/de cara seria, de una línea, de programadores, de ciencia, de IA, de toc toc), unos 60 de ellos en indonesio, español, portugués, francés, alemán, italiano, ruso, japonés, coreano y chino, cada uno con la razón de por qué es gracioso. También reconoce la estructura de los nuevos en esos idiomas (“¿Qué le dijo…?”, “Apa bedanya…?”, “Quel est le comble…?”, “Treffen sich zwei…”, “왕이 넘어지면?”, “小明…”).
  - Un planteamiento de chiste (“¿Por qué cruzó la gallina la carretera?”, “Kenapa matahari tenggelam?”) recibe primero su remate, no una lección; la respuesta se comprueba y se rehace una vez si falta el remate. Un planteamiento desconocido recibe un remate inventado.
  - Un chiste que cuentas tú recibe una reacción como la de un amigo, sin verificar datos. Los chistes negros se toman como chistes (pero un mensaje que suene a angustia real, en cualquiera de estos idiomas, nunca se trata como tal).
  - Los chistes de toc toc se juegan por turnos, lo cuente quien lo cuente, y en el idioma correcto (“Tok tok” → “Siapa?”, “Toc toc” → “¿Quién es?”, “Klopf klopf” → “Wer ist da?”).
  - **Juego de adivinanzas**: “dame una adivinanza” / “tebak-tebakan dong” → la IA plantea una y espera; una respuesta equivocada recibe una pista sin la solución, una correcta un aplauso, y “me rindo” la solución.
  - “No lo pillo” / “gak ngerti” / “no lo entiendo” explica el último chiste: la expectativa, la palabra que le da la vuelta, por qué tiene gracia.
  - “Cuéntame un chiste negro / de padre / absurdo / de programadores (sobre X)”, una frase para ligar o un juego de palabras recibe cómo funciona ese tipo, palabras de sonido parecido con las que construir un juego de palabras y un clásico adecuado en tu idioma cuando el libro lo tiene. “Búrlate de mí” recibe una burla amistosa.
  - Un chiste puro no necesita búsqueda web ni herramientas, así que “¿Por qué cruzó la presentación de PowerPoint la carretera?” no construye una presentación de PowerPoint. Un mensaje que solo podría ser un chiste conserva la búsqueda y las herramientas.
- Partes compartidas: `lang.js` (en qué idioma está un mensaje), `sound.js` y `sound-intl.js` (grafía → sonidos en cada idioma y escritura, y cuánto se parecen dos sonidos), `lexicon.js` y `lexicon-intl.js` (listas de palabras, nombres, homófonos, dobles sentidos, jerga y juegos de palabras con números), `jokebook.js` (los chistes y el material de juegos de palabras), `jokes-intl.js` (formas de chiste en otros idiomas), `index.js` (lo que llaman `app.js` y `cli.js`).
- `public/textrules.js` (las reglas que recibe todo modelo) también conoce otros idiomas: una regla para responder en el idioma del usuario, una relevancia de búsqueda que deja fuera las palabras pequeñas de cada idioma e ignora los acentos, “búscalo primero” para las preguntas de datos como *Sebutkan 5 karakter Silksong* o *¿Quién creó Undertale?*, y búsquedas en chats anteriores para *kemarin kita bahas…* o *¿te acuerdas…?*.

---

← [Herramientas integradas](tools.md) · [Todas las páginas](README.md) · [Entornos, Git y GitHub](git.md) →
