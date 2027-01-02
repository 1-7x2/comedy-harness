// Hidden plugin: what a message asks for, in any language. Comedy Harness decides a lot from the user's words before
// a model sees them: dice, coins, colours and text in pictures, Office files, Obsidian notes, screenshots, REA, "what
// can you do?", whether a local model gets its full tool set. Those checks were written in English (with some
// Indonesian), so "サイコロを振って" or "lance un dé" went to a local model that had no dice tool, and it made a roll
// up; "buatkan aplikasi kalkulator" counted as small talk and got web tools only.
//
// intentText(text) gives the English the checks understand: the words below are swapped for English in place, the
// rest (names, numbers, paths, "2d6") is left as it was, so "lempar 2 dadu 6 sisi" reads "throw 2 dice 6 sided".
// It is only ever used for deciding, never shown or sent. intentLang(text) says which language the swapped words came
// from, so a reply the harness writes itself can be in that language. Shared by the app and the CLI.
//
// Values are regular expressions; "~" stands for the rest of a word (stems: "buat~" is buat, buatkan, buatin…).
// Languages written without spaces between words (Japanese, Chinese, Korean with its particles) match anywhere;
// the others match whole words. Words that are also common English words are left out on purpose ("map", "note").

import { detectLang, isStopword } from './lang.js';

const LEX = {
  id: {
    'draw a picture': 'gambar(kan|in)|lukis(kan|in)?|melukis|menggambar|^(tolong |coba )?gambar(?= (?!ini |itu |yang |apa |di |dari |tadi |pertama |ke |nomor |nya|\\d))', 'remind me': 'ingat(kan|in) (aku|saya|gue|gw|kami|kita)|ingetin|pengingat|kabari (aku|saya)|beri\\s*tahu (aku|saya) (kalau|saat|jam)', 'my pc': '(pc|komputer|laptop|baterai|hardisk)\\s*(ku|saya|aku|gue|gw|gua)|(pc|komputer|laptop)ku',
    'what can you do': '(kamu|anda|lu|lo|km) bisa (apa|ngapain)( aja| saja)?|apa (aja|saja) yang (bisa|dapat) (kamu|anda|lu|lo) (lakukan|kerjakan)|(fitur|alat|kemampuan|plugin|tools?)(nya|mu)? ((kamu|anda|lu|lo|km) )?(apa|apaan)( aja| saja)?',
    'who are you': '(kamu|anda|lu|lo) (itu )?siapa|siapa (kamu|anda|lu|lo)',
    'heads or tails': 'angka atau gambar|gambar atau angka',
    'read the text': 'baca (teks|tulisan)~|(teks|tulisan) (di|dalam|pada|yang ada di) (gambar|foto)~',
    'remember that': '(tolong )?(ingat|inget)(lah|in)? (bahwa|kalau|klo|kalo)',
    'last time': '(obrolan|percakapan|chat) (sebelumnya|kemarin|terakhir)',
    'reverse engineer': 'rekayasa balik',
    'can you': '(kamu|anda|lu|lo|km) (bisa|dapat|mampu)|bisakah (kamu|anda)|apakah (kamu|anda) bisa',
    'do you have': '(kamu|anda|lu|lo) (punya|ada)|apakah (kamu|anda) punya',
    tools: 'alat~|perkakas', features: 'fitur~', plugins: 'plugin~|pengaya', skills: 'keahlian~|kemampuan~',
    see: 'lihat~|liat~|melihat', remember: 'ingat~|inget~|mengingat', search: 'cari~|mencari|nyari~|telusuri', read: 'baca~|membaca',
    open: 'buka~|membuka', use: 'pakai~|pake~|gunakan|menggunakan', run: 'jalankan|jalanin|menjalankan', install: 'install?(kan|in|asi)?|pasang~|menginstal',
    make: 'buat~|bikin~|membuat|ciptakan', write: 'tulis~|menulis', edit: 'ubah~|mengubah|sunting', fix: 'perbaiki|benerin|betulkan|memperbaiki|benahi',
    delete: 'hapus~|menghapus', check: 'cek~|periksa~|memeriksa|ngecek',
    file: 'berkas', folder: 'direktori', code: 'kode~|koding|ngoding', app: 'aplikasi~', website: 'situs~|laman web', project: 'proyek~', error: 'galat|eror~',
    dice: 'dadu', throw: 'lempar~|kocok~|melempar|gulirkan', sided: 'sisi', times: 'kali', coin: 'koin|uang logam',
    palette: 'palet~', colors: 'warna~', image: 'gambar~|foto~', screenshot: 'tangkapan layar',
    presentation: 'presentasi~|salindia', spreadsheet: 'lembar kerja|lembar sebar', document: 'dokumen~', note: 'catatan~|nota',
    memory: 'memori', access: 'akses~',
    'this chat': '(obrolan|percakapan|chat) ini', 'my chats': '(obrolan|percakapan|chat)(ku|mu)? (saya|aku|lama)|(obrolan|percakapan)(?= tentang)|semua (obrolan|percakapan|chat)|obrolanku', rename: '(ganti|ubah|gantikan) nama(nya)?|namai ulang', setting: 'pengaturan~|setelan~', download: 'unduh~|mengunduh', unzip: 'ekstrak~|mengekstrak', archive: 'arsipkan|mengarsipkan',
  },
  es: {
    'draw a picture': 'dib[uú]ja(me|nos|lo|la)?|dibujar|dibuje|p[ií]nta(me|nos)?', 'remind me': 'recu[eé]rda(me|nos)|recordar(me|nos)|(me|nos) recuerdas|recordatorio|av[ií]same', 'my pc': 'mi (pc|ordenador|computadora|compu|port[aá]til|laptop|disco duro|disco|bater[ií]a)',
    'what can you do': 'qu[eé] (puedes|sabes|pod[eé]s|puede usted) hacer|en qu[eé] (me )?(puedes|pod[eé]s) ayudar',
    'who are you': 'qui[eé]n eres|qui[eé]n sos',
    'heads or tails': 'cara o cruz|cara o sello|cara o ceca',
    'read the text': '(lee|leer|l[eé]eme) el texto|texto (de|en) la (imagen|foto)|extrae el texto',
    'remember that': 'recuerda que|acu[eé]rdate de que',
    'last time': 'la [uú]ltima vez|conversaci[oó]n anterior|conversaciones anteriores|chats? anteriores?',
    'reverse engineer': 'ingenier[ií]a inversa',
    'can you': 'puedes|pod[eé]s|puede usted|podr[ií]as',
    'do you have': 'tienes|ten[eé]s|tiene usted',
    your: 'tus', what: 'qu[eé]|cu[aá]les', tools: 'herramientas?', features: 'funciones|funcionalidades|caracter[ií]sticas', plugins: 'complementos|extensiones',
    skills: 'habilidades|capacidades',
    see: 'ver', remember: 'recordar|recuerdas', search: 'buscar|busca|b[uú]squeda', read: 'leer|lee', open: 'abrir|abre', use: 'usar|usa|utilizar|utiliza',
    run: 'ejecutar|ejecuta', install: 'instalar|instala', make: 'hacer|haz|hazme|crear|crea|cr[eé]ame|genera|generar|construir|construye',
    write: 'escribir|escribe', edit: 'editar|edita|modificar|modifica|cambiar|cambia', fix: 'arreglar|arregla|corregir|corrige|reparar|repara',
    delete: 'borrar|borra|eliminar|elimina', check: 'revisar|revisa|comprobar|comprueba|verificar|verifica',
    file: 'archivos?|ficheros?', folder: 'carpetas?', code: 'c[oó]digo', app: 'aplicaci[oó]n|aplicaciones', website: 'sitio web|p[aá]gina web', project: 'proyectos?', error: 'errores',
    dice: 'dados?', throw: 'lanza~|tira~|arroja~', sided: 'caras', times: 'veces', coin: 'monedas?',
    palette: 'paletas?( de colores)?', colors: 'colores', image: 'im[aá]gen(es)?|imagen|fotos?', screenshot: 'captura de pantalla|pantallazo',
    presentation: 'presentaci[oó]n|diapositivas', spreadsheet: 'hoja de c[aá]lculo', document: 'documento', note: 'notas?|apuntes?',
    memory: 'memoria', access: 'acceso',
    'this chat': 'est[ae] (chat|conversaci[oó]n|charla)', 'my chats': 'mis? (chats?|conversaci[oó]n(es)?|charlas?)|(chats|conversaciones) (viejos|viejas|antiguos|antiguas)', rename: 'renombra(r|me|lo)?|(cambia(r)?|cambie) el nombre', setting: 'ajustes?|configuraci[oó]n', download: 'descarga(r|me|lo)?|b[aá]ja(te|me|lo)', unzip: 'descomprim(e|ir|elo|a)', archive: 'archivar|archiva',
  },
  pt: {
    'draw a picture': 'desenh(a|e|ar)(-me)?|me desenh(a|e)|pint(e|a)', 'remind me': '(?<=(pode|podes|poderia|consegue) (voc[eê] )?)(me|nos) lembrar|me lembr(e|a)|lembre-me|lembrete|me avis(e|a)|avise-me', 'my pc': 'meu (pc|computador|notebook|laptop|disco)|minha bateria',
    'what can you do': 'o que (voc[eê]|vc|tu) (pode|podes|consegue|sabe) fazer|em que (voc[eê] |vc )?pode ajudar',
    'who are you': 'quem [eé] (voc[eê]|vc)|quem [eé]s tu',
    'heads or tails': 'cara ou coroa',
    'read the text': '(l[eê]|ler|leia) o texto|texto (da|na) (imagem|foto)|extrai[ar]? o texto',
    'remember that': 'lembr[ae](-se)? (de )?que',
    'last time': '[uú]ltima vez|conversa anterior|conversas anteriores|chat anterior',
    'reverse engineer': 'engenharia reversa',
    'can you': '(voc[eê]|vc|tu) (pode|podes|consegue|consegues)',
    'do you have': '(voc[eê]|vc|tu) tem|tens',
    your: 'suas|seus|teus|tuas', what: 'quais', tools: 'ferramentas?', features: 'funcionalidades|fun[cç][oõ]es|recursos', plugins: 'extens[oõ]es|complementos',
    skills: 'habilidades|capacidades',
    see: 'ver', remember: 'lembrar|lembras?', search: 'pesquisar|pesquisa|procurar|procura|buscar', read: 'ler|leia', open: 'abrir|abre|abra', use: 'usar|usa|utilizar',
    run: 'executar|executa|execute|rodar|roda|rode', install: 'instalar|instala|instale', make: 'fazer|faz|fa[cç]a|criar|cria|crie|gerar|gera|gere|construir',
    write: 'escrever|escreve|escreva', edit: 'editar|edita|edite|alterar|altera|mudar|muda', fix: 'corrigir|corrige|corrija|consertar|conserta|arrumar|arruma',
    delete: 'apagar|apaga|apague|excluir|exclui|deletar|deleta', check: 'verificar|verifica|checar|checa|conferir|confere',
    file: 'arquivos?|ficheiros?', folder: 'pastas?', code: 'c[oó]digo', app: 'aplicativos?|aplica[cç][aã]o|aplica[cç][oõ]es', website: 's[ií]tio web|p[aá]gina web', project: 'projetos?|projectos?', error: 'erros?',
    dice: 'dados?', throw: 'lan[cç]a~|lan[cç]e|joga~|jogu~|rola~|rolar', sided: 'lados|faces', times: 'vezes', coin: 'moedas?',
    palette: 'paleta( de cores)?', colors: 'cores', image: 'imagens?|imagem|fotos?', screenshot: 'captura de (tela|ecr[aã])',
    presentation: 'apresenta[cç][aã]o|apresenta[cç][oõ]es|slides', spreadsheet: 'planilha|folha de c[aá]lculo', document: 'documento', note: 'notas?|anota[cç][aã]o|anota[cç][oõ]es',
    memory: 'mem[oó]ria', access: 'acesso',
    'this chat': '(est[ae]|ess[ae]) (chat|conversa)', 'my chats': '(minhas?|meus?) (conversas?|chats?)|conversas antigas', rename: 'renome(ar|ia|ie)|(mudar|muda|mude|trocar) o nome', setting: 'configura[cç][aã]o|configura[cç][oõ]es|ajustes?', download: 'baix(ar|a|e)|descarreg(ar|a|ue)', unzip: 'descompact(ar|a|e)|extra(ir|ia)', archive: 'arquivar|arquiva|arquive',
  },
  fr: {
    'draw a picture': 'dessin(e|ez|er)(-moi|-nous)?|peins(-moi)?', 'remind me': '(?<=(peux|pourrais|pouvez|pourriez)[- ](tu|vous) |(tu|vous) (peux|pourrais|pouvez|pourriez) )(me|nous) rappeler|tu (me|nous) rappelles|rappel(le|ez)[- ]moi|un rappel|pr[eé]v(iens|enez)[- ]moi|avertis[- ]moi', 'my pc': 'mon (pc|ordinateur|ordi|portable|disque( dur)?)|ma batterie',
    'what can you do': "qu['’]est-ce que (tu peux|vous pouvez) faire|que (peux-tu|pouvez-vous|sais-tu) faire|tu (peux|sais) faire quoi",
    'who are you': "qui es-tu|qui [eê]tes-vous|t['’]es qui|tu es qui",
    'heads or tails': 'pile ou face',
    'read the text': "(lis|lire|lisez) le texte|texte (de|dans|sur) l['’](image|photo)|extrai[st] le texte",
    'remember that': 'souviens-toi que|rappelle-toi que|retiens que',
    'last time': "la derni[eè]re fois|conversations? pr[eé]c[eé]dentes?|discussions? pr[eé]c[eé]dentes?",
    'reverse engineer': 'r[eé]tro-?ing[eé]nierie|ing[eé]nierie inverse',
    'can you': 'peux-tu|pouvez-vous|tu peux|vous pouvez|est-ce que tu peux',
    'do you have': 'as-tu|avez-vous|tu as|vous avez',
    your: 'tes|vos|votre', what: 'quels?|quelles?', tools: 'outils?', features: 'fonctionnalit[eé]s|fonctions', plugins: 'greffons',
    skills: 'comp[eé]tences|capacit[eé]s',
    see: 'voir|vois', remember: 'souvenir|souviens|rappeler|rappelles', search: 'chercher|cherche|rechercher|recherche', read: 'lire|lis', open: 'ouvrir|ouvre',
    use: 'utiliser|utilise', run: 'ex[eé]cuter|ex[eé]cute', install: 'installer|installe', make: 'faire|fais|cr[eé]er|cr[eé]e|g[eé]n[eè]re~|construi~',
    write: '[eé]crire|[eé]cris', edit: 'modifier|modifie|[eé]diter|[eé]dite', fix: 'corriger|corrige|r[eé]parer|r[eé]pare', delete: 'supprimer|supprime|effacer|efface',
    check: 'v[eé]rifier|v[eé]rifie',
    file: 'fichiers?', folder: 'dossiers?|r[eé]pertoires?', app: 'applications?|appli', website: 'site web|site internet', project: 'projets?', error: 'erreurs?',
    dice: 'd[eé]s|dé', throw: 'lance~|jette~', sided: 'faces', times: 'fois', coin: 'pi[eè]ces?',
    palette: 'palette de couleurs', colors: 'couleurs', screenshot: "capture d['’][eé]cran",
    presentation: 'pr[eé]sentation|diaporama', spreadsheet: 'tableur|feuille de calcul', note: 'prise de notes',
    memory: 'm[eé]moire', access: 'acc[eè]s',
    'this chat': 'cette (discussion|conversation)|ce chat', 'my chats': 'mes (discussions|conversations|chats)|ma (discussion|conversation)|(vieilles|anciennes) (discussions|conversations)', rename: 'renomme(r|z)?|change(r|z)? le nom', setting: 'param[eè]tres?|r[eé]glages?', download: 't[eé]l[eé]charge(r|z)?', unzip: 'd[eé]compresse(r|z)?|d[eé]zippe(r|z)?', archive: 'archive(r|z)',
  },
  de: {
    'draw a picture': 'zeichn(e|en|et)( mir| uns)?|male? (mir|uns|bitte|ein|eine|einen)|skizzier(e|en)', 'remind me': '(?<=(du|sie|bitte) (mich|uns) (.{0,80} )?)erinnern|erinner(e|t|st du)? (mich|uns)|erinnerung (an|in|um|f[uü]r)|benachrichtig(e|t) (mich|uns)|(sag|gib) mir bescheid', 'my pc': 'mein(e|em|en)? (pc|rechner|computer|laptop|notebook|festplatte|akku|grafikkarte)',
    'what can you do': 'was kannst du( alles)?( machen| tun)?|was k[oö]nnen sie|wobei kannst du (mir )?helfen',
    'who are you': 'wer bist du|wer sind sie',
    'heads or tails': 'kopf oder zahl',
    'read the text': '(lies|lese) den text|text (im|auf dem|aus dem) (bild|foto)',
    'remember that': 'merk dir|merke dir|denk daran, dass',
    'last time': 'letztes mal|beim letzten mal|fr[uü]heren? (chats?|gespr[aä]che?|unterhaltung(en)?)',
    'reverse engineer': 'reverse engineering|zur[uü]ckentwickeln',
    'throw dice': 'w[uü]rfle|w[uü]rfeln',
    'can you': 'kannst du|k[oö]nnen sie|k[oö]nntest du',
    'do you have': 'hast du|haben sie',
    your: 'deine?n?|ihre?n?', what: 'welche[nrs]?|was f[uü]r', tools: 'werkzeuge?', features: 'funktionen', plugins: 'erweiterungen',
    skills: 'f[aä]higkeiten|kompetenzen',
    see: 'sehen|siehst', remember: 'erinnern|erinnerst|merken|merkst', search: 'suchen|such|suche', read: 'lesen|lies', open: '[oö]ffnen|[oö]ffne',
    use: 'benutzen|benutze|verwenden|verwende|nutzen|nutze', run: 'ausf[uü]hren|starten|starte', install: 'installieren|installiere',
    make: 'machen|mach|mache|erstellen|erstelle|erzeugen|erzeuge|bauen|baue|generiere~', write: 'schreiben|schreib|schreibe',
    edit: 'bearbeiten|bearbeite|[aä]ndern|[aä]ndere', fix: 'beheben|behebe|reparieren|repariere|korrigieren|korrigiere|fixen', delete: 'l[oö]schen|l[oö]sche',
    check: 'pr[uü]fen|pr[uü]fe|[uü]berpr[uü]fen|checken',
    file: 'dateien|datei', folder: 'ordner|verzeichnis(se)?', code: 'quellcode', app: 'anwendungen|anwendung|programm', website: 'webseiten?|internetseite', project: 'projekte?', error: 'fehler',
    dice: 'w[uü]rfel', throw: 'wirf|werfen|wirft', sided: 'seitigen?|seitig', times: 'mal', coin: 'm[uü]nzen?',
    palette: 'farbpalette', colors: 'farben', image: 'bild(er|es)?|fotos?', screenshot: 'bildschirmfotos?|bildschirmaufnahmen?',
    presentation: 'pr[aä]sentation(en)?|folien', spreadsheet: 'tabellenkalkulation|tabelle', document: 'dokument(e)?', note: 'notiz(en)?',
    memory: 'ged[aä]chtnis|speicher', access: 'zugriff',
    'this chat': 'diese[nsr]? (chat|gespr[aä]ch|unterhaltung)', 'my chats': '(meine?|alle|alte)n? (alten )?(chats|gespr[aä]che|unterhaltungen)|(mein|meinen|meine) (chat|gespr[aä]ch|unterhaltung)', rename: 'umbenenn(en|e)|benenn(e|en)?(?= .{1,60} um)', setting: 'einstellung(en)?', download: 'herunterladen|runterladen|(he)?runter zu laden|lade?(?= .{1,60} (he)?runter)', unzip: 'entpack(e|en|t)|entzipp(e|en)', archive: 'archivier(e|en)',
  },
  ru: {
    'draw a picture': 'нарису(й|йте)|нарисовать|рисуй|изобрази(те)?', 'remind me': 'напомнить (мне|нам)|(мне|нам) напомнить|напомни(те)?|напоминани~|сообщи(те)? мне когда|уведоми(те)?', 'my pc': 'мо(й|ем|ём|его|ему) (пк|комп~|ноутбук~|диск~)|моя батарея',
    'what can you do': 'что (ты|вы) (умеешь|можешь|умеете|можете)( делать)?|чем (ты |вы )?(можешь|можете) помочь', 'who are you': 'кто (ты|вы)( такой)?',
    'heads or tails': 'ор[её]л или решка', 'read the text': 'прочитай текст|текст (на|с) (картинк~|изображени~|фото~)', 'remember that': 'запомни,? что',
    'last time': 'в прошлый раз|прошлом разговоре|предыдущ~ (чат~|разговор~)', 'reverse engineer': 'реверс-?инжиниринг~|обратн~ разработк~',
    'can you': 'можешь|можете|умеешь', 'do you have': 'у (тебя|вас) есть', your: 'твои|ваши|твой|ваш', what: 'какие|что за', tools: 'инструмент~',
    features: 'функци~|возможност~', plugins: 'плагин~|расширени~', skills: 'навык~|умени~', see: 'видеть|видишь|посмотреть|посмотри', remember: 'помнить|помнишь|запомни~',
    search: 'найди|найти|поиск~|искать|ищи', read: 'прочитай|читать|прочитать', open: 'открой|открыть', use: 'используй|использовать', run: 'запусти|запустить|выполни',
    install: 'установи|установить', make: 'сделай|сделать|создай|создать|построй', write: 'напиши|написать', edit: 'измени|изменить|отредактируй', fix: 'исправь|исправить|почини',
    delete: 'удали|удалить', check: 'проверь|проверить', file: 'файл~', folder: 'папк~', code: 'код~', app: 'приложени~|программ~', website: 'сайт~|веб-страниц~',
    project: 'проект~', error: 'ошибк~', dice: 'кубик~|кости|кость', throw: 'брось|бросить|кинь|подбрось', sided: 'гранн~', times: 'раз', coin: 'монет~',
    palette: 'палитр~', colors: 'цвет~', image: 'изображени~|картинк~|фото~|снимк~', screenshot: 'скриншот~|снимок экрана', presentation: 'презентаци~',
    spreadsheet: 'таблиц~', document: 'документ~', note: 'заметк~', memory: 'памят~', access: 'доступ~',
    'this chat': 'эт(от|у) (чат|беседу|разговор)', 'my chats': '(мои|старые|все) (чаты|беседы|разговоры)|(мой|мою) (чат|беседу|разговор)', rename: 'переименуй(те)?|переименовать', setting: 'настройк~', download: 'скача(й|йте|ть)|загрузи(ть|те)?', unzip: 'распаку(й|йте)|распаковать|разархивируй(те)?', archive: '(за)?архивируй(те)?|(за)?архивировать',
  },
  ja: {
    'draw a picture': '(絵を|絵|イラストを)?描(いて|け|いてください|いてくれ)', 'remind me': 'リマインド|(?<=[時分]に)(知らせて|教えて)|思い出させて|後に(知らせて|教えて)|通知して', 'my pc': '(私の|僕の|俺の|この|自分の)(パソコン|PC|ノートパソコン)|パソコン(が|の)',
    'what can you do': '何ができ|なにができ|何が出来|どんなことができ', 'who are you': 'あなたは(誰|だれ)|君は(誰|だれ)', 'heads or tails': '表か裏|表裏',
    'read the text': '文字を読|テキストを読|画像の文字|文字起こし', 'remember that': '覚えておいて|覚えといて', 'last time': '前回|この前の(会話|チャット)|以前の(会話|チャット)',
    'reverse engineer': 'リバースエンジニアリング|リバエン|逆解析', 'can you': 'できますか|できる[?？]', 'do you have': 'ありますか', your: 'あなたの|君の',
    what: 'どんな|どのような', tools: 'ツール|道具', features: '機能', plugins: 'プラグイン|拡張機能', skills: 'スキル|能力', see: '見れ|見られ|見え',
    remember: '覚え', search: '検索|探して|調べて', read: '読んで|読め|読む', open: '開いて|開く', use: '使って|使う|使え', run: '実行', install: 'インストール',
    make: '作って|作る|作成|生成|作れ', write: '書いて|書く', edit: '編集|変更', fix: '修正|直して', delete: '削除|消して', check: '確認|チェック',
    file: 'ファイル', folder: 'フォルダ', code: 'コード', app: 'アプリ', website: 'ウェブサイト|ホームページ', project: 'プロジェクト', error: 'エラー',
    dice: 'サイコロ|さいころ|ダイス', throw: '振って|振る|転がして|投げて', sided: '面', times: '回', coin: 'コイン|硬貨', palette: 'パレット|配色', colors: '色',
    image: '画像|写真', screenshot: 'スクリーンショット|スクショ', presentation: 'プレゼン(テーション)?|スライド', spreadsheet: 'スプレッドシート|表計算',
    document: 'ドキュメント|文書', note: 'ノート|メモ', memory: 'メモリ|記憶',
    'this chat': 'この(チャット|会話)', 'my chats': '(私の|古い|全部の)(チャット|会話)|(?<=について(の)?)(チャット|会話)', rename: '(の)?名前を(変え|変更)(て|る)?|(?<=名前を.{1,30})(変えて|変更して)|改名|リネーム', setting: '設定', download: 'ダウンロード', unzip: '解凍|展開', archive: 'アーカイブ',
  },
  zh: {
    'draw a picture': '(帮我|幫我|请|請|给我|給我)?(?<![动動漫油版壁绘繪国國])(画|畫)(一|个|個|张|張|幅|只|隻|条|條|出)|(帮我|幫我|请|請|给我|給我)(画|畫)', 'remind me': '提醒我|通知我|(设置|設定|添加|新建)提醒|提醒一下', 'my pc': '我的?(电脑|電腦|笔记本|筆電|硬盘|硬碟|电池|電池)',
    'what can you do': '你(能|可以|会|會)(做|干|幹)(什么|什麼|啥)', 'who are you': '你是(谁|誰)', 'heads or tails': '正面(还是|還是)反面|正反面',
    'read the text': '(识别|識別|读取|讀取|提取)文字|图片里的字|圖片裡的字', 'remember that': '(记住|記住)', 'last time': '上次|之前的(对话|對話|聊天)',
    'reverse engineer': '逆向工程|逆向', 'can you': '你(能|可以|会|會)|能不能|可不可以', 'do you have': '你有', your: '你的', what: '什么|什麼|哪些',
    tools: '工具', features: '功能', plugins: '插件|外掛|擴充功能', skills: '技能|能力', see: '看到|看见|看見|查看', remember: '记得|記得',
    search: '搜索|搜尋|查找', read: '读取|讀取|阅读|閱讀', open: '打开|打開', run: '运行|運行|执行|執行', install: '安装|安裝',
    make: '创建|創建|生成|制作|製作|做一个|做一個|写一个|寫一個', write: '写|寫', edit: '编辑|編輯|修改', fix: '修复|修復|修正', delete: '删除|刪除',
    check: '检查|檢查', file: '文件|檔案', folder: '文件夹|資料夾|目录|目錄', code: '代码|代碼|程式碼', app: '应用|應用|程序|程式|软件|軟體',
    website: '网站|網站|网页|網頁', project: '项目|專案|項目', error: '错误|錯誤|报错|報錯', dice: '骰子|色子', throw: '掷|擲|扔|摇|搖',
    sided: '面', times: '次', coin: '硬币|硬幣', palette: '调色板|調色盤|配色', colors: '颜色|顏色', image: '图片|圖片|图像|圖像|照片',
    screenshot: '截图|截圖|屏幕截图|螢幕截圖', presentation: '演示文稿|簡報|幻灯片|幻燈片', spreadsheet: '电子表格|電子表格', document: '文档|文檔',
    note: '笔记|筆記', memory: '记忆|記憶',
    'this chat': '(这个|這個|此|本)(聊天|对话|對話)', 'my chats': '(我的|旧的?|舊的?|所有)(聊天|对话|對話)|(?<=(关于|關於).{1,20}的)(聊天|对话|對話)', rename: '重命名|改名|重新命名', setting: '设置(?!提醒)|設定(?!提醒)', download: '下载|下載', unzip: '解压|解壓', archive: '归档|歸檔',
  },
  ko: {
    'draw a picture': '그려\\s*(줘|주세요|줄래|봐|라)|그림\\s*(을\\s*)?그려', 'remind me': '리마인드|(?<=(시|분)에\\s*(.{0,30}라고\\s*)?)알려\\s*(줘|주세요|줄래|주실래)|상기시켜|(분|시간|시|초)\\s*(뒤|후)에\\s*알려|알림\\s*(설정|맞춰|보내)', 'my pc': '(내|제|이)\\s*(컴퓨터|피시|노트북|PC)',
    'what can you do': '(뭘|무엇을|뭐) (할|해 줄|해줄) 수 있', 'who are you': '(너는|넌|당신은) 누구', 'heads or tails': '앞면(이나| 아니면)? ?뒷면',
    'read the text': '(글자|텍스트|글씨)(를)? 읽', 'remember that': '기억해 ?(둬|줘)', 'last time': '지난번|저번에|이전 대화', 'reverse engineer': '리버스 엔지니어링|역공학',
    'can you': '할 수 있(어|나요|니)|해 ?줄 수 있', your: '너의|당신의', what: '어떤|무슨', tools: '도구|툴', features: '기능', plugins: '플러그인|확장 프로그램',
    skills: '스킬|능력', remember: '기억', search: '검색|찾아', read: '읽어', open: '열어', run: '실행', install: '설치', make: '만들어|만들|생성',
    write: '써 ?줘|작성', edit: '편집', fix: '고쳐|수정', delete: '삭제|지워', check: '확인|검사', file: '파일', folder: '폴더', code: '코드',
    app: '앱|애플리케이션|어플', website: '웹사이트|사이트', project: '프로젝트', error: '오류|에러', dice: '주사위', throw: '굴려|던져', sided: '면체',
    times: '번', coin: '동전', palette: '팔레트|색상표', colors: '색상|색깔', image: '이미지|사진|그림', screenshot: '스크린샷|화면 캡처',
    presentation: '프레젠테이션|발표 자료|슬라이드', spreadsheet: '스프레드시트|엑셀', document: '문서', note: '노트|메모', memory: '메모리',
    'this chat': '이\\s*(채팅|대화)', 'my chats': '(내|오래된|모든)\\s*(채팅|대화)|(?<=(에 대한|에 관한) )(채팅|대화)', rename: '이름(을)?\\s*(바꿔|바꾸|변경)|(?<=이름(을|를)?\\s.{0,30})(바꿔|바꾸|변경)', setting: '설정', download: '다운로드|내려받', unzip: '압축\\s*(을\\s*)?(풀|해제)', archive: '보관(해|하)',
  },
};
// Written without spaces between words (or with particles stuck to them): matched anywhere in the text.
const ANYWHERE = new Set(['ja', 'zh', 'ko']);
// The order the English is tried in: phrases before the single words inside them.
const FIRST = ['draw a picture', 'remind me', 'my pc', 'this chat', 'my chats', 'rename', 'what can you do', 'who are you', 'heads or tails', 'read the text', 'remember that', 'last time', 'reverse engineer', 'throw dice', 'can you', 'do you have'];

// Each rule in two forms. exact: with whole words, written in every alphabet's letters; building one takes about a
// millisecond, and there are over 500. rough: only the words themselves, quick to build; where it finds nothing, exact
// wouldn't either ("~" is any rest without a space there). So exact is built the first time its words really occur.
const finds = (r, text) => { r.rough ||= new RegExp(r.words.replace(/~/g, '\\S*'), 'iu'); return r.rough.test(text); };
const exact = (r) => r.exact ||= new RegExp(ANYWHERE.has(r.lang) ? `(?:${full(r)})` : `(?<![\\p{L}\\p{M}\\p{N}])(?:${full(r)})(?![\\p{L}\\p{M}\\p{N}])`, 'giu');
const full = (r) => r.words.replace(/~/g, '[\\p{L}\\p{M}]*');

let RULES = null;
// Every language's phrases first ("qué puedes hacer" before the single words in it), then the single words.
function rules() {
  if (RULES) return RULES;
  const all = [];
  for (const [lang, words] of Object.entries(LEX)) {
    for (const en of Object.keys(words)) {
      all.push({ lang, en, words: words[en].replace(/ /g, '\\s+'), rank: FIRST.includes(en) ? FIRST.indexOf(en) : FIRST.length });
    }
  }
  RULES = all.map((r, i) => [r, i]).sort((a, b) => a[0].rank - b[0].rank || a[1] - b[1]).map(([r]) => r);
  return RULES;
}

// English words and names that are also in the lists above, or begin like a word there: "presentation" is French too,
// "palette" and "installed" fit an Indonesian stem, "such" is German for "search", "USA" and "Lee" are Spanish for "use" and
// "read". They say nothing about the language ("Create a presentation about cheese" was answered in French), and in an English
// message they mean what they say ("throw the pieces away" flipped a coin).
const ENGLISH_TOO = new RegExp(`^(?:${['plugins?', 'install\\w*', 'palettes?', 'presentations?', 'slides', 'applications?', 'pieces?', 'reverse\\s+engineering', 'such', 'lies', 'faces', 'cores', 'tens', 'rode',
  'pastas?', 'souvenirs?', 'lance\\w*', 'lancas\\w*', 'lanzarote', 'genera', 'mach', 'leia', 'lee', 'usa', 'ver', 'kali', 'cree', 'des', 'faire', 'jetted', 'bikinis?', 'construing',
  'cari(?:ng|b|c|es|llon)\\w*', 'tira(?:de|mi|na)\\w*', 'rolando'].join('|')})$`, 'i');
// Words only an English message has, for telling one with a foreign name in it ("a report about Zürich") from a foreign one.
const ENGLISH = new Set('the and are were you your what why how this that these those with have don\'t i\'m it\'s of to for my does did can could would should from they she there their our please pls thanks who when where which about into create make build write show give find tell need want get put read search throw toss flip'.split(' '));
// Little words that lang.js leaves out, for telling whose word "slides" is in "slides sobre gatos".
const LITTLE = { de: 'im nach von aus bei zum zur vom', es: 'sobre desde hasta', pt: 'sobre pelo pela ao', fr: 'au aux cet chez', id: 'tentang pada oleh' };
const wordsOf = (t) => new Set(String(t).toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) || []);
const english = (words) => [...words].filter((w) => ENGLISH.has(w)).length;

const memo = new Map();
function read(text) {
  const t = String(text || '');
  if (t.length > 3000) return { said: t, lang: '', hits: 0 }; // a paste or code: the checks skip long messages anyway
  if (memo.has(t)) return memo.get(t);
  // Which language: the one with the most of its own words in the message (each language checked on its own, as
  // Spanish and Italian share "dado"); a tie goes to the language the little words point to. A word that is English too
  // counts only next to a sure one or a little word of that language ("presentation sur les chats"), and a message with
  // more English words than that is English.
  const sure = {}; const both = {}; const seen = new Set();
  for (const r of rules()) {
    if (!finds(r, t)) continue;
    const re = exact(r); re.lastIndex = 0; const found = [...t.matchAll(re)].map((m) => m[0].trim()); if (!found.length) continue;
    for (const w of found) seen.add(w.toLowerCase());
    const list = found.every((w) => ENGLISH_TOO.test(w)) ? both : sure; list[r.lang] = (list[r.lang] || 0) + 1;
  }
  let top = '';
  if (seen.size) {
    const all = wordsOf(t); const guess = detectLang(t);
    const little = (l) => [...all].filter((w) => !seen.has(w) && !ENGLISH.has(w) && ((isStopword(w, l) && !isStopword(w, 'en')) || (LITTLE[l] || '').split(' ').includes(w))).length;
    const own = {}; for (const l of new Set([...Object.keys(sure), ...Object.keys(both)])) own[l] = (sure[l] || 0) + (both[l] && (sure[l] || guess === l || little(l)) ? both[l] : 0);
    const best = Math.max(0, ...Object.values(own));
    if (best && best >= english(all)) {
      const tied = Object.keys(own).filter((l) => own[l] === best);
      top = tied.includes(guess) ? guess : tied.sort((a, b) => little(b) - little(a))[0];
    }
  }
  let out = t.replace(/？/g, '?').replace(/！/g, '!').replace(/。/g, '. ').replace(/，/g, ', ');
  const words = [];
  // Swapped words become markers first, so a later rule never matches inside English already put in.
  for (const r of rules()) if (finds(r, out)) out = out.replace(exact(r), (w) => { if (!top && ENGLISH_TOO.test(w.trim())) return w; words.push(r.en); return ` \u0001${words.length - 1}\u0002 `; });
  const said = words.length ? out.replace(/\u0001(\d+)\u0002/g, (m, i) => words[i]).replace(/[ \t]{2,}/g, ' ').trim() : t;
  const res = { said, lang: top, hits: words.length };
  if (memo.size > 300) memo.clear();
  memo.set(t, res);
  return res;
}
// The message as the English checks read it (the same text when nothing was swapped).
export const intentText = (text) => read(text).said;
// The language the swapped words came from ('id', 'ja', 'es'…), or '' when none were.
export const intentLang = (text) => read(text).lang;
// The language a request is written in, for an answer or a file in the same one. intentLang knows short requests ("buat
// presentasi tentang keju"); an English sentence with a foreign name in it ("a presentation about Käse") stays English.
export function writtenIn(text) {
  const own = intentLang(text); if (own) return own;
  const guess = detectLang(text); if (guess === 'en') return guess;
  const words = wordsOf(text); const n = english(words);
  return n >= 2 && n > [...words].filter((w) => isStopword(w, guess) && !isStopword(w, 'en')).length ? 'en' : guess;
}
// For tests: every language with words here.
export const INTENT_LANGS = Object.keys(LEX);
