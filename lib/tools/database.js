// read_database: the tables of an SQLite file, and searching in them. Read-only three times over: the file is opened
// read-only, only a question (SELECT and the like) is accepted, and a database nobody has open is opened as unchanging,
// so that not even a helper file appears next to it. Node has SQLite built in; it runs in a process of its own, so a slow
// question never holds up the app and can be stopped.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnNodeScript } from '../nodeproc.js';
import { textDecoder } from '../cmdoutput.js';
import { isDatabase } from '../filekind.js';

const HOST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'database-host.mjs');
async function ask(data, { timeout, signal }) {
  const child = await spawnNodeScript(HOST, [Buffer.from(JSON.stringify(data)).toString('base64url')]);
  return new Promise((resolve, reject) => {
    let out = ''; let err = ''; const read = textDecoder();
    const end = (fn, v) => { clearTimeout(t); signal?.removeEventListener('abort', stop); try { child.kill(); } catch { /* ended */ } fn(v); };
    const stop = () => end(reject, Object.assign(new Error('Stopped.'), { name: 'AbortError' }));
    const t = setTimeout(() => end(reject, new Error(`This took longer than ${timeout / 1000} seconds and was stopped. Ask for less: a WHERE, fewer joins, or a LIMIT.`)), timeout);
    signal?.addEventListener('abort', stop, { once: true }); if (signal?.aborted) stop();
    child.stdout?.on('data', (d) => { out += read(d); if (out.length > 60e6) end(reject, new Error('That is too much at once. Ask for fewer rows or columns.')); }); child.stderr?.on('data', (d) => { err = (err + d).slice(-2000); });
    child.on('error', (e) => end(reject, e));
    child.on('close', () => { let m = null; try { m = JSON.parse(out); } catch { /* it ended early */ } if (m?.ok) end(resolve, m.r); else end(reject, new Error(m?.error || err.trim().split('\n').at(-1) || 'The database could not be read.')); });
  });
}
// The text without strings, names in quotes and comments: what is left says what the statement does.
const bare = (sql) => String(sql).replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (/^(--|\/\*)/.test(m) ? ' ' : '""'));
export function sqlProblem(sql) {
  const s = bare(sql).trim().replace(/;\s*$/, '');
  if (s.includes(';')) return 'One question at a time: send a single SELECT.';
  if (/^pragma\b/i.test(s)) return /^pragma\s+(\w+\.)?(table_x?info|table_list|index_list|index_x?info|foreign_key_list|database_list|user_version|encoding|page_count|compile_options)\b(?!\s*=)/i.test(s) ? '' : 'Only PRAGMAs that describe the tables work here (table_info, index_list, foreign_key_list).';
  if (!/^(select|with|values|explain)\b/i.test(s) || /\b(insert\s+into|update\s+\S+\s+set|delete\s+from|replace\s+into|attach|detach|vacuum)\b/i.test(s)) return 'read_database only reads: send a SELECT. To change a database, write a small script for it and run that (it asks the user).';
  return '';
}
const cell = (v) => { if (v === null || v === undefined) return 'NULL'; if (v.bytes !== undefined) return `<${v.bytes.toLocaleString('en-US')} bytes>`; const whole = v.length ?? 0; const s = String(v.long ?? v).replace(/\r?\n/g, '⏎').replace(/\|/g, '\\|'); return s.length > 300 || v.long ? `${s.slice(0, 300)}…[${whole.toLocaleString('en-US')} characters]` : s; };
const quoted = (n) => `"${String(n).replace(/"/g, '""')}"`;

export async function readDatabase(file, args = {}, { shown = path.basename(file), timeout = 20000, signal } = {}) {
  const head = Buffer.alloc(100); const fd = await fs.promises.open(file, 'r'); try { await fd.read(head, 0, 100, 0); } finally { await fd.close(); }
  if (!isDatabase(head)) throw new Error(`${shown} is not an SQLite database, so read_database can't open it.`);
  const wal = (() => { try { return fs.statSync(`${file}-wal`).size > 0; } catch { return false; } })();
  const limit = Math.min(500, Math.max(1, Math.round(Number(args.limit)) || 50)); const offset = Math.max(0, Math.round(Number(args.offset)) || 0);
  let sql = String(args.sql ?? args.query ?? '').trim(); if (!sql && args.table) sql = `select * from ${quoted(args.table)}`;
  if (sql) { const why = sqlProblem(sql); if (why) throw new Error(why); }
  if (sql.length > 12000) throw new Error('sql is longer than 12,000 characters: ask in smaller steps.');
  const data = { file, url: pathToFileURL(file).href, quiet: !wal, sql, limit, offset };
  let r;
  try { r = await ask(data, { timeout, signal }); } catch (e) {
    if (/No such built-in module|Cannot find module/.test(e.message)) throw new Error('This Node.js has no SQLite built in (it needs version 22.13 or newer). Tell the user; the desktop app has it.');
    if (e.message === 'NOT_A_QUESTION') throw new Error('read_database only reads: send a SELECT.');
    if (/no such (table|column)/i.test(e.message)) throw new Error(`${e.message}. Call read_database with only the path to see the tables and their columns.`);
    if (/file is not a database|encrypted/i.test(e.message)) throw new Error(`${shown} can't be read: it is damaged or protected with a password.`);
    throw e;
  }
  if (!sql) {
    if (!r.tables.length) return `${shown}: an SQLite database without tables.`;
    const num = (n) => (n === null ? '' : `, ${n > 1e6 ? 'more than 1,000,000' : n.toLocaleString('en-US')} row${n === 1 ? '' : 's'}`);
    return `${shown}: an SQLite database with ${r.all} table${r.all === 1 ? '' : 's'}${r.all > r.tables.length ? ` (the first ${r.tables.length} here)` : ''}.\n\n${r.tables.map((t) => `${t.name} (${t.type}${num(t.count)}): ${t.columns.map((c) => `${c.name}${c.type ? ` ${c.type}` : ''}${c.key ? ' [key]' : ''}`).join(', ')}${t.links.length ? `; ${t.links.join(', ')}` : ''}`).join('\n')}\n\nLook into one with table, or ask with sql (a SELECT).`;
  }
  if (!r.rows.length) return offset ? `No rows after row ${offset}.` : 'No rows match.';
  const out = []; let size = 0; for (const row of r.rows) { const l = `| ${row.map(cell).join(' | ')} |`; if (out.length && size + l.length > 40000) { r.more = true; break; } out.push(l); size += l.length + 1; }
  return `| ${r.names.map(cell).join(' | ')} |\n| ${r.names.map(() => '---').join(' | ')} |\n${out.join('\n')}\n\n(${out.length} row${out.length === 1 ? '' : 's'}${offset ? `, from row ${offset + 1}` : ''}${r.more ? `; there are more: go on with offset ${offset + out.length}` : ''})`;
}
