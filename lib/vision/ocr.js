// Built-in vision, part 3: reading the text in a picture. This is EveryInk's "Image to text" engine ported from
// Python to JavaScript: Windows' offline OCR run through a cascade of cleaned-up copies of the picture
// (Standard Clean, Pixel Font Boost, Colour-Channel Dark Mode, Scribble & Cursive, Inverted, High-Contrast
// Binarization), ordered by what the picture looks like, each result scored for clean words, and complementary
// lines from different passes merged. Comedy Harness adds where each line is (in the original picture's pixels).
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { encodeBmp, runPowerShell, flattenWhite, toGray, invertGray, resizeGray, gaussianBlur, unsharp, autocontrast, contrastGray, contrastRgb, minFilter3, blendGray, padGray, resizeImage } from './image.js';

// ------------------------------------------------------------------ scoring (EveryInk's score_ocr_line and friends)
const BAD = new Set('�_~|[]{}<>@#$%^&*=+!?');
const count = (re, s) => (s.match(re) || []).length;
export function scoreLine(line) {
  const s = String(line || '').trim();
  if (!s) return 0;
  const chars = [...s];
  const bad = chars.filter((c) => BAD.has(c)).length;
  const mixedJunk = count(/\b(?:[A-Za-z]+\d+[A-Za-z0-9]*|\d+[A-Za-z]+[A-Za-z0-9]*|[a-z]+[A-Z]+[a-zA-Z]*)\b/g, s);
  const singleNoise = count(/(?<![A-Za-z0-9])[B-HJ-Z](?![A-Za-z0-9])/g, s);
  const cleanWords = count(/(?<![A-Za-z0-9À-ɏ�_])[A-Za-zÀ-ɏ]{2,}(?![A-Za-z0-9À-ɏ�_])/g, s);
  const years = count(/(?<![A-Za-z0-9�])(?:1[5-9]\d{2}|20\d{2})(?![A-Za-z0-9�])/g, s);
  const fullRange = count(/\b(?:1[5-9]\d{2}|20\d{2})\s*[-–—]\s*(?:1[5-9]\d{2}|20\d{2})\b/g, s);
  const cutRange = count(/(?:(?<!\d)\d{1,3}\s*[-–—]\s*(?:1[5-9]\d{2}|20\d{2})\b|\b(?:1[5-9]\d{2}|20\d{2})\s*[-–—]\s*\d{1,3}(?!\d))/g, s);
  const nums = count(/(?<![A-Za-z0-9�])\d{2,}(?![A-Za-z0-9�])/g, s);
  let score = cleanWords * 16 + years * 18 + fullRange * 22 + nums * 4;
  const alnum = chars.filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
  score += alnum * (alnum / Math.max(1, chars.length));
  score -= bad * 18 + mixedJunk * 18 + singleNoise * 8 + cutRange * 28;
  return Math.max(0, score);
}
const linesOf = (t) => String(t || '').trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
// Drop gibberish or icon lines when clean lines are there too.
export function stripNoisy(text) {
  const lines = linesOf(text);
  if (lines.length <= 1) return String(text || '').trim();
  const scored = lines.map((l) => [l, scoreLine(l)]);
  if (Math.max(...scored.map((x) => x[1])) < 18) return lines.join('\n');
  const kept = scored.filter((x) => x[1] >= 14).map((x) => x[0]);
  return (kept.length ? kept : lines).join('\n');
}
export function scoreText(text) {
  if (!String(text || '').trim()) return 0;
  const lines = linesOf(stripNoisy(text));
  if (!lines.length) return 0;
  const dropped = Math.max(0, linesOf(text).length - lines.length) * 6;
  return Math.max(0, lines.reduce((a, l) => a + scoreLine(l), 0) - dropped);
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
  const merged = bestLines.map((_, i) => same.map((c) => c[i]).reduce((a, l) => (scoreLine(l) > scoreLine(a) ? l : a))).join('\n');
  return scoreText(merged) >= scoreText(best) ? merged : best;
}

// Comedy Harness's additions: a line that looks broken ("Settin s", "C0medy", stray symbols) sends the picture
// through the whole cascade even when the first pass scored well, and the passes are then merged line by line by
// where each line is, keeping the best reading of every line (EveryInk merges whole texts of up to 6 lines).
const LONE = /(?<![\p{L}\p{N}])[b-hj-np-xzB-HJ-Z](?![\p{L}\p{N}])/gu;
export const lineQuality = (t) => scoreLine(t) - 10 * count(LONE, String(t || ''));
export function looksBroken(text) {
  return linesOf(text).some((l) => count(LONE, l) > 0 || [...l].some((c) => BAD.has(c)) || count(/\b(?:[A-Za-z]+\d+[A-Za-z0-9]*|\d+[A-Za-z]+[A-Za-z0-9]*|[a-z]+[A-Z]+[a-zA-Z]*)\b/g, l) > 0);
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
      if (q >= 30 || (seen >= 2 && q >= 14)) out.push({ ...c });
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

// ------------------------------------------------------------------ the cascade stages (EveryInk's generate_cascade_stages)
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
      // Red and coloured text and white text both stand out on a dark background.
      const d = clean.data; const ch = { w, h, g: new Float32Array(w * h) };
      for (let p = 0, i = 0; p < ch.g.length; p++, i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]); const warm = Math.max(0, d[i] - 0.5 * (d[i + 1] + d[i + 2])); ch.g[p] = Math.min(255, Math.floor(mx + 0.65 * warm)); }
      return pad(unsharp(contrastGray(resizeGray(invertGray(autocontrast(ch, 2)), W, H), 1.75), 2, 180, 2));
    },
    scribble: () => { const gc = toGray(contrastRgb(clean, 1.8)); return pad(blendGray(gc, minFilter3(gc), 0.6)); },
    binarized: () => { const t = Math.floor(meanLuma * 0.9); return pad({ w, h, g: gray.g.map((v) => (v > t ? 255 : 0)) }); },
  };
  const tags = { standard: 'Standard Clean', inverted: 'Inverted Dark Mode', pixel: `Pixel Font Boost (${scale}x)`, pixel_inverted: `Pixel + Dark Mode (${scale}x)`, color_inverted: `Colour-Channel Dark Mode (${scale}x)`, scribble: 'Scribble & Cursive Engine', binarized: 'High-Contrast Binarization' };
  const order = isDark ? ['color_inverted', 'pixel_inverted', 'inverted', 'pixel', 'standard', 'scribble', 'binarized']
    : isSmall ? ['pixel', 'color_inverted', 'standard', 'scribble', 'binarized', 'inverted']
      : ['standard', 'pixel', 'color_inverted', 'scribble', 'inverted', 'binarized'];
  const scaleOf = (k) => (['pixel', 'pixel_inverted', 'color_inverted'].includes(k) ? scale : 1);
  return { order, isDark, isSmall, stage: (k) => ({ key: k, tag: tags[k], scale: scaleOf(k), make: lazy[k] }) };
}
function padRgb(img) {
  const w = img.w + PAD * 2; const h = img.h + PAD * 2; const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < img.h; y++) d.set(img.data.subarray(y * img.w * 4, (y + 1) * img.w * 4), ((y + PAD) * w + PAD) * 4);
  return d;
}

// ------------------------------------------------------------------ Windows' OCR (EveryInk's ocr_helper.ps1, plus line boxes)
const OCR_SCRIPT = String.raw`
param([string]$BatchJsonPath)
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
if ($null -eq $engine) { Write-Output '{"error":"Windows has no text recognition language installed."}'; exit 0 }
$max = [double][Windows.Media.Ocr.OcrEngine]::MaxImageDimension
$items = [System.IO.File]::ReadAllText($BatchJsonPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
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
    if ($raw.Count -eq 0) { $results += @{ id = $item.id; success = $true; text = ''; boxes = @(); angle = $ocr.TextAngle }; continue }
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
    $results += @{ id = $item.id; success = $true; text = ($seg -join ''); boxes = $boxes; angle = $ocr.TextAngle; language = $engine.RecognizerLanguage.LanguageTag; layout = $(if ($isVertical) { 'vertical' } else { 'horizontal' }) }
  } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $results += @{ id = $item.id; success = $false; error = $e.Message; text = ''; boxes = @() } }
}
ConvertTo-Json -InputObject @($results) -Compress -Depth 6
`;

export async function runOcr(dir, batch) {
  if (!batch.length) return new Map();
  const script = path.join(dir, 'ocr.ps1'); const list = path.join(dir, `batch-${batch[0].id}.json`);
  await fsp.writeFile(script, `﻿${OCR_SCRIPT}`, 'utf8');
  await fsp.writeFile(list, JSON.stringify(batch.map(({ id, path: p }) => ({ id, path: p }))), 'utf8');
  const res = await runPowerShell(script, ['-BatchJsonPath', list], 120000);
  if (res && !Array.isArray(res) && res.error) throw new Error(res.error);
  return new Map((Array.isArray(res) ? res : [res]).map((r) => [r.id, r]));
}

// What a pass read, as lines with boxes in the work picture's pixels.
function passLines(r, stage) {
  const boxes = Array.isArray(r?.boxes) ? r.boxes : r?.boxes ? [r.boxes] : [];
  return boxes.map((b) => ({ text: String(b.t || '').trim(), x: (b.x - PAD) / stage.scale, y: (b.y - PAD) / stage.scale, w: b.w / stage.scale, h: b.h / stage.scale })).filter((l) => l.text);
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

// images: [{ name, img (RGBA, any size), scaleToOrig }] -> [{ name, ok, text, lines: [{ text, x, y, w, h }], method, score, error }]
// Boxes come back in the original picture's pixels (scaleToOrig = original / img).
export async function readText(images, { maxDim = 2400, signal } = {}) {
  if (process.platform !== 'win32') throw new Error('Reading text uses Windows\' built-in text recognition, so it only works on Windows.');
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-ocr-'));
  try {
    const jobs = images.map((im, i) => {
      const big = Math.max(im.img.w, im.img.h);
      const work = big > maxDim ? resizeImage(im.img, im.img.w * maxDim / big, im.img.h * maxDim / big) : im.img;
      const toOrig = (im.scaleToOrig || 1) * (im.img.w / work.w);
      // The extra passes read a copy of at most 1,600 px: a photo without text no longer costs 6 full-size reads.
      const big2 = Math.max(work.w, work.h); const base = big2 > 1600 ? 1600 / big2 : 1;
      return { i, name: im.name, work, toOrig, cascade: cascadeStages(work), cascade2: base < 1 ? cascadeStages(resizeImage(work, work.w * base, work.h * base)) : null, base };
    });
    const write = async (job, k, second) => {
      const st = second && job.cascade2 ? { ...job.cascade2.stage(k) } : job.cascade.stage(k);
      if (second && job.cascade2) st.scale *= job.base;
      const pic = st.make();
      const file = path.join(dir, `img${job.i}-${k}.bmp`);
      await fsp.writeFile(file, pic.g ? encodeBmp(pic.w, pic.h, { gray: pic.g }) : encodeBmp(pic.w, pic.h, { rgba: pic.data }));
      return { id: `${job.i}__${k}`, path: file, stage: st };
    };
    // Pass 1: Standard Clean for every picture. A clear result (score 115 or more, and no broken line) is final.
    const first = await Promise.all(jobs.map((j) => write(j, 'standard')));
    if (signal?.aborted) throw new Error('stopped');
    const r1 = await runOcr(dir, first);
    const state = jobs.map((j, n) => {
      const r = r1.get(first[n].id); const t = String(r?.text || '').trim();
      return { text: t, lines: passLines(r, first[n].stage), method: 'Standard Clean', score: scoreText(t), texts: t ? [{ text: t, lines: passLines(r, first[n].stage) }] : [], error: r && !r.success ? r.error : '', language: r?.language || '' };
    });
    // Pass 2: the rest of the cascade, in one batch, for the pictures that were not clear.
    const more = [];
    for (const [n, j] of jobs.entries()) {
      if (state[n].score >= 115 && !looksBroken(state[n].text)) { state[n].text = stripNoisy(state[n].text); continue; }
      for (const k of (j.cascade2 || j.cascade).order) if (k !== 'standard') more.push({ n, ...(await write(j, k, true)) });
    }
    if (more.length) {
      if (signal?.aborted) throw new Error('stopped');
      const r2 = await runOcr(dir, more);
      for (const m of more) {
        const r = r2.get(m.id); const t = String(r?.text || '').trim(); const st = state[m.n];
        if (t) st.texts.push({ text: t, lines: passLines(r, m.stage) });
        st.passed = (st.passed || 1) + 1;
        const sc = scoreText(t);
        if (sc > st.score) Object.assign(st, { text: t, lines: passLines(r, m.stage), method: `Auto-Recovered via ${m.stage.tag}`, score: sc });
        if (!st.language && r?.language) st.language = r.language;
      }
      for (const st of state) {
        if (st.texts.length < 2) continue;
        const rec = reconcile(st.texts.map((x) => x.text)); const sc = scoreText(rec);
        if (rec && sc >= st.score) {
          const src = st.texts.reduce((a, x) => (scoreText(stripNoisy(x.text)) > scoreText(stripNoisy(a.text)) ? x : a), st.texts[0]);
          const recLines = linesOf(rec); const srcLines = boxesFor(stripNoisy(src.text), src.lines);
          st.lines = recLines.map((t, i) => ({ ...(srcLines[i]?.box || {}), text: t }));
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
        .map((l) => (l.x == null ? { text: l.text } : { text: l.text, x: Math.max(0, Math.round(l.x * j.toOrig)), y: Math.max(0, Math.round(l.y * j.toOrig)), w: Math.round(l.w * j.toOrig), h: Math.round(l.h * j.toOrig) }));
      return { name: j.name, ok: !st.error, text: st.text, lines, method: st.method, score: Math.round(st.score), language: st.language, error: st.error };
    });
  } finally { fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
