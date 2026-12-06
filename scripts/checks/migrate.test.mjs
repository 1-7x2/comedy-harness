// Checks for Step 32.2: migration from other AI tools (lib/migrate.js) — the TOML subset parser, the plan
// (imports + conflicts) against fixture homes for Claude Code, Cursor, Windsurf, Codex, OpenCode, Gemini CLI,
// the apply into Comedy Harness's own formats (sources never changed, idempotent), and the two API routes.
// Nothing touches the real home folder; nothing is downloaded. Run: node --test scripts/checks/migrate.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseTomlSubset, migratePlan, migrateApply, mcpEntryFrom } from '../../lib/migrate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-migrate-check-'));
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

// A fixture home with every source's config, and a project workspace.
function fixtureHome(tag) {
  const home = path.join(tmp, `${tag}-home`);
  const ws = path.join(home, 'proj');
  write(path.join(home, '.claude', 'settings.json'), JSON.stringify({ mcpServers: { 'settings-srv': { command: 'node', args: ['s.js'] } } }));
  write(path.join(home, '.claude.json'), JSON.stringify({
    mcpServers: {
      filesystem: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:\\tmp'] },
      'remote-bridge': { command: 'npx', args: ['-y', 'mcp-remote', 'https://bridge.example/mcp', '--header', 'Authorization: Bearer t'] },
    },
    projects: { [ws]: { mcpServers: { projonly: { url: 'https://mcp.example/mcp' } } } },
  }));
  write(path.join(home, '.claude', 'skills', 'pdf', 'SKILL.md'), '---\nname: pdf\ndescription: PDF work\n---\nDo PDF things.');
  write(path.join(home, '.claude', 'commands', 'deploy.md'), '---\ndescription: Deploy the app\n---\nDeploy it. $ARGUMENTS');
  write(path.join(home, '.claude', 'agents', 'tester.md'), '---\nname: tester\ndescription: Writes tests\n---\nYou write tests.');
  write(path.join(home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { context7: { command: 'npx', args: ['-y', '@upstash/context7-mcp'] } } }));
  write(path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), JSON.stringify({ mcpServers: { windsrv: { serverUrl: 'https://w.example/mcp' } } }));
  write(path.join(home, '.codex', 'config.toml'), '# Codex config\n[mcp_servers.fetch]\ncommand = "uvx"\nargs = [\n  "mcp-server-fetch",\n]\nenv = { KEY = "v" }\n\n[mcp_servers.other]\ncommand = "node"\nargs = ["o.js"] # inline comment\nenabled = true\n');
  write(path.join(home, '.codex', 'prompts', 'fix.md'), 'Fix the bug described below.');
  write(path.join(home, '.codex', 'AGENTS.md'), 'Codex global instructions.');
  write(path.join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify({
    mcp: { ocsrv: { type: 'local', command: ['node', 'oc.js'], environment: { A: '1' } }, ocremote: { type: 'remote', url: 'https://oc.example/mcp', headers: { Authorization: 'Bearer x' } }, off: { type: 'local', command: ['nope'], enabled: false } },
    agent: { helper: { description: 'A helper', prompt: 'You help.', model: 'ollama/qwen3:8b', tools: { write: true, bash: false } } },
    command: { ship: { template: 'Ship it $ARGUMENTS', description: 'Ship' } },
  }));
  write(path.join(home, '.gemini', 'settings.json'), JSON.stringify({ mcpServers: { gemsrv: { command: 'gemini-mcp' } } }));
  write(path.join(home, '.gemini', 'GEMINI.md'), 'Gemini user rules.');
  write(path.join(ws, '.mcp.json'), JSON.stringify({ mcpServers: { wsmcp: { command: 'node', args: ['w.js'] } } }));
  write(path.join(ws, '.cursor', 'rules', 'ts.mdc'), '---\nglobs: src/**/*.ts\n---\nTS: strict types.');
  write(path.join(ws, '.cursorrules'), 'Cursor legacy rules.');
  write(path.join(ws, '.windsurfrules'), 'Windsurf rules.');
  write(path.join(ws, 'GEMINI.md'), 'Project gemini rules.');
  write(path.join(ws, 'opencode.json'), JSON.stringify({ command: { local: { template: 'Do local things' } } }));
  return { home, ws };
}
const baseSettings = () => ({ skills: [{ name: 'review', description: 'd', prompt: 'p' }], customizations: { mcpServers: [{ name: 'filesystem', command: 'existing' }], customRules: [] } });
const snapshot = (dir) => {
  const out = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else out[f] = fs.readFileSync(f, 'utf8'); } };
  walk(dir);
  return out;
};

test.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

test('parseTomlSubset: sections, strings, numbers, booleans, arrays (multi-line), inline tables, comments', () => {
  const t = parseTomlSubset('# top\nmodel = "gpt-5"\ncount = 3\non = true\n\n[mcp_servers.fetch]\ncommand = "uvx"\nargs = [\n "a",\n "b",\n]\nenv = { KEY = "v", N = "2" } # note\n\n[mcp_servers."quoted.name"]\ncommand = "node"\n');
  assert.equal(t.model, 'gpt-5');
  assert.equal(t.count, 3);
  assert.equal(t.on, true);
  assert.deepEqual(t.mcp_servers.fetch, { command: 'uvx', args: ['a', 'b'], env: { KEY: 'v', N: '2' } });
  assert.equal(t.mcp_servers['quoted.name'].command, 'node');
  assert.equal(parseTomlSubset('s = "a\\"b\\nc"').s, 'a"b\nc');
});

test('mcpEntryFrom: command line, url, mcp-remote bridge becomes a url server (no download)', () => {
  assert.deepEqual(mcpEntryFrom('a', { command: 'npx', args: ['-y', 'pkg'] }), { name: 'a', command: 'npx -y pkg', addedBy: 'migrate' });
  assert.deepEqual(mcpEntryFrom('b', { url: 'https://x.example/mcp', type: 'sse' }), { name: 'b', url: 'https://x.example/mcp', type: 'sse', addedBy: 'migrate' });
  const bridged = mcpEntryFrom('c', { command: 'npx -y mcp-remote https://b.example/mcp --header "Authorization: Bearer t"' });
  assert.equal(bridged.url, 'https://b.example/mcp');
  assert.equal(bridged.command, undefined);
  assert.deepEqual(bridged.headers, { Authorization: 'Bearer t' });
  assert.equal(mcpEntryFrom('d', {}), null);
});

test('the plan: what imports, what conflicts (fixture home, never the real one)', () => {
  const { home, ws } = fixtureHome('plan');
  const plan = migratePlan({ home, workspace: ws, settings: baseSettings() });
  const byId = Object.fromEntries(plan.items.map((x) => [x.id, x]));
  // imports
  for (const id of ['claude:mcp:settings-srv', 'claude:mcp:projonly', 'claude:mcp:remote-bridge', 'claude:mcp:wsmcp', 'claude:command:deploy', 'cursor:mcp:context7', 'windsurf:mcp:windsrv', 'codex:mcp:fetch', 'codex:command:fix', 'codex:rule:codex-agents', 'opencode:mcp:ocsrv', 'opencode:mcp:ocremote', 'opencode:agent:helper', 'opencode:command:ship', 'opencode:command:local', 'gemini:mcp:gemsrv']) {
    assert.ok(byId[id], `${id} listed`);
    assert.equal(byId[id].action, 'import', `${id} imports`);
  }
  // conflicts: existing Comedy entries and files Comedy already reads
  assert.equal(byId['claude:mcp:filesystem'].action, 'skip');
  assert.match(byId['claude:mcp:filesystem'].conflict, /already in Comedy Harness/);
  assert.equal(byId['claude:skill:pdf'].action, 'skip');
  assert.equal(byId['claude:agent:tester'].action, 'skip');
  for (const id of ['cursor:rule:cursor-ts', 'cursor:rule:cursorrules', 'windsurf:rule:windsurfrules', 'gemini:rule:gemini-gemini']) {
    assert.equal(byId[id]?.action, 'skip', `${id} already loaded`);
    assert.match(byId[id].conflict, /already loads/);
  }
  assert.ok(!byId['opencode:mcp:off'], 'a disabled OpenCode server is not offered');
  assert.ok(plan.notes.some((n) => n.startsWith('Pi:')), 'Pi is reported as skipped');
  assert.equal(plan.counts.import + plan.counts.skip, plan.items.length);
  // --from filters
  const only = migratePlan({ home, workspace: ws, settings: baseSettings(), from: 'codex' });
  assert.ok(only.items.every((x) => x.source === 'codex'));
  assert.equal(only.items.length, 4); // fetch, other, fix prompt, AGENTS.md rule
});

test('apply imports into Comedy Harness formats; sources are never changed; a second run imports nothing', async () => {
  const { home, ws } = fixtureHome('apply');
  const before = snapshot(home);
  const settings = baseSettings();
  let saved = 0;
  const plan = migratePlan({ home, workspace: ws, settings });
  const r = await migrateApply(plan, { settings, saveSettings: async () => { saved++; }, home, workspace: ws });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.ok(r.imported.includes('claude:mcp:settings-srv'));
  assert.ok(r.imported.includes('opencode:agent:helper'));
  assert.ok(r.imported.includes('codex:rule:codex-agents'));
  assert.equal(saved, 1);
  // settings: MCP servers and saved prompts
  const mcp = settings.customizations.mcpServers;
  assert.ok(mcp.some((x) => x.name === 'filesystem' && x.command === 'existing'), 'the existing entry is untouched');
  const bridged = mcp.find((x) => x.name === 'remote-bridge');
  assert.equal(bridged.url, 'https://bridge.example/mcp');
  assert.deepEqual(bridged.headers, { Authorization: 'Bearer t' });
  assert.ok(mcp.find((x) => x.name === 'fetch').command.startsWith('uvx'));
  assert.deepEqual(mcp.find((x) => x.name === 'fetch').env, { KEY: 'v' });
  assert.ok(settings.skills.some((x) => x.name === 'deploy' && /\$ARGUMENTS/.test(x.prompt)));
  assert.ok(settings.skills.some((x) => x.name === 'ship'));
  // files: the OpenCode agent and the Codex rule in Comedy Harness's own folders
  const agent = fs.readFileSync(path.join(home, '.comedy', 'agents', 'helper.md'), 'utf8');
  assert.match(agent, /name: helper/);
  assert.match(agent, /model: ollama:qwen3:8b/);
  assert.match(agent, /tools: write/);
  assert.match(agent, /You help\./);
  assert.equal(fs.readFileSync(path.join(home, '.comedy', 'rules', 'codex-agents.md'), 'utf8'), 'Codex global instructions.');
  // every source file is byte-for-byte as it was (the new Comedy files are additions, not changes)
  const after = snapshot(home);
  for (const [f, text] of Object.entries(before)) assert.equal(after[f], text, `source unchanged: ${f}`);
  // idempotent: a fresh plan now sees everything as a conflict or an existing file
  const plan2 = migratePlan({ home, workspace: ws, settings });
  const r2 = await migrateApply(plan2, { settings, saveSettings: async () => { saved++; }, home, workspace: ws });
  assert.equal(r2.imported.length, 0, JSON.stringify(r2.imported));
  assert.equal(saved, 1, 'no settings write when nothing changed');
});

test('the API routes: GET /api/migrate/plan and POST /api/migrate/apply (fixture home, spare port)', async () => {
  const { home, ws } = fixtureHome('routes');
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, COMEDY_PORT: String(port), COMEDY_DATA: path.join(tmp, 'srvdata'), COMEDY_NO_REVEAL: '1', COMEDY_LSP_AUTO: '0', COMEDY_NO_LISTEN: '', COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_MANAGED_DIR: path.join(tmp, 'nomanaged'), COMEDY_PLAIN_KEYS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('server did not start')), 20000); child.stdout.on('data', (d) => { if (/127\.0\.0\.1/.test(String(d))) { clearTimeout(t); resolve(); } }); child.on('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const q = `home=${encodeURIComponent(home)}&workspace=${encodeURIComponent(ws)}`;
    // the shared guard: no app header, no API
    assert.equal((await fetch(`${base}/api/migrate/plan?${q}`)).status, 403);
    const plan = await (await fetch(`${base}/api/migrate/plan?${q}`, { headers: { 'x-comedy': '1' } })).json();
    assert.ok(plan.items.some((x) => x.id === 'claude:mcp:settings-srv' && x.action === 'import'));
    assert.ok(plan.items.some((x) => x.id === 'cursor:rule:cursorrules' && x.action === 'skip'), 'already-loaded rules conflict');
    const r = await (await fetch(`${base}/api/migrate/apply`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ home, workspace: ws }) })).json();
    assert.ok(r.imported.includes('claude:mcp:settings-srv'), JSON.stringify(r));
    assert.equal(r.errors.length, 0);
    assert.ok(fs.existsSync(path.join(home, '.comedy', 'agents', 'helper.md')));
    // the server's own settings now hold the imported server and prompt (saved in the temp data dir)
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'srvdata', 'settings.json'), 'utf8'));
    assert.ok(saved.customizations.mcpServers.some((x) => x.name === 'settings-srv'));
    assert.ok(saved.skills.some((x) => x.name === 'deploy'));
    // a second apply imports nothing new
    const r2 = await (await fetch(`${base}/api/migrate/apply`, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ home, workspace: ws }) })).json();
    assert.equal(r2.imported.length, 0, JSON.stringify(r2.imported));
  } finally { child.kill(); }
});
