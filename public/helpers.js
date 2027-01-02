// The helpers an AI started: the list, how far one is, and ending one in the background that goes the wrong way (roadmap item T65). Before, a
// model could start one and list it, and then only wait. The same words for the window (public/app.js) and the terminal (cli.js).
// A helper: { id, name, task, status: running | done | failed | stopped, background, branch, steps: [text], started: ms, finished: ms, stop() }
const low = (t) => String(t ?? '').trim().toLowerCase(); const short = (t, n = 100) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
const long = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`; };
const head = (a, list) => `helper "${a.name || a.id}"${list.some((b) => b !== a && low(b.name) === low(a.name)) ? ` (id ${a.id})` : ''} [${a.status || 'running'}]${a.background ? ' (background)' : ''}${a.branch ? ` (branch ${a.branch})` : ''}`; // (the id only where a name is there twice)
// The one somebody means: by its id, its name, or words of its task. Nothing said: the only one that runs.
function find(list, said) {
  const w = low(said).replace(/^["'“]+|["'”]+$/g, ''); const running = list.filter((a) => a.status === 'running'); if (!w || /^(?:it|this|that|the helper|helper|all)$/.test(w)) return running.length === 1 ? { hit: running[0] } : running.length ? { several: running } : {};
  for (const fits of [list.filter((a) => low(a.id) === w), list.filter((a) => low(a.name) === w), list.filter((a) => low(a.name).includes(w) || low(a.task).includes(w))]) if (fits.length) { const on = fits.filter((a) => a.status === 'running'); return fits.length === 1 ? { hit: fits[0] } : on.length === 1 ? { hit: on[0] } : { several: on.length ? on : fits }; } return {};
}
const which = (list, said, all) => (list.several ? `"${said || 'helper'}" fits ${list.several.length} helpers. Say which one by its id:\n${list.several.map((a) => `- id ${a.id}: "${a.name}", ${short(a.task, 80)}`).join('\n')}` : `There is no helper "${said || ''}" in this chat.${all.length ? ` There ${all.length === 1 ? 'is' : 'are'}:\n${all.map((a) => `- ${head(a, all)}: ${short(a.task, 80)}`).join('\n')}` : ' None was started.'}`);

// list_agents. others: background agents the user started themselves (/bg): [{ id, status, about }]. agent: only this one, with what it did last.
export function listAgents(list, others = [], { agent = '', now = Date.now() } = {}) {
  if (!agent) { const all = [...list.map((a) => `- ${head(a, list)}: ${short(a.task)}`), ...others.map((b) => `- background ${b.id} [${b.status}]: ${short(b.about)}`)]; return { ok: true, output: all.length ? all.join('\n') : 'No helper or background agents running right now.' }; }
  const f = find(list, agent); const a = f.hit; if (!a) { const mine = others.find((b) => low(b.id) === low(agent)); return mine ? { ok: true, output: `background ${mine.id} [${mine.status}]: ${short(mine.about, 400)}\n(The user started this one.)` } : { ok: false, output: `Error: ${which(f, agent, list)}` }; }
  const steps = (a.steps || []).map((s) => short(s, 160)).filter(Boolean); const last = steps.slice(-8);
  return { ok: true, output: `${head(a, list)}${a.started ? `, ${a.status === 'running' ? 'working for' : 'it took'} ${long((a.finished || now) - a.started)}` : ''}\nTask: ${short(a.task, 600)}\n${last.length ? `${steps.length > last.length ? `The last ${last.length} of ${steps.length} steps` : `Its ${steps.length === 1 ? 'step' : `${steps.length} steps`} so far`}:\n${last.map((s) => (s.startsWith('→') ? s : `→ ${s}`)).join('\n')}` : 'It has not done a step yet.'}${a.status === 'running' ? `\n(${a.background ? 'Its report comes by itself, so don\'t wait for it. stop_agent ends it.' : 'You get its report when it is done.'})` : ''}` };
}
// stop_agent. What the helper changed so far stays, and it says so.
export async function stopAgent(list, others = [], { agent = '', wait = 4000 } = {}) {
  const f = find(list, agent); const a = f.hit;
  if (!a) { if (others.some((b) => low(b.id) === low(agent))) return { ok: false, output: `Error: the user started the background agent ${agent} themselves, so only they stop it: in the Agents tab, or with /bg stop ${agent}. Tell them.` }; return { ok: false, output: `Error: ${!agent && !f.several ? 'no helper is running in this chat.' : which(f, agent, list)}` }; }
  if (a.status !== 'running') return { ok: true, output: `The helper "${a.name}" is not running any more: it is ${a.status}. Nothing to stop.` };
  if (!a.stop) return { ok: false, output: `Error: "${a.name}" is not in the background: you get its report before you go on, so there is nothing to stop.` };
  a.stop(); const end = Date.now() + wait; while (a.running?.() && Date.now() < end) await new Promise((r) => { setTimeout(r, 50); }); const steps = (a.steps || []).length;
  return { ok: true, output: `Stopped the helper "${a.name}" after ${steps} step${steps === 1 ? '' : 's'}. What it changed until then stays${a.branch ? `, on the branch ${a.branch}` : ''}: look at it before you go on. No report comes from it.` };
}
