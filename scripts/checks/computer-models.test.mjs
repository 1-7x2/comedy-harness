// How the computer tool fits the model that uses it (public/pointing.js, lib/computer/lists.js and index.js): numbers in
// pixels or from 0 to 1000, the controls as a list for a model on this PC, the screen as text for one that cannot see,
// and words read from the picture. A pretend helper: no screen, mouse or model is used.
// Run: node --test scripts/checks/computer-models.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pointsOf, sightOf, computerDef, fitTools, POINT_WORDS } from '../../public/pointing.js';
import { compactTools } from '../../public/schema.js';
import { EXTRA_TOOL_DEFS } from '../../public/extra-tools.js';
import { computerPreview } from '../../public/toolwords.js';
import { windowChars, IMAGE_TOKENS, CHARS_PER_TOKEN } from '../../public/context.js';
import { controlLine, listOf, learn, newIn, changedLine, itChanged, matchWords, placeWords, saysWell } from '../../lib/computer/lists.js';
import { createComputer } from '../../lib/computer/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DEF = EXTRA_TOOL_DEFS.find((t) => t.name === 'computer');

test('each model points in the numbers it learned, by its name or by what it was built on', () => {
  const thousand = ['qwen3.5:4b', 'qwen/qwen3.6-plus', 'qwen3-vl:8b', 'qwen/qwen3-vl-235b-a22b-instruct', 'qwen2-vl-7b', 'gemma4:e4b', 'google/gemma-3-27b-it', 'gemini-3-pro-preview', 'z-ai/glm-4.5v', 'glm-4.6v-flash', 'internvl3_5-8b', 'minicpm-v:8b'];
  const pixels = ['claude-opus-5-6', 'gpt-5.5', 'qwen2.5vl:7b', 'qwen/qwen2.5-vl-72b-instruct', 'mistral-small3.2:24b', 'llama4:scout', 'grok-4', 'qwen3:30b', 'qwen3-30b-a3b', 'gemma2:9b', 'glm-4.7', 'deepseek-v4'];
  for (const name of thousand) assert.equal(pointsOf({ name }), '1000', name);
  for (const name of pixels) assert.equal(pointsOf({ name }), 'px', name);
  assert.equal(pointsOf({ name: 'my-helper:4b', family: 'qwen35' }), '1000', 'a model with a name of its own counts like the one it was made from');
  assert.equal(pointsOf(null), 'px');
  assert.deepEqual(sightOf({ name: 'gemma4:e4b' }, true, true), { sees: true, points: '1000', local: true });
});

test('the tool says it in the model\'s own numbers; one that cannot see gets no coordinates at all', () => {
  assert.equal(computerDef(DEF, 'px'), DEF, 'written for pixels');
  assert.ok(DEF.description.includes(POINT_WORDS.px));
  const thousand = computerDef(DEF, '1000'); const list = computerDef(DEF, 'list');
  assert.ok(thousand.description.includes(POINT_WORDS[1000]) && !thousand.description.includes(POINT_WORDS.px));
  assert.match(thousand.parameters.properties.coordinate.description, /^\[x, y\] from 0 to 1000/);
  assert.ok(!thousand.parameters.properties.grid && !thousand.parameters.properties.marks);
  for (const k of ['coordinate', 'region', 'scale', 'grid', 'marks', 'screenshot']) assert.ok(!(k in list.parameters.properties), `${k} says nothing to a model that cannot see`);
  assert.doesNotMatch(list.description, /[Cc]oordinate|pixel/);
  for (const d of [thousand, list]) { assert.deepEqual(d.parameters.properties.action, DEF.parameters.properties.action); assert.deepEqual(d.parameters.required, ['action']); }
  assert.equal(computerDef(DEF, 'list'), list, 'one object for each kind, so its short form is made once');
  // In a request, in both shapes, and nothing else is touched.
  const other = { type: 'function', function: { name: 'read_file', description: 'x', parameters: { type: 'object', properties: {} } } };
  const wire = [other, { type: 'function', function: DEF }];
  assert.equal(fitTools(wire, { name: 'claude-opus-5-6' }, true)[1], wire[1]);
  assert.equal(fitTools(wire, { name: 'gemma4:e4b' }, true)[1].function, thousand); assert.equal(fitTools(wire, { name: 'gemma4:e4b' }, true)[0], other);
  assert.equal(fitTools([DEF], { name: 'comedy:4b' }, false)[0], list);
  // A model on this PC gets the first words of each parameter only: they have to say the main thing.
  const tiny = compactTools(fitTools([DEF], { name: 'gemma4:e4b' }, true), 'tiny')[0].parameters.properties;
  assert.equal(tiny.target.description, 'The words on the control to use, like "Save".');
  assert.equal(tiny.ref.description, 'The number of a control, from a list or find.');
  assert.equal(tiny.coordinate.description, '[x, y] from 0 to 1000, without target or ref.');
  assert.equal(tiny.then.description, 'The next actions, done in the same call.');
  for (const [k, p] of Object.entries(tiny)) if (k !== 'action') assert.ok(p.description?.length > 10, k);
  assert.match(read('public/app.js'), /compactTools\(fitTools\(tools, model, hasCap\(model, 'vision'\)\)/); assert.match(read('cli.js'), /compactTools\(fitTools\(fullDefs, model, supportsVision\(model\)\)/);
});

test('the controls as lines: the name, what tells it apart, its state; and what changed since', () => {
  assert.equal(controlLine({ ref: 12, type: 'Button', name: 'Delete', in: 'Holiday photos', enabled: false }), '[12] Button "Delete", in "Holiday photos", disabled');
  assert.equal(controlLine({ ref: 3, type: 'CheckBox', name: 'Newsletter', toggle: 'off', expanded: false }), '[3] CheckBox "Newsletter", unchecked', 'a closed menu is nothing to say in a short list');
  assert.equal(controlLine({ ref: 4, type: 'Hyperlink', name: 'Docs', value: 'https://example.com/docs' }), '[4] Hyperlink "Docs"', 'nor is a link\'s address');
  assert.equal(controlLine({ ref: 5, type: 'Button', name: '' }, { place: placeWords({ x: 0.95, y: 0.05 }) }), '[5] Button without a name, top right');
  assert.equal(controlLine({ type: 'Text', name: 'Do you want to save?', usable: false }), '"Do you want to save?"');
  const items = [{ ref: 1, type: 'Document', name: 'A page', value: 'https://example.com/', readonly: true }, { type: 'Text', name: 'Email', usable: false }, { ref: 2, type: 'Edit', name: 'Email', value: '' }, { type: 'Text', name: 'We never share it.', usable: false }, { ref: 3, type: 'Button', name: 'Send' }];
  assert.deepEqual(listOf(items).lines, ['[2] Edit "Email"', '"We never share it."', '[3] Button "Send"'], 'without the page itself and the label that says the same');
  assert.deepEqual(listOf(Array.from({ length: 9 }, (_, i) => ({ ref: i + 1, type: 'Button', name: `B${i + 1}` })), { count: 4 }), { lines: ['[1] Button "B1"', '[2] Button "B2"', '[3] Button "B3"', '[4] Button "B4"'], left: 5 });
  const known = learn(items);
  const now = [items[0], items[1], { ...items[2], value: 'ada@example.com', focused: true }, { ...items[4], focused: true }, { type: 'Text', name: 'Sent.', usable: false }, { ref: 7, type: 'Button', name: 'Undo' }];
  const { fresh, changed } = newIn(known, now);
  assert.deepEqual(fresh.map((e) => e.name), ['Sent.', 'Undo']);
  assert.deepEqual(changed.map(changedLine), ['[2] Edit "Email" now says "ada@example.com"'], 'the keyboard moving on is no change of a control');
  assert.equal(itChanged({ ref: 1, type: 'CheckBox', name: 'A', toggle: 'on' }), 'It is now checked.'); assert.equal(itChanged({ ref: 1, type: 'Edit', name: 'A', value: 'b' }), 'It now says "b".');
});

test('words read from the picture: found with a misread letter, split or joined, as whole words first', () => {
  const line = (text, y, words = text.split(' ')) => { let x = 10; return { text, x: 10, y, width: text.length * 8, height: 16, words: words.map((w) => { const r = { text: w, x, y, width: w.length * 8, height: 16 }; x += w.length * 8 + 6; return r; }) }; };
  const lines = [line('Save all files', 100), line('lnstall now', 140), line('Don\' t Save', 180), line('SAVE', 220), line('Autosaved', 260)];
  const save = matchWords(lines, 'save');
  assert.deepEqual(save.map((m) => [m.line, m.text, m.score]), [['SAVE', 'SAVE', 100], ['Save all files', 'Save', 90], ['Don\' t Save', 'Save', 90], ['Autosaved', 'Autosaved', 70]]);
  assert.equal(save[1].x, 10); assert.equal(save[1].width, 32, 'only the words that were meant, not the whole line');
  assert.deepEqual(matchWords(lines, 'Install now').map((m) => [m.text, m.score]), [['lnstall now', 50]]);
  assert.deepEqual(matchWords(lines, "Don't save").map((m) => [m.text, m.score]), [["Don' t Save", 100]]);
  assert.deepEqual(matchWords(lines, 'Cancel'), []); assert.deepEqual(matchWords(lines, ' '), []);
  assert.deepEqual(matchWords([{ text: 'Éléments', x: 1, y: 2, width: 30, height: 9 }], 'elements').map((m) => m.score), [100]);
  assert.deepEqual([saysWell('Save', 'save'), saysWell('Save as…', 'save'), saysWell('Autosave', 'save'), saysWell('Open', 'save')], [100, 80, 70, 0]);
});

// ---- the controller with a pretend helper: a 1920×1080 screen (1280×720 screen units) with one window on it
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
function pretend({ words = [], everyLook = false } = {}) {
  const win = { hwnd: 22, pid: 777, title: 'Mail', process: 'Mail.exe', x: 0, y: 0, width: 1920, height: 1080, visible: true, minimized: false, foreground: true };
  const st = { log: [], controls: [{ ref: 1, type: 'Button', name: 'Send', x: 900, y: 500, width: 120, height: 40 }, { ref: 2, type: 'Edit', name: 'Email', value: '', x: 100, y: 200, width: 400, height: 30 }, { ref: 3, type: 'CheckBox', name: 'Newsletter', toggle: 'off', x: 100, y: 300, width: 20, height: 20 }], texts: [{ type: 'Text', name: 'Write to us.', x: 100, y: 100, width: 300, height: 20, usable: false }], seen: 0 };
  const thumb = (a) => { const g = Buffer.alloc(a.thumb.width * a.thumb.height, 40); g.fill(200, 0, st.seen * 40); return g.toString('base64'); };
  const h = {
    alive: true, on() {}, close() { h.alive = false; },
    async call(cmd, a = {}) {
      st.log.push([cmd, a]);
      switch (cmd) {
        case 'screens': return { screens: [{ x: 0, y: 0, width: 1920, height: 1080 }] };
        case 'windows': return { windows: [win] };
        case 'foreground': return win;
        case 'focused_element': return { element: st.typed ? { type: 'Edit', name: 'Email' } : null };
        case 'type': st.controls[1].value = st.typed; st.seen++; return { typed: a.text.length };
        case 'capture': return { data: PNG, width: 1280, height: 720, cursor: { x: 960, y: 540 }, ...(a.thumb ? { thumb: thumb(a) } : {}) };
        case 'settle': return { thumb: thumb(a), settled: true };
        case 'element_tree': return { window: win, elements: [...(a.texts ? st.texts : []), ...st.controls].map((e) => ({ ...e })), truncated: false };
        case 'text': return { lines: words };
        case 'mouse': if (a.action === 'click' && !st.still) { st.seen++; if (st.controls[2]) st.controls[2].toggle = 'on'; } return {};
        default: return {};
      }
    },
  };
  return { st, c: createComputer({ selfPids: [4242], everyLook, start: async () => h }), of: (cmd) => st.log.filter(([k]) => k === cmd).map(([, a]) => a) };
}
const px = { sees: true, points: 'px', local: false }; const thousand = { sees: true, points: '1000', local: true }; const blind = { sees: false, points: '1000', local: true };
const chat = (sight) => ({ sessionId: 'c', turn: 't', ...(sight ? { sight } : {}) });
const clicks = (p) => p.of('mouse').filter((m) => m.action === 'click').map((m) => [m.x, m.y]);

test('the same click in both ways of counting; a close-up is counted on itself; one that counts the other way is noticed', async () => {
  let p = pretend();
  try {
    for (const sight of [undefined, px]) { p.st.log.length = 0; const r = await p.c.run({ action: 'click', coordinate: [640, 360] }, chat(sight)); assert.deepEqual(clicks(p), [[960, 540]]); assert.match(r.text, /^Clicked at \(640, 360\)\./); }
    await assert.rejects(p.c.run({ action: 'click', coordinate: [1300, 360] }, chat(px)), /outside the screen, which is 1280×720/);
  } finally { await p.c.close(); }
  p = pretend();
  try {
    await p.c.run({ action: 'click', coordinate: [500, 500] }, chat(thousand)); assert.deepEqual(clicks(p), [[960, 540]], 'the middle is 500 of 1000');
    const z = await p.c.run({ action: 'zoom', region: [0, 0, 250, 250] }, chat(thousand)); assert.match(z.text, /Coordinates now go from 0 to 1000 across this picture/); assert.ok(z.meta.image); assert.ok(!p.of('capture').at(-1).ruler, 'no rulers in numbers it does not use');
    await p.c.run({ action: 'click', coordinate: [500, 500] }, chat(thousand)); assert.deepEqual(clicks(p).at(-1), [240, 135], 'the middle of the close-up');
    await p.c.run({ action: 'click', coordinate: [500, 500] }, chat(thousand)); assert.deepEqual(clicks(p).at(-1), [960, 540], 'after a click it has the whole screen again');
    await p.c.run({ action: 'zoom', region: [500, 500, 750, 1000] }, chat(thousand)); const { x, y, width, height } = p.of('capture').at(-1); assert.deepEqual([x, y, width, height], [960, 540, 480, 540], 'a box given as two corners');
    await assert.rejects(p.c.run({ action: 'click', coordinate: [1300, 800] }, chat(thousand)), /coordinates go from 0 to 1000/);
  } finally { await p.c.close(); }
  p = pretend();
  try { // a model that was taken for one that counts pixels points below the picture's 720 rows
    const r = await p.c.run({ action: 'click', coordinate: [500, 900] }, chat(px)); assert.deepEqual(clicks(p), [[960, 972]]); assert.match(r.text, /Your numbers count from 0 to 1000/);
    const again = await p.c.run({ action: 'click', coordinate: [500, 500] }, chat(px)); assert.deepEqual(clicks(p).at(-1), [960, 540], 'and stays that way'); assert.doesNotMatch(again.text, /Your numbers/, 'said once');
    await p.c.run({ action: 'click', coordinate: [0.25, 0.5] }, chat(px)); assert.deepEqual(clicks(p).at(-1), [480, 540], 'a part of the picture, as some models count');
  } finally { await p.c.close(); }
});

test('a model on this PC gets the controls with every look; after a click only what is new or different', async () => {
  const p = pretend();
  try {
    const cloud = await p.c.run({ action: 'screenshot' }, chat(px)); assert.doesNotMatch(cloud.text, /ref in brackets/, 'a cloud model points well without it'); assert.match(cloud.text, /^Screenshot: 1920×1080 physical px, shown at 1280×720\. Coordinates are screen units/);
    const r = await p.c.run({ action: 'screenshot' }, chat(thousand)); assert.ok(r.meta.image);
    assert.match(r.text, /^Screenshot of the whole screen\.\nFront window: "Mail" \(Mail\.exe\)\.\nControls you can use \(ref in brackets\):\n\[1\] Button "Send"\n\[2\] Edit "Email"\n\[3\] CheckBox "Newsletter", unchecked$/);
    const c = await p.c.run({ action: 'click', ref: 3 }, chat(thousand)); assert.equal(c.text, 'Clicked [3] CheckBox "Newsletter". It is now checked.', 'the outcome first, and nothing it knows already');
    assert.equal(c.meta, undefined, 'looking at a picture takes a model on this PC seconds: none where the text tells it');
    // gemma4:e4b clicked the switch again that it had just switched, and so back.
    const n = clicks(p).length; const twice = await p.c.run({ action: 'click', target: 'Newsletter', ref: 3 }, chat(thousand)); assert.match(twice.text, /^Not clicked again: your last click did it already\. \[3\] CheckBox "Newsletter": It is now checked\. Click it once more only to switch it back\.$/); assert.equal(clicks(p).length, n);
    await p.c.run({ action: 'click', ref: 3 }, chat(thousand)); assert.equal(clicks(p).length, n + 1, 'asked for once more, it is clicked');
    assert.ok((await p.c.run({ action: 'move', ref: 2, screenshot: 'full' }, chat(thousand))).meta === undefined, 'nothing changed: nothing to see'); await p.c.run({ action: 'click', ref: 3 }, chat(thousand)); assert.equal(clicks(p).length, n + 2, 'after something else in between it is no slip');
    p.st.typed = 'ada@example.com'; assert.equal((await p.c.run({ action: 'type', text: 'ada@example.com' }, chat(thousand))).text, 'Typed 15 characters into Edit "Email". It now says "ada@example.com".', 'a box whose number the system does not tell is known by its name'); p.st.typed = null;
    const t = await p.c.run({ action: 'click', ref: 1 }, chat(thousand)); assert.match(t.text, /^Clicked \[1\] Button "Send"\.\nThe screen changed\.$/); assert.ok(t.meta.image, 'here it does not');
    assert.equal(p.of('element_tree')[0].fresh, true, 'numbers start at 1'); assert.equal(p.of('element_tree')[1].fresh, undefined, 'and stay for the session');
  } finally { await p.c.close(); }
});

test('a small model that gets nowhere is shown what there is', async () => {
  const p = pretend();
  try {
    p.st.still = true; const say = async (a) => (await p.c.run(a, chat(thousand))).text;
    assert.match(await say({ action: 'focus_window', window: 'Mail' }), /^Brought "Mail" to the front\.\nNothing on the screen changed\.\n[\s\S]*Controls you can use \(ref in brackets\):\n\[1\] Button "Send"/, 'it has not seen the list yet');
    assert.match(await say({ action: 'key', text: 'alt' }), /^Pressed alt\.\nNothing on the screen changed\.\n[\s\S]*\[1\] Button "Send"/, 'the second time in a row'); assert.equal(await say({ action: 'key', text: 'f' }), 'Pressed f.\nNothing on the screen changed.', 'not every time');
    assert.match(await say({ action: 'find', window: 'Mail' }), /\[2\] Edit "Email"/, 'find without words lists them'); assert.match((await p.c.run({ action: 'find' }, chat(px))).text, /^Controls in "Mail" \(3\)/);
  } finally { await p.c.close(); }
});

test('a model that cannot see gets the screen as text and no picture; an app without controls gives its words', async () => {
  let p = pretend();
  try {
    const r = await p.c.run({ action: 'screenshot' }, chat(blind));
    assert.match(r.text, /What is on it, from top to bottom[^\n]*:\n"Write to us\."\n\[1\] Button "Send"/); assert.ok(r.meta.image, 'the picture is for the user: the server takes it out for the model');
    const c = await p.c.run({ action: 'click', ref: 3 }, chat(blind)); assert.equal(c.meta, undefined); assert.equal(c.text, 'Clicked [3] CheckBox "Newsletter". It is now checked.');
    p.st.texts.push({ type: 'Text', name: 'Your mail was sent.', x: 100, y: 700, width: 300, height: 20, usable: false }); assert.match((await p.c.run({ action: 'click', ref: 1 }, chat(blind))).text, /^Clicked \[1\] Button "Send"\.\nNew on the screen:\n"Your mail was sent\."$/);
    await assert.rejects(p.c.run({ action: 'click' }, chat(blind)), /needs target \(the words on the control\), or ref/);
  } finally { await p.c.close(); }
  p = pretend({ words: [{ text: 'New Game', x: 800, y: 400, width: 200, height: 40, words: [{ text: 'New', x: 800, y: 400, width: 80, height: 40 }, { text: 'Game', x: 900, y: 400, width: 100, height: 40 }] }, { text: 'Options', x: 800, y: 500, width: 160, height: 40 }, { text: 'Quit', x: 800, y: 600, width: 90, height: 40 }] }); p.st.controls = []; p.st.texts = [];
  try {
    const r = await p.c.run({ action: 'screenshot' }, chat(thousand)); assert.match(r.text, /Words on the screen \(ref in brackets\):\n\[9001\] words "New Game"\n\[9002\] words "Options"\n\[9003\] words "Quit"/);
    await p.c.run({ action: 'click', ref: '[9002]' }, chat(thousand)); assert.deepEqual(clicks(p).at(-1), [880, 520]);
    const g = await p.c.run({ action: 'click', target: 'Game' }, chat(thousand)); assert.deepEqual(clicks(p).at(-1), [950, 420], 'the word itself, not the middle of its line'); assert.match(g.text, /the words "Game"/);
    assert.match((await p.c.run({ action: 'click', target: 'Options' }, chat(blind))).text, /^Clicked \[9002\] the words "Options"\.\nWords on the screen/, 'one that cannot see is told what is there now');
  } finally { await p.c.close(); }
});

test('a check mark is said once: macOS gives it as a value too', () => {
  assert.equal(controlLine({ ref: 3, type: 'CheckBox', name: 'Newsletter', toggle: 'on', value: '1' }), '[3] CheckBox "Newsletter", checked'); assert.equal(itChanged({ ref: 3, type: 'CheckBox', name: 'Newsletter', toggle: 'off', value: '0' }), 'It is now unchecked.');
  assert.equal(controlLine({ ref: 4, type: 'ComboBox', name: 'Country', expanded: false, value: 'France' }), '[4] ComboBox "Country", value "France"', 'other values stay');
});

test('the card of a step says what was done to what', () => {
  const cases = [[{ action: 'click', target: 'Save', ref: 7 }, 'click Save'], [{ action: 'click', ref: 7 }, 'click [7]'], [{ action: 'double_click', coordinate: [10, 20] }, 'double_click 10, 20'], [{ action: 'click', text: 'Save as…' }, 'click Save as…'], [{ action: 'screenshot' }, 'screenshot'],
    [{ action: 'type', target: 'First name', text: 'Ada', then: [{ action: 'key' }, { action: 'click' }] }, 'type Ada → First name + 2'], [{ action: 'key', text: 'ctrl+s' }, 'key ctrl+s'], [{ action: 'open_app', text: 'Discord' }, 'open_app Discord'], [{ action: 'window', op: 'maximize', window: 'Mail' }, 'window maximize Mail'], [{ action: 'focus_window', window: 'Mail' }, 'focus_window Mail'], [{}, '']];
  for (const [a, want] of cases) assert.equal(computerPreview(a), want);
  assert.equal(computerPreview({ action: 'type', text: 'x'.repeat(200) }).length, 65); assert.match(read('public/app.js'), /if \(tc\.name === 'computer'\) return computerPreview\(a\);/);
});

test('the app, the server and the terminal: what the model can do goes along, and no second look at the picture', () => {
  const app = read('public/app.js'); const cli = read('cli.js'); const server = read('server.js');
  assert.match(app, /sight: sightOf\(physicalModelFor\(s\), hasCap\(physicalModelFor\(s\), 'vision'\), isLocalModel\(physicalModelFor\(s\)\)\)/); assert.match(cli, /sight: sightOf\(model, supportsVision\(model\),/);
  assert.match(server, /sight: sight && typeof sight === 'object' \? sight : null/);
  // The built-in vision took 4 to 11 seconds after every click, and its positions on a close-up were wrong.
  assert.match(app, /if \(res\.shot && tc\.name !== 'computer'\)/); assert.match(cli, /if \(tc\.name !== 'computer' && typeof srv\.seeImages === 'function'\)/);
  assert.match(server, /if \(ctx\.sight\?\.sees === false && r\?\.meta\) delete r\.meta\.image;/);
  assert.match(server, /if \(ctx\.mode === 'plan' && !m\.onlyLooks\(args\)\)/);
});

test('a screenshot does not make Ollama load the model again: it counts as its tokens, not as the length of its data', () => {
  const data = Buffer.alloc(400_000, 7).toString('base64'); const text = [{ role: 'user', content: 'x'.repeat(3000) }];
  const more = windowChars([...text, { role: 'user', content: 'look', images: [data] }]) - windowChars(text);
  assert.ok(more >= IMAGE_TOKENS * CHARS_PER_TOKEN && more < IMAGE_TOKENS * CHARS_PER_TOKEN + 200, `${more} characters for one picture of 533,000`);
  assert.equal(windowChars(text, []), windowChars(text), 'no tools: nothing more'); assert.ok(windowChars(text, [{ name: 'a' }]) > windowChars(text)); assert.equal(windowChars([]), 0);
  assert.match(read('public/app.js'), /const chars = windowChars\(messages, tools\);/); assert.match(read('cli.js'), /const need = estimateTokens\(messages\) \+ estimateTokens\(toolDefs \|\| \[\]\) \+ 4096;/);
});

// ---------------------------------------------------------------- a picture after every action (2026-12-25)
test('in the app every action comes with the whole screen as it is then, and the first picture is the user’s too', async () => {
  const p = pretend({ everyLook: true });
  try {
    // a model on this PC: the text tells it, and the picture comes too, also when nothing changed
    // (focus_window and not open_app, which looks for a real app on the PC the check runs on)
    const o = await p.c.run({ action: 'focus_window', window: 'Mail' }, chat(thousand)); assert.ok(o.meta.image); assert.equal(o.meta.first, true, 'whichever step it came with');
    const c = await p.c.run({ action: 'click', ref: 3 }, chat(thousand)); assert.equal(c.text, 'Clicked [3] CheckBox "Newsletter". It is now checked.'); assert.ok(c.meta.image); assert.equal(c.meta.first, undefined, 'one card, not one for each click');
    for (const a of [{ action: 'scroll', direction: 'down' }, { action: 'key', text: 'f' }, { action: 'move', ref: 2 }, { action: 'click', ref: 1, screenshot: 'none' }]) assert.ok((await p.c.run(a, chat(thousand))).meta?.image, JSON.stringify(a));
    p.st.still = true; const n = await p.c.run({ action: 'key', text: 'f' }, chat(thousand)); assert.match(n.text, /Nothing on the screen changed/); assert.ok(n.meta.image);
    p.st.still = false; const before = p.of('capture').length; const s = await p.c.run({ action: 'key', text: 'a', then: [{ action: 'key', text: 'b' }, { action: 'key', text: 'c' }] }, chat(thousand)); assert.ok(s.meta.image); assert.equal(p.of('capture').length, before + 1, 'steps in one call: the screen after the last one');
    // one that counts pixels gets the whole screen as well, not a cut-out
    const q = await p.c.run({ action: 'click', coordinate: [100, 100] }, chat(px)); assert.match(q.text, /The picture is the whole screen \(1280×720 screen units\)/); assert.doesNotMatch(q.text, /close-up/); assert.ok(q.meta.image);
    assert.equal((await p.c.run({ action: 'elements' }, chat(px))).meta, undefined, 'reading a list is no action');
  } finally { await p.c.close(); }
  // a model that cannot see: the user still gets the first one, and only that
  const b = pretend({ everyLook: true });
  try {
    assert.equal((await b.c.run({ action: 'elements' }, chat(blind))).meta, undefined); const one = await b.c.run({ action: 'click', ref: 3 }, chat(blind)); assert.ok(one.meta.image); assert.equal(one.meta.first, true); assert.equal((await b.c.run({ action: 'click', ref: 3 }, chat(blind))).meta, undefined);
  } finally { await b.c.close(); }
  const server = read('server.js'); assert.match(server, /everyLook: true/); assert.match(server, /act === 'zoom' \|\| r\?\.meta\?\.first\) && r\?\.meta\?\.image/);
  // the tool says so, and one that cannot see hears nothing of pictures
  assert.match(DEF.description, /comes with a new picture of the whole screen/); assert.match(computerDef(DEF, '1000').description, /comes with a new picture/); assert.doesNotMatch(computerDef(DEF, 'list').description, /new picture/); assert.ok(!DEF.parameters.properties.screenshot, 'nothing to turn it off with');
});
