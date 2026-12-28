// Scanned PDFs (roadmap 50): a PDF whose pages are only pictures has no text to take out (lib/extract.js). Its pages are
// drawn as pictures and their text is read (lib/vision/ocr.js); a model that sees pictures gets the first pages too.
// Nothing is downloaded: Windows and macOS open PDF pages by themselves (Windows.Data.Pdf, PDFKit); Linux needs one small
// common program: poppler's pdftoppm, MuPDF's mutool or Ghostscript, whichever is there.
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { extractText } from './extract.js';

export const MAX_PAGES = 30; // read at most this many pages
export const MAX_PICTURES = 8; // pictures that go with the message
const SIDE = 1800; // the longest side of a page, in pixels: small print can still be read
const BATCH = 6; // pages read at a time
export const NO_PAGES = process.env.COMEDY_PHONE === '1' ? 'This PDF is a scan, and its pages can’t be opened on a phone. Photos or screenshots of them work with a model that sees pictures.' : 'This PDF is a scan. Reading its pages needs poppler on Linux. Install it (Debian and Ubuntu: sudo apt install poppler-utils, Fedora: sudo dnf install poppler-utils, Arch: sudo pacman -S poppler), then try again.';

const run = (cmd, args, { timeout = 120000 } = {}) => new Promise((resolve) => {
  execFile(cmd, args, { encoding: 'utf8', maxBuffer: 16e6, timeout, windowsHide: true }, (err, out, errText) => resolve({ missing: err?.code === 'ENOENT', code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(out || ''), err: String(errText || err?.message || '') }));
});
const firstLine = (s) => String(s).split('\n').map((l) => l.trim()).find(Boolean) || '';

const WINDOWS = String.raw`
param([string]$Pdf, [string]$Dir, [int]$Max, [int]$Side, [int]$From = 1)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $methods = [System.WindowsRuntimeSystemExtensions].GetMethods()
  $asTask = ($methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1' })[0]
  $asAction = ($methods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
  function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
  function AwaitAction($op) { $t = $asAction.Invoke($null, @($op)); $t.Wait(-1) | Out-Null }
  [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
  [Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime] | Out-Null
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Pdf)) ([Windows.Storage.StorageFile])
  $doc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
  $folder = Await ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($Dir)) ([Windows.Storage.StorageFolder])
  $n = [Math]::Min([int]$doc.PageCount, $From - 1 + $Max)
  for ($i = $From - 1; $i -lt $n; $i++) {
    $page = $doc.GetPage([uint32]$i)
    $opt = New-Object Windows.Data.Pdf.PdfPageRenderOptions
    $k = $Side / [Math]::Max($page.Size.Width, $page.Size.Height)
    $opt.DestinationWidth = [uint32][Math]::Max(1, [Math]::Round($page.Size.Width * $k))
    $opt.DestinationHeight = [uint32][Math]::Max(1, [Math]::Round($page.Size.Height * $k))
    $out = Await ($folder.CreateFileAsync("p$($i + 1).png", [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
    $stream = Await ($out.OpenAsync([Windows.Storage.FileAccessMode]::ReadWrite)) ([Windows.Storage.Streams.IRandomAccessStream])
    AwaitAction ($page.RenderToStreamAsync($stream, $opt))
    $stream.Dispose(); $page.Dispose()
  }
  Write-Output ('{"pages":' + [int]$doc.PageCount + '}')
} catch {
  $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
  Write-Output (@{ error = [string]$e.Message.Trim() } | ConvertTo-Json -Compress)
}`;

const APPLE = `ObjC.import('AppKit'); ObjC.import('Quartz');
function run(argv) {
  try {
    var doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
    if (doc.isNil()) return JSON.stringify({ error: 'macOS couldn’t open it' });
    if (doc.isLocked) return JSON.stringify({ error: 'it needs a password' });
    var count = Number(doc.pageCount); var from = Number(argv[4] || 1); var n = Math.min(count, from - 1 + Number(argv[2]));
    for (var i = from - 1; i < n; i++) {
      var page = doc.pageAtIndex(i); var box = page.boundsForBox(1); var k = Number(argv[3]) / Math.max(box.size.width, box.size.height);
      var img = page.thumbnailOfSizeForBox($.NSMakeSize(box.size.width * k, box.size.height * k), 1);
      var rep = $.NSBitmapImageRep.imageRepWithData(img.TIFFRepresentation);
      rep.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(argv[1] + '/p' + (i + 1) + '.png', true);
    }
    return JSON.stringify({ pages: count });
  } catch (e) { return JSON.stringify({ error: String(e.message || e) }); }
}`;

// [program, (pdf, dir, last page, first page) => arguments]; each writes PNG files with the page number in the name
// (Ghostscript counts its files from 1, whichever page is first).
const LINUX = [
  ['pdftoppm', (pdf, dir, max, from) => ['-png', '-scale-to', String(SIDE), ...(from > 1 ? ['-f', String(from)] : []), '-l', String(max), pdf, path.join(dir, 'p')]],
  ['mutool', (pdf, dir, max, from) => ['draw', '-q', '-r', '160', '-o', path.join(dir, 'p%d.png'), pdf, `${from}-${max}`]],
  ['gs', (pdf, dir, max, from) => ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=png16m', '-r160', ...(from > 1 ? [`-dFirstPage=${from}`] : []), `-dLastPage=${max}`, `-sOutputFile=${path.join(dir, 'p%d.png')}`, pdf]],
];

// How many pages a PDF has, from the file itself (the count in its page tree, else the pages it lists).
export function countPages(buf) {
  const s = buf.toString('latin1');
  const n = Math.max(0, ...[...s.matchAll(/\/Type\s*\/Pages\b[^>]{0,400}?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]{0,400}?\/Type\s*\/Pages\b/g)].map((m) => Number(m[1] || m[2])));
  return n || (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
}

// Draws pages of a PDF into dir, `max` of them starting at page `from`: { count, files: [{ page, path }] }.
export async function drawPages(buf, dir, { max = MAX_PAGES, from = 1, platform = process.platform, exec = run } = {}) {
  const pdf = path.join(dir, 'in.pdf'); await fsp.writeFile(pdf, buf);
  let count = 0; let shift = 0;
  if (platform === 'win32') {
    const script = path.join(dir, 'pages.ps1'); await fsp.writeFile(script, `\uFEFF${WINDOWS}`, 'utf8');
    const r = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Pdf', pdf, '-Dir', dir, '-Max', String(max), '-Side', String(SIDE), ...(from > 1 ? ['-From', String(from)] : [])]);
    count = answer(r, 'Windows couldn’t open it');
  } else if (platform === 'darwin') {
    const script = path.join(dir, 'pages.js'); await fsp.writeFile(script, APPLE);
    count = answer(await exec('/usr/bin/osascript', ['-l', 'JavaScript', script, pdf, dir, String(max), String(SIDE), String(from)]), 'macOS couldn’t open it');
  } else {
    let last = null;
    for (const [cmd, args] of LINUX) { const r = await exec(cmd, args(pdf, dir, from - 1 + max, from)); if (r.missing) continue; last = r; shift = cmd === 'gs' ? from - 1 : 0; if (r.code === 0) break; }
    if (!last) throw new Error(NO_PAGES);
    if (last.code !== 0) throw new Error(`The pages of this PDF couldn’t be opened${firstLine(last.err) ? `: ${firstLine(last.err)}` : '.'}`);
    count = countPages(buf);
  }
  const files = (await fsp.readdir(dir)).map((f) => ({ f, page: Number(/^p-?0*(\d+)\.png$/.exec(f)?.[1]) + shift })).filter((x) => x.page).sort((a, b) => a.page - b.page).map((x) => ({ page: x.page, path: path.join(dir, x.f) }));
  if (!files.length) throw new Error('The pages of this PDF couldn’t be opened.');
  return { count: Math.max(count, files.length), files };

  function answer(r, why) {
    let j = null; try { j = JSON.parse(r.out.slice(r.out.search(/[[{]/))); } catch { /* below */ }
    if (!j || j.error) throw new Error(`The pages of this PDF couldn’t be opened: ${firstLine(j?.error || r.err) || why}`);
    return Number(j.pages) || 0;
  }
}

// -> { text, scan: { pages, read }, pictures: [{ page, mime, data }] }
export async function scannedPdf(buf, { maxPages = MAX_PAGES, from = 1, pictures = MAX_PICTURES, platform, exec, readPages = null } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-pdf-'));
  try {
    const { count, files } = await drawPages(buf, dir, { max: maxPages, from, ...(platform ? { platform } : {}), ...(exec ? { exec } : {}) });
    const read = readPages || (async (list) => (await import('./vision/index.js')).readImageText(list));
    const texts = new Map(); let why = '';
    for (let i = 0; i < files.length; i += BATCH) {
      const part = files.slice(i, i + BATCH);
      try { (await read(part.map((f) => ({ name: `page ${f.page}`, path: f.path })))).forEach((r, k) => { if (r.text) texts.set(part[k].page, r.text); }); } catch (e) { why = e.message; break; } // no text reader here: the pictures still go
    }
    const shown = [];
    for (const f of files.slice(0, Math.max(0, pictures))) shown.push({ page: f.page, mime: 'image/png', data: (await fsp.readFile(f.path)).toString('base64') });
    if (!texts.size && (why || !shown.length)) { if (why && !shown.length) throw new Error(why); }
    const text = [
      `[This PDF is a scan of ${count} page${count === 1 ? '' : 's'}${from > 1 ? `; pages ${from}-${from - 1 + files.length} were read` : count > files.length ? `; the first ${files.length} were read` : ''}. ${texts.size ? 'Its text, read from the pictures of its pages (a letter can be wrong):' : why ? `Its text could not be read here (${why})` : 'No text was found on its pages.'}]`,
      ...[...texts].map(([page, t]) => `[Page ${page}]\n${t}`),
    ].join('\n\n');
    return { text, found: texts.size > 0, scan: { pages: count, read: files.length }, pictures: shown };
  } finally { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

// A document's text, as lib/extract.js reads it; a PDF without any is read as a scan.
export async function readDocument(name, buf, opts = {}) {
  const pdf = /\.pdf$/i.test(name) || buf.subarray(0, 5).toString('latin1') === '%PDF-';
  try { const text = await extractText(name, buf); if (!pdf || text.trim()) return { text }; } catch (e) { if (!pdf) throw e; }
  return scannedPdf(buf, opts);
}
