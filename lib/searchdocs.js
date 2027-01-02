// search_files inside PDF, Word, Excel, PowerPoint and LibreOffice files (roadmap item T72). "Which of my documents is about the warranty?"
// found nothing before: they were skipped as no text. A hit says its page, slide or sheet, which read_file then takes. What was read
// out of a document is remembered (<data>/doc-text, until the file changes), so the second search is fast.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { DOC_TYPES, extractParts } from './extract.js';
import { walkNames } from './findfiles.js';

const MOST = 3000; const BIG = 60e6; const ROOM = 150e6; // documents one search looks at; a bigger file is left out; how much remembered text stays
const ONE = 25_000; const ALL = 20_000; // the longest one document may take; how long one search reads new ones
const slash = (p) => String(p).replace(/\\/g, '/');

// ---- the texts that are remembered
let dir = ''; let used = -1; export const configureDocs = (dataDir) => { dir = dataDir ? path.join(dataDir, 'doc-text') : ''; used = -1; };
const keyOf = (file, st) => crypto.createHash('sha1').update(`${process.platform === 'win32' ? file.toLowerCase() : file}\n${Math.round(st.mtimeMs)}\n${st.size}`).digest('hex');
async function recall(key) { if (!dir) return null; try { const d = JSON.parse(await fsp.readFile(path.join(dir, `${key}.json`), 'utf8')); return Array.isArray(d.parts) ? d : null; } catch { return null; } }
async function keep(key, d) {
  if (!dir) return; const text = JSON.stringify(d); const half = path.join(dir, `${key}.${process.pid}.tmp`);
  try { await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(half, text, { mode: 0o600 }); await fsp.rename(half, path.join(dir, `${key}.json`)); } catch { await fsp.rm(half, { force: true }).catch(() => {}); return; }
  const list = async () => (await Promise.all((await fsp.readdir(dir)).map(async (f) => { try { const s = await fsp.stat(path.join(dir, f)); return { f, size: s.size, at: s.mtimeMs }; } catch { return null; } }))).filter(Boolean);
  if (used < 0) used = (await list().catch(() => [])).reduce((n, x) => n + x.size, 0); else used += text.length; if (used <= ROOM) return;
  for (const x of (await list().catch(() => [])).sort((a, b) => a.at - b.at)) { if (used <= ROOM * 0.8) break; await fsp.rm(path.join(dir, x.f), { force: true }).catch(() => {}); used -= x.size; }
}

// ---- reading one, beside the app: on a thread, and here when there is none (a packaged app that can't load the file)
let helper = null; let noThread = false; let Worker = null; // (loaded when it is needed: a phone has no threads, and its app is one file with everything this one imports)
async function thread() {
  if (helper || noThread) return helper; Worker ||= (await import('node:worker_threads').catch(() => null))?.Worker; if (helper) return helper; if (!Worker) { noThread = true; return null; } let w; try { w = new Worker(new URL('./docworker.js', import.meta.url)); } catch { noThread = true; return null; }
  const waiting = new Map(); const me = { waiting, ready: false, ask: (file, name) => new Promise((done) => { const id = crypto.randomUUID(); const late = setTimeout(() => { done({ error: 'it took too long' }); end(); }, ONE); waiting.set(id, (r) => { clearTimeout(late); done(r); }); w.ref(); w.postMessage({ id, file, name }); }), rest: () => { if (!waiting.size) w.unref(); } };
  const end = (e) => { if (helper === me) helper = null; if (e && !me.ready) noThread = true; for (const f of waiting.values()) f({ again: !me.ready, error: 'it could not be read' }); waiting.clear(); w.terminate().catch(() => {}); };
  w.on('message', (m) => { if (m === 'ready') { me.ready = true; return; } const f = waiting.get(m.id); waiting.delete(m.id); f?.(m); me.rest(); }); w.on('error', (e) => end(e)); w.on('exit', () => end()); w.unref(); helper = me; return me;
}
async function readOne(file, name) {
  const t = await thread(); const r = t ? await t.ask(file, name) : { again: true }; if (!r.again) return r;
  await new Promise((go) => { setImmediate(go); }); try { const d = await extractParts(name, await fsp.readFile(file)); return { unit: d.unit || '', parts: d.parts.map((p) => ({ name: p.name || '', text: p.text || '' })) }; } catch (e) { return { error: String(e?.message || e).slice(0, 200) }; }
}

// The documents in a folder. ripgrep lists them in no time and leaves out what the search leaves out.
const byRipgrep = (bin, root, globs) => new Promise((resolve) => {
  const child = spawn(bin, ['--files', '--no-require-git', '--no-ignore-parent', ...DOC_TYPES.flatMap((t) => ['--iglob', `*.${t}`]), ...globs, '.'], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); let out = ''; const late = setTimeout(() => child.kill(), 8000);
  child.stdout.setEncoding('utf8').on('data', (d) => { out += d; }); child.on('error', () => { clearTimeout(late); resolve(null); }); child.on('close', (code) => { clearTimeout(late); resolve(code > 1 ? null : out.split(/\r?\n/).filter(Boolean).map((p) => slash(p).replace(/^\.\//, ''))); });
});
export async function documentsIn(root, { rg = '', skip = [], want = () => true } = {}) {
  const list = (rg && await byRipgrep(rg, root, skip.flatMap((d) => ['--glob', `!${d}/`])).catch(() => null)) || (await walkNames(root, `*.{${DOC_TYPES.join(',')}}`)).hits.map((x) => slash(x.rel)); return list.filter((rel) => want(rel) && !/(?:^|\/)~\$/.test(rel)); // ("~$report.docx": Word's own note that it is open)
}

const near = (line, m) => { const l = line.replace(/\s+/g, ' ').trim(); if (l.length <= 220) return l; const at = Math.max(0, l.indexOf(m.replace(/\s+/g, ' ').trim())); const from = Math.max(0, at - 80); return `${from ? '…' : ''}${l.slice(from, from + 200)}${from + 200 < l.length ? '…' : ''}`; };
// files: [{ rel, full }]. re: the pattern. hit(rel, place, text) -> false when there are enough. -> what there is to say about it
export async function searchDocuments(files, re, { hit, ms = ALL, now = Date.now } = {}) {
  const began = now(); let looked = 0; let waiting = 0; let enough = false; const scans = []; const failed = []; const jobs = [];
  for (const f of files.slice(0, MOST)) { let st; try { st = await fsp.stat(f.full); } catch { continue; } if (st.size > BIG) { failed.push(`${f.rel} (too big)`); continue; } jobs.push({ ...f, st, key: keyOf(f.full, st) }); }
  for (const j of jobs) {
    if (enough) break; let d = await recall(j.key);
    if (!d) { if (now() - began > ms) { waiting++; continue; } d = await readOne(j.full, path.basename(j.full)); if (/No extractable text/i.test(d.error || '')) d = { unit: 'page', parts: [] }; /* a scan */ if (d.error) { failed.push(`${j.rel} (${d.error})`); continue; } d = { unit: d.unit, parts: d.parts }; await keep(j.key, d); }
    looked++; if (!d.parts.some((p) => p.text.trim())) { if (/\.pdf$/i.test(j.rel)) scans.push(j.rel); continue; }
    d.parts.forEach((p, i) => { if (enough) return; const place = d.unit === 'sheet' ? `sheet ${/[\s:]/.test(p.name) ? `"${p.name}"` : p.name || i + 1}` : d.unit ? `${d.unit} ${i + 1}` : 'text'; for (const line of p.text.split(/\r?\n/)) { re.lastIndex = 0; const m = re.exec(line); if (m?.[0] && hit(j.rel, place, near(line, m[0])) === false) { enough = true; return; } } });
  }
  const say = (l, n = 4) => `${l.slice(0, n).join(', ')}${l.length > n ? ` and ${l.length - n} more` : ''}`; const s = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
  return { looked, note: jobs.length || failed.length ? [`Looked inside ${s(looked, 'document')} (PDF, Word, Excel, PowerPoint), too${looked ? ': read_file reads one, with pages or sheet' : ''}.`, waiting ? `${s(waiting, 'more document')} ${waiting === 1 ? 'was' : 'were'} not read yet: search once more, what was read is remembered.` : '', files.length > MOST ? `Only the first ${MOST.toLocaleString('en-US')} documents.` : '', scans.length ? `No text in ${say(scans)}: scanned pages, which read_file reads as pictures.` : '', failed.length ? `Not read: ${say(failed)}.` : ''].filter(Boolean).join(' ') : '' };
}
export function stopDocThread() { helper = null; }
