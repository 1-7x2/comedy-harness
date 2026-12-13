// Cross-platform helper for inspecting ComedyAgent readiness and printing official GitHub self-hosted runner
// & optional ComedyAgent[bot] GitHub App setup instructions (Windows, macOS, Linux). Never downloads anything on its own.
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
  if (!repo) return { ok: false, runners: [], error: 'No GitHub repository detected.' };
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

  if (p === 'windows') {
    return {
      platform: 'windows',
      title: 'Windows self-hosted runner (PowerShell + Windows Service)',
      steps: [
        '1. Open https://github.com/' + repo + '/settings/actions/runners/new and choose Windows x64 (or run `gh api -X POST repos/' + repo + '/actions/runners/registration-token --jq .token` to get a registration token).',
        '2. Create a clean runner directory (outside the repo), e.g. `mkdir C:\\actions-runner; cd C:\\actions-runner` and download + verify the latest actions-runner-win-x64 zip from GitHub\'s runner page.',
        '3. Configure with the `comedy-agent` label so only ComedyAgent jobs run on your PC:',
        `   .\\config.cmd --url ${url} --token ${token} --labels comedy-agent --name comedy-agent-win`,
        '4. Run interactively to test (`.\\run.cmd`), OR configure as a Windows Service during `config.cmd` (run PowerShell as Administrator and answer Y to "run runner as service", using your user account so it reads `%USERPROFILE%\\.comedy-agent\\config.json`).',
        '5. Make sure Ollama is running (`http://127.0.0.1:11434`), Node.js 20+ and GitHub CLI (`gh`) are on PATH.',
      ],
    };
  }

  if (p === 'macos') {
    return {
      platform: 'macos',
      title: 'macOS self-hosted runner (launchd service)',
      steps: [
        '1. Open https://github.com/' + repo + '/settings/actions/runners/new and choose macOS (ARM64 or x64).',
        '2. Create `mkdir -p ~/actions-runner && cd ~/actions-runner`, download and extract the official runner archive.',
        '3. Configure with the `comedy-agent` label:',
        `   ./config.sh --url ${url} --token ${token} --labels comedy-agent --name comedy-agent-mac`,
        '4. Test with `./run.sh`, or install as a launchd user service:',
        '   ./svc.sh install && ./svc.sh start',
        '5. Make sure Ollama (`http://127.0.0.1:11434`), Node.js 20+ and `gh` are installed and on PATH.',
      ],
    };
  }

  return {
    platform: 'linux',
    title: 'Linux self-hosted runner (systemd service)',
    steps: [
      '1. Open https://github.com/' + repo + '/settings/actions/runners/new and choose Linux x64/ARM64.',
      '2. Create `mkdir -p ~/actions-runner && cd ~/actions-runner`, download and extract the official runner tarball.',
      '3. Configure with the `comedy-agent` label:',
      `   ./config.sh --url ${url} --token ${token} --labels comedy-agent --name comedy-agent-linux`,
      '4. Test with `./run.sh`, or install as a systemd service:',
      '   sudo ./svc.sh install "$USER" && sudo ./svc.sh start',
      '5. Make sure Ollama (`http://127.0.0.1:11434`), Node.js 20+ and `gh` are installed and on PATH.',
    ],
  };
}

export function githubAppGuide({ repo = 'OWNER/REPO' } = {}) {
  return {
    title: 'Optional: Give the bot its own ComedyAgent[bot] GitHub identity',
    summary: 'Out of the box, workflows work immediately with GITHUB_TOKEN (comments show as github-actions[bot] with a ComedyAgent header). To make comments, inline PR reviews, and auto-fix pushes appear natively as ComedyAgent[bot] (and automatically re-trigger Build setups on auto-fix pushes), register a free personal GitHub App:',
    steps: [
      '1. Open https://github.com/settings/apps/new',
      '2. GitHub App name: `ComedyAgent` (if taken globally, pick e.g. `ComedyAgent-1-7x2` — GitHub assigns `<slug>[bot]` automatically).',
      '3. Homepage URL: `https://github.com/' + repo + '` (uncheck Webhook -> Active).',
      '4. Repository permissions: Contents (Read & write), Pull requests (Read & write), Issues (Read & write), Actions (Read-only), Metadata (Read-only).',
      '5. Click "Create GitHub App", note the numeric App ID, generate a Private Key (.pem), and install the app on `' + repo + '` only.',
      '6. Save both as repository secrets:',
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
