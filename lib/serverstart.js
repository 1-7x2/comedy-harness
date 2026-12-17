// Model servers on this PC that start with Comedy Harness, like Ollama (Settings → Models & keys → Model servers on
// this PC). A saved server ({ name, url, start, autoStart } in settings.localEngines) is started when Comedy Harness
// opens and nothing listens on its port. How it starts:
//   { strata: '<profile>' }      Strata's own command line, `strata runtime start --profile <profile>`: a background
//                                service; it stops when Comedy Harness closes, as every engine it started does
//                                (lib/enginestop.js, told through watchStarts). Its engine starts without the model in
//                                memory, like Ollama: the model loads when it is used (strataLazy)
//   { command: '<line>', cwd }   any command line, run through the shell with no window
// The start is found when the user ticks "Start it when Comedy Harness opens" on a running server: Strata from its
// saved profiles, LM Studio through its lms command, anything else from the command line of the process that listens
// on the server's port (Windows: netstat + Win32_Process; macOS and Linux: lsof, ss or /proc). Loopback servers only.
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn, execFile, execFileSync } from 'node:child_process';

const PROFILE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;
const exists = (f) => { try { return !!f && fs.statSync(f).isFile(); } catch { return false; } };
const qWin = (a) => (/^[A-Za-z0-9_\-.:\\/=@,+]+$/.test(a) ? a : `"${String(a).replace(/"/g, '""')}"`);
const qSh = (a) => (/^[A-Za-z0-9_\-.:/=@,+]+$/.test(a) ? a : `'${String(a).replace(/'/g, `'\\''`)}'`);

// Runs a program and gives back its output. A .cmd/.bat goes through cmd.exe (Node refuses to start one directly);
// that depends on the PC this runs on, not on the platform a caller asks about.
function runOut(exe, args, { timeout = 20000 } = {}) {
  return new Promise((resolve) => {
    const viaCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe);
    const [file, argv, extra] = viaCmd
      ? ['cmd.exe', ['/d', '/s', '/c', `"${[exe, ...args].map(qWin).join(' ')}"`], { windowsVerbatimArguments: true }]
      : [exe, args, {}];
    try { execFile(file, argv, { windowsHide: true, timeout, maxBuffer: 8 << 20, ...extra }, (err, stdout) => resolve({ ok: !err, out: String(stdout || '') })); }
    catch { resolve({ ok: false, out: '' }); }
  });
}

// ---------------------------------------------------------------- Strata
// Its command line: COMEDY_STRATA_CLI (checks), then where Strata's installer puts it (Windows
// %LOCALAPPDATA%\Strata\terminal\current\bin\strata.cmd; macOS and Linux $XDG_DATA_HOME/strata/... or
// ~/.local/share/strata/...), then the PATH.
export function strataCli({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  if (env.COMEDY_STRATA_CLI) return exists(env.COMEDY_STRATA_CLI) ? env.COMEDY_STRATA_CLI : '';
  const win = platform === 'win32';
  const name = win ? 'strata.cmd' : 'strata';
  const bin = (base) => path.join(base, 'terminal', 'current', 'bin', name);
  const spots = [];
  if (env.STRATA_COMPONENTS_DIR) spots.push(bin(path.dirname(env.STRATA_COMPONENTS_DIR)));
  spots.push(win ? bin(path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Strata'))
    : bin(path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'strata')));
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter)) if (dir) spots.push(path.join(dir.replace(/^"|"$/g, ''), name));
  return spots.find(exists) || '';
}

// A Strata profile puts its model in memory the moment it starts, also when nobody uses it: a 35B model for every time the
// app opened. Its server can start without (`lazy_load` in the run config: the first message loads it) and let go of it
// again (`idle_unload_s`), as Ollama does. Those belong to the run config, and the user's own files are not ours to change:
// Comedy Harness starts a copy, the profile "comedy-<name>", whose run config in ~/.comedy/strata is the user's with these
// two added. It is written again before every start, so a change in Strata is taken over. A server started from the
// user's own profile (by them, or by Strata) is left as it is.
const LAZY = 'comedy-';
export const STRATA_IDLE_S = 1800; // as long as an Ollama model stays (keep_alive 30m, public/app.js)
export const strataCopyDir = (home = os.homedir()) => path.join(home, '.comedy', 'strata');
export const strataCopyId = (id) => `${LAZY}${id}`.slice(0, 64);
// The user's own profile behind a copy ("comedy-launch-x" -> "launch-x"), for what is shown and saved.
export const strataOwnId = (id) => (String(id).startsWith(LAZY) ? String(id).slice(LAZY.length) : String(id));
const isCopy = (p) => String(p?.id || '').startsWith(LAZY) && /[\\/]\.comedy[\\/]strata[\\/]/.test(String(p?.source_config || ''));
export const lazyConfig = (cfg, overrides = {}) => ({ ...cfg, ...overrides, lazy_load: true, ...(cfg.idle_unload_s == null ? { idle_unload_s: STRATA_IDLE_S } : {}) });
// The steps, as questions to Strata's command line (yield arguments, get its output back): the app asks without waiting in
// line, ComedyAgent's installer in one go. Gives the profile to start, or the user's own when a copy can't be made.
function* lazySteps(id, home) {
  const json = (t) => { try { return JSON.parse(t); } catch { return null; } };
  if (String(id).startsWith(LAZY)) return id;
  const own = json(yield ['profile', 'show', id, '--json'])?.profile; const from = own?.source_config;
  if (!from || !path.isAbsolute(from)) return id;
  const cfg = json(fs.readFileSync(from, 'utf8').replace(/^\uFEFF/, '')); if (!cfg || typeof cfg !== 'object') return id;
  const copy = strataCopyId(id); const file = path.join(strataCopyDir(home), `${id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.new`, JSON.stringify(lazyConfig(cfg, own.overrides || {}), null, 2), { mode: 0o600 }); fs.renameSync(`${file}.new`, file);
  const have = json(yield ['profile', 'show', copy, '--json']);
  if (have?.ok) return path.resolve(String(have.profile?.source_config || '')) === path.resolve(file) ? copy : id; // (a profile of the user's with that name is not touched)
  return json(yield ['profile', 'create', copy, '--from-config', file, '--json'])?.ok ? copy : id;
}
export async function strataLazy(id, { cli = strataCli(), home = os.homedir() } = {}) {
  if (!cli || !PROFILE_ID.test(String(id))) return id;
  try { const it = lazySteps(id, home); let r = it.next(); while (!r.done) r = it.next((await runOut(cli, r.value)).out); return r.value; } catch { return id; }
}
export function strataLazySync(id, { cli = strataCli(), home = os.homedir(), ask = null } = {}) {
  if (!cli || !PROFILE_ID.test(String(id))) return id;
  const viaCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cli);
  const run = ask || ((args) => { try { return String(viaCmd ? execFileSync('cmd.exe', ['/d', '/s', '/c', `"${[cli, ...args].map(qWin).join(' ')}"`], { windowsVerbatimArguments: true, windowsHide: true, timeout: 20000 }) : execFileSync(cli, args, { windowsHide: true, timeout: 20000 })); } catch (e) { return String(e.stdout || ''); } });
  try { const it = lazySteps(id, home); let r = it.next(); while (!r.done) r = it.next(run(r.value)); return r.value; } catch { return id; }
}

// Strata's saved serving profiles that can start (their run config is there), with the address each one serves on. (Our
// copies of them are left out: they stand for the profile they were made from.)
export async function strataProfiles({ cli = strataCli(), platform = process.platform } = {}) {
  if (!cli) return [];
  const list = await runOut(cli, ['profile', 'list', '--json'], { platform });
  let ids = [];
  try { ids = (JSON.parse(list.out).profiles || []).filter((p) => !isCopy(p)).map((p) => String(p.id || '')).filter((id) => PROFILE_ID.test(id)).slice(0, 12); } catch { return []; }
  const shown = await Promise.all(ids.map(async (id) => {
    const r = await runOut(cli, ['profile', 'show', id, '--effective', '--json'], { platform });
    try {
      const j = JSON.parse(r.out);
      const eff = j?.plan?.effective || {};
      const port = Number(eff.port || j?.profile?.overrides?.port) || 0;
      if (!j.ok || !port) return null;
      const host = ['0.0.0.0', '::', '', undefined].includes(eff.host) ? '127.0.0.1' : String(eff.host);
      return { id, model: String(j.plan?.model_name || ''), url: `http://${host.includes(':') ? `[${host}]` : host}:${port}` };
    } catch { return null; }
  }));
  return shown.filter(Boolean);
}

// ---------------------------------------------------------------- what listens on a port
export const portOf = (u) => { try { const x = new URL(u); return Number(x.port) || (x.protocol === 'https:' ? 443 : 80); } catch { return 0; } };

// Whether anything listens on the server's port (any answer at all: a server that is still loading counts).
export function listening(url, { timeoutMs = 800 } = {}) {
  let host = '127.0.0.1';
  try { host = new URL(url).hostname.replace(/^\[|\]$/g, ''); } catch { return Promise.resolve(false); }
  if (host === 'localhost') host = '127.0.0.1';
  const port = portOf(url);
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(timeoutMs, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

export async function pidOnPort(port, platform = process.platform) {
  if (platform === 'win32') {
    const r = await runOut('netstat', ['-ano', '-p', 'TCP'], { platform });
    const row = r.out.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find((c) => c[0] === 'TCP' && c[1]?.endsWith(`:${port}`) && /:0$/.test(c[2] || ''));
    return Number(row?.at(-1)) || 0;
  }
  const l = await runOut('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { platform });
  const pid = Number(l.out.split(/\s+/).find(Boolean)) || 0;
  if (pid || platform === 'darwin') return pid;
  const s = await runOut('ss', ['-ltnpH', `sport = :${port}`], { platform });
  return Number(/pid=(\d+)/.exec(s.out)?.[1]) || 0;
}

// The command line (and folder, where the OS tells) of the process listening on a port, to start it again later.
export async function commandOnPort(port, { platform = process.platform } = {}) {
  const pid = await pidOnPort(port, platform);
  if (!pid) return null;
  if (platform === 'win32') {
    const ps = `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}'; if ($p) { [pscustomobject]@{ cmd = [string]$p.CommandLine; exe = [string]$p.ExecutablePath } | ConvertTo-Json -Compress }`;
    const r = await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { platform });
    let line = '';
    try {
      const j = JSON.parse(r.out.trim());
      line = String(j?.cmd || '').trim();
      const exe = String(j?.exe || '').trim();
      // Windows CreateProcess can record an unquoted ExecutablePath with spaces in CommandLine; quote it for cmd.exe.
      if (line && exe && /\s/.test(exe) && !line.startsWith('"') && line.toLowerCase().startsWith(exe.toLowerCase())) {
        const rest = line.slice(exe.length);
        if (!rest || /^\s/.test(rest)) line = `"${exe}"${rest}`;
      }
    } catch { line = r.out.trim(); }
    return line ? { command: line } : null;
  }
  let args = [];
  try { args = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean); } catch { /* not Linux */ }
  let line = args.length ? args.map(qSh).join(' ') : (await runOut('ps', ['-o', 'command=', '-p', String(pid)], { platform })).out.trim();
  if (!line) return null;
  let cwd = '';
  try { cwd = fs.readlinkSync(`/proc/${pid}/cwd`); } catch {
    cwd = /^n(.+)$/m.exec((await runOut('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], { platform })).out)?.[1] || '';
  }
  line = line.slice(0, 4000);
  return cwd ? { command: line, cwd } : { command: line };
}

// LM Studio's own command line (lms), which starts its server without the window.
export function lmsCli({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  const name = platform === 'win32' ? 'lms.exe' : 'lms';
  const spots = [path.join(home, '.lmstudio', 'bin', name)];
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter)) if (dir) spots.push(path.join(dir.replace(/^"|"$/g, ''), name));
  return spots.find(exists) || '';
}

// How to start a server that is running now: { start } or { error, code }. The errors are the page's own words
// (translated there: scripts/i18n/en.txt). engine: { kind, url } (lib/localengines.js).
const NO_STRATA = 'Strata’s command line (strata) was not found on this PC.';
const UNKNOWN = 'Couldn’t tell which program serves this port. Add the server again with its start command.';
export async function findStart(engine, { platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  const port = portOf(engine?.url);
  if (!port) return { error: UNKNOWN, code: 'unknown' };
  if (engine.kind === 'strata') {
    const cli = strataCli({ env, platform, home });
    if (!cli) return { error: NO_STRATA, code: 'no-strata' };
    const prof = (await strataProfiles({ cli, platform })).find((p) => portOf(p.url) === port);
    if (!prof) return { error: 'No saved Strata profile serves this port. Save one in Strata first.', code: 'no-profile' };
    return { start: { strata: prof.id } };
  }
  if (engine.kind === 'lmstudio') {
    const lms = lmsCli({ platform, home });
    if (lms) return { start: { command: `${platform === 'win32' ? qWin(lms) : qSh(lms)} server start --port ${port}` } };
  }
  const found = await commandOnPort(port, { platform });
  return found ? { start: found } : { error: UNKNOWN, code: 'unknown' };
}

// A saved start, cleaned (what settings keep): { strata } or { command, cwd? }, else null.
export function cleanStart(s) {
  if (!s || typeof s !== 'object') return null;
  if (typeof s.strata === 'string' && PROFILE_ID.test(s.strata.trim())) return { strata: s.strata.trim() };
  const command = typeof s.command === 'string' ? s.command.replace(/[\r\n]+/g, ' ').trim().slice(0, 4000) : '';
  if (!command) return null;
  const cwd = typeof s.cwd === 'string' && path.isAbsolute(s.cwd.trim()) ? s.cwd.trim().slice(0, 500) : '';
  return cwd ? { command, cwd } : { command };
}

// The line a start runs, as shown to the user (Settings) and as the shell gets it.
export function startLine(start, { platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  const s = cleanStart(start);
  if (!s) return '';
  if (s.strata) {
    const cli = strataCli({ env, platform, home }) || 'strata';
    return [cli, 'runtime', 'start', '--profile', s.strata, '--quiet'].map(platform === 'win32' ? qWin : qSh).join(' ');
  }
  return s.command;
}

// Starts a saved server's program in the background, with no window (lib/enginestop.js stops it when Comedy Harness
// closes). Windows: a hidden cmd.exe (CREATE_NO_WINDOW via windowsHide: true) runs
// the command line directly so quoted paths, .cmd shims, and compound commands (set/cd/&&) all work and exit codes
// plus stderr logs are captured without flashing a console or causing EPIPE when Comedy Harness closes.
// macOS and Linux: sh -c, detached.
export function launch(start, { platform = process.platform, env = process.env, home = os.homedir(), spawnImpl = spawn, logFile = '' } = {}) {
  const s = cleanStart(start);
  const line = startLine(s, { platform, env, home });
  if (!line) throw new Error('This server has no start command.');
  if (s.strata && !strataCli({ env, platform, home })) throw new Error(NO_STRATA);
  const cwd = s.cwd && fs.existsSync(s.cwd) ? s.cwd : undefined;
  let fd = null;
  let usedLog = '';
  if (logFile && spawnImpl === spawn) {
    try {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      fd = fs.openSync(logFile, 'w');
      usedLog = logFile;
    } catch { fd = null; usedLog = ''; }
  }
  const stdio = fd !== null ? ['ignore', fd, fd] : 'ignore';
  let child;
  try {
    child = platform === 'win32'
      ? spawnImpl('cmd.exe', ['/d', '/s', '/c', `"${line}"`], { windowsVerbatimArguments: true, windowsHide: true, stdio, cwd })
      : spawnImpl('/bin/sh', ['-c', line], { detached: true, stdio, cwd });
  } finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch { /* closed */ } }
  }
  child.on?.('error', () => {});
  child.unref?.();
  return { line, child, logFile: usedLog };
}

// ---------------------------------------------------------------- starting-state tracker for all local engines
const DEFAULT_START_TIMEOUT_MS = 5 * 60 * 1000; // Strata 35B / large GGUFs can take 1-3 minutes to load weights
const DEFAULT_EXIT_GRACE_MS = 45 * 1000; // daemon launchers (lms server start, wrappers) may exit 0 while model loads
const ERROR_LINE_RE = /\b(error|failed|cannot|not found|not recognized|refused|denied|invalid|no such|exception|traceback|missing|oom|out of memory)\b/i;
const addrKey = (u) => {
  try {
    const x = new URL(String(u || '').trim());
    const h = ['localhost', '[::1]', '::1'].includes(x.hostname.toLowerCase()) ? '127.0.0.1' : x.hostname.toLowerCase();
    return `${x.protocol}//${h}:${portOf(u)}`;
  } catch { return String(u || '').trim().toLowerCase(); }
};
// Who wants to know what was started, and when it answers: { start(entry, { child, line }), ready(entry), fail(entry) }.
const starts = {};
export const watchStarts = (w) => { Object.assign(starts, w); };
const tell = (what, ...a) => { try { starts[what]?.(...a); } catch (e) { console.error(`[engines] ${what}: ${e.message}`); } }; // (it starts all the same)
const startStates = new Map(); // addrKey -> { url, name, line, state: 'starting'|'error', startedAt, error, logFile, timer }
let logSeq = 0;

function readLogError(logFile, { strict = false } = {}) {
  if (!logFile) return '';
  try {
    const raw = fs.readFileSync(logFile, 'utf8');
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    const errLine = [...lines].reverse().find((l) => ERROR_LINE_RE.test(l));
    if (strict) return errLine ? errLine.slice(0, 220) : '';
    return (errLine || lines.at(-1) || '').slice(0, 220);
  } catch { return ''; }
}

function makeLogPath(url) {
  const safe = addrKey(url).replace(/[^a-z0-9]+/gi, '_').slice(0, 48);
  return path.join(os.tmpdir(), `comedy-engine-${safe}-${process.pid}-${++logSeq}.log`);
}

function unlinkQuiet(file) {
  if (!file) return;
  try { fs.unlink(file, () => {}); } catch { /* busy or gone */ }
}

export function clearStartStatus(url) {
  const key = addrKey(url);
  const cur = startStates.get(key);
  if (cur?.timer) clearInterval(cur.timer);
  if (cur?.logFile) unlinkQuiet(cur.logFile);
  startStates.delete(key);
}

export function startStatus(url) {
  const key = addrKey(url);
  const cur = startStates.get(key);
  if (!cur) return null;
  if (cur.state === 'error' && Date.now() - cur.startedAt > 5 * 60 * 1000) {
    if (cur.logFile) unlinkQuiet(cur.logFile);
    startStates.delete(key);
    return null;
  }
  return {
    starting: cur.state === 'starting',
    secs: Math.max(0, Math.round((Date.now() - cur.startedAt) / 1000)),
    line: cur.line,
    ...(cur.error ? { error: cur.error } : {}),
  };
}

// Starts a saved server (Strata, LM Studio, llama.cpp, vLLM, or any custom command), tracks its startup so repeated
// clicks don't double-spawn, captures early launch errors, and watches until the server is actually ready.
export async function startServer(entry, {
  probe = listening,
  readyProbe = null,
  start = launch,
  lazy = strataLazy,
  onReady = () => {},
  onError = () => {},
  timeoutMs = DEFAULT_START_TIMEOUT_MS,
  exitGraceMs = DEFAULT_EXIT_GRACE_MS,
  pollMs = 1500,
  log = () => {},
} = {}) {
  const s = cleanStart(entry?.start);
  if (!s) throw new Error('This server has no start command.');
  if (!entry?.url) throw new Error('This server has no address.');
  const key = addrKey(entry.url);
  const existing = startStates.get(key);
  if (existing?.state === 'starting' && Date.now() - existing.startedAt < timeoutMs) {
    return { ok: true, starting: true, already: true, line: existing.line };
  }
  const checkReady = async () => {
    if (readyProbe) return Boolean(await readyProbe(entry.url).catch(() => false));
    return Boolean(await probe(entry.url).catch(() => false));
  };
  const portUp = Boolean(await probe(entry.url).catch(() => false));
  if (portUp) {
    if (!readyProbe || await checkReady()) {
      clearStartStatus(entry.url);
      return { ok: true, already: true, starting: false };
    }
    // Port is open but model is still loading (e.g. llama-server / vLLM HTTP 503): track as starting without re-spawning.
    const line = startLine(s);
    const st = { url: entry.url, name: entry.name || entry.url, line, state: 'starting', startedAt: Date.now(), error: '', logFile: '', timer: null };
    startStates.set(key, st);
    let ticking = false;
    const timer = setInterval(async () => {
      if (ticking) return;
      if (startStates.get(key) !== st) { clearInterval(timer); return; }
      ticking = true;
      try {
        if (await checkReady()) { clearInterval(timer); startStates.delete(key); try { onReady(); } catch { /* ignore */ } return; }
        if (Date.now() - st.startedAt >= timeoutMs) { clearInterval(timer); st.state = 'error'; st.error = 'Timed out waiting for server to finish loading.'; try { onError(st.error); } catch { /* ignore */ } }
      } finally { ticking = false; }
    }, pollMs);
    timer.unref?.();
    st.timer = timer;
    return { ok: true, already: true, starting: true, line };
  }

  clearStartStatus(entry.url);
  const logFile = start === launch ? makeLogPath(entry.url) : '';
  // (said before Strata is asked for its copy, which takes a moment: a second click meanwhile doesn't start it twice)
  const st = { url: entry.url, name: entry.name || entry.url, line: startLine(s), state: 'starting', startedAt: Date.now(), error: '', logFile, exitedAt: 0, exitCode: null, timer: null };
  startStates.set(key, st);
  let r;
  try {
    const run = s.strata ? { ...s, strata: await lazy(s.strata) } : s;
    r = start(run, logFile ? { logFile } : undefined);
    tell('start', { ...entry, start: run }, r);
  } catch (e) { startStates.delete(key); throw e; }
  st.line = r.line; st.logFile = r.logFile || logFile;
  log(`${st.name} was not running: started it (${r.line}).`);

  const fail = (msg) => {
    if (startStates.get(key) !== st || st.state !== 'starting') return;
    if (st.timer) { clearInterval(st.timer); st.timer = null; }
    st.state = 'error';
    st.error = msg;
    unlinkQuiet(st.logFile);
    st.logFile = '';
    tell('fail', entry);
    try { onError(msg); } catch { /* ignore */ }
  };
  const succeed = () => {
    if (startStates.get(key) !== st) return;
    if (st.timer) { clearInterval(st.timer); st.timer = null; }
    unlinkQuiet(st.logFile);
    startStates.delete(key);
    tell('ready', entry);
    try { onReady(); } catch { /* ignore */ }
  };

  r.child?.once?.('exit', async (code) => {
    st.exitedAt = Date.now();
    st.exitCode = code;
    if (code !== 0 && code !== null) {
      if (await checkReady()) { succeed(); return; }
      const detail = readLogError(st.logFile);
      fail(detail || `Process exited with code ${code}`);
    }
  });
  r.child?.once?.('error', (err) => {
    fail(err?.message || 'Failed to launch server process.');
  });

  let ticking = false;
  const timer = setInterval(async () => {
    if (ticking) return;
    if (startStates.get(key) !== st) { clearInterval(timer); return; }
    ticking = true;
    try {
      if (await checkReady()) { succeed(); return; }
      // Some CLIs (e.g. `lms server start` or wrapper scripts) detach a daemon and exit 0. If the log already holds
      // an explicit error and nothing listens, fail promptly; otherwise give the detached daemon exitGraceMs to open
      // its port (once its port is open, e.g. HTTP 503 loading weights, keep waiting up to timeoutMs).
      if (st.exitedAt && st.exitCode === 0) {
        const elapsedAfterExit = Date.now() - st.exitedAt;
        const explicitErr = elapsedAfterExit >= 1500 ? readLogError(st.logFile, { strict: true }) : '';
        if (explicitErr || elapsedAfterExit >= exitGraceMs) {
          if (!(await probe(entry.url).catch(() => false))) {
            const detail = explicitErr || readLogError(st.logFile);
            fail(detail || 'Start command exited before the server opened its port.');
            return;
          }
        }
      }
      if (Date.now() - st.startedAt >= timeoutMs) {
        const detail = readLogError(st.logFile);
        fail(detail || 'Timed out waiting for server to start.');
      }
    } finally { ticking = false; }
  }, pollMs);
  timer.unref?.();
  st.timer = timer;
  return { ok: true, starting: true, already: false, line: r.line };
}

// Starts every saved server that should start with Comedy Harness and isn't listening yet. Once per address per run.
const startedHere = new Set();
export async function startSavedServers(entries = [], { probe = listening, readyProbe = null, start = launch, lazy = strataLazy, onReady = () => {}, log = () => {}, watch = false } = {}) {
  const out = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    const s = cleanStart(e?.start);
    if (!s || e.autoStart === false || !e.url) continue;
    const key = addrKey(e.url);
    if (startedHere.has(key)) continue;
    if (await probe(e.url)) continue; // already running (or something else holds the port)
    startedHere.add(key);
    try {
      if (watch) {
        const r = await startServer(e, { probe: async () => false, readyProbe: readyProbe ? (u) => readyProbe(u, e) : null, start, lazy, onReady, log });
        out.push({ name: e.name || e.url, url: e.url, line: r.line, starting: true });
      } else {
        const run = s.strata ? { ...s, strata: await lazy(s.strata) } : s;
        const r = start(run);
        tell('start', { ...e, start: run }, r);
        out.push({ name: e.name || e.url, url: e.url, line: r.line });
        log(`${e.name || e.url} was not running: started it (${r.line}).`);
      }
    } catch (err) { out.push({ name: e.name || e.url, url: e.url, error: err.message }); }
  }
  return out;
}
