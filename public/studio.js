// Studio tools, browser side: what the model is told about each tool, spotting when a message calls for one
// (small local models rarely call tools themselves), and drawing the result cards. Colour palettes, text in images and
// the built-in vision are worked out on the server (lib/vision/, ported from EveryInk).
// The tools have no buttons anywhere in the app on purpose: they belong to the AI.
import { CALC_TOOL_DESCRIPTION } from './calc.js'; // (relative: the CLI imports this file too)
import { moreList } from './morelist.js';
import { numberLang } from './numbers.js';
import { showCalc } from './calclang.js';
import { t as T, tl as Tl, tr, tIn, many, num, localize, inBrackets } from './i18n.js';
import { osWords, systemOf } from './os.js';
import { onPhone } from './phone.js';
import { phoneFileButtons } from './phoneways.js';
import { phoneGuide } from './phonetools.js';
import { noteCard } from './notes.js';
import { passwordCard } from './madepassword.js';
import { manyTries } from './codebox.js';
import { isStopword, anyStopword, LANG_NAMES } from './plugins/lang.js';
import { writtenIn } from './plugins/intents.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;

// ------------------------------------------------------------------ tool definitions
export const STUDIO_READ = ['roll_dice', 'flip_coin', 'calculate', 'detect_palette', 'read_image_text'];
export const STUDIO_MAKE = ['create_presentation', 'create_document', 'create_spreadsheet'];
export const STUDIO_TOOLS = new Set([...STUDIO_READ, ...STUDIO_MAKE]);
// Built-in vision: offered to every model, local ones too (it is how a model that can't see looks at a picture file or
// zooms in), loaded on demand like the other extras.
// The colour picker (hidden plugin, public/plugins/colorpick.js) goes with it: exact colours from the same pictures.
export const VISION_TOOLS = ['look_at_image', 'pick_color'];
// Comedy Harness's own quick actions, as tools every model gets (local ones too, loaded when the chat calls for them):
// so a model can roll again, flip again or put a chess board in the chat by itself ("again", "one more", "let's play").
export const HARNESS_ACTIONS = ['roll_dice', 'flip_coin', 'start_chess'];
// The short rule a local model gets with them (it has no other studio tools, so STUDIO_PROMPT would list tools it lacks).
export const HARNESS_RULE_LEAN = 'roll_dice and flip_coin are real: call them for any roll or flip, also when the user wants it again ("again", "one more": the same dice as the last roll). Never make a roll or a flip up; say the result exactly as the tool gives it.';
const LANG_PARAM = 'The language all the text is written in, as a code: en, id, es, pt, fr, de, ru, ja, ko, zh… Write it in the language the user wrote in, unless they asked for another.';
export function studioToolDefs(guides = {}) {
  return {
    roll_dice: { description: 'Roll real dice (true randomness from the operating system). Always use this instead of inventing a roll, also when the user wants the same roll again ("again", "one more": use the dice from the last roll). If the user did not say which die, ask them first (D4, D6, D8, D10, D12, D20 or D100) and roll only after they answer. Notation: d20, 2d6, 3d6+2, 4d6kh3 (keep highest 3), 2d20kl1 (keep lowest 1), d100.', parameters: { type: 'object', properties: { dice: { type: 'string', description: 'Dice notation, e.g. "2d6+3"' } }, required: ['dice'] } },
    flip_coin: { description: 'Flip a real coin (true randomness). Always use this instead of inventing heads or tails. Also when the user wants another flip ("again", "one more").', parameters: { type: 'object', properties: { count: { type: 'integer', description: 'How many coins, default 1' } } } },
    start_chess: { description: 'Put a real chess board in the chat so the user can play chess against you. Comedy Harness keeps the board and enforces the official rules, so only legal moves are possible; you will be asked for each of your moves there. Use it whenever the user wants to play chess (or asks for a board). Never play chess in plain text. The user picks the time (10 minutes by default, or no timer) and their colour on the board, then presses Play. Pass color or minutes only if the user said what they want.', parameters: { type: 'object', properties: { color: { type: 'string', enum: ['white', 'black', 'random'], description: "The USER's side, only if they said" }, minutes: { type: 'integer', description: 'Minutes per side, only if the user said (0 = no timer)' } } } },
    calculate: { description: CALC_TOOL_DESCRIPTION, parameters: { type: 'object', properties: { expression: { type: 'string', description: 'An expression or short math question in English; several at once on separate lines' } }, required: ['expression'] } },
    detect_palette: { description: 'Find the color palette of images: the main colors as hex codes with their share, plus mood tags. Works on images attached to the chat (leave "image" out to scan them all) or on an image file path.', parameters: { type: 'object', properties: { image: { type: 'string', description: 'Attachment name or file path. Leave out to scan every attached image.' }, count: { type: 'integer', description: 'How many colors, 2 to 32 (default 8)' }, method: { type: 'string', enum: ['auto', 'dominant', 'exact'], description: 'dominant = main colors grouped, exact = the most used exact colors, auto (default) picks' } } } },
    read_image_text: { description: 'Read the text written in an image (offline text recognition with a cascade of clean-up passes for small, pixel, handwritten and dark-mode text). Use it to copy text out of a screenshot, photo or scan exactly. Works on attached images (leave "image" out for all of them) or on an image file path.', parameters: { type: 'object', properties: { image: { type: 'string', description: 'Attachment name or file path. Leave out to read every attached image.' } } } },
    look_at_image: { description: 'Built-in pixel-exact vision tool (useful both when you cannot see an image AND when you want exact measurements on an image you can see): measures exact dimensions, EXIF/PNG metadata, background, main subject, layout dividers, areas/shapes with exact inner text margins & centering, reconstructed tables, multi-pass OCR text with boxes and WCAG contrast, exact hex/RGB palette, colour map, ASCII picture, and two-image visual/text diffs. Zoom with region, auto-zoom to text with find_text, sample exact pixel colours with points, or compare two images with compare / show "diff". Works on attached images (leave "image" out for the newest) or image file paths.', parameters: { type: 'object', properties: { image: { type: 'string', description: 'Attachment name or file path. Leave out for the newest attached image.' }, compare: { type: 'string', description: 'Optional second image name or file path to pixel-diff and text-diff against the first.' }, region: { type: 'string', description: 'Zoom in: "x,y,width,height", "x 300-400, y 200-228", "0%,0%,50%,50%", or words like "top half", "top 20%", "bottom-right", "centre"' }, find_text: { type: 'string', description: 'Find matching OCR text in the image and automatically zoom into its area with exact coordinates and margins.' }, points: { type: 'string', description: 'Exact colors at points: "x,y; x,y" in pixels' }, show: { type: 'string', enum: ['summary', 'layout', 'ascii', 'outlines', 'colors', 'grid', 'text', 'diff', 'all'], description: 'summary (default); layout for detailed UI boxes & margins; ascii, outlines, colors or grid for bigger maps; text for all OCR lines; diff to compare two images; all for everything' } } } },
    pick_color: { description: 'Colour picker: exact colours measured from an image\'s pixels, never guessed by eye. HEX and RGB by default (formats "all" adds HSL, HSV, HWB, CMYK, OKLCH, OKLab, Lab, LCH, SwiftUI, UIKit, Flutter, Unity, terminal and WCAG contrast). JPEG and other compression noise is cleaned out: each point is measured over the flat area around it, and a design colour (Tailwind, CSS names) is named when the file can only have moved it that far. Give points to read colours at ("x,y; x,y" in the picture\'s pixels), find_text for the colour of a text and of what it sits on, or neither for the picture\'s colour roles (background, surfaces, accents, text, gradients) with ready CSS variables, for making something in the same colours. Works on attached images (leave "image" out for the newest) or image file paths.', parameters: { type: 'object', properties: { image: { type: 'string', description: 'Attachment name (or "image 2") or file path. Leave out for the newest attached image.' }, points: { type: 'string', description: 'Exact colours at points: "x,y; x,y" in pixels' }, find_text: { type: 'string', description: 'A text in the image: its colour and the colour of what it sits on (a button, a bar)' }, region: { type: 'string', description: 'Only this part: "x,y,width,height", "top 20%", "bottom-right"…' }, formats: { type: 'string', enum: ['main', 'all'], description: 'main (default): HEX and RGB; all: every colour format' } } } },
    create_presentation: { description: `Build a real PowerPoint file (.pptx, 16:9) and save it for the user. Write real, specific content; start with a "title" slide and end with "closing". Use charts, stats, tables and dashboards whenever there are numbers.\n${guides.layouts || ''}`, parameters: { type: 'object', properties: { deck: { type: 'object', description: 'The deck', properties: { title: { type: 'string' }, subtitle: { type: 'string' }, author: { type: 'string' }, theme: { type: 'string' }, language: { type: 'string', description: LANG_PARAM }, slides: { type: 'array', items: { type: 'object' }, description: 'Slides, each { layout, title, ...fields for that layout, notes }' } }, required: ['title', 'slides'] }, path: { type: 'string', description: 'Optional: where to save. Left out = Documents\\Comedy Harness.' } }, required: ['deck'] } },
    create_document: { description: `Build a real Word file (.docx) and save it for the user. Write the full text, not an outline.\n${guides.doc || ''}`, parameters: { type: 'object', properties: { document: { type: 'object', properties: { title: { type: 'string' }, subtitle: { type: 'string' }, author: { type: 'string' }, type: { type: 'string' }, style: { type: 'string' }, cover: { type: 'boolean' }, toc: { type: 'boolean' }, to: { type: 'string' }, from: { type: 'string' }, subject: { type: 'string' }, language: { type: 'string', description: LANG_PARAM }, summary: { type: 'array', items: { type: 'string' } }, content: { type: 'string', description: 'The whole document as Markdown' } }, required: ['title', 'content'] }, path: { type: 'string', description: 'Optional: where to save. Left out = Documents\\Comedy Harness.' } }, required: ['document'] } },
    create_spreadsheet: { description: `Build a real Excel file (.xlsx) with formatting, formulas and totals, and save it for the user.\n${guides.sheet || ''}`, parameters: { type: 'object', properties: { workbook: { type: 'object', properties: { title: { type: 'string' }, subtitle: { type: 'string' }, style: { type: 'string' }, accent: { type: 'string' }, currency: { type: 'string', description: 'Currency symbol, default $' }, language: { type: 'string', description: LANG_PARAM }, sheets: { type: 'array', description: '[{"name": ..., "columns": [...], "rows": [[...], ...]}, ...]', items: { type: 'object' } } }, required: ['title', 'sheets'] }, path: { type: 'string', description: 'Optional: where to save. Left out = Documents\\Comedy Harness.' } }, required: ['workbook'] } },
  };
}
export const STUDIO_PROMPT = 'Built-in tools you should use instead of guessing: roll_dice and flip_coin for anything random (never invent a roll or a flip); calculate for any math (never work numbers out in your head; it reads English, so translate first if the user wrote in another language); read_image_text to read text in an image; detect_palette for the colors of an image; look_at_image to see an image when you cannot or to measure exact pixel coordinates, margins, zoomed text, or visual diffs between two images; pick_color for exact colours in an image (HEX, RGB and more, cleaned of compression noise), and for a picture\'s colours when making something in the same colours.';
export const STUDIO_MAKE_PROMPT = 'When the user asks for a PowerPoint, Word or Excel file, build it with create_presentation, create_document or create_spreadsheet, then say where it was saved. Write the file in the language the user wrote in (or the one they ask for) and set its language. Never say a file was created unless a tool result says so. If a request leaves out what you need (no topic for a file, no image attached for a palette or for reading text, no die type for a roll), ask the user for it in one short question instead of guessing or calling the tool.';

// ------------------------------------------------------------------ asking for what is missing, and answers given without the model
export const DICE_TYPES = ['D4', 'D6', 'D8', 'D10', 'D12', 'D20', 'D100'];
export const CANCEL = /^\s*(never ?mind|nvm|cancel|stop|forget (it|that)|no thanks?|nothing|skip( it)?)\b/i;
// The die a short answer names ("D20", "a d8", "20", "2d6+1", "twenty sided"), or ''.
export function diceAnswer(text, count = 1) {
  const t = String(text || '').toLowerCase().trim();
  if (t.length > 60) return '';
  const m = t.match(/\b(\d{0,3})\s*d\s*(\d{1,5}|%)(?:\s*(kh|kl)\s*(\d+))?(?:\s*([+-])\s*(\d+))?(?![a-z])/);
  if (m) return `${m[1] || count}d${m[2] === '%' ? 100 : m[2]}${m[3] ? `${m[3]}${m[4]}` : ''}${m[5] ? `${m[5]}${m[6]}` : ''}`;
  const n = t.match(/^(?:a |an |the )?(\d{1,5}|four|six|eight|ten|twelve|twenty|hundred)(?:[\s-]*sided)?(?: one| die| dice)?[.!]?$/);
  return n ? `${count}d${SIDE_WORDS[n[1]] || Number(n[1])}` : '';
}
const FILLER = /\b(can|could|would|will|you|u|please|pls|plz|i|we|me|us|my|our|need|want|like|to|a|an|the|some|new|make|create|build|generate|prepare|design|write|draft|produce|put together|give|do|get|for|about|on|of|in|into|as|with|and|it|one|file|files|doc|docs|document|documents|word|ms|microsoft|docx|presentations?|slides?|slide ?decks?|deck|power ?point|pptx|ppt|pitch|slideshow|spreadsheets?|excel|xlsx|workbook|sheet|quick|simple|nice|good|formal|professional|short|long|now|thanks?|thx|hey|hi|hello|ok|okay|report|letter|memo|essay|proposal|article|tracker)\b/gi;
// What an Office request is actually about, with the request words taken out. '' means the user never said. said: the text in
// English (plugins/intents.js), when it was in another language: "Erstelle eine Präsentation" names no topic either.
export const officeTopic = (text, said = text) => {
  const about = String(said || '').replace(FILLER, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return said === text ? about : about.split(' ').filter((w) => !anyStopword(w)).join(' ');
};
export const OFFICE_NAME = { pptx: 'presentation', docx: 'document', xlsx: 'spreadsheet' };

// ------------------------------------------------------------------ the language an Office file is written in
// One the user names ("in English", "dalam bahasa Inggris", "auf Deutsch", "日本語で") wins; the earliest named one when
// there are several ("in Indonesian, not in English"). Names after "bahasa" need a word before them ("dalam bahasa
// Inggris"), so a deck about the English language ("presentasi tentang bahasa Inggris") is not taken for one.
const LANG_ASK = [
  ['en', /\b(?:in|into|to)\s+english\b|(?:dalam|pakai|pake|menggunakan|ke|versi)\s+bahasa\s+inggris|berbahasa\s+inggris|(?:en|al)\s+inglés|en\s+anglais|auf\s+englisch|(?:em|para\s+o)\s+inglês|на\s+английском|по-английски|英語で|영어로|用英文|用英语|英文版/iu],
  ['id', /\b(?:in|into|to)\s+(?:indonesian|bahasa(?:\s+indonesia)?)\b|(?:dalam|pakai|pake|menggunakan|ke|versi)\s+bahasa\s+indonesia|berbahasa\s+indonesia|(?:en|al)\s+indonesio|en\s+indonésien|auf\s+indonesisch|(?:em|para\s+o)\s+indonésio|на\s+индонезийском|インドネシア語で|인도네시아어로|用印尼语/iu],
  ['es', /\b(?:in|into|to)\s+spanish\b|(?:en|al)\s+(?:español|castellano)|(?:dalam|pakai|pake|ke)\s+bahasa\s+spanyol|en\s+espagnol|auf\s+spanisch|(?:em|para\s+o)\s+espanhol|на\s+испанском|по-испански|スペイン語で|스페인어로|用西班牙语/iu],
  ['pt', /\b(?:in|into|to)\s+portuguese\b|(?:em|para\s+o)\s+português|(?:en|al)\s+portugués|(?:dalam|pakai|pake|ke)\s+bahasa\s+portugis|en\s+portugais|auf\s+portugiesisch|на\s+португальском|ポルトガル語で|포르투갈어로|用葡萄牙语/iu],
  ['fr', /\b(?:in|into|to)\s+french\b|en\s+français|(?:dalam|pakai|pake|ke)\s+bahasa\s+prancis|(?:en|al)\s+francés|auf\s+französisch|(?:em|para\s+o)\s+francês|на\s+французском|по-французски|フランス語で|프랑스어로|用法语/iu],
  ['de', /\b(?:in|into|to)\s+german\b|auf\s+deutsch|(?:dalam|pakai|pake|ke)\s+bahasa\s+jerman|(?:en|al)\s+alemán|en\s+allemand|(?:em|para\s+o)\s+alemão|на\s+немецком|по-немецки|ドイツ語で|독일어로|用德语/iu],
  ['ru', /\b(?:in|into|to)\s+russian\b|на\s+русском|по-русски|(?:dalam|pakai|pake|ke)\s+bahasa\s+rusia|(?:en|al)\s+ruso|en\s+russe|auf\s+russisch|(?:em|para\s+o)\s+russo|ロシア語で|러시아어로|用俄语/iu],
  ['ja', /\b(?:in|into|to)\s+japanese\b|日本語で|(?:dalam|pakai|pake|ke)\s+bahasa\s+jepang|(?:en|al)\s+japonés|en\s+japonais|auf\s+japanisch|(?:em|para\s+o)\s+japonês|на\s+японском|일본어로|用日语|用日文/iu],
  ['ko', /\b(?:in|into|to)\s+korean\b|한국어로|(?:dalam|pakai|pake|ke)\s+bahasa\s+korea|(?:en|al)\s+coreano|en\s+coréen|auf\s+koreanisch|(?:em|para\s+o)\s+coreano|на\s+корейском|韓国語で|用韩语|用韩文/iu],
  ['zh', /\b(?:in|into|to)\s+(?:chinese|mandarin)\b|用中文|用汉语|中文版|(?:dalam|pakai|pake|ke)\s+bahasa\s+(?:mandarin|cina|china|tionghoa)|(?:en|al)\s+chino|en\s+chinois|auf\s+chinesisch|(?:em|para\s+o)\s+chinês|на\s+китайском|中国語で|중국어로/iu],
  ['it', /\b(?:in|into|to)\s+italian\b|in\s+italiano|(?:dalam|pakai|pake|ke)\s+bahasa\s+italia/iu],
  ['nl', /\b(?:in|into|to)\s+dutch\b|in\s+het\s+nederlands|(?:dalam|pakai|pake|ke)\s+bahasa\s+belanda/iu],
];
export function askedLanguage(text) {
  let best = null; let at = Infinity;
  for (const [code, re] of LANG_ASK) { const m = re.exec(String(text || '')); if (m && m.index < at) { best = code; at = m.index; } }
  return best;
}
// The language to write a file in: one the user names, else the one the request is written in, else fallback (the
// language the app replies in for this turn).
export function docLanguage(text, fallback = 'en') {
  const asked = askedLanguage(text);
  if (asked) return asked;
  const t = String(text || '');
  const found = writtenIn(t); // (knows short requests: "buat presentasi tentang keju")
  if (found && found !== 'en') return found;
  if ((t.toLowerCase().match(/[a-z']+/g) || []).some((w) => isStopword(w, 'en'))) return 'en';
  const fb = String(fallback || 'en');
  return fb === 'zh-CN' ? 'zh' : fb;
}
export const langName = (code) => LANG_NAMES[code] || LANG_NAMES[String(code).slice(0, 2)] || 'English';
// The line that tells a model which language to write a file in.
export function languageRule(code, kind) {
  const keep = { pptx: 'the JSON keys and the layout, variant and theme values', docx: 'the JSON keys and the type and style values', xlsx: 'the JSON keys and the style, column type and total values' }[kind] || 'the JSON keys';
  return `Language: write every piece of text (titles, subtitles, points, notes, labels${kind === 'xlsx' ? ', sheet names, column names, text cells' : ''}) in ${langName(code)}, even though these instructions are in English. Keep ${keep} exactly as shown, in English.`;
}
export const OFFICE_ASK = {
  pptx: 'What should the presentation be about? Tell me the topic, and anything you want in it (audience, number of slides, key points).',
  docx: 'What should the document be about? Tell me the topic and what kind it is (report, letter, memo, essay…), or paste the text you want turned into a document.',
  xlsx: 'What should the spreadsheet track? Tell me what it is for (a budget, a schedule, an inventory…), or paste the data.',
};
const folderOf = (p) => String(p || '').replace(/[\\/][^\\/]*$/, '');
// The signs some languages write before a reason and between the parts of a list.
const COLON = { fr: ' : ', ja: '：', 'zh-CN': '：' }; const COMMA = { ja: '、', 'zh-CN': '、' };
// "is 66 + 44 = 100?" gets a sentence with the right sum in it (it was "66 + 44 = 100 = **False**").
function checkedSum(x, say) {
  const { yes, rel, left, right } = x.check; if (yes) return say('Yes, **{0}** is right.', x.input);
  const [a, b] = x.input.split(/\s*(?:[<>!]=|[=<>≤≥≠])\s*/); const plain = (s) => /^[-−]?[\d.,'’\s]+$/.test(s || '');
  if (rel === '=' && plain(a) !== plain(b)) return plain(b) ? say('No. **{0} = {1}**, not {2}.', a, left, b) : say('No. **{0} = {1}**, not {2}.', b, right, a);
  return say('No, **{0}** isn’t right. The left side is {1} and the right side is {2}.', x.input, left, right);
}
// A short, exact reply for a finished tool result, so no model has to (mis)report it. lang: the language it is written in
// (studiotools.js sayLangFor), in whole sentences, so none comes out half translated.
export function studioReply(st, lang = 'en') {
  if (!st) return '';
  const say = tIn(lang); const own = (x) => localize(String(x || ''), lang); const list = (xs) => xs.join(COMMA[lang] || ', ');
  if (st.kind === 'coin') return st.flips.length === 1 ? say(`**${st.outcome}.**`) : say('**{0} heads, {1} tails** from {2} flips.', st.heads, st.tails, st.flips.length);
  if (st.kind === 'dice') {
    const kept = st.rolls.filter((_, i) => !st.dropped.includes(i)); const gone = st.dropped.map((i) => st.rolls[i]);
    const sum = `${kept.join(' + ')}${st.modifier ? ` ${st.modifier > 0 ? '+' : '−'} ${Math.abs(st.modifier)}` : ''}`;
    if (gone.length) return say('You rolled **{0}** on {1} ({2}, dropped {3}).', st.total, st.expression, sum, gone.join(', '));
    if (st.rolls.length > 1 || st.modifier) return say('You rolled **{0}** on {1} ({2}).', st.total, st.expression, sum);
    const note = st.total === st.sides ? say('The highest it goes.') : st.total === 1 ? say('The lowest it goes.') : '';
    return say('You rolled **{0}** on {1}.{2}', st.total, st.expression, note && !COMMA[lang] ? ` ${note}` : note);
  }
  if (st.kind === 'calc') return [...[st, ...(st.more || [])].map((x) => (x.error ? `${x.input}: ${x.error}` : x.check ? checkedSum(x, say) : `${x.input} = **${x.result}**`)), ...(st.read ? [st.read] : [])].join('\n\n'); // (read: how a number was read that could have meant two things)
  if (st.kind === 'palette') {
    return say('The main colors are {0}. Overall it reads as {1}. Click a color above to copy its code, or copy the whole palette as CSS, JSON or a GIMP palette.',
      list(st.colors.slice(0, 5).map((c) => say('**{0}** ({1}, {2}%)', c.hex.toUpperCase(), say(c.name.toLowerCase()), Math.max(1, Math.round(c.share * 100))))), list(st.tags.map((x) => say(x)).map((x) => x.charAt(0).toLowerCase() + x.slice(1)))); // (only the first letter: German writes its nouns with a capital)
  }
  if (st.kind === 'ocr') {
    const ok = st.images.filter((x) => x.ok && x.text);
    if (!ok.length) return say('I couldn’t find any readable text in that image.');
    return ok.map((x) => `${st.images.length > 1 ? `**${x.name}**\n\n` : ''}${x.text.split('\n').map((l) => `> ${l}`).join('\n')}`).join('\n\n');
  }
  // One sentence per kind of file, so every language can say it grammatically; the detail ("12 slides · Harvest") is translated piece by piece.
  if (st.kind === 'file' && onPhone()) return say(`Your ${OFFICE_NAME[st.type] || 'file'} **{0}** is ready ({1}). Open, save or share it above. Tell me what to change and I will rebuild it.`, st.title || st.name, own(st.detail));
  if (st.kind === 'file') return say(`Your ${OFFICE_NAME[st.type] || 'file'} **{0}** is ready ({1}). It is saved in \`{2}\`; use **Open** above to look at it. Tell me what to change and I will rebuild it.`, st.title || st.name, own(st.detail), folderOf(st.path));
  if (st.kind === 'error') { const why = own(st.message); return `${say(st.title || 'That didn’t work.').replace(/[.。]$/, '')}${COLON[lang] || ': '}${why}${/[.!?…。！？]$/.test(why) ? '' : COMMA[lang] ? '。' : '.'}`; }
  return '';
}
const TOOL_LOOK = { roll_dice: ['dice', 'Dice Roll'], flip_coin: ['coin', 'Coin Flip'], calculate: ['calc', 'Calculator'], count_and_sort: ['text', 'Count and Sort'], make_password: ['lock', 'Password'], detect_palette: ['palette', 'Color Palette'], read_image_text: ['text', 'Text in Image'], look_at_image: ['eye', 'Built-In Vision'], pick_color: ['palette', 'Color Picker'], create_presentation: ['slides', 'Presentation'], create_document: ['file', 'Word Document'], create_spreadsheet: ['table', 'Spreadsheet'],
  note_create: ['note', 'New Note'], note_append: ['note', 'Add to Note'], note_link: ['note', 'Link Notes'], note_edit: ['note', 'Change Note'], note_read: ['note', 'Read Note'], note_search: ['search', 'Search Notes'], note_folders: ['folder', 'Vault Folders'] };
// A studio tool the model called, while it runs or when it failed: the same card as the results, not a raw tool row.
export function studioToolCard(name, state, message) {
  const [icon, label] = TOOL_LOOK[name] || ['sliders', name];
  const sub = { run: 'working…', wait: 'needs your OK', bad: 'didn’t work', stop: 'not run' }[state] || '';
  return `<div class="studio${state === 'bad' ? ' failed' : ''}"><div class="studio-head">${ic(icon)}<span>${esc(label)}</span><span class="studio-sub">${sub && esc(Tl(sub))}</span></div>${message ? `<div class="studio-body muted">${esc(String(message).replace(/^Error:\s*/, ''))}</div>` : ''}</div>`;
}
export const STUDIO_RESULT_RULE = 'Comedy Harness already ran its built-in tools for the latest message; the results are attached to it. They are real and final: report a dice roll or coin flip exactly as given, give a calculated number exactly as given (you may explain the steps), and for a file that was built say that it is ready, what it contains in a few sentences, and where it was saved. Do not redo the work, do not print JSON, and do not change any result. If a result says something failed, say so plainly.';
export const NO_FILES_RULE = 'You cannot create or save files in this chat. Never claim that you made, saved or attached a file. If the user wants a file, give the content in your reply.';

// ------------------------------------------------------------------ spotting what a message asks for
const ABOUT_CODE = /```|\b(code|function|script|program|class|python|javascript|java|c\+\+|c#|lua|rust|algorithm|simulator?|simulate|probabilit|chance|odds|expected value|how (do|does|to|can|would)|why|explain|what (is|are) (a|an|the)\b)/i;
export function coinIntent(text) {
  const t = String(text || '');
  if (t.length > 160 || ABOUT_CODE.test(t) || countsTries(t)) return 0;
  // (the verb after the coin too: "コインを投げて", "सिक्का उछालो" read as "coin を throw", "coin throw")
  if (!/\b(flip|toss|throw)\b[^.?!]{0,20}\bcoins?\b|\bcoins?\b[^.?!]{0,12}\b(flip|toss|throw)\b|\bcoin ?(flip|toss)\b|\bheads or tails\b/i.test(t)) return 0;
  const n = t.match(/\b(\d{1,3})\s+(?:coins?|times)\b/i)?.[1] || { two: 2, three: 3, four: 4, five: 5, ten: 10, twice: 2 }[(t.match(/\b(two|three|four|five|ten)\s+(?:coins?|times)\b|\b(twice)\b/i) || []).slice(1).find(Boolean)?.toLowerCase()];
  return Math.min(Number(n) || 1, 100);
}
// "Roll two dice 100000 times. How often is the sum 12?" is a calculation, and the model gets a tool for it (public/codebox.js). The window asked which
// die to roll, and for "flip a coin 1,000 times" it flipped one.
const HOW_OFTEN = /\b(?:how (?:often|likely|many)|probabilit\w*|chances?|odds|on average|average|distribution|histogram|simulat\w*|percent\w*)\b/i; const TRIES = /\b(?:\d+|ten|twenty|fifty|hundred|thousand|million)\s+(?:times|rolls|flips|throws|tosses|tries)\b/i;
function countsTries(t) { return manyTries(t) || (HOW_OFTEN.test(t) && TRIES.test(t)); }
const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const SIDE_WORDS = { four: 4, six: 6, eight: 8, ten: 10, twelve: 12, twenty: 20, hundred: 100 };
// Dice notation for a message that asks for a roll, or '' when it doesn't.
export function diceIntent(text) {
  const t = String(text || '').toLowerCase();
  if (t.length > 200 || ABOUT_CODE.test(t) || countsTries(t)) return '';
  const notation = t.match(/\b(\d{0,3})d(\d{1,5}|%)(?:\s*(kh|kl)\s*(\d+))?(?:\s*([+-])\s*(\d+))?(?![a-z])/);
  const asked = /\b(roll|throw|toss|cast)\b/.test(t);
  if (notation && (asked || t.replace(notation[0], '').trim().length < 24)) {
    let expr = `${notation[1] || 1}d${notation[2] === '%' ? 100 : notation[2]}`;
    if (notation[3]) expr += `${notation[3]}${notation[4]}`;
    else if (/\bdisadvantage\b/.test(t)) expr = `2d${notation[2]}kl1`;
    else if (/\badvantage\b/.test(t)) expr = `2d${notation[2]}kh1`;
    if (notation[5]) expr += `${notation[5]}${notation[6]}`;
    return expr;
  }
  if (!asked || !/\b(dice|die)\b/.test(t)) return '';
  const count = t.match(/\b(\d{1,3}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:[a-z-]+\s+){0,2}(?:dice|die)\b/);
  const sides = t.match(/\b(\d{1,5}|four|six|eight|ten|twelve|twenty|hundred)[\s-]*sided\b/);
  const c = count ? (NUM_WORDS[count[1]] || Number(count[1]) || 1) : 1;
  if (!sides) return `ask:${c}`; // no die type given: the user is asked which one
  const sd = SIDE_WORDS[sides[1]] || Number(sides[1]);
  return `${c}d${sd}`;
}
export const paletteIntent = (text) => /\b(colou?r palettes?|palettes?|dominant colou?rs?|main colou?rs?|(what|which) colou?rs?|colou?r scheme|hex (codes?|colou?rs?|values?)|(detect|extract|find|get|pull|identify|scan)\b[^.?!]{0,30}\bcolou?rs?)\b/i.test(String(text || ''));
export const readTextIntent = (text) => /\b(ocr|transcribe|read (this|the|it|that|what)|what does (it|this|that|the [a-z ]{1,20}) say|what('s| is) written|text (in|on|from|of) (this|the|that|my)|extract (the )?text|copy (the )?text|image to text|type (this|it) out)\b/i.test(String(text || ''));
const MAKE = /\b(make|create|build|generate|prepare|design|write|draft|produce|put together|need|want|give me|can you do|turn (this|it|that|these)|convert (this|it|that|these)|export)\b/i;
const HOWTO = /\b(how (do|to|can|would|does)|what is|what's|formula for|vlookup|xlookup|pivot table|macro|vba|shortcut|keyboard|tips? for|difference between)\b/i;
// "Make a PDF of this Word file": the Office file is there already, and a PDF is wanted (create_pdf). "from a PDF" is the other way round, and with
// "make a presentation and a PDF of it" a new one is wanted, too.
const PDF_WANTED = /(?<!\b(?:from|of|about|with|using|on|de|dari) )\b(?:an?|one|as|to|into|in|un|um|ein|sebuah|als|en|em|ke|jadi) (?:an?|un|um|ein)?\s?pdfs?\b|\b(?:make|create|generate|export|save|print|need|want|build|produce|get|give)(?: me| us)? pdfs?\b/i; const NEW_OFFICE = /\b(?:make|create|build|generate|prepare|design|write|draft|produce|need|want|give me)(?: me| us)? (?:an?|another|one|some|new)\b(?:(?!\bpdfs?\b)[^.?!]){0,40}\b(?:presentations?|slides?(?:how)?|deck|power ?point|pptx|spreadsheets?|excel|xlsx|workbook|word|docx?|documents?|report|letter|memo|essay|resume|cv)\b/i;
// 'pptx' | 'docx' | 'xlsx' | '' : does the message ask for an Office file to be made?
// "Put my budget into Excel: rent 800, food 300" makes one, too, when what goes in stands in the same message ("put this into Excel" means something from before)
const PUT_IN = /^\s*(?:please |can you |could you )?(?:put|enter|list|save) (?!(?:this|that|these|those|it|them)\b)[^.?!]{2,80}? (?:in|into|to|as) (?:an? |a new )?(?:ms |microsoft )?(?:excel|xlsx|spreadsheet|word|docx|power ?point|pptx)\b/i; const putIn = (t) => PUT_IN.test(t) && (t.match(/\d+/g) || []).length > 1;
export function officeIntent(text) {
  const t = String(text || '');
  if (!t || t.length > 6000 || !(MAKE.test(t) || putIn(t)) || HOWTO.test(t.slice(0, 200)) || (PDF_WANTED.test(t) && !NEW_OFFICE.test(t))) return '';
  if (/\b(presentations?|slide ?decks?|slides|power ?point|pptx|pitch deck|slideshow|deck)\b/i.test(t)) return 'pptx';
  if (/\b(spreadsheets?|excel|xlsx|workbook|(budget|expense|sales|inventory|grade|attendance|time) ?sheet|tracker)\b/i.test(t) && !/\b(google sheets?|csv)\b/i.test(t)) return 'xlsx';
  if (/\b(make|create|write|draft|build|generate|prepare|produce|need|want)\b[^.?!]{0,24}\b(documents?|docs?)\b|\bword (doc(ument)?s?|files?)\b|\bdocx\b|\b(as|in|into|to) (a |an )?(ms |microsoft )?word\b|\b(report|letter|memo|essay|proposal|resume|cv|article|handbook|manual)\b[^.?!]{0,40}\b(document|file|doc)\b|\b(document|doc)\b[^.?!]{0,30}\b(report|letter|memo|essay|proposal)\b/i.test(t)) return 'docx';
  return '';
}
// Follow-ups to a file the harness just built ("add a slide about pricing", "make it shorter").
export const reviseIntent = (text) => { const t = String(text || ''); return t.length < 600 && /\b(add|remove|delete|change|replace|edit|update|fix|redo|rewrite|shorten|shorter|longer|expand|more|fewer|less|another|rename|reorder|move|swap|make (it|them|this|that|the)|use (a |the )?(different|another|dark|light)|theme|slide \d+|sheet|column|row|section|paragraph|chart|table)\b/i.test(t) && !HOWTO.test(t.slice(0, 80)); };

// ------------------------------------------------------------------ JSON the model writes for an Office file
export function specPrompt(kind, guides, previous, lang = 'en') {
  const base = previous
    ? `Here is the current version as JSON. Apply the user's requested change and return the COMPLETE updated JSON (keep everything they did not ask to change):\n${JSON.stringify(previous).slice(0, 14000)}`
    : 'Write real, specific, accurate content. For numbers, dates and names use only ones you are confident about or that are in the material given; otherwise keep it general rather than inventing exact figures.';
  if (kind === 'pptx') return phoneGuide('create_presentation', `You design presentations. Reply with ONE JSON object and nothing else:\n{"title": "...", "subtitle": "...", "theme": "", "slides": [ {"layout": "...", "title": "...", ...fields for that layout..., "notes": "1-2 sentences of speaker notes"} ]}\n${guides.layouts || ''}\nRules: first slide "title", last slide "closing". Unless the user asks for a number of slides, use 8 to 12. Pick a different, fitting layout for each slide; use chart, dashboard, stats, table or progress when there are numbers; never use "bullets" more than twice. Keep text short: titles under 9 words, points under 16 words.\n${base}\n${languageRule(lang, kind)}`);
  if (kind === 'xlsx') return `You build spreadsheets. Reply with ONE JSON object and nothing else:\n{"title": "...", "subtitle": "", "style": "", "currency": "$", "sheets": [ {"name": "...", "columns": [ {"name": "...", "type": "...", "formula": "", "total": ""} ], "rows": [[...], ...] } ]}\n${guides.sheet || ''}\nRules: 6 to 20 realistic rows per sheet unless the user gave the data (then use exactly their data). Use formula columns for anything that can be computed from other columns. Leave a formula column's cells as "" in rows.\n${base}\n${languageRule(lang, kind)}`;
  return `You write documents. Reply with ONE JSON object and nothing else:\n{"title": "...", "subtitle": "...", "type": "report", "author": "", "summary": ["one or two sentences"], "content": "the whole document as Markdown"}\n${guides.doc || ''}\nRules: write the complete text in full sentences and paragraphs, with ## headings for sections. Use a table or a list where it really helps. Do not repeat the title inside content.\n${base}\n${languageRule(lang, kind)}`;
}
// The first complete JSON object in a model reply (it may be wrapped in thinking, prose or a code fence).
export function extractJson(text) {
  const s = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  for (let start = s.indexOf('{'); start >= 0; start = s.indexOf('{', start + 1)) {
    let depth = 0; let inStr = false; let escNext = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) { if (escNext) escNext = false; else if (c === '\\') escNext = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) {
        try { const v = JSON.parse(s.slice(start, i + 1)); if (v && typeof v === 'object') return v; } catch { /* try the next opening brace */ }
        break;
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ result cards
const FILE_LOOK = { pptx: ['slides', 'PowerPoint'], docx: ['file', 'Word'], xlsx: ['table', 'Excel'], pdf: ['file', 'PDF'] };
const safeHex = (h) => (/^#[0-9a-f]{3,8}$/i.test(String(h || '')) ? h : 'transparent');
export function studioCard(st) {
  if (!st || !st.kind) return '';
  if (String(st.kind).startsWith('note') || st.kind === 'vault-needed') return noteCard(st);
  if (st.kind === 'project-folder') { // a build with no folder picked: the project's own folder (autoProjectFolder in public/teams.js)
    const by = { you: 'the name you gave', model: 'named by the AI', request: 'named from your request' }[st.by] || '';
    return `<div class="studio project-folder"><div class="studio-head">${ic('folder')}<span>New Project Folder: ${esc(st.name)}</span><span class="studio-sub">${esc(by)}</span></div>
      <div class="studio-body"><p>No folder was picked, so the project goes in Comedy Harness’s Projects folder: ${esc(st.path)}</p>
      <div class="vault-acts"><button class="btn small" data-reveal="${esc(st.path)}">${esc(T('Open in {0}', T(osWords(systemOf(st.path)).files)))}</button></div></div></div>`;
  }
  if (st.kind === 'dice') {
    const rolls = Array.isArray(st.rolls) ? st.rolls : [];
    const dropped = Array.isArray(st.dropped) ? st.dropped : [];
    const faces = moreList(rolls.map((v, i) => `<span class="die${dropped.includes(i) ? ' drop' : v === st.sides ? ' top' : v === 1 ? ' low' : ''}"><span>${esc(v)}</span></span>`), 60);
    return `<div class="studio dice"><div class="studio-head">${ic('dice')}<span>Rolled ${esc(st.expression)}</span><span class="studio-sub">true random</span></div>
      <div class="studio-body"><div class="dice-row">${faces}${st.modifier ? `<span class="die mod"><span>${st.modifier > 0 ? '+' : '−'}${esc(Math.abs(st.modifier))}</span></span>` : ''}</div>
      <div class="studio-total"><b>${esc(st.total)}</b>${rolls.length > 1 || st.modifier ? `<span>total · range ${esc(st.min)} to ${esc(st.max)}</span>` : ''}</div></div></div>`;
  }
  if (st.kind === 'coin') {
    // Each side is a picture with its word under it: a first letter means nothing in another language, and in Spanish
    // and Portuguese both sides start with the same one (Cara / Cruz, Cara / Coroa).
    const flips = Array.isArray(st.flips) ? st.flips : [];
    const one = flips.length === 1;
    const face = (f) => `<span class="coin-face${f === 'Heads' ? ' heads' : ''}" title="${esc(f)}">${ic(f === 'Heads' ? 'coin-heads' : 'coin-tails')}</span>`;
    const words = !one && flips.length <= 24; // (more than that: the pictures and the totals say it)
    return `<div class="studio coin"><div class="studio-head">${ic('coin')}<span>${one ? 'Coin Flip' : `Flipped ${flips.length} coins`}</span><span class="studio-sub">true random</span></div>
      <div class="studio-body"><div class="dice-row">${flips.map((f) => (words ? `<span class="coin-side">${face(f)}<small>${esc(f)}</small></span>` : face(f))).join('')}</div>
      <div class="studio-total">${one ? `<b>${esc(st.outcome)}</b>` : `<b>${esc(st.heads)}</b><span>Heads</span><b class="tails">${esc(st.tails)}</b><span>Tails</span>`}</div></div></div>`;
  }
  if (st.kind === 'calc') {
    const own = (x) => (x.error ? x : showCalc(x, numberLang(), (w) => tr(w))); // in the app's language: 7,125 is 7.125 in German, 5 miles 5 Meilen
    const code = (x) => esc(String(x).replace(/[₀-₉]+$/, '')); // (copied without the little number that says the base: 1010₂)
    if (st.more?.length) {
      return `<div class="studio calc"><div class="studio-head">${ic('calc')}<span>Calculated exactly</span><span class="studio-sub">${esc(st.type || 'math')}</span></div>
      <div class="studio-body calc-list">${[st, ...st.more].map(own).map((x) => `<div class="calc-line"><span class="calc-expr">${esc(x.input)}</span>${x.error ? `<span class="muted">${esc(x.error)}</span>` : `<b data-copy="${code(x.result)}" title="Click to copy">${esc(x.result)}</b>`}</div>`).join('')}</div></div>`;
    }
    const c = own(st); const steps = (c.steps || []).filter((x) => x && x !== `${c.input} = ${c.result}`);
    return `<div class="studio calc"><div class="studio-head">${ic('calc')}<span>Calculated exactly</span><span class="studio-sub">${esc(st.type || 'math')}</span></div>
      <div class="studio-body"><div class="calc-expr">${esc(c.input)}</div><div class="calc-res" data-copy="${code(c.result)}" title="${esc(T('Click to copy'))}">${esc(c.result)}</div>
      ${steps.length ? `<details class="studio-more"><summary>How It Was Worked Out</summary><ol>${steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details>` : ''}</div></div>`;
  }
  if (st.kind === 'password') return passwordCard(st, ic('lock'));
  if (st.kind === 'count') { // count_and_sort (public/exactly.js)
    const c = st.counts || {}; const rows = [['Words', c.words], ['Letters', c.letters], ['Characters with Spaces', c.characters], ['Characters Without Spaces', c.dense], ['Sentences', c.sentences], ['Lines of Text', c.lines]];
    return `<div class="studio calc"><div class="studio-head">${ic('text')}<span>Counted exactly</span></div><div class="studio-body calc-list"><div class="calc-expr notranslate">${esc(st.sample || '')}</div>${rows.map(([k, n]) => `<div class="calc-line"><span>${esc(T(k))}</span><b data-copy="${esc(n)}" title="${esc(T('Click to copy'))}">${esc(num(n))}</b></div>`).join('')}</div></div>`;
  }
  if (st.kind === 'list') {
    const items = (Array.isArray(st.items) ? st.items : []).map(String); const all = esc(items.join('\n')); const head = { sort: 'Sorted', shuffle: 'In a random order', unique: 'Without doubles', pick: 'Picked at random' }[st.what] || 'List';
    const sub = st.what === 'pick' && st.range ? `${num(st.range[0])}–${num(st.range[1])}` : many(st.what === 'pick' ? st.of : items.length, '1 entry', '{0} entries');
    return `<div class="studio calc"><div class="studio-head">${ic(st.what === 'sort' || st.what === 'unique' ? 'list-check' : 'dice')}<span>${esc(T(head))}</span><span class="studio-sub">${esc(sub)}</span></div>
      <div class="studio-body">${items.length === 1 ? `<div class="calc-res notranslate" data-copy="${all}" title="${esc(T('Click to copy'))}">${esc(items[0])}</div>` : `<pre class="list-out notranslate" data-copy="${all}" title="${esc(T('Click to copy'))}">${items.map((x, i) => `${String(i + 1).padStart(String(items.length).length)}. ${esc(x)}`).join('\n')}</pre>`}</div></div>`;
  }
  if (st.kind === 'palette') {
    const colors = Array.isArray(st.colors) ? st.colors : [];
    return `<div class="studio palette"><div class="studio-head">${ic('palette')}<span>Color Palette</span><span class="studio-sub">${esc(st.count)} image${st.count === 1 ? '' : 's'} · click a color to copy</span></div>
      <div class="studio-body"><div class="pal-bar">${colors.map((c) => `<i style="background:${safeHex(c.hex)};flex:${Math.max(0.04, Number(c.share) || 0).toFixed(3)}"></i>`).join('')}</div>
      <div class="swatches">${colors.map((c) => `<button class="swatch" data-copy="${esc(c.hex)}" title="Copy ${esc(c.hex)}"><i style="background:${safeHex(c.hex)}"></i><b>${esc(String(c.hex || '').toUpperCase())}</b><span>${esc(Tl(c.name))} · ${Math.max(1, Math.round((Number(c.share) || 0) * 100))}%</span></button>`).join('')}</div>
      ${st.tags?.length ? `<div class="pal-tags">${st.tags.map((x) => `<span>${esc(Tl(x))}</span>`).join('')}</div>` : ''}
      ${st.formats ? `<details class="studio-more"><summary>Copy the palette as CSS, JSON or a GIMP palette</summary>${[['CSS Variables', st.formats.css], ['JSON', st.formats.json], ['GIMP Palette (.gpl)', st.formats.gpl]].map(([n, t]) => `<div class="pal-fmt"><span>${esc(n)}</span><pre data-copy="${esc(t)}" title="${esc(T('Click to copy'))}">${esc(t)}</pre></div>`).join('')}</details>` : ''}
      ${st.images?.length > 1 ? `<details class="studio-more"><summary>Each Image</summary>${st.images.map((p) => `<div class="pal-img"><span class="notranslate">${esc(p.name)}</span><div class="pal-mini">${(p.colors || []).map((h) => `<i style="background:${safeHex(h)}" data-copy="${esc(h)}" title="${esc(h)}"></i>`).join('')}${p.error ? esc(tr(p.error)) : ''}</div></div>`).join('')}</details>` : ''}</div></div>`;
  }
  if (st.kind === 'ocr') {
    const imgs = Array.isArray(st.images) ? st.images : [];
    const ok = imgs.filter((x) => x.ok && x.text);
    return `<div class="studio ocr"><div class="studio-head">${ic('text')}<span>${esc(imgs.length === 1 ? T('Read the text in the image') : T('Read the text in {0} images', imgs.length))}</span><span class="studio-sub">${ok.length ? esc(many(ok.reduce((a, x) => a + x.text.split(/\s+/).length, 0), '1 word', '{0} words')) : 'no text found'}</span></div>
      ${ok.length ? `<div class="studio-body">${imgs.map((x) => `<details class="studio-more"${imgs.length === 1 ? ' open' : ''}><summary>${esc(x.name)}${x.ok ? '' : esc(inBrackets(T('couldn’t be read')))}</summary><pre data-copy="${esc(x.text)}" title="${esc(T('Click to copy'))}">${esc(x.text || tr(x.error || '') || T('(no text)'))}</pre></details>`).join('')}</div>` : ''}</div>`;
  }
  if (st.kind === 'pick') {
    const imgs = Array.isArray(st.images) ? st.images : [];
    const ok = imgs.filter((x) => !x.error);
    const sw = (hex, label) => `<button class="swatch" data-copy="${esc(hex)}" title="Copy ${esc(hex)}"><i style="background:${safeHex(hex)}"></i><b>${esc(hex)}</b><span>${label}</span></button>`;
    return `<div class="studio palette pick"><div class="studio-head">${ic('palette')}<span>Color Picker</span><span class="studio-sub">${imgs.length} image${imgs.length === 1 ? '' : 's'} · click a color to copy</span></div>
      <div class="studio-body">${imgs.map((x) => x.error ? `<div class="muted"><span class="notranslate">${esc(x.name)}</span>: ${esc(tr(x.error))}</div>` : `<div class="vis-img"><b class="notranslate">${esc(x.name)}</b>
        ${x.colors?.length ? `<div class="pal-bar">${x.colors.map((c) => `<i style="background:${safeHex(c.hex)};flex:${Math.max(0.04, Number(c.share) || 0).toFixed(3)}" title="${esc(c.hex)}" data-copy="${esc(c.hex)}"></i>`).join('')}</div>` : ''}
        ${x.picks?.length ? `<div class="swatches">${x.picks.map((p) => sw(p.hex, `<span class="notranslate">(${esc(p.x)}, ${esc(p.y)})</span>`)).join('')}</div>` : ''}
        ${x.roles?.length ? `<div class="swatches">${x.roles.map((r) => sw(r.hex, esc(PICK_ROLES[r.role] || r.role))).join('')}</div>` : ''}</div>`).join('')}
      ${ok.length ? '' : '<div class="muted">Nothing could be looked at.</div>'}</div></div>`;
  }
  if (st.kind === 'vision') {
    const imgs = Array.isArray(st.images) ? st.images : [];
    const ok = imgs.filter((x) => !x.error);
    return `<div class="studio vision"><div class="studio-head">${ic('eye')}<span>${esc(imgs.length === 1 ? T('Built-in vision looked at the image') : T('Built-in vision looked at {0} images', imgs.length))}</span><span class="studio-sub">not 100% accurate</span></div>
      <div class="studio-body">${imgs.map((x) => x.error ? `<div class="muted">${esc(x.name)}: couldn’t be opened (${esc(x.error)})</div>` : `<div class="vis-img"><b class="notranslate">${esc(x.name)}</b><span>${esc(pictureLine(x))}${x.zone ? ` · zoomed on x ${esc(x.zone.x)}–${esc(Number(x.zone.x) + Number(x.zone.w))}, y ${esc(x.zone.y)}–${esc(Number(x.zone.y) + Number(x.zone.h))}` : ''}</span>
        ${x.colors?.length ? `<div class="pal-bar">${x.colors.map((c) => `<i style="background:${safeHex(c.hex)};flex:${Math.max(0.04, Number(c.share) || 0).toFixed(3)}" title="${esc(String(c.hex || '').toUpperCase())} ${esc(Tl(c.name))}" data-keep="title" data-copy="${esc(c.hex)}"></i>`).join('')}</div>` : ''}
        ${x.points?.length ? `<div class="vis-points">${x.points.map((p) => `<span data-copy="${esc(p.hex)}" title="Click to copy"><i style="background:${safeHex(p.hex)}"></i>(${esc(p.x)}, ${esc(p.y)}) ${esc(String(p.hex || '').toUpperCase())}</span>`).join('')}</div>` : ''}
        ${x.text?.length ? `<details class="studio-more"><summary>Text It Read (${x.text.length} line${x.text.length === 1 ? '' : 's'})</summary><pre data-copy="${esc(x.text.join('\n'))}" title="${esc(T('Click to copy'))}">${esc(x.text.join('\n'))}</pre></details>` : ''}
        ${x.ascii ? `<details class="studio-more"><summary>What the model gets as a picture</summary><pre class="vis-ascii notranslate">${x.letters ? letterPicture(x.ascii, x.letters) : esc(x.ascii)}</pre></details>` : ''}</div>`).join('')}
      ${st.diff ? `<details class="studio-more" open><summary>Visual Differences</summary><pre data-copy="${esc(st.diff)}" title="${esc(T('Click to copy'))}">${esc(st.diff)}</pre></details>` : ''}
      ${ok.length ? '' : '<div class="muted">Nothing could be looked at.</div>'}</div></div>`;
  }
  if (st.kind === 'file') {
    const [icon, app] = FILE_LOOK[st.type] || ['file', 'File'];
    return `<div class="studio made"><div class="made-row"><span class="made-ic">${ic(icon)}<i>${esc(String(st.type || '').toUpperCase())}</i></span>
      <div class="made-text"><b class="notranslate">${esc(st.title || st.name)}</b><span>${esc(app)} · ${esc(st.detail || '')}</span><span class="made-path" title="${esc(st.path)}">${esc(st.path)}</span></div>
      ${onPhone() ? phoneFileButtons(st.path, { big: true }) : `<div class="made-acts"><button class="btn small primary" data-made-open="${esc(st.path)}">Open</button><button class="btn small" data-made-show="${esc(st.path)}">Show in Folder</button></div>`}</div>
      ${st.lines?.length ? `<details class="studio-more"><summary>${st.type === 'pptx' ? 'Slides' : st.type === 'xlsx' ? 'Sheets' : 'Sections'}</summary><ol class="notranslate">${st.lines.map((l) => `<li>${esc(String(l).replace(/^\d+\.\s*/, ''))}</li>`).join('')}</ol></details>` : ''}</div>`;
  }
  if (st.kind === 'error') return `<div class="studio failed"><div class="studio-head">${ic('alert')}<span>${esc(st.title || 'That didn’t work.')}</span></div><div class="studio-body muted">${esc(st.message || '')}</div></div>`;
  return '';
}
// What built-in vision saw in a picture, in one line in the app's language. (The server's own sentence, summaryLine in
// lib/vision/see.js, is for the models.)
const WHERE = { 'top left': 'main subject at the top left', top: 'main subject at the top', 'top right': 'main subject at the top right', left: 'main subject on the left', centre: 'main subject in the middle', right: 'main subject on the right',
  'bottom left': 'main subject at the bottom left', bottom: 'main subject at the bottom', 'bottom right': 'main subject at the bottom right' };
function pictureLine(x) {
  if (!x.kind) return x.summary || '';
  const lines = x.lines ?? x.text?.length ?? 0; const [a, b] = [...new Set((x.colors || []).map((c) => c.name))].map((c) => T(c));
  return [`${x.w} × ${x.h}`, T(x.kind), lines ? many(lines, '1 line of text', '{0} lines of text') : '', b ? T('mostly {0} and {1}', a, b) : a ? T('mostly {0}', a) : '', WHERE[x.subject] ? T(WHERE[x.subject]) : ''].filter(Boolean).join(' · ');
}
// The colour roles on the picker's card (on-screen words; translated).
const PICK_ROLES = { background: 'Background', surface: 'Surface', accent: 'Accent', 'accent 2': 'Accent 2', 'accent 3': 'Accent 3', text: 'Text', 'text on accent': 'Text on Accent' };
// Built-in vision's colour picture for the card: the rulers as they are, and each letter of the picture on its own
// colour (the legend's hex), so the person sees what the model reads.
function letterPicture(text, hexes) {
  return String(text).split('\n').map((line) => {
    const m = line.match(/^(.*?\|)(.*)(\|)$/);
    if (!m) return esc(line);
    const cells = [...m[2]].map((ch) => {
      const hex = hexes[ch]; if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return esc(ch);
      const n = parseInt(hex.slice(1), 16); const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      return `<i class="vis-cell" style="background:${hex};color:${lum > 0.55 ? '#000' : '#fff'}">${esc(ch)}</i>`;
    }).join('');
    return `${esc(m[1])}${cells}${esc(m[3])}`;
  }).join('\n');
}
export const STUDIO_WORKING = { dice: ['Rolling', 'the dice'], coin: ['Flipping', 'a coin'], calc: ['Calculating', ''], palette: ['Scanning', 'colors in your images'], ocr: ['Reading', 'the text in your images'], vision: ['Looking', 'at your images'], pptx: ['Building', 'the presentation'], docx: ['Writing', 'the document'], xlsx: ['Building', 'the spreadsheet'] };
