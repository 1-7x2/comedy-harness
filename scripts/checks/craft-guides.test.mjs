// The picture, video and 3D craft guides (skills/picture-craft, skills/video-craft, skills/3d-craft): which requests load them before the
// model starts (public/toolrepair.js craftGuidesFor), and that their worked examples are whole and run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { craftGuidesFor, TOOL_TRIGGERS } from '../../public/toolrepair.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const guide = (name) => fs.readFileSync(path.join(ROOT, 'skills', name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n'); // a CRLF checkout too
// The worked example: the longest code block of that language.
const block = (md, lang) => [...md.matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)\\n```', 'g'))].map((m) => m[1]).sort((a, b) => b.length - a.length)[0] || '';

test('a picture or a video asked for loads its craft guide; other words do not', () => {
  for (const ask of ['Generate image of a cat.', 'make me a poster for the bake sale', 'draw me a dragon', 'paint a sunset over the sea', 'Design a logo for my cafe', 'create an illustration of a lighthouse']) {
    assert.deepEqual(craftGuidesFor(ask), ['picture-craft'], ask);
  }
  for (const ask of ['make an intro video for my channel', 'create a short animation of a bouncing ball', 'render a gif of a spinning coin']) {
    assert.deepEqual(craftGuidesFor(ask), ['video-craft'], ask);
  }
  for (const ask of ['draw a diagram of the login flow', 'this should draw attention to the button', 'fix the image upload component', 'what can you do?', 'draw conclusions from the logs', 'run the tests']) {
    assert.deepEqual(craftGuidesFor(ask), [], ask);
  }
  for (const ask of ['make a 3D model of a chair', 'render a 3d logo for my brand', 'create a 3D animation of a spinning coin', 'I need an STL file for my 3d printer', 'make a .glb of a sword for my game', 'design a 3d printable phone stand', 'make me a three-dimensional rocket']) {
    assert.deepEqual(craftGuidesFor(ask), ['3d-craft'], ask); // (only the 3D guide, even for "a 3D logo")
  }
  for (const ask of ['add a 3D button effect with css', 'make the card flip in 3d', 'make a 3d-looking button', 'build a 3d game in three.js', 'fix the 3d model loader']) {
    assert.deepEqual(craftGuidesFor(ask), [], ask);
  }
  // the same words in English (a message in another language goes through intentText first)
  assert.deepEqual(craftGuidesFor('buatkan gambar kucing', 'make an image of a cat'), ['picture-craft']);
  // "draw me a dragon" also loads create_image itself
  assert.ok(TOOL_TRIGGERS.some(([n, re]) => n === 'create_image' && re.test('draw me a dragon')));
});

test('the guides are well formed, and the tools point to them', () => {
  for (const name of ['picture-craft', 'video-craft', '3d-craft']) {
    const md = guide(name);
    const fm = /^---\n([\s\S]*?)\n---\n/.exec(md);
    assert.ok(fm, `${name} has frontmatter`);
    assert.match(fm[1], new RegExp(`^name: ${name}$`, 'm'));
    assert.match(fm[1], /^description: .{80,}/m);
    assert.ok(md.length < 14000, `${name} stays small enough to load for a small model (${md.length} chars)`);
  }
  const tools = fs.readFileSync(path.join(ROOT, 'public', 'extra-tools.js'), 'utf8');
  assert.match(tools, /find_guide picture-craft/);
  assert.match(tools, /find_guide video-craft/);
  assert.match(tools, /find_guide 3d-craft/);
});

test('the picture example is a whole SVG with every layer it teaches', () => {
  const svg = block(guide('picture-craft'), 'svg');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1024 1024">/);
  assert.match(svg, /<\/svg>$/);
  for (const part of ['radialGradient', 'linearGradient', 'feGaussianBlur', 'feTurbulence', 'clipPath', 'url(#vignette)']) assert.ok(svg.includes(part), part);
  // tags open and close in order
  const stack = [];
  for (const m of svg.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2]); else stack.push(m[2]);
  }
  assert.deepEqual(stack, []);
  // every url(#id) it uses is defined
  for (const [, id] of svg.matchAll(/url\(#([\w-]+)\)/g)) assert.ok(svg.includes(`id="${id}"`), id);
});

test('the video example runs: setup, then draw at every beat, with only the easings create_video has', async () => {
  const code = block(guide('video-craft'), 'js');
  assert.match(code, /function draw\(ctx, t,/);
  const calls = new Set();
  const ctx = new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => { calls.add(k); })),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  const eases = { in: (p) => p * p, out: (p) => 1 - (1 - p) ** 2, inOut: (p) => p, outBack: (p) => p, outElastic: (p) => p, outBounce: (p) => p };
  const used = new Set([...code.matchAll(/ease\.(\w+)/g)].map((m) => m[1]));
  for (const e of used) assert.ok(e in eases, `ease.${e} exists`);
  const scene = new Function(`${code}\nreturn { setup, draw };`)();
  const info = { width: 1280, height: 720, fps: 30, duration: 5, ease: eases };
  await scene.setup(info);
  for (const t of [0, 0.5, 1.2, 1.7, 2.4, 3.5, 4.99]) scene.draw(ctx, t, { ...info, progress: t / 5 });
  for (const k of ['fillRect', 'arc', 'fillText', 'setTransform']) assert.ok(calls.has(k), k);
});
