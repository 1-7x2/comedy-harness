// The process read_database's questions run in (lib/tools/database.js): a slow one is ended by ending this. What to do
// comes as one argument (base64url JSON); the answer is one line of JSON.
import { DatabaseSync } from 'node:sqlite';

const d = JSON.parse(Buffer.from(process.argv[2], 'base64url').toString('utf8'));
const q = (n) => `"${String(n).replace(/"/g, '""')}"`;
function open(where) { const db = new DatabaseSync(where, { readOnly: true, timeout: 3000 }); db.prepare('select 1 from sqlite_master limit 1').all(); return db; }
function read() {
  // quiet: nobody has it open, so it can be read as a file that never changes, and no helper file appears next to it.
  let db; try { db = open(d.quiet ? new URL(`${d.url}?immutable=1`) : d.file); } catch (e) { if (!d.quiet) throw e; db = open(d.file); }
  const all = (sql) => { const s = db.prepare(sql); s.setReadBigInts(true); return s.all(); };
  if (d.sql) {
    const s = db.prepare(d.sql); s.setReadBigInts(true); const names = s.columns().map((c) => c.name); if (!names.length) throw new Error('NOT_A_QUESTION');
    s.setReturnArrays?.(true); const rows = []; let n = 0; let more = false;
    for (const r of s.iterate()) { if (n++ < d.offset) continue; if (rows.length >= d.limit) { more = true; break; } rows.push(Array.isArray(r) ? r : names.map((k) => r[k])); }
    return { names, rows, more };
  }
  const list = all("select name, type from sqlite_master where type in ('table','view') and name not like 'sqlite_%' order by type, name");
  const tables = list.slice(0, 200).map((t) => {
    const part = (fn, none) => { try { return fn(); } catch { return none; } }; // one broken view does not hide the others
    return {
      ...t, columns: part(() => all(`pragma table_xinfo(${q(t.name)})`).filter((c) => Number(c.hidden) !== 1).map((c) => ({ name: c.name, type: c.type, key: Number(c.pk) > 0 })), []),
      links: part(() => all(`pragma foreign_key_list(${q(t.name)})`).map((f) => `${f.from} -> ${f.table}${f.to ? `.${f.to}` : ''}`), []),
      count: t.type === 'table' ? part(() => Number(all(`select count(*) as n from (select 1 from ${q(t.name)} limit 1000001)`)[0].n), null) : null,
    };
  });
  return { tables, all: list.length };
}
// Big whole numbers and bytes have no place in JSON: the first go as text, of the second only how many.
const plain = (k, v) => (typeof v === 'bigint' ? (Number.isSafeInteger(Number(v)) ? Number(v) : String(v)) : v instanceof Uint8Array ? { bytes: v.length } : typeof v === 'string' && v.length > 2000 ? { long: v.slice(0, 300), length: v.length } : v);
let out; try { out = { ok: true, r: read() }; } catch (e) { out = { ok: false, error: String(e?.message || e) }; }
process.stdout.write(`${JSON.stringify(out, plain)}\n`);
