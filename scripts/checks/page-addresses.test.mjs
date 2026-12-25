// The pages ask the server by address ("/api/git/status"), and the server's answers are in several files (lib/routes/), asked one
// after the other. Two things go wrong without anybody noticing: an address nobody has, and one that another file answers first.
// The Git file answers everything under /api/git/, so /api/git/host, which was in the project file, only ever gave a 404: chats
// of GitLab, Gitea and Forgejo projects were given GitHub's tools, and no error was shown anywhere.
// Run: node --test scripts/checks/page-addresses.test.mjs. Not packaged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGitRoutes } from '../../lib/routes/git.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..'); const ROUTES = path.join(ROOT, 'lib', 'routes');
const code = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((f) => path.join(dir, String(f))).filter((f) => f.endsWith('.js'));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('every address the pages ask for is one the server has', () => {
  const server = ['server.js', ...code('lib')].map(read).join('\n'); const git = read(path.join('lib', 'routes', 'git.js'));
  // (written out, or by a pattern: /^\/api\/environments\/([^/]+)\/test$/)
  const patterns = [...server.matchAll(/\/\^(\\\/api\\\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n[])*)\//g)].map((m) => new RegExp(`^${m[1]}`));
  const has = (s) => [`'${s}'`, `'${s}/'`, `\`${s}`].some((x) => server.includes(x)) || patterns.some((re) => re.test(s));
  const missing = []; const seen = new Set();
  for (const f of code('public')) for (const m of read(f).matchAll(/(ollama\(|path: )?['"`](\/api\/[\w\-/.]+)/g)) {
    const p = m[2].replace(/\/$/, ''); if (m[1] || seen.has(p)) continue; seen.add(p); // (ollama('/api/tags'): that one is Ollama's own)
    const up = p.slice(0, p.lastIndexOf('/')); const last = p.slice(up.length + 1);
    // Everything under /api/git/ ends in the Git file, so it is that file that has to know it.
    if (p.startsWith('/api/git/')) { if (!git.includes(`op === '${p.slice(9)}'`) && !git.includes(`p === '${p}'`)) missing.push(`${f}: ${p}`); continue; }
    if (!has(p) && !(has(up) && new RegExp(`['"\`|(/ ]${last}\\b`).test(server))) missing.push(`${f}: ${p}`);
  }
  assert.ok(seen.size > 150, `${seen.size} addresses looked at`);
  assert.deepEqual(missing, []);
});

// Anything a route file asks of its helpers is answered with nothing: a file that has the address answers, any other says false.
const nothing = () => new Proxy(function () { /* any helper */ }, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator].bind([]) : nothing()), apply: () => nothing(), construct: () => nothing() });
const helpers = new Proxy({}, { get: (t, k) => (k === 'getSettings' ? () => ({}) : nothing()) });
const res = { writeHead() {}, end() {}, setHeader() {}, on() {}, write() {} };

test('no route file answers an address that is another one\'s', async () => {
  const handlers = []; const routes = []; const own = (src) => [...src.matchAll(/\bp === '(\/api\/[^']+)'(?: && m === '(\w+)')?/g)].map((m) => ({ p: m[1], methods: m[2] ? [m[2]] : ['GET', 'POST'] }));
  for (const f of fs.readdirSync(ROUTES).filter((x) => x.endsWith('.js'))) {
    for (const [name, make] of Object.entries(await import(pathToFileURL(path.join(ROUTES, f)).href))) if (/^create\w+Routes$/.test(name)) handlers.push({ f, answer: make(helpers) });
    routes.push(...own(fs.readFileSync(path.join(ROUTES, f), 'utf8')).map((r) => ({ f, ...r })));
  }
  routes.push(...own(read('server.js')).map((r) => ({ f: 'server.js', ...r })));
  assert.ok(handlers.length >= 14 && routes.length > 200, `${handlers.length} files, ${routes.length} addresses`);
  const taken = [];
  for (const { f, p, methods } of routes) for (const h of handlers) {
    if (h.f === f) continue; const tries = [];
    for (const method of methods) tries.push(await Promise.resolve().then(() => h.answer({ method, headers: {}, url: p, on() {} }, res, new URL(`http://127.0.0.1${p}`))).catch(() => 'an error'));
    if (tries.every((x) => x !== false)) taken.push(`${p} is in ${f}, and lib/routes/${h.f} answers it`);
  }
  assert.deepEqual(taken, []);
});

test('where a project is hosted is answered, with and without a folder', async () => {
  const sent = []; const routes = createGitRoutes({ send: (r, status, body) => { sent.push([status, body]); }, readBody: async () => ({}), resolveIn: () => ROOT, getSettings: () => ({}), codeHost: async (ws) => (ws ? 'gitea' : ''), github: {}, prWatcher: {} });
  for (const ws of ['?workspace=C%3A%5Cshop', '']) await routes({ method: 'GET', headers: {} }, res, new URL(`http://127.0.0.1/api/git/host${ws}`));
  assert.deepEqual(sent, [[200, { host: 'gitea' }], [200, { host: '' }]]);
});
