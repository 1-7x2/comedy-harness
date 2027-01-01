// "Thinking and Search": what the AI thought and what it looked up on the web, as one line of steps (2026-12-16). Before,
// every thought, every search and every page read was a block of its own in the chat, and the reasoning trace showed
// the same things again in another shape. Now thoughts and look-ups that follow each other are one block: each step
// has a mark, a title and its text; a search and the pages read have the sites they used, as chips to open. The trace
// under an answer (public/traceview.js) is the same line for the whole turn, with the other tools in it too.
// Pure (text in, HTML text out): no browser or Node APIs, so the page, public/react.js and the checks share it.

import { partsOf, searchList } from './searchwords.js';

// The tools whose calls are steps of the line; any other tool keeps its card in the chat.
export const LINE_TOOLS = new Set(['web_search', 'web_fetch']);
// What the app looks up by itself (events in the chat) that belongs in the line.
export const LINE_EVENTS = new Set(['search', 'fetch', 'recall', 'pictures', 'notes', 'docs', 'tasks']);

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// The results of a search, as the models get them: "[1] Title", the address, the text under it.
export function sitesIn(text) {
  const out = []; const seen = new Set();
  for (const m of String(text || '').matchAll(/^\[\d+\] (.*)\r?\n(https?:\/\/\S+)/gm)) {
    const host = hostOf(m[2]);
    if (!host || seen.has(m[2])) continue;
    seen.add(m[2]); out.push({ url: m[2], host, title: m[1].trim() });
  }
  return out;
}
// The page a read step is about.
export function pageRead(url, text) {
  const raw = String(url || '').trim();
  const u = /^https?:\/\//i.test(raw) ? raw : raw && !/^[a-z][a-z0-9+.-]*:/i.test(raw) ? `https://${raw}` : '';
  const host = hostOf(u);
  return host ? [{ url: u, host, title: (/^Title: (.+)$/m.exec(String(text || ''))?.[1] || '').trim() }] : [];
}

// ---------------------------------------------------------------- a thought's title
// Some models write their thinking in titled parts ("**Checking the sources**"): each becomes a step. The others just
// think, so the first sentence is the title and the rest its text. Words that only clear the throat are left out.
const FILLER = /^(?:(?:ok(?:ay)?|alright|all right|right|well|hmm+|so|now|great|good|sure|wait|yes|baiklah|oke)(?:[,.!…:]+\s*(?:so\b,?\s+)?|\s+so\b,?\s*))+/i;
const plain = (t) => String(t).replace(/^#{1,6}\s+/, '').replace(/^\s*(?:[-*+]|\d{1,2}[.)])\s+/, '').replace(/(\*\*|__|`)/g, '').replace(/\s+/g, ' ').trim();
const upper = (t) => t.charAt(0).toLocaleUpperCase() + t.slice(1);
const TITLE_MAX = 96;
export function splitTitle(text) {
  const src = String(text || '').trim();
  if (!src) return { title: '', body: '' };
  const nl = src.indexOf('\n');
  const line = nl < 0 ? src : src.slice(0, nl);
  const lead = FILLER.exec(line)?.[0].length || 0;
  const rest = line.slice(lead);
  const end = /^[\s\S]{8,}?(?:[.!?…](?=["'”’)]*(?:\s|$))|[。！？])["'”’)]*/.exec(rest);
  const first = end ? end[0] : rest;
  const title = upper(plain(first).replace(/[.:。]+$/, ''));
  if (title.length < 2) return { title: '', body: src };
  if (title.length > TITLE_MAX) { // too long to stand as a title: its start does, and the text keeps all of it
    const cut = title.slice(0, TITLE_MAX).replace(/[\s,;:(]+\S*$/, '');
    return { title: `${cut || title.slice(0, TITLE_MAX)}…`, body: src.slice(lead) };
  }
  return { title, body: src.slice(lead + first.length).trim() };
}
const HEAD = /^(?:#{1,6}[ \t]+(.+?)[ \t]*#*|\*\*([^*\n]{2,120})\*\*:?)[ \t]*$/;
export function thoughtParts(text) {
  const parts = []; let cur = { title: '', lines: [] }; let fence = false;
  const keep = () => { const body = cur.lines.join('\n').trim(); if (cur.title) parts.push({ title: cur.title, body }); else if (body) parts.push(splitTitle(body)); };
  for (const l of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const h = fence ? null : HEAD.exec(l.trim());
    if (h) { keep(); cur = { title: plain(h[1] || h[2]), lines: [] }; } else cur.lines.push(l);
  }
  keep();
  return parts;
}

// ---------------------------------------------------------------- steps
// Several searches of one call, each a step of its own with what it found.
const searchSteps = (searches, text, state, ms) => partsOf(text, searches).map(({ query, text: found }, i) => ({ kind: 'search', state, query, sites: sitesIn(found), detail: found, ...(ms && !i ? { ms } : {}) }));
// { kind: 'thought' | 'search' | 'read' | 'look' | 'action' | 'result' | 'note' | 'user' | 'final' | 'error',
//   state: 'done' | 'run' | 'bad', title, body, query?, sites?, detail?, tool?, args?, ms? }
// The steps of one message of the chat. result(tc): the answer to a tool call. running: its turn is going on.
export function messageSteps(m, { result = () => null, running = false, thought = null } = {}) {
  if (m.role === 'event') {
    if (!LINE_EVENTS.has(m.kind)) return [];
    const state = m.pending ? (running ? 'run' : 'bad') : m.ok === false ? 'bad' : 'done';
    if (m.kind === 'search' && m.queries?.length > 1) return searchSteps(m.queries, m.summary, state);
    if (m.kind === 'search') return [{ kind: 'search', state, title: m.lookup && !m.pending ? m.content : '', query: m.query || '', sites: sitesIn(m.summary), detail: m.summary }];
    if (m.kind === 'fetch') return [{ kind: 'read', state, title: m.pending ? '' : m.content, arg: m.url, sites: pageRead(m.url, m.summary), detail: m.summary }];
    return [{ kind: 'look', state, title: m.content, icon: m.kind, detail: m.summary, ...(m.kind === 'docs' ? { docs: true } : {}) }];
  }
  const steps = [];
  const text = thought ?? m.reasoning;
  for (const p of thoughtParts(text)) steps.push({ kind: 'thought', state: 'done', title: p.title, body: p.body });
  for (const tc of m.toolCalls || []) {
    if (!LINE_TOOLS.has(tc.name)) continue;
    const r = result(tc); const a = tc.args || {};
    const state = !r ? (running ? 'run' : 'bad') : r.ok === false || r.skipped ? 'bad' : 'done';
    const out = String(r?.content || '');
    const searches = tc.name === 'web_search' ? searchList(a) : [];
    if (searches.length > 1) steps.push(...searchSteps(searches, out, state, r?.ms));
    else if (tc.name === 'web_search') steps.push({ kind: 'search', state, query: searches[0] || '', sites: sitesIn(out), detail: out, ms: r?.ms, ...(out.startsWith('Not searched: this is a sum') ? { sum: true } : {}) }); // (public/calc.js sumInSearchText)
    else steps.push({ kind: 'read', state, sites: pageRead(a.url, out), detail: out, ms: r?.ms, arg: String(a.url || '') });
  }
  return steps;
}
// Pages read one after the other are one step, with a chip for each (a page that could not be read stays by itself).
export function joinReads(steps) {
  const out = [];
  for (const s of steps) {
    const last = out.at(-1);
    if (s.kind === 'read' && s.state === 'done' && last?.kind === 'read' && last.state === 'done') {
      out[out.length - 1] = { ...last, pages: [...(last.pages || [last]), s], sites: [...last.sites, ...s.sites.filter((x) => !last.sites.some((y) => y.url === x.url))], ms: (last.ms || 0) + (s.ms || 0) || undefined };
    } else out.push(s); // (as it is: what was drawn for it is kept, see lineHtml)
  }
  return out;
}

// ---------------------------------------------------------------- drawing
const SITES_SHOWN = 3;
// c: { esc, T, ic, md, time, argLine, more: (id) => the sites are all shown, typing: the last step is being written }
export function sitesHtml(sites, id, c) {
  if (!sites?.length) return '';
  const { esc, T, ic } = c;
  const all = c.more?.(id); const hosts = [...new Map(sites.map((x) => [x.host, x])).values()]; // one chip a site
  if (all) return `<div class="tl-srcs">${sites.map((x) => `<a class="tl-src" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${ic('globe')}<span class="tl-src-t notranslate">${esc(x.title || x.url)}</span><span class="tl-src-h notranslate">${esc(x.host)}</span></a>`).join('')}</div>`;
  const left = sites.length > hosts.length || hosts.length > SITES_SHOWN ? sites.length - Math.min(SITES_SHOWN, hosts.length) : 0;
  return `<div class="tl-sites">${hosts.slice(0, SITES_SHOWN).map((x) => `<a class="tl-chip notranslate" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(x.title || x.url)}" data-keep="title">${ic('globe')}<span>${esc(x.host)}</span></a>`).join('')}${left ? `<button type="button" class="tl-chip more" data-tl-more="${esc(id)}" title="${esc(T('Show Every Site'))}">${ic('globe')}${ic('globe')}${ic('globe')}<span class="notranslate">+${left}</span></button>` : ''}</div>`;
}
const STEP_ICON = { thought: 'tick', search: 'search', read: 'globe', look: 'search', action: 'sliders', note: 'shield', user: 'reply', final: 'tick', error: 'alert' };
export function stepTitle(s, T) {
  if (s.title) return { text: s.title, own: s.kind !== 'thought' };
  if (s.kind === 'search' && s.state === 'run' && !s.query) return { text: T('Choosing what to search for…'), own: true };
  if (s.kind === 'search' && s.state === 'run') return { text: T('Searching the web for “{0}”', (s.query || '').slice(0, 120)), own: true };
  if (s.sum) return { text: T('Worked out “{0}” with the calculator', (s.query || '').slice(0, 120)), own: true };
  if (s.kind === 'search') return { text: s.query ? T('Searched the web for “{0}”', s.query.slice(0, 120)) : T('Searched the web'), own: true };
  if (s.kind === 'read') return { text: s.state === 'bad' ? T('Couldn’t open {0}', s.sites?.[0]?.host || s.arg || '') : s.state === 'run' ? T('Opening {0}', s.sites?.[0]?.host || s.arg || '') : T('Sources read'), own: true };
  return { text: '', own: true };
}
export function stepHtml(s, id, c) {
  const { esc, T, ic } = c;
  const t = stepTitle(s.pages ? { ...s, title: '' } : s, T);
  const typing = !!s.typing;
  const mark = s.state === 'run' ? (c.spin?.() || '<span class="spin"></span>') : ic(s.state === 'bad' ? 'x' : s.sum ? 'calc' : s.docs ? 'file' : s.icon && s.kind === 'action' ? s.icon : Object.hasOwn(STEP_ICON, s.kind) ? STEP_ICON[s.kind] : 'tick');
  const head = s.tool
    ? `<div class="tl-title"><span class="tl-tool notranslate">${esc(s.tool)}</span> <span class="tl-args notranslate">${esc(s.args || '')}</span></div>`
    : t.text ? `<div class="tl-title${s.kind === 'thought' ? ' notranslate' : ''}${typing && !s.body ? ' typing-live' : ''}">${esc(t.text)}</div>` : '';
  const body = s.body ? `<div class="think-body${s.plain ? ' plain' : ' md'} notranslate${typing ? ' typing-live' : ''}">${s.plain ? esc(s.body) : c.md(s.body)}</div>` : '';
  // What came back, for who wants to read it: closed until it is clicked.
  const pages = s.pages || [s];
  const detail = s.kind === 'result' || s.state === 'run' ? '' : pages.filter((p) => String(p.detail || '').trim()).map((p) => `<details class="tl-more"><summary>${esc((p.kind === 'read' || p.docs) && p.state !== 'bad' ? T('What It Read') : T('What It Found'))}${s.pages ? ` <span class="notranslate">· ${esc(p.sites?.[0]?.host || '')}</span>` : ''}</summary><div class="think-body plain notranslate">${esc(String(p.detail).length > 6000 ? `${String(p.detail).slice(0, 6000)}\n…` : p.detail)}</div></details>`).join('');
  const ms = typeof s.ms === 'number' && c.time ? `<span class="tl-ms notranslate">${esc(c.time(s.ms))}</span>` : '';
  return `<div class="tl-step k-${esc(s.kind)} ${esc(s.state)}"><span class="tl-mark">${mark}</span><div class="tl-main">${head}${ms}${body}${sitesHtml(s.sites, id, c)}${detail}${s.flag || ''}</div></div>`;
}
export const lineFacts = (steps, T) => {
  const sites = new Set(steps.flatMap((s) => (s.sites || []).map((x) => x.url))).size;
  return [steps.length === 1 ? T('1 step') : T('{0} steps', steps.length), sites && (sites === 1 ? T('1 site') : T('{0} sites', sites))].filter(Boolean).join(' · ');
};
// What the block is called: by what is in it, or by its only step.
export function lineTitle(steps, { live = false, T }) {
  const last = steps.at(-1);
  if (live) return (last?.state === 'run' && last.kind !== 'thought' && stepTitle(last, T).text) || T('Thinking'); // (the shimmer ends it with …)
  if (!last) return '';
  const thought = steps.some((s) => s.kind === 'thought'); const web = steps.some((s) => s.kind !== 'thought' && !s.sum && !s.docs);
  if (steps.length === 1 && !thought) return stepTitle(last, T).text;
  return thought && web ? T('Thinking and Search') : thought ? T('Thought Process') : web ? T('Searched the web') : stepTitle(last, T).text;
}
// cache: a Map the caller keeps. The block is drawn again with every word of the answer under it, and a long search turn
// has a hundred kilobytes of results in it: a step that is done is drawn once.
export function lineHtml(steps, { key, open = false, live = false, cache = null, ...c }) {
  const { esc, T, ic } = c;
  const draw = (s, i) => {
    const id = `${key}.${i}`;
    if (!cache || s.state === 'run' || s.typing || s.pages) return stepHtml(s, id, c);
    const was = cache.get(s); const all = !!c.more?.(id);
    if (was?.id === id && was.all === all) return was.html;
    const html = stepHtml(s, id, c); cache.set(s, { id, all, html });
    return html;
  };
  const web = steps.some((s) => s.kind !== 'thought');
  return `<details class="tl${live ? ' live' : ''}" data-tl="${esc(key)}"${open ? ' open' : ''}><summary>${ic(steps.some((s) => s.kind === 'thought') || live ? 'bulb' : steps.every((s) => s.docs) ? 'file' : steps.every((s) => s.sum) ? 'calc' : 'search')}<span class="tl-head${live ? ' shimmer' : ''}">${esc(lineTitle(steps, { live, T }))}</span>${steps.length > 1 || web ? `<span class="tl-facts">${esc(lineFacts(steps, T))}</span>` : ''}${ic('chev', 'tl-chev')}</summary><div class="tl-list">${steps.map(draw).join('')}</div></details>`;
}
