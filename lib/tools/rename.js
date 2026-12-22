// rename_symbol: a function, variable, class or property gets a new name in every file that uses it, in one step. The
// language server (lib/lsp.js) says which places mean this symbol, so a name that is only written the same stays. Files
// are changed all together or not at all, and undo_changes puts them back.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { renameEdits } from '../lsp.js';
import { countHits } from '../searchfiles.js';
import { decodeText, encodeLike } from '../textfile.js';

const MAX_FILES = 400;
const OPEN_FIRST = 60; // files that write the name, shown to the language server before it answers
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = /[\p{L}\p{N}_$]/u;

// The text with the edits made, from the last to the first so the places before keep their numbers. Every place must
// still hold the old name: a file that changed since the language server read it is not touched.
export function applyEdits(text, edits, name) {
  const starts = [0]; for (let i = 0; i < text.length; i++) { if (text[i] === '\r' && text[i + 1] === '\n') i++; else if (text[i] !== '\n' && text[i] !== '\r') continue; starts.push(i + 1); }
  const at = (p) => (p.line >= starts.length ? text.length : Math.min(text.length, starts[p.line] + p.character));
  const list = edits.map((e) => ({ from: at(e.start), to: at(e.end), text: e.text })).sort((a, b) => a.from - b.from || a.to - b.to);
  let out = ''; let last = 0; let n = 0; let line = 0;
  for (const e of list) {
    if (e.from < last) { if (e.from === list[n - 1]?.from && e.to === list[n - 1]?.to) { n++; continue; } throw new Error('the changes overlap'); }
    let a = e.from; let b = e.to; while (a > 0 && word.test(text[a - 1])) a--; while (b < text.length && word.test(text[b])) b++;
    if (!text.slice(a, b).includes(name)) throw new Error('it changed since the language server read it');
    out += text.slice(last, e.from) + e.text; last = e.to; n++; line ||= starts.filter((s) => s <= e.from).length;
  }
  return { text: out + text.slice(last), count: list.length, line };
}

// dataDir, lspSettings(), rgPath(): where the language servers and ripgrep are. The rest: the checkpoint and memory
// functions every editing tool uses (server.js).
export function createRename({ dataDir, lspSettings, rgPath, resolveIn, beforeChange, afterChange, observe, observedInfo, makeFileChange, withFileLocks }) {
  async function rename_symbol(args = {}, ws, ctx) {
    if (!ws) throw new Error('rename_symbol needs a working folder.');
    const to = String(args.new_name ?? '').trim(); const p = String(args.path ?? '').trim();
    if (!p) throw new Error('path is required: a file that uses the symbol.');
    if (!to) throw new Error('new_name is required.');
    if (!/^[\p{L}_$#@][\p{L}\p{N}_$]*[?!]?$/u.test(to)) throw new Error(`"${to}" is not a name: letters, digits, _ and $ only, and not a digit first.`);
    if (!args.symbol && !args.line) throw new Error('Give symbol (the name as it is written now), or line and column.');
    const root = resolveIn(ws, '.'); const file = resolveIn(ws, p); const st = await fsp.stat(file).catch(() => null);
    if (!st?.isFile()) throw new Error(`${p} is not a file. find_files finds it by name.`);
    const rel = (f) => path.relative(root, f).split(path.sep).join('/');
    const hits = (name) => countHits(root, { pattern: `(^|[^\\w$])${quoted(name)}($|[^\\w$])`, case_sensitive: true }, { rg: rgPath() }).catch(() => new Map());
    let plan;
    try { plan = await renameEdits(dataDir, root, { ...args, path: file, new_name: to }, { settingsLsp: lspSettings(), mentions: async (name) => [...(await hits(name)).keys()].slice(0, OPEN_FIRST).map((f) => path.join(root, f)) }); } catch (e) {
      if (/language server|npm|not installed/i.test(e.message)) throw new Error(`${e.message}\nWithout it: search_files for the name, then change each file with multi_edit (replace_all).`);
      throw new Error(`The name was not changed: ${e.message}`);
    }
    const { name, files } = plan;
    if (name === to) throw new Error(`It is called ${to} already.`);
    if (!files.size) throw new Error(`The language server found nothing to rename at ${name} (a keyword, or a name from outside the project). Nothing was changed.`);
    const away = [...files.keys()].filter((f) => { const r = rel(f); return !r || r.startsWith('..') || path.isAbsolute(r) || /(^|\/)(node_modules|\.git)\//.test(r); });
    if (away.length) throw new Error(`${name} is also written outside this project (${away.slice(0, 3).map((f) => rel(f) || f).join(', ')}), so it is not yours to rename. Nothing was changed.`);
    if (files.size > MAX_FILES) throw new Error(`${name} is used in ${files.size} files, more than ${MAX_FILES}. Nothing was changed.`);
    return withFileLocks([...files.keys()], async () => {
      const steps = [];
      for (const [f, edits] of files) {
        const old = decodeText(await fsp.readFile(f)); if (!old) throw new Error(`${rel(f)} can't be read as text. Nothing was changed.`);
        try { const r = applyEdits(old.text, edits, name); steps.push({ f, old, ...r }); } catch (e) { throw new Error(`${rel(f)}: ${e.message}. Nothing was changed; call rename_symbol again.`); }
      }
      const done = []; const changes = [];
      try {
        for (const s of steps) { await beforeChange(ctx, s.f); done.push(s); await fsp.writeFile(s.f, encodeLike(s.text, s.old)); await afterChange(ctx, s.f); }
      } catch (e) {
        for (const s of done) await fsp.writeFile(s.f, encodeLike(s.old.text, s.old)).catch(() => {});
        throw new Error(`Nothing was changed: ${rel(steps[done.length - 1]?.f || file)} could not be saved (${e.message}).`);
      }
      for (const s of steps) { if (observedInfo(ctx?.sessionId, s.f)) observe(ctx?.sessionId, s.f, s.text); changes.push(makeFileChange(s.f, ws, 'modified', s.old.text, s.text, `${name} → ${to}`)); }
      const places = steps.reduce((a, s) => a + s.count, 0); const left = await hits(name);
      const still = [...left].slice(0, 12).map(([f, n]) => `${f} (${n})`).join(', ');
      return {
        text: `Renamed ${name} to ${to}: ${plural(places, 'place')} in ${plural(steps.length, 'file')}.\n${steps.slice(0, 60).map((s) => `${rel(s.f)}: ${s.count}, first at line ${s.line}`).join('\n')}${steps.length > 60 ? `\n…and ${steps.length - 60} more files` : ''}`
          + (still ? `\n${name} is still written in ${still}${left.size > 12 ? `, and ${left.size - 12} more files` : ''}: other things with the same name, or text, comments and settings the language server does not follow. Look at them (search_files) and change the ones that mean this symbol.` : ''),
        meta: { fileChanges: changes.slice(0, 60) },
      };
    }, ctx);
  }
  return { rename_symbol };
}
