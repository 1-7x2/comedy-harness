// Writes build/version.json (the commit this build comes from) just before `npm run package`, so the packaged app,
// which has no .git folder, can tell whether GitHub has a newer release (lib/selfupdate.js). Never fails a build.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stampVersion, compareVersions, highest } from './release/plan.mjs';
import { fetchReleaseTags } from '../lib/selfupdate.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim(); } catch { return ''; } };
const commit = git(['rev-parse', 'HEAD']);
const out = path.join(root, 'build', 'version.json');
if (!/^[0-9a-f]{40}$/.test(commit)) {
  console.log('stamp-version: no Git commit here; the app will check for updates from its source folder instead.');
} else {
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { return null; } })();
  const branch = process.env.GITHUB_REF_NAME || git(['rev-parse', '--abbrev-ref', 'HEAD']);
  // The release build is told its version. Any other build asks GitHub for the release tags first: `git pull origin main`
  // doesn't bring them, and a build of 1.0.36 called itself 1.0.35.
  if (!process.env.COMEDY_VERSION && !await fetchReleaseTags(root)) console.log('stamp-version: the release tags could not be fetched from GitHub, so the version is the newest one this folder knows.');
  // The version: what the release build was told (build.yml), the tag it is built from, the release an update goes to
  // (update.bat), or the newest release this commit comes after.
  const version = stampVersion({ told: process.env.COMEDY_VERSION, branch, updateTag: process.env.CH_UPDATE_TAG,
    described: git(['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*']), pkgVersion: pkg?.version });
  const url = git(['remote', 'get-url', 'origin']);
  const m = url.match(/github\.com[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  const data = {
    version,
    commit,
    branch,
    repo: m ? `${m[1]}/${m[2]}` : '1-7x2/comedy-harness',
    builtAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`stamp-version: ${version}, ${commit.slice(0, 7)} (${data.branch})`);
  const newest = highest(git(['tag', '--list', 'v*']).split(/\s+/)).replace(/^v/, '');
  if (!process.env.COMEDY_VERSION && compareVersions(newest, version) > 0) console.log(`stamp-version: GitHub has a newer release, ${newest}. This folder doesn't have it yet: run git pull, then build again.`);
}
