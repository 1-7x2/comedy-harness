// Where the faces in a picture are, for edit_image with hide: "faces" (roadmap item T89): Windows' own face finder, or macOS's Vision. Nothing is
// downloaded, nothing leaves the PC, and it only says where a face is, never whose. Linux brings no such thing along, so there the places are given.
import { execFile } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { decodePng, encodeBmp, runPowerShell, toGray } from './image.js';

export const NO_FACES = 'Faces can\'t be found by themselves on Linux. Give their places instead, as "x,y,width,height" in pixels or percent.';
const WINDOWS = `param([string]$List)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.FaceAnalysis.FaceDetector, Windows.Media.FaceAnalysis, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.FaceAnalysis.DetectedFace, Windows.Media.FaceAnalysis, ContentType = WindowsRuntime] | Out-Null
if (-not [Windows.Media.FaceAnalysis.FaceDetector]::IsSupported) { Write-Output '{"error":"Windows has no face finder on this PC."}'; exit 0 }
$det = Await ([Windows.Media.FaceAnalysis.FaceDetector]::CreateAsync()) ([Windows.Media.FaceAnalysis.FaceDetector]); $parts = @()
foreach ($file in [System.IO.File]::ReadAllLines($List)) {
  $f = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($file)) ([Windows.Storage.StorageFile])
  $s = Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $d = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $b = Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $g = [Windows.Graphics.Imaging.SoftwareBitmap]::Convert($b, [Windows.Graphics.Imaging.BitmapPixelFormat]::Gray8)
  $faces = Await ($det.DetectFacesAsync($g)) ([System.Collections.Generic.IList[Windows.Media.FaceAnalysis.DetectedFace]]); $s.Dispose()
  $all = @($faces | ForEach-Object { '[' + (@($_.FaceBox.X, $_.FaceBox.Y, $_.FaceBox.Width, $_.FaceBox.Height) -join ',') + ']' })
  $parts += '[' + ($all -join ',') + ']'
}
Write-Output ('{"parts":[' + ($parts -join ',') + ']}')
`;
// Vision gives each place as parts of the picture, from the bottom left.
const APPLE = `ObjC.import('Foundation'); ObjC.import('Vision');
function run(argv) {
  var list = JSON.parse(ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(argv[0], $.NSUTF8StringEncoding, null))); var parts = [];
  for (var k = 0; k < list.length; k++) {
    var it = list[k]; var ask = $.VNDetectFaceRectanglesRequest.alloc.init; var err = Ref();
    var on = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(it.file), $.NSDictionary.dictionary);
    if (!on.performRequestsError($.NSArray.arrayWithObject(ask), err)) return JSON.stringify({ error: ObjC.unwrap(err[0].localizedDescription) || 'not looked at' });
    var found = ask.results; var n = found.isNil() ? 0 : Number(found.count); var out = [];
    for (var i = 0; i < n; i++) { var b = found.objectAtIndex(i).boundingBox; out.push([b.origin.x * it.w, (1 - b.origin.y - b.size.height) * it.h, b.size.width * it.w, b.size.height * it.h]); }
    parts.push(out);
  }
  return JSON.stringify({ parts: parts });
}`;
const apple = (args, signal) => new Promise((resolve, reject) => { execFile('/usr/bin/osascript', ['-l', 'JavaScript', ...args], { encoding: 'utf8', timeout: 60000, signal }, (e, out, err) => { try { resolve(JSON.parse(out)); } catch { reject(new Error(String(err || e?.message || 'macOS could not look for faces').split('\n')[0])); } }); });

// The box a finder gives goes from the eyebrows to the chin: what makes a person known is more than that (hair, ears), so it grows on every side.
export function wholeHead([x, y, w, h], W, H) { const l = Math.max(0, x - w * 0.28); const t = Math.max(0, y - h * 0.42); return { x: l, y: t, width: Math.min(W, x + w * 1.28) - l, height: Math.min(H, y + h * 1.22) - t }; }
// The parts that are looked at: all of it, then overlapping squares. A finder makes a big photo small first, and the faces at the back of a group
// (40 of 3,000 pixels wide) were lost with that: 6 of 12. One that is missed stays readable, so it looks closer.
export function partsOf(W, H) { const out = [{ x: 0, y: 0, w: W, h: H }]; for (const side of [1200, 560]) { if (Math.max(W, H) <= side * 1.15) continue; const step = side * 0.72; const at = (all) => { const n = Math.max(1, Math.ceil((all - side) / step) + 1); return Array.from({ length: n }, (_, i) => (n === 1 ? 0 : Math.round((i * Math.max(0, all - side)) / (n - 1)))); }; for (const y of at(H)) for (const x of at(W)) out.push({ x, y, w: Math.min(side, W - x), h: Math.min(side, H - y) }); } return out.slice(0, 160); }
// The same face found in several parts counts once.
export function oncePerFace(list) {
  const kept = []; for (const f of [...list].sort((a, b) => b[2] * b[3] - a[2] * a[3])) { const [x, y, w, h] = f; if (!kept.some(([X, Y, A, B]) => { const o = Math.max(0, Math.min(x + w, X + A) - Math.max(x, X)) * Math.max(0, Math.min(y + h, Y + B) - Math.max(y, Y)); return o > 0.35 * w * h; })) kept.push(f); } return kept;
}
// png: the picture. -> the heads, biggest first, as { x, y, width, height } in its pixels
export async function findFaces(png, { signal, platform = process.platform, powershell = runPowerShell, osascript = apple } = {}) {
  if (platform !== 'win32' && platform !== 'darwin') throw new Error(NO_FACES); const img = decodePng(png); const { w: width, h: height } = img; const parts = partsOf(width, height); const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'comedy-faces-'));
  try {
    const gray = toGray(img); const cut = ({ x, y, w, h }) => { const g = new Uint8Array(w * h); for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) g[r * w + c] = gray.g[(y + r) * width + x + c]; return encodeBmp(w, h, { gray: g }); };
    const files = []; for (const [i, p] of parts.entries()) { const file = path.join(dir, `part${i}.bmp`); await fsp.writeFile(file, cut(p)); files.push(file); } const win = platform === 'win32'; const script = path.join(dir, win ? 'faces.ps1' : 'faces.js'); const list = path.join(dir, win ? 'list.txt' : 'list.json');
    await fsp.writeFile(script, win ? `\uFEFF${WINDOWS}` : APPLE, 'utf8'); await fsp.writeFile(list, win ? files.join('\r\n') : JSON.stringify(files.map((file, i) => ({ file, w: parts[i].w, h: parts[i].h }))), 'utf8');
    const r = win ? await powershell(script, ['-List', list], 90000, signal) : await osascript([script, list], signal); if (r.error) throw new Error(r.error);
    return oncePerFace((r.parts || []).flatMap((found, i) => found.map(([x, y, w, h]) => [x + parts[i].x, y + parts[i].y, w, h]))).map((f) => wholeHead(f, width, height)).filter((f) => f.width > 1 && f.height > 1);
  } finally { await fsp.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}); }
}
