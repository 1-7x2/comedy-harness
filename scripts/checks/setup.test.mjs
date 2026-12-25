// Checks for the setup, its checklist and the uninstaller (lib/setup/, public/setup.js, the installer templates).
// Nothing here downloads, installs or removes anything on this PC: a local server plays GitHub, a stand-in script
// plays every installer, every folder is a temporary one, and the uninstaller runs with system: false (it then leaves
// this PC's registry, shortcuts, PATH, IDEs and browsers alone).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WIN = process.platform === 'win32';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-setup-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* later */ } });
const mk = (p, text = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

const { installTarget } = await import('../../lib/setup/index.js');
const { safeToDelete, uninstallPlan, runUninstall, finishScript } = await import('../../lib/setup/uninstall.js');
const { ensurePlainCopy, writeCommands, plainCli } = await import('../../lib/setup/commands.js');
const apps = await import('../../lib/setup/apps.js');

test('the setup never empties a folder of yours: one with other files gets a Comedy Harness folder inside', () => {
  const empty = path.join(tmp, 'pick-empty'); fs.mkdirSync(empty);
  const mine = path.join(tmp, 'pick-mine'); mk(path.join(mine, 'holiday.jpg'));
  const ours = path.join(tmp, 'pick-ours'); mk(path.join(ours, 'Comedy Harness.exe'));
  assert.equal(installTarget(empty), empty);
  assert.equal(installTarget(mine), path.join(mine, 'Comedy Harness'));
  assert.equal(installTarget(ours), ours, 'an older install is updated in place');
  assert.equal(installTarget(path.join(tmp, 'not-there-yet')), path.join(tmp, 'not-there-yet'));
});

test('what may be deleted: never a drive root, the home folder, a system folder or a Git checkout', () => {
  const home = os.homedir();
  for (const p of [path.parse(home).root, home, path.join(home, 'Documents'), path.join(home, 'Desktop'), os.tmpdir(), 'relative/path', '']) assert.equal(safeToDelete(p), false, p);
  assert.equal(safeToDelete(path.join(home, 'AppData', 'Roaming', 'Comedy Harness')), true);
  const src = path.join(tmp, 'source'); mk(path.join(src, '.git', 'HEAD'));
  assert.equal(safeToDelete(src), false, 'a source folder stays');
});

function fakePc(name) {
  const base = path.join(tmp, name);
  const home = path.join(base, 'home');
  const userData = path.join(base, 'roaming', 'Comedy Harness');
  const data = path.join(userData, 'data');
  const app = path.join(base, 'Programs', 'Comedy Harness');
  mk(path.join(app, 'Comedy Harness.exe'));
  mk(path.join(data, 'sessions', 'a.json'), '{}');
  mk(path.join(data, 'drafts', 'b.json'), '{}');
  mk(path.join(data, 'settings.json'), '{"language":"de"}');
  mk(path.join(data, 'trust.json'), '{}');
  mk(path.join(data, 'tools', 'node', 'tool.json'), '{}');
  mk(path.join(data, 'lsp', 'package.json'), '{}');
  mk(path.join(data, 'logs', 'errors.log'));
  mk(path.join(userData, 'Cache', 'data_0'));
  mk(path.join(home, '.comedy', 'rules.md'));
  const setupFile = mk(path.join(base, 'Downloads', 'Comedy Harness Setup 1.0.4.exe'), 'setup-bytes');
  const output = path.join(home, 'Documents', 'Comedy Harness'); mk(path.join(output, 'Images', 'cat.png'));
  return { base, home, userData, data, app, setupFile, output };
}

test('the uninstaller sorts what it found: what always goes, what can\'t be got back, and the setup\'s programs', async () => {
  const pc = fakePc('plan');
  const record = { installDir: pc.app, setupFile: pc.setupFile, setupSize: fs.statSync(pc.setupFile).size, installed: { obsidian: { ok: true }, gh: { ok: true }, git: { ok: false } } };
  const plan = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') });
  const ids = (list) => list.map((g) => g.id);
  assert.deepEqual(ids(plan.keep), ['chats', 'settings', 'files', 'own']);
  assert.deepEqual(ids(plan.remove), ['app', 'tools', 'caches', 'setup']);
  const keep = Object.fromEntries(plan.keep.map((g) => [g.id, g.paths.map((p) => path.basename(p)).sort()]));
  assert.deepEqual(keep.chats, ['drafts', 'sessions']);
  assert.deepEqual(keep.settings, ['settings.json', 'trust.json']);
  const tools = plan.remove.find((g) => g.id === 'tools').paths.map((p) => path.basename(p)).sort();
  assert.deepEqual(tools, ['logs', 'lsp', 'tools']);
  assert.ok(plan.remove.find((g) => g.id === 'caches').paths.some((p) => p.endsWith('Cache')), 'the desktop app\'s own caches');
  assert.ok(plan.keep.every((g) => g.size > 0));
  // Only programs the setup installed, only those that worked (its own GitHub CLI goes with the data folder), and only
  // when they are still there. Looked for in the stand-in home folder, not this PC's.
  process.env.COMEDY_SETUP_HOME = pc.home;
  try {
    assert.deepEqual((await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') })).apps.map((a) => a.id), []);
    mk(path.join(pc.home, WIN ? 'AppData/Local/Programs/Obsidian/Obsidian.exe' : process.platform === 'darwin' ? 'Applications/Obsidian.app/Contents/Info.plist' : '.local/share/flatpak/exports/bin/md.obsidian.Obsidian'));
    if (process.platform !== 'linux') assert.deepEqual((await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') })).apps.map((a) => a.id), ['obsidian']);
  } finally { delete process.env.COMEDY_SETUP_HOME; }
  fs.writeFileSync(pc.setupFile, 'a different file with the same name');
  const again = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') });
  assert.ok(!again.remove.some((g) => g.id === 'setup'), 'a setup file that changed since is not the one it came from');
  mk(path.join(pc.app, '.git', 'HEAD'));
  const source = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') });
  assert.equal(source.source, true);
  assert.ok(!source.remove.some((g) => g.id === 'app'), 'a source folder with Git stays');
});

test('uninstalling keeps exactly what was ticked, and leaves the app\'s folder for after the window closes', async () => {
  const pc = fakePc('run');
  const record = { installDir: pc.app };
  const plan = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') });
  const r = await runUninstall(plan, { keep: ['chats', 'files'] }, { home: pc.home, system: false });
  assert.ok(fs.existsSync(path.join(pc.data, 'sessions', 'a.json')), 'chats kept');
  assert.ok(fs.existsSync(path.join(pc.output, 'Images', 'cat.png')), 'the AI\'s files kept');
  for (const gone of [path.join(pc.data, 'settings.json'), path.join(pc.data, 'tools'), path.join(pc.data, 'lsp'), path.join(pc.userData, 'Cache'), path.join(pc.home, '.comedy')]) assert.ok(!fs.existsSync(gone), `${gone} deleted`);
  assert.ok(fs.existsSync(pc.app), 'the app\'s folder waits for the window to close');
  assert.ok(r.later.includes(pc.app));
  assert.ok(!r.later.includes(pc.userData), 'its folder holds what was kept');

  const pc2 = fakePc('run-all');
  const plan2 = await uninstallPlan({ dataDir: pc2.data, installDir: pc2.app, record: { installDir: pc2.app }, home: pc2.home, userData: pc2.userData, outputDir: pc2.output, worktrees: path.join(pc2.base, 'worktrees') });
  const r2 = await runUninstall(plan2, { keep: [] }, { home: pc2.home, system: false });
  assert.ok(!fs.existsSync(pc2.data), 'nothing kept: the data folder goes');
  assert.ok(!fs.existsSync(pc2.output));
  assert.ok(r2.later.includes(pc2.app));
});

test('the clean-up script waits for the app, deletes what is left, then itself', { skip: !WIN && 'its PowerShell form runs on Windows; the sh form is checked below' }, () => {
  const dir = path.join(tmp, 'finish');
  const files = [mk(path.join(dir, 'app', 'Comedy Harness.exe')), mk(path.join(dir, 'Setup.exe'))];
  const script = path.join(dir, 'finish.ps1');
  fs.writeFileSync(script, finishScript([path.join(dir, 'app'), files[1]], { appDir: path.join(dir, 'app'), pid: 999999 }));
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(dir, 'app')) && !fs.existsSync(files[1]) && !fs.existsSync(script));
});

test('the clean-up script for macOS and Linux', () => {
  const sh = finishScript(['/home/u/.local/opt/comedy-harness', "/tmp/it's here"], { pid: 4242, platform: 'linux' });
  assert.match(sh, /^#!\/bin\/sh\n/);
  assert.match(sh, /kill -0 4242/);
  assert.match(sh, /rm -rf -- '\/home\/u\/\.local\/opt\/comedy-harness'/);
  assert.match(sh, /rm -rf -- '\/tmp\/it'\\''s here'/, 'a quote in a path is kept as text');
  assert.match(sh, /rm -f -- "\$0"/);
});

test('an installed app gets a plain copy of its code for the CLI and the IDEs, and the comedy command', async () => {
  const root = path.join(tmp, 'asar-root');
  mk(path.join(root, 'package.json'), '{"name":"comedy-harness"}'); mk(path.join(root, 'cli.js'), '// cli'); mk(path.join(root, 'lib', 'a.js'));
  mk(path.join(root, 'electron', 'main.js')); mk(path.join(root, 'node_modules', 'x', 'index.js'));
  const data = path.join(tmp, 'plain-data');
  const dir = await ensurePlainCopy({ root, dataDir: data, stamp: { version: '1.0.4', commit: 'a'.repeat(40) } });
  assert.ok(fs.existsSync(path.join(dir, 'cli.js')) && fs.existsSync(path.join(dir, 'lib', 'a.js')));
  assert.ok(!fs.existsSync(path.join(dir, 'electron')) && !fs.existsSync(path.join(dir, 'node_modules')), 'only what the CLI needs');
  assert.equal(plainCli(data), path.join(dir, 'cli.js'));
  fs.writeFileSync(path.join(root, 'cli.js'), '// newer');
  await ensurePlainCopy({ root, dataDir: data, stamp: { version: '1.0.4', commit: 'a'.repeat(40) } });
  assert.equal(fs.readFileSync(path.join(dir, 'cli.js'), 'utf8'), '// cli', 'the same build is not copied again');
  await ensurePlainCopy({ root, dataDir: data, stamp: { version: '1.0.5', commit: 'b'.repeat(40) } });
  assert.equal(fs.readFileSync(path.join(dir, 'cli.js'), 'utf8'), '// newer', 'an update brings a new copy');
  const { made, dir: bin } = writeCommands(data);
  assert.deepEqual(made, ['comedy']);
  const launcher = fs.readFileSync(path.join(bin, WIN ? 'comedy.cmd' : 'comedy'), 'utf8');
  assert.ok(launcher.includes(path.join(dir, 'cli.js')) && launcher.includes(data));
});

// ---------------------------------------------------------------- the checklist's programs
test('each program\'s release file, for every system', () => {
  assert.ok(apps.assetFor('ollama', 'v0.40.20', { platform: 'win32' }).test('OllamaSetup.exe'));
  assert.ok(apps.assetFor('ollama', 'v0.40.20', { platform: 'darwin' }).test('Ollama-darwin.zip'));
  assert.ok(apps.assetFor('ollama', 'v0.40.20', { platform: 'linux' }).test('install.sh'));
  assert.ok(apps.assetFor('obsidian', 'v1.15.1', { platform: 'win32' }).test('Obsidian-1.15.1.exe'));
  assert.ok(!apps.assetFor('obsidian', 'v1.15.1', { platform: 'win32' }).test('Obsidian-1.15.1-arm64.AppImage'));
  assert.ok(apps.assetFor('obsidian', 'v1.15.1', { platform: 'darwin' }).test('Obsidian-1.15.1.dmg'));
  assert.ok(apps.assetFor('obsidian', 'v1.15.1', { platform: 'linux', arch: 'x64' }).test('obsidian_1.15.1_amd64.deb'));
  assert.ok(apps.assetFor('git', 'v2.56.1.windows.2', { arch: 'x64' }).test('Git-2.56.1.2-64-bit.exe'));
  assert.ok(!apps.assetFor('git', 'v2.56.1.windows.2', { arch: 'x64' }).test('Git-2.56.1.2-64-bit.tar.bz2'));
  assert.deepEqual(apps.APPS.map((a) => a.id), ['ollama', 'obsidian', 'git', 'gh']);
});

test('a program downloads from its release, checked against its SHA-256, and its setup runs; a wrong file never runs', { skip: !WIN && 'the stand-in setup is the Windows path' }, async () => {
  const file = Buffer.from('pretend OllamaSetup.exe');
  const good = crypto.createHash('sha256').update(file).digest('hex');
  let digest = good;
  const server = http.createServer((req, res) => {
    if (req.url === '/repos/ollama/ollama/releases/latest') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ tag_name: 'v0.40.20', assets: [{ name: 'OllamaSetup.exe', size: file.length, digest: `sha256:${digest}`, browser_download_url: `http://127.0.0.1:${server.address().port}/dl/OllamaSetup.exe` }] })); }
    if (req.url === '/dl/OllamaSetup.exe') { res.writeHead(200, { 'content-length': file.length }); return res.end(file); }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const log = path.join(tmp, 'ran.log');
  const runner = mk(path.join(tmp, 'runner.mjs'), `import fs from 'node:fs'; const [file, ...args] = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ name: file.split(/[\\\\/]/).pop(), args, body: fs.readFileSync(file, 'utf8') }) + '\\n');`);
  const env = { COMEDY_SETUP_GITHUB: `http://127.0.0.1:${server.address().port}`, COMEDY_SETUP_RUN: runner };
  const before = { ...process.env };
  Object.assign(process.env, env);
  try {
    const ok = await apps.installApp('ollama', { dataDir: path.join(tmp, 'apps-data'), tmp: path.join(tmp, 'apps-tmp') });
    assert.equal(ok.ok, true, ok.error);
    const ran = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(ran, [{ name: 'OllamaSetup.exe', args: ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES'], body: 'pretend OllamaSetup.exe' }]);
    assert.ok(!fs.existsSync(path.join(tmp, 'apps-tmp', 'ollama')), 'the download is removed afterwards');
    digest = 'f'.repeat(64);
    const bad = await apps.installApp('ollama', { dataDir: path.join(tmp, 'apps-data'), tmp: path.join(tmp, 'apps-tmp') });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /checksum/);
    assert.equal(bad.page, 'https://ollama.com/download');
    assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 1, 'the wrong file never ran');
  } finally {
    for (const k of Object.keys(env)) { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; }
    server.close();
  }
});

test('a GitHub token from COMEDY_GITHUB_TOKEN goes to api.github.com and nowhere else', async () => {
  const { githubAuth } = await import('../../lib/codetools.js');
  const was = process.env.COMEDY_GITHUB_TOKEN;
  try {
    delete process.env.COMEDY_GITHUB_TOKEN;
    assert.deepEqual(githubAuth('https://api.github.com/repos/cli/cli/releases/latest'), {});
    process.env.COMEDY_GITHUB_TOKEN = 'ghs_test';
    assert.deepEqual(githubAuth('https://api.github.com/repos/cli/cli/releases/latest'), { authorization: 'Bearer ghs_test' });
    for (const url of ['https://github.com/cli/cli/releases/download/v2/gh.zip', 'https://objects.githubusercontent.com/x', 'http://127.0.0.1:9/repos/a/b/releases/latest', 'https://api.github.com.example.com/x', 'not a url']) assert.deepEqual(githubAuth(url), {}, url);
  } finally { if (was === undefined) delete process.env.COMEDY_GITHUB_TOKEN; else process.env.COMEDY_GITHUB_TOKEN = was; }
});

test('the setup\'s routes: the language goes into settings.json without touching the rest, and a job reports each step', async () => {
  const { createSetup } = await import('../../lib/setup/index.js');
  const data = path.join(tmp, 'routes-data');
  mk(path.join(data, 'settings.json'), JSON.stringify({ apiKeys: { openai: 'dpapi:sealed' }, theme: 'dark' }));
  const calls = [];
  const handle = createSetup({ dataDir: data, mode: 'app', ensureTools: async () => ({ ok: true, results: [{ id: 'node', name: 'Node.js', ok: true }] }),
    installApp: async (id) => { calls.push(id); return id === 'git' ? { ok: false, error: 'nope', page: 'https://git-scm.com/downloads' } : { ok: true, how: 'download' }; } });
  const call = async (method, p, body) => {
    const req = Object.assign((async function* () { if (body) yield Buffer.from(JSON.stringify(body)); })(), { method, url: p });
    let status = 0; let out = '';
    const res = { writeHead: (s) => { status = s; }, end: (t) => { out = t; } };
    const handled = await handle(req, res, new URL(p, 'http://127.0.0.1'));
    return { handled, status, body: out ? JSON.parse(out) : null };
  };
  assert.equal((await call('POST', '/api/setup/language', { language: 'ja' })).status, 200);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')), { apiKeys: { openai: 'dpapi:sealed' }, theme: 'dark', language: 'ja' });
  assert.equal((await call('POST', '/api/setup/language', { language: 'xx' })).status, 400);
  assert.equal((await call('POST', '/api/setup/start', { apps: ['ollama', 'git', 'nonsense'], path: false })).status, 200);
  let job;
  for (let i = 0; i < 600; i++) { job = (await call('GET', '/api/setup/job')).body; if (job.done) break; await new Promise((r) => setTimeout(r, 50)); }
  assert.equal(job.done, true);
  assert.deepEqual(calls, ['ollama', 'git'], 'only the programs it offers');
  const st = Object.fromEntries(job.steps.map((s) => [s.id, s.state]));
  assert.deepEqual(st, { tools: 'done', 'app:ollama': 'done', 'app:git': 'failed', commands: 'done' });
  assert.equal(job.steps.find((s) => s.id === 'app:git').page, 'https://git-scm.com/downloads');
  const record = JSON.parse(fs.readFileSync(path.join(data, 'setup.json'), 'utf8'));
  assert.equal(record.done, true);
  assert.deepEqual(Object.keys(record.installed), ['ollama'], 'the uninstaller offers only what really came');
  assert.equal((await call('GET', '/api/setup/uninstall')).handled, false, 'the uninstaller\'s routes are not in the app');
});

test('a data folder somewhere else never takes the folder around it along', async () => {
  const pc = fakePc('custom-data');
  // COMEDY_DATA in a folder of the user's own, next to their other files.
  const work = path.join(pc.base, 'work');
  const data = path.join(work, 'ch-data');
  mk(path.join(work, 'notes.txt'), 'mine');
  mk(path.join(work, 'project', 'main.c'), 'int main;');
  mk(path.join(data, 'sessions', 'a.json'), '{}');
  mk(path.join(data, 'settings.json'), '{}');
  const plan = await uninstallPlan({ dataDir: data, installDir: pc.app, record: { installDir: pc.app }, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') });
  assert.equal(plan.ownParent, false);
  const r = await runUninstall(plan, { keep: [] }, { home: pc.home, system: false });
  assert.ok(!fs.existsSync(data), 'the data folder goes');
  assert.ok(!r.later.some((p) => path.resolve(p) === path.resolve(work)), 'the folder around it is not deleted later');
  assert.equal(fs.readFileSync(path.join(work, 'notes.txt'), 'utf8'), 'mine');
  assert.ok(fs.existsSync(path.join(work, 'project', 'main.c')));
  // The default place: the desktop app's own folder may go with it.
  const own = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record: { installDir: pc.app }, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') });
  assert.equal(own.ownParent, true);
});

test('Windows uninstalls a program by its whole name and publisher, never one whose name only starts the same', async () => {
  const { UNINSTALL_ENTRIES } = await import('../../lib/setup/uninstall.js');
  const pick = (id, entries) => entries.find(([n, p]) => UNINSTALL_ENTRIES[id].name.test(n) && UNINSTALL_ENTRIES[id].pub.test(p))?.[0] || null;
  // This order is a real PC's: GitHub Desktop comes first under HKCU.
  const pc = [['GitHub Desktop', 'GitHub, Inc.'], ['Git LFS version 3.8.0', 'GitHub, Inc.'], ['GitHub CLI', 'GitHub, Inc.'], ['GitKraken', 'Axosoft, LLC'],
    ['Git Extensions 5.2.1', 'Git Extensions'], ['Ollama version 0.40.22', 'Ollama'], ['Obsidian', 'Obsidian'], ['Git', 'The Git Development Community']];
  assert.equal(pick('git', pc), 'Git');
  assert.equal(pick('git', [['Git version 2.45.1', 'The Git Development Community']]), 'Git version 2.45.1');
  assert.equal(pick('git', pc.slice(0, 5)), null, 'without Git itself, nothing');
  assert.equal(pick('git', [['Git', 'Someone Else']]), null, 'the publisher counts too');
  assert.equal(pick('ollama', pc), 'Ollama version 0.40.22');
  assert.equal(pick('ollama', [['Ollama Helper', 'Ollama']]), null);
  assert.equal(pick('obsidian', pc), 'Obsidian');
  assert.equal(pick('obsidian', [['Obsidian 1.5.3', 'Dynalist Inc.']]), 'Obsidian 1.5.3');
  assert.equal(pick('obsidian', [['Obsidian Web Clipper', 'Obsidian']]), null);
});

test('only the launchers Comedy Harness made are taken out of ~/.local/bin', async () => {
  const { ourLauncher } = await import('../../lib/setup/uninstall.js');
  const { renderLauncher } = await import('../installer/linux.mjs');
  const bin = path.join(tmp, 'launchers', 'data', 'tools', 'bin');
  const local = path.join(tmp, 'launchers', 'home', '.local', 'bin');
  mk(path.join(bin, 'comedy'), '#!/bin/sh');
  assert.equal(ourLauncher(mk(path.join(local, 'comedy-harness'), renderLauncher(path.join(os.homedir(), '.local/opt/comedy-harness/comedy-harness'))), bin), true, 'the Linux setup\'s launcher');
  assert.equal(ourLauncher(mk(path.join(local, 'gh'), '#!/bin/sh\nexec /opt/my-gh/gh "$@"\n'), bin), false, 'a gh of yours');
  assert.equal(ourLauncher(mk(path.join(local, 'comedy'), '#!/bin/sh\necho my own comedy\n'), bin), false, 'a comedy of yours');
  assert.equal(ourLauncher(path.join(local, 'missing'), bin), false);
  if (WIN) return; // links need extra rights on Windows; the launchers there are in the user's Path, not ~/.local/bin
  const linkOurs = path.join(local, 'ours'); fs.symlinkSync(path.join(bin, 'comedy'), linkOurs);
  const linkYours = path.join(local, 'yours'); fs.symlinkSync('/usr/bin/env', linkYours);
  assert.equal(ourLauncher(linkOurs, bin), true);
  assert.equal(ourLauncher(linkYours, bin), false);
  assert.equal(ourLauncher(linkOurs, ''), false, 'without the bin folder a link is not known to be ours');
});

test('the comedy command never replaces a file of yours in ~/.local/bin', { skip: WIN && 'Windows puts the folder on the user\'s Path instead' }, async () => {
  const { addToPath } = await import('../../lib/setup/commands.js');
  const home = path.join(tmp, 'addpath', 'home');
  const data = path.join(tmp, 'addpath', 'data');
  const bin = path.join(data, 'tools', 'bin');
  mk(path.join(bin, 'comedy'), '#!/bin/sh');
  mk(path.join(bin, 'gh'), '#!/bin/sh');
  const mine = mk(path.join(home, '.local', 'bin', 'gh'), '#!/bin/sh\necho my gh\n');
  const pathWas = process.env.PATH;
  process.env.PATH = `${path.join(home, '.local', 'bin')}:${pathWas}`; // so no profile line is written
  try {
    const r = addToPath(data, { home });
    assert.deepEqual(r.skipped, ['gh']);
    assert.equal(fs.readFileSync(mine, 'utf8'), '#!/bin/sh\necho my gh\n', 'yours stays');
    assert.equal(path.resolve(path.dirname(mine), fs.readlinkSync(path.join(home, '.local', 'bin', 'comedy'))), path.join(bin, 'comedy'));
    assert.deepEqual(addToPath(data, { home }).skipped, ['gh'], 'a second run replaces its own link and still leaves yours');
  } finally { process.env.PATH = pathWas; }
});

test('the uninstaller does nothing when it isn\'t told what to keep', async () => {
  const { createSetup } = await import('../../lib/setup/index.js');
  const pc = fakePc('no-keep');
  let started = 0;
  const handle = createSetup({ dataDir: pc.data, mode: 'uninstall', appDir: pc.app, userData: pc.userData, system: false, startFinish: () => { started++; } });
  const call = async (method, p, raw) => {
    const req = Object.assign((async function* () { if (raw !== undefined) yield Buffer.from(raw); })(), { method, url: p });
    let status = 0;
    const res = { writeHead: (st) => { status = st; }, end: () => {} };
    await handle(req, res, new URL(p, 'http://127.0.0.1'));
    return status;
  };
  for (const raw of ['{}', 'not json', JSON.stringify({ keep: 'chats' }), JSON.stringify({ apps: ['ollama'] })]) assert.equal(await call('POST', '/api/setup/uninstall', raw), 400, raw);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(started, 0);
  for (const kept of [path.join(pc.data, 'sessions', 'a.json'), path.join(pc.data, 'settings.json'), pc.app]) assert.ok(fs.existsSync(kept), `${kept} is still there`);
});

test('a macOS app bundle of ours is installed over, never into', async () => {
  const dir = path.join(tmp, 'mac-target', 'Comedy Harness.app');
  mk(path.join(dir, 'Contents', 'MacOS', 'Comedy Harness'));
  assert.equal(installTarget(dir), path.resolve(dir));
  const other = path.join(tmp, 'mac-target', 'Other.app');
  mk(path.join(other, 'Contents', 'MacOS', 'Other'));
  assert.equal(installTarget(other, { mac: false }), path.join(path.resolve(other), 'Comedy Harness'), 'someone else\'s bundle is not ours');
  // On a Mac the folder to install into is an .app: one that is not ours is never gone into, the app goes beside it.
  const apps2 = path.join(tmp, 'mac-target-2');
  mk(path.join(apps2, 'Comedy Harness.app', 'Contents', 'MacOS', 'Somebody Else'));
  assert.equal(installTarget(path.join(apps2, 'Comedy Harness.app'), { mac: true }), path.join(apps2, 'Comedy Harness 2.app'));
  mk(path.join(apps2, 'Comedy Harness 2.app', 'Contents', 'MacOS', 'Comedy Harness'));
  assert.equal(installTarget(path.join(apps2, 'Comedy Harness 2.app'), { mac: true }), path.join(apps2, 'Comedy Harness 2.app'), 'and is updated there the next time');
});

test('closing other copies never touches the uninstaller\'s own processes or a folder that only starts the same', async () => {
  const { otherProcesses } = await import('../../lib/setup/index.js');
  const dir = '/home/u/.local/opt/comedy-harness';
  const ps = [
    '  100     1 /home/u/.local/opt/comedy-harness/comedy-harness --uninstall',
    '  101   100 /home/u/.local/opt/comedy-harness/comedy-harness --type=zygote',
    '  102   101 /home/u/.local/opt/comedy-harness/comedy-harness --type=renderer',
    '  103   102 /home/u/.local/opt/comedy-harness/chrome_crashpad_handler',
    '  200     1 /home/u/.local/opt/comedy-harness/comedy-harness',
    '  201   200 /home/u/.local/opt/comedy-harness/comedy-harness --type=gpu-process',
    '  300     1 /home/u/.local/opt/comedy-harness-old/comedy-harness',
    '  301     1 /home/u/.local/opt/comedy-harness2/run',
    '  400     1 /usr/bin/bash',
  ].join('\n');
  assert.deepEqual(otherProcesses(ps, dir, 100), [200, 201]);
  assert.deepEqual(otherProcesses(ps, `${dir}/`, 100), [200, 201], 'a / at the end changes nothing');
  assert.deepEqual(otherProcesses(ps, dir, 200), [100, 101, 102, 103]);
});

test('a download whose file can\'t be written fails, instead of crashing the app or waiting forever', async () => {
  const { saveBody } = await import('../../lib/downloads.js');
  const res = { headers: new Headers({ 'content-length': '6' }), body: (async function* () { yield Buffer.from('abc'); yield Buffer.from('def'); })() };
  const file = path.join(tmp, 'no-such-folder', 'deeper', 'file.bin');
  const r = await Promise.race([saveBody(res, file, null).then(() => 'saved', (e) => `failed: ${e.code || e.message}`), new Promise((ok) => setTimeout(() => ok('waited'), 5000))]);
  assert.match(r, /^failed: ENOENT/);
  const good = path.join(tmp, 'saved.bin');
  const done = await saveBody({ headers: new Headers(), body: (async function* () { yield Buffer.from('abc'); })() }, good, null);
  assert.equal(fs.readFileSync(good, 'utf8'), 'abc');
  assert.equal(done.sha256, crypto.createHash('sha256').update('abc').digest('hex'));
});

// ---------------------------------------------------------------- the installers
test('the Windows setup opens the setup window, and its uninstall entry opens the uninstaller', async () => {
  const { renderInstallPs1, renderSed } = await import('../installer/windows.mjs');
  const ps = renderInstallPs1({ version: '1.0.4' });
  assert.match(ps, /Start-Process -FilePath \$guiExe -ArgumentList "--setup" -PassThru/);
  assert.match(ps, /\$p\.WaitForExit\(\)/, 'waits for the window only, not the app it opens at the end');
  assert.match(ps, /CH_SETUP_CONSOLE/);
  assert.match(ps, /"UninstallString" -PropertyType String -Value "`"\$exePath`" --uninstall"/);
  assert.match(ps, /"QuietUninstallString" -PropertyType String -Value "`"\$uninstallPath`" \/S"/);
  assert.match(ps, /-not \(Test-Path -LiteralPath \(Join-Path \$full \$ExeName\)\)\) \{ \$full = Join-Path \$full \$DefaultAppName \}/);
  assert.match(renderSed({ stageDir: 'C:\\s', outPath: 'C:\\o.exe', version: '1.0.4' }), /ShowInstallProgramWindow=1/);
  const { renderUserInstallSh } = await import('../installer/linux.mjs');
  assert.match(renderUserInstallSh({ version: '1.0.4' }), /CH_SETUP_SH="\$\{SCRIPT_DIR\}\/install\.sh" "\$\{SCRIPT_DIR\}\/app\/comedy-harness" --setup/);
});

test('a quiet install puts the app in its folder, and never empties a folder of yours', { skip: !WIN && 'install.ps1 is the Windows setup' }, async () => {
  const { renderInstallPs1 } = await import('../installer/windows.mjs');
  const stage = path.join(tmp, 'stage');
  mk(path.join(tmp, 'zipsrc', 'Comedy Harness.exe'), 'not really an exe');
  mk(path.join(tmp, 'zipsrc', 'resources', 'app.asar'), 'asar');
  fs.mkdirSync(stage, { recursive: true });
  const zip = spawnSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${path.join(tmp, 'zipsrc')}', '${path.join(stage, 'app.zip')}')`], { windowsHide: true, timeout: 60000 });
  assert.equal(zip.status, 0);
  fs.writeFileSync(path.join(stage, 'install.ps1'), renderInstallPs1({ version: '1.0.4' }), 'latin1');
  const run = (dir) => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(stage, 'install.ps1'), '--', '/S', `/D=${dir}`, '/NOSHORTCUTS', '/NOREGISTRY'], { encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, CH_STAGE: stage } });
  const fresh = path.join(tmp, 'target-new');
  let r = run(fresh);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.ok(fs.existsSync(path.join(fresh, 'Comedy Harness.exe')) && fs.existsSync(path.join(fresh, 'uninstall.cmd')));
  const yours = path.join(tmp, 'target-yours');
  mk(path.join(yours, 'my-thesis.docx'), 'precious');
  r = run(yours);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(fs.readFileSync(path.join(yours, 'my-thesis.docx'), 'utf8'), 'precious', 'the file of yours is still there');
  assert.ok(fs.existsSync(path.join(yours, 'Comedy Harness', 'Comedy Harness.exe')), 'the app went into a folder of its own');
  r = run(fresh);
  assert.equal(r.status, 0, 'an update goes into the same folder');
  assert.ok(fs.existsSync(path.join(fresh, 'Comedy Harness.exe')) && !fs.existsSync(path.join(fresh, 'Comedy Harness')));
});

// ---------------------------------------------------------------- the page
test('every text of the setup page and its guides is in the catalog, in all ten languages', async () => {
  const en = new Set(fs.readFileSync(path.join(ROOT, 'scripts', 'i18n', 'en.txt'), 'utf8').split(/\r?\n/).map((l) => l.split('\t').slice(1).join('\t')));
  const { GUIDES } = await import('../../public/setupguides.js');
  const texts = [];
  for (const g of Object.values(GUIDES)) {
    texts.push(g.lead);
    for (const s of g.steps) {
      texts.push(s.title, ...(Array.isArray(s.text) ? s.text : Object.values(s.text || {})), ...(s.after ? [s.after] : []), ...(s.keys || []).map(([, w]) => w), ...(s.act || []).filter((a) => a.label).map((a) => a.label));
    }
  }
  const missing = texts.filter((t) => !en.has(t));
  assert.deepEqual(missing, []);
  for (const code of ['zh-CN', 'fr', 'de', 'id', 'ja', 'ko', 'pt', 'ru', 'es']) {
    const strings = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${code}.json`), 'utf8')).strings;
    const untranslated = texts.filter((t) => !strings[t]);
    assert.deepEqual(untranslated, [], code);
  }
});

// ---------------------------------------------------------------- the second review's fixes (2026-12-12)
test('the uninstaller deletes a folder only when it holds nothing but the app; in a folder of yours only the app\'s files go', async () => {
  const { appParts } = await import('../../lib/setup/uninstall.js');
  const runtime = ['resources/app.asar', 'locales/en-US.pak', 'LICENSE', 'ffmpeg.dll', 'icudtl.dat', 'uninstall.cmd'];
  const alone = path.join(tmp, 'parts-alone');
  for (const f of [WIN ? 'Comedy Harness.exe' : 'comedy-harness', ...runtime]) mk(path.join(alone, f));
  assert.deepEqual(appParts(alone), { whole: true, parts: [alone] });
  const mixed = path.join(tmp, 'parts-mixed');
  for (const f of [WIN ? 'Comedy Harness.exe' : 'comedy-harness', ...runtime, 'holiday.jpg', 'notes/todo.md', 'other.dll']) mk(path.join(mixed, f));
  const got = appParts(mixed);
  assert.equal(got.whole, false);
  const names = got.parts.map((p) => path.basename(p)).sort();
  assert.ok(!names.includes('holiday.jpg') && !names.includes('notes') && !names.includes('other.dll'), names.join(','));
  assert.ok(names.includes('resources') && names.includes('LICENSE'));
  assert.equal(appParts(path.join(tmp, 'parts-none')), null, 'not there');
  const yours = path.join(tmp, 'parts-yours'); mk(path.join(yours, 'resources', 'x')); mk(path.join(yours, 'LICENSE'));
  assert.equal(appParts(yours), null, 'without the app\'s program it isn\'t the app\'s folder');
  const bundle = path.join(tmp, 'parts-mac', 'Comedy Harness.app'); mk(path.join(bundle, 'Contents', 'MacOS', 'Comedy Harness'));
  assert.deepEqual(appParts(bundle), { whole: true, parts: [bundle] });

  // The plan: the app's files go after the window closes, the folder only if it is empty then, your files never.
  const pc = fakePc('mixed-app');
  mk(path.join(pc.app, 'holiday.jpg'));
  const plan = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, record: { installDir: pc.app }, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'worktrees') });
  assert.equal(plan.appDir, pc.app);
  assert.equal(plan.appWhole, false);
  const app = plan.remove.find((g) => g.id === 'app').paths;
  assert.ok(app.length && !app.includes(pc.app) && !app.some((p) => p.endsWith('holiday.jpg')), app.join(','));
  const started = [];
  const { createSetup } = await import('../../lib/setup/index.js');
  const handle = createSetup({ dataDir: pc.data, mode: 'uninstall', appDir: pc.app, userData: pc.userData, system: false, startFinish: (paths, o) => { started.push({ paths, o }); } });
  const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify({ keep: ['chats'] })); })(), { method: 'POST', url: '/api/setup/uninstall' });
  await handle(req, { writeHead: () => {}, end: () => {} }, new URL('/api/setup/uninstall', 'http://127.0.0.1'));
  for (let i = 0; i < 1000 && !started.length; i++) await new Promise((r) => setTimeout(r, 30));
  assert.equal(started.length, 1);
  assert.ok(!started[0].paths.includes(pc.app) && !started[0].paths.some((p) => p.endsWith('holiday.jpg')));
  assert.deepEqual(started[0].o.ifEmpty, [pc.app], 'the folder goes only once it is empty');
  assert.ok(fs.existsSync(path.join(pc.app, 'holiday.jpg')));
});

test('the clean-up script removes a folder that is empty by then, and leaves one that still holds something', () => {
  const sh = finishScript(['/home/u/x/comedy-harness'], { pid: 1, platform: 'linux', ifEmpty: ['/home/u/x', "/home/u/it's"] });
  assert.match(sh, /rmdir -- '\/home\/u\/x' 2>\/dev\/null/);
  assert.match(sh, /rmdir -- '\/home\/u\/it'\\''s' 2>\/dev\/null/);
  assert.ok(sh.indexOf('rm -rf') < sh.indexOf('rmdir'), 'after the files');
  const ps = finishScript(['C:\\x\\a'], { pid: 1, platform: 'win32', ifEmpty: ['C:\\x'] });
  assert.match(ps, /foreach \(\$d in @\('C:\\x'\)\)/);
});

test('the clean-up script finds paths with letters outside the PC\'s code page', { skip: !WIN && 'Windows PowerShell 5.1 reads a file without a BOM in the old code page' }, async () => {
  const { writeFinish } = await import('../../lib/setup/uninstall.js');
  const dir = path.join(tmp, 'finish-ünï José 日本');
  const app = path.join(dir, 'app'); mk(path.join(app, 'Comedy Harness.exe'));
  const mine = mk(path.join(dir, 'mine.txt'));
  const script = writeFinish([path.join(app, 'Comedy Harness.exe')], { appDir: app, pid: 999999, ifEmpty: [app, dir] }, tmp);
  assert.equal(fs.readFileSync(script)[0], 0xef, 'written with a byte order mark');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(app), 'the app and then its empty folder are gone');
  assert.ok(fs.existsSync(mine) && fs.existsSync(dir), 'a folder that still holds a file of yours stays');
  assert.ok(!fs.existsSync(script));
});

test('the language: written with the app\'s private mode, never over a settings file that can\'t be read, and through the app when it runs', async () => {
  const { createSetup, uiText } = await import('../../lib/setup/index.js');
  const data = path.join(tmp, 'lang-data');
  const post = async (handle, body) => {
    const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: 'POST', url: '/api/setup/language' });
    let status = 0;
    await handle(req, { writeHead: (s) => { status = s; }, end: () => {} }, new URL('/api/setup/language', 'http://127.0.0.1'));
    return status;
  };
  const plain = createSetup({ dataDir: data, mode: 'install' });
  assert.equal(await post(plain, { language: 'de' }), 200, 'no settings.json yet: a new one');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')), { language: 'de' });
  if (!WIN) assert.equal(fs.statSync(path.join(data, 'settings.json')).mode & 0o777, 0o600);
  assert.equal(uiText(data, 'Steps'), 'Schritte', 'the windows\' own texts in that language');
  assert.equal(uiText(data, 'not a text of the app'), 'not a text of the app');
  fs.writeFileSync(path.join(data, 'settings.json'), '{"apiKeys": {"openai": "sk-half-writ');
  assert.equal(await post(plain, { language: 'fr' }), 409);
  assert.equal(fs.readFileSync(path.join(data, 'settings.json'), 'utf8'), '{"apiKeys": {"openai": "sk-half-writ', 'left alone');
  const saved = [];
  const inApp = createSetup({ dataDir: data, mode: 'app', setLanguage: async (l) => { saved.push(l); } });
  assert.equal(await post(inApp, { language: 'ja' }), 200);
  assert.deepEqual(saved, ['ja'], 'the app saves it with its own settings');
  assert.equal(fs.readFileSync(path.join(data, 'settings.json'), 'utf8'), '{"apiKeys": {"openai": "sk-half-writ', 'not written behind the app\'s back');
});

test('the setup window doesn\'t close while something is still being installed, unless the page says so', async () => {
  const { createSetup } = await import('../../lib/setup/index.js');
  const data = path.join(tmp, 'busy-data');
  let release; const wait = new Promise((r) => { release = r; });
  let finished = 0;
  const handle = createSetup({ dataDir: data, mode: 'app', finish: () => { finished++; }, ensureTools: async () => ({ ok: true, results: [] }), installApp: async () => { await wait; return { ok: true, how: 'download' }; } });
  const call = async (p, body) => {
    const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: 'POST', url: p });
    let status = 0; let out = '';
    await handle(req, { writeHead: (s) => { status = s; }, end: (t) => { out = t; } }, new URL(p, 'http://127.0.0.1'));
    return { status, body: out ? JSON.parse(out) : null };
  };
  assert.equal((await call('/api/setup/start', { apps: ['ollama'] })).status, 200);
  assert.equal(handle.running(), true);
  assert.deepEqual(await call('/api/setup/finish', { launch: true }), { status: 409, body: { error: 'busy' } });
  assert.equal(finished, 0);
  assert.equal((await call('/api/setup/finish', { launch: false, anyway: true })).status, 200, 'Close anyway');
  assert.equal(finished, 1);
  release();
  for (let i = 0; i < 1000 && handle.running(); i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(handle.running(), false);
  assert.equal(handle.filesDone(), false, 'the app mode has no files step');
  assert.equal((await call('/api/setup/finish', { launch: false })).status, 200);
});

test('a download that fails its check is deleted with its folder', { skip: !WIN && 'the stand-in setup is the Windows path' }, async () => {
  const file = Buffer.from('pretend OllamaSetup.exe');
  const server = http.createServer((req, res) => {
    if (req.url === '/repos/ollama/ollama/releases/latest') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ tag_name: 'v0.40.21', assets: [{ name: 'OllamaSetup.exe', size: file.length, digest: `sha256:${"0".repeat(64)}`, browser_download_url: `http://127.0.0.1:${server.address().port}/dl/OllamaSetup.exe` }] })); }
    if (req.url === '/dl/OllamaSetup.exe') { res.writeHead(200, { 'content-length': file.length }); return res.end(file); }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const runner = mk(path.join(tmp, 'runner-bad.mjs'), 'process.exit(0);');
  const env = { COMEDY_SETUP_GITHUB: `http://127.0.0.1:${server.address().port}`, COMEDY_SETUP_RUN: runner };
  const before = { ...process.env };
  Object.assign(process.env, env);
  const ours = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('comedy-setup-') && n !== path.basename(tmp)).sort();
  const was = ours();
  try {
    const bad = await apps.installApp('ollama', { dataDir: path.join(tmp, 'apps-data') });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /checksum/);
    assert.deepEqual(ours().filter((n) => !was.includes(n)), [], 'no comedy-setup-* folder is left');
    assert.equal(apps.setupTemps.size, 0);
  } finally {
    for (const k of Object.keys(env)) { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; }
    server.close();
  }
});

test('install.sh: a setup window closed before the files are in place says nothing was installed', async () => {
  const { renderUserInstallSh } = await import('../installer/linux.mjs');
  const sh = renderUserInstallSh({ version: '1.0.4' });
  assert.match(sh, /--setup \|\| ch_code=\$\?/, 'set -eu does not end the script on a failed window');
  assert.match(sh, /if \[ "\$ch_code" -eq 0 \]; then exit 0; fi/);
  assert.match(sh, /if \[ "\$ch_code" -eq 3 \]; then echo "[^"]+"; exit 1; fi/);
  assert.ok(sh.indexOf('-eq 3') < sh.indexOf('installing here instead'), 'a closed window is not installed in the terminal instead');
  const mode = fs.readFileSync(path.join(ROOT, 'electron', 'setupmode.js'), 'utf8');
  assert.match(mode, /fromInstallSh && !handle\.filesDone\(\)\) \{ cleanup\(\); app\.exit\(3\); \}/);
  assert.match(fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8'), /showErrorBox\([^\n]*\n\s*app\.exit\(1\);/, 'a setup that fails to start says so to what started it');
});

test('the setup runs programs without blocking the window\'s own server', async () => {
  const started = Date.now();
  let ticks = 0;
  const timer = setInterval(() => { ticks++; }, 20);
  const r = await apps.spawnQuiet(process.execPath, ['-e', 'setTimeout(() => { process.stdout.write("out"); process.stderr.write("err"); process.exit(4); }, 400)']);
  clearInterval(timer);
  assert.deepEqual([r.status, r.stdout, r.stderr, r.error], [4, 'out', 'err', null]);
  assert.ok(ticks >= 5, `the timers ran meanwhile (${ticks} in ${Date.now() - started} ms)`);
  const none = await apps.spawnQuiet(path.join(tmp, 'not-a-program'), []);
  assert.equal(none.status, null);
  assert.ok(none.error);
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'setup', 'index.js'), 'utf8');
  assert.ok(!/spawnSync/.test(src), 'no spawnSync left in the setup server');
  assert.ok(!/spawnSync\(/.test(fs.readFileSync(path.join(ROOT, 'lib', 'setup', 'apps.js'), 'utf8')));
});

test('the setup page: its title and its texts are translated, and the uninstaller\'s page stops asking once it is done', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'setup.js'), 'utf8');
  assert.match(js, /document\.title = t\(/);
  assert.match(js, /function follow\(\) \{\s*clearTimeout\(poll\);\s*if \(S\.job\?\.done\) return;/);
  const en = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n', 'en.txt'), 'utf8').split(/\r?\n/).map((l) => l.split('\t')[1]);
  for (const s of ['Comedy Harness Setup', 'Uninstall Comedy Harness', 'Steps', 'Start Ollama first', 'Keep Waiting', 'Close Anyway', 'The setup couldn’t start',
    'Some downloads are still running. Closing the setup now stops them.', 'A few downloads are still running. Wait for them to finish before you close the setup.',
    'An AI agent that works on your PC, with models on this PC or from the cloud. First pick your language; the app uses it too, and you can change it later in Settings.']) assert.ok(en.includes(s), s);
});

test('the clean-up script really runs once it is started, and deletes only what it was given', async () => {
  // Windows PowerShell started with no console (detached) ends without running its script on newer Windows builds, so
  // the clean-up after an uninstall, and of the setup window's own folder, never happened there.
  const { startFinish } = await import('../../lib/setup/uninstall.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-finish-José '));
  const gone = path.join(tmp, 'gone'); const kept = path.join(tmp, 'kept');
  fs.mkdirSync(gone); fs.writeFileSync(path.join(gone, 'a.txt'), 'x'); fs.mkdirSync(kept);
  const ended = spawnSync(process.execPath, ['-e', '']).pid; // a process that has ended: the script doesn't wait for it
  const script = startFinish([gone], { appDir: '', pid: ended });
  try {
    for (let i = 0; i < 120 && (fs.existsSync(gone) || fs.existsSync(script)); i++) await new Promise((r) => setTimeout(r, 250));
    assert.ok(!fs.existsSync(gone), 'the folder it was given is gone');
    assert.ok(!fs.existsSync(script), 'the script deleted itself');
    assert.ok(fs.existsSync(kept), 'the folder next to it is still there');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(script, { force: true }); }
});

// ---------------------------------------------------------------- the third review's fixes (2026-12-12)
test('the caches never take a folder that holds a kept one, and on Windows a comedy-harness folder is yours', async () => {
  const { appParts } = await import('../../lib/setup/uninstall.js');
  // The data folder one level further down in the app's own folder (COMEDY_DATA=<userData>\work\data), and the shared
  // files in it too.
  const pc = fakePc('nested-data');
  const work = path.join(pc.userData, 'work'); const data = path.join(work, 'data');
  fs.mkdirSync(work); fs.renameSync(pc.data, data);
  const shared = path.join(pc.userData, 'shared'); const outputDir = path.join(shared, 'files'); mk(path.join(outputDir, 'a.txt'));
  const plan = await uninstallPlan({ dataDir: data, installDir: pc.app, record: {}, home: pc.home, userData: pc.userData, outputDir, worktrees: path.join(pc.base, 'worktrees') });
  const caches = plan.remove.find((g) => g.id === 'caches').paths.map((p) => path.resolve(p));
  assert.ok(caches.includes(path.resolve(pc.userData, 'Cache')), 'Electron\'s own caches still go');
  assert.ok(!caches.includes(path.resolve(work)), 'not the folder the kept chats are in');
  assert.ok(!caches.includes(path.resolve(shared)), 'not the folder the kept files are in');
  assert.ok(plan.keep.find((g) => g.id === 'chats').paths.length);

  // comedy-harness is the Linux program's name. On Windows a folder of that name (a copy of the source) is yours.
  const mine = path.join(tmp, 'pick-with-source'); mk(path.join(mine, 'comedy-harness', 'package.json'), '{}');
  if (WIN) {
    assert.equal(installTarget(mine), path.join(mine, 'Comedy Harness'), 'the app gets a folder of its own beside it');
    assert.equal(appParts(mine), null, 'without Comedy Harness.exe it is not the app\'s folder');
    mk(path.join(mine, 'Comedy Harness.exe'));
    const got = appParts(mine);
    assert.equal(got.whole, false);
    assert.ok(!got.parts.some((p) => path.basename(p) === 'comedy-harness'), 'the comedy-harness folder stays');
  } else assert.equal(installTarget(mine), mine, 'off Windows it is the Linux program: an older install');
});

test('the uninstaller can\'t be closed half-way, and an uninstaller that can\'t start is said, not swallowed', async () => {
  const page = fs.readFileSync(path.join(ROOT, 'public', 'setup.js'), 'utf8');
  assert.match(page, /if \(where === 'uninstall'\) \{ e\.preventDefault\(\); e\.returnValue = ''; holding = true;/);
  assert.ok(page.indexOf("where === 'uninstall') { e.preventDefault()") < page.indexOf("if (where !== 'setup') return;"), 'before the setup-only part');
  assert.match(page, /holding \? '<div class="note-box">Comedy Harness is still being removed\. This window can close once that is done\.<\/div>'/);
  const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = main.slice(main.indexOf('global.electronStartUninstall'), main.indexOf("app.on('before-quit'"));
  assert.match(start, /c\.once\('error', \(e\) => resolve\(\{ ok: false, error: `The uninstaller couldn’t start: \$\{e\.message\}` \}\)\)/);
  assert.match(start, /c\.once\('spawn', \(\) => \{ c\.unref\(\); setTimeout\(\(\) => \{ quitting\.value = true; app\.quit\(\); \}, 500\); resolve\(\{ ok: true \}\); \}\)/);
  assert.equal((start.match(/app\.quit\(\)/g) || []).length, 1, 'the app quits only once the uninstaller has started');
  // The route turns a failed start into an error the app shows.
  const { createSetup } = await import('../../lib/setup/index.js');
  let answer = { ok: false, error: 'The uninstaller could not start: spawn ENOENT' };
  const handle = createSetup({ dataDir: path.join(tmp, 'uw-data'), mode: 'app', uninstallWindow: async () => answer });
  const call = async () => {
    const req = Object.assign((async function* () { yield Buffer.from('{}'); })(), { method: 'POST', url: '/api/setup/uninstall-window' });
    let status = 0; let out = '';
    await handle(req, { writeHead: (s) => { status = s; }, end: (t) => { out = t; } }, new URL('/api/setup/uninstall-window', 'http://127.0.0.1'));
    return { status, body: JSON.parse(out) };
  };
  assert.deepEqual(await call(), { status: 500, body: answer });
  answer = { ok: true };
  assert.deepEqual(await call(), { status: 200, body: { ok: true } });
});

test('install.sh hands its --prefix to the setup window, which installs there and starts the app from there', async () => {
  const { renderUserInstallSh } = await import('../installer/linux.mjs');
  const text = renderUserInstallSh({ version: '1.0.4' });
  assert.match(text, /CH_SETUP_PREFIX="\$\{PREFIX\}" CH_SETUP_SH="\$\{SCRIPT_DIR\}\/install\.sh" "\$\{SCRIPT_DIR\}\/app\/comedy-harness" --setup/);
  const idx = fs.readFileSync(path.join(ROOT, 'lib', 'setup', 'index.js'), 'utf8');
  assert.match(idx, /\[inst\.sh, '--silent', \.\.\.\(inst\.prefix \? \['--prefix', inst\.prefix\] : \[\]\)\]/);
  assert.match(idx, /return defaultInstallDir\(inst\.prefix\);/);
  const mode = fs.readFileSync(path.join(ROOT, 'electron', 'setupmode.js'), 'utf8');
  assert.match(mode, /prefix: env\.CH_SETUP_SH && env\.CH_SETUP_PREFIX \? path\.resolve\(env\.CH_SETUP_PREFIX\) : ''/);
  assert.match(mode, /path\.join\(record\.installDir, '\.\.', '\.\.', 'bin', 'comedy-harness'\)/, 'the launcher install.sh wrote, beside the app');
  if (!WIN && process.platform !== 'darwin') {
    const { defaultInstallDir } = await import('../../lib/setup/index.js');
    assert.equal(defaultInstallDir('/srv/apps'), '/srv/apps/opt/comedy-harness');
    assert.equal(defaultInstallDir(), path.join(os.homedir(), '.local', 'opt', 'comedy-harness'));
  }
  // The script itself, run with a stand-in for the app: what the window gets.
  // sh: on Windows the one Git for Windows brings (not always on PATH).
  const shell = ['sh', ...(WIN ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'sh.exe')] : [])].find((s) => spawnSync(s, ['-c', 'exit 0']).status === 0);
  if (!shell) return; // no sh here
  const dir = path.join(tmp, 'install-sh'); const pfx = path.join(tmp, 'install-sh-prefix'); const out = path.join(tmp, 'install-sh-window.txt');
  mk(path.join(dir, 'install.sh'), text);
  mk(path.join(dir, 'app', 'comedy-harness'), '#!/bin/sh\nprintf \'%s\\n%s\\n%s\\n\' "$CH_SETUP_PREFIX" "$CH_SETUP_SH" "$*" > "$CH_TEST_OUT"\nexit 0\n');
  fs.chmodSync(path.join(dir, 'app', 'comedy-harness'), 0o755);
  const env = { ...process.env, DISPLAY: ':0', CH_TEST_OUT: out.replace(/\\/g, '/') };
  delete env.CH_SETUP_CONSOLE; delete env.WAYLAND_DISPLAY;
  const r = spawnSync(shell, [path.join(dir, 'install.sh').replace(/\\/g, '/'), '--prefix', pfx.replace(/\\/g, '/')], { env, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const [prefix, sh, args] = fs.readFileSync(out, 'utf8').split('\n');
  assert.equal(prefix, pfx.replace(/\\/g, '/'), 'the window gets the prefix');
  assert.match(sh, /install\.sh$/); assert.equal(args, '--setup');
  assert.ok(!fs.existsSync(pfx), 'the window installs, not the script');
});

test('what the setup writes itself (errors, the uninstaller\'s log) is shown in the page\'s language', async () => {
  const { usePack, tr } = await import('../../public/i18n.js');
  const pack = (c) => JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${c}.json`), 'utf8')).strings;
  usePack('de', pack('de'));
  try {
    assert.equal(tr('deleted C:\\Users\\a\\AppData\\Roaming\\Comedy Harness'), 'gelöscht: C:\\Users\\a\\AppData\\Roaming\\Comedy Harness');
    assert.equal(tr('couldn’t delete /x: EBUSY'), 'konnte /x nicht löschen: EBUSY');
    assert.equal(tr('the password window was closed'), 'das Passwortfenster wurde geschlossen');
    assert.equal(tr('GitHub answered 403 (too many requests for now; try again later)'), 'GitHub antwortete 403 (gerade zu viele Anfragen; versuche es später noch einmal)');
    assert.equal(tr('GitHub lists no checksum for OllamaSetup.exe, so it isn’t installed'), 'GitHub nennt keine Prüfsumme für OllamaSetup.exe, darum wird es nicht installiert');
    assert.equal(tr('Ollama: uninstalled'), 'Ollama: deinstalliert');
    assert.equal(tr('stopped: EPERM'), 'abgebrochen: EPERM');
    assert.equal(tr('npm ERR! code ENOTFOUND'), 'npm ERR! code ENOTFOUND', 'a program\'s own words stay as they are');
  } finally { usePack('en'); }
  const page = fs.readFileSync(path.join(ROOT, 'public', 'setup.js'), 'utf8');
  assert.match(page, /<span class="notranslate">\$\{esc\(said\(s\.error\)\)\}<\/span>/, 'a step\'s error');
  assert.match(page, /S\.job\.log\.map\(\(l\) => esc\(said\(l\)\)\)/, 'the uninstaller\'s log');
  assert.match(page, /n\.textContent = said\(text\);/, 'an error from the server');
  // Every fixed wording the setup can show is in the list to translate.
  const en = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n', 'en.txt'), 'utf8');
  for (const s of ['{0} answered {1}', '{0}’s newest release ({1}) has no file for this PC', 'this needs administrator rights, and pkexec (the password window) isn’t on this PC',
    'there is no way to install it here by itself', 'it didn’t come', '{0} didn’t finish', 'Apple’s developer tools weren’t installed (the window was closed, or it takes longer)',
    '{0} isn’t signed by {1}’s publisher, so it wasn’t run (Windows says: {2})', 'its setup ended with code {0}', 'Ollama’s install script didn’t finish', 'the zip couldn’t be unpacked',
    'the disk image couldn’t be opened', '{0} has no {1}.app in it', '{0}.app didn’t pass Apple’s signature check, so it wasn’t installed', '{0}.app couldn’t be copied',
    'the files couldn’t be copied', 'the app couldn’t be copied', 'the PATH couldn’t be changed', 'No terminal program was found', '{0} isn’t installed',
    'Only Ollama, Obsidian and a terminal can be opened from here', 'settings.json couldn’t be read, so the language wasn’t saved there', 'already running',
    'The uninstaller runs from the desktop app.', 'The uninstaller couldn’t start: {0}', 'skipped {0}', 'removed {0}', 'removed the comedy:// handler', 'took {0} off PATH', 'took {0} off PATH in {1}',
    '{0}: no uninstaller found', '{0}: uninstaller ended with code {1}', '{0}: not uninstalled', 'IDE connections removed', 'IDE connections: {0}', 'sandbox: {0}',
    'removed the comedy-harness package', 'the comedy-harness package wasn’t removed: {0}', 'Comedy Harness is still being removed. This window can close once that is done.']) {
    assert.ok(en.split(/\r?\n/).some((l) => l.split('\t')[1] === s), s);
  }
});

// ---------------------------------------------------------------- the fourth review's fixes (2026-12-13)
test('a folder with the app and things of yours in it is never replaced: the app gets a folder of its own inside', { timeout: 180000 }, async () => {
  const { APP_FILES, appPrograms } = await import('../../lib/setup/appfiles.js');
  const program = WIN ? 'Comedy Harness.exe' : 'comedy-harness';
  const mixed = path.join(tmp, 'pick-app-and-yours');
  mk(path.join(mixed, program), 'the old one'); mk(path.join(mixed, 'resources', 'app.asar')); mk(path.join(mixed, 'my-thesis.docx'), 'precious');
  assert.equal(installTarget(mixed), path.join(mixed, 'Comedy Harness'));
  const alone = path.join(tmp, 'pick-app-alone');
  mk(path.join(alone, program), 'the old one'); mk(path.join(alone, 'resources', 'app.asar')); mk(path.join(alone, WIN ? 'uninstall.cmd' : 'uninstall.sh'));
  assert.equal(installTarget(alone), alone, 'an older install is still updated in place');
  // install.ps1 knows the same names as the uninstaller.
  const { renderInstallPs1 } = await import('../installer/windows.mjs');
  const ps1 = renderInstallPs1({ version: '1.0.4' });
  assert.deepEqual(/\$AppFiles = @\(([^)]*)\)/.exec(ps1)[1].split(', ').map((s) => s.slice(1, -1)), [...appPrograms(true), ...APP_FILES]);
  if (!WIN) return;
  // The real script, silently, into each folder.
  const src = path.join(tmp, 'zipsrc-mixed'); const stage = path.join(tmp, 'stage-mixed');
  mk(path.join(src, 'Comedy Harness.exe'), 'the new one'); mk(path.join(src, 'resources', 'app.asar'), 'asar');
  fs.mkdirSync(stage, { recursive: true });
  const zip = spawnSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${src}', '${path.join(stage, 'app.zip')}')`], { windowsHide: true, timeout: 60000 });
  assert.equal(zip.status, 0);
  fs.writeFileSync(path.join(stage, 'install.ps1'), ps1, 'latin1');
  const run = (dir) => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(stage, 'install.ps1'), '--', '/S', `/D=${dir}`, '/NOSHORTCUTS', '/NOREGISTRY'], { encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, CH_STAGE: stage } });
  let r = run(mixed);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(fs.readFileSync(path.join(mixed, 'my-thesis.docx'), 'utf8'), 'precious', 'the file of yours is still there');
  assert.equal(fs.readFileSync(path.join(mixed, 'Comedy Harness', 'Comedy Harness.exe'), 'utf8'), 'the new one', 'the app went into a folder of its own');
  assert.equal(fs.readFileSync(path.join(mixed, 'Comedy Harness.exe'), 'utf8'), 'the old one', 'the copy that was there is left as it was');
  r = run(alone);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(fs.readFileSync(path.join(alone, 'Comedy Harness.exe'), 'utf8'), 'the new one', 'an older install is updated in place');
  assert.ok(!fs.existsSync(path.join(alone, 'Comedy Harness')));
});

test('"Close it" and the clean-up wait for and close the app\'s own programs only, never one of yours in the same folder', { timeout: 180000 }, async () => {
  const { otherProcesses } = await import('../../lib/setup/index.js');
  const dir = '/home/u/stuff';
  const ps = [
    '  100     1 /home/u/stuff/comedy-harness --uninstall',
    '  200     1 /home/u/stuff/comedy-harness',
    '  201   200 /home/u/stuff/comedy-harness --type=gpu-process',
    '  202   200 /home/u/stuff/chrome_crashpad_handler --database=/tmp/x',
    '  203   200 /home/u/stuff/resources/app.asar.unpacked/bin/rg --files',
    '  300     1 /home/u/stuff/my-server --port 8080',
    '  301     1 /home/u/stuff/tools/editor',
    '  302     1 /home/u/stuff/comedy-harness-old/comedy-harness',
  ].join('\n');
  assert.deepEqual(otherProcesses(ps, ['comedy-harness', 'chrome_crashpad_handler', 'resources'].map((n) => `${dir}/${n}`), 100), [200, 201, 202, 203]);
  assert.deepEqual(otherProcesses(ps, dir, 100), [200, 201, 202, 203, 300, 301, 302], 'a folder that is wholly the app\'s: everything in it');
  if (!WIN) return;
  // For real: copies of node in a folder of yours that a portable copy was unpacked into, one as the app, one as yours.
  const { appParts } = await import('../../lib/setup/uninstall.js');
  const { createSetup } = await import('../../lib/setup/index.js');
  const pc = fakePc('others-mixed');
  fs.copyFileSync(process.execPath, path.join(pc.app, 'Comedy Harness.exe'));
  const tool = path.join(pc.app, 'my-tool.exe'); fs.copyFileSync(process.execPath, tool);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Started by a PowerShell that ends at once, as if you had started them: not by this process, whose own children the
  // uninstaller leaves alone.
  const startAway = (exe) => Number(spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "(Start-Process -FilePath $env:CH_EXE -ArgumentList '-e', 'setTimeout(Object,120000)' -WindowStyle Hidden -PassThru).Id"], { encoding: 'utf8', windowsHide: true, timeout: 60000, env: { ...process.env, CH_EXE: exe } }).stdout.trim());
  const alive = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
  const handle = createSetup({ dataDir: pc.data, mode: 'uninstall', appDir: pc.app, userData: pc.userData, system: false, startFinish: () => {} });
  const call = async (p, body) => {
    const req = Object.assign((async function* () { if (body) yield Buffer.from(JSON.stringify(body)); })(), { method: body ? 'POST' : 'GET', url: p });
    let out = '';
    await handle(req, { writeHead: () => {}, end: (t) => { out = t; } }, new URL(p, 'http://127.0.0.1'));
    return JSON.parse(out);
  };
  const yours = startAway(tool);
  let copy = 0;
  try {
    await sleep(800);
    assert.equal((await call('/api/setup/uninstall')).others, 0, 'a program of yours there is not a copy of the app');
    assert.ok(yours && alive(yours));
    copy = startAway(path.join(pc.app, 'Comedy Harness.exe'));
    assert.ok(copy && alive(copy));
    await sleep(800);
    assert.equal((await call('/api/setup/uninstall')).others, 1);
    assert.deepEqual(await call('/api/setup/close-others', {}), { ok: true });
    assert.equal(alive(copy), false, 'the copy of the app was closed');
    assert.equal(alive(yours), true, 'yours still runs');
    // The clean-up script doesn't wait for yours either: it deletes and ends at once.
    const gone = path.dirname(mk(path.join(tmp, 'others-gone', 'a.txt')));
    const script = path.join(tmp, 'others-finish.ps1');
    fs.writeFileSync(script, `﻿${finishScript([gone], { appDir: appParts(pc.app).parts, pid: spawnSync(process.execPath, ['-e', '']).pid })}`);
    const started = Date.now();
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { encoding: 'utf8', windowsHide: true, timeout: 90000 });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(Date.now() - started < 30000, `it did not wait for my-tool.exe (${Date.now() - started} ms)`);
    assert.ok(!fs.existsSync(gone));
  } finally {
    for (const pid of [yours, copy]) { try { if (pid) process.kill(pid); } catch { /* gone */ } }
    await sleep(500);
  }
});

test('the uninstaller runs its programs without blocking its window, and starts its clean-up the same way', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'setup', 'uninstall.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = src.indexOf('export function startFinish('); const to = src.indexOf('\n}\n', from);
  assert.ok(from > 0 && to > from);
  assert.equal(((src.slice(0, from) + src.slice(to)).match(/spawnSync\(/g) || []).length, 0, 'spawnSync only in startFinish, for a process that is ending');
  for (const f of ['removeWindowsLinks', 'removeFromPath', 'removeApp']) assert.match(src, new RegExp(`export async function ${f}\\(`), f);
  assert.match(src, /await removeWindowsLinks\(plan\.appDir, \{ log \}\);\n {4}await removeUnixLinks\(\{ home, binDir: pathDir, log \}\);\n {4}await removeFromPath\(pathDir, \{ log \}\);/);
  assert.match(fs.readFileSync(path.join(ROOT, 'lib', 'setup', 'index.js'), 'utf8'), /await \(opts\.startFinish \|\| startFinishSoon\)\(later, /);
  assert.match(fs.readFileSync(path.join(ROOT, 'electron', 'setupmode.js'), 'utf8'), /startFinish: \(paths, o\) => \{ finishing = true; return startFinishSoon\(paths, o\); \}/);
  // For real: the script runs, and this process keeps going while the launcher starts it.
  const { startFinishSoon } = await import('../../lib/setup/uninstall.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-finish-soon-'));
  const gone = path.dirname(mk(path.join(dir, 'gone', 'a.txt')));
  let ticks = 0; const timer = setInterval(() => { ticks++; }, 10);
  let script = '';
  try {
    script = await startFinishSoon([gone], { appDir: '', pid: spawnSync(process.execPath, ['-e', '']).pid });
    clearInterval(timer);
    if (WIN) assert.ok(ticks >= 3, `this process went on while PowerShell started (${ticks} ticks)`);
    for (let i = 0; i < 120 && (fs.existsSync(gone) || fs.existsSync(script)); i++) await new Promise((r) => setTimeout(r, 250));
    assert.ok(!fs.existsSync(gone), 'the folder it was given is gone');
    assert.ok(!fs.existsSync(script), 'the script deleted itself');
  } finally { clearInterval(timer); fs.rmSync(dir, { recursive: true, force: true }); if (script) fs.rmSync(script, { force: true }); }
});

test('the uninstaller window is held from the moment Uninstall is pressed, and macOS start at login goes too', async () => {
  const page = fs.readFileSync(path.join(ROOT, 'public', 'setup.js'), 'utf8');
  const held = page.indexOf("S.job = { kind: 'uninstall', running: true, done: false, steps: [], log: [] };");
  const sent = page.indexOf("await api('/api/setup/uninstall', {");
  assert.ok(held > 0 && sent > held, 'the job is there before the request is sent, so beforeunload holds the window');
  assert.match(page.slice(sent, sent + 200), /\} catch \(e\) \{ S\.job = null; throw e; \}/, 'a request that fails lets the window close again');
  assert.match(page, /if \(leaving \|\| !S\?\.job \|\| S\.job\.done\) return;/);
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'setup', 'uninstall.js'), 'utf8');
  assert.match(src, /if \(MAC && loginItem\) \{ try \{ if \(await loginItem\(\)\) log\('removed start at login'\); \} catch \(e\) \{ log\(`start at login: \$\{e\.message\}`\); \} \}/);
  assert.match(fs.readFileSync(path.join(ROOT, 'lib', 'setup', 'index.js'), 'utf8'), /loginItem: opts\.loginItem \|\| null/);
  assert.match(fs.readFileSync(path.join(ROOT, 'electron', 'setupmode.js'), 'utf8'), /loginItem: \(\) => \{ const on = !!app\.getLoginItemSettings\(\)\.openAtLogin; if \(on\) app\.setLoginItemSettings\(\{ openAtLogin: false \}\); return on; \}/);
  assert.match(fs.readFileSync(path.join(ROOT, 'electron', 'desktop.js'), 'utf8'), /app\.setLoginItemSettings\(\{ openAtLogin: !!conf\(\)\.openAtLogin/, 'the setting the app turns on');
  // The uninstaller's log is shown in the page's language.
  const { usePack, tr } = await import('../../public/i18n.js');
  usePack('de', JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', 'de.json'), 'utf8')).strings);
  try {
    assert.equal(tr('removed start at login'), '„Beim Anmelden starten“ entfernt');
    assert.equal(tr('start at login: not allowed'), 'Beim Anmelden starten: not allowed');
  } finally { usePack('en'); }
});

// ---------------------------------------------------------------- the fifth review's fixes (2026-12-13)
test('the Comedy Harness folder the app gets inside a folder of yours is checked too: one of yours is never replaced', { timeout: 180000 }, async () => {
  const { appBundleIn } = await import('../../lib/setup/index.js');
  // Documents: things of yours, and Documents\Comedy Harness is where the AI puts its finished files.
  const docs = path.join(tmp, 'pick-documents');
  mk(path.join(docs, 'notes.txt'), 'mine'); mk(path.join(docs, 'Comedy Harness', 'Images', 'cat.png'), 'a cat');
  assert.equal(installTarget(docs), path.join(docs, 'Comedy Harness (2)'), 'the next free name');
  fs.mkdirSync(path.join(docs, 'Comedy Harness (2)'));
  assert.equal(installTarget(docs), path.join(docs, 'Comedy Harness (2)'), 'an empty one is free');
  mk(path.join(docs, 'Comedy Harness (2)', 'todo.txt'), 'mine too');
  assert.equal(installTarget(docs), path.join(docs, 'Comedy Harness (3)'));
  const empty = path.join(tmp, 'pick-with-empty-sub'); mk(path.join(empty, 'notes.txt')); fs.mkdirSync(path.join(empty, 'Comedy Harness'));
  assert.equal(installTarget(empty), path.join(empty, 'Comedy Harness'), 'an empty Comedy Harness folder is the app\'s');
  // macOS: a Comedy Harness.app that is not ours stays, the app takes the next name; ours is installed over.
  const apps = path.join(tmp, 'mac-apps');
  assert.equal(appBundleIn(apps), path.join(apps, 'Comedy Harness.app'));
  mk(path.join(apps, 'Comedy Harness.app', 'notes.txt'), 'not an app');
  assert.equal(appBundleIn(apps), path.join(apps, 'Comedy Harness 2.app'));
  mk(path.join(apps, 'Comedy Harness 2.app', 'Contents', 'MacOS', 'Comedy Harness'));
  assert.equal(appBundleIn(apps), path.join(apps, 'Comedy Harness 2.app'), 'ours, from an earlier install: installed over');
  const { renderInstallPs1 } = await import('../installer/windows.mjs');
  const ps1 = renderInstallPs1({ version: '1.0.4' });
  assert.match(ps1, /function Test-FreeTarget/);
  if (!WIN) return;
  // The real install.ps1, silently: into Documents, then again (an update stays in the same folder).
  const pick = path.join(tmp, 'pick-documents-ps1');
  mk(path.join(pick, 'notes.txt'), 'mine'); mk(path.join(pick, 'Comedy Harness', 'Images', 'cat.png'), 'a cat');
  const src = path.join(tmp, 'zipsrc-docs'); const stage = path.join(tmp, 'stage-docs');
  mk(path.join(src, 'Comedy Harness.exe'), 'the new one'); mk(path.join(src, 'resources', 'app.asar'), 'asar');
  fs.mkdirSync(stage, { recursive: true });
  const zip = spawnSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${src}', '${path.join(stage, 'app.zip')}')`], { windowsHide: true, timeout: 60000 });
  assert.equal(zip.status, 0);
  fs.writeFileSync(path.join(stage, 'install.ps1'), ps1, 'latin1');
  const run = (dir) => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(stage, 'install.ps1'), '--', '/S', `/D=${dir}`, '/NOSHORTCUTS', '/NOREGISTRY'], { encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, CH_STAGE: stage } });
  for (const time of ['first', 'again']) {
    const r = run(pick);
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.equal(fs.readFileSync(path.join(pick, 'Comedy Harness', 'Images', 'cat.png'), 'utf8'), 'a cat', `${time}: the AI's files are still there`);
    assert.deepEqual(fs.readdirSync(path.join(pick, 'Comedy Harness')), ['Images'], `${time}: and nothing was put among them`);
    assert.equal(fs.readFileSync(path.join(pick, 'Comedy Harness (2)', 'Comedy Harness.exe'), 'utf8'), 'the new one', `${time}: the app is in Comedy Harness (2)`);
    assert.ok(!fs.existsSync(path.join(pick, 'Comedy Harness (3)')), `${time}: and nowhere else`);
  }
  assert.equal(installTarget(pick), path.join(pick, 'Comedy Harness (2)'), 'the setup window picks the same folder');
});

test('Linux: Ollama is removed by its files, not looked up on the PATH pkexec trims, and only "uninstalled" once gone', async () => {
  const u = await import('../../lib/setup/uninstall.js');
  assert.equal(u.OLLAMA_BINS[0], '/usr/local/bin/ollama', 'where Ollama\'s install.sh puts it first');
  const script = u.linuxRemoveScript('ollama');
  for (const p of u.OLLAMA_BINS) assert.ok(script.includes(` ${p}`), p);
  assert.ok(!/command -v/.test(script), 'nothing is looked up on the PATH');
  assert.equal(u.linuxRemoveScript('obsidian'), 'apt-get remove -y obsidian');
  const src = fs.readFileSync(new URL('../../lib/setup/uninstall.js', import.meta.url), 'utf8');
  const linux = src.slice(src.indexOf('// Linux: as administrator'), src.indexOf('// Everything that can go while the app still runs'));
  assert.match(linux, /linuxRemoveScript\(id\)/);
  assert.match(linux, /const ok = res\.ok && !\(id === 'ollama' && OLLAMA_BINS\.some\(\(p\) => fs\.existsSync\(p\)\)\)/, 'still there: not uninstalled');
  assert.match(linux, /log\(`\$\{id\}: \$\{ok \? 'uninstalled' : 'not uninstalled'\}`\);\s+return ok;/);
});

test('the clean-up script takes paths with typographic quotes in them as they are, and runs nothing in them', { timeout: 120000 }, async () => {
  const { finishScript, writeFinish } = await import('../../lib/setup/uninstall.js');
  const ps = finishScript(['C:\\Dan\u2019s Apps', 'C:\\a\u2018b\u201Ac\u201Bd\'e'], { pid: 1, platform: 'win32' });
  assert.ok(ps.includes("'C:\\Dan\u2019\u2019s Apps'"), 'doubled, like \'');
  assert.ok(ps.includes("'C:\\a\u2018\u2018b\u201A\u201Ac\u201B\u201Bd''e'"));
  if (!WIN) return;
  // For real: a folder of the app whose name holds the quotes, and one whose name would end the string and run a command.
  const base = path.join(tmp, 'quotes'); fs.mkdirSync(base, { recursive: true });
  const named = path.join(base, 'Dan\u2019s \u2018Apps\u201B \u201Aold\''); mk(path.join(named, 'Comedy Harness.exe'));
  const sly = path.join(base, 'x\u2019; ni -ItemType File -Path chmarker.txt; \u2019y'); mk(path.join(sly, 'Comedy Harness.exe'));
  const script = writeFinish([named, sly], { pid: 999999 }, base);
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { cwd: base, encoding: 'utf8', windowsHide: true, timeout: 90000 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.ok(!fs.existsSync(path.join(base, 'chmarker.txt')), 'nothing in a name runs');
  assert.ok(!fs.existsSync(named), 'the folder with quotes in its name is deleted');
  assert.ok(!fs.existsSync(sly), 'and so is the other');
  assert.ok(!fs.existsSync(script), 'and then the script itself');
});

// ---------------------------------------------------------------- on today's main (2026-12-15)
test('an error outside a step (setup.json can\'t be written) ends the steps it left open, after everything has stopped', async () => {
  const { createSetup } = await import('../../lib/setup/index.js');
  const data = path.join(tmp, 'no-record'); fs.mkdirSync(path.join(data, 'setup.json'), { recursive: true }); // a folder: writing the file fails
  let toolsEnded = false;
  const handle = createSetup({ dataDir: data, mode: 'app', installApp: async () => ({ ok: true, how: 'download' }),
    ensureTools: async () => { await new Promise((r) => setTimeout(r, 300)); toolsEnded = true; return { ok: true, results: [] }; } });
  const call = async (method, p, body) => {
    const req = Object.assign((async function* () { if (body) yield Buffer.from(JSON.stringify(body)); })(), { method, url: p });
    let out = ''; await handle(req, { writeHead() {}, end: (t) => { out = t; } }, new URL(p, 'http://127.0.0.1'));
    return JSON.parse(out);
  };
  await call('POST', '/api/setup/start', { apps: ['ollama', 'git'], path: false });
  let job; for (let i = 0; i < 600; i++) { job = await call('GET', '/api/setup/job'); if (job.done) break; await new Promise((r) => setTimeout(r, 50)); }
  assert.equal(job.done, true);
  assert.ok(toolsEnded, 'not over while the tools still install');
  assert.deepEqual(job.steps.filter((x) => x.state === 'running' || x.state === 'waiting'), [], 'nothing says Working… for good');
  const git = job.steps.find((x) => x.id === 'app:git');
  assert.equal(git.state, 'failed'); assert.match(git.error, /EISDIR|EPERM|EACCES|directory/i, 'and it says why');
});

test('the uninstaller takes downloaded updates and copies an update left behind, and keeps the chats\' timers with the chats', async () => {
  const pc = fakePc('plan-updates');
  mk(path.join(pc.data, 'updates', 'v1.0.13', 'Comedy.Harness-win32-x64.zip'), 'big');
  for (const n of ['waits.json', 'gitflow.json', 'testgate.json', 'chat-index.json']) mk(path.join(pc.data, n), '{}');
  const beside = path.dirname(pc.app);
  mk(path.join(beside, '.Comedy Harness.old-1a2b3c4d', 'Comedy Harness.exe')); mk(path.join(beside, '.Comedy Harness.old-1a2b3c4d', 'resources', 'app.asar'));
  mk(path.join(beside, '.comedy-old-99aabbcc', 'Comedy Harness.exe'));
  mk(path.join(beside, '.Comedy Harness.old-5e6f7a8b', 'Comedy Harness.exe')); mk(path.join(beside, '.Comedy Harness.old-5e6f7a8b', 'my-thesis.docx')); // also holds something of yours
  mk(path.join(beside, '.Comedy Harness.old-notes', 'Comedy Harness.exe')); // not a name an update gives
  mk(path.join(beside, 'Other App', 'Comedy Harness.exe'));
  const plan = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'none') });
  const paths = (list, id) => (list.find((g) => g.id === id)?.paths || []).map((p) => path.relative(pc.base, p).replace(/\\/g, '/'));
  assert.ok(paths(plan.remove, 'tools').includes('roaming/Comedy Harness/data/updates'), 'the downloaded release goes');
  assert.deepEqual(paths(plan.remove, 'caches').filter((p) => p.startsWith('Programs/')).sort(), ['Programs/.Comedy Harness.old-1a2b3c4d', 'Programs/.comedy-old-99aabbcc']);
  for (const n of ['waits.json', 'gitflow.json', 'testgate.json', 'chat-index.json']) assert.ok(paths(plan.keep, 'chats').includes(`roaming/Comedy Harness/data/${n}`), n);
});

test('Update now never replaces a folder that also holds other files', async () => {
  const { detectReleaseApplyTarget } = await import('../../lib/selfupdate.js');
  const program = WIN ? 'Comedy Harness.exe' : 'comedy-harness';
  const at = (dir) => detectReleaseApplyTarget({ platform: WIN ? 'win32' : 'linux', isElectron: true, isPackaged: true, execPath: path.join(dir, program), assetName: WIN ? 'Comedy.Harness-win32-x64.zip' : 'Comedy.Harness-linux-x64.zip', writable: true });
  const alone = path.join(tmp, 'update-alone'); mk(path.join(alone, program)); mk(path.join(alone, 'resources', 'app.asar')); mk(path.join(alone, 'LICENSE'));
  assert.equal(at(alone).canApply, true);
  const mixed = path.join(tmp, 'update-mixed'); mk(path.join(mixed, program)); mk(path.join(mixed, 'resources', 'app.asar')); mk(path.join(mixed, 'my-thesis.docx'));
  assert.equal(at(mixed).canApply, false);
  assert.equal(at(mixed).reason, 'shared-dir');
  assert.match(fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8'), /r\.applyReason === 'shared-dir' \? T\(/, 'the app says why');
});

test('a packaged app with a file the list doesn\'t know stops the build of the setups', async () => {
  const { unknownFiles } = await import('../../lib/setup/appfiles.js');
  assert.deepEqual(unknownFiles(['Comedy Harness.exe', 'resources', 'locales', 'ffmpeg.dll', 'new_electron.dll'], true), ['new_electron.dll']);
  assert.deepEqual(unknownFiles(['FFMPEG.DLL', 'comedy-harness'], true), ['comedy-harness'], 'on Windows without regard to case; comedy-harness is the Linux program');
  assert.deepEqual(unknownFiles(['comedy-harness', 'libffmpeg.so', 'resources'], false), []);
  for (const n of ['windows', 'linux']) assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'installer', `${n}.mjs`), 'utf8'), /const extra = unknownFiles\(fs\.readdirSync\(resolvedApp\), (true|false)\);\n? *\r?\n? *if \(extra\.length\) throw/, n);
});

test('the first-start guide waits for the loading screen, and a failed Uninstall says so on the page', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.match(app, /bootGone\.then\(\(\) => api\('\/api\/setup\/first'\)\)/);
  const page = fs.readFileSync(path.join(ROOT, 'public', 'setup.js'), 'utf8');
  assert.match(page, /const tell = \(work\) => async \(\) => \{ try \{ await work\(\); \} catch \(e\) \{ alertBox\(e\.message\); \} \};/);
  assert.match(page, /if \(el && b\.on\) el\.onclick = tell\(b\.on\);/);
  // A model download that can't start says why, and its button works again.
  assert.match(page, /b\.onclick = tell\(async \(\) => \{ b\.disabled = true; try \{ await api\('\/api\/setup\/ollama\/pull', \{ model: b\.dataset\.pull \}\); \} catch \(e\) \{ b\.disabled = false; throw e; \} watchPulls\(\); \}\);/);
});

// ---------------------------------------------------------------- the blank setup window and the setup without a script (2026-12-18)
test('the setup window serves every module its page imports, so the page never stays blank', async () => {
  // Since 2026-12-16 public/i18n.js imports numbers.js and keys.js. The window served a fixed list without them, the
  // page's script never ran, and the release's setup stayed blank.
  const { pageFiles, servePageFile } = await import('../../lib/setup/page.js');
  const pub = path.join(ROOT, 'public');
  const files = pageFiles(pub);
  for (const f of ['setup.html', 'setup.css', 'icon.png', 'setup.js', 'setupguides.js', 'i18n.js', 'numbers.js', 'keys.js']) assert.ok(files.includes(f), f);
  const server = http.createServer((req, res) => servePageFile(pub, files, req, res, new URL(req.url, 'http://x').pathname));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const get = async (p) => { const r = await fetch(base + p); return { status: r.status, text: r.status === 200 ? await r.text() : '' }; };
    const page = await get('/');
    assert.equal(page.status, 200);
    // Every module the browser would load: the page's script, then each one's imports (read here on their own).
    const todo = [...page.text.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    const seen = new Set();
    while (todo.length) {
      const p = todo.shift();
      if (seen.has(p)) continue;
      seen.add(p);
      const r = await get(p);
      assert.equal(r.status, 200, `${p} is served`);
      for (const m of r.text.matchAll(/^\s*(?:import|export)\b[^'";]*?from\s*['"]([^'"]+)['"]/gm)) todo.push(new URL(m[1], base + p).pathname);
    }
    assert.ok(seen.has('/numbers.js') && seen.has('/keys.js'));
    assert.equal((await get('/i18n/de.json')).status, 200);
    for (const p of ['/app.js', '/style.css', '/server.js', '/../server.js', '/i18n/../../package.json']) assert.equal((await get(p)).status, 404, `${p} is not one of the page's files`);
  } finally { server.close(); }
  const mode = fs.readFileSync(path.join(ROOT, 'electron', 'setupmode.js'), 'utf8');
  assert.match(mode, /servePageFile\(PUBLIC, files, req, res, url\.pathname\)/);
  assert.ok(!/const FILES = /.test(mode), 'no fixed list left');
});

test('Windows: the setup puts the app in place itself, says when the app is open, and keeps Installed apps at the app\'s version', { skip: !WIN && 'the Windows setup', timeout: 120000 }, async () => {
  const { placeWindowsApp, syncWindowsEntry, readRegValue, entryValues } = await import('../../lib/setup/place.js');
  const key = `HKCU\\Software\\ComedyHarnessCheck-${process.pid}`; // a throwaway key, not the real Installed apps entry
  const base = path.join(tmp, 'place');
  const from = path.join(base, 'unpacked');
  mk(path.join(from, 'Comedy Harness.exe'), 'new program'); mk(path.join(from, 'resources', 'app.asar'), 'the app'); mk(path.join(from, 'locales', 'en-US.pak'));
  const links = [];
  const shortcut = (file, o) => { links.push([file, o]); return true; };
  const folders = { startMenu: path.join(base, 'Start Menu'), desktop: path.join(base, 'Desktop') };
  const dir = path.join(base, 'Programs', 'Comedy Harness');
  try {
    assert.equal(await placeWindowsApp({ from, dir, desktop: false, version: '1.0.24', shortcut, folders, key }), dir);
    assert.equal(fs.readFileSync(path.join(dir, 'resources', 'app.asar'), 'utf8'), 'the app');
    assert.deepEqual(links.map(([f]) => f), [path.join(folders.startMenu, 'Comedy Harness.lnk')], 'the Start menu only: no Desktop shortcut was asked for');
    assert.equal(links[0][1].target, path.join(dir, 'Comedy Harness.exe'));
    assert.equal(await readRegValue(key, 'DisplayVersion'), '1.0.24');
    assert.equal(await readRegValue(key, 'InstallLocation'), dir);
    assert.equal(await readRegValue(key, 'UninstallString'), `"${path.join(dir, 'Comedy Harness.exe')}" --uninstall`);
    assert.equal(await readRegValue(key, 'QuietUninstallString'), `"${path.join(dir, 'Comedy Harness.exe')}" --uninstall --silent`);
    assert.deepEqual(entryValues({ dir, version: '1' }).map(([n]) => n).sort(), ['DisplayIcon', 'DisplayName', 'DisplayVersion', 'EstimatedSize', 'InstallDate', 'InstallLocation', 'NoModify', 'NoRepair', 'Publisher', 'QuietUninstallString', 'URLInfoAbout', 'UninstallString']);
    // Again over it (an update): replaced whole, nothing left beside it.
    fs.writeFileSync(path.join(from, 'resources', 'app.asar'), 'the newer app');
    await placeWindowsApp({ from, dir, desktop: true, version: '1.0.25', shortcut, folders, key });
    assert.equal(fs.readFileSync(path.join(dir, 'resources', 'app.asar'), 'utf8'), 'the newer app');
    assert.deepEqual(fs.readdirSync(path.dirname(dir)), ['Comedy Harness']);
    assert.ok(links.some(([f]) => f === path.join(folders.desktop, 'Comedy Harness.lnk')));
    // Update now replaced the files and left the entry at an older version: the app's start puts its own there.
    await spawnSyncReg(['add', key, '/v', 'DisplayVersion', '/t', 'REG_SZ', '/d', '1.0.20', '/f']);
    assert.equal(await syncWindowsEntry({ appDir: path.join(base, 'elsewhere'), version: '1.0.26', key }), false, 'another copy changes nothing');
    assert.equal(await syncWindowsEntry({ appDir: `${dir}\\`, version: '1.0.26', key }), true);
    assert.equal(await readRegValue(key, 'DisplayVersion'), '1.0.26');
    assert.equal(await syncWindowsEntry({ appDir: dir, version: '1.0.26', key }), false, 'nothing to do the next time');
    // The app open from its folder: a clear word, and the folder as it was.
    const exe = path.join(dir, 'Comedy Harness.exe');
    fs.copyFileSync(process.execPath, exe);
    // (It counts as open once it says so: Windows may look a new program over before it starts.)
    const up = path.join(base, 'up.txt');
    const env = { ...process.env, CH_UP: up }; delete env.NODE_TEST_CONTEXT; delete env.NODE_OPTIONS;
    const open = (await import('node:child_process')).spawn(exe, ['-e', 'require("fs").writeFileSync(process.env.CH_UP, "up"); setTimeout(() => {}, 30000)'], { stdio: 'ignore', env });
    for (let i = 0; i < 300 && !fs.existsSync(up); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(fs.existsSync(up), 'the stand-in started');
    try {
      await assert.rejects(placeWindowsApp({ from, dir, version: '1.0.27', shortcut, folders, key }), /Comedy Harness is open from .*\. Close it, then try again\./);
      assert.deepEqual(fs.readdirSync(path.dirname(dir)), ['Comedy Harness'], 'no half-made copy left beside it');
    } finally { open.kill(); }
    // Never over the folder it runs from.
    await assert.rejects(placeWindowsApp({ from, dir: from, system: false }), /over itself/);
  } finally { await spawnSyncReg(['delete', key, '/f']); }
  async function spawnSyncReg(args) { return apps.spawnQuiet('reg.exe', args, { timeout: 15000 }); }
});

test('the setup without a window (/S): the app\'s files and the comedy command, where it was installed before', async () => {
  const { createSetup } = await import('../../lib/setup/index.js');
  const data = path.join(tmp, 'quiet-data');
  mk(path.join(data, 'setup.json'), JSON.stringify({ installDir: path.join(tmp, 'quiet-before', 'Comedy Harness') }));
  const placed = [];
  const handle = createSetup({ dataDir: data, mode: 'install', version: '1.0.24', installer: { app: path.join(tmp, 'unpacked') }, system: false,
    placeApp: async (o) => { placed.push(o); return o.dir; }, ensureTools: async () => { throw new Error('a quiet install gets no tools'); },
    installApp: async () => { throw new Error('nor programs'); } });
  if (WIN) {
    const r = await handle.quietly({ desktop: false });
    assert.deepEqual(r, { ok: true, errors: [] });
    assert.equal(placed.length, 1);
    assert.equal(placed[0].dir, path.join(tmp, 'quiet-before', 'Comedy Harness'), 'where it was installed before');
    assert.equal(placed[0].desktop, false);
    assert.equal(placed[0].from, path.join(tmp, 'unpacked'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'setup.json'), 'utf8')).done, true);
  }
  const mode = fs.readFileSync(path.join(ROOT, 'electron', 'setupmode.js'), 'utf8');
  assert.match(mode, /if \(process\.argv\.includes\('--silent'\)\) \{/);
  assert.match(mode, /handle\.quietly\(\{ dir: arg\('dir'\), desktop: arg\('desktop'\) !== '0' \}\)/);
  assert.match(mode, /app\.exit\(r\.ok \? 0 : 1\);/);
  assert.match(mode, /installer: \{ app: env\.CH_SETUP_EXE && app\.isPackaged \? path\.dirname\(process\.execPath\) : ''/);
  assert.match(mode, /shortcut: \(file, o\) => shell\.writeShortcutLink\(file, 'create', o\)/);
  const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  assert.match(main, /m\.syncWindowsEntry\(\{ appDir: path\.dirname\(process\.execPath\), version: server\.APP_VERSION \}\)/);
});

// ------------------------------------------------------------------ 2026-12-18: a setup window that keeps answering, REA left to the app, the guide inside the app
test('the code tools step runs in a process of its own: its reports reach the page, and a crash says why', async () => {
  const { ensureToolsApart } = await import('../../lib/setup/toolsapart.js');
  const ok = mk(path.join(tmp, 'apart', 'ok.mjs'), [
    "process.stdout.write('a line a tool printed\\n');",
    "process.stdout.write(JSON.stringify({ tools: [{ id: 'node', name: 'Node.js', state: 'installing', error: '' }], downloads: [{ name: 'Node.js', got: 1, total: 2 }] }) + '\\n');",
    "process.stdout.write(JSON.stringify({ done: true, result: { ok: true, results: [], seen: { data: process.env.CH_TOOLS_DATA, skip: process.env.CH_TOOLS_SKIP } } }) + '\\n');",
  ].join('\n'));
  const reports = [];
  const r = await ensureToolsApart(path.join(tmp, 'apart', 'data'), { skip: ['rea'], onReport: (m) => reports.push(m), script: ok });
  assert.equal(r.ok, true);
  assert.deepEqual(r.seen, { data: path.join(tmp, 'apart', 'data'), skip: 'rea' }, 'told its data folder and what to leave out');
  assert.deepEqual(reports, [{ tools: [{ id: 'node', name: 'Node.js', state: 'installing', error: '' }], downloads: [{ name: 'Node.js', got: 1, total: 2 }] }], 'a line that isn\'t JSON is skipped');
  const bad = mk(path.join(tmp, 'apart', 'bad.mjs'), "process.stderr.write('first\\nnpm could not reach the registry\\n'); process.exit(3);");
  const f = await ensureToolsApart(path.join(tmp, 'apart', 'data'), { script: bad });
  assert.equal(f.ok, false);
  assert.equal(f.results[0].error, 'npm could not reach the registry', 'its last line');
  const none = await ensureToolsApart(path.join(tmp, 'apart', 'data'), { spawn: async () => { throw new Error('no utility process'); } });
  assert.deepEqual(none.results.map((x) => x.error), ['no utility process']);
});

test('the setup\'s tools step leaves REA to the app and shows what its own process reports', async () => {
  const { createSetup, SETUP_SKIPS } = await import('../../lib/setup/index.js');
  assert.deepEqual(SETUP_SKIPS, ['rea']);
  const data = path.join(tmp, 'apart-job');
  let seen = null; let release;
  const handle = createSetup({ dataDir: data, mode: 'app', toolsApart: true, installApp: async () => ({ ok: true, how: 'download' }),
    ensureTools: async (dir, o) => { seen = o; o.onReport({ tools: [{ id: 'codegraph', name: 'CodeGraph', state: 'installing', error: '' }], downloads: [] }); await new Promise((r) => { release = r; }); return { ok: true, results: [] }; } });
  const call = async (method, p, body) => {
    const req = Object.assign((async function* () { if (body) yield Buffer.from(JSON.stringify(body)); })(), { method, url: p });
    let out = ''; const res = { writeHead: () => {}, end: (t) => { out = t; } };
    await handle(req, res, new URL(p, 'http://127.0.0.1'));
    return out ? JSON.parse(out) : null;
  };
  await call('POST', '/api/setup/start', { apps: [], path: false });
  for (let i = 0; i < 100 && !seen; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(seen.skip, ['rea']);
  assert.equal(typeof seen.onReport, 'function');
  const job = await call('GET', '/api/setup/job');
  assert.deepEqual(job.tools, [{ id: 'codegraph', name: 'CodeGraph', state: 'installing', error: '' }], 'what the tools\' own process said');
  release();
  for (let i = 0; i < 200; i++) { if ((await call('GET', '/api/setup/job')).done) break; await new Promise((r) => setTimeout(r, 25)); }
  // The guide inside the app installs one program without the tools step.
  await call('POST', '/api/setup/start', { apps: ['ollama'], path: false, tools: false });
  let j; for (let i = 0; i < 200; i++) { j = await call('GET', '/api/setup/job'); if (j.done) break; await new Promise((r) => setTimeout(r, 25)); }
  assert.deepEqual(j.steps.map((s) => s.id), ['app:ollama', 'commands']);
});

test('the setup window answers while it works: the tools apart, PATH without waiting, and it opens in the middle of the screen', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
  const mode = read('electron/setupmode.js');
  assert.match(mode, /ensureTools: \(dir, o\) => import\('\.\.\/lib\/setup\/toolsapart\.js'\)\.then\(\(m\) => m\.ensureToolsApart\(dir, o\)\),\n\s*toolsApart: true,/);
  assert.match(mode, /\.\.\.centredOn\(980, 700\), minWidth: 760, minHeight: 560,/);
  assert.match(mode, /screen\.getDisplayNearestPoint\(screen\.getCursorScreenPoint\(\)\)\.workArea/, 'the screen the pointer is on, on every system');
  const index = read('lib/setup/index.js');
  assert.match(index, /const r = await addToPathQuietly\(dataDir\);/);
  assert.doesNotMatch(index, /addToPath\(dataDir\)/);
  assert.match(read('lib/setup/commands.js'), /export async function addToPathQuietly\(dataDir, opts = \{\}\) \{\n  if \(!WIN\) return addToPath\(dataDir, opts\);\n[\s\S]*?await spawnQuiet\('powershell\.exe'/);
  assert.match(read('lib/codetools.js'), /&& !skip\.includes\(x\.id\)\);/);
  const worker = read('lib/setup/toolsworker.js');
  assert.match(worker, /ensureCodeTools\(dataDir, \{ skip \}\)/);
  assert.match(worker, /setToolsHome\(dataDir\);\noffer?OwnNode\(\);|setToolsHome\(dataDir\);\nofferOwnNode\(\);/);
  const page = read('public/setup.js');
  assert.doesNotMatch(/const INCLUDED = \[[\s\S]*?\];/.exec(page)[0], /'REA'/, 'REA is not in the setup\'s list: the app installs it itself');
});

test('the Windows splash is placed once its size is known, in the middle of the screen the pointer is on', async () => {
  const { renderSetupSource } = await import('../../scripts/installer/windows.mjs');
  const cs = renderSetupSource({ version: '1.2.3', texts: { en: ['Comedy Harness Setup', 'Getting the setup ready…', 'x', 'y'] } }).replace(/\r\n/g, '\n');
  const ctor = /public Splash\(string title, string line\) \{[\s\S]*?\n  \}/.exec(cs)[0];
  assert.match(ctor, /StartPosition = FormStartPosition\.Manual;/);
  assert.match(ctor, /using \(Graphics g = Graphics\.FromHwnd\(IntPtr\.Zero\)\) k = g\.DpiX \/ 96f;/);
  assert.doesNotMatch(ctor, /CreateGraphics\(\)/, 'that made the window early, at its first size');
  assert.match(cs, /protected override void OnLoad\(EventArgs e\) \{\n    base\.OnLoad\(e\);\n    Rectangle a = Screen\.FromPoint\(Cursor\.Position\)\.WorkingArea;\n    Location = new Point\(a\.Left \+ \(a\.Width - Width\) \/ 2, a\.Top \+ \(a\.Height - Height\) \/ 2\);/);
});

test('the uninstaller\'s button is a clear red with a hover and a pressed look, and it closes the open app first', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
  const css = read('public/setup.css');
  assert.match(css, /^\.btn\.danger \{ background: #d92d45; border-color: #d92d45; color: #fff; \}$/m);
  assert.match(css, /^\.btn\.danger:hover \{/m); assert.match(css, /^\.btn\.danger:active \{/m);
  assert.doesNotMatch(css, /#8f1d33/, 'the dark wine red that looked pressed');
  const what = /function renderWhat\(el\) \{[\s\S]*?\n\}/.exec(read('public/setup.js'))[0];
  assert.match(what, /\{ id: 'go', label: 'Uninstall', kind: 'danger', on: async \(\) => \{/, 'never switched off');
  assert.match(what, /if \(plan\.others\) \{\n\s*await api\('\/api\/setup\/close-others', \{\}\)\.catch\(\(\) => \{\}\);\n\s*plan = await api\('\/api\/setup\/uninstall'\);\n\s*if \(plan\.others\) \{ render\(\); return; \}/);
});

test('the guide inside the app is about using Ollama, Obsidian and GitHub there, not the setup again', async () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
  const page = read('public/setup.js');
  assert.match(page, /  app: \['use'\],/, 'no language, checklist or installing pages');
  const { USE_GUIDES } = await import('../../public/useguides.js');
  const { GUIDES } = await import('../../public/setupguides.js');
  assert.deepEqual(USE_GUIDES.map((g) => [g.id, g.app]), [['ollama', 'ollama'], ['obsidian', 'obsidian'], ['github', 'gh']]);
  const setupText = new Set(Object.values(GUIDES).flatMap((g) => [g.lead, ...g.steps.flatMap((s) => [s.title, ...(Array.isArray(s.text) ? s.text : Object.values(s.text || {}))])]));
  const en = new Set(read('scripts/i18n/en.txt').split('\n').map((l) => l.replace(/^\d+\t/, '')));
  for (const g of USE_GUIDES) {
    for (const s of [g.lead, ...g.steps.flatMap((x) => [x.title, ...(x.text || []), ...(x.tries || []), ...(x.act || []).map((a) => a.label).filter(Boolean)])]) {
      assert.ok(!setupText.has(s) || /^(Sign in once)$/.test(s), `not copied from the setup: ${s}`);
      assert.ok(en.has(s), `translated: ${s}`);
    }
    for (const a of g.steps.flatMap((x) => x.act || [])) if (a.settings) assert.ok(['general', 'models', 'permissions', 'obsidian', 'about'].includes(a.settings), a.settings);
  }
  assert.match(page, /toApp\(\{ type: 'ch-setup-try', text: b\.dataset\.try \}\); closeInApp\(\);/);
  assert.match(page, /api\('\/api\/setup\/start', \{ apps: \[b\.dataset\.install\], path: false, tools: false \}\)/, 'a missing program is installed from its page');
  const app = read('public/app.js');
  assert.match(app, /e\.data\?\.type === 'ch-setup-try' && typeof e\.data\.text === 'string'/);
  assert.match(app, /e\.data\?\.type === 'ch-setup-settings' && \['general', 'models', 'permissions', 'obsidian', 'about'\]\.includes\(e\.data\.tab\)\) openSettings\(e\.data\.tab\);/);
});

test('the guides\' step numbers sit in the exact middle of their circles: a real element trimmed to the digits, like the rail\'s', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
  const css = read('public/setup.css');
  assert.doesNotMatch(css, /counter\(s\)/, 'no counter in ::before (it sat on the font\'s line box, not the digits)');
  assert.match(css, /^\.steps > li > \.step-n \{[^}]*display: grid; place-items: center;[^}]*\}$/m);
  assert.match(css, /^\.steps > li > \.step-n > b \{ display: block; font: inherit; line-height: 1; font-variant-numeric: proportional-nums; text-box: trim-both cap alphabetic; \}$/m);
  const page = read('public/setup.js');
  assert.match(page, /const stepNum = \(n\) => `<span class="step-n notranslate" aria-hidden="true"><b>\$\{n\}<\/b><\/span>`;/);
  assert.match(page, /return `<li>\$\{stepNum\(n\)\}<h3>/, 'the setup\'s guides');
  assert.match(page, /g\.steps\.filter\(\(st\) => !st\.only \|\| st\.only === guideOs\)\.map\(\(st, i\) => stepHtml\(st, ollamaInfo, i \+ 1\)\)/, 'counted after the other systems\' steps are left out');
  assert.match(page, /g\.steps\.map\(\(st, i\) => useStepHtml\(st, i \+ 1\)\)/, 'the guide inside the app');
});

test('a check of the uninstaller never reaches the folders of the person who runs it', async () => {
  // Until 2026-12-25 a check that named only the app's folders deleted the real Documents\Comedy Harness and ~/.comedy. Here
  // stand-ins play the real ones: a home folder, a Documents, a temp folder and an AppData of this check's own.
  const base = path.join(tmp, 'real-pc'); const home = path.join(base, 'home'); const temp = path.join(base, 'temp'); const local = path.join(base, 'local');
  const theirs = [mk(path.join(home, 'Documents', 'Comedy Harness', 'Images', 'cat.png')), mk(path.join(home, '.comedy', 'agents', 'poet.md')), mk(path.join(temp, 'comedy-worktrees', 'w', 'work.txt')), mk(path.join(local, 'Comedy Harness', 'bin', 'helper.exe'))];
  const env = { USERPROFILE: home, HOME: home, TEMP: temp, TMP: temp, TMPDIR: temp, LOCALAPPDATA: local, COMEDY_OUTPUT_DIR: undefined }; const was = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const put = (o) => { for (const [k, v] of Object.entries(o)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  const pc = fakePc('careless'); put(env);
  try {
    assert.equal(os.homedir(), home); const started = []; const { createSetup } = await import('../../lib/setup/index.js');
    const handle = createSetup({ dataDir: pc.data, mode: 'uninstall', appDir: pc.app, userData: pc.userData, system: false, startFinish: (paths) => { started.push(paths); } });
    await handle(Object.assign((async function* () { yield Buffer.from(JSON.stringify({ keep: [] })); })(), { method: 'POST', url: '/api/setup/uninstall' }), { writeHead: () => {}, end: () => {} }, new URL('/api/setup/uninstall', 'http://127.0.0.1'));
    for (let i = 0; i < 1000 && !started.length; i++) await new Promise((r) => setTimeout(r, 30));
    assert.equal(started.length, 1); for (const f of theirs) { assert.ok(fs.existsSync(f), `${f} is still there`); assert.ok(!started[0].some((p) => f.startsWith(p)), 'and doesn’t go later either'); }
    assert.ok(!fs.existsSync(path.join(pc.data, 'sessions')), 'its own made-up folders do go');
  } finally { put(was); }
});

test('without Chats, everything from them goes, and on Windows the small programs it built for itself go too', async () => {
  const pc = fakePc('all-chats'); const chats = ['deleted-chats', 'tasks', 'sounds', 'recall-vectors.json', 'approvals.jsonl']; const again = ['web-images', 'import', 'bin', 'pty', 'engines.json', 'version.json'];
  for (const n of [...chats, ...again]) mk(/\./.test(n) ? path.join(pc.data, n) : path.join(pc.data, n, 'x.json'), '{}'); mk(path.join(pc.data, 'settings-before-import.json'), '{}');
  const helper = mk(path.join(pc.home, 'AppData', 'Local', 'Comedy Harness', 'bin', 'comedy-computer-1.exe'));
  const plan = await uninstallPlan({ dataDir: pc.data, installDir: pc.app, home: pc.home, userData: pc.userData, outputDir: pc.output, worktrees: path.join(pc.base, 'none') });
  const names = (list, id) => list.find((g) => g.id === id).paths.map((p) => path.basename(p));
  for (const n of chats) assert.ok(names(plan.keep, 'chats').includes(n), `${n} is part of the chats`); for (const n of again) assert.ok(names(plan.remove, 'tools').includes(n), `${n} is made again by itself`);
  assert.deepEqual(names(plan.keep, 'settings').sort(), ['settings-before-import.json', 'settings.json', 'trust.json']);
  const r = await runUninstall(plan, { keep: ['settings', 'files', 'own'] }, { home: pc.home, system: false }); assert.deepEqual(fs.readdirSync(pc.data).sort(), ['settings-before-import.json', 'settings.json', 'trust.json'], r.log.join('\n'));
  if (WIN) { assert.ok(!fs.existsSync(helper)); assert.ok(!fs.existsSync(path.join(pc.home, 'AppData', 'Local', 'Comedy Harness')), 'and the empty folder around them'); assert.equal((await uninstallPlan({ dataDir: path.join(pc.base, 'elsewhere'), home: pc.home, userData: pc.userData })).helpers, '', 'another copy’s data folder doesn’t take them along'); }
});
