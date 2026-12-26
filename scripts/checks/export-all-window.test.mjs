// Export All opens without an error (public/everythingwindow.js). Its window was drawn, and the first count started, before
// two of the variables that count needs were there: every time it opened, the count stopped with "Cannot access 'loading'
// before initialization". Here the window opens in a stand-in page. Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const src = fs.readFileSync(path.join(PUBLIC, 'everythingwindow.js'), 'utf8').replace(/from '\/([\w.-]+)'/g, (_, f) => `from '${pathToFileURL(path.join(PUBLIC, f)).href}'`);
const { createEverythingWindow } = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(src)}`);

test('Export All opens and counts at once, without an error', async () => {
  const parts = new Map(); const element = () => ({ dataset: {}, style: {}, isConnected: true, textContent: '', disabled: null, hidden: false, querySelectorAll: () => [], setAttribute() {}, focus() {} });
  const $ = (sel) => { if (/^\.ev-tree/.test(sel)) return null; if (!parts.has(sel)) parts.set(sel, element()); return parts.get(sel); };
  const info = { settings: { bytes: 2048 }, memory: { count: 3, bytes: 1024 }, chats: { count: 2, bytes: 4096 }, files: { path: 'Documents', count: 0, bytes: 0 }, keys: { count: 0 }, vaults: [] };
  const errors = []; const note = (e) => errors.push(e.message); process.on('unhandledRejection', note);
  try {
    const { openExportAll } = createEverythingWindow({
      $, api: async () => info, closeModal() {}, esc: String, fmtBytes: (n) => `${n} B`, ic: () => '', modalShows: () => true, openModal: (html, mount) => mount(element()),
      pickFolderNative: async () => null, pickTools: () => '', state: {}, toast() {},
    });
    await openExportAll(); await new Promise((r) => { setTimeout(r, 20); });
  } finally { process.off('unhandledRejection', note); }
  assert.deepEqual(errors, []);
  assert.equal(parts.get('[data-x=go]').disabled, false, 'there is something to export, so the button works');
  assert.match(parts.get('.ev-note').textContent, /7168 B/, 'the sum of what is ticked');
});
