//! The parts of a web page that are about a question, for the web search on this PC: the page's text without menus and
//! scripts, cut into paragraphs, and of those the ones that hold the question's words. Its twin is lib/passages.js, with the
//! same answer to the last byte: a change goes into both. Only UTF-8 bytes and whole numbers, so nothing is ever rounded.
use alloc::{vec, vec::Vec};

/// Elements whose text nobody reads as part of the page. The first two end at their own end tag, whatever stands inside.
const SKIP: [&[u8]; 14] = [
    b"script",
    b"style",
    b"noscript",
    b"svg",
    b"template",
    b"iframe",
    b"select",
    b"button",
    b"nav",
    b"footer",
    b"aside",
    b"title",
    b"canvas",
    b"textarea",
];
const RAW: usize = 2;
const BLOCK: [&[u8]; 34] = [
    b"p",
    b"div",
    b"section",
    b"article",
    b"main",
    b"li",
    b"ul",
    b"ol",
    b"dl",
    b"dt",
    b"dd",
    b"tr",
    b"table",
    b"br",
    b"hr",
    b"pre",
    b"header",
    b"figure",
    b"figcaption",
    b"blockquote",
    b"body",
    b"html",
    b"head",
    b"h1",
    b"h2",
    b"h3",
    b"h4",
    b"h5",
    b"h6",
    b"address",
    b"details",
    b"summary",
    b"form",
    b"option",
];
const ENTITIES: [(&[u8], u32); 31] = [
    (b"amp", 38),
    (b"lt", 60),
    (b"gt", 62),
    (b"quot", 34),
    (b"apos", 39),
    (b"nbsp", 32),
    (b"hellip", 0x2026),
    (b"mdash", 0x2014),
    (b"ndash", 0x2013),
    (b"rsquo", 0x2019),
    (b"lsquo", 0x2018),
    (b"rdquo", 0x201d),
    (b"ldquo", 0x201c),
    (b"bull", 0x2022),
    (b"middot", 0xb7),
    (b"deg", 0xb0),
    (b"times", 0xd7),
    (b"euro", 0x20ac),
    (b"pound", 0xa3),
    (b"copy", 0xa9),
    (b"reg", 0xae),
    (b"trade", 0x2122),
    (b"eacute", 0xe9),
    (b"egrave", 0xe8),
    (b"agrave", 0xe0),
    (b"uuml", 0xfc),
    (b"ouml", 0xf6),
    (b"auml", 0xe4),
    (b"szlig", 0xdf),
    (b"ccedil", 0xe7),
    (b"ntilde", 0xf1),
];
const SPACE: u8 = 32;

/// A paragraph: where it stands in the text, how much of it are links, and the heading above it.
struct Block {
    from: usize,
    to: usize,
    link: usize,
    head: Option<usize>,
    heading: bool,
}
struct Tag {
    name: [u8; 12],
    len: usize,
    close: bool,
    end: usize,
}
impl Tag {
    fn name(&self) -> &[u8] {
        &self.name[..self.len]
    }
}

fn find(h: &[u8], c: u8, from: usize) -> Option<usize> {
    h.get(from..)?.iter().position(|&x| x == c).map(|p| p + from)
}
fn at(h: &[u8], i: usize) -> u8 {
    h.get(i).copied().unwrap_or(0)
}
fn is_ws(c: u8) -> bool {
    c == 32 || (9..=13).contains(&c)
}

/// The tag at i (its "<"), or None when it is no tag ("a < b").
fn tag_at(h: &[u8], i: usize) -> Option<Tag> {
    let n = h.len();
    let close = at(h, i + 1) == b'/';
    let mut p = i + 1 + close as usize;
    if p >= n || !h[p].is_ascii_alphabetic() {
        return None;
    }
    let (mut name, mut len) = ([0u8; 12], 0);
    while p < n && h[p].is_ascii_alphanumeric() {
        if len < 12 {
            name[len] = h[p].to_ascii_lowercase();
            len += 1;
        }
        p += 1;
    }
    let mut quote = 0u8;
    while p < n {
        let c = h[p];
        if quote != 0 {
            if c == quote {
                quote = 0;
            }
        } else if c == b'>' {
            return Some(Tag { name, len, close, end: p + 1 });
        } else if (c == b'"' || c == b'\'') && h[p - 1] == b'=' {
            quote = c;
        }
        p += 1;
    }
    Some(Tag { name, len, close, end: n })
}
fn starts_at(h: &[u8], p: usize, name: &[u8]) -> bool {
    p + name.len() <= h.len() && h[p..p + name.len()].eq_ignore_ascii_case(name) && !at(h, p + name.len()).is_ascii_alphanumeric()
}
/// Where the element that opened just before `from` is over, or None when it never closes.
fn element_end(h: &[u8], from: usize, name: &[u8], raw: bool) -> Option<usize> {
    let mut deep = 1;
    let mut next = find(h, b'<', from);
    while let Some(p) = next {
        next = find(h, b'<', p + 1);
        let close = at(h, p + 1) == b'/';
        if (raw && !close) || !starts_at(h, p + 1 + close as usize, name) {
            continue;
        }
        if close {
            deep -= 1;
        } else {
            deep += 1;
        }
        if deep == 0 {
            return Some(find(h, b'>', p).map_or(h.len(), |e| e + 1));
        }
    }
    None
}

/// The page's text, growing, and the paragraphs in it.
struct Reader {
    out: Vec<u8>,
    blocks: Vec<Block>,
    from: usize,
    link: usize,
    in_link: bool,
    heading: bool,
    head: Option<usize>,
}
impl Reader {
    fn space(&mut self) {
        if self.out.len() > self.from && self.out[self.out.len() - 1] != SPACE {
            self.out.push(SPACE);
            self.link += self.in_link as usize;
        }
    }
    fn flush(&mut self) {
        if self.out.len() > self.from && self.out[self.out.len() - 1] == SPACE {
            self.out.pop();
        }
        let (from, to) = (self.from, self.out.len());
        if to > from {
            self.blocks.push(Block {
                from,
                to,
                link: self.link.min(to - from),
                head: if self.heading { None } else { self.head },
                heading: self.heading,
            });
            if self.heading {
                self.head = Some(self.blocks.len() - 1);
            }
        }
        self.from = to;
        self.link = 0;
    }
    fn say(&mut self, cp: u32) {
        if cp == 0xa0 || cp == 32 || (9..=13).contains(&cp) {
            return self.space();
        }
        let was = self.out.len();
        push_char(&mut self.out, cp);
        if self.in_link {
            self.link += self.out.len() - was;
        }
    }
}
fn push_char(out: &mut Vec<u8>, cp: u32) {
    if let Some(c) = char::from_u32(cp) {
        out.extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes());
    }
}
/// "&eacute;" at i: its letter, and where it ends.
fn entity(h: &[u8], i: usize) -> Option<(u32, usize)> {
    let mut e = i + 1;
    while e < h.len() && e < i + 12 && h[e] != b';' && (h[e].is_ascii_alphanumeric() || h[e] == b'#') {
        e += 1;
    }
    if at(h, e) != b';' || e <= i + 1 {
        return None;
    }
    if h[i + 1] != b'#' {
        return ENTITIES.iter().find(|x| x.0 == &h[i + 1..e]).map(|x| (x.1, e + 1));
    }
    let hex = at(h, i + 2).eq_ignore_ascii_case(&b'x');
    let (mut v, mut ok) = (0u32, false);
    for p in i + 2 + hex as usize..e {
        let Some(x) = (h[p] as char).to_digit(if hex { 16 } else { 10 }) else {
            ok = false;
            break;
        };
        v = (v * if hex { 16 } else { 10 } + x).min(0x110000);
        ok = true;
    }
    Some((if ok && v > 0 && char::from_u32(v).is_some() { v } else { 32 }, e + 1))
}

fn blocks_of(h: &[u8]) -> (Vec<u8>, Vec<Block>) {
    let n = h.len();
    let mut r = Reader { out: Vec::with_capacity(n / 2 + 64), blocks: Vec::new(), from: 0, link: 0, in_link: false, heading: false, head: None };
    let mut never = [false; SKIP.len()];
    let mut i = 0;
    while i < n {
        let c = h[i];
        if c == b'<' {
            if h[i + 1..].starts_with(b"!--") {
                let mut e = i + 4;
                while e < n && !h[e..].starts_with(b"-->") {
                    e += 1;
                }
                i = n.min(e + 3);
                continue;
            }
            if at(h, i + 1) == b'!' || at(h, i + 1) == b'?' {
                i = find(h, b'>', i).map_or(n, |e| e + 1);
                continue;
            }
            let Some(t) = tag_at(h, i) else {
                r.say(60);
                i += 1;
                continue;
            };
            i = t.end;
            let name = t.name();
            if let Some(s) = SKIP.iter().position(|x| *x == name) {
                if t.close || never[s] {
                    continue;
                }
                match element_end(h, i, name, s < RAW) {
                    Some(e) => i = e,
                    None => never[s] = true,
                }
                r.space();
            } else if name == b"a" {
                r.in_link = !t.close;
            } else if name == b"td" || name == b"th" {
                if !t.close && r.out.len() > r.from {
                    r.space();
                    r.out.extend_from_slice(b"| ");
                }
            } else if BLOCK.contains(&name) {
                r.flush();
                if name.len() == 2 && name[0] == b'h' && (b'1'..=b'6').contains(&name[1]) {
                    r.heading = !t.close;
                } else if name != b"br" {
                    r.heading = false;
                }
            }
            continue;
        }
        if c == b'&' {
            let (cp, next) = entity(h, i).unwrap_or((38, i + 1));
            r.say(cp);
            i = next;
        } else if is_ws(c) {
            r.space();
            i += 1;
        } else if c == 0xc2 && at(h, i + 1) == 0xa0 {
            r.space();
            i += 2;
        } else {
            // Plain letters, all at once: most of a page is this.
            let mut e = i + 1;
            while e < n && !(h[e] == b'<' || h[e] == b'&' || is_ws(h[e]) || h[e] == 0xc2) {
                e += 1;
            }
            r.out.extend_from_slice(&h[i..e]);
            if r.in_link {
                r.link += e - i;
            }
            i = e;
        }
    }
    r.flush();
    (r.out, r.blocks)
}

/// Lower case with every letter where it was: one whose small letter takes another number of bytes stays as it is.
fn lowered(b: &[u8]) -> Vec<u8> {
    let mut o = b.to_ascii_lowercase();
    let mut i = 0;
    while i < b.len() {
        let c = b[i];
        if c < 0xc0 {
            i += 1;
            continue;
        }
        let len = if c >= 0xf0 {
            4
        } else if c >= 0xe0 {
            3
        } else {
            2
        };
        if i + len > b.len() || b[i + 1..i + len].iter().any(|x| x & 0xc0 != 0x80) {
            i += 1; // (a broken letter: only its first byte is passed over)
            continue;
        }
        let tail = |k: usize| (b[i + k] & 63) as u32;
        let cp = match len {
            2 => (c as u32 & 31) << 6 | tail(1),
            3 => (c as u32 & 15) << 12 | tail(1) << 6 | tail(2),
            _ => (c as u32 & 7) << 18 | tail(1) << 12 | tail(2) << 6 | tail(3),
        };
        if let Some(was) = char::from_u32(cp) {
            let mut small = was.to_lowercase();
            if let (Some(now), None) = (small.next(), small.next())
                && now != was
                && now.len_utf8() == len
            {
                now.encode_utf8(&mut o[i..i + len]);
            }
        }
        i += len;
    }
    o
}
/// How often a word begins in a piece of text (up to 3 times), and where the first time. A word in Latin letters has to
/// begin there ("cat" is not in "location"); languages without spaces have no such places.
fn times(t: &[u8], from: usize, to: usize, w: &[u8]) -> (u32, usize) {
    let edge = w[0].is_ascii_alphanumeric();
    let (mut n, mut first, mut p) = (0, usize::MAX, from);
    while p + w.len() <= to {
        let Some(k) = t[p..to].iter().position(|&x| x == w[0]) else { break };
        p += k;
        if p + w.len() > to {
            break;
        }
        if (edge && p > from && t[p - 1].is_ascii_alphanumeric()) || &t[p..p + w.len()] != w {
            p += 1;
            continue;
        }
        if n == 0 {
            first = p;
        }
        n += 1;
        if n == 3 {
            break;
        }
        p += w.len();
    }
    (n, first)
}

struct Found {
    i: usize,
    first: usize,
    score: u32,
}
struct Pick {
    i: usize,
    from: usize,
    to: usize,
    front: bool,
    back: bool,
    title: Option<usize>,
}

/// html: UTF-8. terms: words in lower case, each with a weight of 1 to 4. limit: bytes. -> the text, and the best score.
pub fn passages(html: &[u8], terms: &[(&[u8], u32)], limit: usize) -> (Vec<u8>, u32) {
    let (text, blocks) = blocks_of(html);
    let t = lowered(&text);
    let (n, m) = (blocks.len(), terms.len());
    let mut hit = vec![(0u32, usize::MAX); n * m];
    let mut df = vec![0u32; m];
    for (i, b) in blocks.iter().enumerate() {
        for (k, (w, _)) in terms.iter().enumerate() {
            let x = times(&t, b.from, b.to, w);
            df[k] += (x.0 > 0) as u32;
            hit[i * m + k] = x;
        }
    }
    let idf: Vec<u32> = df.iter().map(|d| 1 + ((n as u32 + 1) / (d + 1)).max(1).ilog2()).collect();
    let mut list: Vec<Found> = Vec::new();
    for (i, b) in blocks.iter().enumerate() {
        let size = b.to - b.from;
        if b.heading || size < 40 || b.link * 2 >= size {
            continue;
        }
        let (mut sum, mut kinds, mut first) = (0u32, 0u32, usize::MAX);
        for (k, (_, w)) in terms.iter().enumerate() {
            let (n, at) = hit[i * m + k];
            let above = b.head.map_or(0, |h| hit[h * m + k].0);
            if n == 0 && above == 0 {
                continue;
            }
            kinds += 1;
            sum += w * idf[k] * if n > 0 { 3 + n } else { 2 };
            if n > 0 {
                first = first.min(at);
            }
        }
        if first != usize::MAX {
            list.push(Found { i, first, score: sum * (kinds + 1) * (64 + size.min(256) as u32) });
        }
    }
    list.sort_by(|x, y| y.score.cmp(&x.score).then(x.i.cmp(&y.i)));
    let best = list.first().map_or(0, |x| x.score);
    let mut picked: Vec<Pick> = Vec::new();
    let mut room = limit;
    for x in &list {
        if x.score as u64 * 4 < best as u64 || room < 60 {
            break;
        }
        let b = &blocks[x.i];
        let title = b.head.filter(|h| !picked.iter().any(|p| blocks[p.i].head == Some(*h)) && blocks[*h].to - blocks[*h].from <= 90);
        let used = title.map_or(0, |h| blocks[h].to - blocks[h].from + 2);
        if room < used + 60 {
            continue;
        }
        let left = room - used;
        let (mut from, mut to, mut front, mut back) = (b.from, b.to, false, false);
        if to - from > left {
            // The part around the first word that was looked for, from the start of its sentence.
            if x.first - from > left / 2 {
                let mut s = x.first;
                let stop = from.max(x.first - left / 3);
                while s > stop && !(text[s - 1] == SPACE && matches!(text[s - 2], b'.' | b'!' | b'?')) {
                    s -= 1;
                }
                if s == stop {
                    while s < x.first && text[s - 1] != SPACE {
                        s += 1;
                    }
                }
                from = s;
                front = s > b.from;
            }
            let end = b.to.min(from + left - 8);
            if end < b.to {
                let mut e = end;
                while e > from + 30 && text[e] != SPACE {
                    e -= 1;
                }
                if text[e] != SPACE {
                    e = end;
                    while e > from && text[e] & 0xc0 == 0x80 {
                        e -= 1;
                    }
                }
                to = e;
                back = true;
            }
        }
        picked.push(Pick { i: x.i, from, to, front, back, title });
        room = room.saturating_sub(used + (to - from) + 8);
    }
    picked.sort_by_key(|p| p.i);
    let mut out = Vec::with_capacity(limit + 64);
    for (k, p) in picked.iter().enumerate() {
        if k > 0 {
            out.push(b'\n');
        }
        if let Some(h) = p.title {
            out.extend_from_slice(&text[blocks[h].from..blocks[h].to]);
            out.extend_from_slice(b": ");
        }
        if p.front {
            out.extend_from_slice("… ".as_bytes());
        }
        out.extend_from_slice(&text[p.from..p.to]);
        if p.back {
            out.extend_from_slice("…".as_bytes());
        }
    }
    (out, best)
}
