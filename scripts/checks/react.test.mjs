// ReAct for every model (public/react.js): the JSON decision parser, the trace built from a chat's own messages
// (app shape and CLI wire shape), its summary / rendering / JSONL, the cheap critic's limits, the forced final
// answer on a stub host, and an end-to-end terminal run against a stand-in Ollama whose model has no "tools"
// capability (the write must really happen) beside one with native tools (nothing changed there).
// Run: node --test scripts/checks/react.test.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  REACT_TOOLS, REACT_RULE, REACT_RULE_LEAN, FORCED_FINAL_NOTE, STUCK_FINAL_NOTE, repeatsAtEnd, refusedSinceChange, reactTools, REACT_FINAL_FORM, finalFacts,
  traceOf, traceSummary, renderTrace, traceJsonl, wireToApp,
  reactSystem, reactMessages, parseReact, reactStreamView, toolSignature, reflectNote, logEvents,
} from '../../public/react.js';
import { steerNote } from '../../public/steering.js';
import { runTurnLoop } from '../../public/turnloop.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---------------------------------------------------------------- the parser (20 shapes, broken ones included)
const names = ['read_file', 'write_file', 'run_command'];
test('parseReact: clean decisions, fences, prose, missing thought, first object wins', () => {
  const a = parseReact('{"thought":"t","action":{"tool":"read_file","args":{"path":"a"}}}', names);
  assert.equal(a.thought, 't'); assert.equal(a.final, null);
  assert.deepEqual(a.calls, [{ name: 'read_file', args: { path: 'a' } }]);
  const f = parseReact('{"thought":"t","final":"ans"}', names);
  assert.equal(f.final, 'ans'); assert.deepEqual(f.calls, []);
  const fenced = parseReact('```json\n{"action":{"tool":"read_file","args":{"path":"a"}}}\n```', names);
  assert.equal(fenced.calls[0].name, 'read_file');
  const prose = parseReact('Sure!\n{"action":{"tool":"read_file","args":{"path":"a"}}}\nHope that helps', names);
  assert.equal(prose.calls[0].name, 'read_file');
  const noThought = parseReact('{"action":{"tool":"read_file","args":{}}}', names);
  assert.equal(noThought.thought, ''); assert.equal(noThought.calls[0].name, 'read_file');
  const two = parseReact('{"action":{"tool":"read_file","args":{"path":"a"}}} {"action":{"tool":"write_file","args":{"path":"b"}}}', names);
  assert.equal(two.calls[0].name, 'read_file'); // the first wins
});

test('parseReact: the classic lines, an invented Observation, shorthand and string args', () => {
  const classic = parseReact('Thought: t\nAction: read_file\nAction Input: {"path":"a"}', names);
  assert.equal(classic.thought, 't'); assert.deepEqual(classic.calls, [{ name: 'read_file', args: { path: 'a' } }]);
  const fa = parseReact('Thought: t\nFinal Answer: the ans', names);
  assert.equal(fa.final, 'the ans'); assert.equal(fa.thought, 't');
  const obs = parseReact('{"action":{"tool":"read_file","args":{}}}\nObservation: fake result', names);
  assert.equal(obs.calls[0].name, 'read_file'); // cut at the invented observation
  const obsClassic = parseReact('Thought: t\nAction: read_file\nAction Input: {"path":"a"}\nObservation: fake', names);
  assert.equal(obsClassic.calls[0].name, 'read_file');
  const short = parseReact('{"tool":"read_file","args":{"path":"a"}}', names);
  assert.equal(short.calls[0].name, 'read_file');
  const strArgs = parseReact('{"action":{"tool":"read_file","args":"{\\"path\\":\\"a\\"}"}}', names);
  assert.deepEqual(strArgs.calls[0].args, { path: 'a' });
});

test('parseReact: repaired JSON, single quotes, trailing commas, and the broken ones', () => {
  const unclosed = parseReact('{"thought":"t","action":{"tool":"read_file","args":{"path":"a"', names);
  assert.equal(unclosed.calls?.[0]?.name, 'read_file'); // the repair closes it
  const single = parseReact("{'thought':'t','action':{'tool':'read_file','args':{'path':'a'}}}", names);
  assert.equal(single.calls[0].name, 'read_file');
  const comma = parseReact('{"thought":"t","action":{"tool":"read_file","args":{"path":"a",},},}', names);
  assert.equal(comma.calls[0].name, 'read_file');
  assert.ok(parseReact('{"action":{"tool":"nope","args":{}}}', names).problem); // unknown tool
  assert.ok(parseReact('', names).problem); // empty
  assert.ok(parseReact('{"thought":"just thinking"}', names).problem); // no action or final
  assert.ok(parseReact('{"action": broken', names).problem); // unreadable
  const plain = parseReact('The answer is 42.', names);
  assert.equal(plain.final, 'The answer is 42.'); assert.deepEqual(plain.calls, []);
  const noNames = parseReact('{"action":{"tool":"anything","args":{}}}', []);
  assert.equal(noNames.calls[0].name, 'anything'); // no catalog to check against
});

// ---------------------------------------------------------------- the trace from saved messages
const appMsgs = () => [
  { id: 'u1', role: 'user', content: 'do it', ts: 100 },
  { id: 'a1', role: 'assistant', content: '', reasoning: 'I will read the file.', toolCalls: [{ id: 'c1', name: 'read_file', args: { path: 'a.js' } }], ts: 110, ms: 50 },
  { id: 't1', role: 'tool', toolCallId: 'c1', toolName: 'read_file', content: 'line1\nline2', ok: true, ts: 120, ms: 5 },
  { id: 'n1', role: 'assistant', content: '', reasoning: '', toolCalls: [{ id: 'nc', name: 'list_dir', args: { path: '.' }, harness: true }], nudge: true, ts: 125 },
  { id: 'nt', role: 'tool', toolCallId: 'nc', toolName: 'list_dir', content: 'SYSTEM: a check', ok: true, ts: 126 },
  { id: 'a2', role: 'assistant', content: 'Done.', reasoning: '', toolCalls: [], ts: 130, ms: 30 },
];
test('traceOf: app-shaped messages become think / act / observe / note / final, with durations', () => {
  const ev = traceOf(appMsgs());
  assert.deepEqual(ev.map((e) => e.kind), ['thought', 'action', 'observation', 'note', 'final']);
  assert.equal(ev[0].step, 1); assert.equal(ev[0].ms, 50); assert.match(ev[0].text, /read the file/);
  assert.equal(ev[1].tool, 'read_file'); assert.deepEqual(ev[1].args, { path: 'a.js' });
  assert.equal(ev[2].text, 'line1'); assert.equal(ev[2].ok, true); assert.equal(ev[2].ms, 5); // first line only
  assert.equal(ev[3].auto, true); assert.match(ev[3].text, /a check/); // the harness nudge
  assert.equal(ev[4].kind, 'final'); assert.equal(ev[4].step, 2); assert.equal(ev[4].text, 'Done.'); assert.equal(ev[4].ms, 30);
  assert.deepEqual(ev.map((e) => e.seq), [1, 2, 3, 4, 5]);
  const s = traceSummary(ev);
  assert.equal(s.steps, 2); assert.equal(s.actions, 1); assert.equal(s.failed, 0); assert.equal(s.ms, 85); assert.equal(s.status, 'finished');
});

test('traceOf: what the user sent while it worked is a line of theirs, once; the harness note that carried it is not a second one', () => {
  const ev = traceOf([
    { role: 'user', content: 'x', ts: 1 },
    { role: 'assistant', content: 'Waiting.', toolCalls: [{ id: 'c1', name: 'sleep_timer', args: { seconds: 60 } }], ts: 2 },
    { role: 'tool', toolCallId: 'c1', toolName: 'sleep_timer', content: 'The user wrote a message after 5s.', ok: true, ts: 3 },
    { role: 'event', kind: 'steer', steer: 'steer', content: 'is it done yet?', ts: 4 },
    { role: 'assistant', content: '', nudge: true, toolCalls: [{ id: 'n1', name: 'list_dir', args: {}, harness: true }], ts: 5 },
    { role: 'tool', toolCallId: 'n1', toolName: 'list_dir', content: '[Mid-turn steering from the user: follow this from your next step on]: is it done yet?', ok: true, ts: 6 },
    { role: 'assistant', content: 'Yes.', toolCalls: [], ts: 7 },
  ]);
  assert.deepEqual(ev.map((e) => e.kind), ['thought', 'action', 'observation', 'user', 'final']);
  assert.equal(ev[3].text, 'is it done yet?');
  assert.match(renderTrace(ev), /you\s+│ is it done yet\?/);
});

test('parseReact: another harness\'s tool name is fine, a name nobody knows still comes through with the problem', () => {
  assert.equal(parseReact('{"thought":"t","action":{"tool":"bash","args":{"command":"ls"}}}', ['run_command']).problem, undefined);
  const d = parseReact('{"thought":"t","action":{"tool":"teleport","args":{}}}', ['run_command']);
  assert.match(d.problem, /teleport/); assert.equal(d.calls[0].name, 'teleport', 'after one repair the call goes through and its error is the result');
});

test('traceOf: a failed, a denied and a skipped observation say so; a forced final is out of steps', () => {
  const ev = traceOf([
    { role: 'user', content: 'x', ts: 1 },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'run_command', args: { command: 'x' } }], ts: 2 },
    { role: 'tool', toolCallId: 'c1', toolName: 'run_command', content: 'Error: boom', ok: false, ts: 3 },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c2', name: 'write_file', args: { path: 'a' } }], ts: 4 },
    { role: 'tool', toolCallId: 'c2', toolName: 'write_file', content: 'Denied by user.', ok: false, ts: 5 },
    { role: 'assistant', content: 'What I have.', toolCalls: [], forcedFinal: true, ts: 6 },
  ]);
  assert.equal(ev.filter((e) => e.kind === 'observation' && e.ok === false).length, 2);
  const s = traceSummary(ev);
  assert.equal(s.failed, 2); assert.equal(s.status, 'out of steps');
  assert.equal(ev.find((e) => e.kind === 'final').forced, true);
});

test('traceOf: CLI wire shape (tool_call_id and Ollama tool_name), ok read from the result words', () => {
  const wire = [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'do it' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', function: { name: 'read_file', arguments: '{"path":"a.js"}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'line1\nline2' },
    { role: 'assistant', content: 'Done.' },
  ];
  const ev = traceOf(wire);
  assert.deepEqual(ev.map((e) => e.kind), ['action', 'observation', 'final']);
  assert.equal(ev[0].tool, 'read_file'); assert.deepEqual(ev[0].args, { path: 'a.js' });
  assert.equal(ev[1].ok, true); assert.equal(ev[1].text, 'line1');
  const ollama = traceOf([
    { role: 'user', content: 'x' },
    { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'a.js' } } }] },
    { role: 'tool', tool_name: 'read_file', content: 'Error: nope' },
  ]);
  assert.equal(ollama[1].tool, 'read_file'); assert.equal(ollama[1].ok, false);
  // the adapter attaches the durations and ok the CLI keeps off the wire
  const meta = new Map();
  const toolMsg = { role: 'tool', tool_call_id: 'c1', content: 'line1' };
  meta.set(toolMsg, { name: 'read_file', args: { path: 'a.js' }, ok: true, ms: 7 });
  const adapted = wireToApp([{ role: 'assistant', content: '', tool_calls: [{ id: 'c1', function: { name: 'read_file', arguments: '{}' } }] }, toolMsg], (m) => meta.get(m) || null);
  assert.equal(adapted[1].ms, 7); assert.equal(adapted[1].toolName, 'read_file');
});

test('traceSummary: running when a call has no result, error, stopped', () => {
  assert.equal(traceSummary([{ kind: 'action', step: 1, tool: 'x' }]).status, 'running');
  assert.equal(traceSummary([{ kind: 'error', step: 1, text: 'e' }]).status, 'error');
  assert.equal(traceSummary([{ kind: 'action', step: 1, tool: 'x' }, { kind: 'observation', step: 1, tool: 'x', ok: true }]).status, 'stopped');
  assert.equal(traceSummary([]).status, 'stopped');
});

test('renderTrace: the readable lines, the summary, ANSI only when asked', () => {
  const ev = traceOf(appMsgs());
  const plain = renderTrace(ev, { color: false, width: 80 });
  assert.match(plain, /── step 1 ─+/);
  assert.match(plain, /think │ /); assert.match(plain, /act   │ read_file/); assert.match(plain, /obs   │ line1/);
  assert.match(plain, /DONE  │ Done\./); assert.match(plain, /status=finished  steps=2/);
  assert.ok(!plain.includes('\x1b'));
  const colored = renderTrace(ev, { color: true });
  assert.ok(colored.includes('\x1b['));
});

test('traceJsonl: the task and meta first, then one event per line', () => {
  const ev = traceOf(appMsgs());
  const jsonl = traceJsonl('do it', ev, { model: 'ollama:m', mode: 'agent' });
  const lines = jsonl.trim().split('\n');
  assert.equal(lines.length, ev.length + 1);
  const head = JSON.parse(lines[0]);
  assert.equal(head.type, 'trace'); assert.equal(head.task, 'do it'); assert.equal(head.model, 'ollama:m');
  assert.deepEqual(JSON.parse(lines[1]), ev[0]);
  assert.ok(jsonl.endsWith('\n'));
});

// ---------------------------------------------------------------- the protocol helpers
test('reactSystem and toolSignature: one-line signatures from the schemas, the decision format and rules', () => {
  const tools = [{ name: 'read_file', description: 'Read a text file with line numbers', parameters: { type: 'object', properties: { path: { type: 'string' }, limit: { type: 'integer' } }, required: ['path'] } }];
  assert.equal(toolSignature(tools[0]), 'read_file(path: string, limit?: integer) — Read a text file with line numbers');
  const sys = reactSystem(tools);
  assert.match(sys, /read_file\(path: string, limit\?: integer\)/);
  assert.match(sys, /"action": \{"tool": "name"/); assert.match(sys, /one action per reply/i);
  assert.match(sys, /Never write an Observation yourself/i);
  assert.ok(REACT_RULE.length > 0 && REACT_RULE_LEAN.length > 0 && REACT_RULE_LEAN.length < REACT_RULE.length);
  assert.ok(REACT_TOOLS.includes('write_file') && !REACT_TOOLS.includes('find_tool'));
});

test('reactMessages: no role "tool" and no tools array; calls and results become plain text', () => {
  const out = reactMessages([
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'do it' },
    { role: 'assistant', content: '', reasoning: 'thinking', tool_calls: [{ id: 'c1', function: { name: 'read_file', arguments: '{"path":"a"}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'the result' },
    { role: 'assistant', content: 'Done.' },
  ]);
  assert.ok(!out.some((m) => m.role === 'tool'));
  assert.equal(out[2].role, 'assistant');
  assert.match(out[2].content, /Thought: thinking/); assert.match(out[2].content, /Action: read_file/); assert.match(out[2].content, /Action Input: \{"path":"a"\}/);
  assert.equal(out[3].role, 'user'); assert.match(out[3].content, /^Observation: the result/);
  assert.equal(out[4].content, 'Done.');
});

test('reactStreamView: the thought while it streams, the final once it appears, never raw JSON', () => {
  assert.deepEqual(reactStreamView('{"thought": "Reading the file'), { thought: 'Reading the file', final: '' });
  assert.deepEqual(reactStreamView('{"thought":"x","final":"the answer'), { thought: 'x', final: 'the answer' });
  assert.deepEqual(reactStreamView('plain answer'), { thought: '', final: 'plain answer' });
  assert.deepEqual(reactStreamView('{"action":'), { thought: '', final: '' }); // a decision forming: nothing to show yet
});

// ---------------------------------------------------------------- the cheap critic
const act = (tool, args = {}) => ({ kind: 'action', tool, args });
const obs = (tool, ok = true) => ({ kind: 'observation', tool, ok, text: 'x' });
test('reflectNote: the two failures, the same tool again, many reads with no change', () => {
  const fails = [act('run_command'), obs('run_command', false), act('run_command'), obs('run_command', false)];
  assert.match(reflectNote(fails, { step: 10, asked: 'x' }), /last two tool calls both failed/);
  const same = [act('read_file'), obs('read_file'), act('read_file'), obs('read_file'), act('read_file'), obs('read_file'), act('read_file'), obs('read_file')];
  assert.match(reflectNote(same, { step: 10, asked: 'x' }), /read_file 4 times in a row/);
  const reads = ['read_file', 'list_dir', 'search_files', 'read_file', 'list_dir', 'search_files'].flatMap((n) => [act(n), obs(n)]);
  assert.match(reflectNote(reads, { step: 10, asked: 'fix the bug' }), /read many files but changed none/);
  assert.equal(reflectNote(reads, { step: 10, asked: 'what is in these files?' }), ''); // no change asked for
});

test('reflectNote: at most 3 times a turn, at least 6 steps apart', () => {
  const fails = [act('run_command'), obs('run_command', false), act('run_command'), obs('run_command', false)];
  const st = { step: 10, asked: 'x' };
  assert.ok(reflectNote(fails, st)); assert.equal(st.reflectCount, 1); assert.equal(st.lastReflectStep, 10);
  st.step = 12; assert.equal(reflectNote(fails, st), ''); // too soon
  st.step = 16; assert.ok(reflectNote(fails, st)); assert.equal(st.reflectCount, 2);
  st.step = 22; assert.ok(reflectNote(fails, st)); assert.equal(st.reflectCount, 3);
  st.step = 28; assert.equal(reflectNote(fails, st), ''); // used up
  assert.equal(reflectNote([], { step: 40, asked: 'x' }), ''); // nothing happened
});

test('logEvents: the turn log as action / observation pairs, harness and pending left out', () => {
  const ev = logEvents([{ name: 'read_file', args: { path: 'a' }, content: 'x', ok: true }, { name: 'list_dir', harness: true, content: 'note', ok: true }, { name: 'delegate_task', pending: true }]);
  assert.deepEqual(ev.map((e) => e.kind), ['action', 'observation']);
  assert.equal(ev[0].tool, 'read_file');
});

// ---------------------------------------------------------------- the forced final answer (a stub host)
function stubHost(replies, { aborted = false } = {}) {
  const ev = []; const log = []; let n = 0;
  const host = {
    ev, log,
    aborted: () => aborted,
    ctx: () => ({ mode: 'agent', helper: false, automation: true, folder: true, canTools: true, tools: ['read_file', 'write_file'], weak: false, light: false, quiet: false, final: false, asked: 'x' }),
    stepStart: async () => true,
    takeSteer: () => [], hasSteer: () => false, deliverSteer: () => {},
    tools: () => ({ tools: [{ name: 'read_file' }, { name: 'write_file' }], later: [] }),
    stepNotes: async () => {},
    request: () => [{ role: 'user', content: 'x' }],
    compact: async () => false,
    newReply: () => ({ content: '', reasoning: '', toolCalls: [] }),
    replayId: () => '',
    stream: async (reply, req, { tools }) => { const next = replies[n++]; ev.push(['stream', tools.length, req.at(-1)?.content]); Object.assign(reply, { content: '', toolCalls: [], ...next }); },
    isLocal: () => true, notice: () => {}, waitNet: async () => {}, pause: async () => {},
    busyBudget: () => 60000, modelKey: () => 'm', nextModel: async () => null,
    replyEnded: () => {}, dropReply: () => {}, leave: () => {}, repair: () => {},
    activate: () => {}, fixNames: (x) => x, evidence: () => '', redo: () => {},
    recallLatest: () => null, webOn: () => false, localNote: () => '', searched: () => false, lookup: async () => false,
    commitReply: (r) => ev.push(['reply', r.content, r.forcedFinal === true]),
    statusOnly: () => {}, nudge: (t) => ev.push(['nudge', t.slice(0, 40)]),
    appendNote: (r, note) => { r.content += note; },
    log: () => log, workspace: () => 'C:/w', shipInfo: async () => ({ platform: 'win32', files: [] }),
    workCheck: async () => ({ leftovers: [], verify: null }), pageAddress: () => '',
    openTodos: () => [], readFile: async () => '', review: async () => ({ problems: false }),
    preview: async () => '', runHooks: async () => null, finishJob: async (r) => ev.push(['finish', r.content]),
    answered: () => false, parallelSafe: () => false, formTeam: () => {}, readOnly: () => false,
    runTool: async () => ({ ok: true, output: 'ok' }),
    toolResult: (tc, r) => log.push({ id: tc.id, name: tc.name, args: tc.args, content: r.output, ok: r.ok !== false }),
    afterGroup: () => {}, stepLimit: (max) => ev.push(['limit', max]),
  };
  return host;
}
const tcall = (name, args = {}) => ({ id: `${name}${Math.random()}`, name, args });

test('the forced final: one last call without tools when the budget runs out, marked forcedFinal', async () => {
  const host = stubHost([
    { toolCalls: [tcall('read_file', { path: 'a' })] },
    { toolCalls: [tcall('read_file', { path: 'b' })] },
    { content: 'The answer from what I have; the rest is not done.' },
  ]);
  const { done } = await runTurnLoop(host, { maxSteps: 2, asked: 'x', askedPlain: 'x', automation: true });
  assert.equal(done, true);
  const streams = host.ev.filter((e) => e[0] === 'stream');
  assert.equal(streams.length, 3);
  assert.deepEqual(streams[2], ['stream', 0, FORCED_FINAL_NOTE]); // no tools, the budget note
  const reply = host.ev.filter((e) => e[0] === 'reply').at(-1);
  assert.equal(reply[1], 'The answer from what I have; the rest is not done.'); assert.equal(reply[2], true);
  assert.deepEqual(host.ev.at(-1), ['limit', 2]);
});

test('the forced final: not when aborted, and an empty last call still ends the turn', async () => {
  const stopped = stubHost([], { aborted: true });
  await runTurnLoop(stopped, { maxSteps: 2, asked: 'x', askedPlain: 'x' });
  assert.ok(!stopped.ev.some((e) => e[0] === 'stream' || e[0] === 'reply'));
  const empty = stubHost([{ toolCalls: [tcall('read_file')] }, { toolCalls: [tcall('read_file')] }]); // no third reply: the forced call comes back empty
  const { done } = await runTurnLoop(empty, { maxSteps: 2, asked: 'x', askedPlain: 'x', automation: true });
  assert.equal(done, false);
  assert.deepEqual(empty.ev.at(-1), ['limit', 2]);
});

// ---------------------------------------------------------------- end-to-end CLI against a stand-in Ollama
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-react-'));
const closers = [];
const children = [];
// The temp folder is left for the OS to clean: a file-writing turn makes a shadow Git repo whose daemon can hold
// handles on Windows, and a synchronous rmSync would block on them (the run itself is done and verified).
after(() => { for (const c of children) { try { c.kill(); } catch { /* gone */ } } for (const c of closers) { try { c(); } catch { /* gone */ } } });
async function stand(handler) {
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => handler(req, res, b)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  srv.unref(); // the stand-in must not hold the test process open once the runs are done
  closers.push(() => { srv.closeAllConnections(); srv.close(); });
  return `http://127.0.0.1:${srv.address().port}`;
}
const send = (res, code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
const ndjson = (res, content, extra = {}) => {
  res.writeHead(200, { 'content-type': 'application/x-ndjson' });
  res.end(`${JSON.stringify({ message: { role: 'assistant', content, ...extra }, done: false })}\n${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 3, eval_count: 4 })}\n`);
};
// no-tools:7b has no "tools" capability (the JSON protocol); has-tools:7b has it (native calling, unchanged).
const seen = { react: [], native: [] };
const calls = { 'no-tools:7b': 0, 'has-tools:7b': 0 };
const ollama = await stand((req, res, body) => {
  if (req.url === '/api/tags') return send(res, 200, { models: [{ name: 'no-tools:7b' }, { name: 'has-tools:7b' }] });
  if (req.url === '/api/version') return send(res, 200, { version: '0.0.0' });
  if (req.url === '/api/show') { const p = JSON.parse(body); return send(res, 200, { capabilities: p.model === 'no-tools:7b' ? ['completion'] : ['completion', 'tools'] }); }
  if (req.url !== '/api/chat') return send(res, 404, { error: 'no' });
  const p = JSON.parse(body);
  const n = (calls[p.model] = (calls[p.model] || 0) + 1);
  if (p.model === 'no-tools:7b') {
    seen.react.push(p);
    const content = n === 1
      ? JSON.stringify({ thought: 'I need to create the file the user asked for.', action: { tool: 'write_file', args: { path: 'hello.txt', content: 'hi' } } })
      : JSON.stringify({ thought: 'The file was created.', final: 'Created hello.txt with hi.' });
    return ndjson(res, content);
  }
  seen.native.push(p);
  if (n === 1) return ndjson(res, '', { tool_calls: [{ function: { name: 'write_file', arguments: { path: 'native.txt', content: 'yo' } } }] });
  return ndjson(res, 'Created native.txt with yo.');
});

async function run(name, modelRef, extraArgs = []) {
  const dir = path.join(tmp, name); const home = path.join(dir, 'home'); const data = path.join(dir, 'data'); const ws = path.join(dir, 'ws');
  for (const d of [home, data, ws]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: ollama, projectsSeeded: true, obsidianVault: '', localEngineScan: false }));
  const env = { ...process.env, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_PORT: '7782', COMEDY_OUTPUT_DIR: path.join(dir, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(dir, 'appdata'), COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0' };
  // The child's output goes to files, not pipes: a pipe the CLI's own subprocesses inherit can hold this test
  // process open on Windows after the run is done. Files leave no handle behind.
  const outFile = path.join(dir, 'stdout.log'); const errFile = path.join(dir, 'stderr.log');
  const outFd = fs.openSync(outFile, 'w'); const errFd = fs.openSync(errFile, 'w');
  await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', 'Write a file hello.txt containing hi', '--model', modelRef, '--perm', 'turbo', '--automation', 'react-test', '--max-turns', '5', '--no-save', '--output-format', 'json', '-C', ws, ...extraArgs], { cwd: ROOT, env, windowsHide: true, stdio: ['ignore', outFd, errFd] });
    children.push(child);
    const t = setTimeout(() => { try { child.kill(); } catch { /* gone */ } resolve(); }, 90000);
    child.on('exit', () => { clearTimeout(t); resolve(); });
  });
  fs.closeSync(outFd); fs.closeSync(errFd);
  const text = fs.readFileSync(outFile, 'utf8'); const err = fs.readFileSync(errFile, 'utf8');
  const line = text.trim().split('\n').reverse().find((l) => l.startsWith('{"type":"result"'));
  assert.ok(line, `${modelRef}: the run finished\n${text.slice(-800)}\n${err.slice(-2000)}`);
  const result = JSON.parse(line);
  assert.equal(result.is_error, false, `${modelRef}: ${result.error || ''}\n${err.slice(-2000)}`);
  return { result, ws, dir };
}

test('e2e: a model with no "tools" capability solves a file task through the JSON protocol (the write really happens)', { timeout: 120000 }, async () => {
  const { ws } = await run('react', 'ollama:no-tools:7b', ['--trace', 'trace.jsonl']);
  assert.equal(fs.readFileSync(path.join(ws, 'hello.txt'), 'utf8'), 'hi'); // the write really happened
  assert.ok(seen.react.length >= 2);
  assert.ok(!seen.react[0].tools, 'a ReAct model gets no tools array on the wire');
  assert.ok(!seen.react.some((p) => p.messages.some((m) => m.role === 'tool')), 'no role "tool" messages for a ReAct model');
  assert.match(seen.react[0].messages[0].content, /one JSON decision/); // the protocol is in the system message
  assert.ok(seen.react[1].messages.some((m) => m.role === 'user' && /^Observation:/.test(String(m.content))), 'the result comes back as an Observation');
  const traceFile = path.join(ws, 'trace.jsonl');
  assert.ok(fs.existsSync(traceFile), '--trace wrote the JSONL into the working folder');
  const lines = fs.readFileSync(traceFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines[0].type, 'trace'); assert.match(lines[0].task, /hello\.txt/);
  assert.ok(lines.some((e) => e.kind === 'thought')); // the ReAct thought is kept off the wire and read back into the trace
  assert.ok(lines.some((e) => e.kind === 'action' && e.tool === 'write_file'));
  assert.ok(lines.some((e) => e.kind === 'observation' && e.tool === 'write_file'));
  assert.ok(lines.some((e) => e.kind === 'final'));
});

test('e2e: a model with native tools is unchanged (tools array, role "tool", the write happens)', { timeout: 120000 }, async () => {
  const { ws } = await run('native', 'ollama:has-tools:7b');
  assert.equal(fs.readFileSync(path.join(ws, 'native.txt'), 'utf8'), 'yo');
  assert.ok(seen.native.length >= 2);
  assert.ok(Array.isArray(seen.native[0].tools) && seen.native[0].tools.length, 'a native model still gets its tools array');
  assert.ok(seen.native[1].messages.some((m) => m.role === 'tool'), 'the result goes back as a role "tool" message');
});

test('trace, CLI: the harness\'s own notes and what the user wrote meanwhile are steps of the turn, not its start', () => {
  const call = (id, name) => ({ role: 'assistant', content: '', tool_calls: [{ id, function: { name, arguments: '{}' } }] });
  const msgs = [
    { role: 'system', content: 's' }, { role: 'user', content: 'an earlier question' }, { role: 'assistant', content: 'an earlier answer' },
    { role: 'user', content: 'add multiply' },
    call('c1', 'edit_file'), { role: 'tool', tool_call_id: 'c1', content: 'Edited sum.js' },
    { role: 'assistant', content: 'Done.' },
    { role: 'user', content: 'You changed sum.js but have not run anything since.', harness: true },
    call('c2', 'run_command'), { role: 'tool', tool_call_id: 'c2', content: 'exit code 0' },
    { role: 'user', content: steerNote(['also subtract']) },
    { role: 'assistant', content: 'Both are in and the tests pass.', forcedFinal: true },
  ];
  const ev = traceOf(wireToApp(msgs), { task: 'add multiply' });
  assert.deepEqual(ev.map((e) => e.kind), ['action', 'observation', 'final', 'note', 'action', 'observation', 'user', 'final']);
  assert.equal(ev.find((e) => e.kind === 'user').text, 'also subtract');
  assert.match(ev.find((e) => e.kind === 'note').text, /have not run anything/);
  assert.ok(!ev.some((e) => /earlier/.test(e.text)), 'the turn before is not in it');
  assert.equal(traceSummary(ev).actions, 2);
  assert.equal(traceSummary(ev).status, 'out of steps', 'the last answer decides');
});

// Seen with a real 7B model that cannot call tools: it wrote the same task list until its 25 steps were gone.
test('going in circles: the critic speaks after the third identical call, and five refused repeats end the turn with an answer', async () => {
  const todo = () => ({ toolCalls: [tcall('todo_write', { todos: [] })] });
  const host = stubHost([...Array.from({ length: 7 }, todo), { content: 'multiply is in; the test for it is not.' }]);
  host.readOnly = () => true;
  const { done } = await runTurnLoop(host, { maxSteps: 25, asked: 'add multiply', askedPlain: 'add multiply', automation: true });
  assert.equal(done, true);
  const streams = host.ev.filter((e) => e[0] === 'stream');
  assert.equal(streams.length, 8, 'the first two run, five are refused, then the answer');
  assert.deepEqual(streams.at(-1), ['stream', 0, STUCK_FINAL_NOTE]);
  assert.ok(host.ev.some((e) => e[0] === 'nudge' && /made the same todo_write/.test(e[1])), 'the critic');
  assert.ok(!host.ev.some((e) => e[0] === 'limit'), 'the step budget was not the reason');
  assert.ok(!host.ev.some((e) => e[0] === 'reply' && e[2]), 'not marked out of steps');
  // A model that answers even that with one more call: the turn still says why it ended.
  const mute = stubHost(Array.from({ length: 12 }, todo)); mute.readOnly = () => true;
  await runTurnLoop(mute, { maxSteps: 25, asked: 'add multiply', askedPlain: 'add multiply', automation: true });
  assert.deepEqual(mute.ev.filter((e) => e[0] === 'limit'), [['limit', 7]]);
});

test('going in circles: refused repeats count back to the last change, also when several calls take turns', async () => {
  const clears = new Set(['edit_file', 'run_command']);
  const row = (name, content, ok = true) => ({ name, args: {}, content, ok });
  const no = (name) => row(name, 'SYSTEM: You called the identical command with identical arguments that previously failed.', false);
  const round = [no('edit_file'), no('run_command'), row('web_search', '[1] a page'), row('read_file', '1 export')];
  assert.equal(refusedSinceChange([...round, ...round, no('edit_file')], clears), 5);
  assert.equal(refusedSinceChange([...round, ...round, row('edit_file', 'Edited a.js'), no('run_command')], clears), 1, 'a change starts the count again');
  assert.equal(refusedSinceChange([row('read_file', 'Repeated tool call: x'), row('sleep_timer', 'Timer up after 1m.')], clears), 0, 'waiting is no circle');
  // A call that really runs each time is never counted.
  assert.equal(refusedSinceChange(Array.from({ length: 9 }, () => row('manage_task', '(You made exactly this call again with the same arguments, and the last one worked.)')), clears), 0);
  assert.equal(repeatsAtEnd([row('todo_write', 'Repeated tool call: x'), row('a', 'done'), row('b', '(You made exactly this call again'), row('b', 'Repeated tool call: x')]), 2);
  assert.ok(reactTools('goal').includes('todo_write') && !reactTools('agent').includes('todo_write'));
  // The whole loop: edit, test, look again, round and round with the same refused edit.
  const edit = () => ({ toolCalls: [tcall('edit_file', { path: 'a.js', old_string: 'not there', new_string: 'x' })] });
  const look = () => ({ toolCalls: [tcall('read_file', { path: 'a.js' })] });
  const host = stubHost([...Array.from({ length: 5 }, () => [edit(), look()]).flat(), edit(), { content: 'Not done: the edit never matched.' }]);
  host.runTool = async (tc) => (tc.name === 'edit_file' ? { ok: false, output: 'Error: old_string is not in the file' } : { ok: true, output: '1 export' });
  const { done } = await runTurnLoop(host, { maxSteps: 25, asked: 'change a.js', askedPlain: 'change a.js', automation: true });
  assert.equal(done, true);
  const said = host.ev.filter((e) => e[0] === 'stream').at(-1);
  assert.ok(said[1] === 0 && said[2].startsWith(STUCK_FINAL_NOTE), said[2]);
  assert.match(said[2], /files changed: none\. Every change to a\.js failed/, 'it cannot claim the edit');
  assert.ok(host.ev.filter((e) => e[0] === 'stream').length < 14, 'long before the 25 steps');
  assert.match(host.ev.filter((e) => e[0] === 'reply').at(-1)[1], /\*Not finished: every change to a\.js failed, so it is as it was before\.\*$/, 'said by the harness, whatever the model claims');
});

test('reflectNote: an edit that keeps failing gets told what old_string is', () => {
  const fails = [act('edit_file'), obs('edit_file', false), act('edit_file'), obs('edit_file', false)];
  assert.match(reflectNote(fails, { step: 10, asked: 'x' }), /old_string is text that is in the file now/);
  assert.doesNotMatch(reflectNote([act('run_command'), obs('run_command', false), act('run_command'), obs('run_command', false)], { step: 10, asked: 'x' }), /old_string/);
});

test('going in circles: the same command printing the same again counts, new output and a first run do not', async () => {
  const clears = new Set(['edit_file', 'run_command']);
  const again = '(You made exactly this call again with the same arguments, and the last one worked. Use the result you already have.)\n\n';
  const run = (out, first = false) => ({ name: 'run_command', args: { command: 'npm test' }, content: `${first ? '' : again}${out}`, ok: true });
  assert.equal(refusedSinceChange([run('1 pass (12.5 ms)', true), run('1 pass (9.1 ms)'), run('1 pass (10 ms)')], clears), 2);
  assert.equal(refusedSinceChange([run('40% built', true), run('60% built, 2 files'), run('done')], clears), 0, 'it says something new each time');
  // The whole loop, and a model on the JSON protocol is told the form of its last answer.
  const host = stubHost([...Array.from({ length: 6 }, () => ({ toolCalls: [tcall('run_command', { command: 'npm test' })] })), { content: 'The tests pass; the new test is not written.' }]);
  host.react = () => true; let k = 0; host.runTool = async () => ({ ok: true, output: `✔ sum (${1 + k++ / 10} ms)` });
  await runTurnLoop(host, { maxSteps: 25, asked: 'test it', askedPlain: 'test it', automation: true });
  assert.deepEqual(host.ev.filter((e) => e[0] === 'stream').at(-1), ['stream', 0, STUCK_FINAL_NOTE + REACT_FINAL_FORM]);
  assert.equal(host.ev.filter((e) => e[0] === 'stream').length, 7);
});

test('the last answer gets the facts about files: changed, and every try failed', () => {
  const w = (path, ok, name = 'edit_file') => ({ name, args: { path }, ok, content: '' });
  assert.equal(finalFacts([{ name: 'read_file', args: { path: 'a' }, ok: true }]), '');
  assert.match(finalFacts([w('C:\\w\\sum.js', true), w('sum.js', false), w('sum.test.js', false)]), /files changed: C:\/w\/sum\.js\. Every change to sum\.test\.js failed/);
  assert.doesNotMatch(finalFacts([w('sum.js', false), w('sum.js', true)]), /failed/);
  // Every host that runs the loop says whether it is on the JSON protocol without a name that is not there.
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.deepEqual([...app.matchAll(/^ +react: ([^\n]*?),(?: \/\/[^\n]*)?\r?$/gm)].map((m) => m[1]), ['reactNow', "() => !hasCap(model, 'tools')"]);
});
