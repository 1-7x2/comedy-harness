// Pictures from the web by description (find_images): choosing what fits (lib/webimages.js), downloading it safely,
// the requests that ask to see something and the harness's own finish (public/webpics.js), and the server's side.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createWebImages, rankImages, pictureName, pictureType, privateAddress, formatFoundImages, searchOpenverse, searchCommons, searchBraveImages, searchSearxngImages, siteOf, MAX_BYTES } from '../../lib/webimages.js';
import { pictureQuery, picturesForEach, wantsPictures, finishPictures, plainPictures, pictureNames, pictureLookup, cleanPicture, FIND_IMAGES_PARAMS } from '../../public/webpics.js';
import { IMAGE_ENGINES, strictImages } from '../../lib/browsersearch.js';
import { TOOL_TRIGGERS, wordsNeedTool, TOOL_ALIASES } from '../../public/toolrepair.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-webimages-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

const png = (w, h, tail = '') => { const b = Buffer.alloc(64); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return Buffer.concat([b, Buffer.from(tail)]); };
const pic = (n, over = {}) => ({ title: `A frog wearing a hat ${n}`, image: `https://img.example/${n}.png`, page: `https://site${n}.example/frog-hat`, thumb: '', ...over });
const answer = (buf, { status = 200, headers = {} } = {}) => new Response(status >= 300 && status < 400 ? null : buf, { status, headers });
const publicDns = async () => [{ address: '93.184.216.34' }];

test('only pictures about the description count, the thing itself before things with it printed on', () => {
  const list = rankImages('frog wearing a hat', [{ name: 'Web', trusted: true, images: [
    pic(1, { title: 'Minimalist Laptop Wallpapers', page: 'https://w.example/laptop' }),
    pic(2, { title: 'Frog Wearing Hat Sweatshirt' }),
    pic(3, { title: '', page: 'https://p.example/photos/tree-frog-wearing-tiny-hat.html' }),
    pic(4, { title: 'Frog wearing a hat', w: 64, h: 64 }),
    pic(5, { title: 'Frog wearing a hat in the rain', size: '1200 × 800' }),
  ] }]);
  assert.deepEqual(list.map((x) => x.image.match(/\d/)[0]), ['3', '5', '2'], 'no laptop, no icon, the sweatshirt last');
  assert.equal(list[1].w, 1200);
  assert.equal(rankImages('Spooder-Man meme', [{ name: 'Web', trusted: true, images: [pic(1), pic(2)] }]).length, 0, 'made-up results: nothing beats a random picture');
  assert.equal(rankImages('frog sweatshirt', [{ name: 'Web', images: [pic(1, { title: 'Frog on a rock' }), pic(2, { title: 'Frog sweatshirt' })] }])[0].title, 'Frog sweatshirt', 'asked for: not held against it');
  assert.equal(rankImages('frog hat', [{ name: 'Web', images: [1, 2, 3, 4].map((n) => pic(n, { page: 'https://one.example/frog-hat' })) }]).length, 2, 'two from one page at most');
});

test('names are words of the description; non-Latin ones get a plain name', () => {
  assert.match(pictureName('a frog wearing a hat', 2, 'k3'), /^web:frog-[a-z-]+-k3-2$/);
  assert.equal(pictureName('柴犬', 1, 'a1'), 'web:picture-a1-1');
  assert.deepEqual(pictureNames('![x](web:frog-hat-k3-1) {"image":"web:cat-b2-4"} web:'), ['web:frog-hat-k3-1', 'web:cat-b2-4']);
});

test('what a file is comes from its first bytes; no SVG, no page', () => {
  assert.deepEqual(pictureType(png(640, 480)), { type: 'image/png', ext: 'png', w: 640, h: 480 });
  const webp = Buffer.alloc(40); webp.write('RIFF', 0); webp.write('WEBPVP8X', 8); webp.writeUIntLE(799, 24, 3); webp.writeUIntLE(599, 27, 3);
  assert.deepEqual(pictureType(webp), { type: 'image/webp', ext: 'webp', w: 800, h: 600 });
  for (const t of ['<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', '<!doctype html><title>x</title>', '']) assert.equal(pictureType(Buffer.from(t)), null);
});

test('addresses on this PC or its network are never asked, also after a redirect or through a name', async () => {
  for (const a of ['127.0.0.1', '10.0.0.4', '192.168.1.1', '172.20.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '224.0.0.1']) assert.ok(privateAddress(a), a);
  for (const a of ['93.184.216.34', '172.32.0.1', '2606:2800:220:1::1']) assert.ok(!privateAddress(a), a);
  const asked = [];
  const run = async (image, { lookup = publicDns, reply } = {}) => createWebImages({ dir: path.join(tmp, 'priv'), lookup, sources: () => [{ name: 'S', run: async () => [pic(1, { image })] }], fetchImpl: async (u) => { asked.push(String(u)); return reply(u); } }).find('frog hat');
  for (const image of ['http://127.0.0.1:7777/frog.png', 'http://localhost/frog.png', 'http://router.local/frog.png', 'http://[::1]/frog.png', 'http://192.168.0.1/frog.png']) assert.equal((await run(image, { reply: () => answer(png(500, 500)) })).images.length, 0, image);
  assert.deepEqual(asked, [], 'none of them was asked');
  assert.equal((await run('https://evil.example/frog.png', { lookup: async () => [{ address: '192.168.0.1' }], reply: () => answer(png(500, 500)) })).images.length, 0, 'a name that points home');
  assert.equal((await run('https://ok.example/frog.png', { reply: (u) => (u.host === 'ok.example' ? answer(null, { status: 302, headers: { location: 'http://127.0.0.1/secret' } }) : answer(png(500, 500))) })).images.length, 0);
  assert.deepEqual(asked, ['https://ok.example/frog.png'], 'the redirect home was not followed');
});

test('find: checks each download, drops doubles, falls back to the small copy, keeps the source', async () => {
  const dir = path.join(tmp, 'find'); const shots = { 1: () => answer(png(900, 600, 'one')), 2: () => answer(png(900, 600, 'one')), 3: () => answer(Buffer.from('<!doctype html><p>log in</p>'.padEnd(80))), 4: () => answer('no', { status: 403 }), 5: () => answer(png(50, 50)), 6: () => answer(Buffer.alloc(9), { headers: { 'content-length': String(MAX_BYTES + 1) } }), 7: () => answer(png(700, 700, 'seven')), small: () => answer(png(300, 200, 'small')) };
  const web = createWebImages({ dir, lookup: publicDns, sources: () => [
    { name: 'Broken', run: async () => { throw new Error('HTTP 500'); } }, { name: 'Off', run: null },
    { name: 'Web', trusted: true, run: async () => [1, 2, 3, 4, 5, 6, 7].map((n) => pic(n, n === 4 ? { thumb: 'https://img.example/small.png', by: 'Ann', license: 'CC BY 2.0' } : {})) },
  ], fetchImpl: async (u) => shots[path.basename(u.pathname, '.png')]() });
  const r = await web.find('  a frog   wearing a hat ', { count: 2 });
  assert.equal(r.query, 'a frog wearing a hat'); assert.equal(r.count, 2);
  assert.equal(r.images.length, 3, 'one of the doubles, the small copy, and the last');
  assert.deepEqual(r.images.map((x) => x.site).sort(), ['site1.example', 'site4.example', 'site7.example'].map((s, i) => (i ? s : r.images.find((x) => /site[12]/.test(x.site)).site)).sort());
  const four = r.images.find((x) => x.site === 'site4.example'); assert.equal(four.w, 300); assert.equal(four.license, 'CC BY 2.0'); assert.equal(four.page, 'https://site4.example/frog-hat');
  assert.deepEqual(r.tried, [{ name: 'Broken', why: 'HTTP 500' }]);
  const kept = await web.file(four.key); assert.equal(kept.type, 'image/png'); assert.ok(fs.existsSync(kept.path));
  fs.rmSync(kept.path); assert.ok(fs.existsSync((await web.file(four.key)).path), 'one that was tidied away comes back');
  for (const k of ['../../settings', '', 'x'.repeat(16) + '/', 'ABCDEFGHIJKLMNOP', 'a'.repeat(16)]) assert.equal(await web.file(k), null, k);
  await assert.rejects(web.find('  '), /query is required/);
  const ac = new AbortController(); ac.abort(); await assert.rejects(web.find('frog hat', { signal: ac.signal }), { name: 'AbortError' });
});

test('the sources: strict safe search, the author and license go with a free picture', async () => {
  for (const e of IMAGE_ENGINES.map(strictImages)) assert.match(e.url('a b'), /adlt=strict|kp=1/);
  const urls = []; const ask = (body) => async (u) => { urls.push(u); return { status: 200, text: JSON.stringify(body) }; };
  const ov = await searchOpenverse('frog', 5, { fetch: ask({ results: [{ title: 'Frog', url: 'https://i.example/f.jpg', foreign_landing_url: 'https://flickr.example/1', creator: 'Ann', license: 'by-sa', license_version: '2.0' }] }) });
  assert.equal(ov[0].license, 'CC BY-SA 2.0'); assert.match(urls.pop(), /mature=false/);
  const wm = await searchCommons('frog', 5, { clean: (s) => s.replace(/<[^>]+>/g, ''), fetch: ask({ query: { pages: { 2: { index: 2, title: 'File:B.jpg', imageinfo: [{ thumburl: 'https://u.example/b.jpg', descriptionurl: 'https://c.example/B' }] }, 1: { index: 1, title: 'File:Tree frog.jpg', imageinfo: [{ thumburl: 'https://u.example/a.jpg', descriptionurl: 'https://c.example/A', extmetadata: { Artist: { value: '<a>Bo</a>' }, LicenseShortName: { value: 'CC0' } } }] } } } }) });
  assert.deepEqual(wm.map((x) => x.title), ['Tree frog', 'B']); assert.equal(wm[0].by, 'Bo');
  assert.match((await searchBraveImages('frog', 5, { key: 'k', fetch: ask({ results: [{ title: 'F', url: 'https://p.example', properties: { url: 'https://i.example/f.png' } }] }) }))[0].image, /f\.png/); assert.match(urls.pop(), /safesearch=strict/);
  assert.equal((await searchSearxngImages('frog', 5, { searchUrl: 'http://my.example/search?q=frog&format=json', fetch: ask({ results: [{ title: 'F', url: 'https://p.example', img_src: '//i.example/f.png' }, { title: 'page' }] }) }))[0].image, 'https://i.example/f.png'); assert.match(urls.pop(), /categories=images/);
  await assert.rejects(searchOpenverse('x', 1, { fetch: async () => ({ status: 429, text: '' }) }), /HTTP 429/);
  assert.equal(siteOf('https://www.etsy.com/x'), 'etsy.com');
});

test('asking to see something, in every language; not making, editing or the user\'s own files', () => {
  for (const [t, want] of [['show me a frog wearing a hat', 'frog wearing a hat'], ['Can you show me pictures of a red panda?', 'red panda'], ['what does an axolotl look like?', 'axolotl'], ['find me some spider-man memes', 'spider-man meme'], ['send me a photo of Mount Fuji please', 'Mount Fuji'], ['tunjukkan gambar kucing oren', 'kucing oren'], ['kasih liat kodok pake topi dong', 'kodok pake topi'], ['muéstrame fotos de gatos naranjas', 'gatos naranjas'], ['me mostra uma foto do Cristo Redentor', 'Cristo Redentor'], ['à quoi ressemble un axolotl ?', 'axolotl'], ['wie sieht ein Axolotl aus?', 'Axolotl'], ['как выглядит аксолотль?', 'аксолотль'], ['柴犬の画像を見せて', '柴犬'], ['고양이 사진 보여줘', '고양이'], ['给我看一张熊猫的照片', '熊猫']]) assert.equal(pictureQuery(t), want, t);
  for (const t of ['show me the code', 'show me how to tie a tie', 'show me a list of fruits', 'draw me a frog with a hat', 'generate an image of a dog', 'what does this error look like', 'fix the image upload in the app', 'crop this photo', 'show me the files in this folder', 'add a picture of the team to the website', 'show me the weather', 'hello', '']) assert.equal(pictureQuery(t), '', t);
  for (const t of ['Rank the 3 cutest wild animals, with a real photo of each', 'daftar 3 gunung dengan fotonya', 'lista de 3 playas con fotos', 'compare these phones and include images']) assert.ok(picturesForEach(t) && wantsPictures(t), t);
  for (const t of ['build a website with images', 'a slide deck with pictures', 'sort the folder with my photos', 'show me a frog wearing a hat', 'hello']) assert.ok(!picturesForEach(t), t);
  const re = TOOL_TRIGGERS.find(([n]) => n === 'find_images')[1];
  assert.ok(re.test('show me a frog wearing a hat')); assert.ok(!wordsNeedTool('show me a frog wearing a hat'), 'the short prompt is enough for it');
  assert.equal(TOOL_ALIASES.image_search, 'find_images'); assert.deepEqual(FIND_IMAGES_PARAMS.required, ['query']);
});

test('the finish: pictures found but not shown are added, made-up names go, a chosen one stays', () => {
  const found = [{ count: 2, images: [1, 2, 3].map((n) => ({ id: `web:frog-hat-k3-${n}`, title: `Frog [${n}]`, page: `https://p.example/${n}`, site: 'p.example' })) }];
  const known = (id) => found[0].images.some((x) => x.id === id);
  assert.equal(finishPictures('Here is a frog.', found, { known }), 'Here is a frog.\n\n![Frog 1](web:frog-hat-k3-1) ![Frog 2](web:frog-hat-k3-2)');
  const good = 'Look:\n\n![a frog](web:frog-hat-k3-3)'; assert.equal(finishPictures(good, found, { known }), good);
  assert.equal(finishPictures('```ui\n{"image":"web:frog-hat-k3-1"}\n```', found, { known }), '```ui\n{"image":"web:frog-hat-k3-1"}\n```', 'shown inside a ui block');
  assert.match(finishPictures('A ![x](web:frog-made-up-1) B', found, { known }), /^A {2}B\n\n!\[Frog 1\]/, 'a made-up name is dropped');
  assert.equal(finishPictures('A ![x](web:nope-1-1) B', [], { known }), 'A  B');
  assert.equal(finishPictures('None of these show a frog in a hat.', found, { known }), 'None of these show a frog in a hat.', 'the model looked and said so');
  const info = pictureLookup([{ webImages: { images: found[0].images.map((x) => ({ ...x, key: 'abcdefgh01234567' })) } }]);
  const good1 = { id: 'web:a-b1-1', key: 'abcdefgh01234567', page: 'https://p.example/1', w: 5, h: 6 };
  assert.equal(cleanPicture(good1).w, 5);
  for (const bad of [{ page: 'javascript:alert(1)' }, { key: '../../settings' }, { id: 'web:"><img' }, { page: '' }]) assert.equal(cleanPicture({ ...good1, ...bad }), null, JSON.stringify(bad));
  assert.equal(cleanPicture({ ...good1, w: '1" onload="x' }).w, 0, 'an imported chat cannot put markup in a size');
  assert.equal(plainPictures('![a frog](web:frog-hat-k3-1) ![](web:nope-1-1)', info), '[a frog (p.example)](https://p.example/1) picture');
  assert.match(formatFoundImages({ query: 'q', ...found[0] }), /NOT seen them yet[\s\S]*!\[short caption\]\(web:frog-hat-k3-1\)/);
  assert.match(formatFoundImages({ query: 'q', ...found[0] }, { canShow: false }), /https:\/\/p\.example\/2[\s\S]*terminal/);
});

test('the server: the tool answers, a picture is served only to the app, strangers and other names get nothing', async () => {
  const stand = http.createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(/openverse|\/v1\//.test(req.url) ? { results: [{ title: 'Frog wearing a hat', url: `http://127.0.0.1:${stand.address().port}/f.png`, foreign_landing_url: 'https://p.example/frog-hat' }] } : {})); });
  await new Promise((ok) => stand.listen(0, '127.0.0.1', ok));
  const data = path.join(tmp, 'server'); fs.mkdirSync(path.join(data, 'web-images'), { recursive: true });
  const key = 'abcdefgh01234567'; fs.writeFileSync(path.join(data, 'web-images', `${key}.png`), png(300, 200)); fs.writeFileSync(path.join(data, 'web-images', `${key}.json`), JSON.stringify({ key, ext: 'png', type: 'image/png' }));
  const probe = http.createServer(); await new Promise((ok) => probe.listen(0, '127.0.0.1', ok)); const port = probe.address().port; await new Promise((ok) => probe.close(ok));
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, COMEDY_DATA: data, COMEDY_LEGACY_DATA: path.join(tmp, 'legacy'), COMEDY_PORT: String(port), COMEDY_OBSIDIAN_DATA_BASE: path.join(tmp, 'obs'), COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_OUTPUT_DIR: path.join(tmp, 'out'), COMEDY_IMAGE_SOURCES: `http://127.0.0.1:${stand.address().port}` } });
  const at = `http://127.0.0.1:${port}`; const post = (p, body) => fetch(at + p, { method: 'POST', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(`${at}/api/info`, { headers: { 'x-comedy': '1' } })).ok) break; } catch { /* starting */ } if (i > 150) throw new Error('the server did not start'); await new Promise((ok) => setTimeout(ok, 200)); }
    const tool = await post('/api/tools/find_images', { args: { query: 'frog wearing a hat' }, workspace: '', sessionId: 't' });
    assert.equal(tool.ok, false); assert.match(tool.output, /No pictures found[\s\S]*none let the picture be downloaded/, 'a picture on this PC is not downloaded, whoever lists it');
    assert.match((await post('/api/web-images', { query: 'frog wearing a hat' })).error, /No pictures found/);
    const ok = await fetch(`${at}/web-image/${key}`); assert.equal(ok.status, 200); assert.equal(ok.headers.get('content-type'), 'image/png'); assert.equal(ok.headers.get('x-content-type-options'), 'nosniff'); assert.match(ok.headers.get('content-security-policy'), /sandbox/); await ok.arrayBuffer();
    for (const [p, h] of [[`/web-image/${key}`, { 'sec-fetch-site': 'cross-site' }], ['/web-image/aaaaaaaaaaaaaaaa', {}]]) assert.equal((await fetch(at + p, { headers: h })).status, 404, p);
    assert.equal((await fetch(`${at}/api/web-images`, { method: 'POST', body: '{}' })).status, 403, 'the search needs the app\'s header');
    await fetch(`${at}/api/settings`, { method: 'PUT', headers: { 'x-comedy': '1', 'content-type': 'application/json' }, body: JSON.stringify({ webSearch: false }) });
    assert.match((await post('/api/web-images', { query: 'frog' })).error, /internet is turned off/i);
  } finally { child.kill(); stand.close(); await new Promise((ok) => { if (child.exitCode !== null) ok(); else child.once('exit', ok); setTimeout(ok, 3000); }); }
});

test('the kind of picture is not what it shows', () => {
  const list = (q, titles) => rankImages(q, [{ name: 'Web', trusted: true, images: titles.map((title, n) => pic(n, { title, page: `https://s${n}.example/x`, image: `https://i.example/${n}.jpg` })) }]).map((x) => x.title);
  assert.deepEqual(list('images of baby elephant in the wild', ['10,000+ Free Baby Images - Pixabay', 'Baby Shoes', 'Baby elephant with its mother']), ['Baby elephant with its mother']);
  assert.deepEqual(list('real photo of a red panda', ['Photo frames for sale', 'Red panda on a branch']), ['Red panda on a branch']);
});
