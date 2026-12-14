// Model servers named after the app that runs them (lib/serverapps.js): Strata, Jan, KoboldCpp… instead of the engine
// inside them (llama.cpp, vLLM). Chains of programs are made up here, except one real lookup of a stand-in program on
// this PC. Run: node --test scripts/checks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { appFromChain, appFromOwners, appsOnPorts, nameEngines } from '../../lib/serverapps.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-serverapps-'));
const closers = [];
after(() => { for (const c of closers) { try { c(); } catch { /* gone */ } } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* busy */ } });
const p = (name, extra = {}) => ({ pid: 1, name, path: '', cmd: '', ...extra });

test('the app behind a server: the outermost known app, else the engine, never a terminal or an IDE', () => {
  // Jan runs llama.cpp's server: Jan's, not llama.cpp's
  assert.deepEqual(appFromChain([p('llama-server.exe', { path: 'C:\\Users\\me\\AppData\\Roaming\\Jan\\data\\engines\\llama-server.exe' }), p('Jan.exe', { product: 'Jan' })]), { id: 'jan', name: 'Jan' });
  // Strata's server is Python in Strata's own folder
  assert.deepEqual(appFromChain([p('python.exe', { path: 'C:\\Users\\me\\AppData\\Local\\Strata\\terminal\\current\\python\\python.exe', cmd: 'python -m serve.server --engine strata --port 8080' }), p('python.exe')]), { id: 'strata', name: 'Strata' });
  // LM Studio's headless server
  assert.equal(appFromChain([p('llmster.exe'), p('LM Studio.exe', { product: 'LM Studio' })]).name, 'LM Studio');
  // KoboldCpp, found by its command line
  assert.equal(appFromChain([p('python3', { cmd: '/usr/bin/python3 koboldcpp.py --port 5001' }), p('bash')]).name, 'KoboldCpp');
  // a macOS app bundle
  assert.equal(appFromChain([p('llama-server', { path: '/Applications/Msty.app/Contents/Resources/llama-server' })]).name, 'Msty');
  // llama.cpp started by hand, in a terminal or in VS Code's terminal: llama.cpp (an engine), never the terminal or the IDE
  assert.deepEqual(appFromChain([p('llama-server.exe'), p('cmd.exe'), p('WindowsTerminal.exe', { product: 'Windows Terminal' }), p('explorer.exe')]), { id: 'llamacpp', name: 'llama.cpp', core: true });
  assert.deepEqual(appFromChain([p('llama-server.exe'), p('powershell.exe'), p('Code.exe', { product: 'Visual Studio Code' })]), { id: 'llamacpp', name: 'llama.cpp', core: true });
  assert.equal(appFromChain([p('python', { cmd: 'python -m vllm.entrypoints.openai.api_server' })]).name, 'vLLM');
  // an unknown program that listens itself: its product name; an unknown Python script: nothing to go on
  assert.equal(appFromChain([p('FooChat.exe', { product: 'Foo Chat' }), p('explorer.exe')]).name, 'Foo Chat');
  assert.equal(appFromChain([p('python.exe', { cmd: 'python serve.py' }), p('cmd.exe'), p('Code.exe', { product: 'Visual Studio Code' })]), null);
  assert.equal(appFromChain([]), null);
});

test("the server's own words: its models' owned_by", () => {
  assert.deepEqual(appFromOwners(['strata']), { id: 'strata', name: 'Strata' });
  assert.deepEqual(appFromOwners(['koboldcpp']), { id: 'koboldcpp', name: 'KoboldCpp' });
  assert.deepEqual(appFromOwners(['llamacpp']), { id: 'llamacpp', name: 'llama.cpp', core: true });
  assert.equal(appFromOwners(['organization_owner', 'system']), null);
});

test('a scan gets the app names: a found server is renamed, one added by hand keeps its name, an engine never renames', async () => {
  const scan = () => ({
    engines: [
      { id: 'llamacpp', name: 'llama.cpp', kind: 'llamacpp', url: 'http://127.0.0.1:8080', custom: false, owners: ['llamacpp'] },
      { id: 'local-my-jan', name: 'My Jan', kind: 'openai-compat', url: 'http://127.0.0.1:1337', custom: true, owners: [] },
      { id: 'llamacpp-router', name: 'llama.cpp Router', kind: 'llamacpp', url: 'http://127.0.0.1:9931', custom: false, owners: [] },
      { id: 'vllm', name: 'vLLM', kind: 'vllm', url: 'http://127.0.0.1:8000', custom: false, owners: ['strata'] },
    ],
    models: [{ provider: 'llamacpp', providerName: 'llama.cpp', name: 'qwen' }, { provider: 'local-my-jan', providerName: 'My Jan', name: 'jan-nano' }],
  });
  const apps = new Map([[8080, { id: 'jan', name: 'Jan' }], [1337, { id: 'jan', name: 'Jan' }], [9931, { id: 'llamacpp', name: 'llama.cpp', core: true }]]);
  const r = await nameEngines(scan(), { wait: true, lookup: async () => apps });
  const by = Object.fromEntries(r.engines.map((e) => [e.id, [e.name, e.app]]));
  assert.deepEqual(by.llamacpp, ['Jan', 'Jan'], 'the program on the port beats the engine name its models give');
  assert.deepEqual(by['local-my-jan'], ['My Jan', 'Jan'], 'a name the user gave stays');
  assert.deepEqual(by['llamacpp-router'], ['llama.cpp Router', 'llama.cpp'], 'an engine found as itself keeps its own name');
  assert.deepEqual(by.vllm, ['Strata', 'Strata'], 'with nothing found on the port, the models say whose they are');
  assert.equal(r.models.find((m) => m.provider === 'llamacpp').providerName, 'Jan', 'the model picker shows the app too');
  // without waiting: what is known now, then the rest in the background, on the same scan
  const asked = [];
  const later = scan();
  const lookup = async (ports, o) => { asked.push(o.cachedOnly ? 'cached' : 'ask'); return o.cachedOnly ? new Map() : apps; };
  await nameEngines(later, { lookup });
  await new Promise((res) => setTimeout(res, 20));
  assert.deepEqual(asked, ['cached', 'ask']);
  assert.equal(later.engines[0].name, 'Jan', 'the background answer lands on the scan');
});

test('a real program on a port is found and named by its command line (this OS)', { timeout: 30000 }, async () => {
  const dir = path.join(tmp, 'koboldcpp'); fs.mkdirSync(dir);
  const script = path.join(dir, 'koboldcpp-standin.mjs');
  fs.writeFileSync(script, "import net from 'node:net'; const s = net.createServer(() => {}); s.listen(Number(process.argv[2]), '127.0.0.1'); setTimeout(() => process.exit(0), 30000);\n");
  const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const q = s.address().port; s.close(() => resolve(q)); }); });
  const c = spawn(process.execPath, [script, String(port)], { stdio: 'ignore', windowsHide: true }); closers.push(() => c.kill());
  for (let i = 0; i < 50; i++) { if (await new Promise((r) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); })) break; await new Promise((r) => setTimeout(r, 100)); }
  const apps = await appsOnPorts([port], { force: true });
  if (!apps.size && process.platform === 'darwin') return; // (a Mac without lsof)
  assert.deepEqual(apps.get(port), { id: 'koboldcpp', name: 'KoboldCpp' });
  assert.equal((await appsOnPorts([1], { force: true })).size, 0, 'nothing listens: no name');
});
