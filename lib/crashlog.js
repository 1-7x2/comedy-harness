// The crash log, the same on Windows, macOS and Linux: <data folder>/logs/crash.log. What stopped the desktop app, its window,
// the browser version, the terminal version, the setup or Comedy Agent: when, in which version, on which system and where in
// the code. The newest is last, only the last 512 KB are kept, anything that looks like a key is taken out, and nothing is
// sent anywhere. Settings → General → Show Crash Log opens its folder, and the support bundle has it inside.
// (Node's own report for a program without memory left is not used: it writes the whole environment into the file, keys too,
// even with process.report.excludeEnv set. Tried on 2026-12-25 with Node 26.13.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hideKeys } from './sanitize.js';

const KEYISH = /\b(sk-[A-Za-z0-9_-]{8,}|sk-ant-[\w-]{8,}|ghp_[A-Za-z0-9]{20,}|github_pat_[\w]{20,}|xox[abprs]-[\w-]{8,}|AIza[\w-]{20,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+|(?:api[_-]?key|token|secret|password|authorization)["'=:\s]+[^\s"',;]{6,})/gi;
export const redactKeys = (t) => hideKeys(t, '[removed]').replace(KEYISH, (m) => (/^(api|token|secret|password|authorization)/i.test(m) ? `${m.split(/["'=:\s]+/)[0]}=[removed]` : '[removed]'));

// One entry in <dir>/<file>, for every log of the app.
export function logLine(dir, file, text) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, file);
    fs.appendFileSync(f, `${new Date().toISOString()} ${redactKeys(text)}\n\n`);
    const st = fs.statSync(f);
    if (st.size > 1024 * 1024) { const b = fs.readFileSync(f); fs.writeFileSync(f, b.subarray(b.length - 512 * 1024)); }
  } catch { /* the log is a convenience */ }
}

let me = null; // { dir, part, version }: what this process is
// "desktop app 1.0.46, macOS 15.6 arm64, Electron 41.2.0". Without Electron a Mac only tells the number of its core.
function whoAmI() {
  const name = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[process.platform] || process.platform; const its = process.getSystemVersion?.();
  const system = its ? `${name} ${its}` : process.platform === 'darwin' ? `${name} (Darwin ${os.release()})` : `${name} ${os.release()}`;
  return `${me.part}${me.version ? ` ${me.version}` : ''}, ${system} ${process.arch}, ${process.versions.electron ? `Electron ${process.versions.electron}` : `Node ${process.versions.node}`}`;
}
// Writes down what stops this process from now on. The first part that says what it is counts: the desktop app and the terminal
// version both load server.js, which on its own is the browser version. Only watching: how Node and Electron handle an
// uncaught error stays as it is.
export function watchCrashes({ dir, part, version = '' }) {
  if (me) { me.version ||= version; return; }
  me = { dir, part, version };
  process.on('uncaughtExceptionMonitor', (e, origin) => noteCrash(origin, e));
}
// what: a word or two ('uncaughtException', 'its window'). why: the error, or what the system says. Returns the log's path.
export function noteCrash(what, why = '') {
  if (!me) return '';
  logLine(me.dir, 'crash.log', `${whoAmI()}\n${what}: ${why?.stack || why}`);
  return path.join(me.dir, 'crash.log');
}

// A crash inside Electron's own program code, or without memory left, is too hard for any of this. Two things tell of it later.
// First a mark, there while the desktop app runs: found at the next start, that run ended without closing. Returns what takes
// the mark away again.
export function markRunning() {
  if (!me) return () => {};
  const mark = path.join(me.dir, 'running');
  try { const since = fs.readFileSync(mark, 'utf8').trim(); noteCrash('it ended without closing', `the run since ${since}. A hard crash, or it was stopped from outside (Task Manager, an update), or the PC went off`); } catch { /* the last run closed */ }
  try { fs.mkdirSync(me.dir, { recursive: true }); fs.writeFileSync(mark, new Date().toISOString()); } catch { /* the log is a convenience */ }
  return () => fs.rmSync(mark, { force: true });
}
// Second a dump (electron/main.js switches that on). They lie one folder down: in reports on Windows, in new, pending and
// completed on macOS and Linux. The newest is last. (On Linux lib/nodump.c keeps the app's own memory, with your keys in it, out
// of dumps: there only its windows and helper processes leave one.)
export function crashDumps(dir) {
  const found = [];
  const look = (d, deeper) => {
    let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const file = path.join(d, e.name);
      if (e.isDirectory()) { if (deeper) look(file, false); } else if (e.name.endsWith('.dmp')) { try { found.push({ file, at: fs.statSync(file).mtime }); } catch { /* moved on meanwhile */ } }
    }
  };
  if (dir) look(dir, true);
  return found.sort((a, b) => a.at - b.at);
}
// So the next start names the new ones in the crash log. Older than two weeks: long named, in a part that may be cut off by now.
export function noteDumps(dir) {
  if (!me) return 0;
  let log = ''; try { log = fs.readFileSync(path.join(me.dir, 'crash.log'), 'utf8'); } catch { /* no crash so far */ }
  const fresh = crashDumps(dir).filter((d) => Date.now() - d.at < 14 * 86400000 && !log.includes(path.basename(d.file)));
  for (const d of fresh) noteCrash('crash dump', `${d.file} (${d.at.toISOString()})`);
  return fresh.length;
}
