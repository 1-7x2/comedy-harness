// Glyph outlines from a TrueType font (the fonts Windows ships: .ttf, and the first font of a .ttc), turned into the
// data THREE.Font reads, so 3D text (kit.text3d) can use any installed font, offline. Reads cmap (format 4 and 12),
// hmtx, loca and glyf (simple and composite glyphs). Fonts with CFF outlines (most .otf) have no glyf table and are
// refused with a clear message; there is no kerning (GPOS), only each glyph's own advance.

export function parseTTF(buffer) {
  const dv = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer.buffer, buffer.byteOffset || 0, buffer.byteLength);
  if (dv.byteLength < 12) throw new Error('The font file is damaged or truncated.');
  const tag = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  let base = 0;
  if (tag(0) === 'ttcf') {
    if (dv.byteLength < 16) throw new Error('The font collection header is truncated.');
    base = dv.getUint32(12); // a collection: its first font
  }
  if (base + 12 > dv.byteLength) throw new Error('The font header is truncated.');
  if (tag(base) === 'OTTO') throw new Error('This font has PostScript (CFF) outlines, which 3D text cannot read. Use a TrueType font (.ttf), like Segoe UI, Arial or Impact.');
  const tables = Object.create(null);
  const n = dv.getUint16(base + 4);
  if (base + 12 + n * 16 > dv.byteLength) throw new Error('The font table directory is truncated.');
  for (let i = 0; i < n; i++) {
    const r = base + 12 + i * 16;
    tables[tag(r)] = { offset: dv.getUint32(r + 8), length: dv.getUint32(r + 12) };
  }
  for (const t of ['head', 'hhea', 'hmtx', 'maxp', 'cmap']) if (!tables[t]) throw new Error(`The font has no ${t} table.`);
  if (!tables.glyf || !tables.loca) throw new Error('This font has no TrueType outlines (glyf), which 3D text needs. Use a .ttf font like Segoe UI, Arial or Impact.');
  if (tables.head.offset + 52 > dv.byteLength || tables.hhea.offset + 36 > dv.byteLength || tables.maxp.offset + 6 > dv.byteLength) {
    throw new Error('The font header tables are truncated.');
  }

  const head = tables.head.offset;
  const unitsPerEm = dv.getUint16(head + 18);
  const longLoca = dv.getInt16(head + 50) === 1;
  const numGlyphs = dv.getUint16(tables.maxp.offset + 4);
  const hhea = tables.hhea.offset;
  const ascender = dv.getInt16(hhea + 4);
  const descender = dv.getInt16(hhea + 6);
  const lineGap = dv.getInt16(hhea + 8);
  const numHMetrics = dv.getUint16(hhea + 34);
  if (!unitsPerEm || !numHMetrics) throw new Error('The font metrics header is damaged.');

  const advance = (g) => {
    const off = tables.hmtx.offset + 4 * Math.min(g, numHMetrics - 1);
    return off + 2 <= dv.byteLength ? dv.getUint16(off) : 0;
  };
  const loca = (g) => {
    const off = longLoca ? tables.loca.offset + 4 * g : tables.loca.offset + 2 * g;
    if (off + (longLoca ? 4 : 2) > dv.byteLength) return 0;
    return longLoca ? dv.getUint32(off) : dv.getUint16(off) * 2;
  };

  // cmap: Windows Unicode full (3,10) or BMP (3,1), else a Unicode (0,x) subtable.
  const cmap = tables.cmap.offset;
  let sub = -1; let best = -1;
  for (let i = 0, k = dv.getUint16(cmap + 2); i < k; i++) {
    const r = cmap + 4 + i * 8;
    const pid = dv.getUint16(r); const eid = dv.getUint16(r + 2); const off = cmap + dv.getUint32(r + 4);
    const fmt = dv.getUint16(off);
    if (fmt !== 4 && fmt !== 12) continue;
    const rank = pid === 3 && eid === 10 ? 3 : pid === 3 && eid === 1 ? 2 : pid === 0 ? 1 : 0;
    if (rank > best) { best = rank; sub = off; }
  }
  if (sub < 0) throw new Error('The font has no Unicode character map.');
  const glyphIndex = (cp) => {
    if (dv.getUint16(sub) === 12) {
      const groups = dv.getUint32(sub + 12);
      let lo = 0; let hi = groups - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1; const g = sub + 16 + mid * 12;
        const s = dv.getUint32(g); const e = dv.getUint32(g + 4);
        if (cp < s) hi = mid - 1; else if (cp > e) lo = mid + 1; else return dv.getUint32(g + 8) + (cp - s);
      }
      return 0;
    }
    if (cp > 0xffff) return 0;
    const segX2 = dv.getUint16(sub + 6);
    const ends = sub + 14; const starts = ends + segX2 + 2; const deltas = starts + segX2; const ranges = deltas + segX2;
    for (let i = 0; i < segX2 / 2; i++) {
      if (cp > dv.getUint16(ends + i * 2)) continue;
      const start = dv.getUint16(starts + i * 2);
      if (cp < start) return 0;
      const delta = dv.getInt16(deltas + i * 2); const ro = dv.getUint16(ranges + i * 2);
      if (ro === 0) return (cp + delta) & 0xffff;
      const gi = dv.getUint16(ranges + i * 2 + ro + (cp - start) * 2);
      return gi === 0 ? 0 : (gi + delta) & 0xffff;
    }
    return 0;
  };

  // Contours of a glyph: [[{x, y, on}]], composite glyphs flattened with their transforms.
  const contours = (g, depth = 0) => {
    if (g < 0 || g >= numGlyphs || depth > 8) return [];
    const start = loca(g); const end = loca(g + 1);
    if (end <= start) return []; // a space
    const p = tables.glyf.offset + start;
    const nc = dv.getInt16(p);
    if (nc >= 0) {
      const endPts = []; let maxPt = -1;
      for (let i = 0; i < nc; i++) { const ep = dv.getUint16(p + 10 + i * 2); endPts.push(ep); if (ep > maxPt) maxPt = ep; }
      const count = nc ? maxPt + 1 : 0;
      let o = p + 10 + nc * 2; o += 2 + dv.getUint16(o); // the hinting instructions
      const flags = [];
      while (flags.length < count) {
        const f = dv.getUint8(o++); flags.push(f);
        if (f & 8) { let rep = dv.getUint8(o++); while (rep-- > 0 && flags.length < count) flags.push(f); }
      }
      const xs = []; let v = 0;
      for (const f of flags) {
        if (f & 2) { const d = dv.getUint8(o++); v += f & 16 ? d : -d; } else if (!(f & 16)) { v += dv.getInt16(o); o += 2; }
        xs.push(v);
      }
      const ys = []; v = 0;
      for (const f of flags) {
        if (f & 4) { const d = dv.getUint8(o++); v += f & 32 ? d : -d; } else if (!(f & 32)) { v += dv.getInt16(o); o += 2; }
        ys.push(v);
      }
      const out = []; let s = 0;
      for (const e of endPts) { const c = []; for (let i = s; i <= e; i++) c.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) }); out.push(c); s = e + 1; }
      return out;
    }
    const out = []; let o = p + 10; let more = true;
    while (more) {
      const f = dv.getUint16(o); const gi = dv.getUint16(o + 2); o += 4;
      let dx; let dy;
      if (f & 1) { dx = dv.getInt16(o); dy = dv.getInt16(o + 2); o += 4; } else { dx = dv.getInt8(o); dy = dv.getInt8(o + 1); o += 2; }
      if (!(f & 2)) { dx = 0; dy = 0; } // (matching points: rare; placed at the origin)
      let a = 1; let b = 0; let c = 0; let d = 1;
      const f2 = (at) => dv.getInt16(at) / 16384;
      if (f & 8) { a = d = f2(o); o += 2; } else if (f & 0x40) { a = f2(o); d = f2(o + 2); o += 4; } else if (f & 0x80) { a = f2(o); b = f2(o + 2); c = f2(o + 4); d = f2(o + 6); o += 8; }
      for (const ct of contours(gi, depth + 1)) out.push(ct.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on })));
      more = !!(f & 0x20);
    }
    return out;
  };

  // A contour as typeface commands: TrueType's quadratic splines, with the on-curve points between two off-curve ones.
  const outline = (cs) => {
    const r = Math.round; let s = '';
    for (const c of cs) {
      if (c.length < 2) continue;
      const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, on: true });
      let first = c.findIndex((q) => q.on);
      let pts; let startPt;
      if (first < 0) { startPt = mid(c[c.length - 1], c[0]); pts = c; } else { startPt = c[first]; pts = [...c.slice(first + 1), ...c.slice(0, first)]; }
      s += `m ${r(startPt.x)} ${r(startPt.y)} `;
      let ctrl = null;
      for (const q of pts) {
        if (q.on) { s += ctrl ? `q ${r(q.x)} ${r(q.y)} ${r(ctrl.x)} ${r(ctrl.y)} ` : `l ${r(q.x)} ${r(q.y)} `; ctrl = null; }
        else { if (ctrl) { const m = mid(ctrl, q); s += `q ${r(m.x)} ${r(m.y)} ${r(ctrl.x)} ${r(ctrl.y)} `; } ctrl = q; }
      }
      s += ctrl ? `q ${r(startPt.x)} ${r(startPt.y)} ${r(ctrl.x)} ${r(ctrl.y)} ` : `l ${r(startPt.x)} ${r(startPt.y)} `;
    }
    return s;
  };

  return {
    unitsPerEm, ascender, descender, lineGap, numGlyphs,
    has: (ch) => { const s = String(ch || ''); return s.length > 0 && glyphIndex(s.codePointAt(0)) !== 0; },
    // THREE.Font data for these characters (resolution = unitsPerEm, so a size of 1 is one em).
    fontData(text, spacing = 0) {
      const extra = Math.round(spacing * unitsPerEm);
      const glyphs = {};
      for (const ch of new Set([...String(text), '?'])) {
        if (ch === '\n') continue;
        const g = glyphIndex(ch.codePointAt(0));
        const cs = contours(g);
        let xMin = 0; let xMax = 0;
        for (const c of cs) for (const q of c) { xMin = Math.min(xMin, q.x); xMax = Math.max(xMax, q.x); }
        glyphs[ch] = { ha: advance(g) + extra, x_min: xMin, x_max: xMax, o: outline(cs) };
      }
      return { glyphs, resolution: unitsPerEm, boundingBox: { yMin: descender, yMax: ascender }, underlineThickness: lineGap, ascender, descender };
    },
  };
}
