// The Comedy Harness folder (one folder per kind of file, the same for every AI) and each chat's scratchpad in it
// (lib/workfolders.js, public/scratchpad.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-workfolders-'));
process.env.COMEDY_OUTPUT_DIR = path.join(tmp, 'Comedy Harness');
const w = await import('../../lib/workfolders.js');
const { mapScratch, commandScratch, shortScratch, scratchPath, scratchDirOf } = await import('../../public/scratchpad.js');
const OUT = process.env.COMEDY_OUTPUT_DIR;
const o = (...p) => path.join(OUT, ...p);

test('files written in the Comedy Harness folder land in its kind folders', () => {
  const cases = [
    ['icon.png', 'Images/icon.png'], ['images/cat.png', 'Images/cat.png'], ['media/images/cat.png', 'Images/cat.png'],
    ['media/sounds/a.wav', 'Sounds/a.wav'], ['videos/car.mp4', 'Videos/car.mp4'], ['Report.docx', 'Documents/Report.docx'],
    ['Images/x.png', 'Images/x.png'], ['Projects/app/a.js', 'Projects/app/a.js'], ['cheese-site/index.html', 'Projects/cheese-site/index.html'],
    ['model.glb', '3D/model.glb'], ['3d/model.glb', '3D/model.glb'],
    // Sprite sheets: by folder or by name; the scratchpad and the guide at the top stay where they are.
    ['hero-sprites.png', 'Spritesheets/hero-sprites.png'], ['tileset.png', 'Spritesheets/tileset.png'], ['sprites/run.png', 'Spritesheets/run.png'],
    ['Spritesheets/a.png', 'Spritesheets/a.png'], ['Scratchpad/chat1/draft.png', 'Scratchpad/chat1/draft.png'], ['AGENTS.md', 'AGENTS.md'],
  ];
  for (const [from, to] of cases) assert.equal(w.placeOutput(o(from)), o(...to.split('/')), from);
  const elsewhere = path.join(tmp, 'project', 'icon.png');
  assert.equal(w.placeOutput(elsewhere), elsewhere);
  assert.equal(w.kindFolder('images'), o('Images'));
  assert.equal(w.kindFolder('3d'), o('3D'));
  assert.equal(w.kindFolder('spritesheets'), o('Spritesheets'));
  assert.equal(w.kindOf('photo.png'), 'Images');
  assert.equal(w.kindOf('walk_spritesheet.webp'), 'Spritesheets');
  assert.equal(w.kindOf('sprites.txt'), 'Documents', 'only pictures go by name');
});

test('scratchpad paths become the chat\'s own folder', () => {
  const dir = w.scratchDir(path.join(tmp, 'data dir'), 'chat:1/2');
  assert.equal(dir, o('Scratchpad', 'chat-1-2'), 'in the Comedy Harness folder, not the data folder');
  assert.equal(scratchPath('scratchpad/draft.png', dir), path.join(dir, 'draft.png'));
  assert.equal(scratchPath('./scratchpad\\a\\b.txt', dir), path.join(dir, 'a', 'b.txt'));
  assert.equal(scratchPath('scratchpad', dir), dir);
  assert.equal(scratchPath('scratchpad/../escape.txt', dir), null);
  assert.equal(scratchPath('src/scratchpad/x', dir), null);
  const args = { path: 'scratchpad/draft.png', svg: '<svg>scratchpad/x</svg>', calls: [{ tool: 'read_file', args: { path: 'scratchpad/a.txt' } }] };
  const out = mapScratch(args, dir);
  assert.equal(out.path, path.join(dir, 'draft.png'));
  assert.equal(out.svg, args.svg); // not a path argument
  assert.equal(out.calls[0].args.path, path.join(dir, 'a.txt'));
  const same = { path: 'src/a.js' };
  assert.equal(mapScratch(same, dir), same);
  assert.equal(scratchDirOf('C:\\data\\scratch', 'x y'), 'C:\\data\\scratch\\x-y');
});

test('scratchpad words in a command get the full path, quoted when it has spaces', () => {
  const dir = path.join(tmp, 'data dir', 'scratch', 'c1');
  const c = commandScratch('python scratchpad/test.py --out=scratchpad/o.json; type "scratchpad/log.txt"', dir);
  assert.ok(c.includes(`python "${path.join(dir, 'test.py')}"`), c);
  assert.ok(c.includes(`--out="${path.join(dir, 'o.json')}"`), c);
  assert.ok(c.includes(`type "${path.join(dir, 'log.txt')}"`), c);
  assert.equal(commandScratch('echo myscratchpad/x', dir), 'echo myscratchpad/x');
  assert.equal(shortScratch(path.join(dir, 'sub', 'd.png'), dir), 'scratchpad/sub/d.png');
  assert.equal(shortScratch(path.join(tmp, 'other.png'), dir), null);
});

test('list, keep, clear and sweep a scratchpad', async () => {
  const data = path.join(tmp, 'data');
  const dir = w.scratchDir(data, 'live');
  fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'draft.png'), 'png');
  fs.writeFileSync(path.join(dir, 'sub', 'notes.md'), 'md');
  const files = await w.listScratch(dir);
  assert.deepEqual(files.map((f) => f.name).sort(), ['draft.png', 'sub/notes.md']);
  const kept = await w.keepScratch(path.join(dir, 'draft.png'), { dir });
  assert.equal(kept, o('Images', 'draft.png'));
  const again = await w.keepScratch(path.join(dir, 'draft.png'), { dir });
  assert.equal(again, o('Images', 'draft (2).png'));
  const ws = path.join(tmp, 'proj'); fs.mkdirSync(ws);
  assert.equal(await w.keepScratch(path.join(dir, 'sub', 'notes.md'), { dir, workspace: ws }), path.join(ws, 'notes.md'));
  await assert.rejects(w.keepScratch(path.join(tmp, 'proj', 'notes.md'), { dir }), /not a scratchpad file/);
  const gone = w.scratchDir(data, 'deleted-chat');
  fs.mkdirSync(gone, { recursive: true });
  const old = Date.now() / 1000 - 30 * 86400;
  fs.utimesSync(gone, old, old);
  assert.equal(await w.sweepScratch(data, ['live']), 1);
  assert.ok(fs.existsSync(dir) && !fs.existsSync(gone));
  await w.clearScratch(dir);
  assert.ok(!fs.existsSync(dir));
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

// A folder like the one earlier versions left (2026-12-07): loose Office files and a picture at the top, images\,
// media\images\, videos\ and an empty Projects\, and a folder a model made for itself.
function messyFolder(root) {
  const put = (rel, data = rel) => { const f = path.join(root, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  put('Cheese 101.pptx'); put('Cheese Inventory.xlsx'); put('A Global Guide to Artisanal Cheeses.docx'); put('icon.png');
  put('images/cat.png'); put('images/icon.png', 'the other icon'); put('media/images/dog.png'); put('media/sounds/beep.wav'); put('media/notes.txt');
  put('videos/car.mp4'); fs.mkdirSync(path.join(root, 'Projects'), { recursive: true });
  put('cheese-site/index.html'); put('desktop.ini');
}
const tree = (root) => {
  const out = [];
  const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) { out.push(`${r}/`); walk(path.join(d, e.name), r); } else out.push(r); } };
  walk(root, '');
  return out.sort();
};

test('the folders are made in advance, with AGENTS.md for any AI, and an edited AGENTS.md stays', async () => {
  const root = path.join(tmp, 'made');
  const r = await w.ensureWorkFolders(root);
  assert.deepEqual(w.WORK_FOLDERS, ['Projects', 'Images', 'Spritesheets', 'Sounds', 'Videos', 'Documents', '3D', 'Scratchpad', 'Backups']);
  assert.deepEqual(r.folders, w.WORK_FOLDERS.map((k) => path.join(root, k)));
  assert.deepEqual(tree(root), ['AGENTS.md', ...w.WORK_FOLDERS.map((k) => `${k}/`)].sort());
  const guide = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  for (const k of w.WORK_FOLDERS) assert.ok(guide.includes(`| ${k} |`), k);
  fs.writeFileSync(path.join(root, 'AGENTS.md'), 'my own');
  fs.rmSync(path.join(root, 'Sounds'), { recursive: true });
  await w.ensureWorkFolders(root);
  assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), 'my own');
  assert.ok(fs.existsSync(path.join(root, 'Sounds')), 'a deleted folder comes back');
});

test('tidy: what earlier versions left goes where it belongs, nothing replaced or deleted', async () => {
  const root = path.join(tmp, 'messy');
  messyFolder(root);
  const moved = await w.tidyWorkFolders(root);
  assert.ok(moved.length >= 8 && moved.every((m) => !m.error), JSON.stringify(moved));
  await w.ensureWorkFolders(root);
  assert.deepEqual(tree(root), [
    '3D/', 'AGENTS.md', 'Backups/', 'Documents/', 'Documents/A Global Guide to Artisanal Cheeses.docx', 'Documents/Cheese 101.pptx', 'Documents/Cheese Inventory.xlsx', 'Documents/notes.txt',
    'Images/', 'Images/cat.png', 'Images/dog.png', 'Images/icon (2).png', 'Images/icon.png', 'Projects/', 'Projects/cheese-site/', 'Projects/cheese-site/index.html',
    'Scratchpad/', 'Sounds/', 'Sounds/beep.wav', 'Spritesheets/', 'Videos/', 'Videos/car.mp4', 'desktop.ini',
  ].sort());
  // Both icons are kept: the one that came second has " (2)".
  assert.deepEqual([fs.readFileSync(path.join(root, 'Images', 'icon.png'), 'utf8'), fs.readFileSync(path.join(root, 'Images', 'icon (2).png'), 'utf8')].sort(), ['icon.png', 'the other icon'].sort());
  // The folder is shown with its proper name (images -> Images), also where the file system ignores case.
  assert.ok(fs.readdirSync(root).includes('Images') && !fs.readdirSync(root).includes('images'));
  assert.deepEqual(await w.tidyWorkFolders(root), [], 'a tidy folder stays as it is');
});

test('the old scratchpads come over from the data folder', async () => {
  const data = path.join(tmp, 'old-data');
  fs.mkdirSync(path.join(data, 'scratch', 'chat-a'), { recursive: true });
  fs.writeFileSync(path.join(data, 'scratch', 'chat-a', 'draft.png'), 'png');
  fs.mkdirSync(w.scratchDir(data, 'chat-a'), { recursive: true });
  fs.writeFileSync(path.join(w.scratchDir(data, 'chat-a'), 'draft.png'), 'newer');
  const moved = await w.moveOldScratch(data);
  assert.equal(moved.length, 1);
  assert.ok(!fs.existsSync(path.join(data, 'scratch')), 'the old folder goes when it is empty');
  assert.deepEqual(fs.readdirSync(w.scratchDir(data, 'chat-a')).sort(), ['draft (2).png', 'draft.png']);
  assert.deepEqual(await w.moveOldScratch(data), []);
});

test('server: the page makes and tidies the folder once; a throwaway data folder leaves Documents alone', { timeout: 60000 }, async () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const start = (env) => {
    const port = 7960 + Math.floor(Math.random() * 30);
    const data = path.join(tmp, `srv-${port}-${Math.random().toString(36).slice(2, 6)}`);
    const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
      env: { ...process.env, COMEDY_OUTPUT_DIR: '', COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
        COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'), ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const ensure = async () => (await fetch(`http://127.0.0.1:${port}/api/workfolders/ensure`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: '{}' })).json();
    return { child, ready, ensure, data };
  };
  // Started on a throwaway data folder without a folder of its own: the real Documents\Comedy Harness is not its to touch.
  const a = start({ COMEDY_OUTPUT_DIR: '' });
  try {
    await a.ready;
    assert.deepEqual(await a.ensure(), { skipped: 'not this data folder' });
  } finally { a.child.kill(); }
  // With its own Comedy Harness folder: made, tidied once, the moves logged.
  const out = path.join(tmp, 'srv-out');
  messyFolder(out);
  const b = start({ COMEDY_OUTPUT_DIR: out });
  try {
    await b.ready;
    const r = await b.ensure();
    assert.equal(r.root, out);
    assert.ok(r.moved >= 8, JSON.stringify(r));
    assert.equal(r.notMoved, 0);
    assert.ok(fs.existsSync(path.join(out, 'Spritesheets')) && fs.existsSync(path.join(out, 'AGENTS.md')));
    const log = fs.readFileSync(path.join(b.data, 'logs', 'workfolders.log'), 'utf8');
    assert.ok(log.includes(`${path.join(out, 'Cheese 101.pptx')} -> ${path.join(out, 'Documents', 'Cheese 101.pptx')}`), log);
    // Once: a file put at the top by hand afterwards stays there.
    fs.writeFileSync(path.join(out, 'mine.txt'), 'x');
    const again = await b.ensure();
    assert.equal(again.moved, 0);
    assert.ok(fs.existsSync(path.join(out, 'mine.txt')));
  } finally { b.child.kill(); }
});

test('a folder somebody made in Scratchpad stays, and so do the drafts of a deleted chat that are still worked on', async () => {
  const data = path.join(tmp, 'data'); const root = w.scratchRoot(data); const old = Date.now() / 1000 - 30 * 86400; const make = (name, fresh) => { const d = path.join(root, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'a.txt'), 'x'); if (!fresh) fs.utimesSync(path.join(d, 'a.txt'), old, old); fs.utimesSync(d, old, old); return d; };
  const mine = make('My Drafts'); const used = make('gone-but-used', true); const gone = make('gone-1'); await w.sweepScratch(data, []); assert.deepEqual([mine, used, gone].map((d) => fs.existsSync(d)), [true, true, false]);
});
