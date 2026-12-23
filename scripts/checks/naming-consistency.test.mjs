// Consistent human-readable names across provider chips, CLI badges/banners, artifact & forge badges,
// Comedy Agent capability badges, and style checks (scripts/i18n/text-rules.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDERS, providerDisplayName } from '../../public/providers.js';
import { renderBanner, renderStatusBar, setColorEnabled, stripAnsi, modeDisplay, permDisplay, effortDisplay } from '../../lib/cli-ui.js';
import { wrongName } from '../i18n/style.mjs';
import { languages } from '../i18n/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('providerDisplayName maps cloud providers, Ollama, Auto Router, and local engines to real display names', () => {
  assert.equal(providerDisplayName('openrouter'), 'OpenRouter');
  assert.equal(providerDisplayName('opencode-go'), 'OpenCode Go');
  assert.equal(providerDisplayName('opencode'), 'OpenCode Zen');
  assert.equal(providerDisplayName('ollama'), 'Ollama');
  assert.equal(providerDisplayName('router'), 'Auto Router');
  assert.equal(providerDisplayName('lmstudio'), 'LM Studio');
  assert.equal(providerDisplayName('llamacpp'), 'llama.cpp');
  assert.equal(providerDisplayName('vllm'), 'vLLM');
  assert.equal(providerDisplayName('strata'), 'Strata');
  assert.equal(providerDisplayName('kimi-coding'), 'Kimi for Coding');
  assert.equal(providerDisplayName('local-jan', { 'local-jan': { name: 'Jan' } }), 'Jan');
  for (const p of PROVIDERS) {
    const shown = providerDisplayName(p.id);
    assert.ok(shown && shown !== p.id, `${p.id} must have a real display name, got "${shown}"`);
  }
});

test('CLI renderBanner uses Title Case badges and real provider names for local, cloud, router, and no-model states', () => {
  setColorEnabled(true, 'truecolor');
  try {
    const ollama = stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'ollama', name: 'gemma4:e4b' }, workspace: ROOT, mode: 'agent', perm: 'reads', effort: 'high', resumedTitle: 'My Chat', cols: 100 }));
    assert.match(ollama, /\bLocal\b/);
    assert.doesNotMatch(ollama, / local /);
    assert.match(ollama, /gemma4:e4b · Ollama/);
    assert.match(ollama, /Agent · Auto-Read · Effort: High/);
    assert.match(ollama, /Continuing “My Chat”/);

    const openrouter = stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'openrouter', name: 'openai/gpt-5-mini' }, workspace: ROOT, mode: 'plan', perm: 'all', cols: 100 }));
    assert.match(openrouter, /\bCloud\b/);
    assert.doesNotMatch(openrouter, / cloud /);
    assert.match(openrouter, /openai\/gpt-5-mini · OpenRouter/);
    assert.match(openrouter, /Plan · Turbo/);

    const opencodeGo = stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'opencode-go', name: 'kimi-k2.5' }, workspace: ROOT, mode: 'goal', perm: 'dontask', cols: 100 }));
    assert.match(opencodeGo, /\bCloud\b/);
    assert.match(opencodeGo, /kimi-k2\.5 · OpenCode Go/);
    assert.match(opencodeGo, /Goal · Don’t Ask/);

    const router = stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'router', name: 'auto' }, workspace: ROOT, mode: 'boost', perm: 'workspace', cols: 100 }));
    assert.match(router, /\bRouter\b/);
    assert.doesNotMatch(router, /\bCloud\b/);
    assert.match(router, /auto · Auto Router/);

    const localEngine = stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'lmstudio', name: 'qwen3-coder-30b' }, workspace: ROOT, cols: 100 }));
    assert.match(localEngine, /\bLocal\b/);
    assert.doesNotMatch(localEngine, /\bCloud\b/);
    assert.match(localEngine, /qwen3-coder-30b · LM Studio/);

    const customEngine = stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'local-my-jan', providerName: 'My Jan', name: 'jan-nano' }, workspace: ROOT, cols: 100 }));
    assert.match(customEngine, /\bLocal\b/);
    assert.match(customEngine, /jan-nano · My Jan/);

    const empty = stripAnsi(renderBanner({ version: '1.0.0', model: null, workspace: ROOT, cols: 100 }));
    assert.match(empty, /\bNo Model\b/);
    assert.doesNotMatch(empty, / no model /);

    // Compact / no-color layout uses the same consistent naming.
    setColorEnabled(false);
    const compact = stripAnsi(renderBanner({ version: '1.0.0', model: { provider: 'openrouter', name: 'openai/gpt-5-mini' }, workspace: ROOT, mode: 'chat', perm: 'reads', effort: 'low', cols: 80 }));
    assert.match(compact, /\bCloud\b/);
    assert.match(compact, /openai\/gpt-5-mini · OpenRouter/);
    assert.match(compact, /Chat · Auto-Read · Low/);
  } finally {
    setColorEnabled(true, 'truecolor');
  }
});

test('CLI renderStatusBar and display helpers use consistent Title Case labels', () => {
  setColorEnabled(true, 'truecolor');
  assert.deepEqual(['agent', 'plan', 'goal', 'boost', 'chat'].map(modeDisplay), ['Agent', 'Plan', 'Goal', 'Boost', 'Chat']);
  assert.deepEqual(['all', 'workspace', 'reads', 'ask', 'sandbox', 'auto', 'dontask'].map(permDisplay), ['Turbo', 'Workspace', 'Auto-Read', 'Ask', 'Sandbox', 'Auto', 'Don’t Ask']);
  assert.deepEqual(['off', 'on', 'low', 'medium', 'high'].map(effortDisplay), ['Off', 'Auto', 'Low', 'Medium', 'High']);

  const bar = stripAnsi(renderStatusBar({ mode: 'plan', perm: 'reads', model: null, effort: 'on', vim: true, vimNormal: true, fast: true, cols: 120 }));
  assert.match(bar, /◈ Plan/);
  assert.match(bar, /Auto-Read/);
  assert.match(bar, /No Model/);
  assert.match(bar, /· Auto/);
  assert.match(bar, /\[Fast\]/);
  assert.match(bar, /\[Vim: Normal\]/);

  const barInsert = stripAnsi(renderStatusBar({ mode: 'boost', perm: 'dontask', model: { provider: 'openrouter', name: 'openai/gpt-5-mini' }, effort: 'high', vim: true, vimNormal: false, cols: 120 }));
  assert.match(barInsert, /✦ Boost/);
  assert.match(barInsert, /Don’t Ask/);
  assert.match(barInsert, /· High/);
  assert.match(barInsert, /\[Vim: Insert\]/);
});

test('app UI chips, badges, dropdowns, and Comedy Agent capability badges never show raw lowercase IDs', () => {
  const app = read('public/app.js');
  assert.doesNotMatch(app, /class="chip"[^>]*>[^<]*esc\(m\.provider\)/, 'home chip must show provider display name, not raw m.provider');
  assert.doesNotMatch(app, /<span class="cust-badge">\$\{esc\(a\.type\)\}<\/span>/, 'artifact badge must format a.type');
  assert.doesNotMatch(app, /press Install missing\./, 'REA card must match Install Missing button casing');

  const custmore = read('public/custmore.js');
  assert.doesNotMatch(custmore, /<span class="cust-badge notranslate">\$\{esc\(fg\.detected\.kind\)\}<\/span>/, 'Git Forge badge must map github/gitlab/gitea/forgejo to proper names');
  assert.match(custmore, /github: 'GitHub', gitlab: 'GitLab', gitea: 'Gitea', forgejo: 'Forgejo'/);

  for (const rel of ['public/settingspanes.js', 'public/modelsources.js']) {
    assert.doesNotMatch(read(rel), /\$\{esc\([xp]\.id\)\}  ·  \$\{esc\([xp]\.name\)\}/, `${rel}: provider dropdown should display provider name without raw slug prefix`);
  }

  // No raw lowercase literal badge or chip text across any public/*.js file.
  for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((x) => x.endsWith('.js')).sort()) {
    const src = read(`public/${f}`);
    const bad = [...src.matchAll(/class="(?:t-status|cust-badge|badge|chip)[^"]*">([a-z][^<$]*)</g)].map((m) => m[1]);
    assert.deepEqual(bad, [], `public/${f}: lowercase badge/chip text found`);
  }

  // Comedy Agent capability badges use tl(cap) instead of raw lowercase cap.
  const caClient = read('scripts/comedy-agent/ui/client.js');
  assert.match(caClient, /b\.className = 'badge cap';\s*b\.textContent = tl\(cap\);/);
});

test('style.mjs wrongName catches raw provider, local engine, and Git forge IDs while ignoring typed tokens', () => {
  for (const [s, want] of [
    ['Connected to openrouter', 'OpenRouter'],
    ['Try opencode-go next', 'OpenCode Go'],
    ['Uses opencode gateway', 'OpenCode'],
    ['Start lmstudio first', 'LM Studio'],
    ['Running llamacpp server', 'llama.cpp'],
    ['Powered by vllm', 'vLLM'],
    ['Push to gitlab', 'GitLab'],
    ['Hosted on gitea', 'Gitea'],
    ['Mirrored on forgejo', 'Forgejo'],
    ['Key for anthropic', 'Anthropic'],
    ['Using gemini model', 'Gemini'],
    ['From minimax API', 'MiniMax'],
    ['Ask xai directly', 'xAI'],
  ]) {
    assert.equal(wrongName(s), want, s);
  }
  for (const ok of [
    'OpenRouter and OpenCode Go',
    'LM Studio, llama.cpp and vLLM',
    'GitHub, GitLab, Gitea and Forgejo',
    'Visit openrouter.ai for a key',
    'Run `opencode-go` or `nvidia-smi`',
    'Custom (OpenAI-compatible)',
  ]) {
    assert.equal(wrongName(ok), '', ok);
  }
});

test('all 9 non-English packs translate the new Auto Router tooltip and artifact type badges', () => {
  for (const code of languages()) {
    const pack = JSON.parse(read(`public/i18n/${code}.json`));
    for (const key of ['Picks a model per turn by task, vision, tools and offline state', 'Chart', 'Table']) {
      assert.ok(pack.strings[key], `${code}.json missing "${key}"`);
    }
  }
});
