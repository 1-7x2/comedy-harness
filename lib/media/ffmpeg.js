// FFmpeg, the free program edit_media works with: the user's own when there is one, else ours in <data>/tools/ffmpeg,
// downloaded only after the user said yes (server.js approvalCtx: edit_media counts as a download while it is missing).
// The files are the static builds of github.com/eugeneware/ffmpeg-static, one release, each with its checksum here.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { findOnPath } from '../lsp.js';
import { ownBin, toolDir } from '../toolhome.js';
import { readBody, withDownload } from '../downloads.js';

const WIN = process.platform === 'win32';
const VERSION = '6.1.1';
const BASE = `https://github.com/eugeneware/ffmpeg-static/releases/download/b${VERSION}`;
const FILES = {
  'win32-x64': ['ffmpeg-win32-x64.gz', 29581307, '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77'],
  'darwin-arm64': ['ffmpeg-darwin-arm64.gz', 19246198, '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa'],
  'darwin-x64': ['ffmpeg-darwin-x64.gz', 25296431, '929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106'],
  'linux-x64': ['ffmpeg-linux-x64.gz', 29354986, 'bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa'],
  'linux-arm64': ['ffmpeg-linux-arm64.gz', 25568691, '754a678672298bc68156adff58aa7385a592c2b30b1d0ae8750c45c915c4bac0'],
};
FILES['win32-arm64'] = FILES['win32-x64']; // (Windows on ARM runs it as it is)
const file = () => { const k = `${process.platform}-${process.arch}`; return Object.hasOwn(FILES, k) ? FILES[k] : null; };
export const ffmpegMegabytes = () => Math.round((file()?.[1] || 0) / 1e6);

// The user's own FFmpeg first. An app started from the Dock has a short PATH, so the usual folders are looked at too.
let known = { at: 0, bin: '' };
export function findFfmpeg() {
  if (process.env.COMEDY_FFMPEG !== undefined) return process.env.COMEDY_FFMPEG; // (for the checks; empty: there is none)
  if (Date.now() - known.at < 15000 && (!known.bin || fs.existsSync(known.bin))) return known.bin;
  const places = WIN ? [path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'), path.join(process.env.ProgramData || '', 'chocolatey', 'bin', 'ffmpeg.exe'), path.join(os.homedir(), 'scoop', 'shims', 'ffmpeg.exe')]
    : ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/local/bin/ffmpeg', '/usr/bin/ffmpeg', '/snap/bin/ffmpeg'];
  known = { at: Date.now(), bin: findOnPath('ffmpeg') || places.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || ownBin('ffmpeg') || '' };
  return known.bin;
}

let job = null;
export function installFfmpeg({ signal } = {}) { job ||= install(signal).finally(() => { job = null; }); return job; }
async function install(signal) {
  const f = file(); const dir = toolDir('ffmpeg');
  if (!f || !dir) throw new Error(`There is no FFmpeg to download for this system (${process.platform} ${process.arch}). Install it yourself, and edit_media finds it.`);
  return withDownload({ name: `FFmpeg ${VERSION}`, kind: 'code-tools', from: BASE, total: f[1] }, async (d) => {
    const res = await fetch(`${process.env.COMEDY_FFMPEG_BASE || BASE}/${f[0]}`, { redirect: 'follow', signal: AbortSignal.any([AbortSignal.timeout(20 * 60000), ...(signal ? [signal] : [])]) });
    if (!res.ok) throw new Error(`${new URL(res.url || BASE).host} answered ${res.status}`);
    const buf = await readBody(res, d, { hashes: ['sha256'], max: 80 * 1048576 }); d.step('verify');
    if (buf.digests.sha256 !== f[2]) throw new Error('the download did not match its checksum');
    d.step('unpack'); const program = await promisify(zlib.gunzip)(buf); const name = WIN ? 'ffmpeg.exe' : 'ffmpeg';
    await fsp.mkdir(dir, { recursive: true }); const part = path.join(dir, `${name}.part`); await fsp.writeFile(part, program, { mode: 0o755 }); await fsp.chmod(part, 0o755).catch(() => {}); await fsp.rename(part, path.join(dir, name));
    await fsp.writeFile(path.join(dir, 'tool.json'), JSON.stringify({ version: VERSION, bin: name })); known = { at: 0, bin: '' };
    const bin = ownBin('ffmpeg'); const r = bin ? await runFfmpeg(['-version'], { bin, timeout: 30000 }) : { code: 1, err: '' };
    if (r.code !== 0) { await fsp.rm(path.join(dir, 'tool.json'), { force: true }); throw new Error(`it does not run on this computer${r.err ? ` (${r.err.trim().split('\n').pop().slice(0, 200)})` : ''}`); }
    return bin;
  });
}

// One run. Its messages (stderr) come back; out: true gives its output (stdout) as well.
export function runFfmpeg(args, { bin = findFfmpeg(), signal, timeout = 600000, onTime = null } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('Stopped.')); return; }
    if (!bin) { reject(new Error('FFmpeg is not installed.')); return; }
    const child = spawn(bin, ['-hide_banner', '-nostdin', ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; let out = ''; let why = '';
    const stop = (w) => { why ||= w; child.kill(WIN ? undefined : 'SIGKILL'); }; const onAbort = () => stop('stopped'); signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => stop('timeout'), timeout);
    child.stdout.on('data', (d) => { if (out.length < 65536) out += d; });
    child.stderr.on('data', (d) => { err = (err + d).slice(-200_000); const t = onTime && /time=(\d+):(\d+):(\d+(?:\.\d+)?)/g; if (t) { let m; let last = null; while ((m = t.exec(String(d)))) last = m; if (last) onTime(Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3])); } });
    child.on('error', (e) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); reject(new Error(`FFmpeg could not be started: ${e.message}`)); });
    child.on('close', (code) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); if (why === 'stopped') reject(new Error('Stopped.')); else resolve({ code: why ? -1 : code, err, out, timedOut: why === 'timeout' }); });
  });
}

// What is in a file, read from what FFmpeg says about it.
export function readInfo(err) {
  const s = String(err || '');
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s); const rate = /Duration:[^\n]*bitrate: (\d+) kb\/s/.exec(s);
  const lines = s.split('\n').filter((l) => /^\s*Stream #0:\d+/.test(l)); const v = lines.find((l) => /: Video: /.test(l) && !/attached pic/.test(l)); const a = lines.filter((l) => /: Audio: /.test(l));
  const dim = v && /, (\d{2,5})x(\d{2,5})/.exec(v); const turn = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(s) || /rotate\s*:\s*(-?\d+)/.exec(s); const side = turn && Math.abs(Math.round(Number(turn[1]))) % 180 === 90;
  return {
    seconds: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0, kbps: rate ? Number(rate[1]) : 0,
    video: v ? { codec: /Video: (\w+)/.exec(v)?.[1] || '', width: Number(dim?.[side ? 2 : 1]) || 0, height: Number(dim?.[side ? 1 : 2]) || 0, fps: Number(/, ([\d.]+) fps/.exec(v)?.[1]) || 0 } : null,
    audio: a.length ? { codec: /Audio: (\w+)/.exec(a[0])?.[1] || '', hz: Number(/, (\d+) Hz/.exec(a[0])?.[1]) || 0, channels: /, (mono|stereo|[\d.]+(?:\([a-z]+\))?),/.exec(a[0])?.[1] || '', tracks: a.length } : null,
  };
}
