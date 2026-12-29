// The programs the setup's checklist offers next to Comedy Harness: Ollama (models on this PC), Obsidian (notes), Git
// and GitHub CLI. For each: is it here already, how it would be installed on this system, and installing it.
//
// Every download is the program's own official release, checked against the SHA-256 GitHub lists for it (and on
// Windows its publisher's signature), and saved straight to a file: Ollama's Windows setup is 2 GB.
//
//                Windows                          macOS                               Linux
//   Ollama       OllamaSetup.exe, for this user   Ollama.app into Applications        Ollama's install.sh, as administrator
//   Obsidian     Obsidian's setup, for this user  Obsidian.app from its disk image    its .deb, as administrator (apt)
//   Git          Git's setup, for this user       Homebrew, else Apple's own tools    the system's package manager
//   GitHub CLI   Comedy Harness's own copy in its data folder, on every system (no administrator needed)
//
// "As administrator" on Linux is pkexec, which asks for the password in a window of its own. Where none of this works,
// the answer says so and names the download page.
// Tests: COMEDY_SETUP_GITHUB (a stand-in for api.github.com), COMEDY_SETUP_RUN (a .mjs that is run instead of every
// installer and system command, with the command line as its arguments), COMEDY_SETUP_HOME (a stand-in home folder).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findOnPath } from '../mcp.js';
import { withDownload, saveBody } from '../downloads.js';
import { obsidianInstalled } from '../obsidian.js';
import { ensureCodeTools, codeToolsStatus, githubAuth } from '../codetools.js';
import { ownBin } from '../toolhome.js';

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
const home = () => process.env.COMEDY_SETUP_HOME || os.homedir();
const local = () => (process.env.COMEDY_SETUP_HOME ? path.join(home(), 'AppData', 'Local') : process.env.LOCALAPPDATA || path.join(home(), 'AppData', 'Local'));
const UA = { 'user-agent': 'ComedyHarness (setup)' };
const api = () => String(process.env.COMEDY_SETUP_GITHUB || 'https://api.github.com').replace(/\/+$/, '');

export const APPS = [
  { id: 'ollama', name: 'Ollama', repo: 'ollama/ollama', page: 'https://ollama.com/download' },
  { id: 'obsidian', name: 'Obsidian', repo: 'obsidianmd/obsidian-releases', page: 'https://obsidian.md/download' },
  { id: 'git', name: 'Git', repo: 'git-for-windows/git', page: 'https://git-scm.com/downloads' },
  { id: 'gh', name: 'GitHub CLI', repo: 'cli/cli', page: 'https://cli.github.com' },
];
const byId = new Map(APPS.map((a) => [a.id, a]));
const exists = (f) => { try { return !!f && fs.existsSync(f); } catch { return false; } };

// ---------------------------------------------------------------- is it here?
export function appPaths(id) {
  const h = home(); const l = local(); const pf = process.env.COMEDY_SETUP_HOME ? path.join(h, 'Program Files') : process.env.ProgramFiles || 'C:\\Program Files';
  if (id === 'ollama') return WIN ? [path.join(l, 'Programs', 'Ollama', 'ollama.exe'), path.join(l, 'Programs', 'Ollama', 'ollama app.exe')]
    : MAC ? ['/Applications/Ollama.app', path.join(h, 'Applications', 'Ollama.app'), '/usr/local/bin/ollama', '/opt/homebrew/bin/ollama']
      : ['/usr/local/bin/ollama', '/usr/bin/ollama', path.join(h, '.local', 'bin', 'ollama')];
  if (id === 'obsidian') return WIN ? [path.join(l, 'Programs', 'Obsidian', 'Obsidian.exe'), path.join(l, 'Obsidian', 'Obsidian.exe'), path.join(pf, 'Obsidian', 'Obsidian.exe')]
    : MAC ? ['/Applications/Obsidian.app', path.join(h, 'Applications', 'Obsidian.app')]
      : ['/usr/bin/obsidian', '/opt/Obsidian/obsidian', '/snap/bin/obsidian', '/var/lib/flatpak/exports/bin/md.obsidian.Obsidian', path.join(h, '.local', 'share', 'flatpak', 'exports', 'bin', 'md.obsidian.Obsidian')];
  if (id === 'git') return WIN ? [path.join(pf, 'Git', 'cmd', 'git.exe'), path.join(l, 'Programs', 'Git', 'cmd', 'git.exe')]
    : MAC ? ['/opt/homebrew/bin/git', '/usr/local/bin/git', '/Library/Developer/CommandLineTools/usr/bin/git', '/Applications/Xcode.app/Contents/Developer/usr/bin/git'] : ['/usr/bin/git', '/usr/local/bin/git'];
  if (id === 'gh') return [...(WIN ? [path.join(pf, 'GitHub CLI', 'gh.exe'), path.join(l, 'Microsoft', 'WinGet', 'Links', 'gh.exe')] : ['/opt/homebrew/bin/gh', '/usr/local/bin/gh', '/usr/bin/gh']), ownBin('gh')].filter(Boolean);
  return [];
}
// On macOS /usr/bin/git is only a stand-in that offers Apple's tools until they are installed: it doesn't count.
export async function findApp(id) {
  const bare = { ollama: 'ollama', obsidian: 'obsidian', git: 'git', gh: 'gh' }[id];
  if (!bare) return { found: false };
  if (process.env.COMEDY_SETUP_HOME) { const p = appPaths(id).find(exists); return p ? { found: true, path: p } : { found: false }; }
  let p = appPaths(id).find(exists) || '';
  if (!p && !(MAC && id === 'git')) p = findOnPath(bare) || '';
  if (!p && id === 'obsidian' && WIN && await obsidianInstalled(true)) p = 'obsidian://';
  return p ? { found: true, path: p } : { found: false };
}
export async function appsStatus() {
  return Promise.all(APPS.map(async (a) => ({ id: a.id, name: a.name, page: a.page, ...(await findApp(a.id)), plan: await planApp(a.id) })));
}

// ---------------------------------------------------------------- how it would be installed here
const pm = () => ['apt-get', 'dnf', 'pacman', 'zypper'].find((c) => findOnPath(c)) || '';
const has = (cmd) => !!process.env.COMEDY_SETUP_RUN || !!findOnPath(cmd);
// { how, admin, note }: how is download | own | brew | xcode | package | page.
export async function planApp(id, { platform = process.platform } = {}) {
  if (id === 'gh') return { how: 'own', admin: false };
  if (platform === 'win32') return { how: 'download', admin: false };
  if (platform === 'darwin') {
    if (id === 'git') return has('brew') ? { how: 'brew', admin: false } : { how: 'xcode', admin: false };
    return { how: 'download', admin: false };
  }
  // Linux
  if (!has('pkexec') && process.getuid?.() !== 0) return { how: 'page', admin: true, note: 'no-pkexec' };
  if (id === 'git') return pm() || process.env.COMEDY_SETUP_RUN ? { how: 'package', admin: true } : { how: 'page', admin: true };
  if (id === 'obsidian') return has('apt-get') ? { how: 'download', admin: true } : { how: 'page', admin: true };
  return { how: 'download', admin: true };
}

// ---------------------------------------------------------------- the release file
const ARCH = process.arch === 'arm64' ? 'arm64' : 'x64';
export function assetFor(id, version, { platform = process.platform, arch = ARCH } = {}) {
  const v = String(version || '').replace(/^v/, '');
  if (id === 'ollama') return platform === 'win32' ? /^OllamaSetup\.exe$/ : platform === 'darwin' ? /^Ollama-darwin\.zip$/ : /^install\.sh$/;
  if (id === 'obsidian') return platform === 'win32' ? new RegExp(`^Obsidian-${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.exe$`) : platform === 'darwin' ? /\.dmg$/ : (arch === 'arm64' ? /_arm64\.deb$/ : /_amd64\.deb$/);
  if (id === 'git') return arch === 'arm64' ? /^Git-[\d.]+-arm64\.exe$/ : /^Git-[\d.]+-64-bit\.exe$/;
  return null;
}
export async function latestAsset(id) {
  const a = byId.get(id);
  if (!a) throw new Error(`unknown program: ${id}`);
  const url = `${api()}/repos/${a.repo}/releases/latest`;
  const res = await fetch(url, { headers: { ...UA, ...githubAuth(url), accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}${res.status === 403 ? ' (too many requests for now; try again later)' : ''}`);
  const rel = await res.json();
  const want = assetFor(id, rel.tag_name);
  const f = want && (rel.assets || []).find((x) => want.test(x.name));
  if (!f) throw new Error(`${a.name}’s newest release (${rel.tag_name}) has no file for this PC`);
  const sha256 = /^sha256:([0-9a-f]{64})$/i.exec(f.digest || '')?.[1] || '';
  if (!sha256) throw new Error(`GitHub lists no checksum for ${f.name}, so it isn’t installed`);
  return { version: String(rel.tag_name || '').replace(/^v/, ''), name: f.name, url: f.browser_download_url, size: Number(f.size) || 0, sha256 };
}
// The sizes the checklist shows (what each one downloads here), looked up once.
const sizes = new Map();
export async function downloadSize(id) {
  if (sizes.has(id)) return sizes.get(id);
  let n = 0;
  try {
    const plan = await planApp(id);
    if (plan.how === 'download') n = (await latestAsset(id)).size;
    else if (plan.how === 'own') {
      const url = `${api()}/repos/cli/cli/releases/latest`;
      const res = await fetch(url, { headers: { ...UA, ...githubAuth(url) }, signal: AbortSignal.timeout(30000) });
      const rel = res.ok ? await res.json() : null;
      n = Number((rel?.assets || []).find((x) => /^gh_.*_(windows_amd64|windows_arm64|macOS_arm64|macOS_amd64|linux_amd64|linux_arm64)\.(zip|tar\.gz)$/.test(x.name) && x.name.includes({ win32: 'windows', darwin: 'macOS', linux: 'linux' }[process.platform]) && x.name.includes(process.arch === 'arm64' ? 'arm64' : 'amd64'))?.size) || 0;
    }
  } catch { n = 0; }
  if (n > 0) sizes.set(id, n);
  return n;
}

// ---------------------------------------------------------------- running things
// Like spawnSync, without stopping everything else while it runs: the setup window's own server answers its page from
// this same process. { status, stdout, stderr, error }.
export function spawnQuiet(file, args = [], { timeout = 60000, env = process.env, cwd } = {}) {
  return new Promise((resolve) => {
    let child;
    try { child = spawn(file, args, { env, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (error) { resolve({ status: null, stdout: '', stderr: '', error }); return; }
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => { stdout = (stdout + d).slice(-200000); });
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-200000); });
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, timeout);
    child.on('error', (error) => { clearTimeout(timer); resolve({ status: null, stdout, stderr, error }); });
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, stdout, stderr, error: null }); });
  });
}

// Runs a program to its end: { ok, code, output } (the last 3000 characters). A test's COMEDY_SETUP_RUN runs instead.
export function runIt(file, args = [], { timeout = 30 * 60000, env = process.env, cwd } = {}) {
  const fake = process.env.COMEDY_SETUP_RUN;
  const [cmd, argv] = fake ? [process.execPath, [fake, file, ...args]] : [file, args];
  return new Promise((resolve) => {
    let child;
    try { child = spawn(cmd, argv, { env, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { resolve({ ok: false, code: -1, output: e.message }); return; }
    let out = '';
    const add = (d) => { out = (out + d).slice(-6000); };
    child.stdout.on('data', add); child.stderr.on('data', add);
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, timeout);
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, code: -1, output: e.message }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, code, output: out.slice(-3000).trim() }); });
  });
}
// The environment for a Windows PowerShell the setup starts. A PSModulePath from PowerShell 7 (a terminal, or GitHub's
// steps) makes Windows PowerShell 5.1 load the wrong modules, and its own commands (Get-AuthenticodeSignature, the
// CIM ones) then fail without a word.
export function psEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  for (const k of Object.keys(env)) if (k.toUpperCase() === 'PSMODULEPATH') delete env[k];
  return env;
}
const lastLine = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
// As administrator on Linux: pkexec shows its own password window. Already root: straight away.
const asAdmin = (file, args, o) => (process.getuid?.() === 0 && !process.env.COMEDY_SETUP_RUN ? runIt(file, args, o) : runIt('pkexec', [file, ...args], o));

// Windows: is the file signed, and by whom? (Authenticode, through PowerShell.) Tests running stand-ins skip it.
// { status, subject }: Valid means the signature checks out (and the file is unchanged since it was signed).
async function signer(file) {
  const ps = `$s = Get-AuthenticodeSignature -LiteralPath $env:CH_FILE; "$($s.Status)|$($s.SignerCertificate.Subject)"`;
  const r = await spawnQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 180000, env: psEnv({ CH_FILE: file }) });
  const raw = String(r.stdout || '').trim();
  const sep = raw.indexOf('|');
  const status = sep >= 0 ? raw.slice(0, sep) : raw;
  const subject = sep >= 0 ? raw.slice(sep + 1) : '';
  return { status: status || (r.error ? r.error.message : String(r.stderr || '').trim().split(/\r?\n/)[0] || `no answer (exit code ${r.status})`), subject };
}
const SIGNERS = { ollama: /Ollama/i, obsidian: /Dynalist|Obsidian/i, git: /Johannes Schindelin|Git for Windows|Git Fundamentals/i };

async function fetchTo(asset, dir, d) {
  const res = await fetch(asset.url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(90 * 60000) });
  if (!res.ok) throw new Error(`${new URL(asset.url).host} answered ${res.status}`);
  await fsp.mkdir(dir, { recursive: true });
  return (await saveBody(res, path.join(dir, path.basename(asset.name)), d, { sha256: asset.sha256 })).file;
}

// ---------------------------------------------------------------- installing
// One program. tmp: a folder for its download (removed afterwards); by default a new one that only this user can open,
// since a name someone could guess in the shared temp folder would let another user swap the file before it runs as
// administrator. Resolves to { ok, how, version, error, page }.
// The folders downloads are in right now (electron/setupmode.js deletes what is left of them when the window is closed
// in the middle of one).
export const setupTemps = new Set();
export async function installApp(id, { dataDir, tmp = '', onStep = () => {} } = {}) {
  const a = byId.get(id);
  if (!a) return { ok: false, error: 'unknown program' };
  const plan = await planApp(id);
  const fail = (error) => ({ ok: false, how: plan.how, error: String(error?.message || error).slice(0, 400), page: a.page });
  try {
    if (plan.how === 'page') return fail(plan.note === 'no-pkexec' ? 'this needs administrator rights, and pkexec (the password window) isn’t on this PC' : `there is no way to install it here by itself`);
    if (plan.how === 'own') {
      // One code-tools job runs at a time, and a second request gets the running one's answer: when that was another job
      // (the setup's tools step), ask again once it is done.
      let r = null;
      for (let i = 0; i < 5; i++) {
        r = await ensureCodeTools(dataDir, { only: ['gh'] });
        if (r.nothing || r.results?.some((x) => x.id === 'gh') || codeToolsStatus(dataDir).tools.find((t) => t.id === 'gh')?.state === 'ready') break;
      }
      const row = r.results?.find((x) => x.id === 'gh');
      if (row && !row.ok) return fail(row.error);
      const now = codeToolsStatus(dataDir).tools.find((t) => t.id === 'gh');
      return now?.state === 'ready' ? { ok: true, how: 'own', version: now.version || '' } : fail('it didn’t come');
    }
    if (plan.how === 'brew') {
      onStep('install');
      const r = await runIt(findOnPath('brew') || 'brew', ['install', 'git'], { env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: '1' } });
      return r.ok ? { ok: true, how: 'brew' } : fail(lastLine(r.output) || 'brew didn’t finish');
    }
    if (plan.how === 'xcode') {
      // Apple's own window asks, downloads and installs; this waits up to 30 minutes for git to work.
      onStep('install');
      await runIt('xcode-select', ['--install'], { timeout: 60000 });
      for (let i = 0; i < 360; i++) {
        if ((await spawnQuiet('xcode-select', ['-p'], { timeout: 30000 })).status === 0 && exists('/Library/Developer/CommandLineTools/usr/bin/git')) return { ok: true, how: 'xcode' };
        await new Promise((r) => setTimeout(r, 5000));
      }
      return fail('Apple’s developer tools weren’t installed (the window was closed, or it takes longer)');
    }
    if (plan.how === 'package') {
      onStep('install');
      const m = pm() || 'apt-get';
      const args = { 'apt-get': ['install', '-y', 'git'], dnf: ['install', '-y', 'git'], pacman: ['-S', '--noconfirm', 'git'], zypper: ['--non-interactive', 'install', 'git'] }[m];
      // apt's lists first: stale ones make it fail ("held broken packages"). One administrator prompt for both.
      const r = m === 'apt-get' ? await asAdmin('/bin/sh', ['-c', 'apt-get update -qq; apt-get install -y git']) : await asAdmin(findOnPath(m) || m, args);
      return r.ok ? { ok: true, how: 'package' } : fail(r.code === 126 || r.code === 127 ? 'the password window was closed' : lastLine(r.output) || `${m} didn’t finish`);
    }
    // A download from the program's own GitHub release.
    const asset = await latestAsset(id);
    const base = tmp || await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-setup-'));
    const dir = path.join(base, id);
    const gone = tmp ? dir : base;
    setupTemps.add(gone);
    // A download that breaks off, or fails its checksum or signature check, is deleted too.
    try {
    const file = await withDownload({ name: `${a.name} ${asset.version}`, kind: 'setup', from: asset.url, total: asset.size }, async (d) => {
      const f = await fetchTo(asset, dir, d);
      d.step('verify');
      if (WIN && SIGNERS[id] && !process.env.COMEDY_SETUP_RUN) {
        const sig = await signer(f);
        if (sig.status !== 'Valid' || !SIGNERS[id].test(sig.subject)) throw new Error(`${asset.name} isn’t signed by ${a.name}’s publisher, so it wasn’t run (Windows says: ${sig.status}${sig.subject ? `, ${sig.subject}` : ''})`);
      }
      return f;
    });
    onStep('install');
      if (WIN) {
        const args = { ollama: ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES'], obsidian: ['/S'], git: ['/VERYSILENT', '/NORESTART', '/NOCANCEL', '/SP-', '/SUPPRESSMSGBOXES', '/CURRENTUSER'] }[id];
        const r = await runIt(file, args);
        return r.ok ? { ok: true, how: 'download', version: asset.version } : fail(lastLine(r.output) || `its setup ended with code ${r.code}`);
      }
      if (MAC) return { ...(await macApp(id, file, a.name)), version: asset.version };
      // Linux
      if (id === 'ollama') {
        const r = await asAdmin('/bin/sh', [file]);
        return r.ok ? { ok: true, how: 'download', version: asset.version } : fail(r.code === 126 || r.code === 127 ? 'the password window was closed' : lastLine(r.output) || 'Ollama’s install script didn’t finish');
      }
      const r = await asAdmin('/bin/sh', ['-c', 'apt-get update -qq; apt-get install -y "$1"', 'sh', file]);
      return r.ok ? { ok: true, how: 'download', version: asset.version } : fail(r.code === 126 || r.code === 127 ? 'the password window was closed' : lastLine(r.output) || 'apt-get didn’t finish');
    } finally { await fsp.rm(gone, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); setupTemps.delete(gone); }
  } catch (e) { return fail(e); }
}

// macOS: Ollama.app out of its zip, Obsidian.app out of its disk image, into /Applications (or ~/Applications when that
// can't be written), after Apple's own check that the app is signed and unchanged.
async function macApp(id, file, name) {
  const work = path.join(path.dirname(file), 'unpacked');
  await fsp.mkdir(work, { recursive: true });
  let mount = '';
  try {
    let app = '';
    if (id === 'ollama') {
      const r = await runIt('/usr/bin/ditto', ['-x', '-k', file, work]);
      if (!r.ok) throw new Error(lastLine(r.output) || 'the zip couldn’t be unpacked');
      app = path.join(work, 'Ollama.app');
    } else {
      mount = path.join(work, 'disk');
      await fsp.mkdir(mount, { recursive: true });
      const r = await runIt('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, file]);
      if (!r.ok) { mount = ''; throw new Error(lastLine(r.output) || 'the disk image couldn’t be opened'); }
      app = path.join(mount, 'Obsidian.app');
    }
    if (!process.env.COMEDY_SETUP_RUN) {
      if (!exists(app)) throw new Error(`${path.basename(file)} has no ${name}.app in it`);
      const c = await runIt('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], { timeout: 300000 });
      if (!c.ok) throw new Error(`${name}.app didn’t pass Apple’s signature check, so it wasn’t installed`);
    }
    let into = '/Applications';
    try { fs.accessSync(into, fs.constants.W_OK); } catch { into = path.join(home(), 'Applications'); }
    if (process.env.COMEDY_SETUP_HOME) into = path.join(home(), 'Applications');
    await fsp.mkdir(into, { recursive: true });
    const dest = path.join(into, `${name}.app`);
    const stage = path.join(into, `.${name}.new-${process.pid}-${Date.now()}.app`);
    const old = path.join(into, `.${name}.old-${process.pid}-${Date.now()}.app`);
    const r = await runIt('/usr/bin/ditto', [app, stage]);
    if (!r.ok) { await fsp.rm(stage, { recursive: true, force: true }).catch(() => {}); throw new Error(lastLine(r.output) || `${name}.app couldn’t be copied`); }
    let movedOld = false;
    if (exists(dest)) { await fsp.rename(dest, old); movedOld = true; }
    try { await fsp.rename(stage, dest); } catch (e) {
      if (movedOld) await fsp.rename(old, dest).catch(() => {});
      await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
      throw e;
    }
    if (movedOld) await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
    return { ok: true, how: 'download', path: dest };
  } finally {
    if (mount) await runIt('/usr/bin/hdiutil', ['detach', mount, '-force'], { timeout: 60000 });
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------- the tutorial's buttons
// Opens a program the guide talks about: Ollama, Obsidian, or a terminal, so the guide's commands can be typed there.
// Only these, with fixed command lines: nothing the page sends is run.
export async function openApp(id) {
  const f = id === 'terminal' ? null : await findApp(id);
  const detached = (cmd, args) => { const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false }); c.on('error', () => {}); c.unref(); };
  if (id === 'terminal') {
    if (WIN) detached('cmd.exe', ['/c', 'start', '', findOnPath('wt') ? 'wt.exe' : 'powershell.exe']);
    else if (MAC) detached('open', ['-a', 'Terminal']);
    else {
      const t = ['x-terminal-emulator', 'gnome-terminal', 'konsole', 'xfce4-terminal', 'xterm'].find((c) => findOnPath(c));
      if (!t) throw new Error('No terminal program was found');
      detached(t, []);
    }
    return { ok: true };
  }
  if (!f.found) throw new Error(`${byId.get(id)?.name || id} isn’t installed`);
  if (id === 'ollama') {
    if (WIN) { const tray = path.join(path.dirname(f.path), 'ollama app.exe'); detached(exists(tray) ? tray : f.path, exists(tray) ? [] : ['serve']); }
    else if (MAC && /\.app$/.test(f.path)) detached('open', [f.path]);
    else detached(f.path, ['serve']);
    return { ok: true };
  }
  if (id === 'obsidian') {
    if (MAC) detached('open', [f.path]);
    else if (f.path === 'obsidian://' || !WIN) detached(WIN ? 'explorer.exe' : 'xdg-open', ['obsidian://']);
    else detached(f.path, []);
    return { ok: true };
  }
  throw new Error('Only Ollama, Obsidian and a terminal can be opened from here');
}
