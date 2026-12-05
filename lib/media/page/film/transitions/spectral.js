// Frequency and multiband transitions and effects: Laplacian-pyramid multiband blend via mipmap textureLod,
// CPU 2D FFT magnitude/phase frequency swap and Laplacian multiband sharpen/soften effect.

const GAUSS_FN = `
vec3 gaussLod(sampler2D tex, vec2 uv, float lod, vec2 texel) {
  if (lod <= 0.01) return textureLod(tex, uv, 0.0).rgb;
  vec2 d = texel * exp2(lod) * 0.65;
  vec3 c = textureLod(tex, uv, lod).rgb * 0.40;
  c += textureLod(tex, clamp(uv + vec2(d.x, 0.0), 0.0, 1.0), lod).rgb * 0.15;
  c += textureLod(tex, clamp(uv - vec2(d.x, 0.0), 0.0, 1.0), lod).rgb * 0.15;
  c += textureLod(tex, clamp(uv + vec2(0.0, d.y), 0.0, 1.0), lod).rgb * 0.15;
  c += textureLod(tex, clamp(uv - vec2(0.0, d.y), 0.0, 1.0), lod).rgb * 0.15;
  return c;
}`;

const MULTIBAND_COMP = `
uniform sampler2D mipA; uniform sampler2D mipB;
uniform vec2 texel; uniform float progress; uniform float levels;
uniform float spread; uniform float order;
${GAUSS_FN}
void main() {
  float p = clamp(progress, 0.0, 1.0);
  if (p <= 1e-4) { gl_FragColor = vec4(textureLod(mipA, vUv, 0.0).rgb, 1.0); return; }
  if (p >= 1.0 - 1e-4) { gl_FragColor = vec4(textureLod(mipB, vUv, 0.0).rgb, 1.0); return; }
  int L = clamp(int(levels + 0.5), 2, 8);
  float fL = float(L);
  float sp = clamp(spread, 0.0, 0.90);
  float width = max(1.0 - sp, 0.08);

  vec3 prevA = gaussLod(mipA, vUv, 0.0, texel);
  vec3 prevB = gaussLod(mipB, vUv, 0.0, texel);
  vec3 acc = vec3(0.0);

  for (int k = 0; k < 8; k++) {
    if (k >= L) break;
    float nextLod = float(k + 1);
    vec3 nextA = gaussLod(mipA, vUv, nextLod, texel);
    vec3 nextB = gaussLod(mipB, vUv, nextLod, texel);
    vec3 bandA = prevA - nextA;
    vec3 bandB = prevB - nextB;
    float s = order < 0.5 ? (fL - float(k)) / fL : float(k) / fL;
    float start = s * sp;
    float w = smoothstep(start, start + width, p);
    acc += mix(bandA, bandB, w);
    prevA = nextA;
    prevB = nextB;
  }
  float sBase = order < 0.5 ? 0.0 : 1.0;
  float wBase = smoothstep(sBase * sp, sBase * sp + width, p);
  acc += mix(prevA, prevB, wBase);
  gl_FragColor = vec4(clamp(acc, 0.0, 1.0), 1.0);
}`;

const FFT_UPSAMPLE = `
uniform sampler2D from; uniform sampler2D to; uniform sampler2D fftTex;
uniform float progress;
void main() {
  float p = clamp(progress, 0.0, 1.0);
  vec3 spec = texture2D(fftTex, vUv).rgb;
  vec3 a = texture2D(from, vUv).rgb;
  vec3 b = texture2D(to, vUv).rgb;
  vec3 col = mix(a, spec, smoothstep(0.0, 0.12, p));
  col = mix(col, b, smoothstep(0.88, 1.0, p));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const SHARPEN_EFFECT = `
uniform sampler2D mip; uniform vec2 texel;
uniform float amount; uniform float radius; uniform float clarity; uniform float strength;
${GAUSS_FN}
void main() {
  vec3 c = textureLod(mip, vUv, 0.0).rgb;
  float k = clamp(strength, 0.0, 1.0);
  if (k < 1e-4) { gl_FragColor = vec4(c, 1.0); return; }
  float r = clamp(radius, 0.4, 5.0);
  vec3 b1 = gaussLod(mip, vUv, r, texel);
  vec3 b2 = gaussLod(mip, vUv, min(r + 1.6, 6.5), texel);
  vec3 col;
  if (amount >= 0.0) {
    vec3 fine = c - b1;
    vec3 mid = b1 - b2;
    col = c + (fine * amount + mid * clarity) * k;
  } else {
    float s = clamp(-amount * k, 0.0, 1.0);
    col = mix(c, b1, s) + (b1 - b2) * clarity * k * 0.5;
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ---- Fast radix-2 2D FFT on preallocated Float32Arrays with real-pair complex packing
function makeFft2d(N) {
  const bits = Math.round(Math.log2(N));
  const bitRev = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    let x = i;
    let r = 0;
    for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; }
    bitRev[i] = r;
  }
  const halfN = N >> 1;
  const cosT = new Float32Array(halfN);
  const sinT = new Float32Array(halfN);
  for (let k = 0; k < halfN; k++) {
    const a = (-2 * Math.PI * k) / N;
    cosT[k] = Math.cos(a);
    sinT[k] = Math.sin(a);
  }

  function fft1d(re, im, base, dir) {
    for (let i = 0; i < N; i++) {
      const j = bitRev[i];
      if (j > i) {
        const a = base + i;
        const b = base + j;
        let t = re[a]; re[a] = re[b]; re[b] = t;
        t = im[a]; im[a] = im[b]; im[b] = t;
      }
    }
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1;
      const step = N / len;
      for (let i = 0; i < N; i += len) {
        let k = 0;
        for (let j = 0; j < half; j++, k += step) {
          const wr = cosT[k];
          const wi = dir < 0 ? sinT[k] : -sinT[k];
          const u = base + i + j;
          const v = u + half;
          const tr = re[v] * wr - im[v] * wi;
          const ti = re[v] * wi + im[v] * wr;
          re[v] = re[u] - tr;
          im[v] = im[u] - ti;
          re[u] += tr;
          im[u] += ti;
        }
      }
    }
    if (dir > 0) {
      const inv = 1 / N;
      for (let i = 0; i < N; i++) {
        re[base + i] *= inv;
        im[base + i] *= inv;
      }
    }
  }

  function transpose(re, im) {
    for (let y = 0; y < N; y++) {
      const yN = y * N;
      for (let x = y + 1; x < N; x++) {
        const a = yN + x;
        const b = x * N + y;
        let t = re[a]; re[a] = re[b]; re[b] = t;
        t = im[a]; im[a] = im[b]; im[b] = t;
      }
    }
  }

  function run(re, im, dir) {
    for (let y = 0; y < N; y++) fft1d(re, im, y * N, dir);
    transpose(re, im);
    for (let y = 0; y < N; y++) fft1d(re, im, y * N, dir);
    transpose(re, im);
  }

  return { run };
}

const smoothstep = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
};

function snapPow2(n) {
  const v = Number(n) || 128;
  if (v <= 80) return 64;
  if (v >= 200) return 256;
  return 128;
}

export const transitions = [
  {
    name: 'multiband',
    aliases: {
      laplacian: {},
      'pyramid-blend': {},
      'high-first': { order: 'high-first' },
      'detail-first': { order: 'high-first' },
    },
    describe: 'Laplacian-pyramid multiband dissolve where broad low frequencies cross over early and fine detail follows later (or high-first); options: levels (2..8), spread (0..0.9), order (low-first, high-first).',
    duration: 1.0, ease: 'inOutSine',
    options: { levels: 6, spread: 0.60, order: 'low-first' },
    enums: { order: ['low-first', 'high-first'] },
    create(T) {
      const mipA = T.target('mipA', { mipmaps: true, float: false });
      const mipB = T.target('mipB', { mipmaps: true, float: false });
      const texel = [1 / T.width, 1 / T.height];
      return {
        render(t) {
          const p = t.progress;
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }
          const u = t.uniforms();
          t.copy(t.from, mipA);
          t.copy(t.to, mipB);
          t.pass(MULTIBAND_COMP, {
            mipA: mipA.texture,
            mipB: mipB.texture,
            texel,
            progress: p,
            levels: u.levels ?? 6,
            spread: u.spread ?? 0.60,
            order: u.order ?? 0,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
  {
    name: 'fft',
    aliases: {
      'phase-swap': { mode: 'phase-first' },
      'mag-swap': { mode: 'magnitude-first' },
      'frequency-swap': {},
      'spectral-swap': {},
    },
    describe: '2D Fourier frequency-domain swap blending spectral magnitude and phase on separate schedules so A textures carry B edges (or vice versa); options: mode (phase-first, magnitude-first), split (0..0.9), size (64, 128, 256).',
    duration: 1.0, ease: 'inOutSine',
    options: { mode: 'phase-first', split: 0.7, size: 128 },
    enums: { mode: ['phase-first', 'magnitude-first'] },
    create(T) {
      const N = snapPow2(T.options.size ?? 128);
      const mask = N - 1;
      const N2 = N * N;
      const fft = makeFft2d(N);
      const smallA = T.target('smallA', { width: N, height: N, float: false });
      const smallB = T.target('smallB', { width: N, height: N, float: false });
      const zRe = new Float32Array(N2);
      const zIm = new Float32Array(N2);
      const outRe = [new Float32Array(N2), new Float32Array(N2), new Float32Array(N2)];
      const outIm = [new Float32Array(N2), new Float32Array(N2), new Float32Array(N2)];
      const invRe = new Float32Array(N2);
      const invIm = new Float32Array(N2);
      const rgba = new Uint8Array(N2 * 4);
      const tex = T.dataTexture(rgba, N, N);
      const TWO_PI = Math.PI * 2;

      return {
        render(t) {
          const p = t.progress;
          if (p <= 1e-4) { t.copy(t.from, t.out); return; }
          if (p >= 1 - 1e-4) { t.copy(t.to, t.out); return; }

          const u = t.uniforms();
          const split = Math.max(0, Math.min(0.9, Number(u.split ?? 0.7)));
          const earlyEnd = Math.max(0.15, 1.0 - split * 0.5);
          const lateStart = Math.min(0.85, split * 0.5);
          const pEarly = smoothstep(0, earlyEnd, p);
          const pLate = smoothstep(lateStart, 1, p);
          const phaseFirst = (u.mode ?? 0) < 0.5;
          const pPhase = phaseFirst ? pEarly : pLate;
          const pMag = phaseFirst ? pLate : pEarly;

          t.copy(t.from, smallA);
          t.copy(t.to, smallB);
          const pixA = t.read(smallA);
          const pixB = t.read(smallB);

          // Forward packed FFT per RGB channel + Hermitian-symmetric magnitude/phase blend
          for (let ch = 0; ch < 3; ch++) {
            for (let i = 0, o = ch; i < N2; i++, o += 4) {
              zRe[i] = pixA[o];
              zIm[i] = pixB[o];
            }
            fft.run(zRe, zIm, -1);
            const oRe = outRe[ch];
            const oIm = outIm[ch];

            for (let v = 0; v < N; v++) {
              const vN = v * N;
              const cvN = ((N - v) & mask) * N;
              for (let x = 0; x < N; x++) {
                const idx = vN + x;
                const cIdx = cvN + ((N - x) & mask);
                if (cIdx < idx) continue;
                if (cIdx === idx) {
                  // Self-conjugate real bin (DC or Nyquist)
                  const w = idx === 0 ? p : pMag;
                  oRe[idx] = zRe[idx] + (zIm[idx] - zRe[idx]) * w;
                  oIm[idx] = 0;
                  continue;
                }
                const zr = zRe[idx]; const zi = zIm[idx];
                const cr = zRe[cIdx]; const ci = zIm[cIdx];
                const ar = 0.5 * (zr + cr);
                const ai = 0.5 * (zi - ci);
                const br = 0.5 * (zi + ci);
                const bi = 0.5 * (cr - zr);

                const mA = Math.hypot(ar, ai);
                const mB = Math.hypot(br, bi);
                const phiA = Math.atan2(ai, ar);
                const phiB = Math.atan2(bi, br);
                let dPhi = phiB - phiA;
                if (dPhi > Math.PI) dPhi -= TWO_PI;
                else if (dPhi < -Math.PI) dPhi += TWO_PI;
                const phi = phiA + dPhi * pPhase;
                const mag = mA + (mB - mA) * pMag;
                const re = mag * Math.cos(phi);
                const im = mag * Math.sin(phi);
                oRe[idx] = re;
                oIm[idx] = im;
                oRe[cIdx] = re;
                oIm[cIdx] = -im;
              }
            }
          }

          // Pack R + i*G into one inverse 2D FFT, and B into a second
          const rRe = outRe[0]; const rIm = outIm[0];
          const gRe = outRe[1]; const gIm = outIm[1];
          for (let i = 0; i < N2; i++) {
            invRe[i] = rRe[i] - gIm[i];
            invIm[i] = rIm[i] + gRe[i];
          }
          fft.run(invRe, invIm, 1);
          const bRe = outRe[2]; const bIm = outIm[2];
          fft.run(bRe, bIm, 1);

          for (let i = 0, o = 0; i < N2; i++, o += 4) {
            const r = invRe[i];
            const g = invIm[i];
            const b = bRe[i];
            rgba[o] = r <= 0 ? 0 : r >= 1 ? 255 : (r * 255 + 0.5) | 0;
            rgba[o + 1] = g <= 0 ? 0 : g >= 1 ? 255 : (g * 255 + 0.5) | 0;
            rgba[o + 2] = b <= 0 ? 0 : b >= 1 ? 255 : (b * 255 + 0.5) | 0;
            rgba[o + 3] = 255;
          }
          tex.needsUpdate = true;

          t.pass(FFT_UPSAMPLE, {
            from: t.from,
            to: t.to,
            fftTex: tex,
            progress: p,
          }, t.out);
        },
        dispose() { tex.dispose(); },
      };
    },
  },
];

export const effects = [
  {
    name: 'sharpen',
    aliases: {
      unsharp: { amount: 1.0, radius: 1.0, clarity: 0.0 },
      clarity: { amount: 0.35, radius: 2.2, clarity: 0.8 },
      soften: { amount: -0.75, radius: 2.0, clarity: 0.0 },
    },
    describe: 'Multiband Laplacian sharpen (positive amount), local-contrast clarity, or smooth frequency soften (negative amount); options: amount, radius (mip level), clarity.',
    options: { amount: 0.85, radius: 1.5, clarity: 0.25 },
    create(T) {
      const mip = T.target('mip', { mipmaps: true, float: false });
      const texel = [1 / T.width, 1 / T.height];
      return {
        render(t) {
          const u = t.uniforms();
          t.copy(t.from, mip);
          t.pass(SHARPEN_EFFECT, {
            mip: mip.texture,
            texel,
            amount: u.amount ?? 0.85,
            radius: u.radius ?? 1.5,
            clarity: u.clarity ?? 0.25,
            strength: t.strength,
          }, t.out);
        },
        dispose() {},
      };
    },
  },
];
