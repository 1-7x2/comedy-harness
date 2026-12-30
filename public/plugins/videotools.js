// Hidden plugin: looking closer at an attached video, on demand (the second pass of the write-up Gemini gave the user,
// 2026-12-08: inspect_frame, scrub_clip and diff_frames). The video frames plugin (videoframes.js) shows a model small
// frames, 5 a second; these tools let it look again where that isn't enough:
//   inspect_frame  one frame at full size, or a region of it enlarged (small text, a stack trace, a tiny label);
//   scrub_clip     a short stretch at 6 to 30 frames a second, on one sheet with each tile's tag under it;
//   diff_frames    what changed between two frames, measured by built-in vision's compare (lib/vision).
// The frames come from the video file itself, which the app keeps when it is attached, in the same store as the
// hearing plugin's attached sounds (lib/hearing.js, DATA/sounds): at most 200 MB a file (the attach limit) and 2 GB in
// all, the ones used longest ago going first. A chat from before, or one whose file was removed, still has the tools:
// they say that the original is gone. They are read in the app's page (app.js runVideoTool: the video element and a
// canvas); the CLI has no browser, so there they say plainly that they need the app.
// No browser or Node APIs here.
import { FRAME_FPS, numberedFrames, frameTag, gridShape, GRIDS } from './videoframes.js';
import { parseRegion } from '../imageregion.js';

export const VIDEO_TOOLS = ['inspect_frame', 'scrub_clip', 'diff_frames'];
export const ZOOM_SIDE = 2048; // the longest side of inspect_frame's picture
export const ZOOM_MIN = 1024; // a small region is enlarged until its longest side is this…
export const ZOOM_MAX_SCALE = 4; // …but at most 4 times
export const DIFF_SIDE = 1920; // the frames diff_frames compares (built-in vision measures at most this much anyway)
export const SCRUB_MIN_FPS = 6; // more than the 5 a second the model already has
export const SCRUB_MAX_FPS = 30;
export const SCRUB_TILE_SIDE = 512;

const vName = (a) => a?.name || 'video.mp4';
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;
export const secs = (t) => `${round2(Number(t) || 0).toFixed(2)} s`;
// "0:02.15": a scrub tile's time (the sheets' tileTime has one decimal, too few at 15 frames a second).
export const scrubTime = (t) => { const s = Math.round(Math.max(0, Number(t) || 0) * 100) / 100; const m = Math.floor(s / 60); return `${m}:${Math.max(0, s - m * 60).toFixed(2).padStart(5, '0')}`; };

// ---- which video, which moment
// The chat's videos, oldest first: [{ a, msg }] (msg: the user message it came with).
export function chatVideos(messages = []) {
  return (messages || []).filter((m) => m?.role === 'user' && !m.hidden).flatMap((m) => (m.attachments || []).filter((a) => a?.kind === 'video').map((a) => ({ a, msg: m })));
}
// The video a tool call means: by file name (with or without its extension, or inside a tag like "clip.mp4 #12
// frame"); none named: the newest. null when a name matches none.
export function findVideo(videos, want) {
  const list = videos || [];
  if (!list.length) return null;
  const w = String(want ?? '').trim().toLowerCase().replace(/^.*[\\/]/, '').replace(/\s+#\d+.*$/, '').trim();
  if (!w) return list.at(-1);
  const bare = (n) => String(n || '').toLowerCase().replace(/\.[a-z0-9]{1,5}$/, '');
  const hits = list.filter(({ a }) => vName(a).toLowerCase() === w);
  if (hits.length) return hits.at(-1);
  const loose = list.filter(({ a }) => bare(vName(a)) === bare(w) || vName(a).toLowerCase().includes(w));
  return loose.at(-1) || null;
}
// A time as models write it: 2.2, "2.2", "2.2s", "0:02.2", "1:05". NaN when it isn't one.
export function parseTime(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v ?? '').trim().toLowerCase().replace(/\s*(s|sec|secs|seconds?)$/, '');
  if (!s) return NaN;
  const clock = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  return /^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
}
// A frame number as models write it: 12, "12", "#12", "frame 12", "clip.mp4 #12 frame". NaN when it isn't one.
export function parseFrame(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  const m = /(?:^|#\s*|\bframe\s+)(\d+)\s*(?:frame)?$/i.exec(String(v ?? '').trim());
  return m ? Number(m[1]) : NaN;
}
const has = (v) => v != null && String(v).trim() !== '';
// How long the video is: its duration, or the time of its last frame.
export function videoLength(a) {
  const d = Number(a?.duration);
  if (Number.isFinite(d) && d > 0) return d;
  const last = numberedFrames(a).at(-1);
  return last ? Number(last.t) || 0 : 0;
}
// The frame tag (of the video frames plugin) at or before time t: { n, t } or null (a video not read frame by frame).
export function frameBefore(a, t) {
  if (!a?.fps) return null;
  let hit = null;
  for (const f of numberedFrames(a)) { if ((Number(f.t) || 0) <= t + 0.005) hit = f; else break; }
  return hit ? { n: hit.n, t: Number(hit.t) || 0 } : null;
}
// One moment of a video: { t, n, tag } (n: its frame tag's number, when it is exactly one of the tagged frames) or
// { error }. frame: a number from a tag; time: seconds.
export function momentOf(a, { frame, time } = {}) {
  const name = vName(a);
  const len = videoLength(a);
  if (has(frame)) {
    const n = parseFrame(frame);
    if (!Number.isFinite(n)) return { error: `"${frame}" is not a frame number. Give the number from a tag ("${frameTag(name, 12)}" is 12), or a time in seconds.` };
    if (!a?.fps) return { error: `${name} was not read frame by frame, so its frames have no numbers: give a time in seconds instead (it is ${secs(len)} long).` };
    const all = numberedFrames(a);
    const f = all.find((x) => x.n === n);
    if (!f) return { error: `There is no #${n} frame: ${name} has #1 to #${all.length}.` };
    return { t: Number(f.t) || 0, n, tag: frameTag(name, n) };
  }
  if (has(time)) {
    const t = parseTime(time);
    if (!Number.isFinite(t) || t < 0) return { error: `"${time}" is not a time. Give seconds from the start (2.2, or "0:02.2").` };
    if (len > 0 && t > len + 0.01) return { error: `${name} is only ${secs(len)} long, so there is nothing at ${secs(t)}.` };
    const at = len > 0 ? Math.min(t, Math.max(0, len - 0.05)) : t;
    const f = frameBefore(a, at);
    const exact = f && Math.abs(f.t - at) < 0.01;
    return { t: at, n: exact ? f.n : 0, tag: exact ? frameTag(name, f.n) : `${name} at ${secs(at)}` };
  }
  return { error: `Say which frame: frame (the number from its tag, "${frameTag(name, 12)}" is 12) or time (seconds from the start).` };
}

// ---- inspect_frame
// The zoom: the region (in the video's own pixels) and the size it is drawn at. region null: the whole frame.
//   -> { box: { x, y, w, h }, width, height, scale } or { error }
export function zoomPlan(width, height, region) {
  const W = Number(width) || 0; const H = Number(height) || 0;
  if (!(W > 0 && H > 0)) return { error: 'the video\'s size is not known' };
  let box = { x: 0, y: 0, w: W, h: H };
  if (has(region)) {
    const b = parseRegion(region, W, H);
    if (!b) return { error: `"${region}" is not a region. Give "x,y,width,height" in the video's pixels (it is ${W}×${H}), "x 300-700, y 200-400", "10%,20%,50%,40%", or words like "top half" or "bottom-right".` };
    box = b;
  }
  const long = Math.max(box.w, box.h);
  let scale = long > ZOOM_SIDE ? ZOOM_SIDE / long : 1;
  if (has(region) && long < ZOOM_MIN) scale = Math.min(ZOOM_MAX_SCALE, ZOOM_MIN / long);
  return { box, width: Math.max(1, Math.round(box.w * scale)), height: Math.max(1, Math.round(box.h * scale)), scale: round2(scale) };
}
export const boxText = (b) => `x ${b.x}–${b.x + b.w}, y ${b.y}–${b.y + b.h}`;

// ---- scrub_clip
// The largest grid of a video's shape (videoframes.js GRIDS): 4×4 for landscape and square, 5×3 portrait, 2×4 wide.
export const scrubMax = (a) => { const [c, r] = GRIDS[gridShape(a?.width, a?.height)][2]; return c * r; };
// The grid for n tiles: the smallest of the shape's grids that holds them all.
export function scrubGrid(n, width, height) {
  const grids = GRIDS[gridShape(width, height)];
  return grids.find(([c, r]) => c * r >= n) || grids[2];
}
// Which moments scrub_clip reads. args: from_frame/to_frame (tags) or from_time/to_time (seconds), fps.
// Not more tiles than one sheet holds: the rate fills the sheet when none is asked for (at least 6 a second); a
// stretch too long for that rate is cut short (cut: true).
//   -> { times, fps, from, to, cut, grid } or { error }
export function scrubPlan(a, args = {}) {
  const name = vName(a);
  const len = videoLength(a);
  const max = scrubMax(a);
  const start = has(args.from_frame) ? momentOf(a, { frame: args.from_frame }) : has(args.from_time) ? momentOf(a, { time: args.from_time }) : null;
  if (!start) return { error: `Say where the stretch starts: from_frame (a tag's number) or from_time (seconds), and where it ends (to_frame or to_time).` };
  if (start.error) return start;
  let end = has(args.to_frame) ? momentOf(a, { frame: args.to_frame }) : has(args.to_time) ? momentOf(a, { time: args.to_time }) : { t: start.t + 1 };
  if (end.error) return end;
  let from = start.t; let to = len > 0 ? Math.min(end.t, Math.max(0, len - 0.05)) : end.t;
  if (to < from) [from, to] = [to, from];
  if (to - from < 0.05) return { error: `That stretch of ${name} is too short: give two different moments (at least 0.05 s apart).` };
  const askedFps = Number(args.fps);
  let fps = Number.isFinite(askedFps) && askedFps > 0
    ? Math.min(SCRUB_MAX_FPS, Math.max(SCRUB_MIN_FPS, askedFps))
    : Math.min(SCRUB_MAX_FPS, Math.max(SCRUB_MIN_FPS, Math.floor((max - 1) / (to - from))));
  let count = Math.floor((to - from) * fps + 1e-6) + 1;
  let cut = false;
  if (count > max) { count = max; to = from + (max - 1) / fps; cut = true; }
  const times = [];
  // Not rounded to the hundredth: at the video's own rate, 1.03 is still the frame that starts at 1.00 (the next one
  // starts at 1.0333). The labels round them (scrubTime).
  for (let i = 0; i < count; i++) times.push(round4(from + i / fps));
  fps = round2(fps);
  return { times, fps, from: round2(from), to: round2(times.at(-1)), cut, grid: scrubGrid(count, a?.width, a?.height) };
}
// The tag under a scrub tile: one of the tagged frames keeps its tag; one between them says which it comes after.
export function scrubLabel(a, t) {
  const name = vName(a);
  const f = frameBefore(a, t);
  if (!f) return name;
  return Math.abs(f.t - t) < 0.01 ? frameTag(name, f.n) : `${name} after #${f.n}`;
}

// ---- what the tools say
export const pictureNext = 'The picture comes with the next message.';
// The note that goes with a tool's picture in the next message (app.js buildMessages).
export const shotNoteFor = (tool, what) => `The picture ${tool} drew just now, from Comedy Harness, not typed by the user: ${what}.`;

// The original file can't be read again. why: 'old' (attached before videos were kept), 'gone' (removed since),
// 'failed' (it could not be kept).
export function goneText(a, why = 'gone', detail = '') {
  const name = vName(a);
  const reason = why === 'old' ? `${name} was attached before Comedy Harness kept the videos it reads`
    : why === 'failed' ? `${name} could not be kept when it was attached${detail ? ` (${detail})` : ''}`
      : `the kept copy of ${name} was removed since (the app keeps 2 GB of attached videos and sounds, and the ones used longest ago go first)`;
  return `The original video file is not here any more: ${reason}. Its frames can't be read again at full size, so there is no closer look. Answer from what you were already given (its frames, ${FRAME_FPS} a second, if it was read frame by frame), and say plainly that looking closer needs the video: the user can attach it again.`;
}
export const VIDEO_TOOLS_NEED_APP = 'The video tools (inspect_frame, scrub_clip, diff_frames) need the Comedy Harness app: they read the video\'s frames in the app\'s browser page, and the terminal has none. Say so plainly: to look closer at a video, open this chat in the app (or attach the video there).';
export const NO_VIDEO = 'There is no video in this chat. Ask the user to attach one.';
export const videoList = (videos) => videos.map(({ a }, i) => `${i + 1}. ${vName(a)}`).join('; ');

// For the system prompt, when a chat has a video. vision: the model sees pictures.
export function videoToolsRule({ vision = true } = {}) {
  return vision
    ? 'Comedy Harness keeps the videos the user attaches. When the frames you were given are too small or too far apart to be sure (small or blurry text, a fast move, a change you can\'t pin down), look closer instead of guessing: inspect_frame shows one frame at full size, or a region of it enlarged; scrub_clip shows a short stretch (up to 16 frames, 6 to 30 a second) on one sheet; diff_frames measures what changed between two frames. Give a frame by its tag\'s number (frame: 12) or a time in seconds.'
    : 'Comedy Harness keeps the videos the user attaches. To be sure about a moment, call inspect_frame (built-in vision\'s measured report of one frame at full size, or of a region: text, colours, layout) or diff_frames (what changed between two frames) instead of guessing. Give a frame by its tag\'s number (frame: 12) or a time in seconds.';
}

// ---- the tools, as the model sees them
const VIDEO = { type: 'string', description: 'The video\'s file name. Leave out for the newest video.' };
const FRAME = (what) => ({ type: 'integer', description: `${what}: the number from its tag ("clip.mp4 #12 frame" is 12)` });
const TIME = (what) => ({ type: 'number', description: `Or ${what} as a time in seconds from the start (2.2)` });
const REGION = (what) => ({ type: 'string', description: `Optional: ${what}, in the video's own pixels or in words: "x,y,width,height", "x 300-700, y 200-400", "10%,20%,50%,40%", "top half", "bottom-right"` });
export const VIDEO_TOOL_DEFS = {
  inspect_frame: {
    description: 'Look closer at one frame of a video attached in this chat: the frame at full size (the frames you were given are small), or a region of it enlarged, e.g. to read small text. The picture comes with the next message (a model that can\'t see pictures gets built-in vision\'s measured report instead).',
    parameters: { type: 'object', properties: { video: VIDEO, frame: FRAME('The frame'), time: TIME('the moment'), region: REGION('zoom into this part') } },
  },
  scrub_clip: {
    description: 'Look closer at a short stretch of a video attached in this chat: up to 16 frames at 6 to 30 frames a second (you were given 5 a second), on one sheet, each frame\'s tag and time written under it. For fast moves, flicker or a quick change. A stretch too long for the rate is cut short.',
    parameters: { type: 'object', properties: { video: VIDEO, from_frame: FRAME('Where the stretch starts'), from_time: TIME('the start'), to_frame: FRAME('Where it ends'), to_time: TIME('the end'), fps: { type: 'number', description: 'Frames a second, 6 to 30 (default: as many as fill one sheet)' } } },
  },
  diff_frames: {
    description: 'Measure what changed between two frames of a video attached in this chat: how much of the picture changed, where (boxes in the video\'s pixels, largest first, with the colours before and after) and which text changed. A model that sees pictures also gets the two frames side by side with the changed areas outlined and numbered.',
    parameters: { type: 'object', properties: { video: VIDEO, from_frame: FRAME('The first frame'), from_time: TIME('the first moment'), to_frame: FRAME('The second frame'), to_time: TIME('the second moment'), region: REGION('compare only this part') } },
  },
};
