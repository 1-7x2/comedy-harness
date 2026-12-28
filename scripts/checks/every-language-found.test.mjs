// Searching in every language (2026-12-28): the notes of an Obsidian vault were not found with a word that has an accent (ü, é, ñ) and
// never in Korean, and the AI's search in earlier chats found nothing in Korean, Japanese, Chinese, Russian and Thai. And what
// the AI adds to a note lands below the heading, not in a block of code, and leaves the rest of the note alone.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { obsidianTools } from '../../lib/obsidian.js';
import { recallChats } from '../../public/textrules.js';
import { startServer } from './fixtures/app-server.mjs';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ch-lang-'))); after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));
const TEXTS = { de: ['Der Frühlingsgarten braucht Äpfel und Übungen', 'Frühlingsgarten', 'Äpfel', 'ubungen'], fr: ['Une idée à garder pour la crème brûlée', 'idée', 'crème'], es: ['El niño come piña', 'niño', 'piña'], ko: ['김치찌개 요리법과 회의 일정', '김치찌개', '회의'], ja: ['来週の会議はガーデンで行います', '会議', 'ガーデン', '来週の会議'], zh: ['花园里的苹果树需要浇水', '苹果树', '花园'], ru: ['Отчёт о чайной плантации готов', 'отчёт', 'чайной'], pt: ['A maçã está no porão', 'maçã', 'porão'], th: ['สวนแอปเปิลสวยมาก', 'แอปเปิล'], en: ['The greenhouse needs seventeen lamps', 'greenhouse'] };

test('a note is found by its words in every language, and by its tags', async () => {
  fs.mkdirSync(path.join(tmp, 'vault', '.obsidian'), { recursive: true }); for (const [k, [t]] of Object.entries(TEXTS)) fs.writeFileSync(path.join(tmp, 'vault', `note ${k}.md`), `${t}\n${k === 'de' ? '#menü' : k === 'ru' ? '#проект/чай' : ''}\n`);
  const tools = obsidianTools({ vaultFor: () => path.join(tmp, 'vault') }); const hits = async (a) => (await tools.note_search(a, '')).meta.studio.hits.map((h) => h.name);
  for (const [k, [, ...words]] of Object.entries(TEXTS)) for (const w of words) if (w !== '来週の会議') assert.deepEqual(await hits({ query: w }), [`note ${k}`], w);
  assert.deepEqual(await hits({ tag: '#menü' }), ['note de']); assert.deepEqual(await hits({ tag: 'проект' }), ['note ru']); assert.deepEqual(await hits({ tag: 'про' }), []);
});

test('what is added under a heading is not in a block of code, and the rest of the note stays as it was', async () => {
  const file = path.join(tmp, 'vault', 'Dev.md'); const tools = obsidianTools({ vaultFor: () => path.join(tmp, 'vault') }); const top = '# Setup\n\nIntro\n\n\n\nStays.\n\n## Install\n\n```bash\n# first\nnpm i\n\n\n# second\nnpm start\n```\n\nDone.\n';
  fs.writeFileSync(file, `${top}\n## Later\n\nx\n`); await tools.note_append({ note: 'Dev', heading: 'Install', content: 'NEW LINE' }, '', {}); assert.equal(fs.readFileSync(file, 'utf8'), `${top}\nNEW LINE\n\n## Later\n\nx\n`);
  fs.writeFileSync(file, 'a\n\n## Related\n\n- [[X]]\n\n```sh\n# c\n```\n'); await tools.note_link({ from: 'Dev', to: 'note en', both: false }, '', {}); assert.equal(fs.readFileSync(file, 'utf8'), 'a\n\n## Related\n\n- [[X]]\n\n```sh\n# c\n```\n- [[note en]]\n');
});

test('an earlier chat is found by its words in every language', async () => {
  const chats = Object.entries(TEXTS).map(([k, [t]]) => ({ id: `s_${k}`, title: k, created: 1, updated: 1, messages: [{ id: 'm1', role: 'user', content: t, ts: 1 }, { id: 'm2', role: 'assistant', content: 'ok', ts: 1 }] }));
  for (const [k, [, ...words]] of Object.entries(TEXTS)) for (const w of words) assert.deepEqual(recallChats(chats, w).map((r) => r.id), [`s_${k}`], w); assert.deepEqual(recallChats(chats, '電車'), []);
  const app = await startServer('lang'); // (and through the index, as the app asks)
  try { for (const c of chats) await app.srv.callApi('PUT', `/api/sessions/${c.id}`, c); for (const [k, [, ...words]] of Object.entries(TEXTS)) for (const w of words) { const r = await app.srv.recallFromIndex(w); assert.ok(r.some((x) => x.id === `s_${k}`), `${w}: ${JSON.stringify(r).slice(0, 120)}`); } } finally { await app.stop(); }
});
