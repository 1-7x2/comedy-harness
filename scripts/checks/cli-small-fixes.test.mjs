// Small fixes in the terminal app (cli.js + lib/cli-ui.js): one check per fix.
// Bug 10: comedy mcp serve names the real flag (--perm) and applies --allow rules before serving.
// Bug 11: createMarkdownStream with color off reads ```ui blocks the way renderMarkdown does.
// Bug 12: renderHelp lists every registered command and says upgrade gets the newest verified release.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderMarkdown, createMarkdownStream, renderHelp, setColorEnabled } from '../../lib/cli-ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-small-fixes-'));
const closers = [];
after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true }); });
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const quiet = { COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1' };
const stripAnsi = (s) => String(s).replace(/\x1b\[[\d;?]*[ -/]*[@-~]/g, '');

// A scratch home/data/folder for a spawned cli.js: never the real user data or registry.
function scratch(name) {
  const base = dir(name);
  const env = {
    ...process.env, ...quiet,
    USERPROFILE: dir(name, 'home'), HOME: dir(name, 'home'),
    COMEDY_DATA: dir(name, 'data'), COMEDY_OUTPUT_DIR: dir(name, 'out'),
    COMEDY_OBSIDIAN_DATA_BASE: dir(name, 'obs'),
    COMEDY_POLICY_FILE: path.join(base, 'nopolicy.json'), COMEDY_MANAGED_DIR: path.join(base, 'nomanaged'),
  };
  delete env.NO_COLOR;
  return { base, env, ws: dir(name, 'ws') };
}

// Feed lines to `cli.js mcp serve` on stdin and read the one JSON-RPC answer per id from stdout.
async function mcpServe(sc, args, calls) {
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'mcp', 'serve', '-C', sc.ws, ...args], {
    env: sc.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  let out = ''; let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const code = await new Promise((resolve) => {
    const t = setTimeout(() => { child.kill(); resolve(-1); }, 60000);
    child.on('close', (c) => { clearTimeout(t); resolve(c); });
    const lines = [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, ...calls.map((c, i) => ({ jsonrpc: '2.0', id: i + 2, method: 'tools/call', params: { name: c.name, arguments: c.args } }))];
    child.stdin.end(`${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
  });
  const byId = new Map();
  for (const line of out.split(/\r?\n/)) { if (!line.trim()) continue; try { const j = JSON.parse(line); if (j.id !== undefined) byId.set(j.id, j); } catch { /* not protocol */ } }
  return { code, byId, err, out };
}

test('Bug 10: comedy mcp serve applies --allow rules and names --perm (not --permission-mode)', { timeout: 120000 }, async () => {
  const sc = scratch('mcp-serve');
  // Under the read-only preset, --allow write_file lets the write run; run_command has no rule, so it is refused.
  const r = await mcpServe(sc, ['--perm', 'reads', '--allow', 'write_file'], [
    { name: 'write_file', args: { path: 'allowed.txt', content: 'ok\n' } },
    { name: 'run_command', args: { command: 'echo hi' } },
  ]);
  assert.equal(r.code, 0, r.err);
  const wrote = r.byId.get(2);
  assert.ok(wrote?.result && !wrote.result.isError, JSON.stringify(wrote));
  assert.equal(fs.readFileSync(path.join(sc.ws, 'allowed.txt'), 'utf8'), 'ok\n', 'the --allow rule let write_file run');
  const refused = r.byId.get(3);
  assert.equal(refused?.result?.isError, true, JSON.stringify(refused));
  const said = refused.result.content[0].text;
  assert.match(said, /--perm turbo/);
  assert.doesNotMatch(said, /--permission-mode/);
  assert.match(said, /--allow/);
});

test('Bug 11: createMarkdownStream with color off turns ```ui blocks into plain Markdown, never raw JSON', () => {
  const REPLY = 'Here:\n\n```ui\n[{"type":"list","numbered":true,"items":[{"title":"A","badge":"Best","text":"good","url":"https://a.example"}]},{"type":"slider","id":"n","label":"N","min":0,"max":9,"value":3},{"type":"value","label":"Sum","formula":"n+1"}]\n```\n\nBye.\n\n```js\nconst a = 1;\n```';
  setColorEnabled(false);
  try {
    let out = '';
    const st = createMarkdownStream((s) => { out += s; }, { color: false, cols: 80 });
    for (const c of REPLY) st.push(c); // one character at a time, as a model streams
    st.flush();
    assert.doesNotMatch(out, /```ui|"type"/, 'no raw ui block or JSON in the plain stream');
    assert.match(out, /1\. \*\*\[A\]\(https:\/\/a\.example\)\*\* \(Best\): good/);
    assert.match(out, /Sum: \*\*4\*\*/);
    assert.match(out, /Bye\./);
    assert.match(out, /```js\nconst a = 1;\n```/, 'other code blocks stay as written');
    assert.doesNotMatch(out, /\x1b/, 'no color, no ANSI');
    // Same text renderMarkdown gives with color off (the stream breaks lines as they come).
    const whole = renderMarkdown(REPLY, { cols: 80 });
    assert.equal(out.replace(/\n{3,}/g, '\n\n'), whole.replace(/\n{3,}/g, '\n\n'));

    // Plain text without ui blocks passes through as written (no styling).
    let plain = '';
    const ps = createMarkdownStream((s) => { plain += s; }, { color: false, cols: 80 });
    ps.push('plain **bold** line\nnext');
    ps.flush();
    assert.equal(plain, 'plain **bold** line\nnext');
  } finally {
    setColorEnabled(true, 'truecolor');
  }
});

test('Bug 12: renderHelp lists every registered command and says upgrade gets the newest verified release', () => {
  const help = stripAnsi(renderHelp('1.0.0', { cols: 80 }));
  const lines = help.split('\n');
  const chat = lines.find((l) => /^ {2}chat\s/.test(l));
  assert.ok(chat, 'help lists chat');
  const col = chat.indexOf('Start');
  const expected = [
    ['doctor', 'Setup check: tools, Git, GitHub and environments'],
    ['env [sub]', 'List saved environments, discover hosts, or test one'],
    ['pr [list|N|status]', 'GitHub pull requests: list, one number or status'],
    ['ci-init [--dry-run]', 'Write a GitHub Actions workflow for /comedy mentions'],
    ['models', 'List the models this PC can use now (--json)'],
    ['trust [sub]', 'Folder trust: list, allow, session, restrict or revoke'],
    ['providers check', 'Check cloud providers with a key (real requests)'],
    ['upgrade', 'Update Comedy Harness to the newest verified release'],
  ];
  for (const [name, text] of expected) {
    const line = lines.find((l) => l.startsWith(`  ${name} `));
    assert.ok(line, `help lists ${name}`);
    assert.equal(line.indexOf(text), col, `${name} description lines up with the other commands`);
    assert.ok(line.length <= 80, `help line for ${name} is ${line.length} cols (over 80): ${line}`);
  }
  assert.doesNotMatch(help, /main branch/, 'upgrade no longer says it follows the main branch');
});
