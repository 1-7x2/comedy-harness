// Builds the Rust parts (rust/) into public/fast.wasm, the one file every system uses. Needed only after a change in
// rust/: the built file is in the repository, so the app and its installers never need Rust.
//   node scripts/rust/build.mjs            builds it, and writes down in rust/built.json what it was built from
//   node scripts/rust/build.mjs --check    without Rust: is the file the one built from these sources?
//   node scripts/rust/build.mjs --again    with Rust: builds it once more, and it has to be the same, byte for byte
// Needs Rust (https://rustup.rs) and once: rustup target add wasm32-unknown-unknown
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = path.join(import.meta.dirname, '..', '..'); const RUST = path.join(ROOT, 'rust'); const OUT = path.join(ROOT, 'public', 'fast.wasm'); const NOTE = path.join(RUST, 'built.json');
const TARGET = 'wasm32-unknown-unknown'; const how = process.argv[2] || '';
// rustc, not Cargo: Cargo puts the name of the computer's own system into the file, so Windows and Linux would each build
// other bytes from the same sources. (Cargo.toml is there for cargo fmt, cargo clippy and editors.)
const FLAGS = ['--crate-name', 'comedy_fast', '--crate-type', 'cdylib', '--edition', '2024', '--target', TARGET, '-C', 'opt-level=3', '-C', 'lto=fat', '-C', 'codegen-units=1', '-C', 'panic=abort', '-C', 'strip=symbols', '-C', 'target-feature=+simd128'];
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');

// Everything the built file depends on, with the same line ends everywhere.
function sources() {
  const names = fs.readdirSync(RUST).filter((f) => f.endsWith('.rs')).sort();
  return sha([FLAGS.join(' '), ...names.map((f) => `${f}\n${fs.readFileSync(path.join(RUST, f), 'utf8').replace(/\r\n/g, '\n')}`)].join('\0'));
}
function build() { // -> { wasm, rustc }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-rust-')); const run = (args) => spawnSync('rustc', args, { cwd: RUST, encoding: 'utf8', windowsHide: true });
  try {
    const v = run(['--version']); if (v.error) throw new Error('Rust is not on this computer. It is free at https://rustup.rs (about 1 GB unpacked).');
    const r = run([...FLAGS, '--out-dir', dir, 'lib.rs']);
    if (r.status !== 0) throw new Error(`${r.stderr}${/can't find crate for `(core|std)`|may not be installed/.test(r.stderr) ? `\nThis part of Rust is missing: rustup target add ${TARGET}` : ''}`);
    return { wasm: fs.readFileSync(path.join(dir, 'comedy_fast.wasm')), rustc: v.stdout.split(' ')[1] };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function main() {
  const note = fs.existsSync(NOTE) ? JSON.parse(fs.readFileSync(NOTE, 'utf8')) : {};
  if (how === '--check') {
    if (note.sources !== sources()) return 'rust/ was changed after public/fast.wasm was built: run node scripts/rust/build.mjs';
    if (note.file !== sha(fs.readFileSync(OUT))) return 'public/fast.wasm is not the file that rust/built.json describes: run node scripts/rust/build.mjs';
    console.log(`public/fast.wasm is built from rust/ (Rust ${note.rustc})`); return '';
  }
  const { wasm, rustc } = build();
  if (how === '--again') { if (sha(wasm) !== note.file) return `Built again with Rust ${rustc}, public/fast.wasm is a different file (the one here is from Rust ${note.rustc})`; console.log(`Built again with Rust ${rustc}: the same file`); return ''; }
  fs.writeFileSync(OUT, wasm); fs.writeFileSync(NOTE, `${JSON.stringify({ rustc, sources: sources(), file: sha(wasm) }, null, 2)}\n`);
  console.log(`public/fast.wasm: ${Math.round(wasm.length / 1024)} KB, Rust ${rustc}`); return '';
}
try { const bad = main(); if (bad) { console.error(bad); process.exitCode = 1; } } catch (e) { console.error(e.message); process.exitCode = 1; }
