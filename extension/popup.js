// The toolbar popup: whether the app is connected, the last request, Open chat (the side panel) and Pause / Resume.
const t = (k, ...s) => chrome.i18n.getMessage(k, s) || k;
async function show() {
  const st = await chrome.runtime.sendMessage({ type: 'status' });
  const box = document.getElementById('state');
  box.className = st.paused || !st.connected ? 'off' : 'on';
  document.getElementById('text').textContent = st.paused ? t('paused') : st.connected ? t('connected') : t('notConnected');
  document.getElementById('last').textContent = st.lastAction ? t('last', st.lastAction) : '';
  const b = document.getElementById('pause');
  b.textContent = st.paused ? t('resume') : t('pause');
  b.onclick = async () => { await chrome.runtime.sendMessage({ type: 'pause', paused: !st.paused }); show(); };
}
// The side panel opens only straight from a click, so the window is known before it. A browser without side panels
// (or an older one) opens the chat in a tab.
let win = null;
chrome.windows.getCurrent().then((w) => { win = w.id; });
const chat = document.getElementById('chat');
chat.textContent = t('openChat');
chat.onclick = () => {
  const tab = () => chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') }).then(() => window.close());
  if (!chrome.sidePanel?.open || win == null) { tab(); return; }
  chrome.sidePanel.open({ windowId: win }).then(() => window.close(), tab);
};
show();
