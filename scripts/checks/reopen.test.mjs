// Checks for automatic reopen after self-update across Windows, macOS, and Linux:
//   - update.bat guard byte offsets, CRLF endings, 20s close wait, success relaunch, and failure reopen before pause;
//   - pure script generators (lib/reopen.js) with awkward paths (spaces, &, %, ', accents);
//   - install eligibility (writable packaged install vs .deb in /opt, read-only, AppImage, source run);
//   - real Windows helper execution in a temp folder with a stand-in .cmd app (success, rollback, slow-closing pid).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  shSingle,
  psSingle,
  detectReleaseApplyTarget,
  renderWindowsApplyCmd,
  renderWindowsApplyPs1,
  renderUnixApplySh,
  renderUnixSourceUpdateSh,
  launchReleaseApplyHelper,
  startUpdate,
  sha256Buffer,
} from '../../lib/selfupdate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-reopen-'));
// The real update helpers run here with no window (a real update shows its steps in "Comedy Harness - Update").
process.env.COMEDY_UPDATE_WINDOW = 'hidden';
test.after(() => {
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 25, retryDelay: 250 }); } catch { /* Windows handle release */ }
});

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
  for (const [i, [name, text]] of Object.entries(files).entries()) {
    const raw = Buffer.from(text);
    const deflate = i % 2 === 1;
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8);
    lh.writeUInt32LE(crc32(raw), 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(deflate ? 8 : 0, 10);
    ch.writeUInt32LE(crc32(raw), 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data); centrals.push(ch, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

// Waits for what the file says, not for the file: cmd makes it a moment before it writes into it.
async function waitForFile(file, timeoutMs = 15000, says = /\S/) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { /* not there yet, or being written */ }
    if (says.test(text)) return text;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${file}`);
}

test('update.bat keeps exact legacy guard byte offsets, CRLF endings, 20s close wait, and failure reopen before pause', () => {
  // Git keeps it with LF and writes CRLF on Windows only, where it runs: elsewhere it is read as Windows gets it.
  const file = fs.readFileSync(path.join(ROOT, 'update.bat'));
  const raw = process.platform === 'win32' ? file : Buffer.from(file.toString('latin1').replace(/\r?\n/g, '\r\n'), 'latin1');
  const text = raw.toString('utf8');
  assert.ok(text.includes('\r\n'), 'update.bat uses CRLF');
  assert.equal((text.match(/(?<!\r)\n/g) || []).length, 0, 'update.bat has no bare LF');

  // Exact byte offsets for both CRLF (working copy on Windows) and LF (Git tree).
  const g1Rem = 'rem ................................';
  const g1If = 'if "%N%"=="1" if defined PULL if not defined CH_UPDATE_COPY goto :legacy';
  const g2Rem = 'rem ...................................................';
  const g2If = 'if "%N%"=="1" if defined PULL if not defined CH_UPDATE_COPY exit /b %errorlevel%';
  assert.equal(raw.indexOf(g1Rem), 1444);
  assert.equal(raw.indexOf(g1If), 1482);
  assert.equal(raw.indexOf(g2Rem), 2913);
  assert.equal(raw.indexOf(g2If), 2970);

  const lf = Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8');
  assert.equal(lf.indexOf(g1Rem), 1403);
  assert.equal(lf.indexOf(g1If), 1440);
  assert.equal(lf.indexOf(g2Rem), 2832);
  assert.equal(lf.indexOf(g2If), 2888);

  // Keeps the :pull ... :fail structure expected by selfupdate.test.mjs.
  assert.ok(/\r?\n(:pull\r?\n[\s\S]*?)\r?\n:fail/.test(text));

  // Waits up to 20s for the running app before forcing close, and waits for closure before relaunch.
  assert.match(text, /call :close_app/);
  assert.match(text, /:close_app[\s\S]*for \/l %%I in \(1,1,20\)[\s\S]*taskkill \/f \/im "Comedy Harness\.exe"/);
  assert.match(text, /call :wait_closed/);

  // Success relaunch resolves CH_UPDATE_SRC / %~dp0 and clears CH_UPDATE_* in :launch_app.
  const doneBlock = /if not defined RELAUNCH goto :done_pause[\s\S]*?:done_pause/.exec(text)?.[0] || '';
  assert.match(doneBlock, /if defined CH_UPDATE_SRC set "SRC_DIR=%CH_UPDATE_SRC%"/);
  assert.match(doneBlock, /call :wait_closed/);
  assert.match(doneBlock, /call :launch_app "%APP_EXE%"/);
  assert.match(text, /:launch_app[\s\S]*set "CH_UPDATE_TAG="[\s\S]*start "" \/d "%APP_DIR%" "%TARGET%"/);

  // Failure path reopens the previous exe when still present, says so, and does it BEFORE pause.
  const failBlock = /\r\n:fail\r\n([\s\S]*?)\r\n:close_app/.exec(text)?.[1] || '';
  assert.match(failBlock, /if defined RELAUNCH set "REOPEN=1"/);
  assert.match(failBlock, /if defined CH_UPDATE_CLOSED set "REOPEN=1"/);
  assert.match(failBlock, /if defined CH_UPDATE_SRC set "SRC_DIR=%CH_UPDATE_SRC%"/);
  assert.match(failBlock, /Reopening the previous Comedy Harness app\.\.\./);
  assert.ok(failBlock.indexOf('call :launch_app "%APP_EXE%"') < failBlock.indexOf('\r\n:fail_pause\r\n'), 'reopen runs before pause');
});

test('quoting and script texts for Windows, macOS, and Linux handle spaces, &, %, quotes, and accents', () => {
  assert.equal(shSingle("a & 100% 'José'"), `'a & 100% '\\''José'\\'''`);
  assert.equal(psSingle("a & 100% 'José'"), `'a & 100% ''José'''`);

  const winDir = "C:\\Users\\José & 100% 'Test'\\App";
  const winZip = "C:\\Users\\José & 100% 'Test'\\Data\\updates\\v1.2.0\\Comedy Harness-win32-x64.zip";
  const winLog = "C:\\Users\\José & 100% 'Test'\\Data\\updates\\v1.2.0\\apply.log";
  const winCmd = renderWindowsApplyCmd({ ps1Name: 'apply-update.ps1' });
  assert.ok(winCmd.includes('\r\n') && !/(?<!\r)\n/.test(winCmd), 'apply .cmd is CRLF');
  assert.match(winCmd, /cd \/d "%~dp0"/);
  assert.match(winCmd, /-File "%~dp0apply-update\.ps1"/);
  assert.match(winCmd, /cd \/d "%TEMP%"/);

  const winPs1 = renderWindowsApplyPs1({
    verifiedFile: winZip,
    installDir: winDir,
    launchPath: `${winDir}\\Comedy Harness.exe`,
    pid: 4242,
    logFile: winLog,
    assetKind: 'zip',
  });
  assert.ok(winPs1.includes('\r\n') && !/(?<!\r)\n/.test(winPs1), 'apply .ps1 is CRLF');
  assert.ok(winPs1.includes(psSingle(winDir)));
  assert.ok(winPs1.includes(psSingle(winZip)));
  assert.match(winPs1, /\$AppPid = 4242/);
  assert.match(winPs1, /Get-RunningInDir/);
  assert.match(winPs1, /uninstall\.cmd/);
  assert.match(winPs1, /Move-WithRetry \$bakDir \$absInstall/);
  assert.match(winPs1, /Launch-App/);

  const winSetupPs1 = renderWindowsApplyPs1({
    verifiedFile: "C:\\Users\\José & 100% 'Test'\\Setup 1.2.0.exe",
    installDir: winDir,
    pid: 5151,
    assetKind: 'win-installer',
  });
  assert.match(winSetupPs1, /COMEDY_INSTALL_SILENT = "1"/);
  assert.match(winSetupPs1, /COMEDY_INSTALL_DIR = \$absInstall/);
  assert.match(winSetupPs1, /-ArgumentList "\/Q" -Wait -PassThru/);

  const macApp = "/Users/José & 100% 'Test'/Applications/Comedy Harness.app";
  const macZip = "/Users/José & 100% 'Test'/Library/Application Support/Comedy Harness/updates/v1.2.0/mac.zip";
  const macSh = renderUnixApplySh({
    platform: 'darwin',
    verifiedFile: macZip,
    installDir: macApp,
    launchPath: macApp,
    pid: 777,
    logFile: "/Users/José & 100% 'Test'/logs/apply.log",
    assetKind: 'zip',
  });
  assert.ok(!macSh.includes('\r'), 'macOS .sh uses LF only');
  assert.ok(macSh.includes(`INSTALL_DIR=${shSingle(macApp)}`));
  assert.ok(macSh.includes(`VERIFIED_FILE=${shSingle(macZip)}`));
  assert.match(macSh, /ditto -x -k/);
  assert.match(macSh, /open "\$LAUNCH_PATH"/);
  assert.match(macSh, /kill -TERM "\$APP_PID"/);
  assert.ok(macSh.indexOf('kill -TERM') < macSh.indexOf('kill -KILL'), 'graceful TERM before KILL');

  const linuxDir = "/home/josé & 100% 'test'/.local/opt/comedy-harness";
  const linuxSh = renderUnixApplySh({
    platform: 'linux',
    verifiedFile: "/home/josé & 100% 'test'/comedy.tar.gz",
    installDir: linuxDir,
    launchPath: `${linuxDir}/comedy-harness`,
    pid: 888,
    logFile: "/home/josé & 100% 'test'/logs/apply.log",
    assetKind: 'linux-tar',
  });
  assert.ok(!linuxSh.includes('\r'), 'Linux .sh uses LF only');
  assert.ok(linuxSh.includes(`INSTALL_DIR=${shSingle(linuxDir)}`));
  assert.match(linuxSh, /tar -xzf/);
  assert.match(linuxSh, /install\.sh" --prefix "\$PREFIX_DIR" --silent/);
  assert.match(linuxSh, /nohup "\$LAUNCH_PATH"/);

  const commit = 'a'.repeat(40);
  const macSrcSh = renderUnixSourceUpdateSh({
    platform: 'darwin',
    arch: 'arm64',
    sourceDir: "/Users/José & 100% 'Test'/Comedy Harness",
    tag: 'v1.2.0',
    commit,
    appPath: "/Users/José & 100% 'Test'/Comedy Harness/dist/Comedy Harness-darwin-arm64/Comedy Harness.app/Contents/MacOS/Comedy Harness",
    pid: 999,
    logFile: "/Users/José & 100% 'Test'/data/logs/self-update.log",
    relaunch: true,
    startCmd: '/usr/local/bin/electron',
    startArgs: ['/Users/José & 100% \'Test\'/Comedy Harness'],
  });
  assert.ok(!macSrcSh.includes('\r'));
  assert.match(macSrcSh, /PKG_SCRIPT='package:mac'/);
  assert.match(macSrcSh, /git fetch origin "refs\/tags\/\$TAG" && git merge --ff-only "\$COMMIT"/);
  assert.match(macSrcSh, /npm install --no-fund --no-audit/);
  assert.match(macSrcSh, /npm run "\$PKG_SCRIPT"/);
  assert.match(macSrcSh, /reopen_old/);
  assert.ok(macSrcSh.indexOf('kill -TERM') < macSrcSh.indexOf('kill -KILL'));

  const linuxSrcSh = renderUnixSourceUpdateSh({
    platform: 'linux',
    sourceDir: "/home/josé & 100% 'test'/comedy-harness",
    tag: 'v1.2.0',
    commit,
    pid: 1001,
    logFile: "/home/josé & 100% 'test'/data/logs/self-update.log",
    relaunch: true,
  });
  assert.match(linuxSrcSh, /PKG_SCRIPT='package:linux'/);
  assert.throws(() => renderUnixSourceUpdateSh({ platform: 'linux', sourceDir: '/src', tag: 'v1;rm -rf /', commit }), /not a release tag/);
});

test('detectReleaseApplyTarget enforces writable packaged installs and explains why others fall back', () => {
  assert.equal(detectReleaseApplyTarget({
    platform: 'win32', isElectron: false, isPackaged: false, execPath: 'C:\\node.exe', assetName: 'a.zip',
  }).reason, 'source-run');

  assert.equal(detectReleaseApplyTarget({
    platform: 'win32', isElectron: true, isPackaged: true, sourceDir: 'C:\\repo', execPath: 'C:\\repo\\dist\\Comedy Harness.exe', assetName: 'a.zip',
  }).reason, 'source-run');

  assert.equal(detectReleaseApplyTarget({
    platform: 'linux', isElectron: true, isPackaged: true, appImage: '/home/u/Comedy.AppImage', execPath: '/tmp/.mount_abc/comedy-harness', assetName: 'a.zip',
  }).reason, 'appimage');

  const debSys = detectReleaseApplyTarget({
    platform: 'linux', isElectron: true, isPackaged: true, execPath: '/opt/comedy-harness/comedy-harness', assetName: 'Comedy.Harness-linux-x64.zip', writable: true,
  });
  assert.equal(debSys.canApply, false);
  assert.equal(debSys.reason, 'system-package');

  const debPkg = detectReleaseApplyTarget({
    platform: 'linux', isElectron: true, isPackaged: true, execPath: '/home/u/.local/opt/comedy-harness/comedy-harness', assetName: 'comedy-harness_1.2.0_amd64.deb', writable: true,
  });
  assert.equal(debPkg.canApply, false);
  assert.equal(debPkg.reason, 'deb-package');

  const ro = detectReleaseApplyTarget({
    platform: 'win32', isElectron: true, isPackaged: true, execPath: 'C:\\Program Files\\Comedy Harness\\Comedy Harness.exe', assetName: 'Comedy Harness-win32-x64.zip', writable: false,
  });
  assert.equal(ro.canApply, false);
  assert.equal(ro.reason, 'read-only');

  const okWin = detectReleaseApplyTarget({
    platform: 'win32', isElectron: true, isPackaged: true, execPath: 'C:\\Users\\José\\AppData\\Local\\Programs\\Comedy Harness\\Comedy Harness.exe', assetName: 'Comedy Harness-win32-x64.zip', writable: true,
  });
  assert.equal(okWin.canApply, true);
  assert.equal(okWin.assetKind, 'zip');
  assert.equal(okWin.installDir, 'C:\\Users\\José\\AppData\\Local\\Programs\\Comedy Harness');

  const okMac = detectReleaseApplyTarget({
    platform: 'darwin', isElectron: true, isPackaged: true, execPath: '/Users/josé/Applications/Comedy Harness.app/Contents/MacOS/Comedy Harness', assetName: 'Comedy.Harness-darwin-arm64.zip', writable: true,
  });
  assert.equal(okMac.canApply, true);
  assert.equal(okMac.installDir, '/Users/josé/Applications/Comedy Harness.app');
  assert.equal(okMac.launchPath, '/Users/josé/Applications/Comedy Harness.app');
  assert.equal(okMac.assetKind, 'zip');

  const okLinTar = detectReleaseApplyTarget({
    platform: 'linux', isElectron: true, isPackaged: true, execPath: '/home/josé/.local/opt/comedy-harness/comedy-harness', assetName: 'comedy-harness-1.2.0-linux-x64.tar.gz', writable: true,
  });
  assert.equal(okLinTar.canApply, true);
  assert.equal(okLinTar.assetKind, 'linux-tar');
});

test('startUpdate reports browser restart flag and generates Unix source rebuild scripts', () => {
  const src = path.join(tmp, 'src-mock');
  const data = path.join(tmp, 'data-mock');
  fs.mkdirSync(src, { recursive: true });
  fs.writeFileSync(path.join(src, 'update.bat'), '@echo off\r\n');
  const calls = [];
  const fakeSpawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    return { unref() {} };
  };

  const winBrowser = startUpdate(src, {
    platform: 'win32', relaunch: false, tag: 'v1.2.0', commit: 'b'.repeat(40), spawnImpl: fakeSpawn,
  });
  assert.equal(winBrowser.started, true);
  assert.equal(winBrowser.window, true);
  assert.equal(winBrowser.relaunch, false);
  assert.equal(winBrowser.restart, true);
  assert.match(calls[0].args[2], /\.\\update\.bat pull$/);

  const macDesk = startUpdate(src, {
    platform: 'darwin', arch: 'arm64', relaunch: true, tag: 'v1.2.0', commit: 'b'.repeat(40), dataDir: data, pid: 123, spawnImpl: fakeSpawn,
  });
  assert.equal(macDesk.started, true);
  assert.equal(macDesk.window, false);
  assert.equal(macDesk.relaunch, true);
  assert.equal(macDesk.restart, false);
  assert.ok(macDesk.logFile.startsWith(path.join(data, 'logs')));
  assert.ok(fs.existsSync(macDesk.scriptFile));
  const script = fs.readFileSync(macDesk.scriptFile, 'utf8');
  assert.match(script, /package:mac/);
  assert.match(script, /APP_PID=123/);

  const linBrowser = startUpdate(src, {
    platform: 'linux', relaunch: false, tag: 'v1.2.0', commit: 'b'.repeat(40), dataDir: data, spawnImpl: fakeSpawn,
  });
  assert.equal(linBrowser.restart, true);
  assert.equal(linBrowser.relaunch, false);
  assert.match(fs.readFileSync(linBrowser.scriptFile, 'utf8'), /package:linux/);
});

const runWin = process.platform === 'win32';

test('Windows helper script runs against a temp folder with awkward path: success swap + uninstall preservation + reopen', { skip: !runWin ? 'Windows only' : false, timeout: 90000 }, async () => {
  const caseDir = path.join(tmp, "win success & 100% 'José'");
  const dataDir = path.join(caseDir, 'data');
  const installDir = path.join(caseDir, 'Comedy Harness App');
  const marker = path.join(caseDir, 'started.txt');
  fs.mkdirSync(installDir, { recursive: true });
  fs.writeFileSync(path.join(installDir, 'version.txt'), '1.0.0');
  fs.writeFileSync(path.join(installDir, 'uninstall.cmd'), '@echo off\r\nrem keep-uninstall\r\n');
  fs.writeFileSync(path.join(installDir, 'standin.cmd'), '@echo off\r\necho started:v1 > "%~dp0..\\started.txt"\r\n', 'ascii');

  const zipPath = path.join(caseDir, 'Comedy Harness-win32-x64.zip');
  fs.writeFileSync(zipPath, makeZip({
    'Comedy Harness-win32-x64/version.txt': '1.1.0',
    'Comedy Harness-win32-x64/standin.cmd': '@echo off\r\necho started:v2 > "%~dp0..\\started.txt"\r\n',
  }));

  const helper = launchReleaseApplyHelper({
    platform: 'win32',
    dataDir,
    tag: 'v1.1.0',
    verifiedFile: zipPath,
    installDir,
    launchPath: path.join(installDir, 'standin.cmd'),
    pid: 0,
    assetKind: 'zip',
    pauseOnFail: false,
  });

  const got = await waitForFile(marker, 45000);
  assert.equal(got.trim(), 'started:v2');
  assert.equal(fs.readFileSync(path.join(installDir, 'version.txt'), 'utf8'), '1.1.0');
  assert.match(fs.readFileSync(path.join(installDir, 'uninstall.cmd'), 'utf8'), /keep-uninstall/);
  const logText = await waitForFile(helper.logFile, 15000, /Update applied/);
  assert.match(logText, /Update applied\. Reopening Comedy Harness/);
});

test('Windows helper script rolls back failed swap and reopens the previous stand-in app', { skip: !runWin ? 'Windows only' : false, timeout: 90000 }, async () => {
  const caseDir = path.join(tmp, "win rollback & 'José'");
  const dataDir = path.join(caseDir, 'data');
  const installDir = path.join(caseDir, 'Comedy Harness App');
  const marker = path.join(caseDir, 'reopened.txt');
  fs.mkdirSync(installDir, { recursive: true });
  fs.writeFileSync(path.join(installDir, 'version.txt'), '1.0.0');
  fs.writeFileSync(path.join(installDir, 'standin.cmd'), '@echo off\r\necho started:v1 > "%~dp0..\\reopened.txt"\r\n', 'ascii');

  // Valid zip missing standin.cmd: swap moves installDir -> bakDir, sees missing binary, rolls back bakDir -> installDir, and reopens v1.
  const badZip = path.join(caseDir, 'broken.zip');
  fs.writeFileSync(badZip, makeZip({
    'Comedy Harness-win32-x64/broken.txt': 'missing exe',
  }));

  const helper = launchReleaseApplyHelper({
    platform: 'win32',
    dataDir,
    tag: 'v1.1.0',
    verifiedFile: badZip,
    installDir,
    launchPath: path.join(installDir, 'standin.cmd'),
    pid: 0,
    assetKind: 'zip',
    pauseOnFail: false,
  });

  const got = await waitForFile(marker, 45000);
  assert.equal(got.trim(), 'started:v1');
  assert.equal(fs.readFileSync(path.join(installDir, 'version.txt'), 'utf8'), '1.0.0');
  assert.equal(fs.existsSync(path.join(installDir, 'broken.txt')), false);
  const logText = await waitForFile(helper.logFile, 15000, /Reopened previous/);
  assert.match(logText, /Swap failed; restoring previous version/);
  assert.match(logText, /Reopened previous Comedy Harness version/);
});

test('Windows helper script waits for a slow-closing process before swapping and reopening', { skip: !runWin ? 'Windows only' : false, timeout: 60000 }, async () => {
  const caseDir = path.join(tmp, 'win slow close');
  const dataDir = path.join(caseDir, 'data');
  const installDir = path.join(caseDir, 'Comedy Harness App');
  const exitedFile = path.join(caseDir, 'exited.txt');
  const startedFile = path.join(caseDir, 'started.txt');
  fs.mkdirSync(installDir, { recursive: true });
  fs.writeFileSync(path.join(installDir, 'version.txt'), '1.0.0');
  fs.writeFileSync(path.join(installDir, 'standin.cmd'), `@echo off\r\necho old > "${startedFile}"\r\n`, 'utf8');

  const newStandin = [
    '@echo off',
    `powershell -NoProfile -Command "[IO.File]::WriteAllText('${startedFile.replace(/'/g, "''")}', [string][DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"`,
  ].join('\r\n') + '\r\n';
  const zipPath = path.join(caseDir, 'Comedy Harness-win32-x64.zip');
  fs.writeFileSync(zipPath, makeZip({
    'Comedy Harness-win32-x64/version.txt': '1.1.0',
    'Comedy Harness-win32-x64/standin.cmd': newStandin,
  }));

  // Stand-in process that takes ~2.5s to finish flushing before exiting.
  const sleeper = spawn(process.execPath, ['-e', `const fs=require('fs'); setTimeout(()=>{ fs.writeFileSync(${JSON.stringify(exitedFile)}, String(Date.now())); process.exit(0); }, 2500);`], {
    stdio: 'ignore',
    windowsHide: true,
  });

  launchReleaseApplyHelper({
    platform: 'win32',
    dataDir,
    tag: 'v1.1.0',
    verifiedFile: zipPath,
    installDir,
    launchPath: path.join(installDir, 'standin.cmd'),
    pid: sleeper.pid,
    assetKind: 'zip',
    waitTimeoutSec: 20,
    pauseOnFail: false,
  });

  const exitedTs = Number((await waitForFile(exitedFile, 15000)).trim());
  const startedTs = Number((await waitForFile(startedFile, 20000)).trim());
  assert.ok(startedTs >= exitedTs, `new app (${startedTs}) started after old pid exited (${exitedTs})`);
  assert.equal(fs.readFileSync(path.join(installDir, 'version.txt'), 'utf8'), '1.1.0');
});

test('server.js confirmReleaseUpdate keeps explicit confirm, SHA-256, tag match, and source-run fallback', { timeout: 20000 }, async () => {
  const srvData = path.join(tmp, 'srv-data');
  fs.mkdirSync(srvData, { recursive: true });
  const zip = makeZip({ 'app/v.txt': '2.0.0' });
  const hash = sha256Buffer(zip);
  const plan = {
    tag: 'v2.0.0',
    commit: 'c'.repeat(40),
    version: '2.0.0',
    platform: 'win32',
    arch: 'x64',
    asset: { name: 'Comedy Harness-win32-x64.zip', size: zip.length, url: 'https://mock.local/app.zip' },
    sumsAsset: { name: 'SHA256SUMS', size: 100, url: 'https://mock.local/SHA256SUMS' },
    requiresConfirm: true,
  };

  // Resolve local commit via server.js's own localVersion check by running a tiny child test script.
  const probeScript = path.join(tmp, 'check-confirm.mjs');
  fs.writeFileSync(probeScript, `
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    import path from 'node:path';
    import { localVersion } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib', 'selfupdate.js')).href)};
    const srv = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'server.js')).href)});
    await srv.ready;
    const local = await localVersion({ root: srv.ROOT, packaged: false });
    fs.writeFileSync(path.join(srv.DATA, 'self-update.json'), JSON.stringify({
      state: 'available',
      mode: 'release',
      follows: 'releases',
      checkedAt: Date.now(),
      local,
      remote: { tag: 'v2.0.0', version: '2.0.0', commit: ${JSON.stringify('c'.repeat(40))} },
      plan: ${JSON.stringify(plan)},
    }));
    await assert.rejects(srv.confirmReleaseUpdate({ confirm: false, tag: 'v2.0.0' }), /Explicit confirmation/);
    await assert.rejects(srv.confirmReleaseUpdate({ confirm: true, tag: 'v9.9.9' }), /Release plan changed/);
    const badFetch = async () => ({ ok: true, status: 200, text: async () => '${'0'.repeat(64)}  Comedy Harness-win32-x64.zip\\n', arrayBuffer: async () => Buffer.from(${JSON.stringify(zip.toString('base64'))}, 'base64') });
    await assert.rejects(srv.confirmReleaseUpdate({ confirm: true, tag: 'v2.0.0', fetchImpl: badFetch }), /SHA-256 mismatch/);
    const okFetch = async () => ({ ok: true, status: 200, text: async () => '${hash}  Comedy Harness-win32-x64.zip\\n', arrayBuffer: async () => Buffer.from(${JSON.stringify(zip.toString('base64'))}, 'base64') });
    const res = await srv.confirmReleaseUpdate({ confirm: true, tag: 'v2.0.0', fetchImpl: okFetch });
    assert.equal(res.ok, true);
    assert.equal(res.staged, true);
    assert.equal(res.applied, false);
    assert.equal(res.canApply, false);
    assert.equal(res.applyReason, 'source-run');
    assert.equal(res.restart, true);
    assert.ok(fs.existsSync(res.file));
    process.exit(0);
  `, 'utf8');

  const r = spawnSync(process.execPath, [probeScript], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    env: {
      ...process.env,
      COMEDY_DATA: srvData,
      COMEDY_NO_LISTEN: '1',
      COMEDY_NO_OLLAMA_START: '1',
      COMEDY_ENGINE_AUTO: '0',
      COMEDY_LSP_AUTO: '0',
      COMEDY_IDE_AUTO: '0',
      COMEDY_NO_REVEAL: '1',
    },
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

// 2026-12-20: Update Now was pressed twice. The second press downloaded the same 160 MB again, the app closed during the
// first one, and the new version opened with "Comedy Harness 1.0.36 · Didn't finish last time", as if it had failed.
test('Update Now pressed twice downloads once, and an update that is in place is not reported as unfinished', { timeout: 30000 }, async () => {
  const srvData = path.join(tmp, 'srv-twice'); fs.mkdirSync(path.join(srvData, 'logs'), { recursive: true });
  const zip = makeZip({ 'app/v.txt': '99.0.0' }); const gone = spawnSync(process.execPath, ['-e', ''], { windowsHide: true }).pid;
  const left = (id, name, kind) => JSON.stringify({ t: new Date().toISOString(), pid: gone, id, ev: 'start', name, kind, step: 'download' });
  fs.writeFileSync(path.join(srvData, 'logs', 'downloads.log'), [left('a', 'Comedy Harness 1.0.1', 'update'), left('b', 'Comedy Harness 99.0.0', 'update'), left('c', 'Go 1.0.1', 'code-tools')].join('\n') + '\n');
  const plan = { tag: 'v99.0.0', commit: 'c'.repeat(40), version: '99.0.0', platform: 'win32', arch: 'x64', asset: { name: 'app.zip', size: zip.length, url: 'https://mock.local/app.zip' }, sumsAsset: { name: 'SHA256SUMS', size: 9, url: 'https://mock.local/SHA256SUMS' }, requiresConfirm: true };
  const probe = path.join(tmp, 'check-twice.mjs');
  fs.writeFileSync(probe, `
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    import path from 'node:path';
    import { localVersion } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib', 'selfupdate.js')).href)};
    import { downloadsState } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib', 'downloads.js')).href)};
    const srv = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'server.js')).href)});
    await srv.ready;
    assert.deepEqual(downloadsState().recent.map((e) => e.name).sort(), ['Comedy Harness 99.0.0', 'Go 1.0.1'], 'only what this copy does not have');
    assert.equal(fs.readFileSync(path.join(srv.DATA, 'logs', 'downloads.log'), 'utf8').split('"interrupted"').length - 1, 3, 'the log keeps all three');
    const local = await localVersion({ root: srv.ROOT, packaged: false });
    fs.writeFileSync(path.join(srv.DATA, 'self-update.json'), JSON.stringify({ state: 'available', mode: 'release', follows: 'releases', checkedAt: Date.now(), local, remote: { tag: 'v99.0.0', version: '99.0.0', commit: ${JSON.stringify('c'.repeat(40))} }, plan: ${JSON.stringify(plan)} }));
    let files = 0; let hash = ${JSON.stringify(sha256Buffer(zip))};
    const fetchImpl = async (u) => { if (u.endsWith('.zip')) { files++; await new Promise((r) => setTimeout(r, 300)); } return { ok: true, status: 200, text: async () => hash + '  app.zip\\n', arrayBuffer: async () => Buffer.from(${JSON.stringify(zip.toString('base64'))}, 'base64') }; };
    const press = () => srv.confirmReleaseUpdate({ confirm: true, tag: 'v99.0.0', fetchImpl });
    const first = press(); await new Promise((r) => setTimeout(r, 100));
    const [a, b] = await Promise.all([first, press()]);
    assert.equal(files, 1, 'one download'); assert.equal(a, b); assert.ok(fs.existsSync(a.file));
    await press(); assert.equal(files, 2, 'asked again later, it downloads again');
    // One that failed can be tried again.
    const good = hash; hash = '0'.repeat(64);
    const bad = await Promise.allSettled([press(), press()]); assert.deepEqual(bad.map((r) => r.status), ['rejected', 'rejected']); assert.equal(files, 3);
    hash = good; assert.equal((await press()).staged, true); assert.equal(files, 4);
    process.exit(0);
  `, 'utf8');
  const r = spawnSync(process.execPath, [probe], { cwd: ROOT, encoding: 'utf8', windowsHide: true, env: { ...process.env, COMEDY_DATA: srvData, COMEDY_NO_LISTEN: '1', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_NO_REVEAL: '1', COMEDY_OBSIDIAN_DATA_BASE: path.join(srvData, 'obsidian') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // The page: gray while it downloads, and a second press does nothing.
  const page = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.match(page, /async function startSelfUpdate\(\) \{\r?\n  if \(!updateInfo \|\| updating\) return;/);
  assert.match(page, /btn\.disabled = true;[\s\S]{0,420}\/api\/self-update\/confirm[\s\S]{0,200}if \(!r\?\.closing\) \{ btn\.disabled = false;/);
});

// The macOS and Linux scripts for real, in the sh of this PC (Git Bash on Windows), with stand-ins for git, npm and
// the app: an update that worked opens the new app, one that failed opens the old one, and every variant is valid sh.
const shExe = process.platform !== 'win32' ? '/bin/sh' : [process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((d) => path.join(d, 'Git', 'bin', 'sh.exe')).find((f) => fs.existsSync(f)) || '';
const fwd = (p) => p.replace(/\\/g, '/');
const runSh = (file, env = {}) => new Promise((resolve) => {
  const child = spawn(shExe, [fwd(file)], { env: { ...process.env, ...env }, windowsHide: true });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => resolve({ code, out }));
});
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

test('every macOS and Linux script is valid sh', { skip: !shExe && 'no sh here' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-sh-'));
  const commit = 'a'.repeat(40);
  try {
    const all = [];
    for (const platform of ['darwin', 'linux']) for (const start of [{}, { startCmd: '/usr/bin/electron', startArgs: ["/src/it's here"] }]) {
      for (const relaunch of [true, false]) all.push(renderUnixSourceUpdateSh({ platform, sourceDir: "/src/it's & 100%", tag: 'v1.2.0', commit, appPath: '/app', pid: 5, logFile: '/tmp/x.log', relaunch, ...start }));
      for (const assetKind of ['zip', 'linux-tar', 'mac-dmg']) all.push(renderUnixApplySh({ platform, verifiedFile: '/d/new.zip', installDir: "/apps/Comedy's", pid: 5, logFile: '/tmp/x.log', assetKind, ...start }));
    }
    all.forEach((text, i) => {
      const f = path.join(dir, `s${i}.sh`); fs.writeFileSync(f, text);
      const r = spawnSync(shExe, ['-n', fwd(f)], { encoding: 'utf8' });
      assert.equal(r.status, 0, `script ${i}: ${r.stderr}`);
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the source update script opens the new app, or the old one when a step failed', { skip: !shExe && 'no sh here', timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ch src & 'José' "));
  try {
    const bin = path.join(dir, 'bin'); const src = path.join(dir, 'src'); fs.mkdirSync(bin); fs.mkdirSync(src);
    const tool = (f, body) => fs.writeFileSync(f, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    tool(path.join(bin, 'git'), 'case "$1" in rev-parse) echo main;; esac; exit 0');
    tool(path.join(bin, 'npm'), '[ "$1" = run ] && [ -n "$FAIL_BUILD" ] && exit 1\nexit 0');
    const app = (name) => { const f = path.join(dir, name); tool(f, `echo ${name} > "${fwd(dir)}/opened.txt"`); return fwd(f); };
    const [newApp, oldApp, dev] = [app('new-app'), app('old-app'), app('from-source')];
    const opened = () => { try { return fs.readFileSync(path.join(dir, 'opened.txt'), 'utf8').trim(); } catch { return ''; } };
    const go = async (opts, env = {}) => {
      fs.rmSync(path.join(dir, 'opened.txt'), { force: true });
      const f = path.join(dir, 'update.sh');
      fs.writeFileSync(f, `PATH="$(cd "${fwd(bin)}" && pwd):$PATH"\n${renderUnixSourceUpdateSh({ platform: 'linux', sourceDir: fwd(src), tag: 'v1.2.0', commit: 'a'.repeat(40), appPath: oldApp, distAppPath: newApp, relaunch: true, ...opts })}`);
      const r = await runSh(f, env); await until(opened, 4000);
      return { ...r, opened: opened() };
    };
    assert.deepEqual(await go({}).then((r) => [r.code, r.opened]), [0, 'new-app']);
    assert.deepEqual(await go({}, { FAIL_BUILD: '1' }).then((r) => [r.code, r.opened]), [1, 'old-app']);
    assert.deepEqual(await go({ startCmd: dev, distAppPath: `${fwd(dir)}/nothing` }).then((r) => [r.code, r.opened]), [0, 'from-source'], 'started from source, no packaged app');
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test('Windows helper script waits for a program that runs from the app folder, found by its name, not by asking every process', { skip: !runWin ? 'Windows only' : false, timeout: 60000 }, async () => {
  const caseDir = path.join(tmp, 'win folder program');
  const installDir = path.join(caseDir, 'Comedy Harness App');
  const exitedFile = path.join(caseDir, 'exited.txt');
  const startedFile = path.join(caseDir, 'started.txt');
  const exe = path.join(installDir, 'resources', 'Helper [x64].exe'); // brackets are wildcards to PowerShell
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.copyFileSync(process.execPath, exe);
  fs.writeFileSync(path.join(installDir, 'standin.cmd'), '@echo off\r\necho old > "%~dp0..\\started.txt"\r\n', 'ascii');
  const zipPath = path.join(caseDir, 'Comedy Harness-win32-x64.zip');
  fs.writeFileSync(zipPath, makeZip({ 'Comedy Harness-win32-x64/standin.cmd': '@echo off\r\necho new > "%~dp0..\\started.txt"\r\n' }));
  // Runs for 6 s: longer than the swap's own retries, so only the wait can make this pass.
  const program = spawn(exe, ['-e', `setTimeout(()=>{require('fs').writeFileSync(${JSON.stringify(exitedFile)},'x');process.exit(0)},6000)`], { stdio: 'ignore', windowsHide: true });
  try {
    const helper = launchReleaseApplyHelper({ platform: 'win32', dataDir: path.join(caseDir, 'data'), tag: 'v1.1.0', verifiedFile: zipPath, installDir, launchPath: path.join(installDir, 'standin.cmd'), pid: 0, assetKind: 'zip', pauseOnFail: false });
    assert.equal((await waitForFile(startedFile, 45000)).trim(), 'new');
    assert.ok(fs.existsSync(exitedFile), 'the program had closed by itself first');
    assert.doesNotMatch(fs.readFileSync(helper.logFile, 'utf8'), /still running|Swap failed/);
    assert.doesNotMatch(fs.readFileSync(helper.ps1File, 'utf8'), /\(Get-Process -ErrorAction/, 'never the path of every process on the PC');
  } finally { try { program.kill(); } catch { /* already gone */ } }
});

// GitHub's Windows machine found it: its temp folder is written as C:\\Users\\RUNNER~1\\….
test('Windows helper script puts the old app back also when its folder is written with a short name', { skip: !runWin ? 'Windows only' : false, timeout: 90000 }, async (t) => {
  const caseDir = path.join(tmp, 'win rollback short name');
  fs.mkdirSync(caseDir, { recursive: true });
  const short = spawnSync('powershell', ['-NoProfile', '-Command', `(New-Object -ComObject Scripting.FileSystemObject).GetFolder('${caseDir.replace(/'/g, "''")}').ShortPath`], { encoding: 'utf8', windowsHide: true }).stdout.trim();
  if (!/~/.test(path.basename(short))) return t.diagnostic('this drive has no short names');
  const installDir = path.join(short, 'App');
  fs.mkdirSync(installDir);
  fs.writeFileSync(path.join(installDir, 'version.txt'), '1.0.0');
  fs.writeFileSync(path.join(installDir, 'standin.cmd'), '@echo off\r\necho started:v1 > "%~dp0..\\reopened.txt"\r\n', 'ascii');
  const badZip = path.join(short, 'broken.zip');
  fs.writeFileSync(badZip, makeZip({ 'Comedy Harness-win32-x64/broken.txt': 'missing exe' }));
  const helper = launchReleaseApplyHelper({ platform: 'win32', dataDir: path.join(short, 'data'), tag: 'v1.1.0', verifiedFile: badZip, installDir, launchPath: path.join(installDir, 'standin.cmd'), pid: 0, assetKind: 'zip', pauseOnFail: false });
  assert.equal((await waitForFile(path.join(short, 'reopened.txt'), 60000)).trim(), 'started:v1');
  assert.equal(fs.readFileSync(path.join(installDir, 'version.txt'), 'utf8'), '1.0.0');
  assert.match(fs.readFileSync(helper.logFile, 'utf8'), /Swap failed; restoring previous version/);
});

test('the Windows update helper has its own window for a real update and none at all when hidden (the checks)', () => {
  const dataDir = fs.mkdtempSync(path.join(tmp, 'win-window-'));
  const calls = [];
  const spawnImpl = (file, args, opts) => { calls.push({ file, args, opts }); return { unref() {} }; };
  const common = { platform: 'win32', dataDir, tag: 'v1.1.0', verifiedFile: 'C:\\x\\new.zip', installDir: 'C:\\Apps\\Comedy Harness', spawnImpl };

  const shown = launchReleaseApplyHelper({ ...common, hidden: false });
  assert.match(calls[0].args.at(-1), /^start "Comedy Harness - Update" cmd \/c \.\\apply-update-/);
  assert.equal(calls[0].opts.detached, true);
  const shownPs1 = fs.readFileSync(shown.ps1File, 'utf8');
  assert.match(shownPs1, /\$Hidden = \$false/);
  assert.match(shownPs1, /\$PauseOnFail = \$true/);

  const hidden = launchReleaseApplyHelper({ ...common, hidden: true });
  assert.match(calls[1].args.at(-1), /^start "Comedy Harness - Update" \/b cmd \/c \.\\apply-update-/);
  assert.equal(calls[1].opts.windowsHide, true);
  assert.equal(calls[1].opts.detached, undefined, 'a detached cmd has no console, so its children would get windows of their own');
  const hiddenPs1 = fs.readFileSync(hidden.ps1File, 'utf8');
  assert.match(hiddenPs1, /\$Hidden = \$true/);
  assert.match(hiddenPs1, /\$PauseOnFail = \$false/, 'nobody could press a key in a hidden window');
  assert.match(hiddenPs1, /if \(\$Hidden\) \{ \$show\.WindowStyle = "Hidden" \}/);
  assert.match(hiddenPs1, /Start-Process -FilePath \$LaunchPath -WorkingDirectory \$wd @show/);

  // These checks run hidden.
  assert.equal(process.env.COMEDY_UPDATE_WINDOW, 'hidden');
});
