// Screenshots of web pages without the desktop app: the browser already on this PC (Microsoft Edge, which every
// Windows 10/11 has, or Chrome / Chromium) is run headless with its own throwaway profile, never the user's, and saves
// one PNG. The desktop app takes its screenshots in its own hidden window instead (electron/main.js). Nothing is
// downloaded; with no such browser installed, the Browser tab shows the page's text only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { hiddenExe } from './hiddenbrowser.js';

// Edge 159 on Windows (seen 2026-12-19) starts itself a second time: the process we started ends with 0 at once, and the
// browser that does the work is not ours any more. It says nothing on stderr, so a page or picture that was on its way
// counted as failed, and stopping our process left that browser running. This switch keeps it one process. Everything that
// starts a browser passes it; Chrome and Chromium don't know it and ignore it.
export const ONE_PROCESS = '--edge-skip-compat-layer-relaunch';
// The port a browser writes into its profile (DevToolsActivePort), once the line is complete: 431 is not 43127.
export const portIn = (text) => Number(/^(\d+)\r?\n/.exec(text)?.[1]) || 0;

let found;
export function findBrowser() {
  if (found !== undefined) return found;
  const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const candidates = process.platform === 'win32'
    ? pf.flatMap((d) => [path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(d, 'Chromium', 'Application', 'chrome.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      // Chrome before Edge here, as in lib/e2e.js: headless Edge aborts as it starts on Ubuntu 24.04, Chrome does not.
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge'];
  found = candidates.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null;
  return found;
}

// One at a time: two headless browsers on one profile folder get in each other's way.
let queue = Promise.resolve();
export function screenshotUrl(url, { width = 1280, height = 800, timeoutMs = 30000 } = {}) {
  const run = queue.then(() => shoot(url, { width, height, timeoutMs }));
  queue = run.catch(() => {});
  return run;
}
async function shoot(url, { width, height, timeoutMs }) {
  const exe = findBrowser();
  if (!exe) throw new Error('No Edge, Chrome or Chromium on this computer to take the screenshot with.');
  if (!/^https?:\/\//i.test(String(url || ''))) throw new Error('Only http(s) pages can be photographed.');
  const program = await hiddenExe(exe);
  const dir = path.join(os.tmpdir(), 'comedy-harness-shot');
  const shared = path.join(dir, 'profile');
  const out = path.join(dir, `shot-${process.pid}-${Date.now()}.png`);
  fs.mkdirSync(shared, { recursive: true });
  const argsFor = (profile) => ['--headless=new', ONE_PROCESS, '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-sync', '--disable-background-networking', `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, '--virtual-time-budget=5000', `--screenshot=${out}`, url];
  let late = false;
  const take = (profile) => new Promise((resolve, reject) => {
    const child = spawn(program, argsFor(profile), { windowsHide: true, stdio: 'ignore' });
    const timer = setTimeout(() => { late = true; try { child.kill(); } catch { /* gone */ } }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('exit', () => {
      clearTimeout(timer);
      try {
        const png = fs.readFileSync(out);
        fs.rmSync(out, { force: true });
        resolve({ dataUrl: `data:image/png;base64,${png.toString('base64')}`, bytes: png.length, browser: path.basename(exe) });
      } catch { reject(new Error('The page could not be photographed (it took too long or the browser refused it).')); }
    });
  });
  // The queue above is only this program's. When another one (the terminal beside the app) takes a picture with the same profile just
  // then, the browser ends at once without one (2026-12-29). So once more, with a profile of its own that is gone afterwards.
  try { return await take(shared); } catch (e) { if (late || e.code) throw e; }
  const own = fs.mkdtempSync(path.join(dir, 'own-'));
  try { return await take(own); } finally { await fs.promises.rm(own, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}); }
}
