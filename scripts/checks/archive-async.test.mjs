// Checks for unpacking without blocking (2026-12-07). The server runs in the desktop app's main process, so the old
// synchronous unpacking of a code tool (Go's 15,659 files, the .NET SDK's 340 MB) froze the window: "Not responding"
// for 20-60 s a few seconds after the app opened, and Windows then closed it. The async versions must give the same
// files and keep the event loop free while they work.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { zip } from '../../lib/zip.js';
import { unzipTo, unzipToAsync, untgzTo, untgzToAsync } from '../../lib/plugins.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-archive-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// 2,000 files in 40 folders, 12 KB each, like a toolchain's tree.
const FILES = Array.from({ length: 2000 }, (_, i) => ({ name: `go/pkg/d${i % 40}/f${i}.txt`, data: `file ${i} `.repeat(1200) }));

// The longest time a 10 ms timer waited while fn ran.
async function longestWait(fn) {
  let last = performance.now(); let worst = 0;
  const timer = setInterval(() => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; }, 10);
  const t0 = performance.now();
  await fn();
  const total = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 15));
  clearInterval(timer);
  return { worst: Math.max(worst, performance.now() - last - 15), total };
}
const listTree = (dir) => {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else out.push([path.relative(dir, f), fs.readFileSync(f, 'utf8')]); } };
  walk(dir);
  return out.sort((a, b) => a[0].localeCompare(b[0]));
};

test('unzipToAsync gives the same files as unzipTo and leaves the event loop free', async () => {
  const buf = zip(FILES);
  const a = path.join(tmp, 'sync'); const b = path.join(tmp, 'async');
  const sync = await longestWait(() => unzipTo(buf, a));
  const async = await longestWait(() => unzipToAsync(buf, b));
  assert.deepEqual(listTree(b), listTree(a));
  assert.equal(listTree(b).length, 2000);
  // The sync one holds the loop for the whole unpacking; the async one never for long.
  assert.ok(async.worst < Math.max(250, sync.worst / 3), `event loop held ${async.worst.toFixed(0)} ms (sync: ${sync.worst.toFixed(0)} ms of ${sync.total.toFixed(0)} ms)`);
});

test('unzipToAsync refuses a path outside its folder and an unknown packing method, writing nothing', async () => {
  const out = path.join(tmp, 'evil');
  await assert.rejects(() => unzipToAsync(zip([{ name: 'ok.txt', data: 'fine' }, { name: '../evil.txt', data: 'x' }]), out), /outside/);
  assert.equal(fs.existsSync(path.join(tmp, 'evil.txt')), false);
  assert.equal(fs.existsSync(path.join(out, 'ok.txt')), false); // checked before anything is written
  const bad = zip([{ name: 'a.txt', data: 'hello hello hello' }]);
  bad.writeUInt16LE(12, bad.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10); // "bzip2" in the central entry
  await assert.rejects(() => unzipToAsync(bad, path.join(tmp, 'bad')), /packing method/);
});

test('untgzToAsync gives the same files as untgzTo (long names too)', async () => {
  const entries = FILES.slice(0, 300).map((f) => [f.name, f.data]);
  const longName = `package/${'deep/'.repeat(30)}long.txt`;
  const blocks = [];
  const header = (name, size, type = '0') => { const h = Buffer.alloc(512); h.write(name.slice(0, 99), 0); h.write('0000644\0', 100); h.write(size.toString(8).padStart(11, '0') + '\0', 124); h.write(type, 156); h.write('ustar\0', 257); return h; };
  const pad = (n) => Buffer.alloc((512 - (n % 512)) % 512);
  for (const [name, text] of entries) { const d = Buffer.from(text); blocks.push(header(name, d.length), d, pad(d.length)); }
  const ln = Buffer.from(`${longName}\0`); blocks.push(header('././@LongLink', ln.length, 'L'), ln, pad(ln.length));
  blocks.push(header('ignored', 4), Buffer.from('long'), pad(4));
  const tgz = zlib.gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
  const a = path.join(tmp, 'tsync'); const b = path.join(tmp, 'tasync');
  untgzTo(tgz, a);
  await untgzToAsync(tgz, b);
  assert.deepEqual(listTree(b), listTree(a));
  assert.equal(fs.readFileSync(path.join(b, ...longName.split('/')), 'utf8'), 'long');
});
