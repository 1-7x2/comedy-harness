// Meaning on top of the word search (roadmap 97): when Ollama ALREADY has a small embedding model on this PC, the
// recall results are re-ranked by how close each chat is to what was asked. Nothing is downloaded for it and nothing
// leaves the PC; without Ollama or an embedding model the plain word search stands, silently and fast (short
// timeouts, cached detection). Chat vectors are cached in DATA (recall-vectors.json), bounded, and a chat is
// embedded again only when it changed. Every failure falls back to the order the word search gave.
import fs from 'node:fs';
import path from 'node:path';

// What an embedding model looks like in /api/tags: its capabilities say "embedding", or its family is a known
// embedding one (nomic-bert, bert, mxbai…). A name that only hints at it is checked with /api/show, at most 3.
const EMBED_FAMILY = /^(nomic-bert|bert|mxbai|all-minilm|snowflake-arctic-embed|bge-m3|bge|embeddinggemma|granite-embedding|paraphrase-multilingual|jina-embeddings|qwen3-embedding|e5|gte)/i;
const EMBED_NAME = /(embed|minilm|nomic|mxbai|bge|arctic|e5[-_]|gte[-_])/i;
const MAX_VECTORS = 150; // a small cache: the chats looked at most recently, their vectors rounded to 4 decimals

export function createRecallEmbed({ baseUrl, dataDir, fetchImpl = fetch, now = () => Date.now(), detectTimeoutMs = 1200, embedTimeoutMs = 4000, log = () => {} }) {
  const url = () => String(typeof baseUrl === 'function' ? baseUrl() : baseUrl || '').replace(/\/$/, '');
  let detected = null; // { at, model, base }: a found model is kept 10 minutes, "none" 1 minute
  let cache = null; // { model, base, chats: { id: { updated, used, vec } } }
  const cacheFile = path.join(dataDir, 'recall-vectors.json');

  async function getJson(p, body, timeoutMs) {
    const r = await fetchImpl(`${url()}${p}`, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }

  async function detectModel() {
    const base = url();
    if (!base) return null;
    if (detected && detected.base === base && now() - detected.at < (detected.model ? 600000 : 60000)) return detected.model;
    let model = null;
    try {
      const j = await getJson('/api/tags', null, detectTimeoutMs);
      const models = Array.isArray(j?.models) ? j.models : [];
      const shows = [];
      for (const m of models) {
        if ((Array.isArray(m?.capabilities) ? m.capabilities : []).includes('embedding')) { model = m.name; break; }
        const fams = [m?.details?.family, ...(m?.details?.families || [])].filter(Boolean);
        if (fams.some((f) => EMBED_FAMILY.test(String(f)))) { model = m.name; break; }
        if (EMBED_NAME.test(String(m?.name || '')) && shows.length < 3) shows.push(m.name);
      }
      for (const name of model ? [] : shows) {
        try { const s = await getJson('/api/show', { model: name }, detectTimeoutMs); if ((Array.isArray(s?.capabilities) ? s.capabilities : []).includes('embedding')) { model = name; break; } } catch { /* not sure: the plain search stands */ }
      }
    } catch { /* Ollama not running: the plain search stands */ }
    detected = { at: now(), model, base };
    return model;
  }

  function loadCache(model) {
    if (cache && cache.model === model && cache.base === url()) return cache;
    let chats = {};
    try { const j = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); if (j?.model === model && j?.chats && typeof j.chats === 'object') chats = j.chats; } catch { /* first time, or another model's */ }
    cache = { model, base: url(), chats };
    return cache;
  }
  function saveCache(c) {
    try {
      const ids = Object.keys(c.chats);
      if (ids.length > MAX_VECTORS) for (const id of ids.sort((a, b) => (c.chats[a].used || 0) - (c.chats[b].used || 0)).slice(0, ids.length - MAX_VECTORS)) delete c.chats[id];
      fs.writeFileSync(cacheFile, JSON.stringify({ model: c.model, chats: c.chats }));
    } catch (e) { log(`recall vectors not saved: ${e.message}`); }
  }

  // What a chat is about, for its vector: its title and its first and last few messages, kept short.
  function chatText(s) {
    const msgs = (s.messages || []).filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content);
    const picked = msgs.length <= 6 ? msgs : [...msgs.slice(0, 3), ...msgs.slice(-3)];
    return [s.title || '', ...picked.map((m) => m.content)].join('\n').replace(/\s+/g, ' ').trim().slice(0, 1500);
  }
  const cosine = (a, b) => {
    let dot = 0; let na = 0; let nb = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  };

  // results: recallChats' best first; sessions: the chats they came from; query: what was asked. The same list comes
  // back when there is no embedding model, or anything fails: the word search's order is never made worse by this.
  async function rerank(results, sessions, query) {
    if (!Array.isArray(results) || results.length < 2 || !String(query || '').trim()) return results;
    const model = await detectModel();
    if (!model) return results;
    try {
      const c = loadCache(model);
      const byId = new Map((sessions || []).map((s) => [s.id, s]));
      const need = results.filter((r) => { const s = byId.get(r.id); const hit = c.chats[r.id]; return s && (!hit || hit.updated !== (s.updated || 0)); });
      const texts = [String(query), ...need.map((r) => chatText(byId.get(r.id)))];
      const j = await getJson('/api/embed', { model, input: texts }, embedTimeoutMs);
      const vecs = j?.embeddings;
      if (!Array.isArray(vecs) || vecs.length !== texts.length || !Array.isArray(vecs[0])) return results;
      const qv = vecs[0];
      need.forEach((r, i) => { const s = byId.get(r.id); c.chats[r.id] = { updated: s.updated || 0, used: now(), vec: vecs[i + 1].map((x) => Math.round(Number(x) * 10000) / 10000) }; });
      const scored = results.map((r) => { const hit = c.chats[r.id]; if (!hit || !Array.isArray(hit.vec)) return null; hit.used = now(); return { r, sim: cosine(qv, hit.vec) }; }).filter(Boolean);
      if (scored.length !== results.length) return results;
      saveCache(c);
      return scored.sort((a, b) => b.sim - a.sim).map((x) => x.r);
    } catch { return results; } // embedding failed: the plain order stands
  }
  return { rerank, detectModel };
}
