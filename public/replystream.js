// A reply read as it comes in, for each provider's way of sending it, and what it used. Moved out of public/app.js.
// (The readers for OpenAI and Ollama are still there: a check reads them.)
import { PROVIDER_MAP } from '/providers.js';
import { durableHeaders, replayStream } from '/ui/turnhost.js';
import { cleanAnswer } from '/leaks.js';
import { rescueTextCalls } from '/toolrepair.js';
import { toAnthropic, stabilizePayload, fitThinking, effortParams, parseArgs, toResponses } from '/wire.js';
import { isVirtualModel } from '/lib/router.js';
import { reactStreamView, parseReact, REACT_REPAIR_NOTE } from '/react.js';
import { addUsage, addModelUsage, usageFrom } from '/context.js';

export function createReplyStream({
  api, chatOf, effortFor, hasCap, hooks, isLocalModel, loadModels, OLLAMA_KEEP, ollamaCap, ollamaCtx, ollamaLoaded,
  photos, physicalModelFor, physicalModels, renderLiveHint, scheduleUpdate, state, streamOllama, streamOpenAI, telemetryHeaders,
  updateMessageEl, wireTools, withEffort,
}) {
  // ------------------------------------------------------------------ streaming
  async function* readLines(res) {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) yield line; }
      }
      const tail = (buf + dec.decode()).trim();
      if (tail) yield tail;
    } finally { reader.releaseLock(); }
  }

  async function postStream(url, body, signal, extraHeaders = {}) {
    const res = await photos.send((text, more) => fetch(url, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json', ...extraHeaders, ...more }, body: text, signal }), body);
    if (!res.ok) {
      let msg = `${res.status}`;
      try { const t = await res.text(); try { const j = JSON.parse(t); msg = j.error?.message || j.error || t; } catch { msg = t || msg; } } catch { /* ignore */ }
      const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
      err.status = res.status;
      throw err;
    }
    return res;
  }

  // replay: the id of a reply the server kept (an adopted turn): read again instead of asked for.
  async function streamCloud(s, m, model, messages, tools, signal, replay = '', opts = {}) {
    // A model server that is up without its model in memory (Strata, LM Studio) loads it now, which can take minutes: the
    // chat says so until the first words come, as for Ollama.
    const cold = !replay && isLocalModel(model) && model.loaded === false;
    if (cold) { m.loadingModel = model.label || model.name; if (!m.detached) { updateMessageEl(s, m); renderLiveHint(s); } }
    const wire = (Object.hasOwn(PROVIDER_MAP, model.provider) && PROVIDER_MAP[model.provider]?.wire) || 'openai';
    try {
      if (wire === 'anthropic') await streamAnthropic(s, m, model, messages, tools, signal, replay, opts);
      else if (wire === 'responses') await streamResponses(s, m, model, messages, tools, signal, replay, opts);
      else await streamOpenAI(s, m, model, messages, tools, signal, replay, opts);
    } finally { delete m.loadingModel; }
    if (cold) loadModels(true, { fast: true }).catch(() => {}); // the model menu says it is loaded now
    noteUsage(s, m, model);
  }
  // A reply's tokens added to its chat (a helper's count for the chat that sent it) and to the running turn. Titles
  // and summaries (complete(), no chat id) are not counted.
  function noteUsage(s, m, model) {
    if (!m.usage || !s?.id) return;
    const chat = s.subagent ? chatOf(s.id) || s : s;
    chat.usage = addUsage(chat.usage, m.usage);
    chat.usageByModel = addModelUsage(chat.usageByModel, model, m.usage);
    const run = state.running.get(chat.id);
    if (run) run.usage = addUsage(run.usage, m.usage);
    hooks.emit('usage', { chat, usage: m.usage, total: chat.usage, model: { provider: model.provider, name: model.name } });
  }
  // A tool call the provider sent without an id gets one from its reply and its place in it: the same every time the
  // reply is read, so a turn picked up from the server (which reads it again) finds the run it already started.
  const callIdFor = (m, n) => `${m.id}.c${n}`;
  const cloudPost = (model, path, payload, signal, extra = {}) => postStream('/api/llm/cloud', { provider: model.provider, path, payload }, signal, { ...(state.current?.id ? telemetryHeaders(state.current) : {}), ...extra });
  // A turn's model request whose reply the server keeps (public/ui/turnhost.js): its chat, message and stream id.
  function durableFor(s, m) {
    const run = s?.id && !s.subagent && !m?.detached ? state.running.get(s.id) : null;
    if (!run?.durable) return {};
    const d = durableHeaders(s.id, m);
    if (!d.id) return {};
    run.streamId = d.id;
    return { ...telemetryHeaders(s), ...d.headers };
  }

  async function* sseData(res) {
    for await (const line of readLines(res)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      try { yield JSON.parse(data); } catch { /* keep-alive or partial line */ }
    }
  }

  // Anthropic Messages API: Anthropic and MiniMax. Converts the Chat Completions history built above (public/wire.js,
  // shared with the CLI). Effort Low/Medium/High turns thinking on with a budget; its thinking blocks are kept on the
  // reply (thinkingBlocks) and sent back with it, which the API needs when that reply called tools.
  async function streamAnthropic(s, m, model, messages, tools, signal, replay = '', opts = {}) {
    let rawText = ''; const put = (t) => { if (opts.reactView) { rawText += t; opts.reactView(rawText); } else m.content += t; }; // ReAct: show the thought/final, not the raw JSON
    const { system, messages: msgs } = toAnthropic(messages);
    const payload = { model: model.name, max_tokens: model.maxOut || 16384, stream: true, messages: msgs };
    if (system) payload.system = system;
    if (tools.length) payload.tools = wireTools(tools, model).map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters }));
    stabilizePayload('anthropic', payload);
    const post = async (p) => {
      fitThinking(p);
      try { return await cloudPost(model, '/v1/messages', p, signal, durableFor(s, m)); }
      catch (e) {
        if (!/max_tokens/i.test(e.message) || p.max_tokens <= 4096 || p.thinking) throw e;
        p.max_tokens = model.maxOut = 4096; // older models allow fewer output tokens
        return cloudPost(model, '/v1/messages', p, signal, durableFor(s, m));
      }
    };
    const res = replay ? await replayStream(replay, signal) : await withEffort(model, payload, effortParams('anthropic', model, effortFor(s)), post);
    const blocks = []; let raw = {};
    for await (const j of sseData(res)) {
      if (j.type === 'error') throw new Error(j.error?.message || 'API error');
      if (j.type === 'message_start') raw = { ...(j.message?.usage || {}) };
      else if (j.type === 'content_block_start') { const b = j.content_block || {}; blocks[j.index] = { type: b.type, id: b.id, name: b.name, json: '', thinking: '', signature: '', data: b.data }; if (b.type === 'text' && b.text) put(b.text); }
      else if (j.type === 'content_block_delta') {
        const d = j.delta || {};
        if (d.type === 'text_delta') put(d.text || '');
        else if (d.type === 'thinking_delta') { m.reasoning += d.thinking || ''; if (blocks[j.index]) blocks[j.index].thinking += d.thinking || ''; }
        else if (d.type === 'signature_delta' && blocks[j.index]) blocks[j.index].signature += d.signature || '';
        else if (d.type === 'input_json_delta' && blocks[j.index]) blocks[j.index].json += d.partial_json || '';
      } else if (j.type === 'message_delta') {
        if (j.delta?.stop_reason) m.stopReason = j.delta.stop_reason;
        if (j.usage) raw = { ...raw, ...j.usage };
      }
      m.usage = usageFrom('anthropic', raw);
      scheduleUpdate(s, m);
    }
    m.toolCalls = blocks.filter((b) => b?.type === 'tool_use').map((b, i) => ({ id: b.id || callIdFor(m, i), name: b.name, args: parseArgs(b.json) }));
    const thought = blocks.filter((b) => b?.type === 'thinking' && b.signature).map((b) => ({ type: 'thinking', thinking: b.thinking, signature: b.signature }))
      .concat(blocks.filter((b) => b?.type === 'redacted_thinking' && b.data).map((b) => ({ type: 'redacted_thinking', data: b.data })));
    if (thought.length) m.thinkingBlocks = thought;
  }

  // OpenAI Responses API: Meta (Llama API).
  async function streamResponses(s, m, model, messages, tools, signal, replay = '', opts = {}) {
    let raw = ''; const put = (t) => { if (opts.reactView) { raw += t; opts.reactView(raw); } else m.content += t; }; // ReAct: show the thought/final, not the raw JSON
    const { instructions, input } = toResponses(messages);
    const payload = { model: model.name, input, stream: true };
    if (instructions) payload.instructions = instructions;
    if (tools.length) payload.tools = wireTools(tools, model).map((t) => ({ type: 'function', name: t.function.name, description: t.function.description, parameters: t.function.parameters }));
    stabilizePayload('responses', payload);
    const post = (p) => cloudPost(model, '/responses', p, signal, durableFor(s, m));
    const res = replay ? await replayStream(replay, signal) : await withEffort(model, payload, effortParams('responses', model, effortFor(s)), post);
    const calls = new Map();
    for await (const j of sseData(res)) {
      switch (j.type) {
        case 'response.output_text.delta': put(j.delta || ''); break;
        case 'response.reasoning_summary_text.delta': case 'response.reasoning_text.delta': m.reasoning += j.delta || ''; break;
        case 'response.output_item.added': case 'response.output_item.done':
          if (j.item?.type === 'function_call') { const c = calls.get(j.item.id) || { args: '' }; calls.set(j.item.id, { id: j.item.call_id || j.item.id, name: j.item.name || c.name, args: j.item.arguments || c.args }); }
          break;
        case 'response.function_call_arguments.delta': { const c = calls.get(j.item_id); if (c) c.args += j.delta || ''; break; }
        case 'response.completed': case 'response.incomplete': {
          const u = j.response?.usage; if (u) m.usage = usageFrom('responses', u);
          if (j.type === 'response.incomplete' && j.response?.incomplete_details?.reason === 'max_output_tokens') m.stopReason = 'length';
          else if (j.response?.status === 'incomplete') m.stopReason = 'length';
          break;
        }
        case 'response.failed': case 'error': throw new Error(j.response?.error?.message || j.error?.message || j.message || 'API error');
        default: break;
      }
      scheduleUpdate(s, m);
    }
    m.toolCalls = [...calls.values()].filter((c) => c.name).map((c, i) => ({ id: c.id || callIdFor(m, i), name: c.name, args: parseArgs(c.args) }));
  }

  // Tool calls written as text ({"name": ..., "arguments": ...}, or a bare "find_guide good-ui") become real calls
  // (rescueTextCalls in toolrepair.js, shared with the CLI). Other harnesses' names count too.
  function rescueTextToolCalls(m, tools) {
    let k = m.toolCalls.length;
    const r = rescueTextCalls(m.content, tools.map((t) => t.function), (tools.later || []).map((t) => t.function), () => callIdFor(m, k++));
    if (!r) return;
    m.toolCalls.push(...r.calls);
    m.content = r.text;
  }

  // ReAct (public/react.js): a model without the tools capability writes one JSON decision per reply. The stream shows
  // only its thought or final words (reactStreamView), never the raw JSON; when the reply ends the decision becomes a
  // normal reply (reasoning = thought, toolCalls, or content = final), so approvals, guards, cards and checks all work
  // unchanged. One repair request for an unreadable reply, then the text is taken as the answer.
  async function streamReact(s, reply, model, messages, tools, signal, replay = '') {
    const names = tools.map((t) => t.function.name);
    let raw = '';
    // The thought goes where a thinking model's goes, the answer where an answer goes, so nothing jumps when it ends.
    const view = (text) => { raw = text; const v = reactStreamView(text); reply.reasoning = v.thought || ''; reply.content = v.final || ''; scheduleUpdate(s, reply); };
    const stream = model.provider === 'ollama' ? streamOllama : streamCloud;
    const opts = { reactView: view };
    // Cut off on the way: half a decision is no start for the rest of one, so the next try begins again.
    try { await stream(s, reply, model, messages, [], signal, replay, opts); } catch (e) { reply.reasoning = ''; reply.content = ''; throw e; }
    let d = parseReact(raw, names);
    if (d.problem) {
      const first = raw; raw = '';
      await stream(s, reply, model, [...messages, { role: 'assistant', content: first }, { role: 'user', content: REACT_REPAIR_NOTE }], [], signal, '', opts);
      d = parseReact(raw, names);
    }
    reply.reasoning = d.thought || '';
    if (d.problem && !d.calls?.length) { reply.content = raw.trim(); reply.toolCalls = []; return; } // unreadable twice: the text is the answer
    if (d.final != null) { reply.content = d.final; reply.toolCalls = []; return; }
    reply.content = '';
    reply.toolCalls = d.calls.map((c, i) => ({ id: callIdFor(reply, i), name: c.name, args: c.args || {} }));
  }

  async function complete(model, messages, opts = {}) {
    // Non-streaming helper for titles, summaries and the JSON behind Office files.
    if (isVirtualModel(model)) model = physicalModelFor(state.current) || physicalModels()[0];
    if (!model) throw new Error('No model available yet. Add an API key in Settings → Models & Keys, or start Ollama.');
    if (model.provider === 'ollama') {
      // The window this model already runs with in the current chat, so a title or a summary never reloads it.
      const payload = { model: model.name, messages, stream: false, keep_alive: OLLAMA_KEEP, options: { num_ctx: opts.numCtx || Math.min(ollamaCap(model), Math.max(ollamaCtx(null, model, messages, []), state.current?.ollamaCtx || 0)), ...(opts.max ? { num_predict: opts.max, temperature: 0.2 } : {}) } };
      ollamaLoaded.set(model.name, payload.options.num_ctx);
      if (hasCap(model, 'thinking')) payload.think = false;
      if (opts.json) payload.format = 'json';
      const r = await api('/api/llm/ollama', { method: 'POST', body: JSON.stringify({ path: '/api/chat', method: 'POST', payload }), signal: opts.signal });
      return cleanAnswer(r.message?.content);
    }
    // Cloud: reuse the streaming code with a throwaway message.
    const m = { content: '', reasoning: '', toolCalls: [], detached: true };
    await streamCloud({ id: '' }, m, model, messages, [], opts.signal);
    return cleanAnswer(m.content);
  }

  return {
    callIdFor, cloudPost, complete, durableFor, noteUsage, postStream, readLines, rescueTextToolCalls, sseData,
    streamCloud, streamReact,
  };
}
