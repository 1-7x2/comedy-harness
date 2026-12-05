// Media made with code, for every model in Comedy Harness (cloud and local, every mode, helpers and the CLI):
//   create_image  SVG or HTML+CSS -> PNG / JPEG / WebP, or a Windows .ico icon set (with its 256 px PNG): app icons,
//                 logos, banners, charts, diagrams (renderhost.js renders them in a fenced headless Edge, offline);
//   create_sound  a sound described as data -> .wav (sound/: effects, instruments, songs, sequences, effects chains,
//                 ported from 4P Studio's engine), or a tiny ComedySound .js module that plays them inside an app;
//   create_video  a canvas scene (draw(ctx, t)) or an animated HTML page -> MP4 / WebM / GIF, with a soundtrack.
// Every result comes back to the model to check: the picture itself, a contact sheet of the video's frames, or the
// waveform and spectrogram of the sound with a description of it (length, loudness, pitch, brightness), so models that
// see check by eye and the others by the numbers. The chat shows each file as a card that previews or plays it.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const MEDIA_TOOLS = new Set(['create_image', 'create_sound', 'create_video']);
export const MEDIA_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', svg: 'image/svg+xml', wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm' };
const KB = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const slug = (s, d) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || d;
const dataUrl = (mime, buf) => `data:${mime};base64,${Buffer.from(buf).toString('base64')}`;
const MAX_INLINE = 6 * 1024 * 1024; // a picture bigger than this is not sent back to the model as is
// "avc1.640028" -> "H.264": the codec's everyday name.
const codecName = (c) => { const s = String(c || '').toLowerCase(); return s.startsWith('avc1') ? 'H.264' : s.startsWith('vp09') || s === 'vp9' ? 'VP9' : s.startsWith('vp8') ? 'VP8' : s.startsWith('mp4a') ? 'AAC' : s === 'opus' ? 'Opus' : s.toUpperCase(); };

// Where files go with no working folder: Documents\Comedy Harness.
export function defaultMediaFolder() {
  return path.join(os.homedir(), 'Documents', 'Comedy Harness');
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
  let render = null; let sound = null; let png = null;
  const renderHost = async () => (render ||= await import('./renderhost.js'));
  const soundEngine = async () => (sound ||= await import('./sound/index.js'));
  const pngLib = async () => (png ||= await import('./png.js'));

  // The file to write: the path asked for (in the working folder, or a full path), or a new name in media/ (or in
  // Documents\Comedy Harness with no folder). A name of our own never replaces a file that is there.
  function target(args, ws, { name, ext, sub }) {
    const want = String(args.path || '').trim();
    const base = ws ? null : defaultMediaFolder();
    if (want) {
      let file = ws ? resolveIn(ws, want) : path.isAbsolute(want) ? want : path.join(base, want);
      if (!path.extname(file)) file += `.${ext}`;
      return file;
    }
    const dir = ws ? resolveIn(ws, `media/${sub}`) : path.join(base, sub);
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
  const card = (kind, w, extra = {}) => ({ kind, path: w.file, name: path.basename(w.file), mime: MEDIA_MIME[path.extname(w.file).slice(1).toLowerCase()] || 'application/octet-stream', size: w.size, ...extra });
  const problems = (warnings = [], errors = []) => [
    ...(warnings.length ? [`Warnings: ${warnings.slice(0, 8).join(' | ')}`] : []),
    ...(errors.length ? [`Errors in your code (fix them): ${errors.slice(0, 8).join(' | ')}`] : []),
  ].join('\n');

  async function create_image(args = {}, ws, ctx = {}) {
    const svg = typeof args.svg === 'string' && args.svg.trim() ? args.svg : '';
    const html = typeof args.html === 'string' && args.html.trim() ? args.html : '';
    if (!svg === !html) throw new Error('create_image needs svg (an <svg> document) or html (a page, with css), not both.');
    const R = await renderHost();
    const libs = list(args.libs);
    if (args.icon === true || /\.ico$/i.test(String(args.path || ''))) {
      const sizes = list(args.sizes).map(Number).filter((n) => n >= 8 && n <= 256);
      const r = await R.renderIcon({ ...(svg ? { svg } : { html, css: args.css }), sizes: sizes.length ? sizes : undefined, libs, signal: ctx.signal });
      const ico = await write(ctx, target({ ...args, path: args.path ? String(args.path).replace(/\.[a-z0-9]+$/i, '') + '.ico' : '' }, ws, { name: args.name || 'icon', ext: 'ico', sub: 'icons' }), r.ico);
      const big = r.pngs.reduce((a, p) => (p.size > a.size ? p : a), r.pngs[0]);
      const pngFile = await write(ctx, ico.file.replace(/\.ico$/i, '.png'), big.bytes);
      return {
        text: `Saved the icon ${ico.file} (${r.pngs.map((p) => p.size).join(', ')} px in one .ico, ${KB(ico.size)}) and its ${big.size} px PNG ${pngFile.file} (${KB(pngFile.size)}), for Electron, a web app's favicon or a shortcut. The ${big.size} px picture comes with this result: check it, and that it still reads at 16 px (simple shapes, strong contrast).${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
        meta: { image: dataUrl('image/png', big.bytes), media: [card('image', ico, { width: big.size, height: big.size, preview: pngFile.file }), card('image', pngFile, { width: big.size, height: big.size })] },
      };
    }
    const format = ['png', 'jpeg', 'jpg', 'webp'].includes(String(args.format || '').toLowerCase()) ? String(args.format).toLowerCase().replace('jpg', 'jpeg') : (/\.jpe?g$/i.test(String(args.path || '')) ? 'jpeg' : /\.webp$/i.test(String(args.path || '')) ? 'webp' : 'png');
    const width = Math.max(1, Math.min(4096, Math.round(Number(args.width) || 1024)));
    const height = Math.max(1, Math.min(4096, Math.round(Number(args.height) || (svg ? width : 1024))));
    const scale = Math.max(0.25, Math.min(4, Number(args.scale) || 1));
    const r = await R.renderImage({ ...(svg ? { svg } : { html, css: args.css }), width, height, scale, background: args.background || (format === 'jpeg' ? '#ffffff' : 'transparent'), format, quality: args.quality != null ? Math.max(0.1, Math.min(1, Number(args.quality) > 1 ? Number(args.quality) / 100 : Number(args.quality))) : undefined, libs, signal: ctx.signal });
    const w = await write(ctx, target(args, ws, { name: args.name || 'image', ext: format === 'jpeg' ? 'jpg' : format, sub: 'images' }), r.bytes);
    const see = r.bytes.length <= MAX_INLINE;
    return {
      text: `Saved ${w.file} (${r.width}×${r.height} ${format.toUpperCase()}, ${KB(w.size)}).${see ? ' The picture comes with this result: look at it before you call it done (cut-off text, overlaps, contrast, centring).' : ' It is too big to send back here: look at it with look_at_image.'}${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
      meta: { ...(see ? { image: dataUrl(r.mime, r.bytes) } : {}), media: [card('image', w, { width: r.width, height: r.height })] },
    };
  }

  // A sound spec from the arguments: spec (an object or JSON), or the shorthand preset (+ variation, pitch, seed).
  function soundSpec(args) {
    const spec = asObject(args.spec, 'spec');
    if (spec) return spec;
    if (args.preset) return { preset: String(args.preset), ...(args.variation != null ? { variation: Number(args.variation) } : {}), ...(args.pitch != null ? { pitch: Number(args.pitch) } : {}), ...(args.seed != null ? { seed: Number(args.seed) } : {}) };
    return null;
  }

  // list_presets: true (or "all") for the overview by name; a topic ("instruments", "recipes"...) for that one in full.
  function soundListTopic(list, preset) {
    if (list === true || list === 'true' || list === 'all' || String(preset || '') === 'list') return 'all';
    const t = String(list ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!t || t === 'false') return null;
    const topics = { sfx: 'sfx', effects: 'sfx', presets: 'sfx', instruments: 'instruments', instrument: 'instruments', spaces: 'spaces', space: 'spaces', rooms: 'spaces', materials: 'materials', material: 'materials', characters: 'characters', character: 'characters', recipes: 'recipes', recipe: 'recipes', articulations: 'articulations', tunings: 'tunings' };
    return topics[t] || 'all';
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
    if (p[topic]) return `${topic[0].toUpperCase()}${topic.slice(1)}:\n${p[topic].map(line).join('\n')}`;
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
    if (listing) return { text: soundCatalogText(S.listPresets(), listing) };
    // An app's sounds as one small module: the app makes them itself when they play (no audio files to ship).
    const sounds = asObject(args.sounds, 'sounds');
    if (args.format === 'module' || sounds) {
      const set = sounds || (soundSpec(args) ? { [slug(args.name, 'sound')]: soundSpec(args) } : null);
      if (!set || !Object.keys(set).length) throw new Error('A module needs sounds: {"name": spec, ...} (or one spec with name).');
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
    if (!spec) throw new Error('create_sound needs spec (the sound as data) or preset (a ready-made effect: list_presets: true lists them).');
    const r = S.renderSound(spec);
    const bits = [16, 24, 32].includes(Number(args.bits)) ? Number(args.bits) : 16;
    const wav = S.encodeWav(r, { bits, float: bits === 32 });
    const w = await write(ctx, target(args, ws, { name: args.name || spec.preset || 'sound', ext: 'wav', sub: 'sounds' }), Buffer.from(wav.buffer ? new Uint8Array(wav.buffer, wav.byteOffset, wav.byteLength) : wav));
    const description = S.describeSound(S.analyzeSound(r));
    const img = S.drawSoundImage(r, { width: 800, height: 300 });
    const P = await pngLib();
    const pic = P.encodePng({ width: img.width, height: img.height, data: img.data });
    return {
      text: `Saved ${w.file} (${r.duration.toFixed(2)} s, ${r.sampleRate} Hz stereo, ${bits}-bit WAV, ${KB(w.size)}).\nWhat it sounds like, measured: ${description}\nThe picture is its waveform (top) and spectrogram (bottom: low pitches at the bottom, brighter = louder). Check the numbers match what you meant (length, where it is loudest, how bright).${problems(r.warnings) ? `\n${problems(r.warnings)}` : ''}`,
      meta: { image: dataUrl('image/png', pic), media: [card('audio', w, { duration: r.duration })] },
    };
  }

  async function create_video(args = {}, ws, ctx = {}) {
    const R = await renderHost();
    const mode = args.html ? 'html' : 'canvas';
    if (mode === 'canvas' && !(typeof args.code === 'string' && args.code.trim())) throw new Error('create_video needs code (a canvas scene: function draw(ctx, t, info) { ... }) or html (an animated page, with css).');
    const format = ['mp4', 'webm', 'gif'].includes(String(args.format || '').toLowerCase()) ? String(args.format).toLowerCase() : (/\.(webm|gif)$/i.exec(String(args.path || ''))?.[1]?.toLowerCase() || 'mp4');
    const duration = Math.max(0.1, Math.min(120, Number(args.duration) || 5));
    // The soundtrack: a sound spec made for this video, or a .wav file.
    let audio = null; let soundNote = '';
    const spec = asObject(args.sound, 'sound');
    if (spec && format !== 'gif') {
      const S = await soundEngine();
      const r = S.renderSound({ duration, ...spec });
      audio = { left: r.left, right: r.right, sampleRate: r.sampleRate };
      soundNote = ` Soundtrack: ${S.describeSound(S.analyzeSound(r))}`;
    } else if (args.audio && format !== 'gif') {
      const S = await soundEngine();
      const file = ws ? resolveIn(ws, String(args.audio)) : String(args.audio);
      const d = S.decodeWav(await fsp.readFile(file));
      audio = { left: d.left, right: d.right, sampleRate: d.sampleRate };
      soundNote = ` Soundtrack: ${path.basename(file)}.`;
    }
    const assets = {};
    for (const [k, v] of Object.entries(asObject(args.assets, 'assets') || {})) assets[k] = ws ? resolveIn(ws, String(v)) : String(v);
    const t0 = Date.now();
    const r = await R.renderVideo({
      mode, code: args.code, html: args.html, css: args.css,
      width: Math.max(16, Math.min(3840, Math.round(Number(args.width) || 1280))), height: Math.max(16, Math.min(2160, Math.round(Number(args.height) || 720))),
      fps: Math.max(1, Math.min(60, Math.round(Number(args.fps) || (format === 'gif' ? 15 : 30)))), duration, format,
      audio, libs: list(args.libs), assets, signal: ctx.signal,
      onProgress: ctx.onChunk ? (p) => { if (p?.frame && p.frame % 30 === 0) ctx.onChunk(`frame ${p.frame}/${p.frames}\n`); } : undefined,
    });
    const w = await write(ctx, target(args, ws, { name: args.name || 'video', ext: r.ext || format, sub: 'videos' }), r.bytes);
    return {
      text: `Saved ${w.file} (${r.width}×${r.height}, ${r.duration} s at ${Math.round(r.frames / r.duration)} fps, ${r.frames} frames, ${format === 'gif' ? 'GIF' : codecName(r.videoCodec)}${r.audioCodec ? ` with ${codecName(r.audioCodec)} sound` : ''}, ${KB(w.size)}; made in ${((Date.now() - t0) / 1000).toFixed(1)} s).${soundNote}\nThe picture is a contact sheet: 9 frames from start to end, left to right, top to bottom. Check the motion reads, nothing is cut off, and the last frame is how it should end.${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
      meta: { ...(r.sheet ? { image: dataUrl('image/png', r.sheet) } : {}), media: [card('video', w, { width: r.width, height: r.height, duration: r.duration })] },
    };
  }

  return { create_image, create_sound, create_video };
}
