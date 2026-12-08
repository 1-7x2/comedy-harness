// Media made with code, for every model in Comedy Harness (cloud and local, every mode, helpers and the CLI):
//   create_image  SVG or HTML+CSS -> PNG / JPEG / WebP, or a Windows .ico icon set (with its 256 px PNG): app icons,
//                 logos, banners, charts, diagrams (renderhost.js renders them in a fenced headless Edge, offline);
//   create_sound  a sound described as data -> .wav (sound/: effects, instruments, songs, sequences, effects chains,
//                 ported from 4P Studio's engine), or a tiny ComedySound .js module that plays them inside an app;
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
import { outputRoot, kindFolder, placeOutput, kindOf } from '../workfolders.js';
import { shapeArgs, nearestRatio } from '../../public/mediaratio.js';

export const MEDIA_TOOLS = new Set(['create_image', 'create_sound', 'create_video', 'create_3d']);
export const MEDIA_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', svg: 'image/svg+xml', wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', glb: 'model/gltf-binary', stl: 'model/stl', obj: 'model/obj' };
// create_3d: what each format makes.
const KIND_3D = { png: 'picture', jpeg: 'picture', jpg: 'picture', webp: 'picture', mp4: 'video', webm: 'video', gif: 'video', glb: 'model', stl: 'model', obj: 'model' };
// The format create_3d makes: the one asked for, else the path's extension, else a video when a duration is given.
export function format3d(args = {}) {
  const asked = String(args.format || '').toLowerCase().replace(/^\./, '').replace(/^gltf$/, 'glb');
  if (asked && !KIND_3D[asked]) throw new Error(`create_3d cannot make "${args.format}": use png, jpeg or webp (a picture), mp4, webm or gif (a video), or glb, stl or obj (a 3D model file).`);
  const ext = /\.([a-z0-9]+)$/i.exec(String(args.path || ''))?.[1]?.toLowerCase().replace(/^gltf$/, 'glb');
  const format = (asked || (ext && KIND_3D[ext] ? ext : '') || (Number(args.duration) > 0 ? 'mp4' : 'png')).replace(/^jpg$/, 'jpeg');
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
// mediaGen (optional): { getSettings, resolveTarget, isOnline, fetchImpl, downloadFetchImpl, imageOpts, videoOpts }
// for optional AI image/video generation (lib/media/aigen.js); off by default.
export function mediaTools({ resolveIn, before = async () => {}, after = async () => {}, register = () => {}, mediaGen = null } = {}) {
  let render = null; let sound = null; let png = null; let aiGen = null;
  const renderHost = async () => (render ||= await import('./renderhost.js'));
  const soundEngine = async () => (sound ||= await import('./sound/index.js'));
  const pngLib = async () => (png ||= await import('./png.js'));
  const aiGenMod = async () => (aiGen ||= await import('./aigen.js'));

  async function resolveAiGen(kind, ws, ctx) {
    if (!mediaGen?.getSettings) return { ok: false, reason: 'off' };
    const A = await aiGenMod();
    const settings = mediaGen.getSettings();
    const cfg = A.normalizeMediaGen(settings?.mediaGen)[kind];
    if (!cfg || cfg.provider === 'off') return { ok: false, reason: 'off' };
    const online = typeof mediaGen.isOnline === 'function' ? mediaGen.isOnline(ws, ctx) : ctx?.online !== false;
    if (!online) return { ok: false, reason: 'offline', provider: cfg.provider };
    const target = typeof mediaGen.resolveTarget === 'function' ? mediaGen.resolveTarget(cfg.provider) : null;
    if (!target || target.error) {
      return { ok: false, reason: 'target', provider: cfg.provider, error: target?.error || `No API key configured for ${cfg.provider}.` };
    }
    if (!target.key && !target.fetch) {
      return { ok: false, reason: 'no-key', provider: cfg.provider, error: `No API key configured for ${cfg.provider}.` };
    }
    return { ok: true, A, provider: cfg.provider, model: cfg.model, target };
  }

  // The file to write: the path asked for (in the working folder, or a full path), or a new name in media/ (or in
  // Documents\Comedy Harness with no folder). A name of our own never replaces a file that is there.
  function target(args, ws, { name, ext, sub }) {
    const want = String(args.path || '').trim();
    const base = ws ? null : defaultMediaFolder();
    if (want) {
      let file = ws ? resolveIn(ws, want) : path.isAbsolute(want) ? want : path.join(base, want);
      if (!path.extname(file)) file += `.${ext}`;
      return placeOutput(file); // in the Comedy Harness folder: its kind folder
    }
    // A picture named like a sprite sheet ("hero-sprites", "tileset") goes in Spritesheets, the rest in Images.
    const dir = ws ? resolveIn(ws, `media/${sub}`) : kindFolder(sub === 'images' && kindOf(`${name || ''}.png`) === 'Spritesheets' ? 'spritesheets' : sub);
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

  async function create_image(args = {}, ws, ctx = {}) {
    const svg = typeof args.svg === 'string' && args.svg.trim() ? args.svg : '';
    const html = typeof args.html === 'string' && args.html.trim() ? args.html : '';
    const prompt = typeof args.prompt === 'string' && args.prompt.trim() ? args.prompt.trim() : '';
    if (prompt && !svg && !html) {
      if (args.icon === true || /\.ico$/i.test(String(args.path || ''))) {
        throw new Error('Icon sets (.ico) require svg or html (not prompt) so every size stays crisp. Retry create_image with svg or html.');
      }
      const ai = await resolveAiGen('image', ws, ctx);
      if (!ai.ok) {
        const why = ai.reason === 'offline'
          ? 'Offline mode: AI image generation is unavailable while offline.'
          : ai.reason === 'off'
            ? 'AI image generation is turned off in Settings.'
            : ai.error || 'AI image generation is unavailable.';
        throw new Error(`${why} Retry create_image using svg or html (the built-in offline studio) instead.`);
      }
      let r;
      try {
        r = await ai.A.generateImage({
          provider: ai.provider,
          model: ai.model,
          prompt,
          args,
          target: ai.target,
          signal: ctx.signal,
          fetchImpl: mediaGen.fetchImpl,
          downloadFetchImpl: mediaGen.downloadFetchImpl,
          ...(mediaGen.imageOpts || {}),
        });
      } catch (e) {
        if (ai.A.isAbortError(e, ctx.signal)) throw e;
        const msg = ai.A.sanitizeErrorMessage(e?.message || e, ai.target.key);
        throw new Error(`AI image generation failed (${ai.provider}): ${msg} Retry create_image with svg or html (the built-in studio) instead.`);
      }
      const ext = r.ext || 'png';
      const w = await write(ctx, target(args, ws, { name: args.name || 'image', ext, sub: 'images' }), r.bytes);
      const see = r.bytes.length <= MAX_INLINE;
      const dims = r.width && r.height ? `${r.width}×${r.height}${shapeTag(r.width, r.height)} ` : '';
      const fmtLabel = (r.mime.split('/')[1] || ext).toUpperCase();
      return {
        text: `Saved ${w.file} (${dims}${fmtLabel}, ${KB(w.size)}; generated with ${r.provider}/${r.model}).${see ? ' The picture comes with this result: look at it before you call it done.' : ' It is too big to send back here: look at it with look_at_image.'}`,
        meta: {
          ...(see ? { image: dataUrl(r.mime, r.bytes) } : {}),
          media: [card('image', w, { mime: r.mime, ...(r.width && r.height ? { width: r.width, height: r.height } : {}) })],
        },
      };
    }
    if (!svg === !html) {
      if (!svg && !html && mediaGen?.getSettings) {
        const ai = await resolveAiGen('image', ws, ctx);
        if (ai.ok) throw new Error('create_image needs prompt (to generate with AI), svg (an <svg> document), or html (a page, with css).');
      }
      throw new Error('create_image needs svg (an <svg> document) or html (a page, with css), not both.');
    }
    const R = await renderHost();
    const libs = list(args.libs);
    if (args.icon === true || /\.ico$/i.test(String(args.path || ''))) {
      const sizes = list(args.sizes).map(Number).filter((n) => n >= 8 && n <= 256);
      const r = await R.renderIcon({ ...(svg ? { svg } : { html, css: args.css }), sizes: sizes.length ? sizes : undefined, libs, signal: ctx.signal });
      const ico = await write(ctx, target({ ...args, path: args.path ? String(args.path).replace(/\.[a-z0-9]+$/i, '') + '.ico' : '' }, ws, { name: args.name || 'icon', ext: 'ico', sub: 'icons' }), r.ico);
      const big = r.pngs.reduce((a, p) => (p.size > a.size ? p : a), r.pngs[0]);
      const pngFile = await write(ctx, ico.file.replace(/\.ico$/i, '.png'), big.bytes);
      return {
        text: `Saved the icon ${ico.file} (${r.pngs.map((p) => p.size).join(', ')} px in one .ico, ${KB(ico.size)}) and its ${big.size} px PNG ${pngFile.file} (${KB(pngFile.size)}), for Electron, a web app's favicon or a shortcut. The ${big.size} px picture comes with this result: check it, and that it still reads at 16 px (simple shapes, strong contrast).${checkNote(r.checks, svg ? 'redo it as html with css, or with fewer, bolder svg shapes.' : 'redo it as an svg with a few bold shapes.')}${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
        meta: { image: dataUrl('image/png', big.bytes), media: [card('image', ico, { width: big.size, height: big.size, preview: pngFile.file }), card('image', pngFile, { width: big.size, height: big.size })] },
      };
    }
    const format = ['png', 'jpeg', 'jpg', 'webp'].includes(String(args.format || '').toLowerCase()) ? String(args.format).toLowerCase().replace('jpg', 'jpeg') : (/\.jpe?g$/i.test(String(args.path || '')) ? 'jpeg' : /\.webp$/i.test(String(args.path || '')) ? 'webp' : 'png');
    const shape = shapeArgs(args, 'image'); // ratio: "16:9" sets the size (public/mediaratio.js)
    const width = Math.max(1, Math.min(4096, Math.round(shape.width || 1024)));
    const height = Math.max(1, Math.min(4096, Math.round(shape.height || (svg ? width : 1024))));
    const scale = Math.max(0.25, Math.min(4, Number(args.scale) || 1));
    const r = await R.renderImage({ ...(svg ? { svg } : { html, css: args.css }), width, height, scale, background: args.background || (format === 'jpeg' ? '#ffffff' : 'transparent'), format, quality: args.quality != null ? Math.max(0.1, Math.min(1, Number(args.quality) > 1 ? Number(args.quality) / 100 : Number(args.quality))) : undefined, libs, signal: ctx.signal });
    const w = await write(ctx, target(args, ws, { name: args.name || 'image', ext: format === 'jpeg' ? 'jpg' : format, sub: 'images' }), r.bytes);
    const see = r.bytes.length <= MAX_INLINE;
    return {
      text: `Saved ${w.file} (${r.width}×${r.height}${shapeTag(r.width, r.height)} ${format.toUpperCase()}, ${KB(w.size)}).${see ? ' The picture comes with this result: look at it before you call it done (cut-off text, overlaps, contrast, centring).' : ' It is too big to send back here: look at it with look_at_image.'}${checkNote(r.checks, svg ? 'redo it as html with css (layered CSS gradients, box-shadow, filter: blur(), real text layout), keeping inline svg only for exact shapes.' : 'redo it as an svg (exact shapes and paths), or make the page simpler.')}${problems(r.warnings, r.consoleErrors) ? `\n${problems(r.warnings, r.consoleErrors)}` : ''}`,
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

  // A video's soundtrack: a sound spec made for it (sound), or a .wav file (audio). A GIF has none.
  async function soundtrack(args, ws, duration, format) {
    if (format === 'gif') return { audio: null, soundNote: '' };
    const spec = asObject(args.sound, 'sound');
    if (spec) {
      const S = await soundEngine();
      const r = S.renderSound({ duration, ...spec });
      return { audio: { left: r.left, right: r.right, sampleRate: r.sampleRate }, soundNote: ` Soundtrack: ${S.describeSound(S.analyzeSound(r))}` };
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
  const soundFor = (args, ws, format, note) => async (d) => { const r = await soundtrack(args, ws, d, format); note.text = r.soundNote; return r.audio; };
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
    const code = typeof args.code === 'string' && args.code.trim() ? args.code : '';
    const html = typeof args.html === 'string' && args.html.trim() ? args.html : '';
    const prompt = typeof args.prompt === 'string' && args.prompt.trim() ? args.prompt.trim() : '';
    if (prompt && !code && !html) {
      const ai = await resolveAiGen('video', ws, ctx);
      if (!ai.ok) {
        const why = ai.reason === 'offline'
          ? 'Offline mode: AI video generation is unavailable while offline.'
          : ai.reason === 'off'
            ? 'AI video generation is turned off in Settings.'
            : ai.error || 'AI video generation is unavailable.';
        throw new Error(`${why} Retry create_video using code (a canvas scene) or html (the built-in offline studio) instead.`);
      }
      const t0 = Date.now();
      let r;
      try {
        r = await ai.A.generateVideo({
          provider: ai.provider,
          model: ai.model,
          prompt,
          args,
          target: ai.target,
          signal: ctx.signal,
          onProgress: ctx.onChunk ? (line) => ctx.onChunk(`${line}\n`) : undefined,
          fetchImpl: mediaGen.fetchImpl,
          ...(mediaGen.videoOpts || {}),
        });
      } catch (e) {
        if (ai.A.isAbortError(e, ctx.signal)) throw e;
        const msg = ai.A.sanitizeErrorMessage(e?.message || e, ai.target.key);
        throw new Error(`AI video generation failed (${ai.provider}): ${msg} Retry create_video with code (a canvas scene) or html (the built-in studio) instead.`);
      }
      const ext = r.ext || 'mp4';
      const w = await write(ctx, target(args, ws, { name: args.name || 'video', ext, sub: 'videos' }), r.bytes);
      const dims = r.width && r.height ? `${r.width}×${r.height}${shapeTag(r.width, r.height)}, ` : '';
      const dur = r.duration ? `${r.duration} s, ` : '';
      return {
        text: `Saved ${w.file} (${dims}${dur}${ext.toUpperCase()}, ${KB(w.size)}; generated with ${r.provider}/${r.model} in ${((Date.now() - t0) / 1000).toFixed(1)} s).`,
        meta: {
          media: [card('video', w, { mime: r.mime, ...(r.width && r.height ? { width: r.width, height: r.height } : {}), ...(r.duration ? { duration: r.duration } : {}) })],
        },
      };
    }
    const mode = html ? 'html' : 'canvas';
    if (mode === 'canvas' && !code) {
      if (mediaGen?.getSettings) {
        const ai = await resolveAiGen('video', ws, ctx);
        if (ai.ok) throw new Error('create_video needs prompt (to generate with AI), code (a canvas scene: function draw(ctx, t, info) { ... }), or html (an animated page, with css).');
      }
      throw new Error('create_video needs code (a canvas scene: function draw(ctx, t, info) { ... }) or html (an animated page, with css).');
    }
    const R = await renderHost();
    const format = ['mp4', 'webm', 'gif'].includes(String(args.format || '').toLowerCase()) ? String(args.format).toLowerCase() : (/\.(webm|gif)$/i.exec(String(args.path || ''))?.[1]?.toLowerCase() || 'mp4');
    const duration = Math.max(0.1, Math.min(120, Number(args.duration) || 5));
    const { audio, soundNote } = await soundtrack(args, ws, duration, format);
    const note = { text: soundNote };
    const assets = assetFiles(args, ws);
    const t0 = Date.now();
    const r = await R.renderVideo({
      audioFor: soundFor(args, ws, format, note), checkAt: checkTimes(args), durationGiven: args.duration != null,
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
    const base = { code: args.code, format, background: args.background || '', assets, time: Number(args.time) || 0, signal: ctx.signal };

    if (kind === 'video') {
      const duration = Math.max(0.1, Math.min(120, Number(args.duration) || 5));
      const { audio, soundNote } = await soundtrack(args, ws, duration, format);
      const note = { text: soundNote };
      const r = await R.render3d({
        ...base, kind, audioFor: soundFor(args, ws, format, note), checkAt: checkTimes(args), durationGiven: args.duration != null,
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
    const quality = args.quality != null ? Math.max(0.1, Math.min(1, Number(args.quality) > 1 ? Number(args.quality) / 100 : Number(args.quality))) : undefined;
    const r = await R.render3d({ ...base, kind, width, height, quality, supersample: args.supersample });
    const w = await write(ctx, target(args, ws, { name: args.name || 'scene', ext: format === 'jpeg' ? 'jpg' : format, sub: 'images' }), r.bytes);
    const see = r.bytes.length <= MAX_INLINE;
    return {
      text: `Saved ${w.file} (${r.width}×${r.height}${shapeTag(r.width, r.height)} ${format.toUpperCase()}, ${KB(w.size)}; ${statLine(r.stats)}; ${took()}).${see ? ' The picture comes with this result: look at it before you call it done (the subject framed and lit, nothing cut off, not too dark or blown out).' : ' It is too big to send back here: look at it with look_at_image.'}${checkNote(r.checks, 'start from info.kit.studio() and info.kit.frame(object), then add the rest back one part at a time.')}${tail(r)}`,
      meta: { ...(see ? { image: dataUrl(r.mime, r.bytes) } : {}), media: [card('image', w, { width: r.width, height: r.height })] },
    };
  }

  return { create_image, create_sound, create_video, create_3d };
}
