// Decides what a run of .github/workflows/build.yml is for: which version the setups get, and whether they are
// published. Node built-ins only; build.yml's first job runs it.
//
//   push to main        the next version, published as a GitHub release (a merged pull request = a release)
//   push of a tag v1.2.3  that version, published
//   pull request        the next version, built and checked the same way, never published
//   manual run          the next version, kept as downloads on the run for 3 days, never published
//
// The next version is the newest release plus one patch (1.0.4 -> 1.0.5). The label release/minor on the merged pull
// request makes it 1.1.0, release/major 2.0.0. A higher version in package.json wins, so a jump can also be made there.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// "v1.2.3" or "1.2.3" -> [1, 2, 3]; anything else (a prerelease, another tag) -> null.
export function parseVersion(raw) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(raw || '').trim());
  return m ? m.slice(1).map(Number) : null;
}
export function compareVersions(a, b) {
  const x = parseVersion(a) || [0, 0, 0]; const y = parseVersion(b) || [0, 0, 0];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
export const highest = (versions) => versions.filter((v) => parseVersion(v)).sort(compareVersions).at(-1) || '';

// How big the jump is, from the merged pull request's labels.
export function bumpFrom(labels = []) {
  const set = new Set(labels.map((l) => String(l).toLowerCase()));
  return set.has('release/major') ? 'major' : set.has('release/minor') ? 'minor' : 'patch';
}

export function nextVersion({ tags = [], pkgVersion = '1.0.0', bump = 'patch' } = {}) {
  const last = highest(tags);
  if (!last) return parseVersion(pkgVersion) ? pkgVersion.replace(/^v/, '') : '1.0.0';
  const [major, minor, patch] = parseVersion(last);
  const next = bump === 'major' ? `${major + 1}.0.0` : bump === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
  return compareVersions(pkgVersion, next) > 0 ? pkgVersion.replace(/^v/, '') : next;
}

// tagsHere: the version tags that already point at this commit (the run was started again after its release was made).
export function planRelease({ event = '', ref = '', tags = [], tagsHere = [], pkgVersion = '1.0.0', labels = [] } = {}) {
  const tag = /^refs\/tags\/(v.+)$/.exec(ref)?.[1] || '';
  if (tag) {
    if (!parseVersion(tag)) throw new Error(`"${tag}" is not a version tag like v1.2.3, so there is nothing to release.`);
    return { version: tag.slice(1), tag, publish: true };
  }
  const publish = event === 'push' && ref === 'refs/heads/main';
  const version = (publish && highest(tagsHere).replace(/^v/, '')) || nextVersion({ tags, pkgVersion, bump: bumpFrom(labels) });
  return { version, tag: `v${version}`, publish };
}

// "<sha>\trefs/tags/v1.0.0" lines (git ls-remote --tags); an annotated tag also has a ^{} line with its commit.
// The version build/version.json gets (scripts/stamp-version.mjs): what the release build was told (COMEDY_VERSION),
// the tag it is built from, the release an update goes to (CH_UPDATE_TAG), else the newest release this commit comes
// after or package.json's, whichever is higher.
export function stampVersion({ told = '', branch = '', updateTag = '', described = '', pkgVersion = '' } = {}) {
  const named = (v) => /^v?(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/.exec(String(v || '').trim())?.[1] || '';
  return named(told) || named(branch) || named(updateTag) || [named(described), named(pkgVersion)].filter(Boolean).sort(compareVersions).at(-1) || '1.0.0';
}
export function readTags(text, sha = '') {
  const tags = new Set(); const here = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^([0-9a-f]{40})\s+refs\/tags\/(v[^\s^]+)(\^\{\})?$/.exec(line.trim());
    if (!m || !parseVersion(m[2])) continue;
    tags.add(m[2]);
    if (sha && m[1] === sha) here.add(m[2]);
  }
  return { tags: [...tags], tagsHere: [...here] };
}

function main() {
  const env = process.env;
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  const { tags, tagsHere } = readTags(git('ls-remote', '--tags', 'origin', 'v*'), env.GITHUB_SHA);
  const pkgVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const labels = String(env.RELEASE_LABELS || '').split(/[\n,]/).map((l) => l.trim()).filter(Boolean);
  const plan = planRelease({ event: env.GITHUB_EVENT_NAME, ref: env.GITHUB_REF, tags, tagsHere, pkgVersion, labels });
  console.log(`Newest release: ${highest(tags) || 'none yet'}. This run builds ${plan.version} and ${plan.publish ? 'publishes it' : 'publishes nothing'}.`);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `version=${plan.version}\ntag=${plan.tag}\npublish=${plan.publish}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(`::error::${e.message || e}`); process.exit(1); }
}
