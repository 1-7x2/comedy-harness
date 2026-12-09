// Office files (2026-12-04): every slide layout builds in every theme, the files are well-formed, and the words the
// builders write themselves ("Key insights", "Page 1 of 3", "Total") follow the file's language. Also how the app picks
// that language for a request and tells the model, and the translated "is ready" reply.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPptx, normalizeDeck, pickTheme, LAYOUTS, THEMES, LAYOUT_GUIDE } from '../../lib/office/pptx.js';
import { buildDocx, DOC_STYLES, DOC_GUIDE } from '../../lib/office/docx.js';
import { buildXlsx, SHEET_STYLES, pickSheetStyle, SHEET_GUIDE } from '../../lib/office/xlsx.js';
import { DOC_LANGS, docLang, labels, specText } from '../../lib/office/lang.js';
import { unzipTo } from '../../lib/plugins.js';
import { docLanguage, askedLanguage, specPrompt, studioReply, STUDIO_WORKING, OFFICE_NAME } from '../../public/studio.js';
import { addPack, localize } from '../../public/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-office-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let unzips = 0;
const unpack = (buf) => { const dir = path.join(tmp, String(unzips++)); fs.mkdirSync(dir); unzipTo(buf, dir); return dir; };
const read = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
// Every opened tag is closed, in order (enough to catch a broken template).
function balanced(xml) {
  const stack = [];
  for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]);
  }
  return stack.length === 0;
}

const SLIDES = [
  { layout: 'title', title: 'The World of Cheese', subtitle: 'From milk to wheel' },
  { layout: 'title', variant: 'center', title: 'Centre title' },
  { layout: 'title', variant: 'split', title: 'Split title', subtitle: 'A short tour', bullets: ['One', 'Two'] },
  { layout: 'section', title: 'How it is made', subtitle: 'Five steps' },
  { layout: 'agenda', items: [{ title: 'Origins', desc: 'Where it began' }, 'How it is made', 'Tasting'] },
  { layout: 'bullets', title: 'Why people love it', bullets: ['Rich in protein', 'Thousands of styles', 'Keeps for months'] },
  { layout: 'bullets', variant: 'cards', title: 'Families', bullets: ['Fresh: eaten young', 'Hard: aged for months', 'Blue: veined with mould'] },
  { layout: 'bullets', variant: 'numbered', title: 'Storing it', bullets: ['Wrap it in paper', 'Keep it cold'] },
  { layout: 'two_column', title: 'Cow or goat', left_title: 'Cow', left_bullets: ['Mild'], right_title: 'Goat', right_bullets: ['Tangy'] },
  { layout: 'comparison', title: 'Brie or cheddar', columns: [{ title: 'Brie', points: ['Soft'] }, { title: 'Cheddar', points: ['Firm'], highlight: true }] },
  { layout: 'comparison', title: 'Every day?', pros: ['Protein'], cons: ['Salt'] },
  { layout: 'stats', title: 'Numbers', stats: [{ value: '1,800+', label: 'Kinds', trend: '+3%' }, { value: '22 kg', label: 'Per person' }] },
  { layout: 'big_number', title: 'Mozzarella', value: '45%', label: 'of US cheese', desc: 'Mostly pizza' },
  { layout: 'chart', title: 'Per person', chart: { type: 'column', categories: ['DK', 'IS', 'FI'], series: [{ name: 'kg', values: [28, 27, 27] }] }, insights: ['Nordics lead'] },
  { layout: 'chart', title: 'Share', chart: { type: 'donut', categories: ['Hard', 'Soft'], series: [{ values: ['60%', '40%'] }] } },
  { layout: 'chart', title: 'Trend', chart: { type: 'line', categories: ['2023', '2024'], series: [{ name: 'EU', values: [10, 11] }, { name: 'US', values: [6, 7] }] } },
  { layout: 'chart', title: 'Channels', chart: { type: 'bar', categories: ['Shops', 'Online'], series: [{ values: ['62%', '12%'] }] } },
  { layout: 'chart', title: 'Stacked', chart: { type: 'stacked', categories: ['2023', '2024'], series: [{ name: 'A', values: [3, 4] }, { name: 'B', values: [2, -1] }] } },
  { layout: 'dashboard', title: 'Shop', stats: [{ value: '$48K', label: 'Sales', trend: '+12%' }, { value: '1,240', label: 'Customers' }], chart: { type: 'area', categories: ['Jan', 'Feb'], series: [{ values: [32, 48] }] }, insights: ['Growing'] },
  { layout: 'table', title: 'By country', columns: ['Country', 'Cheese', 'Kg'], rows: [['France', 'Brie', '27'], ['Italy', 'Parmesan', '23']] },
  { layout: 'steps', title: 'Steps', steps: [{ title: 'Warm', desc: 'To 32°C' }, { title: 'Set' }, { title: 'Cut' }] },
  { layout: 'steps', variant: 'vertical', title: 'Ricotta', steps: ['Heat: almost boiling', 'Acid: add lemon'] },
  { layout: 'timeline', title: 'History', timeline: [{ year: '5500 BC', title: 'First cheese' }, { year: '1851', title: 'First factory' }] },
  { layout: 'timeline', variant: 'alternating', title: 'Ageing', timeline: ['Day 1: Pressed', 'Month 3: Mild', 'Year 1: Sharp'] },
  { layout: 'roadmap', title: 'Plan', phases: [{ name: 'Plan', period: 'Q1', items: ['Find a shop'] }, { name: 'Open', items: ['Launch'] }] },
  { layout: 'features_grid', title: 'Great cheese', features: [{ title: 'Milk', desc: 'From healthy animals' }, { title: 'Time' }] },
  { layout: 'swot', title: 'SWOT', swot: { strengths: ['Staff'], weaknesses: ['Prices'], opportunities: ['Online'], threats: ['Costs'] } },
  { layout: 'matrix', title: 'Uses', x_axis: 'Flavour', y_axis: 'Meltiness', quadrants: ['Mild melters: gouda', 'Bold melters: gruyère', 'Mild slicers: edam', 'Bold slicers: cheddar'] },
  { layout: 'funnel', title: 'Visitors', stages: [{ label: 'Walk in', value: '1,000' }, { label: 'Taste', value: '600' }, { label: 'Buy', value: '300' }] },
  { layout: 'progress', title: 'Survey', bars: [{ label: 'Variety', value: 92 }, { label: 'Prices', value: 61 }] },
  { layout: 'pricing', title: 'Plans', pricing: [{ name: 'Taster', price: '$19', features: ['Two cheeses'] }, { name: 'Lover', price: '$39', highlight: true, features: ['Four cheeses'] }] },
  { layout: 'team', title: 'Team', team: [{ name: 'Ana Silva', role: 'Maker' }, { name: 'Ben Ortiz', role: 'Buyer' }] },
  { layout: 'quote', quote: { quote: 'A meal without cheese is a day without sun.', author: 'Someone' } },
  { layout: 'spotlight', title: 'Parmesan', media_title: 'Aged 12 months', bullets: ['Five provinces', '40 kg wheels'] },
  { layout: 'statement', statement: 'Good cheese is milk, salt and time.', variant: 'accent' },
  { layout: 'checklist', title: 'Party', checklist: [{ text: 'Pick cheeses', done: true }, { text: 'Buy bread', owner: 'Sam' }] },
  { layout: 'qa', title: 'Questions', qa: [{ q: 'Rind?', a: 'Often yes' }, { q: 'Mould?', a: 'Cut it off' }] },
  { layout: 'image', title: 'A picture that is not there is drawn as a statement', image: 'missing.png' },
  { layout: 'closing', title: 'Thanks', bullets: ['Taste first'], cta: 'Questions?' },
];
const NEW = [
  { layout: 'cycle', title: 'The cycle', center: 'One year', stages: ['Milk', 'Curd', 'Press', 'Age'] },
  { layout: 'pyramid', title: 'What matters', levels: ['Craft', 'Ageing', 'Milk'] },
  { layout: 'venn', title: 'Pairings', sets: ['Salty', 'Sweet', 'Crunchy'], overlap: 'The perfect bite' },
  { layout: 'gantt', title: 'Opening', periods: ['Jan', 'Feb', 'Mar'], tasks: [{ name: 'Find a shop', start: 'Jan', end: 'Feb' }, { name: 'Open', start: 3, end: 3, owner: 'Ana' }] },
  { layout: 'before_after', title: 'Storing', before: { points: ['Cling film'] }, after: { points: ['Cheese paper'] } },
  { layout: 'hierarchy', title: 'Families', root: { title: 'Cheese' }, children: [{ title: 'Fresh', items: ['Ricotta'] }, { title: 'Hard', items: ['Cheddar'] }] },
];

test('every layout the guide lists has a renderer, and the guide names every layout', () => {
  assert.equal(LAYOUTS.length, 34);
  for (const l of LAYOUTS) assert.match(LAYOUT_GUIDE, new RegExp(`^- ${l}:`, 'm'), `${l} is in the guide`);
  const asked = new Set([...SLIDES, ...NEW].map((s) => s.layout));
  for (const l of LAYOUTS) assert.ok(asked.has(l), `${l} is covered by this check`);
});

test('every layout builds in every theme: well-formed slides, no NaN or undefined, the layout kept', () => {
  for (const theme of Object.keys(THEMES)) {
    for (const slides of [SLIDES, [SLIDES[0], ...NEW]]) {
      const out = buildPptx({ title: 'Cheese', theme, slides });
      assert.equal(out.theme, THEMES[theme].name);
      assert.deepEqual(out.slides.map((s) => s.layout), slides.map((s) => s.layout), `${theme}: no slide fell back to another layout`);
      const dir = unpack(out.buffer);
      for (let i = 1; i <= slides.length; i++) {
        const xml = read(dir, `ppt/slides/slide${i}.xml`);
        assert.ok(balanced(xml), `${theme} slide ${i} (${slides[i - 1].layout}) is well-formed`);
        assert.doesNotMatch(xml, /NaN|undefined|Infinity/, `${theme} slide ${i} (${slides[i - 1].layout})`);
      }
    }
  }
});

test('slides that lack what their layout needs become plain slides, and a deck stops at 40 slides', () => {
  const deck = normalizeDeck({ title: 'T', slides: [{ layout: 'title', title: 'T' }, { layout: 'venn', title: 'Only one', sets: ['A'], bullets: ['x', 'y'] }, { layout: 'gantt', title: 'No periods', tasks: [{ name: 'a', start: 1 }] }] });
  assert.deepEqual(deck.slides.map((s) => s.layout), ['title', 'bullets', 'statement']);
  const many = buildPptx({ title: 'Long', slides: Array.from({ length: 60 }, (_, i) => ({ layout: 'bullets', title: `S${i}`, bullets: ['a', 'b'] })) });
  assert.equal(many.slides.length, 40);
});

test('the builder writes its own words in the deck language, and tags the text with it', () => {
  const id = buildPptx({ title: 'Keju', language: 'id', slides: [{ layout: 'title', title: 'Keju' }, { layout: 'swot', swot: { strengths: ['Staf ahli'], weaknesses: ['Harga'], opportunities: ['Online'], threats: ['Biaya'] } }, { layout: 'chart', chart: { type: 'donut', categories: ['A', 'B'], series: [{ values: [3, 4] }] }, insights: ['Naik'] }, { layout: 'closing' }] });
  assert.equal(id.language, 'id');
  const d = unpack(id.buffer);
  const swot = read(d, 'ppt/slides/slide2.xml');
  for (const w of ['Kekuatan', 'Kelemahan', 'Peluang', 'Ancaman', 'lang="id-ID"']) assert.ok(swot.includes(w), w);
  assert.doesNotMatch(swot, /Strengths|lang="en-US"/);
  assert.ok(read(d, 'ppt/slides/slide3.xml').includes(labels('id').keyInsights));
  assert.ok(read(d, 'ppt/slides/slide4.xml').includes('Terima kasih'));
  assert.equal(id.slides[1].title, labels('id').titles.swot, 'a missing title gets a fallback in the deck language');
  // Japanese: the East Asian font and tag; long text without spaces still wraps and shrinks to fit
  const ja = buildPptx({ title: 'チーズの世界', slides: [{ layout: 'title', title: 'チーズの世界' }, { layout: 'bullets', title: 'チーズが愛される理由', bullets: ['タンパク質とカルシウムが豊富で、毎日の食事にとても役立ちます', '何千もの種類があり、フレッシュなものから熟成したものまで楽しめます'] }] });
  assert.equal(ja.language, 'ja');
  const jx = read(unpack(ja.buffer), 'ppt/slides/slide2.xml');
  assert.ok(jx.includes('lang="ja-JP"') && jx.includes('<a:ea typeface="Yu Gothic UI"/>'));
});

test('the document language: what the text is written in, the requested one when the text cannot tell', () => {
  assert.equal(docLang('', 'Keju adalah makanan yang dibuat dari susu dan sangat disukai di banyak negara.'), 'id');
  assert.equal(docLang('id', 'Cheese is a food made from milk and it is loved in many countries.'), 'en', 'English text keeps English labels');
  assert.equal(docLang('id', 'Anggaran Toko Keju'), 'id', 'too little to tell: the requested language');
  assert.equal(docLang('', '奶酪是由牛奶制成的食品'), 'zh');
  assert.equal(docLang('', 'Сыр делают из молока'), 'ru');
  assert.equal(docLang('es', ''), 'es');
  assert.match(specText({ title: 'Keju', theme: 'harvest', slides: [{ layout: 'swot', title: 'Analisis' }] }), /Keju[\s\S]*Analisis/);
});

test('Word: cover, contents, letter words, dates and page numbers in the document language', () => {
  const content = '# Pendahuluan\n\nKeju adalah makanan yang dibuat dari susu dan disukai di banyak negara.\n\n## Jenis\n\n- Keju segar\n- Keju keras\n\n# Penutup\n\nTerima kasih sudah membaca laporan ini.';
  const out = buildDocx({ title: 'Laporan Keju', type: 'report', cover: true, toc: true, summary: ['Produksi naik 2%.'], content, date: '' });
  assert.equal(out.language, 'id');
  const d = unpack(out.buffer);
  const doc = read(d, 'word/document.xml'); const foot = read(d, 'word/footer1.xml'); const styles = read(d, 'word/styles.xml');
  for (const part of [doc, foot, styles, read(d, 'word/numbering.xml')]) assert.ok(balanced(part));
  assert.ok(doc.includes('LAPORAN') && doc.includes('RINGKASAN') && doc.includes('Daftar isi'), 'cover tag, summary and contents in Indonesian');
  assert.ok(foot.includes('Halaman ') && foot.includes(' dari ') && foot.includes('PAGE') && foot.includes('NUMPAGES'));
  assert.ok(styles.includes('w:val="id-ID"'));
  const memo = buildDocx({ title: 'Rapat', type: 'memo', to: 'Tim', from: 'Ana', content: 'Rapat besok jam sembilan di ruang kecil dan semua harus datang.' });
  const mx = read(unpack(memo.buffer), 'word/document.xml');
  assert.ok(mx.includes('Kepada:') && mx.includes('Dari:') && mx.includes('Perihal:'));
  const ja = buildDocx({ title: '報告書', content: 'チーズは牛乳から作られる食品です。世界中で愛されています。' });
  assert.equal(ja.language, 'ja');
  assert.ok(ja.words > 20, 'Japanese counts characters, not spaces');
  assert.ok(read(unpack(ja.buffer), 'word/styles.xml').includes('w:eastAsia="Yu Gothic UI"'));
  const en = buildDocx({ title: 'Report', content: 'Cheese is a food that is made from milk.' });
  assert.ok(read(unpack(en.buffer), 'word/footer1.xml').includes('Page '));
});

test('Excel: totals, default names and status colours in the workbook language; unit prices are not added up', () => {
  const id = buildXlsx({ title: 'Anggaran', language: 'id', sheets: [{ name: 'Anggaran', columns: [{ name: 'Barang' }, { name: 'Harga' }, { name: 'Jumlah' }, { name: 'Subtotal', formula: '= [Harga] * [Jumlah]', type: 'currency' }, { name: 'Status' }], rows: [['Cheddar', 85000, 3, '', 'Lunas'], ['Brie', 120000, 2, '', 'Terlambat']] }, { columns: ['A', 'B'], rows: [['x', 'y']] }] });
  assert.equal(id.language, 'id');
  assert.deepEqual(id.sheets.map((s) => s.name), ['Anggaran', 'Lembar2']);
  assert.deepEqual(id.sheets[0].columns, ['Barang (text)', 'Harga (currency)', 'Jumlah (integer)', 'Subtotal (currency, formula)', 'Status (status)']);
  const d = unpack(id.buffer); const sheet = read(d, 'xl/worksheets/sheet1.xml');
  assert.ok(balanced(sheet) && balanced(read(d, 'xl/styles.xml')));
  assert.ok(sheet.includes('<t>Total</t>'));
  assert.ok(!sheet.includes('SUM(B2:B3)'), 'the unit price column has no total');
  assert.ok(sheet.includes('SUM(D2:D3)'), 'the subtotal column has one');
  const styleOf = (ref) => Number(new RegExp(`<c r="${ref}"[^>]*s="(\\d+)"`).exec(sheet)[1]);
  assert.notEqual(styleOf('E2'), styleOf('E3'), 'paid and late get different colours');
  const de = buildXlsx({ sheets: [{ name: 'Kosten', columns: ['Artikel', 'Preis', 'Status'], rows: [['Käse aus der Schweiz', 3, 'erledigt'], ['Brot für den Tisch', 4, 'offen']] }] });
  assert.equal(de.language, 'de');
  assert.ok(read(unpack(de.buffer), 'xl/worksheets/sheet1.xml').includes('<t>Gesamt</t>'));
  assert.deepEqual(de.sheets[0].columns, ['Artikel (text)', 'Preis (currency)', 'Status (status)']);
});

test('the language a file is written in: one the user names, else the one they wrote in', () => {
  assert.equal(docLanguage('buat presentasi tentang keju'), 'id');
  assert.equal(docLanguage('buat presentasi keju dalam bahasa Inggris'), 'en');
  assert.equal(docLanguage('buat presentasi tentang bahasa Inggris'), 'id', 'a deck about English is not a request for English');
  assert.equal(docLanguage('make a deck about cheese in Indonesian'), 'id');
  assert.equal(docLanguage('make it in Indonesian, not in English'), 'id', 'the first named language');
  assert.equal(docLanguage('make a ppt about cheese'), 'en');
  assert.equal(docLanguage('haz una presentación sobre el queso'), 'es');
  assert.equal(docLanguage('eine Präsentation über Käse auf Englisch'), 'en');
  assert.equal(docLanguage('チーズのプレゼンを作って'), 'ja');
  assert.equal(docLanguage('d20 cheese', 'zh-CN'), 'zh', 'nothing to tell from: the reply language');
  assert.equal(askedLanguage('a report on cheese'), null);
  for (const kind of ['pptx', 'docx', 'xlsx']) assert.match(specPrompt(kind, {}, null, 'id'), /Language: write every piece of text .* in Indonesian/);
});

test('while it works the app says "the document", and the ready reply is translated, detail and all', () => {
  assert.deepEqual(STUDIO_WORKING.docx, ['Writing', 'the document']);
  assert.equal(OFFICE_NAME.docx, 'document');
  const pack = (c) => JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${c}.json`), 'utf8')).strings;
  addPack('id', pack('id'));
  const ready = (type, detail) => studioReply({ kind: 'file', type, title: 'Keju', detail, path: 'C:\\Docs\\Keju.x' });
  assert.equal(localize(ready('pptx', '12 slides · Harvest'), 'id'), 'Presentasi **Keju** milikmu sudah siap (12 slide · Harvest). Tersimpan di `C:\\Docs`; pakai **Buka** di atas untuk melihatnya. Beri tahu aku apa yang perlu diubah dan akan kubuat ulang.');
  assert.match(localize(ready('xlsx', '1 sheet · 3 rows'), 'id'), /^Spreadsheet \*\*Keju\*\* milikmu sudah siap \(1 lembar · 3 baris\)/);
  assert.match(localize(ready('docx', '640 words · Modern'), 'id'), /^Dokumen \*\*Keju\*\* milikmu sudah siap \(640 kata · Modern\)/);
  assert.equal(localize('Excel · 1 sheet · 3 rows', 'id'), 'Excel · 1 lembar · 3 baris', 'the file card line, piece by piece');
  assert.match(localize(`Updated.\n\n${ready('docx', '640 words · Modern')}`, 'id'), /^Diperbarui\.\n\nDokumen/);
});

test('PowerPoint themes are dark-only and removed light theme requests fall back safely', () => {
  const ids = Object.keys(THEMES);
  assert.equal(ids.length, 7);
  for (const t of Object.values(THEMES)) assert.equal(t.dark, true, `${t.id} must be dark`);
  for (const removed of ['spotlight', 'boardroom', 'harvest', 'paper', 'mono', 'blush', 'playful']) {
    assert.equal(THEMES[removed], undefined, `${removed} light theme is removed`);
    assert.doesNotMatch(LAYOUT_GUIDE, new RegExp(`Themes:.*\\b${removed}\\b`));
    const fallback = pickTheme(removed);
    assert.ok(fallback && fallback.dark === true, `requesting removed theme "${removed}" falls back to a dark theme`);
  }
  assert.equal(pickTheme('light').dark, true);
  assert.equal(pickTheme('', 'kids birthday party').dark, true);
  assert.equal(pickTheme('', 'corporate boardroom proposal').dark, true);
  assert.equal(pickTheme('', 'artisan cheese recipe').dark, true);
  // Whole-word hints must not match inside longer words, while standalone words and stem prefixes still match.
  assert.equal(pickTheme('', 'seasonal recap').id, 'comedy_noir');
  assert.equal(pickTheme('', 'paid invoice').id, 'comedy_noir');
  assert.equal(pickTheme('', 'rapid growth').id, 'comedy_noir');
  assert.equal(pickTheme('', 'gitless workflow').id, 'comedy_noir');
  assert.equal(pickTheme('', 'deep sea currents').id, 'ocean');
  assert.equal(pickTheme('', 'ai agent roadmap').id, 'amethyst');
  assert.equal(pickTheme('', 'rest api and git').id, 'terminal');
  assert.equal(pickTheme('', 'financial results').id, 'midnight');
  assert.equal(pickTheme('', 'sustainable agriculture').id, 'evergreen');
  assert.equal(pickTheme('', 'artisan bakery').id, 'ember');
});

test('Excel ships 5 templates including Technical Guide green (#15803D) with well-formed banner and accounting sheets', () => {
  const ids = Object.keys(SHEET_STYLES);
  assert.deepEqual(ids, ['modern', 'finance', 'tracker', 'technical', 'executive']);
  assert.equal(SHEET_STYLES.technical.accent, DOC_STYLES.technical.accent);
  assert.equal(SHEET_STYLES.technical.accent, '15803D');
  assert.equal(pickSheetStyle('green').id, 'technical');
  for (const id of ids) assert.match(SHEET_GUIDE, new RegExp(`\\b${id}\\b`), `${id} is in SHEET_GUIDE`);

  for (const style of ids) {
    const out = buildXlsx({
      title: `Sheet ${style}`,
      subtitle: 'Q4 verification',
      style,
      sheets: [{
        name: 'Summary',
        columns: [{ name: 'Item' }, { name: 'Units', type: 'integer' }, { name: 'Unit Cost', type: 'currency' }, { name: 'Total', type: 'currency', formula: '= [Units] * [Unit Cost]' }, { name: 'Status', type: 'status' }],
        rows: [['Alpha', 4, 25, '', 'Done'], ['Beta', 6, 40, '', 'Blocked']],
        totals: true,
      }],
    });
    assert.equal(out.style, SHEET_STYLES[style].name);
    const dir = unpack(out.buffer);
    const sheet = read(dir, 'xl/worksheets/sheet1.xml');
    const styles = read(dir, 'xl/styles.xml');
    const wb = read(dir, 'xl/workbook.xml');
    for (const xml of [sheet, styles, wb]) {
      assert.ok(balanced(xml), `${style}: XML is balanced`);
      assert.doesNotMatch(xml, /NaN|undefined|Infinity/, `${style}: no NaN/undefined`);
    }
    assert.ok(sheet.includes(`rgb="FF${SHEET_STYLES[style].accent}"`), `${style}: accent applied`);
    if (SHEET_STYLES[style].banner) {
      assert.ok(sheet.includes('<mergeCells'), `${style}: banner merges title/subtitle cells`);
      assert.ok(sheet.includes('SUM(D4:D5)'), `${style}: totals formula accounts for banner rows`);
      assert.ok(sheet.includes('autoFilter ref="A3:E5"'), `${style}: autoFilter starts on header row 3`);
    }
    if (SHEET_STYLES[style].accountingTotal) {
      assert.ok(styles.includes('style="double"'), `${style}: accounting double-underline total border`);
    }
  }
});

test('Word ships 10 document styles across types with localized labels in all 10 languages', () => {
  const ids = Object.keys(DOC_STYLES);
  assert.equal(ids.length, 10);
  for (const id of ['executive', 'editorial', 'slate']) assert.ok(DOC_STYLES[id], `${id} style exists`);
  for (const id of ids) assert.match(DOC_GUIDE, new RegExp(`\\b${id}\\b`), `${id} is in DOC_GUIDE`);

  const samples = [
    { style: 'executive', type: 'brief', title: 'Q4 Brief', subtitle: 'Summary', author: 'Maya', summary: ['Key takeaway.'] },
    { style: 'editorial', type: 'case_study', title: 'Case Study', subtitle: 'How they scaled', author: 'Elena' },
    { style: 'slate', type: 'sop', title: 'Incident SOP', to: 'SRE Team', from: 'Ops', subject: 'Failover steps' },
  ];
  for (const s of samples) {
    const out = buildDocx({ ...s, content: '## Overview\n\nDetailed paragraph.\n\n| Metric | Value |\n| --- | --- |\n| Uptime | 99.99% |' });
    assert.equal(out.style, DOC_STYLES[s.style].name);
    const dir = unpack(out.buffer);
    for (const part of ['word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/footer1.xml']) {
      const xml = read(dir, part);
      assert.ok(balanced(xml), `${s.style} ${part} is balanced`);
      assert.doesNotMatch(xml, /NaN|undefined|Infinity/, `${s.style} ${part}`);
    }
  }
  for (const style of ids) {
    const out = buildDocx({ title: `Doc ${style}`, style, content: '# Intro\n\nBody text.' });
    assert.equal(out.style, DOC_STYLES[style].name);
    assert.ok(balanced(read(unpack(out.buffer), 'word/document.xml')));
  }
  for (const lang of DOC_LANGS) {
    const L = labels(lang);
    for (const t of ['brief', 'editorial', 'case_study', 'newsletter', 'sop', 'spec', 'minutes']) {
      assert.ok(L.types[t], `${lang} has localized document type "${t}"`);
    }
  }
});

test('PowerPoint tags do not overlap KPI numbers, and all dark themes use consistent white ink', () => {
  // 1. Every dark theme matches comedy_noir white-on-accent polarity across ramps, SWOT, columns, before/after, and gantt.
  for (const [id, t] of Object.entries(THEMES)) {
    assert.equal(t.onPrimary, 'FFFFFF', `${id} uses white onPrimary`);
    const out = buildPptx({
      title: `Consistency ${id}`,
      theme: id,
      slides: [
        { layout: 'cycle', title: 'Cycle', stages: [{ title: 'A', desc: 'a' }, { title: 'B', desc: 'b' }, { title: 'C', desc: 'c' }, { title: 'D', desc: 'd' }, { title: 'E', desc: 'e' }] },
        { layout: 'swot', title: 'SWOT', swot: { strengths: ['S1'], weaknesses: ['W1'], opportunities: ['O1'], threats: ['T1'] } },
        { layout: 'two_column', title: 'Compare', left_title: 'Left', left_bullets: ['L1'], right_title: 'Right', right_bullets: ['R1'] },
        { layout: 'before_after', title: 'Change', before: { title: 'Before', points: ['B1'] }, after: { title: 'After', points: ['A1'] } },
        { layout: 'gantt', title: 'Plan', periods: ['Jan', 'Feb', 'Mar'], tasks: [{ name: 'T1', start: 'Jan', end: 'Feb', owner: 'Core' }, { name: 'T2', start: 'Feb', end: 'Mar', owner: 'Infra' }] },
        { layout: 'steps', title: 'Steps', steps: [{ title: 'One' }, { title: 'Two' }, { title: 'Three' }, { title: 'Four' }, { title: 'Five' }] },
      ],
    });
    const dir = unpack(out.buffer);
    for (let i = 2; i <= 7; i++) {
      const xml = read(dir, `ppt/slides/slide${i}.xml`);
      assert.doesNotMatch(xml, /<a:rPr[^>]*><a:solidFill><a:srgbClr val="1A1A1A"/, `${id} slide ${i}: no black ink mixed into dark-theme fills`);
    }
  }

  // 2. Dashboard KPI values never overlap their trend chips, and stats trend chips stay visible.
  const dash = buildPptx({
    title: 'Dashboard Overlap Check',
    theme: 'midnight',
    slides: [
      {
        layout: 'dashboard',
        title: 'KPIs',
        stats: [
          { value: '$14.8M', label: 'ARR', trend: '+42%' },
          { value: '124%', label: 'NRR', trend: '+8%' },
          { value: '99.98%', label: 'Uptime', trend: '+0.03%' },
          { value: '31 ms', label: 'Latency', trend: '-43%' },
        ],
        chart: { type: 'column', categories: ['Q1', 'Q2'], series: [{ name: 'ARR', values: [5, 8] }] },
        insights: ['First insight'],
      },
      {
        layout: 'stats',
        variant: 'accent',
        title: 'Stats With Trends',
        stats: [
          { value: '$14.8M', label: 'ARR', desc: 'Net new enterprise expansion', trend: '+42% YoY' },
          { value: '99.98%', label: 'Uptime', desc: 'Across all 18 edge PoPs', trend: '+0.03%' },
          { value: '31 ms', label: 'Latency', desc: 'Median global API response', trend: '-43%' },
          { value: '124%', label: 'NRR', desc: 'Dollar retention rate', trend: '+8 pts' },
        ],
        bullets: ['Bottom note'],
      },
    ],
  });
  const dir = unpack(dash.buffer);
  const dashXml = read(dir, 'ppt/slides/slide2.xml');
  const shapes = [...dashXml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)].map((m) => {
    const off = m[1].match(/<a:off x="(\d+)" y="(\d+)"\/>/);
    const ext = m[1].match(/<a:ext cx="(\d+)" cy="(\d+)"\/>/);
    const texts = [...m[1].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join('');
    return { x: Number(off?.[1] || 0), y: Number(off?.[2] || 0), w: Number(ext?.[1] || 0), h: Number(ext?.[2] || 0), text: texts, raw: m[1] };
  });
  for (const [val, trend] of [['$14.8M', '▲ 42%'], ['124%', '▲ 8%'], ['99.98%', '▲ 0.03%'], ['31 ms', '▼ 43%']]) {
    const vBox = shapes.find((s) => s.text === val);
    const tBox = shapes.find((s) => s.text === trend);
    assert.ok(vBox && tBox, `found KPI "${val}" and trend "${trend}"`);
    assert.ok(vBox.x + vBox.w <= tBox.x, `KPI "${val}" box (${vBox.x + vBox.w}) does not overlap trend "${trend}" (${tBox.x})`);
  }

  const statsXml = read(dir, 'ppt/slides/slide3.xml');
  for (const trend of ['▲ 42% YoY', '▲ 0.03%', '▼ 43%', '▲ 8 pts']) {
    assert.ok(statsXml.includes(trend), `stats slide renders trend chip "${trend}"`);
  }
  const statShapes = [...statsXml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)].map((m) => {
    const off = m[1].match(/<a:off x="(\d+)" y="(\d+)"\/>/);
    const sz = m[1].match(/sz="(\d+)"/);
    const text = [...m[1].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join('');
    return { y: Number(off?.[2] || 0), pt: Number(sz?.[1] || 0) / 100, text };
  });
  const valSizes = new Set(['$14.8M', '99.98%', '31 ms', '124%'].map((v) => statShapes.find((s) => s.text === v)?.pt));
  const valYs = new Set(['$14.8M', '99.98%', '31 ms', '124%'].map((v) => statShapes.find((s) => s.text === v)?.y));
  const labSizes = new Set(['ARR', 'Uptime', 'Latency', 'NRR'].map((v) => statShapes.find((s) => s.text === v)?.pt));
  assert.equal(valSizes.size, 1, 'all sibling stats numbers use one uniform font size');
  assert.equal(valYs.size, 1, 'all sibling stats numbers align on the same horizontal row');
  assert.equal(labSizes.size, 1, 'all sibling stats labels use one uniform font size');

  const gridDeck = buildPptx({
    title: 'Stats Grid Check',
    theme: 'comedy_noir',
    slides: [{
      layout: 'stats',
      title: 'Six Metrics',
      stats: [
        { value: '1.2B', label: 'Events', desc: 'Zero data loss', trend: '+65%' },
        { value: '18', label: 'PoPs', desc: 'Four continents', trend: '+6 new' },
        { value: '4.2s', label: 'DB Fork', desc: 'Copy-on-write time', trend: '-78%' },
        { value: '94%', label: 'Cache Hit', desc: 'Shared base pages', trend: '+5%' },
        { value: '14,400', label: 'Signups', desc: 'Organic growth', trend: '+29%' },
        { value: '4.92', label: 'CSAT', desc: 'Across 840 tickets', trend: '+0.14' },
      ],
    }],
  });
  const gridXml = read(unpack(gridDeck.buffer), 'ppt/slides/slide2.xml');
  for (const text of ['Zero data loss', 'Across 840 tickets', '▲ 65%', '▲ 29%']) {
    assert.ok(gridXml.includes(text), `2x3 stats grid keeps both description and trend ("${text}")`);
  }

  // 3. Bullet card layouts (two_column, comparison, pros_cons, before_after) keep generous bottom padding and uniform sibling font size.
  const wrapped = [
    'Runs inside your existing VPC and IAM perimeter with strict audit logging',
    'Full control over upgrade cadence and maintenance windows across regions',
    'Custom hardware profiles for GPU-heavy workloads and dedicated storage',
    'Requires dedicated platform engineering support for routine patching',
  ];
  const cardsDeck = buildPptx({
    title: 'Card Padding Check',
    theme: 'comedy_noir',
    slides: [
      { layout: 'two_column', title: 'Two Col', left_title: 'Left', left_bullets: wrapped, right_title: 'Right', right_bullets: wrapped },
      { layout: 'comparison', title: 'VS', columns: [{ title: 'Legacy', points: wrapped }, { title: 'Modern', points: wrapped.slice(0, 3), highlight: true }] },
      { layout: 'comparison', variant: 'pros_cons', title: 'Pros Cons', pros: wrapped, cons: wrapped },
      { layout: 'before_after', title: 'Transform', before: { title: 'Before', points: wrapped }, after: { title: 'After', points: wrapped } },
    ],
  });
  const cDir = unpack(cardsDeck.buffer);
  for (let i = 2; i <= 5; i++) {
    const xml = read(cDir, `ppt/slides/slide${i}.xml`);
    const sps = xml.split('<p:sp>').slice(1).map((s) => s.split('</p:sp>')[0]);
    const cardBoxes = sps.filter((s) => s.includes('prst="roundRect"') && !s.includes('<a:buChar')).map((s) => {
      const off = s.match(/<a:off x="(\d+)" y="(\d+)"\/>/);
      const ext = s.match(/<a:ext cx="(\d+)" cy="(\d+)"\/>/);
      return { y: Number(off[2]) / 914400, h: Number(ext[2]) / 914400 };
    }).filter((b) => b.h > 2.5);
    const bulletBoxes = sps.filter((s) => s.includes('<a:buChar')).map((s) => {
      const off = s.match(/<a:off x="(\d+)" y="(\d+)"\/>/);
      const ext = s.match(/<a:ext cx="(\d+)" cy="(\d+)"\/>/);
      const sz = s.match(/sz="(\d+)"/);
      return { y: Number(off[2]) / 914400, h: Number(ext[2]) / 914400, pt: Number(sz[1]) / 100 };
    });
    assert.equal(cardBoxes.length, 2, `slide ${i} has 2 cards`);
    assert.equal(bulletBoxes.length, 2, `slide ${i} has 2 bullet boxes`);
    assert.equal(bulletBoxes[0].pt, bulletBoxes[1].pt, `slide ${i} uses uniform sibling bullet size`);
    for (let k = 0; k < 2; k++) {
      const botPad = (cardBoxes[k].y + cardBoxes[k].h) - (bulletBoxes[k].y + bulletBoxes[k].h);
      assert.ok(botPad >= 0.35, `slide ${i} card ${k + 1} reserves >= 0.35" bottom padding (got ${botPad.toFixed(2)}")`);
    }
  }
});
