---
name: film-craft
description: Videos made of shots - several scenes (2D canvas or 3D Three.js, mixed freely) with transitions between them (dissolve, wipe, iris, push, whip pan, zoom, cube, flip, page curl, glitch, ink, shatter, slit-scan and more), effects over them (flash, shake, grain, letterbox, glitch hits, grading), and a camera rig in every scene that moves, shakes, punches in and follows, the same way in 2D and 3D. For create_video and create_3d.
---

# Film craft: shots, cuts and the camera

Read with video-craft (2D) or 3d-craft (3D): they teach how a single shot looks good. This guide is about joining shots and moving the camera. It works the same in `create_video` and `create_3d`.

## The shape of the code

```js
const scenes = [
  { duration: 3, draw(ctx, t, info) { /* a 2D shot: t is this scene's own time */ } },
  { duration: 4, kind: '3d', transition: 'whip',
    setup({ THREE, scene, kit, rig }) { /* a 3D shot, built once */ },
    update(t, info) { /* moved for every frame */ } },
  { duration: 3, transition: { type: 'iris', duration: 0.8, center: [0.5, 0.4] }, draw(ctx, t, info) { } },
];
const effects = [{ type: 'flash', at: 2.9 }, { type: 'grain', amount: 0.08 }];
```

- A scene with `draw` is 2D (a canvas, as in video-craft); with `setup`/`update` and `kind: '3d'` it is a Three.js shot (as in 3d-craft: `info.THREE`, `scene`, `camera`, `kit`). In `create_3d` a scene without a kind is 3D. Mix them freely.
- `transition` on a scene is how it comes IN, over the end of the scene before: a name, or `{ type, duration, ease, ...options }`. Durations of 0.3-1 s. A transition on the first scene comes in from black.
- The video is as long as the scenes add up to, minus the transitions' overlaps: three scenes of 3 s with two 0.5 s transitions make 8 s. `duration` is not needed.
- `effects` at the top are for the whole video (`at` in seconds from its start); `effects` inside a scene are for that scene (`at` from the scene's start). An effect without `at`/`duration` lasts all the time. Any transition name works as an effect too (it runs from the frame to itself: a `glitch` hit, a `flash`).
- Each scene has its own `setup(info)` that runs once before the video starts. A 2D scene can also have `background`, `motion_blur: true` (or `{ samples: 8, shutter: 0.5 }`: draw must paint the whole frame each time), `depth(ctx, t, info)` and `mask(ctx, t, info)` (draw white where things are near / where the subject is, for the depth transitions; otherwise they are guessed).
- `info.t` is the scene's time, `info.time` the video's, `info.progress` 0 to 1 through the scene.
- A single scene (just `draw` or `setup`/`update`) can still use `effects` and `info.rig`.

## The camera rig: info.rig

The same calls in 2D and 3D. Call them in `setup` (they describe the whole shot; times are the scene's own).

- `rig.move([{ at: 0, ... }, { at: 2, ..., ease: 'inOutSine' }])`: key frames. `ease` is how the move arrives at that key (`linear`, `inOutCubic`, `outExpo`, `outBack`, `whip`, `snap`, or `[x1, y1, x2, y2]`). A property missing from a key keeps moving between the keys that have it.
  - 2D: `x`, `y` (the canvas point in the middle of the frame, pixels), `zoom` (1 = as drawn), `rotate` (degrees, clockwise).
  - 3D: `position` and `target` (`[x, y, z]`), or orbit with `angle` (degrees around the target, 0 = in front), `distance`, `height`; also `fov`, `roll` (degrees), `zoom`.
- `rig.shake({ at, strength: 0.5, duration: 0.5, frequency: 14 })`: a jolt that fades (0.3 a bump, 0.6 a hit, 1 an explosion). Put it on the frame of the impact, with a sound.
- `rig.handheld(0.3)`: a hand-held camera's slow drift for the whole shot (0.1 calm, 1 running).
- `rig.punch({ at, zoom: 1.12, duration: 0.35 })`: a quick push-in that springs back (a beat, a punchline).
- `rig.follow(getter, { lag: 0.3 })`: keep something in the middle; 2D: `(t) => [x, y]`, 3D: an object (or `(t) => [x, y, z]`). It trails smoothly and never overshoots.
- `rig.set({ zoom: 1.2 })`: a fixed framing.
- `rig.blur = 0.5`: motion blur from the camera's own movement (whips and shakes look real).
- 2D only: `rig.cover` (on by default) zooms in just enough that the canvas edges never show when it turns, shakes or moves; `rig.cover = false` with `rig.edges = 'mirror'` or `'clamp'` to fill them instead.
- In 3D your own `update` runs first; the rig poses the camera after it, only for the properties it has keys for, plus shakes and punches.

## Choosing transitions

- Most cuts are cuts. A transition says something: a dissolve is time passing, a dip to black is the end of a chapter, a whip or push is energy and the same moment, an iris or a wipe is playful and retro, a glitch is digital or wrong, a match cut ties two things that look alike.
- Pick one or two kinds for a video and keep them; ten different ones look like a template demo.
- Cut on action: start the next shot's motion during the transition, so the eye is carried across.
- Put sound on it: a whoosh under a whip, a hit under a shake, a riser into a flash.
- Fast videos: 0.25-0.4 s transitions; calm ones: 0.6-1.2 s.

## Checking it

With scenes, the contact sheet shows the moments that matter, labelled: the start, the middle of every transition, effects and camera hits, the end. Ask for others with `check_at: [2.4, 5.1]`. The result also lists the timeline (when each scene, transition and effect is). Check that each transition reads in its middle frame, the camera lands where you meant, and nothing shows an empty edge.

## What it cannot do

All of this is drawn by code on this computer. There is no AI image or video generation (no "make the cat turn into a dog" diffusion morphs) and no photo-real 3D capture (Gaussian splats, NeRF). `morph` warps one picture into the other along their shapes; it does not invent new pictures. Depth and subject masks of a 2D scene are guesses unless the scene draws `depth()` / `mask()`; 3D scenes know them exactly.

## A worked example (2D and 3D in one video)

```js
const title = (ctx, w, h, text, bg, fg) => { ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); ctx.fillStyle = fg; ctx.font = '900 140px "Segoe UI"'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2); };
let ball;
const scenes = [
  { duration: 2.2,
    setup({ rig }) { rig.move([{ at: 0, zoom: 1.25 }, { at: 1.4, zoom: 1, ease: 'outExpo' }]); rig.shake({ at: 1.4, strength: 0.6 }); },
    draw(ctx, t, { width: w, height: h, ease }) {
      title(ctx, w, h, 'READY?', '#14213d', '#fca311');
      const y = Math.min(1, t / 1.4); ctx.fillStyle = '#e5e5e5';
      ctx.beginPath(); ctx.arc(w / 2, -80 + ease.out(y) * (h * 0.78 + 80), 46, 0, 7); ctx.fill();
    } },
  { duration: 3, kind: '3d', transition: { type: 'whip', direction: 'left', duration: 0.35 },
    setup({ THREE, scene, kit, rig }) {
      kit.studio();
      ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 32), new THREE.MeshStandardMaterial({ color: '#fca311', roughness: 0.3 }));
      ball.castShadow = true; scene.add(ball);
      rig.move([{ at: 0, angle: -50, distance: 6, height: 1.4, target: [0, 0.6, 0] }, { at: 3, angle: 30, distance: 4, height: 0.9 }]);
      rig.punch({ at: 1.5 });
    },
    update(t) { ball.position.set(Math.sin(t * 2) * 1.2, 0.5 + Math.abs(Math.sin(t * 5)) * 1.1, 0); } },
  { duration: 2, transition: { type: 'dip', duration: 0.6 },
    draw(ctx, t, { width: w, height: h }) { title(ctx, w, h, 'GO!', '#fca311', '#14213d'); } },
];
const effects = [{ type: 'flash', at: 1.4, duration: 0.3 }, { type: 'grain', amount: 0.06 }, { type: 'vignette', amount: 0.3 }];
```

## Transitions and effects

Every one with all its options: find_guide film-transitions. The ones used most:

- Calm: `dissolve`, `dip` (to black, or `color: '#ffffff'`), `luma` (a soft gradient sweep), `blur` (defocus), `light-leak`.
- Energy: `push`, `slide`, `whip` (`direction`), `zoom`, `spin`, `shake-cut`, `flash` (an effect).
- Shapes: `wipe` (`shape`: line, clock, iris, diamond, star, heart, box, barn, blinds, checker, noise; `direction`, `center`, `border`), `iris`, `clock-wipe`, `barn-doors`.
- 3D: `cube`, `flip`, `page-curl`, `door`, `tiles`, `shatter`, `disintegrate`.
- Digital and drawn: `glitch` (also an effect), `rgb`, `tape`, `datamosh`, `pixelate`, `sketch`, `halftone`.
- Using the subject or depth: `match` (`from_point`, `to_point`: line up one shape with the next), `morph`, `reveal` (the subject first), `pop`, `parallax`, `background-swap` (the subject stays, the world changes).
- Layouts and type: `split` (panels), `portal` (`text`: zoom through a letter), `filmstrip`, `shutter`; simulated: `fluid`, `reaction`.
- Stingers that cover the cut: `ink`, `brush`, `paper-burn`, `paper-tear`, `leader`, `logo` (`text`).
- Lasting looks (effects): `grain`, `vignette`, `letterbox`, `grade`, `bloom`, `vhs`, `chromatic`; timed hits: `flash`, `glitch`, `invert`, `fade-in`, `fade-out`.
