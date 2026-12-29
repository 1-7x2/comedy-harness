// edit_media: the user's own sound and video cut, joined, made smaller, converted, with FFmpeg (lib/media/ffmpeg.js). The
// original is never touched: the result is always a new file.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { findFfmpeg, installFfmpeg, readInfo, runFfmpeg } from '../media/ffmpeg.js';
import { placeOutput } from '../workfolders.js';

const AUDIO = { mp3: ['-c:a', 'libmp3lame', '-q:a', '2'], m4a: ['-c:a', 'aac', '-b:a', '192k'], aac: ['-c:a', 'aac', '-b:a', '192k'], wav: ['-c:a', 'pcm_s16le'], flac: ['-c:a', 'flac'], ogg: ['-c:a', 'libvorbis', '-q:a', '5'], opus: ['-c:a', 'libopus', '-b:a', '128k'] };
const X264 = (crf) => ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k']; const VP9 = (crf) => ['-c:v', 'libvpx-vp9', '-row-mt', '1', '-cpu-used', '4', '-deadline', 'good', '-crf', String(crf), '-b:v', '0', '-c:a', 'libopus', '-b:a', '128k'];
const VIDEO = { mp4: (q) => [...X264(q), '-movflags', '+faststart'], mov: (q) => [...X264(q), '-movflags', '+faststart'], mkv: X264, webm: (q) => VP9(q + 11) };
// Only real media is opened (by what the file holds, not its name): a playlist would make FFmpeg open other addresses.
const SAFE_IN = ['-protocol_whitelist', 'file,pipe', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,flv,asf,mpeg,mpegts,mpegvideo,h264,hevc,ogg,mp3,wav,w64,aac,ac3,eac3,flac,aiff,caf,amr,ape,wv,gif,dv,rm,au,png_pipe,jpeg_pipe,image2'];
const READS = /\.(mp4|m4v|mov|mkv|webm|avi|flv|wmv|asf|mpe?g|m2ts|mts|ts|3gp|3g2|ogv|gif|mp3|m4a|m4b|aac|wav|flac|ogg|oga|opus|wma|aiff?|amr|ape|wv|caf|ac3|au)$/i;
const ACTIONS = ['info', 'cut', 'join', 'compress', 'convert', 'audio', 'mute', 'picture'];
const ALIAS = { trim: 'cut', clip: 'cut', concat: 'join', merge: 'join', shrink: 'compress', smaller: 'compress', resize: 'compress', extract_audio: 'audio', sound: 'audio', frame: 'picture', thumbnail: 'picture', remove_audio: 'mute', probe: 'info' };
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const ext = (f) => path.extname(f).slice(1).toLowerCase();

// "83", "1:23", "00:01:23.5", "1m20s" -> seconds.
export function seconds(v, what) {
  if (v === undefined || v === null || v === '') return null; const s = String(v).trim().toLowerCase(); let n = NaN;
  if (/^\d+(\.\d+)?s?$/.test(s)) n = parseFloat(s); else if (/^(\d+:)?\d{1,2}:\d{1,2}(\.\d+)?$/.test(s)) n = s.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  else { const m = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|r)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?)?)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?)?$/.exec(s); if (m && s) n = Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0); }
  if (!Number.isFinite(n)) throw new Error(`${what} "${v}" is not a time. Write seconds (83.5), "1:23" or "1m 23s".`); return n;
}
export const clock = (s) => { const t = Math.round(s * 10) / 10; const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const r = (t % 60).toFixed(t % 1 ? 1 : 0).padStart(t % 1 ? 4 : 2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`; };
const about = (i) => [i.seconds ? clock(i.seconds) : '', i.video ? `video ${i.video.width}×${i.video.height}${i.video.fps ? `, ${Math.round(i.video.fps * 100) / 100} pictures a second` : ''} (${i.video.codec})` : '', i.audio ? `sound ${i.audio.channels || ''}${i.audio.hz ? ` ${i.audio.hz / 1000} kHz` : ''} (${i.audio.codec})${i.audio.tracks > 1 ? `, ${i.audio.tracks} tracks` : ''}`.replace('  ', ' ') : i.video ? 'no sound' : ''].filter(Boolean).join(', ');
const reason = (err) => { const l = String(err).split('\n').map((x) => x.trim()).filter((x) => x && !/^(frame=|size=|Stream |Metadata|Duration|Input|Output|Press|handler|encoder|major_brand|minor|compatible|Side data)/i.test(x) && /error|invalid|no such|not |unknown|unable|cannot|fail|denied/i.test(x)); return (l.find((x) => !/conversion failed/i.test(x)) || l.pop() || 'no reason given').replace(/^\[[^\]]+\]\s*/, '').slice(0, 240); };

export function createEditMedia({ resolveIn, beforeChange = async () => {}, afterChange = async () => {}, markCreated = () => {}, register = () => {} }) {
  async function info(file, name, signal) {
    const r = await runFfmpeg([...SAFE_IN, '-i', file], { signal, timeout: 60000 }); const i = readInfo(r.err);
    if (!i.video && !i.audio) throw new Error(`${name} has no sound or video FFmpeg can read (${reason(r.err)}).`); return i;
  }
  async function edit_media(args = {}, ws, ctx) {
    const asked = String(args.action || '').trim().toLowerCase(); const action = ALIAS[asked] || asked; if (!ACTIONS.includes(action)) throw new Error(`action is one of: ${ACTIONS.join(', ')}.`);
    let given = args.sources ?? args.source ?? args.files; if (typeof given === 'string' && /^\s*\[/.test(given)) { try { given = JSON.parse(given); } catch { /* one name */ } }
    const names = (Array.isArray(given) ? given : [given]).map((x) => String(x ?? '').trim()).filter(Boolean); if (!names.length) throw new Error('source is required: the sound or video file (for join, a list of files in their order).');
    if (action === 'join' ? names.length < 2 : names.length > 1) throw new Error(action === 'join' ? 'join needs at least two files in source: ["a.mp4", "b.mp4"].' : `${action} takes one file at a time.`); if (names.length > 40) throw new Error('join takes at most 40 files at once.');
    const files = []; for (const n of names) { if (/^[a-z]+:\/\//i.test(n)) throw new Error('source is a file on this PC, not an address.'); const f = placeOutput(resolveIn(ws, n)); const st = await fsp.stat(f).catch(() => null); if (!st?.isFile()) throw new Error(`${n} is not there. find_files finds a file by name.`); if (!READS.test(f)) throw new Error(`${n} is not a sound or video file.${/\.(png|jpe?g|webp|bmp)$/i.test(f) ? ' For a picture use edit_image.' : ''}`); files.push({ n, f, st }); }
    if (!findFfmpeg()) await installFfmpeg({ signal: ctx?.signal }).catch((e) => { throw new Error(`FFmpeg couldn't be downloaded: ${/fetch failed/.test(e.message) ? 'no connection to the download server' : e.message}. Nothing was changed.`); }); // (the user said yes to the download: server.js approvalCtx)
    const signal = ctx?.signal; for (const x of files) x.i = await info(x.f, x.n, signal);
    if (action === 'info') return `${files[0].n}: ${about(files[0].i)}, ${size(files[0].st.size)}.`;
    const src = files[0]; const isVideo = !!src.i.video; const from = seconds(args.start ?? args.from, 'start') ?? 0; let to = seconds(args.end ?? args.to, 'end'); const len = seconds(args.duration, 'duration'); if (to === null && len !== null) to = from + len;
    if (src.i.seconds && from >= src.i.seconds) throw new Error(`start is ${clock(from)}, and ${src.n} is only ${clock(src.i.seconds)} long.`); if (to !== null && to <= from) throw new Error('end has to come after start.');
    if (action === 'cut' && !from && to === null) throw new Error('cut needs start, end or duration: the part to keep.');
    const range = action === 'picture' ? ['-ss', String(from)] : [...(from ? ['-ss', String(from)] : []), ...(to !== null ? ['-t', String(to - from)] : [])];
    // The kind of the new file: from path, from format, or the source's own.
    const wanted = String(args.path || '').trim(); let kind = String(args.format || ext(wanted) || '').toLowerCase().replace(/^\./, '');
    if (action === 'audio') { if (!src.i.audio) throw new Error(`${src.n} has no sound.`); kind ||= 'mp3'; } if (action === 'picture') { if (!isVideo) throw new Error(`${src.n} is sound only, so there is no picture in it.`); kind ||= 'png'; }
    if (action === 'mute' && !isVideo) throw new Error(`${src.n} is sound only: without it nothing would be left.`);
    const own = ext(src.f); kind ||= AUDIO[own] || VIDEO[own] ? own : isVideo ? 'mp4' : 'mp3'; if (kind === 'jpeg') kind = 'jpg'; if (kind === 'm4v') kind = 'mp4';
    const can = action === 'picture' ? ['png', 'jpg', 'webp'] : action === 'audio' || !files.every((x) => x.i.video) ? Object.keys(AUDIO) : [...Object.keys(VIDEO), 'gif', ...(action === 'mute' ? [] : Object.keys(AUDIO))];
    if (!can.includes(kind)) throw new Error(`${action} can't make a .${kind} of this. Possible: ${can.join(', ')}.`); if (action === 'convert' && kind === own && !args.format && !wanted) throw new Error('convert needs format (or a path with the new ending), for example "mp3" or "mp4".');
    const sound = !!AUDIO[kind]; const q = Number(args.quality); const crf = q >= 1 && q <= 100 ? Math.round(40 - q * 0.24) : action === 'compress' ? 28 : 20; const height = Math.round(Number(args.height)) || 0; const width = Math.round(Number(args.width)) || 0;
    if ((height && (height < 16 || height > 4320)) || (width && (width < 16 || width > 7680))) throw new Error('width and height are pixels, from 16 to 7680.');
    const scale = width || height ? `scale=${width || -2}:${height || -2}:flags=lanczos` : ''; const even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2'; const keep = to === null ? (src.i.seconds || 0) - from : Math.min(to, src.i.seconds || to) - from;
    // Where it goes: next to the source, never over another file.
    let out = wanted ? placeOutput(resolveIn(ws, wanted)) : path.join(path.dirname(src.f), `${path.basename(src.f, path.extname(src.f))}-${{ cut: 'cut', join: 'joined', compress: 'small', mute: 'muted', picture: 'picture', convert: '', audio: '' }[action]}`.replace(/-$/, ''));
    if (wanted && fs.existsSync(out) && fs.statSync(out).isDirectory()) out = path.join(out, path.basename(src.f, path.extname(src.f))); if (ext(out) !== kind) out = `${READS.test(out) || /\.(png|jpe?g|webp)$/i.test(out) ? out.slice(0, -path.extname(out).length) : out}.${kind}`;
    const stem = out.slice(0, -kind.length - 1); for (let n = 2; fs.existsSync(out); n++) out = `${stem}-${n}.${kind}`;
    const input = (x, pre = []) => [...pre, ...SAFE_IN, '-i', x.f]; let cmd; let passes = null; let note = '';
    const maxMb = Number(args.max_mb) || 0; const copyOk = action === 'cut' && kind === own && keep > 600 && !scale && !maxMb;
    if (action === 'picture') cmd = [...input(src, range), '-frames:v', '1', ...(scale ? ['-vf', scale] : []), ...(kind === 'jpg' ? ['-q:v', '2'] : [])];
    else if (action === 'join') {
      const video = !sound && files.every((x) => x.i.video); const W = width || Math.ceil((height ? (src.i.video.width * height) / src.i.video.height : src.i.video?.width || 0) / 2) * 2; const H = height || Math.ceil((width ? (src.i.video.height * width) / src.i.video.width : src.i.video?.height || 0) / 2) * 2; const fps = video ? Math.min(60, Math.round((src.i.video.fps || 30) * 100) / 100) : 0;
      if (!video && !files.every((x) => x.i.audio)) throw new Error('One of these files has no sound, so they can\'t be joined as sound.');
      const parts = files.map((x, k) => `${video ? `[${k}:v:0]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p[v${k}];` : ''}${x.i.audio ? `[${k}:a:0]aresample=48000,aformat=channel_layouts=stereo[a${k}];` : `anullsrc=r=48000:cl=stereo,atrim=0:${x.i.seconds || 1}[a${k}];`}`).join('');
      if (kind === 'gif') throw new Error('Join them as mp4 first, then convert that to gif.');
      cmd = [...files.flatMap((x) => input(x)), '-filter_complex', `${parts}${files.map((_, k) => `${video ? `[v${k}]` : ''}[a${k}]`).join('')}concat=n=${files.length}:v=${video ? 1 : 0}:a=1${video ? '[v]' : ''}[a]`, ...(video ? ['-map', '[v]'] : []), '-map', '[a]', ...(sound ? AUDIO[kind] : VIDEO[kind](crf))];
    } else if (kind === 'gif') { const fps = Math.max(1, Math.min(25, Number(args.fps) || 12)); cmd = [...input(src, range), '-filter_complex', `[0:v]fps=${fps},${scale || `scale='min(640,iw)':-2:flags=lanczos`},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, '-an']; }
    else if (sound) cmd = [...input(src, range), '-vn', '-map', '0:a:0', ...(action === 'compress' ? (kind === 'wav' || kind === 'flac' ? AUDIO[kind] : [AUDIO[kind][0], AUDIO[kind][1], '-b:a', maxMb && keep ? `${Math.max(24, Math.min(256, Math.floor((maxMb * 8000 * 0.96) / keep)))}k` : '96k']) : AUDIO[kind])];
    else if (copyOk) { cmd = [...input(src, range), '-map', '0', '-c', 'copy', '-avoid_negative_ts', 'make_zero']; note = ' The long part was copied as it is, so the cut sits on the nearest key picture, up to a few seconds early.'; }
    else {
      const map = ['-map', '0:v:0', ...(action === 'mute' ? ['-an'] : ['-map', '0:a:0?'])]; const vf = ['-vf', scale ? `${scale},${even}` : even];
      if (action === 'mute' && kind === own && !scale) cmd = [...input(src, range), '-map', '0:v', '-an', '-c:v', 'copy'];
      else if (maxMb && keep > 0) { // two rounds: the first measures, the second fits the size
        const sk = src.i.audio && action !== 'mute' ? 96 : 0; const vk = Math.floor((maxMb * 8000 * 0.95) / keep) - sk; if (vk < 40) throw new Error(`${maxMb} MB is too small for ${clock(keep)} of video. Cut it shorter, or allow at least ${Math.ceil(((40 + sk) * keep) / 7600)} MB.`);
        const small = scale || (vk < 700 && src.i.video.height > 480 ? 'scale=-2:480:flags=lanczos' : vk < 1800 && src.i.video.height > 720 ? 'scale=-2:720:flags=lanczos' : ''); const codec = kind === 'webm' ? ['-c:v', 'libvpx-vp9', '-row-mt', '1', '-cpu-used', '4'] : ['-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p'];
        const two = (n) => [...input(src, range), '-map', '0:v:0', '-vf', small ? `${small},${even}` : even, ...codec, '-b:v', `${vk}k`, '-pass', String(n)]; passes = [two(1), [...two(2), ...(sk ? ['-map', '0:a:0', '-c:a', kind === 'webm' ? 'libopus' : 'aac', '-b:a', `${sk}k`] : ['-an']), ...(kind === 'mp4' || kind === 'mov' ? ['-movflags', '+faststart'] : [])]];
      } else cmd = [...input(src, range), ...map, ...vf, ...VIDEO[kind](crf)];
    }
    await fsp.mkdir(path.dirname(out), { recursive: true }); await beforeChange(ctx, out);
    const tmp = `${stem}.part-${process.pid}-${Date.now()}.${kind}`; const log = `${tmp}.pass`; const limit = Math.min(3600, Math.max(60, Number(args.timeout_seconds) || 900)) * 1000; const started = Date.now(); let told = started;
    try {
      for (const c of passes ? [[...passes[0], '-passlogfile', log, '-an', '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null'], [...passes[1], '-passlogfile', log, '-y', tmp]] : [[...cmd, '-map_metadata', '-1', '-y', tmp]]) {
        const r = await runFfmpeg(c, { signal, timeout: Math.max(1000, limit - (Date.now() - started)), onTime: (t) => { if (Date.now() - told > 3000) { told = Date.now(); ctx?.onChunk?.(`${clock(t)} done\n`); } } });
        if (r.timedOut) throw new Error(`It took longer than ${Math.round(limit / 60000)} minutes and was stopped. Give timeout_seconds (up to 3600), a shorter part, or a smaller height.`); if (r.code !== 0) throw new Error(`FFmpeg could not do it: ${reason(r.err)}`);
      }
      const st = await fsp.stat(tmp).catch(() => null); if (!st?.size) throw new Error('FFmpeg made an empty file: is that part of the file really there?'); await fsp.rename(tmp, out);
    } finally { for (const f of [tmp, `${log}-0.log`, `${log}-0.log.mbtree`]) await fsp.rm(f, { force: true }).catch(() => {}); }
    await afterChange(ctx, out); markCreated(ctx?.sessionId, out); register(out); const bytes = (await fsp.stat(out)).size;
    if (action === 'picture') { const buf = await fsp.readFile(out); return { text: `Saved ${out}, the picture at ${clock(from)} of ${src.n} (${size(bytes)}).`, meta: { ...(buf.length < 6e6 ? { image: `data:image/${kind === 'jpg' ? 'jpeg' : kind};base64,${buf.toString('base64')}` } : {}), media: [{ kind: 'image', path: out, name: path.basename(out), mime: `image/${kind === 'jpg' ? 'jpeg' : kind}`, size: bytes }] } }; }
    const now = await info(out, path.basename(out), signal).catch(() => null); if (maxMb && bytes > maxMb * 1e6) note += ` It is a little over ${maxMb} MB: try a smaller height.`;
    return { text: `Saved ${out} (${now ? `${about(now)}, ` : ''}${size(bytes)}).${note} ${files.length > 1 ? 'The files it was made of are' : `${src.n} is`} as before${files.length > 1 ? '' : ` (${about(src.i)}, ${size(src.st.size)})`}.`, meta: { media: [{ kind: sound ? 'audio' : kind === 'gif' ? 'image' : 'video', path: out, name: path.basename(out), mime: sound ? { mp3: 'audio/mpeg', m4a: 'audio/mp4', opus: 'audio/ogg' }[kind] || `audio/${kind}` : kind === 'gif' ? 'image/gif' : { mov: 'video/quicktime', mkv: 'video/x-matroska' }[kind] || `video/${kind}`, size: bytes, ...(now?.seconds ? { duration: now.seconds } : {}), ...(now?.video ? { width: now.video.width, height: now.video.height } : {}) }] } };
  }
  return { edit_media };
}
