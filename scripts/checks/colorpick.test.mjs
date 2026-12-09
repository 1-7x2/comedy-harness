// The colour picker (hidden plugin: lib/vision/pick.js, public/plugins/colorpick.js) and built-in vision's colour
// picture (lib/vision/see.js letterMapOf). Synthetic pictures only, so nothing here needs Windows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeBmp } from '../../lib/vision/image.js';
import { colorLetter, allColorFormats, designMatch, LETTER_WORDS } from '../../lib/vision/colors.js';
import { pickAt, cleanPaletteOf, rolesOf, pickColors, jpegSteps, moveLimit, noiseOf, isNoisy, parsePoints } from '../../lib/vision/pick.js';
import { letterMapOf } from '../../lib/vision/see.js';
import { colorPickIntent, colorPartAsk, colorPickRule, colorPickNote } from '../../public/plugins/colorpick.js';
import { studioToolDefs, studioCard, VISION_TOOLS } from '../../public/studio.js';

const hex = (h) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
// A picture from a painter: paint(x, y) -> [r, g, b]
function picture(W, H, paint) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = paint(x, y); const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  return { w: W, h: H, data: d };
}
// A random but repeatable ±k noise, like compression near nothing in particular.
const noise = (seed) => { let s = seed; return (k) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s % (2 * k + 1)) - k; }; };

test('colour letters: one letter that names the colour, lowercase for a darker shade', () => {
  const want = { R: '#EF4444', O: '#F97316', Y: '#FACC15', G: '#22C55E', T: '#14B8A6', B: '#2563EB', P: '#9333EA', M: '#EC4899', C: '#8B5A2B', W: '#FFFFFF', S: '#808080', D: '#000000', b: '#172554', w: '#D4D4D4', s: '#404040', r: '#5C0F0F', g: '#14532D' };
  for (const [L, h] of Object.entries(want)) assert.equal(colorLetter(hex(h)), L, `${h} should be ${L} (${LETTER_WORDS[L]})`);
  assert.equal(LETTER_WORDS.D, 'black'); assert.equal(LETTER_WORDS.C, 'brown, tan or beige'); assert.equal(LETTER_WORDS.S, 'gray');
});

test('the colour picture: black "HI" on white reads as the user drew it, and a detail wins its spot', () => {
  const rows = ['WWWWWWW', 'WDWDWDW', 'WDDDWDW', 'WDWDWDW', 'WWWWWWW'];
  // each letter of the drawing is a 10 × 20 px spot (letters are about twice as tall as they are wide)
  const img = picture(70, 100, (x, y) => (rows[Math.floor(y / 20)][Math.floor(x / 10)] === 'D' ? [0, 0, 0] : [255, 255, 255]));
  const map = letterMapOf(img, 7, { W: 70, H: 100, bg: [255, 255, 255] });
  assert.deepEqual(map.text.split('\n').slice(1).map((l) => l.replace(/^[^|]*\||\|$/g, '')), rows);
  assert.match(map.legend, /^W white #FFFFFF, D black #000000$/);
  assert.deepEqual(map.hexes, { W: '#FFFFFF', D: '#000000' });
  // a 2 px dark line through a 10 px spot (20% of it) still shows, as text would
  const line = picture(70, 20, (x) => (x % 10 >= 4 && x % 10 < 6 ? [15, 23, 42] : [255, 255, 255]));
  assert.equal(letterMapOf(line, 7, { W: 70, H: 20, bg: [255, 255, 255] }).text.split('\n')[1].replace(/^[^|]*\||\|$/g, ''), 'bbbbbbb');
});

test('every colour format, HEX and RGB first', () => {
  const f = Object.fromEntries(allColorFormats([255, 0, 0]));
  assert.equal(f.HEX, '#FF0000'); assert.equal(f.RGB, 'rgb(255, 0, 0)'); assert.equal(f.HSL, 'hsl(0, 100%, 100%)'.replace('100%)', '50%)'));
  assert.match(f.OKLCH, /^oklch\(62\.8% 0\.25[78] 29\.2\)$/); // Björn Ottosson's numbers for pure red
  assert.equal(f.CMYK, 'cmyk(0%, 100%, 100%, 0%)'); assert.equal(f.Decimal, '16711680'); assert.match(f['Android / Flutter ARGB'], /0xFFFF0000/);
  assert.match(Object.fromEntries(allColorFormats([255, 255, 255])).OKLCH, /^oklch\(100\.0% 0\.000 0\)$/);
  assert.deepEqual(allColorFormats([0, 0, 0], 128).slice(0, 4).map(([n]) => n), ['HEX', 'RGB', 'HEX with alpha', 'RGBA']);
  assert.equal(designMatch(hex('#2563EB'), 0).name, 'Tailwind blue-600');
  assert.equal(designMatch(hex('#2464EA'), 3).name, 'Tailwind blue-600');
  assert.equal(designMatch(hex('#2464EA'), 0), null);
});

test('a JPEG\'s own tables say how far a flat colour can move', () => {
  const dqt = (q0, q1) => { const seg = Buffer.alloc(2 + 2 * 65); seg.writeUInt16BE(seg.length, 0); seg[2] = 0; seg[3] = q0; seg[2 + 65] = 1; seg[3 + 65] = q1; return Buffer.concat([Buffer.from([0xFF, 0xDB]), seg]); };
  const jpg = (q0, q1) => Buffer.concat([Buffer.from([0xFF, 0xD8]), dqt(q0, q1), Buffer.from([0xFF, 0xDA, 0, 2, 0xFF, 0xD9])]);
  assert.deepEqual(jpegSteps(jpg(10, 10)), { y: 1.25, c: 1.25 }); // quality 70
  assert.equal(moveLimit('jpeg', jpegSteps(jpg(10, 10))), 3);
  assert.equal(moveLimit('jpeg', jpegSteps(jpg(23, 24))), 5); // quality 35
  assert.equal(moveLimit('jpeg', jpegSteps(jpg(2, 2))), 1); // quality 95
  assert.equal(moveLimit('png', null), 0); assert.equal(moveLimit('webp', null), 3);
  assert.equal(jpegSteps(Buffer.from('not a jpeg')), null);
});

test('a point: exact, cleaned of noise, on an edge, on a thin line, on a gradient', () => {
  const n = noise(7);
  const img = picture(200, 120, (x, y) => {
    if (x === 150 && y < 60) return hex('#0F172A'); // a 1 px navy line on white
    if (x === 149 && y < 60) return [135, 139, 149]; // its anti-aliased edge
    if (x >= 160 && y < 60) return [Math.round(34 + (x - 160) * 2), 197, 94]; // a gradient
    if (x < 100 && y < 60) return hex('#2563EB'); // a flat button
    if (x < 100) { const c = hex('#ED2553'); return c.map((v) => Math.max(0, Math.min(255, v + n(3)))); } // a noisy red area
    return [255, 255, 255];
  });
  const flat = pickAt(img, 50, 30); assert.equal(flat.kind, 'exact'); assert.deepEqual(flat.best, hex('#2563EB')); assert.equal(flat.design.name, 'Tailwind blue-600');
  const noisy = pickAt(img, 50, 90, { noisy: true }); assert.equal(noisy.kind, 'noise'); assert.deepEqual(noisy.best, hex('#ED2553'));
  assert.ok(noisy.shades > 10 && noisy.dev <= 3, `${noisy.shades} shades within ±${noisy.dev}`);
  const edge = pickAt(img, 99.5, 30); assert.ok(['exact', 'edge'].includes(edge.kind)); assert.deepEqual(edge.best, hex('#2563EB'));
  const thin = pickAt(img, 150, 30); assert.equal(thin.kind, 'detail'); assert.deepEqual(thin.best, hex('#0F172A')); assert.deepEqual(thin.on, [255, 255, 255]); assert.equal(thin.design.name, 'Tailwind slate-900');
  const aa = pickAt(img, 149, 30); assert.equal(aa.kind, 'detail', 'a point on the line\'s anti-aliased edge reads the line'); assert.deepEqual(aa.best, hex('#0F172A')); assert.ok(aa.blendHere);
  assert.equal(pickAt(img, 152, 30).kind, 'exact', 'two pixels off the line is the white beside it');
  const grad = pickAt(img, 180, 30); assert.equal(grad.kind, 'gradient'); assert.equal(grad.along.dir, 'left to right');
  assert.deepEqual(parsePoints('10,20; (30, 40)'), [[10, 20], [30, 40]]);
  const plain = picture(60, 40, (x) => (x < 30 ? [10, 20, 30] : [200, 100, 50]));
  assert.ok(noiseOf(plain) < 0.05 && !isNoisy(plain, 'png') && isNoisy(plain, 'jpeg'), 'a clean PNG is exact; any JPEG is cleaned');
  assert.ok(noiseOf(img) > 0.3 && isNoisy(img, 'png'), 'a PNG full of small noise (saved from a JPEG) is cleaned too');
});

// A UI the way a JPEG returns it: every flat area moved by a step or two, its edges ringing.
function shiftedUi({ shift = 0, ring = 0 } = {}) {
  const n = noise(3);
  const s = (c) => c.map((v) => Math.max(0, Math.min(255, v + shift)));
  return picture(400, 240, (x, y) => {
    const edge = (a, b) => Math.abs(a - b) <= 1;
    let c = s(hex('#F8FAFC'));
    if (y < 40) c = hex('#ED2553');
    if (y >= 14 && y < 26 && x >= 20 && x < 120 && (x % 8 < 3)) c = [255, 255, 255]; // white "text" on the bar
    if (x >= 30 && x < 250 && y >= 60 && y < 220) c = hex('#FFFFFF');
    if ((edge(x, 30) || edge(x, 249)) && y >= 60 && y < 220) c = hex('#E2E8F0');
    if (x >= 50 && x < 150 && y >= 170 && y < 200) c = s(hex('#2563EB'));
    if (y >= 80 && y < 92 && x >= 50 && x < 200 && x % 5 === 0) c = hex('#0F172A'); // thin dark "text" on the card
    if (ring && (edge(y, 40) || edge(x, 50) || edge(x, 149))) c = c.map((v) => Math.max(0, Math.min(255, v + n(ring))));
    return c;
  });
}

test('the picture\'s colours: flat areas, roles, what is drawn on the accent; a JPEG shift undone', () => {
  const clean = cleanPaletteOf(shiftedUi());
  const roles = rolesOf(clean, shiftedUi());
  assert.equal(roles.background.design?.name, 'Tailwind slate-50');
  assert.deepEqual(roles.surfaces[0].rgb, [255, 255, 255]);
  assert.deepEqual(roles.accents.map((a) => a.rgb), [hex('#ED2553'), hex('#2563EB')]);
  assert.deepEqual(roles.text.rgb, hex('#0F172A'));
  assert.deepEqual(roles.onAccent.rgb, [255, 255, 255], 'the white text drawn on the red bar');
  assert.ok(roles.onAccent.share, 'it is in the picture');
  // moved by 2, as quality 70 does: the file's tables allow 3, so the design colours come back
  const jpegLike = cleanPaletteOf(shiftedUi({ shift: 2, ring: 12 }), { noisy: true, move: 3 });
  const bg = jpegLike.groups[0];
  assert.deepEqual(bg.rgb, hex('#F8FAFC')); assert.deepEqual(bg.measured, hex('#FAFCFE')); assert.equal(bg.design.name, 'Tailwind slate-50');
  assert.ok(jpegLike.groups.some((g) => g.design?.name === 'Tailwind blue-600'));
  // a lossless picture never snaps a colour that is not exactly a design colour
  assert.ok(!cleanPaletteOf(shiftedUi({ shift: 2 })).groups[0].design);
});

test('pickColors: points, roles and every format, from a picture in the chat', async () => {
  const img = shiftedUi();
  const data = encodeBmp(img.w, img.h, { rgba: img.data }).toString('base64');
  const roles = await pickColors([{ name: 'ui.bmp', data }]);
  assert.match(roles.text, /never adjust them by eye/);
  assert.match(roles.text, /- background: #F8FAFC rgb\(248, 250, 252\).*= Tailwind slate-50/);
  assert.match(roles.text, /- accent: #ED2553/); assert.match(roles.text, /- text on accent: #FFFFFF/);
  assert.match(roles.text, /CSS variables: :root \{ --background: #F8FAFC; --surface: #FFFFFF; --accent: #ED2553;/);
  assert.equal(roles.results[0].card.roles[0].role, 'background');
  const pts = await pickColors([{ name: 'ui.bmp', data }], { points: '100,185; 999,999', formats: 'all' });
  assert.match(pts.text, /Point \(100, 185\): #2563EB rgb\(37, 99, 235\), blue/);
  assert.match(pts.text, /exactly Tailwind blue-600/);
  assert.match(pts.text, /OKLCH: oklch\(/); assert.match(pts.text, /SwiftUI: Color\(red: 0\.145/);
  assert.match(pts.text, /Point \(999, 999\): outside the picture/);
  assert.deepEqual(pts.results[0].card.picks, [{ x: 100, y: 185, hex: '#2563EB' }]);
  assert.ok(!/Texts and what they sit on/.test(roles.text), 'the text list comes only with texts: true (the hidden note)');
  const bad = await pickColors([{ name: 'x.png', data: Buffer.from('nope').toString('base64') }]);
  assert.match(bad.text, /could not be opened/);
});

test('the hidden plugin reads requests for a picture\'s colours in the 10 languages', () => {
  const use = ['make UI/image/video in this image color', 'Make a landing page using the colours from this screenshot', 'buatkan website pakai warna dari gambar ini', 'crea una página con los colores de esta imagen', 'diseña un logo con la paleta de esta foto', 'faça um app com as cores desta imagem', 'crée une interface avec les couleurs de cette image', 'Erstelle eine Website in den Farben dieses Bildes', 'сделай сайт в цветах этой картинки', 'この画像の色でUIを作って', '이 이미지 색상으로 웹사이트 만들어줘', '用这张图片的颜色做一个网页'];
  for (const t of use) assert.equal(colorPickIntent(t), 'use', t);
  for (const t of ['what is the hex code of the button?', 'pick the colour of the header', 'kode warna tombolnya apa?', 'このロゴのカラーコードは？']) assert.equal(colorPickIntent(t), 'ask', t);
  for (const t of ['what is the capital of France', 'fix the class in main.js', '이 이미지 검색해줘', 'この写真の景色はどこ？', 'make a todo app', 'describe this image']) assert.equal(colorPickIntent(t), '', t);
  assert.equal(colorPickIntent('bikin yang mirip', 'make it in the colours of this picture'), 'use', 'the English reading counts too');
  assert.match(colorPickRule(), /never guess a hex code/); assert.match(colorPickRule(), /call it by name and it loads/); assert.ok(!colorPickRule({ tool: true }).includes('loads'));
  const note = 'Picture "a.png":\nRoles:\n- background: #F8FAFC\nCSS variables: :root { --background: #F8FAFC; }';
  assert.match(colorPickNote(note), /real and final/); assert.match(colorPickNote(note), /- background: #F8FAFC/);
  assert.equal(colorPickNote(note, { latest: false }), '\n\n[Colours picked earlier from the picture(s) of this message: CSS variables: :root { --background: #F8FAFC; }]');
  assert.equal(colorPickNote(''), '');
  // a question about one part: the model answers it (no palette-only reply from the harness)
  for (const t of ['what is the hex code of the Save button?', 'kode warna tombolnya apa?', 'ボタンの色コードは？']) assert.ok(colorPartAsk(t), t);
  for (const t of ['what colours are in this image?', 'give me the palette of this picture']) assert.ok(!colorPartAsk(t), t);
  // a text the question names gets its answer first (qwen2.5:3b missed it further down the note)
  const withTexts = `${note}
Texts and what they sit on (…):
- "Save" at x 132–172, y 377–390: text #FFFFFF rgb(255, 255, 255) white (= pure white) on #2563EB rgb(37, 99, 235) blue (= Tailwind blue-600), contrast 5.2:1
- "Pick a colour" at x 70–204, y 132–150: text #0F172A rgb(15, 23, 42) navy on #FFFFFF rgb(255, 255, 255) white (= pure white), contrast 17.9:1`;
  const answered = colorPickNote(withTexts, { question: 'What is the exact hex code of the Save button?' });
  assert.equal(answered.split('\n')[3], 'Answer for what the message names: "Save" (x 132–172, y 377–390) sits on #2563EB blue (= Tailwind blue-600): that is the colour of its button, bar or card. The text itself is #FFFFFF.');
  assert.ok(!/Answer for/.test(colorPickNote(withTexts, { question: 'make a page in these colours' })));
});

test('the tool every model gets, its card, and the colour picture on the vision card', () => {
  assert.deepEqual(VISION_TOOLS, ['look_at_image', 'pick_color']);
  const def = studioToolDefs({}).pick_color;
  assert.deepEqual(Object.keys(def.parameters.properties), ['image', 'points', 'find_text', 'region', 'formats']);
  assert.match(def.description, /never guessed by eye/);
  const card = studioCard({ kind: 'pick', images: [{ name: 'a.png', w: 10, h: 10, picks: [{ x: 1, y: 2, hex: '#2563EB' }], roles: [{ role: 'background', hex: '#F8FAFC' }], colors: [{ hex: '#F8FAFC', share: 0.5 }] }] });
  assert.match(card, /Color picker/); assert.match(card, /data-copy="#2563EB"/); assert.match(card, /<span>Background<\/span>/);
  const vis = studioCard({ kind: 'vision', images: [{ name: 'b.png', summary: '', ascii: '    x0\ny0 |WD|', letters: { W: '#FFFFFF', D: '#000000' } }] });
  assert.match(vis, /<i class="vis-cell" style="background:#FFFFFF;color:#000">W<\/i><i class="vis-cell" style="background:#000000;color:#fff">D<\/i>/);
});
