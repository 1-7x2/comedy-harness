// Decides what a run of .github/workflows/build.yml is for: which version the setups get, and whether they are
// published. Node built-ins only; build.yml's first job runs it.
//
//   push to main          the next version, published as a GitHub release (a merged pull request = a release)
//   push of a tag v1.2.3  that version, published
//   pull request          the next version, built and checked the same way, never published
//   manual run            the next version, kept as downloads on the run for 3 days, never published; its commit shows
//                         the result (mark.mjs). Every release starts one on main's newest commit.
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

// Split label strings cleanly whether newline-, comma-, or space-separated.
export function parseLabels(raw) {
  if (Array.isArray(raw)) return raw.map((l) => String(l || '').trim()).filter(Boolean);
  return String(raw || '').split(/[\r\n,\s]+/).map((l) => l.trim()).filter(Boolean);
}

// How big the jump is, from the merged pull request's labels.
export function bumpFrom(labels = []) {
  const set = new Set(parseLabels(labels).map((l) => l.toLowerCase()));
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

export function renderPlanSummary({ plan, lastTag = '', bump = 'patch', labels = [], event = '', ref = '' } = {}) {
  const cleanLabels = parseLabels(labels);
  const lines = [
    '### Release Plan',
    '',
    '| Field | Value |',
    '| --- | --- |',
    `| Latest release | \`${lastTag || 'none yet'}\` |`,
    `| Planned version | \`${plan.version}\` (\`${plan.tag}\`) |`,
    `| Bump | \`${bump}\`${cleanLabels.length ? ` (labels: ${cleanLabels.map((l) => `\`${l}\``).join(', ')})` : ''} |`,
    `| Publish | ${plan.publish ? '**Yes** (merge to `main` or version tag)' : 'No (dry-run check)'} |`,
  ];
  if (event || ref) lines.push(`| Trigger | \`${event || '?'}\` on \`${ref || '?'}\` |`);
  return lines.join('\n');
}

function lsRemoteTags(git) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return git('ls-remote', '--tags', 'origin', 'v*');
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

function main() {
  const env = process.env;
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', timeout: 30000 });
  const { tags, tagsHere } = readTags(lsRemoteTags(git), env.GITHUB_SHA);
  const pkgVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  const labels = parseLabels(env.RELEASE_LABELS);
  const bump = bumpFrom(labels);
  const plan = planRelease({ event: env.GITHUB_EVENT_NAME, ref: env.GITHUB_REF, tags, tagsHere, pkgVersion, labels });
  const lastTag = highest(tags);
  const md = renderPlanSummary({ plan, lastTag, bump, labels, event: env.GITHUB_EVENT_NAME, ref: env.GITHUB_REF });
  console.log(`Newest release: ${lastTag || 'none yet'}. This run builds ${plan.version} and ${plan.publish ? 'publishes it' : 'publishes nothing'}.`);
  console.log('');
  console.log(md);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `version=${plan.version}\ntag=${plan.tag}\npublish=${plan.publish}\nbump=${bump}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(`::error::${e.message || e}`); process.exit(1); }
}
