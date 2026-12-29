// Ollama's models, moved out of server.js: the list, getting one, deleting one, taking one out of memory.
import { watchOllamaPull } from './downloads.js';

export function createOllamaCalls({ getSettings }) {
  // Local Ollama model management (shared by modelCatalog, /api/llm/ollama and the terminal CLI).
  function ollamaBaseUrl() {
    return String(getSettings().ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
  }
  async function ollamaModels({ timeout = 4000 } = {}) {
    const url = ollamaBaseUrl();
    try {
      const [tagsRes, psRes] = await Promise.all([
        fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(timeout) }),
        fetch(`${url}/api/ps`, { signal: AbortSignal.timeout(Math.min(timeout, 2500)) }).catch(() => null),
      ]);
      if (!tagsRes.ok) throw new Error(`HTTP ${tagsRes.status}`);
      const tags = await tagsRes.json();
      const ps = psRes?.ok ? await psRes.json().catch(() => ({ models: [] })) : { models: [] };
      const loadedMap = new Map();
      for (const p of ps.models || []) {
        if (p?.name) loadedMap.set(p.name, p);
        if (p?.model) loadedMap.set(p.model, p);
      }
      const models = (tags.models || []).filter((x) => x?.name).map((x) => {
        const run = loadedMap.get(x.name) || loadedMap.get(x.model) || null;
        return {
          name: x.name,
          size: Number(x.size) || 0,
          params: x.details?.parameter_size || '',
          quant: x.details?.quantization_level || '',
          family: x.details?.family || '',
          loaded: Boolean(run),
          sizeVram: Number(run?.size_vram) || 0,
        };
      }).sort((a, b) => a.name.localeCompare(b.name));
      return { ok: true, url, models };
    } catch (e) {
      return { ok: false, url, error: String(e.cause?.code || e.message), models: [] };
    }
  }
  async function ollamaPull(name, { onProgress, signal } = {}) {
    const model = String(name || '').trim();
    if (!model) throw new Error('Model name is required.');
    const url = ollamaBaseUrl();
    const watch = watchOllamaPull(model);
    let status = 0;
    try {
      const res = await fetch(`${url}/api/pull`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, stream: true }),
        signal,
      });
      status = res.status;
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        let msg = txt.trim();
        try { msg = JSON.parse(txt)?.error || msg; } catch { /* plain text */ }
        throw new Error(msg || `HTTP ${res.status}`);
      }
      const dec = new TextDecoder();
      let buf = '';
      let sawSuccess = false;
      const handleLine = (line) => {
        const s = line.trim();
        if (!s) return;
        let j;
        try { j = JSON.parse(s); } catch { return; }
        if (j?.error) throw new Error(String(j.error));
        if (j?.status === 'success') sawSuccess = true;
        onProgress?.(j);
      };
      if (res.body) {
        for await (const chunk of res.body) {
          watch.chunk(chunk);
          buf += dec.decode(chunk, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            handleLine(line);
          }
        }
        buf += dec.decode();
        if (buf.trim()) handleLine(buf);
      }
      if (!sawSuccess) throw new Error('Ollama ended the pull before finishing.');
      watch.end(null, status);
      return { ok: true, model };
    } catch (e) {
      watch.end(signal?.aborted || e?.name === 'AbortError' ? 'stopped' : e, status);
      throw e;
    }
  }
  async function ollamaDelete(name) {
    const model = String(name || '').trim();
    if (!model) throw new Error('Model name is required.');
    const res = await fetch(`${ollamaBaseUrl()}/api/delete`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      let msg = txt.trim();
      try { msg = JSON.parse(txt)?.error || msg; } catch { /* plain text */ }
      throw new Error(msg || `HTTP ${res.status}`);
    }
    return { ok: true, model };
  }
  async function ollamaUnload(name) {
    const model = String(name || '').trim();
    if (!model) throw new Error('Model name is required.');
    const res = await fetch(`${ollamaBaseUrl()}/api/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, keep_alive: 0 }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      let msg = txt.trim();
      try { msg = JSON.parse(txt)?.error || msg; } catch { /* plain text */ }
      throw new Error(msg || `HTTP ${res.status}`);
    }
    return { ok: true, model };
  }

  return { ollamaDelete, ollamaModels, ollamaPull, ollamaUnload };
}
