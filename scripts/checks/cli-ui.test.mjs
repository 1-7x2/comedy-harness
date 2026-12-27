import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  theme,
  setColorEnabled,
  stripAnsi,
  visLen,
  renderJesterHat,
  renderBanner,
  renderRule,
  renderStatusBar,
  renderMarkdown,
  createMarkdownStream,
  summarizeToolArgs,
  formatToolCall,
  formatToolResult,
  formatApprovalBox,
  formatTodoList,
  renderContextBar,
  renderHelp,
} from '../../lib/cli-ui.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const LEGACY_COLOR_RE = /\x1b\[(?:31|32|33|34|35|36|91|92|93|94|95|96)m/;

test('cli-ui theme uses Comedy Harness pink-red palette with zero legacy purple/cyan/blue/yellow', () => {
  setColorEnabled(true, 'truecolor');
  assert.equal(theme.accent, '\x1b[38;2;237;37;83m');
  assert.equal(theme.accentSoft, '\x1b[38;2;244;103;138m');
  assert.equal(theme.ok, '\x1b[38;2;60;207;130m');
  assert.equal(theme.bad, '\x1b[38;2;255;90;106m');

  const sample = [
    renderBanner({ version: '1.0.0', model: { provider: 'ollama', name: 'gemma4:e4b' }, workspace: ROOT, mode: 'agent', perm: 'reads', gitBranch: 'main', skillsCount: 16, reaReady: true, mcpCount: 2, cols: 100 }),
    renderStatusBar({ mode: 'agent', perm: 'reads', model: { provider: 'ollama', name: 'gemma4:e4b' }, effort: 'on', cols: 100 }),
    renderHelp('1.0.0'),
    formatToolCall('read_file', { path: 'cli.js', offset: 1, limit: 40 }),
    formatToolResult('Read 40 lines', true, { fileChanges: [{ added: 5, removed: 2 }] }),
    renderContextBar(12000, 32768),
  ].join('\n');

  assert.doesNotMatch(sample, LEGACY_COLOR_RE);
  assert.match(sample, /\x1b\[38;2;237;37;83m/);
});

test('setColorEnabled(false) emits zero ANSI escape sequences anywhere', () => {
  setColorEnabled(false);
  try {
    const out = [
      renderBanner({ version: '1.0.0', model: { provider: 'ollama', name: 'gemma4:e4b' }, workspace: ROOT, mode: 'plan', perm: 'workspace', cols: 100 }),
      renderRule(80),
      renderStatusBar({ mode: 'plan', perm: 'workspace', model: { provider: 'ollama', name: 'gemma4:e4b' }, cols: 80 }),
      renderMarkdown('# Heading\n\n- **bold** and *italic* and `code` and [link](https://example.com)\n\n```js\nconst x = 1;\n```'),
      formatToolCall('run_command', { command: 'node --test' }),
      formatToolResult('Error: failed', false),
      formatApprovalBox({ reason: 'DOWNLOAD DETECTED', tool: 'run_command', args: { command: 'npm i foo' } }).banner,
      formatTodoList([{ content: 'Step 1', status: 'completed' }, { content: 'Step 2', status: 'in_progress' }]),
      renderContextBar(8000, 32000),
      renderHelp('1.0.0'),
    ].join('\n');
    assert.doesNotMatch(out, /\x1b/);
  } finally {
    setColorEnabled(true, 'truecolor');
  }
});

test('jester hat mascot has 8 uniform 18-column rows with transparent empty cells', () => {
  setColorEnabled(true, 'truecolor');
  const hat = renderJesterHat(true);
  assert.equal(hat.length, 8);
  for (const row of hat) {
    assert.equal(visLen(row), 18);
  }
  // Empty corner cells on the top row are plain spaces without any background color escape.
  assert.match(hat[0], /^ {8}\x1b\[38;/);
  assert.match(hat[0], /\x1b\[0m {8}$/);
});

test('renderBanner and renderStatusBar respect terminal width across 120, 80, 68, and 50 cols', () => {
  setColorEnabled(true, 'truecolor');
  const model = { provider: 'anthropic', name: 'claude-sonnet-4-6-with-a-very-long-model-identifier' };
  for (const cols of [120, 80, 68, 50]) {
    const b = renderBanner({ version: '1.0.0', model, workspace: 'C:\\Users\\VICTUS\\Downloads\\Epik Project\\Comedy Harness\\deep\\nested\\folder', mode: 'boost', perm: 'workspace', effort: 'high', gitBranch: 'feature/cool-cli', skillsCount: 16, reaReady: true, mcpCount: 3, cols });
    const plain = stripAnsi(b);
    assert.match(plain, /\/help/);
    assert.match(plain, /@file/);
    assert.match(plain, /\/exit/);
    assert.doesNotMatch(b, LEGACY_COLOR_RE);
    for (const line of b.split('\n')) {
      assert.ok(visLen(line) <= cols, `banner line exceeded ${cols} cols (${visLen(line)}): ${stripAnsi(line)}`);
    }
    const s = renderStatusBar({ mode: 'boost', perm: 'workspace', model, effort: 'high', countdown: '18.2k until auto-compact', vim: true, vimNormal: true, fast: true, cols });
    assert.ok(visLen(s) <= cols, `status bar exceeded ${cols} cols (${visLen(s)}): ${stripAnsi(s)}`);
  }
});

test('renderMarkdown and createMarkdownStream produce identical styled output', () => {
  setColorEnabled(true, 'truecolor');
  const md = [
    '# Title',
    '## Subtitle',
    '',
    'Paragraph with **bold**, *italic*, ~~old~~, `inlineCode`, and [Comedy](https://example.com).',
    '',
    '> Quoted note here',
    '- bullet one',
    '1. numbered one',
    '',
    '```js',
    '// comment',
    'const msg = "hello";',
    'return 42;',
    '```',
  ].join('\n');

  const whole = renderMarkdown(md, { cols: 100 });
  let streamed = '';
  const stream = createMarkdownStream((s) => { streamed += s; }, { color: true, cols: 100 });
  for (let i = 0; i < md.length; i += 3) stream.push(md.slice(i, i + 3));
  stream.flush();

  assert.equal(streamed, whole);
  assert.doesNotMatch(whole, LEGACY_COLOR_RE);
  assert.match(stripAnsi(whole), /╭─ js ─+/);
  assert.match(stripAnsi(whole), /╰─+/);
});

test('summarizeToolArgs and formatApprovalBox preserve CLI test contracts', () => {
  setColorEnabled(true, 'truecolor');
  assert.equal(summarizeToolArgs('read_file', { path: 'cli.js', offset: 10, limit: 25 }), 'cli.js (10:+25)');
  assert.equal(summarizeToolArgs('web_search', { query: 'comedy harness' }), '"comedy harness"');

  const dl = formatApprovalBox({ reason: 'DOWNLOAD DETECTED', tool: 'run_command', args: { command: 'npm install chalk' }, note: 'Downloads a package' });
  assert.match(stripAnsi(dl.banner), /DOWNLOAD DETECTED/);
  assert.match(stripAnsi(dl.ask), /^  \[DOWNLOAD DETECTED\] Allow run_command\? \(y\/N\): $/);

  const wr = formatApprovalBox({ reason: 'WRITE/EXEC', tool: 'write_file', args: { path: 'a.txt' } });
  assert.match(stripAnsi(wr.ask), /^  \[WRITE\/EXEC\] Allow write_file\? \(y\/N\): $/);
});

test('cli.js subprocess smoke checks (--help, --version, projects, skills, piped /exit)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-ui-'));
  try {
    const env = { ...process.env, COMEDY_DATA: dir, COMEDY_NO_LISTEN: '1' };
    const helpColored = spawnSync(process.execPath, ['cli.js', '--help'], { cwd: ROOT, env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor', FORCE_COLOR: '1' }, encoding: 'utf8' }); // (a terminal on macOS or Linux says itself that it has all colors)
    assert.equal(helpColored.status, 0);
    assert.match(helpColored.stdout, /\x1b\[38;2;237;37;83m/);
    assert.doesNotMatch(helpColored.stdout, LEGACY_COLOR_RE);

    const helpPlain = spawnSync(process.execPath, ['cli.js', '--help'], { cwd: ROOT, env: { ...env, NO_COLOR: '1' }, encoding: 'utf8' });
    assert.equal(helpPlain.status, 0);
    assert.doesNotMatch(helpPlain.stdout, /\x1b/);

    const ver = spawnSync(process.execPath, ['cli.js', '--version'], { cwd: ROOT, env, encoding: 'utf8' });
    assert.equal(ver.status, 0);
    assert.match(ver.stdout, /comedy-harness/);

    const proj = spawnSync(process.execPath, ['cli.js', 'projects'], { cwd: ROOT, env, encoding: 'utf8' });
    assert.equal(proj.status, 0);

    const skills = spawnSync(process.execPath, ['cli.js', 'skills'], { cwd: ROOT, env, encoding: 'utf8' });
    assert.equal(skills.status, 0);

    const repl = spawnSync(process.execPath, ['cli.js', 'chat'], { cwd: ROOT, env, input: '/help\n/exit\n', encoding: 'utf8' });
    assert.equal(repl.status, 0);
    assert.doesNotMatch(repl.stdout, /\x1b\[2A|\x1b7|\x1b8/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the Cloud badge has the same color as the Local badge', () => {
  setColorEnabled(true);
  const badge = (model, word) => new RegExp(`((?:\\x1b\\[[\\d;]*m)+) ${word} \\x1b`).exec(renderBanner({ version: '1.0.0', model, workspace: ROOT, mode: 'agent', perm: 'reads', cols: 120 }))?.[1];
  const local = badge({ provider: 'ollama', name: 'gemma4:e4b' }, 'Local'); const cloud = badge({ provider: 'anthropic', name: 'claude-opus-5-6' }, 'Cloud');
  assert.ok(local && cloud); assert.equal(cloud, local);
  setColorEnabled(false);
});
