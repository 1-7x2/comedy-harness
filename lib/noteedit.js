// note_edit (roadmap item T71): correct a note, change one of its properties, rename it, move it or delete it. Before, the AI could make
// a note in Obsidian and add to it, but not take out a typo. Links to a renamed or moved note follow, as Obsidian does it; a deleted one goes
// into the vault's own trash (.trash, where Obsidian finds it, too); undo_changes takes each of them back.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { PRIVATE_DIR, cleanFolder, inVault, linkTarget, listNotes, safeName, splitFrontmatter } from './obsidian.js';

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase(); const noExt = (rel) => rel.replace(/\.md$/i, ''); const many = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const yaml = (v) => { const s = String(v); return typeof v === 'number' || typeof v === 'boolean' || /^(?:true|false|-?\d+(?:\.\d+)?|\d{4}-\d\d-\d\d(?:T[\d:]+)?)$/.test(s) ? s : /^[\p{L}\p{N}][\p{L}\p{N} _./-]*$/u.test(s) && !/^(?:yes|no|null|on|off)$/i.test(s) ? s : JSON.stringify(s); };

// The note's text with one property set (value: a text, a number, yes or no, or a list), or taken away (null). Everything else stays as it was written.
export function withProperty(text, name, value) {
  const fm = splitFrontmatter(text); const nl = /\r\n/.test(fm.raw || text) ? '\r\n' : '\n'; const gone = value === null || value === undefined || value === ''; const lines = gone ? [] : Array.isArray(value) ? [`${name}:`, ...value.map((v) => `  - ${yaml(v)}`)] : [`${name}: ${yaml(value)}`];
  if (!fm.raw) return gone ? text : `---${nl}${lines.join(nl)}${nl}---${nl}${nl}${text.replace(/^\ufeff/, '')}`;
  const all = fm.raw.replace(/^\ufeff/, '').split(/\r?\n/); const close = all.findIndex((l, i) => i && /^---[ \t]*$/.test(l)); const body = all.slice(1, close); const at = body.findIndex((l) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`, 'i').test(l));
  if (at < 0) { if (gone) return text; body.push(...lines); } else { let end = at + 1; while (end < body.length && /^(?:\s+|-\s)/.test(body[end])) end++; body.splice(at, end - at, ...lines); }
  return body.some((l) => l.trim()) ? `---${nl}${body.join(nl)}${nl}---${nl}${fm.body ? text.slice(text.indexOf(fm.raw) + fm.raw.length) : ''}` : fm.body.replace(/^(?:\r?\n)+/, '');
}

// Every link of a text that leads to `old`, written anew: [[Old]], [[Folder/Old#Part|shown]], ![[Old]] and [shown](Old.md). Code stays as it is.
// from: the folder of the note the text is in; now: { name, rel, target } after the change. -> { text, count }
export function relink(text, { old, notes, from = '', now, fromNow = from }) {
  let count = 0; const twins = notes.filter((n) => same(n.name, old.name)); const oldPath = noExt(old.rel);
  const isIt = (target) => { const t = target.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\.md$/i, ''); if (!t) return false; if (t.includes('/')) return same(t, oldPath) || (oldPath.toLowerCase().endsWith(`/${t.toLowerCase()}`) && twins.length === 1); return same(t, old.name) && (twins.length === 1 || same(old.folder, from)); };
  const linked = (t) => t.replace(/\[\[([^\]|#^\n]+?)((?:[#^][^\]|\n]*?)?)((?:\\?\|[^\]\n]*)?)\]\]/g, (all, target, part, shown) => { if (!isIt(target)) return all; count++; return `[[${target.includes('/') ? noExt(now.rel) : now.target}${part}${shown}]]`; })
    .replace(/(\]\()(<[^>\n]+>|[^)\s\n]+)(\))/g, (all, a, address, z) => { const raw = address.replace(/^<|>$/g, ''); const cut = raw.search(/#/); const file = cut < 0 ? raw : raw.slice(0, cut); if (!/\.md$/i.test(file) || /^[a-z][a-z0-9+.-]*:/i.test(file)) return all; let p; try { p = decodeURIComponent(file); } catch { return all; } const here = path.posix.normalize(path.posix.join(from, p)); const root = !same(here, old.rel) && same(path.posix.normalize(p.replace(/^\/+/, '')), old.rel); if (!same(here, old.rel) && !root) return all; count++; const to = root ? now.rel : path.posix.relative(fromNow || '.', now.rel); return `${a}${address.startsWith('<') ? `<${to}${cut < 0 ? '' : raw.slice(cut)}>` : encodeURI(to) + (cut < 0 ? '' : raw.slice(cut))}${z}`; });
  let fence = ''; const out = String(text).split('\n').map((line) => { const f = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]; if (fence) { if (f && f[0] === fence[0] && f.length >= fence.length && line.trim() === f) fence = ''; return line; } if (f) { fence = f; return line; } return line.split(/(`+[^`]*`+)/).map((part, i) => (i % 2 ? part : linked(part))).join(''); });
  return { text: out.join('\n'), count };
}

export function createNoteEdit({ vaultOf, resolveNote, write, before, after, card }) {
  // A note goes to another place: itself, its title when that was its name, and every link to it. -> how many links in how many notes
  async function relocate(ctx, info, hit, notes, rel) {
    const to = inVault(info.path, rel); const from = inVault(info.path, hit.rel); const name = noExt(rel.split('/').pop()); const folder = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''; const caseOnly = same(hit.rel, rel); if (!caseOnly && fs.existsSync(to)) throw new Error(`There is a note ${rel} already, and nothing is written over. Choose another name.`);
    const after2 = notes.map((n) => (n.rel === hit.rel ? { ...n, rel, name, folder } : n)); const me = after2.find((n) => n.rel === rel); const now = { name, rel, target: linkTarget(after2, me) }; const old = { name: hit.name, rel: hit.rel, folder: hit.rel.includes('/') ? hit.rel.slice(0, hit.rel.lastIndexOf('/')) : '' };
    await before(ctx, from); await before(ctx, to); await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.rename(from, to); let links = 0; const changed = [];
    try {
      const own = await fsp.readFile(to, 'utf8'); const mine = relink(own, { old, notes, from: old.folder, now, fromNow: folder }); let text = mine.text; if (!same(old.name, name) || old.name !== name) text = text.replace(/^((?:\ufeff?---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n)?\s*# )([^\r\n]+)/, (all, top, title) => (title.trim() === old.name ? top + name : all)); if (text !== own) await fsp.writeFile(to, text, 'utf8'); links += mine.count;
      for (const n of notes) { if (n.rel === hit.rel) continue; let t; try { t = await fsp.readFile(n.full, 'utf8'); } catch { continue; } const r = relink(t, { old, notes, from: n.folder, now }); if (r.count && r.text !== t) { await write(ctx, n.full, r.text); changed.push(n.rel); } links += r.text !== t ? r.count : 0; }
      for (const f of await canvases(info.path)) { const t = await fsp.readFile(f, 'utf8').catch(() => ''); const r = t.split(JSON.stringify(hit.rel)).join(JSON.stringify(rel)); if (r !== t) { await write(ctx, f, r); changed.push(path.relative(info.path, f).split(path.sep).join('/')); } }
    } finally { await after(ctx, from); await after(ctx, to); }
    return { to, name, links, changed };
  }
  async function canvases(root, dir = root, out = []) { for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) { if (out.length > 500 || e.name.startsWith('.') || PRIVATE_DIR.test(e.name) || e.name === 'node_modules') continue; const f = path.join(dir, e.name); if (e.isDirectory()) await canvases(root, f, out); else if (/\.canvas$/i.test(e.name)) out.push(f); } return out; }
  const followed = (r) => (r.changed.length ? ` ${many(r.links, 'link')} to it ${r.links === 1 ? 'follows' : 'follow'}, in ${r.changed.slice(0, 6).join(', ')}${r.changed.length > 6 ? ` and ${r.changed.length - 6} more` : ''}.` : '');

  return async function note_edit(args = {}, ws, ctx) {
    const info = await vaultOf(ws); const given = String(args.action || '').toLowerCase().replace(/^(?:edit|replace|correct|fix|update)$/, 'change').replace(/^(?:set|set_property|properties|frontmatter)$/, 'property').replace(/^(?:remove|trash)$/, 'delete');
    const action = given || (args.property ? 'property' : args.old_text || args.old_string ? 'change' : args.folder !== undefined ? 'move' : args.to || args.new_name ? 'rename' : ''); const { hit, notes } = await resolveNote(info, args.note ?? args.title ?? args.name); const full = inVault(info.path, hit.rel);
    if (action === 'change') {
      const a = String(args.old_text ?? args.old_string ?? args.find ?? ''); const b = String(args.new_text ?? args.new_string ?? args.replace ?? args.content ?? ''); if (!a) throw new Error('old_text is required: the words in the note as they stand there (note_read shows them).'); if (a === b) throw new Error('old_text and new_text are the same.'); const t = await fsp.readFile(full, 'utf8'); const crlf = /\r\n/.test(t); const fit = (s) => (crlf ? s.replace(/\r?\n/g, '\r\n') : s.replace(/\r\n/g, '\n')); const n = t.split(fit(a)).length - 1;
      if (!n) { const low = t.toLowerCase().indexOf(a.toLowerCase().trim()); throw new Error(`"${a.slice(0, 120)}" is not in ${hit.rel}.${low >= 0 ? ` It stands there as "${t.slice(low, low + a.trim().length)}".` : ' note_read shows what is in it.'} Nothing was changed.`); } if (n > 1 && !(args.all === true || args.all === 'true' || args.replace_all === true)) throw new Error(`"${a.slice(0, 120)}" is in ${hit.rel} ${n} times. Give more of the words around it, or all: true for every place. Nothing was changed.`);
      await write(ctx, full, t.split(fit(a)).join(fit(b))); return { text: `Changed ${n === 1 ? 'one place' : `${n} places`} in ${hit.rel} in vault "${info.name}".`, meta: { studio: card(info, full, { action: 'changed' }) } };
    }
    if (action === 'property') {
      const name = String(args.property || '').trim().replace(/:$/, ''); if (!/^[\p{L}_][\p{L}\p{N}_ -]{0,60}$/u.test(name)) throw new Error('property is required: its name, like status or tags.'); let v = args.value; if (typeof v === 'string' && /^\s*\[[\s\S]*\]\s*$/.test(v)) { try { v = JSON.parse(v); } catch { v = v.trim().slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean); } } if (/^tags?$/i.test(name) && v != null && v !== '') v = [v].flat().flatMap((x) => String(x).split(/[,\s]+/)).map((x) => x.replace(/^#/, '')).filter(Boolean); if (v && typeof v === 'object' && !Array.isArray(v)) throw new Error('value is a text, a number, true or false, or a list.');
      const t = await fsp.readFile(full, 'utf8'); const next = withProperty(t, name, v); const gone = v === undefined || v === null || v === ''; if (next === t) return { text: gone ? `${hit.rel} has no property "${name}", so nothing was changed.` : `"${name}" is that already in ${hit.rel}.` }; await write(ctx, full, next); return { text: `${gone ? `Property "${name}" taken out of` : `Property "${name}" set to ${JSON.stringify(v)} in`} ${hit.rel} in vault "${info.name}".`, meta: { studio: card(info, full, { action: 'changed' }) } };
    }
    if (action === 'rename' || action === 'move') {
      const wish = String(args.to ?? args.new_name ?? args.new_title ?? '').trim(); const asFolder = args.folder ?? (action === 'move' && wish ? wish : undefined); if (!wish && asFolder === undefined) throw new Error('to is required: the new name, or with action move the folder.'); const folder = asFolder !== undefined ? cleanFolder(info.path, asFolder).split(path.sep).join('/') : wish.includes('/') ? cleanFolder(info.path, wish.slice(0, wish.lastIndexOf('/'))).split(path.sep).join('/') : hit.rel.includes('/') ? hit.rel.slice(0, hit.rel.lastIndexOf('/')) : '';
      const name = action === 'rename' || (wish && args.folder !== undefined) ? safeName(wish.split('/').pop().replace(/\.md$/i, '')) : hit.name; const known = (await listNotes(info.path)).folders.find((f) => same(f.rel, folder)); const rel = [known ? known.rel : folder, `${name}.md`].filter(Boolean).join('/'); if (rel === hit.rel) return { text: `${hit.rel} is called that already.` };
      const r = await relocate(ctx, info, hit, notes, rel); return { text: `${action === 'move' ? 'Moved' : 'Renamed'} ${hit.rel} to ${rel} in vault "${info.name}".${followed(r)}`, meta: { studio: card(info, r.to, { action: action === 'move' ? 'moved' : 'renamed', other: hit.rel, links: [] }) } };
    }
    if (action === 'delete') {
      const old = { name: hit.name, rel: hit.rel, folder: hit.folder || '' }; let left = 0; for (const n of notes) { if (n.rel === hit.rel) continue; const t = await fsp.readFile(n.full, 'utf8').catch(() => ''); if (relink(t, { old, notes, from: n.folder, now: { name: hit.name, rel: hit.rel, target: hit.name } }).count) left++; }
      let to = path.join(info.path, '.trash', ...hit.rel.split('/')); for (let n = 2; fs.existsSync(to); n++) to = path.join(info.path, '.trash', ...noExt(hit.rel).split('/')).concat(` ${n}.md`); await before(ctx, full); await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.rename(full, to); await after(ctx, full);
      return { text: `Deleted ${hit.rel} from vault "${info.name}". It is in the vault's trash (.trash), and undo_changes puts it back.${left ? ` ${many(left, 'note')} still ${left === 1 ? 'links' : 'link'} to it.` : ''}`, meta: { studio: { kind: 'note', action: 'deleted', vault: info.path, vaultName: info.name, rel: hit.rel, title: hit.name, path: to } } };
    }
    throw new Error('action is required: change (old_text, new_text), property (property, value), rename (to), move (folder) or delete.');
  };
}
