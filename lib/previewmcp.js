// Dev-server preview manager for Comedy Harness.
// Loads `.comedy/launch.json`, auto-detects project
// dev servers from package.json / static HTML / Python / Go / Rust, manages server lifecycles with
// ring-buffered logs, port readiness checks, and responsive viewport presets.
import fs from 'node:fs';
import { hasEnded } from './cmdoutput.js';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { spawnPlan } from './mcp.js';

export const VIEWPORT_PRESETS = {
  mobile: { width: 375, height: 812, label: 'Mobile' },
  tablet: { width: 768, height: 1024, label: 'Tablet' },
  desktop: { width: 1280, height: 800, label: 'Desktop' },
};

const MAX_LOG_LINES = 800;

export function launchConfigPaths(ws) {
  if (!ws) return [];
  return [
    path.join(ws, '.comedy', 'launch.json'),
  ];
}

export function loadLaunchConfig(ws, { workspaceTrusted = true } = {}) {
  if (!ws || !fs.existsSync(ws)) return { file: null, configurations: [] };
  if (!workspaceTrusted) return { file: null, configurations: [], blocked: 'untrusted' };
  for (const file of launchConfigPaths(ws)) {
    if (!fs.existsSync(file)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      const configs = Array.isArray(parsed?.configurations) ? parsed.configurations : [];
      return {
        file,
        version: parsed.version || '0.0.1',
        autoVerify: parsed.autoVerify !== false,
        configurations: configs.filter((c) => c && typeof c === 'object' && c.name).map((c) => ({
          name: String(c.name),
          runtimeExecutable: String(c.runtimeExecutable || ''),
          runtimeArgs: Array.isArray(c.runtimeArgs) ? c.runtimeArgs.map(String) : [],
          port: Number(c.port) || 0,
          autoPort: !!c.autoPort,
          cwd: c.cwd ? String(c.cwd) : '',
          env: c.env && typeof c.env === 'object' ? c.env : {},
          url: c.url ? String(c.url) : '',
        })),
      };
    } catch { /* try next */ }
  }
  return { file: null, configurations: [] };
}

export async function saveLaunchConfig(ws, configurations = []) {
  if (!ws || !fs.existsSync(ws)) throw new Error('Workspace folder does not exist.');
  const file = path.join(ws, '.comedy', 'launch.json');
  // One that can't be read stays as it is: the servers in it aren't in the new list.
  if (fs.existsSync(file)) { try { JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`${file} can't be read (${e.message}), so nothing was saved. Correct it first.`); } }
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const payload = { version: '0.0.1', configurations };
  await fsp.writeFile(file, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return { file, configurations };
}

// Inspect a project folder and suggest ready-to-run dev server launch configurations.
export function detectLaunchConfigs(ws) {
  if (!ws || !fs.existsSync(ws)) return [];
  const out = [];
  const pkgFile = path.join(ws, 'package.json');
  if (fs.existsSync(pkgFile)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8').replace(/^\uFEFF/, ''));
      const scripts = pkg.scripts || {};
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      const guessPort = (name, cmd) => {
        const pm = /(?:--port|-p|PORT=)\s*(\d{2,5})/i.exec(cmd || '');
        if (pm) return Number(pm[1]);
        if (/vite/i.test(cmd) || deps.vite) return name === 'preview' ? 4173 : 5173;
        if (/next/i.test(cmd) || deps.next) return 3000;
        if (/astro/i.test(cmd) || deps.astro) return 4321;
        if (/nuxt/i.test(cmd) || deps.nuxt) return 3000;
        if (/comedy/i.test(pkg.name || '')) return 7777;
        return 3000;
      };
      for (const scriptName of ['dev', 'start', 'serve', 'preview']) {
        if (typeof scripts[scriptName] !== 'string') continue;
        const cmd = scripts[scriptName];
        if (/^electron\b/i.test(cmd.trim())) continue;
        out.push({
          name: `${pkg.name || path.basename(ws)} (${scriptName})`,
          runtimeExecutable: npmBin,
          runtimeArgs: ['run', scriptName],
          port: guessPort(scriptName, cmd),
          autoPort: false,
          detected: true,
        });
      }
    } catch { /* ignore invalid package.json */ }
  }
  if (!out.length && (fs.existsSync(path.join(ws, 'index.html')) || fs.existsSync(path.join(ws, 'public', 'index.html')))) {
    const dir = fs.existsSync(path.join(ws, 'index.html')) ? '.' : 'public';
    out.push({
      name: 'Static site',
      runtimeExecutable: process.versions.electron ? 'node' : process.execPath, // (the desktop app's own exe is no Node: scripts/fuses.mjs)
      runtimeArgs: ['-e', `const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve(${JSON.stringify(dir)});const m={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};http.createServer((q,s)=>{let u=decodeURIComponent((q.url||'/').split('?')[0]);if(u==='/')u='/index.html';const f=path.join(root,u);if(!f.startsWith(root)||!fs.existsSync(f)){s.writeHead(404);return s.end('Not Found');}s.writeHead(200,{'content-type':m[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s);}).listen(Number(process.env.PORT||8080),'127.0.0.1',()=>console.log('Listening on http://127.0.0.1:'+(process.env.PORT||8080)));`],
      port: 8080,
      autoPort: true,
      detected: true,
    });
  }
  return out;
}

// "localhost" is ::1 for many dev servers (Vite with a new Node.js), so both are asked.
const portOpen = async (port, host = '') => (host ? answers(port, host) : (await Promise.all(['127.0.0.1', '::1'].map((h) => answers(port, h)))).some(Boolean));
function answers(port, host) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host });
    const done = (ok) => { try { sock.destroy(); } catch { /* ignore */ } resolve(ok); };
    sock.setTimeout(600);
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
    sock.once('timeout', () => done(false));
  });
}

function findFreePort(start = 3100) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(start + Math.floor(Math.random() * 500)));
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

// nodeBin: the Node.js of this PC, for the desktop app.
export function createPreviewManager({ isWorkspaceTrusted = () => true, nodeBin = () => 'node' } = {}) {
  const servers = new Map(); // serverId -> state

  function summaryOf(s) {
    return {
      serverId: s.id,
      chatId: s.chatId,
      name: s.name,
      workspace: s.workspace,
      cwd: s.cwd,
      port: s.port,
      url: s.url,
      status: s.status, // 'starting' | 'running' | 'exited' | 'error'
      exitCode: s.exitCode,
      startedAt: s.startedAt,
      pid: s.child?.pid || null,
      logCount: s.logs.length,
      errorCount: s.logs.filter((l) => l.level === 'error').length,
    };
  }

  function pushLog(s, stream, text) {
    const clean = String(text || '').replace(/\r/g, '');
    for (const line of clean.split('\n')) {
      if (!line) continue;
      const isErr = stream === 'stderr' || /\b(error|exception|failed|eaddrinuse|syntaxerror|typeerror|referenceerror)\b/i.test(line);
      s.logs.push({ ts: Date.now(), stream, level: isErr ? 'error' : 'info', text: line.slice(0, 2000) });
      if (s.logs.length > MAX_LOG_LINES) s.logs.shift();
      // Detect announced local URL from stdout/stderr
      const um = /(https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(\d{2,5})(?:\/[^\s"'<>]*)?)/i.exec(line);
      if (um && (!s.detectedUrl || s.autoPort)) {
        s.detectedUrl = um[1];
        s.port = Number(um[2]) || s.port;
        s.url = um[1];
      }
    }
  }

  async function start({ workspace, chatId = '', name = '', config = null, envVars = {}, timeoutMs = 25000 }) {
    if (!workspace || !fs.existsSync(workspace)) throw new Error('The dev server needs a working folder on this PC.');
    // Reuse already-running server with the same name & workspace
    for (const s of servers.values()) {
      if (s.status === 'running' && s.workspace === workspace && (!name || s.name.toLowerCase() === name.toLowerCase())) {
        return { reused: true, server: summaryOf(s) };
      }
    }

    const wsTrusted = !!isWorkspaceTrusted(workspace);
    if (!wsTrusted && !config) {
      throw new Error('Not trusted yet: trust this folder first, because its .comedy/launch.json says which program to start.');
    }
    const loaded = loadLaunchConfig(workspace, { workspaceTrusted: wsTrusted });
    const detected = loaded.configurations.length ? [] : detectLaunchConfigs(workspace);
    const all = [...loaded.configurations, ...detected];
    const picked = config || (name ? all.find((c) => c.name.toLowerCase() === name.toLowerCase()) : all[0]);
    if (!picked) {
      throw new Error(
        name && all.length
          ? `This folder has no dev server “${name}”. It has: ${all.map((c) => c.name).join(', ')}.`
          : 'No dev server found in this folder. One can be added in .comedy/launch.json.',
      );
    }
    if (!picked.runtimeExecutable) throw new Error(`The dev server “${picked.name}” has no program to start (runtimeExecutable in .comedy/launch.json).`);

    let port = Number(picked.port) || 0; let taken = 0; // taken: another program answers on that port already
    if (picked.autoPort || !port) {
      port = await findFreePort(port || 3100);
    } else if (await portOpen(port)) {
      taken = port;
      // Check if another managed server holds this port
      const holder = [...servers.values()].find((s) => s.status === 'running' && s.port === port);
      if (holder) throw new Error(`Port ${port} is already used by the dev server “${holder.name}” (${holder.id}). Stop that one first.`);
    }

    const cwd = picked.cwd ? path.resolve(workspace, picked.cwd) : workspace;
    const id = `srv-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const env = { ...process.env, ...envVars, ...(picked.env || {}), PORT: String(port) };
    const args = (picked.runtimeArgs || []).map((a) => String(a).replace(/\$\{port\}/gi, String(port)));

    const program = process.versions.electron && /^node(?:\.exe)?$/i.test(picked.runtimeExecutable) ? nodeBin() : picked.runtimeExecutable;
    if (!program) throw new Error('This dev server needs Node.js on this PC (nodejs.org).');
    // "npm" in .comedy/launch.json is npm.cmd on Windows, which only cmd.exe starts. Off Windows the server leads its own
    // group, so that stopping it stops what npm started, too.
    const plan = spawnPlan(/[\\/]/.test(program) && !path.isAbsolute(program) ? path.resolve(cwd, program) : program, args, env);
    const child = spawn(plan.file, plan.args, { cwd, env, windowsHide: true, detached: process.platform !== 'win32', ...plan.opts });

    const state = {
      id, chatId: String(chatId || ''), name: picked.name, workspace, cwd, port, autoPort: !!picked.autoPort,
      url: picked.url || `http://127.0.0.1:${port}`, detectedUrl: '', status: 'starting', exitCode: null,
      startedAt: Date.now(), child, logs: [],
    };
    servers.set(id, state);

    child.stdout?.on('data', (d) => pushLog(state, 'stdout', d.toString('utf8')));
    child.stderr?.on('data', (d) => pushLog(state, 'stderr', d.toString('utf8')));
    child.on('error', (e) => {
      pushLog(state, 'stderr', `Failed to start: ${e.message}`);
      state.status = 'error';
    });
    child.on('close', (code) => {
      state.exitCode = code;
      if (state.status !== 'error') state.status = 'exited';
    });

    // Wait up to timeoutMs for port to open or URL to appear or process to exit early
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (state.status === 'exited' || state.status === 'error') break;
      if (state.port && state.port !== taken && await portOpen(state.port)) {
        state.status = 'running';
        break;
      }
      if (state.detectedUrl) {
        const u = new URL(state.detectedUrl);
        if (Number(u.port) !== taken && await portOpen(Number(u.port) || state.port, u.hostname === 'localhost' ? '' : u.hostname.replace(/^\[|\]$/g, ''))) {
          state.status = 'running';
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    if (state.status === 'starting') state.status = 'running'; // process alive even if non-TCP port
    if (state.status === 'running' && !picked.url && !state.detectedUrl && !(await answers(state.port, '127.0.0.1')) && await answers(state.port, '::1')) state.url = `http://localhost:${state.port}`;
    return { reused: false, server: summaryOf(state) };
  }

  function stop(serverId) {
    const s = servers.get(serverId);
    if (!s) return { ok: false, error: `The dev server “${serverId}” isn’t running.` };
    try {
      if (s.child && s.status !== 'exited') {
        if (process.platform === 'win32' && hasEnded(s.child)) { /* its number may be somebody else's by now */ }
        else if (process.platform === 'win32' && s.child.pid) {
          try { execFileSync('taskkill', ['/PID', String(s.child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 }); } catch { try { s.child.kill(); } catch { /* gone */ } }
        } else {
          try { process.kill(-s.child.pid, 'SIGTERM'); } catch { s.child.kill('SIGTERM'); }
        }
      }
    } catch { /* ignore */ }
    s.status = 'exited';
    servers.delete(serverId);
    return { ok: true, serverId };
  }

  function list(workspace = '') {
    const running = [...servers.values()].map(summaryOf);
    const wsTrusted = workspace ? !!isWorkspaceTrusted(workspace) : true;
    const loaded = workspace ? loadLaunchConfig(workspace, { workspaceTrusted: wsTrusted }) : { file: null, configurations: [] };
    const detected = workspace && wsTrusted && !loaded.configurations.length ? detectLaunchConfigs(workspace) : [];
    return {
      servers: running,
      launchFile: loaded.file,
      configurations: loaded.configurations,
      detected,
      ...(workspace && !wsTrusted ? { workspaceTrusted: false } : {}),
    };
  }

  function getLogs(serverId, { level = 'all', search = '', lines = 150 } = {}) {
    const s = servers.get(serverId);
    if (!s) throw new Error(`Dev server “${serverId}” not found. It may have been stopped.`);
    let list = s.logs;
    if (level === 'error') list = list.filter((l) => l.level === 'error');
    if (search) {
      const q = String(search).toLowerCase();
      list = list.filter((l) => l.text.toLowerCase().includes(q));
    }
    const max = Math.min(Math.max(Number(lines) || 150, 1), MAX_LOG_LINES);
    return {
      serverId,
      status: s.status,
      url: s.url,
      lines: list.slice(-max),
    };
  }

  function stopChat(chatId) {
    for (const s of [...servers.values()]) {
      if (s.chatId && s.chatId === String(chatId)) stop(s.id);
    }
  }

  function stopAll() {
    for (const id of [...servers.keys()]) stop(id);
  }

  return { start, stop, list, getLogs, stopChat, stopAll };
}
