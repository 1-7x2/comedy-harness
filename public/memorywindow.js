// The Memory window. A tab for each of the three kinds (public/memorykinds.js says what each is for) with its switch, and
// one for what changed lately. On the left the entries, on the right the one that is open: read, edited or deleted there.
// Every change goes to the server by itself (lib/routes/memory.js), so the AI, a terminal and this window can all write.
import { many, num, inBrackets, t as T, tr } from '/i18n.js';
import { fold } from '/chatsearch.js';
import { byDate } from '/chatgroups.js';
import { MEM_CATS } from '/memory.js';
import { MEMORY_SYSTEMS, NOTE_KINDS, NOTE_KIND_NAMES, SAVED_MAX, SAVED_TOTAL, memorySystem } from '/memorykinds.js';
import { isOwn, readForMemory, summarySections } from '/memorysummary.js';
import { alwaysIncluded, filterMemories } from '/memorylist.js';
import { moreList } from '/morelist.js';
import { windowTurn } from './windowturn.js';

export const CAT_NAMES = { taste: 'Tastes', person: 'People', habit: 'Habits', date: 'Dates', fact: 'Facts', preference: 'Preferences', rule: 'Rules', project: 'Projects', topic: 'Topics You Come Back To', note: 'Other' };
const CAT_ORDER = ['taste', 'person', 'habit', 'date', 'fact', 'preference', 'rule', 'project', 'topic', 'note'];
const ABOUT = {
  saved: 'Who you are, on one page. Every message that says something lasting about you keeps it up to date. What you write here yourself stays word for word.',
  chats: 'The small things you mention: tastes, people, habits, dates. What keeps coming up moves to the Memory Summary. They stay when their chats are deleted, unless you turn off Always Include.',
  project: 'Notes the AI keeps while it works in a folder or Git repository, for later chats there. The terminal and your editors use the same ones.',
};
const CHANGE = { added: 'Added', changed: 'Changed', removed: 'Deleted' }; const CHANGE_ICON = { added: 'plus', changed: 'pencil', removed: 'trash' };
const BY = { you: 'by you', agent: 'by the AI', auto: 'from what you said in a chat', learned: 'learned from your chats', tidy: 'by the daily tidying', dream: 'by Auto-Dream', chat: 'its chat was deleted', import: 'from a file', move: 'by an update of Comedy Harness', back: 'put back' };
// A long path keeps its start and its end: where it is, and what the file is called.
export const midPath = (p, max = 66) => { const s = String(p || ''); if (s.length <= max) return s; const end = Math.ceil((max - 1) * 0.62); return `${s.slice(0, max - 1 - end)}…${s.slice(-end)}`; };
const capital = (t) => t.charAt(0).toLocaleUpperCase() + t.slice(1);
const SEARCH_FROM = 9; // so many entries get a search field above them
// "Exam on 2026-12-30", as the app keeps it, with the day written the way you write one.
const sayDays = (t, locale) => String(t || '').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) => { const x = new Date(+y, m - 1, +d); return Number.isNaN(+x) ? all : x.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }); });
const firstLine = (t) => String(t || '').split('\n').map((l) => l.trim()).find(Boolean) || '';

export function createMemoryWindow({
  $, activeModel, agoText, api, closeModal, complete, confirmDialog, download, esc, exportMemories, forgetLearned, ic, leaveTyped, md, modalShows,
  openModal, openSession, placeOf, popMenu, putSettings, reserveBold, revealPath, shownTitle, state, timeLocale, toast, uiLang, undoToast,
}) {
  // Kept while the window is closed, so it opens where you left it.
  const view = { tab: 'saved', q: '', key: '', open: {}, edit: null, options: false };
  let data = null; let log = []; let note = null; let place = ''; let el = null;

  const ref = () => (view.key ? { key: view.key } : { workspace: place });
  const call = (path, body) => api(`/api/memory/${path}`, { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ ok: false, error: e.message }));
  const when = (at) => (Date.now() - at < 6 * 864e5 ? agoText(at) : new Date(at).toLocaleDateString(timeLocale(), { day: 'numeric', month: 'short', year: 'numeric' }));
  // Why something wasn't saved, in the user's language (the codes are lib/memorycenter.js's and lib/projectmemory.js's).
  const why = (r) => ({
    empty: T('Write something first.'), long: T('That is {0} characters long, and one entry holds {1}.', num(r.n || 0), num(r.max || 0)), twice: T('That is in there already.'),
    count: T('It is full: it holds {0} entries.', num(r.max || 0)), total: T('The Memory Summary is full: together its entries hold {0} characters.', num(r.max || 0)), secret: T('That looks like a password, a key or a token. Memory never holds those.'),
    gone: T('It isn’t there anymore.'), name: T('Give the note a name.'), taken: T('There is a note with that name already.'), 'no-project': T('Open a chat in a project folder first.'),
  }[r.code] || T('That didn’t work: {0}', r.error || ''));

  async function load() {
    const r = await api(`/api/memory?${new URLSearchParams(ref())}`);
    if (view.key && !r.project) { view.key = ''; return load(); } // (its last note went, and the project's place with it)
    if (view.tab === 'project' && !r.project && r.projects.length) { view.key = r.projects[0].key; return load(); } // a chat without a folder: another project's notes
    data = r; Object.assign(state.settings, { savedInfo: r.savedInfo, memories: r.memories });
    if (view.tab === 'history') log = (await api('/api/memory/history')).list;
    return loadNote();
  }
  // A note's text is read when it is opened: the list has only its one line.
  async function loadNote() {
    const id = view.tab === 'project' ? selected() : ''; if (!id) { note = null; return; }
    note = await api(`/api/memory/note?${new URLSearchParams({ ...ref(), name: id })}`).then((r) => r.note, () => null);
  }

  // ---- the list on the left: groups of { id, text, dim, side }
  const match = (t) => { const all = fold(t); return fold(view.q).split(/\s+/).filter(Boolean).every((w) => all.includes(w)); };
  function groups() {
    if (view.tab === 'saved') return summarySections(data.savedInfo.filter((x) => match(x.text))).map((g) => ({ head: T(g.section.name), rows: g.lines.map((x) => ({ id: x.id, text: days(firstLine(x.text), x), dim: x.muted })) }));
    if (view.tab === 'chats') {
      const list = filterMemories(data.memories, { q: view.q }).map((i) => data.memories[i]); const kind = (x) => (CAT_ORDER.includes(x.category) ? x.category : 'note');
      return CAT_ORDER.map((c) => ({ head: T(CAT_NAMES[c]), rows: list.filter((x) => kind(x) === c).map((x) => ({ id: x.id, text: x.text, dim: x.muted, side: !x.muted && alwaysIncluded(x) ? ic('pin-fill', 'pin') : '' })) }));
    }
    if (view.tab === 'project') { const list = (data.project?.notes || []).filter((x) => match(`${x.name.replace(/-/g, ' ')} ${x.description}`)); return NOTE_KINDS.map((k) => ({ head: T(NOTE_KIND_NAMES[k]), rows: list.filter((x) => x.kind === k).map((x) => ({ id: x.name, text: x.description })) })); }
    const list = log.filter((x) => match(`${x.text} ${x.before || ''} ${x.project || ''}`));
    return byDate(list.map((x) => ({ ...x, updated: x.at })), { T, lang: uiLang() }).map((g) => ({ head: g.label, rows: g.items.map((x) => ({ id: x.id, text: firstLine(x.text), icon: CHANGE_ICON[x.what] })) }));
  }
  const days = (t, x) => (isOwn(x) ? t : sayDays(t, timeLocale())); // (your own words stay as you wrote them)
  const rows = () => groups().flatMap((g) => g.rows);
  function selected() { const all = rows(); const id = view.open[view.tab]; return all.some((x) => x.id === id) ? id : all[0]?.id || ''; }
  const itemNow = () => { const id = selected(); return view.tab === 'saved' ? data.savedInfo.find((x) => x.id === id) : view.tab === 'chats' ? data.memories.find((x) => x.id === id) : view.tab === 'project' ? data.project?.notes.find((x) => x.name === id) : log.find((x) => x.id === id); };

  // ---- drawing
  function drawTabs() {
    const n = { saved: data.savedInfo.length, chats: data.memories.length, project: data.project?.notes.length || 0 };
    $('.mw-tabs', el).innerHTML = [...MEMORY_SYSTEMS.map((x) => [x.id, T(`${x.name} ({0})`, num(n[x.id]))]), ['history', T('History')]].map(([id, label]) => `<button type="button" data-tab="${id}" class="${view.tab === id ? 'on' : ''}" aria-pressed="${view.tab === id}">${esc(label)}</button>`).join('');
    reserveBold(el);
    const sys = memorySystem(view.tab); const on = sys && data.on[sys.id];
    $('.mw-top', el).innerHTML = sys ? `<label class="mm-row"><span>${esc(T(sys.name))}<small>${esc(on ? T(ABOUT[sys.id]) : T('Turned off: no chat gets anything from it, and nothing is added.'))}</small></span><input type="checkbox" class="switch" data-kind="${sys.key}" ${on ? 'checked' : ''}></label>`
      : `<div class="mm-row"><span>${esc(T('History'))}<small>${esc(T('What was added, changed and deleted in the last {0} days. What was changed or deleted can be put back.', data.days))}</small></span></div>`;
    $('.mw-panes', el).classList.toggle('off', !!sys && !on); $('.mw-panes', el).classList.toggle('doc', view.tab === 'saved'); $('.mw-tell', el).hidden = view.tab !== 'saved' || !on;
  }
  function drawLeft() {
    const others = data.projects.filter((p) => p.key !== data.project?.key); const pick = view.tab === 'project' && others.length > 0;
    $('.mw-pick', el).innerHTML = pick ? `<select id="mw-project" class="notranslate" aria-label="${esc(T('Project'))}">${[...(data.project ? [{ key: data.project.key, name: data.project.name }] : []), ...others].map((p) => `<option value="${esc(p.key)}" ${p.key === data.project?.key ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : '';
    $('#mw-search', el).hidden = !view.q && { saved: data.savedInfo, chats: data.memories, project: data.project?.notes || [], history: log }[view.tab].length < SEARCH_FROM;
    drawList();
    const used = data.savedInfo.reduce((n, x) => n + x.text.length, 0); const link = (act, text) => ` <button type="button" class="mw-link" data-do="${act}">${esc(text)}</button>`;
    $('.mw-foot', el).innerHTML = view.tab === 'saved' ? `${used ? esc(T('{0} of {1} characters used', num(used), num(SAVED_TOTAL))) : ''}${link('options', T('How It Learns'))}`
      : view.tab === 'chats' ? `${esc(state.settings.autoMemory ? T('Learning from chats is on.') : T('Learning from chats is off.'))}${link('options', T('Change'))}`
        : view.tab === 'project' && data.project?.notes.length ? `${esc(T('Kept as files on this PC.'))}${link('folder', T('Open Folder'))}` : '';
  }
  function drawList() {
    const box = $('.mw-list', el); const id = selected(); const at = view.options || (view.edit && !view.edit.id) ? '' : id;
    const row = (x) => `<button type="button" class="mw-row${x.id === at ? ' on' : ''}${x.dim ? ' dim' : ''}" data-id="${esc(x.id)}"${x.id === at ? ' data-cursor' : ''}>${x.icon ? ic(x.icon) : ''}<span class="mw-text notranslate">${esc(x.text)}</span>${x.side || ''}</button>`;
    const shown = groups().filter((g) => g.rows.length); const had = box.contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
    box.innerHTML = shown.map((g) => `${g.head ? `<div class="mw-head">${esc(g.head)}</div>` : ''}${moreList(g.rows.map(row), 60, `memory-${view.tab}-${g.head || ''}`)}`).join('') || (view.q ? `<p class="empty-note">${esc(T('No matching memories'))}</p>` : '');
    if (had !== undefined) box.querySelector(`.mw-row[data-id="${CSS.escape(had)}"]`)?.focus({ preventScroll: true }); // (the row you are on stays the one the keys move from)
  }
  const meta = (x, who) => `<div class="mw-meta">${esc([T('Saved {0}', when(x.updated || x.created)), T(who)].join(' · '))}</div>`;
  const acts = '<div class="mw-acts"><button type="button" class="btn small" data-do="edit">Edit</button><button type="button" class="btn small" data-do="delete">Delete</button></div>';
  const toggle = (key, on, label, text) => `<label class="mm-row"><span>${esc(label)}<small>${esc(text)}</small></span><input type="checkbox" class="switch" data-set="${key}" ${on ? 'checked' : ''}></label>`;
  // Where it was learned: the chats, to open again.
  const from = (ids) => { const list = (ids || []).map((id) => state.sessions.find((x) => x.id === id)).filter(Boolean).slice(0, 5); return list.length ? `<div class="mw-from"><span>${esc(T('From:'))}</span>${list.map((c) => `<button type="button" class="mw-link notranslate" data-chat="${esc(c.id)}">${esc(shownTitle(c.title))}</button>`).join('')}</div>` : ''; };
  const wordsBox = (t, cls = '') => `<div class="mw-box plain notranslate${cls}">${esc(t)}</div>`;
  function drawRight() {
    drawBuild(); const box = $('.mw-right', el); box.scrollTop = 0; $('.mw-add', el).hidden = !!view.edit || view.tab === 'history' || (view.tab === 'project' && !data.project);
    if (view.edit) { drawForm(box); return; }
    if (view.options && ['saved', 'chats'].includes(view.tab)) { drawOptions(box); return; }
    const x = itemNow();
    if (!x) {
      const text = view.q ? '' : view.tab === 'saved' ? T('Nothing here yet. It fills up as you chat, while learning is on, and you can write your own lines.') : view.tab === 'chats' ? T('Nothing learned yet. This fills up as you chat, while learning is on.')
        : view.tab === 'project' ? (data.project ? T('No notes about {0} yet. The AI writes them as it works, and you can add your own.', data.project.name) : T('This chat has no project folder. Notes are kept for chats in a folder or Git repository.')) : T('Nothing changed in the last {0} days', data.days);
      box.innerHTML = text ? `<p class="empty-note">${esc(text)}</p>${view.tab === 'saved' && canBuild() ? `<div class="mw-acts mid"><button type="button" class="btn" data-do="build">${esc(T('Write It from My Chats'))}</button></div>` : ''}` : ''; return;
    }
    if (view.tab === 'saved') {
      const long = x.text.includes('\n') || x.text.length > 220;
      box.innerHTML = `<div class="mw-title notranslate">${esc(days(firstLine(x.text), x))}</div>${meta(x, x.by === 'agent' ? 'you asked the AI to keep it' : isOwn(x) ? 'by you' : 'from what you said in a chat')}${acts}${long ? wordsBox(x.text) : ''}${from(x.chats)}
        <div class="mw-sets">${toggle('use', !x.muted, T('Use in Chats'), T('Turned off, it stays here and no chat gets it.'))}</div>`;
    } else if (view.tab === 'chats') {
      box.innerHTML = `<div class="mw-title all notranslate">${esc(x.text)}</div>${meta(x, x.source === 'you' ? 'by you' : x.source === 'agent' ? 'by the AI' : 'from your chats')}${acts}${from(x.chats)}
        <div class="mw-sets">${toggle('core', alwaysIncluded(x), T('Always Include'), T('In every chat, not only when it fits what you ask. It also stays when its chats are deleted.'))}${toggle('use', !x.muted, T('Use in Chats'), T('Turned off, it stays here and no chat gets it.'))}</div>`;
    } else if (view.tab === 'project') {
      const file = data.project.dir ? `${data.project.dir}${data.project.dir.includes('\\') ? '\\' : '/'}${x.name}.md` : '';
      box.innerHTML = `<div class="mw-title notranslate">${esc(x.description)}</div>${file ? `<button type="button" class="mw-path notranslate" data-path="${esc(file)}" title="${esc(file)}">${esc(midPath(file))}</button>` : ''}${meta(x, x.by === 'you' ? 'by you' : 'by the AI')}${acts}${from(x.chat ? [x.chat] : [])}
        <div class="mw-box md notranslate">${note ? md(note.text) : ''}</div>`;
      noteLinks($('.mw-box', box));
    } else {
      const kind = memorySystem(x.kind)?.name || ''; const back = x.canPutBack ? `<div class="mw-acts"><button type="button" class="btn small" data-do="back">${esc(T('Put Back'))}</button></div>` : '';
      box.innerHTML = `<div class="mw-title">${esc(T(CHANGE[x.what]))}</div><div class="mw-meta">${esc([capital(when(x.at)), T(BY[x.by] || 'by you'), T(kind)].filter(Boolean).join(' · '))}${x.project ? ` · <span class="notranslate">${esc(x.project)}</span>` : ''}</div>${back}
        ${x.what === 'changed' && x.before !== x.text ? `<div class="mw-sub">${esc(T('Before'))}</div>${wordsBox(x.before, ' was')}<div class="mw-sub">${esc(T('After'))}</div>` : ''}${wordsBox(x.text, x.what === 'removed' ? ' was' : '')}`;
    }
  }
  // [[other-note]] in a note opens that note.
  function noteLinks(box) {
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (/\[\[[^\]\n]{1,80}\]\]/.test(n.nodeValue) && !n.parentElement.closest('pre, code, a, button') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode); const names = new Set(data.project.notes.map((n) => n.name));
    for (const n of nodes) {
      const frag = document.createDocumentFragment();
      for (const [i, part] of n.nodeValue.split(/\[\[([^\]\n]{1,80})\]\]/).entries()) {
        if (i % 2 === 0 || !names.has(part)) { frag.append(part); continue; }
        const b = document.createElement('button'); b.type = 'button'; b.className = 'mw-link'; b.dataset.note = part; b.textContent = part; frag.append(b);
      }
      n.replaceWith(frag);
    }
  }
  function drawOptions(box) {
    const s = state.settings; const l = data.learn || {}; const row = (key, on, label, text) => `<label class="mm-row"><span>${esc(label)}<small>${esc(text)}</small></span><input type="checkbox" class="switch" data-kind="${key}" ${on ? 'checked' : ''}></label>`;
    box.innerHTML = `<div class="mw-title">${esc(T('How It Learns'))}</div><div class="mw-sets">
      ${row('autoMemory', s.autoMemory, T('Learn from Chats'), T('Keeps lasting things you say about yourself: right after a reply, and every few hours from the chats that changed, while nothing runs. Questions and one-off tasks are never kept. It asks your chat’s own model, and one on this PC only while it is loaded.'))}
      ${row('memCheckIn', s.memCheckIn !== false, T('Ask How Things Went'), T('When you begin a new chat with a hello, the AI may ask about something that was going on, once for each thing.'))}
      ${row('memoryTidy', s.memoryTidy, T('Tidy Once a Day'), T('A model merges what says the same thing and drops what is out of date.'))}
      ${row('memoryConsolidation', s.memoryConsolidation, T('Consolidate While Idle (Auto-Dream)'), T('After 15 minutes with nothing running, at most every 6 hours: merges memories that say the same thing, keeps the newer of two that disagree and drops expired ones. No model call.'))}</div>
      <div class="mw-meta">${esc([l.at ? T('Last read your chats {0}.', when(l.at)) : '', l.waiting ? many(l.waiting, '1 chat has something new to read.', '{0} chats have something new to read.') : ''].filter(Boolean).join(' '))}</div>
      <div class="mw-acts"><button type="button" class="btn small" data-do="learn">${esc(T('Learn Now'))}</button>${canBuild() ? `<button type="button" class="btn small" data-do="build">${esc(T('Write It from My Chats'))}</button>` : ''}<button type="button" class="btn small" data-do="options">${esc(T('Done'))}</button></div>`;
  }

  // ---- writing one, on the right
  function drawForm(box) {
    const { kind, id } = view.edit; const isNew = !id; const x = isNew ? {} : kind === 'project' ? note || {} : (kind === 'saved' ? data.savedInfo : data.memories).find((y) => y.id === id) || {};
    const area = (label, text, more = '') => `<div class="field grow"><label for="mw-text">${esc(label)}</label><textarea id="mw-text" ${more}>${esc(text || '')}</textarea></div>`;
    const kindOf = (list, at) => `<div class="field"><label for="mw-kind">${esc(T('Kind'))}</label><select id="mw-kind">${list.map(([v, l]) => `<option value="${v}" ${v === at ? 'selected' : ''}>${esc(T(l))}</option>`).join('')}</select></div>`;
    box.innerHTML = `<div class="mw-form">${kind === 'saved' ? area(isNew ? T('What should every chat know?') : T('Memory Summary'), x.text, `placeholder="${esc(T('I’m a teacher. Keep answers short and use metric units.'))}"`)
      : kind === 'chats' ? `${area(isNew ? T('What should be remembered?') : T('Memory'), x.text)}${kindOf(CAT_ORDER.filter((c) => MEM_CATS.includes(c)).map((c) => [c, CAT_NAMES[c]]), x.category || 'preference')}`
        : `<div class="field-row"><div class="field"><label for="mw-name">${esc(T('Name'))}</label><input type="text" id="mw-name" value="${esc(x.name || '')}" placeholder="release-steps" spellcheck="false"></div>${kindOf(NOTE_KINDS.map((k) => [k, NOTE_KIND_NAMES[k]]), x.kind || 'decision')}</div>
        <div class="field"><label for="mw-line">${esc(T('In One Line'))}</label><input type="text" id="mw-line" value="${esc(x.description || '')}" placeholder="${esc(T('What is in it, and when it matters'))}"></div>${area(T('Note'), x.text, 'spellcheck="false"')}`}
      <div class="mw-err" role="alert"></div><div class="mw-acts end"><span class="mw-count"></span><button type="button" class="btn" data-do="cancel">${esc(T('Cancel'))}</button><button type="button" class="btn primary" data-do="save">${esc(T('Save'))}</button></div></div>`;
    const text = $('#mw-text', box); const count = () => { $('.mw-count', box).textContent = kind === 'saved' && text.value.length > SAVED_MAX * 0.5 ? T('{0} of {1} characters', num(text.value.trim().length), num(SAVED_MAX)) : ''; };
    text.oninput = count; count(); (kind === 'project' && isNew ? $('#mw-line', box) : text).focus({ preventScroll: true });
  }
  let saving = false;
  async function save() {
    if (saving || !view.edit) return;
    saving = true; const btn = $('[data-do=save]', el); if (btn) btn.disabled = true;
    try {
      const { kind, id } = view.edit; const at = (sel) => $(sel, el)?.value ?? ''; const text = at('#mw-text'); let r;
      if (kind === 'saved') r = await call('saved', { action: id ? 'change' : 'add', id, text });
      else if (kind === 'chats') r = await call('chats', { action: 'add', id, text, category: at('#mw-kind'), core: true });
      else r = await call('note', { ...ref(), was: id || '', name: at('#mw-name'), description: at('#mw-line'), kind: at('#mw-kind'), text });
      if (!r.ok) { const err = $('.mw-err', el); if (err) err.textContent = why(r); return; }
      view.edit = null; view.q = ''; const q = $('#mw-search', el); if (q) q.value = '';
      view.open[kind] = kind === 'project' ? r.note?.name : r.entry?.id; await refresh();
    } finally {
      saving = false; if (btn?.isConnected) btn.disabled = false;
    }
  }

  async function remove(x) {
    if (!x) return;
    const name = String(view.tab === 'project' ? x.description : x.text); const label = T('Deleted “{0}”', name.replace(/\s+/g, ' ').slice(0, 60));
    if (view.tab === 'chats') { await forgetLearned(data.memories.indexOf(x), name, refresh); return; }
    if (view.tab === 'saved') {
      const at = data.savedInfo.indexOf(x); const r = await call('saved', { action: 'remove', id: x.id }); if (!r.ok) { toast(why(r), true); return; }
      await refresh(); undoToast(label, async () => { await call('saved', { action: 'restore', entry: r.entry, at }); if (modalShows('memory')) await refresh(); }); return;
    }
    const where = { key: data.project.key, root: data.project.root }; const old = note; const r = await call('note', { ...ref(), action: 'delete', name: x.name }); if (!r.ok) { toast(why(r), true); return; }
    await refresh(); undoToast(label, async () => { await call('note', { ...where, action: 'restore', note: old }); if (modalShows('memory')) await refresh(); });
  }

  // ---- the More menu: what is done with all of them. What can't be done now stays in its place, gray, and says why: an
  // item that is gone after you used it once (Tidy Up… left two memories) looks as if it had been taken away.
  function openMore(button) {
    const n = view.tab === 'saved' ? data.savedInfo.length : view.tab === 'chats' ? data.memories.length : view.tab === 'project' ? data.project?.notes.length || 0 : log.length;
    const file = [{ key: 'import', icon: ic('upload'), label: T('Import…'), desc: view.tab === 'project' ? T('Add notes from a file or Markdown files. Nothing you have is removed.') : T('Add memories from a memory file. Nothing you have is removed.') },
      { key: 'export', icon: ic('download'), label: T('Export…'), desc: !n ? T('Nothing to export yet') : view.tab === 'project' ? T('Save this project’s notes to a file.') : T('Save the Memory Summary and From Chats to one file.'), disabled: !n }]; const few = (min) => (n < min ? T('Needs at least {0} memories', num(min)) : '');
    const items = view.tab === 'history' ? [{ key: 'clearLog', icon: ic('trash'), label: T('Clear History…'), danger: true, disabled: !n }] : [
      ...(view.tab === 'chats' ? [{ key: 'learn', icon: ic('zap'), label: T('Learn Now'), desc: T('Reads what is new in your chats, with the model you use now.') },
        { key: 'tidy', icon: ic('sparkles'), label: T('Tidy Up…'), desc: few(3) || T('A model merges what says the same thing. You see it first.'), disabled: n < 3 },
        { key: 'dream', icon: ic('layers'), label: T('Consolidate Now'), desc: few(2) || T('The same without a model: repeats, disagreements, expired ones.'), disabled: n < 2 }, { sep: true }] : []),
      ...(view.tab === 'project' && !data.project ? [] : [...file, { sep: true }, { key: 'clear', icon: ic('trash'), label: view.tab === 'project' ? T('Delete All Notes…') : T('Forget Everything…'), danger: true, disabled: !n }])];
    popMenu(button, items, (it) => ({ learn, tidy, dream, clear, clearLog, import: () => $('#mw-file', el).click(), export: exportNow }[it.key]()), { cls: 'mem-menu' });
  }
  const modelRef = () => { const m = activeModel(); return m ? `${m.provider}:${m.name}` : ''; };
  async function learn() {
    for (const b of el.querySelectorAll('[data-do=learn]')) { b.disabled = true; b.textContent = T('Reading…'); }
    const r = await call('learn', { model: modelRef() });
    toast(r.ok ? (r.added || r.updated ? T('Read your chats: {0} new, {1} updated', num(r.added), num(r.updated)) : T('Nothing new about you in your chats.')) : r.code === 'running' ? T('It is reading your chats already.') : T('That didn’t work: {0}', r.error || ''), !r.ok && r.code !== 'running');
    if (modalShows('memory')) await refresh();
  }
  // As often as you like, not only for the first summary: what is in there already isn't written twice, and what you deleted
  // doesn't come back.
  const canBuild = () => !!data.learn && data.on.saved && (data.memories.length > 0 || state.sessions.length > 0);
  // The summary, from the chats and details there are.
  async function build() {
    for (const b of el.querySelectorAll('[data-do=build]')) { b.disabled = true; b.textContent = T('Reading…'); }
    const r = await call('build', { model: modelRef() });
    toast(r.ok ? (r.added ? many(r.added, 'Wrote 1 line about you', 'Wrote {0} lines about you') : T('Nothing new about you in your chats.')) : r.code === 'running' ? T('It is reading your chats already.') : T('That didn’t work: {0}', r.error || ''), !r.ok && r.code !== 'running');
    view.options = false; if (modalShows('memory')) await refresh();
  }
  // The line under the summary: "I moved to Osaka", "forget my cat". The model reads it, code checks it, and it can be undone.
  async function tell() {
    const f = $('#mw-tell', el); const b = $('[data-do=tell]', el); const text = f.value.trim(); if (!text || b.disabled) return; const m = activeModel(); const was = { savedInfo: data.savedInfo, memories: data.memories };
    b.disabled = true; b.textContent = T('Reading…'); let ops = []; let failed = m ? '' : T('No model available yet');
    if (m) try { ops = await readForMemory({ userText: text, savedInfo: data.savedInfo, memories: data.memories, on: data.on, told: true, complete: (msgs) => complete(m, msgs) }); } catch (e) { failed = e.message; }
    const r = ops.length ? await call('update', { ops, by: 'you' }) : { ok: !failed, done: [], error: failed }; if (!modalShows('memory')) return;
    b.disabled = false; b.textContent = T('Send');
    if (!r.ok) { toast(why(r), true); return; } if (!r.done.length) { toast(T('Nothing to change in what you wrote. Add… keeps it word for word.')); return; }
    f.value = ''; f.defaultValue = ''; const list = (what) => r.done.filter((d) => d.what === what).map((d) => d.text).join(' · ');
    undoToast([['added', 'Remembered: {0}'], ['updated', 'Updated memory: {0}'], ['forgot', 'Forgot: {0}']].filter(([w]) => list(w)).map(([w, t]) => T(t, list(w))).join(' · ').slice(0, 200), async () => { await putSettings({ ...was, memoryBy: 'back' }); if (modalShows('memory')) await refresh(); });
    await refresh();
  }
  async function dream() {
    // First what it would change (nothing is written), then the same pass for real.
    const run = (body) => api('/api/memories/consolidate', { method: 'POST', body: JSON.stringify(body) }).catch((e) => ({ ok: false, error: e.message })); const r = await run({ dryRun: true });
    if (!r.ok) { toast(r.skipped === 'already_running' ? T('Consolidation is already running.') : r.error || T('It didn’t work.'), true); return; }
    if (!r.changed) { toast(T('Nothing to consolidate: no repeats, disagreements or expired memories.')); return; }
    const lines = [...(r.merges || []).map((g) => `${T('Merge')}: ${g.from.map((t) => `“${t}”`).join(' + ')} → “${g.text}”`), ...(r.contradictions || []).map((c) => `${T('Keep the newer')}: “${c.keptText}” · ${T('Delete')}: “${c.droppedText}”`),
      ...(r.pruned || []).map((d) => `${T('Delete')}: “${d.text}”${d.why ? inBrackets(tr(d.why)) : ''}`)];
    if (await confirmDialog(T('Consolidate memories?'), lines.join('\n\n'), T('Apply'))) { const a = await run({ apply: true }); if (!a.ok) toast(a.error || T('It didn’t work.'), true); }
    await openMemory();
  }
  async function tidy() {
    const more = $('[data-do=more]', el); more.disabled = true; more.textContent = T('Tidying…');
    const r = await api('/api/memories/tidy', { method: 'POST', body: JSON.stringify({ model: modelRef() }) }).catch((e) => ({ ok: false, error: e.message }));
    if (!modalShows('memory')) return; // (closed while the model was reading)
    if (!r.ok) { toast(r.error, true); await openMemory(); return; }
    if (!r.merges.length && !r.drops.length) { toast(T('Nothing to tidy: no repeats or outdated memories found.')); await openMemory(); return; }
    const body = [...r.merges.map((g) => `${T('Merge')}: ${g.from.map((t) => `“${t}”`).join(' + ')} → “${g.text}”`), ...r.drops.map((d) => `${T('Delete')}: “${d.text}”${d.why ? inBrackets(d.why) : ''}`)].join('\n\n');
    if (await confirmDialog(T('Tidy memories?'), body, T('Apply'))) await api('/api/memories/tidy', { method: 'POST', body: JSON.stringify({ apply: true, merges: r.merges, drops: r.drops }) }).catch((e) => toast(e.message, true));
    await openMemory();
  }
  async function clear() {
    const n = view.tab === 'saved' ? data.savedInfo.length : view.tab === 'chats' ? data.memories.length : data.project.notes.length; const kind = view.tab; const where = ref();
    const ask = kind === 'project' ? [T('Delete all notes?'), T('All notes about {0} ({1}) will be deleted, and their history too. This can’t be undone.', data.project.name, num(n)), T('Delete All Notes')]
      : [T('Forget everything?'), kind === 'saved' ? T('Everything in the Memory Summary ({0}) will be deleted, and its history too. This can’t be undone.', num(n)) : T('Everything learned from your chats ({0}) will be deleted, and its history too. This can’t be undone.', num(n)), T('Forget Everything')];
    if (await confirmDialog(...ask)) { const r = await call('forget', { kind, ...where }); if (!r.ok) toast(why(r), true); }
    await openMemory();
  }
  async function clearLog() {
    if (await confirmDialog(T('Clear the history?'), T('Your memories stay, but nothing from the last {0} days can be put back anymore.', data.days), T('Clear History'))) await call('history', { action: 'clear' });
    await openMemory();
  }
  async function exportNow() {
    if (view.tab !== 'project') { await exportMemories(); return; }
    try {
      const j = await api(`/api/memory/export?${new URLSearchParams({ kind: 'project', ...ref() })}`); const slug = data.project.key.replace(/-[0-9a-f]{10}$/, '');
      const r = await download(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' }), `comedy-harness-notes-${slug}-${new Date().toISOString().slice(0, 10)}.json`);
      if (r.saved) toast(many(j.notes.length, 'Exported 1 note → {1}', 'Exported {0} notes → {1}', r.name));
    } catch (e) { toast(T('That didn’t work: {0}', e.message || ''), true); }
  }
  async function importNow(list) {
    const files = await Promise.all([...list].map(async (f) => ({ name: f.name, text: await f.text() })));
    const r = await call('import', { files, into: view.tab === 'history' ? 'chats' : view.tab, ...ref() }); const bad = r.problems?.[0];
    if (r.ok === false) toast(T('That didn’t work: {0}', r.error || ''), true);
    else if (r.added || r.updated) toast(T('Imported memories: {0} new, {1} updated, {2} skipped', num(r.added), num(r.updated), num(r.skipped || 0)));
    else if (!bad) toast(T('Nothing new in that file'));
    if (bad) toast(bad.code === 'no-project' ? T('Open a chat in a project folder first.') : bad.code === 'json' ? T('{0} isn’t valid JSON.', bad.file) : bad.code === 'none' ? T('{0} has no memories in it.', bad.file) : T('Couldn’t import {0}: {1}', bad.file, bad.error), true);
    await refresh();
  }

  // ---- the window
  function draw() { drawTabs(); drawLeft(); drawRight(); }
  // Write It from My Chats, beside More: on the summary's tab, unless it stands in the middle (nothing there yet) or in How It Learns.
  function drawBuild() { $('#mw-more', el).hidden = view.tab === 'project' && !data.project; /* (nothing it could do) */ const b = $('.mw-build', el); b.hidden = view.tab !== 'saved' || view.options || !data.savedInfo.length || !canBuild(); b.disabled = false; b.textContent = T('Write It from My Chats'); }
  async function refresh() { await load(); if (modalShows('memory')) draw(); }
  // Something was saved by the AI or another window: shown at once, unless you are writing.
  function memoryChanged() { if (modalShows('memory') && !view.edit) refresh().catch(() => {}); }
  // Leaving a form with something typed in it asks first (leaveTyped); then go.
  const leave = (go) => leaveTyped(async () => { view.edit = null; await go(); });
  async function act(name) {
    if (name === 'edit') { view.edit = { kind: view.tab, id: selected() }; draw(); } else if (name === 'cancel') { view.edit = null; draw(); } else if (name === 'save') await save();
    else if (name === 'delete') await remove(itemNow());
    else if (name === 'options') await leave(() => { view.options = !view.options; draw(); });
    else if (name === 'learn') await learn(); else if (name === 'build') await build(); else if (name === 'tell') await tell();
    else if (name === 'folder') await revealPath(data.project.dir);
    else if (name === 'back') { const x = itemNow(); if (!x) return; const r = await call('history', { action: 'back', id: x.id }); if (!r.ok) toast(why(r), true); else toast(T('Put back: {0}', firstLine(x.before || x.text).slice(0, 80))); view.open.history = ''; await refresh(); } else if (name === 'close') await leave(closeModal);
  }
  // o: { tab, id }: where it opens (a card in a chat, the chat's own menu), else where you left it.
  async function openMemory(o = {}) {
    const still = windowTurn();
    place = placeOf(state.current); if (o.tab) Object.assign(view, { tab: o.tab, q: '', options: false, key: '' }); if (o.id) view.open[view.tab] = o.id;
    view.edit = null; try { await load(); } catch (e) { toast(e.message, true); return; }
    if (!still()) return;
    openModal(`<div class="mw"><h2>${esc(T('Memory'))}</h2><p class="sub">${esc(T('What is kept from one chat to the next. What you say in a chat stays in that chat’s own context, which works with all of this turned off.'))}</p>
      <div class="tabs mw-tabs"></div><div class="mw-top"></div>
      <div class="mw-panes"><div class="mw-left"><div class="mw-pick"></div><input type="text" id="mw-search" value="${esc(view.q)}" placeholder="${esc(T('Search'))}" aria-label="${esc(T('Search'))}" spellcheck="false"><div class="mw-list"></div><div class="mw-tell"><input type="text" id="mw-tell" placeholder="${esc(T('Tell it what to add, change or forget'))}" aria-label="${esc(T('Tell it what to add, change or forget'))}"><button type="button" class="btn small" data-do="tell">${esc(T('Send'))}</button></div><div class="mw-foot"></div></div><div class="mw-right"></div></div>
      <input type="file" id="mw-file" accept=".json,.md,.txt,application/json,text/markdown,text/plain" multiple hidden>
      <div class="modal-actions"><button type="button" class="btn" id="mw-more" data-do="more" data-pop aria-haspopup="menu">${esc(T('More'))} ${ic('chev')}</button><button type="button" class="btn mw-build" data-do="build" hidden>${esc(T('Write It from My Chats'))}</button><span class="spacer"></span><button type="button" class="btn" data-do="close">${esc(T('Close'))}</button><button type="button" class="btn primary mw-add" data-do="add">${esc(T('Add…'))}</button></div></div>`, (box) => {
      el = $('.mw', box); draw();
      let searchSeq = 0;
      $('#mw-search', el).oninput = async (e) => { const seq = ++searchSeq; view.q = e.target.value; if (view.edit) { drawList(); return; } view.options = false; drawList(); await loadNote(); if (seq === searchSeq && el.isConnected) drawRight(); };
      $('#mw-tell', el).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); tell(); } };
      $('#mw-file', el).onchange = async (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await importNow(f); };
      el.onchange = async (e) => {
        const t = e.target;
        if (t.id === 'mw-project') { view.key = t.value; view.open.project = ''; await leave(refresh); } else if (t.dataset.kind) { try { await putSettings({ [t.dataset.kind]: t.checked }); } catch (err) { toast(err.message, true); } await refresh(); } else if (t.dataset.set) {
          const x = itemNow(); if (!x) return; const r = view.tab === 'saved' ? await call('saved', { action: 'pause', id: x.id, muted: !t.checked }) : await call('chats', { action: 'set', id: x.id, ...(t.dataset.set === 'core' ? { core: t.checked } : { muted: !t.checked }) });
          if (!r.ok) toast(why(r), true); await refresh();
        }
      };
      el.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b || !el.contains(b)) return; const d = b.dataset;
        if (d.tab) await leave(async () => { Object.assign(view, { tab: d.tab, q: '', options: false }); $('#mw-search', el).value = ''; await refresh(); });
        else if (d.id !== undefined && b.classList.contains('mw-row')) await leave(async () => { view.options = false; view.open[view.tab] = d.id; await loadNote(); drawLeft(); drawRight(); });
        else if (d.note) { view.open.project = d.note; await loadNote(); draw(); } else if (d.path) await revealPath(d.path);
        else if (d.chat) { closeModal(); await openSession(d.chat); } else if (d.do === 'more') openMore(b);
        else if (d.do === 'add') { view.edit = { kind: view.tab, id: '' }; draw(); } else if (d.do) await act(d.do);
      };
      // Arrow keys walk through the list.
      $('.mw-list', el).onkeydown = (e) => { const to = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!to) return; const all = [...e.currentTarget.querySelectorAll('.mw-row')].filter((x) => x.offsetParent); const next = all[all.indexOf(document.activeElement) + to]; if (!next) return; e.preventDefault(); next.focus(); next.click(); };
    });
    $('#modal').dataset.page = 'memory';
  }

  return { memoryChanged, openMemory };
}
