#!/usr/bin/env node
// Comedy Agent terminal CLI: app, models, use, mode, review, status, runner-guide, app-guide.
// Node built-ins only (no packages). The Model Switcher app (./app.mjs) and the review engine
// (./review-engine.mjs) are loaded lazily so `--help` and the config commands work on their own.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_PORT, VALID_REVIEW_MODES, VALID_REVIEW_TOOLS, VALID_THINKING_MODES, cloudParts, crashLog, defaultConfigPath, isCloudModel, loadConfig, saveConfig, resetConfig } from './config.mjs';
import { checkHealth, listModels, listStrataModels, matchInstalledModel, pickModel } from './ollama.mjs';
import { addProviderKey, allCloudModels, cloudModelByName, cloudModelInfo, providerChoices, removeProviderKey } from './cloud.mjs';
import { keyProtection, keysPath, listConnections } from './keys.mjs';
import {
  prepareStrataStart,
  STRATA_TASK,
  listStrataProfiles,
  getStrataBackgroundStatus,
  installStrataBackgroundService,
  removeStrataBackgroundService,
  wakeStrata,
  stopStrata,
} from './strata.mjs';
import { detectRepo, githubAppGuide, listRunners, runnerGuide } from './setup-runner.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const CLI = 'node scripts/comedy-agent/cli.mjs';
const ROLES = ['default', 'reviewer', 'verifier', 'fixer'];
const BOOLEAN_FLAGS = new Set(['help', 'json', 'local', 'post', 'no-open', 'token', 'status', 'auto', 'dry-run', 'start-now', 'no-boot', 'cloud']);
const ROLE_ENV = {
  default: ['COMEDY_AGENT_MODEL', 'LLM_MODEL'],
  reviewer: ['COMEDY_AGENT_REVIEWER_MODEL'],
  verifier: ['COMEDY_AGENT_VERIFIER_MODEL'],
  fixer: ['COMEDY_AGENT_FIXER_MODEL'],
};

// ANSI colors only when a person is looking at a real terminal, so piped output stays clean.
const COLOR = !process.env.NO_COLOR && process.env.TERM !== 'dumb' && Boolean(process.stdout.isTTY);
function style(code) {
  return (text) => (COLOR ? `\x1b[${code}m${text}\x1b[0m` : String(text));
}
const bold = style('1');
const dim = style('2');
const red = style('31');
const green = style('32');
const yellow = style('33');
const cyan = style('36');

const out = (line = '') => process.stdout.write(`${line}\n`);
const ewrite = (line = '') => process.stderr.write(`${line}\n`);

const COMMANDS = [
  {
    name: 'app',
    summary: 'Start the Comedy Agent Model Switcher app in your browser.',
    usage: 'app [--port <n>] [--no-open] [--config <path>]',
    options: [
      ['--port <n>', `Port for the app UI (default ${DEFAULT_PORT}).`],
      ['--no-open', 'Do not open a browser window.'],
      ['--config <path>', 'Use a different config file for this run.'],
    ],
    examples: [`${CLI} app`, `${CLI} app --port 17500 --no-open`],
  },
  {
    name: 'models',
    summary: 'List the models on this PC and the roles that use them.',
    usage: 'models [--cloud] [--json]',
    options: [
      ['--cloud', 'Also list every model of the providers with a saved API key (see "keys").'],
      ['--json', 'Print machine-readable JSON instead of a table.'],
    ],
    examples: [`${CLI} models`, `${CLI} models --cloud`, `${CLI} models --json`],
  },
  {
    name: 'use',
    summary: 'Switch the model used by a role (on this PC, or a cloud model with a saved API key).',
    usage: 'use <model> [--role default|reviewer|verifier|fixer]',
    options: [
      ['--role <role>', `Role to update (default: default). One of: ${ROLES.join(', ')}.`],
    ],
    examples: [
      `${CLI} use qwen2.5-coder:7b --role reviewer`,
      `${CLI} use gemma4:e4b`,
      `${CLI} use cloud/openrouter/<model> --role reviewer`,
    ],
  },
  {
    name: 'keys',
    summary: 'Save, list or remove API keys of cloud providers (OpenAI, Anthropic, OpenRouter, ...).',
    usage: 'keys [--json] | keys providers | keys add <provider> [--url <address>] | keys remove <provider>',
    options: [
      ['--url <address>', 'The server\'s address, for providers that need one (custom, azure, cloudflare-*).'],
      ['--json', 'Print the saved providers as JSON (never the keys).'],
    ],
    examples: [
      `${CLI} keys add openrouter   (asks for the key without showing it)`,
      `${CLI} keys add custom --url http://127.0.0.1:1234/v1`,
      `${CLI} keys remove openrouter`,
    ],
  },
  {
    name: 'username',
    summary: 'Give a model a username: what GitHub shows instead of its full name (no two models share one).',
    usage: 'username <model> [<name>]',
    options: [],
    examples: [`${CLI} username qwen3.5:4b comedy-4b`, `${CLI} username qwen3.5:4b   (takes it away)`],
  },
  {
    name: 'mode',
    summary: 'Set how reviews run: hybrid, deep, or automated.',
    usage: 'mode <hybrid|deep|automated>',
    options: [],
    examples: [`${CLI} mode deep`, `${CLI} mode hybrid`],
  },
  {
    name: 'review',
    summary: 'Review a pull request, or the changes in this folder, and print Markdown.',
    usage: 'review [--pr <number>] [--local] [--post] [--model <name>] [--mode <hybrid|deep|automated>]',
    options: [
      ['--pr <number>', 'Review this pull request.'],
      ['--local', 'Review the current branch and uncommitted changes against main (default when --pr is omitted).'],
      ['--post', 'Publish the review to the pull request. Without it the review is a dry run.'],
      ['--model <name>', 'Use this model for the review (one on this PC, strata/..., or cloud/...).'],
      ['--mode <mode>', 'Review mode for this run only: hybrid, deep, or automated.'],
    ],
    examples: [
      `${CLI} review --local`,
      `${CLI} review --pr 42`,
      `${CLI} review --pr 42 --post --mode deep`,
    ],
  },
  {
    name: 'status',
    summary: 'Check the model server, the saved config, models, the repo, and runners.',
    usage: 'status',
    options: [],
    examples: [`${CLI} status`],
  },
  {
    name: 'runner-guide',
    summary: 'Print the self-hosted GitHub Actions runner setup guide.',
    usage: 'runner-guide [--os windows|macos|linux] [--token]',
    options: [
      ['--os <os>', 'Guide for another OS (default: this machine).'],
      ['--token', 'Mint a fresh registration token with the GitHub CLI (needs `gh` and a detected repo).'],
    ],
    examples: [
      `${CLI} runner-guide`,
      `${CLI} runner-guide --os windows --token`,
    ],
  },
  {
    name: 'app-guide',
    summary: 'Print the optional Comedy Agent GitHub App guide.',
    usage: 'app-guide',
    options: [],
    examples: [`${CLI} app-guide`],
  },
  {
    name: 'create-app',
    summary: '1-click GitHub App registration to activate comedy-agent[bot] identity.',
    usage: 'create-app [--name <name>] [--org <org>] [--no-open] [--status]',
    options: [
      ['--name <name>', 'GitHub App name (default: Comedy Agent).'],
      ['--org <org>', 'Register under a GitHub organization instead of your personal account.'],
      ['--no-open', 'Print the registration address instead of opening the browser.'],
      ['--status', 'Check whether COMEDY_AGENT_APP_ID and COMEDY_AGENT_PRIVATE_KEY are set.'],
    ],
    examples: [`${CLI} create-app`, `${CLI} create-app --status`],
  },
  {
    name: 'install-service',
    summary: 'Install or start the self-hosted runner background service and Strata auto-start (Windows/macOS/Linux).',
    usage: 'install-service [--auto] [--status] [--dry-run] [--runner-dir <path>]',
    options: [
      ['--auto', 'Silent/non-fatal mode used by update.bat when no runner is present.'],
      ['--status', 'Show the runner service and Strata background status as JSON.'],
      ['--dry-run', 'Show what would be installed without modifying services.'],
      ['--runner-dir <path>', 'Custom actions-runner directory (defaults to C:\\actions-runner or ~/actions-runner).'],
    ],
    examples: [`${CLI} install-service`, `${CLI} install-service --status`],
  },
  {
    name: 'strata',
    summary: 'Manage Strata background auto-start, wake/stop Strata, or inspect profiles.',
    usage: 'strata <status|wake|stop|install-service|remove-service> [--profile <id>] [--start-now] [--no-boot] [--dry-run] [--json]',
    options: [
      ['--profile <id>', 'Saved Strata profile ID to start/register (default: auto-detect by port).'],
      ['--start-now', 'Also wake Strata in the background right after installing auto-start.'],
      ['--no-boot', 'Register on-demand wake only without starting at boot/sign-in.'],
      ['--dry-run', 'Preview what would be installed without changing OS startup tasks.'],
      ['--json', 'Print JSON output.'],
    ],
    examples: [
      `${CLI} strata status`,
      `${CLI} strata install-service --start-now`,
      `${CLI} strata wake`,
      `${CLI} strata stop`,
    ],
  },
  {
    name: 'config',
    summary: 'Show, update, or reset any Comedy Agent setting.',
    usage: 'config [--json] | config set <key> <value> | config reset',
    options: [
      ['--json', 'Print saved config as JSON.'],
    ],
    examples: [
      `${CLI} config`,
      `${CLI} config set temperature 0.1`,
      `${CLI} config set strataStartOnBoot true`,
      `${CLI} config reset`,
    ],
  },
];

function findCommand(name) {
  return COMMANDS.find((c) => c.name === name) || null;
}

function printHelp(name = '') {
  const command = name ? findCommand(name) : null;
  if (!command) {
    out(`${bold('Comedy Agent')} - PR reviewer and auto-fixer on your own PC, with models on it or from the cloud, and its Model Switcher app.`);
    out();
    out(`${bold('Usage')}  ${CLI} <command> [options]`);
    out();
    out(bold('Commands'));
    const width = Math.max(...COMMANDS.map((c) => c.name.length));
    for (const c of COMMANDS) out(`  ${green(c.name.padEnd(width))}  ${c.summary}`);
    out();
    out(bold('Options'));
    out(`  ${cyan('-h, --help'.padEnd(12))}  Show this help, or the help for one command.`);
    out();
    out(bold('Examples'));
    for (const example of [
      `${CLI} models`,
      `${CLI} use qwen2.5-coder:7b --role reviewer`,
      `${CLI} review --local`,
      `${CLI} review --pr 42 --post`,
    ]) out(`  ${dim(example)}`);
    out();
    out(`${dim('Config file:')} ${defaultConfigPath()}`);
    out(`${dim('More help:')} ${CLI} <command> --help`);
    return;
  }

  out(`${bold(`Comedy Agent ${command.name}`)} - ${command.summary}`);
  out();
  out(`${bold('Usage')}  ${CLI} ${command.usage}`);
  if (command.options.length) {
    out();
    out(bold('Options'));
    const width = Math.max(...command.options.map(([flag]) => flag.length));
    for (const [flag, text] of command.options) out(`  ${cyan(flag.padEnd(width))}  ${text}`);
  }
  if (command.examples.length) {
    out();
    out(bold('Examples'));
    for (const example of command.examples) out(`  ${dim(example)}`);
  }
}

function parseArgs(argv) {
  const flags = new Map();
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const key = (eq === -1 ? arg.slice(2) : arg.slice(2, eq)).toLowerCase();
    if (eq !== -1) {
      flags.set(key, arg.slice(eq + 1));
      continue;
    }
    const next = argv[i + 1];
    if (!BOOLEAN_FLAGS.has(key) && next !== undefined && !next.startsWith('-')) {
      flags.set(key, next);
      i++;
    } else {
      flags.set(key, true);
    }
  }
  return { flags, positionals };
}

const on = (flags, name) => flags.has(name) && flags.get(name) !== 'false';

function valueOf(flags, name) {
  const value = flags.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function usageError(commandName, message) {
  ewrite(`${red('Error:')} ${message}`);
  const command = findCommand(commandName);
  if (command) ewrite(`${dim('Usage:')} ${CLI} ${command.usage}`);
  return 1;
}

function shorten(text, max = 300) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}...` : clean;
}

function formatGb(bytes) {
  const gb = Number(bytes) / (1024 ** 3);
  if (!Number.isFinite(gb) || gb <= 0) return '0';
  if (gb < 0.01) return '<0.01';
  return gb.toFixed(gb >= 10 ? 1 : 2);
}

function memoryStatus(model) {
  if (model.server === 'cloud') return 'cloud';
  if (!model.loaded) return 'not loaded';
  if (model.sizeVram > 0) return `GPU ${formatGb(model.sizeVram)} GB`;
  return 'in memory';
}

// Which model each role really uses right now: the saved pick, or the auto-picked fallback.
function activeRolesByModel(config, models) {
  const roles = new Map();
  for (const role of ROLES) {
    const picked = pickModel({ config, role, models });
    if (!picked.model) continue;
    const list = roles.get(picked.model) || [];
    list.push(role);
    roles.set(picked.model, list);
  }
  return roles;
}

function missingRoleModels(config, models) {
  return ROLES
    .map((role) => ({ role, wanted: String(config.models?.[role] || '').trim() }))
    .filter(({ wanted }) => wanted && !matchInstalledModel(wanted, models));
}

function modelSummary(model) {
  const bits = [
    model.parameterSize,
    model.quantization,
    model.size ? `${formatGb(model.size)} GB` : '',
    model.capabilities.join('/'),
  ].filter(Boolean);
  return bits.length ? ` (${bits.join(', ')})` : '';
}

function ollamaDown(config, err) {
  ewrite(`${red('Error:')} The model server doesn’t answer at ${config.ollamaUrl}.`);
  ewrite(`  ${shorten(err?.message || err)}`);
  ewrite('  Start it with: ollama serve');
  ewrite('  Or point Comedy Agent elsewhere: COMEDY_AGENT_OLLAMA_URL=http://host:11434');
  return 1;
}

async function loadSibling(file, label) {
  const full = path.join(HERE, file);
  if (!fs.existsSync(full)) {
    throw new Error(`${label} is missing (${path.relative(REPO_ROOT, full)}). Use a full checkout of the repository.`);
  }
  return import(pathToFileURL(full).href);
}

function gitOut(args) {
  try {
    return execFileSync('git', args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15000,
    }).trim();
  } catch {
    return '';
  }
}

function detectMainBranch() {
  const ref = gitOut(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  const name = ref.replace(/^origin\//, '').trim();
  return name || 'main';
}

function progressText(event) {
  if (typeof event === 'string') return event.trim();
  if (!event || typeof event !== 'object') return '';
  const text = String(event.message || event.msg || event.text || event.detail || '').trim();
  const stage = String(event.stage || event.step || event.phase || '').trim();
  if (text && stage) return `${stage}: ${text}`;
  return text || stage;
}

function renderMarkdown(result) {
  if (result == null) return '';
  if (typeof result === 'string') return result;
  if (typeof result !== 'object') return '';
  for (const key of ['summaryBody', 'markdown', 'summary', 'body', 'comment', 'review']) {
    if (typeof result[key] === 'string' && result[key].trim()) return result[key];
  }
  if (result.post && typeof result.post.summaryBody === 'string' && result.post.summaryBody.trim()) return result.post.summaryBody;
  if (result.report && typeof result.report.markdown === 'string') return result.report.markdown;
  return '';
}

function printModelTable(models, rolesByModel, usernames = {}) {
  const hasNames = Object.keys(usernames || {}).length > 0;
  const header = ['MODEL', ...(hasNames ? ['USERNAME'] : []), 'ROLES', 'PARAMS', 'QUANT', 'DISK GB', 'MEMORY', 'CAPABILITIES'];
  const rows = models.map((model) => {
    const roles = rolesByModel.get(model.name) || [];
    const uname = usernames?.[model.name] ? `@${usernames[model.name]}` : '-';
    return {
      used: roles.length > 0,
      cells: [
        model.name,
        ...(hasNames ? [uname] : []),
        roles.length ? roles.join(', ') : '-',
        model.parameterSize || '-',
        model.quantization || '-',
        model.size ? formatGb(model.size) : '-',
        memoryStatus(model),
        model.capabilities.length ? model.capabilities.join(', ') : '-',
      ],
    };
  });
  const widths = header.map((title, i) => Math.max(title.length, ...rows.map((row) => row.cells[i].length)));
  const render = (cells, strongFirst = false) => cells
    .map((cell, i) => {
      const padded = i === cells.length - 1 ? cell : cell.padEnd(widths[i]);
      return strongFirst && i === 0 ? bold(padded) : padded;
    })
    .join('  ');
  out(bold(render(header)));
  for (const row of rows) out(render(row.cells, row.used));
}

async function commandApp(flags) {
  const config = loadConfig();
  let port = config.port;
  if (flags.has('port')) {
    const raw = valueOf(flags, 'port');
    port = Number(raw);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      return usageError('app', `--port needs a number between 1024 and 65535 (got "${raw || 'nothing'}").`);
    }
  }
  const configPath = valueOf(flags, 'config') ? path.resolve(valueOf(flags, 'config')) : defaultConfigPath();
  const { startApp } = await loadSibling('app.mjs', 'The Comedy Agent app');
  // startApp prints its own URL/config banner; the CLI only adds the arguments.
  await startApp({
    port,
    openBrowser: !on(flags, 'no-open'),
    autoWakeStrata: true,
    configPath,
    repoDir: REPO_ROOT,
  });
  return 0;
}

// This PC's models, and those of the providers with a saved key (cloud). With the model server down, the cloud models alone.
async function everyModel(config) {
  const cloud = await allCloudModels();
  let own = [];
  try { own = await listModels(config.ollamaUrl, { strataUrl: config.strataUrl }); } catch (err) { if (!cloud.models.length) throw err; }
  return { own, cloud, models: [...own, ...cloud.models] };
}

async function commandModels(flags) {
  const config = loadConfig();
  let models; let cloud;
  try {
    const all = await everyModel(config);
    cloud = all.cloud;
    const used = Object.values(config.models);
    models = on(flags, 'cloud') || on(flags, 'json') ? all.models : all.models.filter((m) => m.server !== 'cloud' || used.includes(m.name));
  } catch (err) {
    return ollamaDown(config, err);
  }

  if (on(flags, 'json')) {
    const rolesByModel = activeRolesByModel(config, models);
    const payload = {
      configPath: defaultConfigPath(),
      ollamaUrl: config.ollamaUrl,
      reviewMode: config.reviewMode,
      roles: { ...config.models },
      models: models.map((model) => ({ ...model, roles: rolesByModel.get(model.name) || [] })),
    };
    out(JSON.stringify(payload, null, 2));
    return 0;
  }

  out(`${bold('Ollama models')} ${dim(`at ${config.ollamaUrl}`)}`);
  out(`  ${dim('Review mode:')} ${config.reviewMode}   ${dim('Installed:')} ${models.filter((m) => m.server !== 'cloud').length}`);
  for (const p of cloud.providers) out(`  ${dim(`${p.name}:`)} ${p.count} models${on(flags, 'cloud') ? '' : dim('  (models --cloud lists them)')}${p.error ? yellow(`  ${shorten(p.error, 160)}`) : ''}`);

  if (!models.length) {
    out();
    out(yellow('There is no model on this PC yet.'));
    out(`  Pull one with: ${cyan('ollama pull gemma4:e4b')}`);
    out(`  Then pick it:  ${CLI} use gemma4:e4b --role reviewer`);
    return 0;
  }

  out();
  printModelTable(models, activeRolesByModel(config, models), config.usernames);

  const missing = missingRoleModels(config, models);
  if (missing.length) {
    out();
    out(yellow('Roles set to a model that isn’t here:'));
    for (const { role, wanted } of missing) {
      out(`  ${role} is set to "${wanted}". ${isCloudModel(wanted) ? `Save its API key with: ${CLI} keys add ${cloudParts(wanted)?.provider || '<provider>'}` : `Install it with: ollama pull ${wanted}`}`);
    }
  }

  out();
  out(`${dim('Roles are saved in')} ${defaultConfigPath()}`);
  out(`${dim('Switch one with')} ${CLI} use <model> --role <${ROLES.join('|')}>`);
  return 0;
}

async function commandUse(flags, positionals) {
  const wanted = String(positionals[1] || '').trim();
  if (!wanted) return usageError('use', 'Which model? Pass a model name, e.g. "use gemma4:e4b --role reviewer".');
  const role = (valueOf(flags, 'role') || 'default').toLowerCase();
  if (!ROLES.includes(role)) {
    return usageError('use', `Unknown role "${role}". Use one of: ${ROLES.join(', ')}.`);
  }

  const config = loadConfig();
  let models;
  try {
    models = isCloudModel(wanted) ? (await allCloudModels()).models : await listModels(config.ollamaUrl, { strataUrl: config.strataUrl });
  } catch (err) {
    return ollamaDown(config, err);
  }

  const match = matchInstalledModel(wanted, models) || cloudModelByName(wanted);
  if (!match && isCloudModel(wanted)) {
    ewrite(`${red('Error:')} There is no API key for "${cloudParts(wanted)?.provider || wanted}" yet.`);
    ewrite(`  Save it with: ${CLI} keys add ${cloudParts(wanted)?.provider || '<provider>'}`);
    return 1;
  }
  if (!match) {
    ewrite(`${red('Error:')} "${wanted}" is not on this PC (asked ${config.ollamaUrl}).`);
    if (models.length) {
      ewrite(`  ${bold('Installed models')}`);
      for (const model of models) ewrite(`    ${model.name}${modelSummary(model)}`);
      ewrite(`  Pull "${wanted}" with: ollama pull ${wanted}`);
    } else {
      ewrite('  No models are installed yet. Pull one with: ollama pull gemma4:e4b');
    }
    return 1;
  }

  const previous = String(config.models[role] || '').trim();
  const saved = saveConfig({ models: { [role]: match.name }, ...(match.server === 'cloud' ? { cloudModels: { [match.name]: cloudModelInfo(match) } } : {}) });
  out(`${green('Updated')} ${role} model -> ${bold(match.name)}${modelSummary(match)}${previous && previous !== match.name ? dim(` (was ${previous})`) : ''}`);
  if (match.server === 'cloud') out(yellow(`  The code a review or fix reads is sent to ${match.provider}, which bills your key.`));
  // A Strata model: how a review starts Strata when it isn't running (strata.mjs).
  if (match.server === 'strata' && saved.config.strataAutoStart !== false) {
    const prep = await prepareStrataStart(saved.config);
    if (prep.profile && prep.profile !== saved.config.strataProfile) saveConfig({ strataProfile: prep.profile });
    if (prep.ok) out(`  ${dim('Strata')}    a review starts profile ${prep.profile} when Strata isn't running${prep.task ? ` (as the runner service, through the Scheduled Task "${STRATA_TASK}")` : ''}`);
    else out(yellow(`  Strata: ${prep.error}`));
  }
  out(`  ${dim('Saved to')} ${saved.path}`);
  out(`  ${dim('Roles:')} ${ROLES.map((r) => `${r} ${saved.config.models[r] || 'auto'}`).join('  ·  ')}`);

  const overriding = ROLE_ENV[role].filter((name) => String(process.env[name] || '').trim());
  if (overriding.length) {
    out(yellow(`  Note: ${overriding[0]} is set in this shell and overrides the saved value until you unset it.`));
  }
  return 0;
}

// A key from the keyboard without showing it, or from a pipe. Never from the command line, which other programs can see.
async function readSecret(question) {
  const { stdin } = process;
  if (!stdin.isTTY) {
    let text = '';
    for await (const part of stdin) text += part;
    return text.trim();
  }
  process.stdout.write(question);
  stdin.setRawMode(true); stdin.setEncoding('utf8'); stdin.resume();
  return new Promise((resolve) => {
    let text = '';
    const done = (value) => { stdin.off('data', read); stdin.setRawMode(false); stdin.pause(); out(); resolve(value.trim()); };
    const read = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done(text);
        if (ch === '\u0003' || ch === '\u001b') return done('');
        if (ch === '\b' || ch === '\u007f') text = text.slice(0, -1); else text += ch;
      }
    };
    stdin.on('data', read);
  });
}

async function commandKeys(flags, positionals) {
  const action = String(positionals[1] || 'list').toLowerCase();
  const provider = String(positionals[2] || '').trim().toLowerCase();
  const file = keysPath();
  if (action === 'list') {
    const saved = listConnections(file);
    if (on(flags, 'json')) { out(JSON.stringify({ file, saved }, null, 2)); return 0; }
    out(bold('API keys'));
    if (!saved.length) out(`  ${dim('None saved. Add one with:')} ${CLI} keys add <provider>`);
    for (const c of saved) out(`  ${c.name} ${dim(`(${c.id})`)}  ${c.hasKey ? `key ending in ${c.hint || '...'}` : 'no key'}  ${dim(c.baseUrl)}`);
    out(`  ${dim(keyProtection())}`);
    out(`  ${dim('File:')} ${file}`);
    return 0;
  }
  const choices = await providerChoices();
  if (action === 'providers') {
    for (const p of choices) out(`  ${green(p.id.padEnd(28))}${p.name}${p.keyUrl ? dim(`  ${p.keyUrl}`) : ''}${p.needsUrl ? dim('  (needs --url)') : ''}`);
    return 0;
  }
  if (action === 'add') {
    const p = choices.find((x) => x.id === provider);
    if (!p) return usageError('keys', `${provider ? `"${provider}" isn't a provider I know` : 'Which provider?'} "keys providers" lists them.`);
    const baseUrl = valueOf(flags, 'url');
    if (p.needsUrl && !baseUrl) return usageError('keys', `${p.name} needs its address: --url ${p.baseUrl}`);
    const key = await readSecret(`API key for ${p.name}${p.keyOptional ? ' (Enter for none)' : ''} (it isn't shown): `);
    const added = await addProviderKey({ provider, key, baseUrl });
    if (!added.ok) { ewrite(`${red('Error:')} ${added.error}`); return 1; }
    out(`${green('Saved')} the ${p.name} key. ${added.note || `${added.count} models: ${CLI} models --cloud`}`);
    out(`  ${dim('Pick one with')} ${CLI} use cloud/${p.id}/<model> --role <${ROLES.join('|')}>`);
    return 0;
  }
  if (action === 'remove') {
    if (!provider) return usageError('keys', 'Which provider\'s key?');
    const { removed, cleared } = removeProviderKey(provider);
    if (!removed) { ewrite(`${red('Error:')} There is no saved key for "${provider}".`); return 1; }
    out(`${green('Removed')} the key of ${provider}.${cleared.length ? ` Back to automatic: ${cleared.join(', ')}.` : ''}`);
    return 0;
  }
  return usageError('keys', `Unknown action "${action}".`);
}

async function commandUsername(positionals) {
  const model = String(positionals[1] || '').trim();
  if (!model) return usageError('username', 'Which model? e.g. "username qwen3.5:4b comedy-4b".');
  const name = String(positionals[2] || '').trim();
  let saved;
  try { saved = saveConfig({ usernames: { [model]: name } }); } catch (err) { ewrite(`${red('Error:')} ${err.message}`); return 1; }
  const now = saved.config.usernames[model] || '';
  out(now ? `${green('Username')} ${bold(now)} for ${model}: GitHub shows it instead of the model's name.` : `${model} has no username now: GitHub shows its full name.`);
  out(`  ${dim('Saved to')} ${saved.path}`);
  return 0;
}

async function commandMode(flags, positionals) {
  const mode = String(positionals[1] || '').trim().toLowerCase();
  if (!mode) return usageError('mode', `Which mode? Use one of: ${VALID_REVIEW_MODES.join(', ')}.`);
  if (!VALID_REVIEW_MODES.includes(mode)) {
    return usageError('mode', `Unknown review mode "${mode}". Use one of: ${VALID_REVIEW_MODES.join(', ')}.`);
  }

  const config = loadConfig();
  if (config.reviewMode === mode) {
    out(`Review mode is already ${bold(mode)}.`);
    out(`  ${dim('Config:')} ${defaultConfigPath()}`);
    return 0;
  }

  const saved = saveConfig({ reviewMode: mode });
  out(`${green('Review mode')} -> ${bold(mode)} ${dim(`(was ${config.reviewMode})`)}`);
  out(`  ${dim('Saved to')} ${saved.path}`);
  if (String(process.env.COMEDY_AGENT_REVIEW_MODE || '').trim()) {
    out(yellow('  Note: COMEDY_AGENT_REVIEW_MODE is set in this shell and overrides the saved mode until you unset it.'));
  }
  return 0;
}

async function commandReview(flags) {
  const config = loadConfig();
  const hasPr = flags.has('pr');
  const wantsLocal = on(flags, 'local');
  if (hasPr && wantsLocal) return usageError('review', 'Use either --pr <number> or --local, not both.');
  const localOnly = !hasPr;

  let pr;
  if (hasPr) {
    const raw = valueOf(flags, 'pr');
    pr = Number(raw);
    if (!Number.isInteger(pr) || pr <= 0) return usageError('review', `--pr needs a pull request number (got "${raw || 'nothing'}").`);
  }

  if (flags.has('mode')) {
    const mode = valueOf(flags, 'mode').toLowerCase();
    if (!VALID_REVIEW_MODES.includes(mode)) {
      return usageError('review', `Unknown review mode "${mode || 'nothing'}". Use one of: ${VALID_REVIEW_MODES.join(', ')}.`);
    }
    config.reviewMode = mode;
  }

  if (flags.has('model')) {
    const model = valueOf(flags, 'model');
    if (!model) return usageError('review', '--model needs the name of a model.');
    config.models.default = model;
    config.models.reviewer = model;
    config.models.verifier = model;
    config.models.fixer = model;
  }

  if (localOnly && on(flags, 'post')) {
    return usageError('review', '--post needs --pr <number>; a review of this folder has no pull request to publish to.');
  }

  const repo = detectRepo(REPO_ROOT);
  if (!localOnly && !repo) {
    return usageError('review', 'Could not detect a GitHub repository. Run inside the repo with `gh` installed or an origin remote.');
  }

  const dryRun = !on(flags, 'post');
  const main = detectMainBranch();
  const sha = localOnly ? gitOut(['rev-parse', 'HEAD']) : '';
  const { runPr } = await loadSibling('review-engine.mjs', 'The review engine');

  const model = config.models.reviewer || config.models.default || 'auto';
  ewrite(`${bold(localOnly ? 'Reviewing the changes in this folder' : `Reviewing PR #${pr}`)}${repo ? dim(` in ${repo}`) : ''}`);
  ewrite(`  ${dim(`model ${model} · mode ${config.reviewMode} · main ${main} · ${dryRun ? 'dry run (add --post to publish)' : 'will publish'}`)}`);
  ewrite('');

  const result = await runPr({
    repo,
    pr,
    sha,
    base: '',
    main,
    cwd: REPO_ROOT,
    config,
    dryRun,
    localOnly,
    onProgress: (event) => {
      const line = progressText(event);
      if (line) ewrite(`${dim('->')} ${line}`);
    },
  });

  const markdown = renderMarkdown(result);
  if (markdown) process.stdout.write(markdown.endsWith('\n') ? markdown : `${markdown}\n`);
  if (dryRun && markdown) ewrite(`\n${dim('Dry run: nothing was posted. Add --post to publish this review.')}`);
  if (result && typeof result === 'object' && result.ok === false) return 1;
  return 0;
}

async function commandStatus() {
  const config = loadConfig();
  const configPath = defaultConfigPath();

  out(bold('Comedy Agent status'));
  out();
  out(bold('Config'));
  out(`  ${dim('File')}      ${configPath}`);
  out(`  ${dim('Review')}    ${config.reviewMode}`);
  out(`  ${dim('Thinking')}  ${config.thinking}   ${dim('Auto-fix')} ${config.autoFix ? 'on' : 'off'}   ${dim('Port')} ${config.port}`);
  out(`  ${dim('Models')}    ${ROLES.map((role) => `${role} ${config.models[role] || 'auto'}`).join('  ·  ')}`);

  out();
  out(bold('Model server'));
  out(`  ${dim('URL')}       ${config.ollamaUrl}`);
  const health = await checkHealth(config.ollamaUrl);
  if (!health.ok) {
    out(`  ${dim('Status')}    ${red('not reachable')} ${dim(`(${shorten(health.error, 200)})`)}`);
    out(`  ${dim('Start it with: ollama serve')}`);
  } else {
    out(`  ${dim('Status')}    ${green('running')}${health.version ? dim(` (version ${health.version})`) : ''}`);
    let models = [];
    let modelError = null;
    let cloudModels = [];
    try {
      models = await listModels(config.ollamaUrl, { strataUrl: config.strataUrl });
      cloudModels = (await allCloudModels()).models;
    } catch (err) {
      modelError = err;
    }
    if (modelError) {
      out(`  ${dim('Models')}    ${yellow('could not be listed')} ${dim(shorten(modelError.message || modelError, 200))}`);
    } else if (!models.length) {
      out(`  ${dim('Models')}    none installed - pull one with: ollama pull gemma4:e4b`);
    } else {
      out(`  ${dim('Models')}    ${models.length} installed: ${models.map((model) => model.name).join(', ')}`);
      for (const role of ROLES) {
        const picked = pickModel({ config, role, models: [...models, ...cloudModels] });
        const note = picked.warning ? dim(` (${picked.warning})`) : '';
        out(`  ${dim(role.padEnd(9))}${picked.model || 'none'}${note}`);
      }
    }
  }

  out();
  out(bold('Strata'));
  out(`  ${dim('URL')}       ${config.strataUrl || 'disabled'}`);
  if (config.strataUrl) {
    const sModels = await listStrataModels(config.strataUrl).catch(() => []);
    out(`  ${dim('Status')}    ${sModels.length ? green(`running (${sModels.length} model${sModels.length === 1 ? '' : 's'})`) : yellow('not running')}`);
    const bg = getStrataBackgroundStatus(config);
    out(`  ${dim('Auto-boot')} ${config.strataStartOnBoot ? green('on') : yellow('off')}   ${dim('Wake on review')} ${config.strataAutoStart ? green('on') : yellow('off')}`);
    out(`  ${dim('Bg task')}   ${bg.installed ? green(`${bg.name} (${bg.atLogon ? 'at sign-in + wake' : bg.state})`) : yellow('not installed')}${bg.profile ? dim(` · profile ${bg.profile}`) : ''}`);
  }
  const keys = listConnections(keysPath());
  if (keys.length) {
    out();
    out(bold('API keys'));
    for (const c of keys) out(`  ${c.name}  ${dim(c.hasKey ? `key ending in ${c.hint || '...'}` : 'no key')}`);
  }
  const unameEntries = Object.entries(config.usernames || {});
  if (unameEntries.length) {
    out();
    out(bold('Model Usernames'));
    for (const [m, u] of unameEntries) out(`  ${m}  ->  ${cyan(`@${u}`)}`);
  }

  out();
  out(bold('GitHub'));
  const repo = detectRepo(REPO_ROOT);
  if (!repo) {
    out(`  ${dim('Repository')}  ${yellow('not detected')} ${dim('(install `gh`, or add an origin remote)')}`);
    out(`  ${dim('Runners')}     skipped ${dim('(see "runner-guide" for optional self-hosted runners)')}`);
    return 0;
  }
  out(`  ${dim('Repository')}  ${repo}`);
  const runners = listRunners(repo, REPO_ROOT);
  if (!runners.ok) {
    out(`  ${dim('Runners')}     ${yellow('unavailable')} ${dim(shorten(runners.error, 240))}`);
  } else if (!runners.runners.length) {
    out(`  ${dim('Runners')}     none ${dim('(optional: see "runner-guide")')}`);
  } else {
    out(`  ${dim('Runners')}     ${runners.runners.length}`);
    for (const runner of runners.runners) {
      const state = [runner.status, runner.busy ? 'busy' : 'idle'].filter(Boolean).join(', ');
      out(`    ${runner.name}  ${state}  ${dim(runner.labels.join(', '))}`);
    }
  }
  try {
    const { checkGitHubAppSecrets } = await loadSibling('create-github-app.mjs', 'GitHub App setup');
    const appStatus = checkGitHubAppSecrets({ repo, cwd: REPO_ROOT });
    if (appStatus.configured) {
      out(`  ${dim('GitHub App')}  ${green('configured')}${appStatus.botLogin ? ` (${appStatus.botLogin})` : ''}`);
    } else if (appStatus.ok) {
      out(`  ${dim('GitHub App')}  not set ${dim('(run `create-app` to enable comedy-agent[bot])')}`);
    }
  } catch { /* ignore */ }
  try {
    const { getServiceStatus } = await loadSibling('install-service.mjs', 'Runner service installer');
    const svc = getServiceStatus();
    if (svc.runnerFound) {
      const color = svc.running ? green : yellow;
      out(`  ${dim('Service')}     ${color(svc.status)} ${dim(`(${svc.runnerDir})`)}`);
    }
  } catch { /* ignore */ }
  return 0;
}

async function commandRunnerGuide(flags) {
  const platform = (valueOf(flags, 'os') || process.platform).toLowerCase();
  if (!['windows', 'win32', 'macos', 'darwin', 'linux'].includes(platform)) {
    return usageError('runner-guide', `Unknown OS "${platform}". Use windows, macos, or linux.`);
  }

  const repo = detectRepo(REPO_ROOT);
  let token = '';
  let note = '';
  if (on(flags, 'token')) {
    if (!repo) {
      note = 'Could not detect a repository; printing the guide with a placeholder token.';
    } else {
      try {
        token = execFileSync('gh', ['api', '-X', 'POST', `repos/${repo}/actions/runners/registration-token`, '--jq', '.token'], {
          cwd: REPO_ROOT,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 20000,
        }).trim();
      } catch (err) {
        note = `Could not mint a registration token with gh: ${shorten(err.stderr || err.message || err)}`;
      }
    }
  }

  const guide = runnerGuide({ repo: repo || 'OWNER/REPO', platform, token: token || '<REGISTRATION_TOKEN>' });
  out(bold(guide.title));
  out();
  for (const step of guide.steps) out(step);
  if (note) {
    out();
    out(yellow(`Note: ${note}`));
  }
  return 0;
}

async function commandAppGuide() {
  const repo = detectRepo(REPO_ROOT);
  const guide = githubAppGuide({ repo: repo || 'OWNER/REPO' });
  out(bold(guide.title));
  out();
  out(guide.summary);
  out();
  for (const step of guide.steps) out(step);
  return 0;
}

async function commandCreateApp(flags) {
  const repo = detectRepo(REPO_ROOT);
  const { checkGitHubAppSecrets, runCreateAppServer, DEFAULT_APP_NAME } = await loadSibling('create-github-app.mjs', 'GitHub App setup');
  if (on(flags, 'status')) {
    const st = checkGitHubAppSecrets({ repo, cwd: REPO_ROOT });
    out(JSON.stringify({ repo, ...st }, null, 2));
    return st.ok ? 0 : 1;
  }
  const appName = valueOf(flags, 'name') || DEFAULT_APP_NAME;
  const org = valueOf(flags, 'org');
  out(`${bold('Registering GitHub App')} ${appName} ${dim(repo ? `for ${repo}` : '')}`);
  const result = await runCreateAppServer({
    repo,
    appName,
    org,
    openBrowser: !on(flags, 'no-open'),
    cwd: REPO_ROOT,
    lang: 'auto', // the two pages in the app's language
    onReady: ({ startUrl }) => {
      out(`  ${dim('Browser URL:')} ${startUrl}`);
      out(`  ${dim('Click "Create GitHub App" in your browser to finish automatically.')}`);
    },
  });
  out();
  out(`${green('Registered')} ${bold(result.appName)} (${result.botLogin}, App ID ${result.appId})`);
  out(`  ${dim('Secrets:')}  ${result.secretsSaved ? 'COMEDY_AGENT_APP_ID & COMEDY_AGENT_PRIVATE_KEY saved' : 'not saved (see warnings)'}`);
  for (const w of result.warnings || []) out(yellow(`  Warning: ${w}`));
  out(`  ${bold('Step 2 (Install):')} ${cyan(result.installUrl)}`);
  return 0;
}

async function commandInstallService(flags) {
  const { getServiceStatus, installService } = await loadSibling('install-service.mjs', 'Runner service installer');
  const runnerDir = valueOf(flags, 'runner-dir');
  if (on(flags, 'status')) {
    out(JSON.stringify(getServiceStatus({ runnerDir }), null, 2));
    return 0;
  }
  const auto = on(flags, 'auto');
  const dryRun = on(flags, 'dry-run');
  const res = installService({ runnerDir, auto, dryRun });
  out(res.ok ? green(res.message) : red(res.message));
  return res.ok || auto ? 0 : 1;
}

async function commandStrata(flags, positionals) {
  const sub = String(positionals[1] || 'status').trim().toLowerCase();
  const profile = valueOf(flags, 'profile');
  if (profile && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(profile)) {
    return usageError('strata', `Invalid Strata profile name "${profile}".`);
  }
  const dryRun = on(flags, 'dry-run');
  const jsonOut = on(flags, 'json');
  const config = loadConfig();

  if (sub === 'status') {
    const [live, profInfo] = await Promise.all([
      listStrataModels(config.strataUrl),
      listStrataProfiles(),
    ]);
    const background = getStrataBackgroundStatus(config);
    const payload = {
      url: config.strataUrl,
      running: live.length > 0,
      models: live.map((m) => m.name),
      cliFound: profInfo.cliFound,
      profiles: profInfo.profiles,
      autoStart: config.strataAutoStart,
      startOnBoot: config.strataStartOnBoot,
      savedProfile: config.strataProfile,
      background,
    };
    if (jsonOut) { out(JSON.stringify(payload, null, 2)); return 0; }
    out(bold('Strata background status'));
    out(`  ${dim('URL')}         ${payload.url || 'disabled'}`);
    out(`  ${dim('Server')}      ${payload.running ? green(`running (${payload.models.join(', ')})`) : yellow('stopped')}`);
    out(`  ${dim('CLI')}         ${payload.cliFound ? green('found') : yellow('not found')}`);
    out(`  ${dim('Profiles')}    ${payload.profiles.length ? payload.profiles.map((p) => `${p.id} (${p.model || '?'} @ ${p.url})`).join(', ') : 'none'}`);
    out(`  ${dim('Background')}  ${background.installed ? green(`${background.name} — ${background.atLogon ? 'starts at sign-in + wake' : background.state}`) : yellow('not installed')}`);
    return 0;
  }

  if (sub === 'wake' || sub === 'start') {
    const eff = profile ? saveConfig({ strataProfile: profile }).config : config;
    const res = await wakeStrata(eff);
    if (jsonOut) { out(JSON.stringify(res, null, 2)); return res.ok ? 0 : 1; }
    if (!res.ok) { ewrite(`${red('Error:')} ${res.error}`); return 1; }
    if (res.alreadyReady) out(green('Strata is already running and ready.'));
    else if (res.loading) out(yellow('Strata is already starting and loading its model.'));
    else out(green(`Started Strata in the background (${res.how}).`));
    return 0;
  }

  if (sub === 'stop') {
    const eff = profile ? { ...config, strataProfile: profile } : config;
    const res = await stopStrata(eff);
    if (jsonOut) { out(JSON.stringify(res, null, 2)); return res.ok ? 0 : 1; }
    if (!res.ok) { ewrite(`${red('Error:')} ${res.error}`); return 1; }
    out(green(`Stopped Strata profile ${res.profile}.`));
    return 0;
  }

  if (sub === 'install-service' || sub === 'install') {
    const patch = {};
    if (profile) patch.strataProfile = profile;
    if (on(flags, 'no-boot')) patch.strataStartOnBoot = false;
    else patch.strataStartOnBoot = true;
    patch.strataAutoStart = true;
    const eff = dryRun ? { ...config, ...patch } : saveConfig(patch).config;
    const res = await installStrataBackgroundService(eff, { dryRun, startNow: on(flags, 'start-now') });
    if (res.ok && !dryRun && res.profile && res.profile !== eff.strataProfile) {
      saveConfig({ strataProfile: res.profile });
    }
    if (jsonOut) { out(JSON.stringify(res, null, 2)); return res.ok ? 0 : 1; }
    if (!res.ok) { ewrite(`${red('Error:')} ${res.error || res.message}`); return 1; }
    out(green(res.message));
    if (res.woke?.started) out(`  ${dim('Woke Strata:')} ${res.woke.how}`);
    return 0;
  }

  if (sub === 'remove-service' || sub === 'remove') {
    const res = removeStrataBackgroundService();
    saveConfig({ strataStartOnBoot: false });
    if (jsonOut) { out(JSON.stringify(res, null, 2)); return 0; }
    out(green(res.message));
    return 0;
  }

  return usageError('strata', `Unknown strata action "${sub}". Use: status, wake, stop, install-service, or remove-service.`);
}

async function commandConfig(flags, positionals) {
  const action = String(positionals[1] || '').trim().toLowerCase();
  if (!action || action === 'show') {
    const conf = loadConfig();
    if (on(flags, 'json')) { out(JSON.stringify({ path: defaultConfigPath(), config: conf }, null, 2)); return 0; }
    out(`${bold('Comedy Agent config')} ${dim(`(${defaultConfigPath()})`)}`);
    out(JSON.stringify(conf, null, 2));
    return 0;
  }
  if (action === 'reset') {
    const res = resetConfig();
    out(`${green('Reset')} config to defaults at ${res.path}`);
    return 0;
  }
  if (action === 'set') {
    const key = String(positionals[2] || '').trim();
    const rawVal = positionals[3];
    if (!key || rawVal === undefined) return usageError('config', 'Usage: config set <key> <value>');
    const patch = {};
    const boolKeys = new Set(['strataAutoStart', 'strataStartOnBoot', 'autoFix']);
    const numKeys = new Set(['numCtx', 'temperature', 'timeoutMs', 'strataWaitMs', 'port']);
    const strKeys = new Set(['ollamaUrl', 'strataUrl', 'strataProfile', 'reviewMode', 'reviewTools', 'thinking', 'botName', 'botEmail', 'mentionHandle', 'runnerDir']);
    if (boolKeys.has(key)) {
      if (!/^(true|false|1|0|yes|no|on|off)$/i.test(rawVal)) return usageError('config', `${key} must be true/false or on/off`);
      patch[key] = /^(true|1|yes|on)$/i.test(rawVal);
    } else if (numKeys.has(key)) {
      const n = Number(rawVal);
      if (!Number.isFinite(n)) return usageError('config', `${key} must be a number`);
      patch[key] = n;
    } else if (strKeys.has(key)) {
      if (key === 'reviewMode' && !VALID_REVIEW_MODES.includes(rawVal)) return usageError('config', `reviewMode must be one of: ${VALID_REVIEW_MODES.join(', ')}`);
      if (key === 'reviewTools' && !VALID_REVIEW_TOOLS.includes(rawVal)) return usageError('config', `reviewTools must be one of: ${VALID_REVIEW_TOOLS.join(', ')}`);
      if (key === 'thinking' && !VALID_THINKING_MODES.includes(rawVal)) return usageError('config', `thinking must be one of: ${VALID_THINKING_MODES.join(', ')}`);
      patch[key] = rawVal;
    } else {
      return usageError('config', `Unknown setting "${key}".`);
    }
    try {
      const saved = saveConfig(patch);
      out(`${green('Updated')} ${key} = ${JSON.stringify(saved.config[key])}`);
      out(`  ${dim('Saved to')} ${saved.path}`);
      return 0;
    } catch (err) {
      ewrite(`${red('Error:')} ${err.message}`);
      return 1;
    }
  }
  return usageError('config', `Unknown config action "${action}". Use: show, set, or reset.`);
}

export async function main(argv = process.argv.slice(2)) {
  const { flags, positionals } = parseArgs(argv);
  const wantsHelp = argv.includes('-h') || on(flags, 'help');
  const command = (positionals[0] || '').toLowerCase();

  if (command === 'help') {
    const target = (positionals[1] || '').toLowerCase();
    if (target && !findCommand(target)) {
      ewrite(`${red('Error:')} Unknown command "${target}".`);
      printHelp();
      return 1;
    }
    printHelp(target);
    return 0;
  }

  if (!command) {
    printHelp();
    return 0;
  }

  if (!findCommand(command)) {
    ewrite(`${red('Error:')} Unknown command "${command}".`);
    printHelp();
    return 1;
  }

  if (wantsHelp) {
    printHelp(command);
    return 0;
  }

  switch (command) {
    case 'app': return commandApp(flags);
    case 'models': return commandModels(flags);
    case 'use': return commandUse(flags, positionals);
    case 'keys': return commandKeys(flags, positionals);
    case 'username': return commandUsername(positionals);
    case 'mode': return commandMode(flags, positionals);
    case 'review': return commandReview(flags);
    case 'status': return commandStatus();
    case 'runner-guide': return commandRunnerGuide(flags);
    case 'app-guide': return commandAppGuide();
    case 'create-app': return commandCreateApp(flags);
    case 'install-service': return commandInstallService(flags);
    case 'strata': return commandStrata(flags, positionals);
    case 'config': return commandConfig(flags, positionals);
    default: return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await crashLog('Comedy Agent');
  main().then((code) => {
    process.exitCode = code || 0;
  }).catch((err) => {
    ewrite(`${red('Error:')} ${err?.message || err}`);
    process.exitCode = 1;
  });
}
