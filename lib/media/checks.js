// Pure diagnostic checks for rendered SVGs, HTML pages, images, 3D stills, and videos.
// Each helper returns plain-English findings (or null / []) without throwing.

export const MAX_PIXEL_CHECK = 4_500_000;
export const MAX_CHECKS = 6;
export const MAX_CHECK_LEN = 300;

export const CANDIDATE_FONTS = [
  'Segoe UI',
  'Segoe UI Variable Display',
  'Bahnschrift',
  'Calibri',
  'Cambria',
  'Georgia',
  'Impact',
  'Arial',
  'Verdana',
  'Trebuchet MS',
  'Times New Roman',
  'Courier New',
  'Consolas',
  'Comic Sans MS',
  'Palatino Linotype',
  'Helvetica',
  'Helvetica Neue',
  'SF Pro Display',
  'Menlo',
  'DejaVu Sans',
  'Liberation Sans',
  'Noto Sans',
  'Ubuntu',
];

const COMMON_ASPECTS = [
  ['1:1', 1],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
  ['4:3', 4 / 3],
  ['3:4', 3 / 4],
  ['3:2', 3 / 2],
  ['2:3', 2 / 3],
  ['4:5', 4 / 5],
  ['5:4', 5 / 4],
  ['21:9', 21 / 9],
];

const URL_ATTRS = new Set([
  'fill',
  'stroke',
  'filter',
  'clip-path',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end',
  'marker',
  'style',
]);

export function clampCheck(msg) {
  const s = String(msg ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length <= MAX_CHECK_LEN ? s : `${s.slice(0, MAX_CHECK_LEN - 1).trimEnd()}…`;
}

export function finalizeChecks(items) {
  const out = [];
  const seen = new Set();
  for (const raw of items || []) {
    const msg = clampCheck(raw);
    if (!msg || seen.has(msg)) continue;
    seen.add(msg);
    out.push(msg);
    if (out.length >= MAX_CHECKS) break;
  }
  return out;
}

function shortText(text, max = 30) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function shortUrl(url, max = 60) {
  const clean = String(url ?? '').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

/**
 * Inspect raw SVG markup for broken url(#id) / href="#id" references and duplicate id attributes.
 * Returns { brokenRefs: string[], duplicateIds: string[] }.
 */
export function analyzeSvgRefs(svgString, { externalIds } = {}) {
  if (typeof svgString !== 'string' || !svgString.trim()) {
    return { brokenRefs: [], duplicateIds: [] };
  }

  // Strip comments and scripts so commented/script snippets cannot create false hits.
  const stripped = svgString
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');

  const idCounts = new Map();
  const refs = [];

  const tagRe = /<([a-zA-Z][\w:-]*)((?:\s+[^>"']*(?:"[^"]*"|'[^']*'))*\s*)\/?\s*>/g;
  const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const urlRe = /url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/gi;

  for (const tagMatch of stripped.matchAll(tagRe)) {
    const attrsStr = tagMatch[2] || '';
    if (!attrsStr.trim()) continue;
    attrRe.lastIndex = 0;
    for (const attrMatch of attrsStr.matchAll(attrRe)) {
      const rawAttr = attrMatch[1];
      const attr = rawAttr.toLowerCase();
      const val = attrMatch[2] ?? attrMatch[3] ?? '';

      if (attr === 'id') {
        const id = val.trim();
        if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
      } else if (attr === 'href' || attr === 'xlink:href') {
        const hm = /^\s*#([^\s]+)\s*$/.exec(val);
        if (hm) refs.push({ kind: 'href', attr: rawAttr, prop: '', id: hm[1] });
      } else if (URL_ATTRS.has(attr)) {
        urlRe.lastIndex = 0;
        for (const um of val.matchAll(urlRe)) {
          let prop = '';
          if (attr === 'style') {
            const prefix = val.slice(Math.max(0, um.index - 60), um.index);
            const pm = /([a-zA-Z-]+)\s*:\s*[^;]*$/.exec(prefix);
            if (pm) prop = pm[1].toLowerCase();
          }
          refs.push({ kind: 'url', attr: rawAttr, prop, id: um[1] });
        }
      }
    }
  }

  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  for (const sm of stripped.matchAll(styleRe)) {
    const cssText = (sm[1] || '').replace(/\/\*[\s\S]*?\*\//g, ' ');
    urlRe.lastIndex = 0;
    for (const um of cssText.matchAll(urlRe)) {
      const prefix = cssText.slice(Math.max(0, um.index - 60), um.index);
      const pm = /([a-zA-Z-]+)\s*:\s*[^;{}]*$/.exec(prefix);
      refs.push({ kind: 'url', attr: '<style>', prop: pm ? pm[1].toLowerCase() : '', id: um[1] });
    }
  }

  const brokenRefs = [];
  const missingSeen = new Set();
  for (const ref of refs) {
    if (idCounts.has(ref.id) || externalIds?.has(ref.id)) continue;
    if (missingSeen.has(ref.id)) continue;
    missingSeen.add(ref.id);
    if (ref.kind === 'href') {
      brokenRefs.push(clampCheck(
        `${ref.attr}="#${ref.id}" points to #${ref.id}, which is not defined, so that part is not drawn as planned: define id="${ref.id}" in <defs> or fix the name.`,
      ));
    } else if (ref.attr === 'style' || ref.attr === '<style>') {
      brokenRefs.push(clampCheck(
        `url(#${ref.id})${ref.prop ? ` in ${ref.prop}` : ''} points to #${ref.id}, which is not defined, so that part is not drawn as planned: define it in <defs> or fix the name.`,
      ));
    } else {
      brokenRefs.push(clampCheck(
        `${ref.attr}="url(#${ref.id})" points to #${ref.id}, which is not defined, so that part is not drawn as planned: define it in <defs> or fix the name.`,
      ));
    }
    if (brokenRefs.length >= 4) break;
  }

  const duplicateIds = [];
  for (const [id, count] of idCounts) {
    if (count < 2) continue;
    duplicateIds.push(clampCheck(
      `Duplicate id "${id}" appears ${count} times in the SVG: give each element a unique id so references resolve reliably.`,
    ));
    if (duplicateIds.length >= 3) break;
  }

  return { brokenRefs, duplicateIds };
}

/**
 * Return up to 4 broken-reference problems and up to 3 duplicate-id problems from an SVG string.
 */
export function svgRefProblems(svgString, opts = {}) {
  const { brokenRefs, duplicateIds } = analyzeSvgRefs(svgString, opts);
  return [...brokenRefs, ...duplicateIds];
}

function fmtDim(n) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function closestAspectLabel(aspect) {
  let best = null;
  let bestErr = Infinity;
  for (const [label, target] of COMMON_ASPECTS) {
    const err = Math.abs(aspect - target) / target;
    if (err <= 0.02 && err < bestErr) {
      best = label;
      bestErr = err;
    }
  }
  return best;
}

/**
 * Compare SVG viewBox aspect ratio against rendered output dimensions; report mismatch > 2%.
 */
export function aspectProblem(vbWidth, vbHeight, outWidth, outHeight) {
  const vw = Number(vbWidth);
  const vh = Number(vbHeight);
  const ow = Number(outWidth);
  const oh = Number(outHeight);
  if (![vw, vh, ow, oh].every((n) => Number.isFinite(n) && n > 0)) return null;

  const vbAspect = vw / vh;
  const outAspect = ow / oh;
  const diff = Math.abs(vbAspect - outAspect) / Math.max(vbAspect, outAspect);
  if (diff <= 0.02) return null;

  const vbRatio = closestAspectLabel(vbAspect);
  const outRatio = closestAspectLabel(outAspect);
  const vbDesc = `${fmtDim(vw)}×${fmtDim(vh)}${vbRatio ? ` (${vbRatio})` : ''}`;
  const outDesc = `${fmtDim(ow)}×${fmtDim(oh)}${outRatio ? ` (${outRatio})` : ''}`;
  const where = vbAspect < outAspect ? 'at the sides' : 'at the top and bottom';

  return clampCheck(
    `The viewBox is ${vbDesc} but the picture is ${outDesc}, so the drawing is shrunk to fit with empty bands ${where}: make the viewBox 0 0 ${fmtDim(ow)} ${fmtDim(oh)} and lay it out for that shape.`,
  );
}

/**
 * Sample an image on a ~128x128 grid and return colour, transparency, and luminance statistics.
 */
export function pixelStats(img) {
  const width = Number(img?.width ?? img?.w ?? 0);
  const height = Number(img?.height ?? img?.h ?? 0);
  const data = img?.data;
  if (!(width > 0 && height > 0) || !data || data.length === 0) {
    return {
      dominantColor: null,
      dominantShare: 0,
      transparentShare: 1,
      meanLuminance: 0,
      lumaStd: 0,
      distinctColors: 0,
    };
  }

  const channels = img.channels ?? (
    data.length === width * height * 4 ? 4
      : data.length === width * height * 3 ? 3
        : data.length === width * height ? 1
          : 4
  );
  if (data.length < width * height * channels) {
    return {
      dominantColor: null,
      dominantShare: 0,
      transparentShare: 1,
      meanLuminance: 0,
      lumaStd: 0,
      distinctColors: 0,
    };
  }

  const cols = Math.min(width, 128);
  const rows = Math.min(height, 128);
  const total = cols * rows;

  const counts = new Int32Array(4096);
  const sumR = new Int32Array(4096);
  const sumG = new Int32Array(4096);
  const sumB = new Int32Array(4096);

  let transparentCount = 0;
  let visibleCount = 0;
  let lumSum = 0;
  let lumSqSum = 0;

  for (let gy = 0; gy < rows; gy++) {
    const y = Math.min(height - 1, Math.floor(((gy + 0.5) * height) / rows));
    const rowOff = y * width;
    for (let gx = 0; gx < cols; gx++) {
      const x = Math.min(width - 1, Math.floor(((gx + 0.5) * width) / cols));
      const idx = (rowOff + x) * channels;
      let r;
      let g;
      let b;
      let a = 255;
      if (channels === 4) {
        r = data[idx];
        g = data[idx + 1];
        b = data[idx + 2];
        a = data[idx + 3];
      } else if (channels === 3) {
        r = data[idx];
        g = data[idx + 1];
        b = data[idx + 2];
      } else {
        r = g = b = data[idx];
      }

      if (a < 8) {
        transparentCount++;
        continue;
      }

      visibleCount++;
      const bin = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      counts[bin]++;
      sumR[bin] += r;
      sumG[bin] += g;
      sumB[bin] += b;

      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      lumSum += lum;
      lumSqSum += lum * lum;
    }
  }

  let distinctColors = 0;
  let bestBin = -1;
  let bestCount = 0;
  for (let i = 0; i < 4096; i++) {
    const c = counts[i];
    if (c === 0) continue;
    distinctColors++;
    if (c > bestCount) {
      bestCount = c;
      bestBin = i;
    }
  }

  let dominantColor = null;
  if (bestBin >= 0 && bestCount > 0) {
    const hex = (n) => Math.round(n / bestCount).toString(16).padStart(2, '0');
    dominantColor = `#${hex(sumR[bestBin])}${hex(sumG[bestBin])}${hex(sumB[bestBin])}`;
  }

  const meanLuminance = visibleCount > 0 ? lumSum / visibleCount : 0;
  const variance = visibleCount > 0 ? Math.max(0, lumSqSum / visibleCount - meanLuminance * meanLuminance) : 0;

  return {
    dominantColor,
    dominantShare: bestCount / total,
    transparentShare: transparentCount / total,
    meanLuminance,
    lumaStd: Math.sqrt(variance),
    distinctColors,
  };
}

function emptyImageMessage(kind) {
  if (kind === '3d') {
    return clampCheck(
      'The 3D picture came out empty (fully transparent): nothing is in front of the camera. Call info.kit.studio() and frame your object with info.kit.frame(object).',
    );
  }
  if (kind === 'html') {
    return clampCheck(
      'The picture came out empty (fully transparent): nothing was drawn where it shows. Check elements have size, colour/background, and fit the viewport, or switch method: html -> svg.',
    );
  }
  return clampCheck(
    'The picture came out empty (fully transparent): nothing was drawn where it shows. Check the shapes are inside the viewBox and have a fill, or switch method: svg -> html with CSS.',
  );
}

function flatImageMessage(stats, kind) {
  const pct = Math.round(stats.dominantShare * 100);
  const col = stats.dominantColor || '#000000';
  if (kind === '3d') {
    return clampCheck(
      `The 3D picture is almost one flat colour (${col}, ${pct}% of it): the subject may be missing or outside the camera view. Frame it with info.kit.frame(object) and check lights.`,
    );
  }
  const switchHint = kind === 'html' ? 'html -> svg' : 'svg -> html with CSS';
  return clampCheck(
    `The picture is almost one flat colour (${col}, ${pct}% of it): the drawing is missing or hidden (a shape drawn last over everything, a missing gradient id, everything outside the view). Fix it, or switch method: ${switchHint}.`,
  );
}

/**
 * Inspect pixel statistics for empty, flat-colour, or 3D exposure failures.
 */
export function imageProblems(stats, { kind = 'svg' } = {}) {
  if (!stats) return [];
  if (stats.transparentShare >= 0.99) {
    return [emptyImageMessage(kind)];
  }
  if (kind === '3d') {
    if (stats.meanLuminance < 0.05) {
      return [clampCheck(
        'The 3D picture is almost black: no light reaches what the camera sees. Call info.kit.studio() or add lights, and frame the object with info.kit.frame(object).',
      )];
    }
    if (stats.meanLuminance > 0.96) {
      return [clampCheck(
        'The 3D picture is blown out to white: the lights are too strong or the exposure too high. Lower light intensity or toneMappingExposure.',
      )];
    }
  }
  if (stats.dominantShare >= 0.985) {
    return [flatImageMessage(stats, kind)];
  }
  return [];
}

/**
 * Mean absolute RGBA difference (0..1) between two images sampled on a <=128x128 grid.
 */
export function frameDiff(imgA, imgB) {
  const wA = Number(imgA?.width ?? imgA?.w ?? 0);
  const hA = Number(imgA?.height ?? imgA?.h ?? 0);
  const wB = Number(imgB?.width ?? imgB?.w ?? 0);
  const hB = Number(imgB?.height ?? imgB?.h ?? 0);
  const dA = imgA?.data;
  const dB = imgB?.data;
  if (!(wA > 0 && hA > 0 && wB > 0 && hB > 0) || !dA || !dB) return 0;

  const chA = imgA.channels ?? (dA.length === wA * hA * 4 ? 4 : dA.length === wA * hA * 3 ? 3 : 4);
  const chB = imgB.channels ?? (dB.length === wB * hB * 4 ? 4 : dB.length === wB * hB * 3 ? 3 : 4);
  if (dA.length < wA * hA * chA || dB.length < wB * hB * chB) return 0;

  const cols = Math.min(Math.max(wA, wB), 128);
  const rows = Math.min(Math.max(hA, hB), 128);
  let sum = 0;

  for (let gy = 0; gy < rows; gy++) {
    const yA = Math.min(hA - 1, Math.floor(((gy + 0.5) * hA) / rows));
    const yB = Math.min(hB - 1, Math.floor(((gy + 0.5) * hB) / rows));
    for (let gx = 0; gx < cols; gx++) {
      const xA = Math.min(wA - 1, Math.floor(((gx + 0.5) * wA) / cols));
      const xB = Math.min(wB - 1, Math.floor(((gx + 0.5) * wB) / cols));
      const iA = (yA * wA + xA) * chA;
      const iB = (yB * wB + xB) * chB;
      const rA = dA[iA];
      const gA = chA >= 3 ? dA[iA + 1] : rA;
      const bA = chA >= 3 ? dA[iA + 2] : rA;
      const aA = chA === 4 ? dA[iA + 3] : 255;
      const rB = dB[iB];
      const gB = chB >= 3 ? dB[iB + 1] : rB;
      const bB = chB >= 3 ? dB[iB + 2] : rB;
      const aB = chB === 4 ? dB[iB + 3] : 255;
      sum += Math.abs(rA - rB) + Math.abs(gA - gB) + Math.abs(bA - bB) + Math.abs(aA - aB);
    }
  }

  return sum / (cols * rows * 4 * 255);
}

const isFlatOrEmpty = (st) => st.transparentShare >= 0.99 || st.dominantShare >= 0.985;

/**
 * Inspect sampled video frames for blank/flat output, missing motion, or ending on a flat frame.
 */
export function frameProblems(frames, { duration = 0, kind = '2d' } = {}) {
  if (!Array.isArray(frames) || frames.length === 0) return [];
  const stats = frames.map((f) => pixelStats(f));
  const out = [];

  if (stats.every(isFlatOrEmpty)) {
    if (stats.every((s) => s.transparentShare >= 0.99)) {
      if (kind === '3d') {
        out.push(clampCheck(
          'Every frame came out empty (fully transparent): nothing is in front of the camera. Call info.kit.studio() and frame your object with info.kit.frame(object).',
        ));
      } else {
        out.push(clampCheck(
          'Every frame came out empty (fully transparent): nothing is being drawn where it shows. Check your drawing stays inside the canvas and uses visible fills.',
        ));
      }
    } else if (kind === '3d' && stats.every((s) => s.meanLuminance < 0.05)) {
      out.push(clampCheck(
        'Every frame of the 3D video is almost black: no light reaches what the camera sees. Call info.kit.studio() or add lights, and frame the object with info.kit.frame(object).',
      ));
    } else {
      const col = stats[0].dominantColor || '#000000';
      const causes = kind === '3d'
        ? 'setup/update drew nothing in view, no lights reach the subject, or an opaque layer covers the scene'
        : kind === 'html'
          ? 'elements have no visible size or colour, are outside the viewport, or a solid layer covers everything'
          : 'draw() threw or returned early, everything is drawn outside the canvas, or a fill covers everything at the end';
      out.push(clampCheck(
        `Every frame is (almost) one flat colour (${col}): nothing is being drawn (${causes}).`,
      ));
    }
    return out;
  }

  if (duration > 1 && frames.length >= 2) {
    let maxDiff = 0;
    for (let i = 1; i < frames.length; i++) {
      const d = frameDiff(frames[i - 1], frames[i]);
      if (d > maxDiff) maxDiff = d;
    }
    if (maxDiff < 0.005) {
      out.push(clampCheck(
        kind === '3d'
          ? 'Nothing moves: the checked frames all look the same. Drive the motion from t in update(t, info).'
          : 'Nothing moves: the checked frames all look the same. Drive the motion from t in draw(ctx, t, info), or use CSS animations that start at 0 s.',
      ));
    }
  }

  if (frames.length >= 2 && !isFlatOrEmpty(stats[0]) && isFlatOrEmpty(stats[stats.length - 1])) {
    out.push(clampCheck(
      'The video ends on an empty frame: hold the last shot instead of clearing it.',
    ));
  }

  return out;
}

/**
 * Format missing font findings, appending locally available candidate fonts within 300 chars.
 */
export function formatFontProblems(missingFonts = [], availableFonts = []) {
  const out = [];
  const seen = new Set();
  for (const raw of missingFonts) {
    const font = String(raw || '').trim();
    if (!font || seen.has(font.toLowerCase())) continue;
    seen.add(font.toLowerCase());

    const head = `Font "${font}" is not on this PC, so another font was used.`;
    if (!availableFonts.length) {
      out.push(clampCheck(`${head} Use a generic family like sans-serif, serif, or monospace.`));
      continue;
    }
    let msg = `${head} Fonts that are here: `;
    let added = 0;
    let truncated = false;
    for (const cand of availableFonts) {
      const sep = added === 0 ? '' : ', ';
      if (msg.length + sep.length + cand.length + 3 > MAX_CHECK_LEN) {
        truncated = true;
        break;
      }
      msg += `${sep}${cand}`;
      added++;
    }
    if (truncated && msg.length + 3 <= MAX_CHECK_LEN) msg += ', …';
    out.push(clampCheck(msg));
    if (out.length >= 2) break;
  }
  return out;
}

/**
 * Turn SVG DOM findings from the render page into plain-English check strings.
 */
export function formatSvgDomProblems(dom, { width, height } = {}) {
  if (!dom || typeof dom !== 'object') return { structural: [], layout: [] };
  const structural = [];
  const layout = [];

  if (!dom.hasSvg) {
    structural.push(clampCheck(
      `No <svg> element found in the document: wrap the drawing in <svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">...</svg>.`,
    ));
  }
  if (dom.parserError) {
    structural.push(clampCheck(
      `SVG XML is not well-formed (${dom.parserError}): fix the markup syntax (close tags, quote attributes, escape & as &amp;).`,
    ));
  }

  for (const url of (dom.externalImages || []).slice(0, 2)) {
    layout.push(clampCheck(
      `Image "${shortUrl(url)}" points to the internet, which is blocked here (the renderer is offline): draw it with shapes instead.`,
    ));
  }

  if (dom.viewBox && !/\b(none|slice)\b/i.test(dom.preserveAspectRatio || '')) {
    const ap = aspectProblem(dom.viewBox.width, dom.viewBox.height, width, height);
    if (ap) layout.push(ap);
  }

  for (const t of (dom.cutOffTexts || []).slice(0, 3)) {
    const edges = Array.isArray(t.edges) && t.edges.length ? t.edges : ['right'];
    const plural = edges.length > 1 ? 's' : '';
    layout.push(clampCheck(
      `Text "${shortText(t.text)}" runs past the ${edges.join(' and ')} edge${plural} and is cut off: move it in, make it smaller, or shorten it.`,
    ));
  }

  layout.push(...formatFontProblems(dom.missingFonts, dom.availableFonts));
  return { structural, layout };
}

/**
 * Turn HTML DOM findings from the render page into plain-English check strings.
 */
export function formatHtmlDomProblems(dom, { width, height } = {}) {
  if (!dom || typeof dom !== 'object') return { broken: [], layout: [] };
  const broken = [];
  const layout = [];

  for (const src of (dom.failedImages || []).slice(0, 3)) {
    if (/^https?:\/\//i.test(src)) {
      broken.push(clampCheck(
        `Image "${shortUrl(src)}" could not load from the internet (the renderer is offline): pass a local file in assets or draw it inline.`,
      ));
    } else {
      broken.push(clampCheck(
        `Image "${shortUrl(src)}" failed to load (not found or unreadable): check the src path or pass the file in assets.`,
      ));
    }
  }

  const dx = Math.round((dom.scrollWidth || 0) - width);
  const dy = Math.round((dom.scrollHeight || 0) - height);
  if (dx > 2 || dy > 2) {
    const parts = [];
    if (dx > 2) parts.push(`${dx} px wide`);
    if (dy > 2) parts.push(`${dy} px tall`);
    layout.push(clampCheck(
      `The HTML page overflows the ${width}×${height} px picture by ${parts.join(' and ')}: fit the layout (100vw/100vh, smaller text) or make width/height bigger.`,
    ));
  }

  for (const t of (dom.cutOffTexts || []).slice(0, 3)) {
    const edges = Array.isArray(t.edges) && t.edges.length ? t.edges : ['right'];
    const plural = edges.length > 1 ? 's' : '';
    layout.push(clampCheck(
      `Text "${shortText(t.text)}" runs past the ${edges.join(' and ')} edge${plural} and is cut off: move it in, make it smaller, or shorten it.`,
    ));
  }

  layout.push(...formatFontProblems(dom.missingFonts, dom.availableFonts));
  return { broken, layout };
}
