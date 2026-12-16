// Opening apps by name on a Mac and on Linux (Windows: lib/apps.js, which also picks the app a name means).
//   macOS  the .app folders the Dock and Launchpad know, opened with the system's own `open`: an app that is already open
//          comes to the front, like a click on it.
//   Linux  the app menu's entries (.desktop files), started as the menu would. Most apps that are already open show their
//          window then; Linux has no way to ask for that which works on every desktop, so the answer says so.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';

// What people call apps → their names there.
export const ALIASES = {
  darwin: { vscode: 'visual studio code', 'vs code': 'visual studio code', code: 'visual studio code', chrome: 'google chrome', edge: 'microsoft edge', brave: 'brave browser', explorer: 'finder', 'file explorer': 'finder', files: 'finder', 'file manager': 'finder',
    cmd: 'terminal', 'command prompt': 'terminal', 'command line': 'terminal', calc: 'calculator', notepad: 'textedit', 'text editor': 'textedit', settings: 'system settings', 'system preferences': 'system settings', 'task manager': 'activity monitor',
    store: 'app store', word: 'microsoft word', excel: 'microsoft excel', powerpoint: 'microsoft powerpoint', 'snipping tool': 'screenshot' },
  linux: { vscode: 'visual studio code', 'vs code': 'visual studio code', chrome: 'google chrome', edge: 'microsoft edge', explorer: 'files', 'file explorer': 'files', 'file manager': 'files', cmd: 'terminal', 'command prompt': 'terminal', 'command line': 'terminal',
    calc: 'calculator', notepad: 'text editor', 'system settings': 'settings', 'control panel': 'settings', 'task manager': 'system monitor', store: 'software', 'snipping tool': 'screenshot' },
};
const real = (f) => { try { return fs.readdirSync(f, { withFileTypes: true }); } catch { return []; } };

// Every app in the folders apps are installed in, two levels deep (/Applications/Utilities/Terminal.app).
export function macApps({ home = os.homedir(), roots = ['/Applications', '/System/Applications', '/System/Library/CoreServices', path.join(home, 'Applications')] } = {}) {
  const out = new Map();
  const look = (dir, deep) => { for (const e of real(dir)) { const full = path.join(dir, e.name); if (/\.app$/i.test(e.name)) { const Name = e.name.replace(/\.app$/i, ''); if (!out.has(Name)) out.set(Name, { Name, AppID: full }); } else if (deep && e.isDirectory() && !e.name.startsWith('.')) look(full, false); } };
  for (const r of roots) look(r, !/CoreServices$/.test(r));
  return [...out.values()];
}

// A .desktop file's own part: { Name, names (other languages), exec: [words], hidden, terminal }
export function readDesktop(text) {
  const body = /^\[Desktop Entry\][^\n]*\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(String(text).replace(/\r\n/g, '\n'))?.[1] || ''; const v = {}; const names = [];
  for (const line of body.split('\n')) { const m = /^([A-Za-z-]+)(\[[^\]]+\])?\s*=\s*(.*)$/.exec(line); if (!m) continue; if (m[2]) { if (m[1] === 'Name') names.push(m[3]); } else v[m[1]] ??= m[3]; }
  return { Name: v.Name || '', names, exec: execWords(v.Exec || ''), hidden: v.NoDisplay === 'true' || v.Hidden === 'true' || (v.Type || 'Application') !== 'Application', terminal: v.Terminal === 'true' };
}
// An Exec line as words, without its %f, %U… places (nothing is opened with the app).
export function execWords(line) {
  const s = String(line).replace(/\\\\/g, '\\'); const out = []; let cur = ''; let on = false; let quote = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === '\\' && i + 1 < s.length) cur += s[++i]; else if (c === '"') quote = false; else cur += c; } else if (c === '"') { quote = true; on = true; } else if (/\s/.test(c)) { if (on) out.push(cur); cur = ''; on = false; } else { cur += c; on = true; }
  }
  if (on) out.push(cur);
  return out.filter((w) => !/^%[a-zA-Z]$/.test(w)).map((w) => w.replace(/%%/g, '%'));
}
export function linuxApps({ env = process.env, home = os.homedir() } = {}) {
  const dirs = [env.XDG_DATA_HOME || path.join(home, '.local', 'share'), ...(env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'), path.join(home, '.local/share/flatpak/exports/share'), '/var/lib/flatpak/exports/share', '/var/lib/snapd/desktop'].filter(Boolean);
  const seen = new Set(); const out = [];
  for (const dir of new Set(dirs)) for (const e of real(path.join(dir, 'applications'))) {
    if (!e.name.endsWith('.desktop') || seen.has(e.name)) continue;
    seen.add(e.name); // (the first one counts: your own comes before the system's)
    let d; try { d = readDesktop(fs.readFileSync(path.join(dir, 'applications', e.name), 'utf8')); } catch { continue; }
    if (d.hidden || !d.Name || !d.exec.length) continue;
    for (const Name of new Set([d.Name, ...d.names])) out.push({ Name, AppID: e.name.replace(/\.desktop$/, ''), exec: d.exec, terminal: d.terminal, title: d.Name });
  }
  return out;
}
export const unixApps = (platform, opts) => (platform === 'darwin' ? macApps(opts) : linuxApps(opts));

const exec = (cmd, args) => new Promise((resolve) => { execFile(cmd, args, { encoding: 'utf8', timeout: 20000 }, (err, out, errText) => resolve({ out: String(out || ''), code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, err: String(errText || err?.message || '').trim() })); });
const start = (cmd, args) => new Promise((resolve, reject) => { const ch = spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: os.homedir() }); ch.once('error', reject); ch.once('spawn', () => { ch.unref(); resolve(); }); });

// app: what the name means here ({ Name, AppID }), or null. ifRunning: focus | restart | new.
export async function openUnixApp({ name, app, ifRunning = 'focus', platform = process.platform, io = { exec, start } }) {
  if (platform === 'darwin') {
    const label = app?.Name || name; const target = app ? [app.AppID] : ['-a', name];
    if (ifRunning === 'restart' && app) { // (an app macOS does not know would make it ask where that is) asked to quit like ⌘Q, so it can still ask about unsaved work
      const steps = ['on run argv', 'set n to item 1 of argv', 'if application n is running then tell application n to quit', 'repeat 60 times', 'if application n is not running then return "closed"', 'delay 0.25', 'end repeat', 'return "open"', 'end run'];
      const q = await io.exec('/usr/bin/osascript', [...steps.flatMap((l) => ['-e', l]), label]);
      if (q.code !== 0 || /open/.test(q.out || '')) throw new Error(`${label} did not close${q.code ? ` (${q.err.split('\n')[0]})` : ': it may be asking about unsaved work'}. Nothing was lost; close it yourself, then open it again.`);
    }
    const r = await io.exec('/usr/bin/open', [...(ifRunning === 'new' ? ['-n'] : []), ...target]);
    if (r.code !== 0) throw new Error(r.err.split('\n')[0] || `Could not open ${label}.`);
    return { text: `${ifRunning === 'restart' ? 'Restarted' : 'Opened'} ${label}; it is in front now.`, started: true, focused: true };
  }
  const words = app?.exec || [name]; const label = app?.title || app?.Name || name;
  if (ifRunning === 'restart') throw new Error(`Comedy Harness can't close an app by name on Linux. Close ${label} first, then open it again.`);
  try {
    if (app?.terminal) await io.start('x-terminal-emulator', ['-e', ...words]); else await io.start(words[0], words.slice(1));
  } catch (e) { throw new Error(app ? `${label} could not be started (${e.message}).` : `no program called ${name}`); }
  return { text: `Opened ${label}. If it was open already, its window may be behind the others.`, started: true, focused: false };
}
