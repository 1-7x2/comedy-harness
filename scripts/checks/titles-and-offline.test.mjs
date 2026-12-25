// Chats named without a model (public/chattitle.js), the offline notice only when the PC is offline (lib/netcheck.js),
// and a pawn in front of a pawn's move (public/chess/figures.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleFromMessages, ownText } from '../../public/chattitle.js';
import { checkInternet, createNetWatch } from '../../lib/netcheck.js';
import { figures, withPawn } from '../../public/chess/figures.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const did = (name, content) => ({ role: 'assistant', content, model: { name } });

test('a chat with only the app\'s own answers is named after them', () => {
  const t = (...m) => titleFromMessages(m);
  assert.equal(t(did('the warm-up act', 'How do trees get on the internet? They log in.')), 'How do trees get on the internet?');
  assert.equal(t(did('the warm-up act', '木はどうやってネットにつなぐ？ログインする。')), '木はどうやってネットにつなぐ？');
  assert.equal(t(did('the warm-up act', 'A horse walks into a bar. The bartender asks: Why the long face?')), 'A horse walks into a bar');
  assert.equal(t(did('cost', '**This chat:** no model calls yet (or they were made before usage was counted).')), 'Cost');
  assert.equal(t(did('status', '**Status**\n\n- **Model:** x')), 'Status');
  assert.equal(t(did('insights', '**Your chats in the last 30 days**: 12 chats')), 'Your chats in the last 30 days');
  assert.equal(t(did('context', '## What fills the window\n\n| a |')), 'What fills the window');
  assert.equal(t(did('the warm-up act', 'A joke? Yes.'), did('cost', '**This chat:** x')), 'A joke?', 'the first one names it');
  assert.equal(t({ role: 'event', kind: 'chess', chess: { opponent: null } }), 'Chess');
  assert.equal(t({ role: 'event', kind: 'chess', chess: { opponent: { name: 'qwen3:8b' } } }), 'Chess with {0}');
  assert.equal(t({ role: 'user', content: '[Shell] $ npm test', shell: { command: 'npm test' } }), '!npm test');
  assert.equal(t(), ''); assert.equal(t({ role: 'event', kind: 'interrupted', content: 'x' }), '');
});

test('what you wrote names a chat, also after a command, and as you typed it', () => {
  const joke = did('the warm-up act', 'Why? Because.');
  assert.equal(titleFromMessages([joke, { role: 'user', content: 'Fix the\nlogin page' }]), 'Fix the login page');
  assert.equal(titleFromMessages([{ role: 'user', content: 'Use find_guide("grill-me") to interview me…', typed: '/grill-me a shop' }]), '/grill-me a shop');
  assert.equal(titleFromMessages([{ role: 'user', content: '', attachments: [{ name: 'cat.png' }] }]), 'cat.png');
  const long = titleFromMessages([{ role: 'user', content: 'Please look at the parser and tell me why it skips the last line of every file' }]);
  assert.ok(long.length <= 49 && /\w…$/.test(long), long); assert.equal([...titleFromMessages([{ role: 'user', content: '🎉'.repeat(80) }])].length, 49, 'never half an emoji');
});

test('the app names a chat on every save, and never over a name of yours', () => {
  const src = /const unnamed = [\s\S]*?\nfunction nameChat\(s\) \{[\s\S]*?\n\}/.exec(app)[0];
  const run = (s, autoTitle = true) => { new Function('state', 'titleFromMessages', 'T', 'renderHeader', 's', `${src}\nnameChat(s);`)({ settings: { autoTitle } }, titleFromMessages, (x, a) => x.replace('{0}', a), () => {}, s); return s.title; };
  const joke = did('the warm-up act', 'Why? Because.'); const board = (opponent) => ({ role: 'event', kind: 'chess', chess: { opponent } });
  const s = { title: 'New Conversation', messages: [board(null)] }; assert.equal(run(s), 'Chess'); s.messages = [board({ name: 'qwen3' })]; assert.equal(run(s), 'Chess with qwen3', 'a better one once the game starts');
  assert.equal(run({ title: 'My trees', messages: [joke] }), 'My trees'); assert.equal(run({ title: 'Mine now', autoNamed: 'Why?', messages: [joke] }), 'Mine now');
  assert.equal(run({ title: 'New Conversation', messages: [joke] }, false), 'New Conversation', 'naming is off in Settings'); assert.equal(run({ title: 'New Conversation', subagent: true, messages: [joke] }), 'New Conversation');
  assert.match(app, /function touch\(s[^\n]*\n[^\n]*\n[^\n]*\n  nameChat\(s\);/); assert.match(app, /if \(!unnamed\(s\) \|\| !state\.settings\.autoTitle\) return;/, 'the model still writes a better one');
});

const wifi = { wifi: [{ address: '192.168.1.5', internal: false }] };
test('one failed try is not "offline": it asks again before it says so', async () => {
  let n = 0; const after = (k) => async () => { if (++n < k) throw new Error('slow'); return { status: 204 }; };
  const opts = { ifaces: wifi, probes: ['a'], gap: 1 };
  assert.deepEqual(await checkInternet({ ...opts, fetchImpl: after(3) }), { online: true }); assert.equal(n, 3);
  n = 0; assert.deepEqual(await checkInternet({ ...opts, fetchImpl: after(99) }), { online: false, reason: 'no-internet' }); assert.equal(n, 3);
  n = 0; assert.deepEqual(await checkInternet({ ...opts, tries: 1, fetchImpl: after(99) }), { online: false, reason: 'no-internet' }); assert.equal(n, 1);
  assert.deepEqual(await checkInternet({ ...opts, ifaces: {}, fetchImpl: after(1) }), { online: false, reason: 'no-network' });
});

test('an app too busy to read the answer in time is not offline', async () => {
  // The answer is there after 20 ms, but the app is busy for longer than the try may take (as while it starts).
  let n = 0; const fetchImpl = (u, { signal }) => new Promise((ok, no) => { n++; setTimeout(() => (signal.aborted ? no(new Error('too late')) : ok({ status: 204 })), 20); signal.addEventListener('abort', () => no(new Error('aborted'))); if (n === 1) setTimeout(() => { const end = Date.now() + 120; while (Date.now() < end); }, 1); });
  assert.deepEqual(await checkInternet({ ifaces: wifi, probes: ['a'], timeout: 15, gap: 1, tries: 3, fetchImpl }), { online: true }); assert.ok(n > 1);
});

test('"offline" is forgotten soon, "online" is kept for a while', async () => {
  const asked = []; let online = false; const w = createNetWatch({ ttl: 60000, offlineTtl: 0, check: async (o) => { asked.push(o); return { online }; } });
  assert.equal((await w.get()).online, false); online = true; await new Promise((r) => setTimeout(r, 2)); assert.equal((await w.get()).online, true, 'asked again'); assert.equal((await w.get()).online, true); assert.equal(asked.length, 2);
  assert.deepEqual(asked, [{}, { tries: 1 }]);
});

test('the page never decides it is offline by the browser\'s flag alone', () => {
  assert.equal((app.match(/navigator\.onLine/g) || []).length, 1, 'only when there is no server to ask'); assert.match(app, /catch \{ if \(!navigator\.onLine/);
  assert.match(app, /addEventListener\('offline', \(\) => checkNet\(true\)\)/); assert.match(app, /if \(off\) netState\.again = setTimeout\(\(\) => checkNet\(true\), 10000\)/);
  assert.equal((app.match(/online: netState\.online/g) || []).length, 2, 'Auto picks a model by the same answer');
});

test('every move in the list has its piece, pawns too', () => {
  const show = (x) => withPawn(figures(x)).replace('\uFE0E', '');
  assert.deepEqual(['f5', 'e3', 'bxa6', 'exd8=Q#', 'e8=N+', 'Nf3', 'O-O', 'Bc4+'].map(show), ['♟f5', '♟e3', '♟bxa6', '♟exd8=♛#', '♟e8=♞+', '♞f3', 'O-O', '♝c4+']);
  const view = fs.readFileSync(path.join(ROOT, 'public', 'chessview.js'), 'utf8'); assert.equal((view.match(/withPawn\(figures\(/g) || []).length, 4, 'the list, the review and its sentences');
});

// 2026-12-25: "/flip" stood in your own message as "Flip a coin.", and /grill-me as a whole page written for the AI.
test('a command stays in the chat the way you typed it', () => {
  const page = 'Use find_guide("grill-me") to interview me about a shop.';
  assert.equal(ownText({ role: 'user', content: page, typed: '/grill-me a shop' }), '/grill-me a shop'); assert.equal(ownText({ role: 'user', content: 'hello' }), 'hello');
  assert.equal(ownText({ role: 'user', content: page, typed: 'x'.repeat(200) }), page, 'an older chat kept only the first 200 letters of it'); assert.equal(ownText(null), '');
});
