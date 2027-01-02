// zip_files: what is in a ZIP, taking files out of it, and making one (roadmap item T73). Before, the AI wrote a command for it, a
// different one on every system. lib/ziparchive.js does the work, as for Export All: as a stream, so the size doesn't matter, and no name
// in a ZIP leads out of the folder it goes into. Nothing is written over, and undo_changes takes back what was made.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createZipWriter, openZip } from '../ziparchive.js';
import { safeRel, walk } from '../everything.js';

const KEEP = 2000; const MOST = 50_000; const SPARE = 300e6; // files undo remembers one by one; files one call takes out; room left on the disk
const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1000 ? `${Math.round(n / 1000)} KB` : `${n} bytes`);
const many = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`; const first = (l, n = 8) => `${l.slice(0, n).join(', ')}${l.length > n ? ` and ${(l.length - n).toLocaleString('en-US')} more` : ''}`;
const SKIPPED = new Set(['node_modules', '.git']); const SECRET = /(?:^|[\\/])(?:\.env(?:\.(?!example|sample|template)[\w-]+)?|id_(?:rsa|ed25519|ecdsa)|.*\.(?:pem|pfx|p12|key|kdbx))$/i;
const listOf = (v) => { let x = v; if (typeof x === 'string' && /^\s*\[/.test(x)) { try { x = JSON.parse(x); } catch { /* one name */ } } return (Array.isArray(x) ? x : typeof x === 'string' && x.includes('\n') ? x.split('\n') : [x]).map((s) => String(s ?? '').trim()).filter(Boolean); };
const stat = (f) => fsp.stat(f).catch(() => null);
// "*.jpg", "docs/", "a/b.txt", "readme": which entries are meant
function picker(names) {
  const res = names.map((n) => { const s = n.replace(/\\/g, '/').replace(/^\.?\//, ''); const glob = s.split(/(\*\*|\*|\?)/).map((p) => (p === '**' ? '.*' : p === '*' ? '[^/]*' : p === '?' ? '[^/]' : p.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join(''); return new RegExp(`^(?:.*/)?${glob.replace(/\/$/, '')}(?:/.*)?$`, 'i'); });
  return (name) => !res.length || res.some((r) => r.test(name.replace(/\/$/, '')));
}

export function createZipFiles({ resolveIn, beforeChange, afterChange, markCreated, register = () => {}, createdFolder = async () => {}, withFileLocks = (f, run) => run(), allowed = () => '', freeSpace = async (d) => { try { const s = await fsp.statfs(d); return s.bavail * s.bsize; } catch { return Infinity; } } }) {
  const shown = (ws, f) => { const r = ws ? path.relative(resolveIn(ws, '.'), f) : ''; return r && !r.startsWith('..') && !path.isAbsolute(r) ? r.split(path.sep).join('/') : f; };
  async function open(ws, p) {
    if (!p) throw new Error('path is required: the ZIP file.'); const file = resolveIn(ws, p); const st = await stat(file); if (!st) throw new Error(`${p} is not there. find_files finds it by name (*.zip). For a ZIP on the web, save it first with download_file.`); if (st.isDirectory()) throw new Error(`${p} is a folder. To make a ZIP of it: action create, files: ["${p}"], path: the new .zip.`);
    try { return { file, st, zip: await openZip(file) }; } catch (e) { if (e.code !== 'notzip') throw e; throw new Error(`${p} is no ZIP file.${/\.(tar|t?gz|tgz|bz2|xz|zst)$/i.test(p) ? ` This kind opens with a command: tar -xf "${path.basename(p)}"` : /\.(7z|rar)$/i.test(p) ? ' .7z and .rar need 7-Zip, or another program of the user.' : ''}`); }
  }
  // The folders that have to be made: undo takes the empty ones away again
  async function room(ctx, dir, all = []) { const made = []; for (let d = dir; !fs.existsSync(d); d = path.dirname(d)) made.push(d); await fsp.mkdir(dir, { recursive: true }); all.push(...made.reverse()); for (const d of made) await createdFolder(ctx, d); }

  async function list(args, ws) {
    const { st, zip } = await open(ws, String(args.path || '').trim()); await zip.close(); const names = listOf(args.files); const pick = picker(names); const all = zip.entries.filter((e) => !e.dir); const got = all.filter((e) => pick(e.name)); const tops = new Map(); for (const e of all) { const t = e.name.includes('/') ? `${e.name.split('/')[0]}/` : ''; tops.set(t, (tops.get(t) || 0) + 1); }
    const head = `${args.path}: ${many(all.length, 'file')}, ${size(all.reduce((n, e) => n + e.size, 0))} (packed ${size(st.size)})${all.some((e) => e.flags & 1) ? ', locked with a password' : ''}${names.length ? `; ${many(got.length, 'file')} named ${names.join(', ')}` : ''}`; const rows = got.slice(0, 200).map((e) => `${size(e.size).padStart(10)}  ${e.name}`);
    return `${head}${rows.length ? `\n${rows.join('\n')}` : ''}${got.length > 200 ? `\n…and ${many(got.length - 200, 'more file')}. Folders at the top: ${first([...tops].filter(([t]) => t).map(([t, n]) => `${t} (${n})`), 30)}. files narrows the list, like "docs/" or "*.txt".` : ''}`;
  }

  async function extract(args, ws, ctx) {
    const p = String(args.path || '').trim(); const { file, zip } = await open(ws, p);
    try {
      const names = listOf(args.files); const pick = picker(names); const all = zip.entries.filter((e) => !e.dir); const got = all.filter((e) => pick(e.name)); if (!got.length) throw new Error(all.length ? `Nothing in ${p} is named ${names.join(', ')}. action list shows what is in it.` : `${p} is empty.`);
      if (got.length > MOST) throw new Error(`${p} holds ${many(got.length, 'file')}, more than one call takes out. Take a part of it with files, like "docs/".`); const need = got.reduce((n, e) => n + e.size, 0);
      // Where to: a folder named after the ZIP, or beside it when everything in it is in one folder already
      const top = new Set(all.map((e) => (e.name.includes('/') ? e.name.split('/')[0] : ''))); const one = top.size === 1 && ![...top].includes('') ? [...top][0] : ''; const beside = path.dirname(file); const wish = String(args.to ?? args.folder ?? '').trim();
      const to = wish ? resolveIn(ws, wish) : one && safeRel(one) && !fs.existsSync(path.join(beside, one)) ? beside : path.join(beside, path.basename(file).replace(/\.[^.]+$/, '') || 'unpacked'); const st = await stat(to); if (st && !st.isDirectory()) throw new Error(`${shown(ws, to)} is a file, not a folder.`);
      const jobs = []; const odd = []; for (const e of got) { const rel = safeRel(e.name); if (rel) jobs.push({ e, dest: path.join(to, rel) }); else odd.push(e.name); } if (!jobs.length) throw new Error(`Every name in ${p} leads out of the folder it would go into, so nothing was taken out. Don't trust this file.`);
      const there = jobs.filter((j) => fs.existsSync(j.dest)); if (there.length) throw new Error(`Nothing is written over, and ${there.length.toLocaleString('en-US')} of these files ${there.length === 1 ? 'is' : 'are'} in ${shown(ws, to)} already: ${first(there.map((j) => j.e.name), 5)}. Choose another folder with to.`);
      const twice = new Set(); for (const j of jobs) { const k = j.dest.toLowerCase(); if (twice.has(k)) throw new Error(`${p} holds ${j.e.name} twice, so it can't be taken out whole. Take a part of it with files.`); twice.add(k); const why = allowed(ws, j.dest, 'edit_file'); if (why) throw new Error(why); }
      let near = to; while (!fs.existsSync(near) && path.dirname(near) !== near) near = path.dirname(near); const free = await freeSpace(near); if (need + SPARE > free) throw new Error(`It needs ${size(need)}, and ${size(Math.max(0, free))} are free on that disk. Nothing was taken out.`);
      const undo = jobs.length <= KEEP; const done = []; const folders = []; await room(ctx, to, folders);
      try { for (const j of jobs) { if (ctx?.signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' }); const dir = path.dirname(j.dest); if (!fs.existsSync(dir)) await room(ctx, dir, folders); if (undo) await beforeChange(ctx, j.dest); await zip.extract(j.e, j.dest); done.push(j.dest); if (undo) await afterChange(ctx, j.dest); markCreated(ctx?.sessionId, j.dest); } } catch (e) { // (half of it is worse than nothing)
        for (const f of done) await fsp.rm(f, { force: true }).catch(() => {}); for (const d of folders.reverse()) await fsp.rmdir(d).catch(() => {}); if (e?.name === 'AbortError') throw e; throw new Error(`${e.message}${/[.!?]$/.test(e.message) ? '' : '.'} Nothing was taken out.`);
      }
      const tops2 = [...new Set(jobs.map((j) => j.e.name.split('/')[0] + (j.e.name.includes('/') ? '/' : '')))]; const programs = jobs.filter((j) => /\.(exe|msi|bat|cmd|ps1|scr|vbs|jar|sh|command|app|dmg|pkg)$/i.test(j.e.name)).map((j) => j.e.name);
      return `Unpacked ${many(jobs.length, 'file')} (${size(need)}) into ${shown(ws, to) || to}: ${first(tops2, 12)}.${odd.length ? ` Left out, because their names lead out of the folder: ${first(odd, 4)}.` : ''}${programs.length ? ` There ${programs.length === 1 ? 'is a program' : 'are programs'} in it (${first(programs, 4)}): don't run one unless the user asks for it.` : ''}${undo ? '' : ` More than ${KEEP.toLocaleString('en-US')} files: undo_changes can't take them back one by one.`}`;
    } finally { await zip.close(); }
  }

  async function create(args, ws, ctx) {
    let p = String(args.path || '').trim(); const names = listOf(args.files ?? args.sources ?? args.source); if (!names.length) throw new Error('files is required: the files and folders that go into the ZIP.'); if (!p) p = `${path.basename(resolveIn(ws, names[0]).replace(/[\\/]+$/, '')).replace(/\.[^.]+$/, '') || 'archive'}.zip`; if (!/\.[a-z0-9]{2,5}$/i.test(p)) p += '.zip';
    const file = resolveIn(ws, p); if (fs.existsSync(file)) throw new Error(`${shown(ws, file)} is already there, and nothing is written over. Choose another name.`); const base = resolveIn(ws, '.'); const items = new Map(); const left = new Set(); const refused = [];
    for (const n of names) {
      const full = resolveIn(ws, n).replace(/[\\/]+$/, ''); const st = await stat(full); if (!st) throw new Error(`${n} is not there.${/[*?]/.test(n) ? ' Name files and folders, without wildcards.' : ' find_files finds it by name.'}`);
      const rel = path.relative(base, full); const at = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : path.basename(full); const prefix = full === base || !rel ? '' : names.length === 1 ? `${path.basename(full)}` : at;
      const got = st.isDirectory() ? await walk(full, (r, name, dir) => { const no = (dir && SKIPPED.has(name)) || path.join(full, r) === file; if (no && dir) left.add(name); return no; }) : [{ rel: '', full, size: st.size }];
      for (const f of got) { const name = [prefix, f.rel].filter(Boolean).join('/') || path.basename(f.full); const why = allowed(ws, f.full, 'read_file'); if (why) { refused.push(name); continue; } if (!items.has(name)) items.set(name, f); }
    }
    if (!items.size) throw new Error(refused.length ? `A permission rule forbids reading ${first(refused, 4)}, and nothing else is in there.` : 'There are no files in there.'); const total = [...items.values()].reduce((n, f) => n + f.size, 0); await room(ctx, path.dirname(file)); const free = await freeSpace(path.dirname(file)); if (total + SPARE > free) throw new Error(`There are ${size(total)} to pack, and ${size(Math.max(0, free))} are free on that disk.`);
    return withFileLocks([file], async () => {
      await beforeChange(ctx, file); const half = `${file}.${process.pid}.part`; const out = fs.createWriteStream(half, { flags: 'wx' }); const gone = [];
      try { const z = createZipWriter(out); for (const [name, f] of items) { if (ctx?.signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' }); try { await z.add({ name, file: f.full }); } catch (e) { if (e.code !== 'unread') throw e; gone.push(name); } } await z.end(); await fsp.rename(half, file); } catch (e) { out.destroy(); await new Promise((r) => { if (out.closed) r(); else out.once('close', r); }); await fsp.rm(half, { force: true }).catch(() => {}); throw e; }
      await afterChange(ctx, file); markCreated(ctx?.sessionId, file); register(file); const packed = (await stat(file))?.size || 0; const secret = [...items.keys()].filter((n) => SECRET.test(n));
      return { text: `ZIP made: ${file}\n${many(items.size - gone.length, 'file')}, ${size(total)}, packed ${size(packed)}.${left.size ? ` Left out: ${[...left].sort().join(' and ')} (name them in files to take them along).` : ''}${refused.length ? ` Not taken, a permission rule forbids reading them: ${first(refused, 4)}.` : ''}${gone.length ? ` Could not be read: ${first(gone, 4)}.` : ''}${secret.length ? ` It holds ${first(secret, 4)}, which usually ${secret.length === 1 ? 'has' : 'have'} passwords in ${secret.length === 1 ? 'it' : 'them'}: tell the user before they share it.` : ''}`, meta: { presentedFiles: [{ path: file, name: path.basename(file), exists: true, size: packed }] } };
    });
  }
  return {
    async zip_files(args = {}, ws, ctx) {
      const given = String(args.action || '').toLowerCase().replace(/^(?:unzip|unpack|decompress)$/, 'extract').replace(/^(?:zip|pack|compress|make)$/, 'create').replace(/^(?:show|info|read)$/, 'list'); const action = given || (args.to ? 'extract' : args.files && !fs.existsSync(resolveIn(ws, String(args.path || ''))) ? 'create' : 'list');
      if (action === 'list') return list(args, ws); if (action === 'extract') return extract(args, ws, ctx); if (action === 'create') return create(args, ws, ctx); throw new Error('action must be list, extract or create');
    },
  };
}
