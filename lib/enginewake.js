// Saved model servers that are not running (Settings → Models & keys → Model servers on this PC): their models stay in
// the model menu, and the server starts when one of them is used.
//
// Strata is the reason: it loads its model the moment it starts, so starting it whenever Comedy Harness opens (which
// update.bat does too, at its end) put a 35B model in memory that nobody had asked for. A Strata server now starts with
// the app only when "Start it when Comedy Harness opens" was ticked for it since (withApp); the other servers keep
// starting as before, and so does any server the user starts by hand.
import fs from 'node:fs';
import { cleanStart, startServer, startStatus, listening } from './serverstart.js';

export const isStrata = (e) => e?.kind === 'strata' || !!e?.start?.strata;
export const startsWithApp = (e) => !!e && e.autoStart !== false && (!isStrata(e) || e.withApp === true);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); }); // (somebody is waiting for the answer: this keeps a terminal command alive)

// file: where the models each saved server had are kept ({ [id]: { url, models } }). targets(): the servers of the
// settings (configuredLocalTargets). saved(target): the settings' own entry. refs(): models named in the settings (last
// used, recent, pinned, the default), for a server that has not run since this file exists. ready(url, entry): answers.
export function createEngineWake({ file, targets, saved, refs = () => [], ready, onReady = () => {}, log = () => {}, pollMs = 700 }) {
  let known = null;
  const read = () => { if (!known) { try { known = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { known = {}; } } return known; };
  const startable = () => targets().filter((t) => t.custom && cleanStart(t.start));
  // What is running now: its models are kept for when it isn't.
  function remember(r) {
    const all = read(); let changed = false;
    for (const t of startable()) {
      const e = (r?.engines || []).find((x) => x.id === t.id); if (!e?.models?.length) continue;
      const models = e.models.slice(0, 40).map((m) => ({ id: m.id, name: m.name || m.id, ctx: m.ctx || 0, vision: !!m.vision, think: !!m.think, ...(m.tools === false ? { tools: false } : {}) }));
      if (JSON.stringify(all[t.id]?.models) === JSON.stringify(models) && all[t.id]?.url === t.url) continue;
      all[t.id] = { url: t.url, models }; changed = true;
    }
    if (changed) { try { fs.writeFileSync(file, JSON.stringify(all, null, 1)); } catch { /* only a convenience */ } }
  }
  function modelsOf(t) {
    const kept = read()[t.id];
    if (kept?.url === t.url && kept.models?.length) return kept.models;
    const names = [...new Set(refs().filter((x) => x?.provider === t.id && x.name).map((x) => x.name))];
    if (!names.length && isStrata(t)) { const n = /·\s*(\S.*)$/.exec(t.name)?.[1]?.trim(); if (n) names.push(n); } // added as "Strata · <its model>"
    return names.map((n) => ({ id: n, name: n, ctx: 0, vision: false, think: false }));
  }
  // The saved servers that are not running and could be started, with their models.
  const asleep = (r) => startable().filter((t) => !(r?.engines || []).some((e) => e.id === t.id)).map((t) => ({ id: t.id, name: t.name, kind: t.kind, url: t.url, models: modelsOf(t) })).filter((e) => e.models.length);
  // Starts the server a model belongs to and waits until it answers. null: there was nothing to start.
  async function wake(id, { gone = () => false } = {}) {
    const t = startable().find((x) => x.id === id); if (!t) return null;
    if (!startStatus(t.url)?.starting) {
      if (await listening(t.url)) return null;
      try { const r = await startServer(saved(t) || t, { readyProbe: (u) => ready(u, t), onReady: () => onReady(t), log }); if (!r.starting) return { ok: true }; } catch (e) { return { error: e.message }; }
    }
    for (;;) {
      await wait(pollMs);
      if (gone()) return { error: 'stopped' };
      const st = startStatus(t.url);
      if (!st) return { ok: true }; // ready: nothing left to say about its start
      if (!st.starting) return { error: st.error || 'It did not start.' };
    }
  }
  return { remember, asleep, wake };
}
