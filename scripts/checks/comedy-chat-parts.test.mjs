// Comedy Chat, the Android app (android/README.md), part by part and without a phone: the stand-ins for Node's modules give
// what Node itself gives, the one file made of all modules runs like the modules, and both sides of Android's part know the
// same calls. The app as a whole: comedy-chat.test.mjs. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import stream from 'node:stream';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createPhone } from '../../android/dev.mjs';
import { SIGNED_BY, apkFilename, bundled, pageFiles, sourcesOf } from '../../android/files.mjs';
import { pickPlatformAsset } from '../../lib/selfupdate.js';
import { COMMANDS } from '../../public/commands.js';
import { PHONE_COMMANDS, PHONE_WORDS, phoneStarters } from '../../public/phone.js';
import { readCatalog, readLanguage } from '../i18n/build.mjs';
import { androidFiles, checkFiles, releaseFiles, releaseNotes } from '../release/files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-chat-parts-'))); after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
// Android's side, played by this PC; the stand-ins find it where the app has it.
const phone = createPhone({ home: path.join(tmp, 'phone') }); globalThis.ComedyPhone = { claim: () => 'key', call: (key, what, json) => { assert.equal(key, 'key'); return JSON.stringify(phone.call(what, JSON.parse(json))); } };
globalThis.location ??= { origin: 'https://app.test', href: 'https://app.test/' }; globalThis.__appFiles = { 'server.js': 5, 'lib/a.js': 7, 'public/index.html': 9 };
const mine = (n) => import(pathToFileURL(path.join(ROOT, 'android', 'web', 'node', `${n}.js`)));
const bytes = (b) => Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('hex');

test('paths: the same as Node, on Linux and on Windows', async () => {
  const p = await mine('path'); const list = ['', '.', '..', '/', '/a', '/a/', '/a/b/../c', 'a/b/c.txt', './x', '../x/y', '/a//b///c', 'a/.hidden', 'a.b.c', '/a/b.tar.gz', 'C:\\Users\\me\\x.txt', 'C:/a/b', '\\\\srv\\share\\d\\f', 'c:rel', 'a/b/', '/..', 'ü/ß.md'];
  for (const [ours, real] of [[p.posix, path.posix], [p.win32, path.win32]]) {
    for (const a of list) { for (const f of ['normalize', 'basename', 'dirname', 'extname', 'isAbsolute']) assert.equal(ours[f](a), real[f](a), `${f}(${a})`); for (const b of list) if (real === path.posix || !/^c:/i.test(b) && a !== 'c:rel') assert.equal(ours.join(a, b), real.join(a, b), `join(${a}, ${b})`); } // (Windows: not two drives in one path)
    assert.equal(ours.basename('/a/b.txt', '.txt'), real.basename('/a/b.txt', '.txt')); assert.deepEqual({ ...ours.parse('/a/b/c.tar.gz') }, { ...real.parse('/a/b/c.tar.gz') }); assert.equal(ours.format({ dir: '/a', base: 'b' }), real.format({ dir: '/a', base: 'b' }));
  }
  for (const [a, b] of [['/a/b/c', '/a/d'], ['/a', '/a/b'], ['/a/b', '/a/b'], ['/x/y', '/']]) assert.equal(p.posix.relative(a, b), path.posix.relative(a, b)); assert.equal(p.posix.resolve('/a', '../b', 'c'), path.posix.resolve('/a', '../b', 'c')); assert.throws(() => p.join('a', null), { code: 'ERR_INVALID_ARG_TYPE' });
});

test('buffers: every encoding, number and search as in Node', async () => {
  const { Buffer: B } = await mine('buffer'); const text = 'Grüße, 世界 🎭 \u0000 end'; const raw = crypto.randomBytes(300);
  for (const e of ['utf8', 'hex', 'base64', 'base64url', 'latin1', 'utf16le']) { assert.equal(B.from(raw).toString(e), raw.toString(e), e); const s = Buffer.from(text).toString(e); assert.equal(bytes(B.from(s, e)), bytes(Buffer.from(s, e)), e); }
  const a = B.alloc(40); const b = Buffer.alloc(40); let at = 0; for (const [n, v] of [['UInt8', 200], ['Int16LE', -300], ['UInt16BE', 65000], ['UInt32LE', 4e9], ['Int32BE', -5], ['BigUInt64LE', 12345678901234567890n], ['DoubleLE', Math.PI], ['FloatLE', 0.5]]) { const x = a[`write${n}`](v, at); assert.equal(x, b[`write${n}`](v, at)); assert.equal(a[`read${n}`](at), b[`read${n}`](at), n); at = x; }
  assert.equal(bytes(a), bytes(b)); assert.throws(() => a.readUInt32LE(38), { code: 'ERR_OUT_OF_RANGE' }); a.writeUIntBE(0x123456, 0, 3); assert.equal(a.readUIntBE(0, 3), 0x123456);
  const h = B.from(raw); const r = Buffer.from(raw); for (const n of [raw.subarray(100, 104), raw[7], raw.subarray(296).toString('latin1')]) { assert.equal(h.indexOf(n, 0, 'latin1'), r.indexOf(n, 0, 'latin1')); assert.equal(h.lastIndexOf(n, undefined, 'latin1'), r.lastIndexOf(n, undefined, 'latin1')); }
  assert.equal(bytes(B.concat([B.from('ab'), B.from('cd')], 3)), '616263'); assert.equal(B.byteLength('€'), 3); assert.ok(B.from('x').equals(Buffer.from('x'))); assert.equal(JSON.stringify(B.from('hi')), JSON.stringify(Buffer.from('hi'))); assert.equal(h.slice(1, 3).buffer, h.buffer, 'a slice is the same memory');
});

test('checksums, locked keys and packing: what one side writes, the other reads', async () => {
  const c = await mine('crypto'); const z = await mine('zlib'); const data = Buffer.from('Tomatoes and rice. '.repeat(5000)); const key = crypto.randomBytes(32); const iv = crypto.randomBytes(12);
  for (const a of ['md5', 'sha1', 'sha256', 'sha512']) { assert.equal(c.createHash(a).update('ab').update(data).digest('hex'), crypto.createHash(a).update('ab').update(data).digest('hex')); assert.equal(c.createHmac(a, 'k').update(data).digest('base64'), crypto.createHmac(a, 'k').update(data).digest('base64')); }
  const lock = c.createCipheriv('aes-256-gcm', key, iv); const locked = Buffer.concat([lock.update('secret ü', 'utf8'), lock.final()]); const open = crypto.createDecipheriv('aes-256-gcm', key, iv); open.setAuthTag(lock.getAuthTag()); assert.equal(Buffer.concat([open.update(locked), open.final()]).toString(), 'secret ü');
  const other = crypto.createCipheriv('aes-256-gcm', key, iv); const theirs = Buffer.concat([other.update('back'), other.final()]); const back = c.createDecipheriv('aes-256-gcm', key, iv); back.setAuthTag(other.getAuthTag()); assert.equal(Buffer.concat([back.update(theirs), back.final()]).toString(), 'back');
  const bad = c.createDecipheriv('aes-256-gcm', key, iv); bad.setAuthTag(Buffer.alloc(16)); bad.update(theirs); assert.throws(() => bad.final());
  // The password of Export All (lib/everything.js): the same key on a phone and on a PC
  for (const o of [{ N: 1024, r: 8, p: 1 }, { N: 2048, r: 8, p: 2 }]) assert.equal(bytes(await c.scryptOf('pässword', Buffer.from('salt'), 32, o)), bytes(crypto.scryptSync('pässword', 'salt', 32, o)));
  assert.equal(bytes(z.inflateSync(zlib.deflateSync(data))), bytes(data)); assert.equal(bytes(zlib.inflateRawSync(z.deflateRawSync(data, { level: 6 }))), bytes(data)); assert.equal(bytes(z.gunzipSync(zlib.gzipSync(data))), bytes(data)); assert.equal(z.crc32(data, 7), zlib.crc32(data, 7));
  const pack = z.createDeflateRaw(); const parts = []; const got = (async () => { for await (const p of pack) parts.push(p); })(); for (let i = 0; i < data.length; i += 7000) if (!pack.write(data.subarray(i, i + 7000))) await new Promise((r) => { pack.once('drain', r); }); pack.end(); await got; assert.equal(bytes(zlib.inflateRawSync(Buffer.concat(parts))), bytes(data));
  const broken = z.createInflateRaw(); let said = ''; broken.on('error', (e) => { said = e.code; }); broken.write(Buffer.from('this is no packed data at all')); broken.end(); await new Promise((r) => { broken.once('close', r); setTimeout(r, 2000); }); assert.equal(said, 'Z_DATA_ERROR');
});

test('files: written, read, listed, moved and refused as in Node', async () => {
  const f = (await mine('fs')).default; const p = (await mine('fs-promises')).default; const d = '/phone/box'; const real = path.join(tmp, 'real'); fs.mkdirSync(real);
  const same = (what) => { const run = (m, base) => { try { return JSON.stringify(what(m, base)) ?? 'nothing'; } catch (e) { return `${e.code}`; } }; assert.equal(run(f, d), run(fs, real), String(what)); }; f.mkdirSync(d, { recursive: true });
  for (const what of [
    (m, b) => m.writeFileSync(`${b}/a.txt`, 'Grüße'), (m, b) => m.readFileSync(`${b}/a.txt`, 'utf8'), (m, b) => m.readFileSync(`${b}/a.txt`).length, (m, b) => m.appendFileSync(`${b}/a.txt`, '!'), (m, b) => m.readFileSync(`${b}/a.txt`, 'latin1'), (m, b) => m.readFileSync(`${b}/none`), (m, b) => m.statSync(`${b}/none`), (m, b) => m.existsSync(`${b}/none`),
    (m, b) => m.writeFileSync(`${b}/a.txt`, 'x', { flag: 'wx' }), (m, b) => m.mkdirSync(`${b}/a.txt`), (m, b) => m.mkdirSync(`${b}/x/y`), (m, b) => { m.mkdirSync(`${b}/x/y`, { recursive: true }); }, (m, b) => m.mkdirSync(`${b}/x`), (m, b) => m.readdirSync(b).sort(), (m, b) => m.readdirSync(b, { withFileTypes: true }).map((e) => [e.name, e.isDirectory(), e.isFile()]).sort(), (m, b) => m.rmdirSync(`${b}/x`),
    (m, b) => { m.renameSync(`${b}/a.txt`, `${b}/x/b.txt`); return m.readdirSync(`${b}/x`).sort(); }, (m, b) => { m.copyFileSync(`${b}/x/b.txt`, `${b}/c.txt`); return m.statSync(`${b}/c.txt`).size; }, (m, b) => m.copyFileSync(`${b}/x/b.txt`, `${b}/c.txt`, m.constants.COPYFILE_EXCL), (m, b) => m.rmSync(`${b}/none`), (m, b) => { m.rmSync(`${b}/none`, { force: true }); }, (m, b) => m.rmSync(`${b}/x`), (m, b) => { m.rmSync(`${b}/x`, { recursive: true }); return m.existsSync(`${b}/x`); },
    (m, b) => { const h = m.openSync(`${b}/c.txt`, 'r+'); const buf = Buffer.alloc(4); const n = m.readSync(h, buf, 0, 4, 1); m.writeSync(h, Buffer.from('ZZ'), 0, 2, 0); m.closeSync(h); return [n, buf.toString('hex'), m.readFileSync(`${b}/c.txt`, 'hex')]; }, (m, b) => { m.utimesSync(`${b}/c.txt`, 1e9, 1e9); return m.statSync(`${b}/c.txt`).mtimeMs; }, (m, b) => { m.truncateSync(`${b}/c.txt`, 2); return m.statSync(`${b}/c.txt`).size; },
  ]) same(what);
  const h = await p.open(`${d}/big`, 'w'); await h.write(Buffer.alloc(100000, 'q'), 0, 100000, 0); await h.close(); let n = 0; for await (const c of f.createReadStream(`${d}/big`, { highWaterMark: 30000 })) n += c.length; assert.equal(n, 100000);
  const { pipeline } = await mine('stream-promises'); await pipeline(f.createReadStream(`${d}/big`), f.createWriteStream(`${d}/copy`)); assert.equal(f.statSync(`${d}/copy`).size, 100000); await assert.rejects(pipeline(f.createReadStream(`${d}/none`), f.createWriteStream(`${d}/x`)), { code: 'ENOENT' });
  // The app's own files can be read and listed, never changed
  assert.deepEqual(f.readdirSync('/app').sort(), ['lib', 'public', 'server.js']); assert.equal(f.statSync('/app/lib/a.js').size, 7); assert.ok(f.statSync('/app/lib').isDirectory()); assert.throws(() => f.writeFileSync('/app/server.js', ''), { code: 'EROFS' }); assert.throws(() => f.rmSync('/app/lib', { recursive: true }), { code: 'EROFS' });
});

test('streams and events: order, waiting and failing as in Node', async () => {
  const run = async (S) => {
    const log = []; const t = new S.Transform({ transform(c, e, done) { setTimeout(() => done(null, String(c).toUpperCase()), 1); }, flush(done) { done(null, '.'); } }); const w = new S.Writable({ write(c, e, done) { log.push(String(c)); setTimeout(done, 1); } });
    await new Promise((ok, no) => { S.pipeline(S.Readable.from(['a', 'b', 'c']), t, w, (e) => (e ? no(e) : ok())); }); let all = ''; for await (const c of S.Readable.from(['x', 'y'])) all += c; log.push(all);
    const broken = new S.Readable({ read() { this.destroy(new Error('gone')); } }); broken.on('error', () => {}); try { for await (const c of broken) log.push(String(c)); } catch (e) { log.push(e.message); }
    const late = new S.Writable({ write: (c, e, done) => done() }); late.on('error', (e) => log.push(e.code)); late.end('x'); await new Promise((r) => { late.on('finish', r); }); return log;
  };
  assert.deepEqual(await run(await mine('stream')), await run(stream)); const { EventEmitter: E } = await mine('events'); const e = new E(); const seen = []; const f = (x) => seen.push(x); e.once('a', f); e.on('a', f); e.emit('a', 1); e.emit('a', 2); e.off('a', f); e.emit('a', 3); assert.deepEqual(seen, [1, 1, 2]); assert.throws(() => e.emit('error', new Error('nobody listens')), /nobody listens/);
});

test('no other program starts on a phone, and the server’s code hears it as on a PC without that program', async () => {
  const c = await mine('child_process'); const u = await mine('util'); await assert.rejects(u.promisify(c.execFile)('git', ['--version']), { code: 'ENOENT' }); assert.throws(() => c.execFileSync('git'), { code: 'ENOENT' }); assert.equal(c.spawnSync('git').error.code, 'ENOENT');
  const p = c.spawn('git', []); assert.equal(await new Promise((r) => { p.on('error', (e) => r(e.code)); }), 'ENOENT'); const n = await mine('net'); assert.deepEqual(['1.2.3.4', '::1', 'fe80::1', '256.1.1.1', 'a.b'].map(n.isIP), [4, 6, 6, 0, 0]);
});

test('one file of all modules runs like the modules: circles, values that change, names passed on', async () => {
  const dir = path.join(tmp, 'mods'); fs.mkdirSync(dir); const files = {
    'main.mjs': "import def, { count, up, names } from './a.mjs'; import * as all from './star.mjs'; import { even } from './even.mjs'; export { count as shown };\nconst log = [count]; up(); log.push(count, def(), typeof all.default, Object.keys(all).sort().join(), even(7), names.count);\n{ const count = 'inner'; log.push(count); const o = { up }; log.push(typeof o.up); }\nconst late = await import('./late.mjs'); log.push(late.default, late.when(), import.meta.url.length > 5); globalThis.__result = log;",
    'a.mjs': "export let count = 1; export function up() { count += 1; } export default function () { return `n${count}`; } export const names = { count: 'as a property' };",
    'even.mjs': "import { odd } from './odd.mjs'; export function even(n) { return n === 0 ? true : odd(n - 1); }", 'odd.mjs': "import { even } from './even.mjs'; export const odd = (n) => (n === 0 ? false : even(n - 1));",
    'star.mjs': "export * from './a.mjs'; export * as inner from './odd.mjs'; export const own = 1; const x = 2; export { x as 'a name', x as default };", 'late.mjs': "import { count } from './a.mjs'; export default class Late {} export const when = () => count;".replace('export default class Late {}', "export default 'late';"),
  };
  for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), t); await import(pathToFileURL(path.join(dir, 'main.mjs'))); const real = globalThis.__result; delete globalThis.__result; assert.equal(real.length, 12);
  const maker = path.join(tmp, 'make.mjs'); fs.writeFileSync(maker, `import { bundle } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'android', 'bundle.mjs')).href)}; const sources = ${JSON.stringify(Object.fromEntries(Object.entries(files).map(([n, t]) => [`/${n}`, t])))}; process.stdout.write(bundle({ starts: ['/main.mjs'], sources, link: (at, to) => new URL(to, 'http://x' + at).pathname }).code);`);
  const code = await new Promise((ok, no) => { execFile(process.execPath, ['--expose-internals', maker], { encoding: 'utf8' }, (e, out, err) => (e ? no(new Error(err)) : ok(out))); }); const box = { console, location: { origin: 'https://x' }, setTimeout }; box.globalThis = box; vm.runInNewContext(code, box); for (let i = 0; i < 200 && !box.__result; i++) await new Promise((r) => { setTimeout(r, 10); }); assert.deepEqual([...(box.__result || [])], real);
});

test('both sides of the app are made into one file each, with everything they import in it', { timeout: 60000 }, async () => {
  for (const [side, must] of [['page', ['/app.js', '/boot.js', '/phone.js', '/i18n.js']], ['server', ['/__app/engine.js', '/engine/server.js', '/engine/lib/routes/chats.js', '/__app/node/fs.js']]]) {
    const { sources } = sourcesOf(side); for (const f of must) assert.ok(f in sources, `${side}: ${f}`); const code = await bundled(side); for (const f of Object.keys(sources)) assert.ok(code.includes(`// ${f}\n`), `${side}: ${f} isn’t in the file`); new vm.Script(code, { filename: `${side}.js` });
  }
  const html = pageFiles()['index.html']; assert.match(html, /<meta charset="utf-8">\s*<script src="\/__app\/page\.js">/, 'the phone’s side runs before anything of the page'); assert.ok(html.includes('href="/phone.css"') && html.includes('/__app/page-all.js') && !html.includes('src="/app.js"'), 'index.html has changed: android/files.mjs looks for the old lines');
});

test('Android and the stand-in on this PC know the same calls', () => {
  const java = fs.readFileSync(path.join(ROOT, 'android', 'java', 'comedy', 'harness', 'chat', 'Phone.java'), 'utf8'); const there = new Set([...java.matchAll(/case "(\w+)":/g)].map((m) => m[1]));
  const web = path.join(ROOT, 'android', 'web'); const used = new Set(fs.readdirSync(web, { recursive: true }).filter((f) => f.endsWith('.js')).flatMap((f) => [...fs.readFileSync(path.join(web, f), 'utf8').matchAll(/\bcall\('(\w+)'/g)].map((m) => m[1])));
  for (const w of used) { assert.ok(there.has(w), `Phone.java doesn’t know “${w}”`); assert.notEqual(phone.call(w, {}).message, 'does[what] is not a function', `dev.mjs doesn’t know “${w}”`); }
  assert.match(java, /MessageDigest\.isEqual\(mine/, 'a call without the key is refused: pages an AI wrote see this object, too');
});

test('what a phone says and offers: every text in ten languages, every command a real one', () => {
  const en = readCatalog(); const texts = new Set([...en.values()].map((t) => t.replace(/:t\}/g, '}'))); const pairs = [...PHONE_WORDS]; for (const [pc, there] of pairs) { assert.ok(texts.has(pc), `not a text of the app any more: ${pc}`); assert.ok(texts.has(there), `not in en.txt: ${there}`); }
  const at = new Map([...en].map(([n, t]) => [t.replace(/:t\}/g, '}'), n])); for (const l of ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']) { const { strings } = readLanguage(l, en); const has = new Set(Object.keys(strings)); for (const t of [...pairs.map(([, x]) => x), ...phoneStarters().flat().filter((x) => !x.startsWith('/'))]) assert.ok(has.has(en.get(at.get(t))) || has.has(String(at.get(t))) || has.has(t), `${l}: ${t}`); }
  for (const c of PHONE_COMMANDS) assert.ok(COMMANDS.some((x) => x.c === c && x.in.includes('a')), `${c} isn’t a command of the app`);
  for (const gone of ['/agent', '/plan', '/goal', '/boost', '/perm', '/folder', '/terminal']) assert.ok(!PHONE_COMMANDS.has(gone));
});

test('every release has the app, and a computer never takes it for its own update', () => {
  const v = '1.2.3'; const apk = apkFilename(v); assert.equal(apk, 'comedy-chat-1.2.3-android.apk'); assert.deepEqual(androidFiles(v), [apk]); const as = (name, size) => ({ name, size, sha256: 'a'.repeat(64) });
  const pcs = Object.values(releaseFiles(v)).flat().map((n) => as(n, 1e8)); assert.deepEqual(checkFiles(v, [...pcs, as(apk, 12e6)], { android: true }), []); assert.deepEqual(checkFiles(v, pcs, { android: true }), [`${apk} is missing`]); assert.match(checkFiles(v, [...pcs, as(apk, 9000)], { android: true }).join(), /too small/);
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'release', 'files.mjs'), 'utf8'), /checkFiles\(version, files, \{ android: true \}\)/, 'the release job looks for it'); assert.ok(releaseNotes(v).includes(`\`${apk}\``));
  for (const [platform, arch] of [['win32', 'x64'], ['darwin', 'arm64'], ['darwin', 'x64'], ['linux', 'x64']]) { assert.match(pickPlatformAsset([{ name: apk }, ...pcs], { platform, arch }).name, /^comedy-harness-/); assert.ok(!pickPlatformAsset([{ name: apk }], { platform, arch })); }
});

test('the signing key: only a release from main or a version tag gets it, and it is in no file of the project', async () => {
  const dir = path.join(ROOT, '.github', 'workflows'); const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n'); for (const f of fs.readdirSync(dir)) if (f !== 'build.yml') assert.doesNotMatch(read(f), /ANDROID_KEYSTORE|android-release/, f);
  const yml = read('build.yml'); const job = (n) => new RegExp(`\\n  ${n}:\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|\\n  #|$)`).exec(yml)[1]; const android = job('android');
  assert.ok(android.includes("environment: ${{ github.event_name != 'pull_request' && 'android-release' || '' }}")); assert.doesNotMatch(android, /: write/); assert.match(job('linux'), /needs: \[plan, android\]/, 'the release waits for linux, and so for the app');
  const steps = android.split(/\n      - /); const secret = steps.filter((x) => x.includes('secrets.')); assert.equal(secret.length, 1); assert.match(secret[0], /^name: Build and sign the app\n        if: github\.event_name != 'pull_request'\n/); assert.match(secret[0], /trap 'rm -f/, 'the key’s file is gone afterwards'); assert.equal(yml.split('secrets.ANDROID').length, 3);
  assert.match(SIGNED_BY, /^[0-9a-f]{64}$/); assert.match(fs.readFileSync(path.join(ROOT, 'android', 'build.mjs'), 'utf8'), /if \(process\.env\.COMEDY_ANDROID_KEYSTORE && by !== SIGNED_BY\) \{ fs\.rmSync\(apk\);/, 'an app that another key signed never goes out');
  const files = await new Promise((ok) => { execFile('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }, (e, out) => ok(e ? '' : out)); }); assert.doesNotMatch(files, /\.(p12|pfx|jks|keystore)$/m);
});
