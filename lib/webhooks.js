// Inbound Webhooks Listener (Step 34): optional separate HTTP listener, off by default, bound to 127.0.0.1
// unless explicitly configured otherwise. Verifies HMAC-SHA256 signatures (GitHub X-Hub-Signature-256 style)
// and routes matching events to an automation, a headless CLI run, or a session notification.
import http from 'node:http';
import crypto from 'node:crypto';

const DEFAULT_MAX_BODY = 1024 * 1024;
const MAX_DELIVERIES = 100;

export function signHmacSha256(rawBody, secret) {
  const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  return `sha256=${crypto.createHmac('sha256', String(secret || '')).update(buf).digest('hex')}`;
}

export function verifyHmacSha256(rawBody, signatureHeader, secret) {
  const sec = String(secret || '');
  if (!sec || !signatureHeader) return false;
  const raw = String(signatureHeader).trim();
  const hex = raw.startsWith('sha256=') ? raw.slice(7).trim() : raw;
  if (!/^[a-f0-9]{64}$/i.test(hex)) return false;
  const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const expectedHex = crypto.createHmac('sha256', sec).update(buf).digest('hex');
  const a = Buffer.from(hex.toLowerCase(), 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function normalizeWebhookPath(p) {
  let s = String(p || '/webhook').trim();
  if (!s.startsWith('/')) s = `/${s}`;
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return s;
}

export function extractWebhookEvent(headers = {}, payload = {}) {
  const h = (name) => {
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(headers || {})) {
      if (k.toLowerCase() === lower) return Array.isArray(v) ? v[0] : String(v ?? '');
    }
    return '';
  };
  const event = (
    h('x-github-event')
    || h('x-gitea-event')
    || h('x-forgejo-event')
    || h('x-gitlab-event')
    || h('x-comedy-event')
    || String(payload?.event || payload?.object_kind || payload?.type || 'webhook')
  ).trim();
  const action = String(payload?.action || payload?.object_attributes?.action || '').trim();
  const repo = String(
    payload?.repository?.full_name
    || payload?.project?.path_with_namespace
    || payload?.repository?.name
    || '',
  ).trim();
  const number = payload?.pull_request?.number
    ?? payload?.issue?.number
    ?? payload?.object_attributes?.iid
    ?? payload?.number
    ?? '';
  const title = String(
    payload?.pull_request?.title
    || payload?.issue?.title
    || payload?.object_attributes?.title
    || payload?.title
    || '',
  ).trim();
  const body = String(
    payload?.comment?.body
    || payload?.pull_request?.body
    || payload?.issue?.body
    || payload?.object_attributes?.description
    || payload?.body
    || '',
  ).trim();
  const sender = String(
    payload?.sender?.login
    || payload?.user?.username
    || payload?.sender?.username
    || '',
  ).trim();
  const url = String(
    payload?.comment?.html_url
    || payload?.pull_request?.html_url
    || payload?.issue?.html_url
    || payload?.object_attributes?.url
    || payload?.repository?.html_url
    || '',
  ).trim();
  return { event, action, repo, number: String(number), title, body, sender, url };
}

export function renderWebhookTemplate(template, info, payload) {
  const base = String(template || '').trim();
  if (!base) {
    const parts = [`Webhook event: ${info.event}${info.action ? `.${info.action}` : ''}`];
    if (info.repo) parts.push(`Repository: ${info.repo}`);
    if (info.number) parts.push(`Item: #${info.number}${info.title ? ` — ${info.title}` : ''}`);
    else if (info.title) parts.push(`Title: ${info.title}`);
    if (info.sender) parts.push(`Sender: ${info.sender}`);
    if (info.url) parts.push(`URL: ${info.url}`);
    if (info.body) parts.push(`\n${info.body.slice(0, 4000)}`);
    return parts.join('\n');
  }
  const map = {
    event: info.event,
    action: info.action,
    repo: info.repo,
    number: info.number,
    title: info.title,
    body: info.body.slice(0, 4000),
    sender: info.sender,
    url: info.url,
    payload: JSON.stringify(payload || {}).slice(0, 8000),
  };
  return base.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in map ? map[k] : m));
}

function eventMatches(ruleEvents, event, action) {
  const list = Array.isArray(ruleEvents) ? ruleEvents.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean) : [];
  if (!list.length || list.includes('*')) return true;
  const ev = String(event || '').toLowerCase();
  const full = action ? `${ev}.${String(action).toLowerCase()}` : ev;
  return list.includes(ev) || list.includes(full);
}

function signatureFromHeaders(headers, preferred = '') {
  const get = (name) => {
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(headers || {})) {
      if (k.toLowerCase() === lower) return Array.isArray(v) ? v[0] : String(v ?? '');
    }
    return '';
  };
  if (preferred) {
    const v = get(preferred);
    if (v) return v;
  }
  return get('x-hub-signature-256') || get('x-comedy-signature-256') || get('x-gitea-signature-256') || get('x-signature-256') || '';
}

export function normalizeWebhookRule(rule = {}, prev = null) {
  const id = String(rule.id || prev?.id || `wh_${crypto.randomBytes(4).toString('hex')}`).trim();
  const action = ['automation', 'cli', 'notify'].includes(rule.action) ? rule.action : (prev?.action || 'notify');
  return {
    id,
    name: String(rule.name || prev?.name || 'Webhook Rule').slice(0, 100),
    enabled: rule.enabled !== false,
    path: normalizeWebhookPath(rule.path ?? prev?.path ?? '/webhook'),
    events: Array.isArray(rule.events)
      ? rule.events.map((e) => String(e || '').trim()).filter(Boolean).slice(0, 50)
      : (typeof rule.events === 'string' ? rule.events.split(',').map((e) => e.trim()).filter(Boolean).slice(0, 50) : (prev?.events || ['*'])),
    signatureHeader: String(rule.signatureHeader ?? prev?.signatureHeader ?? '').trim().slice(0, 80),
    allowUnsigned: !!(rule.allowUnsigned ?? prev?.allowUnsigned ?? false),
    action,
    automationId: String(rule.automationId ?? prev?.automationId ?? '').trim(),
    prompt: String(rule.prompt ?? prev?.prompt ?? '').slice(0, 8000),
    workspace: String(rule.workspace ?? prev?.workspace ?? '').trim(),
    sessionId: String(rule.sessionId ?? prev?.sessionId ?? '').trim(),
    model: String(rule.model ?? prev?.model ?? '').trim(),
    permission: ['ask', 'reads', 'workspace', 'sandbox', 'dontask'].includes(rule.permission) ? rule.permission : (prev?.permission || 'dontask'),
  };
}

export function createWebhookServer({
  getConfig = () => ({ enabled: false, host: '127.0.0.1', port: 7789, rules: [] }),
  getSecret = () => '',
  onRunAutomation = null,
  onRunCli = null,
  onNotifySession = null,
  maxBodyBytes = DEFAULT_MAX_BODY,
  log = (msg) => console.error(`[webhooks] ${msg}`),
} = {}) {
  let server = null;
  let boundHost = '';
  let boundPort = 0;
  let lastError = '';
  const deliveries = [];

  function recordDelivery(entry) {
    deliveries.unshift({ id: `del_${crypto.randomBytes(4).toString('hex')}`, at: Date.now(), ...entry });
    if (deliveries.length > MAX_DELIVERIES) deliveries.length = MAX_DELIVERIES;
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  async function handleRequest(req, res) {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { ok: true, listening: true });
    }
    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed; webhooks accept POST.' });
    }

    const cfg = getConfig() || {};
    const rules = (Array.isArray(cfg.rules) ? cfg.rules : []).filter((r) => r && r.enabled !== false);
    const reqPath = normalizeWebhookPath(url.pathname);
    const pathRules = rules.filter((r) => normalizeWebhookPath(r.path) === reqPath);
    if (!pathRules.length) {
      recordDelivery({ path: reqPath, event: '', ruleId: '', status: 404, verified: false, action: '', error: 'no matching path' });
      return sendJson(res, 404, { error: `No webhook rule configured for path ${reqPath}.` });
    }

    const chunks = [];
    let size = 0;
    try {
      for await (const c of req) {
        size += c.length;
        if (size > maxBodyBytes) {
          recordDelivery({ path: reqPath, event: '', ruleId: '', status: 413, verified: false, action: '', error: 'payload too large' });
          return sendJson(res, 413, { error: 'Webhook payload too large.' });
        }
        chunks.push(c);
      }
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
    const rawBody = Buffer.concat(chunks);
    let payload = {};
    if (rawBody.length) {
      try { payload = JSON.parse(rawBody.toString('utf8')); } catch {
        recordDelivery({ path: reqPath, event: '', ruleId: '', status: 400, verified: false, action: '', error: 'invalid JSON' });
        return sendJson(res, 400, { error: 'Webhook body must be valid JSON.' });
      }
    }

    const info = extractWebhookEvent(req.headers, payload);
    const matched = pathRules.filter((r) => eventMatches(r.events, info.event, info.action));
    if (!matched.length) {
      recordDelivery({ path: reqPath, event: info.event, ruleId: '', status: 202, verified: false, action: 'ignored', error: '' });
      return sendJson(res, 202, { ok: true, ignored: true, event: info.event });
    }

    const results = [];
    let anyAuthFailed = false;
    let anyVerified = false;

    for (const rule of matched) {
      const secret = String((typeof getSecret === 'function' ? getSecret(rule.id, rule) : '') || rule.secret || '');
      let verified = false;
      if (!rule.allowUnsigned) {
        const sig = signatureFromHeaders(req.headers, rule.signatureHeader);
        verified = verifyHmacSha256(rawBody, sig, secret);
        if (!verified) {
          anyAuthFailed = true;
          recordDelivery({ path: reqPath, event: info.event, ruleId: rule.id, status: 401, verified: false, action: rule.action, error: secret ? 'invalid signature' : 'missing webhook secret' });
          continue;
        }
      }
      anyVerified = true;
      const message = renderWebhookTemplate(rule.prompt, info, payload);
      try {
        let out = null;
        if (rule.action === 'automation') {
          if (!onRunAutomation) throw new Error('Automation runner not configured.');
          out = await onRunAutomation(rule.automationId, { rule, info, payload, message });
        } else if (rule.action === 'cli') {
          if (!onRunCli) throw new Error('CLI runner not configured.');
          out = await onRunCli({
            prompt: message,
            workspace: rule.workspace,
            model: rule.model,
            permission: rule.permission || 'dontask',
            title: `Webhook: ${rule.name}`,
            rule,
            info,
          });
        } else {
          if (!onNotifySession) throw new Error('Session notifier not configured.');
          out = await onNotifySession({
            sessionId: rule.sessionId,
            workspace: rule.workspace,
            message,
            event: info.event,
            rule,
            info,
            payload,
          });
        }
        recordDelivery({ path: reqPath, event: info.event, ruleId: rule.id, status: 200, verified, action: rule.action, error: '' });
        results.push({ ruleId: rule.id, action: rule.action, ok: true, result: out });
      } catch (e) {
        recordDelivery({ path: reqPath, event: info.event, ruleId: rule.id, status: 500, verified, action: rule.action, error: e.message });
        results.push({ ruleId: rule.id, action: rule.action, ok: false, error: e.message });
      }
    }

    if (!anyVerified && anyAuthFailed) {
      return sendJson(res, 401, { error: 'Invalid or missing webhook HMAC-SHA256 signature.' });
    }
    const allFailed = results.length > 0 && results.every((r) => !r.ok);
    return sendJson(res, allFailed ? 500 : 200, { ok: !allFailed, event: info.event, dispatched: results });
  }

  async function stop() {
    if (!server) return;
    const srv = server;
    server = null;
    boundHost = '';
    boundPort = 0;
    await new Promise((resolve) => {
      try { srv.close(() => resolve()); } catch { resolve(); }
    });
  }

  async function start() {
    const cfg = getConfig() || {};
    if (!cfg.enabled) {
      await stop();
      return status();
    }
    const host = String(cfg.host || '127.0.0.1').trim() || '127.0.0.1';
    const port = Number(cfg.port ?? 7789);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      lastError = 'the port has to be a number up to 65535';
      throw new Error(lastError);
    }
    if (server && boundHost === host && (port === 0 || boundPort === port)) return status();
    await stop();
    const srv = http.createServer((req, res) => {
      handleRequest(req, res).catch((e) => {
        log(`handler error: ${e.message}`);
        if (!res.headersSent) sendJson(res, 500, { error: e.message });
      });
    });
    await new Promise((resolve, reject) => {
      srv.once('error', (e) => { lastError = e.code === 'EADDRINUSE' ? 'another program is using this port' : e.code === 'EACCES' ? 'this PC doesn’t allow this port' : e.message; reject(new Error(lastError)); });
      srv.listen(port, host, () => {
        const addr = srv.address();
        server = srv;
        boundHost = typeof addr === 'object' && addr ? addr.address : host;
        boundPort = typeof addr === 'object' && addr ? addr.port : port;
        lastError = '';
        resolve();
      });
    });
    return status();
  }

  function status() {
    const cfg = getConfig() || {};
    const rules = (Array.isArray(cfg.rules) ? cfg.rules : []).map((r) => {
      const { secret, ...rest } = r;
      const hasSecret = !!(secret || (typeof getSecret === 'function' ? getSecret(r.id, r) : ''));
      return { ...rest, hasSecret };
    });
    return {
      enabled: !!cfg.enabled,
      listening: !!server,
      host: boundHost || cfg.host || '127.0.0.1',
      port: boundPort || Number(cfg.port ?? 7789),
      lastError,
      rules,
      deliveryCount: deliveries.length,
    };
  }

  return {
    start,
    stop,
    applyConfig: start,
    status,
    deliveries: (limit = 50) => deliveries.slice(0, Math.min(Math.max(Number(limit) || 50, 1), MAX_DELIVERIES)),
    port: () => boundPort,
    isListening: () => !!server,
  };
}
