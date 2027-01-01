// Comedy Chat in a browser on this PC, for trying it and for the checks: this program plays the phone. It answers what
// Android answers in the app (node/phone.js), with a folder of its own as the phone's files.
//   node android/dev.mjs [folder] [port]
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ROOT, appFiles, bundled, pageFiles } from './files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };

const inside = (base, target) => { const rel = path.relative(base, target); return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel); };

// ---------------------------------------------------------------- what Android does in the app (Phone.java)
// web: for the checks, a pretend internet: (address) => where it is asked for instead, or null
export function createPhone({ home, root = ROOT, web = null }) {
  fs.mkdirSync(path.join(home, 'tmp'), { recursive: true }); const real = (p) => { const f = path.join(home, p.replace(/^\/phone/, '')); if (!inside(home, f)) throw Object.assign(new Error('outside'), { code: 'EACCES' }); return f; }; const back = (f) => `/phone${f.slice(home.length).replaceAll('\\', '/')}`;
  const kind = (s) => (s.isDirectory() ? 'dir' : s.isSymbolicLink() ? 'link' : 'file'); const stats = (s) => ({ kind: kind(s), size: s.size, mtimeMs: s.mtimeMs, mode: s.isDirectory() ? 0o40700 : 0o100600 }); const b = (x) => Buffer.from(x, 'base64');
  const part = (f, from, len) => { const fd = fs.openSync(f, 'r'); try { const size = fs.fstatSync(fd).size; const n = Math.max(0, Math.min(len < 0 ? size : len, size - from)); const buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, from); return buf.toString('base64'); } finally { fs.closeSync(fd); } };
  const app = (p) => { const f = path.join(root, p); if (!inside(root, f)) throw Object.assign(new Error('outside'), { code: 'EACCES' }); return f; };
  const saves = new Map(); const secret = crypto.createHash('sha256').update(home).digest(); // (Android's key store)
  const handed = []; const nets = new Map(); let last = 0;
  const knocks = new Map();
  const ZIPS = { zlib: [zlib.deflateSync, zlib.inflateSync], raw: [zlib.deflateRawSync, zlib.inflateRawSync], gzip: [zlib.gzipSync, zlib.gunzipSync] };
  const does = {
    knock: ({ list, ms }) => { const id = ++last; knocks.set(id, null); Promise.all(list.map((h) => new Promise((ok) => { const i = h.lastIndexOf(':'); const host = h.slice(0, i).replace(/^\[|\]$/g, ''); const port = Number(h.slice(i + 1)); const s = net.connect(port, host); const end = (v) => { s.destroy(); ok(v); }; s.setTimeout(ms, () => end(null)); s.on('connect', () => end(h)); s.on('error', () => end(null)); }))).then((r) => knocks.set(id, r.filter(Boolean))); return id; }, knocked: ({ id }) => knocks.get(id),
    device: () => ({ home: '/phone', tmp: '/phone/tmp', model: 'Pretend Phone', release: '16', arch: 'arm64', ram: 8e9, free: 4e9, cores: 8 }),
    networks: () => [['lo-dev', '127.0.0.9']], asset: ({ path: p, from = 0, len = -1 }) => part(app(p), from, len), assetText: ({ path: p }) => fs.readFileSync(app(p), 'utf8'),
    stat: ({ path: p }) => stats(fs.statSync(real(p))), lstat: ({ path: p }) => stats(fs.lstatSync(real(p))), readdir: ({ path: p }) => fs.readdirSync(real(p), { withFileTypes: true }).map((e) => [e.name, kind(e)]),
    read: ({ path: p, from = 0, len = -1 }) => part(real(p), from, len), readText: ({ path: p }) => fs.readFileSync(real(p), 'utf8'),
    write: ({ path: p, flag, text, data, pos }) => { const d = text ?? b(data || ''); if (flag === 'r+') { const fd = fs.openSync(real(p), 'r+'); try { fs.writeSync(fd, typeof d === 'string' ? Buffer.from(d) : d, 0, undefined, pos); } finally { fs.closeSync(fd); } } else fs.writeFileSync(real(p), d, { flag }); },
    mkdir: ({ path: p, recursive }) => { const r = fs.mkdirSync(real(p), { recursive }); return r ? back(r) : null; }, rm: ({ path: p, recursive, force }) => { fs.rmSync(real(p), { recursive, force, maxRetries: 5 }); }, unlink: ({ path: p }) => { fs.unlinkSync(real(p)); }, rmdir: ({ path: p }) => { fs.rmdirSync(real(p)); },
    rename: ({ path: p, to }) => { fs.renameSync(real(p), real(to)); }, copy: ({ path: p, to }) => { fs.copyFileSync(real(p), real(to)); }, realpath: ({ path: p }) => back(fs.realpathSync.native(real(p))), readlink: ({ path: p }) => fs.readlinkSync(real(p)), symlink: ({ path: p, to }) => { fs.symlinkSync(to, real(p)); }, chmod: () => {},
    utimes: ({ path: p, mtimeMs }) => { fs.utimesSync(real(p), mtimeMs / 1000, mtimeMs / 1000); }, truncate: ({ path: p, size }) => { fs.truncateSync(real(p), size); }, statfs: () => ({ bsize: 4096, blocks: 1e7, bfree: 5e6, bavail: 5e6 }),
    digest: ({ alg, data }) => crypto.createHash(alg).update(b(data)).digest('base64'), hmac: ({ alg, key, data }) => crypto.createHmac(alg, b(key)).update(b(data)).digest('base64'),
    aesgcm: ({ open, key, iv, aad, data }) => { const d = b(data); const c = open ? crypto.createDecipheriv(`aes-${b(key).length * 8}-gcm`, b(key), b(iv)) : crypto.createCipheriv(`aes-${b(key).length * 8}-gcm`, b(key), b(iv)); if (aad) c.setAAD(b(aad)); if (open) { c.setAuthTag(d.subarray(-16)); return Buffer.concat([c.update(d.subarray(0, -16)), c.final()]).toString('base64'); } return Buffer.concat([c.update(d), c.final(), c.getAuthTag()]).toString('base64'); },
    zip: ({ how, open, level, data }) => { if (!Object.hasOwn(ZIPS, how)) throw Object.assign(new Error(`unknown zip mode: ${how}`), { code: 'EINVAL' }); return ZIPS[how][open ? 1 : 0](b(data), open ? {} : { level }).toString('base64'); },
    lock: ({ text }) => { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', secret, iv); return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64'); },
    unlock: ({ data }) => { const d = b(data); const c = crypto.createDecipheriv('aes-256-gcm', secret, d.subarray(0, 12)); c.setAuthTag(d.subarray(-16)); return Buffer.concat([c.update(d.subarray(12, -16)), c.final()]).toString('utf8'); },
    // (the save window: whatever is called "cancel…" is closed without a place)
    savePick: ({ name }) => { saves.set(++last, { name }); return last; }, savePicked: ({ id }) => { const s = saves.get(id); if (/^cancel/.test(s.name)) return {}; s.file = path.join(home, 'saved', path.basename(s.name)); fs.mkdirSync(path.dirname(s.file), { recursive: true }); fs.writeFileSync(s.file, ''); return { name: s.name }; },
    saveWrite: ({ id, data }) => { fs.appendFileSync(saves.get(id).file, b(data)); }, saveEnd: ({ id, failed }) => { if (failed) fs.rmSync(saves.get(id).file, { force: true }); saves.delete(id); }, give: () => {},
    // (another app: it takes everything but a file called "….none"; what it got, and what a notification said, is in handed. The voice says a beep.)
    hand: ({ path: p, how }) => { const f = real(p); handed.push({ how, name: path.basename(f), size: fs.statSync(f).size }); return !/\.none$/.test(f); }, shareText: ({ text }) => { handed.push({ how: 'text', text }); return true; }, print: ({ title, html }) => { handed.push({ how: 'print', title, html }); }, internet: () => { handed.push({ how: 'internet' }); return true; }, work: (d) => { handed.push({ how: 'work', ...d }); }, notify: (d) => { handed.push({ how: 'notify', ...d }); },
    voices: () => [{ name: 'en-pretend', id: 'en-pretend', lang: 'en-US', gender: '', engine: 'android', isDefault: true }], speak: ({ path: p }) => { const n = 11025; const w = Buffer.alloc(44 + n * 2); w.write('RIFF', 0); w.writeUInt32LE(36 + n * 2, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(22050, 24); w.writeUInt32LE(44100, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) w.writeInt16LE(Math.round(9000 * Math.sin(i / 8)), 44 + i * 2); fs.writeFileSync(real(p), w); return 'line'; }, said: () => '',
    netOpen: (q) => { nets.set(++last, ask(q)); return last; }, netStop: ({ id }) => { nets.get(id)?.req.destroy(); nets.delete(id); },
    netRead: ({ id }) => {
      const a = nets.get(id); if (!a) return { error: 'ECONNRESET', message: 'stopped' }; if (a.head) { const head = a.head; a.head = null; return { head }; } if (a.parts.length) { const all = Buffer.concat(a.parts.splice(0)); a.from.resume(); return { data: all.toString('base64') }; }
      if (!a.over) return null; nets.delete(id); return a.over;
    }, up: (d) => { handed.push({ how: 'up', ...d }); }, language: (d) => { handed.push({ how: 'language', ...d }); },
  };
  function ask({ url, method, headers, body, ip }) { // the answer of a request, kept as it arrives until the page asks for it
    const to = web?.(new URL(url)); if (to) ip = undefined; const u = new URL(to || url); const a = { parts: [], over: null }; const bad = (e) => { a.over ||= { error: e.code || 'ECONNRESET', message: e.message }; };
    a.req = (u.protocol === 'https:' ? https : http).request(u, { method, headers: { 'user-agent': 'Comedy Chat', ...headers, 'accept-encoding': 'gzip', ...(body ? { 'content-length': b(body).length } : {}) }, ...(ip ? { lookup: (_h, o, cb) => (o?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) } : {}) }, (r) => {
      const packed = r.headers['content-encoding'] === 'gzip'; const list = []; for (let i = 0; i < r.rawHeaders.length; i += 2) list.push([r.rawHeaders[i], r.rawHeaders[i + 1]]);
      a.head = { status: r.statusCode, text: r.statusMessage, headers: list, unpacked: packed }; a.from = packed ? r.pipe(zlib.createGunzip({ flush: zlib.constants.Z_SYNC_FLUSH })) : r;
      a.from.on('data', (x) => { a.parts.push(x); if (a.parts.length > 64) a.from.pause(); }); a.from.on('error', bad); r.on('error', bad); a.from.on('end', () => { a.over ||= { end: true }; });
    });
    a.req.on('error', bad); if (body) a.req.write(b(body)); a.req.end(); return a;
  }
  return {
    handed,
    call(what, d) { if (!Object.hasOwn(does, what)) return { code: 'EINVAL', message: `unknown call: ${what}` }; try { return { v: does[what](d) ?? null }; } catch (e) { return { code: e.code || 'EIO', message: e.message }; } },
  };
}

export function serve({ home, port = 0, root = ROOT, env = {}, web = null }) {
  const phone = createPhone({ home, root, web }); const files = appFiles(root);
  const server = http.createServer(async (req, res) => {
    const out = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    let p; try { const url = new URL(req.url, 'http://127.0.0.1'); p = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end('bad request'); }
    if (p.startsWith('/__phone/') && req.method === 'POST') { let s = ''; for await (const c of req.setEncoding('utf8')) s += c; let body; try { body = JSON.parse(s); } catch { res.writeHead(400); return res.end('bad json'); } return out('application/json', JSON.stringify(phone.call(p.slice(9), body))); }
    const own = pageFiles(root)[p.slice(1) || 'index.html']; if (own) return out(TYPES[path.extname(p) || '.html'], own); if (p === '/__app/files.js') return out(TYPES['.js'], `window.__appFiles = ${JSON.stringify(files)}; window.__phoneEnv = ${JSON.stringify(env)};`);
    if (p === '/__app/page-all.js') return out(TYPES['.js'], await bundled('page', root)); if (p === '/__app/server-all.js') return out(TYPES['.js'], await bundled('server', root));
    const [base, rel] = p.startsWith('/__app/') ? [path.join(HERE, 'web'), p.slice(7)] : p.startsWith('/engine/') ? [root, p.slice(8)] : [path.join(root, 'public'), p.slice(1)]; const f = path.join(base, rel);
    if (!inside(base, f) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); } return out(TYPES[path.extname(f)] || 'application/octet-stream', fs.readFileSync(f));
  });
  return new Promise((r) => { server.listen(port, '127.0.0.1', () => r({ port: server.address().port, phone, close: () => { server.closeAllConnections(); return new Promise((ok) => { server.close(ok); }); } })); });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const home = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'comedy-chat-phone')); fs.mkdirSync(home, { recursive: true });
  const { port } = await serve({ home, port: Number(process.argv[3]) || 7795 }); console.log(`Comedy Chat, played on this PC: http://127.0.0.1:${port} (its files: ${home})`);
}
