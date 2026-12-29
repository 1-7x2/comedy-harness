// Signing in to GitHub CLI without a terminal: `gh auth login --web` prints a one-time code and an address, and waits
// until the user entered it there. The code and the address are shown in the chat (or the terminal); the token stays
// with gh, Comedy Harness never sees it. One sign-in at a time; it ends by itself when nobody finishes it.
import { spawn } from 'node:child_process';

const CODE = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/; const URL_RE = /https:\/\/[^\s"']+/;
const LIMIT_MS = 15 * 60 * 1000; // GitHub's own codes run out after 15 minutes
let now = null; // { child, code, url, status: 'starting' | 'waiting' | 'done' | 'failed', error, ready }

const view = (r) => (r ? { status: r.status, code: r.code, url: r.url, error: r.error } : { status: 'none', code: '', url: '', error: '' });
export const ghLoginStatus = () => view(now);
export function stopGhLogin() { const r = now; now = null; if (r && ['starting', 'waiting'].includes(r.status)) { r.status = 'stopped'; clearTimeout(r.timer); r.resolve?.(); try { r.child?.kill(); } catch { /* gone */ } } }
// Resolves once the code is there (or it failed). A sign-in that waits already is given back as it is.
// bin: gh; args before its own (a .mjs stand-in in checks runs with Node). onDone: it ended, signed in or not.
export function startGhLogin({ bin, pre = [], env = process.env, onDone = () => {} } = {}) {
  if (now && ['starting', 'waiting'].includes(now.status)) return now.ready.then(() => view(now));
  const r = { child: null, code: '', url: '', status: 'starting', error: '', ready: null, resolve: null, timer: null };
  now = r;
  r.ready = new Promise((resolve) => {
    r.resolve = resolve;
    let text = '';
    const end = (status, error = '') => { if (!['starting', 'waiting'].includes(r.status)) return; r.status = status; r.error = error; clearTimeout(r.timer); resolve(); onDone(view(r)); };
    try {
      r.child = spawn(bin, [...pre, 'auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } });
    } catch (e) { end('failed', e.message); return; }
    const read = (d) => {
      text = (text + d).slice(-4000);
      if (!r.code) r.code = CODE.exec(text)?.[1] || ''; if (!r.url) r.url = URL_RE.exec(text)?.[0].replace(/[.,)]+$/, '') || '';
      if (r.code && r.url && r.status === 'starting') { r.status = 'waiting'; resolve(); }
    };
    r.child.stdout.on('data', read); r.child.stderr.on('data', read);
    r.child.on('error', (e) => end('failed', e.message));
    r.child.on('close', (code) => end(code === 0 ? 'done' : 'failed', code === 0 ? '' : text.trim().split('\n').pop().slice(0, 300) || `gh ended with code ${code}`));
    r.timer = setTimeout(() => { end('failed', 'the code ran out'); try { r.child.kill(); } catch { /* gone */ } }, LIMIT_MS); r.timer.unref?.();
  });
  return r.ready.then(() => view(r));
}
