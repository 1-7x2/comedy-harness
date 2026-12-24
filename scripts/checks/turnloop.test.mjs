// Roadmap Step 19, one turn loop for every surface: the decisions the app (public/app.js runTurn) and the terminal
// (cli.js runCliTurn, also ACP) share from public/turnloop.js, checked on a turn log alone, with no surface around
// them. Run: node --test scripts/checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  changedFiles, createdFiles, shipTurn, buildCheckDue, buildCheckText, shipCheckDue, shipGap, shipNudgeText, shipNote,
  steerDue, steerCheck, sweepDue, sweepFiles, reviewDue, reviewVerdict, unfinishedCheck, emptyAnswerNote, withReport,
  guardedRun, callGroup, SKIP, appRequest, shipRequest, pageAt, isBusyError, isBrokenCall, busyWait, runTurnLoop,
  prepareTurn, findLinks, searchFirstQuery, recallWanted, recallIsAnswer, pagesText,
} from '../../public/turnloop.js';
import { reportFacts } from '../../public/report.js';

const job = (over = {}) => ({ mode: 'agent', helper: false, automation: false, folder: true, canTools: true, tools: ['write_file', 'edit_file', 'run_command', 'package_app'], weak: false, light: false, quiet: false, final: false, asked: 'build me a calculator app', ...over });
const call = (name, args, content = 'ok', ok = true) => ({ id: `${name}-${Math.random()}`, name, args, content, ok });

test('the turn log: files changed and created, pictures, helpers, shipping', () => {
  const log = [
    call('write_file', { path: 'calc/index.html' }, 'Created calc/index.html'),
    call('edit_file', { path: 'calc/app.js' }, 'Edited calc/app.js: 1 change'),
    call('write_file', { path: 'bad.js' }, 'Error: denied', false),
    { ...call('create_image', { prompt: 'x' }, 'Saved'), media: ['art/cat.png'] },
    { ...call('delegate_task', { task: 'x' }, '', undefined), pending: true, sub: [{ name: 'write_file', args: { path: 'h.js' }, ok: true, done: true, preview: 'h.js', created: true }] },
  ];
  assert.deepEqual(changedFiles(log).sort(), ['art/cat.png', 'calc/app.js', 'calc/index.html', 'h.js'].sort());
  assert.deepEqual(createdFiles(log), ['calc/index.html', 'h.js']);
  const shipped = shipTurn([call('package_app', { folder: 'calc' }, 'Wrote update.bat, installer in calc for "Calc"'), call('run_command', { command: '& "calc\\update.bat" nopause' }, '*** Update failed [exit code 1]')]);
  assert.deepEqual(shipped, { folder: 'calc', ran: true, failed: true, tried: true, denied: false });
  assert.equal(shipTurn([{ ...call('package_app', { folder: '.' }, 'Denied by user. Do not ask for this again', false) }]).denied, true);
});

test('build check: code shown in the chat for a build request, nothing written', () => {
  const reply = { content: `Here is your app:\n\`\`\`html\n<html><body>${'<button>1</button>'.repeat(12)}</body></html>\n\`\`\`` };
  assert.equal(buildCheckDue(job(), [], reply), true);
  assert.equal(buildCheckDue(job({ helper: true }), [], reply), false);
  assert.equal(buildCheckDue(job({ folder: false }), [], reply), false);
  assert.equal(buildCheckDue(job(), [call('write_file', { path: 'a.html' }, 'Created a.html')], reply), false);
  assert.match(buildCheckText({ files: ['README.md'] }, 'C:/w'), /^README\.md\n\nComedy Harness check: no file was written/);
  assert.equal(appRequest('make me a todo app'), true);
  assert.equal(shipRequest('make me a todo app without an installer'), false);
});

test('ship check: a new app with no update.bat gets one nudge, a folder that held a project does not', async () => {
  const log = [call('write_file', { path: 'calc/index.html' }, 'Created calc/index.html'), call('write_file', { path: 'calc/app.js' }, 'Created calc/app.js')];
  assert.equal(shipCheckDue(job(), log), true);
  assert.equal(shipCheckDue(job({ asked: 'fix the bug in app.js' }), log), false);
  const info = (files) => async (folder) => ({ dir: `C:\\w\\${folder}`, platform: 'win32', files, update: false, installer: false, setup: [], app: { stack: 'web' } });
  const gap = await shipGap(log, 'C:/w', info(['index.html', 'app.js']));
  assert.equal(gap.kind, 'missing');
  assert.equal(gap.folder, 'calc');
  assert.match(shipNudgeText(gap), /^index\.html\napp\.js\n\nComedy Harness check: you built an app in "calc", but it has no update\.bat and no installer yet\./);
  assert.match(shipNudgeText(gap), /plain HTML/);
  assert.equal(shipNote(gap), 'This app has no update.bat or installer yet.');
  assert.equal(await shipGap(log, 'C:/w', info(['index.html', 'app.js', 'old1.py', 'old2.py', 'old3.py'])), null); // most of it was there before
  assert.equal(await shipGap(log, 'C:/w', async () => ({ platform: 'linux', files: [] })), null);
});

test('steering: a stall, a rename left behind, a run that never came, a page nobody looked at', async () => {
  const st = {};
  assert.equal(steerDue(job(), st), true);
  assert.equal(steerDue(job({ light: true }), st), false);
  assert.equal(steerDue(job(), { nudges: 6 }), false);
  const writes = [call('write_file', { path: 'site/index.html' }, 'Created site/index.html'), call('edit_file', { path: 'site/app.js', old_string: 'function add(', new_string: 'function sum(' }, 'Edited site/app.js')];
  const seen = [];
  const workCheck = async (files, renames) => { seen.push({ files, renames }); return { leftovers: [{ from: 'add', to: 'sum', hits: ['site/main.js:3'] }], verify: 'npm test' }; };
  const n1 = await steerCheck(job(), writes, { content: 'Done! Everything works.' }, st, { workCheck, pageAddress: (f) => `http://127.0.0.1:7777/${f}` });
  assert.match(n1, /You renamed add to sum, but add is still used: site\/main\.js:3/);
  assert.deepEqual(seen[0].files, ['site/index.html', 'site/app.js']);
  assert.equal(seen[0].renames[0].file, 'site/app.js');
  // Nothing new since the last check: the page is opened next.
  const n2 = await steerCheck(job(), writes, { content: 'Done! Everything works.' }, st, { workCheck, pageAddress: (f) => `http://127.0.0.1:7777/${f}` });
  assert.match(n2, /have not looked at it\. Open it in the browser with web_interact \(action navigate, url http:\/\/127\.0\.0\.1:7777\/site\/index\.html\)/);
  assert.equal(await steerCheck(job(), writes, { content: 'Done! Everything works.' }, st, { workCheck }), null); // once each
  // Open todo items: the todo nudge.
  const todo = await steerCheck(job(), [call('read_file', { path: 'a' })], { content: 'Here is what I have so far.' }, {}, { workCheck, open: ['write the tests'] });
  assert.match(todo || '', /write the tests/);
  assert.equal(pageAt('http://h/', 'C:/w', 'C:/w/a b/x.html'), 'http://h/a%20b/x.html');
  assert.equal(pageAt('http://h/', 'C:/w', '../x.html'), '');
});

test('Big Brain sweep, review, unfinished, empty answer, report', async () => {
  const log = [call('read_file', { path: 'lib.js' }, 'text'), call('edit_file', { path: 'app.js' }, 'Edited app.js'), call('run_command', { command: 'node app.js' }, 'ok [exit code 0]')];
  assert.equal(sweepDue(job({ weak: true }), log), true);
  assert.equal(sweepDue(job({ weak: false }), log), false);
  assert.equal(sweepDue(job({ weak: true }), [...log, call('run_command', { command: 'node app.js' }, 'boom [exit code 1]')]), false); // not working yet
  assert.deepEqual(sweepFiles(log), ['lib.js', 'app.js']);
  assert.equal(reviewDue(job(), log), true);
  assert.equal(reviewDue(job(), [{ ...call('create_image', {}, 'Saved'), media: ['a.png'] }]), false); // a picture alone: nothing to read
  assert.deepEqual(reviewVerdict({ ok: true, output: 'LGTM' }).problems, false);
  const bad = reviewVerdict({ ok: true, output: '1. app.js: divide by zero' });
  assert.equal(bad.problems, true);
  assert.match(bad.text, /^A reviewer checked your changes and found these problems:\n1\. app\.js/);
  const st = {};
  const note = await unfinishedCheck(job(), [call('edit_file', { path: 'app.js', old_string: 'a', new_string: 'b' }, 'Edited app.js')], st, async () => ({ leftovers: [], verify: 'node app.js' }));
  assert.match(note, /node app\.js/);
  assert.equal(await unfinishedCheck(job(), [], st, async () => ({})), ''); // once a turn
  assert.match(emptyAnswerNote([call('run_command', {}, 'Error', false)]), /right after a tool call failed/);
  assert.doesNotMatch(emptyAnswerNote([]), /failed/);
  const text = withReport('All done.', reportFacts(log));
  assert.ok(text.startsWith('All done.\n\n'));
  assert.match(text, /app\.js/);
  assert.equal(withReport(text, reportFacts(log)), text); // a reply that has its report gets nothing more
});

test('loop guard: a failed call is not repeated, the same attempt stops after two, three failures in a row say so', async () => {
  const holder = {};
  const tc = { name: 'run_command', args: { command: 'npm test' } };
  const fail = async () => ({ ok: false, output: 'Error: boom' });
  assert.equal((await guardedRun(holder, tc, fail)).output, 'Error: boom');
  const again = await guardedRun(holder, tc, async () => { throw new Error('must not run'); });
  assert.equal(again.ok, false);
  assert.match(again.output, /boom/);
  // A write clears it: the same command may run again.
  await guardedRun(holder, { name: 'edit_file', args: { path: 'a.js', old_string: 'x', new_string: 'y' } }, async () => ({ ok: true, output: 'Edited' }));
  assert.equal((await guardedRun(holder, tc, async () => ({ ok: true, output: 'passing' }))).output, 'passing');
  // Three failures in a row.
  const h2 = {};
  for (const c of ['a', 'b']) await guardedRun(h2, { name: 'read_file', args: { path: c } }, fail);
  const third = await guardedRun(h2, { name: 'read_file', args: { path: 'c' } }, fail);
  assert.notEqual(third.output, 'Error: boom'); // the streak note is added
  // A read made a third time in a row is not run.
  const h3 = {};
  const read = { name: 'read_file', args: { path: 'a' } };
  for (let i = 0; i < 2; i++) await guardedRun(h3, read, async () => ({ ok: true, output: 'text' }), { readOnly: true });
  const skipped = await guardedRun(h3, read, async () => { throw new Error('must not run'); }, { readOnly: true });
  assert.match(skipped.output, /Repeated tool call/);
  // A denied call is not asked again.
  const h4 = {};
  await guardedRun(h4, tc, async () => ({ ok: false, denied: true, output: 'Denied by user.' }));
  assert.equal((await guardedRun(h4, tc, async () => { throw new Error('must not ask again'); })).ok, false);
});

// A surface for the loop alone: replies come from a script, tools from a table, and every host call is written down.
function scripted(replies, { tools = ['read_file', 'write_file', 'edit_file', 'run_command'], results = {}, hooks = {}, workCheck = async () => ({ leftovers: [], verify: null }), steer = [], c = {} } = {}) {
  const ev = []; const log = []; let n = 0; const queue = [...steer];
  const defs = tools.map((name) => ({ name }));
  const host = {
    ev, log,
    aborted: () => false,
    ctx: (ts) => ({ ...job({ weak: false, asked: 'fix the bug' }), tools: ts.map((x) => x.name), ...c }),
    stepStart: async () => true,
    takeSteer: () => queue.splice(0, queue.length),
    hasSteer: () => queue.some((x) => x.kind !== 'inject'),
    deliverSteer: (items) => ev.push(['steer', items.map((x) => x.text).join()]),
    tools: () => ({ tools: defs, later: [] }),
    stepNotes: async () => {},
    request: () => [],
    compact: async () => false,
    newReply: () => ({ content: '', toolCalls: [] }),
    replayId: () => '',
    stream: async (reply) => {
      const next = replies[n++];
      if (next instanceof Error) throw next;
      if (typeof next === 'function') return next(reply);
      Object.assign(reply, { content: '', toolCalls: [], ...next });
    },
    isLocal: () => true,
    notice: (kind, i) => ev.push(['notice', kind, i.ms]),
    waitNet: async () => {},
    pause: async (ms) => ev.push(['pause', ms]),
    busyBudget: () => 60000,
    modelKey: () => 'ollama:m',
    nextModel: async () => null,
    replyEnded: () => {},
    dropReply: (r) => ev.push(['drop', r.content]),
    leave: () => {},
    repair: () => {},
    activate: (names) => ev.push(['activate', names.join()]),
    fixNames: (x) => x,
    evidence: () => '',
    redo: (kind) => ev.push(['redo', kind]),
    recallLatest: () => null,
    webOn: () => false,
    localNote: () => '',
    searched: () => false,
    lookup: async () => false,
    commitReply: (r) => ev.push(['reply', r.content, r.toolCalls.map((x) => x.name).join()]),
    statusOnly: () => ev.push(['status']),
    nudge: (text) => ev.push(['nudge', text.slice(0, 60)]),
    appendNote: (r, note) => { r.content = `${r.content}\n\n${note}`; ev.push(['note', note.slice(0, 40)]); },
    log: () => log,
    workspace: () => 'C:/w',
    shipInfo: async () => ({ platform: 'win32', files: [] }),
    workCheck,
    pageAddress: () => '',
    openTodos: () => [],
    readFile: async () => '',
    review: async () => ({ problems: false }),
    preview: async () => '',
    runHooks: async (event) => { ev.push(['hook', event]); return hooks[event]?.shift?.() || null; },
    finishJob: async () => ev.push(['finish']),
    answered: () => false,
    parallelSafe: (tc) => tc.name === 'read_file',
    formTeam: () => {},
    readOnly: (name) => name === 'read_file',
    runTool: async (tc) => (results[tc.name] ? results[tc.name](tc) : { ok: true, output: `${tc.name} ok` }),
    toolResult: (tc, r) => { log.push({ id: tc.id, name: tc.name, args: tc.args || {}, content: r.output, ok: r.ok !== false, ...(r.denied ? { denied: true } : {}) }); ev.push(['result', tc.name, r.ok !== false, String(r.output).slice(0, 30)]); },
    afterGroup: () => {},
    stepLimit: (max) => ev.push(['limit', max]),
  };
  return host;
}
const tcall = (name, args = {}) => ({ id: `${name}${Math.random()}`, name, args });

test('the loop: tools run, a deny skips the rest of the reply, the Stop hook sends it back once', async () => {
  const host = scripted([
    { toolCalls: [tcall('read_file', { path: 'a.js' }), tcall('read_file', { path: 'b.js' }), tcall('run_command', { command: 'rm -rf x' }), tcall('edit_file', { path: 'a.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Here is what I found: nothing to change.' },
    { content: 'Checked again, all good.' },
  ], {
    results: { run_command: () => ({ ok: false, denied: true, output: 'Denied by user.' }) },
    hooks: { Stop: [{ decision: 'block', reason: 'run the tests' }] },
  });
  const t = { maxSteps: 10, asked: 'fix the bug', askedPlain: 'fix the bug', nudges: 6 }; // (steering's nudges used up: only the hook speaks)
  const { done } = await runTurnLoop(host, t);
  assert.equal(done, true);
  const results = host.ev.filter((e) => e[0] === 'result');
  assert.deepEqual(results.map((e) => [e[1], e[2]]), [['read_file', true], ['read_file', true], ['run_command', false], ['edit_file', false]]);
  assert.match(results[3][3], /^Not run: the user denied/);
  assert.ok(host.ev.some((e) => e[0] === 'nudge' && /Stop hook says the work is not finished/.test(e[1])));
  assert.equal(host.ev.filter((e) => e[0] === 'hook' && e[1] === 'Stop').length, 2);
  assert.equal(host.ev.filter((e) => e[0] === 'finish').length, 1);
  assert.deepEqual(host.ev.find((e) => e[0] === 'hook' && e[1] === 'PostToolBatch'), ['hook', 'PostToolBatch']);
});

test('the loop: settings a tool does not have are said in front of its answer, not when it did not run', async () => {
  const call = { ...tcall('read_file', { path: 'a.js' }), ignored: '(read_file has no setting "lines")' }; const denied = { ...tcall('run_command', { command: 'x' }), ignored: '(run_command has no setting "in")' };
  const host = scripted([{ toolCalls: [call, denied] }, { content: 'Done.' }], { results: { run_command: () => ({ ok: false, denied: true, output: 'Denied by user.' }) } });
  await runTurnLoop(host, { maxSteps: 4, asked: 'x', askedPlain: 'x', nudges: 6 });
  assert.equal(host.log()[0].content, '(read_file has no setting "lines")\nread_file ok'); assert.doesNotMatch(host.log()[1].content, /no setting/);
});

test('the loop: a busy provider is waited out, a steer sent during the last reply goes on, the step limit says so', async () => {
  const busy = Object.assign(new Error('429 Too Many Requests'), { status: 429 });
  const host = scripted([busy, { content: 'Done.' }, { content: 'Done with the steer too.' }], { steer: [] });
  let sent = false;
  host.commitReply = (r) => { host.ev.push(['reply', r.content]); if (!sent) { sent = true; host.takeSteer = () => [{ kind: 'steer', text: 'also add tests' }]; host.hasSteer = () => true; } else host.hasSteer = () => false; };
  const t = { maxSteps: 10, asked: 'fix it', askedPlain: 'fix it' };
  await runTurnLoop(host, t);
  assert.deepEqual(host.ev.filter((e) => e[0] === 'notice').map((e) => e[1]), ['busy']);
  assert.ok(host.ev.some((e) => e[0] === 'steer' && e[1] === 'also add tests'));
  assert.deepEqual(host.ev.filter((e) => e[0] === 'reply').map((e) => e[1]), ['Done.', 'Done with the steer too.']);
  const loop = scripted(Array.from({ length: 3 }, () => ({ toolCalls: [tcall('read_file', { path: `${Math.random()}` })] })));
  await runTurnLoop(loop, { maxSteps: 3, asked: 'x', askedPlain: 'x' });
  assert.deepEqual(loop.ev.at(-1), ['limit', 3]);
});

test('the loop: a tool call that cannot be read is written again, with what was wrong, and not for ever', async () => {
  const broken = () => new Error('invalid arguments in call to tool "computer": unexpected end of JSON input\nrepair failed to produce valid JSON arguments'); // Ollama's own words, from gemma4:e4b
  assert.equal(isBrokenCall(broken()), true); assert.equal(isBrokenCall(new Error("error parsing tool call: raw='{\"a\":', err=unexpected end")), true); for (const m of ['model not found', '429 Too Many Requests', 'fetch failed']) assert.equal(isBrokenCall(new Error(m)), false, m);
  const seen = []; const watch = (h) => { const stream = h.stream; h.request = () => [{ role: 'user', content: 'fill in the form' }]; h.stream = async (reply, req) => { seen.push(req); return stream(reply, req); }; return h; };
  const host = watch(scripted([async (reply) => { reply.content = 'I will'; throw broken(); }, { toolCalls: [tcall('read_file', { path: 'a.js' })] }, { content: 'Done.' }]));
  await runTurnLoop(host, { maxSteps: 5, asked: 'x', askedPlain: 'x', nudges: 6 });
  assert.equal(seen[0].length, 1); assert.match(seen[1].at(-1).content, /^\[Comedy Harness, not typed by the user: your last tool call could not be read \(invalid arguments in call to tool "computer": unexpected end of JSON input\)\. Write it again/); assert.equal(seen[1].at(-1).role, 'user'); assert.equal(seen[2].length, 1, 'the note is not kept');
  assert.deepEqual(host.ev.filter((e) => e[0] === 'reply').map((e) => [e[1], e[2]]), [['', 'read_file'], ['Done.', '']], 'the half reply is gone');
  const never = scripted([broken(), broken(), broken(), { content: 'x' }]); await assert.rejects(runTurnLoop(never, { maxSteps: 5, asked: 'x', askedPlain: 'x' }), /invalid arguments/);
});

test('the loop: a factual answer with made-up names is done again once, then marked', async () => {
  const host = scripted([
    { content: '1. **Alice Zorn**\n2. **Bob Quill**' },
    { content: '1. **Alice Zorn**\n2. **Bob Quill**' },
  ]);
  host.evidence = () => 'Search results: the band members are Carol Vance and Dan Reed.';
  const t = { maxSteps: 5, asked: 'Name 2 members of the band Vance Reed.', askedPlain: 'Name 2 members of the band Vance Reed.' };
  await runTurnLoop(host, t);
  assert.deepEqual(host.ev.filter((e) => e[0] === 'redo').map((e) => e[1]), ['facts']);
  const last = host.ev.filter((e) => e[0] === 'reply').at(-1);
  assert.match(last[1], /\*Not verified: .*Alice Zorn/);
});

test('a helper runs the same loop: narration is nudged on, the user\'s steps are left out', async () => {
  const host = scripted([
    { content: 'I will first read the file to see what it does.' },
    { toolCalls: [tcall('edit_file', { path: 'calc.py', old_string: 'def add(', new_string: 'def add_numbers(' })] },
    { content: 'Renamed add to add_numbers in calc.py.' },
  ], { steer: [{ kind: 'steer', text: 'for the user, not the helper' }], c: { helper: true, asked: 'rename add in calc.py' } });
  host.review = async () => { host.ev.push(['review']); return { problems: true }; };
  const t = { maxSteps: 20, helper: true, mode: 'agent', asked: 'rename add in calc.py', askedPlain: 'rename add in calc.py' };
  const { done } = await runTurnLoop(host, t);
  assert.equal(done, true);
  const nudges = host.ev.filter((e) => e[0] === 'nudge').map((e) => e[1]);
  assert.equal(nudges.length, 1);
  assert.match(nudges[0], /^SYSTEM: You described the next step but did not take it/);
  assert.deepEqual(host.ev.filter((e) => e[0] === 'result').map((e) => e[1]), ['edit_file']);
  assert.ok(!host.ev.some((e) => e[0] === 'steer' || e[0] === 'review' || (e[0] === 'hook' && e[1] === 'Stop')), 'no steer, review or Stop hook in a helper');
  assert.equal(host.ev.filter((e) => e[0] === 'finish').length, 1);
  // The app's helpers (public/app.js runSubagentCore) run on this loop, as the CLI's do (cli.js runCliTurn, helper: true).
  const app = fs.readFileSync(new URL('../../public/app.js', import.meta.url), 'utf8');
  const core = app.slice(app.indexOf('async function runSubagentCore('), app.indexOf('function liveStatus('));
  assert.match(core, /const t = \{ maxSteps: def\?\.steps \|\| 20, helper: true/);
  assert.match(core, /await runTurnLoop\(host, t\)/);
  assert.doesNotMatch(core, /for \(let step = 0;/, 'no step loop of its own');
});

test('before the first step: the same order and gates on every surface', async () => {
  const run = async (t, over = {}) => {
    const seen = [];
    const step = (name, ret) => async () => { seen.push(name); return typeof ret === 'function' ? ret(t) : ret; };
    await prepareTurn({
      isWake: () => false, jokeTurn: () => null, openLinks: step('links', false), sayLang: step('lang'), quickAnswer: step('quick', false),
      searchFirst: step('search'), recall: step('recall'), notes: step('notes'), office: step('office'), projectFolder: step('folder'),
      preview: step('preview'), canTools: () => true, mcp: step('mcp'), lightTurn: () => false, triggerTools: () => seen.push('triggers'),
      guides: step('guides'), craftGuide: step('craft'), ...over(seen),
    }, t);
    return seen;
  };
  const none = () => ({});
  assert.deepEqual(await run({ mode: 'agent' }, none), ['links', 'lang', 'quick', 'search', 'recall', 'notes', 'office', 'folder', 'preview', 'mcp', 'triggers', 'guides', 'craft']);
  // A quick answer (a roll, a sum) ends it: nothing searched, nothing loaded.
  assert.deepEqual(await run({ mode: 'agent' }, (seen) => ({ quickAnswer: async () => { seen.push('quick'); return true; }, recall: async () => seen.push('recall') })).then((x) => x.slice(0, 4)), ['links', 'lang', 'quick', 'recall']);
  const t = { mode: 'agent' };
  assert.deepEqual(await run(t, (seen) => ({ quickAnswer: async () => { seen.push('quick'); t.final = true; return true; } })), ['links', 'lang', 'quick']);
  // Opened links: no search first. A resumed turn: no links, answers or guides (the window before did them).
  assert.ok(!(await run({ mode: 'agent' }, (seen) => ({ openLinks: async () => { seen.push('links'); return true; } }))).includes('search'));
  assert.deepEqual(await run({ mode: 'agent', resume: true }, none), ['lang', 'preview', 'mcp', 'triggers']);
  // A pure joke: quiet, nothing but the reply.
  assert.deepEqual(await run({ mode: 'agent' }, () => ({ jokeTurn: () => ({ quiet: true }) })), ['links', 'lang']);
  assert.ok(!(await run({ mode: 'chat' }, none)).includes('mcp'));
});

test('shared words: links, what to search first, earlier chats, opened pages', () => {
  assert.deepEqual(findLinks('see example.com, and (https://x.org/a_(b)) or server.js').map((l) => l.href), ['https://example.com', 'https://x.org/a_(b)']);
  assert.equal(searchFirstQuery({ typed: 'Name 5 Silksong characters.' }), 'Silksong characters');
  assert.equal(searchFirstQuery({ typed: 'whats the weather like today', hasSearchTool: true }), ''); // it can search itself
  assert.equal(searchFirstQuery({ typed: 'whats the weather like today' }), 'whats the weather like today');
  assert.equal(searchFirstQuery({ typed: 'how many r in strawberry' }), ''); // worked out in code
  assert.equal(recallWanted('what was my previous conversation?'), true);
  assert.equal(recallWanted('fix the login bug'), false);
  assert.equal(recallIsAnswer('what was my previous conversation?'), true);
  assert.equal(recallIsAnswer('what was my previous conversation and what did you say about the palette?'), false);
  const text = pagesText([{ url: 'https://a.org', ok: true, text: 'x'.repeat(20000) }, { url: 'https://b.org', ok: false, text: 'Error: 404' }]);
  assert.match(text, /^--- https:\/\/a\.org \(opened\) ---\nx+\n… \[page cut short\]\n\n--- https:\/\/b\.org \(FAILED\) ---\nError: 404$/);
});

test('calls in groups, skip notes, busy providers', () => {
  const calls = [{ name: 'read_file' }, { name: 'read_file' }, { name: 'write_file' }, { name: 'delegate_task' }, { name: 'delegate_task' }, { name: 'read_file' }];
  const safe = (c) => c.name === 'read_file';
  assert.equal(callGroup(calls, 0, safe).length, 2);
  assert.equal(callGroup(calls, 2, safe).length, 1);
  assert.equal(callGroup(calls, 3, safe).length, 2);
  assert.match(SKIP.denied('run_command'), /the user denied run_command earlier in this reply/);
  assert.equal(isBusyError({ status: 429, message: '' }), true);
  assert.equal(isBusyError({ message: 'model is overloaded' }), true);
  assert.equal(isBusyError({ message: 'ECONNRESET' }), false);
  assert.equal(busyWait({ retryAfter: 30000 }, 0), 30000);
  assert.equal(busyWait({}, 1), 10000);
  assert.equal(busyWait({}, 9), 120000);
});
