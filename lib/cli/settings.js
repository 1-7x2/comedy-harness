// comedy settings, and /settings in a chat: what the app's Settings window sets, from the terminal. The same names as on
// the buttons there, and the change goes through the app's own route (callApi in server.js), so both keep the same rules.
// A setting that is new in the window belongs in this list too (scripts/checks/cli-settings.test.mjs looks for it).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CUSTOM_MOST, SLIDER, normalizeWebResults } from '../../public/searchlimits.js';
import { BROWSER_SEARCH } from '../../public/searchengines.js';
import { LANGS } from '../../public/i18n.js';
import { theme as C } from '../cli-ui.js';

const ON = ['on', 'yes', 'true', '1']; const OFF = ['off', 'no', 'false', '0'];
const flag = (id, key, name, { off = true, yes = true, no = false } = {}) => ({ id, keys: [key], name, choices: ['on', 'off'], now: (s) => ((off ? s[key] !== no : s[key] === yes) ? 'on' : 'off'), set: (v) => (ON.includes(v) ? { [key]: yes } : OFF.includes(v) ? { [key]: no } : null) });
const pick = (id, key, name, choices, first, blank = false) => ({ id, keys: [key], name, choices, now: (s) => s[key] || first, set: (v) => (choices.includes(v) ? { [key]: blank && v === first ? '' : v } : null) }); // (blank: the first one is saved as nothing)
const text = (id, key, name, hint, clean = (v) => v) => ({ id, keys: [key], name, hint, raw: true, now: (s) => s[key] || '', set: (v) => { const x = clean(v); return x === null ? null : { [key]: x }; } });
const number = (id, key, name, hint, least, most) => ({ id, keys: [key], name, hint, now: (s) => String(s[key] ?? ''), set: (v) => { const n = Number(v); return v !== '' && Number.isFinite(n) && n >= least && n <= most ? { [key]: n } : null; } });
const inPerm = (id, key, name, choices) => ({ id, keys: [`permissions.${key}`], name, choices, now: (s) => s.permissions?.[key] || choices[0], set: (v) => (choices.includes(v) ? { permissions: { [key]: v } } : null) });
const isNone = (v) => String(v || '').trim().toLowerCase() === 'none';
const folder = (v) => { const clean = String(v || '').trim().replace(/^["']|["']$/g, ''); if (!clean || isNone(clean)) return ''; const p = path.resolve(clean.replace(/^~(?=$|[\\/])/, os.homedir())); try { return fs.statSync(p).isDirectory() ? p : null; } catch { return null; } };
const address = (v) => { if (!v || isNone(v)) return ''; try { return /^https?:$/.test(new URL(v).protocol) ? v : null; } catch { return null; } };
// The slider's two numbers. More than 50 turns Custom Numbers on, as typing them in the window does.
const web = (id, which, name) => ({
  id, keys: ['webResults'], name, hint: `${SLIDER.least} to ${SLIDER.most}, or up to ${CUSTOM_MOST} as a custom number; never 0`,
  now: (s) => { const w = normalizeWebResults(s.webResults); return `${w[which]}${w.custom ? ' (custom)' : ''}`; },
  set: (v, s) => {
    const n = Number(v); if (!/^\d+$/.test(v) || n < SLIDER.least || n > CUSTOM_MOST) return null;
    const next = { ...normalizeWebResults(s.webResults), [which]: n }; if (which === 'min') next.max = Math.max(next.max, n); else next.min = Math.min(next.min, n);
    next.custom = next.max > SLIDER.most; return { webResults: next };
  },
  first(d, s) { return this.set(String(normalizeWebResults(d.webResults)[which]), s); }, // (the other of the two stays)
});

export const SETTINGS = [
  ['General', [
    { id: 'language', keys: ['language'], name: 'Language', choices: LANGS.map((l) => l.code), now: (s) => s.language || 'en', set: (v) => { const l = LANGS.find((x) => x.code.toLowerCase() === v); return l ? { language: l.code } : null; } },
    text('folder', 'defaultWorkspace', 'Default Working Folder', 'a folder, or none', folder),
    flag('auto-name', 'autoTitle', 'Auto-Name Chats', { off: false }),
    flag('suggest', 'ghostSuggest', 'Suggest My Next Message'), flag('suggest-local', 'ghostSuggestLocal', 'Suggest With Local Models Too', { off: false }),
    flag('go-on', 'forkWake', 'Go On When the Chats It Started Finish'), flag('video-frames', 'videoFrames', 'Videos Frame by Frame'), flag('old-pictures', 'oldPicsOnRequest', 'Older Pictures Only When Asked For'),
    flag('confidence', 'showConfidence', 'Confidence Estimate'), flag('jokes', 'jokes', 'Comedy Flavor', { off: false }), flag('loading-screen', 'loadingScreen', 'Loading Screen'),
    flag('read-at-once', 'midJobSend', 'Read What I Send After the Current Step', { yes: 'step', no: 'done' }), flag('ai-branches', 'aiBranches', 'AI Works on a New Branch'),
    flag('update-check', 'updateCheck', 'Check for a Newer Release'), flag('keep-terminals', 'persistentTerminals', 'Keep Terminals Running', { off: false }), flag('ide-connect', 'ideAutoConnect', 'Stay Connected to IDEs'), flag('notify', 'notify', 'Notifications'),
    pick('style', 'outputStyle', 'Output Style', ['default', 'concise', 'explanatory', 'learning'], 'default', true),
    text('fast-model', 'fastModel', 'Fast Model', 'provider:model, or none', (v) => (isNone(v) ? '' : /^[^\s:]+:\S+$/.test(v) || !v ? v : null)),
    text('fallback-models', 'fallbackModels', 'Fallback Models', 'provider:model, more with commas, or none', (v) => (isNone(v) ? '' : v)),
    { id: 'keep-days', keys: ['retentionDays'], name: 'Days Before Old Copies Are Tidied Up', hint: '1 to 3650', now: (s) => String(s.retentionDays ?? 30), set: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 3650 ? { retentionDays: +v } : null) },
  ]],
  ['Web', [
    flag('web-search', 'webSearch', 'Web Search'), web('web-min', 'min', 'Minimum Web Results per Answer'), web('web-max', 'max', 'Maximum Web Results per Answer'),
    text('searxng', 'searxngUrl', 'SearXNG URL', 'your own instance, or none', address), pick('browser-search', 'browserSearch', 'Search Engine of the Browser Tab', BROWSER_SEARCH.map((e) => e.id), 'duckduckgo'),
  ]],
  ['Models', [
    { id: 'context', keys: ['contextLength'], name: 'Context Length', hint: '4k, 8k, 16k, 32k, 64k, 128k or 256k', now: (s) => `${Math.round((s.contextLength || 8192) / 1024)}k`, set: (v) => { const m = /^(4|8|16|32|64|128|256)k$/.exec(v); return m ? { contextLength: +m[1] * 1024 } : null; } },
    text('ollama', 'ollamaUrl', 'Ollama URL', 'like http://127.0.0.1:11434', (v) => address(v) || null), flag('github-cli', 'githubUseCli', 'Use GitHub CLI'),
    number('chat-cap', 'spendCapChat', 'Per-Chat Cap (USD)', 'dollars; 0 for none', 0, 1e6), number('daily-cap', 'spendCapDaily', 'Daily Cap (USD)', 'dollars; 0 for none', 0, 1e6),
    flag('model-news', 'modelsCatalogSync', 'Prices and New Models Once a Day'), flag('find-servers', 'localEngineScan', 'Look for Model Servers on This PC'),
  ]],
  ['Permissions', [
    { ...inPerm('permission', 'toolApproval', 'Permission', ['reads', 'ask', 'workspace', 'sandbox', 'auto', 'dontask', 'all']), now: (s) => (s.permissionPreset === 'all' ? 'turbo' : s.permissionPreset || 'reads'), choices: ['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'turbo'], set: (v) => (['ask', 'reads', 'workspace', 'sandbox', 'auto', 'dontask', 'turbo'].includes(v) ? { permissionPreset: v === 'turbo' ? 'all' : v } : null) },
    { id: 'download-guard', keys: ['permissions.askBeforeDownload'], name: 'Download Guard', choices: ['on', 'off'], now: (s) => (s.permissions?.askBeforeDownload === false ? 'off' : 'on'), set: (v) => (ON.includes(v) || OFF.includes(v) ? { permissions: { askBeforeDownload: ON.includes(v) } } : null), sure: (v) => OFF.includes(v) && 'Without it, packages and files can be downloaded without a question. Turn it off?' },
    inPerm('outside-files', 'externalFiles', 'External Files Policy', ['ask', 'allow', 'deny']), inPerm('internet', 'internetAccess', 'Internet Policy', ['on', 'allowlist', 'off']),
    { id: 'allowed-sites', keys: ['permissions.allowlistDomains'], name: 'Allowed Sites', hint: 'like github.com, example.org', raw: true, now: (s) => (s.permissions?.allowlistDomains || []).join(', '), set: (v) => ({ permissions: { allowlistDomains: isNone(v) ? [] : v.split(/[\s,]+/).filter(Boolean) } }) },
    pick('secrets', 'commandSecrets', 'Secrets in Commands', ['pass', 'mask', 'remove'], 'pass'), flag('hide-personal', 'codePrivacy', 'Hide Personal Data in Code Mode', { off: false }),
  ]],
  ['Works by Itself', [
    flag('auto-format', 'autoFormat', 'Format Changed Files'), flag('check-edits', 'editDiagnostics', 'Check Changed Files for Errors'), flag('code-tools', 'codeToolsAuto', 'Install Missing Code Tools'),
    flag('wake', 'automationWake', 'Wake the PC for Automations'), flag('mcp-ask', 'mcpSampling', 'MCP Servers May Ask the AI'),
  ]],
];
const ALL = SETTINGS.flatMap(([, list]) => list);
// Settings that have a command of their own.
const ELSEWHERE = [['Personalization', 'comedy personalization'], ['Memory', 'comedy memory'], ['API keys', 'comedy keys'], ['Sandbox', 'comedy sandbox'], ['MCP servers', 'comedy mcp'], ['Obsidian vault', '/vault in a chat']];

export async function manageSettings(srv, args, { say = (p, s) => console.log(s ?? p), sayErr = (m) => console.error(`${C.bad}Error:${C.reset} ${m}`), ask = null, yes = false } = {}) {
  const ok = (p, s) => ({ ok: true, out: say(p, s) }); const bad = (m) => ({ ok: false, out: sayErr(m) });
  const s = srv.settings; const show = (x) => x.now(s) || 'none'; const can = (x) => (x.choices ? x.choices.join(', ') : x.hint || '');
  const list = (groups, head) => {
    const wide = Math.max(...groups.flatMap(([, l]) => l.map((x) => x.id.length))) + 2; const names = Math.max(...groups.flatMap(([, l]) => l.map((x) => x.name.length))) + 2;
    const rows = (paint) => groups.flatMap(([title, l]) => [paint ? `${C.bold}${C.accent}${title}${C.reset}` : title, ...l.map((x) => (paint ? `  ${C.accentSoft}${x.id.padEnd(wide)}${C.reset}${C.muted}${x.name.padEnd(names)}${C.reset}${show(x)}` : `  ${x.id.padEnd(wide)}${x.name.padEnd(names)}${show(x)}`))]);
    const end = head ? ['', 'Change one: comedy settings <name> <value> (in a chat: /settings <name> <value>)', `With a command of their own: ${ELSEWHERE.map(([n, c]) => `${n} (${c})`).join(', ')}`] : [];
    return ok([...rows(false), ...end].join('\n'), [...rows(true), ...end.map((l) => `${C.dim}${l}${C.reset}`)].join('\n'));
  };
  const [first = '', ...rest] = args; const name = String(first).toLowerCase(); const given = rest.join(' ').trim();
  if (!name || name === 'list' || name === 'show') return list(SETTINGS, true);
  if (name === 'help') return ok('Usage: comedy settings [<name> [<value>] | reset <name> | <words to look for>]');
  if (name === 'reset') {
    const x = ALL.find((y) => y.id === given.toLowerCase()); if (!x) return bad(`Which one? ${given ? `There is no setting called “${given}”. ` : ''}comedy settings lists them.`);
    const from = await srv.callApi('GET', '/api/settings/defaults'); const patch = x.first?.(from, s) || {};
    if (!x.first) for (const k of x.keys) { const [a, b] = k.split('.'); if (b) (patch[a] ||= {})[b] = from[a]?.[b]; else patch[a] = from[a]; }
    await srv.callApi('PUT', '/api/settings', patch); return ok(`${x.name} → ${show(x)} (as it was at first)`);
  }
  const x = ALL.find((y) => y.id === name);
  if (!x) { // words to look for
    const words = [name, ...rest].join(' ').toLowerCase().split(/\s+/); const hits = SETTINGS.map(([t, l]) => [t, l.filter((y) => words.every((w) => `${y.id} ${y.name} ${t}`.toLowerCase().includes(w)))]).filter(([, l]) => l.length);
    return hits.length ? list(hits, false) : bad(`There is no setting with “${words.join(' ')}” in its name. comedy settings lists them.`);
  }
  if (!given) return ok(`${x.name}: ${show(x)}${can(x) ? `\nCan be: ${can(x)}` : ''}`);
  const value = x.raw ? given : given.toLowerCase(); const patch = x.set(value, s);
  if (!patch) return bad(`${x.name} can’t be “${given}”. It can be: ${can(x)}.`);
  const sure = !yes && x.sure?.(value); if (sure && !(ask && await ask(`${sure} (y/N): `))) return ok('Nothing changed');
  await srv.callApi('PUT', '/api/settings', patch);
  return ok(`${x.name} → ${show(x)}`, `${C.ok}${x.name} → ${show(x)}${C.reset}`);
}
export const settingKeys = () => new Set(ALL.flatMap((x) => x.keys));
