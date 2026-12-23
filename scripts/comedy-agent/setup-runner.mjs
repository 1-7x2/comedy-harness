// Cross-platform helper for inspecting Comedy Agent readiness and printing official GitHub self-hosted runner
// & optional Comedy Agent GitHub App setup instructions (Windows, macOS, Linux). Never downloads anything on its own.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, defaultConfigPath } from './config.mjs';
import { checkHealth, listModels, pickModel } from './ollama.mjs';

export function detectRepo(cwd = process.cwd()) {
  try {
    const out = execFileSync('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (out && out.includes('/')) return out;
  } catch { /* fall back to git remote */ }
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    const m = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/i.exec(url);
    if (m) return m[1];
  } catch { /* no remote */ }
  return '';
}

export function listRunners(repo, cwd = process.cwd()) {
  if (!repo) return { ok: false, runners: [], error: 'No GitHub repository found' };
  try {
    const raw = execFileSync('gh', ['api', `repos/${repo}/actions/runners`], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const data = JSON.parse(raw);
    const runners = (Array.isArray(data?.runners) ? data.runners : []).map((r) => ({
      id: r.id,
      name: r.name,
      os: r.os,
      status: r.status,
      busy: Boolean(r.busy),
      labels: (r.labels || []).map((l) => l.name),
    }));
    return { ok: true, runners, error: '' };
  } catch (err) {
    return { ok: false, runners: [], error: String(err.stderr || err.message || err).trim() };
  }
}

export function runnerGuide({ repo = 'OWNER/REPO', platform = process.platform, token = '<REGISTRATION_TOKEN>' } = {}) {
  const p = platform === 'win32' || platform === 'windows' ? 'windows'
    : platform === 'darwin' || platform === 'macos' ? 'macos'
      : 'linux';
  const url = `https://github.com/${repo}`;
  // The same last step everywhere but Windows (where GitHub CLI is named in full).
  const needs = '5. Your model server has to be running (or a role uses a cloud model), and Node.js 20 or newer and gh have to be installed and on PATH.';

  if (p === 'windows') {
    return {
      platform: 'windows',
      title: 'Windows: Self-Hosted Runner as a Windows Service',
      steps: [
        `1. Open https://github.com/${repo}/settings/actions/runners/new and pick Windows x64. A registration token also comes from this command:`,
        `   gh api -X POST repos/${repo}/actions/runners/registration-token --jq .token`,
        '2. Make a folder for the runner outside the repository, then download and check the newest actions-runner-win-x64 zip from GitHub’s runner page:',
        '   mkdir C:\\actions-runner; cd C:\\actions-runner',
        '3. Set it up with the comedy-agent label, so only Comedy Agent’s jobs run on this PC:',
        `   .\\config.cmd --url ${url} --token ${token} --labels comedy-agent --name comedy-agent-win`,
        '4. Install and start the Windows service with this command (update.bat does it too). It also writes COMEDY_AGENT_CONFIG into .env. To try the runner first, run .\\run.cmd instead.',
        '   npm run agent:service',
        '5. Your model server has to be running (or a role uses a cloud model), and Node.js 20 or newer and GitHub CLI (gh) have to be on PATH.',
      ],
    };
  }

  if (p === 'macos') {
    return {
      platform: 'macos',
      title: 'macOS: Self-Hosted Runner as a launchd Service',
      steps: [
        `1. Open https://github.com/${repo}/settings/actions/runners/new and pick macOS (ARM64 or x64).`,
        '2. Make a folder for the runner, then download and unpack the official runner archive in it:',
        '   mkdir -p ~/actions-runner && cd ~/actions-runner',
        '3. Set it up with the comedy-agent label:',
        `   ./config.sh --url ${url} --token ${token} --labels comedy-agent --name comedy-agent-mac`,
        '4. Try it with ./run.sh, or install it as a launchd service of your user:',
        '   ./svc.sh install && ./svc.sh start',
        needs,
      ],
    };
  }

  return {
    platform: 'linux',
    title: 'Linux: Self-Hosted Runner as a systemd Service',
    steps: [
      `1. Open https://github.com/${repo}/settings/actions/runners/new and pick Linux (x64 or ARM64).`,
      '2. Make a folder for the runner, then download and unpack the official runner archive in it:',
      '   mkdir -p ~/actions-runner && cd ~/actions-runner',
      '3. Set it up with the comedy-agent label:',
      `   ./config.sh --url ${url} --token ${token} --labels comedy-agent --name comedy-agent-linux`,
      '4. Try it with ./run.sh, or install it as a systemd service:',
      '   sudo ./svc.sh install "$USER" && sudo ./svc.sh start',
      needs,
    ],
  };
}

export function githubAppGuide({ repo = 'OWNER/REPO' } = {}) {
  return {
    title: 'Comedy Agent GitHub App by Hand',
    summary: 'The easy way is Create GitHub App above (or npm run agent:create-app): it makes comedy-agent[bot] from a GitHub App manifest and saves the secrets COMEDY_AGENT_APP_ID and COMEDY_AGENT_PRIVATE_KEY. By hand it goes like this:',
    steps: [
      '1. Open https://github.com/settings/apps/new',
      '2. GitHub App name: Comedy Agent. If someone has it already, pick another one, like Comedy Agent 1-7x2. GitHub makes the bot’s name from it by itself: comedy-agent[bot].',
      `3. Homepage URL: https://github.com/${repo}. Turn off Webhook → Active.`,
      '4. Repository permissions: Contents (Read and write), Pull requests (Read and write), Issues (Read and write), Actions (Read-only), Metadata (Read-only).',
      `5. Click Create GitHub App, write down the App ID, make a private key (.pem), and install the app on ${repo} only.`,
      '6. Save both as secrets of the repository:',
      `   gh secret set COMEDY_AGENT_APP_ID --repo ${repo} --body "<APP_ID>"`,
      `   gh secret set COMEDY_AGENT_PRIVATE_KEY --repo ${repo} < path/to/private-key.pem`,
    ],
  };
}

async function runCli() {
  const [cmd = 'status', ...rest] = process.argv.slice(2);
  const repo = detectRepo();
  if (cmd === 'status') {
    const cfg = loadConfig();
    const health = await checkHealth(cfg.ollamaUrl);
    const models = health.ok ? await listModels(cfg.ollamaUrl).catch(() => []) : [];
    const picked = pickModel({ config: cfg, role: 'reviewer', models });
    const runners = listRunners(repo);
    console.log(JSON.stringify({
      repo,
      configPath: defaultConfigPath(),
      config: cfg,
      ollama: health,
      installedModels: models.map((m) => m.name),
      activeReviewerModel: picked.model,
      runners,
    }, null, 2));
    return;
  }
  if (cmd === 'guide') {
    const osIdx = rest.indexOf('--os');
    const platform = osIdx >= 0 ? rest[osIdx + 1] : process.platform;
    let token = '<REGISTRATION_TOKEN>';
    if (rest.includes('--token') && repo) {
      token = execFileSync('gh', ['api', '-X', 'POST', `repos/${repo}/actions/runners/registration-token`, '--jq', '.token'], { encoding: 'utf8' }).trim();
    }
    const g = runnerGuide({ repo: repo || 'OWNER/REPO', platform, token });
    console.log(`${g.title}\n\n${g.steps.join('\n')}`);
    return;
  }
  if (cmd === 'app-guide') {
    const g = githubAppGuide({ repo: repo || 'OWNER/REPO' });
    console.log(`${g.title}\n\n${g.summary}\n\n${g.steps.join('\n')}`);
    return;
  }
  console.error('Usage: node scripts/comedy-agent/setup-runner.mjs <status|guide|app-guide> [--os windows|macos|linux] [--token]');
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
