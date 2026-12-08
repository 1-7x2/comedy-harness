// Writes build/version.json (the commit this build comes from) just before `npm run package`, so the packaged app,
// which has no .git folder, can tell whether GitHub's main branch is newer (lib/selfupdate.js). Never fails a build.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim(); } catch { return ''; } };
const commit = git(['rev-parse', 'HEAD']);
const out = path.join(root, 'build', 'version.json');
if (!/^[0-9a-f]{40}$/.test(commit)) {
  console.log('stamp-version: no Git commit here; the app will check for updates from its source folder instead.');
} else {
  const pkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { return null; } })();
  const branch = process.env.GITHUB_REF_NAME || git(['rev-parse', '--abbrev-ref', 'HEAD']);
  const tagMatch = /^v(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/.exec(branch);
  const version = tagMatch ? tagMatch[1] : String(pkg?.version || '1.0.0');
  const url = git(['remote', 'get-url', 'origin']);
  const m = url.match(/github\.com[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  const data = {
    version,
    commit,
    branch,
    repo: m ? `${m[1]}/${m[2]}` : 'VROOM-YAY/comedy-harness',
    builtAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`stamp-version: ${commit.slice(0, 7)} (${data.branch})`);
}
