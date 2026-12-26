//! The parts of Comedy Harness where the time really goes, in Rust. rust/README.md says how it is built and how it is used.
#![cfg_attr(target_arch = "wasm32", no_std)]
#![allow(clippy::needless_range_loop, clippy::too_many_arguments)] // (squares and pixels are counted; the callers are JavaScript)
extern crate alloc;

#[forbid(unsafe_code)]
pub mod chess;
#[forbid(unsafe_code)]
pub mod pages;
#[forbid(unsafe_code)]
pub mod pixels;
#[cfg(target_arch = "wasm32")]
mod wasm;
