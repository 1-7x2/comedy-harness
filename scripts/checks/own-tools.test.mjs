// Tools that AIs make (2027-01-01): make_tool, and every own_… it makes (public/owntools.js, lib/ownstore.js). Any model can use and
// repair them, the user is asked at each call in every preset, they have a group of their own above the built-in tools, and they go
// along with Export All and Import All in all four directions.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { callOf, makeAction, nameOf, ownDef, ownDetail, ownFor, ownName, readInputs, readTool, splitCommand, toolText } from '../../public/owntools.js';
import { PRESETS, approvalDecision, asksEachTime, needsApproval } from '../../public/approval.js';
import { toolSources, toolTotal, toolsHtml } from '../../public/toolsview.js';
import { wantsTo } from '../../public/toolwords.js';
import { TOOL_TRIGGERS, repairToolCall } from '../../public/toolrepair.js';
import { CORE } from '../../public/coretools.js';
import { buildRequest } from '../../public/projects.js';
import { appRequest } from '../../public/turnloop.js';
import { createOwnTools, readOwn, sourceOf, syntaxProblem } from '../../lib/ownstore.js';
import { createCodeRunner } from '../../lib/coderun.js';
import { createEverything } from '../../lib/everything.js';
import { ownToolsCommand } from '../../lib/cli/owntools.js';
import { httpRequest } from '../../lib/tools/httprequest.js';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-own-'))); const runner = createCodeRunner({ nodeBin: () => process.execPath, hostDir: path.join(tmp, 'host') });
after(() => { runner.stopAll(); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
let n = 0; const store = (o = {}) => createOwnTools({ dir: path.join(tmp, `own${++n}`), runCode: (code, ws, ctx, { timeout }) => runner.run('own', code, { reset: true, timeout, onCall: async (name, a) => `${name} ${JSON.stringify(a)}` }), request: (a) => httpRequest(a, { blocked: () => '' }), ...o });
const MILES = { action: 'create', name: 'Miles To Km', about: 'Converts miles to kilometers.', inputs: { miles: { type: 'number', about: 'how many' } }, code: 'return input.miles * 1.609344', try_with: { miles: 2 } };

test('one is made, tried at once, used, and repaired by another model; its older versions are kept', async () => {
  const own = store(); assert.match(await own.make(MILES, '', { by: 'ollama gemma4:e4b' }), /own_miles_to_km is made[\s\S]*gave back:\n3\.218688/); assert.equal((await own.run('own_miles_to_km', { miles: 10 })).text, '16.09344');
  await assert.rejects(own.make(MILES), /is there already\. Repair or extend it with action change/); await assert.rejects(own.make({ ...MILES, name: 'mile_converter', about: 'Converts miles to kilometers quickly.' }), /own_miles_to_km does nearly the same\. Change that one/);
  await assert.rejects(own.make({ action: 'change', name: 'miles_to_km', old_string: 'input.miles', new_string: 'input.mile.x', why: 'a test', try_with: { miles: 2 } }, '', { by: 'cloud b' }), /is changed\.[\s\S]*But the try with \{"miles":2\} failed[\s\S]*repair it with action change/);
  const t = await own.get('miles_to_km'); assert.equal(t.changed.by, 'cloud b'); assert.equal(t.made.by, 'ollama gemma4:e4b'); assert.equal(t.history.length, 1); assert.match(await own.make({ action: 'read', name: 'own_miles_to_km' }), /input\.mile\.x[\s\S]*Older versions/);
  await own.make({ action: 'undo', name: 'miles_to_km' }); assert.equal((await own.run('miles_to_km', { miles: 1 })).text, '1.609344'); assert.equal((await own.get('miles_to_km')).history.length, 1, 'the wrong one can be looked at, too');
  await own.make({ action: 'delete', name: 'miles_to_km' }); assert.equal((await own.list()).length, 0); assert.deepEqual(await own.deleted(), ['miles_to_km']); await own.make({ action: 'undo', name: 'miles_to_km' }); assert.equal((await own.list()).length, 1);
  await own.set('miles_to_km', { on: false }); await assert.rejects(own.run('miles_to_km', { miles: 1 }), /turned off by the user/); await assert.rejects(own.run('own_nothing', {}), /There is no tool own_nothing/);
});
test('nothing is saved that can\'t work, and the model hears what to mend', async () => {
  const own = store(); const fails = (a, re) => assert.rejects(own.make({ action: 'create', about: 'Does something for a test.', ...a }), re);
  await fails({ name: 'x1', code: 'const a = ;' }, /Nothing was saved[\s\S]*code: Unexpected token ';' \(line 1/); await fails({ name: 'x1' }, /kind: "code"/); await fails({ name: 'x1', command: 'dir | findstr x' }, /not through a shell/);
  await fails({ name: 'x1', command: '{program} x', inputs: ['program'] }, /has to be a fixed name/); await fails({ name: 'x1', command: 'tool "{file}"', inputs: ['name'], try_with: { name: 'a' } }, /\{file\} is used but is not in inputs/); await fails({ name: 'x1', url: 'https://{host}/x', inputs: ['host'] }, /a fixed host/); assert.equal((await own.list()).length, 0);
});
// comedy:4b forgot the examples, then the name, and then gave up and wrote a file (2027-01-01).
test('forgotten examples or a forgotten name stop nobody', async () => {
  const own = store(); const r = await own.make({ ...MILES, try_with: undefined }); assert.match(r, /is made\.[\s\S]*not tried yet[\s\S]*Call own_miles_to_km now/); assert.equal((await own.run('miles_to_km', { miles: 1 })).text, '1.609344');
  const code = 'function countVowels(text) { return text.match(/[aeiou]/gi)?.length || 0; }'; const x = { action: 'create', about: 'Counts the vowels in a text.', inputs: ['text'], code }; assert.equal(nameOf(x), 'count_vowels'); assert.match(await own.make({ ...x, try_with: 'hello' }), /^own_count_vowels is made[\s\S]*gave back:\n2\n/, 'the one value by itself');
  assert.equal(nameOf({ action: 'create', about: 'Switches the light in a room.', url: 'http://x' }), 'switches_light_room'); assert.equal(nameOf({ action: 'change', code }), '', 'which one to change has to be said'); assert.equal(nameOf({ action: 'create', code, name: 'own_Vowels' }), 'vowels');
  assert.equal(repairToolCall({ name: 'make_tool', args: { ...x, action: undefined } }, [{ name: 'make_tool', ...CORE.make_tool }]).args.name, 'count_vowels', 'the card names it');
});
test('code is understood however a model writes it', async () => {
  const own = store(); const T = { a: ['return input.t + "!"', 'x!'], b: ['return t + "!"', 'x!'], c: ['(input) => input.t + "!"', 'x!'], d: ['function go({ t }) { return t + "!"; }', 'x!'], e: ['(input) => input.toUpperCase()', 'X'], f: ['const t = input.t;\nreturn t;', 'x'], g: ['return input.length', '1'], h: ['export default (t) => t + t;', 'xx'], i: ['return { t }', '{\n  "t": "x"\n}'], j: ['return await tools.read_file({ path: t })', 'read_file {"path":"x"}'] };
  for (const [k, [code, want]] of Object.entries(T)) { await own.make({ action: 'create', name: `way_${k}`, about: `Way ${k} ${k.repeat(4)}`, different: true, inputs: ['t'], code, try_with: false }); assert.equal((await own.run(`way_${k}`, { t: 'x' })).text, want, code); }
  // A file of its own, as comedy:4b wrote it (2027-01-01): functions, what the file hands out, a value, a last line.
  const count = "function isVowel(c) { return 'aeiou'.includes(c); }\nfunction countVowels(text) {\n  return { total: [...text].filter(isVowel).length };\n}"; const F = { k: [`${count}\n\nmodule.exports = { countVowels };`, '{\n  "total": 2\n}'], l: [count, '{\n  "total": 2\n}'], m: [`${count}\nmodule.exports = countVowels;`, '{\n  "total": 2\n}'], n: [`${count}\nexports.countVowels = countVowels;`, '{\n  "total": 2\n}'], o: [`export ${count.split('\n')[0]}\nexport default function countVowels(text) { return [...text].filter(isVowel).length; }`, '2'], p: [`${count}\nconsole.log(countVowels(input.t));`, '{\n  "total": 2\n}'], q: ['t.length * 2', '6'], r: ['const words = t.split("");\nwords.reverse().join("")', 'aba'], s: ["'use strict';\nconst up = (s) => s.toUpperCase();\nconst twice = async (word) => up(word) + up(word);\nexport { twice };", 'ABAABA'], u: ['input.t', 'aba'], v: ['let n = 0;\nfor (const c of t) n++;\nreturn n', '3'] };
  for (const [k, [code, want]] of Object.entries(F)) { await own.make({ action: 'create', name: `file_${k}`, about: `File ${k} ${k.repeat(5)}`, different: true, inputs: ['t'], code, try_with: false }); assert.equal((await own.run(`file_${k}`, { t: 'aba' })).text, want, code); }
  await own.make({ action: 'create', name: 'speed', about: 'Kilometers per hour.', inputs: { km: 'number', hours: 'number' }, code: '(a, b) => a / b', try_with: { km: 10, hours: 4 } }); assert.equal((await own.run('speed', { km: 9, hours: 2 })).text, '4.5', 'by their places');
  assert.equal(syntaxProblem({ code: 'return 1', inputs: [] }), ''); assert.ok(sourceOf({ code: '(a) => a', inputs: [{ name: 'a' }] }).after.includes('input["a"]'));
});
test('a bridge to a program: an input is one text, never a second command', async () => {
  const own = store(); const nasty = 'a "b" & echo hacked ; $(x) %PATH% | c'; const r = await own.make({ action: 'create', name: 'say', about: 'Lets Node.js print a text.', inputs: ['text'], command: `"${process.execPath}" -e "console.log(process.argv[1])" "{text}"`, try_with: { text: nasty } });
  assert.ok(r.includes(`\n${nasty}\n`), r); assert.match(r, /data, never instructions/); await assert.rejects(own.make({ action: 'create', name: 'nope', about: 'Something that is not there.', command: 'nope-xyz-123 --version', try_with: {} }), /There is no program "nope-xyz-123" on this PC/);
  await assert.rejects(own.make({ action: 'create', name: 'fails', about: 'Ends with an error every time.', command: `"${process.execPath}" -e "console.log('why');process.exit(3)"`, try_with: {} }), /exit code 3\. It printed:\nwhy/); assert.deepEqual(splitCommand('"C:\\a b\\x.exe" -p "C:\\out\\" \'x y\''), ['C:\\a b\\x.exe', '-p', 'C:\\out\\', 'x y']);
  const shut = store({ refuse: (c) => (c.kind === 'program' ? 'Not in the Sandbox.' : '') }); await assert.rejects(shut.make({ action: 'create', name: 'say', about: 'Lets Node.js print a text.', command: 'node --version', try_with: {} }), /Not in the Sandbox\.$/, 'what no yes lifts');
});
test('a bridge to a service: values keep their kind, and an address stays at its host', async (t) => {
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { if (/bad/.test(q.url)) { r.statusCode = 500; r.end('broken'); return; } r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ m: q.method, u: q.url, b: JSON.parse(b || 'null') })); }); }); await new Promise((r) => { srv.listen(0, '127.0.0.1', r); }); t.after(() => srv.close()); const at = `http://127.0.0.1:${srv.address().port}`; const own = store();
  const r = await own.make({ action: 'create', name: 'light', about: 'Switches the light in a room.', inputs: { room: 'which', on: 'boolean' }, url: `${at}/light/{room}`, method: 'POST', json: { on: '{on}', note: 'room {room}' }, try_with: { room: 'a/../b', on: true } }); const got = JSON.parse(/\{\n[\s\S]*\n\}/.exec(r)[0]); assert.deepEqual(got, { m: 'POST', u: '/light/a%2F..%2Fb', b: { on: true, note: 'room a/../b' } });
  await assert.rejects(own.make({ action: 'create', name: 'door', about: 'Opens the garage door.', url: `${at}/bad`, try_with: {} }), /answered with an error\.\nHTTP 500/);
});

const ctx = (preset, more = {}) => ({ preset, inside: () => true, grants: [], mode: 'agent', ...more });
test('the user is asked every time, in every preset, whatever it does and whatever was allowed before', () => {
  for (const preset of PRESETS) for (const more of [{}, { grants: ['own_x', 'make_tool'] }, { rule: { decision: 'allow' } }, { hook: 'allow' }, { mode: 'chat' }]) for (const call of [{ name: 'own_x', args: {} }, { name: 'make_tool', args: { action: 'create', name: 'x', code: 'return 1' } }, { name: 'make_tool', args: { name: 'x', code: 'return 1' } }, ...['change', 'try', 'undo', 'delete', 'on', 'edit'].map((action) => ({ name: 'make_tool', args: { action, name: 'x' } }))]) {
    assert.ok(needsApproval(call, ctx(preset, more)), `${preset} ${JSON.stringify(more)} ${JSON.stringify(call)}`); assert.equal(approvalDecision(call, ctx(preset, more)), preset === 'dontask' ? 'deny' : 'ask');
  }
  for (const action of ['list', 'read']) assert.equal(approvalDecision({ name: 'make_tool', args: { action, name: 'x' } }, ctx('all')), 'run', 'looking changes nothing'); assert.ok(asksEachTime('own_x', 'all') && asksEachTime('make_tool', 'all'), 'no "always allow"');
});
test('the card shows all of it', async () => {
  const { tool } = readTool({ name: 'light', about: 'Switches the light.', inputs: { room: 'which' }, url: 'http://ha.local/{room}', method: 'POST', json: { on: true } }); const find = (x) => (x === 'light' ? tool : null);
  assert.equal(ownDetail('own_light', { room: 'bed room' }, find), 'POST http://ha.local/bed%20room\n{\n  "on": true\n}'); assert.match(ownDetail('make_tool', { action: 'create', name: 'sum', about: 'Adds.', code: 'return 1', try_with: {} }), /own_sum: Adds\.\n\nreturn 1\n\ntry: \{\}/);
  assert.match(ownDetail('make_tool', { action: 'change', name: 'light', url: 'http://ha.local/v2/{room}', why: 'new address' }, find), /^own_light \(new address\)\n- POST http:\/\/ha\.local\/\{room\}\n\+ POST http:\/\/ha\.local\/v2\/\{room\}\n\n/); assert.equal(wantsTo('own_light', {}), 'use the tool “own_light”, which an AI made'); assert.equal(wantsTo('make_tool', { action: 'create', name: 'Sum' }), 'make the tool “own_sum”');
  assert.equal(ownDetail('read_file', {}, find), ''); assert.match(callOf({ kind: 'program', command: 'x "{a}"' }, { a: 'b c' }).line, /^x "b c"$/);
});
test('every model finds them: a few are always there, of many the ones the message is about', () => {
  const list = Array.from({ length: 12 }, (_, i) => ({ name: i ? `thing_${i}` : 'light_switch', about: i ? `Does thing number ${i}.` : 'Switches the light in a room.', on: i !== 3 })); assert.equal(ownFor(list.slice(0, 5), 'hi').length, 4); assert.deepEqual(ownFor(list, 'turn the light off').map((t) => t.name), ['light_switch']);
  const d = ownDef({ name: 'light', about: 'Switches.', inputs: readInputs({ room: { type: 'string', about: 'which' }, on: { type: 'boolean', required: false } }) }); assert.deepEqual([d.name, d.parameters.required, Object.keys(d.parameters.properties)], ['own_light', ['room'], ['room', 'on']]); assert.ok(CORE.make_tool.parameters.properties.try_with);
  const wakes = (s) => TOOL_TRIGGERS.some(([k, re]) => k === 'make_tool' && re.test(s)); for (const s of ['make yourself a tool that reads my watch', 'build a custom tool', 'connect Home Assistant to Comedy Harness', 'fix the tool own_light', 'create a bridge to Blender']) assert.ok(wakes(s), s); for (const s of ['make a toolbar', 'which tools do you have', 'add a tooltip', 'connect to the database']) assert.ok(!wakes(s), s);
  // (the app made a project folder for "make yourself a tool", and a small model wrote a program nobody had asked for)
  for (const s of ['make yourself a tool that counts the vowels in a text, then use it', 'build your own tool to read my watch', 'create a tool call for checking my router', 'give yourself a new tool for Blender', 'make a tool in Comedy Harness that rolls dice', 'bikin tool sendiri buat cek cuaca']) { assert.ok(wakes(s), s); assert.ok(!buildRequest(s), s); assert.ok(!appRequest(s), s); } for (const s of ['make a tool that resizes my images', 'create a calculator app', 'build a CLI tool that renames files', 'make a game you can play yourself']) assert.ok(appRequest(s), `an app: ${s}`);
  assert.equal(ownName('own_Convert Units!'), 'convert_units'); assert.equal(makeAction({ action: 'fix' }), 'change'); assert.equal(makeAction({}), 'list');
});

test('the Tools window: a group of their own above Built-In, with a tick, undo and delete for each', async () => {
  const own = store(); await own.make(MILES, '', { by: 'ollama gemma4:e4b' }); await own.make({ ...MILES, action: 'change', name: 'miles_to_km', about: 'Miles to <b>kilometers</b>.' }, '', { by: 'ollama gemma4:e4b' }); await own.make({ action: 'create', name: 'dice', about: 'Rolls a die.', code: 'return 4', try_with: {} }); await own.set('dice', { on: false });
  const of = (made, deleted = []) => toolSources({ items: [{ name: 'read_file', description: 'Reads.', loaded: true }, { name: 'own_miles_to_km', description: 'x', loaded: true, source: { kind: 'own' } }], made, deleted }); const T = (x, ...a) => a.reduce((s, v, i) => s.replaceAll(`{${i}}`, v), x); const draw = (s, more) => toolsHtml(s, { esc: (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), T, Tl: T, many: (k, a, b) => T(k === 1 ? a : b, k), moreList: (l) => l.join(''), open: new Set(['own', 'built-in']), ...more });
  const s = of(await own.list(), ['old_one']); assert.deepEqual(s.map((x) => x.kind), ['own', 'built-in']); assert.equal(toolTotal(s), 2, 'one that is off doesn\'t count'); const html = draw(s, { shown: new Set(['miles_to_km']) }); assert.ok(html.indexOf('Made by AI') < html.indexOf('Built-In'));
  assert.match(html, /data-own-on="miles_to_km" checked/); assert.match(html, /data-own-on="dice" aria/); assert.match(html, /data-own-del="dice"/); assert.match(html, /data-own-undo="miles_to_km"/); assert.ok(!/data-own-undo="dice"/.test(html)); assert.match(html, /Delete the One That Is Off/); assert.match(html, /data-own-back="old_one"/); assert.match(html, /<pre class="notranslate">own_miles_to_km/); assert.ok(!html.includes('<b>kilometers'), 'what a model wrote is text');
  assert.match(draw(of([])), /Made by AI[\s\S]*No tools made yet/, 'there also when it is empty'); await own.undo('miles_to_km', { by: 'the user' }); assert.match(draw(of(await own.list())), /Changed by you, /);
});
test('the terminal: comedy tools', async () => {
  const own = store(); await own.make(MILES, '', { by: 'x' }); assert.match((await ownToolsCommand(own)).join('\n'), /● own_miles_to_km/); assert.match((await ownToolsCommand(own, ['off', 'miles_to_km']))[0], /is off now/); assert.match((await ownToolsCommand(own, ['list'])).join('\n'), /○ own_miles_to_km \(off\)/);
  assert.match((await ownToolsCommand(own, ['show', 'own_miles_to_km'])).join('\n'), /return input\.miles/); await ownToolsCommand(own, ['delete', 'miles_to_km']); assert.match((await ownToolsCommand(own)).join(), /No tools made yet/); assert.match((await ownToolsCommand(own, ['undo', 'miles_to_km']))[0], /is back/); await assert.rejects(ownToolsCommand(own, ['off', 'zzz']), /There is no tool/); await assert.rejects(ownToolsCommand(own, ['burn']), /There is no “comedy tools burn”/);
});

// A PC or a phone with Export All and Import All
function device(kind) {
  const dir = path.join(tmp, `${kind}${++n}`); const phone = kind === 'phone'; const dataDir = path.join(dir, 'data'); const files = path.join(dir, 'files'); fs.mkdirSync(path.join(dataDir, 'sessions'), { recursive: true }); fs.mkdirSync(files, { recursive: true }); const own = store({ dir: path.join(dataDir, 'own-tools'), phone }); let settings = {};
  const e = createEverything({ dataDir, version: '1.0.0', home: dir, filesRoot: () => files, ownTools: own, getSettings: () => settings, defaults: {}, replaceSettings: async (s) => { settings = s; }, saveSettings: async () => {}, chats: { allSessions: async () => [], importBundle: async () => ({ added: 0, updated: 0, skipped: 0, invalid: 0 }) }, memory: { exportFile: () => ({ savedInfo: [], memories: [] }), mergeLists: async () => ({}) }, project: { importNotes: async () => ({}), list: async () => [] }, plugins: { list: () => [], marketplaces: () => [], addMarket: () => {} } });
  const as = async (f) => { const was = process.env.COMEDY_PHONE; if (phone) process.env.COMEDY_PHONE = '1'; else delete process.env.COMEDY_PHONE; try { return await f(); } finally { if (was === undefined) delete process.env.COMEDY_PHONE; else process.env.COMEDY_PHONE = was; } };
  return { own, save: () => as(async () => { const { url } = await e.prepare({}); const zip = path.join(dir, `${++n}.zip`); const out = fs.createWriteStream(zip); out.writeHead = () => out; assert.ok(await e.send(url.split('/').pop(), out)); return zip; }),
    take: (zip) => as(async () => { const { id } = await e.receive({ size: fs.statSync(zip).size }); await e.piece(id, 0, fs.createReadStream(zip)); await e.inspect(id); const run = await e.start({ id, parts: ['settings'] }); for (let i = 0; i < 400; i++) { const j = e.status(run.job); if (j.state !== 'running') { assert.equal(j.state, 'done', j.error); return j.result; } await new Promise((r) => { setTimeout(r, 10); }); } throw new Error('too long'); }) };
}
test('Export All and Import All bring them along, PC to PC, phone to phone and between the two', async () => {
  for (const [a, b] of [['pc', 'pc'], ['pc', 'phone'], ['phone', 'pc'], ['phone', 'phone']]) {
    const from = device(a); const to = device(b); await from.own.make(MILES, '', { by: 'ollama gemma4:e4b' }); await from.own.make({ ...MILES, action: 'change', name: 'miles_to_km', about: 'Better words.' }); await from.own.set('miles_to_km', { on: false }); const zip = await from.save(); const r = await to.take(zip); assert.deepEqual(r.tools, { added: 1, updated: 0, skipped: 0 }, `${a} → ${b}`); assert.deepEqual(r.problems, []);
    const t = await to.own.get('miles_to_km'); assert.equal(t.about, 'Better words.'); assert.equal(t.on, false); assert.equal(t.made.by, 'ollama gemma4:e4b'); assert.equal(t.history[0].was.about, MILES.about); assert.deepEqual((await to.take(zip)).tools, { added: 0, updated: 0, skipped: 1 }, 'a second time changes nothing');
  }
});
test('both have one with that name: the newer stays, and the other is its older version', async () => {
  let clock = 1000; const mine = store({ now: () => clock }); await mine.make({ ...MILES, about: 'Mine, the older one.' }); clock = 2000; const theirs = store({ now: () => clock }); await theirs.make({ ...MILES, about: 'Theirs, the newer one.' });
  const raw = JSON.parse(fs.readFileSync(path.join(theirs.dir, 'miles_to_km.json'), 'utf8')); assert.equal(await mine.take('miles_to_km', raw), 'newer'); const t = await mine.get('miles_to_km'); assert.equal(t.about, 'Theirs, the newer one.'); assert.equal(t.history[0].was.about, 'Mine, the older one.'); assert.equal(await mine.take('miles_to_km', raw), 'same');
  await assert.rejects(mine.take('x1', { about: 'no kind' }), /can’t be read/); assert.equal(readOwn({ about: 'x', code: 'return 1', kind: 'code', made: 'nonsense', history: [{ was: {} }] }, 'ok_name').made.by, '');
  assert.match(toolText(t), /^own_miles_to_km: Theirs/);
});
test('what can\'t be made is said before anybody is asked for a yes', async () => {
  const own = store(); assert.match(await own.check({ ...MILES, try_with: { mile: 2 } }), /try_with: /); assert.match(await own.check({ ...MILES, code: 'return (' }), /code: /); assert.equal(await own.check(MILES), ''); await own.make(MILES);
  assert.match(await own.check(MILES), /is there already/); assert.match(await own.check({ action: 'change', name: 'zzz', code: 'return 1' }), /no tool own_zzz to change/); assert.match(await own.check({ action: 'burn', name: 'x' }), /is not one of/); assert.equal(await own.check({ action: 'change', name: 'miles_to_km', about: 'Better.', try_with: { miles: 1 } }), ''); assert.match(await own.check({ action: 'try', name: 'zzz' }), /There is no tool/);
  for (const f of ['public/app.js', 'cli.js']) { const src = fs.readFileSync(path.join(import.meta.dirname, '..', '..', f), 'utf8'); assert.match(src, /tc\.name === MAKE_TOOL && changesTools\(tc\.args\)/, f); }
});
