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
  assert.equal(setupFilename('1.2.3'), 'comedy-harness-1.2.3-windows-x64.exe');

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
  assert.equal(dmgFilename('1.0.0', 'x64'), 'comedy-harness-1.0.0-macos-x64.dmg');
  assert.equal(dmgFilename('1.0.0', 'arm64'), 'comedy-harness-1.0.0-macos-arm64.dmg');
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
  assert.ok(targets[0].outPath.endsWith('comedy-harness-1.2.0-macos-x64.dmg'));
  assert.ok(targets[1].outPath.endsWith('comedy-harness-1.2.0-macos-arm64.dmg'));

  const single = resolveMacTargets({ root: '/repo', app: '/custom/Comedy Harness-darwin-arm64', out: '/out', version: '1.2.0' });
  assert.equal(single.length, 1);
  assert.equal(single[0].arch, 'arm64');
  assert.ok(single[0].outPath.endsWith('comedy-harness-1.2.0-macos-arm64.dmg'));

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
  assert.equal(debFilename('1.0.0', 'x64'), 'comedy-harness-1.0.0-linux-x64.deb');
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
  assert.match(yml, /dist\/comedy-harness-\$env:COMEDY_VERSION-windows-x64\.zip/);
  assert.match(yml, /dist\/comedy-harness-\*\.exe/);
  assert.match(yml, /comedy-harness-\$COMEDY_VERSION-linux-x64\.zip/);
  assert.match(yml, /dist\/comedy-harness-\*\.deb/);
  assert.match(yml, /dist\/comedy-harness-\*\.tar\.gz/);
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

// ---------------------------------------------------------------- the setups with the app's icon (2026-12-18)
test('the Windows setup program: its source, its texts in every language, and a setup file it can read back', async () => {
  const win = await import('../installer/windows.mjs');
  assert.equal(win.numericVersion('1.0.24'), '1.0.24.0');
  assert.equal(win.numericVersion('v2.3'), '2.3.0.0');
  assert.equal(win.csString('a"b\\c…'), '"a\\"b\\\\c\\u2026"');
  const texts = win.setupTexts(ROOT);
  assert.deepEqual(Object.keys(texts).sort(), ['de', 'en', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'ru', 'zh-CN']);
  assert.deepEqual(texts.en, win.SETUP_TEXTS);
  for (const [code, list] of Object.entries(texts)) {
    assert.equal(list.length, win.SETUP_TEXTS.length);
    if (code !== 'en') list.forEach((s, i) => assert.notEqual(s, win.SETUP_TEXTS[i], `${code} has its own words for "${win.SETUP_TEXTS[i]}"`));
  }
  const src = win.renderSetupSource({ version: '1.0.24', texts });
  assert.ok(/^[\x00-\x7f]*$/.test(src), 'plain ASCII: every other letter is written as \\uXXXX');
  assert.match(src, /\[assembly: AssemblyTitle\("Comedy Harness Setup"\)\]/);
  assert.match(src, /\[assembly: AssemblyFileVersion\("1\.0\.24\.0"\)\]/);
  assert.match(src, /psi\.EnvironmentVariables\["CH_SETUP_EXE"\] = self;/);
  assert.match(src, /"--setup" \+ \(silent \? " --silent" : ""\)/);
  assert.match(src, /if \(!dest\.StartsWith\(root, StringComparison\.OrdinalIgnoreCase\)\) throw/, 'never unpacks outside its folder');
  assert.ok(!/powershell|\.ps1|cmd\.exe/i.test(src), 'no script and no shell');
  // Windows' own compiler knows C# 5 only (an auto-fix's $"…{x}" broke the build): no interpolation, no ?., no =>-bodied members.
  const code = src.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/\$"|\$@"|@\$"/.test(src), 'no $"…" strings');
  assert.ok(!/\?\.[A-Za-z]|\?\[/.test(code), 'no ?. or ?[');
  assert.ok(!/^\s*(?:(?:public|private|protected|internal|static|override|sealed)\s+)*[\w<>[\]]+\s+\w+\([^)]*\)\s*=>/m.test(code), 'no => method bodies');
  assert.ok(!/\bnameof\(/.test(code), 'no nameof');
  for (const list of Object.values(texts)) assert.ok(src.includes(list.map(win.csString).join(', ')));
  const man = win.renderSetupManifest({ version: '1.0.24' });
  assert.match(man, /requestedExecutionLevel level="asInvoker"/);
  assert.match(man, /<dpiAware[^>]*>true<\/dpiAware>/);
  // The app's zip after the program, read back.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-payload-'));
  try {
    fs.writeFileSync(path.join(tmp, 'program.exe'), 'MZ program');
    fs.writeFileSync(path.join(tmp, 'app.zip'), 'PK the app');
    win.appendPayload(path.join(tmp, 'program.exe'), path.join(tmp, 'app.zip'), path.join(tmp, 'setup.exe'));
    const at = win.readPayload(path.join(tmp, 'setup.exe'));
    assert.deepEqual(at, { start: 10, size: 10 });
    assert.equal(fs.readFileSync(path.join(tmp, 'setup.exe')).subarray(at.start, at.start + at.size).toString(), 'PK the app');
    assert.equal(win.readPayload(path.join(tmp, 'program.exe')), null);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  // The build makes the program and puts the app after it: no IExpress, no install.ps1 in the setup.
  const build = fs.readFileSync(path.join(ROOT, 'scripts', 'installer', 'windows.mjs'), 'utf8');
  const body = build.slice(build.indexOf('export function buildWindowsInstaller('), build.indexOf('function main()'));
  assert.match(body, /compileSetupProgram\(/);
  assert.match(body, /appendPayload\(program, zipPath, outPath\)/);
  assert.ok(!/iexpress|renderInstallPs1|renderSed|install\.cmd/i.test(body));
});

test('the setup program unpacks the app, starts its setup window with what it needs, and leaves nothing behind', { skip: process.platform !== 'win32' && 'it is a Windows program', timeout: 120000 }, async () => {
  const win = await import('../installer/windows.mjs');
  const { execFileSync, spawnSync } = await import('node:child_process');
  const csc = win.findCsc();
  if (!csc) return; // no .NET Framework 4 here
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-setupexe-'));
  try {
    // A stand-in for the app: it writes down how it was started and ends with 7.
    fs.mkdirSync(path.join(tmp, 'app', 'resources'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'fake.cs'), 'using System; using System.IO; static class P { static int Main(string[] a) { File.WriteAllText(Environment.GetEnvironmentVariable("CH_TEST_OUT"), string.Join("|", a) + "\\n" + Environment.GetEnvironmentVariable("CH_SETUP_EXE") + "\\n" + AppDomain.CurrentDomain.BaseDirectory); return 7; } }');
    execFileSync(csc, ['/nologo', `/out:${path.join(tmp, 'app', 'Comedy Harness.exe')}`, path.join(tmp, 'fake.cs')], { stdio: 'ignore' });
    fs.writeFileSync(path.join(tmp, 'app', 'resources', 'app.asar'), 'asar');
    const ps = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:CH_A, $env:CH_Z)'], { env: { ...process.env, CH_A: path.join(tmp, 'app'), CH_Z: path.join(tmp, 'app.zip') }, windowsHide: true });
    assert.equal(ps.status, 0);
    fs.mkdirSync(path.join(tmp, 'stage'));
    const program = win.compileSetupProgram({ stageDir: path.join(tmp, 'stage'), version: '1.0.24', root: ROOT, csc });
    const setup = path.join(tmp, 'Comedy Harness Setup 1.0.24.exe');
    win.appendPayload(program, path.join(tmp, 'app.zip'), setup);
    const temp = path.join(tmp, 'temp'); fs.mkdirSync(temp);
    const out = path.join(tmp, 'out.txt');
    const r = spawnSync(setup, ['/S', '/D=C:\\Some Folder\\x', '/NODESKTOP'], { env: { ...process.env, CH_TEST_OUT: out, TEMP: temp, TMP: temp }, timeout: 60000 });
    assert.equal(r.status, 7, 'the app\'s exit code comes back');
    const [args, exe, from] = fs.readFileSync(out, 'utf8').split('\n');
    assert.equal(args, '--setup|--silent|--dir=C:\\Some Folder\\x|--desktop=0');
    assert.equal(exe, setup, 'the setup window knows the setup file');
    // (Compared as real paths: GitHub's machines name the temp folder in its short 8.3 form, RUNNER~1.)
    const real = (p) => fs.realpathSync.native(p).toLowerCase();
    assert.ok(/comedy-harness-setup-[0-9a-f]{8}[\\/]?$/.test(from), from);
    assert.equal(real(path.dirname(from.replace(/[\\/]+$/, ''))), real(temp), 'unpacked inside the temp folder it was given');
    assert.deepEqual(fs.readdirSync(temp), [], 'its temporary folder is gone again');
    // The file carries the app's version (and, with /win32icon, its icon).
    const info = spawnSync('powershell.exe', ['-NoProfile', '-Command', '$v = (Get-Item -LiteralPath $env:CH_S).VersionInfo; "$($v.FileDescription)|$($v.ProductName)|$($v.FileVersion)"'], { env: { ...process.env, CH_S: setup }, encoding: 'utf8', windowsHide: true });
    assert.equal(info.stdout.trim(), 'Comedy Harness Setup|Comedy Harness|1.0.24.0');
    // A setup file without its app says so instead of starting anything.
    const broken = path.join(tmp, 'broken.exe'); fs.copyFileSync(program, broken);
    assert.equal(spawnSync(broken, ['/S'], { env: { ...process.env, CH_TEST_OUT: out, TEMP: temp, TMP: temp }, timeout: 60000 }).status, 1);
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
});

test('the Mac app and its disk image get the app\'s icon', async () => {
  const { readIcns, makeIcns, ICNS_TYPES } = await import('../installer/icns.mjs');
  const icns = readIcns(fs.readFileSync(path.join(ROOT, 'build', 'icon.icns')));
  assert.ok(icns, 'build/icon.icns is an .icns file');
  assert.deepEqual(icns.map((e) => [e.type, e.size]), ICNS_TYPES, 'every size, each a PNG of that size');
  const made = readIcns(makeIcns((s) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(s, 16); return b; }));
  assert.deepEqual(made.map((e) => e.size), ICNS_TYPES.map(([, s]) => s));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.scripts['package:mac'], /--icon=build\/icon\.icns/, 'electron-packager skips a .png for a Mac app');
  const mac = await import('../installer/macos.mjs');
  const steps = mac.iconDmgSteps({ stageDir: '/s', rwPath: '/w/rw.dmg', mountDir: '/w/mnt', outPath: '/o/x.dmg' });
  assert.equal(steps.create.at(-1), path.resolve('/w/rw.dmg'), 'a writable image first');
  assert.ok(steps.create.includes('UDRW') && steps.create.includes('HFS+'));
  assert.ok(steps.attach.includes('-nobrowse') && steps.attach.includes(path.resolve('/w/mnt')));
  assert.deepEqual(steps.convert.slice(1, 5), [path.resolve('/w/rw.dmg'), '-format', 'UDZO', '-imagekey']);
  assert.equal(mac.CUSTOM_ICON_FINDERINFO.length, 64);
  assert.equal(mac.CUSTOM_ICON_FINDERINFO.slice(16, 20), '0400', 'the "has custom icon" flag');
  assert.equal(mac.VOLUME_ICON, '.VolumeIcon.icns');
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'installer', 'macos.mjs'), 'utf8');
  assert.match(src, /buildIconDmg\(\{ stageDir, outPath: t\.outPath, icon: path\.join\(root, 'build', 'icon\.icns'\) \}\)/);
  assert.match(src, /making it without/, 'a failed icon step never stops a release');
});

test('Linux: the archive has a Comedy Harness Setup to double-click, and the .deb tells the software installer its name and icon', async () => {
  const linux = await import('../installer/linux.mjs');
  assert.equal(linux.SETUP_LINK, 'Comedy Harness Setup');
  const meta = linux.renderMetainfo({ version: '1.0.24', date: new Date('2026-12-18T00:00:00Z') });
  assert.match(meta, /<component type="desktop-application">/);
  assert.match(meta, /<launchable type="desktop-id">comedy-harness\.desktop<\/launchable>/);
  assert.match(meta, /<icon type="stock">comedy-harness<\/icon>/);
  assert.match(meta, /<release version="1\.0\.24" date="2026-12-18"\/>/);
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'installer', 'linux.mjs'), 'utf8');
  assert.match(src, /fs\.symlinkSync\(path\.join\('app', LINUX_BIN\), path\.join\(rootFolder, SETUP_LINK\)\)/);
  assert.match(src, /usr', 'share', 'metainfo'/);
  assert.match(linux.renderTarReadme({ version: '1.0.24' }), /Double-click "Comedy Harness Setup"/);
  // The app started from inside the archive opens the setup window, with the archive's install.sh.
  const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
  assert.match(main, /path\.basename\(path\.dirname\(process\.execPath\)\) === 'app'/);
  assert.match(main, /path\.resolve\(path\.dirname\(process\.execPath\), '\.\.', 'install\.sh'\)/);
  assert.match(main, /if \(fromArchive\) process\.env\.CH_SETUP_SH \|\|= archiveSh;/);
  assert.match(main, /firstFromDisk \|\| fromArchive \? 'setup' : ''/);
});

test('every Windows build tries its setup for real: a quiet install, then the quiet uninstall', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build.yml'), 'utf8').replace(/\r\n/g, '\n');
  const step = yml.slice(yml.indexOf('- name: Try the Windows setup'), yml.indexOf('- name: List what was built', yml.indexOf('- name: Try the Windows setup')));
  assert.ok(step.length > 100, 'the step is there, before the list of what was built');
  assert.match(step, /Copy-Item \(Get-Item "dist\/comedy-harness-\*-windows-x64\.exe"\)\.FullName \$setup/, 'a copy: the uninstall deletes the file it was installed from');
  assert.match(step, /-ArgumentList '\/S', "`"\/D=\$dir`""/);
  assert.match(step, /\$entry\.DisplayVersion -ne \$env:COMEDY_VERSION/);
  assert.match(step, /-ArgumentList '--uninstall', '--silent'/);
  assert.match(step, /if \(Test-Path \$key\) \{ throw/);
});

test('the setup program starts the app without a terminal of its own (a console program started from it got one)', async () => {
  const { renderSetupSource } = await import('../installer/windows.mjs');
  const cs = renderSetupSource({ version: '1.2.3', texts: { en: ['a', 'b', 'c', 'd'] } }).replace(/\r\n/g, '\n');
  assert.match(cs, /psi\.UseShellExecute = false;\n\s*psi\.CreateNoWindow = true;/);
});
