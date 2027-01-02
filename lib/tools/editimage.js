// edit_image: a picture of the user's own written on, with something in it made unrecognizable, put together with others, cropped, turned, resized,
// made smaller or in another format. The original is never touched: the result is always a new file.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { kindFolder, placeOutput } from '../workfolders.js';
import { findHides, hideWay, hidesOf, textsOf } from './picturemarks.js';

const FORMATS = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp' };
const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };
const READS = /\.(png|jpe?g|jfif|webp|gif|bmp|avif|svg|ico)$/i;
const MAX_SIDE = 16000;
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const num = (v) => { const n = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) ? n : NaN; };

// The area of a crop: numbers in pixels, "50%" of the side, or a shape like "16:9" or "square" from the middle.
export function cropBox(crop, w, h) {
  if (crop === undefined || crop === null || crop === '') return { x: 0, y: 0, width: w, height: h };
  let c = crop; if (typeof c === 'string' && /^\s*[{[]/.test(c)) { try { c = JSON.parse(c); } catch { throw new Error('crop is not valid JSON.'); } }
  const four = Array.isArray(c) ? c : typeof c === 'string' && c.includes(',') ? c.split(',') : null; if (four) { if (four.length !== 4) throw new Error('crop is "x,y,width,height": four numbers in pixels or percent.'); const [x, y, width, height] = four; c = { x, y, width, height }; }
  if (typeof c === 'string') {
    const m = /^\s*(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)\s*$/i.exec(c) || (/^\s*(square|circle)\s*$/i.test(c) ? [0, 1, 1] : null); const r = m ? Number(m[1]) / Number(m[2]) : 0;
    if (!(r > 0) || !Number.isFinite(r)) throw new Error(`crop "${crop}" is not clear. Use { "x", "y", "width", "height" } in pixels or percent, or a shape such as "16:9" or "square".`);
    const cw = Math.min(w, Math.round(h * r)); const ch = Math.min(h, Math.round(cw / r)); return { x: Math.round((w - cw) / 2), y: Math.round((h - ch) / 2), width: cw, height: ch };
  }
  const at = (v, side, or) => { if (v === undefined || v === null || v === '') return or; const m = /^\s*(-?\d+(?:\.\d+)?)\s*%\s*$/.exec(String(v)); const n = m ? (Number(m[1]) / 100) * side : Number(String(v).replace(/px\s*$/i, '')); if (!Number.isFinite(n)) throw new Error(`crop: "${v}" is not a number of pixels or a percentage.`); return Math.round(n); };
  const x = at(c.x ?? c.left, w, 0); const y = at(c.y ?? c.top, h, 0);
  const cw = at(c.width ?? c.w, w, c.right === undefined ? w - x : w - at(c.right, w, 0) - x); const ch = at(c.height ?? c.h, h, c.bottom === undefined ? h - y : h - at(c.bottom, h, 0) - y);
  if (x < 0 || y < 0 || cw < 1 || ch < 1 || x >= w || y >= h) throw new Error(`crop lies outside the picture, which is ${w}×${h} pixels.`);
  if (x + cw > w + 1 || y + ch > h + 1) throw new Error(`crop goes over the edge: x ${x} + width ${cw}, y ${y} + height ${ch}, and the picture is ${w}×${h} pixels.`);
  return { x, y, width: Math.min(cw, w - x), height: Math.min(ch, h - y) };
}

// What the picture page draws (renderhost.js editPicture), from the arguments and the picture's real size.
export function picturePlan(args, w, h) {
  const box = cropBox(args.crop, w, h); let turn = args.rotate === undefined || args.rotate === '' || args.rotate === null ? 0 : num(String(args.rotate).replace(/°|deg(rees)?/i, ''));
  if (Number.isNaN(turn)) throw new Error(`rotate "${args.rotate}" is not a number of degrees (clockwise).`); turn = ((turn % 360) + 360) % 360;
  const flip = String(args.flip || '').toLowerCase(); if (flip && !/^(h|v|horizontal|vertical|both)/.test(flip)) throw new Error('flip is "horizontal" (left and right swapped) or "vertical" (upside down).');
  const rad = (turn * Math.PI) / 180; const cos = Math.abs(Math.cos(rad)); const sin = Math.abs(Math.sin(rad)); const fw = Math.max(1, Math.round(box.width * cos + box.height * sin)); const fh = Math.max(1, Math.round(box.width * sin + box.height * cos));
  const want = (v, side, what) => { if (v === undefined || v === null || v === '') return 0; const m = /^\s*(\d+(?:\.\d+)?)\s*%\s*$/.exec(String(v)); const n = m ? Math.round((Number(m[1]) / 100) * side) : Math.round(num(String(v).replace(/px\s*$/i, ''))); if (!(n >= 1) || n > MAX_SIDE) throw new Error(`${what} is a number of pixels from 1 to ${MAX_SIDE}, or a percentage.`); return n; };
  let width = want(args.width, fw, 'width'); let height = want(args.height, fh, 'height'); let cover = false; const fit = String(args.fit || 'contain').toLowerCase();
  if (!['contain', 'cover', 'stretch'].includes(fit)) throw new Error('fit is "contain" (the whole picture, inside width and height), "cover" (fills them, the edges are cut) or "stretch".');
  if (!width && !height) { width = fw; height = fh; } else if (!height) height = Math.max(1, Math.round((width * fh) / fw)); else if (!width) width = Math.max(1, Math.round((height * fw) / fh)); else if (fit === 'cover') cover = true; else if (fit === 'contain') { const k = Math.min(width / fw, height / fh); width = Math.max(1, Math.round(fw * k)); height = Math.max(1, Math.round(fh * k)); }
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > 200e6) throw new Error(`${width}×${height} pixels is too big.`);
  return { sx: box.x, sy: box.y, sw: box.width, sh: box.height, turn, flipX: /^(h|both)/.test(flip), flipY: /^(v|both)/.test(flip), width, height, cover };
}

export function createEditImage({ resolveIn, beforeChange = async () => {}, afterChange = async () => {}, markCreated = () => {}, register = () => {} }) {
  // One picture: a file, or one that is attached to the chat (attached: { name: data address }, from the window and the terminal).
  async function pictureFile(given, ws, attached, temp) {
    if (/^https?:|^data:/i.test(given)) throw new Error('source is a picture file on this PC. web_fetch saves a picture from the web first.'); const hit = Object.keys(attached).find((n) => n.toLowerCase() === given.toLowerCase());
    if (hit !== undefined) { const m = /^data:image\/([\w.+-]+);base64,([\s\S]+)$/i.exec(attached[hit]); if (!m) throw new Error(`The attached picture ${given} can't be opened.`); const e = { 'svg+xml': 'svg', 'x-icon': 'ico', 'vnd.microsoft.icon': 'ico' }[m[1].toLowerCase()] || m[1].toLowerCase(); temp.dir ||= await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-picture-')); const file = path.join(temp.dir, `${Object.keys(attached).indexOf(hit)}.${e.replace(/[^a-z0-9]/g, '') || 'png'}`); await fsp.writeFile(file, Buffer.from(m[2], 'base64')); return { file, own: e, name: path.basename(hit).replace(/\.[a-z0-9]{2,5}$/i, '') || 'picture', size: (await fsp.stat(file)).size, attached: true }; }
    const file = placeOutput(resolveIn(ws, given)); const st = await fsp.stat(file).catch(() => null); const names = Object.keys(attached);
    if (!st?.isFile()) throw new Error(`${given} is not there. ${names.length ? `Attached to this chat: ${names.join(', ')}. For a file, find_files finds it by name.` : 'find_files finds a picture by name.'}`);
    if (/\.(heic|heif)$/i.test(file)) throw new Error(`${given} is a HEIC photo, which the browser that does this can't open. On a Mac, "sips -s format jpeg" makes a JPEG of it; on an iPhone, Settings → Camera → Formats → Most Compatible.`);
    if (!READS.test(file)) throw new Error(`${given} is not a picture this tool can open (PNG, JPEG, WebP, GIF, BMP, AVIF, SVG, ICO).`); return { file, own: path.extname(file).slice(1).toLowerCase(), name: path.basename(file, path.extname(file)), size: st.size };
  }
  async function edit_image(args = {}, ws, ctx) {
    const attached = args.attached && typeof args.attached === 'object' ? args.attached : {}; const more = (Array.isArray(args.join) ? args.join : typeof args.join === 'string' && /^\s*\[/.test(args.join) ? JSON.parse(args.join) : args.join ? [args.join] : []).map((x) => String(x || '').trim()).filter(Boolean); const first = Array.isArray(args.source) ? args.source : [args.source ?? args.image]; const all = [...first.map((x) => String(x ?? '').trim()).filter(Boolean), ...more];
    // ("these two side by side": qwen3.5:4b gave the first one as source and again in join, and it stood there twice. Alone in join it is meant.)
    const bytes = (n) => attached[Object.keys(attached).find((k) => k.toLowerCase() === n.toLowerCase())]; const same = (a, b) => a.toLowerCase() === b.toLowerCase() || (!!bytes(a) && bytes(a) === bytes(b)); if (all.length > 2 && more.length === all.length - 1 && same(more[0], all[0]) && !more.slice(1).some((x) => same(x, all[0]))) all.splice(1, 1);
    if (!all.length && Object.keys(attached).length) all.push(Object.keys(attached)[0]); if (!all.length) throw new Error('source is required: the picture to change.'); if (all.length > 24) throw new Error('At most 24 pictures go into one.');
    const asked = String(args.format || path.extname(String(args.path || '').trim()).slice(1) || '').toLowerCase().replace(/^\./, ''); if (asked && !FORMATS[asked]) throw new Error(asked === 'ico' ? 'For an app icon use create_image with icon: true and html that shows this picture.' : `format "${asked}" is not possible: png, jpg or webp.`);
    const texts = textsOf(args); const hides = hidesOf(args); const way = hideWay(args.hide_with); const temp = {};
    try {
      const pics = []; for (const given of all) pics.push(await pictureFile(given, ws, attached, temp)); const [p0] = pics; const { own } = p0; const given = all[0]; const wanted = String(args.path || '').trim(); const many = pics.length > 1;
      const format = FORMATS[asked] || FORMATS[own] || 'png'; const q = args.quality === undefined || args.quality === '' ? 90 : num(args.quality); if (!(q >= 1 && q <= 100)) throw new Error('quality is a number from 1 to 100.');
      const maxKb = args.max_kb === undefined || args.max_kb === '' ? 0 : num(args.max_kb); if (Number.isNaN(maxKb) || maxKb < 0) throw new Error('max_kb is a number of kilobytes.');
      if (args.background && !/^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%/]+\))$/i.test(String(args.background))) throw new Error('background is a colour, such as "white" or "#1f1f1f".');
      const layout = String(args.layout || '').toLowerCase() || (pics.length > 4 ? 'grid' : 'row'); if (!/^(row|column|grid)$/.test(layout)) throw new Error('layout is "row" (side by side), "column" (one under the other) or "grid".'); const gap = args.gap === undefined || args.gap === '' ? 0 : num(args.gap); if (!(gap >= 0 && gap <= 400)) throw new Error('gap is a number of pixels, 0 to 400.');
      const nothing = !many && !texts.length && !hides.length && ['crop', 'rotate', 'flip', 'width', 'height', 'max_kb', 'quality', 'background'].every((k) => args[k] === undefined || args[k] === '' || args[k] === null || Number(args[k]) === 0) && (FORMATS[own] === format);
      if (nothing) throw new Error('Nothing to change was given: use text, hide, join, crop, rotate, flip, width, height, format, quality or max_kb.');
      const { editPicture, mediaBrowser } = await import('../media/renderhost.js'); if (!mediaBrowser().ok) throw new Error(`Pictures are changed with a browser, and none was found: ${mediaBrowser().reason}`);
      let hidden = null; const plan = async (w, h, look) => {
        if (hides.length) hidden = await findHides(hides, { width: w, height: h, look, boxOf: (b) => cropBox(b, w, h), signal: ctx?.signal, faces: async (...x) => (await import('../vision/faces.js')).findFaces(...x), read: async (...x) => (await import('../vision/ocr.js')).readText(...x) });
        return { ...picturePlan(args, w, h), texts, hide: hidden?.boxes, hideWith: way };
      };
      const r = await editPicture({ files: pics.map((p) => p.file), layout, gap, plan, format, quality: q / 100, background: args.background ? String(args.background) : format === 'jpeg' ? '#ffffff' : '', maxBytes: maxKb * 1000, timeoutMs: hides.some((h) => !h.box) ? 180000 : many ? 120000 : 60000, signal: ctx?.signal });
      // Always a new file: a name that is taken gets a number.
      const stem0 = `${p0.name}${many ? '-together' : ''}`; let out; if (wanted) { out = placeOutput(resolveIn(ws, wanted)); if (fs.existsSync(out) && fs.statSync(out).isDirectory()) out = path.join(out, `${stem0}.${EXT[format]}`); else if (FORMATS[path.extname(out).slice(1).toLowerCase()] !== format) out = `${out.replace(/\.(png|jpe?g|webp|gif|bmp|avif|svg|ico)$/i, '')}.${EXT[format]}`; } else {
        const dir = p0.attached ? (ws ? resolveIn(ws, 'media/images') : kindFolder('images')) : ws || !/[\\/]Program Files|[\\/]Windows[\\/]/i.test(p0.file) ? path.dirname(p0.file) : kindFolder('images'); out = path.join(dir, `${stem0}${!many && (p0.attached || FORMATS[own] === format) ? '-edited' : ''}.${EXT[format]}`);
      }
      const e = path.extname(out); const stem = out.slice(0, -e.length); for (let n = 2; fs.existsSync(out); n++) out = `${stem}-${n}${e}`;
      await fsp.mkdir(path.dirname(out), { recursive: true }); await beforeChange(ctx, out); await fsp.writeFile(out, r.bytes, { flag: 'wx' }); await afterChange(ctx, out); markCreated(ctx?.sessionId, out); register(out);
      const over = maxKb && r.bytes.length > maxKb * 1000 ? ` It could not be made smaller than ${size(r.bytes.length)}.` : ''; const wrote = texts.length ? ` Written on it: ${texts.map((t, i) => `"${t.text.replace(/\s+/g, ' ').slice(0, 60)}" (letters ${r.letters?.[i] || '?'} pixels high)`).join(', ')}.` : '';
      const covered = hidden ? ` Made unrecognizable (${{ blur: 'blurred', pixels: 'big pixels', black: 'black' }[way]}): ${hidden.said.join(', ')}. What was there can't be brought back from this file. Look whether anything is missing, and tell the user to look at it before they share it.` : '';
      const before = many ? `${pics.length} pictures in one (${layout}). The pictures themselves are as they were.` : `${given || p0.name} is as it was (${r.from.width}×${r.from.height}, ${size(p0.size)}).`;
      return {
        text: `Saved ${out} (${r.width}×${r.height}, ${size(r.bytes.length)}${format !== 'png' ? `, quality ${Math.round(r.quality * 100)}` : ''}). ${before}${wrote}${covered}${over}${own === 'gif' ? ' Of a moving GIF only the first picture is taken.' : ''}${/^jpe?g|jfif$/.test(own) ? ' Camera details such as place and time are not in the copy.' : ''} The picture with this result is what it looks like now: check it, then tell the user where it is saved.`,
        meta: { image: `data:image/png;base64,${r.look.toString('base64')}`, media: [{ kind: 'image', path: out, name: path.basename(out), mime: `image/${format}`, size: r.bytes.length, width: r.width, height: r.height }] },
      };
    } finally { if (temp.dir) await fsp.rm(temp.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}); }
  }
  return { edit_image };
}
