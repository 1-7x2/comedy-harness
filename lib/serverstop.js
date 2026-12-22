// Stop, beside Start, for a model server on this PC (Settings → Models & Keys → Model Servers on This PC, 2026-12-22).
// The user pressed it, so it also stops one that Comedy Harness did not start. Strata and LM Studio are asked first,
// with their own command lines; any other server is the program that listens on its port, ended with what it started
// (a model runner holds the memory). Nothing else is touched:
// - which program that is, is looked up right before, never taken from a list;
// - a port that Docker, WSL, SSH or Windows itself holds open for a server somewhere else is refused: ending that
//   program would stop much more than one server;
// - LM Studio's own window is never closed, only its server is switched off.
// (lib/enginestop.js stops what Comedy Harness started when it closes; that one can't wait for answers.)
import path from 'node:path';
import { execFile } from 'node:child_process';
import { listening, portOf, strataCli, strataProfiles, lmsCli } from './serverstart.js';
import { withChildren, processesSync } from './enginestop.js';

const quote = (a) => (/^[\w\-.:\\/=@,+]+$/.test(a) ? a : `"${String(a).replace(/"/g, '""')}"`);
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
// Runs a program: { ok, out }. (.cmd and .bat go through cmd.exe, as in lib/serverstart.js.)
function runProgram(exe, args, { timeout = 15000 } = {}) {
  return new Promise((resolve) => {
    const bat = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe);
    const [file, argv, extra] = bat ? ['cmd.exe', ['/d', '/s', '/c', `"${[exe, ...args].map(quote).join(' ')}"`], { windowsVerbatimArguments: true }] : [exe, args, {}];
    try { execFile(file, argv, { windowsHide: true, timeout, maxBuffer: 8 << 20, ...extra }, (err, out) => resolve({ ok: !err, out: String(out || '') })); } catch { resolve({ ok: false, out: '' }); }
  });
}

// Programs that hold a port open for a server that runs somewhere else, or for all of Windows.
const NOT_THE_SERVER = /^(?:com\.docker\.|docker|vpnkit|wslrelay|wslhost|wslservice|wsl\b|vmmem|podman|gvproxy|colima|limactl|orbstack|ssh|svchost|system$|system idle|services$|launchd$|systemd|init$|kubectl|tailscaled?|cloudflared|ngrok|caddy|nginx|httpd|apache)/i;
export const holdsForOthers = (name) => NOT_THE_SERVER.test(path.basename(String(name || '').replace(/\\/g, '/')).replace(/\.exe$/i, ''));

// The programs that listen on this address's port. Two can share a port on different addresses (127.0.0.1 and
// 0.0.0.0): the one that has exactly this address is meant.
export async function pidsAt(url, { platform = process.platform, run = runProgram } = {}) {
  const port = portOf(url); if (!port) return [];
  if (platform === 'win32') {
    const host = new URL(url).hostname === '[::1]' ? '[::1]' : '127.0.0.1';
    const rows = (await run('netstat', ['-ano'])).out.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).filter((c) => c[0] === 'TCP' && c[1]?.endsWith(`:${port}`) && /:0$/.test(c[2] || ''));
    const mine = rows.filter((c) => c[1] === `${host}:${port}`);
    const all = mine.length ? mine : rows.filter((c) => /^(?:0\.0\.0\.0|\[::\]|\[::1\]):/.test(c[1]));
    return [...new Set(all.map((c) => Number(c.at(-1))).filter(Boolean))];
  }
  const pids = (await run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])).out.split(/\s+/).map(Number).filter(Boolean);
  if (pids.length || platform === 'darwin') return [...new Set(pids)];
  return [...new Set([...(await run('ss', ['-ltnpH', `sport = :${port}`])).out.matchAll(/pid=(\d+)/g)].map((m) => Number(m[1])))];
}
export async function programName(pid, { platform = process.platform, run = runProgram } = {}) {
  if (platform === 'win32') return /^"([^"]+)"/.exec((await run('tasklist', ['/FI', `PID eq ${Number(pid)}`, '/FO', 'CSV', '/NH'])).out.trim())?.[1] || '';
  return path.basename((await run('ps', ['-o', 'comm=', '-p', String(Number(pid))])).out.trim());
}

// Ends programs and what they started. Windows: at once (a server without a window has no gentler way there). macOS and
// Linux: asked to end first; group: the start command's own process group.
async function endPrograms(pids, group, { platform, run, kill, self }) {
  if (platform === 'win32') {
    const all = [...new Set([...pids, group].filter((p) => p > 4 && p !== self))];
    if (all.length) await run('taskkill', [...all.flatMap((p) => ['/PID', String(p)]), '/T', '/F']);
    return;
  }
  const all = [...withChildren(new Set(pids), new Set(group ? [group] : []), processesSync(), self)];
  const send = (sig, to) => { for (const p of to) { try { kill(p, sig); } catch { /* gone */ } } };
  const left = () => { const now = processesSync(); return all.filter((p) => now.has(p) && !now.get(p).dead); };
  send('SIGTERM', all);
  for (let i = 0; i < 30 && left().length; i++) await wait(100);
  send('SIGKILL', left());
}

// engine: { url, name, kind, start } (start: how it is started, when that is saved); child: the start command's own
// process, while it runs. Returns { ok: true } or { ok: false, error, by }: error is one of the page's own words (scripts/i18n/en.txt),
// {0} the server's name and {1} the program that holds it.
export const STOP_ERRORS = {
  elsewhere: '{1} runs {0}. Stop it there.',
  unknown: 'Couldn’t tell which program runs {0}. Stop it in its own window.',
  refused: 'Couldn’t stop {0}. Stop it in its own window.',
  again: '{0} still answers. Another program may have started it again: stop it there.',
};
export async function stopServer(engine, { child = 0, platform = process.platform, run = runProgram, on = listening, kill = process.kill.bind(process), self = process.pid, cli = strataCli, profiles = strataProfiles, lms = lmsCli, within = 10000 } = {}) {
  const no = (code, by = '') => ({ ok: false, code, error: STOP_ERRORS[code], by });
  const gone = async (ms) => { for (const end = Date.now() + ms; ;) { if (!(await on(engine.url))) return true; if (Date.now() >= end) return false; await wait(250); } };
  if (engine.kind === 'strata' || engine.start?.strata) {
    const exe = cli({ platform });
    const id = engine.start?.strata || (exe && (await profiles({ cli: exe, platform }).catch(() => [])).find((p) => portOf(p.url) === portOf(engine.url))?.id);
    if (exe && id) { await run(exe, ['runtime', 'stop', '--profile', id, '--quiet'], { timeout: 30000 }); if (await gone(3000) && !child) return { ok: true }; }
  } else if (engine.kind === 'lmstudio') {
    const exe = lms({ platform });
    if (exe) await run(exe, ['server', 'stop'], { timeout: 20000 });
    return (exe && await gone(5000)) ? { ok: true } : no('elsewhere', 'LM Studio');
  }
  const pids = await pidsAt(engine.url, { platform, run });
  for (const pid of pids) {
    if (pid === self) return no('elsewhere', 'Comedy Harness');
    const name = await programName(pid, { platform, run });
    if (pid <= 4 || holdsForOthers(name)) return no('elsewhere', name || 'Windows');
  }
  if (!pids.length && !child) return (await on(engine.url)) ? no('unknown') : { ok: true }; // (it ended by itself)
  await endPrograms(pids, child, { platform, run, kill, self });
  if (await gone(within)) return { ok: true };
  const now = await pidsAt(engine.url, { platform, run });
  return no(now.some((p) => pids.includes(p)) ? 'refused' : 'again'); // (the same program: it runs as an administrator, or as someone else)
}
