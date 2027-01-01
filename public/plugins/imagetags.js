// Hidden plugin: picture numbers, for every AI in Comedy Harness (app, helpers and the CLI).
// Every picture the user attaches in a chat gets a number in the order it was attached: Image 1, Image 2… The number
// shows under the picture (in the message box and in the chat), the model gets the same tag after each picture, and a
// message that says "image 2", "images 4-9", "image 1 and 3", "the last image", "frame 12" or "#12-#20 frame" gets a
// hidden note saying which pictures (or which video frames, public/plugins/videoframes.js) those are, so "do it like
// image 1, now it looks like image 2" is read right by small models too. The words are read in the app's 10 languages
// ("gambar 4 sampai 9", "画像2", "이미지 4~9", "第2张图片", "кадр 12"). No browser or Node APIs here.
import { frameTag, numberedFrames } from './videoframes.js';

export const imageTag = (n) => `Image ${n}`;

// The numbers of a chat's pictures: Map(attachment → n). A picture keeps the number it was sent with (a.no, set when
// the message is sent), so folding old messages away or editing one never renumbers the rest; pictures from before
// numbers were kept count in order. Pictures still in the message box come next.
export function numberImages(messages = [], pending = []) {
  const map = new Map();
  let next = 1;
  for (const m of messages || []) {
    if (m?.role !== 'user') continue;
    for (const a of m.attachments || []) {
      if (a?.kind !== 'image') continue;
      const n = Number(a.no) > 0 ? Number(a.no) : next;
      map.set(a, n);
      next = Math.max(next, n + 1);
    }
  }
  for (const a of pending || []) if (a?.kind === 'image') map.set(a, next++);
  return map;
}

const IMG = String.raw`(?:images?|imgs?|pictures?|pics?|photos?|screen ?shots?|ss|gambar|foto|fotos|imagen(?:es)?|imágenes|imagens?|bild(?:er|es)?|изображени\p{L}*|картинк\p{L}*|фото\p{L}*|снимк\p{L}*|скриншот\p{L}*|画像|写真|图片|圖片|图像|照片|이미지|사진|그림)`;
const FRAME = String.raw`(?:frames?|fotogramas?|quadros?|photogrammes?|einzelbild(?:er)?|bingkai|кадр\p{L}*|フレーム|コマ|帧|幀|프레임)`;
const NO = String.raw`(?:\s*(?:no\.?|nr\.?|num(?:ber|\.)?|nomor|número|numero|№|n°|номер)\s*)?`;
const N = String.raw`#?\s?(\d{1,4})(?!\d|[.,:]\d|\s*(?:x|×|px|%|kb|mb|gb|s\b|sec|min|fps|k\b))`;
const TO = String.raw`\s*(?:-|–|\u2014|~|〜|～|to|through|thru|until|till|sampai|hingga|s\/d|bis|al|à|au|até|a|до|по|から|到|至|부터)\s*`;
const AND = String.raw`\s*(?:,|、|and|&|dan|y|e|et|und|и|と|和|及|및)\s*`;
const LIST = String.raw`${N}((?:${TO}#?\s?\d{1,4}(?:\s*(?:까지|まで))?)|(?:${AND}#?\s?\d{1,4})*)`;
const WORD_FIRST = (w) => new RegExp(String.raw`(?<![\p{L}\d])(${w})${NO}\s*${LIST}`, 'giu');
// Number first only where a marker makes it a name, not a count ("4 images" is a count): 第2张图片, 2번 이미지,
// 2枚目の画像, 2番目の画像, 12번째 프레임, 第12帧.
const CJK_FIRST = (w) => new RegExp(String.raw`(?:第\s*(\d{1,4})\s*(?:张|張|个|個|幅)?\s*(?:的\s*)?(${w}))|(?:(\d{1,4})\s*(?:번째?|番目の?|枚目の?)\s*(${w}))`, 'giu');
const TAG_FORM = /(?:([^\s"“”'`<>]+\.[A-Za-z0-9]{2,5})\s+)?#(\d{1,4})(?:\s*(?:-|–|\u2014|~|to)\s*#?(\d{1,4}))?\s*(?:frames?|fotogramas?|quadros?|photogrammes?|einzelbild(?:er)?|кадр\p{L}*|フレーム|帧|프레임)/giu;
const FIRST = new RegExp(String.raw`(?<![\p{L}])(?:(?:the\s+)?(first|1st|last|latest|newest|final)\s+${IMG}|${IMG}\s+(pertama|terakhir)|(primer[ao]?|últim[ao]|premi[eè]re?|dernière?|erste[nsr]?|letzte[nsr]?)\s+${IMG}|(перв\p{L}*|последн\p{L}*)\s+${IMG}|(最初|最後|最后|第一)の?\s*${IMG}|(첫\s*번째|마지막)\s*${IMG})`, 'giu');
const LAST_WORDS = /^(last|latest|newest|final|terakhir|últim[ao]|dernière?|letzte[nsr]?|последн\p{L}*|最後|最后|마지막)$/iu;

function expand(first, rest) {
  const a = Number(first);
  const out = [a];
  const r = String(rest || '');
  if (!r.trim()) return out;
  const nums = (r.match(/\d{1,4}/g) || []).map(Number);
  // A range only when the connector is followed by the number ("1 and 3" is not "1 a 3", Spanish for "1 to 3").
  if (new RegExp(String.raw`^${TO}#?\s?\d`, 'iu').test(r) && nums.length === 1) {
    const b = nums[0];
    if (b > a && b - a <= 500) for (let i = a + 1; i <= b; i++) out.push(i);
    else if (b !== a) out.push(b);
    return out;
  }
  return [...out, ...nums];
}

// What a message refers to: [{ kind: 'image' | 'frame', said, nums: [..], last?, file? }]. Code and quotes left out.
export function pictureRefs(text) {
  const t = String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  if (!t.trim() || t.length > 20000) return [];
  const out = [];
  const seen = new Set();
  const push = (r) => { const key = `${r.kind}|${r.file || ''}|${r.last ? 'L' : ''}|${r.nums.join(',')}`; if (!seen.has(key)) { seen.add(key); out.push(r); } };
  const taken = [];
  const free = (m) => !taken.some(([s, e]) => m.index < e && m.index + m[0].length > s);
  for (const m of t.matchAll(TAG_FORM)) {
    taken.push([m.index, m.index + m[0].length]);
    const a = Number(m[2]); const b = m[3] ? Number(m[3]) : a;
    const nums = []; for (let i = a; i <= Math.max(a, b) && nums.length <= 500; i++) nums.push(i);
    push({ kind: 'frame', said: m[0].trim(), nums, file: m[1] || '' });
  }
  for (const [kind, w] of [['frame', FRAME], ['image', IMG]]) {
    for (const m of t.matchAll(WORD_FIRST(w))) {
      if (!free(m)) continue;
      taken.push([m.index, m.index + m[0].length]);
      push({ kind, said: m[0].trim(), nums: expand(m[2], m[3]) });
    }
    for (const m of t.matchAll(CJK_FIRST(w))) {
      if (!free(m)) continue;
      taken.push([m.index, m.index + m[0].length]);
      push({ kind, said: m[0].trim(), nums: [Number(m[1] || m[3])] });
    }
  }
  for (const m of t.matchAll(FIRST)) {
    const word = (m[1] || m[2] || m[3] || m[4] || m[5] || m[6] || '').trim();
    push({ kind: 'image', said: m[0].trim(), nums: [], last: LAST_WORDS.test(word) || /^(最後|最后|마지막)$/.test(word), first: !(LAST_WORDS.test(word) || /^(最後|最后|마지막)$/.test(word)) });
  }
  return out;
}

const fmtTime = (t) => `${(Number(t) || 0).toFixed(1)} s`;

// The hidden note for one message: which pictures and frames its words point at, or '' when they point at none.
//   images: Map(attachment → n) for the whole chat (numberImages); videos: the chat's video attachments, oldest first.
export function pictureRefsNote(text, { images = new Map(), videos = [] } = {}) {
  const refs = pictureRefs(text);
  if (!refs.length) return '';
  const pics = [...images.entries()].map(([a, n]) => ({ n, name: a?.name || 'image' })).sort((a, b) => a.n - b.n);
  const byNo = new Map(pics.map((p) => [p.n, p]));
  const maxNo = pics.length ? pics.at(-1).n : 0;
  const vids = (videos || []).filter((v) => numberedFrames(v).length);
  const lines = [];
  for (const r of refs) {
    if (r.kind === 'image') {
      if (!pics.length) continue;
      const nums = r.first ? [pics[0].n] : r.last ? [maxNo] : r.nums;
      const have = nums.filter((n) => byNo.has(n));
      const missing = nums.filter((n) => !byNo.has(n) && n <= 99);
      if (have.length) {
        const named = have.length > 12
          ? `${imageTag(have[0])} (${byNo.get(have[0]).name}) to ${imageTag(have.at(-1))} (${byNo.get(have.at(-1)).name}), ${have.length} pictures`
          : have.map((n) => `${imageTag(n)} (${byNo.get(n).name})`).join(', ');
        lines.push(`"${r.said}" means ${named}.`);
      }
      if (missing.length) lines.push(`There is no ${missing.map(imageTag).join(', ')} in this chat: its pictures are ${pics.length === 1 ? imageTag(pics[0].n) : `${imageTag(pics[0].n)} to ${imageTag(maxNo)}`}. Say so instead of guessing.`);
    } else {
      if (!vids.length) continue;
      const v = (r.file && vids.find((x) => String(x.name || '').toLowerCase() === r.file.toLowerCase())) || vids.at(-1);
      const frames = numberedFrames(v);
      const byN = new Map(frames.map((f) => [f.n, f]));
      const have = r.nums.filter((n) => byN.has(n));
      const missing = r.nums.filter((n) => !byN.has(n));
      const which = vids.length > 1 && !r.file ? ` of the latest video, ${v.name}` : '';
      if (have.length) {
        const first = byN.get(have[0]); const last = byN.get(have.at(-1));
        const span = have.length === 1 ? `"${frameTag(v.name, have[0])}" (at ${fmtTime(first.t)})` : `"${frameTag(v.name, have[0])}" to "${frameTag(v.name, have.at(-1))}" (${fmtTime(first.t)} to ${fmtTime(last.t)})`;
        const repeats = have.map((n) => byN.get(n)).filter((f) => !f.data && f.same).map((f) => `#${f.n} looks the same as #${f.same}`);
        lines.push(`"${r.said}" means ${span}${which}.${repeats.length ? ` (${repeats.slice(0, 6).join('; ')}${repeats.length > 6 ? '; …' : ''}.)` : ''}`);
      }
      if (missing.length) lines.push(`${v.name} has frames #1 to #${frames.length}; there is no #${missing.slice(0, 4).join(', #')}${missing.length > 4 ? '…' : ''}. Say so instead of guessing.`);
    }
  }
  return lines.length ? `[Comedy Harness: the pictures this message points at. ${lines.join(' ')}]` : '';
}

// The note listing the pictures that come with one message: "Image 3 (cat.png), Image 4 (dog.png)".
export function imagesListNote(atts, numbers) {
  const list = (atts || []).filter((a) => a?.kind === 'image' && numbers?.has(a));
  if (!list.length) return '';
  return `[Pictures with this message: ${list.map((a) => `${imageTag(numbers.get(a))} (${a.name || 'image'})`).join(', ')}.]`;
}

// For the system prompt, when a chat has pictures.
export const IMAGE_TAGS_RULE = 'Pictures the user attaches are numbered in the order they were attached in this chat: Image 1, Image 2, and so on. Each picture is followed by its tag ("[Image 3]"), and the user sees the same number under it. When the user says "image 2", "images 4-9", "the first image" or the like, they mean those tags; a note next to their message may name them. Refer to pictures by these numbers too.';
