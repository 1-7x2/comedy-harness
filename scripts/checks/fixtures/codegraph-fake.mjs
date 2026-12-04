// A stand-in for the codegraph program, for scripts/checks/codegraph.test.mjs (selected with COMEDY_CODEGRAPH_BIN).
// It answers the same subcommands the real one does, on a throwaway folder:
//   --version              prints the version
//   status --json [path]   prints the index state as JSON, from the nearest folder at or above path whose .codegraph
//                          holds codegraph.db (like the real one: a .codegraph without it is not an index)
//   init -y <path>         creates <path>/.codegraph/codegraph.db (the index)
//   index <path>           rebuilds it (same effect here); sync <path> brings it up to date (writes a marker)
//   uninit -f <path>       removes <path>/.codegraph
//   serve --mcp            a tiny stdio MCP server with one tool, codegraph_explore, that echoes its arguments
// Nothing is downloaded and no real folder is touched: the tests only ever pass it throwaway folders.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const args = process.argv.slice(2);
const cmd = args[0];
// The folder a subcommand works on: the last argument that is not a flag.
const folderArg = [...args].reverse().find((a) => !a.startsWith('-') && a !== cmd);
const dir = folderArg ? path.resolve(folderArg) : process.cwd();
const indexDir = path.join(dir, '.codegraph');
const hasDb = (d) => { try { return fs.statSync(path.join(d, '.codegraph', 'codegraph.db')).isFile(); } catch { return false; } };
const rootOf = (d) => { for (let x = d; ; x = path.dirname(x)) { if (hasDb(x)) return x; if (path.dirname(x) === x) return ''; } };

if (cmd === '--version') { process.stdout.write('9.9.9-fake\n'); process.exit(0); }
if (cmd === 'status') {
  const root = rootOf(dir);
  const j = root
    ? { initialized: true, version: '9.9.9-fake', projectPath: root, indexPath: path.join(root, '.codegraph'), lastIndexed: '2026-01-01T00:00:00.000Z', fileCount: 2, nodeCount: 7, edgeCount: 3, languages: ['javascript'], pendingChanges: { added: 1, modified: 0, removed: 0 }, rebuildInProgress: false, index: { builtWithVersion: '9.9.9-fake', reindexRecommended: false } }
    : { initialized: false, version: '9.9.9-fake', projectPath: dir, indexPath: indexDir, lastIndexed: null };
  process.stdout.write(`${JSON.stringify(j)}\n`);
  process.exit(0);
}
if (cmd === 'init' || cmd === 'index') {
  fs.mkdirSync(indexDir, { recursive: true });
  fs.writeFileSync(path.join(indexDir, 'codegraph.db'), 'index');
  try { fs.rmSync(path.join(indexDir, 'synced.txt'), { force: true }); } catch { /* none */ }
  process.stdout.write(`${cmd === 'init' ? 'initialized' : 'rebuilt'}\n`);
  process.exit(0);
}
if (cmd === 'sync') {
  if (!hasDb(dir)) { process.stderr.write('not initialized\n'); process.exit(1); }
  fs.writeFileSync(path.join(indexDir, 'synced.txt'), 'synced');
  process.stdout.write('synced\n');
  process.exit(0);
}
if (cmd === 'uninit') {
  fs.rmSync(indexDir, { recursive: true, force: true });
  process.stdout.write('removed\n');
  process.exit(0);
}
if (cmd === 'serve') {
  // A marker so a test can prove the server was (or was not) started.
  if (process.env.CODEGRAPH_FAKE_SERVE_LOG) { try { fs.appendFileSync(process.env.CODEGRAPH_FAKE_SERVE_LOG, 'started\n'); } catch { /* none */ } }
  const out = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  const TOOLS = [{ name: 'codegraph_explore', description: 'Explore the code index (fake): echoes its arguments.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, maxFiles: { type: 'number' }, projectPath: { type: 'string' } }, required: ['query'] }, annotations: { readOnlyHint: true } }];
  readline.createInterface({ input: process.stdin }).on('line', (line) => {
    let m; try { m = JSON.parse(line); } catch { return; }
    const reply = (result) => out({ jsonrpc: '2.0', id: m.id, result });
    if (m.method === 'initialize') return reply({ protocolVersion: m.params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'codegraph-fake', version: '9.9.9-fake' }, instructions: 'FAKE LONG INSTRUCTIONS. '.repeat(400) });
    if (m.method === 'tools/list') return reply({ tools: TOOLS });
    if (m.method === 'tools/call') return reply({ content: [{ type: 'text', text: JSON.stringify(m.params.arguments || {}) }] });
    if (m.id !== undefined) return out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: `No ${m.method}` } });
  });
} else {
  process.stderr.write(`codegraph-fake: unknown command ${cmd}\n`);
  process.exit(1);
}
