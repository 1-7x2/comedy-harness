// The file tools of a project that is not on this computer's own disk: SSH (lib/remote.js), WSL (lib/wsl.js) and
// containers (lib/docker.js). Each of them only says how to read, write, move and delete there; what the tools do with
// that, and what they answer, is the same everywhere and lives here.
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { planEdit as editPlan, applyHunks } from './edit.js';
import { planPatch, runSteps } from './patch.js';
import { numberedLines, plainLines } from './readlines.js';
import { decodeText, encodeLike, formatNote } from './textfile.js';
import { isDocument, readDocumentText } from './docread.js';
import { clipEnds } from './cmdoutput.js';
import { neverText } from './filekind.js';

const posix = path.posix;
export const MAX_READ = 20 * 1024 * 1024;
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// Reading, writing, moving and deleting with a POSIX shell. run(script, { input, maxBytes }) -> { code, stdout, stderr, cut }.
export function shellFiles(run, { quote = q, where }) {
  const fail = (res, what) => { if (res.code) throw new Error(String(res.stderr || '').trim() || `${what} failed (${res.code})`); return res; };
  return {
    async read(rp) {
      const p = quote(rp); const res = await run(`if [ -d ${p} ]; then echo dir >&2; exit 3; fi; if [ ! -e ${p} ]; then exit 4; fi; cat -- ${p}`, { maxBytes: MAX_READ });
      if (res.code === 3) throw new Error(`${rp} is a folder. Use list_dir to see what is in it.`);
      if (res.code === 4) throw new Error(`${rp} does not exist ${where}.`);
      fail(res, 'cat'); if (res.cut) throw new Error(`${rp} is larger than 20 MB: search it with search_files instead.`);
      return res.stdout;
    },
    async write(rp, bytes) { fail(await run(`mkdir -p -- "$(dirname -- ${quote(rp)})" && cat > ${quote(rp)}`, { input: bytes }), 'writing'); },
    async remove(rp) { fail(await run(`rm -f -- ${quote(rp)}`), 'rm'); },
    async move(from, to) { fail(await run(`mkdir -p -- "$(dirname -- ${quote(to)})" && mv -- ${quote(from)} ${quote(to)}`), 'mv'); },
    async exists(rp) { return (await run(`test -e ${quote(rp)}`)).code === 0; },
    async same(a, b) { return a.toLowerCase() === b.toLowerCase() && (await run(`test ${quote(a)} -ef ${quote(b)}`)).code === 0; },
    // 'file', 'folder' or '' (nothing there)
    async kind(rp) { const c = (await run(`if [ -d ${quote(rp)} ] && [ ! -L ${quote(rp)} ]; then exit 3; fi; [ -e ${quote(rp)} ] || [ -L ${quote(rp)} ] || exit 4`)).code; return c === 3 ? 'folder' : c === 0 ? 'file' : ''; },
    async copy(from, to) { fail(await run(`mkdir -p -- "$(dirname -- ${quote(to)})" && cp -Rp -- ${quote(from)} ${quote(to)}`), 'cp'); },
    // Into the Trash of that computer: macOS' own, or the one Linux desktops share (with the note of where it was). -> where it is now
    async trash(rp) {
      const res = fail(await run(`p=${quote(rp)}; b=$(basename -- "$p"); n="$b"; i=2
if [ "$(uname)" = Darwin ]; then d="$HOME/.Trash"; mkdir -p "$d" && while [ -e "$d/$n" ]; do n="$b $i"; i=$((i+1)); done; mv -- "$p" "$d/$n" && printf '%s' "$d/$n"
else d="\${XDG_DATA_HOME:-$HOME/.local/share}/Trash"; mkdir -p "$d/files" "$d/info" && while [ -e "$d/files/$n" ]; do n="$b.$i"; i=$((i+1)); done
printf '[Trash Info]\nPath=%s\nDeletionDate=%s\n' ${q(rp.split('/').map(encodeURIComponent).join('/'))} "$(date +%Y-%m-%dT%H:%M:%S)" > "$d/info/$n.trashinfo" && mv -- "$p" "$d/files/$n" && printf '%s' "$d/files/$n"; fi`), 'deleting');
      return res.stdout.toString('utf8').trim();
    },
  };
}

// io: the nine above. r: { at(path) -> path there, shown(rp), key(rp) (what the read record calls it), host (for the
// patch's answer, "on x" / "in x"), writable() (throws where files may not change) }.
// h: { observe, freshness, markCreated, unseen (lib/guard.js), planEdit }.
export function fileTools(io, r, h) {
  const planEdit = h.planEdit || editPlan;
  const seen = (ctx, rp, text, shown) => h.observe?.(ctx?.sessionId, r.key(rp), text, shown);
  const state = (ctx, rp, text) => h.freshness?.(ctx?.sessionId, r.key(rp), text);
  const readText = async (rp) => { const d = decodeText(await io.read(rp)); if (!d) throw new Error('File looks binary; not shown.'); return d; };
  const need = (p) => { if (!p) throw new Error('path is required'); return r.at(p); };
  const around = (text, line) => text.split('\n').slice(Math.max(0, line - 3), line + 4).map((l, i) => `${String(Math.max(1, line - 2) + i).padStart(5)}  ${l}`).join('\n');
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  // Moving and copying, as lib/tools/filemoves.js does it on this PC: an existing folder takes the file in, and nothing is
  // written over.
  async function relocate(args, ctx, copy) {
    r.writable?.(); const from = need(args.path).replace(/(.)\/+$/, '$1'); const kind = await io.kind(from); if (!kind) throw new Error(`${args.path} does not exist, so there is nothing to ${copy ? 'copy' : 'move'}.`);
    const asked = args.to ?? args.destination ?? args.new_path; if (!asked) throw new Error('to is required'); let to = r.at(asked);
    const same = to !== from && await io.same(from, to); if (!same && (/\/$/.test(String(asked)) || await io.kind(to) === 'folder')) to = posix.join(to, posix.basename(from));
    if (to === from) throw new Error(`${asked} is where ${args.path} is already.`);
    if (kind === 'folder' && to.startsWith(`${from}/`)) throw new Error(`${args.path} can't go into itself.`);
    if (!same && await io.kind(to)) throw new Error(`${r.shown(to)} is already there, and nothing is written over. Choose another name, or delete it first if the user wants that.`);
    if (copy) await io.copy(from, to); else await io.move(from, to);
    if (copy) h.markCreated?.(ctx?.sessionId, r.key(to));
    return `${copy ? 'Copied' : 'Moved'} ${kind === 'folder' ? 'the folder ' : ''}${r.shown(from)} to ${r.shown(to)}`;
  }
  return {
    move_file: (args = {}, ctx) => relocate(args, ctx, false),
    copy_file: (args = {}, ctx) => relocate(args, ctx, true),
    async delete_file(args = {}, ctx) {
      r.writable?.(); const rp = need(args.path).replace(/(.)\/+$/, '$1'); const kind = await io.kind(rp); if (!kind) throw new Error(`${args.path} does not exist, so there is nothing to delete.`);
      const top = r.at('.').replace(/(.)\/+$/, '$1'); if (rp === '/' || rp === '~' || rp === top || top.startsWith(`${rp}/`) || posix.basename(rp) === '.git') throw new Error(`${args.path} is the project's own folder, holds it, or is its Git history, so it is not deleted. If the user really wants that, they can do it themselves.`);
      const at = await io.trash(rp);
      return `Deleted ${kind === 'folder' ? 'the folder ' : ''}${r.shown(rp)}. It is in the Trash there: ${at}. To bring it back, move_file with that path and to "${args.path}".`;
    },
    // Documents and databases are worked on here, with a copy of the file.
    async edit_document(args = {}) {
      const rp = need(args.path); const { editBytes } = await import('./tools/editdocument.js'); const e = editBytes(posix.basename(rp), await io.read(rp), args);
      if (e.list) return `${r.shown(rp)}\n${e.list}`;
      r.writable?.(); await io.write(rp, e.buffer); return `Changed ${r.shown(rp)}:\n${e.text}`;
    },
    async read_database(args = {}, ctx) {
      const rp = need(args.path); const { readDatabase } = await import('./tools/database.js'); const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-db-'));
      try {
        const file = path.join(dir, 'copy.db'); await fsp.writeFile(file, await io.read(rp));
        if (await io.exists(`${rp}-wal`)) await fsp.writeFile(`${file}-wal`, await io.read(`${rp}-wal`)); // the newest changes, not yet in the file itself
        return await readDatabase(file, args, { shown: r.shown(rp), signal: ctx?.signal });
      } finally { await fsp.rm(dir, { recursive: true, force: true, maxRetries: 4 }).catch(() => {}); }
    },
    async read_file(args = {}, ctx) {
      const rp = need(args.path); const code = ctx?.forCode === true;
      if (isDocument(rp)) { const d = await readDocumentText(posix.basename(rp), await io.read(rp), code ? { ...args, max: Infinity } : args); if (code) return d.text; return `(${(/\.([^.]+)$/.exec(rp)?.[1] || '').toUpperCase()} file${d.head ? `, ${d.head}` : ''}, its text:)\n${d.text}`; }
      const { text, enc } = await readText(rp); if (code) { if (args.offset == null && args.limit == null) seen(ctx, rp, text); return plainLines(text, args); } const v = numberedLines(text, args);
      seen(ctx, rp, text, v.all ? undefined : { from: v.from, to: v.to, total: v.total });
      return `${enc === 'utf8' ? '' : `(${formatNote(enc).slice(2, -1)})\n`}${v.text}`;
    },
    async write_file({ path: p, content = '' } = {}, ctx) {
      r.writable?.(); const rp = need(p); const never = neverText(p, content); if (never) throw new Error(never);
      if (await io.exists(rp)) {
        const old = decodeText(await io.read(rp)); if (!old) throw new Error(`${r.shown(rp)} already exists and is no text file, so it is not replaced. Use another name.`);
        const before = old.text; if (before === content) return `${r.shown(rp)} already has exactly this content; nothing changed.`;
        if (before.trim()) {
          const how = state(ctx, rp, before);
          if (how === 'unread') throw new Error(`${r.shown(rp)} already exists. Read it with read_file before replacing it, so nothing in it is lost by accident (or change it with edit_file).`);
          if (how === 'stale') throw new Error(`${r.shown(rp)} has changed since you last read it. Read it again before replacing it.`);
          const rest = h.unseen?.(ctx?.sessionId, r.key(rp)); if (rest) throw new Error(`${r.shown(rp)} was read only in part (${rest} not seen). Read the rest before replacing it, or change it with edit_file.`);
        }
        await io.write(rp, encodeLike(content, old)); seen(ctx, rp, content);
        return `Overwrote ${r.shown(rp)} (${Buffer.byteLength(content)} bytes)${formatNote(old.enc)}`;
      }
      await io.write(rp, Buffer.from(content)); seen(ctx, rp, content); h.markCreated?.(ctx?.sessionId, r.key(rp));
      return `Created ${r.shown(rp)} (${Buffer.byteLength(content)} bytes, ${content.split(/\r?\n/).length} lines)`;
    },
    async edit_file(args = {}, ctx) {
      r.writable?.(); const rp = need(args.path); const old = await readText(rp); const { text, enc } = old;
      if (args.start_line != null && args.start_line !== '') {
        const how = state(ctx, rp, text);
        if (how === 'unread') throw new Error(`Read ${r.shown(rp)} with read_file first: start_line and end_line have to come from what the file says now.`);
        if (how === 'stale') throw new Error(`${r.shown(rp)} has changed since you last read it, so those line numbers may be wrong. Read it again, then retry.`);
      }
      const e = planEdit(text, args, posix.basename(rp));
      await io.write(rp, encodeLike(e.next, old)); seen(ctx, rp, e.next);
      return `Edited ${r.shown(rp)}: ${plural(e.count, 'change')}${e.how === 'exact' ? '' : ` (${e.how})`}${formatNote(enc)}. Now around line ${e.line}:\n${around(e.next, e.line)}`;
    },
    async multi_edit({ path: p, edits = [] } = {}, ctx) {
      r.writable?.(); if (!Array.isArray(edits) || !edits.length) throw new Error('edits array is required');
      const rp = need(p); const old = await readText(rp); const { text, enc } = old; let cur = text; let total = 0;
      for (let i = 0; i < edits.length; i++) {
        try { const e = planEdit(cur, edits[i] || {}, posix.basename(rp)); cur = e.next; total += e.count; } catch (err) { throw new Error(`Edit #${i + 1} of ${edits.length} (nothing was changed): ${err.message}`); }
      }
      await io.write(rp, encodeLike(cur, old)); seen(ctx, rp, cur);
      return `Edited ${r.shown(rp)}: ${plural(total, 'change')} in ${plural(edits.length, 'edit')}${formatNote(enc)}.`;
    },
    async apply_patch({ patch } = {}, ctx) {
      r.writable?.();
      const steps = await planPatch(patch, { at: r.at, exists: io.exists, same: io.same, read: async (rp) => decodeText(await io.read(rp)) });
      const bytes = steps.map((s) => (s.do === 'write' ? encodeLike(s.after, s.like) : null)); // a letter the file's format lacks is found before anything is written
      await runSteps(steps, async (s) => {
        if (s.do === 'delete') return io.remove(s.path);
        if (s.do === 'rename') await io.move(s.from, s.path); else await io.write(s.path, bytes[steps.indexOf(s)]);
        seen(ctx, s.path, s.after); if (s.do === 'rename' || s.status === 'added') h.markCreated?.(ctx?.sessionId, r.key(s.path));
        return null;
      });
      const lines = steps.filter((s) => s.status !== 'moved').map((s) => (s.do === 'delete' ? `- deleted ${s.rel}` : s.do === 'rename' ? `- moved ${s.fromRel} to ${s.rel}${steps.some((x) => x.status === 'moved' && x.path === s.path) ? ', with changes' : ''}` : `- ${s.status} ${s.rel}`));
      return `Applied patch ${r.host} to ${lines.length} file(s):\n${lines.join('\n')}`;
    },
  };
}
export { applyHunks };

// What a command there answered: the place and its exit code first, what it printed (the beginning and the end of a
// long text), then the exit code once more the way run_command says it everywhere, so a failed command counts as one.
export function commandAnswer(where, res, max = 60_000) {
  const stdout = res.stdout.toString('utf8'); const err = String(res.stderr || '');
  const out = `${stdout}${err ? `${stdout ? '\n' : ''}${err}` : ''}`.trim();
  return `(${where}) exit code ${res.code}${out ? `\n${clipEnds(out, max)}` : ''}\n[exit code ${res.code}]`;
}
export const commandTimeout = (args, max = 1800) => Math.min(Math.max(Number(args.timeout ?? args.timeout_seconds) || 120, 1), max) * 1000;
