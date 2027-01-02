// A small QR code maker (for pairing a phone, roadmap Later 1, and make_qr, item T75): byte mode, error correction level M, the mask with the
// lowest penalty. Written from the QR standard (ISO/IEC 18004); no packages.
// qrMatrix(text) -> { size, modules: boolean[][] (true = dark) }; qrSvg(text) -> an SVG with a quiet zone. Versions 1 to 10 (up to 213 bytes,
// plenty for a pairing link); most: 40 takes up to 2,331 bytes.

// Level M, version 1 to 40: error correction codewords per block, and how many blocks there are (the standard's table 9)
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
// The fields that hold data: all but the finders, the timing, the alignment patterns, the format and the version.
function roomOf(v) { let n = (16 * v + 128) * v + 64; if (v >= 2) { const k = Math.floor(v / 7) + 2; n -= (25 * k - 10) * k - 55; if (v >= 7) n -= 36; } return n; }
// Per version: [error correction codewords per block, data codewords of each block]
const M_BLOCKS = [null, ...ECC.map((ecc, i) => { const all = Math.floor(roomOf(i + 1) / 8); const n = BLOCKS[i]; const short = n - (all % n); return [ecc, Array.from({ length: n }, (_, b) => Math.floor(all / n) - ecc + (b < short ? 0 : 1))]; })];
const ALIGN = [null, ...ECC.map((_, i) => { const v = i + 1; if (v === 1) return []; const k = Math.floor(v / 7) + 2; const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (k * 2 - 2)) * 2; return [6, ...Array.from({ length: k - 1 }, (_x, j) => v * 4 + 10 - step * (k - 2 - j))]; })];
const REMAINDER = [0, ...ECC.map((_, i) => roomOf(i + 1) % 8)];
const bytesIn = (v) => M_BLOCKS[v][1].reduce((a, b) => a + b, 0) - (v <= 9 ? 2 : 3);

function gfMul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; }
function rsDivisor(degree) {
  const r = new Array(degree).fill(0); r[degree - 1] = 1; let root = 1;
  for (let i = 0; i < degree; i++) { for (let j = 0; j < degree; j++) { r[j] = gfMul(r[j], root); if (j + 1 < degree) r[j] ^= r[j + 1]; } root = gfMul(root, 0x02); }
  return r;
}
function rsRemainder(data, divisor) {
  const r = new Array(divisor.length).fill(0);
  for (const b of data) { const f = b ^ r.shift(); r.push(0); divisor.forEach((c, i) => { r[i] ^= gfMul(c, f); }); }
  return r;
}

export function qrMatrix(text, { most = 10 } = {}) {
  const bytes = [...Buffer.from(String(text), 'utf8')];
  let version = 0;
  for (let v = 1; v <= most; v++) { const cap = M_BLOCKS[v][1].reduce((a, b) => a + b, 0) * 8; if (4 + (v <= 9 ? 8 : 16) + bytes.length * 8 <= cap) { version = v; break; } }
  if (!version) throw new Error(`Too long for a QR code here (${bytesIn(most).toLocaleString('en-US')} bytes at most).`);
  const [eccLen, blocks] = M_BLOCKS[version];
  const dataLen = blocks.reduce((a, b) => a + b, 0);
  // the bits: mode, count, bytes, terminator, then pad bytes
  const bits = [];
  const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(0b0100, 4); put(bytes.length, version <= 9 ? 8 : 16); for (const b of bytes) put(b, 8);
  put(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < dataLen; pad ^= 0xec ^ 0x11) data.push(pad);
  // blocks, error correction, interleaving
  const div = rsDivisor(eccLen); const dBlocks = []; const eBlocks = []; let k = 0;
  for (const n of blocks) { const d = data.slice(k, k + n); k += n; dBlocks.push(d); eBlocks.push(rsRemainder(d, div)); }
  const words = [];
  for (let i = 0; i < Math.max(...blocks); i++) for (const d of dBlocks) if (i < d.length) words.push(d[i]);
  for (let i = 0; i < eccLen; i++) for (const e of eBlocks) words.push(e[i]);

  const size = 17 + version * 4;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // timing
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) { // finders and their separators
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx; const y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } }
  }
  const al = ALIGN[version];
  for (let i = 0; i < al.length; i++) for (let j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const drawFormat = (mask) => {
    const d = (0b00 << 3) | mask; // level M
    let rem = d; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const b = ((d << 10) | rem) ^ 0x5412; const bit = (i) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true); // the dark module
  };
  drawFormat(0); // (reserves the format areas)
  if (version >= 7) {
    let rem = version; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const b = (version << 12) | rem;
    for (let i = 0; i < 18; i++) { const dark = ((b >>> i) & 1) === 1; const a = size - 11 + (i % 3); const c = Math.floor(i / 3); set(a, c, dark); set(c, a, dark); }
  }
  // the codewords, two columns at a time, up and down from the bottom right
  const all = [...words]; const total = all.length * 8 + REMAINDER[version];
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j; const up = ((right + 1) & 2) === 0; const y = up ? size - 1 - vert : vert;
      if (fn[y][x] || i >= total) continue;
      mod[y][x] = i < all.length * 8 ? ((all[i >>> 3] >>> (7 - (i & 7))) & 1) === 1 : false;
      i++;
    }
  }
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const applyMask = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x]; };
  let best = 0; let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    applyMask(m); drawFormat(m);
    const s = penalty(mod, size);
    if (s < bestScore) { bestScore = s; best = m; }
    applyMask(m); // (undo: a mask is its own inverse)
  }
  applyMask(best); drawFormat(best);
  return { size, version, mask: best, modules: mod };
}

function penalty(m, size) {
  let score = 0;
  const line = (get) => {
    let run = 1;
    for (let i = 1; i < size; i++) { if (get(i) === get(i - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; } else run = 1; }
    const seq = Array.from({ length: size }, (_, i) => (get(i) ? 1 : 0)).join('');
    for (const p of ['10111010000', '00001011101']) { let at = seq.indexOf(p); while (at >= 0) { score += 40; at = seq.indexOf(p, at + 1); } }
  };
  for (let y = 0; y < size; y++) line((x) => m[y][x]);
  for (let x = 0; x < size; x++) line((y) => m[y][x]);
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) score += 3; }
  let dark = 0; for (const row of m) for (const c of row) if (c) dark++;
  score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  return score;
}

// An SVG with a 4-module quiet zone: dark modules on white (what phone cameras read best).
export function qrSvg(text, { px = 6, most } = {}) {
  const { size, modules } = qrMatrix(text, { most });
  const q = 4; const n = size + q * 2;
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules[y][x]) d += `M${x + q} ${y + q}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${n * px}" height="${n * px}" shape-rendering="crispEdges" role="img"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
// The same as a picture's pixels, one gray byte each: { width, height, data, channels: 1 } for encodePng (lib/media/png.js).
export function qrPixels({ size, modules }, { px = 0 } = {}) {
  const q = 4; const n = size + q * 2; const k = px || Math.max(4, Math.ceil(800 / n)); const width = n * k; const data = Buffer.alloc(width * width, 255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules[y][x]) for (let i = 0; i < k; i++) data.fill(0, ((y + q) * k + i) * width + (x + q) * k, ((y + q) * k + i) * width + (x + q + 1) * k);
  return { width, height: width, data, channels: 1 };
}
// And for a terminal: two rows in one line, black on white whatever colors the terminal has.
export function qrLines({ size, modules }) {
  const q = 2; const at = (x, y) => x >= q && y >= q && x < size + q && y < size + q && modules[y - q][x - q]; const out = [];
  for (let y = 0; y < size + q * 2; y += 2) { let line = ''; for (let x = 0; x < size + q * 2; x++) { const a = at(x, y); const b = at(x, y + 1); line += a && b ? '█' : a ? '▀' : b ? '▄' : ' '; } out.push(`\x1b[30;107m${line}\x1b[0m`); }
  return out;
}
