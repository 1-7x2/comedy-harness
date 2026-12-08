// Checks for rule discovery (lib/rules.js): only Comedy Harness's own rules files and AGENTS.md are read, never other
// AI tools' (CLAUDE.md, GEMINI.md, .cursor/rules, .cursorrules, .windsurfrules, .github/copilot-instructions.md);
// rule-folder front matter (alwaysApply / globs / description), content-hash dedupe, order and size caps kept.
// Run: node --test scripts/checks/rules-discovery.test.mjs. Nothing is downloaded; everything runs in a temporary folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverRules, rulesPromptText, scopedRulesFor, frontMatter } from '../../lib/rules.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-rules-discovery-'));
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
test.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

test("other AI tools' rules files are not read: in the project, the folders above, the managed folder or the home folder", () => {
  const home = path.join(tmp, 'other-home');
  const ws = path.join(home, 'code', 'app');
  const managed = path.join(tmp, 'other-managed');
  for (const dir of [managed, home, path.join(home, 'code'), ws]) for (const n of ['CLAUDE.md', 'GEMINI.md']) write(path.join(dir, n), `Other: ${n}.`);
  write(path.join(home, '.gemini', 'GEMINI.md'), 'Other: user gemini.');
  write(path.join(home, '.claude', 'CLAUDE.md'), 'Other: user claude.');
  write(path.join(home, '.claude', 'rules', 'style.md'), 'Other: user claude rule.');
  for (const rel of ['.cursorrules', '.windsurfrules', path.join('.github', 'copilot-instructions.md'), path.join('.claude', 'CLAUDE.md'),
    path.join('.claude', 'rules', 'x.md'), path.join('.cursor', 'rules', 'x.mdc'), 'CLAUDE.local.md']) write(path.join(ws, rel), 'Other: project.');
  write(path.join(ws, 'AGENTS.md'), 'Project: run npm test.');
  const rules = discoverRules(ws, { home, managedDir: managed });
  assert.deepEqual(rules.map((r) => [r.scope, r.name]), [['workspace', 'AGENTS.md']]);
  assert.doesNotMatch(rulesPromptText(rules), /Other:/);
});

test('COMEDY.md keeps its place before AGENTS.md in the project; above the project the first name wins', () => {
  const home = path.join(tmp, 'order-home');
  const ws = path.join(home, 'app');
  write(path.join(ws, 'COMEDY.md'), 'Comedy rules.');
  write(path.join(ws, 'AGENTS.md'), 'Agents rules.');
  write(path.join(home, 'COMEDY.md'), 'Parent comedy.');
  write(path.join(home, 'AGENTS.md'), 'Parent agents.');
  const rules = discoverRules(ws, { home, managedDir: path.join(tmp, 'none') });
  assert.deepEqual(rules.map((r) => r.name), ['~/COMEDY.md', 'COMEDY.md', 'AGENTS.md']);
});

test('rule folders: globs scope a rule to matching paths, alwaysApply keeps it in the prompt, description is kept', () => {
  const home = path.join(tmp, 'folder-home');
  const ws = path.join(home, 'app');
  write(path.join(ws, '.comedy', 'rules', 'ts.md'), '---\ndescription: TypeScript style\nglobs: src/**/*.ts\nalwaysApply: false\n---\nTS: strict types.');
  write(path.join(ws, '.comedy', 'rules', 'always.md'), '---\ndescription: Always on\nglobs: **/*\nalwaysApply: true\n---\nAlways: be kind.');
  write(path.join(ws, '.agents', 'rules', 'plain.md'), 'No front matter: plain rule.');
  write(path.join(ws, '.comedy', 'rules', 'notarule.txt'), 'ignored');
  write(path.join(ws, '.comedy', 'rules', 'cursor-style.mdc'), 'ignored too');
  const rules = discoverRules(ws, { home, managedDir: path.join(tmp, 'none') });
  const byName = Object.fromEntries(rules.map((r) => [r.name, r]));
  assert.deepEqual(byName['.comedy/rules/ts.md'].paths, ['src/**/*.ts']);
  assert.equal(byName['.comedy/rules/ts.md'].description, 'TypeScript style');
  assert.equal(byName['.comedy/rules/always.md'].paths, null, 'alwaysApply: true stays in the prompt');
  assert.equal(byName['.agents/rules/plain.md'].paths, null);
  assert.ok(!byName['.comedy/rules/notarule.txt'] && !byName['.comedy/rules/cursor-style.mdc']);
  const text = rulesPromptText(rules);
  assert.match(text, /Always: be kind\./);
  assert.match(text, /No front matter/);
  assert.doesNotMatch(text, /TS: strict/);
  assert.deepEqual(scopedRulesFor(rules, 'src/a/b.ts').map((r) => r.name), ['.comedy/rules/ts.md']);
});

test('the same text from two files is included once (content hash), imports still dedupe', () => {
  const home = path.join(tmp, 'dupe-home');
  const ws = path.join(home, 'app');
  write(path.join(ws, 'AGENTS.md'), 'Shared: one voice.');
  write(path.join(ws, '.comedy', 'rules', 'same.md'), 'Shared:   one voice.'); // whitespace differs, same content
  write(path.join(ws, '.comedy', 'COMEDY.md'), '@AGENTS.md'); // read after AGENTS.md, and only imports it: dropped
  const rules = discoverRules(ws, { home, managedDir: path.join(tmp, 'none') });
  assert.deepEqual(rules.map((r) => r.name), ['AGENTS.md']);
});

test('excludes leave files out; managed ones stay; the size cap is kept', () => {
  const home = path.join(tmp, 'excl-home');
  const ws = path.join(home, 'app');
  const managed = path.join(tmp, 'excl-managed');
  write(path.join(managed, 'COMEDY.md'), 'Managed stays.');
  write(path.join(ws, '.comedy', 'rules', 'a.md'), 'Skipped a.');
  write(path.join(ws, 'AGENTS.local.md'), 'Skipped notes.');
  write(path.join(ws, 'AGENTS.md'), 'x'.repeat(30000));
  const rules = discoverRules(ws, { home, managedDir: managed, excludes: ['.comedy/rules/a.md', 'AGENTS.local.md', '**/COMEDY.md'] });
  assert.deepEqual(rules.map((r) => [r.scope, r.name]), [['managed', path.join(managed, 'COMEDY.md')], ['workspace', 'AGENTS.md']]);
  assert.ok(rules[1].content.length <= 12000, 'MAX_TEXT cap kept');
});

test('frontMatter reads its keys case-insensitively', () => {
  const { meta } = frontMatter('---\nalwaysApply: true\nglobs:\n  - "src/**"\ndescription: hi\n---\nbody');
  assert.equal(meta.alwaysapply, 'true');
  assert.deepEqual(meta.globs, ['src/**']);
  assert.equal(meta.description, 'hi');
});
