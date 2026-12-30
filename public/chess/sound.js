// The chess board's sounds, made on the spot with the Web Audio API (no sound files): a wooden "thock" for a move,
// a sharper double click for a capture, two for castling, a bright ping with check, a rising note for promotion,
// soft chimes when a game starts and ends, a low buzz for a move that is not allowed, and ticks when the user's
// clock runs low. On or off per window (the speaker button on the board), kept in localStorage.
const KEY = 'ch.chessSound';
let ac = null; let master = null; let noise = null;

export function soundOn() { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } }
export function setSoundOn(on) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked */ } }

function ctx() {
  if (ac && ac.state !== 'closed') { if (ac.state === 'suspended') ac.resume().catch(e => { console.error('AudioContext resume failed:', e); return null; }); return ac; }
  ac = null; master = null; noise = null;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  ac = new AC();
  master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
  // One second of white noise, the raw stuff of every click.
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ac;
}
// A short burst of filtered noise: the "tick" of a piece touching the board.
function burst(t, { freq = 1800, q = 1.1, len = 0.05, gain = 0.7, type = 'bandpass' } = {}) {
  const src = ac.createBufferSource(); src.buffer = noise;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + len + 0.02);
}
// A short tone: the hollow body of the wood, or a chime.
function tone(t, { freq = 200, to = 0, len = 0.08, gain = 0.5, type = 'sine', attack = 0.002 } = {}) {
  const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + len + 0.02);
}
// One piece put down: a click and a low knock. mine: the user's own move (a little brighter than the opponent's).
function thock(t, mine = true, loud = 1) {
  burst(t, { freq: mine ? 1900 : 1500, q: 1.4, len: 0.045, gain: 0.55 * loud });
  burst(t, { freq: 3600, q: 0.8, len: 0.012, gain: 0.25 * loud, type: 'highpass' });
  tone(t, { freq: mine ? 210 : 180, to: mine ? 150 : 130, len: 0.09, gain: 0.45 * loud });
}

// name: move, capture, castle, check, promote, start, win, lose, draw, illegal, lowtime. mine: the user's own move.
export function playSound(name, { mine = true } = {}) {
  if (!soundOn()) return;
  if (!ctx()) return;
  const t = ac.currentTime + 0.01;
  try {
    if (name === 'move') thock(t, mine);
    else if (name === 'capture') { burst(t, { freq: 2800, q: 1.6, len: 0.03, gain: 0.6 }); thock(t + 0.03, mine, 1.15); }
    else if (name === 'castle') { thock(t, mine, 0.9); thock(t + 0.1, mine, 0.9); }
    else if (name === 'check') { thock(t, mine); tone(t + 0.02, { freq: 1175, len: 0.32, gain: 0.16, type: 'triangle', attack: 0.005 }); tone(t + 0.02, { freq: 1760, len: 0.22, gain: 0.06, type: 'sine', attack: 0.005 }); }
    else if (name === 'promote') { thock(t, mine); tone(t + 0.03, { freq: 784, len: 0.14, gain: 0.14, type: 'triangle' }); tone(t + 0.12, { freq: 1175, len: 0.28, gain: 0.14, type: 'triangle' }); }
    else if (name === 'start') { tone(t, { freq: 523, len: 0.5, gain: 0.16, type: 'triangle', attack: 0.01 }); tone(t + 0.13, { freq: 784, len: 0.6, gain: 0.16, type: 'triangle', attack: 0.01 }); }
    else if (name === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.11, { freq: f, len: 0.55, gain: 0.15, type: 'triangle', attack: 0.01 }));
    else if (name === 'lose') [392, 311, 262].forEach((f, i) => tone(t + i * 0.16, { freq: f, len: 0.6, gain: 0.15, type: 'triangle', attack: 0.01 }));
    else if (name === 'draw') [659, 523].forEach((f, i) => tone(t + i * 0.16, { freq: f, len: 0.6, gain: 0.15, type: 'triangle', attack: 0.01 }));
    else if (name === 'illegal') { tone(t, { freq: 120, len: 0.09, gain: 0.22, type: 'square' }); tone(t + 0.1, { freq: 100, len: 0.11, gain: 0.22, type: 'square' }); }
    else if (name === 'lowtime') { tone(t, { freq: 1568, len: 0.05, gain: 0.14 }); tone(t + 0.16, { freq: 1568, len: 0.05, gain: 0.14 }); }
  } catch { /* no sound: never break the board */ }
}
// The sound a move makes: { captured, flags, promo } of the move, and whether it gives check.
export function moveSound(mv, check) {
  if (check) return 'check';
  if (mv?.promo) return 'promote';
  if (mv?.flags === 'k' || mv?.flags === 'q') return 'castle';
  if (mv?.captured) return 'capture';
  return 'move';
}
