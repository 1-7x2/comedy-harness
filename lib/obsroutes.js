// HTTP API routes for Step 24 (structured memory store + Auto-Dream) and Step 40
// (local telemetry spans + storage usage / retention GC).
// Kept in a dedicated module so server.js stays minimal.
import { selectMemoriesForPrompt, formatMemoriesPrompt } from '../public/memory.js';

export function createObsRoutes({
  send,
  readBody,
  getSettings,
  memoryStore,
  memoryDream,
  telemetry,
  retention,
  ID_RE = /^[A-Za-z0-9_-]{1,80}$/,
}) {
  return async function handleObsRoutes(req, res, url) {
    const p = url.pathname;
    const m = req.method;

    // ---- Step 24: structured memory store, BM25 retrieval & Auto-Dream consolidation
    if (p === '/api/memories/index' && m === 'GET') {
      const idx = await memoryStore.readIndex();
      return send(res, 200, {
        ...idx,
        consolidation: memoryDream.status(),
      });
    }
    if (p === '/api/memories/topic' && m === 'GET') {
      const name = String(url.searchParams.get('name') || '').trim();
      if (!name) return send(res, 400, { error: 'topic name is required' });
      try {
        return send(res, 200, await memoryStore.readTopic(name));
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
    }
    if (p === '/api/memories/retrieve' && m === 'POST') {
      const body = await readBody(req);
      const settings = getSettings?.() || {};
      const pick = selectMemoriesForPrompt(settings.memories || [], String(body?.query || ''), {
        workspace: String(body?.workspace || ''),
        scope: body?.scope || 'all',
        topK: Number(body?.topK) || 6,
        coreLimit: Number(body?.coreLimit) || 4,
        maxTotal: Number(body?.maxTotal) || 10,
      });
      return send(res, 200, {
        selected: pick.selected,
        core: pick.core,
        retrieved: pick.retrieved,
        totalAvailable: pick.totalAvailable,
        omitted: pick.omitted,
        prompt: formatMemoriesPrompt(pick.items, { omitted: pick.omitted }),
      });
    }
    if (p === '/api/memories/consolidate' && m === 'POST') {
      const body = await readBody(req);
      try {
        const result = await memoryDream.run({
          apply: !!body?.apply,
          dryRun: !!body?.dryRun,
          useModel: !!body?.useModel,
          model: String(body?.model || ''),
          staleDays: Number(body?.staleDays) || 90,
        });
        return send(res, 200, result);
      } catch (e) {
        return send(res, 200, { ok: false, error: e.message });
      }
    }

    // ---- Step 40: telemetry spans & timing waterfall
    if (p === '/api/telemetry' && m === 'GET') {
      const sessionId = String(url.searchParams.get('sessionId') || '').trim();
      if (sessionId) {
        if (!ID_RE.test(sessionId)) return send(res, 400, { error: 'bad sessionId' });
        const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 200));
        return send(res, 200, telemetry.getSession(sessionId, { limit }));
      }
      const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
      return send(res, 200, await telemetry.getSummary({ days }));
    }
    if (p === '/api/telemetry' && m === 'POST') {
      const body = await readBody(req);
      const sessionId = String(body?.sessionId || '').trim();
      if (!ID_RE.test(sessionId)) return send(res, 400, { error: 'bad sessionId' });
      const spans = Array.isArray(body?.spans) ? body.spans : (body?.span ? [body.span] : []);
      const recorded = telemetry.recordSpans(sessionId, spans);
      return send(res, 200, { ok: true, recorded: recorded.length });
    }

    // ---- Step 40: unified storage usage & retention GC
    if (p === '/api/storage' && m === 'GET') {
      const daysParam = url.searchParams.get('retentionDays');
      const info = await retention.usage({
        ...(daysParam ? { retentionDays: Number(daysParam) } : {}),
      });
      return send(res, 200, info);
    }
    if (p === '/api/storage/clean' && m === 'POST') {
      const body = await readBody(req);
      const resClean = await retention.clean({
        ...(body?.retentionDays !== undefined ? { retentionDays: Number(body.retentionDays) } : {}),
        dryRun: !!body?.dryRun,
        categories: Array.isArray(body?.categories) ? body.categories : null,
      });
      return send(res, 200, resClean);
    }

    return false;
  };
}
