// The Terms tab: background tasks here, the terminals beside them (their screens are in public/app.js).
//
// Background tasks: what runs in this chat, with its time and a Stop button, and under it what finished, the latest first. A
// card opens to the command and what it printed. A command the AI waits for is on the list too, so everything that ran can
// be read again, by you here and by every model with read_tasks (lib/tasks.js on the server).
// The list is asked for again while it is on screen. Cards are changed in place, never drawn anew: an open one keeps its
// place while it prints, and it waits with new lines while you have some of the old ones selected.
import { dateLocale, many, num, shortTime, t as T } from './i18n.js';
import { ansiToHtml } from './term.js';

const ic = (n, cls = '') => `<svg class="ic${cls ? ` ${cls}` : ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const FIRST = 20; // finished ones shown at first; a button shows the rest

// How long one took or has been going, in whole seconds so a running one doesn't jump about: 13s, 5m 30s, 2h 5m, 3d 4h.
export function tookText(ms) {
  const n = Number(ms);
  const s = Number.isFinite(n) ? Math.max(1, Math.round(n / 1000)) : 1; const d = Math.floor(s / 86400); const h = Math.floor(s / 3600) % 24; const m = Math.floor(s / 60) % 60;
  const parts = d ? [[d, 'day'], [h, 'hour']] : h ? [[h, 'hour'], [m, 'minute']] : m ? [[m, 'minute'], [s % 60, 'second']] : [[s, 'second']];
  return parts.map(([n, unit]) => shortTime(n, unit) || `${n}${unit[0]}`).join(' ');
}
// What a card says besides its time: how it ended when that wasn't well, or why it can't be stopped here.
export function taskNote(t) {
  if (t.status === 'running') return t.here === false ? T('Runs in another window of Comedy Harness, so it can only be stopped there.') : '';
  if (t.status === 'killed') return t.lost ? T('Comedy Harness closed while it ran.') : T('Stopped');
  return t.status !== 'error' ? '' : t.exitCode == null ? T('Failed') : T('Failed with exit code {0}', t.exitCode);
}

const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
const setTip = (el, text) => { if (!el || el.dataset.said === text) return; el.dataset.said = text; if (text) el.title = text; else { el.removeAttribute('title'); delete el.dataset.tip; } };
const show = (el, on) => { if (el && el.hidden === !!on) el.hidden = !on; };

// ctx: api, toast, copy (text → true when it is on the clipboard), confirmDialog, askCommand and askInput (→ what was typed,
// or null), working(chat id): the AI is at work there, onRows(chat id, rows): the page keeps its own short list for the dot
// on the panel's button.
export function createTasksPane({ api, toast, copy, confirmDialog, askCommand, askInput, working = () => false, onRows = () => {} }) {
  let chat = { id: '' }; let rows = []; let loaded = false; let all = false; let folded = false;
  const open = new Set(); const cards = new Map(); // task id -> its card
  const texts = new Map(); // task id -> { of, output, dropped, command }: what an open card shows, and which state of the task it is from
  let timer = 0; let asked = 0; let asking = false;

  const root = document.createElement('div'); root.className = 'bt';
  root.innerHTML = `<div class="aux-actions bt-top"><button type="button" class="aux-mini" data-bt="run"></button></div>
    <section class="bt-part" hidden><div class="bt-head"><span class="bt-h"></span><button type="button" class="bt-do" data-bt="stop-all"></button></div><div class="bt-list"></div></section>
    <section class="bt-part" hidden><div class="bt-head"><button type="button" class="bt-h" data-bt="fold"><span></span>${ic('chev', 'bt-chev')}</button><button type="button" class="bt-do" data-bt="clear"></button></div>
      <div class="bt-list"></div><button type="button" class="aux-mini bt-more" data-bt="more" hidden></button></section>
    <div class="aux-empty" hidden>${ic('terminal', 'big')}<b></b><span></span></div>`;
  const [running, finished] = root.querySelectorAll('.bt-part'); const empty = root.querySelector('.aux-empty');
  const at = (el, sel) => el.querySelector(sel);

  function newCard(t) {
    const el = document.createElement('div'); el.className = 'bt-card'; el.dataset.task = t.id;
    el.innerHTML = `<div class="bt-row"><button type="button" class="bt-main" data-bt="open" data-keep="title"><span class="bt-title notranslate"></span>${ic('chev', 'bt-chev')}</button><span class="bt-mark" hidden></span><span class="bt-time notranslate"></span><button type="button" class="bt-stop" data-bt="stop" hidden><i></i></button></div>`;
    return el;
  }
  const took = (t) => tookText((t.completedAt || Date.now()) - t.createdAt);
  function fillCard(el, t) {
    const title = at(el, '.bt-title'); setText(title, t.title || String(t.command || '').split('\n').find((l) => l.trim()) || t.id); title.classList.toggle('code', !t.title);
    const time = at(el, '.bt-time'); setText(time, took(t)); if (!time.dataset.said) setTip(time, T('Started {0}', new Date(t.createdAt).toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' })));
    const mark = at(el, '.bt-mark'); const kind = t.status === 'error' ? 'circle-x' : t.status === 'killed' ? 'square' : '';
    if (mark.dataset.kind !== kind) { mark.dataset.kind = kind; mark.innerHTML = kind ? ic(kind) : ''; } show(mark, !!kind); setTip(mark, kind ? taskNote(t) : '');
    el.classList.toggle('bad', t.status === 'error');
    const stop = at(el, '.bt-stop'); show(stop, t.status === 'running' && t.here !== false); setTip(stop, T('Stop')); stop.setAttribute('aria-label', T('Stop'));
    const on = open.has(t.id); el.classList.toggle('open', on); at(el, '.bt-main').setAttribute('aria-expanded', String(on));
    if (on) fillBody(el, t); else at(el, '.bt-body')?.remove();
  }
  function fillBody(el, t) {
    let body = at(el, '.bt-body');
    if (!body) {
      body = document.createElement('div'); body.className = 'bt-body';
      body.innerHTML = '<pre class="bt-cmd"></pre><pre class="bt-out" tabindex="0" hidden></pre><div class="bt-none" hidden></div><div class="bt-foot"><span class="bt-note"></span><button type="button" class="aux-mini" data-bt="input"></button><button type="button" class="aux-mini" data-bt="copy"></button></div>';
      el.append(body);
    }
    const had = texts.get(t.id); const out = at(body, '.bt-out'); const print = had?.output || '';
    setText(at(body, '.bt-cmd'), `$ ${(had?.command || t.command || '').trim()}`);
    const sel = document.getSelection(); const held = !!sel && !sel.isCollapsed && out.contains(sel.anchorNode);
    if (had && out.dataset.of !== had.of && !held) {
      const end = !out.dataset.of || out.scrollHeight - out.scrollTop - out.clientHeight < 24; // at its end (or just opened): it follows what is printed
      out.dataset.of = had.of; out.innerHTML = `${had.dropped ? `<i>[${T('The first {0} characters are no longer kept.', num(had.dropped))}]</i>\n` : ''}${ansiToHtml(print.replace(/\s+$/, ''))}`; show(out, !!print.trim());
      if (end) out.scrollTop = out.scrollHeight;
    }
    const none = at(body, '.bt-none'); setText(none, !had ? T('Loading…') : t.status === 'running' ? T('No output yet') : T('No output')); show(none, !print.trim());
    const note = taskNote(t); const input = t.status === 'running' && t.here !== false && t.kind !== 'command';
    setText(at(body, '.bt-note'), note);
    setText(at(body, '[data-bt=input]'), T('Send Input')); show(at(body, '[data-bt=input]'), input);
    setText(at(body, '[data-bt=copy]'), T('Copy Output')); show(at(body, '[data-bt=copy]'), !!print.trim());
    show(at(body, '.bt-foot'), !!note || input || !!print.trim());
  }
  // The cards of a list in their order; one that is there already stays as it is.
  function fillList(list, of) {
    of.forEach((t, i) => {
      let el = cards.get(t.id); if (!el) { el = newCard(t); cards.set(t.id, el); }
      if (list.children[i] !== el) { const out = at(el, '.bt-out'); const y = out?.scrollTop; list.insertBefore(el, list.children[i] || null); if (y) out.scrollTop = y; } // (a moved box forgets how far it was scrolled)
      fillCard(el, t);
    });
    while (list.children.length > of.length) list.lastElementChild.remove();
  }
  function draw() {
    const now = rows.filter((t) => t.status === 'running').sort((a, b) => a.createdAt - b.createdAt); // (the longest first, so a new one moves nothing)
    const ended = rows.filter((t) => t.status !== 'running').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    for (const [id] of cards) if (!rows.some((t) => t.id === id)) { cards.get(id).remove(); cards.delete(id); texts.delete(id); }
    setText(at(root, '[data-bt=run]'), T('+ Run Command')); show(at(root, '.bt-top'), !!chat.id);
    show(running, !!now.length); setText(at(running, '.bt-h'), T('Running · {0}', num(now.length))); setText(at(running, '.bt-do'), T('Stop All')); show(at(running, '.bt-do'), now.some((t) => t.here !== false));
    fillList(at(running, '.bt-list'), now);
    show(finished, !!ended.length); setText(at(finished, '.bt-h span'), T('Finished · {0}', num(ended.length))); setText(at(finished, '.bt-do'), T('Clear'));
    at(finished, '.bt-h').setAttribute('aria-expanded', String(!folded)); finished.classList.toggle('folded', folded);
    const first = folded ? [] : all || ended.length <= FIRST + 1 ? ended : ended.slice(0, FIRST); const more = folded ? 0 : ended.length - first.length;
    fillList(at(finished, '.bt-list'), first); setText(at(finished, '.bt-more'), many(more, 'Show 1 More', 'Show {0} More')); show(at(finished, '.bt-more'), more > 0);
    show(empty, loaded && !rows.length); setText(at(empty, 'b'), T('No background tasks')); setText(at(empty, 'span'), T('Commands the agent runs in this chat show up here, with what they printed. The AI can read them again later too.'));
    requestAnimationFrame(tips);
  }
  // A title that doesn't fit is shown in full by its tooltip.
  function tips() { for (const el of cards.values()) { const title = at(el, '.bt-title'); if (title.clientWidth) setTip(at(el, '.bt-main'), title.scrollWidth > title.clientWidth + 1 ? title.textContent.slice(0, 400) : ''); } }

  const stateOf = (t) => `${t.status}:${(t.chars || 0) + (t.dropped || 0)}`;
  // What an open card's task printed, when that changed.
  async function read(t) {
    const of = stateOf(t); const cid = chat.id; if (texts.get(t.id)?.of === of) return false;
    const r = await api(`/api/tasks?sessionId=${encodeURIComponent(cid)}&id=${encodeURIComponent(t.id)}`).catch(() => null);
    if (chat.id !== cid) return false;
    texts.set(t.id, { of, output: String(r?.task?.output || ''), dropped: r?.task?.dropped || 0, command: r?.task?.command || t.command }); return true;
  }
  async function refresh() {
    const of = chat.id; if (!of) { rows = []; loaded = true; draw(); return; }
    if (asking) return;
    asking = true; asked = Date.now();
    try {
      const r = await api(`/api/tasks?sessionId=${encodeURIComponent(of)}`).catch(() => null);
      if (chat.id !== of) return;
      if (r?.tasks) { rows = r.tasks; loaded = true; onRows(of, rows); draw(); }
      if ((await Promise.all(rows.filter((t) => open.has(t.id)).map(read))).some(Boolean) && chat.id === of) draw();
    } finally { asking = false; if (chat.id !== of) refresh(); }
  }
  const onScreen = () => root.isConnected && root.getClientRects().length > 0;
  // Every second: the times that still run. The list itself is asked for more often while something happens.
  function beat() {
    if (!onScreen()) { clearInterval(timer); timer = 0; return; } // (showing the tab again starts it)
    if (document.hidden) return;
    const now = rows.filter((t) => t.status === 'running'); for (const t of now) { const card = cards.get(t.id); if (card) setText(at(card, '.bt-time'), took(t)); }
    if (Date.now() - asked >= (now.length || working(chat.id) ? 1400 : 8000)) refresh();
  }
  const act = (body) => api('/api/tasks', { method: 'POST', body: JSON.stringify({ sessionId: chat.id, workspace: chat.workspace, ...body }) });

  async function run() {
    const command = await askCommand(); if (!command?.trim()) return;
    const start = (confirmed) => act({ action: 'start', command, confirmed, preset: chat.preset });
    try {
      const r = await start(false).catch(async (e) => {
        if (!/download/i.test(e.message) || !(await confirmDialog(T('Download Confirmation'), `${T('This command looks like a download:')}\n${command}`, T('Run & Download')))) throw e;
        return start(true);
      });
      if (r?.task?.id) open.add(r.task.id);
    } catch (e) { toast(e.message, true); }
    refresh();
  }
  root.addEventListener('click', async (e) => {
    const card = e.target.closest('.bt-card'); const t = card && rows.find((x) => x.id === card.dataset.task);
    const what = e.target.closest('[data-bt]')?.dataset.bt || (e.target.closest('.bt-row') ? 'open' : '');
    if (what === 'open' && t) { if (open.has(t.id)) open.delete(t.id); else open.add(t.id); draw(); if (open.has(t.id) && await read(t)) draw(); return; }
    if (what === 'fold') { folded = !folded; draw(); return; }
    if (what === 'more') { all = true; draw(); return; }
    if (what === 'run') { await run(); return; }
    if (what === 'copy' && t) { const ok = await copy(texts.get(t.id)?.output || ''); toast(T(ok ? 'Copied' : 'Couldn’t copy'), !ok); return; }
    try {
      if (what === 'stop' && t) await act({ action: 'kill', task_id: t.id });
      else if (what === 'stop-all') await act({ action: 'kill_all' });
      else if (what === 'input' && t) { const text = await askInput(); if (text == null) return; await act({ action: 'send_input', task_id: t.id, input: text }); }
      else if (what === 'clear') { if (!(await confirmDialog(T('Clear finished tasks?'), T('What they printed is deleted too, so you and the AI can’t read it again.'), T('Clear')))) return; await act({ action: 'clear' }); all = false; }
      else return;
    } catch (err) { toast(err.message, true); }
    refresh();
  });

  return {
    el: root,
    // Shows the tasks of a chat ({ id, workspace, preset }); called again for the same one it only looks for news.
    show(next) {
      if (next.id !== chat.id) { rows = []; loaded = false; all = false; for (const el of cards.values()) el.remove(); cards.clear(); texts.clear(); }
      chat = next; draw();
      if (Date.now() - asked > 400 || !loaded) refresh();
      timer ||= setInterval(beat, 1000);
    },
  };
}
