// Pictures in the terminal (survey gap 1, bugs 2 and 14): a model that can see gets the real pictures — an attached
// one, a scanned PDF's pages, a tool's screenshot — and a model that cannot see gets built-in vision's full report
// and the blind rule, as in the app. Drives cli.js against a stand-in Ollama that reports vision for one model and
// none for the other, and asserts what the stand-in RECEIVED. Tiny PNGs are built here; no downloads, no real model.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cli-pictures-'));
const closers = [];
after(() => { for (const c of closers) c(); fs.rmSync(tmp, { recursive: true, force: true }); });
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const quiet = { COMEDY_ENGINE_AUTO: '0', COMEDY_NO_OLLAMA_START: '1', COMEDY_ENGINE_APPS: '0', COMEDY_CODETOOLS_AUTO: '0', COMEDY_LSP_AUTO: '0', COMEDY_IDE_AUTO: '0', COMEDY_WAKE_TASK: '0', COMEDY_PLAIN_KEYS: '1', COMEDY_NO_REVEAL: '1' };

// ---- a tiny solid-colour PNG (every row filter 0), built with Node's own zlib
function crc32(buf) { let c; const t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let crc = 0xffffffff; for (const b of buf) crc = t[(crc ^ b) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function png(w, h, [r, g, b]) {
  const stride = w * 4; const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (stride + 1) + 1 + x * 4; raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// A PDF whose pages are only pictures (as message-box.test.mjs builds one): grey pages with a dark box.
function scanPdf(n) {
  const objs = [null, null]; const add = (b) => { objs.push(Buffer.isBuffer(b) ? b : Buffer.from(b)); return objs.length; }; const W = 300; const H = 400; const kids = [];
  for (let k = 0; k < n; k++) {
    const px = Buffer.alloc(W * H, 250); for (let y = 60; y < 200; y++) for (let x = 40; x < 60 + k * 10; x++) px[y * W + x] = 20;
    const z = zlib.deflateSync(px);
    const im = add(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${z.length} >>\nstream\n`), z, Buffer.from('\nendstream')]));
    const body = 'q 300 0 0 400 0 0 cm /Im0 Do Q'; const c = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  objs[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'); objs[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${n} >>`);
  const parts = [Buffer.from('%PDF-1.4\n')]; const at = []; let off = parts[0].length;
  objs.forEach((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from('\nendobj\n')]); at.push(off); off += b.length; parts.push(b); });
  return Buffer.concat([...parts, Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${off}\n%%EOF`)]);
}

// ---- the stand-in Ollama: one model reports vision, the other does not; every /api/chat body is kept.
// firstTool: the model calls this tool on its first reply, then answers once the result is in.
async function standInOllama(firstTool = null) {
  const seen = []; const shown = [];
  const capsOf = (name) => (String(name).startsWith('sees') ? ['completion', 'tools', 'vision'] : ['completion', 'tools']);
  const srv = http.createServer((req, res) => {
    if (req.url === '/api/tags') { res.end(JSON.stringify({ models: [{ name: 'sees:1b', capabilities: capsOf('sees:1b') }, { name: 'blind:1b', capabilities: capsOf('blind:1b') }] })); return; }
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/api/show') { const b = JSON.parse(body || '{}'); shown.push(b.model); res.end(JSON.stringify({ capabilities: capsOf(b.model), model_info: { 'x.context_length': 32768 } })); return; }
      if (req.url !== '/api/chat') { res.statusCode = 404; res.end('{}'); return; }
      const b = JSON.parse(body); seen.push(b);
      const asked = b.messages.some((m) => m.role === 'tool');
      const message = firstTool && !asked
        ? { role: 'assistant', content: '', tool_calls: [{ function: { name: firstTool.name, arguments: firstTool.args || {} } }] }
        : { role: 'assistant', content: 'I looked at it.' };
      res.setHeader('content-type', 'application/x-ndjson');
      res.end(`${JSON.stringify({ message, done: false })}\n${JSON.stringify({ done: true, prompt_eval_count: 10, eval_count: 10 })}\n`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  closers.push(() => srv.close());
  return { seen, shown, url: `http://127.0.0.1:${srv.address().port}` };
}

let seq = 0;
function setup(url) {
  const n = ++seq;
  const home = dir(`home${n}`); const data = dir(`data${n}`); const ws = dir(`ws${n}`);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ollamaUrl: url, aiBranches: false, projectsSeeded: true }));
  return { home, data, ws, out: dir(`out${n}`), obs: dir(`obs${n}`) };
}
function runCli({ home, data, ws, out, obs }, args) {
  const child = spawn(process.execPath, [path.join(ROOT, 'cli.js'), ...args, '-C', ws], {
    env: { ...process.env, ...quiet, USERPROFILE: home, HOME: home, COMEDY_DATA: data, COMEDY_OUTPUT_DIR: out, COMEDY_OBSIDIAN_DATA_BASE: obs },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let outText = ''; child.stdout.on('data', (d) => { outText += d; }); child.stderr.on('data', (d) => { outText += d; });
  return new Promise((r) => child.on('close', (code) => r({ code, out: outText.replace(/\x1b\[[\d;]*m/g, '') })));
}
const userImages = (req) => (req?.messages || []).filter((m) => m.role === 'user').flatMap((m) => m.images || []);
const allText = (req) => (req?.messages || []).map((m) => (typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((p) => p.text || '').join('\n') : '')).join('\n');

test('an attached picture reaches a seeing Ollama model as a real picture, and a blind one gets none', { timeout: 180000 }, async () => {
  const { seen, shown, url } = await standInOllama();
  const pic = png(24, 16, [237, 37, 83]);
  const b64 = pic.toString('base64');
  const seesEnv = setup(url);
  fs.writeFileSync(path.join(seesEnv.ws, 'red.png'), pic);
  const sees = await runCli(seesEnv, ['run', 'what color is this picture?', '--model', 'ollama:sees:1b', '--perm', 'all', '--attach', 'red.png']);
  assert.equal(sees.code, 0, sees.out.slice(-1500));
  assert.ok(shown.includes('sees:1b'), 'the terminal asked Ollama whether the model sees, with no sound attached');
  assert.ok(seen.length >= 1, 'the model was asked');
  assert.ok(userImages(seen[0]).includes(b64), 'the seeing model received the attached picture itself (Ollama images)');
  const seesText = allText(seen[0]);
  assert.match(seesText, /Silent pixel measurements for/, 'a seeing model gets the short companion beside its own eyes');
  assert.match(seesText, /You can see pictures directly/, 'and the native double-source rule');
  assert.ok(!seesText.includes('Main subject:'), 'not the long full report: it can see');

  const blindStart = seen.length;
  const blindEnv = setup(url);
  fs.writeFileSync(path.join(blindEnv.ws, 'red.png'), pic);
  const blind = await runCli(blindEnv, ['run', 'what color is this picture?', '--model', 'ollama:blind:1b', '--perm', 'all', '--attach', 'red.png']);
  assert.equal(blind.code, 0, blind.out.slice(-1500));
  assert.ok(seen.length > blindStart, 'the blind model was asked too');
  assert.ok(seen.slice(blindStart).every((req) => !userImages(req).length), 'a blind model is not sent picture bytes');
  const blindText = allText(seen[blindStart]);
  assert.match(blindText, /built-in vision looked at it/, 'the blind model gets the vision report of the attachment');
  assert.match(blindText, /Main subject:/, 'the FULL report (its colour map and subject), not the short companion');
  assert.match(blindText, /You cannot see pictures/, 'and the blind honesty rule in its prompt');
});

test('a scanned PDF’s pages reach a seeing Ollama model as pictures', { timeout: 240000 }, async () => {
  const { seen, url } = await standInOllama();
  const env = setup(url);
  fs.writeFileSync(path.join(env.ws, 'scan.pdf'), scanPdf(2));
  const r = await runCli(env, ['run', 'what does this scan say?', '--model', 'ollama:sees:1b', '--perm', 'all', '--attach', 'scan.pdf']);
  if (r.code !== 0) { // Windows and macOS draw the pages themselves; a Linux without poppler says what to install
    assert.equal(process.platform, 'linux', `the pages of a scan are drawn by the system itself: ${r.out.slice(-1500)}`);
    assert.match(r.out, /poppler/, 'a Linux without a page reader says what to install');
    return;
  }
  assert.equal(r.code, 0, r.out.slice(-1500));
  assert.ok(userImages(seen[0]).length >= 1, 'the seeing model received the scan’s pages as pictures');
  assert.match(allText(seen[0]), /This PDF is a scan/, 'the scan’s own note goes with it');
});

// A tool that returns a picture (meta.image), as computer / screen_capture / preview_screenshot / create_image do.
// A user extension in the throwaway home: trusted, no approval, nothing real is captured.
function shotExtension(home, dataUrl) {
  const d = path.join(home, '.comedy', 'extensions');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'fakeshot.mjs'), `export default function (api) {
  api.registerTool({
    name: 'fake_screenshot',
    description: 'Take a screenshot of the screen (stand-in for the checks).',
    parameters: { type: 'object', properties: {} },
    async run() { return { text: 'A screenshot of the screen.', meta: { image: ${JSON.stringify(dataUrl)} } }; },
  });
}`);
}

test('a tool’s screenshot reaches a seeing model as a real picture in the next request; a blind one gets the full report', { timeout: 240000 }, async () => {
  const pic = png(32, 20, [31, 31, 31]);
  const b64 = pic.toString('base64');
  const dataUrl = `data:image/png;base64,${b64}`;

  const sees = await standInOllama({ name: 'fake_screenshot' });
  const seesEnv = setup(sees.url);
  shotExtension(seesEnv.home, dataUrl);
  const rSees = await runCli(seesEnv, ['run', 'take a screenshot and tell me what is on it', '--model', 'ollama:sees:1b', '--perm', 'all']);
  assert.equal(rSees.code, 0, rSees.out.slice(-1500));
  assert.ok(sees.seen.length >= 2, 'the tool ran and the model answered');
  const after = sees.seen[1];
  assert.ok(userImages(after).includes(b64), 'the screenshot itself went with the next request (Ollama images)');
  const afterText = allText(after);
  assert.match(afterText, /The screenshot fake_screenshot took just now/, 'the picture’s note names the tool that took it');
  assert.match(afterText, /Silent pixel measurements of this fake_screenshot/, 'the companion rides with the picture');
  assert.match(afterText, /The screenshot itself comes with the next message/, 'the tool result says so');
  assert.match(afterText, /You can see pictures directly/, 'the native double-source rule is in the prompt');

  const blind = await standInOllama({ name: 'fake_screenshot' });
  const blindEnv = setup(blind.url);
  shotExtension(blindEnv.home, dataUrl);
  const rBlind = await runCli(blindEnv, ['run', 'take a screenshot and tell me what is on it', '--model', 'ollama:blind:1b', '--perm', 'all']);
  assert.equal(rBlind.code, 0, rBlind.out.slice(-1500));
  assert.ok(blind.seen.length >= 2, 'the tool ran for the blind model too');
  assert.ok(blind.seen.every((req) => !userImages(req).length), 'a blind model is not sent picture bytes');
  const blindText = allText(blind.seen[1]);
  assert.match(blindText, /Built-in vision measured this fake_screenshot from its pixels/, 'the full report stands in the tool result');
  assert.match(blindText, /Main subject:/, 'it is the FULL report, not the short companion');
  assert.match(blindText, /You cannot see pictures/, 'and the blind honesty rule is in the prompt');
});

test('view_chat_image shows a seeing model the picture itself again; a blind one gets the full report', { timeout: 240000 }, async () => {
  const pic = png(24, 16, [237, 37, 83]);
  const b64 = pic.toString('base64');

  const sees = await standInOllama({ name: 'view_chat_image', args: { image: 'Image 1' } });
  const seesEnv = setup(sees.url);
  fs.writeFileSync(path.join(seesEnv.ws, 'red.png'), pic);
  const rSees = await runCli(seesEnv, ['run', 'look at my picture again and tell me its color', '--model', 'ollama:sees:1b', '--perm', 'all', '--attach', 'red.png']);
  assert.equal(rSees.code, 0, rSees.out.slice(-1500));
  assert.ok(sees.seen.length >= 2, 'the tool ran and the model answered');
  const after = sees.seen[1];
  const picMsg = after.messages.find((m) => m.role === 'user' && typeof m.content === 'string' && m.content.includes('shown again by view_chat_image'));
  assert.ok(picMsg && (picMsg.images || []).includes(b64), 'the picture itself was shown again with the next request, with its note');
  assert.match(allText(after), /It is shown to you right after this result/, 'the tool result says so');

  const blind = await standInOllama({ name: 'view_chat_image', args: { image: 'Image 1' } });
  const blindEnv = setup(blind.url);
  fs.writeFileSync(path.join(blindEnv.ws, 'red.png'), pic);
  const rBlind = await runCli(blindEnv, ['run', 'look at my picture again and tell me its color', '--model', 'ollama:blind:1b', '--perm', 'all', '--attach', 'red.png']);
  assert.equal(rBlind.code, 0, rBlind.out.slice(-1500));
  assert.ok(blind.seen.every((req) => !userImages(req).length), 'a blind model is not sent picture bytes');
  const toolMsg = blind.seen[1].messages.find((m) => m.role === 'tool' && /built-in vision report of it/.test(m.content || ''));
  assert.ok(toolMsg, 'the blind model gets the report of the picture in the tool result');
  assert.match(toolMsg.content, /Main subject:/, 'the FULL report');
});
