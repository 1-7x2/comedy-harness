// Builds Comedy Chat for Android: dist/comedy-chat-<version>-android.apk. No Gradle and no packages, only Google's own tools (the
// "platform", "build tools" and Java) and this project's files.
//   node android/build.mjs                 signed with a key made on this PC, for trying it out
//   ANDROID_HOME=<folder>                  where the tools are, when it isn't one of the usual places
//   COMEDY_ANDROID_KEYSTORE, COMEDY_ANDROID_KEYSTORE_PASSWORD    the key for a release. Every later version needs the same one.
//   COMEDY_VERSION=<version>               the number of the release (build.yml); otherwise the newest release this folder has
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { unzip } from '../lib/extract.js';
import { gitVersion } from '../lib/selfupdate.js';
import { ROOT, SIGNED_BY, apkFilename, appFiles, bundled, pageFiles } from './files.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const win = process.platform === 'win32'; const exe = (n) => (win ? `${n}.exe` : n);
const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, path.join(os.homedir(), 'Tools', 'Android', 'Sdk'), win ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk') : path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk')].find((d) => d && fs.existsSync(path.join(d, 'build-tools')));
if (!sdk) { console.error('The Android tools aren’t on this PC. Set ANDROID_HOME to their folder.'); process.exit(1); }
const newest = (dir) => path.join(dir, fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1));
const tools = newest(path.join(sdk, 'build-tools')); const jar = path.join(newest(path.join(sdk, 'platforms')), 'android.jar');
const run = (cmd, args) => new Promise((ok) => { execFile(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 1e8 }, (e, said, err) => { if (e) { console.error(`${path.basename(cmd)}: ${said}${err || e.message}`); process.exit(1); } ok(said); }); });
const java = (name, ...args) => run('java', ['-cp', path.join(tools, 'lib', `${name}.jar`), ...args]); // (its .bat files would ask cmd.exe)
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); const version = /^\d+\.\d+\.\d+$/.exec(process.env.COMEDY_VERSION || gitVersion(ROOT) || pkg.version)?.[0]; if (!version) { console.error(`COMEDY_VERSION=${process.env.COMEDY_VERSION}: not a version like 1.2.3.`); process.exit(1); } const [a, b, c] = version.split('.').map(Number);
const out = path.join(ROOT, 'dist', 'android'); fs.rmSync(out, { recursive: true, force: true }); for (const d of ['classes', 'dex']) fs.mkdirSync(path.join(out, d), { recursive: true });
const at = (...p) => path.join(out, ...p);

// A ZIP written at once, from memory. An APK is one, and Android wants its resource table in it as it is, not packed.
function zip(entries) {
  const parts = []; const list = []; let at = 0; const u = (n, v) => { const x = Buffer.alloc(n); if (n === 2) x.writeUInt16LE(v); else x.writeUInt32LE(v); return x; };
  for (const [name, data] of entries) {
    const n = Buffer.from(name); const small = /\.(arsc|png|webp|jpg|woff2)$/.test(name) ? data : zlib.deflateRawSync(data); const packed = small.length < data.length; const body = packed ? small : data;
    const same = Buffer.concat([u(2, 20), u(2, 0x0800), u(2, packed ? 8 : 0), u(2, 0), u(2, 0x21), u(4, zlib.crc32(data)), u(4, body.length), u(4, data.length), u(2, n.length), u(2, 0)]);
    parts.push(u(4, 0x04034b50), same, n, body); list.push(u(4, 0x02014b50), u(2, 20), same, u(2, 0), u(2, 0), u(2, 0), u(4, 0), u(4, at), n); at += 4 + same.length + n.length + body.length;
  }
  const end = Buffer.concat(list); return Buffer.concat([...parts, end, u(4, 0x06054b50), u(2, 0), u(2, 0), u(2, entries.length), u(2, entries.length), u(4, end.length), u(4, at), u(2, 0)]);
}
const below = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)); const name = (dir, f) => path.relative(dir, f).replaceAll('\\', '/');

// The manifest, the icon and the theme; and at the same time the few Java files
const looks = async () => {
  await run(path.join(tools, exe('aapt2')), ['compile', '--dir', path.join(HERE, 'res'), '-o', at('res.zip')]);
  await run(path.join(tools, exe('aapt2')), ['link', '-o', at('base.apk'), '-I', jar, '--manifest', path.join(HERE, 'AndroidManifest.xml'), '--min-sdk-version', '26', '--target-sdk-version', '36', '--version-code', String(a * 1e6 + b * 1e3 + c), '--version-name', version, ...(process.env.COMEDY_ANDROID_KEYSTORE ? [] : ['--debug-mode']), at('res.zip')]);
};
const program = async () => {
  await run('javac', ['-encoding', 'UTF-8', '-source', '8', '-target', '8', '-Xlint:-options', '-nowarn', '-bootclasspath', jar, '-classpath', path.join(tools, 'core-lambda-stubs.jar'), '-d', at('classes'), ...below(path.join(HERE, 'java'))]);
  await java('d8', 'com.android.tools.r8.D8', '--min-api', '26', '--lib', jar, '--output', at('dex'), ...below(at('classes')));
};
const [page, server] = await Promise.all([bundled('page'), bundled('server'), looks(), program()]);

// All of it in one file: assets/app (server, page, skills), assets/web (the phone's side), assets/page (made for the app)
const files = appFiles(); const web = path.join(HERE, 'web'); const about = Buffer.from(JSON.stringify({ ...pkg, version }, null, 2)); files['package.json'] = about.length; // (releases get their number when they are built: package.json in the repository has an old one)
fs.writeFileSync(at('app.apk'), zip([
  ...[...unzip(fs.readFileSync(at('base.apk')))].map(([n, read]) => [n, read()]), ['classes.dex', fs.readFileSync(at('dex', 'classes.dex'))],
  ...Object.keys(files).map((f) => [`assets/app/${f}`, f === 'package.json' ? about : fs.readFileSync(path.join(ROOT, f))]), ...below(web).map((f) => [`assets/web/${name(web, f)}`, fs.readFileSync(f)]),
  ...Object.entries({ ...pageFiles(), '__app/files.js': `window.__appFiles = ${JSON.stringify(files)};`, '__app/page-all.js': page, '__app/server-all.js': server }).map(([f, text]) => [`assets/page/${f}`, Buffer.from(text)]),
]));
await run(path.join(tools, exe('zipalign')), ['-f', '-p', '4', at('app.apk'), at('aligned.apk')]);

let key = process.env.COMEDY_ANDROID_KEYSTORE; const pass = key ? process.env.COMEDY_ANDROID_KEYSTORE_PASSWORD : 'android';
if (!key) { key = path.join(os.homedir(), '.android', 'debug.keystore'); if (!fs.existsSync(key)) { fs.mkdirSync(path.dirname(key), { recursive: true }); await run('keytool', ['-genkeypair', '-keystore', key, '-storepass', pass, '-keypass', pass, '-alias', 'androiddebugkey', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Android Debug,O=Android,C=US']); } }
const apk = path.join(ROOT, 'dist', apkFilename(version)); process.env.COMEDY_APK_PASS = pass || '';
await java('apksigner', 'com.android.apksigner.ApkSignerTool', 'sign', '--ks', key, '--ks-pass', 'env:COMEDY_APK_PASS', '--out', apk, at('aligned.apk'));
const by = /certificate SHA-256 digest: ([0-9a-f]{64})/.exec(await java('apksigner', 'com.android.apksigner.ApkSignerTool', 'verify', '--print-certs', apk))?.[1];
if (process.env.COMEDY_ANDROID_KEYSTORE && by !== SIGNED_BY) { fs.rmSync(apk); console.error(`This isn’t the key of Comedy Chat (${by}). Nobody who has the app could install this as an update.`); process.exit(1); }
console.log(`${path.relative(ROOT, apk)}  ${(fs.statSync(apk).size / 1e6).toFixed(1)} MB, ${Object.keys(files).length} files, ${by === SIGNED_BY ? 'signed for a release' : 'signed for trying it out'}`);
