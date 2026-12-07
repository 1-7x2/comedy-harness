// What a compacted chat keeps (public/chatnotes.js): the rules blocks handed over in tool results, the user's own
// words, the notes beside the summary, the notes file Comedy Harness writes, and mergeSummary in public/context.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleBlocks, keepRules, keepAsked, compactExtras, notesHaveContent, textHash, notesDraft, notesFiles, notesState, keepLimits, fitNotes, NOTES_PATH } from '../../public/chatnotes.js';
import { mergeSummary } from '../../public/context.js';

test('ruleBlocks: finds the rules blocks a tool result carried, with the file they came from', () => {
  const text = [
    'I read the folder guide.',
    '[Folder rules from sub/AGENTS.md: they apply to files in sub',
    '- use tabs',
    ']',
    'Then the path-scoped rules.',
    '[Rules from .comedy/rules/api.md: they apply to files matching api/**',
    '- validate input',
    ']',
    'Done.',
  ].join('\n');
  const found = ruleBlocks(text);
  assert.equal(found.length, 2);
  assert.deepEqual(found.map((r) => r.key), ['sub/AGENTS.md', '.comedy/rules/api.md']);
  assert.ok(found[0].block.startsWith('[Folder rules from sub/AGENTS.md: '));
  assert.ok(found[1].block.startsWith('[Rules from .comedy/rules/api.md: '));
  assert.ok(found[0].block.endsWith('\n]'));
  assert.deepEqual(ruleBlocks('nothing here at all'), []);
});

test('keepRules: a newer copy of the same file replaces the old, and ones that fit stay whole', () => {
  const older = { key: 'sub/AGENTS.md', block: '[Folder rules from sub/AGENTS.md: they apply to files in sub\n- old rule\n]' };
  const newer = { key: 'sub/AGENTS.md', block: '[Folder rules from sub/AGENTS.md: they apply to files in sub\n- new rule\n]' };
  const kept = keepRules([older], [newer]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].key, 'sub/AGENTS.md');
  assert.equal(kept[0].block, newer.block);

  const small = [{ key: 'a.md', block: 'A'.repeat(100) }, { key: 'b.md', block: 'B'.repeat(100) }];
  assert.deepEqual(keepRules([], small, 9000), small);
});

test('keepRules: when they are too long each one is cut, with a note to read the file for the rest', () => {
  const blocks = ['one', 'two', 'three'].map((k) => {
    const body = Array.from({ length: 12 }, (_, i) => `- ${k} rule ${i}: ${'z'.repeat(40)}`).join('\n');
    return { key: `${k}.md`, block: `[Rules from ${k}.md: they apply to some files\n${body}\n]` };
  });
  for (const b of blocks) assert.ok(b.block.length > 600, `${b.key} is long`);
  const kept = keepRules([], blocks, 900);
  assert.equal(kept.length, 3);
  for (const r of kept) {
    assert.ok(r.block.includes(`(cut to save room: read ${r.key} for the rest)`), `${r.key} says where the rest is`);
    assert.ok(r.block.length < blocks.find((b) => b.key === r.key).block.length, `${r.key} was cut`);
  }
});

test('keepRules: at most twelve are kept, the newest ones', () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ key: `r${i}.md`, block: `[Rules from r${i}.md: they apply\n- rule ${i}\n]` }));
  const kept = keepRules([], many);
  assert.equal(kept.length, 12);
  assert.deepEqual(kept.map((r) => r.key), many.slice(-12).map((r) => r.key));
});

test('keepAsked: the user\'s words word for word, without the ones that only say continue', () => {
  assert.deepEqual(keepAsked(['first goal'], ['go on', 'yes', 'continue', 'use canvas']), ['first goal', 'use canvas']);
  // The same message once.
  assert.deepEqual(keepAsked(['make it red'], ['make it red', 'make it red', 'a cat']), ['make it red', 'a cat']);
  assert.deepEqual(keepAsked(), []);
});

test('keepAsked: a long message keeps its start and its end', () => {
  const long = `${'A'.repeat(1500)}MIDDLE${'B'.repeat(494)}`;
  assert.equal(long.length, 2000);
  const [clipped] = keepAsked([], [long], { each: 400 });
  assert.equal(clipped.length, 400);
  assert.ok(clipped.includes(' … '), 'has an ellipsis in the middle');
  assert.ok(clipped.startsWith('A'.repeat(280)));
  assert.ok(clipped.endsWith('B'.repeat(117)));
});

test('keepAsked: past the room the first message and the last one stay', () => {
  const kept = keepAsked(['the original goal'], ['first', 'second', 'third'], { each: 400, max: 20 });
  assert.deepEqual(kept, ['the original goal', 'third']);
});

test('compactExtras: the user\'s words, the notes, the scratchpad files and the rules', () => {
  assert.equal(compactExtras(), '');
  assert.equal(compactExtras({}), '');

  const asked = compactExtras({ asked: ['make a red button'] });
  assert.ok(asked.includes('word for word'));
  assert.ok(asked.includes('"make a red button"'));

  const notes = compactExtras({ notes: { text: '## Goal\n- ship it', files: ['plan.md'] } });
  assert.ok(notes.includes('scratchpad/context.md'));
  assert.ok(notes.includes('ship it'));
  assert.ok(notes.includes('plan.md'));

  const files = compactExtras({ notes: { text: '', files: ['a.md'] } });
  assert.ok(files.includes('Files in your scratchpad'));
  assert.ok(files.includes('a.md'));

  const rules = compactExtras({ rules: [{ key: 'x', block: '[Rules from x: they apply\nbody\n]' }] });
  assert.ok(rules.includes('Rules handed over earlier'));
  assert.ok(rules.includes('body'));
});

test('notesHaveContent: headings and comments alone are not content', () => {
  assert.equal(notesHaveContent('# Chat context\n\n<!-- write the goal here -->\n\n## Goal\n'), false);
  assert.equal(notesHaveContent(''), false);
  assert.equal(notesHaveContent('## Goal\n\n- ship it\n'), true);
});

test('textHash: line endings and trailing spaces do not change the hash', () => {
  assert.equal(textHash('## Goal\n- ship it\n'), textHash('## Goal\r\n- ship it  \n'));
  assert.equal(textHash('## Goal\n- ship it'), textHash('## Goal\r\n- ship it'));
  assert.notEqual(textHash('## Goal\n- ship it\n'), textHash('## Goal\n- ship that\n'));
});

test('notesDraft: the goal, the user\'s words and the state, with the day it was written', () => {
  const draft = notesDraft({ goal: 'build a game', asked: ['use canvas'], summary: 'Done the menu.', when: new Date('2026-12-07T00:00:00Z') });
  assert.ok(draft.startsWith('# Chat context'));
  assert.ok(draft.includes('2026-12-07'));
  assert.ok(draft.includes('## Goal'));
  assert.ok(draft.includes('- build a game'));
  assert.ok(draft.includes('## What the user wants'));
  assert.ok(draft.includes('"use canvas"'));
  assert.ok(draft.includes('## State and next steps'));
  assert.ok(draft.includes('Done the menu.'));
  assert.ok(draft.endsWith('\n'), 'ends with a newline');
  assert.ok(!draft.endsWith('\n\n'), 'just one newline');
});

test('notesDraft after a job: the files under "Where things are" and where the reply left the work', () => {
  const draft = notesDraft({ goal: 'garden planner', asked: ['months as numbers 1-12'], files: ['plants.js', 'test.js'], state: 'Added Lettuce and harvestIn.', after: 'job', when: new Date('2026-12-07T00:00:00Z') });
  assert.ok(draft.includes('after a job (2026-12-07)'));
  assert.ok(draft.includes('## Where things are\n- plants.js\n- test.js'));
  assert.ok(draft.includes('## State and next steps\nAdded Lettuce and harvestIn.'));
  assert.ok(notesHaveContent(draft), 'counts as real notes');
  // With a summary (a compacted chat) the summary has its own "Where things are": the list is left out.
  const compacted = notesDraft({ goal: 'g', files: ['plants.js'], summary: 'The summary.' });
  assert.ok(!compacted.includes('## Where things are'));
  assert.ok(compacted.includes('## State and next steps\nThe summary.'));
  assert.ok(compacted.includes('when the conversation was compacted'));
  // A job after a compaction: the summary, then where that job stopped.
  const later = notesDraft({ goal: 'g', summary: 'The summary.', state: 'Added Peas.', after: 'job' });
  assert.ok(later.includes('The summary.\n\nLatest job: Added Peas.'));
});

test('notesFiles: this job\'s files first, then earlier ones, without the scratchpad, at most max', () => {
  const facts = { added: new Map([['test.js', null], ['scratchpad/context.md', null]]), changed: new Map([['src\\plants.js', null]]) };
  assert.deepEqual(notesFiles(facts, ['README.md', 'test.js']), ['test.js', 'src/plants.js', 'README.md']);
  assert.deepEqual(notesFiles({ added: new Map(), changed: new Map() }, ['a.js']), ['a.js']);
  assert.equal(notesFiles(facts, Array.from({ length: 30 }, (_, i) => `f${i}.js`), 5).length, 5);
  assert.deepEqual(notesFiles(null), []);
});

test('notesState: the reply on one line, without code or markdown, cut at a word', () => {
  assert.equal(notesState('## Done\n\n**Added** Lettuce.\n```js\nconst x = 1;\n```\nRan `node test.js`.'), 'Done Added Lettuce. Ran `node test.js`.');
  assert.equal(notesState('Changes:\n* Added Spinach.\n- Ran the tests.\n1. Next: carrots'), 'Changes: Added Spinach. Ran the tests. Next: carrots', 'list markers go');
  assert.equal(notesState('Done.\n\n*Checked by Comedy Harness: 1-12 = -11.*\n\nAlso changed this turn: plants.js'), 'Done. Also changed this turn: plants.js', 'the arithmetic check line goes');
  const long = notesState('word '.repeat(400), 50);
  assert.ok(long.length <= 52 && long.endsWith(' …'));
  assert.equal(notesState(''), '');
});

test('keepLimits and fitNotes: a local model gets less room, and long notes are cut with a note', () => {
  assert.ok(keepLimits(true).rules < keepLimits(false).rules, 'local rules are cut shorter');
  assert.ok(keepLimits(true).asked.each < keepLimits(false).asked.each, 'local messages are clipped shorter');
  assert.ok(keepLimits(true).notes < keepLimits(false).notes, 'local notes are cut shorter');

  const short = 'a'.repeat(50);
  assert.equal(fitNotes(short, 100), short);

  const long = Array.from({ length: 200 }, (_, i) => `line ${i} of the notes, ${'n'.repeat(30)}`).join('\n');
  assert.ok(long.length > 1000);
  const fit = fitNotes(long, 1000);
  assert.ok(fit.length <= 1100, `cut to ${fit.length} characters`);
  assert.ok(fit.includes(`(cut: read ${NOTES_PATH} for the rest)`));
  assert.ok(fit.startsWith('line 0 of the notes'));
});

test('mergeSummary: the new part after the old, the goal at the start kept, never over the room', () => {
  assert.equal(mergeSummary('old part', 'new part'), 'old part\n\nnew part');
  assert.equal(mergeSummary('', 'new part'), 'new part');
  assert.equal(mergeSummary('old part', ''), 'old part');
  assert.equal(mergeSummary('', ''), '');

  const previous = ['GOAL: keep me', ...Array.from({ length: 40 }, (_, i) => `- detail ${i}: ${'x'.repeat(30)}`)].join('\n');
  const added = Array.from({ length: 40 }, (_, i) => `- later ${i}: ${'y'.repeat(30)}`).join('\n');
  const merged = mergeSummary(previous, added, 600);
  assert.ok(merged.length <= 600, `summary is ${merged.length} characters`);
  assert.ok(merged.startsWith('GOAL: keep me'), 'the goal at the top stays');
  assert.ok(merged.endsWith(added.slice(-40)), 'the newest part ends it');
  assert.ok(merged.includes('…'), 'the cut is marked');
});
