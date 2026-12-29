// Around sending a message: the queue of what you typed while the AI works, your own commands, editing, an answer to a
// question, Retry with another model and what could come next. Moved out of public/app.js.
import { inboxTake, inboxAdd } from '/ui/turnhost.js';
import { shellContextNote } from '/shellescape.js';
import { ownText } from '/chattitle.js';
import { wake } from '/sleepbar.js';
import { t as T } from '/i18n.js';
import { askSpecs, askAnswersText, askAnswerText, askSpec } from '/turnend.js';
import { queueRowsHtml } from '/messagebox.js';
import { ghostWanted, ghostMessages, cleanGhost } from '/ghost.js';

export function createSendingAids({
  $, addedFolders, api, askMany, askManyAnswer, askManyState, askPicks, autosize, complete, confirmDialog, esc, follow,
  goingIn, grantsOf, ic, isAsleep, isRunning, keepDraft, modelKey, permOf, physicalModels, popMenu, providerName,
  putDraftOf, renderAttachments, renderMessages, renderQuotes, retryAnswer, sendQueued, state, toast, touch, turnFor, uid,
  updateComposer, live,
}) {
  // The queue of a chat changed (queued, sent, edited, removed): kept with its draft, and shown above the box.
  function queueChanged(id) {
    const s = state.loaded.get(id) || (state.current?.id === id ? state.current : null);
    if (!s) return;
    const d = state.drafts.get(id);
    if (state.current?.id === id && !state.editing) keepDraft();
    else putDraftOf(s, { text: d?.text || '', attachments: d?.attachments || [], quotes: d?.quotes || [] });
    if (state.current?.id === id) renderQueue();
  }

  function renderQueue() {
    const box = $('#queue-list'); if (!box) return;
    const s = state.current;
    const list = s ? state.queued?.get(s.id) || [] : [];
    const sent = goingIn(s).map((x) => x.text); // on their way to the running job, not read yet
    box.classList.toggle('hidden', !list.length && !sent.length);
    if (!list.length && !sent.length) { box.innerHTML = ''; return; }
    const running = isRunning(s.id);
    box.innerHTML = (sent.length ? `<div class="q-head">${esc(T('Sent: the AI reads it after the step it is on'))}</div>${queueRowsHtml(sent, { sent: true, esc, ic, T })}` : '')
      + (list.length ? `<div class="q-head">${esc(running ? T('Queued: sends when this reply is done') : T('Queued: not sent yet'))}</div>${queueRowsHtml(list, { running, esc, ic, T })}` : '');
  }

  // Taken back before it was read: out of the turn, and off the server's copy (a window that picks the turn up reads that).
  function takeBackSent(s, item) {
    const run = state.running.get(s.id); if (!run?.steer?.includes(item)) return false;
    run.steer = run.steer.filter((x) => x !== item);
    if (run.durable) inboxTake(s.id).then(() => { for (const x of run.steer || []) inboxAdd(s.id, x); }).catch(() => {});
    return true;
  }
  function sentAction(act, i) {
    const s = state.current; const item = goingIn(s)[i]; if (!item || !takeBackSent(s, item)) return;
    if (act === 'edit') {
      const input = $('#input');
      input.value = input.value.trim() ? `${input.value.replace(/\s+$/, '')}\n\n${item.text}` : item.text;
      autosize(); input.focus(); keepDraft();
    } else if (act === 'wait') (state.queued ||= new Map()).set(s.id, [...(state.queued.get(s.id) || []), item.text]);
    updateComposer(); queueChanged(s.id);
  }
  function queueAction(act, i) {
    const s = state.current; if (!s) return;
    const list = state.queued?.get(s.id) || [];
    const text = list[i]; if (text == null) return;
    list.splice(i, 1);
    if (!list.length) state.queued.delete(s.id);
    if (act === 'edit') {
      const input = $('#input');
      input.value = input.value.trim() ? `${input.value.replace(/\s+$/, '')}\n\n${text}` : text;
      autosize(); updateComposer(); input.focus();
    } else if (act === 'send') {
      const run = state.running.get(s.id);
      if (run) { (run.steer ||= []).push({ kind: 'steer', text }); if (isAsleep(s.id)) wake(api, s.id, 'message'); if (run.durable) inboxAdd(s.id, { kind: 'steer', text }); toast('Steering: the AI reads it at its next step.'); updateComposer(); }
      else setTimeout(() => sendQueued(s, text), 0);
    }
    queueChanged(s.id);
  }

  // !command (public/shellescape.js): runs in the chat's folder through /api/shell-escape, which holds run_command's
  // guards (the preset, the folders, Download Guard). No model call: the card shows the output, and the next turn
  // reads it as a short note.
  async function runShellEscape(s, command) {
    if (s.noFolder || !s.workspace) { toast(T('!command runs in the chat’s project folder. Pick a folder for this chat first.'), true); return; }
    const m = { id: uid(), role: 'user', content: '', shell: { command, running: true }, ts: Date.now() };
    s.messages.push(m);
    follow.on = false; follow.pin = `m-${m.id}`; renderMessages();
    const body = { sessionId: s.id, ws: s.workspace, command, preset: permOf(s), addedFolders: addedFolders(s), grants: grantsOf(s), turn: turnFor(s) };
    const post = (extra = {}) => api('/api/shell-escape', { method: 'POST', body: JSON.stringify({ ...body, ...extra }) }).catch((e) => ({ ok: false, error: e.message }));
    let r = await post();
    if (!r.ok && r.needsConfirmation) {
      if (permOf(s) !== 'dontask' && await confirmDialog(T('Run this command?'), `$ ${command}\n\n${r.error || ''}`, T('Run'))) {
        const a = await api('/api/approvals', { method: 'POST', body: JSON.stringify({ sessionId: s.id, tool: 'run_command', args: { command }, decision: 'once', by: 'user' }) }).catch(() => null);
        r = a?.id ? await post({ approval: a.id }) : { ok: false, error: T('It didn’t work.') };
      } else r = { ok: false, declined: true };
    }
    if (r.declined) { s.messages = s.messages.filter((x) => x !== m); if (state.current?.id === s.id) { $('#input').value = `!${command}`; autosize(); renderMessages(); } return; }
    if (r.ok) {
      m.shell = { command, code: r.code ?? null, ms: r.ms || 0, ...(r.timedOut ? { timedOut: true } : {}), stdout: String(r.stdout || '').slice(0, 20000), stderr: String(r.stderr || '').slice(0, 20000) };
      m.content = shellContextNote({ command, stdout: r.stdout, stderr: r.stderr, code: r.code, timedOut: r.timedOut });
    } else {
      m.shell = { command, error: r.error || T('It didn’t work.') };
      m.content = `[Shell] $ ${command}\nnot run: ${m.shell.error}`;
    }
    touch(s, true); if (state.current?.id === s.id) renderMessages();
  }

  // One of your messages back in the box, to change it and send it again (the old version stays, as a branch). text: what
  // to write instead, from "/edit new words".
  function editMessage(s, m, text = '') {
    if (state.current !== s) return;
    if (isRunning(s.id)) { toast(T('Wait for the current run to finish.')); return; } // (what you change would go to the AI as a new message)
    const input = $('#input');
    keepDraft(); state.editing = m.id; input.value = text || ownText(m); state.attachments = (m.attachments || []).map((a) => ({ ...a, id: uid() })); state.quotes = (m.quotes || []).map((q) => ({ ...q })); // (what it quoted belongs to it)
    renderAttachments(); renderQuotes(); autosize(); input.focus(); updateComposer();
  }

  // The AI's question that waits for an answer (ask_user), answered with words typed in the message box: they count as
  // your own answer, with what you had picked on its card. False when no question waits.
  function answerAsk(s, text) {
    const run = state.running.get(s.id); if (!run?.pending?.size) return false;
    const tc = s.messages.filter((m) => !m.prAsk).flatMap((m) => m.toolCalls || []).find((t) => t.name === 'ask_user' && run.pending.has(t.id)); if (!tc) return false;
    const specs = askSpecs(tc.args || {}); const done = run.pending.get(tc.id);
    if (specs.length > 1) {
      const st = askManyState(tc, specs); const answers = specs.map((sp, i) => askManyAnswer(sp, st, i));
      askMany.delete(tc.id);
      if (answers.some(Boolean)) { tc.answers = answers; done(`${askAnswersText(specs, answers)}\nThe user also wrote: ${text}`); } else done(text);
      return true;
    }
    const picks = [...(askPicks.get(tc.id) || [])]; askPicks.delete(tc.id);
    done(askAnswerText(specs[0] || askSpec(tc.args || {}), picks, text));
    return true;
  }

  // The models to retry with: the recently used ones first, then the rest, without the one that wrote this answer.
  function retryWithMenu(anchor, s, m) {
    const cur = m.model || s.model;
    const pool = [...(state.settings.recentModels || []).map((r) => physicalModels().find((x) => x.provider === r?.provider && x.name === r?.name)).filter(Boolean), ...physicalModels()];
    const seen = new Set(); const items = [];
    for (const x of pool) {
      const k = modelKey(x);
      if (seen.has(k) || (cur && x.provider === cur.provider && x.name === cur.name)) continue;
      seen.add(k);
      items.push({ model: x, label: x.label || x.name, desc: x.provider === 'ollama' ? 'Ollama' : providerName(x.provider), nt: true });
      if (items.length >= 14) break;
    }
    if (!items.length) { toast(T('There is no other model to retry with.')); return; }
    items.unshift({ head: T('Retry with Another Model') });
    anchor.id ||= `retry-with-${m.id}`; // (the menu knows its button by id: a second click closes it)
    popMenu(anchor, items, (it) => retryAnswer(s, it.model), { cls: 'retry-pop' });
  }

  // Next-message suggestion (public/ghost.js): grey text in the empty box after a reply; Tab puts it in the box.
  const INPUT_PH = 'Ask anything, paste a link, @ to mention, / for actions';

  function clearGhost() {
    if (!live.ghost) return;
    live.ghost.ac?.abort();
    const input = $('#input');
    if (live.ghost.text && input) { input.setAttribute('placeholder', INPUT_PH); input.classList.remove('ghosting'); }
    live.ghost = null;
  }
  async function suggestNext(s, model) {
    clearGhost();
    if (!ghostWanted(state.settings, model) || s.subagent || state.current?.id !== s.id) return;
    const msgs = ghostMessages(s.messages);
    if (!msgs) return;
    const g = live.ghost = { id: s.id, text: '', ac: new AbortController() };
    const timer = setTimeout(() => g.ac.abort(), 20000);
    let text = '';
    try { text = cleanGhost(await complete(model, msgs, { signal: g.ac.signal }), [...s.messages].reverse().find((x) => x.role === 'user')?.content); } catch { /* no suggestion this time */ }
    clearTimeout(timer);
    const input = $('#input');
    if (live.ghost !== g) return;
    if (!text || !input || state.current?.id !== s.id || isRunning(s.id) || input.value || state.attachments?.length) { live.ghost = null; return; }
    g.text = text;
    input.setAttribute('placeholder', `${text}  ·  Tab`);
    input.classList.add('ghosting');
  }

  return {
    answerAsk, clearGhost, editMessage, queueAction, queueChanged, renderQueue, retryWithMenu, runShellEscape, sentAction,
    suggestNext,
  };
}
