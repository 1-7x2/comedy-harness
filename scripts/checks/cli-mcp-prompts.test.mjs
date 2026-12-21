// MCP servers' prompts as "/" commands in the terminal (roadmap item 98), as the app's "/" menu has them:
// /mcp__<server>__<prompt> with key=value arguments or the words in order, filled in by the server and sent as the
// person's message; /help lists them; an unknown one says so. A stand-in MCP server (stdio) and a stand-in Ollama
// that keeps every request; no downloads, no real model, everything in a throwaway folder.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mcpPromptCmd, mcpPromptLine, mcpPromptArgs, mcpPromptMissing } from '../../public/mcpprompts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-mcp-prompts-'));
const closers = [];
after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true }); });
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const quiet = { COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1' };

// A stand-in MCP server on stdio: one prompt, "review", with a required and an optional argument.
const MCP_SERVER = `
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
let buf = '';
process.stdin.on('data', (d) => {
  buf += d; let i;
  while ((i = buf.indexOf('\\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    const m = JSON.parse(line); const reply = (result) => out({ jsonrpc: '2.0', id: m.id, result });
    if (m.method === 'initialize') reply({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {}, prompts: {} }, serverInfo: { name: 'prompt-standin', version: '1' } });
    else if (m.method === 'tools/list') reply({ tools: [] });
    else if (m.method === 'prompts/list') reply({ prompts: [{ name: 'review', description: 'Review a file closely', arguments: [{ name: 'file', required: true }, { name: 'focus' }] }] });
    else if (m.method === 'prompts/get') reply({ messages: [{ role: 'user', content: { type: 'text', text: 'PROMPT_FROM_SERVER review ' + m.params.arguments.file + ' for ' + (m.params.arguments.focus || 'anything') } }] });
    else if (m.id !== undefined) out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } });
  }
});
`;

async function standInOllama() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'first:1b' }] })); return; }
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/api/show') { res.end(JSON.stringify({ capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 32768 } })); return; }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      seen.push(JSON.parse(body));
      res.setHeader('content-type', 'application/x-ndjson');
      res.end(`${JSON.stringify({ message: { role: 'assistant', content: `Answer ${seen.length}` }, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, url: `http://127.0.0.1:${srv.address().port}` };
}

test('the app and the terminal read a prompt command the same way (public/mcpprompts.js)', () => {
  assert.equal(mcpPromptCmd({ slug: 'notes', name: 'daily review' }), '/mcp__notes__daily_review');
  assert.deepEqual(mcpPromptLine('/mcp__notes__daily_review  file=a.js '), ['/mcp__notes__daily_review', 'file=a.js']);
  assert.equal(mcpPromptLine('/help'), null);
  const params = [{ name: 'file', required: true }, { name: 'focus' }];
  assert.deepEqual(mcpPromptArgs('file=a.js focus="edge cases"', params), { file: 'a.js', focus: 'edge cases' });
  assert.deepEqual(mcpPromptArgs('b.js the rest of it', params), { file: 'b.js', focus: 'the rest of it' }, 'the last one takes the rest');
  assert.deepEqual(mcpPromptMissing(params, { focus: 'x' }).map((a) => a.name), ['file']);
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.match(app, /from '\/mcpprompts\.js'/, 'the app uses the shared module');
  assert.doesNotMatch(app, /const mcpPromptCmd = /, 'and has no copy of its own');
});

test('terminal: an MCP server’s prompt is a "/" command, filled in by the server and sent as the message', { timeout: 240000 }, async () => {
  const { seen, url } = await standInOllama();
  const home = dir('home'); const data = dir('data'); const ws = dir('ws');
  const serverFile = path.join(tmp, 'prompt-server.cjs');
  fs.writeFileSync(serverFile, MCP_SERVER);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ollamaUrl: url, aiBranches: false, projectsSeeded: true, localEngineScan: false, webSearch: false,
    customizations: { mcpServers: [{ name: 'promptsrv', command: process.execPath, args: [serverFile] }] },
  }));
  const script = ['/help', '/mcp__promptsrv__review file=a.js focus="edge cases"', '/mcp__promptsrv__review b.js the rest of it', '/mcp__promptsrv__nothing', '/exit'];
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'chat', '--model', 'ollama:first:1b', '--trust', '-C', ws], {
    env: { ...process.env, ...quiet, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: dir('out'), COMEDY_OBSIDIAN_DATA_BASE: dir('obs') },
    windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  closers.push(() => child.kill());
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  const code = await new Promise((r) => {
    const t = setTimeout(() => { child.kill(); r(-1); }, 200000);
    child.on('close', (c) => { clearTimeout(t); r(c); });
    // /help waits a moment so the prompt list (read in the background at start) is in.
    setTimeout(() => child.stdin.end(`${script.join('\n')}\n`), 6000);
  });
  const plain = out.replace(/\x1b\[[\d;]*m/g, '');
  assert.equal(code, 0, plain.slice(-2000));
  assert.match(plain, /MCP Prompts/, '/help has the MCP prompts');
  assert.match(plain, /\/mcp__promptsrv__review\s+Review a file closely/, 'with the prompt and its description');
  const sent = seen.map((b) => b.messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n')).join('\n');
  assert.match(sent, /PROMPT_FROM_SERVER review a\.js for edge cases/, 'key=value arguments, filled in by the server, sent as the message');
  assert.match(sent, /PROMPT_FROM_SERVER review b\.js for the rest of it/, 'words in order, the last one taking the rest');
  assert.match(plain, /There is no MCP prompt called \/mcp__promptsrv__nothing here/);
  assert.doesNotMatch(plain, /Unknown command \/mcp__/);
});
