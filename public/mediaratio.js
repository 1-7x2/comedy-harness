// Picture and video shapes (aspect ratios): shared by the page (app.js: the picker under +, /ratio), the server's
// media tools (lib/media/index.js: the ratio argument) and the checks. No browser or Node APIs here.
//
// With Default (nothing picked) the model picks the shape that fits what is asked (an icon 1:1, a long car 16:9, a
// phone wallpaper 9:16) and passes ratio; with a shape picked, every picture and video in the chat is made in it,
// unless the user's own message asks for another size or shape.

// id, its numbers, and the size made for a picture and for a video. Pictures are about 1 to 1.7 million pixels (the
// old 1024×1024 default, and 1600×900 the guides used for wide ones); videos stay near 720p (render time grows with
// every pixel of every frame). Every size is a whole even number, as H.264 wants, and keeps the ratio exactly.
export const RATIOS = [
  { id: '1:1', w: 1, h: 1, image: [1024, 1024], video: [960, 960], name: 'Square', use: 'icons, logos, avatars, posts' },
  { id: '16:9', w: 16, h: 9, image: [1600, 900], video: [1280, 720], name: 'Landscape', use: 'videos, banners, slides, wallpapers' },
  { id: '9:16', w: 9, h: 16, image: [900, 1600], video: [720, 1280], name: 'Portrait', use: 'phone screens, Reels, Shorts, TikTok, stories' },
  { id: '4:3', w: 4, h: 3, image: [1280, 960], video: [1120, 840], name: 'Classic', use: 'photos, tablets, old TV' },
  { id: '3:4', w: 3, h: 4, image: [960, 1280], video: [840, 1120], name: 'Classic Portrait', use: 'portraits, tablets held upright' },
  { id: '3:2', w: 3, h: 2, image: [1536, 1024], video: [1200, 800], name: 'Photo', use: 'camera photos, wide scenes' },
  { id: '2:3', w: 2, h: 3, image: [1024, 1536], video: [800, 1200], name: 'Poster', use: 'posters, book covers, Pinterest' },
  { id: '4:5', w: 4, h: 5, image: [1024, 1280], video: [864, 1080], name: 'Social Portrait', use: 'Instagram and feed posts' },
  { id: '21:9', w: 21, h: 9, image: [1848, 792], video: [1680, 720], name: 'Cinematic', use: 'film titles, ultrawide scenes' },
];
const BY_ID = new Map(RATIOS.map((r) => [r.id, r]));
export const ratioInfo = (id) => BY_ID.get(String(id || '')) || null;

// "16:9", "16/9", "16x9", "16 by 9", or a word: landscape, portrait, square, vertical, widescreen, cinematic…
const WORDS = { square: '1:1', landscape: '16:9', horizontal: '16:9', widescreen: '16:9', wide: '16:9', youtube: '16:9', portrait: '9:16', vertical: '9:16', phone: '9:16', story: '9:16', stories: '9:16', reels: '9:16', shorts: '9:16', tiktok: '9:16', poster: '2:3', cinematic: '21:9', ultrawide: '21:9', photo: '3:2', classic: '4:3' };
export function parseRatio(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s || s === 'default' || s === 'auto') return null;
  if (Object.hasOwn(WORDS, s)) return WORDS[s];
  const m = /^(\d+(?:\.\d+)?)\s*(?::|\/|x|×|by)\s*(\d+(?:\.\d+)?)$/.exec(s);
  if (!m) return null;
  return nearestRatio(Number(m[1]), Number(m[2])) || (Number(m[1]) > 0 && Number(m[2]) > 0 ? `${Number(m[1])}:${Number(m[2])}` : null);
}
// The named ratio a size is (within 2%), or null.
export function nearestRatio(w, h) {
  if (!(w > 0 && h > 0)) return null;
  const a = w / h;
  let best = null;
  for (const r of RATIOS) { const d = Math.abs(a - r.w / r.h) / (r.w / r.h); if (d <= 0.02 && (!best || d < best.d)) best = { id: r.id, d }; }
  return best?.id || null;
}
const valueOf = (id) => { const r = ratioInfo(id); if (r) return r.w / r.h; const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(String(id || '')); return m ? Number(m[1]) / Number(m[2]) : 0; };
const even = (n) => Math.max(16, Math.round(n / 2) * 2);
// The size for a ratio: kind 'image' or 'video'. A ratio not in the list gets the same number of pixels as 16:9.
export function sizeFor(id, kind = 'image') {
  const r = ratioInfo(id);
  if (r) return [...r[kind === 'video' ? 'video' : 'image']];
  const a = valueOf(id);
  if (!a) return null;
  const px = kind === 'video' ? 1280 * 720 : 1600 * 900;
  const h = Math.sqrt(px / a);
  return [even(h * a), even(h)];
}
// Does this size have this ratio (within 2%)?
export const sameShape = (w, h, id) => { const a = valueOf(id); return !!a && w > 0 && h > 0 && Math.abs(w / h - a) / a <= 0.02; };

// The size a media call is made at: { width, height, ratio } (ratio null when nothing set the shape).
// args.width/height as given win when they already have the ratio; one of them alone keeps its value and the other
// follows the ratio; none: the ratio's size.
export function shapeArgs(args = {}, kind = 'image', ratio = parseRatio(args.ratio)) {
  const w = Math.round(Number(args.width) || 0); const h = Math.round(Number(args.height) || 0);
  if (!ratio) return { width: w || undefined, height: h || undefined, ratio: w && h ? nearestRatio(w, h) : null };
  const a = valueOf(ratio);
  if (!a) return { width: w || undefined, height: h || undefined, ratio: w && h ? nearestRatio(w, h) : null };
  if (w && h && sameShape(w, h, ratio)) return { width: w, height: h, ratio };
  if (w && !h) return { width: even(w), height: even(w / a), ratio };
  if (h && !w) return { width: even(h * a), height: even(h), ratio };
  const sz = sizeFor(ratio, kind);
  if (!sz) return { width: w || undefined, height: h || undefined, ratio: null };
  return { width: sz[0], height: sz[1], ratio };
}

// The user's own message names a size or shape ("1920x1080", "a 16:9 banner", "make it portrait"): then it wins
// over the shape picked for the chat.
const SIZE_RE = /\b\d{2,5}\s*(?:x|×|by)\s*\d{2,5}\b/i;
const RATIO_RE = new RegExp(`(?:^|[^\\d:])(?:${RATIOS.map((r) => r.id.replace(':', '\\s*[:/]\\s*')).join('|')})(?![\\d:])`);
// Only words about the frame itself: "a tall tower" or "draw a square" is about the subject, and the picked shape stays.
const SHAPE_WORDS = /\b(?:portrait|landscape|square|vertical|horizontal)\s+(?:format|orientation|mode|video|image|picture|photo|wallpaper|banner|poster|version|shape|frame|crop|ratio)\b|\bin\s+(?:portrait|landscape)\b|\b(?:aspect ratio|widescreen|ultrawide)\b|\b(?:format|mode)\s+(?:potret|lanskap|persegi|vertikal|horizontal)\b|\bhochformat\b|\bquerformat\b|\bformat (?:portrait|paysage|carré)\b|\bformato (?:vertical|horizontal|retrato|paisaje|paisagem|cuadrado|quadrado)\b|(?:вертикальн|горизонтальн|альбомн)\S*\s+(?:формат|видео|ориентац)|(?:竖屏|横屏|竖版|横版|縦長|横長|縦向き|横向き|세로 화면|가로 화면|세로형|가로형)/i;
export const userSetsShape = (text) => { const t = String(text || ''); return SIZE_RE.test(t) || RATIO_RE.test(t) || SHAPE_WORDS.test(t); };

// What decides the shape of one media call in a chat. Returns { args, error }: args with ratio filled in (and a size
// that has the ratio), or an error to send back to the model when an svg was drawn for another shape (made anyway,
// the drawing would be shrunk with empty bands at its sides).
const MEDIA = new Set(['create_image', 'create_video', 'create_3d']);
const MODEL_FILES = /\.(glb|gltf|stl|obj)$/i;
export function chatShape(tool, args = {}, { ratio = '', userText = '' } = {}) {
  if (!MEDIA.has(tool) || !ratio || userSetsShape(userText)) return { args };
  if (tool === 'create_image' && (args.icon === true || /\.ico$/i.test(String(args.path || '')))) return { args }; // icons are square
  if (tool === 'create_image' && args.source) return { args }; // a picture changed or converted keeps its own shape
  const fmt = String(args.format || '').toLowerCase();
  if (tool === 'create_3d' && (['glb', 'gltf', 'stl', 'obj'].includes(fmt) || MODEL_FILES.test(String(args.path || '')))) return { args }; // a model file has no frame
  const kind = tool === 'create_video' || (tool === 'create_3d' && (['mp4', 'webm', 'gif'].includes(fmt) || Number(args.duration) > 0)) ? 'video' : 'image';
  const asked = parseRatio(args.ratio);
  const w = Number(args.width) || 0; const h = Number(args.height) || 0;
  const out = { ...args, ratio };
  if (!(w && h && sameShape(w, h, ratio))) { delete out.width; delete out.height; }
  if (tool === 'create_image' && typeof args.svg === 'string') {
    const vb = /<svg\b[^>]*\bviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(args.svg);
    if (vb && !sameShape(Number(vb[1]), Number(vb[2]), ratio)) {
      const sz = sizeFor(ratio, 'image');
      if (!sz) return { args: out, changed: false, kind };
      const [sw, sh] = sz;
      return { args, error: `The user picked ${ratio} (${ratioInfo(ratio)?.name.toLowerCase() || 'that shape'}) for pictures in this chat, but this svg is drawn for ${Math.round(vb[1])}×${Math.round(vb[2])}. Draw it again for that shape: viewBox="0 0 ${sw} ${sh}", with the layout planned for it (not stretched or squeezed), and call create_image with ratio "${ratio}".` };
    }
  }
  return { args: out, changed: asked !== ratio || !(w && h && sameShape(w, h, ratio)), kind };
}

// For the model's prompt: the shape picked for the chat, or how to pick one (Default).
export function ratioPromptLine(ratio) {
  const r = ratioInfo(ratio);
  if (!r) return 'Picture and Video Shape: unless the user asks for a size or shape, pick the ratio that fits the subject and pass it as ratio (create_image, create_video, create_3d): icons, logos, avatars 1:1; something long or wide (a car, a train, a skyline, a landscape, a banner, a YouTube video, slides) 16:9, or 21:9 for a cinematic title; something tall (a person standing, a tower, a bottle, a phone wallpaper, Reels, Shorts, TikTok, a story) 9:16; a poster or book cover 2:3; a feed post 4:5 or 1:1; a photo 3:2 or 4:3. Then lay the picture out for that shape.';
  const [iw, ih] = r.image; const [vw, vh] = r.video;
  const tall = r.h > r.w; const sq = r.h === r.w;
  return `Picture and Video Shape: the user picked ${r.id} (${r.name.toLowerCase()}) for this chat. Make every picture and video in that shape unless their message asks for another size or shape: pass ratio "${r.id}" (create_image makes ${iw}×${ih}, videos ${vw}×${vh}; an svg's viewBox is "0 0 ${iw} ${ih}"). Lay it out for the shape: ${sq ? 'the subject centred with even margins' : tall ? 'stack things top to bottom, the subject in the upper middle, text big and short; on phone formats keep text and faces out of the top 10% and the bottom 20%, where apps put their buttons' : 'the subject on a third, room to the side it faces or moves toward, text kept inside the middle 80%'}. App icons (.ico) stay square, and 3D model files have no frame.`;
}
