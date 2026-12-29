// The window with the models on this PC, downloading one, and what the provider dialogs need. Moved out of public/app.js.
import { PROVIDER_MAP, PROVIDERS } from '/providers.js';
import { checkMessages, CHECK_TOOL, judgeCheck } from '/providercheck.js';
import { ctxText } from '/ctxtext.js';
import { usageCostUsd } from '/spendcap.js';
import { tl as Tl, num, t as T, byteUnit } from '/i18n.js';
import { windowTurn } from './windowturn.js';

export function createModelsWindow({
  $, api, backdropCloses, closeModal, cloudCache, confirmDialog, esc, fmtBytes, formDialog, ic, loadModels,
  modelFromRef, ollama, openModal, openSettings, postStream, putSettings, readLines, renderAll, selectModel, spendPrice,
  state, streamCloud, timeLocale, toast, uid, live,
}) {
  async function openModels() {
    const still = windowTurn();
    let ps = [];
    try { ps = (await ollama('/api/ps', undefined, 'GET')).models || []; } catch { /* ignore */ }
    const running = new Set(ps.map((p) => p.name));
    const rows = state.models.ollama.map((m) => `<div class="model-row" data-name="${esc(m.name)}">
      <div class="grow"><div class="mr-name"><span class="notranslate">${esc(m.name)}</span> ${running.has(m.name) ? `<span class="badge tools">${esc(Tl('loaded'))}</span>` : ''}</div>
      <div class="mr-info">${[m.params, m.quant, fmtBytes(m.size), ctxText(m.ctx, num)].filter(Boolean).map(esc).join(' · ')} ${(m.caps || []).filter((c) => c !== 'completion').map((c) => `<span class="badge ${esc(c)}">${esc(Tl(c))}</span>`).join(' ')}</div></div>
      <button class="btn small" data-m="use">Use</button>
      ${running.has(m.name) ? '<button class="btn small" data-m="unload" title="Free Memory">Unload</button>' : ''}
      <button class="btn small danger" data-m="delete">Delete</button></div>`).join('');
    if (!still()) return;
    openModal(`<h2>Local Models</h2>
    <p class="sub">${state.models.ollamaOk ? `Ollama is running at ${esc(state.settings.ollamaUrl)}.` : `${ic('alert', 'inl')} Can’t reach Ollama at ${esc(state.settings.ollamaUrl)}. Start the Ollama app, then reopen this.`}</p>
    ${rows || '<p class="muted">No local models installed</p>'}
    <div class="field" style="margin-top:16px"><label>Get a model from the Ollama library</label>
      <div style="display:flex;gap:8px"><input type="text" id="pull-name" placeholder="e.g. qwen3:8b, gemma3:4b, deepseek-r1:8b" style="flex:1"><button class="btn primary" id="pull-btn" ${!state.models.ollamaOk ? 'disabled' : ''}>Download</button></div>
      <div class="help">You’ll be asked to confirm before anything downloads. Models are usually several GB.</div>
      <div id="pull-status"></div></div>
    <div class="modal-actions"><button class="btn" data-x="close">Close</button></div>`, (el) => {
      el.querySelector('[data-x=close]').onclick = closeModal;
      el.querySelectorAll('.model-row').forEach((row) => {
        const name = row.dataset.name;
        row.querySelector('[data-m=use]').onclick = () => { selectModel(`ollama:${name}`); closeModal(); toast(`Now using ${name}`); };
        row.querySelector('[data-m=unload]')?.addEventListener('click', async (ev) => {
          const btn = ev.currentTarget; btn.disabled = true;
          try { await ollama('/api/generate', { model: name, keep_alive: 0 }); toast(T('{0} unloaded', name)); if (el.isConnected) openModels(); }
          catch (e) { toast(e.message, true); btn.disabled = false; }
        });
        row.querySelector('[data-m=delete]').onclick = async () => {
          if (!(await confirmDialog(`Delete ${name}?`, 'The model files will be removed from this PC. You can download it again later.', 'Delete'))) { openModels(); return; }
          try { await ollama('/api/delete', { model: name }, 'DELETE'); toast(T('{0} deleted', name)); } catch (e) { toast(e.message, true); }
          await loadModels().catch(() => {}); openModels();
        };
      });
      $('#pull-btn', el).onclick = () => pullModel($('#pull-name', el).value.trim());
      $('#pull-name', el).onkeydown = (e) => { if (e.key === 'Enter') pullModel(e.target.value.trim()); };
    });
    backdropCloses();
  }

  async function pullModel(name) {
    if (!name) return;
    // Always ask before downloading anything.
    if (!(await confirmDialog(`Download “${name}”?`, `This downloads the model from the Ollama library (ollama.com) onto this PC. It can be several gigabytes and take a while.`, 'Yes, Download It'))) { openModels(); return; }
    await openModels();
    const status = $('#pull-status');
    if (!status) return;
    status.innerHTML = `<p class="muted" id="pull-text">Starting download of ${esc(name)}…</p><div class="progress"><span id="pull-bar"></span></div><button class="btn small" id="pull-cancel" style="margin-top:8px">Cancel</button>`;
    const ac = new AbortController();
    $('#pull-cancel').onclick = () => ac.abort();
    try {
      const res = await postStream('/api/llm/ollama', { path: '/api/pull', payload: { model: name, stream: true } }, ac.signal);
      live.downloadsBar.poke(); // on the download bar too, at once
      for await (const line of readLines(res)) {
        let j; try { j = JSON.parse(line); } catch { continue; }
        if (j.error) throw new Error(j.error);
        const txt = $('#pull-text'); const bar = $('#pull-bar');
        if (!txt) continue;
        const step = T(/^verif/i.test(j.status || '') ? 'Checking' : /^(writ|remov|success)/i.test(j.status || '') ? 'Installing' : 'Downloading'); // (Ollama says "pulling 2bada8a7450", "verifying sha256 digest")
        txt.textContent = j.total ? `${step} · ${T('{0} of {1}', fmtBytes(j.completed || 0) || `0 ${byteUnit('B')}`, fmtBytes(j.total))}` : step;
        if (j.total && bar) bar.style.width = `${Math.min(100, ((j.completed || 0) / j.total) * 100)}%`;
      }
      toast(`${name} is ready.`);
      await loadModels().catch(() => {});
      if (status.isConnected) openModels();
    } catch (e) {
      if ($('#pull-text')) $('#pull-text').textContent = ac.signal.aborted ? 'Download cancelled' : T('Failed: {0}', e.message);
    }
  }

  // What Settings → Models & Keys' extra dialogs need from the app (public/modelsources.js).
  // The dialogs in public/settingsmore.js; back returns to the Settings tab they were opened from.
  function settingsMoreCtx(tab) {
    return {
      api, esc, T, toast, confirmDialog, openModal, closeModal, putSettings, fmtBytes,
      getSettings: () => state.settings,
      refreshSettings: async () => { state.settings = await api('/api/settings'); },
      fmtDate: (ts) => new Date(ts).toLocaleString(timeLocale(), { dateStyle: 'medium', timeStyle: 'short' }),
      back: () => openSettings(tab),
    };
  }
  // The provider check (public/providercheck.js, roadmap Step 20) through this page's own stream readers: the same code
  // every chat's replies go through. Its numbers are not counted in any chat.
  async function checkProvider(provider, name) {
    const prov = Object.hasOwn(PROVIDER_MAP, provider) ? PROVIDER_MAP[provider] : null;
    const model = { ...((prov?.models || []).find((x) => x.id === name) || {}), ...(modelFromRef(`${provider}:${name}`) || { provider, name }) };
    const s = { id: '', think: state.settings.think };
    const step = async (n, call) => {
      let text = ''; let pieces = 0;
      const m = { id: uid(), reasoning: '', toolCalls: [], detached: true };
      Object.defineProperty(m, 'content', { enumerable: true, get: () => text, set: (v) => { if (v !== text) pieces++; text = v; } }); // (each piece that streams in)
      const t0 = Date.now();
      try { await streamCloud(s, m, model, checkMessages(n, call, call?.thinking), [{ type: 'function', function: CHECK_TOOL }]); }
      catch (e) { return { error: e.message, pieces, toolCalls: [], usage: null }; }
      return { text, pieces: pieces + (m.toolCalls.length ? 1 : 0), reasoning: m.reasoning, toolCalls: m.toolCalls.map((c, i) => (i === 0 && m.thinkingBlocks?.length ? { ...c, thinking: m.thinkingBlocks } : c)), usage: m.usage || null, effortDropped: !!model.noEffort, ms: Date.now() - t0 };
    };
    const first = await step(1);
    if (first.error) return judgeCheck({ provider, model: name, error: first.error });
    const second = first.toolCalls[0] ? await step(2, first.toolCalls[0]) : null;
    const price = await spendPrice(model);
    const costOf = (u) => (!u ? 0 : typeof u.cost === 'number' ? u.cost : price ? usageCostUsd(model, u, { [`${provider}:${name}`]: price }) : 0);
    return judgeCheck({ provider, model: name, first, second, cost: costOf(first.usage) + costOf(second?.usage) });
  }
  function modelSourcesCtx() {
    return {
      api, esc, T, toast, confirmDialog, openModal, closeModal, putSettings, formDialog, providers: PROVIDERS,
      getSettings: () => state.settings,
      checkProvider,
      refreshSettings: async () => { state.settings = await api('/api/settings'); },
      reloadModels: async () => { state.settings = await api('/api/settings'); cloudCache.clear(); await loadModels(true); renderAll(); },
      back: () => openSettings('models'),
    };
  }

  return { modelSourcesCtx, openModels, settingsMoreCtx };
}
