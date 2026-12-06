// Checks for Step 30.2: the CLI's direct studio slash commands (lib/clistudio.js) — /roll /flip /calc /palette
// /ocr answered instantly by the harness (real dice/coin/math from lib/studio.js and public/calc.js), /ppt /doc
// /sheet with one model pass writing the content JSON, and the ask-back pending flow. No server, no real model,
// no network. Run: node --test scripts/checks/cli-studio.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { studioSlashParse, runStudioSlash, studioPendingAnswer, OFFICE_KINDS } from '../../lib/clistudio.js';
import { rollDice, flipCoin, diceText } from '../../lib/studio.js';
import { calculate, formatCalc } from '../../public/calc.js';
import { OFFICE_ASK } from '../../public/studio.js';

function ctx(overrides = {}) {
  const calls = []; const modelCalls = [];
  const callTool = async (name, args) => {
    calls.push({ name, args });
    if (name === 'roll_dice') { const r = rollDice(args.dice); return { text: diceText(r), meta: { studio: r } }; }
    if (name === 'flip_coin') { const r = flipCoin(args.count); return { text: diceText(r), meta: { studio: r } }; }
    if (name === 'calculate') { const r = calculate(args.expression); if (!r.ok) throw new Error(r.error); return { text: formatCalc(r), meta: { studio: { kind: 'calc', input: r.input, result: r.result, steps: r.steps || [], type: r.kind } } }; }
    if (name === 'detect_palette') return { text: 'palette text', meta: { studio: { kind: 'palette', colors: [{ hex: '#112233', name: 'Dark', share: 0.6 }, { hex: '#ffffff', name: 'White', share: 0.4 }], tags: ['Calm'] } } };
    if (name === 'read_image_text') return { text: 'ocr text', meta: { studio: { kind: 'ocr', images: [{ name: 'shot.png', ok: true, text: 'Hello' }] } } };
    if (name.startsWith('create_')) return { text: 'saved', meta: { studio: { kind: 'file', type: name === 'create_presentation' ? 'pptx' : name === 'create_document' ? 'docx' : 'xlsx', title: 'T', name: 'T.pptx', path: 'C:\\Docs\\T.pptx', detail: '10 slides · Harvest' } } };
    throw new Error(`unexpected tool ${name}`);
  };
  const callModel = async (msgs) => { modelCalls.push(msgs); return JSON.stringify({ title: 'Cats', slides: [{ layout: 'title', title: 'Cats' }], content: '# Cats', sheets: [] }); };
  return { calls, modelCalls, workspace: 'C:\\proj', model: { provider: 'ollama', name: 'test' }, lang: 'en', callTool, callModel, ...overrides };
}

test('studioSlashParse: the studio commands and their aliases, nothing else', () => {
  assert.deepEqual(studioSlashParse('/roll 2d6+3'), { kind: 'dice', arg: '2d6+3', cmd: 'roll' });
  assert.deepEqual(studioSlashParse('/calc'), { kind: 'calc', arg: '', cmd: 'calc' });
  assert.equal(studioSlashParse('/pptx cats').kind, 'pptx');
  assert.equal(studioSlashParse('/word letter').kind, 'docx');
  assert.equal(studioSlashParse('/excel budget').kind, 'xlsx');
  assert.equal(studioSlashParse('/help'), null);
  assert.equal(studioSlashParse('roll 2d6'), null);
  assert.deepEqual(OFFICE_KINDS, ['pptx', 'docx', 'xlsx']);
});

test('/roll runs the real dice tool with no model pass; a bare number becomes a die', async () => {
  const c = ctx();
  const r = await runStudioSlash(studioSlashParse('/roll 2d6+3'), c);
  assert.deepEqual(c.calls, [{ name: 'roll_dice', args: { dice: '2d6+3' } }]);
  assert.equal(c.modelCalls.length, 0);
  assert.match(r.reply, /You rolled \*\*\d+\*\* on 2d6\+3/);
  assert.equal(r.pending, null);
  const one = await runStudioSlash(studioSlashParse('/roll 20'), c);
  assert.equal(c.calls.at(-1).args.dice, 'd20');
  assert.match(one.reply, /on 1d20/);
});

test('/roll with no die asks which one; the next plain line answers it; cancel works', async () => {
  const c = ctx();
  const ask = await runStudioSlash(studioSlashParse('/roll'), c);
  assert.deepEqual(ask.pending, { kind: 'dice', count: 1 });
  assert.match(ask.reply, /Which die/);
  assert.equal(c.calls.length, 0);
  const ans = await studioPendingAnswer('a d20', ask.pending, c);
  assert.match(ans.reply, /on 1d20/);
  assert.equal(ans.pending, null);
  assert.deepEqual(await studioPendingAnswer('never mind', ask.pending, c), { reply: 'Okay.', pending: null });
  assert.equal(await studioPendingAnswer('what is the weather today', ask.pending, c), null, 'not an answer: goes to the model');
});

test('/flip and /calc are instant and exact', async () => {
  const c = ctx();
  const flip = await runStudioSlash(studioSlashParse('/flip 5'), c);
  assert.deepEqual(c.calls.at(-1), { name: 'flip_coin', args: { count: 5 } });
  assert.match(flip.reply, /from 5 flips/);
  const calc = await runStudioSlash(studioSlashParse('/calc 15% of 240'), c);
  assert.match(calc.reply, /= \*\*36\*\*/);
  assert.equal(c.modelCalls.length, 0);
  const noArg = await runStudioSlash(studioSlashParse('/calc'), c);
  assert.match(noArg.reply, /Add what to calculate/);
});

test('/palette and /ocr take an image path; without one they say so', async () => {
  const c = ctx();
  const pal = await runStudioSlash(studioSlashParse('/palette shot.png'), c);
  assert.deepEqual(c.calls.at(-1), { name: 'detect_palette', args: { image: 'shot.png' } });
  assert.match(pal.reply, /#112233/);
  assert.doesNotMatch(pal.reply, /Click a color above/, 'no app-card text in the terminal');
  const ocr = await runStudioSlash(studioSlashParse('/ocr shot.png'), c);
  assert.deepEqual(c.calls.at(-1), { name: 'read_image_text', args: { image: 'shot.png' } });
  assert.match(ocr.reply, /Hello/);
  const noArg = await runStudioSlash(studioSlashParse('/ocr'), c);
  assert.match(noArg.reply, /image file path/);
});

test('/ppt writes the content with one model pass, then the harness builds the file', async () => {
  const c = ctx();
  const r = await runStudioSlash(studioSlashParse('/ppt cats'), c);
  assert.equal(c.modelCalls.length, 1);
  assert.match(c.modelCalls[0][0].content, /You design presentations/);
  assert.equal(c.calls.at(-1).name, 'create_presentation');
  assert.equal(c.calls.at(-1).args.deck.language, 'en');
  assert.match(r.reply, /Your presentation \*\*T\*\* is ready/);
  assert.doesNotMatch(r.reply, /Open\*\* above/, 'no app-card text in the terminal');
  assert.equal(r.pending, null);
});

test('/ppt with no topic asks (OFFICE_ASK); the answer builds the file; a vague answer asks again', async () => {
  const c = ctx();
  const ask = await runStudioSlash(studioSlashParse('/ppt'), c);
  assert.equal(ask.reply, OFFICE_ASK.pptx);
  assert.deepEqual(ask.pending, { kind: 'pptx', request: '' });
  assert.equal(c.calls.length, 0);
  const vague = await studioPendingAnswer('make', ask.pending, c);
  assert.equal(vague.reply, OFFICE_ASK.pptx);
  const built = await studioPendingAnswer('cats', ask.pending, c);
  assert.equal(c.calls.at(-1).name, 'create_presentation');
  assert.match(built.reply, /is ready/);
});

test('/doc and /sheet route to their own tools; unusable model JSON fails plainly after one retry', async () => {
  const c = ctx();
  await runStudioSlash(studioSlashParse('/doc cats'), c);
  assert.equal(c.calls.at(-1).name, 'create_document');
  await runStudioSlash(studioSlashParse('/sheet budget'), c);
  assert.equal(c.calls.at(-1).name, 'create_spreadsheet');
  const bad = ctx({ callModel: async () => 'not json at all' });
  await assert.rejects(() => runStudioSlash(studioSlashParse('/ppt cats'), bad), /did not return usable content/);
});
