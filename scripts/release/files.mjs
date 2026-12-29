// The files a release is made of. build.yml's build jobs write down what they built (`list`), and its release job
// checks that the whole set is there and writes SHA256SUMS (`check`). On a pull request only those lists travel
// between the jobs, so checking a release costs no storage.
//   node scripts/release/files.mjs list <windows|linux|macos|android> <version> <out.json>
//   node scripts/release/files.mjs check <version> <folder with the lists, or with the files themselves> <SHA256SUMS>
//   node scripts/release/files.mjs notes <version>      the text above GitHub's own "What's Changed" list
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupFilename } from '../installer/windows.mjs';
import { dmgFilename } from '../installer/macos.mjs';
import { debFilename, tarFilename } from '../installer/linux.mjs';
import { formatBytes, releaseFilename } from '../installer/common.mjs';
import { apkFilename } from '../../android/files.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// Smaller than this is a broken build: every file holds the whole app, about 100 MB or more.
const MIN_BYTES = 40 * 1024 * 1024;
const MIN_APK_BYTES = 5 * 1024 * 1024; // (about 12 MB: Android brings the browser and there is no Node in it)

export function releaseFiles(version) {
  return {
    windows: [releaseFilename(version, 'windows', 'x64', 'zip'), setupFilename(version)],
    linux: [releaseFilename(version, 'linux', 'x64', 'zip'), debFilename(version, 'x64'), tarFilename(version, 'x64')],
    macos: [releaseFilename(version, 'macos', 'x64', 'zip'), releaseFilename(version, 'macos', 'arm64', 'zip'), dmgFilename(version, 'x64'), dmgFilename(version, 'arm64')],
  };
}

// Comedy Chat, the Android app: in every release beside the files of Comedy Harness.
export const androidFiles = (version) => [apkFilename(version)];

// What is wrong with a set of built files: missing ones, ones nobody expects, ones too small to hold the app.
// android: with the Android app, as in a release.
export function checkFiles(version, files, { minBytes = MIN_BYTES, android = false } = {}) {
  const apk = android ? androidFiles(version) : []; const want = [...Object.values(releaseFiles(version)).flat(), ...apk];
  const have = new Map();
  const duplicates = [];
  for (const f of files) {
    if (have.has(f.name)) duplicates.push(`${f.name} is duplicated`);
    else have.set(f.name, f);
  }
  return [
    ...want.filter((n) => !have.has(n)).map((n) => `${n} is missing`),
    ...duplicates,
    ...files.filter((f) => !want.includes(f.name)).map((f) => `${f.name} isn't one of the release's files`),
    ...files.filter((f) => want.includes(f.name) && !(Number.isFinite(f.size) && f.size >= (apk.includes(f.name) ? MIN_APK_BYTES : minBytes))).map((f) => `${f.name} is only ${Number.isFinite(f.size) ? formatBytes(f.size) : 'invalid size'}, too small to hold the app`),
    ...files.filter((f) => !/^[0-9a-f]{64}$/.test(f.sha256 || '')).map((f) => `${f.name} has no checksum`),
  ];
}
export const sumsText = (files) => `${[...files].sort((a, b) => (a.name < b.name ? -1 : 1)).map((f) => `${f.sha256}  ${f.name}`).join('\n')}\n`;

function sha256(file) {
  const h = crypto.createHash('sha256'); const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(4 * 1024 * 1024);
  try { for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
const describe = (file) => ({ name: path.basename(file), size: fs.statSync(file).size, sha256: sha256(file) });

export function releaseNotes(version) {
  const f = releaseFiles(version);
  const row = (name, setup, portable) => `| ${name} | ${setup.map((n) => `\`${n}\``).join(' or ')} | \`${portable}\` |`;
  return [
    '### Downloads', '',
    '| Platform | Setup | Portable |', '| --- | --- | --- |',
    row('Windows', [f.windows[1]], f.windows[0]),
    row('macOS (Apple Silicon)', [f.macos[3]], f.macos[1]),
    row('macOS (Intel)', [f.macos[2]], f.macos[0]),
    row('Linux', [f.linux[1], f.linux[2]], f.linux[0]),
    `| Android 8 or newer (Comedy Chat, for chats only) | \`${androidFiles(version)[0]}\` | |`,
    '',
    'The Update button in the desktop app gets this version by itself; on Android, install the new file over the old one, and your chats stay. `SHA256SUMS` lists every file\'s checksum. The setups aren\'t code-signed yet, so Windows or macOS may warn you the first time you open one.',
    '',
  ].join('\n');
}

function main([cmd, ...rest]) {
  if (cmd === 'list') {
    const [os, version, out] = rest;
    const byOs = releaseFiles(version);
    const names = os === 'android' ? androidFiles(version) : (Object.hasOwn(byOs, os) ? byOs[os] : null);
    if (!names) throw new Error(`Unknown platform "${os}".`);
    const missing = names.filter((n) => !fs.existsSync(path.join(ROOT, 'dist', n)));
    if (missing.length) throw new Error(`The build didn't make ${missing.join(', ')}.`);
    const files = names.map((n) => describe(path.join(ROOT, 'dist', n)));
    fs.writeFileSync(out, JSON.stringify(files, null, 2));
    for (const f of files) console.log(`${f.name} (${formatBytes(f.size)})`);
    return;
  }
  if (cmd === 'check') {
    const [version, dir, sums] = rest;
    const all = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
    const lists = all.filter((f) => f.endsWith('.json'));
    const files = lists.length ? lists.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8'))) : all.filter((f) => path.basename(f) !== 'SHA256SUMS').map(describe);
    const problems = checkFiles(version, files, { android: true });
    for (const p of problems) console.error(`::error::${p}`);
    if (problems.length) process.exit(1);
    fs.writeFileSync(sums, sumsText(files));
    for (const f of files) console.log(`${f.name} (${formatBytes(f.size)})`);
    return;
  }
  if (cmd === 'notes') { console.log(releaseNotes(rest[0])); return; }
  throw new Error('Usage: files.mjs list <os> <version> <out.json> | check <version> <folder> <SHA256SUMS> | notes <version>');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`::error::${e.message || e}`); process.exit(1); }
}
