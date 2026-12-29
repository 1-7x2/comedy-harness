// How old something is, as [number, unit]: minutes, hours, days and weeks, then calendar months (from 17 November to
// 17 December is one month, not four weeks) and years. The chat list ("1mo") and "1 month ago" both count with it.
export function monthsBetween(from, to) {
  const a = new Date(from); const b = new Date(to);
  const n = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  const part = (d) => d.getDate() * 86400000 + d.getHours() * 3600000 + d.getMinutes() * 60000 + d.getSeconds() * 1000 + d.getMilliseconds();
  return Math.max(0, part(b) < part(a) ? n - 1 : n);
}
export function ageOf(ts, now = Date.now()) {
  if (!Number.isFinite(Number(ts))) return [0, 'minute'];
  const m = Math.max(0, Math.floor((now - ts) / 60000));
  if (m < 60) return [m, 'minute'];
  if (m < 1440) return [Math.floor(m / 60), 'hour'];
  const d = Math.floor(m / 1440);
  if (d < 7) return [d, 'day'];
  const months = monthsBetween(ts, now);
  if (!months) return [Math.floor(d / 7), 'week'];
  return months < 12 ? [months, 'month'] : [Math.floor(months / 12), 'year'];
}
// The short form in English; other languages have their own (shortTime, public/i18n.js).
export const SHORT_UNIT = { minute: 'm', hour: 'h', day: 'd', week: 'w', month: 'mo', year: 'y' };
