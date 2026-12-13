// Unit checks for Step 39 standalone OS installers (scripts/installer/{common,windows,macos,linux}.mjs),
// GitHub Release asset selection / SHA256SUMS compatibility (lib/selfupdate.js), and build.yml wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  cleanVersion,
  debianVersion,
  resolveVersion,
  parseInstallerArgs,
} from '../installer/common.mjs';
import {
  setupFilename,
  renderSed,
  renderInstallCmd,
  renderInstallPs1,
  renderUninstallCmd,
} from '../installer/windows.mjs';
import {
  dmgFilename,
  inferMacArch,
  resolveAppBundlePath,
  buildHdiutilArgs,
  isTransientHdiutilError,
  runHdiutilWithRetry,
  resolveMacTargets,
  buildMacInstallers,
} from '../installer/macos.mjs';
import {
  APPIMAGE_NOTICE,
  debArchFor,
  debFilename,
  tarFilename,
  renderLauncher,
  renderDesktopFile,
  renderDebControl,
  renderDebPostinst,
  renderDebPostrm,
  renderUserInstallSh,
  renderUserUninstallSh,
  renderTarReadme,
  buildLinuxInstallers,
} from '../installer/linux.mjs';
import {
  parseSha256Sums,
  lookupSha256Sum,
  findSumsAsset,
  pickPlatformAsset,
  swapReleaseAsset,
  sha256Buffer,
} from '../../lib/selfupdate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function makeZip(files) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals = []; const centrals = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = zlib.deflateRawSync(raw);
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc32(raw), 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc32(raw), 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data); centrals.push(ch, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

const assertCRLFOnly = (text, label) => {
  assert.ok(text.includes('\r\n'), `${label} must use CRLF`);
  assert.equal((text.match(/(?<!\r)\n/g) || []).length, 0, `${label} must have no bare LF`);
};
const assertLFOnly = (text, label) => {
  assert.ok(text.includes('\n'), `${label} must use LF`);
  assert.ok(!text.includes('\r'), `${label} must have no CR characters`);
};
const assertASCII = (text, label) => {
  assert.ok(/^[\x00-\x7f]*$/.test(text), `${label} must be plain ASCII`);
};

test('installer common: argument parsing and version resolution', () => {
  const a = parseInstallerArgs(['--app', '/tmp/my app', '--out=/tmp/out', '--version', 'v2.3.4', '--arch=arm64', '--only', 'tar']);
  assert.equal(a.app, '/tmp/my app');
  assert.equal(a.out, '/tmp/out');
  assert.equal(a.version, 'v2.3.4');
  assert.equal(a.arch, 'arm64');
  assert.equal(a.only, 'tar');
  assert.equal(a.help, false);

  assert.equal(parseInstallerArgs(['--help']).help, true);
  assert.throws(() => parseInstallerArgs(['--app']), /Missing value/);
  assert.throws(() => parseInstallerArgs(['--bogus']), /Unknown argument/);

  assert.equal(cleanVersion('v1.2.3'), '1.2.3');
  assert.equal(debianVersion('v1.2.3-rc1'), '1.2.3-rc1');
  assert.equal(debianVersion('nightly'), '0.0.0+nightly');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-ver-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    assert.equal(resolveVersion({ root: tmp, env: {} }), '1.0.0');
    assert.equal(resolveVersion({ root: tmp, env: { GITHUB_REF_NAME: 'v1.4.2' } }), '1.4.2');
    assert.equal(resolveVersion({ root: tmp, versionOverride: 'v9.9.9', env: { GITHUB_REF_NAME: 'v1.4.2' } }), '9.9.9');
    fs.mkdirSync(path.join(tmp, 'build'));
    fs.writeFileSync(path.join(tmp, 'build', 'version.json'), JSON.stringify({ branch: 'v1.5.0', commit: 'a'.repeat(40) }));
    assert.equal(resolveVersion({ root: tmp, env: {} }), '1.5.0');
    fs.writeFileSync(path.join(tmp, 'build', 'version.json'), JSON.stringify({ version: '1.6.1', branch: 'main', commit: 'a'.repeat(40) }));
    assert.equal(resolveVersion({ root: tmp, env: {} }), '1.6.1');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Windows installer templates: .sed, install.cmd, install.ps1, uninstall.cmd', () => {
  assert.equal(setupFilename('1.2.3'), 'Comedy Harness Setup 1.2.3.exe');

  const sed = renderSed({
    stageDir: 'C:\\Temp\\stage dir',
    outPath: 'C:\\Out\\Comedy Harness Setup 1.2.3.exe',
    version: '1.2.3',
  });
  assertCRLFOnly(sed, 'setup.sed');
  assertASCII(sed, 'setup.sed');
  assert.match(sed, /Class=IEXPRESS/);
  assert.match(sed, /Compress=0/);
  assert.match(sed, /TargetName=C:\\Out\\Comedy Harness Setup 1\.2\.3\.exe/);
  assert.match(sed, /SourceFiles0=C:\\Temp\\stage dir\\/);
  assert.match(sed, /AppLaunched=cmd \/c \.\\install\.cmd/);
  assert.match(sed, /AdminQuietInstCmd=cmd \/c \.\\install\.cmd \/S/);
  assert.match(sed, /UserQuietInstCmd=cmd \/c \.\\install\.cmd \/S/);
  assert.match(sed, /^FinishMessage=\r$/m);
  assert.match(sed, /FILE0="app\.zip"/);
  assert.match(sed, /FILE1="install\.cmd"/);
  assert.match(sed, /FILE2="install\.ps1"/);

  const installCmd = renderInstallCmd();
  assertCRLFOnly(installCmd, 'install.cmd');
  assertASCII(installCmd, 'install.cmd');
  assert.match(installCmd, /install\.ps1" -- %\*/);

  const installPs1 = renderInstallPs1({ version: '1.2.3' });
  assertCRLFOnly(installPs1, 'install.ps1');
  assertASCII(installPs1, 'install.ps1');
  for (const flag of ['/S', '/D=', '/NAME=', '/DESKTOP', '/NODESKTOP', '/NOSHORTCUTS', '/NOREGISTRY']) {
    assert.ok(installPs1.includes(flag), `install.ps1 mentions ${flag}`);
  }
  for (const regVal of [
    'DisplayName', 'DisplayVersion', 'Publisher', 'DisplayIcon', 'InstallLocation',
    'UninstallString', 'QuietUninstallString', 'EstimatedSize', 'NoModify', 'NoRepair',
  ]) {
    assert.ok(installPs1.includes(`"${regVal}"`), `install.ps1 writes HKCU Uninstall value ${regVal}`);
  }
  assert.match(installPs1, /HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\$appName/);
  assert.match(installPs1, /New-ItemProperty/);
  assert.ok(!/taskkill\s+\/im/i.test(installPs1), 'install.ps1 must never kill by image name');
  assert.match(installPs1, /Get-RunningInDir/);
  assert.match(installPs1, /Stop-Process -Id \$p\.Id/);

  const uninstallCmd = renderUninstallCmd({ appName: 'Comedy Harness Test', useShortcuts: true, useRegistry: true });
  assertCRLFOnly(uninstallCmd, 'uninstall.cmd');
  assertASCII(uninstallCmd, 'uninstall.cmd');
  assert.match(uninstallCmd, /CH_UNINSTALL_TEMP=%TEMP%\\comedy-harness-uninstall-/);
  assert.match(uninstallCmd, /copy \/y "%~f0" "%CH_UNINSTALL_TEMP%"/);
  assert.match(uninstallCmd, /cd \/d "%TEMP%"/);
  assert.match(uninstallCmd, /del \/f \/q "%~f0"/);
  assert.match(uninstallCmd, /CH_APP_NAME=Comedy Harness Test/);
  assert.match(uninstallCmd, /if \(-not \$silent -and \(Test-Path -LiteralPath \$dataDir\)\)/);
  assert.ok(!/taskkill\s+\/im/i.test(uninstallCmd), 'uninstall.cmd must never kill by image name');
  assert.match(uninstallCmd, /Stop-Process -Id \$p\.Id/);
});

test('macOS installer helpers: filenames, hdiutil args, targets, and non-macOS stop message', () => {
  assert.equal(dmgFilename('1.0.0', 'x64'), 'Comedy Harness-1.0.0-x64.dmg');
  assert.equal(dmgFilename('1.0.0', 'arm64'), 'Comedy Harness-1.0.0-arm64.dmg');
  assert.equal(inferMacArch('/tmp/dist/Comedy Harness-darwin-arm64'), 'arm64');
  assert.equal(inferMacArch('/tmp/dist/Comedy Harness-darwin-x64/Comedy Harness.app'), 'x64');
  assert.ok(resolveAppBundlePath('/tmp/dist/Comedy Harness-darwin-x64').endsWith('Comedy Harness.app'));
  assert.ok(resolveAppBundlePath('/tmp/Comedy Harness.app').endsWith('Comedy Harness.app'));

  const hdiArgs = buildHdiutilArgs({ stageDir: '/tmp/stage', outPath: '/tmp/out.dmg' });
  assert.equal(hdiArgs[0], 'create');
  assert.ok(hdiArgs.includes('-volname') && hdiArgs.includes('Comedy Harness'));
  assert.ok(hdiArgs.includes('-format') && hdiArgs.includes('UDZO'));
  assert.ok(hdiArgs.includes('-ov'));

  const targets = resolveMacTargets({ root: '/repo', out: '/repo/dist', version: '1.2.0' });
  assert.deepEqual(targets.map((t) => t.arch), ['x64', 'arm64']);
  assert.ok(targets[0].outPath.endsWith('Comedy Harness-1.2.0-x64.dmg'));
  assert.ok(targets[1].outPath.endsWith('Comedy Harness-1.2.0-arm64.dmg'));

  const single = resolveMacTargets({ root: '/repo', app: '/custom/Comedy Harness-darwin-arm64', out: '/out', version: '1.2.0' });
  assert.equal(single.length, 1);
  assert.equal(single[0].arch, 'arm64');
  assert.ok(single[0].outPath.endsWith('Comedy Harness-1.2.0-arm64.dmg'));

  if (process.platform !== 'darwin') {
    assert.throws(() => buildMacInstallers(), /hdiutil.*only available on macOS/i);
  }

  // Transient hdiutil "Resource busy" errors retry with backoff; non-transient errors fail immediately
  assert.equal(isTransientHdiutilError({ stderr: 'hdiutil: create failed - Resource busy' }), true);
  assert.equal(isTransientHdiutilError({ message: 'No space left on device' }), false);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-hdi-'));
  try {
    const partialDmg = path.join(tmp, 'out.dmg');
    const sleeps = [];
    let calls = 0;
    const res = runHdiutilWithRetry(['create', partialDmg], {
      outPath: partialDmg,
      maxAttempts: 4,
      baseDelayMs: 1000,
      sleepImpl: (ms) => sleeps.push(ms),
      logImpl: () => {},
      outImpl: () => {},
      errImpl: () => {},
      execImpl: () => {
        calls++;
        if (calls < 3) {
          fs.writeFileSync(partialDmg, 'partial');
          throw Object.assign(new Error('Command failed'), { stderr: 'hdiutil: create failed - Resource busy\n' });
        }
        return 'created: out.dmg\n';
      },
    });
    assert.equal(calls, 3);
    assert.equal(res.attempts, 3);
    assert.deepEqual(sleeps, [1000, 2000]);
    assert.equal(fs.existsSync(partialDmg), false, 'partial dmg removed before retry');

    let nonTransientCalls = 0;
    assert.throws(() => runHdiutilWithRetry(['create'], {
      maxAttempts: 4,
      sleepImpl: () => {},
      logImpl: () => {},
      outImpl: () => {},
      errImpl: () => {},
      execImpl: () => {
        nonTransientCalls++;
        throw Object.assign(new Error('Invalid option'), { stderr: 'hdiutil: unknown option\n' });
      },
    }), /Invalid option/);
    assert.equal(nonTransientCalls, 1, 'non-transient error fails fast without retrying');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Linux installer templates: launcher, .desktop, control, postinst, user install/uninstall.sh, AppImage notice', () => {
  assert.equal(debArchFor('x64'), 'amd64');
  assert.equal(debArchFor('arm64'), 'arm64');
  assert.equal(debFilename('1.0.0', 'x64'), 'comedy-harness_1.0.0_amd64.deb');
  assert.equal(tarFilename('1.0.0', 'x64'), 'comedy-harness-1.0.0-linux-x64.tar.gz');

  const launcher = renderLauncher();
  assertLFOnly(launcher, 'launcher');
  assert.match(launcher, /^#!\/bin\/sh\n/);
  assert.match(launcher, /ulimit -Sc 0/);
  assert.match(launcher, /ulimit -Hc 0 2>\/dev\/null/);
  assert.match(launcher, /exec "\/opt\/comedy-harness\/comedy-harness" "\$@"/);

  const desktop = renderDesktopFile();
  assertLFOnly(desktop, '.desktop');
  assert.match(desktop, /\[Desktop Entry\]/);
  assert.match(desktop, /Name=Comedy Harness/);
  assert.match(desktop, /Exec=\/usr\/bin\/comedy-harness %U/);
  assert.match(desktop, /Icon=comedy-harness/);
  assert.match(desktop, /MimeType=x-scheme-handler\/comedy;/);

  const control = renderDebControl({ version: '1.2.0', arch: 'x64', installedSizeKb: 250000 });
  assertLFOnly(control, 'DEBIAN/control');
  assert.ok(control.endsWith('\n'), 'DEBIAN/control must end with a newline');
  assert.match(control, /^Package: comedy-harness$/m);
  assert.match(control, /^Version: 1\.2\.0$/m);
  assert.match(control, /^Architecture: amd64$/m);
  assert.match(control, /^Installed-Size: 250000$/m);
  assert.match(control, /^Depends: .*libgtk-3-0t64 \| libgtk-3-0.*libnss3.*libsecret-1-0.*libasound2t64 \| libasound2/m);

  const postinst = renderDebPostinst();
  assertLFOnly(postinst, 'DEBIAN/postinst');
  assert.match(postinst, /^#!\/bin\/sh\nset -e\n/);
  assert.match(postinst, /chown root:root \/opt\/comedy-harness\/chrome-sandbox/);
  assert.match(postinst, /chmod 4755 \/opt\/comedy-harness\/chrome-sandbox/);

  const postrm = renderDebPostrm();
  assertLFOnly(postrm, 'DEBIAN/postrm');
  assert.match(postrm, /^#!\/bin\/sh\nset -e\n/);

  const installSh = renderUserInstallSh({ version: '1.2.0' });
  assertLFOnly(installSh, 'install.sh');
  assert.match(installSh, /INSTALL_DIR="\$\{PREFIX\}\/opt\/comedy-harness"/);
  assert.match(installSh, /BIN_DIR="\$\{PREFIX\}\/bin"/);
  assert.match(installSh, /ulimit -Sc 0/);
  assert.match(installSh, /ulimit -Hc 0 2>\/dev\/null/);
  assert.match(installSh, /chrome-sandbox/);
  assert.match(installSh, /Ubuntu 24\.04/);
  assert.match(installSh, /\/proc\/\[0-9\]\*/);
  assert.ok(!/\b(killall|pkill)\b/.test(installSh), 'install.sh must not kill by image name');

  const uninstallSh = renderUserUninstallSh();
  assertLFOnly(uninstallSh, 'uninstall.sh');
  assert.match(uninstallSh, /USER_DATA_DIR="\$\{CONFIG_HOME\}\/Comedy Harness"/);
  assert.match(uninstallSh, /if \[ "\$SILENT" -eq 0 \]/);
  assert.ok(!/\b(killall|pkill)\b/.test(uninstallSh), 'uninstall.sh must not kill by image name');

  const tarReadme = renderTarReadme({ version: '1.2.0' });
  assertLFOnly(tarReadme, 'README.txt');
  assert.match(tarReadme, /chrome-sandbox without root/);

  assert.match(APPIMAGE_NOTICE, /AppImage.*appimagetool/i);
  if (process.platform !== 'linux') {
    assert.throws(() => buildLinuxInstallers(), /dpkg-deb.*AppImage/is);
  }
});

test('selfupdate compatibility: SHA256SUMS format, portable zip preference over installers, and preserving uninstaller on swap', async () => {
  const filenames = [
    'Comedy Harness-win32-x64.zip',
    'Comedy Harness Setup 1.0.0.exe',
    'Comedy Harness-linux-x64.zip',
    'comedy-harness_1.0.0_amd64.deb',
    'comedy-harness-1.0.0-linux-x64.tar.gz',
    'Comedy Harness-darwin-x64.zip',
    'Comedy Harness-darwin-arm64.zip',
    'Comedy Harness-1.0.0-x64.dmg',
    'Comedy Harness-1.0.0-arm64.dmg',
  ];
  // Build SHA256SUMS in the exact format build.yml's release job writes.
  const hashes = {};
  const lines = filenames.map((name) => {
    const h = sha256Buffer(Buffer.from(`payload:${name}`));
    hashes[name] = h;
    return `${h}  ${name}`;
  });
  const sumsText = `${lines.join('\n')}\n`;
  const parsed = parseSha256Sums(sumsText);

  for (const name of filenames) {
    assert.equal(lookupSha256Sum(parsed, name), hashes[name], `exact lookup for ${name}`);
    // GitHub Releases replaces spaces with dots in asset.name
    const ghSanitized = name.replace(/\s+/g, '.');
    assert.equal(lookupSha256Sum(parsed, ghSanitized), hashes[name], `GitHub dot-sanitized lookup for ${ghSanitized}`);
  }

  // Test asset picking in reverse order (installers listed BEFORE zips) to verify zips always win.
  const assets = [...filenames].reverse().map((name) => ({ name })).concat([{ name: 'SHA256SUMS' }]);
  assert.equal(findSumsAsset(assets)?.name, 'SHA256SUMS');
  assert.equal(pickPlatformAsset(assets, { platform: 'win32', arch: 'x64' })?.name, 'Comedy Harness-win32-x64.zip');
  assert.equal(pickPlatformAsset(assets, { platform: 'linux', arch: 'x64' })?.name, 'Comedy Harness-linux-x64.zip');
  assert.equal(pickPlatformAsset(assets, { platform: 'darwin', arch: 'x64' })?.name, 'Comedy Harness-darwin-x64.zip');
  assert.equal(pickPlatformAsset(assets, { platform: 'darwin', arch: 'arm64' })?.name, 'Comedy Harness-darwin-arm64.zip');

  // Same check with GitHub-sanitized asset names (spaces -> dots)
  const ghAssets = [...filenames].reverse().map((name) => ({ name: name.replace(/\s+/g, '.') })).concat([{ name: 'SHA256SUMS' }]);
  assert.equal(pickPlatformAsset(ghAssets, { platform: 'win32', arch: 'x64' })?.name, 'Comedy.Harness-win32-x64.zip');
  assert.equal(pickPlatformAsset(ghAssets, { platform: 'linux', arch: 'x64' })?.name, 'Comedy.Harness-linux-x64.zip');
  assert.equal(pickPlatformAsset(ghAssets, { platform: 'darwin', arch: 'x64' })?.name, 'Comedy.Harness-darwin-x64.zip');
  assert.equal(pickPlatformAsset(ghAssets, { platform: 'darwin', arch: 'arm64' })?.name, 'Comedy.Harness-darwin-arm64.zip');

  // swapReleaseAsset preserves uninstall.cmd / uninstall.sh when updating an installer-managed folder
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-swap-keep-'));
  try {
    const installDir = path.join(tmp, 'Comedy Harness');
    fs.mkdirSync(installDir, { recursive: true });
    fs.writeFileSync(path.join(installDir, 'version.txt'), '1.0.0');
    fs.writeFileSync(path.join(installDir, 'uninstall.cmd'), '@echo off\r\nrem keeper\r\n');
    const zipPath = path.join(tmp, 'Comedy Harness-win32-x64.zip');
    fs.writeFileSync(zipPath, makeZip({ 'version.txt': '1.1.0', 'Comedy Harness.exe': 'bin' }));
    const res = await swapReleaseAsset({ verifiedFile: zipPath, installDir });
    assert.equal(res.swapped, true);
    assert.equal(fs.readFileSync(path.join(installDir, 'version.txt'), 'utf8'), '1.1.0');
    assert.match(fs.readFileSync(path.join(installDir, 'uninstall.cmd'), 'utf8'), /rem keeper/, 'uninstall.cmd must survive self-update swap');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CI workflow build.yml wires tag/manual-only installers, keeps portable zips, and generates SHA256SUMS', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build.yml'), 'utf8');
  assert.match(yml, /run: npm run installer\b/);
  assert.match(yml, /run: npm run installer:linux\b/);
  assert.match(yml, /run: npm run installer:mac\b/);
  assert.match(yml, /dist\/Comedy Harness-win32-x64\.zip/);
  assert.match(yml, /dist\/Comedy Harness Setup \*\.exe/);
  assert.match(yml, /dist\/Comedy Harness-linux-x64\.zip/);
  assert.match(yml, /dist\/comedy-harness_\*\.deb/);
  assert.match(yml, /dist\/comedy-harness-\*-linux-\*\.tar\.gz/);
  assert.match(yml, /dist\/\*\.dmg/);
  assert.match(yml, /Generate SHA256SUMS/);
  assert.match(yml, /setups\/SHA256SUMS/);
  // Every installer build step must be gated by the tag/manual condition
  const buildSteps = yml.match(/- name: Build (Windows|Linux|macOS) installer[\s\S]*?run: npm run installer[^\r\n]*/g) || [];
  assert.equal(buildSteps.length, 3);
  for (const step of buildSteps) {
    assert.match(step, /if: startsWith\(github\.ref, 'refs\/tags\/v'\) \|\| github\.event_name == 'workflow_dispatch'/);
  }
});
