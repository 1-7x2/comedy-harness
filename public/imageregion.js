// A region of a picture as people and models write it, read into a box in the picture's own pixels. Shared by
// built-in vision (lib/vision/see.js: look_at_image's region) and the video tools in the page (public/plugins/
// videotools.js: inspect_frame and diff_frames), so a region means the same thing to both. No browser or Node APIs here.
//   "x,y,width,height" · "x 300-400, y 200-228" · "100,50..400,200" · "10%,20%,50%,40%" · "top half" · "top 20%" ·
//   "bottom-right" · "centre" · { x, y, w, h } (or width/height)
// -> { x, y, w, h } (whole pixels, inside the picture) or null (no region, or one that can't be read).
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const R = Math.round;

export function parseRegion(region, W, H) {
  if (region == null || region === '') return null;
  if (typeof region === 'object') { const { x = 0, y = 0, w, h, width, height } = region; return clipBox({ x: +x, y: +y, w: +(w ?? width), h: +(h ?? height) }, W, H); }
  const s = String(region).toLowerCase().trim();
  // Report-style "x 300-400, y 200-228" / "x 300–400, y 200–228"
  const xyRange = s.match(/x\s*(\d+(?:\.\d+)?)\s*[-–\u2014..]+\s*(\d+(?:\.\d+)?)\s*[,;\s]+y\s*(\d+(?:\.\d+)?)\s*[-–\u2014..]+\s*(\d+(?:\.\d+)?)/);
  if (xyRange) return clipBox({ x: +xyRange[1], y: +xyRange[3], w: +xyRange[2] - +xyRange[1], h: +xyRange[4] - +xyRange[3] }, W, H);
  // Range "x1,y1..x2,y2"
  const dots = s.match(/(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\.\.\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/);
  if (dots) return clipBox({ x: +dots[1], y: +dots[2], w: +dots[3] - +dots[1], h: +dots[4] - +dots[2] }, W, H);
  // Percentage box "10%,20%,50%,40%"
  const pcts = s.match(/(\d+(?:\.\d+)?)\s*%/g);
  if (pcts && pcts.length >= 4 && !/\b(top|bottom|left|right|cent(er|re)|middle)\b/.test(s)) {
    const v = pcts.map((x) => parseFloat(x) / 100);
    return clipBox({ x: v[0] * W, y: v[1] * H, w: v[2] * W, h: v[3] * H }, W, H);
  }
  const nums = s.match(/-?\d+(?:\.\d+)?/g);
  if (nums && nums.length >= 4 && !/\b(half|third|quarter|top|bottom|left|right|cent(er|re)|middle)\b/.test(s)) return clipBox({ x: +nums[0], y: +nums[1], w: +nums[2], h: +nums[3] }, W, H);
  let x0 = 0; let x1 = 1; let y0 = 0; let y1 = 1;
  const onePct = s.match(/(\d+(?:\.\d+)?)\s*%/);
  const part = onePct ? clamp(parseFloat(onePct[1]) / 100, 0.05, 1) : /third/.test(s) ? 1 / 3 : /quarter/.test(s) ? 0.25 : 0.5;
  if (/\btop\b|upper/.test(s)) y1 = part; if (/\bbottom\b|lower/.test(s)) y0 = 1 - part;
  if (/\bleft\b/.test(s)) x1 = part; if (/\bright\b/.test(s)) x0 = 1 - part;
  if (/\b(cent(er|re)|middle)\b/.test(s) && x0 === 0 && x1 === 1 && y0 === 0 && y1 === 1) { const h2 = onePct ? part / 2 : 0.25; x0 = 0.5 - h2; x1 = 0.5 + h2; y0 = 0.5 - h2; y1 = 0.5 + h2; }
  if (x0 === 0 && x1 === 1 && y0 === 0 && y1 === 1) return null;
  return clipBox({ x: x0 * W, y: y0 * H, w: (x1 - x0) * W, h: (y1 - y0) * H }, W, H);
}
export function clipBox(b, W, H) {
  if (![b?.x, b?.y, b?.w, b?.h, W, H].every(Number.isFinite) || W < 1 || H < 1 || b.w <= 0 || b.h <= 0) return null;
  const x = clamp(R(b.x), 0, W - 1); const y = clamp(R(b.y), 0, H - 1);
  return { x, y, w: clamp(R(b.w), 1, W - x), h: clamp(R(b.h), 1, H - y) };
}
