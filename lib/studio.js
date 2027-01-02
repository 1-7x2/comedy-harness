// Studio tools: things the AI can do besides talking. Real dice and coins, exact math, and building
// PowerPoint / Word / Excel files. (Reading the text in a picture, colour palettes and the built-in vision live in
// lib/vision/, ported from EveryInk.) They have no buttons in the app: the model
// (or the harness, for models that don't call tools) uses them when a message calls for one.
import fsp from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { outputRoot, placeOutput } from './workfolders.js';
import crypto from 'node:crypto';
import { buildPptx } from './office/pptx.js';
import { buildDocx } from './office/docx.js';
import { buildXlsx } from './office/xlsx.js';
import { openLocal, revealLocal } from './reveal.js';
import { calculateEach, formatCalc, CALC_FAILED } from '../public/calc.js';

// "1 slide", "12 slides": the app translates these pieces of a file card's detail line.
const count = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

// ------------------------------------------------------------------ dice & coins (operating-system randomness, not Math.random)
const d = (sides) => crypto.randomInt(1, sides + 1);
export function rollDice(expression) {
  const raw = String(expression || '1d6').trim();
  const expr = raw.toLowerCase().replace(/\s+/g, '').replace(/^roll/, '').replace(/^an?(?=d)/, '').replace(/^d%$/, 'd100').replace(/d%/g, 'd100');
  if (/^(coin|coinflip|flip|heads?ortails?)$/.test(expr)) return flipCoin(1);
  const m = expr.match(/^(\d*)d(\d+)(?:(kh|kl|dh|dl|k|d)(\d+))?((?:[+-]\d+)*)$/) || (/^\d+$/.test(expr) ? ['', '1', expr] : null);
  if (!m) throw new Error(`Can’t read the dice “${raw}”. Use forms like d20, 2d6, 3d6+2, 4d6kh3 (keep highest 3), 2d20kl1 (keep lowest), d100.`);
  const count = m[1] ? Number(m[1]) : 1; const sides = Number(m[2]);
  if (count < 1 || count > 200) throw new Error('Roll between 1 and 200 dice at a time.');
  if (sides < 2 || sides > 100000) throw new Error('A die needs between 2 and 100,000 sides.');
  const rolls = Array.from({ length: count }, () => d(sides));
  let kept = rolls.map((_, i) => i);
  if (m[3]) {
    const n = Math.min(Math.max(Number(m[4]), 1), count);
    const order = rolls.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]); // highest first
    const mode = { k: 'kh', d: 'dl' }[m[3]] || m[3];
    kept = (mode === 'kh' ? order.slice(0, n) : mode === 'kl' ? order.slice(-n) : mode === 'dh' ? order.slice(n) : order.slice(0, count - n)).map((x) => x[1]);
  }
  const modifier = (m[5] || '').match(/[+-]\d+/g)?.reduce((a, x) => a + Number(x), 0) || 0;
  const total = kept.reduce((a, i) => a + rolls[i], 0) + modifier;
  const label = `${count}d${sides}${m[3] ? `${m[3]}${m[4]}` : ''}${modifier ? (modifier > 0 ? `+${modifier}` : modifier) : ''}`;
  return { kind: 'dice', expression: label, sides, rolls, dropped: rolls.map((_, i) => i).filter((i) => !kept.includes(i)), modifier, total, min: kept.length + modifier, max: kept.length * sides + modifier };
}
export function flipCoin(count = 1) {
  const n = Math.min(Math.max(Math.round(Number(count)) || 1, 1), 100);
  const flips = Array.from({ length: n }, () => (crypto.randomInt(0, 2) ? 'Heads' : 'Tails'));
  return { kind: 'coin', flips, heads: flips.filter((f) => f === 'Heads').length, tails: flips.filter((f) => f === 'Tails').length, outcome: flips[0] };
}
export function diceText(r) {
  if (r.kind === 'coin') return r.flips.length === 1 ? `Coin flip: ${r.outcome}.` : `Flipped ${r.flips.length} coins: ${r.flips.join(', ')} (${r.heads} heads, ${r.tails} tails).`;
  const shown = r.rolls.map((v, i) => (r.dropped.includes(i) ? `(${v} dropped)` : String(v))).join(', ');
  return `Rolled ${r.expression}: ${shown}${r.modifier ? `, modifier ${r.modifier > 0 ? '+' : ''}${r.modifier}` : ''}. Total: ${r.total}.`;
}

const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|tiff?|webp)$/i;

// ------------------------------------------------------------------ Office files
export const outputDir = () => outputRoot(); // Documents\Comedy Harness (lib/workfolders.js)
// Files with something in them that isn't right yet, and the chat they were made in: its next try replaces such a file instead of making "Fruits (2).xlsx" beside it, unless somebody changed it or has it open.
const notReady = new Map(); const stateOf = (f) => { try { const s = fs.statSync(f); return `${s.size} ${s.mtimeMs}`; } catch { return ''; } }; const canWrite = (f) => { try { fs.closeSync(fs.openSync(f, 'r+')); return true; } catch { return false; } };
const again = (f, ctx, cells = 0) => { const n = ctx?.sessionId && notReady.get(path.resolve(f).toLowerCase()); return !!n && n.chat === ctx.sessionId && n.cells <= cells && n.state === stateOf(f) && canWrite(f); }; // (never a fuller one by an emptier one)
const made = new Set(); // files this run created: the only ones the app will open on request
export const wasMade = (p) => made.has(path.resolve(String(p || '')).toLowerCase());
async function saveFile(buffer, title, ext, wanted, resolveTarget, keep) {
  const safe = String(title || 'Untitled').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Untitled';
  let file;
  if (wanted) {
    file = placeOutput(resolveTarget(String(wanted))); // in the Comedy Harness folder: its Documents folder
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, `${safe}.${ext}`);
    else if (path.extname(file).toLowerCase() !== `.${ext}`) file = `${file.replace(/\.[a-z0-9]{1,5}$/i, '')}.${ext}`;
  } else {
    const dir = path.join(outputDir(), 'Documents');
    file = path.join(dir, `${safe}.${ext}`);
    for (let n = 2; fs.existsSync(file) && !again(file, keep.ctx, keep.cells) && n < 500; n++) file = path.join(dir, `${safe} (${n}).${ext}`); // never overwrite an earlier file
  }
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await keep.before(keep.ctx, file); await fsp.writeFile(file, buffer); await keep.after(keep.ctx, file);
  const key = path.resolve(file).toLowerCase(); made.add(key); notReady.delete(key); if (keep.notReady && keep.ctx?.sessionId) notReady.set(key, { chat: keep.ctx.sessionId, cells: keep.cells || 0, state: stateOf(file) });
  return file;
}
const asSpec = (args, key, like) => {
  let spec = args?.[key] ?? args;
  if (typeof spec === 'string') { try { spec = JSON.parse(spec); } catch { throw new Error(`"${key}" can't be read: its brackets or quotes don't match, so no file was made. ${like}`); } }
  return spec && typeof spec === 'object' ? spec : {};
};

// The tools as the server exposes them. resolveIn(workspace, path) keeps a requested path inside the rules of the app.
// before, after: a copy of what was there, for Rewind (lib/checkpoints.js).
export function studioTools({ resolveIn, before = async () => {}, after = async () => {} }) {
  return {
    roll_dice({ dice, expression }) { const r = rollDice(dice ?? expression); return { text: diceText(r), meta: { studio: r } }; },
    flip_coin({ count }) { const r = flipCoin(count); return { text: diceText(r), meta: { studio: r } }; },
    calculate({ expression, expressions, question }) {
      const all = calculateEach(expression ?? expressions ?? question);
      const [r, ...rest] = all;
      if (all.every((x) => !x.ok)) throw new Error(`${r.error} (${CALC_FAILED})`);
      const one = (x) => (x.ok ? { input: x.input, result: x.result, ...(x.unit ? { unit: x.unit } : {}) } : { input: x.question, error: x.error });
      const text = rest.length ? all.map((x) => (x.ok ? `${x.input} = ${x.result}` : `${x.question}: could not calculate (${x.error})`)).join('\n') : formatCalc(r);
      return { text, meta: { studio: { kind: 'calc', ...one(r), steps: rest.length ? [] : r.steps || [], type: all.every((x) => x.kind === r.kind) ? r.kind : 'math', ...(rest.length ? { more: rest.map(one) } : {}) } } };
    },
    async create_presentation(args, ws, ctx) {
      const spec = asSpec(args, 'deck', DECK_LIKE);
      if (!Array.isArray(spec.slides) || !spec.slides.length) throw new Error('The deck needs a "slides" list.');
      const images = {};
      for (const sl of spec.slides) {
        const ref = sl && typeof sl === 'object' && typeof sl.image === 'string' ? sl.image : '';
        if (!ref || images[ref]) continue;
        try { const full = resolveIn(ws, ref); if (/\.(png|jpe?g|gif)$/i.test(full) && fs.statSync(full).size < 12e6) images[ref] = await fsp.readFile(full); } catch { /* a missing picture just leaves the slide without one */ }
      }
      const out = buildPptx(spec, images);
      const file = await saveFile(out.buffer, args.filename || out.title, 'pptx', args.path, (p) => resolveIn(ws, p), { ctx, before, after });
      const lines = out.slides.map((s, i) => `${i + 1}. ${s.title || '(untitled)'} [${s.layout}]`);
      return { text: `Presentation saved: ${file}\n${out.slides.length} slides, theme "${out.theme}".\n${lines.join('\n')}\n(Tell the user it is ready and where it is. Do not paste the slide text again unless asked.)`, meta: { studio: { kind: 'file', type: 'pptx', path: file, name: path.basename(file), title: out.title, detail: `${count(out.slides.length, 'slide', 'slides')} · ${out.theme}`, lines } } };
    },
    async create_document(args, ws, ctx) {
      const spec = asSpec(args, 'document', DOCUMENT_LIKE);
      if (!String(spec.content ?? spec.markdown ?? spec.body ?? '').trim() && !(Array.isArray(spec.sections) && spec.sections.length)) throw new Error('The document needs "content" (Markdown text).');
      const out = buildDocx(spec);
      const file = await saveFile(out.buffer, args.filename || out.title, 'docx', args.path, (p) => resolveIn(ws, p), { ctx, before, after });
      return { text: `Word document saved: ${file}\nAbout ${out.words} words, style "${out.style}".${out.headings.length ? `\nSections: ${out.headings.slice(0, 20).join('; ')}` : ''}\n(Tell the user it is ready and where it is. Do not paste the whole text again unless asked.)`, meta: { studio: { kind: 'file', type: 'docx', path: file, name: path.basename(file), title: out.title, detail: `${out.words} words · ${out.style}`, lines: out.headings.slice(0, 12) } } };
    },
    async create_spreadsheet(args, ws, ctx) {
      const spec = asSpec(args, 'workbook', SHEET_LIKE); if (typeof spec.sheets === 'string') { try { spec.sheets = JSON.parse(spec.sheets); } catch { throw new Error(`"sheets" can't be read: its brackets or quotes don't match, so no file was made. ${SHEET_LIKE}`); } }
      const out = buildXlsx(spec); if (out.empty && !out.lost.length) throw new Error(`there is nothing in this workbook, so no file was made. ${SHEET_LIKE}`); if (out.lost.length) throw new Error(`the rows of ${out.lost.map((n) => `"${n}"`).join(', ')} can't be read (each row is one list with a value for each column), so no file was made. ${SHEET_LIKE}`); if (out.noRows.length) throw new Error(`${out.noRows.map((n) => `"${n}"`).join(', ')} ${out.noRows.length === 1 ? 'has' : 'have'} column names but no "rows", so no file was made. ${SHEET_LIKE} For an empty table, send "rows": [].`); if (out.noNames.length) throw new Error(`the columns of ${out.noNames.map((n) => `"${n}"`).join(', ')} have no names, so no file was made. ${SHEET_LIKE}`);
      const file = await saveFile(out.buffer, args.filename || out.title, 'xlsx', args.path, (p) => resolveIn(ws, p), { ctx, before, after, cells: out.sheets.reduce((n, s) => n + s.cells, 0), notReady: out.unread.length > 0 || !!blankColumns(out.sheets) });
      const lines = out.sheets.map((s) => `${s.name}: ${s.rows} rows × ${s.columns.length} columns${s.totals ? ', totals row' : ''}`);
      return { text: `Excel workbook saved: ${file}\n${out.sheets.map((s) => `Sheet "${s.name}": ${s.rows} rows; columns: ${s.columns.join(', ')}${s.totals ? '; totals row added' : ''}`).join('\n')}${notRead(out.unread, out.sheets)}${blankColumns(out.sheets)}\n(${out.unread.length ? 'It is NOT ready yet: put that right first, then tell the user where it is.' : blankColumns(out.sheets) ? 'If that is not on purpose, put it right first. Then tell the user where it is.' : 'Tell the user it is ready and where it is.'})`, meta: { studio: { kind: 'file', type: 'xlsx', path: file, name: path.basename(file), title: out.title, detail: `${count(out.sheets.length, 'sheet', 'sheets')} · ${count(out.sheets.reduce((a, s) => a + s.rows, 0), 'row', 'rows')}`, lines } } };
    },
  };
}

// (qwen3.5:4b sent a list whose brackets didn't match. The file was empty, and it told the user what "is" in it, 2027-01-02.)
const DECK_LIKE = 'Write it like this: {"deck": {"title": "Fruits", "slides": [{"title": "Apples", "bullets": ["Red or green", "Good for a week"]}]}}'; const DOCUMENT_LIKE = 'Write it like this: {"document": {"title": "Fruits", "content": "# Apples\\n\\nThey are red or green."}}';
const SHEET_LIKE = 'Write it like this: {"workbook": {"title": "Fruits", "sheets": [{"name": "Fruits", "columns": ["Name", "Price", "Count", "Total"], "rows": [["Apple", 1.5, 10, "=B2*C2"], ["Pear", 2, 4, "=B3*C3"]]}]}}';
// What isn't right yet in a workbook, each with the exact call that puts it right: told to "make it again", qwen3.5:4b made a worse one (2027-01-02).
// - A column "Total" without one value in it, and "The totals are calculated automatically" in the answer.
// - Formulas Excel would refuse, and the whole file with them: they are in it as text.
const colName = (c) => c.replace(/ \([^()]*\)$/, ''); const colAt = (i) => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`); const onPhone = () => process.env.COMEDY_PHONE === '1'; /* (Comedy Chat has no edit_document) */ const fix = (s, cell, many) => `edit_document with "changes": [{${many ? `"sheet": "${s.name}", ` : ''}"cell": "${cell}", "value": "=..."}]`;
const blankColumns = (sheets) => sheets.map((s) => {
  if (!s.rows) return `\nNO ROWS in "${s.name}": only its column names are in the file. Fine if the user wanted an empty table. If not, make it again with "rows": [[a value for each column], ...].`; if (!s.blank?.length) return ''; const at = s.columns.map(colName); const col = at.indexOf(s.blank[0]); const nums = s.numbers.map((n) => `${colAt(at.indexOf(n))} = ${n}`).slice(0, 6);
  return `\nEMPTY in "${s.name}": no row has a value for ${s.blank.slice(0, 6).map((n) => `"${n}"`).join(', ')}. Fine if the user fills it in. If it should be worked out${onPhone() ? `, make it again with a formula for that column: {"name": "${s.blank[0]}", "formula": "=..."}` : `: ${fix(s, `${colAt(col)}${s.from}${s.rows > 1 ? `:${colAt(col)}${s.from + s.rows - 1}` : ''}`, sheets.length > 1)}`}, with the formula for row ${s.from}${nums.length ? ` (${nums.join(', ')})` : ''}.`;
}).join('');
const notRead = (list = [], sheets = []) => {
  if (!list.length) return ''; const one = list.length === 1; const own = list.every((u) => u.circle); const hit = sheets.filter((s) => list.some((u) => u.circle && u.sheet === s.name)); const it = one ? 'it' : 'them';
  return `\nNOT a formula, but in the file as plain text: ${list.slice(0, 8).map((u) => `${u.sheet}!${u.cell} ${u.formula.slice(0, 80)}${u.unsafe ? ' (it reaches outside the workbook)' : u.circle ? ' (it uses its own cell)' : ''}`).join('; ')}${list.length > 8 ? ` and ${list.length - 8} more` : ''}. Excel can't ${own ? `work ${it} out` : `read ${it}`}${own ? '' : ' (brackets, the number of arguments, a column name that isn\'t there)'}.${hit.map((s) => ` The columns of "${s.name}": ${s.columns.slice(0, 12).map((c, i) => `${colAt(i)} = ${colName(c)}`).join(', ')}.`).join('')} ${onPhone() ? 'Make it again with formulas that work, and it takes the place of this one' : `Put ${it} right: ${fix({ name: list[0].sheet }, list[0].cell, sheets.length > 1)}`}.`;
};

// Open a file the app made (with its default program), or show it in its folder.
export function openMade(file, reveal) {
  const full = path.resolve(String(file || ''));
  const inOutput = full.toLowerCase().startsWith(`${outputDir().toLowerCase()}${path.sep}`) && /\.(pptx|docx|xlsx)$/i.test(full);
  if (!wasMade(full) && !inOutput) throw new Error('Only files made by Comedy Harness can be opened from here.');
  if (!fs.existsSync(full)) throw new Error('That file isn’t there anymore (moved or deleted).');
  if (reveal) revealLocal(full, { select: true });
  else openLocal(full);
  return { ok: true, path: full };
}

// An image file from disk, for the page to look at (color palettes are worked out in the browser).
export async function imageFile(full) {
  if (!IMAGE_EXT.test(full)) throw new Error(`${path.basename(full)} isn’t an image file.`);
  const st = await fsp.stat(full);
  if (st.size > 30e6) throw new Error('That image is larger than 30 MB.');
  const ext = path.extname(full).slice(1).toLowerCase();
  return { name: path.basename(full), mime: `image/${{ jpg: 'jpeg', tif: 'tiff' }[ext] || ext}`, data: (await fsp.readFile(full)).toString('base64') };
}
