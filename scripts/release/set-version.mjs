// Writes a release's number into package.json and package-lock.json, so a copy cloned or downloaded from GitHub says
// which release it is: `npm run app` prints package.json's number ("comedy-harness@1.0.25"), and so does a source
// ZIP without Git's tags. build.yml's release job runs it on main after it has published the release:
//
//   node scripts/release/set-version.mjs 1.0.25     prints "changed" or "unchanged"
//
// Only ever raises the number: a higher one already there (a jump made by hand) stays.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseVersion, compareVersions } from './plan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// package.json's own text with its top-level "version" set (its layout and line ends kept).
export function packageWithVersion(text, version) {
  const m = /^( {2}|\t)"version"\s*:\s*"([^"]*)"/m.exec(text);
  if (!m) throw new Error('package.json has no "version" line');
  if (compareVersions(m[2], version) >= 0 && parseVersion(m[2])) return text;
  return text.slice(0, m.index) + `${m[1]}"version": "${version}"` + text.slice(m.index + m[0].length);
}

// package-lock.json's text with its own number and its root package's set (npm writes it as JSON with two spaces).
export function lockWithVersion(text, version) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lock = JSON.parse(text);
  const root = lock.packages?.[''];
  const old = [lock.version, root?.version].filter(Boolean);
  if (old.length && old.every((v) => parseVersion(v) && compareVersions(v, version) >= 0)) return text;
  lock.version = version;
  if (root) root.version = version;
  return JSON.stringify(lock, null, 2).replace(/\n/g, eol) + eol;
}

export function setVersion(version, { root = ROOT } = {}) {
  if (!parseVersion(version)) throw new Error(`"${version}" is not a version like 1.2.3`);
  let changed = false;
  for (const [name, edit] of [['package.json', packageWithVersion], ['package-lock.json', lockWithVersion]]) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    const before = fs.readFileSync(file, 'utf8');
    const after = edit(before, version.replace(/^v/, ''));
    if (after !== before) { fs.writeFileSync(file, after); changed = true; }
  }
  return changed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(setVersion(process.argv[2] || '') ? 'changed' : 'unchanged'); } catch (e) { console.error(`::error::${e.message || e}`); process.exit(1); }
}
