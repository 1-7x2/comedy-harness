// The Setup Check (/doctor, 2026-12-19): it said "Not Installed" of a CodeGraph that was there, and "disabled" of an RTK that
// was on, because the app handed it each tool's status in another shape than the terminal did. Now both use the server's
// setupCheck. Also: CodeGraph is called CodeGraph wherever a person reads it. Run: node --test scripts/checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDoctor } from '../../lib/desktoptools.js';
import { configureMcp, mcpServers } from '../../lib/mcpservers.js';
import { mcpDefs } from '../../public/toolrepair.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const check = async (more) => { const doc = await runDoctor({ ollamaUrl: 'http://127.0.0.1:1', ...more }); return (id) => doc.checks.find((c) => c.id === id); };

test('what is installed shows as installed, in the shape each tool\'s own status has', async () => {
  // lib/codegraph.js codegraphStatus, lib/rtk.js rtkStatus, lib/rea.js reaStatus
  const got = await check({ workspace: 'C:/p', codegraphStatus: { found: true, version: '1.4.2', command: 'x', project: { root: 'C:/p', indexed: true, files: 812 } }, rtkStatus: { found: true, path: 'x', version: 'rtk 0.30.1', enabled: true }, reaStatus: { found: true, version: '6.9.0', tools: 255 } });
  assert.deepEqual([got('codegraph').status, got('codegraph').detail], ['ok', 'v1.4.2 · indexed (812 files)']);
  assert.deepEqual([got('rtk').status, got('rtk').detail], ['ok', 'rtk 0.30.1 (enabled)']);
  assert.deepEqual([got('rea').status, got('rea').detail], ['ok', 'v6.9.0 (255 tools)']);
  const other = await check({ workspace: 'C:/p', codegraphStatus: { found: true, version: '', project: { indexed: false } }, rtkStatus: { found: true, version: '', enabled: false }, reaStatus: { found: true, version: '6.9.0', tools: 0 } });
  assert.equal(other('codegraph').detail, 'Installed · not indexed here'); assert.equal(other('rtk').detail, 'Installed (disabled)');
  assert.equal(other('rea').detail, 'v6.9.0', 'no "0 tools" before REA has listed them');
  assert.equal((await check({ codegraphStatus: { found: true, version: '1.4.2', project: null } }))('codegraph').detail, 'v1.4.2', 'a chat without a folder has nothing to index');
});

test('what is missing shows as missing, and how to get Git is said for this system', async () => {
  const got = await check({ codegraphStatus: { found: false, project: null }, rtkStatus: { found: false }, reaStatus: { found: false } });
  for (const id of ['codegraph', 'rtk', 'rea']) assert.deepEqual([got(id).status, got(id).detail], ['info', 'Not Installed'], id);
  assert.equal(!!got('wsl'), process.platform === 'win32', 'WSL is a part of Windows');
  const src = read('lib/desktoptools.js'); for (const os of ['win32', 'darwin', 'linux']) assert.match(src, new RegExp(`\\n  ${os}: '[^\\n]*git`, 'i'));
});

test('the app and the terminal ask the same function, with every status the tools have', () => {
  const server = read('server.js'); const cli = read('cli.js');
  assert.match(server, /'\/api\/doctor' && m === 'GET'\) \{\n    try \{ return send\(res, 200, await setupCheck\(/);
  assert.equal((cli.match(/await srv\.setupCheck\(workspace\)/g) || []).length, 2, 'comedy doctor, and /doctor in the terminal');
  assert.doesNotMatch(cli, /runDoctor\(/); assert.equal((server.match(/runDoctor\(/g) || []).length, 1);
  const body = /export async function setupCheck[\s\S]*?\n\}/.exec(server)[0];
  for (const x of ['codegraphStatus: cg', 'enabled: settings.customizations?.rtk?.enabled !== false', 'reaStatus: reaStatus(settings)', 'mcpCount:', 'hooksCount:', 'skillsCount:']) assert.ok(body.includes(x), x);
});

test('a person reads CodeGraph, the tools stay mcp_codegraph_…', () => {
  configureMcp({ builtInServers: () => [{ name: 'codegraph', label: 'CodeGraph', cfg: { command: 'codegraph', args: ['serve', '--mcp'] }, builtIn: 'codegraph' }] });
  try {
    const [cg] = mcpServers({ customizations: { mcpServers: [{ name: 'pantry', command: 'node' }] } }, '').filter((s) => s.builtIn);
    assert.deepEqual([cg.name, cg.label, cg.slug], ['codegraph', 'CodeGraph', 'codegraph']);
    const [def] = mcpDefs([{ ...cg, toolDefs: [{ name: 'mcp_codegraph_explore', tool: 'explore', description: 'Find code' }] }, { name: 'pantry', toolDefs: [] }]);
    assert.deepEqual([def.name, def.server, def.label], ['mcp_codegraph_explore', 'codegraph', 'CodeGraph']); assert.match(def.description, /^CodeGraph \(MCP server\)/);
  } finally { configureMcp({ builtInServers: null }); }
  for (const f of ['public/app.js', 'cli.js']) assert.doesNotMatch(read(f), /(?:MCP_INFO|CLI_MCP)\.get\([^)]*\)\.server\}/, `${f}: a name on screen is the label`);
  assert.match(read('server.js'), /name: 'codegraph', label: 'CodeGraph'/);
});
