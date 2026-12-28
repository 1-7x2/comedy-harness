---
name: 3d-craft
description: Make create_3d scenes look photographed instead of like a first try (product shots, 3D logos and titles, characters, rooms, turntable videos, models for games and 3D printing): the scene contract, studio light, materials, shapes, camera and composition, motion, model files, and a worked example.
autoinvoke: true
---

# 3D craft: scenes that look photographed, not default

A first try is a grey box on black under one harsh light, the camera far away, edges razor sharp, and motion that slides and stops. A good 3D picture has a studio (or a world) around the subject, three lights and soft shadows, real materials with rounded edges, a camera framed on purpose, and motion with weight.

## 1. The scene contract

```js
let cup;                                   // shared between setup and update
async function setup({ THREE, scene, camera, kit }) { /* build the scene */ return cup; }
function update(t, { kit, ease, progress, duration }) { /* set everything from t */ }
```

- `info`: `THREE` (with its add-ons: `THREE.RoundedBoxGeometry`, `THREE.GLTFLoader`, `THREE.SVGLoader`...), `scene`, `camera` (40°, at 0, 1.6, 7), `renderer`, `kit`, `width`, `height`, `fps`, `duration`, `progress`, `ease` (in, out, inOut, outBack, outElastic, outBounce), `random`.
- y is up, the camera looks toward -z. One unit is a metre (for STL, a millimetre).
- **Return the main object from setup** (or `kit.subject(obj)`): a model file saves only it, never the studio.
- **update sets everything from t** (`rotation.y = t * 0.5`, never `+= 0.01`): any frame, and a picture at `time`, comes out right. Never call `renderer.render` or `requestAnimationFrame`; the tool draws every frame.
- `Math.random` is seeded: the same code makes the same picture.

## 2. Light: start from kit.studio()

`kit.studio({ color: '#24303a', size: 5 })` gives a photo studio: a floor that curves up into a wall (no horizon line), a warm key light with soft shadows from the front left, a cool fill from the right, a rim light from behind that outlines the subject, and soft reflections. `size` is about how big the scene is. Change `key` (2.4), `fill` (0.55), `rim` (1.3), `environment` (0.4), `floor_color`, `sweep: false` (a flat floor), `floor: false`.

- **Backdrop colour with a hue**, never pure black: slate `#24303a`, plum `#2a1f2e`, warm `#2b211d`, sand `#d8cfc2` for a bright catalogue look.
- **Shadows ground things:** your own meshes need `mesh.castShadow = true; mesh.receiveShadow = true` (text3d and models have it). A floating title casts a stray shadow far away: `title.castShadow = false`.
- **Dark or neon scenes:** `kit.environment('none')` or `scene.environmentIntensity = 0.1`, glowing parts with `emissive` and `emissiveIntensity: 2` to `4`, then `kit.bloom({ strength: 0.5, threshold: 0.8 })`. Keep the floor rough (`roughness: 0.9`) or it mirrors everything, and bloom low or the picture turns to fog.
- **Outdoors:** `new THREE.Sky()` or a gradient background, one warm `DirectionalLight` sun (castShadow) and a `HemisphereLight('#bcd4ff', '#5a4a3a', 0.6)`.
- **No background** (a sticker, a product cut-out): `background: "transparent"` and `kit.shadowCatcher()` (only the shadow shows).
- Too dark: raise `key` or `environment`. Washed out: lower them; colours are never brighter than `#f2f2f2`.

## 3. Materials

| Looks like | Material |
|---|---|
| Plastic, toy, clay | `MeshStandardMaterial({ color, roughness: 0.45 })` |
| Ceramic, car paint, candy | `MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 })` |
| Metal (chrome, gold, steel) | `metalness: 1, roughness: 0.15` to `0.35`; gold `#e2a04a`, steel `#c8ccd2`, copper `#d4825a` |
| Glass, ice, water | `MeshPhysicalMaterial({ transmission: 1, roughness: 0.05, thickness: 0.5, ior: 1.5 })` |
| Rubber, fabric, wood | `roughness: 0.8` to `0.95`; fabric adds `sheen: 1`; wood is a `kit.texture` |
| Glowing (screen, lamp, neon) | `emissive: color, emissiveIntensity: 2` |

- **Round every edge:** real edges catch a line of light. `kit.roundedBox(w, h, d, radius)` instead of `BoxGeometry`; text3d is bevelled.
- **Smooth curves:** `SphereGeometry(r, 64, 32)`, `CylinderGeometry(r, r, h, 64)`. Faceted spheres look cheap.
- **Few colours:** one main colour, one accent, neutrals. Not pure white (`#f1ebe2`) or black (`#1c1e22`).

## 4. Shapes

- **Primitives:** `kit.roundedBox`, `Sphere`, `Cylinder`, `Cone`, `Capsule`, `Torus`, `TorusKnot`, `Ring`, `Icosahedron` (low-poly rocks).
- **Turned shapes** (cups, vases, bottles, bowls, chess pieces, lamps): `new THREE.LatheGeometry(points, 96)` turns an outline of `Vector2(x, y)` around the y axis. Go out along the bottom, up the outside, over the rim, down the inside.
- **Flat outlines made thick** (logos, icons, cookie cutters): `new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize, bevelThickness })` from a `THREE.Shape`; from an SVG file in assets: `new THREE.SVGLoader().parse(await (await fetch('/assets/logo.svg')).text()).paths.flatMap((p) => THREE.SVGLoader.createShapes(p))` (SVG y points down: `mesh.scale.y = -1`).
- **Tubes** (cables, handles, tentacles): `new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 128, radius, 16)`.
- **Characters and machines:** a `Group` of parts, with a pivot `Group` at each joint (a head's group sits at the neck) so parts turn where they would.
- **Many copies** (a field of cubes, trees, stars): `InstancedMesh`, not hundreds of meshes.
- **3D text:** `await kit.text3d('Hello', { font: 'Segoe UI Black', size: 0.6, depth: 0.15, color, metalness, roughness, letter_spacing: 0.02, align: 'center' })`. Any installed TrueType font by name: "Segoe UI Black", "Arial Bold", "Impact", "Georgia Bold", "Consolas", "Microsoft YaHei Bold" (Chinese), "Yu Gothic Bold" (Japanese), "Malgun Gothic Bold" (Korean); a wrong name lists the installed ones. These names work on every system: where one isn’t installed (macOS, Linux), the installed font most like it is used. Flat text, any CSS font or emoji: `kit.label('Hi 👋', { px: 128, height: 0.4, background: '#ed2553' })`.

## 5. Camera and composition

- `kit.frame(object, { direction: [0.6, 0.35, 1], padding: 1.2 })` puts the camera so the object fills the picture; `kit.orbit({ target: [0, 1, 0], angle, distance, height })` circles it.
- **Three-quarter view** (front right, a little above) shows three sides and reads as solid; straight-on looks flat. A low camera makes things heroic, a high one makes them small and cute.
- **Product shots:** a long lens, `camera.fov = 25` and further back (`camera.updateProjectionMatrix()` after): less distortion, more premium.
- **Shape:** use the one the user picked for the chat (it is in your instructions); otherwise pass `ratio` for the subject: a car, a row of products or a room 16:9; a standing character, a bottle or a tower 9:16 or 4:5; a 3D logo or an icon 1:1. `kit.frame` fits the object to whatever shape the frame is.
- **Fill the frame:** the subject takes 60 to 80% of the picture's height. With text, the subject on one third and the text on the other, or the text above and behind.
- **Depth of field** only when something is in front or behind: `kit.dof({ focus: subject, aperture: 0.002 })`.

## 6. Motion (videos)

- **Beats first**, as in video-craft: write the timeline as a comment, one main action at a time, and hold the last 1 to 2 s.
- `const seg = (t, a, b) => kit.clamp((t - a) / (b - a));` then ease it. `kit.spring(p)` for things that pop in and settle; `ease.outBounce(p)` for something that **lands on a surface** (a spring dips below its rest, through the floor); `ease.inOut` for camera moves; linear only for steady turning.
- **Camera:** a slow drift or push-in over the whole video (distance down 10 to 15%), never a fast spin. A turntable that loops: `subject.rotation.y = (t / duration) * Math.PI * 2`.
- **Squash on landing:** `scale.set(1 + s, 1 - s, 1 + s)` for a few frames keeps the volume and sells the weight.
- **A model's own animation:** `const fox = await kit.model('fox.glb'); scene.add(fox.scene); kit.play(fox, 'Run');` (it stays in time with the video).

## 7. Model files and the user's files

- `format: "glb"`: shapes, colours, materials, textures and animations, for Blender, game engines, Windows 3D Viewer and web pages. Only the subject is saved.
- `format: "stl"` for 3D printing: one solid piece, sizes in millimetres, flat bottom resting on y = 0, nothing floating, walls at least 1.2 mm, overhangs no steeper than 45°.
- `format: "obj"`: shapes only. For a game prop keep under 20,000 triangles (the result counts them).
- **The user's files:** `assets: {"chair.glb": "models/chair.glb", "wood.jpg": "assets/wood.jpg", "sky.hdr": "assets/sky.hdr"}`, then `await kit.model('chair.glb')` (.glb, .gltf, .obj, .stl; returns `{ scene, animations }`), `await kit.texture('wood.jpg', { repeat: 4 })` (set `map:` on a material), `await kit.environment('sky.hdr', { background: true })` (light and reflections from a real place).

## 8. Worked example: a 5-second coffee logo intro

Call `create_3d` with this as `code`, `format: "mp4"`, `duration: 5`, `width: 1280`, `height: 720`. The same code with `format: "png"` and `time: 4` is a still of the end, and `format: "glb"` saves the cup and saucer as a model.

```js
// Beats (5 s): 0.1-1.1 the cup drops onto its saucer and bounces to rest · 0.8-1.8 the title drops in
// behind it · 1.8-5 hold: the cup turns slowly, the camera drifts in.
let cup, title;
async function setup({ THREE, scene, kit }) {
  kit.studio({ color: '#2b211d', size: 5, key: 2.6, rim: 1.8 });       // warm, dark, never black

  // A cup turned from its outline (LatheGeometry): out along the bottom, up the outside, over the rim, down inside.
  const outline = [[0, 0], [0.5, 0], [0.56, 0.05], [0.66, 0.9], [0.7, 1], [0.63, 1], [0.58, 0.92], [0.48, 0.12], [0, 0.12]];
  const ceramic = new THREE.MeshPhysicalMaterial({ color: '#f1ebe2', roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const body = new THREE.Mesh(new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 96), ceramic);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 24, 64, Math.PI * 1.2), ceramic);
  handle.position.set(0.66, 0.5, 0); handle.rotation.z = -Math.PI * 0.6;
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.6, 64), new THREE.MeshPhysicalMaterial({ color: '#3a2216', roughness: 0.12, clearcoat: 1 }));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.84;
  cup = new THREE.Group(); cup.add(body, handle, coffee);
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.8, 0.07, 96), ceramic);
  saucer.position.y = 0.035;

  title = await kit.text3d('BEAN THERE', { font: 'Segoe UI Black', size: 0.55, depth: 0.16, color: '#e2a04a', metalness: 0.7, roughness: 0.28 });
  title.position.set(0, 1.75, -1.1);
  title.castShadow = false;                                             // it floats: no stray shadow

  for (const o of [body, handle, saucer]) { o.castShadow = true; o.receiveShadow = true; }
  const set = new THREE.Group(); set.add(cup, saucer);
  scene.add(set, title);
  return set;                                                           // the subject: what a model file saves
}
function update(t, { kit, ease }) {
  const land = ease.outBounce(kit.clamp((t - 0.1) / 1.0));             // falls, bounces twice, rests: never below the saucer
  cup.position.y = 0.07 + (1 - land) * 2.2;
  cup.rotation.y = -0.5 + t * 0.3;                                      // steady turn: linear is right here
  const drop = kit.spring(kit.clamp((t - 0.8) / 1.0, 0, 1.5));          // pops in and settles (it floats, so it may dip)
  title.position.y = 1.75 + (1 - drop) * 1.4;
  title.visible = t > 0.75;
  kit.orbit({ target: [0, 0.95, -0.4], angle: 0.4 - t * 0.05, distance: 5 - t * 0.12, height: 1.2 }); // slow drift in
}
```

## 9. Check what comes back

- **Picture:** the subject fills the frame and nothing is cut off; lit from the front side with a shadow under it; not muddy (raise `key` or `environment`) and not blown out (lower them, or bloom).
- **Video:** the 9 frames read as a story; nothing passes through anything; the last frames are calm.
- **Model:** the four views (front, side, back, top) show it whole from every side: no floating or missing parts, no black or see-through faces (an outline drawn the wrong way round: reverse it, or `side: THREE.DoubleSide`).
- **The numbers:** meshes, triangles and lights are in the result. An error names its line: fix that line, not the whole scene.
- **What Comedy Harness found:** a picture or video that came out empty, almost black, blown out to white or one flat colour, or a video in which nothing moves, is listed under the result. Fix that first.
- **Still wrong after two rounds:** start again from `kit.studio()` and `kit.frame(object)` with the subject alone, check it, then add the rest back one part at a time. A flat drawing (a logo, an icon, a diagram) is better made with `create_image`.
