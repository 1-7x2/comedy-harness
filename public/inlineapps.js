// Presented files, artifacts, pictures and MCP apps shown inside a chat, and what an app may ask of the page. Moved out of
// public/app.js.
import { t as T, inBrackets, tr as trUi } from '/i18n.js';
import { approvalDecision, DONTASK_DENIED } from '/approval.js';
import { onPhone } from '/phone.js';
import { phoneFileButtons } from '/phoneways.js';

export function createInlineApps({
  $, addedFolders, api, approvalContext, approveCall, autosize, baseName, confirmDialog, esc, fmtBytes, ic, keepDraft,
  MCP_INFO, md, needsApproval, permOf, permRule, state, toast, toolPost, turnFor, uid, updateComposer,
}) {
  function presentedFilesHtml(files) {
    if (!Array.isArray(files) || !files.length) return '';
    return `<div class="pf-list">${files.map((f) => {
      const p = String(f?.path || ''); const name = f?.name || baseName(p) || p;
      const gone = f?.exists === false;
      return `<div class="pf-card${gone ? ' gone' : ''}">${ic('file', 'pf-ic')}<div class="pf-text"><span class="pf-name notranslate" title="${esc(p)}" data-keep="title data-tip">${esc(name)}</span><span class="pf-meta">${gone ? esc(T('Not Found')) : esc(fmtBytes(Number(f?.size) || 0) || T('Empty File'))}</span></div>${gone ? '' : onPhone() ? phoneFileButtons(p) : `<button class="pf-reveal" type="button" data-pf-reveal="${esc(p)}">${ic('folder')}<span>${esc(T('Show in Folder'))}</span></button>`}</div>`;
    }).join('')}</div>`;
  }
  // MCP Apps: a tool's own page (its ui:// resource), shown under its card. It runs on the preview server's origin in
  // a sandboxed frame, with only the sites it declared (server.js mcpAppCsp), and talks to the app over postMessage
  // (JSON-RPC): it is handed the tool's input and result, and may ask to run its server's tools (with your OK, like the
  // AI's calls), to open a link (in your browser, once you agree) or to put a message in the box (you send it).
  const mcpAppUrls = new Map(); // tool call id -> page address
  const mcpAppMsg = (id) => state.current?.messages.find((m) => m.role === 'tool' && m.toolCallId === id && m.mcpApp) || null;
  function loadMcpApps() {
    document.querySelectorAll('iframe[data-mcp-app]:not([data-on])').forEach(async (f) => {
      f.dataset.on = '1';
      const m = mcpAppMsg(f.dataset.mcpApp); if (!m) return;
      let url = mcpAppUrls.get(m.toolCallId);
      if (!url) { try { url = (await api('/api/artifact-view', { method: 'POST', body: JSON.stringify({ content: m.mcpApp.html, mcpApp: { csp: m.mcpApp.csp || null } }) })).url; mcpAppUrls.set(m.toolCallId, url); } catch { return; } }
      if (f.isConnected) f.src = url;
    });
  }
  // Inline widgets (create_artifact placement "inline", lib/artifactkit.js inlineWidget): an artifact shown right in the
  // chat, in a sandboxed frame that reaches no network, as tall as its page says (at most INLINE_MAX px, the rest scrolls
  // inside). Heights are kept per tool call, so a redrawn message doesn't jump.
  const INLINE_MAX = 450;
  const inlineArtUrls = new Map(); // tool call id -> page address
  const inlineArtH = new Map(); // tool call id -> height (px)
  const inlineArtMsg = (id) => state.current?.messages.find((m) => m.role === 'tool' && m.toolCallId === id && m.inlineArt) || null;
  function inlineArtHtml(id, a) {
    const head = `<div class="art-inline-head"><span class="art-inline-title">${esc(a.title || '')}</span><button class="icon-btn" data-art-pane="${esc(id)}" data-tip="${esc(T('Open in the Artifacts Tab'))}">${ic('external')}</button></div>`;
    if (a.type === 'mermaid') return `<div class="art-inline">${head}<div class="md art-inline-md">${md(`\`\`\`mermaid\n${a.content}\n\`\`\``)}</div></div>`;
    const h = inlineArtH.get(id);
    return `<div class="art-inline">${head}<iframe sandbox="allow-scripts allow-forms" data-art-inline="${esc(id)}" title="${esc(a.title || '')}" data-keep="title"${h ? ` style="height:${h}px"` : ''}></iframe></div>`;
  }
  function loadInlineArts() {
    document.querySelectorAll('iframe[data-art-inline]:not([data-on])').forEach(async (f) => {
      f.dataset.on = '1';
      const id = f.dataset.artInline;
      const m = inlineArtMsg(id); if (!m) return;
      let url = inlineArtUrls.get(id);
      if (!url) {
        const a = m.inlineArt;
        try { url = (await api('/api/artifact-view', { method: 'POST', body: JSON.stringify({ content: a.content, kind: a.type === 'html' ? undefined : a.type, title: a.title, runtime: a.type === 'html', inline: true }) })).url; inlineArtUrls.set(id, url); } catch { return; }
      }
      if (f.isConnected) f.src = url;
    });
  }
  window.addEventListener('message', (ev) => {
    if (ev.data?.comedyInlineHeight !== 1) return;
    const f = [...document.querySelectorAll('iframe[data-art-inline]')].find((x) => x.contentWindow === ev.source);
    if (!f) return;
    const dpr = window.devicePixelRatio || 1;
    const border = 2 / dpr * Math.round(dpr); // the frame's two 1-screen-pixel borders
    const h = Math.round(Math.min(INLINE_MAX, Math.max(32, Number(ev.data.h) || 0) + border) * dpr) / dpr; // whole screen pixels
    f.style.height = `${h}px`;
    inlineArtH.set(f.dataset.artInline, h);
  });

  async function mcpAppTool(app, name, args) {
    const err = (text) => ({ isError: true, content: [{ type: 'text', text }] });
    const s = state.current;
    const exposed = [...MCP_INFO.entries()].find(([, i]) => i.server === app.server && i.tool === name)?.[0];
    if (!s || !exposed) return err(`There is no tool ${name} on the MCP server ${app.server}.`);
    const tc = { id: uid(), name: exposed, args };
    const rule = permRule(s, tc);
    if (rule?.decision === 'deny') return err(`Blocked by the permission rule ${rule.rule}.`);
    let approval = '';
    const decision = needsApproval(s, tc) ? approvalDecision({ name: exposed, args }, approvalContext(s, tc)) : 'run';
    if (decision === 'deny') return err(DONTASK_DENIED);
    if (decision !== 'run') {
      if (!(await confirmDialog(T('Allow this tool?'), T('The page from the MCP server “{0}” wants to run its tool {1} with: {2}', app.server, name, JSON.stringify(args).slice(0, 600)), T('Allow Once')))) return err('The user said no.');
      approval = await approveCall(s, tc, args, 'once');
    }
    const res = await toolPost(exposed, { args, workspace: s.workspace, sessionId: s.id, turn: turnFor(s), preset: permOf(s), addedFolders: addedFolders(s), grants: s.allowedTools || [], hook: '', mode: s.mode, approval });
    if (res.needsConfirmation) return err(String(res.output || ''));
    return res.meta?.mcpApp?.result || { isError: res.ok === false, content: [{ type: 'text', text: String(res.output || '') }] };
  }
  window.addEventListener('message', async (ev) => {
    const f = [...document.querySelectorAll('iframe[data-mcp-app]')].find((x) => x.contentWindow === ev.source);
    const msg = ev.data;
    if (!f || !msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return;
    const app = mcpAppMsg(f.dataset.mcpApp)?.mcpApp; if (!app) return;
    const reply = (body) => { if (msg.id != null) ev.source.postMessage({ jsonrpc: '2.0', id: msg.id, ...body }, '*'); };
    const notify = (method, params) => ev.source.postMessage({ jsonrpc: '2.0', method, params }, '*');
    const p = msg.params || {};
    try {
      switch (msg.method) {
        case 'ui/initialize': return reply({ result: { protocolVersion: p.protocolVersion || '2026-01-26', hostInfo: { name: 'Comedy Harness', version: '1' }, hostCapabilities: { openLinks: {}, serverTools: {}, logging: {} }, hostContext: { theme: 'dark', displayMode: 'inline', locale: state.settings.language || 'en', toolInfo: { tool: { name: app.tool } } } } });
        case 'ui/notifications/initialized': notify('ui/notifications/tool-input', { arguments: app.input || {} }); notify('ui/notifications/tool-result', app.result || {}); return;
        case 'ui/notifications/size-changed': if (Number(p.height) > 0) f.style.height = `${Math.min(Math.max(Number(p.height), 60), 900)}px`; return;
        case 'tools/call': return reply({ result: await mcpAppTool(app, String(p.name || ''), p.arguments || {}) });
        case 'ui/open-link': {
          const url = String(p.url || '');
          if (!/^https?:\/\//i.test(url)) return reply({ error: { code: -32602, message: 'Only http(s) links open.' } });
          if (await confirmDialog(T('Open this link?'), T('The page from the MCP server “{0}” wants to open {1} in your browser.', app.server, url), T('Open'))) { window.open(url, '_blank', 'noopener'); return reply({ result: {} }); }
          return reply({ result: { isError: true } });
        }
        case 'ui/message': {
          const text = (Array.isArray(p.content) ? p.content : [p.content]).filter((c) => c?.type === 'text').map((c) => String(c.text || '')).join('\n').slice(0, 8000);
          if (text) { const input = $('#input'); input.value = input.value ? `${input.value}\n${text}` : text; autosize(); updateComposer(); input.focus(); toast(T('The page put a message in the box: send it if you agree.')); }
          return reply({ result: {} });
        }
        case 'ping': return reply({ result: {} });
        case 'notifications/message': return;
        default: return reply({ error: { code: -32601, message: `${msg.method} is not supported here.` } });
      }
    } catch (e) { return reply({ error: { code: -32000, message: e.message } }); }
  });

  // Text a button puts in the message box goes under what is already there, with the cursor behind it.
  function addToBox(text) {
    const input = $('#input'); const had = input.value.trimEnd();
    input.value = had ? `${had}\n\n${text}` : text;
    autosize(); updateComposer(); keepDraft(); input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  // window.comedy in HTML artifacts (lib/artifactkit.js): their data, asking the AI (you agree once per artifact),
  // a comment for the AI. Only frames of the Artifacts pane are answered.
  const artAskOk = new Set();
  window.addEventListener('message', async (ev) => {
    const m = ev.data;
    if (!m || m.comedyArtifact !== 1) return;
    const f = [...document.querySelectorAll('iframe[data-art-html], iframe[data-art-inline]')].find((x) => x.contentWindow === ev.source);
    const s = state.current;
    const a = !f || !s ? null : f.dataset.artInline ? { ...inlineArtMsg(f.dataset.artInline)?.inlineArt } : [...(s.artifacts || [])].reverse()[+f.dataset.artHtml];
    if (!a || a.type !== 'html') return;
    const reply = (value, error) => ev.source.postMessage({ comedyArtifactReply: 1, id: m.id, value, error }, '*');
    try {
      const p = m.params || {};
      if (m.type === 'store.get' || m.type === 'store.all') { const r = await api(`/api/artifacts/data?workspace=${encodeURIComponent(s.workspace || '')}&slug=${encodeURIComponent(a.slug || '')}`); return reply(m.type === 'store.all' ? r.data : (r.data && Object.hasOwn(r.data, p.key) ? r.data[p.key] : undefined)); }
      if (m.type === 'store.set') { await api('/api/artifacts/data', { method: 'POST', body: JSON.stringify({ workspace: s.workspace, slug: a.slug, key: p.key, value: p.value }) }); return reply(true); }
      if (m.type === 'ask') {
        const askKey = a.slug || f.dataset.artInline || '';
        if ((!askKey || !artAskOk.has(askKey)) && !(await confirmDialog(T('Let “{0}” ask the AI?', a.title), T('The page wants to send this to the AI: {0}', String(p.prompt).slice(0, 300)), T('Allow')))) return reply(null, 'The user said no.');
        if (askKey) artAskOk.add(askKey);
        const r = await api('/api/artifacts/ask', { method: 'POST', body: JSON.stringify({ prompt: p.prompt, title: a.title }) });
        return r.error ? reply(null, r.error) : reply(r.text);
      }
      if (m.type === 'comment') { addToBox(`${T('About the artifact “{0}”:', a.title)} ${String(p.text).slice(0, 4000)}`); toast(T('The page put a message in the box: send it if you agree.')); return reply(true); }
      reply(null, 'unknown');
    } catch (e) { reply(null, e.message); }
  });
  // Pictures in answers: a project's file is loaded at once; a picture on the web after a click.
  function loadMdImages() {
    document.querySelectorAll('.md-img-wait:not([data-on])').forEach((el) => {
      el.dataset.on = '1';
      const src = el.dataset.img; const alt = el.dataset.alt || '';
      const show = async () => {
        const r = await api('/api/media/image', { method: 'POST', body: JSON.stringify({ workspace: state.current?.workspace || '', src }) }).catch((e) => ({ error: e.message }));
        if (!el.isConnected) return;
        if (r.dataUrl) { const img = document.createElement('img'); img.className = 'md-img'; img.alt = alt; img.src = r.dataUrl; el.replaceWith(img); }
        else el.textContent = `${alt || src}${inBrackets(r.error ? trUi(r.error) : T('not shown'))}`;
      };
      if (/^https?:\/\//i.test(src)) {
        let host = src; try { host = new URL(src).host; } catch { /* as written */ }
        el.innerHTML = `${esc(alt || T('Picture'))} <button class="aux-mini">${esc(T('Show Picture from {0}', host))}</button>`;
        el.querySelector('button').onclick = show;
      } else show();
    });
  }

  return {
    addToBox, inlineArtHtml, loadInlineArts, loadMcpApps, loadMdImages, presentedFilesHtml,
  };
}
