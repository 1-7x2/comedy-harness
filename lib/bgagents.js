// Background agents: a prompt the CLI's agent works on by itself, with no window, while you do other things.
// Started from the CLI (comedy run --bg "…") or the app (/bg …, the Agents tab); listed, followed, stopped, run again
// or removed from either, because each one is a pair of files in the data folder:
//   bg/<id>.json   what was asked, where, which model and preset, the process id, and (once ended) how it ended
//   bg/<id>.log    the run's events as JSON lines (cli.js --output-format stream-json)
// They run as a separate Node process (the system's node, detached, so they outlive the app; without one, the
// desktop app's own process, which stops when the app closes). With isolation "worktree" the agent works in its own
// Git copy; once it ended, the next listing commits its changes on a branch (lib/worktrees.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';

const dirOf = (data) => path.join(data, 'bg');
const recFile = (data, id) => path.join(dirOf(data), `${id}.json`);
const logFile = (data, id) => path.join(dirOf(data), `${id}.log`);
const SAFE = /^[a-z0-9-]{4,40}$/;
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const write = (data, rec) => { fs.mkdirSync(dirOf(data), { recursive: true }); fs.writeFileSync(recFile(data, rec.id), JSON.stringify(rec, null, 2)); };
const alive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

let nodeExe;
export function systemNode() {
  if (nodeExe !== undefined) return nodeExe;
  if (!process.versions.electron) { nodeExe = process.execPath; return nodeExe; }
  try { nodeExe = execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', ['node'], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).split(/\r?\n/)[0].trim(); } catch { nodeExe = ''; }
  return nodeExe;
}

// A number of a program is given to another one later, at the latest after a restart of the PC. So a run that began before the PC did, or
// that wrote its result a while ago, is over, whoever has its number now; and only a program that is ours is ever stopped.
const hasResult = (data, id) => { let fd; try { const f = logFile(data, id); const st = fs.statSync(f); if (Date.now() - st.mtimeMs < 60000) return false; fd = fs.openSync(f, 'r'); const b = Buffer.alloc(Math.min(st.size, 512 * 1024)); fs.readSync(fd, b, 0, b.length, st.size - b.length); return /"type":"result","subtype":"(?:success|error)"/.test(b.toString('utf8')); } catch { return false; } finally { if (fd !== undefined) fs.closeSync(fd); } };
const goesOn = (data, rec) => alive(rec.pid) && rec.started > Date.now() - os.uptime() * 1000 - 5000 && !hasResult(data, rec.id);
function isOurs(pid) {
  const [cmd, args] = process.platform === 'win32' ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`]] : ['ps', ['-o', 'args=', '-p', String(Number(pid))]];
  try { const line = execFileSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 10000 }); return /cli\.js|Comedy Harness|comedy/i.test(line); } catch { return true; } // (it can't be asked: as before)
}

const fill = (text, ...args) => text.replace(/\{(\d+)\}/g, (_, i) => String(args[i]));
// say: the app's translator, for the title its chat gets (the terminal speaks English).
// Starts one. opts: { data, cli (path to cli.js), prompt, workspace, model ('provider:name'), perm, title, env, worktree }
export async function startBg(opts) {
  const id = `bg-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const rec = { id, prompt: String(opts.prompt), workspace: opts.workspace || '', model: opts.model || '', perm: opts.perm || 'dontask', title: opts.title || String(opts.prompt).replace(/\s+/g, ' ').slice(0, 60), started: Date.now(), status: 'running', worktree: opts.worktree || null, isolation: opts.isolation || '' };
  return launch(opts, rec);
}
async function launch(opts, rec) {
  fs.mkdirSync(dirOf(opts.data), { recursive: true });
  const cwd = rec.worktree?.path || rec.workspace || process.cwd();
  const args = [opts.cli, 'run', rec.prompt, '--output-format', 'stream-json', '--perm', rec.perm, '--max-turns', '40', '--title', (opts.say || fill)('Background: {0}', rec.title), '-C', cwd, ...(rec.model ? ['--model', rec.model] : [])];
  const out = fs.openSync(logFile(opts.data, rec.id), 'a');
  const env = { ...(opts.env || process.env), COMEDY_BACKGROUND: rec.id, COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1' };
  // (cli.js inside the packaged app's app.asar can only be run by the app itself)
  const node = /\.asar[\\/]/i.test(opts.cli) ? '' : systemNode();
  let child;
  if (node) child = spawn(node, args, { cwd, env, detached: true, windowsHide: true, stdio: ['ignore', out, out] });
  else {
    const { utilityProcess } = await import('electron');
    child = utilityProcess.fork(args[0], args.slice(1), { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], serviceName: 'Comedy Harness background agent' });
    child.stdout?.on('data', (d) => fs.appendFileSync(logFile(opts.data, rec.id), d));
    child.stderr?.on('data', (d) => fs.appendFileSync(logFile(opts.data, rec.id), d));
  }
  await new Promise((r) => { if (child.pid) r(); else child.once?.('spawn', r); setTimeout(r, 2000); });
  rec.pid = child.pid || 0; rec.outlivesApp = !!node;
  child.unref?.();
  try { fs.closeSync(out); } catch { /* the child keeps its own handle */ }
  write(opts.data, rec);
  return rec;
}

// The events of a run (stream-json lines); other lines (stderr) as text events.
function events(data, id) {
  let text = '';
  try { text = fs.readFileSync(logFile(data, id), 'utf8'); } catch { return []; }
  return text.split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return { type: 'text', text: l }; } });
}
// Every background agent, newest first, with its state now. One that ended is finished off here: its result is
// read from its log, and its worktree's changes go on a branch (finish: lib/worktrees.js finishHelperWorktree).
export async function listBg(data, { finish } = {}) {
  let names = [];
  try { names = fs.readdirSync(dirOf(data)).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    const rec = read(path.join(dirOf(data), n));
    if (!rec?.id) continue;
    if (rec.status === 'running' && !goesOn(data, rec)) {
      const ev = events(data, rec.id);
      const res = [...ev].reverse().find((e) => e.type === 'result' && (e.subtype === 'success' || e.subtype === 'error'));
      rec.status = rec.stopped ? 'stopped' : res ? (res.is_error ? 'failed' : 'done') : 'failed';
      rec.ended = Date.now();
      rec.result = String(res?.result || res?.error || '').slice(0, 4000);
      rec.sessionId = res?.session_id || ev.find((e) => e.session_id)?.session_id || '';
      if (rec.worktree && finish && !rec.worktree.finished) {
        try { const fin = await finish(rec.worktree, `Background agent: ${rec.title}`); rec.worktree.finished = true; rec.branch = fin.changed ? fin.branch : ''; if (fin.error) rec.worktreeError = fin.error; } catch (e) { rec.worktreeError = e.message; }
      }
      write(data, rec);
    }
    if (rec.status === 'running' && !rec.sessionId) rec.sessionId = events(data, rec.id).find((e) => e.session_id)?.session_id || '';
    out.push(rec);
  }
  return out.sort((a, b) => b.started - a.started);
}
// What it did, as readable lines (the last n).
export function bgLog(data, id, n = 200) {
  if (!SAFE.test(id)) return '';
  const lines = [];
  for (const e of events(data, id)) {
    if (e.type === 'assistant' && (e.text || e.message?.content)) lines.push(`AI: ${String(e.text || e.message.content).slice(0, 2000)}`);
    else if (e.type === 'tool_use') lines.push(`> ${e.name} ${JSON.stringify(e.input || {}).slice(0, 300)}`);
    else if (e.type === 'tool_result') lines.push(`  ${e.ok === false ? '(failed) ' : ''}${String(e.output ?? e.content ?? '').split('\n')[0].slice(0, 300)}`);
    else if (e.type === 'result') lines.push(`= ${e.subtype}: ${String(e.result || e.error || '').slice(0, 1000)}`);
    else if (e.type === 'system' && e.subtype !== 'init') lines.push(`(${e.subtype}${e.error ? `: ${e.error}` : ''})`);
    else if (e.type === 'text' && e.text.trim()) lines.push(e.text);
  }
  return lines.slice(-n).join('\n');
}
export function stopBg(data, id) {
  const rec = SAFE.test(id) && read(recFile(data, id));
  if (!rec) throw new Error('That background agent isn’t there anymore.');
  if (rec.status === 'running' && goesOn(data, rec) && isOurs(rec.pid)) {
    if (process.platform === 'win32') { try { execFileSync('taskkill', ['/T', '/F', '/PID', String(rec.pid)], { windowsHide: true }); } catch { /* gone */ } }
    else { try { process.kill(-rec.pid, 'SIGTERM'); } catch { try { process.kill(rec.pid, 'SIGTERM'); } catch { /* gone */ } } }
  }
  rec.stopped = true; write(data, rec);
  return rec;
}
export function removeBg(data, id) {
  const rec = SAFE.test(id) && read(recFile(data, id));
  if (!rec) throw new Error('That background agent isn’t there anymore.');
  if (rec.status === 'running' && goesOn(data, rec)) throw new Error('It is still running: stop it first.');
  for (const f of [recFile(data, id), logFile(data, id)]) { try { fs.unlinkSync(f); } catch { /* gone */ } }
  return true;
}
// The same prompt again, as a new background agent.
export async function respawnBg(data, id, opts) {
  const rec = SAFE.test(id) && read(recFile(data, id));
  if (!rec) throw new Error('That background agent isn’t there anymore.');
  return startBg({ ...opts, data, prompt: rec.prompt, workspace: rec.workspace, model: rec.model, perm: rec.perm, title: rec.title });
}
// Follow a run's log until it ends (the CLI's "agents attach").
export async function* followBg(data, id, { interval = 700 } = {}) {
  let shown = 0;
  for (;;) {
    const lines = bgLog(data, id, 100000).split('\n').filter(Boolean);
    for (; shown < lines.length; shown++) yield lines[shown];
    const rec = read(recFile(data, id));
    if (!rec || (rec.status !== 'running') || !goesOn(data, rec)) { const rest = bgLog(data, id, 100000).split('\n').filter(Boolean); for (; shown < rest.length; shown++) yield rest[shown]; return; }
    await new Promise((r) => setTimeout(r, interval));
  }
}
