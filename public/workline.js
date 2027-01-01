// Thinking and searching as lines above a reply, the trace of a turn, and the cards of your own commands. Moved out of
// public/app.js.
import { toolIcon } from '/toolwords.js';
import { onPhone, phoneStarters } from '/phone.js';
import { traceOf, traceSummary } from '/react.js';
import { traceHtml, traceTime } from '/traceview.js';
import { cleanLeaks, splitThink } from '/leaks.js';
import { plainReplies } from '/emptyreport.js';
import { LINE_TOOLS, LINE_EVENTS, messageSteps, joinReads, lineHtml } from '/thoughtline.js';
import { t as T, tl as Tl, lang as uiLang } from '/i18n.js';

export function createWorkLine({
  dataFlagHtml, esc, ic, isNoProject, isTyping, md, spinOn, state, toolResult, traceOpen, typed, typedThink,
  updateMessageEl, userWords, live,
}) {
  function startersHtml() {
    if (onPhone()) return phoneStarters().map(([t, p]) => `<button class="starter" data-prompt="${esc(p.startsWith('/') ? p : `${T(p)} `)}">${esc(T(t))}</button>`).join('');
    const starters = [
      ['Tour this project', 'Look around the working folder, read key files, and explain the architecture.'],
      ['Inspect link / site', 'Use web_interact to open a web page, extract its main content and links, and summarize it.'],
      ['Reverse engineer (REA)', 'Use REA (Reverse Engineer Anything) on an app or file: ask me which one, then explain what it is built with and how it works.'],
      ['Switch to /goal', '/goal Look through this project for bugs or improvements and fix them cleanly.'],
    ].filter(([t]) => !(isNoProject(state.current) && ['Tour this project', 'Switch to /goal'].includes(t))); // No project: nothing to tour or fix
    return starters.map(([t, p]) => `<button class="starter" data-prompt="${esc(T(p))}">${esc(t)}</button>`).join(''); // (what it puts in the box is your message: in your language)
  }
  // A !command the user ran (runShellEscape): the command, its exit code and its output, open while short.
  function shellCardHtml(sh) {
    const out = [sh.stdout, sh.stderr].filter(Boolean).join('\n');
    const status = sh.running ? '<span class="t-status"><span class="spin"></span></span>'
      : sh.error ? `<span class="t-status bad">${esc(Tl('not run'))}</span>`
      : `<span class="t-status ${sh.code === 0 ? 'ok' : 'bad'}">${esc(sh.timedOut ? Tl('timed out') : Tl('exit {0}', sh.code ?? '?'))} <span class="muted">${esc(T('({0}ms)', sh.ms || 0))}</span></span>`;
    const open = sh.running || sh.error || out.length < 2000 ? 'open' : '';
    return `<details class="tool shell-card" ${open}><summary>${ic('terminal', 'inl')}<span class="t-name">${esc(T('Shell'))}</span><span class="t-arg notranslate">$ ${esc(sh.command)}</span>${status}</summary>${sh.error ? `<div class="sub-list">${esc(sh.error)}</div>` : out ? `<pre class="notranslate">${esc(out)}</pre>` : ''}</details>`;
  }

  function turnRange(s, m) {
    const to = s.messages.indexOf(m);
    if (to < 0) return { from: 0, to: 0, ask: null };
    let from = to; while (from > 0 && s.messages[from].role !== 'user') from--;
    return { from: from + 1, to: to + 1, ask: s.messages[from]?.role === 'user' ? s.messages[from] : null };
  }
  // Offered on a turn's last answer once it is over, when there was something on the way to it.
  function hasTrace(s, m) {
    const i = s.messages.indexOf(m);
    const next = s.messages.slice(i + 1).find((x) => x.role === 'user' || (x.role === 'assistant' && !x.nudge));
    if (next?.role === 'assistant' || (!next && state.running.has(s.id))) return false;
    const { from, to } = turnRange(s, m);
    return s.messages.slice(from, to).some((x) => x.role === 'assistant' && (x.reasoning || x.toolCalls?.some((t) => !t.harness)));
  }
  function turnTrace(s, m) {
    const { from, to, ask } = turnRange(s, m);
    const task = ask ? userWords(ask) : '';
    const events = traceOf(s.messages, { from, to, task });
    return { task, events, get html() { return traceHtml(events, traceSummary(events), { esc, T, ic, md: lineMd, iconOf: toolIcon, more: (id) => lineMore.has(id), clean: (t) => cleanLeaks(t, leakNames()) }); } };
  }
  const lineOpen = new Map(); // a block (the id of its first message) -> opened or closed by you
  const lineMore = new Set(); // searches whose sites are all listed
  const lineMds = new Map(); // a thought's text -> its HTML: the block is drawn again many times a second
  function lineMd(text) {
    if (!lineMds.has(text)) { if (lineMds.size > 300) lineMds.clear(); lineMds.set(text, md(text)); }
    return lineMds.get(text);
  }
  const leakNames = () => [...Object.keys(live.TOOL_DEFS), ...live.MCP_INFO.keys()];
  // An answer as it is shown: the thinking a server left inside it apart, made-up tags out (public/leaks.js).
  function answerParts(m) {
    const typing = isTyping(m) || !!m.streaming; // (also without the typewriter: a system set to "no animations" gets the words as they come)
    const { think, text } = splitThink(shownText(m));
    return { think, text: cleanLeaks(text, leakNames(), { hold: typing, plain: plainReplies.has(m) }) };
  }

  const spinNow = () => `<span class="spin"${spinOn()}></span>`;
  // A web call that is a step of the line: not one that waits for your OK, or that brought files or a page of its own.
  function inLine(s, tc) {
    if (!LINE_TOOLS.has(tc.name) || tc.harness || state.running.get(s.id)?.pending.has(tc.id)) return false;
    const r = toolResult(s, tc);
    return !(r?.media?.length || r?.presentedFiles?.length || r?.mcpApp || r?.inlineArt);
  }
  // What a message adds to the line: head (before its answer), tail (look-ups after an answer), whole (nothing else in it).
  // Kept while nothing in the message changes, so the steps of earlier messages are worked out once.
  const lineOwns = new WeakMap();
  const stepHtmls = new WeakMap();
  function lineOwn(s, m) {
    if (m.role === 'event' ? !LINE_EVENTS.has(m.kind) : m.role !== 'assistant' || m.nudge) return null;
    const calls = (m.toolCalls || []).map((tc) => { const r = toolResult(s, tc); return `${tc.id}:${inLine(s, tc)}:${r ? `${r.ok}${String(r.content || '').length}` : ''}`; });
    const stamp = [state.running.has(s.id), m.pending, m.ok, m.content, String(m.summary || '').length, shownThink(m).length, (m.reasoning || '').length, typed.get(m), m.streaming, m.error, m.stopped, !!m.nextStep, !!m.deliverables, !!m.proof, m.quick?.length, traceOpen.has(m.id), uiLang(), ...calls].join('|');
    const was = lineOwns.get(m);
    if (was?.stamp === stamp) return was.own;
    const own = lineOwnNow(s, m); lineOwns.set(m, { stamp, own });
    return own;
  }
  function lineOwnNow(s, m) {
    const running = state.running.has(s.id);
    if (m.role === 'event') return LINE_EVENTS.has(m.kind) ? { head: messageSteps(m, { running }), tail: [], whole: true } : null;
    if (m.role !== 'assistant' || m.nudge) return null;
    const calls = m.toolCalls || []; const web = calls.length > 0 && calls.every((tc) => inLine(s, tc));
    const { think, text } = answerParts(m);
    // The sentence a model writes before it searches says what the search is for: a thought, not an answer.
    const told = web && !!text && text.length <= 280 && !/\n\s*\n|```|^\s*(?:[-*#|]|\d+\.)\s/m.test(text) && !m.heartbeat && !m.harnessAnswer;
    const thought = [shownThink(m), think, told ? text : ''].filter((x) => String(x || '').trim()).join('\n\n');
    const o = { running, result: (tc) => toolResult(s, tc), thought };
    const flagged = (tc, steps) => { const f = dataFlagHtml(toolResult(s, tc)); if (f && steps.length) steps[steps.length - 1].flag = f; return steps; };
    const thoughts = messageSteps({ ...m, toolCalls: [] }, o);
    const looks = calls.filter((tc) => inLine(s, tc)).flatMap((tc) => flagged(tc, messageSteps({ role: 'assistant', toolCalls: [tc] }, { ...o, thought: '' })));
    const answer = !!text && !told;
    return {
      head: answer ? thoughts : [...thoughts, ...looks], tail: answer ? looks : [], answer,
      whole: web && !answer && !m.error && !m.stopped && !m.nextStep && !m.deliverables && !m.proof && !m.quick?.length && !traceOpen.has(m.id),
    };
  }
  // The block a message draws: { hidden } when the next message draws its steps, { steps, key } otherwise.
  function lineOf(s, m) {
    const own = lineOwn(s, m); if (!own) return null;
    const list = s.messages; const i = list.indexOf(m);
    if (own.whole && i >= 0) {
      const next = list.slice(i + 1).find((x) => x.role !== 'tool');
      if (next && !!next.hidden === !!m.hidden && lineOwn(s, next)) return { ...own, hidden: true };
    }
    let key = m.id; let steps = own.head;
    for (let j = i - 1; j >= 0; j--) {
      const p = list[j]; if (p.role === 'tool') continue;
      const o = !!p.hidden === !!m.hidden ? lineOwn(s, p) : null;
      if (!o?.whole) break;
      steps = [...o.head, ...steps]; key = p.id;
    }
    return { ...own, key, steps: joinReads(steps) };
  }
  function lineBlock(steps, key, { live = false, typing = false } = {}) {
    if (!steps.length) return '';
    if (live && typing && steps.at(-1).kind === 'thought') steps = [...steps.slice(0, -1), { ...steps.at(-1), typing: true, state: 'run' }];
    return lineHtml(steps, { key, live, cache: stepHtmls, open: lineOpen.get(key) ?? live, esc, T, ic, md: lineMd, time: traceTime, more: (id) => lineMore.has(id), spin: spinNow });
  }
  // After a message came or went: the ones before it draw their steps, or leave them to it.
  function syncLine(s) {
    if (!s || state.current?.id !== s.id) return;
    for (const m of s.messages.slice(-16)) {
      if (m.role === 'tool' || m.role === 'user') continue;
      const el = document.getElementById(`m-${m.id}`); if (!el) continue;
      if (!!lineOf(s, m)?.hidden !== !el.childElementCount) updateMessageEl(s, m);
    }
  }

  document.addEventListener('click', (e) => {
    const head = e.target.closest?.('.tl > summary');
    if (head) { const d = head.parentElement; if (d?.dataset?.tl) lineOpen.set(d.dataset.tl, !d.open); return; }
    const more = e.target.closest?.('[data-tl-more]'); if (!more) return;
    e.preventDefault(); lineMore.add(more.dataset.tlMore);
    const s = state.current; const m = s?.messages.find((x) => `m-${x.id}` === more.closest('.msg')?.id);
    if (m) updateMessageEl(s, m);
  });

  function shownText(m) {
    const n = typed.get(m);
    return n == null ? (m.content || '') : (m.content || '').slice(0, Math.floor(n));
  }

  function shownThink(m) {
    const n = typedThink.get(m);
    return cleanLeaks(n == null ? m.reasoning : (m.reasoning || '').slice(0, Math.floor(n)), [], { hold: n != null || !!m.streaming });
  }

  return {
    answerParts, hasTrace, inLine, lineBlock, lineOf, shellCardHtml, startersHtml, syncLine, turnTrace,
  };
}
