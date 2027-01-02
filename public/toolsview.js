// The Tools window's list (public/toolswindow.js): every tool the model has in this chat's mode, by where it comes from (built in, REA, each MCP
// server, each plugin and extension), ready or loaded when needed, and the ones it can't use here with the reason. The
// list is the one the AI itself gets from find_tool (public/toollist.js), so the two never disagree. /tools opens it.
import { TOOL_GROUPS, groupOf } from './toollist.js';
import { TOOL_ABOUT } from './toolabout.js';
import { fold } from './chatsearch.js';
import { onPhone } from './phone.js';
import { OWN, toolText } from './owntools.js';

// The groups of built-in tools as headings (toollist.js has them as the model reads them).
export const GROUP_TITLES = { files: 'Files', code: 'Commands and Code', web: 'Web and Browser', github: 'GitHub and Other Code Hosts', media: 'Pictures, Sound, Video and Office Files', notes: 'Notes, Memory and Earlier Chats', computer: 'This PC', app: 'Comedy Harness Itself', plan: 'Planning, Helpers and Timing', fun: 'Sums and Games', tools: 'Tools and Guides', other: 'Other' };
// Why a tool isn't here, as the screen says it (the list's own words are written for the model: toolsOff in app.js).
const WHY = {
  'web search is off in Settings': 'web search is off in Settings', 'your browser is not set up in Settings': 'your browser isn’t set up in Settings yet', 'it needs a project folder': 'needs a project folder',
  'only while the chat has a video': 'only when the chat has a video', 'only while the chat has a sound': 'only when the chat has a sound', 'only while the chat has pictures': 'only when the chat has pictures',
  'the app writes notes itself for models on this PC': 'Comedy Harness writes notes itself for models on this PC', 'only for a message about notes': 'only for a message about notes',
  'once something ran in this chat, or when the message asks about it': 'only when something ran in this chat, or when you ask about it',
  'the app does these itself for models on this PC, when the message asks': 'Comedy Harness does this itself for models on this PC, when you ask for it', 'no screen to see from here': 'there is no screen to see here',
  'only in Plan mode': 'only in Plan Mode', 'only in a team of helpers': 'only in a team of helpers', 'only when the user asks something else during a job': 'only when you ask for something else during a job', 'not now': 'not right now',
};
export const whyText = (why, T = (x, ...a) => a.reduce((s, v, i) => s.replace(`{${i}}`, v), x)) => { const mode = /^not in (.+)$/.exec(why)?.[1]; return mode ? T('not in {0}', T(mode)) : T(Object.hasOwn(WHY, why) ? WHY[why] : why); };
const firstSentence = (t) => { const s = String(t || '').replace(/^[^:]{1,60} \(MCP server\): /, '').replace(/\s+/g, ' ').trim(); const end = s.search(/[.;](?:\s|$)/); const one = end > 12 ? s.slice(0, end) : s; return one.length > 220 ? `${one.slice(0, 219).replace(/\s+\S*$/, '')}…` : one; };

// items: [{ name, description, hint, loaded, source }], off: [{ name, why }], servers: MCP servers with no tools now.
// -> sources in order: { id, kind, name, plugin, total, parts: [{ title, tools }] }, each tool { name, about, ready, why }.
// made: the tools AIs made (public/owntools.js), also the ones that are turned off: a group of their own, above the built-in ones, and
// there when it is empty, too.
export function toolSources({ items = [], off = [], servers = [], about = {}, made = null, deleted = [] } = {}) {
  const out = new Map();
  const at = (id, make) => out.get(id) || out.set(id, { id, total: 0, parts: new Map(), ...make }).get(id);
  const put = (src, part, tool) => { (src.parts.get(part) || src.parts.set(part, []).get(part)).push(tool); if (!tool.why) src.total++; };
  if (made) { const src = at('own', { kind: 'own', name: '', deleted }); const ready = new Map(items.filter((t) => t.source?.kind === 'own').map((t) => [t.name, t.loaded])); for (const t of made) { const name = `${OWN}${t.name}`; put(src, '', { name, about: firstSentence(t.about), full: t.about, ready: !!ready.get(name), why: t.on === false ? 'off' : '', own: t }); } }
  at('built-in', { kind: 'built-in', name: '' });
  for (const t of items) {
    const s = t.source; if (s?.kind === 'own') continue; const tool = { name: t.name, about: t.hint || firstSentence(t.description), full: String(t.description || ''), ready: !!t.loaded, why: '' };
    if (!s) put(at('built-in'), groupOf(t.name), tool);
    else put(at(`${s.kind}:${s.name || ''}`, { kind: s.kind, name: s.name || '', plugin: s.plugin || '' }), '', tool);
  }
  for (const t of off) { const ab = Object.hasOwn(about, t.name) ? about[t.name] : null; put(at('built-in'), groupOf(t.name), { name: t.name, about: ab?.hint || firstSentence(ab?.description), full: String(ab?.description || ''), ready: false, why: t.why }); }
  for (const s of servers) if (!out.has(`mcp:${s.name}`)) at(`mcp:${s.name}`, { kind: 'mcp', name: s.name, plugin: s.plugin || '', down: s.error || s.state || 'not connected' });
  const order = ['own', 'built-in', 'rea', 'mcp', 'extension']; const groups = [...TOOL_GROUPS.map(([k]) => k), 'other'];
  const rank = (arr, k) => { const i = arr.indexOf(k); return i < 0 ? arr.length : i; };
  return [...out.values()].sort((a, b) => rank(order, a.kind) - rank(order, b.kind) || a.name.localeCompare(b.name))
    .map((s) => ({ ...s, parts: [...s.parts].sort((a, b) => rank(groups, a[0]) - rank(groups, b[0])).map(([key, tools]) => ({ key, title: key ? (Object.hasOwn(GROUP_TITLES, key) ? GROUP_TITLES[key] : GROUP_TITLES.other) : '', tools: tools.sort((a, b) => !!a.why - !!b.why || a.name.localeCompare(b.name)) })) }));
}
export const toolTotal = (sources) => sources.reduce((n, s) => n + s.total, 0);
// What a row says about a tool. Ours: one sentence for the person who reads it (toolabout.js), in their language. The others
// come in their makers' words; only a small first letter gets its capital, so the list reads as one (npm and git keep theirs).
const ours = (s, t) => (s.kind === 'built-in' && Object.hasOwn(TOOL_ABOUT, t.name) ? TOOL_ABOUT[t.name] : '');
const theirs = (text) => (/^[a-z]+(?:[\s,:;]|$)/.test(text) && !/^(?:npm|npx|pnpm|git|gh|pip|curl|ffmpeg)\b/.test(text) ? `${text[0].toUpperCase()}${text.slice(1)}` : text);
// Every word in the tool's name or what it does. Nothing typed: everything. T: the page's words are looked through too.
export function searchTools(sources, query, T = (x) => x) {
  const words = fold(query).split(/\s+/).filter(Boolean); if (!words.length) return sources;
  return sources.map((s) => ({ ...s, parts: s.parts.map((p) => ({ ...p, tools: p.tools.filter((t) => { const own = ours(s, t); const all = fold(`${t.name} ${t.name.replace(/_/g, ' ')} ${own && `${own} ${T(own)}`} ${t.about} ${t.full}`); return words.every((w) => all.includes(w)); }) })).filter((p) => p.tools.length) })).filter((s) => s.parts.length);
}

const SOURCE_NAME = { own: 'Made by AI', 'built-in': 'Built-In', rea: 'REA' };
// One that an AI made: a tick to turn it on and off, what it does in full, back to the version before, delete.
function ownRow(t, { esc, T, Tl, many, dateOf, shown }) {
  const x = t.own; const who = (w) => (w?.by ? w.by.replace(/^\S+ /, '') : T('an AI')); const day = (w) => (w?.at ? dateOf(w.at) : '');
  const facts = [x.changed?.by === 'the user' ? T('Changed by you, {0}', day(x.changed)) : x.changed ? T('Changed by {0}, {1}', who(x.changed), day(x.changed)) : T('Made by {0}, {1}', who(x.made), day(x.made)), x.uses ? many(x.uses, 'used once', 'used {0} times') : T('not used yet')];
  return `<div class="tv-row tv-own${x.on === false ? ' off' : ''}" data-own="${esc(x.name)}"><input type="checkbox" data-own-on="${esc(x.name)}"${x.on === false ? '' : ' checked'} aria-label="${esc(T('Use the tool “{0}”', t.name))}"><code class="notranslate">${esc(t.name)}</code><span class="cust-badge${t.ready && x.on !== false ? ' on' : ''}">${esc(x.on === false ? Tl('off') : t.ready ? Tl('ready') : Tl('loads when needed'))}</span>
    <span class="tv-acts"><button type="button" class="icon-btn" data-own-show="${esc(x.name)}" title="${esc(shown ? T('Hide What It Does') : T('Show What It Does'))}" aria-expanded="${!!shown}"><svg class="ic${shown ? ' up' : ''}"><use href="#i-chev"/></svg></button>${x.history?.length ? `<button type="button" class="icon-btn" data-own-undo="${esc(x.name)}" title="${esc(T('Undo the Last Change'))}"><svg class="ic"><use href="#i-undo"/></svg></button>` : ''}<button type="button" class="icon-btn" data-own-del="${esc(x.name)}" title="${esc(T('Delete'))}"><svg class="ic"><use href="#i-trash"/></svg></button></span>
    <p class="notranslate">${esc(x.about)}</p><p class="tv-facts">${esc(facts.join(' · '))}${x.last && !x.last.ok ? ` · <span class="tv-bad">${esc(T('its last call failed: {0}', x.last.error || ''))}</span>` : ''}</p>${shown ? `<pre class="notranslate">${esc(toolText(x))}</pre>` : ''}</div>`;
}
// Below them: all that are off in one go, and the last deleted ones, to get back.
function ownFoot(s, { esc, T, many }) {
  const off = s.parts.flatMap((p) => p.tools).filter((t) => t.own?.on === false).length; const gone = (s.deleted || []).slice(0, 3);
  return off || gone.length ? `<div class="tv-foot">${off ? `<button type="button" class="btn small" data-own-clean>${esc(many(off, 'Delete the One That Is Off', 'Delete the {0} That Are Off'))}</button>` : ''}${gone.map((n) => `<button type="button" class="btn small" data-own-back="${esc(n)}">${esc(T('Bring Back {0}', `${OWN}${n}`))}</button>`).join('')}</div>` : '';
}
export function toolsHtml(sources, { esc, T, Tl, many, moreList, open = new Set(), query = '', shown = new Set(), dateOf = (at) => new Date(at).toLocaleDateString() }) {
  const read = (t) => (t.full && !onPhone() ? T('What the AI reads about it: {0}', t.full.length > 600 ? `${t.full.slice(0, 599).replace(/\s+\S*$/, '')}…` : t.full) : '');
  const row = (t, own) => `<div class="tv-row${t.why ? ' off' : ''}"><code class="notranslate">${esc(t.name)}</code><span class="cust-badge${t.ready ? ' on' : ''}">${esc(t.why ? Tl('not here') : t.ready ? Tl('ready') : Tl('loads when needed'))}</span>${t.why ? `<span class="tv-why">${esc(whyText(t.why, T))}</span>` : ''}<p${own ? '' : ' class="notranslate"'} title="${esc(read(t))}" data-keep="title">${esc(own ? T(own) : theirs(t.about))}</p></div>`;
  const found = searchTools(sources, query, T);
  if (!found.length) return `<div class="aux-empty">${esc(T('No matching tools'))}</div>`;
  return found.map((s) => {
    const knownSource = Object.hasOwn(SOURCE_NAME, s.kind);
    const name = knownSource ? T(SOURCE_NAME[s.kind]) : s.name; const isOpen = !!query || open.has(s.id);
    const what = s.kind === 'mcp' ? (s.plugin ? T('MCP server, from the plugin {0}', s.plugin) : T('MCP server')) : s.kind === 'extension' ? T('Extension') : s.kind === 'rea' ? T('Reverse Engineer Anything: apps, binaries, packages and web pages') : s.kind === 'own' ? T('Tools your models made, you are asked at every use') : T('Part of Comedy Harness');
    return `<section class="tv-src${isOpen ? ' open' : ''}" data-tv="${esc(s.id)}"><button type="button" class="tv-head" data-tv-open="${esc(s.id)}" aria-expanded="${isOpen}"><svg class="ic tv-chev"><use href="#i-chev"/></svg><b${knownSource ? '' : ' class="notranslate"'}>${esc(name)}</b><small>${esc(what)}</small><span class="tv-n">${s.down ? esc(T('not connected')) : esc(many(s.total, '1 tool', '{0} tools'))}</span></button>${isOpen ? `<div class="tv-body">${s.down ? `<p class="muted">${esc(T('This server isn’t running, so its tools can’t be listed. Connect it in Customizations, in the MCP tab.'))}</p>` : ''}${s.kind === 'own' && !s.parts.length ? `<p class="muted">${esc(T('No tools made yet. Ask for something no tool can do, and the AI makes one. You are asked first.'))}</p>` : ''}${s.parts.map((p) => `${p.title ? `<div class="group-label">${esc(T(p.title))}</div>` : ''}${moreList(p.tools.map((t) => (t.own ? ownRow(t, { esc, T, Tl, many, dateOf, shown: shown.has(t.own.name) }) : row(t, ours(s, t)))), p.key ? 60 : 40, `tv:${s.id}:${p.key}`)}`).join('')}${s.kind === 'own' && !query ? ownFoot(s, { esc, T, many }) : ''}</div>` : ''}</section>`;
  }).join('');
}
