// The hidden video tools (public/plugins/videotools.js): inspect_frame, scrub_clip and diff_frames. Which video and
// which moment a call means, the zoom and scrub plans, the "original is gone" answers, the store that keeps attached
// videos in the chat's scratchpad (lib/videokeep.js: size caps, least-recently-used pruning, safe names, its routes),
// built-in vision's frame compare (lib/vision compareFrames), the page and CLI wiring, and the CLI saying plainly
// that the tools need the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  VIDEO_TOOLS, VIDEO_TOOL_DEFS, KEPT_FOLDER, KEEP_FILE_MAX, KEEP_ALL_MAX, ZOOM_SIDE, ZOOM_MIN, SCRUB_MIN_FPS, SCRUB_MAX_FPS,
  chatVideos, findVideo, parseTime, parseFrame, videoLength, frameBefore, momentOf, zoomPlan, boxText, scrubMax, scrubGrid,
  scrubPlan, scrubLabel, scrubTime, goneText, VIDEO_TOOLS_NEED_APP, videoToolsRule, shotNoteFor,
} from '../../public/plugins/videotools.js';
import { parseRegion as sharedRegion } from '../../public/imageregion.js';
import { parseRegion as visionRegion } from '../../lib/vision/see.js';
import { compareFrames } from '../../lib/vision/index.js';
import { encodePng } from '../../lib/media/png.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// A video read by the video frames plugin: 21 frames at 5 a second, every third one with a picture.
const clip = (over = {}) => ({
  kind: 'video', name: 'clip.mp4', duration: 4.2, width: 1280, height: 720, fps: 5,
  frames: Array.from({ length: 21 }, (_, i) => (i % 3 ? { n: i + 1, t: Math.round(i * 20) / 100, same: i - (i % 3) + 1 } : { n: i + 1, t: Math.round(i * 20) / 100, data: 'x', d: 10 })),
  ...over,
});
const user = (attachments, extra = {}) => ({ role: 'user', content: '', attachments, ...extra });

test('chatVideos and findVideo: the newest by default, by name, bare name or tag; unknown names find nothing', () => {
  const a = clip({ name: 'intro.mp4' });
  const b = clip({ name: 'Screen Recording.webm' });
  const msgs = [user([a]), { role: 'assistant', content: 'ok' }, user([{ kind: 'image', name: 'x.png' }, b]), user([clip({ name: 'hidden.mp4' })], { hidden: true })];
  const vids = chatVideos(msgs);
  assert.deepEqual(vids.map((v) => v.a.name), ['intro.mp4', 'Screen Recording.webm']);
  assert.equal(findVideo(vids).a, b);
  assert.equal(findVideo(vids, '').a, b);
  assert.equal(findVideo(vids, 'intro.mp4').a, a);
  assert.equal(findVideo(vids, 'INTRO').a, a);
  assert.equal(findVideo(vids, 'C:\\Users\\me\\intro.mp4').a, a);
  assert.equal(findVideo(vids, 'intro.mp4 #12 frame').a, a);
  assert.equal(findVideo(vids, 'screen recording').a, b);
  assert.equal(findVideo(vids, 'nope.mov'), null);
  assert.equal(findVideo([], 'x'), null);
});

test('times and frame numbers as models write them', () => {
  assert.equal(parseTime(2.2), 2.2);
  assert.equal(parseTime('2.2'), 2.2);
  assert.equal(parseTime('2.2s'), 2.2);
  assert.equal(parseTime('2.2 seconds'), 2.2);
  assert.equal(parseTime('0:02.2'), 2.2);
  assert.equal(parseTime('1:05'), 65);
  assert.ok(Number.isNaN(parseTime('soon')));
  assert.ok(Number.isNaN(parseTime('')));
  assert.equal(parseFrame(12), 12);
  assert.equal(parseFrame('12'), 12);
  assert.equal(parseFrame('#12'), 12);
  assert.equal(parseFrame('frame 12'), 12);
  assert.equal(parseFrame('clip.mp4 #12 frame'), 12);
  assert.ok(Number.isNaN(parseFrame('12.5')), 'not a whole frame');
  assert.ok(Number.isNaN(parseFrame(12.5)));
  assert.ok(Number.isNaN(parseFrame('the end')));
});

test('momentOf: a frame tag or a time, with plain errors for what does not exist', () => {
  const a = clip();
  assert.deepEqual(momentOf(a, { frame: 12 }), { t: 2.2, n: 12, tag: 'clip.mp4 #12 frame' });
  assert.deepEqual(momentOf(a, { frame: '#1' }), { t: 0, n: 1, tag: 'clip.mp4 #1 frame' });
  assert.equal(momentOf(a, { frame: 13 }).t, 2.4, 'a repeat frame keeps its own time');
  assert.deepEqual(momentOf(a, { time: 0.4 }), { t: 0.4, n: 3, tag: 'clip.mp4 #3 frame' }, 'a time on a tagged frame gets its tag');
  assert.deepEqual(momentOf(a, { time: '0:01.3' }), { t: 1.3, n: 0, tag: 'clip.mp4 at 1.30 s' });
  assert.equal(momentOf(a, { time: 4.2 }).t, 4.15, 'the very end is read a little before it');
  assert.match(momentOf(a, { frame: 22 }).error, /no #22 frame: clip\.mp4 has #1 to #21/);
  assert.match(momentOf(a, { frame: 'last' }).error, /not a frame number/);
  assert.match(momentOf(a, { time: 9 }).error, /only 4\.20 s long/);
  assert.match(momentOf(a, { time: -1 }).error, /not a time/);
  assert.match(momentOf(a, {}).error, /Say which frame/);
  // A video from before the frames plugin (8 still frames, no numbers): times only.
  const old = { kind: 'video', name: 'old.mp4', duration: 10, frames: [{ t: 0, data: 'x' }, { t: 1.4, data: 'x' }] };
  assert.match(momentOf(old, { frame: 2 }).error, /not read frame by frame.*time in seconds/);
  assert.deepEqual(momentOf(old, { time: 3 }), { t: 3, n: 0, tag: 'old.mp4 at 3.00 s' });
  assert.equal(frameBefore(old, 3), null);
  assert.equal(videoLength({ name: 'x', frames: [{ n: 1, t: 0, data: 'x' }, { n: 2, t: 0.2, same: 1 }], fps: 5 }), 0.2, 'no duration: its last frame');
});

test('zoomPlan: the whole frame at full size (big ones capped), a region in the video\'s pixels, small ones enlarged up to 4x', () => {
  assert.deepEqual(zoomPlan(1280, 720, ''), { box: { x: 0, y: 0, w: 1280, h: 720 }, width: 1280, height: 720, scale: 1 });
  const big = zoomPlan(3840, 2160, null);
  assert.equal(big.width, ZOOM_SIDE);
  assert.equal(big.height, 1152);
  const half = zoomPlan(1920, 1080, 'top half');
  assert.deepEqual(half.box, { x: 0, y: 0, w: 1920, h: 540 });
  assert.equal(half.scale, 1, 'a region as big as the zoom minimum is not enlarged');
  const small = zoomPlan(1920, 1080, '100,100,200,100');
  assert.deepEqual(small.box, { x: 100, y: 100, w: 200, h: 100 });
  assert.equal(small.scale, 4, 'at most 4x');
  assert.deepEqual([small.width, small.height], [800, 400]);
  const mid = zoomPlan(1920, 1080, 'x 300-700, y 200-400');
  assert.equal(mid.width, ZOOM_MIN, 'enlarged until its longest side is the zoom minimum');
  assert.match(zoomPlan(1920, 1080, 'over there').error, /not a region.*1920×1080/);
  assert.match(zoomPlan(0, 0, '').error, /size is not known/);
  assert.equal(boxText({ x: 10, y: 20, w: 30, h: 40 }), 'x 10–40, y 20–60');
  // The page and built-in vision read a region the same way: it is one function.
  assert.equal(visionRegion, sharedRegion);
  assert.deepEqual(sharedRegion('10%,20%,50%,40%', 400, 200), { x: 40, y: 40, w: 200, h: 80 });
});

test('scrubPlan: more than 5 a second, one sheet at most, cut short when the stretch is too long for the rate', () => {
  const a = clip();
  const p = scrubPlan(a, { from_frame: 5, to_frame: 10 });
  assert.equal(p.from, 0.8);
  assert.equal(p.to, 1.8);
  assert.equal(p.fps, 15, 'the rate that fills the sheet');
  assert.equal(p.times.length, 16);
  assert.deepEqual(p.grid, [4, 4]);
  assert.equal(p.cut, false);
  for (let i = 1; i < p.times.length; i++) assert.ok(p.times[i] > p.times[i - 1]);

  const long = scrubPlan(a, { from_time: 0, to_time: 4 });
  assert.equal(long.fps, SCRUB_MIN_FPS, 'never 5 a second or less');
  assert.equal(long.times.length, scrubMax(a));
  assert.equal(long.cut, true);
  assert.equal(long.to, 2.5);

  const asked = scrubPlan(a, { from_time: 1, to_time: 1.5, fps: 100 });
  assert.equal(asked.fps, SCRUB_MAX_FPS);
  assert.equal(asked.times.length, 16);
  const slow = scrubPlan(a, { from_time: 1, to_time: 2, fps: 2 });
  assert.equal(slow.fps, SCRUB_MIN_FPS);

  const swapped = scrubPlan(a, { from_time: 2, to_time: 1 });
  assert.equal(swapped.from, 1);
  const oneSided = scrubPlan(a, { from_time: 3.8 });
  assert.equal(oneSided.from, 3.8);
  assert.ok(oneSided.to <= 4.15, 'not past the end');
  assert.match(scrubPlan(a, {}).error, /where the stretch starts/);
  assert.match(scrubPlan(a, { from_time: 1, to_time: 1.01 }).error, /too short/);
  assert.match(scrubPlan(a, { from_frame: 99 }).error, /no #99 frame/);

  // The sheet follows the video's shape: portrait 5x3, very wide 2x4.
  const tall = clip({ width: 720, height: 1280 });
  assert.equal(scrubMax(tall), 15);
  assert.equal(scrubPlan(tall, { from_time: 0, to_time: 1 }).times.length, 15);
  assert.equal(scrubMax(clip({ width: 2560, height: 1080 })), 8);
  assert.deepEqual(scrubGrid(4, 1280, 720), [2, 2]);
  assert.deepEqual(scrubGrid(9, 1280, 720), [3, 3]);
  assert.deepEqual(scrubGrid(3, 720, 1280), [4, 1]);
});

test('scrub tiles: a tagged frame keeps its tag, one between them says which it comes after, times to the hundredth', () => {
  const a = clip();
  assert.equal(scrubLabel(a, 0.4), 'clip.mp4 #3 frame');
  assert.equal(scrubLabel(a, 0.47), 'clip.mp4 after #3');
  assert.equal(scrubLabel(a, 0), 'clip.mp4 #1 frame');
  assert.equal(scrubLabel({ name: 'old.mp4', duration: 5, frames: [{ t: 0, data: 'x' }] }, 1.2), 'old.mp4', 'no tags: just the name');
  assert.equal(scrubTime(2.15), '0:02.15');
  assert.equal(scrubTime(65.5), '1:05.50');
});

test('the original gone: every reason names the video and says to attach it again; the CLI says the tools need the app', () => {
  const a = clip();
  for (const why of ['old', 'gone', 'failed']) {
    const t = goneText(a, why, 'disk full');
    assert.match(t, /^Error: /);
    assert.match(t, /clip\.mp4/);
    assert.match(t, /attach it again/);
    assert.match(t, /say plainly/);
  }
  assert.match(goneText(a, 'old'), /attached before Comedy Harness kept/);
  assert.match(goneText(a, 'failed', 'disk full'), /could not be kept.*disk full/);
  assert.match(goneText(a, 'gone'), /scratchpad was cleared|passed 2 GB/);
  assert.match(VIDEO_TOOLS_NEED_APP, /need the Comedy Harness app/);
  assert.match(VIDEO_TOOLS_NEED_APP, /no(ne)?\b.*browser|browser page, and the terminal has none/);
});

test('the tools as models see them, and the rule that says when to call them', () => {
  assert.deepEqual(VIDEO_TOOLS, ['inspect_frame', 'scrub_clip', 'diff_frames']);
  for (const n of VIDEO_TOOLS) {
    const d = VIDEO_TOOL_DEFS[n];
    assert.ok(d.description.length > 60, n);
    assert.equal(d.parameters.type, 'object');
    assert.ok(d.parameters.properties.video, `${n} takes a video name`);
    for (const p of Object.values(d.parameters.properties)) assert.ok(p.type && p.description, `${n}: every parameter is typed and described`);
  }
  assert.ok(VIDEO_TOOL_DEFS.inspect_frame.parameters.properties.region);
  assert.ok(VIDEO_TOOL_DEFS.scrub_clip.parameters.properties.fps);
  assert.ok(VIDEO_TOOL_DEFS.diff_frames.parameters.properties.to_frame);
  const seeing = videoToolsRule({ vision: true });
  for (const n of VIDEO_TOOLS) assert.ok(seeing.includes(n), n);
  const blind = videoToolsRule({ vision: false });
  assert.ok(blind.includes('inspect_frame') && blind.includes('diff_frames') && !blind.includes('scrub_clip'), 'no sheets for a model that cannot see');
  assert.match(shotNoteFor('scrub_clip', 'x'), /^The picture scrub_clip drew just now, from Comedy Harness, not typed by the user: x\.$/);
  assert.equal(KEEP_FILE_MAX, 200 * 1024 * 1024, 'the same as the attach limit');
  assert.equal(KEEP_ALL_MAX, 2 * 1024 * 1024 * 1024);
});

// ------------------------------------------------------------------ the store (lib/videokeep.js)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-videotools-'));
process.env.COMEDY_SCRATCH_DIR = path.join(tmp, 'Scratchpad'); // scratchRoot reads it on each call
const { keepVideo, keptVideoPath, keptDir, listKeptVideos, pruneKeptVideos, safeName, videoKeepRoutes } = await import('../../lib/videokeep.js');
const { listScratch, readChatNotes, scratchDir } = await import('../../lib/workfolders.js');
const DATA = path.join(tmp, 'data');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const bytes = (n, seed = 1) => Buffer.from(Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255));

test('keepVideo: into the chat\'s scratchpad under a content name, once per content; too big or empty is refused', async () => {
  const buf = bytes(5000);
  const k = await keepVideo(DATA, 'chat-a', 'clip.mp4', buf);
  assert.match(k.file, /^[a-f0-9]{12}-clip\.mp4$/);
  assert.equal(k.size, 5000);
  assert.equal(path.dirname(k.path), path.join(scratchDir(DATA, 'chat-a'), KEPT_FOLDER));
  assert.deepEqual(fs.readFileSync(k.path), buf);
  // The same bytes again (even read in chunks) are the same file.
  async function* chunks() { yield buf.subarray(0, 1000); yield buf.subarray(1000); }
  const again = await keepVideo(DATA, 'chat-a', 'clip.mp4', chunks());
  assert.equal(again.file, k.file);
  assert.equal(fs.readdirSync(keptDir(DATA, 'chat-a')).length, 1, 'no second copy and no part file left');
  await assert.rejects(keepVideo(DATA, 'chat-a', 'big.mp4', bytes(3000), { fileMax: 2000 }), (e) => e.status === 413 && /over/.test(e.message));
  await assert.rejects(keepVideo(DATA, 'chat-a', 'empty.mp4', Buffer.alloc(0)), (e) => e.status === 400);
  await assert.rejects(keepVideo(DATA, '', 'x.mp4', buf), /which chat/);
  assert.equal(fs.readdirSync(keptDir(DATA, 'chat-a')).filter((n) => n.startsWith('.part')).length, 0, 'refused uploads leave nothing behind');
});

test('safe names on every system, and only kept files can be read back', async () => {
  assert.equal(safeName('C:\\videos\\clip.mp4'), 'clip.mp4');
  assert.equal(safeName('../../etc/passwd'), 'passwd');
  assert.equal(safeName('a<b>c:d"e|f?g*h.mp4'), 'a_b_c_d_e_f_g_h.mp4');
  assert.equal(safeName('trailing dots. . '), 'trailing dots');
  assert.equal(safeName(''), 'video');
  assert.ok(safeName(`${'x'.repeat(300)}.mp4`).length <= 100);
  const k = await keepVideo(DATA, 'chat-b', 'b.webm', bytes(100, 7));
  assert.equal(keptVideoPath(DATA, 'chat-b', k.file), k.path);
  assert.equal(keptVideoPath(DATA, 'chat-a', k.file), null, 'another chat\'s file is not here');
  for (const bad of ['../x', `..\\${k.file}`, 'b.webm', `${k.file}/x`, '', 'zzzzzzzzzzzz-x.mp4']) assert.equal(keptVideoPath(DATA, 'chat-b', bad), null, bad);
  assert.equal(keptVideoPath(DATA, '', k.file), null);
});

test('the scratchpad\'s drafts and a chat\'s notes leave the kept videos out', async () => {
  const dir = scratchDir(DATA, 'chat-a');
  fs.writeFileSync(path.join(dir, 'draft.md'), 'hello');
  const names = (await listScratch(dir)).map((f) => f.name);
  assert.deepEqual(names, ['draft.md']);
  const notes = await readChatNotes(dir);
  assert.ok(!notes.files.some((f) => f.startsWith(KEPT_FOLDER)), 'not "files the chat made"');
});

test('pruning: every chat\'s kept videos together stay under the cap, the ones used longest ago go first', async (t) => {
  const data = path.join(tmp, 'prune-data');
  // A scratchpad of its own: the cap counts every chat's kept videos, the other tests' too.
  const before = process.env.COMEDY_SCRATCH_DIR;
  process.env.COMEDY_SCRATCH_DIR = path.join(tmp, 'PruneScratch');
  t.after(() => { process.env.COMEDY_SCRATCH_DIR = before; });
  const old = Date.now() / 1000 - 3600;
  const a = await keepVideo(data, 'p1', 'one.mp4', bytes(400, 1));
  fs.utimesSync(a.path, old, old);
  const b = await keepVideo(data, 'p2', 'two.mp4', bytes(400, 2));
  fs.utimesSync(b.path, old + 60, old + 60);
  // Reading one counts as using it.
  keptVideoPath(data, 'p1', a.file, { touch: true });
  await new Promise((r) => setTimeout(r, 50));
  const c = await keepVideo(data, 'p3', 'three.mp4', bytes(400, 3), { allMax: 900 });
  assert.ok(fs.existsSync(c.path), 'the new one stays');
  assert.ok(fs.existsSync(a.path), 'the one just read stays');
  assert.ok(!fs.existsSync(b.path), 'the one used longest ago went');
  assert.equal((await listKeptVideos(data)).length, 2);
  assert.deepEqual(await pruneKeptVideos(data, 10_000), []);
});

// Two test frames: the second has a red square and a moved bar.
function framePng(w, h, paint) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const c = paint(x, y); data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255; }
  return encodePng({ width: w, height: h, data }).toString('base64');
}
const grey = [40, 40, 48];
const frameA = framePng(240, 120, (x, y) => (y >= 90 && y < 100 && x >= 20 && x < 80 ? [255, 255, 255] : grey));
const frameB = framePng(240, 120, (x, y) => (x >= 150 && x < 190 && y >= 20 && y < 60 ? [230, 20, 30] : y >= 90 && y < 100 && x >= 20 && x < 80 ? [255, 255, 255] : grey));

test('compareFrames: changed areas largest first, in the original\'s pixels when the frames were a scaled part of it', async () => {
  const r = await compareFrames({ name: 'clip.mp4 #1 frame', data: frameA }, { name: 'clip.mp4 #9 frame', data: frameB }, { ocr: false });
  assert.match(r.text, /Visual comparison: "clip\.mp4 #1 frame" \(240 × 120\) vs "clip\.mp4 #9 frame"/);
  assert.match(r.text, /Changed areas/);
  const box = r.diff.regions[0].box;
  assert.ok(Math.abs(box.x - 150) <= 4 && Math.abs(box.y - 20) <= 4 && Math.abs(box.w - 40) <= 6 && Math.abs(box.h - 40) <= 6, JSON.stringify(box));
  assert.ok(r.diff.changedPct > 0.04 && r.diff.changedPct < 0.08);
  // A region of a bigger frame, made half as big: boxes come back in the frame's pixels.
  const s = await compareFrames({ name: 'a', data: frameA }, { name: 'b', data: frameB }, { ocr: false, offset: { x: 1000, y: 500 }, scale: 0.5 });
  const sb = s.diff.regions[0].box;
  assert.ok(Math.abs(sb.x - 1300) <= 8 && Math.abs(sb.y - 540) <= 8 && Math.abs(sb.w - 80) <= 12, JSON.stringify(sb));
  assert.equal(s.diff.width, 480);
  assert.match(s.text, /\(480 × 240\)/);
  const same = await compareFrames({ name: 'a', data: frameA }, { name: 'b', data: frameA }, { ocr: false });
  assert.match(same.text, /100\.0% identical/);
  await assert.rejects(compareFrames({ name: 'a', data: 'bm90IGEgcGljdHVyZQ==' }, { name: 'b', data: frameA }, { ocr: false }), /could not be opened/);
});

test('the routes: keep, read back, gone, too big, bad names, compare', async (t) => {
  const data = path.join(tmp, 'route-data');
  const handler = videoKeepRoutes(data, { fileMax: 4000 });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (!(await handler(req, res, url))) { res.writeHead(418); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const body = bytes(3000, 9);
  const kept = await (await fetch(`${base}/api/videos/keep?chat=r1&name=${encodeURIComponent('my clip.mp4')}`, { method: 'POST', body })).json();
  assert.match(kept.file, /^[a-f0-9]{12}-my clip\.mp4$/);
  assert.equal(kept.size, 3000);
  const back = await fetch(`${base}/api/videos/kept?chat=r1&file=${encodeURIComponent(kept.file)}`);
  assert.equal(back.status, 200);
  assert.deepEqual(Buffer.from(await back.arrayBuffer()), body);
  const gone = await fetch(`${base}/api/videos/kept?chat=r2&file=${encodeURIComponent(kept.file)}`);
  assert.equal(gone.status, 404);
  assert.equal((await gone.json()).gone, true);
  assert.equal((await fetch(`${base}/api/videos/kept?chat=r1&file=..%2F..%2Fsettings.json`)).status, 404);
  const big = await fetch(`${base}/api/videos/keep?chat=r1&name=big.mp4`, { method: 'POST', body: bytes(5000) });
  assert.equal(big.status, 413);
  assert.equal((await fetch(`${base}/api/videos/keep?name=x.mp4`, { method: 'POST', body })).status, 400, 'which chat?');
  const cmp = await (await fetch(`${base}/api/videos/compare`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a: { name: 'A', data: frameA }, b: { name: 'B', data: `data:image/png;base64,${frameB}` }, offset: { x: 10, y: 10 } }) })).json();
  assert.ok(cmp.diff.regions.length >= 1);
  assert.ok(Math.abs(cmp.diff.regions[0].box.x - 160) <= 5);
  assert.equal((await fetch(`${base}/api/videos/compare`, { method: 'POST', body: '{"a":{}}' })).status, 400);
  assert.equal((await fetch(`${base}/api/other`)).status, 418, 'other routes are left alone');
});

// ------------------------------------------------------------------ the wiring
test('the page: the tools are offered while a chat has a video, run in the page and kept files are sent when a message is', () => {
  const app = read('public/app.js');
  assert.match(app, /from '\/plugins\/videotools\.js'/);
  assert.match(app, /Object\.assign\(TOOL_DEFS, VIDEO_TOOL_DEFS\)/);
  assert.match(app, /if \(chatVideos\(s\.messages\)\.length\) names\.push\('inspect_frame', 'diff_frames', \.\.\.\(hasCap\(model, 'vision'\) \? \['scrub_clip'\] : \[\]\)\)/);
  assert.match(app, /if \(VIDEO_TOOL_SET\.has\(n\)\) return true;/, 'loaded at once while offered');
  const dispatch = app.indexOf('if (VIDEO_TOOL_SET.has(tc.name)) return runVideoTool(s, tc, run);');
  assert.ok(dispatch > 0 && dispatch < app.indexOf('if (STUDIO_TOOLS.has(tc.name) && !(s.mode === \'plan\''), 'before the mode checks that would refuse it');
  assert.match(app, /keepVideos\(s, atts\);/);
  assert.match(app, /rememberVideoFile\(a\.id, file\);/);
  assert.match(app, /videoToolsRule\(\{ vision: hasNativeVision \}\)/);
  assert.match(app, /shotMsg\.shotNote \? `\[\$\{shotMsg\.shotNote\}\]`/, 'a tool\'s picture says what it is');
  assert.match(app, /CLIENT_TOOLS = new Set\(\[[^\]]*\.\.\.VIDEO_TOOLS\]\)/, 'never asked about');
  // The same video element, canvas and sheet drawing as when the video was attached.
  for (const fn of ['inspectFrame', 'scrubClip', 'diffFrames']) {
    const body = app.slice(app.indexOf(`async function ${fn}(`), app.indexOf('\n}\n', app.indexOf(`async function ${fn}(`)));
    assert.match(body, /extractVideoFrames\(blob/, fn);
  }
  assert.match(app.slice(app.indexOf('async function scrubClip('), app.indexOf('async function diffFrames(')), /drawSheet\(a, page, grid\)/);
  assert.match(app, /'\/api\/videos\/compare'/);
  assert.match(read('lib/vision/see.js'), /from '\.\.\/\.\.\/public\/imageregion\.js'/);
  assert.match(read('server.js'), /if \(await videoRoutes\(req, res, url\)\) return;/);
});

test('the CLI: no video tools offered, a call by name is answered that they need the app', () => {
  const cli = read('cli.js');
  assert.match(cli, /const CLI_HARNESS = new Set\(\[[^\]]*\.\.\.VIDEO_TOOLS\]\)/);
  assert.match(cli, /if \(VIDEO_TOOLS\.includes\(tc\.name\)\) return \{ ok: false, output: VIDEO_TOOLS_NEED_APP \};/);
  assert.match(cli, /if \(list\.some\(\(a\) => a\.kind === 'video'\)\) text \+= `\\n\\n\[\$\{VIDEO_TOOLS_NEED_APP\}\]`;/);
  const defs = cli.slice(cli.indexOf('const CLI_TOOL_DEFS = ['), cli.indexOf('const CLI_READ_ONLY'));
  for (const n of VIDEO_TOOLS) assert.ok(!defs.includes(`'${n}'`), `${n} is not in the CLI's catalog`);
});

test('CLI E2E: a video attached in the terminal gets the plain note, and a video tool called by name says it needs the app', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-videotools-cli-'));
  const dataDir = path.join(dir, 'data');
  const ws = path.join(dir, 'ws');
  fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  const mp4 = path.join(ws, 'sample.mp4');
  fs.writeFileSync(mp4, Buffer.from('00000018667479706d703432', 'hex'));
  const requests = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body = null; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ }
      if (!req.url.endsWith('/chat/completions')) { res.writeHead(404); res.end(); return; }
      requests.push(body);
      const hasResult = (body?.messages || []).some((m) => m.role === 'tool');
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const delta = hasResult ? { content: 'Looking closer needs the app.' } : { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'inspect_frame', arguments: '{"frame":3}' } }] };
      res.write(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: hasResult ? 'stop' : 'tool_calls' }], usage: { prompt_tokens: 50, completion_tokens: 5 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(async () => { await new Promise((r) => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ apiKeys: { deepseek: 'k-ds' }, providerUrls: { deepseek: `http://127.0.0.1:${server.address().port}` }, ollamaUrl: 'http://127.0.0.1:1' }), 'utf8');
  const env = { ...process.env, COMEDY_DATA: dataDir, COMEDY_SCRATCH_DIR: path.join(dir, 'Scratchpad'), COMEDY_OUTPUT_DIR: path.join(dir, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0' };
  const r = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', '--bare', '--mode', 'agent', '--perm', 'turbo', '--dir', ws, '--model', 'deepseek:deepseek-v4-pro', '--attach', mp4, '--output-format', 'json', 'What happens at frame 3?'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(requests.length >= 2, `the model was asked again after the tool (${requests.length})`);
  const first = JSON.stringify(requests[0].messages);
  assert.ok(first.includes('need the Comedy Harness app'), 'the attached video\'s note says so');
  assert.ok(!(requests[0].tools || []).some((x) => VIDEO_TOOLS.includes(x.function?.name)), 'not offered in the terminal');
  const toolMsg = requests[1].messages.find((m) => m.role === 'tool');
  assert.ok(toolMsg && toolMsg.content.includes('need the Comedy Harness app'), JSON.stringify(toolMsg));
});
