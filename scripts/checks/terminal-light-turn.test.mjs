// A "hello" in the terminal cost a small local model 7,000 tokens of rules and tools before its first word, the window's 1,500 (2027-01-01).
// Plain talk gets the short prompt and the few tools for it there, too; work gets everything, as before.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..', '..'); const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-light-'))); const seen = []; const M = { name: 'fake:1b', model: 'fake:1b', size: 1e9, details: { parameter_size: '1B', family: 'fake', context_length: 32768 }, capabilities: ['completion', 'tools'] };
const ollama = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const json = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }; if (q.url === '/api/tags') return json({ models: [M] }); if (q.url === '/api/show') return json({ ...M, model_info: { 'fake.context_length': 32768 } }); if (q.url !== '/api/chat') return json({ version: '0.9.0', models: [] }); const j = JSON.parse(b || '{}'); if (j.tools || j.stream) seen.push(j); const reads = JSON.stringify(j.messages).includes('my shopping') && !j.messages.some((m) => m.role === 'tool'); r.writeHead(200, { 'content-type': 'application/x-ndjson' }); r.end(`${JSON.stringify({ message: reads ? { role: 'assistant', content: '', tool_calls: [{ function: { name: 'list_dir', arguments: {} } }] } : { role: 'assistant', content: 'Fine, all good.' } })}\n${JSON.stringify({ done: true, message: { role: 'assistant', content: '' } })}\n`); });
await new Promise((ok) => { ollama.listen(0, '127.0.0.1', ok); }); after(() => { ollama.closeAllConnections(); ollama.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const ask = async (text, ...more) => {
  const data = fs.mkdtempSync(path.join(tmp, 'd-')); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, updateCheck: false, modelsCatalogSync: false, localEngineScan: false, autoTitle: false, autoMemory: false })); const env = { ...process.env, NO_COLOR: '1', COMEDY_DATA: data, COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_SEARCH_SOURCES: 'off' };
  const p = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', text, '--model', 'ollama:fake:1b', '--dir', tmp, '--no-save', ...more], { env, cwd: tmp, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); await new Promise((ok) => { p.on('close', ok); }); const j = seen.find((x) => x.messages.some((m) => m.role === 'user' && String(m.content).includes(text))); assert.ok(j, out.slice(-800)); return { system: String(j.messages[0].content), tools: (j.tools || []).map((t) => t.function.name), size: JSON.stringify(j).length, out };
};
test('hello is short, work is whole', { timeout: 120000 }, async () => {
  const [hello, joke, work] = await Promise.all([ask('hello'), ask('tell me a joke'), ask('fix the bug in app.js')]); for (const x of [hello, joke]) { assert.ok(!x.tools.includes('write_file') && !x.tools.includes('run_command'), x.tools.join()); assert.ok(x.tools.length <= 8, x.tools.join()); assert.doesNotMatch(x.system, /Never weaken a test/); assert.match(x.system, /You are Comedy Harness/); }
  assert.ok(work.tools.includes('write_file') && work.tools.includes('run_command')); assert.ok(hello.size < work.size * 0.55, `${hello.size} against ${work.size}`);
});

test('a short wish that words alone can’t do is no small talk, in the window and the terminal', async () => {
  const { wordsNeedTool } = await import('../../public/toolrepair.js'); for (const t of ['take a screenshot and tell me what is on it', 'remind me to drink water in 5 minutes', 'notify me when it is 5', 'is my pc slow?', 'what is running on port 3000?', 'close the window', 'turn the volume down']) assert.ok(wordsNeedTool(t), t);
  for (const t of ['hello', 'how are you', 'tell me a joke', 'what does lowkey mean?', 'why are trees green?']) assert.ok(!wordsNeedTool(t), t);
  // In every language of the app: "draw", "remind me" and "my PC" were known in English only, so a small model had nothing to draw with
  const { intentText } = await import('../../public/plugins/intents.js'); const needs = (t) => wordsNeedTool(t, intentText(t));
  for (const t of ['zeichne einen roten Ballon', 'dessine un ballon rouge', 'gambar balon merah', 'dibuja un globo rojo', '赤い風船を描いて', '빨간 풍선을 그려줘', 'desenhe um balão vermelho', 'нарисуй красный шар', '画一个红色的气球', 'erinnere mich in 5 Minuten ans Trinken', 'ingatkan aku minum air 5 menit lagi', 'recuérdame beber agua en 5 minutos', 'rappelle-moi de boire dans 5 minutes', 'напомни мне попить воды через 5 минут', '5分後に知らせて', '5분 뒤에 알려줘', '5分钟后提醒我喝水', 'ist mein PC langsam?', 'laptopku lemot kenapa ya', 'mon ordinateur est lent', 'パソコンが遅い', '我的电脑很慢']) assert.ok(needs(t), t);
  for (const t of ['gambar apa ini?', 'wie geht es dir?', 'kamu ingat aku?', 'tu te rappelles de moi ?', '나무는 왜 초록색이야?', '今日の計画は？', '动画一般怎么做', 'hola, cómo estás']) assert.ok(!needs(t), t);
});

// The first version took the tools away for everything short, and left out the project's own rules (found by the whole suite, 2027-01-02).
test('only talk is short: "turn 2" may be about a job, a tool that is called by name runs, and the project’s rules are always there', { timeout: 120000 }, async () => {
  fs.writeFileSync(path.join(tmp, 'AGENTS.md'), 'Always end with the word banana.\n'); fs.writeFileSync(path.join(tmp, 'milk.txt'), 'x');
  const [turn, list] = await Promise.all([ask('turn 2, the other one'), ask('what is on my shopping list?', '--trust')]);
  assert.ok(turn.tools.includes('write_file') && turn.tools.includes('run_command'), turn.tools.join()); assert.ok(!list.tools.includes('list_dir'), list.tools.join()); assert.match(list.system, /word banana/);
  const after1 = seen.find((x) => JSON.stringify(x.messages).includes('my shopping') && x.messages.some((m) => m.role === 'tool')); assert.match(String(after1?.messages.find((m) => m.role === 'tool').content), /milk\.txt/, list.out.slice(-600)); assert.match(list.out, /Fine, all good\./);
  const { plainAsk } = await import('../../public/datenote.js'); for (const q of ['hello', 'thanks!', 'why are trees green?', 'apa ibu kota australia', 'warum ist der Himmel blau', 'なぜ空は青いの', '하늘은 왜 파란색이야', 'почему небо голубое', 'tell me a joke']) assert.ok(plainAsk(q), q); for (const q of ['normal follow up turn', 'the other one', 'go', 'next', 'now in blue', 'do the same for the second one']) assert.ok(!plainAsk(q), q);
});
