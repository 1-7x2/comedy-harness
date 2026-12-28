// docker run and podman run fetch an image that isn't on this PC without a word (2026-12-28). Every other download asks first, so
// these do now: a container of an environment, a "docker run" of the AI, in the window, in the terminal and in a setup script.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureContainer } from '../../lib/docker.js';
import { createImageAsk, imagesToRun } from '../../lib/dockerimages.js';
import { astIsDownload } from '../../public/shellast.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-images-')); const dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const kids = new Set(); const servers = [];
const stop = (k) => { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(k.pid), '/T', '/F'], { windowsHide: true }); else k.kill('SIGKILL'); };
after(async () => { for (const k of kids) stop(k); for (const s of servers) { s.closeAllConnections(); s.close(); } await new Promise((r) => { setTimeout(r, 300); }); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* in use */ } });

// A stand-in for docker that knows which images are here, and downloads as the real one does: run without --pull never, too.
let n = 0;
function fakeDocker({ off = false } = {}) {
  const home = dir(`docker-${++n}`); const file = path.join(home, 'docker.mjs'); const log = path.join(home, 'log.txt'); const state = path.join(home, 'state.json');
  fs.writeFileSync(state, JSON.stringify({ images: ['here:1'], boxes: [] })); fs.writeFileSync(log, '');
  fs.writeFileSync(file, `import fs from 'node:fs';
const a = process.argv.slice(2); const s = JSON.parse(fs.readFileSync(${JSON.stringify(state)}, 'utf8')); const keep = () => fs.writeFileSync(${JSON.stringify(state)}, JSON.stringify(s));
const did = (t) => fs.appendFileSync(${JSON.stringify(log)}, t + '\\n'); const no = (t, c = 1) => { process.stderr.write(t + '\\n'); process.exit(c); };
if (a[0] === '--version') { console.log('Docker version 29'); process.exit(0); }
if (${off}) no('failed to connect to the docker API at npipe:////./pipe/docker_engine');
if (a[0] === 'inspect') { if (!s.boxes.includes(a.at(-1))) no('Error: No such object: ' + a.at(-1)); console.log('true'); }
if (a[0] === 'image') { did('look ' + a.at(-1)); if (!s.images.includes(a.at(-1))) no('Error response from daemon: No such image: ' + a.at(-1)); console.log('sha256:1'); }
if (a[0] === 'pull') { did('pull ' + a[1]); s.images.push(a[1]); keep(); console.log('Downloaded ' + a[1]); }
if (a[0] === 'run') { const image = a[a.indexOf('sh') - 1]; const box = a[a.indexOf('--name') + 1];
  if (!s.images.includes(image)) { if (a[a.indexOf('--pull') + 1] === 'never') no('docker: Error response from daemon: No such image: ' + image, 125); did('pull ' + image); s.images.push(image); }
  if (s.boxes.includes(box)) no('Conflict. The container name is already in use', 125); did('run ' + image); s.boxes.push(box); keep(); }
if (a[0] === 'exec') console.log('ran in the box');
`);
  return { file, log: () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean), env: { ...process.env, COMEDY_DOCKER: file } };
}

test('a container starts from an image that is here, and a missing one is downloaded only after a yes', async () => {
  const d = fakeDocker(); const o = { env: d.env }; const pulls = () => d.log().filter((l) => l.startsWith('pull'));
  assert.equal((await ensureContainer({ container: 'a', image: 'here:1' }, o)).created, true);
  await assert.rejects(ensureContainer({ container: 'b', image: 'node:22' }, o), /node:22 isn’t on this PC/); assert.deepEqual(pulls(), []);
  await assert.rejects(ensureContainer({ container: 'b', image: 'node:22' }, { ...o, mayPull: async () => false }), /needs the user’s yes/); assert.deepEqual(pulls(), []);
  const asked = []; const yes = { ...o, mayPull: async (image) => { asked.push(image); return true; } };
  const two = await Promise.all([ensureContainer({ container: 'b', image: 'node:22' }, yes), ensureContainer({ container: 'b', image: 'node:22' }, yes)]); // (the AI reads two files at once)
  assert.ok(two.every((r) => r.started)); assert.deepEqual(asked, ['node:22']); assert.deepEqual(pulls(), ['pull node:22']);
});

test('the images a command starts are read out of it', () => {
  const of = (c) => imagesToRun(c).map((x) => x.image);
  for (const [command, images] of Object.entries({
    'docker run -it --rm -p 80:80 node:22 bash': ['node:22'], 'docker run -d --name web -v "$PWD:/w" -e A=1 nginx': ['nginx'], 'docker run -p8080:80 --network=host ghcr.io/a/b:1 --rm x': ['ghcr.io/a/b:1'],
    'docker --context far container run alpine': ['alpine'], 'sudo podman create fedora': ['fedora'], 'bash -c "docker run -itd redis"': ['redis'], 'docker run a && docker run b; docker run a': ['a', 'b'],
    'docker build -t app . && docker run app:latest': [], 'docker pull x && docker run x': [], 'docker run --pull never x': [], 'docker run --pull=never x': [], 'docker ps; docker exec web run': [], 'echo "docker run x"': [],
  })) assert.deepEqual(of(command), images, command);
});

test('docker pull counts as a download, and looking at containers does not', () => {
  for (const c of ['docker pull node:22', 'docker image pull x', 'podman pull x', 'docker compose pull', 'docker compose -f a.yml pull web', 'docker-compose pull']) assert.equal(astIsDownload(c), true, c);
  for (const c of ['docker ps', 'docker images', 'docker logs web', 'docker run --rm x git pull', 'docker compose exec web git pull', 'docker push x']) assert.equal(astIsDownload(c), false, c);
});

test('a docker run of the AI asks when its image is missing, and only then', async () => {
  const before = process.env.COMEDY_DOCKER;
  const go = async (d, command, { answer = 'accept', first = true, ctx = {} } = {}) => {
    process.env.COMEDY_DOCKER = d.file; const cards = []; const ask = createImageAsk({ asksFirst: () => first, askCard: async (c) => { cards.push(c.name); return { action: answer }; } });
    const said = await ask.imagesAllowed(command, '', ctx).then(() => 'runs', (e) => e.message); return { said, cards };
  };
  try {
    const d = fakeDocker();
    assert.deepEqual(await go(d, 'docker run here:1'), { said: 'runs', cards: [] }); assert.deepEqual(await go(d, 'docker run node:22'), { said: 'runs', cards: ['node:22'] });
    const no = await go(d, 'docker run node:22', { answer: 'decline' }); assert.match(no.said, /node:22 isn’t on this PC, and it was not downloaded/);
    assert.deepEqual(await go(d, 'docker run --pull always here:1'), { said: 'runs', cards: ['here:1'] }); assert.deepEqual(await go(d, 'docker run $IMAGE'), { said: 'runs', cards: ['$IMAGE'] });
    assert.deepEqual(await go(d, 'docker run node:22', { first: false }), { said: 'runs', cards: [] }); assert.deepEqual(await go(d, 'npm test'), { said: 'runs', cards: [] });
    const terminal = []; const r = await go(d, 'docker run node:22', { ctx: { confirm: async (q) => { terminal.push(q.question); return false; } } }); assert.match(terminal[0], /^Download the image node:22\?/); assert.deepEqual(r.cards, []); assert.match(r.said, /not downloaded/);
    process.env.COMEDY_DOCKER = d.file; let times = 0; const once = createImageAsk({ asksFirst: () => true, askCard: async () => { times++; return { action: 'decline' }; } });
    for (const turn of ['m1', 'm1', 'm2']) await assert.rejects(once.imagesAllowed('docker run node:22', '', { turn: { answer: turn } }), /Don’t try again/); assert.equal(times, 2); // (a no holds for the whole answer)
    assert.deepEqual(await go(fakeDocker({ off: true }), 'docker run node:22'), { said: 'runs', cards: [] }); // (its engine is off: the command says so)
  } finally { if (before === undefined) delete process.env.COMEDY_DOCKER; else process.env.COMEDY_DOCKER = before; }
});

const quiet = (data, d, more = {}) => ({ ...process.env, COMEDY_DATA: data, COMEDY_DOCKER: d.file, COMEDY_OUTPUT_DIR: dir('out'), COMEDY_PROJECTS_DIR: dir('projects'), COMEDY_SCRATCH_DIR: dir('scratch'), COMEDY_OBSIDIAN_DATA_BASE: dir('obs'), COMEDY_OBSIDIAN_APP: 'missing', COMEDY_NO_REVEAL: '1', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_ENGINE_AUTO: '0', COMEDY_BRIDGE_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_SEARCH_SOURCES: 'off', NO_COLOR: '1', ...more });
const box = (name) => ({ id: name, name, type: 'docker', workspace: `docker://${name}/workspace`, setupScript: 'npm ci', docker: { container: name, image: 'node:22', workspaceFolder: '/workspace' } });
const settingsIn = (name, more = {}) => { const data = dir(`data-${name}`); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ projectsSeeded: true, projects: [], environments: [box('one'), box('two')], customizations: { rtk: { enabled: false } }, ...more })); return data; };

test('the window: the question comes while the tool waits, and a setup script says which image it needs', { timeout: 60000 }, async () => {
  const d = fakeDocker(); const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: quiet(settingsIn('window'), d, { COMEDY_PORT: '0' }), windowsHide: true }); kids.add(child);
  const base = await new Promise((resolve, reject) => { let out = ''; const late = setTimeout(() => reject(new Error(`no server: ${out}`)), 30000); const on = (b) => { out += b; const m = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)/.exec(out); if (m) { clearTimeout(late); resolve(`http://127.0.0.1:${m[1]}`); } }; child.stdout.on('data', on); child.stderr.on('data', on); });
  const api = async (p, body) => (await fetch(`${base}${p}`, { method: body ? 'POST' : 'GET', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  const setup = await api('/api/environments/run-setup', { id: 'two' }); assert.deepEqual(setup, { needsImage: 'node:22' }); assert.ok(!d.log().some((l) => /^(pull|run)/.test(l)));
  const list = (action) => { const answer = api('/api/tools/run_command', { args: { command: 'ls' }, workspace: 'docker://one/workspace', sessionId: 'c1', confirmed: true, preset: 'all' }); return (async () => {
    let card; for (let i = 0; i < 100 && !card; i++) { card = (await api('/api/mcp/elicitations')).elicitations[0]; if (!card) await new Promise((r) => { setTimeout(r, 100); }); }
    assert.equal(card?.kind, 'image'); assert.equal(card.name, 'node:22'); await api('/api/mcp/elicitations', { id: card.id, action }); return answer; })(); };
  const no = await list('decline'); assert.match(no.output, /node:22 isn’t on this PC/); assert.ok(!d.log().some((l) => l.startsWith('pull')));
  const yes = await list('accept'); assert.match(yes.output, /ran in the box/); assert.deepEqual(d.log().filter((l) => l.startsWith('pull')), ['pull node:22']);
  assert.equal((await api('/api/environments/run-setup', { id: 'two' })).code, 0); // (it is here now: no question)
  stop(child); kids.delete(child);
});

test('the terminal asks too, and a no downloads nothing', { timeout: 90000 }, async () => {
  const json = (res, o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; const results = [];
  const model = { name: 'm:latest', model: 'm:latest', size: 1e9, digest: 'a'.repeat(64), modified_at: '2026-01-01T00:00:00Z', capabilities: ['completion', 'tools'], details: { family: 'llama', context_length: 32768 } };
  const ollama = http.createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    if (req.url === '/api/version') return json(res, { version: '0.40.0' }); if (req.url === '/api/tags') return json(res, { models: [model] }); if (req.url === '/api/ps') return json(res, { models: [] }); if (req.url === '/api/show') return json(res, { capabilities: model.capabilities, details: model.details, model_info: { 'llama.context_length': 32768 } });
    if (req.url !== '/api/chat') return json(res, {});
    const did = JSON.parse(b).messages.filter((m) => m.role === 'tool').at(-1); if (did) results.push(did.content);
    const message = did ? { role: 'assistant', content: 'finished' } : { role: 'assistant', content: '', tool_calls: [{ function: { name: 'run_command', arguments: { command: 'docker run --rm node:22 sh' } } }] };
    res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.end(`${JSON.stringify({ model: 'm:latest', message, done: false })}\n${JSON.stringify({ model: 'm:latest', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 5, eval_count: 5 })}\n`); return undefined;
  });
  await new Promise((r) => { ollama.listen(0, '127.0.0.1', r); }); servers.push(ollama);
  const d = fakeDocker(); const data = settingsIn('terminal', { ollamaUrl: `http://127.0.0.1:${ollama.address().port}`, lastModel: { provider: 'ollama', name: 'm:latest' } });
  const c = spawn(process.execPath, [path.join(ROOT, 'cli.js'), 'run', '--perm', 'all', '--output-format', 'stream-json', '--input-format', 'stream-json', '--permission-prompt-tool', 'stdio', '--dir', dir('ws')], { env: quiet(data, d, { COMEDY_PORT: '0' }), windowsHide: true }); kids.add(c);
  const asked = []; let out = ''; let rest = '';
  await new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error(`no answer: ${out.slice(-1500)}`)), 60000);
    c.stderr.on('data', (x) => { out += x; }); c.on('close', () => { clearTimeout(late); resolve(); });
    c.stdout.on('data', (x) => { out += x; rest += x; const lines = rest.split('\n'); rest = lines.pop(); for (const l of lines) { let ev; try { ev = JSON.parse(l); } catch { continue; }
      if (ev.type === 'permission_request') { asked.push(ev); c.stdin.write(`${JSON.stringify({ type: 'permission_response', id: ev.id, allow: false })}\n`); }
      if (ev.type === 'result') c.stdin.end(); } });
    c.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: 'Start the node container with docker.' } })}\n`);
  });
  kids.delete(c);
  assert.deepEqual(asked.map((e) => [e.tool_name, e.input, e.each_time]), [['download_image', { image: 'node:22' }, true]], out.slice(-1500)); assert.match(results[0], /node:22 isn’t on this PC, and it was not downloaded/); assert.ok(!d.log().some((l) => /^(pull|run)/.test(l)));
});
