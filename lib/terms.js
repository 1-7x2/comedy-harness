// Terminals for the Terms pane: a real shell through node-pty (ConPTY on Windows), or, until node-pty is installed,
// a plain shell on pipes (commands run, line by line, but full-screen programs do not). node-pty is an npm package
// with prebuilt binaries; it installs into DATA/pty when the user asks (a download).
// Only the user types into these terminals: no AI tool reaches them.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const PTY_VERSION = '1.1.0';
const KEEP = 256 * 1024; // what a terminal keeps of its output, to show it again when the pane opens

export function createTerms(dataDir) {
  const dir = path.join(dataDir, 'pty');
  let pty = null; let ptyError = '';
  const loadPty = () => {
    if (pty) return pty;
    if (!fs.existsSync(path.join(dir, 'node_modules', 'node-pty'))) return null;
    try { pty = createRequire(path.join(dir, 'package.json'))('node-pty'); ptyError = ''; } catch (e) { ptyError = e.message; pty = null; }
    return pty;
  };
  const terms = new Map(); // id -> { proc, kind, buf, listeners, cwd, shell, exited, code, title }
  let seq = 0;
  const shellFor = () => {
    if (process.platform === 'win32') {
      const pwsh = spawnSync('where', ['pwsh'], { encoding: 'utf8', windowsHide: true }).status === 0;
      return { file: pwsh ? 'pwsh.exe' : 'powershell.exe', args: ['-NoLogo'], name: pwsh ? 'PowerShell 7' : 'PowerShell' };
    }
    const sh = process.env.SHELL || '/bin/bash';
    return { file: sh, args: ['-l'], name: path.basename(sh) };
  };
  const emit = (t, msg) => { for (const fn of t.listeners) { try { fn(msg); } catch { /* a closed stream */ } } };
  const add = (t, data) => { t.buf = (t.buf + data).slice(-KEEP); emit(t, { type: 'data', data }); };
  return {
    status() { const p = loadPty(); return { pty: !!p, version: p ? PTY_VERSION : '', error: ptyError, installed: fs.existsSync(path.join(dir, 'node_modules', 'node-pty')) }; },
    list() { return [...terms.entries()].map(([id, t]) => ({ id, kind: t.kind, cwd: t.cwd, shell: t.shell, exited: t.exited, code: t.code })); },
    // run: { file, args, pipeArgs, name, env } another program instead of the shell (ssh into an SSH project).
    create({ cwd, cols = 100, rows = 30, run = null } = {}) {
      const where = cwd && fs.existsSync(cwd) ? cwd : os.homedir();
      const sh = run ? { file: run.file, args: run.args, name: run.name } : shellFor();
      const id = `term${++seq}`;
      const t = { kind: '', buf: '', listeners: new Set(), cwd: where, shell: sh.name, exited: false, code: null };
      const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', ...(run?.env || {}) };
      for (const k of ['COMEDY_EMBEDDED', 'ELECTRON_RUN_AS_NODE']) delete env[k];
      const p = loadPty();
      if (p) {
        t.kind = 'pty';
        t.proc = p.spawn(sh.file, sh.args, { name: 'xterm-256color', cols: Math.max(20, Math.min(400, cols)), rows: Math.max(5, Math.min(200, rows)), cwd: where, env, useConpty: true });
        t.proc.onData((d) => add(t, d));
        t.proc.onExit(({ exitCode }) => { t.exited = true; t.code = exitCode; emit(t, { type: 'exit', code: exitCode }); });
        t.write = (d) => t.proc.write(d);
        t.resize = (c, r) => { try { t.proc.resize(Math.max(20, Math.min(400, c)), Math.max(5, Math.min(200, r))); } catch { /* exited */ } };
        t.kill = () => { try { t.proc.kill(); } catch { /* gone */ } };
      } else {
        // No node-pty: PowerShell (or the shell) reading commands from a pipe. The page echoes what you type.
        t.kind = 'pipe';
        const args = run ? run.pipeArgs || run.args : process.platform === 'win32' ? ['-NoLogo', '-NoProfile', '-Command', '-'] : ['-s'];
        t.proc = spawn(sh.file, args, { cwd: where, env, windowsHide: true });
        t.proc.stdout.on('data', (d) => add(t, d.toString('utf8').replace(/\r?\n/g, '\r\n')));
        t.proc.stderr.on('data', (d) => add(t, `\x1b[31m${d.toString('utf8').replace(/\r?\n/g, '\r\n')}\x1b[0m`));
        t.proc.on('exit', (code) => { t.exited = true; t.code = code; emit(t, { type: 'exit', code }); });
        t.proc.stdin.on('error', () => {});
        let line = '';
        t.write = (d) => {
          for (const c of String(d)) {
            if (c === '\r') { add(t, '\r\n'); t.proc.stdin.write(`${line}\n`); line = ''; }
            else if (c === '\x7f' || c === '\b') { if (line) { line = line.slice(0, -1); add(t, '\b \b'); } }
            else if (c === '\x03') { add(t, '^C\r\n'); line = ''; }
            else if (c >= ' ') { line += c; add(t, c); }
          }
        };
        t.resize = () => {};
        t.kill = () => { try { t.proc.kill(); } catch { /* gone */ } };
        add(t, `\x1b[90m${sh.name} without a real terminal (install terminal support for full-screen programs and colors).\x1b[0m\r\n${where}> `);
      }
      terms.set(id, t);
      return { id, kind: t.kind, shell: t.shell, cwd: t.cwd };
    },
    write(id, data) { const t = terms.get(id); if (!t || t.exited) return false; t.write(String(data).slice(0, 64 * 1024)); return true; },
    resize(id, cols, rows) { const t = terms.get(id); if (!t) return false; t.resize(Number(cols) || 80, Number(rows) || 24); return true; },
    kill(id) { const t = terms.get(id); if (!t) return false; t.kill(); terms.delete(id); return true; },
    // fn(msg) for everything after what was kept (which comes first); returns the way to stop.
    subscribe(id, fn) { const t = terms.get(id); if (!t) return null; if (t.buf) fn({ type: 'data', data: t.buf }); if (t.exited) fn({ type: 'exit', code: t.code }); t.listeners.add(fn); return () => t.listeners.delete(fn); },
    // npm install node-pty into DATA/pty (a download: the caller asks first).
    install({ npm = process.platform === 'win32' ? 'npm.cmd' : 'npm' } = {}) {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'comedy-pty', private: true }, null, 2));
      return new Promise((resolve) => {
        // The prebuilt binaries come with the package (no build step, no compiler needed).
        const child = spawn(`${npm} install --no-audit --no-fund --ignore-scripts --loglevel error node-pty@${PTY_VERSION}`, { cwd: dir, windowsHide: true, shell: true });
        let out = '';
        child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
        child.on('error', (e) => resolve({ ok: false, output: e.message }));
        child.on('close', (code) => { pty = null; const ok = code === 0 && !!loadPty(); resolve({ ok, output: ok ? '' : (out || ptyError).slice(-3000) }); });
      });
    },
    stopAll() { for (const [id, t] of terms) { t.kill(); terms.delete(id); } },
  };
}
