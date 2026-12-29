// External Messaging Channels Adapter Interface & Registry (Step 34).
// Plugins, extensions and sidecars register channel adapters implementing:
//   - receive(message) / inbound dispatch
//   - reply(conversationId, text, opts)
//   - approval_prompt(request) -> Promise<{ decision: 'allow'|'deny'|'always', by?: string }>
// Includes an in-memory test adapter (`createMemoryChannelAdapter`) requiring no external tokens.
import crypto from 'node:crypto';
import path from 'node:path';

const ID_RE = /^[a-zA-Z0-9_.:-]{1,64}$/;
const MAX_HISTORY = 200;

export function createChannelRegistry({
  onReceive = null,
  log = (msg) => console.error(`[channels] ${msg}`),
} = {}) {
  const adapters = new Map(); // id -> adapter wrapper
  const listeners = new Set();
  if (typeof onReceive === 'function') listeners.add(onReceive);
  const pendingApprovals = new Map(); // approvalId -> { id, channelId, tool, args, reason, conversationId, sessionId, at, resolve, timer }
  const notesByWs = new Map(); // wsKey -> [string]
  const history = [];

  const wsKey = (ws) => (ws ? path.resolve(String(ws)).toLowerCase() : '');

  function pushHistory(entry) {
    history.push(entry);
    if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
  }

  async function dispatchIncoming(channelId, message = {}) {
    const id = String(channelId || '');
    const entry = adapters.get(id);
    if (!entry) throw new Error(`Unknown channel "${id}".`);
    const msg = {
      id: String(message.id || `msg_${crypto.randomBytes(6).toString('hex')}`),
      channelId: id,
      channelName: entry.name,
      conversationId: String(message.conversationId || message.chatId || 'default'),
      sender: String(message.sender || message.from || 'user'),
      text: String(message.text ?? message.content ?? '').slice(0, 32_000),
      workspace: String(message.workspace || ''),
      sessionId: String(message.sessionId || ''),
      attachments: Array.isArray(message.attachments) ? message.attachments : [],
      meta: message.meta && typeof message.meta === 'object' ? message.meta : {},
      ts: Number(message.ts) || Date.now(),
    };
    pushHistory({ direction: 'in', ...msg });
    const k = wsKey(msg.workspace);
    const formatted = `[Channel ${entry.name} (${msg.sender} in ${msg.conversationId})]: ${msg.text}`;
    const q = notesByWs.get(k) || [];
    q.push(formatted);
    if (q.length > 25) q.splice(0, q.length - 25);
    notesByWs.set(k, q);

    const results = [];
    for (const fn of listeners) {
      try {
        results.push(await fn(msg, entry.adapter));
      } catch (e) {
        log(`onReceive error on "${id}": ${e.message}`);
        results.push({ error: e.message });
      }
    }
    return { ok: true, message: msg, results };
  }

  return {
    register(adapter) {
      if (!adapter || typeof adapter !== 'object') throw new Error('Channel adapter must be an object.');
      const id = String(adapter.id || '').trim();
      if (!ID_RE.test(id)) throw new Error(`Invalid channel id "${id}".`);
      if (typeof adapter.reply !== 'function') throw new Error(`Channel "${id}" must implement reply(conversationId, text, opts).`);
      if (typeof adapter.approval_prompt !== 'function') throw new Error(`Channel "${id}" must implement approval_prompt(request).`);
      const entry = {
        id,
        name: String(adapter.name || id),
        kind: String(adapter.kind || 'custom'),
        description: String(adapter.description || '').slice(0, 300),
        registeredAt: Date.now(),
        adapter,
      };
      adapters.set(id, entry);
      if (typeof adapter.bindRegistry === 'function') {
        try { adapter.bindRegistry({ dispatchIncoming: (m) => dispatchIncoming(id, m), resolveApproval: (aid, dec) => this.resolveApproval(aid, dec) }); }
        catch (e) { log(`bindRegistry error for "${id}": ${e.message}`); }
      }
      return { id: entry.id, name: entry.name, kind: entry.kind, description: entry.description };
    },

    async unregister(id) {
      const entry = adapters.get(String(id || ''));
      if (!entry) return false;
      adapters.delete(entry.id);
      for (const p of [...pendingApprovals.values()]) {
        if (p.channelId === entry.id) p.resolve({ decision: 'deny', by: 'unregistered' });
      }
      if (typeof entry.adapter.stop === 'function') {
        try { await entry.adapter.stop(); } catch (e) { log(`stop error for "${entry.id}": ${e.message}`); }
      }
      return true;
    },

    get(id) {
      return adapters.get(String(id || ''))?.adapter || null;
    },

    list() {
      return [...adapters.values()].map((e) => ({
        id: e.id,
        name: e.name,
        kind: e.kind,
        description: e.description,
        registeredAt: e.registeredAt,
        status: typeof e.adapter.status === 'function' ? e.adapter.status() : { connected: true },
        pendingApprovals: [...pendingApprovals.values()].filter((p) => p.channelId === e.id).length,
      }));
    },

    onReceive(fn) {
      if (typeof fn !== 'function') throw new Error('onReceive expects a function.');
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    async receive(channelId, message) {
      const entry = adapters.get(String(channelId || ''));
      if (!entry) throw new Error(`Unknown channel "${channelId}".`);
      if (typeof entry.adapter.receive === 'function') {
        const transformed = await entry.adapter.receive(message);
        if (transformed && typeof transformed === 'object') return dispatchIncoming(entry.id, transformed);
      }
      return dispatchIncoming(entry.id, message);
    },

    dispatchIncoming,

    async reply(channelId, conversationId, text, opts = {}) {
      const entry = adapters.get(String(channelId || ''));
      if (!entry) throw new Error(`Unknown channel "${channelId}".`);
      const out = await entry.adapter.reply(String(conversationId || 'default'), String(text ?? ''), opts);
      pushHistory({ direction: 'out', channelId: entry.id, conversationId: String(conversationId || 'default'), text: String(text ?? '').slice(0, 32_000), ts: Date.now() });
      return { ok: true, channelId: entry.id, result: out };
    },

    async requestApproval(channelId, request = {}, { timeoutMs = 300_000 } = {}) {
      const entry = adapters.get(String(channelId || ''));
      if (!entry) throw new Error(`Unknown channel "${channelId}".`);
      const id = String(request.id || `chap_${crypto.randomBytes(6).toString('hex')}`);
      const reqObj = {
        id,
        channelId: entry.id,
        tool: String(request.tool || ''),
        args: request.args && typeof request.args === 'object' ? request.args : {},
        reason: String(request.reason || ''),
        conversationId: String(request.conversationId || 'default'),
        sessionId: String(request.sessionId || ''),
        at: Date.now(),
      };

      let settled = false;
      let finish;
      const externalPromise = new Promise((resolve) => {
        finish = (val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          pendingApprovals.delete(id);
          const norm = typeof val === 'boolean'
            ? { decision: val ? 'allow' : 'deny', by: entry.id }
            : (val && typeof val === 'object' && ['allow', 'deny', 'always'].includes(String(val.decision || '').toLowerCase()))
              ? { decision: String(val.decision).toLowerCase(), by: String(val.by || entry.id) }
              : { decision: 'deny', by: entry.id };
          resolve(norm);
        };
        const timer = setTimeout(() => finish({ decision: 'deny', by: 'timeout' }), Math.max(50, Number(timeoutMs) || 300_000));
        timer.unref?.();
        pendingApprovals.set(id, { ...reqObj, resolve: finish, timer });
      });

      Promise.resolve()
        .then(() => entry.adapter.approval_prompt(reqObj))
        .then((res) => { if (res !== undefined) finish(res); })
        .catch(() => finish({ decision: 'deny', by: 'error' }));

      return externalPromise;
    },

    resolveApproval(approvalId, decision, by = 'channel') {
      const p = pendingApprovals.get(String(approvalId || ''));
      if (!p) return false;
      const d = typeof decision === 'boolean' ? (decision ? 'allow' : 'deny') : String(decision || 'deny').toLowerCase();
      p.resolve({ decision: ['allow', 'deny', 'always'].includes(d) ? d : 'deny', by });
      return true;
    },

    pendingApprovals(channelId = '') {
      const out = [];
      for (const p of pendingApprovals.values()) {
        if (channelId && p.channelId !== channelId) continue;
        const { resolve, timer, ...pub } = p;
        out.push(pub);
      }
      return out;
    },

    takeNotes(workspace = '') {
      const k = wsKey(workspace);
      const out = [...(notesByWs.get('') || []), ...(k ? notesByWs.get(k) || [] : [])];
      notesByWs.delete('');
      if (k) notesByWs.delete(k);
      return out;
    },

    history(channelId = '', limit = 50) {
      const list = channelId ? history.filter((h) => h.channelId === channelId) : history;
      return list.slice(-Math.min(Math.max(Number(limit) || 50, 1), MAX_HISTORY));
    },
  };
}

// In-memory adapter for unit tests and local extension development (requires no external tokens).
export function createMemoryChannelAdapter({
  id = 'memory',
  name = 'In-Memory Channel',
  description = 'In-memory messaging channel adapter for testing and local workflows.',
  autoApprove = null, // null -> wait for respondApproval(); 'allow' | 'deny' | 'always' -> resolve immediately
} = {}) {
  const received = [];
  const sent = [];
  const prompts = [];
  const waitingPrompts = new Map();
  let bridge = null;

  return {
    id,
    name,
    kind: 'memory',
    description,
    received,
    sent,
    prompts,
    bindRegistry(b) {
      bridge = b;
    },
    status() {
      return { connected: true, received: received.length, sent: sent.length, pendingPrompts: waitingPrompts.size };
    },
    async receive(message) {
      const norm = { ...message, ts: Number(message?.ts) || Date.now() };
      received.push(norm);
      return norm;
    },
    async simulateReceive(message) {
      const norm = await this.receive(message);
      if (bridge) return bridge.dispatchIncoming(norm);
      return { ok: true, message: norm };
    },
    async reply(conversationId, text, opts = {}) {
      const entry = { conversationId: String(conversationId || 'default'), text: String(text ?? ''), opts, ts: Date.now() };
      sent.push(entry);
      return entry;
    },
    approval_prompt(request) {
      const rec = { ...request, resolved: null };
      prompts.push(rec);
      if (autoApprove) {
        rec.resolved = { decision: autoApprove, by: id };
        return Promise.resolve(rec.resolved);
      }
      return new Promise((resolve) => {
        waitingPrompts.set(request.id, (decision, by = id) => {
          rec.resolved = { decision, by };
          waitingPrompts.delete(request.id);
          resolve(rec.resolved);
        });
      });
    },
    respondApproval(promptId, decision = 'allow', by = id) {
      const fn = waitingPrompts.get(String(promptId || ''));
      if (fn) { fn(decision, by); return true; }
      if (bridge) return bridge.resolveApproval(promptId, decision);
      return false;
    },
  };
}
