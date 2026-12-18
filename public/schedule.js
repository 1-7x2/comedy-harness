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

// Days of the week at a time, as the cron line that says the same ("0 9 * * 1,3"), and back: { days, time }, or null when
// the line says more than that. Days: 0 Sunday … 6 Saturday.
export const weeklyCron = (days, time = '09:00') => { const [h, m] = String(time || '09:00').split(':').map(Number); return `${m || 0} ${h || 0} * * ${[...new Set(days)].sort((a, b) => a - b).join(',')}`; };
const clock = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
export function weeklyOf(expr) {
  let c; try { c = parseCron(expr); } catch { return null; }
  if (c.min.size !== 1 || c.hour.size !== 1 || !c.anyDom || c.mon.size !== 12 || c.anyDow) return null;
  return { days: [...c.dow].sort((a, b) => a - b), time: clock([...c.hour][0], [...c.min][0]) };
}
// What a cron line says, for a sentence: { kind: 'weekly', days, time } | 'daily', time | 'monthly', dates, time |
// 'minutes', n | 'hours', n, at; null for one that needs the line itself.
export function cronMeaning(expr) {
  let c; try { c = parseCron(expr); } catch { return null; }
  if (c.mon.size !== 12) return null;
  const every = (set, size) => { const v = [...set].sort((a, b) => a - b); const n = v.length > 1 ? v[1] - v[0] : 0; return n && size % n === 0 && v[0] === 0 && v.length === size / n ? n : 0; };
  if (c.min.size === 1 && c.hour.size === 1) {
    const time = clock([...c.hour][0], [...c.min][0]);
    if (c.anyDom && c.anyDow) return { kind: 'daily', time };
    if (c.anyDom) return { kind: 'weekly', days: [...c.dow].sort((a, b) => a - b), time };
    return c.anyDow ? { kind: 'monthly', dates: [...c.dom].sort((a, b) => a - b), time } : null;
  }
  if (!c.anyDom || !c.anyDow) return null;
  if (c.hour.size === 24) { const n = every(c.min, 60); return n ? { kind: 'minutes', n } : c.min.size === 1 ? { kind: 'hours', n: 1, at: [...c.min][0] } : null; }
  const n = c.min.size === 1 ? every(c.hour, 24) : 0;
  return n ? { kind: 'hours', n, at: [...c.min][0] } : null;
}

// How long a run may take, in minutes. 30 when nothing was picked.
export const TIME_LIMITS = [10, 30, 60, 120, 240, 480];
export const limitMinutes = (a) => { const n = Math.round(Number(a?.limitMin)); return Number.isFinite(n) && n > 0 ? Math.min(720, Math.max(1, n)) : 30; };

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
