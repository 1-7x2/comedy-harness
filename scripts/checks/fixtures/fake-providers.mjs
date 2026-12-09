// Stand-ins for the cloud providers' wire formats, as their public API references describe them, for the provider
// check (roadmap Step 20) without real keys. Each speaks its provider's stream the way the real one does, with its
// known differences:
//   /openai/chat/completions      Chat Completions SSE: tool call arguments split over chunks (with index), usage in a
//                                 last chunk with no choices, cached tokens in prompt_tokens_details. A model that takes
//                                 no reasoning_effort (gpt-4.1-mini) answers 400, as OpenAI does.
//   /google/chat/completions      Gemini's OpenAI-compatible endpoint: the whole tool call in one chunk with no index,
//                                 usage in the chunk with finish_reason.
//   /openrouter/chat/completions  ": OPENROUTER PROCESSING" comment lines, and the cost in usage.
//   /anthropic/v1/messages        Messages SSE: message_start usage, a tool_use block with input_json_delta parts,
//                                 thinking blocks with a signature when thinking is on, cache_read_input_tokens.
//   /meta/responses               Responses API SSE: function_call items, argument deltas by item id, usage with
//                                 input_tokens_details.cached_tokens in response.completed.
import http from 'node:http';

const sse = (res, events, { comments = false } = {}) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const e of events) {
    if (comments) res.write(': OPENROUTER PROCESSING\n\n');
    res.write(e === '[DONE]' ? 'data: [DONE]\n\n' : `${e.event ? `event: ${e.event}\n` : ''}data: ${JSON.stringify(e.data ?? e)}\n\n`);
  }
  res.end();
};
const hasToolResult = (b) => (b.messages || b.input || []).some((m) => m.role === 'tool' || m.type === 'function_call_output' || (Array.isArray(m.content) && m.content.some((c) => c.type === 'tool_result')));
const sysText = (b) => JSON.stringify(b.system || b.instructions || (b.messages || []).find((m) => m.role === 'system')?.content || '');
const ANSWER = 'It is sunny and 21 °C in Paris.';

export function startFakeProviders() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = ''; req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      requests.push({ url: req.url, headers: req.headers, body });
      const second = hasToolResult(body);
      const longStart = sysText(body).length > 4000; // the check's long, unchanging start
      if (req.url === '/openai/chat/completions' || req.url === '/openrouter/chat/completions') {
        const router = req.url.startsWith('/openrouter');
        if (body.reasoning_effort && body.model === 'gpt-4.1-mini') { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: "Unrecognized request argument supplied: reasoning_effort", type: 'invalid_request_error' } })); return; }
        const usage = { prompt_tokens: 1700, completion_tokens: second ? 12 : 18, prompt_tokens_details: { cached_tokens: second && longStart ? 1536 : 0 }, ...(router ? { cost: 0.00042 } : {}) };
        const id = 'chatcmpl-1';
        const chunks = second
          ? [...ANSWER.split(' ').map((w, i) => ({ id, choices: [{ index: 0, delta: { content: `${i ? ' ' : ''}${w}` } }] })), { id, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }]
          : [{ id, choices: [{ index: 0, delta: { role: 'assistant', content: 'Let me check.' } }] },
            { id, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_abc', type: 'function', function: { name: 'get_weather', arguments: '' } }] } }] },
            { id, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{"ci' } }] } }] },
            { id, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: 'ty":"Paris"}' } }] } }] },
            { id, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }];
        sse(res, [...chunks, { id, choices: [], usage }, '[DONE]'], { comments: router });
        return;
      }
      if (req.url === '/google/chat/completions') {
        const usage = { prompt_tokens: 1650, completion_tokens: 9, total_tokens: 1659, prompt_tokens_details: { cached_tokens: second && longStart ? 1024 : 0 } };
        const chunks = second
          ? [{ choices: [{ index: 0, delta: { role: 'assistant', content: 'Sunny, ' } }] }, { choices: [{ index: 0, delta: { content: '21 °C.' }, finish_reason: 'stop' }], usage }]
          : [{ choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ id: 'gem-1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Paris"}' } }] }, finish_reason: 'tool_calls' }], usage }];
        sse(res, [...chunks, '[DONE]']);
        return;
      }
      if (req.url === '/anthropic/v1/messages') {
        const ev = (type, data) => ({ event: type, data: { type, ...data } });
        const thinking = body.thinking?.type === 'enabled';
        const evs = [ev('message_start', { message: { id: 'msg_1', role: 'assistant', usage: { input_tokens: 40, cache_read_input_tokens: second && longStart ? 1500 : 0, cache_creation_input_tokens: 0, output_tokens: 1 } } })];
        let i = 0;
        if (thinking) evs.push(ev('content_block_start', { index: i, content_block: { type: 'thinking', thinking: '' } }), ev('content_block_delta', { index: i, delta: { type: 'thinking_delta', thinking: 'The user wants the weather.' } }), ev('content_block_delta', { index: i, delta: { type: 'signature_delta', signature: 'sig123' } }), ev('content_block_stop', { index: i++ }));
        if (second) {
          evs.push(ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }));
          for (const w of ANSWER.split(' ')) evs.push(ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: `${w} ` } }));
          evs.push(ev('content_block_stop', { index: i }), ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 14 } }));
        } else {
          evs.push(ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }), ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: 'Checking the weather.' } }), ev('content_block_stop', { index: i++ }));
          evs.push(ev('content_block_start', { index: i, content_block: { type: 'tool_use', id: 'toolu_01', name: 'get_weather', input: {} } }), ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: '{"city": "Pa' } }), ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: 'ris"}' } }), ev('content_block_stop', { index: i }));
          evs.push(ev('message_delta', { delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 33 } }));
        }
        evs.push(ev('message_stop', {}));
        sse(res, evs);
        return;
      }
      if (req.url === '/meta/responses') {
        const ev = (type, data) => ({ event: type, data: { type, ...data } });
        const usage = { input_tokens: 1700, output_tokens: second ? 11 : 20, input_tokens_details: { cached_tokens: second && longStart ? 1280 : 0 } };
        const evs = second
          ? [...ANSWER.split(' ').map((w) => ev('response.output_text.delta', { delta: `${w} ` }))]
          : [ev('response.output_item.added', { item: { type: 'function_call', id: 'fc_1', call_id: 'call_meta', name: 'get_weather', arguments: '' } }),
            ev('response.function_call_arguments.delta', { item_id: 'fc_1', delta: '{"city":' }),
            ev('response.function_call_arguments.delta', { item_id: 'fc_1', delta: '"Paris"}' }),
            ev('response.output_item.done', { item: { type: 'function_call', id: 'fc_1', call_id: 'call_meta', name: 'get_weather', arguments: '{"city":"Paris"}' } })];
        sse(res, [...evs, ev('response.completed', { response: { status: 'completed', usage } })]);
        return;
      }
      res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":{"message":"not found"}}');
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, requests, close: () => server.close() })));
}
