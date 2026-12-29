// The cards at the end of a job, moved out of public/app.js: the report, what proves it, the next step, a finished app, and the
// question about a pull request.
import { turnReportFacts } from '/ui/turnlog.js';
import { refreshBranch } from '/branchchip.js';
import { prAskDue, prQuestion } from '/prflow.js';
import { t as T } from '/i18n.js';
import { LOOK_TOOLS } from '/steer.js';
import { intentText } from '/plugins/intents.js';
import { withReport, pageAt } from '/turnloop.js';
import { harnessRecap, recapSentences } from '/turnend.js';

export function createFinishCards({
  api, appendMessageEl, cardAnchor, esc, ic, lastUserMsg, previewOf, renderHeader, scheduleUpdate, state, touch, uid,
  userWords, waitFor,
}) {
  function addReport(s, current) {
    if (!current) return;
    const text = withReport(current.content, turnReportFacts(s));
    if (text === String(current.content || '')) return;
    current.content = text;
    scheduleUpdate(s, current); touch(s);
  }
  // The end of a job (public/turnend.js): the next-step box under its last answer (the model's wrap_up, or a recap the
  // harness writes from the tool log when it gave none) and, as proof, the newest screenshot the job took of what it
  // built. Only the last few answers keep their screenshot, so long chats stay small.
  const PROOFS_KEPT = 4;
  function finishBox(s, run, current) {
    if (!current || s.subagent) return;
    const box = run.wrap || harnessRecap(turnReportFacts(s));
    if (box) current.nextStep = box;
    const lastUser = s.messages.map((m) => m.role).lastIndexOf('user');
    const shot = s.messages.slice(lastUser + 1).reverse().find((m) => m.role === 'tool' && m.shot && LOOK_TOOLS.has(m.toolName));
    if (shot) {
      const call = s.messages.flatMap((m) => m.toolCalls || []).find((t) => t.id === shot.toolCallId);
      current.proof = { shot: shot.shot, tool: shot.toolName, where: String(call?.args?.url || state.browserState?.url || '').slice(0, 300), ts: Date.now() };
      const withProof = s.messages.filter((m) => m.proof);
      for (const m of withProof.slice(0, Math.max(0, withProof.length - PROOFS_KEPT))) delete m.proof;
    }
    if (box || shot) { scheduleUpdate(s, current); touch(s); }
  }
  // The box: the recap (the model's words, or the harness's sentences in the app's language), then the question and its
  // answers. The answers are buttons only under the chat's latest answer while nothing runs; a click sends one as your
  // next message.
  function nextStepHtml(s, m) {
    const b = m.nextStep; if (!b) return '';
    const recap = b.by === 'harness' ? recapSentences(b, T).join(' ') : b.recap;
    if (!recap && !b.ask) return '';
    const latest = cardAnchor(s)?.id === m.id;
    const live = latest && !state.running.has(s.id);
    const acts = live && b.ask ? (b.actions || []).map((a, i) => `<button class="btn small${i === 0 ? ' primary' : ''} notranslate" data-quick-send="${esc(a)}">${esc(a)}</button>`).join('') : '';
    return `<div class="next-box${b.by === 'harness' ? ' by-harness' : ''}">${recap ? `<div class="nb-recap${b.by === 'harness' ? '' : ' notranslate'}">${esc(recap)}</div>` : ''}${b.ask ? `<div class="nb-ask${latest ? '' : ' past'}"><span class="nb-q notranslate">${esc(b.ask)}</span>${acts ? `<span class="nb-acts">${acts}</span>` : ''}</div>` : ''}</div>`;
  }
  // The screenshot under the answer: what the job looked at last, to click open.
  function proofHtml(m) {
    const p = m.proof; if (!p?.shot) return '';
    return `<figure class="proof-card"><figcaption>${ic('eye', 'inl')}<span>${esc(T('What It Looks Like Now'))}</span>${p.where ? `<span class="pf-where notranslate">${esc(p.where)}</span>` : ''}</figcaption><img class="tool-shot" src="${esc(p.shot)}" alt="${esc(T('What It Looks Like Now'))}"></figure>`;
  }
  // A page in the chat's folder at its preview address (Comedy Harness serves the folder: public/preview.js), or ''.
  const pageAddress = (s, file) => pageAt(previewOf(s), s.workspace, file);

  // The build and ship checks' extra pass, the same way the teamwork reviewer works: a look at the folder, and what is missing.
  function shipCard(s, folder, content) {
    const tc = { id: uid(), name: 'list_dir', args: { path: folder } };
    const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: s.model ? { ...s.model } : null, ts: Date.now(), ship: true };
    s.messages.push(asst);
    if (state.current?.id === s.id) appendMessageEl(s, asst);
    s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'list_dir', content, ok: true, ts: Date.now() });
    scheduleUpdate(s, asst); touch(s);
  }

  // The question at the end of a job that changed a repository: a pull request, only a commit, or nothing for now
  // (public/prflow.js says when and what). The harness asks it itself, so it comes with every model, as the same card
  // ask_user draws. Returns null when it is not due, else { choice, info, note }: the picked option's index (-1: the
  // user typed something else, in note). A message sent meanwhile answers "Not Now" and goes out as usual (send).
  async function askAboutPr(s, run, log) {
    if (s.noFolder || !s.workspace) return null;
    const lu = lastUserMsg(s); const asked = lu ? `${userWords(lu)}\n${intentText(userWords(lu))}` : '';
    const c = { mode: s.mode, helper: !!s.subagent, automation: !!s.automation, canTools: true, asked };
    const now = refreshBranch(s.workspace, api, { force: true, onNew: () => { if (state.current?.id === s.id) renderHeader(); } });
    // Nothing to ask whatever Git says (Chat mode, no file changed …): the turn ends now, and the branch's name follows.
    if (!prAskDue(c, log, { isRepo: true, remote: 'any', branch: 'any', onDefault: false }, asked)) return null;
    const info = await now;
    if (!prAskDue(c, log, info, asked) || run.ac.signal.aborted) return null;
    const pr = info.pushed ? (await api(`/api/git/prs/branch?workspace=${encodeURIComponent(s.workspace)}`).catch(() => null))?.pr || null : null;
    if (run.ac.signal.aborted) return null;
    const about = { ...info, pr: pr && !pr.merged && pr.state !== 'closed' ? pr : null };
    const q = prQuestion(about);
    const labels = q.options.map((o) => T(o.label));
    const tc = { id: uid(), name: 'ask_user', harness: 'pr', args: { question: about.pr ? T('Push these changes to pull request #{0}?', about.pr.number) : T(q.question), options: labels, descriptions: q.options.map((o) => T(o.description)), recommended: labels[0] } };
    const asst = { id: uid(), role: 'assistant', content: '', reasoning: '', toolCalls: [tc], model: s.model ? { ...s.model } : null, ts: Date.now(), prAsk: true };
    s.messages.push(asst);
    if (state.current?.id === s.id) appendMessageEl(s, asst);
    const was = run.tool; run.tool = tc; run.active = asst.id;
    const answer = await waitFor(s, tc, run, asst);
    run.tool = was;
    const said = answer == null ? '' : String(answer);
    s.messages.push({ id: uid(), role: 'tool', toolCallId: tc.id, toolName: 'ask_user', content: said || T(q.options[2].label), ok: true, ts: Date.now() });
    scheduleUpdate(s, asst); touch(s);
    const [first, ...more] = said.split('\nAlso: ');
    const choice = said ? labels.indexOf(first) : 2;
    return { choice, info: about, note: (choice < 0 ? said : more.join('\n')).trim() };
  }

  return { addReport, askAboutPr, finishBox, nextStepHtml, pageAddress, proofHtml, shipCard };
}
