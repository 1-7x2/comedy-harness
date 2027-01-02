// remind_me (roadmap item T68): a text and a time, and then a notification, without any AI. Before, the closest thing was an automation, which
// starts a whole AI chat to say "call mom". A reminder is kept as an automation that only rings (remind: true), so it stands in the same
// window and the same list in the terminal, goes along with Export All, and wakes the PC like one.
// The app, the browser version and an open terminal each look at the same list. Whoever is first to put down a small file for a reminder and
// its time rings; the others leave it. A terminal waits a few seconds, so that a running app goes first.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { howOften, scheduleOf } from '../public/automationtool.js';
import { nextRun } from '../public/schedule.js';
import { momentOf, momentText, oftenOf, saysAgain, saysWeekday } from './remindwhen.js';

const LATE = 2 * 60e3; const low = (t) => String(t ?? '').trim().toLowerCase();
const clean = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().replace(/^["“„']+|["”“']+$/g, '').slice(0, 200);
// What the model wrote -> how the reminder is kept: { every, time, cron, at }, or { error }
export function remindAt(args, now = Date.now()) {
  const when = String(args.when ?? '').trim(); const every = String(args.every ?? '').trim();
  const inWhen = oftenOf(when); let often = inWhen || (every && !/^(?:once|no|none|never|false)$/i.test(every) ? { every, ...(args.days ? { days: args.days } : {}), ...(oftenOf(every) || {}) } : null);
  // "every: weekly, when: monday 8:00": the day and the time both stand in when (gemma4:e4b wrote it so three times in a row)
  if (often && !inWhen && when) { const hour = /^(?:at )?(\d{1,2})$/i.exec(when)?.[1]; const m = hour ? null : momentOf(when, now); if (m?.error) return { error: `when "${when}" is no time of day. Write it like "08:00".` }; const d = m && new Date(m.at); often = { ...often, time: hour ? `${hour.padStart(2, '0')}:00` : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }; if (d && !often.days && saysWeekday(when) && /^(?:week|weekly|weekdays?|workdays?)$/i.test(often.every)) { often.every = 'weekly'; often.days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][d.getDay()]; } }
  if (often) { const s = scheduleOf(often, now); return s.error ? { error: s.error.replace(/Nothing was scheduled\.?/, '').trim() } : s; }
  const m = momentOf(when, now); return m.error ? m : { every: 'once', at: new Date(m.at).toISOString(), time: '09:00', cron: '' };
}

// list(): every automation. save(list): kept. take(): what another program changed in them comes in first. ring({ title, text, chat }): the
// notification. claims: a folder for the small files. slow: how long this program lets the others go first. rang(a): told afterwards.
export function createReminders({ list, save, take = async () => {}, newId, ring, claims, slow = 0, rang = () => {}, now = Date.now, later = setTimeout }) {
  const mine = () => list().filter((a) => a?.remind); const nextOf = (a) => (a.enabled === false ? null : nextRun(a, now()));
  // (its id only when another one says the same: a small model read every id out to the user)
  const twin = (a) => mine().some((b) => b !== a && low(b.name) === low(a.name)); const line = (a) => `- "${a.name}"${twin(a) ? ` (id ${a.id})` : ''}: ${a.every === 'once' ? (nextOf(a) ? momentText(nextOf(a), now()) : a.enabled === false ? `done, it was for ${new Date(a.at).toString().slice(0, 21)}` : 'due now') : `${howOften(a)}${a.enabled === false ? ', paused' : nextOf(a) ? `, next ${momentText(nextOf(a), now())}` : ''}`}`;
  // The one somebody means, by id, text or a part of it
  function find(said) { const w = low(said); const all = mine(); if (!w) return {}; for (const fits of [all.filter((a) => low(a.id) === w), all.filter((a) => low(a.name) === w), all.filter((a) => low(a.name).includes(w) || w.includes(low(a.name)))]) if (fits.length) { const open = fits.filter((a) => a.enabled !== false); return fits.length === 1 ? { hit: fits[0] } : open.length === 1 ? { hit: open[0] } : { several: fits }; } return {}; }

  async function remind_me(args = {}, _ws, ctx) {
    await take(); const text = clean(args.text); const said = low(args.action); const ref = args.id;
    const action = { '': text || args.when ? 'create' : 'list', create: 'create', add: 'create', new: 'create', set: 'create', remind: 'create', list: 'list', show: 'list', change: 'change', edit: 'change', update: 'change', move: 'change', snooze: 'change', delete: 'delete', remove: 'delete', cancel: 'delete' }[said];
    if (!action) throw new Error(`action "${args.action}" is not one of create, list, change, delete.`);
    if (action === 'list') { const all = mine().sort((a, b) => (nextOf(a) ?? Infinity) - (nextOf(b) ?? Infinity)); return { text: all.length ? `${all.length} reminder${all.length === 1 ? '' : 's'}:\n${all.slice(0, 50).map(line).join('\n')}` : 'There are no reminders.' }; }
    if (action === 'delete' || action === 'change') {
      const { hit, several } = find(ref ?? text); if (!hit) throw new Error(several ? `"${ref ?? text}" fits ${several.length} reminders. Take the one the user means by its full text, or ask them which one:\n${several.slice(0, 10).map(line).join('\n')}` : `There is no reminder "${ref ?? text}".${mine().length ? ` There ${mine().length === 1 ? 'is' : 'are'}:\n${mine().slice(0, 10).map(line).join('\n')}` : ' There are none at all.'}`);
      if (action === 'delete') { await save(list().filter((a) => a !== hit)); return { text: `Deleted the reminder "${hit.name}".`, meta: { reminders: true } }; }
      const next = { ...hit }; const did = []; if (ref !== undefined && text && text !== hit.name) { next.name = text; did.push(`it says "${text}" now`); }
      if (args.when || args.every) { const w = remindAt(args, now()); if (w.error) throw new Error(w.error); Object.assign(next, w, { lastRun: now(), enabled: true }); did.push(`it comes up ${next.every === 'once' ? momentText(Date.parse(next.at), now()) : howOften(next)}`); } if (!did.length) throw new Error('Say what to change: when, or text together with the id.');
      await save(list().map((a) => (a === hit ? next : a))); arm(); return { text: `Changed the reminder "${hit.name}": ${did.join(', ')}.`, meta: { reminders: true } };
    }
    if (!text) throw new Error('text is required: what to remind the user of, like "call mom".'); const w = remindAt(args, now()); if (w.error) throw new Error(w.error);
    // "remind me every monday at 8" came as when "Monday at 8:00 AM" (qwen3.5:4b): a single one, and the answer said "every Monday"
    const often = w.every === 'once' && !args.every ? saysAgain(ctx?.turn?.asked) : ''; if (often) throw new Error(`The user wrote "${often}", and this reminder would come up only once. Again and again: put it in when, like "every monday 8:00" or "every day 9:00". If it really is for one time: every "once". Nothing was set.`);
    const same = mine().find((a) => a.enabled !== false && low(a.name) === low(text) && a.every === w.every && a.at === w.at && a.cron === w.cron); if (same) return { text: `That reminder is there already: ${line(same).slice(2)}.` };
    const it = { id: newId(), remind: true, name: text, prompt: '', ...w, workspace: '', enabled: true, created: now(), lastRun: now(), ...(ctx?.sessionId && ctx.sessionId !== 'cli' ? { chat: ctx.sessionId } : {}) }; await save([...list(), it]); arm();
    return { text: `Reminder set: "${text}", ${it.every === 'once' ? momentText(Date.parse(it.at), now()) : `${howOften(it)}, the first time ${momentText(nextOf(it), now())}`}. A notification comes up then, if Comedy Harness is running; otherwise at its next start.\n(Tell the user in one sentence that it is set, and for when.)`, meta: { reminders: true } };
  }

  // ---- ringing
  async function claim(a, due) {
    if (!claims) return true; await fsp.mkdir(claims, { recursive: true }).catch(() => {}); const file = path.join(claims, `reminder-${String(a.id).replace(/[^\w-]/g, '')}-${due}.rang`);
    try { await (await fsp.open(file, 'wx')).close(); return true; } catch (e) { return e.code !== 'EEXIST'; } // (a folder that can't be written to must not keep a reminder quiet)
  }
  async function tidy() { const old = now() - 2 * 864e5; for (const f of await fsp.readdir(claims).catch(() => [])) if (f.endsWith('.rang') && Number(/-(\d+)\.rang$/.exec(f)?.[1]) < old) await fsp.rm(path.join(claims, f), { force: true }).catch(() => {}); }
  async function show(a, due) {
    const at = now(); const late = due && at - due > LATE; const text = a.name; await ring({ text, chat: a.chat || '', was: late ? new Date(due) : null });
    const cur = list().find((x) => x.id === a.id); if (!cur) return; cur.lastRun = at; cur.lastResult = { at, status: 'done', summary: text }; cur.history = [cur.lastResult, ...(cur.history || [])].slice(0, 20); if (cur.every === 'once') cur.enabled = false;
    await save(list()); rang(cur);
  }
  const busy = new Set(); let timer = null;
  // Every one whose time has come. The next one is waited for to the second, not to the next look at the list.
  async function check() {
    await take(); const at = now(); const over = mine().filter((a) => a.every === 'once' && a.enabled === false && a.lastResult?.at && at - a.lastResult.at > 7 * 864e5); if (over.length) await save(list().filter((a) => !over.includes(a))); // (one that came up stays in the list for a week)
    const due = mine().filter((a) => { const t = nextOf(a); return t !== null && t <= at && !busy.has(a.id); });
    await Promise.all(due.map(async (a) => { busy.add(a.id); try { const t = nextOf(a); if (slow) { await new Promise((r) => { later(r, slow).unref?.(); }); await take(); const cur = list().find((x) => x.id === a.id); if (!cur || nextOf(cur) !== t) return; } if (await claim(a, t)) await show(a, t); else await take(); } finally { busy.delete(a.id); } }));
    if (due.length && claims) await tidy(); arm(); return due.length;
  }
  function arm() { clearTimeout(timer); timer = null; const t = mine().map(nextOf).filter((x) => x !== null).sort((a, b) => a - b)[0]; if (t === undefined || t - now() > 60e3) return; timer = later(() => { check().catch(() => {}); }, Math.max(50, t - now())); timer.unref?.(); }
  return { remind_me, check, arm, ringNow: (a) => show(a, 0), stop: () => clearTimeout(timer) };
}
