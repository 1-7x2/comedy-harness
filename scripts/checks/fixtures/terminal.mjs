// A program in a real terminal, for checks: openTerminal(program, args, { cols, rows, env, cwd }) -> what stands on the screen, and keys to
// press. Windows: a pseudo console (terminal.cs). macOS and Linux: a pty, which Python 3 brings along. null where neither is there.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findCsc } from '../../../lib/csc.js';
import { VT, WIN, screen } from './screen.mjs';

const WINDOWS = process.platform === 'win32'; let built = null;
const PY = `import fcntl, os, pty, select, struct, sys, termios
cols, rows = int(sys.argv[1]), int(sys.argv[2])
pid, fd = pty.fork()
if pid == 0:
    os.execvp(sys.argv[3], sys.argv[3:])
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
while True:
    r, _, _ = select.select([fd, 0], [], [])
    if fd in r:
        try: d = os.read(fd, 65536)
        except OSError: d = b''
        if not d: break
        os.write(1, d)
    if 0 in r:
        d = os.read(0, 65536)
        if not d: break
        os.write(fd, d)
`;
function windowsTerminal() {
  if (built !== null) return built; const csc = findCsc(); if (!csc) return (built = ''); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-terminal-')); const exe = path.join(dir, 'terminal.exe');
  const r = spawnSync(csc, ['-nologo', `-out:${exe}`, path.join(import.meta.dirname, 'terminal.cs')], { encoding: 'utf8', windowsHide: true }); built = r.status === 0 ? exe : ''; process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* still open */ } }); return built;
}
const quote = (a) => (/[\s"]/.test(a) || !a ? `"${String(a).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"` : a);
export function openTerminal(program, args = [], { cols = 100, rows = 30, env = {}, cwd = process.cwd() } = {}) {
  const s = screen(cols, rows); const all = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', ...env }; delete all.NO_COLOR; delete all.CI; let p;
  if (WINDOWS) { const exe = windowsTerminal(); if (!exe) return null; p = spawn(exe, [String(cols), String(rows)], { cwd, windowsHide: true, env: { ...all, CONPTY_CMD: [program, ...args].map(quote).join(' ') } }); } else { if (spawnSync('python3', ['-c', 'import pty'], { encoding: 'utf8' }).status !== 0) return null; p = spawn('python3', ['-c', PY, String(cols), String(rows), program, ...args], { cwd, env: all }); }
  let over = false; let raw = ''; p.stdout.on('data', (d) => { raw += d; s.term.write(String(d)); }); p.stderr.on('data', (d) => { raw += d; }); p.on('exit', () => { over = true; }); p.stdin.on('error', () => {}); s.term.onInput = (d) => { p.stdin.write(d); }; const K = WINDOWS ? WIN : VT;
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  return {
    keys: K, get over() { return over; }, get raw() { return raw; }, lines: () => s.lines(), all: () => s.all(), text: () => s.text(), get cursor() { return s.cursor; },
    async type(text) { for (let i = 0; i < text.length; i += 20) { p.stdin.write(K.type(text.slice(i, i + 20))); await wait(15); } }, async press(...names) { for (const n of names) { p.stdin.write(K[n] ?? n); await wait(60); } },
    // Waits until the words are on the screen (or what the function finds is true).
    async until(what, ms = 30000) { const there = typeof what === 'function' ? what : () => (what instanceof RegExp ? what.test(s.text()) : s.text().includes(what)); for (const end = Date.now() + ms; Date.now() < end;) { if (there()) { await wait(60); return true; } if (over) break; await wait(40); } throw new Error(`waited too long for ${what}. On the screen:\n${s.text()}${over ? '\n(the program has ended)' : ''}`); },
    async close() { try { p.kill(); } catch { /* gone */ } for (let i = 0; i < 40 && !over; i++) await wait(50); },
  };
}
