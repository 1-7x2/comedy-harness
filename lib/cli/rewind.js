// /rewind in the terminal: the chat, the files or both go back to an earlier message, moved out of cli.js.
import path from 'node:path';
import { theme as C } from '../cli-ui.js';

export function createCliRewind({
  branchFrom, cliAgo, cliId, pathTo, srv,
}) {
  // /rewind and comedy rewind: three modes matching the app (public/app.js openRewind):
  //   --both (Code and Chat, default when files changed), --code (Code Only), --chat (Chat Only, default when no files
  //   changed). File restores use lib/checkpoints.js (keeping the pre-rewind state as "Before an earlier rewind");
  //   chat rewinds branch via public/sessiontree.js branchFrom so earlier messages stay reachable in /tree.
  async function cliRewind(sessionId, askText, askYes, { arg = '', surface = 'terminal', canAskConfirm = true, session = null, onChatRewound = null, onSessionChanged = null } = {}) {
    const isIde = surface === 'ide';
    const out = [];
    const log = (plain, styled = null) => {
      out.push(plain);
      if (!isIde) console.log(styled ?? plain);
    };
    const list = await srv.listCheckpoints(sessionId, { mid: true });
    const s = session || await srv.readSession(sessionId);
    const active = s ? pathTo(s) : [];
    const order = new Map(active.map((m, i) => [m.id, i]));
    const turnCps = list.filter((c) => c.kind !== 'rewind');
    const undos = list.filter((c) => c.kind === 'rewind').slice().reverse();
    const shortWords = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60) || '(attachments only)';

    // Build entries the same way openRewind does: user messages (also those sent while the AI worked) newest first, any orphan turn checkpoints, then earlier undos.
    const entries = [];
    const userRows = active.map((m, i) => ({ m, i })).filter(({ m }) => (m.role === 'user' && !m.hidden) || (m.role === 'event' && m.kind === 'steer')).reverse();
    for (const { m, i } of userRows) {
      const ownFiles = turnCps.filter((c) => c.turn === m.id).flatMap((c) => c.files || []);
      const startCp = turnCps.filter((c) => (order.get(c.turn) ?? -1) >= i).sort((a, b) => order.get(a.turn) - order.get(b.turn))[0] || null;
      const text = shortWords(m.content);
      entries.push({ kind: 'message', msg: m, at: m.ts || startCp?.at || s?.updated || Date.now(), label: `“${text}”`, shortLabel: text, ownFiles, cp: startCp, hasCode: !!startCp });
    }
    for (const cp of turnCps.slice().reverse()) {
      if (order.has(cp.turn) || cp.kind === 'mid') continue;
      const m = s?.messages?.find((x) => x.id === cp.turn);
      const text = m ? shortWords(m.content) : 'A message';
      entries.push({ kind: 'checkpoint', msg: null, at: cp.at, label: m ? `“${text}”` : 'A message', shortLabel: text, ownFiles: cp.files || [], cp, hasCode: true });
    }
    for (const cp of undos) {
      entries.push({ kind: 'undo', msg: null, at: cp.at, label: 'Before an earlier rewind', shortLabel: 'Before an earlier rewind', ownFiles: cp.files || [], cp, hasCode: true });
    }
    if (!entries.length) { log('No file changes to undo in this chat.'); return out.join('\n'); }

    // Parse flags: --force, --both / --code-and-chat, --code / --code-only, --chat / --chat-only.
    const tokens = String(arg || '').trim().split(/\s+/).filter(Boolean);
    let forceFlag = false;
    const modeFlags = new Set();
    const rest = [];
    for (const tok of tokens) {
      const low = tok.toLowerCase();
      if (low === '--force') { forceFlag = true; continue; }
      if (low === '--both' || low === '--code-and-chat') { modeFlags.add('both'); continue; }
      if (low === '--code' || low === '--code-only') { modeFlags.add('code'); continue; }
      if (low === '--chat' || low === '--chat-only') { modeFlags.add('chat'); continue; }
      rest.push(tok);
    }
    if (modeFlags.size > 1) {
      log('Choose one mode: --both, --code or --chat.');
      return out.join('\n');
    }
    const modeFlag = [...modeFlags][0] || '';
    const numArg = rest.join(' ').trim();
    let n = /^\d+$/.test(numArg) ? Number(numArg) : NaN;
    if (numArg && !Number.isInteger(n)) {
      log(`No checkpoint “${numArg}” (/rewind lists them)`);
      return out.join('\n');
    }
    const pickedInteractively = !Number.isInteger(n);
    if (pickedInteractively) {
      entries.forEach((e, i) => {
        const files = e.ownFiles.length
          ? `${e.ownFiles.length} file${e.ownFiles.length === 1 ? '' : 's'}: ${e.ownFiles.slice(0, 3).map((f) => path.basename(f.path)).join(', ')}${e.ownFiles.length > 3 ? ', …' : ''}`
          : e.hasCode ? 'file changes in later turns' : 'no file changes';
        log(
          `  ${i + 1}. ${e.label} · ${cliAgo(e.at)} · ${files}`,
          `  ${i + 1}. ${e.label} ${C.dim}· ${cliAgo(e.at)} · ${files}${C.reset}`,
        );
      });
      if (isIde || !askText) {
        log('Type /rewind <number> [--both|--code|--chat] (for example /rewind 1) to rewind.');
        return out.join('\n');
      }
      const rawPick = String(await askText('Rewind to which point? (number, Enter to cancel) ') ?? '').trim();
      n = /^\d+$/.test(rawPick) ? Number(rawPick) : NaN;
    }
    const entry = entries[n - 1];
    if (!entry) {
      if (numArg) log(`No checkpoint #${numArg} (/rewind lists them)`);
      return out.join('\n');
    }

    // Decide mode: explicit flag, interactive choice (when a message has file changes), or the app's default (Code and Chat if files changed, else Chat Only).
    // What the message set in motion besides the chat and its files (lib/rewindworld.js): Code and Chat takes it back, too.
    const since = entry.kind === 'message' ? entry.msg.ts : 0; const msgs = entry.msg?.role === 'user' ? active.slice(active.indexOf(entry.msg)).map((x) => x.id) : undefined; const world = since && srv.rewindWorld ? await srv.rewindWorld.look({ chat: sessionId, since, msgs }).catch(() => null) : null; const more = [];
    if (world) for (const [list, what, name] of [[world.tasks, 'stop  ', (t) => t.title || t.command], [world.automations, 'unschedule', (x) => x.name], [world.memory, 'forget', (x) => x]]) for (const x of list) more.push(`  ${what} ${name(x)}`);
    const worldBack = async () => { if (more.length) await srv.rewindWorld.undo({ chat: sessionId, since, msgs }); };

    let mode = modeFlag;
    if (!mode) {
      if (entry.kind !== 'message') mode = 'code';
      else if (!entry.hasCode && !more.length) mode = 'chat';
      else if (pickedInteractively && !isIde && askText) {
        const pick = String(await askText('How to rewind? [1] Code and Chat (default) / [2] Code Only / [3] Chat Only: ') || '').trim().toLowerCase();
        if (!pick || /^(1|both|everything|code\s*(and|&)\s*chat)$/.test(pick)) mode = 'both';
        else if (/^(2|code(\s*only)?)$/.test(pick)) mode = 'code';
        else if (/^(3|chat(\s*only)?)$/.test(pick)) mode = 'chat';
        else { log('Rewind cancelled'); return out.join('\n'); }
      } else {
        mode = 'both';
      }
    }
    if ((mode === 'code' || (mode === 'both' && !more.length)) && !entry.hasCode) {
      log(`No file changes to undo from that message on (use /rewind ${n} --chat for Chat Only).`);
      return out.join('\n');
    }
    if ((mode === 'chat' || mode === 'both') && entry.kind !== 'message') {
      log(`That entry only has file changes (use /rewind ${n} --code).`);
      return out.join('\n');
    }

    const rewindChatHistory = async () => {
      if (!s || !entry.msg) return;
      branchFrom(s, entry.msg.id, null, { idGen: cliId });
      if (onChatRewound) await onChatRewound();
      else await srv.writeSession(s);
      log(`Rewound chat to before “${entry.shortLabel}” (earlier branch kept in /tree).`);
    };

    if (mode === 'chat') {
      const askMsg = `Rewind chat to before “${entry.shortLabel}”? Earlier messages stay in /tree; files aren’t changed. (y/N): `;
      if (!isIde) {
        if (!(await askYes(askMsg))) return out.join('\n');
      } else if (canAskConfirm && askYes) {
        const ok = await askYes(askMsg, null, {
          tool: 'rewind',
          input: { turn: entry.msg.id, checkpoint: n, mode: 'chat' },
          reason: `Rewind chat to before “${entry.shortLabel}”? Earlier messages stay in /tree; files aren’t changed.`,
          eachTime: true,
        });
        if (!ok) { log('Rewind cancelled'); return out.join('\n'); }
      }
      await rewindChatHistory();
      return out.join('\n');
    }

    const cp = entry.cp; const planLines = []; if (mode === 'both') for (const line of more) { planLines.push(line); log(line); }
    if (!entry.hasCode) { // (nothing to put back, but something to stop or to forget)
      const askMsg = `Take ${more.length === 1 ? 'this' : 'these'} back and rewind chat to before “${entry.shortLabel}”? (y/N): `;
      if (askYes && (!isIde || canAskConfirm) && !(await askYes(askMsg, null, { tool: 'rewind', input: { turn: entry.msg.id, checkpoint: n, mode }, reason: `${askMsg}\n${planLines.join('\n')}`, eachTime: true }))) { if (isIde) log('Rewind cancelled'); return out.join('\n'); }
      await worldBack(); await rewindChatHistory(); return out.join('\n');
    }
    const plan = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, dryRun: true });
    for (const x of plan.items) {
      const act = x.action === 'delete' ? 'delete ' : x.action === 'restore' ? 'restore' : 'skip (too big to have been copied)';
      const plain = `  ${act} ${x.path}${x.changedSince ? ' (changed since)' : ''}`;
      planLines.push(plain);
      log(plain, `  ${act} ${x.path}${x.changedSince ? ` ${C.warn}(changed since)${C.reset}` : ''}`);
    }
    const filesWord = plan.items.length === 1 ? 'this file' : `these ${plan.items.length} files`;
    const askMsg = mode === 'both'
      ? `Put ${filesWord} back and rewind chat to before “${entry.shortLabel}”? (y/N): `
      : `Put ${filesWord} back? (y/N): `;
    if (!isIde) {
      if (!(await askYes(askMsg))) return out.join('\n');
    } else if (canAskConfirm && askYes) {
      const ok = await askYes(askMsg, null, {
        tool: 'rewind',
        input: { turn: cp.turn, checkpoint: n, mode, files: plan.items.map((x) => x.path) },
        reason: `${mode === 'both' ? `Put ${filesWord} back and rewind chat to before “${entry.shortLabel}”?` : `Put ${filesWord} back?`}\n${planLines.join('\n')}`,
        eachTime: true,
      });
      if (!ok) { log('Rewind cancelled'); return out.join('\n'); }
    }
    if (mode === 'both') await worldBack(); // (first: a program that still runs would write into the files again)
    let r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, force: forceFlag });
    if (!r.done && r.conflicts?.length) {
      const conflictMsg = `${r.conflicts.length} file${r.conflicts.length === 1 ? ' was' : 's were'} changed since the AI’s last change (by you or a command). Overwrite anyway? (y/N): `;
      if (!isIde) {
        if (!(await askYes(conflictMsg))) return out.join('\n');
        r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, force: true });
      } else if (canAskConfirm && askYes) {
        const ok = await askYes(conflictMsg, null, {
          tool: 'rewind',
          input: { turn: cp.turn, checkpoint: n, mode, force: true, conflicts: r.conflicts },
          reason: `${r.conflicts.length} file${r.conflicts.length === 1 ? ' was' : 's were'} changed since the AI's last change (${r.conflicts.map((f) => path.basename(f)).join(', ')}). Overwrite anyway?`,
          eachTime: true,
        });
        if (!ok) { log('Rewind cancelled: files were changed since.'); return out.join('\n'); }
        r = await srv.restoreCheckpoint(sessionId, { turn: cp.turn, force: true });
      } else {
        log(`${r.conflicts.length} file${r.conflicts.length === 1 ? ' was' : 's were'} changed since the AI’s last change (${r.conflicts.map((f) => path.basename(f)).join(', ')}). Run /rewind ${n} ${mode === 'code' ? '--code ' : ''}--force to overwrite them.`);
        return out.join('\n');
      }
    }
    if (s && Array.isArray(s.fileChanges) && r.restored?.length && entry.kind !== 'undo') {
      const normF = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
      const gone = new Set(r.restored.map(normF));
      s.fileChanges = s.fileChanges.filter((c) => !gone.has(normF(c.path)));
      if (onSessionChanged) await onSessionChanged();
      else await srv.writeSession(s);
    }
    const restored = r.restored || []; const failed = r.failed || [];
    log(`Put back ${restored.length} file${restored.length === 1 ? '' : 's'}${failed.length ? `; ${failed.length} couldn’t be: ${failed.map((f) => `${path.basename(f.path)} (${f.why})`).join(', ')}` : ''}. (/rewind again shows “Before an earlier rewind”, to undo this.)`);
    if (mode === 'both') await rewindChatHistory();
    return out.join('\n');
  }

  return { cliRewind };
}
