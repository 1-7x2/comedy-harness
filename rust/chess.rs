//! The search behind the chess review and the Hint: public/chess/search.js again, number for number, so both always give
//! the same review (scripts/checks/fast.test.mjs compares them). Whoever changes one changes the other.
//! What is different is how: a board is also kept as one 64-bit number per kind of piece, a bit per square (0 = a1, 63 = h8), so
//! "is this square attacked" and "where are the rooks" are one or two steps where JavaScript walks over the board. The moves
//! still come out in the same order, because the order decides between moves that look equally good.

pub const MATE: i32 = 100_000;
const INF: i32 = 1_000_000_000; // JavaScript's Infinity here: beta - alpha still fits
const P: u8 = 1;
const N: u8 = 2;
const B: u8 = 3;
const R: u8 = 4;
const Q: u8 = 5;
const K: u8 = 6; // black: + 8
const MG: [i32; 8] = [0, 100, 320, 330, 500, 900, 0, 0];
const EG: [i32; 8] = [0, 120, 300, 320, 520, 930, 0, 0];
const PHASE: [i32; 8] = [0, 0, 1, 1, 2, 4, 0, 0];
// Steps as [ranks, files], in search.js's order.
const KNIGHT: [[i32; 2]; 8] = [[2, 1], [2, -1], [1, 2], [1, -2], [-2, -1], [-2, 1], [-1, -2], [-1, 2]];
const ALL: [[i32; 2]; 8] = [[1, 1], [1, -1], [-1, -1], [-1, 1], [1, 0], [-1, 0], [0, 1], [0, -1]]; // the diagonals, then the lines
const STEP: [i32; 8] = [9, 7, -9, -7, 8, -8, 1, -1]; // the same as steps from square to square
const PAWNS: usize = 1 << 12;
const PUSH: [i32; 8] = [0, 0, 5, 12, 25, 45, 80, 0]; // a pawn near the last rank is worth more at the end
const SIZE: usize = 1 << 17;
const MAX: usize = 64;

// Piece-square tables from White's side, a8..h8 first (PST in public/chess/engine.js).
const PAWN: [i8; 64] = [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5,
    -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
];
const HORSE: [i8; 64] = [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0,
    15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
];
const BISHOP: [i8; 64] = [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10,
    10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20,
];
const ROOK: [i8; 64] = [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0,
    0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
];
const QUEEN: [i8; 64] = [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
];
const KING: [i8; 64] = [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50,
    -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10,
    30, 20,
];
const KING_END: [i8; 64] = [
    -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10,
    -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30,
    -50,
];
const PST: [&[i8; 64]; 7] = [&PAWN, &PAWN, &HORSE, &BISHOP, &ROOK, &QUEEN, &KING];

/// What a piece on a square adds: its value in the middle game and at the end, and its two numbers for the table.
#[derive(Clone, Copy)]
struct Spot {
    mg: i32,
    eg: i32,
    lo: i32,
    hi: i32,
}
/// A position the search has seen. kind: 1 exact, 2 at least, 3 at most; round: the look it is from (older: not valid).
#[derive(Clone, Copy)]
struct Seen {
    lo: i32,
    hi: i32,
    mv: i32,
    score: i32,
    round: u16,
    depth: i8,
    kind: i8,
}
#[derive(Clone, Copy)]
struct Undo {
    m: i32,
    rights: i32,
    ep: i32,
    half: i32,
    lo: i32,
    hi: i32,
    mg: i32,
    eg: i32,
    phase: i32,
    p: u8,
}
#[derive(Clone, Copy)]
struct Found {
    mv: i32,
    score: i32,
    depth: i32,
}

/// One look's answer for one move: the move, its score and depth, and how the game would go on (n moves of line).
#[derive(Clone, Copy, Default, PartialEq, Debug)]
#[repr(C)]
pub struct Show {
    pub mv: i32,
    pub score: i32,
    pub depth: i32,
    pub n: i32,
    pub line: [i32; 4],
}
/// What `analyse` gives. has: 1 a best move, 2 a second one, 4 the played one.
#[derive(Clone, Copy, Default, PartialEq, Debug)]
#[repr(C)]
pub struct Report {
    pub has: i32,
    pub offer: i32,
    pub won: i32,
    pub nodes: i32,
    pub best: Show,
    pub second: Show,
    pub played: Show,
}
impl Report {
    pub const fn none() -> Report {
        let x = Show { mv: 0, score: 0, depth: 0, n: 0, line: [0; 4] };
        Report { has: 0, offer: 0, won: 0, nodes: 0, best: x, second: x, played: x }
    }
}
/// A position as the page gives it: a piece code per square (0..63), whose turn (0 white), castling rights (1 K, 2 Q, 4 k,
/// 8 q), the en passant square or -1, the half-moves since a capture or a pawn move.
#[repr(C)]
pub struct Place {
    pub board: [i32; 64],
    pub turn: i32,
    pub rights: i32,
    pub ep: i32,
    pub half: i32,
}

/// What the pawns alone add to a position, kept because they rarely move. white, black: which files have one (bit 1 = the a-file).
#[derive(Clone, Copy)]
struct Pawns {
    w: u64,
    b: u64,
    mg: i32,
    eg: i32,
    white: u32,
    black: u32,
}
/// The squares a piece on each square can reach on an empty board.
struct Maps {
    knight: [u64; 64],
    near: [u64; 64],
    pawn: [[u64; 64]; 2],
    diag: [u64; 64],
    line: [u64; 64],
    ray: [[u64; 64]; 8],
    knights: [[i8; 8]; 64],
    nears: [[i8; 8]; 64],
}

pub struct Chess {
    b: [u8; 64],
    bb: [u64; 16],
    king: [usize; 2],
    side: usize,
    rights: i32,
    ep: i32,
    half: i32, // bb: by piece code; 0 and 8 are all of White's and all of Black's
    lo: i32,
    hi: i32,
    mg: i32,
    eg: i32,
    phase: i32,
    undo: [Undo; MAX * 2],
    sp: usize,
    nodes: u32,
    limit: u32,
    until: f64,
    stop: bool,
    clock: Option<fn() -> f64>,
    plo: [i32; MAX * 2],
    phi: [i32; MAX * 2],
    pn: usize, // the positions on the way down
    before: [(i32, i32, i32); 1024],
    bn: usize,
    twice: bool, // how often the game itself had each position
    maps: Maps,
    spot: [[Spot; 64]; 16],
    zc: [i32; 32],
    ze: [i32; 256],
    zs: [i32; 2],
    keep: [u8; 64],
    round: u16,
    ready: bool,
    list: [i32; MAX * 512],
    rank: [i32; MAX * 512],
    killer: [i32; MAX * 4],
    hist: [i32; 16 * 64],
    pawns: [Pawns; PAWNS],
    table: [Seen; SIZE],
}

const fn mv(from: usize, to: usize, cap: u8, promo: u8, flag: i32) -> i32 {
    from as i32 | ((to as i32) << 6) | ((cap as i32) << 12) | ((promo as i32) << 16) | (flag << 19)
}
const fn from(m: i32) -> usize {
    (m & 63) as usize
}
const fn to(m: i32) -> usize {
    ((m >> 6) & 63) as usize
}
const fn cap(m: i32) -> u8 {
    ((m >> 12) & 15) as u8
}
const fn promo(m: i32) -> u8 {
    ((m >> 16) & 7) as u8
}
const fn flag(m: i32) -> i32 {
    (m >> 19) & 3
}
/// A move as search.js names it: from, to (0..63) and what a pawn becomes.
pub const fn plain(m: i32) -> [i32; 3] {
    [m & 63, (m >> 6) & 63, (m >> 16) & 7]
}
#[inline(always)]
fn worth(p: u8) -> i32 {
    MG[(p & 7) as usize]
}
#[inline(always)]
fn has(x: u64, s: usize) -> bool {
    (x >> (s & 63)) & 1 != 0
}
#[inline(always)]
fn pop(x: &mut u64) -> usize {
    let s = x.trailing_zeros() as usize;
    *x &= *x - 1;
    s
}
/// The first piece on a ray (direction d of ALL): the lowest bit when the way goes up the board, else the highest.
#[inline(always)]
fn first(d: usize, x: u64) -> usize {
    if STEP[d & 7] > 0 { x.trailing_zeros() as usize } else { 63 - x.leading_zeros() as usize }
}

/// The pawns' part of a position: two on a file, none beside it, and nothing of the other side in front (passed).
fn pawns(w: u64, k: u64) -> Pawns {
    let (mut m, mut e) = (0, 0);
    let mut files = [[0i32; 10]; 2];
    let mut deep = [[9i32; 10], [-1i32; 10]];
    let mut x = w;
    while x != 0 {
        let s = pop(&mut x);
        let (f, r) = ((s & 7) + 1, (s >> 3) as i32);
        files[0][f] += 1;
        deep[0][f] = deep[0][f].min(r);
    }
    let mut x = k;
    while x != 0 {
        let s = pop(&mut x);
        let (f, r) = ((s & 7) + 1, (s >> 3) as i32);
        files[1][f] += 1;
        deep[1][f] = deep[1][f].max(r);
    }
    let mut masks = [0u32; 2];
    for (c, n) in files.iter().enumerate() {
        let sign = if c == 1 { -1 } else { 1 };
        for f in 1..9 {
            if n[f] == 0 {
                continue;
            }
            masks[c] |= 1 << f;
            if n[f] > 1 {
                m -= 10 * sign;
                e -= 20 * sign;
            }
            if n[f - 1] == 0 && n[f + 1] == 0 {
                m -= 10 * sign;
                e -= 14 * sign;
            }
        }
    }
    let middle = 0x00ff_ffff_ffff_ff00u64; // (a pawn can't stand on the first or the last rank)
    let mut x = w & middle;
    while x != 0 {
        let s = pop(&mut x);
        let (f, r) = ((s & 7) + 1, (s >> 3) as i32);
        if deep[1][f] <= r && deep[1][f - 1] <= r && deep[1][f + 1] <= r {
            m += r * 5;
            e += r * r * 3;
        }
    }
    let mut x = k & middle;
    while x != 0 {
        let s = pop(&mut x);
        let (f, r) = ((s & 7) + 1, (s >> 3) as i32);
        if deep[0][f] >= r && deep[0][f - 1] >= r && deep[0][f + 1] >= r {
            let q = 7 - r;
            m -= q * 5;
            e -= q * q * 3;
        }
    }
    Pawns { w, b: k, mg: m, eg: e, white: masks[0], black: masks[1] }
}

impl Default for Chess {
    fn default() -> Chess {
        Chess::new()
    }
}
impl Chess {
    /// All zero, so the big table costs nothing in the built file; `start` fills in the rest on first use.
    pub const fn new() -> Chess {
        Chess {
            b: [0; 64],
            bb: [0; 16],
            king: [0; 2],
            side: 0,
            rights: 0,
            ep: 0,
            half: 0,
            lo: 0,
            hi: 0,
            mg: 0,
            eg: 0,
            phase: 0,
            undo: [Undo { m: 0, rights: 0, ep: 0, half: 0, lo: 0, hi: 0, mg: 0, eg: 0, phase: 0, p: 0 }; MAX * 2],
            sp: 0,
            nodes: 0,
            limit: 0,
            until: 0.0,
            stop: false,
            clock: None,
            plo: [0; MAX * 2],
            phi: [0; MAX * 2],
            pn: 0,
            before: [(0, 0, 0); 1024],
            bn: 0,
            twice: false,
            maps: Maps {
                knight: [0; 64],
                near: [0; 64],
                pawn: [[0; 64]; 2],
                diag: [0; 64],
                line: [0; 64],
                ray: [[0; 64]; 8],
                knights: [[0; 8]; 64],
                nears: [[0; 8]; 64],
            },
            spot: [[Spot { mg: 0, eg: 0, lo: 0, hi: 0 }; 64]; 16],
            zc: [0; 32],
            ze: [0; 256],
            zs: [0; 2],
            keep: [0; 64],
            round: 0,
            ready: false,
            list: [0; MAX * 512],
            rank: [0; MAX * 512],
            killer: [0; MAX * 4],
            hist: [0; 16 * 64],
            pawns: [Pawns { w: 0, b: 0, mg: 0, eg: 0, white: 0, black: 0 }; PAWNS],
            table: [Seen { lo: 0, hi: 0, mv: 0, score: 0, round: 0, depth: 0, kind: 0 }; SIZE],
        }
    }
    fn start(&mut self) {
        if self.ready {
            return;
        }
        self.ready = true;
        for t in P..=K {
            for i in 0..64 {
                let w = (7 - (i >> 3)) * 8 + (i & 7);
                let r = i >> 3;
                let k = t as usize;
                let end = if t == K { &KING_END } else { PST[k] };
                let a = &mut self.spot[k][i];
                a.mg = MG[k] + PST[k][w] as i32;
                a.eg = EG[k] + if t == P { PUSH[r] } else { end[w] as i32 };
                let b = &mut self.spot[k + 8][i];
                b.mg = -(MG[k] + PST[k][i] as i32);
                b.eg = -(EG[k] + if t == P { PUSH[7 - r] } else { end[i] as i32 });
            }
        }
        for s in 0..64 {
            let (r, f) = ((s >> 3) as i32, (s & 7) as i32);
            let at = |a: i32, b: i32| if (0..8).contains(&a) && (0..8).contains(&b) { (a * 8 + b) as i8 } else { -1 };
            let m = &mut self.maps;
            for i in 0..8 {
                let t = at(r + KNIGHT[i][0], f + KNIGHT[i][1]);
                m.knights[s][i] = t;
                if t >= 0 {
                    m.knight[s] |= 1 << t;
                }
                let t = at(r + ALL[i][0], f + ALL[i][1]);
                m.nears[s][i] = t;
                if t >= 0 {
                    m.near[s] |= 1 << t;
                }
                let mut n = 1;
                loop {
                    let t = at(r + ALL[i][0] * n, f + ALL[i][1] * n);
                    if t < 0 {
                        break;
                    }
                    m.ray[i][s] |= 1 << t;
                    n += 1;
                }
                if i < 4 {
                    m.diag[s] |= m.ray[i][s];
                } else {
                    m.line[s] |= m.ray[i][s];
                }
            }
            for (c, d) in [(0, -1), (1, 1)] {
                for x in [1, -1] {
                    let t = at(r + d, f + x);
                    if t >= 0 {
                        m.pawn[c][s] |= 1 << t;
                    }
                }
            }
        }
        let mut seed: u32 = 20261222; // the same random numbers on every run, in the order search.js takes them
        let mut rnd = || {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            seed as i32
        };
        for p in 0..16 {
            for s in 0..128 {
                let x = rnd();
                if s & 0x88 == 0 {
                    self.spot[p][(s + (s & 7)) >> 1].lo = x;
                }
            }
        } // (search.js has 128 squares, half of them off the board)
        for p in 0..16 {
            for s in 0..128 {
                let x = rnd();
                if s & 0x88 == 0 {
                    self.spot[p][(s + (s & 7)) >> 1].hi = x;
                }
            }
        }
        for x in self.zc.iter_mut() {
            *x = rnd();
        }
        for x in self.ze.iter_mut() {
            *x = rnd();
        }
        for x in self.zs.iter_mut() {
            *x = rnd();
        }
        self.keep = [15; 64];
        for (s, r) in [(0, 13), (7, 14), (4, 12), (56, 7), (63, 11), (60, 3)] {
            self.keep[s] = r;
        }
    }

    #[inline(always)]
    fn at(&self, s: usize) -> u8 {
        self.b[s & 63]
    }
    #[inline(always)]
    fn flip(&mut self, s: usize, p: u8) {
        let x = 1u64 << (s & 63);
        self.bb[(p & 15) as usize] ^= x;
        self.bb[(p & 8) as usize] ^= x;
    }
    #[inline(always)]
    fn put(&mut self, s: usize, p: u8) {
        self.b[s & 63] = p;
        self.flip(s, p);
        let x = self.spot[(p & 15) as usize][s & 63];
        self.mg += x.mg;
        self.eg += x.eg;
        self.phase += PHASE[(p & 7) as usize];
        self.lo ^= x.lo;
        self.hi ^= x.hi;
    }
    #[inline(always)]
    fn take(&mut self, s: usize) {
        let p = self.b[s & 63];
        self.b[s & 63] = 0;
        self.flip(s, p);
        let x = self.spot[(p & 15) as usize][s & 63];
        self.mg -= x.mg;
        self.eg -= x.eg;
        self.phase -= PHASE[(p & 7) as usize];
        self.lo ^= x.lo;
        self.hi ^= x.hi;
    }
    #[inline(always)]
    fn mix(&mut self) {
        // the part of the numbers for castling and en passant, in or out
        let e = if self.ep < 0 { 0 } else { (self.ep + (self.ep & 56) + 1) as usize & 127 }; // (search.js counts 16 squares a rank)
        self.lo ^= self.zc[(self.rights & 15) as usize] ^ self.ze[e];
        self.hi ^= self.zc[(self.rights & 15) as usize + 16] ^ self.ze[e + 128];
    }

    fn load(&mut self, pos: &Place) {
        self.start();
        self.b = [0; 64];
        self.bb = [0; 16];
        self.mg = 0;
        self.eg = 0;
        self.phase = 0;
        self.lo = 0;
        self.hi = 0;
        self.sp = 0;
        for i in 0..64 {
            let code = (pos.board[i] & 15) as u8;
            if code & 7 == 0 {
                continue;
            }
            self.put(i, code);
            if code & 7 == K {
                self.king[(code >> 3) as usize] = i;
            }
        }
        self.side = (pos.turn & 1) as usize;
        self.rights = pos.rights & 15;
        self.half = pos.half;
        self.ep = if (0..64).contains(&pos.ep) { pos.ep } else { -1 };
        if self.ep >= 0 && !self.can_take_ep() {
            self.ep = -1;
        } // (only when a pawn can really take there)
        self.mix();
        if self.side == 1 {
            self.lo ^= self.zs[0];
            self.hi ^= self.zs[1];
        }
    }
    fn can_take_ep(&self) -> bool {
        self.maps.pawn[self.side & 1][self.ep as usize & 63] & self.bb[P as usize + (self.side & 1) * 8] != 0
    }

    fn attacked(&self, s: usize, by: usize) -> bool {
        let c = (by & 1) * 8;
        let (bb, m, s) = (&self.bb, &self.maps, s & 63);
        if (m.pawn[by & 1][s] & bb[c + P as usize]) | (m.knight[s] & bb[c + N as usize]) | (m.near[s] & bb[c + K as usize]) != 0 {
            return true;
        }
        let all = bb[0] | bb[8];
        let queen = bb[c + Q as usize];
        let far = |x: u64, from: usize| {
            x != 0
                && (from..from + 4).any(|d| {
                    let r = m.ray[d][s];
                    r & x != 0 && has(x, first(d, r & all))
                })
        };
        far(m.diag[s] & (bb[c + B as usize] | queen), 0) || far(m.line[s] & (bb[c + R as usize] | queen), 4)
    }
    #[inline(always)]
    fn checked(&self) -> bool {
        self.attacked(self.king[self.side], self.side ^ 1)
    }

    /// Writes the moves from `at` on, gives where they end (loud: only captures and promotions).
    fn generate(&mut self, at: usize, loud: bool) -> usize {
        let mut n = at;
        let side = self.side & 1;
        let c = side * 8;
        let own = self.bb[c];
        let foe = self.bb[c ^ 8];
        let all = own | foe;
        let mut left = own;
        macro_rules! add {
            ($m:expr) => {{
                self.list[n & (MAX * 512 - 1)] = $m;
                n += 1;
            }};
        }
        while left != 0 {
            let s = pop(&mut left);
            let t = self.at(s) & 7;
            if t == P {
                let up = |x: usize| if side == 1 { x.wrapping_sub(8) } else { x + 8 };
                let one = up(s) & 63;
                let last = one >> 3 == if side == 1 { 0 } else { 7 };
                if !has(all, one) {
                    if last {
                        for q in (N..=Q).rev() {
                            add!(mv(s, one, 0, q, 0));
                        }
                    } else if !loud {
                        add!(mv(s, one, 0, 0, 0));
                        if s >> 3 == (if side == 1 { 6 } else { 1 }) && !has(all, up(one)) {
                            add!(mv(s, up(one) & 63, 0, 0, 2));
                        }
                    }
                }
                for right in [false, true] {
                    if s & 7 == if right { 7 } else { 0 } {
                        continue;
                    }
                    let to = if right { one + 1 } else { one - 1 } & 63;
                    if has(foe, to) {
                        let v = self.at(to);
                        if last {
                            for q in (N..=Q).rev() {
                                add!(mv(s, to, v, q, 0));
                            }
                        } else {
                            add!(mv(s, to, v, 0, 0));
                        }
                    } else if to as i32 == self.ep {
                        add!(mv(s, to, P + (c as u8 ^ 8), 0, 1));
                    }
                }
                continue;
            }
            if t == N || t == K {
                let (map, dirs) = if t == N { (self.maps.knight[s], self.maps.knights[s]) } else { (self.maps.near[s], self.maps.nears[s]) };
                if map & (if loud { foe } else { !own }) != 0 {
                    for to in dirs {
                        if to < 0 {
                            continue;
                        }
                        let to = to as usize;
                        if has(foe, to) || (!loud && !has(own, to)) {
                            add!(mv(s, to, self.at(to), 0, 0));
                        }
                    }
                }
                if t == K && !loud && s == (if side == 1 { 60 } else { 4 }) {
                    let e = side ^ 1;
                    let k = if side == 1 { 4 } else { 1 };
                    if self.rights & k != 0 && !has(all, s + 1) && !has(all, s + 2) && !self.attacked(s, e) && !self.attacked(s + 1, e) {
                        add!(mv(s, s + 2, 0, 0, 3));
                    }
                    if self.rights & (k * 2) != 0
                        && !has(all, s - 1)
                        && !has(all, s - 2)
                        && !has(all, s - 3)
                        && !self.attacked(s, e)
                        && !self.attacked(s - 1, e)
                    {
                        add!(mv(s, s - 2, 0, 0, 3));
                    }
                }
                continue;
            }
            for i in (if t == R { 4 } else { 0 })..(if t == B { 4 } else { 8 }) {
                let r = self.maps.ray[i][s];
                let hit = r & all;
                let end = if hit != 0 { first(i, hit) } else { 64 };
                let free = if hit != 0 { r & !self.maps.ray[i][end & 63] & !(1 << (end & 63)) } else { r };
                if !loud {
                    let mut to = s as i32;
                    for _ in 0..free.count_ones() {
                        to += STEP[i];
                        add!(mv(s, to as usize & 63, 0, 0, 0));
                    }
                }
                if hit != 0 && has(foe, end) {
                    add!(mv(s, end, self.at(end), 0, 0));
                }
            }
        }
        n
    }

    /// Makes a move; false (and nothing changed) when it leaves its own king in check.
    fn make(&mut self, m: i32) -> bool {
        let (a, z, how) = (from(m), to(m), flag(m));
        let p = self.b[a];
        let me = self.side;
        self.undo[self.sp & (MAX * 2 - 1)] =
            Undo { m, rights: self.rights, ep: self.ep, half: self.half, lo: self.lo, hi: self.hi, mg: self.mg, eg: self.eg, phase: self.phase, p };
        self.sp += 1;
        self.mix();
        if cap(m) != 0 {
            self.take(if how == 1 { z ^ 8 } else { z });
        }
        self.take(a);
        self.put(z, if promo(m) != 0 { promo(m) + me as u8 * 8 } else { p });
        if how == 3 {
            let right = z > a;
            let r = if right { z + 1 } else { z - 2 };
            let code = self.at(r);
            self.take(r);
            self.put(if right { z - 1 } else { z + 1 }, code);
        }
        if p & 7 == K {
            self.king[me & 1] = z;
        }
        self.rights &= (self.keep[a] & self.keep[z]) as i32;
        self.half = if cap(m) != 0 || p & 7 == P { 0 } else { self.half + 1 };
        self.side ^= 1;
        self.ep = -1;
        if how == 2 {
            self.ep = ((a + z) >> 1) as i32;
            if !self.can_take_ep() {
                self.ep = -1;
            }
        }
        self.mix();
        self.lo ^= self.zs[0];
        self.hi ^= self.zs[1];
        if self.attacked(self.king[me & 1], me ^ 1) {
            self.unmake();
            return false;
        }
        true
    }
    fn unmake(&mut self) {
        self.sp -= 1;
        let u = self.undo[self.sp & (MAX * 2 - 1)];
        let m = u.m;
        let (a, z, how) = (from(m), to(m), flag(m));
        self.side ^= 1;
        let me = self.side;
        self.flip(z, self.at(z));
        self.b[z] = 0;
        self.b[a] = u.p;
        self.flip(a, u.p);
        if cap(m) != 0 {
            let s = if how == 1 { z ^ 8 } else { z };
            self.b[s & 63] = cap(m);
            self.flip(s, cap(m));
        }
        if how == 3 {
            let right = z > a;
            let now = if right { z - 1 } else { z + 1 };
            let old = if right { z + 1 } else { z - 2 };
            let r = self.at(now);
            self.b[now & 63] = 0;
            self.flip(now, r);
            self.b[old & 63] = r;
            self.flip(old, r);
        }
        if u.p & 7 == K {
            self.king[me & 1] = a;
        }
        self.rights = u.rights;
        self.ep = u.ep;
        self.half = u.half;
        self.lo = u.lo;
        self.hi = u.hi;
        self.mg = u.mg;
        self.eg = u.eg;
        self.phase = u.phase;
    }

    /// What a side wins on a square when both take there as long as it pays, cheapest piece first (in centipawns).
    fn exchange(&self, m: i32) -> i32 {
        let z = to(m);
        let mut gain = [0i32; 40];
        let mut s = from(m);
        let mut who = self.side & 1;
        let mut d = 0;
        let mut all = self.bb[0] | self.bb[8]; // all: what is still on the board
        gain[0] = worth(cap(m));
        let mut on = if promo(m) != 0 {
            gain[0] += worth(promo(m)) - MG[P as usize];
            promo(m)
        } else {
            self.at(s) & 7
        };
        if flag(m) == 1 {
            all &= !(1 << (z ^ 8));
        }
        loop {
            all &= !(1u64 << (s & 63));
            who ^= 1;
            let Some(x) = self.cheapest(z, who, all) else { break };
            s = x;
            if self.at(s) & 7 == K && self.cheapest(z, who ^ 1, all).is_some() {
                break;
            } // a king can't take what is covered
            d += 1;
            gain[d & 31] = worth(on) - gain[(d - 1) & 31];
            on = self.at(s) & 7;
        }
        while d > 0 {
            gain[(d - 1) & 31] = -(-gain[(d - 1) & 31]).max(gain[d & 31]);
            d -= 1;
        }
        gain[0]
    }
    /// The cheapest piece of a side that can take on a square (all: the pieces still there).
    fn cheapest(&self, z: usize, by: usize, all: u64) -> Option<usize> {
        let c = (by & 1) * 8;
        let (bb, m, z) = (&self.bb, &self.maps, z & 63);
        let x = m.pawn[by & 1][z] & bb[c + P as usize] & all;
        if x != 0 {
            return Some(63 - x.leading_zeros() as usize);
        }
        let x = m.knight[z] & bb[c + N as usize] & all;
        if x != 0 {
            return m.knights[z].iter().find(|&&t| t >= 0 && has(x, t as usize)).map(|&t| t as usize);
        }
        let (diag, line) = (bb[c + B as usize] | bb[c + Q as usize], bb[c + R as usize] | bb[c + Q as usize]);
        if ((m.diag[z] & diag) | (m.line[z] & line) | (m.near[z] & bb[c + K as usize])) & all == 0 {
            return None;
        }
        let mut best = None;
        let mut val = 99;
        for i in 0..8 {
            let hit = m.ray[i][z] & all;
            if hit == 0 {
                continue;
            }
            let t = first(i, hit);
            let p = self.at(t);
            let k = p & 7;
            if (p & 8) as usize == c && k < val && (k == Q || k == (if i < 4 { B } else { R }) || (k == K && has(m.near[z], t))) {
                val = k;
                best = Some(t);
            }
        }
        best
    }

    /// The position from the side to move, in centipawns.
    fn evaluate(&mut self) -> i32 {
        let (mut m, mut e) = (self.mg, self.eg);
        let (w, k) = (self.bb[P as usize], self.bb[P as usize + 8]);
        if self.bb[B as usize].count_ones() > 1 {
            m += 25;
            e += 40;
        }
        if self.bb[B as usize + 8].count_ones() > 1 {
            m -= 25;
            e -= 40;
        }
        let slot = ((w ^ k.rotate_left(29)).wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 52) as usize & (PAWNS - 1);
        if self.pawns[slot].w != w || self.pawns[slot].b != k {
            self.pawns[slot] = pawns(w, k);
        }
        let x = self.pawns[slot];
        m += x.mg;
        e += x.eg;
        let files = [x.white, x.black];
        for c in 0..2 {
            // rooks on open files
            let mut rooks = self.bb[R as usize + c * 8];
            while rooks != 0 {
                let f = (pop(&mut rooks) & 7) + 1;
                let v = if files[c] >> f & 1 != 0 {
                    0
                } else if files[c ^ 1] >> f & 1 != 0 {
                    10
                } else {
                    20
                };
                m += if c == 1 { -v } else { v };
            }
        }
        if self.phase > 8 {
            for c in 0..2 {
                // the pawns before the king
                let s = self.king[c];
                if s >> 3 != (if c == 1 { 7 } else { 0 }) && s >> 3 != (if c == 1 { 6 } else { 1 }) {
                    continue;
                }
                let near = (7 << (s & 7)) & 0x1fe;
                let gone = (near & !files[c]).count_ones() as i32;
                m += (if c == 1 { 1 } else { -1 }) * gone * 14;
            }
        }
        let ph = self.phase.min(24);
        let v = (m * ph + e * (24 - ph) + 12).div_euclid(24); // (halves go up, as Math.round)
        (if self.side == 1 { -v } else { v }) + 8
    }

    fn now(&self) -> f64 {
        self.clock.map_or(0.0, |f| f())
    }
    #[inline(always)]
    fn spent(&mut self) -> bool {
        self.nodes += 1;
        if self.nodes > self.limit || (self.nodes & 1023 == 0 && self.now() > self.until) {
            self.stop = true;
        }
        self.stop
    }
    #[inline(always)]
    fn sort_from(&mut self, i: usize, end: usize) {
        let rank = &mut self.rank[..end];
        let mut at = i;
        let mut top = rank[i];
        for j in i + 1..end {
            if rank[j] > top {
                at = j;
                top = rank[j];
            }
        }
        if at != i {
            rank.swap(i, at);
            self.list.swap(i, at);
        }
    }

    /// Captures to their end, so a trade is never judged half way.
    fn quiet(&mut self, mut alpha: i32, beta: i32, ply: i32) -> i32 {
        if self.spent() {
            return 0;
        }
        let check = self.checked();
        let mut best = -MATE + ply;
        if !check {
            best = self.evaluate();
            if best >= beta || ply > MAX as i32 - 4 {
                return best;
            }
            if best > alpha {
                alpha = best;
            }
        } else if ply > MAX as i32 - 4 {
            return self.evaluate();
        }
        let at = ply as usize * 256;
        let end = self.generate(at, !check);
        for i in at..end {
            let m = self.list[i];
            self.rank[i] = if cap(m) != 0 { 1000 + worth(cap(m)) * 10 - worth(self.b[from(m)]) } else { promo(m) as i32 * 100 };
        }
        let stand = best;
        for i in at..end {
            self.sort_from(i, end);
            let m = self.list[i];
            if !check {
                if stand + worth(cap(m)) + (if promo(m) != 0 { 800 } else { 0 }) + 180 < alpha {
                    continue;
                }
                if worth(self.b[from(m)]) > worth(cap(m)) && self.exchange(m) < 0 {
                    continue;
                }
            }
            if !self.make(m) {
                continue;
            }
            let s = -self.quiet(-beta, -alpha, ply + 1);
            self.unmake();
            if self.stop {
                return 0;
            }
            if s > best {
                best = s;
                if s > alpha {
                    alpha = s;
                    if s >= beta {
                        break;
                    }
                }
            }
        }
        best
    }

    fn search(&mut self, mut depth: i32, mut alpha: i32, beta: i32, ply: i32, can_pass: bool) -> i32 {
        if self.half >= 100 && !self.checked() {
            return 0;
        }
        let mut i = self.pn as i32 - 2; // the same position again: a draw
        while i >= 0 && i >= self.pn as i32 - self.half {
            if self.plo[i as usize & (MAX * 2 - 1)] == self.lo && self.phi[i as usize & (MAX * 2 - 1)] == self.hi {
                return 0;
            }
            i -= 2;
        }
        if self.twice && self.times() > 1 {
            return 0;
        }
        let check = self.checked();
        if check {
            depth += 1;
        }
        if depth <= 0 {
            return self.quiet(alpha, beta, ply);
        }
        if self.spent() {
            return 0;
        }
        if ply > MAX as i32 - 6 {
            return self.evaluate();
        }
        let slot = self.lo as usize & (SIZE - 1);
        let mut first = 0;
        let pv = beta - alpha > 1;
        let t = self.table[slot];
        if t.lo == self.lo && t.hi == self.hi && t.round == self.round {
            first = t.mv;
            if !pv && t.depth as i32 >= depth {
                let mut s = t.score;
                if s > MATE - 1000 {
                    s -= ply;
                } else if s < -MATE + 1000 {
                    s += ply;
                }
                if t.kind == 1 || (t.kind == 2 && s >= beta) || (t.kind == 3 && s <= alpha) {
                    return s;
                }
            }
        }
        self.plo[self.pn & (MAX * 2 - 1)] = self.lo;
        self.phi[self.pn & (MAX * 2 - 1)] = self.hi;
        self.pn += 1;
        if !check && !pv && beta.abs() < MATE - 1000 {
            let now = self.evaluate();
            if depth <= 3 && now - 110 * depth >= beta {
                self.pn -= 1;
                return now;
            }
            // Far ahead even after passing: this line needs no closer look (not in an end game with only pawns).
            if can_pass && depth >= 3 && now >= beta && self.phase > 2 {
                let (e0, lo, hi) = (self.ep, self.lo, self.hi);
                self.mix();
                self.ep = -1;
                self.mix();
                self.lo ^= self.zs[0];
                self.hi ^= self.zs[1];
                self.side ^= 1;
                let s = -self.search(depth - 3 - (depth >> 2), -beta, -beta + 1, ply + 1, false);
                self.side ^= 1;
                self.ep = e0;
                self.lo = lo;
                self.hi = hi;
                if self.stop {
                    self.pn -= 1;
                    return 0;
                }
                if s >= beta {
                    self.pn -= 1;
                    return if s > MATE - 1000 { beta } else { s };
                }
            }
        }
        let at = ply as usize * 256;
        let end = self.generate(at, false);
        let k = ply as usize * 2;
        let (k0, k1) = (self.killer[k], self.killer[k + 1]);
        for i in at..end {
            let m = self.list[i];
            let c = cap(m);
            self.rank[i] = if m == first {
                1_000_000_000
            } else if c != 0 {
                1_000_000 + worth(c) * 10 - worth(self.b[from(m)])
            } else if promo(m) != 0 {
                900_000
            } else if m == k0 {
                800_000
            } else if m == k1 {
                700_000
            } else {
                self.hist[((self.b[from(m)] as usize & 15) << 6) | to(m)]
            };
        }
        let mut best = -INF;
        let mut pick = 0;
        let mut done = 0;
        let was = alpha;
        for i in at..end {
            self.sort_from(i, end);
            let m = self.list[i];
            let p = self.b[from(m)];
            let calm = cap(m) == 0 && promo(m) == 0;
            if !self.make(m) {
                continue;
            }
            done += 1;
            let mut s;
            if done == 1 {
                s = -self.search(depth - 1, -beta, -alpha, ply + 1, true);
            } else {
                let less = if depth >= 3 && done > 3 && calm && !check && !self.checked() { 1 + (done > 10) as i32 + (depth > 6) as i32 } else { 0 };
                s = -self.search(depth - 1 - less, -alpha - 1, -alpha, ply + 1, true);
                if s > alpha && less != 0 {
                    s = -self.search(depth - 1, -alpha - 1, -alpha, ply + 1, true);
                }
                if s > alpha && s < beta {
                    s = -self.search(depth - 1, -beta, -alpha, ply + 1, true);
                }
            }
            self.unmake();
            if self.stop {
                self.pn -= 1;
                return 0;
            }
            if s > best {
                best = s;
                pick = m;
                if s > alpha {
                    alpha = s;
                    if s >= beta {
                        if calm {
                            if self.killer[k] != m {
                                self.killer[k + 1] = self.killer[k];
                                self.killer[k] = m;
                            }
                            let h = &mut self.hist[((p as usize & 15) << 6) | to(m)];
                            *h = (*h + depth * depth).min(600_000);
                        }
                        break;
                    }
                }
            }
        }
        self.pn -= 1;
        if done == 0 {
            return if check { -MATE + ply } else { 0 };
        }
        self.table[slot] = Seen {
            lo: self.lo,
            hi: self.hi,
            mv: pick,
            depth: depth as i8,
            round: self.round,
            kind: if best >= beta {
                2
            } else if best > was {
                1
            } else {
                3
            },
            score: if best > MATE - 1000 {
                best + ply
            } else if best < -MATE + 1000 {
                best - ply
            } else {
                best
            },
        };
        best
    }

    /// The best of some first moves, deeper and deeper. What is found when the count runs out stays.
    fn deepen(&mut self, moves: &[i32], depth: i32, count: f64, ms: f64) -> Found {
        let mut order = [(0i32, 0i32); 256];
        let n = moves.len().min(256);
        for (o, m) in order.iter_mut().zip(moves) {
            o.0 = *m;
        }
        let mut out: Option<Found> = None;
        self.limit = (self.nodes as f64 + count) as u32;
        self.until = self.now() + ms;
        self.stop = false;
        for d in 1..=depth {
            let mut alpha = -INF;
            let mut pick = 0;
            self.plo[0] = self.lo;
            self.phi[0] = self.hi;
            self.pn = 1;
            for i in 0..n {
                let m = order[i].0;
                self.make(m);
                let mut s;
                if pick == 0 {
                    s = -self.search(d - 1, -INF, INF, 1, true);
                } else {
                    s = -self.search(d - 1, -alpha - 1, -alpha, 1, true);
                    if !self.stop && s > alpha {
                        s = -self.search(d - 1, -INF, -alpha, 1, true);
                    }
                }
                self.unmake();
                if self.stop {
                    break;
                }
                order[i].1 = s;
                if pick == 0 || s > alpha {
                    alpha = s;
                    pick = m;
                }
            }
            if pick != 0 && (!self.stop || out.is_none_or(|o| pick != o.mv && alpha > o.score)) {
                out = Some(Found {
                    mv: pick,
                    score: alpha,
                    depth: match out {
                        Some(o) if self.stop => o.depth,
                        _ => d,
                    },
                });
            }
            if self.stop || alpha.abs() > MATE - d - 1 {
                break;
            } // a mate found: looking further changes nothing
            // The best one first, then the others from good to bad; equal ones keep their places.
            let at = order[..n].iter().position(|o| o.0 == pick).unwrap_or(0);
            order[..=at].rotate_right(1);
            for i in 2..n {
                let x = order[i];
                let mut j = i;
                while j > 1 && order[j - 1].1 < x.1 {
                    order[j] = order[j - 1];
                    j -= 1;
                }
                order[j] = x;
            }
        }
        out.unwrap_or(Found { mv: order[0].0, score: 0, depth: 0 })
    }

    /// The legal moves, into `out`; how many.
    fn legal(&mut self, out: &mut [i32; 256]) -> usize {
        let end = self.generate(0, false);
        let mut n = 0;
        for i in 0..end {
            let m = self.list[i];
            if self.make(m) {
                self.unmake();
                out[n & 255] = m;
                n += 1;
            }
        }
        n.min(256)
    }
    /// How the game would go on after a move, from the table.
    fn show(&mut self, f: Found) -> Show {
        let mut out = Show { mv: f.mv, score: f.score, depth: f.depth, n: 0, line: [0; 4] };
        let mut all = [0; 256];
        if !self.make(f.mv) {
            return out;
        }
        let mut made = 1;
        while out.n < 4 {
            let t = self.table[self.lo as usize & (SIZE - 1)];
            if t.lo != self.lo || t.hi != self.hi || t.round != self.round || t.mv == 0 {
                break;
            }
            let n = self.legal(&mut all);
            if !all[..n].contains(&t.mv) {
                break;
            }
            out.line[out.n as usize & 3] = t.mv;
            out.n += 1;
            self.make(t.mv);
            made += 1;
        }
        for _ in 0..made {
            self.unmake();
        }
        out
    }
    /// The most the side to move can win at once by taking something.
    fn loot(&mut self) -> i32 {
        let mut all = [0; 256];
        let n = self.legal(&mut all);
        let mut most = 0;
        for &m in &all[..n] {
            if cap(m) != 0 {
                most = most.max(self.exchange(m));
            }
        }
        most
    }
    fn times(&self) -> i32 {
        self.before[..self.bn].iter().find(|x| x.0 == self.lo && x.1 == self.hi).map_or(0, |x| x.2)
    }

    /// Forgets the positions of the game before; `seen` adds one.
    pub fn fresh(&mut self) {
        self.bn = 0;
        self.twice = false;
    }
    pub fn seen(&mut self, pos: &Place) {
        self.load(pos);
        let (lo, hi) = (self.lo, self.hi);
        if let Some(x) = self.before[..self.bn].iter_mut().find(|x| x.0 == lo && x.1 == hi) {
            x.2 += 1;
            self.twice = true;
        } else if self.bn < self.before.len() {
            self.before[self.bn] = (lo, hi, 1);
            self.bn += 1;
        }
    }
    /// Looks at a position (search.js `analyse`): the best move, with `second` the next best, and `played` (from, to and
    /// what a pawn becomes, 0..63 each; from -1: none). clock: milliseconds, for `ms`.
    pub fn analyse(
        &mut self,
        pos: &Place,
        played: [i32; 3],
        second: bool,
        depth: i32,
        count: f64,
        again: f64,
        ms: f64,
        clock: fn() -> f64,
    ) -> Report {
        self.clock = Some(clock);
        self.load(pos);
        self.killer = [0; MAX * 4];
        self.hist = [0; 16 * 64];
        self.nodes = 0;
        let mut out = Report::default();
        self.round = self.round.wrapping_add(1);
        if self.round == 0 {
            for t in self.table.iter_mut() {
                t.round = 0;
            }
            self.round = 1;
        }
        let mut all = [0; 256];
        let n = self.legal(&mut all);
        if n == 0 {
            return out;
        }
        let first = self.deepen(&all[..n], depth, count, ms);
        out.best = self.show(first);
        out.has = 1;
        let deep = first.depth.max(1);
        let mine = all[..n].iter().copied().find(|&m| plain(m) == played);
        if let Some(m) = mine {
            out.has |= 4;
            out.played = if m == first.mv {
                out.best
            } else {
                let f = self.deepen(&[m], deep, again, ms);
                self.show(f)
            };
        }
        if second && n > 1 {
            let mut rest = [0; 256];
            let mut k = 0;
            for &m in &all[..n] {
                if m != first.mv {
                    rest[k & 255] = m;
                    k += 1;
                }
            }
            let f = self.deepen(&rest[..k & 255], deep, again, ms);
            out.second = self.show(f);
            out.has |= 2;
        }
        if let Some(m) = mine {
            out.won = if cap(m) != 0 { self.exchange(m) } else { 0 };
            if !self.checked() {
                self.side ^= 1;
                let e0 = self.ep;
                self.ep = -1;
                let was = self.loot();
                self.side ^= 1;
                self.ep = e0;
                self.make(m);
                let now = self.loot();
                self.unmake();
                out.offer = now - worth(cap(m)) - was - if promo(m) != 0 { worth(promo(m)) - MG[P as usize] } else { 0 };
            }
        }
        out.nodes = self.nodes as i32;
        out
    }
    /// Every position some moves ahead, counted: the check that this board follows the rules.
    pub fn count(&mut self, pos: &Place, depth: i32) -> f64 {
        self.load(pos);
        self.walk(depth, 0)
    }
    fn walk(&mut self, d: i32, ply: usize) -> f64 {
        let at = ply * 256;
        let end = self.generate(at, false);
        let mut n = 0.0;
        for i in at..end {
            let m = self.list[i];
            if self.make(m) {
                n += if d > 1 { self.walk(d - 1, ply + 1) } else { 1.0 };
                self.unmake();
            }
        }
        n
    }
}
