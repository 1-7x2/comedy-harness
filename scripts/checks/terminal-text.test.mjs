// The terminal stays in English, and what it prints follows the same text rules as the app (scripts/i18n/text-rules.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { jsStrings, terminalProblems, terminalTexts, TERMINAL_FILES, TERMINAL_PARTS } from '../i18n/terminal.mjs';

test('every text the terminal prints follows the rules', () => {
  assert.deepEqual(terminalProblems().map((p) => `${p.file}:${p.line} "${p.text.slice(0, 120)}": ${p.why}`), [], 'node scripts/i18n/terminal.mjs lists them');
});

test('the texts a person reads are found, and the ones only a model reads are not', () => {
  const src = [
    "console.log(`Saved ${n} file${n === 1 ? '' : 's'}`);",
    "return say('No chats yet', `${C.dim}No chats yet${C.reset}`);",
    "const x = /it's a regex/g; // it's a comment",
    "return { ok: false, output: 'The user did not answer. Decide yourself.' };",
    "{ name: 'list_dir', description: 'Lists a folder; it does not read files' },",
  ].join('\n');
  const all = jsStrings(src).map((s) => s.text);
  assert.ok(all.includes('Saved {} file{}'), 'a template keeps its words, with {} for what is filled in');
  assert.ok(!all.some((s) => /regex|comment/.test(s)), 'regular expressions and comments are not texts');
  const shown = terminalTexts('cli.js', src).map((s) => s.text);
  assert.deepEqual(shown, ['Saved {} file{}', 'No chats yet']);
  for (const f of TERMINAL_FILES) assert.ok(terminalTexts(f).length > 100, `${f}: the texts are found`);
});

test('the check finds what the rules forbid, and leaves commands as they are typed', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-terminal-text-'));
  try {
    const file = path.join(dir, 'cli.js');
    fs.writeFileSync(file, [
      "console.log('It isn\\'t installed');", "console.log('Could not open it');", "console.log('Mode -> plan');",
      "console.log('Update now? [y/N] ');", "console.log('No chats yet.');", "console.log('Loading...');",
      "console.log('Index it with comedy codegraph index, or /mode plan, or ollama:qwen3:8b');",
      "console.log('Every codegraph index is old');",
      "console.log(`Found ${n} tool(s)`);",
    ].join('\n'));
    const found = terminalProblems([path.relative(path.resolve(new URL('../..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), file)]);
    const whys = found.map((p) => `${p.line}: ${p.why}`);
    for (const [line, why] of [[1, 'apostrophe'], [2, 'short form'], [3, '→'], [4, '(y/N)'], [5, 'full stop'], [6, '…'], [8, 'CodeGraph'], [9, 'one and many']]) assert.ok(whys.some((w) => w.startsWith(`${line}:`) && w.includes(why)), `line ${line}: ${why} (${whys.join(' | ')})`);
    assert.ok(!whys.some((w) => w.startsWith('7:')), 'a command is written as it is typed');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('what moved out of cli.js into lib/cli/ still follows the rules', () => {
  assert.ok(TERMINAL_PARTS.includes('lib/cli/subcommands.js') && TERMINAL_PARTS.includes('lib/cli/setup.js'), TERMINAL_PARTS.join(', '));
  assert.ok(terminalTexts('lib/cli/subcommands.js').length > 40, 'its texts are found');
  assert.deepEqual(terminalProblems(TERMINAL_PARTS).map((p) => `${p.file}:${p.line} ${p.why}`), []);
});
