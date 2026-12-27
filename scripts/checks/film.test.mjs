// Films (lib/media/page/film, renderhost.js renderFilm and probeFilm): code with scenes, effects or the camera rig
// goes to the film runner; the guide's transition list matches the library; and with a browser, a video of a 2D and
// a 3D scene with a transition, effects and the rig, and every transition and effect in the library checked by the
// probe (starts on A, ends on B, something else in between, no broken pixels).
//   node --test scripts/checks/film.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaTools } from '../../lib/media/index.js';
import { mediaBrowser, closeRenderHost, wantsFilm, probeFilm } from '../../lib/media/renderhost.js';
import { pngSize } from '../../lib/media/png.js';
import { craftGuidesFor } from '../../public/toolrepair.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { catalog, withCatalog, names } from '../film-catalog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-film-'));
const tools = mediaTools({ resolveIn: (dir, p) => path.resolve(dir, p) });
after(() => fs.rmSync(ws, { recursive: true, force: true }));
const guide = (name) => fs.readFileSync(path.join(ROOT, 'skills', name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');

describe('films without a browser', () => {
  test('scenes, effects, motion_blur or the camera rig send the code to the film runner', () => {
    for (const code of ['const scenes = [{ duration: 2, draw() {} }];', 'let effects = [{ type: "grain" }]; function draw() {}', 'function setup(info) { info.rig.shake({ at: 1 }); } function draw() {}', 'function setup({ rig }) { rig.move([{ at: 0, zoom: 1 }]); }', 'const motion_blur = true; function draw() {}']) assert.equal(wantsFilm(code), true, code);
    for (const code of ['function draw(ctx, t) { ctx.fillRect(0, 0, 10, 10); }', 'const rig = {}; rig.x = 1; function draw() {}', 'function draw() { const effectsList = []; }', '']) assert.equal(wantsFilm(code), false, code);
  });

  test('a video with shots, transitions or camera moves also loads the film guide', () => {
    assert.deepEqual(craftGuidesFor('make an intro video with a whip pan transition'), ['video-craft', 'film-craft']);
    assert.deepEqual(craftGuidesFor('make a video where the screen shakes'), ['video-craft', 'film-craft']);
    assert.deepEqual(craftGuidesFor('create a 3D animation of a coin with camera shake'), ['3d-craft', 'film-craft']);
    assert.deepEqual(craftGuidesFor('make an intro video for my channel'), ['video-craft']);
    assert.deepEqual(craftGuidesFor('draw me a dragon with a glitch look'), ['picture-craft']);
    assert.deepEqual(craftGuidesFor('add a shake animation to the button'), []);
  });

  test('the guides are well formed, small enough, and name only transitions that exist', async () => {
    for (const name of ['film-craft', 'film-transitions']) {
      const md = guide(name);
      const fm = /^---\n([\s\S]*?)\n---\n/.exec(md);
      assert.ok(fm, name); assert.match(fm[1], new RegExp(`^name: ${name}$`, 'm')); assert.match(fm[1], /^description: .{80,}/m);
      assert.ok(md.length < 14000, `${name} is ${md.length} chars`);
    }
    const list = guide('film-transitions');
    assert.ok(withCatalog(list, await catalog()) === list, 'the list in film-transitions is out of date: node scripts/film-catalog.mjs');
    // every name in film-craft's short list and its examples is in the library
    const known = await names();
    const craft = guide('film-craft');
    const listed = [...craft.slice(craft.indexOf('## Transitions and effects')).matchAll(/`([a-z][a-z0-9-]*)`/g)].map((m) => m[1]);
    const used = [...craft.matchAll(/(?:transition: |type: )'([a-z][a-z0-9-]*)'/g)].map((m) => m[1]);
    assert.ok(listed.length > 30);
    assert.deepEqual([...listed, ...used].filter((n) => !known.has(n) && !['shape', 'direction', 'center', 'border', 'text', 'color'].includes(n)), []);
    const desc = (n) => EXTRA_TOOL_DEFS.find((d) => d.name === n).description;
    assert.match(desc('create_video'), /find_guide film-craft/); assert.match(desc('create_3d'), /find_guide film-craft/);
    assert.ok(EXTRA_TOOL_DEFS.find((d) => d.name === 'create_video').parameters.properties.check_at);
  });
});

const browser = mediaBrowser();
describe('films with a browser', { skip: !browser.ok ? browser.reason : false }, () => {
  after(() => closeRenderHost());

  test('a 2D and a 3D scene with a transition, effects and the rig make one video as long as the scenes', async () => {
    const code = `
const scenes = [
  { duration: 1.5, setup({ rig }) { rig.shake({ at: 0.8, strength: 0.6 }); },
    draw(ctx, t, { width: w, height: h }) { ctx.fillStyle = '#1d3557'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(w * (0.2 + t * 0.4), h / 2, 30, 0, 7); ctx.fill(); } },
  { duration: 1.5, kind: '3d', transition: { type: 'dissolve', duration: 0.5 },
    setup({ THREE, scene, kit, rig }) { kit.studio(); const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#e63946' })); m.position.y = 0.5; scene.add(m); rig.move([{ at: 0, angle: -30, distance: 5, height: 1.5, target: [0, 0.5, 0] }, { at: 1.5, angle: 30 }]); } },
];
const effects = [{ type: 'flash', at: 0.8, duration: 0.25 }, { type: 'vignette', amount: 0.3 }];`;
    const r = await tools.create_video({ code, width: 320, height: 180, fps: 12, path: 'film.mp4', check_at: [1.2] }, ws, {});
    assert.match(r.text, /2\.5 s at 12 fps, 30 frames/);
    assert.match(r.text, /Timeline: 0–1\.5 s scene 1 \(2D\); 1–1\.5 s dissolve; 1–2\.5 s scene 2 \(3D\)/);
    assert.match(r.text, /contact sheet of 9 labelled moments/);
    assert.doesNotMatch(r.text, /NONE|none sound/i);
    const film = fs.readFileSync(path.join(ws, 'film.mp4')); const at = film.indexOf('stsz') + 12; const sizes = Array.from({ length: at > 12 ? film.readUInt32BE(at) : 0 }, (_, i) => film.readUInt32BE(at + 4 + i * 4)); // (how big each picture of the video is)
    assert.ok(film.length > 5000, `an empty video: ${film.length} bytes, pictures of ${sizes.join(' ')}. ${r.text}`); assert.equal(sizes.length, 30); assert.doesNotMatch(r.text, /Warnings/);
    const sheet = Buffer.from(r.meta.image.split(',')[1], 'base64');
    assert.ok(pngSize(sheet).width > 600);
  });

  test('every transition starts on the outgoing picture, ends on the incoming one and changes in between', async () => {
    const r = await probeFilm({ width: 128, height: 72, fps: 15, slowMs: 400 });
    assert.deepEqual(r.libraryProblems, []);
    assert.ok(r.results.length >= 5, `${r.results.length} transitions`);
    const bad = r.results.filter((x) => x.problems.length).map((x) => `${x.class}/${x.name}: ${x.problems.join('; ')}`);
    assert.deepEqual(bad, []);
  });

  test('the probe takes presets by name, with their options', async () => {
    const r = await probeFilm({ names: ['iris', 'star-wipe', 'burn'], width: 160, height: 90, fps: 15 });
    assert.deepEqual(r.results.map((x) => x.name), ['iris', 'star-wipe', 'burn']);
    assert.deepEqual(r.results.filter((x) => x.problems.length).map((x) => x.name), []);
    assert.notEqual(r.results[0].frames[2].fromA, r.results[1].frames[2].fromA, 'a circle and a star differ halfway');
  });

  test('every effect changes the picture', async () => {
    const r = await probeFilm({ effects: true, width: 128, height: 72, fps: 15, slowMs: 400 });
    const bad = r.results.filter((x) => x.problems.length).map((x) => `${x.class}/${x.name}: ${x.problems.join('; ')}`);
    assert.deepEqual(bad, []);
  });

  test('an unknown transition says which ones exist', async () => {
    await assert.rejects(tools.create_video({ code: 'const scenes = [{ duration: 1, draw() {} }, { duration: 1, transition: "dissolv", draw() {} }];', width: 160, height: 90, fps: 10, path: 'bad.mp4' }, ws, {}), /Unknown transition "dissolv"\. Some that exist: .*dissolve/);
  });
});
