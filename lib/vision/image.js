// Built-in vision, part 1: opening pictures and the pixel maths the other parts share.
// PNG and BMP are decoded here (node:zlib only; the slow loops are in Rust too, lib/fast.js). Every other format (JPEG, GIF, WebP, TIFF,
// HEIC when Windows has the codec) goes through Windows' own image decoder in one PowerShell run, which also turns
// a phone photo the right way up. The filters are ports of the ones EveryInk's OCR and picture tools use
// (Pillow's LANCZOS resize, GaussianBlur, UnsharpMask, autocontrast, Contrast, MinFilter), on plain typed arrays.
import zlib from 'node:zlib';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { pngPixels, resized } from '../fast.js';

// An image here is { w, h, data } with data an RGBA Uint8ClampedArray (4 bytes per pixel, straight alpha).
// A grey picture is { w, h, g } with g a Float32Array of 0..255 values.

// ------------------------------------------------------------------ what kind of file is it
export function sniff(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.toString('latin1', 0, 2) === 'BM') return 'bmp';
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('latin1', 0, 4) === 'II*\u0000' || buf.toString('latin1', 0, 4) === 'MM\u0000*') return 'tiff';
  if (buf.toString('latin1', 4, 8) === 'ftyp') return /avif|avis/.test(buf.toString('latin1', 8, 12)) ? 'avif' : 'heic';
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return 'ico';
  return '';
}

// ------------------------------------------------------------------ PNG (all colour types and bit depths, Adam7, APNG frame count, DPI & text metadata)
const PNG_META_KEYS = new Set(['title', 'author', 'description', 'software', 'comment', 'creation time', 'source', 'copyright']);
function cleanMetaVal(s) {
  return String(s || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
}
export function decodePng(buf) {
  if (sniff(buf) !== 'png') throw new Error('not a PNG file');
  let pos = 8; let w = 0; let h = 0; let depth = 8; let ctype = 6; let interlace = 0; let plte = null; let trns = null; let frames = 1;
  let dpi = null; const meta = {};
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.toString('latin1', pos + 4, pos + 8);
    if (len > buf.length - pos - 8) break;
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { if (body.length < 13) throw new Error('truncated PNG header'); w = body.readUInt32BE(0); h = body.readUInt32BE(4); depth = body[8]; ctype = body[9]; interlace = body[12]; }
    else if (type === 'PLTE') plte = body;
    else if (type === 'tRNS') trns = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'acTL' && body.length >= 4) frames = Math.max(1, body.readUInt32BE(0));
    else if (type === 'pHYs' && body.length >= 9 && body[8] === 1) {
      const px = body.readUInt32BE(0); const py = body.readUInt32BE(4);
      if (px > 0 && py > 0) { const dx = Math.round(px / 39.3701); const dy = Math.round(py / 39.3701); if (dx >= 36 && dx <= 2400) dpi = dx === dy ? dx : `${dx}×${dy}`; }
    } else if (type === 'tEXt' && Object.keys(meta).length < 6) {
      const z = body.indexOf(0);
      if (z > 0) {
        const k = body.toString('latin1', 0, z).trim(); const v = cleanMetaVal(body.toString('latin1', z + 1));
        if (PNG_META_KEYS.has(k.toLowerCase()) && v) meta[k] = v;
      }
    } else if (type === 'iTXt' && Object.keys(meta).length < 6) {
      const z = body.indexOf(0);
      if (z > 0 && body[z + 1] === 0) { // uncompressed UTF-8 iTXt
        const k = body.toString('latin1', 0, z).trim();
        const z2 = body.indexOf(0, z + 3); const z3 = z2 >= 0 ? body.indexOf(0, z2 + 1) : -1;
        if (z3 >= 0 && PNG_META_KEYS.has(k.toLowerCase())) {
          const v = cleanMetaVal(body.toString('utf8', z3 + 1));
          if (v) meta[k] = v;
        }
      }
    }
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (!w || !h) throw new Error('PNG without a size');
  if (w * h > 80e6) throw new Error('picture too large to open');
  const chans = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  if (!chans) throw new Error(`PNG colour type ${ctype} is not supported`);
  if (![1, 2, 4, 8, 16].includes(depth)) throw new Error(`PNG bit depth ${depth} is not supported`);
  if (interlace !== 0 && interlace !== 1) throw new Error(`PNG interlace ${interlace} is not supported`);
  const bitsPP = chans * depth;
  const maxRaw = (interlace ? 2 : 1) * h * (Math.ceil(w * bitsPP / 8) + 1) + 4096;
  const raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: maxRaw });
  const more = { frames, ...(dpi ? { dpi } : {}), ...(Object.keys(meta).length ? { meta } : {}) };
  const key = trns && ((ctype === 0 && trns.length >= 2) || (ctype === 2 && trns.length >= 6)) ? (ctype === 0 ? [trns.readUInt16BE(0)] : [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)]) : null;
  const expectedMin = !interlace ? h * (Math.ceil(w * bitsPP / 8) + 1) : 0;
  if (raw.length < expectedMin) throw new Error('truncated PNG image data');
  const fast = depth === 8 && !interlace ? pngPixels(raw, w, h, ctype, { plte, trns, see: key }) : null;
  if (fast) return { w, h, data: fast, ...more };
  const bpp = Math.max(1, bitsPP >> 3);
  const out = new Uint8ClampedArray(w * h * 4);
  const maxV = (1 << depth) - 1;
  const sample = (line, i) => { // the i-th sample of a scanline as 0..255
    if (depth === 8) return line[i];
    if (depth === 16) return line[i * 2];
    const bit = i * depth; const byte = line[bit >> 3]; const shift = 8 - depth - (bit & 7);
    return Math.round(((byte >> shift) & maxV) * 255 / maxV);
  };
  const rawSample = (line, i) => { // the stored value (palette index, tRNS key) without scaling
    if (depth === 8) return line[i];
    if (depth === 16) return (line[i * 2] << 8) | line[i * 2 + 1];
    const bit = i * depth; return (line[bit >> 3] >> (8 - depth - (bit & 7))) & maxV;
  };
  const put = (line, cols, rowY, x0, dx) => {
    for (let c = 0; c < cols; c++) {
      const o = (rowY * w + x0 + c * dx) * 4;
      if (ctype === 3) {
        const idx = rawSample(line, c);
        out[o] = plte?.[idx * 3] ?? 0; out[o + 1] = plte?.[idx * 3 + 1] ?? 0; out[o + 2] = plte?.[idx * 3 + 2] ?? 0; out[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else if (ctype === 0) {
        const v = sample(line, c); out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = key && rawSample(line, c) === key[0] ? 0 : 255;
      } else if (ctype === 4) {
        const v = sample(line, c * 2); out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = sample(line, c * 2 + 1);
      } else if (ctype === 2) {
        out[o] = sample(line, c * 3); out[o + 1] = sample(line, c * 3 + 1); out[o + 2] = sample(line, c * 3 + 2);
        out[o + 3] = key && rawSample(line, c * 3) === key[0] && rawSample(line, c * 3 + 1) === key[1] && rawSample(line, c * 3 + 2) === key[2] ? 0 : 255;
      } else {
        out[o] = sample(line, c * 4); out[o + 1] = sample(line, c * 4 + 1); out[o + 2] = sample(line, c * 4 + 2); out[o + 3] = sample(line, c * 4 + 3);
      }
    }
  };
  let rp = 0;
  const pass = (cols, rows, y0, dy, x0, dx) => {
    if (!cols || !rows) return;
    const stride = Math.ceil(cols * bitsPP / 8);
    let prev = new Uint8Array(stride); let cur = new Uint8Array(stride);
    for (let r = 0; r < rows; r++) {
      if (rp + 1 + stride > raw.length) throw new Error('truncated PNG image data');
      const f = raw[rp++];
      for (let i = 0; i < stride; i++) {
        const x = raw[rp + i]; const a = i >= bpp ? cur[i - bpp] : 0; const b = prev[i]; const c = i >= bpp ? prev[i - bpp] : 0;
        let v;
        if (f === 0) v = x; else if (f === 1) v = x + a; else if (f === 2) v = x + b; else if (f === 3) v = x + ((a + b) >> 1);
        else { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
        cur[i] = v & 255;
      }
      rp += stride;
      put(cur, cols, y0 + r * dy, x0, dx);
      [prev, cur] = [cur, prev];
    }
  };
  if (!interlace) pass(w, h, 0, 1, 0, 1);
  else for (const [ys, xs, dy, dx] of [[0, 0, 8, 8], [0, 4, 8, 8], [4, 0, 8, 4], [0, 2, 4, 4], [2, 0, 4, 2], [0, 1, 2, 2], [1, 0, 2, 1]]) pass(Math.ceil((w - xs) / dx), Math.ceil((h - ys) / dy), ys, dy, xs, dx);
  return { w, h, data: out, ...more };
}

// ------------------------------------------------------------------ BMP (24 and 32 bit, 8 bit and lower with a palette)
export function decodeBmp(buf) {
  if (sniff(buf) !== 'bmp') throw new Error('not a BMP file');
  if (buf.length < 30) throw new Error('truncated BMP header');
  const off = buf.readUInt32LE(10); const hs = buf.readUInt32LE(14);
  if (hs >= 20 && buf.length < 34) throw new Error('truncated BMP header');
  const w = buf.readInt32LE(18); const hRaw = buf.readInt32LE(22); const bpp = buf.readUInt16LE(28); const comp = hs >= 20 ? buf.readUInt32LE(30) : 0;
  const h = Math.abs(hRaw); const topDown = hRaw < 0;
  if (w <= 0 || h <= 0 || w * h > 80e6) throw new Error('unusable BMP size');
  if (![1, 2, 4, 8, 24, 32].includes(bpp)) throw new Error(`BMP bit depth ${bpp} is not supported`);
  if (comp !== 0 && !(comp === 3 && bpp === 32)) throw new Error('compressed BMP');
  const stride = Math.ceil(w * bpp / 32) * 4;
  if (off >= buf.length) throw new Error('truncated BMP image data');
  const pal = bpp <= 8 ? buf.subarray(Math.min(buf.length, 14 + hs), Math.min(buf.length, off)) : null;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = off + (topDown ? y : h - 1 - y) * stride;
    if (row >= buf.length) break;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (bpp === 24 || bpp === 32) { const p = row + x * (bpp >> 3); if (p + 2 >= buf.length) break; out[o] = buf[p + 2]; out[o + 1] = buf[p + 1]; out[o + 2] = buf[p]; out[o + 3] = bpp === 32 && hs >= 40 && comp === 3 && p + 3 < buf.length ? buf[p + 3] : 255; }
      else {
        const bit = x * bpp; const bi = row + (bit >> 3); if (bi >= buf.length) break;
        const idx = (buf[bi] >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
        const po = idx * 4;
        out[o] = pal && po + 2 < pal.length ? pal[po + 2] : 0; out[o + 1] = pal && po + 1 < pal.length ? pal[po + 1] : 0; out[o + 2] = pal && po < pal.length ? pal[po] : 0; out[o + 3] = 255;
      }
    }
  }
  // A 32-bit BMP whose alpha bytes are all zero has no real alpha.
  if (bpp === 32) { let any = false; for (let i = 3; i < out.length; i += 4) if (out[i]) { any = true; break; } if (!any) for (let i = 3; i < out.length; i += 4) out[i] = 255; }
  return { w, h, data: out, frames: 1 };
}

// ------------------------------------------------------------------ BMP out (what the Windows text recogniser reads)
export function encodeBmp(w, h, { gray, rgba }) {
  const bpp = gray ? 8 : 24; const stride = Math.ceil(w * bpp / 32) * 4; const palSize = gray ? 1024 : 0;
  const off = 54 + palSize; const buf = Buffer.alloc(off + stride * h);
  buf.write('BM', 0, 'latin1'); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(off, 10);
  buf.writeUInt32LE(40, 14); buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(bpp, 28);
  buf.writeUInt32LE(stride * h, 34); buf.writeInt32LE(2835, 38); buf.writeInt32LE(2835, 42);
  if (gray) { buf.writeUInt32LE(256, 46); for (let i = 0; i < 256; i++) { buf[54 + i * 4] = i; buf[55 + i * 4] = i; buf[56 + i * 4] = i; } }
  for (let y = 0; y < h; y++) {
    const row = off + (h - 1 - y) * stride;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (gray) buf[row + x] = gray[i] < 0 ? 0 : gray[i] > 255 ? 255 : Math.round(gray[i]);
      else { buf[row + x * 3] = rgba[i * 4 + 2]; buf[row + x * 3 + 1] = rgba[i * 4 + 1]; buf[row + x * 3 + 2] = rgba[i * 4]; }
    }
  }
  return buf;
}

// ------------------------------------------------------------------ Windows' decoder, for everything else
const DECODE_SCRIPT = String.raw`
param([string]$ListPath, [int]$MaxDim, [switch]$Serve)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
function Decode-List([string]$ListPath, [int]$MaxDim) {
$items = [System.IO.File]::ReadAllText($ListPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$out = @()
foreach ($it in @($items)) {
  try {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($it.path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $pw = [double]$dec.PixelWidth; $ph = [double]$dec.PixelHeight; $ow = [double]$dec.OrientedPixelWidth; $oh = [double]$dec.OrientedPixelHeight
    $k = [Math]::Min(1.0, $MaxDim / [Math]::Max($ow, $oh))
    $tr = New-Object Windows.Graphics.Imaging.BitmapTransform
    if ($k -lt 1) { $tr.ScaledWidth = [uint32][Math]::Max(1, [Math]::Round($pw * $k)); $tr.ScaledHeight = [uint32][Math]::Max(1, [Math]::Round($ph * $k)) }
    $pdp = Await ($dec.GetPixelDataAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Rgba8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Straight, $tr, [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::ColorManageToSRgb)) ([Windows.Graphics.Imaging.PixelDataProvider])
    $bytes = $pdp.DetachPixelData()
    [System.IO.File]::WriteAllBytes($it.out, $bytes)
    $out += @{ ok = $true; pw = $pw; ph = $ph; ow = $ow; oh = $oh; k = $k; frames = [int]$dec.FrameCount; codec = $dec.DecoderInformation.FriendlyName; len = $bytes.Length }
    $stream.Dispose()
  } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $out += @{ ok = $false; error = $e.Message } }
}
ConvertTo-Json -InputObject @($out) -Compress -Depth 4
}
if ($Serve) {
  # One request per line: the list file, a tab, the largest side. The answer ends with a line <<end>>.
  while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $parts = $line.Split([char]9)
    try { $j = Decode-List $parts[0] ([int]$parts[1]) } catch { $j = '[{"ok":false,"error":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}]' }
    [Console]::Out.WriteLine($j); [Console]::Out.WriteLine('<<end>>'); [Console]::Out.Flush()
  }
} else { Decode-List $ListPath $MaxDim }
`;
// ---- the helper that stays running
let helper = null; // { child, buf, waiting, timer }
let helperChain = Promise.resolve();
const HELPER_IDLE = 120000;
function stopHelper() { if (helper) { try { helper.child.kill(); } catch { /* gone */ } clearTimeout(helper.timer); helper = null; } }
async function helperScript() {
  const file = path.join(os.tmpdir(), `comedy-decode-${process.pid}.ps1`);
  if (!fs.existsSync(file)) await fsp.writeFile(file, `\uFEFF${DECODE_SCRIPT}`, 'utf8');
  return file;
}
export function takeEndFrame(buf) {
  const m = /(?:^|\r?\n)<<end>>(?:\r?\n|$)/.exec(buf);
  if (!m) return null;
  return { text: buf.slice(0, m.index), rest: buf.slice(m.index + m[0].length) };
}
function startHelper(script) {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Serve'], { windowsHide: true });
  const h = { child, buf: '', waiting: null, timer: null };
  child.stdout.on('data', (x) => {
    h.buf += x.toString('utf8');
    const frame = takeEndFrame(h.buf);
    if (frame && h.waiting) { h.buf = frame.rest; const w = h.waiting; h.waiting = null; w.resolve(frame.text); }
  });
  child.on('exit', () => { if (h.waiting) { h.waiting.reject(new Error('the picture helper stopped')); h.waiting = null; } if (helper === h) helper = null; });
  child.on('error', (e) => { if (h.waiting) { h.waiting.reject(e); h.waiting = null; } if (helper === h) helper = null; });
  child.stdin.on('error', () => {});
  return h;
}
// One decode request through the helper (requests take turns).
function setHelperRef(child, keep) {
  const fn = keep ? 'ref' : 'unref';
  child[fn]?.(); child.stdin?.[fn]?.(); child.stdout?.[fn]?.(); child.stderr?.[fn]?.();
}
function decodeViaHelper(listFile, maxDim, timeoutMs = 90000) {
  const run = async () => {
    const script = await helperScript();
    if (!helper || helper.child.killed || helper.child.exitCode !== null) helper = startHelper(script);
    const h = helper;
    clearTimeout(h.timer);
    setHelperRef(h.child, true);
    let text;
    try {
      text = await new Promise((resolve, reject) => {
        const t = setTimeout(() => { h.waiting = null; stopHelper(); reject(new Error('Windows took too long with the picture.')); }, timeoutMs);
        const done = (fn) => (v) => { clearTimeout(t); fn(v); };
        h.waiting = { resolve: done(resolve), reject: done(reject) };
        h.child.stdin.write(`${listFile}\t${maxDim}\n`);
      });
    } finally {
      if (helper === h) {
        setHelperRef(h.child, false);
        h.timer = setTimeout(stopHelper, HELPER_IDLE); h.timer.unref?.();
      }
    }
    const at = text.search(/[[{]/);
    if (at < 0) throw new Error('the picture helper returned no JSON');
    return JSON.parse(text.slice(at));
  };
  const p = helperChain.then(run, run);
  helperChain = p.catch(() => {});
  return p;
}
process.on('exit', stopHelper);

export function runPowerShell(script, args, timeoutMs = 90000, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('stopped'));
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], { windowsHide: true });
    let so = ''; let se = '';
    child.stdout.on('data', (x) => { so += x.toString('utf8'); });
    child.stderr.on('data', (x) => { se += x.toString('utf8'); });
    const onAbort = () => { clearTimeout(timer); try { child.kill(); } catch { /* gone */ } reject(new Error('stopped')); };
    signal?.addEventListener?.('abort', onAbort, { once: true });
    const timer = setTimeout(() => { signal?.removeEventListener?.('abort', onAbort); child.kill(); reject(new Error('Windows took too long with the picture.')); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort);
      if (signal?.aborted) return;
      const at = so.search(/[[{]/);
      if (at >= 0) { try { return resolve(JSON.parse(so.slice(at))); } catch { /* fall through to the error */ } }
      reject(new Error((se.split('\n').find((l) => l.trim()) || `PowerShell exited with code ${code}`).trim().slice(0, 200)));
    });
  });
}

async function decodeWithWindows(list, maxDim) {
  if (process.platform !== 'win32') return (await import('./unix.js')).decodeOnUnix(list, maxDim);
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-see-'));
  try {
    const items = [];
    for (const [i, it] of list.entries()) {
      let p = it.path;
      if (!p) { p = path.join(dir, `in${i}.${it.format || 'img'}`); await fsp.writeFile(p, it.buf); }
      items.push({ path: path.resolve(p), out: path.join(dir, `out${i}.rgba`) });
    }
    const listFile = path.join(dir, 'list.json'); const script = path.join(dir, 'decode.ps1');
    await fsp.writeFile(listFile, JSON.stringify(items), 'utf8');
    await fsp.writeFile(script, `﻿${DECODE_SCRIPT}`, 'utf8');
    // The helper that stays running; the one-shot run when it cannot.
    let res;
    try { res = process.env.COMEDY_NO_DECODE_HELPER ? null : await decodeViaHelper(listFile, maxDim); } catch { res = null; }
    if (!res) res = await runPowerShell(script, ['-ListPath', listFile, '-MaxDim', String(maxDim)]);
    const arr = Array.isArray(res) ? res : [res];
    const out = [];
    for (const [i, r] of arr.entries()) {
      if (!r?.ok) { out.push({ ok: false, error: r?.error || 'Windows couldn’t open it' }); continue; }
      const bytes = await fsp.readFile(items[i].out);
      const n = bytes.length / 4;
      const sw = Math.max(1, Math.round(r.pw * r.k)); const sh = Math.max(1, Math.round(r.ph * r.k));
      const turned = r.ow !== r.pw; // EXIF said quarter turn: width and height swap
      let w = turned ? sh : sw; let h = turned ? sw : sh;
      if (w * h !== n) { if (sh * sw === n) { w = Math.round(r.ow * r.k) || sw; h = n / w; } if (!Number.isInteger(h) && r.oh > 0) { w = Math.max(1, Math.round(Math.sqrt(n * r.ow / r.oh))); h = Math.max(1, Math.round(n / w)); } }
      if (!w || !h || w * h * 4 > bytes.length) { out.push({ ok: false, error: 'decoded image size mismatch' }); continue; }
      out.push({ ok: true, img: { w, h, data: new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, w * h * 4) }, origW: r.ow, origH: r.oh, frames: r.frames || 1, codec: r.codec || '' });
    }
    return out;
  } finally { fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

// items: [{ name, path } | { name, data (base64) } | { name, buf }] -> [{ ok, img, format, origW, origH, frames, bytes, error }]
// img is at most maxDim pixels on its long side (origW/origH keep the real size).
export async function openImages(items, { maxDim = 2400, keepBuf = false } = {}) {
  const res = new Array(items.length);
  const viaWindows = [];
  for (const [i, it] of items.entries()) {
    try {
      const buf = it.buf || (it.path ? await fsp.readFile(it.path) : Buffer.from(String(it.data || ''), 'base64'));
      if (buf.length > 60e6) throw new Error('it is larger than 60 MB');
      const format = sniff(buf);
      res[i] = { ok: false, format, bytes: buf.length, buf };
      if ((format === 'png' && !(process.env.COMEDY_PHONE === '1' && buf.length > 5e5)) || format === 'bmp') { // (a phone's browser opens a big one ten times as fast: decodeOnUnix)
        try {
          const d = format === 'png' ? decodePng(buf) : decodeBmp(buf);
          const big = Math.max(d.w, d.h);
          const img = big > maxDim ? resizeImage(d, Math.round(d.w * maxDim / big), Math.round(d.h * maxDim / big)) : d;
          Object.assign(res[i], { ok: true, img, origW: d.w, origH: d.h, frames: d.frames || 1, ...(d.dpi ? { dpi: d.dpi } : {}), ...(d.meta ? { meta: d.meta } : {}) });
          continue;
        } catch { /* an odd PNG or BMP: let Windows try */ }
      }
      if (!format && !it.path) throw new Error('Comedy Harness doesn’t know this kind of picture');
      viaWindows.push({ i, path: it.path, buf, format });
    } catch (e) { res[i] = { ok: false, error: e.message }; }
  }
  if (viaWindows.length) {
    let got;
    try { got = await decodeWithWindows(viaWindows, maxDim); } catch (e) { got = viaWindows.map(() => ({ ok: false, error: e.message })); }
    viaWindows.forEach((v, k) => { Object.assign(res[v.i], got[k] || { ok: false, error: 'Windows couldn’t open it' }); });
  }
  if (!keepBuf) for (const r of res) if (r) delete r.buf;
  return res;
}

// ------------------------------------------------------------------ resampling (Pillow's separable filters)
const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
const FILTERS = {
  lanczos: [3, (x) => (x > -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0)],
  bilinear: [1, (x) => { x = Math.abs(x); return x < 1 ? 1 - x : 0; }],
  box: [0.5, (x) => (x > -0.5 && x <= 0.5 ? 1 : 0)],
};
function coeffs(inSize, outSize, kind) {
  const [sup, fn] = Object.hasOwn(FILTERS, kind) ? FILTERS[kind] : FILTERS.lanczos;
  const scale = inSize / outSize; const fscale = Math.max(scale, 1); const support = sup * fscale; const ss = 1 / fscale;
  const out = [];
  for (let xx = 0; xx < outSize; xx++) {
    const center = (xx + 0.5) * scale;
    const xmin = Math.max(0, Math.floor(center - support + 0.5)); const xmax = Math.min(inSize, Math.floor(center + support + 0.5));
    const ws = []; let tot = 0;
    for (let x = xmin; x < xmax; x++) { const wv = fn((x - center + 0.5) * ss); ws.push(wv); tot += wv; }
    if (!ws.length) { out.push([Math.min(inSize - 1, Math.max(0, Math.floor(center))), Float32Array.of(1)]); continue; }
    out.push([xmin, Float32Array.from(ws, (v) => (tot ? v / tot : 0))]);
  }
  return out;
}
// src: Float32Array or Uint8ClampedArray with ch interleaved channels -> Float32Array (bytes: a Uint8ClampedArray)
export function resample(src, sw, sh, ch, dw, dh, kind = 'lanczos', bytes = false) {
  dw = Math.max(1, Math.round(dw)); dh = Math.max(1, Math.round(dh));
  const cx = dw !== sw ? coeffs(sw, dw, kind) : null; const cy = dh !== sh ? coeffs(sh, dh, kind) : null;
  const fast = resized(src, sw, sh, ch, dw, dh, cx, cy, bytes); if (fast) return fast;
  let cur = src; let w = sw;
  if (cx) {
    const tmp = new Float32Array(dw * sh * ch);
    for (let y = 0; y < sh; y++) for (let x = 0; x < dw; x++) {
      const [x0, ws] = cx[x]; const o = (y * dw + x) * ch;
      for (let c = 0; c < ch; c++) { let s = 0; for (let k = 0; k < ws.length; k++) s += cur[(y * sw + x0 + k) * ch + c] * ws[k]; tmp[o + c] = s; }
    }
    cur = tmp; w = dw;
  }
  if (cy) {
    const tmp = new Float32Array(w * dh * ch);
    for (let y = 0; y < dh; y++) {
      const [y0, ws] = cy[y];
      for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) { let s = 0; for (let k = 0; k < ws.length; k++) s += cur[((y0 + k) * w + x) * ch + c] * ws[k]; tmp[(y * w + x) * ch + c] = s; }
    }
    cur = tmp;
  }
  return bytes ? Uint8ClampedArray.from(cur) : cur instanceof Float32Array ? cur : Float32Array.from(cur);
}
// An RGBA image at another size (box filter when shrinking, as a smooth downscale).
export function resizeImage(img, dw, dh, kind) {
  dw = Math.max(1, Math.round(dw)); dh = Math.max(1, Math.round(dh));
  if (dw === img.w && dh === img.h) return img;
  const k = kind || (dw < img.w && dh < img.h ? 'box' : 'bilinear');
  return { w: dw, h: dh, data: resample(img.data, img.w, img.h, 4, dw, dh, k, true) };
}
// Another size where every pixel is one of the picture's own, none mixed: for counting its colours.
export function nearestResize(img, dw, dh) {
  dw = Math.max(1, Math.round(dw)); dh = Math.max(1, Math.round(dh));
  const d = img.data.byteOffset % 4 ? Uint8ClampedArray.from(img.data) : img.data; const from = new Uint32Array(d.buffer, d.byteOffset, img.w * img.h);
  const to = new Uint32Array(dw * dh); const xs = Uint32Array.from({ length: dw }, (_, x) => Math.min(img.w - 1, Math.floor((x + 0.5) * img.w / dw)));
  for (let y = 0; y < dh; y++) { const row = Math.min(img.h - 1, Math.floor((y + 0.5) * img.h / dh)) * img.w; const o = y * dw; for (let x = 0; x < dw; x++) to[o + x] = from[row + xs[x]]; }
  return { w: dw, h: dh, data: new Uint8ClampedArray(to.buffer) };
}
export function crop(img, x, y, w, h) {
  x = Math.max(0, Math.min(img.w - 1, Math.round(x))); y = Math.max(0, Math.min(img.h - 1, Math.round(y)));
  w = Math.max(1, Math.min(img.w - x, Math.round(w))); h = Math.max(1, Math.min(img.h - y, Math.round(h)));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.w + x) * 4, ((y + r) * img.w + x + w) * 4), r * w * 4);
  return { w, h, data: out };
}

// ------------------------------------------------------------------ grey-level filters (EveryInk's OCR stages)
export const luma = (r, g, b) => (r * 299 + g * 587 + b * 114) / 1000;
// Transparent parts laid on white, as EveryInk's _flatten_transparency does before reading.
export function flattenWhite(img) {
  const d = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < d.length; i += 4) { const a = img.data[i + 3] / 255; d[i] = img.data[i] * a + 255 * (1 - a); d[i + 1] = img.data[i + 1] * a + 255 * (1 - a); d[i + 2] = img.data[i + 2] * a + 255 * (1 - a); d[i + 3] = 255; }
  return { w: img.w, h: img.h, data: d };
}
export function toGray(img) {
  const g = new Float32Array(img.w * img.h);
  for (let p = 0, i = 0; p < g.length; p++, i += 4) g[p] = Math.floor(luma(img.data[i], img.data[i + 1], img.data[i + 2]));
  return { w: img.w, h: img.h, g };
}
export const mapGray = (G, fn) => ({ w: G.w, h: G.h, g: G.g.map(fn) });
export const invertGray = (G) => mapGray(G, (v) => 255 - v);
export function resizeGray(G, dw, dh, kind = 'lanczos') {
  const g = resample(G.g, G.w, G.h, 1, dw, dh, kind);
  for (let i = 0; i < g.length; i++) g[i] = g[i] < 0 ? 0 : g[i] > 255 ? 255 : g[i];
  return { w: Math.max(1, Math.round(dw)), h: Math.max(1, Math.round(dh)), g };
}
// One direction of a separable blur, edges repeated. The middle of each row or column skips the edge checks.
function blurPass(src, w, h, k, r, horizontal) {
  const out = new Float32Array(src.length);
  const len = horizontal ? w : h; const lines = horizontal ? h : w; const step = horizontal ? 1 : w; const lineStep = horizontal ? w : 1;
  for (let l = 0; l < lines; l++) {
    const base = l * lineStep;
    for (let p = 0; p < len; p++) {
      let s = 0;
      if (p >= r && p < len - r) { let at = base + (p - r) * step; for (let j = 0; j <= 2 * r; j++, at += step) s += src[at] * k[j]; }
      else for (let j = -r; j <= r; j++) { const q = p + j < 0 ? 0 : p + j >= len ? len - 1 : p + j; s += src[base + q * step] * k[j + r]; }
      out[base + p * step] = s;
    }
  }
  return out;
}
export function gaussianBlur(G, sigma) {
  if (sigma <= 0) return G;
  const r = Math.max(1, Math.ceil(sigma * 3)); const k = new Float32Array(r * 2 + 1); let t = 0;
  for (let j = -r; j <= r; j++) { k[j + r] = Math.exp(-(j * j) / (2 * sigma * sigma)); t += k[j + r]; }
  for (let j = 0; j < k.length; j++) k[j] /= t;
  return { w: G.w, h: G.h, g: blurPass(blurPass(G.g, G.w, G.h, k, r, true), G.w, G.h, k, r, false) };
}
// Pillow's UnsharpMask(radius, percent, threshold)
export function unsharp(G, radius = 2, percent = 150, threshold = 3) {
  const b = gaussianBlur(G, radius).g; const out = new Float32Array(G.g.length);
  for (let i = 0; i < out.length; i++) { const d = G.g[i] - b[i]; const v = Math.abs(d) >= threshold ? G.g[i] + d * percent / 100 : G.g[i]; out[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
  return { w: G.w, h: G.h, g: out };
}
// Pillow's ImageOps.autocontrast(cutoff)
export function autocontrast(G, cutoff = 0) {
  const hist = new Float64Array(256); for (const v of G.g) hist[Math.max(0, Math.min(255, Math.round(v)))]++;
  const n = G.g.length;
  if (cutoff) {
    let cut = Math.floor(n * cutoff / 100);
    for (let lo = 0; lo < 256 && cut > 0; lo++) { if (cut > hist[lo]) { cut -= hist[lo]; hist[lo] = 0; } else { hist[lo] -= cut; cut = 0; } }
    cut = Math.floor(n * cutoff / 100);
    for (let hi = 255; hi >= 0 && cut > 0; hi--) { if (cut > hist[hi]) { cut -= hist[hi]; hist[hi] = 0; } else { hist[hi] -= cut; cut = 0; } }
  }
  let lo = 0; while (lo < 255 && !hist[lo]) lo++;
  let hi = 255; while (hi > 0 && !hist[hi]) hi--;
  if (hi <= lo) return G;
  const scale = 255 / (hi - lo); const offset = -lo * scale;
  return mapGray(G, (v) => { const x = Math.floor(Math.round(v) * scale + offset); return x < 0 ? 0 : x > 255 ? 255 : x; });
}
// Pillow's ImageEnhance.Contrast(factor): blend with the picture's mean grey
export function contrastGray(G, factor) {
  let s = 0; for (const v of G.g) s += v; const mean = Math.floor(s / G.g.length + 0.5);
  return mapGray(G, (v) => { const x = mean + (v - mean) * factor; return x < 0 ? 0 : x > 255 ? 255 : x; });
}
export function contrastRgb(img, factor) {
  let s = 0; const n = img.w * img.h;
  for (let i = 0; i < img.data.length; i += 4) s += Math.floor(luma(img.data[i], img.data[i + 1], img.data[i + 2]));
  const mean = Math.floor(s / n + 0.5); const d = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < d.length; i += 4) { d[i] = mean + (img.data[i] - mean) * factor; d[i + 1] = mean + (img.data[i + 1] - mean) * factor; d[i + 2] = mean + (img.data[i + 2] - mean) * factor; d[i + 3] = 255; }
  return { w: img.w, h: img.h, data: d };
}
// Pillow's MinFilter(3): each pixel becomes the darkest of its 3×3 neighbours (thicker dark strokes)
export function minFilter3(G) {
  const { w, h, g } = G; const out = new Float32Array(g.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 255;
    for (let dy = -1; dy <= 1; dy++) { const yy = Math.min(h - 1, Math.max(0, y + dy)); for (let dx = -1; dx <= 1; dx++) { const v = g[yy * w + Math.min(w - 1, Math.max(0, x + dx))]; if (v < m) m = v; } }
    out[y * w + x] = m;
  }
  return { w, h, g: out };
}
export const blendGray = (A, B, t) => ({ w: A.w, h: A.h, g: A.g.map((v, i) => v * (1 - t) + B.g[i] * t) });
export function padGray(G, p, fill = 255) {
  const w = G.w + p * 2; const h = G.h + p * 2; const g = new Float32Array(w * h).fill(fill);
  for (let y = 0; y < G.h; y++) g.set(G.g.subarray(y * G.w, (y + 1) * G.w), (y + p) * w + p);
  return { w, h, g };
}
// Separable box blur on a Float32Array (used by adaptive OCR thresholding and saliency highlights).
export function boxBlurArray(a, w, h, size) {
  const r = Math.max(1, Math.floor(size / 2)); const tmp = new Float32Array(a.length); const out = new Float32Array(a.length);
  for (let y = 0; y < h; y++) { let s = 0; let n = 0; for (let x = -r; x <= r; x++) if (x >= 0 && x < w) { s += a[y * w + x]; n++; } for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; const xo = x - r; const xi = x + r + 1; if (xo >= 0) { s -= a[y * w + xo]; n--; } if (xi < w) { s += a[y * w + xi]; n++; } } }
  for (let x = 0; x < w; x++) { let s = 0; let n = 0; for (let y = -r; y <= r; y++) if (y >= 0 && y < h) { s += tmp[y * w + x]; n++; } for (let y = 0; y < h; y++) { out[y * w + x] = s / n; const yo = y - r; const yi = y + r + 1; if (yo >= 0) { s -= tmp[yo * w + x]; n--; } if (yi < h) { s += tmp[yi * w + x]; n++; } } }
  return out;
}
// Sobel edge strength and direction on a grey picture
export function sobel(G) {
  const { w, h, g } = G; const mag = new Float32Array(w * h); const dir = new Float32Array(w * h);
  const at = (x, y) => g[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = -at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1) + at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1);
    const gy = -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
    mag[y * w + x] = Math.hypot(gx, gy); dir[y * w + x] = Math.atan2(gy, gx);
  }
  return { mag, dir };
}
