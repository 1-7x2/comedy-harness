// The reasoning trace of one answer, drawn (2026-12-15): what the AI thought, did and saw, step by step, the same way
// for every model. The events come from public/react.js (traceOf), which reads them from the chat itself, so an old
// chat has its traces too. "Trace" under an answer opens it; Copy gives the text form, Save the JSON Lines file.
import { wholeThought } from './react.js';
import { LINE_TOOLS, thoughtParts, joinReads, pageRead, stepHtml } from './thoughtline.js';

const KIND = { thought: 'Thought', action: 'Action', observation: 'Result', final: 'Answer', error: 'Error', note: 'Check', user: 'You' };
export const traceKinds = Object.values(KIND);

// 840 ms, 12 s, 3m 5s
export function traceTime(ms) {
  const v = Number(ms);
  if (!Number.isFinite(v) || v < 0) return '';
  if (v < 1000) return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)} ms`;
  if (v < 60000) return `${v < 10000 ? (v / 1000).toFixed(1) : Math.round(v / 1000)} s`;
  const s = Math.round(v / 1000);
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}
const oneLine = (v, n) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// An action's arguments in one line: the value alone when there is one, name: value otherwise.
export function argLine(args, n = 220) {
  const e = Object.entries(args || {}).filter(([, v]) => v !== undefined && v !== '');
  if (!e.length) return '';
  const val = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
  return oneLine(e.length === 1 ? val(e[0][1]) : e.map(([k, v]) => `${k}: ${val(v)}`).join('  ·  '), n);
}

// The turn's events as steps of the "Thinking and search" line (public/thoughtline.js): a call and what came back are one
// step, a search or a page read has its sites, and pages read one after the other are one step.
export function traceSteps(events, { T, iconOf = () => '', clean = (t) => t }) {
  const steps = [];
  for (const e of events) {
    const ms = typeof e.ms === 'number' ? e.ms : undefined;
    if (e.kind === 'observation') {
      const to = steps.findLast((s) => s.tool === e.tool && s.state === 'run') || steps.at(-1);
      if (to) {
        to.state = e.ok === false ? 'bad' : 'done'; to.ms = ms;
        if (e.sites?.length) to.sites = e.sites;
        if (e.ok === false || !LINE_TOOLS.has(e.tool)) { to.body = e.text; to.plain = true; }
        if (LINE_TOOLS.has(e.tool)) delete to.tool;
        continue;
      }
    }
    if (e.kind === 'thought') { const parts = thoughtParts(clean(wholeThought.get(e) || e.text)); parts.forEach((p, i) => steps.push({ kind: 'thought', state: 'done', title: p.title, body: p.body, ms: i === parts.length - 1 ? ms : undefined })); }
    else if (e.kind === 'action') {
      const a = e.args || {};
      const web = e.tool === 'web_search' ? { kind: 'search', query: String(a.query || '') } : e.tool === 'web_fetch' ? { kind: 'read', arg: String(a.url || ''), sites: pageRead(a.url, '') } : { kind: 'action', args: argLine(a), icon: iconOf(e.tool) };
      steps.push({ ...web, tool: e.tool, state: 'run' });
    } else if (e.event === 'search' || e.event === 'fetch') steps.push({ kind: e.event === 'search' ? 'search' : 'read', state: e.ok === false ? 'bad' : 'done', title: e.text, sites: e.sites || [], ms });
    else steps.push({ kind: e.kind, state: e.kind === 'error' || e.ok === false ? 'bad' : 'done', title: T(KIND[e.kind] || 'Check'), body: e.kind === 'final' ? clean(e.text) : e.text, plain: e.kind !== 'final', ms });
  }
  for (const s of steps) if (s.tool && LINE_TOOLS.has(s.tool)) delete s.tool; // (one with no answer yet)
  return joinReads(steps);
}
export function traceHtml(events, sum, { esc, T, ic, md = esc, iconOf, more, clean }) {
  const facts = [
    sum.steps === 1 ? T('1 step') : T('{0} steps', sum.steps),
    sum.actions && (sum.actions === 1 ? T('1 action') : T('{0} actions', sum.actions)),
    sum.failed && T('{0} failed', sum.failed),
    sum.ms && traceTime(sum.ms),
  ].filter(Boolean).join(' · ');
  const steps = traceSteps(events, { T, iconOf, clean });
  return `<section class="trace" aria-label="${esc(T('Reasoning trace'))}">
    <div class="tr-head">${ic('bulb', 'tr-ico')}<b>${esc(T('Reasoning trace'))}</b><span class="tr-facts">${esc(facts)}</span><button type="button" class="btn small" data-trace-do="copy">${esc(T('Copy'))}</button><button type="button" class="btn small" data-trace-do="save">${esc(T('Save'))}</button></div>
    <div class="tl-list tr-steps">${steps.map((s, i) => stepHtml(s, `trace.${i}`, { esc, T, ic, md, time: traceTime, more })).join('')}</div>
  </section>`;
}
