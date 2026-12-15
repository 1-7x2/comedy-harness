// The reasoning trace of one answer, drawn (2026-12-15): what the AI thought, did and saw, step by step, the same way
// for every model. The events come from public/react.js (traceOf), which reads them from the chat itself, so an old
// chat has its traces too. "Trace" under an answer opens it; Copy gives the text form, Save the JSON Lines file.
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

export function traceHtml(events, sum, { esc, T, ic }) {
  const steps = [];
  for (const e of events) { const last = steps.at(-1); if (last && last.n === e.step) last.list.push(e); else steps.push({ n: e.step, list: [e] }); }
  const line = (e) => {
    const bad = e.kind === 'error' || (e.kind === 'observation' && e.ok === false);
    const body = e.kind === 'action'
      ? `<b class="notranslate">${esc(e.tool || '')}</b> <span class="tr-args notranslate">${esc(argLine(e.args))}</span>`
      : `<span class="notranslate">${esc(e.text || '')}</span>`;
    return `<div class="tr-line k-${esc(e.kind)}${bad ? ' bad' : ''}"><span class="tr-kind">${esc(T(bad && e.kind === 'observation' ? 'Failed' : KIND[e.kind] || 'Check'))}</span><div class="tr-text">${body}</div><span class="tr-ms notranslate">${esc(e.ms === undefined || e.ms === null ? '' : traceTime(e.ms))}</span></div>`;
  };
  const facts = [
    sum.steps === 1 ? T('1 step') : T('{0} steps', sum.steps),
    sum.actions && (sum.actions === 1 ? T('1 action') : T('{0} actions', sum.actions)),
    sum.failed && T('{0} failed', sum.failed),
    sum.ms && traceTime(sum.ms),
  ].filter(Boolean).join(' · ');
  return `<section class="trace" aria-label="${esc(T('Reasoning trace'))}">
    <div class="tr-head">${ic('list-check', 'tr-ico')}<b>${esc(T('Reasoning trace'))}</b><span class="tr-facts">${esc(facts)}</span><button type="button" class="btn small" data-trace-do="copy">${esc(T('Copy'))}</button><button type="button" class="btn small" data-trace-do="save">${esc(T('Save'))}</button></div>
    <div class="tr-steps">${steps.map((s) => `<div class="tr-step"><span class="tr-n">${s.n ? esc(String(s.n)) : ''}</span><div class="tr-lines">${s.list.map(line).join('')}</div></div>`).join('')}</div>
  </section>`;
}
