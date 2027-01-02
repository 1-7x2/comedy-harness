// change_setting (roadmap item T70): the AI changes a setting of Comedy Harness for the user and says what it was before. Before, it could
// only tell them where to click. The settings are the list the terminal has (lib/cli/settings.js), and the model and the effort of this chat.
// Every change is asked about, in every permission preset, Turbo too, and the question shows the old and the new value. Some are never
// changed here, whatever the user's answer: a web page or a file could try to talk the AI into them. That is what the AI may do (the whole
// Permissions group, the sandbox), keys, and the addresses that chats and searches are sent to.
import { LANGS } from '../public/i18n.js';
import { SETTINGS } from './cli/settings.js';

const EFFORT = [['off', 'Off'], ['on', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const NEVER = new Set(['ollama', 'searxng']);
const LIST = SETTINGS.flatMap(([group, list]) => list.map((x) => ({ ...x, group, never: group === 'Permissions' || NEVER.has(x.id) })));
// More words for a setting than its name has: what people call it.
const ALSO = {
  language: 'language of the app translation', folder: 'workspace directory start folder', 'auto-name': 'title titles naming chats automatically', suggest: 'suggestions ghost text grey gray next prompt autocomplete',
  'video-frames': 'video', confidence: 'certainty percent', jokes: 'humor humour funny', 'loading-screen': 'splash start screen', 'ai-branches': 'git branch', 'update-check': 'updates new version', notify: 'notification alerts sound', style: 'answer style length',
  'keep-days': 'retention cleanup delete old', 'web-search': 'internet search online', 'web-min': 'least fewest minimum search results', 'web-max': 'most at limit maximum search results', 'browser-search': 'google bing duckduckgo brave default search engine', context: 'context window length tokens num_ctx',
  'chat-cap': 'spending limit budget money cost', 'daily-cap': 'spending limit budget money cost day', 'auto-format': 'formatter prettier', 'code-tools': 'language servers lsp', wake: 'wake sleep standby schedule', 'read-at-once': 'steering interrupt while working',
};
const CHAT = [
  { id: 'model', name: 'Model of This Chat', group: 'This chat', words: 'model llm ai switch use' },
  { id: 'effort', name: 'Effort of This Chat', group: 'This chat', words: 'effort thinking reasoning think level depth', choices: EFFORT.map(([k]) => (k === 'on' ? 'auto' : k)) },
];
// What has a window of its own, or can't be had: where the AI sends the user instead.
const ELSEWHERE = [
  [/\b(?:theme|dark|light|colou?rs?)\b/i, 'The look can’t be changed: Comedy Harness is dark only.'],
  [/\b(?:api[ _-]?keys?|keys?|tokens?|passwords?|secrets?)\b|apikeys?/i, 'Keys are never touched by the AI. The user enters them in Settings → Models & Keys (terminal: comedy keys).'],
  [/\b(?:sandbox|permissions?|approvals?|turbo|allow ?list|deny ?list|download guard)\b/i, 'What the AI may do is never changed by the AI. The user does that in Settings → Permissions (terminal: comedy settings).'],
  [/\b(?:nickname|pronouns?|tone|personality|emojis?|custom instructions?)\b/i, 'That is in Settings → General → Personalization (terminal: comedy personalization). What the user tells you about themselves is kept with remember.'],
  [/\bmemor(?:y|ies)\b/i, 'The memory has a window of its own: Memory (terminal: comedy memory).'],
  [/\bshortcuts?|keybindings?|hotkeys?\b/i, 'The user changes shortcuts with /keybindings.'],
  [/\bvault|obsidian\b/i, 'The user picks the vault in Settings → Obsidian (terminal: /vault).'],
];
const plain = (t) => String(t ?? '').toLowerCase().replace(/[_/().,:;“”"'’-]+/g, ' ').replace(/\s+/g, ' ').trim();
const SMALL = new Set(['the', 'a', 'an', 'of', 'to', 'my', 'this', 'that', 'for', 'in', 'on', 'setting', 'settings', 'option', 'comedy', 'harness', 'app', 'chat', 'per', 'amount', 'number', 'how', 'many', 'much', 'is']);
const wordsOf = (t) => plain(t).split(' ').filter((w) => w && !SMALL.has(w)).map((w) => w.replace(/(?<=\w{3})s$/, ''));

// The setting somebody means -> { hit } or { several } or {}. extra: the ones of the chat.
export function findSetting(said, all = [...CHAT, ...LIST]) {
  const want = plain(said); if (!want) return {};
  const keyed = (x) => (x.keys || []).some((k) => plain(k.split('.').pop().replace(/([A-Z])/g, ' $1')) === want || k.toLowerCase() === String(said).trim().toLowerCase());
  const exact = all.find((x) => plain(x.id) === want || plain(x.name) === want); if (exact) return { hit: exact };
  const byKey = all.filter(keyed); if (byKey.length) return byKey.length === 1 ? { hit: byKey[0] } : { several: byKey }; // ("webResults" is two of them: the least and the most)
  const words = wordsOf(said); if (!words.length) return {};
  const scored = all.map((x) => {
    const name = wordsOf(`${x.id} ${x.name}`); const also = wordsOf(`${x.words || ''} ${ALSO[x.id] || ''} ${x.group}`);
    const points = words.map((w) => (name.includes(w) ? 3 : also.includes(w) ? 2 : name.some((y) => w.length > 3 && y.length > 3 && (y.startsWith(w) || w.startsWith(y))) ? 1 : 0));
    return { x, points: points.reduce((a, b) => a + b, 0), fits: points.filter(Boolean).length / words.length };
  }).filter((s) => s.points);
  const full = scored.filter((s) => s.fits === 1); const from = (full.length ? full : scored.filter((s) => s.fits >= 0.6)).sort((a, b) => b.points - a.points); if (!from.length) return {};
  const best = from.filter((s) => s.points === from[0].points); return best.length === 1 ? { hit: best[0].x } : { several: best.slice(0, 6).map((s) => s.x) };
}
// "20 results", true, "German", "32768" as the setting takes it
function valueFor(x, v) {
  let t = typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v ?? '').trim(); const low = t.toLowerCase();
  if (x.choices?.join() === 'on,off') return /^(?:on|yes|true|1|enabled?|active|activated?)$/.test(low) ? 'on' : /^(?:off|no|false|0|disabled?|inactive|deactivated?|none)$/.test(low) ? 'off' : low;
  if (x.id === 'language') return (LANGS.find((l) => [l.code, l.english, l.native, l.ai, l.code.split('-')[0]].some((n) => n.toLowerCase() === low)) || { code: low }).code.toLowerCase();
  if (x.id === 'context') { const n = Number(low.replace(/[\s,.]/g, '')); return n >= 4096 && n % 1024 === 0 ? `${n / 1024}k` : low.replace(/\s*(?:tokens?|k)\s*$/, '').trim() + 'k'; }
  if (x.raw) return t; const num = /^\D{0,3}(\d+(?:[.,]\d+)?)\s*(?:%|results?|days?|dollars?|usd|websites?|pages?)?$/.exec(low); if (num && (x.hint || '').match(/\d|dollar/)) t = num[1].replace(',', '.');
  return x.raw ? t : t.toLowerCase();
}
const canBe = (x) => (x.choices ? x.choices.join(', ') : x.hint || '');

// The models there are, as "provider:name". { provider, name, label? }
const refOf = (m) => `${m.provider}:${m.name}`;
export function findModel(said, models) {
  const want = String(said || '').trim().toLowerCase(); if (!want) return {}; const named = (m) => [refOf(m), m.name, m.label || '', m.name.replace(/:latest$/, '')].map((x) => x.toLowerCase());
  const exact = models.filter((m) => named(m).includes(want)); if (exact.length) return { hit: exact[0] };
  const words = want.split(/[\s:/_-]+/).filter((w) => w && !['the', 'model', 'latest'].includes(w)); const hits = words.length ? models.filter((m) => { const t = named(m).join(' ').split(/[\s:/_-]+/); return words.every((w) => t.some((x) => x.startsWith(w))); }) : []; // ("llama" is not ollama)
  return hits.length === 1 ? { hit: hits[0] } : hits.length ? { several: hits.slice(0, 12) } : {};
}

// One that is there, or a mistake that says which ones are
const listed = (all) => `${all.slice(0, 40).map(refOf).join(', ')}${all.length > 40 ? ` and ${all.length - 40} more` : ''}`;
function modelNamed(said, all) {
  const { hit, several } = findModel(said, all); if (hit) return hit;
  throw new Error(several ? `"${said}" fits ${several.length} models: ${several.map(refOf).join(', ')}. Say which one in value.` : `There is no model "${said ?? ''}" here.${all.length ? ` There are: ${listed(all)}.` : ''} The user adds one in Settings → Models & Keys.`);
}
const MODELS = new Set(['fast-model', 'fallback-models']);

// settings(): the ones in use. put(patch): saved as the Settings window saves them. defaults(): how they were at first. models(): see findModel.
// chat(id): the chat as it is saved. card: the question in the window; in the terminal and in an IDE ctx.confirm asks.
export function createSettingTool({ settings, put, defaults, models = async () => [], chat = async () => null, card }) {
  const show = (x, s) => { const v = x.now(s) || 'none'; return x.id === 'language' ? LANGS.find((l) => l.code === v)?.native || v : v; }; // ("Deutsch", not "de")
  async function asked({ x, from, to, ctx }) {
    if (ctx?.preset === 'dontask') return false; const input = { setting: x.name, from, to };
    if (ctx?.confirm) return !!(await ctx.confirm({ question: `Change “${x.name}” from ${from} to ${to}?`, tool: 'change_setting', input, reason: 'A SETTING OF COMEDY HARNESS' }));
    return (await card({ kind: 'setting', name: x.name, why: `${from} → ${to}`, from, to, schema: { type: 'object', properties: {} }, signal: ctx?.signal }))?.action === 'accept';
  }
  const no = (x, to) => Object.assign(new Error(`${x.name} was not changed to ${to}: the user declined it, or nobody was there to say yes. Don't try again in this answer.`), { refused: true });
  const unknown = (said, several) => new Error(several ? `"${said}" could be ${several.length === 2 ? 'either of two' : `one of ${several.length}`}: ${several.map((x) => `${x.id} (${x.name})`).join(', ')}. Say which one in setting.` : `There is no setting "${said}". action list shows them all.`);

  async function chatSetting(x, args, ctx, action) {
    const now = (await chat(ctx?.sessionId).catch(() => null)) || {}; const label = (k) => EFFORT.find(([e]) => e === k)?.[1] || k;
    if (x.id === 'effort') {
      const from = label(now.think || settings().think || 'on'); if (action === 'list') return { text: `Effort of this chat: ${from}. It can be: ${canBe(x)}.` };
      const said = String(args.value ?? '').trim().toLowerCase(); const k = action === 'reset' ? settings().think || 'on' : /^(?:auto|automatic|on|yes|true|default|normal)$/.test(said) ? 'on' : /^(?:off|no|false|none|no thinking)$/.test(said) ? 'off' : /^(?:max|maximum|highest|very high|more|deep)$/.test(said) ? 'high' : /^(?:min|minimum|lowest|less|minimal)$/.test(said) ? 'low' : said;
      if (!EFFORT.some(([e]) => e === k)) throw new Error(`The effort can't be "${args.value ?? ''}". It can be: ${canBe(x)}.`); const to = label(k); if (to === from) return { text: `The effort of this chat is ${to} already. Nothing changed.` };
      if (!(await asked({ x, from, to, ctx }))) throw no(x, to); return { text: `Changed the effort of this chat: ${from} → ${to}. It counts from your next answer on.\n(Tell the user so in one sentence.)`, meta: { chatSet: { think: k } } };
    }
    const all = await models(); const from = now.model?.name ? refOf(now.model) : ctx?.by ? String(ctx.by).replace(' ', ':') : 'none'; 
    if (action === 'list') return { text: `Model of this chat: ${from}.\n${all.length ? `Models that are there: ${listed(all)}.` : 'No other model is there.'}` };
    if (action === 'reset') throw new Error('A chat has no first model to go back to. Use action change with the name of a model.');
    const hit = modelNamed(args.value, all);
    const to = refOf(hit); if (to === from) return { text: `This chat uses ${to} already. Nothing changed.` }; if (!(await asked({ x, from, to, ctx }))) throw no(x, to);
    return { text: `Changed the model of this chat: ${from} → ${to}. It answers from the next message on; this answer is still yours.\n(Tell the user so in one sentence.)`, meta: { chatSet: { model: { provider: hit.provider, name: hit.name } } } };
  }

  async function change_setting(args = {}, _ws, ctx) {
    const { value } = args; const said = String(args.setting ?? '').trim(); const action = String(args.action || (value !== undefined && value !== '' ? 'change' : said ? 'get' : 'list')).toLowerCase(); const s = settings();
    if (!['list', 'get', 'show', 'change', 'set', 'reset'].includes(action)) throw new Error(`action "${args.action}" is not one of list, change, reset.`);
    if (!said) {
      if (action !== 'list' && action !== 'get' && action !== 'show') throw new Error('setting is required: its id or name from action list.');
      const groups = SETTINGS.filter(([g]) => g !== 'Permissions').map(([g, l]) => `${g}:\n${l.filter((x) => !NEVER.has(x.id)).map((x) => `- ${x.id} (${x.name}): ${show(x, s)}${canBe(x) ? ` [${canBe(x)}]` : ''}`).join('\n')}`);
      return { text: `This chat:\n- model\n- effort [${canBe(CHAT[1])}]\n${groups.join('\n')}\nPermissions, the sandbox, keys and server addresses can only be changed by the user, in Settings.` };
    }
    // What isn't the AI's to change, or is somewhere else, is an answer and no mistake: as an error, a small model was told to try again, six times.
    const final = (t) => ({ text: `Not changed. ${t}\n(That is final. Tell the user so in one or two sentences, with where they do it.)` });
    const { hit: x, several } = findSetting(said); const away = !x && !several && ELSEWHERE.find(([re]) => re.test(said))?.[1]; if (away) return final(away); if (!x) throw unknown(said, several);
    const look = ['list', 'get', 'show'].includes(action); if (CHAT.includes(x)) return chatSetting(x, { ...args, value }, ctx, look ? 'list' : action);
    if (look) return { text: `${x.name} (${x.id}): ${show(x, s)}.${x.never ? ' Only the user can change it, in Settings.' : canBe(x) ? ` It can be: ${canBe(x)}.` : ''}` };
    if (x.never) return final(`${x.name} is never changed by the AI, because it decides ${x.group === 'Permissions' ? 'what the AI may do' : 'where chats are sent'}. The user does it in Settings → ${x.group === 'Permissions' ? 'Permissions' : 'Models & Keys'} (terminal: comedy settings ${x.id} <value>).`);
    let patch; const before = show(x, s);
    if (action === 'reset') {
      const first = await defaults(); patch = x.first?.(first, s) || {}; if (!x.first) for (const k of x.keys) patch[k] = first[k];
    } else {
      if (value === undefined || String(value).trim() === '') throw new Error(`value is required: what ${x.name} should be.${canBe(x) ? ` It can be: ${canBe(x)}.` : ''}`);
      let v = valueFor(x, value); // ("gemma" is ollama:gemma4:e4b; written down as it was said, no model would have been found)
      if (MODELS.has(x.id)) { const said = v.split(x.id === 'fast-model' ? /$/ : ',').map((t) => t.trim()).filter((t) => t && !/^(?:none|no|off)$/i.test(t)); const all = said.length ? await models() : []; v = said.map((t) => refOf(modelNamed(t, all))).join(', ') || 'none'; }
      patch = x.set(v, s); if (!patch) throw new Error(`${x.name} can't be "${String(value).slice(0, 100)}". It can be: ${canBe(x)}.`);
    }
    const after = show(x, { ...s, ...patch }); if (after === before) return { text: `${x.name} is ${before} already. Nothing changed.` };
    if (!(await asked({ x, from: before, to: after, ctx }))) throw no(x, after);
    await put(patch); return { text: `Changed ${x.name}: ${before} → ${show(x, settings())}. It counts from now on.\n(Tell the user in one sentence what was changed, and what it was before.)`, meta: { settingsChanged: Object.keys(patch) } };
  }
  return { change_setting };
}
