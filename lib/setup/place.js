// Windows: the setup window's first step, done by the app itself. The setup program (Comedy Harness Setup <version>.exe,
// scripts/installer/windows.mjs) unpacks the app into a temporary folder and starts its setup window from there; this
// copies that app next to its folder and moves it into place in one step (an older install is replaced only once the
// new copy is complete, and put back when that fails), then makes the Start menu (and Desktop) shortcuts and the entry
// in Installed apps. Before 2026-12-18 a PowerShell script (install.ps1 in an IExpress package) did this, and the
// setup file had IExpress's icon instead of the app's.
//
// syncWindowsEntry: at every start of an installed copy, the version in Installed apps follows the app's own. Update now
// replaces the app's files (lib/reopen.js) and nothing else, so that entry kept saying the version first installed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnQuiet } from './apps.js';

export const PRODUCT = 'Comedy Harness';
export const EXE = 'Comedy Harness.exe';
export const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Comedy Harness';
const HOMEPAGE = 'https://github.com/1-7x2/comedy-harness';

// Inside Electron, its fs shows app.asar as a folder: the app's files are copied, counted and deleted as they are on disk.
const disk = (() => { try { return process.versions.electron ? createRequire(import.meta.url)('original-fs') : fs; } catch { return fs; } })();

// The size of a folder in KB, for Installed apps.
export function folderKb(dir) {
  let total = 0;
  const walk = (d) => {
    let list; try { list = disk.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) { try { total += disk.statSync(p).size; } catch { /* gone */ } }
    }
  };
  walk(dir);
  return Math.max(1, Math.round(total / 1024));
}

// What Installed apps shows for the app, and how it uninstalls it (the uninstaller window, or quietly).
export function entryValues({ dir, version, kb = 0, date = new Date() }) {
  const cleanDir = String(dir || '').replace(/[\\/]+$/, '') || String(dir || '');
  const exe = path.join(cleanDir, EXE);
  const day = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  return [
    ['DisplayName', 'REG_SZ', PRODUCT],
    ['DisplayVersion', 'REG_SZ', String(version || '')],
    ['Publisher', 'REG_SZ', PRODUCT],
    ['DisplayIcon', 'REG_SZ', `${exe},0`],
    ['InstallLocation', 'REG_SZ', cleanDir],
    ['InstallDate', 'REG_SZ', day],
    ['UninstallString', 'REG_SZ', `"${exe}" --uninstall`],
    ['QuietUninstallString', 'REG_SZ', `"${exe}" --uninstall --silent`],
    ['URLInfoAbout', 'REG_SZ', HOMEPAGE],
    ['EstimatedSize', 'REG_DWORD', String(kb || 1)],
    ['NoModify', 'REG_DWORD', '1'],
    ['NoRepair', 'REG_DWORD', '1'],
  ];
}

// One value of a key, as `reg query` prints it ('' when it isn't there).
export async function readRegValue(key, name, { run = spawnQuiet } = {}) {
  const r = await run('reg.exe', ['query', key, '/v', name], { timeout: 15000 });
  if (r.status !== 0) return '';
  const escaped = String(name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`^\\s*${escaped}\\s+REG_\\w+\\s+(.*)$`, 'm').exec(String(r.stdout || ''));
  return m ? m[1].trim() : '';
}
async function writeValues(key, values, run) {
  for (const [name, type, data] of values) {
    const r = await run('reg.exe', ['add', key, '/v', name, '/t', type, '/d', data, '/f'], { timeout: 15000 });
    if (r.status !== 0) throw new Error('the Installed apps entry couldn’t be written');
  }
}

const running = (e) => ['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(e?.code);
const slash = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Is a program running from this file? Windows lets nobody write to a program that runs (EBUSY), but it does let its
// folder be moved, so that alone doesn't tell. A virus scanner can hold a file for a moment too: asked a few times.
export async function programInUse(file, { tries = 4, wait = 500 } = {}) {
  for (let i = 0; i < tries; i++) {
    try { const fd = await disk.promises.open(file, 'r+'); await fd.close(); return false; } catch (e) { if (e.code !== 'EBUSY') return false; }
    if (i < tries - 1) await sleep(wait);
  }
  return true;
}

// from: the unpacked app (the setup window's own folder). dir: where it goes (installTarget picked it: free, or ours).
// system: false leaves this PC's registry and shortcuts alone (the checks). shortcut(file, options): Electron's
// shell.writeShortcutLink; folders: { startMenu, desktop }. key: the Installed apps entry (the checks pass their own).
export async function placeWindowsApp({ from, dir, desktop = true, version = '', system = true, shortcut = null, folders = {}, key = UNINSTALL_KEY, run = spawnQuiet } = {}) {
  if (!from || !disk.existsSync(path.join(from, EXE))) throw new Error(`${EXE} is missing from the setup`);
  const fromN = slash(from); const dirN = slash(dir);
  if (fromN === dirN || dirN.startsWith(`${fromN}${path.sep}`) || fromN.startsWith(`${dirN}${path.sep}`)) throw new Error('the setup can’t install the app over itself');
  // The app open from its folder (its windows, or a part of it still running): it has to close first.
  const openMsg = `Comedy Harness is open from ${dir}. Close it, then try again.`;
  if (await programInUse(path.join(dir, EXE))) throw new Error(openMsg);
  const parent = path.dirname(dir);
  await disk.promises.mkdir(parent, { recursive: true });
  const tag = () => crypto.randomBytes(4).toString('hex');
  // (The names lib/setup/appfiles.js leftoverCopies knows: a copy a failed step leaves goes with the uninstaller.)
  const stage = path.join(parent, `.comedy-install-${tag()}`);
  try { await disk.promises.cp(from, stage, { recursive: true, errorOnExist: false, force: true }); }
  catch (e) { await disk.promises.rm(stage, { recursive: true, force: true }).catch(() => {}); throw new Error('the files couldn’t be copied', { cause: e }); }
  let old = '';
  if (disk.existsSync(dir)) {
    old = path.join(parent, `.comedy-old-${tag()}`);
    try { await disk.promises.rename(dir, old); } catch (e) {
      await disk.promises.rm(stage, { recursive: true, force: true }).catch(() => {});
      // Something holds the folder itself (a program working in it, or Explorer showing it).
      if (running(e)) throw new Error(openMsg, { cause: e });
      throw e;
    }
  }
  try { await disk.promises.rename(stage, dir); } catch (e) {
    if (old) await disk.promises.rename(old, dir).catch(() => {});
    await disk.promises.rm(stage, { recursive: true, force: true }).catch(() => {});
    throw new Error('the files couldn’t be copied', { cause: e });
  }
  if (old) await disk.promises.rm(old, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 }).catch(() => { /* the uninstaller takes it later */ });
  if (system) {
    const exe = path.join(dir, EXE);
    const links = [folders.startMenu, desktop ? folders.desktop : ''].filter(Boolean);
    for (const at of links) {
      await disk.promises.mkdir(at, { recursive: true }).catch(() => {});
      const ok = shortcut ? shortcut(path.join(at, `${PRODUCT}.lnk`), { target: exe, cwd: dir, icon: exe, iconIndex: 0, description: PRODUCT, appUserModelId: PRODUCT }) : false;
      if (!ok) throw new Error('the Start menu shortcut couldn’t be made');
    }
    await writeValues(key, entryValues({ dir, version, kb: folderKb(dir) }), run);
  }
  return dir;
}

// An installed copy (appDir) whose Installed apps entry says another version: the entry gets this one. Only the entry
// that points at this copy; a portable copy, or one installed somewhere else, changes nothing.
export async function syncWindowsEntry({ appDir, version, key = UNINSTALL_KEY, run = spawnQuiet } = {}) {
  if (!appDir || !version) return false;
  const at = await readRegValue(key, 'InstallLocation', { run });
  if (!at || slash(at) !== slash(appDir)) return false;
  if ((await readRegValue(key, 'DisplayVersion', { run })) === String(version)) return false;
  await writeValues(key, [['DisplayVersion', 'REG_SZ', String(version)], ['EstimatedSize', 'REG_DWORD', String(folderKb(appDir))]], run);
  return true;
}
