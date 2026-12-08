// Video frames plugin (public/plugins/videoframes.js) and picture numbers (public/plugins/imagetags.js): frame times
// at 5 per second, the repeat check, key frames, contact sheet plans, the notes and tags a model gets, the order
// note for Ollama, picture numbers that never shift, and "image 4-9" / "frame 12" read in the app's languages.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FRAME_FPS,
  MAX_FRAMES,
  OLD_VIDEO_FRAMES,
  videoFramesOn,
  frameTimes,
  sameFrame,
  frameTag,
  numberRanges,
  keyFrames,
  framesForModel,
  gridShape,
  sheetBudget,
  sheetPlan,
  tileTime,
  tileLabel,
  sheetLabel,
  frameLabel,
  videoFramesNote,
} from '../../public/plugins/videoframes.js';
import { numberImages, pictureRefs, pictureRefsNote, imagesListNote, imageTag } from '../../public/plugins/imagetags.js';
import { buildAttachmentParts } from '../../public/wire.js';

const claude = { provider: 'anthropic', name: 'claude-sonnet-4-6', wire: 'anthropic', vision: 1 };
const gemma4 = { provider: 'ollama', name: 'gemma4:e4b', caps: ['completion', 'tools', 'vision'] };
const deepseek = { provider: 'deepseek', name: 'deepseek-v4-pro', wire: 'openai', caps: ['completion', 'tools'] };

// A video as the plugin stores it: frame n at (n-1)/5 s; `repeatsOf` frames that look the same as the one before.
function pluginVideo({ name = 'clip.mp4', count = 46, repeats = [], width = 1280, height = 720, spread = false } = {}) {
  const frames = [];
  let lastKept = 1;
  for (let n = 1; n <= count; n++) {
    const t = Number(((n - 1) / FRAME_FPS).toFixed(3));
    if (repeats.includes(n)) frames.push({ n, t, same: lastKept });
    else { frames.push({ n, t, data: `F${n}`, d: n % 7 }); lastKept = n; }
  }
  return { id: 'v1', kind: 'video', name, mime: 'video/mp4', duration: count / FRAME_FPS, width, height, fps: FRAME_FPS, spread, frames };
}

const texts = (parts) => parts.filter((p) => p.type === 'text').map((p) => p.text);
const pics = (parts) => parts.filter((p) => p.type === 'image_url').map((p) => p.image_url.url);

test('frame times: one every 0.2 s while the video lasts, spread over long videos, never past the end', () => {
  const short = frameTimes(9.2);
  assert.equal(short.times.length, 46);
  assert.equal(short.fps, 5);
  assert.deepEqual(short.times.slice(0, 4), [0, 0.2, 0.4, 0.6]);
  assert.ok(short.times.at(-1) <= 9.2 - 0.05);
  assert.equal(frameTimes(1).times.length, 5, 'one second is 5 frames, not 6');
  assert.equal(frameTimes(0.1).times.length, 1);

  const long = frameTimes(120);
  assert.equal(long.times.length, MAX_FRAMES);
  assert.equal(long.fps, 2.5, 'a two-minute video is spread over its whole length');
  assert.ok(long.times.at(-1) > 115 && long.times.at(-1) <= 119.95);

  assert.deepEqual(frameTimes(NaN).times, [0]);
  assert.deepEqual(frameTimes(0).times, [0]);
});

test('the repeat check: compression noise is the same frame, a few changed cells are not', () => {
  const base = Array.from({ length: 64 * 36 }, (_, i) => (i * 37) % 256);
  const noise = base.map((v, i) => (i % 3 === 0 ? Math.min(255, v + 1) : v));
  assert.equal(sameFrame(base, noise), true);
  const typed = base.slice();
  typed[500] = (typed[500] + 40) % 256; // one letter typed in a screen recording
  assert.equal(sameFrame(base, typed), false);
  const fade = base.map((v) => Math.min(255, v + 2)); // every cell a little brighter: a fade, not a still
  assert.equal(sameFrame(base, fade), false);
  assert.equal(sameFrame(base, base.slice(1)), false);
  assert.equal(sameFrame(null, base), false);
});

test('tags, ranges and times read the same everywhere', () => {
  assert.equal(frameTag('clip.mp4', 12), 'clip.mp4 #12 frame');
  assert.equal(numberRanges([3, 1, 2, 4, 7, 10, 11, 12, 12]), '#1–#4, #7, #10–#12');
  assert.equal(tileTime(62.34), '1:02.3');
  assert.equal(tileTime(0.6), '0:00.6');
  assert.equal(tileLabel('clip.mp4', { n: 4, until: 9 }), 'clip.mp4 #4 frame = #5–#9');
  assert.equal(tileLabel('clip.mp4', { n: 4, until: 5 }), 'clip.mp4 #4 frame = #5');
  assert.equal(tileLabel('clip.mp4', { n: 4, until: 4 }), 'clip.mp4 #4 frame');
  assert.equal(frameLabel('clip.mp4', { n: 4, until: 9 }), '[clip.mp4 #4 frame; #5–#9 look the same]');
  assert.equal(frameLabel('clip.mp4', { n: 4, until: 5 }), '[clip.mp4 #4 frame; #5 looks the same]');
  assert.equal(frameLabel('clip.mp4', { n: 4, until: 4 }), '[clip.mp4 #4 frame]');
  assert.equal(sheetLabel('clip.mp4', [{ n: 10 }, { n: 11 }, { n: 13 }], 1, 6), '[Sheet 2 of 6 of clip.mp4: #10–#11, #13, left to right then top to bottom; each frame\'s tag is written under it]');
  assert.match(sheetLabel('clip.mp4', [{ n: 1 }], 0, 1), /^\[Sheet of clip\.mp4: #1,/);
  assert.equal(videoFramesOn({}), true);
  assert.equal(videoFramesOn(undefined), true);
  assert.equal(videoFramesOn({ videoFrames: false }), false);
});

test('repeats are kept as numbers only, and the frame before them says which numbers it stands for', () => {
  const v = pluginVideo({ count: 12, repeats: [5, 6, 7, 8, 9, 12] });
  const all = framesForModel(v);
  assert.equal(all.total, 12);
  assert.equal(all.unique, 6);
  assert.equal(all.thinned, false);
  assert.deepEqual(all.frames.map((f) => [f.n, f.until]), [[1, 1], [2, 2], [3, 3], [4, 9], [10, 10], [11, 12]]);
});

test('key frames: first, last, one every 5 seconds, then the biggest changes, in order', () => {
  const v = pluginVideo({ count: 150 }); // 30 s
  const kept = framesForModel(v).frames;
  const picked = keyFrames(kept, 10);
  assert.equal(picked.length, 10);
  assert.equal(picked[0].n, 1);
  assert.equal(picked.at(-1).n, 150);
  for (let b = 0; b < 6; b++) assert.ok(picked.some((f) => Math.floor(f.t / 5) === b), `a frame from ${b * 5}-${b * 5 + 5} s`);
  assert.deepEqual(picked.map((f) => f.n), [...picked.map((f) => f.n)].sort((a, b) => a - b));
  assert.equal(keyFrames(kept, 1).length, 1);
  assert.equal(keyFrames(kept, 500).length, 150);

  const fewer = keyFrames(kept, 4); // fewer than the 5-second buckets: still spread from start to end
  assert.equal(fewer.length, 4);
  assert.equal(fewer[0].n, 1);
  assert.equal(fewer.at(-1).n, 150);
});

test('contact sheets: small grid for a few frames, 3x3 while it fits, 4x4 and key frames past that', () => {
  const few = sheetPlan(pluginVideo({ count: 4 }));
  assert.deepEqual(few.grid, [2, 2]);
  assert.equal(few.pages.length, 1);

  const mid = sheetPlan(pluginVideo({ count: 46 }), 30);
  assert.deepEqual(mid.grid, [3, 3]);
  assert.equal(mid.pages.length, 6);
  assert.equal(mid.pages.flat().length, 46);
  assert.equal(mid.thinned, false);

  const tight = sheetPlan(pluginVideo({ count: 300 }), 2);
  assert.deepEqual(tight.grid, [4, 4]);
  assert.equal(tight.pages.length, 2);
  assert.equal(tight.pages.flat().length, 32);
  assert.equal(tight.thinned, true);
  assert.equal(tight.unique, 300);

  assert.equal(gridShape(1080, 1920), 'portrait');
  assert.deepEqual(sheetPlan(pluginVideo({ count: 20, width: 1080, height: 1920 })).grid, [4, 2]);
  assert.equal(gridShape(2560, 1080), 'wide');
  assert.equal(gridShape(1000, 1000), 'square');

  assert.equal(sheetBudget(200000), 30);
  assert.equal(sheetBudget(32000), 7);
  assert.equal(sheetBudget(4000), 1);
  assert.equal(sheetBudget(200000, { recent: false }), 1);
});

test('the note says the rate, the numbering, the repeats, a spread or cut-short video, and no sound', () => {
  const v = pluginVideo({ count: 12, repeats: [5, 6] });
  const note = videoFramesNote(v, sheetPlan(v));
  assert.match(note, /^<attachment name="clip\.mp4" kind="video" duration="2\.4s">/);
  assert.match(note, /one every 0\.2 s \(5 per second\), 12 frames in all, numbered #1 to #12/);
  assert.match(note, /tiled 3×3 on 2 sheets/);
  assert.match(note, /"clip\.mp4 #N frame"/);
  assert.match(note, /2 frames looked the same as the frame before and are not shown again: #5–#6 = #4/);
  assert.match(note, /sound track is not included/);
  assert.doesNotMatch(note, /come in this order/);

  const ollama = videoFramesNote(v, sheetPlan(v), { perPicture: false });
  assert.match(ollama, /The sheets come in this order: sheet 1 = #1–#4, #7–#11; sheet 2 = #12\./);

  const long = { ...pluginVideo({ count: 300 }), spread: true, fps: 2.5, readTo: 80.4 };
  const thin = videoFramesNote(long, sheetPlan(long, 2));
  assert.match(thin, /spread over the whole video/);
  assert.match(thin, /Reading the video stopped early: the frames go up to 80\.4 s/);
  assert.match(thin, /Only 32 of its 300 different frames fit/);
});

test('pictures are tagged after each one; a video goes as its sheets, each followed by what it holds', () => {
  const img1 = { id: 'a', kind: 'image', name: 'before.png', mime: 'image/png', data: 'AAA' };
  const img2 = { id: 'b', kind: 'image', name: 'after.png', mime: 'image/png', data: 'BBB' };
  const v = pluginVideo({ count: 12, repeats: [5, 6] });
  const numbers = numberImages([], [img1, img2]);
  const drawn = (a) => { const plan = sheetPlan(a); return { plan, images: plan.pages.map((_, i) => `SHEET${i + 1}`) }; };

  const { parts, textNotes } = buildAttachmentParts([img1, img2, v], claude, { numbers, videoFrames: true, sheets: drawn });
  assert.deepEqual(parts.map((p) => (p.type === 'text' ? p.text : p.image_url.url.slice(-6))), [
    '64,AAA', '[Image 1]',
    '64,BBB', '[Image 2]',
    'SHEET1', sheetLabel('clip.mp4', drawn(v).plan.pages[0], 0, 2),
    'SHEET2', sheetLabel('clip.mp4', drawn(v).plan.pages[1], 1, 2),
  ]);
  assert.equal(textNotes.length, 1);
  assert.match(textNotes[0], /tiled 3×3 on 2 sheets/);

  // Before the sheets are drawn: key frames, one picture each, each followed by its tag.
  const early = buildAttachmentParts([v], claude, { numbers, videoFrames: true, sheetsAllowed: 3 });
  assert.equal(pics(early.parts).length, 3);
  assert.deepEqual(texts(early.parts), ['[clip.mp4 #1 frame]', '[clip.mp4 #4 frame; #5–#6 look the same]', '[clip.mp4 #12 frame]']);
  assert.match(early.textNotes[0], /Each picture is followed by its tag "clip\.mp4 #N frame"/);
});

test('Ollama: no text between pictures, so a note lists them in order', () => {
  const img = { id: 'a', kind: 'image', name: 'cat.png', mime: 'image/png', data: 'AAA' };
  const v = pluginVideo({ count: 12 });
  const numbers = numberImages([], [img]);
  const drawn = (a) => { const plan = sheetPlan(a); return { plan, images: plan.pages.map(() => 'S') }; };
  const { parts, textNotes } = buildAttachmentParts([img, v], gemma4, { numbers, videoFrames: true, sheets: drawn, perPicture: false });
  assert.equal(texts(parts).length, 0);
  assert.equal(pics(parts).length, 3);
  assert.match(textNotes[0], /The sheets come in this order: sheet 1 = #1–#9; sheet 2 = #10–#12\./);
  assert.equal(textNotes.at(-1), '[The pictures with this message come in this order: Image 1 (cat.png); clip.mp4 sheet 1; clip.mp4 sheet 2.]');
});

test('plugin off: a plugin video gives its 8 key frames with the old note; models that cannot see get text', () => {
  const v = pluginVideo({ count: 46 });
  const off = buildAttachmentParts([v], claude, { videoFrames: false });
  assert.equal(pics(off.parts).length, OLD_VIDEO_FRAMES);
  assert.match(off.textNotes[0], /Shown as 8 still frames at 0\.0s, .*; the sound track is not included\./);
  assert.equal(texts(off.parts).length, 0);

  const blind = buildAttachmentParts([v], deepseek, { videoFrames: true });
  assert.equal(blind.parts.length, 0);
  assert.match(blind.textNotes[0], /This model cannot see video or images\./);

  const img = { id: 'a', kind: 'image', name: 'cat.png', data: 'AAA' };
  assert.equal(buildAttachmentParts([img], deepseek, { numbers: numberImages([], [img]) }).parts.length, 0);
  assert.equal(buildAttachmentParts([img], claude, {}).parts.length, 0, 'without numbers the caller adds pictures itself');
});

test('picture numbers: attach order per chat, kept when sent, so dropping old messages never renumbers', () => {
  const a = { kind: 'image', name: 'a.png' };
  const b = { kind: 'image', name: 'b.png' };
  const c = { kind: 'image', name: 'c.png', no: 3 };
  const v = { kind: 'video', name: 'clip.mp4' };
  const messages = [
    { role: 'user', attachments: [a, v, b] },
    { role: 'assistant', attachments: [{ kind: 'image', name: 'not-counted.png' }] },
    { role: 'user', attachments: [c] },
  ];
  const nums = numberImages(messages, [{ kind: 'image', name: 'd.png' }]);
  assert.deepEqual([...nums.values()], [1, 2, 3, 4]);
  assert.equal(nums.has(v), false);

  const later = numberImages([{ role: 'user', attachments: [c] }]); // the first message was folded away
  assert.equal(later.get(c), 3);
  const pending = { kind: 'image', name: 'e.png' };
  assert.equal(numberImages([{ role: 'user', attachments: [c] }], [pending]).get(pending), 4);

  assert.equal(imagesListNote([a, v, b], nums), '[Pictures with this message: Image 1 (a.png), Image 2 (b.png).]');
  assert.equal(imagesListNote([v], nums), '');
  assert.equal(imageTag(7), 'Image 7');
});

test('what a message points at: image numbers, ranges and lists, in the app\'s languages', () => {
  const nums = (text, kind = 'image') => pictureRefs(text).filter((r) => r.kind === kind).map((r) => r.nums);
  assert.deepEqual(nums('Do it like image 1, currently it look like image 2'), [[1], [2]]);
  assert.deepEqual(nums('Use image 4 to 9 as reference'), [[4, 5, 6, 7, 8, 9]]);
  assert.deepEqual(nums('use images 4-9'), [[4, 5, 6, 7, 8, 9]]);
  assert.deepEqual(nums('compare img 1 and 3'), [[1, 3]]);
  assert.deepEqual(nums('usa la imagen 2 a 4'), [[2, 3, 4]]);
  assert.deepEqual(nums('images 2 & 5'), [[2, 5]]);
  assert.deepEqual(nums('picture #2, pic 5'), [[2], [5]]);
  assert.deepEqual(nums('pakai gambar 4 sampai 9'), [[4, 5, 6, 7, 8, 9]]);
  assert.deepEqual(nums('usa la imagen 2 y 3'), [[2, 3]]);
  assert.deepEqual(nums('wie Bild 3'), [[3]]);
  assert.deepEqual(nums('как на картинке 2'), [[2]]);
  assert.deepEqual(nums('画像2みたいに'), [[2]]);
  assert.deepEqual(nums('이미지 4~9 참고'), [[4, 5, 6, 7, 8, 9]]);
  assert.deepEqual(nums('像第2张图片那样'), [[2]]);
  assert.deepEqual(nums('2枚目の画像'), [[2]]);

  const last = pictureRefs('make it like the last image');
  assert.equal(last.length, 1);
  assert.equal(last[0].last, true);
  assert.equal(pictureRefs('the first picture').at(0).first, true);
  assert.equal(pictureRefs('gambar terakhir').at(0).last, true);

  // Not references: counts, sizes, code.
  assert.deepEqual(pictureRefs('I have 4 images'), []);
  assert.deepEqual(pictureRefs('a screenshot 1920x1080'), []);
  assert.deepEqual(pictureRefs('the frame 30fps one'), []);
  assert.deepEqual(pictureRefs('see `image 2` in ```\nimage 3\n```'), []);
});

test('what a message points at: video frames by number, range, tag, and in other languages', () => {
  const frames = (text) => pictureRefs(text).filter((r) => r.kind === 'frame').map((r) => r.nums);
  assert.deepEqual(frames('what happens in frame 12?'), [[12]]);
  assert.deepEqual(frames('frames 10-14'), [[10, 11, 12, 13, 14]]);
  assert.deepEqual(frames('look at clip.mp4 #3 frame'), [[3]]);
  assert.deepEqual(frames('#10-#12 frame'), [[10, 11, 12]]);
  assert.deepEqual(frames('кадр 12'), [[12]]);
  assert.deepEqual(frames('第 12 帧'), [[12]]);
  assert.deepEqual(frames('12번째 프레임'), [[12]]);
  assert.deepEqual(frames('fotograma 7'), [[7]]);
  assert.equal(pictureRefs('look at clip.mp4 #3 frame')[0].file, 'clip.mp4');
});

test('the hidden note names the pictures and frames, and says when one does not exist', () => {
  const a = { kind: 'image', name: 'before.png' };
  const b = { kind: 'image', name: 'after.png' };
  const images = numberImages([{ role: 'user', attachments: [a, b] }]);
  const v = pluginVideo({ count: 12, repeats: [5, 6] });

  const note = pictureRefsNote('Do it like image 1, currently it look like image 2', { images, videos: [v] });
  assert.equal(note, '[Comedy Harness: the pictures this message points at. "image 1" means Image 1 (before.png). "image 2" means Image 2 (after.png).]');

  assert.match(pictureRefsNote('use image 7', { images }), /There is no Image 7 in this chat: its pictures are Image 1 to Image 2\. Say so instead of guessing\./);
  assert.match(pictureRefsNote('the last image', { images }), /"the last image" means Image 2 \(after\.png\)/);

  const frames = pictureRefsNote('frames 4-6', { images, videos: [v] });
  assert.match(frames, /"frames 4-6" means "clip\.mp4 #4 frame" to "clip\.mp4 #6 frame" \(0\.6 s to 1\.0 s\)\./);
  assert.match(frames, /#5 looks the same as #4; #6 looks the same as #4/);
  assert.match(pictureRefsNote('frame 40', { videos: [v] }), /clip\.mp4 has frames #1 to #12; there is no #40\./);

  assert.equal(pictureRefsNote('hello there', { images, videos: [v] }), '');
  assert.equal(pictureRefsNote('image 2', {}), '', 'no pictures in the chat: nothing to say');
});
