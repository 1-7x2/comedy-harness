// The engines Comedy Harness started (Ollama, and the saved model servers: Strata, LM Studio, llama.cpp, any command)
// stop when it closes, within 5 seconds (2026-12-16; until then they kept running). What counts:
// - Only engines started from here. One that was running already, or that you started yourself, is never touched.
// - Comedy Harness can be open more than once (the app, the browser version, a terminal, an IDE session, an
//   automation), and they share the engines: the last one to close stops them.
// - One that crashed or was ended in Task Manager could not stop anything: the next start finds its engines in the
//   list, still running, and stops them when it closes.
// The list is DATA/engines.json: { users: [{ pid, at }], engines: [{ url, name, kind, pid, child, how, strata?, at }] }.
// A process id can be given out again, so an engine is only ended while its process is the one that answers on its
// address. Everything at the end runs synchronously: it is the last thing the process does.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn, execFile } from 'node:child_process';
import { strataCli, lmsCli, pidOnPort, portOf } from './serverstart.js';

export const STOP_WITHIN_MS = 5000;
const alive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const quote = (a) => (/^[\w\-.:\\/=@,+]+$/.test(a) ? a : `"${String(a).replace(/"/g, '""')}"`);

// The processes that listen on this PC's ports: port -> pid, in one go.
export function listenersSync({ platform = process.platform, run = spawnSync, timeout = 1800 } = {}) {
  const out = new Map();
  const read = (cmd, args) => String(run(cmd, args, { windowsHide: true, timeout, encoding: 'utf8', maxBuffer: 8 << 20 })?.stdout || '');
  if (platform === 'win32') {
    for (const l of read('netstat', ['-ano', '-p', 'TCP']).split(/\r?\n/)) {
      const c = l.trim().split(/\s+/);
      if (c[0] === 'TCP' && /:0$/.test(c[2] || '')) { const port = Number(/:(\d+)$/.exec(c[1])?.[1]); if (port && !out.has(port)) out.set(port, Number(c.at(-1)) || 0); }
    }
    return out;
  }
  let pid = 0;
  for (const l of read('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn']).split('\n')) {
    if (l[0] === 'p') pid = Number(l.slice(1)) || 0;
    else if (l[0] === 'n') { const port = Number(/:(\d+)$/.exec(l)?.[1]); if (port && !out.has(port)) out.set(port, pid); }
  }
  if (!out.size && platform === 'linux') for (const l of read('ss', ['-ltnpH']).split('\n')) { const port = Number(/:(\d+)\s/.exec(l)?.[1]); const p = Number(/pid=(\d+)/.exec(l)?.[1]); if (port && p) out.set(port, p); }
  return out;
}
// macOS and Linux: every process, pid -> { parent, group, dead }. dead: it has ended, only its parent has not asked about
// it yet (a child of this very process stays so to the end, because nothing runs here any more).
export function processesSync({ run = spawnSync, timeout = 1500 } = {}) {
  const out = new Map();
  for (const l of String(run('ps', ['-A', '-o', 'pid=,ppid=,pgid=,stat='], { timeout, encoding: 'utf8', maxBuffer: 8 << 20 })?.stdout || '').split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)/.exec(l);
    if (m) out.set(Number(m[1]), { parent: Number(m[2]), group: Number(m[3]), dead: m[4][0] === 'Z' });
  }
  return out;
}
// The servers, what they started (a model runner holds the memory) and what that started; groups: every process in them.
export function withChildren(pids, groups, all, self = process.pid) {
  const out = new Set(pids);
  for (const [p, x] of all) if (groups.has(x.group)) out.add(p);
  for (let grew = true; grew;) { grew = false; for (const [p, x] of all) if (!out.has(p) && out.has(x.parent)) { out.add(p); grew = true; } }
  for (const p of [0, 1, self]) out.delete(p);
  return out;
}
// When a process started (ms), 0 when that can't be told.
export async function startedAt(pid, { platform = process.platform } = {}) {
  const out = (cmd, args) => new Promise((ok) => { execFile(cmd, args, { windowsHide: true, timeout: 8000 }, (_e, so) => ok(String(so || '').trim())); });
  if (platform === 'win32') return Date.parse(await out('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${Number(pid)}).StartTime.ToUniversalTime().ToString('o')`])) || 0;
  const t = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(await out('ps', ['-o', 'etime=', '-p', String(pid)]));
  return t ? Date.now() - (((Number(t[1]) || 0) * 24 + (Number(t[2]) || 0)) * 3600 + Number(t[3]) * 60 + Number(t[4])) * 1000 : 0;
}

export function createEngineKeeper({ dataDir, platform = process.platform, self = process.pid, run = spawnSync, go = spawn, isAlive = alive, listeners = listenersSync, bornAt = startedAt, kill = process.kill.bind(process), log = () => {} } = {}) {
  const file = path.join(dataDir, 'engines.json');
  const read = () => { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return { users: Array.isArray(j.users) ? j.users : [], engines: Array.isArray(j.engines) ? j.engines : [] }; } catch { return { users: [], engines: [] }; } };
  const write = (st) => {
    // (Windows refuses the rename while another Comedy Harness reads the list: again a moment later. An engine that is
    // not on it would never be stopped.)
    for (let tries = 1; ; tries++) {
      try {
        if (!st.users.length && !st.engines.length) { fs.rmSync(file, { force: true }); return; }
        fs.mkdirSync(dataDir, { recursive: true });
        const tmp = `${file}.${self}.tmp`; fs.writeFileSync(tmp, JSON.stringify(st)); fs.renameSync(tmp, file);
        return;
      } catch (e) { if (tries >= 8) { log(`The list of started engines could not be written: ${e.message}`); return; } sleep(25); }
    }
  };
  const boot = Date.now() - os.uptime() * 1000;
  // (an entry from before the PC was started last is nobody's: its number may be another program's by now)
  const usersOf = (st) => st.users.filter((u) => u.pid !== self && u.at > boot - 60000 && isAlive(u.pid));
  const key = (url) => `${portOf(url)}`;
  const procs = new Map(); // port -> the process of the start command
  let joined = false;
  let left = false;
  return {
    file,
    // This Comedy Harness is open. Engines of one that ended without stopping them are ours to stop from now on.
    join() {
      if (!fs.existsSync(dataDir)) return;
      joined = true;
      const st = read();
      st.engines = st.engines.filter((e) => e.at > boot - 60000);
      st.users = [...usersOf(st), { pid: self, at: Date.now() }];
      write(st);
    },
    // An engine was started from here. child: the process that started it (Windows: its hidden cmd.exe; macOS and Linux:
    // the leader of its own process group); proc: that process itself, as Node knows it.
    started({ url, name = '', kind = '', child = 0, strata = '', how = '', proc = null }) {
      joined = true; if (proc) procs.set(key(url), proc);
      const st = read();
      st.engines = [...st.engines.filter((e) => key(e.url) !== key(url)), { url, name, kind, child, how, ...(strata ? { strata } : {}), pid: 0, by: self, at: Date.now() }];
      write(st);
    },
    // It answers now: which process that is. A launcher can hand over to a program that was open all along (LM Studio's
    // window): that one stays, only its server is switched off.
    async ready(url, pid = 0) {
      const e0 = read().engines.find((e) => key(e.url) === key(url)); if (!e0) return;
      const p = pid || await pidOnPort(portOf(url), platform); if (!p) return;
      const born = await bornAt(p, { platform });
      const st = read(); const e = st.engines.find((x) => key(x.url) === key(url)); if (!e) return;
      e.pid = p; if (born && born < e.at - 3000) e.shared = true;
      write(st);
    },
    // The process of the start command while it runs, else 0: the Stop button ends it too (lib/serverstop.js). From Node,
    // not from its number: that can be another program's by now.
    childOf(url) { const c = procs.get(key(url)); return c && c.exitCode === null && c.signalCode === null ? c.pid || 0 : 0; },
    forget(url) { procs.delete(key(url)); const st = read(); st.engines = st.engines.filter((e) => key(e.url) !== key(url)); write(st); },
    list: () => read().engines,
    others: () => usersOf(read()).length, // how many other Comedy Harness are open: they keep what this one started
    // Comedy Harness closes. The last one open stops the engines; returns their names.
    leave({ within = STOP_WITHIN_MS } = {}) {
      if (left || !joined) return []; left = true;
      const end = Date.now() + within - 600; // (what is left is for the process itself to go)
      const st = read(); const others = usersOf(st);
      if (others.length || !st.engines.length) { st.users = others; write(st); return []; }
      const rest = () => Math.max(250, end - Date.now());
      // Asked to stop first, where the engine has a way for that; at most half of the time.
      for (const e of st.engines) {
        const half = Math.min(rest(), within / 2);
        if (e.strata) ask(strataCli({ platform }), ['runtime', 'stop', '--profile', e.strata, '--quiet'], half);
        else if (e.kind === 'lmstudio') ask(lmsCli({ platform }), ['server', 'stop'], half);
      }
      let on = listeners({ platform, run });
      // One that was started a moment ago may not answer yet.
      while (st.engines.some((e) => !e.pid && !isAlive(e.child) && !on.get(portOf(e.url)) && Date.now() - e.at < 8000) && Date.now() < end - 2000) { sleep(250); on = listeners({ platform, run }); }
      const pids = new Set(); const groups = new Set();
      // A PC so busy that the list did not come in time: the process it answered from this session is taken as it is.
      const blind = !on.size;
      for (const e of st.engines) {
        const there = on.get(portOf(e.url)) || (blind && e.pid && isAlive(e.pid) ? e.pid : 0);
        // Known: only while it is still the one that answers. Not known yet: what answers there, since nothing did when
        // it was started.
        if (!e.shared && there && (!e.pid || there === e.pid)) pids.add(there);
        if (e.by === self && e.child && isAlive(e.child)) (platform === 'win32' ? pids : groups).add(e.child);
      }
      pids.delete(self); pids.delete(0);
      if (platform === 'win32') {
        // With what they started, the model runners. It runs on its own: on a PC too busy to finish it in time it still
        // does its work after Comedy Harness is gone (waited for with a limit, it was cut off and ended nothing).
        if (pids.size) { try { const k = go('taskkill', [...[...pids].flatMap((p) => ['/PID', String(p)]), '/T', '/F'], { detached: true, windowsHide: true, stdio: 'ignore' }); k?.on?.('error', () => {}); k?.unref?.(); } catch { /* nothing to end it with */ } }
        while ([...pids].some(isAlive) && Date.now() < end) sleep(50);
      } else {
        // The server asked to end may leave its model runner behind, so each of them is ended by itself.
        const all = withChildren(pids, groups, processesSync({ run }), self);
        for (const g of groups) if (!all.has(g)) all.add(g); // (no ps here: what is known)
        const send = (sig, to) => { for (const p of to) { try { kill(p, sig); } catch { /* gone */ } } };
        const left = () => { const now = processesSync({ run }); return [...all].filter((p) => (now.size ? now.has(p) && !now.get(p).dead : isAlive(p))); };
        let still = [...all]; if (still.length) send('SIGTERM', still);
        while (still.length && (still = left()).length && Date.now() < end - 300) sleep(100);
        send('SIGKILL', still);
      }
      const names = st.engines.map((e) => e.name || e.url);
      log(`Stopped with Comedy Harness: ${names.join(', ')}.`);
      write({ users: [], engines: [] });
      return names;
    },
  };
  function ask(exe, args, timeout) {
    if (!exe) return;
    const bat = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe);
    try {
      if (bat) run('cmd.exe', ['/d', '/s', '/c', `"${[exe, ...args].map(quote).join(' ')}"`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore', timeout });
      else run(exe, args, { windowsHide: true, stdio: 'ignore', timeout });
    } catch { /* ended below */ }
  }
}
