// The tools that read and change files in the working folder, moved out of server.js.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { placeOutput } from '../workfolders.js';
import { listSessionSnapshots, removeSnapshotTurns } from '../snapshots.js';
import { scanTree, fmtSize, LARGE_FILE } from '../scan.js';
import { planEdit, rewriteShare, editedSnippet, droppedNote, droppedUses } from '../edit.js';
import { planPatch, runSteps } from '../patch.js';
import { decodeText, formatNote, encodeLike } from '../textfile.js';
import { numberedLines, onlyNumbers, plainLines } from '../readlines.js';
import { isDocument, readDocumentText } from '../docread.js';
import { notText, neverText } from '../filekind.js';
import { observe, changeProblem, freshness, staleReadError, unseen, markCreated, rewriteProblem } from '../guard.js';
import { suggestPaths } from '../shellfix.js';
import { beforeChange, afterChange } from '../checkpoints.js';
import { undoList, redoChanges, undoChanges } from '../undochanges.js';
import { notebookText } from '../notebook.js';

export function createWorkFileTools({
  clip, foldCommandChanges, forDisk, localWs, looksLikeFolder, makeFileChange, mkdirFor, moveFile, resolveIn, sameFile,
  sameFormat, snapshotsOn, svgLook, textOf,
}) {
  return {
    // depth 1 lists one folder; up to 4 shows a tree. Generated folders (node_modules, dist, .git, build output, virtual
    // environments, anything in .gitignore) show once with why and are not opened; big, binary and generated files show
    // their size and kind (lib/scan.js).
    async list_dir({ path: p, depth = 1 }, ws) {
      const dir = resolveIn(ws, p);
      const d = Math.max(1, Math.min(4, Math.round(Number(depth)) || 1));
      const t = await scanTree(dir, { depth: d, maxEntries: d === 1 ? 500 : 400 });
      const note = t.skipped.length ? `\n(Not listed inside, generated or ignored: ${t.skipped.join(', ')}. Open one with list_dir only if the task is about it.)` : '';
      return `${dir}\n${t.text || '(empty)'}${note}`;
    },

    // A big file is read in parts: without a limit, a file over 1 MB shows its first 300 lines and how to read on.
    // Documents are read as their text (lib/docread.js: some pages, slides or one sheet too), a notebook as its cells.
    async read_file(args = {}, ws, ctx) {
      const { path: p, offset, limit } = args; const code = ctx?.forCode === true; // (code gets the file itself: lib/readlines.js)
      const file = resolveIn(ws, p);
      const st = await fsp.stat(file);
      if (st.isDirectory()) throw new Error(`${file} is a folder. Use list_dir to see what is in it.`);
      if (st.size > 50_000_000) throw new Error(`File is ${fmtSize(st.size)}: too large to read. Search it with search_files instead.`);
      const buf = await fsp.readFile(file);
      const ext = path.extname(file).toLowerCase();
      if (isDocument(file)) {
        const d = await readDocumentText(path.basename(file), buf, code ? { ...args, max: Infinity } : args); if (code) return d.text;
        return `(${fmtSize(st.size)} ${ext.slice(1).toUpperCase()} file${d.head ? `, ${d.head}` : ''}, its text:)\n${d.text}`;
      }
      const got = decodeText(buf); // UTF-8, UTF-16, or an older Windows format (lib/textfile.js)
      if (!got) throw new Error(notText(p, buf, st.size));
      if (code) { observe(ctx?.sessionId, file, got.text, offset == null && limit == null ? null : { from: Number(offset) || 1, to: (Number(offset) || 1) + (Number(limit) || 1e9) - 1, total: got.text.split(/\r?\n/).length }); return plainLines(got.text, args); }
      if (ext === '.ipynb') {
        const shown = notebookText(got.text);
        if (shown) { observe(ctx?.sessionId, file, got.text); return clip(shown); }
      }
      const big = st.size > LARGE_FILE;
      const v = numberedLines(got.text, { offset, limit, want: big ? 300 : 2000 });
      // Seen: it may now be changed by line number, and replaced once all of it was seen (lib/guard.js).
      observe(ctx?.sessionId, file, got.text, v.all ? null : { from: v.from, to: v.to, total: v.total });
      const head = big ? `(${fmtSize(st.size)}, ${v.total.toLocaleString('en-US')} line${v.total === 1 ? '' : 's'}: a big file, so this is lines ${v.from}-${v.to}. Read on with offset and limit, or find the part you need with search_files.)\n` : '';
      return `${got.enc === 'utf8' ? '' : `(${formatNote(got.enc).slice(2, -1)})\n`}${head}${v.text}${onlyNumbers(got.text)}`;
    },

    // New files. An existing file is changed with edits (lib/guard.js changeProblem): overwriting one is refused unless
    // this chat made it or the user asked for a rewrite, and even then it has to be read first.
    async write_file({ path: p, content = '' }, ws, ctx) {
      let file = resolveIn(ws, p);
      if (!fs.existsSync(file)) file = placeOutput(file); // a new file in the Comedy Harness folder goes in its kind folder (lib/workfolders.js)
      // Models often "create the folder" by writing nothing to its name. That makes the folder, not an empty file
      // (which would then block every file meant to go inside it).
      if (!content && looksLikeFolder(p, file)) {
        await fsp.mkdir(file, { recursive: true });
        return `Created folder ${file}. Write the files inside it with paths like ${String(p).replace(/[\\/]+$/, '')}/index.html.`;
      }
      const never = neverText(p, content); if (never) throw new Error(never);
      await mkdirFor(file);
      const existed = fs.existsSync(file);
      let before = ''; let old = null;
      if (existed) { const raw = await fsp.readFile(file).catch(() => null); old = raw && decodeText(raw); before = old?.text ?? raw?.toString('utf8') ?? ''; }
      content = forDisk(file, content);
      if (existed) {
        const why = changeProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, kind: 'write', existed, before, after: content });
        if (why) throw new Error(why);
        if (before.trim() && freshness(ctx?.sessionId, file, before) === 'unread') throw new Error(`${file} already exists. Read it with read_file before replacing it, so nothing in it is lost by accident.`);
        if (before.trim() && freshness(ctx?.sessionId, file, before) === 'stale') throw new Error(staleReadError(file));
        const rest = before.trim() ? unseen(ctx?.sessionId, file) : '';
        if (rest) throw new Error(`${file} was read only in part (${rest} not seen). Read the rest before replacing it, or change just the part you mean with edit_file.`);
        if (before === content) return `${file} already has exactly this content; nothing changed.`;
      }
      const bytes = encodeLike(content, old); // in the format it had
      await beforeChange(ctx, file); // a copy of what was there, for rewind (lib/checkpoints.js)
      await fsp.writeFile(file, bytes);
      await afterChange(ctx, file);
      observe(ctx?.sessionId, file, content);
      if (!existed) markCreated(ctx?.sessionId, file);
      const fileChange = makeFileChange(file, ws, existed ? 'modified' : 'added', before, content, content.slice(0, 1200));
      return { text: `${existed ? 'Overwrote' : 'Created'} ${file} (${Buffer.byteLength(content)} bytes, ${content.split(/\r?\n/).length} lines)${formatNote(old?.enc)}${svgLook(p, content)}`, meta: { fileChanges: [sameFormat(fileChange, old)] } };
    },

    // Surgical edits (lib/edit.js): exact match first, then forgiving passes that must still find exactly one place;
    // or lines by number (start_line/end_line) from a read of the file as it is now. The result shows the changed
    // lines, so the model can check them without reading the file again.
    async edit_file(args, ws, ctx) {
      const { path: p } = args;
      if (!p) throw new Error('path is required');
      const file = resolveIn(ws, p);
      if (!fs.existsSync(file)) { const near = suggestPaths(ws, p); throw new Error(`${p} does not exist.${near.length ? ` Did you mean ${near.join(' or ')}?` : ''} Use write_file only to make a new file.`); }
      const old = await textOf(file, p); const text = old.text;
      const byLine = args.start_line != null && args.start_line !== '';
      if (byLine) {
        const seen = freshness(ctx?.sessionId, file, text);
        if (seen === 'unread') throw new Error(`Read ${file} with read_file first: start_line and end_line have to come from what the file says now.`);
        if (seen === 'stale') throw new Error(`${file} has changed since you last read it, so those line numbers may be wrong. Read it again, then retry.`);
      }
      const r = planEdit(text, args, path.basename(file));
      // Changed outside the chat since it was read (by you, an editor, a command): the match still holds, but say so.
      const outside = !byLine && freshness(ctx?.sessionId, file, text) === 'stale' ? '\n(This file was changed outside this chat since you last read it; the edit matched its current text. Read it again if other parts may have changed too.)' : '';
      const next = forDisk(file, r.next);
      const why = changeProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, kind: 'edit', existed: true, before: text, after: next })
        || rewriteProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, share: rewriteShare(text, next) });
      if (why) throw new Error(why);
      const bytes = encodeLike(next, old);
      await beforeChange(ctx, file);
      await fsp.writeFile(file, bytes);
      await afterChange(ctx, file);
      observe(ctx?.sessionId, file, next);
      const preview = byLine ? `@@ lines ${args.start_line}-${args.end_line ?? args.start_line} @@\n${String(args.new_string ?? '').split('\n').map((l) => `+ ${l}`).join('\n')}`
        : `${String(args.old_string).split('\n').map((l) => `- ${l}`).join('\n')}\n${String(args.new_string ?? '').split('\n').map((l) => `+ ${l}`).join('\n')}`;
      const fileChange = makeFileChange(file, ws, 'modified', text, next, preview);
      const how = r.how === 'exact' ? '' : ` (${r.how})`;
      return { text: `Edited ${file}: ${r.count} change${r.count === 1 ? '' : 's'}${how}${formatNote(old.enc)}. Now around line ${r.line}:\n${editedSnippet(next, r.line, r.endLine)}${droppedNote(droppedUses(text, next))}${outside}${svgLook(p, next)}`, meta: { fileChanges: [sameFormat(fileChange, old)] } };
    },

    async multi_edit({ path: p, edits = [] }, ws, ctx) {
      if (!p) throw new Error('path is required');
      if (!Array.isArray(edits) || !edits.length) throw new Error('edits array is required');
      const file = resolveIn(ws, p);
      const old = await textOf(file, p); const orig = old.text;
      let cur = orig;
      let total = 0;
      const previews = [];
      const lines = [];
      for (let i = 0; i < edits.length; i++) {
        const e = edits[i] || {};
        if (e.start_line != null) throw new Error(`Edit #${i + 1}: multi_edit takes old_string edits (line numbers move after each one). Use edit_file for a change by line number.`);
        let r;
        try { r = planEdit(cur, e, path.basename(file)); } catch (err) { throw new Error(`Edit #${i + 1} of ${edits.length} (nothing was changed): ${err.message}`); }
        cur = r.next;
        total += r.count;
        lines.push(r.line);
        previews.push(`@@ edit ${i + 1} @@\n${String(e.old_string).split('\n').slice(0, 6).map((l) => `- ${l}`).join('\n')}\n${String(e.new_string ?? '').split('\n').slice(0, 6).map((l) => `+ ${l}`).join('\n')}`);
      }
      cur = forDisk(file, cur);
      const why = changeProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, kind: 'edit', existed: true, before: orig, after: cur })
        || rewriteProblem({ id: ctx?.sessionId, ws, turn: ctx?.turn, file, share: rewriteShare(orig, cur) });
      if (why) throw new Error(why);
      const bytes = encodeLike(cur, old);
      await beforeChange(ctx, file);
      await fsp.writeFile(file, bytes);
      await afterChange(ctx, file);
      observe(ctx?.sessionId, file, cur);
      const fileChange = makeFileChange(file, ws, 'modified', orig, cur, previews.join('\n\n'));
      return { text: `Applied ${edits.length} edit${edits.length === 1 ? '' : 's'} (${total} change${total === 1 ? '' : 's'}) to ${file}, near line${lines.length === 1 ? '' : 's'} ${[...new Set(lines)].join(', ')}${formatNote(old.enc)}.${droppedNote(droppedUses(orig, cur))}${svgLook(p, cur)}`, meta: { fileChanges: [sameFormat(fileChange, old)] } };
    },

    // Every file in the patch is worked out first (lib/patch.js, with forgiving matching), and the integrity checks run
    // on all of it; only then is anything written. A patch that does not fit changes nothing. A move keeps the file as
    // it is (a picture too) and never lands on a file that is already there.
    async apply_patch({ patch } = {}, ws, ctx) {
      const turn = { id: ctx?.sessionId, ws, turn: ctx?.turn };
      const steps = await planPatch(patch, {
        at: (rel) => resolveIn(ws, rel), exists: (f) => fs.existsSync(f), read: async (f) => decodeText(await fsp.readFile(f)), same: sameFile, finish: forDisk,
        check: (o) => changeProblem({ ...turn, file: o.path, kind: o.kind, existed: o.existed, before: o.before, after: o.after })
          || (o.kind === 'edit' ? rewriteProblem({ ...turn, file: o.path, share: rewriteShare(o.before, o.after) }) : null),
      });
      const bytes = new Map(steps.filter((s) => s.do === 'write').map((s) => [s, encodeLike(s.after, s.like)])); // a letter the file's format lacks is found before anything is written
      const changes = [];
      await runSteps(steps, async (s) => {
        await beforeChange(ctx, s.path); if (s.from) await beforeChange(ctx, s.from);
        if (s.do === 'delete') await fsp.rm(s.path, { force: true });
        else {
          await mkdirFor(s.path);
          if (s.do === 'rename') await moveFile(s.from, s.path); else await fsp.writeFile(s.path, bytes.get(s));
          observe(ctx?.sessionId, s.path, s.after); if (s.do === 'rename' || s.status === 'added') markCreated(ctx?.sessionId, s.path);
        }
        await afterChange(ctx, s.path); if (s.from) await afterChange(ctx, s.from);
        if (s.do === 'rename') {
          changes.push(makeFileChange(s.from, ws, 'deleted', s.before, '', s.preview));
          if (steps.some((x) => x.status === 'moved' && x.path === s.path)) return; // its changes come with the next step
        }
        changes.push(sameFormat(makeFileChange(s.path, ws, s.do === 'delete' ? 'deleted' : s.do === 'rename' || s.status === 'moved' ? 'added' : s.status, s.do === 'rename' || s.status === 'moved' ? '' : s.before, s.after ?? '', s.preview), s.like));
      });
      return {
        text: `Applied patch to ${changes.length} file(s):\n${changes.map((c) => `- ${c.status} ${c.relPath} (+${c.additions}/-${c.deletions})`).join('\n')}`,
        meta: { fileChanges: changes },
      };
    },

    async notebook_edit({ path: p, cell, action, mode, source, cell_type }, ws, ctx) {
      if (!p) throw new Error('path is required');
      action = action || mode || 'replace'; // ("mode" is what other harnesses call it)
      if (source === undefined && /^(replace|insert)$/i.test(String(action))) throw new Error(`source is required to ${action} a cell (an empty text empties it).`);
      const file = resolveIn(ws, p);
      if (path.extname(file).toLowerCase() !== '.ipynb') throw new Error(`${p} is not a notebook (.ipynb). Use edit_file for other files.`);
      const raw = await fsp.readFile(file, 'utf8');
      let nb; try { nb = JSON.parse(raw); } catch { throw new Error(`${p} is not valid notebook JSON.`); }
      if (!Array.isArray(nb.cells)) throw new Error(`${p} has no cells.`);
      if (freshness(ctx?.sessionId, file, raw) !== 'fresh') throw new Error(`Read ${p} with read_file first (cell numbers come from the notebook as it is now).`);
      const n = Math.round(Number(cell));
      const act = String(action).toLowerCase();
      const lines = (t) => { const ls = String(t).split('\n'); return ls.map((l, i) => (i < ls.length - 1 ? `${l}\n` : l)).filter((l, i) => l || i < ls.length - 1); };
      if (act === 'insert') {
        if (!(n >= 0 && n <= nb.cells.length)) throw new Error(`cell must be 0 to ${nb.cells.length} to insert (0 puts it first).`);
        const type = ['code', 'markdown', 'raw'].includes(cell_type) ? cell_type : 'code';
        nb.cells.splice(n, 0, type === 'code' ? { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: lines(source) } : { cell_type: type, metadata: {}, source: lines(source) });
      } else {
        if (!(n >= 1 && n <= nb.cells.length)) throw new Error(`cell must be 1 to ${nb.cells.length} (the numbers read_file shows).`);
        if (act === 'delete') nb.cells.splice(n - 1, 1);
        else if (act === 'replace') {
          const c = nb.cells[n - 1];
          c.source = lines(source);
          if (cell_type && ['code', 'markdown', 'raw'].includes(cell_type) && cell_type !== c.cell_type) { c.cell_type = cell_type; if (cell_type === 'code') { c.outputs = []; c.execution_count = null; } else { delete c.outputs; delete c.execution_count; } }
          else if (c.cell_type === 'code') { c.outputs = []; c.execution_count = null; }
        } else throw new Error('action must be replace, insert or delete.');
      }
      const next = `${JSON.stringify(nb, null, 1)}\n`;
      await beforeChange(ctx, file);
      await fsp.writeFile(file, next, 'utf8');
      await afterChange(ctx, file);
      observe(ctx?.sessionId, file, next);
      const fileChange = makeFileChange(file, ws, 'modified', notebookText(raw), notebookText(next));
      return { text: `${act === 'insert' ? `Inserted a new cell as cell ${n + 1}` : act === 'delete' ? `Deleted cell ${n}` : `Replaced cell ${n}`} of ${file} (${nb.cells.length} cells now).`, meta: { fileChanges: [fileChange] } };
    },

    // Undo or redo what this chat changed (lib/undochanges.js): the same per-turn file checkpoints /rewind uses, plus
    // what commands changed when workspace snapshots are on. Only this chat's own record is touched (ctx.turn.chat), so
    // a helper's call undoes the chat that started it.
    async undo_changes({ action = 'undo', scope = 'last', file, force } = {}, ws, ctx) {
      const chat = ctx?.turn?.chat;
      const act = String(action || 'undo').toLowerCase();
      if (!chat) return { text: 'This chat does not keep file changes, so there is nothing to undo.', meta: null };
      if (ws && !localWs(ws)) throw new Error('undo_changes works in a folder on this computer; this project is remote, in WSL or in Docker, where its files are not in this chat\'s checkpoints.');
      const fold = () => foldCommandChanges(chat);
      const makeChange = (p, status, before, after) => makeFileChange(p, ws, status, before, after);
      if (act === 'list') {
        const r = await undoList({ chat, turn: ctx?.turn?.id, ws, fold, commandsCovered: snapshotsOn() });
        return { text: r.text, meta: null };
      }
      const turnStart = async (id) => (await listSessionSnapshots(chat).catch(() => [])).find((r) => r.turn === id && r.startTree)?.at;
      if (act === 'redo') {
        const r = await redoChanges({ chat, ws, force: force === true, fold, makeChange });
        return { text: r.text, meta: r.meta };
      }
      const r = await undoChanges({
        chat, turn: ctx?.turn?.id, ws, scope: typeof scope === 'string' && scope ? scope : 'last', file, force: force === true,
        fold, removeSnapshots: (turns) => removeSnapshotTurns(chat, turns), makeChange, turnStart,
      });
      return { text: r.text, meta: r.meta };
    },
  };
}
