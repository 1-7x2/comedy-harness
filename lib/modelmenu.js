// The models of the app’s menu, for the terminal and for code editors, moved out of server.js.
import fs from 'node:fs';
import path from 'node:path';
import { PROVIDER_MAP } from '../public/providers.js';
import { virtualModelsFromSettings } from './router.js';

export function createModelMenu({
  SESSIONS, cloudTarget, discoverModels, localEngines, ollamaModels, live,
}) {
  // Every model Comedy Harness can use right now, as one list: the Ollama models on this PC, then each cloud provider
  // that has a key (its own list, or the built-in one when it can't list; plus models typed in by hand), the same as
  // the app's model menu (public/modelinfo.js providerModels). For `comedy models` and the ACP agent's model picker, so an
  // IDE offers the same models as the app. current: what a new chat starts with (the CLI's choice too).
  async function modelCatalog({ timeout = 8000 } = {}) {
    const errors = {};
    const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timed out')), ms); })]).finally(() => clearTimeout(t)); };
    const local = (async () => {
      const r = await ollamaModels({ timeout: Math.min(timeout, 4000) });
      if (!r.ok) { errors.ollama = r.error; return []; }
      return r.models.map((x) => ({
        provider: 'ollama',
        providerName: 'Ollama',
        name: x.name,
        label: x.name,
        info: [x.params, x.quant].filter(Boolean).join(' · '),
        size: x.size,
        loaded: x.loaded,
      }));
    })();
    // Model servers on this PC besides Ollama (lib/localengines.js).
    const engines = within(localEngines(), Math.min(timeout, 3000)).then((r) => (r.models || []).map((x) => ({ provider: x.provider, providerName: x.providerName, name: x.name, label: x.label, info: x.info, local: true })), () => []);
    const provs = Object.values(PROVIDER_MAP).filter((p) => live.settings.apiKeys?.[p.id] || live.settings.oauthTokens?.[p.id]?.access_token || (p.keyOptional && live.settings.providerUrls?.[p.id]));
    const clouds = await Promise.all(provs.map(async (p) => {
      let found = [];
      const t = cloudTarget(p.id);
      if (!t.error && p.discover !== false) { try { found = await within(discoverModels(t), timeout); } catch (e) { errors[p.id] = e.message; } }
      const known = new Map((p.models || []).map((x) => [x.id, x]));
      const listed = new Set(found.map((x) => x.id));
      // Models typed in by hand, then the hand-picked ones the provider still lists, then the rest of its list: a
      // client that shows only so many (T3 Code keeps 256) gets the useful ones first.
      const order = [...(live.settings.extraModels?.[p.id] || []).map((id) => ({ id })), ...(found.length ? (p.models || []).filter((x) => listed.has(x.id)) : []), ...(found.length ? found : p.models || [])];
      const seen = new Set(); const out = [];
      for (const x of order) {
        if (!x?.id || seen.has(x.id)) continue;
        seen.add(x.id);
        const f = found.find((y) => y.id === x.id);
        out.push({ provider: p.id, providerName: p.name, name: x.id, label: known.get(x.id)?.name || f?.name || x.name || x.id });
      }
      return out;
    }));
    const physical = [...await local, ...await engines, ...clouds.flat()];
    const virtuals = physical.length ? virtualModelsFromSettings(live.settings).map((v) => ({ provider: v.provider, providerName: 'Auto Router', name: v.name, label: v.label, virtual: true })) : [];
    const models = [...virtuals, ...physical];
    const ref = (m) => (m?.provider && m?.name ? `${m.provider}:${m.name}` : '');
    const current = ref(live.settings.lastModel) || ref(live.settings.defaultModel) || ref(physical[0]);
    // The models of the newest chats (each chat file names its model near the start), most recent first.
    const recent = [];
    try {
      const files = fs.readdirSync(SESSIONS).filter((f) => f.endsWith('.json')).map((f) => { try { return [f, fs.statSync(path.join(SESSIONS, f)).mtimeMs]; } catch { return [f, 0]; } }).sort((a, b) => b[1] - a[1]).slice(0, 40);
      for (const [f] of files) {
        let head = '';
        try { const fd = fs.openSync(path.join(SESSIONS, f), 'r'); const b = Buffer.alloc(2048); const n = fs.readSync(fd, b, 0, 2048, 0); fs.closeSync(fd); head = b.toString('utf8', 0, n); } catch { continue; }
        const m = /"model":\{"provider":"([^"]+)","name":"([^"]+)"/.exec(head);
        const r = m ? `${m[1]}:${m[2]}` : '';
        if (r && !recent.includes(r)) recent.push(r);
        if (recent.length >= 12) break;
      }
    } catch { /* no chats yet */ }
    return { current, effort: live.settings.think || 'on', models, recent, errors };
  }

  return { modelCatalog };
}
