// What a command prints, kept so that the end is never lost: errors, "3 tests failed" and the exit reason come last.
// Everything is kept up to `max` characters; past that the first and the last half stay, and the gap says how much is
// missing. Letters that arrive in two pieces are put together (one decoder per stream).
import { StringDecoder } from 'node:string_decoder';

export const OUTPUT_MAX = 10_000_000;
const gapNote = (n) => `\n…[${n.toLocaleString('en-US')} characters in the middle not kept]…\n`;

// Has this program ended? Windows then gives its number to a new one, soon when many are started: whoever stops it by its number after
// that ends somebody else's program. (While it runs, and until Node has heard that it ended, the number stays its own.)
export const hasEnded = (child) => (child?.exitCode ?? null) !== null || (child?.signalCode ?? null) !== null;

// What a program prints, as text from the start: put together from its pieces, a letter that arrives in two of them would come out as
// two question marks (about 15 in 600 KB of Japanese).
export function asText(child) { for (const s of [child?.stdout, child?.stderr]) s?.setEncoding?.('utf8'); return child; }

// A long text with its beginning and its end; `head` is the share of the beginning.
export function clipEnds(text, n, head = 0.4) {
  const s = String(text ?? '');
  if (s.length <= n) return s;
  const a = Math.floor(n * head);
  return `${s.slice(0, a)}\n…[${(s.length - n).toLocaleString('en-US')} characters not shown here; the end follows]…\n${s.slice(-(n - a))}`;
}

export function createOutput({ max = OUTPUT_MAX } = {}) {
  const half = Math.max(1, Math.floor(max / 2));
  let head = ''; let tail = []; let tailLen = 0; let total = 0;
  return {
    get length() { return total; },
    add(text) {
      let s = String(text ?? ''); if (!s) return;
      total += s.length;
      if (head.length < half) { const room = half - head.length; head += s.slice(0, room); s = s.slice(room); if (!s) return; }
      tail.push(s); tailLen += s.length;
      while (tail.length > 1 && tailLen - tail[0].length >= half) tailLen -= tail.shift().length;
    },
    // The last part of it, for "is a server up now?" (never the whole text again for every line printed).
    recent(n = 8000) { let s = ''; for (let i = tail.length - 1; i >= 0 && s.length < n; i--) s = tail[i] + s; return s.length < n ? (head + s).slice(-n) : s.slice(-n); },
    text() {
      const end = tail.join('');
      if (total <= max) return head + end;
      const last = end.slice(-half);
      return `${head}${gapNote(total - head.length - last.length)}${last}`;
    },
  };
}

// The same for bytes (a command on SSH, in WSL or in a container, whose answer is read as one buffer).
export function createByteOutput(max) {
  const half = Math.max(1, Math.floor(max / 2));
  const head = []; let headLen = 0; let tail = []; let tailLen = 0; let total = 0;
  return {
    get cut() { return total > max; },
    add(d) {
      total += d.length;
      if (headLen < half) { const room = half - headLen; const a = d.subarray(0, room); head.push(a); headLen += a.length; d = d.subarray(room); if (!d.length) return; }
      tail.push(d); tailLen += d.length;
      while (tail.length > 1 && tailLen - tail[0].length >= half) tailLen -= tail.shift().length;
    },
    buffer() {
      const end = Buffer.concat(tail);
      if (total <= max) return Buffer.concat([...head, end]);
      // cut between two letters, not inside one
      let last = end.subarray(Math.max(0, end.length - half)); let k = 0; while (k < 4 && k < last.length && (last[k] & 0xc0) === 0x80) k++;
      last = last.subarray(k);
      let first = Buffer.concat(head); let j = first.length; while (j > 0 && first.length - j < 4 && (first[j - 1] & 0xc0) === 0x80) j--;
      if (j > 0 && first[j - 1] >= 0xc0) first = first.subarray(0, j - 1);
      return Buffer.concat([first, Buffer.from(gapNote(total - first.length - last.length)), last]);
    },
  };
}

// Pieces of a stream -> whole letters.
export function textDecoder() { const d = new StringDecoder('utf8'); return (chunk) => d.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); }
