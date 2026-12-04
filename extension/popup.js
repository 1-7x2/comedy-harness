// The toolbar popup: whether the app is connected, the last request, and Pause / Resume.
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
show();
