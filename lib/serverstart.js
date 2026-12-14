// Model servers on this PC that start with Comedy Harness, like Ollama (Settings → Models & keys → Model servers on
// this PC). A saved server ({ name, url, start, autoStart } in settings.localEngines) is started when Comedy Harness
// opens and nothing listens on its port. How it starts:
//   { strata: '<profile>' }      Strata's own command line, `strata runtime start --profile <profile>`: a background
//                                service that keeps serving after Comedy Harness closes (as Ollama does here)
//   { command: '<line>', cwd }   any command line, run through the shell with no window
// The start is found when the user ticks "Start it when Comedy Harness opens" on a running server: Strata from its
// saved profiles, LM Studio through its lms command, anything else from the command line of the process that listens
// on the server's port (Windows: netstat + Win32_Process; macOS and Linux: lsof, ss or /proc). Loopback servers only.
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';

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

// Strata's saved serving profiles that can start (their run config is there), with the address each one serves on.
export async function strataProfiles({ cli = strataCli(), platform = process.platform } = {}) {
  if (!cli) return [];
  const list = await runOut(cli, ['profile', 'list', '--json'], { platform });
  let ids = [];
  try { ids = (JSON.parse(list.out).profiles || []).map((p) => String(p.id || '')).filter((id) => PROFILE_ID.test(id)).slice(0, 12); } catch { return []; }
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
const portOf = (u) => { try { const x = new URL(u); return Number(x.port) || (x.protocol === 'https:' ? 443 : 80); } catch { return 0; } };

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

async function pidOnPort(port, platform) {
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
    const ps = `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`;
    const r = await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { platform });
    const line = r.out.trim();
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
export function lmsCli({ platform = process.platform, home = os.homedir() } = {}) {
  const f = path.join(home, '.lmstudio', 'bin', platform === 'win32' ? 'lms.exe' : 'lms');
  return exists(f) ? f : '';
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

// Starts a saved server's program in the background, with no window, not tied to Comedy Harness (it keeps running
// when Comedy Harness closes, like Ollama). Windows: a hidden cmd.exe that runs it in its own hidden console
// ("start /b"), so the programs it starts open no windows either. macOS and Linux: sh, detached.
export function launch(start, { platform = process.platform, env = process.env, home = os.homedir(), spawnImpl = spawn } = {}) {
  const s = cleanStart(start);
  const line = startLine(s, { platform, env, home });
  if (!line) throw new Error('This server has no start command.');
  if (s.strata && !strataCli({ env, platform, home })) throw new Error(NO_STRATA);
  const cwd = s.cwd && fs.existsSync(s.cwd) ? s.cwd : undefined;
  const child = platform === 'win32'
    ? spawnImpl('cmd.exe', ['/d', '/s', '/c', `"start "" /b ${line}"`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore', cwd })
    : spawnImpl('/bin/sh', ['-c', line], { detached: true, stdio: 'ignore', cwd });
  child.on?.('error', () => {});
  child.unref?.();
  return { line };
}

// Starts every saved server that should start with Comedy Harness and isn't listening yet. Once per address per run.
const startedHere = new Set();
export async function startSavedServers(entries = [], { probe = listening, start = launch, log = () => {} } = {}) {
  const out = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    const s = cleanStart(e?.start);
    if (!s || e.autoStart === false || !e.url) continue;
    const key = String(e.url).toLowerCase();
    if (startedHere.has(key)) continue;
    if (await probe(e.url)) continue; // already running (or something else holds the port)
    startedHere.add(key);
    try { const r = start(s); out.push({ name: e.name || e.url, url: e.url, line: r.line }); log(`${e.name || e.url} was not running: started it (${r.line}).`); }
    catch (err) { out.push({ name: e.name || e.url, url: e.url, error: err.message }); }
  }
  return out;
}
