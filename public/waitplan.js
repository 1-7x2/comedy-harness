// Wait plans: how long a model should sleep while something finishes (sleep_timer, lib/sleeper.js). Pure: no
// browser or Node APIs, time is passed in, so the page, the server and the tests all read the same numbers.
//
// - readProgress reads a program's progress from the newest lines of its output ("45%", "[12/80]", "3 of 12",
//   "step 4/9", test counters, download bars). Dates, versions, aspect ratios, paths and "100% coverage" style
//   text are not progress.
// - createWaitPlan turns samples into the next timer: the usual duration of the same command from history first,
//   then a weighted fit of the recent progress (recent speed weighs more than the start, so a slow start does not
//   drag the estimate), and half the time already passed when there are no progress numbers. Always 5 s to 30 min.

const MIN_MS = 5000;
const MAX_MS = 30 * 60 * 1000;
const clampMs = (ms) => Math.min(MAX_MS, Math.max(MIN_MS, Math.round(ms)));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// "12m", "45s", "1m 30s", "1h 5m": what the timer chip and the CLI line show.
export function waitLabel(ms) {
  const n = Number(ms);
  const s = Number.isFinite(n) ? Math.max(0, Math.round(n / 1000)) : 0;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h) return m ? `${h}h ${m}m` : `${h}h`;
  if (m) return sec ? `${m}m ${sec}s` : `${m}m`;
  return `${sec}s`;
}

// Words that make a percent something other than progress: "100% coverage", "50% off", "100% cotton", "80% juice".
const PCT_TRAP_AFTER = /^(?:coverage|cotton|sure|certain|organic|juice|beef|chocolate|pure|natural|recycled|wool|leather|silk|linen|polyester|cashmere|satisfaction|guaranteed|off|discount|whole|arabica|robusta|cocoa|cacao|milk|agave|whey|protein|isolate|concentrate|viscose|elastane|spandex|nylon|acrylic|rayon|hemp|bamboo|soy|corn|pork|chicken|lamb|turkey|duck|fish|salmon|tuna|crab|shrimp|lobster|proof|lean|fat|free|range|grass|fed|cage|wild|caught|fresh|frozen|dried|raw|cooked|smoked|cured|salted|unsalted|sweetened|unsweetened|flavored|unflavored|alcohol|vol|volume|weight|mass|purity|concentration)\b/i;
// A percent right after one of these is a metric, not progress: "CPU 45%", "battery 80%", "accuracy 95%".
const PCT_TRAP_BEFORE = /\b(?:cpu|memory|ram|disk|usage|load|battery|humidity|accuracy|confidence|probability|chance|coverage|purity|alcohol|vol|volume|weight|mass|lean|fat|sugar|carb|fiber|protein|concentration|grade|score|rating|efficiency|yield|saturation|utilization|occupancy)\s*$/i;
// A fraction with one of these nearby is a counter ("step 4/9", "file 3/4"), not a date or an aspect ratio.
const FRACTION_CONTEXT = /\b(?:step|task|file|test|item|page|chapter|part|job|run|pass|round|wave|batch|chunk|piece|unit|entry|record|row|line|of|download(?:ing|ed)?|upload(?:ing|ed)?|process(?:ing|ed)?|compil(?:ing|ed)|build(?:ing|ed)?|install(?:ing|ed)?|copy(?:ing|ed)?|mov(?:ing|ed)|delet(?:ing|ed)|scan(?:ning|ned)?|pars(?:ing|ed)|render(?:ing|ed)?|export(?:ing|ed)?|import(?:ing|ed)?|convert(?:ing|ed)?|encod(?:ing|ed)|decod(?:ing|ed)|compress(?:ing|ed)?|extract(?:ing|ed)?|done|complete|completed|progress|checked|fetched|written|read|sent|received|processed|handled|resolved|merged|indexed|trained|validated|verified|migrated|synced|uploaded|generated|created|updated|deleted|skipped|failed|passed)\b/i;
const ASPECT = new Set(['16/9', '9/16', '4/3', '3/4', '3/2', '2/3', '21/9', '9/21', '16/10', '10/16', '5/4', '4/5', '1/1', '2/1', '1/2', '5/3', '3/5', '21/10', '32/9', '9/32', '1/3', '3/1', '2/5', '5/2', '7/5', '5/7', '8/5', '5/8', '10/7', '7/10', '11/8', '8/11', '12/5', '5/12', '13/8', '8/13', '14/9', '9/14', '15/8', '8/15', '17/10', '10/17', '18/11', '11/18', '19/10', '10/19', '20/11', '11/20']);
const SIZE_UNIT = { k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };

// The newest believable progress in a program's output, or null. Scans the last lines (progress prints at the end);
// a newer line that is only a trap does not hide an older real counter.
export function readProgress(text) {
  const clean = String(text || '').replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '');
  const lines = clean.split(/\r?\n/).map((l) => l.slice(l.lastIndexOf('\r') + 1)).filter((l) => l.trim()).slice(-50);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const hit = lineProgress(line, clean);
    if (hit) return hit;
  }
  return null;
}

function lineProgress(line, whole) {
  // A download bar with sizes: "12.3M/80.0M", "4.5 MiB of 12 MiB". A unit (or "B") on either side marks it as sizes;
  // without one it is a plain fraction, handled below.
  const sizes = /(\d+(?:\.\d+)?)\s*([kmgt])?i?b?\s*(?:\/|of)\s*(\d+(?:\.\d+)?)\s*([kmgt])?i?b?\b/i.exec(line);
  if (sizes && (sizes[2] || sizes[4] || /b/i.test(sizes[0]))) {
    const done = Number(sizes[1]) * (SIZE_UNIT[(sizes[2] || '').toLowerCase()] || 1);
    const total = Number(sizes[3]) * (SIZE_UNIT[(sizes[4] || '').toLowerCase()] || 1);
    if (total > 0 && done <= total) return { pct: (done / total) * 100, done, total, from: sizes[0].trim() };
  }
  // A percent: "45%", "Progress: 45.2%", "[=====>    ] 45%". Not "100% coverage", "50% off", "CPU 45%".
  const pct = /(\d{1,3}(?:\.\d+)?)\s*%/g;
  let m; let lastPct = null;
  while ((m = pct.exec(line))) {
    const v = Number(m[1]);
    if (!(v >= 0 && v <= 100)) continue;
    const before = line.slice(0, m.index);
    const after = line.slice(m.index + m[0].length).replace(/^[\s:.,)\]]+/, '');
    if (/[A-Za-z0-9_]$/.test(before)) continue; // part of a word or version ("v45%", "x45%")
    if (PCT_TRAP_AFTER.test(after)) continue;
    if (PCT_TRAP_BEFORE.test(before)) continue;
    if (/\bcoverage\b/i.test(line)) continue; // "100% test coverage", "coverage: 100%"
    lastPct = { pct: v, done: null, total: null, from: m[0].trim() };
  }
  if (lastPct) return lastPct;
  // A counter: "[12/80]", "(12/80)", "12/80", "3 of 12", "step 4/9". Not a date (12/15), a version, an aspect
  // ratio (16/9), or a path (src/2/3). "of" is always explicit; a bare slash needs a big total or a progress word.
  const frac = /\b(\d{1,7})\s*(\/|of)\s*(\d{1,7})\b/g;
  let lastFrac = null;
  while ((m = frac.exec(line))) {
    const done = Number(m[1]), total = Number(m[3]);
    if (!(total > 0) || done > total) continue;
    const before = line.slice(0, m.index);
    const after = line.slice(m.index + m[0].length);
    if (/[\/\\]$/.test(before) || /^[\/\\]/.test(after) || /^[A-Za-z0-9_]/.test(after)) continue; // a path or a word
    if (/[A-Za-z0-9_]$/.test(before) && !/\b(?:step|task|file|test|item|page|chapter|part|job|run|pass|round|wave|batch|chunk|piece|unit|entry|record|row|line)\s*$/i.test(before)) continue;
    const of = m[2].toLowerCase() === 'of';
    const context = FRACTION_CONTEXT.test(before.slice(-24)) || FRACTION_CONTEXT.test(after.slice(0, 24));
    if (!of && !context) {
      if (ASPECT.has(`${done}/${total}`)) continue;
      if (total < 20) continue; // dates (12/15), small ratios (4/3): a bare counter needs a believable total
    }
    lastFrac = { pct: (done / total) * 100, done, total, from: m[0].trim() };
  }
  if (lastFrac) return lastFrac;
  // Test runners: "12 passing", "Tests: 5 passed, 2 failed, 20 total", "# pass 12" with "# tests 80", TAP "ok 12"
  // with the plan "1..80", pytest "collected 80 items". The total may sit on another line of the same output.
  const passed = /(\d+)\s+(?:passed|passing)\b/i.exec(line) || /^ok\s+(\d+)/i.exec(line) || /#\s*pass\s+(\d+)/i.exec(line);
  if (passed) {
    const failed = /(\d+)\s+(?:failed|failing)\b/i.exec(line);
    const done = Number(passed[1]) + (failed ? Number(failed[1]) : 0);
    const totalM = /(\d+)\s+(?:total|tests?|items?|specs?|examples?)\b/i.exec(line) || /\b(?:total|tests?|items?)\s*[:=]\s*(\d+)/i.exec(line)
      || /(?:^|\s)1\.\.(\d+)/.exec(whole) || /#\s*tests\s+(\d+)/i.exec(whole) || /collected\s+(\d+)\s+items?/i.exec(whole);
    const total = totalM ? Number(totalM[1]) : null;
    if (total != null && total > 0 && done <= total) return { pct: (done / total) * 100, done, total, from: line.trim().slice(0, 80) };
    return { pct: null, done, total: null, from: line.trim().slice(0, 80) };
  }
  return null;
}

// A plan for one chat + task, kept across several sleeps. startedAt: when the task began (epoch ms). history: how
// long the same command took before (ms, newest last). guessMs: the model's own guess for this run.
export function createWaitPlan({ startedAt, history = [], guessMs = 0 } = {}) {
  const t0 = Number(startedAt) || 0;
  const runs = (Array.isArray(history) ? history : []).map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const guess = Number(guessMs) > 0 ? Number(guessMs) : 0;
  const firstMs = runs.length ? median(runs) : guess || 60000;
  const firstBasis = runs.length ? 'history' : guess ? 'guess' : 'default';
  const samples = []; // { at, until, pct } with pct 0..1: when each number first showed, and was last seen
  let phaseAt = t0; // when the progress being followed began (a second bar that starts at 0 is a new phase)
  const growGaps = []; // ms between output growths, to tell a quiet spell from a stuck one
  let lastBytes = -1, lastGrowAt = 0, calls = 0;

  // pct is 0..100 (readProgress's scale); done/total is the counter behind it. bytes: the output's length, so the
  // plan sees output growing even when the program prints no numbers.
  function sample({ at, pct, done, total, bytes } = {}) {
    const t = Number(at) || 0;
    let p = null;
    if (pct != null && Number.isFinite(Number(pct))) p = Math.min(1, Math.max(0, Number(pct) / 100));
    else if (done != null && Number(total) > 0) p = Math.min(1, Math.max(0, Number(done) / Number(total)));
    // Only a new number is a sample. The sleeper looks every second: kept as they come, a job at 1% a minute would be
    // sixty times the same number and look like it stands still.
    const prev = samples[samples.length - 1];
    if (p != null && prev && p === prev.pct) prev.until = t;
    else if (p != null) {
      if (prev && p < prev.pct - 0.05) { samples.length = 0; phaseAt = t; }
      samples.push({ at: t, until: t, pct: p });
      if (samples.length > 120) for (let i = 58; i > 0; i -= 2) samples.splice(i, 1); // the older half, thinned
    }
    const b = Number(bytes);
    if (Number.isFinite(b) && b >= 0) {
      if (b > lastBytes) {
        if (lastGrowAt && t > lastGrowAt) { growGaps.push(t - lastGrowAt); if (growGaps.length > 20) growGaps.shift(); }
        lastGrowAt = t;
      }
      lastBytes = b;
    }
  }

  function next(at) {
    const t = Number(at) || 0;
    const elapsed = Math.max(0, t - t0);
    calls++;
    const last = samples[samples.length - 1] || null;
    const usual = runs.length && elapsed < firstMs; // the same command's usual duration still says something
    // How long the last number has been standing, against how long one usually stands.
    const gaps = samples.slice(1).map((s, i) => s.at - samples[i].at).filter((g) => g > 0);
    const gap = gaps.length ? median(gaps) : last ? Math.max(1000, last.at - phaseAt) : 0;
    const stands = last ? t - last.at : 0;
    // Progress numbers: a weighted fit of pct over time, recent samples weighing more (half-life half the span),
    // so a slow start does not drag the estimate and a fast finish shortens the next timer.
    if (last && last.pct < 1 && stands <= gap * (gaps.length ? 10 : 1) + 1000) {
      let speed = 0, pctNow = last.pct, confidence = 'low';
      // A slow start (flat at the bottom, then moving) is not the pace: fit from where progress began, keeping the
      // last flat point as the segment's start. Recent samples still weigh more, so a slowdown shortens nothing.
      const all = samples.filter((s) => s.at <= t);
      const minPct = Math.min(...all.map((s) => s.pct));
      const start = all.findIndex((s) => s.pct > minPct);
      let pts = start > 0 ? all.slice(start) : all;
      if (pts.length < 2 && start > 0) pts = [{ at: all[start - 1].until, pct: all[start - 1].pct }, ...pts];
      const step = pts.length >= 2 ? median(pts.slice(1).map((s, i) => Math.abs(s.pct - pts[i].pct))) : 0;
      if (pts.length >= 2 && stands > gap * 3) pts = [...pts, { at: t, pct: last.pct }]; // slower than it was
      if (pts.length >= 2) {
        const span = Math.max(1, pts[pts.length - 1].at - pts[0].at);
        const half = Math.max(1000, span / 2);
        let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (const s of pts) {
          const w = 2 ** ((s.at - pts[0].at) / half);
          const x = (s.at - pts[0].at) / 1000;
          sw += w; sx += w * x; sy += w * s.pct; sxx += w * x * x; sxy += w * x * s.pct;
        }
        const den = sw * sxx - sx * sx;
        const slope = den > 0 ? (sw * sxy - sx * sy) / den : 0; // pct per second
        const intercept = sw > 0 ? (sy - slope * sx) / sw : last.pct;
        if (slope > 1e-9) {
          speed = slope;
          // (Between two numbers it is somewhere on the way to the next one, never past it.)
          pctNow = Math.min(1, last.pct + step, Math.max(last.pct, intercept + slope * ((t - pts[0].at) / 1000)));
          // How straight the fit is: a steady pace earns trust, a jagged one does not.
          let ssRes = 0, ssTot = 0; const mean = sy / sw;
          for (const s of pts) {
            const w = 2 ** ((s.at - pts[0].at) / half);
            const pred = intercept + slope * ((s.at - pts[0].at) / 1000);
            ssRes += w * (s.pct - pred) ** 2; ssTot += w * (s.pct - mean) ** 2;
          }
          const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
          confidence = pts.length >= 4 && r2 > 0.9 ? 'high' : pts.length >= 2 ? 'medium' : 'low';
        }
      } else {
        // One sample: the average pace since the start is all there is.
        const dt = Math.max(1, t - phaseAt) / 1000;
        speed = last.pct / dt;
      }
      // A first number or two against several finished runs of the same command: the runs know better.
      if (speed > 1e-9 && !(usual && confidence === 'low')) {
        const remainingMs = ((1 - pctNow) / speed) * 1000;
        return { ms: clampMs(remainingMs * 1.1), remainingMs: Math.max(0, Math.round(remainingMs)), confidence, basis: 'progress', stuck: false, why: `${Math.round(pctNow * 100)}% at ${(speed * 60 * 100).toFixed(1)}%/min` };
      }
      // Numbers but no movement: fall through to the growth rule below.
    }
    if (last && last.pct >= 1) return { ms: MIN_MS, remainingMs: 0, confidence: 'high', basis: 'progress', stuck: false, why: 'progress says 100%' };
    // The first wait: the usual duration of this command minus what already passed, else the model's guess, else 60 s.
    if (usual || (calls === 1 && firstBasis !== 'history') || (!samples.length && lastGrowAt === 0 && elapsed < firstMs)) {
      const remainingMs = Math.max(0, firstMs - elapsed);
      const why = firstBasis === 'history' ? `median of ${runs.length} past run${runs.length === 1 ? '' : 's'} (${waitLabel(firstMs)})` : firstBasis === 'guess' ? 'your guess' : 'no history or progress yet: first wait';
      return { ms: clampMs(remainingMs || firstMs), remainingMs: firstBasis === 'history' ? Math.round(remainingMs) : null, confidence: runs.length >= 3 ? 'medium' : 'low', basis: firstBasis, stuck: false, why };
    }
    // No progress numbers (or stalled ones): wait half the time already passed, so the waits grow with the job
    // instead of doubling without end. Output that stopped growing for much longer than its usual gaps may be stuck.
    const silent = lastGrowAt ? t - lastGrowAt : 0;
    const stuck = growGaps.length >= 2 && silent > Math.max(20000, 4 * median(growGaps));
    const ms = clampMs(elapsed * 0.5);
    return { ms, remainingMs: null, confidence: 'low', basis: 'growth', stuck, why: `no progress numbers: half the time passed (${waitLabel(elapsed)})${stuck ? '; output stopped, it may be stuck' : ''}` };
  }

  return { sample, next };
}