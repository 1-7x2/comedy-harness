// Ending a helper that goes the wrong way, and asking how far one is (roadmap item T65). Before, an AI could start helpers in the background and
// list them, and then only wait, up to 20 steps. In the window and in the terminal, with the same words (public/helpers.js).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { listAgents, stopAgent } from '../../public/helpers.js';
import { noBrowser, openWindow, playedModel, quietEnv, results, settingsFor } from './fixtures/window.mjs';

const ROOT = path.join(import.meta.dirname, '..', '..'); const closers = []; after(async () => { for (const c of closers.reverse()) { try { await c(); } catch { /* gone */ } } });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('which helper is meant, how far it is, and what can’t be stopped', async () => {
  const stopped = []; const helper = (id, name, task, more = {}) => ({ id, name, task, status: 'running', background: true, steps: ['→ read_file a.js', 'web_search frogs'], started: 1000, stop: () => stopped.push(id), ...more });
  const a = helper('c1', 'helper', 'count the frogs in the pond'); const b = helper('c2', 'painter', 'paint the fence', { branch: 'comedy/paint' }); const done = helper('c3', 'reader', 'read the book', { status: 'done', finished: 61000 });
  const how = (q, l = [a, b, done]) => listAgents(l, [{ id: 'bg1', status: 'running', about: 'the user’s own' }], { agent: q, now: 90000 }); assert.match(how('').output, /- helper "helper" \[running\] \(background\): count the frogs[^\n]*\n- helper "painter"[^\n]*\(branch comedy\/paint\)[^\n]*\n- helper "reader" \[done\][^\n]*\n- background bg1 \[running\]/);
  const far = how('the fence').output; assert.match(far, /^helper "painter" \[running\][^\n]*, working for 1 min 29 s\nTask: paint the fence\nIts 2 steps so far:\n→ read_file a\.js\n→ web_search frogs\n/); assert.match(how('reader').output, /it took 1 min 0 s/); assert.match(how('bg1').output, /The user started this one/); assert.equal(how('nobody').ok, false); assert.match(how('nobody').output, /There are:\n- helper "helper"/); assert.match(listAgents([], []).output, /No helper or background agents running/);
  const end = (q, l = [a, b, done], o = []) => stopAgent(l, o, { agent: q, wait: 50 }); let r = await end('"Painter"'); assert.equal(r.ok, true); assert.deepEqual(stopped, ['c2']); assert.match(r.output, /Stopped the helper "painter" after 2 steps\. What it changed until then stays, on the branch comedy\/paint/);
  r = await end(''); assert.equal(r.ok, false, 'two run: which one?'); assert.match(r.output, /Say which one by its id:\n- id c1:[^\n]*\n- id c2:/); r = await end('', [a, done]); assert.equal(r.ok, true, 'only one runs: that one'); r = await end('reader'); assert.match(r.output, /not running any more: it is done\. Nothing to stop/); r = await end('c1', [{ ...a, stop: null }]); assert.match(r.output, /not in the background/);
  r = await end('bg1', [a], [{ id: 'bg1', status: 'running', about: 'x' }]); assert.equal(r.ok, false); assert.match(r.output, /the user started the background agent bg1 themselves.*\/bg stop bg1/); r = await end('', []); assert.match(r.output, /no helper is running in this chat/); const two = [helper('x1', 'helper', 'one'), helper('x2', 'helper', 'two')]; assert.match(how('', two).output, /"helper" \(id x1\)[^\n]*\n[^\n]*\(id x2\)/, 'the same name twice: with their ids'); assert.match((await end('helper', two)).output, /fits 2 helpers/);
});

// The same story for both: a helper that would never end, asked how far it is, stopped, and no report comes from it.
const story = () => {
  let helper = 0; let cut = 0;
  const answer = async (b, _seen, gone) => {
    if (/helper agent/.test(String(b.messages[0].content).slice(0, 400))) { if (!helper++) return { calls: [['list_dir', { path: '.' }]] }; for (let i = 0; i < 1500 && !gone(); i++) await wait(40); cut++; return {}; }
    if (!b.messages.some((m) => m.role === 'user' && /pond/.test(String(m.content)))) return { content: 'Fine.' }; const r = results(b); if (!r.length) return { calls: [['delegate_task', { task: 'count all frogs of the world', background: true }]] }; if (r.length === 1) { for (let i = 0; i < 400 && helper < 2; i++) await wait(25); return { calls: [['list_agents', { agent: 'helper' }]] }; }
    return r.length === 2 ? { calls: [['stop_agent', {}]] } : { content: `All told: ${r.at(-1)}` };
  };
  return { answer, state: () => ({ helper, cut }), told: (seen) => results(seen.filter((b) => !/helper agent/.test(String(b.messages[0].content).slice(0, 400))).reduce((a, b) => (results(b).length > results(a).length ? b : a))) };
};
const fine = (s, seen) => { const r = s.told(seen); assert.match(r[0], /Started the background helper "helper"/); assert.match(r[1], /^helper "helper" \[running\] \(background\), working for \d+ s\nTask: count all frogs of the world\nIts step so far:\n→ list_dir/); assert.match(r[2], /^Stopped the helper "helper" after 1 step\./); assert.equal(s.state().helper, 2, 'it asked its model no third time'); };

test('the terminal: how far it is, then stopped, and the program ends at once', { timeout: 90000 }, async () => {
  const s = story(); const m = await playedModel(s.answer); closers.push(m.close); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-stop-cli-'))); closers.push(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })); fs.mkdirSync(path.join(tmp, 'data')); fs.writeFileSync(path.join(tmp, 'data', 'settings.json'), JSON.stringify(settingsFor(m.url)));
  const p = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Look after the pond', '--mode', 'agent', '--perm', 'all', '--model', 'ollama:played:4b', '--dir', tmp, '--no-save'], { env: quietEnv(tmp), cwd: tmp, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); closers.push(() => p.kill()); const code = await new Promise((r) => { p.on('exit', r); });
  assert.equal(code, 0, out.slice(-900)); fine(s, m.seen); assert.match(out, /Background helper “helper” stopped/); assert.match(out, /All told: Stopped the helper/);
});

test('the window: the same', { timeout: 150000 }, async (t) => {
  if (noBrowser()) { t.skip('No Edge/Chrome/Chromium here.'); return; } const s = story(); const w = await openWindow('stop-helper', { answer: s.answer }); closers.push(w.close);
  const text = await w.say('Look after the pond'); fine(s, w.seen); assert.match(text, /All told: Stopped the helper/); assert.match(await w.page("await until(() => /Background helper helper stopped/.test($('#messages').innerText)); return $('#messages').innerText;"), /Background helper helper stopped/); assert.doesNotMatch(text, /helper finished/);
});
