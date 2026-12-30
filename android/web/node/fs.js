// Node's fs. Files are Android's own (phone.js); what belongs to the app itself is below /app and can only be read.
import { call, inApp } from './phone.js';
import { Buffer, toBase64, fromBase64 } from './buffer.js';
import { EventEmitter } from './events.js';
import { Readable, Writable } from './stream.js';
import path from './path.js';
import { fileURLToPath } from './url.js';

const at = (p) => { const s = p instanceof URL || (p && typeof p === 'object' && p.href) ? fileURLToPath(p) : Buffer.isBuffer(p) ? p.toString() : p; if (typeof s !== 'string') throw Object.assign(new TypeError(`The "path" argument must be of type string. Received ${s === null ? 'null' : typeof s}`), { code: 'ERR_INVALID_ARG_TYPE' }); if (s.includes('\0')) throw Object.assign(new TypeError('The argument \'path\' must be a string without null bytes.'), { code: 'ERR_INVALID_ARG_VALUE' }); return path.resolve(s); };
const wrong = (code, what, p) => Object.assign(new Error(`${code}: ${{ ENOENT: 'no such file or directory', EROFS: 'read-only file system', EEXIST: 'file already exists', ENOTDIR: 'not a directory', EISDIR: 'illegal operation on a directory' }[code]}, ${what} '${p}'`), { code, errno: -1, syscall: what, path: p });
const appDirs = new Map([['/app', new Map()]]); // a folder of the app -> what is in it: name -> its size, or null for a folder
for (const [name, n] of Object.entries(inApp)) { const parts = name.split('/'); let dir = '/app'; parts.forEach((x, i) => { const last = i === parts.length - 1; appDirs.get(dir).set(x, last ? n : null); dir = `${dir}/${x}`; if (!last && !appDirs.has(dir)) appDirs.set(dir, new Map()); }); }
const mine = (p) => p === '/app' || p.startsWith('/app/');
const appSize = (p) => (appDirs.has(p) ? null : appDirs.get(path.dirname(p))?.get(path.basename(p)));
const change = (what, p) => { if (mine(p)) throw wrong('EROFS', what, p); return p; };

export class Stats {
  constructor(s) { Object.assign(this, { dev: 1, nlink: 1, uid: 0, gid: 0, rdev: 0, blksize: 4096, ino: 0, ...s }); this.blocks = Math.ceil(this.size / 512); this.atimeMs = this.ctimeMs = this.birthtimeMs = this.mtimeMs; for (const t of ['atime', 'mtime', 'ctime', 'birthtime']) this[t] = new Date(this[`${t}Ms`]); }
  isDirectory() { return this.kind === 'dir'; } isFile() { return this.kind === 'file'; } isSymbolicLink() { return this.kind === 'link'; }
  isFIFO() { return false; } isSocket() { return false; } isBlockDevice() { return false; } isCharacterDevice() { return false; }
}
export class Dirent { constructor(name, kind, dir) { this.name = name; this.kind = kind; this.parentPath = this.path = dir; } }
for (const n of ['isDirectory', 'isFile', 'isSymbolicLink', 'isFIFO', 'isSocket', 'isBlockDevice', 'isCharacterDevice']) Dirent.prototype[n] = Stats.prototype[n];
export const constants = { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1, COPYFILE_EXCL: 1, O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_EXCL: 128, O_TRUNC: 512, O_APPEND: 1024 };

function look(what, p0, o) { const p = at(p0); if (mine(p)) { const n = appSize(p); if (n === undefined) { if (o?.throwIfNoEntry === false) return undefined; throw wrong('ENOENT', what, p); } return new Stats({ kind: n === null ? 'dir' : 'file', size: n || 0, mtimeMs: 1, mode: n === null ? 0o40555 : 0o100444 }); } try { return new Stats(call(what, { path: p })); } catch (e) { if (o?.throwIfNoEntry === false && e.code === 'ENOENT') return undefined; throw e; } }
export const statSync = (p, o) => look('stat', p, o);
export const lstatSync = (p, o) => look('lstat', p, o);
export const existsSync = (p) => { try { return !!look('stat', p, { throwIfNoEntry: false }); } catch { return false; } };
export const accessSync = (p, mode = 0) => { const s = statSync(p); if ((mode & 2) && mine(at(p))) throw wrong('EROFS', 'access', at(p)); if ((mode & 1) && s.isFile() && !(s.mode & 0o111)) throw Object.assign(new Error(`EACCES: permission denied, access '${p}'`), { code: 'EACCES' }); };
const encOf = (o) => (typeof o === 'string' ? o : o?.encoding);
function bytes(p, from = 0, len = -1) { if (mine(p)) { const n = appSize(p); if (n === undefined) throw wrong('ENOENT', 'open', p); if (n === null) throw wrong('EISDIR', 'read', p); return Buffer.from(call('asset', { path: p.slice(5), from, len }), 'base64'); } return Buffer.from(call('read', { path: p, from, len }), 'base64'); }
export function readFileSync(p0, o) {
  if (typeof p0 === 'number') return readAll(p0, o); const p = at(p0); const e = encOf(o);
  if (e && /^utf-?8$/i.test(e)) { if (!mine(p)) return call('readText', { path: p }); const n = appSize(p); if (typeof n === 'number') return call('assetText', { path: p.slice(5) }); }
  const b = bytes(p); return e ? b.toString(e) : b;
}
const data = (d, o) => (typeof d === 'string' ? (encOf(o) && !/^utf-?8$/i.test(encOf(o)) ? { data: toBase64(Buffer.from(d, encOf(o))) } : { text: d }) : { data: toBase64(ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : Buffer.from(d)) });
export const writeFileSync = (p, d, o) => { if (typeof p === 'number') { writeSync(p, d); return; } call('write', { path: change('open', at(p)), flag: o?.flag || 'w', ...(o?.mode ? { mode: o.mode } : {}), ...data(d, o) }); };
export const appendFileSync = (p, d, o) => writeFileSync(p, d, { ...(typeof o === 'string' ? { encoding: o } : o), flag: 'a' });
export function readdirSync(p0, o) {
  const p = at(p0); let list; if (mine(p)) { const d = appDirs.get(p); if (!d) throw wrong(appSize(p) === undefined ? 'ENOENT' : 'ENOTDIR', 'scandir', p); list = [...d].map(([n, s]) => [n, s === null ? 'dir' : 'file']); } else list = call('readdir', { path: p });
  if (o?.recursive) list = list.flatMap(([n, k]) => [[n, k], ...(k === 'dir' ? readdirSync(`${p}/${n}`, { recursive: true, withFileTypes: true }).map((x) => [path.relative(p, `${x.parentPath}/${x.name}`), x.kind]) : [])]);
  return o?.withFileTypes ? list.map(([n, k]) => new Dirent(path.basename(n), k, path.dirname(`${p}/${n}`))) : list.map(([n]) => n);
}
export const mkdirSync = (p, o) => { const recursive = !!(o && typeof o === 'object' && o.recursive); if (mine(at(p)) && recursive && appDirs.has(at(p))) return undefined; return call('mkdir', { path: change('mkdir', at(p)), recursive }) || undefined; };
export const rmSync = (p, o = {}) => { call('rm', { path: change('rm', at(p)), recursive: !!o?.recursive, force: !!o?.force }); };
export const unlinkSync = (p) => { call('unlink', { path: change('unlink', at(p)) }); };
export const rmdirSync = (p, o) => { if (o?.recursive) { rmSync(p, { recursive: true }); return; } call('rmdir', { path: change('rmdir', at(p)) }); };
export const renameSync = (a, b) => { call('rename', { path: change('rename', at(a)), to: change('rename', at(b)) }); };
export const copyFileSync = (a, b, mode = 0) => { const from = at(a); const to = change('copyfile', at(b)); if (mode & 1 && existsSync(to)) throw wrong('EEXIST', 'copyfile', to); if (mine(from)) writeFileSync(to, bytes(from)); else call('copy', { path: from, to }); };
export const cpSync = (a, b, o = {}) => { const s = lstatSync(a); if (o.filter && !o.filter(a, b)) return; if (s.isDirectory()) { if (!o.recursive) throw wrong('EISDIR', 'cp', at(a)); mkdirSync(b, { recursive: true }); for (const n of readdirSync(a)) cpSync(path.join(a, n), path.join(b, n), o); return; } if (existsSync(b)) { if (o.errorOnExist) throw wrong('EEXIST', 'cp', at(b)); if (o.force === false) return; } mkdirSync(path.dirname(at(b)), { recursive: true }); copyFileSync(a, b); };
export const realpathSync = (p0) => { const p = at(p0); if (mine(p)) { statSync(p); return p; } return call('realpath', { path: p }); }; realpathSync.native = realpathSync;
export const readlinkSync = (p) => call('readlink', { path: at(p) });
export const symlinkSync = (to, p) => { call('symlink', { path: change('symlink', at(p)), to }); };
export const chmodSync = (p, mode) => { call('chmod', { path: change('chmod', at(p)), mode: typeof mode === 'string' ? parseInt(mode, 8) : mode }); };
const ms = (t) => (t instanceof Date ? t.getTime() : Number(t) * 1000);
export const utimesSync = (p, a, m) => { call('utimes', { path: change('utime', at(p)), mtimeMs: ms(m) }); };
export const truncateSync = (p, n = 0) => { call('truncate', { path: change('open', at(p)), size: n }); };
export const mkdtempSync = (prefix) => { for (;;) { const p = `${prefix}${Math.random().toString(36).slice(2, 8).padEnd(6, 'x')}`; try { mkdirSync(p); return p; } catch (e) { if (e.code !== 'EEXIST') throw e; } } };
export const statfsSync = (p) => call('statfs', { path: at(p) });

// Open files: a place in a file, kept here.
const open = new Map(); let nextFd = 20;
export function openSync(p0, flags = 'r', mode) {
  const p = at(p0); let f = flags; if (typeof f === 'number') f = f & 128 ? 'wx' : f & 1024 ? 'a' : f & 512 || (f & 64) ? 'w' : f & 3 ? 'r+' : 'r';
  if (/^[wa]/.test(f)) writeFileSync(p, '', { flag: f.replace('+', ''), mode }); else { const s = statSync(p); if (s.isDirectory()) throw wrong('EISDIR', 'open', p); if (f !== 'r') change('open', p); }
  open.set(++nextFd, { path: p, pos: 0, append: f.startsWith('a') }); return nextFd;
}
const file = (fd) => { const f = open.get(fd); if (!f) throw Object.assign(new Error('EBADF: bad file descriptor'), { code: 'EBADF' }); return f; };
export const closeSync = (fd) => { file(fd); open.delete(fd); };
export const fstatSync = (fd) => statSync(file(fd).path);
export const fsyncSync = () => {};
export function readSync(fd, buf, a = 0, len, pos) { const f = file(fd); let off = a; if (a && typeof a === 'object') ({ offset: off = 0, length: len, position: pos } = a); const n = len ?? buf.byteLength - off; const b = n ? bytes(f.path, pos ?? f.pos, n) : new Uint8Array(0); new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).set(b, off); if (pos == null) f.pos += b.length; return b.length; }
export function writeSync(fd, d, a, len, pos) { const f = file(fd); const strEnc = typeof d === 'string' ? (typeof a === 'string' ? a : (typeof len === 'string' ? len : undefined)) : undefined; const b = typeof d === 'string' ? Buffer.from(d, strEnc) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength).subarray(a || 0, (a || 0) + (len ?? d.byteLength)); const p = typeof d === 'string' ? (typeof a === 'number' ? a : null) : pos; if (f.append) call('write', { path: f.path, flag: 'a', data: toBase64(b) }); else { call('write', { path: f.path, flag: 'r+', pos: p ?? f.pos, data: toBase64(b) }); if (p == null) f.pos += b.length; } return b.length; }
const readAll = (fd, o) => { const f = file(fd); const b = bytes(f.path, f.pos); f.pos += b.length; return encOf(o) ? b.toString(encOf(o)) : b; };

export class ReadStream extends Readable {
  constructor(p, o = {}) { const opt = typeof o === 'string' ? { encoding: o } : o; super({ highWaterMark: opt.highWaterMark || 256 * 1024 }); this.path = at(p); this.pos = opt.start || 0; this.end = opt.end ?? Infinity; this.bytesRead = 0; if (opt.encoding) this.setEncoding(opt.encoding); queueMicrotask(() => { try { statSync(this.path); this.emit('open'); this.emit('ready'); } catch (e) { this.destroy(e); } }); }
  _read(n) { setTimeout(() => { if (this.destroyed) return; try { const want = Math.min(n, this.end - this.pos + 1); const b = want > 0 ? bytes(this.path, this.pos, want) : []; this.pos += b.length; this.bytesRead += b.length; this.push(b.length ? b : null); } catch (e) { this.destroy(Object.assign(e, { syscall: 'read' })); } }, 0); }
  close() { this.destroy(); }
}
export class WriteStream extends Writable {
  constructor(p, o = {}) { super({ highWaterMark: 1024 * 1024 }); this.path = at(p); this.bytesWritten = 0; this.flags = o?.flags || 'w'; try { this.fd = openSync(this.path, this.flags, o?.mode); if (o?.start) open.get(this.fd).pos = o.start; } catch (e) { queueMicrotask(() => this.destroy(e)); } queueMicrotask(() => { if (!this.destroyed) { this.emit('open', this.fd); this.emit('ready'); } }); }
  _write(c, e, done) { setTimeout(() => { try { this.bytesWritten += writeSync(this.fd, c); done(); } catch (x) { done(x); } }, 0); }
  _destroy(e, done) { if (this.fd) { try { closeSync(this.fd); } catch { /* closed */ } this.fd = 0; } done(e); }
  close(done) { if (done) this.once('close', done); this.end(); }
}
export const createReadStream = (p, o) => new ReadStream(p, o);
export const createWriteStream = (p, o) => new WriteStream(p, typeof o === 'string' ? {} : o);
export const watch = () => Object.assign(new EventEmitter(), { close() {}, ref() {}, unref() {} }); // (nobody else changes the app's files)
export const watchFile = () => {}; export const unwatchFile = () => {};

// The same with a promise, and with a callback
class FileHandle {
  constructor(fd) { this.fd = fd; }
  async read(b, off, len, pos) { if (b && !ArrayBuffer.isView(b)) ({ buffer: b, offset: off, length: len, position: pos } = b); b ||= Buffer.alloc(16384); return { bytesRead: readSync(this.fd, b, off || 0, len ?? undefined, pos), buffer: b }; }
  async write(d, off, len, pos) { return { bytesWritten: writeSync(this.fd, d, off, len, pos), buffer: d }; }
  async stat() { return fstatSync(this.fd); } async readFile(o) { return readAll(this.fd, o); } async writeFile(d) { writeSync(this.fd, d); } async appendFile(d) { writeSync(this.fd, d); }
  async truncate(n) { truncateSync(file(this.fd).path, n); } async utimes(a, m) { utimesSync(file(this.fd).path, a, m); } async chmod(m) { chmodSync(file(this.fd).path, m); } async sync() {} async datasync() {}
  createReadStream(o) { return new ReadStream(file(this.fd).path, o); }
  async close() { if (open.has(this.fd)) closeSync(this.fd); }
  async [Symbol.asyncDispose]() { await this.close(); }
}
const sync = { stat: statSync, lstat: lstatSync, access: accessSync, readFile: readFileSync, writeFile: writeFileSync, appendFile: appendFileSync, readdir: readdirSync, mkdir: mkdirSync, rm: rmSync, unlink: unlinkSync, rmdir: rmdirSync, rename: renameSync, copyFile: copyFileSync, cp: cpSync, realpath: realpathSync, readlink: readlinkSync, symlink: symlinkSync, chmod: chmodSync, utimes: utimesSync, truncate: truncateSync, mkdtemp: mkdtempSync, statfs: statfsSync };
export const promises = Object.fromEntries(Object.entries(sync).map(([n, f]) => [n, async (...a) => f(...a)]));
promises.open = async (p, flags, mode) => new FileHandle(openSync(p, flags, mode)); promises.constants = constants; promises.watch = async function* none() { /* nothing changes */ };
const called = Object.fromEntries([...Object.entries(sync), ['open', openSync], ['close', closeSync], ['read', readSync], ['fstat', fstatSync]].map(([n, f]) => [n, (...a) => { const done = a.pop(); let r; try { r = f(...a); } catch (e) { queueMicrotask(() => done(e)); return; } queueMicrotask(() => done(null, r)); }]));
export const { rm, unlink, stat, readFile, writeFile, readdir, mkdir } = called;
export default { ...called, statSync, lstatSync, existsSync, accessSync, readFileSync, writeFileSync, appendFileSync, readdirSync, mkdirSync, rmSync, unlinkSync, rmdirSync, renameSync, copyFileSync, cpSync, realpathSync, readlinkSync, symlinkSync, chmodSync, utimesSync, truncateSync, mkdtempSync, statfsSync, openSync, closeSync, fstatSync, fsyncSync, readSync, writeSync, createReadStream, createWriteStream, ReadStream, WriteStream, watch, watchFile, unwatchFile, constants, promises, Stats, Dirent };
