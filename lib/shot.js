// Screenshots of web pages without the desktop app: the browser already on this PC (Microsoft Edge, which every
// Windows 10/11 has, or Chrome / Chromium) is run headless with its own throwaway profile, never the user's, and saves
// one PNG. The desktop app takes its screenshots in its own hidden window instead (electron/main.js). Nothing is
// downloaded; with no such browser installed, the Browser tab shows the page's text only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

let found;
export function findBrowser() {
  if (found !== undefined) return found;
  const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const candidates = process.platform === 'win32'
    ? pf.flatMap((d) => [path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(d, 'Chromium', 'Application', 'chrome.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'];
  found = candidates.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null;
  return found;
}

// What a headless Edge or Chrome needs on Linux besides the usual: without these, Edge ended with a crash before its
// first page on Ubuntu 24.04 (no keyring, no graphics card), while the media studio's browser (lib/media/renderhost.js),
// which has them, worked on the same machine. --disable-gpu goes the other way there: WebGL is drawn in software.
export const osArgs = (platform = process.platform) => (platform === 'linux'
  ? ['--password-store=basic', '--disable-component-update', '--disable-default-apps', '--no-pings', '--disable-domain-reliability', '--dns-prefetch-disable', '--metrics-recording-only',
    '--disable-features=Translate,OptimizationHints,MediaRouter,AutofillServerCommunication', '--enable-unsafe-swiftshader']
  : ['--disable-gpu']);

// One at a time: two headless browsers on one profile folder get in each other's way.
let queue = Promise.resolve();
export function screenshotUrl(url, { width = 1280, height = 800, timeoutMs = 30000 } = {}) {
  const run = queue.then(() => shoot(url, { width, height, timeoutMs }));
  queue = run.catch(() => {});
  return run;
}
function shoot(url, { width, height, timeoutMs }) {
  const exe = findBrowser();
  if (!exe) return Promise.reject(new Error('No Edge, Chrome or Chromium on this computer to take the screenshot with.'));
  if (!/^https?:\/\//i.test(String(url || ''))) return Promise.reject(new Error('Only http(s) pages can be photographed.'));
  const dir = path.join(os.tmpdir(), 'comedy-harness-shot');
  const profile = path.join(dir, 'profile');
  const out = path.join(dir, `shot-${process.pid}-${Date.now()}.png`);
  fs.mkdirSync(profile, { recursive: true });
  const args = ['--headless=new', ...osArgs(), '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-sync', '--disable-background-networking', `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`, '--virtual-time-budget=5000', `--screenshot=${out}`, url];
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true, stdio: 'ignore' });
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, timeoutMs);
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
}
