// The chat list by date: Today, Yesterday, the last 7 and 30 days, then one group for each month ("November",
// "December 2025"). items: chats with updated, in the order they are listed. Pure.
export function byDate(items, { now = Date.now(), T = (x) => x, lang = 'en' } = {}) {
  const today = new Date(now); today.setHours(0, 0, 0, 0); const year = today.getFullYear();
  const back = (days) => { const d = new Date(today); d.setDate(d.getDate() - days); return +d; }; // (a day is 23 or 25 hours when the clocks change)
  const near = [['Today', +today], ['Yesterday', back(1)], ['Previous 7 Days', back(7)], ['Previous 30 Days', back(30)]];
  const groups = new Map(near.map(([label, from]) => [label, { label: T(label), from, items: [] }])); const months = new Map();
  for (const s of items) {
    const ts = Number.isFinite(Number(s.updated)) ? Number(s.updated) : 0;
    const hit = near.find(([, from]) => ts >= from); if (hit) { groups.get(hit[0]).items.push(s); continue; }
    const d = new Date(ts); const key = d.getFullYear() * 12 + d.getMonth();
    if (!months.has(key)) { const name = d.toLocaleDateString(lang, { month: 'long', ...(d.getFullYear() === year ? {} : { year: 'numeric' }) }); months.set(key, { label: name.charAt(0).toLocaleUpperCase(lang) + name.slice(1), month: true, items: [] }); }
    months.get(key).items.push(s);
  }
  return [...groups.values(), ...[...months.entries()].sort((a, b) => b[0] - a[0]).map(([, g]) => g)].filter((g) => g.items.length);
}
