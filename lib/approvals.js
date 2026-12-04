// Approvals the server holds. When a tool call needs the user's OK (public/approval.js), the page asks, then gets a
// one-time approval for exactly that call (POST /api/approvals) and sends it with the call; the server runs the call
// only with it. An approval is for one chat, one tool and the exact arguments the user saw, is used once, and ends
// after 15 minutes. Every approval is logged (approvals.jsonl in the data folder: when, which chat, what, who said
// yes: the user, "always allow", a hook or the Auto safety check). It replaces the plain "confirmed: true" the page
// used to send, which said nothing about what was approved.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const TTL = 15 * 60 * 1000;
const pending = new Map(); // id -> { sessionId, tool, hash, decision, by, at }
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v ?? null));
export const argsHash = (args) => crypto.createHash('sha1').update(stable(args || {})).digest('hex');
const short = (args) => { const s = JSON.stringify(args || {}); return s.length > 300 ? `${s.slice(0, 300)}…` : s; };

export function createApprovals(dataDir) {
  const file = path.join(dataDir, 'approvals.jsonl');
  const log = (entry) => {
    try {
      const st = fs.existsSync(file) ? fs.statSync(file) : null;
      if (st && st.size > 2 * 1024 * 1024) fs.renameSync(file, `${file}.old`); // keep the log small: one old copy
      fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
    } catch { /* the log is a record, never a reason to fail */ }
  };
  const sweep = () => { const now = Date.now(); for (const [id, a] of pending) if (now - a.at > TTL) pending.delete(id); };
  return {
    // decision: 'once' | 'always' | 'auto' | 'hook'
    issue({ sessionId = '', tool, args, decision = 'once', by = 'user' }) {
      sweep();
      const id = crypto.randomBytes(12).toString('hex');
      pending.set(id, { sessionId: String(sessionId), tool: String(tool), hash: argsHash(args), decision, by, at: Date.now() });
      log({ at: new Date().toISOString(), sessionId, tool, decision, by, args: short(args) });
      return id;
    },
    // True once, for the call it was made for.
    use(id, { sessionId = '', tool, args }) {
      sweep();
      const a = id && pending.get(String(id));
      if (!a) return false;
      if (a.tool !== String(tool) || a.hash !== argsHash(args) || (a.sessionId && a.sessionId !== String(sessionId))) return false;
      pending.delete(String(id));
      return true;
    },
    // The newest entries, newest first (for one chat, or all).
    recent({ sessionId = '', limit = 50 } = {}) {
      let lines = [];
      try { lines = fs.readFileSync(file, 'utf8').trim().split('\n'); } catch { return []; }
      const out = [];
      for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
        try { const e = JSON.parse(lines[i]); if (!sessionId || e.sessionId === sessionId) out.push(e); } catch { /* skip */ }
      }
      return out;
    },
  };
}
