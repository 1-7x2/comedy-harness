// apply_patch, worked out as a whole before anything is written: on this PC (lib/tools/workfiles.js) and on SSH, WSL and container
// projects (lib/remotefiles.js). Two ways to write one: "*** Begin Patch" sections (Add, Update with an optional
// "*** Move to:", Delete), or a unified diff (---/+++/@@).
import { applyHunks } from './edit.js';

const NOTHING = 'Nothing in the patch was applied.';
export const NO_SECTIONS = 'No valid patch sections found. Use *** Begin Patch with *** Update File / *** Add File / *** Delete File sections, or a unified diff (---/+++/@@).';

const PATCH_DIRECTIVE = /^\*\*\* (?:Begin Patch|End Patch|End of File|(?:Add|Update|Delete) File: |Move to: )/;
// -> [{ kind: 'add', rel, text } | { kind: 'delete', rel } | { kind: 'update', rel, moveTo, hunks }]
export function parsePatch(patch) {
  const lines = String(patch).replace(/\r\n/g, '\n').split('\n'); const ops = []; let i = 0;
  // In a "***" patch a line like "--- x" is a removed SQL or Lua comment ("-- x"), not the start of another file.
  const stars = lines.some((l) => /^\*\*\* (?:Begin Patch|(?:Add|Update|Delete) File: )/.test(l));
  const diffHead = (k) => !stars && lines[k].startsWith('--- ') && !!lines[k + 1]?.startsWith('+++ ');
  const body = () => { const out = []; while (i < lines.length && !PATCH_DIRECTIVE.test(lines[i]) && !diffHead(i) && !(!stars && lines[i].startsWith('diff --git '))) out.push(lines[i++]); return out; };
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith('*** Add File: ')) {
      const rel = l.slice(14).trim(); i++; const buf = [];
      while (i < lines.length && !PATCH_DIRECTIVE.test(lines[i])) { buf.push(lines[i].startsWith('+') ? lines[i].slice(1) : lines[i]); i++; }
      ops.push({ kind: 'add', rel, text: buf.join('\n') });
    } else if (l.startsWith('*** Delete File: ')) { ops.push({ kind: 'delete', rel: l.slice(17).trim() }); i++; }
    else if (l.startsWith('*** Update File: ')) {
      const rel = l.slice(17).trim(); i++; let moveTo = '';
      if (lines[i]?.startsWith('*** Move to: ')) { moveTo = lines[i].slice(13).trim(); i++; }
      const hunks = body(); if (rel) ops.push({ kind: 'update', rel, moveTo, hunks });
    } else if (diffHead(i)) {
      const from = l.slice(4).split('\t')[0].trim(); const to = lines[i + 1].slice(4).split('\t')[0].trim(); i += 2; const hunks = body();
      if (to === '/dev/null') throw new Error(`To delete ${from.replace(/^[ab]\//, '')}, write "*** Delete File: ${from.replace(/^[ab]\//, '')}" in a "*** Begin Patch" patch. ${NOTHING}`);
      const rel = to.replace(/^[ab]\//, '');
      if (from === '/dev/null') ops.push({ kind: 'add', rel, text: hunks.filter((h) => h.startsWith('+')).map((h) => h.slice(1)).join('\n') + (hunks.some((h) => /^\\ No newline/.test(h)) ? '' : '\n') });
      else ops.push({ kind: 'update', rel, moveTo: '', hunks });
    } else i++;
  }
  return ops;
}

// io: { at(rel) -> path, exists(path), read(path) -> { text, enc, bom } (lib/textfile.js) or null for a file that is no text, same(a, b) (one
// file under two names: another case), finish(path, text) -> text, check({ path, rel, kind, existed, before, after }) }.
// kind: 'patch-add', 'edit', 'delete' as in lib/guard.js. -> steps in the order they are done:
//   { do: 'write', path, rel, status: 'added' | 'modified', before, after, like (its format: lib/textfile.js encodeLike), preview }
//   { do: 'delete', path, rel, before, preview }   { do: 'rename', from, path, rel, fromRel, before, after, preview }
export async function planPatch(patch, io) {
  if (!patch || typeof patch !== 'string') throw new Error('patch string is required');
  const ops = parsePatch(patch); const steps = []; const empty = [];
  const now = new Map(); // path -> what this patch has made of it so far: null (gone) or { text, enc, bom }
  const exists = async (p) => (now.has(p) ? now.get(p) !== null : io.exists(p));
  const read = async (p) => (now.has(p) ? now.get(p) : io.read(p));
  const check = async (o) => { const why = await io.check?.(o); if (why) throw new Error(`${why}\n(${NOTHING})`); };
  const finish = (p, t) => (io.finish ? io.finish(p, t) : t);
  for (const op of ops) {
    const path = io.at(op.rel);
    if (op.kind === 'add') {
      const existed = await exists(path); const old = existed ? await read(path) : null; const before = old?.text || '';
      if (existed && !old) throw new Error(`Patch adds ${op.rel}, but a file with that name is there and is no text. ${NOTHING}`);
      const after = finish(path, op.text); if (existed) await check({ path, rel: op.rel, kind: 'patch-add', existed, before, after });
      const like = { enc: old?.enc || 'utf8', bom: !!old?.bom }; now.set(path, { text: after, ...like }); steps.push({ do: 'write', path, rel: op.rel, status: existed ? 'modified' : 'added', before, after, like, preview: after.slice(0, 1200) });
      continue;
    }
    if (!(await exists(path))) throw new Error(op.kind === 'delete' ? `Patch deletes ${op.rel}, which does not exist. ${NOTHING}` : `Patch updates ${op.rel}, which does not exist (use *** Add File: for a new file). ${NOTHING}`);
    const old = await read(path); const before = old?.text || '';
    if (op.kind === 'delete') {
      await check({ path, rel: op.rel, kind: 'delete', existed: true, before, after: '' });
      now.set(path, null); steps.push({ do: 'delete', path, rel: op.rel, before, preview: `Deleted ${op.rel}` });
      continue;
    }
    const changes = op.hunks.some((h) => /^[-+]/.test(h));
    if (changes && !old) throw new Error(`${op.rel} is no text file, so its text can't be changed. ${NOTHING}`);
    if (!changes && !op.moveTo) { empty.push(op.rel); continue; } // only lines that stay as they are
    let after = before;
    if (changes) { try { after = finish(path, applyHunks(before, op.hunks, op.rel)); } catch (e) { throw new Error(`${e.message}\n(${NOTHING})`); } }
    if (after !== before) await check({ path, rel: op.rel, kind: 'edit', existed: true, before, after });
    if (!op.moveTo) { now.set(path, { ...old, text: after }); steps.push({ do: 'write', path, rel: op.rel, status: 'modified', before, after, like: old, preview: op.hunks.join('\n') }); continue; }
    const dest = io.at(op.moveTo); const same = dest !== path && !!(await io.same?.(path, dest));
    if (dest === path) throw new Error(`Patch moves ${op.rel} to its own name. ${NOTHING}`);
    if (!same && await exists(dest)) throw new Error(`Patch moves ${op.rel} to ${op.moveTo}, but a file with that name is already there and would be lost. Move it somewhere else, or delete the file there first if the user wants that. ${NOTHING}`);
    if (!same) await check({ path, rel: op.rel, kind: 'delete', existed: true, before, after: '' });
    now.set(path, null); now.set(dest, { ...(old || {}), text: after });
    // A real move: the file keeps its bytes, its date and its rights; the changes, if any, are written after it.
    steps.push({ do: 'rename', from: path, fromRel: op.rel, path: dest, rel: op.moveTo, before, after: before, preview: `Moved to ${op.moveTo}` });
    if (after !== before) steps.push({ do: 'write', path: dest, rel: op.moveTo, status: 'moved', before, after, like: old, preview: op.hunks.join('\n') });
  }
  if (!steps.length) throw new Error(empty.length ? `The patch changes nothing in ${empty.join(', ')}: its hunks have no line with - or +.` : NO_SECTIONS);
  return steps;
}
// A step that fails after others were done: which ones are done has to be said, or the model repeats them.
export async function runSteps(steps, act) {
  const done = [];
  for (const s of steps) {
    try { await act(s); } catch (e) { throw new Error(`${s.rel}: ${e.message}${done.length ? `\nThe patch stopped there. Already done: ${done.join(', ')}. Not done: ${steps.slice(steps.indexOf(s)).map((x) => x.rel).join(', ')}.` : `\n(${NOTHING})`}`); }
    done.push(s.rel);
  }
}
