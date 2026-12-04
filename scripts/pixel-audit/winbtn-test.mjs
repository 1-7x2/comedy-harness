// Runs the real desktop shell (electron/main.js) on throwaway data, then presses the page-drawn window buttons
// through the DevTools protocol and checks the window reacts: maximize/restore toggles, minimize hides, close quits.
// A window opens on screen for a few seconds. Data, Electron profile and port (7795) are throwaway.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.join(os.tmpdir(), 'comedy-pixel-audit');
const proj = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const data = path.join(scratch, 'shelldata'); const legacy = path.join(scratch, 'shell-legacy'); const ud = path.join(scratch, 'shell-ud');
for (const d of [data, legacy, ud]) fs.mkdirSync(d, { recursive: true });
const env = { ...process.env, COMEDY_DATA: data, COMEDY_LEGACY_DATA: legacy, COMEDY_PORT: '7795' };
const child = spawn(path.join(proj, 'node_modules/electron/dist/electron.exe'), ['.', '--remote-debugging-port=9339', `--user-data-dir=${ud}`], { cwd: proj, env, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let exited = false; child.on('exit', () => { exited = true; });

async function target() {
  for (let i = 0; i < 60; i++) {
    try { const list = await (await fetch('http://127.0.0.1:9339/json')).json(); const t = list.find((x) => x.type === 'page' && /127\.0\.0\.1:7795/.test(x.url)); if (t) return t; } catch {}
    await sleep(500);
  }
  throw new Error('no page');
}
const t = await target();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const ev = (expr) => new Promise((res) => { const i = ++id; pending.set(i, (r) => res(r?.result?.value)); ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } })); });
const state = () => ev(`({ max: document.querySelector('#win-ctl')?.classList.contains('max'), shown: !document.querySelector('#win-ctl')?.hidden, desktop: document.documentElement.classList.contains('desktop'), vis: document.visibilityState, w: outerWidth, h: outerHeight, tip: document.querySelector('[data-win="max"]')?.dataset.tip })`);
const press = (k) => ev(`document.querySelector('[data-win="${k}"]').click(), true`);

await sleep(2500);
console.log('start      ', JSON.stringify(await state()));
await press('max'); await sleep(900);
console.log('after max  ', JSON.stringify(await state()));
await press('max'); await sleep(900);
console.log('after max 2', JSON.stringify(await state()));
await press('min'); await sleep(900);
console.log('after min  ', JSON.stringify(await state()));
await press('close');
for (let i = 0; i < 20 && !exited; i++) await sleep(300);
console.log('closed by the close button:', exited);
if (!exited) child.kill();
ws.close();
