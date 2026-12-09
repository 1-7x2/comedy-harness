// Hidden plugin: the colour picker, for every AI in Comedy Harness (cloud and local models, every mode, helper agents
// and the CLI); asked for on 2026-12-09 so no model eyeballs a colour again. It has no button or setting.
//   - pick_color (lib/vision/pick.js on the server): exact HEX and RGB (every other format with formats "all") at
//     points, the colours of a text and what it sits on, or a picture's colour roles (background, surfaces, accents,
//     text, gradients, ready CSS variables). Compression is cleaned out: a point is measured over the flat area around
//     it, and a JPEG's own tables say how far a flat colour can have moved, so a design colour (Tailwind, CSS names,
//     pure white and black) is taken only when it is that close.
//   - When a message asks to make or restyle something in a picture's colours ("make a UI in this image's colours",
//     "pakai warna gambar ini", "この画像の色で作って") or asks for a colour code from a picture, the harness picks the
//     picture's colours before the model starts and a hidden note with them goes next to the message, so even a model
//     that never calls tools (or can't see) uses the real colours.
// No browser or Node APIs here.

// Words for a picture, and for its colours, in the 10 languages (with English from intents.js as a backup). Words in
// alphabets with spaces need whole-word edges (JavaScript's \b does not know é, ñ, ä or Cyrillic), so "ss" is not
// found in "class"; Japanese, Korean and Chinese words have no spaces around them.
const B = '(?<![\\p{L}\\p{N}])'; const E = '(?![\\p{L}\\p{N}])';
const word = (latin, cjk = '') => `(?:${B}(?:${latin})${E}${cjk ? `|${cjk}` : ''})`;
const PIC = word('images?|pictures?|photos?|screenshots?|screen ?shots?|pics?|logos?|designs?|mockups?|mock-ups?|artworks?|posters?|references?|refs?|frames?|gambar|foto|tangkapan layar|ss|imagen|imágenes|captura|logotipo|imagem|imagens|capture|bild(?:es|er)?|fotos?|картинк\\p{L}*|изображени\\p{L}*|фото\\p{L}*|скриншот\\p{L}*|логотип\\p{L}*',
  '画像|写真|スクショ|スクリーンショット|ロゴ|이미지|사진|스크린샷|로고|图片|图像|照片|截图|图');
const COL = word('colou?rs?|palettes?|colou?r ?schemes?|colou?r ?themes?|hues?|tones?|shades?|warna(?:nya)?|palet|colores|paleta|cores|couleurs?|farben?|farbpalette|farbschema|цвет\\p{L}*|палитр\\p{L}*',
  '(?<![景特])色|カラー|配色|(?<!검)색상?|색깔|컬러|배색|颜色|色彩|色调');
// "this image's colours", "the colours of/from this picture", "warna dari gambar ini", "colores de esta imagen"…
const PIC_COLORS = new RegExp(`${PIC}(?:'s|s')?[^.?!\\n]{0,24}?${COL}|${COL}[^.?!\\n]{0,30}?${PIC}`, 'iu');
// Asking for a colour's code or value.
const CODE = new RegExp(word('hex(?:adecimal)?|rgba?|hsla?|hsv|hsb|cmyk|oklch|oklab|colou?r ?codes?|colou?r ?values?|eye ?dropper|colou?r ?pick(?:er|ing)?|pick(?: out)? (?:the |a |its |that |this |every |each |all )?colou?rs?|exact colou?rs?|kode warna|nilai warna|código de colou?r|códigos de cor|código de cor|code couleur|codes couleur|farbcodes?|farbwerte?|код\\p{L}* цвет\\p{L}*|цветов\\p{L}* код\\p{L}*',
  'カラーコード|色コード|色番号|色の値|스포이드|색상 ?코드|색 ?코드|컬러 ?코드|颜色代码|色值|色号|取色|吸管'), 'iu');
// Making or changing something (so the colours are to be used, not only listed).
const MAKE = new RegExp(word('make|making|create|build|design|generate|write|draw|paint|render|style|restyle|recolou?r|theme|use|using|apply|match|matching|copy|redo|change|turn|convert|animate|code|ui|website|web ?page|landing|page|app|video|banner|poster|slides?|presentation|css|tailwind|same|like|based on|inspired by|buat|bikin|buatkan|pakai|pake|gunakan|ubah|ganti|samakan|sesuaikan|seperti|kayak|haz|hacer|crea|crear|diseña|usa|usar|cambia|como|faça|fazer|crie|criar|mude|igual|fais|faire|crée|créer|utilise|comme|mach|mache|erstelle|baue|gestalte|nutze|verwende|ändere|wie|сдела\\p{L}*|созда\\p{L}*|нарису\\p{L}*|используй\\p{L}*|измени\\p{L}*|поменя\\p{L}*|как на',
  '作って|作成|デザイン|使って|変えて|にして|みたいに|만들|디자인|사용|바꿔|처럼|做|制作|创建|设计|用|改成|换成|一样'), 'iu');

// 'use' (make or restyle something in a picture's colours), 'ask' (a colour code from a picture), or ''.
// said: the same words in English (intents.js), checked too.
export function colorPickIntent(text, said = '') {
  const t = String(text || ''); const e = String(said || '');
  if (!t && !e) return '';
  const picColors = PIC_COLORS.test(t) || PIC_COLORS.test(e);
  if (picColors && (MAKE.test(t) || MAKE.test(e))) return 'use';
  if (CODE.test(t) || CODE.test(e) || picColors) return 'ask';
  return '';
}

// A colour question about one part of a picture ("the hex of the Save button", "warna tombolnya"): the model answers
// it from the picked colours, instead of the harness replying with the whole palette by itself.
const PART = new RegExp(word('buttons?|btns?|headers?|headings?|titles?|navbar|nav|menus?|tabs?|bars?|sidebar|footer|banner|cards?|panels?|borders?|links?|icons?|logos?|texts?|fonts?|labels?|letters?|backgrounds?|bg|circles?|squares?|shapes?|lines?|sky|skin|hair|eyes?|tombol\\p{L}*|judul\\p{L}*|teks\\p{L}*|tulisan\\p{L}*|latar\\p{L}*|botón|botones|título|texto|fondo|botão|botões|bouton|titre|texte|fond|knopf|schaltfläche|titel|hintergrund|schrift|кнопк\\p{L}*|заголов\\p{L}*|текст\\p{L}*|фон\\p{L}*|логотип\\p{L}*',
  'ボタン|タイトル|見出し|文字|背景|ロゴ|버튼|제목|텍스트|글자|배경|로고|按钮|标题|文字|背景|图标'), 'iu');
export const colorPartAsk = (text, said = '') => PART.test(String(text || '')) || PART.test(String(said || ''));

// The system prompt line, when the chat has pictures. tool: pick_color is loaded already.
export function colorPickRule({ tool = false } = {}) {
  return `Colours in pictures: never guess a hex code or an RGB value by eye, and never "adjust" a measured one. Use the colours Comedy Harness measured from the pixels (a hidden note next to a message that asks about them), or call pick_color${tool ? '' : ' (call it by name and it loads)'}: exact HEX and RGB at points ("x,y" in the picture's pixels), the colours of a text and what it sits on (find_text), or, with neither, the picture's colour roles (background, surfaces, accents, text, gradients) with CSS variables, for making a page, a picture or a video in the same colours. It cleans JPEG compression noise by measuring the flat area around a point, not one pixel. formats "all" adds HSL, HSV, HWB, CMYK, OKLCH, Lab and code formats.`;
}

// The hidden note with the colours the harness picked for a message. latest: the newest message (the whole list);
// older ones keep only their CSS line so a long chat stays light.
// question: the user's words; a text of the picture they name ("the Save button") gets its answer as the first line
// (qwen2.5:3b had "Save … on #2563EB" in the note, zoomed in on the letters instead and answered with their white).
export function colorPickNote(text, { latest = true, question = '' } = {}) {
  const body = String(text || '').trim(); if (!body) return '';
  if (latest) {
    const q = ` ${String(question).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
    const answers = [];
    for (const m of body.matchAll(/^- "(.+?)" at (x [^:]+): text (#[0-9A-F]{6})[^\n]*? on (#[0-9A-F]{6}) rgb\([^)]*\) ([^,(\n]+?)(?: \(= ([^)]+)\))?,/gmu)) {
      const words = m[1].toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2);
      if (words.length && words.length <= 4 && words.every((w) => q.includes(` ${w} `))) answers.push(`"${m[1]}" (${m[2]}) sits on ${m[4]} ${m[5]}${m[6] ? ` (= ${m[6]})` : ''}: that is the colour of its button, bar or card. The text itself is ${m[3]}.`);
    }
    const first = answers.length ? `Answer for what the message names: ${answers.slice(0, 3).join(' ')}\n` : '';
    return `\n\n[Comedy Harness's colour picker measured the colours of the picture(s) for this message, from the pixels, before you started. Use these exact values (they are real and final); do not replace them with colours guessed by eye, and do not measure them again:\n${first}${body}\n]`;
  }
  const css = body.split('\n').filter((l) => /^CSS (variables|gradient):/.test(l));
  return css.length ? `\n\n[Colours picked earlier from the picture(s) of this message: ${css.join(' ')}]` : '';
}
