// Puts the app that was just built (dist/) in place of the installed copy too, when this PC has one: the Start menu,
// the Applications folder and the app menu open the installed copy, so building dist/ alone changed nothing there and it
// kept its old version. update.bat and the macOS and Linux source update (lib/reopen.js) run it after a build.
//
//   node scripts/installer/installed.mjs
//
// It leaves the installed copy alone when it is newer than the build or already the same, when the build is not from
// main, when the copy is open, and when its folder also holds files of yours. Nothing is ever installed where no copy is.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compareVersions, swapReleaseAsset } from '../../lib/selfupdate.js';
import { spawnQuiet } from '../../lib/setup/apps.js';
import { appParts } from '../../lib/setup/appfiles.js';
import { placeWindowsApp, readRegValue, UNINSTALL_KEY } from '../../lib/setup/place.js';
import { defaultInstallDir, otherProcesses } from '../../lib/setup/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// build/version.json inside a packaged app's app.asar, or null. The archive starts with four sizes and a JSON list of its
// files; each file's bytes are at the offset the list says, after the list.
export function builtStamp(appDir) {
  const resources = /\.app$/i.test(appDir) ? path.join(appDir, 'Contents', 'Resources') : path.join(appDir, 'resources');
  let fd;
  try {
    fd = fs.openSync(path.join(resources, 'app.asar'), 'r');
    const total = fs.fstatSync(fd).size;
    if (total < 16) return null;
    const read = (size, at) => {
      if (!Number.isFinite(size) || !Number.isFinite(at) || size <= 0 || at < 0 || size > 64 * 1024 * 1024 || at + size > total) throw new Error('bounds');
      const b = Buffer.alloc(size);
      if (fs.readSync(fd, b, 0, size, at) !== size) throw new Error('short');
      return b;
    };
    const sizes = read(16, 0);
    const file = JSON.parse(read(sizes.readUInt32LE(12), 16).toString('utf8')).files.build.files['version.json'];
    return JSON.parse(read(Number(file.size), 8 + sizes.readUInt32LE(4) + Number(file.offset)).toString('utf8'));
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

// Where `npm run package` (package:mac, package:linux) puts the app.
export const builtApp = (root = ROOT, platform = process.platform, arch = process.arch) => (platform === 'win32' ? path.join(root, 'dist', 'Comedy Harness-win32-x64')
  : platform === 'darwin' ? path.join(root, 'dist', `Comedy Harness-darwin-${arch === 'arm64' ? 'arm64' : 'x64'}`, 'Comedy Harness.app')
    : path.join(root, 'dist', 'Comedy Harness-linux-x64'));

// The installed copy's folder, or ''. Windows: what Installed apps says. macOS and Linux: where the setup puts it.
export async function installedDir({ platform = process.platform, run = spawnQuiet, key = UNINSTALL_KEY } = {}) {
  const tries = platform === 'win32' ? [await readRegValue(key, 'InstallLocation', { run })]
    : platform === 'darwin' ? [defaultInstallDir(), path.join(os.homedir(), 'Applications', 'Comedy Harness.app')] : [defaultInstallDir()];
  return tries.find((d) => d && appParts(d)) || '';
}

// -> { done, dir, version, why }. why: 'none' (no installed copy), 'not-built', 'not-main', 'newer', 'same', 'shared', 'open'.
export async function updateInstalled({ from, dir, platform = process.platform, run = spawnQuiet, key = UNINSTALL_KEY } = {}) {
  const no = (why, more = {}) => ({ done: false, dir, why, ...more });
  const norm = (p) => { const r = path.resolve(p).replace(/[\\/]+$/, ''); return platform === 'win32' ? r.toLowerCase() : r; };
  if (!dir || norm(dir) === norm(from)) return no('none');
  const built = builtStamp(from);
  if (!built?.version || !built.commit) return no('not-built');
  const have = builtStamp(dir);
  if (built.branch !== 'main') return no('not-main', { branch: built.branch });
  if (have?.commit === built.commit && have.version === built.version) return no('same', { version: have.version });
  if (have?.version && compareVersions(have.version, built.version) > 0) return no('newer', { version: have.version });
  if (appParts(dir)?.whole !== true) return no('shared');
  if (platform === 'win32') {
    try { await placeWindowsApp({ from, dir, desktop: false, version: built.version, run, key }); } catch (e) { if (/ is open from /.test(e.message)) return no('open'); throw e; }
    return { done: true, dir, version: built.version };
  }
  const ps = await run('ps', ['-axo', 'pid=,ppid=,command='], { timeout: 15000 });
  if (otherProcesses(String(ps.stdout || ''), [dir], process.pid).length) return no('open');
  const mac = /\.app$/i.test(dir);
  const { backupDir } = await swapReleaseAsset({ verifiedFile: from, installDir: dir, extractFn: async (src, stage) => {
    if (!mac) return fsp.cp(src, stage, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
    // (ditto keeps what macOS adds to files; the swap takes the one folder in the stage, so the bundle goes in whole)
    const r = await run('/usr/bin/ditto', [src, path.join(stage, path.basename(dir))], { timeout: 20 * 60000 });
    if (r.status !== 0) throw new Error(String(r.stderr || r.error?.message || 'the app couldn’t be copied').trim());
  } });
  if (backupDir) await fsp.rm(backupDir, { recursive: true, force: true }).catch(() => { /* the uninstaller takes it later */ });
  return { done: true, dir, version: built.version };
}

export function report(r) {
  const where = `The installed copy in ${r.dir}`;
  if (r.done) return `${where} is ${r.version} now too.`;
  return { same: `${where} is ${r.version} already.`, newer: `${where} is newer (${r.version}) than the code in this folder, so it stays as it is.`,
    open: `${where} is open, so it was not updated. Close it, then run this again.`,
    shared: `${where} was not updated: that folder also holds other files.`,
    'not-main': `${where} was not updated: this build is from the branch "${r.branch}", not main.` }[r.why] || '';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let dir = '';
  try {
    dir = await installedDir();
    const line = report(await updateInstalled({ from: builtApp(), dir }));
    if (line) console.log(`      ${line}`);
  } catch (e) {
    console.log(`      The installed copy in ${dir} was not updated: ${e.message}`);
    process.exitCode = 1;
  }
}
