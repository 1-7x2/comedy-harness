// The server's session runner (roadmap Step 19): it owns every running turn, whoever drives it.
//
// A window that runs a turn holds a lease on it (begin, then a beat every few seconds). Everything the turn has in
// flight lives on the server: the model's reply (lib/runtime/streams.js), the tool calls (lib/runtime/toolruns.js),
// and what the user sent while it worked (the inbox). When the window goes away (detach on pagehide, or the lease
// running out after a crash), the turn keeps going here, and the next window adopts it: it reads the reply again,
// joins the tool calls still running, takes the inbox, and drives the rest of the turn. Only one window drives a turn
// at a time; a window that lost its lease (another one adopted the turn) is told so at its next beat and lets go.
//
// Every change is written to DATA/runtime/turns.json before it is announced on the event bus (turn.* events). Turns a
// previous server left running count as interrupted: their streams are loaded back as cut (streams.js).
//
// Hook events go through here too (fireHook): the app's loop, the CLI's and the engine sessions all run the user's
// hooks through this one function, which records them with the turn and announces them (hook.fired).
import fs from 'node:fs';
import path from 'node:path';

export const TURN_STATES = Object.freeze(['running', 'detached', 'interrupted', 'stopping', 'ended']);
const SID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const RUNNER_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
export const isSessionId = (id) => typeof id === 'string' && SID_RE.test(id);
export const isRunnerId = (id) => typeof id === 'string' && RUNNER_RE.test(id);

export function createSessionRunner({
  file = '',
  publish = () => {},
  streams = null,
  toolRuns = null,
  runHooks = null, // async ({ event, workspace, sessionId, payload, skills }) => result
  leaseMs = 15000,
  adoptMaxMs = 30 * 60 * 1000, // a turn left alone longer than this is not picked up again by itself
  keepEndedMs = 24 * 60 * 60 * 1000,
  now = () => Date.now(),
} = {}) {
  const turns = new Map(); // sessionId -> turn

  // ---- on disk first, then on the bus
  function save() {
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, turns: [...turns.values()] }));
      fs.renameSync(tmp, file);
    } catch { /* memory only */ }
  }
  const view = (t) => (t ? { ...t, inbox: t.inbox.map((x) => ({ ...x })), hooks: t.hooks.slice(-20), leaseLeft: Math.max(0, t.leaseUntil - now()) } : null);
  const announce = (type, t, extra = {}) => { save(); try { publish(type, { sessionId: t.sessionId, turnId: t.turnId, state: t.state, runner: t.runner, step: t.step, messageId: t.messageId, ...extra }); } catch { /* the bus must not break a turn */ } };

  if (file) {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const t of Array.isArray(j?.turns) ? j.turns : []) {
        if (!isSessionId(t?.sessionId)) continue;
        if (t.state === 'ended' && now() - (t.endedAt || 0) > keepEndedMs) continue;
        // The server that ran these closed: what was in flight stopped with it.
        if (t.state === 'running' || t.state === 'detached' || t.state === 'stopping') { t.state = 'interrupted'; t.interruptedAt = now(); t.leaseUntil = 0; }
        turns.set(t.sessionId, { inbox: [], hooks: [], ...t });
      }
      save();
    } catch { /* first start */ }
  }

  const live = (t) => t && (t.state === 'running' || t.state === 'stopping') && t.leaseUntil > now();

  // A window starts driving a turn. Another window's live lease on the same chat refuses it.
  function begin({ sessionId, turnId = '', runner, model = null, messageId = '', mode = '', workspace = '' } = {}) {
    if (!isSessionId(sessionId) || !isRunnerId(runner)) return { ok: false, error: 'bad session or runner id' };
    const had = turns.get(sessionId);
    if (live(had) && had.runner !== runner) return { ok: false, conflict: true, turn: view(had) };
    const t = {
      sessionId, turnId: String(turnId || ''), runner, state: 'running', leaseUntil: now() + leaseMs,
      step: 0, messageId: String(messageId || ''), streamId: '', model: model && typeof model === 'object' ? { provider: String(model.provider || ''), name: String(model.name || '') } : null,
      mode: String(mode || ''), workspace: String(workspace || ''), startedAt: now(), updatedAt: now(), endedAt: 0, status: '', adoptions: 0,
      inbox: had && had.state !== 'ended' ? had.inbox.filter((x) => x.status === 'waiting') : [], hooks: [],
    };
    turns.set(sessionId, t);
    announce('turn.started', t, { model: t.model });
    return { ok: true, turn: view(t) };
  }

  // The driver's beat: renews its lease and says where the turn is. lost: another window has the turn now.
  function beat({ sessionId, runner, step, messageId, streamId } = {}) {
    const t = turns.get(sessionId);
    if (!t || t.state === 'ended') return { ok: false, gone: true };
    if (t.runner !== runner) return { ok: false, lost: true, runner: t.runner };
    if (t.state === 'detached' || t.state === 'interrupted') t.state = 'running';
    t.leaseUntil = now() + leaseMs; t.updatedAt = now();
    const moved = (Number.isInteger(step) && step !== t.step) || (messageId && messageId !== t.messageId);
    if (Number.isInteger(step)) t.step = step;
    if (typeof messageId === 'string' && messageId) t.messageId = messageId;
    if (typeof streamId === 'string' && streamId) t.streamId = streamId;
    if (moved) announce('turn.step', t); else save();
    return { ok: true, stopping: t.state === 'stopping', inbox: t.inbox.filter((x) => x.status === 'waiting').length };
  }

  function end({ sessionId, runner, status = 'done' } = {}) {
    const t = turns.get(sessionId);
    if (!t || t.state === 'ended') return { ok: true };
    if (runner && t.runner !== runner) return { ok: false, lost: true };
    t.state = 'ended'; t.status = String(status || 'done'); t.endedAt = now(); t.leaseUntil = 0;
    announce('turn.ended', t, { status: t.status });
    return { ok: true };
  }

  // The window is going away (pagehide, a reload): its turns go on without it, ready to be adopted at once.
  function detach({ runner } = {}) {
    let n = 0;
    for (const t of turns.values()) {
      if (t.runner !== runner || (t.state !== 'running' && t.state !== 'stopping')) continue;
      t.state = 'detached'; t.leaseUntil = 0; t.detachedAt = now(); n++;
      announce('turn.detached', t);
    }
    return { ok: true, detached: n };
  }

  const adoptableTurn = (t) => t && (t.state === 'detached' || ((t.state === 'running' || t.state === 'stopping') && t.leaseUntil <= now())) && now() - (t.updatedAt || t.startedAt) < adoptMaxMs;
  function adoptable({ runner = '' } = {}) {
    return [...turns.values()].filter((t) => adoptableTurn(t) && t.runner !== runner).map(view);
  }

  // A window takes a turn over: one adopter wins (the turn is its own from here). It gets everything still in flight.
  function adopt({ sessionId, runner } = {}) {
    if (!isRunnerId(runner)) return { ok: false, error: 'bad runner id' };
    const t = turns.get(sessionId);
    if (!t) return { ok: false, gone: true };
    if (t.runner === runner && live(t)) return { ok: true, turn: view(t), ...inFlight(t) };
    if (!adoptableTurn(t)) return { ok: false, busy: live(t), state: t.state };
    const from = t.runner;
    t.runner = runner; t.state = t.state === 'stopping' ? 'stopping' : 'running'; t.leaseUntil = now() + leaseMs; t.updatedAt = now(); t.adoptions = (t.adoptions || 0) + 1;
    announce('turn.adopted', t, { from });
    return { ok: true, turn: view(t), ...inFlight(t) };
  }
  function inFlight(t) {
    const stream = streams ? (t.streamId && streams.meta(t.streamId)) || streams.latestFor(t.sessionId, t.messageId) : null;
    const runs = toolRuns ? toolRuns.list(t.sessionId).filter((r) => !t.turnId || !r.turnId || r.turnId === t.turnId) : [];
    return { stream, toolRuns: runs };
  }

  // Stop, from any window: the reply and the tool calls stop here, on the server, whoever drives the turn.
  function stop({ sessionId } = {}) {
    const t = turns.get(sessionId);
    const streamsStopped = streams ? streams.stopSession(sessionId) : 0;
    const runsStopped = toolRuns ? toolRuns.stopSession(sessionId) : 0;
    if (t && t.state !== 'ended') {
      if (t.state === 'detached' || t.state === 'interrupted' || !live(t)) { t.state = 'ended'; t.status = 'stopped'; t.endedAt = now(); announce('turn.ended', t, { status: 'stopped' }); }
      else { t.state = 'stopping'; announce('turn.stopping', t); }
    }
    return { ok: true, streams: streamsStopped, toolRuns: runsStopped };
  }

  // The inbox: what the user sent while the turn worked (steer, inject), kept here so a window that adopts the turn
  // still has it. take() hands the waiting items to the driver once.
  function addInbox({ sessionId, kind = 'steer', payload = null } = {}) {
    if (!isSessionId(sessionId)) return { ok: false };
    let t = turns.get(sessionId);
    if (!t) { t = { sessionId, turnId: '', runner: '', state: 'ended', leaseUntil: 0, step: 0, messageId: '', streamId: '', model: null, startedAt: now(), updatedAt: now(), endedAt: now(), status: 'idle', inbox: [], hooks: [] }; turns.set(sessionId, t); }
    const item = { id: `in_${now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`, kind: String(kind).slice(0, 30), payload, status: 'waiting', at: now() };
    t.inbox.push(item);
    if (t.inbox.length > 100) t.inbox = t.inbox.slice(-100);
    announce('turn.inbox', t, { kind: item.kind, item: item.id });
    return { ok: true, item };
  }
  function takeInbox({ sessionId, runner = '', kinds = null } = {}) {
    const t = turns.get(sessionId);
    if (!t) return [];
    if (runner && t.runner && t.runner !== runner && live(t)) return [];
    const ks = kinds ? new Set(kinds) : null;
    const out = [];
    for (const x of t.inbox) if (x.status === 'waiting' && (!ks || ks.has(x.kind))) { x.status = 'taken'; x.takenAt = now(); out.push({ ...x }); }
    if (out.length) save();
    t.inbox = t.inbox.filter((x) => x.status === 'waiting' || now() - (x.takenAt || 0) < 60000);
    return out;
  }

  // The user's hooks, for every surface: run here, kept with the turn, announced on the bus.
  async function fireHook({ sessionId = '', event, workspace = '', payload = {}, skills = [], source = '' } = {}) {
    if (!runHooks || !event) return null;
    const t0 = now();
    let r = null; let error = '';
    try { r = await runHooks({ event, workspace, sessionId, payload, skills }); }
    catch (e) { error = String(e?.message || e); }
    const rec = { event: String(event), source: String(source || ''), at: t0, ms: now() - t0, ran: Number(r?.ran) || (Array.isArray(r?.results) ? r.results.length : 0), decision: r?.decision || '', error: error || (r?.errors?.length ? r.errors.join(' | ').slice(0, 300) : '') };
    const t = isSessionId(sessionId) ? turns.get(sessionId) : null;
    if (t) { t.hooks.push(rec); if (t.hooks.length > 50) t.hooks = t.hooks.slice(-50); }
    try { publish('hook.fired', { sessionId, ...rec }); } catch { /* bus only */ }
    if (error) throw new Error(error);
    return r;
  }

  const status = (sessionId) => view(turns.get(sessionId));
  const list = ({ all = false } = {}) => [...turns.values()].filter((t) => all || t.state !== 'ended').map(view);
  const isLive = (sessionId) => live(turns.get(sessionId));

  function sweep() {
    for (const [id, t] of [...turns]) if (t.state === 'ended' && now() - (t.endedAt || 0) > keepEndedMs) turns.delete(id);
    save();
  }

  return { begin, beat, end, detach, adoptable, adopt, stop, addInbox, takeInbox, fireHook, status, list, isLive, sweep, leaseMs };
}
