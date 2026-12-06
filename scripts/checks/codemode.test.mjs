// Checks for code mode (2026-12-05, after Anthropic's "Code execution with MCP" and Pi's codemode): the servers/
// tree and tool search, the tools a piece of code names, privacy tokens, the code's own workspace and skills, and a
// real run in the locked-down process (servers.<server>.<tool>, parsed MCP data, fs, store, saveSkill/importSkill).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCodeRunner } from '../../lib/coderun.js';
import { buildCatalog, searchCatalog, describeTool, resolveServerTool, serversLs, serversRead, calledTools, createPrivacy, codeHome, codeFs, storeGet, storeSet, saveCodeSkill, readCodeSkill, listCodeSkills, clipMiddle } from '../../lib/codemode.js';
import { approvalDecision } from '../../public/approval.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-codemode-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* later */ } });

const cat = buildCatalog({
  builtins: ['read_file', 'search_files', 'not_a_code_tool'],
  rea: { tools: [{ name: 'binary_overview', description: 'Summary of a binary', inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'The file' } }, required: ['path'] } }] },
  mcp: [{ name: 'Google Drive', slug: 'google_drive', toolDefs: [
    { name: 'mcp_google_drive_get_sheet', tool: 'get_sheet', description: 'Rows of a spreadsheet', inputSchema: { type: 'object', properties: { sheetId: { type: 'string' }, range: { type: 'string', description: 'A1 range' } }, required: ['sheetId'] } },
    { name: 'mcp_google_drive_get_document', tool: 'get_document', description: 'Read a document', inputSchema: { type: 'object', properties: { documentId: { type: 'string' } } } },
  ] }],
});

test('the catalog: servers, search with three detail levels, definitions as files', () => {
  assert.deepEqual(cat.servers.map((s) => s.name), ['builtin', 'rea', 'google_drive']);
  assert.ok(!cat.byExposed.has('not_a_code_tool'), 'only the code tools are offered');
  const names = searchCatalog(cat, 'sheet', { detail: 'name' });
  assert.deepEqual(names[0], { name: 'mcp_google_drive_get_sheet', server: 'google_drive', tool: 'get_sheet' });
  assert.equal(searchCatalog(cat, 'sheet')[0].description, 'Rows of a spreadsheet');
  assert.ok(searchCatalog(cat, 'sheet', { detail: 'full' })[0].inputSchema.properties.sheetId);
  assert.equal(resolveServerTool(cat, 'google_drive', 'get_sheet'), 'mcp_google_drive_get_sheet');
  assert.equal(resolveServerTool(cat, 'Google Drive', 'get_document'), 'mcp_google_drive_get_document');
  assert.throws(() => resolveServerTool(cat, 'nope', 'x'), /no server "nope"/);
  assert.deepEqual(serversLs(cat, 'servers'), ['README.md', 'builtin/', 'rea/', 'google_drive/']);
  assert.deepEqual(serversLs(cat, 'servers/google_drive'), ['index.js', 'get_sheet.js', 'get_document.js']);
  const stub = serversRead(cat, 'servers/google_drive/get_sheet.js');
  assert.match(stub, /@param \{string\} input\.sheetId/);
  assert.match(stub, /@param \{string\} \[input\.range\] A1 range/);
  assert.match(stub, /servers\.google_drive\.get_sheet\(input\)/);
  assert.match(serversRead(cat, 'servers/builtin/read_file.js'), /tools\.read_file\(input\)/);
  assert.match(describeTool(cat, 'rea_binary_overview').source, /input\.path/);
});

test('the tools a piece of code names (for the approval card and the run\'s grants)', () => {
  const code = "const rows = await servers.google_drive.get_sheet({ sheetId: 'a' }); await servers['google_drive']['get_document']({}); await tools.read_file({ path: 'x' }); await tools['mcp_x_y']({});";
  assert.deepEqual(calledTools(code).sort(), ['google_drive/get_document', 'google_drive/get_sheet', 'mcp_x_y', 'read_file'].sort());
});

test('approvals: code that calls MCP tools asks once for the run, plain code follows the preset', () => {
  const ctx = (preset) => ({ preset, grants: [], inside: () => true, isMcp: (n) => n.startsWith('mcp_') });
  const mcpCode = { name: 'run_code', args: { code: 'await servers.github.list_issues({})' } };
  const plain = { name: 'run_code', args: { code: 'await tools.read_file({ path: "a" })' } };
  assert.equal(approvalDecision(mcpCode, ctx('workspace')), 'ask');
  assert.equal(approvalDecision(plain, ctx('workspace')), 'run');
  assert.equal(approvalDecision(mcpCode, ctx('all')), 'run');
  assert.equal(approvalDecision({ name: 'run_code', args: { code: 'await tools.mcp_codegraph_explore({})' } }, ctx('workspace')), 'run', 'CodeGraph only reads');
});

test('privacy: personal data becomes tokens for the model and real values again for tools', () => {
  const p = createPrivacy();
  const shown = p.tokenize('Ann <ann@example.com>, +1 415-555-0132, card 4111 1111 1111 1111, ref 1234, on 2026-12-05');
  assert.match(shown, /\[EMAIL_1\]/);
  assert.match(shown, /\[PHONE_1\]/);
  assert.match(shown, /\[CARD_1\]/);
  assert.match(shown, /ref 1234/, 'short numbers stay');
  assert.match(shown, /2026-12-05/, 'dates stay');
  assert.equal(p.tokenize('again ann@example.com'), 'again [EMAIL_1]', 'the same value gets the same token');
  assert.deepEqual(p.untokenize({ to: '[EMAIL_1]', list: ['[PHONE_1]', 'x'], n: 3 }), { to: 'ann@example.com', list: ['+1 415-555-0132', 'x'], n: 3 });
  assert.equal(p.untokenize('[EMAIL_9]'), '[EMAIL_9]', 'an unknown token stays as written');
});

test('the code\'s own files: workspace/ and skills/ only, servers/ read-only, nothing outside', () => {
  const home = codeHome(tmp, path.join(tmp, 'proj'));
  const cf = (op, a) => codeFs(home, op, a, () => cat);
  assert.deepEqual(cf('ls', { path: '' }), ['servers/', 'workspace/', 'skills/']);
  assert.match(cf('write', { path: 'workspace/leads.csv', content: 'a,b\n' }), /Saved workspace\/leads\.csv/);
  assert.equal(cf('read', { path: 'workspace/leads.csv' }), 'a,b\n');
  assert.ok(cf('ls', { path: 'workspace' }).includes('leads.csv'));
  for (const bad of ['../x', 'workspace/../../x', 'C:/Windows/win.ini', '/etc/passwd', 'project/file.txt']) assert.throws(() => cf('read', { path: bad }), /outside|Only servers/);
  assert.throws(() => cf('write', { path: 'servers/google_drive/x.js', content: '' }), /read-only/);
  assert.ok(storeSet(home, 'cursor', { page: 3 }));
  assert.deepEqual(storeGet(home, 'cursor'), { page: 3 });
  const s = saveCodeSkill(home, { name: 'save-sheet-as-csv', code: 'export async function saveSheetAsCsv(id) { return id; }', description: 'Sheet to CSV' });
  assert.deepEqual(s.exports, ['saveSheetAsCsv']);
  assert.match(fs.readFileSync(path.join(home, 'skills', 'save-sheet-as-csv', 'SKILL.md'), 'utf8'), /description: Sheet to CSV/);
  assert.match(readCodeSkill(home, '', '', 'save-sheet-as-csv'), /saveSheetAsCsv/);
  assert.equal(listCodeSkills(home, '', '')[0].name, 'save-sheet-as-csv');
  assert.throws(() => saveCodeSkill(home, { name: '../evil', code: 'x' }), /lower-case/);
  assert.equal(clipMiddle('x'.repeat(100), 50).text.length < 100, true);
});

test('a real run: servers.<server>.<tool> with parsed data, filtering in code, fs, store and skills', { timeout: 60000 }, async () => {
  const runner = createCodeRunner({ nodeBin: () => process.execPath, hostDir: path.join(tmp, 'host') });
  const home = codeHome(tmp, path.join(tmp, 'proj2'));
  const rows = Array.from({ length: 1000 }, (_, i) => ({ id: i, status: i % 100 === 0 ? 'pending' : 'done' }));
  const calls = [];
  const onCall = async (name, args) => {
    calls.push(name);
    if (name === 'google_drive/get_sheet') return { output: JSON.stringify(rows), value: rows };
    if (name === 'read_file') return `1: hello from ${args.path}`;
    throw new Error(`no ${name}`);
  };
  const onSvc = async (op, a) => {
    if (op === 'fs') return codeFs(home, a.op, a, () => cat);
    if (op === 'search') return searchCatalog(cat, a.query, a);
    if (op === 'store') return storeSet(home, a.key, a.value);
    if (op === 'load') return storeGet(home, a.key);
    if (op === 'saveSkill') return saveCodeSkill(home, a);
    if (op === 'readSkill') return readCodeSkill(home, '', '', a.name);
    throw new Error(op);
  };
  try {
    const r = await runner.run('t', `
      const all = await servers.google_drive.get_sheet({ sheetId: 'abc' });
      const pending = all.filter((r) => r.status === 'pending');
      console.log(pending.length, 'pending of', all.length);
      await fs.write('workspace/pending.json', pending);
      const found = await searchTools('spreadsheet', 'name');
      await store('last', pending.length);
      await saveSkill('count-pending', async function countPending(list) { return list.filter((x) => x.status === 'pending').length; }, 'Count pending rows');
      const m = await importSkill('count-pending');
      return { n: await m.countPending(all), first: found[0].name, back: await load('last'), file: (await fs.readJson('workspace/pending.json')).length, text: await tools.read_file({ path: 'a.txt' }) };
    `, { onCall, onSvc, timeout: 30000 });
    assert.ok(r.ok, r.error);
    assert.match(r.output, /^10 pending of 1000$/m, 'only what the code logs comes back');
    assert.match(r.value, /n: 10/);
    assert.match(r.value, /first: 'mcp_google_drive_get_sheet'/);
    assert.match(r.value, /back: 10/);
    assert.match(r.value, /file: 10/);
    assert.match(r.value, /hello from a\.txt/);
    assert.deepEqual(calls, ['google_drive/get_sheet', 'read_file']);
    assert.ok(fs.existsSync(path.join(home, 'skills', 'count-pending', 'index.js')));
    // The code still can't reach the disk or the network by itself.
    const bad = await runner.run('t', "typeof require + ' ' + typeof process + ' ' + typeof fetch", { onCall, onSvc, timeout: 10000 });
    assert.equal(bad.value, 'undefined undefined undefined');
  } finally { runner.stopAll(); }
});
