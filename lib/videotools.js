// The hidden video tools in Node (public/plugins/videotools.js: inspect_frame, scrub_clip and diff_frames). The page
// reads the frames itself, from the video the app kept when it was attached (lib/hearing.js's store, /api/sounds);
// diff_frames sends two of them here to be compared by built-in vision (lib/vision compareFrames).
// Route (header x-comedy: 1, like every API call):
//   POST /api/videos/compare { a: { name, data }, b: { name, data }, offset, scale } -> { text, diff }
//     data: a PNG (base64, or a data URL); offset { x, y } and scale map the boxes back to the video's own pixels
//     when the frames were a region of it, made bigger or smaller.
import { compareFrames } from './vision/index.js';

const MAX_BODY = 64 * 1024 * 1024; // two full-size frames as PNG, with room to spare
const bad = (msg, status) => Object.assign(new Error(msg), { status });
async function readJson(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw bad('request too large', 413); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw bad('bad JSON', 400); }
}
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const frame = (x, fallback) => ({ name: String(x.name || fallback).slice(0, 200), data: String(x.data).replace(/^data:[^,]*,/, '') });

// The route. Returns true when it answered the request.
export function videoToolRoutes() {
  return async (req, res, url) => {
    if (url.pathname !== '/api/videos/compare' || req.method !== 'POST') return false;
    try {
      const { a, b, offset, scale } = await readJson(req);
      if (!a?.data || !b?.data) throw bad('two frames are needed', 400);
      json(res, 200, await compareFrames(frame(a, 'first'), frame(b, 'second'), { offset, scale }));
    } catch (e) {
      if (!res.headersSent) json(res, e.status || 400, { error: e.message });
    }
    return true;
  };
}
