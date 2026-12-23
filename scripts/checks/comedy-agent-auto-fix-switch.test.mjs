// Auto-fix that is turned off stays off (2026-12-18, seen on PR #105): the switch in the Comedy Agent app was saved and
// shown, and nothing read it; the label "no auto-fix" was read once, at the start, so one added while a fix was running
// came too late. And its comment there ("This appears to be the start of a new conversation"): the last question to the
// model was longer than its context, so the server cut off the front, where the task is.
// Run: node --test scripts/checks/comedy-agent-auto-fix-switch.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkAutoFixEligibility, runAutoFix, runToolLoop, promptBudget, promptLength, lostTheTask, SWITCHED_OFF } from '../comedy-agent/fix-agent.mjs';
import { review } from '../comedy-agent/review-engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-autofix-'));
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* busy */ } });
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const SHA = 'a'.repeat(40);
// word for word what auto-fix posted on #105
const LOST = 'I don’t have any previous work or changes to report. This appears to be the start of a new conversation, and I only read the file `docs/ko/tools.md` (244 lines).';

test('the Auto-fix switch in the app: off means off, before anything is asked of GitHub', () => {
  const noGh = () => { throw new Error('GitHub was asked'); };
  const r = checkAutoFixEligibility({ repo: 'o/r', pr: 5, sha: SHA, branch: 'feat', autoFix: false, ghExec: noGh });
  assert.deepEqual(r, { ok: false, reason: SWITCHED_OFF });
  // The command the workflow runs reads it from the file the app saves.
  const cfg = path.join(tmp, 'config.json'); const out = path.join(tmp, 'out.txt');
  fs.writeFileSync(cfg, JSON.stringify({ autoFix: false })); fs.writeFileSync(out, '');
  const env = { ...process.env, COMEDY_AGENT_CONFIG: cfg, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: '', REPO: 'o/r', PR: '5', SHA, BRANCH: 'feat', GH_TOKEN: 'none' };
  delete env.COMEDY_AGENT_AUTO_FIX;
  const said = execFileSync(process.execPath, [path.join(ROOT, 'scripts/comedy-agent/fix-agent.mjs'), 'check-auto-fix'], { encoding: 'utf8', windowsHide: true, env });
  assert.match(fs.readFileSync(out, 'utf8'), /^ok=false$/m); assert.ok(said.includes(`::notice::${SWITCHED_OFF}`));
});

// A repository with a branch to fix, a model that fixes it in one edit, and GitHub as ghExec sees it.
// labels(n): what the n-th look at the labels gives. Returns what happened.
let count = 0;
async function fixWith({ labels = () => [], answer = 'Fixed greet().', edit = true, ...opts } = {}) {
  const dir = path.join(tmp, `r${++count}`); const repo = path.join(dir, 'repo'); const origin = path.join(dir, 'o.git'); const work = path.join(dir, 'fix');
  for (const d of [repo, origin, work]) fs.mkdirSync(d, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main'); git(repo, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git(repo, 'config', k, v);
  git(repo, 'remote', 'add', 'origin', origin); fs.writeFileSync(path.join(repo, 'greet.js'), 'export const greet = () => "bye";\n');
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'main'); git(repo, 'switch', '-q', '-c', 'feat'); git(repo, 'push', '-q', 'origin', 'feat');
  const sha = git(repo, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(work, 'findings.jsonl'), `${JSON.stringify({ path: 'greet.js', line: 1, title: 'greet() says bye', body: 'It should say hello.', severity: 'high' })}\n`);
  let turn = 0; let looks = 0; const posted = [];
  const fetchImpl = async (url, o = {}) => {
    const p = new URL(url).pathname; let json = {};
    if (p === '/api/version') json = { version: '0.40.22' };
    else if (p === '/api/tags') json = { models: [{ name: 'comedy:4b', size: 3e9, details: { context_length: 32768 }, capabilities: ['completion', 'tools'] }] };
    else if (p === '/api/ps') json = { models: [] };
    else if (p === '/api/show') json = { model_info: { 'x.context_length': 32768 }, capabilities: ['completion', 'tools'] };
    else if (p === '/api/chat') {
      if (o.signal?.aborted) throw new DOMException('aborted', 'AbortError');
      turn++;
      const call = (name, args) => ({ content: '', tool_calls: [{ function: { name, arguments: args } }] });
      json = { model: 'comedy:4b', message: !edit || turn > 2 ? { content: answer } : turn === 1 ? call('edit_file', { path: 'greet.js', old_string: '"bye"', new_string: '"hello"' }) : call('write_file', { path: 'extra.js', content: 'export const x = 1;\n' }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(json), json: async () => json };
  };
  const ghExec = (args, o = {}) => {
    const url = String(args[1] || '');
    if (url.endsWith('/issues/7/labels')) return labels(++looks).map((l) => `${l}\n`).join('');
    if (url.includes('/git/ref/heads/feat')) return git(origin, 'rev-parse', 'refs/heads/feat');
    if (args.includes('POST') && url.endsWith('/issues/7/comments')) posted.push(JSON.parse(o.input).body);
    return '{}';
  };
  const r = await runAutoFix({ repoDir: repo, workDir: work, repo: 'o/r', pr: 7, sha, branch: 'feat', config: { models: { default: 'comedy:4b' } }, env: {}, fetchImpl, ghExec, maxTurns: 6, ...opts });
  return { r, posted, turn, looks, moved: git(origin, 'rev-parse', 'refs/heads/feat') !== sha, clean: git(repo, 'status', '--porcelain') === '' && git(repo, 'rev-parse', 'HEAD') === sha };
}
const untouched = (x, reason) => { assert.deepEqual([x.r.ok, x.r.pushed, x.moved, x.posted, x.clean], [true, false, false, [], true], x.r.reason); assert.match(x.r.reason, reason); };

test('turned off while it works: it stops, undoes its change, pushes nothing and posts nothing', { timeout: 120000 }, async () => {
  const on = await fixWith();
  assert.deepEqual([on.r.ok, on.r.pushed, on.moved, on.posted.length], [true, true, true, 1], on.r.reason); // the same run, left on

  const soon = await fixWith({ labels: (n) => (n >= 2 ? ['area/ui', 'no auto-fix'] : []), lookEveryMs: 0 });
  untouched(soon, /got the label no auto-fix while auto-fix was working\. Nothing was pushed\./); assert.ok(soon.turn < on.turn, 'it stops at its next step, not at the end');

  // Between two looks: the label comes after the model is done, and the look right before the push finds it.
  const late = await fixWith({ labels: (n) => (n >= 2 ? ['No Auto-Fix'] : []), lookEveryMs: 1e9 });
  untouched(late, /got the label No Auto-Fix/); assert.equal(late.turn, on.turn); assert.equal(late.looks, 2);

  let asked = 0;
  untouched(await fixWith({ switchedOff: () => ++asked >= 2, lookEveryMs: 1e9 }), /switched off in the Comedy Agent app\. Nothing was pushed\./);
  untouched(await fixWith({ labels: (n) => { if (n >= 2) throw new Error('HTTP 502'); return []; }, lookEveryMs: 1e9 }), /labels couldn't be read before the push: HTTP 502/);
  const hiccup = await fixWith({ labels: (n) => { if (n === 1) throw new Error('HTTP 502'); return []; }, lookEveryMs: 1e9 });
  assert.equal(hiccup.r.pushed, true, 'one failed look in the middle stops nothing');
});

test('an answer that lost its task is not posted as a reason', { timeout: 60000 }, async () => {
  assert.equal(lostTheTask(LOST), true); assert.equal(lostTheTask(LOST.replace('’', "'")), true);
  for (const t of ['No change needed: only capitals changed, and Korean has none.', 'The note is wrong: there is no previous task to cancel here.', 'Nothing to fix: start() of the conversation is right.', '']) assert.equal(lostTheTask(t), false, t);
  const { posted: [body], r } = await fixWith({ edit: false, answer: LOST });
  assert.equal(r.pushed, false); assert.doesNotMatch(body, /new conversation|docs\/ko/); assert.match(body, /\nNothing was changed\. The model /); assert.match(body, /Left for you to check: what the review found/);
});

test('the last question to the model fits its context, and the task is still in it', async () => {
  assert.equal(promptLength('abc'), 3); assert.equal(promptLength('한국어'), 8); assert.ok(promptLength('привет') > 6 && promptLength('привет') < 12);
  const page = '도구는 앱에 들어 있습니다. '.repeat(700); const asked = [];
  const toolbox = { schemas: [], names: ['read_file'], changedFiles: new Set(), execute: async () => ({ ok: true, output: page }) };
  const fetchImpl = async (url, o) => {
    const body = JSON.parse(o.body); asked.push(body);
    const message = body.tools ? { content: '', tool_calls: [1, 2, 3, 4, 5, 6].map((n) => ({ function: { name: 'read_file', arguments: { path: `docs/${n}.md` } } })) } : { content: 'The note is wrong.' };
    return { ok: true, status: 200, text: async () => JSON.stringify({ message }), json: async () => ({ message }) };
  };
  const loop = await runToolLoop({ conf: { ollamaUrl: 'http://127.0.0.1:1', timeoutMs: 5000 }, model: 'comedy:4b', modelInfo: { contextLength: 32768, capabilities: ['tools'] }, messages: [{ role: 'system', content: 'RULES' }, { role: 'user', content: 'THE TASK' }], toolbox: { ...toolbox, schemas: [{ type: 'function', function: { name: 'read_file', parameters: {} } }] }, maxTurns: 2, fetchImpl });
  assert.equal(loop.reply, 'The note is wrong.');
  for (const b of asked) {
    const size = b.messages.reduce((a, m) => a + promptLength(m.content), 0);
    assert.ok(size <= promptBudget(16384), `${size} is more than fits`); assert.deepEqual(b.messages.slice(0, 2).map((m) => m.content), ['RULES', 'THE TASK']);
  }
  assert.match(asked.at(-1).messages.map((m) => m.content).join('\n'), /older tool output removed/);
});

test('the workflow: a turned-off auto-fix is a skipped job, by the label or by the app', async () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/comedy-agent-review.yml'), 'utf8').replace(/\r\n/g, '\n');
  const job = (name) => { const rest = yml.slice(yml.indexOf(`\n  ${name}:\n`) + 1); const end = rest.slice(1).search(/\n  [a-z][\w-]*:\n/); return end < 0 ? rest : rest.slice(0, end + 2); };
  const fix = job('auto-fix');
  assert.match(fix, /needs: \[input, review, comedy-agent-review\]/);
  for (const from of ['review', 'comedy-agent-review']) { assert.ok(fix.includes(`needs.${from}.outputs.auto_fix != 'off'`), from); assert.match(job(from), /\n      auto_fix: \$\{\{ steps\.\w+\.outputs\.auto_fix \}\}/); }
  const post = job('comedy-agent-review');
  assert.ok(post.indexOf('id: label') < post.indexOf('Fail when a build failed'), 'read before the step that ends the job on a failed build');
  const re = new RegExp(/test\("(.+?)"; "i"\)/.exec(post)[1].replace(/\\\\/g, '\\'), 'i');
  assert.deepEqual(['no auto-fix', 'no-auto-fix', 'No Auto-Fix', 'auto-fix', 'no auto-fix needed'].map((l) => re.test(l)), [true, true, true, false, false], 'the same labels as in fix-agent.mjs');
  // The review, on the PC with the app's settings, says what the switch says.
  for (const [autoFix, want] of [[false, 'off'], [true, 'on']]) {
    const dir = fs.mkdtempSync(path.join(tmp, 'rv-')); const out = path.join(dir, 'out.txt'); fs.writeFileSync(out, ''); fs.writeFileSync(path.join(dir, 'files.json'), '[]'); fs.writeFileSync(path.join(dir, 'meta.json'), '{}');
    await review(dir, { config: { autoFix, reviewMode: 'automated' }, env: { GITHUB_OUTPUT: out } });
    assert.match(fs.readFileSync(out, 'utf8'), new RegExp(`^auto_fix=${want}$`, 'm'));
  }
});
