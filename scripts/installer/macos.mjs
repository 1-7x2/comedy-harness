// Builds macOS .dmg disk images (comedy-harness-<version>-macos-<arch>.dmg) containing Comedy Harness.app
// and an /Applications symlink, using macOS's built-in hdiutil and ditto (no downloads).
// Takes already-packaged folders (never runs electron-packager). Stops clearly on non-macOS systems.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT, PRODUCT_NAME,
  cleanVersion, releaseFilename, resolveVersion, parseInstallerArgs, formatBytes,
} from './common.mjs';

export const APP_BUNDLE = `${PRODUCT_NAME}.app`;
export const SUPPORTED_ARCHES = ['x64', 'arm64'];

export function dmgFilename(version, arch) {
  return releaseFilename(version, 'macos', arch, 'dmg');
}

export function inferMacArch(appPath, fallback = '') {
  const s = String(appPath || '');
  if (/(?:^|[-_\\/])(arm64|aarch64)(?:$|[-_\\/])/i.test(s)) return 'arm64';
  if (/(?:^|[-_\\/])(x64|x86_64|amd64)(?:$|[-_\\/])/i.test(s)) return 'x64';
  return fallback || (process.arch === 'arm64' ? 'arm64' : 'x64');
}

export function resolveAppBundlePath(dirOrBundle) {
  const resolved = path.resolve(dirOrBundle);
  if (/\.app$/i.test(resolved)) return resolved;
  return path.join(resolved, APP_BUNDLE);
}

export function buildHdiutilArgs({ stageDir, outPath, volName = PRODUCT_NAME }) {
  return [
    'create',
    '-volname', volName,
    '-srcfolder', path.resolve(stageDir),
    '-ov',
    '-format', 'UDZO',
    '-imagekey', 'zlib-level=9',
    path.resolve(outPath),
  ];
}

// The disk image with the app's icon as its own (like the app inside it): made writable first, the volume marked as
// having a custom icon (.VolumeIcon.icns at its top), then compressed. These are the four hdiutil steps' arguments.
export const VOLUME_ICON = '.VolumeIcon.icns';
// The Finder information of a folder whose own icon is shown: only the "has custom icon" flag (0x0400) set.
export const CUSTOM_ICON_FINDERINFO = `${'0'.repeat(16)}0400${'0'.repeat(44)}`;
export function iconDmgSteps({ stageDir, rwPath, mountDir, outPath, volName = PRODUCT_NAME }) {
  return {
    create: ['create', '-volname', volName, '-srcfolder', path.resolve(stageDir), '-ov', '-fs', 'HFS+', '-format', 'UDRW', path.resolve(rwPath)],
    attach: ['attach', path.resolve(rwPath), '-readwrite', '-noverify', '-noautoopen', '-nobrowse', '-mountpoint', path.resolve(mountDir)],
    detach: ['detach', path.resolve(mountDir)],
    convert: ['convert', path.resolve(rwPath), '-format', 'UDZO', '-imagekey', 'zlib-level=9', '-ov', '-o', path.resolve(outPath)],
  };
}

const TRANSIENT_HDIUTIL_RE = /Resource busy|temporarily unavailable|couldn't unmount|Device busy|Operation timed out/i;

function sleepSync(ms) {
  if (ms <= 0) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function isTransientHdiutilError(err) {
  const combined = [err?.message, err?.stderr, err?.stdout].filter(Boolean).join('\n');
  return TRANSIENT_HDIUTIL_RE.test(combined);
}

// macOS runners (Spotlight / diskimages-helper) intermittently return "hdiutil: create failed - Resource busy"
// when creating back-to-back DMGs with the same volume name. Retry transient busy errors with linear backoff.
export function runHdiutilWithRetry(args, {
  outPath = '',
  maxAttempts = 5,
  baseDelayMs = 3000,
  execImpl = (cmd, argv) => execFileSync(cmd, argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
  sleepImpl = sleepSync,
  logImpl = (msg) => console.warn(msg),
  outImpl = (s) => process.stdout.write(s),
  errImpl = (s) => process.stderr.write(s),
} = {}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const stdout = execImpl('hdiutil', args);
      if (stdout) outImpl(String(stdout));
      return { attempts: attempt };
    } catch (err) {
      if (err?.stdout) outImpl(String(err.stdout));
      if (err?.stderr) errImpl(String(err.stderr));
      if (!isTransientHdiutilError(err) || attempt >= maxAttempts) throw err;
      if (outPath && fs.existsSync(outPath)) {
        try { fs.rmSync(outPath, { force: true }); } catch { /* best-effort cleanup */ }
      }
      const delayMs = baseDelayMs * attempt;
      logImpl(`hdiutil hit transient Resource busy (attempt ${attempt}/${maxAttempts}); retrying in ${Math.round(delayMs / 1000)}s...`);
      sleepImpl(delayMs);
    }
  }
  return { attempts: maxAttempts };
}

// Resolve which (arch, appBundle, outPath) targets to build.
export function resolveMacTargets({
  root = REPO_ROOT,
  app = '',
  out = path.join(REPO_ROOT, 'dist'),
  arch = '',
  version = '',
} = {}) {
  const ver = resolveVersion({ root, versionOverride: version });
  const outDir = path.resolve(out);
  if (app) {
    const chosenArch = arch && arch !== 'all' ? arch : inferMacArch(app);
    if (!SUPPORTED_ARCHES.includes(chosenArch)) {
      throw new Error(`Unsupported macOS architecture "${chosenArch}". Expected x64 or arm64.`);
    }
    return [{
      arch: chosenArch,
      appBundle: resolveAppBundlePath(app),
      outPath: path.join(outDir, dmgFilename(ver, chosenArch)),
      version: ver,
    }];
  }

  const wanted = arch && arch !== 'all' ? [arch] : SUPPORTED_ARCHES;
  for (const a of wanted) {
    if (!SUPPORTED_ARCHES.includes(a)) {
      throw new Error(`Unsupported macOS architecture "${a}". Expected x64, arm64, or all.`);
    }
  }
  const candidates = wanted.map((a) => ({
    arch: a,
    appBundle: path.join(root, 'dist', `${PRODUCT_NAME}-darwin-${a}`, APP_BUNDLE),
    outPath: path.join(outDir, dmgFilename(ver, a)),
    version: ver,
  }));
  // When building default "all", include whichever packaged slices exist (require at least one).
  if (!arch || arch === 'all') {
    const present = candidates.filter((c) => fs.existsSync(c.appBundle));
    return present.length ? present : candidates;
  }
  return candidates;
}

function buildIconDmg({ stageDir, outPath, icon }) {
  if (!fs.existsSync(icon)) throw new Error(`${icon} is missing`);
  fs.copyFileSync(icon, path.join(stageDir, VOLUME_ICON));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-dmg-rw-'));
  const rwPath = path.join(work, 'rw.dmg'); const mountDir = path.join(work, 'mnt');
  fs.mkdirSync(mountDir);
  const steps = iconDmgSteps({ stageDir, rwPath, mountDir, outPath });
  const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    runHdiutilWithRetry(steps.create, { outPath: rwPath });
    runHdiutilWithRetry(steps.attach);
    try {
      // SetFile comes with Apple's developer tools; xattr sets the same flag without them.
      try { run('SetFile', ['-a', 'C', mountDir]); } catch { run('xattr', ['-wx', 'com.apple.FinderInfo', CUSTOM_ICON_FINDERINFO, mountDir]); }
    } finally {
      try { run('hdiutil', steps.detach); } catch { run('hdiutil', [...steps.detach, '-force']); }
    }
    runHdiutilWithRetry(steps.convert, { outPath });
    if (!fs.existsSync(outPath)) throw new Error('hdiutil convert made no disk image');
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

export function buildMacInstallers({
  app = '',
  out = path.join(REPO_ROOT, 'dist'),
  arch = '',
  version = '',
  root = REPO_ROOT,
} = {}) {
  if (process.platform !== 'darwin') {
    throw new Error(`macOS DMG installers require hdiutil, which is only available on macOS (this machine is ${process.platform}). Run "npm run installer:mac" on a Mac or in the macOS CI job.`);
  }
  const targets = resolveMacTargets({ root, app, out, arch, version });
  const missing = targets.filter((t) => !fs.existsSync(t.appBundle));
  if (missing.length) {
    throw new Error(`Packaged macOS app not found: ${missing.map((m) => m.appBundle).join(', ')}. Run "npm run package:mac" first or pass --app <dir>.`);
  }

  const results = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (i > 0) sleepSync(2000);
    fs.mkdirSync(path.dirname(t.outPath), { recursive: true });
    const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), `comedy-dmg-${t.arch}-`));
    try {
      const stagedApp = path.join(stageDir, APP_BUNDLE);
      // ditto preserves .app framework symlinks, extended attributes and ad-hoc code signatures.
      execFileSync('ditto', [t.appBundle, stagedApp], { stdio: 'inherit' });
      fs.symlinkSync('/Applications', path.join(stageDir, 'Applications'));
      if (fs.existsSync(t.outPath)) fs.rmSync(t.outPath, { force: true });
      // With the app's icon on the disk image; if a step of that fails, the image is made as before, without it.
      try { buildIconDmg({ stageDir, outPath: t.outPath, icon: path.join(root, 'build', 'icon.icns') }); } catch (e) {
        console.warn(`The disk image's own icon could not be set (${String(e?.message || e).split('\n')[0]}); making it without.`);
        if (fs.existsSync(t.outPath)) fs.rmSync(t.outPath, { force: true });
        fs.rmSync(path.join(stageDir, VOLUME_ICON), { force: true });
        runHdiutilWithRetry(buildHdiutilArgs({ stageDir, outPath: t.outPath, volName: PRODUCT_NAME }), { outPath: t.outPath });
      }
      if (!fs.existsSync(t.outPath)) throw new Error(`hdiutil finished without creating ${t.outPath}.`);
      results.push({ arch: t.arch, outPath: t.outPath, version: t.version, size: fs.statSync(t.outPath).size });
    } finally {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }
  return results;
}

function main() {
  const opts = parseInstallerArgs(process.argv.slice(2));
  if (opts.help) {
    console.log([
      'Build macOS .dmg installers with hdiutil (no downloads; macOS only).',
      'Usage: node scripts/installer/macos.mjs [--app <dir>] [--out <dir>] [--arch x64|arm64|all] [--version <ver>]',
      '  --app <dir>      Already-packaged macOS folder or .app bundle (defaults to dist/Comedy Harness-darwin-{x64,arm64})',
      `  --out <dir>      Output folder (default: ${path.join(REPO_ROOT, 'dist')})`,
      '  --arch <arch>    x64, arm64, or all (default: all available slices)',
      '  --version <ver>  Override version string (default: build/version.json or package.json)',
    ].join('\n'));
    return;
  }
  const t0 = Date.now();
  const results = buildMacInstallers({ app: opts.app, out: opts.out, arch: opts.arch, version: opts.version });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  for (const r of results) {
    console.log(`Built macOS installer (${r.arch}): ${r.outPath} (${formatBytes(r.size)}, ${secs}s)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e.message || e); process.exit(1); }
}
