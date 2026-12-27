// Code intelligence built in (lib/codetools.js) and real updates for MCP servers (lib/mcpupdate.js), 2026-12-07.
// Everything runs against this file's own stand-ins: a local server plays GitHub, PyPI and the npm registry, and small
// scripts play npm, uv and docker. Nothing is downloaded from the internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const WIN = process.platform === 'win32';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-codetools-'));
test.after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* later */ } });

// A PC with none of the tools: no PATH (so nothing of the user's is found), its own home and app-data folders.
const home = path.join(tmp, 'home'); fs.mkdirSync(home, { recursive: true });
Object.assign(process.env, { PATH: path.dirname(process.execPath), Path: path.dirname(process.execPath), ProgramFiles: path.join(home, 'programs'), LOCALAPPDATA: path.join(home, 'local'), APPDATA: path.join(home, 'roaming'), USERPROFILE: home, HOME: home });
delete process.env.JAVA_HOME;

// A program stand-in: a .mjs run with this Node, behind a .cmd (Windows) or a shell script.
function standIn(name, body) {
  const dir = path.join(tmp, 'bin'); fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, `${name}.mjs`);
  fs.writeFileSync(script, body);
  if (WIN) { const f = path.join(dir, `${name}.cmd`); fs.writeFileSync(f, `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`); return f; }
  const f = path.join(dir, name); fs.writeFileSync(f, `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`); fs.chmodSync(f, 0o755); return f;
}

// A zip with stored (uncompressed) files: { name: Buffer|string }.
function zipOf(files) {
  const locals = []; const centrals = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content); const nm = Buffer.from(name); const crc = zlib.crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, data); centrals.push(ch, nm); off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

// GitHub, PyPI, the npm registry, go.dev, Microsoft's .NET builds and Temurin, played by one local server. hits counts
// each path asked for.
const site = { releases: {}, pypi: {}, npm: {}, files: {}, json: {}, hits: {} };
let BASE = '';
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  site.hits[u] = (site.hits[u] || 0) + 1;
  const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  let m;
  if ((m = /^\/repos\/(.+)\/releases\/latest$/.exec(u)) && site.releases[m[1]]) return json(site.releases[m[1]]);
  if ((m = /^\/pypi\/([^/]+)\/json$/.exec(u)) && site.pypi[m[1]]) return json(site.pypi[m[1]]);
  if ((m = /^\/npm\/(.+)\/latest$/.exec(u)) && site.npm[m[1]]) return json({ version: site.npm[m[1]] });
  if (site.json[u]) return json(site.json[u]);
  if (site.files[u]) { res.writeHead(200); return res.end(site.files[u]); }
  res.writeHead(404); res.end('not found');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
BASE = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
process.env.COMEDY_GITHUB_API = BASE;
process.env.COMEDY_PYPI = BASE;
process.env.COMEDY_NPM_REGISTRY = `${BASE}/npm`;

// npm: "install <pkg>[@latest]…" writes each package with the version in versions.json (and its command in .bin).
const versionsFile = path.join(tmp, 'npm-versions.json');
fs.writeFileSync(versionsFile, JSON.stringify({ prettier: '3.0.0', '@biomejs/biome': '2.0.0' }));
process.env.COMEDY_NPM = standIn('npm', `import fs from 'node:fs'; import path from 'node:path';
const v = JSON.parse(fs.readFileSync(${JSON.stringify(versionsFile)}, 'utf8'));
const args = process.argv.slice(2);
if (args[0] !== 'install') process.exit(0);
for (const a of args.slice(1).filter((x) => !x.startsWith('-') && x !== 'error')) {
  const name = a.replace(/(.)@[^@/]*$/, '$1');
  if (!v[name]) { console.error('npm ERR! 404 ' + name); process.exit(1); }
  const dir = path.join('node_modules', ...name.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  const bin = name.split('/').pop();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version: v[name], bin: { [bin]: 'cli.js' } }));
  fs.writeFileSync(path.join(dir, 'cli.js'), '');
  fs.mkdirSync(path.join('node_modules', '.bin'), { recursive: true });
  fs.writeFileSync(path.join('node_modules', '.bin', bin + (process.platform === 'win32' ? '.cmd' : '')), '@echo off');
}
`);

const data = path.join(tmp, 'data');
const ct = await import('../../lib/codetools.js');
const { ownTool } = await import('../../lib/toolhome.js');
const { findServer } = await import('../../lib/lsp.js');
const { detectFormatterForFile } = await import('../../lib/formatter.js');
const stateOf = (id) => ct.codeToolsStatus(data).tools.find((t) => t.id === id);

// The rust-analyzer file for this PC: the platform's triple, as its asset pattern wants it.
const raTool = ct.CODE_TOOLS.find((t) => t.id === 'rust-analyzer');
const triples = ['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc', 'i686-pc-windows-msvc', 'x86_64-unknown-linux-gnu', 'aarch64-unknown-linux-gnu', 'x86_64-apple-darwin', 'aarch64-apple-darwin'];
const raAsset = triples.map((t) => `rust-analyzer-${t}.gz`).find((n) => raTool.github.asset?.test(n));
function release(repo, tag, name, buf, { digest = true } = {}) {
  site.files[`/dl/${repo}/${tag}/${name}`] = buf;
  site.releases[repo] = { tag_name: tag, assets: [{ name, browser_download_url: `${BASE}/dl/${repo}/${tag}/${name}`, ...(digest ? { digest: `sha256:${crypto.createHash('sha256').update(buf).digest('hex')}` } : {}) }] };
}
// clang-format's wheels, one per PC kind; the installer takes the one for this PC.
function wheels(version) {
  const kinds = ['win_amd64', 'win_arm64', 'win32', 'manylinux_2_17_x86_64', 'manylinux_2_17_aarch64', 'macosx_10_9_x86_64', 'macosx_11_0_arm64'];
  site.pypi['clang-format'] = { info: { version }, urls: kinds.map((k) => {
    const name = `clang_format-${version}-py2.py3-none-${k}.whl`;
    const buf = zipOf({ [`clang_format/data/bin/clang-format${k.startsWith('win') ? '.exe' : ''}`]: `clang-format ${version}`, 'clang_format/__init__.py': '' });
    site.files[`/whl/${name}`] = buf;
    return { packagetype: 'bdist_wheel', filename: name, url: `${BASE}/whl/${name}`, digests: { sha256: crypto.createHash('sha256').update(buf).digest('hex') } };
  }) };
}

test('code tools: a PC without them lists each as missing, needed or coming with its language', () => {
  const st = ct.codeToolsStatus(data);
  const by = Object.fromEntries(st.tools.map((t) => [t.id, t]));
  assert.equal(by.prettier.state, 'missing');
  assert.equal(by.ruff.state, 'missing');
  // gopls, csharp-ls and jdtls are missing, not "needs Go": Go, the .NET SDK and Java come with them (2026-12-07).
  assert.deepEqual([by.gopls.state, by.gopls.needs], ['missing', '']);
  assert.deepEqual([by['csharp-ls'].state, by['csharp-ls'].needs], ['missing', '']);
  assert.deepEqual([by.jdtls.state, by.jdtls.needs], ['missing', '']);
  assert.deepEqual([by.go.state, by.dotnet.state, by.java.state], ['missing', 'missing', 'missing']);
  assert.deepEqual([by.gofmt.state, by.gofmt.comesWith], ['comes-with', 'Go']);
  assert.equal(by.codegraph.state, 'missing');
  assert.equal(by.rtk.state, 'missing');
  assert.ok(['prettier', 'gopls', 'go', 'dotnet', 'java'].every((id) => st.missing.includes(id)), st.missing.join(','));
  assert.deepEqual(st.tools.map((t) => t.group).filter((g, i, a) => a.indexOf(g) === i), ['server', 'formatter', 'other', 'toolchain']);
  // A language server turned off needs nothing: its Go is not downloaded.
  const off = Object.fromEntries(ct.codeToolsStatus(data, { settingsLsp: { go: { disabled: true } } }).tools.map((t) => [t.id, t]));
  assert.deepEqual([off.gopls.state, off.go.state], ['off', 'not-needed']);
});

test('code tools: npm ones go into data/lsp, GitHub and PyPI ones into data/tools, and the finders use them', { timeout: 60000 }, async () => {
  release('rust-lang/rust-analyzer', '2026-11-01', raAsset, zlib.gzipSync(Buffer.from('rust-analyzer stand-in')));
  wheels('20.1.0');
  const r = await ct.ensureCodeTools(data, { only: ['prettier', 'biome', 'rust-analyzer', 'clang-format'] });
  assert.equal(r.ok, true, JSON.stringify(r.results));
  assert.deepEqual(r.results.map((x) => [x.id, x.version]).sort(), [['biome', '2.0.0'], ['clang-format', '20.1.0'], ['prettier', '3.0.0'], ['rust-analyzer', '2026-11-01']]);
  for (const id of ['prettier', 'biome', 'rust-analyzer', 'clang-format']) assert.deepEqual([stateOf(id).state, stateOf(id).where], ['ready', 'built in'], id);
  // The language server finder starts our rust-analyzer; the formatter finder uses our clang-format and Prettier.
  const ra = findServer(data, 'rust', { envPath: '' });
  assert.equal(ra.command, ownTool('rust-analyzer').bin);
  assert.equal(ra.where, 'installed here');
  const ws = path.join(tmp, 'proj'); fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, '.clang-format'), 'BasedOnStyle: LLVM\n'); fs.writeFileSync(path.join(ws, 'a.c'), 'int x;\n');
  fs.writeFileSync(path.join(ws, '.prettierrc'), '{}'); fs.writeFileSync(path.join(ws, 'a.js'), 'x\n');
  assert.equal(detectFormatterForFile(ws, 'a.c').bin, ownTool('clang-format').bin);
  assert.match(detectFormatterForFile(ws, 'a.js').bin, /lsp[\\/]node_modules[\\/]\.bin[\\/]prettier/);
});

test('code tools: a download that does not match its checksum is refused; a failure waits 6 hours, Install missing tries at once', { timeout: 60000 }, async () => {
  const name = 'clangd-windows-1.0.0.zip';
  const asset = ct.CODE_TOOLS.find((t) => t.id === 'clangd').github.asset;
  if (!asset || !asset.test(name.replace('windows', { win32: 'windows', linux: 'linux', darwin: 'mac' }[process.platform]))) return; // clangd is only for x64 PCs
  const file = name.replace('windows', { win32: 'windows', linux: 'linux', darwin: 'mac' }[process.platform]);
  release('clangd/clangd', '1.0.0', file, zipOf({ [`clangd_1.0.0/bin/clangd${WIN ? '.exe' : ''}`]: 'x' }));
  site.releases['clangd/clangd'].assets[0].digest = `sha256:${'0'.repeat(64)}`;
  const first = await ct.ensureCodeTools(data, { only: ['clangd'] });
  assert.equal(first.ok, false);
  assert.match(first.results[0].error, /checksum/);
  assert.equal(stateOf('clangd').state, 'failed');
  const asked = () => site.hits['/repos/clangd/clangd/releases/latest'] || 0;
  const before = asked();
  const auto = await ct.ensureCodeTools(data, { auto: true, only: ['clangd'] });
  assert.equal(auto.nothing, true, 'the start-up run skips a recent failure');
  assert.equal(asked(), before);
  release('clangd/clangd', '1.0.0', file, zipOf({ [`clangd_1.0.0/bin/clangd${WIN ? '.exe' : ''}`]: 'x' }));
  const again = await ct.ensureCodeTools(data, { only: ['clangd'] });
  assert.equal(again.ok, true, JSON.stringify(again.results));
  assert.equal(stateOf('clangd').state, 'ready');
});

test('code tools: Update brings each to its newest and says which were already up to date', { timeout: 60000 }, async () => {
  fs.writeFileSync(versionsFile, JSON.stringify({ prettier: '3.1.0', '@biomejs/biome': '2.0.0' }));
  release('rust-lang/rust-analyzer', '2026-12-01', raAsset, zlib.gzipSync(Buffer.from('rust-analyzer stand-in 2')));
  const plan = ct.codeToolsUpdatePlan(data);
  assert.ok(plan.some((p) => p.id === 'prettier' && p.how === 'npm'));
  assert.ok(plan.some((p) => p.id === 'rust-analyzer' && p.how === 'download'));
  const r = await ct.updateCodeTools(data);
  const by = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.deepEqual([by.prettier.ok, by.prettier.from, by.prettier.version, by.prettier.upToDate], [true, '3.0.0', '3.1.0', false]);
  assert.deepEqual([by.biome.ok, by.biome.upToDate], [true, true]);
  assert.deepEqual([by['rust-analyzer'].from, by['rust-analyzer'].version, by['rust-analyzer'].upToDate], ['2026-11-01', '2026-12-01', false]);
  assert.deepEqual([by['clang-format'].ok, by['clang-format'].upToDate], [true, true]);
  assert.equal(fs.readFileSync(ownTool('rust-analyzer').bin, 'utf8'), 'rust-analyzer stand-in 2');
  // The old version's folder is gone.
  assert.equal(fs.readdirSync(path.join(data, 'tools', 'rust-analyzer')).filter((d) => d.startsWith('v-')).length, 1);
});

// ---------------------------------------------------------------- Go, the .NET SDK and Java
// A .tar.gz with plain files (what go.dev, Microsoft and Temurin give Linux and macOS): { name: content }.
function tarGzOf(files) {
  const parts = [];
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content); const head = Buffer.alloc(512);
    head.write(name, 0, 100); head.write('0000755\0', 100); head.write('0000000\0', 108); head.write('0000000\0', 116);
    head.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); head.write('00000000000\0', 136); head.write('0', 156); head.write('ustar\x0000', 257);
    head.fill(' ', 148, 156); let sum = 0; for (const b of head) sum += b; head.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    parts.push(head, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return zlib.gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]));
}
const archiveOf = (files) => (WIN ? zipOf(files) : tarGzOf(files));
const X = WIN ? '.exe' : '';
const sha = (alg, buf) => crypto.createHash(alg).update(buf).digest('hex');
const GO_OS = { win32: 'windows', linux: 'linux', darwin: 'darwin' }[process.platform];
const GO_ARCH = { x64: 'amd64', arm64: 'arm64', ia32: '386' }[process.arch];
const RID = `${{ win32: 'win', linux: 'linux', darwin: 'osx' }[process.platform]}-${process.arch}`;
const JAVA = { os: { win32: 'windows', linux: 'linux', darwin: 'mac' }[process.platform], arch: { x64: 'x64', arm64: 'aarch64' }[process.arch] };
function toolchainSite(goVersion) {
  const goFile = `go${goVersion}.${GO_OS}-${GO_ARCH}.${WIN ? 'zip' : 'tar.gz'}`;
  const goBuf = archiveOf({ [`go/bin/go${X}`]: `go ${goVersion}`, [`go/bin/gofmt${X}`]: 'gofmt', 'go/VERSION': `go${goVersion}` });
  site.files[`/dl/${goFile}`] = goBuf;
  site.json['/dl/'] = [{ version: `go${goVersion}`, stable: true, files: [{ filename: goFile, os: GO_OS, arch: GO_ARCH, kind: 'archive', sha256: sha('sha256', goBuf) }] }, { version: 'go9.9rc1', stable: false, files: [] }];
  const netName = `dotnet-sdk-10.0.100-${RID}.${WIN ? 'zip' : 'tar.gz'}`;
  const netBuf = archiveOf({ [`dotnet${X}`]: 'dotnet', 'sdk/10.0.100/dotnet.dll': '' });
  site.files[`/net/${netName}`] = netBuf;
  site.json['/dotnet/release-metadata/releases-index.json'] = { 'releases-index': [
    { 'channel-version': '11.0', 'release-type': 'sts', 'support-phase': 'active', 'releases.json': `${BASE}/net/11.json` },
    { 'channel-version': '10.0', 'release-type': 'lts', 'support-phase': 'active', 'releases.json': `${BASE}/net/10.json` },
    { 'channel-version': '8.0', 'release-type': 'lts', 'support-phase': 'maintenance', 'releases.json': `${BASE}/net/8.json` }] };
  // csharp-ls's newest release says which .NET it is built for: that SDK, not simply the newest.
  site.json['/v3-flatcontainer/csharp-ls/index.json'] = { versions: ['0.28.0', '0.29.0', '0.30.0-beta'] };
  site.json['/v3/registration5-semver1/csharp-ls/0.29.0.json'] = { catalogEntry: `${BASE}/catalog/csharp-ls-0.29.0.json` };
  site.json['/catalog/csharp-ls-0.29.0.json'] = { packageEntries: [{ fullName: 'csharp-ls.nuspec' }, { fullName: 'tools/net10.0/any/CSharpLanguageServer.dll' }] };
  site.json['/net/10.json'] = { releases: [{ 'release-version': '10.0.0', sdk: { version: '10.0.100', files: [{ name: netName, rid: RID, url: `${BASE}/net/${netName}`, hash: sha('sha512', netBuf) }] } }] };
  const jName = `OpenJDK25U-jre_${JAVA.arch}_${JAVA.os}_hotspot_25.0.1_8.${WIN ? 'zip' : 'tar.gz'}`;
  const jBuf = archiveOf({ [`jdk-25.0.1+8-jre/bin/java${X}`]: 'java', 'jdk-25.0.1+8-jre/release': 'JAVA_VERSION="25.0.1"' });
  site.files[`/jre/${jName}`] = jBuf;
  site.json['/v3/info/available_releases'] = { most_recent_lts: 25, available_lts_releases: [8, 11, 17, 21, 25] };
  site.json['/v3/assets/latest/25/hotspot'] = [{ release_name: 'jdk-25.0.1+8', binary: { package: { name: jName, link: `${BASE}/jre/${jName}`, checksum: sha('sha256', jBuf) } } }];
}

test('code tools: Go, the .NET SDK and Java download when a server needs them; gofmt and dotnet format come with them', { timeout: 60000 }, async () => {
  if (!GO_ARCH || !JAVA.arch) return; // a PC kind none of them is made for
  process.env.COMEDY_GO_DL = BASE; process.env.COMEDY_DOTNET_DL = BASE; process.env.COMEDY_ADOPTIUM = BASE; process.env.COMEDY_NUGET = BASE;
  toolchainSite('1.25.5');
  // csharp-ls named alone brings its .NET SDK first. Our stand-in "dotnet" is no program, so csharp-ls itself fails.
  const r = await ct.ensureCodeTools(data, { only: ['csharp-ls'] });
  assert.deepEqual(r.results.map((x) => [x.id, x.ok]), [['dotnet', true], ['csharp-ls', false]], JSON.stringify(r.results));
  assert.deepEqual([stateOf('dotnet').state, stateOf('dotnet').where, stateOf('dotnet').version], ['ready', 'built in', '10.0.100']);
  assert.ok(site.hits['/net/10.json'] && !site.hits['/net/11.json'], 'the .NET csharp-ls is built for, not the newest');
  assert.equal(ownTool('dotnet').bin, path.join(data, 'tools', 'dotnet', fs.readdirSync(path.join(data, 'tools', 'dotnet')).find((d) => d.startsWith('v-')), `dotnet${X}`));
  assert.deepEqual([stateOf('dotnet-format').state, stateOf('dotnet-format').where], ['ready', 'built in']);
  // Go and Java.
  const r2 = await ct.ensureCodeTools(data, { only: ['go', 'java'] });
  assert.equal(r2.ok, true, JSON.stringify(r2.results));
  assert.deepEqual([stateOf('go').where, stateOf('go').version, stateOf('java').where, stateOf('java').version], ['built in', '1.25.5', 'built in', '25.0.1+8']);
  assert.deepEqual([stateOf('gofmt').state, stateOf('gofmt').where, stateOf('gofmt').version], ['ready', 'built in', '1.25.5']);
  // The programs that run on them get them: gopls our go (after yours on PATH), csharp-ls our SDK, jdtls our Java.
  const { toolchainEnv, ownGofmt } = await import('../../lib/toolhome.js');
  const { javaFor } = await import('../../lib/lsp.js');
  // A Go of yours on PATH: gopls shares its caches. None: they stay in the data folder.
  const mine = path.join(tmp, 'mine'); fs.mkdirSync(mine, { recursive: true }); fs.writeFileSync(path.join(mine, `go${X}`), 'go');
  assert.deepEqual(toolchainEnv('go', { Path: mine }), { Path: `${mine}${path.delimiter}${path.dirname(ownTool('go').bin)}` });
  const pcGo = WIN && fs.existsSync(path.join(process.env.ProgramFiles, 'Go', 'bin', 'go.exe'));
  const noGo = toolchainEnv('go', { Path: path.join(tmp, 'nothing') });
  const goCache = path.join(data, 'tools', 'go-cache');
  if (!pcGo) assert.deepEqual([noGo.GOPATH, noGo.GOMODCACHE, noGo.GOCACHE, noGo.GOPLSCACHE, noGo.GOFLAGS], [path.join(goCache, 'path'), path.join(goCache, 'mod'), path.join(goCache, 'build'), path.join(goCache, 'gopls'), '-modcacherw']);
  // Our SDK never adds to your PATH or makes a certificate, and keeps its first-run files in the data folder.
  const dn = toolchainEnv('dotnet', { Path: path.join(tmp, 'nothing') });
  assert.equal(dn.DOTNET_ROOT, path.dirname(ownTool('dotnet').bin));
  assert.deepEqual([dn.DOTNET_CLI_HOME, dn.DOTNET_ADD_GLOBAL_TOOLS_TO_PATH, dn.DOTNET_GENERATE_ASPNET_CERTIFICATE, dn.DOTNET_CLI_TELEMETRY_OPTOUT], [path.join(data, 'tools', 'dotnet-home'), '0', 'false', '1']);
  // NuGet's caches: in the data folder unless you have an SDK of your own (a .NET runtime alone does not count).
  const pcSdk = WIN && (() => { try { return fs.readdirSync(path.join(process.env.ProgramFiles, 'dotnet', 'sdk')).some((v) => /^\d+\.\d+\.\d+/.test(v)); } catch { return false; } })();
  if (!pcSdk) assert.equal(dn.NUGET_PACKAGES, path.join(data, 'tools', 'dotnet-cache', 'packages'));
  const rt = path.join(tmp, 'runtime-only'); fs.mkdirSync(rt, { recursive: true }); fs.writeFileSync(path.join(rt, `dotnet${X}`), 'dotnet');
  if (!pcSdk) assert.equal(toolchainEnv('dotnet', { Path: rt }).NUGET_HTTP_CACHE_PATH, path.join(data, 'tools', 'dotnet-cache', 'http'));
  fs.mkdirSync(path.join(rt, 'sdk', '9.0.100'), { recursive: true });
  assert.equal(toolchainEnv('dotnet', { Path: rt }).NUGET_PACKAGES, undefined);
  assert.equal(javaFor(21), ownTool('java').bin);
  const ws = path.join(tmp, 'goproj'); fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, 'go.mod'), 'module x\n'); fs.writeFileSync(path.join(ws, 'a.go'), 'package x\n');
  assert.equal(detectFormatterForFile(ws, 'a.go').bin, ownGofmt());
  // Update: the same versions are already up to date; a newer Go replaces the old one.
  toolchainSite('1.25.6');
  const up = Object.fromEntries((await ct.updateCodeTools(data)).map((x) => [x.id, x]));
  assert.deepEqual([up.go.from, up.go.version, up.go.upToDate], ['1.25.5', '1.25.6', false]);
  assert.deepEqual([up.dotnet.upToDate, up.java.upToDate], [true, true]);
  assert.equal(fs.readdirSync(path.join(data, 'tools', 'go')).filter((d) => d.startsWith('v-')).length, 1);
});

// ---------------------------------------------------------------- MCP servers
const mu = await import('../../lib/mcpupdate.js');

test('MCP update: what starts a server says how it is updated', () => {
  const k = (command, extra = {}) => mu.mcpUpdateKind({ kind: 'stdio', command, ...extra }, { findBin: () => null });
  assert.deepEqual(k('npx -y @modelcontextprotocol/server-memory'), { how: 'npx', spec: '@modelcontextprotocol/server-memory', name: '@modelcontextprotocol/server-memory', ver: '', pinned: false });
  assert.equal(k('npx -y @upstash/context7-mcp@latest').pinned, false);
  assert.equal(k('npx -y some-mcp@1.2.3').pinned, true);
  assert.equal(k('npx --package=@scope/tools -y tools-serve').name, '@scope/tools');
  assert.equal(k('npm exec -y -- some-mcp').name, 'some-mcp');
  assert.equal(k('npx.cmd -y some-mcp').how, 'npx');
  assert.deepEqual(k('uvx mcp-server-fetch'), { how: 'uvx', spec: 'mcp-server-fetch', name: 'mcp-server-fetch', ver: '', pinned: false });
  assert.equal(k('uvx --from mcp-git==1.0 mcp-server-git').pinned, true);
  assert.equal(k('uvx --python 3.12 mcp-server-time@latest').pinned, false);
  assert.equal(k('uv tool run mcp-server-fetch').how, 'uvx');
  assert.deepEqual(k('docker run -i --rm -e TOKEN -v a:/b ghcr.io/github/github-mcp-server stdio'), { how: 'docker', image: 'ghcr.io/github/github-mcp-server', bin: 'docker' });
  assert.equal(k('', { kind: 'http' }).how, 'online');
  assert.equal(k('codegraph serve --mcp', { builtIn: 'codegraph' }).how, 'builtin');
  assert.equal(k(`node ${path.join(tmp, 'server.js')}`).how, 'local');
  assert.equal(k('C:\\tools\\my-mcp.exe').how, 'local');
  assert.equal(mu.downloadsToUpdate('npx'), true);
  assert.equal(mu.downloadsToUpdate('local'), false);
});

test('MCP update: npx — an older copy in npx\'s cache makes way for the newest; the same version or a pinned one stays', async () => {
  const cache = path.join(tmp, 'npm-cache'); process.env.COMEDY_NPM_CACHE = cache;
  const copy = (hash, spec, name, version) => {
    const dir = path.join(cache, '_npx', hash);
    fs.mkdirSync(path.join(dir, 'node_modules', ...name.split('/')), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { [name]: `^${version}` }, _npx: { packages: [spec] } }));
    fs.writeFileSync(path.join(dir, 'node_modules', ...name.split('/'), 'package.json'), JSON.stringify({ name, version }));
    return dir;
  };
  site.npm['@demo/memory'] = '2.0.0';
  const old = copy('aaaa', '@demo/memory', '@demo/memory', '1.0.0');
  const other = copy('bbbb', 'unrelated', 'unrelated', '1.0.0');
  const server = { kind: 'stdio', command: 'npx -y @demo/memory' };
  const prep = await mu.prepareMcpUpdate(server);
  assert.deepEqual([prep.how, prep.from, prep.latest, prep.upToDate, prep.error], ['npx', '1.0.0', '2.0.0', false, '']);
  assert.equal(fs.existsSync(old), false, 'the old copy is gone, so the restart gets 2.0.0');
  assert.equal(fs.existsSync(other), true, 'another package\'s copy is left alone');
  copy('aaaa', '@demo/memory', '@demo/memory', '2.0.0'); // what npx does when the server starts again
  assert.deepEqual([mu.finishMcpUpdate(prep).from, mu.finishMcpUpdate(prep).version], ['1.0.0', '2.0.0']);
  // Pressed again: already the newest.
  const again = await mu.prepareMcpUpdate(server);
  assert.deepEqual([again.upToDate, again.version], [true, '2.0.0']);
  // Pinned: nothing is looked up.
  const pinned = await mu.prepareMcpUpdate({ kind: 'stdio', command: 'npx -y @demo/memory@1.0.0' });
  assert.deepEqual([pinned.upToDate, pinned.pinned, pinned.version], [true, true, '1.0.0']);
  // Online and local servers.
  assert.equal((await mu.prepareMcpUpdate({ kind: 'http', url: 'https://x' })).online, true);
  assert.equal((await mu.prepareMcpUpdate({ kind: 'stdio', command: `node ${path.join(tmp, 's.js')}` })).restarted, true);
});

test('MCP update: uvx clears uv\'s copy only when PyPI has a newer version; docker pull says whether the image changed', async () => {
  const log = path.join(tmp, 'uv-log.txt');
  process.env.COMEDY_UV = standIn('uv', `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');`);
  site.pypi['mcp-server-fetch'] = { info: { version: '0.5.0' }, urls: [] };
  const same = await mu.prepareMcpUpdate({ kind: 'stdio', command: 'uvx mcp-server-fetch', version: '0.5.0' });
  assert.deepEqual([same.upToDate, fs.existsSync(log)], [true, false]);
  const older = await mu.prepareMcpUpdate({ kind: 'stdio', command: 'uvx mcp-server-fetch', version: '0.4.0' });
  assert.equal(older.error, '');
  assert.equal(fs.readFileSync(log, 'utf8').trim(), 'cache clean mcp-server-fetch');
  const done = mu.finishMcpUpdate(older, { version: '0.5.0' });
  assert.deepEqual([done.from, done.version, done.upToDate], ['0.4.0', '0.5.0', false]);

  // docker: "image inspect" prints the image's ID; "pull" changes it when a newer one exists.
  const idFile = path.join(tmp, 'docker-id.txt'); fs.writeFileSync(idFile, 'sha256:aaaaaaaaaaaa1111');
  const newer = path.join(tmp, 'docker-newer.txt');
  process.env.COMEDY_DOCKER = standIn('docker', `import fs from 'node:fs'; const a = process.argv.slice(2);
if (a[0] === 'image') process.stdout.write(fs.readFileSync(${JSON.stringify(idFile)}, 'utf8'));
if (a[0] === 'pull' && fs.existsSync(${JSON.stringify(newer)})) fs.writeFileSync(${JSON.stringify(idFile)}, 'sha256:bbbbbbbbbbbb2222');`);
  const cmd = { kind: 'stdio', command: 'docker run -i --rm ghcr.io/demo/mcp' };
  assert.equal((await mu.prepareMcpUpdate(cmd)).upToDate, true);
  fs.writeFileSync(newer, '1');
  const pulled = await mu.prepareMcpUpdate(cmd);
  assert.deepEqual([pulled.upToDate, pulled.from, pulled.version], [false, 'aaaaaaaaaaaa', 'bbbbbbbbbbbb']);
});

// ---------------------------------------------------------------- Node.js and REA (the second review, 2026-12-12)
test('Node.js for REA: the versions REA runs on', async () => {
  const { nodeFitsRea } = await import('../../lib/toolhome.js');
  for (const v of ['v22.23.4', '22.24.0', 'v24.22.1', 'v24.23.0', 'v26.12.1', 'v26.13.0', 'v27.0.0']) assert.equal(nodeFitsRea(v), true, v);
  for (const v of ['v22.23.3', 'v23.11.0', 'v24.22.0', 'v25.9.0', 'v26.12.0', 'v20.18.0', '', 'node', null]) assert.equal(nodeFitsRea(v), false, String(v));
});

test('Node.js for REA: the newest long-term release it runs on, only with nodejs.org\'s checksum', async () => {
  const FILE = { 'win32-x64': 'win-x64.zip', 'win32-arm64': 'win-arm64.zip', 'linux-x64': 'linux-x64.tar.gz', 'linux-arm64': 'linux-arm64.tar.gz', 'darwin-x64': 'darwin-x64.tar.gz', 'darwin-arm64': 'darwin-arm64.tar.gz' }[`${process.platform}-${process.arch}`];
  process.env.COMEDY_NODE_DL = `${BASE}/node`;
  try {
    site.json['/node/index.json'] = [{ version: 'v27.1.0', lts: false }, { version: 'v26.20.0', lts: 'Kraken' }, { version: 'v24.22.0', lts: 'Iron' }];
    await assert.rejects(ct.latestNode(), /has no checksum/);
    const name = `node-v26.20.0-${FILE}`;
    site.files['/node/v26.20.0/SHASUMS256.txt'] = Buffer.from(`${"b".repeat(64)}  node-v26.20.0-other.zip
${"a".repeat(64)}  ${name}
`);
    assert.deepEqual(await ct.latestNode(), { tag: '26.20.0', asset: { name, url: `${BASE}/node/v26.20.0/${name}`, sha256: 'a'.repeat(64) } });
    site.json['/node/index.json'] = [{ version: 'v27.1.0', lts: false }, { version: 'v24.22.0', lts: 'Iron' }];
    await assert.rejects(ct.latestNode(), /no release REA runs on/);
  } finally { delete process.env.COMEDY_NODE_DL; }
});

test('REA: a new version takes the old one\'s place only once it is complete', { timeout: 60000 }, async () => {
  const { toolDir } = await import('../../lib/toolhome.js');
  ct.codeToolsStatus(data); // the tools folder is this file's own
  assert.ok(toolDir('rea') && path.resolve(toolDir('rea')).startsWith(path.resolve(data) + path.sep));
  const want = path.join(tmp, 'rea-version.txt');
  const npm = standIn('npm-rea', `import fs from 'node:fs'; import path from 'node:path';
const v = fs.readFileSync(${JSON.stringify(want)}, 'utf8').trim();
if (process.argv[2] !== 'install') process.exit(0);
if (v === 'broken') { console.error('npm ERR! network went away'); process.exit(1); }
const dir = path.join('node_modules', 'rea-agents');
fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'rea-agents', version: v, bin: { rea: 'scripts/rea.mjs' } }));
fs.writeFileSync(path.join(dir, 'scripts', 'rea.mjs'), '');
`);
  const was = process.env.COMEDY_NPM;
  process.env.COMEDY_NPM = npm;
  try {
    fs.writeFileSync(want, '3.1.0');
    assert.equal(await ct.installRea(), '3.1.0');
    assert.equal(ownTool('rea').version, '3.1.0');
    assert.ok(fs.existsSync(ownTool('rea').bin));
    assert.ok(!fs.existsSync(`${toolDir("rea")}.new`));
    fs.writeFileSync(want, 'broken');
    await assert.rejects(ct.installRea(), /network went away/);
    assert.equal(ownTool('rea').version, '3.1.0', 'a failed update leaves the working copy');
    assert.ok(!fs.existsSync(`${toolDir("rea")}.new`));
  } finally { process.env.COMEDY_NPM = was; }
});

test('Node.js for REA: our copy goes at the end of PATH, only when the PC has none, and only once', async () => {
  const { offerOwnNode, toolDir } = await import('../../lib/toolhome.js');
  ct.codeToolsStatus(data); // the tools folder is this file's own
  const dir = toolDir('node');
  assert.ok(dir && path.resolve(dir).startsWith(path.resolve(data) + path.sep), `${dir} is not in the test's data folder`);
  const exe = WIN ? 'node.exe' : 'node';
  const bin = path.join(dir, 'v-26.99.0', WIN ? 'node-v26.99.0-win-x64' : path.join('node-v26.99.0-linux-x64', 'bin'), exe); // as the download unpacks
  fs.mkdirSync(path.dirname(bin), { recursive: true }); fs.writeFileSync(bin, '');
  fs.writeFileSync(path.join(dir, 'tool.json'), JSON.stringify({ version: '26.99.0', bin: path.relative(dir, bin) }));
  try {
    const empty = path.join(tmp, 'path-empty'); fs.mkdirSync(empty, { recursive: true });
    const env = { PATH: empty };
    assert.equal(offerOwnNode(env), path.dirname(bin));
    assert.equal(env.PATH, [empty, path.dirname(bin)].join(path.delimiter));
    assert.equal(offerOwnNode(env), '', 'not twice');
    assert.equal(env.PATH, [empty, path.dirname(bin)].join(path.delimiter));
    const yours = path.join(tmp, 'path-yours'); fs.mkdirSync(yours, { recursive: true }); fs.writeFileSync(path.join(yours, exe), '');
    const env2 = { PATH: yours };
    assert.equal(offerOwnNode(env2), '', 'a Node.js of yours comes first, and alone');
    assert.equal(env2.PATH, yours);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('REA installs without any package\'s install script but frida\'s, which is named in the code', { timeout: 60000 }, async () => {
  const { toolDir } = await import('../../lib/toolhome.js');
  ct.codeToolsStatus(data); // the tools folder is this file's own
  assert.ok(toolDir('rea') && path.resolve(toolDir('rea')).startsWith(path.resolve(data) + path.sep));
  const calls = path.join(tmp, 'npm-rea-calls.txt'); const how = path.join(tmp, 'npm-rea-how.txt');
  const npm = standIn('npm-rea-scripts', `import fs from 'node:fs'; import path from 'node:path';
fs.appendFileSync(${JSON.stringify(calls)}, process.argv.slice(2).join(' ') + '\\n');
const how = fs.readFileSync(${JSON.stringify(how)}, 'utf8').trim();
if (process.argv[2] === 'rebuild') { if (how === 'frida-fails') { console.error('frida: the download failed'); process.exit(1); } process.exit(0); }
if (process.argv[2] !== 'install') process.exit(0);
const dir = path.join('node_modules', 'rea-agents');
fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'rea-agents', version: how === 'no-frida' ? '4.0.0' : '4.1.0', bin: { rea: 'scripts/rea.mjs' } }));
fs.writeFileSync(path.join(dir, 'scripts', 'rea.mjs'), '');
if (how !== 'no-frida') fs.mkdirSync(path.join(dir, 'node_modules', 'frida'), { recursive: true });
`);
  const was = process.env.COMEDY_NPM;
  process.env.COMEDY_NPM = npm;
  const run = async (mode) => { fs.writeFileSync(how, mode); fs.writeFileSync(calls, ''); try { return await ct.installRea(); } finally { /* calls stay to read */ } };
  const lines = () => fs.readFileSync(calls, 'utf8').trim().split('\n');
  try {
    assert.equal(await run('no-frida'), '4.0.0');
    assert.equal(lines().length, 1);
    assert.match(lines()[0], /^install .*--ignore-scripts/, 'no install script runs');
    assert.equal(await run('ok'), '4.1.0');
    assert.deepEqual(lines().map((l) => l.split(' ').slice(0, 2).join(' ')), ['install --no-audit', 'rebuild frida'], 'only frida\'s script, by name');
    assert.equal(ownTool('rea').version, '4.1.0');
    await assert.rejects(run('frida-fails'), /the download failed/);
    assert.equal(ownTool('rea').version, '4.1.0', 'a REA without its Frida part doesn\'t take the working copy\'s place');
    assert.ok(!fs.existsSync(`${toolDir('rea')}.new`));
  } finally { process.env.COMEDY_NPM = was; }
});

test('code tools: a connection that closes just as it is used again (the PC slept) is asked once more, and not for ever', async () => {
  const asked = {}; let drops = 1; const dl = http.createServer((q, r) => { asked[q.url] = (asked[q.url] || 0) + 1; if (asked[q.url] <= drops) { q.socket.destroy(); return; } r.end(q.url.endsWith('.json') ? '[{"version":"v26.13.0","lts":"Krypton"}]' : 'nothing for this PC'); });
  await new Promise((r) => dl.listen(0, '127.0.0.1', r)); const was = process.env.COMEDY_NODE_DL; process.env.COMEDY_NODE_DL = `http://127.0.0.1:${dl.address().port}`;
  try {
    await assert.rejects(ct.latestNode(), /has no checksum/, 'both files were read, each on the second try'); assert.deepEqual(asked, { '/index.json': 2, '/v26.13.0/SHASUMS256.txt': 2 });
    drops = 9; for (const k of Object.keys(asked)) delete asked[k]; await assert.rejects(ct.latestNode(), /fetch failed/); assert.deepEqual(asked, { '/index.json': 2 });
  } finally { if (was === undefined) delete process.env.COMEDY_NODE_DL; else process.env.COMEDY_NODE_DL = was; dl.closeAllConnections(); dl.close(); }
});
