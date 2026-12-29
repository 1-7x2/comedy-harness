// The installed fonts of a Mac or a Linux PC, for 3D text (findFont in renderhost.js). Windows lists its fonts in the registry;
// these two only have folders, so the names are read from the files themselves. Only fonts that public 3D text can draw count:
// TrueType outlines (a glyf table), and of a collection (.ttc) its first font, as lib/media/page/ttf.js reads it.
// Until 2026-12-27 only Windows' folders were looked at, so 3D text had no font at all on the other two systems.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const unixFontDirs = (platform = process.platform, home = os.homedir()) => (platform === 'darwin'
  ? ['/System/Library/Fonts', '/Library/Fonts', path.join(home, 'Library', 'Fonts')]
  : ['/usr/share/fonts', '/usr/local/share/fonts', path.join(home, '.local', 'share', 'fonts'), path.join(home, '.fonts'), '/run/current-system/sw/share/X11/fonts']);
const MAX_FILES = 4000;

function filesIn(dirs) {
  const out = []; const queue = dirs.map((d) => [d, 0]);
  while (queue.length && out.length < MAX_FILES) {
    const [dir, depth] = queue.shift(); let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of list) { const full = path.join(dir, e.name); if (e.isDirectory()) { if (depth < 6) queue.push([full, depth + 1]); } else if (/\.(ttf|ttc)$/i.test(e.name)) out.push(full); }
  }
  return out;
}

// What a font calls itself: ["dejavu sans bold", …], [] for a file 3D text can't draw. Reads only the few parts it needs.
const PLAIN = /^(regular|normal|roman|book|standard)$/i;
export function fontNames(file) {
  let fd; try { fd = fs.openSync(file, 'r'); } catch { return []; }
  const at = (pos, len) => { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, pos); return b.subarray(0, n); };
  try {
    let base = 0; let head = at(0, 16); if (head.toString('latin1', 0, 4) === 'ttcf') { base = head.readUInt32BE(12); head = at(base, 16); }
    if (head.toString('latin1', 0, 4) === 'OTTO') return [];
    const count = Math.min(head.readUInt16BE(4), 200); const dir = at(base + 12, count * 16); const tables = new Map();
    for (let i = 0; i + 16 <= dir.length; i += 16) tables.set(dir.toString('latin1', i, i + 4), [dir.readUInt32BE(i + 8), dir.readUInt32BE(i + 12)]);
    if (!tables.has('glyf') || !tables.has('name')) return [];
    const [pos, len] = tables.get('name'); const t = at(pos, Math.min(len, 1 << 20)); const strings = t.readUInt16BE(4); const got = {};
    for (let i = 0; i < t.readUInt16BE(2); i++) {
      const r = 6 + i * 12; if (r + 12 > t.length) break;
      const system = t.readUInt16BE(r); const lang = t.readUInt16BE(r + 4); const id = t.readUInt16BE(r + 6); if (![1, 2, 4, 16, 17].includes(id)) continue;
      const rank = system === 3 && lang === 0x409 ? 3 : system === 0 ? 2 : system === 1 && lang === 0 ? 1 : 0; if (!rank || (got[id]?.rank || 0) >= rank) continue;
      const raw = Buffer.from(t.subarray(strings + t.readUInt16BE(r + 10), strings + t.readUInt16BE(r + 10) + t.readUInt16BE(r + 8)));
      got[id] = { rank, text: (system === 1 ? raw.toString('latin1') : raw.subarray(0, raw.length & ~1).swap16().toString('utf16le')).trim() };
    }
    const names = [got[4]?.text]; for (const [family, style] of [[1, 2], [16, 17]]) { const f = got[family]?.text; if (!f) continue; const s = got[style]?.text || 'Regular'; names.push(`${f} ${s}`); if (PLAIN.test(s)) names.push(f); }
    return [...new Set(names.filter(Boolean).map((n) => n.toLowerCase().replace(/\s+/g, ' ')))];
  } catch { return []; } finally { fs.closeSync(fd); }
}
export function unixFonts({ platform = process.platform, home = os.homedir(), dirs = unixFontDirs(platform, home) } = {}) {
  const map = new Map(); for (const f of filesIn(dirs)) for (const n of fontNames(f)) if (!map.has(n)) map.set(n, f);
  return map;
}

// The closest installed font for one that only Windows has. Guides, and models, write "Segoe UI Black": elsewhere the text is
// drawn in a font that looks like it. null when nothing here comes close (Chinese, Japanese and Korean need their letters).
const LIKE = [
  [/yahei/, ['heiti sc', 'stheiti', 'wenquanyi micro hei', 'wenquanyi zen hei', 'arial unicode ms', 'droid sans fallback']],
  [/yu gothic/, ['takaogothic', 'ipagothic', 'ipaexgothic', 'vl gothic', 'arial unicode ms', 'droid sans fallback']],
  [/malgun/, ['applegothic', 'nanumgothic', 'nanum gothic', 'arial unicode ms', 'droid sans fallback']],
  [/consolas/, ['menlo', 'monaco', 'dejavu sans mono', 'liberation mono', 'noto sans mono', 'ubuntu mono', 'freemono', 'courier new']],
  [/georgia|times/, ['georgia', 'times new roman', 'dejavu serif', 'liberation serif', 'noto serif', 'freeserif']],
  [/black|impact/, ['arial black', 'impact', 'noto sans black', 'roboto black', 'inter black']],
  [/./, ['arial', 'helvetica neue', 'helvetica', 'noto sans', 'liberation sans', 'dejavu sans', 'roboto', 'ubuntu', 'open sans', 'freesans', 'lato', 'cantarell', 'adwaita sans']],
];
export function closestFont(name, fonts) {
  if (!fonts?.size) return null;
  const want = String(name || '').toLowerCase(); const bold = /bold|black|impact/.test(want); const cjk = /yahei|yu gothic|malgun/.test(want);
  const own = LIKE.find(([re]) => re.test(want))[1]; const list = cjk || own === LIKE.at(-1)[1] ? own : [...own, ...LIKE.at(-1)[1]];
  for (const n of list) for (const x of bold && !/black|impact/.test(n) ? [`${n} bold`] : [n]) if (fonts.has(x)) return fonts.get(x);
  for (const n of list) if (fonts.has(n)) return fonts.get(n);
  return null;
}
// (the names a wrong one is answered with, in the letters people write them in)
export const UNIX_COMMON = ['Helvetica', 'Helvetica Neue', 'Futura', 'Noto Sans', 'Noto Sans Bold', 'Liberation Sans', 'Liberation Sans Bold', 'DejaVu Sans', 'DejaVu Sans Bold', 'DejaVu Serif', 'Ubuntu', 'Ubuntu Bold', 'Roboto', 'Roboto Bold'];
