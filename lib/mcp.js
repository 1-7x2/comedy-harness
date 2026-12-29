// A small Model Context Protocol client. Two transports with one interface (start, listTools, callTool, stop):
// - McpStdioClient: a server Comedy Harness starts itself and talks to over stdio (newline-delimited JSON-RPC 2.0).
//   REA (Reverse Engineer Anything) runs this way (`rea mcp`), and so do the servers the user or an AI adds.
// - McpHttpClient: a server reached by a URL ("Streamable HTTP": JSON-RPC in POST requests, answers as JSON or as
//   server-sent events).
// No dependencies: Node's child_process, readline and fetch only.
import { spawn, spawnSync } from 'node:child_process';
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';

const PROTOCOL = '2025-06-18';
const CLIENT_INFO = { name: 'comedy-harness', version: '1' };

// ---------------------------------------------------------------- starting a program on Windows
// `npx`, `npm`, `uvx` and friends are .cmd files on Windows, which Node will not start without a shell. Find what a
// bare command name means on PATH; a .cmd or .bat runs through cmd.exe with every argument quoted for it.
export function findOnPath(command, env = process.env) {
  if (!command) return null;
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  const tryFile = (f) => { try { return fs.statSync(f).isFile() ? f : null; } catch { return null; } };
  const withExt = (base) => (path.extname(base) && tryFile(base)) || exts.map((e) => tryFile(base + e.toLowerCase()) || tryFile(base + e)).find(Boolean) || null;
  if (/[\\/]/.test(command)) return withExt(path.resolve(command));
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  for (const d of dirs) { const hit = withExt(path.join(d.replace(/^"|"$/g, ''), command)); if (hit) return hit; }
  return null;
}
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;
// One argument for cmd.exe: backslashes before a quote doubled, the quote escaped, the whole thing quoted, then
// cmd's own special characters escaped with ^ (twice for npm's shims, which pass the line through cmd again).
export function cmdQuote(arg, twice = false) {
  let a = String(arg);
  a = a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1');
  a = `"${a}"`.replace(CMD_META, '^$1');
  return twice ? a.replace(CMD_META, '^$1') : a;
}
export function spawnPlan(command, args = [], env = process.env) {
  if (process.platform !== 'win32') return { file: command, args, opts: {} };
  const found = findOnPath(command, env);
  if (found && /\.(cmd|bat)$/i.test(found)) {
    const twice = /node_modules[\\/]\.bin[\\/][^\\/]+\.cmd$/i.test(found);
    const line = [cmdQuote(found, twice), ...args.map((a) => cmdQuote(a, twice))].join(' ');
    return { file: env.ComSpec || process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', `"${line}"`], opts: { windowsVerbatimArguments: true } };
  }
  return { file: found || command, args, opts: {} };
}
// Stop a program and everything it started (cmd.exe → npx → node on Windows).
function killTree(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }); return; } catch { /* fall through */ }
  }
  try { child.kill(); } catch { /* already gone */ }
}

// ---------------------------------------------------------------- what both transports share
class McpBase {
  // onRequest(method, params) answers the server's own requests (roots/list, sampling/createMessage,
  // elicitation/create); offers says which of them this client announces.
  constructor({ name = 'mcp', onLog, onNotify, onRequest, offers = {} } = {}) {
    this.name = name; this.onLog = onLog; this.onNotify = onNotify; this.onRequest = onRequest; this.offers = offers;
    this.next = 1;
    this.pending = new Map(); // id -> { resolve, reject, timer }
    this.ready = null; // the initialize promise
    this.info = null; // { serverInfo, instructions, capabilities }
    this.stderr = '';
  }
  async initialize(timeoutMs) {
    const capabilities = { ...(this.offers.roots ? { roots: { listChanged: true } } : {}), ...(this.offers.sampling ? { sampling: {} } : {}), ...(this.offers.elicitation ? { elicitation: {} } : {}) };
    const res = await this.request('initialize', { protocolVersion: PROTOCOL, capabilities, clientInfo: CLIENT_INFO }, timeoutMs);
    this.info = { serverInfo: res?.serverInfo || {}, instructions: res?.instructions || '', capabilities: res?.capabilities || {}, protocolVersion: res?.protocolVersion || PROTOCOL };
    await this.notify('notifications/initialized', {});
    return this.info;
  }
  // A message from the server: the answer to a request, a request of its own, or a notification.
  handle(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (Array.isArray(msg)) { for (const m of msg) this.handle(m); return; }
    if (msg.id !== undefined && msg.id !== null && (msg.result !== undefined || msg.error !== undefined)) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id); clearTimeout(p.timer); p.cleanup?.();
      if (msg.error) p.reject(Object.assign(new Error(msg.error.message || 'MCP error'), { code: msg.error.code, data: msg.error.data }));
      else p.resolve(msg.result);
      return;
    }
    if (msg.id !== undefined && msg.method) {
      // ping is answered here; roots, sampling and elicitation by onRequest (lib/mcpservers.js), when offered.
      if (msg.method === 'ping') { this.send({ jsonrpc: '2.0', id: msg.id, result: {} }); return; }
      const offered = { 'roots/list': this.offers.roots, 'sampling/createMessage': this.offers.sampling, 'elicitation/create': this.offers.elicitation }[msg.method];
      if (!offered || !this.onRequest) { this.send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `${msg.method} is not supported by this client` } }); return; }
      Promise.resolve().then(() => this.onRequest(msg.method, msg.params || {})).then(
        (result) => this.send({ jsonrpc: '2.0', id: msg.id, result: result || {} }),
        (e) => this.send({ jsonrpc: '2.0', id: msg.id, error: { code: e?.code || -32603, message: String(e?.message || e) } }),
      ).catch(() => {});
      return;
    }
    if (msg.method) this.onNotify?.(msg.method, msg.params || {});
  }
  request(method, params, timeoutMs = 600000, signal) {
    if (!this.canSend()) return Promise.reject(new Error(`${this.name} is not running`));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const cancel = (reason) => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id); clearTimeout(timer);
        this.notify('notifications/cancelled', { requestId: id, reason }).catch(() => {});
      };
      const timer = setTimeout(() => { cancel('timeout'); reject(new Error(`${this.name}: ${method} took longer than ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
      const onAbort = () => { cancel('stopped by the user'); reject(new Error(`${this.name}: ${method} was stopped`)); };
      if (signal?.aborted) { clearTimeout(timer); reject(new Error(`${this.name}: ${method} was stopped`)); return; }
      signal?.addEventListener('abort', onAbort, { once: true });
      this.pending.set(id, { resolve, reject, timer, cleanup: () => signal?.removeEventListener('abort', onAbort) });
      Promise.resolve(this.send({ jsonrpc: '2.0', id, method, params })).catch((e) => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id); clearTimeout(timer); signal?.removeEventListener('abort', onAbort); reject(e);
      });
    });
  }
  failAll(err) { for (const [, p] of this.pending) { clearTimeout(p.timer); p.cleanup?.(); p.reject(err); } this.pending.clear(); }

  async listTools() {
    await this.start();
    const tools = [];
    let cursor;
    for (let page = 0; page < 50; page++) {
      const res = await this.request('tools/list', cursor ? { cursor } : {}, 60000);
      tools.push(...(res?.tools || []));
      cursor = res?.nextCursor;
      if (!cursor) break;
    }
    return tools;
  }
  async callTool(name, args = {}, timeoutMs = 600000, signal) {
    await this.start();
    return this.request('tools/call', { name, arguments: args }, timeoutMs, signal);
  }
  // Resources (files, records, pages a server offers to read) and prompts (ready-made requests), when the server
  // says it has them (capabilities at initialize).
  async listPaged(method, key) {
    await this.start();
    const out = [];
    let cursor;
    for (let page = 0; page < 20; page++) {
      const res = await this.request(method, cursor ? { cursor } : {}, 60000);
      out.push(...(res?.[key] || []));
      cursor = res?.nextCursor;
      if (!cursor) break;
    }
    return out;
  }
  listResources() { return this.listPaged('resources/list', 'resources'); }
  listResourceTemplates() { return this.listPaged('resources/templates/list', 'resourceTemplates').catch(() => []); }
  async readResource(uri, signal) { await this.start(); return this.request('resources/read', { uri }, 120000, signal); }
  listPrompts() { return this.listPaged('prompts/list', 'prompts'); }
  async getPrompt(name, args = {}, signal) { await this.start(); return this.request('prompts/get', { name, arguments: args }, 60000, signal); }
}

// ---------------------------------------------------------------- stdio
export class McpStdioClient extends McpBase {
  constructor({ command, args = [], cwd, env, name = 'mcp', onLog, onNotify, onRequest, offers } = {}) {
    super({ name, onLog, onNotify, onRequest, offers });
    Object.assign(this, { command, args, cwd, env });
    this.child = null;
  }

  get running() { return !!this.child && this.child.exitCode === null && !this.child.killed; }
  canSend() { return !!this.child; }

  start(timeoutMs = 60000) {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      let child;
      const env = this.env || process.env;
      try {
        const plan = spawnPlan(this.command, this.args, env);
        child = spawn(plan.file, plan.args, { cwd: this.cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], ...plan.opts });
      } catch (e) { this.ready = null; reject(e); return; }
      this.child = child;
      child.on('error', (e) => {
        const why = e.code === 'ENOENT' ? `“${this.command}” wasn’t found on this PC` : e.message;
        this.failAll(new Error(`${this.name} couldn’t start: ${why}`)); this.ready = null; reject(new Error(why));
      });
      child.on('exit', (code, signal) => {
        const err = new Error(`${this.name} stopped (${signal || `exit code ${code}`})${this.stderr ? `: ${this.stderr.trim().split('\n').slice(-3).join(' | ')}` : ''}`);
        this.failAll(err);
        if (this.child === child) { this.child = null; this.ready = null; }
      });
      child.stdin.on('error', () => { /* the server went away; the exit handler reports it */ });
      child.stderr.on('data', (d) => { this.stderr = (this.stderr + d.toString('utf8')).slice(-4000); this.onLog?.(d.toString('utf8')); });
      readline.createInterface({ input: child.stdout }).on('line', (line) => this.onLine(line));
      this.initialize(timeoutMs).then(resolve, (e) => { this.stop(); reject(e); });
    });
    return this.ready;
  }

  onLine(line) {
    const text = line.trim();
    if (!text.startsWith('{') && !text.startsWith('[')) { if (text) this.onLog?.(`${text}\n`); return; }
    let msg; try { msg = JSON.parse(text); } catch { return; }
    this.handle(msg);
  }

  send(obj) { if (this.running) this.child.stdin.write(`${JSON.stringify(obj)}\n`); }
  async notify(method, params) { this.send({ jsonrpc: '2.0', method, params }); }

  stop() {
    this.failAll(new Error(`${this.name} was stopped`));
    const child = this.child;
    this.child = null; this.ready = null;
    try { child?.stdin.end(); } catch { /* already closed */ }
    killTree(child);
  }
}

// ---------------------------------------------------------------- Streamable HTTP
// Each message is a POST to the server's URL. The answer comes back as JSON, or as server-sent events that carry it.
// The session id the server gives at initialize goes with every later request.
export class McpHttpClient extends McpBase {
  // token(): the OAuth access token to send (lib/mcpoauth.js), when the server needs a sign-in.
  constructor({ url, headers = {}, name = 'mcp', onLog, onNotify, onRequest, offers, token } = {}) {
    super({ name, onLog, onNotify, onRequest, offers });
    this.url = url; this.headers = headers; this.token = token;
    this.session = '';
    this.live = false;
    this.aborts = new Set();
  }
  get running() { return this.live; }
  canSend() { return true; }

  start(timeoutMs = 60000) {
    if (this.ready) return this.ready;
    this.live = true;
    this.ready = this.initialize(timeoutMs).then((info) => { this.listen(); return info; }).catch((e) => { this.live = false; this.ready = null; throw e; });
    return this.ready;
  }
  // The server's own messages between requests (notifications, its requests): a GET kept open, opened again after a
  // drop; a server that has none answers 405 and is not asked again.
  async listen() {
    for (let tries = 0; this.live && tries < 20 && !this.noStream; tries++) {
      const ac = new AbortController(); this.aborts.add(ac);
      try {
        const headers = { accept: 'text/event-stream', ...this.headers, ...(await this.authHeader()) };
        if (this.session) headers['mcp-session-id'] = this.session;
        if (this.info?.protocolVersion) headers['mcp-protocol-version'] = this.info.protocolVersion;
        const res = await fetch(this.url, { method: 'GET', headers, signal: ac.signal });
        if (res.status === 405 || res.status === 404 || !(res.headers.get('content-type') || '').includes('text/event-stream')) { this.noStream = true; try { await res.body?.cancel(); } catch { /* none */ } return; }
        tries = 0;
        await this.readEvents(res, undefined, true);
      } catch { /* dropped: open it again below */ } finally { this.aborts.delete(ac); }
      if (this.live) await new Promise((r) => setTimeout(r, Math.min(30000, 1000 * 2 ** tries)));
    }
  }
  async authHeader() { const t = this.token ? await this.token() : ''; return t ? { authorization: `Bearer ${t}` } : {}; }

  // The server doesn't know the session any more (it was restarted): a new one, once for all the calls that find out together.
  renew(old) {
    if (this.session === old) {
      this.session = ''; this.info = null;
      this.ready = this.initialize(60000).then((info) => { if (this.noStream) { this.noStream = false; this.listen(); } return info; }).catch((e) => { this.live = false; this.ready = null; throw e; });
    }
    return this.ready;
  }
  async send(obj, again = false) {
    const ac = new AbortController(); const used = this.session; let lost = false;
    this.aborts.add(ac);
    try {
      const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...this.headers, ...(await this.authHeader()) };
      if (this.session) headers['mcp-session-id'] = this.session;
      if (this.info?.protocolVersion) headers['mcp-protocol-version'] = this.info.protocolVersion;
      const res = await fetch(this.url, { method: 'POST', headers, body: JSON.stringify(obj), signal: ac.signal });
      const sid = res.headers.get('mcp-session-id');
      if (sid) this.session = sid;
      if (res.status === 202 || res.status === 204) return;
      if (!res.ok) {
        const body = (await res.text().catch(() => '')).slice(0, 300);
        lost = !again && !!used && this.live && obj.method !== 'initialize' && (res.status === 404 || (res.status === 400 && /session/i.test(body)));
        if (!lost) {
          const auth = res.status === 401 || res.status === 403;
          const wa = res.headers.get('www-authenticate') || '';
          // A sign-in (OAuth): where to find out how, for lib/mcpoauth.js. Not when the user set up their own
          // Authorization header (a key that was refused is their key's problem) or the server wants another scheme.
          if (res.status === 401 && !Object.keys(this.headers).some((k) => k.toLowerCase() === 'authorization') && (!wa || /^\s*bearer\b/i.test(wa))) {
            throw Object.assign(new Error(`${this.name} answered HTTP 401 (it needs a sign-in, an API key or a token). If it signs in with OAuth, use Sign In in Customizations → MCP & Local Models.`), { needsAuth: true, resourceMetadata: /resource_metadata="([^"]+)"/.exec(wa)?.[1] || '', status: 401 });
          }
          // status: lib/mcpservers.js reads it to decide whether the other transport may work instead.
          throw Object.assign(new Error(`${this.name} answered HTTP ${res.status}${auth ? ' (it needs a sign-in, an API key or a token)' : res.status === 404 && this.session ? ' (the session ended)' : ''}${body ? `: ${body.replace(/\s+/g, ' ')}` : ''}`), { status: res.status });
        }
      }
      const type = res.headers.get('content-type') || '';
      if (lost) { /* below */ } else if (type.includes('text/event-stream')) await this.readEvents(res, obj.id);
      else {
        const text = await res.text();
        if (text.trim()) {
          let msg; try { msg = JSON.parse(text); } catch { throw Object.assign(new Error(`${this.name} answered with something that isn’t JSON-RPC: ${text.slice(0, 120).replace(/\s+/g, ' ')}`), { notJson: true }); }
          this.handle(msg);
        }
      }
    } finally { this.aborts.delete(ac); }
    if (lost) { await this.renew(used); await this.send(obj, true); }
  }
  // Server-sent events: `data:` lines up to a blank line make one message. Stops once the request's answer came.
  async readEvents(res, id, forever = false) {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = ''; let data = [];
    const answered = () => !forever && (id === undefined || !this.pending.has(id));
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).replace(/\r$/, ''); buf = buf.slice(nl + 1);
          if (!line) { if (data.length) { try { this.handle(JSON.parse(data.join('\n'))); } catch { /* not JSON */ } data = []; } continue; }
          if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
        }
        if (answered()) break;
      }
      if (data.length) { try { this.handle(JSON.parse(data.join('\n'))); } catch { /* not JSON */ } }
    } finally { try { await reader.cancel(); } catch { /* closed */ } }
  }
  async notify(method, params) { await this.send({ jsonrpc: '2.0', method, params }); }

  stop() {
    this.failAll(new Error(`${this.name} was stopped`));
    for (const ac of this.aborts) ac.abort();
    if (this.session) fetch(this.url, { method: 'DELETE', headers: { ...this.headers, 'mcp-session-id': this.session } }).catch(() => {});
    this.session = ''; this.live = false; this.ready = null; this.info = null;
  }
}

// The older HTTP+SSE transport (MCP 2024-11-05): a GET event stream that first names the address to POST to
// ("endpoint" event); answers come back on the stream.
export class McpSseClient extends McpBase {
  constructor({ url, headers = {}, name = 'mcp', onLog, onNotify, onRequest, offers, token } = {}) {
    super({ name, onLog, onNotify, onRequest, offers });
    this.url = url; this.headers = headers; this.token = token; this.postUrl = ''; this.live = false; this.ac = null;
  }
  get running() { return this.live; }
  canSend() { return !!this.postUrl; }
  start(timeoutMs = 60000) {
    if (this.ready) return this.ready;
    this.ready = this.connect(timeoutMs).then(() => this.initialize(timeoutMs)).catch((e) => { this.stop(); throw e; });
    return this.ready;
  }
  async connect(timeoutMs) {
    this.ac = new AbortController();
    const t = this.token ? await this.token() : '';
    const res = await fetch(this.url, { headers: { accept: 'text/event-stream', ...this.headers, ...(t ? { authorization: `Bearer ${t}` } : {}) }, signal: this.ac.signal });
    const wa = res.headers.get('www-authenticate') || '';
    if (res.status === 401 && !Object.keys(this.headers).some((k) => k.toLowerCase() === 'authorization') && (!wa || /^\s*bearer\b/i.test(wa))) {
      throw Object.assign(new Error(`${this.name} answered HTTP 401 (it needs a sign-in, an API key or a token). If it signs in with OAuth, use Sign In in Customizations → MCP & Local Models.`), { needsAuth: true, resourceMetadata: /resource_metadata="([^"]+)"/.exec(wa)?.[1] || '', status: 401 });
    }
    if (!res.ok) throw Object.assign(new Error(`${this.name} answered HTTP ${res.status}${res.status === 401 ? ' (it needs a sign-in, an API key or a token)' : ''}`), { status: res.status });
    // A Streamable HTTP server answers a GET too, but with JSON or its own stream: not the older SSE transport.
    if (!(res.headers.get('content-type') || '').includes('text/event-stream')) {
      try { await res.body?.cancel(); } catch { /* none */ }
      throw Object.assign(new Error(`${this.name} answered HTTP ${res.status} but not an event stream (not the older SSE transport)`), { status: res.status, notSse: true });
    }
    this.live = true;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error(`${this.name} sent no endpoint event`), { notSse: true })), timeoutMs);
      this.loop(res, (ep) => { clearTimeout(timer); this.postUrl = new URL(ep, this.url).href; resolve(); }).catch((e) => { clearTimeout(timer); this.live = false; this.failAll(e); reject(e); });
    });
  }
  async loop(res, onEndpoint) {
    const reader = res.body.getReader(); const dec = new TextDecoder();
    let buf = ''; let event = ''; let data = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).replace(/\r$/, ''); buf = buf.slice(nl + 1);
        if (!line) {
          const text = data.join('\n');
          if (event === 'endpoint') onEndpoint(text.trim());
          else if (text) { try { this.handle(JSON.parse(text)); } catch { /* not JSON */ } }
          event = ''; data = []; continue;
        }
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
    }
    this.live = false; this.failAll(new Error(`${this.name} closed its event stream`));
  }
  async send(obj) {
    const t = this.token ? await this.token() : '';
    const r = await fetch(this.postUrl, { method: 'POST', headers: { 'content-type': 'application/json', ...this.headers, ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(obj) });
    if (!r.ok && r.status !== 202) throw Object.assign(new Error(`${this.name} answered HTTP ${r.status}`), { status: r.status });
  }
  async notify(method, params) { await this.send({ jsonrpc: '2.0', method, params }); }
  stop() { this.failAll(new Error(`${this.name} was stopped`)); try { this.ac?.abort(); } catch { /* gone */ } this.live = false; this.ready = null; this.postUrl = ''; this.info = null; }
}
// MCP over WebSocket (ws:// or wss://, subprotocol "mcp"): one JSON-RPC message per frame.
export class McpWsClient extends McpBase {
  constructor({ url, headers = {}, name = 'mcp', onLog, onNotify, onRequest, offers } = {}) {
    super({ name, onLog, onNotify, onRequest, offers });
    this.url = url; this.headers = headers; this.ws = null; this.live = false;
  }
  get running() { return this.live; }
  canSend() { return this.ws?.readyState === 1; }
  start(timeoutMs = 60000) {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${this.name}: no connection after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs);
      const ws = Object.keys(this.headers).length ? new WebSocket(this.url, { protocols: ['mcp'], headers: this.headers }) : new WebSocket(this.url, ['mcp']);
      this.ws = ws;
      ws.onopen = () => { clearTimeout(timer); this.live = true; resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error(`${this.name}: the WebSocket connection failed`)); };
      ws.onclose = () => { this.live = false; this.failAll(new Error(`${this.name} closed the connection`)); };
      ws.onmessage = (ev) => { try { this.handle(JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'))); } catch { /* not JSON */ } };
    }).then(() => this.initialize(timeoutMs)).catch((e) => { this.stop(); throw e; });
    return this.ready;
  }
  send(obj) { if (this.canSend()) this.ws.send(JSON.stringify(obj)); else throw new Error(`${this.name} is not connected`); }
  async notify(method, params) { this.send({ jsonrpc: '2.0', method, params }); }
  stop() { this.failAll(new Error(`${this.name} was stopped`)); try { this.ws?.close(); } catch { /* gone */ } this.live = false; this.ready = null; this.info = null; }
}

// The first picture in an MCP result, as a data: URL (a model that can see gets it with the result).
export function resultImage(res) {
  const c = (res?.content || []).find((x) => x.type === 'image' && x.data);
  return c ? `data:${c.mimeType || 'image/png'};base64,${c.data}` : '';
}
// A resource read (resources/read) as text: text contents as they are, binary ones named with their size.
export function resourceText(res) {
  return (res?.contents || []).map((c) => (typeof c.text === 'string' ? `--- ${c.uri}${c.mimeType ? ` (${c.mimeType})` : ''} ---\n${c.text}` : `--- ${c.uri} --- [${c.mimeType || 'binary'}, ${Math.round(String(c.blob || '').length * 0.75 / 1024)} KB]`)).join('\n\n');
}
// An MCP tool result as plain text for a model: text parts joined, other parts named.
export function resultText(res) {
  const parts = [];
  for (const c of res?.content || []) {
    if (c.type === 'text') parts.push(c.text);
    else if (c.type === 'image') parts.push(`[image ${c.mimeType || ''}, ${Math.round((c.data || '').length * 0.75 / 1024)} KB]`);
    else if (c.type === 'resource') parts.push(c.resource?.text ?? `[resource ${c.resource?.uri || ''}]`);
    else if (c.type === 'resource_link') parts.push(`[resource ${c.uri || c.name || ''}]`);
  }
  if (!parts.length && res?.structuredContent !== undefined) parts.push(JSON.stringify(res.structuredContent, null, 2));
  return parts.join('\n\n');
}
