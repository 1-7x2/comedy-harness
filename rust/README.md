# The parts written in Rust

Comedy Harness is JavaScript that runs as it is, without a build step. A few loops go over so much that JavaScript itself is what takes the time; those are in Rust, built into one file, `public/fast.wasm` (WebAssembly: the same file for Windows, macOS and Linux, for the server, the page and the terminal). The built file is in the repository, so running, packaging or installing the app never needs Rust.

| File | What it does | Called from |
|---|---|---|
| `chess.rs` | the search of the small chess engine: the Hint, and the review of a game | `public/chess/fast.js`, in the review's worker |
| `pixels.rs` | loops over every pixel of a picture: opening a PNG, another size, counting colors, the palettes | `lib/fast.js`, for `lib/vision/`, `lib/media/png.js` and `lib/computer/imaging.js` |
| `wasm.rs` | the functions JavaScript calls, and the memory they share. The only file with `unsafe` code | both |

## What it must keep to

1. **The same answer as the JavaScript, to the last bit.** Each function has a twin in JavaScript, which does the work where WebAssembly can't run. A picture's report or a chess move must not depend on which of the two answered. `scripts/checks/fast.test.mjs` compares them; a change goes into both.
2. **Nothing may depend on it.** No WebAssembly, a missing file, a picture too large or an error in it: the twin answers, only slower. `COMEDY_FAST=0` turns it off for the server and the terminal.
3. **No crates from outside.** Nothing to download, nothing to keep an eye on.
4. **Only what was measured.** The data is copied in and out, so small work gets slower. Try a better way in JavaScript first: the closest lines of a failed edit, the built-in search and the project map got 3 to 4 times as fast that way, and stayed JavaScript. Work that Node already does in C++ (packing a PNG, reading files) has nothing to win here.

## After a change

Needs [Rust](https://rustup.rs), and once `rustup target add wasm32-unknown-unknown`.

```bash
node scripts/rust/build.mjs           # builds public/fast.wasm and writes down in built.json what it was built from
node scripts/rust/build.mjs --check   # without Rust: does the file belong to these sources?
node scripts/rust/build.mjs --again   # builds it once more: it has to be the same, byte for byte
node --test scripts/checks/fast.test.mjs
```

In this folder: `cargo fmt`, `cargo clippy -- -D warnings` and `cargo clippy --target wasm32-unknown-unknown -- -D warnings`. Commit `public/fast.wasm` and `built.json` together with the sources. On GitHub, **Rust parts** (`.github/workflows/rust.yml`) builds the file again with the version of Rust that `built.json` names, and fails when it is a different one.

## License

The sources here are part of Comedy Harness ([MIT](../LICENSE)). The built file also contains the small parts of Rust's own standard library that they use (© The Rust Project Developers, MIT or Apache-2.0).
