// Runs one of Comedy Harness's own Node scripts (cli.js) as a separate process: automations, background agents and
// "agent" hooks. Under plain Node: node script.js. In the desktop app: Electron's utilityProcess, which runs scripts
// from inside app.asar without the RunAsNode fuse (it is turned off in the packaged app, so the app's exe can no
// longer be used as a plain Node by anyone else); its own exe as Node is the fallback when that is not available.
// Returns something shaped like a ChildProcess: stdout, stderr, pid, kill(), and 'close' (code) / 'error' events.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { asText } from './cmdoutput.js';

export async function spawnNodeScript(script, args = [], { cwd, env = process.env } = {}) {
  if (process.versions.electron && process.type === 'browser') {
    try {
      const { utilityProcess } = await import('electron');
      if (utilityProcess?.fork) {
        const up = utilityProcess.fork(script, args, { cwd, env, stdio: 'pipe', serviceName: 'Comedy Harness worker' });
        const ee = new EventEmitter();
        ee.stdout = up.stdout; ee.stderr = up.stderr; ee.pid = up.pid; ee.utility = true;
        up.on('spawn', () => { ee.pid = up.pid; });
        up.on('exit', (code) => ee.emit('close', code));
        ee.kill = () => { try { return up.kill(); } catch { return false; } };
        return ee;
      }
    } catch { /* fall back below */ }
    return spawn(process.execPath, [script, ...args], { cwd, env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  }
  return spawn(process.execPath, [script, ...args], { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
}

// Runs cli.js to the end and returns { code, out, err, result } (result: the last JSON line, from --output-format json).
export async function runCliScript(script, args, { cwd, env, timeout = 30 * 60 * 1000, onSpawn } = {}) {
  const child = await spawnNodeScript(script, args, { cwd, env });
  onSpawn?.(child);
  return new Promise((resolve) => {
    let out = ''; let err = ''; let done = false;
    const finish = (code) => {
      if (done) return; done = true; clearTimeout(timer);
      let result = null;
      try { result = JSON.parse(out.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop() || 'null'); } catch { /* no result line */ }
      resolve({ code, out, err, result });
    };
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish(-1); }, timeout);
    asText(child);
    child.stdout?.on('data', (d) => { out = (out + d).slice(-400000); });
    child.stderr?.on('data', (d) => { err = (err + d).slice(-8000); });
    child.on('error', (e) => { err += e.message; finish(-1); });
    child.on('close', (code) => finish(code));
  });
}
