// Real .svg files and changing one part of a picture (lib/media/svg.js, create_image's source and changes): the text
// edits themselves, what is saved and what never is, and the rules around it (approval, the chat's picked shape).
//   node --test scripts/checks/svg-parts.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { editSvg, svgAnimationSeconds, svgParts, svgSize, tidySvg } from '../../lib/media/svg.js';
import { mediaTools } from '../../lib/media/index.js';
import { mediaBrowser, closeRenderHost } from '../../lib/media/renderhost.js';
import { pngSize } from '../../lib/media/png.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { needsApproval } from '../../public/approval.js';
import { chatShape } from '../../public/mediaratio.js';
import { TOOL_TRIGGERS, wordsNeedTool } from '../../public/toolrepair.js';

const BIRD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
  <!-- <g id="ghost"> is only a comment -->
  <defs><linearGradient id="sky"><stop offset="0" stop-color="#fff"/></linearGradient><style>.a > .b { fill: red }</style></defs>
  <rect id="back" width="200" height="100" fill="url(#sky)"/>
  <g id="body"><g id="wing" data-note="a > b"><path d="M0 0L9 9"/></g><circle id='eye' cx="50" cy="40" r="6"/></g>
  <text id="name">Robin &amp; co</text>
</svg>`;

describe('svg.js', () => {
  test('the parts are the named elements of the picture, not its gradients or comments', () => {
    assert.deepEqual(svgParts(BIRD), ['back', 'body', 'wing', 'eye', 'name']);
  });

  test('set changes, adds and removes attributes and touches nothing else', () => {
    const out = editSvg(BIRD, [{ part: 'eye', set: { r: 9, fill: '#111', cy: null } }]);
    assert.ok(out.includes(`<circle id='eye' cx="50" r="9" fill="#111"/>`), out);
    assert.equal(out.replace(`<circle id='eye' cx="50" r="9" fill="#111"/>`, `<circle id='eye' cx="50" cy="40" r="6"/>`), BIRD);
    assert.ok(editSvg(BIRD, { part: '#name', set: { 'data-x': 'a "b" <c> & d' } }).includes('data-x="a &quot;b&quot; &lt;c> &amp; d"'));
    assert.throws(() => editSvg(BIRD, [{ part: 'eye', set: { 'x onload': '1' } }]), /not an attribute name/);
  });

  test('a nested part is drawn again, removed, or gets something new around it', () => {
    const again = editSvg(BIRD, [{ part: 'wing', svg: '<g id="wing"><path d="M1 1"/></g>' }]);
    assert.ok(again.includes('<g id="body"><g id="wing"><path d="M1 1"/></g><circle'), again);
    assert.deepEqual(svgParts(editSvg(BIRD, [{ part: 'body', remove: true }])), ['back', 'name']);
    assert.deepEqual(svgParts(editSvg(BIRD, [{ part: 'wing', svg: '' }])), ['back', 'body', 'eye', 'name']);
    assert.deepEqual(svgParts(editSvg(BIRD, [{ part: 'body', add: 'before', svg: '<g id="tail"/>' }])), ['back', 'tail', 'body', 'wing', 'eye', 'name']);
    assert.deepEqual(svgParts(editSvg(BIRD, [{ part: 'body', add: 'after', svg: '<g id="hat"/>' }])), ['back', 'body', 'wing', 'eye', 'hat', 'name']);
    assert.deepEqual(svgParts(editSvg(BIRD, [{ part: 'wing', add: 'inside', svg: '<g id="feather"/>' }])), ['back', 'body', 'wing', 'feather', 'eye', 'name']);
    assert.match(editSvg(BIRD, [{ part: 'svg', add: 'inside', svg: '<g id="frame"/>' }]), /<g id="frame"\/>\n<\/svg>$/);
  });

  test('find and replace, once or everywhere, and the changes run in order', () => {
    assert.ok(editSvg(BIRD, [{ find: 'Robin &amp; co', replace: 'Tit' }, { find: '>Tit<', replace: '>Wren<' }]).includes('>Wren<'));
    assert.equal(editSvg('<svg><a fill="#f00"/><b fill="#f00"/></svg>', [{ find: '#f00', replace: '#0f0', all: true }]), '<svg><a fill="#0f0"/><b fill="#0f0"/></svg>');
    assert.throws(() => editSvg('<svg><a fill="#f00"/>\n<b fill="#f00"/></svg>', [{ find: '#f00', replace: '#0f0' }]), /changes\[0\].*2 places.*all/s);
  });

  test('a change that does not fit says what to do instead', () => {
    assert.throws(() => editSvg(BIRD, [{ part: 'beak', remove: true }]), /no element has the id "beak".*back, body, wing, eye, name/);
    assert.throws(() => editSvg(BIRD, [{ part: 'wing' }]), /say what to do with "wing"/);
    assert.throws(() => editSvg(BIRD, [{ part: 'wing', svg: BIRD }]), /not a whole <svg> document/);
    assert.throws(() => editSvg(BIRD, [{ part: 'svg', remove: true }]), /the whole drawing/);
    assert.throws(() => editSvg(BIRD, []), /changes is empty/);
    assert.throws(() => editSvg(BIRD, [{}]), /needs part .* or find/);
    assert.throws(() => editSvg('<svg><g id="a"/><g id="a"/></svg>', [{ part: 'a', remove: true }]), /2 elements have the id "a"/);
  });

  test('a saved file says it is SVG, once', () => {
    assert.equal(tidySvg('<svg viewBox="0 0 1 1"/>'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>\n');
    assert.match(tidySvg('<svg><use xlink:href="#a"/></svg>'), /xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/);
    assert.equal(tidySvg(tidySvg(BIRD)), tidySvg(BIRD));
  });

  test('size and animation length are read from the drawing', () => {
    assert.deepEqual(svgSize(BIRD), { width: 200, height: 100 });
    assert.deepEqual(svgSize('<svg width="30px" height="60">'), { width: 30, height: 60 });
    assert.equal(svgSize('<svg width="100%">'), null);
    assert.equal(svgAnimationSeconds(BIRD), 0);
    assert.equal(svgAnimationSeconds('<svg><animateTransform dur="1500ms" begin="0.5s"/></svg>'), 2);
    assert.equal(svgAnimationSeconds('<svg><style>@keyframes k{to{opacity:0}} .a{animation:k 3s ease 1s infinite}</style></svg>'), 4);
  });

  test('a long drawing is scanned quickly', () => {
    const big = `<svg viewBox="0 0 9 9">${'<g id="p"><path d="M0 0L1 1" fill="#123456"/></g>'.repeat(30000).replace(/id="p"/g, (_, i) => `id="p${i}"`)}</svg>`;
    const t = performance.now();
    assert.equal(svgParts(big).length, 30000);
    assert.ok(performance.now() - t < 4000, `${performance.now() - t} ms`);
  });
});

const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-svg-'));
after(async () => { await closeRenderHost(); fs.rmSync(ws, { recursive: true, force: true }); });
const tools = mediaTools({ resolveIn: (dir, p) => path.resolve(dir, p) });

describe('create_image: source and changes', () => {
  test('what cannot be changed is refused with a reason', async () => {
    await assert.rejects(tools.create_image({ changes: [{ find: 'a', replace: 'b' }] }, ws, {}), /changes needs source/);
    await assert.rejects(tools.create_image({ source: 'none.svg', changes: [{ find: 'a', replace: 'b' }] }, ws, {}), /there is no file/);
    fs.writeFileSync(path.join(ws, 'photo.png'), 'x');
    await assert.rejects(tools.create_image({ source: 'photo.png', changes: [{ find: 'a', replace: 'b' }] }, ws, {}), /does not have the drawing behind/);
    fs.writeFileSync(path.join(ws, 'fake.svg'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));
    await assert.rejects(tools.create_image({ source: 'fake.svg', changes: [{ find: 'a', replace: 'b' }] }, ws, {}), /is not an SVG drawing \(it is a PNG/);
    await assert.rejects(tools.create_image({ source: 'a.svg', svg: BIRD }, ws, {}), /not both/);
  });
});

const browser = mediaBrowser();
describe('create_image saves real .svg files', { skip: !browser.ok ? browser.reason : false }, () => {
  const read = (f) => fs.readFileSync(path.join(ws, f), 'utf8');

  test('a path ending in .svg holds the drawing, not a PNG, in its own shape', async () => {
    const r = await tools.create_image({ svg: BIRD.replace(' xmlns="http://www.w3.org/2000/svg"', ''), path: 'art/bird.svg' }, ws, {});
    assert.match(read('art/bird.svg'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 200 100">/);
    const [card] = r.meta.media;
    assert.deepEqual([card.kind, card.mime, card.width, card.height], ['image', 'image/svg+xml', 1024, 512]);
    assert.match(r.meta.image, /^data:image\/png;base64,/); // the model sees it drawn
    assert.match(r.text, /Parts with an id: back, body, wing, eye, name/);
  });

  test('format svg works without a path, and html cannot be one', async () => {
    const r = await tools.create_image({ svg: BIRD, format: 'svg', name: 'Bird' }, ws, {});
    assert.equal(r.meta.media[0].path, path.join(ws, 'media', 'images', 'bird.svg'));
    await assert.rejects(tools.create_image({ html: '<p>x</p>', path: 'x.svg' }, ws, {}), /needs svg .* not html/);
    const fox = await tools.create_image({ svg: BIRD, format: 'svg', icon: true, name: 'fox' }, ws, {}); // gemma4:e4b, asked for a logo as an SVG file
    assert.equal(fox.meta.media[0].path, path.join(ws, 'media', 'images', 'fox.svg'));
  });

  test('changes go back into the same .svg; a change that breaks it leaves the file alone', async () => {
    await tools.create_image({ source: 'art/bird.svg', changes: [{ part: 'eye', set: { fill: '#0a0' } }] }, ws, {});
    const good = read('art/bird.svg');
    assert.match(good, /fill="#0a0"/);
    await assert.rejects(tools.create_image({ source: 'art/bird.svg', changes: [{ find: '</text>', replace: '' }] }, ws, {}), /Not saved.*not well-formed/s);
    assert.equal(read('art/bird.svg'), good);
  });

  test('a PNG made from svg can be changed too, at the same size, until someone else changes the file', async () => {
    await tools.create_image({ svg: BIRD, path: 'art/bird.png', width: 400, height: 200 }, ws, {});
    const before = fs.readFileSync(path.join(ws, 'art/bird.png'));
    const r = await tools.create_image({ source: 'art/bird.png', changes: JSON.stringify([{ part: 'back', set: { fill: '#f00' } }]) }, ws, {});
    const now = fs.readFileSync(path.join(ws, 'art/bird.png'));
    assert.match(r.text, /^Changed /);
    assert.deepEqual(pngSize(now), { width: 400, height: 200 });
    assert.notDeepEqual(now, before);
    fs.appendFileSync(path.join(ws, 'art/bird.png'), 'x');
    await assert.rejects(tools.create_image({ source: 'art/bird.png', changes: [{ part: 'back', remove: true }] }, ws, {}), /changed since/);
  });

  test('a .svg becomes a PNG with source and path, and the .svg stays', async () => {
    const was = read('art/bird.svg');
    await tools.create_image({ source: 'art/bird.svg', path: 'art/small.png', width: 100, height: 50 }, ws, {});
    assert.deepEqual(pngSize(fs.readFileSync(path.join(ws, 'art/small.png'))), { width: 100, height: 50 });
    assert.equal(read('art/bird.svg'), was);
  });

  test('an animated drawing comes back as a sheet of frames', async () => {
    const r = await tools.create_image({ path: 'art/ball.svg', svg: '<svg viewBox="0 0 160 90"><rect width="160" height="90" fill="#234"/><circle id="ball" cx="20" cy="45" r="12" fill="#f80"><animate attributeName="cx" values="20;140;20" dur="1s" repeatCount="indefinite"/></circle></svg>' }, ws, {});
    assert.match(r.text, /It is animated \(1 s a round\)/);
    const { width, height } = pngSize(Buffer.from(r.meta.image.split(',')[1], 'base64'));
    assert.ok(width > 0 && height > 0);
    assert.doesNotMatch(r.text, /Nothing moves/);
  });
});

describe('the rules around it', () => {
  test('the tool offers svg, source and changes', () => {
    const d = EXTRA_TOOL_DEFS.find((x) => x.name === 'create_image');
    assert.ok(d.parameters.properties.format.enum.includes('svg'));
    assert.ok(d.parameters.properties.source && d.parameters.properties.changes);
  });

  test('changing a file outside the folder, or reading one, asks like writing there', () => {
    const inside = path.join(ws, 'a.svg');
    const ctx = { preset: 'workspace', inside: (p) => !path.isAbsolute(p) || p.startsWith(ws), inAdded: () => false, grants: [] };
    const ask = (args) => needsApproval({ name: 'create_image', args }, ctx);
    const far = path.resolve(os.homedir(), 'elsewhere', 'a.svg');
    assert.equal(ask({ source: 'a.svg', changes: [{}] }), false);
    assert.equal(ask({ source: inside, changes: [{}] }), false);
    assert.equal(ask({ source: far, changes: [{}] }), true);
    assert.equal(ask({ source: far, path: 'copy.png' }), true);
  });

  test('a drawing named in svg is only taken from inside the folder', async () => {
    for (const svg of ['../secret.svg', 'C:\\x\\secret.svg', '/etc/secret.svg', '~/secret.svg']) {
      const r = await tools.create_image({ svg }, ws, {}).catch((e) => ({ text: e.message }));
      assert.doesNotMatch(r.text, /there is no file/, svg); // never looked for
    }
  });

  test('a changed picture keeps its shape when the chat has another one picked', () => {
    const args = { source: 'a.svg', changes: [{ part: 'x', remove: true }] };
    assert.deepEqual(chatShape('create_image', args, { ratio: '16:9' }), { args });
  });

  test('asking for an SVG loads the tool; code about SVGs does not', () => {
    const hit = (s) => TOOL_TRIGGERS.some(([n, re]) => n === 'create_image' && re.test(s));
    assert.ok(hit('make an svg of a fox'));
    assert.ok(hit('save that drawing as svg'));
    assert.ok(hit('change the ears in fox.svg to blue'));
    assert.ok(!hit('create an svg parser in rust'));
    assert.ok(!hit('why is my svg blurry'));
  });

  test('a short request for a picture or a voice is not small talk on a local model', () => {
    for (const t of ['Draw a simple picture of a red balloon over green hills.', 'draw me a dragon', 'say hello out loud', 'a gunshot sound please']) assert.ok(wordsNeedTool(t), t);
    for (const t of ['tell me a joke', 'what does lowkey mean', 'who won the world cup', 'remember that I like tea']) assert.ok(!wordsNeedTool(t), t);
    const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
    assert.match(app.slice(app.indexOf('function lightTurn')).slice(0, 2500), /if \(wordsNeedTool\(text, intentText\(text\)\)\) return false;/);
  });
});
