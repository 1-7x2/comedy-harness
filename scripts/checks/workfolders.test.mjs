// The Comedy Harness folder (one subfolder per kind of file) and each chat's scratchpad (lib/workfolders.js,
// public/scratchpad.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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
  ];
  for (const [from, to] of cases) assert.equal(w.placeOutput(o(from)), o(...to.split('/')), from);
  const elsewhere = path.join(tmp, 'project', 'icon.png');
  assert.equal(w.placeOutput(elsewhere), elsewhere);
  assert.equal(w.kindFolder('images'), o('Images'));
  assert.equal(w.kindFolder('3d'), o('3D'));
});

test('scratchpad paths become the chat\'s own folder', () => {
  const dir = w.scratchDir(path.join(tmp, 'data dir'), 'chat:1/2');
  assert.equal(dir, path.join(tmp, 'data dir', 'scratch', 'chat-1-2'));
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

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
