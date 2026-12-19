// Task list steps: taking a step off or skipping it (public/tasklist.js), and where the list is shown:
// ACP plans, the terminal list, hand-off briefs and tool-call repair.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP_STATES, cleanSteps, changeSteps, isOpen, openSteps, stepCounts, stepsAnswer, TODO_TOOL } from '../../public/tasklist.js';
import { planOf } from '../../lib/acp.js';
import { formatTodoList, setColorEnabled, stripAnsi, theme } from '../../lib/cli-ui.js';
import { handOffBrief } from '../../public/turnend.js';
import { repairToolCall } from '../../public/toolrepair.js';

test('cleanSteps: string entries, status aliases and skipped reasons only', () => {
  const out = cleanSteps([
    '  Plain task  ',
    { text: 'Active', status: 'Active' },
    { title: 'Finished', status: 'done' },
    { task: 'Not needed', status: 'not needed', reason: '  duplicate  ' },
    { content: 'Dropped', status: 'dropped', reason: 'x'.repeat(250) },
    { content: '', status: 'pending' },
    null,
    { content: 'Unknown', status: 'weird' },
    { content: 'Cancelled', status: 'canceled', reason: 'no longer needed' },
    { content: 'Done with reason', status: 'complete', reason: 'not kept' },
  ]);
  assert.deepEqual(out, [
    { content: 'Plain task', status: 'pending' },
    { content: 'Active', status: 'in_progress' },
    { content: 'Finished', status: 'completed' },
    { content: 'Not needed', status: 'skipped', reason: 'duplicate' },
    { content: 'Dropped', status: 'skipped', reason: 'x'.repeat(200) },
    { content: 'Unknown', status: 'pending' },
    { content: 'Cancelled', status: 'skipped', reason: 'no longer needed' },
    { content: 'Done with reason', status: 'completed' },
  ]);
  assert.deepEqual(cleanSteps(null), []);
  assert.deepEqual(STEP_STATES, ['pending', 'in_progress', 'completed', 'skipped']);
});

test('isOpen, openSteps and stepCounts leave skipped steps out', () => {
  const list = cleanSteps([
    { content: 'A', status: 'completed' },
    { content: 'B', status: 'in_progress' },
    { content: 'C', status: 'skipped', reason: 'no longer needed' },
    { content: 'D', status: 'done' },
    { content: 'E', status: 'pending' },
  ]);
  assert.equal(isOpen(list[0]), false);
  assert.equal(isOpen(list[1]), true);
  assert.equal(isOpen(list[2]), false);
  assert.equal(isOpen(list[3]), false);
  assert.deepEqual(openSteps(list).map((t) => t.content), ['B', 'E']);
  assert.deepEqual(stepCounts(list), { total: 4, done: 2, skipped: 1, open: 2 });
  assert.deepEqual(stepCounts([]), { total: 0, done: 0, skipped: 0, open: 0 });
});

test('changeSteps: removes by number and text without changing its inputs', () => {
  const now = cleanSteps([
    { content: 'Read files', status: 'completed' },
    { content: 'Write code', status: 'in_progress' },
    { content: 'Run tests', status: 'pending' },
    { content: 'Docs', status: 'pending' },
  ]);
  const args = { remove: [2, 'docs'] };
  const beforeNow = JSON.stringify(now);
  const beforeArgs = JSON.stringify(args);
  const change = changeSteps(now, args);
  assert.equal(JSON.stringify(now), beforeNow);
  assert.equal(JSON.stringify(args), beforeArgs);
  assert.deepEqual(change.steps.map((t) => t.content), ['Read files', 'Run tests']);
  assert.deepEqual(change.removed, ['Write code', 'Docs']);
  assert.deepEqual(change.skipped, []);
  assert.deepEqual(change.missed, []);
});

test('changeSteps: step numbers accept 2, "2", "#2" and "step 2"', () => {
  const now = cleanSteps(['Alpha', 'Beta', 'Gamma', 'Delta']);
  for (const name of [2, '2', '#2', 'step 2', 'Step #2']) {
    const change = changeSteps(now, { remove: name });
    assert.deepEqual(change.removed, ['Beta'], `number form ${JSON.stringify(name)}`);
    assert.deepEqual(change.missed, []);
  }
  const gone = changeSteps(now, { remove: '9' });
  assert.deepEqual(gone.missed, ['9']);
  assert.deepEqual(gone.removed, []);
});

test('changeSteps: numbers use the old list even when todos replaces and reorders it', () => {
  const now = cleanSteps([{ content: 'A', status: 'pending' }, { content: 'B', status: 'pending' }, { content: 'C', status: 'pending' }]);
  const change = changeSteps(now, {
    todos: [{ content: 'C', status: 'completed' }, { content: 'B', status: 'pending' }, { content: 'D', status: 'pending' }],
    remove: '#2',
    skip: 'step 3', // C is already completed: it stays completed
  });
  assert.deepEqual(change.steps, [
    { content: 'C', status: 'completed' },
    { content: 'D', status: 'pending' },
  ]);
  assert.deepEqual(change.removed, ['A', 'B']);
  assert.deepEqual(change.skipped, []);
  assert.deepEqual(change.missed, []);
});

test('changeSteps: todos alone replaces the list and missing old steps are removed', () => {
  const now = cleanSteps(['One', 'Two']);
  const change = changeSteps(now, { todos: [{ content: 'Two', status: 'completed' }, { content: 'Three', status: 'pending' }] });
  assert.deepEqual(change.steps, [{ content: 'Two', status: 'completed' }, { content: 'Three', status: 'pending' }]);
  assert.deepEqual(change.removed, ['One']);
  assert.deepEqual(change.skipped, []);
  assert.deepEqual(change.missed, []);
  // A finished step that is not sent again was not given up: only open ones are named to the model.
  const next = changeSteps(cleanSteps([{ content: 'Old', status: 'completed' }, { content: 'Left', status: 'pending' }]), { todos: ['New'] });
  assert.deepEqual(next.removed, ['Left']);
  const cleared = changeSteps(now, { todos: [] });
  assert.deepEqual(cleared.steps, []);
  assert.deepEqual(cleared.removed, ['One', 'Two']);
});

test('changeSteps: text matches exact, then loose, then a unique part', () => {
  const now = cleanSteps(['Write the tests', 'write   the   docs', 'Third step here', 'Run the tests']);
  let change = changeSteps(now, { skip: { step: 'Third step here', reason: 'not needed' } });
  assert.equal(change.steps[2].status, 'skipped');
  assert.equal(change.steps[2].reason, 'not needed');
  assert.deepEqual(change.skipped, ['Third step here']);

  change = changeSteps(now, { remove: 'WRITE THE DOCS' });
  assert.deepEqual(change.removed, ['write   the   docs']);
  assert.deepEqual(change.missed, []);

  change = changeSteps(now, { skip: { step: 'third', reason: 'dropped' } });
  assert.equal(change.steps[2].status, 'skipped');
  assert.equal(change.steps[2].reason, 'dropped');

  change = changeSteps(now, { remove: ['tests', 'Run', 'Nope'] });
  assert.deepEqual(change.removed, []);
  assert.deepEqual(change.steps.map((t) => t.content), now.map((t) => t.content));
  assert.deepEqual(change.missed, ['tests', 'Run', 'Nope']);

  const dupes = cleanSteps(['Same', 'Same']);
  assert.deepEqual(changeSteps(dupes, { remove: 'Same' }).missed, ['Same']);
});

test('changeSteps: skipping leaves completed steps alone, keeps an old reason and caps new reasons', () => {
  const now = cleanSteps([
    { content: 'Done', status: 'completed' },
    { content: 'Dropped', status: 'skipped', reason: 'old reason' },
    { content: 'Todo', status: 'pending' },
  ]);
  const before = JSON.stringify(now);
  const kept = changeSteps(now, { skip: ['Done', 'Dropped'] });
  assert.equal(JSON.stringify(now), before);
  assert.deepEqual(kept.steps[0], { content: 'Done', status: 'completed' });
  assert.deepEqual(kept.steps[1], { content: 'Dropped', status: 'skipped', reason: 'old reason' });
  assert.deepEqual(kept.skipped, ['Dropped']);
  assert.deepEqual(kept.missed, []);

  const changed = changeSteps(now, { skip: [{ step: 'Todo', reason: `  ${'y'.repeat(210)}  ` }, 'Done'] });
  assert.equal(changed.steps[0].status, 'completed');
  assert.equal(changed.steps[2].status, 'skipped');
  assert.equal(changed.steps[2].reason.length, 200);
  assert.deepEqual(changed.skipped, ['Todo']);
  assert.deepEqual(changed.missed, []);

  const single = changeSteps(now, { skip: { step: 3, reason: 'dup' } });
  assert.equal(single.steps[2].reason, 'dup');
});

test('stepsAnswer: done count, skipped count, taken off and not found', () => {
  const list = cleanSteps([
    { content: 'A', status: 'completed' },
    { content: 'B', status: 'completed' },
    { content: 'C', status: 'pending' },
    { content: 'D', status: 'in_progress' },
  ]);
  assert.equal(stepsAnswer(changeSteps(list, {})), 'Task list updated (2/4 done).');
  const withSkip = cleanSteps([...list, { content: 'E', status: 'skipped', reason: 'not needed' }]);
  assert.equal(stepsAnswer(changeSteps(withSkip, {})), 'Task list updated (2/4 done, 1 skipped).');
  assert.equal(stepsAnswer(changeSteps(list, { skip: { step: 'C', reason: 'dup' } })), 'Task list updated (2/3 done, 1 skipped).');
  assert.equal(stepsAnswer(changeSteps(list, { remove: ['C', 'Nope'] })), 'Task list updated (2/3 done). Taken off: "C". Not found: "Nope".');
  // Long lists and long steps are cut: the answer stays one line.
  const many = changeSteps(cleanSteps(Array.from({ length: 8 }, (_, i) => `Step ${i + 1} ${'x'.repeat(120)}`)), { todos: [] });
  const said = stepsAnswer(many);
  assert.match(said, /^Task list updated \(0\/0 done\)\. Taken off: "Step 1 x+…", .* and 3 more\.$/);
  assert.ok(said.length < 600, `${said.length} characters`);
});

test('TODO_TOOL: schema offers remove and skip, todos not required, skipped status listed', () => {
  const params = TODO_TOOL.parameters;
  const props = params.properties;
  assert.equal(params.type, 'object');
  assert.equal('required' in params, false);
  assert.ok(props.todos && props.remove && props.skip);
  assert.ok(props.todos.items.properties.reason);
  assert.deepEqual(props.todos.items.properties.status.enum, STEP_STATES);
  assert.deepEqual(props.todos.items.required, ['content', 'status']);
  // One plain type each: some providers refuse an anyOf next to a description.
  assert.equal(props.remove.type, 'array');
  assert.equal(props.remove.items.type, 'string');
  assert.equal(props.skip.type, 'array');
  assert.deepEqual(props.skip.items.required, ['step']);
  assert.ok(props.skip.items.properties.reason);
  assert.ok(!JSON.stringify(params).includes('anyOf'));
  assert.match(TODO_TOOL.description, /remove/);
  assert.match(TODO_TOOL.description, /skip/);
});

test('planOf: skipped steps show as completed with a skipped note', () => {
  assert.deepEqual(planOf({
    todos: [
      { content: 'Done', status: 'done', priority: 'high' },
      { content: 'Later', status: 'skipped', reason: 'not needed' },
      { content: 'Gone', status: 'skipped' },
      { content: 'Now', status: 'doing' },
    ],
  }), [
    { content: 'Done', priority: 'high', status: 'completed' },
    { content: 'Later (skipped: not needed)', priority: 'medium', status: 'completed' },
    { content: 'Gone (skipped)', priority: 'medium', status: 'completed' },
    { content: 'Now', priority: 'medium', status: 'in_progress' },
  ]);
});

test('formatTodoList: skipped step uses a faint dash and reason, with no strike-through', () => {
  setColorEnabled(true, 'truecolor');
  try {
    const out = formatTodoList([
      { content: 'Done', status: 'completed' },
      { content: 'Skip me', status: 'skipped', reason: 'duplicate' },
    ]);
    const lines = out.split('\n');
    assert.match(lines[0], /\u2713/);
    assert.match(lines[1], /\u2013/);
    assert.match(stripAnsi(lines[1]), /Skip me \(duplicate\)/);
    assert.doesNotMatch(lines[1], /\x1b\[9m/);
    assert.ok(lines[1].includes(theme.faint));
    assert.ok(lines[1].includes(theme.muted));
    setColorEnabled(false);
    const plain = formatTodoList([{ content: 'Skip me', status: 'skipped', reason: 'duplicate' }]);
    assert.doesNotMatch(plain, /\x1b/);
    assert.match(plain, /\u2013 Skip me \(duplicate\)/);
  } finally {
    setColorEnabled(true, 'truecolor');
  }
});

test('handOffBrief: skipped and completed steps are not carried over', () => {
  const brief = handOffBrief({
    parentTitle: 'Fix login',
    plan: 'Finish the tests',
    todos: [
      { content: 'Run tests', status: 'in_progress' },
      { content: 'Docs', status: 'pending' },
      { content: 'Done step', status: 'completed' },
      { content: 'Skip step', status: 'skipped', reason: 'not needed' },
    ],
  });
  assert.match(brief, /Handed over by the AI in the chat “Fix login”/);
  assert.match(brief, /Remaining plan:\nFinish the tests/);
  assert.match(brief, /Open tasks:\n- \(in progress\) Run tests\n- Docs$/);
  assert.doesNotMatch(brief, /Done step/);
  assert.doesNotMatch(brief, /Skip step/);
});

test('repairToolCall keeps remove and skip arguments for todo_write', () => {
  const defs = [{ name: 'todo_write', ...TODO_TOOL }];
  const fixed = repairToolCall({ id: 'c1', name: 'todo_write', args: { remove: ['2'], skip: { step: 'Docs', reason: 'not needed' } } }, defs);
  assert.equal(fixed.error, undefined);
  assert.deepEqual(fixed.args, { remove: ['2'], skip: [{ step: 'Docs', reason: 'not needed' }] });
  // What a small model sends instead of a list still names the same steps.
  const now = cleanSteps(['Read the code, then plan', 'Docs', 'Run tests']);
  const after = (args) => changeSteps(now, repairToolCall({ id: 'c2', name: 'todo_write', args }, defs).args);
  assert.deepEqual(after({ remove: 'Docs', skip: 'Run tests' }).steps, [{ content: 'Read the code, then plan', status: 'pending' }, { content: 'Run tests', status: 'skipped' }]);
  assert.deepEqual(after({ remove: 2 }).removed, ['Docs']);
  assert.deepEqual(after({ remove: '2, 3' }).removed, ['Docs', 'Run tests']);
  assert.deepEqual(after({ remove: 'Read the code, then plan' }), { steps: cleanSteps(['Docs', 'Run tests']), removed: ['Read the code, then plan'], skipped: [], missed: [] });
  assert.deepEqual(after({ skip: '{"step": 3, "reason": "no tests here"}' }).steps[2], { content: 'Run tests', status: 'skipped', reason: 'no tests here' });
});
