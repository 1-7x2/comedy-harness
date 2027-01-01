// An answer shown in the terminal while it comes in, tried again when the connection breaks, and what it cost. Moved out
// of cli.js.
import { isNetworkError } from '../../public/netretry.js';
import {
  theme as C, isColorEnabled, createSpinner, createMarkdownStream, renderAssistantHeader, renderMarkdown,
} from '../cli-ui.js';
import { cleanLeaks, leakStream, restOf, splitThink } from '../../public/leaks.js';
import { maybeReport, plainReplies } from '../../public/emptyreport.js';
import { addUsage, addModelUsage, isContextOverflowError, tokensShort } from '../../public/context.js';
import { usageCostUsd, spendStatus, spendLine } from '../../public/spendcap.js';

export function createLiveAnswer({
  callCliModel, CLI_RUN, cliUsage, emit, getAvailableCliModel, pause, srv, live,
}) {
  // What a reply cost: the provider's own figure (OpenRouter), or Settings' modelPricing
  // { "provider:model": { "input": $ per 1M tokens, "output": $ per 1M } }, or the models.dev catalog's price when it is
  // on (server.js pricingFor).
  function replyCost(model, u) {
    if (!u) return 0;
    if (typeof u.cost === 'number') return u.cost;
    const p = srv.pricingFor ? srv.pricingFor(model.provider, model.name) : (srv.settings.modelPricing || {})[`${model.provider}:${model.name}`] || (srv.settings.modelPricing || {})[model.name];
    return p ? usageCostUsd(model, u, { [`${model.provider}:${model.name}`]: p }) : 0;
  }

  async function cliModelCall(model, messages, toolDefs, turnUsage, opts = {}) {
    const o = { ...opts };
    if (CLI_RUN.partial && !o.silent) {
      const t0 = o.onText; const k0 = o.onThink; // (an IDE and a script get the words without the marks around them)
      const out = leakStream((text) => emit({ type: 'stream_event', event: { type: 'text_delta', text } }), Object.keys(srv.tools)); const thoughts = leakStream((text) => emit({ type: 'stream_event', event: { type: 'thinking_delta', text } }));
      o.onText = (t) => { thoughts.end(); out.push(t); t0?.(t); }; o.onThink = (t) => { thoughts.push(t); k0?.(t); }; o.said = () => { thoughts.end(); out.end(); };
    }
    if (CLI_RUN.budget && CLI_RUN.spent >= CLI_RUN.budget) throw new Error(`Stopped: this run reached its budget of $${CLI_RUN.budget} (spent $${CLI_RUN.spent.toFixed(4)}).`);
    // Spend caps (Settings → Spend Caps, public/spendcap.js): pause before the next call when a cap is reached,
    // like --max-budget-usd. Today's total comes from every chat's saved replies; this run's own spend is added once
    // (its chat is excluded from the scan, so its saved replies are not counted twice).
    if (Number(srv.settings.spendCapChat) > 0 || Number(srv.settings.spendCapDaily) > 0) {
      const caps = spendStatus({ chatSpent: CLI_RUN.spent, dailySpent: CLI_RUN.spent + (await srv.spendToday({ exclude: CLI_RUN.chatId })).total, settings: srv.settings });
      if (caps.state === 'stop') throw new Error(`Stopped: ${caps.over === 'daily' ? `today's spend cap of $${caps.daily.cap} is reached` : `this chat's spend cap of $${caps.chat.cap} is reached`} (${spendLine(caps)}). Raise the cap in Settings, or use a local model.`);
      if (caps.state === 'warn' && !CLI_RUN.spendWarned) {
        CLI_RUN.spendWarned = true;
        console.log(`${C.warn}(${spendLine(caps)}: the run stops at the cap.)${C.reset}`);
        emit({ type: 'system', subtype: 'spend_warning', state: caps.state, chat: caps.chat, daily: caps.daily });
      }
    }
    let waited = 0; let tries = 0;
    for (;;) {
      try {
        const r = await callCliModel(model, messages, toolDefs, o); o.said?.();
        if (r.usage) {
          cliUsage.total = addUsage(cliUsage.total, r.usage);
          cliUsage.byModel = addModelUsage(cliUsage.byModel, model, r.usage);
          if (turnUsage) turnUsage.total = addUsage(turnUsage.total, r.usage);
        }
        CLI_RUN.spent += replyCost(model, r.usage);
        return r;
      } catch (e) {
        o.said?.(); // (what it said before that goes out; the next try starts anew)
        if (o.signal?.aborted || e?.name === 'AbortError') throw e;
        // A rate limit or an overloaded provider: wait it out (Retry-After, or 5 s doubling), up to 15 minutes in all.
        const busy = e.status === 429 || e.status === 529 || e.status === 503 || /rate.?limit|too many requests|overloaded|quota.*(exceeded|reached)/i.test(e.message);
        if (busy && !o.loop && waited < CLI_RUN.resumeMs) { // (in a turn, public/turnloop.js waits it out)
          const ms = Math.min(Math.max(e.retryAfter || 5000 * 2 ** Math.min(tries, 5), 1000), 120000);
          tries++; waited += ms;
          console.log(`${C.dim}(${model.provider}:${model.name} is busy or rate-limited: trying again in ${Math.round(ms / 1000)}s)${C.reset}`);
          emit({ type: 'system', subtype: 'rate_limited', wait_ms: ms, model: `${model.provider}:${model.name}` });
          await pause(ms, o.signal);
          continue;
        }
        // Context-length overflow belongs to the turn loop's compact-and-retry, not fallback-model switching.
        if (isContextOverflowError(e)) throw e;
        // So does a network outage (public/netretry.js): another model would not get through either.
        if (isNetworkError(e, { local: /^(ollama|lmstudio|llamacpp|vllm|local)/.test(String(model.provider || '')) })) throw e;
        // Any other failure: the next fallback model, if there is one.
        const next = o.loop ? null : CLI_RUN.fallback.shift(); // (in a turn, public/turnloop.js picks it)
        if (next) {
          const m = await getAvailableCliModel(next).catch(() => null);
          if (m) {
            console.log(`${C.dim}(${model.provider}:${model.name} failed: ${String(e.message).slice(0, 160)}. Going on with ${m.provider}:${m.name}.)${C.reset}`);
            emit({ type: 'system', subtype: 'fallback', from: `${model.provider}:${model.name}`, to: `${m.provider}:${m.name}`, error: String(e.message).slice(0, 300) });
            for (const k of Object.keys(model)) delete model[k];
            Object.assign(model, m);
            tries = 0;
            continue;
          }
        }
        throw e;
      }
    }
  }
  // The reply as it comes, in the terminal: animated spinner "Thinking… 1.2k tokens" while the model thinks, then
  // streamed Markdown as its words arrive. Text that may be a tool call written out (it starts with { [ < or a name
  // and a bracket) is held back until it is clearly not one. show() prints what is left once the reply is final: the
  // rest, or the corrected reply when the harness changed it (Big Brain's check, a rescued tool call, a redone joke).
  function cliLive(reply = {}) {
    const tty = !!process.stdout.isTTY && !live.JSON_MODE;
    const colored = tty && isColorEnabled();
    const spinner = createSpinner('Thinking\u2026', { tty: colored, tip: live.cliInteractive && process.stdin.isTTY ? 'Ctrl+T: Block Cascade' : '' });
    const mdStream = createMarkdownStream((s) => process.stdout.write(s), { color: colored, onPending: live.preview });
    let buf = ''; let printed = ''; let all = ''; let held = false; let streaming = false; let shown = false; let thinkChars = 0; let timer = null;
    if (tty && !colored) process.stdout.write('Thinking\u2026');
    const seen = (t) => cleanLeaks(splitThink(t).text, Object.keys(srv.tools), { hold: true, plain: plainReplies.has(reply) }).replace(/[ \t]+$/, ''); // (a space before a mark goes with it)
    const maybeCall = (t) => /^\s*(?:[{[<]|```|[A-Za-z_][\w.]*\s*[({])/.test(t);
    return {
      think(t) {
        thinkChars += t.length;
        if (!timer && tty && !streaming) {
          timer = setTimeout(() => {
            timer = null;
            if (!streaming) spinner.set('Thinking\u2026', `${tokensShort(Math.round(thinkChars / 4))} tokens`);
          }, 250);
        }
      },
      text(t) {
        if (!tty) return;
        if (streaming) {
          all += t;
          if (!held && !/[<[(◁【▁ĠĊ\uE200âðï:/\u2014]/.test(t) && !maybeReport(all, plainReplies.has(reply))) { mdStream.push(t); printed += t; return; }
          const vis = seen(all); // half a made-up tag waits until it is whole (public/leaks.js)
          held = vis !== all;
          const more = restOf(printed, vis); if (more) { mdStream.push(more); printed = vis; }
          return;
        }
        buf += t;
        if (!buf.trim()) return;
        if (maybeCall(buf) && buf.length < 700) { spinner.set('Writing\u2026'); return; }
        streaming = true;
        clearTimeout(timer); timer = null;
        spinner.stop();
        if (!colored) process.stdout.write('\r\x1b[K');
        all = buf.replace(/^\s+/, '');
        const lead = seen(all); held = lead !== all;
        process.stdout.write(renderAssistantHeader());
        mdStream.push(lead);
        printed = lead; buf = '';
      },
      stop() { clearTimeout(timer); timer = null; spinner.stop(); if (tty && !colored && !streaming) process.stdout.write('\r\x1b[K'); },
      // A reply that ends here (a lookup or a retry follows): just end its line.
      end() {
        clearTimeout(timer); timer = null;
        spinner.stop();
        if (streaming && !shown) { mdStream.flush(); process.stdout.write('\n'); shown = true; }
      },
      show(final) {
        if (shown) return;
        shown = true;
        clearTimeout(timer); timer = null;
        spinner.stop();
        const text = String(final || '');
        if (!streaming) {
          if (text) console.log(`${renderAssistantHeader()}${renderMarkdown(text)}`);
          return;
        }
        const want = text.replace(/^\s+/, '');
        if (want === printed || want === printed.trimEnd() || (want && printed.startsWith(want))) { mdStream.flush(); process.stdout.write('\n'); return; } // (only a heading with nothing under it less: no reason to write all of it again)
        const rest = restOf(printed, want); if (rest !== null) { mdStream.push(rest); mdStream.flush(); process.stdout.write('\n'); return; }
        mdStream.flush();
        process.stdout.write(`\n${C.dim}(Comedy Harness corrected that reply:)${C.reset}\n${renderMarkdown(want)}\n`);
      },
      get streamed() { return streaming; },
    };
  }

  return { cliLive, cliModelCall, replyCost };
}
