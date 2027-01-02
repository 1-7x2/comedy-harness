// The links of a message, opened before the model answers, moved out of public/app.js.
import { MAX_AUTO_LINKS, findLinks } from '/turnloop.js';
import { MCP_URL_RE, SHOT_WORDS } from '/toolrepair.js';
import { mcpLinkNote } from '/lookup.js';
import { intentText } from '/plugins/intents.js';
import { linksToRead } from '/weburls.js';

export function createOpenLinks({
  activeModel, api, appendMessageEl, domainAllowed, dropMessageEl, effectivePerm, hasCap, hostOf, linkState,
  modelInfo, paintLinks, recordToolMeta, scheduleUpdate, silentShotVision, state, uid, webOn, live,
}) {
  async function autoOpenLinks(s, run) {
    const lastUser = [...s.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || s.messages.at(-1) !== lastUser) return false;
    const seen = new Set();
    const links = linksToRead(findLinks(lastUser.content), live.userWords(lastUser), intentText(live.userWords(lastUser))).filter((l) => !seen.has(l.href) && seen.add(l.href)).slice(0, MAX_AUTO_LINKS);
    if (!links.length) return false;
    const eff = effectivePerm(s);
    let opened = false;
    let shotTaken = false;
    for (const l of links) {
      if (run.ac.signal.aborted) break;
      const host = hostOf(l.href);
      const ev = { id: uid(), role: 'event', kind: 'fetch', pending: true, url: l.href, host, content: `Opening ${host}`, summary: '', ts: Date.now() };
      if (!webOn()) {
        Object.assign(ev, { pending: false, ok: false, content: `Didn’t open ${host}`, summary: 'Internet access is turned off (Permissions → Internet & Browser, or Web Search in the model menu).' });
      } else if (!domainAllowed(eff, l.href)) {
        Object.assign(ev, { pending: false, ok: false, content: `Didn’t open ${host}`, summary: `${host} isn’t on the allowlist (Permissions → Allowlists).` });
      }
      s.messages.push(ev);
      if (state.current?.id === s.id) appendMessageEl(s, ev);
      if (ev.pending) {
        try {
          // An MCP server's address is not a web page: probe it and tell the model to connect it (a fetch would only
          // show an error page, here and in the Browser tab). A link that is not MCP after all is fetched as usual.
          const pr = MCP_URL_RE.test(l.href)
            ? await api('/api/mcp/probe', { method: 'POST', body: JSON.stringify({ url: l.href }), signal: run.ac.signal }).catch((e) => { if (e.name === 'AbortError') throw e; return null; })
            : null;
          if (pr && pr.kind && pr.kind !== 'none') {
            ev.ok = true;
            ev.summary = mcpLinkNote(l.href, pr);
            ev.content = `MCP server link: ${host}`;
            linkState.set(l.href, true);
            delete ev.pending;
            paintLinks();
            opened = true;
            scheduleUpdate(s, ev);
            continue;
          }
          const r = await api('/api/tools/web_fetch', { method: 'POST', body: JSON.stringify({ args: { url: l.href }, workspace: s.workspace, sessionId: s.id }), signal: run.ac.signal });
          ev.ok = r.ok !== false;
          ev.summary = String(r.output || '');
          if (r.meta?.browserState) recordToolMeta(s, r.meta); // the page shows in the Browser tab too
          // "Take a screenshot of …", "what does it look like": small models never call web_interact for it, so the
          // harness takes the picture (Browser tab; models that can see images get it with the message).
          if (ev.ok && !shotTaken && (SHOT_WORDS.test(live.userWords(lastUser)) || SHOT_WORDS.test(intentText(live.userWords(lastUser)))) && !r.meta?.browserState?.captchaBlocked) {
            shotTaken = true;
            ev.content = `Taking a screenshot of ${host}`; scheduleUpdate(s, ev);
            const sr = await api('/api/tools/web_interact', { method: 'POST', body: JSON.stringify({ args: { action: 'screenshot' }, workspace: s.workspace, sessionId: s.id }), signal: run.ac.signal }).catch((e) => { if (e.name === 'AbortError') throw e; return null; });
            if (sr?.meta?.browserState) recordToolMeta(s, sr.meta);
            if (sr?.meta?.browserState?.screenshot) {
              for (const x of s.messages) { delete x.shot; delete x.shotSight; }
              ev.shot = sr.meta.browserState.screenshot;
              const shotModel = modelInfo(s.model) || activeModel();
              ev.shotSight = await silentShotVision(ev.shot, { native: hasCap(shotModel, 'vision'), name: `${host}.png`, signal: run.ac.signal });
            }
          }
          linkState.set(l.href, ev.ok || !/does not exist|DNS/i.test(ev.summary));
        } catch (e) {
          if (e.name === 'AbortError') { const idx = s.messages.indexOf(ev); if (idx >= 0) s.messages.splice(idx, 1); dropMessageEl(ev.id); throw e; }
          ev.ok = false; ev.summary = `Error: ${e.message}`;
        }
        // A bare "word.com" that doesn't resolve was probably not meant as a link: drop it quietly.
        if (!ev.ok && !l.explicit) { const idx = s.messages.indexOf(ev); if (idx >= 0) s.messages.splice(idx, 1); dropMessageEl(ev.id); continue; }
        const title = ev.ok ? (ev.summary.match(/^Title: (.+)$/m)?.[1] || '').trim() : '';
        ev.content = ev.ok ? `Read ${host}${title && title !== l.href ? ` · ${title.slice(0, 70)}` : ''}${ev.shot ? ' · screenshot in the Browser tab' : ''}` : `Couldn’t open ${host}`;
        delete ev.pending;
        paintLinks();
      }
      opened = true;
      scheduleUpdate(s, ev);
    }
    return opened;
  }

  return { autoOpenLinks };
}
