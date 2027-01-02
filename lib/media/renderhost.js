// Sandboxed headless-browser render host for images, icons, motion-graphics video and 3D (Three.js) scenes.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../e2e.js';
import { hiddenExe } from '../hiddenbrowser.js';
import { ONE_PROCESS } from '../shot.js';
import { encodeIco, decodePng } from './png.js';
import { UNIX_COMMON, closestFont, unixFonts } from './unixfonts.js';
import {
  CANDIDATE_FONTS,
  MAX_PIXEL_CHECK,
  analyzeSvgRefs,
  finalizeChecks,
  formatHtmlDomProblems,
  formatSvgDomProblems,
  frameProblems,
  imageProblems,
  pixelStats,
} from './checks.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const PAGE_DIR = path.join(HERE, 'page');
const VENDOR_DIR = path.join(ROOT, 'public', 'vendor');
const VIRTUAL_ORIGIN = 'https://render.comedy.invalid';
const IDLE_TIMEOUT_MS = 90_000;
const PER_FRAME_TIMEOUT_MS = 10_000;
const START_TIMEOUT_MS = 30_000; // (the encoders are asked first, and a cold graphics card takes its time)
const AUDIO_CHUNK_BYTES = 4 * 1024 * 1024;
const READ_CHUNK_BYTES = 2 * 1024 * 1024;

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ttc': 'font/collection',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.obj': 'text/plain; charset=utf-8',
  '.stl': 'model/stl',
  '.hdr': 'application/octet-stream',
};

// ---- installed fonts, for 3D text (/fonts/<name> on the render page): Windows lists them in the registry, a Mac and Linux
// have folders (unixfonts.js).
let fontMap = null;
const FONT_DIRS = () => [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'), path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts')];
// The fonts Windows ships, by their files: they work even when the registry does not answer in time.
const WINDOWS_FONTS = {
  'segoe ui': 'segoeui.ttf', 'segoe ui bold': 'segoeuib.ttf', 'segoe ui black': 'seguibl.ttf', 'segoe ui semibold': 'seguisb.ttf', 'segoe ui light': 'segoeuil.ttf',
  arial: 'arial.ttf', 'arial bold': 'arialbd.ttf', 'arial black': 'ariblk.ttf', impact: 'impact.ttf', bahnschrift: 'bahnschrift.ttf',
  georgia: 'georgia.ttf', 'georgia bold': 'georgiab.ttf', 'times new roman': 'times.ttf', 'times new roman bold': 'timesbd.ttf', verdana: 'verdana.ttf', 'verdana bold': 'verdanab.ttf',
  'trebuchet ms': 'trebuc.ttf', 'trebuchet ms bold': 'trebucbd.ttf', 'comic sans ms': 'comic.ttf', 'comic sans ms bold': 'comicbd.ttf', consolas: 'consola.ttf', 'consolas bold': 'consolab.ttf',
  'microsoft yahei': 'msyh.ttc', 'microsoft yahei bold': 'msyhbd.ttc', 'yu gothic': 'YuGothR.ttc', 'yu gothic bold': 'YuGothB.ttc', 'malgun gothic': 'malgun.ttf', 'malgun gothic bold': 'malgunbd.ttf',
};
function installedFonts() {
  if (fontMap) return fontMap;
  if (process.platform !== 'win32') return (fontMap = unixFonts());
  const map = new Map();
  let complete = true;
  if (process.platform === 'win32') {
    for (const key of ['HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts', 'HKCU\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts']) {
      let out = '';
      try { out = execFileSync('reg', ['query', key], { encoding: 'utf8', windowsHide: true, timeout: 15000 }); } catch { complete = false; continue; }
      for (const line of out.split(/\r?\n/)) {
        const m = /^\s{2,}(.+?)\s{2,}REG_SZ\s{2,}(.+?)\s*$/.exec(line);
        if (!m || !/\.(ttf|ttc)$/i.test(m[2])) continue;
        const file = path.isAbsolute(m[2]) ? m[2] : path.join(FONT_DIRS()[0], m[2]);
        for (const name of m[1].replace(/\s*\((TrueType|OpenType|All res)\)\s*$/i, '').split(/\s*&\s*/)) {
          const k = name.trim().toLowerCase();
          if (k && !map.has(k)) map.set(k, file);
        }
      }
    }
  }
  for (const [k, f] of Object.entries(WINDOWS_FONTS)) {
    const file = path.join(FONT_DIRS()[0], f);
    if (!map.has(k) && fs.existsSync(file)) map.set(k, file);
  }
  if (complete) fontMap = map; // a registry that did not answer is asked again next time
  return map;
}
// "Segoe UI Black", "arial bold", "Impact" or a file name ("seguibl.ttf") -> the file, or why not.
export function findFont(name, map = installedFonts(), platform = process.platform) {
  const want = String(name || '').trim();
  if (!want) return { error: 'No font name given.' };
  if (/\.(ttf|ttc|otf)$/i.test(want)) {
    const base = path.basename(want);
    if (platform !== 'win32') { const own = [...map.values()].find((f) => path.basename(f).toLowerCase() === base.toLowerCase()); if (own) return { file: own }; const like = Object.entries(WINDOWS_FONTS).find(([, f]) => f.toLowerCase() === base.toLowerCase()); return like ? findFont(like[0], map, platform) : { error: `The font file "${base}" is not installed.` }; }
    for (const dir of FONT_DIRS()) { const f = path.join(dir, base); if (fs.existsSync(f)) return { file: f }; }
    return { error: `The font file "${base}" is not in the Windows fonts folder.` };
  }
  const k = want.toLowerCase().replace(/\s+/g, ' ');
  const hit = map.get(k) || map.get(`${k} regular`) || [...map.keys()].filter((x) => x.startsWith(`${k} `)).sort((a, b) => a.length - b.length).map((x) => map.get(x))[0];
  if (hit && fs.existsSync(hit)) return { file: hit };
  if (platform !== 'win32' && Object.hasOwn(WINDOWS_FONTS, k)) { const like = closestFont(k, map); if (like) return { file: like }; } // (one that only Windows has)
  const common = ['Segoe UI', 'Segoe UI Bold', 'Segoe UI Black', 'Segoe UI Semibold', 'Arial', 'Arial Bold', 'Arial Black', 'Impact', 'Bahnschrift', 'Georgia', 'Georgia Bold', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Comic Sans MS', 'Consolas', 'Microsoft YaHei', 'Yu Gothic', 'Malgun Gothic', ...(platform === 'win32' ? [] : UNIX_COMMON)].filter((n) => map.has(n.toLowerCase()));
  return { error: `The font "${want}" is not installed.${common.length ? ` Installed TrueType fonts include: ${common.join(', ')}.` : ''}` };
}

const LIB_TAGS = {
  chart: '<script src="https://render.comedy.invalid/vendor/chart.umd.min.js"></script>',
  chartjs: '<script src="https://render.comedy.invalid/vendor/chart.umd.min.js"></script>',
  'chart.js': '<script src="https://render.comedy.invalid/vendor/chart.umd.min.js"></script>',
  'chart.umd.min.js': '<script src="https://render.comedy.invalid/vendor/chart.umd.min.js"></script>',
  mermaid: '<script src="https://render.comedy.invalid/vendor/mermaid.min.js"></script>',
  'mermaid.min.js': '<script src="https://render.comedy.invalid/vendor/mermaid.min.js"></script>',
  katex: '<link rel="stylesheet" href="https://render.comedy.invalid/vendor/katex.min.css">',
  'katex.min.css': '<link rel="stylesheet" href="https://render.comedy.invalid/vendor/katex.min.css">',
  gridjs: '<script src="https://render.comedy.invalid/vendor/gridjs.umd.js"></script>',
  grid: '<script src="https://render.comedy.invalid/vendor/gridjs.umd.js"></script>',
  'gridjs.umd.js': '<script src="https://render.comedy.invalid/vendor/gridjs.umd.js"></script>',
  'gridjs-mermaid': '<link rel="stylesheet" href="https://render.comedy.invalid/vendor/gridjs-mermaid.min.css">',
  'gridjs-mermaid.min.css': '<link rel="stylesheet" href="https://render.comedy.invalid/vendor/gridjs-mermaid.min.css">',
  three: '<script src="https://render.comedy.invalid/vendor/three.min.js"></script>',
  threejs: '<script src="https://render.comedy.invalid/vendor/three.min.js"></script>',
  'three.min.js': '<script src="https://render.comedy.invalid/vendor/three.min.js"></script>',
  richmd: '<script src="https://render.comedy.invalid/vendor/richmd.js"></script>',
  'richmd.js': '<script src="https://render.comedy.invalid/vendor/richmd.js"></script>',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function abortError(msg = 'Render aborted') {
  const err = new Error(msg);
  err.name = 'AbortError';
  return err;
}

function mimeForPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return Object.hasOwn(MIME_MAP, ext) ? MIME_MAP[ext] : 'application/octet-stream';
}

function browserName(exe) {
  const base = path.basename(exe, path.extname(exe)).toLowerCase();
  if (base.includes('edge')) return 'Microsoft Edge';
  if (base.includes('chrome')) return 'Google Chrome';
  if (base.includes('brave')) return 'Brave';
  if (base.includes('chromium')) return 'Chromium';
  return path.basename(exe);
}

/** Report which headless browser would be used for media rendering. */
export function mediaBrowser() {
  const exe = findBrowser();
  if (!exe) {
    return { ok: false, path: '', name: '', reason: 'No Chrome, Edge, Brave or Chromium browser found on this system.' };
  }
  return { ok: true, path: exe, name: browserName(exe) };
}

// Small flattened CDP client with close/error rejection so stalled sockets never hang callers.
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.waiting = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (e) => this.onMessage(e));
    const failAll = (reason) => {
      for (const w of this.waiting.values()) w.rej(new Error(reason));
      this.waiting.clear();
    };
    ws.addEventListener('close', () => failAll('Browser DevTools socket closed.'));
    ws.addEventListener('error', () => failAll('Browser DevTools socket error.'));
  }

  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', () => rej(new Error('Could not reach the browser.')), { once: true });
    });
    return new Cdp(ws);
  }

  onMessage(e) {
    let m;
    try { m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8')); } catch { return; }
    if (m.id && this.waiting.has(m.id)) {
      const w = this.waiting.get(m.id);
      this.waiting.delete(m.id);
      if (m.error) w.rej(new Error(m.error.message));
      else w.res(m.result || {});
      return;
    }
    if (m.method === 'Runtime.bindingCalled' && m.params?.name === '__comedyCanvasLost') this.canvasLost = true;
    if (m.method) {
      for (const fn of [...this.listeners]) { try { fn(m); } catch { /* isolate listener error */ } }
    }
  }

  send(method, params = {}, sessionId) {
    if (this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Browser DevTools socket is not open.'));
    }
    const id = ++this.seq;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((res, rej) => {
      this.waiting.set(id, { res, rej });
      try {
        this.ws.send(JSON.stringify(msg));
      } catch (err) {
        this.waiting.delete(id);
        rej(err);
      }
    });
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  close() {
    try { this.ws.close(); } catch { /* already closed */ }
  }
}

// A page from an address as a PDF, in the same browser (lib/pagepdf.js). Nothing is fenced off here: it is a page of the
// web or of the user. blocked(url): why an address may not be opened, '' when it may.
export function printPage(url, { paper, settle = 400, timeoutMs = 60000, blocked = () => '', ready = '', signal } = {}) {
  return enqueue(signal, { draws: false }, async ({ cdp }) => {
    const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
    let off = () => {}; const stop = () => { cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId, width: 1100, height: 1400 });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const S = (method, params) => cdp.send(method, params, sessionId); let loaded = false; let quiet = false; let status = 0; let refused = '';
      off = cdp.on((m) => {
        if (m.sessionId !== sessionId) return; const p = m.params || {};
        if (m.method === 'Page.loadEventFired') loaded = true; else if (m.method === 'Page.lifecycleEvent' && p.name === 'networkIdle') quiet = true;
        else if (m.method === 'Network.responseReceived' && p.type === 'Document' && !status) status = p.response?.status || 0;
        else if (m.method === 'Page.javascriptDialogOpening') S('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
        else if (m.method === 'Fetch.requestPaused') { const why = blocked(p.request.url); if (why) refused ||= why; (why ? S('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' }) : S('Fetch.continueRequest', { requestId: p.requestId })).catch(() => {}); }
      });
      for (const d of ['Page', 'Network', 'Runtime']) await S(`${d}.enable`);
      await S('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] }); await S('Page.setLifecycleEventsEnabled', { enabled: true });
      return await withTimeout((async () => {
        const nav = await S('Page.navigate', { url }); if (nav.errorText) throw new Error(refused || nav.errorText);
        const t0 = Date.now(); while (!loaded && Date.now() - t0 < timeoutMs * 0.6) await sleep(50);
        const t1 = Date.now(); while (!quiet && Date.now() - t1 < 6000) await sleep(50);
        if (ready) await evalInPage(S, ready).catch(() => {}); await sleep(settle);
        const title = await evalInPage(S, 'document.title').catch(() => ''); const r = await S('Page.printToPDF', { ...paper, transferMode: 'ReturnAsStream' });
        const parts = []; for (;;) { const c = await S('IO.read', { handle: r.stream, size: 1 << 20 }); parts.push(Buffer.from(c.data, c.base64Encoded ? 'base64' : 'utf8')); if (c.eof) break; } await S('IO.close', { handle: r.stream }).catch(() => {});
        return { pdf: Buffer.concat(parts), title: String(title || ''), status };
      })(), timeoutMs, 'The page');
    } finally { off(); signal?.removeEventListener('abort', stop); await closePage(cdp, browserContextId); }
  });
}

let warm = null;
let idleTimer = null;
let jobQueue = Promise.resolve();
let exitHooked = false;

function clearIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function scheduleIdleShutdown() {
  clearIdleTimer();
  idleTimer = setTimeout(() => {
    closeRenderHost().catch(() => {});
  }, IDLE_TIMEOUT_MS);
  idleTimer.unref();
}

function killWarmSync() {
  if (!warm) return;
  const cur = warm;
  warm = null;
  try { cur.cdp?.close(); } catch { /* ignore */ }
  try { cur.child?.kill(); } catch { /* ignore */ }
  try { fs.rmSync(cur.profile, { recursive: true, force: true }); } catch { /* ignore */ }
}

async function launchBrowser() {
  const info = mediaBrowser();
  if (!info.ok) throw new Error(info.reason);

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-render-'));
  // Do not pass --disable-gpu: WebGL/WebGL2 needs SwiftShader or GPU support.
  const args = [
    `--user-data-dir=${profile}`,
    ONE_PROCESS,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--disable-default-apps',
    '--no-pings',
    '--disable-domain-reliability',
    '--dns-prefetch-disable',
    '--disable-features=Translate,OptimizationHints,MediaRouter,AutofillServerCommunication',
    '--metrics-recording-only',
    '--password-store=basic',
    '--headless=new',
    '--hide-scrollbars',
    '--mute-audio',
    // 3D on a PC whose graphics card the browser will not use: software WebGL instead of none. Only our own fenced,
    // offline pages run here.
    '--enable-unsafe-swiftshader',
    'about:blank',
  ];
  const child = spawn(await hiddenExe(info.path), args, { stdio: 'ignore', windowsHide: true });

  const stop = async () => {
    try { child.kill(); } catch { /* gone */ }
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* best effort */ }
  };

  let port = 0;
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100);
    try {
      port = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0;
    } catch { /* waiting for DevToolsActivePort */ }
  }
  if (!port) {
    await stop();
    throw new Error('Headless browser did not start (no DevTools port).');
  }

  let version;
  let cdp;
  try {
    version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    cdp = await Cdp.open(version.webSocketDebuggerUrl);
  } catch (err) {
    await stop();
    throw err;
  }
  const state = { child, cdp, profile, product: String(version.Browser || ''), dead: false };

  child.once('exit', () => {
    state.dead = true;
    if (warm === state) warm = null;
  });
  cdp.ws.addEventListener('close', () => {
    state.dead = true;
    if (warm === state) warm = null;
  });

  if (!exitHooked) {
    exitHooked = true;
    process.once('exit', killWarmSync);
  }
  return state;
}

async function ensureBrowser() {
  if (warm && !warm.dead && warm.cdp.ws.readyState === WebSocket.OPEN) return warm;
  if (warm) await killWarmAsync();
  warm = await launchBrowser();
  return warm;
}

async function killWarmAsync() {
  if (!warm) return;
  const cur = warm;
  warm = null;
  cur.dead = true;
  try { cur.cdp?.close(); } catch { /* ignore */ }
  try { cur.child?.kill(); } catch { /* ignore */ }
  await sleep(300);
  try { fs.rmSync(cur.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* best effort */ }
}

/** Shut down the warm render browser and remove its temporary profile directory. */
export async function closeRenderHost() {
  clearIdleTimer();
  await jobQueue.catch(() => {});
  await killWarmAsync();
}

// When the browser's graphics part stops, by a crash of the graphics driver or on a very busy PC, the browser starts a new one and
// goes on, but everything drawn before is gone: a video had all its frames, every one of them empty, and was handed over as if
// nothing had happened (2026-12-27; GitHub's Windows machine does it now and then). Three things give it away, and the job is then
// done once more in a new browser: a canvas of the page says that it was lost, the encoder breaks off or no frame comes any more,
// or nothing is on the result. (Comparing the browser's processes before and after was not enough.)
const WATCH_CANVASES = `(() => { const tell = () => { try { globalThis.__comedyCanvasLost('lost'); } catch { /* closing */ } }; const seen = new WeakSet();
for (const C of [globalThis.HTMLCanvasElement, globalThis.OffscreenCanvas]) { if (!C) continue; const get = C.prototype.getContext; C.prototype.getContext = function getContext(...a) { if (!seen.has(this)) { seen.add(this); this.addEventListener('contextlost', tell); this.addEventListener('webglcontextlost', tell); } return get.apply(this, a); }; } })();`;
const brokeOff = (e) => /\bframe [1-9]\d* timed out after |^Finishing the video timed out after |encod(?:ing|er)(?: initialization)? error|EncodingError|codec reclaimed/i.test(String(e?.message || ''));
const nothingOnIt = (made) => (made?.checks || []).some((c) => /^(?:Every frame|The (?:3D )?picture) came out empty|^Every frame of the 3D video is almost black/.test(c));
const LOST = 'The graphics part of the browser stopped twice while this was made (a very busy PC, or a problem with its graphics driver)';
export const renderBrowser = () => warm; // (for the checks: they stop its graphics part)

// One job after the other. A job whose graphics part was lost is done once more, in a new browser. notes: the lists it fills
// (warnings, consoleErrors), which then go back to what they were; draws: false for one that only prints text.
function enqueue(signal, { warnings = [], consoleErrors = [], draws = true }, fn) {
  if (signal?.aborted) return Promise.reject(abortError());
  const run = jobQueue.then(async () => {
    if (signal?.aborted) throw abortError();
    clearIdleTimer();
    const had = [warnings.length, consoleErrors.length];
    try {
      for (let again = false; ; again = true) {
        const browser = await ensureBrowser(); browser.cdp.canvasLost = false; let made; let error = null;
        try { made = await fn(browser); } catch (e) { error = e; }
        const lost = draws && !signal?.aborted && (browser.cdp.canvasLost || brokeOff(error)); const empty = draws && !error && nothingOnIt(made);
        if ((!lost && !empty) || (again && !lost)) { // (empty the second time, too: then it is the scene, and the checks say so)
          if (browser.cdp.stuck || / timed out after /.test(error?.message || '')) await killWarmAsync(); // (one that hangs would spoil the next job, too)
          if (error) throw error;
          return made;
        }
        await killWarmAsync();
        if (again) { if (error) throw new Error(`${LOST}. Try again, or make it smaller. (The browser said: ${error.message})`); made?.warnings?.push?.(`${LOST}: parts of it may be empty, so look at it before you hand it over.`); return made; }
        [warnings.length, consoleErrors.length] = had;
      }
    } finally {
      scheduleIdleShutdown();
    }
  });
  jobQueue = run.catch(() => {});
  return run;
}

function validateAssets(assets) {
  const map = new Map();
  if (!assets) return map;
  if (typeof assets !== 'object' || Array.isArray(assets)) {
    throw new Error('assets must be an object mapping virtual file names to absolute local file paths.');
  }
  for (const [name, filePath] of Object.entries(assets)) {
    if (typeof name !== 'string' || !name || /[/\\?#\0]/.test(name) || name === '.' || name === '..') {
      throw new Error(`Invalid asset name "${name}": slashes and path segments are not allowed.`);
    }
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
      throw new Error(`Asset "${name}" must map to an absolute local file path.`);
    }
    let st;
    try {
      st = fs.statSync(filePath);
    } catch {
      throw new Error(`Asset "${name}" does not exist: ${filePath}`);
    }
    if (!st.isFile()) {
      throw new Error(`Asset "${name}" is not a file: ${filePath}`);
    }
    map.set(name, filePath);
  }
  return map;
}

function resolveInside(baseDir, relPath) {
  let decoded;
  try { decoded = decodeURIComponent(relPath); } catch { return null; }
  const cleaned = decoded.replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0')) return null;
  const resolved = path.resolve(baseDir, cleaned);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) return null;
  try {
    if (!fs.statSync(resolved).isFile()) return null;
  } catch {
    return null;
  }
  return resolved;
}

function buildLibTags(libs = [], warnings = []) {
  const seen = new Set();
  const tags = [];
  for (const raw of libs || []) {
    const key = String(raw || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const low = key.toLowerCase();
    const known = Object.hasOwn(LIB_TAGS, low) ? LIB_TAGS[low] : (Object.hasOwn(LIB_TAGS, key) ? LIB_TAGS[key] : null);
    if (known) {
      tags.push(known);
      continue;
    }
    const vendorFile = resolveInside(VENDOR_DIR, key);
    if (vendorFile) {
      const ext = path.extname(vendorFile).toLowerCase();
      if (ext === '.js' || ext === '.mjs') {
        tags.push(`<script src="${VIRTUAL_ORIGIN}/vendor/${encodeURIComponent(key)}"></script>`);
        continue;
      }
      if (ext === '.css') {
        tags.push(`<link rel="stylesheet" href="${VIRTUAL_ORIGIN}/vendor/${encodeURIComponent(key)}">`);
        continue;
      }
    }
    warnings.push(`Unknown library "${key}" ignored.`);
  }
  return tags.join('\n');
}

function buildHtmlDocument({ html, css = '', background = 'transparent', libs = [], warnings = [] }) {
  const libHtml = buildLibTags(libs, warnings);
  const bgStyle = background === 'transparent' ? 'transparent' : background;
  const isFull = /^\s*(?:<!doctype\b|<html\b)/i.test(html);

  if (!isFull) {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
${libHtml}
<style>
html, body { margin: 0; padding: 0; background: ${bgStyle}; }
${css || ''}
</style>
</head>
<body>${html}</body>
</html>`;
  }

  let doc = html;
  const headInject = [
    libHtml,
    background && background !== 'transparent' ? `<style>html, body { background: ${bgStyle}; }</style>` : '',
  ].filter(Boolean).join('\n');

  if (headInject) {
    if (/<head\b[^>]*>/i.test(doc)) {
      doc = doc.replace(/<head\b[^>]*>/i, (m) => `${m}\n${headInject}`);
    } else if (/<html\b[^>]*>/i.test(doc)) {
      doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head>\n${headInject}\n</head>`);
    } else {
      doc = `<head>\n${headInject}\n</head>\n${doc}`;
    }
  }

  if (css) {
    const cssTag = `<style>${css}</style>`;
    if (/<\/head>/i.test(doc)) doc = doc.replace(/<\/head>/i, (m) => `${cssTag}\n${m}`);
    else if (/<body\b[^>]*>/i.test(doc)) doc = doc.replace(/<body\b[^>]*>/i, (m) => `${cssTag}\n${m}`);
    else doc = `${cssTag}\n${doc}`;
  }
  return doc;
}

function buildSvgDocument({ svg, width, height, background = 'transparent', libs = [], warnings = [] }) {
  const cleaned = String(svg)
    .replace(/^\s*<\?xml[^>]*\?>\s*/i, '')
    .replace(/^\s*<!DOCTYPE[^>]*>\s*/i, '');
  const libHtml = buildLibTags(libs, warnings);
  const bgStyle = background === 'transparent' ? 'transparent' : background;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
${libHtml}
<style>
html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: ${bgStyle}; }
</style>
</head>
<body>${cleaned}
<script>
(() => {
  const el = document.querySelector('svg');
  if (!el) return;
  if (!el.hasAttribute('viewBox')) {
    const aw = parseFloat(el.getAttribute('width') || '');
    const ah = parseFloat(el.getAttribute('height') || '');
    if (aw > 0 && ah > 0) {
      el.setAttribute('viewBox', '0 0 ' + aw + ' ' + ah);
    } else {
      try {
        const b = el.getBBox();
        if (b.width > 0 && b.height > 0) el.setAttribute('viewBox', b.x + ' ' + b.y + ' ' + b.width + ' ' + b.height);
      } catch {}
    }
  }
  el.setAttribute('width', ${JSON.stringify(String(width))});
  el.setAttribute('height', ${JSON.stringify(String(height))});
  el.style.display = 'block';
  el.style.width = '100%';
  el.style.height = '100%';
})();
</script>
</body>
</html>`;
}

// A scene error past the scene's last line is in the glue appended after it: the code did not end (a bracket, brace,
// parenthesis or quote left open), so say that rather than name a line the model never wrote.
export function explainSceneError(msg, code) {
  const m = /^Scene error at line (\d+): ([\s\S]*)$/.exec(String(msg || ''));
  if (!m || Number(m[1]) <= String(code || '').split('\n').length) return msg;
  return `Scene error at the end of your code: ${m[2]} (a bracket, brace, parenthesis or quote is probably not closed)`;
}

function installFetchFence(cdp, sessionId, { routes, assetsMap, consoleErrors }) {
  let loads = 0;
  let sceneError = null;

  const fulfill = (requestId, code, mime, body) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
    const headers = [
      { name: 'Content-Type', value: mime },
      { name: 'Access-Control-Allow-Origin', value: VIRTUAL_ORIGIN },
      { name: 'Cache-Control', value: 'no-store' },
    ];
    cdp.send('Fetch.fulfillRequest', {
      requestId,
      responseCode: code,
      responseHeaders: headers,
      body: buf.toString('base64'),
    }, sessionId).catch(() => {});
  };

  const off = cdp.on((m) => {
    if (m.sessionId !== sessionId) return;

    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      let u;
      try { u = new URL(request.url); } catch { u = null; }
      if (!u || u.origin !== VIRTUAL_ORIGIN) {
        cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId).catch(() => {});
        return;
      }

      const pathname = u.pathname;
      if (pathname === '/favicon.ico') {
        fulfill(requestId, 204, 'image/x-icon', Buffer.alloc(0));
        return;
      }

      if (routes.has(pathname)) {
        const entry = routes.get(pathname);
        const resolved = typeof entry === 'function' ? entry(u) : entry;
        if (!resolved) {
          fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Not Found');
          return;
        }
        fulfill(requestId, 200, resolved.mime, resolved.body);
        return;
      }

      if (pathname.startsWith('/assets/')) {
        let name = '';
        try { name = decodeURIComponent(pathname.slice('/assets/'.length)); } catch { name = ''; }
        const filePath = name && assetsMap.has(name) ? assetsMap.get(name) : null;
        if (!filePath) {
          fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Asset not found');
          return;
        }
        try {
          fulfill(requestId, 200, mimeForPath(filePath), fs.readFileSync(filePath));
        } catch {
          fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Asset unreadable');
        }
        return;
      }

      if (pathname.startsWith('/fonts/')) {
        let name = '';
        try { name = decodeURIComponent(pathname.slice('/fonts/'.length)); } catch { name = ''; }
        const f = findFont(name);
        if (f.error) { fulfill(requestId, 404, 'text/plain; charset=utf-8', f.error); return; }
        try { fulfill(requestId, 200, mimeForPath(f.file), fs.readFileSync(f.file)); } catch { fulfill(requestId, 404, 'text/plain; charset=utf-8', `The font "${name}" could not be read.`); }
        return;
      }

      if (pathname.startsWith('/vendor/')) {
        const filePath = resolveInside(VENDOR_DIR, pathname.slice('/vendor/'.length));
        if (!filePath) {
          fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Vendor file not found');
          return;
        }
        try { fulfill(requestId, 200, mimeForPath(filePath), fs.readFileSync(filePath)); }
        catch { fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Vendor file unreadable'); }
        return;
      }

      if (pathname === '/lib/gif.js') {
        try { fulfill(requestId, 200, 'application/javascript; charset=utf-8', fs.readFileSync(path.join(HERE, 'gif.js'))); }
        catch { fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Not Found'); }
        return;
      }
      if (pathname === '/lib/mp4-muxer.mjs') {
        try { fulfill(requestId, 200, 'application/javascript; charset=utf-8', fs.readFileSync(path.join(HERE, 'vendor', 'mp4-muxer.mjs'))); }
        catch { fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Not Found'); }
        return;
      }
      if (pathname === '/lib/webm-muxer.mjs') {
        try { fulfill(requestId, 200, 'application/javascript; charset=utf-8', fs.readFileSync(path.join(HERE, 'vendor', 'webm-muxer.mjs'))); }
        catch { fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Not Found'); }
        return;
      }

      if (pathname.startsWith('/page/')) {
        const filePath = resolveInside(PAGE_DIR, pathname.slice('/page/'.length));
        if (!filePath) {
          fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Page script not found');
          return;
        }
        try { fulfill(requestId, 200, mimeForPath(filePath), fs.readFileSync(filePath)); }
        catch { fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Page script unreadable'); }
        return;
      }

      fulfill(requestId, 404, 'text/plain; charset=utf-8', 'Not Found');
      return;
    }

    if (m.method === 'Page.loadEventFired') loads++;

    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      const desc = String(d.exception?.description || d.text || 'Uncaught exception').split('\n')[0];
      if (consoleErrors.length < 50) consoleErrors.push(desc);
      if (d.url && d.url.endsWith('/scene.js') && !sceneError) {
        sceneError = `Scene error at line ${(d.lineNumber ?? 0) + 1}: ${desc}`;
      }
    }

    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      const text = (m.params.args || []).map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 400);
      if (text && consoleErrors.length < 50) consoleErrors.push(text);
    }
  });

  return {
    off,
    getLoads: () => loads,
    getSceneError: () => sceneError,
  };
}

// Opening a page and closing it have a limit of their own. Both stood outside the time limit of a job, so a browser that had stopped
// answering held up that job for good, and every picture and video after it (GitHub's Mac, 2026-12-27).
const OPEN_PAGE_MS = 30_000;
const CLOSE_PAGE_MS = 5_000;
const openFencedPage = (cdp, opts) => withTimeout(openPage(cdp, opts), OPEN_PAGE_MS, 'Opening a page');
async function closePage(cdp, browserContextId) {
  let timer; const late = new Promise((r) => { timer = setTimeout(() => { cdp.stuck = true; r(); }, CLOSE_PAGE_MS); timer.unref?.(); }); // (enqueue then closes the whole browser)
  await Promise.race([cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}), late]); clearTimeout(timer);
}

async function openPage(cdp, { routes, assetsMap, consoleErrors, preScript = '' }) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);
  const fence = installFetchFence(cdp, sessionId, { routes, assetsMap, consoleErrors });

  try {
    await S('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await S('Page.enable');
    await S('Runtime.enable');
    await S('Runtime.addBinding', { name: '__comedyCanvasLost' });
    await S('Page.addScriptToEvaluateOnNewDocument', { source: WATCH_CANVASES });
    if (preScript) {
      await S('Page.addScriptToEvaluateOnNewDocument', { source: preScript });
    }
  } catch (err) {
    fence.off();
    await closePage(cdp, browserContextId);
    throw err;
  }

  return {
    browserContextId,
    targetId,
    sessionId,
    S,
    fence,
    dispose: async () => {
      fence.off();
      await closePage(cdp, browserContextId);
    },
  };
}

async function navigateAndWait(page, url, timeoutMs) {
  const before = page.fence.getLoads();
  const nav = await page.S('Page.navigate', { url });
  if (nav.errorText) {
    throw new Error(`Navigation failed for ${url}: ${nav.errorText}`);
  }
  const deadline = Date.now() + timeoutMs;
  while (page.fence.getLoads() === before) {
    if (Date.now() >= deadline) throw new Error(`Page load timed out after ${timeoutMs} ms`);
    await sleep(25);
  }
}

async function evalInPage(S, expression) {
  const res = await S('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (res.exceptionDetails) {
    const d = res.exceptionDetails;
    const msg = String(d.exception?.description || d.text || 'Page evaluation failed').split('\n')[0];
    throw new Error(msg);
  }
  return res.result?.value;
}

function withTimeout(promise, ms, label) {
  if (!ms || ms <= 0) return promise;
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, rej) => {
      timer = setTimeout(() => rej(new Error(`${label} timed out after ${ms} ms`)), ms);
      timer.unref?.();
    }),
  ]);
}

// The end of a video: the encoders hand over what they still hold (eight frames at most). That had no limit of its own, so encoders that had
// stopped answering with the graphics part of the browser took the whole minute of the job, and nothing tried it again (GitHub's Mac,
// 2027-01-02). A slow PC gets the time of 16 of its frames. A GIF is only put together here: the limit of the whole job is enough for it.
const FINISH_MS = 20_000;
const finishVideo = (S, expression, { format, began, frames }) => withTimeout(evalInPage(S, expression), format === 'gif' ? 0 : Math.max(FINISH_MS, ((Date.now() - began) / Math.max(1, frames)) * 16), 'Finishing the video');

function validateRenderImageOpts(opts) {
  const hasSvg = typeof opts.svg === 'string' && opts.svg.trim().length > 0;
  const hasHtml = typeof opts.html === 'string' && opts.html.trim().length > 0;
  if (hasSvg === hasHtml) {
    throw new Error('renderImage requires exactly one of svg or html.');
  }
  const width = Math.round(Number(opts.width ?? 1024));
  const height = Math.round(Number(opts.height ?? 1024));
  const scale = Number(opts.scale ?? 1);
  if (!Number.isFinite(width) || width < 1 || !Number.isFinite(height) || height < 1) {
    throw new Error('width and height must be positive integers.');
  }
  if (!Number.isFinite(scale) || scale <= 0 || scale > 8) {
    throw new Error('scale must be a positive number <= 8.');
  }
  const rawFormat = String(opts.format ?? 'png').toLowerCase();
  const format = rawFormat === 'jpg' ? 'jpeg' : rawFormat;
  if (format !== 'png' && format !== 'jpeg' && format !== 'webp') {
    throw new Error(`Unsupported format "${opts.format}". Expected png, jpeg, or webp.`);
  }
  const qNum = Number(opts.quality ?? 0.92);
  const quality = Math.max(0.01, Math.min(1, Number.isFinite(qNum) ? qNum : 0.92));
  return { ...opts, hasSvg, width, height, scale, format, quality };
}

const FONT_CHECK_HELPERS = `
  const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong', 'inherit', 'initial', 'unset', 'revert', 'revert-layer', '-apple-system', 'blinkmacsystemfont']);
  const loadedFaces = new Set();
  if (document.fonts) {
    for (const face of document.fonts) {
      if (face.status === 'loaded' && face.family) {
        loadedFaces.add(face.family.replace(/^(['"])(.*)\\1$/, '$2').trim().toLowerCase());
      }
    }
  }
  const probeCanvas = document.createElement('canvas');
  const probeCtx = probeCanvas.getContext('2d');
  const probeStr = 'mmmmmmmmmmlliWWWWWWWWWW1234567890!@#$%';
  probeCtx.font = '72px monospace';
  const wMono = probeCtx.measureText(probeStr).width;
  probeCtx.font = '72px serif';
  const wSerif = probeCtx.measureText(probeStr).width;
  const hasFont = (fam) => {
    const clean = String(fam || '').replace(/["\\\\]/g, '').trim();
    if (!clean) return true;
    if (loadedFaces.has(clean.toLowerCase())) return true;
    probeCtx.font = '72px "' + clean + '", monospace';
    if (Math.abs(probeCtx.measureText(probeStr).width - wMono) > 0.05) return true;
    probeCtx.font = '72px "' + clean + '", serif';
    return Math.abs(probeCtx.measureText(probeStr).width - wSerif) > 0.05;
  };
  const usedFonts = new Map();
  const trackFont = (fontFamily) => {
    const fams = String(fontFamily || '').split(',').map((s) => s.trim().replace(/^(['"])(.*)\\1$/, '$2').trim()).filter(Boolean);
    const first = fams.find((f) => !GENERIC.has(f.toLowerCase()));
    if (first && !usedFonts.has(first.toLowerCase())) usedFonts.set(first.toLowerCase(), first);
  };
  const resolveFonts = () => {
    const missingFonts = [];
    for (const fam of usedFonts.values()) {
      if (!hasFont(fam)) missingFonts.push(fam);
    }
    const availableFonts = missingFonts.length
      ? ${JSON.stringify(CANDIDATE_FONTS)}.filter((f) => hasFont(f))
      : [];
    return { missingFonts, availableFonts };
  };
`;

function svgDomCheckExpr(rawSvg) {
  return `(() => {
    try {
      ${FONT_CHECK_HELPERS}
      const raw = ${JSON.stringify(String(rawSvg || ''))};
      let parserError = '';
      try {
        const doc = new DOMParser().parseFromString(raw.replace(/^\\s+(?=<\\?xml)/i, ''), 'image/svg+xml');
        const pe = doc.querySelector('parsererror');
        if (pe) {
          const div = pe.querySelector('div')?.textContent?.trim();
          const lines = (div || pe.textContent || '').split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
          parserError = lines.find((l) => !/^this page contains/i.test(l) && !/^below is a rendering/i.test(l)) || lines[0] || 'malformed XML';
        }
      } catch {}

      const svg = document.querySelector('svg');
      const hasSvg = !!svg;
      const externalImages = [];
      for (const el of document.querySelectorAll('image, img')) {
        const u = (el.getAttribute('href') || el.getAttribute('xlink:href') || el.getAttribute('src') || '').trim();
        if (/^https?:\\/\\//i.test(u)) externalImages.push(u);
      }

      let viewBox = null;
      let preserveAspectRatio = '';
      const cutOffTexts = [];

      if (svg) {
        preserveAspectRatio = svg.getAttribute('preserveAspectRatio') || '';
        const vb = svg.viewBox?.baseVal;
        if (vb && vb.width > 0 && vb.height > 0) {
          viewBox = { x: vb.x, y: vb.y, width: vb.width, height: vb.height };
        }
        const sCtm = svg.getScreenCTM?.() || null;
        for (const el of svg.querySelectorAll('text, tspan')) {
          if (el.closest('defs, clipPath, mask, pattern, symbol, marker')) continue;
          const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
          if (!text) continue;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
          trackFont(cs.fontFamily);
          if (el.tagName.toLowerCase() !== 'text' || !viewBox || cutOffTexts.length >= 3) continue;
          try {
            const b = el.getBBox();
            if (!(b.width > 0 && b.height > 0)) continue;
            let xMin = b.x;
            let yMin = b.y;
            let xMax = b.x + b.width;
            let yMax = b.y + b.height;
            const eCtm = el.getScreenCTM?.() || null;
            if (sCtm && eCtm && typeof svg.createSVGPoint === 'function') {
              const m = sCtm.inverse().multiply(eCtm);
              const pts = [
                [b.x, b.y],
                [b.x + b.width, b.y],
                [b.x, b.y + b.height],
                [b.x + b.width, b.y + b.height],
              ];
              xMin = Infinity; yMin = Infinity; xMax = -Infinity; yMax = -Infinity;
              for (const [px, py] of pts) {
                const pt = svg.createSVGPoint();
                pt.x = px; pt.y = py;
                const tp = pt.matrixTransform(m);
                if (tp.x < xMin) xMin = tp.x;
                if (tp.x > xMax) xMax = tp.x;
                if (tp.y < yMin) yMin = tp.y;
                if (tp.y > yMax) yMax = tp.y;
              }
            }
            const tolX = viewBox.width * 0.01;
            const tolY = viewBox.height * 0.01;
            const edges = [];
            if (xMin < viewBox.x - tolX) edges.push('left');
            if (xMax > viewBox.x + viewBox.width + tolX) edges.push('right');
            if (yMin < viewBox.y - tolY) edges.push('top');
            if (yMax > viewBox.y + viewBox.height + tolY) edges.push('bottom');
            if (edges.length) cutOffTexts.push({ text, edges });
          } catch {}
        }
      }

      const { missingFonts, availableFonts } = resolveFonts();
      return { hasSvg, parserError, externalImages, viewBox, preserveAspectRatio, cutOffTexts, missingFonts, availableFonts };
    } catch {
      return null;
    }
  })()`;
}

function htmlDomCheckExpr(width, height) {
  return `(() => {
    try {
      ${FONT_CHECK_HELPERS}
      const w = ${width};
      const h = ${height};
      const docEl = document.documentElement;
      const scrollWidth = docEl?.scrollWidth || 0;
      const scrollHeight = docEl?.scrollHeight || 0;

      const failedImages = [];
      for (const img of document.querySelectorAll('img')) {
        if (img.complete && img.naturalWidth === 0) {
          failedImages.push(img.getAttribute('src') || img.src || '(no src)');
          if (failedImages.length >= 3) break;
        }
      }

      const inlineSvgs = [...document.querySelectorAll('svg')].map((s) => s.outerHTML);
      const cutOffTexts = [];
      const seenCutEls = new Set();

      if (document.body) {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        let node;
        while ((node = walker.nextNode())) {
          if (!node.nodeValue || !node.nodeValue.trim()) continue;
          const el = node.parentElement;
          if (!el || el.closest('script, style, title, noscript, template, defs, clipPath, mask, symbol, marker')) continue;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
          trackFont(cs.fontFamily);

          if (cutOffTexts.length >= 3 || seenCutEls.has(el)) continue;
          try {
            const elRect = el.getBoundingClientRect();
            if (elRect.width === 0 && elRect.height === 0) continue;
            if ((elRect.width <= 2 || elRect.height <= 2) && cs.overflow === 'hidden') continue;
            range.selectNodeContents(node);
            const r = range.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) continue;
            const clipX = cs.overflow === 'hidden' || cs.overflowX === 'hidden';
            const clipY = cs.overflow === 'hidden' || cs.overflowY === 'hidden';
            const left = clipX ? Math.max(r.left, elRect.left) : r.left;
            const right = clipX ? Math.min(r.right, elRect.right) : r.right;
            const top = clipY ? Math.max(r.top, elRect.top) : r.top;
            const bottom = clipY ? Math.min(r.bottom, elRect.bottom) : r.bottom;
            if (right <= left || bottom <= top) continue;
            const edges = [];
            if (left < -2) edges.push('left');
            if (right > w + 2) edges.push('right');
            if (top < -2) edges.push('top');
            if (bottom > h + 2) edges.push('bottom');
            if (edges.length) {
              seenCutEls.add(el);
              cutOffTexts.push({ text: el.textContent || node.nodeValue, edges });
            }
          } catch {}
        }
      }

      const { missingFonts, availableFonts } = resolveFonts();
      return { scrollWidth, scrollHeight, failedImages, inlineSvgs, cutOffTexts, missingFonts, availableFonts };
    } catch {
      return null;
    }
  })()`;
}

function sampleCanvasExpr({ maxSide = 128, fillWhite = false } = {}) {
  return `(() => {
    try {
      const src = document.getElementById('c');
      if (!src || !src.width || !src.height) return null;
      const sc = Math.min(1, ${maxSide} / Math.max(src.width, src.height));
      const sw = Math.max(1, Math.round(src.width * sc));
      const sh = Math.max(1, Math.round(src.height * sc));
      let cv = globalThis.__comedySampleCv;
      if (!cv) cv = globalThis.__comedySampleCv = document.createElement('canvas');
      if (cv.width !== sw || cv.height !== sh) { cv.width = sw; cv.height = sh; }
      const g = cv.getContext('2d', { willReadFrequently: true });
      ${fillWhite ? "g.fillStyle = '#ffffff'; g.fillRect(0, 0, sw, sh);" : 'g.clearRect(0, 0, sw, sh);'}
      g.drawImage(src, 0, 0, sw, sh);
      const d = g.getImageData(0, 0, sw, sh).data;
      let b64;
      if (typeof d.toBase64 === 'function') {
        b64 = d.toBase64();
      } else {
        let bin = '';
        for (let k = 0; k < d.length; k += 0x8000) {
          bin += String.fromCharCode.apply(null, d.subarray(k, k + 0x8000));
        }
        b64 = btoa(bin);
      }
      return { width: sw, height: sh, b64 };
    } catch {
      return null;
    }
  })()`;
}

function pickSampleIndices(frames) {
  if (frames <= 0) return [];
  if (frames === 1) return [0];
  const count = Math.min(9, frames);
  const out = [];
  for (let k = 0; k < count; k++) {
    const idx = Math.round((k * (frames - 1)) / (count - 1));
    if (out.length === 0 || out[out.length - 1] !== idx) out.push(idx);
  }
  return out;
}

function inlineSvgRefChecks(inlineSvgs = []) {
  if (!inlineSvgs.length) return { brokenRefs: [], duplicateIds: [] };
  const allIds = new Set();
  for (const s of inlineSvgs) {
    for (const m of String(s).matchAll(/(?<![\w:-])id\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const id = (m[1] ?? m[2] ?? '').trim();
      if (id) allIds.add(id);
    }
  }
  const brokenRefs = [];
  const duplicateIds = [];
  for (const s of inlineSvgs) {
    const r = analyzeSvgRefs(s, { externalIds: allIds });
    brokenRefs.push(...r.brokenRefs);
    duplicateIds.push(...r.duplicateIds);
  }
  return { brokenRefs: brokenRefs.slice(0, 4), duplicateIds: duplicateIds.slice(0, 3) };
}

async function runSvgChecks({ svg, domCheck, pngBytes, width, height, kind = 'svg' }) {
  const refs = (() => {
    try { return analyzeSvgRefs(svg); } catch { return { brokenRefs: [], duplicateIds: [] }; }
  })();
  const dom = (() => {
    try { return formatSvgDomProblems(domCheck, { width, height }); } catch { return { structural: [], layout: [] }; }
  })();
  const pixel = await (async () => {
    try {
      if (!pngBytes) return [];
      const img = await decodePng(pngBytes);
      return imageProblems(pixelStats(img), { kind });
    } catch {
      return [];
    }
  })();
  return finalizeChecks([
    ...dom.structural,
    ...refs.brokenRefs,
    ...pixel,
    ...dom.layout,
    ...refs.duplicateIds,
  ]);
}

async function runHtmlChecks({ domCheck, pngBytes, width, height, kind = 'html' }) {
  const dom = (() => {
    try { return formatHtmlDomProblems(domCheck, { width, height }); } catch { return { broken: [], layout: [] }; }
  })();
  const inline = (() => {
    try { return inlineSvgRefChecks(domCheck?.inlineSvgs); } catch { return { brokenRefs: [], duplicateIds: [] }; }
  })();
  const pixel = await (async () => {
    try {
      if (!pngBytes) return [];
      const img = await decodePng(pngBytes);
      return imageProblems(pixelStats(img), { kind });
    } catch {
      return [];
    }
  })();
  return finalizeChecks([
    ...dom.broken,
    ...inline.brokenRefs,
    ...pixel,
    ...dom.layout,
    ...inline.duplicateIds,
  ]);
}

async function capturePageImage(page, { docHtml, width, height, scale, background, format, quality, timeoutMs, domCheckExpr = '', needCheckPng = false }) {
  const mime = format === 'png' ? 'image/png' : format === 'jpeg' ? 'image/jpeg' : 'image/webp';
  await page.S('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });

  if (background === 'transparent') {
    if (format === 'jpeg') {
      await page.S('Emulation.setDefaultBackgroundColorOverride', { color: { r: 255, g: 255, b: 255, a: 1 } });
    } else {
      await page.S('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    }
  } else {
    await page.S('Emulation.setDefaultBackgroundColorOverride', {});
  }

  page.setDoc(docHtml);
  await navigateAndWait(page, `${VIRTUAL_ORIGIN}/index.html`, timeoutMs);

  await evalInPage(page.S, `((async () => {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const imgs = [...document.querySelectorAll('img')];
    await Promise.all(imgs.map((img) => {
      if (img.complete) return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
      return new Promise((res) => {
        img.addEventListener('load', res, { once: true });
        img.addEventListener('error', res, { once: true });
      });
    }));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return true;
  })())`);

  let domCheck = null;
  if (domCheckExpr) {
    try {
      domCheck = await evalInPage(page.S, domCheckExpr);
    } catch {
      domCheck = null;
    }
  }

  const shotParams = {
    format,
    clip: { x: 0, y: 0, width, height, scale: 1 },
    captureBeyondViewport: true,
  };
  if (format !== 'png') shotParams.quality = Math.round(quality * 100);
  const shot = await page.S('Page.captureScreenshot', shotParams);

  const outW = Math.round(width * scale);
  const outH = Math.round(height * scale);
  let checkPng = null;
  if (needCheckPng && outW * outH <= MAX_PIXEL_CHECK) {
    try {
      const checkScale = Math.min(1, 256 / Math.max(width, height));
      const checkShot = await page.S('Page.captureScreenshot', {
        format: 'png',
        clip: { x: 0, y: 0, width, height, scale: checkScale },
        captureBeyondViewport: true,
      });
      checkPng = Buffer.from(checkShot.data, 'base64');
    } catch {
      checkPng = null;
    }
  }

  return {
    bytes: Buffer.from(shot.data, 'base64'),
    mime,
    width: outW,
    height: outH,
    domCheck,
    checkPng,
  };
}

/**
 * Render SVG or HTML+CSS to a PNG, JPEG, or WebP buffer in an isolated virtual origin.
 */
export async function renderImage(opts = {}) {
  const cfg = validateRenderImageOpts(opts);
  const assetsMap = validateAssets(cfg.assets);
  const warnings = [];
  const consoleErrors = [];
  const timeoutMs = Number(cfg.timeoutMs ?? 30000);

  const docHtml = cfg.hasSvg
    ? buildSvgDocument({ svg: cfg.svg, width: cfg.width, height: cfg.height, background: cfg.background ?? 'transparent', libs: cfg.libs, warnings })
    : buildHtmlDocument({ html: cfg.html, css: cfg.css, background: cfg.background ?? 'transparent', libs: cfg.libs, warnings });

  return enqueue(cfg.signal, { warnings, consoleErrors }, async ({ cdp }) => {
    let currentDoc = docHtml;
    const routes = new Map([
      ['/index.html', () => ({ mime: 'text/html; charset=utf-8', body: currentDoc })],
    ]);
    const page = await openFencedPage(cdp, { routes, assetsMap, consoleErrors });
    page.setDoc = (html) => { currentDoc = html; };

    try {
      const domCheckExpr = cfg.hasSvg
        ? svgDomCheckExpr(cfg.svg)
        : htmlDomCheckExpr(cfg.width, cfg.height);
      const res = await withTimeout(capturePageImage(page, {
        docHtml,
        width: cfg.width,
        height: cfg.height,
        scale: cfg.scale,
        background: cfg.background ?? 'transparent',
        format: cfg.format,
        quality: cfg.quality,
        timeoutMs,
        domCheckExpr,
        needCheckPng: cfg.format !== 'png',
      }), timeoutMs, 'renderImage');

      let checks = [];
      try {
        const pngForCheck = res.width * res.height <= MAX_PIXEL_CHECK
          ? (cfg.format === 'png' ? res.bytes : res.checkPng)
          : null;
        checks = cfg.hasSvg
          ? await runSvgChecks({ svg: cfg.svg, domCheck: res.domCheck, pngBytes: pngForCheck, width: cfg.width, height: cfg.height, kind: 'svg' })
          : await runHtmlChecks({ domCheck: res.domCheck, pngBytes: pngForCheck, width: cfg.width, height: cfg.height, kind: 'html' });
      } catch {
        checks = [];
      }

      return {
        bytes: res.bytes,
        mime: res.mime,
        width: res.width,
        height: res.height,
        warnings,
        consoleErrors,
        checks,
      };
    } finally {
      await page.dispose();
    }
  });
}

/**
 * A picture of the user's cropped, turned, resized or in another format (lib/tools/editimage.js). It is drawn on a canvas
 * pixel for pixel, never scaled up by the screen, and turned the way the camera held it (EXIF).
 * plan(width, height): given the picture's real size, returns { sx, sy, sw, sh, turn, flipX, flipY, width, height }.
 */
// ---- in the picture page: several pictures in one, places made unrecognizable, words written on it
// All of each picture is seen: in a row they get the same height, in a column the same width, and a grid is rows that are equally wide.
const loadPictures = String.raw`async (n, o) => {
  const pics = []; for (let i = 0; i < n; i++) { const p = new Image(); p.src = '/assets/picture' + i; try { await p.decode(); } catch { return { bad: i }; } if (!p.naturalWidth) return { bad: i }; pics.push(p); }
  const done = (pic, width, height) => { window.pic = pic; window.size = { width, height }; return window.size; }; if (n === 1) return done(pics[0], pics[0].naturalWidth, pics[0].naturalHeight);
  const ratio = (p) => p.naturalWidth / p.naturalHeight; const per = o.layout === 'column' ? 1 : o.layout === 'grid' ? Math.ceil(Math.sqrt(n)) : n; const rows = []; for (let i = 0; i < n; i += per) rows.push(pics.slice(i, i + per)); const gap = o.gap;
  const sum = (r) => r.reduce((a, p) => a + ratio(p), 0); let wide = Math.max(...rows.map((r) => Math.min(...r.map((p) => p.naturalHeight)) * sum(r) + gap * (r.length - 1))); wide = Math.min(wide, 9000); const highs = (w) => rows.map((r) => (w - gap * (r.length - 1)) / sum(r)); const all = (w) => highs(w).reduce((a, b) => a + b, 0) + gap * (rows.length - 1);
  while (all(wide) > 12000 || wide * all(wide) > 90e6) wide *= 0.94; wide = Math.max(1, Math.round(wide)); const c = new OffscreenCanvas(wide, Math.max(1, Math.round(all(wide)))); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; if (gap && o.background !== 'transparent') { g.fillStyle = o.background || '#ffffff'; g.fillRect(0, 0, c.width, c.height); }
  let y = 0; highs(wide).forEach((h, k) => { let x = 0; for (const p of rows[k]) { const w = h * ratio(p); const X = Math.round(x), Y = Math.round(y), R = Math.round(x + w), B = k === rows.length - 1 ? c.height : Math.round(y + h); g.drawImage(p, X, Y, Math.max(1, (p === rows[k].at(-1) ? c.width : R) - X), Math.max(1, B - Y)); x += w + gap; } y += h + gap; });
  return done(c, c.width, c.height);
}`;
// Made unrecognizable, not only hard to see: seven fields across are what is left of it, and nothing brings back the rest. A blur alone can be undone.
const hideAreas = String.raw`(boxes, way) => {
  const { width, height } = window.size; const c = new OffscreenCanvas(width, height); const g = c.getContext('2d'); g.drawImage(window.pic, 0, 0, width, height);
  for (const b of boxes) {
    g.save(); g.beginPath(); if (b.round && way !== 'pixels') g.ellipse(b.x + b.width / 2, b.y + b.height / 2, b.width / 2, b.height / 2, 0, 0, 7); else g.rect(b.x, b.y, b.width, b.height); g.clip();
    if (way === 'black') { g.fillStyle = '#000'; g.fillRect(b.x, b.y, b.width, b.height); } else {
      const long = Math.max(b.width, b.height); const nx = Math.max(1, Math.round(7 * b.width / long)), ny = Math.max(1, Math.round(7 * b.height / long)); let from = c, x = b.x, y = b.y, w = b.width, h = b.height; // (halved step by step: the average of all of it, not some of its points)
      while (w / 2 > nx && h / 2 > ny) { const t = new OffscreenCanvas(Math.ceil(w / 2), Math.ceil(h / 2)); const k = t.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(from, x, y, w, h, 0, 0, t.width, t.height); from = t; x = 0; y = 0; w = t.width; h = t.height; }
      const few = new OffscreenCanvas(nx, ny); const k = few.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(from, x, y, w, h, 0, 0, nx, ny);
      if (way === 'pixels') { g.imageSmoothingEnabled = false; g.drawImage(few, b.x, b.y, b.width, b.height); g.imageSmoothingEnabled = true; } else { const soft = new OffscreenCanvas(nx * 8, ny * 8); const s = soft.getContext('2d'); s.imageSmoothingQuality = 'high'; s.filter = 'blur(4px)'; s.drawImage(few, 0, 0, nx * 8, ny * 8); g.imageSmoothingQuality = 'high'; g.drawImage(few, b.x, b.y, b.width, b.height); g.drawImage(soft, b.x, b.y, b.width, b.height); }
    }
    g.restore();
  }
  window.pic = c; return boxes.length;
}`;
// Words on the finished picture: as big as they fit, white with a dark edge when no color was named, so they can be read on everything.
const writeWords = String.raw`(c, t, scale) => {
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); const W = c.width, H = c.height; const font = (s) => '700 ' + s + 'px "Segoe UI", system-ui, -apple-system, "Noto Sans", "Noto Sans CJK SC", sans-serif'; const edge = Math.min(W, H) * 0.04; const room = W - edge * 2; const tall = H - edge * 2;
  const split = (s) => { g.font = font(s); const out = []; for (const para of t.text.split('\n')) { let cur = ''; for (const w of para.split(/(?<=\s)|(?<=[\u3000-\u9fff\uac00-\ud7af])/)) { if (cur && g.measureText((cur + w).trimEnd()).width > room) { out.push(cur.trimEnd()); cur = w; } else cur += w; } out.push(cur.trimEnd()); } return out; };
  g.font = font(100); const wide = t.size && t.size.part && t.size.n > 30 && !t.text.includes('\n') ? 100 * Math.min(room, W * t.size.n / 100) / Math.max(1, g.measureText(t.text).width) : 0; // ("80%" means the width: letters that high are never wanted)
  let s = wide || (t.size ? (t.size.part ? H * t.size.n / 100 : t.size.n * scale) : Math.min(W, H) * 0.11); let l = split(s); const over = () => l.some((x) => g.measureText(x).width > room) || l.length * s * 1.18 > (t.size ? tall : tall * 0.6); for (let i = 0; i < 60 && over(); i++) { s *= 0.94; l = split(s); }
  const lh = s * 1.18; const bw = Math.max(...l.map((x) => g.measureText(x).width)); const bh = lh * l.length; const a = t.at; const named = a.x === undefined; const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi)); const mid = (n, part, side) => (part ? n / 100 * side : n * scale);
  const left = named ? (a.h === 'left' ? edge : a.h === 'right' ? W - edge - bw : (W - bw) / 2) : clamp(mid(a.x, a.xp, W) - bw / 2, edge * 0.5, W - edge * 0.5 - bw); const top = named ? (a.v === 'top' ? edge : a.v === 'bottom' ? H - edge - bh : (H - bh) / 2) : clamp(mid(a.y, a.yp, H) - bh / 2, edge * 0.5, H - edge * 0.5 - bh);
  const side = named ? a.h : 'center'; g.textAlign = side; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; const x = side === 'left' ? left : side === 'right' ? left + bw : left + bw / 2;
  if (t.plate) { const p = s * 0.32; g.fillStyle = t.plate; g.beginPath(); g.roundRect(left - p * 1.2, top - p * 0.5, bw + p * 2.4, bh + p, p * 0.7); g.fill(); }
  const ink = t.color || (t.plate ? '' : '#ffffff'); g.fillStyle = ink || t.plate || '#ffffff'; const probe = new OffscreenCanvas(1, 1).getContext('2d'); probe.fillStyle = ink || t.plate; probe.fillRect(0, 0, 1, 1); const [r, gg, b] = probe.getImageData(0, 0, 1, 1).data; const light = (r * 299 + gg * 587 + b * 114) / 1000 > 140; if (!ink) g.fillStyle = light ? '#111111' : '#ffffff';
  const m = g.measureText('Hg'); const up = (lh - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent; l.forEach((line, i) => { const y = top + i * lh + up; if (!t.plate) { g.strokeStyle = light ? 'rgba(0,0,0,.82)' : 'rgba(255,255,255,.9)'; g.lineWidth = Math.max(1.5, s * 0.14); g.strokeText(line, x, y); } g.fillText(line, x, y); });
  return Math.round(s);
}`;

// files: one, or several that are put together first (layout: row, column or grid; all of each one is seen, nothing is cut). plan(width, height, look):
// what is done with it; look(most) gives the picture as PNG bytes, for finding a face or a word in it.
export async function editPicture({ file, files = [file], layout = 'row', gap = 0, plan, format = 'png', quality = 0.92, background = '', maxBytes = 0, timeoutMs = 60000, signal }) {
  const assetsMap = validateAssets(Object.fromEntries(files.map((f, i) => [`picture${i}`, f]))); const consoleErrors = [];
  return enqueue(signal, { consoleErrors }, async ({ cdp }) => {
    const page = await openFencedPage(cdp, { routes: new Map([['/index.html', () => ({ mime: 'text/html; charset=utf-8', body: '<!doctype html><body></body>' })]]), assetsMap, consoleErrors });
    try {
      return await withTimeout((async () => {
        await navigateAndWait(page, `${VIRTUAL_ORIGIN}/index.html`, timeoutMs);
        const size = await evalInPage(page.S, `(${loadPictures})(${files.length}, ${JSON.stringify({ layout, gap, background })})`);
        if (size.bad !== undefined) throw new Error(files.length > 1 ? `The browser can't open picture ${size.bad + 1} (${path.basename(files[size.bad])}).` : 'The browser can\'t open this picture.');
        const PART = 6_000_000; // (a big picture comes back in parts: one long answer would close the connection)
        const fetchPart = async (name, total) => { const parts = []; for (let at = 0; at < total; at += PART) parts.push(Buffer.from(await evalInPage(page.S, `(() => { const a = window.out.${name}.subarray(${at}, ${at + PART}); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); })()`), 'base64')); return Buffer.concat(parts); };
        const look = async (most) => { const r = await evalInPage(page.S, `(async (most) => { const k = Math.min(1, most / Math.max(window.size.width, window.size.height)); const c = new OffscreenCanvas(Math.max(1, Math.round(window.size.width * k)), Math.max(1, Math.round(window.size.height * k))); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(window.pic, 0, 0, c.width, c.height); (window.out ||= {}).seen = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); return { width: c.width, height: c.height, length: window.out.seen.length }; })(${Number(most) || 3000})`); return { width: r.width, height: r.height, png: await fetchPart('seen', r.length) }; };
        const p = await plan(size.width, size.height, look); if (p.hide?.length) await evalInPage(page.S, `(${hideAreas})(${JSON.stringify(p.hide)}, ${JSON.stringify(p.hideWith || 'blur')})`);
        const done = await evalInPage(page.S, `(async (p, o) => {
          const draw = (w, h) => {
            // Halved step by step when it gets much smaller: one big jump leaves jagged edges.
            const turned = p.turn % 180 !== 0; const rad = p.turn * Math.PI / 180; const square = p.turn % 90 === 0;
            const full = square ? { w: turned ? p.sh : p.sw, h: turned ? p.sw : p.sh } : { w: Math.abs(p.sw * Math.cos(rad)) + Math.abs(p.sh * Math.sin(rad)), h: Math.abs(p.sw * Math.sin(rad)) + Math.abs(p.sh * Math.cos(rad)) };
            const up = Math.max(1, Math.min(w / full.w, h / full.h)); // (made bigger in one go: a drawing, .svg, stays sharp)
            let cw = Math.max(1, Math.round(full.w * up)), ch = Math.max(1, Math.round(full.h * up));
            let c = new OffscreenCanvas(cw, ch); let g = c.getContext('2d');
            const fill = (x) => { if (o.background) { x.fillStyle = o.background; x.fillRect(0, 0, x.canvas.width, x.canvas.height); } }; fill(g);
            g.imageSmoothingQuality = 'high'; g.translate(cw / 2, ch / 2); g.scale(p.flipX ? -1 : 1, p.flipY ? -1 : 1); g.rotate(rad); g.scale(up, up); g.drawImage(window.pic, p.sx, p.sy, p.sw, p.sh, -p.sw / 2, -p.sh / 2, p.sw, p.sh);
            let from = { x: 0, y: 0, w: cw, h: ch };
            if (p.cover) { const k = Math.max(w / cw, h / ch); from.w = w / k; from.h = h / k; from.x = (cw - from.w) / 2; from.y = (ch - from.h) / 2; }
            while (from.w / 2 > w && from.h / 2 > h) { const n = new OffscreenCanvas(Math.round(from.w / 2), Math.round(from.h / 2)); const x = n.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, from.x, from.y, from.w, from.h, 0, 0, n.width, n.height); c = n; from = { x: 0, y: 0, w: n.width, h: n.height }; }
            if (c.width === w && c.height === h && !from.x && !from.y) return c;
            const out = new OffscreenCanvas(w, h); const x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, from.x, from.y, from.w, from.h, 0, 0, w, h); return out;
          };
          const save = (c, q) => c.convertToBlob({ type: 'image/' + o.format, quality: q }); const words = ${writeWords}; const made = draw; const sizes = []; const withWords = (w, h) => { const c = made(w, h); for (const t of p.texts || []) sizes.push(words(c, t, w / p.width)); return c; };
          let w = p.width, h = p.height, c = withWords(w, h), q = o.quality, b = await save(c, q);
          // A size limit: first less quality, then fewer pixels.
          for (let i = 0; o.maxBytes && b.size > o.maxBytes && i < 24; i++) {
            if (o.format !== 'png' && q > 0.45) q -= 0.08; else { const k = Math.max(0.5, Math.min(0.9, Math.sqrt(o.maxBytes / b.size))); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k)); c = withWords(w, h); }
            b = await save(c, q);
          }
          if (b.type !== 'image/' + o.format) throw new Error('This browser cannot save ' + o.format + ' pictures.');
          const k = Math.min(1, 1024 / Math.max(w, h)); let look = c; if (k < 1) { look = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))); const x = look.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, look.width, look.height); }
          window.out = { ...(window.out || {}), file: new Uint8Array(await b.arrayBuffer()), look: new Uint8Array(await (await look.convertToBlob({ type: 'image/png' })).arrayBuffer()) };
          return { width: w, height: h, quality: q, file: b.size, look: window.out.look.length, letters: sizes.slice(-(p.texts || []).length || undefined) };
        })(${JSON.stringify(p)}, ${JSON.stringify({ format, quality, background, maxBytes })})`);
        return { from: size, width: done.width, height: done.height, quality: done.quality, letters: done.letters, bytes: await fetchPart('file', done.file), look: await fetchPart('look', done.look) };
      })(), timeoutMs, 'The picture');
    } finally { await page.dispose(); }
  });
}

/**
 * Render each icon size independently for crisp small-size rasterization and pack an .ico.
 */
export async function renderIcon(opts = {}) {
  const hasSvg = typeof opts.svg === 'string' && opts.svg.trim().length > 0;
  const hasHtml = typeof opts.html === 'string' && opts.html.trim().length > 0;
  if (hasSvg === hasHtml) {
    throw new Error('renderIcon requires exactly one of svg or html.');
  }
  const sizes = Array.isArray(opts.sizes) && opts.sizes.length > 0
    ? opts.sizes.map((n) => Math.round(Number(n)))
    : [16, 24, 32, 48, 64, 128, 256];
  for (const s of sizes) {
    if (!Number.isInteger(s) || s < 1 || s > 256) {
      throw new Error(`Invalid icon size ${s}: ICO sizes must be integers 1..256.`);
    }
  }

  const background = opts.background ?? 'transparent';
  const assetsMap = validateAssets(opts.assets);
  const warnings = [];
  const consoleErrors = [];
  const timeoutMs = Number(opts.timeoutMs ?? 30000);

  return enqueue(opts.signal, { warnings, consoleErrors }, async ({ cdp }) => {
    let currentDoc = '';
    const routes = new Map([
      ['/index.html', () => ({ mime: 'text/html; charset=utf-8', body: currentDoc })],
    ]);
    const page = await openFencedPage(cdp, { routes, assetsMap, consoleErrors });
    page.setDoc = (html) => { currentDoc = html; };

    const pngs = [];
    const maxSize = Math.max(...sizes);
    let heroDomCheck = null;
    let checkedHero = false;
    try {
      await withTimeout((async () => {
        for (const size of sizes) {
          const isHero = !checkedHero && size === maxSize;
          if (isHero) checkedHero = true;
          const docHtml = hasSvg
            ? buildSvgDocument({ svg: opts.svg, width: size, height: size, background, libs: opts.libs, warnings })
            : buildHtmlDocument({ html: opts.html, css: opts.css, background, libs: opts.libs, warnings });
          const img = await capturePageImage(page, {
            docHtml,
            width: size,
            height: size,
            scale: 1,
            background,
            format: 'png',
            quality: 1,
            timeoutMs,
            domCheckExpr: isHero ? (hasSvg ? svgDomCheckExpr(opts.svg) : htmlDomCheckExpr(size, size)) : '',
          });
          if (isHero) heroDomCheck = img.domCheck;
          pngs.push({ size, bytes: img.bytes });
        }
      })(), timeoutMs * sizes.length, 'renderIcon');

      const ico = encodeIco(pngs.map((p) => ({ size: p.size, png: p.bytes })));
      let checks = [];
      try {
        const big = pngs.reduce((a, p) => (p.size > a.size ? p : a), pngs[0]);
        const pngForCheck = big && big.size * big.size <= MAX_PIXEL_CHECK ? big.bytes : null;
        checks = hasSvg
          ? await runSvgChecks({ svg: opts.svg, domCheck: heroDomCheck, pngBytes: pngForCheck, width: maxSize, height: maxSize, kind: 'icon' })
          : await runHtmlChecks({ domCheck: heroDomCheck, pngBytes: pngForCheck, width: maxSize, height: maxSize, kind: 'icon' });
      } catch {
        checks = [];
      }
      return { ico, pngs, warnings, consoleErrors, checks };
    } finally {
      await page.dispose();
    }
  });
}

function prepareAudioChunks(audio, duration) {
  if (!audio) return { hasAudio: false, audioChunks: 0, audioLength: 0, chunkBuffers: [] };
  const leftIn = audio.left;
  const rightIn = audio.right || audio.left;
  const srcRate = Number(audio.sampleRate || 48000);
  if (!leftIn || typeof leftIn.length !== 'number' || !Number.isFinite(srcRate) || srcRate <= 0) {
    throw new Error('audio must have { left: Float32Array, right?: Float32Array, sampleRate }.');
  }

  const targetRate = 48000;
  const targetLen = Math.max(1, Math.round(duration * targetRate));
  const out = new Float32Array(targetLen * 2);
  const srcLen = leftIn.length;

  if (srcRate === targetRate) {
    const copyLen = Math.min(srcLen, targetLen);
    for (let i = 0; i < copyLen; i++) {
      out[i] = leftIn[i];
      out[targetLen + i] = rightIn[i] ?? leftIn[i];
    }
  } else {
    const ratio = srcRate / targetRate;
    for (let i = 0; i < targetLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      if (idx >= srcLen) break;
      const frac = pos - idx;
      const next = idx + 1 < srcLen ? idx + 1 : idx;
      out[i] = leftIn[idx] * (1 - frac) + leftIn[next] * frac;
      const r0 = rightIn[idx] ?? leftIn[idx];
      const r1 = rightIn[next] ?? leftIn[next];
      out[targetLen + i] = r0 * (1 - frac) + r1 * frac;
    }
  }

  const raw = Buffer.from(out.buffer, out.byteOffset, out.byteLength);
  const chunkBuffers = [];
  for (let off = 0; off < raw.length; off += AUDIO_CHUNK_BYTES) {
    chunkBuffers.push(raw.subarray(off, Math.min(raw.length, off + AUDIO_CHUNK_BYTES)));
  }
  return { hasAudio: true, audioChunks: chunkBuffers.length, audioLength: targetLen, chunkBuffers };
}

async function readPageOutputBuffer(S, id, totalLength) {
  const chunks = [];
  for (let off = 0; off < totalLength; off += READ_CHUNK_BYTES) {
    const len = Math.min(READ_CHUNK_BYTES, totalLength - off);
    const b64 = await evalInPage(S, `__comedyReadChunk(${id}, ${off}, ${len})`);
    chunks.push(Buffer.from(b64, 'base64'));
  }
  return Buffer.concat(chunks);
}

function buildCanvasVideoHtml({ width, height, libs, warnings }) {
  const libHtml = buildLibTags(libs, warnings);
  // Seed Math.random before /scene.js runs so top-level scene code is also deterministic.
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
${libHtml}
<style>html, body { margin: 0; padding: 0; overflow: hidden; background: transparent; }</style>
<script>
(() => {
  let s = 0x12345678;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
</script>
</head>
<body>
<canvas id="c" width="${width}" height="${height}"></canvas>
<script src="/scene.js"></script>
<script type="module" src="/page/canvas-runner.js"></script>
</body>
</html>`;
}

function buildHtmlEncoderShell() {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script type="module" src="/page/html-encoder.js"></script>
</body>
</html>`;
}

function validateRenderVideoOpts(opts) {
  const mode = String(opts.mode ?? 'canvas');
  if (mode !== 'canvas' && mode !== 'html') {
    throw new Error(`Unsupported video mode "${mode}". Expected "canvas" or "html".`);
  }
  if (mode === 'canvas' && (typeof opts.code !== 'string' || !opts.code.trim())) {
    throw new Error('renderVideo in "canvas" mode requires a non-empty code string.');
  }
  if (mode === 'html' && (typeof opts.html !== 'string' || !opts.html.trim())) {
    throw new Error('renderVideo in "html" mode requires a non-empty html string.');
  }

  let width = Math.round(Number(opts.width ?? 1280));
  let height = Math.round(Number(opts.height ?? 720));
  const fps = Number(opts.fps ?? 30);
  const duration = Number(opts.duration ?? 5);

  if (!Number.isFinite(width) || width < 2 || !Number.isFinite(height) || height < 2) {
    throw new Error('Video width and height must be >= 2.');
  }
  if (width > 3840 || height > 2160) {
    throw new Error(`Video dimensions ${width}x${height} exceed the 3840x2160 limit.`);
  }
  if (!Number.isFinite(fps) || fps <= 0 || fps > 60) {
    throw new Error(`Video fps (${fps}) must be > 0 and <= 60.`);
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > 120) {
    throw new Error(`Video duration (${duration}s) must be > 0 and <= 120s.`);
  }

  const frames = Math.max(1, Math.round(duration * fps));
  if (frames > 7200) {
    throw new Error(`Total frame count (${frames}) exceeds the 7200-frame limit.`);
  }

  const format = String(opts.format ?? 'mp4').toLowerCase();
  if (format !== 'mp4' && format !== 'webm' && format !== 'gif') {
    throw new Error(`Unsupported video format "${opts.format}". Expected mp4, webm, or gif.`);
  }

  const warnings = [];
  if (format === 'mp4') {
    if (width % 2 !== 0) { width += 1; warnings.push(`Rounded odd width up to ${width} for H.264.`); }
    if (height % 2 !== 0) { height += 1; warnings.push(`Rounded odd height up to ${height} for H.264.`); }
  }

  const videoBitrate = Number(opts.videoBitrate) > 0
    ? Number(opts.videoBitrate)
    : Math.max(800_000, Math.min(20_000_000, Math.round(width * height * fps * 0.15)));

  return { ...opts, mode, width, height, fps, duration, frames, format, videoBitrate, warnings };
}

/**
 * Render motion graphics (canvas JS or virtual-clock HTML/CSS/SVG) to MP4, WebM, or GIF
 * with optional stereo audio, poster PNG, and 3x3 contact sheet PNG.
 */
export async function renderVideo(opts = {}) {
  if (String(opts.mode ?? 'canvas') === 'canvas' && wantsFilm(opts.code)) return renderFilm({ ...opts, kind: '2d' });
  const cfg = validateRenderVideoOpts(opts);
  const assetsMap = validateAssets(cfg.assets);
  const audioInfo = prepareAudioChunks(cfg.audio, cfg.duration);
  const warnings = [...cfg.warnings];
  const consoleErrors = [];
  const totalTimeoutMs = Math.max(60_000, cfg.frames * 1500 + 30_000);

  return enqueue(cfg.signal, { warnings, consoleErrors }, async ({ cdp }) => {
    const pagesToDispose = [];
    let aborted = false;

    const onAbort = () => {
      aborted = true;
      for (const p of pagesToDispose) p.dispose().catch(() => {});
    };
    cfg.signal?.addEventListener('abort', onAbort, { once: true });

    const checkAbort = () => {
      if (aborted || cfg.signal?.aborted) throw abortError();
    };

    try {
      return await withTimeout((async () => {
        const audioRoutes = audioInfo.chunkBuffers.map((buf, idx) => [
          `/__audio/${idx}`,
          { mime: 'application/octet-stream', body: buf },
        ]);

        const encodeCfg = {
          width: cfg.width,
          height: cfg.height,
          fps: cfg.fps,
          duration: cfg.duration,
          frames: cfg.frames,
          format: cfg.format,
          videoBitrate: cfg.videoBitrate,
          audioBitrate: 192000,
          hasAudio: audioInfo.hasAudio,
          audioChunks: audioInfo.audioChunks,
          audioLength: audioInfo.audioLength,
        };

        if (cfg.mode === 'canvas') {
          const canvasHtml = buildCanvasVideoHtml({ width: cfg.width, height: cfg.height, libs: cfg.libs, warnings });
          // Preserve exact line 1 = line 1 of user code so error line numbers match verbatim.
          const sceneSource = `${cfg.code}\n;globalThis.__comedyScene = { draw: typeof draw === 'function' ? draw : null, setup: typeof setup === 'function' ? setup : null, CONTEXT: typeof CONTEXT !== 'undefined' ? CONTEXT : '2d' };\n`;

          const routes = new Map([
            ['/index.html', { mime: 'text/html; charset=utf-8', body: canvasHtml }],
            ['/scene.js', { mime: 'application/javascript; charset=utf-8', body: sceneSource }],
            ...audioRoutes,
          ]);

          const page = await openFencedPage(cdp, { routes, assetsMap, consoleErrors });
          pagesToDispose.push(page);

          await page.S('Emulation.setDeviceMetricsOverride', {
            width: cfg.width,
            height: cfg.height,
            deviceScaleFactor: 1,
            mobile: false,
          });
          await navigateAndWait(page, `${VIRTUAL_ORIGIN}/index.html`, 30_000);
          checkAbort();

          const loadErr = page.fence.getSceneError();
          if (loadErr) throw new Error(explainSceneError(loadErr, cfg.code));

          cfg.onProgress?.({ frame: 0, frames: cfg.frames, phase: 'init' });
          await withTimeout(
            evalInPage(page.S, `__comedyCanvasInit(${JSON.stringify(encodeCfg)})`),
            START_TIMEOUT_MS,
            'Scene setup',
          );

          const sampleSet = new Set(pickSampleIndices(cfg.frames));
          const sampledFrames = []; const began = Date.now();
          for (let i = 0; i < cfg.frames; i++) {
            checkAbort();
            const takeSample = sampleSet.has(i);
            const expr = takeSample
              ? `(async () => { await __comedyCanvasStep(${i}); return ${sampleCanvasExpr({ maxSide: 128 })}; })()`
              : `__comedyCanvasStep(${i})`;
            const stepRes = await withTimeout(
              evalInPage(page.S, expr),
              PER_FRAME_TIMEOUT_MS,
              `Scene frame ${i}`,
            );
            if (takeSample && stepRes && stepRes.b64) {
              sampledFrames.push({
                width: stepRes.width,
                height: stepRes.height,
                data: Buffer.from(stepRes.b64, 'base64'),
                channels: 4,
              });
            }
            cfg.onProgress?.({ frame: i + 1, frames: cfg.frames, phase: 'encode' });
          }

          checkAbort();
          cfg.onProgress?.({ frame: cfg.frames, frames: cfg.frames, phase: 'finalize' });
          const summary = await finishVideo(page.S, '__comedyCanvasFinish()', { format: cfg.format, began, frames: cfg.frames });
          const bytes = await readPageOutputBuffer(page.S, summary.video.id, summary.video.length);
          const poster = await readPageOutputBuffer(page.S, summary.poster.id, summary.poster.length);
          const sheet = await readPageOutputBuffer(page.S, summary.sheet.id, summary.sheet.length);

          let checks = [];
          try {
            checks = finalizeChecks(frameProblems(sampledFrames, { duration: cfg.duration, kind: '2d' }));
          } catch {
            checks = [];
          }

          return {
            bytes,
            ext: summary.ext,
            mime: summary.mime,
            videoCodec: summary.videoCodec,
            audioCodec: summary.audioCodec,
            frames: cfg.frames,
            duration: cfg.duration,
            width: cfg.width,
            height: cfg.height,
            poster,
            sheet,
            warnings: [...warnings, ...(summary.warnings || [])],
            consoleErrors,
            checks,
          };
        }

        // HTML mode: scene page runs under the virtual clock while a separate encoder page runs WebCodecs.
        const docHtml = buildHtmlDocument({
          html: cfg.html,
          css: cfg.css,
          background: cfg.background ?? 'transparent',
          libs: cfg.libs,
          warnings,
        });
        const clockSource = fs.readFileSync(path.join(PAGE_DIR, 'clock.js'), 'utf8');
        const sceneRoutes = new Map([
          ['/index.html', { mime: 'text/html; charset=utf-8', body: docHtml }],
        ]);
        const encRoutes = new Map([
          ['/encoder.html', { mime: 'text/html; charset=utf-8', body: buildHtmlEncoderShell() }],
          ...audioRoutes,
        ]);

        const scenePage = await openFencedPage(cdp, { routes: sceneRoutes, assetsMap, consoleErrors, preScript: clockSource });
        pagesToDispose.push(scenePage);
        const encPage = await openFencedPage(cdp, { routes: encRoutes, assetsMap, consoleErrors });
        pagesToDispose.push(encPage);

        await scenePage.S('Emulation.setDeviceMetricsOverride', {
          width: cfg.width,
          height: cfg.height,
          deviceScaleFactor: 1,
          mobile: false,
        });

        await Promise.all([
          navigateAndWait(scenePage, `${VIRTUAL_ORIGIN}/index.html`, 30_000),
          navigateAndWait(encPage, `${VIRTUAL_ORIGIN}/encoder.html`, 30_000),
        ]);
        checkAbort();

        // Wait for fonts and images on the scene page without invoking rAF (which is virtualized).
        await evalInPage(scenePage.S, `((async () => {
          if (document.fonts && document.fonts.ready) await document.fonts.ready;
          const imgs = [...document.querySelectorAll('img')];
          await Promise.all(imgs.map((img) => {
            if (img.complete) return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
            return new Promise((res) => {
              img.addEventListener('load', res, { once: true });
              img.addEventListener('error', res, { once: true });
            });
          }));
          window.__comedyClock?.syncAnimations(0);
          return true;
        })())`);

        cfg.onProgress?.({ frame: 0, frames: cfg.frames, phase: 'init' });
        await withTimeout(
          evalInPage(encPage.S, `__comedyHtmlEncoderInit(${JSON.stringify(encodeCfg)})`),
          START_TIMEOUT_MS,
          'HTML encoder init',
        );

        const sampleSet = new Set(pickSampleIndices(cfg.frames));
        const sampledFrames = []; const began = Date.now();
        const checkScale = Math.min(1, 128 / Math.max(cfg.width, cfg.height));
        for (let i = 0; i < cfg.frames; i++) {
          checkAbort();
          const t = i / cfg.fps;
          await withTimeout(
            evalInPage(scenePage.S, `window.__comedyClock.advanceFrame(${t})`),
            PER_FRAME_TIMEOUT_MS,
            `HTML frame ${i}`,
          );
          const shot = await withTimeout(
            scenePage.S('Page.captureScreenshot', {
              format: 'jpeg',
              quality: 92,
              clip: { x: 0, y: 0, width: cfg.width, height: cfg.height, scale: 1 },
              captureBeyondViewport: true,
            }),
            PER_FRAME_TIMEOUT_MS,
            `HTML screenshot ${i}`,
          );
          if (sampleSet.has(i)) {
            try {
              const checkShot = await withTimeout(
                scenePage.S('Page.captureScreenshot', {
                  format: 'png',
                  clip: { x: 0, y: 0, width: cfg.width, height: cfg.height, scale: checkScale },
                  captureBeyondViewport: true,
                }),
                PER_FRAME_TIMEOUT_MS,
                `HTML check screenshot ${i}`,
              );
              sampledFrames.push(await decodePng(Buffer.from(checkShot.data, 'base64')));
            } catch { /* skip broken check frame */ }
          }
          await withTimeout(
            evalInPage(encPage.S, `__comedyHtmlEncoderPush(${i}, ${JSON.stringify(shot.data)})`),
            PER_FRAME_TIMEOUT_MS,
            `HTML encode ${i}`,
          );
          cfg.onProgress?.({ frame: i + 1, frames: cfg.frames, phase: 'encode' });
        }

        checkAbort();
        cfg.onProgress?.({ frame: cfg.frames, frames: cfg.frames, phase: 'finalize' });
        const summary = await finishVideo(encPage.S, '__comedyHtmlEncoderFinish()', { format: cfg.format, began, frames: cfg.frames });
        const bytes = await readPageOutputBuffer(encPage.S, summary.video.id, summary.video.length);
        const poster = await readPageOutputBuffer(encPage.S, summary.poster.id, summary.poster.length);
        const sheet = await readPageOutputBuffer(encPage.S, summary.sheet.id, summary.sheet.length);

        let checks = [];
        try {
          checks = finalizeChecks(frameProblems(sampledFrames, { duration: cfg.duration, kind: 'html' }));
        } catch {
          checks = [];
        }

        return {
          bytes,
          ext: summary.ext,
          mime: summary.mime,
          videoCodec: summary.videoCodec,
          audioCodec: summary.audioCodec,
          frames: cfg.frames,
          duration: cfg.duration,
          width: cfg.width,
          height: cfg.height,
          poster,
          sheet,
          warnings: [...warnings, ...(summary.warnings || [])],
          consoleErrors,
          checks,
        };
      })(), totalTimeoutMs, 'renderVideo');
    } finally {
      cfg.signal?.removeEventListener('abort', onAbort);
      await Promise.all(pagesToDispose.map((p) => p.dispose()));
    }
  });
}

// ---- Films: scenes (2D canvas or 3D) with transitions, effects and a camera rig (lib/media/page/film)

// Code that needs the film runner: a list of scenes, effects, or the camera rig.
export function wantsFilm(code) {
  if (typeof code !== 'string') return false;
  return /\b(?:const|let|var)\s+(?:scenes|effects)\s*=/.test(code) || /\brig\s*\.\s*(?:move|shake|punch|handheld|follow|set|blur|cover|edges)\b/.test(code) || /\bmotion_blur\s*=/.test(code);
}

function buildFilmHtml({ width, height, libs = [], warnings = [] }) {
  const libHtml = buildLibTags(libs.filter((l) => !/^three(js|\.min\.js)?$/i.test(String(l))), warnings);
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
${libHtml}
<style>html, body { margin: 0; padding: 0; overflow: hidden; background: #000; }</style>
<script>
(() => {
  let s = 0x12345678;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
</script>
<script src="/vendor/three.min.js"></script>
</head>
<body>
<canvas id="c" width="${width}" height="${height}"></canvas>
<script src="/scene.js"></script>
<script type="module" src="/page/film/runner.js"></script>
</body>
</html>`;
}

const FILM_FRAME_TIMEOUT_MS = 30_000; // a frame may draw two 3D scenes, each several times for motion blur

/**
 * Render a film: const scenes = [...] (2D draw or 3D setup/update, transitions between them), const effects = [...],
 * and info.rig (the camera) in any scene. kind '2d' (create_video) or '3d' (create_3d) is what a scene without a
 * kind is. The scenes decide the length; audioFor(duration) makes the soundtrack for it (else audio is fitted).
 */
export async function renderFilm(opts = {}) {
  const kind = opts.kind === '3d' ? '3d' : '2d';
  const v = validateRenderVideoOpts({ ...opts, mode: 'canvas' });
  const assetsMap = validateAssets(opts.assets);
  const warnings = [...v.warnings];
  const consoleErrors = [];
  const html = buildFilmHtml({ width: v.width, height: v.height, libs: opts.libs || [], warnings });
  // Line 1 of scene.js is line 1 of the code, so error line numbers match.
  const glue = ';globalThis.__comedyFilm = { scenes: typeof scenes !== \'undefined\' ? scenes : null, effects: typeof effects !== \'undefined\' ? effects : null, setup: typeof setup === \'function\' ? setup : null, draw: typeof draw === \'function\' ? draw : null, update: typeof update === \'function\' ? update : typeof animate === \'function\' ? animate : null, CONTEXT: typeof CONTEXT !== \'undefined\' ? CONTEXT : \'2d\', motion_blur: typeof motion_blur !== \'undefined\' ? motion_blur : null };';
  const sceneSource = `${opts.code}\n${glue}\n`;
  return enqueue(opts.signal, { warnings, consoleErrors }, async ({ cdp }) => {
    let page = null;
    const onAbort = () => { page?.dispose().catch(() => {}); };
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    const checkAbort = () => { if (opts.signal?.aborted) throw abortError(); };
    try {
      const routes = new Map([
        ['/index.html', { mime: 'text/html; charset=utf-8', body: html }],
        ['/scene.js', { mime: 'application/javascript; charset=utf-8', body: sceneSource }],
      ]);
      page = await openFencedPage(cdp, { routes, assetsMap, consoleErrors });
      await page.S('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: 1, mobile: false });
      await navigateAndWait(page, `${VIRTUAL_ORIGIN}/index.html`, 30_000);
      checkAbort();
      const loadErr = page.fence.getSceneError();
      if (loadErr) throw new Error(explainSceneError(loadErr, opts.code));
      const checkAt = [].concat(opts.checkAt ?? []).map(Number).filter(Number.isFinite).slice(0, 7);
      const base = { kind, width: v.width, height: v.height, fps: v.fps, duration: v.duration, durationGiven: opts.durationGiven !== false, background: opts.background || '', assets: [...assetsMap.keys()], checkAt };
      const planned = await withTimeout(evalInPage(page.S, `__filmPlan(${JSON.stringify(base)})`), 30_000, 'Planning the scenes');
      const { duration, frames } = planned;
      // the soundtrack, made for the length the scenes add up to
      let audio = opts.audio || null;
      if (opts.audioFor && Math.abs(duration - v.duration) > 1e-3) audio = await opts.audioFor(duration);
      const audioInfo = prepareAudioChunks(audio, duration);
      audioInfo.chunkBuffers.forEach((buf, idx) => routes.set(`/__audio/${idx}`, { mime: 'application/octet-stream', body: buf }));
      const videoBitrate = Number(opts.videoBitrate) > 0 ? Number(opts.videoBitrate) : Math.max(800_000, Math.min(20_000_000, Math.round(v.width * v.height * v.fps * 0.15)));
      opts.onProgress?.({ frame: 0, frames, phase: 'init' });
      const init = await withTimeout(evalInPage(page.S, `__filmInit(${JSON.stringify({ frames, duration, format: v.format, videoBitrate, audioBitrate: 192000, hasAudio: audioInfo.hasAudio, audioChunks: audioInfo.audioChunks, audioLength: audioInfo.audioLength })})`), SETUP_TIMEOUT_MS, 'Scene setup');
      warnings.push(...(init?.warnings || []));
      const sampleSet = new Set(pickSampleIndices(frames));
      const sampledFrames = []; const began = Date.now();
      for (let i = 0; i < frames; i++) {
        checkAbort();
        const takeSample = sampleSet.has(i);
        const expr = takeSample
          ? `(async () => { await __filmFrame(${i}); return ${sampleCanvasExpr({ maxSide: 128 })}; })()`
          : `__filmFrame(${i})`;
        const stepRes = await withTimeout(evalInPage(page.S, expr), FILM_FRAME_TIMEOUT_MS, `Frame ${i}`);
        if (takeSample && stepRes && stepRes.b64) {
          sampledFrames.push({
            width: stepRes.width,
            height: stepRes.height,
            data: Buffer.from(stepRes.b64, 'base64'),
            channels: 4,
          });
        }
        opts.onProgress?.({ frame: i + 1, frames, phase: 'encode' });
      }
      checkAbort();
      opts.onProgress?.({ frame: frames, frames, phase: 'finalize' });
      const summary = await withTimeout(finishVideo(page.S, '__filmFinish()', { format: v.format, began, frames }), 60_000, 'Finalizing film');
      const bytes = await withTimeout(readPageOutputBuffer(page.S, summary.video.id, summary.video.length), 60_000, 'Reading film video');
      const poster = await withTimeout(readPageOutputBuffer(page.S, summary.poster.id, summary.poster.length), 30_000, 'Reading film poster');
      const sheet = await withTimeout(readPageOutputBuffer(page.S, summary.sheet.id, summary.sheet.length), 30_000, 'Reading film contact sheet');
      let checks = [];
      try {
        checks = finalizeChecks(frameProblems(sampledFrames, { duration, kind }));
      } catch {
        checks = [];
      }
      return {
        bytes, ext: summary.ext, mime: summary.mime, videoCodec: summary.videoCodec, audioCodec: summary.audioCodec,
        frames, duration, width: v.width, height: v.height, poster, sheet, timeline: planned.timeline, film: true,
        warnings: [...new Set([...warnings, ...(summary.warnings || [])])], consoleErrors, checks,
      };
    } finally {
      opts.signal?.removeEventListener('abort', onAbort);
      await page?.dispose();
    }
  });
}

/**
 * Check transitions or effects without a video: each runs on two test pictures and is measured at progress 0, 0.25,
 * 0.5, 0.75 and 1 (lib/media/page/film/probe.js). o: class, names, effects (true: effects), options {name: {...}},
 * width, height, progress, tolerance. Returns { results, reference, classes, libraryProblems, sheet (PNG bytes) }.
 */
export async function probeFilm(o = {}) {
  const width = Math.round(Number(o.width) || 480); const height = Math.round(Number(o.height) || 270);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html, body { margin: 0; background: #000; }</style><script src="/vendor/three.min.js"></script></head><body><canvas id="c" width="${width}" height="${height}"></canvas><script type="module" src="/page/film/probe.js"></script></body></html>`;
  const consoleErrors = [];
  return enqueue(o.signal, { consoleErrors }, async ({ cdp }) => {
    let page = null;
    try {
      const routes = new Map([['/index.html', { mime: 'text/html; charset=utf-8', body: html }]]);
      page = await openFencedPage(cdp, { routes, assetsMap: new Map(), consoleErrors });
      await page.S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await navigateAndWait(page, `${VIRTUAL_ORIGIN}/index.html`, 30_000);
      for (let i = 0; i < 100; i++) { if (await evalInPage(page.S, 'typeof __filmProbe === "function"')) break; await new Promise((r) => setTimeout(r, 50)); }
      const r = await withTimeout(evalInPage(page.S, `__filmProbe(${JSON.stringify({ ...o, signal: undefined, width, height })})`), Number(o.timeoutMs) || 600_000, 'Probing transitions');
      const sheet = await readPageOutputBuffer(page.S, r.sheet.id, r.sheet.length);
      return { ...r, sheet, consoleErrors };
    } finally {
      await page?.dispose();
    }
  });
}

// ---- 3D: a Three.js scene (create_3d) as a picture, a video or a model file

function build3dHtml({ width, height }) {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>html, body { margin: 0; padding: 0; overflow: hidden; background: transparent; }</style>
<script>
(() => {
  let s = 0x12345678;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
</script>
<script src="/vendor/three.min.js"></script>
</head>
<body>
<canvas id="c" width="${width}" height="${height}"></canvas>
<script src="/scene.js"></script>
<script type="module" src="/page/three-runner.js"></script>
</body>
</html>`;
}

const SETUP_TIMEOUT_MS = 60_000; // setup may load fonts, textures and models

/**
 * Render a Three.js scene (code with setup(info) and update(t, info)): kind "picture" (png/jpeg/webp), "video"
 * (mp4/webm/gif, with optional audio) or "model" (glb/stl/obj plus a sheet of four views).
 */
export async function render3d(opts = {}) {
  const kind = String(opts.kind || 'picture');
  if (!['picture', 'video', 'model'].includes(kind)) throw new Error(`Unknown 3D output "${kind}".`);
  if (typeof opts.code !== 'string' || !opts.code.trim()) throw new Error('render3d needs code (a scene with setup(info) and update(t, info)).');
  if (kind === 'video' && wantsFilm(opts.code)) return renderFilm({ ...opts, kind: '3d' });
  const assetsMap = validateAssets(opts.assets);
  const consoleErrors = [];
  const warnings = [];
  let cfg;
  let audioInfo = { hasAudio: false, audioChunks: 0, audioLength: 0, chunkBuffers: [] };
  if (kind === 'video') {
    const v = validateRenderVideoOpts({ ...opts, mode: 'canvas' });
    warnings.push(...v.warnings);
    audioInfo = prepareAudioChunks(opts.audio, v.duration);
    cfg = { mode: 'video', width: v.width, height: v.height, fps: v.fps, duration: v.duration, frames: v.frames, format: v.format, videoBitrate: v.videoBitrate, audioBitrate: 192000, hasAudio: audioInfo.hasAudio, audioChunks: audioInfo.audioChunks, audioLength: audioInfo.audioLength };
  } else {
    const width = Math.round(Number(opts.width ?? 1024));
    const height = Math.round(Number(opts.height ?? 1024));
    if (!(width >= 16 && height >= 16 && width <= 4096 && height <= 4096)) throw new Error('width and height must be 16 to 4096 pixels.');
    // a picture is drawn at twice the size and scaled down (clean edges) when that stays within what WebGL can draw
    const ss = kind === 'picture' ? (Number(opts.supersample) >= 1 ? Math.min(3, Math.round(Number(opts.supersample))) : (Math.max(width, height) * 2 <= 8192 ? 2 : 1)) : 1;
    cfg = { mode: kind, width: kind === 'model' ? 512 : width, height: kind === 'model' ? 512 : height, ss, fps: 30, duration: 0, frames: 1 };
  }
  cfg.background = opts.background || '';
  cfg.assets = [...assetsMap.keys()];
  const format = String(opts.format || (kind === 'model' ? 'glb' : kind === 'video' ? 'mp4' : 'png')).toLowerCase().replace(/^jpg$/, 'jpeg');
  const html = build3dHtml({ width: cfg.width, height: cfg.height });
  // Line 1 of scene.js is line 1 of the scene's code, so error line numbers match.
  const sceneSource = `${opts.code}\n;globalThis.__comedyScene3d = { setup: typeof setup === 'function' ? setup : null, update: typeof update === 'function' ? update : typeof animate === 'function' ? animate : null, draw: typeof draw === 'function' ? draw : null };\n`;
  const totalTimeoutMs = SETUP_TIMEOUT_MS + (kind === 'video' ? cfg.frames * 1500 : 30_000) + 30_000;

  return enqueue(opts.signal, { warnings, consoleErrors }, async ({ cdp }) => {
    let page = null;
    const onAbort = () => { page?.dispose().catch(() => {}); };
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    try {
      return await withTimeout((async () => {
        const routes = new Map([
          ['/index.html', { mime: 'text/html; charset=utf-8', body: html }],
          ['/scene.js', { mime: 'application/javascript; charset=utf-8', body: sceneSource }],
          ...audioInfo.chunkBuffers.map((buf, idx) => [`/__audio/${idx}`, { mime: 'application/octet-stream', body: buf }]),
        ]);
        page = await openFencedPage(cdp, { routes, assetsMap, consoleErrors });
        await page.S('Emulation.setDeviceMetricsOverride', { width: Math.min(cfg.width, 4096), height: Math.min(cfg.height, 4096), deviceScaleFactor: 1, mobile: false });
        await navigateAndWait(page, `${VIRTUAL_ORIGIN}/index.html`, 30_000);
        const loadErr = page.fence.getSceneError();
        if (loadErr) throw new Error(explainSceneError(loadErr, opts.code));
        opts.onProgress?.({ frame: 0, frames: cfg.frames, phase: 'init' });
        const init = await withTimeout(evalInPage(page.S, `__comedy3dInit(${JSON.stringify(cfg)})`), SETUP_TIMEOUT_MS, 'Scene setup');
        warnings.push(...(init?.warnings || []));
        if (opts.signal?.aborted) throw abortError();

        if (kind === 'picture') {
          const r = await withTimeout(evalInPage(page.S, `__comedy3dStill(${JSON.stringify({ t: Number(opts.time) || 0, format, quality: Number(opts.quality) || 0.92 })})`), PER_FRAME_TIMEOUT_MS * 3, 'Rendering the picture');
          const bytes = await readPageOutputBuffer(page.S, r.image.id, r.image.length);
          let checks = [];
          try {
            if (cfg.width * cfg.height <= MAX_PIXEL_CHECK) {
              let img = null;
              if (format === 'png') {
                img = await decodePng(bytes);
              } else {
                const opaqueBg = Boolean(cfg.background && cfg.background !== 'transparent');
                const raw = await evalInPage(page.S, sampleCanvasExpr({ maxSide: 256, fillWhite: format === 'jpeg' && !opaqueBg }));
                if (raw && raw.b64) {
                  img = { width: raw.width, height: raw.height, data: Buffer.from(raw.b64, 'base64'), channels: 4 };
                }
              }
              if (img) checks = finalizeChecks(imageProblems(pixelStats(img), { kind: '3d' }));
            }
          } catch {
            checks = [];
          }
          return { bytes, mime: r.mime, width: cfg.width, height: cfg.height, stats: r.stats, warnings: [...new Set([...warnings, ...(r.warnings || [])])], consoleErrors, checks };
        }
        if (kind === 'model') {
          const r = await withTimeout(evalInPage(page.S, `__comedy3dModel(${JSON.stringify({ format, t: Number(opts.time) || 0 })})`), PER_FRAME_TIMEOUT_MS * 6, 'Saving the model');
          const bytes = await readPageOutputBuffer(page.S, r.model.id, r.model.length);
          const sheet = await readPageOutputBuffer(page.S, r.sheet.id, r.sheet.length);
          return { bytes, sheet, size: r.size, animations: r.animations, stats: r.stats, warnings: [...new Set([...warnings, ...(r.warnings || [])])], consoleErrors };
        }
        const sampleSet = new Set(pickSampleIndices(cfg.frames));
        const sampledFrames = []; const began = Date.now();
        for (let i = 0; i < cfg.frames; i++) {
          if (opts.signal?.aborted) throw abortError();
          const takeSample = sampleSet.has(i);
          const expr = takeSample
            ? `(async () => { await __comedy3dFrame(${i}); return ${sampleCanvasExpr({ maxSide: 128 })}; })()`
            : `__comedy3dFrame(${i})`;
          const stepRes = await withTimeout(evalInPage(page.S, expr), PER_FRAME_TIMEOUT_MS, `Scene frame ${i}`);
          if (takeSample && stepRes && stepRes.b64) {
            sampledFrames.push({
              width: stepRes.width,
              height: stepRes.height,
              data: Buffer.from(stepRes.b64, 'base64'),
              channels: 4,
            });
          }
          opts.onProgress?.({ frame: i + 1, frames: cfg.frames, phase: 'encode' });
        }
        opts.onProgress?.({ frame: cfg.frames, frames: cfg.frames, phase: 'finalize' });
        const summary = await finishVideo(page.S, '__comedy3dFinish()', { format: cfg.format, began, frames: cfg.frames });
        const bytes = await readPageOutputBuffer(page.S, summary.video.id, summary.video.length);
        const poster = await readPageOutputBuffer(page.S, summary.poster.id, summary.poster.length);
        const sheet = await readPageOutputBuffer(page.S, summary.sheet.id, summary.sheet.length);
        let checks = [];
        try {
          checks = finalizeChecks(frameProblems(sampledFrames, { duration: cfg.duration, kind: '3d' }));
        } catch {
          checks = [];
        }
        return {
          bytes, ext: summary.ext, mime: summary.mime, videoCodec: summary.videoCodec, audioCodec: summary.audioCodec,
          frames: cfg.frames, duration: cfg.duration, width: cfg.width, height: cfg.height, poster, sheet, stats: summary.stats,
          warnings: [...new Set([...warnings, ...(summary.warnings || [])])], consoleErrors, checks,
        };
      })(), totalTimeoutMs, 'render3d');
    } finally {
      opts.signal?.removeEventListener('abort', onAbort);
      await page?.dispose();
    }
  });
}
