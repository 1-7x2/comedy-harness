// create_3d (lib/media/index.js, renderhost.js render3d, page/three-*.js, page/ttf.js): which format makes what, the
// installed fonts 3D text reads, clear errors, and with a browser: a picture, a video, .glb and .stl files with their
// four views, and the worked example in skills/3d-craft rendering as it should.
//   node --test scripts/checks/media-3d.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaTools, format3d, MEDIA_MIME } from '../../lib/media/index.js';
import { mediaBrowser, closeRenderHost, findFont, explainSceneError } from '../../lib/media/renderhost.js';
import { parseTTF } from '../../lib/media/page/ttf.js';
import { pngSize } from '../../lib/media/png.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { needsApproval } from '../../public/approval.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-3d-'));
const tools = mediaTools({ resolveIn: (dir, p) => path.resolve(dir, p) });
after(() => fs.rmSync(ws, { recursive: true, force: true }));
const FONTS = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
const fontFile = (f) => (fs.existsSync(path.join(FONTS, f)) ? path.join(FONTS, f) : null);

describe('create_3d arguments', () => {
  test('the format decides what is made: a picture, a video or a model file', () => {
    assert.deepEqual(format3d({}), { format: 'png', kind: 'picture' });
    assert.deepEqual(format3d({ format: 'jpg' }), { format: 'jpeg', kind: 'picture' });
    assert.deepEqual(format3d({ duration: 4 }), { format: 'mp4', kind: 'video' });
    assert.deepEqual(format3d({ format: 'gif' }), { format: 'gif', kind: 'video' });
    assert.deepEqual(format3d({ path: 'print/bracket.stl' }), { format: 'stl', kind: 'model' });
    assert.deepEqual(format3d({ format: '.gltf' }), { format: 'glb', kind: 'model' });
    assert.deepEqual(format3d({ path: 'out/scene.webm', duration: 2 }), { format: 'webm', kind: 'video' });
    assert.throws(() => format3d({ format: 'fbx' }), /cannot make "fbx".*glb, stl or obj/);
  });

  test('no code says what a scene looks like', async () => {
    await assert.rejects(tools.create_3d({}, ws, {}), /needs code: a Three\.js scene, with function setup\(info\)/);
  });

  test('an error past the last line of the code is a bracket left open', () => {
    const code = 'function setup() {\n  const a = 1;';
    assert.match(explainSceneError('Scene error at line 3: SyntaxError: Unexpected end of input', code), /^Scene error at the end of your code: SyntaxError: Unexpected end of input \(a bracket, brace, parenthesis or quote is probably not closed\)$/);
    assert.equal(explainSceneError('Scene error at line 2: ReferenceError: b is not defined', code), 'Scene error at line 2: ReferenceError: b is not defined');
    assert.equal(explainSceneError('something else', code), 'something else');
  });
});

describe('fonts for 3D text', { skip: process.platform !== 'win32' ? 'Windows fonts' : false }, () => {
  test('a TrueType font becomes outlines THREE.Font reads', { skip: !fontFile('arial.ttf') && 'no Arial' }, () => {
    const f = parseTTF(fs.readFileSync(fontFile('arial.ttf')));
    assert.equal(f.unitsPerEm, 2048);
    assert.ok(f.has('A') && f.has('é') && !f.has('\u{1F600}'));
    const d = f.fontData('Ab', 0.05);
    assert.deepEqual(Object.keys(d.glyphs).sort(), ['?', 'A', 'b']);
    assert.equal(d.resolution, 2048);
    assert.match(d.glyphs.A.o, /^m -?\d+ -?\d+ (l|q) /);
    assert.match(d.glyphs.b.o, / q /); // curves
    assert.equal(d.glyphs.A.ha, f.fontData('A').glyphs.A.ha + Math.round(0.05 * 2048)); // letter spacing
  });

  test('a collection (.ttc) reads its first font, with Chinese', { skip: !fontFile('msyh.ttc') && 'no Microsoft YaHei' }, () => {
    const f = parseTTF(fs.readFileSync(fontFile('msyh.ttc')));
    assert.ok(f.has('中'));
    assert.ok(f.fontData('中').glyphs['中'].o.length > 50);
  });

  test('PostScript outlines are refused by name', () => {
    const b = new Uint8Array(64); b.set([0x4f, 0x54, 0x54, 0x4f]); // "OTTO"
    assert.throws(() => parseTTF(b.buffer), /PostScript \(CFF\) outlines/);
  });

  test('fonts are found by their name; a wrong name lists the installed ones', { skip: !fontFile('segoeuib.ttf') && 'no Segoe UI' }, () => {
    assert.equal(path.basename(findFont('Segoe UI Bold').file).toLowerCase(), 'segoeuib.ttf');
    assert.equal(path.basename(findFont('segoeuib.ttf').file).toLowerCase(), 'segoeuib.ttf');
    const miss = findFont('No Such Font 12345');
    assert.ok(!miss.file);
    assert.match(miss.error, /No Such Font 12345/);
    assert.match(miss.error, /Segoe UI/);
  });
});

describe('wiring', () => {
  const def = EXTRA_TOOL_DEFS.find((d) => d.name === 'create_3d');
  test('the tool is defined with what the code reads, and its files are served as models', () => {
    assert.ok(def, 'create_3d is in EXTRA_TOOL_DEFS');
    assert.deepEqual(def.parameters.required, ['code']);
    assert.deepEqual(def.parameters.properties.format.enum, ['png', 'jpeg', 'webp', 'mp4', 'webm', 'gif', 'glb', 'stl', 'obj']);
    for (const k of ['time', 'duration', 'assets', 'sound', 'background']) assert.ok(def.parameters.properties[k], k);
    assert.match(def.description, /find_guide 3d-craft/);
    assert.equal(MEDIA_MIME.glb, 'model/gltf-binary');
    assert.equal(MEDIA_MIME.stl, 'model/stl');
    assert.ok(fs.existsSync(path.join(ROOT, 'public', 'vendor', 'three.min.js')));
  });
  test('it runs in the working folder and asks outside it', () => {
    const ctx = { preset: 'workspace', inside: (p) => !path.isAbsolute(p) || p.startsWith(ws), inAdded: () => false, grants: [] };
    assert.equal(needsApproval({ name: 'create_3d', args: { code: 'x', path: 'models/a.glb' } }, ctx), false);
    assert.equal(needsApproval({ name: 'create_3d', args: { code: 'x', path: process.platform === 'win32' ? 'C:\\Windows\\a.glb' : '/etc/a.glb' } }, ctx), true);
  });
});

const browser = mediaBrowser();
describe('create_3d with a browser', { skip: !browser.ok ? browser.reason : false }, () => {
  after(() => closeRenderHost());
  const SCENE = `let box;
async function setup({ THREE, scene, kit }) {
  kit.studio({ color: '#24303a', size: 3 });
  box = new THREE.Mesh(kit.roundedBox(1, 1, 1, 0.12), new THREE.MeshStandardMaterial({ color: '#ed2553', roughness: 0.4 }));
  box.position.y = 0.5; box.castShadow = true;
  scene.add(box);
  kit.frame(box, { padding: 1.6 });
  return box;
}
function update(t) { box.rotation.y = t; }`;

  test('a picture: a PNG the model sees, with the scene counted', async () => {
    const r = await tools.create_3d({ code: SCENE, width: 256, height: 192, name: 'Red Box' }, ws, {});
    const file = path.join(ws, 'media', 'images', 'red-box.png');
    assert.deepEqual(pngSize(fs.readFileSync(file)), { width: 256, height: 192 });
    assert.match(r.meta.image, /^data:image\/png;base64,/);
    assert.equal(r.meta.media[0].kind, 'image');
    assert.match(r.text, /1 mesh, [\d,]+ triangles, 3 lights, shadows on/);
  });

  test('a .glb model: the subject only, with four views; the chat shows one card that turns', async () => {
    const r = await tools.create_3d({ code: SCENE, path: 'models/box.glb' }, ws, {});
    const file = path.join(ws, 'models', 'box.glb');
    assert.equal(fs.readFileSync(file).subarray(0, 4).toString('latin1'), 'glTF');
    const views = path.join(ws, 'models', 'box.views.png');
    assert.deepEqual(pngSize(fs.readFileSync(views)), { width: 1024, height: 1024 });
    const [model, pic] = r.meta.media;
    assert.equal(model.kind, 'model');
    assert.equal(model.mime, 'model/gltf-binary');
    assert.equal(model.preview, pic.path); // the chat shows the pair once (mediaCardsHtml)
    assert.match(r.text, /1 mesh, [\d,]+ triangles;/); // no studio lights in the file
    assert.match(r.text, /1 × 1 × 1 units/);
  });

  test('an .stl for printing: binary STL of the subject', async () => {
    await tools.create_3d({ code: SCENE, format: 'stl', name: 'bracket' }, ws, {});
    const bytes = fs.readFileSync(path.join(ws, 'media', 'models', 'bracket.stl'));
    const n = bytes.readUInt32LE(80);
    assert.ok(n > 100, `${n} triangles`);
    assert.equal(bytes.length, 84 + 50 * n);
  });

  test('a video: frames rendered on the clock, with a contact sheet', async () => {
    const r = await tools.create_3d({ code: SCENE, duration: 0.5, fps: 10, width: 160, height: 96 }, ws, {});
    const file = r.meta.media[0].path;
    assert.equal(path.extname(file), '.mp4');
    assert.ok(fs.statSync(file).size > 1000);
    assert.match(r.text, /160×96, 0\.5 s at 10 fps, 5 frames/);
    assert.match(r.meta.image, /^data:image\/png;base64,/);
  });

  test('mistakes come back clearly', async () => {
    await assert.rejects(tools.create_3d({ code: 'async function setup({ scene }) {\n  scene.add(' }, ws, {}), /at the end of your code/);
    await assert.rejects(tools.create_3d({ code: 'function draw(ctx, t) { ctx.fillRect(0, 0, 10, 10); }' }, ws, {}), /create_video/);
    await assert.rejects(tools.create_3d({ code: 'async function setup({ kit }) {\n  await kit.text3d("Hi", { font: "No Such Font 12345" });\n}' }, ws, {}), /No Such Font 12345/);
    await assert.rejects(tools.create_3d({ code: 'function setup({ scene }) {\n  scene.add(undefinedThing);\n}' }, ws, {}), /undefinedThing is not defined \(at line 2\)/);
  });

  test('the worked example in skills/3d-craft renders cleanly', async () => {
    const md = fs.readFileSync(path.join(ROOT, 'skills', '3d-craft', 'SKILL.md'), 'utf8');
    const code = [...md.matchAll(/```js\r?\n([\s\S]*?)```/g)].map((m) => m[1]).find((c) => c.includes('LatheGeometry'));
    assert.ok(code, 'the example is in the guide');
    const r = await tools.create_3d({ code, time: 4, width: 320, height: 180, path: 'example.png' }, ws, {});
    assert.doesNotMatch(r.text, /Warnings|Errors/, r.text);
    const m = await tools.create_3d({ code, format: 'glb', path: 'example.glb' }, ws, {});
    assert.match(m.text, /4 meshes/); // the cup and saucer, not the title
  });
});
