// Stack Overflow, npm and Reddit ask a program whether it is a robot. The AI got the words of that check as if they were the page, with a note about
// JavaScript, and couldn't know that it had read nothing (2026-12-30). lib/robotcheck.js; the check itself is never worked around.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { htmlToRichPage } from '../../lib/browserengine.js';
import { isRobotCheck, programDoor } from '../../lib/robotcheck.js';
import { startServer } from './fixtures/app-server.mjs';

const app = await startServer('robot'); const PAGES = {
  '/cloudflare': [403, '<html><head><title>Just a moment...</title></head><body><h1>example.com</h1><p>Performing security verification</p><p>This website uses a security service to protect against malicious bots.</p><script>window._cf_chl_opt={}</script></body></html>'],
  '/reddit': [200, '<!DOCTYPE html><html><head><title>Reddit</title></head><body><form><input type="hidden" name="js_challenge" value="1"></form><script>document.forms[0].submit()</script></body></html>'],
  '/shop': [200, `<html><head><title>Frog shop</title></head><body><article>${'<p>We sell wooden frogs of every size, painted by hand, and send them to you within three days of your order.</p>'.repeat(20)}</article><form><div class="g-recaptcha" data-sitekey="x"></div><input name="mail"><button>Send</button></form></body></html>`],
};
const DATA = JSON.stringify(Array.from({ length: 9000 }, (_, i) => ({ id: i, name: `frog number ${i}` }))); PAGES['/data.json'] = [200, DATA];
const site = http.createServer((q, r) => { const [code, html] = PAGES[q.url] || [404, 'no']; r.writeHead(code, { 'content-type': q.url.endsWith('.json') ? 'application/json' : 'text/html' }); r.end(html); }); await new Promise((ok) => { site.listen(0, '127.0.0.1', ok); }); after(async () => { site.closeAllConnections(); site.close(); await app.stop(); });
const read = async (p) => app.text(await app.srv.tools.web_fetch({ url: `http://127.0.0.1:${site.address().port}${p}` }, app.ws, app.ctx()));

test('the AI is told that it read nothing', async () => { for (const p of ['/cloudflare', '/reddit']) { const t = await read(p); assert.match(t, /NOTHING of the page was read/, p); assert.doesNotMatch(t, /appears to require JavaScript/, p); } });
test('a page with a text of its own is read, also when a form on it has such a check', async () => { const t = await read('/shop'); assert.match(t, /wooden frogs of every size/); assert.doesNotMatch(t, /robot check/); assert.equal(htmlToRichPage(PAGES['/shop'][1], 'http://x/').captchaBlocked, false); assert.equal(htmlToRichPage('<title>Check</title><div class="g-recaptcha"></div>', 'http://x/').captchaBlocked, true); });
test('which pages are only a check', () => {
  for (const x of [{ title: 'Just a moment...', text: '' }, { title: 'Attention Required! | Cloudflare', text: 'Sorry, you have been blocked' }, { title: 'www.reddit.com', text: "You've been blocked by network security. To continue, log in to your Reddit account" }, { title: 'Robot or human?', text: 'Activate and hold the button to confirm that you’re human. Thank you!' }, { title: 'x', text: 'Verifying you are human. This may take a few seconds.' }, { title: 'Google', text: 'Our systems have detected unusual traffic from your computer network.' }]) assert.ok(isRobotCheck(x), x.title);
  for (const x of [{ title: 'How a captcha works', text: `${'A captcha asks people to verify you are human. '.repeat(60)}` }, { title: 'Sign in', text: 'Name Password Sign in' }, { title: 'Blocks for children', text: 'Wooden blocks' }, { title: 'App', text: '' }]) assert.ok(!isRobotCheck(x), x.title);
});
test('two doors for programs: Stack Exchange and npm', async () => {
  const asked = []; const get = async (url) => { asked.push(url); if (/\/answers\?/.test(url)) return { items: [{ score: 9, body: '<p>second</p>' }, { score: 3, is_accepted: true, body: '<p>the one</p>' }] }; if (/stackexchange/.test(url)) return { items: [{ title: 'Why?', body: '<p>because</p>', answer_count: 7 }] }; if (/latest$/.test(url)) return { name: '@a/b', version: '2.0.1', dependencies: { c: '^1' }, license: 'MIT' }; return { name: '@a/b', description: 'joins', readme: '# b\nUse it', time: { '2.0.1': '2026-01-02T00:00:00Z' } }; }; const toText = (h) => h.replace(/<[^>]+>/g, '');
  const so = await programDoor('https://stackoverflow.com/questions/12/why', { get, toText }); assert.match(so.text, /# Why\?[\s\S]*because[\s\S]*3 points, accepted\)\n\nthe one[\s\S]*9 points\)\n\nsecond[\s\S]*7 answers in all/); assert.match(asked[0], /api\.stackexchange\.com\/2\.3\/questions\/12\?site=stackoverflow/); assert.ok(await programDoor('https://cooking.stackexchange.com/q/5', { get, toText })); assert.match(asked.at(-1), /site=cooking/);
  const npm = await programDoor('https://www.npmjs.com/package/@a/b', { get, toText }); assert.match(npm.text, /# @a\/b 2\.0\.1[\s\S]*joins[\s\S]*Published 2026-01-02, license MIT\. Dependencies: c \^1\.[\s\S]*Use it/); for (const u of ['https://www.reddit.com/r/x', 'https://stackoverflow.com/tags', 'https://evil-stackoverflow.com/questions/1', 'nonsense']) assert.equal(await programDoor(u, { get, toText }), null, u);
});

// Data from the web is often one line of 300,000 letters: it stopped after 38,000, without a word, and nothing reached the rest (T57).
test('one endless line is read to its end, and nothing of it is lost', async () => {
  const url = `http://127.0.0.1:${site.address().port}/data.json`; let all = ''; let offset = 1; let calls = 0; for (; offset && calls < 20; calls++) { const t = app.text(await app.srv.tools.web_fetch({ url, offset }, app.ws, app.ctx())); offset = Number(/read on with web_fetch and offset (\d+)/.exec(t)?.[1]) || 0; all += t.replace(/^HTTP[^\n]*\n\n/, '').replace(/\n\n\((?:A very long|…)[\s\S]*$/, '').replace(/\n/g, ''); }
  assert.ok(DATA.length > 300000 && calls < 12, `${calls} calls`); assert.deepEqual(JSON.parse(all), JSON.parse(DATA));
});
