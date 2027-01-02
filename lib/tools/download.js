// download_file: a file from the web, saved on this PC (roadmap item T59). Before, the AI was told to look into a ZIP that was never
// saved, and wrote a command of its own for a download, another one on every system. The user is asked here, by the tool itself, because only
// it knows what there is to say: the name, the website and the size. Nothing is written over, half a file is never left, every step to
// another address is held to the Internet policy, and the file is marked as coming from the web, as a browser does it: Windows and macOS
// then ask before a program in it starts.
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { kindFolder, kindOf } from '../workfolders.js';
import { connectError, fileNameOf, openAddress } from '../webread.js';

const SPARE = 500e6; const SILENT = 60_000; // room left on the disk; no data for so long: it is over
export const PROGRAM = /\.(exe|msi|msix|appx|bat|cmd|ps1|psm1|vbs|js|jse|wsf|scr|com|cpl|hta|reg|lnk|jar|apk|dmg|pkg|app|command|sh|run|appimage|deb|rpm|flatpak)$/i;
export const sizeText = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1000 ? `${Math.round(n / 1000)} KB` : `${n} bytes`);
const clean = (s) => { const t = String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_').replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 150).trim(); return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(t) ? `_${t}` : t; };
// A name for a file whose address has none: "download.zip"
const TYPES = { 'application/zip': 'zip', 'application/pdf': 'pdf', 'application/json': 'json', 'text/plain': 'txt', 'text/csv': 'csv', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'video/mp4': 'mp4', 'video/webm': 'webm', 'application/gzip': 'gz', 'application/x-7z-compressed': '7z' };

// Where it came from, for the system: the same note a browser leaves
function markFromWeb(file, url) {
  const host = (() => { try { return new URL(url).origin; } catch { return ''; } })();
  if (process.platform === 'win32') { try { fs.writeFileSync(`${file}:Zone.Identifier`, `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${host}/\r\n`); } catch { /* a disk that can't keep it */ } } else if (process.platform === 'darwin') execFile('/usr/bin/xattr', ['-w', 'com.apple.quarantine', `0081;${Math.floor(Date.now() / 1000).toString(16)};Comedy Harness;`, file], { timeout: 5000 }, () => {});
}

// asksFirst(ws): is "Ask Before Download" on there? askCard: the question in the window; in the terminal and in an IDE ctx.confirm asks.
export function createDownload({ resolveIn, beforeChange, afterChange, markCreated, register = () => {}, createdFolder = async () => {}, withFileLocks = (f, run) => run(), allowed = () => '', blockedFor = () => () => '', asksFirst = () => true, askCard, userAgent = 'ComedyHarness', open = openAddress, freeSpace = async (d) => { try { const s = await fsp.statfs(d); return s.bavail * s.bsize; } catch { return Infinity; } } }) {
  async function target(args, ws, name) {
    const want = String(args.path ?? args.to ?? '').trim(); let file = want ? resolveIn(ws, want) : path.join(ws ? resolveIn(ws, '.') : kindFolder(kindOf(name)), name); if (want && (/[\\/]$/.test(want) || (await fsp.stat(file).catch(() => null))?.isDirectory())) file = path.join(file, name);
    if (want && !path.extname(file) && path.extname(name)) file += path.extname(name); if (!want) { const { dir, name: stem, ext } = path.parse(file); for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${stem} (${n})${ext}`); } else if (fs.existsSync(file)) throw new Error(`${want} is already there, and nothing is written over. Choose another name, or leave path out.`); return file;
  }
  async function mayDownload({ name, url, bytes, file, ws, ctx }) {
    if (!asksFirst(ws)) return true; if (ctx?.preset === 'dontask') return false; const host = new URL(url).hostname; const program = PROGRAM.test(name); const big = bytes ? sizeText(bytes) : '';
    if (ctx?.confirm) return !!(await ctx.confirm({ question: `Download ${name} (${big || 'size not known'}) from ${host} to ${path.dirname(file)}?${program ? ' It is a program: only say yes if you trust this website.' : ''}`, tool: 'download_file', input: { url, path: file }, reason: 'DOWNLOAD DETECTED' }));
    const r = await askCard({ kind: 'download', name, why: host, host, size: big, folder: path.dirname(file), program, schema: { type: 'object', properties: {} }, signal: ctx?.signal }); return r?.action === 'accept';
  }

  async function download_file(args = {}, ws, ctx) {
    const given = String(args.url || '').trim(); if (!given) throw new Error('url is required: the address of the file.'); let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(given) ? given : `https://${given}`); } catch { throw new Error(`"${given.slice(0, 200)}" is no address.`); } if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https addresses can be downloaded.');
    const blocked = blockedFor(ws, ctx); const reach = () => open(u.href, { keep: true, blocked, signal: ctx?.signal, timeout: 30_000, max: 400e6, request: { headers: { 'user-agent': userAgent, accept: '*/*', 'accept-encoding': 'identity' } } });
    let a = await reach(); const drop = () => { try { a.stop.abort(); } catch { /* over */ } };
    try {
      if (a.status >= 400) throw new Error(`HTTP ${a.status} ${a.url}: ${a.status === 404 || a.status === 410 ? 'there is nothing at this address' : a.status === 401 || a.status === 403 ? 'the website doesn’t give it out (it may want a sign-in)' : 'the website didn’t give it out'}. Nothing was downloaded.`);
      const type = a.type.split(';')[0].trim().toLowerCase(); let name = clean(fileNameOf(a.url, a.type, a.headers)); if (!path.extname(name) && TYPES[type]) name = `${name || 'download'}.${TYPES[type]}`; name ||= 'download'; const attached = /attachment/i.test(a.headers.get('content-disposition') || '');
      if (/^(?:text\/html|application\/xhtml)/.test(type) && !attached && !/\.x?html?$/i.test(name)) throw new Error(`${a.url} is a web page, not a file. Read it with web_fetch, and look there for the link to the file itself.`);
      const bytes = Number(a.headers.get('content-length')) || 0; const file = await target(args, ws, name); const why = allowed(ws, file, 'edit_file'); if (why) throw new Error(why); let near = path.dirname(file); while (!fs.existsSync(near) && path.dirname(near) !== near) near = path.dirname(near); const free = await freeSpace(near);
      if (bytes + SPARE > free) throw new Error(`${name} has ${sizeText(bytes)}, and ${sizeText(Math.max(0, free))} are free on that disk. Nothing was downloaded.`);
      if (!(await mayDownload({ name, url: a.url, bytes, file, ws, ctx }))) throw Object.assign(new Error(`${name} was not downloaded: the user declined it, or nobody was there to say yes. Don't try again or get it another way in this answer. Tell the user where it is: ${a.url}`), { refused: true });
      return await withFileLocks([file], async () => {
        const made = []; for (let d = path.dirname(file); !fs.existsSync(d); d = path.dirname(d)) made.push(d); await fsp.mkdir(path.dirname(file), { recursive: true }); for (const d of made) await createdFolder(ctx, d); await beforeChange(ctx, file);
        const half = `${file}.${crypto.randomBytes(3).toString('hex')}.part`; let got;
        try {
          try { got = await save(a, half, { free, signal: ctx?.signal }); } catch (e) { if (e.size || e.fatal || ctx?.signal?.aborted) throw e; drop(); await fsp.rm(half, { force: true }); a = await reach(); if (a.status >= 400) throw e; got = await save(a, half, { free, signal: ctx?.signal }); } // (the website had closed the line while the user was thinking)
          if (bytes && got.size !== bytes) throw new Error(`Only ${sizeText(got.size)} of ${sizeText(bytes)} came`); if (!got.size) throw new Error('The file is empty'); if (fs.existsSync(file)) throw new Error(`${path.basename(file)} is there by now`); await fsp.rename(half, file);
        } catch (e) { await fsp.rm(half, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}); for (const d of made) await fsp.rmdir(d).catch(() => {}); if (ctx?.signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' }); throw e.fatal ? e : new Error(`The download broke off: ${(e?.cause ? connectError(e, new URL(a.url)).message : e.message).replace(/[.]$/, '')}. Nothing was saved.`); }
        markFromWeb(file, a.url); await afterChange(ctx, file); markCreated(ctx?.sessionId, file); register(file); const zip = /\.zip$/i.test(file); const medium = ['Images', 'Sounds', 'Videos'].includes(kindOf(file));
        return { text: `Downloaded: ${file}\n${sizeText(got.size)} from ${a.url}\nSHA-256: ${got.sum}\n${zip ? 'zip_files lists or unpacks it.' : PROGRAM.test(file) ? "It is a program: don't start it unless the user asks for it." : medium ? 'It is ready to use.' : 'read_file reads it, if it is a text or a document.'}`, meta: { presentedFiles: [{ path: file, name: path.basename(file), exists: true, size: got.size }] } };
      });
    } finally { drop(); }
  }
  return { download_file };
}

// The answer, written to a file as it comes. -> { size, sum }
async function save(a, file, { free, signal }) {
  const hash = crypto.createHash('sha256'); let size = 0; const out = await fsp.open(file, 'wx'); let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => a.stop.abort(Object.assign(new Error('no more data came'), { name: 'TimeoutError' })), SILENT); }; const onStop = () => a.stop.abort(); signal?.addEventListener('abort', onStop, { once: true });
  const take = async (c) => { size += c.length; if (size + SPARE > free) throw Object.assign(new Error(`The disk would be full: ${sizeText(size)} came already. Nothing was saved.`), { fatal: true }); hash.update(c); await out.write(c); };
  try {
    alive(); if (a.response.body) { const reader = a.response.body.getReader(); for (;;) { const { value, done } = await reader.read(); if (done) break; alive(); await take(Buffer.from(value)); } } else { const all = Buffer.from(await a.response.bytes()); if (a.response.cut) throw Object.assign(new Error('It is too big for the way around a blocked address. Nothing was saved.'), { fatal: true }); await take(all); }
    return { size, sum: hash.digest('hex') };
  } catch (e) { throw Object.assign(a.stop.signal.reason?.name === 'TimeoutError' ? a.stop.signal.reason : e, { size }); } finally { clearTimeout(timer); signal?.removeEventListener('abort', onStop); await out.close().catch(() => {}); }
}
