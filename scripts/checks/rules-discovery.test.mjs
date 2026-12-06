// Checks for Step 32.1: cross-harness rule discovery (lib/rules.js) — GEMINI.md, .cursor/rules/*.mdc
// (alwaysApply / globs / description), .cursorrules, .windsurfrules, .github/copilot-instructions.md,
// content-hash dedupe, order and size caps kept. Run: node --test scripts/checks/rules-discovery.test.mjs.
// Nothing is downloaded; everything runs in a temporary folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverRules, rulesPromptText, scopedRulesFor, frontMatter } from '../../lib/rules.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-rules-discovery-'));
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
test.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

test('GEMINI.md is found in the project, the folders above, the managed folder and ~/.gemini', () => {
  const home = path.join(tmp, 'gem-home');
  const ws = path.join(home, 'code', 'app');
  const managed = path.join(tmp, 'gem-managed');
  write(path.join(managed, 'GEMINI.md'), 'Managed: org policy.');
  write(path.join(home, '.gemini', 'GEMINI.md'), 'User gemini: be concise.');
  write(path.join(home, 'code', 'GEMINI.md'), 'Parent gemini: use tabs.');
  write(path.join(ws, 'GEMINI.md'), 'Project gemini: run npm test.');
  const rules = discoverRules(ws, { home, managedDir: managed });
  assert.deepEqual(rules.map((r) => [r.scope, r.name]), [
    ['managed', path.join(managed, 'GEMINI.md')],
    ['user', '~/.gemini/GEMINI.md'],
    ['parent', '~/code/GEMINI.md'],
    ['workspace', 'GEMINI.md'],
  ]);
  const text = rulesPromptText(rules);
  assert.ok(text.indexOf('Managed') < text.indexOf('User gemini') && text.indexOf('User gemini') < text.indexOf('Parent gemini') && text.indexOf('Parent gemini') < text.indexOf('Project gemini'), 'general first');
});

test('COMEDY.md keeps its place before GEMINI.md in the project; above the project the first name still wins', () => {
  const home = path.join(tmp, 'prec-home');
  const ws = path.join(home, 'app');
  write(path.join(ws, 'COMEDY.md'), 'Comedy rules.');
  write(path.join(ws, 'GEMINI.md'), 'Gemini rules.');
  write(path.join(home, 'COMEDY.md'), 'Parent comedy.');
  write(path.join(home, 'GEMINI.md'), 'Parent gemini.');
  const rules = discoverRules(ws, { home, managedDir: path.join(tmp, 'none') });
  assert.deepEqual(rules.map((r) => r.name), ['~/COMEDY.md', 'COMEDY.md', 'GEMINI.md']);
});

test('.cursor/rules/*.mdc: globs scope a rule to matching paths, alwaysApply keeps it in the prompt, description is kept', () => {
  const home = path.join(tmp, 'cursor-home');
  const ws = path.join(home, 'app');
  write(path.join(ws, '.cursor', 'rules', 'ts.mdc'), '---\ndescription: TypeScript style\nglobs: src/**/*.ts\nalwaysApply: false\n---\nTS: strict types.');
  write(path.join(ws, '.cursor', 'rules', 'always.mdc'), '---\ndescription: Always on\nglobs: **/*\nalwaysApply: true\n---\nAlways: be kind.');
  write(path.join(ws, '.cursor', 'rules', 'plain.mdc'), 'No front matter: plain rule.');
  write(path.join(ws, '.cursor', 'rules', 'notarule.txt'), 'ignored');
  const rules = discoverRules(ws, { home, managedDir: path.join(tmp, 'none') });
  const byName = Object.fromEntries(rules.map((r) => [r.name, r]));
  assert.deepEqual(byName['.cursor/rules/ts.mdc'].paths, ['src/**/*.ts']);
  assert.equal(byName['.cursor/rules/ts.mdc'].description, 'TypeScript style');
  assert.equal(byName['.cursor/rules/always.mdc'].paths, null, 'alwaysApply: true stays in the prompt');
  assert.equal(byName['.cursor/rules/plain.mdc'].paths, null);
  assert.ok(!byName['.cursor/rules/notarule.txt']);
  const text = rulesPromptText(rules);
  assert.match(text, /Always: be kind\./);
  assert.match(text, /plain rule/);
  assert.doesNotMatch(text, /TS: strict/, 'a glob-scoped rule is not in the prompt');
  assert.deepEqual(scopedRulesFor(rules, 'src/a/b.ts').map((r) => r.name), ['.cursor/rules/ts.mdc']);
  assert.deepEqual(scopedRulesFor(rules, 'src/a/b.js'), []);
});

test('.cursorrules, .windsurfrules and .github/copilot-instructions.md are project rules', () => {
  const home = path.join(tmp, 'dots-home');
  const ws = path.join(home, 'app');
  write(path.join(ws, '.cursorrules'), 'Cursor legacy rules.');
  write(path.join(ws, '.windsurfrules'), 'Windsurf rules.');
  write(path.join(ws, '.github', 'copilot-instructions.md'), 'Copilot rules.');
  const rules = discoverRules(ws, { home, managedDir: path.join(tmp, 'none') });
  assert.deepEqual(rules.map((r) => [r.scope, r.name]), [
    ['workspace', '.cursorrules'],
    ['workspace', '.windsurfrules'],
    ['workspace', '.github/copilot-instructions.md'],
  ]);
  const text = rulesPromptText(rules);
  assert.match(text, /Cursor legacy rules\.[\s\S]*Windsurf rules\.[\s\S]*Copilot rules\./);
});

test('the same text from two files is included once (content hash), imports still dedupe', () => {
  const home = path.join(tmp, 'dupe-home');
  const ws = path.join(home, 'app');
  write(path.join(ws, 'AGENTS.md'), 'Shared: one voice.');
  write(path.join(ws, 'GEMINI.md'), 'Shared: one voice.');
  write(path.join(ws, '.cursorrules'), 'Shared:   one voice.'); // whitespace differs, same content
  write(path.join(ws, 'CLAUDE.md'), '@AGENTS.md');
  const rules = discoverRules(ws, { home, managedDir: path.join(tmp, 'none') });
  assert.deepEqual(rules.map((r) => r.name), ['AGENTS.md']);
});

test('excludes still leave the new files out; managed ones stay; the size cap is kept', () => {
  const home = path.join(tmp, 'excl-home');
  const ws = path.join(home, 'app');
  const managed = path.join(tmp, 'excl-managed');
  write(path.join(managed, 'GEMINI.md'), 'Managed stays.');
  write(path.join(ws, '.cursorrules'), 'Skipped cursor.');
  write(path.join(ws, '.windsurfrules'), 'Skipped windsurf.');
  write(path.join(ws, 'GEMINI.md'), 'x'.repeat(30000));
  const rules = discoverRules(ws, { home, managedDir: managed, excludes: ['.cursorrules', '.windsurfrules'] });
  assert.deepEqual(rules.map((r) => [r.scope, r.name]), [['managed', path.join(managed, 'GEMINI.md')], ['workspace', 'GEMINI.md']]);
  assert.ok(rules[1].content.length <= 12000, 'MAX_TEXT cap kept');
});

test('frontMatter reads Cursor keys case-insensitively', () => {
  const { meta } = frontMatter('---\nalwaysApply: true\nglobs:\n  - "src/**"\ndescription: hi\n---\nbody');
  assert.equal(meta.alwaysapply, 'true');
  assert.deepEqual(meta.globs, ['src/**']);
  assert.equal(meta.description, 'hi');
});
