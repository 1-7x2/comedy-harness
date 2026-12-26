// Android starts no other programs: every one of them is "not there", which the server's code knows from PCs without it.
import { EventEmitter } from './events.js';
import { Readable, Writable } from './stream.js';
const missing = (cmd, what = 'spawn') => Object.assign(new Error(`${what} ${cmd} ENOENT`), { code: 'ENOENT', errno: -2, syscall: `${what} ${cmd}`, path: cmd, spawnargs: [] });
const none = () => { const r = new Readable(); r.quietly = true; r.push(null); return r; };
export function spawn(cmd) {
  const c = Object.assign(new EventEmitter(), { pid: undefined, exitCode: null, signalCode: null, killed: false, connected: false, stdin: new Writable({ write: (x, e, done) => done() }), stdout: none(), stderr: none(), kill: () => false, ref() {}, unref() {}, send: () => false, disconnect() {} }); c.stdio = [c.stdin, c.stdout, c.stderr];
  setTimeout(() => { if (c.listenerCount('error')) c.emit('error', missing(cmd)); c.exitCode = -2; c.emit('close', -2, null); }, 0); return c;
}
export function execFile(cmd, ...rest) { const done = rest.findLast((x) => typeof x === 'function'); const c = spawn(cmd); c.on('error', (e) => done?.(e, '', '')); return c; }
export const exec = (cmd, ...rest) => execFile(cmd, ...rest); export const fork = (f) => spawn(f);
execFile[Symbol.for('nodejs.util.promisify.custom')] = async (cmd) => { throw Object.assign(missing(cmd), { stdout: '', stderr: '' }); }; exec[Symbol.for('nodejs.util.promisify.custom')] = execFile[Symbol.for('nodejs.util.promisify.custom')];
export const spawnSync = (cmd) => ({ pid: 0, status: null, signal: null, error: missing(cmd, 'spawnSync'), stdout: '', stderr: '', output: ['', '', ''] });
export const execFileSync = (cmd) => { throw missing(cmd, 'spawnSync'); }; export const execSync = execFileSync;
export default { spawn, exec, execFile, fork, spawnSync, execFileSync, execSync };
