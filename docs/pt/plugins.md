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

[← Comedy Harness](../../README.pt.md) · [Todas as páginas](README.md)

# Plugins ocultos

Plugins sem botão nem configuração que funcionam com todos os modelos: visão integrada, o seletor de cores, quadros de vídeo, olhar um vídeo mais de perto, audição, e trocadilhos e piadas.

**Nesta página:** [Plugin oculto: visão integrada](#hidden-plugin-built-in-vision) · [Plugin oculto: o seletor de cores](#hidden-plugin-the-colour-picker) · [Plugins ocultos: quadros de vídeo e números de imagem](#hidden-plugins-video-frames-and-picture-numbers) · [Plugin oculto: olhar um vídeo mais de perto](#hidden-plugin-looking-closer-at-a-video) · [Plugin oculto: audição](#hidden-plugin-hearing) · [Plugins ocultos: trocadilhos e piadas](#hidden-plugins-wordplay-and-jokes)

<a id="hidden-plugin-built-in-vision"></a>

## Plugin oculto: visão integrada

Funciona para toda IA do Comedy Harness (modelos locais e na nuvem, todos os modos, agentes auxiliares e a CLI de terminal), de duas formas:

- **Modelos sem visão nativa:** anexe uma imagem e o chip diz *Este modelo não suporta imagens. Usar a visão integrada do Comedy Harness no lugar? Ela não será 100% precisa.* Diga que sim e o Comedy Harness mede todas as imagens dessa conversa a partir dos pixels; o relatório completo (com a imagem de cores: uma letra por ponto que dá nome à sua cor, `R` vermelho, `B` azul, `D` preto, `W` branco…) acompanha a imagem. As capturas de tela do navegador, da prévia, dos testes e2e e da tela também são medidas, para que modelos cegos possam inspecioná-las.
- **Modelos com visão nativa (fonte dupla silenciosa):** roda discretamente em segundo plano, sem aviso nem cartão visível, dando ao modelo tanto a imagem original quanto medições compactas exatas ao pixel (dimensões exatas, paleta hex/RGB exata, divisores de layout, margens internas e centralização do texto, taxas de contraste WCAG, metadados EXIF/PNG, OCR em várias passagens com caixas em pixels, tabelas reconstruídas e diffs exatos de pixels e de texto ao comparar imagens). As capturas de tela de ferramentas e do navegador também recebem medições auxiliares silenciosas.

Qualquer modelo com ferramentas (com visão ou sem, no app ou na CLI) também pode chamar o `look_at_image` em imagens anexadas ou arquivos de imagem para ampliar uma `region` (`"x,y,width,height"`, `"x 300-400, y 200-228"`, `"0%,0%,50%,50%"`, `"top half"`, `"top 20%"`), ampliar automaticamente em um texto com `find_text`, ler cores exatas em `points`, inspecionar as margens internas da interface (`show: "layout"`) ou comparar duas imagens pixel a pixel (`compare` / `show: "diff"`).

As medições são construídas a partir das ferramentas do EveryInk portadas para JavaScript (`lib/vision/`, recursos nativos do Node mais o decodificador de imagens do Windows e um auxiliar de OCR persistente e já aquecido):

- detalhes da imagem, metadados de DPI/PNG, luz, corte de exposição, nitidez e profundidade de campo, EXIF (câmera, data, distância focal, abertura, obturador, ISO, presença de GPS);
- o fundo (a varredura de fundo e o “repensar” do EveryInk), a caixa do assunto principal e zonas espaciais 3×3 para fotos;
- divisores estruturais de layout (divisões de cabeçalho/barra lateral/rodapé) e áreas/formas (inclusive pílulas e molduras com borda) com margens internas exatas do texto e desvios de centralização;
- OCR em várias passagens (Standard, Pixel Boost, Colour-Channel Dark Mode, Adaptive Local Contrast, Scribble, Inverted, Binarized) com pontuação multilíngue que reconhece CJK, cirílico e código, caixas de linha, cores hex de primeiro plano e fundo, notas de contraste WCAG e tabelas de várias colunas reconstruídas;
- diff visual de pixels e texto entre várias imagens (% de semelhança, caixas delimitadoras das mudanças com as cores antes→depois, texto adicionado/removido/alterado);
- paleta de cores refinada, a imagem de cores (abaixo), uma imagem ASCII de brilho sob demanda (`show: "ascii"`), contornos de Sobel, tudo com réguas de pixels, e cores exatas em pontos (as do seletor de cores, abaixo).

**A imagem de cores** (2026-12-09, ideia do usuário): cada letra dá nome sozinha à cor do seu ponto: `R` vermelho, `O` laranja, `Y` amarelo, `G` verde, `T` azul-petróleo/ciano, `B` azul, `P` roxo, `M` rosa/magenta, `C` marrom (chocolate, já que `B` é azul), `W` branco, `S` cinza (prata, ardósia), `D` preto (escuro, dark). A minúscula é um tom mais escuro da mesma cor (`b` azul-marinho, `r` vermelho-escuro, `s` cinza-escuro, `w` cinza-claro). Um detalhe desenhado sobre o fundo (texto, uma linha) vence o seu ponto quando cobre 12% dele, então texto preto sobre branco aparece como `WDWDW`. A legenda dá o hex próprio de cada letra nessa imagem. O *O que o modelo recebe como imagem* do cartão mostra as letras sobre as suas cores.

A visão integrada não consegue reconhecer o que é um objeto, uma pessoa ou um animal, e os relatórios para modelos cegos dizem isso com clareza. As perguntas sobre imagens também recebem linhas de medição focadas, colocadas logo ao lado da pergunta. Código: `lib/vision/`, `public/plugins/vision.js`. O leitor de texto é o do próprio Windows ou da Apple; no Linux é o Tesseract, depois de instalado (`sudo apt install tesseract-ocr`). No Linux, o terminal e a versão de navegador abrem arquivos JPEG e WebP com ImageMagick, GTK ou ffmpeg, o que houver.

<a id="hidden-plugin-the-colour-picker"></a>

## Plugin oculto: o seletor de cores

Nenhum modelo adivinha uma cor a olho: o `pick_color` (todo modelo, app e CLI, `lib/vision/pick.js`) lê as cores a partir dos pixels, primeiro em HEX e RGB e em todos os outros formatos com `formats: "all"` (RGB %, 0-1, HSL, HSV/HSB, HWB, CMYK, OKLCH, OKLab, CIE Lab/LCH, decimal, 0x, ARGB do Android/Flutter, SwiftUI, UIKit, Unity, xterm-256 e cor verdadeira, o nome CSS mais próximo, contraste WCAG). Informe `points` (“x,y; x,y”), `find_text` (a cor de um texto e do que está sob ele), uma `region`, ou nada para obter os papéis das cores da imagem: fundo, superfícies, até três destaques, texto, o que é desenhado sobre o destaque, gradientes e variáveis CSS prontas.

A compressão é limpa, porque um JPEG transforma uma cor em várias:
- um ponto é medido sobre a área uniforme em que está (uma varinha mágica a partir do ponto, nunca atravessando uma borda), e não em um único pixel; a resposta diz sobre o que ele está: uma cor exata, ruído (quantos tons, a que distância entre si), um gradiente (em que direção), um detalhe fino (o traço, mesmo a partir de um ponto na sua borda suavizada) ou uma borda (o lado a que pertence, e o outro lado);
- as cores de uma imagem contam só pixels uniformes, cada área pintada medida por si (uma página e um cartão a dois passos de distância continuam sendo duas cores); gradientes e detalhes finos são encontrados à parte das misturas;
- um JPEG desloca uma área uniforme inteira em um ou dois passos (medido: 2 na qualidade 70, 3 na 35); as próprias tabelas de quantização do arquivo dizem quanto, e uma cor de design (a paleta do Tailwind, os nomes CSS, branco e preto puros) só é adotada dentro dessa distância, com o valor medido ao lado. Na imagem de teste, com qualidade 70, o fundo, o cartão, o botão, o amarelo e o gradiente voltaram como as suas cores originais exatas;
- um texto fino em um JPEG mantém a luminosidade, mas perde o matiz para sempre (abaixo do arredondamento do próprio arquivo), e a resposta diz isso.

Uma mensagem que pede para criar algo com as cores de uma imagem (“faça uma interface com as cores desta imagem”, “buatkan website pakai warna gambar ini”, “この画像の色で作って”; 10 idiomas) ou que pede um código de cor tem as cores escolhidas antes de o modelo começar, em uma nota oculta ao lado dela, para que até os modelos que nunca chamam ferramentas as usem. Código: `lib/vision/pick.js`, `public/plugins/colorpick.js`.

<a id="hidden-plugins-video-frames-and-picture-numbers"></a>

## Plugins ocultos: quadros de vídeo e números de imagem

- **Quadros de vídeo** (Configurações → Geral → *Mostrar vídeos à IA quadro a quadro*, ligado por padrão): um vídeo anexado vira os seus quadros, 5 por segundo (um a cada 0,2 s, no máximo 300; um vídeo mais longo é distribuído por toda a sua duração). Um quadro que se parece com o mantido antes dele é enviado uma vez, e a sua etiqueta diz a quais números de quadro ele corresponde. Antes de cada requisição, os quadros são organizados em algumas folhas de contato (2×2 a 4×4, outras grades para vídeos altos e muito largos), com a etiqueta de cada quadro (`clip.mp4 #12 frame`) e o seu tempo escritos embaixo, então um minuto de vídeo vira um punhado de imagens. Quantas folhas um modelo recebe depende da janela de contexto dele; quando nem todos os quadros cabem, ele recebe os quadros-chave (o primeiro, o último, um a cada 5 s, as maiores mudanças). Na conversa, **N quadros** sob o vídeo abre todos os quadros com a sua etiqueta. Desligado, um vídeo dá 8 quadros estáticos, como antes. A trilha sonora dele é medida pelo plugin de audição (abaixo).
- **Números de imagem**: as imagens são numeradas na ordem em que você as anexa em uma conversa (**Imagem 1**, **Imagem 2**…), mostradas sob cada imagem e enviadas ao modelo depois de cada uma. *“Faça como na imagem 1, agora ficou como na imagem 2”*, *“use as imagens 4-9”*, *“a última imagem”*, *“quadro 12”* e *“quadros 10-20”* são entendidos nos 10 idiomas do app, e uma nota oculta diz de quais imagens ou quadros se trata (ou que um deles não existe). Uma imagem mantém o seu número para sempre.

Ambos funcionam para todo modelo que vê imagens, local ou na nuvem; o Ollama, que não consegue colocar texto entre imagens, recebe uma nota que as lista em ordem. A CLI de terminal também numera as imagens, mas não consegue ler quadros de vídeo (lá não há navegador). Código: `public/plugins/videoframes.js`, `public/plugins/imagetags.js`.

<a id="hidden-plugin-looking-closer-at-a-video"></a>

## Plugin oculto: olhar um vídeo mais de perto

Cinco quadros por segundo bastam para acompanhar o que acontece, mas não para ler um stack trace em um canto nem para ver o que aconteceu entre dois quadros. Enquanto uma conversa tem um vídeo, a IA recebe três ferramentas que leem o vídeo de novo, na página do app, a partir do próprio arquivo:

- **`inspect_frame`**: um quadro em tamanho total (vídeos grandes, no máximo 2048 px), pela sua etiqueta (`frame: 12`) ou por um tempo, ou uma região dele (`x 900-1280, y 620-720`, `top right quarter`, porcentagens), ampliada em até 4× para que textos pequenos possam ser lidos.
- **`scrub_clip`**: um trecho curto a 6 a 30 quadros por segundo em uma única folha, cada miniatura com a sua etiqueta (`clip.mp4 #11 frame`, ou `clip.mp4 after #11` entre elas) e o seu tempo (`0:02.15`) embaixo. Um trecho longo demais para a taxa é cortado, e a resposta diz onde.
- **`diff_frames`**: o que mudou entre dois quadros (ou a mesma região dos dois), medido pela comparação da visão integrada: quanto mudou, as áreas alteradas das maiores para as menores com as suas cores antes e depois, nos pixels do próprio vídeo, e, no Windows, o texto que mudou (só onde os pixels mudaram, para que uma linha pequena lida de duas formas não seja relatada como mudança). Os modelos que enxergam recebem os dois quadros lado a lado, com as áreas alteradas contornadas e numeradas.

Um modelo que não enxerga recebe o relatório medido da visão integrada em vez de imagens (uma região é ampliada antes, para que o leitor de texto dele acerte textos pequenos), e não tem o `scrub_clip`. O vídeo é guardado quando é anexado, no armazenamento do plugin de audição (`DATA/sounds`, no máximo 200 MB por arquivo e 2 GB no total, os usados há mais tempo saem primeiro): com a sua trilha sonora quando ela é medida, ou sozinho quando não tem uma. Uma conversa antiga, ou um vídeo removido depois, ainda tem as ferramentas: elas dizem com clareza que o original sumiu e que o vídeo precisa ser anexado de novo. A CLI de terminal não tem navegador, então lá as ferramentas dizem que precisam do app. Código: `public/plugins/videotools.js` (planos, textos, definições das ferramentas), `public/app.js` (`runVideoTool`), `lib/videotools.js` (a rota de comparação), `lib/vision` (`compareFrames`).

<a id="hidden-plugin-hearing"></a>

## Plugin oculto: audição

Nenhum modelo daqui ouve som, e o Comedy Harness não usa a entrada de áudio própria de nenhum provedor, então todo modelo recebe a mesma coisa: o som transformado em medições que ele consegue ler e em uma imagem que ele consegue olhar. Anexe um som (MP3, WAV, M4A, OGG, FLAC, AAC, Opus, AIFF e os demais, até 15 minutos e 200 MB) e o chip mostra a sua duração e o seu volume. A trilha sonora de um vídeo é medida do mesmo jeito, depois dos seus quadros.

- **A Ficha do Som** (texto, para todo modelo): duração, canais e taxa de amostragem; volume pelos padrões de transmissão (LUFS integrado BS.1770, faixa de volume, momento mais alto, pico real); clipping com os seus tempos; trechos silenciosos, lacunas, a entrada e o final; estéreo (quão parecidos são os lados, o que se perde em mono, trechos fora de fase); onde está a energia, do subgrave ao ar, comparada com o ruído rosa; o ritmo (BPM com o grau de certeza, ataques); a tonalidade; a melodia (a linha de altura principal como notas com tempos, quão desafinada está); e uma breve linha do tempo das partes, cada uma com o seu volume, brilho e nota principal. O ritmo e a tonalidade dizem quão seguros estão, e quando não estão a ficha diz isso (*sem batida constante*, *não avaliado*) em vez de chutar.
- **A imagem do som** (para modelos que veem imagens): uma imagem rotulada com a forma de onda com o clipping marcado em vermelho, um espectrograma em um eixo de frequência musical (logarítmico) com a linha de altura desenhada sobre ele, e o volume ao longo do tempo contra as marcas de -14 e -23 LUFS. **Imagem do Som** sob um som enviado a abre.
- **`listen_to_sound`**: ouvir mais de perto uma parte (`start`, `end` em segundos), uma faixa de frequências (`low_hz`, `high_hz`, por exemplo só os graves ou só a faixa da voz), ou colocar dois sons lado a lado (`compare_with`). Ele recebe uma nova ficha só daquela parte e, no app, também uma imagem dela. Funciona no app e na CLI de terminal.
- **O que ele não faz**: não transforma fala em texto nem diz o que produz um som (um cachorro, um violão, uma voz); os dois exigiriam o download de um modelo, e a ficha diz isso com clareza.
- **Onde ele decodifica**: o app decodifica na página (Web Audio) e mede em um worker em segundo plano; o arquivo original é guardado para o `listen_to_sound` (`DATA/sounds`, no máximo 2 GB, os mais antigos saem primeiro), e o de um vídeo anexado, para as ferramentas de vídeo (acima). A CLI de terminal lê WAV por conta própria e os outros formatos com o ffmpeg (`COMEDY_FFMPEG`), ou com o `afconvert` no macOS.

O `create_sound` confere as suas próprias renderizações com a mesma Ficha do Som e a mesma imagem. Código: `public/hearing/` (medição, imagem, worker, lado da página), `public/plugins/hearing.js` (ficha, ferramenta e regra), `lib/hearing.js` (lado do Node: WAV, ffmpeg, o armazenamento de sons).

<a id="hidden-plugins-wordplay-and-jokes"></a>

## Plugins ocultos: trocadilhos e piadas

Dois plugins ajudam com piadas e trocadilhos de sons parecidos, para toda IA do Comedy Harness (modelos na nuvem e locais, todos os modos, agentes auxiliares e a CLI de terminal). Eles não têm botão, configuração nem entrada em Habilidades. Ficam **desligados até você marcar uma mensagem**: escreva `/j` (brincando) ou `/hj` (meio brincando) como uma palavra isolada, como `why did the chicken cross the road /j`. Código entre crases ou em blocos de código não conta como marca. Sem marca, as suas palavras são lidas ao pé da letra, então uma mensagem comum nunca é tomada por um trocadilho, e a IA não a responde como uma piada de tiozão. A IA também pode pedir essa mesma ajuda por conta própria quando percebe uma piada: ela carrega o guia integrado `skills/jokes-and-wordplay` com o `find_guide`. O Big Brain (abaixo) não faz parte disso e continua lendo todas as mensagens. Em uma mensagem marcada, cada plugin acrescenta uma regra curta ao prompt do sistema e lê a mensagem; quando encontra algo, uma nota oculta vai para o modelo ao lado da sua mensagem. Ambos funcionam em muitos idiomas: o idioma de cada mensagem é detectado (indonésio/malaio, espanhol, português, francês, alemão, italiano, holandês, tagalo, turco, polonês, vietnamita, russo, grego, japonês, coreano, chinês, inglês) e o modelo é instruído a responder nele.

- **Trocadilhos** (`public/plugins/wordplay.js`): lê a sua mensagem “em voz alta”, no idioma dela, e identifica palavras escritas do jeito que soam:
  - *Chat Gee Pete* = ChatGPT, *Claw Do* = Claude, *Tea chair* / *Teach her* / *Ti choir* = teacher, *Elel Em-ice* = LLMs, *impasta* = impostor + pasta;
  - letras ditas do jeito local: o indonésio *Cet Ge Pe Te*, o espanhol *Chat Ge Pe Te*, o alemão *Tschätt Dschi Pi Ti* e o francês *chat, j'ai pété* (como o ChatGPT soa em francês);
  - nomes em outros alfabetos: クロード, 클로드, Клод, 克劳德 = Claude; チャットGPT, 챗지피티, ЧатДжиПиТи = ChatGPT; mais nomes chineses como 通义千问 (Qwen) e 豆包 (Doubao);
  - abreviações de chat e trocadilhos com números: *wkwk*, *mager*, *hati2* (hati-hati), *jajaja*, *xq*, *salu2*, *mdr*, *n8* (Nacht), *ㅋㅋ*, *ㄱㅅ*, *gr8*, o chinês *520* (eu te amo) e *鸭梨* (压力, estresse), o coreano *8282* (depressa), o tailandês *555* (hahaha).
  Frases comuns são deixadas em paz em todos os idiomas (“teach her how to code”, “Gemas banget”, コーヒーを飲みたい). Se um modelo pequeno só repetir a grafia do trocadilho sem mostrar que entendeu, o nome verdadeiro é colocado na resposta dele.
- **Piadas** (`public/plugins/jokes.js`): conhece cerca de 330 piadas clássicas, adivinhas e cantadas (de tiozão, trocadilhos, antipiadas, humor negro, absurdas, secas/sem expressão, de uma linha, de programador, de ciência, de IA, de toc-toc), cerca de 60 delas em indonésio, espanhol, português, francês, alemão, italiano, russo, japonês, coreano e chinês, cada uma com o porquê de ser engraçada. Também reconhece as formas de piadas novas nesses idiomas (“¿Qué le dijo…?”, “Apa bedanya…?”, “Quel est le comble…?”, “Treffen sich zwei…”, “왕이 넘어지면?”, “小明…”).
  - O começo de uma piada (“Por que a galinha atravessou a rua?”, “Kenapa matahari tenggelam?”) recebe primeiro a sua resposta final, sem sermão; a resposta é conferida e refeita uma vez se faltar o final da piada. Um começo desconhecido recebe um final inventado.
  - Uma piada que você conta recebe uma reação como a de um amigo, sem checagem de fatos. Piadas de humor negro são tratadas como piadas (mas uma mensagem que soa como sofrimento de verdade, em qualquer um desses idiomas, nunca é tratada como piada).
  - As piadas de toc-toc são jogadas em turnos, seja qual for o lado que as conta, e no idioma certo (“Tok tok” → “Siapa?”, “Toc toc” → “¿Quién es?”, “Klopf klopf” → “Wer ist da?”).
  - **Jogo de adivinhas**: “me dê uma adivinha” / “tebak-tebakan dong” → a IA faz uma e espera; um palpite errado recebe uma dica sem a resposta, um certo recebe uma comemoração, “desisto” recebe a resposta.
  - “Não entendi” / “gak ngerti” / “no lo entiendo” explica a última piada: a expectativa, a palavra que a vira do avesso e por que isso é engraçado.
  - “Conte uma piada de humor negro / de tiozão / absurda / de programador (sobre X)”, uma cantada ou um trocadilho recebem como esse tipo funciona, sons parecidos para montar um trocadilho e um clássico adequado no seu idioma quando o livro tem um. “Me zoa” recebe uma zoeira amigável.
  - Uma piada pura não precisa de pesquisa na web nem de ferramentas, então “Por que a apresentação de PowerPoint atravessou a rua?” não cria um PowerPoint. Uma mensagem que só talvez seja uma piada mantém a pesquisa e as ferramentas.
- Partes compartilhadas: `lang.js` (em que idioma está uma mensagem), `sound.js` e `sound-intl.js` (grafia → sons em cada idioma e alfabeto, e quão próximos estão dois sons), `lexicon.js` e `lexicon-intl.js` (listas de palavras, nomes, homófonos, duplos sentidos, gírias e trocadilhos com números), `jokebook.js` (as piadas e o material de trocadilhos), `jokes-intl.js` (formas de piadas em outros idiomas), `index.js` (o que o `app.js` e o `cli.js` chamam).
- O `public/textrules.js` (as regras que todo modelo recebe) também conhece outros idiomas: uma regra para responder no idioma do usuário, relevância de pesquisa que deixa de fora as palavrinhas de cada idioma e ignora acentos, “pesquise primeiro” para perguntas de fatos como *Sebutkan 5 karakter Silksong* ou *¿Quién creó Undertale?*, e buscas em conversas anteriores para *kemarin kita bahas…* ou *¿te acuerdas…?*.

---

← [Ferramentas integradas](tools.md) · [Todas as páginas](README.md) · [Ambientes, Git e GitHub](git.md) →
