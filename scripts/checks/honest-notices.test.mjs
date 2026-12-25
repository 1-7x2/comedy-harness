// Save and copy notices that wait for the real answer: public/savefile.js (a desktop save reports whether the
// dialog completed, was cancelled or failed; a browser save is not claimed as saved; one answer listener for all
// saves; blob URLs live until the save ends) and the app's side of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { saveFile } from '../../public/savefile.js';
import { savePicture } from '../../public/picacts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

function standIn() {
  const clicks = []; const freed = []; let next = 0;
  const doc = {
    body: { append() {} },
    createElement(tag) {
      return {
        tag, href: '', download: '', removed: false,
        click() { clicks.push({ href: this.href, download: this.download, tag: this.tag }); },
        remove() { this.removed = true; },
      };
    },
  };
  const urls = {
    createObjectURL: () => `blob:test/${++next}`,
    revokeObjectURL: (url) => { freed.push(url); },
  };
  const desktop = {
    listeners: [],
    onSaved(fn) { this.listeners.push(fn); },
    answer(info) { for (const fn of this.listeners) fn(info); },
  };
  return { clicks, freed, doc, urls, desktop };
}

test('saveFile: a desktop save reports the file the user chose and keeps its URL until the answer', async () => {
  const s = standIn();
  const p = saveFile(new Blob(['a']), 'original.txt', { desktop: s.desktop, doc: s.doc, urls: s.urls });
  assert.equal(s.clicks.length, 1);
  assert.equal(s.clicks[0].tag, 'a');
  assert.equal(s.clicks[0].download, 'original.txt');
  assert.equal(s.clicks[0].href, 'blob:test/1');
  let settled = false; p.then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false, 'it waits for the save dialog');
  assert.deepEqual(s.freed, [], 'the URL stays while the save dialog is open');
  s.desktop.answer({ url: 'blob:test/1', state: 'completed', path: 'C:\\Users\\me\\My Chosen Name.txt', name: 'My Chosen Name.txt' });
  const r = await p;
  assert.deepEqual(r, { saved: true, name: 'My Chosen Name.txt', path: 'C:\\Users\\me\\My Chosen Name.txt' });
  assert.deepEqual(s.freed, ['blob:test/1']);
  assert.equal(s.desktop.listeners.length, 1);
});

test('saveFile: a saved file has the name it was really given, else the one it was asked for', async () => {
  const s = standIn();
  const save = (name) => saveFile(new Blob(['a']), name, { desktop: s.desktop, doc: s.doc, urls: s.urls });
  const chosen = save('given.json'); s.desktop.answer({ url: 'blob:test/1', state: 'completed', path: '/home/me/Chosen A.json', name: 'Chosen A.json' });
  assert.deepEqual(await chosen, { saved: true, name: 'Chosen A.json', path: '/home/me/Chosen A.json' });
  const unnamed = save('given-b.json'); s.desktop.answer({ url: 'blob:test/2', state: 'completed', path: '', name: '' });
  assert.deepEqual(await unnamed, { saved: true, name: 'given-b.json', path: '' });
  s.desktop.answer({ url: 'blob:elsewhere', state: 'completed' }); s.desktop.answer(undefined); // nobody waits for these
  assert.equal(s.desktop.listeners.length, 1);
});

test('saveFile: cancelled and interrupted say the save did not happen', async () => {
  const s = standIn();
  const cancelled = saveFile(new Blob(['a']), 'keep.txt', { desktop: s.desktop, doc: s.doc, urls: s.urls });
  s.desktop.answer({ url: 'blob:test/1', state: 'cancelled', path: '', name: '' });
  const c = await cancelled;
  assert.equal(c.saved, false);
  assert.ok(!c.failed, 'a cancelled save is not a failure');
  assert.equal(c.name, 'keep.txt');
  assert.equal(c.path, '');
  assert.deepEqual(s.freed, ['blob:test/1']);
  const interrupted = saveFile(new Blob(['b']), 'lost.txt', { desktop: s.desktop, doc: s.doc, urls: s.urls });
  s.desktop.answer({ url: 'blob:test/2', state: 'interrupted', path: '', name: '' });
  const i = await interrupted;
  assert.equal(i.saved, false);
  assert.equal(i.failed, true);
  assert.equal(i.name, 'lost.txt');
  assert.equal(i.path, '');
  assert.deepEqual(s.freed, ['blob:test/1', 'blob:test/2']);
});

test('saveFile: a browser save answers at once and frees its URL after a minute', async () => {
  const s = standIn();
  const orig = globalThis.setTimeout;
  let timer = null; let delay = 0;
  globalThis.setTimeout = (fn, ms) => { timer = fn; delay = ms; return 0; };
  let p;
  try { p = saveFile(new Blob(['a']), 'page.pdf', { desktop: null, doc: s.doc, urls: s.urls }); }
  finally { globalThis.setTimeout = orig; }
  const r = await p;
  assert.deepEqual(r, { saved: null, name: 'page.pdf', path: '' });
  assert.equal(s.clicks[0].download, 'page.pdf');
  assert.deepEqual(s.freed, [], 'not freed while the browser still saves it');
  assert.equal(delay, 60000);
  assert.equal(typeof timer, 'function');
  timer();
  assert.deepEqual(s.freed, ['blob:test/1']);
});

test('saveFile: two saves at once share one answer listener and never get each other\'s answer', async () => {
  const s = standIn();
  const first = saveFile(new Blob(['a']), 'first.txt', { desktop: s.desktop, doc: s.doc, urls: s.urls });
  const second = saveFile(new Blob(['b']), 'second.txt', { desktop: s.desktop, doc: s.doc, urls: s.urls });
  assert.equal(s.desktop.listeners.length, 1, 'one listener for both saves');
  assert.deepEqual(s.clicks.map((c) => c.download), ['first.txt', 'second.txt']);
  assert.equal(s.clicks[0].href, 'blob:test/1');
  assert.equal(s.clicks[1].href, 'blob:test/2');
  let firstDone = false;
  first.then(() => { firstDone = true; });
  s.desktop.answer({ url: 'blob:test/2', state: 'completed', path: '/tmp/Chosen Second.txt', name: 'Chosen Second.txt' });
  const r2 = await second;
  await Promise.resolve(); await Promise.resolve();
  assert.equal(r2.name, 'Chosen Second.txt');
  assert.equal(firstDone, false, 'the first save is not answered by the second one');
  assert.deepEqual(s.freed, ['blob:test/2'], 'only the finished save frees its URL');
  s.desktop.answer({ url: 'blob:test/1', state: 'completed', path: '/tmp/Chosen First.txt', name: 'Chosen First.txt' });
  const r1 = await first;
  assert.equal(r1.name, 'Chosen First.txt');
  assert.deepEqual(s.freed, ['blob:test/2', 'blob:test/1']);
  assert.equal(s.desktop.listeners.length, 1);
});

test('savePicture keeps the old callback returning the name and accepts a save result', async () => {
  const data = 'data:image/png;base64,iVBORw0KGgo=';
  let got = null;
  const old = await savePicture(data, 'My Picture', async (blob, name) => { got = name; });
  assert.equal(old, 'My Picture.png');
  assert.equal(got, 'My Picture.png');
  const r = await savePicture(data, 'Other', async (blob, name) => ({ saved: true, name, path: `/tmp/${name}` }));
  assert.equal(r.saved, true);
  assert.equal(r.name, 'Other.png');
});

test('the desktop app tells a page how its own save ended, and nobody else anything', () => {
  // The real handler of electron/main.js, with stand-ins for Electron.
  const main = read('electron/main.js');
  const at = main.indexOf("win.webContents.session.on('will-download'"); assert.ok(at > 0); assert.equal(main.split("on('will-download'").length, 2, 'one handler');
  const code = main.slice(at, main.indexOf('\n    });\n', at) + 9);
  const sent = []; const page = (id) => ({ id, isDestroyed: () => id === 'closed', webContents: { send: (ch, info) => sent.push([id, ch, info]) } });
  const windows = { app: page('app'), closed: page('closed'), artifact: page('artifact') };
  let handler; new Function('win', 'BrowserWindow', 'appWindows', 'path', code)({ webContents: { session: { on: (_n, fn) => { handler = fn; } } } }, { fromWebContents: (wc) => windows[wc] }, new Set([windows.app, windows.closed]), path.posix);
  const download = (wc, url, state) => { const on = {}; handler({}, { getURL: () => url, getSavePath: () => '/home/me/Picked.json', once: (n, fn) => { on[n] = fn; }, setSavePath: () => { throw new Error('the save window must show'); } }, wc); on.done?.({}, state); };
  download('app', 'blob:x/1', 'completed'); download('app', 'blob:x/2', 'cancelled'); download('app', 'https://example.org/a.zip', 'completed'); download('artifact', 'blob:x/3', 'completed'); download('closed', 'blob:x/4', 'completed'); download(null, 'blob:x/5', 'completed');
  assert.deepEqual(sent, [['app', 'ch:saved', { url: 'blob:x/1', state: 'completed', path: '/home/me/Picked.json', name: 'Picked.json' }], ['app', 'ch:saved', { url: 'blob:x/2', state: 'cancelled', path: '', name: '' }]]);
  assert.match(read('electron/preload.cjs'), /onSaved: \(fn\) => on\('ch:saved', fn\)/);
});

test('every file of the page is saved through saveFile, and a notice that it was comes only when it was', async () => {
  const app = read('public/app.js');
  for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((x) => x.endsWith('.js') && x !== 'savefile.js')) assert.doesNotMatch(read(`public/${f}`), /\.download\s*=[^=]/, `${f} makes no download link of its own`);
  for (const line of app.split('\n').filter((l) => /toast\([^;]*(?:'Exported |'Saved \{0\}', r\.name)/.test(l))) assert.match(line, /if \(r\.saved\)/, line.trim().slice(0, 120));
  assert.ok(!app.includes('to your downloads'), 'you pick the place');
  // exportMemories, the one from the report: with the save window closed, then used, then with a full disk.
  const body = /async function exportMemories\(\) \{[\s\S]*?\n\}/.exec(app)[0]; const down = /async function download\(blob, name\) \{[\s\S]*?\n\}/.exec(app)[0];
  for (const [ended, want] of [[{ saved: false, name: 'x' }, []], [{ saved: true, name: 'mine.json' }, ['Exported 1 memory → mine.json']], [{ saved: false, failed: true, name: 'x' }, ['It couldn’t be saved']], [{ saved: null, name: 'x' }, []]]) {
    const said = [];
    await new Function('state', 'MEMORY_FORMAT', 'saveFile', 'toast', 'T', 'many', `${down}\n${body}\nreturn exportMemories();`)({ settings: { memories: [{ text: 'a' }] } }, 'm', async () => ended, (t) => said.push(t), (t) => t, (n, one, more, ...a) => (n === 1 ? one : more).replace('{0}', n).replace('{1}', a[0]));
    assert.deepEqual(said, want, JSON.stringify(ended));
  }
});

test('no clipboard write is followed by a notice before it finishes', () => {
  const dir = path.join(ROOT, 'public');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  let writes = 0;
  for (const f of files) {
    const src = read(`public/${f}`);
    for (const [i, line] of src.split('\n').entries()) {
      if (!line.includes('navigator.clipboard.writeText(')) continue;
      writes++;
      assert.match(line, /await\s+navigator\.clipboard\.writeText\(|navigator\.clipboard\.writeText\([^\n]*\)\.then\(/, `${f}:${i + 1}: clipboard write must be awaited or its promise used`);
    }
  }
  assert.ok(writes >= 10, 'the clipboard writes were scanned');
  const app = read('public/app.js');
  assert.match(app, /const copyPlain = async \(t\) => \{ try \{ await navigator\.clipboard\.writeText\(t\); return true; \} catch \{ return false; \} \};/);
  assert.match(app, /if \(!\(await copyPlain\(selected\)\)\) \{ toast\(T\('Couldn’t copy'\), true\); return; \} field\.setRangeText/);
  assert.match(app, /copyCode\.textContent = T\('Copied!'\)/);
  for (const f of ['public/chessview.js', 'public/genuiview.js', 'public/projectpanel.js']) {
    const src = read(f);
    assert.match(src, /Couldn’t copy/, `${f} says when a copy fails`);
  }
});

test('what the server writes while it is saved (Export All) is told apart like any other file', async () => {
  const { saveFrom } = await import('../../public/savefile.js');
  const main = read('electron/main.js'); const at = main.indexOf("win.webContents.session.on('will-download'"); const code = main.slice(at, main.indexOf('\n    });\n', at) + 9);
  const sent = []; const app = { isDestroyed: () => false, webContents: { send: (ch, info) => sent.push(info) } }; let handler;
  new Function('win', 'BrowserWindow', 'appWindows', 'path', code)({ webContents: { session: { on: (_n, fn) => { handler = fn; } } } }, { fromWebContents: () => app }, new Set([app]), path.posix);
  const end = (url, state) => { let done; handler({}, { getURL: () => url, getSavePath: () => '/home/me/all.zip', once: (_n, fn) => { done = fn; } }, 'app'); done?.({}, state); };
  end('http://127.0.0.1:7778/export-all/abc', 'completed'); end('http://127.0.0.1:7778/other/abc', 'completed'); end('https://example.org/export-all/abc', 'completed'); assert.deepEqual(sent.map((x) => x.url), ['http://127.0.0.1:7778/export-all/abc']);
  // The page's half: the address as the system names it, and each way it can end
  for (const [info, want] of [[{ state: 'completed', name: 'all.zip', path: '/home/me/all.zip' }, { saved: true, name: 'all.zip', path: '/home/me/all.zip' }], [{ state: 'cancelled' }, { saved: false, name: 'x.zip', path: '' }], [{ state: 'interrupted' }, { saved: false, name: 'x.zip', path: '', failed: true }]]) {
    let tell; const clicks = []; const doc = { createElement: () => ({ click() { clicks.push(this.href); }, remove() {} }), body: { append() {} } };
    const p = saveFrom('/export-all/abc', 'x.zip', { desktop: { onSaved: (fn) => { tell = fn; } }, doc, base: 'http://127.0.0.1:7778/?chat=1' }); assert.deepEqual(clicks, ['http://127.0.0.1:7778/export-all/abc']); tell({ url: clicks[0], ...info }); assert.deepEqual(await p, want);
  }
});
