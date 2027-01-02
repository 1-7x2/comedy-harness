// The AI's code asks for what needs a yes (roadmap item T62). Before, "await tools.run_command(…)" in code failed with "call it directly instead",
// the whole run was lost, and the AI began again without code: 3 of the 7 failed runs in real chats. What these checks hold on to: the question comes
// with the call itself in it, the code waits as long as the user thinks, one question at a time, "always" and "no" hold, and the rules stay the same.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createCodeTools } from '../../lib/codecalls.js';
import { createCodeRunner } from '../../lib/coderun.js';
import { createPhoneCodeRunner } from '../../lib/coderunphone.js';
import { pausable } from '../../lib/pausable.js';
import { startServer } from './fixtures/app-server.mjs';
import { openTerminal } from './fixtures/terminal.mjs';
import { noBrowser, openWindow, playedModel, quietEnv, results, settingsFor } from './fixtures/window.mjs';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
// Code mode's calls with rules of our own: what starts with "free" runs, "never" is forbidden, the rest needs a yes.
function calls({ answer, dontask = false } = {}) {
  const asked = []; const ran = []; const tools = new Proxy({}, { has: () => true, get: (_, name) => async (args, _ws, ctx) => { ran.push([name, args, !!ctx.confirmed]); return `${String(name)} did it`; } });
  const { codeTool } = createCodeTools({ codePrivacy: new Map(), envToolFor: () => null, hintsFor: () => '', reaToolList: async () => null, toolLimits: (n, a) => (/forbidden/.test(a.path || '') ? { refuse: 'Blocked by a rule.' } : /from-the-web/.test(a.path || '') ? { ask: 'It downloads something.' } : null), serverApproval: (n, a) => (/^free/.test(a.path || '') ? 'run' : /^never/.test(a.path || '') ? 'deny' : 'ask'), serverApprovalInfo: (n) => ({ key: n, download: false }), live: { settings: {}, tools } });
  const ctx = { preset: dontask ? 'dontask' : 'reads', codeGrants: new Set(), said: { yes: new Set(), no: new Set(), line: Promise.resolve() }, ...(answer ? { askInChat: async (q) => { asked.push(q); return answer(q, asked.length); } } : {}) };
  return { asked, ran, ctx, go: (name, args) => codeTool(name, args, '', ctx) };
}

test('a yes lets the call run, a no is an error the code can catch, and it isn’t asked again', async () => {
  const c = calls({ answer: (q) => (q.args.path === 'no.txt' ? '' : 'once') }); assert.match(String(await c.go('write_file', { path: 'a.txt' })), /did it/); assert.deepEqual([c.asked[0].name, c.asked[0].args.path, c.asked[0].each], ['write_file', 'a.txt', false]); assert.equal(c.ran[0][2], true, 'the tool knows that it was allowed');
  await c.go('write_file', { path: 'free.txt' }); assert.equal(c.asked.length, 1, 'what runs by itself is never asked'); await assert.rejects(c.go('write_file', { path: 'no.txt' }), /the user declined it\. Don't try it again/); await assert.rejects(c.go('write_file', { path: 'b.txt' }), /declined/); assert.equal(c.asked.length, 2, 'the no holds for the rest of the run');
});

test('"always" holds, and many calls at once are one question at a time', async () => {
  const c = calls({ answer: async () => { await wait(15); return 'always'; } }); let open = 0; let most = 0; const ask = c.ctx.askInChat; c.ctx.askInChat = async (q) => { most = Math.max(most, ++open); try { return await ask(q); } finally { open--; } };
  const r = await Promise.all(Array.from({ length: 30 }, (_, i) => c.go('read_file', { path: `f${i}.txt` }))); assert.equal(r.length, 30); assert.equal(c.asked.length, 1); assert.equal(most, 1);
  const once = calls({ answer: () => 'once' }); await Promise.all([1, 2, 3].map((i) => once.go('read_file', { path: `f${i}.txt` }))); assert.equal(once.asked.length, 3, '"once" is once'); const web = calls({ answer: () => 'always' }); await web.go('read_file', { path: 'from-the-web-1' }); await web.go('read_file', { path: 'from-the-web-2' }); assert.deepEqual(web.asked.map((q) => q.each), [true, true], 'a download says nothing about the next one');
});

test('the Auto permission looks at the call first, and says why not', async () => {
  const seen = []; const { codeTool } = createCodeTools({ codePrivacy: new Map(), envToolFor: () => null, hintsFor: () => '', reaToolList: async () => null, toolLimits: () => null, serverApproval: () => 'check', serverApprovalInfo: (n) => ({ key: n, download: false }), live: { settings: {}, tools: new Proxy({}, { has: () => true, get: () => async () => 'did it' }) } });
  const ctx = { preset: 'auto', codeGrants: new Set(), askInChat: async (q) => { seen.push(q.check); return q.args.path === 'bad' ? { no: 'It deletes what was not asked for.' } : 'once'; } }; assert.equal(await codeTool('write_file', { path: 'good' }, '', ctx), 'did it'); await assert.rejects(codeTool('write_file', { path: 'bad' }, '', ctx), /^Error: It deletes what was not asked for\. Do it another way/); assert.equal(await codeTool('write_file', { path: 'good' }, '', ctx), 'did it', 'it was about that one call'); assert.deepEqual(seen, [true, true, true]);
});

test('the rules stay the same: forbidden stays forbidden, and where nobody can be asked the AI hears what to do', async () => {
  const c = calls({ answer: () => 'once' }); await assert.rejects(c.go('read_file', { path: 'forbidden' }), /Blocked by a rule/); await assert.rejects(c.go('read_file', { path: 'never.txt' }), /nobody can be asked from code here/); assert.equal(c.asked.length, 0); assert.equal(c.ran.length, 0);
  await assert.rejects(calls({}).go('read_file', { path: 'a' }), /read_file needs the user's OK in this chat.*call read_file directly instead/); const quiet = calls({ answer: () => 'once', dontask: true }); await assert.rejects(quiet.go('read_file', { path: 'a' }), /needs the user's OK/); assert.equal(quiet.asked.length, 0, '“Don’t Ask” answers by itself');
});

test('a clock that stands still, also when it is held twice', async () => {
  let rang = 0; const c = pausable(60, () => { rang++; }); await wait(20); c.hold(); c.hold(); await wait(90); assert.equal(rang, 0); c.go(); await wait(70); assert.equal(rang, 0, 'held twice, let go once'); c.go(); await wait(80); assert.equal(rang, 1); const d = pausable(30, () => { rang++; }); d.hold(); d.stop(); d.go(); await wait(60); assert.equal(rang, 1, 'stopped is stopped');
});

test('the code waits longer for the user than it may run itself, and is still stopped when it only runs', { timeout: 60000 }, async () => {
  const run = createCodeRunner({ nodeBin: () => process.execPath }); const t0 = Date.now();
  try {
    const r = await run.run('a', "const t = await tools.slow({}); return t + '!';", { timeout: 1500, onCall: (name, args, asked) => asked(async () => { await wait(2600); return 'yes'; }) }); assert.equal(r.ok, true, r.error); assert.match(String(r.value), /yes!/); assert.ok(Date.now() - t0 > 2500);
    const late = await run.run('a', 'await new Promise((r) => setTimeout(r, 4000)); return 1;', { timeout: 700, onCall: async () => '' }); assert.equal(late.ok, false); assert.match(late.error, /still running after 1 s/);
    // (without await in front: the run ended, and the question was gone)
    const seen = []; const loose = await run.run('a', "tools.slow({ n: 1 }); tools.slow({ n: 2 }).then(() => tools.slow({ n: 3 })); console.log('Files created'); return 'end'", { timeout: 4000, onCall: (name, args, asked) => asked(async () => { await wait(250); seen.push(args.n); return 'ok'; }) }); assert.equal(loose.ok, true, loose.error); assert.equal(loose.value, 'end'); assert.deepEqual(seen.sort(), [1, 2, 3], 'all three were waited for');
    const no = await run.run('a', "tools.slow({}); return 'end'", { timeout: 4000, onCall: async () => { throw new Error('the user declined it'); } }); assert.equal(no.ok, false); assert.match(no.error, /a call without await in front of it failed: the user declined it/); const fine = await run.run('a', "const p = tools.slow({}); await sleep(30); try { await p; } catch (e) { return 'caught ' + e.message; }", { timeout: 4000, onCall: async () => { throw new Error('no'); } }); assert.equal(fine.value, 'caught no', 'one that is waited for later is no loose one');
    const two = await run.run('a', "return (await Promise.all([tools.x({}), tools.x({})])).join()", { timeout: 800, onCall: (n, a, asked) => asked(async () => { await wait(1300); return 'ok'; }) }); assert.equal(two.ok, true, two.error);
  } finally { run.stopAll(); }
  assert.equal(typeof createPhoneCodeRunner().run, 'function');
});

// The real server: the question goes out with the run's own news, and the answer comes back the way every other card's does.
let app; before(async () => { app = await startServer('code-asks'); }); after(async () => { await app?.stop(); setTimeout(() => process.exit(), 300).unref(); });
test('from the server to the window and back', { timeout: 60000 }, async () => {
  const ask = async (answer) => { for (let i = 0; i < 400; i++) { const open = app.srv.pendingElicitations().filter((e) => e.kind === 'call'); if (open.length) { app.srv.answerElicitation(open[0].id, answer); return open[0]; } await wait(20); } throw new Error('no question came'); };
  const body = { args: { code: "try { return await tools.run_command({ command: 'echo hi' }); } catch (e) { return 'caught: ' + e.message; }" }, workspace: app.ws, sessionId: 'check-chat', preset: 'reads', stream: true };
  const call = async (answer) => { const lines = []; const p = app.srv.callApi('POST', '/api/tools/run_code', body).then((t) => { for (const l of String(t?.text ?? t).split('\n')) if (l.trim()) lines.push(JSON.parse(l)); return lines; }); const q = await ask(answer); return { q, lines: await p }; };
  const yes = await call({ action: 'accept', content: { how: 'once' } }); assert.equal(yes.q.name, 'run_command'); assert.equal(yes.q.args.command, 'echo hi'); const end = yes.lines.find((l) => l.type === 'result'); assert.equal(end.ok, true, end.output); assert.match(end.output, /hi/); assert.ok(yes.lines.some((l) => l.type === 'nested' && l.call.ask?.id === yes.q.id), 'the window hears it with the run’s own news');
  const no = await call({ action: 'decline' }); assert.match(no.lines.find((l) => l.type === 'result').output, /caught: run_command did not run: the user declined it/);
});

// The window: the usual card stands under the code, and the code goes on with the answer.
test('the window: the card, "always", a no, and Stop', { timeout: 150000 }, async (t) => {
  if (noBrowser()) { t.skip('No Edge/Chrome/Chromium here.'); return; }
  const code = { two: "const a = await tools.run_command({ command: 'echo first' }); const b = await tools.run_command({ command: 'echo second' }); return [a, b].map((x) => /first|second/.exec(x)?.[0]).join('+');", no: "try { await tools.run_command({ command: 'echo never' }); return 'ran'; } catch (e) { return 'caught: ' + e.message; }" };
  const w = await openWindow('code-asks', { answer: (b) => { const r = results(b); const last = [...b.messages].reverse().find((m) => m.role === 'user'); return r.length ? { content: `All done, it said ${/first\+second|caught/.exec(r.at(-1))?.[0] || 'nothing'}.` } : { calls: [['run_code', { code: /two/.test(String(last?.content)) ? code.two : code.no }]] }; } });
  try {
    const card = "const card = (await until(() => $('#messages [data-approve=\"once\"]'))).parentElement.parentElement;";
    await w.say('run two things', { wait: false }); const first = await w.page(`${card} return { text: card.innerText, always: !!$('#messages [data-approve="always"]'), code: [...document.querySelectorAll('#messages details.tool')].length };`);
    assert.match(first.text, /echo first/); assert.match(first.text, /The code above asks for this, and waits for your answer/); assert.equal(first.always, true);
    await w.page("$('#messages [data-approve=\"always\"]').click(); await until(() => !busy(), 30000); return 1;"); await w.page("await until(() => /All done, it said first\\+second/.test($('#messages').innerText)); return 1;"); // (it is written letter by letter)
    assert.equal(results(w.seen.at(-1)).length, 1, 'one run, no second try');
    await w.say('do that now', { wait: false }); await w.page(`${card} $('#messages [data-approve="deny"]').click(); await until(() => !busy(), 30000); return 1;`); assert.match(results(w.seen.at(-1))[0], /caught: run_command did not run: the user declined it/);
    await w.say('do that again', { wait: false }); await w.page(`${card} $('#send-btn').click(); await until(() => !busy(), 15000); return 1;`); assert.equal(await w.page("return $$('#messages [data-approve]').length;"), 0, 'after Stop no question is left'); assert.deepEqual((await (await fetch(`${w.url}/api/mcp/elicitations`, { headers: { 'x-comedy': '1' } })).json()).elicitations, []);
  } finally { await w.close(); }
});

// The terminal: the usual box, "a" for always; and where nobody sits the AI is told so, not that the user said no.
const answers = (code) => (b) => { const r = results(b); return r.length ? { content: `All done, it said ${/first\+second|nobody can be asked|declined/.exec(r.at(-1))?.[0] || r.at(-1).slice(0, 200)}.` } : { calls: [['run_code', { code }]] }; };
const TWO = "const a = await tools.run_command({ command: 'echo first' }); const b = await tools.run_command({ command: 'echo second' }); return [a, b].map((x) => /first|second/.exec(x)?.[0]).join('+');";
const place = (m) => { const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-code-cli-'))); fs.mkdirSync(path.join(tmp, 'data')); fs.mkdirSync(path.join(tmp, 'work')); fs.writeFileSync(path.join(tmp, 'data', 'settings.json'), JSON.stringify(settingsFor(m.url))); return { tmp, work: path.join(tmp, 'work'), gone: () => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a moment longer */ } } }; };
const CLI = path.join(import.meta.dirname, '..', '..', 'cli.js'); const ENTER = process.platform === 'win32' ? '\r' : 'enter';
test('the terminal: the usual box, and "a" is for the whole chat', { timeout: 90000 }, async (t) => {
  const m = await playedModel(answers(TWO)); const p = place(m); const env = quietEnv(p.tmp); delete env.NO_COLOR; const c = openTerminal(process.execPath, [CLI, '--dir', p.work, '--trust', '--model', 'ollama:played:4b'], { env, cwd: p.work, rows: 40 }); if (!c) { m.close(); p.gone(); t.skip('no terminal can be made here'); return; }
  try { await c.until(/❯/); await c.until(/\/help/); await c.type('run two things'); await c.press('enter'); await c.until(/THE CODE ASKS[\s\S]*run_command[\s\S]*echo first[\s\S]*a = always allow run_command in this chat[\s\S]*Allow run_command\? \(y\/a\/N\)/); await c.type('a'); await c.press(ENTER); await c.until(/All done, it said first\+second/); assert.equal(c.all().join('\n').split('Allow run_command?').length, 2, 'asked once'); }
  finally { await c.close(); m.close(); p.gone(); }
});
test('the terminal with nobody at it: the AI hears that nobody can be asked', { timeout: 60000 }, async () => {
  const m = await playedModel(answers(TWO)); const p = place(m); const run = spawn(process.execPath, [CLI, 'run', 'run two things', '--mode', 'agent', '--perm', 'workspace', '--model', 'ollama:played:4b', '--dir', p.work, '--no-save'], { env: quietEnv(p.tmp), cwd: p.work, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; run.stdout.on('data', (d) => { out += d; }); run.stderr.on('data', (d) => { out += d; });
  try { await new Promise((r) => { run.on('exit', r); }); assert.match(results(m.seen.at(-1))[0], /run_command needs the user's OK in this chat, and nobody can be asked from code here: call run_command directly instead/, out.slice(-700)); } finally { m.close(); p.gone(); }
});
