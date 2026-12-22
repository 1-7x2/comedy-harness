//! The loops over every pixel of a picture: lib/vision/image.js, colors.js and pick.js again, result for result
//! (scripts/checks/fast.test.mjs compares them). Whoever changes one changes the other.
//! A pixel is one u32: red in the lowest byte, then green, blue and alpha. "Opaque" is an alpha of 128 or more.

use alloc::{vec, vec::Vec};

#[inline(always)]
fn part(p: u32, c: usize) -> i32 {
    (p >> (c * 8) & 255) as i32
}
#[inline(always)]
fn opaque(p: u32) -> bool {
    p >> 31 != 0
}
/// 0xRRGGBB, as the JavaScript counts colours.
#[inline(always)]
fn key(p: u32) -> u32 {
    (p & 255) << 16 | (p & 0xff00) | (p >> 16 & 255)
}
/// The largest difference of two colours in one of red, green and blue.
#[inline(always)]
fn apart(a: u32, b: u32) -> i32 {
    (part(a, 0) - part(b, 0)).abs().max((part(a, 1) - part(b, 1)).abs()).max((part(a, 2) - part(b, 2)).abs())
}
/// 512 times what `redmean` (colors.js) has under its root: a whole number, so comparing it is exact.
#[inline(always)]
fn redmean(a: u32, b: u32) -> i32 {
    let (r, g, z) = (part(a, 0) - part(b, 0), part(a, 1) - part(b, 1), part(a, 2) - part(b, 2));
    let m = part(a, 0) + part(b, 0);
    (1024 + m) * r * r + 2048 * g * g + (1534 - m) * z * z
}

// ---------------------------------------------------------------- PNG
/// Takes back one line's filter. prev: the line above, already done. B: bytes per pixel.
#[inline(never)]
fn unfilter<const B: usize>(how: u8, prev: &[u8], cur: &mut [u8]) {
    match how {
        0 => {}
        1 => {
            let mut a = [0u8; B];
            for x in cur.as_chunks_mut::<B>().0 {
                for i in 0..B {
                    a[i] = a[i].wrapping_add(x[i]);
                }
                *x = a;
            }
        }
        2 => {
            for (x, b) in cur.iter_mut().zip(prev) {
                *x = x.wrapping_add(*b);
            }
        }
        3 => {
            let mut a = [0u8; B];
            for (x, b) in cur.as_chunks_mut::<B>().0.iter_mut().zip(prev.as_chunks::<B>().0) {
                for i in 0..B {
                    a[i] = x[i].wrapping_add(((a[i] as u16 + b[i] as u16) >> 1) as u8);
                }
                *x = a;
            }
        }
        _ => {
            let mut a = [0i16; B];
            let mut c = [0i16; B];
            for (x, b) in cur.as_chunks_mut::<B>().0.iter_mut().zip(prev.as_chunks::<B>().0) {
                for i in 0..B {
                    let up = b[i] as i16;
                    let (pa, pb) = (up - c[i], a[i] - c[i]);
                    let pc = (pa + pb).abs();
                    let (pa, pb) = (pa.abs(), pb.abs());
                    let near = if pa <= pb && pa <= pc {
                        a[i]
                    } else if pb <= pc {
                        up
                    } else {
                        c[i]
                    };
                    a[i] = (x[i] as i16 + near) & 255;
                    c[i] = up;
                    x[i] = a[i] as u8;
                }
            }
        }
    }
}
/// PNG lines with 8 bits a sample (raw: for each line its filter, then its bytes) as pixels, written over the start of `raw`
/// for RGBA and into the answer otherwise. kind: PNG's colour type. see: the grey or colour that is see-through (over 255: none).
pub fn png(raw: &mut [u8], w: usize, h: usize, kind: u32, plte: &[u8], trns: &[u8], see: [u32; 3]) -> Option<Vec<u32>> {
    let b = match kind {
        0 | 3 => 1,
        4 => 2,
        2 => 3,
        _ => 4,
    };
    let row = w * b;
    let first = vec![0u8; row];
    let mut colours = [0u32; 256];
    if kind == 3 {
        for (i, c) in colours.iter_mut().enumerate() {
            let at = |x: usize| plte.get(i * 3 + x).copied().unwrap_or(0);
            *c = u32::from_le_bytes([at(0), at(1), at(2), trns.get(i).copied().unwrap_or(255)]);
        }
    }
    if kind == 0 {
        for (i, c) in colours.iter_mut().enumerate() {
            let v = i as u8;
            *c = u32::from_le_bytes([v, v, v, if i as u32 == see[0] { 0 } else { 255 }]);
        }
    }
    let mut out = if kind == 6 { None } else { Some(vec![0u32; w * h]) };
    for y in 0..h {
        // The lines close up as they are done: each moves to where the ones before it end, over the filter bytes.
        let (done, rest) = raw.split_at_mut(y * row);
        let how = rest[y];
        let prev = if y == 0 { &first[..] } else { &done[(y - 1) * row..] };
        rest.copy_within(y + 1..y + 1 + row, 0);
        let cur = &mut rest[..row];
        match b {
            1 => unfilter::<1>(how, prev, cur),
            2 => unfilter::<2>(how, prev, cur),
            3 => unfilter::<3>(how, prev, cur),
            _ => unfilter::<4>(how, prev, cur),
        }
        if let Some(out) = &mut out {
            colour(kind, cur, &colours, see, &mut out[y * w..(y + 1) * w]);
        }
    }
    out
}
#[inline(never)]
fn colour(kind: u32, line: &[u8], colours: &[u32; 256], see: [u32; 3], out: &mut [u32]) {
    match kind {
        0 | 3 => {
            for (o, v) in out.iter_mut().zip(line) {
                *o = colours[*v as usize];
            }
        }
        4 => {
            for (o, [v, a]) in out.iter_mut().zip(line.as_chunks::<2>().0) {
                *o = u32::from_le_bytes([*v, *v, *v, *a]);
            }
        }
        _ if see[0] > 255 => {
            for (o, [r, g, b]) in out.iter_mut().zip(line.as_chunks::<3>().0) {
                *o = u32::from_le_bytes([*r, *g, *b, 255]);
            }
        }
        _ => {
            for (o, [r, g, b]) in out.iter_mut().zip(line.as_chunks::<3>().0) {
                let gone = *r as u32 == see[0] && *g as u32 == see[1] && *b as u32 == see[2];
                *o = u32::from_le_bytes([*r, *g, *b, if gone { 0 } else { 255 }]);
            }
        }
    }
}

// ---------------------------------------------------------------- another size
/// For each place of the answer: the first place it is made from, how many, and their weights (`wide` apart).
pub struct Fit<'a> {
    pub at: &'a [u32],
    pub n: &'a [u32],
    pub weights: &'a [f32],
    pub wide: usize,
}

#[inline(never)]
fn across<T: Copy + Into<f64>, const C: usize>(line: &[T], fit: &Fit, out: &mut [f32]) {
    for (x, o) in out.as_chunks_mut::<C>().0.iter_mut().enumerate() {
        let (from, n) = (fit.at[x] as usize, fit.n[x] as usize);
        let mut s = [0f64; C];
        for (p, w) in line[from * C..(from + n) * C].as_chunks::<C>().0.iter().zip(&fit.weights[x * fit.wide..][..n]) {
            let w = *w as f64;
            for c in 0..C {
                s[c] += p[c].into() * w;
            }
        }
        for c in 0..C {
            o[c] = s[c] as f32;
        }
    }
}
#[inline(never)]
fn add<T: Copy + Into<f64>>(line: &[T], w: f64, sums: &mut [f64]) {
    for (s, v) in sums.iter_mut().zip(line) {
        *s += (*v).into() * w;
    }
}
fn down<T: Copy + Into<f64>>(src: &[T], row: usize, fit: &Fit, out: &mut [f32]) {
    let mut sums = vec![0f64; row];
    for (y, o) in out.chunks_exact_mut(row).enumerate() {
        sums.fill(0.0);
        let (from, n) = (fit.at[y] as usize, fit.n[y] as usize);
        for k in 0..n {
            add(&src[(from + k) * row..][..row], fit.weights[y * fit.wide + k] as f64, &mut sums);
        }
        for (o, s) in o.iter_mut().zip(&sums) {
            *o = *s as f32;
        }
    }
}
/// `resample` (image.js) with 1 or 4 numbers a pixel. A direction without a `Fit` keeps its size.
pub fn resize<T: Copy + Into<f64>>(src: &[T], w: usize, h: usize, four: bool, dw: usize, dh: usize, x: Option<Fit>, y: Option<Fit>) -> Vec<f32> {
    let c = if four { 4 } else { 1 };
    let Some(x) = x else {
        let mut out = vec![0f32; w * dh * c];
        if let Some(y) = y {
            down(src, w * c, &y, &mut out);
        }
        return out;
    };
    let mut mid = vec![0f32; dw * h * c];
    for (line, o) in src.chunks_exact(w * c).zip(mid.chunks_exact_mut(dw * c)) {
        if four {
            across::<T, 4>(line, &x, o);
        } else {
            across::<T, 1>(line, &x, o);
        }
    }
    let Some(y) = y else { return mid };
    let mut out = vec![0f32; dw * dh * c];
    down(&mid, dw * c, &y, &mut out);
    out
}
/// Numbers as bytes the way JavaScript's Uint8ClampedArray takes them: 0 to 255, halves to the even one.
#[inline(never)]
pub fn bytes(src: &[f32], out: &mut [u8]) {
    const HALF: f32 = 8_388_608.0;
    for (o, v) in out.iter_mut().zip(src) {
        *o = ((v.clamp(0.0, 255.0) + HALF) - HALF) as u8;
    }
}

// ---------------------------------------------------------------- how often each colour is there
/// Colours and how often each was added, in the order they first came (as a JavaScript Map keeps them).
struct Tally {
    list: Vec<(u32, u32, u32)>,
    slots: Vec<u32>,
    last: usize,
} // list: colour, how often, its slot; slots: place in the list + 1

impl Tally {
    fn new(bits: u32) -> Tally {
        Tally { list: Vec::with_capacity(1 << (bits - 1)), slots: vec![0; 1 << bits], last: usize::MAX }
    }
    fn clear(&mut self) {
        for x in &self.list {
            self.slots[x.2 as usize] = 0;
        }
        self.list.clear();
        self.last = usize::MAX;
    }
    #[inline(always)]
    fn add(&mut self, k: u32) {
        if let Some(x) = self.list.get_mut(self.last)
            && x.0 == k
        {
            x.1 += 1;
            return;
        }
        self.other(k);
    }
    #[inline(never)]
    fn other(&mut self, k: u32) {
        let mask = self.slots.len() - 1;
        let mut i = (k.wrapping_mul(0x9E37_79B1) >> 7) as usize & mask;
        loop {
            let s = self.slots[i] as usize;
            if s == 0 {
                self.last = self.list.len();
                self.list.push((k, 1, i as u32));
                self.slots[i] = self.list.len() as u32;
                if self.list.len() * 2 > self.slots.len() {
                    self.grow();
                }
                return;
            }
            let x = &mut self.list[s - 1];
            if x.0 == k {
                x.1 += 1;
                self.last = s - 1;
                return;
            }
            i = (i + 1) & mask;
        }
    }
    fn grow(&mut self) {
        let mask = self.slots.len() * 4 - 1;
        self.slots = vec![0; mask + 1];
        for (n, x) in self.list.iter_mut().enumerate() {
            let mut i = (x.0.wrapping_mul(0x9E37_79B1) >> 7) as usize & mask;
            while self.slots[i] != 0 {
                i = (i + 1) & mask;
            }
            self.slots[i] = n as u32 + 1;
            x.2 = i as u32;
        }
    }
}
#[inline(never)]
fn tally(line: &[u32], all: &mut Tally) -> u32 {
    let mut n = 0;
    for &p in line {
        if opaque(p) {
            all.add(key(p));
            n += 1;
        }
    }
    n
}
/// The most used colours: more often first, of equal ones the one that came first. x: colour, how often, when it first came.
struct Top {
    limit: usize,
    list: Vec<(u32, u32, u32)>,
}
impl Top {
    #[inline(always)]
    fn add(&mut self, x: (u32, u32, u32)) {
        let after = |a: &(u32, u32, u32)| a.1 < x.1 || (a.1 == x.1 && a.2 > x.2);
        if self.limit == 0 || (self.list.len() == self.limit && !after(&self.list[self.limit - 1])) {
            return;
        }
        let at = self.list.iter().position(after).unwrap_or(self.list.len());
        self.list.truncate(self.limit - 1);
        self.list.insert(at, x);
    }
}
/// `colorCounts` (colors.js): how many colours, how many opaque pixels, and the most used ones (colour, how often).
pub fn counts(px: &[u32], limit: usize) -> (u32, u32, Vec<[u32; 2]>) {
    let mut top = Top { limit, list: Vec::with_capacity(limit + 1) };
    let mut all = Tally::new(16);
    let mut total = 0;
    let mut unique = 0;
    for line in px.chunks(4096) {
        total += tally(line, &mut all);
        if all.list.len() > 20_000 {
            break;
        }
    }
    if all.list.len() <= 20_000 {
        unique = all.list.len() as u32;
        for (i, x) in all.list.iter().enumerate() {
            top.add((x.0, x.1, i as u32));
        }
    } else {
        // a photo: one table for all its colours is too big to be quick, so the reds are taken one at a time
        let mut from = [0usize; 257];
        for p in px {
            if opaque(*p) {
                from[(p & 255) as usize + 1] += 1;
            }
        }
        for r in 0..256 {
            from[r + 1] += from[r];
        }
        let mut next = from;
        total = from[256] as u32;
        let mut sorted = vec![(0u32, 0u32); from[256]];
        for (i, &p) in px.iter().enumerate() {
            if opaque(p) {
                let n = &mut next[(p & 255) as usize];
                sorted[*n] = (key(p) & 0xffff, i as u32);
                *n += 1;
            }
        }
        let mut seen = vec![(0u32, 0u32); 65536];
        let mut own = Vec::with_capacity(65536);
        for r in 0..256 {
            unique += one_red(r as u32, &sorted[from[r]..from[r + 1]], &mut seen, &mut own, &mut top);
        }
    }
    (unique, total, top.list.iter().map(|x| [x.0, x.1]).collect())
}
#[inline(never)]
fn one_red(r: u32, px: &[(u32, u32)], seen: &mut [(u32, u32)], own: &mut Vec<u32>, top: &mut Top) -> u32 {
    own.clear();
    for &(k, i) in px {
        let x = &mut seen[k as usize & 0xffff];
        if x.0 == 0 {
            x.1 = i;
            own.push(k);
        }
        x.0 += 1;
    }
    for &k in own.iter() {
        let x = &mut seen[k as usize & 0xffff];
        top.add((r << 16 | k, x.0, x.1));
        x.0 = 0;
    }
    own.len() as u32
}

/// `medianCut` (colors.js) on every step-th pixel: for each part the sums of red, green and blue, and how many.
pub fn median_cut(px: &[u32], step: usize, n: usize) -> Vec<[f64; 4]> {
    struct Part {
        from: usize,
        n: usize,
        range: i32,
        c: usize,
    }
    fn part_of(px: &[u32], from: usize, n: usize) -> Part {
        let mut lo = [255; 3];
        let mut hi = [0; 3];
        for &p in &px[from..from + n] {
            for c in 0..3 {
                lo[c] = lo[c].min(part(p, c));
                hi[c] = hi[c].max(part(p, c));
            }
        }
        let mut out = Part { from, n, range: -1, c: 0 };
        if n > 1 {
            for c in 0..3 {
                if hi[c] - lo[c] > out.range {
                    out.range = hi[c] - lo[c];
                    out.c = c;
                }
            }
        }
        out
    }
    let mut px: Vec<u32> = px.iter().step_by(step).copied().filter(|&p| opaque(p)).collect();
    if px.is_empty() {
        return Vec::new();
    }
    let mut sorted = vec![0u32; px.len()];
    let mut parts = Vec::with_capacity(n + 1);
    parts.push(part_of(&px, 0, px.len()));
    while parts.len() < n {
        let mut i = 0;
        for (j, p) in parts.iter().enumerate() {
            if p.range > parts[i].range {
                i = j;
            }
        } // the first of the widest
        let Part { from, n, range, c } = parts[i];
        if range <= 0 {
            break;
        }
        // In order of that part, equal ones as they were (what a stable sort gives).
        let mut at = [0usize; 257];
        for &p in &px[from..from + n] {
            at[part(p, c) as usize + 1] += 1;
        }
        for v in 0..256 {
            at[v + 1] += at[v];
        }
        for &p in &px[from..from + n] {
            let v = &mut at[part(p, c) as usize];
            sorted[*v] = p;
            *v += 1;
        }
        px[from..from + n].copy_from_slice(&sorted[..n]);
        let half = n >> 1;
        parts[i] = part_of(&px, from, half);
        parts.insert(i + 1, part_of(&px, from + half, n - half));
    }
    parts
        .iter()
        .map(|p| {
            let mut s = [0f64; 4];
            for &x in &px[p.from..p.from + p.n] {
                for (c, s) in s.iter_mut().take(3).enumerate() {
                    *s += part(x, c) as f64;
                }
            }
            s[3] = p.n as f64;
            s
        })
        .collect()
}

// ---------------------------------------------------------------- the painted areas of a picture
/// One area of flat pixels (`cleanPaletteOf`, pick.js). ends: the pixels first seen at its left, right, top and bottom.
#[repr(C)]
pub struct Area {
    pub n: u32,
    pub border: u32,
    pub x0: u32,
    pub y0: u32,
    pub x1: u32,
    pub y1: u32,
    pub ends: [u32; 4],
    pub rgb: u32,
    pub unused: u32,
    pub sum: [f64; 3],
    pub square: [f64; 3],
}

/// Which pixels of a line are like the one to the right (1), below left (2), below (4) and below right (8), all opaque.
#[inline(never)]
fn links(line: &[u32], below: &[u32], t: i32, out: &mut [u8]) {
    let w = line.len();
    let like = |a: u32, b: u32| if a == b { opaque(a) } else { opaque(a & b) && apart(a, b) <= t };
    for x in 0..w {
        let p = line[x];
        let mut l = 0;
        if x + 1 < w && like(p, line[x + 1]) {
            l |= 1;
        }
        if !below.is_empty() {
            if x > 0 && like(p, below[x - 1]) {
                l |= 2;
            }
            if like(p, below[x]) {
                l |= 4;
            }
            if x + 1 < w && like(p, below[x + 1]) {
                l |= 8;
            }
        }
        out[x] = l;
    }
}
/// Flat pixels (all 8 around them alike) get a 1 in `flat`; what is joined is one area. -> the areas of 12 pixels or more in the
/// order the JavaScript finds them, how many pixels are opaque, how many are flat.
pub fn areas(px: &[u32], w: usize, h: usize, t: i32, band: usize, flat: &mut [u8]) -> (Vec<Area>, u32, u32) {
    let total = px.iter().filter(|&&p| opaque(p)).count() as u32;
    let mut n_flat = 0;
    if w > 2 && h > 2 {
        let (mut up, mut here) = (vec![0u8; w], vec![0u8; w]);
        links(&px[..w], &px[w..2 * w], t, &mut up);
        for y in 1..h - 1 {
            links(&px[y * w..(y + 1) * w], &px[(y + 1) * w..(y + 2) * w], t, &mut here);
            for x in 1..w - 1 {
                if here[x] == 15 && here[x - 1] & 1 != 0 && up[x - 1] & 8 != 0 && up[x] & 4 != 0 && up[x + 1] & 2 != 0 {
                    flat[y * w + x] = 2;
                    n_flat += 1;
                }
            }
            core::mem::swap(&mut up, &mut here);
        }
    }
    let mut out = Vec::new();
    let mut stack: Vec<u32> = Vec::with_capacity(4096);
    let mut seen = Tally::new(12);
    for s in 0..w * h {
        if flat[s] != 2 {
            continue;
        }
        let a = area(px, w, h, band, flat, s, &mut stack, &mut seen);
        if a.n >= 12 {
            out.push(a);
        }
    }
    (out, total, n_flat)
}
/// One area, from its first pixel on, in the order the JavaScript walks over it (2 in `flat`: not visited yet).
#[inline(never)]
fn area(px: &[u32], w: usize, h: usize, band: usize, flat: &mut [u8], s: usize, stack: &mut Vec<u32>, seen: &mut Tally) -> Area {
    let at = s as u32;
    let mut a = Area { n: 0, border: 0, x0: w as u32, y0: h as u32, x1: 0, y1: 0, ends: [at; 4], rgb: 0, unused: 0, sum: [0.0; 3], square: [0.0; 3] };
    let mut sum = [0u64; 3];
    let mut square = [0u64; 3];
    seen.clear();
    stack.push((((s / w) << 16) | (s % w)) as u32);
    flat[s] = 1;
    while let Some(q) = stack.pop() {
        let (x, y) = ((q & 0xffff) as usize, (q >> 16) as usize);
        let q = y * w + x;
        let p = px[q];
        a.n += 1;
        seen.add(key(p));
        for c in 0..3 {
            let v = part(p, c) as u64;
            sum[c] += v;
            square[c] += v * v;
        }
        if x < band || y < band || x >= w - band || y >= h - band {
            a.border += 1;
        }
        let (xx, yy) = (x as u32, y as u32);
        let i = q as u32;
        if xx < a.x0 {
            a.x0 = xx;
            a.ends[0] = i;
        }
        if xx > a.x1 {
            a.x1 = xx;
            a.ends[1] = i;
        }
        if yy < a.y0 {
            a.y0 = yy;
            a.ends[2] = i;
        }
        if yy > a.y1 {
            a.y1 = yy;
            a.ends[3] = i;
        }
        // (a flat pixel is alike to all around it, and it is never on the edge of the picture)
        for (n, step) in [(q + 1, 1i32), (q - 1, -1), (q + w, 1 << 16), (q - w, -(1 << 16))] {
            if flat[n] == 2 {
                flat[n] = 1;
                stack.push(((yy << 16 | xx) as i32 + step) as u32);
            }
        }
    }
    for c in 0..3 {
        a.sum[c] = sum[c] as f64;
        a.square[c] = square[c] as f64;
    }
    // Its colour: the most used one when that is 30% or more of it, else the middle of each of red, green and blue.
    let mut best = (0, 0);
    for x in &seen.list {
        if x.1 > best.1 {
            best = (x.0, x.1);
        }
    }
    a.rgb = best.0;
    if a.n >= 12 && (best.1 as f64 / a.n as f64) < 0.3 {
        a.rgb = 0;
        for c in 0..3 {
            let mut many = [0u32; 256];
            for x in &seen.list {
                many[(x.0 >> (16 - c * 8) & 255) as usize] += x.1;
            }
            let mut sum = 0;
            let v = many
                .iter()
                .position(|n| {
                    sum += n;
                    sum * 2 >= a.n
                })
                .unwrap_or(0);
            a.rgb |= (v as u32) << (16 - c * 8);
        }
    }
    a
}

// ---------------------------------------------------------------- the thin details of a picture
/// The pixels that are neither flat, nor near one of the main colours, nor a mix of two of them (`cleanPaletteOf`, pick.js),
/// in up to 12 groups of alike ones: for each its first pixel's colour and its pixels.
pub struct Details {
    pub checked: u32,
    pub all: u32,
    pub groups: Vec<(u32, Vec<u32>)>,
}
/// Two main colours: a, the way to the other one, its length squared.
struct Pair {
    a: [i32; 3],
    way: [i32; 3],
    long: i32,
}

#[inline(never)]
fn mixed(p: u32, pairs: &[Pair], tb: i64) -> bool {
    let p = [part(p, 0), part(p, 1), part(p, 2)];
    pairs.iter().any(|x| {
        let d = [p[0] - x.a[0], p[1] - x.a[1], p[2] - x.a[2]];
        let dot = d[0] * x.way[0] + d[1] * x.way[1] + d[2] * x.way[2];
        // between 4% and 96% of the way, and no further from it than tb (in whole numbers, so nothing is rounded)
        dot * 25 > x.long
            && dot * 25 < x.long * 24
            && (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) as i64 * x.long as i64 - dot as i64 * dot as i64 <= tb * tb * x.long as i64
    })
}
pub fn details(px: &[u32], flat: &[u8], w: usize, h: usize, step: usize, top: &[u32], tn: i32, tb: i32) -> Details {
    let mut pairs = Vec::with_capacity(top.len() * top.len() / 2);
    for (i, &a) in top.iter().enumerate() {
        for &b in &top[i + 1..] {
            let c = |p| [part(p, 0), part(p, 1), part(p, 2)];
            let (a, b) = (c(a), c(b));
            let way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            let long = way[0] * way[0] + way[1] * way[1] + way[2] * way[2];
            if long != 0 {
                pairs.push(Pair { a, way, long });
            }
        }
    }
    let mut out = Details { checked: 0, all: 0, groups: Vec::with_capacity(12) };
    let mut left = Vec::with_capacity(4096);
    for y in (0..h).step_by(step) {
        for x in (0..w).step_by(step) {
            let q = y * w + x;
            let p = px[q];
            if !opaque(p) {
                continue;
            }
            out.checked += 1;
            if flat[q] == 0 && !top.iter().any(|&t| apart(p, t) <= tn) && !mixed(p, &pairs, tb as i64) {
                left.push(q as u32);
            }
        }
    }
    out.all = left.len() as u32;
    let mut own = Vec::with_capacity(left.len());
    let mut sizes = [0usize; 12];
    for &q in &left {
        let p = px[q as usize];
        let at = out.groups.iter().position(|g| redmean(g.0, p) <= 14400 * 512).unwrap_or_else(|| {
            if out.groups.len() < 12 {
                out.groups.push((p, Vec::new()));
                out.groups.len() - 1
            } else {
                12
            }
        });
        own.push(at as u8);
        if at < 12 {
            sizes[at] += 1;
        }
    }
    for (g, n) in out.groups.iter_mut().zip(sizes) {
        g.1.reserve_exact(n);
    }
    for (&q, &at) in left.iter().zip(&own) {
        if let Some(g) = out.groups.get_mut(at as usize) {
            g.1.push(q);
        }
    }
    out
}
/// The middle colour (each of red, green and blue on its own) of the `keep` pixels farthest from a colour; of equally far ones
/// the first.
pub fn farthest(px: &[u32], of: &[u32], from: u32, keep: usize) -> u32 {
    if of.is_empty() {
        return 0;
    }
    let keep = keep.clamp(1, of.len());
    let far: Vec<i32> = of.iter().map(|&q| redmean(px[q as usize], from)).collect();
    let mut order = far.clone();
    let edge = *order.select_nth_unstable_by(keep - 1, |a, b| b.cmp(a)).1;
    let mut more = keep - far.iter().filter(|&&d| d > edge).count();
    let mut many = [[0u32; 256]; 3];
    for (&q, &d) in of.iter().zip(&far) {
        if d > edge || (d == edge && more > 0) {
            if d == edge {
                more -= 1;
            }
            for (c, m) in many.iter_mut().enumerate() {
                m[part(px[q as usize], c) as usize] += 1;
            }
        }
    }
    let mut out = 0;
    for (c, m) in many.iter().enumerate() {
        let mut sum = 0;
        let v = m
            .iter()
            .position(|n| {
                sum += *n as usize;
                sum > keep >> 1
            })
            .unwrap_or(0);
        out |= (v as u32) << (c * 8);
    }
    out
}
