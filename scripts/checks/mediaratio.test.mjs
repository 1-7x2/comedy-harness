// Picture and video shapes (public/mediaratio.js): the named ratios and the sizes they are made at, reading a ratio
// out of a word or a "16:9", sizing one media call (shapeArgs, chatShape), and the line the model is given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RATIOS, parseRatio, nearestRatio, sizeFor, shapeArgs, userSetsShape, chatShape, ratioPromptLine } from '../../public/mediaratio.js';

const even = (n) => Number.isInteger(n) && n % 2 === 0;

test('ratios: every picture and video size is even, keeps the ratio, and the ids are unique', () => {
  assert.equal(new Set(RATIOS.map((r) => r.id)).size, RATIOS.length, 'ids are unique');
  for (const id of ['1:1', '16:9', '9:16', '4:3', '3:4']) assert.ok(RATIOS.some((r) => r.id === id), `has ${id}`);
  for (const r of RATIOS) {
    assert.ok(r.w > 0 && r.h > 0, `${r.id} has its numbers`);
    for (const kind of ['image', 'video']) {
      const [w, h] = r[kind];
      assert.ok(even(w), `${r.id} ${kind} width ${w} is a whole even number`);
      assert.ok(even(h), `${r.id} ${kind} height ${h} is a whole even number`);
      const want = r.w / r.h;
      assert.ok(Math.abs(w / h - want) / want <= 0.01, `${r.id} ${kind} ${w}x${h} keeps the ratio`);
    }
  }
});

test('parseRatio: numbers written any way, the words for a shape, and nothing', () => {
  assert.equal(parseRatio('16:9'), '16:9');
  assert.equal(parseRatio('16/9'), '16:9');
  assert.equal(parseRatio('16x9'), '16:9');
  assert.equal(parseRatio('16 by 9'), '16:9');
  assert.equal(parseRatio('portrait'), '9:16');
  assert.equal(parseRatio('square'), '1:1');
  for (const empty of ['default', 'auto', '']) assert.equal(parseRatio(empty), null, `${empty || 'empty'} means nothing picked`);
  // A size the user gave: the named ratio it is closest to.
  assert.equal(parseRatio('1920:1080'), '16:9');
  assert.equal(parseRatio('banana'), null);
});

test('nearestRatio: the named shape a size has, or null', () => {
  assert.equal(nearestRatio(1920, 1080), '16:9');
  assert.equal(nearestRatio(1000, 1000), '1:1');
  assert.equal(nearestRatio(1000, 700), null);
  assert.equal(nearestRatio(0, 5), null);
});

test('sizeFor: the size a ratio is made at for a picture and a video, and null when there is no ratio', () => {
  assert.deepEqual(sizeFor('16:9', 'image'), [1600, 900]);
  assert.deepEqual(sizeFor('9:16', 'video'), [720, 1280]);
  assert.equal(sizeFor('nope'), null);
});

test('shapeArgs: nothing set, a size that has the ratio, one side given, or the ratio\'s own size', () => {
  const none = shapeArgs();
  assert.equal(none.width, undefined);
  assert.equal(none.height, undefined);
  assert.equal(none.ratio, null);

  // A square size is a square.
  assert.deepEqual(shapeArgs({ width: 800, height: 800 }), { width: 800, height: 800, ratio: '1:1' });

  // Only the ratio: the size it is made at.
  assert.deepEqual(shapeArgs({ ratio: '16:9' }), { width: 1600, height: 900, ratio: '16:9' });

  // One side given: the other follows the ratio, at an even whole number.
  const wide = shapeArgs({ ratio: '16:9', width: 1000 });
  assert.equal(wide.width, 1000);
  assert.equal(wide.height % 2, 0);
  assert.ok(Math.abs(wide.height - 562.5) <= 2, `height ${wide.height} is ~ 1000/16*9`);

  const tall = shapeArgs({ ratio: '9:16', height: 1000 });
  assert.equal(tall.height, 1000);
  assert.equal(tall.width % 2, 0);
  assert.ok(Math.abs(tall.width - 562.5) <= 2, `width ${tall.width} is ~ 1000/16*9`);

  // A size that does not have the ratio is not used: the ratio's default size is.
  assert.deepEqual(shapeArgs({ ratio: '16:9', width: 500, height: 500 }), { width: 1600, height: 900, ratio: '16:9' });
});

test('userSetsShape: the user\'s own words about the frame, not about the subject', () => {
  for (const text of ['make it 1920x1080', 'a 16:9 banner', 'in portrait please', 'portrait format', 'aspect ratio 4:3']) {
    assert.equal(userSetsShape(text), true, `"${text}" sets the shape`);
  }
  for (const text of ['draw a tall tower', 'draw a square', 'a cat']) {
    assert.equal(userSetsShape(text), false, `"${text}" does not set the shape`);
  }
});

test('chatShape: leaves a tool that makes no picture, and a chat with no ratio picked, alone', () => {
  const write = { path: 'a.txt', content: 'hi' };
  assert.deepEqual(chatShape('write_file', write), { args: write });

  const noRatio = { prompt: 'a car' };
  assert.deepEqual(chatShape('create_image', noRatio, { ratio: '' }), { args: noRatio });
});

test('chatShape: the ratio is filled in, and an svg drawn for another shape is an error', () => {
  const ok = chatShape('create_image', { svg: '<svg viewBox="0 0 1600 900"></svg>' }, { ratio: '16:9' });
  assert.equal(ok.args.ratio, '16:9');
  assert.equal(ok.error, undefined);

  const wrong = chatShape('create_image', { svg: '<svg viewBox="0 0 1024 1024"></svg>' }, { ratio: '16:9' });
  assert.equal(typeof wrong.error, 'string');
  assert.match(wrong.error, /16:9/);
  assert.ok(wrong.error.includes('viewBox="0 0 1600 900"'), 'says the viewBox to draw for');

  // The user's own words win over the shape picked for the chat.
  const asked = { svg: '<svg viewBox="0 0 1024 1024"></svg>' };
  assert.deepEqual(chatShape('create_image', asked, { ratio: '16:9', userText: 'make it square 1024x1024' }), { args: asked });
});

test('chatShape: an icon and a 3D model file keep their own shape', () => {
  const icon = { icon: true, svg: '<svg viewBox="0 0 1024 1024"></svg>' };
  const keptIcon = chatShape('create_image', icon, { ratio: '16:9' });
  assert.deepEqual(keptIcon, { args: icon });
  assert.equal(keptIcon.error, undefined);

  const model = { format: 'glb' };
  assert.deepEqual(chatShape('create_3d', model, { ratio: '16:9' }), { args: model });
});

test('chatShape: a video size that has the ratio stays, one that does not is dropped', () => {
  const dropped = chatShape('create_video', { width: 1280, height: 720 }, { ratio: '9:16' });
  assert.equal(dropped.args.ratio, '9:16');
  assert.equal('width' in dropped.args, false);
  assert.equal('height' in dropped.args, false);

  const kept = chatShape('create_video', { width: 720, height: 1280 }, { ratio: '9:16' });
  assert.equal(kept.args.ratio, '9:16');
  assert.equal(kept.args.width, 720);
  assert.equal(kept.args.height, 1280);
});

test('ratioPromptLine: how to pick a shape by default, and the shape picked for the chat', () => {
  const picked = ratioPromptLine('');
  assert.ok(picked.includes('icons'));
  assert.ok(picked.includes('1:1'));
  assert.ok(picked.includes('16:9'));
  assert.ok(picked.includes('9:16'));

  const portrait = ratioPromptLine('9:16');
  assert.ok(portrait.includes('9:16'));
  assert.ok(portrait.includes('900×1600'), 'says the size a picture is made at');
  assert.ok(portrait.includes('top 10%'), 'keeps text out of the phone\'s buttons');

  assert.ok(ratioPromptLine('1:1').includes('centred'));
});
