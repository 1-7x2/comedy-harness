//! What JavaScript calls (public/chess/fast.js, lib/fast.js). It puts its data into memory it got from `take`, calls one
//! function, reads the answer (a list's length and other numbers are in `out`), and `reset` gives everything back.
#![allow(clippy::deref_addrof)] // (a changing static is only ever reached through its address: Rust 2024 asks for that)

use crate::{
    chess::{Chess, Place, Report},
    pages,
    pixels::{self, Area, Fit},
};
use alloc::vec::Vec;
use core::{
    alloc::{GlobalAlloc, Layout},
    arch::wasm32::{memory_grow, memory_size},
    ptr::null_mut,
    slice::{from_raw_parts, from_raw_parts_mut},
};

#[link(wasm_import_module = "js")]
unsafe extern "C" {
    safe fn now() -> f64;
}
unsafe extern "C" {
    static __heap_base: u8;
}

// ---------------------------------------------------------------- memory
/// One job at a time, and `reset` before each: so memory is only ever handed out, one piece after the other.
struct Shelf;
static mut TOP: usize = 0;
const MEGABYTE: usize = 16; // in pages of 64 KB

unsafe impl GlobalAlloc for Shelf {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        unsafe {
            if TOP == 0 {
                TOP = &raw const __heap_base as usize;
            }
            let from = TOP.next_multiple_of(l.align().max(16));
            let Some(end) = from.checked_add(l.size()) else { return null_mut() };
            let have = memory_size(0) << 16;
            if end > have
                && memory_grow(0, (end - have).div_ceil(65536).max(MEGABYTE)) == usize::MAX
                && memory_grow(0, (end - have).div_ceil(65536)) == usize::MAX
            {
                return null_mut();
            }
            TOP = end;
            from as *mut u8
        }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        unsafe {
            if p as usize + l.size() == TOP {
                TOP = p as usize;
            }
        }
    } // (only the last piece)
}
#[global_allocator]
static SHELF: Shelf = Shelf;
#[panic_handler]
fn stop(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
} // JavaScript gets an exception and does the job itself

static mut OUT: [u32; 4] = [0; 4];
#[unsafe(no_mangle)]
extern "C" fn out() -> *const u32 {
    &raw const OUT as *const u32
}
fn say(x: [u32; 4]) {
    unsafe {
        OUT = x;
    }
}
#[unsafe(no_mangle)]
extern "C" fn reset() {
    unsafe {
        TOP = &raw const __heap_base as usize;
    }
}
#[unsafe(no_mangle)]
extern "C" fn take(bytes: usize) -> *mut u8 {
    unsafe { SHELF.alloc(Layout::from_size_align_unchecked(bytes, 16)) }
}
fn keep<T>(v: Vec<T>) -> *const T {
    let p = v.as_ptr();
    core::mem::forget(v);
    p
}
fn list<'a, T>(p: *const T, n: usize) -> &'a [T] {
    if n == 0 { &[] } else { unsafe { from_raw_parts(p, n) } }
}

// ---------------------------------------------------------------- pictures
#[unsafe(no_mangle)]
extern "C" fn png(
    raw: *mut u8,
    len: usize,
    w: usize,
    h: usize,
    kind: u32,
    plte: *const u8,
    np: usize,
    trns: *const u8,
    nt: usize,
    r: u32,
    g: u32,
    b: u32,
) -> *const u32 {
    match pixels::png(unsafe { from_raw_parts_mut(raw, len) }, w, h, kind, list(plte, np), list(trns, nt), [r, g, b]) {
        Some(v) => keep(v),
        None => raw as *const u32,
    }
}
/// A fit in memory: where each place starts, how many it takes, then the weights.
fn fit<'a>(p: *const u32, n: usize, wide: usize) -> Option<Fit<'a>> {
    if p.is_null() {
        None
    } else {
        unsafe { Some(Fit { at: list(p, n), n: list(p.add(n), n), weights: list(p.add(2 * n) as *const f32, n * wide), wide }) }
    }
}
#[unsafe(no_mangle)]
extern "C" fn resize(
    src: *const u8,
    floats: i32,
    w: usize,
    h: usize,
    four: i32,
    dw: usize,
    dh: usize,
    x: *const u32,
    xw: usize,
    y: *const u32,
    yw: usize,
    as_bytes: i32,
) -> *const u8 {
    let n = w * h * if four != 0 { 4 } else { 1 };
    let (x, y) = (fit(x, dw, xw), fit(y, dh, yw));
    let v = if floats != 0 {
        pixels::resize(list(src as *const f32, n), w, h, four != 0, dw, dh, x, y)
    } else {
        pixels::resize(list(src, n), w, h, four != 0, dw, dh, x, y)
    };
    if as_bytes == 0 {
        return keep(v) as *const u8;
    }
    let mut b = alloc::vec![0u8; v.len()];
    pixels::bytes(&v, &mut b);
    keep(b)
}
#[unsafe(no_mangle)]
extern "C" fn counts(px: *const u32, n: usize, limit: usize) -> *const [u32; 2] {
    let (unique, total, top) = pixels::counts(list(px, n), limit);
    say([top.len() as u32, unique, total, 0]);
    keep(top)
}
#[unsafe(no_mangle)]
extern "C" fn median_cut(px: *const u32, n: usize, step: usize, parts: usize) -> *const [f64; 4] {
    let v = pixels::median_cut(list(px, n), step, parts);
    say([v.len() as u32, 0, 0, 0]);
    keep(v)
}
#[unsafe(no_mangle)]
extern "C" fn areas(px: *const u32, w: usize, h: usize, t: i32, band: usize) -> *const Area {
    let mut flat = alloc::vec![0u8; w * h];
    let (v, total, n) = pixels::areas(list(px, w * h), w, h, t, band, &mut flat);
    say([v.len() as u32, total, n, keep(flat) as u32]);
    keep(v)
}
/// -> for each group: its first pixel's colour, how many pixels, where they are.
#[unsafe(no_mangle)]
extern "C" fn details(
    px: *const u32,
    flat: *const u8,
    w: usize,
    h: usize,
    step: usize,
    top: *const u32,
    n: usize,
    tn: i32,
    tb: i32,
) -> *const [u32; 3] {
    let d = pixels::details(list(px, w * h), list(flat, w * h), w, h, step, list(top, n), tn, tb);
    say([d.groups.len() as u32, d.checked, d.all, 0]);
    keep(
        d.groups
            .into_iter()
            .map(|(p, v)| {
                let n = v.len() as u32;
                [p, n, keep(v) as u32]
            })
            .collect(),
    )
}
#[unsafe(no_mangle)]
extern "C" fn farthest(px: *const u32, n: usize, of: *const u32, many: usize, from: u32, keep: usize) -> u32 {
    pixels::farthest(list(px, n), list(of, many), from, keep)
}

// ---------------------------------------------------------------- web pages
/// words: all of them, one after the other. about: for each its length and its weight.
#[unsafe(no_mangle)]
extern "C" fn passages(html: *const u8, len: usize, words: *const u8, about: *const [u32; 2], many: usize, limit: usize) -> *const u8 {
    let mut at = 0;
    let mut terms: Vec<(&[u8], u32)> = Vec::with_capacity(many);
    for [n, weight] in list(about, many) {
        terms.push((list(unsafe { words.add(at) }, *n as usize), *weight));
        at += *n as usize;
    }
    let (text, score) = pages::passages(list(html, len), &terms, limit);
    say([text.len() as u32, score, 0, 0]);
    keep(text)
}

// ---------------------------------------------------------------- chess
static mut CHESS: Chess = Chess::new(); // (all zero, so its big tables take no room in the file)
static mut PLACE: Place = Place { board: [0; 64], turn: 0, rights: 0, ep: -1, half: 0 };
static mut REPORT: Report = Report::none();
fn chess() -> &'static mut Chess {
    unsafe { &mut *(&raw mut CHESS) }
}
fn place() -> &'static Place {
    unsafe { &*(&raw const PLACE) }
}

#[unsafe(no_mangle)]
extern "C" fn chess_place() -> *mut Place {
    &raw mut PLACE
}
#[unsafe(no_mangle)]
extern "C" fn chess_fresh() {
    chess().fresh();
}
#[unsafe(no_mangle)]
extern "C" fn chess_seen() {
    chess().seen(place());
}
#[unsafe(no_mangle)]
extern "C" fn chess_analyse(from: i32, to: i32, promo: i32, second: i32, depth: i32, count: f64, again: f64, ms: f64) -> *const Report {
    unsafe {
        REPORT = chess().analyse(place(), [from, to, promo], second != 0, depth, count, again, ms, || now());
        &raw const REPORT
    }
}
#[unsafe(no_mangle)]
extern "C" fn chess_count(depth: i32) -> f64 {
    chess().count(place(), depth)
}
