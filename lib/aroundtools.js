// What happens around the tools that change files, moved out of server.js: one change at a time per file, a copy of the
// old version, the project's formatter and what the language server says after an edit.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createOldCopies, BACKUPS_FOLDER, COPY_NOTE } from './oldcopies.js';
import { placeOutput, outputRoot, scratchRoot } from './workfolders.js';
import { withFileLocks } from './filelock.js';
import { recordBeforeCommand, recordAfterCommand, diffTrees, readTreeFile } from './snapshots.js';
import { observe } from './guard.js';
import { postEditDiagnostics, warmLsp } from './lsp.js';
import { isAutoFormatEnabled, formatAndRefresh } from './formatter.js';
import { afterChange } from './checkpoints.js';
import { isFileFetch, downloadFolderName, DOWNLOAD_FOLDER_NOTE } from '../public/safety.js';

export function createAroundTools({
  afterTurnStart, DATA, ID_RE, localWs, osSandboxed, PATCH_FILES, policyFor, resolveIn, sandboxEnv, scratchDirFor,
  snapshotsOn, tools, live,
}) {
  const snapSlow = new Map(); // project folder -> how long its last command snapshot took (ms)
  async function snapshotCommand(when, sessionId, ws, turn, command = '') {
    if (!snapshotsOn() || !localWs(ws) || !ID_RE.test(String(sessionId || '')) || !ID_RE.test(String(turn || ''))) return;
    const k = String(ws).toLowerCase();
    if ((snapSlow.get(k) || 0) > 4000) return; // a folder this slow to snapshot keeps only the turn marks
    const t0 = Date.now();
    let snap = null;
    try { snap = await (when === 'before' ? recordBeforeCommand({ sessionId, ws, turn, command }) : recordAfterCommand({ sessionId, ws, turn })); } catch { /* none this time */ }
    snapSlow.set(k, Date.now() - t0);
    return snap;
  }

  const LOCKED_FILES = {
    write_file: (a, ws) => { const f = resolveIn(ws, a.path); return [fs.existsSync(f) ? f : placeOutput(f)]; },
    edit_file: (a, ws) => [resolveIn(ws, a.path)],
    multi_edit: (a, ws) => [resolveIn(ws, a.path)],
    notebook_edit: (a, ws) => [resolveIn(ws, a.path)],
    apply_patch: (a, ws) => [...String(a.patch || '').matchAll(PATCH_FILES)].map((x) => x[1].trim()).filter((r) => r && r !== '/dev/null').map((r) => resolveIn(ws, r)),
  };
  for (const [name, filesOf] of Object.entries(LOCKED_FILES)) {
    const run = tools[name];
    tools[name] = async (args = {}, ws, ctx) => {
      let files = [];
      try { files = args && ws && localWs(ws) ? filesOf(args, ws) : []; } catch { /* a bad path: the tool says so itself */ }
      return files.length ? withFileLocks(files, () => run.call(tools, args, ws, ctx)) : run.call(tools, args, ws, ctx);
    };
  }
  // A copy of the old file where the user can find it (lib/oldcopies.js): before a file tool changes or deletes a file
  // with the user's own information (or any file outside Git), the old version goes to Documents\Comedy Harness\Backups
  // and the result ends with "A copy of the old file is at <path> in case you want anything back."
  const oldCopies = createOldCopies({ root: () => outputRoot(), skip: () => [scratchRoot(DATA), DATA, path.join(outputRoot(), BACKUPS_FOLDER)] });
  async function withOldCopies(files, run, ctx) {
    const turn = ctx?.turn?.id ? `${ctx?.turn?.chat || ''}/${ctx.turn.id}` : '';
    const pending = files.length ? await oldCopies.before(files, turn) : [];
    const out = await run();
    if (!pending.length) return out;
    const kept = await oldCopies.after(pending, turn);
    if (!kept.length) return out;
    const note = kept.map((k) => COPY_NOTE(k.copy)).join('\n');
    if (out && typeof out === 'object') return { ...out, text: `${out.text ?? ''}\n\n${note}`, meta: { ...(out.meta || {}), oldCopies: kept } };
    return `${out ?? ''}\n\n${note}`;
  }
  for (const [name, filesOf] of Object.entries(LOCKED_FILES)) {
    const run = tools[name];
    tools[name] = async (args = {}, ws, ctx) => {
      let files = [];
      try { files = args && ws && localWs(ws) ? filesOf(args, ws) : []; } catch { /* a bad path: the tool says so itself */ }
      return withOldCopies(files, () => run.call(tools, args, ws, ctx), ctx);
    };
  }
  // After a change (roadmap steps 13 and 14), on a folder on this PC: the project's own formatter, when autoFormat is on
  // and one is installed in the project (lib/formatter.js: never a download, inside the OS sandbox for the Sandbox
  // preset), with the checkpoint and the read record updated so /rewind sees no false conflict; then the errors a
  // language server that is already running finds (lib/lsp.js), a few lines at the end of the result. The first change
  // to a file starts its language's server when one is on this PC, for the changes after it.
  // run_command, on a folder on this PC (roadmap Steps 15 and 16), for the app and the CLI alike:
  // - A file download (curl -o, wget, Invoke-WebRequest, git clone…: public/safety.js isFileFetch) runs in a new folder
  //   of its own in the chat's scratchpad, Scratchpad\<chat>\downloads\<date-time>, and the result says so: what came
  //   from the internet never lands in the project.
  // - The workspace is snapshotted before and after (lib/snapshots.js, so /rewind undoes what commands change), and a
  //   file with the user's own information that the command changed or deleted (a note a script rewrote, sed -i…) gets
  //   its old copy in Backups too, from the snapshot before it, like the file tools' (lib/oldcopies.js).
  {
    const run = tools.run_command;
    tools.run_command = async (args = {}, ws, ctx) => {
      if (!ws || !localWs(ws) || ctx?.structured) return run.call(tools, args, ws, ctx);
      await afterTurnStart(ws, ctx?.signal);
      const sid = String(ctx?.sessionId || ''); const turnId = String(ctx?.turn?.id || '');
      let inner = ctx;
      let dlDir = '';
      if (isFileFetch(args?.command) && ID_RE.test(sid) && policyFor(ws, ctx?.preset).preset !== 'sandbox') {
        dlDir = path.join(scratchDirFor(sid), 'downloads', downloadFolderName());
        try { await fsp.mkdir(dlDir, { recursive: true }); inner = { ...ctx, runIn: dlDir }; } catch { dlDir = ''; }
      }
      const before = dlDir ? null : await snapshotCommand('before', sid, ws, turnId, args?.command);
      let out; let after = null;
      try { out = await run.call(tools, args, ws, inner); } finally { if (before) after = await snapshotCommand('after', sid, ws, turnId).catch(() => null); }
      const notes = [];
      if (dlDir) notes.push(DOWNLOAD_FOLDER_NOTE(dlDir));
      if (before?.tree && after?.tree && before.tree !== after.tree) {
        try {
          const changed = (await diffTrees(ws, before.tree, after.tree)).filter((c) => c.status !== 'added');
          const kept = await oldCopies.fromSnapshot(changed, (rel) => readTreeFile(ws, before.tree, rel), `${ctx?.turn?.chat || ''}/${turnId}`);
          for (const k of kept) notes.push(COPY_NOTE(k.copy));
          if (kept.length && out && typeof out === 'object') out = { ...out, meta: { ...(out.meta || {}), oldCopies: kept } };
        } catch { /* no copies this time: the snapshot still has the old state for /rewind */ }
      }
      if (!notes.length) return out;
      const note = notes.join('\n');
      if (out && typeof out === 'object') return { ...out, text: `${out.text ?? ''}\n\n${note}` };
      return `${out ?? ''}\n\n${note}`;
    };
  }
  for (const name of ['write_file', 'edit_file', 'multi_edit', 'apply_patch', 'rename_symbol']) {
    const run = tools[name];
    tools[name] = async (args = {}, ws, ctx) => {
      const out = await run.call(tools, args, ws, ctx);
      const changes = out && typeof out === 'object' ? (out.meta?.fileChanges || []).filter((f) => f.status !== 'deleted' && f.path) : [];
      if (!changes.length || !ws || !localWs(ws)) return out;
      const root = resolveIn(ws, '.');
      const notes = [];
      if (isAutoFormatEnabled(live.settings, root)) {
        const sandboxed = policyFor(ws, ctx?.preset).preset === 'sandbox';
        for (const f of changes.filter((x) => !x.encoding).slice(0, 8)) {
          const r = await withFileLocks([f.path], () => formatAndRefresh(root, f.path, { ctx, afterChange, observe: (id, file, text) => observe(id, file, text), sandboxed, wrapExec: (cmd, a, cwd) => osSandboxed(cmd, a, cwd, ws, true, null, { noNetwork: true }), env: sandboxed ? sandboxEnv() : undefined })).catch(() => null);
          if (r?.changed) { notes.push(`${f.relPath || path.basename(f.path)}: formatted with ${r.formatter}`); f.formatted = r.formatter; }
          else if (r?.error) notes.push(`${f.relPath || path.basename(f.path)}: the formatter (${r.formatter}) failed: ${String(r.error).split(/\r?\n/)[0].slice(0, 160)}`);
        }
      }
      let diag = '';
      if (live.settings.editDiagnostics !== false) {
        diag = await postEditDiagnostics(DATA, root, changes.map((f) => f.path), { settingsLsp: live.settings.lspServers, local: !!ctx?.local }).catch(() => '');
        if (process.env.COMEDY_LSP_WARM ? process.env.COMEDY_LSP_WARM !== '0' : process.env.COMEDY_LSP_AUTO !== '0') for (const f of changes.slice(0, 2)) warmLsp(DATA, root, f.path, { settingsLsp: live.settings.lspServers });
      }
      if (!notes.length && !diag) return out;
      const fmt = notes.length ? `\n(${notes.join('; ')}. Read the file again before an edit by line number.)` : '';
      return { ...out, text: `${out.text}${fmt}${diag}`, meta: { ...out.meta, ...(diag ? { diagnostics: true } : {}) } };
    };
  }

  return { withOldCopies };
}
