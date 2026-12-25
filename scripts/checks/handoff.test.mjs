// Checks for public/handoff.js: the deterministic /handoff draft builder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHandoffDraft } from '../../public/handoff.js';
import fs from 'node:fs';
import { LANGS, usePack, t } from '../../public/i18n.js';

const session = () => ({
  id: 'abc123', title: 'Build the export feature',
  messages: [
    { role: 'user', content: 'Add an HTML export to the app.' },
    { role: 'assistant', content: 'We decided to use a single self-contained file.\nNo external resources at all.', toolCalls: [{ id: 't1', name: 'write_file', args: { path: 'lib/exporthtml.js', content: 'x' } }] },
    { role: 'tool', toolCallId: 't1', toolName: 'write_file', content: 'written', ok: true },
    { role: 'assistant', content: 'Going with the dark theme.', toolCalls: [{ id: 't2', name: 'edit_file', args: { path: 'lib\\exporthtml.js' } }, { id: 't3', name: 'run_command', args: { command: 'node --test scripts/checks/exporthtml.test.mjs' } }] },
    { role: 'tool', toolCallId: 't2', toolName: 'edit_file', content: 'edited', ok: true },
    { role: 'tool', toolCallId: 't3', toolName: 'run_command', content: '2 failing', ok: false },
    { role: 'user', content: 'Now make it work offline too.' },
    { role: 'assistant', content: 'The last test still fails on Windows paths.', toolCalls: [{ id: 't4', name: 'apply_patch', args: { patch: '*** Begin Patch\n*** Update File: lib/sanitize.js\n@@\n-a\n+b\n*** End Patch' } }] },
    { role: 'tool', toolCallId: 't4', toolName: 'apply_patch', content: 'patched', ok: true },
  ],
});

test('the draft carries the goal, decisions, files, commands and open problems', () => {
  const draft = buildHandoffDraft(session(), 'Finish the offline export');
  assert.ok(draft.includes('Next goal: Finish the offline export'));
  assert.ok(draft.includes('Build the export feature'));
  assert.ok(draft.includes('abc123'));
  assert.ok(draft.includes('We decided to use a single self-contained file.'));
  assert.ok(draft.includes('Going with the dark theme.'));
  assert.ok(draft.includes('lib/exporthtml.js'));
  assert.ok(draft.includes('lib/sanitize.js'), 'apply_patch files are extracted');
  assert.ok(draft.includes('node --test scripts/checks/exporthtml.test.mjs'));
  assert.ok(draft.includes('2 failing'), 'the failed step is an open problem');
  assert.ok(draft.includes('The last test still fails on Windows paths.'), 'where it left off');
  assert.ok(draft.includes('Add an HTML export to the app.'), 'the first ask');
  assert.ok(draft.includes('Now make it work offline too.'), 'the recent asks');
});

test('files are deduplicated across slashes and case', () => {
  const draft = buildHandoffDraft(session(), 'x');
  const hits = draft.split('\n').filter((l) => l.startsWith('- lib/exporthtml.js'));
  assert.equal(hits.length, 1, 'lib/exporthtml.js and lib\\exporthtml.js are one file');
});

test('the model summary rides along, capped; the draft is deterministic', () => {
  const s = session();
  const a = buildHandoffDraft(s, 'goal', { summary: 'Decided on one file. Tests fail on Windows.' });
  assert.ok(a.includes('## Summary from the previous chat'));
  assert.ok(a.includes('Decided on one file.'));
  assert.equal(a, buildHandoffDraft(s, 'goal', { summary: 'Decided on one file. Tests fail on Windows.' }), 'same input, same draft');
  const long = buildHandoffDraft(s, 'goal', { summary: 'x'.repeat(5000), maxChars: 2000 });
  assert.ok(long.length <= 2100, 'the whole draft respects maxChars');
  assert.ok(long.includes('[draft truncated]'));
});

test('empty sessions and missing goals still produce a usable draft', () => {
  const draft = buildHandoffDraft({ messages: [] }, '');
  assert.ok(draft.includes('Next goal: Continue the work.'));
  assert.ok(draft.includes('Start on the next goal.'));
  assert.ok(buildHandoffDraft(null, 'go').includes('Next goal: go'));
  const hidden = buildHandoffDraft({ messages: [{ role: 'user', content: 'secret', hidden: true }] }, 'go');
  assert.ok(!hidden.includes('secret'));
});

// 2026-12-25: /handoff wrote "Continuing work from…", "## What was asked" in English into every chat of a German or Japanese app.
test('the draft is written in the app\'s language, and what was said and done stays as it was', () => {
  const english = buildHandoffDraft(session(), 'Finish the offline export').split('\n');
  for (const { code } of LANGS.filter((l) => l.code !== 'en')) {
    usePack(code, JSON.parse(fs.readFileSync(new URL(`../../public/i18n/${code}.json`, import.meta.url), 'utf8')).strings);
    try {
      const draft = buildHandoffDraft(session(), 'Finish the offline export', { T: t }); const same = draft.split('\n').filter((l) => english.includes(l) && l.trim());
      assert.deepEqual(same.filter((l) => /^(?:##|This|Next|Start)/.test(l)), [], code);
      for (const kept of ['Finish the offline export', 'Build the export feature', 'abc123', 'We decided to use a single self-contained file.', '- lib/exporthtml.js', '- node --test scripts/checks/exporthtml.test.mjs']) assert.ok(draft.includes(kept), `${code}: ${kept}`);
    } finally { usePack('en'); }
  }
});
