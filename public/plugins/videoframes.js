// Hidden plugin: video frames at 5 per second, for every AI that sees pictures (app, helpers and the CLI's chats).
// Settings → General has its one switch ("videoFrames", on by default).
//
// A video attached in the app becomes its frames: the picture nearest every 0.2 s (EveryInk's "video to frames" at
// 5 fps, ffmpeg's fps=5:round=near), each one followed by its tag "<file> #N frame" in what the model gets, so the
// model sees the whole video before it answers and the user can talk about any frame by its number.
//
// Kept light, because a video is many pictures (the user asked for it to be light; the sheets and the key frames
// follow a write-up Gemini gave them, 2026-12-08):
//   - small frames: longest side 512 px, JPEG at 72%;
//   - a frame that looks the same as the last one kept is not stored or sent again (EveryInk's "smart" mode, after
//     ffmpeg's mpdecimate: each frame is compared with the last KEPT one, so a slow fade still counts as a change);
//     the kept frame's tag says which frame numbers it stands for;
//   - at most 300 frames (EveryInk's cap); a video longer than a minute is spread over its whole length instead of
//     being cut off;
//   - the frames go to the model tiled on contact sheets (2x2 to 4x4, by how many there are), each frame's tag
//     written under its tile, so a minute of video is a few pictures, not hundreds;
//   - a model gets as many sheets as fit about a third of its context window; when not every frame fits, it gets the
//     key frames (first, last, one per 5 s, then the ones that change most), and the video of an older message (past
//     the latest few) one sheet of them.
// The sheets are drawn in the page before each request (public/modelpictures.js prepareVideoSheets); until they are, the key frames go
// one picture each. Turned off, a video gives up to 8 still frames, exactly as before. No browser or Node APIs here.

export const FRAME_FPS = 5;
export const MAX_FRAMES = 300;
export const FRAME_SIDE = 512;
export const FRAME_QUALITY = 0.72;
export const OLD_VIDEO_FRAMES = 8; // a video while the plugin is off, and built-in vision's look at a video
// The duplicate check compares a 64x36 grey copy of each frame: big enough that a few typed letters in a screen
// recording count as a change, small enough to be free.
export const SIG_W = 64;
export const SIG_H = 36;

export const videoFramesOn = (settings) => settings?.videoFrames !== false;

// When to take each frame: every 1/fps seconds from 0 while the video lasts, the last one a little before the end
// (the very end often has no picture to decode). More than `max` frames: `max` of them spread over the whole video.
export function frameTimes(duration, { fps = FRAME_FPS, max = MAX_FRAMES } = {}) {
  const effFps = Number.isFinite(Number(fps)) && Number(fps) > 0 ? Number(fps) : FRAME_FPS;
  const effMax = Number.isFinite(Number(max)) && Number(max) >= 1 ? Math.floor(Number(max)) : MAX_FRAMES;
  const d = Number(duration);
  if (!Number.isFinite(d) || d <= 0) return { times: [0], fps: effFps };
  let count = Math.max(1, Math.ceil(d * effFps - 1e-6));
  let step = 1 / effFps;
  if (count > effMax) { count = effMax; step = d / effMax; }
  const last = Math.max(0, d - 0.05);
  const times = [];
  for (let i = 0; i < count; i++) times.push(Math.min(last, Number((i * step).toFixed(3))));
  return { times, fps: Math.round((1 / step) * 100) / 100 };
}

// Two grey copies (arrays of 0-255, the same size) look the same: no cell moved by 10 levels and the average change
// is under one level (video compression noise on a still picture stays far below both).
export function sameFrame(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return false;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d >= 10) return false;
    sum += d;
  }
  return sum / a.length < 1;
}

export const frameTag = (name, n) => `${name} #${n} frame`;

// "#1–#4, #7, #10–#12" for [1, 2, 3, 4, 7, 10, 11, 12].
export function numberRanges(nums, prefix = '#') {
  const list = [...new Set((nums || []).map(Number).filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
    out.push(j > i ? `${prefix}${list[i]}–${prefix}${list[j]}` : `${prefix}${list[i]}`);
    i = j;
  }
  return out.join(', ');
}

// Every frame of a video attachment with its number: frames made by this plugin carry n (and `same` on a repeat,
// with no picture); the 8 still frames of older chats are numbered in order.
export function numberedFrames(a) {
  return (Array.isArray(a?.frames) ? a.frames : []).filter((f) => f && (f.data || f.same)).map((f, i) => ({ ...f, n: Number(f.n) || i + 1 }));
}

// Which frames to keep when not all of them fit (after Gemini's "budget-capped pruning", 2026-12-08): the first and
// the last, one per 5 seconds so a still part doesn't vanish, then the frames that changed most (d: how much a frame
// differs from the last kept one, measured when the video was read). Frames without d count as small changes.
export function keyFrames(kept, want) {
  if (!kept.length || want <= 0) return [];
  if (want >= kept.length) return kept.slice();
  if (want <= 1) return [kept[0]];
  const pick = new Set([kept[0], kept.at(-1)]);
  const buckets = new Map();
  for (const f of kept) {
    const b = Math.floor((Number(f.t) || 0) / 5);
    if (!buckets.has(b) || (Number(f.d) || 0) > (Number(buckets.get(b).d) || 0)) buckets.set(b, f);
  }
  const floor = [...buckets.values()];
  if (floor.length + pick.size > want) {
    for (let i = 0; pick.size < want && i < want; i++) pick.add(floor[Math.round((i * (floor.length - 1)) / Math.max(1, want - 1))]);
  } else for (const f of floor) pick.add(f);
  const rest = kept.filter((f) => !pick.has(f)).sort((a, b) => (Number(b.d) || 0) - (Number(a.d) || 0) || a.n - b.n);
  for (const f of rest) { if (pick.size >= want) break; pick.add(f); }
  return [...pick].sort((a, b) => a.n - b.n);
}

// The frames a model gets from one video: only ones with a picture, at most `budget` of them (0 = all), the key
// frames when they don't all fit. Each one says through which frame number it stands (`until`: the repeats right
// after it). { frames: [{ n, t, data, until }], total, unique, thinned }
export function framesForModel(a, budget = 0) {
  const all = numberedFrames(a);
  const kept = all.filter((f) => f.data);
  const lastRepeat = new Map();
  for (const f of all) if (!f.data && f.same) lastRepeat.set(Number(f.same), Math.max(lastRepeat.get(Number(f.same)) || 0, f.n));
  const pick = budget > 0 ? keyFrames(kept, budget) : kept;
  return {
    frames: pick.map((f) => ({ ...f, until: lastRepeat.get(f.n) || f.n })),
    total: all.length,
    unique: kept.length,
    thinned: pick.length < kept.length,
  };
}

// ---- contact sheets (after Gemini's "grid stitching", 2026-12-08): the frames go to the model tiled into a few
// pictures, each frame's tag written under its tile ("clip.mp4 #12 frame" and its time), read left to right, then
// top to bottom. Tiles stay at the frames' own size (up to 512 px) on a sheet up to 1536 px wide, so nothing is lost
// up to 3x3, and a minute of video is a handful of pictures instead of hundreds: under every provider's limit on
// pictures per request (Claude's API takes 100), and cheaper for models that pay per picture.
export const SHEET_TOKENS = 1500; // what a full 1536 px sheet costs a model at most (Claude ~1,600 after its resize)
export const MAX_SHEETS = 30; // per video in one request
export const SHEET_SIDE = 1536;
export const SHEET_GAP = 6; // a solid border between tiles, so a picture model doesn't blend neighbours
export const SHEET_LABEL = 24; // the tag strip under each tile
export const GRIDS = {
  landscape: [[2, 2], [3, 3], [4, 4]],
  square: [[2, 2], [3, 3], [4, 4]],
  portrait: [[4, 1], [4, 2], [5, 3]],
  wide: [[2, 2], [2, 3], [2, 4]],
};
export function gridShape(width, height) {
  const r = (Number(width) || 16) / (Number(height) || 9);
  return r >= 2 ? 'wide' : r >= 1.2 ? 'landscape' : r <= 0.83 ? 'portrait' : 'square';
}

// How many sheets of one video a model gets: about a third of its context window, at most 30; an older message's
// video gets one sheet of its key frames.
export function sheetBudget(contextTokens, { recent = true } = {}) {
  if (!recent) return 1;
  const n = Math.floor((Number(contextTokens) || 32000) * 0.33 / SHEET_TOKENS);
  return Math.max(1, Math.min(MAX_SHEETS, n));
}

// The plan for one video: the grid, then the frames on each sheet (key frames when they don't all fit).
//   { grid: [cols, rows], pages: [[{ n, t, data, until }]], total, unique, thinned }
export function sheetPlan(a, sheets = MAX_SHEETS) {
  const lim = Math.max(1, Math.floor(Number(sheets) || 1));
  const all = numberedFrames(a);
  const kept = all.filter((f) => f.data);
  // The small grid when one sheet of it holds them all; else the middle one (3x3 keeps every tile at full size, and
  // fewer pictures cost less where a model pays per picture); the dense one only when the middle one doesn't fit.
  const [small, mid, dense] = GRIDS[gridShape(a?.width, a?.height)];
  const cellsOf = ([c, r]) => c * r;
  const grid = kept.length <= cellsOf(small) ? small : Math.ceil(kept.length / cellsOf(mid)) <= lim ? mid : dense;
  const cells = grid[0] * grid[1];
  const picked = framesForModel(a, kept.length > cells * lim ? cells * lim : 0);
  const pages = [];
  for (let i = 0; i < picked.frames.length; i += cells) pages.push(picked.frames.slice(i, i + cells));
  return { grid, pages, total: picked.total, unique: picked.unique, thinned: picked.thinned };
}

// The tag written under a tile, and the time on its right: "clip.mp4 #4 frame = #5–#9", "0:00.6".
export const tileTime = (t) => { const s = Math.round(Math.max(0, Number(t) || 0) * 10) / 10; const m = Math.floor(s / 60); return `${m}:${Math.max(0, s - m * 60).toFixed(1).padStart(4, '0')}`; };
export function tileLabel(name, f) {
  const more = f.until > f.n ? ` = ${f.until === f.n + 1 ? `#${f.until}` : `#${f.n + 1}–#${f.until}`}` : '';
  return `${frameTag(name, f.n)}${more}`;
}

// The text that follows one sheet: which frames it holds.
export function sheetLabel(name, page, i, count) {
  return `[${count > 1 ? `Sheet ${i + 1} of ${count}` : 'Sheet'} of ${name}: ${numberRanges(page.map((f) => f.n))}, left to right then top to bottom; each frame's tag is written under it]`;
}

// The tag that follows one frame's picture.
export function frameLabel(name, f) {
  const tag = frameTag(name, f.n);
  if (!f.until || f.until <= f.n) return `[${tag}]`;
  return `[${tag}; ${f.until === f.n + 1 ? `#${f.until} looks` : `#${f.n + 1}–#${f.until} look`} the same]`;
}

// The note about one video for a model that sees its frames.
//   plan: sheetPlan's result (pages of tiles) or framesForModel's (frames, one picture each).
//   perPicture: each picture is followed by its own tag (false for Ollama, whose pictures can't sit between text:
//   the note then says what comes, in order).
export function videoFramesNote(a, plan, { perPicture = true } = {}) {
  const name = a?.name || 'video.mp4';
  const fps = Number.isFinite(Number(a?.fps)) && Number(a?.fps) > 0 ? Number(a.fps) : FRAME_FPS;
  const dur = Number(a?.duration);
  const durAttr = Number.isFinite(dur) && dur > 0 ? ` duration="${dur.toFixed(1)}s"` : '';
  const step = Math.round((1 / fps) * 1000) / 1000;
  const shown = plan.pages ? plan.pages.flat() : plan.frames;
  const lines = [];
  lines.push(`This video is shown as its frames: one every ${step} s (${fps} per second), ${plan.total} frame${plan.total === 1 ? '' : 's'} in all, numbered #1 to #${plan.total}; frame #N is at (N−1)×${step} s.`);
  if (a?.spread) lines.push(`The video is longer than ${Math.round(MAX_FRAMES / FRAME_FPS)} seconds, so its ${plan.total} frames are spread over the whole video.`);
  if (Number(a?.readTo) > 0) lines.push(`Reading the video stopped early: the frames go up to ${Number(a.readTo).toFixed(1)} s, and what comes after is missing.`);
  if (plan.pages) {
    lines.push(`They are tiled ${plan.grid[0]}×${plan.grid[1]} on ${plan.pages.length} sheet${plan.pages.length === 1 ? '' : 's'}: read each sheet left to right, then top to bottom. Each frame's tag ("${frameTag(name, 'N')}") and time are written under it.`);
    if (!perPicture) lines.push(`The sheets come in this order: ${plan.pages.map((p, i) => `sheet ${i + 1} = ${numberRanges(p.map((f) => f.n))}`).join('; ')}.`);
  } else if (perPicture) lines.push(`Each picture is followed by its tag "${frameTag(name, 'N')}".`);
  else lines.push(`The pictures of this video come in this order: ${numberRanges(shown.map((f) => f.n))} (each number in a range is one picture).`);
  lines.push(`Use these tags (or "frame N") when you talk about a moment in the video.`);
  const repeats = plan.total - plan.unique;
  if (repeats > 0) lines.push(`${repeats} frame${repeats === 1 ? '' : 's'} looked the same as the frame before and ${repeats === 1 ? 'is' : 'are'} not shown again${perPicture && !plan.pages ? ' (the tags say which)' : `: ${repeatsText(shown)}`}.`);
  if (plan.thinned) lines.push(`Only ${shown.length} of its ${plan.unique} different frames fit this model's context window: the first and last, one every 5 seconds and the ones that change most. The tags keep the real frame numbers.`);
  lines.push(a?.hearing ? 'Its sound track is measured in the Sound Sheet that follows (the hearing plugin).' : 'The sound track is not included.');
  return `<attachment name="${name}" kind="video"${durAttr}>${lines.join(' ')}</attachment>`;
}
function repeatsText(frames) {
  const list = frames.filter((f) => f.until > f.n).map((f) => `${f.until === f.n + 1 ? `#${f.until}` : `#${f.n + 1}–#${f.until}`} = #${f.n}`);
  return list.length > 40 ? `${list.slice(0, 40).join(', ')}, …` : list.join(', ');
}

// For the system prompt, when a chat has pictures or videos (with image tags, public/plugins/imagetags.js).
export const VIDEO_FRAMES_RULE = 'A video the user attaches is shown to you as its frames, 5 per second, tiled on sheets read left to right then top to bottom, with each frame\'s tag written under it: "<file name> #N frame" and its time (frame #1 is the start). Look at every frame before you answer: say what happens in order, with the frame numbers or times when they help ("#12 frame", "at 2.2 s"). When the user says "frame 12" or "frames 10-20", they mean those tags. You cannot hear the sound: when it was measured, a Sound Sheet for the sound track follows the frames.';
