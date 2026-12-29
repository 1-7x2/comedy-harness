// What reaches beyond the page: notifications of the system, the desktop app's extras and opening a terminal. Moved out
// of public/app.js.
import { t as T } from '/i18n.js';
import { Term } from '/term.js';

export function createDesktopPage({
  $, api, autosize, newChat, openSession, openSettings, refreshSessions, renderAuxPane, send, state, terminalsOpen,
  toast, updateComposer,
}) {
  // A Windows notification while the window is in the background or not focused: a reply that finished, or the AI
  // waiting for your OK or your answer. Clicking it brings the chat back. Only in the desktop app (the browser version
  // would have to ask for permission first); Settings → General turns it off.
  // A notification of the system, while Comedy Harness isn't the window you are in: the desktop app's own (with an Open
  // button), or the browser's once you allowed it. A click opens the chat.
  const plainNote = (t) => String(t || '').replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  function showNotification({ title, body = '', chat = '', tag = '' }) {
    if (state.settings.notify === false || (document.hasFocus() && !document.hidden)) return;
    if (window.comedyDesktop?.notify) { window.comedyDesktop.notify({ title, body: plainNote(body), chat }); return; }
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(title, { body: plainNote(body), tag: `ch-${tag || chat}`, icon: '/icon.png' });
      n.onclick = () => { window.focus(); if (chat && state.current?.id !== chat) refreshSessions().catch(() => {}).then(() => openSession(chat)); n.close(); };
    } catch { /* not supported here */ }
  }
  // The browser asks the user once whether Comedy Harness may notify: when an automation is saved, or from Settings.
  // Resolves to 'granted' | 'denied' | 'default', or '' where there is nothing to ask (the desktop app).
  async function askNotifications({ again = false } = {}) {
    if (window.comedyDesktop?.notify || typeof Notification === 'undefined') return '';
    if (Notification.permission !== 'default') return Notification.permission;
    try { if (!again && localStorage.getItem('ch.notifyAsked') === '1') return 'default'; localStorage.setItem('ch.notifyAsked', '1'); } catch { /* storage blocked */ }
    try { return await Notification.requestPermission(); } catch { return 'default'; }
  }

  function setupDesktopPage() {
    const desk = window.comedyDesktop;
    if (!desk?.onQuick) return;
    // Quick Entry: a new chat with the text, sent.
    desk.onQuick((text) => { newChat(); const input = $('#input'); input.value = String(text || ''); autosize(); updateComposer(); send(); });
    // comedy:// links: a chat to open, or a new chat with a prompt in the box (a link never sends anything itself).
    desk.onLink((l) => {
      if (l?.kind === 'settings') { openSettings(); return; } // (the Mac's menu)
      if (l?.kind === 'chat' && l.chat) { openSession(l.chat).catch(() => toast(T('That chat isn’t here.'), true)); return; }
      const proj = l?.folder ? (state.projects || []).find((p) => String(p.path).toLowerCase() === String(l.folder).toLowerCase()) : null;
      newChat(proj ? { workspace: proj.path } : {});
      if (l?.prompt) { const input = $('#input'); input.value = l.prompt; autosize(); updateComposer(); input.focus(); toast(T('The link put a message in the box: send it if you want.')); }
    });
    // The taskbar badge: how many chats wait for you (an approval or a question).
    let lastBadge = -1;
    setInterval(() => {
      const n = [...state.running.values()].filter((r) => r.pending?.size).length;
      if (n !== lastBadge) { lastBadge = n; desk.setBadge(n); }
    }, 1500);
    // (The live page in the Browser tab follows the pane by itself: browserpane.js.)
  }

  // opts (the project panel's scripts): cwd, the folder; command, typed into the new shell; title, the tab's name.
  async function openTerminal(s, { cwd = '', command = '', title = '' } = {}) {
    const st = await api('/api/terms').catch(() => ({}));
    state.termStatus = st.status || {};
    const r = await api('/api/terms', { method: 'POST', body: JSON.stringify({ workspace: cwd || s?.workspace || '', cols: 100, rows: 30 }) }).catch((e) => ({ error: e.message }));
    if (r.error) { toast(r.error, true); return; }
    const el = document.createElement('div');
    const send = (data) => api('/api/terms/input', { method: 'POST', body: JSON.stringify({ id: r.id, data }) }).catch(() => {});
    let resizeTimer = 0;
    const term = new Term(el, { onInput: send, onResize: (cols, rows) => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => api('/api/terms/resize', { method: 'POST', body: JSON.stringify({ id: r.id, cols, rows }) }).catch(() => {}), 150); } });
    const cwdStr = String(r.cwd || '');
    const tm = { el, term, title: title ? `${title} · ${cwdStr.split(/[\\/]/).pop() || cwdStr}` : `${r.shell} · ${cwdStr.split(/[\\/]/).pop() || cwdStr}`, kind: r.kind, exited: false, ac: new AbortController() };
    tm.ac.signal.addEventListener('abort', () => clearTimeout(resizeTimer), { once: true });
    terminalsOpen.set(r.id, tm);
    $('#main').classList.add('has-term');
    // The output, as long as the terminal lives.
    (async () => {
      let reader = null;
      try {
        const res = await fetch(`/api/terms/stream?id=${encodeURIComponent(r.id)}`, { headers: { 'x-comedy': '1' }, signal: tm.ac.signal });
        if (!res.ok || !res.body) return;
        reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
        const handleLine = (line) => {
          let m; try { m = JSON.parse(line); } catch { return; }
          if (m.type === 'data') term.write(m.data);
          else if (m.type === 'exit') { tm.exited = true; term.write(`\r\n\x1b[90m[${T('The shell ended.')}]\x1b[0m\r\n`); if (state.auxTab === 'tasks') renderAuxPane(); }
        };
        for (;;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            handleLine(line);
          }
        }
        buf += dec.decode();
        if (buf.trim()) handleLine(buf);
      } catch { /* closed */ } finally { try { reader?.releaseLock(); } catch {} }
    })();
    state.auxTab = 'tasks'; state.termsView = 'terminals';
    $('#side-panel')?.classList.remove('hidden');
    await renderAuxPane();
    setTimeout(() => term.focus(), 80); // after the message box is done with the command
    if (command) setTimeout(() => { if (!tm.ac.signal.aborted && !tm.exited) send(`${command.replace(/\r?\n/g, '\r')}\r`); }, 600); // once the shell is ready for it
  }

  return { askNotifications, openTerminal, setupDesktopPage, showNotification };
}
