// Opening apps by name on Windows, the way the Start menu finds them, for open_application and the computer tool.
//
// "Open my Discord" used to fail: Discord is not on PATH (Start-Process 'Discord' finds nothing), and when it was
// already running nothing came to the front. Now:
//   1. an app that is already open is brought to the front (restored if minimised), unless a restart or a new window
//      is asked for;
//   2. otherwise its name is looked up among the Start menu's apps (Get-StartApps: desktop programs and Store apps
//      alike, by their own names: "Discord", "Google Chrome", "Calculator"), and it is started from there;
//   3. a name the Start menu does not have is tried as a program on PATH or in App Paths (notepad, mspaint, chrome);
//   4. then it waits until the app's window shows (apps like Discord take several seconds) and brings it to the front.
// Windows are listed and focused through the computer helper (lib/computer), which knows how to get past Windows'
// foreground lock. Without it (no C# compiler, another OS), apps still open; they just are not waited for.
// On a Mac and on Linux: lib/appsunix.js (the app list and how apps start there).
import { spawn } from 'node:child_process';
import { ALIASES, unixApps, openUnixApp } from './appsunix.js';
import { asText } from './cmdoutput.js';

export const normName = (s) => String(s || '').toLowerCase().replace(/\.(exe|lnk|appref-ms|url)$/i, '').replace(/[^\p{L}\p{N}]+/gu, '');

// What people call apps -> the Start menu's name for them.
const APP_ALIASES = {
  vscode: 'visual studio code', 'vs code': 'visual studio code', code: 'visual studio code',
  chrome: 'google chrome', edge: 'microsoft edge', firefox: 'firefox', brave: 'brave',
  explorer: 'file explorer', 'windows explorer': 'file explorer', 'file manager': 'file explorer', files: 'file explorer', 'my files': 'file explorer',
  cmd: 'command prompt', 'command line': 'command prompt', calc: 'calculator', 'ms paint': 'paint', mspaint: 'paint',
  'windows settings': 'settings', 'pc settings': 'settings', store: 'microsoft store', 'ms store': 'microsoft store',
  'windows terminal': 'terminal', 'task manager': 'task manager', 'ms word': 'word', 'microsoft word': 'word',
  'ms excel': 'excel', 'microsoft excel': 'excel', 'ms powerpoint': 'powerpoint', 'microsoft powerpoint': 'powerpoint', ppt: 'powerpoint',
  'snipping tool': 'snipping tool', 'screen snip': 'snipping tool', camera: 'camera', photos: 'photos', clock: 'clock', alarms: 'clock',
};
const NOISE = /\b(the|my|app|application|program|desktop app|software)\b/gi;
const JUNK = /\b(uninstall|uninstaller|readme|read me|release notes|documentation|manual|help|website|license|changelog|support)\b/i;

// The app the user means, from the Start menu's list ({ Name, AppID }[]). Returns the best entry or null.
export function matchStartApp(query, apps, aliases = APP_ALIASES) {
  const raw = String(query || '').trim().toLowerCase();
  let q = raw.replace(NOISE, ' ').replace(/\s+/g, ' ').trim() || raw;
  q = aliases[q] || q;
  const nq = normName(q);
  if (!nq) return null;
  const words = q.split(/\s+/).filter(Boolean);
  let best = null; let bestScore = 0;
  for (const a of apps || []) {
    const n = String(a?.Name || '').toLowerCase().trim();
    if (!n) continue;
    const nn = normName(n);
    let sc = 0;
    if (n === q) sc = 100;
    else if (nn === nq) sc = 95;
    else if (n.startsWith(`${q} `) || n.endsWith(` ${q}`)) sc = 80;
    else if (words.length && words.every((w) => n.split(/[^\p{L}\p{N}]+/u).includes(w))) sc = 70;
    else if (nq.length >= 3 && nn.includes(nq)) sc = 50;
    if (!sc) continue;
    if (JUNK.test(n) && !JUNK.test(q)) sc -= 60;
    sc -= Math.min(9, Math.max(0, n.length - q.length) / 4); // the shorter name wins a tie ("Discord" over "Discord PTB")
    if (sc > bestScore) { best = a; bestScore = sc; }
  }
  return bestScore >= 40 ? best : null;
}
// A few Start menu names close to the query, for the error when nothing fits.
export function nearStartApps(query, apps, n = 5) {
  const nq = normName(String(query || '').replace(NOISE, ' '));
  const grams = (s) => { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
  const gq = grams(nq);
  return (apps || []).map((a) => { const g = grams(normName(a.Name)); let hit = 0; for (const x of gq) if (g.has(x)) hit++; return { name: a.Name, s: hit / Math.max(1, gq.size + g.size - hit) }; })
    .filter((x) => x.s > 0.15).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.name);
}

// Does this window belong to the app? By its program's name first, then by a title that is the app's name or ends
// with it ("#general | Server - Discord"), so a browser tab about Discord is not taken for Discord.
export function windowMatches(w, names) {
  const want = names.map(normName).filter((x) => x.length >= 2);
  const proc = normName(w?.process);
  // The program may carry a suffix ("CalculatorApp", "Discord64"), never another word ("Paint" is not "PaintStudio").
  if (proc && want.some((x) => proc === x || (x.length >= 4 && proc.startsWith(x) && /^(app|64|x64|32|exe|desktop|client|launcher)$/.test(proc.slice(x.length))))) return 'process';
  const title = String(w?.title || '').toLowerCase().trim();
  const tn = normName(title);
  if (want.some((x) => tn === x || normName(title.split(/\s[-–\u2014|]\s/).pop()) === x)) return 'title';
  return '';
}

function runPs(script, timeout = 15000) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(`[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; ${script}`, 'utf16le').toString('base64');
    let ch;
    try { ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true }); } catch (e) { resolve({ code: 1, out: '', err: e.message }); return; }
    let out = ''; let err = ''; let done = false;
    const finish = (code) => { if (!done) { done = true; clearTimeout(t); resolve({ code: code ?? 1, out, err: err.trim() }); } };
    const t = setTimeout(() => { try { ch.kill(); } catch { /* gone */ } finish(124); }, timeout);
    asText(ch);
    ch.stdout.on('data', (d) => { if (out.length < 2e6) out += d.toString('utf8'); });
    ch.stderr.on('data', (d) => { if (err.length < 20000) err += d.toString('utf8'); });
    ch.on('error', () => finish(1));
    ch.on('close', finish);
    try { ch.stdin.end(); } catch { /* ignore */ }
  });
}

// The Start menu's apps, kept for two minutes (listing them takes about a second and a half).
let startCache = null;
export async function startApps({ fresh = false } = {}) {
  if (process.platform !== 'win32') return [];
  if (!fresh && startCache && Date.now() - startCache.at < 120000) return startCache.list;
  const r = await runPs(`try { $a = Get-StartApps | Select-Object Name, AppID } catch { $a = (New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder').Items() | ForEach-Object { [pscustomobject]@{ Name = $_.Name; AppID = $_.Path } } }; $a | ConvertTo-Json -Compress`, 20000);
  let list = [];
  try { const j = JSON.parse(r.out.trim() || '[]'); list = (Array.isArray(j) ? j : [j]).filter((a) => a && a.Name && a.AppID); } catch { list = []; }
  if (list.length) startCache = { at: Date.now(), list };
  return list;
}

// The program a Start menu entry most likely runs as ("com.squirrel.Discord.Discord" -> Discord, "...\Paint Studio.exe" -> Paint Studio).
export function processGuess(app) {
  const id = String(app?.AppID || '');
  const exe = /([^\\/]+)\.exe$/i.exec(id);
  if (exe) return exe[1];
  if (/!/.test(id)) return ''; // a Store app: its window's title tells (its process is often ApplicationFrameHost)
  // Squirrel and reverse-domain ids: the last part that is not a generic word (ai.opencode.desktop -> opencode).
  return id.split('.').reverse().find((p) => p.length >= 3 && !/^(desktop|app|client|exe|beta|stable|main)$/i.test(p)) || '';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function launchStartApp(app) {
  // explorer.exe shell:AppsFolder\<AppID> starts any Start menu entry, Store apps included, like a click on it.
  const ch = spawn('explorer.exe', [`shell:AppsFolder\\${app.AppID}`], { detached: true, stdio: 'ignore', windowsHide: false });
  ch.on('error', () => {});
  ch.unref();
}
async function startProcess(name) {
  const r = await runPs(`try { Start-Process -FilePath '${String(name).replace(/['\u2018-\u201b]/g, '$&$&')}' -ErrorAction Stop } catch { [Console]::Out.Write($_.Exception.Message); exit 1 }`, 12000);
  if (r.code !== 0) throw new Error(r.out.trim().split('\n')[0] || `Could not start ${name}`);
}
function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
// Programs Windows runs for many apps at once: a restart never waits for or ends these.
const SHARED_HOSTS = /^(applicationframehost|explorer|svchost|dwm|sihost|runtimebroker|shellexperiencehost|startmenuexperiencehost|searchhost|searchapp|textinputhost|ctfmon|conhost|dllhost|taskhostw|winlogon|csrss|lsass|services|system|wininit|smss|fontdrvhost|backgroundtaskhost|systemsettingsbroker|lockapp|widgets|widgetservice|msedgewebview2|webviewhost)$/;
// How a window's program is shown: a Store app's frame host says nothing, so the title stands alone.
const progName = (w) => (SHARED_HOSTS.test(normName(w?.process)) ? '' : String(w?.process || '').replace(/\.exe$/i, ''));

// Open (or bring to the front) an app by name. helper: a function (cmd, args, ms) for the computer helper, or null.
// ifRunning: focus (default) | restart | new. Returns { text, window?, started, focused }.
export async function openApp(query, { helper = null, ifRunning = 'focus', waitMs = 15000, selfPids = [process.pid], signal, platform = process.platform, where, io } = {}) {
  const name = String(query || '').trim();
  if (!name) throw new Error('Say which app to open: its name as the Start menu shows it (for example "Discord" or "Calculator").');
  const mode = ['focus', 'restart', 'new'].includes(String(ifRunning).toLowerCase()) ? String(ifRunning).toLowerCase() : 'focus';
  if (platform !== 'win32') {
    const apps = unixApps(platform, where); const app = matchStartApp(name, apps, ALIASES[platform] || ALIASES.linux);
    try { return await openUnixApp({ name, app, ifRunning: mode, platform, ...(io ? { io } : {}) }); } catch (e) {
      if (app) throw e;
      const near = [...new Set(nearStartApps(name, apps))];
      throw new Error(`No app called "${name}" was found here${near.length ? ` (close names: ${near.join(', ')})` : ''}. Use the app's name as ${platform === 'darwin' ? 'Launchpad' : 'the app menu'} shows it, or ask the user where it is.`);
    }
  }
  const list = async () => {
    if (!helper) return [];
    try { const r = await helper('windows', {}, 8000); return (r.windows || []).filter((w) => w.title && w.visible !== false && !selfPids.includes(w.pid)); } catch { return []; }
  };
  const focus = async (w) => {
    if (!helper || !w) return false;
    try {
      if (w.minimized) await helper('window', { hwnd: w.hwnd, op: 'restore' }, 5000);
      const r = await helper('window', { hwnd: w.hwnd, op: 'focus' }, 5000);
      return r?.focused !== false;
    } catch { return false; }
  };
  const [apps, before] = await Promise.all([startApps(), list()]);
  const app = matchStartApp(name, apps);
  const names = [name.replace(NOISE, ' ').trim() || name, app?.Name, processGuess(app)].filter(Boolean);
  const open = before.filter((w) => windowMatches(w, names));
  const shown = (w) => `"${w.title}"${progName(w) ? ` (${progName(w)})` : ''}`;

  if (open.length && mode === 'focus') {
    const w = open.find((x) => windowMatches(x, names) === 'process') || open[0];
    const ok = await focus(w);
    return { text: `${app?.Name || name} was already open: ${ok ? 'brought its window to the front' : 'its window is open but Windows did not let it come to the front (click it on the taskbar)'}: ${shown(w)}.`, window: w, started: false, focused: ok };
  }
  if (open.length && mode === 'restart') {
    // Only the app's own program is waited for and, if it hides in the tray, ended: never a process Windows shares
    // between apps (a Store app's window belongs to ApplicationFrameHost, which holds every Store app's window).
    const pids = [...new Set(open.filter((w) => !SHARED_HOSTS.test(normName(w.process)) && !selfPids.includes(w.pid)).map((w) => w.pid).filter(Boolean))];
    for (const w of open) { try { await helper('window', { hwnd: w.hwnd, op: 'close' }, 5000); } catch { /* closed already */ } }
    const t0 = Date.now();
    while (Date.now() - t0 < 6000 && pids.some(pidAlive)) await sleep(250);
    if (!pids.length) await sleep(1200); // a Store app closes on its own; give it a moment
    // Apps that hide in the tray when their window closes (Discord, Steam) keep running: end them for a real restart.
    for (const pid of pids.filter(pidAlive)) await new Promise((res) => { const ch = spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }); ch.on('close', res); ch.on('error', res); });
    await sleep(600);
  }

  // Start it: from the Start menu when it is there, else as a program name Windows knows (PATH, App Paths).
  const seen = new Set(before.map((w) => w.hwnd));
  if (app) launchStartApp(app);
  else {
    try { await startProcess(name); } catch (e) {
      const near = nearStartApps(name, apps);
      throw new Error(`No app called "${name}" was found in the Start menu${near.length ? ` (close names: ${near.join(', ')})` : ''}, and Windows could not start it as a program (${e.message}). Use the app's name as the Start menu shows it, a full path to its .exe, or a web address.`);
    }
  }
  const label = app?.Name || name;
  if (!helper) return { text: `Started ${label}. (Its window was not waited for.)`, started: true, focused: false };
  // Wait for its window: one that belongs to it, or a new one that came to the front.
  const t0 = Date.now();
  let win = null;
  while (Date.now() - t0 < waitMs) {
    if (signal?.aborted) break;
    await sleep(Date.now() - t0 < 2000 ? 300 : 600);
    const now = await list();
    win = now.find((w) => windowMatches(w, names) === 'process' && (mode === 'focus' || !seen.has(w.hwnd)))
      || now.find((w) => windowMatches(w, names) && (mode === 'focus' || !seen.has(w.hwnd)))
      || now.find((w) => !seen.has(w.hwnd) && w.foreground);
    if (win) break;
  }
  if (!win) return { text: `Started ${label}, but no window of it showed within ${Math.round(waitMs / 1000)} s. It may still be loading, or it opened in the system tray. Take a screenshot to see.`, started: true, focused: false };
  await sleep(250);
  const ok = await focus(win);
  const restarted = open.length && mode === 'restart';
  return { text: `${restarted ? 'Restarted' : 'Opened'} ${label}${ok ? '; its window is in front' : ''}: ${shown(win)}.`, window: win, started: true, focused: ok };
}
