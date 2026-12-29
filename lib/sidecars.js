// Managed Sidecars (Step 34): discovers `sidecar.json` manifests from ~/.comedy/sidecars and enabled plugins.
// Nothing starts unless the manifest (by exact file path + content hash) has been explicitly approved by the user.
// Features: start/stop/restart/status, crash restart with exponential backoff, and bounded ring-buffer logs.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn as nodeSpawn, execFileSync } from 'node:child_process';
import { hasEnded, asText } from './cmdoutput.js';

const NAME_RE = /^[a-zA-Z0-9_.:-]{1,64}$/;
const DEFAULT_MAX_LOGS = 500;
const MAX_LINE_LEN = 4000;

export const sidecarKeyOf = (file, raw) => `${path.resolve(file).toLowerCase()}#${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12)}`;

function expandVars(val, vars) {
  if (typeof val === 'string') {
    return val
      .replace(/\$\{(SIDECAR_DIR|__dirname)\}/g, () => vars.sidecarDir || '')
      .replace(/\$\{COMEDY_PLUGIN_ROOT\}/g, () => vars.pluginRoot || vars.sidecarDir || '');
  }
  if (Array.isArray(val)) return val.map((x) => expandVars(x, vars));
  if (val && typeof val === 'object') return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, expandVars(v, vars)]));
  return val;
}

export function parseSidecarManifest(file, raw, { source = 'user', plugin = '', pluginRoot = '' } = {}) {
  const abs = path.resolve(file);
  const sidecarDir = path.dirname(abs);
  let j;
  try { j = JSON.parse(String(raw || '').replace(/^\uFEFF/, '')); } catch (e) {
    return { valid: false, error: `Invalid JSON: ${e.message}`, file: abs, source, plugin, key: sidecarKeyOf(abs, raw) };
  }
  if (!j || typeof j !== 'object') {
    return { valid: false, error: 'The manifest isn’t a JSON object.', file: abs, source, plugin, key: sidecarKeyOf(abs, raw) };
  }
  const vars = { sidecarDir, pluginRoot: pluginRoot || sidecarDir };
  const baseName = String(j.name || path.basename(sidecarDir)).trim();
  const fullName = plugin && !baseName.startsWith(`${plugin}:`) ? `${plugin}:${baseName}` : baseName;
  if (!NAME_RE.test(fullName)) {
    return { valid: false, error: `A sidecar can’t be called “${fullName}” (letters, digits and _ . : - are fine).`, file: abs, source, plugin, key: sidecarKeyOf(abs, raw) };
  }
  const command = String(expandVars(j.command || '', vars)).trim();
  if (!command) {
    return { valid: false, error: 'The manifest has no “command”.', name: fullName, file: abs, source, plugin, key: sidecarKeyOf(abs, raw) };
  }
  const args = Array.isArray(j.args) ? expandVars(j.args.map(String), vars) : [];
  const rawCwd = j.cwd ? String(expandVars(j.cwd, vars)).trim() : '';
  const cwd = rawCwd ? path.resolve(sidecarDir, rawCwd) : sidecarDir;
  const env = j.env && typeof j.env === 'object'
    ? Object.fromEntries(Object.entries(j.env).filter(([k]) => typeof k === 'string' && k).map(([k, v]) => [k, String(expandVars(v ?? '', vars))]))
    : {};
  const rCfg = j.restart && typeof j.restart === 'object' ? j.restart : {};
  const restart = {
    enabled: rCfg.enabled !== false && j.restart !== false,
    maxRestarts: Math.min(Math.max(Number(rCfg.maxRestarts ?? 10), 0), 100),
    baseDelayMs: Math.min(Math.max(Number(rCfg.baseDelayMs ?? 1000), 10), 60_000),
    maxDelayMs: Math.min(Math.max(Number(rCfg.maxDelayMs ?? 60_000), 50), 600_000),
    resetAfterMs: Math.min(Math.max(Number(rCfg.resetAfterMs ?? 30_000), 100), 600_000),
  };
  return {
    valid: true,
    name: fullName,
    description: String(j.description || '').slice(0, 300),
    command,
    args,
    cwd,
    env,
    autoStart: !!j.autoStart,
    restart,
    source,
    plugin,
    file: abs,
    dir: sidecarDir,
    key: sidecarKeyOf(abs, raw),
  };
}

export function discoverSidecars({
  home = os.homedir(),
  plugins = [],
  trusted = [],
  disabled = [],
} = {}) {
  const candidates = [];
  const userRoot = path.join(home, '.comedy', 'sidecars');
  if (fs.existsSync(userRoot)) {
    try {
      for (const e of fs.readdirSync(userRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (e.name.startsWith('.') || e.name.startsWith('_')) continue;
        const full = path.join(userRoot, e.name);
        if (e.isDirectory()) {
          const sf = path.join(full, 'sidecar.json');
          if (fs.existsSync(sf) && fs.statSync(sf).isFile()) candidates.push({ file: sf, source: 'user', plugin: '', pluginRoot: '' });
        } else if (e.isFile() && /\.sidecar\.json$/i.test(e.name)) {
          candidates.push({ file: full, source: 'user', plugin: '', pluginRoot: '' });
        }
      }
    } catch { /* unreadable dir */ }
  }
  for (const p of Array.isArray(plugins) ? plugins : []) {
    for (const sc of p?.parts?.sidecars || []) {
      if (sc?.file && fs.existsSync(sc.file)) {
        candidates.push({ file: sc.file, source: 'plugin', plugin: p.name || sc.plugin || '', pluginRoot: p.dir || sc.root || '' });
      }
    }
  }
  const trustedSet = new Set(Array.isArray(trusted) ? trusted : []);
  const disabledSet = new Set(Array.isArray(disabled) ? disabled : []);
  const seenFiles = new Set();
  const seenNames = new Set();
  const out = [];
  for (const c of candidates) {
    const abs = path.resolve(c.file);
    const fkey = abs.toLowerCase();
    if (seenFiles.has(fkey)) continue;
    seenFiles.add(fkey);
    let raw = '';
    try { raw = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    const parsed = parseSidecarManifest(abs, raw, c);
    if (!parsed.valid) {
      out.push({ ...parsed, approved: false, enabled: false });
      continue;
    }
    if (seenNames.has(parsed.name)) continue;
    seenNames.add(parsed.name);
    out.push({
      ...parsed,
      approved: trustedSet.has(parsed.key),
      enabled: !disabledSet.has(parsed.name),
    });
  }
  return out;
}

function killChild(child, { wait = false } = {}) {
  if (!child || !child.pid || hasEnded(child)) return; // (one that has ended: its number may be somebody else's by now)
  try {
    if (process.platform === 'win32') {
      if (wait) execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
      else nodeSpawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    try { child.kill(); } catch { /* gone */ }
  }
}

export function createSidecarManager({
  home = () => os.homedir(),
  getSettings = () => ({}),
  getPlugins = () => [],
  maxLogLines = DEFAULT_MAX_LOGS,
  spawnImpl = nodeSpawn,
  onStatus = null,
  log = (msg) => console.error(`[sidecars] ${msg}`),
} = {}) {
  const homeDir = () => (typeof home === 'function' ? home() : String(home || os.homedir()));
  const runtime = new Map(); // name -> { child, status, pid, startedAt, stoppedAt, restarts, backoffAttempt, nextRestartAt, lastExitCode, lastSignal, lastError, stopping, restartTimer, stableTimer, key, logSeq, logs, stdoutBuf, stderrBuf }

  function discover() {
    const settings = getSettings() || {};
    const cust = settings.customizations || {};
    return discoverSidecars({
      home: homeDir(),
      plugins: getPlugins() || [],
      trusted: cust.sidecarsTrusted || [],
      disabled: cust.disabledSidecars || [],
    });
  }

  function ensureRt(name) {
    let rt = runtime.get(name);
    if (!rt) {
      rt = {
        child: null,
        status: 'stopped', // 'stopped' | 'running' | 'backoff' | 'crashed'
        pid: null,
        startedAt: null,
        stoppedAt: null,
        restarts: 0,
        backoffAttempt: 0,
        nextRestartAt: null,
        lastExitCode: null,
        lastSignal: null,
        lastError: '',
        stopping: false,
        restartTimer: null,
        stableTimer: null,
        key: '',
        logSeq: 0,
        logs: [],
        stdoutBuf: '',
        stderrBuf: '',
      };
      runtime.set(name, rt);
    }
    return rt;
  }

  function pushLog(rt, stream, text) {
    const line = String(text ?? '').slice(0, MAX_LINE_LEN);
    rt.logs.push({ seq: ++rt.logSeq, ts: Date.now(), stream, text: line });
    if (rt.logs.length > maxLogLines) rt.logs.splice(0, rt.logs.length - maxLogLines);
  }

  function appendStream(rt, stream, chunk) {
    const key = stream === 'stderr' ? 'stderrBuf' : 'stdoutBuf';
    rt[key] += String(chunk || '');
    const parts = rt[key].split(/\r?\n/);
    rt[key] = parts.pop() || '';
    for (const line of parts) pushLog(rt, stream, line);
    if (rt[key].length > MAX_LINE_LEN) {
      pushLog(rt, stream, rt[key]);
      rt[key] = '';
    }
  }

  function flushStreams(rt) {
    if (rt.stdoutBuf) { pushLog(rt, 'stdout', rt.stdoutBuf); rt.stdoutBuf = ''; }
    if (rt.stderrBuf) { pushLog(rt, 'stderr', rt.stderrBuf); rt.stderrBuf = ''; }
  }

  function clearTimers(rt) {
    if (rt.restartTimer) { clearTimeout(rt.restartTimer); rt.restartTimer = null; }
    if (rt.stableTimer) { clearTimeout(rt.stableTimer); rt.stableTimer = null; }
    rt.nextRestartAt = null;
  }

  function viewOf(desc) {
    const rt = desc.name ? runtime.get(desc.name) : null;
    return {
      name: desc.name || path.basename(desc.file || ''),
      valid: desc.valid !== false,
      error: desc.error || '',
      description: desc.description || '',
      command: desc.command || '',
      args: desc.args || [],
      cwd: desc.cwd || '',
      envKeys: Object.keys(desc.env || {}),
      autoStart: !!desc.autoStart,
      restart: desc.restart || null,
      source: desc.source,
      plugin: desc.plugin || '',
      file: desc.file,
      key: desc.key,
      approved: !!desc.approved,
      enabled: desc.enabled !== false,
      status: rt?.status || 'stopped',
      pid: rt?.pid || null,
      startedAt: rt?.startedAt || null,
      stoppedAt: rt?.stoppedAt || null,
      restarts: rt?.restarts || 0,
      backoffAttempt: rt?.backoffAttempt || 0,
      nextRestartAt: rt?.nextRestartAt || null,
      lastExitCode: rt?.lastExitCode ?? null,
      lastSignal: rt?.lastSignal ?? null,
      lastError: rt?.lastError || '',
      logCount: rt?.logs?.length || 0,
    };
  }

  function spawnOne(desc, rt) {
    clearTimers(rt);
    rt.stopping = false;
    rt.lastError = '';
    rt.key = desc.key;

    let child;
    try {
      child = spawnImpl(desc.command, desc.args, {
        cwd: fs.existsSync(desc.cwd) ? desc.cwd : os.tmpdir(),
        env: { ...process.env, ...desc.env, COMEDY_SIDECAR: desc.name },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      rt.status = 'crashed';
      rt.lastError = e.message;
      pushLog(rt, 'system', `Failed to start: ${e.message}`);
      onStatus?.(desc.name, viewOf(desc));
      throw e;
    }

    rt.child = child;
    rt.pid = child.pid || null;
    rt.status = 'running';
    rt.startedAt = Date.now();
    pushLog(rt, 'system', `Started ${desc.command} ${desc.args.join(' ')} (pid ${child.pid ?? '?'})`.trim());
    onStatus?.(desc.name, viewOf(desc));

    rt.stableTimer = setTimeout(() => {
      if (rt.child === child && rt.status === 'running') rt.backoffAttempt = 0;
    }, desc.restart.resetAfterMs);
    rt.stableTimer.unref?.();

    asText(child);
    child.stdout?.on('data', (d) => appendStream(rt, 'stdout', d));
    child.stderr?.on('data', (d) => appendStream(rt, 'stderr', d));

    let handledExit = false;
    const handleStop = (code, sig, errMsg = '') => {
      if (handledExit) return;
      handledExit = true;
      // Ignore delayed exit/error from a child that stop() or restart() already replaced.
      if (rt.child !== child) {
        if (rt.stopping && !rt.child) {
          flushStreams(rt);
          pushLog(rt, 'system', `Stopped (code=${code ?? 'null'}${sig ? `, signal=${sig}` : ''}).`);
          onStatus?.(desc.name, viewOf(desc));
        }
        return;
      }
      if (rt.stableTimer) { clearTimeout(rt.stableTimer); rt.stableTimer = null; }
      flushStreams(rt);
      rt.child = null;
      rt.pid = null;
      rt.stoppedAt = Date.now();
      rt.lastExitCode = code;
      rt.lastSignal = sig || null;
      if (errMsg) rt.lastError = errMsg;

      if (rt.stopping) {
        rt.status = 'stopped';
        pushLog(rt, 'system', `Stopped (code=${code ?? 'null'}${sig ? `, signal=${sig}` : ''}).`);
        onStatus?.(desc.name, viewOf(desc));
        return;
      }

      pushLog(rt, 'system', `Exited unexpectedly (code=${code ?? 'null'}${sig ? `, signal=${sig}` : ''}${errMsg ? `, error=${errMsg}` : ''}).`);
      const latest = discover().find((d) => d.name === desc.name);
      if (!latest || !latest.valid || !latest.approved || !latest.enabled) {
        rt.status = 'stopped';
        pushLog(rt, 'system', 'Restart cancelled: sidecar is no longer approved or enabled.');
        onStatus?.(desc.name, viewOf(desc));
        return;
      }
      if (latest.restart.enabled && rt.restarts < latest.restart.maxRestarts) {
        const delay = Math.min(latest.restart.maxDelayMs, Math.round(latest.restart.baseDelayMs * (2 ** rt.backoffAttempt)));
        rt.backoffAttempt++;
        rt.restarts++;
        rt.status = 'backoff';
        rt.nextRestartAt = Date.now() + delay;
        pushLog(rt, 'system', `Restarting in ${delay}ms (attempt ${rt.restarts}/${latest.restart.maxRestarts}).`);
        onStatus?.(desc.name, viewOf(latest));
        rt.restartTimer = setTimeout(() => {
          rt.restartTimer = null;
          rt.nextRestartAt = null;
          if (rt.stopping) return;
          const fresh = discover().find((d) => d.name === desc.name);
          if (!fresh || !fresh.valid || !fresh.approved || !fresh.enabled) {
            rt.status = 'stopped';
            onStatus?.(desc.name, viewOf(latest));
            return;
          }
          try { spawnOne(fresh, rt); } catch (e) { log(`restart of "${desc.name}" failed: ${e.message}`); }
        }, delay);
        rt.restartTimer.unref?.();
      } else {
        rt.status = 'crashed';
        pushLog(rt, 'system', `Crash restart limit reached (${rt.restarts}/${latest.restart.maxRestarts}).`);
        onStatus?.(desc.name, viewOf(latest));
      }
    };

    child.on('error', (e) => handleStop(-1, null, e.message));
    child.on('exit', (code, sig) => handleStop(code, sig));
  }

  return {
    list() {
      return discover().map(viewOf);
    },
    status(name) {
      if (!name) return this.list();
      const d = discover().find((x) => x.name === name);
      return d ? viewOf(d) : null;
    },
    start(name) {
      const desc = discover().find((x) => x.name === String(name || ''));
      if (!desc) throw new Error(`There is no sidecar “${name}”.`);
      if (!desc.valid) throw new Error(`The manifest of the sidecar “${name}” has a mistake: ${desc.error}`);
      if (!desc.approved) {
        const err = new Error(`The sidecar “${name}” isn’t approved yet. Approve it first.`);
        err.code = 'SIDECAR_NOT_APPROVED';
        throw err;
      }
      if (!desc.enabled) throw new Error(`The sidecar “${name}” is turned off.`);
      const rt = ensureRt(desc.name);
      if (rt.child && rt.status === 'running') return viewOf(desc);
      rt.restarts = 0;
      rt.backoffAttempt = 0;
      spawnOne(desc, rt);
      return viewOf(desc);
    },
    stop(name, { wait = false } = {}) {
      const rt = runtime.get(String(name || ''));
      if (!rt) return { name: String(name || ''), status: 'stopped', stopped: false };
      rt.stopping = true;
      clearTimers(rt);
      const ch = rt.child;
      if (ch) {
        rt.child = null;
        rt.pid = null;
        killChild(ch, { wait });
      }
      rt.status = 'stopped';
      rt.stoppedAt = Date.now();
      const d = discover().find((x) => x.name === name);
      return d ? viewOf(d) : { name: String(name || ''), status: 'stopped', stopped: true };
    },
    restart(name) {
      this.stop(name);
      return this.start(name);
    },
    logs(name, { limit = 200, since = 0 } = {}) {
      const rt = runtime.get(String(name || ''));
      if (!rt) return [];
      const filtered = since ? rt.logs.filter((l) => l.seq > since) : rt.logs;
      return filtered.slice(-Math.min(Math.max(Number(limit) || 200, 1), maxLogLines));
    },
    startApprovedAutoStart() {
      const started = [];
      for (const d of discover()) {
        if (d.valid && d.approved && d.enabled && d.autoStart) {
          try { started.push(this.start(d.name)); } catch (e) { log(`autoStart "${d.name}" failed: ${e.message}`); }
        }
      }
      return started;
    },
    stopUnapproved() {
      const approvedNames = new Set(discover().filter((d) => d.valid && d.approved && d.enabled).map((d) => `${d.name}|${d.key}`));
      for (const [name, rt] of runtime.entries()) {
        if ((rt.status === 'running' || rt.status === 'backoff') && !approvedNames.has(`${name}|${rt.key}`)) {
          this.stop(name);
        }
      }
    },
    stopAll({ wait = false } = {}) {
      for (const name of [...runtime.keys()]) this.stop(name, { wait });
    },
  };
}
