// Built-in vision, part 3: reading the text in a picture. This is EveryInk's "Image to text" engine ported from
// Python to JavaScript: Windows' offline OCR run through a cascade of cleaned-up copies of the picture
// (Standard Clean, Pixel Font Boost, Colour-Channel Dark Mode, Adaptive Local Contrast, Scribble & Cursive,
// Inverted, High-Contrast Binarization), ordered by what the picture looks like, each result scored for clean words,
// and complementary lines from different passes merged. Comedy Harness adds where each line is (in the original
// picture's pixels) and keeps a warm PowerShell OCR helper running so passes and follow-ups skip cold starts.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { encodePng } from '../media/png.js';
import { canReadText, readOnUnix, NO_READER } from './unix.js';
import { encodeBmp, runPowerShell, takeEndFrame, flattenWhite, toGray, invertGray, resizeGray, gaussianBlur, unsharp, autocontrast, contrastGray, contrastRgb, minFilter3, blendGray, padGray, resizeImage, boxBlurArray } from './image.js';

// ------------------------------------------------------------------ scoring (EveryInk's score_ocr_line + multilingual/code awareness)
const BAD = new Set('\uFFFD_~|[]{}<>@#$%^&*=+!?');
const count = (re, s) => (s.match(re) || []).length;
// Valid camelCase/brand identifiers (useState, GitHub, TypeScript, iPhone, OpenAI, EveryInk) are real text, not OCR glitches.
const VALID_CAMEL = /^(?:[a-z]{1,}[A-Z][a-z]{2,}(?:[A-Z][a-z]{2,})*|[A-Z][a-z]{2,}[A-Z][a-z]{2,}(?:[A-Z][a-z]{2,})*|[A-Z][a-z]{1,}[A-Z]{2,})$/;
const cleanForNoiseCheck = (s) => String(s || '')
  .replace(/https?:\/\/\S+/gi, ' url ')
  .replace(/#[0-9a-fA-F]{3,8}\b/g, ' hex ')
  .replace(/(?<=[\p{L}\p{N}"')])[?!]+(?=\s|$|["')])/gu, '');
function countMixedJunk(s) {
  const hits = String(s || '').match(/\b(?:[A-Za-z]+\d+[A-Za-z0-9]*|\d+[A-Za-z]+[A-Za-z0-9]*|[a-z]+[A-Z]+[a-zA-Z]*)\b/g) || [];
  let n = 0;
  for (const w of hits) {
    if (VALID_CAMEL.test(w)) continue;
    // Clean word followed by trailing version/model digit(s): gemma4, qwen2, llama3, gpt4, python3, node26, sha256, html5
    if (/^[a-zA-Z]{3,}\d{1,3}$/.test(w)) continue;
    // Version tokens (v2, v10), units (2px, 16px, 32k, 64k, 4GB, 3D, 2d6, h1-h6, mp4, utf8), ordinals (1st, 2nd, 3rd, 4th)
    if (/^(?:v\d+|\d+(?:px|em|rem|vh|vw|ms|kb|mb|gb|tb|hz|fps|dpi|k|m|b|d\d+|st|nd|rd|th|x)|h[1-6]|utf8|mp[34]|es\d+|win\d+|x64|x86)$/i.test(w)) continue;
    n++;
  }
  return n;
}
export function scoreLine(line) {
  const s = String(line || '').trim();
  if (!s) return 0;
  const cleaned = cleanForNoiseCheck(s);
  const chars = [...s];
  const bad = [...cleaned].filter((c) => BAD.has(c)).length;
  const mixedJunk = countMixedJunk(cleaned);
  const singleNoise = count(/(?<![A-Za-z0-9])[B-HJ-Z](?![A-Za-z0-9])/g, cleaned);
  const cleanWords = count(/(?<![\p{L}\p{N}\uFFFD_])[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]{2,}(?![\p{L}\p{N}\uFFFD_])/gu, cleaned);
  const cjkChars = count(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, s);
  const years = count(/(?<![A-Za-z0-9\uFFFD])(?:1[5-9]\d{2}|20\d{2})(?![A-Za-z0-9\uFFFD])/g, s);
  const fullRange = count(/\b(?:1[5-9]\d{2}|20\d{2})\s*[-–\u2014]\s*(?:1[5-9]\d{2}|20\d{2})\b/g, s);
  const cutRange = count(/(?:(?<!\d)\d{1,3}\s*[-–\u2014]\s*(?:1[5-9]\d{2}|20\d{2})\b|\b(?:1[5-9]\d{2}|20\d{2})\s*[-–\u2014]\s*\d{1,3}(?!\d))/g, s);
  const nums = count(/(?<![A-Za-z0-9\uFFFD])\d{2,}(?![A-Za-z0-9\uFFFD])/g, s);
  let score = cleanWords * 16 + cjkChars * 9 + years * 18 + fullRange * 22 + nums * 4;
  const alnum = chars.filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
  score += alnum * (alnum / Math.max(1, chars.length));
  score -= bad * 18 + mixedJunk * 18 + singleNoise * 8 + cutRange * 28;
  return Math.max(0, score);
}
const linesOf = (t) => String(t || '').trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
// Drop gibberish or icon lines when clean lines are there too, never drop clean short values like "32k", "100", "OK".
function isCleanShortToken(line) {
  const s = String(line || '').trim();
  if (!s || s.length > 24) return false;
  const c = cleanForNoiseCheck(s);
  if ([...c].some((ch) => BAD.has(ch)) || countMixedJunk(c) > 0) return false;
  if (count(/(?<![A-Za-z0-9])[B-HJ-Z](?![A-Za-z0-9])/g, c) > 0) return false;
  const alnum = [...s].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).length;
  return alnum >= 2 && alnum / s.length >= 0.6;
}
export function stripNoisy(text) {
  const lines = linesOf(text);
  if (lines.length <= 1) return String(text || '').trim();
  const scored = lines.map((l) => [l, scoreLine(l)]);
  if (Math.max(...scored.map((x) => x[1])) < 18) return lines.join('\n');
  const kept = scored.filter(([l, sc]) => sc >= 14 || isCleanShortToken(l)).map((x) => x[0]);
  return (kept.length ? kept : lines).join('\n');
}
export function scoreText(text) {
  if (!String(text || '').trim()) return 0;
  const lines = linesOf(stripNoisy(text));
  if (!lines.length) return 0;
  const dropped = Math.max(0, linesOf(text).length - lines.length) * 6;
  return Math.max(0, lines.reduce((a, l) => a + scoreLine(l), 0) - dropped);
}
// Are these two readings of the same line? ("Settin s" and "Settings" are; "B XY 1234" and "Peter Smith", which two passes had read first, are not)
export function alike(a, b) {
  const pairs = (s) => { const t = String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); const m = new Map(); for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return [t, m]; }; const [x, p] = pairs(a); const [y, q] = pairs(b); if (!x || !y) return !x === !y; if (x.includes(y) || y.includes(x)) return true;
  let both = 0; for (const [k, n] of p) both += Math.min(n, q.get(k) || 0); return (2 * both) / Math.max(1, x.length + y.length - 2) >= 0.34;
}
// One pass read a coloured heading better, another the white dates: take the best version of each line.
export function reconcile(candidates) {
  const valid = candidates.filter((c) => String(c || '').trim()).map(stripNoisy).filter(Boolean);
  if (!valid.length) return '';
  const best = valid.reduce((a, c) => (scoreText(c) > scoreText(a) ? c : a), valid[0]);
  const bestLines = linesOf(best);
  if (!bestLines.length || bestLines.length > 6) return best;
  const same = valid.map(linesOf).filter((l) => l.length === bestLines.length);
  if (same.length <= 1) return best;
  const merged = bestLines.map((_, i) => same.map((c) => c[i]).filter((l) => alike(l, bestLines[i])).reduce((a, l) => (scoreLine(l) > scoreLine(a) ? l : a), bestLines[i])).join('\n');
  return scoreText(merged) >= scoreText(best) ? merged : best;
}

// Comedy Harness's additions: a line that looks broken ("Settin s", "C0medy", stray symbols) sends the picture
// through the whole cascade even when the first pass scored well, and the passes are then merged line by line by
// where each line is, keeping the best reading of every line (EveryInk merges whole texts of up to 6 lines).
const LONE = /(?<![\p{L}\p{N}])[b-hj-np-xzB-HJ-Z](?![\p{L}\p{N}])/gu;
export const lineQuality = (t) => scoreLine(t) - 10 * count(LONE, String(t || ''));
export function looksBroken(text) {
  return linesOf(text).some((l) => {
    const c = cleanForNoiseCheck(l);
    return count(LONE, c) > 0 || [...c].some((ch) => BAD.has(ch)) || countMixedJunk(c) > 0;
  });
}
const overlaps = (a, b) => {
  if (a.x == null || b.x == null) return false;
  const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ix > 0.3 * Math.min(a.w, b.w) && iy > 0.5 * Math.min(a.h, b.h);
};
// lines: the winning reading [{ text, x, y, w, h }]; passes: every pass's lines. -> merged lines, top to bottom.
export function mergeByPosition(lines, passes) {
  let out = lines.filter((l) => l.text);
  for (const p of passes) for (const c of p) {
    if (c.x == null || !c.text) continue;
    const hits = out.filter((l) => overlaps(l, c));
    const q = lineQuality(c.text);
    if (!hits.length) {
      const seen = passes.filter((pp) => pp.some((x) => overlaps(x, c))).length;
      if (q >= 30 || (seen >= 2 && (q >= 14 || isCleanShortToken(c.text)))) out.push({ ...c });
      continue;
    }
    if (q > lineQuality(hits.map((h) => h.text).join(' ')) + 3) {
      out = out.filter((l) => !hits.includes(l));
      out.push({ ...c });
    }
  }
  const hs = out.filter((l) => l.h).map((l) => l.h).sort((a, b) => a - b); const tol = Math.max(4, (hs[hs.length >> 1] || 16) * 0.45);
  const placed = out.filter((l) => l.x != null).sort((a, b) => a.y - b.y); const rows = [];
  for (const l of placed) { const row = rows.at(-1); if (row && Math.abs(l.y - row[0].y) <= tol) row.push(l); else rows.push([l]); }
  return [...rows.flatMap((r) => r.sort((a, b) => a.x - b.x)), ...out.filter((l) => l.x == null)];
}

// ------------------------------------------------------------------ the cascade stages (EveryInk's generate_cascade_stages + adaptive local contrast)
const PAD = 35;
// img: RGBA at work size -> [{ key, tag, scale, stage: { w, h, g } | { w, h, data } }]
export function cascadeStages(img) {
  const clean = flattenWhite(img);
  const { w, h } = clean; const maxDim = Math.max(w, h);
  const gray = toGray(clean);
  let sum = 0; for (const v of gray.g) sum += v; const meanLuma = sum / gray.g.length;
  const isDark = meanLuma < 120; const isSmall = maxDim < 650;
  // EveryInk: 4× under 350 px, 3× under 700, else 2×. Comedy Harness caps the big copies at 3,000 px (time).
  const scale = Math.max(1, Math.min(maxDim < 350 ? 4 : maxDim < 700 ? 3 : 2, Math.floor(3000 / maxDim)));
  const W = w * scale; const H = h * scale;
  const pad = (G) => padGray(G, PAD, 255);
  const lazy = {
    standard: () => ({ w: w + PAD * 2, h: h + PAD * 2, data: padRgb(clean) }),
    inverted: () => pad(invertGray(gray)),
    pixel: () => pad(unsharp(gaussianBlur(resizeGray(gray, W, H), 0.6), 2, 190, 2)),
    pixel_inverted: () => pad(unsharp(resizeGray(invertGray(gray), W, H), 2, 190, 2)),
    color_inverted: () => {
      // Vivid coloured text (red, pink, cyan, blue, green) and white text all stand out on a dark background.
      const d = clean.data; const ch = { w, h, g: new Float32Array(w * h) };
      for (let p = 0, i = 0; p < ch.g.length; p++, i += 4) {
        const mx = Math.max(d[i], d[i + 1], d[i + 2]); const mn = Math.min(d[i], d[i + 1], d[i + 2]);
        const chroma = mx - mn; const warm = Math.max(0, d[i] - 0.5 * (d[i + 1] + d[i + 2]));
        ch.g[p] = Math.min(255, Math.floor(mx + 0.45 * chroma + 0.25 * warm));
      }
      return pad(unsharp(contrastGray(resizeGray(invertGray(autocontrast(ch, 2)), W, H), 1.75), 2, 180, 2));
    },
    adaptive: () => {
      // Local adaptive threshold: handles uneven lighting, shadows on photos/whiteboards, and mixed dark/light cards.
      const win = Math.max(15, Math.min(41, Math.round(Math.min(w, h) / 20) | 1));
      const local = boxBlurArray(gray.g, w, h, win);
      const bin = new Float32Array(w * h);
      if (isDark) for (let i = 0; i < bin.length; i++) bin[i] = gray.g[i] > local[i] + 10 ? 0 : 255;
      else for (let i = 0; i < bin.length; i++) bin[i] = gray.g[i] < local[i] - 10 ? 0 : 255;
      const g = { w, h, g: bin };
      return pad(scale > 1 ? resizeGray(g, W, H, 'bilinear') : g);
    },
    scribble: () => { const gc = toGray(contrastRgb(clean, 1.8)); return pad(blendGray(gc, minFilter3(gc), 0.6)); },
    binarized: () => { const t = Math.floor(meanLuma * 0.9); return pad({ w, h, g: gray.g.map((v) => (v > t ? 255 : 0)) }); },
  };
  const tags = { standard: 'Standard Clean', inverted: 'Inverted Dark Mode', pixel: `Pixel Font Boost (${scale}x)`, pixel_inverted: `Pixel + Dark Mode (${scale}x)`, color_inverted: `Colour-Channel Dark Mode (${scale}x)`, adaptive: `Adaptive Local Contrast (${scale}x)`, scribble: 'Scribble & Cursive Engine', binarized: 'High-Contrast Binarization' };
  const order = isDark ? ['color_inverted', 'pixel_inverted', 'adaptive', 'inverted', 'pixel', 'standard', 'scribble', 'binarized']
    : isSmall ? ['pixel', 'color_inverted', 'adaptive', 'standard', 'scribble', 'binarized', 'inverted']
      : ['standard', 'pixel', 'adaptive', 'color_inverted', 'scribble', 'inverted', 'binarized'];
  const scaleOf = (k) => (['pixel', 'pixel_inverted', 'color_inverted', 'adaptive'].includes(k) ? scale : 1);
  return { order, isDark, isSmall, stage: (k) => ({ key: k, tag: tags[k], scale: scaleOf(k), make: lazy[k] }) };
}
function padRgb(img) {
  const w = img.w + PAD * 2; const h = img.h + PAD * 2; const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < img.h; y++) d.set(img.data.subarray(y * img.w * 4, (y + 1) * img.w * 4), ((y + PAD) * w + PAD) * 4);
  return d;
}

// ------------------------------------------------------------------ Windows' OCR (EveryInk's ocr_helper.ps1, plus line boxes & warm -Serve mode)
const OCR_SCRIPT = String.raw`
param([string]$BatchJsonPath, [switch]$Serve)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { $avail = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages; if ($avail.Count -gt 0) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($avail[0]) } }
$max = [double][Windows.Media.Ocr.OcrEngine]::MaxImageDimension
function Run-OcrBatch([string]$ListPath) {
if ($null -eq $engine) { return '{"error":"Windows has no text recognition language installed."}' }
$items = [System.IO.File]::ReadAllText($ListPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$results = @()
foreach ($item in @($items)) {
  try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($item.path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $w = [double]$decoder.PixelWidth; $h = [double]$decoder.PixelHeight; $k = 1.0
    $tr = New-Object Windows.Graphics.Imaging.BitmapTransform
    if ($w -gt $max -or $h -gt $max) { $k = [Math]::Min($max / $w, $max / $h); $tr.ScaledWidth = [uint32][Math]::Floor($w * $k); $tr.ScaledHeight = [uint32][Math]::Floor($h * $k) }
    $bmp = Await ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $tr, [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $ocr = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $stream.Dispose()
    $raw = @()
    foreach ($line in $ocr.Lines) {
      $words = @(); $x0 = [double]::MaxValue; $y0 = [double]::MaxValue; $x1 = [double]::MinValue; $y1 = [double]::MinValue
      foreach ($wd in $line.Words) { $words += $wd.Text; $r = $wd.BoundingRect; if ($r.X -lt $x0) { $x0 = $r.X }; if ($r.Y -lt $y0) { $y0 = $r.Y }; if (($r.X + $r.Width) -gt $x1) { $x1 = $r.X + $r.Width }; if (($r.Y + $r.Height) -gt $y1) { $y1 = $r.Y + $r.Height } }
      $t = ($words -join ' ').Trim()
      if ($t.Length -gt 0) { $raw += [PSCustomObject]@{ Text = $t; X = $x0 / $k; Y = $y0 / $k; Width = ($x1 - $x0) / $k; Height = ($y1 - $y0) / $k; Bottom = $y1 / $k } }
    }
    $ang = if ($null -ne $ocr.TextAngle) { [Math]::Round([double]$ocr.TextAngle, 2) } else { $null }
    if ($raw.Count -eq 0) { $results += @{ id = $item.id; success = $true; text = ''; boxes = @(); angle = $ang; layout = 'horizontal' }; continue }
    $heights = @($raw | ForEach-Object { $_.Height } | Sort-Object); $medianHeight = $heights[[Math]::Floor($heights.Count / 2)]; if ($medianHeight -le 0) { $medianHeight = 16.0 }
    $vertical = 0; foreach ($l in $raw) { if ($l.Height -gt ($l.Width * 1.4) -and $l.Text.Length -gt 1) { $vertical++ } }
    $isVertical = ($vertical -gt ($raw.Count * 0.4))
    $ordered = @()
    if ($isVertical) { $ordered = @($raw | Sort-Object -Property @{ Expression = { - $_.X } }, @{ Expression = { $_.Y } }) }
    else {
      $tol = [Math]::Max(4.0, $medianHeight * 0.45); $rows = @(); $cur = @(); $curY = -1.0
      foreach ($l in @($raw | Sort-Object Y)) {
        if ($cur.Count -eq 0) { $cur = @($l); $curY = $l.Y }
        elseif ([Math]::Abs($l.Y - $curY) -le $tol) { $cur += $l }
        else { $rows += ,@($cur | Sort-Object X); $cur = @($l); $curY = $l.Y }
      }
      if ($cur.Count -gt 0) { $rows += ,@($cur | Sort-Object X) }
      foreach ($row in $rows) { $ordered += $row }
    }
    $gaps = @(); for ($i = 0; $i -lt ($ordered.Count - 1); $i++) { $g = $ordered[$i + 1].Y - $ordered[$i].Bottom; if ($g -gt 0) { $gaps += $g } }
    $medianGap = 4.0; if ($gaps.Count -gt 0) { $sg = @($gaps | Sort-Object); $medianGap = $sg[[Math]::Floor($sg.Count / 2)] }
    $para = [Math]::Max($medianHeight * 0.65, $medianGap * 1.55)
    $seg = @(); $boxes = @()
    for ($i = 0; $i -lt $ordered.Count; $i++) {
      $c = $ordered[$i]
      $boxes += @{ t = $c.Text; x = [Math]::Round($c.X, 1); y = [Math]::Round($c.Y, 1); w = [Math]::Round($c.Width, 1); h = [Math]::Round($c.Height, 1) }
      if ($i -eq 0) { $seg += $c.Text } elseif (($c.Y - $ordered[$i - 1].Bottom) -ge $para) { $seg += "` + '`n`n' + String.raw`" + $c.Text } else { $seg += "` + '`n' + String.raw`" + $c.Text }
    }
    $results += @{ id = $item.id; success = $true; text = ($seg -join ''); boxes = $boxes; angle = $ang; language = $engine.RecognizerLanguage.LanguageTag; layout = $(if ($isVertical) { 'vertical' } else { 'horizontal' }) }
  } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $results += @{ id = $item.id; success = $false; error = $e.Message; text = ''; boxes = @() } }
}
return (ConvertTo-Json -InputObject @($results) -Compress -Depth 6)
}
if ($Serve) {
  while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    try { $j = Run-OcrBatch $line } catch { $j = '{"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}' }
    [Console]::Out.WriteLine($j); [Console]::Out.WriteLine('<<end>>'); [Console]::Out.Flush()
  }
} else { Write-Output (Run-OcrBatch $BatchJsonPath) }
`;

// Persistent warm OCR PowerShell helper: keeps WinRT + OcrEngine initialized across passes & calls.
let ocrHelper = null; // { child, buf, waiting, timer }
let ocrChain = Promise.resolve();
const OCR_HELPER_IDLE = 120000;
function stopOcrHelper() { if (ocrHelper) { try { ocrHelper.child.kill(); } catch { /* gone */ } clearTimeout(ocrHelper.timer); ocrHelper = null; } }
async function ocrHelperScript() {
  const file = path.join(os.tmpdir(), `comedy-ocr-serve-${process.pid}.ps1`);
  if (!fs.existsSync(file)) await fsp.writeFile(file, `\uFEFF${OCR_SCRIPT}`, 'utf8');
  return file;
}
function startOcrHelper(script) {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Serve'], { windowsHide: true });
  const h = { child, buf: '', waiting: null, timer: null };
  child.stdout.on('data', (x) => {
    h.buf += x.toString('utf8');
    const frame = takeEndFrame(h.buf);
    if (frame && h.waiting) { h.buf = frame.rest; const w = h.waiting; h.waiting = null; w.resolve(frame.text); }
  });
  child.on('exit', () => { if (h.waiting) { h.waiting.reject(new Error('the OCR helper stopped')); h.waiting = null; } if (ocrHelper === h) ocrHelper = null; });
  child.on('error', (e) => { if (h.waiting) { h.waiting.reject(e); h.waiting = null; } if (ocrHelper === h) ocrHelper = null; });
  child.stdin.on('error', () => {});
  return h;
}
function setOcrHelperRef(child, keep) {
  const fn = keep ? 'ref' : 'unref';
  child[fn]?.(); child.stdin?.[fn]?.(); child.stdout?.[fn]?.(); child.stderr?.[fn]?.();
}
function ocrViaHelper(listFile, timeoutMs = 120000, signal) {
  const run = async () => {
    if (signal?.aborted) throw new Error('stopped');
    const script = await ocrHelperScript();
    if (!ocrHelper || ocrHelper.child.killed || ocrHelper.child.exitCode !== null) ocrHelper = startOcrHelper(script);
    const h = ocrHelper;
    clearTimeout(h.timer);
    setOcrHelperRef(h.child, true);
    let text;
    try {
      text = await new Promise((resolve, reject) => {
        const onAbort = () => { h.waiting = null; stopOcrHelper(); reject(new Error('stopped')); };
        const t = setTimeout(() => { signal?.removeEventListener?.('abort', onAbort); h.waiting = null; stopOcrHelper(); reject(new Error('Windows OCR took too long.')); }, timeoutMs);
        const done = (fn) => (v) => { clearTimeout(t); signal?.removeEventListener?.('abort', onAbort); fn(v); };
        signal?.addEventListener?.('abort', onAbort, { once: true });
        h.waiting = { resolve: done(resolve), reject: done(reject) };
        h.child.stdin.write(`${listFile}\n`);
      });
    } finally {
      if (ocrHelper === h) {
        setOcrHelperRef(h.child, false);
        h.timer = setTimeout(stopOcrHelper, OCR_HELPER_IDLE); h.timer.unref?.();
      }
    }
    const at = text.search(/[[{]/);
    if (at < 0) throw new Error('the OCR helper returned no JSON');
    return JSON.parse(text.slice(at));
  };
  const p = ocrChain.then(run, run);
  ocrChain = p.catch(() => {});
  return p;
}
process.on('exit', stopOcrHelper);

export async function runOcr(dir, batch, { signal } = {}) {
  if (!batch.length) return new Map();
  if (process.platform !== 'win32') return readOnUnix(dir, batch, { signal }); // Apple's text recognition, or Tesseract
  const list = path.join(dir, `batch-${batch[0].id}.json`);
  await fsp.writeFile(list, JSON.stringify(batch.map(({ id, path: p }) => ({ id, path: p }))), 'utf8');
  let res = null;
  if (!process.env.COMEDY_NO_OCR_HELPER) {
    try { res = await ocrViaHelper(list, 120000, signal); } catch (e) { if (signal?.aborted) throw e; res = null; }
  }
  if (!res) {
    const script = path.join(dir, 'ocr.ps1');
    await fsp.writeFile(script, `\uFEFF${OCR_SCRIPT}`, 'utf8');
    res = await runPowerShell(script, ['-BatchJsonPath', list], 120000, signal);
  }
  if (res && !Array.isArray(res) && res.error) throw new Error(res.error);
  return new Map((Array.isArray(res) ? res : res ? [res] : []).filter(Boolean).map((r) => [r.id, r]));
}

// What a pass read, as lines with boxes in the work picture's pixels. Windows straightens a tilted picture before it reads, and says where the
// words are on the straightened one: they are turned back here, around the middle of the picture (a number plate on a photo was 25 pixels off).
// tilt: how much the line slopes, in degrees; w and h are the line's own.
function passLines({ w: W = 0, h: H = 0, stage }, r) {
  const boxes = Array.isArray(r?.boxes) ? r.boxes : r?.boxes ? [r.boxes] : []; const angle = process.platform === 'win32' ? Number(r?.angle) || 0 : 0; const k = (angle * Math.PI) / 180;
  return boxes.map((b) => {
    const dx = b.x + b.w / 2 - W / 2; const dy = b.y + b.h / 2 - H / 2; const x = k ? W / 2 + dx * Math.cos(k) - dy * Math.sin(k) - b.w / 2 : b.x; const y = k ? H / 2 + dx * Math.sin(k) + dy * Math.cos(k) - b.h / 2 : b.y;
    return { text: String(b.t || '').trim(), x: (x - PAD) / stage.scale, y: (y - PAD) / stage.scale, w: b.w / stage.scale, h: b.h / stage.scale, ...(Math.abs(angle) >= 0.5 ? { tilt: angle } : {}) };
  }).filter((l) => l.text);
}
// Keep the boxes of the lines that survived the clean-up, in order.
function boxesFor(text, lines) {
  const out = []; let from = 0;
  for (const t of linesOf(text)) {
    let i = lines.findIndex((l, k) => k >= from && l.text === t);
    if (i < 0) i = from < lines.length ? from : -1;
    out.push({ text: t, box: i >= 0 ? lines[i] : null });
    if (i >= 0) from = i + 1;
  }
  return out;
}

// images: [{ name, img (RGBA, any size), scaleToOrig }] -> [{ name, ok, text, lines: [{ text, x, y, w, h }], method, score, angle, layout, error }]
// Boxes come back in the original picture's pixels (scaleToOrig = original / img).
export async function readText(images, { maxDim = 2400, signal } = {}) {
  if (!(await canReadText())) throw new Error(NO_READER);
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-ocr-'));
  try {
    const jobs = images.map((im, i) => {
      const big = Math.max(im.img.w, im.img.h);
      const work = big > maxDim ? resizeImage(im.img, im.img.w * maxDim / big, im.img.h * maxDim / big) : im.img;
      const toOrig = (im.scaleToOrig || 1) * (im.img.w / work.w);
      // The extra passes read a copy of at most 1,600 px, built lazily only if Pass 2 actually runs.
      const big2 = Math.max(work.w, work.h); const base = big2 > 1600 ? 1600 / big2 : 1;
      let _c2 = null;
      return { i, name: im.name, work, toOrig, cascade: cascadeStages(work), get cascade2() { return base < 1 ? (_c2 ||= cascadeStages(resizeImage(work, work.w * base, work.h * base))) : null; }, base };
    });
    const write = async (job, k, second) => {
      const c2 = second ? job.cascade2 : null;
      const st = c2 ? { ...c2.stage(k) } : job.cascade.stage(k);
      if (c2) st.scale *= job.base;
      const pic = st.make();
      const win = process.platform === 'win32'; const file = path.join(dir, `img${job.i}-${k}.${win ? 'bmp' : 'png'}`);
      await fsp.writeFile(file, !win ? encodePng({ width: pic.w, height: pic.h, ...(pic.g ? { data: Uint8ClampedArray.from(pic.g), channels: 1 } : { data: pic.data, channels: 4 }) }) : pic.g ? encodeBmp(pic.w, pic.h, { gray: pic.g }) : encodeBmp(pic.w, pic.h, { rgba: pic.data }));
      return { id: `${job.i}__${k}`, path: file, w: pic.w, h: pic.h, stage: st };
    };
    // Pass 1: Standard Clean for light pictures; on dark pictures (like dark-mode UIs), run standard + inverted dark
    // passes together in ONE warm batch so coloured/white buttons and muted labels are all read cleanly without a second round-trip.
    const first = [];
    const ranKeys = jobs.map(() => new Set());
    for (const [n, j] of jobs.entries()) {
      const keys = j.cascade.isDark ? ['standard', 'pixel_inverted', 'color_inverted'] : ['standard'];
      for (const k of keys) { ranKeys[n].add(k); first.push({ n, ...(await write(j, k, k !== 'standard')) }); }
    }
    if (signal?.aborted) throw new Error('stopped');
    const r1 = await runOcr(dir, first, { signal });
    const state = jobs.map(() => ({ text: '', lines: [], method: 'Standard Clean', score: -1, texts: [], anyOk: false, error: '', language: '', angle: null, layout: 'horizontal' }));
    for (const f of first) {
      const r = r1.get(f.id); const t = String(r?.text || '').trim(); const st = state[f.n];
      const pl = passLines(f, r);
      if (t) st.texts.push({ text: t, lines: pl });
      if (r?.success) st.anyOk = true;
      else if (r && !r.success && !st.error) st.error = r.error;
      if (!st.language && r?.language) st.language = r.language;
      const sc = scoreText(t);
      if (sc > st.score) Object.assign(st, { text: t, lines: pl, method: f.stage.key === 'standard' ? 'Standard Clean' : `Auto-Recovered via ${f.stage.tag}`, score: sc, ...(typeof r?.angle === 'number' ? { angle: r.angle } : {}), ...(r?.layout ? { layout: r.layout } : {}) });
    }
    for (const st of state) if (st.score < 0) st.score = 0;
    // Pass 2: the rest of the cascade, in one batch, for the pictures that were not clear.
    const more = [];
    for (const [n, j] of jobs.entries()) {
      if (state[n].score >= 115 && !looksBroken(state[n].text)) { state[n].text = stripNoisy(state[n].text); continue; }
      for (const k of (j.cascade2 || j.cascade).order) if (!ranKeys[n].has(k)) more.push({ n, ...(await write(j, k, true)) });
    }
    if (more.length) {
      if (signal?.aborted) throw new Error('stopped');
      const r2 = await runOcr(dir, more, { signal });
      for (const m of more) {
        const r = r2.get(m.id); const t = String(r?.text || '').trim(); const st = state[m.n];
        if (r?.success) st.anyOk = true;
        if (t) st.texts.push({ text: t, lines: passLines(m, r) });
        st.passed = (st.passed || 1) + 1;
        const sc = scoreText(t);
        if (sc > st.score) Object.assign(st, { text: t, lines: passLines(m, r), method: `Auto-Recovered via ${m.stage.tag}`, score: sc, ...(typeof r?.angle === 'number' ? { angle: r.angle } : {}), ...(r?.layout ? { layout: r.layout } : {}) });
        if (!st.language && r?.language) st.language = r.language;
      }
      for (const st of state) {
        if (st.texts.length < 2) continue;
        const rec = reconcile(st.texts.map((x) => x.text)); const sc = scoreText(rec);
        if (rec && sc >= st.score) {
          const src = st.texts.reduce((a, x) => (scoreText(stripNoisy(x.text)) > scoreText(stripNoisy(a.text)) ? x : a), st.texts[0]);
          // (each line keeps the place where its own words were read, in whichever pass that was: by its number alone, "Peter Smith" stood where the number plate is)
          const recLines = linesOf(rec); const srcLines = boxesFor(stripNoisy(src.text), src.lines); const all = [src, ...st.texts.filter((x) => x !== src)].flatMap((x) => x.lines); const used = new Set(); const free = (b) => b && ![...used].some((u) => overlaps(u, b));
          st.lines = recLines.map((t, i) => { const box = all.find((l) => l.text === t && free(l)) || (srcLines[i]?.box && alike(srcLines[i].text, t) && free(srcLines[i].box) ? srcLines[i].box : all.find((l) => alike(l.text, t) && free(l))); if (box) used.add(box); return { ...(box || {}), text: t }; });
          Object.assign(st, { text: rec, score: sc, merged: true });
        }
      }
    }
    return jobs.map((j, n) => {
      const st = state[n];
      let lines = st.merged ? st.lines : boxesFor(st.text, st.lines).map((x) => ({ ...(x.box || {}), text: x.text }));
      if (st.texts.length > 1) {
        const merged = mergeByPosition(lines, st.texts.map((x) => boxesFor(stripNoisy(x.text), x.lines).map((b) => ({ ...(b.box || {}), text: b.text }))));
        const mt = merged.map((l) => l.text).join('\n');
        if (scoreText(mt) >= scoreText(lines.map((l) => l.text).join('\n'))) { lines = merged; st.text = mt; if (!st.merged) st.method = `${st.method} + line-by-line merge`; }
      }
      lines = lines
        .map((l) => (l.x == null ? { text: l.text } : { text: l.text, x: Math.max(0, Math.round(l.x * j.toOrig)), y: Math.max(0, Math.round(l.y * j.toOrig)), w: Math.round(l.w * j.toOrig), h: Math.round(l.h * j.toOrig), ...(l.tilt ? { tilt: l.tilt } : {}) }));
      const ok = st.anyOk || !st.error; const seen = st.texts.flatMap((x) => x.lines).map((l) => ({ text: l.text, x: l.x * j.toOrig, y: l.y * j.toOrig, w: l.w * j.toOrig, h: l.h * j.toOrig, ...(l.tilt ? { tilt: l.tilt } : {}) })); // (every line that any pass read, also those the best text left out: a name to be hidden may be in one of them)
      return { name: j.name, ok, text: st.text, lines, seen, method: st.method, score: Math.round(st.score), language: st.language, angle: st.angle, layout: st.layout, error: ok ? '' : st.error };
    });
  } finally { fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
