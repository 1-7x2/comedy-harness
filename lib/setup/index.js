// The setup and the uninstaller behind their page (public/setup.html): /api/setup/*.
// Three places use it:
//   the setup window   electron/setupmode.js, from the Windows setup, the macOS disk image or the Linux install.sh:
//                      it puts Comedy Harness on the PC, then everything below
//   the app itself     server.js: the first start of a copy that had no setup (a portable zip, the .deb, from source),
//                      and Settings → Setup Guide later, without the part that puts the app on the PC
//   the uninstaller    electron/setupmode.js with --uninstall (Installed apps, or Settings → Uninstall)
// The checklist's programs are lib/setup/apps.js, the uninstaller's plan lib/setup/uninstall.js. What the setup did is
// kept in <data>/setup.json, which the uninstaller reads (it removes only programs the setup installed).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { APPS, appsStatus, installApp, openApp, downloadSize, psEnv, spawnQuiet } from './apps.js';
import { uninstallPlan, runUninstall, startFinishSoon, appParts } from './uninstall.js';
import { ensurePlainCopy, writeCommands, addToPathQuietly, binDir } from './commands.js';
import { placeWindowsApp } from './place.js';
import { ensureCodeTools, codeToolsStatus } from '../codetools.js';
import { downloadsState } from '../downloads.js';
import { LANGS, normLang } from '../../public/i18n.js';

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
export const PRODUCT = 'Comedy Harness';
// The models the Ollama guide offers to download (the app's own suggestions elsewhere too).
export const GUIDE_MODELS = ['gemma4:e4b', 'qwen3:8b', 'gemma3:4b'];

export const readRecord = (dataDir) => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'setup.json'), 'utf8')); } catch { return {}; } };
function writeRecord(dataDir, patch) {
  const next = { ...readRecord(dataDir), ...patch };
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'setup.json');
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, file);
  return next;
}
// The language, kept in settings.json (read and written as plain JSON: the sealed keys in it stay as they are).
export function readLanguage(dataDir) { try { return normLang(JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8').replace(/^\uFEFF/, '')).language || 'en'); } catch { return 'en'; } }
// Only where the app is not running (the setup window): inside the app, its own settings save does it (opts.setLanguage).
// The file keeps the app's 0600 (it can hold keys), and one that is there but can't be read (being written, broken) is
// left alone rather than replaced by just the language.
export async function writeLanguage(dataDir, language) {
  const file = path.join(dataDir, 'settings.json');
  let s = {};
  try { s = JSON.parse((await fsp.readFile(file, 'utf8')).replace(/^\uFEFF/, '')); } catch (e) { if (e.code !== 'ENOENT') s = null; }
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('settings.json couldn’t be read, so the language wasn’t saved there');
  s.language = language;
  await fsp.mkdir(dataDir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  if (!WIN) await fsp.chmod(tmp, 0o600).catch(() => {});
  await fsp.rename(tmp, file);
}
// A text in the language the setup was set to (public/i18n/<code>.json), for the few the windows show themselves.
export function uiText(dataDir, en) {
  const code = readLanguage(dataDir);
  if (code === 'en') return en;
  try { return JSON.parse(fs.readFileSync(new URL(`../../public/i18n/${code}.json`, import.meta.url), 'utf8')).strings?.[en] || en; } catch { return en; }
}

// Where the app goes. A folder that already holds other things gets a "Comedy Harness" folder inside it: the setup
// replaces what is in its folder, and must never empty one of yours.
// prefix: install.sh's --prefix (Linux), when it was given one.
export function defaultInstallDir(prefix = '') {
  if (WIN) return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', PRODUCT);
  if (MAC) return `/Applications/${PRODUCT}.app`;
  return path.join(prefix ? path.resolve(prefix) : path.join(os.homedir(), '.local'), 'opt', 'comedy-harness');
}
// From `ps -axo pid=,ppid=,command=`: the processes started from dirs that are not pid or anything under it (Electron's
// helpers hang off a zygote on Linux, not off the main process). dirs: the app's folder, or, in a folder that holds
// other things too, the app's own files in it (appParts), so that a program of yours there is never one of them.
export function otherProcesses(psText, dirs, pid) {
  const rows = psText.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] }));
  const mine = new Set([pid]);
  for (let grew = true; grew;) { grew = false; for (const p of rows) if (!mine.has(p.pid) && mine.has(p.ppid)) { mine.add(p.pid); grew = true; } }
  const at = [].concat(dirs).filter(Boolean).map((d) => String(d).replace(/\/+$/, ''));
  return rows.filter((p) => at.some((a) => p.cmd === a || p.cmd.startsWith(`${a}/`) || p.cmd.startsWith(`${a} `)) && !mine.has(p.pid)).map((p) => p.pid);
}
// A folder the install may take over (the update replaces it whole): none yet, an empty one, or one with nothing but the
// app in it (an older install, or our .app).
function freeForApp(p) {
  let list; try { list = fs.readdirSync(p); } catch { return !fs.existsSync(p); }
  if (!list.length) return true;
  if (list.includes('Contents') && fs.existsSync(path.join(p, 'Contents', 'MacOS', PRODUCT))) return true; // our .app
  return !!appParts(p)?.whole;
}
export function installTarget(dir, { mac = MAC } = {}) {
  const full = path.resolve(String(dir || defaultInstallDir()));
  try { if (!fs.statSync(full).isDirectory()) throw new Error(`the chosen path is a file, not a folder: ${full}`); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (freeForApp(full)) return full;
  // macOS: a Comedy Harness.app that is not ours is a folder too. The app goes beside it, never into it.
  if (mac && /\.app$/i.test(full)) return appBundleIn(path.dirname(full));
  // One that also holds anything of yours (a portable copy unpacked into it, or on Windows a folder called comedy-harness)
  // gets a folder of its own for the app inside. That can be a folder of yours too (Documents\Comedy Harness is where the
  // AI puts its files): then the next free name, Comedy Harness (2) and so on. install.ps1 picks the same.
  for (let n = 1; n < 1000; n++) { const sub = path.join(full, n === 1 ? PRODUCT : `${PRODUCT} (${n})`); if (freeForApp(sub)) return sub; }
  throw new Error(`no free folder for the app in ${full}`);
}
// macOS: where the app bundle goes in a folder. A Comedy Harness.app there that is not ours (no Contents/MacOS/Comedy
// Harness in it) is yours and stays: the app takes the next name, Comedy Harness 2.app and so on.
export function appBundleIn(into) {
  for (let n = 1; n < 1000; n++) {
    const dest = path.join(into, n === 1 ? `${PRODUCT}.app` : `${PRODUCT} ${n}.app`);
    if (!fs.existsSync(dest) || fs.existsSync(path.join(dest, 'Contents', 'MacOS', PRODUCT))) return dest;
  }
  throw new Error(`no free name for the app in ${into}`);
}

// What the setup's tools step leaves out: REA, which the app installs by itself at its first start.
export const SETUP_SKIPS = ['rea'];

// opts: { dataDir, mode: 'install' | 'app' | 'uninstall', root (the app's code), installer: { app, sh, prefix, setupFile },
//   pickFolder(start) → folder, finish({ launch }), uninstallWindow() (the app's Settings button), sandbox(),
//   shortcut(file, options) and folders { startMenu, desktop } (Windows) }
export function createSetup(opts) {
  const { dataDir, root } = opts;
  const mode = opts.mode || 'app';
  const pulls = new Map(); // model -> { got, total, done, error }
  // One job at a time for this setup instance: { kind: 'setup' | 'uninstall', running, steps, tools, done, log }.
  let job = null;
  const step = (id) => job?.steps.find((s) => s.id === id);
  const set = (id, patch) => { const s = step(id); if (s) Object.assign(s, patch); };
  function jobView() {
    if (!job) return null;
    const dl = downloadsState();
    const steps = job.steps.map((s) => {
      const app = APPS.find((a) => `app:${a.id}` === s.id);
      const d = app && s.state === 'running' ? dl.active.find((x) => x.kind === 'setup' && x.name.startsWith(app.name)) : null;
      return d ? { ...s, got: d.received, total: d.total, phase: d.step } : s;
    });
    // The tools step's list: what its own process last said (lib/setup/toolsapart.js), else looked up here.
    let tools = job.tools || null;
    if (!tools && !job.apart && job.dataDir && job.steps.some((s) => s.id === 'tools')) {
      try { tools = codeToolsStatus(job.dataDir).tools.filter((t) => !SETUP_SKIPS.includes(t.id) && t.state !== 'not-needed' && t.state !== 'optional' && t.state !== 'comes-with').map((t) => ({ id: t.id, name: t.name, state: t.state, error: t.error || '' })); } catch { tools = null; }
    }
    const tdl = job.toolDownloads || dl.active.filter((x) => x.kind === 'code-tools').map((x) => ({ name: x.name, got: x.received, total: x.total, step: x.step }));
    return { kind: job.kind, running: job.running, steps, tools, downloads: tdl, done: job.done, log: job.log?.slice(-40) || [] };
  }

  async function state() {
    const apps = mode === 'uninstall' ? [] : await appsStatus();
    const sizes = await Promise.all(apps.map((a) => (a.found ? 0 : downloadSize(a.id))));
    const record = readRecord(dataDir);
    return {
      mode, platform: process.platform, arch: process.arch, product: PRODUCT, version: opts.version || '',
      language: readLanguage(dataDir), languages: LANGS,
      install: mode === 'install' ? { dir: installTarget(!WIN && !MAC && opts.installer?.prefix ? defaultInstallDir(opts.installer.prefix) : record.installDir || defaultInstallDir()), canPick: WIN, desktop: record.desktop ?? true } : null,
      pathOffered: true, pathOn: record.path ?? (mode === 'install'),
      apps: apps.map((a, i) => ({ id: a.id, name: a.name, page: a.page, found: a.found, how: a.plan.how, admin: !!a.plan.admin, size: sizes[i] })),
      job: jobView(), record: { done: !!record.done, installed: record.installed || {} },
      models: GUIDE_MODELS,
      bin: binDir(dataDir),
    };
  }

  // ---- the setup
  // (Every program here runs without blocking: the window's page is answered from this same process.)
  async function filesStep(dir, desktop) {
    const inst = opts.installer || {};
    // Windows: the app the setup program unpacked (inst.app) goes into its folder, with its shortcuts and its entry in
    // Installed apps (lib/setup/place.js).
    if (WIN) return (opts.placeApp || placeWindowsApp)({ from: inst.app, dir, desktop, version: opts.version || '', system: opts.system !== false, shortcut: opts.shortcut || null, folders: opts.folders || {} });
    if (MAC) {
      const bundle = path.resolve(process.execPath, '..', '..', '..');
      if (path.resolve(bundle) === path.resolve(dir)) return dir; // it is already there
      let dest = dir; // (installTarget picked it: free, or ours)
      try { fs.accessSync(path.dirname(dir), fs.constants.W_OK); } catch { dest = appBundleIn(path.join(os.homedir(), 'Applications')); }
      const parent = path.dirname(dest);
      await fsp.mkdir(parent, { recursive: true });
      const stage = path.join(parent, `.comedy-install-${process.pid}-${Date.now()}.app`);
      const old = path.join(parent, `.comedy-old-${process.pid}-${Date.now()}.app`);
      const r = await spawnQuiet('/usr/bin/ditto', [bundle, stage], { timeout: 20 * 60000 });
      if (r.status !== 0) {
        await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
        throw new Error(String(r.stderr || r.error?.message || 'the app couldn’t be copied').trim());
      }
      let movedOld = false;
      if (fs.existsSync(dest)) { await fsp.rename(dest, old); movedOld = true; }
      try { await fsp.rename(stage, dest); } catch (e) {
        if (movedOld) await fsp.rename(old, dest).catch(() => {});
        await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
        throw e;
      }
      if (movedOld) await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
      return dest;
    }
    const r = await spawnQuiet('/bin/sh', [inst.sh, '--silent', ...(inst.prefix ? ['--prefix', inst.prefix] : [])], { timeout: 20 * 60000 });
    if (r.status !== 0) throw new Error(String(r.stderr || r.stdout || r.error?.message || 'install.sh did not finish').trim().split('\n').pop());
    return defaultInstallDir(inst.prefix);
  }

  async function runSetup(choice) {
    const apps = APPS.filter((a) => choice.apps?.includes(a.id)).map((a) => a.id);
    job = { kind: 'setup', running: true, dataDir, apart: !!opts.toolsApart, done: false, log: [], steps: [
      ...(mode === 'install' ? [{ id: 'files', state: 'waiting' }] : []),
      ...(choice.tools === false ? [] : [{ id: 'tools', state: 'waiting' }]),
      ...apps.map((id) => ({ id: `app:${id}`, state: 'waiting' })),
      { id: 'commands', state: 'waiting' },
    ] };
    const record = { version: opts.version || '', at: Date.now(), path: !!choice.path, desktop: !!choice.desktop, installed: { ...(readRecord(dataDir).installed || {}) } };
    try {
      if (mode === 'install') {
        set('files', { state: 'running' });
        try {
          record.installDir = await filesStep(installTarget(choice.dir), choice.desktop !== false);
          const sf = opts.installer?.setupFile;
          if (sf && fs.existsSync(sf)) Object.assign(record, { setupFile: sf, setupSize: fs.statSync(sf).size });
          set('files', { state: 'done' });
        } catch (e) { set('files', { state: 'failed', error: e.message }); throw e; }
        writeRecord(dataDir, record);
      }
      // The code tools (Node.js, REA, CodeGraph, RTK, the language servers…) and the programs side by side: they come
      // from different places, and the programs' setups run one after another.
      const tools = (async () => {
        if (!step('tools')) return; // a quiet install: the app gets them at its first start
        set('tools', { state: 'running' });
        const mine = job; const onReport = (m) => { if (Array.isArray(m?.tools)) mine.tools = m.tools; if (Array.isArray(m?.downloads)) mine.toolDownloads = m.downloads; };
        const r = await (opts.ensureTools || ensureCodeTools)(dataDir, { skip: SETUP_SKIPS, onReport }).catch((e) => ({ ok: false, results: [{ ok: false, error: e.message }] }));
        const failed = (r.results || []).filter((x) => !x.ok);
        set('tools', { state: failed.length ? 'failed' : 'done', error: failed.map((x) => `${x.name || ''}: ${x.error}`).join('; ').slice(0, 600) });
      })();
      const programs = (async () => {
        for (const id of apps) {
          set(`app:${id}`, { state: 'running' });
          const r = await (opts.installApp || installApp)(id, { dataDir, onStep: (phase) => set(`app:${id}`, { phase }) });
          set(`app:${id}`, { state: r.ok ? 'done' : 'failed', error: r.error || '', page: r.ok ? '' : r.page || '' });
          if (r.ok) record.installed[id] = { ok: true, how: r.how, version: r.version || '', at: Date.now() };
          writeRecord(dataDir, { installed: record.installed });
        }
      })();
      // (Both end before anything that went wrong in one is passed on: the job is over only when nothing runs any more.)
      const broken = (await Promise.allSettled([tools, programs])).find((r) => r.status === 'rejected');
      if (broken) throw broken.reason;
      set('commands', { state: 'running' });
      try {
        if (root && /\.asar([\\/]|$)/i.test(root)) {
          let stamp = {}; try { stamp = JSON.parse(fs.readFileSync(path.join(root, 'build', 'version.json'), 'utf8')); } catch { /* from source */ }
          await ensurePlainCopy({ root, dataDir, stamp });
        }
        writeCommands(dataDir);
        if (choice.path) { const r = await addToPathQuietly(dataDir); if (!r.ok) throw new Error('the PATH couldn’t be changed'); }
        set('commands', { state: 'done' });
      } catch (e) { set('commands', { state: 'failed', error: e.message }); }
      writeRecord(dataDir, { ...record, done: true, doneAt: Date.now() });
    } catch (e) {
      // A step that failed says why. An error outside one (setup.json could not be written: a full disk) goes to the
      // steps it left open, so none says "Working…" for good.
      const noFiles = step('files')?.state === 'failed';
      for (const s of job.steps) if (s.state === 'running' || (s.state === 'waiting' && !noFiles)) Object.assign(s, { state: 'failed', error: e.message });
    } finally { job.running = false; job.done = true; }
  }

  // ---- the uninstaller
  let plan = null;
  async function getPlan() {
    const record = readRecord(dataDir);
    plan = await uninstallPlan({ dataDir, installDir: opts.appDir || record.installDir || '', record, userData: opts.userData || '' });
    const sandbox = WIN && (await spawnQuiet('net', ['user', 'ComedySandbox'], { timeout: 15000 })).status === 0;
    return { ...plan, sandbox, others: (await otherCopies()).length };
  }
  // Other running copies of the app (not this window and what it started): programs started from the app's own files.
  // In a folder that also holds things of yours, only those files, so a program of yours there is never closed.
  async function otherCopies() {
    const dir = opts.appDir || readRecord(dataDir).installDir || '';
    const own = dir ? appParts(dir) : null;
    if (!own) return [];
    if (WIN) {
      const ps = `$me = ${process.pid}; $all = @(Get-CimInstance Win32_Process); $mine = @{ $me = $true }
do { $grew = $false; foreach ($p in $all) { if (-not $mine[[int]$p.ProcessId] -and $mine[[int]$p.ParentProcessId]) { $mine[[int]$p.ProcessId] = $true; $grew = $true } } } while ($grew)
$parts = @($env:CH_PARTS -split '\\|' | Where-Object { $_ })
function Test-Part([string]$p) { foreach ($a in $parts) { if ($p -ieq $a -or $p.StartsWith($a + '\\', [StringComparison]::OrdinalIgnoreCase)) { return $true } }; return $false }
$all | Where-Object { $_.ExecutablePath -and (Test-Part $_.ExecutablePath) -and -not $mine[[int]$_.ProcessId] } | ForEach-Object { $_.ProcessId }`;
      const r = await spawnQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 30000, env: psEnv({ CH_PARTS: own.parts.join('|') }) });
      return String(r.stdout || '').split(/\s+/).map(Number).filter(Boolean);
    }
    const r = await spawnQuiet('ps', ['-axo', 'pid=,ppid=,command='], { timeout: 15000 });
    return otherProcesses(String(r.stdout || ''), own.parts, process.pid);
  }
  async function closeOthers() {
    const pids = await otherCopies();
    if (WIN && pids.length) await spawnQuiet('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `foreach ($id in @(${pids.join(',')})) { try { $null = (Get-Process -Id $id).CloseMainWindow() } catch { <# already closed #> } }`], { windowsHide: true, timeout: 20000, env: psEnv() });
    else for (const pid of pids) { try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ } }
    for (let i = 0; i < 20 && (await otherCopies()).length; i++) await new Promise((r) => setTimeout(r, 500));
    for (const pid of await otherCopies()) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
    return (await otherCopies()).length === 0;
  }
  async function runRemoval(choice) {
    job = { kind: 'uninstall', running: true, done: false, log: [], steps: [{ id: 'links', state: 'waiting' }, { id: 'files', state: 'waiting' }, ...((choice.apps || []).length ? [{ id: 'apps', state: 'waiting' }] : []), { id: 'finish', state: 'waiting' }] };
    try {
      if (!plan) await getPlan();
      let current = '';
      const onStep = (id) => { if (!step(id)) return; if (current) set(current, { state: 'done' }); current = id; set(current, { state: 'running' }); };
      const r = await runUninstall(plan, choice, { system: opts.system !== false, pathDir: binDir(dataDir), sandbox: choice.sandbox && opts.sandbox ? () => opts.sandbox(dataDir) : null, loginItem: opts.loginItem || null, onStep });
      if (current) set(current, { state: 'done' });
      job.log = r.log;
      set('finish', { state: 'running' });
      const later = [...r.later, ...(opts.userData && !plan.keep.some((g) => (choice.keep || []).includes(g.id)) ? [opts.userData] : []), ...(opts.alsoDelete || [])];
      // The app's folder goes whole only when nothing but the app is in it; else its own files, then the folder if empty.
      // The script waits for the programs started from those files only.
      await (opts.startFinish || startFinishSoon)(later, { appDir: plan.appDir ? (appParts(plan.appDir)?.parts || [plan.appDir]) : '', ifEmpty: plan.appDir && !plan.appWhole ? [plan.appDir] : [] });
      set('finish', { state: 'done' });
    } catch (e) {
      job.log.push(`stopped: ${e.message}`);
      for (const s of job.steps) if (s.state === 'running') Object.assign(s, { state: 'failed', error: e.message });
      if (step('finish')?.state !== 'failed') set('finish', { state: 'failed', error: e.message });
    } finally { job.running = false; job.done = true; }
  }

  // ---- Ollama, for the guide: is it running, which models are there, download one
  async function ollama() {
    try {
      const r = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(2000) });
      const j = await r.json();
      return { running: true, models: (j.models || []).map((m) => m.name), pulls: Object.fromEntries(pulls) };
    } catch { return { running: false, models: [], pulls: Object.fromEntries(pulls) }; }
  }
  function pull(model) {
    if (!GUIDE_MODELS.includes(model) || pulls.get(model)?.running) return;
    const p = { running: true, got: 0, total: 0, error: '' };
    pulls.set(model, p);
    (async () => {
      const res = await fetch('http://127.0.0.1:11434/api/pull', { method: 'POST', body: JSON.stringify({ model }), headers: { 'content-type': 'application/json' } });
      if (!res.ok || !res.body) throw new Error(`Ollama answered ${res.status}`);
      const layers = new Map(); let rest = '';
      const dec = new TextDecoder('utf-8');
      const parseLine = (l) => {
        if (!l.trim()) return;
        let j; try { j = JSON.parse(l); } catch { return; }
        if (j.error) throw new Error(j.error);
        if (j.digest && j.total) { layers.set(j.digest, [j.completed || 0, j.total]); p.got = [...layers.values()].reduce((a, [g]) => a + g, 0); p.total = [...layers.values()].reduce((a, [, t]) => a + t, 0); }
      };
      for await (const chunk of res.body) {
        rest += dec.decode(chunk, { stream: true });
        const lines = rest.split('\n'); rest = lines.pop();
        for (const l of lines) parseLine(l);
      }
      rest += dec.decode();
      if (rest) parseLine(rest);
    })().then(() => { p.running = false; p.done = true; }, (e) => { p.running = false; p.error = e.message; });
  }

  // ---- the routes
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const body = async (req) => { const parts = []; let len = 0; for await (const c of req) { const b = Buffer.isBuffer(c) ? c : Buffer.from(String(c)); len += b.length; if (len > 1e6) break; parts.push(b); } try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { return {}; } };
  const handle = async function handle(req, res, url) {
    const p = url.pathname; const m = req.method;
    if (!p.startsWith('/api/setup/')) return false;
    if (p === '/api/setup/state' && m === 'GET') return json(res, 200, await state()), true;
    if (p === '/api/setup/job' && m === 'GET') return json(res, 200, jobView() || {}), true;
    if (p === '/api/setup/language' && m === 'POST') {
      const { language } = await body(req);
      if (!LANGS.some((l) => l.code === language)) return json(res, 400, { error: 'unknown language' }), true;
      try { await (opts.setLanguage || ((l) => writeLanguage(dataDir, l)))(language); } catch (e) { return json(res, 409, { error: e.message }), true; }
      opts.onLanguage?.(language);
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/api/setup/pick-folder' && m === 'POST') {
      const { start } = await body(req);
      const dir = opts.pickFolder ? await opts.pickFolder(start) : '';
      return json(res, 200, { dir: dir ? installTarget(dir) : '' }), true;
    }
    if (p === '/api/setup/start' && m === 'POST') {
      if (mode === 'uninstall') return json(res, 400, { error: 'not here' }), true;
      if (job?.running) return json(res, 409, { error: 'already running' }), true;
      const b = await body(req);
      // tools: false (the guide inside the app installing one program): without the code tools step.
      runSetup({ dir: String(b.dir || ''), desktop: b.desktop !== false, path: !!b.path, apps: Array.isArray(b.apps) ? b.apps.map(String) : [], tools: b.tools !== false });
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/api/setup/open' && m === 'POST') {
      const { what } = await body(req);
      try { return json(res, 200, await openApp(String(what || ''))), true; } catch (e) { return json(res, 400, { error: e.message }), true; }
    }
    if (p === '/api/setup/ollama' && m === 'GET') return json(res, 200, await ollama()), true;
    if (p === '/api/setup/ollama/pull' && m === 'POST') { pull(String((await body(req)).model || '')); return json(res, 200, await ollama()), true; }
    if (p === '/api/setup/finish' && m === 'POST') {
      const b = await body(req);
      // The setup window ends with it: while something is still being installed, only when the page says so (it asks).
      if (opts.finish && job?.running && !b.anyway) return json(res, 409, { error: 'busy' }), true;
      writeRecord(dataDir, { seen: true });
      return json(res, 200, { ok: true }), opts.finish?.({ launch: !!b.launch, record: readRecord(dataDir) }), true;
    }
    if (p === '/api/setup/uninstall-window' && m === 'POST') {
      if (!opts.uninstallWindow) return json(res, 400, { error: 'The uninstaller runs from the desktop app.' }), true;
      const r = await opts.uninstallWindow();
      return json(res, r?.ok === false || r?.error ? 500 : 200, r), true; // the app shows the error
    }
    if (mode !== 'uninstall') return false;
    if (p === '/api/setup/uninstall' && m === 'GET') return json(res, 200, await getPlan()), true;
    if (p === '/api/setup/close-others' && m === 'POST') return json(res, 200, { ok: await closeOthers() }), true;
    if (p === '/api/setup/uninstall' && m === 'POST') {
      if (job?.running) return json(res, 409, { error: 'already running' }), true;
      const b = await body(req);
      // What to keep must be said: a request without the list (a bad body, a script) deletes nothing.
      if (!Array.isArray(b.keep)) return json(res, 400, { error: 'keep is missing' }), true;
      runRemoval({ keep: b.keep.map(String), apps: Array.isArray(b.apps) ? b.apps.map(String) : [], sandbox: b.sandbox !== false });
      return json(res, 200, { ok: true }), true;
    }
    return false;
  };
  // The setup and the uninstaller without a window ("Comedy Harness Setup <version>.exe" /S, and the Installed apps
  // entry's quiet uninstall): the app's files and the comedy command, no programs; or the app removed, keeping
  // everything that can't be got back. → { ok: every step was done, errors: what went wrong in the others }.
  handle.quietly = async (choice = {}) => {
    if (mode === 'uninstall') {
      if (!plan) await getPlan();
      await runRemoval({ keep: plan.keep.map((g) => g.id), apps: [], sandbox: false });
    } else {
      // Without a folder: where it was installed before, so a quiet update stays in place; else the usual one.
      await runSetup({ dir: String(choice.dir || readRecord(dataDir).installDir || ''), desktop: choice.desktop !== false, path: false, apps: [], tools: false });
    }
    return { ok: job.steps.every((s) => s.state === 'done'), errors: job.steps.filter((s) => s.state === 'failed').map((s) => `${s.id}: ${s.error || ''}`) };
  };
  // For electron/setupmode.js: is a job running, and did this setup put the app's files in place?
  handle.running = () => !!job?.running;
  handle.filesDone = () => job?.kind === 'setup' && job.steps.some((s) => s.id === 'files' && s.state === 'done');
  return handle;
}
