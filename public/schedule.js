// Automation schedules, for the page and the server alike: every N minutes, daily at a time, once at a date and time,
// or a cron expression (5 fields: minute hour day-of-month month day-of-week; *, lists 1,15, ranges 1-5, steps */15
// or 9-17/2, and JAN-DEC / SUN-SAT names; 0 and 7 are both Sunday; when both day fields are set, either one matches,
// as in standard cron). Times are this computer's local time.

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const FIELDS = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

function field(text, i) {
  const [lo, hi] = FIELDS[i];
  const names = i === 3 ? MONTHS : i === 4 ? DAYS : null;
  const num = (s) => {
    const u = s.toUpperCase();
    if (names && names.includes(u)) return names.indexOf(u) + (i === 3 ? 1 : 0);
    if (!/^\d+$/.test(s)) throw new Error(`"${s}" is not a number`);
    return Number(s);
  };
  const set = new Set();
  for (const part of String(text).split(',')) {
    const [range, stepText] = part.split('/');
    const step = stepText === undefined ? 1 : Number(stepText);
    if (!Number.isInteger(step) || step < 1) throw new Error(`bad step in "${part}"`);
    let a; let b;
    if (range === '*') { a = lo; b = hi; } else if (range.includes('-')) { [a, b] = range.split('-').map(num); } else { a = num(range); b = stepText === undefined ? a : hi; }
    if (a < lo || b > hi || a > b) throw new Error(`"${part}" is out of range (${lo}-${hi})`);
    for (let v = a; v <= b; v += step) set.add(i === 4 && v === 7 ? 0 : v);
  }
  return set;
}
// "*/15 9-17 * * MON-FRI" -> matcher, or throws with a plain reason.
export function parseCron(expr) {
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('A cron schedule has 5 parts: minute hour day month weekday (like "0 9 * * MON-FRI").');
  const [min, hour, dom, mon, dow] = parts.map((p, i) => field(p, i));
  return { min, hour, dom, mon, dow, anyDom: parts[2] === '*', anyDow: parts[4] === '*' };
}
const dayMatches = (c, d) => {
  const domOk = c.dom.has(d.getDate()); const dowOk = c.dow.has(d.getDay());
  if (c.anyDom && c.anyDow) return true;
  if (c.anyDom) return dowOk;
  if (c.anyDow) return domOk;
  return domOk || dowOk;
};
// The first minute after `from` the expression matches (within about 4 years), or null.
export function nextCron(expr, from = Date.now()) {
  const c = parseCron(expr);
  const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  for (let days = 0; days < 1500; days++) {
    if (c.mon.has(d.getMonth() + 1) && dayMatches(c, d)) {
      for (let h = d.getHours(); h < 24; h++) {
        if (!c.hour.has(h)) continue;
        for (let m = h === d.getHours() ? d.getMinutes() : 0; m < 60; m++) if (c.min.has(m)) { const t = new Date(d); t.setHours(h, m, 0, 0); return +t; }
      }
    }
    d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0);
  }
  return null;
}
export const cronProblem = (expr) => { try { parseCron(expr); return ''; } catch (e) { return e.message; } };

// When an automation runs next (ms), or null (a one-time run that already ran, or a broken cron).
export function nextRun(a, now = Date.now()) {
  const base = a.lastRun || a.created || now;
  if (a.every === 'cron') { try { return nextCron(a.cron, base); } catch { return null; } }
  if (a.every === 'once') { const t = Date.parse(a.at || ''); return Number.isFinite(t) && !(a.lastRun && a.lastRun >= t) ? t : null; }
  if (a.every === 'daily') {
    const [h, m] = String(a.time || '09:00').split(':').map(Number);
    const d = new Date(base); d.setHours(h || 0, m || 0, 0, 0);
    if (+d <= base) d.setDate(d.getDate() + 1);
    return +d;
  }
  return base + (Number(a.every) || 60) * 60000;
}
