// Hidden plugins: how jokes look in other languages, for the joke plugin.
// Every list covers English, Indonesian/Malay, Spanish, Portuguese, French, German, Italian, Dutch, Russian, Japanese,
// Korean and Chinese where the language has the form. They are checked in every language at once: a short message
// can't always be told apart ("chiste?"), and these phrases don't collide across languages.

// \b that works with accented letters and Cyrillic (the letters these patterns are made of). A small explicit class,
// not \p{L}: with \p{L} every pattern took milliseconds on a long message, and there are dozens of them.
const L = '[a-zà-öø-ÿĀ-ɏ\\u0400-\\u04ff0-9]';
const B = `(?:(?<=${L})(?!${L})|(?<!${L})(?=${L}))`;
const rx = (re) => new RegExp(re.source.replace(/\\b/g, B), 'i');
const any = (list, text) => list.some((re) => re.test(text));

// Riddle-shaped joke setups: [pattern, score]. 3+ is surely a joke, 2 is probably one.
export const SHAPES_INTL = [
  // Indonesian / Malay (tebak-tebakan)
  [rx(/^(?:\S+ )?apa (?:yang|yg) .{3,60}\?$/), 2], [rx(/^apa bedanya .{2,40} (?:sama|dengan|dan|ama) .{2,40}\?$/), 2], [rx(/^apa bedanya (?:kamu|lo|lu|elu|dia|aku) /), 4],
  [rx(/^(?:tau|tahu) (?:gak|nggak|ga|enggak|tidak|ngga|ndak),? .{3,80}\?$/), 2], [rx(/^(?:kenapa|mengapa|knp|napa) (?:ayam|bebek|zombie|zombi|matahari|superman|batman|kucing|ikan|sapi|semut|gajah|nyamuk|hantu|pocong|kuntilanak|tuyul)\b/), 3],
  [rx(/\bbapak[- ]?bapak\b.*\?$/), 2],
  // Spanish
  [rx(/^¿?por ?qu[ée] (?:el|la|los|las|un|una) .{2,40}\?$/), 1], [rx(/^¿?qu[ée] le dijo (?:un|una|el|la) .{2,30} a (?:otro|otra|la|el|un|una|su)\b/), 4],
  [rx(/^¿?cu[áa]l es el colmo de\b/), 5], [rx(/^¿?c[óo]mo se dice .{2,30} en (?:japon[ée]s|chino|ruso|alem[áa]n|franc[ée]s|[áa]rabe|ingl[ée]s|africano)\b/), 4],
  [rx(/^¿?qu[ée] hace (?:un|una) .{2,30} en (?:un|una|el|la)\b/), 2], [rx(/^¿?en qu[ée] se parecen?\b/), 3], [rx(/^van dos y\b/), 5],
  [rx(/^(?:mam[áa],? mam[áa]|pap[áa],? pap[áa])\b/), 4], [rx(/\bentra (?:en|a) un bar\b/), 5], [rx(/^¿?cu[áa]l es la diferencia entre\b/), 1],
  // Portuguese
  [rx(/^por ?qu[ée] (?:o|a|os|as) .{2,40}\?$/), 1], [rx(/^o que (?:o|a|um|uma) .{2,30} (?:disse|falou) (?:para|pra|pro|ao|à) (?:o|a|outro|outra)\b/), 4],
  [rx(/^qual (?:[ée] )?o c[úu]mulo d[aoe]\b/), 5], [rx(/^o que [ée],? o que [ée]\b/), 5], [rx(/^qual (?:[ée] )?a diferen[çc]a entre\b/), 1],
  [rx(/\bentra (?:num|em um|no) bar\b/), 5], [rx(/^(?:[ée] )?pav[êe] ou pac[ou]m[êe]/), 5],
  // French
  [rx(/^pourquoi (?:le|la|les|un|une|l') ?.{2,40}\?$/), 1], [rx(/^qu'?est-ce qui est (?:jaune|vert|rouge|blanc|noir|bleu|petit|grand|marron|orange|rose)\b/), 4],
  [rx(/^quel est le comble (?:d[eu']|pour)/), 5], [rx(/^(?:monsieur|m\.) et madame .{2,30} ont (?:un|une|deux|trois) (?:fils|filles?|enfants?)\b/), 5],
  [rx(/^c'?est l'?histoire d'?(?:un|une)\b/), 4], [rx(/^que dit (?:un|une|le|la) .{2,30}(?: à| quand)\b/), 3], [rx(/\bentre dans un bar\b/), 5],
  [rx(/^tu connais l'?histoire\b/), 3], [rx(/^quelle est la diff[ée]rence entre\b/), 1],
  // German
  [rx(/^warum (?:ging|geht|hat|ist|sind|haben|können|kann|tragen|trägt|fliegt|lief|läuft) (?:das|der|die|ein|eine)? ?.{2,40}\?$/), 1],
  [rx(/^was (?:ist|sind) (?:grün|gelb|rot|blau|weiß|schwarz|braun|orange|klein|groß|rosa) und\b/), 5], [rx(/^was (?:sagt|macht) (?:ein|eine|der|die|das) .{2,30}(?: zu| am| im| in| wenn|\?)/), 3],
  [rx(/^treffen sich (?:zwei|drei)\b/), 5], [rx(/^kommt ein .{2,30} in (?:eine|die) (?:bar|kneipe)\b/), 5], [rx(/^sagt (?:der|die|das) .{2,20} zu[mr]?\b/), 4],
  [rx(/^wie nennt man (?:ein|eine|einen)\b/), 2], [rx(/^was ist der unterschied zwischen\b/), 1],
  // Italian
  [rx(/^perch[ée] (?:il|lo|la|i|gli|le|un|una) .{2,40}\?$/), 1], [rx(/^qual (?:[èe]|e') il colmo (?:per|di|del|della)\b/), 5],
  [rx(/^cosa (?:dice|fa) (?:un|una|il|la) .{2,30}(?: a| in| quando|\?)/), 3], [rx(/^che differenza c'?[èe] tra\b/), 1], [rx(/\bentra in un bar\b/), 5],
  // Dutch
  [rx(/^waarom (?:ging|gaat|is|zijn|heeft|kan) (?:de|het|een) .{2,40}\?$/), 1], [rx(/^wat (?:zegt|doet) (?:een|de|het) .{2,30}(?: tegen| als| in|\?)/), 3],
  [rx(/\bloopt (?:een|in) (?:café|bar|kroeg)\b/), 5],
  // Russian
  [rx(/^почему (?:курица|петух|слон|рыба|скелет|корова|утка|программисты?|математики?|ёжик|ежик)\b/), 3], [rx(/^(?:встречаются|встретились) (?:два|две|три)\b/), 5],
  [rx(/^(?:заходит|приходит) (?:мужик|человек|программист|улитка|медведь|скелет|лошадь)\b/), 5], [rx(/^что (?:сказал|говорит|сказала) .{2,30} (?:другому|другой|когда)\b/), 3],
  [rx(/^штирлиц\b/), 5], [rx(/^в ч[её]м разница между\b/), 1],
  // Japanese, Korean, Chinese
  [/(?:なぞなぞ|ナゾナゾ)/u, 5], [/(?:なーんだ|なあんだ)[？?]?$/u, 4], [/^.{1,20}(?:は|って)(?:なんだ|何でしょう|なにか)[？?]$/u, 3],
  [/(?:넌센스|난센스) ?퀴즈/u, 5], [/^.{1,20}(?:이|가|은|는) (?:넘어지면|웃으면|울면|죽으면|화나면|싸우면)\??$/u, 4], [/^세상에서 가장 .{1,20}(?:은|는)\??$/u, 4],
  [/(?:脑筋急转弯)/u, 5], [/^小明/u, 3], [/^什么(?:动物|东西|人|水果|鱼|菜|字|车|门|书|花|海|帽子|路|鸟|狗|猫)(?:最|不|会|能|没|越)/u, 4], [/(?:猜一猜|打一(?:字|物|成语))/u, 3],
  [/^为什么(?:企鹅|鸡|小明|熊猫|鱼|猫|狗|蚊子).{1,20}[？?]$/u, 3],
];
// Things jokes in other languages make talk, cross roads and walk into bars.
export const SUBJECTS_INTL = rx(/\b(?:ayam|bebek|zombie|zombi|hantu|kucing|ikan|sapi|semut|gajah|pollo|gallina|pez|peces|esqueleto|vampiro|fantasma|abeja|vaca|pato|plátano|platano|elefante|galinha|jacaré|jacare|esqueleto|poulet|poule|poisson|squelette|vache|canard|éléphant|elephant|huhn|elefant|skelett|fisch|kuh|ente|pollo|pesce|scheletro|mucca|anatra|kip|vis|курица|рыба|слон|скелет|корова|утка)\b/);

// "Tell me a joke"
export const ASK_INTL = [
  rx(/\b(?:ceritain|ceritakan|kasih|kasi|bikin|bikinin|buatin|buat|mau|minta|ada|tau|punya)\b.{0,30}\b(?:jokes?|lelucon|lawakan|candaan|tebak-?tebakan|tebakan|plesetan|gombalan|gombal|receh|lucu|teka-?teki)\b/),
  rx(/\bjokes? bapak[- ]?bapak\b|\b(?:jokes?|lelucon) (?:receh|garing|gelap|dark)\b|^\W*(?:main |ayo |yuk )?(?:tebak-?tebakan|teka-?teki|lelucon|lawakan|gombalan|gombal)(?: dong| yuk| ah| lagi| bapak-?bapak)?\W*$/),
  rx(/\b(?:cu[ée]ntame|dime|cuenta|cont[áa]me|echa|ech[áa]te|sabes|quiero|dame|tienes)\b.{0,30}\b(?:chistes?|bromas?|adivinanzas?|piropos?)\b|\bhazme re[íi]r\b/),
  rx(/\b(?:conta|me conta|conte|fala|manda|quero|sabe|tem)\b.{0,30}\b(?:piadas?|charadas?|trocadilhos?|cantadas?|adivinhas?)\b|\bme fa[çc]a rir\b/),
  rx(/\b(?:raconte|racontes|dis|donne|fais|connais|t'as|as-tu)\b.{0,30}\b(?:blagues?|devinettes?|calembours?|jeux? de mots|histoires? dr[ôo]les?|phrases? de drague)\b|\bfais-moi rire\b/),
  rx(/\b(?:erz[äa]hl|sag|kennst|hast du|gib|mach)\b.{0,30}\b(?:witze?|flachwitze?|wortwitze?|r[äa]tsel|anmachspr[üu]che?)\b|\bbring mich zum lachen\b/),
  rx(/\b(?:raccontami|racconta|dimmi|fammi|conosci|sai)\b.{0,30}\b(?:barzellett[ae]|battut[ae]|freddur[ae]|indovinell[oi]|giochi? di parole)\b|\bfammi ridere\b/),
  rx(/\b(?:vertel|zeg|ken je|geef)\b.{0,30}\b(?:mop|moppen|grap|grapje|raadsel|woordgrap)\b/),
  rx(/(?:расскажи|скажи|давай|знаешь|пошути|придумай).{0,30}(?:анекдот|шутк|каламбур|загадк)|рассмеши/),
  /(?:ジョーク|冗談|ダジャレ|だじゃれ|駄洒落|親父ギャグ|おやじギャグ|ギャグ|笑い話|なぞなぞ|小話).{0,10}(?:言って|教えて|ちょうだい|お願い|して|出して|聞かせて|ください)|笑わせて/u,
  /(?:농담|아재 ?개그|개그|유머|말장난|넌센스 ?퀴즈|웃긴 (?:얘기|이야기)|드립).{0,10}(?:해 ?줘|해 ?주세요|알려 ?줘|좀|하나|해봐)|웃겨 ?줘/u,
  /(?:讲|说|来|给我|讲个|说个|来个).{0,6}(?:笑话|段子|冷笑话|谐音梗|脑筋急转弯|土味情话|地狱笑话)|逗我笑/u,
];
// "Another one"
export const MORE_INTL = [
  rx(/^\W*(?:lagi|satu lagi|lagi dong|lanjut|terus|otro|otra|uno m[áa]s|otro m[áa]s|outra|outro|mais uma|mais um|encore|une autre|encore une|noch (?:einen|einer|eins|mal)|nochmal|un'?altra|ancora|un altro|nog een|nog eentje|ещ[её](?: одну| один| давай)?)\W*$/),
  /^(?:もう一つ|もう1つ|もう一回|もっと|他には)/u, /^(?:하나 더|또|더 해 ?줘|또 해 ?줘)/u, /^(?:再来一个|再讲一个|再说一个|再来)/u,
];
// "I don't get it" / "explain the joke"
export const EXPLAIN_INTL = [
  rx(/\b(?:gak|nggak|ga|enggak|tidak|ngga|kurang)\b (?:ngerti|paham|mudeng|nangkep)|\bmaksudnya (?:apa|gimana)\b|\bjelasin\b|\bjelaskan\b|\bapa lucunya\b|\blucunya di ?mana\b/),
  rx(/\bno (?:lo )?(?:entiendo|entend[íi]|pillo|pill[ée]|capto|capt[ée])\b|\bexpl[íi]ca(?:me)?(?: el chiste)?\b|\bqu[ée] tiene de gracioso\b|\bd[óo]nde est[áa] la gracia\b/),
  rx(/\bn[ãa]o entendi\b|\bexplica a piada\b|\bqual (?:[ée] )?a gra[çc]a\b|\bn[ãa]o peguei\b/),
  rx(/\b(?:j'?ai |j )?pas compris\b|\bje (?:ne )?comprends pas\b|\bexplique(?:-moi)? la blague\b|\bc'est quoi la blague\b|\bqu'est-ce qui est dr[ôo]le\b/),
  rx(/\b(?:versteh|kapier)e? (?:ich )?(?:den witz )?nicht\b|\berkl[äa]r(?: mir)? den witz\b|\bwas ist (?:daran|da) (?:lustig|witzig)\b|\bwo ist die pointe\b/),
  rx(/\bnon (?:l'?)?ho capit[oa]\b|\bnon capisco\b|\bspiega(?:mi)? la battuta\b|\bcosa c'?[èe] da ridere\b/),
  rx(/\bsnap (?:ik )?(?:het )?niet\b|\bleg (?:de grap )?uit\b|\bwat is (?:er )?grappig\b/),
  rx(/\bне (?:понял|поняла|понимаю|догнал)\b|\bобъясни\b|\bв ч[её]м (?:соль|прикол|шутка)\b/),
  /(?:意味が?わから|意味分から|わかんない|どういう意味|説明して|何が面白い|どこが面白い)/u, /(?:이해가 안|무슨 뜻|무슨 말이|설명해|뭐가 웃겨|어디가 웃)/u, /(?:没懂|不懂|没看懂|看不懂|什么意思|解释一下|笑点在哪|哪里好笑)/u,
];
// Someone who sounds in real distress is never treated as joking.
export const SERIOUS_INTL = [
  rx(/\b(?:bunuh diri|pengen mati|ingin mati|mau mati aja|gak mau hidup|nggak mau hidup|ga mau hidup|akhiri hidup)\b/),
  rx(/\b(?:quiero morir(?:me)?|suicid\w*|matarme|no quiero vivir|quitarme la vida)\b/), rx(/\b(?:quero morrer|suic[íi]d\w*|me matar|n[ãa]o quero (?:mais )?viver|tirar minha vida)\b/),
  rx(/\b(?:je veux mourir|suicid\w*|me tuer|en finir avec la vie|ne veux plus vivre)\b/), rx(/\b(?:ich will sterben|selbstmord|suizid\w*|mich umbringen|nicht mehr leben)\b/),
  rx(/\b(?:voglio morire|suicid\w*|uccidermi|ammazzarmi|non voglio pi[ùu] vivere)\b/), rx(/\b(?:ik wil dood|zelfmoord|niet meer leven)\b/),
  /(?:хочу умереть|суицид|покончить с собой|убить себя|не хочу жить)/iu, /(?:死にたい|自殺|消えたい)/u, /(?:죽고 싶|자살|살기 싫)/u, /(?:想死|自杀|不想活|轻生)/u,
];
// "I give up" (for riddles)
export const GIVE_UP = [
  rx(/\b(?:i give up|give up|i don'?t know|idk|no idea|no clue|tell me|what is it|what'?s the answer|just tell me)\b/),
  rx(/\b(?:nyerah|menyerah|gak tau|nggak tau|ga tau|gatau|gk tau|apa jawabannya|jawabannya apa|kasih tau|kasih tahu)\b/), rx(/\b(?:me rindo|no s[ée]|dime la respuesta|cu[áa]l es la respuesta|ni idea)\b/),
  rx(/\b(?:desisto|n[ãa]o sei|qual [ée] a resposta|me diz|sei l[áa])\b/), rx(/\b(?:je donne ma langue au chat|j'?abandonne|je (?:ne )?sais pas|c'?est quoi la r[ée]ponse|dis-moi)\b/),
  rx(/\b(?:ich gebe auf|keine ahnung|wei[ßs] (?:ich )?nicht|sag(?:'s| es) mir|was ist die l[öo]sung)\b/), rx(/\b(?:mi arrendo|non lo so|non so|dimmi|qual [èe] la risposta)\b/),
  rx(/\b(?:ik geef het op|geen idee|weet (?:ik )?niet|zeg het)\b/), /(?:сдаюсь|не знаю|скажи ответ|какой ответ)/iu, /(?:降参|わからない|分からない|わかんない|答え(?:は|教えて))/u,
  /(?:포기|모르겠|몰라|정답(?:은|이 뭐|알려))/u, /(?:放弃|不知道|答案是什么|告诉我答案|猜不到|猜不出)/u,
];

// ------------------------------------------------------------------ knock-knock in other languages
export const KNOCK = rx(/\b(?:knock|toc|tok|klopf|klop)[\s,.!-]*(?:knock|toc|tok|klopf|klop)\b|тук[\s,.!-]*тук|똑[\s,.!-]*똑|コンコン|ノックノック|咚咚/);
export const WHO_THERE = rx(/who(?:'?s| is) there|\bqui[ée]n es\b|\bqui[ée]n (?:est[áa]|anda) ah[íi]\b|\bqui est l[àa]\b|\bchi [èe]\b|\bquem [ée]\b|\bwer ist da\b|\bwie is daar\b|^\W*siapa(?: (?:di ?sana|itu|tuh|ya|sih|disitu))?\W*$|кто там|누구(?:세요|야|니)|どなた|だれ|誰|谁/);
// "<name> who?" in each language: [pattern with the name in group 1]
export const NAME_WHO = rx(/^\W*(.{1,40}?)\s+(?:who|qui[ée]n|qui|chi|quem|wer|siapa|wie|кто|누구)\s*\??\W*$/);
// What to say back, per language.
export const WHO_THERE_SAY = { en: "Who's there?", es: '¿Quién es?', pt: 'Quem é?', fr: 'Qui est là ?', de: 'Wer ist da?', it: 'Chi è?', nl: 'Wie is daar?', id: 'Siapa?', ru: 'Кто там?', ko: '누구세요?', ja: 'どなたですか？' };
export const NAME_WHO_SAY = { en: '{x} who?', es: '¿{x} quién?', pt: '{x} quem?', fr: '{x} qui ?', de: '{x} wer?', it: '{x} chi?', nl: '{x} wie?', id: '{x} siapa?', ru: '{x} кто?', ko: '{x} 누구?', ja: '{x}って誰？' };
export const KNOCK_SAY = { en: 'Knock, knock.', es: 'Toc, toc.', pt: 'Toc, toc.', fr: 'Toc, toc.', de: 'Klopf, klopf.', it: 'Toc, toc.', nl: 'Klop, klop.', id: 'Tok, tok.', ru: 'Тук-тук.', ko: '똑똑.', ja: 'コンコン。' };

// ------------------------------------------------------------------ kinds of joke, in other languages too
export const TYPE_WORDS = {
  dark: rx(/\b(?:dark|morbid|black humou?r|edgy|gallows|grim|gelap|humor negro|chiste negro|humour noir|schwarzer humor|schwarzhumor|umorismo nero|humor nero|zwarte humor)\b|ч[её]рн(?:ый|ого) юмор|ブラックジョーク|블랙 ?(?:코미디|유머)|黑色幽默|地狱笑话/),
  dad: rx(/\b(?:dad|corny|cheesy|groan\w*|bapak[- ]?bapak|bapak2|receh|garing|chistes? malos?|de pap[áa]|piadas? de ti[oa]z[ãa]o|tioz[ãa]o|piada ruim|blagues? (?:de papa|nulles?|pourries?)|flachwitze?|papawitze?|freddur[ae]|battut[ae] squallid[ae]|flauwe grap|vaderhumor)\b|親父ギャグ|おやじギャグ|아재 ?개그|冷笑话|土味/),
  pun: rx(/\b(?:puns?|punny|wordplay|word play|plesetan|pelesetan|juegos? de palabras|albur|trocadilhos?|jeux? de mots|calembours?|wortspiele?|wortwitze?|giochi? di parole|woordgrap(?:pen)?)\b|каламбур|ダジャレ|駄洒落|말장난|谐音梗|双关/),
  riddle: rx(/\b(?:riddles?|brain ?teasers?|tebak-?tebakan|tebakan|teka-?teki|adivinanzas?|charadas?|adivinhas?|devinettes?|[ée]nigmes?|r[äa]tsel|indovinell[oi]|raadsels?)\b|загадк|なぞなぞ|수수께끼|넌센스 ?퀴즈|谜语|脑筋急转弯/),
  pickup: rx(/\b(?:pick-?up lines?|chat-?up lines?|rizz lines?|flirty lines?|gombal(?:an)?|piropos?|cantadas?|phrases? de drague|anmachspr[üu]che?|frasi per rimorchiare|versiertrucs)\b|土味情话|작업 ?멘트|口説き文句/),
  anti: rx(/\banti-?jokes?\b|\banti-?chistes?\b|\banti-?blagues?\b/),
  absurd: rx(/\b(?:absurd|surreal|random|weird|nonsense|silly|stupid|dumb|absurdo|absurde|absurda|tonto|bobo|aleatorio|al[ée]atoire|sinnlos|assurdo)\b/),
  dry: rx(/\b(?:dry|deadpan|sarcastic|ironic|british|seco|sarc[áa]stico|ir[óo]nico|pince-sans-rire|trocken|ironisch|secco)\b/),
  knock: KNOCK,
  oneliner: rx(/\bone[- ]?liners?\b/),
  programmer: rx(/\b(?:programm\w*|coding|coders?|developers?|devs?|software|computers?|tech|nerdy?|geeky?|javascript|python|sql|linux|programador(?:es)?|programadores|informática|informatique|programmeur|programmierer|informatik|programmatori?|ngoding|koding)\b/),
  science: rx(/\b(?:science|scien\w+|chemistry|physics|biology|ciencia|ciência|química|física|chimie|physique|wissenschaft|chemie|physik|scienza|chimica|fisica|sains|kimia|fisika)\b/),
  math: rx(/\b(?:math\w*|algebra|geometry|numbers?|matemáticas?|matemática|mathématiques?|mathe|matematica|matematika)\b/),
  ai: rx(/\b(?:ai|a\.i\.|artificial intelligence|robots?|chatbots?|llms?|chatgpt|claude|gemini|neural|inteligencia artificial|inteligência artificial|intelligence artificielle|künstliche intelligenz|intelligenza artificiale|kecerdasan buatan)\b|人工智能|人工知能|인공지능/),
};
// "Roast me"
export const ROAST = rx(/\broast (?:me|my|this|him|her|them|it|us)\b|\broasting me\b|\bcan you roast\b|\b(?:roasting|roast) (?:aku|gue|gw|saya)\b|\br[óo]stame\b|\bclashe-moi\b|\bmach mich fertig\b|\bprendimi in giro\b|прожарь|ディスって|디스해 ?줘/);
// A joke offered ("wanna hear a joke?")
export const OFFER_INTL = [
  rx(/\b(?:wanna|want to|can i|let me|may i) (?:hear|tell you) (?:a|one|my)? ?(?:joke|pun|riddle)\b|\bi(?:'ve| have)? got (?:a|one) (?:joke|pun|riddle)\b|\bhere'?s (?:a|one|my) (?:joke|pun|riddle)\b/),
  rx(/\b(?:mau|pengen) (?:denger|dengar) (?:jokes?|lelucon|tebak-?tebakan)\b|\baku punya (?:jokes?|tebakan|tebak-?tebakan)\b/),
  rx(/\b(?:quieres|te cuento) (?:o[íi]r )?un chiste\b|\bte s[ée] un chiste\b/), rx(/\b(?:quer ouvir|vou te contar) uma piada\b/), rx(/\b(?:tu veux|je te raconte) (?:entendre )?une blague\b/),
  rx(/\b(?:willst du|soll ich dir) (?:einen witz|ein witz)\b/), rx(/\b(?:vuoi sentire|ti racconto) una barzelletta\b/),
];
// Openers of story jokes and one-liners, in other languages.
export const STORY_INTL = [
  rx(/^(?:suatu hari|pada suatu hari|ada (?:seorang|seekor|orang|bapak|ibu|anak))\b/), rx(/^(?:hab[íi]a una vez|un (?:hombre|se[ñn]or|tipo|borracho) (?:entra|va|llega)\b|van dos\b)/),
  rx(/^(?:era uma vez|um (?:homem|cara|bêbado) (?:entra|vai|chega)\b)/), rx(/^(?:c'?est l'?histoire d'?un|un (?:mec|type|homme) (?:entre|va|arrive)\b)/),
  rx(/^(?:treffen sich|kommt ein|sagt (?:der|die|das))\b/), rx(/^(?:c'?era una volta|un (?:uomo|tizio) (?:entra|va|arriva)\b)/), rx(/^(?:встречаются|заходит|приходит|штирлиц)\b/),
];
export const LAUGH = rx(/\b(?:lol|lmao|lmfao|rofl|haha\w*|hehe\w*|xd|wkwk\w*|awokwok\w*|xixi\w*|jaja\w*|jeje\w*|kkk+|rsrs\w*|mdr|ptdr|ahah\w*|ахах\w*|хаха\w*|лол|ору|555+)\b|www|ｗｗ|草|ワロタ|ㅋㅋ|ㅎㅎ|哈哈|笑死|233+|😂|🤣|💀/);

export const anyMatch = any;
