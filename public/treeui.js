// The chat’s tree and handing a chat over, moved out of public/app.js.
import { many, t as T, inBrackets } from '/i18n.js';
import { buildHandoffDraft } from '/handoff.js';
import { formatBranchSummaryNote, listBranches, summarizeBranch, switchTo, treeOf } from '/sessiontree.js';

export function createTreeUi({
  $, activeModel, autosize, closeModal, complete, esc, isRunning, modelInfo, newChat, openModal, rel, renderMessages,
  send, state, toast, touch, live,
}) {
  // /handoff (public/handoff.js): a new chat in the same folder that starts from a brief of this one (what was asked,
  // the files changed, the commands run, the decisions, what is still open), edited here before it is sent.
  function openHandoff(s, goal = '') {
    if (!s.messages.some((m) => m.role === 'user')) { toast(T('Nothing to hand off yet')); return; }
    openModal(`<h2>${esc(T('Hand Off to a New Chat'))}</h2>
    <p class="sub">${esc(T('A new chat in the same folder starts from a short brief of this one. Edit it before it is sent.'))}</p>
    <div class="field"><label for="ho-goal">${esc(T('Next Goal'))}</label><input type="text" id="ho-goal" value="${esc(goal)}" placeholder="${esc(T('What the new chat should do next'))}"></div>
    <label class="check"><input type="checkbox" id="ho-sum" checked> <span>${esc(T('Add a summary written by the model'))} <span class="muted">${esc(T('One more model call'))}</span></span></label>
    <div class="field"><label for="ho-draft">${esc(T('First Message'))}</label><textarea id="ho-draft" rows="11" class="notranslate" spellcheck="false"></textarea></div>
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Cancel'))}</button><button class="btn primary" data-x="go">${esc(T('Start New Chat'))}</button></div>`, (el) => {
      const draft = $('#ho-draft', el);
      let summary = '';
      let edited = false;
      const fill = () => { if (!edited && draft.isConnected) draft.value = buildHandoffDraft(s, $('#ho-goal', el).value, { summary, T }); };
      fill();
      draft.oninput = () => { edited = true; };
      $('#ho-goal', el).oninput = fill;
      $('#ho-sum', el).onchange = async (e) => {
        if (!e.target.checked) { summary = ''; fill(); return; }
        const model = modelInfo(s.model) || activeModel();
        const said = s.messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content && !m.hidden).slice(-24).map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content).slice(0, 1500)}`).join('\n\n');
        e.target.disabled = true;
        try { summary = String(await complete(model, [{ role: 'system', content: 'Summarize this chat for whoever continues the work in a new chat: the goal, what was done, the decisions and what is still open. At most 8 short bullet points, in the language the user writes in. No preamble.' }, { role: 'user', content: said.slice(-24000) }]) || '').trim(); }
        catch (err) { toast(err.message, true); e.target.checked = false; summary = ''; }
        e.target.disabled = false;
        fill();
      };
      $('#ho-sum', el).dispatchEvent(new Event('change'));
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelector('[data-x=go]').onclick = async () => {
        const text = draft.value.trim();
        if (!text) { toast(T('Write the first message.'), true); return; }
        closeModal();
        newChat({ ...(s.noFolder ? { noFolder: true } : { workspace: s.workspace }), ...(s.model ? { model: { ...s.model } } : {}), ...(s.mode ? { mode: s.mode } : {}), ...(s.permission ? { permission: s.permission } : {}), title: `${live.shownTitle(s.title)}${inBrackets(T('handoff'))}`, handoffFrom: s.id });
        $('#input').value = text; autosize();
        await send();
      };
    });
  }
  // /tree (public/sessiontree.js): every branch of this chat (Edit and Retry keep the earlier versions), to switch to
  // one, or to carry a short summary of another one into this one.
  function openTree(s) {
    if (isRunning(s.id)) { toast('Wait for the current run to finish.'); return; }
    const t = treeOf(s);
    const branches = listBranches(t);
    const rows = branches.map((b) => `<div class="model-row" data-leaf="${esc(b.leafId)}"><div class="grow"><div class="mr-name notranslate" style="white-space:normal">#${b.index} ${esc(b.label)}</div>
      <div class="mr-info">${esc([many(b.turns, '1 turn', '{0} turns'), b.updated ? rel(b.updated) : '', b.active ? T('the one shown') : ''].filter(Boolean).join(' · '))}</div></div>
      ${b.active ? '' : `<button class="btn small" data-k="sum">${esc(T('Summarize into This Branch'))}</button><button class="btn small primary" data-k="go">${esc(T('Switch to Branch'))}</button>`}</div>`).join('');
    openModal(`<h2>${esc(T('Branches'))}</h2><p class="sub">${esc(T('Edit and retry keep earlier versions as branches.'))}</p>
    ${branches.length > 1 ? rows : `<p class="empty-note">${esc(T('This chat has one branch. Edit a message or retry an answer to start another.'))}</p>`}
    <div class="modal-actions"><div class="spacer"></div><button class="btn" data-x="close">${esc(T('Close'))}</button></div>`, (el) => {
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelectorAll('[data-leaf]').forEach((row) => {
        const leaf = row.dataset.leaf;
        const b = branches.find((x) => x.leafId === leaf);
        const go = row.querySelector('[data-k=go]');
        if (go) go.onclick = () => {
          const r = switchTo(t, leaf, { toLatestLeaf: true });
          if (!r.ok) { toast(r.error, true); return; }
          const onPath = new Set(r.path.map((m) => m.id));
          s.messages = r.path; // (the copy's messages: the kept versions are tree nodes now, not keepBranch tails)
          const rest = t.messages.filter((m) => !onPath.has(m.id));
          if (rest.length) s.treeRest = rest; else delete s.treeRest;
          delete s.rootBranch;
          closeModal(); touch(s, true); renderMessages();
        };
        const sum = row.querySelector('[data-k=sum]');
        if (sum) sum.onclick = async () => {
          const r = summarizeBranch(t, leaf);
          if (!r.ok) { toast(T('Nothing on that branch to summarize')); return; }
          sum.disabled = true; sum.textContent = T('Summarizing…');
          let text = '';
          try { text = String(await complete(modelInfo(s.model) || activeModel(), r.messages) || '').trim(); } catch (e) { toast(e.message, true); }
          const note = formatBranchSummaryNote(text, { branchLabel: b?.label || '' });
          if (!note) { if (el.isConnected) openTree(s); return; }
          // It goes with your next message, like /inject (the AI reads it as context).
          (state.injected ||= new Map()).set(s.id, [...(state.injected.get(s.id) || []), { kind: 'inject', text: note }]);
          if (el.isConnected) closeModal();
          toast(T('The summary goes with your next message.'));
        };
      });
    });
  }

  return { openHandoff, openTree };
}
