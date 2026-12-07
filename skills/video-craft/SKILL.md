---
name: video-craft
description: Make create_video animations look good instead of like a first try (intros, title cards, logo reveals, explainers, animated scenes, loops, demo clips): beats and timing, easing, motion principles, depth and camera, light, text, endings, sound on the beat, and a worked example.
autoinvoke: true
---

# Video craft: motion that feels made, not generated

A first try slides things in a straight line at constant speed over an empty background, then stops dead. A good video has a timeline of beats, eased motion, depth, one thing to watch at a time, and an ending that holds. Pictures in it follow the picture rules too (find_guide picture-craft: palette, light, layers).

## 1. Write the beats first

Before any code, write the timeline as a comment, and make the video exactly that long:

```
0-1 s     the scene fades in
0.4-1.2   the logo drops in and lands
1.3-2.2   the title, letter by letter
2.6-5     hold: calm, still alive
```

- **One main action at a time**, so the eye knows where to look. The next starts as the last one settles (overlap them by 0.1 to 0.3 s).
- **Hold the end:** the last 1 to 2 s stay readable and calm. Nothing important ends on the last frame.
- **Reading time:** text stays on screen at least 1 s plus 0.3 s per word, and does not move while it is read.
- **Shape:** use the one the user picked for the chat (it is in your instructions); otherwise pass `ratio` for where it will play: 16:9 for YouTube, slides and most videos (1280×720), 9:16 for Reels, Shorts, TikTok and stories (720×1280), 1:1 or 4:5 for a feed post, 21:9 for a cinematic title. Draw from `info.width` and `info.height` (positions as fractions of them, text sized from the shorter side), never from fixed numbers like 1280, so the same scene fits every shape.

## 2. Timing and easing

Use a segment helper so every beat is "from a to b":

```js
const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))); // 0 before a, 1 after b
const lerp = (a, b, p) => a + (b - a) * p;
const p = ease.out(seg(t, 0.4, 1.2)); x = lerp(-200, w / 2, p);
```

- **Never linear for movement** (only for steady spinning, scrolling or drifting).
- `ease.out` for things arriving (fast, then settling), `ease.in` for things leaving, `ease.inOut` for moving from one place to another, `ease.outBack` for a lively overshoot, `ease.outElastic` and `ease.outBounce` only for something playful, and only once.
- **Durations:** a small element 0.25 to 0.5 s, a big move 0.6 to 1.2 s, a fade 0.3 to 0.6 s. A row of items starts 0.05 to 0.12 s apart (stagger).

## 3. Motion that feels physical

- **Arcs:** things move on curves, not straight lines (add a little `sin` to the path).
- **Anticipation:** a small move back before a big move forward.
- **Squash and stretch:** a landing squashes (wider, shorter, the area stays the same) and springs back; a fast move stretches along its direction.
- **Follow-through:** parts settle at different times (an ear, a tail, a ribbon lag a little behind).
- **Secondary motion:** a shadow that grows as a thing comes down, dust on a landing, a glow that blooms on an impact.
- **Speed:** for very fast things, draw two or three earlier positions faintly behind (a trail).

## 4. Depth and camera

- **Layers move at different speeds (parallax):** far ones slowly and blurred (`ctx.filter = 'blur(30px)'`), near ones faster and sharp.
- **A slow camera:** a push-in over the whole video (scale 1 to 1.06 around the centre) or a gentle drift makes even a still scene feel alive. Keep text and the vignette out of the camera's transform when they must stay put.
- **Never a dead frame:** something always moves a little (drifting light, particles, a slow gradient shift), and calmly.

## 5. Light and colour

- Same palette rules as pictures: 3 to 5 colours, dark backgrounds with a hue (deep purple, navy, plum), never pure black.
- **Glow:** `ctx.shadowBlur` with a `shadowColor`, or a radial gradient behind a light source; **sparks and light add up** with `ctx.globalCompositeOperation = 'lighter'` (set it back to `'source-over'` after).
- **A vignette last**, over everything, ties the frame together.

## 6. Text on screen

- Big and short: a title of one to three words, a line under it. "Segoe UI Variable Display" or "Segoe UI", weight 700 for titles, with `system-ui, sans-serif` after them so macOS and Linux get their own.
- **Enter:** letters or words rise 20 to 40 px while fading in, staggered 0.05 to 0.1 s. Small capitals under a title get `ctx.letterSpacing = '8px'` (set it back after).
- **Safe margins:** keep text at least 6% from every edge. In 9:16 (phone) videos keep text and faces out of the top 10% and the bottom 20%, where the apps put their buttons and captions, and stack things top to bottom instead of side by side.

## 7. Transitions, loops and the end

- **Between scenes:** a cross-fade, a wipe or a quick scale-through, 0.3 to 0.6 s; cut on an action, not in the middle of nothing.
- **A loop (a GIF):** the last frame must match the first: drive everything with `Math.sin(2 * Math.PI * t / duration)` or with positions that wrap.
- **The end:** hold the final title or logo, or fade to the background colour. A video that stops mid-move feels cut off.

## 8. Sound on the beats

Give create_video a `sound` spec whose hits land on your beats (it is a create_sound spec): a whoosh as something flies in, a pop when it lands, a sparkle under the letters, a soft pad underneath, all as long as the video.

```json
{"tempo": 96, "tracks": [{"instrument": "pad", "chords": "Cmaj7/8", "gain": 0.5}],
 "sequence": [{"at": 0.3, "sound": "whoosh"}, {"at": 1.15, "sound": "ui_pop"}, {"at": 1.3, "sound": "magic"}]}
```

At 120 bpm one beat is 0.5 s: put cuts and landings on beats and the video feels edited.

## 9. Worked example: a 5-second logo intro

`create_video` with this `code`, `duration` 5 (1280×720) and the `sound` above. Read it for the technique (beats, `seg` and easing, parallax, additive sparks, landing squash and glow, staggered letters, camera push-in, vignette), not to copy the logo.

```js
// Beats: 0-1 s the scene fades in | 0.4-1.2 the mark drops in and lands (squash) | 1.3-2.2 letters one by one
// | 2.0-2.6 the subtitle | 2.6-5 hold, alive but calm. The camera pushes in slowly the whole time.
const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))); // 0 before a, 1 after b
const lerp = (a, b, p) => a + (b - a) * p;
let sparks = [];
async function setup({ width: w, height: h }) {
  sparks = Array.from({ length: 70 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.5, v: 12 + Math.random() * 30, ph: Math.random() * 6.28 }));
}
function draw(ctx, t, { width: w, height: h, ease }) {
  // 1. Background: a gradient that fades in, with a slow camera push-in around the centre
  const zoom = lerp(1, 1.06, t / 5);
  ctx.setTransform(zoom, 0, 0, zoom, w / 2 * (1 - zoom), h / 2 * (1 - zoom));
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1b1036'); bg.addColorStop(1, '#3a1631');
  ctx.fillStyle = bg; ctx.fillRect(-50, -50, w + 100, h + 100);
  ctx.globalAlpha = 1 - ease.out(seg(t, 0, 1));
  ctx.fillStyle = '#07040c'; ctx.fillRect(-50, -50, w + 100, h + 100);
  ctx.globalAlpha = 1;
  // 2. Depth: far soft shapes drift slowly, nearer ones faster (parallax)
  for (const [i, c] of [[0, '#6b3fa0'], [1, '#c2416b'], [2, '#3f6fb0']].entries()) {
    const speed = [8, 16, 28][i];
    ctx.filter = `blur(${[40, 26, 14][i]}px)`; ctx.globalAlpha = 0.35;
    ctx.fillStyle = c[1];
    ctx.beginPath(); ctx.arc((w * [0.2, 0.75, 0.5][i] + t * speed) % (w + 200) - 100, h * [0.3, 0.65, 0.85][i], [180, 140, 90][i], 0, 6.28); ctx.fill();
  }
  ctx.filter = 'none';
  // 3. Sparks rise and twinkle; additive light
  ctx.globalCompositeOperation = 'lighter';
  for (const s of sparks) {
    ctx.globalAlpha = 0.25 + 0.35 * Math.sin(s.ph + t * 3) ** 2;
    ctx.fillStyle = '#ffd6a8';
    ctx.beginPath(); ctx.arc(s.x, (s.y - t * s.v + h * 2) % h, s.r, 0, 6.28); ctx.fill();
  }
  // 4. The mark drops in on an arc and lands with a squash; a glow blooms when it lands
  const drop = ease.outBack(seg(t, 0.4, 1.2));
  const land = seg(t, 1.15, 1.6);
  const squash = 1 - 0.18 * Math.sin(Math.PI * land) * (1 - land);
  const glow = Math.sin(Math.PI * seg(t, 1.1, 2.2)) * 0.8 + 0.25 * seg(t, 2.2, 3) * (0.8 + 0.2 * Math.sin(t * 2));
  const mx = w / 2; const my = lerp(-120, h * 0.38, drop);
  const g = ctx.createRadialGradient(mx, my, 10, mx, my, 260);
  g.addColorStop(0, `rgba(255,190,120,${0.55 * glow})`); g.addColorStop(1, 'rgba(255,190,120,0)');
  ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(mx - 300, my - 300, 600, 600);
  ctx.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.translate(mx, my + 60); ctx.scale(1 / squash, squash); ctx.translate(0, -60);
  const ring = ctx.createLinearGradient(0, -60, 0, 60);
  ring.addColorStop(0, '#ffe2b8'); ring.addColorStop(1, '#ff7a59');
  ctx.shadowColor = 'rgba(255,140,90,0.8)'; ctx.shadowBlur = 30;
  ctx.lineWidth = 18; ctx.strokeStyle = ring; ctx.beginPath(); ctx.arc(0, 0, 52, 0, 6.28); ctx.stroke();
  ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(0, 0, 20, 0, 6.28); ctx.fill();
  ctx.restore(); ctx.shadowBlur = 0;
  // 5. Title: letters rise in one after another; then the subtitle, spaced out
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 96px "Segoe UI Variable Display", "Segoe UI", sans-serif';
  const word = 'LUMEN'; const gap = 74;
  [...word].forEach((ch, i) => {
    const p = ease.out(seg(t, 1.3 + i * 0.08, 1.75 + i * 0.08));
    ctx.globalAlpha = p; ctx.fillStyle = '#fff4e6';
    ctx.fillText(ch, w / 2 + (i - (word.length - 1) / 2) * gap, h * 0.64 + (1 - p) * 34);
  });
  ctx.globalAlpha = ease.out(seg(t, 2.0, 2.6)); ctx.fillStyle = '#e8b9c9';
  ctx.font = '500 26px "Segoe UI", sans-serif'; ctx.letterSpacing = '10px';
  ctx.fillText('LIGHT FOR SMALL ROOMS', w / 2 + 5, h * 0.76); ctx.letterSpacing = '0px';
  ctx.globalAlpha = 1;
  // 6. Vignette last, over everything (no camera transform)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
}
```

## 10. Check the 9 frames

The contact sheet runs from start to end. Ask:

- Is the first frame a deliberate start (a fade from dark, an empty stage), not a half-drawn scene?
- Does each frame show one clear thing happening, and does the motion read from frame to frame?
- Is anything cut off at the edges, or text too small to read at a glance?
- Do the last two or three frames hold the ending calmly?

Comedy Harness checks frames from the whole video too and lists what it found: every frame empty or one flat colour (nothing is drawn where it shows), nothing moves, or the video ends on an empty frame.

Fix what is off and make it again before you tell the user it is done.

## 11. Still wrong after two rounds: switch how you make it

Say so in one line, then switch instead of trying the same thing a third time:

| What keeps failing | Switch to |
|---|---|
| An `html` page whose animation does not play, starts late or is off in time | a canvas scene (`code` with `draw(ctx, t, info)`): every frame is drawn from `t`, so nothing depends on the page's own clock |
| A canvas scene too slow (it times out) | draw the still parts once in `setup` onto a canvas of their own and copy it each frame; no `ctx.filter` or big `shadowBlur` on every frame; fewer particles; 24 fps |
| Something that needs real depth, light or a turning object | `create_3d`, or a scene with `kind: "3d"` inside `scenes` |
| A GIF that is too big or banded | mp4 (or webm), or a GIF that is shorter, smaller (480 px wide) and 12 to 15 fps |
| Text that shimmers or jitters while it moves | whole-pixel positions (`Math.round`), slower easing, or hold it still while it is read |
