// Obsidian vault support: notes the AI can create, add to, read, search and link, in real Obsidian Markdown
// (YAML frontmatter with tags and a created date, [[wikilinks]], callouts, #tags). Every path is checked to stay
// inside the connected vault, names are made safe for Windows and for Obsidian's links, and an existing note is
// never replaced unless the user said so. Small local models don't call these tools themselves: the harness does
// the file work in code (autoNotes in public/app.js) and the model only writes the text.
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { revealLocal } from './reveal.js';

const SKIP = new Set(['.obsidian', '.trash', '.git', 'node_modules', '.stfolder']);
// A folder the user named "DO NOT READ" (or "Don't read", "Never open", "Do not touch"…) is off limits to every AI:
// never listed, searched, read or written.
export const PRIVATE_DIR = /^(?:do\s*not|don[’']?t|dont|never|no)[\s_-]*(?:read|open|touch|look|ai)\b/i;
const MAX_NOTES = 20000;

// ------------------------------------------------------------------ the vault
export function vaultInfo(dir) {
  if (!dir) return null;
  const full = path.resolve(String(dir).replace(/^~(?=$|[\\/])/, () => os.homedir())); // (~/Notes)
  let st; try { st = fs.statSync(full); } catch { return { ok: false, path: full, name: path.basename(full), error: 'That folder no longer exists.' }; }
  if (!st.isDirectory()) return { ok: false, path: full, name: path.basename(full), error: 'That is a file, not a folder.' };
  return { ok: true, path: full, name: path.basename(full) || full, isVault: fs.existsSync(path.join(full, '.obsidian')), linked: isLinked(full) };
}
// A vault's name is its folder's name. A vault at the top of a drive (D:\) has none, so it goes by its path.
export const vaultName = (p) => (/^(?:[A-Za-z]:[\\/]|\\\\)/.test(String(p || '')) ? path.win32 : path).basename(String(p || '')) || String(p || '').replace(/[\\/]+$/, '') || String(p || '');
// Where apps keep their settings (Obsidian's data folder is in here). Tests: COMEDY_OBSIDIAN_DATA_BASE stands in for
// it, so a test reads a throwaway vault list and never the real one.
const appDataBase = () => process.env.COMEDY_OBSIDIAN_DATA_BASE || (process.platform === 'win32' ? (process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'))
  : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : path.join(os.homedir(), '.config'));
// Obsidian's data folders: "obsidian", and "obsidian-work" for its work edition (REA showed Obsidian's own code
// telling the two apart by that name).
const OBSIDIAN_APPS = ['obsidian', 'obsidian-work'];

// ------------------------------------------------------------------ the vaults linked to Obsidian on this PC
// A vault counts only when the Obsidian app itself has it: in its vault list (obsidian.json in its data folder),
// the list behind Obsidian's "Open another vault" screen. It holds every vault opened in Obsidian on this PC, on any
// drive, whatever the folder is called. A folder that merely has a .obsidian settings folder (an old copy, a
// prototype, a project with Obsidian files in it) is not a vault Obsidian knows, so it is never offered.
export function knownVaults() {
  const out = new Map();
  for (const app of OBSIDIAN_APPS) {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(appDataBase(), app, 'obsidian.json'), 'utf8')); } catch { continue; }
    for (const v of Object.values(j?.vaults || {}).sort((a, b) => (b?.ts || 0) - (a?.ts || 0))) {
      if (!v?.path || !fs.existsSync(v.path)) continue; // the list can name a folder that was deleted or moved
      const full = path.resolve(v.path);
      if (!out.has(full.toLowerCase())) out.set(full.toLowerCase(), { path: full, name: vaultName(full), from: app });
    }
  }
  for (const v of hunted) if (!out.has(v.path.toLowerCase()) && fs.existsSync(v.path)) out.set(v.path.toLowerCase(), v); // found in Obsidian's settings by the REA search
  return [...out.values()];
}
const isLinked = (full) => knownVaults().some((v) => v.path.toLowerCase() === path.resolve(full).toLowerCase());
let hunted = [];
export const findVaults = async () => knownVaults();

// ------------------------------------------------------------------ Obsidian itself: installed? install it
let installed = null; let installedAt = 0; let testInstalled = false;
// Is Obsidian installed (its program, or the obsidian:// link it registers)? A "no" is asked again after a while.
// On a Mac and on Linux: its usual places (lib/setup/apps.js), then the system is asked (Spotlight; who opens obsidian://),
// so a copy somewhere else (an AppImage) counts too, and so does a vault list: only Obsidian writes one.
// Tests: COMEDY_OBSIDIAN_APP=missing acts as if it is not (until a test install ran).
const setupApps = () => import('./setup/apps.js'); // (when it is needed: that file reads this one)
const answerOf = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 8000 }, (err, out) => resolve(err ? '' : String(out || '').trim())));
async function installedElsewhere() {
  if (knownVaults().length) return true;
  try { if ((await (await setupApps()).findApp('obsidian')).found) return true; } catch { /* asked the system below */ }
  return !!(process.platform === 'darwin' ? await answerOf('mdfind', ["kMDItemCFBundleIdentifier == 'md.obsidian'"]) : await answerOf('xdg-mime', ['query', 'default', 'x-scheme-handler/obsidian']));
}
export function obsidianInstalled(fresh = false) {
  if (process.env.COMEDY_OBSIDIAN_APP) return Promise.resolve(process.env.COMEDY_OBSIDIAN_APP !== 'missing' || testInstalled);
  if (installed !== null && !fresh && (installed || Date.now() - installedAt < 30000)) return Promise.resolve(installed);
  if (process.platform !== 'win32') { installedAt = Date.now(); return installedElsewhere().then((yes) => (installed = yes)); }
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const exe = [path.join(local, 'Programs', 'Obsidian', 'Obsidian.exe'), path.join(local, 'Obsidian', 'Obsidian.exe'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Obsidian', 'Obsidian.exe')];
  installedAt = Date.now();
  if (exe.some((f) => fs.existsSync(f))) return Promise.resolve((installed = true));
  return new Promise((resolve) => execFile('reg.exe', ['query', 'HKCR\\obsidian\\shell\\open\\command'], { windowsHide: true }, (err) => resolve((installed = !err))));
}
// What installing it downloads: Obsidian's own installer from obsidian.md (1.15.1, November 2026).
export const OBSIDIAN_DOWNLOAD = { size: 'about 340 MB', page: 'https://obsidian.md/download', winget: 'winget install --id Obsidian.Obsidian -e' };
let winget = null;
export function wingetPresent() {
  if (process.env.COMEDY_OBSIDIAN_INSTALL_CMD) return Promise.resolve(true);
  if (winget !== null) return Promise.resolve(winget);
  if (process.platform !== 'win32') return Promise.resolve((winget = false));
  return new Promise((resolve) => execFile('where.exe', ['winget'], { windowsHide: true }, (err) => resolve((winget = !err))));
}
// How Obsidian can be installed here: with winget, or (a Mac, Linux with apt, a Windows without winget) from its own
// GitHub release, the way the setup's checklist does it. { can, via: 'winget' | 'release' | '', size }: size is said
// when the lookup is quick.
export async function obsidianPlan() {
  if (await wingetPresent()) return { can: true, via: 'winget', size: OBSIDIAN_DOWNLOAD.size };
  try {
    const apps = await setupApps();
    if ((await apps.planApp('obsidian')).how !== 'download') return { can: false, via: '', size: '' };
    const bytes = await Promise.race([apps.downloadSize('obsidian'), new Promise((r) => setTimeout(r, 4000, 0).unref?.())]);
    return { can: true, via: 'release', size: bytes ? `about ${Math.round(bytes / 1e6)} MB` : '' };
  } catch { return { can: false, via: '', size: '' }; }
}
// Installs Obsidian with winget, Windows' own package manager, or from its own release where there is none (the file's
// checksum and signature are checked first). The page and the terminal call this only after the user said yes to
// exactly this download; models can't reach it (it is not a tool). Tests: COMEDY_OBSIDIAN_INSTALL_CMD stands in.
export async function installObsidian({ dataDir = '' } = {}) {
  if (!(await wingetPresent()) && (await obsidianPlan()).via === 'release') {
    const r = await (await setupApps()).installApp('obsidian', { dataDir });
    installed = null;
    return { ok: r.ok, already: false, output: r.ok ? `Installed${r.version ? ` ${r.version}` : ''}.` : r.error || 'It didn’t finish.' };
  }
  if (!(await wingetPresent())) return { ok: false, noWinget: true, output: `winget (Windows’ package manager) isn’t on this PC. Download Obsidian from ${OBSIDIAN_DOWNLOAD.page} instead.` };
  const fake = process.env.COMEDY_OBSIDIAN_INSTALL_CMD;
  const [cmd, args] = fake ? ['cmd.exe', ['/d', '/s', '/c', fake]]
    : ['winget', ['install', '--id', 'Obsidian.Obsidian', '-e', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity', '--silent']];
  const r = await new Promise((resolve) => execFile(cmd, args, { windowsHide: true, timeout: 20 * 60000, maxBuffer: 8e6 }, (err, stdout, stderr) => resolve({ err, text: `${stdout || ''}\n${stderr || ''}` })));
  // winget draws progress bars with block characters and carriage returns: keep the readable lines.
  const lines = r.text.split(/[\r\n]+/).map((l) => l.replace(/[\u2580-\u259f]+/g, '').replace(/\s+/g, ' ').trim()).filter((l) => l && !/^[-\\|/]$/.test(l) && !/^\d+(\.\d+)?\s*[KMG]?B\s*\/\s*\d/.test(l));
  const output = lines.slice(-8).join('\n');
  const already = /already installed|no (available|applicable) upgrade/i.test(r.text) || [-1978335189, -1978335135].includes(r.err?.code);
  installed = null;
  const ok = !r.err || already;
  if (ok && fake) testInstalled = true;
  return { ok, already, output: ok ? output || 'Installed.' : r.err?.killed ? 'The installer took too long and was stopped.' : output || r.err?.message || 'winget didn’t finish.' };
}
// Where Obsidian's program is: the obsidian:// link it registers names it, else the usual install folders.
export function obsidianLocation() {
  if (process.env.COMEDY_OBSIDIAN_APP === 'missing' && !testInstalled) return Promise.resolve(null);
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const usual = [path.join(local, 'Programs', 'Obsidian', 'Obsidian.exe'), path.join(local, 'Obsidian', 'Obsidian.exe'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Obsidian', 'Obsidian.exe')];
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => execFile('reg.exe', ['query', 'HKCR\\obsidian\\shell\\open\\command', '/ve'], { windowsHide: true }, (err, out) => {
    const exe = String(out || '').match(/"([^"]+\.exe)"/i)?.[1] || String(out || '').match(/REG_\w+\s+([^\s"]+\.exe)/i)?.[1];
    resolve(!err && exe && fs.existsSync(exe) ? exe : usual.find((f) => fs.existsSync(f)) || null);
  }));
}
// Opens Obsidian (its start screen has "Create new vault") when the user asks for it.
export async function launchObsidian() {
  if (process.platform !== 'win32') return (await setupApps()).openApp('obsidian');
  const exe = await obsidianLocation();
  if (!exe) throw new Error('Obsidian isn’t installed on this PC.');
  const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
  child.on('error', () => {});
  child.unref();
  return { ok: true, exe };
}

// ------------------------------------------------------------------ emergency: REA, when no vault is found
// Obsidian may one day move or rename its vault list. Then REA (Reverse Engineer Anything, built in) opens the
// installed Obsidian app and unpacks it (static: nothing runs), and the harness reads in its code what it needs:
// - the app's name, which names its data folder (Electron keeps it in %APPDATA%\<name>), where the vault list is.
//   Today that is obsidian.json there, written as se("obsidian") / re("obsidian", …), with { vaults: { id: { path } } };
// - the settings files a vault's own config folder holds (workspace.json, app.json, appearance.json today).
// Then every settings file in Obsidian's data folder is read for vault paths: those under a "vaults" key, and other
// folder paths there whose hidden config folder holds those settings files. Only Obsidian's own settings are read,
// so every vault found is one the Obsidian app has. Without REA the same runs with today's names.
let reaCaller = null;
export function useRea(fn) { reaCaller = fn; } // server.js: (name, args) => reaCall(…), only when REA is installed
const TOOL_DOT = new Set(['.git', '.github', '.vscode', '.idea', '.vs', '.config', '.npm', '.cache', '.cargo', '.rustup', '.nuget', '.gradle', '.m2', '.android', '.ollama', '.docker', '.local', '.venv', '.next', '.nuxt', '.svelte-kit', '.turbo', '.yarn', '.pnpm-store', '.comedy', '.claude', '.gemini', '.codex', '.cursor', '.continue', '.trash']);
const readText = (f) => fsp.readFile(f, 'utf8').catch(() => '');
async function reaUnpack(file) {
  await reaCaller('open_binary', { path: file });
  try {
    const text = await reaCaller('extract_artifact', { integrity_policy: 'record-and-continue' }); // Obsidian strips its signed binaries after packing: that is expected
    const m = String(text).match(/"output_root"\s*:\s*("(?:[^"\\]|\\.)*")/);
    return m ? JSON.parse(m[1]) : null;
  } finally { await Promise.resolve(reaCaller('close_binary', {})).catch(() => {}); }
}
// Folder paths written anywhere in a settings file: { path, listed } (listed = under a "vaults" key).
function pathsIn(json, under = false, out = []) {
  if (typeof json === 'string') { if (/^([A-Za-z]:[\\/]|\/)/.test(json)) out.push({ path: json, listed: under }); return out; }
  if (Array.isArray(json)) { for (const x of json) pathsIn(x, under, out); return out; }
  if (json && typeof json === 'object') for (const [k, v] of Object.entries(json)) pathsIn(v, under || /^vaults?$/i.test(k), out);
  return out;
}
// A folder whose hidden config folder holds at least two of Obsidian's vault settings files.
async function configFolder(dir, markers, entries) {
  for (const e of entries || await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!e.name.startsWith('.') || TOOL_DOT.has(e.name.toLowerCase()) || !(e.isDirectory() || e.isSymbolicLink())) continue;
    if (/^\.obsidian/i.test(e.name)) return e.name;
    const inner = await fsp.readdir(path.join(dir, e.name)).catch(() => []);
    if (inner.filter((n) => markers.has(n.toLowerCase())).length >= 2) return e.name;
  }
  return '';
}
let hunt = { at: 0, result: null, busy: null };
export function reaVaultHunt({ fresh = false } = {}) {
  if (!fresh && hunt.result && Date.now() - hunt.at < 10 * 60000) return Promise.resolve(hunt.result);
  if (hunt.busy) return hunt.busy;
  hunt.busy = doHunt().then((result) => { hunt = { at: Date.now(), result, busy: null }; return result; }, (e) => { hunt.busy = null; return { vaults: [], usedRea: false, steps: [`The search stopped: ${e.message}`] }; });
  return hunt.busy;
}
async function doHunt() {
  const steps = []; const names = [...OBSIDIAN_APPS]; const markers = new Set(['workspace.json', 'app.json', 'appearance.json']);
  const exe = await obsidianLocation();
  let usedRea = false;
  if (exe && reaCaller) {
    const res = path.join(path.dirname(exe), 'resources');
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    // Obsidian updates itself into its data folder (obsidian-1.x.y.asar); the copy in its program folder is the fallback.
    const updated = (await fsp.readdir(path.join(appData, 'obsidian')).catch(() => [])).filter((n) => /^obsidian-[\d.]+\.asar$/i.test(n)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    for (const bundle of [path.join(res, 'app.asar'), updated ? path.join(appData, 'obsidian', updated) : path.join(res, 'obsidian.asar')]) {
      if (!fs.existsSync(bundle)) continue;
      let out = null;
      try { out = await reaUnpack(bundle); } catch (e) { steps.push(`REA could not open ${path.basename(bundle)}: ${String(e.message).slice(0, 160)}`); continue; }
      if (!out) { steps.push(`REA opened ${path.basename(bundle)} but gave no folder.`); continue; }
      usedRea = true;
      try {
        const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(out, 'package.json'), 'utf8')); } catch { return {}; } })();
        if (path.basename(bundle) === 'app.asar') for (const n of [pkg.productName, pkg.name]) if (n && !names.includes(n)) names.push(n);
        const code = (await Promise.all([...new Set(['main.js', pkg.main].filter(Boolean))].map((f) => readText(path.join(out, f))))).join('\n');
        const files = [...new Set([...code.matchAll(/["'`]([\w-]+\.json)["'`]/g)].map((m) => m[1].toLowerCase()))].filter((n) => !/^(package|policy|manifest|tsconfig|data)\.json$/.test(n));
        for (const n of files) markers.add(n);
        steps.push(`REA unpacked ${path.basename(bundle)}${pkg.name ? ` (app "${pkg.name}"${pkg.version ? ` ${pkg.version}` : ''})` : ''}${files.length ? `; a vault's settings: ${files.join(', ')}` : ''}.`);
      } finally { fsp.rm(out, { recursive: true, force: true }).catch(() => {}); } // REA's unpacked copy is not kept
    }
  } else steps.push(exe ? 'REA is not installed, so today\'s Obsidian file names were used.' : 'Obsidian is not installed.');
  const out = new Map();
  const add = async (p, from) => {
    const full = path.resolve(p); const k = full.toLowerCase();
    if (out.has(k)) return;
    try { if (!(await fsp.stat(full)).isDirectory()) return; } catch { return; }
    out.set(k, { path: full, name: vaultName(full), from });
  };
  // Vault paths in every settings file in Obsidian's data folder(s): the vault list, wherever it is now.
  const bases = process.env.COMEDY_OBSIDIAN_DATA_BASE ? [appDataBase()] : [...new Set([appDataBase(), process.env.LOCALAPPDATA, path.join(os.homedir(), '.config')].filter(Boolean))];
  for (const base of bases) for (const n of names) for (const dir of [...new Set([path.join(base, n), path.join(base, n.toLowerCase())])]) {
    for (const f of (await fsp.readdir(dir).catch(() => [])).filter((x) => /\.json$/i.test(x))) {
      try {
        const full = path.join(dir, f); if ((await fsp.stat(full)).size > 2e6) continue;
        for (const p of pathsIn(JSON.parse(await readText(full)))) if (p.listed || await configFolder(p.path, markers)) await add(p.path, 'rea');
      } catch { /* not JSON */ }
    }
  }
  const vaults = [...out.values()];
  steps.push(vaults.length ? `Found ${vaults.length} vault${vaults.length === 1 ? '' : 's'} in Obsidian's settings.` : 'Obsidian has no vault yet.');
  hunted = vaults; // later lists include them (they are Obsidian's own)
  return { vaults, usedRea, names, markers: [...markers], steps };
}

// What a model is told when it reaches for a note tool with no vault connected: the vaults on this PC to ask about,
// that Obsidian has to be installed first (it may offer to do it; the Download Guard asks the user too), or that a
// vault has to be made first. Before saying there is none, the emergency search with REA runs.
async function noVaultText() {
  let found = await findVaults();
  const installed = await obsidianInstalled();
  let searched = null;
  if (!found.length && installed) { searched = await reaVaultHunt(); found = searched.vaults; }
  if (found.length) return `No Obsidian vault is connected yet. Vaults the Obsidian app has on this PC: ${found.slice(0, 8).map((v) => `"${v.name}" (${v.path})`).join(', ')}. Ask the user which one notes should go to (it is kept in Settings → Obsidian), then try again. Only offer these: a folder that just has a .obsidian folder in it is not a vault Obsidian knows.`;
  if (!installed) return `No Obsidian vault is connected, none was found on this PC, and Obsidian is not installed. Ask the user to install Obsidian first (free, ${OBSIDIAN_DOWNLOAD.page}). ${await wingetPresent() ? `You may offer to install it for them with run_command "${OBSIDIAN_DOWNLOAD.winget}" (${OBSIDIAN_DOWNLOAD.size}), but only after they say yes: it is a download, and the app asks them too.` : 'Do not download it yourself: give them that address.'}`;
  return `Obsidian is installed but has no vault yet: its vault list is empty${searched?.usedRea ? ', and REA was asked where this Obsidian keeps that list now' : ''}. Ask the user to create a vault first (in Obsidian: "Create new vault"), then try again. If they say they already have one, you can look with REA yourself: rea_open_binary on Obsidian's resources\\obsidian.asar, rea_extract_artifact, and read where its main.js keeps "vaults".`;
}
// Where Obsidian puts new notes ("Files and links → Default location for new notes"), relative to the vault.
function newNoteFolder(vault) {
  try {
    const app = JSON.parse(fs.readFileSync(path.join(vault, '.obsidian', 'app.json'), 'utf8'));
    if (app.newFileLocation === 'folder' && app.newFileFolderPath) return String(app.newFileFolderPath).replace(/^[\\/]+|[\\/]+$/g, '');
  } catch { /* defaults: the vault's top folder */ }
  return '';
}

// Today's daily note, where Obsidian's Daily notes plugin keeps it (its folder; formats other than plain dates fall back to YYYY-MM-DD).
function dailyRel(vault) {
  let folder = ''; let format = 'YYYY-MM-DD';
  try { const j = JSON.parse(fs.readFileSync(path.join(vault, '.obsidian', 'daily-notes.json'), 'utf8')); folder = String(j.folder || '').replace(/^[\\/]+|[\\/]+$/g, ''); if (j.format) format = String(j.format); } catch { /* plugin defaults */ }
  const d = new Date(); const pad = (n) => String(n).padStart(2, '0');
  let name = format.replace(/YYYY/g, String(d.getFullYear())).replace(/MM/g, pad(d.getMonth() + 1)).replace(/DD/g, pad(d.getDate()));
  if (/[A-Za-z]/.test(name)) name = today();
  return `${folder ? `${folder}/` : ''}${safeName(name)}.md`;
}
const isDaily = (q) => /^(@?daily|today|today'?s daily note|daily note)$/i.test(String(q || '').trim());

// ------------------------------------------------------------------ names and paths
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
// A note name Windows can save and Obsidian can link to: no \ / : * ? " < > | (Windows) and no # ^ [ ] (links).
export function safeName(title, fallback = 'Untitled') {
  let t = String(title ?? '').replace(/\.md$/i, '').replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^[. ]+|[. ]+$/g, '').slice(0, 100).trim();
  if (!t) t = fallback;
  if (RESERVED.test(t)) t = `${t} note`;
  return t;
}
const realOf = (p) => { let cur = p; while (!fs.existsSync(cur)) { const up = path.dirname(cur); if (up === cur) return p; cur = up; } return path.join(fs.realpathSync.native(cur), path.relative(cur, p)); };
// A full path inside the vault, or an error. Obsidian's own settings folder and the trash are off limits too.
export function inVault(vault, rel) {
  const root = path.resolve(vault);
  const full = path.resolve(root, String(rel || ''));
  const r = path.relative(root, full);
  if (r.startsWith('..') || path.isAbsolute(r)) throw new Error('That is outside the vault. Notes can only be written inside the connected vault.');
  if (r.split(/[\\/]/).some((seg) => SKIP.has(seg.toLowerCase()))) throw new Error('Obsidian\'s own settings and trash folders are off limits.');
  if (r.split(/[\\/]/).some((seg) => PRIVATE_DIR.test(seg))) throw new Error('That folder is marked as not to be read. Leave it alone.');
  const realRoot = fs.realpathSync.native(root); const real = realOf(full); // a link inside the vault must not lead out of it
  const rr = path.relative(realRoot, real);
  if (rr.startsWith('..') || path.isAbsolute(rr)) throw new Error('That path leads outside the vault.');
  return full;
}
// A folder inside the vault from what the model or user wrote ("Projects", "/Projects/Garden/", an absolute path).
export function cleanFolder(vault, folder) {
  let f = String(folder ?? '').trim().replace(/^["'`]|["'`]$/g, '');
  if (!f || /^[\\/.]+$/.test(f)) return '';
  if (path.isAbsolute(f)) { const r = path.relative(path.resolve(vault), path.resolve(f)); if (r.startsWith('..') || path.isAbsolute(r)) return ''; f = r; }
  return f.split(/[\\/]+/).map((s) => safeName(s, '')).filter((s) => s && s !== '.' && s !== '..' && !SKIP.has(s.toLowerCase())).join(path.sep);
}
const toRel = (vault, full) => path.relative(vault, full).split(path.sep).join('/');

// ------------------------------------------------------------------ reading the vault
// Every note: { rel: 'Projects/Garden Plan.md', name: 'Garden Plan', folder: 'Projects', full, mtime }
export async function listNotes(vault) {
  const out = []; const folders = new Map([['', 0]]);
  async function walk(dir, relDir) {
    let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= MAX_NOTES) return;
      if (e.name.startsWith('.') || SKIP.has(e.name.toLowerCase()) || (e.isDirectory() && PRIVATE_DIR.test(e.name))) continue;
      const full = path.join(dir, e.name); const rel = relDir ? `${relDir}/${e.name}` : e.name;
      if (e.isDirectory()) { folders.set(rel, 0); await walk(full, rel); }
      else if (e.isFile() && /\.md$/i.test(e.name)) {
        let mtime = 0; try { mtime = (await fsp.stat(full)).mtimeMs; } catch { /* listed without a date */ }
        out.push({ rel, name: e.name.replace(/\.md$/i, ''), folder: relDir, full, mtime });
        folders.set(relDir, (folders.get(relDir) || 0) + 1);
      }
    }
  }
  await walk(path.resolve(vault), '');
  return { notes: out, folders: [...folders.entries()].map(([rel, count]) => ({ rel, count })).sort((a, b) => a.rel.localeCompare(b.rel)) };
}
// Without case and accents, the same for what is looked for and what is there (NFC again: Korean and が would be in pieces).
const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC');
const squash = (s) => fold(s).replace(/\.md$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
const words = (s) => fold(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
// The note a name points at: exact path, exact name, the same letters, then the closest name. { hit, candidates }
export function matchNote(notes, query) {
  const q = String(query ?? '').trim().replace(/^\[\[|\]\]$/g, '').replace(/\|.*$/, '').replace(/^["'`“”]+|["'`“”]+$/g, '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!q) return { hit: null, candidates: [] };
  const ql = q.toLowerCase().replace(/\.md$/, '');
  const byPath = notes.filter((n) => n.rel.toLowerCase().replace(/\.md$/, '') === ql);
  if (byPath.length) return { hit: byPath[0], candidates: byPath };
  const exact = notes.filter((n) => n.name.toLowerCase() === ql.split('/').pop());
  if (exact.length === 1) return { hit: exact[0], candidates: exact };
  if (exact.length > 1) return { hit: null, candidates: exact };
  const sq = squash(ql.split('/').pop());
  const same = notes.filter((n) => squash(n.name) === sq);
  if (same.length === 1) return { hit: same[0], candidates: same };
  if (same.length > 1) return { hit: null, candidates: same };
  const qw = words(ql);
  const scored = notes.map((n) => {
    const nw = words(n.name); const nsq = squash(n.name);
    let score = qw.filter((w) => nw.includes(w)).length / Math.max(qw.length, nw.length, 1);
    if (sq.length > 3 && (nsq.includes(sq) || sq.includes(nsq))) score = Math.max(score, 0.75 * Math.min(sq.length, nsq.length) / Math.max(sq.length, nsq.length) + 0.2);
    return { n, score };
  }).filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score || b.n.mtime - a.n.mtime);
  if (scored.length === 1 || (scored.length > 1 && scored[0].score >= 0.8 && scored[0].score - scored[1].score >= 0.25)) return { hit: scored[0].n, candidates: [scored[0].n] };
  return { hit: null, candidates: scored.slice(0, 6).map((x) => x.n) };
}
// How a [[wikilink]] to a note is written: its name when that is unique in the vault, otherwise its path.
export const linkTarget = (notes, note) => (notes.filter((n) => n.name.toLowerCase() === note.name.toLowerCase()).length > 1 ? note.rel.replace(/\.md$/i, '') : note.name);

// ------------------------------------------------------------------ Obsidian Markdown
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// Tags as Obsidian accepts them: letters, numbers, _ - /, at least one non-digit, no spaces, no leading #.
export function cleanTags(list) {
  const arr = Array.isArray(list) ? list : String(list ?? '').split(/[,\s]+/);
  const out = [];
  for (const t of arr) {
    const v = String(t ?? '').trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_/-]+/gu, '').replace(/^[-/]+|[-/]+$/g, '').slice(0, 40);
    if (v && /[^\d]/.test(v) && !out.includes(v)) out.push(v);
  }
  return out.slice(0, 10);
}
const yamlStr = (s) => (/^[\p{L}\p{N}][\p{L}\p{N} _./-]*$/u.test(s) && !/^(true|false|yes|no|null|on|off)$/i.test(s) && !/^[\d.-]+$/.test(s) ? s : JSON.stringify(s));
// The YAML block at the top of a note ("frontmatter"), or { data: {}, body: text } when there is none.
export function splitFrontmatter(text) {
  const m = String(text ?? '').match(/^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) return { data: {}, raw: '', body: String(text ?? '') };
  const data = {}; let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) {
      key = kv[1]; const v = kv[2].trim();
      if (v.startsWith('[') && v.endsWith(']')) data[key] = v.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      else data[key] = v === '' ? [] : v.replace(/^["']|["']$/g, '');
    } else if (key && /^\s*-\s+/.test(line)) {
      if (!Array.isArray(data[key])) data[key] = data[key] ? [data[key]] : [];
      data[key].push(line.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
    }
  }
  return { data, raw: m[0], body: String(text).slice(m[0].length) };
}
export function frontmatter({ tags = [], created, aliases = [], source, extra = {} } = {}) {
  const lines = ['---'];
  if (tags.length) lines.push('tags:', ...tags.map((t) => `  - ${yamlStr(t)}`));
  lines.push(`created: ${created || today()}`);
  if (aliases.length) lines.push('aliases:', ...aliases.map((a) => `  - ${yamlStr(a)}`));
  if (source) lines.push(`source: ${JSON.stringify(String(source))}`);
  for (const [k, v] of Object.entries(extra)) if (/^[a-z][\w-]*$/i.test(k) && v != null && v !== '') lines.push(`${k}: ${yamlStr(String(v))}`);
  lines.push('---');
  return lines.join('\n');
}
// Tidies what a model wrote: thinking, a code fence around everything, its own frontmatter or title, doubled \n,
// [text](Note.md) links (turned into [[Note|text]]) and #tags lists. Returns { body, tags } (tags found in it).
export function cleanBody(content, title) {
  let t = String(content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\r\n/g, '\n').trim();
  if (!t.includes('\n') && /\\n/.test(t)) t = t.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"');
  const fence = t.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i);
  if (fence) t = fence[1].trim();
  const fm = splitFrontmatter(t);
  const found = [...cleanTags(fm.data.tags || fm.data.tag || [])];
  t = fm.body.trim();
  const h1 = t.match(/^#\s+(.+)\n?/);
  if (h1 && (!title || squash(h1[1]) === squash(title) || squash(h1[1]).includes(squash(title)))) t = t.slice(h1[0].length).trim();
  t = t.replace(/^(?:\*\*)?tags?(?:\*\*)?:\s*((?:#[\p{L}\p{N}_/-]+[ ,]*)+)$/gimu, (all, list) => { found.push(...cleanTags(list.match(/#[\p{L}\p{N}_/-]+/gu))); return ''; });
  t = t.replace(/\[([^\]\n]+)\]\((?!https?:|mailto:|obsidian:)([^)\n]+?)\.md\)/gi, (all, text, target) => { let dec = target; try { dec = decodeURIComponent(target); } catch { /* keep raw */ } const name = dec.replace(/^.*[\\/]/, ''); return squash(name) === squash(text) ? `[[${name}]]` : `[[${name}|${text}]]`; });
  t = t.replace(/^\s*(?:\.{3}|…)\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim(); // "..." lines small models copy from "the note now: …"
  return { body: t, tags: cleanTags(found) };
}
const wordCount = (s) => (String(s).match(/[\p{L}\p{N}]+/gu) || []).length;
export function buildNote({ title, content, tags = [], aliases = [], links = [], source, created }) {
  const { body, tags: inBody } = cleanBody(content, title);
  const allTags = cleanTags([...cleanTags(tags), ...inBody]);
  const related = links.filter(Boolean).map((l) => `- [[${l}]]`);
  const hasRelated = /^##\s+related\b/im.test(body);
  const text = `${frontmatter({ tags: allTags, created, aliases: aliases.map((a) => String(a).trim()).filter(Boolean).slice(0, 5), source })}\n\n# ${title}\n\n${body}${related.length && !hasRelated ? `\n\n## Related\n\n${related.join('\n')}` : ''}\n`;
  return { text, tags: allTags, words: wordCount(body) };
}
// The lines of a note that are no code: "# first" in a block of commands is no heading.
function noCode(lines) { let fence = ''; return lines.map((l) => { const f = /^\s*(`{3,}|~{3,})/.exec(l)?.[1]; if (!fence) { fence = f || ''; return !f; } if (f && f[0] === fence[0] && f.length >= fence.length && l.trim() === f) fence = ''; return false; }); }
// Adds a line under "## Related" (made when missing) unless the note already links there.
function addRelated(text, link) {
  const target = link.replace(/\|.*$/, '');
  const has = new RegExp(`\\[\\[${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\|[^\\]]*)?\\]\\]`, 'i');
  if (has.test(text)) return null;
  const lines = text.replace(/\s+$/, '').split('\n');
  const prose = noCode(lines); const at = lines.findIndex((l, i) => prose[i] && /^##\s+related\s*$/i.test(l));
  if (at < 0) return `${lines.join('\n')}\n\n## Related\n\n- [[${link}]]\n`;
  let end = at + 1; while (end < lines.length && !(prose[end] && /^#{1,2}\s/.test(lines[end]))) end++;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, `- [[${link}]]`);
  return `${lines.join('\n')}\n`;
}
// Appends text to a note: at the end, or at the end of a named section when it exists.
function appendText(text, addition, heading) {
  const add = addition.replace(/\s+$/, '');
  const base = text.replace(/\s+$/, '');
  if (heading) {
    const lines = base.split('\n');
    const h = String(heading).replace(/^#+\s*/, '').trim().toLowerCase();
    const prose = noCode(lines); const at = lines.findIndex((l, i) => prose[i] && /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, '').trim().toLowerCase() === h);
    if (at >= 0) {
      const level = lines[at].match(/^#+/)[0].length;
      let end = at + 1; while (end < lines.length && !(prose[end] && new RegExp(`^#{1,${level}}\\s`).test(lines[end]))) end++;
      while (end > at + 1 && !lines[end - 1].trim()) end--;
      lines.splice(end, 0, '', add, ...(lines[end]?.trim() ? [''] : []));
      return `${lines.join('\n')}\n`; // (the rest of the note stays as it is, empty lines too)
    }
    return appendText(base, `## ${String(heading).replace(/^#+\s*/, '').trim()}\n\n${add.replace(/^(#{2,5})\s/gm, '#$1 ')}`); // its own sections nest under the new one
  }
  // A "## Related" list at the end stays the last thing in the note.
  const rel = base.match(/\n##\s+related\s*\n(?:\s*\n)*(?:\s*[-*]\s+.*\n?)*\s*$/i);
  if (rel) return `${base.slice(0, rel.index).replace(/\s+$/, '')}\n\n${add}\n${rel[0].replace(/\s+$/, '')}\n`;
  return `${base}\n\n${add}\n`;
}

// ------------------------------------------------------------------ the tools
// vaultFor(workspace) -> the connected vault's folder, or throws with a message the user can act on.
const made = new Set(); // notes this run created or changed: the ones the app will open on request
// before, after: a copy of a note before it is changed, for Rewind (lib/checkpoints.js)
export function obsidianTools({ vaultFor, before = async () => {}, after = async () => {}, noteEdit = null }) {
  const write = async (ctx, file, text) => { await before(ctx, file); await fsp.writeFile(file, text, 'utf8'); await after(ctx, file); };
  const vaultOf = async (ws) => {
    const v = vaultFor(ws);
    if (!v) throw new Error(await noVaultText());
    const info = vaultInfo(v);
    if (!info?.ok) throw new Error(`The connected vault (${v}) can't be used: ${info?.error || 'unknown problem'}`);
    return info;
  };
  const card = (info, full, extra) => {
    made.add(full.toLowerCase());
    return { kind: 'note', vault: info.path, vaultName: info.name, path: full, rel: toRel(info.path, full), title: path.basename(full).replace(/\.md$/i, ''), uri: obsidianUri(full), ...extra };
  };
  const resolveNote = async (info, query, makeDaily) => {
    if (isDaily(query)) { // today's daily note, made (like Obsidian would) when adding to it
      const rel = dailyRel(info.path); const full = inVault(info.path, rel);
      if (!fs.existsSync(full)) {
        if (!makeDaily) throw new Error('There is no daily note for today yet.');
        await fsp.mkdir(path.dirname(full), { recursive: true });
        await fsp.writeFile(full, `${frontmatter({ tags: ['daily'] })}\n\n# ${path.basename(rel, '.md')}\n`, 'utf8');
      }
      const { notes } = await listNotes(info.path);
      return { hit: notes.find((n) => n.rel.toLowerCase() === rel.toLowerCase()) || { rel, name: path.basename(rel, '.md'), full, folder: path.dirname(rel) }, notes };
    }
    const { notes } = await listNotes(info.path);
    const { hit, candidates } = matchNote(notes, query);
    if (hit) return { hit, notes };
    const err = new Error(candidates.length ? `More than one note could be meant by "${query}": ${candidates.map((c) => c.rel).join(', ')}. Ask the user which one.` : `No note called "${query}" in the vault. Use note_search to find the right name, or ask the user.`);
    err.candidates = candidates.map((c) => c.rel);
    throw err;
  };
  return {
    ...(noteEdit ? { note_edit: noteEdit({ vaultOf, resolveNote, write, before, after, card }) } : {}), // (lib/noteedit.js)
    async note_create(args, ws, ctx) {
      const info = await vaultOf(ws);
      const title = safeName(args.title || String(args.content || '').match(/^#\s+(.+)/m)?.[1]);
      if (!String(args.content ?? '').trim()) throw new Error('The note needs "content" (Markdown text).');
      const { notes, folders } = await listNotes(info.path);
      let folder = args.folder === undefined || args.folder === null ? newNoteFolder(info.path) : cleanFolder(info.path, args.folder);
      const known = folders.find((f) => f.rel.toLowerCase() === folder.split(path.sep).join('/').toLowerCase());
      if (known) folder = known.rel.split('/').join(path.sep); // the folder's real spelling
      else if (folder && args.createFolder === false) folder = newNoteFolder(info.path);
      const dir = inVault(info.path, folder);
      let file = inVault(info.path, path.join(folder, `${title}.md`));
      const linkNames = (Array.isArray(args.links) ? args.links : args.links ? [args.links] : []).map((l) => {
        const { hit } = matchNote(notes, l); return hit ? linkTarget(notes, hit) : (args.keepUnknownLinks ? safeName(l, '') : '');
      }).filter((l, i, a) => l && l.toLowerCase() !== title.toLowerCase() && a.indexOf(l) === i);
      const built = buildNote({ title, content: args.content, tags: args.tags, aliases: Array.isArray(args.aliases) ? args.aliases : [], links: linkNames, source: args.source });
      // A note with this name anywhere in the vault counts: two notes of one name make [[links]] ambiguous.
      const twin = fs.existsSync(file) ? null : notes.find((n) => n.name.toLowerCase() === title.toLowerCase());
      if (twin) file = inVault(info.path, twin.rel);
      const existing = fs.existsSync(file);
      const ifExists = String(args.if_exists || args.ifExists || '').toLowerCase();
      if (existing && ifExists === 'append') {
        const old = await fsp.readFile(file, 'utf8');
        await write(ctx, file, appendText(old, cleanBody(args.content, title).body, args.heading));
        const c = card(info, file, { action: 'appended', tags: built.tags, words: built.words, links: linkNames });
        return { text: `Added to the existing note ${c.rel} in vault "${info.name}".`, meta: { studio: c } };
      }
      if (existing && ifExists !== 'replace') {
        if (ifExists !== 'new') {
          const rel = toRel(info.path, file);
          return { text: `A note called "${title}" already exists (${rel}). Nothing was written. Ask the user whether to add to it, save a new note next to it, or replace it.`, meta: { studio: { kind: 'note-exists', title, rel, path: file, vault: info.path, vaultName: info.name } } };
        }
        // "Name 2", "Name 3"…: a name no other note in the vault has, in the folder that was asked for.
        const taken = (name) => notes.some((x) => x.name.toLowerCase() === name.toLowerCase()) || fs.existsSync(path.join(info.path, folder, `${name}.md`));
        let n = 2; while (taken(`${title} ${n}`) && n < 500) n++;
        file = inVault(info.path, path.join(folder, `${title} ${n}.md`));
        built.text = built.text.replace(`\n# ${title}\n`, `\n# ${title} ${n}\n`); // the title line matches the file name
      }
      await fsp.mkdir(dir, { recursive: true });
      await write(ctx, file, built.text);
      const c = card(info, file, { action: existing && ifExists === 'replace' ? 'replaced' : 'created', tags: built.tags, words: built.words, links: linkNames });
      return { text: `Note ${c.action}: ${c.rel} in vault "${info.name}" (${built.words} words${built.tags.length ? `, tags ${built.tags.map((t) => `#${t}`).join(' ')}` : ''}${linkNames.length ? `, links to ${linkNames.map((l) => `[[${l}]]`).join(', ')}` : ''}).\n(Tell the user it is saved and where. Do not paste the note again unless asked.)`, meta: { studio: c } };
    },
    async note_append(args, ws, ctx) {
      const info = await vaultOf(ws);
      const add = String(args.content ?? args.text ?? '').trim();
      if (!add) throw new Error('Say what to add ("content").');
      const { hit } = await resolveNote(info, args.note ?? args.title ?? args.name, true);
      const full = inVault(info.path, hit.rel);
      const { body, tags } = cleanBody(add, '');
      const old = await fsp.readFile(full, 'utf8');
      let next = appendText(old, body, args.heading);
      if (tags.length) { // new tags go into the frontmatter, not loose in the text
        const fm = splitFrontmatter(next); const had = cleanTags(fm.data.tags || []);
        const all = cleanTags([...had, ...tags]);
        if (all.length > had.length) next = fm.raw ? next.replace(/^(﻿?---\r?\n)([\s\S]*?)(\r?\n---)/, (a, s, mid, e) => `${s}${/^tags:/m.test(mid) ? mid.replace(/^tags:.*(?:\r?\n\s+-.*)*/m, `tags:\n${all.map((t) => `  - ${yamlStr(t)}`).join('\n')}`) : `tags:\n${all.map((t) => `  - ${yamlStr(t)}`).join('\n')}\n${mid}`}${e}`) : `${frontmatter({ tags: all })}\n\n${next}`;
      }
      await write(ctx, full, next);
      const c = card(info, full, { action: 'appended', words: wordCount(body), heading: args.heading || '' });
      return { text: `Added ${c.words} words to ${c.rel}${args.heading ? ` under "${args.heading}"` : ''} in vault "${info.name}".`, meta: { studio: c } };
    },
    async note_read(args, ws) {
      const info = await vaultOf(ws);
      const { hit } = await resolveNote(info, args.note ?? args.title ?? args.name);
      const text = await fsp.readFile(inVault(info.path, hit.rel), 'utf8');
      return { text: `${hit.rel}\n\n${text.length > 30000 ? `${text.slice(0, 30000)}\n…[cut short]` : text}`, meta: { note: { rel: hit.rel, path: hit.full } } };
    },
    async note_search(args, ws) {
      const info = await vaultOf(ws);
      const { notes } = await listNotes(info.path);
      const q = String(args.query ?? '').trim(); const tag = cleanTags([args.tag || ''])[0] || (q.startsWith('#') ? cleanTags([q])[0] : '');
      const qw = tag && q.startsWith('#') ? [] : words(q);
      const hits = [];
      for (const n of notes.sort((a, b) => b.mtime - a.mtime)) {
        let text = ''; try { const st = await fsp.stat(n.full); if (st.size < 2e6) text = await fsp.readFile(n.full, 'utf8'); } catch { continue; }
        const low = fold(text); const nameLow = fold(n.name);
        if (tag && !new RegExp(`(^|\\s)#${tag}(?![\\p{L}\\p{N}_-])`, 'iu').test(text) && !cleanTags(splitFrontmatter(text).data.tags || []).includes(tag)) continue;
        if (qw.length && !qw.every((w) => low.includes(w) || nameLow.includes(w))) continue;
        const score = qw.filter((w) => nameLow.includes(w)).length * 3 + qw.reduce((a, w) => a + Math.min(low.split(w).length - 1, 5), 0);
        const body = splitFrontmatter(text).body.replace(/^\s*#\s+.*\n/, ''); const bl = fold(body);
        const at = qw.length ? Math.max(0, bl.indexOf(qw.find((w) => bl.includes(w)) || '')) : 0;
        let from = Math.max(0, at - 60); if (from) { const sp = body.slice(from, at).search(/\s/); from = sp >= 0 ? from + sp + 1 : at; }
        const snippet = `${from ? '…' : ''}${body.slice(from, at + 160).replace(/^#+\s*/gm, '').replace(/\s+/g, ' ').trim()}`;
        hits.push({ rel: n.rel, name: n.name, score, snippet });
      }
      hits.sort((a, b) => b.score - a.score);
      const top = hits.slice(0, Math.min(Number(args.limit) || 12, 30));
      return { text: top.length ? `${hits.length} note${hits.length === 1 ? '' : 's'} match${tag ? ` #${tag}` : ''}${qw.length ? ` "${q}"` : ''} in vault "${info.name}":\n${top.map((h) => `- [[${linkTarget(notes, h)}]] (${h.rel}): ${h.snippet.slice(0, 160)}`).join('\n')}` : `No notes match ${q ? `"${q}"` : `#${tag}`} in vault "${info.name}".`, meta: { studio: { kind: 'note-search', query: q || `#${tag}`, vault: info.path, vaultName: info.name, total: hits.length, hits: top.map((h) => ({ rel: h.rel, name: h.name, snippet: h.snippet.slice(0, 160), path: path.join(info.path, h.rel) })) } } };
    },
    async note_folders(_args, ws) {
      const info = await vaultOf(ws);
      const { notes, folders } = await listNotes(info.path);
      const def = newNoteFolder(info.path);
      return { text: `Vault "${info.name}" (${info.path}): ${notes.length} notes.\nFolders (notes in each):\n${folders.map((f) => `- ${f.rel || '(top level)'}: ${f.count}`).join('\n')}\nNew notes go to: ${def || 'the top level'} unless a folder is given.`, meta: { studio: { kind: 'note-folders', vault: info.path, vaultName: info.name, total: notes.length, folders } } };
    },
    async note_link(args, ws, ctx) {
      const info = await vaultOf(ws);
      const from = await resolveNote(info, args.from ?? args.source ?? args.note);
      const to = await resolveNote(info, args.to ?? args.target);
      if (from.hit.rel === to.hit.rel) throw new Error('That is the same note twice: name two different notes to link.');
      const notes = from.notes;
      const both = args.both !== false && args.both !== 'false';
      const changed = [];
      for (const [a, b] of both ? [[from.hit, to.hit], [to.hit, from.hit]] : [[from.hit, to.hit]]) {
        const full = inVault(info.path, a.rel);
        const next = addRelated(await fsp.readFile(full, 'utf8'), linkTarget(notes, b));
        if (next !== null) { await write(ctx, full, next); changed.push(a.rel); made.add(full.toLowerCase()); }
      }
      const fromFull = path.join(info.path, from.hit.rel);
      const c = card(info, fromFull, { action: 'linked', other: to.hit.rel, otherPath: path.join(info.path, to.hit.rel), otherUri: obsidianUri(path.join(info.path, to.hit.rel)), both, changed });
      return { text: changed.length ? `Linked [[${linkTarget(notes, from.hit)}]] ${both ? '↔' : '→'} [[${linkTarget(notes, to.hit)}]] in vault "${info.name}" (added under "## Related" in ${changed.join(' and ')}).` : `Those notes already link to each other; nothing changed.`, meta: { studio: c } };
    },
  };
}
export const NOTE_TOOL_NAMES = ['note_create', 'note_append', 'note_read', 'note_search', 'note_folders', 'note_link', 'note_edit'];

// ------------------------------------------------------------------ opening a note in Obsidian or in Explorer
export const obsidianUri = (full) => `obsidian://open?path=${encodeURIComponent(path.resolve(full))}`;
// Only notes inside a connected vault can be opened from the app.
export async function openNote(file, reveal, vaults) {
  const full = path.resolve(String(file || ''));
  const ok = vaults.filter(Boolean).some((v) => { try { inVault(v, path.relative(path.resolve(v), full)); return true; } catch { return false; } }) || made.has(full.toLowerCase());
  if (!ok || !/\.md$/i.test(full)) throw new Error('Only notes inside your connected vault can be opened from here.');
  if (!fs.existsSync(full)) throw new Error('That note isn’t there anymore (moved, renamed or deleted).');
  if (!reveal && !(await obsidianInstalled())) throw new Error('Obsidian doesn’t seem to be installed: nothing opens obsidian:// links. Use Show in Folder instead.');
  if (reveal) {
    revealLocal(full, { select: true });
    return { ok: true, path: full };
  }
  const [cmd, args] = process.platform === 'win32'
    ? ['rundll32.exe', ['url.dll,FileProtocolHandler', obsidianUri(full)]]
    : process.platform === 'darwin' ? ['open', [obsidianUri(full)]] : ['xdg-open', [obsidianUri(full)]];
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  return { ok: true, path: full };
}
