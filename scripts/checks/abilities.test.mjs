// Checks for what every AI is told about itself (public/abilities.js), checking pages without a web server
// (public/preview.js), and the latest chats for "what's my previous conversation?" (public/textrules.js recallChats).
// Run: node --test scripts/checks. Not packaged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { asksAbout, abilityNote } from '../../public/abilities.js';
import { isStaticServer, previewForFileUrl, previewNote } from '../../public/preview.js';
import { recallChats, RECALL_HINT } from '../../public/textrules.js';

test('questions about the AI itself get the feature list; requests and ordinary questions do not', () => {
  for (const t of ['Can you see my earlier chats?', 'can u browse the web?', 'What tools do you have?', 'what can you do', 'Are you able to make Obsidian notes?', 'Do you have memory?', 'who are you', 'kamu bisa apa?', 'bisa liat chat sebelumnya gak?', 'fiturnya apa aja', 'Can you reverse engineer an app?', 'what are your limitations'])
    assert.ok(asksAbout(t), t);
  for (const t of ['create a calculator app', 'can you make a calculator app', 'fix the login page', 'Can you open https://example.com and summarize it', 'write a poem', 'what is the capital of France?'])
    assert.ok(!asksAbout(t), t);
});

test('the feature list fits the mode, the model and the settings', () => {
  assert.match(abilityNote({}), /you CAN look through the user's earlier conversations/);
  assert.match(abilityNote({ mode: 'chat' }), /Chat mode is on right now/);
  assert.match(abilityNote({ vision: false }), /built-in vision/);
  assert.match(abilityNote({ vision: true }), /you can see images/);
  assert.match(abilityNote({ internet: false }), /Internet access is turned off/);
  assert.match(abilityNote({ folder: false }), /Documents\\Comedy Harness\\Projects/);
});

test('a web server only to look at a page is answered with the preview address; real servers still run', () => {
  for (const c of ['npx http-server .', 'npx -y serve', 'npx live-server', 'python -m http.server 8000', 'py -m http.server', 'npm install -g http-server', 'php -S localhost:8000']) assert.ok(isStaticServer(c), c);
  for (const c of ['node server.js', 'npm start', 'npx vite', 'npm install express', 'python app.py']) assert.ok(!isStaticServer(c), c);
  assert.match(previewNote('http://127.0.0.1:5000/t/'), /http:\/\/127\.0\.0\.1:5000\/t\/index\.html/);
});

test('file:/// addresses inside the folder open at the preview address; outside it they do not', () => {
  const base = 'http://127.0.0.1:5000/tok/';
  assert.equal(previewForFileUrl('file:///C:/Users/me/Proj/index.html', 'C:\\Users\\me\\Proj', base), `${base}index.html`);
  assert.equal(previewForFileUrl('file:///C:/Users/me/Proj/sub%20dir/a.html', 'C:\\Users\\me\\Proj', base), `${base}sub%20dir/a.html`);
  assert.equal(previewForFileUrl('file:///C:/Windows/win.ini', 'C:\\Users\\me\\Proj', base), null);
  assert.equal(previewForFileUrl('file:///C:/Users/me/Project2/x.html', 'C:\\Users\\me\\Proj', base), null);
});

test('"what\'s my previous conversation?": the latest chats, newest first, with what was asked and answered', () => {
  assert.ok(RECALL_HINT.test("What's previous conversation."));
  const chat = (id, title, q, a, updated) => ({ id, title, updated, messages: [{ role: 'user', content: q }, { role: 'assistant', content: a }] });
  const list = recallChats([chat('a', 'Knock knock fun', 'Knock knock.', "Who's there?", 1), chat('b', 'Color Harmony Expert', 'Detect this color palette.', 'Navy, coral and cream.', 3), chat('now', 'New', "What's previous conversation.", '', 4)],
    "What's previous conversation.", { exclude: 'now' });
  assert.equal(list[0].title, 'Color Harmony Expert');
  assert.equal(list[0].latest, true);
  assert.equal(list[0].snippet, 'Detect this color palette.');
  assert.equal(list[0].answer, 'Navy, coral and cream.');
  assert.ok(!list.some((x) => x.id === 'now'));
});
