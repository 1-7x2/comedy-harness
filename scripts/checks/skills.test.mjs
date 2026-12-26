// Checks for skills (2026-11-28): the front matter other agent apps write too (lib/skills.js), .agents/skills
// folders (not Claude Code's .claude/skills), overrides, what find_guide hands the app (fork, tool lists, model, thinking), path hints, a guide's own
// hooks, !`command` lines, and the check-up (/skill-doctor).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSkill, toolList, expandSkillShell, doctorSkills, fill, skillFront } from '../../lib/skills.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-skills-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

test('front matter: lists, folded text, the fields other apps use', () => {
  const f = skillFront('---\nname: x\ndescription: >-\n  one\n  two\nallowed-tools: [Bash, Read]\npaths:\n  - src/**/*.ts\n  - "*.md"\nmetadata:\n  a: b\n---\nBody');
  assert.deepEqual([f.meta.description, f.meta['allowed-tools'], f.meta.paths, f.body], ['one two', ['Bash', 'Read'], ['src/**/*.ts', '*.md'], 'Body']);
  const file = path.join(tmp, 'g', 'my-guide', 'SKILL.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const k = parseSkill('---\nname: my-guide\ndescription: Reviews TypeScript changes before a commit\ndisable-model-invocation: true\nallowed-tools: Bash(git diff:*), Read, Grep\ndisallowed-tools: WebFetch\nmodel: ollama:qwen2.5-coder:7b\neffort: high\ncontext: fork\nagent: reviewer\npaths: src/**/*.ts\n---\n# Steps\nLook at !`git status` first.', file, 'user');
  assert.equal(k.autoinvoke, false);
  assert.deepEqual([k.allowedTools, k.skippedTools, k.disallowedTools], [['read_file', 'search_files'], ['Bash(git diff:*)'], ['web_fetch']], 'a narrowed entry is left out, never widened');
  assert.deepEqual([k.model, k.effort, k.fork, k.agent, k.paths, k.shell], ['ollama:qwen2.5-coder:7b', 'high', true, 'reviewer', ['src/**/*.ts'], true]);
  assert.equal(parseSkill('No front matter. Just text.', file, 'user').description, 'No front matter. Just text.');
  assert.equal(parseSkill('Avoid `!`, `^`, `&` in names.', file, 'builtin').shell, false, 'a ! in backticks is not a command');
  assert.deepEqual(toolList('Edit Write, Glob').tools, ['edit_file', 'write_file', 'search_files']);
});

test('!`command` lines: the output, or why it did not run', async () => {
  const out = await expandSkillShell('Branch: !`git branch --show-current`\nNot: `!`, `^`\nAlso !`rm -rf /`', async (cmd) => { if (cmd.startsWith('rm')) throw new Error('commands ask first in this chat'); return `ran ${cmd}`; });
  assert.match(out, /\$ git branch --show-current\nran git branch --show-current/);
  assert.match(out, /\$ rm -rf \/\n\(not run: commands ask first in this chat\)/);
  assert.match(out, /Not: `!`, `\^`/);
});

test('the check-up names problems, warnings and notes, in templates the app translates', () => {
  const ok = parseSkill('---\nname: fine-guide\ndescription: Explains how to cut a release of this project\n---\nSteps.', path.join(tmp, 'a', 'fine-guide', 'SKILL.md'), 'user');
  const bad = parseSkill('---\nname: Bad Name\nallowed-tools: Teleport\neffort: maximum\nfoo: 1\n---\n', path.join(tmp, 'a', 'bad', 'SKILL.md'), 'workspace');
  const f = doctorSkills([ok, bad], [{ name: 'fine-guide', path: 'x/SKILL.md', by: 'y/SKILL.md', bySource: 'user' }], { known: (t) => ['read_file'].includes(t) });
  const of = (n) => f.filter((x) => x.skill === n).map((x) => `${x.level}: ${fill(x)}`).join('\n');
  assert.match(of('Bad Name'), /problem: The guide has no text/);
  assert.match(of('Bad Name'), /“Teleport” in its tool lists isn’t a Comedy Harness tool/);
  assert.match(of('Bad Name'), /allowed-tools is ignored here/);
  assert.match(of('Bad Name'), /effort “maximum”/);
  assert.match(of('Bad Name'), /doesn’t use: foo/);
  assert.match(of('fine-guide'), /warning: Two guides are called “fine-guide”/);
  assert.ok(f.every((x) => !/\{\d\}/.test(fill(x))));
});

test('the server: .agents/skills (not .claude/skills), overrides, find_guide meta, path hints, a guide\'s hooks, the check-up', { timeout: 60000 }, async () => {
  const ws = path.join(tmp, 'ws');
  const home = path.join(tmp, 'home');
  const mk = (dir, text, hooks) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'SKILL.md'), text); if (hooks) fs.writeFileSync(path.join(dir, 'hooks.json'), JSON.stringify(hooks)); };
  mk(path.join(ws, '.claude', 'skills', 'claude-only'), ['---', 'name: claude-only', 'description: Only in Claude Code', '---', 'Not read here.', ''].join('\n'));
  mk(path.join(ws, '.agents', 'skills', 'ts-review'), '---\nname: ts-review\ndescription: Reviews TypeScript files in this project\nallowed-tools: Bash\ndisallowed-tools: WebFetch\ncontext: fork\npaths: src/**/*.ts\n---\nCheck the types.\n', { hooks: { PreToolUse: [{ command: 'echo project-guide-hook' }] } });
  mk(path.join(home, '.agents', 'skills', 'release'), '---\nname: release\ndescription: How to cut a release of any project\nallowed-tools: Bash, Edit\nmodel: ollama:qwen2.5:3b\neffort: low\n---\nTag it. Status: !`echo from-shell`\n', { hooks: { PreToolUse: [{ command: 'echo user-guide-hook' }] } });
  fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'src', 'a.ts'), 'export const a = 1;\n');
  const port = 7700 + Math.floor(Math.random() * 80);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, USERPROFILE: home, HOME: home, COMEDY_PORT: String(port), COMEDY_DATA: path.join(tmp, 'data'), COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const H = { 'x-comedy': '1', 'content-type': 'application/json' };
    const post = async (p, body) => (await fetch(`${base}${p}`, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
    const get = async (p) => (await fetch(`${base}${p}`, { headers: H })).json();
    const q = `workspace=${encodeURIComponent(ws)}`;
    const cust = await get(`/api/customizations?${q}`);
    const names = cust.skills.map((k) => k.name);
    assert.ok(names.includes('ts-review') && names.includes('release'), names.join(','));
    assert.ok(!names.includes('claude-only'), "Claude Code's .claude/skills is not read");
    // find_guide: a project's guide cannot allow tools; yours can, and !`command` runs only when commands may run
    let r = await post('/api/tools/find_guide', { args: { query: 'ts-review' }, workspace: ws, sessionId: 's1', preset: 'all' });
    assert.deepEqual(r.meta.skill, { name: 'ts-review', source: 'workspace', fork: true, agent: '', allowedTools: [], disallowedTools: ['web_fetch'], model: '', effort: '' });
    r = await post('/api/tools/find_guide', { args: { query: 'release' }, workspace: ws, sessionId: 's1', preset: 'reads' });
    assert.deepEqual([r.meta.skill.allowedTools, r.meta.skill.model, r.meta.skill.effort], [['run_command', 'edit_file'], 'ollama:qwen2.5:3b', 'low']);
    assert.match(r.output, /\$ echo from-shell\n\(not run: commands ask first in this chat\)/);
    r = await post('/api/tools/find_guide', { args: { query: 'release' }, workspace: ws, sessionId: 's1', preset: 'all' });
    assert.match(r.output, /\$ echo from-shell\nfrom-shell/);
    // path hints: once per chat
    r = await post('/api/tools/read_file', { args: { path: 'src/a.ts' }, workspace: ws, sessionId: 's2', preset: 'reads' });
    assert.match(r.output, /The guide ts-review is made for files like src\/a\.ts/);
    r = await post('/api/tools/read_file', { args: { path: 'src/a.ts' }, workspace: ws, sessionId: 's2', preset: 'reads' });
    assert.doesNotMatch(r.output, /The guide ts-review/);
    // a guide's hooks while it is in use: yours run, a project's waits for your OK
    const hooks = (await get(`/api/hooks?${q}&skills=release,ts-review`)).hooks;
    assert.deepEqual(hooks.map((h) => [h.source, h.trusted]).sort(), [['project', false], ['skill', true]]);
    assert.deepEqual((await get(`/api/hooks?${q}`)).hooks, [], 'not while no guide is in use');
    // overrides
    await post('/api/customizations', { action: 'skill_override', name: 'release', override: { description: 'My own words', autoinvoke: false, effort: 'high' }, workspace: ws });
    const rel = (await get(`/api/customizations?${q}`)).skills.find((k) => k.name === 'release');
    assert.deepEqual([rel.description, rel.autoinvoke, rel.effort, rel.overridden], ['My own words', false, 'high', true]);
    await post('/api/customizations', { action: 'skill_override', name: 'release', override: null, workspace: ws });
    assert.equal((await get(`/api/customizations?${q}`)).skills.find((k) => k.name === 'release').description, 'How to cut a release of any project');
    // the check-up
    const doc = await get(`/api/skills/doctor?${q}`);
    assert.ok(doc.findings.some((f) => f.skill === 'ts-review' && /allowed-tools is ignored/.test(f.text)));
    assert.ok(doc.findings.some((f) => f.skill === 'release' && /!`command`/.test(f.text)));
  } finally { child.kill(); }
});
