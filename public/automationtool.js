// The AI's automations, for the app and the terminal alike: when one runs (schedule_task) in the words people use, and
// manage_automations to see, change, pause, run and delete them. text the user reads in the app comes from app.js.
import { cronMeaning, cronProblem, nextRun, weeklyCron } from './schedule.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const CHOICES = 'minutes (15, 30, 60, 360…), "hourly", "daily", "weekdays", "weekly" (with days, like "mon, thu"), "monthly", "once" (with at) or "cron" (with cron)';
export const EVERY_HELP = 'Minutes (15, 30, 60, 360), hourly, daily, weekdays, weekly (with days), monthly, once (with at), or cron (with cron)';
function dayList(text) {
  const out = []; const bad = [];
  for (const w of (Array.isArray(text) ? text : String(text ?? '').split(/[\s,;/&+]+|\band\b/i)).map((x) => String(x).trim().toLowerCase().replace(/s$/, '')).filter(Boolean)) { const i = /^[0-7]$/.test(w) ? Number(w) % 7 : w.length >= 2 ? DAYS.findIndex((d) => d.startsWith(w)) : -1; if (i < 0) bad.push(w); else out.push(i); }
  return { days: [...new Set(out)], bad };
}
const clock = (t) => { const m = /^\s*(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)?\s*$/i.exec(String(t ?? '')); if (!m) return ''; let h = Number(m[1]); if (m[3]) { if (h < 1 || h > 12) return ''; h = (h % 12) + (/pm/i.test(m[3]) ? 12 : 0); } const min = Number(m[2] || 0); return h > 23 || min > 59 ? '' : `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; };

// { every, time, days, date, cron, at } as a model writes them -> { every, time, cron, at } as an automation keeps them,
// or { error }.
export function scheduleOf(a = {}, now = Date.now()) {
  const said = String(a.every ?? '').trim().toLowerCase().replace(/^every\s+/, ''); const time = a.time === undefined || a.time === '' ? '09:00' : clock(a.time); const ok = (x) => ({ every: '60', time: time || '09:00', cron: '', at: '', ...x });
  if (!time) return { error: `time "${a.time}" is not a time. Write it like 09:00 or 17:30.` };
  if (said === 'cron' || (!said && a.cron)) return !a.cron ? { error: 'every "cron" needs cron: 5 fields, like "0 9 * * MON-FRI".' } : cronProblem(a.cron) ? { error: cronProblem(a.cron) } : ok({ every: 'cron', cron: String(a.cron) });
  if (said === 'once' || (!said && a.at)) { const t = Date.parse(String(a.at || '')); return !Number.isFinite(t) ? { error: 'every=once needs "at", a date and time like 2026-12-01T09:00.' } : t < now - 60000 ? { error: `at "${a.at}" is in the past. It is ${new Date(now).toString().slice(0, 21)} now.` } : ok({ every: 'once', at: new Date(t).toISOString() }); }
  if (!said && !a.days) return { error: `every is required: how often it runs. ${CHOICES}.` };
  const many = /^(\d+)\s*(m|min|mins|minutes?|h|hrs?|hours?|d|days?)?$/.exec(said);
  if (many) { const n = Number(many[1]) * (/^h/.test(many[2] || '') ? 60 : /^d/.test(many[2] || '') ? 1440 : 1); if (n === 1440 && /^d/.test(many[2] || '')) return ok({ every: 'daily' }); return n >= 5 && n <= 43200 ? ok({ every: String(n) }) : { error: `every ${said} is ${n < 5 ? 'too often: 5 minutes is the shortest' : 'too long: write it as a cron line'}.` }; }
  if (/^(hour|hourly)$/.test(said)) return ok({ every: '60' });
  if (/^(minute|minutely)$/.test(said)) return { error: 'every minute is too often: 5 minutes is the shortest.' };
  if (/^(day|daily|night|nightly|morning|evening)$/.test(said) && !a.days) return ok({ every: 'daily' });
  if (/^(weekday|weekdays|workday|workdays|working day)$/.test(said)) return ok({ every: 'cron', cron: weeklyCron([1, 2, 3, 4, 5], time) });
  if (/^(weekend|weekends)$/.test(said)) return ok({ every: 'cron', cron: weeklyCron([0, 6], time) });
  if (/^(month|monthly)$/.test(said)) { const d = Math.round(Number(a.date ?? 1)); if (!(d >= 1 && d <= 31)) return { error: `date "${a.date}" is not a day of the month (1 to 31).` }; const [h, m] = time.split(':').map(Number); return ok({ every: 'cron', cron: `${m} ${h} ${d} * *` }); }
  const named = /^(week|weekly|day|daily|)$/.test(said) ? { days: [], bad: [] } : dayList(said); // "monday", "mon, thu"
  if (!named.bad.length) { const more = a.days === undefined || a.days === '' ? { days: [], bad: [] } : dayList(a.days); if (more.bad.length) return { error: `days "${more.bad.join(', ')}" is not a day of the week. Write them like "mon, thu".` }; const days = [...new Set([...named.days, ...more.days])]; return ok({ every: 'cron', cron: weeklyCron(days.length ? days : [1], time) }); }
  return { error: `every "${a.every}" is not something an automation can do. Use ${CHOICES}. Nothing was scheduled.` };
}

// How often, in plain English, for the answer to the model.
export function howOften(a) {
  if (a.every === 'daily') return `daily at ${a.time || '09:00'}`; if (a.every === 'once') return `once, ${a.at ? new Date(a.at).toString().slice(0, 21) : '?'}`;
  if (a.every !== 'cron') { const n = Number(a.every) || 60; return n % 60 ? `every ${n} minutes` : n === 60 ? 'every hour' : `every ${n / 60} hours`; }
  const c = cronMeaning(a.cron); const names = (d) => d.map((x) => DAYS[x][0].toUpperCase() + DAYS[x].slice(1)).join(', ');
  return c?.kind === 'weekly' ? `every ${names(c.days)} at ${c.time}` : c?.kind === 'monthly' ? `on day ${c.dates.join(', ')} of every month at ${c.time}` : c?.kind === 'daily' ? `daily at ${c.time}` : `cron ${a.cron}`;
}
const when = (t) => (t ? new Date(t).toString().slice(0, 21) : 'never again');
const line = (a, now) => `- "${a.name}" (id ${a.id}): ${howOften(a)}; ${a.enabled === false ? 'paused' : `next ${when(nextRun(a, now))}`}${a.lastResult ? `; last run ${a.lastResult.ok === false ? `failed${a.lastResult.error ? ` (${String(a.lastResult.error).slice(0, 120)})` : ''}` : 'worked'}` : ''}${a.workspace ? `; in ${a.workspace}` : ''}\n  ${String(a.prompt || '').replace(/\s+/g, ' ').slice(0, 160)}`;

export const MANAGE_AUTOMATIONS = {
  name: 'manage_automations',
  description: 'The user\'s automations (prompts that run by themselves on a schedule, made with schedule_task or by the user): list them, change one (its prompt, name or when it runs), pause it, resume it, run it now, or delete it. id: from the list, or its name.',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['list', 'change', 'pause', 'resume', 'run', 'delete'], description: 'Default list' }, id: { type: 'string', description: 'The automation: its id, or its name' },
    name: { type: 'string', description: 'change: a new name' }, prompt: { type: 'string', description: 'change: a new prompt' }, every: { type: 'string', description: `change: ${EVERY_HELP}` }, time: { type: 'string', description: 'change: HH:MM' },
    days: { type: 'string', description: 'change, with weekly: "mon, thu"' }, date: { type: 'integer', description: 'change, with monthly: the day of the month' }, cron: { type: 'string' }, at: { type: 'string', description: 'change, with once: date and time' },
  }, required: ['action'] },
};
export const AUTOMATION_READS = (args) => ['', 'list'].includes(String(args?.action || '').toLowerCase());
// list: the automations; save(list) keeps them; run(id) starts one now -> { ok, error }. -> { ok, output }
export async function manageAutomations(args = {}, { list, save, run, now = Date.now() }) {
  const action = String(args.action || 'list').toLowerCase(); const all = Array.isArray(list) ? list : []; const no = (t) => ({ ok: false, output: `Error: ${t}` });
  if (action === 'list') return { ok: true, output: all.length ? `${all.length} automation${all.length === 1 ? '' : 's'}:\n${all.map((a) => line(a, now)).join('\n')}` : 'There are no automations. schedule_task makes one.' };
  const want = String(args.id ?? args.automation ?? '').trim().toLowerCase(); if (!want) return no('id is required: the automation\'s id or name (action list shows them).');
  const hits = [all.filter((a) => String(a.id).toLowerCase() === want), all.filter((a) => String(a.name || '').toLowerCase() === want), all.filter((a) => String(a.name || '').toLowerCase().includes(want))].find((x) => x.length) || [];
  if (!hits.length) return no(`there is no automation "${args.id}".${all.length ? ` There ${all.length === 1 ? 'is' : 'are'}: ${all.map((a) => `"${a.name}"`).join(', ')}.` : ' There are none at all.'}`);
  if (hits.length > 1) return no(`"${args.id}" fits ${hits.length} automations. Say which one by its id:\n${hits.map((a) => line(a, now)).join('\n')}`);
  const [it] = hits; const put = (x) => save(all.map((a) => (a === it ? x : a)));
  if (action === 'delete' || action === 'remove') { await save(all.filter((a) => a !== it)); return { ok: true, output: `Deleted the automation "${it.name}". The chats of its earlier runs stay.` }; }
  if (action === 'pause' || action === 'resume') { const on = action === 'resume'; const next = { ...it, enabled: on, ...(on ? { lastRun: now } : {}) }; await put(next); return { ok: true, output: on ? `"${it.name}" runs again: next ${when(nextRun(next, now))}.` : `Paused "${it.name}". It stays in the list and runs again after action resume.` }; }
  if (action === 'run') { const r = await run(it.id); return r?.ok ? { ok: true, output: `Started "${it.name}" now, in a chat of its own.` } : no(`"${it.name}" did not start: ${r?.error || 'unknown reason'}`); }
  if (action !== 'change') return no(`action "${args.action}" is not one of list, change, pause, resume, run, delete.`);
  const next = { ...it }; const did = [];
  if (args.name) { next.name = String(args.name).slice(0, 80); did.push(`name "${next.name}"`); } if (args.prompt) { next.prompt = String(args.prompt); did.push('a new prompt'); }
  if (['every', 'time', 'days', 'date', 'cron', 'at'].some((k) => args[k] !== undefined && args[k] !== '')) {
    // Only another time: the same days as before.
    const old = it.every === 'cron' ? cronMeaning(it.cron) : null; const base = args.every || args.cron || args.at || args.days ? {} : old?.kind === 'weekly' ? { every: 'weekly', days: old.days } : old?.kind === 'monthly' ? { every: 'monthly', date: old.dates[0] } : { every: it.every, cron: it.cron, at: it.at };
    const w = scheduleOf({ ...base, ...args }, now); if (w.error) return no(w.error); Object.assign(next, w, { lastRun: now }); did.push(howOften(next));
  }
  if (!did.length) return no('say what to change: name, prompt, every, time, days, date, cron or at.');
  await put(next); return { ok: true, output: `Changed "${it.name}": ${did.join(', ')}. ${next.enabled === false ? 'It is still paused.' : `Next run: ${when(nextRun(next, now))}.`}` };
}
