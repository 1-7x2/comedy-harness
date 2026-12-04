// Hidden plugin: built-in vision, for every AI in Comedy Harness that cannot see pictures (local and cloud models,
// every mode, helper agents and the CLI). It has no button or setting. When a picture is attached to a chat whose
// model can't see, the attachment offers it ("Use Comedy Harness's built-in vision? It won't be 100% accurate.");
// once the user says yes, the harness looks at every picture of that chat for the model and the report rides along
// with the picture. Any model with tools can also look by itself with look_at_image (zoom into a region, read the
// exact colour at points), on attached pictures or image files.
// The looking itself is server side (lib/vision/), ported from EveryInk's tools: its OCR cascade, palette, picture
// details, histogram, background scan, subject detector, Picture to ASCII art, Image to pixel art, edges, EXIF
// and colour picker. It measures; it cannot recognise what an object, person or animal is, and the report says so.
// No browser or Node APIs here.

export const VISION_TEXT = {
  cant: 'This model does not support images',
  offer: 'Use Comedy Harness’s built-in vision instead?',
  caution: 'It won’t be 100% accurate.',
  on: 'Built-in vision will describe it to this model. It won’t be 100% accurate.',
  off: 'Turn off',
};

// The system prompt line, only in a chat where a picture has a vision report and the model cannot see.
export const visionRule = () => 'You cannot see pictures. Pictures in this chat come with a report from Comedy Harness\'s built-in vision, measured from their pixels (sizes, positions in pixels, colours, text, rough shapes, a colour map and an ASCII picture). It is not 100% accurate and it cannot recognise objects, people, animals or places: answer from the report, say what it cannot tell, and never claim you saw the picture yourself.';

// Words that say the message is about a picture (any language the joke and wordplay plugins cover reasonably well).
export const VISION_WORDS = /\b(images?|pictures?|pics?|photos?|screenshots?|screen ?shots?|ss|gambar|foto|tangkapan layar|logo|icons?|drawings?|posters?|diagrams?|charts?|colou?rs?|warna|button|tombol|text in|tulisan|what does it (say|show)|what('s| is) (in|on) (it|this|the)|look at|see (it|this|the)|liat|lihat|top|bottom|left|right|corner|where is|di mana|\.(png|jpe?g|gif|bmp|webp|tiff?|heic|avif))\b/i;

// A question about what a picture shows (more than "what colours" or "what does it say"): with the built-in vision on,
// the model answers it from the report instead of the harness replying with only the palette or the text.
export const VISION_ASK = /\b(what('s| is| are)? (in|on|inside)|what (do|can) you see|describe|description|explain|deskripsi|jelaskan|apa (isi|yang ada|ini)|where|di ?mana|shapes?|bentuk|looks? like|button|tombol|positions?|posisi|left|right|top|bottom|middle|cent(er|re)|corner|kiri|kanan|atas|bawah|tengah|how many|berapa|is there|are there|ada (apa|gak|nggak|ga)|layout|picture of|photo of|gambar apa|round|circle|square|rectangle|lingkaran|kotak)\b/i;

// Whether an attachment gets the built-in vision: its own choice, else the chat's.
export const visionOn = (a, s) => (a?.vision ?? !!s?.builtinVision) === true;

// The text a model gets for one picture. full: the whole report (the latest few messages); otherwise a short line,
// so a long chat stays light (the model can look again with look_at_image).
export function visionAttachmentText(a, { full = true, canLook = false } = {}) {
  if (!a?.sight) return '';
  if (full) return `\n\n[Image “${a.name}” attached. This model can’t see images, so Comedy Harness’s built-in vision looked at it:\n${a.sight}\n]`;
  return `\n\n[Image “${a.name}” attached earlier; built-in vision summary: ${a.sightSummary || 'see the earlier report'}.${canLook ? ' Call look_at_image to look at it again.' : ''}]`;
}
// Small models lose a fact that sits thousands of characters back (qwen2.5:3b said it could not tell the colour of a
// shape the report named). So a question about the pictures also gets, right after it, the report lines that answer it.
const TOPICS = [
  [/\b(buttons?|tombol|click|klik|links?|labels?|menus?|tabs?)\b/i, /text inside|^- "/],
  [/\b(round|circles?|balls?|lingkaran|bulat|ovals?|dots?)\b/i, /circle|round|oval/],
  [/\b(squares?|box(es)?|rectangles?|kotak|persegi|cards?|panels?|bars?)\b/i, /square|rectangle|bar/],
  [/\b(text|says?|written|words?|tulisan|read|titles?|judul|headings?)\b/i, /^Text|^- "/],
  [/\b(colou?rs?|warna|hex)\b/i, /^Colours|^Background|^Main subject|^- [a-z]/],
  [/\b(left|right|top|bottom|middle|cent(er|re)|corner|where|kiri|kanan|atas|bawah|tengah|di ?mana|positions?|posisi)\b/i, /across|left|right|top|bottom|centre|^Main subject/],
  [/\b(background|latar)\b/i, /^Background/],
  [/\b(subject|objects?|main|things?|benda|objek|what('s| is) (in|on))\b/i, /^Main subject|^Looks like|^- [a-z]/],
  [/\b(photo|camera|taken|kamera|diambil)\b/i, /^Photo info|^Looks like/],
];
export function visionFocus(question, pictures) {
  const q = String(question || ''); const want = TOPICS.filter(([re]) => re.test(q)).map(([, line]) => line);
  if (!want.length) return '';
  const parts = [];
  for (const p of pictures.slice(0, 2)) {
    const lines = String(p.sight || '').split('\n').filter((l) => !/^(y\d|\s*x\d|\s{3,})/.test(l) && want.some((re) => re.test(l)));
    if (lines.length) parts.push(`From “${p.name}”:\n${[...new Set(lines)].slice(0, 14).join('\n')}`);
  }
  return parts.length ? `\n\n[Built-in vision, the parts of the report that answer this question:\n${parts.join('\n')}\n]` : '';
}

// For a picture the user did not turn the vision on for.
export const noVisionText = (a) => `\n\n[Image “${a.name}” attached, but this model can’t see images. If the user asks what it shows, say you can’t see it and that they can turn on Comedy Harness’s built-in vision on the attachment (not 100% accurate).]`;
