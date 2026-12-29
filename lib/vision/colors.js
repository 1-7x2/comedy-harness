// Built-in vision, part 2: colours. The palette is EveryInk's "Colour palette from picture" (median cut over up to
// 160,000 sampled pixels, or the most used exact colours), the formats are EveryInk's colour converter, and the
// background check is EveryInk's background remover scan (border, middle and contrast, then its "rethink" cases).
// Colour names are Comedy Harness's own: a plain-words family ("dark blue", "pinkish red") that small models read
// reliably, plus the nearest CSS colour name.
import { countColors, cutColors } from '../fast.js'; // (the loops of the two palettes, in Rust too)

// ------------------------------------------------------------------ colour spaces (EveryInk's fx.js / effects.js)
export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2;
  let h = 0; let s = 0;
  if (max !== min) { const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min); h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; }
  return [h, s, l];
}
export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
  let h = 0; const s = max === 0 ? 0 : d / max;
  if (d) h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return [h, s, max];
}
export function rgbToLab(r, g, b) {
  const f = (v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; };
  const R = f(r); const G = f(g); const B = f(b);
  let X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047; let Y = R * 0.2126 + G * 0.7152 + B * 0.0722; let Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116); X = t(X); Y = t(Y); Z = t(Z);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
const clampByte = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
export const hexOf = (r, g, b) => `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`;
export const lumaOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
// Relative luminance (WCAG), 0..1
export function luminance(r, g, b) { const lin = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); }
export const contrastRatio = (a, b) => { const x = luminance(...a); const y = luminance(...b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// EveryInk's background remover distance: redmean-weighted RGB, roughly 0..255
export function redmean(a, b) {
  const rm = (a[0] + b[0]) / 2; const dr = a[0] - b[0]; const dg = a[1] - b[1]; const db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db) / 3;
}

// EveryInk's colour converter, the formats a person or a model most often needs.
export function colorFormats([r, g, b]) {
  const [h, s, l] = rgbToHsl(r, g, b); const [, sv, v] = rgbToHsv(r, g, b);
  const k = 1 - Math.max(r, g, b) / 255; const cm = (x) => (k >= 1 ? 0 : Math.round((1 - x / 255 - k) / (1 - k) * 100));
  const [L, A, B] = rgbToLab(r, g, b);
  const lum = luminance(r, g, b);
  return {
    hex: hexOf(r, g, b), rgb: `rgb(${r}, ${g}, ${b})`, hsl: `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`,
    hsv: `hsv(${Math.round(h)}, ${Math.round(sv * 100)}%, ${Math.round(v * 100)}%)`, cmyk: `cmyk(${cm(r)}%, ${cm(g)}%, ${cm(b)}%, ${Math.round(k * 100)}%)`,
    lab: `lab(${L.toFixed(1)}% ${A.toFixed(1)} ${B.toFixed(1)})`, luminance: lum, textOn: lum > 0.179 ? 'black' : 'white',
  };
}

// Every format a person, a page or a program might want a colour in (the colour picker, lib/vision/pick.js).
// OKLab is Björn Ottosson's; Lab and LCH here are CIE with the D65 white (CSS lab() uses D50, so they are given as
// numbers, not as CSS). The xterm colour is the nearest of the 256 terminal colours.
export function rgbToOklab(r, g, b) {
  const f = (v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; };
  const R = f(r); const G = f(g); const B = f(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const hueOf = (a, b) => { const h = (Math.atan2(b, a) * 180) / Math.PI; return h < 0 ? h + 360 : h; };
function xterm256(r, g, b) {
  const lv = [0, 95, 135, 175, 215, 255]; const near = (v) => lv.reduce((bi, x, i) => (Math.abs(x - v) < Math.abs(lv[bi] - v) ? i : bi), 0);
  const ci = [near(r), near(g), near(b)]; const cube = [lv[ci[0]], lv[ci[1]], lv[ci[2]]];
  const gi = Math.max(0, Math.min(23, Math.round(((r + g + b) / 3 - 8) / 10))); const grey = 8 + gi * 10;
  const d = (q) => (q[0] - r) ** 2 + (q[1] - g) ** 2 + (q[2] - b) ** 2;
  return d([grey, grey, grey]) < d(cube) ? 232 + gi : 16 + 36 * ci[0] + 6 * ci[1] + ci[2];
}
export function allColorFormats([r0, g0, b0], alpha0 = 255) {
  const r = clampByte(r0); const g = clampByte(g0); const b = clampByte(b0);
  const alpha = alpha0 == null ? 255 : clampByte(alpha0);
  const f3 = (v) => (v / 255).toFixed(3).replace(/0+$/, '').replace(/\.$/, '.0');
  const hex = hexOf(r, g, b).toUpperCase(); const a8 = alpha.toString(16).padStart(2, '0').toUpperCase();
  const [h, s, l] = rgbToHsl(r, g, b); const [, sv, v] = rgbToHsv(r, g, b);
  const k = 1 - Math.max(r, g, b) / 255; const cm = (x) => (k >= 1 ? 0 : Math.round((1 - x / 255 - k) / (1 - k) * 100));
  const [L, A, B] = rgbToLab(r, g, b); const [oL, oa, ob] = rgbToOklab(r, g, b);
  const C = Math.hypot(A, B); const oC = Math.hypot(oa, ob);
  const lum = luminance(r, g, b); const onWhite = contrastRatio([r, g, b], [255, 255, 255]); const onBlack = contrastRatio([r, g, b], [0, 0, 0]);
  const fl = [f3(r), f3(g), f3(b)]; const n = (r << 16) | (g << 8) | b;
  const xt = xterm256(r, g, b);
  return [
    ['HEX', hex], ['RGB', `rgb(${r}, ${g}, ${b})`],
    ...(alpha < 255 ? [['HEX with alpha', `${hex}${a8}`], ['RGBA', `rgba(${r}, ${g}, ${b}, ${(alpha / 255).toFixed(2)})`]] : []),
    ['RGB percent', `rgb(${(r / 2.55).toFixed(1)}% ${(g / 2.55).toFixed(1)}% ${(b / 2.55).toFixed(1)}%)`],
    ['RGB 0-1', `(${fl.join(', ')})`],
    ['HSL', `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`],
    ['HSV / HSB', `hsv(${Math.round(h)}, ${Math.round(sv * 100)}%, ${Math.round(v * 100)}%)`],
    ['HWB', `hwb(${Math.round(h)} ${Math.round((Math.min(r, g, b) / 255) * 100)}% ${Math.round((1 - Math.max(r, g, b) / 255) * 100)}%)`],
    ['CMYK', `cmyk(${cm(r)}%, ${cm(g)}%, ${cm(b)}%, ${Math.round(k * 100)}%)`],
    ['OKLCH', `oklch(${(oL * 100).toFixed(1)}% ${oC.toFixed(3)} ${oC < 0.0005 ? 0 : hueOf(oa, ob).toFixed(1)})`],
    ['OKLab', `oklab(${(oL * 100).toFixed(1)}% ${oa.toFixed(3)} ${ob.toFixed(3)})`],
    ['CIE Lab (D65)', `L ${L.toFixed(1)}, a ${A.toFixed(1)}, b ${B.toFixed(1)}`],
    ['CIE LCH (D65)', `L ${L.toFixed(1)}, C ${C.toFixed(1)}, h ${C < 0.05 ? 0 : hueOf(A, B).toFixed(1)}`],
    ['Decimal', String(n)], ['0x', `0x${hex.slice(1)}`],
    ['Android / Flutter ARGB', `0x${a8}${hex.slice(1)} (Flutter Color(0x${a8}${hex.slice(1)}))`],
    ['SwiftUI', `Color(red: ${fl[0]}, green: ${fl[1]}, blue: ${fl[2]}${alpha < 255 ? `, opacity: ${(alpha / 255).toFixed(2)}` : ''})`],
    ['UIKit', `UIColor(red: ${fl[0]}, green: ${fl[1]}, blue: ${fl[2]}, alpha: ${(alpha / 255).toFixed(2)})`],
    ['Unity', `new Color(${fl.map((x) => `${x}f`).join(', ')}) / new Color32(${r}, ${g}, ${b}, ${alpha})`],
    ['Terminal', `xterm-256 colour ${xt}; true colour \\x1b[38;2;${r};${g};${b}m`],
    ['Nearest CSS name', cssName([r, g, b])], ['In words', colorName([r, g, b])],
    ['WCAG', `luminance ${lum.toFixed(3)}; contrast ${onWhite.toFixed(2)}:1 on white, ${onBlack.toFixed(2)}:1 on black; ${lum > 0.179 ? 'black' : 'white'} text reads best on it`],
  ];
}

// ------------------------------------------------------------------ names
// The 148 CSS colour names, for the nearest-name hint.
const CSS = 'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32'
  .split(' ').reduce((a, x, i, arr) => { if (i % 2 === 0) { const n = parseInt(arr[i + 1], 16); const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; a.push([x, rgbToLab(...rgb), rgb]); } return a; }, []);
// Colours people design with, for "this is Tailwind blue-600" and for undoing JPEG's shift (lib/vision/pick.js):
// Tailwind's default palette (v3, 50-950), the CSS names and pure white and black.
const TW_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const TW = 'slate f8fafc f1f5f9 e2e8f0 cbd5e1 94a3b8 64748b 475569 334155 1e293b 0f172a 020617 gray f9fafb f3f4f6 e5e7eb d1d5db 9ca3af 6b7280 4b5563 374151 1f2937 111827 030712 zinc fafafa f4f4f5 e4e4e7 d4d4d8 a1a1aa 71717a 52525b 3f3f46 27272a 18181b 09090b neutral fafafa f5f5f5 e5e5e5 d4d4d4 a3a3a3 737373 525252 404040 262626 171717 0a0a0a stone fafaf9 f5f5f4 e7e5e4 d6d3d1 a8a29e 78716c 57534e 44403c 292524 1c1917 0c0a09 red fef2f2 fee2e2 fecaca fca5a5 f87171 ef4444 dc2626 b91c1c 991b1b 7f1d1d 450a0a orange fff7ed ffedd5 fed7aa fdba74 fb923c f97316 ea580c c2410c 9a3412 7c2d12 431407 amber fffbeb fef3c7 fde68a fcd34d fbbf24 f59e0b d97706 b45309 92400e 78350f 451a03 yellow fefce8 fef9c3 fef08a fde047 facc15 eab308 ca8a04 a16207 854d0e 713f12 422006 lime f7fee7 ecfccb d9f99d bef264 a3e635 84cc16 65a30d 4d7c0f 3f6212 365314 1a2e05 green f0fdf4 dcfce7 bbf7d0 86efac 4ade80 22c55e 16a34a 15803d 166534 14532d 052e16 emerald ecfdf5 d1fae5 a7f3d0 6ee7b7 34d399 10b981 059669 047857 065f46 064e3b 022c22 teal f0fdfa ccfbf1 99f6e4 5eead4 2dd4bf 14b8a6 0d9488 0f766e 115e59 134e4a 042f2e cyan ecfeff cffafe a5f3fc 67e8f9 22d3ee 06b6d4 0891b2 0e7490 155e75 164e63 083344 sky f0f9ff e0f2fe bae6fd 7dd3fc 38bdf8 0ea5e9 0284c7 0369a1 075985 0c4a6e 082f49 blue eff6ff dbeafe bfdbfe 93c5fd 60a5fa 3b82f6 2563eb 1d4ed8 1e40af 1e3a8a 172554 indigo eef2ff e0e7ff c7d2fe a5b4fc 818cf8 6366f1 4f46e5 4338ca 3730a3 312e81 1e1b4b violet f5f3ff ede9fe ddd6fe c4b5fd a78bfa 8b5cf6 7c3aed 6d28d9 5b21b6 4c1d95 2e1065 purple faf5ff f3e8ff e9d5ff d8b4fe c084fc a855f7 9333ea 7e22ce 6b21a8 581c87 3b0764 fuchsia fdf4ff fae8ff f5d0fe f0abfc e879f9 d946ef c026d3 a21caf 86198f 701a75 4a044e pink fdf2f8 fce7f3 fbcfe8 f9a8d4 f472b6 ec4899 db2777 be185d 9d174d 831843 500724 rose fff1f2 ffe4e6 fecdd3 fda4af fb7185 f43f5e e11d48 be123c 9f1239 881337 4c0519';
const hexRgb = (h) => { const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const DESIGN_COLORS = (() => {
  const out = [{ name: 'pure white', rgb: [255, 255, 255] }, { name: 'pure black', rgb: [0, 0, 0] }];
  let fam = ''; let k = 0;
  for (const t of TW.split(' ')) { if (!/^[0-9a-f]{6}$/.test(t)) { fam = t; k = 0; continue; } out.push({ name: `Tailwind ${fam}-${TW_SHADES[k++]}`, rgb: hexRgb(t) }); }
  for (const [n, , rgb] of CSS) if (!out.some((o) => o.rgb.every((v, i) => v === rgb[i]))) out.push({ name: `CSS ${n}`, rgb });
  return out;
})();
// The design colour within tol of rgb on every channel (0 = exact), nearest first; null when there is none.
export function designMatch(rgb, tol = 0) {
  let best = null; let bd = Infinity;
  for (const c of DESIGN_COLORS) {
    const d = Math.max(Math.abs(c.rgb[0] - rgb[0]), Math.abs(c.rgb[1] - rgb[1]), Math.abs(c.rgb[2] - rgb[2]));
    if (d <= tol && d < bd) { bd = d; best = { ...c, d }; }
  }
  return best;
}
export function cssName(rgb) {
  const lab = rgbToLab(rgb[0], rgb[1], rgb[2]); let best = ''; let bd = Infinity;
  for (const [n, c] of CSS) { const d = (lab[0] - c[0]) ** 2 + (lab[1] - c[1]) ** 2 + (lab[2] - c[2]) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}
// Plain words for a colour: "black", "light gray", "dark blue", "pinkish red", "beige"…
export function colorName(rgb) {
  const [r, g, b] = rgb; const [h, s, l] = rgbToHsl(r, g, b);
  const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  if (l < 0.07 || (l < 0.1 && chroma < 0.06)) return 'black';
  if (l > 0.95 || (l > 0.9 && chroma < 0.06)) return 'white';
  if (chroma < 0.07 || (s < 0.1 && chroma < 0.12)) return l < 0.2 ? 'very dark gray' : l < 0.35 ? 'dark gray' : l > 0.72 ? 'light gray' : 'gray';
  let base;
  if (h < 10 || h >= 350) base = 'red';
  else if (h < 20) base = 'orange-red';
  else if (h < 42) base = 'orange';
  else if (h < 47) base = 'amber';
  else if (h < 66) base = 'yellow';
  else if (h < 82) base = 'yellow-green';
  else if (h < 155) base = 'green';
  else if (h < 178) base = 'teal';
  else if (h < 198) base = 'cyan';
  else if (h < 215) base = 'sky blue';
  else if (h < 250) base = 'blue';
  else if (h < 275) base = 'indigo';
  else if (h < 295) base = 'purple';
  else if (h < 320) base = 'magenta';
  else if (h < 335) base = 'pink-magenta';
  else base = 'pinkish red';
  // Browns, beiges and olives are dark or greyish oranges and yellows.
  if (h >= 10 && h < 47) { if (l < 0.42 && s < 0.85) return l < 0.2 ? 'dark brown' : 'brown'; if (l > 0.72 && s < 0.6) return l > 0.85 ? 'cream' : 'beige'; if (s < 0.35 && l < 0.7) return 'tan'; }
  if (h >= 52 && h < 82 && l < 0.35) return 'olive';
  if ((h >= 320 || h < 10) && l > 0.68) return l > 0.85 ? 'pale pink' : 'pink';
  if (h >= 295 && h < 320 && l > 0.7) return 'pink';
  if (h >= 215 && h < 250 && l <= 0.26) return 'navy';
  if (h >= 0 && h < 10 && l < 0.3) return 'dark red';
  const pre = l < 0.3 ? 'dark ' : l > 0.75 ? 'light ' : s < 0.3 ? 'grayish ' : '';
  return `${pre}${base}`;
}
// One letter for a colour, for the colour picture a model reads (see.js letterMapOf; the user's idea, 2026-12-09):
// the first letter of the plain colour word, except where two colours start alike: D for black ("dark", as B is blue),
// C for brown ("chocolate"), M for pink and magenta (P is purple), S for gray ("silver", "slate", "stone"), T for teal
// and cyan. A lowercase letter is a darker shade of the same colour: b navy, r dark red, g dark green, y olive,
// c dark brown, s dark gray, and w (a darker white) light gray.
export const LETTER_WORDS = { R: 'red', O: 'orange', Y: 'yellow', G: 'green', T: 'teal or cyan', B: 'blue', P: 'purple', M: 'pink or magenta', C: 'brown, tan or beige', W: 'white', S: 'gray', D: 'black', r: 'dark red', o: 'dark orange', y: 'dark yellow or olive', g: 'dark green', t: 'dark teal', b: 'dark blue or navy', p: 'dark purple', m: 'dark pink', c: 'dark brown', w: 'light gray', s: 'dark gray' };
const LETTER_OF = { black: 'D', 'very dark gray': 'D', 'dark gray': 's', gray: 'S', 'light gray': 'w', white: 'W', navy: 'b', olive: 'y', 'dark red': 'r', 'dark brown': 'c', brown: 'C', tan: 'C', beige: 'C', cream: 'C', pink: 'M', 'pale pink': 'M' };
const LETTER_FAMILY = { red: 'R', 'pinkish red': 'R', 'orange-red': 'O', orange: 'O', amber: 'O', yellow: 'Y', 'yellow-green': 'G', green: 'G', teal: 'T', cyan: 'T', 'sky blue': 'B', blue: 'B', indigo: 'P', purple: 'P', magenta: 'M', 'pink-magenta': 'M' };
export function colorLetter(rgb) {
  const n = colorName(rgb);
  if (LETTER_OF[n]) return LETTER_OF[n];
  const L = LETTER_FAMILY[n.replace(/^(dark|light|grayish) /, '')] || 'S';
  return n.startsWith('dark ') ? L.toLowerCase() : L;
}

// EveryInk's background remover classes: White, Black, Grey, Green (chroma key) or a real colour.
export function colorKind([r, g, b]) {
  const [h, s, v] = rgbToHsv(r, g, b); const spread = Math.max(r, g, b) - Math.min(r, g, b);
  if ((h >= 68 && h <= 168 && s >= 0.22 && v >= 0.2) || (g > 75 && g - Math.max(r, b) >= 24)) return 'Green';
  if (v >= 0.82 && (s <= 0.18 || spread <= 38)) return 'White';
  if (v <= 0.18 || Math.max(r, g, b) <= 45) return 'Black';
  if (s <= 0.16 || spread <= 30) return 'Grey';
  return 'Dominant Color';
}

// ------------------------------------------------------------------ palettes (EveryInk's fx.js palette / colorCounts)
// Median cut: [{ rgb, count }] most used first.
export function medianCut(img, n = 8, sampleMax = 160000) {
  const d = img.data; const step = Math.max(1, Math.floor(d.length / 4 / sampleMax));
  const fast = cutColors(d, step, n); if (fast) return boxColors(fast);
  const px = [];
  for (let i = 0; i < d.length; i += 4 * step) if (d[i + 3] > 127) px.push([d[i], d[i + 1], d[i + 2]]);
  return medianCutPixels(px, n);
}
// boxes: [sum of red, of green, of blue, how many]
const boxColors = (boxes) => boxes.map(([r, g, b, count]) => ({ rgb: [r, g, b].map((v) => Math.round(v / count)), count })).sort((p, q) => q.count - p.count);
export function medianCutPixels(px, n = 8) {
  if (!px.length) return [];
  const boxes = [px];
  while (boxes.length < n) {
    let bi = -1; let bestRange = -1; let bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let ch = 0; ch < 3; ch++) { let lo = 255; let hi = 0; for (const p of b) { if (p[ch] < lo) lo = p[ch]; if (p[ch] > hi) hi = p[ch]; } if (hi - lo > bestRange) { bestRange = hi - lo; bi = i; bestCh = ch; } }
    });
    if (bi < 0 || bestRange <= 0) break;
    const b = boxes[bi].sort((p, q) => p[bestCh] - q[bestCh]); const mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  return boxColors(boxes.map((b) => { const s = [0, 0, 0, b.length]; for (const p of b) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return s; }));
}
// Exact colours, most used first, and how many different colours there are.
export function colorCounts(img, limit = 50) {
  const d = img.data; const out = (unique, total, top) => ({ unique, top: top.map(([k, c]) => ({ rgb: [(k >> 16) & 255, (k >> 8) & 255, k & 255], count: c, share: c / (total || 1) })), total });
  const fast = countColors(d, limit); if (fast) return out(fast.unique, fast.total, fast.top);
  const m = new Map();
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; m.set(k, (m.get(k) || 0) + 1); }
  let total = 0; for (const v of m.values()) total += v;
  return out(m.size, total, [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit));
}
// Median cut splits a big flat colour in half and averages the rest into muddy colours that are not in the picture
// (measured on 7 pictures: 5x the error of the old detector on a flat screenshot). A few rounds of "move each colour
// to the middle of the pixels nearest to it" (k-means, an empty colour restarting at the worst-fitted pixel) fix that:
// best or tied on all 7 (see the 2026-11-21 session note).
export function refinePalette(seeds, img, { sample = 20000, iters = 6 } = {}) {
  const d = img.data; const step = Math.max(1, Math.floor(d.length / 4 / sample)); const px = [];
  for (let i = 0; i < d.length; i += 4 * step) if (d[i + 3] > 127) px.push(d[i], d[i + 1], d[i + 2]);
  const n = px.length / 3; if (!n || !seeds.length) return seeds;
  let c = seeds.map((x) => x.rgb.slice()); const own = c.length > 256 ? new Uint16Array(n) : new Uint8Array(n);
  const assign = () => { let worst = 0; let worstD = -1; for (let p = 0; p < n; p++) { const r = px[p * 3]; const g = px[p * 3 + 1]; const b = px[p * 3 + 2]; let bi = 0; let bd = Infinity; for (let j = 0; j < c.length; j++) { const q = c[j]; const dd = (r - q[0]) ** 2 + (g - q[1]) ** 2 + (b - q[2]) ** 2; if (dd < bd) { bd = dd; bi = j; } } own[p] = bi; if (bd > worstD) { worstD = bd; worst = p; } } return worst; };
  for (let it = 0; it < iters; it++) {
    const worst = assign(); const sum = c.map(() => [0, 0, 0, 0]);
    for (let p = 0; p < n; p++) { const s = sum[own[p]]; s[0] += px[p * 3]; s[1] += px[p * 3 + 1]; s[2] += px[p * 3 + 2]; s[3]++; }
    c = sum.map((s) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : [px[worst * 3], px[worst * 3 + 1], px[worst * 3 + 2]]));
  }
  assign(); const cnt = c.map(() => 0); for (let p = 0; p < n; p++) cnt[own[p]]++;
  return c.map((rgb, j) => ({ rgb: rgb.map(Math.round), count: cnt[j] })).filter((x) => x.count).sort((a, b) => b.count - a.count);
}
// The palette, EveryInk's way: "dominant" (its median cut, refined as above) or "exact" (its most used exact colours).
// "auto" takes the exact colours when they cover nearly the whole picture (screenshots, logos, pixel art).
// -> [{ hex, rgb, share, name, css, kind }] most used first
export function paletteOf(img, { count = 8, method = 'auto' } = {}) {
  const n = Math.max(2, Math.min(32, Math.round(Number(count) || 8)));
  let exact = null;
  if (method !== 'dominant') { exact = colorCounts(img, n); if (method === 'auto' && exact.top.reduce((a, t) => a + t.share, 0) < 0.95) exact = null; }
  const list = exact ? exact.top.map((t) => ({ rgb: t.rgb, share: t.share }))
    : (() => { const p = refinePalette(medianCut(img, n), img); const tot = p.reduce((a, x) => a + x.count, 0) || 1; return p.map((x) => ({ rgb: x.rgb, share: x.count / tot })); })();
  return list.map((x) => ({ hex: hexOf(...x.rgb), rgb: x.rgb, share: x.share, name: colorName(x.rgb), css: cssName(x.rgb), kind: colorKind(x.rgb) }));
}

// The overall feel of the colours (Comedy Harness's mood tags, kept from the old palette card).
export function moodTags(img, sampleMax = 60000) {
  const d = img.data; const step = Math.max(1, Math.floor(d.length / 4 / sampleMax));
  let lum = 0; let sat = 0; let hx = 0; let hy = 0; let n = 0; const lums = [];
  for (let i = 0; i < d.length; i += 4 * step) {
    if (d[i + 3] <= 127) continue;
    const r = d[i]; const g = d[i + 1]; const b = d[i + 2];
    const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const l = lumaOf(r, g, b) / 255; const s = mx ? (mx - mn) / mx : 0;
    lum += l; sat += s; lums.push(l); n++;
    if (mx !== mn) { const dd = mx - mn; const h = (mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4) * (Math.PI / 3); hx += Math.cos(h) * s; hy += Math.sin(h) * s; }
  }
  n ||= 1; lum /= n; sat /= n;
  const contrast = Math.sqrt(lums.reduce((a, l) => a + (l - lum) ** 2, 0) / n);
  const hue = ((Math.atan2(hy, hx) * 180) / Math.PI + 360) % 360;
  const tags = [];
  tags.push(lum < 0.25 ? 'Dark' : lum > 0.75 ? 'Bright' : 'Balanced light');
  if (sat < 0.15) tags.push('Muted'); else if (sat > 0.55) tags.push('Vibrant');
  if (contrast > 0.3) tags.push('High contrast'); else if (contrast < 0.1) tags.push('Low contrast');
  if (sat < 0.08) tags.push('Monochrome'); else if (sat > 0.3 && lum > 0.65) tags.push(sat < 0.5 ? 'Pastel' : 'Neon');
  if (sat > 0.15) tags.push(hue < 70 || hue >= 320 ? 'Warm' : hue < 200 ? 'Cool (green to cyan)' : 'Cool (blue to violet)');
  return { tags, brightness: lum, saturation: sat, contrast };
}

// ------------------------------------------------------------------ background (EveryInk's bg_remover scan and rethink)
// small: the picture at 160×160 (nearest), palette: up to 6 swatches with kinds.
export function backgroundOf(small160, palette) {
  if (!small160 || !small160.w || !small160.h || !palette?.length) return { verdict: 'unknown' };
  const { w, h, data } = small160;
  const bw = Math.max(4, Math.floor(w * 0.14)); const bh = Math.max(4, Math.floor(h * 0.14));
  const mx0 = Math.floor(w * 0.25); const mx1 = Math.floor(w * 0.75); const my0 = Math.floor(h * 0.25); const my1 = Math.floor(h * 0.75);
  const isBorder = (x, y) => y < bh || y >= h - bh || x < bw || x >= w - bw;
  const isMiddle = (x, y) => x >= mx0 && x < mx1 && y >= my0 && y < my1;
  const px = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const n = w * h;
  const cands = palette.map((sw) => {
    const thr = sw.kind === 'Green' ? 42 : 32;
    let g = 0; let bo = 0; let boN = 0; let mid = 0; let midN = 0; const matched = []; const matchedBorder = []; let objDist = 0; let objN = 0; let allMid = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; const p = px(i); const dd = redmean(p, sw.rgb); const m = dd <= thr;
      if (m) { g++; matched.push(p); }
      if (isBorder(x, y)) { boN++; if (m) { bo++; matchedBorder.push(p); } }
      if (isMiddle(x, y)) { midN++; allMid += dd; if (m) mid++; else { objDist += dd; objN++; } }
    }
    const std = (arr) => { if (!arr.length) return 99; let s = 0; for (let c = 0; c < 3; c++) { const mean = arr.reduce((a, p) => a + p[c], 0) / arr.length; s += Math.sqrt(arr.reduce((a, p) => a + (p[c] - mean) ** 2, 0) / arr.length); } return s / 3; };
    const median = (arr) => [0, 1, 2].map((c) => { const v = arr.map((p) => p[c]).sort((a, b) => a - b); return v[v.length >> 1]; });
    const refined = matchedBorder.length ? median(matchedBorder) : matched.length ? median(matched) : sw.rgb;
    const kind = colorKind(refined); const special = ['White', 'Black', 'Grey', 'Green'].includes(kind);
    const global = g / n; const border = bo / (boN || 1); const middleBg = mid / (midN || 1); const middleObj = 1 - middleBg;
    const contrast = Math.min(1, (objN ? objDist / objN : allMid / (midN || 1)) / 105);
    const score = border * 0.48 + global * 0.32 + (special ? 0.14 : 0) + (middleObj >= 0.08 ? Math.min(0.15, contrast * 0.15) : -0.25) - (middleBg > border + 0.1 ? 0.25 : 0);
    return { hex: hexOf(...refined), rgb: refined, kind, special, global, border, middleBg, middleObj, std: std(matched), contrast, score };
  }).sort((a, b) => b.score - a.score);
  if (!cands.length) return { verdict: 'unknown' };
  const best = cands[0]; const most = cands.reduce((a, c) => (c.global > a.global ? c : a), cands[0]);
  // EveryInk's scores ask "can this background be cut away", which marks down a colour that also fills the middle.
  // To describe a picture, a colour over most of it and half its edges is its background (a page, a dark app).
  if (most.global >= 0.6 && most.border >= 0.5) return { verdict: most.global >= 0.94 ? 'solid' : 'plain', color: most };
  // EveryInk's rethink, as plain verdicts
  if (best.global >= 0.94 || best.middleObj < 0.03) return { verdict: 'solid', color: best };
  if (most.middleBg > most.border + 0.16 && best.border < 0.3) return { verdict: 'subject-colour', color: most };
  const minBorder = best.special ? 0.26 : 0.36; const minGlobal = best.special ? 0.16 : 0.24;
  if (best.border < minBorder && best.global < minGlobal) return { verdict: 'busy', color: best };
  if (best.contrast < 0.18) return { verdict: 'low-contrast', color: best };
  return { verdict: 'plain', color: best };
}
