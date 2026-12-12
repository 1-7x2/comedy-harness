// The setup and the uninstaller behind their page (public/setup.html): /api/setup/*.
// Three places use it:
//   the setup window   electron/setupmode.js, from the Windows setup, the macOS disk image or the Linux install.sh:
//                      it puts Comedy Harness on the PC, then everything below
//   the app itself     server.js: the first start of a copy that had no setup (a portable zip, the .deb, from source),
//                      and Settings → Setup guide later, without the part that puts the app on the PC
//   the uninstaller    electron/setupmode.js with --uninstall (Installed apps, or Settings → Uninstall)
// The checklist's programs are lib/setup/apps.js, the uninstaller's plan lib/setup/uninstall.js. What the setup did is
// kept in <data>/setup.json, which the uninstaller reads (it removes only programs the setup installed).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { APPS, appsStatus, installApp, openApp, downloadSize, psEnv } from './apps.js';
import { uninstallPlan, runUninstall, startFinish } from './uninstall.js';
import { ensurePlainCopy, writeCommands, addToPath, binDir } from './commands.js';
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
  fs.writeFileSync(path.join(dataDir, 'setup.json'), JSON.stringify(next, null, 2));
  return next;
}
// The language, kept in settings.json (read and written as plain JSON: the sealed keys in it stay as they are).
export function readLanguage(dataDir) { try { return normLang(JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')).language || 'en'); } catch { return 'en'; } }
async function writeLanguage(dataDir, language) {
  const file = path.join(dataDir, 'settings.json');
  let s = {}; try { s = JSON.parse(await fsp.readFile(file, 'utf8')); } catch { /* new */ }
  s.language = language;
  await fsp.mkdir(dataDir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(s, null, 2));
  await fsp.rename(tmp, file);
}

// Where the app goes. A folder that already holds other things gets a "Comedy Harness" folder inside it: the setup
// replaces what is in its folder, and must never empty one of yours.
export function defaultInstallDir() {
  if (WIN) return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', PRODUCT);
  if (MAC) return `/Applications/${PRODUCT}.app`;
  return path.join(os.homedir(), '.local', 'opt', 'comedy-harness');
}
// From `ps -axo pid=,ppid=,command=`: the processes started from dir that are not pid or anything under it (Electron's
// helpers hang off a zygote on Linux, not off the main process).
export function otherProcesses(psText, dir, pid) {
  const rows = psText.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] }));
  const mine = new Set([pid]);
  for (let grew = true; grew;) { grew = false; for (const p of rows) if (!mine.has(p.pid) && mine.has(p.ppid)) { mine.add(p.pid); grew = true; } }
  const at = `${String(dir).replace(/\/+$/, '')}/`;
  return rows.filter((p) => p.cmd.startsWith(at) && !mine.has(p.pid)).map((p) => p.pid);
}
export function installTarget(dir) {
  const full = path.resolve(String(dir || defaultInstallDir()));
  let list = null; try { list = fs.readdirSync(full); } catch { return full; }
  if (!list.length || list.includes(`${PRODUCT}.exe`) || list.includes('comedy-harness')) return full;
  if (list.includes('Contents') && fs.existsSync(path.join(full, 'Contents', 'MacOS', PRODUCT))) return full; // our .app
  return path.join(full, PRODUCT);
}

// ---------------------------------------------------------------- one job at a time
// { kind: 'setup' | 'uninstall', running, steps: [{ id, state, error, page, got, total }], tools, done, log }
let job = null;
const step = (id) => job.steps.find((s) => s.id === id);
const set = (id, patch) => { const s = step(id); if (s) Object.assign(s, patch); };
function jobView() {
  if (!job) return null;
  const dl = downloadsState();
  const steps = job.steps.map((s) => {
    const app = APPS.find((a) => `app:${a.id}` === s.id);
    const d = app && s.state === 'running' ? dl.active.find((x) => x.kind === 'setup' && x.name.startsWith(app.name)) : null;
    return d ? { ...s, got: d.received, total: d.total, phase: d.step } : s;
  });
  let tools = null;
  if (job.dataDir && job.steps.some((s) => s.id === 'tools')) {
    try { tools = codeToolsStatus(job.dataDir).tools.filter((t) => t.state !== 'not-needed' && t.state !== 'optional' && t.state !== 'comes-with').map((t) => ({ id: t.id, name: t.name, state: t.state, error: t.error || '' })); } catch { tools = null; }
  }
  const tdl = dl.active.filter((x) => x.kind === 'code-tools').map((x) => ({ name: x.name, got: x.received, total: x.total, step: x.step }));
  return { kind: job.kind, running: job.running, steps, tools, downloads: tdl, done: job.done, log: job.log?.slice(-40) || [] };
}

// opts: { dataDir, mode: 'install' | 'app' | 'uninstall', root (the app's code), installer: { ps1, zip, sh, setupFile },
//   pickFolder(start) → folder, finish({ launch }), uninstallWindow() (the app's Settings button), sandbox() }
export function createSetup(opts) {
  const { dataDir, root } = opts;
  const mode = opts.mode || 'app';
  const pulls = new Map(); // model -> { got, total, done, error }

  async function state() {
    const apps = mode === 'uninstall' ? [] : await appsStatus();
    const sizes = await Promise.all(apps.map((a) => (a.found ? 0 : downloadSize(a.id))));
    const record = readRecord(dataDir);
    return {
      mode, platform: process.platform, arch: process.arch, product: PRODUCT, version: opts.version || '',
      language: readLanguage(dataDir), languages: LANGS,
      install: mode === 'install' ? { dir: installTarget(record.installDir || defaultInstallDir()), canPick: WIN, desktop: record.desktop ?? true } : null,
      pathOffered: true, pathOn: record.path ?? (mode === 'install'),
      apps: apps.map((a, i) => ({ id: a.id, name: a.name, page: a.page, found: a.found, how: a.plan.how, admin: !!a.plan.admin, size: sizes[i] })),
      job: jobView(), record: { done: !!record.done, installed: record.installed || {} },
      models: GUIDE_MODELS,
      bin: binDir(dataDir),
    };
  }

  // ---- the setup
  async function filesStep(dir, desktop) {
    const inst = opts.installer || {};
    if (WIN) {
      const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', inst.ps1, '--', '/S', `/D=${dir}`, desktop ? '/DESKTOP' : '/NODESKTOP'];
      const r = spawnSync('powershell.exe', args, { encoding: 'utf8', windowsHide: true, timeout: 20 * 60000, env: psEnv({ CH_STAGE: path.dirname(inst.zip || inst.ps1), COMEDY_INSTALL_SILENT: '1' }) });
      if (r.status !== 0) throw new Error(String(r.stderr || r.stdout || 'the files could not be copied').trim().split(/\r?\n/).pop());
      return dir;
    }
    if (MAC) {
      const bundle = path.resolve(process.execPath, '..', '..', '..');
      if (path.resolve(bundle) === path.resolve(dir)) return dir; // it is already there
      let into = path.dirname(dir);
      try { fs.accessSync(into, fs.constants.W_OK); } catch { into = path.join(os.homedir(), 'Applications'); }
      const dest = path.join(into, `${PRODUCT}.app`);
      fs.mkdirSync(into, { recursive: true });
      fs.rmSync(dest, { recursive: true, force: true });
      const r = spawnSync('/usr/bin/ditto', [bundle, dest], { encoding: 'utf8', timeout: 20 * 60000 });
      if (r.status !== 0) throw new Error(String(r.stderr || 'the app could not be copied').trim());
      return dest;
    }
    const r = spawnSync('/bin/sh', [inst.sh, '--silent'], { encoding: 'utf8', timeout: 20 * 60000 });
    if (r.status !== 0) throw new Error(String(r.stderr || r.stdout || 'install.sh did not finish').trim().split('\n').pop());
    return defaultInstallDir();
  }

  async function runSetup(choice) {
    const apps = APPS.filter((a) => choice.apps?.includes(a.id)).map((a) => a.id);
    job = { kind: 'setup', running: true, dataDir, done: false, log: [], steps: [
      ...(mode === 'install' ? [{ id: 'files', state: 'waiting' }] : []),
      { id: 'tools', state: 'waiting' },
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
        set('tools', { state: 'running' });
        const r = await (opts.ensureTools || ensureCodeTools)(dataDir, {}).catch((e) => ({ ok: false, results: [{ ok: false, error: e.message }] }));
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
      await Promise.all([tools, programs]);
      set('commands', { state: 'running' });
      try {
        if (root && /\.asar([\\/]|$)/i.test(root)) {
          let stamp = {}; try { stamp = JSON.parse(fs.readFileSync(path.join(root, 'build', 'version.json'), 'utf8')); } catch { /* from source */ }
          await ensurePlainCopy({ root, dataDir, stamp });
        }
        writeCommands(dataDir);
        if (choice.path) { const r = addToPath(dataDir); if (!r.ok) throw new Error('the PATH could not be changed'); }
        set('commands', { state: 'done' });
      } catch (e) { set('commands', { state: 'failed', error: e.message }); }
      writeRecord(dataDir, { ...record, done: true, doneAt: Date.now() });
    } catch { /* the failed step says why */ } finally { job.running = false; job.done = true; }
  }

  // ---- the uninstaller
  let plan = null;
  async function getPlan() {
    const record = readRecord(dataDir);
    plan = await uninstallPlan({ dataDir, installDir: opts.appDir || record.installDir || '', record, userData: opts.userData || '' });
    const sandbox = WIN && spawnSync('net', ['user', 'ComedySandbox'], { stdio: 'ignore', windowsHide: true }).status === 0;
    return { ...plan, sandbox, others: otherCopies().length };
  }
  // Other running copies of the app (not this window and what it started).
  function otherCopies() {
    const dir = opts.appDir || readRecord(dataDir).installDir || '';
    if (!dir) return [];
    if (WIN) {
      const ps = `$me = ${process.pid}; $all = @(Get-CimInstance Win32_Process); $mine = @{ $me = $true }
do { $grew = $false; foreach ($p in $all) { if (-not $mine[[int]$p.ProcessId] -and $mine[[int]$p.ParentProcessId]) { $mine[[int]$p.ProcessId] = $true; $grew = $true } } } while ($grew)
$all | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:CH_DIR + '\\', [StringComparison]::OrdinalIgnoreCase) -and -not $mine[[int]$_.ProcessId] } | ForEach-Object { $_.ProcessId }`;
      const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 30000, env: psEnv({ CH_DIR: dir }) });
      return String(r.stdout || '').split(/\s+/).map(Number).filter(Boolean);
    }
    const r = spawnSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' });
    return otherProcesses(String(r.stdout || ''), dir, process.pid);
  }
  async function closeOthers() {
    const pids = otherCopies();
    if (WIN && pids.length) spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `foreach ($id in @(${pids.join(',')})) { try { $null = (Get-Process -Id $id).CloseMainWindow() } catch {} }`], { windowsHide: true, timeout: 20000, env: psEnv() });
    else for (const pid of pids) { try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ } }
    for (let i = 0; i < 20 && otherCopies().length; i++) await new Promise((r) => setTimeout(r, 500));
    for (const pid of otherCopies()) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
    return otherCopies().length === 0;
  }
  async function runRemoval(choice) {
    job = { kind: 'uninstall', running: true, done: false, log: [], steps: [{ id: 'links', state: 'waiting' }, { id: 'files', state: 'waiting' }, ...((choice.apps || []).length ? [{ id: 'apps', state: 'waiting' }] : []), { id: 'finish', state: 'waiting' }] };
    try {
      if (!plan) await getPlan();
      let current = '';
      const onStep = (id) => { if (current) set(current, { state: 'done' }); current = step(id) ? id : current; set(current, { state: 'running' }); };
      const r = await runUninstall(plan, choice, { system: opts.system !== false, pathDir: binDir(dataDir), sandbox: choice.sandbox && opts.sandbox ? () => opts.sandbox(dataDir) : null, onStep });
      if (current) set(current, { state: 'done' });
      job.log = r.log;
      set('finish', { state: 'running' });
      const later = [...r.later, ...(opts.userData && !plan.keep.some((g) => (choice.keep || []).includes(g.id)) ? [opts.userData] : []), ...(opts.alsoDelete || [])];
      (opts.startFinish || startFinish)(later, { appDir: plan.appDir });
      set('finish', { state: 'done' });
    } catch (e) { job.log.push(`stopped: ${e.message}`); set('finish', { state: 'failed', error: e.message }); } finally { job.running = false; job.done = true; }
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
      for await (const chunk of res.body) {
        rest += Buffer.from(chunk).toString('utf8');
        const lines = rest.split('\n'); rest = lines.pop();
        for (const l of lines) {
          let j; try { j = JSON.parse(l); } catch { continue; }
          if (j.error) throw new Error(j.error);
          if (j.digest && j.total) { layers.set(j.digest, [j.completed || 0, j.total]); p.got = [...layers.values()].reduce((a, [g]) => a + g, 0); p.total = [...layers.values()].reduce((a, [, t]) => a + t, 0); }
        }
      }
    })().then(() => { p.running = false; p.done = true; }, (e) => { p.running = false; p.error = e.message; });
  }

  // ---- the routes
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const body = async (req) => { let s = ''; for await (const c of req) { s += c; if (s.length > 1e6) break; } try { return JSON.parse(s || '{}'); } catch { return {}; } };
  return async function handle(req, res, url) {
    const p = url.pathname; const m = req.method;
    if (!p.startsWith('/api/setup/')) return false;
    if (p === '/api/setup/state' && m === 'GET') return json(res, 200, await state()), true;
    if (p === '/api/setup/job' && m === 'GET') return json(res, 200, jobView() || {}), true;
    if (p === '/api/setup/language' && m === 'POST') {
      const { language } = await body(req);
      if (!LANGS.some((l) => l.code === language)) return json(res, 400, { error: 'unknown language' }), true;
      await writeLanguage(dataDir, language);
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
      runSetup({ dir: String(b.dir || ''), desktop: b.desktop !== false, path: !!b.path, apps: Array.isArray(b.apps) ? b.apps.map(String) : [] });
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
      writeRecord(dataDir, { seen: true });
      return json(res, 200, { ok: true }), opts.finish?.({ launch: !!b.launch, record: readRecord(dataDir) }), true;
    }
    if (p === '/api/setup/uninstall-window' && m === 'POST') {
      if (!opts.uninstallWindow) return json(res, 400, { error: 'The uninstaller runs from the desktop app.' }), true;
      return json(res, 200, await opts.uninstallWindow()), true;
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
}
