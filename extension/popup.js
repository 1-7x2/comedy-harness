// The toolbar popup: whether the app is connected, the last request, Open app and Pause / Resume.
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
// Open app: brings Comedy Harness to the front, starts it where it last ran, or opens the browser version's page
// (extension/background.js openApp). Without the bridge it cannot: the line above already says how to set it up.
const open = document.getElementById('open');
open.textContent = t('openApp');
open.onclick = async () => {
  open.disabled = true;
  const r = await chrome.runtime.sendMessage({ type: 'open' });
  if (r?.ok) { window.close(); return; }
  open.disabled = false;
  document.getElementById('last').textContent = r?.error === 'offline' ? t('notConnected') : t('appNotRunning');
};
show();
