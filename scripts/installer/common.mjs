// Shared helpers for Comedy Harness OS installer builders (scripts/installer/{windows,macos,linux}.mjs).
// Node built-ins only; never runs electron-packager or downloads external tools.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PRODUCT_NAME = 'Comedy Harness';
export const PKG_NAME = 'comedy-harness';
export const PUBLISHER = 'Comedy Harness';
export const HOMEPAGE = 'https://github.com/1-7x2/comedy-harness';

export const toCRLF = (s) => String(s).replace(/\r?\n/g, '\r\n');
export const toLF = (s) => String(s).replace(/\r\n/g, '\n');

export function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// Sanitize a version string for filenames and OS metadata.
export function cleanVersion(raw) {
  const s = String(raw || '').trim().replace(/^v(?=\d)/i, '').replace(/[^0-9A-Za-z.+~-]/g, '');
  return s || '1.0.0';
}

// Debian package versions must start with a digit and use only [0-9A-Za-z.+~:-].
export function debianVersion(raw) {
  const s = cleanVersion(raw).replace(/[^0-9A-Za-z.+~:-]/g, '');
  return /^\d/.test(s) ? s : `0.0.0+${s || '0'}`;
}

// Every file of a release is called the same way, on every system: comedy-harness-<version>-<system>-<processor>.<type>,
// like comedy-harness-1.0.51-windows-x64.exe. No capitals and no spaces: GitHub turns a space into a dot, so the file you
// downloaded had another name than the one that was built. system: windows, macos or linux (apps that are installed find
// their update by that word, pickPlatformAsset in lib/selfupdate.js); arch: x64 or arm64.
export function releaseFilename(version, system, arch, type) {
  return `${PKG_NAME}-${cleanVersion(version)}-${system}-${arch === 'arm64' || arch === 'aarch64' ? 'arm64' : 'x64'}.${type}`;
}

// Resolve build version from explicit --version, build/version.json (written by scripts/stamp-version.mjs),
// GITHUB_REF_NAME (when building a v* release tag), or package.json.
export function resolveVersion({ root = REPO_ROOT, versionOverride = '', env = process.env } = {}) {
  if (versionOverride) return cleanVersion(versionOverride);
  const stamp = readJsonSafe(path.join(root, 'build', 'version.json'));
  const pkg = readJsonSafe(path.join(root, 'package.json'));
  const semverTag = (v) => {
    const m = /^v(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/.exec(String(v || '').trim());
    return m ? m[1] : '';
  };
  if (stamp?.version && /^\d+\.\d+/.test(String(stamp.version))) return cleanVersion(stamp.version);
  const fromStampTag = semverTag(stamp?.branch);
  if (fromStampTag) return cleanVersion(fromStampTag);
  const fromEnvTag = semverTag(env?.GITHUB_REF_NAME);
  if (fromEnvTag) return cleanVersion(fromEnvTag);
  return cleanVersion(pkg?.version || '1.0.0');
}

// Parse standard CLI options: --app <dir>, --out <dir>, --version <ver>, --arch <arch>, --only <kind>, --help.
export function parseInstallerArgs(argv, defaults = {}) {
  const opts = {
    app: defaults.app || '',
    out: defaults.out || path.join(REPO_ROOT, 'dist'),
    version: defaults.version || '',
    arch: defaults.arch || '',
    only: defaults.only || 'all',
    help: false,
  };
  const takeValue = (flag, i) => {
    const val = argv[i + 1];
    if (val === undefined || val.startsWith('--')) throw new Error(`Missing value for ${flag}`);
    return val;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i] || '');
    if (a === '-h' || a === '--help') { opts.help = true; continue; }
    if (a === '--app') { opts.app = takeValue('--app', i++); continue; }
    if (a.startsWith('--app=')) { opts.app = a.slice(6); continue; }
    if (a === '--out') { opts.out = takeValue('--out', i++); continue; }
    if (a.startsWith('--out=')) { opts.out = a.slice(6); continue; }
    if (a === '--version') { opts.version = takeValue('--version', i++); continue; }
    if (a.startsWith('--version=')) { opts.version = a.slice(10); continue; }
    if (a === '--arch') { opts.arch = takeValue('--arch', i++); continue; }
    if (a.startsWith('--arch=')) { opts.arch = a.slice(7); continue; }
    if (a === '--only') { opts.only = takeValue('--only', i++); continue; }
    if (a.startsWith('--only=')) { opts.only = a.slice(7); continue; }
    throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

export function dirSizeBytes(dir) {
  let total = 0;
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) total += fs.statSync(full).size;
    }
  };
  walk(dir);
  return total;
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}
