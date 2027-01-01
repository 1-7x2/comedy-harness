// ask_user cards, safety data-flag banner, sleep timer card and plan note annotations,
// moved out of public/app.js.
import { askSpec, askSpecs, askAnswerText, askAnswersText } from '/turnend.js';
import { traceTime } from '/traceview.js';
import { t as T } from '/i18n.js';

// Why a click always waits for a yes (public/safety.js browserActRisk), on its approval card.
export const MUST_ASK_TEXT = {
  buy: 'This click buys something, so it always waits for your yes.',
  send: 'This click sends or posts something, so it always waits for your yes.',
  delete: 'This click deletes something for good, so it always waits for your yes.',
  terms: 'This click accepts terms or gives permission, so it always waits for your yes.',
  account: 'This click creates an account, so it always waits for your yes.',
  money: 'This click moves money, so it always waits for your yes.',
  form: 'This submits a form, so it always waits for your yes.',
  own: 'An AI made this tool, so it always waits for your yes, whatever it does.',
};

// A timer that is over, in one line: how long the AI slept and what woke it. (While it runs: the row above the box.)
export const SLEEP_WHY = { timer: 'the time was up', task: 'the task had ended', matched: 'what it waited for appeared', message: 'you wrote something', user: 'you woke it', stop: 'stopped' };

// Plan notes: in the plan the user still has to approve, every heading, bullet, paragraph and code block can carry
// notes (s.planNotes[toolCallId] = [{ i, quote, text }]). "Send my notes" sends them back in one message and the
// chat stays in Plan mode, so the model revises the plan instead of building it.
export const PN_BLOCKS = 'h1, h2, h3, h4, h5, h6, li, p, pre, blockquote';
export function planBlocks(root) {
  return [...root.querySelectorAll(PN_BLOCKS)].filter((el) => !el.parentElement?.closest('li, blockquote') || el.matches('li'));
}
export function planNotesMessage(notes) {
  const clip = (t) => (t.length > 90 ? `${t.slice(0, 90)}…` : t);
  return `${T('Please revise the plan. My notes:')}\n\n${notes.map((n, k) => `${k + 1}. ${T('On “{0}”: {1}', clip(n.quote), n.text)}`).join('\n')}`;
}

export function createAskCards({ $, $$, esc, ic, mdi, getState, toolResult, touch, updateMessageEl }) {
  // A result with text that reads like instructions to the AI (public/safety.js): said under its card, with what it said.
  function dataFlagHtml(res) {
    if (!res?.flagged?.length) return '';
    return `<div class="data-flag" title="${esc(res.flagged.join('\n'))}" data-keep="title">${ic('shield', 'inl')}<span>${esc(T('This result has text that reads like instructions to the AI. It was treated as data, not as your words.'))}</span></div>`;
  }
  // ask_user's card (public/turnend.js askSpec). Plain answers are buttons, as before. A real choice (options with a
  // description or a preview, or several picks allowed) is a list: each option with what it means, "Recommended" on the
  // one the AI recommends, and its preview beside the list for the option under the mouse or the keyboard focus. One
  // pick answers at once; several picks are ticked and sent with Send. Typing an answer of your own always works.
  const askPicks = new Map(); // tool call id -> Set of picked labels (kept while the card redraws)
  const askFocus = new Map(); // tool call id -> the option whose preview shows
  function askCard(tc, res, pending) {
    const specs = askSpecs(tc.args || {});
    if (specs.length > 1) return askManyCard(tc, specs, res, pending);
    const spec = specs[0] || askSpec(tc.args || {});
    const q = `<div class="ask-q">${ic('help', 'inl')}<span class="notranslate">${mdi(spec.question || '')}</span></div>`;
    if (res) return `<div class="ask-card done">${q}<div class="ask-said notranslate">${esc(T('You answered: {0}', res.content))}</div></div>`;
    const input = pending ? `<div class="ask-type"><input class="ask-input" type="text" placeholder="${esc(T('Type an answer…'))}">${spec.multi ? `<button class="btn small primary" data-ask-send>${esc(T('Send'))}</button>` : `<button class="btn small primary" data-answer-input>${esc(T('Answer'))}</button>`}</div>` : '';
    if (!spec.rich) return `<div class="ask-card" data-tc="${esc(tc.id)}">${q}${spec.options.length ? `<div class="opts">${spec.options.map((o) => `<button class="btn small notranslate" data-answer="${esc(o.label)}">${esc(o.label)}</button>`).join('')}</div>` : ''}${input}</div>`;
    const picks = askPicks.get(tc.id) || new Set();
    const withPics = spec.options.some((o) => o.preview);
    const focus = Math.min(askFocus.get(tc.id) ?? Math.max(0, spec.options.findIndex((o) => o.recommended)), spec.options.length - 1);
    const rows = spec.options.map((o, i) => `<button type="button" class="ask-opt${picks.has(o.label) ? ' on' : ''}${i === focus && withPics ? ' focus' : ''}${spec.multi ? ' multi' : ''}" data-ask-opt="${i}"${pending ? '' : ' disabled'}><span class="ask-mark">${spec.multi ? ic('tick') : ''}</span><span class="ask-txt"><span class="ask-label"><span class="notranslate">${esc(o.label)}</span>${o.recommended ? `<span class="pp-rec">${esc(T('Recommended'))}</span>` : ''}</span>${o.description ? `<span class="ask-desc notranslate">${esc(o.description)}</span>` : ''}</span></button>`).join('');
    const pic = withPics ? `<pre class="ask-pre notranslate">${esc(spec.options[focus]?.preview || '')}</pre>` : '';
    return `<div class="ask-card rich" data-tc="${esc(tc.id)}">${q}<div class="ask-body${withPics ? ' with-pre' : ''}"><div class="ask-list">${rows}</div>${pic}</div>${input}</div>`;
  }
  // The card's clicks: a row answers (one pick) or is ticked (several); the mouse or the keyboard on a row shows its
  // preview; Send sends the ticked ones and anything typed.
  function askCardClick(e, s, run) {
    const card = e.target.closest('.ask-card[data-tc]'); if (!card || !run) return false;
    const tc = s.messages.flatMap((m) => m.toolCalls || []).find((t) => t.id === card.dataset.tc); if (!tc) return false;
    if (card.classList.contains('many')) return askManyClick(e, s, run, tc, card);
    const spec = askSpecs(tc.args || {})[0] || askSpec(tc.args || {});
    const done = run.pending.get(tc.id);
    const typed = () => $('.ask-input', card)?.value.trim() || '';
    const row = e.target.closest('[data-ask-opt]');
    if (row) {
      const o = spec.options[+row.dataset.askOpt]; if (!o || !done) return true;
      if (!spec.multi) { askPicks.delete(tc.id); askFocus.delete(tc.id); done(askAnswerText(spec, [o.label], typed())); return true; }
      const picks = askPicks.get(tc.id) || new Set();
      if (picks.has(o.label)) picks.delete(o.label); else picks.add(o.label);
      askPicks.set(tc.id, picks);
      row.classList.toggle('on', picks.has(o.label));
      return true;
    }
    if (e.target.closest('[data-ask-send]') && done) {
      const picks = [...(askPicks.get(tc.id) || [])];
      const answer = askAnswerText(spec, picks, typed());
      if (answer) { askPicks.delete(tc.id); askFocus.delete(tc.id); done(answer); }
      return true;
    }
    return false;
  }
  document.addEventListener('pointerover', (e) => askPreviewFor(e.target.closest?.('.ask-card.rich [data-ask-opt]')));
  document.addEventListener('focusin', (e) => askPreviewFor(e.target.closest?.('.ask-card.rich [data-ask-opt]')));
  function askPreviewFor(row) {
    const card = row?.closest('.ask-card[data-tc]'); const pre = card && $('.ask-pre', card); if (!pre) return;
    const tc = getState().current?.messages.flatMap((m) => m.toolCalls || []).find((t) => t.id === card.dataset.tc); if (!tc) return;
    const i = +row.dataset.askOpt;
    askFocus.set(tc.id, i);
    const specs = askSpecs(tc.args || {});
    pre.textContent = (specs.length > 1 ? specs[askMany.get(tc.id)?.at || 0] : specs[0] || askSpec(tc.args || {}))?.options[i]?.preview || '';
    $$('[data-ask-opt]', card).forEach((b) => b.classList.toggle('focus', b === row));
  }
  // Several questions at once (ask_user's questions, up to 4): a tab per question (its header, ticked once answered),
  // one question shown at a time with its options as above, Back and Next, and Send answers once one is answered (the
  // ones left out go back as not answered). A pick on a one-answer question moves on to the next one by itself.
  const askMany = new Map(); // tool call id -> { at, picks: [Set], typed: [''] } while the card is open
  function askManyState(tc, specs) {
    let st = askMany.get(tc.id);
    if (!st || st.picks.length !== specs.length) { st = { at: 0, picks: specs.map(() => new Set()), typed: specs.map(() => '') }; askMany.set(tc.id, st); }
    return st;
  }
  const askManyAnswer = (sp, st, i) => askAnswerText(sp, [...st.picks[i]], st.typed[i]);
  function askManyCard(tc, specs, res, pending) {
    if (res) {
      const answers = Array.isArray(tc.answers) ? tc.answers : [];
      const rows = specs.map((sp, i) => `<div class="ask-done-row"><span class="ask-chip notranslate">${esc(sp.header)}</span><span class="ask-done-q notranslate">${mdi(sp.question)}</span><span class="ask-said notranslate">${esc(answers[i] ? T('You answered: {0}', answers[i]) : T('Not answered'))}</span></div>`).join('');
      return `<div class="ask-card done many">${answers.length ? rows : `<div class="ask-said notranslate">${esc(T('You answered: {0}', res.content))}</div>`}</div>`;
    }
    const st = askManyState(tc, specs);
    const at = Math.min(st.at, specs.length - 1);
    const spec = specs[at];
    const answered = (i) => !!askManyAnswer(specs[i], st, i);
    const tabs = `<div class="ask-tabs" role="tablist">${specs.map((sp, i) => `<button type="button" role="tab" class="ask-tab${i === at ? ' on' : ''}${answered(i) ? ' done' : ''}" data-ask-tab="${i}" aria-selected="${i === at}">${answered(i) ? ic('tick') : `<span class="ask-n">${i + 1}</span>`}<span class="notranslate">${esc(sp.header)}</span></button>`).join('')}</div>`;
    const withPics = spec.options.some((o) => o.preview);
    const focus = Math.min(askFocus.get(tc.id) ?? Math.max(0, spec.options.findIndex((o) => o.recommended)), Math.max(0, spec.options.length - 1));
    const rows = spec.options.map((o, i) => `<button type="button" class="ask-opt${st.picks[at].has(o.label) ? ' on' : ''}${i === focus && withPics ? ' focus' : ''}${spec.multi ? ' multi' : ''}" data-ask-opt="${i}"${pending ? '' : ' disabled'}><span class="ask-mark">${spec.multi ? ic('tick') : ''}</span><span class="ask-txt"><span class="ask-label"><span class="notranslate">${esc(o.label)}</span>${o.recommended ? `<span class="pp-rec">${esc(T('Recommended'))}</span>` : ''}</span>${o.description ? `<span class="ask-desc notranslate">${esc(o.description)}</span>` : ''}</span></button>`).join('');
    const pic = withPics ? `<pre class="ask-pre notranslate">${esc(spec.options[focus]?.preview || '')}</pre>` : '';
    const anyDone = specs.some((_, i) => answered(i));
    const last = at === specs.length - 1;
    const foot = pending ? `<div class="ask-type"><input class="ask-input" type="text" placeholder="${esc(T('Type an answer…'))}" value="${esc(st.typed[at])}"></div>
      <div class="ask-foot"><span class="ask-step">${esc(T('Question {0} of {1}', at + 1, specs.length))}</span><span class="spacer"></span>${at > 0 ? `<button class="btn small" data-ask-back>${esc(T('Back'))}</button>` : ''}${last ? '' : `<button class="btn small" data-ask-next>${esc(T('Next'))}</button>`}<button class="btn small${last || specs.every((_, i) => answered(i)) ? ' primary' : ''}" data-ask-all${anyDone ? '' : ' disabled'}>${esc(T('Send Answers'))}</button></div>` : '';
    return `<div class="ask-card rich many" data-tc="${esc(tc.id)}">${tabs}<div class="ask-q">${ic('help', 'inl')}<span class="notranslate">${mdi(spec.question)}</span></div>${spec.options.length ? `<div class="ask-body${withPics ? ' with-pre' : ''}"><div class="ask-list">${rows}</div>${pic}</div>` : ''}${foot}</div>`;
  }
  function redrawAsk(s, tc) {
    const card = document.querySelector(`.ask-card[data-tc="${CSS.escape(tc.id)}"]`); if (!card) return;
    const run = getState().running.get(s.id);
    card.outerHTML = askCard(tc, toolResult(s, tc), run?.pending.get(tc.id));
    const input = document.querySelector(`.ask-card[data-tc="${CSS.escape(tc.id)}"] .ask-input`);
    if (input && document.activeElement === document.body) input.focus({ preventScroll: true });
  }
  function askManyClick(e, s, run, tc, card) {
    const specs = askSpecs(tc.args || {});
    const st = askManyState(tc, specs);
    const done = run.pending.get(tc.id); if (!done) return true;
    const at = Math.min(st.at, specs.length - 1);
    const keepTyped = () => { const v = $('.ask-input', card)?.value; if (typeof v === 'string') st.typed[at] = v; };
    const go = (i) => { keepTyped(); st.at = Math.max(0, Math.min(specs.length - 1, i)); askFocus.delete(tc.id); redrawAsk(s, tc); };
    const tab = e.target.closest('[data-ask-tab]');
    if (tab) { go(+tab.dataset.askTab); return true; }
    const row = e.target.closest('[data-ask-opt]');
    if (row) {
      const o = specs[at].options[+row.dataset.askOpt]; if (!o) return true;
      keepTyped();
      const picks = st.picks[at];
      if (specs[at].multi) { if (picks.has(o.label)) picks.delete(o.label); else picks.add(o.label); redrawAsk(s, tc); return true; }
      picks.clear(); picks.add(o.label);
      const next = specs.findIndex((_, i) => i > at && !askManyAnswer(specs[i], st, i));
      if (next >= 0) go(next); else redrawAsk(s, tc);
      return true;
    }
    if (e.target.closest('[data-ask-back]')) { go(at - 1); return true; }
    if (e.target.closest('[data-ask-next]')) { go(at + 1); return true; }
    if (e.target.closest('[data-ask-all]')) {
      keepTyped();
      const answers = specs.map((sp, i) => askManyAnswer(sp, st, i));
      if (!answers.some(Boolean)) return true;
      tc.answers = answers; // kept with the chat, so the card shows each answer under its question afterwards
      askMany.delete(tc.id);
      done(askAnswersText(specs, answers));
      return true;
    }
    return false;
  }
  function sleepCard(tc, res) {
    if (!res) return '';
    const z = res.sleep;
    const text = res.ok === false ? T('The timer didn’t start.') : z ? T('Waited {0}: {1}', traceTime(z.sleptMs) || '0s', T(Object.hasOwn(SLEEP_WHY, z.why) ? SLEEP_WHY[z.why] : SLEEP_WHY.timer)) : T('Waited');
    return `<div class="tool-line">${ic('clock', 'inl')}<span>${esc(text)}</span>${tc.args?.reason ? `<span class="tl-args-plain notranslate">· ${esc(String(tc.args.reason).slice(0, 120))}</span>` : ''}</div>`;
  }
  function planWithNotes(html, notes) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    planBlocks(tpl.content).forEach((el, i) => {
      el.classList.add('pn-able');
      el.dataset.pn = i;
      const mine = notes.map((n, k) => ({ ...n, k })).filter((n) => n.i === i);
      if (!mine.length) return;
      const box = document.createElement('div');
      box.className = 'pn-notes';
      box.innerHTML = mine.map((n) => `<div class="pn-note">${ic('note', 'inl')}<span class="pn-text">${esc(n.text)}</span><button class="icon-btn pn-del" data-pn-del="${n.k}" data-tip="${esc(T('Remove Note'))}">${ic('x')}</button></div>`).join('');
      if (el.matches('li')) el.append(box); else el.after(box);
    });
    return tpl.innerHTML;
  }
  function planNoteEditor(card, block) {
    $$('.pn-edit', card).forEach((x) => x.remove());
    const ed = document.createElement('div');
    ed.className = 'pn-edit';
    ed.dataset.pnFor = block.dataset.pn;
    ed.innerHTML = `<textarea class="pn-input" rows="2" placeholder="${esc(T('What should change here?'))}"></textarea><div class="pn-row"><button class="btn primary small" data-pn-save>${esc(T('Add Note'))}</button><button class="btn small" data-pn-cancel>${esc(T('Cancel'))}</button></div>`;
    if (block.matches('li')) block.append(ed); else (block.nextElementSibling?.classList.contains('pn-notes') ? block.nextElementSibling : block).after(ed);
    const ta = $('.pn-input', ed);
    ta.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('[data-pn-save]', ed).click(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ed.remove(); }
    };
    ta.focus();
  }
  function planClick(e, s) {
    const card = e.target.closest('.plan-card.pn-on');
    if (!card || !s) return false;
    const tcId = card.dataset.plan;
    const m = s.messages.find((x) => x.toolCalls?.some((t) => t.id === tcId));
    const redraw = () => { touch(s); if (m) updateMessageEl(s, m); };
    const del = e.target.closest('[data-pn-del]');
    if (del) { const list = s.planNotes?.[tcId]; const i = Number(del.dataset.pnDel); if (Array.isArray(list) && i >= 0 && i < list.length) list.splice(i, 1); redraw(); return true; }
    if (e.target.closest('[data-pn-cancel]')) { e.target.closest('.pn-edit')?.remove(); return true; }
    if (e.target.closest('[data-pn-save]')) {
      const ed = e.target.closest('.pn-edit');
      const text = $('.pn-input', ed).value.trim();
      if (!text) { $('.pn-input', ed).focus(); return true; }
      const block = $(`[data-pn="${CSS.escape(ed.dataset.pnFor || '')}"]`, card);
      const quote = (block?.cloneNode(true) || null);
      quote?.querySelectorAll('.pn-notes, .pn-edit').forEach((x) => x.remove());
      s.planNotes = s.planNotes || {};
      (s.planNotes[tcId] ||= []).push({ i: Number(ed.dataset.pnFor), quote: (quote?.textContent || '').replace(/\s+/g, ' ').trim(), text });
      redraw();
      return true;
    }
    if (e.target.closest('.pn-edit, .pn-notes, a, button, input, textarea, summary, .copy-code')) return e.target.closest('.pn-edit, .pn-notes') !== null;
    const block = e.target.closest('.pn-able');
    if (!block || String(getSelection?.() || '').trim()) return false; // selecting text to copy it is not a click
    planNoteEditor(card, block);
    return true;
  }

  return { dataFlagHtml, askPicks, askMany, askManyState, askManyAnswer, askCard, askCardClick, sleepCard, planWithNotes, planClick };
}
