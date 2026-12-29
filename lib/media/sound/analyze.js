// Acoustic analyzer, plain-English sound describer, and RGBA waveform+spectrogram renderer.
// Pure JS with no Node imports so AI models can inspect sounds in Node or browser pages.

import { hzToNoteName } from './theory.js';
import { TAU, clamp, linearToDb } from './dsp.js';

// In-place radix-2 Cooley-Tukey FFT on Float64Arrays of power-of-two length.
function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = -TAU / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextRe;
      }
    }
  }
}

function makeHann(len) {
  const w = new Float64Array(len);
  if (len <= 1) {
    if (len === 1) w[0] = 1;
    return w;
  }
  for (let i = 0; i < len; i++) {
    w[i] = 0.5 * (1 - Math.cos((TAU * i) / (len - 1)));
  }
  return w;
}

function classifyBrightness(centroidHz) {
  if (centroidHz < 500) return 'dark';
  if (centroidHz < 1200) return 'warm';
  if (centroidHz < 2800) return 'balanced';
  if (centroidHz < 5500) return 'bright';
  return 'harsh';
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}

// Analyzes stereo audio and returns numeric metrics an AI model can inspect without hearing.
export function analyzeSound({ left, right, sampleRate = 48000 }) {
  const sr = Math.max(1000, Number(sampleRate) || 48000);
  const chL = left || new Float32Array(0);
  const chR = right || chL;
  const n = Math.min(chL.length, chR.length);
  const duration = n / sr;

  if (n === 0) {
    return {
      duration: 0, peakDb: -120, rmsDb: -120, crestDb: 0, dcOffset: 0, clipping: 0,
      silenceStart: 0, silenceEnd: 0, onsets: [], dominantHz: 0, pitchNote: null,
      spectralCentroidHz: 0, brightness: 'dark', noisiness: 0, stereoWidth: 0,
      envelope: 'sustained', loudnessOverTime: new Array(10).fill(-120), peakTime: 0,
    };
  }

  const mono = new Float32Array(n);
  let peak = 0;
  let peakIdx = 0;
  let sumSq = 0;
  let sumDc = 0;
  let clipping = 0;
  let midSq = 0;
  let sideSq = 0;

  const silenceThresh = 3.16e-3; // ~-50 dBFS
  let firstActive = -1;
  let lastActive = -1;

  for (let i = 0; i < n; i++) {
    const l = Number.isFinite(chL[i]) ? chL[i] : 0;
    const r = Number.isFinite(chR[i]) ? chR[i] : 0;
    const aL = Math.abs(l);
    const aR = Math.abs(r);
    const p = aL > aR ? aL : aR;
    if (p > peak) { peak = p; peakIdx = i; }
    if (p >= 0.999) clipping += 1;
    if (p >= silenceThresh) {
      if (firstActive < 0) firstActive = i;
      lastActive = i;
    }
    const m = 0.5 * (l + r);
    const s = 0.5 * (l - r);
    mono[i] = m;
    sumSq += 0.5 * (l * l + r * r);
    sumDc += m;
    midSq += m * m;
    sideSq += s * s;
  }

  const rms = Math.sqrt(sumSq / n);
  const peakDb = round2(linearToDb(peak));
  const rmsDb = round2(linearToDb(rms));
  const crestDb = peak > 1e-6 ? round2(Math.max(0, peakDb - rmsDb)) : 0;
  const dcOffset = Math.round((sumDc / n) * 100000) / 100000;
  const midRms = Math.sqrt(midSq / n);
  const sideRms = Math.sqrt(sideSq / n);
  const stereoWidth = (midRms + sideRms) > 1e-9
    ? round3(clamp((sideRms / (midRms + sideRms)) * 2, 0, 1))
    : 0;

  const silenceStart = firstActive < 0 ? round3(duration) : round3(firstActive / sr);
  const silenceEnd = lastActive < 0 ? round3(duration) : round3(Math.max(0, (n - 1 - lastActive) / sr));

  // 10 equal-length loudness buckets across the full clip.
  const loudnessOverTime = [];
  for (let b = 0; b < 10; b++) {
    const s0 = Math.floor((b * n) / 10);
    const s1 = Math.max(s0 + 1, Math.floor(((b + 1) * n) / 10));
    let sq = 0;
    for (let i = s0; i < Math.min(n, s1); i++) {
      const l = Number.isFinite(chL[i]) ? chL[i] : 0;
      const r = Number.isFinite(chR[i]) ? chR[i] : 0;
      sq += 0.5 * (l * l + r * r);
    }
    const bRms = Math.sqrt(sq / Math.max(1, Math.min(n, s1) - s0));
    loudnessOverTime.push(round2(linearToDb(bRms)));
  }

  // Short-time RMS envelope (25 ms window, 6 ms hop) avoids sub-bass wave-cycle ripple
  // while keeping crisp transient resolution for onset detection.
  const hop = Math.max(32, Math.round(0.006 * sr));
  const win = Math.max(128, Math.round(0.025 * sr));
  const frameCount = Math.max(1, Math.ceil(n / hop));
  const frameRms = new Float32Array(frameCount);
  let maxFrameRms = 0;
  let maxFrameIdx = 0;
  for (let f = 0; f < frameCount; f++) {
    const s0 = f * hop;
    const s1 = Math.min(n, s0 + win);
    let sq = 0;
    for (let i = s0; i < s1; i++) sq += mono[i] * mono[i];
    const r = Math.sqrt(sq / Math.max(1, s1 - s0));
    frameRms[f] = r;
    if (r > maxFrameRms) { maxFrameRms = r; maxFrameIdx = f; }
  }
  const peakTime = round3((maxFrameIdx * hop) / sr);

  // Onset detection requiring a genuine dip-and-re-attack so broadband noise decay doesn't false-trigger.
  const onsets = [];
  if (maxFrameRms > 1e-5) {
    const minGapFrames = Math.max(1, Math.round(0.048 / (hop / sr)));
    const absFloor = maxFrameRms * 0.1;
    let armed = true;
    let valley = 0;
    let lastOnsetFrame = -minGapFrames - 1;
    let lastPeakRms = 0;

    for (let f = 0; f < frameCount; f++) {
      const r = frameRms[f];
      if (!armed) {
        if (r > lastPeakRms) {
          lastPeakRms = r;
          valley = r; // still rising toward peak; a true valley must come after the peak
        } else if (r < valley) {
          valley = r;
        }
        // Re-arm only after energy genuinely dips (~-7.5 dB below recent peak).
        if (f - lastOnsetFrame >= minGapFrames && valley < lastPeakRms * 0.42) {
          armed = true;
        }
      }
      if (armed && r >= absFloor && f - lastOnsetFrame >= minGapFrames) {
        const jumped = onsets.length === 0 || (r > Math.max(valley, 1e-6) * 2.25);
        if (jumped) {
          let crest = f;
          while (crest + 1 < frameCount && crest - f < 4 && frameRms[crest + 1] > frameRms[crest]) {
            crest += 1;
          }
          onsets.push(round3((f * hop) / sr));
          lastOnsetFrame = crest;
          lastPeakRms = frameRms[crest];
          valley = frameRms[crest];
          armed = false;
          if (onsets.length >= 50) break;
        }
      }
    }
  }

  // Dominant frequency via 8192-point Hann-windowed FFT centered on the loudest active region.
  let dominantHz = 0;
  if (peak > 1e-6) {
    const fftSize = 8192;
    const grabLen = Math.min(fftSize, n);
    const center = Math.round(maxFrameIdx * hop + win * 0.5);
    const start = clamp(center - Math.floor(grabLen / 2), 0, Math.max(0, n - grabLen));
    const hann = makeHann(grabLen);
    const re = new Float64Array(fftSize);
    const im = new Float64Array(fftSize);
    for (let i = 0; i < grabLen; i++) re[i] = mono[start + i] * hann[i];
    fftInPlace(re, im);

    const minBin = Math.max(1, Math.ceil((20 * fftSize) / sr));
    const maxBin = (fftSize >> 1) - 1;
    let bestBin = minBin;
    let bestMag = 0;
    const mags = new Float64Array(maxBin + 2);
    for (let k = minBin - 1; k <= maxBin + 1; k++) {
      const m = Math.hypot(re[k], im[k]);
      mags[k] = m;
      if (k >= minBin && k <= maxBin && m > bestMag) {
        bestMag = m;
        bestBin = k;
      }
    }
    if (bestMag > 1e-9) {
      // Parabolic interpolation on log magnitudes recovers sub-bin pitch accurately.
      const y0 = Math.log(mags[bestBin - 1] + 1e-18);
      const y1 = Math.log(mags[bestBin] + 1e-18);
      const y2 = Math.log(mags[bestBin + 1] + 1e-18);
      const denom = y0 - 2 * y1 + y2;
      const delta = Math.abs(denom) > 1e-12 ? clamp((0.5 * (y0 - y2)) / denom, -0.5, 0.5) : 0;
      dominantHz = round2(((bestBin + delta) * sr) / fftSize);
    }
  }

  // Spectral centroid & MPEG-7 style sub-band magnitude flatness (noisiness) via STFT.
  let spectralCentroidHz = 0;
  let noisiness = 0;
  if (peak > 1e-6) {
    const stftSize = 2048;
    const half = stftSize >> 1;
    const stftHann = makeHann(Math.min(stftSize, n));
    const baseHop = 1024;
    const totalSteps = Math.max(1, Math.ceil(Math.max(1, n - stftSize) / baseHop) + 1);
    const stride = Math.max(1, Math.ceil(totalSteps / 180));
    const stepSamples = baseHop * stride;

    const re = new Float64Array(stftSize);
    const im = new Float64Array(stftSize);
    const mag = new Float64Array(half + 1);
    const loBin = Math.max(1, Math.round((30 * stftSize) / sr));
    const centHiBin = Math.min(half, Math.round((Math.min(14000, sr * 0.45) * stftSize) / sr));

    // 5 octave-spaced sub-bands (each >= 12 bins at 2048-pt FFT) so low bass harmonics
    // don't smear across 4 bins and read as noise, while tilted broadband noise stays flat.
    const bandEdgesHz = [30, 320, 1000, 2800, 7500, Math.min(16000, sr * 0.45)];
    const bandBins = [];
    for (let b = 0; b < bandEdgesHz.length - 1; b++) {
      const b0 = Math.max(loBin, Math.round((bandEdgesHz[b] * stftSize) / sr));
      const b1 = Math.min(half, Math.round((bandEdgesHz[b + 1] * stftSize) / sr));
      if (b1 - b0 >= 6) bandBins.push([b0, b1]);
    }

    let wSum = 0;
    let centroidAcc = 0;
    let flatAcc = 0;
    const frameStarts = [];
    if (n <= stftSize) {
      frameStarts.push(0);
    } else {
      for (let s = 0; s + stftSize <= n; s += stepSamples) frameStarts.push(s);
    }

    for (const s0 of frameStarts) {
      re.fill(0);
      im.fill(0);
      const len = Math.min(stftSize, n - s0);
      let fSq = 0;
      for (let i = 0; i < len; i++) {
        const v = mono[s0 + i];
        fSq += v * v;
        re[i] = v * stftHann[i];
      }
      const fRms = Math.sqrt(fSq / Math.max(1, len));
      if (fRms < maxFrameRms * 0.06) continue;

      fftInPlace(re, im);

      let magSum = 0;
      let freqMagSum = 0;
      let totalPow = 0;
      for (let k = loBin; k <= half; k++) {
        const p = re[k] * re[k] + im[k] * im[k];
        const m = Math.sqrt(p);
        mag[k] = m;
        totalPow += p;
        if (k <= centHiBin) {
          magSum += m;
          freqMagSum += m * ((k * sr) / stftSize);
        }
      }
      if (magSum <= 1e-12 || totalPow <= 1e-18) continue;

      const fCentroid = freqMagSum / magSum;

      let bandFlatAcc = 0;
      let bandWeightSum = 0;
      for (const [b0, b1] of bandBins) {
        let bPow = 0;
        let logSum = 0;
        const cnt = b1 - b0 + 1;
        for (let k = b0; k <= b1; k++) {
          const p = mag[k] * mag[k] + 1e-20;
          bPow += p;
          logSum += Math.log(p);
        }
        if (bPow < totalPow * 0.02) continue;
        // Power spectral flatness: white noise averages exp(-gamma) ≈ 0.561, tones << 0.1.
        const rawFlat = Math.exp(logSum / cnt) / (bPow / cnt);
        const normFlat = clamp(rawFlat / 0.561, 0, 1);
        const w = Math.sqrt(bPow);
        bandFlatAcc += normFlat * w;
        bandWeightSum += w;
      }
      const flat = bandWeightSum > 0 ? bandFlatAcc / bandWeightSum : 0;

      centroidAcc += fCentroid * fRms;
      flatAcc += flat * fRms;
      wSum += fRms;
    }

    if (wSum > 0) {
      spectralCentroidHz = round2(centroidAcc / wSum);
      noisiness = round3(clamp(flatAcc / wSum, 0, 1));
    }
  }

  const brightness = classifyBrightness(spectralCentroidHz);
  const pitchNote = (noisiness < 0.4 && dominantHz >= 20 && dominantHz <= 12000 && peak > 1e-5)
    ? hzToNoteName(dominantHz)
    : null;

  // Envelope shape classification across the active (non-silent) span.
  let envelope = 'sustained';
  if (firstActive >= 0 && lastActive > firstActive) {
    const activeLen = lastActive - firstActive + 1;
    const actBuckets = [];
    let bestB = 0;
    let bestDb = -120;
    for (let b = 0; b < 10; b++) {
      const a0 = firstActive + Math.floor((b * activeLen) / 10);
      const a1 = Math.max(a0 + 1, firstActive + Math.floor(((b + 1) * activeLen) / 10));
      let sq = 0;
      for (let i = a0; i < Math.min(n, a1); i++) sq += mono[i] * mono[i];
      const db = linearToDb(Math.sqrt(sq / Math.max(1, Math.min(n, a1) - a0)));
      actBuckets.push(db);
      if (db > bestDb) { bestDb = db; bestB = b; }
    }
    const tailAvg = (actBuckets[7] + actBuckets[8] + actBuckets[9]) / 3;
    const tailDrop = bestDb - tailAvg;
    const headDrop = bestDb - actBuckets[0];

    if (onsets.length >= 2) {
      envelope = 'repeating';
    } else if (bestB >= 3 && headDrop >= 8) {
      envelope = 'swelling';
    } else if (bestB <= 3 && (tailDrop >= 9 || (tailDrop >= 6 && crestDb >= 11))) {
      envelope = 'percussive';
    } else {
      envelope = 'sustained';
    }
  }

  return {
    duration: round3(duration),
    peakDb,
    rmsDb,
    crestDb,
    dcOffset,
    clipping,
    silenceStart,
    silenceEnd,
    onsets,
    dominantHz,
    pitchNote,
    spectralCentroidHz,
    brightness,
    noisiness,
    stereoWidth,
    envelope,
    loudnessOverTime,
    peakTime,
  };
}

// Formats analyzeSound() output into a concise plain-English paragraph for AI models.
export function describeSound(a) {
  if (!a || a.peakDb <= -90) {
    return `${(a?.duration ?? 0).toFixed(2)} s, silent (peak <= -90 dBFS).`;
  }
  const texture = a.noisiness >= 0.45 ? 'noisy' : a.noisiness >= 0.22 ? 'textured' : 'tonal';
  const pitchPart = a.pitchNote
    ? `dominant ${Math.round(a.dominantHz)} Hz (~${a.pitchNote})`
    : `dominant ${Math.round(a.dominantHz)} Hz`;
  const peakMs = Math.round((a.peakTime ?? 0) * 1000);
  const clipPart = a.clipping > 0 ? `${a.clipping} clipped samples` : 'no clipping';
  const onsetPart = a.onsets && a.onsets.length > 1 ? `, ${a.onsets.length} onsets` : '';
  const stereoPart = a.stereoWidth > 0.15 ? `, stereo width ${a.stereoWidth.toFixed(2)}` : ', mono-centered';
  return `${a.duration.toFixed(2)} s, ${a.envelope}${onsetPart}, ${texture} and ${a.brightness} (centroid ${Math.round(a.spectralCentroidHz)} Hz), loudest at ${peakMs} ms, peak ${a.peakDb.toFixed(1)} dBFS (RMS ${a.rmsDb.toFixed(1)} dBFS), ${clipPart}, ${pitchPart}${stereoPart}.`;
}

// ============================================================================
// Waveform + Spectrogram RGBA Visualizer
// ============================================================================

// Minimal 3x5 pixel bitmap glyphs for axis tick labels ("0"-"9", ".", "s", "m").
const GLYPHS_3X5 = {
  '0': [0b111, 0b101, 0b101, 0b101, 0b111],
  '1': [0b010, 0b110, 0b010, 0b010, 0b111],
  '2': [0b111, 0b001, 0b111, 0b100, 0b111],
  '3': [0b111, 0b001, 0b111, 0b001, 0b111],
  '4': [0b101, 0b101, 0b111, 0b001, 0b001],
  '5': [0b111, 0b100, 0b111, 0b001, 0b111],
  '6': [0b111, 0b100, 0b111, 0b101, 0b111],
  '7': [0b111, 0b001, 0b010, 0b010, 0b010],
  '8': [0b111, 0b101, 0b111, 0b101, 0b111],
  '9': [0b111, 0b101, 0b111, 0b001, 0b111],
  '.': [0b000, 0b000, 0b000, 0b000, 0b010],
  s: [0b000, 0b011, 0b110, 0b001, 0b110],
  m: [0b000, 0b111, 0b111, 0b101, 0b101],
};

function drawBitmapText(data, width, height, x0, y0, text, r, g, b) {
  let cx = x0;
  for (const ch of text) {
    const rows = GLYPHS_3X5[ch];
    if (rows) {
      for (let ry = 0; ry < 5; ry++) {
        const y = y0 + ry;
        if (y < 0 || y >= height) continue;
        const bits = rows[ry];
        for (let rx = 0; rx < 3; rx++) {
          if ((bits >> (2 - rx)) & 1) {
            const x = cx + rx;
            if (x >= 0 && x < width) {
              const idx = (y * width + x) * 4;
              data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
            }
          }
        }
      }
    }
    cx += 4;
  }
}

// Dark (#1f1f1f) -> deep plum -> accent pink (#ed2553) -> rose -> white colormap.
function specColor(t) {
  const v = clamp(t, 0, 1);
  const stops = [
    [0.0, 31, 31, 31],
    [0.32, 94, 20, 53],
    [0.68, 237, 37, 83],
    [0.88, 255, 152, 180],
    [1.0, 255, 255, 255],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (v <= b[0]) {
      const u = (v - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return [
        Math.round(a[1] + (b[1] - a[1]) * u),
        Math.round(a[2] + (b[2] - a[2]) * u),
        Math.round(a[3] + (b[3] - a[3]) * u),
      ];
    }
  }
  return [255, 255, 255];
}

// Renders waveform (top) + time ticks (middle) + spectrogram (bottom) into raw RGBA pixels.
export function drawSoundImage({ left, right, sampleRate = 48000 }, opts = {}) {
  const width = clamp(Math.round(Number(opts.width) || 800), 64, 4096);
  const height = clamp(Math.round(Number(opts.height) || 300), 64, 2048);
  const sr = Math.max(1000, Number(sampleRate) || 48000);
  const chL = left || new Float32Array(0);
  const chR = right || chL;
  const n = Math.min(chL.length, chR.length);
  const duration = n / sr;

  const data = new Uint8ClampedArray(width * height * 4);
  // Fill dark #1f1f1f background.
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 31; data[i + 1] = 31; data[i + 2] = 31; data[i + 3] = 255;
  }

  const setPx = (x, y, r, g, b) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = (y * width + x) * 4;
    data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
  };

  const padX = 4;
  const plotW = Math.max(1, width - padX * 2);
  const waveTop = 4;
  const axisH = 16;
  const waveH = Math.max(16, Math.floor((height - axisH - 10) * 0.47));
  const waveBottom = waveTop + waveH;
  const waveMid = waveTop + Math.floor(waveH / 2);
  const axisTop = waveBottom + 1;
  const specTop = axisTop + axisH;
  const specH = Math.max(16, height - specTop - 4);

  // Subtle divider & zero-axis lines
  for (let x = padX; x < width - padX; x++) {
    setPx(x, waveMid, 52, 52, 52);
    setPx(x, axisTop, 58, 58, 58);
    setPx(x, specTop - 1, 58, 58, 58);
  }

  if (n > 0) {
    // 1. Waveform (top pane) in accent color #ed2553
    for (let px = 0; px < plotW; px++) {
      const s0 = Math.floor((px * n) / plotW);
      const s1 = Math.max(s0 + 1, Math.floor(((px + 1) * n) / plotW));
      let minV = 0;
      let maxV = 0;
      let sq = 0;
      const count = Math.min(n, s1) - s0;
      for (let i = s0; i < Math.min(n, s1); i++) {
        const l = Number.isFinite(chL[i]) ? chL[i] : 0;
        const r = Number.isFinite(chR[i]) ? chR[i] : 0;
        const m = 0.5 * (l + r);
        if (m < minV) minV = m;
        if (m > maxV) maxV = m;
        sq += m * m;
      }
      const rms = Math.sqrt(sq / Math.max(1, count));
      const yMin = clamp(Math.round(waveMid - maxV * (waveH * 0.46)), waveTop, waveBottom);
      const yMax = clamp(Math.round(waveMid - minV * (waveH * 0.46)), waveTop, waveBottom);
      const yRmsTop = clamp(Math.round(waveMid - rms * (waveH * 0.46)), waveTop, waveBottom);
      const yRmsBot = clamp(Math.round(waveMid + rms * (waveH * 0.46)), waveTop, waveBottom);

      const x = padX + px;
      for (let y = yMin; y <= yMax; y++) {
        if (y >= yRmsTop && y <= yRmsBot) setPx(x, y, 255, 86, 126);
        else setPx(x, y, 237, 37, 83);
      }
    }

    // 2. Spectrogram (bottom pane) using 512-point Hann STFT
    const fftSize = 512;
    const half = fftSize >> 1;
    const hann = makeHann(fftSize);
    const re = new Float64Array(fftSize);
    const im = new Float64Array(fftSize);
    const magsDb = new Float32Array(half + 1);
    const cols = Math.min(plotW, 320);

    // Precompute sqrt-warped bin mapping so bass and treble detail are both clear.
    const rowBins = new Uint16Array(specH);
    for (let ry = 0; ry < specH; ry++) {
      const frac = 1 - ry / Math.max(1, specH - 1); // 0 at bottom, 1 at top
      const bin = clamp(Math.round(1 + frac * frac * (half - 1)), 1, half);
      rowBins[ry] = bin;
    }

    const colSpecs = new Array(cols);
    for (let c = 0; c < cols; c++) {
      const center = Math.floor(((c + 0.5) * n) / cols);
      const start = center - (fftSize >> 1);
      re.fill(0);
      im.fill(0);
      for (let i = 0; i < fftSize; i++) {
        const si = start + i;
        if (si >= 0 && si < n) {
          const l = Number.isFinite(chL[si]) ? chL[si] : 0;
          const r = Number.isFinite(chR[si]) ? chR[si] : 0;
          re[i] = 0.5 * (l + r) * hann[i];
        }
      }
      fftInPlace(re, im);
      const col = new Uint8Array(specH);
      for (let k = 1; k <= half; k++) {
        const mag = Math.hypot(re[k], im[k]) / (fftSize * 0.25);
        magsDb[k] = linearToDb(mag);
      }
      for (let ry = 0; ry < specH; ry++) {
        const db = magsDb[rowBins[ry]];
        col[ry] = Math.round(clamp((db + 78) / 72, 0, 1) * 255);
      }
      colSpecs[c] = col;
    }

    for (let px = 0; px < plotW; px++) {
      const c = Math.min(cols - 1, Math.floor((px * cols) / plotW));
      const col = colSpecs[c];
      const x = padX + px;
      for (let ry = 0; ry < specH; ry++) {
        const [r, g, b] = specColor(col[ry] / 255);
        setPx(x, specTop + ry, r, g, b);
      }
    }
  }

  // 3. Time ticks & labels in the axis strip
  if (duration > 0) {
    const niceSteps = [0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
    const targetTicks = Math.max(2, Math.floor(plotW / 80));
    let step = niceSteps[niceSteps.length - 1];
    for (const s of niceSteps) {
      if (duration / s <= targetTicks) { step = s; break; }
    }
    for (let t = 0; t <= duration + 1e-6; t += step) {
      const x = padX + Math.min(plotW - 1, Math.round((t / duration) * (plotW - 1)));
      for (let ty = axisTop + 1; ty < axisTop + 5; ty++) setPx(x, ty, 155, 155, 155);
      const label = step < 0.1 ? `${Math.round(t * 1000)}ms` : `${t.toFixed(step < 1 ? 1 : 0)}s`;
      const lx = Math.min(width - padX - label.length * 4, x + 2);
      drawBitmapText(data, width, height, lx, axisTop + 6, label, 175, 175, 175);
    }
  }

  return { width, height, data };
}
