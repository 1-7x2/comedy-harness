// Regression tests for Round 3 bug sweep — Setup, Uninstall, and Installers (lib/setup/, scripts/installer/).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createSetup, installTarget } from '../../lib/setup/index.js';
import { runUninstall, finishScript, removeWindowsLinks } from '../../lib/setup/uninstall.js';
import { assetFor, downloadSize, findApp, latestAsset } from '../../lib/setup/apps.js';
import { writeCommands, ensurePlainCopy } from '../../lib/setup/commands.js';
import { placeWindowsApp, entryValues } from '../../lib/setup/place.js';
import { servePageFile, pageFiles } from '../../lib/setup/page.js';
import { appParts } from '../../lib/setup/appfiles.js';
import { ensureToolsApart } from '../../lib/setup/toolsapart.js';
import { renderSetupSource, readPayload } from '../installer/windows.mjs';
import { renderLauncher, renderUserInstallSh, renderUserUninstallSh } from '../installer/linux.mjs';
import { builtStamp, updateInstalled } from '../installer/installed.mjs';
import { makeIcns, readIcns } from '../installer/icns.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-r3-setup-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }));

const reqRes = (method, pathname, bodyBufs = []) => {
  const req = new EventEmitter();
  req.method = method;
  req.url = pathname;
  req[Symbol.asyncIterator] = async function* () { for (const b of bodyBufs) yield b; };
  let status = 0; let headers = {}; let out = '';
  const res = {
    writeHead(c, h = {}) { status = c; headers = h; },
    end(d = '') { out += d; },
    get result() { return { status, headers, body: out, json: () => JSON.parse(out || '{}') }; },
  };
  return { req, res, url: new URL(`http://127.0.0.1${pathname}`) };
};

// ---------------------------------------------------------------------------
// lib/setup/index.js
// ---------------------------------------------------------------------------
test('setup/index: createSetup instances have isolated job state (no shared module singleton)', async () => {
  const d1 = path.join(tmp, 'iso-1');
  const d2 = path.join(tmp, 'iso-2');
  let release;
  const blocker = new Promise((r) => { release = r; });
  const s1 = createSetup({ dataDir: d1, mode: 'app', root: tmp, ensureTools: async () => { await blocker; return { ok: true, results: [] }; } });
  const s2 = createSetup({ dataDir: d2, mode: 'app', root: tmp });

  const start = reqRes('POST', '/api/setup/start', [Buffer.from(JSON.stringify({ apps: [], path: false, tools: true }))]);
  await s1(start.req, start.res, start.url);
  assert.equal(start.res.result.status, 200);
  assert.equal(s1.running(), true);

  // s2 is a completely separate setup instance and MUST NOT see s1's running job!
  assert.equal(s2.running(), false, 'second createSetup instance must not inherit job from first instance');
  const j2 = reqRes('GET', '/api/setup/job');
  await s2(j2.req, j2.res, j2.url);
  assert.equal(j2.res.result.json().running, undefined, 's2 job endpoint must be empty');

  release();
  for (let i = 0; i < 40 && s1.running(); i++) await new Promise((r) => setTimeout(r, 25));
});

test('setup/index: installTarget rejects an existing regular file instead of returning file/Comedy Harness', () => {
  const f = path.join(tmp, 'not-a-dir.txt');
  fs.writeFileSync(f, 'hello');
  assert.throws(() => installTarget(f), /file/i);
});

test('setup/index: body parser handles multi-byte UTF-8 split across chunks without corruption', async () => {
  const d = path.join(tmp, 'utf8-body');
  const seen = [];
  const s = createSetup({ dataDir: d, mode: 'app', root: tmp, pickFolder: async (start) => { seen.push(start); return ''; } });
  const full = Buffer.from(JSON.stringify({ start: 'C:\\한국어\\ü' }), 'utf8');
  // Split right in the middle of a 3-byte Hangul UTF-8 sequence
  const idx = full.indexOf(Buffer.from('한', 'utf8')) + 1;
  const r = reqRes('POST', '/api/setup/pick-folder', [full.subarray(0, idx), full.subarray(idx)]);
  await s(r.req, r.res, r.url);
  assert.equal(seen[0], 'C:\\한국어\\ü');
});

// ---------------------------------------------------------------------------
// lib/setup/uninstall.js
// ---------------------------------------------------------------------------
test('setup/uninstall: runUninstall rm() respects custom home when checking safeToDelete', async () => {
  const fakeHome = path.join(tmp, 'fake-home');
  const docs = path.join(fakeHome, 'Documents');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(path.join(docs, 'important.txt'), 'keep me');
  const dataDir = path.join(tmp, 'fake-data');
  fs.mkdirSync(dataDir, { recursive: true });
  const plan = {
    remove: [{ id: 'caches', paths: [docs], size: 7 }],
    keep: [],
    apps: [],
    appDir: '',
    appWhole: false,
    source: false,
    dataDir,
    ownParent: false,
    helpers: '',
  };
  await runUninstall(plan, { keep: [] }, { home: fakeHome, system: false });
  assert.ok(fs.existsSync(path.join(docs, 'important.txt')), 'Documents inside custom home must be protected by safeToDelete(p, { home })');
});

test('setup/uninstall: finishScript trims trailing backslash from appDir so Test-App matches', () => {
  const ps = finishScript(['C:\\Apps\\CH'], { appDir: 'C:\\Apps\\CH\\', platform: 'win32', pid: 999 });
  assert.ok(!ps.includes("'C:\\Apps\\CH\\'"), 'trailing backslash in appDir breaks StartsWith($a + "\\\\")');
});

// ---------------------------------------------------------------------------
// lib/setup/apps.js
// ---------------------------------------------------------------------------
test('setup/apps: downloadSize does not permanently cache 0 after a transient network error', async () => {
  const prevGh = process.env.COMEDY_SETUP_GITHUB;
  const prevRun = process.env.COMEDY_SETUP_RUN;
  // On Linux runners without pkexec, planApp('ollama') falls back to 'page' unless COMEDY_SETUP_RUN is set.
  process.env.COMEDY_SETUP_RUN = '1';
  // Point to a closed port first to trigger a transient failure
  process.env.COMEDY_SETUP_GITHUB = 'http://127.0.0.1:1';
  try {
    const first = await downloadSize('ollama');
    assert.equal(first, 0);
    // Now start a working fake GitHub server
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      const name = process.platform === 'win32' ? 'OllamaSetup.exe' : process.platform === 'darwin' ? 'Ollama-darwin.zip' : 'install.sh';
      res.end(JSON.stringify({
        tag_name: 'v0.9.0',
        assets: [{ name, size: 123456, browser_download_url: 'https://example.com/' + name, digest: 'sha256:' + 'a'.repeat(64) }],
      }));
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    process.env.COMEDY_SETUP_GITHUB = `http://127.0.0.1:${srv.address().port}`;
    try {
      const second = await downloadSize('ollama');
      assert.equal(second, 123456, 'downloadSize must retry after a transient failure instead of caching 0 forever');
    } finally {
      srv.close();
    }
  } finally {
    if (prevGh === undefined) delete process.env.COMEDY_SETUP_GITHUB; else process.env.COMEDY_SETUP_GITHUB = prevGh;
    if (prevRun === undefined) delete process.env.COMEDY_SETUP_RUN; else process.env.COMEDY_SETUP_RUN = prevRun;
  }
});

test('setup/apps: findApp and latestAsset handle unknown id safely and assetFor escapes regex chars', async () => {
  assert.deepEqual(await findApp('not-an-app'), { found: false });
  await assert.rejects(() => latestAsset('not-an-app'), /unknown/i);
  const re = assetFor('obsidian', '1.8.0+1', { platform: 'win32' });
  assert.equal(re.test('Obsidian-1.8.0+1.exe'), true, '+ in version must be escaped as literal');
  assert.equal(re.test('Obsidian-1.8.0001.exe'), false);
});

// ---------------------------------------------------------------------------
// lib/setup/commands.js
// ---------------------------------------------------------------------------
test('setup/commands: writeCommands escapes % in Windows .cmd paths', () => {
  if (process.platform !== 'win32') return;
  const d = path.join(tmp, '100% legit data');
  fs.mkdirSync(d, { recursive: true });
  writeCommands(d);
  const cmd = fs.readFileSync(path.join(d, 'tools', 'bin', 'comedy.cmd'), 'utf8');
  assert.ok(cmd.includes('100%% legit data'), `expected %% escaping in comedy.cmd, got:\n${cmd}`);
});

// ---------------------------------------------------------------------------
// lib/setup/place.js
// ---------------------------------------------------------------------------
test('setup/place: placeWindowsApp rejects nested from/dir and entryValues strips trailing slash', async () => {
  const vals = entryValues({ dir: 'C:\\Apps\\Comedy Harness\\', version: '1.0.0' });
  const loc = vals.find(([k]) => k === 'InstallLocation')[2];
  assert.equal(loc, 'C:\\Apps\\Comedy Harness', 'trailing backslash must be stripped for reg.exe');

  const from = path.join(tmp, 'place-from');
  fs.mkdirSync(from, { recursive: true });
  fs.writeFileSync(path.join(from, 'Comedy Harness.exe'), 'mz');
  await assert.rejects(
    () => placeWindowsApp({ from, dir: path.join(from, 'sub'), system: false }),
    /inside|over itself/i,
  );
  await assert.rejects(
    () => placeWindowsApp({ from: path.join(from, 'nested'), dir: from, system: false }),
    /missing|inside|over itself/i,
  );
  const nested = path.join(from, 'nested');
  fs.mkdirSync(nested, { recursive: true });
  fs.writeFileSync(path.join(nested, 'Comedy Harness.exe'), 'mz');
  await assert.rejects(
    () => placeWindowsApp({ from: nested, dir: from, system: false }),
    /inside|over itself/i,
  );
});

// ---------------------------------------------------------------------------
// lib/setup/page.js
// ---------------------------------------------------------------------------
test('setup/page: servePageFile returns 404 (not 500 throw) for missing i18n pack', () => {
  const pub = path.join(tmp, 'pub');
  fs.mkdirSync(pub, { recursive: true });
  fs.writeFileSync(path.join(pub, 'setup.js'), '');
  const files = pageFiles(pub);
  const { req, res } = reqRes('GET', '/i18n/zz-ZZ.json');
  assert.doesNotThrow(() => servePageFile(pub, files, req, res, '/i18n/zz-ZZ.json'));
  assert.equal(res.result.status, 404);
});

// ---------------------------------------------------------------------------
// lib/setup/appfiles.js
// ---------------------------------------------------------------------------
test('setup/appfiles: appParts matches executable case-insensitively on Windows', () => {
  if (process.platform !== 'win32') return;
  const d = path.join(tmp, 'case-exe');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'comedy harness.exe'), 'mz');
  const p = appParts(d);
  assert.ok(p && p.whole === true, 'lowercase comedy harness.exe should be recognized on Windows');
});

// ---------------------------------------------------------------------------
// lib/setup/toolsapart.js
// ---------------------------------------------------------------------------
test('setup/toolsapart: parses final done JSON even without trailing newline and preserves split UTF-8', async () => {
  const fakeSpawn = async () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    setImmediate(() => {
      const payload = Buffer.from(JSON.stringify({ done: true, result: { ok: true, results: [{ ok: true, name: '한국어' }] } }), 'utf8');
      const mid = payload.indexOf(Buffer.from('한', 'utf8')) + 1;
      child.stdout.emit('data', payload.subarray(0, mid));
      child.stdout.emit('data', payload.subarray(mid)); // NO trailing \n
      child.emit('close', 0);
    });
    return child;
  };
  const r = await ensureToolsApart(tmp, { spawn: fakeSpawn });
  assert.equal(r.ok, true);
  assert.equal(r.results[0].name, '한국어');
});

// ---------------------------------------------------------------------------
// scripts/installer/{windows,linux,installed,icns}.mjs
// ---------------------------------------------------------------------------
test('installer/windows: C# Slice.Seek rejects negative position and Progress is clamped to 1000', () => {
  const cs = renderSetupSource({ version: '1.0.0', texts: { en: ['A', 'B', 'C', 'D'] } });
  assert.match(cs, /if\s*\(\s*next\s*<\s*0\s*\)/, 'Slice.Seek must reject negative positions');
  assert.match(cs, /Math\.Min\(1000/, 'Splash.Progress must be clamped to 1000');
});

test('installer/linux: renderLauncher and install.sh single-quote paths and canonicalize relative --prefix', () => {
  const launcher = renderLauncher('/opt/my $dir/comedy-harness');
  assert.ok(!launcher.includes('exec "/opt/my $dir/comedy-harness"'), 'renderLauncher must not double-quote paths with $');
  const inst = renderUserInstallSh({ version: '1.0.0' });
  const uninst = renderUserUninstallSh();
  assert.match(inst, /case "\$PREFIX" in[\s\S]*\/\*\|\[A-Za-z\]:\/\*\) ;;[\s\S]*\*\)/, 'install.sh must resolve relative --prefix to absolute path');
  assert.match(uninst, /case "\$PREFIX" in[\s\S]*\/\*\|\[A-Za-z\]:\/\*\) ;;[\s\S]*\*\)/, 'uninstall.sh must resolve relative --prefix before cd /tmp');
});

test('installer/installed: builtStamp rejects corrupt huge header sizes without OOM and updateInstalled compares case-insensitively on win32', async () => {
  const fakeApp = path.join(tmp, 'corrupt-asar-app');
  fs.mkdirSync(path.join(fakeApp, 'resources'), { recursive: true });
  const bad = Buffer.alloc(32);
  bad.writeUInt32LE(4, 0);
  bad.writeUInt32LE(0xffffffff, 4);
  bad.writeUInt32LE(0xffffffff, 8);
  bad.writeUInt32LE(0xffffffff, 12); // 4 GB header size!
  fs.writeFileSync(path.join(fakeApp, 'resources', 'app.asar'), bad);
  assert.equal(builtStamp(fakeApp), null);

  const sameDir = path.join(tmp, 'CaseSame');
  fs.mkdirSync(sameDir, { recursive: true });
  const res = await updateInstalled({ from: sameDir.toLowerCase(), dir: sameDir.toUpperCase(), platform: 'win32' });
  assert.equal(res.why, 'none');
});

test('installer/icns: readIcns rejects trailing garbage bytes and accepts Uint8Array', () => {
  const png16 = Buffer.alloc(32);
  png16.writeUInt32BE(0x89504e47, 0);
  png16.writeUInt32BE(16, 16);
  const valid = makeIcns(() => png16);
  // Append 3 trailing garbage bytes and bump total header length by 3
  const tampered = Buffer.concat([valid, Buffer.from([1, 2, 3])]);
  tampered.writeUInt32BE(tampered.length, 4);
  assert.equal(readIcns(tampered), null, 'trailing garbage bytes inside icns must be rejected');
  assert.ok(Array.isArray(readIcns(new Uint8Array(valid))), 'Uint8Array input should work');
});
