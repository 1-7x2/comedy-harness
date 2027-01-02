// run_code (code mode): JavaScript that does many steps in one go by calling Comedy Harness's own tools. It runs in
// a separate Node process started with --permission and nothing allowed (lib/coderun-host.mjs), so the code itself
// cannot read or write files, start programs or use the network; every tools.<name>(args) call comes back here and
// goes through the chat's approval rules (one that needs the user's OK asks for it, and the code waits: lib/codecalls.js).
// One process per chat, kept for 10 quiet minutes so variables carry over (a REPL); at most 4 at once.
//
// Workflows: saved code-mode scripts, .comedy/workflows/<name>.js in the project or ~/.comedy/workflows/<name>.js;
// the first comment line says what it does, and `input` holds what it was given.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pausable } from './pausable.js';

const HOST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'coderun-host.mjs');
const IDLE = 10 * 60 * 1000;
const MAX = 4;

// hostDir: where the child's script is copied first (the packaged app keeps its files in app.asar, which a plain Node
// cannot read).
export function createCodeRunner({ nodeBin, hostDir = os.tmpdir(), spawnImpl = spawn }) {
  let host = '';
  const hostScript = () => {
    if (host && fs.existsSync(host)) return host;
    const text = fs.readFileSync(HOST, 'utf8');
    fs.mkdirSync(hostDir, { recursive: true });
    host = path.join(hostDir, 'coderun-host.mjs');
    if (!fs.existsSync(host) || fs.readFileSync(host, 'utf8') !== text) fs.writeFileSync(host, text);
    // Its real path: Node reads a program where it really is, and only that one place is allowed. Behind a link (/var on a Mac, a
    // data folder moved to another drive) it was refused its own file.
    host = fs.realpathSync.native(host);
    return host;
  };
  const runs = new Map(); // chat -> { child, ready, pending, at, timer }
  function stop(key) { const r = runs.get(key); if (!r) return; runs.delete(key); clearTimeout(r.timer); try { r.child.kill(); } catch { /* gone */ } for (const p of r.pending.values()) p.reject(new Error('the code runner stopped')); }
  function start(key) {
    const node = nodeBin();
    if (!node) throw new Error('run_code needs Node.js on this PC (nodejs.org).');
    // (only one that waits for its next turn: five chats at once, and the fifth one's code had ended the first one's in the middle)
    while (runs.size >= MAX) { const idle = [...runs.entries()].filter(([, r]) => !r.busy).sort((a, b) => a[1].at - b[1].at)[0]; if (!idle) break; stop(idle[0]); }
    // Nothing allowed but reading its own script: no files, no programs, no network, no workers, and no host env secrets.
    const script = hostScript();
    const safeEnv = {};
    for (const k of ['SystemRoot', 'WINDIR', 'TZ', 'LANG', 'LC_ALL', 'NODE_OPTIONS', 'NODE_EXTRA_CA_CERTS']) { if (process.env[k]) safeEnv[k] = process.env[k]; }
    const child = spawnImpl(node, ['--permission', `--allow-fs-read=${script}`, '--max-old-space-size=512', script], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true, cwd: os.tmpdir(), env: safeEnv });
    const r = { child, pending: new Map(), at: Date.now(), timer: null, onCall: null, onSvc: null, seq: 0 };
    let said = ''; child.stderr.on('data', (d) => { if (said.length < 4000) said += d; }); // (what Node says when it can't start)
    r.ready = new Promise((resolve, reject) => {
      const fail = (err) => { if (runs.get(key) === r) stop(key); reject(err); };
      const t = setTimeout(() => fail(new Error('the code runner did not start')), 15000);
      child.once('message', (m) => { clearTimeout(t); if (m?.type === 'ready') resolve(); else fail(new Error('the code runner did not start')); });
      child.once('error', (e) => { clearTimeout(t); fail(e); });
      // What it said can still be on its way when it is gone. "close" comes once all of it is here, and half a second is enough.
      const tell = () => { const why = said.split(/\r?\n/).find((l) => /error|not allowed/i.test(l))?.trim(); fail(new Error(`the code runner did not start${why ? `: ${why.slice(0, 200)}` : ''}`)); }; // (after it is ready this changes nothing)
      child.once('exit', () => { clearTimeout(t); const late = setTimeout(tell, 500); child.once('close', () => { clearTimeout(late); tell(); }); });
    });
    child.on('message', async (m) => {
      if (m?.type === 'done') { const p = r.pending.get(m.id); r.pending.delete(m.id); p?.resolve(m); return; }
      // A tool call, or a code-mode service (fs, tool search, store, skills: lib/codemode.js). An answer is text,
      // or { output, value } where value is structured data (parsed JSON) for the code.
      if (m?.type === 'call' || m?.type === 'svc') {
        let ok = true; let output = ''; let value;
        try {
          const res = m.type === 'call' ? await r.onCall(m.name, m.args, r.asked) : await r.onSvc(m.op, m.args || {});
          if (res && typeof res === 'object' && 'output' in res && Object.keys(res).every((k) => k === 'output' || k === 'value')) { output = String(res.output ?? ''); value = res.value; }
          else if (typeof res === 'string') output = res;
          else value = res;
        } catch (e) { ok = false; output = String(e?.message || e); }
        try { child.send({ type: 'result', id: m.id, ok, output, ...(value !== undefined ? { value } : {}) }); } catch { /* it stopped */ }
      }
    });
    child.on('exit', () => { if (runs.get(key) === r) runs.delete(key); for (const p of r.pending.values()) p.reject(new Error('the code runner stopped (out of memory, or the code ended it)')); r.pending.clear(); });
    runs.set(key, r);
    return r;
  }
  return {
    // { ok, output, value, error, calls }. onCall(name, args) runs a tool for the code (or throws why not); onSvc(op,
    // args) answers the code-mode services; info goes to the code as ALL_TOOLS and the like. onCall's third argument, asked(question), runs
    // a question to the user with the clock standing still.
    async run(key, code, { timeout = 60000, onCall, onSvc = async (op) => { throw new Error(`${op} is not available here`); }, info = {}, reset = false } = {}) {
      if (reset) stop(key);
      let r = runs.get(key);
      if (!r || r.child.exitCode !== null) r = start(key);
      r.busy = (r.busy || 0) + 1; try { return await turn(); } finally { r.busy--; }
      async function turn() {
      await r.ready;
      clearTimeout(r.timer); r.at = Date.now();
      let calls = 0;
      r.onCall = async (name, args, asked) => { calls++; if (calls > 500) throw new Error('more than 500 tool calls in one run'); return onCall(name, args, asked); };
      r.onSvc = onSvc;
      const id = ++r.seq;
      // The run's own limit, and a hard one here in case the code blocks its process (a loop with no await).
      const res = await new Promise((resolve, reject) => {
        const hard = pausable(timeout + 5000, () => { if (r.pending.delete(id)) { stop(key); resolve({ ok: false, output: '', error: `the code was still running after ${Math.round(timeout / 1000)} s, so it was stopped (its variables are gone)` }); } });
        const tell = (type) => { try { r.child.send({ type }); } catch { /* it stopped */ } };
        r.asked = async (question) => { hard.hold(); tell('hold'); try { return await question(); } finally { hard.go(); tell('go'); } };
        r.pending.set(id, {
          resolve: (v) => { hard.stop(); resolve(v); },
          reject: (e) => { hard.stop(); reject(e); },
        });
        try {
          r.child.send({ type: 'run', id, code: String(code), timeout, info });
        } catch (e) {
          r.pending.delete(id);
          hard.stop();
          reject(e);
        }
      });
      r.timer = setTimeout(() => stop(key), IDLE); r.timer.unref?.();
      return { ...res, calls };
      }
    },
    reset: stop,
    stopAll() { for (const k of [...runs.keys()]) stop(k); },
  };
}

// The saved workflows: [{ name, description, file, scope }]; a project's win over yours.
export function listWorkflows(ws, home = os.homedir()) {
  const out = new Map();
  for (const [dir, scope] of [[path.join(home, '.comedy', 'workflows'), 'yours'], ...(ws ? [[path.join(ws, '.comedy', 'workflows'), 'project']] : [])]) {
    let names = [];
    try { names = fs.readdirSync(dir).filter((f) => /\.m?js$/i.test(f)); } catch { continue; }
    for (const f of names) {
      const file = path.join(dir, f);
      let first = '';
      try { first = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.trim()) || ''; } catch { continue; }
      out.set(f.replace(/\.m?js$/i, ''), { name: f.replace(/\.m?js$/i, ''), description: /^\s*\/\//.test(first) ? first.replace(/^\s*\/\/\s*/, '').slice(0, 200) : '', file, scope });
    }
  }
  return [...out.values()];
}
