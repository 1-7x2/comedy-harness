// Roadmap item 83, small models finish the job: a turn that would end with something the user asked for missing (a
// test never written or run, changes never checked) is sent back once with that part named, then ends with the note
// the second time. Driven on the one turn loop (public/turnloop.js runTurnLoop) with a scripted stand-in model, the
// way scripts/checks/turnloop.test.mjs does: no surface, no provider, no network. Run: node --test scripts/checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTurnLoop, testAsked, testOf, testDone, finishGap, TEST_FILE_RE, TEST_RUN_RE } from '../../public/turnloop.js';
import { asksUser } from '../../public/steer.js';

const tcall = (name, args = {}) => ({ id: `${name}${Math.random()}`, name, args });

// A surface for the loop alone: replies come from a script, tools from a table, and every host call is written down.
function scripted(replies, { tools = ['read_file', 'write_file', 'edit_file', 'run_command'], results = {}, workCheck = async () => ({ leftovers: [], verify: null }), c = {}, aborted } = {}) {
  const ev = []; const log = []; let n = 0;
  const defs = tools.map((name) => ({ name }));
  const host = {
    ev, log,
    aborted: aborted || (() => false),
    ctx: (ts) => ({ mode: 'agent', helper: false, automation: false, folder: true, canTools: true, tools: ts.map((x) => x.name), weak: false, light: false, quiet: false, final: false, asked: 'fix the bug', ...c }),
    stepStart: async () => true,
    takeSteer: () => [],
    hasSteer: () => false,
    deliverSteer: () => {},
    tools: () => ({ tools: defs, later: [] }),
    stepNotes: async () => {},
    request: () => [],
    compact: async () => false,
    newReply: () => ({ content: '', toolCalls: [] }),
    replayId: () => '',
    stream: async (reply) => { const next = replies[n++]; if (next instanceof Error) throw next; Object.assign(reply, { content: '', toolCalls: [], ...next }); },
    isLocal: () => true,
    notice: () => {},
    waitNet: async () => {},
    pause: async () => {},
    busyBudget: () => 60000,
    modelKey: () => 'ollama:m',
    nextModel: async () => null,
    replyEnded: () => {},
    dropReply: (r) => ev.push(['drop', r.content]),
    leave: (r) => ev.push(['leave', r.content]),
    repair: () => {},
    activate: () => {},
    fixNames: (x) => x,
    evidence: () => '',
    redo: () => {},
    recallLatest: () => null,
    webOn: () => false,
    localNote: () => '',
    searched: () => false,
    lookup: async () => false,
    commitReply: (r) => ev.push(['reply', r.content, r.toolCalls.map((x) => x.name).join()]),
    statusOnly: () => {},
    nudge: (text, o = {}) => ev.push(['nudge', text, o.what || '']),
    appendNote: (r, note) => { r.content = `${r.content ? `${r.content}\n\n` : ''}${note}`; ev.push(['note', note]); },
    log: () => log,
    workspace: () => 'C:/w',
    shipInfo: async () => ({ platform: 'win32', files: [] }),
    workCheck,
    pageAddress: () => '',
    openTodos: () => [],
    readFile: async () => '',
    review: async () => ({ problems: false }),
    preview: async () => '',
    runHooks: async () => null,
    finishJob: async () => ev.push(['finish']),
    answered: () => false,
    parallelSafe: (tc) => tc.name === 'read_file',
    formTeam: () => {},
    readOnly: (name) => name === 'read_file',
    runTool: async (tc) => (results[tc.name] ? results[tc.name](tc) : { ok: true, output: tc.name === 'write_file' ? `Created ${tc.args?.path || 'file'}` : tc.name === 'edit_file' ? `Edited ${tc.args?.path || 'file'}: 1 change` : `${tc.name} ok` }),
    toolResult: (tc, r) => { log.push({ id: tc.id, name: tc.name, args: tc.args || {}, content: r.output, ok: r.ok !== false, ...(r.denied ? { denied: true } : {}) }); ev.push(['result', tc.name, r.ok !== false]); },
    afterGroup: () => {},
    stepLimit: (max) => ev.push(['limit', max]),
  };
  return host;
}
const turn = (asked, over = {}) => ({ maxSteps: 10, asked, askedPlain: asked, ...over });
const nudges = (host) => host.ev.filter((e) => e[0] === 'nudge');
const notes = (host) => host.ev.filter((e) => e[0] === 'note');

// (1) Code written but the asked-for test missing: sent back exactly once, with the missing part named.
test('a test the user asked for, never written or run: sent back exactly once with the missing part named', async () => {
  const asked = 'fix the parser and add a test for the parser';
  const host = scripted([
    { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Done. Fixed the parser.' },
    { toolCalls: [tcall('write_file', { path: 'parser.test.js' }), tcall('run_command', { command: 'node --test parser.test.js' })] },
    { content: 'Done. Added the test and it passes.' },
  ], { c: { asked }, results: { run_command: () => ({ ok: true, output: '# pass 1\n# fail 0 [exit code 0]' }) } });
  const t = turn(asked);
  const { done } = await runTurnLoop(host, t);
  assert.equal(done, true);
  assert.equal(t.sentBack, true);
  assert.equal(nudges(host).length, 1, 'exactly one send-back');
  assert.match(nudges(host)[0][1], /You were asked for a test of the parser/);
  assert.match(nudges(host)[0][1], /none was written or run/);
  assert.match(nudges(host)[0][1], /Write it now/);
  assert.equal(nudges(host)[0][2], 'sent back once: the test is missing');
  // The loop went on: the test was written and run, and the turn ended with the second answer, no note.
  assert.deepEqual(host.ev.filter((e) => e[0] === 'result').map((e) => e[1]), ['edit_file', 'write_file', 'run_command']);
  assert.equal(notes(host).length, 0);
  assert.equal(host.ev.filter((e) => e[0] === 'reply').at(-1)[1], 'Done. Added the test and it passes.');
});

// (2) Still missing after the send-back: the turn ends with the note, no loop.
test('still missing after the send-back: the turn ends with the note, no loop', async () => {
  const asked = 'fix the parser and add a test for the parser';
  const host = scripted([
    { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Done. Fixed the parser.' },
    { content: 'Done. It is fixed.' },
  ], { c: { asked } });
  const t = turn(asked);
  const { done } = await runTurnLoop(host, t);
  assert.equal(done, true);
  assert.equal(nudges(host).length, 1, 'sent back once, not again');
  assert.equal(notes(host).length, 1);
  assert.match(notes(host)[0][1], /Not finished: the test you asked for was not written or run\./);
  // Three model calls (edit, first stop, second stop): no fourth pass.
  assert.equal(host.ev.filter((e) => e[0] === 'reply').length, 3);
});

// (3) Nothing asked was missing: no send-back.
test('nothing asked was missing: no send-back', async () => {
  // No test asked for, and the work was run.
  const a = scripted([
    { toolCalls: [tcall('edit_file', { path: 'app.js', old_string: 'a', new_string: 'b' }), tcall('run_command', { command: 'node app.js' })] },
    { content: 'Done. Fixed the bug.' },
  ], { c: { asked: 'fix the bug' }, results: { run_command: () => ({ ok: true, output: 'works [exit code 0]' }) } });
  const ra = await runTurnLoop(a, turn('fix the bug'));
  assert.equal(ra.done, true);
  assert.equal(nudges(a).length, 0);
  assert.equal(notes(a).length, 0);
  // A test asked for, and it was written and run.
  const b = scripted([
    { toolCalls: [tcall('write_file', { path: 'parser.test.js' }), tcall('run_command', { command: 'node --test parser.test.js' })] },
    { content: 'Done. Added the test.' },
  ], { c: { asked: 'add a test for the parser' }, results: { run_command: () => ({ ok: true, output: '# pass 1 [exit code 0]' }) } });
  const rb = await runTurnLoop(b, turn('add a test for the parser'));
  assert.equal(rb.done, true);
  assert.equal(nudges(b).length, 0);
  assert.equal(notes(b).length, 0);
});

// (4) Stop, Chat mode, a question to the user: no send-back.
test('Stop pressed: no send-back', async () => {
  let stopped = false;
  const asked = 'fix the parser and add a test for the parser';
  const host = scripted([
    { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Done. Fixed the parser.' },
  ], { c: { asked }, aborted: () => stopped });
  const commit = host.commitReply;
  host.commitReply = (r) => { commit(r); if (r.content === 'Done. Fixed the parser.') stopped = true; }; // Stop pressed while the last reply was written
  const { done } = await runTurnLoop(host, turn(asked));
  assert.equal(done, true);
  assert.equal(nudges(host).length, 0);
  assert.equal(notes(host).length, 0);
});

test('Chat and Plan mode: no send-back', async () => {
  for (const mode of ['chat', 'plan']) {
    const asked = 'fix the parser and add a test for the parser';
    const host = scripted([
      { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' })] },
      { content: 'Done. Fixed the parser.' },
    ], { c: { asked, mode } });
    const { done } = await runTurnLoop(host, turn(asked));
    assert.equal(done, true);
    assert.equal(nudges(host).length, 0, mode);
  }
});

test('a question to the user: no send-back', async () => {
  const asked = 'fix the parser and add a test for the parser';
  const host = scripted([
    { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Fixed the parser. Would you like me to add a test too?' },
  ], { c: { asked } });
  const { done } = await runTurnLoop(host, turn(asked));
  assert.equal(done, true);
  assert.equal(nudges(host).length, 0);
});

// An errored reply or a denied approval at the end: no send-back either.
test('an error or a denied approval: no send-back', async () => {
  const asked = 'fix the parser and add a test for the parser';
  const err = scripted([
    { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Done. Fixed the parser.', error: 'the model failed' },
  ], { c: { asked } });
  await runTurnLoop(err, turn(asked, { nudges: 6 })); // (the steering nudges used up: only the finish check could speak)
  assert.equal(nudges(err).length, 0);
  const denied = scripted([
    { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' }), tcall('run_command', { command: 'npm test' })] },
    { content: 'Done. Fixed the parser.' },
  ], { c: { asked }, results: { run_command: () => ({ ok: false, denied: true, output: 'Denied by user.' }) } });
  await runTurnLoop(denied, turn(asked, { nudges: 6 }));
  assert.equal(nudges(denied).length, 0);
});

// Once per user message: a fresh turn sends back again (the budget lives on the turn, not the chat).
test('once per user message: the next turn sends back again', async () => {
  const asked = 'fix the parser and add a test for the parser';
  const replies = () => [
    { toolCalls: [tcall('edit_file', { path: 'parser.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Done. Fixed the parser.' },
    { content: 'Done. It is fixed.' },
  ];
  const first = scripted(replies(), { c: { asked } });
  await runTurnLoop(first, turn(asked));
  assert.equal(nudges(first).length, 1);
  const second = scripted(replies(), { c: { asked } });
  await runTurnLoop(second, turn(asked));
  assert.equal(nudges(second).length, 1, 'a new user message gets its own send-back');
});

// The changes were never run (no test asked for): the send-back names the run that is missing, then the note.
test('changes never run: sent back once to run them, then the note', async () => {
  const host = scripted([
    { toolCalls: [tcall('edit_file', { path: 'app.js', old_string: 'a', new_string: 'b' })] },
    { content: 'Done. Changed app.js.' },
    { content: 'Done. It is changed.' },
  ], { c: { asked: 'fix the bug' }, workCheck: async () => ({ leftovers: [], verify: 'node app.js' }) });
  const t = turn('fix the bug', { nudges: 6 }); // the steering nudges are used up: only the finish check speaks
  const { done } = await runTurnLoop(host, t);
  assert.equal(done, true);
  assert.equal(nudges(host).length, 1);
  assert.match(nudges(host)[0][1], /have not run anything since/);
  assert.match(nudges(host)[0][1], /node app\.js/);
  assert.equal(nudges(host)[0][2], 'sent back once: the changes were never run');
  assert.equal(notes(host).length, 1);
  assert.match(notes(host)[0][1], /Not checked: the changes were not run/);
});

// ---------------------------------------------------------------- the pieces, on their own
test('testAsked: a test asked for, not a question about one or a refusal', () => {
  for (const yes of ['add a test for the parser', 'write tests', 'with tests', 'test it', 'unit tests for X', 'run the tests', 'fix it and test it', 'include a test', 'test the lexer']) assert.equal(testAsked(yes), true, yes);
  for (const no of ['fix the bug', 'what does this test do?', 'no tests needed', 'without tests', "don't write tests", 'the test failed', 'skip the tests', '']) assert.equal(testAsked(no), false, no);
});

test('testOf: what the test is for, when the request names it', () => {
  assert.equal(testOf('add a test for the parser'), 'the parser');
  assert.equal(testOf('test the lexer'), 'lexer');
  assert.equal(testOf('add a test for it'), '');
  assert.equal(testOf('fix the bug'), '');
});

test('testDone: a test file written or a test run counts, other work does not', () => {
  const call = (name, args, content = 'ok', ok = true) => ({ name, args, content, ok });
  assert.equal(testDone([call('write_file', { path: 'parser.test.js' }, 'Created parser.test.js')]), true);
  assert.equal(testDone([call('edit_file', { path: 'tests/test_parser.py' }, 'Edited')]), true);
  assert.equal(testDone([call('run_command', { command: 'npm test' }, '# pass 1 [exit code 0]')]), true);
  assert.equal(testDone([call('run_command', { command: 'node app.js' }, 'works [exit code 0]')]), false);
  assert.equal(testDone([call('edit_file', { path: 'app.js' }, 'Edited')]), false);
  assert.equal(testDone([call('run_command', { command: 'node x.js' }, '# pass 2\n# fail 0')]), true); // output with test counts
  assert.equal(testDone([call('write_file', { path: 'parser.test.js' }, 'Error: denied', false)]), false); // a failed write is not a test written
  assert.equal(TEST_FILE_RE.test('src/__tests__/a.js'), true);
  assert.equal(TEST_RUN_RE.test('pytest -q'), true);
});

test('asksUser and finishGap: a question is a real stop, Chat mode has no gap', async () => {
  assert.equal(asksUser('Done. Would you like me to go on?'), true);
  assert.equal(asksUser('Done. It works.'), false);
  const job = { mode: 'agent', automation: false, canTools: true, asked: 'add a test for the parser' };
  const gap = await finishGap(job, [{ name: 'edit_file', args: { path: 'app.js' }, content: 'Edited', ok: true }], async () => ({ leftovers: [], verify: null }));
  assert.match(gap.nudge, /a test of the parser/);
  assert.equal(await finishGap({ ...job, mode: 'chat' }, [], async () => ({})), null);
});
