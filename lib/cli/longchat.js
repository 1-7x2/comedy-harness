// A long chat in the terminal made shorter: the notes that stay, the older turns that are folded, and the countdown while a
// model writes them. Moved out of cli.js. (cliCompact is still there: a check reads its hook.)
import fs from 'node:fs';
import path from 'node:path';
import { theme as C, createSpinner, isColorEnabled } from '../cli-ui.js';
import {
  notesHaveContent, textHash, keepLimits, keepAsked, ruleBlocks, keepRules, fitNotes, notesDraft, notesFiles,
  notesState, notesForSummary,
} from '../../public/chatnotes.js';
import { taskGoal } from '../../public/steer.js';
import { compactTools, schemaProfile } from '../../public/schema.js';
import { isVirtualModel } from '../router.js';
import {
  requestNeed, countdownText, untilCompact, transcriptText, summaryBudget, summaryPrompt, cleanSummary, mergeSummary,
  digestText,
} from '../../public/context.js';

export function createLongChat({
  CLI_RUN, cliCap, cliCompactLimit, cliHookBg, cliKept, cliModelCall, cliMsgText, cliResolvePhysical, cliView,
  HARNESS_NOTE, srv, live,
}) {
  const cliLimit = (model) => {
    const m = isVirtualModel(model) && live.cliLastRouted?.model ? live.cliLastRouted.model : model;
    if (!m) return 128000;
    return m.provider === 'ollama' ? cliCap(m) : srv.PROVIDER_MAP[m.provider]?.models?.find((x) => x.id === m.name)?.ctx || m.ctx || 128000;
  };

  // This run on the running list (lib/runningjobs.js), and the others in the same folder.
  const beatenIds = new Set();
  let beatHooked = false;
  async function cliBeat(rec, workspace, model, log) {
    const id = rec?.id || `cli-${process.pid}`;
    try {
      await srv.running.beat({ id, title: rec?.title || 'Terminal chat', workspace, model: model?.name || '', what: log?.length ? `using ${log.at(-1).name}` : '', by: process.env.COMEDY_RUN_BY === 'automation' ? 'automation' : 'cli' }); // (an automation the server runs: COMEDY_RUN_BY)
      beatenIds.add(id);
      if (!beatHooked) {
        beatHooked = true;
        process.once('exit', () => { for (const bid of beatenIds) { try { fs.rmSync(path.join(srv.DATA, 'running', `${bid}.json`), { force: true }); } catch { /* gone */ } } });
      }
      return await srv.running.list({ workspace, exclude: id });
    } catch { return []; }
  }

  function cliCountdown(model, messages) {
    if (!live.cliLastNeed || !model) return '';
    const need = requestNeed(model, cliView(messages, model, [], false), compactTools(live.cliLastNeed.tools, schemaProfile(model, srv.settings.schemaProfile)));
    return countdownText(untilCompact(need, cliCompactLimit(model)));
  }

  function cliTurns(list) {
    const turns = [];
    for (const m of list) {
      if (m.role === 'user') turns.push({ role: 'user', text: cliMsgText(m.content) });
      else if (m.role === 'assistant') turns.push({ role: 'assistant', text: m.content || '', tools: [] });
      else if (m.role === 'tool' && turns.at(-1)?.role === 'assistant') { const meta = live.toolMeta.get(m) || {}; turns.at(-1).tools.push({ name: meta.name || m.tool_name || 'tool', args: meta.args || {}, content: String(m.content || ''), ok: meta.ok }); }
    }
    return turns;
  }
  async function cliNotesAt() {
    if (!CLI_RUN.chatId) return null;
    try {
      const { readChatNotes } = await import('../workfolders.js');
      const r = await readChatNotes(srv.scratchDirFor(CLI_RUN.chatId));
      const text = String(r?.text || '');
      return { text, files: (r?.files || []).filter((x) => x !== 'context.md').slice(0, 12), has: notesHaveContent(text), mine: !!cliKept.hash && textHash(text) === cliKept.hash };
    } catch { return null; }
  }
  function cliKeepFolded(kept, folded, model, notes) {
    const lim = keepLimits(model.provider === 'ollama');
    kept.asked = keepAsked(kept.asked || [], folded.filter((m) => m.role === 'user' && !m.harness && !HARNESS_NOTE.test(cliMsgText(m.content))).map((m) => cliMsgText(m.content)), lim.asked);
    const found = folded.filter((m) => m.role === 'tool').flatMap((m) => ruleBlocks(m.content));
    if (found.length || kept.rules?.length) kept.rules = keepRules(kept.rules || [], found, lim.rules);
    if (notes) kept.notes = notes.has && !notes.mine ? { text: fitNotes(notes.text, lim.notes), files: notes.files } : (notes.files.length ? { text: '', files: notes.files } : null);
  }
  async function cliDraftNotes(notes, { after = 'compaction', state = '' } = {}) {
    if (!notes || !CLI_RUN.chatId || (notes.has && !notes.mine)) return;
    try {
      const { writeChatNotes } = await import('../workfolders.js');
      const said = live.cliGoals.filter(Boolean);
      const goal = [said[0], said.length > 1 && taskGoal(said) !== said[0] ? `Latest: ${taskGoal(said)}` : ''].filter(Boolean).join(' | ');
      const asked = after === 'job' ? keepAsked([], said, keepLimits(false).asked) : cliKept.asked;
      const text = notesDraft({ goal, asked, summary: live.cliSummary, files: cliKept.files || [], state, after });
      const r = await writeChatNotes(srv.scratchDirFor(CLI_RUN.chatId), text, { onlyIfMissing: !notes.mine });
      if (r?.written) cliKept.hash = textHash(text);
    } catch { /* the summary still has it */ }
  }
  // A job that changed files ends: like the app's jobNotes, the notes are written when the model kept none.
  async function cliJobNotes(facts, reply) {
    if (!facts.added.size && !facts.changed.size) return;
    cliKept.files = notesFiles(facts, cliKept.files || []);
    await cliDraftNotes(await cliNotesAt(), { after: 'job', state: notesState(reply) });
  }

  // Manual /compact [focus] in the CLI REPL & stream-json: folds the whole conversation so far into cliSummary without prompt-cache writes.
  async function cliCompactAll(model, messages, focus = '', { signal = null, rec = null, quiet = false } = {}) {
    const body = messages.slice(1);
    if (body.length < 2) {
      const message = 'Not much to compact yet';
      if (!quiet) console.log(`${C.dim}${message}${C.reset}`);
      return { ok: false, message };
    }
    const phys = await cliResolvePhysical(model, { text: focus, mode: 'chat', online: true });
    if (!phys) {
      const message = 'No active model to compact with.';
      if (!quiet) console.log(`${C.bad}${message}${C.reset}`);
      return { ok: false, message };
    }
    await cliHookBg('PreCompact', { trigger: 'manual', ...(focus ? { focus: String(focus).slice(0, 600) } : {}) });
    const spin = createSpinner('Compacting context\u2026', { tty: !!process.stdout.isTTY && !live.JSON_MODE && isColorEnabled() });
    const turns = cliTurns(body);
    const text = transcriptText(turns, summaryBudget(cliLimit(phys)));
    let summary = live.cliSummary; let by = 'model';
    const notes = await cliNotesAt();
    const fromNotes = notes?.has && !notes.mine ? notesForSummary({ text: fitNotes(notes.text, keepLimits(phys.provider === 'ollama').notes) }) : '';
    try {
      const r = await cliModelCall(phys, [
        { role: 'system', content: summaryPrompt(focus) },
        { role: 'user', content: `${fromNotes}${summary ? `Summary of what came before (merge it in):\n${summary}\n\n` : ''}The conversation:\n${text}` },
      ], [], null, { signal });
      const clean = cleanSummary(r.content, text.length + summary.length + fromNotes.length);
      if (clean) summary = clean; else { summary = mergeSummary(summary, digestText(turns)); by = 'digest'; }
    } catch {
      summary = mergeSummary(summary, digestText(turns)); by = 'digest';
    } finally {
      spin.stop();
    }
    const count = body.length;
    cliKeepFolded(cliKept, body, phys, notes);
    messages.splice(1);
    live.cliSummary = summary;
    cliDraftNotes(notes);
    if (rec?.session) {
      for (const m of rec.session.messages || []) if (!m.hidden && m.role !== 'event') { m.hidden = true; m.compacted = 'manual'; }
      rec.session.summary = summary;
      Object.assign(rec.session, { asked: cliKept.asked, keptRules: cliKept.rules, compactNotes: cliKept.notes || undefined, notesHash: cliKept.hash || undefined });
      await rec.save();
    }
    const message = `(Compacted ${count} message${count === 1 ? '' : 's'} into a summary${focus ? ` focusing on "${focus}"` : ''}${by === 'digest' ? '; used a plain list' : ''}.)`;
    if (!quiet) console.log(`${C.faint}${message}${C.reset}`);
    cliHookBg('PostCompact', { trigger: 'manual', summary: String(summary || '').slice(0, 8000) });
    return { ok: true, message };
  }

  return {
    cliBeat, cliCompactAll, cliCountdown, cliDraftNotes, cliJobNotes, cliKeepFolded, cliLimit, cliNotesAt, cliTurns,
  };
}
