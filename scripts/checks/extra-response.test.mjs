// Extra Response Mode (public/extraresponse.js): what Comedy Harness would answer by itself (dice, sums, what is missing) goes
// to a real model, which writes the reply; the exact result has to be in it; and turned off, everything is as before.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exactOf, extraNote, extraOn, missingExact } from '../../public/extraresponse.js';
import { normalizePersonalization, personalizationRows, setPersonal } from '../../public/personalization.js';
import { prepareTurn } from '../../public/turnloop.js';
import { studioSentence, studioSlashParse } from '../../lib/clistudio.js';
import { createCdpBrowser } from '../../lib/cdpbrowser.js';
import { findBrowser } from '../../lib/shot.js';
import { pageReady } from './fixtures/page-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-extra-'))); const closers = [];
after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });

test('it is off until it is turned on, and goes off with Use in Chats', () => {
  assert.equal(extraOn({}), false); assert.equal(extraOn({ personalization: { extra: 'yes' } }), false); assert.equal(extraOn({ personalization: { extra: true } }), true); assert.equal(extraOn({ personalization: { extra: true, on: false } }), false);
  assert.equal(normalizePersonalization({}).extra, false); assert.equal(setPersonal({}, 'extra', 'ON').patch.personalization.extra, true); assert.equal(setPersonal({ personalization: { extra: true } }, 'extra', 'off').patch.personalization.extra, false);
  assert.match(setPersonal({}, 'extra', 'maybe').error, /on or off/); assert.deepEqual(personalizationRows({ personalization: { extra: true } })[0], ['extra', 'Extra Response Mode', 'On']);
});
test('what has to be in the reply, in any way of writing a number', () => {
  const dice = exactOf({ kind: 'dice', total: 6 }); assert.deepEqual(missingExact(dice, 'You got a 6!'), []); assert.deepEqual(missingExact(dice, 'You rolled 2d6 and got five.'), ['6'], 'the 6 of “2d6” is no result');
  assert.deepEqual(missingExact(dice, 'That makes 16.'), ['6']);
  const coin = exactOf({ kind: 'coin', flips: ['heads'], outcome: 'Heads' }, '**Kopf.**'); assert.deepEqual(missingExact(coin, 'Es ist Kopf geworden'), []); assert.deepEqual(missingExact(coin, 'It landed on heads.'), []); assert.deepEqual(missingExact(coin, 'Tails it is.'), ['Kopf']);
  assert.deepEqual(missingExact(exactOf({ kind: 'coin', flips: [1, 2, 3], heads: 2, tails: 1 }), '2 heads and 1 tail'), []);
  const sum = (result) => exactOf({ kind: 'calc', result }); for (const t of ['It is 3,500.', 'Das sind 3.500', 'Cela fait 3 500 euros', '3500']) assert.deepEqual(missingExact(sum('3,500'), t), [], t);
  assert.deepEqual(missingExact(sum('3,500'), 'About 3,000'), ['3,500']); assert.deepEqual(missingExact(sum('0.333333'), 'roughly 0.33'), []); assert.deepEqual(missingExact(sum('0.333333'), 'roughly 0.4'), ['0.333333']); assert.deepEqual(exactOf({ kind: 'calc', error: 'x' }), []); assert.deepEqual(exactOf({ kind: 'palette' }), []);
  assert.match(extraNote('**7**'), /exact and final:\n7\n/); assert.match(extraNote('Which die?', { ask: true }), /what to ask:\nWhich die\?/);
});
test('the answer that is there already: nothing else is looked up or built for the message, but the model has its turn', async () => {
  const did = []; const host = new Proxy({ isWake: () => false, jokeTurn: () => null, openLinks: async () => false, canTools: () => true, lightTurn: () => false, triggerTools: () => { did.push('triggerTools'); } }, { get: (o, k) => o[k] || (async () => { did.push(k); }) });
  const t = { mode: 'agent' }; host.quickAnswer = async () => { t.extra = { text: '7', only: true }; return true; }; await prepareTurn(host, t);
  assert.ok(!t.final && t.light, 'the model answers, without the long prompt'); for (const no of ['searchFirst', 'recall', 'notes', 'office', 'projectFolder', 'guides', 'craftGuide', 'docs']) assert.ok(!did.includes(no), no);
  did.length = 0; const more = { mode: 'agent' }; host.quickAnswer = async () => { more.extra = { text: '7', only: false }; return true; }; await prepareTurn(host, more); assert.ok(did.includes('docs') && !did.includes('notes') && !more.extra.only, 'there is more to do in the message: the tools stay');
});
test('the terminal’s commands as sentences', () => {
  const say = (x) => studioSentence(studioSlashParse(x)); assert.deepEqual(['/roll 2d6', '/roll 20', '/flip', '/flip 3', '/calc 15% of 240', '/roll', '/calc', '/ppt cheese'].map(say), ['Roll 2d6', 'Roll d20', 'Flip a coin', 'Flip 3 coins', 'Calculate 15% of 240', '', '', '']);
});

// ------------------------------------------------------------------ live, with a pretend model that is wrong the first time
const env = (data, more = {}) => ({ ...process.env, COMEDY_DATA: data, COMEDY_DATA_DEFAULT: '', COMEDY_LEGACY_DATA: '', COMEDY_NO_REVEAL: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_SETUP_FIRST: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_OUTPUT_DIR: path.join(tmp, 'output'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'), NO_COLOR: '1', ...more });
async function ollama() {
  const calls = []; const m = { name: 'mock:7b', model: 'mock:7b', size: 4e9, digest: 'd', modified_at: new Date().toISOString(), details: { family: 'mock', parameter_size: '7B' }, capabilities: ['completion', 'tools'] };
  const server = http.createServer(async (req, res) => {
    const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; let raw = ''; for await (const c of req) raw += c; const body = raw ? JSON.parse(raw) : {};
    if (req.url === '/api/version') return json({ version: '0.99.0' }); if (req.url === '/api/tags') return json({ models: [m] }); if (req.url === '/api/ps') return json({ models: [{ ...m, size_vram: 4e9 }] });
    if (req.url === '/api/show') return json({ capabilities: m.capabilities, details: m.details, model_info: { 'general.architecture': 'mock', 'mock.context_length': 32768 } }); if (req.url !== '/api/chat' || !body.messages?.length) { return json({ done: true }); }
    calls.push(body); const last = String(body.messages.at(-1).content); const right = /exactly like this: ([^\]]+)\]/.exec(last)?.[1]; const content = /what to ask/.test(last) ? 'Sure! What kind of die is it?' : right && !server.stubborn ? `The model says ${right}.` : 'The model says ninety-nine.';
    if (body.stream === false) return json({ model: 'mock:7b', message: { role: 'assistant', content }, done: true });
    res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(`${JSON.stringify({ model: 'mock:7b', message: { role: 'assistant', content }, done: false })}\n${JSON.stringify({ model: 'mock:7b', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 9, eval_count: 9 })}\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); closers.push(() => { server.closeAllConnections(); server.close(); }); return { url: `http://127.0.0.1:${server.address().port}`, calls, server };
}
const seed = (url, extra) => ({ projectsSeeded: true, onboarded: true, loadingScreen: false, language: 'en', newDefaultsOn: 3, memoryKinds: 1, updateCheck: false, codeToolsAuto: false, ideAutoConnect: false, obsidianVault: '', webSearch: false, autoTitle: false, ghostSuggest: false, memory: false, ollamaUrl: url, projects: [], lastModel: { provider: 'ollama', name: 'mock:7b' }, personalization: { extra } });

test('the terminal: the model answers, a wrong number is written again, and it stays quiet when the mode is off', { timeout: 120000 }, async () => {
  const run = async (name, extra, prompt, stubborn) => {
    const { url, calls, server } = await ollama(); server.stubborn = stubborn; const data = path.join(tmp, name); const ws = path.join(tmp, `${name}-ws`); for (const d of [data, ws]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(seed(url, extra)));
    const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', prompt, '--dir', ws, '--model', 'ollama:mock:7b'], { cwd: ws, env: env(data), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); await new Promise((r) => { c.on('exit', r); }); return { out, calls };
  };
  const [on, off, slash, wrong] = await Promise.all([run('on', true, 'Calculate 15% of 240'), run('off', false, 'Calculate 15% of 240'), run('slash', true, '/calc 12 * 12'), run('wrong', true, 'what is 7 * 6?', true)]);
  assert.equal(off.calls.length, 0, 'off: no model is asked'); assert.match(off.out, /36/);
  assert.equal(on.calls.length, 2, on.out); assert.match(String(on.calls[0].messages.at(-1).content), /exact and final:[\s\S]*36/); assert.ok(!on.calls[0].tools?.length, 'nothing is left to do: no tools'); assert.match(on.out, /The model says 36/);
  assert.match(slash.out, /The model says 144/); assert.match(wrong.out, /ninety-nine[\s\S]*42/, 'wrong twice: the exact line goes below');
});

test('the app: the toggle, a roll and a question back by the model, and its own answer again when it is off', { timeout: 150000 }, async (t) => {
  if (!findBrowser()) { t.skip('No Edge/Chrome/Chromium on this PC.'); return; }
  const { url, calls } = await ollama(); const data = path.join(tmp, 'app'); fs.mkdirSync(path.join(data, 'sessions'), { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(seed(url, false)));
  const port = await new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => r(p)); }); });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: env(data, { COMEDY_PORT: String(port) }), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); closers.push(() => new Promise((r) => { child.on('exit', r); child.kill(); setTimeout(r, 3000).unref(); }));
  await new Promise((resolve, reject) => { const to = setTimeout(() => reject(new Error('the server did not start')), 60000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(to); resolve(); } }); child.on('exit', (c) => reject(new Error(`the server ended (${c})`))); });
  const engine = createCdpBrowser({ profileRoot: path.join(tmp, 'profiles'), launchTimeoutMs: 40000 }); closers.push(() => engine.destroy()); await engine.op('x', 'open', { url: `http://127.0.0.1:${port}/` }); await pageReady(engine, 'x');
  const js = async (code) => (await engine.op('x', 'evaluate', { js: `(async () => { const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)]; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await pause(40); } throw new Error('waited too long for ' + f); }; ${code} })()` })).value;
  const say = (text, want) => js(`const f = $('#input'); f.focus(); f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input', { bubbles: true })); await pause(150); $('#send-btn').click(); await until(() => ${want}.test($('#messages').innerText)); await pause(400); return $('#messages').innerText;`);
  const toggle = async (to) => { assert.equal(await js(`$('#open-personalization').click(); const b = await until(() => $('#pz-extra')); const rows = $$('.pz .mm-row').map((x) => x.className); b.click(); await until(() => /./.test($('.pz-said').textContent)); $('.pz [data-do=close]').click(); return rows[0].includes('pz-on') && rows[1].includes('pz-extra');`), true, 'right below Use in Chats'); const s = await (await fetch(`http://127.0.0.1:${port}/api/settings`, { headers: { 'x-comedy': '1' } })).json(); assert.equal(s.personalization.extra, to); };
  await js("await until(() => $('#open-personalization')?.onclick && !$('#boot')); return 1;");
  await toggle(true); const rolled = await say('roll 2d6', '/The model says \\d+\\./'); assert.doesNotMatch(rolled, /You rolled/); assert.equal(calls.length, 2, 'wrong the first time, so asked once more'); const total = /exact and final:\nYou rolled (\d+) on 2d6/.exec(String(calls[0].messages.at(-1).content))?.[1]; assert.ok(total && rolled.includes(`The model says ${total}.`), rolled); assert.ok(!calls[0].tools?.length);
  await say('roll a die', '/What kind of die/'); assert.ok(await js("return $$('.quick-opts button').some((b) => b.textContent.trim() === 'D20');"), 'the choices are under the model’s question');
  const n = calls.length; await toggle(false); await say('roll 2d6', '/You rolled \\d+ on/'); assert.equal(calls.length, n, 'off: Comedy Harness answers by itself again');
});
