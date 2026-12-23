// The false alarms Comedy Agent gave on pull request #102, each next to a real problem of the same kind that must still be
// caught: the translations check, the DOM XSS check, and the auto-fix comment that showed a tool call instead of an answer.
// Hermetic: temp git repos, a mocked Ollama and a gh stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runDeterministicAnalyzers } from '../comedy-agent/analyzers.mjs';
import { splitDiff, prepare, analyze } from '../comedy-agent/review-engine.mjs';
import { checkAutoFixEligibility, runAutoFix, withoutToolCalls } from '../comedy-agent/fix-agent.mjs';
import { onlyTextChanged } from '../comedy-agent/htmlvalues.mjs';

const OTHERS = ['zh-CN', 'fr', 'de', 'id', 'ja', 'ko', 'pt', 'ru', 'es'];
const withTmp = async (fn) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-alarm-'));
  try { return await fn(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}
function initRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git(dir, 'config', k, v);
}
function put(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    if (text === null) { fs.rmSync(abs); continue; }
    fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text);
  }
}
const commit = (dir, message) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', message); return git(dir, 'rev-parse', 'HEAD').trim(); };
// What the automated checks say about a change, from the diff git makes of it.
function check(dir, before, after) {
  initRepo(dir); put(dir, before); commit(dir, 'before'); put(dir, after); commit(dir, 'after');
  const files = splitDiff(git(dir, '-c', 'core.quotePath=false', 'diff', '--no-color', '--find-renames', 'HEAD~1', 'HEAD'));
  const r = runDeterministicAnalyzers({ files, allFiles: files.map((f) => f.path), repoDir: dir });
  return [...r.certain, ...r.heuristic];
}
const parity = (findings) => findings.filter((f) => f.ruleId === 'i18n-docs-parity');
const xss = (findings) => findings.filter((f) => f.title === 'Possible DOM XSS');

// ------------------------------------------------------------------------------------------------ translations
const GUIDE = ['# Guide', '', 'Open the **Task manager** and pick a colour.', '', 'It\'s the app\'s own "grey" theme, and it recognises two cancelled chats.', '', 'Run `comedy Serve`, or read [Settings](settings.md#Top).', '', '```', 'comedy Serve', '```', '', 'Four chats wait in your list.', ''].join('\n');

test('translations check: an English guide whose change leaves nothing to translate is not reported', () => withTmp((tmp) => {
  const same = {
    'capitals': (t) => t.replace('Task manager', 'Task Manager').replace('# Guide', '# GUIDE'),
    'British to American spelling': (t) => t.replace('colour', 'color').replace('grey', 'gray').replace('recognises', 'recognizes').replace('cancelled', 'canceled'),
    'a curly apostrophe and curly quotes': (t) => t.replace('It\'s', 'It’s').replace('app\'s', 'app’s').replace('"grey"', '“grey”'),
    'spaces and line breaks': (t) => t.replace('and pick a', 'and pick\na').replace('# Guide\n', '# Guide  \n\n'),
    'all of it on one line': (t) => t.replace('It\'s the app\'s own "grey" theme', 'It’s the App’s own “gray” Theme'),
  };
  const before = { 'README.md': GUIDE }; const after = {};
  Object.entries(same).forEach(([, change], i) => { before[`docs/en/g${i}.md`] = GUIDE; after[`docs/en/g${i}.md`] = change(GUIDE); assert.notEqual(change(GUIDE), GUIDE); });
  after['README.md'] = Object.values(same).reduce((t, change) => change(t), GUIDE);
  // As on #102: some languages followed the change of capitals, the ones without capitals did not.
  for (const c of ['fr', 'de']) { before[`docs/${c}/g0.md`] = 'Seite\n'; after[`docs/${c}/g0.md`] = 'Die Seite\n'; }
  assert.deepEqual(parity(check(path.join(tmp, 'r'), before, after)).map((f) => f.path), [], Object.keys(same).join(', '));
}));

test('translations check: changed words, code, links and new, removed or renamed text are still reported, with a line to look at', () => withTmp((tmp) => {
  const real = {
    'one word': [(t) => t.replace('two cancelled', 'three cancelled'), /See line 5: `` It's the app's own "grey" theme, and it recognises three cancelled chats\. ``/],
    'a word that only looks like another spelling': [(t) => t.replace('Four chats', 'For chats'), /See line 13: `` For chats wait in your list\. ``/],
    'your to our': [(t) => t.replace('in your list', 'in our list'), /See line 13: /],
    'a new line after a change of capitals': [(t) => `${t.replace('Task manager', 'Task Manager')}\nA new paragraph.\n`, /See line 15: `` A new paragraph\. ``/],
    'a line taken out': [(t) => t.replace('Four chats wait in your list.\n', ''), /See line 13 of the old version, now gone: `` Four chats wait in your list\. ``/],
    'capitals in inline code': [(t) => t.replace('`comedy Serve`', '`comedy serve`'), /See line 7: /],
    'capitals in where a link goes': [(t) => t.replace('#Top', '#top'), /See line 7: /],
    'capitals in a code block': [(t) => t.replace('\ncomedy Serve\n', '\ncomedy serve\n'), /See line 10: `` comedy serve ``/],
  };
  const before = { 'README.md': GUIDE, 'docs/en/old.md': GUIDE }; const after = { 'README.md': GUIDE.replace('pick a colour', 'choose a color'), 'docs/en/old.md': null, 'docs/en/renamed.md': GUIDE };
  Object.values(real).forEach(([change], i) => { before[`docs/en/g${i}.md`] = GUIDE; after[`docs/en/g${i}.md`] = change(GUIDE); });
  const found = new Map(parity(check(path.join(tmp, 'r'), before, after)).map((f) => [f.path, f]));
  Object.entries(real).forEach(([name, [, line]], i) => assert.match(found.get(`docs/en/g${i}.md`)?.why || '', line, name));
  assert.ok(found.has('docs/en/renamed.md'), 'a renamed guide has to be renamed in every language');
  const readme = found.get('README.md');
  assert.deepEqual({ ...readme, why: '' }, { path: 'README.md', line: 0, title: 'README.md changed without all translations', why: '', severity: 'medium', subject: 'rules', confidence: 'certain', ruleId: 'i18n-docs-parity', source: 'automated' }, 'the finding is what it was');
  assert.match(readme.why, /^REVIEW\.md Rule 2: README\.md changed but README\.zh-CN\.md, .*README\.es\.md were not changed in this pull request\. Change every language together\. See line 3: `` Open the \*\*Task manager\*\* and choose a color\. ``$/);

  // Every language changed: nothing to say. One language left out: it is named.
  const all = (skip) => Object.fromEntries(OTHERS.filter((c) => c !== skip).map((c) => [`docs/${c}/a.md`, `${c} 2\n`]));
  const old = { 'docs/en/a.md': 'One.\n', ...Object.fromEntries(OTHERS.map((c) => [`docs/${c}/a.md`, `${c}\n`])) };
  assert.deepEqual(parity(check(path.join(tmp, 'all'), old, { 'docs/en/a.md': 'Two.\n', ...all('') })), []);
  assert.match(parity(check(path.join(tmp, 'ko'), old, { 'docs/en/a.md': 'Two.\n', ...all('ko') }))[0].why, /docs\/en\/a\.md changed but docs\/ko\/a\.md was not changed\./);
}));

test('translations check: a later review still knows what changed in a guide an earlier one read', () => withTmp(async (tmp) => {
  const repo = path.join(tmp, 'r'); const origin = path.join(tmp, 'o.git');
  initRepo(repo); fs.mkdirSync(origin); git(origin, 'init', '-q', '--bare', '-b', 'main'); git(repo, 'remote', 'add', 'origin', origin);
  put(repo, { 'README.md': GUIDE, 'docs/en/a.md': GUIDE, 'lib/a.js': 'export const a = 1;\n' });
  const base = commit(repo, 'main'); git(repo, 'push', '-q', 'origin', 'main'); git(repo, 'switch', '-q', '-c', 'texts');
  put(repo, { 'README.md': GUIDE.replace('Task manager', 'Task Manager'), 'docs/en/a.md': GUIDE.replace('Four', 'Five') });
  const first = commit(repo, 'texts');
  put(repo, { 'lib/a.js': 'export const a = 2;\n' });
  const sha = commit(repo, 'code');
  const gh = path.join(tmp, 'gh.mjs');
  fs.writeFileSync(gh, `const url = process.argv.find((a) => a.startsWith('repos/')) || '';
if (url.endsWith('/pulls/7')) console.log(JSON.stringify({ title: 'Texts', body: '', state: 'open', base: { sha: '${base}' } }));
else if (url.includes('/issues/7/comments')) console.log(JSON.stringify({ user: { login: 'comedyagent[bot]' }, body: '<!-- comedy-agent-review sha=${first} -->' }));
`);
  const dir = path.join(tmp, 'in'); fs.mkdirSync(dir);
  const p = prepare(dir, { env: { REPO: 'o/r', PR: '7', SHA: sha, MAIN: 'main', REVIEW_GH: gh }, cwd: repo, botLogins: ['comedyagent[bot]'] });
  assert.deepEqual([p.since, p.files.map((f) => f.file)], [first, ['lib/a.js']], 'only the code is new since the first review');
  const { deterministic } = await analyze(dir, { cwd: repo });
  const found = parity(deterministic.certain);
  assert.deepEqual(found.map((f) => f.path), ['docs/en/a.md'], 'the new word is still reported, the capitals are not');
  assert.match(found[0].why, /See line 13: `` Five chats wait in your list\. ``/);

  // A guide whose change nobody handed over can't be judged: it is reported as before.
  const blind = parity(runDeterministicAnalyzers({ files: [], allFiles: ['README.md'], repoDir: repo }).certain);
  assert.deepEqual(blind.map((f) => f.path), ['README.md']);
}));

// ------------------------------------------------------------------------------------------------ DOM XSS
// Each case: what the line was ('' for a new one) and what it is now. All in one file, with a line between them.
const HELPERS = [
  'export const trashRow = (c, { esc, T, many }) => {',
  '  const left = Math.max(0, c.days);',
  '  return `<div class="tr-row" data-tr="${esc(c.id)}"><b>${esc(c.title)}</b><small>${esc(left ? many(left, \'1 day\', \'{0} days\') : T(\'goes today\'))}</small></div>`;',
  '};',
  'const rawRow = (c) => {',
  '  const name = c.title;',
  '  return `<div class="tr-row"><b>${name}</b></div>`;',
  '};',
  'function plainRow(c) { return \'<b>\' + c.title + \'</b>\'; }',
];
function linesWithXss(tmp, cases, name = 'r') {
  const build = (side) => {
    const lines = [...HELPERS]; const at = {};
    for (const [name, c] of Object.entries(cases)) { lines.push(`// ${name}`); at[name] = lines.length + 1; if (c[side]) lines.push(...c[side].split('\n')); }
    return { text: `${lines.join('\n')}\n`, at };
  };
  const [before, after] = [build(0), build(1)];
  const found = new Set(xss(check(path.join(tmp, name), { 'public/x.js': before.text }, { 'public/x.js': after.text })).map((f) => f.line));
  return Object.entries(after.at).filter(([, line]) => found.has(line)).map(([name]) => name);
}

test('DOM XSS check: escaped values, icons, numbers and a label\'s capitals are not reported', () => withTmp((tmp) => {
  const fine = {
    // public/trashview.js:20 on #102, word for word
    'rows from a function that escapes, as in trashview.js': ['', '    const draw = () => { list.innerHTML = chats.map((c) => trashRow(c, ctx)).join(\'\') || `<p class="empty-note">${esc(T(\'Nothing here\'))}</p>`; el.querySelector(\'[data-tr-all]\').disabled = !chats.length; hide(); ctx.changed(chats.length); };'],
    'every value through esc': ['', 'a.innerHTML = `<span>${esc(question)}</span><button class="iv-save" data-a="yes">${esc(T(\'Save {0}\', name))}</button>`;'],
    'the icon helper': ['', 'selBtn.el.innerHTML = `${ic(\'reply\')}<span>${esc(T(\'Ask About This\'))}</span>`;'],
    'numbers': ['', 'n.innerHTML = `<i style="width:${Math.round(p * 100)}%">${list.length}</i><b>${i * 2}</b><u>${3}</u><s>${ms.toFixed(1)}</s>`;'],
    'a choice between fixed texts': ['', 'p.innerHTML = `<div class="${open ? \'on\' : \'off\'}">${q ? \'No matching projects\' : \'No projects yet\'}</div>`;'],
    'a list inside, and a condition': ['', 'h.innerHTML = `${list.length > 8 ? `<b>${esc(T(\'Many\'))}</b>` : \'\'}${list.map((b) => `<li title="${esc(b.name)}">${esc(b.name)}</li>`).join(\'\')}`;'],
    'a list made with a block': ['', 'h.innerHTML = list.map((b) => { const n = b.name; if (!n) return \'\'; return `<li>${esc(n)}</li>`; }).join(\'\') || `<p>${esc(none)}</p>`;'],
    'HTML from a function in another file': ['', 'body.innerHTML = backHtml(esc, T(\'Back\')) + `<div>${esc(title)}</div>`;'],
    'insertAdjacentHTML': ['', 'el.insertAdjacentHTML(\'beforeend\', `<div class="iv-bar">${ic(\'x\')}${esc(name)}</div>`);'],
    'a text that goes on below': ['', 'm.innerHTML = `<h2>${esc(title)}</h2>\n  <p>${esc(text)}</p>\n  <button>${esc(T(\'Close\'))}</button>`;'],
    // Only the text inside a string is new: what the line puts in was already so.
    'a label\'s capitals next to an older value': ['list.innerHTML = `<b>${name}</b><button>Keep editing</button>`;', 'list.innerHTML = `<b>${name}</b><button>Keep Editing</button>`;'],
    'a translated label\'s capitals': ['box.innerHTML = `${head}<b>${esc(T(\'Pull requests\'))}</b>`;', 'box.innerHTML = `${head}<b>${esc(T(\'Pull Requests\'))}</b>`;'],
    'capitals in a text of more lines': ['m.innerHTML = `<h2>${title} in use</h2>\n  <p>${text} and more</p>`;', 'm.innerHTML = `<h2>${title} In Use</h2>\n  <p>${text} And More</p>`;'],
  };
  assert.deepEqual(linesWithXss(tmp, fine), []);
}));

test('DOM XSS check: a value that is not escaped is still reported', () => withTmp((tmp) => {
  const bad = {
    'one value of two': ['', 'a.innerHTML = `<span>${esc(question)}</span><b>${answer}</b>`;'],
    'a translated text with a value in it': ['', 'a.innerHTML = `<span>${T(\'Hello {0}\', name)}</span>`;'],
    'a property and a call': ['', 'a.innerHTML = `<b>${chat.title}</b>${render(chat)}`;'],
    'rows from a function that does not escape': ['', 'list.innerHTML = chats.map((c) => rawRow(c)).join(\'\') || `<p>${esc(T(\'Nothing here\'))}</p>`;'],
    'the same function by its name': ['', 'list.innerHTML = chats.map(rawRow).join(\'\') || `<p>${esc(none)}</p>`;'],
    'a function that joins texts': ['', 'list.innerHTML = plainRow(c) + `<p>${esc(none)}</p>`;'],
    'a value joined on': ['', 'a.innerHTML = name + `<b>${esc(x)}</b>`;'],
    'one way of a choice': ['', 'a.innerHTML = `<b>${ok ? esc(x) : x}</b>`;'],
    'after esc, changed again': ['', 'a.innerHTML = `<b>${esc(x).replace(/&lt;/g, \'<\')}</b>`;'],
    'a sum that can be a text': ['', 'a.innerHTML = `<b>${i + 1}</b>`;'],
    'inside a list': ['', 'h.innerHTML = `<ul>${list.map((b) => `<li title="${esc(b.name)}">${b.name}</li>`).join(\'\')}</ul>`;'],
    'handed to a function': ['', 'body.innerHTML = box(`<b>${name}</b>`);'],
    'insertAdjacentHTML': ['', 'el.insertAdjacentHTML(\'beforeend\', `<div>${ic(\'x\')}${name}</div>`);'],
    'on a line further down': ['', 'm.innerHTML = `<h2>${esc(title)}</h2>\n  <p>${text}</p>`;'],
    // The same lines as in the test above, with more than their text changed.
    'the label and the value': ['list.innerHTML = `<b>${esc(name)}</b><button>Keep editing</button>`;', 'list.innerHTML = `<b>${name}</b><button>Keep Editing</button>`;'],
    'text that becomes HTML': ['el.textContent = `<b>${name}</b>`;', 'el.innerHTML = `<b>${name}</b>`;'],
    'another field': ['a.innerHTML = `<b>${row[\'safeTitle\']}</b>`;', 'a.innerHTML = `<b>${row[\'title\']}</b>`;'],
    'where the value comes from': ['{ const n = esc(raw); a.innerHTML = `<b>${n}</b>`; }', '{ const n = raw; a.innerHTML = `<b>${n}</b>`; }'],
    'capitals here, a value below': ['m.innerHTML = `<h2>in use</h2>\n  <p>${esc(text)}</p>`;', 'm.innerHTML = `<h2 title="${esc(t)}">In Use</h2>\n  <p>${text}</p>`;'],
  };
  assert.deepEqual(linesWithXss(tmp, bad), Object.keys(bad));
  // A line that starts inside a longer text reads inside out (its code looks like text): it never counts as "only text".
  assert.equal(onlyTextChanged('</div>`); el.innerHTML = `<b>` + esc(name) + `${esc(x)}</b>`;', '</div>`); el.innerHTML = `<b>` + name + `${esc(x)}</b>`;'), false);

  // Without the file on disk the line has to speak for itself.
  const patch = (line) => `diff --git a/public/y.js b/public/y.js\n--- a/public/y.js\n+++ b/public/y.js\n@@ -4,0 +5 @@\n+${line}\n`;
  const alone = (line) => xss(runDeterministicAnalyzers({ files: [{ path: 'public/y.js', patch: patch(line) }], allFiles: ['public/y.js'], repoDir: tmp }).heuristic);
  assert.deepEqual(alone('a.innerHTML = `<b>${esc(x)}</b>`;'), []);
  assert.equal(alone('a.innerHTML = `<b>${esc(x)}</b>').length, 1, 'a text that never ends here can\'t be judged');
  const deep = `a.innerHTML = \`${'${('.repeat(20000)}x${')}'.repeat(20000)}\`; const k = 'ghp_${'a'.repeat(30)}';`;
  const both = runDeterministicAnalyzers({ files: [{ path: 'public/y.js', patch: patch(deep) }], allFiles: ['public/y.js'], repoDir: tmp });
  assert.deepEqual([xss(both.heuristic).length, both.certain.filter((x) => x.ruleId === 'security-static').length], [1, 1], 'a line too deep to read is reported, and the key on it too');
  const [f] = alone('a.innerHTML = `<b>${x}</b>`;');
  assert.deepEqual([f.line, f.severity, f.confidence, f.ruleId], [5, 'high', 'heuristic', 'security-static'], 'the finding is what it was');
}));

// ------------------------------------------------------------------------------------------------ auto-fix
test('auto-fix: the label "no auto-fix" on GitHub turns it off, the older spelling too, and no other label does', () => {
  const sha = 'a'.repeat(40);
  const ask = (...labels) => checkAutoFixEligibility({ repo: 'o/r', pr: 5, sha, branch: 'texts', ghExec: (args) => {
    const url = args[1] || '';
    if (url.endsWith('/pulls/5')) return JSON.stringify({ state: 'open', head: { sha, ref: 'texts' } });
    if (url.includes('/contents/')) return 'same';
    if (url.endsWith('/issues/5/labels')) return labels.map((l) => `${l}\n`).join('');
    return url.includes('/commits') ? '' : '{}';
  } });
  for (const label of ['no auto-fix', 'no-auto-fix', 'No Auto-Fix']) assert.deepEqual([ask('area/ci', label).ok, ask('area/ci', label).reason], [false, `This pull request has the label ${label}.`]);
  for (const labels of [[], ['auto-fix'], ['area/comedy-agent', 'bug'], ['no auto-fix needed']]) assert.equal(ask(...labels).ok, true, labels.join(', ') || 'no label');
  // Only people who can push may set it, under both names.
  const guarded = /GUARDED: \|\r?\n((?: {4}.+\r?\n)+)/.exec(fs.readFileSync(new URL('../../.github/workflows/triage.yml', import.meta.url), 'utf8'))[1].split('\n').map((l) => l.trim());
  assert.ok(guarded.includes('no auto-fix') && guarded.includes('no-auto-fix'));
});

test('auto-fix: a tool call is never posted as the answer; the comment says that nothing was changed and why', () => withTmp(async (tmp) => {
  const TOOLS = ['read_file', 'grep', 'edit_file', 'run_check'];
  const call = '(called run_check({"kind":"git_diff","target":"README.md"}))'; // word for word what #102 got
  for (const t of [call, `\`\`\`\n${call}\n\`\`\``, 'run_check({"kind":"git_diff"})', '```json\n{"name": "run_check", "arguments": {"kind": "git_diff"}}\n```', '(called edit_file({"path":"a.js","old_string":"cut off he']) assert.equal(withoutToolCalls(t, TOOLS), '', t);
  assert.equal(withoutToolCalls(`The note is wrong.\n${call}`, TOOLS), 'The note is wrong.');
  for (const t of ['No change needed: the check is called(everywhere) as it should.', 'Checks:\n- `run_check({"kind":"i18n"})`: passed', '{"summary": "fine"}', 'I called run_check({"kind":"i18n"}) and it passed.']) assert.equal(withoutToolCalls(t, TOOLS), t, 'a real answer stays as it is');

  const repo = path.join(tmp, 'r'); const origin = path.join(tmp, 'o.git');
  initRepo(repo); fs.mkdirSync(origin); git(origin, 'init', '-q', '--bare', '-b', 'main'); git(repo, 'remote', 'add', 'origin', origin);
  put(repo, { 'README.md': '# Hi\n' }); commit(repo, 'main'); git(repo, 'switch', '-q', '-c', 'texts');
  put(repo, { 'README.md': '# HI\n' }); const sha = commit(repo, 'texts'); git(repo, 'push', '-q', 'origin', 'texts');
  const findings = path.join(tmp, 'fix'); fs.mkdirSync(findings);
  fs.writeFileSync(path.join(findings, 'findings.jsonl'), `${JSON.stringify({ path: 'README.md', line: 0, title: 'README.md changed without all translations', body: 'Change every language together.', severity: 'medium' })}\n`);
  const builds = path.join(tmp, 'builds'); fs.mkdirSync(builds); fs.writeFileSync(path.join(builds, 'builds.log'), 'npm ERR! network timeout\n');

  // turn(n, body): the model's n-th reply. Returns the comment that is posted.
  const commentFor = async (turn, workDir = findings) => {
    let n = 0; const posted = [];
    const fetchImpl = async (url, opts = {}) => {
      const p = new URL(url).pathname; const body = opts.body ? JSON.parse(opts.body) : null; let json = {};
      if (p === '/api/version') json = { version: '0.40.22' };
      else if (p === '/api/tags') json = { models: [{ name: 'comedy:4b', size: 3e9, details: { context_length: 32768 }, capabilities: ['completion', 'tools'] }] };
      else if (p === '/api/ps') json = { models: [] };
      else if (p === '/api/show') json = { model_info: { 'x.context_length': 32768 }, capabilities: ['completion', 'tools'] };
      else if (p === '/api/chat') json = { model: 'comedy:4b', message: turn(++n, body) };
      return { ok: true, status: 200, text: async () => JSON.stringify(json), json: async () => json };
    };
    const ghExec = (args, opts = {}) => { if (args.includes('POST') && String(args[1]).endsWith('/issues/102/comments')) posted.push(JSON.parse(opts.input).body); return '{}'; };
    const r = await runAutoFix({ repoDir: repo, workDir, repo: 'o/r', pr: 102, sha, branch: 'texts', config: { models: { default: 'comedy:4b' } }, env: {}, fetchImpl, ghExec, maxTurns: 4 });
    assert.deepEqual([r.ok, r.pushed, posted.length], [true, false, 1], r.reason);
    assert.doesNotMatch(posted[0], /\(called |run_check\(|"arguments"/);
    assert.match(posted[0], /^### Auto-fix\n/);
    assert.match(posted[0], /\nNothing was pushed\.\n/);
    assert.match(posted[0], /\nThe label `no auto-fix` turns this off for a pull request\.\n/);
    return posted[0];
  };
  const tool = (name, args) => ({ content: '', tool_calls: [{ function: { name, arguments: args } }] });

  // As on #102: every step goes to git diff, and the final answer copies how the last call looks in the history.
  let last = null;
  const used = await commentFor((n, body) => { if (n <= 4) return tool('run_check', { kind: 'git_diff', target: 'README.md' }); last = body.messages; return { content: call }; });
  assert.ok(last.some((m) => m.role === 'assistant' && m.content === call), 'the model saw its calls in this form');
  assert.match(used, /\nNothing was changed\. The model used all 4 of its steps without settling on a fix, and didn't say why\. Left for you to check: what the review found\. It can be a real problem or a false alarm\.\n/);

  const stopped = await commentFor((n) => (n <= 3 ? tool('read_file', { path: 'not-there.js' }) : { content: call }), builds);
  assert.match(stopped, /Nothing was changed\. The model tried the same step three times, it failed each time, and the run was stopped\. Left for you to check: the failed builds\./);

  // A real answer is still posted as it is, also when it changes nothing.
  const said = await commentFor(() => ({ content: 'No change needed: only capitals changed, and Korean has none.' }));
  assert.match(said, /\nNo change needed: only capitals changed, and Korean has none\.\n/);
  assert.doesNotMatch(said, /Nothing was changed\./);
}));
