// The Tools window's list (public/toolswindow.js): every tool the model has in this chat's mode, by where it comes from (built in, REA, each MCP
// server, each plugin and extension), ready or loaded when needed, and the ones it can't use here with the reason. The
// list is the one the AI itself gets from find_tool (public/toollist.js), so the two never disagree. /tools opens it.
import { TOOL_GROUPS, groupOf } from './toollist.js';
import { TOOL_ABOUT } from './toolabout.js';
import { fold } from './chatsearch.js';
import { onPhone } from './phone.js';

// The groups of built-in tools as headings (toollist.js has them as the model reads them).
export const GROUP_TITLES = { files: 'Files', code: 'Commands and Code', web: 'Web and Browser', github: 'GitHub and Other Code Hosts', media: 'Pictures, Sound, Video and Office Files', notes: 'Notes, Memory and Earlier Chats', computer: 'This PC', plan: 'Planning, Helpers and Timing', fun: 'Sums and Games', tools: 'Tools and Guides', other: 'Other' };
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
export function toolSources({ items = [], off = [], servers = [], about = {} } = {}) {
  const out = new Map();
  const at = (id, make) => out.get(id) || out.set(id, { id, total: 0, parts: new Map(), ...make }).get(id);
  const put = (src, part, tool) => { (src.parts.get(part) || src.parts.set(part, []).get(part)).push(tool); if (!tool.why) src.total++; };
  at('built-in', { kind: 'built-in', name: '' });
  for (const t of items) {
    const s = t.source; const tool = { name: t.name, about: t.hint || firstSentence(t.description), full: String(t.description || ''), ready: !!t.loaded, why: '' };
    if (!s) put(at('built-in'), groupOf(t.name), tool);
    else put(at(`${s.kind}:${s.name || ''}`, { kind: s.kind, name: s.name || '', plugin: s.plugin || '' }), '', tool);
  }
  for (const t of off) { const ab = Object.hasOwn(about, t.name) ? about[t.name] : null; put(at('built-in'), groupOf(t.name), { name: t.name, about: ab?.hint || firstSentence(ab?.description), full: String(ab?.description || ''), ready: false, why: t.why }); }
  for (const s of servers) if (!out.has(`mcp:${s.name}`)) at(`mcp:${s.name}`, { kind: 'mcp', name: s.name, plugin: s.plugin || '', down: s.error || s.state || 'not connected' });
  const order = ['built-in', 'rea', 'mcp', 'extension']; const groups = [...TOOL_GROUPS.map(([k]) => k), 'other'];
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

const SOURCE_NAME = { 'built-in': 'Built-In', rea: 'REA' };
export function toolsHtml(sources, { esc, T, Tl, many, moreList, open = new Set(), query = '' }) {
  const read = (t) => (t.full && !onPhone() ? T('What the AI reads about it: {0}', t.full.length > 600 ? `${t.full.slice(0, 599).replace(/\s+\S*$/, '')}…` : t.full) : '');
  const row = (t, own) => `<div class="tv-row${t.why ? ' off' : ''}"><code class="notranslate">${esc(t.name)}</code><span class="cust-badge${t.ready ? ' on' : ''}">${esc(t.why ? Tl('not here') : t.ready ? Tl('ready') : Tl('loads when needed'))}</span>${t.why ? `<span class="tv-why">${esc(whyText(t.why, T))}</span>` : ''}<p${own ? '' : ' class="notranslate"'} title="${esc(read(t))}" data-keep="title">${esc(own ? T(own) : theirs(t.about))}</p></div>`;
  const found = searchTools(sources, query, T);
  if (!found.length) return `<div class="aux-empty">${esc(T('No matching tools'))}</div>`;
  return found.map((s) => {
    const knownSource = Object.hasOwn(SOURCE_NAME, s.kind);
    const name = knownSource ? T(SOURCE_NAME[s.kind]) : s.name; const isOpen = !!query || open.has(s.id);
    const what = s.kind === 'mcp' ? (s.plugin ? T('MCP server, from the plugin {0}', s.plugin) : T('MCP server')) : s.kind === 'extension' ? T('Extension') : s.kind === 'rea' ? T('Reverse Engineer Anything: apps, binaries, packages and web pages') : T('Part of Comedy Harness');
    return `<section class="tv-src${isOpen ? ' open' : ''}" data-tv="${esc(s.id)}"><button type="button" class="tv-head" data-tv-open="${esc(s.id)}" aria-expanded="${isOpen}"><svg class="ic tv-chev"><use href="#i-chev"/></svg><b${knownSource ? '' : ' class="notranslate"'}>${esc(name)}</b><small>${esc(what)}</small><span class="tv-n">${s.down ? esc(T('not connected')) : esc(many(s.total, '1 tool', '{0} tools'))}</span></button>${isOpen ? `<div class="tv-body">${s.down ? `<p class="muted">${esc(T('This server isn’t running, so its tools can’t be listed. Connect it in Customizations, in the MCP tab.'))}</p>` : ''}${s.parts.map((p) => `${p.title ? `<div class="group-label">${esc(T(p.title))}</div>` : ''}${moreList(p.tools.map((t) => row(t, ours(s, t))), p.key ? 60 : 40, `tv:${s.id}:${p.key}`)}`).join('')}</div>` : ''}</section>`;
  }).join('');
}
