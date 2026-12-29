// Built-in vision for models that cannot see pictures (and the palette and text tools it is made of).
// Everything here is ported from EveryInk's own tools (see image.js, colors.js, ocr.js, see.js) and runs offline
// with Node's built-ins plus the system's own image decoder and text recognition (unix.js: macOS and Linux).
//   seeImages      the whole look: details, background, main subject, areas, text with positions, colours,
//                  a colour map and an ASCII picture with pixel rulers; zoom into a region, read points
//   detectPalette  EveryInk's "Colour palette from picture" (refined), with its CSS / JSON / GIMP outputs
//   readImageText  EveryInk's "Image to text" cascade, with where each line is
//   pickColors     the colour picker (hidden plugin): exact HEX/RGB at points, cleaned of compression noise, a
//                  text's colours, or a picture's colour roles for making something in the same colours (pick.js)
import path from 'node:path';
import { openImages } from './image.js';
import { paletteOf, moodTags, hexOf, colorName } from './colors.js';
import { readText } from './ocr.js';
import { canReadText, NO_READER } from './unix.js';
import { seeImages, VISION_PREAMBLE, COMPANION_PREAMBLE, diffImages, diffReportText } from './see.js';
import { pickColors } from './pick.js';

export { seeImages, VISION_PREAMBLE, COMPANION_PREAMBLE, pickColors, canReadText };
const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|tiff?|webp|heic|heif|avif|ico)$/i;

// ------------------------------------------------------------------ palette
// images: [{ name, path } | { name, data }] -> { studio, text }
export async function detectPalette(images, { count = 8, method = 'auto' } = {}) {
  const opened = await openImages(images.slice(0, 20), { maxDim: 1600 });
  const per = [];
  for (const [i, o] of opened.entries()) {
    const name = images[i].name || `image ${i + 1}`;
    if (!o.ok) { per.push({ name, error: o.error || 'it couldn’t be opened' }); continue; }
    per.push({ name, width: o.origW, height: o.origH, colors: paletteOf(o.img, { count, method }), mood: moodTags(o.img) });
  }
  const okOnes = per.filter((p) => p.colors?.length);
  if (!okOnes.length) throw new Error(per[0]?.error ? `The image couldn’t be opened: ${per[0].error}` : 'None of the images could be opened.');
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
    gpl: `GIMP Palette\nName: ${okOnes.length === 1 ? String(okOnes[0].name).replace(/[\r\n]+/g, ' ').replace(/\.[a-z0-9]+$/i, '').trim() : 'Comedy Harness palette'}\nColumns: ${Math.min(8, hexes.length)}\n#\n${colors.map((c) => `${String(c.rgb[0]).padStart(3)} ${String(c.rgb[1]).padStart(3)} ${String(c.rgb[2]).padStart(3)}\t${c.hex}`).join('\n')}`,
  };
  const studio = { kind: 'palette', colors, tags, count: okOnes.length, method, formats, images: per.map((p) => ({ name: p.name, error: p.error, colors: (p.colors || []).slice(0, 6).map((c) => c.hex) })) };
  const text = `Color palette of ${okOnes.length} image${okOnes.length === 1 ? '' : 's'} (measured from the pixels with EveryInk's palette, ${method === 'exact' ? 'most used exact colours' : 'main colours'}):\n${colors.map((c) => `${c.hex} ${c.name}, rgb(${c.rgb.join(', ')}), about ${Math.max(1, Math.round(c.share * 100))}%`).join('\n')}\nMood: ${tags.join(', ')}.${per.length > 1 ? `\nPer image:\n${studio.images.map((p) => `${p.name}: ${p.error || p.colors.join(' ')}`).join('\n')}` : ''}`;
  return { studio, text };
}

// ------------------------------------------------------------------ text
// images: [{ name, path } | { name, data }] -> [{ name, ok, text, error, language, lines, method }]
export async function readImageText(images) {
  if (!(await canReadText())) throw new Error(NO_READER);
  const list = images.slice(0, 20);
  if (!list.length) throw new Error('There is no image to read.');
  const opened = await openImages(list, { maxDim: 2400 });
  const good = opened.map((o, i) => ({ o, i })).filter((x) => x.o.ok);
  const read = good.length ? await readText(good.map(({ o, i }) => ({ name: list[i].name || `image ${i + 1}`, img: o.img, scaleToOrig: o.origW / o.img.w }))) : [];
  return opened.map((o, i) => {
    const name = list[i].name || `image ${i + 1}`;
    if (!o.ok) return { name, ok: false, text: '', error: o.error || 'it couldn’t be opened', lines: [] };
    const r = read[good.findIndex((g) => g.i === i)] || {};
    return { name, ok: r.ok !== false, text: String(r.text || '').trim(), error: r.error || '', language: r.language || '', lines: r.lines || [], method: r.method || '' };
  });
}
export const ocrText = (results) => results.map((r) => `[${r.name}]\n${r.ok ? (r.text || '(no text found in this image)') : `(couldn’t be read: ${r.error})`}`).join('\n\n');

// ------------------------------------------------------------------ two frames compared
// The text differences where the pixels changed. The reader can read the same small text two ways (and at two
// heights) on two frames that look the same there; that is its noise, not a change, and it would send a model after
// a change that never happened. A pixel changed when a colour moved by more than 48: video compression shifts small
// text's edges between frames (in the live check 2% of an 11 px line by more than 24, none by more than 40), while a
// letter that really changed moves by 100 or more. A line stays when at least 0.3% of its box (and 6 pixels) changed.
// a, b: the opened pictures ({ img: { w, h, data }, origW, origH }); boxes in a's pixels.
export function textThatChanged(td, a, b) {
  if (!td || !a?.img || !b?.img || a.img.w !== b.img.w || a.img.h !== b.img.h) return td;
  const { w, h } = a.img; const A = a.img.data; const B = b.img.data;
  const sx = w / (a.origW || w); const sy = h / (a.origH || h);
  const moved = (l) => {
    if (!l || l.x == null || l.w == null) return true; // no box: keep it
    const x0 = Math.max(0, Math.floor(l.x * sx)); const x1 = Math.min(w, Math.ceil((l.x + l.w) * sx));
    const y0 = Math.max(0, Math.floor(l.y * sy)); const y1 = Math.min(h, Math.ceil((l.y + l.h) * sy));
    let changed = 0; let all = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const o = (y * w + x) * 4; all++;
      if (Math.max(Math.abs(A[o] - B[o]), Math.abs(A[o + 1] - B[o + 1]), Math.abs(A[o + 2] - B[o + 2])) > 48) changed++;
    }
    return all === 0 || changed >= Math.max(6, all * 0.003);
  };
  return { changed: td.changed.filter((c) => moved(c.box)), added: td.added.filter(moved), removed: td.removed.filter(moved) };
}

// The video tools' diff_frames (public/plugins/videotools.js): look_at_image's compare (diffImages: how much changed,
// the changed areas largest first with their colours before and after, and the text that changed) on two
// pictures, without the long report of each. a, b: { name, data | path }.
// The pictures can be a part of something bigger, made smaller: scale (picture px per original px) and offset (where
// the part starts) turn the boxes back into the original's pixels. -> { text, diff }
export async function compareFrames(a, b, { offset = null, scale = 1, ocr = true, signal } = {}) {
  const opened = await openImages([a, b], { maxDim: 2400 });
  opened.forEach((o, i) => { o.name = [a, b][i].name || (i ? 'second' : 'first'); });
  const failed = opened.find((o) => !o.ok);
  if (failed) throw new Error(`${failed.name} could not be opened as a picture: ${failed.error || 'unknown format'}`);
  let texts = [null, null];
  if (ocr && await canReadText()) {
    try { texts = await readText(opened.map((o) => ({ name: o.name, img: o.img, scaleToOrig: o.origW / o.img.w })), { signal }); } catch { texts = [null, null]; }
  }
  const d = diffImages(opened[0], opened[1], texts[0], texts[1]);
  d.textDiff = textThatChanged(d.textDiff, opened[0], opened[1]);
  const scaleNum = Number(scale);
  const k = Number.isFinite(scaleNum) && scaleNum > 0 ? scaleNum : 1;
  const ox = Math.round(Number(offset?.x) || 0); const oy = Math.round(Number(offset?.y) || 0);
  if (k !== 1 || ox || oy) {
    const back = (o) => { if (!o || o.x == null) return; o.x = Math.round(o.x / k) + ox; o.y = Math.round(o.y / k) + oy; if (o.w != null) o.w = Math.max(1, Math.round(o.w / k)); if (o.h != null) o.h = Math.max(1, Math.round(o.h / k)); };
    for (const r of d.regions) back(r.box);
    const seen = new Set();
    for (const l of [...d.textDiff.changed.map((c) => c.box), ...d.textDiff.added, ...d.textDiff.removed]) if (l && !seen.has(l)) { seen.add(l); back(l); }
    d.WA = Math.round(d.WA / k); d.HA = Math.round(d.HA / k); d.WB = Math.round(d.WB / k); d.HB = Math.round(d.HB / k);
  }
  return { text: diffReportText(d), diff: { samePct: d.samePct, changedPct: d.changedPct, sameSize: d.sameSize, width: d.WA, height: d.HA, regions: d.regions.map((r) => ({ box: r.box, where: r.where, share: r.share })), textDiff: d.textDiff } };
}

// ------------------------------------------------------------------ the tools, as the server runs them (app with a file path, and the CLI)
export function visionTools({ resolveIn }) {
  const files = (ws, p, paths) => [p, ...(Array.isArray(paths) ? paths : [])].filter(Boolean).map((x) => {
    const full = resolveIn(ws, String(x));
    if (!IMAGE_EXT.test(full)) throw new Error(`${path.basename(full)} is not an image file.`);
    return { name: path.basename(full), path: full };
  });
  const given = (args, ws) => {
    if (Array.isArray(args.images) && args.images.length) {
      return args.images.filter((x) => x && typeof x === 'object').map((x) => {
        if (x.path != null) {
          const full = resolveIn(ws, String(x.path));
          if (!IMAGE_EXT.test(full)) throw new Error(`${path.basename(full)} is not an image file.`);
          return { ...x, name: x.name || path.basename(full), path: full };
        }
        return x;
      });
    }
    return files(ws, args.image ?? args.path, [args.compare, ...(Array.isArray(args.paths) ? args.paths : [])]);
  };
  return {
    async look_at_image(args, ws) {
      const list = given(args, ws);
      if (!list.length) throw new Error('Say which image to look at: give its path, or attach it to the chat.');
      const compare = !!(args.compare || args.show === 'diff' || list.length >= 2);
      const r = await seeImages(list, { region: args.region, points: args.points, show: args.show || 'summary', compare, findText: args.find_text || args.findText || '' });
      return { text: r.text, meta: { studio: { kind: 'vision', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })), ...(r.diff ? { diff: r.diff } : {}) } } };
    },
    async pick_color(args, ws) {
      const list = given(args, ws);
      if (!list.length) throw new Error('Say which image to pick colours from: give its path, or attach it to the chat.');
      const r = await pickColors(list, { points: args.points, region: args.region, findText: args.find_text || args.findText || '', formats: args.formats });
      return { text: r.text, meta: { studio: { kind: 'pick', images: r.results.map((x) => (x.ok ? x.card : { name: x.name, error: x.error })) } } };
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
