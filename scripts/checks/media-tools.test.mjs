// The media tools as models call them (lib/media/index.js mediaTools): where files go, that a name of its own never
// replaces a file, what comes back to the model and the chat card, the sound module, and the wiring around them
// (tool definitions, approvals, the words that load them, guides and the translated words on screen).
//   node --test scripts/checks/media-tools.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaTools, MEDIA_TOOLS, MEDIA_MIME } from '../../lib/media/index.js';
import { mediaBrowser, closeRenderHost } from '../../lib/media/renderhost.js';
import { decodeIco, pngSize } from '../../lib/media/png.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { needsApproval } from '../../public/approval.js';
import { TOOL_TRIGGERS } from '../../public/toolrepair.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-media-'));
const seen = { before: [], after: [], registered: [] };
const tools = mediaTools({
  resolveIn: (dir, p) => path.resolve(dir, p),
  before: async (ctx, file) => { seen.before.push(file); },
  after: async (ctx, file, created) => { seen.after.push([file, created]); },
  register: (file) => seen.registered.push(file),
});
after(() => fs.rmSync(ws, { recursive: true, force: true }));

describe('create_sound', () => {
  test('a preset becomes a WAV in media/sounds, with a picture and a card', async () => {
    const r = await tools.create_sound({ preset: 'gunshot', seed: 3 }, ws, {});
    const file = path.join(ws, 'media', 'sounds', 'gunshot.wav');
    assert.ok(fs.existsSync(file), r.text);
    const head = fs.readFileSync(file).subarray(0, 12).toString('latin1');
    assert.equal(head.slice(0, 4), 'RIFF');
    assert.equal(head.slice(8, 12), 'WAVE');
    assert.match(r.text, /What it sounds like, measured:/);
    assert.match(r.meta.image, /^data:image\/png;base64,/);
    const [card] = r.meta.media;
    assert.equal(card.kind, 'audio');
    assert.equal(card.path, file);
    assert.equal(card.mime, 'audio/wav');
    assert.ok(card.duration > 0.1 && card.duration < 5, `duration ${card.duration}`);
    assert.deepEqual(seen.after.at(-1), [file, true]);
    assert.equal(seen.registered.at(-1), file);
  });

  test('a second sound with the same name gets a new file instead of replacing the first', async () => {
    const first = fs.readFileSync(path.join(ws, 'media', 'sounds', 'gunshot.wav'));
    const r = await tools.create_sound({ preset: 'gunshot', seed: 9 }, ws, {});
    assert.equal(r.meta.media[0].path, path.join(ws, 'media', 'sounds', 'gunshot-2.wav'));
    assert.deepEqual(fs.readFileSync(path.join(ws, 'media', 'sounds', 'gunshot.wav')), first);
  });

  test('a path asked for is used as given, with the extension added', async () => {
    const r = await tools.create_sound({ spec: { layers: [{ type: 'osc', wave: 'sine', freq: 'A4', duration: 0.2, envelope: 'perc' }] }, path: 'assets/beep' }, ws, {});
    assert.equal(r.meta.media[0].path, path.join(ws, 'assets', 'beep.wav'));
  });

  test('sounds: one ES module that plays them, or a global script', async () => {
    const r = await tools.create_sound({ sounds: { shot: { preset: 'gunshot' }, coin: { preset: 'coin' } }, path: 'src/sounds.js' }, ws, {});
    const js = fs.readFileSync(path.join(ws, 'src', 'sounds.js'), 'utf8');
    assert.match(js, /export default ComedySound;\s*$/);
    assert.match(js, /"shot"/);
    assert.match(r.text, /import ComedySound from '\.\/sounds\.js'; ComedySound\.play\('shot'\)/);
    assert.equal(r.meta.presentedFiles[0].path, path.join(ws, 'src', 'sounds.js'));
    const g = await tools.create_sound({ sounds: { tick: { preset: 'clock_tick' } }, module_format: 'global', path: 'web/sfx.js' }, ws, {});
    assert.match(fs.readFileSync(path.join(ws, 'web', 'sfx.js'), 'utf8'), /window\.ComedySound = ComedySound/);
    assert.match(g.text, /<script src="sfx\.js"><\/script>/);
  });

  test('list_presets lists effects and instruments', async () => {
    const r = await tools.create_sound({ list_presets: true }, ws, {});
    for (const w of ['gunshot', 'timer_done', 'coin', 'piano', 'kalimba']) assert.match(r.text, new RegExp(`- ${w}`));
  });

  test('nothing to make, or a broken spec, says what to give', async () => {
    await assert.rejects(tools.create_sound({}, ws, {}), /needs spec .* or preset/);
    await assert.rejects(tools.create_sound({ spec: '{not json' }, ws, {}), /spec is not valid JSON/);
  });
});

describe('create_image and create_video arguments', () => {
  test('create_image needs svg or html, not both', async () => {
    await assert.rejects(tools.create_image({}, ws, {}), /needs svg .* or html/);
    await assert.rejects(tools.create_image({ svg: '<svg/>', html: '<p>x</p>' }, ws, {}), /not both/);
  });
  test('create_video needs code or html', async () => {
    await assert.rejects(tools.create_video({}, ws, {}), /needs code/);
  });
});

const browser = mediaBrowser();
describe('create_image with a browser', { skip: !browser.ok ? browser.reason : false }, () => {
  after(() => closeRenderHost());
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="#ed2553"/><circle cx="32" cy="32" r="12" fill="#fff"/></svg>';

  test('an SVG becomes a PNG the model sees and the chat shows', async () => {
    const r = await tools.create_image({ svg: SVG, width: 128, name: 'Badge Logo' }, ws, {});
    const file = path.join(ws, 'media', 'images', 'badge-logo.png');
    assert.equal(r.meta.media[0].path, file);
    assert.deepEqual(pngSize(fs.readFileSync(file)), { width: 128, height: 128 });
    assert.match(r.meta.image, /^data:image\/png;base64,/);
    assert.equal(r.meta.media[0].kind, 'image');
  });

  test('icon: an .ico with every size plus its 256 px PNG, shown as one card', async () => {
    const r = await tools.create_image({ svg: SVG, path: 'build/icon.ico' }, ws, {});
    const ico = decodeIco(fs.readFileSync(path.join(ws, 'build', 'icon.ico')));
    assert.deepEqual(ico.map((e) => e.width).sort((a, b) => a - b), [16, 24, 32, 48, 64, 128, 256]);
    assert.deepEqual(pngSize(fs.readFileSync(path.join(ws, 'build', 'icon.png'))), { width: 256, height: 256 });
    const [icoCard, pngCard] = r.meta.media;
    assert.equal(icoCard.preview, pngCard.path); // the chat shows the pair once (mediaCardsHtml)
  });
});

describe('wiring', () => {
  const defs = Object.fromEntries(EXTRA_TOOL_DEFS.map((d) => [d.name, d]));

  test('the four tools are defined, with the options the code reads', () => {
    for (const n of [...MEDIA_TOOLS, 'computer']) assert.ok(defs[n], `${n} is not in EXTRA_TOOL_DEFS`);
    assert.ok(defs.create_sound.parameters.properties.module_format);
    assert.deepEqual(defs.create_video.parameters.properties.format.enum, ['mp4', 'webm', 'gif']);
    for (const ext of ['png', 'ico', 'wav', 'mp4', 'webm', 'gif']) assert.ok(MEDIA_MIME[ext], ext);
  });

  test('the guides the tool descriptions name exist', () => {
    for (const d of EXTRA_TOOL_DEFS) {
      for (const m of d.description.matchAll(/find_guide ([a-z0-9-]+)/g)) {
        const file = path.join(ROOT, 'skills', m[1], 'SKILL.md');
        assert.ok(fs.existsSync(file), `${d.name} names the guide ${m[1]}`);
        assert.match(fs.readFileSync(file, 'utf8'), new RegExp(`^---\\r?\\nname: ${m[1]}\\r?\\n`));
      }
    }
  });

  test('media tools run in the working folder and ask outside it', () => {
    const ctx = { preset: 'workspace', inside: (p) => !path.isAbsolute(p) || p.startsWith(ws), inAdded: () => false, grants: [] };
    assert.equal(needsApproval({ name: 'create_sound', args: { preset: 'beep' } }, ctx), false);
    assert.equal(needsApproval({ name: 'create_image', args: { svg: '<svg/>', path: 'build/icon.ico' } }, ctx), false);
    assert.equal(needsApproval({ name: 'create_video', args: { code: 'x', path: process.platform === 'win32' ? 'C:\\Windows\\x.mp4' : '/etc/x.mp4' } }, ctx), true);
  });

  test('the user\'s words load the right tool, and only that', () => {
    const hit = (s) => TOOL_TRIGGERS.filter(([, re]) => re.test(s)).map(([n]) => n).filter((n) => MEDIA_TOOLS.has(n) || n === 'computer');
    assert.deepEqual(hit('make a logo for my app'), ['create_image']);
    assert.deepEqual(hit('add a gunshot sound to the game'), ['create_sound']);
    assert.deepEqual(hit('make a short animation with background music'), ['create_sound', 'create_video']);
    assert.deepEqual(hit('click the start menu on my screen'), ['computer']);
    assert.deepEqual(hit('create an image upload page'), []);
    assert.deepEqual(hit('build a video player component'), []);
  });

  test('every new on-screen word is in the translation catalog', () => {
    const en = new Set(fs.readFileSync(path.join(ROOT, 'scripts', 'i18n', 'en.txt'), 'utf8').split(/\r?\n/).map((l) => /^\d+\t(.*)$/.exec(l)?.[1]).filter(Boolean));
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    const cards = app.slice(app.indexOf('const MEDIA_ICON'), app.indexOf('function drawWave'));
    const comp = fs.readFileSync(path.join(ROOT, 'lib', 'computer', 'index.js'), 'utf8');
    const words = [
      ...[...cards.matchAll(/\bT\('([^']+)'/g)].map((m) => m[1]),
      ...[...app.matchAll(/T\(el\.paused \? '([^']+)' : '([^']+)'\)/g)].flatMap((m) => [m[1], m[2]]),
      ...[...comp.matchAll(/\bt\('([^'.][^']*)'\)/g)].map((m) => m[1]),
      ...Object.values(Object.fromEntries([...comp.slice(comp.indexOf('const ACTION_STATUS')).split('};')[0].matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]]))),
    ];
    assert.ok(words.length > 25, `found ${words.length} words`);
    const missing = [...new Set(words)].filter((w) => !en.has(w));
    assert.deepEqual(missing, []);
  });
});
