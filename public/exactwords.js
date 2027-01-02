// What a model reads about make_password and make_qr (lib/tools/small.js), for the window and the terminal. count_and_sort: public/exactly.js.
import { COUNT_AND_SORT, COUNT_AND_SORT_DESCRIPTION, COUNT_AND_SORT_PARAMS } from './exactly.js';

export const EXACT_TOOLS = [
  { name: COUNT_AND_SORT, description: COUNT_AND_SORT_DESCRIPTION, parameters: COUNT_AND_SORT_PARAMS },
  {
    name: 'make_password', description: 'Make a strong random password, passphrase or PIN. Only the user sees it, in a card: you never do. Always use this when they want one, and never write one yourself: what an AI makes up can be guessed.',
    parameters: { type: 'object', properties: {
      kind: { type: 'string', enum: ['password', 'passphrase', 'pin'], description: 'password (default), passphrase (made-up words, easy to type and to read out), pin (only digits)' },
      length: { type: 'integer', description: 'How long: characters of a password (default 20), words of a passphrase (default 5), digits of a PIN (default 6)' },
      symbols: { type: 'boolean', description: 'password: with signs like ! and # (default true). false when a website refuses them' },
    } },
  },
  {
    name: 'make_qr', description: 'Make a QR code and save it as a picture: for a web address, a text, or a Wi-Fi that phones join by scanning it. The user sees it in the chat.',
    parameters: { type: 'object', properties: {
      text: { type: 'string', description: 'The web address (with https://) or the text' },
      wifi: { type: 'object', description: 'Instead of text, for a Wi-Fi: { "name": "...", "password": "..." }', properties: { name: { type: 'string' }, password: { type: 'string' }, hidden: { type: 'boolean' } } },
      path: { type: 'string', description: 'Where to save it, when the user said so: a name ending in .png or .svg' },
    } },
  },
];
export const EXACT_NAMES = EXACT_TOOLS.map((t) => t.name);

// The words that bring them along (public/toolrepair.js), in the app's ten languages. Somebody who builds a password form or a scanner wants code.
const BUILDS = /\b(?:app|website|web ?page|page|form|field|function|code|script|component|input|login|sign ?up|validat\w*|hash\w*|generator|reader|scanner|library|api|html|css|javascript|python|manager|reset)\b|\w\.(?:js|py|html|ts)\b/i;
const PASSWORD = /(?<!\p{L})(?:pass(?:word|phrase|code)s?|kennw[öo]rt(?:er)?|passw[öo]rt(?:er)?|contrase[ñn]as?|mots? de passe|kata sandi|senhas?|парол[ьяей]+|(?:\d+[- ]?(?:digit|stellige\w*|d[íi]gitos|chiffres|angka)\s+)?pin(?:[- ]?code)?s?(?= |$|[.?!,]))|パスワード|暗証番号|비밀번호|암호|핀 ?번호|密码|口令/iu;
const MAKE = /(?<!\p{L})(?:make|create|generate|give|need|want|suggest|come up with|new|strong|random|secure|safe|erstell\w*|generier\w*|mach\w*|gib|brauche|neues?|sicheres?|starkes?|cre[ae]r?|genera\w*|dame|necesito|nueva|segura|fuerte|cr[ée]e[rz]?|g[ée]n[èe]re[rz]?|donne|besoin|nouveau|s[ûu]r|robuste|buat\w*|bikin\w*|beri\w*|butuh|baru|kuat|aman|crie|criar|ger[ae]r?|preciso|forte|nova|созда\p{L}*|сгенерир\p{L}*|придума\p{L}*|сдела\p{L}*|нужен|нов\p{L}+|над[её]жн\p{L}+|сложн\p{L}+)(?!\p{L})|作っ|作成|生成|考えて|新しい|強力|만들|생성|새로운|안전한|강력한|推荐|做一个|新的|安全的|强/iu;
export const wantsPassword = (text) => { const t = String(text || '').slice(0, 1500); return PASSWORD.test(t) && MAKE.test(t) && !BUILDS.test(t.replace(PASSWORD, ' ')); };
const SCANS = /(?<!\p{L})(?:scan\w*|read(?:s|ing)?|decode\w*|what(?:'s| is| does)|how (?:do|does)|who|why|les\w*|escane\w*|leer|lire|baca|ler|прочита\p{L}*|считыва\p{L}*)(?!\p{L})|読み取|スキャン|스캔|읽|扫描|识别/iu;
const QR = /(?<![\p{L}\p{N}])(?:c[óo]d(?:igo|e) |kode )?qr(?:[- ]?codes?|[- ]?kode?s?|[- ]?код\p{L}*)?(?![a-z])|QR\s?(?:コード|코드)|二维码/giu; const TOOLS = /\b(?:apps?|scanner|reader|generator|component|function|script|library|api|html|css|javascript|python)\b|\w\.(?:js|py|html|ts)\b/i;
// "Write Happy Birthday on this photo", "blur the faces", "put these pictures side by side", "crop it"; and "as a PDF".
const PICTURE = /(?<!\p{L})(?:photos?|pictures?|images?|pics?|screenshots?|selfies?|snapshot|fotos?|bild(?:er|ern|es)?|im[áa]gen(?:es)?|imagem|imagens|gambar\w*|foto(?:nya)?|photographies?|клише|фото\p{L}*|картинк\p{L}*|изображени\p{L}*|снимк\p{L}*)(?!\p{L})|写真|画像|사진|이미지|照片|图片|相片/iu;
const CHANGE = /(?<!\p{L})(?:write|put|add|caption|text on|words on|blur\w*|hide|censor|cover|pixel\w*|black out|redact|anonymi[sz]e|unrecogni[sz]able|combine|merge|join|together|side by side|collage|one picture|crop|cut|resize|smaller|shrink|compress|rotate|turn|flip|convert|schreib\w*|f[üu]g\w*|verpixel\w*|unkenntlich|verstecke?|schw[äa]rz\w*|zusammen\w*|nebeneinander|zuschneid\w*|drehe?|kleiner|escrib\w*|pon(?:er|le)?|a[ñn]ad\w*|difumin\w*|oculta\w*|tapa\w*|junta\w*|une|combina\w*|recorta\w*|gira\w*|[ée]cri\w*|ajoute\w*|mets|floute\w*|cache\w*|masque\w*|assemble\w*|r[ée]uni\w*|recadre\w*|tourne\w*|tulis\w*|tambah\w*|buramkan|sembunyikan|sensor|gabung\w*|potong|putar|escrev\w*|coloque|desfoque\w*|esconda|borre|una|recorte|gire|напиш\p{L}*|добав\p{L}*|размой|размы\p{L}*|скрой|закрась|объедини\p{L}*|обреж\p{L}*|поверни)(?!\p{L})|書い|入れ|ぼか|隠|モザイク|並べ|つなげ|まとめ|切り抜|回転|써|넣어|흐리|가려|모자이크|합쳐|나란히|잘라|회전|写上|加上|模糊|打码|遮|拼|合并|裁剪|旋转/iu;
export const wantsPhotoEdit = (text, hasPicture = false) => { const t = String(text || '').slice(0, 1500); return CHANGE.test(t) && (PICTURE.test(t) || hasPicture) && !/\b(?:css|html|component|upload|gallery|<img|carousel|website|app)\b/i.test(t); };
export const wantsPdf = (text) => { const t = String(text || '').slice(0, 1500); return /(?<![\p{L}\p{N}])pdfs?(?![\p{L}\p{N}])|PDF/iu.test(t) && /(?<!\p{L})(?:as|to|into|in|a|make|create|save|export|convert|turn|print|als|in ein|erstell\w*|speicher\w*|mach\w*|wandl\w*|como|a|en|crea|guarda\w*|convi[eé]rt\w*|convert\w*|exporta\w*|haz|en|cr[ée]e\w*|enregistr\w*|transforme\w*|fais|jadi\w*|ke|buat\w*|simpan|ubah|em|para|crie|salv\w*|transform\w*|fa[çc]a|в|сделай|сохран\p{L}*|преобраз\p{L}*|конверт\p{L}*)(?!\p{L})|に|で|로|으로|만들|저장|变成|转|导出|保存|生成/iu.test(t) && !/(?<!\p{L})(?:read|summari[sz]e|what(?:'s| is| does)|explain|lies|fasse|resume\b|r[ée]sume|lis\b|baca|ringkas|leia|прочитай|перескажи)(?!\p{L})|読んで|要約|읽어|요약|总结|读/iu.test(t); };
export const wantsQr = (text) => { const t = String(text || '').slice(0, 1500); const rest = t.replace(QR, ' '); return rest !== t && !TOOLS.test(rest) && (!SCANS.test(rest) || MAKE.test(rest)); };
