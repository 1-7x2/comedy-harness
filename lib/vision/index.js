// Built-in vision for models that cannot see pictures (and the palette and text tools it is made of).
// Everything here is ported from EveryInk's own tools (see image.js, colors.js, ocr.js, see.js) and runs offline
// with Node's built-ins plus Windows' image decoder and text recognition.
//   seeImages      the whole look: details, background, main subject, areas, text with positions, colours,
//                  a colour map and an ASCII picture with pixel rulers; zoom into a region, read points
//   detectPalette  EveryInk's "Colour palette from picture" (refined), with its CSS / JSON / GIMP outputs
//   readImageText  EveryInk's "Image to text" cascade, with where each line is
import path from 'node:path';
import { openImages } from './image.js';
import { paletteOf, moodTags, hexOf, colorName } from './colors.js';
import { readText } from './ocr.js';
import { seeImages, VISION_PREAMBLE, COMPANION_PREAMBLE } from './see.js';

export { seeImages, VISION_PREAMBLE, COMPANION_PREAMBLE };
const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|tiff?|webp|heic|heif|avif|ico)$/i;

// ------------------------------------------------------------------ palette
// images: [{ name, path } | { name, data }] -> { studio, text }
export async function detectPalette(images, { count = 8, method = 'auto' } = {}) {
  const opened = await openImages(images.slice(0, 20), { maxDim: 1600 });
  const per = [];
  for (const [i, o] of opened.entries()) {
    const name = images[i].name || `image ${i + 1}`;
    if (!o.ok) { per.push({ name, error: o.error || 'could not be opened as an image' }); continue; }
    per.push({ name, width: o.origW, height: o.origH, colors: paletteOf(o.img, { count, method }), mood: moodTags(o.img) });
  }
  const okOnes = per.filter((p) => p.colors?.length);
  if (!okOnes.length) throw new Error(per[0]?.error ? `The image could not be opened: ${per[0].error}` : 'None of the images could be opened.');
  // Several images: one combined palette, each image's colours weighted by share, near-identical ones merged.
  const merged = [];
  for (const c of okOnes.flatMap((p) => p.colors.map((x) => ({ rgb: x.rgb, w: x.share / okOnes.length }))).sort((a, b) => b.w - a.w)) {
    const near = merged.find((m) => Math.hypot(m.rgb[0] - c.rgb[0], m.rgb[1] - c.rgb[1], m.rgb[2] - c.rgb[2]) < (okOnes.length > 1 ? 38 : 1));
    if (near) near.w += c.w; else merged.push({ ...c });
  }
  const n = Math.max(2, Math.min(32, Math.round(Number(count) || 8)));
  const colors = merged.sort((a, b) => b.w - a.w).slice(0, n).map((c) => ({ hex: hexOf(...c.rgb), rgb: c.rgb, share: c.w, name: colorName(c.rgb) }));
  const tags = okOnes.length === 1 ? okOnes[0].mood.tags : [...new Set(okOnes.flatMap((p) => p.mood.tags))].slice(0, 6);
  const hexes = colors.map((c) => c.hex);
  // EveryInk's ways to list a palette
  const formats = {
    css: `:root {\n${hexes.map((h, i) => `  --color-${i + 1}: ${h};`).join('\n')}\n}`,
    json: JSON.stringify(hexes, null, 2),
    gpl: `GIMP Palette\nName: ${okOnes.length === 1 ? String(okOnes[0].name).replace(/\.[a-z0-9]+$/i, '') : 'Comedy Harness palette'}\nColumns: ${Math.min(8, hexes.length)}\n#\n${colors.map((c) => `${String(c.rgb[0]).padStart(3)} ${String(c.rgb[1]).padStart(3)} ${String(c.rgb[2]).padStart(3)}\t${c.hex}`).join('\n')}`,
  };
  const studio = { kind: 'palette', colors, tags, count: okOnes.length, method, formats, images: per.map((p) => ({ name: p.name, error: p.error, colors: (p.colors || []).slice(0, 6).map((c) => c.hex) })) };
  const text = `Color palette of ${okOnes.length} image${okOnes.length === 1 ? '' : 's'} (measured from the pixels with EveryInk's palette, ${method === 'exact' ? 'most used exact colours' : 'main colours'}):\n${colors.map((c) => `${c.hex} ${c.name}, rgb(${c.rgb.join(', ')}), about ${Math.max(1, Math.round(c.share * 100))}%`).join('\n')}\nMood: ${tags.join(', ')}.${per.length > 1 ? `\nPer image:\n${studio.images.map((p) => `${p.name}: ${p.error || p.colors.join(' ')}`).join('\n')}` : ''}`;
  return { studio, text };
}

// ------------------------------------------------------------------ text
// images: [{ name, path } | { name, data }] -> [{ name, ok, text, error, language, lines, method }]
export async function readImageText(images) {
  if (process.platform !== 'win32') throw new Error('Reading text from images uses Windows\' built-in text recognition, so it only works on Windows.');
  const list = images.slice(0, 20);
  if (!list.length) throw new Error('No image to read.');
  const opened = await openImages(list, { maxDim: 2400 });
  const good = opened.map((o, i) => ({ o, i })).filter((x) => x.o.ok);
  const read = good.length ? await readText(good.map(({ o, i }) => ({ name: list[i].name || `image ${i + 1}`, img: o.img, scaleToOrig: o.origW / o.img.w }))) : [];
  return opened.map((o, i) => {
    const name = list[i].name || `image ${i + 1}`;
    if (!o.ok) return { name, ok: false, text: '', error: o.error || 'could not be opened', lines: [] };
    const r = read[good.findIndex((g) => g.i === i)] || {};
    return { name, ok: r.ok !== false, text: String(r.text || '').trim(), error: r.error || '', language: r.language || '', lines: r.lines || [], method: r.method || '' };
  });
}
export const ocrText = (results) => results.map((r) => `[${r.name}]\n${r.ok ? (r.text || '(no text found in this image)') : `(could not be read: ${r.error})`}`).join('\n\n');

// ------------------------------------------------------------------ the tools, as the server runs them (app with a file path, and the CLI)
export function visionTools({ resolveIn }) {
  const files = (ws, p, paths) => [p, ...(Array.isArray(paths) ? paths : [])].filter(Boolean).map((x) => {
    const full = resolveIn(ws, String(x));
    if (!IMAGE_EXT.test(full)) throw new Error(`${path.basename(full)} is not an image file.`);
    return { name: path.basename(full), path: full };
  });
  const given = (args, ws) => (Array.isArray(args.images) && args.images.length ? args.images : files(ws, args.image ?? args.path, [args.compare, ...(Array.isArray(args.paths) ? args.paths : [])]));
  return {
    async look_at_image(args, ws) {
      const list = given(args, ws);
      if (!list.length) throw new Error('Say which image to look at: give its path, or attach it to the chat.');
      const compare = !!(args.compare || args.show === 'diff' || list.length >= 2);
      const r = await seeImages(list, { region: args.region, points: args.points, show: args.show || 'summary', compare, findText: args.find_text || args.findText || '' });
      return { text: r.text, meta: { studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } } };
    },
    async read_image_text(args, ws) {
      const list = given(args, ws);
      if (!list.length) throw new Error('Say which image to read: give its path, or attach it to the chat.');
      const results = await readImageText(list);
      return { text: ocrText(results), meta: { studio: { kind: 'ocr', images: results.map((r) => ({ name: r.name, text: r.text, ok: r.ok, error: r.error })) } } };
    },
    async detect_palette(args, ws) {
      const list = given(args, ws);
      if (!list.length) throw new Error('Say which image to scan: give its path, or attach it to the chat.');
      const r = await detectPalette(list, { count: args.count, method: args.method });
      return { text: r.text, meta: { studio: r.studio } };
    },
  };
}
