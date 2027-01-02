// Excel workbook builder: turns sheets described as columns + rows into a formatted .xlsx file.
// Node built-ins only. Styled header, frozen top row, filters, sized columns, number formats per column type,
// live formulas ([Column Name] references), a totals row, banded rows and colored status cells.
import { countsItself, fileFormula } from '../sheetformulas.js';
import { zip, xmlEsc } from '../zip.js';
import { mix, parseNum } from './pptx.js';
import { docLang, specText, labels, langTag, eaFont, fill as fillIn } from './lang.js';

const hex = (c) => String(c || '000000').replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6);
export const COLUMN_TYPES = ['text', 'number', 'integer', 'currency', 'percent', 'date', 'status'];
const sheetStyle = (id, name, o) => ({ id, name, font: 'Segoe UI', headFont: '', accent: 'D81B4A', rowHeight: 18, headerHeight: 24, banner: false, grid: false, accountingTotal: false, totalsDefault: undefined, ...o });
export const SHEET_STYLES = {
  modern: sheetStyle('modern', 'Modern', { accent: 'D81B4A' }),
  finance: sheetStyle('finance', 'Finance', { font: 'Calibri', accent: '1E3A5F', grid: true, accountingTotal: true, totalsDefault: true }),
  tracker: sheetStyle('tracker', 'Tracker', { font: 'Calibri', accent: '1D4ED8', rowHeight: 21, totalsDefault: false }),
  technical: sheetStyle('technical', 'Technical', { font: 'Segoe UI', headFont: 'Consolas', accent: '15803D', banner: true, grid: true, rowHeight: 19 }),
  executive: sheetStyle('executive', 'Executive', { font: 'Segoe UI', accent: '0E7490', banner: true, rowHeight: 20, headerHeight: 26 }),
};
const SHEET_TYPE_STYLE = {
  sales: 'modern', ledger: 'modern', invoice: 'modern', general: 'modern', crimson: 'modern',
  budget: 'finance', accounting: 'finance', expense: 'finance', financial: 'finance', pnl: 'finance', forecast: 'finance',
  project: 'tracker', sprint: 'tracker', release: 'tracker', schedule: 'tracker', roadmap: 'tracker', tasks: 'tracker', business: 'tracker', blue: 'tracker',
  ops: 'technical', engineering: 'technical', infra: 'technical', inventory: 'technical', devops: 'technical', guide: 'technical', tech: 'technical', green: 'technical',
  scorecard: 'executive', kpi: 'executive', summary: 'executive', dashboard: 'executive', report: 'executive', teal: 'executive', friendly: 'executive',
};
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
export function pickSheetStyle(requested, type, accent) {
  const key = String(requested || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const tkey = String(type || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const st = own(SHEET_STYLES, key) || own(SHEET_STYLES, own(SHEET_TYPE_STYLE, key)) || own(SHEET_STYLES, tkey) || own(SHEET_STYLES, own(SHEET_TYPE_STYLE, tkey)) || SHEET_STYLES.modern;
  return /^#?[0-9a-f]{6}$/i.test(String(accent || '')) ? { ...st, accent: hex(accent) } : st;
}
const colLetter = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const STATUS = [
  [/^(done|complete[d]?|finished|paid|yes|active|approved|pass(ed)?|ok|delivered|closed|won|on track|in stock|ready|high|selesai|beres|lunas|sudah dibayar|ya|aktif|disetujui|lulus|terkirim|siap|tersedia|tinggi|hecho|completad[oa]|terminad[oa]|pagad[oa]|sí|si|activ[oa]|aprobad[oa]|entregad[oa]|list[oa]|alt[oa]|fait|terminé|payé|oui|actif|approuvé|livré|prêt|élevée?|erledigt|fertig|abgeschlossen|bezahlt|ja|aktiv|genehmigt|geliefert|bereit|hoch|concluíd[oa]|pag[oa]|sim|ativ[oa]|aprovad[oa]|entregue|pront[oa]|готово|выполнено|завершено|оплачено|да|активен|одобрено|высокий|完了|済み|支払済み|はい|承認済み|高|완료|지불됨|예|승인됨|높음|已完成|完成|已付款|是|已批准)$/iu, 'good'],
  [/^(pending|in progress|waiting|review|partial|scheduled|open|medium|at risk|low stock|draft|todo|to do|menunggu|tertunda|proses|dalam proses|sedang berjalan|ditinjau|sebagian|dijadwalkan|terbuka|sedang|draf|pendiente|en curso|en progreso|en revisión|parcial|programad[oa]|abiert[oa]|medi[oa]|borrador|en attente|en cours|partiel|planifié|ouvert|moyenne?|brouillon|ausstehend|in bearbeitung|wartend|teilweise|geplant|offen|mittel|entwurf|pendente|em andamento|em revisão|agendad[oa]|abert[oa]|médi[oa]|rascunho|в процессе|ожидание|в ожидании|частично|запланировано|открыто|средний|черновик|進行中|保留|保留中|レビュー中|予定|中|下書き|진행 중|대기|대기 중|검토 중|예정|보통|초안|进行中|待定|待处理|审核中|已计划|中等|草稿)$/iu, 'warn'],
  [/^(overdue|blocked|failed?|no|late|cancel+ed|rejected|unpaid|lost|out of stock|critical|low|missing|terlambat|diblokir|gagal|tidak|batal|dibatalkan|ditolak|belum lunas|belum dibayar|kalah|habis|stok habis|kritis|rendah|hilang|vencid[oa]|bloquead[oa]|fallid[oa]|no pagad[oa]|retrasad[oa]|cancelad[oa]|rechazad[oa]|perdid[oa]|agotad[oa]|crític[oa]|baj[oa]|en retard|bloqué|échoué|non|annulé|rejeté|impayé|perdu|épuisé|critique|faible|manquant|überfällig|blockiert|fehlgeschlagen|nein|verspätet|storniert|abgelehnt|unbezahlt|verloren|ausverkauft|kritisch|niedrig|fehlt|atrasad[oa]|falhou|não|rejeitad[oa]|não pag[oa]|esgotad[oa]|baix[oa]|просрочено|заблокировано|ошибка|нет|отменено|отклонено|не оплачено|нет в наличии|критический|низкий|遅延|失敗|いいえ|キャンセル|却下|未払い|在庫切れ|重大|低|지연|실패|아니오|취소됨|거절됨|미지불|품절|심각|낮음|逾期|失败|否|已取消|已拒绝|未付款|缺货|严重|低)$/iu, 'bad'],
];
// Column-name hints. Words in Latin and Cyrillic script must start a word; Chinese, Japanese and Korean ones match anywhere.
const hint = (words, cjk = '') => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})${cjk ? `|${cjk}` : ''}`, 'iu');
const MONEY = hint('price|cost|amount|total|revenue|budget|salary|income|expense|fee|payment|balance|profit|spend|sales|harga|biaya|nominal|pendapatan|anggaran|gaji|pengeluaran|pembayaran|saldo|laba|untung|penjualan|omzet|tarif|precio|cost[oe]|importe|ingreso|presupuesto|salario|gasto|pago|beneficio|venta|prix|coût|montant|revenu|salaire|dépense|paiement|solde|bénéfice|vente|preis|kosten|betrag|umsatz|gehalt|einnahme|ausgabe|zahlung|gewinn|verkauf|preço|custo|valor|receita|orçamento|salário|despesa|pagamento|lucro|venda|цена|стоимость|сумма|выручка|бюджет|зарплата|доход|расход|плат[её]ж|прибыль|продаж', '価格|金額|費用|売上|予算|給与|収入|支出|利益|料金|가격|금액|비용|매출|예산|급여|수입|지출|이익|价格|金额|费用|收入|预算|工资|利润|销售');
const PERCENT = hint('%|percent|rate|share|margin|growth|persen|persentase|tingkat|pangsa|pertumbuhan|porcentaje|tasa|cuota|margen|crecimiento|pourcentage|taux|marge|croissance|prozent|quote|anteil|wachstum|porcentagem|percentagem|taxa|crescimento|процент|доля|рост|маржа', '%|割合|率|成長|비율|율|성장|比例|增长|率');
const QTY = hint('qty|quantity|count|units|number|hours|score|age|jumlah|banyaknya|kuantitas|unit|jam|skor|nilai|umur|usia|cantidad|unidades|número|horas|puntuación|edad|quantité|nombre|unités|heures|âge|anzahl|menge|stück|einheiten|stunden|punkte|alter|quantidade|pontuação|idade|количество|часы|оценка|балл|возраст', '数量|個数|時間|点数|年齢|수량|개수|시간|점수|나이|数量|小时|分数|年龄');
const CODE = hint('year\\b|id\\b|zip|phone|code|tahun\\b|telepon|kode|año\\b|teléfono|código|année\\b|téléphone|jahr\\b|telefon|ano\\b|год\\b|телефон|код', '年$|電話|コード|연도|전화|코드|年份|电话|代码|编号');
const STATUS_COL = hint('status|state|stage|priority|paid\\??|done\\??|tahap|prioritas|keadaan|lunas|estado|etapa|prioridad|statut|état|étape|priorité|zustand|phase|priorität|situação|prioridade|статус|этап|приоритет|состояние', '状態|ステータス|優先|상태|우선순위|状态|优先');
const DATE_COL = hint('date|day|deadline|due|when|start|end|birthday|tanggal|hari|tenggat|jatuh tempo|mulai|selesai|lahir|fecha|día|plazo|vencimiento|inicio|fin\\b|nacimiento|jour|échéance|début|naissance|datum|tag\\b|frist|fällig|beginn|ende|geburtstag|data|dia\\b|prazo|vencimento|início|fim\\b|nascimento|дата|день|срок|начало|конец|рождени', '日付|期限|開始|終了|誕生日|날짜|마감|시작|종료|생일|日期|截止|开始|结束|生日');
// Functions that can reach outside the workbook are never written as formulas.
const UNSAFE_FORMULA = /\||\b(DDE|CALL|REGISTER|EXEC|WEBSERVICE|FILTERXML|RTD|HYPERLINK|INDIRECT)\b|!\s*['"]?cmd/i;

function toDateSerial(v) {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? v : null;
  const s = String(v ?? '').trim();
  if (!/\d/.test(s) || /^\d+(\.\d+)?$/.test(s)) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) {
    const y = Number(iso[1]); const m = Number(iso[2]) - 1; const day = Number(iso[3]);
    const utc = Date.UTC(y, m, day);
    const d = new Date(utc);
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== m || d.getUTCDate() !== day) return null;
    return Math.round((utc / 86400000 + 25569) * 1000) / 1000;
  }
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000 + 25569) * 1000) / 1000;
}
function inferType(name, values) {
  const vals = values.filter((v) => v !== '' && v != null && !(typeof v === 'string' && v.startsWith('=')));
  const n = String(name || '').toLowerCase();
  if (STATUS_COL.test(n)) return 'status';
  if (!vals.length) return MONEY.test(n) ? 'currency' : PERCENT.test(n) ? 'percent' : QTY.test(n) ? 'number' : 'text';
  const strs = vals.map((v) => String(v).trim());
  if (strs.every((s) => /^-?[\d.,]+\s*%$/.test(s))) return 'percent';
  if (strs.every((s) => /^-?\s*([$€£¥₹]|Rp\.?|USD|EUR)\s*-?[\d.,]+\s*[kKmMbB]?$/.test(s))) return 'currency';
  if (strs.every((s) => /^-?[\d,]+(\.\d+)?$/.test(s))) {
    if (MONEY.test(n)) return 'currency';
    if (PERCENT.test(n) && strs.every((s) => Math.abs(Number(s.replace(/,/g, ''))) <= 100)) return 'percent';
    return strs.every((s) => /^-?[\d,]+$/.test(s)) && !CODE.test(n) ? 'integer' : CODE.test(n) ? 'text' : 'number';
  }
  if (DATE_COL.test(n) && vals.every((v) => toDateSerial(v) != null)) return 'date';
  return 'text';
}

// What models call the contents of a sheet, and how they write a cell. Of five "Excel files with three fruits" by gemma4:e4b and qwen3.5:4b (2027-01-02),
// one was empty and one had "[object Object]" in every cell: each cell had its place beside it, or a wrapper of its own.
const HOLDS = ['rows', 'data', 'cells', 'sheets_data', 'sheet_data', 'values', 'table', 'grid', 'records', 'items', 'content']; const INSIDE = ['value', 'v', 'cell_value', 'val', 'text', 'content', 'data', 'number', 'string']; const hasKey = (o, k) => Object.hasOwn(o, k); const plainObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const wrapped = (c) => plainObject(c) && (hasKey(c, 'formula') || hasKey(c, 'f') || ['value', 'v', 'cell_value', 'val'].some((k) => hasKey(c, k)));
// 5, "=B2*C2", { value: 5 }, { formula: '=B2*C2' }, { cell_value: { value: 5 } }
function inCell(c) {
  for (let i = 0; i < 4 && plainObject(c); i++) { const f = c.formula ?? c.f; if (typeof f === 'string' && f.trim()) return f.trim().replace(/^=?/, '='); const k = INSIDE.find((n) => hasKey(c, n)); if (!k) return Object.values(c).every((v) => v === null || typeof v !== 'object') && Object.keys(c).length < 4 ? Object.entries(c).map(([a, b]) => `${a}: ${b}`).join(', ') : JSON.stringify(c); c = c[k]; }
  return Array.isArray(c) ? c.map(inCell).join(', ') : c ?? '';
}
const colOf = (v) => (typeof v === 'number' || /^\d+$/.test(v ?? '') ? Number(v) : /^[A-Z]{1,2}$/i.test(v ?? '') ? [...String(v).toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) : NaN);
// Where a cell stands, when it says so: { cell: 'B2' } or { row: 2, col: 2 }, also one wrapper further in
function placeOf(c) { if (!plainObject(c)) return null; const a = c.cell ?? c.address ?? c.ref ?? c.a1 ?? c.position; const m = typeof a === 'string' && /^([A-Z]{1,2})(\d{1,5})$/i.exec(a.trim()); if (m) return [Number(m[2]), colOf(m[1])]; const r = Number(c.row ?? c.r ?? c.row_index); const k = colOf(c.col ?? c.column ?? c.c ?? c.col_index); if (c.row !== undefined || c.r !== undefined || c.row_index !== undefined) if (Number.isInteger(r) && Number.isInteger(k)) return [r, k]; return placeOf(c.cell_value); }
function byPlace(list) { const at = list.map((c) => [placeOf(c), c]); const r0 = Math.min(...at.map(([p]) => p[0])); const c0 = Math.min(...at.map(([p]) => p[1])); const out = []; for (const [[r, c], x] of at) if (r - r0 < 20000 && c - c0 < 60) (out[r - r0] ||= [])[c - c0] = inCell(x); return Array.from(out, (r) => Array.from(r || [], (v) => v ?? '')); }
// Each cell with the name of its column and its row: { column_name: 'Price', cell_content: 1.5, row_index: 1 }
const firstOf = (o, list) => list.find((k) => hasKey(o, k)); const NAMES = ['column_name', 'col_name', 'column_header', 'column', 'header', 'field', 'key']; const ROWS = ['row_index', 'row_number', 'rowIndex', 'row_id', 'row', 'r'];
function byName(list) {
  if (!list.every((o) => plainObject(o) && typeof o[firstOf(o, NAMES)] === 'string' && firstOf(o, ROWS) && (firstOf(o, ['cell_content', ...INSIDE]) || typeof o.formula === 'string'))) return null; const names = [...new Set(list.map((o) => o[firstOf(o, NAMES)].trim()))]; const rows = new Map(); if (names.length > 60 || names.length === list.length) return null;
  for (const o of list) { const r = String(o[firstOf(o, ROWS)]); if (!rows.has(r)) rows.set(r, names.map(() => '')); rows.get(r)[names.indexOf(o[firstOf(o, NAMES)].trim())] = inCell(hasKey(o, 'cell_content') && !o.formula ? o.cell_content : o); } return [names, ...rows.values()];
}
// -> rows of values, or the records as they are ([{ Name: 'Apple', Price: 1 }]: their keys are the columns)
function gridOf(x) {
  if (plainObject(x)) { const k = Object.keys(x); if (k.length && k.every((n) => /^[A-Z]{1,2}\d{1,5}$/i.test(n))) return byPlace(k.map((n) => ({ cell: n, value: inCell(x[n]) }))); const inner = HOLDS.find((n) => Array.isArray(x[n])); return inner ? gridOf(x[inner]) : []; }
  if (!Array.isArray(x)) return []; let list = x.filter((r) => r !== null && r !== undefined && (!Array.isArray(r) || r.length)); if (!list.length) return [];
  if (list.every((c) => placeOf(c) && (wrapped(c) || placeOf(c.cell_value)))) return byPlace(list);
  const named = byName(list); if (named) return named;
  list = list.flatMap((r) => { const k = plainObject(r) && ['data', 'rows', 'cells', 'values'].find((n) => Array.isArray(r[n]) && r[n].length && r[n].every(Array.isArray)); return k ? r[k] : Array.isArray(r) && r.length && r.every(Array.isArray) ? (r.length > 1 && r.filter((x) => x.length < 2).length * 2 > r.length ? [r.map((x) => (x.length < 2 ? x[0] ?? '' : x))] : r) : [r]; }); // (blocks with rows of their own, rows in one list too many; [["Apple"], [0.5], [10]] is one row, with each cell in a list)
  return list.map((r) => { if (Array.isArray(r)) return r.filter((c) => !plainObject(c) || wrapped(c) || !['row', 'height', 'style'].some((k) => hasKey(c, k)) || INSIDE.some((k) => hasKey(c, k))).map(inCell); if (!plainObject(r)) return null; const inner = ['cells', 'values', 'columns', 'data', 'row'].find((k) => Array.isArray(r[k])); return inner ? gridOf([r[inner]])[0] || [] : Object.fromEntries(Object.entries(r).map(([k, v]) => [k, inCell(v)])); }).filter((r) => r && (!Array.isArray(r) || r.length));
}
// How many values stand in what a model sent (not how they look, and not their places)
const LOOKS = /^(?:style|styles|format|formatting|type|width|height|align|alignment|bold|italic|colou?r|background|fill|font|border|merge|colspan|rowspan)$/i; const PLACES = /^(?:r|c|row|col|column|index|id|(?:row|col|column|header|formula)_?(?:index|number|row|id))$/i; const filled = (v) => v !== '' && v !== null && v !== undefined;
const sent = (x) => (Array.isArray(x) ? x.reduce((n, y) => n + sent(y), 0) : plainObject(x) ? Object.entries(x).reduce((n, [k, v]) => n + (LOOKS.test(k) || (PLACES.test(k) && typeof v !== 'object') ? 0 : sent(v)), 0) : filled(x) && typeof x !== 'boolean' ? 1 : 0);
// The value of a record for a column: by its name, by the key the column names, by nearly the same name ("price" for "Price ($)")
const bareName = (x) => String(x ?? '').toLowerCase().replace(/\([^)]*\)|[^\p{L}\p{N}]/gu, '');
const keysOf = (r, cols) => { const near = cols.map((c) => [c.name, c.key, c.field, c.id, c.accessor, c.dataIndex].find((k) => typeof k === 'string' && k && hasKey(r, k)) ?? Object.keys(r).find((k) => bareName(k) && bareName(k) === bareName(c.name))); const all = Object.keys(r); const oneOf = cols.length > 1 && all.every((k) => /^v(?:alue)?$/i.test(k) || LOOKS.test(k) || PLACES.test(k)); return near.some((k) => k !== undefined) || all.length !== cols.length || oneOf ? near : all; }; // (none fits, but just as many: in their order, when it isn't a single cell)
// One long list of cells instead of rows, as gemma4:e4b and qwen3.5:4b send it: [{ name: 'Apple', type: 'text' }, { name: '1.50', type: 'number' }, …]. With the names of the columns known it is the table row by row, when each column then holds one kind of value.
const KINDS = /^(?:text|string|number|integer|float|currency|percent|date|formula|header|boolean)$/i; const kindOf = (v) => (!filled(v) ? '' : typeof v === 'number' || /^(?:=|[-+$€£¥]?\d[\d.,]*\s?%?$)/.test(String(v).trim()) ? 'number' : 'text');
function oneCell(x, names) { if (!plainObject(x) || placeOf(x)) return undefined; const left = Object.entries(x).filter(([k, v]) => filled(v) && !LOOKS.test(k) && !(PLACES.test(k) && typeof v !== 'object')); if (!left.length) return wrapped(x) ? '' : undefined; const [k, v] = left[0]; return left.length === 1 && typeof v !== 'object' && (!names.includes(bareName(k)) || (KINDS.test(x.type ?? '') && !names.includes('type'))) ? v : undefined; }
function inRows(list, names) {
  const n = names.length; if (!Array.isArray(list) || n < 2 || !names.every(Boolean) || !list.length || list.length % n) return null; const cells = list.map((x) => oneCell(x, names)); if (cells.includes(undefined)) return null;
  const rows = Array.from({ length: list.length / n }, (_, i) => cells.slice(i * n, i * n + n)); const body = rows.length > 1 && rows[0].every((v) => kindOf(v) === 'text') ? rows.slice(1) : rows; const kinds = names.map((_, i) => [...new Set(body.map((r) => kindOf(r[i])).filter(Boolean))]);
  return kinds.every((k) => k.length <= 1) && new Set(kinds.flat()).size > 1 ? rows : null;
}
// A sheet in a wrapper of its own: { fields: { columns: […], rows: […] } } (gemma4:e4b), { sheet: {…} }, { sheets: {…} } without a list
const isSheet = (v) => plainObject(v) && ['columns', 'headers', 'rows'].some((k) => Array.isArray(v[k])); const unwrapped = (s) => { if (!plainObject(s) || isSheet(s) || HOLDS.some((k) => Array.isArray(s[k]))) return s; const one = (v) => (Array.isArray(v) && v.length === 1 ? v[0] : v); const inner = Object.entries(s).find(([, v]) => isSheet(one(v))); return inner ? { ...s, [inner[0]]: undefined, ...one(inner[1]) } : s; };
const heads = (r) => Array.isArray(r) && r.every((c) => typeof c === 'string' && c.trim() && !/^\s*[=\d]/.test(c));
function normSheet(raw, index, currency, L) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const lists = (o) => plainObject(o) && Object.keys(o).length > 0 && Object.values(o).every(Array.isArray) && !HOLDS.some((k) => hasKey(o, k));
  // Each column with its own values, as models write it as well: [{ header: 'Name', data: ['Apple', 'Pear'] }, …], or { Name: ['Apple', 'Pear'], … }
  const named = [s.columns, s.data, s.rows].find(lists); const given = named ? Object.entries(named).map(([name, data]) => ({ name, data })) : [s.columns, s.headers, s.fields].find((c) => Array.isArray(c) && c.length) || []; const nameOf = (c) => (Array.isArray(c) ? String(c[0] ?? '') : c && typeof c === 'object' ? String([c.name, c.title, c.header, c.label, c.text, c.field, c.key, c.column_name, c.value].find((v) => typeof v === 'string' && v.trim() && !/^\s*=/.test(v)) ?? '') : String(c ?? '')); const names = given.map((c) => bareName(nameOf(c)));
  const grids = HOLDS.filter((k) => s[k] && typeof s[k] === 'object' && !(k === 'data' && Array.isArray(s.rows) && s.rows.some(Array.isArray) && !s.cells)).map((k) => inRows(s[k], names) || gridOf(s[k])).filter((g) => g.length); if (grids.length > 1 && !(grids[0].length === 1 && heads(grids[0][0])) && grids[1].length === 1 && heads(grids[1][0])) grids.reverse(); // (names in one of them, values in the other)
  let rows = grids.slice(0, 2).every((g) => g.every(Array.isArray)) ? grids.slice(0, 2).flat() : grids[0] || [];
  const each = given.map((c) => (c && typeof c === 'object' ? [c.data, c.values, c.rows, c.cells].find(Array.isArray) : undefined)); if (each.some(Boolean) && (named || !rows.some((r) => r && typeof r === 'object'))) rows = Array.from({ length: Math.max(...each.map((l) => l?.length || 0)) }, (_, i) => each.map((l) => inCell(l?.[i])));
  let cols = given.map((c) => ({ ...(c && typeof c === 'object' ? c : {}), name: nameOf(c) }));
  if (rows.length && rows.every((r) => r && typeof r === 'object' && !Array.isArray(r))) {
    if (!cols.length) cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].map((name) => ({ name }));
    rows = rows.map((r) => { const at = keysOf(r, cols); return cols.map((_, i) => (at[i] === undefined ? '' : r[at[i]] ?? '')); });
  }
  rows = rows.filter(Array.isArray); const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase(); if (cols.length > 1 && rows.length > 1 && rows[0].length === cols.length && rows[0].every((v, i) => same(v, cols[i].name))) rows.shift(); // (the names again as the first row)
  if (!cols.length && rows.length > 1 && !rows[0].some((v) => kindOf(v) === 'number' && !/^(?:19|20)\d\d$/.test(String(v).trim()))) cols = rows.shift().map((name) => ({ name: String(name ?? '') }));
  const full = rows.filter((r) => r.some(filled)).length; const bare = !full && !cols.some((c) => c.name.trim()); // (nothing in it at all)
  // (rows with single cells among them: { count: 4, formula: { column: 3, row: 2, value: 15 } })
  const stray = names.some(Boolean) && HOLDS.some((k) => Array.isArray(s[k]) && s[k].some((r) => plainObject(r) && !placeOf(r) && Object.entries(r).some(([n, v]) => plainObject(v) && placeOf(v) && !names.includes(bareName(n)))));
  const lost = stray || !full && HOLDS.some((k) => (s[k] && typeof s[k] === 'object' ? sent(s[k]) > 0 : ['rows', 'data', 'cells'].includes(k) && !!s[k])); // (values were sent, and not one is in a row; or "rows": 5)
  const noNames = full > 0 && given.length > 0 && !names.some(Boolean) && !cols.some((c) => c.name.trim()); // ("columns": [{ "type": "number" }, …])
  const noRows = !full && !lost && !bare && !rows.length && !HOLDS.some((k) => hasKey(s, k)); // (names of columns, and not a word about rows: an empty table is "rows": [])
  const width = Math.max(cols.length, ...rows.map((r) => r.length), 1);
  const namedCols = cols.length; while (cols.length < width) cols.push({ name: fillIn(L.column, cols.length + 1) });
  cols = cols.slice(0, 60).map((c, i) => {
    const said = typeof c.formula === 'string' && c.formula.trim() ? c.formula : [c.expression, c.value].find((v) => typeof v === 'string' && /^\s*=\s*\S/.test(v)) || ''; const formula = said.trim() ? said.trim().replace(/^=?/, '=') : '';
    let type = String(c.type || '').toLowerCase();
    if (type === 'money' || type === 'price') type = 'currency';
    if (type === 'percentage') type = 'percent';
    if (type === 'int') type = 'integer';
    if (!COLUMN_TYPES.includes(type)) type = formula ? (inferType(c.name, []) === 'text' ? 'number' : inferType(c.name, [])) : inferType(c.name, rows.map((r) => r[i]));
    const total = String(c.total ?? '').toLowerCase();
    // A formula for the column, and a number in each row as well: what a model works out in its head is often wrong (gemma4:e4b: 0.5 * 10 = 0.5), so the formula counts. Not when a row leaves it out (an opening balance), and not in a row that has gaps (a total).
    const whole = formula ? rows.filter((r) => r.length && Array.from({ length: width }, (_, k) => k).every((k) => k === i || filled(r[k]))) : []; const both = whole.length > 0 && whole.every((r) => kindOf(r[i]) === 'number' && !/^\s*=/.test(String(r[i])));
    return { name: c.name || fillIn(L.column, i + 1), type, formula, both, width: Number(c.width) || 0, total: ['sum', 'average', 'avg', 'count', 'min', 'max', 'none'].includes(total) ? (total === 'avg' ? 'average' : total) : '', currency: c.currency || currency };
  });
  const name = String(s.name ?? s.title ?? fillIn(L.sheet, index + 1)).replace(/[\\/?*[\]:]/g, ' ').trim().replace(/^'+|'+$/g, '').trim().slice(0, 31).replace(/'+$/, '').trim() || fillIn(L.sheet, index + 1);
  // A money column that another column multiplies (a unit price) gets no automatic total: adding up prices means nothing.
  const multiplied = new Set(cols.flatMap((c) => (/\*/.test(c.formula) ? [...c.formula.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim().toLowerCase()) : [])));
  for (const c of cols) if (c.type === 'currency' && !c.total && multiplied.has(c.name.trim().toLowerCase())) c.total = 'none';
  const blank = full ? cols.filter((c, i) => i < namedCols && !c.formula && !rows.some((r) => filled(r[i]))).map((c) => c.name) : []; const numbers = cols.filter((c, i) => ['currency', 'number', 'integer'].includes(c.type) && rows.some((r) => filled(r[i]))).map((c) => c.name);
  return { name, bare, lost, noNames, noRows, blank, numbers, title: String(s.title ?? ''), subtitle: String(s.subtitle ?? ''), banner: s.banner, cols, rows: rows.slice(0, 20000).map((r) => cols.map((_, i) => r[i] ?? '')), totals: s.totals ?? s.total_row, notes: String(s.notes ?? '') };
}

// spec: { title, subtitle, style, type, banner, currency, accent, sheets: [{ name, title, subtitle, banner, columns: [{ name, type, formula, total }], rows: [[...]], totals }] }
export function buildXlsx(spec = {}) {
  const st = pickSheetStyle(spec.style ?? spec.template, spec.type, spec.accent);
  const accent = st.accent;
  const currency = String(spec.currency || '$').slice(0, 4);
  const lang = docLang(spec.language ?? spec.lang, specText(spec)); const L = labels(lang);
  const ea = eaFont(lang);
  const fontName = ea || st.font || 'Segoe UI';
  const headFontName = ea || st.headFont || fontName;
  const rawSheets = (Array.isArray(spec.sheets) && spec.sheets.length ? spec.sheets : [spec]).map(unwrapped).flatMap((s) => (Array.isArray(s?.sheets) && s !== spec && !s.columns && !s.rows && !s.data ? (s.sheets.length && s.sheets.every(placeOf) ? [{ ...s, sheets: undefined, cells: s.sheets }] : s.sheets) : [s])); // (a sheet with sheets in it: those are meant, or its cells)
  const seen = new Set();
  const sheets = rawSheets.slice(0, 20).map((s, i) => normSheet(s, i, currency, L)).filter((s) => s.cols.length && (s.rows.length || s.cols.some((c) => c.name))).map((s) => {
    let name = s.name; let k = 2;
    while (seen.has(name.toLowerCase())) {
      const suf = ` ${k++}`;
      name = `${s.name.slice(0, 31 - suf.length).replace(/'+$/, '').trim() || fillIn(L.sheet, 1)}${suf}`;
    }
    seen.add(name.toLowerCase());
    return { ...s, name };
  });
  if (!sheets.length) throw new Error('The spreadsheet needs at least one sheet with columns.');
  const title = String(spec.title || sheets[0].name).replace(/[*#`]/g, '').trim();

  // ---- styles, registered on demand
  const numFmts = []; const xfs = []; const xfKey = new Map();
  const fmtId = (code) => { if (!code) return 0; let i = numFmts.indexOf(code); if (i < 0) { numFmts.push(code); i = numFmts.length - 1; } return 164 + i; };
  const FONTS = { base: 0, head: 1, bold: 2, good: 3, warn: 4, bad: 5, title: 6, sub: 7 };
  const FILLS = { none: 0, head: 2, band: 3, total: 4, good: 5, warn: 6, bad: 7, banner: 8 };
  const BORDERS = { none: 0, row: 1, total: 2, banner: 3 };
  const xf = (o) => {
    const key = JSON.stringify(o);
    if (!xfKey.has(key)) { xfKey.set(key, xfs.length); xfs.push(o); }
    return xfKey.get(key);
  };
  xf({ font: 0, fill: 0, fmt: 0, border: 0 }); // default cell
  const numberFormat = (c) => {
    const cur = String(c.currency || '$').replace(/["\\]/g, '');
    const fmts = { text: '', status: '', number: '#,##0.00', integer: '#,##0', percent: '0.0%', date: 'yyyy-mm-dd', currency: `"${cur}"#,##0.00;[Red]-"${cur}"#,##0.00` };
    return own(fmts, c.type) || '';
  };

  // The row the table's first line of data is in (a title and a line under it stand above it in some styles). Whoever writes a formula counts from
  // row 2, unless the formulas show that the title was counted already.
  const firstOf = (sh) => (!(sh.banner ?? spec.banner ?? st.banner) ? 2 : String(sh.subtitle || spec.subtitle || '').replace(/[*`]/g, '').trim() ? 4 : 3);
  const movedOf = (sh) => { const by = firstOf(sh) - 2; if (!by) return 0; let counted = 0; sh.rows.forEach((r, i) => r.forEach((v) => { if (typeof v === 'string' && /^\s*[=＝]/.test(v)) for (const m of v.matchAll(/(?<![\p{L}\p{N}_.$!])\$?[A-Z]{1,3}(\d{1,7})(?![\p{L}\p{N}_.(!])/gu)) counted += Number(m[1]) === i + 2 + by ? 1 : Number(m[1]) === i + 2 ? -1 : 0; })); return counted > 0 ? 0 : by; };
  const moves = new Map(sheets.map((sh) => [sh.name.toLowerCase(), movedOf(sh)])); const names = sheets.map((s) => s.name); const unread = [];
  const sheetXml = sheets.map((sh) => {
    const n = sh.cols.length; const last = colLetter(n - 1);
    const letters = new Map(sh.cols.map((c, i) => [c.name.trim().toLowerCase(), colLetter(i)]));
    const said = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean); const near = (name) => { const w = said(name); const hits = sh.cols.flatMap((c, i) => (w.length && w.every((x) => said(c.name).includes(x)) ? [colLetter(i)] : [])); return hits.length === 1 ? hits[0] : null; }; // ([Price] for "Price (EUR)", when only one can be meant)
    const formulaAt = (f, row, each) => fileFormula(f, { row, each, moved: moves.get(sh.name.toLowerCase()), movedIn: (name) => moves.get(name.toLowerCase()) || 0, column: (name) => letters.get(name.toLowerCase()) || near(name), sheets: names });
    const widths = sh.cols.map((c) => Math.max(c.name.length + 4, 8));
    const out = [];
    const merges = [];
    const useBanner = sh.banner ?? spec.banner ?? st.banner;
    const bannerTitle = String(sh.title || title || sh.name).replace(/[*`]/g, '').trim();
    const bannerSub = String(sh.subtitle || spec.subtitle || '').replace(/[*`]/g, '').trim();
    let headerRow = 1;
    if (useBanner) {
      const tBorder = bannerSub ? BORDERS.none : BORDERS.banner;
      const tStyle = xf({ font: FONTS.title, fill: FILLS.banner, fmt: 0, border: tBorder, align: 'left' });
      const titleCells = sh.cols.map((_, i) => (i === 0 ? `<c r="A1" t="inlineStr" s="${tStyle}"><is><t xml:space="preserve">${xmlEsc(bannerTitle)}</t></is></c>` : `<c r="${colLetter(i)}1" s="${tStyle}"/>`)).join('');
      out.push(`<row r="1" ht="28" customHeight="1">${titleCells}</row>`);
      if (n > 1) merges.push(`A1:${last}1`);
      if (bannerSub) {
        const sStyle = xf({ font: FONTS.sub, fill: FILLS.banner, fmt: 0, border: BORDERS.banner, align: 'left' });
        const subCells = sh.cols.map((_, i) => (i === 0 ? `<c r="A2" t="inlineStr" s="${sStyle}"><is><t xml:space="preserve">${xmlEsc(bannerSub)}</t></is></c>` : `<c r="${colLetter(i)}2" s="${sStyle}"/>`)).join('');
        out.push(`<row r="2" ht="19" customHeight="1">${subCells}</row>`);
        if (n > 1) merges.push(`A2:${last}2`);
        headerRow = 3;
      } else {
        headerRow = 2;
      }
    }
    const dataStart = headerRow + 1;
    out.push(`<row r="${headerRow}" ht="${st.headerHeight}" customHeight="1">${sh.cols.map((c, i) => `<c r="${colLetter(i)}${headerRow}" t="inlineStr" s="${xf({ font: FONTS.head, fill: FILLS.head, fmt: 0, border: BORDERS.row, align: c.type === 'status' ? 'center' : c.type === 'text' ? 'left' : 'right', valign: true })}"><is><t xml:space="preserve">${xmlEsc(c.name)}</t></is></c>`).join('')}</row>`);
    sh.rows.forEach((r, ri) => {
      const row = ri + dataStart; const band = ri % 2 === 1;
      const cells = sh.cols.map((c, ci) => {
        const ref = `${colLetter(ci)}${row}`;
        let v = r[ci];
        const own = c.both && r.every(filled) ? v : ''; const each = (v === '' || v == null || own !== '') && !!c.formula; if (each) v = c.formula;
        const base = { font: FONTS.base, fill: band ? FILLS.band : FILLS.none, fmt: fmtId(numberFormat(c)), border: BORDERS.row };
        if (v === '' || v == null) return `<c r="${ref}" s="${xf(base)}"/>`;
        if (typeof v === 'string' && /^\s*[=＝]\s*\S/.test(v)) {
          const f = UNSAFE_FORMULA.test(v) ? '' : formulaAt(v, row, each); const circle = !!f && countsItself(f, ref, sh.name);
          if (f && !circle && !UNSAFE_FORMULA.test(f)) return `<c r="${ref}" s="${xf(base)}"><f>${xmlEsc(f)}</f></c>`;
          if (own !== '') v = own; else {
          if (!unread.some((u) => u.sheet === sh.name && u.formula === v)) unread.push({ sheet: sh.name, cell: ref, formula: v, unsafe: UNSAFE_FORMULA.test(v), ...(circle ? { circle } : {}) }); if (UNSAFE_FORMULA.test(v)) v = `'${v}`; return text(); } // (not on as a number: "=ROUND(D2)" is not 2)
        }
        function text() { widths[ci] = Math.max(widths[ci], Math.min(60, String(v).length + 2)); return `<c r="${ref}" t="inlineStr" s="${xf({ ...base, fmt: 0, wrap: String(v).length > 60 })}"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`; }
        if (c.type === 'status') {
          const tone = STATUS.find(([re]) => re.test(String(v).trim()))?.[1];
          widths[ci] = Math.max(widths[ci], String(v).length + 4);
          return `<c r="${ref}" t="inlineStr" s="${xf({ font: tone ? FONTS[tone] : FONTS.base, fill: tone ? FILLS[tone] : base.fill, fmt: 0, border: BORDERS.row, align: 'center' })}"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
        }
        if (c.type === 'text') return text();
        if (c.type === 'date') { const d = toDateSerial(v); if (d == null) return text(); widths[ci] = Math.max(widths[ci], 12); return `<c r="${ref}" s="${xf(base)}"><v>${d}</v></c>`; }
        if (typeof v !== 'number' && !/\d/.test(String(v))) return text();
        let num = parseNum(v);
        if (!Number.isFinite(num)) return text();
        if (c.type === 'percent' && (/%/.test(String(v)) || Math.abs(num) > 1.5)) num /= 100;
        if (c.type === 'integer') num = Math.round(num);
        if (!Number.isFinite(num)) return text();
        widths[ci] = Math.max(widths[ci], String(Math.round(Math.abs(num))).length + (c.type === 'currency' ? 8 : 5));
        return `<c r="${ref}" s="${xf(base)}"><v>${num}</v></c>`;
      }).join('');
      out.push(`<row r="${row}">${cells}</row>`);
    });
    // totals row
    const numeric = (c) => ['number', 'integer', 'currency', 'percent'].includes(c.type);
    const sheetTotals = sh.totals ?? st.totalsDefault;
    const wantTotals = sheetTotals !== false && sh.rows.length >= 2 && sh.cols.some((c) => (c.total && c.total !== 'none') || (sheetTotals === true && numeric(c)) || ['currency'].includes(c.type));
    const dataEnd = sh.rows.length ? dataStart + sh.rows.length - 1 : headerRow;
    let totalRow = 0;
    if (wantTotals) {
      totalRow = dataEnd + 1;
      let labelled = false;
      const cells = sh.cols.map((c, ci) => {
        const ref = `${colLetter(ci)}${totalRow}`;
        const cellSt = { font: FONTS.bold, fill: FILLS.total, fmt: fmtId(numberFormat(c)), border: BORDERS.total };
        const mode = c.total || (numeric(c) ? (c.type === 'percent' ? 'average' : 'sum') : '');
        const agg = { sum: 'SUM', average: 'AVERAGE', count: 'COUNT', min: 'MIN', max: 'MAX' };
        if (numeric(c) && mode && mode !== 'none' && own(agg, mode)) return `<c r="${ref}" s="${xf(cellSt)}"><f>${agg[mode]}(${colLetter(ci)}${dataStart}:${colLetter(ci)}${dataEnd})</f></c>`;
        if (!labelled && !numeric(c)) { labelled = true; return `<c r="${ref}" t="inlineStr" s="${xf({ ...cellSt, fmt: 0 })}"><is><t>${xmlEsc(L.total)}</t></is></c>`; }
        return `<c r="${ref}" s="${xf({ ...cellSt, fmt: 0 })}"/>`;
      }).join('');
      out.push(`<row r="${totalRow}" ht="21" customHeight="1">${cells}</row>`);
    }
    const colsXml = sh.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(8, c.width || widths[i] * 1.12)).toFixed(1)}" customWidth="1"/>`).join('');
    sh.headerRow = headerRow;
    sh.dataEnd = dataEnd;
    sh.totalRow = totalRow; sh.from = dataStart;
    const mergeXml = merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF${accent}"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${Math.max(headerRow, totalRow || dataEnd)}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${headerRow}" topLeftCell="A${dataStart}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${dataStart}" sqref="A${dataStart}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="${st.rowHeight}" customHeight="1"/><cols>${colsXml}</cols><sheetData>${out.join('')}</sheetData>${sh.rows.length ? `<autoFilter ref="A${headerRow}:${last}${dataEnd}"/>` : ''}${mergeXml}<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  });

  const color = (c) => `<color rgb="FF${hex(c)}"/>`;
  const font = (c, bold, size = 10, name = fontName) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/>${color(c)}<name val="${xmlEsc(name)}"/><family val="2"/></font>`;
  const fill = (c) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${hex(c)}"/><bgColor indexed="64"/></patternFill></fill>`;
  const line = mix(accent, 'FFFFFF', 0.8);
  const vline = mix(accent, 'FFFFFF', 0.88);
  const side = (name, c, style = 'thin') => `<${name} style="${style}">${color(c)}</${name}>`;
  const rowBorder = st.grid ? `<border>${side('left', vline)}${side('right', vline)}<top/>${side('bottom', line)}<diagonal/></border>` : `<border><left/><right/><top/>${side('bottom', line)}<diagonal/></border>`;
  const totalBorder = `<border><left/><right/>${side('top', accent, 'medium')}${side('bottom', accent, st.accountingTotal ? 'double' : 'thin')}<diagonal/></border>`;
  const bannerBorder = `<border><left/><right/><top/>${side('bottom', accent, 'medium')}<diagonal/></border>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${numFmts.length ? `<numFmts count="${numFmts.length}">${numFmts.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xmlEsc(c)}"/>`).join('')}</numFmts>` : ''}<fonts count="8">${font('1F1F1F')}${font('FFFFFF', true, 10, headFontName)}${font('1F1F1F', true)}${font('166534', true)}${font('92400E', true)}${font('991B1B', true)}${font(accent, true, 14, headFontName)}${font('555555', false, 9.5)}</fonts><fills count="9"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill(accent)}${fill(mix(accent, 'FFFFFF', 0.95))}${fill(mix(accent, 'FFFFFF', 0.86))}${fill('DCFCE7')}${fill('FEF3C7')}${fill('FEE2E2')}${fill(mix(accent, 'FFFFFF', 0.93))}</fills><borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border>${rowBorder}${totalBorder}${bannerBorder}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.map((o) => `<xf numFmtId="${o.fmt}" fontId="${o.font}" fillId="${o.fill}" borderId="${o.border}" xfId="0"${o.fmt ? ' applyNumberFormat="1"' : ''} applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${o.align ? ` horizontal="${o.align}"` : ''}${o.wrap ? ' wrapText="1"' : ''}/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const definedNames = sheets.map((s, i) => (s.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xmlEsc(s.name.replace(/'/g, "''"))}'!$A$${s.headerRow}:$${colLetter(s.cols.length - 1)}$${s.dataEnd}</definedName>` : '')).join('');
  const files = [
    { name: '[Content_Types].xml', data: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(title)}</dc:title><dc:creator>Comedy Harness</dc:creator><dc:language>${langTag(lang)}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>` },
    { name: 'xl/workbook.xml', data: `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${definedNames ? `<definedNames>${definedNames}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: stylesXml },
    ...sheetXml.map((data, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data })),
  ];
  return { buffer: zip(files), title, style: st.name, language: lang, unread, empty: sheets.every((s) => s.bare), lost: sheets.filter((s) => s.lost).map((s) => s.name), noRows: sheets.filter((s) => s.noRows).map((s) => s.name), noNames: sheets.filter((s) => s.noNames).map((s) => s.name), sheets: sheets.map((s) => ({ name: s.name, columns: s.cols.map((c) => `${c.name} (${c.type}${c.formula ? ', formula' : ''})`), rows: s.rows.length, totals: !!s.totalRow, from: s.from, blank: s.blank, numbers: s.numbers, cells: s.rows.reduce((n, r) => n + r.filter(filled).length, 0) })) };
}

export const SHEET_GUIDE = `Each sheet: { name, columns: [{ name, type, formula, total }], rows: [[cell, ...], ...], subtitle }.
Example: {"title": "Fruits", "sheets": [{"name": "Fruits", "columns": [{"name": "Name"}, {"name": "Price"}, {"name": "Count"}, {"name": "Total", "formula": "=[Price]*[Count]"}], "rows": [["Apple", 1.5, 10], ["Pear", 2, 4]]}]}
style: ${Object.keys(SHEET_STYLES).join(' | ')} (modern = crimson ledger, finance = navy accounting grid + double-underline totals, tracker = blue sprint/project tracker, technical = forest green #15803D ops/engineering sheet with banner, executive = teal scorecard with banner).
Column types: ${COLUMN_TYPES.join(' | ')} (left out = worked out from the values). Numbers go in as plain numbers (1200.5, not "$1,200.50"); percent as 0.25 or "25%"; dates as "2026-03-31".
A column "formula" is written once and applied to every row, using [Column Name] for another column in the same row, e.g. "= [Price] * [Quantity]". A single cell may also hold its own "=..." formula: the first row of data is row 2 (a title above the table is counted for you).
"total": sum | average | count | min | max | none. Money columns get a totals row automatically; set "totals": false on the sheet to leave it out.
Give real, specific rows, not placeholders.`;
