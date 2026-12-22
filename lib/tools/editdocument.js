// edit_document: a Word, Excel or PowerPoint file that is there already gets a new text, cell or slide; the rest of it
// stays (lib/office/edit.js). Without changes it lists what can be changed, with the numbers to use.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { changeDocument, editKind, listDocument } from '../office/edit.js';

const APP = { word: 'Word', excel: 'Excel', slides: 'PowerPoint' };
// Word and its family leave a small "~$name" file next to one that is open.
const isOpen = (file) => { const n = path.basename(file); return [`~$${n}`, `~$${n.slice(2)}`].some((x) => fs.existsSync(path.join(path.dirname(file), x))); };

export function readChanges(args) {
  let c = args.changes ?? args.edits ?? args.change;
  if (typeof c === 'string' && c.trim()) { try { c = JSON.parse(c); } catch (e) { throw new Error(`changes is not valid JSON: ${e.message}`); } }
  if (c === undefined || c === null || c === '') return [];
  const list = Array.isArray(c) ? c : [c]; if (list.length > 2000) throw new Error('At most 2,000 changes in one call.'); return list;
}
// Bytes in, bytes out: the same for a file here and one on SSH, WSL or Docker.
export function editBytes(name, buf, args) {
  const ext = path.posix.extname(String(name).replace(/\\/g, '/')).slice(1).toLowerCase(); const kind = editKind(ext);
  if (!kind) throw new Error(/^(doc|xls|ppt)$/.test(ext) ? `.${ext} is the old Office format. Save it as .${ext}x first (LibreOffice: soffice --headless --convert-to ${ext}x).` : `edit_document changes Word, Excel and PowerPoint files (.docx, .xlsx, .pptx), not .${ext || '?'}.${/^(md|txt|csv|json|html?)$/.test(ext) ? ' For this one use edit_file.' : ''}`);
  const changes = readChanges(args); if (!changes.length) return { kind, list: listDocument(ext, buf, args) };
  const r = changeDocument(ext, buf, changes);
  return { kind, count: r.done.length, buffer: r.buffer, text: `${r.done.slice(0, 40).map((x) => `- ${x}`).join('\n')}${r.done.length > 40 ? `\n…and ${r.done.length - 40} more` : ''}${r.notes.length ? `\n${r.notes.join(' ')}` : ''}` };
}

export function createEditDocument({ resolveIn, beforeChange, afterChange, withFileLocks, register = () => {} }) {
  async function edit_document(args = {}, ws, ctx) {
    const p = String(args.path ?? '').trim(); if (!p) throw new Error('path is required.');
    const file = resolveIn(ws, p); const st = await fsp.stat(file).catch(() => null);
    if (!st?.isFile()) throw new Error(`${p} is not there. create_document, create_spreadsheet and create_presentation make a new one.`);
    if (st.size > 80e6) throw new Error(`${p} is larger than 80 MB.`);
    return withFileLocks([file], async () => {
      const r = editBytes(file, await fsp.readFile(file), args); if (r.list) return `${p}\n${r.list}`;
      if (isOpen(file)) throw new Error(`${p} is open in ${APP[r.kind]} (a "~$" file next to it says so). Ask the user to close it there, then try again.`);
      await beforeChange(ctx, file);
      try { await fsp.writeFile(file, r.buffer); } catch (e) { throw new Error(/EBUSY|EPERM|EACCES/.test(e.code || '') ? `${p} can't be written: it is probably open in ${APP[r.kind]}. Ask the user to close it there, then try again.` : e.message); }
      await afterChange(ctx, file); register(file);
      return { text: `Changed ${file}:\n${r.text}`, meta: { studio: { kind: 'file', type: { word: 'docx', excel: 'xlsx', slides: 'pptx' }[r.kind], path: file, name: path.basename(file), title: path.basename(file, path.extname(file)), detail: `${r.count} change${r.count === 1 ? '' : 's'}`, changed: true } } };
    }, ctx);
  }
  return { edit_document };
}
