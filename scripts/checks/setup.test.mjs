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
  for (let i = 0; i < 50; i++) { job = (await call('GET', '/api/setup/job')).body; if (job.done) break; await new Promise((r) => setTimeout(r, 50)); }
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
  assert.equal(installTarget(other), path.join(path.resolve(other), 'Comedy Harness'), 'someone else\'s bundle is not ours');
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
