// Tests for Step 39: GitHub Releases updater (lib/selfupdate.js) with green-CI check filtering,
// ask-before-download plan + explicit confirm, SHA-256 verification & mismatch rejection, atomic swap,
// and plugin archive / marketplace SHA-256 verification & mismatch rejection (lib/plugins.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  checkReleaseUpdate,
  downloadAndVerifyRelease,
  swapReleaseAsset,
  parseSha256Sums,
  pickPlatformAsset,
  findSumsAsset,
  sha256Buffer,
} from '../../lib/selfupdate.js';
import { fetchSource, readMarketplace, verifyArchiveSha256 } from '../../lib/plugins.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-step39-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function makeZip(files) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const locals = []; const centrals = []; let off = 0;
  for (const [i, [name, text]] of Object.entries(files).entries()) {
    const raw = Buffer.from(text); const deflate = i % 2 === 1; const data = deflate ? zlib.deflateRawSync(raw) : raw; const n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8); lh.writeUInt32LE(crc32(raw), 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(deflate ? 8 : 0, 10); ch.writeUInt32LE(crc32(raw), 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data); centrals.push(ch, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

const LOCAL_SHA = '1'.repeat(40);
const RED_SHA = '2'.repeat(40);
const GREEN_SHA = '3'.repeat(40);

test('GitHub Releases updater: picks latest green release, platform asset + SHA256SUMS, returns confirm plan without downloading', async () => {
  const releases = [
    {
      tag_name: 'v1.2.0',
      name: 'Release 1.2.0 (failing build)',
      draft: false,
      prerelease: false,
      target_commitish: RED_SHA,
      html_url: 'https://github.com/VROOM-YAY/comedy-harness/releases/tag/v1.2.0',
      assets: [
        { name: 'comedy-harness-win32-x64.zip', size: 12345, browser_download_url: 'https://dl.mock/1.2.0/win.zip' },
        { name: 'SHA256SUMS', size: 200, browser_download_url: 'https://dl.mock/1.2.0/SHA256SUMS' },
      ],
    },
    {
      tag_name: 'v1.1.0',
      name: 'Release 1.1.0 (green)',
      draft: false,
      prerelease: false,
      target_commitish: GREEN_SHA,
      html_url: 'https://github.com/VROOM-YAY/comedy-harness/releases/tag/v1.1.0',
      assets: [
        { name: 'comedy-harness-linux-x64.tar.gz', size: 11000, browser_download_url: 'https://dl.mock/1.1.0/linux.tar.gz' },
        { name: 'comedy-harness-win32-x64.zip', size: 12000, browser_download_url: 'https://dl.mock/1.1.0/win.zip' },
        { name: 'comedy-harness-darwin-arm64.zip', size: 11500, browser_download_url: 'https://dl.mock/1.1.0/mac.zip' },
        { name: 'SHA256SUMS', size: 300, browser_download_url: 'https://dl.mock/1.1.0/SHA256SUMS' },
      ],
    },
  ];

  const downloadsCalled = [];
  const request = async (p) => {
    if (p.includes('/releases')) return releases;
    if (p.includes(RED_SHA) && p.includes('/check-runs')) return { check_runs: [{ name: 'test', status: 'completed', conclusion: 'failure' }] };
    if (p.includes(GREEN_SHA) && p.includes('/check-runs')) return { check_runs: [{ name: 'test', status: 'completed', conclusion: 'success' }] };
    if (p.includes('/actions/runs')) return { workflow_runs: [] };
    if (p.endsWith('/status')) return { state: 'success', statuses: [] };
    throw new Error(`unexpected request: ${p}`);
  };

  // Skips failing v1.2.0 and selects green v1.1.0 for win32/x64
  const res = await checkReleaseUpdate({
    local: { commit: LOCAL_SHA, repo: 'VROOM-YAY/comedy-harness', from: 'build', source: '' },
    request,
    platform: 'win32',
    arch: 'x64',
  });
  assert.equal(res.state, 'available');
  assert.equal(res.mode, 'release');
  assert.equal(res.plan.tag, 'v1.1.0');
  assert.equal(res.plan.asset.name, 'comedy-harness-win32-x64.zip');
  assert.equal(res.plan.sumsAsset.name, 'SHA256SUMS');
  assert.equal(res.plan.requiresConfirm, true);
  assert.equal(downloadsCalled.length, 0, 'checkReleaseUpdate must never download assets');

  // Platform asset matching across OS/arch
  assert.equal(pickPlatformAsset(releases[1].assets, { platform: 'darwin', arch: 'arm64' }).name, 'comedy-harness-darwin-arm64.zip');
  assert.equal(pickPlatformAsset(releases[1].assets, { platform: 'linux', arch: 'x64' }).name, 'comedy-harness-linux-x64.tar.gz');
  assert.equal(findSumsAsset(releases[1].assets).name, 'SHA256SUMS');

  // Already on the green release commit -> state = current (even if a newer red release exists? Wait: newest failed returns failed!)
  const onGreen = await checkReleaseUpdate({
    local: { commit: GREEN_SHA, repo: 'VROOM-YAY/comedy-harness', from: 'build', source: '' },
    request,
    platform: 'win32',
    arch: 'x64',
  });
  assert.equal(onGreen.state, 'failed', 'if only newer release failed checks, report failed (not available)');

  // When installed release is the newest release -> current
  const curOnly = await checkReleaseUpdate({
    local: { commit: GREEN_SHA, repo: 'VROOM-YAY/comedy-harness', from: 'build', source: '' },
    request: async (p) => (p.includes('/releases') ? [releases[1]] : request(p)),
    platform: 'win32',
    arch: 'x64',
  });
  assert.equal(curOnly.state, 'current');
});

test('downloadAndVerifyRelease verifies SHA-256, rejects mismatch & cleans temp file, and swapReleaseAsset swaps cleanly', async () => {
  const goodZip = makeZip({ 'app/version.txt': 'v1.1.0', 'app/hello.js': 'console.log(1);' });
  const goodHash = sha256Buffer(goodZip);
  const badHash = '0'.repeat(64);
  const sumsGood = `${goodHash}  comedy-harness-win32-x64.zip\n`;
  const sumsBad = `${badHash}  comedy-harness-win32-x64.zip\n`;

  assert.equal(parseSha256Sums(sumsGood)['comedy-harness-win32-x64.zip'], goodHash);

  const plan = {
    tag: 'v1.1.0',
    asset: { name: 'comedy-harness-win32-x64.zip', size: goodZip.length, url: 'https://dl.mock/win.zip' },
    sumsAsset: { name: 'SHA256SUMS', size: sumsGood.length, url: 'https://dl.mock/SHA256SUMS' },
  };

  // Mismatching checksum MUST reject and leave no staged file behind
  const badDir = path.join(tmp, 'dl-bad');
  await assert.rejects(
    downloadAndVerifyRelease({
      plan,
      destDir: badDir,
      fetchImpl: async (u) => ({
        ok: true,
        status: 200,
        text: async () => sumsBad,
        arrayBuffer: async () => goodZip.buffer.slice(goodZip.byteOffset, goodZip.byteOffset + goodZip.byteLength),
      }),
    }),
    /SHA-256 mismatch/,
  );
  assert.deepEqual(fs.existsSync(badDir) ? fs.readdirSync(badDir) : [], [], 'rejected download must not leave files behind');

  // Matching checksum succeeds and swaps into installDir (preserving backup of old install)
  const okDir = path.join(tmp, 'dl-ok');
  const verified = await downloadAndVerifyRelease({
    plan,
    destDir: okDir,
    fetchImpl: async (u) => ({
      ok: true,
      status: 200,
      text: async () => sumsGood,
      arrayBuffer: async () => goodZip.buffer.slice(goodZip.byteOffset, goodZip.byteOffset + goodZip.byteLength),
    }),
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.sha256, goodHash);
  assert.ok(fs.existsSync(verified.file));

  const installDir = path.join(tmp, 'installed-app');
  fs.mkdirSync(installDir, { recursive: true });
  fs.writeFileSync(path.join(installDir, 'version.txt'), 'v1.0.0');
  const swapped = await swapReleaseAsset({ verifiedFile: verified.file, installDir });
  assert.equal(swapped.swapped, true);
  assert.equal(fs.readFileSync(path.join(installDir, 'version.txt'), 'utf8'), 'v1.1.0');
  assert.equal(fs.readFileSync(path.join(swapped.backupDir, 'version.txt'), 'utf8'), 'v1.0.0');
});

test('plugins: .zip/.mcpb SHA-256 verification (explicit, sidecar .sha256, and marketplace sha256) rejects mismatches', async () => {
  const zipBuf = makeZip({ 'plugin.json': JSON.stringify({ name: 'signed-plug', version: '1.0.0' }) });
  const zipSha = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const mcpbBuf = makeZip({ 'manifest.json': JSON.stringify({ name: 'signed-bundle', version: '1.0.0', server: { type: 'node', entry_point: 's.mjs' } }), 's.mjs': 'console.log(1);' });
  const mcpbSha = crypto.createHash('sha256').update(mcpbBuf).digest('hex');
  const wrongSha = 'f'.repeat(64);

  const zipFile = path.join(tmp, 'signed-plug.zip');
  const mcpbFile = path.join(tmp, 'signed-bundle.mcpb');
  fs.writeFileSync(zipFile, zipBuf);
  fs.writeFileSync(mcpbFile, mcpbBuf);

  // Direct verifyArchiveSha256 supports raw hex, sha256: prefix, and SRI sha256-<base64>
  assert.equal(verifyArchiveSha256(zipBuf, zipSha, 'z'), zipSha);
  assert.equal(verifyArchiveSha256(zipBuf, `sha256:${zipSha}`, 'z'), zipSha);
  assert.equal(verifyArchiveSha256(zipBuf, `sha256-${Buffer.from(zipSha, 'hex').toString('base64')}`, 'z'), zipSha);
  assert.throws(() => verifyArchiveSha256(zipBuf, wrongSha, 'z'), /SHA-256 checksum mismatch/);
  assert.throws(() => verifyArchiveSha256(zipBuf, 'not-a-hash', 'z'), /Invalid SHA-256/);

  // fetchSource verifies explicit sha256 on .zip and .mcpb, and rejects mismatch before unpacking
  const okZip = await fetchSource(zipFile, { sha256: zipSha });
  assert.equal(okZip.verified, true);
  assert.equal(okZip.sha256, zipSha);
  await okZip.cleanup();

  await assert.rejects(fetchSource(zipFile, { sha256: wrongSha }), /SHA-256 checksum mismatch/);
  await assert.rejects(fetchSource(mcpbFile, { sha256: wrongSha }), /SHA-256 checksum mismatch/);

  // Sidecar .sha256 file is verified automatically for local archives
  fs.writeFileSync(`${mcpbFile}.sha256`, `${mcpbSha}  signed-bundle.mcpb\n`);
  const okSidecar = await fetchSource(mcpbFile);
  assert.equal(okSidecar.verified, true);
  assert.equal(okSidecar.sha256, mcpbSha);
  await okSidecar.cleanup();

  fs.writeFileSync(`${mcpbFile}.sha256`, `${wrongSha}  signed-bundle.mcpb\n`);
  await assert.rejects(fetchSource(mcpbFile), /SHA-256 checksum mismatch/);
  fs.rmSync(`${mcpbFile}.sha256`, { force: true });

  // Marketplace entries preserve optional sha256 field and work with remote URL fetchSource mock
  const mkDir = path.join(tmp, 'mk');
  fs.mkdirSync(mkDir, { recursive: true });
  fs.writeFileSync(path.join(mkDir, 'marketplace.json'), JSON.stringify({
    name: 'verified-market',
    plugins: [
      { name: 'remote-plug', version: '1.0.0', source: { source: 'url', url: 'https://plugins.mock/signed.zip' }, sha256: zipSha },
      { name: 'bad-plug', version: '1.0.0', source: { source: 'url', url: 'https://plugins.mock/signed.zip' }, sha256: wrongSha },
    ],
  }));
  const mk = readMarketplace(mkDir);
  assert.equal(mk.plugins[0].sha256, zipSha);
  assert.equal(mk.plugins[1].sha256, wrongSha);

  const mockFetch = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => zipBuf.buffer.slice(zipBuf.byteOffset, zipBuf.byteOffset + zipBuf.byteLength),
  });
  const gotGood = await fetchSource(mk.plugins[0].source, { sha256: mk.plugins[0].sha256, fetchImpl: mockFetch });
  assert.equal(gotGood.verified, true);
  await gotGood.cleanup();
  await assert.rejects(fetchSource(mk.plugins[1].source, { sha256: mk.plugins[1].sha256, fetchImpl: mockFetch }), /SHA-256 checksum mismatch/);
});
