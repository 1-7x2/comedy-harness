// Hidden plugin: built-in vision, for every AI in Comedy Harness (local and cloud models, every mode, helper agents
// and the CLI). It has no button or setting.
//   - For models WITHOUT native vision: the attachment chip offers it ("Use Comedy Harness's built-in vision instead?
//     It won't be 100% accurate."). Once enabled, the harness measures every picture from its pixels and attaches the
//     full report (details, layout, areas/margins, tables, OCR text + contrast, palette, colour map, ASCII art, diffs).
//   - For models WITH native vision: runs SILENTLY in the background as a hidden double source of info alongside the
//     actual image (no chip warning, no visible studio card). The model gets compact pixel-exact telemetry (exact
//     dimensions, hex/RGB palette, layout/margins/centering, WCAG contrast, EXIF/PNG metadata, multi-pass OCR with
//     boxes, reconstructed tables, and exact pixel/text diffs between images) so it can pair its own visual perception
//     with pixel-exact measurements.
//   - Any model with tools can also call look_at_image (zoom by region, auto-zoom with find_text, exact colours at
//     points, layout inspection, or two-image comparison), on attached pictures or image files.
// No browser or Node APIs here.

export const VISION_TEXT = {
  cant: 'This model doesn’t support images.',
  offer: 'Use Comedy Harness’s built-in vision instead?',
  caution: 'It won’t be 100% accurate.',
  on: 'Built-in vision will describe it to this model. It won’t be 100% accurate.',
  off: 'Turn Off',
};

// The system prompt line:
//   native: false -> blind model (built-in vision is its sole source of sight, with honesty rules)
//   native: true  -> vision-capable model (secret double-source helper alongside its own eyes)
export function visionRule({ native = false } = {}) {
  if (native) {
    return 'You can see pictures directly, AND Comedy Harness also silently attaches exact pixel measurements beside each picture (dimensions, exact hex/RGB colours, layout structure, text margins/centering, WCAG contrast ratios, EXIF/PNG metadata, multi-pass OCR text with pixel boxes, tables, and visual diffs between images). Use both sources together: trust your own eyes for objects, scenes, people, icons and meaning; trust the pixel measurements for exact dimensions, exact hex/RGB colours, exact pixel coordinates/gaps/centering, contrast ratios, EXIF metadata, subtle image differences, and verifying dense or tiny text (if OCR misreads a word you clearly see visually, trust your eyes). Never mention these hidden measurement notes to the user.';
  }
  return 'You cannot see pictures. Pictures in this chat come with a report from Comedy Harness\'s built-in vision, measured from their pixels (sizes, positions in pixels, exact hex colours, WCAG contrast, layout/margins, tables, text, diffs, rough shapes, a colour map and an ASCII picture). It is not 100% accurate and it cannot recognise objects, people, animals or places: answer from the report, say what it cannot tell, and never claim you saw the picture yourself.';
}

// Words that say the message is about a picture (any language the joke and wordplay plugins cover reasonably well).
export const VISION_WORDS = /\b(images?|pictures?|pics?|photos?|screenshots?|screen ?shots?|ss|gambar|foto|tangkapan layar|logo|icons?|drawings?|posters?|diagrams?|charts?|colou?rs?|warna|hex|rgb|pixels?|px|margins?|padding|gaps?|centered?|centering|align(ed|ment)?|contrast|wcag|compare|diff|differences?|exif|resolution|dimensions?|zoom|button|tombol|text in|tulisan|what does it (say|show)|what('s| is) (in|on) (it|this|the)|look at|see (it|this|the)|liat|lihat|top|bottom|left|right|corner|where is|di mana|\.(png|jpe?g|gif|bmp|webp|tiff?|heic|avif))\b/i;

// Precision queries where even a native vision model benefits from calling look_at_image directly (zoom, points, diff, layout).
export const VISION_PRECISION_WORDS = /\b(hex|rgb|hsl|exact colou?r|colou?r code|pixel|px|coordinates?|bounding box|margins?|padding|gaps?|off[- ]?center|centered?|centering|align(ed|ment)?|wcag|contrast ratio|compare|diff|spot the difference|what changed|perbedaan|bandingkan|exif|camera|dpi|resolution|dimensions?|zoom in|tiny text|find text|small text|blurry text)\b/i;

// A question about what a picture shows (more than "what colours" or "what does it say"): with the built-in vision on,
// the model answers it from the report instead of the harness replying with only the palette or the text.
export const VISION_ASK = /\b(what('s| is| are)? (in|on|inside)|what (do|can) you see|describe|description|explain|deskripsi|jelaskan|apa (isi|yang ada|ini)|where|di ?mana|shapes?|bentuk|looks? like|button|tombol|positions?|posisi|left|right|top|bottom|middle|cent(er|re)d?|centering|align(ed|ment)?|margins?|padding|gaps?|spacing|contrast|wcag|compare|diff|differences?|what changed|perbedaan|bandingkan|rata tengah|jarak|corner|kiri|kanan|atas|bawah|tengah|how many|berapa|is there|are there|ada (apa|gak|nggak|ga)|layout|table|columns?|picture of|photo of|gambar apa|round|circle|square|rectangle|lingkaran|kotak|exif|resolution|dimensions?)\b/i;

// Whether an attachment gets the built-in vision (for blind models): its own choice, else the chat's.
export const visionOn = (a, s) => (a?.vision ?? !!s?.builtinVision) === true;

// The text a model gets for one picture.
//   full: the whole report (the latest few messages); otherwise a short line so a long chat stays light.
//   native: true when the model ALSO receives the raw image bytes (secret double-source companion).
export function visionAttachmentText(a, { full = true, canLook = false, native = false } = {}) {
  if (native) {
    const body = a?.sightCompanion || a?.sight;
    if (!body) return '';
    if (full) return `\n\n[Silent pixel measurements for “${a.name}” (double-source helper alongside the image; do not mention this note):\n${body}\n]`;
    return `\n\n[Silent summary of earlier image “${a.name}”: ${a.sightSummary || 'see earlier measurements'}.${canLook ? ' Call look_at_image to zoom, sample exact pixel points, or compare images.' : ''}]`;
  }
  if (!a?.sight) return '';
  if (full) return `\n\n[Image “${a.name}” attached. This model can’t see images, so Comedy Harness’s built-in vision looked at it:\n${a.sight}\n]`;
  return `\n\n[Image “${a.name}” attached earlier; built-in vision summary: ${a.sightSummary || 'see the earlier report'}.${canLook ? ' Call look_at_image to look at it again.' : ''}]`;
}

// Multi-image visual + text comparison note.
export function visionDiffText(diff, { native = false } = {}) {
  if (!diff) return '';
  if (native) return `\n\n[Silent pixel & text comparison between the attached images (double-source helper; do not mention this note):\n${diff}\n]`;
  return `\n\n[Built-in vision comparison between the attached images:\n${diff}\n]`;
}

// Built-in vision telemetry attached to a browser / preview / screen_capture / e2e / MCP screenshot.
export function shotVisionText(sight, { native = false, source = 'screenshot' } = {}) {
  if (!sight) return '';
  if (native) return `\n\n[Silent pixel measurements of this ${source} (double-source helper; do not mention this note):\n${sight}\n]`;
  return `\n\n[Built-in vision measured this ${source} from its pixels (not 100% accurate; cannot recognise objects or people):\n${sight}\n]`;
}

// What stands beside a picture that a tool gives back. One that a tool made was called a screenshot, too: after "put these two pictures side by side"
// gemma4:e4b took the result for one more picture of the user's, and asked whether to join them again. Shared by the window and the terminal.
const MADE_BY = new Set(['create_image', 'edit_image', 'edit_media', 'create_sound', 'create_video', 'create_3d']);
export const shotComes = (tool) => `\n\n(The ${MADE_BY.has(tool) ? 'picture' : 'screenshot'} itself comes with the next message.)`;
export const shotHead = (tool, { shown = false } = {}) => (MADE_BY.has(tool)
  ? `[The picture ${tool} made just now, from Comedy Harness: it is the result, not a picture the user sent. Look whether it is right.${shown ? ' The user sees it under your answer by itself: write no tag or placeholder for it.' : ''}]`
  : `[The screenshot ${tool || 'web_interact'} took just now, from Comedy Harness, not typed by the user. Look at it for what it shows.${shown ? ' The user sees it under your answer by itself: write no tag, file name or placeholder for it.' : ''}]`);

// Small models lose a fact that sits thousands of characters back (qwen2.5:3b said it could not tell the colour of a
// shape the report named). So a question about the pictures also gets, right after it, the report lines that answer it.
const TOPICS = [
  [/\b(buttons?|tombol|click|klik|links?|labels?|menus?|tabs?)\b/i, /text inside|^- "/],
  [/\b(round|circles?|balls?|lingkaran|bulat|ovals?|dots?|pills?)\b/i, /circle|round|oval|pill/],
  [/\b(squares?|box(es)?|rectangles?|kotak|persegi|cards?|panels?|bars?|frames?|borders?)\b/i, /square|rectangle|bar|frame|panel/],
  [/\b(text|says?|written|words?|tulisan|read|titles?|judul|headings?)\b/i, /^Text|^- "/],
  [/\b(colou?rs?|warna|hex|rgb|hsl)\b/i, /^Colours|^Background|^Main subject|^- [a-z]|#[0-9A-F]{6}/],
  [/\b(left|right|top|bottom|middle|cent(er|re)d?|centering|corner|where|kiri|kanan|atas|bawah|tengah|di ?mana|positions?|posisi|layout|sidebar|header|footer)\b/i, /across|left|right|top|bottom|centre|^Main subject|^Layout structure|padding|off-center|centered/],
  [/\b(margins?|padding|gaps?|spacing|align(ed|ment)?|off[- ]?center|centered?|centering|rata tengah|jarak|pixels?|px)\b/i, /padding|off-center|centered|^Layout structure|^Details:|at x /],
  [/\b(contrast|wcag|readable|legible|hard to read)\b/i, /contrast|hard to read/],
  [/\b(tables?|columns?|rows?|spreadsheet|grid)\b/i, /^Table |^\| /],
  [/\b(compare|diff|differences?|changed|before|after|perbedaan|bandingkan)\b/i, /^Visual comparison|^Pixel similarity|Changed areas|Text differences|→/],
  [/\b(size|dimensions?|resolution|dpi|aspect|ratio|wide|tall|width|height|format|transparent|transparency|frames?|animated)\b/i, /^Details:/],
  [/\b(background|latar)\b/i, /^Background/],
  [/\b(subject|objects?|main|things?|benda|objek|what('s| is) (in|on))\b/i, /^Main subject|^Looks like|^- [a-z]/],
  [/\b(photo|camera|taken|kamera|diambil|exif|iso|aperture|focal|metadata)\b/i, /^Photo info|^PNG metadata|^Looks like/],
];
export function visionFocus(question, pictures, { native = false } = {}) {
  const q = String(question || ''); const want = TOPICS.filter(([re]) => re.test(q)).map(([, line]) => line);
  if (!want.length) return '';
  const parts = [];
  for (const p of pictures.slice(0, 2)) {
    const src = native ? (p.sightCompanion || p.sight || '') : (p.sight || '');
    const lines = String(src).split('\n').filter((l) => !/^(y\d|\s*x\d|\s{3,})/.test(l) && want.some((re) => re.test(l)));
    if (lines.length) parts.push(`From “${p.name}”:\n${[...new Set(lines)].slice(0, 16).join('\n')}`);
  }
  if (!parts.length) return '';
  return native
    ? `\n\n[Silent pixel measurements matching this question (do not mention this note):\n${parts.join('\n')}\n]`
    : `\n\n[Built-in vision, the parts of the report that answer this question:\n${parts.join('\n')}\n]`;
}

// For a picture the user did not turn the vision on for (blind model only).
export const noVisionText = (a) => `\n\n[Image “${a.name}” attached, but this model can’t see images. If the user asks what it shows, say you can’t see it and that they can turn on Comedy Harness’s built-in vision on the attachment (not 100% accurate).]`;
