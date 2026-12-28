// Files people edit by hand. Notepad and Windows PowerShell put an invisible mark (a BOM) at the start of a file, and then MCP
// servers, hooks, guides, agents, modes, launch settings and package.json scripts were not there, without a word. A settings.json with
// that mark or with a comma too many counted as "first run", and the next change wrote the defaults over it: keys, memories and
// automations were gone. Run: node --test scripts/checks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-by-hand-'))); const BOM = '\uFEFF';
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a moment longer */ } });
const put = (file, text) => { const full = path.join(tmp, file); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, text); return full; };

test('a file with the invisible mark of Notepad and PowerShell is read', async () => {
  const mcp = await import('../../lib/mcpservers.js'); const pv = await import('../../lib/previewmcp.js'); const hooks = await import('../../lib/hooks.js'); const { parseSkill } = await import('../../lib/skills.js');
  const { discoverAgents } = await import('../../lib/agents.js'); const { parseMode } = await import('../../lib/modes.js'); const { fileScripts } = await import('../../lib/projectpanel.js'); const { pluginParts } = await import('../../lib/plugins.js');
  const ws = path.join(tmp, 'ws'); mcp.configureMcp({ builtInServers: () => [], isWorkspaceTrusted: () => true, dataDir: tmp });
  put('ws/.mcp.json', `${BOM}{"mcpServers":{"notes":{"command":"node"}}}`); assert.ok(mcp.mcpConfigs({}, ws, { workspaceTrusted: true }).some((c) => c.name === 'notes'), '.mcp.json');
  put('ws/.comedy/launch.json', `${BOM}{"configurations":[{"name":"web","runtimeExecutable":"node"}]}`); assert.deepEqual(pv.loadLaunchConfig(ws).configurations.map((c) => c.name), ['web'], 'launch.json');
  put('ws/package.json', `${BOM}{"name":"shop","scripts":{"dev":"vite"}}`); assert.deepEqual(fileScripts(ws).map((s) => s.name), ['dev'], 'package.json in the project panel'); assert.ok(pv.detectLaunchConfigs(ws).some((c) => /dev/.test(c.name)), 'package.json for the preview');
  put('ws/.comedy/hooks.json', `${BOM}{"hooks":{"PreToolUse":[{"command":"node guard.mjs"}]}}`); assert.equal(hooks.listHooks('', { home: ws }).length, 1, 'hooks.json: a guard that is not there lets everything through');
  const front = `${BOM}---\nname: careful\ndescription: Looks twice\n---\n\nLook twice.\n`; const guide = parseSkill(front, path.join(ws, 'guides', 'x', 'SKILL.md'), 'user'); assert.deepEqual([guide.name, guide.description], ['careful', 'Looks twice'], 'SKILL.md');
  put('ws/.comedy/agents/careful.md', front); const agent = discoverAgents(ws, { aliases: {}, home: path.join(tmp, 'nobody') }).find((a) => a.name === 'careful'); assert.equal(agent?.description, 'Looks twice', 'an agent');
  assert.equal(parseMode(front, path.join(ws, 'careful.md'), 'user')?.description, 'Looks twice', 'a mode'); put('plugin/commands/tidy.md', `${BOM}---\ndescription: Tidies up\n---\nTidy up.`); assert.equal(pluginParts(path.join(tmp, 'plugin'), { name: 'p' }).commands[0].description, 'Tidies up', 'a plugin’s command');
});

test('launch settings that can’t be read are not written over', async () => {
  const { saveLaunchConfig } = await import('../../lib/previewmcp.js'); const text = '{"configurations":[{"name":"web","runtimeExecutable":"node"},]}'; const file = put('typo/.comedy/launch.json', text);
  await assert.rejects(saveLaunchConfig(path.join(tmp, 'typo'), [{ name: 'other' }]), /can't be read .*nothing was saved/); assert.equal(fs.readFileSync(file, 'utf8'), text);
});

// One server on the settings.json given; what is there after one change in the app.
async function change(name, text) {
  const data = path.join(tmp, name); const file = put(`${name}/settings.json`, text); const env = { ...process.env };
  const code = `const s = await import(${JSON.stringify(new URL('../../server.js', import.meta.url).href)}); await s.ready; const now = await s.callApi('GET', '/api/settings'); await s.callApi('PUT', '/api/settings', { spendWarnAt: 0.5 }); await s.callApi('PUT', '/api/settings', { spendWarnAt: 0.6 }); console.log('SEEN ' + JSON.stringify({ language: now.language })); process.exit(0);`;
  Object.assign(env, { COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_PLAIN_KEYS: '1', COMEDY_NO_LISTEN: '1', COMEDY_NO_REVEAL: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_SEARCH_SOURCES: 'off' });
  const out = await new Promise((resolve) => { const p = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT, env, windowsHide: true }); let s = ''; for (const o of [p.stdout, p.stderr]) o.setEncoding('utf8').on('data', (d) => { s += d; }); p.on('close', () => resolve(s)); });
  const seen = /SEEN (.*)/.exec(out); assert.ok(seen, out.slice(-1500)); return { seen: JSON.parse(seen[1]), saved: JSON.parse(fs.readFileSync(file, 'utf8')), files: fs.readdirSync(data).filter((f) => /^settings/.test(f)).sort(), data, out };
}
const MINE = JSON.stringify({ language: 'de', projectsSeeded: true, apiKeys: { openai: 'sk-made-up' }, memories: [{ id: 'a1', text: 'I like tea' }] }, null, 2);

test('settings.json with the invisible mark is read, and nothing in it is lost', { timeout: 120000 }, async () => {
  const r = await change('mark', BOM + MINE); assert.equal(r.seen.language, 'de'); assert.equal(r.saved.apiKeys.openai, 'sk-made-up'); assert.equal(r.saved.memories[0].text, 'I like tea'); assert.equal(r.saved.spendWarnAt, 0.6); assert.deepEqual(r.files, ['settings.json']);
});

test('a settings.json with a mistake in it is kept before the defaults take its place', { timeout: 120000 }, async () => {
  const typo = MINE.replace(/\n}$/, ',\n}'); fs.mkdirSync(path.join(tmp, 'typo-data'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'typo-data', 'settings-unreadable.json'), 'an earlier one'); const r = await change('typo-data', typo);
  assert.equal(r.saved.spendWarnAt, 0.6); assert.deepEqual(r.files, ['settings-unreadable-2.json', 'settings-unreadable.json', 'settings.json'], 'one copy, also after two changes'); assert.equal(fs.readFileSync(path.join(r.data, 'settings-unreadable-2.json'), 'utf8'), typo);
  assert.equal(fs.readFileSync(path.join(r.data, 'settings-unreadable.json'), 'utf8'), 'an earlier one'); assert.match(r.out, /settings\.json can't be read \(.*so the defaults are used\. It is kept as settings-unreadable\.json/);
});
