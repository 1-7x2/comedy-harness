// Roadmap round 2 (2026-12-08): next-message ghost suggestions (public/ghost.js) and inline widgets in the chat
// (create_artifact placement "inline", lib/artifactkit.js inlineWidget, /api/artifact-view with inline).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ghostWanted, ghostMessages, cleanGhost, GHOST_SYSTEM } from '../../public/ghost.js';
import { inlineWidget, INLINE_THEME, INLINE_MAX } from '../../lib/artifactkit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('ghost: wanted for cloud models by default, local models only when asked', () => {
  const cloud = { provider: 'anthropic', name: 'claude-x' };
  const locals = [
    { provider: 'ollama', name: 'gemma4:e4b' },
    { provider: 'local-strata-qwen4', name: 'qwen4-35b', local: true },
    { provider: 'lmstudio', name: 'qwen2.5' },
    { provider: 'llamacpp', name: 'llama-3b' },
    { provider: 'llamacpp-router', name: 'gemma-4b' },
    { provider: 'vllm', name: 'mistral' },
    { provider: 'custom-box', name: 'm', local: true },
  ];
  assert.equal(ghostWanted({}, cloud), true);
  assert.equal(ghostWanted({ ghostSuggest: false }, cloud), false);
  for (const local of locals) {
    assert.equal(ghostWanted({}, local), false, `${local.provider} off by default`);
    assert.equal(ghostWanted({ ghostSuggestLocal: true }, local), true, `${local.provider} on when asked`);
    assert.equal(ghostWanted({ ghostSuggest: false, ghostSuggestLocal: true }, local), false, `${local.provider} respects master switch`);
  }
  assert.equal(ghostWanted({}, null), false);
});

test('ghost: the small request holds only the last message and the end of the reply', () => {
  assert.equal(ghostMessages([]), null);
  assert.equal(ghostMessages([{ role: 'user', content: 'hi' }]), null);
  const long = 'x'.repeat(5000);
  const msgs = ghostMessages([
    { role: 'user', content: 'first question' },
    { role: 'assistant', content: 'first answer' },
    { role: 'user', content: 'hidden', hidden: true },
    { role: 'user', content: [{ type: 'text', text: 'make the tests pass' }] },
    { role: 'assistant', content: `${long}END` },
    { role: 'tool', content: 'tool output' },
  ]);
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].content, GHOST_SYSTEM);
  assert.match(msgs[1].content, /^User: make the tests pass/);
  assert.match(msgs[1].content, /END\n\nThe user's next message:$/);
  assert.ok(!msgs[1].content.includes('first question'));
  assert.ok(msgs[1].content.length < 4700, 'the reply is cut to its end');
});

test('ghost: only a usable one-line message is kept', () => {
  assert.equal(cleanGhost('Run the tests again'), 'Run the tests again');
  assert.equal(cleanGhost('"Run the tests again"\nbecause they failed'), 'Run the tests again');
  assert.equal(cleanGhost('User: add a dark mode toggle'), 'add a dark mode toggle');
  assert.equal(cleanGhost('<think>hmm</think>  ¿Puedes añadir pruebas?'), '¿Puedes añadir pruebas?');
  assert.equal(cleanGhost('「テストを実行して」'), 'テストを実行して');
  assert.equal(cleanGhost('NONE'), '');
  assert.equal(cleanGhost('none.'), '');
  assert.equal(cleanGhost(''), '');
  assert.equal(cleanGhost('Sure, here is the fix you asked for'), '', 'an answer, not a guess');
  assert.equal(cleanGhost('I can help with that'), '');
  assert.equal(cleanGhost('word '.repeat(30)), '', 'too long');
  assert.equal(cleanGhost('fix the bug', 'Fix the bug'), '', 'the same message again');
});

test('inline widgets: the theme and the height script go in before the page', () => {
  const full = inlineWidget('<!doctype html><html><head><title>t</title><style>body{color:red}</style></head><body>hi</body></html>');
  assert.ok(full.indexOf('--ch-accent:#ed2553') < full.indexOf('body{color:red}'), "the page's own CSS comes after, so it wins");
  assert.match(full, /comedyInlineHeight/);
  assert.match(full, /^<!doctype html><html><head><style>/);
  assert.match(inlineWidget('<html><body>x</body></html>'), /^<!doctype html><html><head><style>.*<\/script><\/head><body>x/s, 'a doctype is added (quirks mode would stretch the body)');
  assert.match(inlineWidget('<!DOCTYPE html><div>x</div>'), /^<!DOCTYPE html><style>/);
  const frag = inlineWidget('<div id="a">x</div>');
  assert.ok(frag.startsWith(`<!doctype html>${INLINE_THEME}`));
  assert.ok(frag.endsWith('<div id="a">x</div>'));
  for (const v of ['--ch-bg', '--ch-panel', '--ch-text', '--ch-muted', '--ch-line', '--ch-accent-2', '--ch-ok', '--ch-bad', '--ch-font', '--ch-mono']) assert.ok(INLINE_THEME.includes(`${v}:`), v);
  assert.ok(!/#(7ab7ff|0000ff|800080)/i.test(INLINE_THEME), 'no blue or purple');
  assert.equal(INLINE_MAX, 450);
});

test('server: create_artifact inline and the inline page it serves', { timeout: 90000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-inline-'));
  const port = 8300 + Math.floor(Math.random() * 100);
  const data = path.join(tmp, 'data');
  const ws = path.join(tmp, 'project');
  fs.mkdirSync(path.join(data, 'sessions'), { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, COMEDY_ART_SCHEME: '', COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_SCRATCH_DIR: path.join(tmp, 'scratch'), COMEDY_PORT: String(port), COMEDY_DATA: data, COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_NO_OLLAMA_START: '1',
      COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_POLICY_FILE: path.join(tmp, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ready = new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 30000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
  const call = async (p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const tool = (args) => call('/api/tools/create_artifact', { args, workspace: ws, sessionId: 'inline-test', preset: 'full', grants: ['create_artifact'], approval: 'test' });
  try {
    await ready;
    const html = '<style>.o{color:var(--ch-accent)}</style><input type="range" id="r"><span class="o" id="o"></span><script>r.oninput=()=>o.textContent=r.value</script>';
    const made = await tool({ title: 'Radius slider', type: 'html', content: html, placement: 'inline' });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const meta = made.body.meta?.artifact;
    assert.equal(meta?.placement, 'inline', JSON.stringify(made.body).slice(0, 400));
    assert.match(String(made.body.output ?? made.body.text ?? ''), /shown inline in the chat/);
    // Only html, chart, table and mermaid can be inline; a report still opens in the pane, and the model is told.
    const report = await tool({ title: 'Long report', type: 'markdown', content: '# Report', placement: 'inline' });
    assert.equal(report.body.meta?.artifact?.placement, undefined);
    assert.match(String(report.body.output ?? report.body.text ?? ''), /could not be shown inline/);
    // The default stays the pane.
    assert.equal((await tool({ title: 'Plain', type: 'html', content: '<p>x</p>' })).body.meta?.artifact?.placement, undefined);

    // The inline page: the app's colours, the height script, and a policy that reaches no network.
    const view = await call('/api/artifact-view', { content: html, title: 'Radius slider', runtime: true, inline: true });
    assert.equal(view.status, 200);
    const page = await fetch(view.body.url);
    const csp = page.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /connect-src 'none'/);
    const text = await page.text();
    assert.match(text, /--ch-accent:#ed2553/);
    assert.match(text, /comedyInlineHeight/);
    assert.match(text, /window\.comedy=/, 'the window.comedy runtime is there for html');
    const chart = await call('/api/artifact-view', { content: JSON.stringify({ type: 'bar', data: { labels: ['a'], datasets: [{ label: 'x', data: [1] }] } }), kind: 'chart', title: 'c', inline: true });
    assert.match(await (await fetch(chart.body.url)).text(), /comedyInlineHeight/);
    // Without inline nothing changes for the pane.
    const pane = await call('/api/artifact-view', { content: html, title: 'Radius slider', runtime: true });
    assert.ok(!/comedyInlineHeight/.test(await (await fetch(pane.body.url)).text()));
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* later */ }
  }
});
