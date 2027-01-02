// Media made with code, for every model in Comedy Harness (cloud and local, every mode, helpers and the CLI):
//   create_image  SVG or HTML+CSS -> PNG / JPEG / WebP, the .svg itself, or a Windows .ico icon set (with its 256 px
//                 PNG): app icons, logos, banners, charts, diagrams (renderhost.js renders them in a fenced headless
//                 Edge, offline). One part of an SVG picture can be changed without the whole drawing again (svg.js);
//   create_sound  a sound described as data -> .wav (sound/: effects, instruments, songs, sequences, effects chains,
//                 ported from 4P Studio's engine; spoken lines with the computer's own voice, sound/speech.js), or a tiny
//                 ComedySound .js module that plays them inside an app;
//   create_video  a canvas scene (draw(ctx, t)) or an animated HTML page -> MP4 / WebM / GIF, with a soundtrack;
//   create_3d     a Three.js scene (setup(info) + update(t, info)) -> a picture, a video, or a 3D model file
//                 (.glb / .stl / .obj) with a sheet of four views of it.
// Every result comes back to the model to check: the picture itself, a contact sheet of the video's frames, the four
// views of a model, or the waveform and spectrogram of the sound with a description of it (length, loudness, pitch,
// brightness), so models that see check by eye and the others by the numbers. The chat shows each file as a card that
// previews or plays it (and turns a model around).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { outputRoot, kindFolder, placeOutput, kindOf } from '../workfolders.js';
import { shapeArgs, nearestRatio } from '../../public/mediaratio.js';
import { drawnPictures, withPictures } from '../../public/drawnpictures.js';
import { soundCheck } from '../../public/plugins/hearing.js';
import { smallTools } from '../tools/small.js';
import { editSvg, looksLikeSvg, svgAnimationSeconds, svgParts, svgSize, tidySvg } from './svg.js';

export const MEDIA_TOOLS = new Set(['create_image', 'create_sound', 'create_video', 'create_3d', 'make_qr']);
export const MEDIA_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', svg: 'image/svg+xml', wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', glb: 'model/gltf-binary', stl: 'model/stl', obj: 'model/obj' };
// create_3d: what each format makes.
const KIND_3D = { png: 'picture', jpeg: 'picture', jpg: 'picture', webp: 'picture', mp4: 'video', webm: 'video', gif: 'video', glb: 'model', stl: 'model', obj: 'model' };
// The format create_3d makes: the one asked for, else the path's extension, else a video when a duration is given.
export function format3d(args = {}) {
  const asked = String(args.format || '').toLowerCase().replace(/^\./, '').replace(/^gltf$/, 'glb');
  if (asked && !Object.hasOwn(KIND_3D, asked)) throw new Error(`create_3d cannot make "${args.format}": use png, jpeg or webp (a picture), mp4, webm or gif (a video), or glb, stl or obj (a 3D model file).`);
  const ext = /\.([a-z0-9]+)$/i.exec(String(args.path || ''))?.[1]?.toLowerCase().replace(/^gltf$/, 'glb');
  const format = (asked || (ext && Object.hasOwn(KIND_3D, ext) ? ext : '') || (Number(args.duration) > 0 ? 'mp4' : 'png')).replace(/^jpg$/, 'jpeg');
  return { format, kind: KIND_3D[format] };
}
const KB = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const slug = (s, d) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || d;
const dataUrl = (mime, buf) => `data:${mime};base64,${Buffer.from(buf).toString('base64')}`;
const MAX_INLINE = 6 * 1024 * 1024; // a picture bigger than this is not sent back to the model as is
// "avc1.640028" -> "H.264": the codec's everyday name.
const codecName = (c) => { const s = String(c || '').toLowerCase(); return s.startsWith('avc1') ? 'H.264' : s.startsWith('vp09') || s === 'vp9' ? 'VP9' : s.startsWith('vp8') ? 'VP8' : s.startsWith('mp4a') ? 'AAC' : s === 'opus' ? 'Opus' : s.toUpperCase(); };

// Where files go with no working folder: Documents\Comedy Harness, in its Images, Videos, Sounds and 3D folders
// (lib/workfolders.js).
export function defaultMediaFolder() {
  return outputRoot();
}

const asObject = (v, what) => {
  if (v == null || v === '') return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(String(v)); } catch (e) { throw new Error(`${what} is not valid JSON: ${e.message}`); }
};
const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(/[\s,]+/).filter(Boolean) : []);

// resolveIn(ws, p): a path in the working folder (server.js). hooks: before(ctx, file) / after(ctx, file, created) for
// checkpoints, register(file) so the page may load the file for its card.
export function mediaTools({ resolveIn, before = async () => {}, after = async () => {}, register = () => {} } = {}) {
  let render = null; let sound = null; let hearing = null; let voice = null;
  const renderHost = async () => (render ||= await (process.env.COMEDY_PHONE === '1' ? import('./renderphone.js') : import('./renderhost.js')));
  const soundEngine = async () => (sound ||= await import('./sound/index.js'));
  const speech = async () => (voice ||= await import('./sound/speech.js'));
  const hearingLib = async () => (hearing ||= await import('../hearing.js'));

  // The file to write: the path asked for (in the working folder, or a full path), or a new name in media/ (or in
  // Documents\Comedy Harness with no folder; a chat without a project works in that folder itself: the same place).
  // A name of our own never replaces a file that is there.
  function target(args, ws, { name, ext, sub }) {
    const want = String(args.path || '').trim();
    const base = ws ? null : defaultMediaFolder();
    if (want) {
      let file = ws ? resolveIn(ws, want) : path.isAbsolute(want) ? want : path.join(base, want);
      if (!path.extname(file)) file += `.${ext}`;
      return placeOutput(file); // in the Comedy Harness folder: its kind folder
    }
    // A picture named like a sprite sheet ("hero-sprites", "tileset") goes in Spritesheets, the rest in Images.
    const own = !ws || !path.relative(outputRoot(), path.resolve(ws)); // (also before that folder is made)
    const dir = !own ? resolveIn(ws, `media/${sub}`) : kindFolder(sub === 'images' && kindOf(`${name || ''}.png`) === 'Spritesheets' ? 'spritesheets' : sub);
    const stem = slug(name, sub.replace(/s$/, ''));
    let file = path.join(dir, `${stem}.${ext}`);
    for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${stem}-${i}.${ext}`);
    return file;
  }
  async function write(ctx, file, bytes) {
    const existed = fs.existsSync(file);
    await before(ctx, file);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, bytes);
    await after(ctx, file, !existed);
    register(file);
    return { file, size: bytes.length, existed };
  }
  const card = (kind, w, extra = {}) => { const e = path.extname(w.file).slice(1).toLowerCase(); return { kind, path: w.file, name: path.basename(w.file), mime: Object.hasOwn(MEDIA_MIME, e) ? MEDIA_MIME[e] : 'application/octet-stream', size: w.size, ...extra }; };
  // ", 16:9" after a size that is one of the named shapes (public/mediaratio.js), so the model sees which shape it made.
  const shapeTag = (w, h) => { const id = nearestRatio(w, h); return id ? `, ${id}` : ''; };
  // What Comedy Harness found wrong in the result itself (renderhost.js checks: broken svg references, a viewBox of
  // another shape, text cut off, missing fonts, a flat or empty picture, a video in which nothing moves), with the
  // way out when the same problem comes back: switch method instead of trying the same thing again.
  const checkNote = (checks = [], how = '') => (checks?.length
    ? `\nComedy Harness checked the result and found ${checks.length === 1 ? 'a problem' : 'problems'} (fix ${checks.length === 1 ? 'it' : 'them'} before you call it done):\n${checks.map((c) => `- ${c}`).join('\n')}${how ? `\nIf it is still wrong after one fix, switch method: ${how}` : ''}`
    : '');
  const problems = (warnings = [], errors = []) => [
    ...(warnings.length ? [`Warnings: ${warnings.slice(0, 8).join(' | ')}`] : []),
    ...(errors.length ? [`Errors in your code (fix them): ${errors.slice(0, 8).join(' | ')}`] : []),
  ].join('\n');

  // The drawings behind the pictures made from SVG (the 40 newest, while the app runs): file -> its svg and settings,
  // so create_image can change one part of a PNG it made (source + changes). A file changed since is not trusted.
  const drawings = new Map();
  const stamp = (file) => { try { const st = fs.statSync(file); return `${st.size}:${st.mtimeMs}`; } catch { return ''; } };
  function keepDrawing(file, d) {
    drawings.delete(file); drawings.set(file, { ...d, stamp: stamp(file) });
    while (drawings.size > 40) drawings.delete(drawings.keys().next().value);
  }
  const PICTURE_EXT = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp', svg: 'svg', ico: 'ico' };
  const extKey = (s) => { const k = String(s || '').toLowerCase().replace(/^\./, ''); return Object.hasOwn(PICTURE_EXT, k) ? PICTURE_EXT[k] : ''; };
  const pictureExt = (p) => extKey(/\.([a-z0-9]+)$/i.exec(String(p || '').trim())?.[1]);

  // source: a .svg file, or a picture made from SVG here. Returns the call with the (changed) drawing in svg. With
  // changes and no path it goes back to the same file; with another format, next to it.
  async function fromSource(args, ws) {
    const given = String(args.source || '').trim();
    const changes = asObject(args.changes, 'changes');
    if (!given) throw new Error('changes needs source: the .svg file, or the picture made from an svg, that they change.');
    if (looksLikeSvg(args.svg) || args.html) throw new Error('Give source (with changes), or a whole new svg or html, not both.');
    const at = ws ? resolveIn(ws, given) : path.isAbsolute(given) ? given : path.join(defaultMediaFolder(), given);
    const file = fs.existsSync(at) ? at : placeOutput(at); // (the name it was saved under, in its kind folder)
    const ext = pictureExt(file);
    const known = drawings.get(file);
    let kept = known && known.stamp === stamp(file) ? known : null;
    let text = '';
    if (ext === 'svg') {
      const st = await fsp.stat(file).catch(() => null);
      if (!st?.isFile()) throw new Error(`source: there is no file ${file}.`);
      if (st.size > 8 * 1024 * 1024) throw new Error(`source: ${file} is larger than 8 MB.`);
      text = (await fsp.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
      if (!looksLikeSvg(text)) throw new Error(`source: ${file} is not an SVG drawing${text.startsWith('\uFFFDPNG') ? ' (it is a PNG with the wrong name)' : ''}.`);
    } else if (kept) text = kept.svg;
    else throw new Error(`source: Comedy Harness does not have the drawing behind ${file}${known ? ' (the file was changed since)' : ' (it keeps the newest ones while it runs, and only for pictures made from svg)'}. Send the whole svg. Saved as a .svg file, a drawing can always be changed later.`);
    const svg = changes ? editSvg(text, changes) : text;
    const asked = extKey(args.format);
    const sized = args.width || args.height || args.ratio;
    const own = svgSize(svg);
    const fit = own ? (own.width >= own.height ? { width: 1024, height: Math.max(1, Math.round((1024 * own.height) / own.width)) } : { width: Math.max(1, Math.round((1024 * own.width) / own.height)), height: 1024 }) : {};
    const { source, changes: _c, ...rest } = args;
    let out = rest.path;
    if (!out && changes) out = asked && asked !== ext ? file.replace(/\.[a-z0-9]+$/i, `.${asked === 'jpeg' ? 'jpg' : asked}`) : file;
    return {
      ...(kept ? { scale: kept.scale, background: kept.background, quality: kept.quality, sizes: kept.sizes } : {}),
      ...(sized ? {} : kept ? { width: kept.width, height: kept.height } : fit),
      ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)),
      svg, path: out, name: rest.name || path.basename(file).replace(/\.[a-z0-9]+$/i, ''), changed: !!changes,
    };
  }
  // How to fix one part next time, with the parts' names.
  function partsNote(svg, file) {
    const parts = svgParts(svg);
    const ex = parts[0] || 'wing';
    return `\nTo change a part, do not send the whole svg again: create_image with source: "${file.replace(/\\/g, '/')}" and changes: [{"part": "${ex}", "set": {"fill": "#c33"}}] or [{"find": "old text", "replace": "new text"}].${parts.length ? ` Parts with an id: ${parts.slice(0, 20).join(', ')}${parts.length > 20 ? ', …' : ''}.` : ' Give each main part an id (<g id="wing">) to change it by name.'}`;
  }

  // The drawing itself as a .svg file: checked the way a picture is (it is rendered for the model to see), and a
  // moving one comes back as a contact sheet of its frames.
  async function saveSvg(args, ws, ctx, { svg, width, height, libs, R, more = '' }) {
    const text = tidySvg(svg);
    const r = await R.renderImage({ svg: text, width, height, scale: 1, background: args.background || 'transparent', format: 'png', libs, signal: ctx.signal });
    const broken = (r.checks || []).find((c) => /No <svg> element|not well-formed/.test(c));
    if (broken) throw new Error(`Not saved: a browser could not open this .svg file. ${broken}`);
    const secs = svgAnimationSeconds(text);
    let sheet = null; let moving = [];
    if (secs > 0) {
      const k = Math.min(1, 640 / Math.max(width, height)); const even = (n) => Math.max(2, Math.round((n * k) / 2) * 2);
      try {
        const v = await R.renderVideo({ mode: 'html', html: `<style>html,body{margin:0;overflow:hidden}svg{display:block;width:100vw;height:100vh}</style>${text}`, width: even(width), height: even(height), fps: 8, duration: Math.max(1, Math.min(10, secs)), format: 'gif', signal: ctx.signal });
        sheet = v.sheet; moving = (v.checks || []).filter((c) => /nothing moves/i.test(c));
      } catch (e) { if (ctx.signal?.aborted) throw e; /* the still picture is enough */ }
    }
    const w = await write(ctx, target(args, ws, { name: args.name || 'image', ext: 'svg', sub: 'images' }), Buffer.from(text, 'utf8'));
    keepDrawing(w.file, { svg: text, width, height, scale: 1, background: args.background });
    const look = sheet
      ? ` It is animated (${Math.round(secs * 10) / 10} s a round). The picture with this result is a contact sheet of 9 frames, left to right, top to bottom: check the motion reads and nothing leaves the frame by accident.`
      : ' The picture with this result is how a browser draws it: look at it before you call it done (cut-off text, overlaps, contrast, centring).';
    return {
      text: `${args.changed ? 'Changed' : 'Saved'} ${w.file} (an SVG file, sharp at any size; ${width}×${height}${shapeTag(width, height)}, ${KB(w.size)}).${look}${more}${checkNote([...(r.checks || []), ...moving], '')}${partsNote(text, w.file)}${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
      meta: { image: dataUrl('image/png', sheet || r.bytes), media: [card('image', w, { width, height })] },
    };
  }

  // The pictures that stand in a drawing go into it (public/drawnpictures.js): files, and those attached to the chat. One that isn't there is an
  // error: the picture was made without it, and nobody was told (an svg), or the advice was a setting that doesn't exist (a page).
  async function picturesInside(args, ws) {
    const attached = args.attached && typeof args.attached === 'object' ? args.attached : {}; const names = [...drawnPictures(args), ...Object.keys(attached).filter((n) => attached[n] && /^https?:/i.test(n))]; if (!names.length) return args; const to = new Map(); const gone = []; // (https: a stand-in, whose place the chat's own picture takes)
    for (const n of names) {
      const has = Object.keys(attached).find((k) => k.toLowerCase() === n.toLowerCase()); if (has !== undefined && /^data:image\//i.test(attached[has])) { to.set(n, attached[has]); continue; }
      const tries = []; try { const p = has !== undefined ? attached[has] : /^file:/i.test(n) ? fileURLToPath(n) : n.split(/[?#]/)[0]; for (const x of new Set([p, decodeURIComponent(p)])) tries.push(path.isAbsolute(x) ? x : ws ? resolveIn(ws, x) : path.join(defaultMediaFolder(), x)); } catch { /* an odd name */ }
      const file = tries.map((f) => (fs.existsSync(f) ? f : placeOutput(f))).find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }); if (!file) { gone.push(n); continue; }
      const mime = MEDIA_MIME[path.extname(file).slice(1).toLowerCase().replace('jfif', 'jpg')] || { bmp: 'image/bmp', avif: 'image/avif' }[path.extname(file).slice(1).toLowerCase()] || 'image/png'; const bytes = await fsp.readFile(file); if (bytes.length > 40e6) throw new Error(`${n} is larger than 40 MB. edit_image makes it smaller first.`); to.set(n, dataUrl(mime, bytes));
    }
    if (gone.length) { const here = Object.keys(attached).filter((n) => !/^https?:/i.test(n)); throw new Error(`${gone.length === 1 ? `The picture "${gone[0]}" in this drawing is` : `These pictures in this drawing are`} not there${gone.length === 1 ? '' : `: ${gone.join(', ')}`}, so nothing was made. Use the path of a file${ws ? ' in the folder' : ', in full'}, or the name of a picture attached to this chat${here.length ? ` (${here.join(', ')})` : ' ("Image 1")'}. To only write on a photo or put photos together, edit_image does it.`); }
    return { ...args, svg: withPictures(args.svg, to), html: withPictures(args.html, to), css: withPictures(args.css, to) };
  }
  async function create_image(args = {}, ws, ctx = {}) {
    // A .svg file's name where the drawing should be: that file is the source (only a name inside the folder: the
    // approval rules look at source, not at svg).
    if (!args.source && typeof args.svg === 'string' && !looksLikeSvg(args.svg) && /^(?![\\/~]|[a-z]:)(?!.*\.\.)[^<>\n]+\.svg$/i.test(args.svg.trim())) args = { ...args, source: args.svg.trim(), svg: undefined };
    if (Array.isArray(args.changes) && !args.changes.length) args = { ...args, changes: undefined };
    if (args.source || args.changes) args = await fromSource(args, ws);
    const svg = typeof args.svg === 'string' && args.svg.trim() ? args.svg : '';
    const html = typeof args.html === 'string' && args.html.trim() ? args.html : '';
    if (!svg === !html) throw new Error('create_image needs svg (an <svg> document) or html (a page, with css), not both. To change a picture made before: source and changes.');
    const whole = await picturesInside({ svg, html, css: args.css, attached: args.attached }, ws); const chat = Object.keys(args.attached || {}); const mine = chat.find((n) => !/^https?:/i.test(n)); const swapped = chat.some((n) => /^https?:/i.test(n)) ? '\nWhere the placeholder from the web stood, the picture attached to this chat is now.' : mine && !args.changed && !args.source && !chat.some((n) => args.attached[n]) ? `\nThe user attached ${chat.join(', ')}, and it is not in this picture. If it belongs in it, make the picture again with ${svg ? `<image href="${mine}">` : `<img src="${mine}">`}.` : ''; const fromWeb = /<(?:image|img)\b[^>]*?\s(?:(?:xlink:)?href|src)\s*=\s*["']https?:/i.test(whole.svg || whole.html || '') ? `\nA picture from the web is not loaded into a drawing, so it is missing here: save it first (download_file), then name the file.` : '';
    const R = await renderHost();
    const libs = list(args.libs);
    // The path's own ending decides (a file named logo.svg holds SVG), then format, then icon: small models send
    // format "svg" and icon: true together for "a logo as an SVG file".
    const wanted = pictureExt(args.path) || extKey(args.format);
    if (wanted === 'ico' || (args.icon === true && wanted !== 'svg')) {
      const sizes = list(args.sizes).map(Number).filter((n) => n >= 8 && n <= 256);
      const r = await R.renderIcon({ ...(svg ? { svg: whole.svg } : { html: whole.html, css: whole.css }), sizes: sizes.length ? sizes : undefined, libs, signal: ctx.signal });
      const ico = await write(ctx, target({ ...args, path: args.path ? String(args.path).replace(/\.[a-z0-9]+$/i, '') + '.ico' : '' }, ws, { name: args.name || 'icon', ext: 'ico', sub: 'icons' }), r.ico);
      const big = r.pngs.reduce((a, p) => (p.size > a.size ? p : a), r.pngs[0]);
      const pngFile = await write(ctx, ico.file.replace(/\.ico$/i, '.png'), big.bytes);
      if (svg) keepDrawing(ico.file, { svg, sizes: sizes.length ? sizes : undefined });
      return {
        text: `Saved the icon ${ico.file} (${r.pngs.map((p) => p.size).join(', ')} px in one .ico, ${KB(ico.size)}) and its ${big.size} px PNG ${pngFile.file} (${KB(pngFile.size)}), for Electron, a web app's favicon or a shortcut. The ${big.size} px picture comes with this result: check it, and that it still reads at 16 px (simple shapes, strong contrast).${checkNote(r.checks, svg ? 'redo it as html with css, or with fewer, bolder svg shapes.' : 'redo it as an svg with a few bold shapes.')}${svg ? partsNote(svg, ico.file) : ''}${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
        meta: { image: dataUrl('image/png', big.bytes), media: [card('image', ico, { width: big.size, height: big.size, preview: pngFile.file }), card('image', pngFile, { width: big.size, height: big.size })] },
      };
    }
    const format = wanted || 'png';
    if (format === 'svg' && !svg) throw new Error('A .svg file needs svg (an <svg> document), not html. Draw it as svg, or save the page as .png.');
    const shape = shapeArgs(args, 'image'); // ratio: "16:9" sets the size (public/mediaratio.js)
    const own = format === 'svg' && !shape.height ? svgSize(svg) : null; // a .svg file keeps the shape it is drawn in
    const width = Math.max(1, Math.min(4096, Math.round(shape.width || (own && own.height > own.width ? (1024 * own.width) / own.height : 1024))));
    const height = Math.max(1, Math.min(4096, Math.round(shape.height || (own ? (width * own.height) / own.width : svg ? width : 1024))));
    if (format === 'svg') return saveSvg(args, ws, ctx, { svg: whole.svg, width, height, libs, R, more: `${swapped}${fromWeb}` });
    const scale = Math.max(0.25, Math.min(4, Number(args.scale) || 1));
    const qRaw = Number(args.quality);
    const quality = args.quality != null && Number.isFinite(qRaw) ? Math.max(0.1, Math.min(1, qRaw > 1 ? qRaw / 100 : qRaw)) : undefined;
    const r = await R.renderImage({ ...(svg ? { svg: whole.svg } : { html: whole.html, css: whole.css }), width, height, scale, background: args.background || (format === 'jpeg' ? '#ffffff' : 'transparent'), format, quality, libs, signal: ctx.signal });
    const w = await write(ctx, target(args, ws, { name: args.name || 'image', ext: format === 'jpeg' ? 'jpg' : format, sub: 'images' }), r.bytes);
    const see = r.bytes.length <= MAX_INLINE;
    if (svg) keepDrawing(w.file, { svg, width, height, scale: args.scale, background: args.background, quality: args.quality });
    return {
      text: `${args.changed ? 'Changed' : 'Saved'} ${w.file} (${r.width}×${r.height}${shapeTag(r.width, r.height)} ${format.toUpperCase()}, ${KB(w.size)}).${see ? ' The picture comes with this result: look at it before you call it done (cut-off text, overlaps, contrast, centring).' : ' It is too big to send back here: look at it with look_at_image.'}${swapped}${fromWeb}${checkNote(r.checks, svg ? 'redo it as html with css (layered CSS gradients, box-shadow, filter: blur(), real text layout), keeping inline svg only for exact shapes.' : 'redo it as an svg (exact shapes and paths), or make the page simpler.')}${svg ? partsNote(svg, w.file) : ''}${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
      meta: { ...(see ? { image: dataUrl(r.mime, r.bytes) } : {}), media: [card('image', w, { width: r.width, height: r.height })] },
    };
  }

  // A sound spec from the arguments: spec (an object or JSON), the shorthand say (+ voice, lang, speed), or the
  // shorthand preset (+ variation, pitch, seed).
  function soundSpec(args) {
    const spec = asObject(args.spec, 'spec');
    const said = args.say != null && args.say !== '' && !(Array.isArray(args.say) && !args.say.length) ? { say: args.say, voice: args.voice, lang: args.lang, speed: args.speed } : null;
    if (spec) return said && spec.say == null ? { ...spec, ...said } : spec;
    if (said) return { ...said, ...(args.character ? { character: args.character } : {}) };
    if (args.preset) return { preset: String(args.preset), ...(args.variation != null ? { variation: Number(args.variation) } : {}), ...(args.pitch != null ? { pitch: Number(args.pitch) } : {}), ...(args.seed != null ? { seed: Number(args.seed) } : {}) };
    return null;
  }

  // list_presets: true (or "all") for the overview by name; a topic ("instruments", "recipes"...) for that one in full.
  function soundListTopic(list, preset) {
    if (list === true || list === 'true' || list === 'all' || String(preset || '') === 'list') return 'all';
    const t = String(list ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!t || t === 'false') return null;
    if (t === 'voices' || t === 'voice' || t === 'speech') return 'voices';
    const topics = { sfx: 'sfx', effects: 'sfx', presets: 'sfx', instruments: 'instruments', instrument: 'instruments', spaces: 'spaces', space: 'spaces', rooms: 'spaces', materials: 'materials', material: 'materials', characters: 'characters', character: 'characters', recipes: 'recipes', recipe: 'recipes', articulations: 'articulations', tunings: 'tunings' };
    return Object.hasOwn(topics, t) ? topics[t] : 'all';
  }
  function soundCatalogText(p, topic) {
    const line = (x) => `- ${x.name}${x.description ? `: ${x.description}` : ''}`;
    const names = (list) => list.map((x) => x.name).join(', ');
    if (topic === 'sfx') return `Sound effects (preset):\n${p.sfx.map(line).join('\n')}`;
    if (topic === 'instruments') {
      const fams = [...new Set(p.instruments.map((x) => x.family))];
      return `Instruments (tracks[].instrument), by family:\n${fams.map((f) => `\n${f}:\n${p.instruments.filter((x) => x.family === f).map(line).join('\n')}`).join('\n')}`;
    }
    if (topic === 'recipes') return `Recipes: sound effects built from layers. Use a recipe\'s spec as create_sound spec, then change it.\n${p.recipes.map((r) => `- ${r.name}: ${r.description}\n  ${JSON.stringify(r.spec)}`).join('\n')}`;
    if (Object.hasOwn(p, topic) && Array.isArray(p[topic])) return `${topic[0].toUpperCase()}${topic.slice(1)}:\n${p[topic].map(line).join('\n')}`;
    const fams = [...new Set(p.instruments.map((x) => x.family))].filter((f) => f !== 'classic');
    return [
      `Sound effects (preset):\n${p.sfx.map(line).join('\n')}`,
      `Instruments (tracks[].instrument). Synth patches:\n${p.instruments.filter((x) => x.family === 'classic').map(line).join('\n')}`,
      `Modelled instruments by family (list_presets: "instruments" describes each):\n${fams.map((f) => `- ${f}: ${names(p.instruments.filter((x) => x.family === f))}`).join('\n')}`,
      `Playing styles (tracks[].articulation, or a note\'s articulation): ${names(p.articulations)}. Tunings (tracks[].tuning): ${names(p.tunings)}.`,
      `Spaces (effects: [{type: "space", kind}]): ${names(p.spaces)}.`,
      `Materials (layers: [{type: "impact", material}] or [{type: "footsteps", surface}]): ${names(p.materials)}. Liquids ({type: "liquid", kind}): drip, drops, pour, splash, bubbles, stream, rain, boil, gulp. Friction ({type: "friction", kind}): scrape, slide, creak, squeak, rub, zipper, tear.`,
      `Characters (spec.character, or a track\'s or layer\'s): ${names(p.characters)}.`,
      `Recipes (list_presets: "recipes" shows each as a spec): ${names(p.recipes)}.`,
    ].join('\n\n');
  }

  async function create_sound(args = {}, ws, ctx = {}) {
    const S = await soundEngine();
    const listing = soundListTopic(args.list_presets, args.preset);
    if (listing === 'voices') {
      const V = await speech();
      const voices = await V.listVoices({ signal: ctx.signal });
      const add = V.howToAdd();
      return { text: voices.length ? `Voices on this computer (say with voice: a name, "female" or "male"; lang: the text's language):\n${voices.slice(0, 120).map((v) => `- ${v.name}: ${v.lang}, ${v.gender}${v.isDefault ? ' (default)' : ''}`).join('\n')}\nThe user can add more: ${add}.` : `This computer has no voice to speak with. The user can add one: ${add}.` };
    }
    if (listing) return { text: soundCatalogText(S.listPresets(), listing) };
    // An app's sounds as one small module: the app makes them itself when they play (no audio files to ship).
    const sounds = asObject(args.sounds, 'sounds');
    if (args.format === 'module' || sounds) {
      const set = sounds || (soundSpec(args) ? { [slug(args.name, 'sound')]: soundSpec(args) } : null);
      if (!set || !Object.keys(set).length) throw new Error('A module needs sounds: {"name": spec, ...} (or one spec with name).');
      for (const [n, sp] of Object.entries(set)) if (sp && typeof sp === 'object' && (await speech()).hasSpeech(sp)) throw new Error(`Sound "${n}" speaks, and a module makes its sounds in the browser, which has no such voice. Save spoken lines as .wav files (create_sound without sounds).`);
      for (const [n, sp] of Object.entries(set)) { const c = S.checkSoundSpec(sp); if (c.errors?.length) throw new Error(`Sound "${n}": ${c.errors.join('; ')}`); }
      const js = S.buildBrowserModule({ sounds: set, format: args.module_format === 'global' ? 'global' : 'esm' });
      const w = await write(ctx, target(args, ws, { name: args.name || 'sounds', ext: 'js', sub: 'sounds' }), Buffer.from(js));
      const names = Object.keys(set);
      return {
        text: `Saved the sound module ${w.file} (${KB(w.size)}, ${names.length} sound${names.length === 1 ? '' : 's'}: ${names.join(', ')}). It makes the sounds in the browser when they play: no audio files.\nUse: ${args.module_format === 'global' ? `<script src="${path.basename(w.file)}"></script> then ComedySound.play('${names[0]}')` : `import ComedySound from './${path.basename(w.file)}'; ComedySound.play('${names[0]}');`} (also play(name, { volume, pitch }), preload(...names), stopAll()). Browsers only play sound after the user clicks or presses a key once; the module waits for that by itself.`,
        meta: { presentedFiles: [{ path: w.file, name: path.basename(w.file), exists: true, size: w.size }] },
      };
    }
    const spec = soundSpec(args);
    if (!spec) throw new Error('create_sound needs spec (the sound as data) or preset (a ready-made effect: list_presets: true lists them), or say (a line to speak).');
    const V = await speech();
    const voiced = await V.withSpeech(spec, { signal: ctx.signal });
    const r = S.renderSound(voiced.spec);
    r.warnings.unshift(...voiced.warnings, ...cutLines(voiced.lines, spec.duration));
    const bits = [16, 24, 32].includes(Number(args.bits)) ? Number(args.bits) : 16;
    const wav = S.encodeWav(r, { bits, float: bits === 32 });
    const w = await write(ctx, target(args, ws, { name: args.name || spec.preset || (voiced.lines.length ? 'voice' : 'sound'), ext: 'wav', sub: 'sounds' }), Buffer.from(wav.buffer ? new Uint8Array(wav.buffer, wav.byteOffset, wav.byteLength) : wav));
    const description = S.describeSound(S.analyzeSound(r));
    // The same check a sound the user attaches gets (the hearing plugin): the Sound Sheet's numbers, what to fix, and
    // its labelled picture, so the AI hears its own render the way it hears the user's.
    const hear = await hearingLib();
    const checked = hear.hearPcm(r, { width: 1024, height: 576 });
    return {
      text: `Saved ${w.file} (${r.duration.toFixed(2)} s, ${r.sampleRate} Hz stereo, ${bits}-bit WAV, ${KB(w.size)}).${voiced.lines.length ? `\n${V.speechNote(voiced.lines)} It is saved, not played: the user plays it.` : ''}\nWhat it sounds like, measured: ${description}\nChecked the way an attached sound is (the Sound Sheet):\n${soundCheck(checked.h)}\nThe picture: waveform on top, then the spectrogram (time left to right, frequency up a log scale with Hz on the left, brighter = louder, the cyan line is the pitch), then loudness over time in LUFS. Check the numbers match what you meant (length, where it is loudest, how bright, the notes).${problems(r.warnings) ? `\n${problems(r.warnings)}` : ''}`,
      meta: { image: hear.pictureDataUrl(checked.picture), media: [card('audio', w, { duration: r.duration })] },
    };
  }

  // A spoken line that goes on after the sound (or the video) ends is cut off.
  const cutLines = (lines, duration) => { const end = Math.max(0, ...lines.map((l) => l.at + l.duration)); const d = Number.parseFloat(duration); return lines.length && Number.isFinite(d) && end > d + 0.05 ? [`The voice goes on until ${end.toFixed(1)} s but the sound ends at ${d} s, so it is cut off: make it at least ${Math.ceil(end * 2 + 0.5) / 2} s long, or say less.`] : []; };

  // A video's soundtrack: a sound spec made for it (sound), or a .wav file (audio). A GIF has none.
  async function soundtrack(args, ws, duration, format, signal) {
    if (format === 'gif') return { audio: null, soundNote: '' };
    const spec = asObject(args.sound, 'sound');
    if (spec) {
      const S = await soundEngine();
      const V = await speech();
      const voiced = await V.withSpeech(spec, { signal });
      const r = S.renderSound({ duration, ...voiced.spec });
      const cut = [...voiced.warnings, ...cutLines(voiced.lines, spec.duration ?? duration)];
      return { audio: { left: r.left, right: r.right, sampleRate: r.sampleRate }, soundNote: ` Soundtrack: ${S.describeSound(S.analyzeSound(r))}${voiced.lines.length ? ` ${V.speechNote(voiced.lines)}` : ''}${cut.length ? ` ${cut.join(' ')}` : ''}` };
    }
    if (args.audio) {
      const S = await soundEngine();
      const file = ws ? resolveIn(ws, String(args.audio)) : String(args.audio);
      const d = S.decodeWav(await fsp.readFile(file));
      return { audio: { left: d.left, right: d.right, sampleRate: d.sampleRate }, soundNote: ` Soundtrack: ${path.basename(file)}.` };
    }
    return { audio: null, soundNote: '' };
  }
  // Files the page may load, by the names the code uses: {"name": "path"} (in the working folder, or full paths).
  const assetFiles = (args, ws) => Object.fromEntries(Object.entries(asObject(args.assets, 'assets') || {}).map(([k, v]) => [k, ws ? resolveIn(ws, String(v)) : String(v)]));
  // A video with scenes is as long as they add up to: the soundtrack is made again for that length.
  const soundFor = (args, ws, format, note, signal) => async (d) => { const r = await soundtrack(args, ws, d, format, signal); note.text = r.soundNote; return r.audio; };
  // A video's size: ratio ("9:16") or width/height (default 1280×720), within what the encoder takes.
  const videoSize = (args) => { const s = shapeArgs(args, 'video'); return { width: Math.max(16, Math.min(3840, Math.round(s.width || 1280))), height: Math.max(16, Math.min(3840, Math.round(s.height || 720))) }; };
  const checkTimes = (args) => [].concat(args.check_at ?? []).map(Number).filter(Number.isFinite);
  const soundPart = (r) => (r.audioCodec && r.audioCodec !== 'none' ? ` with ${codecName(r.audioCodec)} sound` : '');
  // What the contact sheet shows, and for a film, its timeline.
  const sheetNote = (r, check) => (r.film
    ? `
Timeline: ${(r.timeline || []).join('; ')}.
The picture is a contact sheet of 9 labelled moments: the start, the end, the middle of each transition, effects and camera hits (and any check_at times). ${check}`
    : `
The picture is a contact sheet: 9 frames from start to end, left to right, top to bottom. ${check}`);

  async function create_video(args = {}, ws, ctx = {}) {
    const R = await renderHost();
    const mode = args.html ? 'html' : 'canvas';
    if (mode === 'canvas' && !(typeof args.code === 'string' && args.code.trim())) throw new Error('create_video needs code (a canvas scene: function draw(ctx, t, info) { ... }) or html (an animated page, with css).');
    const format = ['mp4', 'webm', 'gif'].includes(String(args.format || '').toLowerCase()) ? String(args.format).toLowerCase() : (/\.(webm|gif)$/i.exec(String(args.path || ''))?.[1]?.toLowerCase() || 'mp4');
    const duration = Math.max(0.1, Math.min(120, Number(args.duration) || 5));
    const { audio, soundNote } = await soundtrack(args, ws, duration, format, ctx.signal);
    const note = { text: soundNote };
    const assets = assetFiles(args, ws);
    const t0 = Date.now();
    const r = await R.renderVideo({
      audioFor: soundFor(args, ws, format, note, ctx.signal), checkAt: checkTimes(args), durationGiven: args.duration != null,
      mode, code: args.code, html: args.html, css: args.css,
      ...videoSize(args), // ratio: "9:16" sets the size (public/mediaratio.js)
      fps: Math.max(1, Math.min(60, Math.round(Number(args.fps) || (format === 'gif' ? 15 : 30)))), duration, format,
      audio, libs: list(args.libs), assets, signal: ctx.signal,
      onProgress: ctx.onChunk ? (p) => { if (p?.frame && p.frame % 30 === 0) ctx.onChunk(`frame ${p.frame}/${p.frames}\n`); } : undefined,
    });
    const w = await write(ctx, target(args, ws, { name: args.name || 'video', ext: r.ext || format, sub: 'videos' }), r.bytes);
    return {
      text: `Saved ${w.file} (${r.width}×${r.height}${shapeTag(r.width, r.height)}, ${r.duration} s at ${Math.round(r.frames / r.duration)} fps, ${r.frames} frames, ${format === 'gif' ? 'GIF' : codecName(r.videoCodec)}${soundPart(r)}, ${KB(w.size)}; made in ${((Date.now() - t0) / 1000).toFixed(1)} s).${note.text}${sheetNote(r, r.film ? 'Check each transition reads, the camera moves land where you meant, and the last frame is how it should end.' : 'Check the motion reads, nothing is cut off, and the last frame is how it should end.')}${checkNote(r.checks, mode === 'html' ? 'make it a canvas scene (code with draw(ctx, t, info)), where every frame is drawn from t.' : 'make it simpler (fewer layers, no ctx.filter on every frame), or an html page with CSS animations.')}${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
      meta: { ...(r.sheet ? { image: dataUrl('image/png', r.sheet) } : {}), media: [card('video', w, { width: r.width, height: r.height, duration: r.duration })] },
    };
  }

  async function create_3d(args = {}, ws, ctx = {}) {
    if (!(typeof args.code === 'string' && args.code.trim())) throw new Error('create_3d needs code: a Three.js scene, with function setup(info) { ... } that builds it and, to move, function update(t, info) { ... }.');
    const R = await renderHost();
    const { format, kind } = format3d(args);
    const assets = assetFiles(args, ws);
    const t0 = Date.now();
    const took = () => `made in ${((Date.now() - t0) / 1000).toFixed(1)} s`;
    const statLine = (st) => (st ? `${st.meshes} mesh${st.meshes === 1 ? '' : 'es'}, ${st.triangles.toLocaleString('en-US')} triangles, ${st.lights} light${st.lights === 1 ? '' : 's'}${st.shadows ? ', shadows on' : ''}` : '');
    const tail = (r) => (problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : '');
    const rawTime = Number(args.time);
    const base = { code: args.code, format, background: args.background || '', assets, time: Number.isFinite(rawTime) ? Math.max(0, rawTime) : 0, signal: ctx.signal };

    if (kind === 'video') {
      const duration = Math.max(0.1, Math.min(120, Number(args.duration) || 5));
      const { audio, soundNote } = await soundtrack(args, ws, duration, format, ctx.signal);
      const note = { text: soundNote };
      const r = await R.render3d({
        ...base, kind, audioFor: soundFor(args, ws, format, note, ctx.signal), checkAt: checkTimes(args), durationGiven: args.duration != null,
        ...videoSize(args),
        fps: Math.max(1, Math.min(60, Math.round(Number(args.fps) || (format === 'gif' ? 15 : 30)))), duration, audio,
        onProgress: ctx.onChunk ? (p) => { if (p?.frame && p.frame % 30 === 0) ctx.onChunk(`frame ${p.frame}/${p.frames}\n`); } : undefined,
      });
      const w = await write(ctx, target(args, ws, { name: args.name || 'scene', ext: r.ext || format, sub: 'videos' }), r.bytes);
      return {
        text: `Saved ${w.file} (${r.width}×${r.height}${shapeTag(r.width, r.height)}, ${r.duration} s at ${Math.round(r.frames / r.duration)} fps, ${r.frames} frames, ${format === 'gif' ? 'GIF' : codecName(r.videoCodec)}${soundPart(r)}, ${KB(w.size)}; ${r.stats ? `${statLine(r.stats)}; ` : ''}${took()}).${note.text}${sheetNote(r, 'Check the motion reads, the subject stays in frame and lit, and the last frame is how it should end.')}${checkNote(r.checks, 'start from info.kit.studio() and info.kit.frame(object), then add the motion back one part at a time.')}${tail(r)}`,
        meta: { ...(r.sheet ? { image: dataUrl('image/png', r.sheet) } : {}), media: [card('video', w, { width: r.width, height: r.height, duration: r.duration })] },
      };
    }

    if (kind === 'model') {
      const r = await R.render3d({ ...base, kind });
      const w = await write(ctx, target(args, ws, { name: args.name || 'model', ext: format, sub: 'models' }), r.bytes);
      const views = await write(ctx, w.file.replace(/\.[a-z0-9]+$/i, '') + '.views.png', r.sheet);
      const [x, y, z] = r.size || [];
      const kinds = { glb: 'glTF binary (.glb: shapes, colours, materials, textures' + (format === 'glb' && r.animations?.length ? ` and ${r.animations.length} animation${r.animations.length === 1 ? '' : 's'}: ${r.animations.join(', ')}` : '') + '; opens in Blender, Windows 3D Viewer, game engines and web pages)', stl: 'STL (.stl: the shape only, for 3D printing; one unit is usually read as 1 mm, so scale the scene to the size in mm)', obj: 'OBJ (.obj: the shapes, without materials)' };
      return {
        text: `Saved the 3D model ${w.file} (${kinds[format]}, ${KB(w.size)}; ${statLine(r.stats).replace(/, \d+ lights?|, shadows on/g, '')}; ${x} × ${y} × ${z} units wide × tall × deep; ${took()}), and a picture of it from four sides, ${views.file}.\nThe picture shows it from the front, the side, the back and above. Check it is whole and in one piece from every side (nothing floating, no gaps, nothing inside out).${tail(r)}`,
        meta: { image: dataUrl('image/png', r.sheet), media: [card('model', w, { preview: views.file, size3d: r.size }), card('image', views, { width: 1024, height: 1024 })] },
      };
    }

    const shape = shapeArgs(args, 'image');
    const width = Math.max(16, Math.min(4096, Math.round(shape.width || 1024)));
    const height = Math.max(16, Math.min(4096, Math.round(shape.height || (shape.width ? width : 1024))));
    const qRaw3 = Number(args.quality);
    const quality = args.quality != null && Number.isFinite(qRaw3) ? Math.max(0.1, Math.min(1, qRaw3 > 1 ? qRaw3 / 100 : qRaw3)) : undefined;
    const r = await R.render3d({ ...base, kind, width, height, quality, supersample: args.supersample });
    const w = await write(ctx, target(args, ws, { name: args.name || 'scene', ext: format === 'jpeg' ? 'jpg' : format, sub: 'images' }), r.bytes);
    const see = r.bytes.length <= MAX_INLINE;
    return {
      text: `Saved ${w.file} (${r.width}×${r.height}${shapeTag(r.width, r.height)} ${format.toUpperCase()}, ${KB(w.size)}; ${statLine(r.stats)}; ${took()}).${see ? ' The picture comes with this result: look at it before you call it done (the subject framed and lit, nothing cut off, not too dark or blown out).' : ' It is too big to send back here: look at it with look_at_image.'}${checkNote(r.checks, 'start from info.kit.studio() and info.kit.frame(object), then add the rest back one part at a time.')}${tail(r)}`,
      meta: { ...(see ? { image: dataUrl(r.mime, r.bytes) } : {}), media: [card('image', w, { width: r.width, height: r.height })] },
    };
  }

  // A file with a name of our own that never replaces one (make_qr: lib/tools/small.js)
  const saveMade = async ({ path: want, name, ext, width, height }, bytes, ws, ctx) => { const w = await write(ctx, target({ path: want }, ws, { name, ext, sub: 'images' }), bytes); return card('image', w, { width, height }); };
  return { create_image, create_sound, create_video, create_3d, ...smallTools({ saveMade }) };
}
