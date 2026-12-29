// Web pictures in answers (find_images, lib/webimages.js), the part the page, the CLI and the checks share. Pure.
//   pictureQuery(text)     "show me a frog wearing a hat" -> "frog wearing a hat": the description to search for when a
//                          message plainly asks to see something, or ''. Used for models that cannot call find_images
//                          (or rarely do): Comedy Harness searches first and hands them the pictures.
//   finishPictures(...)    the harness's own finish: pictures were found but the reply shows none (small models forget),
//                          so the best ones go under it; a name the model made up is dropped.
//   plainPictures(...)     the same reply as plain Markdown (copying, Word, the terminal): each picture as a link to
//                          the page it came from.

export const FIND_IMAGES_TOOL = 'find_images';
export const FIND_IMAGES_DESCRIPTION = 'Find real pictures on the web that match a description, and show them to the user in your answer with a link to where each came from. Use it when the user asks to see something (a photo, a meme, what an animal, place, product or person looks like), or when a picture would help more than words. You get a list of matching pictures with a name each (web:…); put the ones that fit in your reply as ![caption](web:…). To draw or make a new picture use create_image.';
export const FIND_IMAGES_PARAMS = { type: 'object', properties: {
  query: { type: 'string', description: 'What the picture should show, described plainly with the details that matter: "tree frog wearing a tiny top hat", not just "frog". Use the name of the exact thing when the user named one. One thing per call: for three animals, call it three times.' },
  count: { type: 'integer', description: 'How many to show the user, 1 to 8 (default 3). 1 when one good picture answers it.' },
}, required: ['query'] };
export const PICTURES_RULE = 'Pictures from the web: when the user asks to see something, or a picture says more than words, call find_images with a description of what it should show, then put the ones that fit in your answer as ![caption](web:…). The source link is added for you. Never write a picture address from memory: it will not load.';
export const PICTURES_RULE_LEAN = '- The user wants to see something? Call find_images with a description, then write ![caption](web:name) with a name it gave you.';

// ------------------------------------------------------------------ does the message ask to see pictures?
const PIC = '(?:pictures?|photos?|images?|pics?|gifs?|memes?|photographs?)';
const HAS_PIC = new RegExp(String.raw`\b${PIC}\b|gambar|foto|im[aá]ge[nm]|bild|фото|картин|画像|写真|사진|이미지|图片|照片`, 'i');
const clean = (s) => String(s || '').replace(/^[\s"'“”«»:,-]+|[\s"'“”«».,!?？。！:;)-]+$/gu, '').replace(/\s+/g, ' ').trim();
// Each gives the thing to see as its first group. Anchored at the request, not at any mention of a picture.
const ASKS = [
  // English
  new RegExp(String.raw`\b(?:show|send|find|get|give|fetch|pull up|display|see|want|need|search for|look for|got)\b[^.?!\n]{0,24}?\b${PIC}\s+(?:of|with|showing|about|for)\s+([^.?!\n]{2,160})`, 'i'),
  new RegExp(String.raw`^(?:(?:some|a few|an?|the|\d+|more|funny|cute|cool)\s+)*${PIC}\s+of\s+([^.?!\n]{2,160})`, 'i'),
  new RegExp(String.raw`\b(?:show|send|find|get|give)\s+(?:me|us)\s+(?:(?:some|a|an|the|\d+|a few)\s+)?([^.?!\n]{2,120}?)\s+${PIC}\b`, 'i'),
  /\bwhat (?:does|do|did)\s+([^.?!\n]{2,120}?)\s+looks?\s+like\b/i,
  /\bshow me what\s+([^.?!\n]{2,120}?)\s+looks?\s+like\b/i,
  // Indonesian
  /(?:tunjukk?an|tunjukin|kasih ?li(?:h?at)|lihatkan|liatin|tampilkan|carikan|cariin|cari|kirim(?:in|kan)?|minta|mau lihat)\b[^.?!\n]{0,16}?\b(?:gambar|foto|meme|gif)(?:nya)?\s+([^.?!\n]{2,160})/i,
  /(?:seperti apa|kayak apa|kayak gimana)\s+(?:sih\s+)?(?:bentuk|rupa|tampilan|wujud)(?:nya)?\s+([^.?!\n]{2,120})/i,
  // Spanish, Portuguese
  /(?:mu[eé]str(?:a|ame|anos)|ens[eé]ñ(?:a|ame)|busca(?:me)?|dame|manda(?:me)?|quiero ver|mostr[ae](?:-me)?|me mostr[ae]|procur[ae]|me manda|quero ver)\b[^.?!\n]{0,24}?\b(?:fotos?|im[aá]gen(?:es)?|imagens?|memes?|gifs?)\s+(?:del?|d[aeo]s?|con|com|sobre)\s+([^.?!\n]{2,160})/i,
  /(?:c[oó]mo (?:es|se ve|luce)|qu[eé] aspecto tiene|como (?:é|se parece)|qual (?:é )?a apar[eê]ncia d[aeo]s?)\s+((?:una?|el|la|los|las|um|uma|os?|as?)\s+[^.?!\n]{2,120})\?/iu,
  // French
  /(?:montre(?:z)?(?:-moi|-nous)?|cherche|trouve(?:-moi)?|envoie(?:-moi)?|donne(?:-moi)?|je veux voir)\b[^.?!\n]{0,24}?\b(?:photos?|images?|m[eè]mes?|gifs?)\s+(?:de la|de l[’']|du|des|de|d[’']|avec)\s*([^.?!\n]{2,160})/i,
  /[àa] quoi ressemble(?:nt)?\s+([^.?!\n]{2,120})/iu,
  // German
  /(?:zeig(?:e|t)?|such(?:e)?|find(?:e)?|schick(?:e)?|gib)\b[^.?!\n]{0,24}?(?:bild(?:er)?|fotos?|memes?|gifs?)\s+(?:von|vom|mit|zu)\s+([^.?!\n]{2,160})/i,
  /wie sieht\s+([^.?!\n]{2,120}?)\s+aus\b/i, /wie sehen\s+([^.?!\n]{2,120}?)\s+aus\b/i,
  // Russian
  /(?:покажи(?:те)?|найди(?:те)?|скинь|пришли|дай)(?:\s+мне)?[^.?!\n]{0,16}?\s(?:фото(?:графи[юяи])?|фотк[уи]|картин(?:к[уи]|ок)|изображени[ея]|мем(?:ы|ов)?)\s+(?:со?\s+)?([^.?!\n]{2,160})/i,
  /как выгляд(?:ит|ят)\s+([^.?!\n]{2,120})/i,
  // Japanese, Korean, Chinese
  /(.{1,60}?)の(?:画像|写真|イラスト|ミーム)を?(?:見せて|みせて|探して|さがして|ちょうだい|ください)/u,
  /(.{1,60}?)(?:は|って)どんな(?:見た目|姿|形|外見)/u,
  /(.{1,60}?)\s*(?:사진|이미지|그림|짤)(?:을|를|좀)?\s*(?:보여|찾아|보내)/u,
  /(.{1,60}?)(?:은|는|이|가)?\s*어떻게 생겼/u,
  /(?:给我|幫我|帮我|我想)?(?:看看?|找|发|搜)(?:一下|几张|一张|些|张)*\s*(.{1,60}?)的?(?:图片|照片|图|表情包)/u,
  /(.{1,60}?)(?:长|長)(?:什么|什麼|啥)样/u,
];
// Making or changing a picture, the user's own files, code, and "look like" said about work: not a picture search.
const NOT_WEB = new RegExp(String.raw`\b(?:draw|paint|sketch|render|generate|create|make|design|edit|crop|resize|convert|compress|upload|attach(?:ed|ment)?|folder|directory|file|files|repo|code|screenshot|css|html|svg|my (?:photos?|pictures?|images?|screen|desktop|project|app|code|website|page|data|file)|this (?:photo|picture|image|file|code|page|app)|gambarkan|buatkan|bikin|dibuja|crea|desenh[ae]|dessine|cr[ée]e|zeichne|erstelle|нарисуй|создай)\b|нарисуй|создай|描いて|作って|그려|만들어|画一|画个|生成`, 'i');
// "Show me a frog wearing a hat", with no word for a picture: a whole short message that asks to be shown a thing.
// Not something that is read, run or explained ("show me the code", "show me a list of…", "show me how to…").
const SHOW = [
  /^(?:(?:hey|ok(?:ay)?|hi|yo|please|pls|can you|could you|now|then|and|also)[, ]+)*show (?:me|us) ((?:an?|some|the|\d+) [^.?!\n]{2,90}|[^.?!\n]{3,60})[.?! ]*$/i,
  /^(?:(?:tolong|coba|bisa|dong|oke|ok)[, ]+)*(?:tunjukk?(?:an|in)|kasih ?li(?:h?at)|liatin|lihatkan|tampilkan)(?: (?:aku|saya|gue|gw))? ([^.?!\n]{3,80}?)(?: dong| ya)?[.?! ]*$/i,
  /^(?:mu[eé]strame|ens[eé][ñn]ame|mostre(?:-me)?|me mostr[ae]|montre(?:z)?-moi|zeig(?:e)? mir(?: mal)?|покажи(?:те)? мне|покажи) ([^.?!\n]{3,80})[.?! ]*$/iu,
];
const NOT_A_SIGHT = /\b(?:how|why|what|where|which|when|who|lists?|table|code|codes|snippets?|examples?|scripts?|functions?|class(?:es)?|commands?|steps?|guide|tutorial|way|ways|difference|comparison|results?|output|logs?|errors?|bugs?|diff|changes?|history|settings?|options?|menu|summary|overview|plan|schedule|report|chart|graph|diagram|numbers?|stats|statistics|data|price|prices|news|weather|time|date|recipe|joke|jokes|quiz|text|words?|sentences?|quotes?|lyrics|links?|sources?|docs|documentation|notes?|todos?|tasks?|work|answer|solution|proof|formula|math|rest|more|it|this|that|these|those|them|money|door|way|ropes|cara|daftar|tabel|kode|contoh|langkah|hasil|harga|berita|resep|c[oó]mo|lista|tabla|c[oó]digo|ejemplos?|exemplos?|exemples?|comment|liste|wie|beispiele?|как|код|список|пример\p{L}*)\b/iu;
export function pictureQuery(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 400 || /```/.test(t) || NOT_WEB.test(t)) return '';
  const plain = SHOW.map((re) => re.exec(t)).find((m) => m && !NOT_A_SIGHT.test(m[1]) && !new RegExp(String.raw`\b${PIC}\b`, 'i').test(m[1]) && !/(?:gambar|foto|im[aá]ge[nm]|bild|фото|картин)/i.test(m[1]));
  for (const re of [...ASKS, ...(plain ? [{ exec: () => plain }] : [])]) {
    const m = re.exec(t); if (!m) continue;
    const q = clean(m[1]).replace(/\s+(?:please|pls|plz|thanks|thank you|dong|ya|por favor|s'il te pla[iî]t|bitte|пожалуйста)$/i, '').replace(/^(?:an?|the|some|una?|el|la|los|las|uma?|os|as|un|une|le|les|des|ein(?:e|en|er)?|der|die|das|den)\s+/i, '');
    if (!HAS_PIC.test(t) && NOT_A_SIGHT.test(q)) return ''; // "what does this error look like"
    const kind = /\b(meme|gif)s?\b/i.exec(t)?.[1]; // what kind of picture is part of the description
    if (kind && !new RegExp(kind, 'i').test(q)) return clean(`${q} ${kind.toLowerCase()}`).slice(0, 160);
    if (q.length >= 2 && !/^(?:it|this|that|them|these|those|you|me|him|her|itu|ini|esto?|eso|isso|ça|das|es|это)$/i.test(q)) return clean(q).slice(0, 160);
  }
  return '';
}

// "Rank the 3 cutest animals with a photo of each": an answer that needs pictures, which the model looks for itself
// (its tool comes loaded).
const WITH_PICTURES = /\b(?:with|and|include|including|add|plus|dengan|pakai|con|com|avec|mit)\s+(?:[\p{L}\d]+\s+){0,3}(?:photos?|pictures?|images?|pics?|gambar(?:nya)?|foto(?:s|nya)?|im[aá]gen(?:es)?|imagens?|bild(?:er|ern)?)\b|(?:с|и) (?:фото|картинк)|写真付き|画像付き|사진(?:과|이랑)|(?:带|配|附)(?:上)?(?:图|照片)/iu;

// Either way of asking for pictures, unless they are for something that is built, or the user's own.
const NOT_A_PICTURE_JOB = /\b(?:web ?sites?|web ?pages?|app|html|css|code|files?|folders?|component|upload|slides?|powerpoint|presentation|document|my (?:photos?|pictures?|images?))\b/i;
export const picturesForEach = (text) => { const t = String(text || ''); return t.length < 1500 && WITH_PICTURES.test(t) && !NOT_A_PICTURE_JOB.test(t) && !pictureQuery(t); };
export const wantsPictures = (text) => !!pictureQuery(text) || picturesForEach(text);
export const WITH_PICTURES_NOTE = '[The user wants real pictures in the answer. Decide what the answer is about first, then call find_images once for each thing, with a description of that one thing ("a red panda in the wild"), and put each picture beside its thing: in a ```ui block as "image":"web:…", for example {"type":"list","numbered":true,"items":[{"title":"Red panda","image":"web:…","text":"…"}]}, or as ![caption](web:…) under it.]';

// ------------------------------------------------------------------ pictures in a reply
// ![caption](web:name), and the same name inside a ```ui block ("image": "web:name").
const MD_WEB = /!\[([^\]\n]*)\]\(\s*<?(web:[^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/gi;
export const pictureNames = (text) => [...new Set([...String(text || '').matchAll(/\bweb:[a-z0-9][a-z0-9-]{2,60}/gi)].map((m) => m[0].toLowerCase()))];

// One picture as Markdown. The caption is the picture's own title, without what would end it early.
export const pictureMd = (x, caption = '') => `![${(caption || x.title || x.site || '').replace(/[[\]\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)}](${x.id})`;

// found: the searches of this turn, oldest first, each { count, images: [{ id, title, … }] }. Returns the reply as it
// should be kept. known(id): is this a picture of this chat.
export function finishPictures(reply, found, { known = () => false } = {}) {
  let text = String(reply || '');
  // A made-up name would show as nothing: take the picture out. (Its caption said nothing the text doesn't.)
  const kept = text.replace(MD_WEB, (all, _cap, id) => (known(id.toLowerCase()) ? all : '')); if (kept !== text) text = kept.replace(/\n{3,}/g, '\n\n'); // (nothing taken out: code keeps its empty lines)
  const last = [...found].reverse().find((f) => f?.images?.length);
  if (!last) return text === String(reply || '') ? text : text.trimEnd();
  if (pictureNames(text).some((id) => known(id))) return text;
  if (NONE_FIT.test(text)) return text; // the model looked and said so
  const row = last.images.slice(0, last.count || 3).map((x) => pictureMd(x)).join(' ');
  return `${text.trimEnd()}${text.trim() ? '\n\n' : ''}${row}`;
}
const NONE_FIT = /\b(?:none of (?:the|these|those|them)|(?:could|can|did)(?: not|n[’']t) find (?:any|a|an|one)\b[^.\n]{0,40}\b(?:pictures?|photos?|images?)|no (?:matching|good|suitable) (?:pictures?|photos?|images?))/i;

// For places that cannot show them: "[caption (site)](page)". info(id) gives { title, page, site }.
export function plainPictures(text, info = () => null) {
  return String(text || '').replace(MD_WEB, (_, cap, id) => {
    const x = info(id.toLowerCase());
    const label = (cap || x?.title || 'picture').replace(/[[\]]/g, '');
    return x?.page ? `[${label}${x.site ? ` (${x.site})` : ''}](${x.page})` : label;
  });
}

// A found picture as a message keeps it, or null when it is not one.
export function cleanPicture(x) {
  if (!x || typeof x !== 'object' || !/^web:[a-z0-9-]{3,64}$/.test(String(x.id || '')) || !/^[a-z0-9]{16}$/.test(String(x.key || '')) || !/^https?:\/\//i.test(String(x.page || ''))) return null;
  const n = (v) => Math.min(20000, Math.max(0, Math.round(Number(v)) || 0)); const t = (v, max) => String(v ?? '').slice(0, max);
  return { id: x.id, key: x.key, title: t(x.title, 200), page: t(x.page, 800), site: t(x.site, 120), w: n(x.w), h: n(x.h), ...(x.by ? { by: t(x.by, 80) } : {}), ...(x.license ? { license: t(x.license, 40) } : {}) };
}

// The pictures a saved chat's messages name, for places that only have the file (exports, IDEs, the terminal).
export function pictureLookup(messages) {
  const all = new Map((messages || []).flatMap((m) => [...(m?.webImages?.images || []), ...(Array.isArray(m?.pics) ? m.pics : [])]).map(cleanPicture).filter(Boolean).map((x) => [x.id, x]));
  return (id) => all.get(String(id || '').toLowerCase()) || null;
}

// The hidden note with the pictures Comedy Harness looked for before the model answered.
export const picturesNote = (listing) => `[Comedy Harness searched the web for pictures for this message just now:\n${listing}\n]`;
